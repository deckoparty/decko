import { SignalChoice } from "./SignalChoice";
import { remote } from "../lib/transport";
import { useEffect, useRef, useState } from "react";
import { api, type PptUsageStatus } from "../lib/api";
import { useT } from "../lib/i18n";

import { accountUsageBuild } from "../lib/productSignals";
const PULSE_MS = 15 * 60 * 1000;
const ACCOUNT_CHANGED = "ppt-usage-account-changed";
export function notifyPptUsageAccountChanged() {
	window.dispatchEvent(new Event(ACCOUNT_CHANGED));
}
export function usePptUsage(active: boolean) {
	useEffect(() => {
		if (!active || !accountUsageBuild) return;
		const seen = () => {
			if (document.visibilityState === "visible" && document.hasFocus()) {
				void api.pptUsagePing().catch(() => {});
			}
		};
		seen();
		window.addEventListener("focus", seen);
		document.addEventListener("visibilitychange", seen);
		const timer = window.setInterval(seen, PULSE_MS);
		return () => {
			window.removeEventListener("focus", seen);
			document.removeEventListener("visibilitychange", seen);
			window.clearInterval(timer);
		};
	}, [active]);
}

/** A non-blocking one-time choice and the same two choices in Settings.
 * Native storage is the source of truth; no browser preference or queue. */
export function PptUsage(props: { initial?: boolean }) {
	if (remote) return null;
	return accountUsageBuild ? <AccountUsage {...props} /> : <SignalChoice {...props} />;
}
function AccountUsage({ initial = false }: { initial?: boolean }) {
	const t = useT();
	const [status, setStatus] = useState<PptUsageStatus>();
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);
	const writing = useRef(false);
	const generation = useRef(0);
	useEffect(() => {
		function load() {
			const id = ++generation.current;
			setStatus(undefined);
			setFailed(false);
			void api.pptUsageStatus().then(result => {
				if (id !== generation.current) return;
				setStatus(result);
				if (initial && result.opted_in) void api.pptUsagePing().catch(() => {});
			}).catch(() => {});
		}
		load();
		window.addEventListener(ACCOUNT_CHANGED, load);
		return () => {
			++generation.current;
			window.removeEventListener(ACCOUNT_CHANGED, load);
		};
	}, [initial]);
	if (!status?.available || !status.choice_session || (initial && status.opted_in !== null)) return null;
	const choiceSession = status.choice_session;
	async function decide(share: boolean) {
		if (writing.current) return;
		writing.current = true;
		setPending(true);
		setFailed(false);
		const id = generation.current;
		try {
			await api.pptUsageSet(share, choiceSession);
			if (generation.current !== id) return;
			setStatus({ available: true, opted_in: share, choice_session: choiceSession });
			if (share) void api.pptUsagePing().catch(() => {});
		} catch {
			if (generation.current === id) setFailed(true);
		} finally {
			writing.current = false;
			setPending(false);
		}
	}
	return <section className={initial ? "ppt-usage-choice ppt-usage-first" : "ppt-usage-choice"} aria-label={t("pptUsageTitle")}>
		<div>
			<strong>{t("pptUsageTitle")}</strong>
			<p>{t("pptUsageDescription")}</p>
			{initial && <p>{t("pptUsageSettingsHint")}</p>}
			{failed && <p role="alert">{t("pptUsageSaveFailed")}</p>}
		</div>
		<div className="ppt-usage-actions" role="group" aria-label={t("pptUsageTitle")}>
			<button className="ghost" disabled={pending} aria-pressed={!initial && status.opted_in === false} onClick={() => void decide(false)}>{t("pptUsageOff")}</button>
			<button className="ghost" disabled={pending} aria-pressed={!initial && status.opted_in === true} onClick={() => void decide(true)}>{t("pptUsageOn")}</button>
		</div>
	</section>;
}
