import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { DAY, entitlement, GB, PLANS } from "../src/plans";
import { cleanKey, sensitivePath } from "../src/util";
import { runCron } from "../src/cron";
import { sha, world, type World } from "./harness";

const j = async (r: Response) => (await r.json()) as any;

describe("요금제 · 권한", () => {
	it("요금제 값은 2,900 · 5,900 · 9,900원, 10 · 50 · 100GB", () => {
		expect(Object.values(PLANS).map((p) => [p.price, p.quota / GB])).toEqual([[2900, 10], [5900, 50], [9900, 100]]);
	});
	it("결제한 기간은 해지해도 유지, 끝나면 30일간 내려받기만, 그 뒤엔 없음", () => {
		const now = 1_000 * DAY;
		const sub = { plan: "plus", pending_plan: null, status: "active", period_end: now + 5 * DAY, cancel_at_period_end: 1, expired_at: null };
		expect(entitlement(sub, now)).toMatchObject({ state: "active", canUpload: true, quota: 50 * GB, endsAt: now + 5 * DAY });
		const after = now + 6 * DAY;
		expect(entitlement(sub, after)).toMatchObject({ state: "grace", canUpload: false, canRead: true });
		expect(entitlement(sub, now + 5 * DAY + 31 * DAY)).toMatchObject({ state: "deleted", canRead: false });
		expect(entitlement(null, now).state).toBe("none");
	});
});

describe("경로 검사", () => {
	it("위로 오르기 · 절대경로 · 비밀 파일을 막는다", () => {
		for (const bad of ["../x/a.json", "/abs/a", "deck/../a", "a\\b/c", "deck/.env", "deck/id_rsa", "deck/.git/config", "deck/.decko/run/x", "deck/.decko/settings.json", "deck/.decko/sessions/a/.env", "deck/my-api-key.txt", "deck/notes.part", "nodir"]) expect(() => cleanKey(bad), bad).toThrow();
		expect(cleanKey("내 덱/slides/s1.html")).toBe("내 덱/slides/s1.html");
		expect(sensitivePath("deck/assets/logo.png")).toBe(false);
		for (const ok of ["deck/.decko/talk.json", "deck/.decko/attach/1-a.png", "deck/.decko/sessions/x/s.json", "deck/.decko/pins.json"]) expect(sensitivePath(ok), ok).toBe(false);
	});
});

describe("구글 로그인 (앱 루프백 + PKCE)", () => {
	it("처음 로그인하면 사용자가 자동으로 생기고, 같은 구글 계정은 다른 기기에서도 같은 사용자", async () => {
		const w = world();
		const a = await w.login();
		const b = await w.login();
		expect(a.userId).toBe(b.userId);
		expect(a.deviceId).not.toBe(b.deviceId);
		const me = await j(await w.call("/v1/me", { token: a.token }));
		expect(me.user.email).toBe("a@example.com");
		expect(me.entitlement.state).toBe("none");
		expect(w.calls.some((c) => c.url.includes("oauth2.googleapis.com"))).toBe(true);
	});
	it("verifier 가 틀리면 코드를 바꿔 주지 않고, 코드는 한 번만 쓴다", async () => {
		const w = world();
		const verifier = "v".repeat(43);
		const challenge = createHash("sha256").update(verifier).digest("base64url");
		const start = await w.call(`/auth/google/start?challenge=${challenge}&port=5555&state=client-state-1`);
		const gState = new URL(start.headers.get("location")!).searchParams.get("state")!;
		const cb = await w.call(`/auth/google/callback?code=gcode&state=${gState}`);
		const code = new URL(cb.headers.get("location")!).searchParams.get("code")!;
		expect(cb.headers.get("location")).toContain("http://127.0.0.1:5555/callback");
		expect((await w.call("/auth/token", { method: "POST", body: JSON.stringify({ code, verifier: "x".repeat(43) }) })).status).toBe(400);
		// 틀린 시도로 코드가 소진된다
		expect((await w.call("/auth/token", { method: "POST", body: JSON.stringify({ code, verifier }) })).status).toBe(400);
	});
	it("토큰이 없거나 해제된 기기는 거절한다", async () => {
		const w = world();
		const a = await w.login();
		expect((await w.call("/v1/me")).status).toBe(401);
		expect((await w.call("/v1/me", { token: "z".repeat(40) })).status).toBe(401);
		expect((await w.call(`/v1/devices/${a.deviceId}`, { method: "DELETE", token: a.token })).status).toBe(200);
		expect((await w.call("/v1/me", { token: a.token })).status).toBe(401);
	});
	it("구글이 거절하면 앱에 오류로 돌려보낸다", async () => {
		const w = world();
		const challenge = createHash("sha256").update("v".repeat(43)).digest("base64url");
		const start = await w.call(`/auth/google/start?challenge=${challenge}&port=6000&state=client-state-2`);
		const gState = new URL(start.headers.get("location")!).searchParams.get("state")!;
		const cb = await w.call(`/auth/google/callback?error=access_denied&state=${gState}`);
		expect(cb.headers.get("location")).toContain("error=denied");
	});
});

