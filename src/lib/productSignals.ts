import { call, remote } from "./transport";

declare const __DECKO_ACCOUNT_USAGE__: boolean;
export const accountUsageBuild = __DECKO_ACCOUNT_USAGE__ && !remote;
declare const __DECKO_PRODUCT_SIGNALS__: boolean;
export const signalsBuild = typeof __DECKO_PRODUCT_SIGNALS__ !== "undefined" && __DECKO_PRODUCT_SIGNALS__ && !remote;
type Signal = "edit" | "add" | "create" | "present" | "pptx_start" | "pptx_complete" | "pptx_failed" |
	"pptx_held" | "pptx_retry" | "pdf_start" | "pdf_fallback" | "pdf_complete" | "pdf_failed" | "fast" | "medium" | "slow";
export type SignalState = { available: boolean; enabled: boolean; noticed: boolean; revision: number };

export function privacyAllows() {
	return typeof navigator !== "undefined" && navigator.doNotTrack !== "1" &&
		!(navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
}
export const productPreference = {
	read: () => call<SignalState>("ppt_signal_status"),
	set: (enabled: boolean, revision: number) => call<SignalState>("ppt_signal_set", { enabled, revision }),
};

// Never send action arguments. Native code owns the preference, current day and
// duplicate suppression. A web collaborator or background window is not an install.
let lastEdit = -Infinity;
export function feature(event: Signal) {
	if (!signalsBuild || !privacyAllows() || document.hidden || !document.hasFocus() || !navigator.onLine) return;
	if (event === "edit") {
		const now = performance.now();
		if (now - lastEdit < 60_000) return;
		lastEdit = now;
	}
	void call<void>("ppt_signal_event", { event, privacyAllows: true }).catch(() => {});
}
export function exportDuration(start: number) {
	const ms = performance.now() - start;
	if (ms >= 0) feature(ms < 3000 ? "fast" : ms < 15000 ? "medium" : "slow");
}
