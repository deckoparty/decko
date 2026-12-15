// 설정 › 클라우드 (2026.12.15) — 클라우드 동기화만 유료다. 로컬 저장 · 모든 기본 기능은 무료 · 무제한이라 이 갈래를 열지 않아도 아무것도 막히지 않는다.
//   위에서 아래로 : Google 계정 → 요금제 4칸(무료 · Basic · Plus · Pro) → 구독 상태(다음 결제일 · 이용 종료 예정일 · 변경 · 해지) → 저장 공간 → 동기화(켜기 · 진행 · 대상) → 기기
//   보이는 값은 모두 서버가 계산해 준 것(cloud.ts useCloud.me)이다. 이 화면은 권한을 정하지 않고, 서버가 거절하면 그 이유를 그대로 알린다.
import { ask } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import {
	bytesText, cancelSub, changePlan, type CloudDevice, dateText, login, logout, openPortal, PLAN_LIST, type PlanId, planRank, refresh,
	resumeSub, revokeDevice, setCloud, stopWaiting, subscribe, syncNow, useCloud, won,
} from "../lib/cloud";
import { useT } from "../lib/i18n";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";

export default function CloudPane() {
	const t = useT();
	const ko = useSettings((x) => x.s.lang) === "ko";
	const c = useCloud();
	const cloud = useSettings((x) => x.s.cloud);
	const [err, setErr] = useState("");
	const notify = (m: string, kind: "ok" | "err" = "ok") => useDeck.getState().notify(m, kind);
	useEffect(() => { void refresh(); }, []);

	const me = c.me;
	const ent = me?.entitlement;
	const sub = me?.subscription ?? null;
	const date = (ms: number) => dateText(ms, ko);
	const planName = (id: string) => `${id[0].toUpperCase()}${id.slice(1)}`;
	const used = me?.usage.used ?? 0, quota = me?.usage.quota ?? 0;
	const active = ent?.state === "active";

	const connect = async () => {
		setErr("");
		const e = await login();
		if (e) setErr(e);
	};
	const disconnect = async () => {
		if (!(await ask(t("cloudDisconnectText"), { title: t("cloudDisconnectAsk"), kind: "warning", okLabel: t("cloudDisconnect"), cancelLabel: t("cancel") }))) return;
		await logout();
	};
	const choose = async (id: PlanId) => {
		setErr("");
		if (!c.linked) { const e = await login(); if (e) { setErr(e); return; } }
		const cur = useCloud.getState().me?.entitlement;
		if (cur?.state === "active" && useCloud.getState().me?.subscription) {
			const r = await changePlan(id);
			if (!r.ok) { setErr(r.message || t("cloudChangeFail")); return; }
			if (r.body.applied === "now") notify(t("cloudUpgraded"));
			else if (r.body.applied === "next_period") notify(t("cloudDowngradeSet").replace("{date}", date(r.body.takesEffectAt)).replace("{plan}", planName(id)));
			return;
		}
		const r = await subscribe(id);
		if (!r.ok) { setErr(r.message); return; }
		if (r.active) notify(t("cloudPaid"));
	};
	const cancel = async () => {
		const end = sub?.renewsAt ?? sub?.endsAt ?? 0;
		if (!(await ask(t("cloudCancelText").replace("{date}", date(end)), { title: t("cloudCancelAsk"), kind: "warning", okLabel: t("cloudCancelYes"), cancelLabel: t("cancel") }))) return;
		const r = await cancelSub();
		if (!r.ok) { setErr(r.message); return; }
		notify(t("cloudCanceled").replace("{date}", date(r.body.endsAt)));
	};
	const resume = async () => {
		const r = await resumeSub();
		if (!r.ok) { setErr(r.message); return; }
		notify(t("cloudResumed"));
	};
	const clearPending = async () => {
		if (sub) { const r = await changePlan(sub.plan); if (!r.ok) setErr(r.message); }
	};

	return (
		<>
			<p className="cl-intro">{t("cloudIntro")}</p>
			{c.problem === "offline" && <p className="cl-warn">{t("cloudOffline")}</p>}
			{c.problem === "auth" && <p className="cl-warn">{t("cloudAuthLost")}</p>}
			{err && <p className="cl-warn" role="alert">{err}</p>}

			<section className="cl-sec">
				<h4>{t("cloudAccount")}</h4>
				{c.linked ? (
					<div className="cl-line">
						<span>{t("cloudConnected").replace("{email}", c.email)}</span>
						<button className="ghost" onClick={disconnect}>{t("cloudDisconnect")}</button>
					</div>
				) : (
					<>
						<div className="cl-line">
							<button className="send" onClick={connect} disabled={c.busy === "login"}>{c.busy === "login" ? t("cloudConnecting") : t("cloudConnect")}</button>
						</div>
						<p className="cl-note">{t("cloudConnectNote")}</p>
					</>
				)}
			</section>

			<section className="cl-sec">
				<h4>{t("cloudPlans")}</h4>
				<div className="cl-plans">
					<div className={"cl-plan" + (!active ? " on" : "")}>
						<strong>{t("cloudFreeName")}</strong>
						<div className="cl-price">{won(0, ko)}</div>
						<ul><li>{t("cloudLocalAll")}</li><li className="dim">{t("cloudNoCloud")}</li></ul>
						{!active && <span className="cl-cur">{t("cloudCurrent")}</span>}
					</div>
					{PLAN_LIST.map((p) => {
						const cur = active && ent?.plan === p.id;
						const rank = planRank(ent?.plan);
						const label = !active ? t("cloudSubscribe") : p.rank > rank ? t("cloudUpgrade") : t("cloudDowngrade");
						const pending = sub?.pendingPlan === p.id;
						return (
							<div key={p.id} className={"cl-plan" + (cur ? " on" : "")}>
								<strong>{planName(p.id)}</strong>
								<div className="cl-price">{won(p.price, ko)}<small>{t("cloudPerMonth")}</small></div>
								<ul><li>{t("cloudQuotaGb").replace("{n}", String(p.gb))}</li><li>{t("cloudLocalAll")}</li></ul>
								{cur ? <span className="cl-cur">{t("cloudCurrent")}</span>
									: <button className={active && p.rank > rank || !active ? "send" : "ghost"} disabled={!!c.busy || !!sub?.cancelAtPeriodEnd || pending || (ent?.state === "none" && !c.loaded && c.linked)} onClick={() => choose(p.id)}>{label}</button>}
								{!cur && active && <p className="cl-note">{p.rank > rank ? t("cloudUpgradeNote") : t("cloudDowngradeNote")}</p>}
							</div>
						);
					})}
				</div>
				{c.busy === "pay" && (
					<div className="cl-line">
						<span className="cl-note">{t("cloudPaying")}</span>
						<button className="ghost" onClick={stopWaiting}>{t("cloudPayWaitStop")}</button>
					</div>
				)}
			</section>

			{c.linked && ent && ent.state !== "none" && (
				<section className="cl-sec">
					<h4>{t("cloudSub")}</h4>
					{active && sub && (
						<>
							<div className="cl-line"><strong>{planName(sub.plan)}</strong>
								<span>{sub.cancelAtPeriodEnd ? t("cloudEnds").replace("{date}", date(sub.endsAt ?? 0)) : t("cloudRenews").replace("{date}", date(sub.renewsAt ?? 0))}</span></div>
							{sub.pendingPlan && !sub.cancelAtPeriodEnd && (
								<div className="cl-line"><span className="cl-note">{t("cloudPendingPlan").replace("{date}", date(sub.renewsAt ?? 0)).replace("{plan}", planName(sub.pendingPlan))}</span>
									<button className="ghost" onClick={clearPending}>{t("cloudPendingCancel")}</button></div>
							)}
							<div className="cl-line">
								{sub.cancelAtPeriodEnd
									? <button className="send" onClick={resume}>{t("cloudResume")}</button>
									: <button className="ghost" onClick={cancel}>{t("cloudCancel")}</button>}
								<button className="ghost" onClick={() => void openPortal()}>{t("cloudPortal")}</button>
							</div>
						</>
					)}
					{ent.state === "grace" && <p className="cl-warn">{t("cloudGrace").replace("{date}", date(ent.deleteAt ?? 0))}</p>}
					{ent.state === "deleted" && <p className="cl-warn">{t("cloudGone")}</p>}
				</section>
			)}

			{c.linked && me && (
				<section className="cl-sec">
					<h4>{t("cloudStorage")}</h4>
					<div className="cl-line"><span>{quota > 0 ? t("cloudUsed").replace("{used}", bytesText(used)).replace("{quota}", bytesText(quota)) : t("cloudUsedOnly").replace("{used}", bytesText(used))}</span></div>
					{quota > 0 && <meter className="pl-meter" min={0} max={quota} value={Math.min(used, quota)} aria-label={t("cloudStorage")} />}
					{quota > 0 && used >= quota && <p className="cl-warn">{t("cloudFull")}</p>}
				</section>
			)}

			<SyncSection ko={ko} canSync={!!ent?.canRead} active={active} cloud={cloud} />

			{c.linked && c.devices.length > 0 && <Devices devices={c.devices} date={date} onError={setErr} />}
		</>
	);
}

