import { HttpError, json, type Env, type manifest } from "./protocol";

type Row = { deckId: string; title: string; updatedAt: string; revision: number; files: string };
const summary = "r.deck_id AS deckId, r.title, r.updated_at AS updatedAt, r.revision";
const heads = " FROM heads h JOIN revisions r USING(account_id, deck_id, revision)";
const metadataLimit = 32 * 1024 * 1024;

function snapshot(row: Row) {
  return { deckId: row.deckId, title: row.title, updatedAt: row.updatedAt, revision: row.revision, files: JSON.parse(row.files) };
}

export async function catalog(env: Env, account: string) {
  const rows = await env.DB.prepare("SELECT " + summary + heads +
    " WHERE r.account_id = ? ORDER BY r.updated_at DESC, r.deck_id").bind(account).all();
  return json({ decks: rows.results });
}

export async function list(env: Env, account: string, deck: string, before: number) {
  const rows = await env.DB.prepare("SELECT " + summary +
    " FROM revisions r WHERE account_id = ? AND deck_id = ? AND revision < ? ORDER BY revision DESC LIMIT 101")
    .bind(account, deck, before).all<Row>();
  const revisions = rows.results.slice(0, 100);
  return json({ revisions, nextBefore: rows.results.length > 100 ? revisions[99]!.revision : null });
}

export async function read(env: Env, account: string, deck: string, revision?: number) {
  const select = "SELECT " + summary + ", r.files";
  const row = revision
    ? await env.DB.prepare(select + " FROM revisions r WHERE account_id = ? AND deck_id = ? AND revision = ?")
      .bind(account, deck, revision).first<Row>()
    : await env.DB.prepare(select + heads + " WHERE r.account_id = ? AND r.deck_id = ?")
      .bind(account, deck).first<Row>();
  if (!row) throw new HttpError(404, "not_found");
  return json(snapshot(row));
}

export async function publish(env: Env, account: string, deck: string, m: ReturnType<typeof manifest>, quotaBytes: number) {
  const db = env.DB;
  // One statement checks head, quotas and every staged size/hash, then creates
  // the immutable snapshot. The AFTER INSERT trigger advances the head and
  // pins its blobs atomically, so GC, deletion and concurrent saves serialize.
  const [insert, response] = await db.batch<Row>([
    db.prepare(`
      INSERT INTO revisions (account_id, deck_id, revision, title, updated_at, files, request_id, metadata_bytes)
      SELECT account_id, ?, ? + 1, ?, ?, ?, ?, ? FROM accounts a
        WHERE a.account_id = ? AND erased = 0
          AND used_bytes <= ? AND manifest_bytes + ? <= ? AND (? > 0 OR deck_count < 1000)
          AND ? = COALESCE((SELECT revision FROM heads WHERE account_id = a.account_id AND deck_id = ?), 0)
          AND NOT EXISTS (
            SELECT 1 FROM json_each(?) f
            LEFT JOIN blobs b ON b.account_id = a.account_id
              AND b.hash = json_extract(f.value, '$.sha256') AND b.size = json_extract(f.value, '$.size')
              AND b.state IN ('staged','saved')
            WHERE b.hash IS NULL
          )
      ON CONFLICT DO NOTHING
    `).bind(deck, m.baseRevision, m.title, new Date().toISOString(), m.filesJson, m.requestId, m.metadataBytes,
      account, quotaBytes, m.metadataBytes, metadataLimit, m.baseRevision, m.baseRevision, deck, m.filesJson),
    db.prepare("SELECT " + summary +
      ", r.files FROM revisions r WHERE account_id = ? AND request_id = ?").bind(account, m.requestId),
  ]);
  const prev = response!.results[0];
  if (prev) {
    if (prev.deckId !== deck || prev.revision !== m.baseRevision + 1 || prev.title !== m.title || prev.files !== m.filesJson) {
      throw new HttpError(409, "request_id_reused");
    }
    return json(snapshot(prev), insert!.meta.changes ? 201 : 200);
  }
  const reason = await db.prepare(`
    SELECT manifest_bytes, deck_count, erased, used_bytes,
      COALESCE((SELECT revision FROM heads WHERE account_id = ? AND deck_id = ?), 0) AS head
    FROM accounts WHERE account_id = ?
  `).bind(account, deck, account).first<{ head: number; manifest_bytes: number; deck_count: number; erased: number; used_bytes: number }>();
  if (reason?.erased) throw new HttpError(401, "unauthorized");
  if ((reason?.head ?? 0) !== m.baseRevision) throw new HttpError(409, "conflict");
  if (reason && reason.manifest_bytes + m.metadataBytes > metadataLimit) {
    throw new HttpError(413, "history_quota_exceeded");
  }
  if (reason && (reason.used_bytes > quotaBytes || (!m.baseRevision && reason.deck_count >= 1000))) {
    throw new HttpError(413, "quota_exceeded");
  }
  throw new HttpError(409, "missing_blobs");
}
