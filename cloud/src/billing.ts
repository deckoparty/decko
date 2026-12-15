// 결제 · 구독 : 월간 정기 결제. 권한은 Paddle 알림(webhook)을 서버가 받아 정하고, 앱의 말은 믿지 않는다.
//   첫 구독     checkout → Paddle 결제 페이지 → 알림(subscription.created) → 권한 켜짐
//   업그레이드  차액을 바로 결제(prorated_immediately)하고 곧바로 새 요금제 · 새 용량
//   다운그레이드 다음 결제일부터 : pending_plan 에 적어 두고, 결제일 36시간 안에 매일 도는 cron 이 Paddle 가격을 바꿔 다음 청구가 새 가격으로 나가게 한다
//   해지        다음 자동 결제만 취소(effective_from=next_billing_period) — period_end 까지 용량 · 동기화 그대로, 끝나기 전 해지 철회 가능
//   만료        동기화만 멈춘다. 30일간 데이터를 두고 내려받기 · 재구독을 받는다 (plans.ts · cron.ts)
import { entitlement, isPlan, PLANS, type PlanId, type SubRow } from "./plans";
import { ensureCustomer, paddle, planOfPrice, priceOf, verifyWebhook } from "./paddle";
import type { Authed, Ctx } from "./types";
import { HttpError, json, readJson, str } from "./util";

type FullSub = SubRow & { user_id: string; paddle_customer_id: string | null; paddle_subscription_id: string | null };

export const getSub = (c: Ctx, userId: string) => c.env.DB.prepare("SELECT * FROM subscriptions WHERE user_id = ?").bind(userId).first<FullSub>();

/** 앱이 보는 한 덩어리 : 로그인 사용자 · 요금제 · 사용량 · 다음 결제일 · 이용 종료 예정일 */
export async function me(c: Authed): Promise<Response> {
	const [user, sub] = await Promise.all([
		c.env.DB.prepare("SELECT id, email, name, used_bytes FROM users WHERE id = ?").bind(c.userId).first<any>(),
		getSub(c, c.userId),
	]);
	const e = entitlement(sub, c.now);
	return json({
		user: { id: user.id, email: user.email, name: user.name },
		usage: { used: user.used_bytes, quota: e.quota },
		entitlement: e,
		subscription: sub && e.state !== "none" ? {
			plan: sub.plan, status: sub.status, pendingPlan: sub.pending_plan,
			renewsAt: sub.cancel_at_period_end || sub.status === "canceled" ? null : sub.period_end,
			endsAt: e.endsAt, cancelAtPeriodEnd: !!sub.cancel_at_period_end,
		} : null,
		plans: Object.entries(PLANS).map(([id, p]) => ({ id, price: p.price, quota: p.quota, currency: "KRW" })),
	});
}

const needPlan = (v: unknown): PlanId => {
	if (!isPlan(v)) throw new HttpError(400, "bad_plan", "요금제가 올바르지 않습니다");
	return v;
};

/** 구독이 살아 있나 (결제한 기간 안) */
const live = (sub: FullSub | null, now: number) => !!sub && sub.period_end > now && !!sub.paddle_subscription_id;

export async function checkout(c: Authed, req: Request): Promise<Response> {
	const plan = needPlan((await readJson(req)).plan);
	const sub = await getSub(c, c.userId);
	if (live(sub, c.now)) throw new HttpError(409, "already_subscribed", "이미 구독 중입니다. 요금제 변경을 이용하세요");
	const user = await c.env.DB.prepare("SELECT email, name FROM users WHERE id = ?").bind(c.userId).first<{ email: string; name: string }>();
	const customerId = sub?.paddle_customer_id ?? (await ensureCustomer(c, user!.email, user!.name, c.userId));
	const txn = await paddle<{ checkout?: { url?: string } }>(c, "POST", "/transactions", {
		items: [{ price_id: priceOf(c.env, plan), quantity: 1 }],
		customer_id: customerId,
		custom_data: { user_id: c.userId },
	});
	const url = txn.checkout?.url;
	if (!url) throw new HttpError(502, "no_checkout", "결제 페이지를 만들지 못했습니다");
	return json({ url });
}

