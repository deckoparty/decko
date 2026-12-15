import { startCloud } from "./lib/cloud";
import { useEffect, useState } from "react";
import { ContextMenu, useDefaultMenu } from "./components/ContextMenu";
import Crash from "./components/Crash";
import DropZone from "./components/DropZone";
import { ExtLayer } from "./components/Extensions";
import Home from "./components/Home";
import Onboarding from "./components/Onboarding";
import { useFirstTour } from "./components/Tour";
import { PrintHost } from "./components/Print";
import Settings, { type SettingsTab } from "./components/Settings";
import TitleBar from "./components/TitleBar";
import AskBox from "./components/AskBox";
import Workspace from "./components/Workspace";
import { onAppCmd } from "./lib/appCmd";
import { watchKeepInView } from "./lib/keepInView";
import { useT } from "./lib/i18n";
import { connect, resumeHost, useCollab } from "./lib/collab";
import { startRemote } from "./lib/remote";
import { remote } from "./lib/transport";
import { useSettings } from "./lib/settings";
import { useDeck } from "./lib/store";
import { resumeAfterUpdate, useAutoUpdate } from "./lib/updater";
import { openAny } from "./lib/flows";
import { wirePolls } from "./lib/polls";
import { firstDeck, isMain, openWindow } from "./lib/windows";

function useTheme() {
	const theme = useSettings((s) => s.s.theme);
	useEffect(() => {
		const mq = matchMedia("(prefers-color-scheme: light)");
		const apply = () => {
			const t = theme === "system" ? (mq.matches ? "light" : "dark") : theme;
			document.documentElement.dataset.theme = t;
			try { localStorage.setItem("theme-resolved", t); } catch {}
		};
		apply();
		mq.addEventListener("change", apply);
		return () => mq.removeEventListener("change", apply);
	}, [theme]);
}

export default function App() {
	const loaded = useSettings((s) => s.loaded);
	const load = useSettings((s) => s.load);
	const lang = useSettings((s) => s.s.lang);
	const open = useDeck((s) => !!s.deck);
	const onboarded = useSettings((s) => s.s.onboarded);
	const [settings, setSettings] = useState(false);
	// 열 때 처음 보일 탭 — 처음 화면의 「템플릿 관리」는 템플릿 탭으로 연다
	const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
	// 닫히면(Esc · 제목 줄 단추 · 바깥 누르기) 다음에는 다시 일반 탭부터
	useEffect(() => { if (!settings) setSettingsTab("general"); }, [settings]);
	useEffect(() => { load(); }, [load]);
	useEffect(() => { document.documentElement.lang = lang; }, [lang]);
	useTheme();
	// 띄운 메뉴 · 팝업이 창 · 좁은 칸 밖으로 나가 잘리면 안으로 당긴다 (keepInView.ts)
	useEffect(() => watchKeepInView(), []);
	// 2026.12.02 : 덱 창이 여럿이다 (windows.ts) — 앱 전체에 하나뿐인 일(업데이트 · CLI 통로 · 협업 서버 · 초대 링크 · 내 Claude)은 main 창만 맡는다
	const host = loaded && !remote && isMain;
	useAutoUpdate(loaded && isMain);
	// 처음 설정 (Onboarding.tsx · 2026.12.04). 처음 설치 뒤 처음 화면에서 한 번. 덱 창 · 협업 브라우저에는 띄우지 않는다.
	// 「설정 › 일반 › 다시 보기」로 켜면 설정 창을 닫고 그 자리에 뜬다
	const onboard = host && !onboarded && !open;
	// 처음 설치 뒤 처음 연 덱(대개 샘플 「Decko 둘러보기」)에서 덱 화면 따라 하기를 한 번 저절로 켠다 (Tour.tsx useFirstTour)
	const toured = useSettings((s) => s.s.toured);
	useFirstTour(host && onboarded && !toured && open);
	useEffect(() => { if (onboard) setSettings(false); }, [onboard]);
	// 앱 밖 Claude Code 의 CLI 명령을 받기 시작한다 — 저장 폴더 · 템플릿을 읽은 뒤라야 새 덱을 만든다
	useEffect(() => { if (host) startRemote().catch((e) => console.error("제어 통로", e)); }, [host]);
	// 클라우드 동기화 — 켜 둔 사람만 1분마다 돈다 (cloud.ts). 꺼져 있으면 서버를 부르지 않는다
	useEffect(() => { if (host) startCloud(); }, [host]);
	// 업데이트를 설치하며 다시 켰으면 그때 열려 있던 덱을 다시 연다
	useEffect(() => { if (host) resumeAfterUpdate(); }, [host]);
	// 「새 창」으로 연 창 — 받은 덱을 연다. 덱이 없으면 처음 화면
	useEffect(() => { if (loaded && !isMain && firstDeck) openAny(firstDeck); }, [loaded]);
	// 협업 브라우저 — 호스트 서버에 붙어 덱 · 대화를 받는다 (collab.ts)
	useEffect(() => { if (loaded && remote) connect(); }, [loaded]);
	// 투표 — 슬라이드 창의 표를 받고 수를 창들에 보낸다 (polls.ts · 2026.12.03)
	useEffect(() => wirePolls(), []);
	useEffect(() => { if (host) resumeHost().catch(() => {}); }, [host]);
	// 누른 초대 링크(decko://…)로 공유 덱에 들어간다 (lib/join.ts)
	useEffect(() => { if (host) import("./lib/join").then((j) => j.watchJoinLinks()).catch(() => {}); }, [host]);
	// 내 PC 의 Claude 를 켜 둔 공유 덱에 다시 붙는다 (runner.ts)
	useEffect(() => { if (host) import("./lib/runner").then((r) => r.initRunners()).catch(() => {}); }, [host]);
	// 제목 줄 설정 단추 — 다시 누르면 닫는다
	useEffect(() => onAppCmd("settingsToggle", () => { if (!remote) setSettings((v) => !v); }), []);
	// 리본 「추가 기능 › 관리」
	useEffect(() => onAppCmd("addins", () => { if (!remote) { setSettingsTab("addins"); setSettings(true); } }), []);
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			if (e.ctrlKey && e.key === "," && !remote) { e.preventDefault(); setSettings((v) => !v); }
			// 새 창 — 처음 화면을 새 창에. 이 창의 덱 · Claude 작업은 그대로 둔다 (PowerPoint 의 Ctrl+N 은 새 덱이라 Shift 를 더했다)
			if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyN" && !remote) { e.preventDefault(); openWindow(); }
			if (e.key === "Escape" && settings) setSettings(false);
			// 되돌리기 · 다시 하기 — 글 칸 안에서는 그 칸의 되돌리기를 쓴다
			const z = e.key.toLowerCase();
			if (e.ctrlKey && !e.altKey && (z === "z" || z === "y") && !settings) {
				const a = document.activeElement as HTMLElement | null;
				if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable)) return;
				const d = useDeck.getState();
				// 2026.12.01 : 표시 모드에서도 같은 되돌리기다 — 핀 · 표시가 되돌리기 걸음이 되어(store pinStep) 따로 「마지막 표시 지우기」로 갈라 둘 까닭이 없다.
				//   스케치 판은 제 Ctrl+Z(마지막 획)를 먼저 받아 여기까지 오지 않는다
				e.preventDefault();
				if (z === "y" || e.shiftKey) d.redo(); else d.undo();
			}
		};
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	}, [settings]);
	// WebView 기본 우클릭 메뉴(뒤로 · 새로 고침) 대신 앱 메뉴 — 영역마다 제 항목을 열고, 남은 우클릭(입력칸 · 고른 글)은 여기서 받는다
	useDefaultMenu();
	if (!loaded) return <div className="app" />;
	return (
		<div className="app">
			<TitleBar />
			{/* 제목 줄 밖에서 오류를 받는다 — 제목 줄이 남아야 창을 닫거나 옮길 수 있다 */}
			<Crash>
				{open ? <Workspace /> : remote ? <RemoteWaiting /> : <Home onSettings={(tab) => { setSettingsTab(tab ?? "general"); setSettings(true); }} />}
				{settings && <Settings tab={settingsTab} onClose={() => setSettings(false)} />}
				{onboard && <Onboarding />}
				{open && <PrintHost />}
			</Crash>
			<Toasts />
			<ContextMenu />
			<DropZone />
			<ExtLayer />
			<AskBox />
		</div>
	);
}

