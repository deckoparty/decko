import { useEffect, useRef, useState } from "react";
import { api, type PartyStatus } from "../lib/api";
import { useT, type Key } from "../lib/i18n";
import { notifyPptUsageAccountChanged } from "./PptUsage";

type Phase = "checking" | "ready" | "browser" | "unknown" | "leaving";

// This row is optional. Loading status must never hold up opening or editing a deck.
export type Session = "loading" | "unknown" | "signed-out" | "signed-in";
export function PartyAccount({ onSession, locked }: { onSession?: (state: Session) => void; locked?: boolean }) {
	const t = useT();
	const [phase, setPhase] = useState<Phase>("checking");
	const [profile, setProfile] = useState<PartyStatus>();
	const [notice, setNotice] = useState<Key>();
	const waiting = useRef(false);
	const request = useRef(0);

	// Verify identity before loading any subscription or cloud metadata.
	useEffect(() => {
		onSession?.(phase === "ready" ? profile?.account ? "signed-in" : "signed-out" :
			phase === "unknown" ? "unknown" : "loading");
	}, [onSession, phase, profile]);

	async function check() {
		const id = ++request.current;
		setPhase("checking");
		setNotice(undefined);
		try {
			const current = await api.partyStatus();
			if (id !== request.current) return;
			setProfile(current);
			setPhase("ready");
			notifyPptUsageAccountChanged();
		} catch {
			if (id === request.current) setPhase("unknown");
		}
	}
	useEffect(() => {
		void check();
		return () => {
			request.current++;
			if (waiting.current) void api.partyCancel().catch(() => {});
		};
	}, []);

	async function signIn() {
		if (waiting.current) return;
		waiting.current = true;
		setPhase("browser");
		setNotice(undefined);
		try {
			setProfile(await api.partySignIn());
			notifyPptUsageAccountChanged();
			void api.pptUsagePing().catch(() => {});
			setPhase("ready");
		} catch (e) {
			if (e === "busy") { setPhase("unknown"); return; }
			if (e !== "cancelled") setNotice(e === "expired" ? "partyExpired" : "partyError");
			setPhase("ready");
		} finally {
			waiting.current = false;
		}
	}

	async function signOut() {
		setPhase("leaving");
		setNotice(undefined);
		try {
			await api.partySignOut();
		} catch (e) {
			if (e !== "offline_logout") {
				setNotice("partyLogoutError");
				setPhase("unknown");
				return;
			}
			setNotice("partyLogoutOffline");
		}
		setProfile(undefined);
		setPhase("ready");
		notifyPptUsageAccountChanged();
	}

	const busy = phase === "leaving" || phase === "checking";
	const signed = profile?.account && phase === "ready";
	return (
		<>
			<span role="status" className="note" style={{ flex: "1 1 240px", whiteSpace: "normal" }}>
				{notice ? t(notice) : busy ? t("partyChecking") : phase === "unknown" ? t("partyOffline") :
					phase === "browser" ? t("partyBrowser") : signed ? (
						<>{t("partySignedIn")} · <span className="mono">{profile.account}</span> {!profile.persistent && t("partyTemporary")}</>
					) : t("partyIntro")}
			</span>
			{phase === "browser" && <button className="ghost" onClick={() => void api.partyCancel().catch(() => setNotice("partyError"))}>{t("cancel")}</button>}
			{phase === "unknown" && <button className="ghost" onClick={check}>{t("partyRetry")}</button>}
			{(signed || phase === "unknown") && <button className="ghost" disabled={locked} onClick={signOut}>{t("partySignOut")}</button>}
			{!signed && phase === "ready" && <button className="ghost" onClick={signIn}>{t("partySignIn")}</button>}
		</>
	);
}
