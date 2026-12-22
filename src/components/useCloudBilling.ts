import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type CloudLibrary, type CloudPlan, type CloudTier, type UpgradeQuote } from "../lib/api";

type Job = "read" | "checkout" | "portal" | "cancel" | "preview" | "upgrade" | "voucher";
type ClosePhase = "checking" | "discarded" | "pending" | "failed" | "done";
type NativeClose = { cancel?: Exclude<ClosePhase, "done"> };
type Pending = { kind: "checkout" | "portal" | "verify" | "upgrade"; tier?: CloudTier; native?: boolean };
type Action = () => Promise<void>;

// Only the native app sends cancellation for a particular checkout on X.
// All purchase buttons still depend on a fresh authenticated ledger read.
export function useCloudBilling(enabled: boolean) {
	const [info, setInfo] = useState<CloudPlan>();
	const [pending, setPending] = useState<Pending>();
	const [quote, setQuote] = useState<UpgradeQuote>();
	const [job, setJob] = useState<Job>();
	const [error, setError] = useState("");
	const [choice, setChoice] = useState<CloudTier>();
	const [closePhase, setClosePhase] = useState<ClosePhase>();
	const scope = useRef<string | undefined>(undefined);
	const working = useRef(false);
	const reread = useRef(false);
	const generation = useRef(0);
	const closeRevision = useRef(0);

	const read = useCallback(async (id: number) => {
		const closeAtRead = closeRevision.current;
		const next = await api.cloudPlan();
		if (generation.current !== id) return;
		if (closeAtRead !== closeRevision.current) {
			reread.current = true;
			return; // A close changed state while this older request was in flight.
		}
		if (scope.current && next.scope !== scope.current) throw "account";
		scope.current = next.scope;
		const b = next.billing;
		setInfo(next);
		setClosePhase((close) => {
			if (b.tier || b.manageEnabled) return undefined;
			if (close === "checking") return close;
			if (b.checkoutChecking) return "pending";
			if (close === "discarded") return b.pendingTier ? undefined : "done";
			if (close === "pending") return b.pendingTier ? "failed" : undefined;
			if (close === "failed" && !b.pendingTier && b.checkoutEnabled) return undefined;
			return close;
		});
		setPending((prev) => {
			if (b.upgradePending) return prev?.kind === "upgrade" ? prev : { kind: "upgrade" };
			if (b.tier) return undefined;
			if (b.pendingTier) return prev?.kind === "checkout" && prev.tier === b.pendingTier
				? prev : { kind: "checkout", tier: b.pendingTier };
			// On older ledgers, the only resumable hint was a one-item
			// availableTiers list. Never infer a subscription or cancel from it.
			if (prev?.kind === "checkout" && !b.manageEnabled && !b.pendingTier
				&& (b.availableTiers === undefined || (b.availableTiers.length === 1 && prev.tier === b.availableTiers[0]))) return prev;
			return undefined;
		});
		setQuote((q) => q && b.tier === q.fromTier && b.paidUntil === q.nextBilledAt && b.upgradeTiers?.includes(q.tier)
			&& !b.upgradeBlocked && !b.upgradePending && !b.upgradeScheduled && Date.parse(q.expiresAt) > Date.now() ? q : undefined);
		return b;
	}, []);

	const run = useCallback(async (kind: Job, action?: Action): Promise<void> => {
		if (!enabled) return;
		if (working.current) {
			if (kind === "read") reread.current = true;
			return;
		}
		const id = ++generation.current;
		working.current = true;
		setJob(kind);
		setError("");
		try {
			if (action) await action();
			if (id !== generation.current) return;
			if (kind === "read" || kind === "checkout" || kind === "cancel" || kind === "upgrade" || kind === "voucher" || reread.current) {
				reread.current = false;
				await read(id);
			}
		} catch (e) {
			if (id !== generation.current) return;
			let message = String(e);
			if (kind === "checkout" && (message === "checkout_window" || message === "browser")) {
				// The order may already exist even though the native UI failed.
				// Read it before allowing a different tier or retry. If another
				// device has paid, do not suggest opening checkout at all.
				try {
					const state = await read(id);
					if (!state || state.tier || state.manageEnabled || state.upgradePending) return;
				} catch (readError) {
					if (id !== generation.current) return;
					setInfo(undefined);
					message = String(readError);
				}
			}
			if (id !== generation.current) return;
			setError(message);
			setQuote(undefined);
			if (message === "account" || message === "unauthorized") {
				setInfo(undefined);
				setPending(undefined);
				setChoice(undefined);
				setClosePhase(undefined);
			} else if (kind === "cancel") {
				setClosePhase("failed");
				reread.current = true;
			} else if (kind === "read") {
				// Don't redraw a stale purchase button or advertise a free plan.
				setInfo(undefined);
			} else if (message === "billing_pending" || message === "billing_changed" || message === "billing_capacity"
				|| (kind === "upgrade" && !["billing_renewal_lock", "billing_past_due"].includes(message))
				|| (kind === "checkout" && !["checkout_window", "browser", "busy"].includes(message))) {
				// A timeout may arrive after Paddle committed. Suppress retries
				// until a fresh ledger read, never automatically resubmit.
				setPending({ kind: "verify" });
			}
		} finally {
			if (id === generation.current) {
				working.current = false;
				setJob(undefined);
				// The child may close while an older session read is already
				// in flight. Coalesce all such notifications into one new read.
				if (reread.current) {
					reread.current = false;
					void run("read");
				}
			}
		}
	}, [enabled, read]);

	const refresh = useCallback(() => run("read"), [run]);
	const scheduledAt = info?.billing.upgradeScheduled?.startsAt;
	useEffect(() => {
		if (!enabled) return;
		void refresh();
		let live = true;
		let remove: (() => void) | undefined;
		try {
			void getCurrentWebviewWindow().listen<NativeClose>("decko-checkout-closed", (event) => {
				if (!live) return;
				const close = event?.payload?.cancel;
				if (close === "checking" || close === "discarded" || close === "pending" || close === "failed") {
					closeRevision.current++;
					setClosePhase(close);
					if (close === "failed" || close === "pending" || close === "checking") {
						setPending((prev) => prev?.native ? { ...prev, native: false } : prev);
					}
					if (close === "discarded") {
						setPending(undefined);
						setChoice(undefined);
					}
				}
				if (close !== "checking") void refresh();
			}).then((off) => { if (live) remove = off; else off(); }).catch(() => {});
		} catch { /* No native event bridge: the manual check stays available. */ }
		return () => {
			live = false;
			remove?.();
			generation.current++;
			working.current = reread.current = false;
		};
	}, [enabled, refresh]);
	useEffect(() => {
		if (!enabled || (!pending && !quote && !scheduledAt && closePhase !== "pending")) return;
		const check = () => { if (!document.hidden) void refresh(); };
		addEventListener("focus", check);
		addEventListener("online", check);
		const timers = (pending && pending.kind !== "portal") || closePhase === "pending"
			? [4000, 12000, 30000, 60000, 120000].map(ms => setTimeout(check, ms)) : [];
		const renewalIn = Date.parse(scheduledAt ?? "") - Date.now();
		if (renewalIn > 0 && renewalIn < 2147483647) timers.push(setTimeout(check, renewalIn));
		return () => {
			timers.forEach(clearTimeout);
			removeEventListener("focus", check);
			removeEventListener("online", check);
		};
	}, [enabled, pending, quote, scheduledAt, closePhase, refresh]);
	useEffect(() => {
		if (!quote) return;
		const timer = setTimeout(() => {
			setQuote(undefined);
			setError("expired_quote");
		}, Math.min(2147483647, Math.max(0, Date.parse(quote.expiresAt) - Date.now())));
		return () => clearTimeout(timer);
	}, [quote]);

	const select = (tier: CloudTier) => {
		if (working.current || closePhase === "checking" || closePhase === "discarded" || closePhase === "pending") return;
		setClosePhase(undefined);
		setChoice(tier);
		setQuote(undefined);
		setError("");
	};
	const open = (tier: CloudTier | null, browser = false) => {
		if (!info || working.current || pending?.kind === "verify" || (pending?.kind === "upgrade" &&
			(tier || !["billing_past_due", "billing_no_renewal"].includes(info.billing.upgradeBlocked ?? ""))) || info.billing.checkoutChecking ||
			closePhase === "checking" || closePhase === "discarded" || closePhase === "pending") return;
		setClosePhase(undefined);
		const action = tier ? "checkout" : "portal";
		const id = generation.current + 1;
		void run(action, async () => {
			if (browser) await api.cloudBilling(info.scope, tier, true);
			else await api.cloudBilling(info.scope, tier);
			if (id === generation.current) {
				setQuote(undefined);
				setPending(tier ? { kind: "checkout", tier, native: !browser } : { kind: "portal" });
			}
		});
	};
	const discardOldDraft = () => {
		const billing = info?.billing;
		if (!info || working.current || billing?.tier || billing?.manageEnabled || billing?.checkoutChecking ||
			!billing?.pendingTier || !billing.pendingUntil) return;
		const { pendingTier, pendingUntil } = billing;
		setClosePhase("checking");
		const id = generation.current + 1;
		void run("cancel", async () => {
			const result = await api.cloudDiscardDraft(info.scope, pendingTier, pendingUntil);
			if (id !== generation.current) return;
			if ("discarded" in result) {
				setClosePhase("discarded");
				setChoice(undefined);
				setPending(undefined);
			} else {
				setClosePhase("pending");
			}
		});
	};
	const preview = (tier: CloudTier) => {
		if (!info || info.billing.upgradeBlocked || !info.billing.upgradeTiers?.includes(tier) || working.current || pending) return;
		const id = generation.current + 1;
		void run("preview", async () => {
			const next = await api.cloudUpgradePreview(info.scope, tier);
			if (id !== generation.current) return;
			if (next.fromTier !== info.billing.tier || next.tier !== tier || next.mode !== "next-renewal" || next.nowKrw !== 0 || next.nextBilledAt !== info.billing.paidUntil || !(Date.parse(next.expiresAt) > Date.now())) throw "expired_quote";
			setQuote(next);
		});
	};
	const confirm = () => {
		if (!info || !quote || pending || working.current || info.billing.tier !== quote.fromTier || info.billing.paidUntil !== quote.nextBilledAt
			|| info.billing.upgradeBlocked || !info.billing.upgradeTiers?.includes(quote.tier)) return;
		if (!(Date.parse(quote.expiresAt) > Date.now())) { setQuote(undefined); setError("expired_quote"); return; }
		// No immediate payment. Confirm the next renewal on this subscription.
		setQuote(undefined);
		void run("upgrade", () => api.cloudUpgrade(info.scope, quote.tier, quote.quoteId));
	};
	const onUsage = useCallback((lib: CloudLibrary) => {
		setInfo((prev) => prev && prev.scope === lib.scope && prev.quotaBytes === lib.quotaBytes
			? { ...prev, usedBytes: lib.usedBytes, canWrite: lib.canWrite } : prev);
	}, []);
	const redeem = (code: string) => {
		if (!info?.voucher?.redeemAvailable || pending || quote || working.current) return;
		void run("voucher", () => api.cloudRedeemVoucher(info.scope, code));
	};

	return { info, pending, quote, job, error, choice, closePhase, select, open, discardOldDraft, preview, confirm, redeem, cancel: () => setQuote(undefined), refresh, onUsage };
}
