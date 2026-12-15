import { bytes, HttpError, json, MAX_BLOB, privateHeaders, type Env } from "./protocol";

type Slot = { state: string; object_key: string; size: number };

export async function missing(env: Env, account: string, hashes: string[]) {
  const rows = await env.DB.prepare(`
    SELECT value AS hash FROM json_each(?)
    WHERE NOT EXISTS (SELECT 1 FROM blobs WHERE account_id = ? AND hash = value AND state IN ('staged','saved'))
  `).bind(JSON.stringify(hashes), account).all<{ hash: string }>();
  return json({ missing: rows.results.map(row => row.hash) });
}

export async function download(env: Env, account: string, hash: string, head: boolean) {
  const slot = await env.DB.prepare(`
    SELECT object_key, size FROM blobs WHERE account_id = ? AND hash = ? AND state IN ('staged','saved')`
  ).bind(account, hash).first<Slot>();
  if (!slot) throw new HttpError(404, "not_found");
  const headers = {
    ...privateHeaders,
    "Content-Type": "application/octet-stream",
    "Content-Disposition": "attachment",
    "Content-Length": String(slot.size),
    ETag: '"' + hash + '"',
  };
  if (head) return new Response(null, { headers });
  const object = await env.BLOBS.get(slot.object_key);
  if (!object || object.size !== slot.size) throw new HttpError(503, "blob_unavailable");
  return new Response(object.body, { headers });
}

export async function upload(req: Request, env: Env, account: string, hash: string, quotaBytes: number) {
  const data = await bytes(req, MAX_BLOB, "file_too_large");
  const digest = await crypto.subtle.digest("SHA-256", data);
  const actual = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  if (actual !== hash) throw new HttpError(400, "hash_mismatch");

  // The unique row is the only upload lease. Retries cannot charge twice, and
  // a delayed cleanup for a failed lease cannot delete a later upload's object.
  const db = env.DB;
  const key = ["v1", account, hash, crypto.randomUUID()].join("/");
  const lookup = db.prepare("SELECT state, object_key, size FROM blobs WHERE account_id = ? AND hash = ?")
    .bind(account, hash);
  const [, , result] = await db.batch<Slot>([
    db.prepare("INSERT INTO accounts (account_id) VALUES (?) ON CONFLICT DO NOTHING").bind(account),
    db.prepare(`
      INSERT INTO blobs (account_id, hash, size, object_key, state, created_at)
      SELECT account_id, ?, ?, ?, 'pending', ? FROM accounts
        WHERE account_id = ? AND erased = 0 AND used_bytes + ? <= ? AND blob_count < 100000
      ON CONFLICT DO NOTHING
    `).bind(hash, data.length, key, Date.now(), account, data.length, quotaBytes),
    lookup,
  ]);
  let slot = result!.results[0];
  if (!slot) throw new HttpError(413, "quota_exceeded");
  if (slot.object_key !== key) {
    for (const ms of [20, 60, 180]) {
      if (slot?.state !== "pending") break;
      await new Promise(resolve => setTimeout(resolve, ms));
      slot = await lookup.first<Slot>() ?? undefined;
    }
    if (slot?.state === "saved" || slot?.state === "staged") return json({ sha256: hash, size: slot.size });
    throw new HttpError(409, "upload_in_progress");
  }

  try {
    const stored = await env.BLOBS.put(key, data, { sha256: digest });
    if (!stored || stored.size !== data.length) throw new HttpError(503, "upload_failed");
    const published = await db.prepare(`
      UPDATE blobs SET state = 'staged' WHERE account_id = ? AND hash = ? AND object_key = ?
        AND state = 'pending' AND EXISTS (SELECT 1 FROM accounts WHERE account_id = ? AND erased = 0)
    `).bind(account, hash, key, account).run();
    if (!published.meta.changes) throw new HttpError(409, "upload_interrupted");
    return json({ sha256: hash, size: data.length }, 201);
  } catch (cause) {
    // Do not delete on an ambiguous D1 response: a committed object may
    // already have been pinned. Only a pending lease can be reclaimed.
    await db.prepare(`UPDATE blobs SET state = 'deleting'
      WHERE account_id = ? AND hash = ? AND object_key = ? AND state = 'pending'`)
      .bind(account, hash, key).run();
    await purge(env, account);
    throw cause;
  }
}

const HOUR = 3600000;

export async function purge(env: Env, account?: string) {
  const db = env.DB;
  const scope = account ? "account_id = ? AND" : "";
  const keys = await db.prepare(`SELECT account_id, hash, object_key FROM blobs WHERE ` + scope +
    " state = 'deleting' LIMIT 500").bind(...(account ? [account] : [])).all<{ account_id: string; hash: string; object_key: string }>();
  if (!keys.results.length) return;
  await env.BLOBS.delete(keys.results.map(row => row.object_key));
  // The random generation in the comparison prevents concurrent cleanups
  // from reclaiming quota or deleting a replacement twice.
  await db.prepare(`DELETE FROM blobs WHERE state = 'deleting'
    AND (account_id, hash, object_key) IN (
      SELECT json_extract(value,'$.account_id'), json_extract(value,'$.hash'), json_extract(value,'$.object_key')
      FROM json_each(?)
    )`).bind(JSON.stringify(keys.results)).run();
}

export async function sweep(env: Env) {
  const now = Date.now();
  await env.DB.prepare(`UPDATE blobs SET state = 'deleting' WHERE rowid IN (
    SELECT rowid FROM blobs WHERE (state = 'pending' AND created_at < ?)
      OR (state = 'staged' AND created_at < ?) LIMIT 500
    )`).bind(now - HOUR, now - 48 * HOUR).run();
  await purge(env);
}

export async function erase(env: Env, account: string) {
  if (typeof account !== "string" || !/^[a-f0-9]{64}$/.test(account)) return false;
  const db = env.DB;
  await db.batch([
    db.prepare(`INSERT INTO accounts (account_id, erased) VALUES (?, 1)
      ON CONFLICT (account_id) DO UPDATE SET erased = 1, deck_count = 0, manifest_bytes = 0`).bind(account),
    db.prepare("DELETE FROM heads WHERE account_id = ?").bind(account),
    db.prepare("DELETE FROM revisions WHERE account_id = ?").bind(account),
    db.prepare(`UPDATE blobs SET state = 'deleting'
      WHERE account_id = ? AND state != 'deleting' AND (state != 'pending' OR created_at < ?)`)
      .bind(account, Date.now() - HOUR),
  ]);
  await purge(env, account);
  // An in-flight writer must finish or time out before reporting success.
  return !(await db.prepare("SELECT 1 FROM blobs WHERE account_id = ? LIMIT 1").bind(account).first());
}
