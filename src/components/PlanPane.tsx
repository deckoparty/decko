import { useEffect, useRef, useState } from "react";
import accountMark from "../assets/decko-party.svg";
import type { CloudTier } from "../lib/api";
import { useDeck } from "../lib/store";
import { PartyAccount, type Session } from "./PartyAccount";
import { CloudSync } from "./CloudSync";
import { useCloudBilling } from "./useCloudBilling";
import { monthly, space, syncScope, tiers } from "../lib/plan";
import { useSettings } from "../lib/settings";
import { isMain } from "../lib/windows";

const messages: Record<string, [string, string]> = {
	unauthorized: ["기본 창의 Decko 계정에서 로그인하세요.", "Sign in under Decko account in the main window."],
	account: ["계정이 바뀌어 결제 확인을 중단했습니다. 현재 계정을 확인하세요.", "Account changed. Verify the current account before continuing."],
	unavailable: ["이 버전에서는 클라우드 구독을 시작할 수 없습니다.", "Cloud subscriptions aren’t available in this build."],
	offline: ["서버에 연결할 수 없습니다. 로컬 덱은 계속 편집할 수 있습니다.", "Offline. You can still edit local decks."],
	billing_disabled: ["지금은 이 계정에서 결제를 시작할 수 없습니다.", "Billing isn’t available for this account right now."],
	billing_unavailable: ["결제 경로를 확인할 수 없습니다. 잠시 후 다시 시도하세요.", "Couldn’t verify the billing page. Try again later."],
	billing_capacity: ["현재 선택할 수 없는 요금제입니다. 구독 상태를 다시 확인하세요.", "This plan is unavailable. Check your subscription again."],
	billing_pending: ["처리 중인 구독을 먼저 확인하세요.", "Check the pending subscription before trying again."],
	billing_changed: ["결제 상태나 금액이 바뀌었어요. 다시 확인하세요.", "Payment status or amount changed. Check again."],
	billing_renewal_lock: ["다음 결제까지 30분 미만 남아 있어요. 갱신 후 다시 시도하세요.", "Renewal is less than 30 minutes away. Try again after renewal."],
	billing_past_due: ["미납된 결제가 있어요. 구독 관리에서 먼저 처리하세요.", "Resolve the overdue payment under Manage subscription first."],
	billing_no_renewal: ["자동 갱신이 중단됐어요. 다음 요금제로 변경되지 않아요.", "Auto-renewal is disabled. Your plan will not change."],
	expired_quote: ["확인 시간이 지났어요. 갱신 요금을 다시 확인하세요.", "This review expired. Check the renewal price again."],
	checkout_window: ["앱에서 결제창을 열 수 없어요. 다시 시도하거나 브라우저에서 열어주세요.", "Checkout couldn’t open in the app. Try again or use your browser."],
	browser: ["기본 브라우저를 열지 못했습니다.", "Couldn’t open your default browser."],
	busy: ["계정 확인이 진행 중입니다.", "Another account request is in progress."],
	limited: ["잠시 후 다시 확인하세요.", "Try again later."],
	voucher_invalid: ["이 계정에서 사용할 수 없는 코드입니다.", "This code can’t be redeemed on this account."],
	voucher_unavailable: ["등록 결과를 확인하지 못했어요. 이용권 상태를 다시 확인해 주세요.", "Check your access before entering the code again."],
};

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

type Anchor = "plan" | "cloud" | undefined;

export function AccountPane({ cloudReady, anchor }: { cloudReady: boolean; anchor: Anchor }) {
	const ko = useSettings((s) => s.s.lang === "ko");
	const [session, setSession] = useState<Session>(isMain ? "loading" : "signed-in");
	const [revision, setRevision] = useState(0);
	const [locked, setLocked] = useState(false);
	const identity = useRef<HTMLDivElement>(null);
	const reload = () => {
		setSession(isMain ? "loading" : "signed-in");
		setRevision((n) => n + 1);
		identity.current?.focus();
	};
	// Local-only distributions never mount authentication or checkout effects.
	if (!cloudReady) return <PlanPreview ko={ko} />;
	return <div className="decko-account">
		<div className="cloud-line account-identity" tabIndex={-1} ref={identity}>
			<b className="account-wordmark"><img src={accountMark} width={24} height={22} alt="" />decko.party</b>
			{isMain ? <PartyAccount key={revision} onSession={setSession} locked={locked} /> :
				<span className="note">{ko ? "로그인과 로그아웃은 기본 창의 Decko 계정에서 할 수 있습니다." : "Sign in or out under Decko account in the main window."}</span>}
		</div>
		<AccountPlans key={revision + ":" + session} {...{ session, ko, anchor, reload, setLocked }} />
	</div>;
}

