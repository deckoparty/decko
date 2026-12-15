import type { CloudTier } from "./api";

// Display only. A purchase sends the tier, never the amount, to the authenticated
// service. An old settings.json plan has no effect on access or on local editing.
export const tiers = [
	{ id: "10gb", gb: 10, krw: 2900 },
	{ id: "50gb", gb: 50, krw: 5900 },
	{ id: "100gb", gb: 100, krw: 9900 },
] as const satisfies readonly { id: CloudTier; gb: number; krw: number }[];

export const space = (n: number) => n >= 1e9 ? +(n / 1e9).toFixed(1) + " GB" : Math.ceil(n / 1e6) + " MB";
export const monthly = (krw: number, ko: boolean) =>
	ko ? "월 " + krw.toLocaleString("ko-KR") + "원" : "₩" + krw.toLocaleString("en-US") + " / month";
