import { useEffect, useRef, useState } from "react";
import { useT } from "../lib/i18n";
import { privacyAllows, productPreference, signalsBuild, type SignalState } from "../lib/productSignals";

export function SignalChoice({ initial = false }: { initial?: boolean }) {
	const t = useT();
	const [status, setStatus] = useState<SignalState>();
	const [error, setError] = useState(false);
	const [busy, setBusy] = useState(false);
	const seq = useRef(0);
	useEffect(() => {
		function load() {
			const id = ++seq.current;
			void productPreference.read().then(s => { if (id === seq.current) setStatus(s); }).catch(() => {});
		}
		load();
		window.addEventListener("focus", load);
		return () => { ++seq.current; window.removeEventListener("focus", load); };
	}, []);
	if (!status?.available || (initial && (!signalsBuild || status.noticed || !privacyAllows()))) return null;
	const on = privacyAllows() && status.enabled;
	const revision = status.revision;
	async function change(enabled: boolean) {
		if (busy || (enabled && !privacyAllows())) return;
		setBusy(true);
		setError(false);
		++seq.current;
		try {
			setStatus(await productPreference.set(enabled, revision));
		} catch {
			setError(true);
			setStatus(await productPreference.read().catch(() => undefined));
		} finally {
			setBusy(false);
		}
	}
	return <section className={initial ? "ppt-usage-choice ppt-usage-first" : "ppt-usage-choice"} aria-label={t("pptUsageTitle")}>
		<div>
			<strong>{t(initial ? "signalsFirst" : "pptUsageTitle")}</strong>
			<p>{t("signalsSummary")}</p>
			{!signalsBuild && <p>{t("signalsInactive")}</p>}
			<details className="ppt-signal-info"><summary>{t("signalsMore")}</summary><p>{t("signalsLimits")}</p></details>
			{!privacyAllows() && <p>{t("signalsBlocked")}</p>}
			{error && <p role="alert">{t("pptUsageSaveFailed")}</p>}
		</div>
		<div className="ppt-usage-actions">
			{initial ? <>
				<button className="ghost" disabled={busy} onClick={() => void change(false)}>{t("pptUsageOff")}</button>
				<button className="ghost" disabled={busy} onClick={() => void change(true)}>{t("signalsKeepOn")}</button>
			</> : <button type="button" role="switch" aria-label={t("pptUsageTitle")} aria-checked={on}
				className="ppt-signal-switch" disabled={busy || !privacyAllows()} onClick={() => void change(!on)}>
				<span aria-hidden="true" />
			</button>}
		</div>
	</section>;
}