function CodeEntry({ ko, busy, redeem }: { ko: boolean; busy: boolean; redeem: (code: string) => void }) {
	const [open, setOpen] = useState(false);
	const [invalid, setInvalid] = useState(false);
	const toggle = useRef<HTMLButtonElement>(null);
	const field = useRef<HTMLInputElement>(null);
	const close = () => {
		setOpen(false);
		setInvalid(false);
		toggle.current?.focus();
	};
	return <div className="account-code">
		<button ref={toggle} className="link" type="button" disabled={busy} aria-expanded={open}
			onClick={() => open ? close() : setOpen(true)}>
			{ko ? "코드 등록" : "Redeem code"}
			<svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor"
				strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m4 6 4 4 4-4" /></svg>
		</button>
		{open && <form autoComplete="off" onKeyDown={(event) => {
			if (event.key === "Escape" && !event.nativeEvent.isComposing) {
				event.preventDefault();
				event.stopPropagation();
				close();
			}
		}} onSubmit={(event) => {
			event.preventDefault();
			if (busy || !field.current) return;
			const code = field.current.value.trim().toUpperCase();
			if (!/^DP-G-[A-F0-9]{48}$/.test(code)) {
				setInvalid(true);
				field.current.focus();
				return;
			}
			setInvalid(false);
			field.current.value = "";
			redeem(code);
		}}>
			<input ref={field} className="field" type="password" autoFocus autoComplete="off" spellCheck={false}
				aria-label={ko ? "초대 코드" : "Invitation code"} placeholder={ko ? "초대 코드 입력" : "Enter invitation code"}
				maxLength={53} disabled={busy} aria-invalid={invalid} aria-describedby={invalid ? "account-code-error" : undefined}
				onInput={() => setInvalid(false)} />
			<button className="ghost" disabled={busy} type="submit">{ko ? "등록" : "Redeem"}</button>
			{invalid && <span className="note" id="account-code-error" role="alert">
				{ko ? "초대 코드를 다시 확인해 주세요." : "Check your invitation code."}
			</span>}
		</form>}
	</div>;
}

