import type { Ctx } from "./types";

export class HttpError extends Error {
	constructor(public status: number, public code: string, message?: string, public extra?: Record<string, unknown>) {
		super(message ?? code);
	}
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

export const bytesToHex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b instanceof Uint8Array ? b : b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const b64url = (b: ArrayBuffer | Uint8Array) => {
	const u = b instanceof Uint8Array ? b : new Uint8Array(b);
	let s = "";
	for (const x of u) s += String.fromCharCode(x);
	return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const sha256Hex = async (text: string) => bytesToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
export const sha256B64url = async (text: string) => b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export const newId = () => crypto.randomUUID();

/** 문자열 두 개를 같은 시간에 비교한다 (서명 · 도전값 확인) */
export function safeEqual(a: string, b: string) {
	const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
	let d = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return d === 0;
}

export async function readJson<T = any>(req: Request): Promise<T> {
	try {
		const v = await req.json();
		if (v && typeof v === "object") return v as T;
	} catch { /* 아래 */ }
	throw new HttpError(400, "bad_json", "JSON 본문이 필요합니다");
}

export const str = (v: unknown, max = 200) => (typeof v === "string" && v.length <= max ? v : "");

// ── 동기화 경로 ──────────────────────────────────────────────

/** 비밀이 들어 있기 쉬운 파일 이름 — 클라이언트(cloud.rs)도 같은 목록으로 거르고, 서버도 한 번 더 막는다 */
const SENSITIVE_NAME = [
	/^\.env(\..*)?$/i, /\.(pem|key|p12|pfx|jks|keystore|ppk|kdbx)$/i, /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
	/^\.?netrc$/i, /^\.npmrc$/i, /^\.pypirc$/i, /^\.git-credentials$/i,
	/credential/i, /secret/i, /password/i, /passwd/i, /api[-_]?key/i, /^auth\.json$/i, /^(access|refresh|id)[-_]?token/i,
];
/** 동기화하지 않는 폴더 : 판 이력(.git) · 내려받다 만 조각 */
const SKIP_DIR = new Set([".git", "node_modules"]);
/** 덱 안 .decko/ 에서는 대화 기록 · 세션 · 첨부 · 핀 · 점검 기록만 동기화한다 (run · check · shots · versions · settings 같은 임시 · 캐시 · 설정은 뺀다) */
const DECKO_OK = /^(attach|sessions|audit)$|^(talk|pins|assign|polls)(\..*)?$/;

export const sensitivePath = (key: string) => {
	const parts = key.split("/");
	if (parts.slice(0, -1).some((p) => SKIP_DIR.has(p))) return true;
	if (parts[1] === ".decko" && !(parts.length > 2 && DECKO_OK.test(parts[2]))) return true;
	const name = parts[parts.length - 1];
	return name.endsWith(".part") || SENSITIVE_NAME.some((r) => r.test(name));
};

/** 사용자가 보낸 파일 경로를 검사한다 : 덱폴더/상대경로, 위로 오르기 · 절대경로 · 제어 문자 금지 */
export function cleanKey(raw: unknown): string {
	if (typeof raw !== "string" || !raw || raw.length > 600) throw new HttpError(400, "bad_key", "파일 경로가 올바르지 않습니다");
	if (/[\u0000-\u001f\\]/.test(raw) || raw.startsWith("/") || raw.endsWith("/") || /(^|\/)\.{1,2}(\/|$)/.test(raw) || raw.includes("//") || !raw.includes("/"))
		throw new HttpError(400, "bad_key", "파일 경로가 올바르지 않습니다");
	if (sensitivePath(raw)) throw new HttpError(400, "excluded", "동기화하지 않는 파일입니다");
	return raw;
}

/** R2 안의 자리 — 사용자 id 는 세션에서 오고, 경로는 해시라 사용자 사이가 섞일 수 없다 */
export const r2Key = async (userId: string, key: string) => `u/${userId}/f/${await sha256Hex(key)}`;
export const r2Prefix = (userId: string) => `u/${userId}/`;

export const isSha = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
export const int = (v: unknown, min: number, max: number, fallback?: number) => {
	const n = typeof v === "string" ? Number(v) : v;
	if (typeof n === "number" && Number.isInteger(n) && n >= min && n <= max) return n;
	if (fallback !== undefined) return fallback;
	throw new HttpError(400, "bad_number", "숫자가 올바르지 않습니다");
};

export const ctxUrl = (c: Ctx, path: string) => new URL(path, c.env.PUBLIC_URL).toString();
