// 인증 : 구글 로그인만 쓴다. 가입 화면 · 비밀번호는 없다 — 구글 계정은 「누구의 클라우드인가」를 알아보는 데만 쓴다.
//
// 데스크톱 앱 흐름 (RFC 8252 · 루프백 + PKCE) — 구글 클라이언트 비밀은 이 서버에만 있고 앱에는 없다:
//   1) 앱이 127.0.0.1:<포트> 를 열고, 무작위 verifier 의 S256 해시(challenge)와 함께 브라우저로 /auth/google/start 를 연다
//   2) 서버가 구글로 보내고, 구글이 /auth/google/callback 으로 돌려보낸다. 서버가 코드를 구글 토큰으로 바꿔 사용자를 알아본다(없으면 만든다)
//   3) 서버가 한 번짜리 코드를 만들어 앱의 127.0.0.1:<포트> 로 돌려보낸다
//   4) 앱이 코드 + verifier 를 /auth/token 에 내밀면 서버가 해시를 맞춰 보고 기기 · 세션 토큰을 준다 (코드만 가로채서는 쓸 수 없다)
import type { Authed, Ctx } from "./types";
import { HttpError, int, json, newId, randomToken, readJson, safeEqual, sha256B64url, sha256Hex, str } from "./util";

const STATE_TTL = 10 * 60_000;
const CODE_TTL = 2 * 60_000;
export const SESSION_TTL = 90 * 86_400_000;
export const MAX_DEVICES = 20;

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";

export const redirectUri = (c: Ctx) => `${c.env.PUBLIC_URL.replace(/\/$/, "")}/auth/google/callback`;

export async function googleStart(c: Ctx, url: URL): Promise<Response> {
	const challenge = url.searchParams.get("challenge") ?? "";
	const clientState = url.searchParams.get("state") ?? "";
	const port = int(url.searchParams.get("port"), 1024, 65535);
	if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) || !/^[A-Za-z0-9_-]{8,128}$/.test(clientState)) throw new HttpError(400, "bad_request");
	const state = randomToken();
	await c.env.DB.prepare("INSERT INTO auth_states (state, challenge, port, client_state, expires_at) VALUES (?,?,?,?,?)")
		.bind(await sha256Hex(state), challenge, port, clientState, c.now + STATE_TTL).run();
	const q = new URLSearchParams({
		client_id: c.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(c), response_type: "code",
		scope: "openid email profile", state, prompt: "select_account",
	});
	return Response.redirect(`${GOOGLE_AUTH}?${q}`, 302);
}

function decodeIdToken(idToken: string): Record<string, any> {
	const part = idToken.split(".")[1];
	if (!part) throw new HttpError(502, "bad_id_token");
	const bin = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
	return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
}

const back = (port: number, params: Record<string, string>) => Response.redirect(`http://127.0.0.1:${port}/callback?${new URLSearchParams(params)}`, 302);

export async function googleCallback(c: Ctx, url: URL): Promise<Response> {
	const state = url.searchParams.get("state") ?? "";
	const stateHash = await sha256Hex(state);
	const row = await c.env.DB.prepare("SELECT challenge, port, client_state, expires_at FROM auth_states WHERE state = ?").bind(stateHash).first<{ challenge: string; port: number; client_state: string; expires_at: number }>();
	await c.env.DB.prepare("DELETE FROM auth_states WHERE state = ? OR expires_at < ?").bind(stateHash, c.now).run();
	if (!row || row.expires_at < c.now) throw new HttpError(400, "bad_state", "로그인 시간이 지났습니다. 앱에서 다시 시도하세요");
	const fail = (e: string) => back(row.port, { error: e, state: row.client_state });
	const code = url.searchParams.get("code");
	if (url.searchParams.get("error") || !code) return fail("denied");

	const res = await c.fetch(GOOGLE_TOKEN, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ code, client_id: c.env.GOOGLE_CLIENT_ID, client_secret: c.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(c), grant_type: "authorization_code" }),
	});
	if (!res.ok) return fail("google_failed");
	const idToken = decodeIdToken(((await res.json()) as any).id_token ?? "");
	// 토큰 엔드포인트에서 TLS 로 직접 받은 것이라 서명 검증은 생략해도 된다 (OpenID Connect Core 3.1.3.7) — 받는 이 · 발급자 · 기한은 확인한다
	const okIss = idToken.iss === "https://accounts.google.com" || idToken.iss === "accounts.google.com";
	if (idToken.aud !== c.env.GOOGLE_CLIENT_ID || !okIss || !(idToken.exp * 1000 > c.now) || !idToken.sub || !idToken.email || idToken.email_verified === false) return fail("bad_identity");

	// 처음이면 내부 사용자를 자동으로 만든다
	const existing = await c.env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(String(idToken.sub)).first<{ id: string }>();
	let userId = existing?.id;
	if (userId) {
		await c.env.DB.prepare("UPDATE users SET email = ?, name = ? WHERE id = ?").bind(String(idToken.email), str(idToken.name), userId).run();
	} else {
		userId = newId();
		await c.env.DB.prepare("INSERT INTO users (id, google_sub, email, name, created_at) VALUES (?,?,?,?,?)").bind(userId, String(idToken.sub), String(idToken.email), str(idToken.name), c.now).run();
	}
	const one = randomToken();
	await c.env.DB.prepare("INSERT INTO auth_codes (code_hash, user_id, challenge, expires_at) VALUES (?,?,?,?)").bind(await sha256Hex(one), userId, row.challenge, c.now + CODE_TTL).run();
	return back(row.port, { code: one, state: row.client_state });
}

