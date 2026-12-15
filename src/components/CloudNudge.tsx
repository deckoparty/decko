// 처음 화면 왼쪽 아래의 클라우드 동기화 안내 (2026.12.15) — 설정 안에만 있으면 있는 줄도 모른다.
// 막지 않는다: 가리지 않고, 닫으면 14일 동안 다시 띄우지 않는다. 클라우드가 열려 있는 빌드(cloudFeatureEnabled)에서만 보인다.
// 구독 중인지는 여기서 모른다(요금제 화면이 서버에 묻는다) — 안내는 「요금제」 화면으로만 보내고, 그곳이 현재 상태를 보여 준다.
import { useState } from "react";
import { cloudFeatureEnabled } from "../lib/cloudFeature";
import { useT } from "../lib/i18n";
import { monthly, tiers } from "../lib/plan";
import { useSettings } from "../lib/settings";
import { remote } from "../lib/transport";

const KEY = "decko.cloudNudge";
const QUIET_DAYS = 14;
const quiet = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < QUIET_DAYS * 864e5; } catch { return false; } };

export default function CloudNudge({ decks, onOpen }: { decks: number; onOpen: () => void }) {
	const t = useT();
	const ko = useSettings((x) => x.s.lang) !== "en";
	const [hidden, setHidden] = useState(quiet);
	// 덱이 하나라도 있어 값을 느낄 때만
	if (remote || !cloudFeatureEnabled() || hidden || decks < 1) return null;
	const low = tiers[0];
	return (
		<div className="cl-nudge" role="note">
			<button className="cl-nudge-x" aria-label={t("cloudNudgeLater")} title={t("cloudNudgeLater")}
				onClick={() => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* 저장 못 해도 이번만 닫는다 */ } setHidden(true); }}>×</button>
			<b>{t("cloudNudgeTitle")}</b>
			<p>{t("cloudNudgeBody")}</p>
			<button className="cl-nudge-go" onClick={onOpen}>{t("cloudNudgeGo").replace("{price}", monthly(low.krw, ko)).replace("{gb}", String(low.gb))}</button>
		</div>
	);
}