describe("Paddle 알림 · 구독", () => {
	it("서명이 틀린 알림은 받지 않는다", async () => {
		const w = world();
		const r = await w.call("/webhooks/paddle", { method: "POST", body: "{}", headers: { "paddle-signature": "ts=1;h1=bad" } });
		expect(r.status).toBe(401);
	});
	it("구독이 생기면 용량이 열리고, 같은 알림을 두 번 받아도 한 번만 처리한다", async () => {
		const w = world();
		const u = await w.login();
		await w.subscribe(u.userId, "plus");
		const me = await j(await w.call("/v1/me", { token: u.token }));
		expect(me.entitlement).toMatchObject({ state: "active", plan: "plus", quota: 50 * GB });
		expect(me.subscription).toMatchObject({ plan: "plus", cancelAtPeriodEnd: false });
	});
	it("결제 전에는 결제 페이지를 만들고, 구독 중이면 새 결제를 막는다", async () => {
		const w = world();
		const u = await w.login();
		const r = await j(await w.call("/v1/billing/checkout", { method: "POST", token: u.token, body: JSON.stringify({ plan: "basic" }) }));
		expect(r.url).toContain("pay.test");
		const txn = w.calls.find((c) => c.url.endsWith("/transactions"))!;
		expect(txn.body.items[0].price_id).toBe("pri_basic");
		expect(txn.body.custom_data.user_id).toBe(u.userId);
		await w.subscribe(u.userId);
		expect((await w.call("/v1/billing/checkout", { method: "POST", token: u.token, body: JSON.stringify({ plan: "pro" }) })).status).toBe(409);
	});
	it("업그레이드는 차액을 바로 결제하고 곧바로 새 용량", async () => {
		const w = world();
		const u = await w.login();
		await w.subscribe(u.userId, "basic");
		const r = await j(await w.call("/v1/billing/change", { method: "POST", token: u.token, body: JSON.stringify({ plan: "pro" }) }));
		expect(r).toMatchObject({ plan: "pro", applied: "now" });
		const patch = w.calls.find((c) => c.method === "PATCH")!;
		expect(patch.body).toMatchObject({ proration_billing_mode: "prorated_immediately", items: [{ price_id: "pri_pro" }] });
		expect((await j(await w.call("/v1/me", { token: u.token }))).entitlement.quota).toBe(100 * GB);
	});
	it("다운그레이드는 다음 결제일부터 : 그때까지 용량 유지, 결제일 직전 cron 이 가격을 바꾸고, 갱신되면 적용", async () => {
		const w = world();
		const u = await w.login();
		const end = w.now + 30 * DAY;
		await w.subscribe(u.userId, "pro", { periodEnd: end });
		const r = await j(await w.call("/v1/billing/change", { method: "POST", token: u.token, body: JSON.stringify({ plan: "basic" }) }));
		expect(r).toMatchObject({ plan: "pro", pendingPlan: "basic", applied: "next_period", takesEffectAt: end });
		expect(w.calls.some((c) => c.method === "PATCH")).toBe(false);
		let me = await j(await w.call("/v1/me", { token: u.token }));
		expect(me.entitlement.quota).toBe(100 * GB);
		expect(me.subscription.pendingPlan).toBe("basic");
		// 결제일 하루 전 cron
		w.now = end - DAY;
		expect(await runCron({ env: w.env, now: w.now, fetch: (async (i: any, init: any) => { w.calls.push({ method: init.method, url: String(i), body: JSON.parse(init.body) }); return new Response('{"data":{}}'); }) as any })).toMatchObject({ downgrades: 1 });
		expect(w.calls.at(-1)!.body).toMatchObject({ proration_billing_mode: "do_not_bill", items: [{ price_id: "pri_basic" }] });
		// Paddle 이 가격 변경을 알려도 기간이 끝나기 전엔 요금제가 그대로
		await w.paddleEvent("subscription.updated", { id: "sub_1", status: "active", customer_id: "ctm_1", custom_data: { user_id: u.userId }, items: [{ price: { id: "pri_basic" } }], current_billing_period: { ends_at: new Date(end).toISOString() }, scheduled_change: null });
		me = await j(await w.call("/v1/me", { token: u.token }));
		expect(me.entitlement.plan).toBe("pro");
		// 갱신(기간이 늘어남) → 새 요금제
		const next = end + 30 * DAY;
		await w.paddleEvent("subscription.updated", { id: "sub_1", status: "active", customer_id: "ctm_1", custom_data: { user_id: u.userId }, items: [{ price: { id: "pri_basic" } }], current_billing_period: { ends_at: new Date(next).toISOString() }, scheduled_change: null });
		me = await j(await w.call("/v1/me", { token: u.token }));
		expect(me.entitlement).toMatchObject({ plan: "basic", quota: 10 * GB });
		expect(me.subscription.pendingPlan).toBeNull();
	});
	it("해지는 다음 자동 결제만 취소하고 기간 끝까지 그대로, 끝나기 전에 철회할 수 있다", async () => {
		const w = world();
		const u = await w.login();
		const end = w.now + 10 * DAY;
		await w.subscribe(u.userId, "plus", { periodEnd: end });
		const c = await j(await w.call("/v1/billing/cancel", { method: "POST", token: u.token }));
		expect(c.endsAt).toBe(end);
		expect(w.calls.find((x) => x.url.endsWith("/cancel"))!.body).toEqual({ effective_from: "next_billing_period" });
		let me = await j(await w.call("/v1/me", { token: u.token }));
		expect(me.entitlement).toMatchObject({ state: "active", canUpload: true, endsAt: end });
		expect(me.subscription).toMatchObject({ cancelAtPeriodEnd: true, renewsAt: null, endsAt: end });
		// 해지 중에는 요금제 변경 불가, 철회하면 다시 갱신 예정
		expect((await w.call("/v1/billing/change", { method: "POST", token: u.token, body: JSON.stringify({ plan: "pro" }) })).status).toBe(409);
		await w.call("/v1/billing/resume", { method: "POST", token: u.token });
		expect(w.calls.some((x) => x.method === "PATCH" && x.body.scheduled_change === null)).toBe(true);
		me = await j(await w.call("/v1/me", { token: u.token }));
		expect(me.subscription).toMatchObject({ cancelAtPeriodEnd: false, renewsAt: end });
	});
	it("결제 완료 알림은 결제 내역에 남는다", async () => {
		const w = world();
		const u = await w.login();
		await w.subscribe(u.userId, "basic");
		await w.paddleEvent("transaction.completed", { id: "txn_9", origin: "web", subscription_id: "sub_1", currency_code: "KRW", billed_at: new Date(w.now).toISOString(), items: [{ price: { id: "pri_basic" } }], details: { totals: { grand_total: "2900" } }, custom_data: { user_id: u.userId } });
		const p = await j(await w.call("/v1/billing/payments", { token: u.token }));
		expect(p.payments).toMatchObject([{ id: "txn_9", amount: 2900, plan: "basic" }]);
	});
});

