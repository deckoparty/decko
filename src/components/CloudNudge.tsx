// 처음 화면 왼쪽 아래의 클라우드 안내 (2026.12.15) — 설정 탭 안에만 있으면 있는 줄도 모른다.
// 막지 않는다: 가린 채 누르게 하지 않고, 닫으면 14일 동안 다시 띄우지 않는다. 구독 중에는 안내 대신 동기화 상태 한 줄이다.
// 보이는 값은 서버가 준 것(cloud.ts useCloud.me)이고 이 구성 요소는 권한을 정하지 않는다.
import { useState } from "react";
import { bytesText, PLAN_LIST, useCloud, won } from "../lib/cloud";
import { useT } from "../lib/i18n";
import { useSettings } from "../lib/settings";
import { remote } from "../lib/transport";

const KEY = "decko.cloudNudge";
const QUIET_DAYS = 14;
const quiet = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < QUIET_DAYS * 864e5; } catch { return false; } };

export default function CloudNudge({ decks, onOpen }: { decks: number; onOpen: () => void }) {
	const t = useT();
	const ko = useSettings((x) => x.s.lang) !== "en";
	const c = useCloud();
	const on = useSettings((x) => x.s.cloud.enabled);
	const [hidden, setHidden] = useState(quiet);
	if (remote) return null;
	const ent = c.me?.entitlement;

	// 구독 중: 상태 한 줄
	if (ent?.state === "active" && c.me) {
		const text = !on ? t("cloudStatOff") : c.syncing ? t("cloudStatSyncing") : c.problem ? t("cloudStatProblem") : t("cloudStatSynced");
		return (
			<button className="cl-nudge-line" onClick={onOpen} title={t("cloudTab")}>
				<span className={"cl-dot" + (on && !c.problem ? " ok" : "")} aria-hidden />
				<span>{text}</span>
				<span className="cl-nudge-sub">{bytesText(c.me.usage.used)} / {bytesText(c.me.usage.quota)}</span>
			</button>
		);
	}
	// 만료 뒤 보관 기간: 한 번 알린다 (닫을 수 없다 — 데이터가 지워지는 날이 있다)
	if (ent?.state === "grace") {
		return (
			<button className="cl-nudge-line warn" onClick={onOpen}>
				<span className="cl-dot" aria-hidden /><span>{t("cloudStatGrace")}</span>
			</button>
		);
	}
	// 구독 전: 덱이 하나라도 있어 값을 느낄 때만, 닫을 수 있게
	if (hidden || decks < 1) return null;
	const low = PLAN_LIST[0];
	return (
		<div className="cl-nudge" role="note">
			<button className="cl-nudge-x" aria-label={t("cloudNudgeLater")} title={t("cloudNudgeLater")}
				onClick={() => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* 저장 못 해도 이번만 닫는다 */ } setHidden(true); }}>×</button>
			<b>{t("cloudNudgeTitle")}</b>
			<p>{t("cloudNudgeBody")}</p>
			<button className="cl-nudge-go" onClick={onOpen}>{t("cloudNudgeGo").replace("{price}", won(low.price, ko)).replace("{gb}", String(low.gb))}</button>
		</div>
	);
}