function AccountPlans({ session, ko, anchor, reload, setLocked }: {
	session: Session; ko: boolean; anchor: Anchor; reload: () => void; setLocked: (value: boolean) => void;
}) {
	const { info, pending, quote, job, error, choice, closePhase, select, open, discardOldDraft, preview, confirm, redeem, cancel, refresh, onUsage } =
		useCloudBilling(session === "signed-in");
	const hasDeck = useDeck((s) => !!s.dir);
	const plan = useRef<HTMLHeadingElement>(null);
	const sync = useRef<HTMLHeadingElement>(null);
	const closing = closePhase === "checking" || closePhase === "discarded";
	const busy = !!job || closing;
	const review = useRef<HTMLDivElement>(null);
	const reviewButton = useRef<HTMLButtonElement>(null);
	const hadQuote = useRef(false);
	const returnFocus = useRef(false);
	const status = useRef<HTMLDivElement>(null);
	useEffect(() => {
		// The estimate replaces the review button. Never transfer focus to
		// the charge button, especially while Enter is still held.
		if (quote) review.current?.focus();
		else if (hadQuote.current && (returnFocus.current || document.activeElement === document.body ||
			!document.activeElement?.matches("button,[href],input,select,textarea"))) {
			const target = status.current ?? reviewButton.current;
			target?.focus({ preventScroll: true });
		}
		hadQuote.current = !!quote;
		returnFocus.current = false;
	}, [quote]);
	useEffect(() => {
		if (anchor && session !== "loading") (anchor === "cloud" ? sync : plan).current?.focus({ preventScroll: true });
	}, [anchor, session]);
	useEffect(() => {
		setLocked(busy && job !== "read");
		return () => setLocked(false);
	}, [job, busy, setLocked]);

	const billing = info?.billing;
	const current = tiers.find((p) => p.id === billing?.tier);
	const grant = info?.voucher?.grant;
	const grantTier = tiers.find((p) => p.id === grant?.tier);
	const schedule = billing?.upgradeScheduled;
	const scheduled = schedule ? tiers.find((p) => p.id === schedule.tier) : undefined;
	const paidThrough = current && billing?.paidUntil ? new Date(billing.paidUntil) : undefined;
	// Keep existing drafts pinned until the ledger confirms they are unpaid and canceled.
	// An older server may still expose only the existing draft's tier.
	const pendingTier = billing?.pendingTier ?? (pending?.kind === "checkout" ? pending.tier : undefined);
	const draft = tiers.find((p) => p.id === pendingTier);
	const verifyingClose = closePhase === "pending" || !!billing?.checkoutChecking;
	const upgrading = !!billing?.upgradePending || pending?.kind === "upgrade";
	const blocked = upgrading || pending?.kind === "verify" || closing || verifyingClose;
	const available = billing?.availableTiers;
	const canChoose = (id: CloudTier) => {
		if (!billing || blocked || billing.upgradeBlocked) return false;
		if (current) return !!billing.upgradeTiers?.includes(id) && !pending;
		return billing.checkoutEnabled && !billing.manageEnabled &&
			(!draft || draft.id === id) && (!available || available.includes(id));
	};
	const chosen = quote?.tier ?? choice ?? draft?.id ?? pending?.tier;
	const selected = tiers.find((t) => t.id === chosen && canChoose(t.id)) ?? tiers.find((t) => canChoose(t.id));
	const retry = !!draft || pending?.kind === "checkout" || error === "checkout_window" || error === "browser";
	const date = (v: Date) => v.toLocaleDateString(ko ? "ko-KR" : "en", { dateStyle: "medium" });
	const message = messages[error]?.[ko ? 0 : 1] ?? (ko ? "구독 정보를 확인하지 못했습니다." : "Couldn’t verify the subscription.");
	const verifyIdentity = ["account", "unauthorized"].includes(error);
	const canFixPayment = billing?.upgradeBlocked === "billing_past_due" || billing?.upgradeBlocked === "billing_no_renewal";
	const waiting = draft ? ko ? draft.gb + " GB 결제 대기" : draft.gb + " GB checkout pending"
		: pending?.kind === "portal" ? ko ? "구독 관리 페이지를 열었습니다." : "Management page opened."
		: upgrading ? ko ? "요금제 변경을 확인하고 있어요. 지금 결제되는 금액은 없어요." : "Confirming your change. You aren’t charged today."
		: ko ? "구독 확인 대기 중" : "Waiting for subscription confirmation";
	const showingDraft = !!draft && !error && !current && !blocked && !!billing?.checkoutEnabled && !billing.manageEnabled;
	const canDiscardOld = !!billing?.pendingUntil && !!billing.pendingTier && !billing.checkoutChecking &&
		!current && !billing.manageEnabled && !blocked;
	const closeNotice = closePhase === "done" && !current && !draft && !blocked;
	const closeFailed = closePhase === "failed" && !current && !blocked;
	const hasLocalCheckout = pending?.kind === "checkout" && pending.native;
	const refreshing = job === "read" && !!info;
	const checking = (job === "read" && !info) || (!!job && job !== "read");
	const canSync = !!info && (hasDeck || !!current || info.usedBytes > 0 || info.canWrite);
	const unavailable = !!info && !current && !grantTier && !info.voucher?.redeemAvailable && !selected && !blocked &&
		!billing?.manageEnabled && !billing?.upgradeBlocked;

	return <>
		<section className="cloud cloud-plan" aria-busy={busy} aria-labelledby="plan-heading">
			<div className="account-title">
				<h4 id="plan-heading" ref={plan} tabIndex={-1}>{ko ? "요금제" : "Plan"}</h4>
				{closeNotice && <span className="note" role="status">{ko ? "미결제 주문을 취소했어요." : "Unpaid order canceled."}</span>}
				{showingDraft && <div className="account-pending">
					<span role="status">{waiting}</span>
					<button className="link" disabled={busy} onClick={refresh}>
						<svg aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
							<path d="M17 9a7 7 0 1 0-.8 4.5M17 4v5h-5" />
						</svg>{ko ? "다시 확인" : "Check again"}
					</button>
				</div>}
				{billing?.manageEnabled && <button className="ghost" disabled={busy || (blocked && !canFixPayment) || !!quote} onClick={() => open(null)}>
					{ko ? "구독 관리" : "Manage subscription"}</button>}
			</div>
			{current && info ? <div className="cloud-usage">
				<div><b>Decko Cloud · {current.gb} GB</b><span>{monthly(current.krw, ko)}</span></div>
				<meter className="pl-meter" min={0} max={1} value={Math.min(info.usedBytes / info.quotaBytes, 1)}
					aria-valuetext={space(info.usedBytes) + " / " + space(info.quotaBytes)} aria-label={ko ? "저장 공간" : "Storage"} />
				<div className="note">
					<span>{space(info.usedBytes)} / {space(info.quotaBytes)}</span>
					{paidThrough && Number.isFinite(paidThrough.getTime()) && <span>
						{ko ? "이용 기한 " : "Paid through "}
						<time dateTime={paidThrough.toISOString()}>{date(paidThrough)}</time>
					</span>}
				</div>
				{schedule && scheduled && <p className="note" role="status">
					{ko ? scheduled.gb + " GB 변경 예약 · " : scheduled.gb + " GB scheduled · "}
					{date(new Date(schedule.startsAt))}{ko ? " 갱신부터 " : " renewal, "}{monthly(scheduled.krw, ko)}
				</p>}
				{!info.canWrite && <p>{info.usedBytes > info.quotaBytes
					? ko ? "이전 버전을 포함한 저장 용량을 초과했습니다. 사본은 내려받을 수 있습니다." : "Storage exceeded, including older versions. You can still download copies."
					: ko ? "현재 읽기 전용입니다." : "Currently read only."}</p>}
			</div> : <div className="account-local">
				<b>Decko Cloud</b>
				<span className="note">{ko ? "기기 간 동기화 · 이 기기의 덱은 구독 없이 무료로 편집할 수 있어요." : "Sync across devices. Local decks are always free to edit."}</span>
			</div>}
			{grant && grantTier && <div className="cloud-line account-voucher-grant">
				<div className="cloud-item">
					<b>{ko ? "이용권" : "Access code"} · {grantTier.gb} GB</b>
					<span className="note">
						{ko ? "만료 " : "Expires "}<time dateTime={grant.until}>{date(new Date(grant.until))}</time>
						{ko ? " · 자동 갱신 없음" : " · No automatic renewal"}
					</span>
				</div>
				{!current && <span>{space(info!.usedBytes)} / {space(info!.quotaBytes)}</span>}
			</div>}
			{(!current && !grantTier && !billing?.manageEnabled || !!current && !scheduled && !!billing?.upgradeTiers?.length) && !upgrading && <>
				<div className="cloud-tiers" role="group" aria-label={ko ? "월간 저장 공간" : "Monthly storage"}>
					{tiers.filter((p) => !current || p.gb > current.gb).map((p) => <button key={p.id}
						disabled={busy || !canChoose(p.id)} aria-pressed={selected?.id === p.id} onClick={() => select(p.id)}>
						<b>{p.gb} GB</b><span>{monthly(p.krw, ko)}</span>
					</button>)}
				</div>
				{current && selected && (quote ? <div className="account-quote" ref={review} tabIndex={-1} role="group" aria-label={ko ? "변경할 요금제 확인" : "Review plan change"}>
					<div><b>{current.gb} GB → {selected.gb} GB</b><strong>{ko ? "오늘 결제 없음" : "No payment today"}</strong></div>
					<div className="note">
						<span>{ko ? "다음 갱신 " : "Next renewal "}{date(new Date(quote.nextBilledAt))}{ko ? " · 매월 자동 갱신" : " · Auto-renews monthly"}</span>
						<span>{monthly(quote.nextKrw, ko)}</span>
					</div>
					<div className="account-action">
						<span className="note">{ko ? "지금 용량을 유지하고, 다음 갱신 결제가 완료되면 새 용량으로 바뀌어요."
							: "Keep your current storage until your next renewal payment succeeds."}</span>
						<button className="ghost" disabled={busy} onClick={() => { returnFocus.current = true; cancel(); }}>{ko ? "취소" : "Cancel"}</button>
						<button className="ghost cloud-buy" disabled={busy} onClick={confirm}>
							{ko ? "갱신일부터 변경" : "Change at renewal"}</button>
					</div>
				</div> : <div className="account-action">
					<span className="note">{ko ? "기존 구독에서 다음 갱신부터 용량을 늘려요." : "Increase storage on your existing subscription at renewal."}</span>
					<button ref={reviewButton} className="ghost cloud-buy" disabled={busy} onClick={() => preview(selected.id)}>
						{selected.gb} GB {ko ? "변경 확인" : "· Review change"}</button>
				</div>)}
				{!current && selected && <div className="account-action">
					<span className="note">{showingDraft && hasLocalCheckout && billing?.pendingTier === pendingTier
						? ko ? "앱 결제창을 닫으면 미결제 주문을 취소합니다." : "Closing the app’s checkout cancels the unpaid order."
						: showingDraft ? ko ? "아직 결제되지 않은 주문입니다." : "This order hasn’t been paid."
						: ko ? "결제창에서 최종 금액을 확인하세요. 매월 자동 갱신됩니다." : "Review the total at checkout. Renews monthly."}</span>
					{canDiscardOld && !hasLocalCheckout && <button className="link" disabled={busy} onClick={discardOldDraft}>
						{ko ? "미결제 주문 취소" : "Cancel unpaid order"}</button>}
					{retry && <button className="link" disabled={busy} onClick={() => open(selected.id, true)}>
						{ko ? "브라우저에서 열기" : "Open in browser"}
						<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
							<path d="M6 3H3v10h10v-3M9 3h4v4M13 3 7 9"/>
						</svg></button>}
					<button className="ghost cloud-buy" disabled={busy} onClick={() => open(selected.id)}>
						{retry ? ko ? "결제 다시 열기" : "Resume checkout" : selected.gb + (ko ? " GB 구독하기" : " GB · Subscribe")}</button>
				</div>}
			</>}
			{isMain && info?.voucher?.redeemAvailable && !pending && !quote &&
				<CodeEntry key={info.scope} ko={ko} busy={busy} redeem={redeem} />}
			{info && !current && !info.canWrite && info.usedBytes > 0 && <p className="note">
				{space(info.usedBytes)} · {ko ? "읽기 전용입니다. 저장된 덱은 사본으로 열 수 있습니다." : "Read only. You can open a copy of your saved decks."}</p>}
			{(error || (pending && !showingDraft) || checking || unavailable || closing || verifyingClose || closeFailed || upgrading || billing?.upgradeBlocked) &&
				<div className="cloud-message" role="status" tabIndex={-1} ref={status} data-error={!!error || closeFailed || !!billing?.upgradeBlocked || undefined}>
					<span>{closing ? ko ? "미결제 주문 취소를 확인하고 있어요…" : "Confirming checkout cancellation…"
						: verifyingClose ? ko ? "결제 상태를 확인하고 있어요. 확인되면 다시 선택할 수 있어요." : "Checking payment status before enabling new choices."
						: closeFailed ? ko ? "취소를 확인하지 못했어요." : "Couldn’t confirm the cancellation."
						: error ? message
						: job === "voucher" ? ko ? "이용권을 확인하고 있어요…" : "Checking the access code…"
						: job === "upgrade" ? ko ? "변경 확인 중…" : "Confirming change…"
						: job === "preview" ? ko ? "갱신 요금 확인 중…" : "Checking the renewal price…"
						: job === "checkout" ? ko ? "결제창 여는 중…" : "Opening checkout…"
						: busy && !refreshing ? ko ? "구독 확인 중…" : "Checking subscription…"
						: billing?.upgradeBlocked ? messages[billing.upgradeBlocked][ko ? 0 : 1]
						: unavailable ? messages[available?.length === 0 ? "billing_capacity" : "billing_disabled"][ko ? 0 : 1] : waiting}</span>
					{((pending && !showingDraft) || error || unavailable || verifyingClose || closeFailed || upgrading || billing?.upgradeBlocked) && !closing && error !== "unavailable" &&
						<button className="ghost" disabled={busy} onClick={verifyIdentity ? reload : refresh}>{ko ? "다시 확인" : "Check again"}</button>}
				</div>}
		</section>
		<section className="cloud account-sync" aria-labelledby="sync-heading">
			<div className="account-title"><h4 id="sync-heading" tabIndex={-1} ref={sync}>{ko ? "클라우드 동기화" : "Cloud sync"}</h4></div>
			{!info && hasDeck && session !== "loading" && <CloudSync embedded localOnly onAccount={reload} />}
			{canSync && info ? <CloudSync key={info.scope + ":" + info.quotaBytes} embedded scope={info.scope} onUsage={onUsage} onAccount={reload} />
				: <p className="note">{session === "signed-out" ? ko ? "로그인 후 원하는 요금제를 선택하세요. 동기화는 덱마다 직접 켤 수 있습니다." : "Sign in to choose your plan. You decide which decks to sync."
					: ko ? "동기화를 켠 덱만 다른 기기에서 이어서 편집할 수 있습니다." : "Only decks you enable will sync across devices."}</p>}
			<p className="sync-facts">
				<span>{ko ? "동기화 한도: 파일당 16 MiB · 덱당 1 GB" : "Sync limits: 16 MiB per file · 1 GB per deck"}</span>
				<span>{ko ? "계정 전체 저장량에 이전 버전도 포함됩니다." : "Previous versions count toward your account storage."}{" "}{syncScope(ko)}</span>
			</p>
		</section>
	</>;
}
