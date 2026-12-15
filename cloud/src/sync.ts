// 동기화 API : 파일 목록(D1 objects) + 파일 내용(R2). 모든 요청은 세션이 알려 주는 사용자 안에서만 돈다(경로를 클라이언트가 정하지 못한다).
//
//   변경 피드    GET  /v1/sync/changes?since=<seq>        내가 못 본 변경만 (증분)
//   작은 파일    PUT  /v1/sync/files?key=…                한 번에 올린다. X-Sha256 으로 내용을 확인하고 R2 가 같은 해시인지 검사한다
//   큰 파일      POST /v1/sync/uploads → PUT …/parts/<n> → POST …/complete   조각 8MiB. GET …/uploads/<id> 로 받은 조각을 알아 끊긴 곳에서 잇는다
//   내려받기     GET  /v1/sync/files?key=…                Range 로 이어 받는다
//   지우기       DELETE /v1/sync/files?key=…&base_rev=…   지운 표시를 남겨 다른 기기가 알게 한다
//
// 충돌 : 올릴 때 base_rev(내가 마지막으로 본 판)가 서버의 판과 다르면 409 — 클라이언트가 사본을 남기고 서버 것을 받는다(데이터를 덮지 않는다).
// 용량 : 올리기 전에 서버가 used_bytes + 늘어나는 양을 할당량과 비교한다. 넘으면 413 — 올리기만 막고 내려받기 · 지우기는 된다.
// 파일 내용은 판(rev)마다 다른 R2 이름에 두고, DB 에서 확정한 뒤에 이전 판을 지운다 — 겹쳐 올려도 서버의 파일이 깨지지 않는다.
import { entitlement, type Entitlement } from "./plans";
import { getSub } from "./billing";
import type { Authed } from "./types";
import { HttpError, cleanKey, int, isSha, json, newId, r2Key, readJson } from "./util";

export const PART_SIZE = 8 * 1024 * 1024;
export const MAX_SINGLE = 32 * 1024 * 1024;
export const MAX_FILE = 5 * 1024 ** 3;
const MAX_PART = 16 * 1024 * 1024;

interface Obj { size: number; sha256: string; rev: number; deleted: number }

async function ent(c: Authed): Promise<Entitlement> {
	return entitlement(await getSub(c, c.userId), c.now);
}
const mustRead = async (c: Authed) => {
	const e = await ent(c);
	if (!e.canRead) throw new HttpError(402, "no_subscription", "클라우드 동기화 구독이 필요합니다", { state: e.state });
	return e;
};
const mustUpload = async (c: Authed) => {
	const e = await ent(c);
	if (!e.canUpload) throw new HttpError(402, e.state === "grace" ? "expired" : "no_subscription", e.state === "grace" ? "구독이 끝나 올릴 수 없습니다. 내려받거나 다시 구독하세요" : "클라우드 동기화 구독이 필요합니다", { state: e.state, deleteAt: e.deleteAt });
	return e;
};

const getObj = (c: Authed, key: string) => c.env.DB.prepare("SELECT size, sha256, rev, deleted FROM objects WHERE user_id = ? AND key = ?").bind(c.userId, key).first<Obj>();
const usedBytes = async (c: Authed) => (await c.env.DB.prepare("SELECT used_bytes FROM users WHERE id = ?").bind(c.userId).first<{ used_bytes: number }>())!.used_bytes;
const rev = (o: Obj | null) => o?.rev ?? 0;
const alive = (o: Obj | null) => (o && !o.deleted ? o : null);
/** 판마다 다른 R2 이름 */
const blobKey = async (c: Authed, key: string, n: number) => `${await r2Key(c.userId, key)}.${n}`;

function conflict(o: Obj | null): never {
	throw new HttpError(409, "conflict", "다른 기기가 먼저 바꿨습니다", { server: o ? { rev: o.rev, sha256: o.sha256, size: o.size, deleted: !!o.deleted } : null });
}

/** 올리기 전 검사 : 판이 맞는지 · 할당량 안인지. 늘어나는 양(delta)을 돌려준다 */
async function precheck(c: Authed, key: string, size: number, baseRev: number, e: Entitlement) {
	if (size > MAX_FILE) throw new HttpError(413, "too_large", "파일이 너무 큽니다");
	const cur = await getObj(c, key);
	if (rev(cur) !== baseRev) conflict(cur);
	const delta = size - (alive(cur)?.size ?? 0);
	const used = await usedBytes(c);
	if (delta > 0 && used + delta > e.quota) throw new HttpError(413, "quota_exceeded", "클라우드 저장 공간이 부족합니다", { used, quota: e.quota, need: delta });
	return { cur, delta };
}