export async function changePlan(c: Authed, req: Request): Promise<Response> {
	const target = needPlan((await readJson(req)).plan);
	const sub = await getSub(c, c.userId);
	if (!sub || !live(sub, c.now)) throw new HttpError(409, "no_subscription", "구독 중이 아닙니다");
	if (sub.cancel_at_period_end || sub.status === "canceled") throw new HttpError(409, "canceling", "해지 예정입니다. 해지를 철회한 뒤 변경하세요");
	const cur = sub.plan as PlanId;
	const used = (await c.env.DB.prepare("SELECT used_bytes FROM users WHERE id = ?").bind(c.userId).first<{ used_bytes: number }>())!.used_bytes;

	if (target === cur) {
		// 예약해 둔 다운그레이드를 없앤다 (Paddle 가격은 결제일 직전에만 바꾸므로 지금은 건드릴 것이 없다)
		await c.env.DB.prepare("UPDATE subscriptions SET pending_plan = NULL, updated_at = ? WHERE user_id = ?").bind(c.now, c.userId).run();
		return json({ plan: cur, pendingPlan: null, applied: "none" });
	}
	if (PLANS[target].rank > PLANS[cur].rank) {
		// 차액 결제가 실패하면 Paddle 이 오류를 내므로 요금제는 그대로다
		await paddle(c, "PATCH", `/subscriptions/${sub.paddle_subscription_id}`, {
			items: [{ price_id: priceOf(c.env, target), quantity: 1 }], proration_billing_mode: "prorated_immediately",
		});
		await c.env.DB.prepare("UPDATE subscriptions SET plan = ?, pending_plan = NULL, updated_at = ? WHERE user_id = ?").bind(target, c.now, c.userId).run();
		return json({ plan: target, pendingPlan: null, applied: "now" });
	}
	await c.env.DB.prepare("UPDATE subscriptions SET pending_plan = ?, updated_at = ? WHERE user_id = ?").bind(target, c.now, c.userId).run();
	return json({ plan: cur, pendingPlan: target, applied: "next_period", takesEffectAt: sub.period_end, overQuota: used > PLANS[target].quota });
}

export async function cancel(c: Authed): Promise<Response> {
	const sub = await getSub(c, c.userId);
	if (!sub || !live(sub, c.now)) throw new HttpError(409, "no_subscription", "구독 중이 아닙니다");
	if (!sub.cancel_at_period_end) await paddle(c, "POST", `/subscriptions/${sub.paddle_subscription_id}/cancel`, { effective_from: "next_billing_period" });
	await c.env.DB.prepare("UPDATE subscriptions SET cancel_at_period_end = 1, pending_plan = NULL, updated_at = ? WHERE user_id = ?").bind(c.now, c.userId).run();
	return json({ endsAt: sub.period_end });
}

export async function resume(c: Authed): Promise<Response> {
	const sub = await getSub(c, c.userId);
	if (!sub || !live(sub, c.now) || !sub.cancel_at_period_end) throw new HttpError(409, "not_canceling", "해지 예정인 구독이 아닙니다");
	await paddle(c, "PATCH", `/subscriptions/${sub.paddle_subscription_id}`, { scheduled_change: null });
	await c.env.DB.prepare("UPDATE subscriptions SET cancel_at_period_end = 0, updated_at = ? WHERE user_id = ?").bind(c.now, c.userId).run();
	return json({ renewsAt: sub.period_end });
}

/** 결제 수단 바꾸기 · 영수증 : Paddle 고객 포털 주소 */
export async function portal(c: Authed): Promise<Response> {
	const sub = await getSub(c, c.userId);
	if (!sub?.paddle_customer_id) throw new HttpError(409, "no_subscription", "결제 내역이 없습니다");
	const r = await paddle<any>(c, "POST", `/customers/${sub.paddle_customer_id}/portal-sessions`, sub.paddle_subscription_id ? { subscription_ids: [sub.paddle_subscription_id] } : {});
	return json({ url: r.urls?.general?.overview ?? null });
}

export async function payments(c: Authed): Promise<Response> {
	const { results } = await c.env.DB.prepare("SELECT id, plan, amount, currency, origin, paid_at FROM payments WHERE user_id = ? ORDER BY paid_at DESC LIMIT 50").bind(c.userId).all();
	return json({ payments: results ?? [] });
}

// ── Paddle 알림 ───────────────────────────────────────────────

const ms = (iso: unknown) => (typeof iso === "string" && Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : null);

