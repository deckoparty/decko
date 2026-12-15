// 요금제 · 권한 계산. 요금제 사이의 차이는 클라우드 저장 용량뿐이다 (로컬 저장 · 기본 기능은 모두 무제한 무료).
export type PlanId = "basic" | "plus" | "pro";
export const GB = 1024 ** 3;
export const PLANS: Record<PlanId, { rank: number; price: number; quota: number }> = {
	basic: { rank: 1, price: 2900, quota: 10 * GB },
	plus: { rank: 2, price: 5900, quota: 50 * GB },
	pro: { rank: 3, price: 9900, quota: 100 * GB },
};
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];
export const isPlan = (v: unknown): v is PlanId => typeof v === "string" && v in PLANS;

/** 이용이 끝난 뒤 클라우드 데이터를 두는 날수 (그동안 내려받기 · 재구독 가능) */
export const RETAIN_DAYS = 30;
export const DAY = 86_400_000;

export interface SubRow {
	plan: string;
	pending_plan: string | null;
	status: string;
	period_end: number;
	cancel_at_period_end: number;
	expired_at: number | null;
}

/** 지금 이 사용자가 클라우드에서 무엇을 할 수 있나 — 서버가 매 요청마다 계산한다 */
export interface Entitlement {
	/** active 이용 중 · grace 만료 뒤 보관 기간(내려받기만) · none 구독한 적 없음 · deleted 보관 기간도 지남 */
	state: "active" | "grace" | "none" | "deleted";
	plan: PlanId | null;
	quota: number;
	canUpload: boolean;
	canRead: boolean;
	/** 이용 종료(예정)일 : 해지했거나 만료됐을 때만 */
	endsAt: number | null;
	/** 보관 기간이 끝나 데이터가 지워질 날 (grace 일 때) */
	deleteAt: number | null;
}

export function entitlement(sub: SubRow | null, now: number): Entitlement {
	const none: Entitlement = { state: "none", plan: null, quota: 0, canUpload: false, canRead: false, endsAt: null, deleteAt: null };
	if (!sub || !isPlan(sub.plan)) return none;
	// past_due 도 결제한 기간까지는 유지한다 (재시도 중에 막지 않는다)
	const live = sub.period_end > now;
	if (live) {
		const ends = sub.cancel_at_period_end || sub.status === "canceled" ? sub.period_end : null;
		return { state: "active", plan: sub.plan, quota: PLANS[sub.plan].quota, canUpload: true, canRead: true, endsAt: ends, deleteAt: null };
	}
	const expired = sub.expired_at ?? sub.period_end;
	const deleteAt = expired + RETAIN_DAYS * DAY;
	if (now < deleteAt) return { state: "grace", plan: sub.plan, quota: 0, canUpload: false, canRead: true, endsAt: expired, deleteAt };
	return { state: "deleted", plan: null, quota: 0, canUpload: false, canRead: false, endsAt: expired, deleteAt };
}
