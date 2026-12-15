// Decko 클라우드 동기화 서버 — Cloudflare Worker 하나. 상시 서버 없음.
// 길 : /auth/* (구글 로그인) · /v1/* (로그인한 기기만) · /webhooks/paddle (서명 확인) · /health
import { authenticate, exchangeToken, googleCallback, googleStart, listDevices, revokeDevice } from "./auth";
import * as billing from "./billing";
import { runCron } from "./cron";
import * as sync from "./sync";
import type { Ctx, Env } from "./types";
import { HttpError, json } from "./util";

export async function handle(req: Request, env: Env, now = Date.now(), f: typeof fetch = fetch): Promise<Response> {
	const c: Ctx = { env, now, fetch: f };
	const url = new URL(req.url);
	const { pathname: p } = url;
	const m = req.method;
	try {
		if (p === "/health") return json({ ok: true });
		if (p === "/auth/google/start" && m === "GET") return await googleStart(c, url);
		if (p === "/auth/google/callback" && m === "GET") return await googleCallback(c, url);
		if (p === "/auth/token" && m === "POST") return await exchangeToken(c, req);
		if (p === "/webhooks/paddle" && m === "POST") return await billing.webhook(c, req);
		if (!p.startsWith("/v1/")) throw new HttpError(404, "not_found");

		const a = await authenticate(c, req);
		if (p === "/v1/me" && m === "GET") return await billing.me(a);
		if (p === "/v1/devices" && m === "GET") return await listDevices(a);
		let r = /^\/v1\/devices\/([\w-]+)$/.exec(p);
		if (r && m === "DELETE") return await revokeDevice(a, r[1]);

		if (p === "/v1/billing/checkout" && m === "POST") return await billing.checkout(a, req);
		if (p === "/v1/billing/change" && m === "POST") return await billing.changePlan(a, req);
		if (p === "/v1/billing/cancel" && m === "POST") return await billing.cancel(a);
		if (p === "/v1/billing/resume" && m === "POST") return await billing.resume(a);
		if (p === "/v1/billing/portal" && m === "POST") return await billing.portal(a);
		if (p === "/v1/billing/payments" && m === "GET") return await billing.payments(a);

		if (p === "/v1/sync/changes" && m === "GET") return await sync.changes(a, url);
		if (p === "/v1/sync/files") {
			if (m === "PUT") return await sync.putFile(a, req, url);
			if (m === "GET") return await sync.getFile(a, req, url);
			if (m === "DELETE") return await sync.deleteFile(a, url);
		}
		if (p === "/v1/sync/uploads" && m === "POST") return await sync.startUpload(a, req);
		r = /^\/v1\/sync\/uploads\/([\w-]+)$/.exec(p);
		if (r && m === "GET") return await sync.uploadStatus(a, r[1]);
		if (r && m === "DELETE") return await sync.abortUpload(a, r[1]);
		r = /^\/v1\/sync\/uploads\/([\w-]+)\/parts\/(\d+)$/.exec(p);
		if (r && m === "PUT") return await sync.putPart(a, req, r[1], Number(r[2]));
		r = /^\/v1\/sync\/uploads\/([\w-]+)\/complete$/.exec(p);
		if (r && m === "POST") return await sync.completeUpload(a, r[1]);
		throw new HttpError(404, "not_found");
	} catch (e) {
		if (e instanceof HttpError) return json({ error: e.code, message: e.message, ...e.extra }, e.status);
		console.error(e);
		return json({ error: "internal", message: "서버 오류" }, 500);
	}
}

export default {
	fetch: (req: Request, env: Env) => handle(req, env),
	scheduled: (_: ScheduledController, env: Env, ctx: ExecutionContext) => { ctx.waitUntil(runCron({ env, now: Date.now(), fetch })); },
} satisfies ExportedHandler<Env>;