function SyncSection({ ko, canSync, active, cloud }: { ko: boolean; canSync: boolean; active: boolean; cloud: ReturnType<typeof useSettings.getState>["s"]["cloud"] }) {
	const t = useT();
	const c = useCloud();
	const lib = useSettings((x) => x.s.library);
	const [local, setLocal] = useState<string[]>([]);
	useEffect(() => {
		if (!lib) return;
		api.library(lib).then((l) => setLocal(l.map((x) => x.dir.split(/[\\/]/).pop() ?? "").filter(Boolean)), () => setLocal([]));
	}, [lib, c.report?.at]);
	const remote = c.report?.remoteDecks ?? [];
	const names = useMemo(() => [...new Set([...local, ...remote.map((d) => d.name)])].sort((a, b) => a.localeCompare(b)), [local, remote]);
	const r = c.report;
	const p = c.progress;
	const toggle = (n: string) => setCloud({ decks: cloud.decks.includes(n) ? cloud.decks.filter((x) => x !== n) : [...cloud.decks, n] });
	const turn = (on: boolean) => {
		setCloud({ enabled: on });
		if (on) void syncNow();
	};
	const time = r ? new Date(r.at).toLocaleString(ko ? "ko-KR" : "en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
	const needSub = !canSync;
	return (
		<section className="cl-sec">
			<h4>{t("cloudSync")}</h4>
			<div className="cl-line">
				<span>{t("cloudSyncOn")}</span>
				<div className="seg" role="group">
					<button aria-pressed={cloud.enabled && canSync} disabled={needSub} onClick={() => turn(true)}>{t("remoteOn")}</button>
					<button aria-pressed={!(cloud.enabled && canSync)} onClick={() => turn(false)}>{t("remoteOff")}</button>
				</div>
			</div>
			{needSub && <p className="cl-note">{c.linked ? t("cloudNeedSub") : t("cloudSyncNeed")}</p>}
			{cloud.enabled && canSync && (
				<>
					<div className="cl-line">
						<span className="cl-note">
							{c.syncing ? (p && p.phase !== "check" && p.total > 0 ? `${p.done} / ${p.total} · ${p.file.split("/").pop()}` : t("cloudChecking")) : r ? t("cloudLast").replace("{time}", time) : t("cloudNever")}
						</span>
						<button className="ghost" onClick={() => void syncNow()} disabled={c.syncing || !active && !canSync}>{c.syncing ? t("cloudSyncing") : t("cloudSyncNow")}</button>
					</div>
					{c.syncing && p && p.total > 0 && <progress className="pl-meter" max={p.total} value={p.done} />}
					{r && !c.syncing && (
						<>
							<p className="cl-note">{t("cloudResult").replace("{pulled}", String(r.pulled)).replace("{pushed}", String(r.pushed)).replace("{deleted}", String(r.deletedLocal + r.deletedRemote))}</p>
							{r.conflicts.length > 0 && <p className="cl-warn">{t("cloudConflicts").replace("{n}", String(r.conflicts.length))}</p>}
							{r.skipped.length > 0 && <p className="cl-note">{t("cloudSkipped").replace("{n}", String(r.skipped.length))}</p>}
							{r.errors.length > 0 && <p className="cl-note">{t("cloudErrors").replace("{n}", String(r.errors.length))}</p>}
							{r.error && r.error.code !== "offline" && <p className="cl-warn">{r.error.message}</p>}
						</>
					)}
					<div className="cl-line">
						<span>{t("cloudScope")}</span>
						<div className="seg" role="group">
							<button aria-pressed={cloud.mode === "all"} onClick={() => setCloud({ mode: "all" })}>{t("cloudScopeAll")}</button>
							<button aria-pressed={cloud.mode === "select"} onClick={() => setCloud({ mode: "select" })}>{t("cloudScopeSel")}</button>
						</div>
					</div>
					<p className="cl-note">{t("cloudScopeNote")}</p>
					{cloud.mode === "select" && (
						<ul className="cl-decks">
							{names.length === 0 && <li className="cl-note">{t("cloudNoDecks")}</li>}
							{names.map((n) => {
								const inCloud = remote.some((d) => d.name === n), here = local.includes(n);
								return (
									<li key={n}><label>
										<input type="checkbox" checked={cloud.decks.includes(n)} onChange={() => toggle(n)} />
										<span className="cl-dn">{n}</span>
										<span className="cl-where">{here && inCloud ? t("cloudDeckBoth") : here ? t("cloudDeckLocal") : t("cloudDeckCloud")}</span>
									</label></li>
								);
							})}
						</ul>
					)}
				</>
			)}
		</section>
	);
}

function Devices({ devices, date, onError }: { devices: CloudDevice[]; date: (ms: number) => string; onError: (m: string) => void }) {
	const t = useT();
	const drop = async (d: CloudDevice) => {
		if (!(await ask(t("cloudRevokeText"), { title: t("cloudRevokeAsk"), kind: "warning", okLabel: t("cloudRevoke"), cancelLabel: t("cancel") }))) return;
		const r = await revokeDevice(d.id);
		if (!r.ok) onError(r.message);
	};
	return (
		<section className="cl-sec">
			<h4>{t("cloudDevices")}</h4>
			<ul className="cl-devs">
				{devices.map((d) => (
					<li key={d.id}>
						<span><strong>{d.name}</strong>{d.current && <em>{t("cloudThisDevice")}</em>}<small>{t("cloudLastSeen").replace("{date}", date(d.last_seen))}</small></span>
						{!d.current && <button className="ghost" onClick={() => void drop(d)}>{t("cloudRevoke")}</button>}
					</li>
				))}
			</ul>
		</section>
	);
}
