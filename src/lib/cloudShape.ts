// 클라우드 설정 값의 모양 (2026.12.15) — settings.ts 가 읽고 cloud.ts 가 쓴다. cloud.ts 는 설정을 불러 settings.ts 가 바로 부르면 순환한다
export interface CloudSettings { enabled: boolean; mode: "all" | "select"; decks: string[] }
export const FREE_CLOUD: CloudSettings = { enabled: false, mode: "all", decks: [] };
/** 설정 파일의 cloud 칸을 고른다 — 모르는 값은 꺼짐 · 전체 */
export const normCloud = (v: any): CloudSettings => ({
	enabled: v?.enabled === true,
	mode: v?.mode === "select" ? "select" : "all",
	decks: Array.isArray(v?.decks) ? v.decks.filter((x: any) => typeof x === "string" && x && !/[\\/:]/.test(x)) : [],
});