function Toasts() {
	const toast = useDeck((s) => s.toast);
	const busy = useDeck((s) => s.busy);
	const jobs = useDeck((s) => s.jobs);
	const t = useT();
	return (
		<>
			{busy && <div className="busy" role="status">{busy}<div className="progress-line" /></div>}
			{toast && !busy && (
				<div className={"toast " + toast.kind} role="status">
					<span>{toast.text}</span>
					{toast.action && <button onClick={() => { toast.action!.run(); useDeck.setState({ toast: null }); }}>{toast.action.label}</button>}
					{toast.more?.map((m) => <button key={m.label} onClick={() => { m.run(); useDeck.setState({ toast: null }); }}>{m.label}</button>)}
					{toast.sticky && <button className="dim" onClick={() => useDeck.setState({ toast: null })} aria-label={t("close")}>{t("close")}</button>}
				</div>
			)}
			{jobs.length > 0 && (
				<div className="jobs" role="status" aria-live="polite">
					{jobs.map((j) => (
						<div className="job" key={j.id}>
							<div className="head">
								<span className="label" title={j.label}>{j.label}</span>
								<span className="mono">{j.n ? t("slideNo").replace("{n}", String(`${j.i}/${j.n}`)) : j.note ? "" : t("importRead")}</span>
							</div>
							<div className={"bar" + (j.n ? "" : " unknown")} role="progressbar" aria-label={`${t("importing")} ${j.label}`} aria-valuemin={0} aria-valuemax={j.n || undefined} aria-valuenow={j.n ? j.i : undefined}>
								<i style={j.n ? { width: `${(j.i / j.n) * 100}%` } : undefined} />
							</div>
							{j.note && <div className="detail" title={j.note}>{j.note}</div>}
							{j.stop && <button className="dim job-stop" onClick={j.stop}>{t("stop")}</button>}
						</div>
					))}
				</div>
			)}
		</>
	);
}

/** 협업 브라우저 — 호스트가 덱을 열기 전 · 연결이 끊긴 동안 */
function RemoteWaiting() {
	const t = useT();
	const { connected, ended, kicked, away, gone } = useCollab();
	return (
		<main className="remote-wait">
			<p>{kicked ? t("collabKicked") : ended ? t("collabEnded") : gone ? t("collabGone") : !connected ? t("collabOffline") : away ? t("collabAway") : t("collabWaiting")}</p>
		</main>
	);
}