/** 올린 내용을 목록에 확정한다. 그 사이 판이 바뀌었으면(겹쳐 올림) 확정하지 않고 409 */
async function commit(c: Authed, key: string, size: number, sha: string, baseRev: number, mtime: number, delta: number, blob: string, oldBlob: string | null): Promise<Response> {
	const n = baseRev + 1;
	const ins = baseRev === 0
		? c.env.DB.prepare("INSERT OR IGNORE INTO objects (user_id, key, size, sha256, rev, seq, deleted, mtime, device_id, updated_at) VALUES (?,?,?,?,1,0,0,?,?,?)").bind(c.userId, key, size, sha, mtime, c.deviceId, c.now)
		: c.env.DB.prepare("UPDATE objects SET size=?, sha256=?, rev=rev+1, deleted=0, mtime=?, device_id=?, updated_at=? WHERE user_id=? AND key=? AND rev=?").bind(size, sha, mtime, c.deviceId, c.now, c.userId, key, baseRev);
	const r = await ins.run();
	if (!r.meta.changes) {
		await c.env.FILES.delete(blob);
		conflict(await getObj(c, key));
	}
	await c.env.DB.batch([
		c.env.DB.prepare("UPDATE users SET seq = seq + 1, used_bytes = MAX(0, used_bytes + ?) WHERE id = ?").bind(delta, c.userId),
		c.env.DB.prepare("UPDATE objects SET seq = (SELECT seq FROM users WHERE id = ?) WHERE user_id = ? AND key = ?").bind(c.userId, c.userId, key),
	]);
	if (oldBlob) await c.env.FILES.delete(oldBlob);
	return json({ key, rev: n, sha256: sha, size });
}

export async function changes(c: Authed, url: URL): Promise<Response> {
	await mustRead(c);
	const since = int(url.searchParams.get("since"), 0, Number.MAX_SAFE_INTEGER, 0);
	const limit = int(url.searchParams.get("limit"), 1, 1000, 500);
	const { results } = await c.env.DB.prepare("SELECT key, size, sha256, rev, seq, deleted, mtime FROM objects WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?").bind(c.userId, since, limit + 1).all<any>();
	const rows = results ?? [];
	const more = rows.length > limit;
	const items = rows.slice(0, limit).map((r: any) => ({ ...r, deleted: !!r.deleted }));
	return json({ items, cursor: items.length ? items[items.length - 1].seq : since, hasMore: more });
}

export async function putFile(c: Authed, req: Request, url: URL): Promise<Response> {
	const e = await mustUpload(c);
	const key = cleanKey(url.searchParams.get("key"));
	const sha = req.headers.get("x-sha256") ?? "";
	const baseRev = int(req.headers.get("x-base-rev"), 0, Number.MAX_SAFE_INTEGER);
	const mtime = int(req.headers.get("x-mtime"), 0, Number.MAX_SAFE_INTEGER, 0);
	const size = Number(req.headers.get("content-length"));
	if (!isSha(sha) || !Number.isInteger(size) || size < 0 || !req.body && size > 0) throw new HttpError(400, "bad_request", "X-Sha256 · Content-Length 가 필요합니다");
	if (size > MAX_SINGLE) throw new HttpError(413, "use_multipart", "큰 파일은 나눠 올리세요");
	const { cur, delta } = await precheck(c, key, size, baseRev, e);
	if (alive(cur)?.sha256 === sha) return json({ key, rev: cur!.rev, sha256: sha, size, unchanged: true });
	const blob = await blobKey(c, key, baseRev + 1);
	try {
		await c.env.FILES.put(blob, size ? req.body : new Uint8Array(0), { sha256: sha });
	} catch {
		throw new HttpError(422, "checksum", "올린 내용이 X-Sha256 과 다릅니다. 다시 올리세요");
	}
	return commit(c, key, size, sha, baseRev, mtime, delta, blob, cur && !cur.deleted ? await blobKey(c, key, cur.rev) : null);
}