export async function webhook(c: Ctx, req: Request): Promise<Response> {
	const raw = await req.text();
	if (!(await verifyWebhook(c.env.PADDLE_WEBHOOK_SECRET, req.headers.get("paddle-signature"), raw, c.now))) throw new HttpError(401, "bad_signature");
	const ev = JSON.parse(raw);
	const id = str(ev.event_id, 100);
	if (!id) throw new HttpError(400, "bad_event");
	const first = await c.env.DB.prepare("INSERT OR IGNORE INTO webhook_events (id, received_at) VALUES (?,?)").bind(id, c.now).run();
	if (!first.meta.changes) return json({ ok: true, duplicate: true });
	try {
		const t = String(ev.event_type);
		if (t.startsWith("subscription.")) await onSubscription(c, ev.data);
		else if (t === "transaction.completed") await onTransaction(c, ev.data);
	} catch (e) {
		// 처리에 실패하면 기록을 지워 Paddle 이 다시 보낼 때 처리되게 한다
		await c.env.DB.prepare("DELETE FROM webhook_events WHERE id = ?").bind(id).run();
		throw e;
	}
	return json({ ok: true });
}

async function userFor(c: Ctx, d: any): Promise<string | null> {
	const uid = d?.custom_data?.user_id;
	if (typeof uid === "string") {
		const u = await c.env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(uid).first<{ id: string }>();
		if (u) return u.id;
	}
	if (d?.id && String(d.id).startsWith("sub_")) {
		const r = await c.env.DB.prepare("SELECT user_id FROM subscriptions WHERE paddle_subscription_id = ?").bind(d.id).first<{ user_id: string }>();
		if (r) return r.user_id;
	}
	return null;
}

async function onSubscription(c: Ctx, d: any) {
	const userId = await userFor(c, d);
	if (!userId) return; // 우리 사용자가 아닌 구독
	const paddlePlan = planOfPrice(c.env, d.items?.[0]?.price?.id);
	if (!paddlePlan) return;
	const old = await getSub(c, userId);
	const sameSub = old?.paddle_subscription_id === d.id;
	const status = d.status === "canceled" ? "canceled" : d.status === "past_due" ? "past_due" : "active";
	const end = ms(d.current_billing_period?.ends_at) ?? ms(d.next_billed_at);

	let plan: PlanId = paddlePlan, pending: string | null = null, periodEnd = end ?? old?.period_end ?? c.now;
	if (sameSub && old) {
		const renewed = end !== null && end > old.period_end;
		const curRank = isPlan(old.plan) ? PLANS[old.plan].rank : 0;
		if (!renewed && PLANS[paddlePlan].rank < curRank) { plan = old.plan as PlanId; pending = old.pending_plan ?? paddlePlan; } // 예약된 다운그레이드 : 다음 결제일까지 그대로
		else pending = renewed ? null : old.pending_plan;
		if (status === "canceled") periodEnd = Math.min(old.period_end, c.now);
	}
	const cancelAtEnd = d.scheduled_change?.action === "cancel" ? 1 : 0;
	const expiredAt = status === "canceled" ? periodEnd : null;
	await c.env.DB.prepare(
		`INSERT INTO subscriptions (user_id, paddle_customer_id, paddle_subscription_id, plan, pending_plan, status, period_end, cancel_at_period_end, expired_at, updated_at)
		 VALUES (?,?,?,?,?,?,?,?,?,?)
		 ON CONFLICT(user_id) DO UPDATE SET paddle_customer_id = excluded.paddle_customer_id, paddle_subscription_id = excluded.paddle_subscription_id,
		   plan = excluded.plan, pending_plan = excluded.pending_plan, status = excluded.status, period_end = excluded.period_end,
		   cancel_at_period_end = excluded.cancel_at_period_end, expired_at = excluded.expired_at, updated_at = excluded.updated_at`,
	).bind(userId, d.customer_id ?? old?.paddle_customer_id ?? null, d.id, plan, pending, status, periodEnd, status === "canceled" ? 0 : cancelAtEnd, expiredAt, c.now).run();
}

async function onTransaction(c: Ctx, d: any) {
	const userId = await userFor(c, d) ?? (d.subscription_id ? (await c.env.DB.prepare("SELECT user_id FROM subscriptions WHERE paddle_subscription_id = ?").bind(d.subscription_id).first<{ user_id: string }>())?.user_id : null);
	if (!userId) return;
	const plan = planOfPrice(c.env, d.items?.[0]?.price?.id);
	if (!plan) return;
	const total = Number(d.details?.totals?.grand_total ?? d.details?.totals?.total ?? 0); // KRW 는 소수점이 없어 그대로 원이다
	await c.env.DB.prepare("INSERT OR IGNORE INTO payments (id, user_id, plan, amount, currency, origin, paid_at) VALUES (?,?,?,?,?,?,?)")
		.bind(d.id, userId, plan, Number.isFinite(total) ? total : 0, d.currency_code ?? "KRW", String(d.origin ?? ""), ms(d.billed_at) ?? c.now).run();
}
