// 요금제 값의 모양 (2026.12.10) — settings.ts 가 읽고 plan.ts 가 쓴다. plan.ts 는 설정 · 덱 상태를 불러 settings.ts 가 바로 부르면 순환한다
export type Plan = { pro: boolean; until: number };
export const FREE_PLAN: Plan = { pro: false, until: 0 };

/** 설정 파일의 plan 칸을 고른다 — 모르는 값은 무료 */
export const normPlan = (v: any): Plan => ({ pro: v?.pro === true, until: Number.isFinite(+v?.until) ? Math.max(0, +v.until) : 0 });

/** 지금 Pro 인지 — 기한이 지났으면 무료로 본다 */
export const isPro = (p: Plan, now = Date.now()) => p.pro && p.until > now;
