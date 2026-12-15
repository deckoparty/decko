import type { CloudTier } from "./api";

// Display only. A purchase sends the tier, never the amount, to the authenticated
// service. An old settings.json plan has no effect on access or on local editing.
export const tiers = [
	{ id: "10gb", gb: 10, krw: 2900 },
	{ id: "50gb", gb: 50, krw: 5900 },
	{ id: "100gb", gb: 100, krw: 9900 },
] as const satisfies readonly { id: CloudTier; gb: number; krw: number }[];

// Shared by the plan screen and the opt-in action. Cloud totals are decimal GB.
export const syncLimits = (ko: boolean) => ko
	? "요금제는 계정 전체 저장량입니다. 파일 하나는 16 MiB, 덱 하나는 1 GB까지 동기화할 수 있습니다."
	: "Plans cover total account storage. Sync supports up to 16 MiB per file and 1 GB per deck.";
export const syncScope = (ko: boolean) => ko
	? "원본 PPTX, Git 기록, 대화는 동기화하지 않습니다."
	: "Original PPTX files, Git history, and chats do not sync.";

export const space = (n: number) => n >= 1e9 ? +(n / 1e9).toFixed(1) + " GB" : Math.ceil(n / 1e6) + " MB";
export const monthly = (krw: number, ko: boolean) =>
	ko ? "월 " + krw.toLocaleString("ko-KR") + "원" : "₩" + krw.toLocaleString("en-US") + " / month";
