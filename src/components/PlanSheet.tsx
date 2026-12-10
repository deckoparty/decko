// 요금제 설명 페이지 (2026.12.10 · 사용자: 「요금제 설명 페이지가 있어야지, 이렇게 이용할 수 있어요」 · 「구독하기 누르면 나오게」).
//   설정 › 요금제의 「구독하기」와, 무료 덱 수를 넘었을 때의 「업그레이드」가 연다 (plan.ts openPlanSheet).
//   무료와 Decko Pro 를 나란히 보이고, 「Pro 시작하기」를 누르면 Decko Pro 가 된다(오늘부터 1년).
//   아직 결제 연동이 없어 누르면 바로 Pro 가 된다. 결제가 붙으면 결제 확인 뒤에 setPro 를 부른다.
import { useEffect, useRef } from "react";
import { useT } from "../lib/i18n";
import { FREE_DECKS, isPro, PRICE_YEAR, setPro, usePlanSheet, won } from "../lib/plan";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";

export default function PlanSheet() {
	const t = useT();
	const open = usePlanSheet((x) => x.open);
	const plan = useSettings((x) => x.s.plan);
	const ko = useSettings((x) => x.s.lang) === "ko";
	const dismiss = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (!open) return;
		const previous = document.activeElement;
		dismiss.current?.focus();
		const escape = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.stopPropagation();
			close();
		};
		addEventListener("keydown", escape, true);
		return () => {
			removeEventListener("keydown", escape, true);
			if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
		};
	}, [open]);
	if (!open) return null;
	const pro = isPro(plan);
	const price = won(PRICE_YEAR, ko);
	const start = () => {
		setPro(true);
		close();
		useDeck.getState().notify(t("planWelcome"), "ok");
	};
	const free = [t("planF1").replace("{n}", String(FREE_DECKS)), t("planF2"), t("planF3")];
	const plus = [t("planP1"), t("planP2"), t("planP3")];
	return (
		<div className="ask-scrim" onMouseDown={(e) => {
			// 설정의 바깥 누르기까지 전달하면 아래 설정 창도 닫힌다.
			e.stopPropagation();
			if (e.target === e.currentTarget) { e.preventDefault(); close(); }
		}} onKeyDown={(e) => e.stopPropagation()}>
			<div className="plan-sheet" role="dialog" aria-modal="true" aria-labelledby="plan-title">
				<button ref={dismiss} className="plan-x" onClick={close} aria-label={t("close")}>×</button>
				<h2 id="plan-title">{t("planHead")}</h2>
				<p className="plan-sub">{t("planSub")}</p>
				<div className="plan-cards">
					<section className="plan-card">
						<h3>{t("planFreeName")}</h3>
						<div className="plan-price">{won(0, ko)}</div>
						<ul>{free.map((x) => <li key={x}>{x}</li>)}</ul>
					</section>
					<section className="plan-card pro">
						<h3>Decko Pro</h3>
						<div className="plan-price">{price}<small>{t("planPerYear")}</small></div>
						<ul>{plus.map((x) => <li key={x}>{x}</li>)}</ul>
					</section>
				</div>
				<div className="plan-acts">
					{pro
						? <span className="plan-on">{t("planAlready")}</span>
						: <button className="send" onClick={start}>{t("planStart").replace("{price}", price)}</button>}
				</div>
				<p className="plan-fine">{t("planFine")}</p>
			</div>
		</div>
	);
}

const close = () => usePlanSheet.setState({ open: false });
