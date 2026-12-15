// 이전 설정 파일의 요금제 정보를 잃지 않도록 형식만 유지한다.
export type Plan = { pro: boolean; until: number };
export const FREE_PLAN: Plan = { pro: false, until: 0 };

/** 설정 파일의 plan 칸을 고른다 — 모르는 값은 무료 */
export const normPlan = (v: any): Plan => ({ pro: v?.pro === true, until: Number.isFinite(+v?.until) ? Math.max(0, +v.until) : 0 });