export async function exchangeToken(c: Ctx, req: Request): Promise<Response> {
	const b = await readJson(req);
	const code = str(b.code, 200), verifier = str(b.verifier, 200);
	if (!code || verifier.length < 43) throw new HttpError(400, "bad_request");
	const hash = await sha256Hex(code);
	const row = await c.env.DB.prepare("SELECT user_id, challenge, expires_at FROM auth_codes WHERE code_hash = ?").bind(hash).first<{ user_id: string; challenge: string; expires_at: number }>();
	await c.env.DB.prepare("DELETE FROM auth_codes WHERE code_hash = ? OR expires_at < ?").bind(hash, c.now).run();
	if (!row || row.expires_at < c.now || !safeEqual(await sha256B64url(verifier), row.challenge)) throw new HttpError(400, "bad_code", "로그인 코드가 올바르지 않거나 지났습니다");

	const active = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE user_id = ? AND revoked_at IS NULL").bind(row.user_id).first<{ n: number }>();
	if ((active?.n ?? 0) >= MAX_DEVICES) throw new HttpError(409, "device_limit", `연결할 수 있는 기기는 ${MAX_DEVICES}대까지입니다. 쓰지 않는 기기를 해제하세요`);
	const deviceId = newId();
	const token = randomToken();
	await c.env.DB.batch([
		c.env.DB.prepare("INSERT INTO devices (id, user_id, name, platform, created_at, last_seen) VALUES (?,?,?,?,?,?)").bind(deviceId, row.user_id, str(b.deviceName, 80) || "이 기기", str(b.platform, 40), c.now, c.now),
		c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, device_id, created_at, expires_at) VALUES (?,?,?,?,?)").bind(await sha256Hex(token), row.user_id, deviceId, c.now, c.now + SESSION_TTL),
	]);
	const user = await c.env.DB.prepare("SELECT id, email, name FROM users WHERE id = ?").bind(row.user_id).first();
	return json({ token, deviceId, user });
}

/** Authorization: Bearer <토큰> 으로 사용자 · 기기를 알아낸다. 해제된 기기 · 지난 세션은 거절한다 */
export async function authenticate(c: Ctx, req: Request): Promise<Authed> {
	const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.get("authorization") ?? "");
	if (!m) throw new HttpError(401, "unauthorized");
	const hash = await sha256Hex(m[1]);
	const row = await c.env.DB.prepare(
		"SELECT s.user_id, s.device_id, s.expires_at, d.last_seen FROM sessions s JOIN devices d ON d.id = s.device_id WHERE s.token_hash = ? AND d.revoked_at IS NULL",
	).bind(hash).first<{ user_id: string; device_id: string; expires_at: number; last_seen: number }>();
	if (!row || row.expires_at < c.now) throw new HttpError(401, "unauthorized");
	// 쓸 때마다 기한을 밀어 주되, 쓰기는 5분에 한 번만
	if (c.now - row.last_seen > 5 * 60_000) {
		await c.env.DB.batch([
			c.env.DB.prepare("UPDATE devices SET last_seen = ? WHERE id = ?").bind(c.now, row.device_id),
			c.env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").bind(c.now + SESSION_TTL, hash),
		]);
	}
	return { ...c, userId: row.user_id, deviceId: row.device_id };
}

export async function listDevices(c: Authed): Promise<Response> {
	const { results } = await c.env.DB.prepare("SELECT id, name, platform, created_at, last_seen FROM devices WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at").bind(c.userId).all();
	return json({ devices: (results ?? []).map((d: any) => ({ ...d, current: d.id === c.deviceId })) });
}

/** 기기 연결 해제 : 그 기기의 세션을 모두 지운다. 이 기기 자신도 해제할 수 있다(앱의 「연결 해제」) */
export async function revokeDevice(c: Authed, id: string): Promise<Response> {
	const r = await c.env.DB.prepare("UPDATE devices SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL").bind(c.now, id, c.userId).run();
	if (!r.meta.changes) throw new HttpError(404, "not_found");
	await c.env.DB.prepare("DELETE FROM sessions WHERE device_id = ?").bind(id).run();
	return json({ ok: true });
}
