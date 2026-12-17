import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type CloudLibrary, type CloudPlan, type CloudTier } from "../lib/api";

type Job = "read" | "checkout" | "portal";
type Pending = { kind: "checkout" | "portal" | "verify"; tier?: CloudTier };
type Action = () => Promise<void>;

// One native operation at a time. A close signal or app focus is only an
// invitation to re-read the account, never proof of payment or cancellation.
export function useCloudBilling(enabled: boolean) {
	const [info, setInfo] = useState<CloudPlan>();
	const [pending, setPending] = useState<Pending>();
	const [job, setJob] = useState<Job>();
	const [error, setError] = useState("");
	const [choice, setChoice] = useState<CloudTier>();
	const scope = useRef<string | undefined>(undefined);
	const working = useRef(false);
	const reread = useRef(false);
	const generation = useRef(0);

	const read = useCallback(async (id: number) => {
		const next = await api.cloudPlan();
		if (generation.current !== id) return;
		if (scope.current && next.scope !== scope.current) throw "account";
		scope.current = next.scope;
		const b = next.billing;
		setInfo(next);
		setPending((prev) => {
			if (b.tier) return undefined;
			if (b.pendingTier) return prev?.kind === "checkout" && prev.tier === b.pendingTier
				? prev : { kind: "checkout", tier: b.pendingTier };
			// On older ledgers, the only resumable hint was a one-item
			// availableTiers list. Never infer a subscription or cancel from it.
			if (prev?.kind === "checkout" && !b.manageEnabled && !b.pendingTier
				&& (b.availableTiers === undefined || (b.availableTiers.length === 1 && prev.tier === b.availableTiers[0]))) return prev;
			return undefined;
		});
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
			if (kind === "read" || kind === "checkout" || reread.current) {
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
					if (!state || state.tier || state.manageEnabled) return;
				} catch (readError) {
					if (id !== generation.current) return;
					setInfo(undefined);
					message = String(readError);
				}
			}
			if (id !== generation.current) return;
			setError(message);
			if (message === "account" || message === "unauthorized") {
				setInfo(undefined);
				setPending(undefined);
				setChoice(undefined);
			} else if (kind === "read") {
				// Don't redraw a stale purchase button or advertise a free plan.
				setInfo(undefined);
			} else if (message === "billing_pending" || message === "billing_capacity"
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
	useEffect(() => {
		if (!enabled) return;
		void refresh();
		let live = true;
		let remove: (() => void) | undefined;
		try {
			void getCurrentWebviewWindow().listen("decko-checkout-closed", () => {
				if (live) void refresh();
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
		if (!enabled || !pending) return;
		const check = () => { if (!document.hidden) void refresh(); };
		addEventListener("focus", check);
		addEventListener("online", check);
		const timers = pending && pending.kind !== "portal" ? [4000, 12000, 30000, 60000, 120000].map((ms) => setTimeout(check, ms)) : [];
		return () => {
			timers.forEach(clearTimeout);
			removeEventListener("focus", check);
			removeEventListener("online", check);
		};
	}, [enabled, pending, refresh]);
	const select = (tier: CloudTier) => {
		if (working.current) return;
		setChoice(tier);
		setError("");
	};
	const open = (tier: CloudTier | null, browser = false) => {
		if (!info || working.current || pending?.kind === "verify") return;
		const action = tier ? "checkout" : "portal";
		const id = generation.current + 1;
		void run(action, async () => {
			if (browser) await api.cloudBilling(info.scope, tier, true);
			else await api.cloudBilling(info.scope, tier);
			if (id === generation.current) {
				setPending(tier ? { kind: "checkout", tier } : { kind: "portal" });
			}
		});
	};
	const onUsage = useCallback((lib: CloudLibrary) => {
		setInfo((prev) => prev && prev.scope === lib.scope && prev.quotaBytes === lib.quotaBytes
			? { ...prev, usedBytes: lib.usedBytes, canWrite: lib.canWrite } : prev);
	}, []);

	return { info, pending, job, error, choice, select, open, refresh, onUsage };
}
