// 매일 도는 일 (wrangler.toml [triggers]) :
//   1) 다음 결제일이 36시간 안인 다운그레이드를 Paddle 에 반영 — 다음 청구가 새 가격으로 나간다 (do_not_bill : 지금은 청구하지 않는다)
//   2) 이용이 끝난 지 30일 지난 사용자의 클라우드 데이터를 지운다
//   3) 7일 넘게 멈춘 나눠 올리기 정리
import { DAY, RETAIN_DAYS } from "./plans";
import { paddle, priceOf } from "./paddle";
import { dropUpload, wipeUser } from "./sync";
import type { Ctx } from "./types";
import { isPlan } from "./plans";

export async function runCron(c: Ctx) {
	const done = { downgrades: 0, purged: 0, uploads: 0, errors: 0 };
	const due = await c.env.DB.prepare(
		"SELECT user_id, pending_plan, paddle_subscription_id FROM subscriptions WHERE pending_plan IS NOT NULL AND cancel_at_period_end = 0 AND status = 'active' AND period_end > ? AND period_end <= ?",
	).bind(c.now, c.now + 36 * 3_600_000).all<any>();
	for (const s of due.results ?? []) {
		if (!isPlan(s.pending_plan) || !s.paddle_subscription_id) continue;
		try {
			await paddle(c, "PATCH", `/subscriptions/${s.paddle_subscription_id}`, { items: [{ price_id: priceOf(c.env, s.pending_plan), quantity: 1 }], proration_billing_mode: "do_not_bill" });
			done.downgrades++;
		} catch { done.errors++; }
	}

	const cutoff = c.now - RETAIN_DAYS * DAY;
	const gone = await c.env.DB.prepare(
		`SELECT s.user_id FROM subscriptions s WHERE s.period_end <= ? AND COALESCE(s.expired_at, s.period_end) <= ?
		   AND EXISTS (SELECT 1 FROM objects o WHERE o.user_id = s.user_id) LIMIT 20`,
	).bind(c.now, cutoff).all<{ user_id: string }>();
	for (const g of gone.results ?? []) {
		try { await wipeUser(c, g.user_id); done.purged++; } catch { done.errors++; }
	}

	const stale = await c.env.DB.prepare("SELECT id FROM uploads WHERE created_at < ? LIMIT 50").bind(c.now - 7 * DAY).all<{ id: string }>();
	for (const u of stale.results ?? []) { await dropUpload(c, u.id); done.uploads++; }
	return done;
}
