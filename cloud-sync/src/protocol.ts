export interface Env {
  SYNC_ENABLED?: string;
  BILLING_ENABLED?: string;
  PPT_BILLING_ENV?: string;
  PPT_SUBSCRIPTION_OFFICE?: string;
  PPT_VOUCHER_REDEEMER?: Fetcher;
  BILLING?: Fetcher;
  IDENTITY: Fetcher;
  ENTITLEMENTS: Fetcher;
  DB: D1Database;
  BLOBS: R2Bucket;
}

export const MAX_BLOB = 16 * 1024 * 1024;
const MAX_BODY = 1024 * 1024;
const MAX_FILES = 2048;
const utf8 = new TextEncoder();
const hash = /^[a-f0-9]{64}$/;
const id = /^[A-Za-z0-9_-]{1,128}$/;
const asset = /^.+\.(?:png|jpe?g|gif|webp|avif|bmp|svg|woff2?|ttf|otf|mp3|wav|m4a|ogg|mp4|webm|mov)$/i;
const html = /^(?:slides|layouts|components)\/[A-Za-z0-9_-]{1,128}\.html$/;
const invalid = /[\\:*?"<>|\p{Cc}\p{Cs}]/u;
const device = /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;

export class HttpError extends Error {
  constructor(readonly status: number, code: string) { super(code); }
}

export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: privateHeaders });
}

// Bound chunked as well as fixed-length uploads before buffering.
export async function bytes(req: Request, limit: number, code = "too_large"): Promise<Uint8Array<ArrayBuffer>> {
  const declared = req.headers.get("content-length");
  if (declared && Number(declared) > limit) throw new HttpError(413, code);
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new HttpError(413, code);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function body(req: Request, limit = MAX_BODY): Promise<unknown> {
  const data = await bytes(req, limit, "manifest_too_large");
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(data));
  } catch {
    throw new HttpError(400, "invalid_json");
  }
}

function exact<K extends string>(value: unknown, ...keys: K[]): value is Record<K, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function hashes(input: unknown) {
  if (!exact(input, "hashes") || !Array.isArray(input.hashes) || input.hashes.length > MAX_FILES
    || !input.hashes.every(h => typeof h === "string" && hash.test(h))) {
    throw new HttpError(400, "invalid_hashes");
  }
  return [...new Set<string>(input.hashes)];
}

function allowed(path: string) {
  return utf8.encode(path).length <= 512 && !invalid.test(path)
    && (path === "deck.json" || path === "theme.css" || html.test(path) || (path.startsWith("assets/") && asset.test(path)))
    && path.split("/").every(s => s.length > 0 && !s.startsWith(".") && !/[ .]$/.test(s)
      && !device.test(s.split(".")[0]!.trimEnd()) && utf8.encode(s).length <= 255);
}

type FileEntry = { path: string; sha256: string; size: number };
export function manifest(input: unknown) {
  if (!exact(input, "requestId", "baseRevision", "title", "files")) throw new HttpError(400, "invalid_manifest");
  const { requestId, baseRevision, title, files } = input;
  if (typeof requestId !== "string" || !id.test(requestId)
    || typeof baseRevision !== "number" || !Number.isSafeInteger(baseRevision) || baseRevision < 0
    || baseRevision >= Number.MAX_SAFE_INTEGER || typeof title !== "string" || !title.trim()
    || [...title].length > 200 || /[\p{Cc}\p{Cs}]/u.test(title)
    || !Array.isArray(files) || !files.length || files.length > MAX_FILES) {
    throw new HttpError(400, "invalid_manifest");
  }
  const paths = new Set<string>();
  const folders = new Set<string>();
  const entries: FileEntry[] = [];
  let total = 0;
  for (const f of files) {
    if (!exact(f, "path", "sha256", "size")) throw new HttpError(400, "invalid_file");
    const { path, sha256, size } = f;
    if (typeof path !== "string" || !allowed(path) || typeof sha256 !== "string" || !hash.test(sha256)
      || typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) {
      throw new HttpError(400, "invalid_file");
    }
    if (size > MAX_BLOB || (path === "deck.json" && size > MAX_BODY)) throw new HttpError(413, "file_too_large");
    total += size;
    if (total > 1_000_000_000) throw new HttpError(413, "deck_too_large");
    const key = path.normalize("NFC").toLowerCase();
    if (paths.has(key) || folders.has(key)) throw new HttpError(400, "duplicate_path");
    for (let i = key.indexOf("/"); i !== -1; i = key.indexOf("/", i + 1)) {
      const parent = key.slice(0, i);
      if (paths.has(parent)) throw new HttpError(400, "duplicate_path");
      folders.add(parent);
    }
    paths.add(key);
    entries.push({ path, sha256, size });
  }
  if (!paths.has("deck.json") || !paths.has("theme.css")) throw new HttpError(400, "missing_deck");
  const filesJson = JSON.stringify(entries);
  const metadataBytes = utf8.encode(filesJson + title + requestId).length + 256;
  return { requestId, baseRevision, title, filesJson, metadataBytes };
}