export async function getFile(c: Authed, req: Request, url: URL): Promise<Response> {
	await mustRead(c);
	const key = cleanKey(url.searchParams.get("key"));
	const o = alive(await getObj(c, key));
	if (!o) throw new HttpError(404, "not_found");
	const name = await blobKey(c, key, o.rev);
	const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "");
	const start = m ? Number(m[1]) : 0;
	if (m && start >= o.size && o.size > 0) throw new HttpError(416, "bad_range");
	const end = m && m[2] ? Math.min(Number(m[2]), o.size - 1) : o.size - 1;
	const body = await c.env.FILES.get(name, m ? { range: { offset: start, length: Math.max(0, end - start + 1) } } : undefined);
	if (!body) throw new HttpError(404, "missing_blob", "파일 내용이 서버에 없습니다");
	const h = { "content-type": "application/octet-stream", "x-sha256": o.sha256, "x-rev": String(o.rev), "cache-control": "no-store", "accept-ranges": "bytes" };
	if (m) return new Response(body.body, { status: 206, headers: { ...h, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${o.size}` } });
	return new Response(body.body, { headers: { ...h, "content-length": String(o.size) } });
}

export async function deleteFile(c: Authed, url: URL): Promise<Response> {
	await mustRead(c); // 만료 뒤에도 지우기는 된다(공간 정리)
	const key = cleanKey(url.searchParams.get("key"));
	const baseRev = int(url.searchParams.get("base_rev"), 0, Number.MAX_SAFE_INTEGER);
	const cur = await getObj(c, key);
	if (!cur || cur.deleted) return json({ key, deleted: true });
	if (cur.rev !== baseRev) conflict(cur);
	const r = await c.env.DB.prepare("UPDATE objects SET deleted = 1, rev = rev + 1, size = 0, device_id = ?, updated_at = ? WHERE user_id = ? AND key = ? AND rev = ? AND deleted = 0").bind(c.deviceId, c.now, c.userId, key, baseRev).run();
	if (!r.meta.changes) conflict(await getObj(c, key));
	await c.env.DB.batch([
		c.env.DB.prepare("UPDATE users SET seq = seq + 1, used_bytes = MAX(0, used_bytes - ?) WHERE id = ?").bind(cur.size, c.userId),
		c.env.DB.prepare("UPDATE objects SET seq = (SELECT seq FROM users WHERE id = ?) WHERE user_id = ? AND key = ?").bind(c.userId, c.userId, key),
	]);
	await c.env.FILES.delete(await blobKey(c, key, cur.rev));
	return json({ key, deleted: true, rev: cur.rev + 1 });
}

// ── 큰 파일 나눠 올리기 ────────────────────────────────────────

async function getUpload(c: Authed, id: string) {
	const u = await c.env.DB.prepare("SELECT * FROM uploads WHERE id = ? AND user_id = ?").bind(id, c.userId).first<any>();
	if (!u) throw new HttpError(404, "not_found", "올리던 파일을 찾지 못했습니다");
	return u;
}

export async function startUpload(c: Authed, req: Request): Promise<Response> {
	const e = await mustUpload(c);
	const b = await readJson(req);
	const key = cleanKey(b.key);
	const size = int(b.size, 1, MAX_FILE);
	if (!isSha(b.sha256)) throw new HttpError(400, "bad_request", "sha256 이 필요합니다");
	const baseRev = int(b.baseRev, 0, Number.MAX_SAFE_INTEGER);
	const { cur } = await precheck(c, key, size, baseRev, e);
	if (alive(cur)?.sha256 === b.sha256) return json({ unchanged: true, rev: cur!.rev });
	// 같은 파일로 올리던 것이 있으면 그것을 이어 쓴다(앱이 다시 켜져도 처음부터 올리지 않는다)
	const prev = await c.env.DB.prepare("SELECT id, size, sha256, base_rev FROM uploads WHERE user_id = ? AND key = ?").bind(c.userId, key).first<any>();
	if (prev && prev.sha256 === b.sha256 && prev.base_rev === baseRev && prev.size === size) return json({ uploadId: prev.id, partSize: PART_SIZE, resumed: true });
	if (prev) await dropUpload(c, prev.id);
	const blob = await blobKey(c, key, baseRev + 1);
	const mp = await c.env.FILES.createMultipartUpload(blob);
	const id = newId();
	await c.env.DB.prepare("INSERT INTO uploads (id, user_id, key, r2_key, r2_upload_id, size, sha256, base_rev, mtime, device_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
		.bind(id, c.userId, key, blob, mp.uploadId, size, b.sha256, baseRev, int(b.mtime, 0, Number.MAX_SAFE_INTEGER, 0), c.deviceId, c.now).run();
	return json({ uploadId: id, partSize: PART_SIZE });
}

export async function uploadStatus(c: Authed, id: string): Promise<Response> {
	await mustUpload(c);
	const u = await getUpload(c, id);
	const { results } = await c.env.DB.prepare("SELECT n, size FROM upload_parts WHERE upload_id = ? ORDER BY n").bind(id).all<{ n: number; size: number }>();
	return json({ uploadId: id, size: u.size, partSize: PART_SIZE, parts: results ?? [] });
}

export async function putPart(c: Authed, req: Request, id: string, n: number): Promise<Response> {
	await mustUpload(c);
	const u = await getUpload(c, id);
	if (!Number.isInteger(n) || n < 1 || n > 10_000) throw new HttpError(400, "bad_part");
	const size = Number(req.headers.get("content-length"));
	if (!Number.isInteger(size) || size <= 0 || size > MAX_PART || !req.body) throw new HttpError(400, "bad_request", "Content-Length 가 필요합니다");
	const part = await c.env.FILES.resumeMultipartUpload(u.r2_key, u.r2_upload_id).uploadPart(n, req.body);
	await c.env.DB.prepare("INSERT INTO upload_parts (upload_id, n, etag, size) VALUES (?,?,?,?) ON CONFLICT(upload_id, n) DO UPDATE SET etag = excluded.etag, size = excluded.size").bind(id, n, part.etag, size).run();
	return json({ n, etag: part.etag });
}

export async function completeUpload(c: Authed, id: string): Promise<Response> {
	const e = await mustUpload(c);
	const u = await getUpload(c, id);
	const { results } = await c.env.DB.prepare("SELECT n, etag, size FROM upload_parts WHERE upload_id = ? ORDER BY n").bind(id).all<{ n: number; etag: string; size: number }>();
	const parts = results ?? [];
	const total = parts.reduce((s, p) => s + p.size, 0);
	if (!parts.length || total !== u.size || parts.some((p, i) => p.n !== i + 1)) throw new HttpError(409, "incomplete", "올린 조각이 맞지 않습니다", { parts: parts.map((p) => p.n), size: total });
	// 올리는 사이 판 · 용량이 바뀌었을 수 있어 다시 본다
	const { cur, delta } = await precheck(c, u.key, u.size, u.base_rev, e).catch(async (err) => { if (err instanceof HttpError && err.status === 409) await dropUpload(c, id); throw err; });
	await c.env.FILES.resumeMultipartUpload(u.r2_key, u.r2_upload_id).complete(parts.map((p) => ({ partNumber: p.n, etag: p.etag })));
	await c.env.DB.batch([c.env.DB.prepare("DELETE FROM upload_parts WHERE upload_id = ?").bind(id), c.env.DB.prepare("DELETE FROM uploads WHERE id = ?").bind(id)]);
	return commit(c, u.key, u.size, u.sha256, u.base_rev, u.mtime, delta, u.r2_key, cur && !cur.deleted ? await blobKey(c, u.key, cur.rev) : null);
}

export async function dropUpload(c: Authed | { env: Authed["env"] }, id: string) {
	const u = await c.env.DB.prepare("SELECT r2_key, r2_upload_id FROM uploads WHERE id = ?").bind(id).first<any>();
	if (u) await c.env.FILES.resumeMultipartUpload(u.r2_key, u.r2_upload_id).abort().catch(() => {});
	await c.env.DB.batch([c.env.DB.prepare("DELETE FROM upload_parts WHERE upload_id = ?").bind(id), c.env.DB.prepare("DELETE FROM uploads WHERE id = ?").bind(id)]);
}

export async function abortUpload(c: Authed, id: string): Promise<Response> {
	await getUpload(c, id);
	await dropUpload(c, id);
	return json({ ok: true });
}

/** 클라우드 데이터를 모두 지운다 (보관 기간 30일이 끝났을 때 cron) */
export async function wipeUser(c: { env: Authed["env"] }, userId: string) {
	const ups = await c.env.DB.prepare("SELECT id FROM uploads WHERE user_id = ?").bind(userId).all<{ id: string }>();
	for (const u of ups.results ?? []) await dropUpload(c, u.id);
	for (let cursor: string | undefined; ;) {
		const page = await c.env.FILES.list({ prefix: `u/${userId}/`, cursor, limit: 500 });
		if (page.objects.length) await c.env.FILES.delete(page.objects.map((o) => o.key));
		if (!page.truncated) break;
		cursor = page.cursor;
	}
	await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM objects WHERE user_id = ?").bind(userId),
		c.env.DB.prepare("UPDATE users SET used_bytes = 0, seq = seq + 1 WHERE id = ?").bind(userId),
	]);
}