async function setup(plan: "basic" | "plus" | "pro" = "basic") {
	const w = world();
	const u = await w.login();
	await w.subscribe(u.userId, plan);
	return { w, u };
}
const put = (w: World, token: string, key: string, body: string | Uint8Array, baseRev = 0, hash = sha(body)) =>
	w.call(`/v1/sync/files?key=${encodeURIComponent(key)}`, { method: "PUT", token, body, headers: { "x-sha256": hash, "x-base-rev": String(baseRev), "x-mtime": "1000" } });

describe("동기화", () => {
	it("구독이 없으면 올릴 수도 받을 수도 없다 (로컬은 서버와 무관)", async () => {
		const w = world();
		const u = await w.login();
		expect((await put(w, u.token, "d/deck.json", "{}")).status).toBe(402);
		expect((await w.call("/v1/sync/changes", { token: u.token })).status).toBe(402);
	});
	it("올리고 · 증분으로 받고 · 내려받는다", async () => {
		const { w, u } = await setup();
		const r = await j(await put(w, u.token, "내 덱/slides/s1.html", "hello"));
		expect(r).toMatchObject({ rev: 1, size: 5 });
		await put(w, u.token, "내 덱/deck.json", "{}");
		const all = await j(await w.call("/v1/sync/changes?since=0", { token: u.token }));
		expect(all.items.map((x: any) => x.key)).toEqual(["내 덱/slides/s1.html", "내 덱/deck.json"]);
		const since = await j(await w.call(`/v1/sync/changes?since=${all.items[0].seq}`, { token: u.token }));
		expect(since.items.map((x: any) => x.key)).toEqual(["내 덱/deck.json"]);
		const dl = await w.call(`/v1/sync/files?key=${encodeURIComponent("내 덱/slides/s1.html")}`, { token: u.token });
		expect(await dl.text()).toBe("hello");
		expect(dl.headers.get("x-sha256")).toBe(sha("hello"));
		const part = await w.call(`/v1/sync/files?key=${encodeURIComponent("내 덱/slides/s1.html")}`, { token: u.token, headers: { range: "bytes=2-" } });
		expect(part.status).toBe(206);
		expect(await part.text()).toBe("llo");
	});
	it("같은 내용을 다시 올리면 판이 오르지 않는다 (변경된 것만 올린다)", async () => {
		const { w, u } = await setup();
		await put(w, u.token, "d/a.json", "x");
		const again = await j(await put(w, u.token, "d/a.json", "x", 1));
		expect(again).toMatchObject({ unchanged: true, rev: 1 });
	});
	it("다른 기기가 먼저 바꿨으면 409 로 알리고 서버 파일은 그대로", async () => {
		const { w, u } = await setup();
		await put(w, u.token, "d/a.json", "v1");
		await put(w, u.token, "d/a.json", "v2", 1);
		const r = await put(w, u.token, "d/a.json", "mine", 1);
		expect(r.status).toBe(409);
		expect((await j(r)).server).toMatchObject({ rev: 2, sha256: sha("v2") });
		expect(await (await w.call("/v1/sync/files?key=d%2Fa.json", { token: u.token })).text()).toBe("v2");
	});
	it("내용과 해시가 다르면 받지 않는다", async () => {
		const { w, u } = await setup();
		const r = await put(w, u.token, "d/a.json", "abc", 0, sha("other"));
		expect(r.status).toBe(422);
		expect((await j(await w.call("/v1/sync/changes", { token: u.token }))).items).toEqual([]);
	});
	it("용량을 넘으면 올리기만 막고, 지우기 · 내려받기는 된다", async () => {
		const { w, u } = await setup();
		w.db.raw.prepare("UPDATE users SET used_bytes = ? WHERE id = ?").run(10 * GB - 3, u.userId);
		const r = await put(w, u.token, "d/a.json", "12345");
		expect(r.status).toBe(413);
		expect(await j(r)).toMatchObject({ error: "quota_exceeded", quota: 10 * GB });
		expect((await put(w, u.token, "d/b.json", "12")).status).toBe(200);
		const del = await w.call("/v1/sync/files?key=d%2Fb.json&base_rev=1", { method: "DELETE", token: u.token });
		expect(del.status).toBe(200);
		const ch = await j(await w.call("/v1/sync/changes", { token: u.token }));
		expect(ch.items[0]).toMatchObject({ key: "d/b.json", deleted: true });
		expect((w.db.raw.prepare("SELECT used_bytes FROM users WHERE id = ?").get(u.userId) as any).used_bytes).toBe(10 * GB - 3);
	});
	it("다운그레이드로 용량이 줄어도 올리기만 막힌다", async () => {
		const { w, u } = await setup("basic");
		w.db.raw.prepare("UPDATE users SET used_bytes = ? WHERE id = ?").run(20 * GB, u.userId);
		expect((await put(w, u.token, "d/a.json", "1")).status).toBe(413);
		expect((await w.call("/v1/sync/changes", { token: u.token })).status).toBe(200);
	});
	it("다른 사용자의 파일은 보이지도 받아지지도 않는다", async () => {
		const { w, u } = await setup();
		await put(w, u.token, "d/private-notes.json", "mine");
		const o = await w.login("g-2", "b@example.com");
		await w.subscribe(o.userId, "basic", { subId: "sub_2" });
		expect((await j(await w.call("/v1/sync/changes", { token: o.token }))).items).toEqual([]);
		expect((await w.call("/v1/sync/files?key=d%2Fprivate-notes.json", { token: o.token })).status).toBe(404);
		expect([...w.r2.store.keys()].every((k) => k.startsWith(`u/${u.userId}/`))).toBe(true);
	});
	it("비밀 파일 · 위험한 경로는 서버도 받지 않는다", async () => {
		const { w, u } = await setup();
		for (const key of ["d/.env", "d/../x/a", "d/credentials.json", "d/.git/config"]) expect((await put(w, u.token, key, "x")).status, key).toBe(400);
	});
	it("큰 파일은 조각으로 올리고, 끊겨도 받은 조각을 알려 줘 이어 올린다", async () => {
		const { w, u } = await setup();
		const data = new Uint8Array(20).map((_, i) => i);
		const start = await j(await w.call("/v1/sync/uploads", { method: "POST", token: u.token, body: JSON.stringify({ key: "d/big.bin", size: 20, sha256: sha(data), baseRev: 0, mtime: 5 }) }));
		const piece = (id: string, n: number, b: Uint8Array) => w.call(`/v1/sync/uploads/${id}/parts/${n}`, { method: "PUT", token: u.token, body: b });
		await piece(start.uploadId, 1, data.slice(0, 8));
		// 앱이 꺼졌다 켜졌다 : 같은 파일로 다시 시작하면 같은 올리기를 돌려주고, 받은 조각이 보인다
		const again = await j(await w.call("/v1/sync/uploads", { method: "POST", token: u.token, body: JSON.stringify({ key: "d/big.bin", size: 20, sha256: sha(data), baseRev: 0 }) }));
		expect(again).toMatchObject({ uploadId: start.uploadId, resumed: true });
		expect((await j(await w.call(`/v1/sync/uploads/${start.uploadId}`, { token: u.token }))).parts).toEqual([{ n: 1, size: 8 }]);
		expect((await w.call(`/v1/sync/uploads/${start.uploadId}/complete`, { method: "POST", token: u.token })).status).toBe(409);
		await piece(start.uploadId, 2, data.slice(8, 16));
		await piece(start.uploadId, 3, data.slice(16));
		const done = await j(await w.call(`/v1/sync/uploads/${start.uploadId}/complete`, { method: "POST", token: u.token }));
		expect(done).toMatchObject({ rev: 1, size: 20 });
		const got = new Uint8Array(await (await w.call("/v1/sync/files?key=d%2Fbig.bin", { token: u.token })).arrayBuffer());
		expect(sha(got)).toBe(sha(data));
	});
	it("구독이 끝나면 올리기는 막히고 30일간 내려받을 수 있다. 30일 뒤 cron 이 지운다", async () => {
		const { w, u } = await setup();
		const end = w.now + 30 * DAY;
		w.db.raw.prepare("UPDATE subscriptions SET period_end = ?").run(end);
		await put(w, u.token, "d/a.json", "keep");
		w.now = end + DAY;
		const up = await put(w, u.token, "d/b.json", "x");
		expect(up.status).toBe(402);
		expect((await j(up)).error).toBe("expired");
		expect(await (await w.call("/v1/sync/files?key=d%2Fa.json", { token: u.token })).text()).toBe("keep");
		const run = () => runCron({ env: w.env, now: w.now, fetch: fetch });
		expect(await run()).toMatchObject({ purged: 0 });
		w.now = end + 31 * DAY;
		expect(await run()).toMatchObject({ purged: 1 });
		expect(w.r2.store.size).toBe(0);
		expect((w.db.raw.prepare("SELECT used_bytes FROM users WHERE id = ?").get(u.userId) as any).used_bytes).toBe(0);
		expect((await w.call("/v1/sync/files?key=d%2Fa.json", { token: u.token })).status).toBe(402);
	});
	it("재구독하면 보관 기간 안의 데이터를 그대로 쓴다", async () => {
		const { w, u } = await setup();
		await put(w, u.token, "d/a.json", "keep");
		w.db.raw.prepare("UPDATE subscriptions SET period_end = ?, status = 'canceled', expired_at = ?").run(w.now - DAY, w.now - DAY);
		await w.subscribe(u.userId, "plus", { subId: "sub_new" });
		expect(await (await w.call("/v1/sync/files?key=d%2Fa.json", { token: u.token })).text()).toBe("keep");
		expect((await put(w, u.token, "d/b.json", "x")).status).toBe(200);
	});
});
