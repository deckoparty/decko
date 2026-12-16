import { useCallback, useEffect, useRef, useState } from "react";
import { api, type CloudPlan, type CloudTier } from "../lib/api";
import { monthly, space, syncLimits, syncScope, tiers } from "../lib/plan";
import { useSettings } from "../lib/settings";
import { isMain } from "../lib/windows";

const messages: Record<string, [string, string]> = {
	unauthorized: ["기본 창의 일반 설정에서 Decko Party에 로그인하세요.", "Sign in to Decko Party in General in the main window."],
	account: ["계정이 바뀌어 결제 확인을 중단했습니다. 현재 계정을 확인하세요.", "Account changed. Verify the current account before continuing."],
	unavailable: ["이 버전에서는 클라우드 구독을 시작할 수 없습니다.", "Cloud subscriptions aren’t available in this build."],
	offline: ["서버에 연결할 수 없습니다. 로컬 덱은 계속 편집할 수 있습니다.", "Offline. You can still edit local decks."],
	billing_disabled: ["지금은 이 계정에서 결제를 시작할 수 없습니다.", "Billing isn’t available for this account right now."],
	billing_unavailable: ["결제 경로를 확인할 수 없습니다. 잠시 후 다시 시도하세요.", "Couldn’t verify the billing page. Try again later."],
	billing_capacity: ["이 요금제는 지금 신규 구독을 받을 수 없습니다. 다시 확인해 주세요.", "This tier isn’t accepting new subscriptions right now. Check again later."],
	billing_pending: ["처리 중인 구독을 먼저 확인하세요.", "Check the pending subscription before trying again."],
	browser: ["기본 브라우저를 열지 못했습니다.", "Couldn’t open your default browser."],
	busy: ["계정 확인이 진행 중입니다.", "Another account request is in progress."],
	limited: ["잠시 후 다시 확인하세요.", "Try again later."],
};

type Pending = { scope: string; tier: CloudTier | null };
function LocalDeckPlan({ ko }: { ko: boolean }) {
	return <div className="cloud-line">
		<div className="cloud-item">
			<b>{ko ? "이 기기의 덱" : "Local decks"}</b>
			<span className="note">{ko ? "로그인 없이 원하는 만큼 만들고 편집할 수 있습니다." : "Create and edit unlimited decks without signing in."}</span>
		</div>
		<strong>{ko ? "무료" : "Free"}</strong>
	</div>;
}

function PlanPreview({ ko }: { ko: boolean }) {
	return <section className="cloud cloud-plan">
		<LocalDeckPlan ko={ko} />
		<div className="cloud-line">
			<div className="cloud-item">
				<b>Decko Cloud</b>
				<span className="note">{ko ? "기기 간 동기화와 클라우드 저장 공간" : "Sync across devices with cloud storage"}</span>
			</div>
			<strong>{ko ? "판매 준비 중" : "Coming soon"}</strong>
		</div>
		<ul className="cloud-tiers cloud-tier-preview" aria-label={ko ? "출시 예정 월간 요금" : "Planned monthly prices"}>
			{tiers.map(({ id, gb, krw }) => <li key={id}><b>{gb} GB</b><span>{monthly(krw, ko)}</span></li>)}
		</ul>
		<p className="cloud-caption">{ko ? "위 요금제는 출시 예정이며, 아직 구독을 시작할 수 없습니다." : "These plans are not available to subscribe to yet."}</p>
	</section>;
}

type PlanActions = { onAccount: () => void; onCloud: () => void };
export function PlanPane({ cloudReady, ...actions }: PlanActions & { cloudReady: boolean }) {
	const ko = useSettings((s) => s.s.lang === "ko");
	// The public catalog is offline. Do not even mount account/checkout effects
	// unless this distribution was built with the verified sync origin.
	return cloudReady ? <AccountPlans {...actions} ko={ko} /> : <PlanPreview ko={ko} />;
}

function AccountPlans({ onAccount, onCloud, ko }: PlanActions & { ko: boolean }) {
	const [info, setInfo] = useState<CloudPlan>();
	const [error, setError] = useState("");
	const [checking, setChecking] = useState(true);
	const [opening, setOpening] = useState(false);
	const [pending, setPending] = useState<Pending>();
	const [tier, setTier] = useState<CloudTier>("10gb");
	const generation = useRef(0);
	const working = useRef(false);

	// Browser success, tab focus, timers and app-local Pro toggles never grant
	// entitlement. Only a new, same-account server response changes the view.
	const refresh = useCallback(async (expected?: Pending) => {
		if (working.current) return;
		working.current = true;
		const id = ++generation.current;
		setChecking(true);
		try {
			const next = await api.cloudPlan();
			if (id !== generation.current) return;
			if (expected && next.scope !== expected.scope) throw "account";
			setInfo(next);
			setError("");
			if (expected && (expected.tier === null || next.billing.tier !== null)) setPending(undefined);
		} catch (e) {
			if (id !== generation.current) return;
			setInfo(undefined);
			setError(String(e));
			if (e === "account" || e === "unauthorized") setPending(undefined);
		} finally {
			if (id === generation.current) { working.current = false; setChecking(false); }
		}
	}, []);
	useEffect(() => {
		void refresh();
		return () => { generation.current++; working.current = false; };
	}, [refresh]);
	useEffect(() => {
		if (!pending) return;
		const check = () => { if (!document.hidden) void refresh(pending); };
		addEventListener("focus", check);
		addEventListener("online", check);
		const timers = pending.tier ? [4000, 12000, 30000, 60000, 120000].map((ms) => setTimeout(check, ms)) : [];
		return () => {
			timers.forEach(clearTimeout);
			removeEventListener("focus", check);
			removeEventListener("online", check);
		};
	}, [pending, refresh]);

	async function open(choice: CloudTier | null) {
		if (!info || working.current || pending) return;
		working.current = true;
		const id = ++generation.current;
		setOpening(true);
		setError("");
		try {
			await api.cloudBilling(info.scope, choice);
			if (id === generation.current) setPending({ scope: info.scope, tier: choice });
		} catch (e) {
			if (id !== generation.current) return;
			setError(String(e));
			if (e === "billing_pending") setPending({ scope: info.scope, tier: choice });
			else if (e !== "billing_capacity") setInfo(undefined);
		} finally {
			if (id === generation.current) { working.current = false; setOpening(false); }
		}
	}

	const availableTiers = info?.billing.availableTiers;
	const canChoose = (choice: CloudTier) => availableTiers?.includes(choice) ?? true;
	const selection = canChoose(tier) ? tier : availableTiers?.[0] ?? tier;
	const selected = tiers.find((p) => p.id === selection)!;
	const current = tiers.find((p) => p.id === info?.billing.tier);
	const paidThrough = current && info?.billing.paidUntil ? new Date(info.billing.paidUntil) : undefined;
	const subscribe = !!info && !current && info.billing.checkoutEnabled && canChoose(selection) && !pending && !opening && !checking;
	const message = messages[error]?.[ko ? 0 : 1] ?? (ko ? "구독 정보를 확인하지 못했습니다." : "Couldn’t verify the subscription.");
	return <section className="cloud cloud-plan" aria-busy={opening || checking}>
		<LocalDeckPlan ko={ko} />
		<div className="cloud-line">
			<div className="cloud-item">
				<b>Decko Cloud{current ? " · " + current.gb + " GB" : ""}</b>
				<span className="note">{info ? "Decko Party · " + info.accountHint : ko ? "여러 기기에서 같은 덱을 이어서 편집하세요." : "Continue working on the same decks across devices."}</span>
			</div>
			{current && info && <button className="ghost" onClick={onCloud}>{ko ? "동기화 설정" : "Sync settings"}</button>}
		</div>
		{info && current && <div className="cloud-usage">
			<div>
				<span>{space(info.usedBytes)} / {space(info.quotaBytes)}</span>
				<span>{monthly(current.krw, ko)}</span>
			</div>
			<meter className="pl-meter" min={0} max={1} value={Math.min(info.usedBytes / info.quotaBytes, 1)} aria-valuetext={space(info.usedBytes) + " / " + space(info.quotaBytes)} aria-label={ko ? "저장 공간" : "Storage"} />
			{paidThrough && Number.isFinite(paidThrough.getTime()) && <p className="note">
				{ko ? "결제 확인된 이용 기한: " : "Paid access confirmed until "}
				<time dateTime={paidThrough.toISOString()}>{paidThrough.toLocaleDateString(ko ? "ko-KR" : "en", { dateStyle: "medium" })}</time>
			</p>}
			{!info.canWrite && <p>{info.usedBytes > info.quotaBytes
				? ko ? "이전 버전을 포함한 저장 용량을 초과했습니다. 사본은 내려받을 수 있습니다." : "Storage exceeded, including older versions. You can still download copies."
				: ko ? "현재 읽기 전용입니다." : "Currently read only."}</p>}
		</div>}
		{<div className="cloud-caption">
			{syncLimits(ko)}<br />
			{syncScope(ko)}
		</div>}
		{!current && !info?.billing.manageEnabled && <>
			<p className="note">{ko ? "이전 클라우드 버전도 저장 공간을 사용합니다." : "Previous cloud versions also use storage."}</p>
			<div className="cloud-tiers" role="group" aria-label={ko ? "월간 저장 공간" : "Monthly storage"}>
				{tiers.map((p) => <button key={p.id} disabled={!subscribe || !canChoose(p.id)} aria-pressed={!!info && selection === p.id}
					onClick={() => setTier(p.id)}>
					<b>{p.gb} GB</b><span>{canChoose(p.id) ? monthly(p.krw, ko) : ko ? "신규 구독 마감" : "Currently full"}</span>
				</button>)}
			</div>
			{!pending && info && <div className="cloud-line">
				{info.billing.checkoutEnabled && canChoose(selection) ? <>
					<span className="note">{ko ? "브라우저에서 최종 금액을 확인한 뒤 결제합니다. 매월 자동 갱신됩니다." : "Review the final amount in your browser. Renews monthly."}</span>
					<button className="ghost cloud-buy" disabled={!subscribe} onClick={() => open(selection)}>
						{selected.gb} GB {ko ? "구독하기" : "· Subscribe"}</button>
				</> : <span className="note">{messages[availableTiers?.length === 0 ? "billing_capacity" : "billing_disabled"][ko ? 0 : 1]}</span>}
			</div>}
		</>}
		{info?.billing.manageEnabled && !pending && <div className="cloud-line">
			<span className="note">{ko ? "Paddle에서 결제 내역과 구독을 관리합니다." : "Manage payments and subscription in Paddle."}</span>
			<button className="ghost" disabled={checking || opening} onClick={() => open(null)}>{ko ? "구독 관리" : "Manage subscription"}</button>
		</div>}
		<div className="cloud-message" role="status">
			{error ? <span>{message}</span> : opening ? <span>{ko ? "브라우저 여는 중…" : "Opening browser…"}</span>
				: pending ? <span>{pending.tier ? ko ? "구독 확인 대기 중" : "Waiting for subscription confirmation" : ko ? "구독 관리 페이지를 열었습니다." : "Management page opened."}</span>
				: checking ? <span>{ko ? "구독 확인 중…" : "Checking subscription…"}</span> : null}
			{error === "unauthorized" && isMain && <button className="ghost" onClick={onAccount}>{ko ? "계정 설정" : "Account settings"}</button>}
			{(pending || error) && !["unauthorized", "unavailable"].includes(error) && <button className="ghost" disabled={checking || opening} onClick={() => refresh(pending)}>
				{ko ? "다시 확인" : "Check again"}</button>}
			{pending?.tier && !checking && <button className="link" onClick={() => { setPending(undefined); void refresh(pending); }}>{ko ? "결제창을 닫았어요" : "I closed checkout"}</button>}
		</div>
	</section>;
}
