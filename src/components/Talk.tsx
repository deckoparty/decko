// 대화 — 턴마다 요청 · 답 · 끝줄(그 턴이 남긴 판 v<n> · 고친 쪽)을 쌓는다. 판 번호를 누르면 그 판을 본다.
// 아래 요청칸 위에 아직 보내지 않은 핀이 쌓이고, 보내기 한 번에 글과 핀이 함께 간다.
// 요청칸에서 @ 를 치면 쪽 고르기 창이 뜬다 — 「@3」 · 「@3-5」 로 고칠 쪽을 가리킨다 (mention.ts).
// 「@v」 를 치면 판 고르기 창 — 「@v12」 로 지난 판을 참고하게 한다 (보낼 때 그 판 파일을 펼쳐 넘긴다 · versions.ts).
// 2026.11.24 : 요청칸 접기를 걷고 사이드바 전체를 접는다(Ctrl+B). 접히면 44px 등뼈 — 판 마디 · 도는 중 · 새 답 · 핀 수만 남아
//              무대를 넓게 쓰면서도 Claude 가 일하는 중인지, 보낼 것이 쌓였는지는 잃지 않는다. 접어도 쓰던 글은 그대로다(숨길 뿐 내리지 않는다).
// 2026.11.25 : 왼쪽 56px 실 여백 열과 요청칸 앞 다음 판(점선 v<n+1>)을 걷었다. 그 열 하나 때문에 머리 · 대화 · 요청칸이 모두 왼쪽이 비어
//              좁은 사이드바 폭을 깎았다. 판 번호는 턴 끝줄의 알약으로 옮겼다.
// 2026.11.25 : 요청칸 아랫줄을 「범위 줄」(ScopeLine)로 바꿨다. 보내기 바로 옆에 이 요청이 닿는 곳(덱 전체 · @쪽 · @판)을 보인다.
//              전에는 범위가 어디에도 안 보였고, @쪽을 쓰면 아랫줄에 같은 칩이 한 번 더 나올 뿐이었다. 「@ 로 쪽 지정」은 안내 글에만 있어
//              글을 쓰기 시작하면 사라졌다. 빈 대화의 큰 제목 · 단추 셋도 걷고 범위 줄이 하지 않는 일 둘만 요청칸 바로 위에 남겼다.
// 2026.12.01 : 요청칸에서 ↑ ↓ 로 지난 요청을 꺼낸다(셸 · Claude Code 처럼). 「/」 로 시작하면 명령 창 — 새 대화 · 내보내기 · 점검 · 변경 기록 · 설정 · 슬라이드 쇼.
//              목록에 없는 /명령은 글 그대로 Claude 에게 간다(격리를 끄면 내 스킬 · 명령이 받는다 · claude.rs 머리말).
//              범위 줄은 한 줄을 지킨다. 좁은 대화칸에서 클립이 둘째 줄로 떨어졌다. 클립을 맨 앞에 두고, 칩이 넘치면 옆으로 민다.
import { urlOk } from "../lib/urlAsk";
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { openTalk, useTalkFold } from "./talkFold";
import { open as pickFiles } from "@tauri-apps/plugin-dialog";
import { api, deckUrl, join } from "../lib/api";
import { type AppCmd, appCmd } from "../lib/appCmd";
import { TAKE_EXT, attachName, isImage, isPdf, isPdfText, materialOf, pdfAsText, useAttach } from "../lib/attach";
import { MaterialBox } from "./MaterialBox";
import { type Key, tNow, useT } from "../lib/i18n";
import { slideRefKey, slideRefs } from "../lib/headerFooter";
import { isVersionQuery, mentionCandidates, mentionTokens, typingMention, versionCandidates, versionTokens } from "../lib/mention";
import { CommentsButton } from "./Collab";
import { Trail } from "./Trail";
import { Markdown } from "./Markdown";
import { UsageChip } from "./Usage";
import { copyText, openMenu } from "./ContextMenu";
import { SLIDE_MIME, SlideFrame } from "./Workspace";
import { SKETCH_ICON } from "./RibbonTabs";
import { startShow } from "./Show";
import { useSettings } from "../lib/settings";
import { bindKey, inPool, isMine, me, sessionBy, type Turn, useDeck, usePinHot, usePinOpen } from "../lib/store";
import { slideSize } from "../lib/deck";
import { MARK_GLYPH, pointed } from "../lib/markup";
import { HScroll } from "./HScroll";
import { useGlide } from "../lib/glide";
import { noteDraft } from "../lib/updater";
import { appWindow, remote } from "../lib/transport";
import { useCollab, useMine, usePool, useRole } from "../lib/collab";
import { TALK_PAGE, nearTalkTop, talkTail } from "../lib/talkTail";
export { openTalk, PanelIcon, useTalkFold } from "./talkFold";

/** 이 화면의 세션 묶음 (2026.11.27) — 소유자가 세션 공유를 켜지 않았으면 내 묶음의 세션만 보이고, 지금 대화도 그 안에서.
 *  지금 대화(talkKey)가 묶음 밖이면(소유자 것을 처음 받았을 때) 묶음의 마지막 세션으로 본다 */
function usePoolSessions() {
	const pool = usePool();
	const all = useDeck((s) => s.sessions);
	const raw = useDeck((s) => s.talkKey);
	const sessions = useMemo(() => all.filter((x) => inPool(x, pool)), [all, pool]);
	const talkKey = raw && sessions.some((x) => x.key === raw) ? raw : sessions.at(-1)?.key ?? null;
	// 세션을 연 사람 (2026.11.27) — 보이는 세션을 연 사람이 둘 이상일 때만 이름을 붙인다. 혼자 쓰면 모두 같은 이름이라 군말이다
	const turns = useDeck((s) => s.turns);
	const owners = useMemo(() => new Map(sessions.map((x) => [x.key, sessionBy(x, turns, all[0]?.key)])), [sessions, turns, all]);
	const mixed = new Set([...owners.values()].filter(Boolean)).size > 1;
	const ownerOf = (key: string | null) => (mixed && key ? owners.get(key) || "" : "");
	return { pool, sessions, talkKey, all, ownerOf };
}

export default function Talk() {
	const t = useT();
	const all = useDeck((s) => s.turns);
	const { pool, sessions, talkKey, all: allSessions, ownerOf } = usePoolSessions();
	const versions = useDeck((s) => s.versions);
	const folded = useTalkFold((s) => s.folded);
	// 접히는 동안은 본문을 바로 내리지 않는다 — 칸이 줄어드는 동안 글이 남았다가 걷힌다 (app.css .work.glide)
	const glide = useGlide(String(folded));
	const [list, setList] = useState(false);
	// 「설정 › 협업」을 켰을 때만 세션을 나눠 보인다. 꺼져 있으면 전처럼 대화 하나
	const team = useSettings((x) => x.s.collab.on);
	// 대화칸은 한 세션의 대화만 — 「새 대화」면 빈 대화가 열린다. 세션을 고르면 그 세션의 대화.
	// 2026.11.26 : 협업을 꺼도 대화를 나눈다. 전에는 「새 대화」가 협업을 켜야만 보여, 새로 시작하는 길을 찾지 못했다
	// 묶음에 세션이 아직 없으면 세션 없는 옛 턴만 (남의 묶음 대화를 내 대화처럼 보이지 않게)
	const turns = useMemo(() => (talkKey ? all.filter((x) => (x.session ?? allSessions[0]?.key) === talkKey) : pool === undefined ? all : all.filter((x) => !x.session)), [all, allSessions, talkKey, pool]);
	// 긴 대화는 끝만 그린다. 덱을 열거나 다른 대화를 열 때 지난 턴을 한꺼번에 만들면 첫 쪽이 늦게 뜬다.
	// 펼친 만큼은 대화마다 기억한다. 다른 대화에 갔다 와도 다시 끝 24개로 접히지 않는다 (2026.12.04)
	const shownByKey = useRef(new Map<string, number>());
	const [winKey, setWinKey] = useState(talkKey);
	const [shown, setShown] = useState(TALK_PAGE);
	if (winKey !== talkKey) {
		shownByKey.current.set(winKey ?? "", shown);
		setWinKey(talkKey);
		setShown(shownByKey.current.get(talkKey ?? "") ?? TALK_PAGE);
	} else shownByKey.current.set(talkKey ?? "", shown);
	const { tail, hidden } = useMemo(() => talkTail(turns, shown), [turns, shown]);
	// 지금 대화가 비었으면 새 대화를 열 까닭이 없다 (store.newTalk 도 빈 세션을 다시 쓴다)
	const fresh = turns.length === 0;
	const logRef = useRef<HTMLDivElement>(null);
	const stick = useRef(true);
	const pin = useRef<{ top: number; h: number } | null>(null);
	// 스크롤로 붙인 직후의 scrollTop 조정이 또 맨 위로 보이지 않게, 한 번에 한 묶음만 연다
	const loadingEarlier = useRef(false);
	useLayoutEffect(() => {
		const el = logRef.current, p = pin.current;
		pin.current = null;
		if (el && p) el.scrollTop = p.top + (el.scrollHeight - p.h);
		loadingEarlier.current = false;
	}, [tail]);
	useEffect(() => {
		const el = logRef.current;
		if (el && stick.current) el.scrollTop = el.scrollHeight;
	}, [turns, folded]);
	const earlier = (auto = false) => {
		if (hidden <= 0 || (auto && loadingEarlier.current)) return;
		if (auto) loadingEarlier.current = true;
		const el = logRef.current;
		if (el) pin.current = { top: el.scrollTop, h: el.scrollHeight };
		setShown((n) => n + TALK_PAGE);
	};
	// Ctrl+B — 접기 · 펴기. 글 칸 안에서도 받는다(굵게 같은 뜻이 없는 칸들이다)
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			if (!e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b") return;
			e.preventDefault();
			const f = useTalkFold.getState();
			if (f.folded) openTalk(); else f.set(true);
		};
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	}, []);
	const head = versions[0];
	return (
		<aside className={"talk" + (folded ? " folded" : "")} aria-label={t("talk")}>
			{folded && <Spine />}
			{/* 접혀도 내리지 않는다 — 요청칸의 쓰던 글 · 첨부 · 고르기 상태를 잃지 않게 숨기기만 한다.
			    줄어드는 동안(glide)은 숨기지 않는다. 바로 숨기면 칸만 텅 빈 채 줄어 뚝 끊긴다 */}
			<div className="talk-body" hidden={folded && !glide}>
				<header className="talk-head">
					{/* 2026.12.07 : 접기 단추를 대화 머리에서 뺐다. 단추 하나가 머리 줄을 따로 만들었고, 리본을 접는 위 화살표 옆에 둔다 (Ribbon.tsx) */}
					{/* 지금 보는 대화 — 누르면 대화 목록(지난 대화로 돌아간다). 대화가 하나뿐이면 이름만 */}
					{talkKey && sessions.length > 1 ? (
						<button className={"talk-sess" + (list ? " on" : "")} onClick={() => setList(!list)} aria-expanded={list} title={t("sessionList")}>
							{t("sessionN").replace("{n}", talkKey.slice(1))}{ownerOf(talkKey) && <em className="who">{ownerOf(talkKey)}</em>}<span aria-hidden>▾</span>
						</button>
					) : <b>{t("talk")}{ownerOf(talkKey) && <em className="who">{ownerOf(talkKey)}</em>}</b>}
					{/* 2026.12.03 : 「n개 요청」을 뺐다. 바로 아래 대화가 그 수만큼 보인다. 머리에는 이름 · 의견 · 사용량 · 새 대화만 */}
					{/* 협업 중이고 의견이 있으면 열린 의견: 누가 · 몇 쪽 · 무엇 (Collab.tsx) */}
					<Comments />
					{/* Claude 남은 사용량 — 가장 많이 쓴 한도의 남은 %. 누르면 한도마다 (Usage.tsx) */}
					<Usage />
					{/* 2026.12.01 : 테를 두른 「＋ 새 대화」 글 단추를 아이콘으로 — 대화 머리에서 가장 무거워 보여 제목 줄의 내보내기와 겨뤘다 (/new 로도 연다) */}
					<button className="talk-new" disabled={fresh} onClick={() => { setList(false); useDeck.getState().newTalk(); }} aria-label={t("newTalk")} title={`${t("newTalk")} (/new) · ${fresh ? t("newTalkEmpty") : team ? t("newTalkHintTeam") : t("newTalkHint")}`}>
						<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden><path d="M13.5 9v3.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1H7M11.2 2.3a1.1 1.1 0 0 1 1.6 0l.9.9a1.1 1.1 0 0 1 0 1.6L8.6 9.9 6.2 10.4l.5-2.4z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
					</button>
					{list && <SessionList onClose={() => setList(false)} />}
				</header>
				<div className="log" ref={logRef} onScroll={(e) => {
					const el = e.currentTarget;
					stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
					// 맨 위까지 올리면 이전 대화를 붙인다. 칸이 대화를 다 담는 동안에는 단추가 보여도 한꺼번에 펼치지 않는다
					if (hidden > 0 && nearTalkTop(el.scrollTop, el.scrollHeight, el.clientHeight)) earlier(true);
				}}>
					{hidden > 0 && <button type="button" className="log-earlier" onClick={() => earlier()}>{t("talkEarlier").replace("{n}", String(hidden))}</button>}
					{turns.length === 0 ? (
						<EmptyTalk />
					) : (
						tail.map((x) => <TurnView key={x.id} turn={x} head={!!head && x.version?.hash === head.hash} />)
					)}
				</div>
				<ComposerOrLock />
			</div>
		</aside>
	);
}

/** 접힌 대화의 44px 등뼈. 위에서 아래로: 판 마디(새 판이 아래, 누르면 그 판 보기) · 도는 중/새 답 · 핀 수.
 *  접어 둔 사람이 여기서 내리는 판단은 하나다. 「Claude 가 끝났나, 지금 볼까」. 그 밖의 것은 펴서 본다.
 *  2026.12.03 : 맨 아래 「요청 쓰기」 연필을 뺐다. 펴기와 다른 것은 요청칸에 바로 손을 두는 것뿐이었고, 그 일은 「/」 가 한다.
 *  2026.12.03 : 도는 점 · 새 답 · 마디에 올리면 엿보기 카드가 뜬다. 요청과 답 첫머리를 펴지 않고 읽는다. 도는 턴은 거기서 멈춘다
 *  2026.12.07 : 맨 위 펴기를 뺐다. 리본을 접는 위 화살표 옆에 있다 (Ribbon.tsx). Ctrl+B 도 그대로다 */
function Spine() {
	const t = useT();
	const turns = useDeck((s) => s.turns);
	const versions = useDeck((s) => s.versions);
	const preview = useDeck((s) => s.preview);
	const setPreview = useDeck((s) => s.setPreview);
	const pins = useDeck((s) => s.pins.length);
	const { lamp, lampTurn } = useTalkLamp();
	const { bind, card } = usePeek();
	// 판을 남긴 턴만 마디가 된다 — 새 판이 아래(요청칸 쪽). 넘치면 오래된 위쪽이 가려진다
	const nodes = turns.filter((x) => x.version).slice(-40);
	const head = versions[0];
	return (
		<nav className="spine" aria-label={t("talk")}
			onDragOver={(e) => { if (e.dataTransfer.types.includes(SLIDE_MIME)) openTalk(false); }}>
			<ol className="sp-thread">
				{nodes.map((x) => {
					const v = x.version!;
					const c = versions.find((k) => k.hash === v.hash);
					const on = preview ? preview.hash === v.hash : v.hash === head?.hash;
					return (
						<li key={x.id}>
							<button className={"sp-node" + (on ? " on" : "")} onClick={() => { if (c) setPreview(c === head ? null : c); }} {...bind(x.id)} aria-label={`#${v.n}`}>#{v.n}</button>
						</li>
					);
				})}
				{/* 신호 원은 늘 있다. 빈 원 쉼 · 깜빡이는 원 작업 중 · 채운 원 새 답. 올리면 그 턴을 엿본다 */}
				<li><button className={"sp-lamp " + lamp} onClick={() => openTalk(false)} {...(lampTurn ? bind(lampTurn.id) : {})} aria-label={t(lamp === "run" ? "working" : lamp === "new" ? "talkUnseen" : "talkOpen")} /></li>
			</ol>
			<div className="sp-foot">
				{pins > 0 && <button className="sp-pins" onClick={() => openTalk()} title={`${t("pins")} ${pins}`} aria-label={`${t("pins")} ${pins}`}>{pins}</button>}
			</div>
			{card}
		</nav>
	);
}

/** 접힌 대화의 신호 원: run 도는 턴이 있다 · new 끝났는데 아직 안 봤다 · idle 쉼. lampTurn 은 엿볼 턴(도는 턴, 없으면 마지막 턴) */
function useTalkLamp() {
	const turns = useDeck((s) => s.turns);
	const seen = useTalkFold((s) => s.seen);
	const last = turns.at(-1);
	let run: Turn | undefined;
	for (let i = turns.length - 1; i >= 0 && !run; i--) if (turns[i].status === "running") run = turns[i];
	const unseen = !!last && last.status !== "running" && last.status !== "queued" && last.id !== seen;
	const lamp: "run" | "new" | "idle" = run ? "run" : unseen ? "new" : "idle";
	return { lamp, lampTurn: run ?? last };
}

/** 엿보기: 올린 자리 왼쪽에 뜨는 카드. 카드로 손을 옮길 틈을 두고 닫는다.
 *  body 로 띄운다. 접고 펴는 동안 대화 칸이 overflow hidden 이라 그 안에 두면 잘릴 수 있다 */
function usePeek() {
	const t = useT();
	const turns = useDeck((s) => s.turns);
	const [at, setAt] = useState<{ id: string; top: number; right: number } | null>(null);
	const hide = useRef(0);
	const show = (id: string) => (e: React.MouseEvent | React.FocusEvent) => {
		clearTimeout(hide.current);
		const r = e.currentTarget.getBoundingClientRect();
		setAt({ id, top: Math.max(8, Math.min(r.top + r.height / 2 - 20, innerHeight - 200)), right: innerWidth - r.left + 10 });
	};
	const leave = () => { clearTimeout(hide.current); hide.current = window.setTimeout(() => setAt(null), 160); };
	const bind = (id: string) => ({ onMouseEnter: show(id), onMouseLeave: leave, onFocus: show(id), onBlur: leave });
	const x = at && turns.find((k) => k.id === at.id);
	const card = x && at && createPortal(
		<div className="sp-peek" role="tooltip" style={{ top: at.top, right: at.right }}
			onMouseEnter={() => clearTimeout(hide.current)} onMouseLeave={leave}>
			<p className="pk-ask">{x.request.split("\n")[0]}</p>
			{x.status === "running" ? <p className="pk-reply"><span className="sp-run" />{x.phase || t("working")}</p>
				: x.status === "failed" ? <p className="pk-reply err">{x.error}</p>
				: x.reply && <p className="pk-reply">{bare(x.reply)}</p>}
			<div className="pk-foot">
				{x.version && <span className="mono">#{x.version.n}</span>}
				{x.status === "running" && <button onClick={() => { useDeck.getState().stop(x.id); setAt(null); }}>{t("stop")}</button>}
				<button className="go" onClick={() => { setAt(null); openTalk(false); }}>{t("talkOpen")}</button>
			</div>
		</div>,
		document.body,
	);
	return { bind, card };
}

/** 답 첫머리를 맨 글로. 마크다운 기호만 걷는다 (줄 수는 CSS 가 자른다) */
const bare = (md: string) => md.replace(/```[\s\S]*?```/g, " ").replace(/[#>*_`|]+/g, "").replace(/\n{2,}/g, "\n").trim().slice(0, 400);

/** 대화가 없을 때 — 빈 자리에 「대화」 글자만 두지 않고, 여기서 바로 시작할 길 셋을 둔다 */
/** 빈 대화. 요청칸 바로 위에 범위 줄이 하지 않는 시작 길 둘과 끌어 놓기 안내. 「이 쪽에 쓰기」는 범위 줄의 「n쪽만」이 한다 */
function EmptyTalk() {
	const t = useT();
	const refill = useDeck((s) => s.refill);
	const setTool = useDeck((s) => s.setTool);
	return (
		<div className="log-empty">
			<button onClick={() => setTool("pen")}><span>{t("startMark")}</span><kbd>1</kbd></button>
			<button onClick={() => refill(t("startPolishText"))}><span>{t("startPolish")}</span></button>
			<p>{t("startDrop")}</p>
		</div>
	);
}

/** 세션 목록 — 새 세션이 위. 세션마다 처음 고친 쪽(그 쪽은 그 뒤에도 이 세션이 이어 고친다) · 마지막 요청자 · 때 · 턴 수.
 *  누르면 그 세션의 대화를 보고, 처음 고치는 쪽은 그 세션으로 간다 */
function SessionList({ onClose }: { onClose: () => void }) {
	const t = useT();
	const { pool, sessions, talkKey, all: allSessions, ownerOf } = usePoolSessions();
	const turns = useDeck((s) => s.turns);
	const bind = useDeck((s) => s.bind);
	const refs = slideRefs(useDeck((s) => slideRefKey(s.deck)));
	const team = useSettings((x) => x.s.collab.on);
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const k = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".talk-sess")) onClose(); };
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
		addEventListener("mousedown", k);
		addEventListener("keydown", esc);
		return () => { removeEventListener("mousedown", k); removeEventListener("keydown", esc); };
	}, [onClose]);
	const pad = (n: number) => String(n).padStart(2, "0");
	const when = (at: number) => { const d = new Date(at); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
	return (
		<div className="pop sessions" ref={ref} role="listbox" aria-label={t("sessionList")}>
			{[...sessions].reverse().map((s) => {
				const mine = turns.filter((x) => (x.session ?? allSessions[0]?.key) === s.key);
				const last = mine.at(-1);
				const nos = team ? refs.map((x, i) => (bind[bindKey(pool, x.id)] === s.key ? i + 1 : 0)).filter((n) => n > 0) : [];
				// 대화는 번호보다 무엇을 시켰는지로 알아본다 — 첫 요청 한 줄
				const first = mine.find((x) => x.request)?.request.replace(/\s+/g, " ");
				const on = s.key === talkKey;
				return (
					<button key={s.key} role="option" aria-selected={on} className={on ? "on" : ""} onClick={() => { useDeck.getState().viewSession(s.key); onClose(); }}>
						<span className="s">
							<b>{t("sessionN").replace("{n}", s.key.slice(1))}{ownerOf(s.key) && <em className="who">{ownerOf(s.key)}</em>}</b>
							<span>{first ? first.slice(0, 60) : t("sessionEmpty")}{nos.length ? ` · ${t("slideNo").replace("{n}", String(nos.join(", ")))}` : ""}</span>
						</span>
						<span className="d">{last ? `${last.by ? last.by + " · " : ""}${when(last.at)} · ${mine.length}${t("talkTurns")}` : ""}</span>
					</button>
				);
			})}
		</div>
	);
}

/** 덱에 넣지 못하고 보류한 변경 (2026.11.27 vcs.rs 「작업 사본」) — 그사이 같은 곳을 남이 고쳤다. 사람이 고르기 전에는 덱이 그대로다.
 *  고르는 것은 소유자 화면만 — 팀원 화면에는 알림만 보인다. 이미 다른 곳에서 풀었으면(보류 목록에 없으면) 감춘다 */
function HeldBox({ held }: { held: NonNullable<Turn["held"]> }) {
	const t = useT();
	const refs = slideRefs(useDeck((s) => slideRefKey(s.deck)));
	const live = useDeck((s) => s.holds.some((h) => h.name === held.name));
	const [busy, setBusy] = useState(false);
	const [sure, setSure] = useState(false);
	if (!live) return null;
	const go = (f: (name: string) => Promise<void>) => async () => {
		setBusy(true);
		try { await f(held.name); } finally { setBusy(false); setSure(false); }
	};
	const where = held.files.map((f) => {
		const no = refs.findIndex((s) => s.file === f) + 1;
		return no ? t("slideNo").replace("{n}", String(no)) : f.split("/").pop();
	}).join(" · ");
	const st = useDeck.getState();
	return (
		<div className="held" role="group" aria-label={t("heldTitle")}>
			<b>{t("heldTitle")}</b>
			<p>{t("heldNote").replace("{where}", where)}{remote ? ` ${t("heldRemote")}` : ""}</p>
			{!remote && (
				<div className="held-do">
					<button disabled={busy} title={t("heldRetryHint")} onClick={go(st.holdRetry)}>{t("heldRetry")}</button>
					<button disabled={busy} title={t("heldTakeHint")} onClick={go(st.holdTake)}>{t("heldTake")}</button>
					<button className="rm" disabled={busy} onClick={sure ? go(st.holdDrop) : () => setSure(true)}>{t(sure ? "heldDropSure" : "heldDrop")}</button>
				</div>
			)}
		</div>
	);
}

/** 턴 하나. memo: 글자가 흐르는 동안 바뀌는 것은 도는 턴 하나라 나머지 턴은 다시 그리지 않는다 (판 열기도 안에서 해 props 가 매번 새로 생기지 않게).
 *  쪽 번호는 id · 파일만 본다. 메모를 저장할 때마다 덱 객체가 바뀌어도 보이는 턴이 전부 다시 그려지지 않는다 (2026.12.04) */
const TurnView = memo(function TurnView({ turn, head: isHead }: { turn: Turn; head: boolean }) {
	const t = useT();
	const refs = slideRefs(useDeck((s) => slideRefKey(s.deck)));
	const setCurrent = useDeck((s) => s.setCurrent);
	const refill = useDeck((s) => s.refill);
	const restore = useDeck((s) => s.restore);
	const running = useDeck((s) => s.running);
	const head = useDeck((s) => s.versions[0]?.hash);
	const commit = useDeck((s) => s.versions.find((v) => v.hash === turn.version?.hash));
	const setPreview = useDeck((s) => s.setPreview);
	const onVersion = () => { if (commit) setPreview(commit); };
	// 보낸 것을 요청칸에 되돌린다 — 글 · 핀 · 첨부 모두. 실패 · 멈춘 요청을 고쳐 다시 보낸다.
	// 2026.11.27 : 전에는 글만 돌아왔다 — 보낼 때 요청칸에서 걷힌 핀 · 첨부는 다시 꽂고 붙여야 했다
	const retake = () => {
		const st = useDeck.getState();
		const live = new Set(st.deck?.slides.map((s) => s.id));
		for (const p of turn.pins) {
			if (!live.has(p.slide) || st.pins.some((q) => q.slide === p.slide && q.x === p.x && q.y === p.y && q.text === p.text)) continue;
			st.addPin({ slide: p.slide, x: p.x, y: p.y, text: p.text, target: p.target, shape: p.shape }, p.by);
		}
		if (turn.attach?.length) useAttach.setState({ files: [...new Set([...useAttach.getState().files, ...turn.attach])] });
		refill(turn.request);
	};
	const canRetake = !!(turn.request || turn.pins.length || turn.attach?.length);
	// 내가 보낸 요청만 내 요청칸으로 (협업에서 남의 요청 · 팀원 PC 의 Claude 로 돈 턴은 빼고)
	const mineTurn = !turn.runner && (!turn.by || turn.by === me());
	const menu = (e: React.MouseEvent) => openMenu(e, [
		{ label: t("rewrite"), run: retake, disabled: !canRetake },
		{ label: t("copyReply"), run: () => copyText(turn.reply.trim()), disabled: !turn.reply.trim() },
		"-",
		...(commit ? [
			{ label: `#${commit.n} ${t("viewVersion")}`, run: onVersion },
			{ label: t("compareWith"), run: () => useDeck.getState().startCompare(commit), disabled: commit.hash === head },
			{ label: t("mentionVersion"), run: () => useDeck.getState().mentionVersion(commit.n), disabled: commit.hash === head },
			// 지금 판이면 되돌릴 것이 없다. 턴이 도는 중에 되돌리면 Claude 가 고치던 파일을 덮는다
			{ label: t("restore"), run: () => restore(commit), disabled: commit.hash === head || !!running },
		] : []),
	]);
	const files = useMemo(() => [...new Set(turn.tools.filter((x) => x.name === "Write" || x.name === "Edit" || x.name === "MultiEdit").map((x) => x.file).filter((f): f is string => !!f))], [turn.tools]);
	const reads = turn.tools.filter((x) => x.name === "Read").length;
	// 고친 파일은 쪽 번호로 — slides/sw3xe48.html 같은 내부 이름은 읽을 수 없다. 파일 이름 · 비용은 마우스를 올리면 보인다
	const touched = files.map((f) => refs.findIndex((s) => s.file === f) + 1).filter((n) => n > 0).sort((a, b) => a - b);
	const others = files.filter((f) => f !== "deck.json" && !refs.some((s) => s.file === f));
	const detail = [...files, reads ? `read ×${reads}` : "", turn.cost != null ? `$${turn.cost.toFixed(3)}` : ""].filter(Boolean).join("  ");
	const live = turn.status === "running";
	const changed = touched.length > 0 || others.length > 0;
	return (
		<article className={"turn " + turn.status} onContextMenu={menu}>
			{/* 요청 — 내가 쓴 것은 옅은 칸에 담아 답과 가른다. 핀은 그 칸 안에 */}
			{(turn.request || turn.pins.length > 0 || !!turn.attach?.length) && (
				<div className="req">
					{/* 보낸 팀원 — 같은 세션을 여럿이 이어 쓰므로 요청마다 누가 시켰는지 남긴다 */}
					{turn.by && <div className="req-by">{turn.by}{turn.runner && <span className="runner-tag" title={t("runnerTurnHint")}>{t("runnerBy").replace("{name}", turn.runner.name)}</span>}</div>}
					{turn.request && <div className="req-text"><Mentioned text={turn.request} turn={turn} /></div>}
					{!!turn.attach?.length && <div className="attach-row">{turn.attach.map((a) => <AttachTile key={a} rel={a} />)}</div>}
					{turn.pins.length > 0 && (
						<div className="req-pins">
							{turn.pins.map((p) => <div key={p.n}><i>{p.n}</i><span><span style={{ fontSize: 11.5, color: "var(--faint)" }}>{t("slideNo").replace("{n}", String(p.slideNo))} · </span>{p.text}</span></div>)}
						</div>
					)}
				</div>
			)}
			{/* 작업 과정 — 생각 · 읽고 고친 슬라이드 · 지금 하는 일 (Trail.tsx). 이 칸이 생기기 전의 턴은 그리지 않는다 */}
			<Trail turn={turn} />
			{(turn.reply || (live && !turn.trail)) && <div className="reply"><Markdown text={turn.reply} caret={live} /></div>}
			{turn.error && <div className="err">{turn.error}</div>}
			{turn.held && <HeldBox held={turn.held} />}
			{/* 끝줄 — 이 턴이 남긴 판(지금 판은 채움) · 고친 쪽. 도는 중이면 뛰는 점과 지금 하는 일 */}
			{((live && !turn.trail) || turn.version || changed || turn.status === "stopped" || turn.status === "failed" || turn.status === "queued" || (turn.phase && !turn.trail)) && (
				<div className="foot" title={detail}>
					{/* 기다리는 턴 — 같은 세션의 앞 턴이 끝나면(또는 동시에 도는 수에 자리가 나면) 돈다. 멈춤으로 줄에서 뺄 수 있다 */}
					{turn.status === "queued" && <><span className="phase">{t("queued")}</span><button className="more" onClick={() => useDeck.getState().stop(turn.id)}>{t("cancel")}</button></>}
					{/* 작업 과정이 있는 턴은 지금 하는 일을 거기서 보인다 — 여기 뛰는 점 · 단계 글은 그 전 턴(협업 상대의 옛 앱)만 */}
					{live && !turn.trail && <span className="run" aria-label={t("working")} />}
					{turn.version && <button className={"node" + (isHead ? " head" : "")} onClick={onVersion} title={`${turn.version.short}${turn.cost != null ? ` · $${turn.cost.toFixed(3)}` : ""}`}>#{turn.version.n}</button>}
					{turn.phase && !turn.trail && <span className="phase">{turn.phase}</span>}
					{changed && <span className="lbl">{t("changedSlides")}</span>}
					{touched.map((no) => <button key={no} className="mention" onClick={() => setCurrent(no - 1)}>{t("slideNo").replace("{n}", String(no))}</button>)}
					{/* 마지막 턴이 고친 것을 바로 견준다 — 2026.11.30 : 무대 위 「비교」 단추를 걷고 고친 결과가 보고되는 이 자리로 옮겼다 */}
					{isHead && changed && !live && <button className="more cmp" onClick={() => useDeck.getState().startCompare()} title={`${t("compareHint")} (C)`}>{t("compareLast")}</button>}
					{others.length > 0 && <span className="more">{others.some((f) => f.endsWith(".css")) ? t("styleFile") : `+${others.length}`}</span>}
					{turn.status === "stopped" && <span className="more">{t("stopped")}</span>}
					{/* 실패 · 멈춘 요청은 우클릭 없이 바로 고쳐 다시 보낸다 */}
					{(turn.status === "stopped" || turn.status === "failed") && canRetake && mineTurn && <button className="more" onClick={retake} title={t("rewriteHint")}>{t("rewrite")}</button>}
				</div>
			)}
		</article>
	);
});

/** 요청 글의 @쪽 을 눌러 그 쪽으로 가는 칩으로 그린다. 지난 턴은 보낼 때 푼 쪽(id)을 따른다 — 그 뒤 순서가 바뀌어도 같은 쪽으로 간다.
 *  @v<n> 은 누르면 그 판을 무대에서 본다 */
function Mentioned({ text, turn }: { text: string; turn?: Turn }) {
	const setCurrent = useDeck((s) => s.setCurrent);
	const setPreview = useDeck((s) => s.setPreview);
	const toks = [...mentionTokens(text).map((x) => ({ ...x, v: 0 })), ...versionTokens(text).map((x) => ({ start: x.start, end: x.end, from: 0, to: 0, v: x.n }))].sort((a, b) => a.start - b.start);
	if (!toks.length) return <>{text}</>;
	// 누르는 순간에만 목차를 본다. 그리는 동안 덱 · 판 목록을 구독하면 메모 저장 · 새 판마다 요청 글이 전부 다시 그려진다
	const go = (no: number) => {
		const slides = useDeck.getState().deck?.slides ?? [];
		const id = turn?.mentions?.find((m) => m.no === no)?.id;
		const i = id ? slides.findIndex((s) => s.id === id) : no - 1;
		if (i >= 0 && i < slides.length) setCurrent(i);
	};
	const goV = (n: number) => {
		const versions = useDeck.getState().versions;
		const hash = turn?.versionMentions?.find((m) => m.n === n)?.hash;
		const c = versions.find((x) => (hash ? x.hash === hash : x.n === n));
		if (c) setPreview(c);
	};
	const out: React.ReactNode[] = [];
	let at = 0;
	toks.forEach((tk, k) => {
		out.push(<Fragment key={"t" + k}>{text.slice(at, tk.start)}</Fragment>);
		out.push(<button key={"m" + k} className="mention" onClick={() => (tk.v ? goV(tk.v) : go(tk.from))}>{text.slice(tk.start, tk.end).trim()}</button>);
		at = tk.end;
	});
	out.push(<Fragment key="end">{text.slice(at)}</Fragment>);
	return <>{out}</>;
}

// 2026.11.30 : 대화 머리의 의견 · 사용량 칸과 요청칸은 턴을 보지 않는다. Claude 글이 흐르는 동안 turns 가 30ms 마다 바뀌어
//              Talk 가 다시 그려질 때 이것들까지(요청칸 · 핀 줄 · 범위 줄) 함께 그려지지 않게 memo 로 끊는다
const Comments = memo(CommentsButton);
const Usage = memo(UsageChip);

/** 공유 덱 창: 의견만 · 보기만 권한이면 요청칸 대신 까닭 한 줄 (2026.11.27). 보내도 소유자 쪽에서 막히니 적게 두지 않는다 */
const ComposerOrLock = memo(function ComposerOrLock() {
	const t = useT();
	const role = useRole();
	if (role === "comment" || role === "view") return <div className="composer-lock" role="note">{t(role === "comment" ? "roleCommentNote" : "roleViewNote")}</div>;
	return <Composer />;
});

/** 요청칸의 「/」 명령. name 은 영어(Claude Code 와 같은 버릇) · label 은 화면 이름 — 둘 다로 찾는다.
 *  local 은 소유자 앱에만 있는 창이다(공유 덱 브라우저에는 받는 쪽이 없다) */
const SLASH: { name: string; alias?: string; label: Key; local?: boolean; run: () => void }[] = [
	{ name: "new", alias: "clear", label: "newTalk", run: () => useDeck.getState().newTalk() },
	...([["export", "export", "export"], ["check", "audit", "audit"], ["history", "versions", "history"], ["settings", "settings", "settings"]] as [string, Key, AppCmd][]).map(([name, label, cmd]) => ({
		name, label, local: true, run: () => appCmd(cmd),
	})),
	{ name: "show", label: "slideShow", run: () => startShow() },
];
const slashList = (q: string) => {
	const k = q.toLowerCase();
	return SLASH.filter((c) => !(remote && c.local)).filter((c) => !k || c.name.startsWith(k) || !!c.alias?.startsWith(k) || tNow(c.label).includes(q));
};

/** @쪽 고르기 목록의 작은 미리보기 — 그 쪽의 rev 만 구독한다. 요청칸(Composer)이 rev 표를 받으면 요소를 옮길 때마다 요청칸이 다시 그려졌다 (2026.12.02) */
function PickThumb({ id, file, w, h }: { id: string; file: string; w: number; h: number }) {
	const rev = useDeck((s) => s.rev[id] || 0);
	return <SlideFrame quiet file={file} rev={rev} w={w} h={h} width={64} />;
}

function Composer() {
	const t = useT();
	// 요청칸 위 초안은 내가 꽂은 열린 핀만 — 다른 사람의 의견은 무대 · 의견 목록에 (Collab.tsx)
	const allPins = useDeck((s) => s.pins);
	const meName = useSettings((x) => x.s.me).trim();
	const pins = useMemo(() => allPins.filter((p) => isMine(p, meName)), [allPins, meName]);
	const refs = slideRefs(useDeck((s) => slideRefKey(s.deck)));
	// 지금 쪽의 크기 (쪽마다 다른 크기 · 2026.12.04)
	const sw = useDeck((s) => (s.deck ? slideSize(s.deck, s.deck.slides[s.current]).w : 0));
	const sh = useDeck((s) => (s.deck ? slideSize(s.deck, s.deck.slides[s.current]).h : 0));
	// 지금 대화에서 도는 턴 — 멈춤은 이 턴만. 다른 세션이 돌고 있어도 보낼 수 있다(기다리거나 함께 돈다)
	const myRun = useDeck((s) => (s.talkKey ? s.runs[s.talkKey] : undefined));
	const running = useDeck((s) => !!s.running);
	const send = useDeck((s) => s.send);
	const stop = useDeck((s) => s.stop);
	const remove = useDeck((s) => s.removePin);
	const setCurrent = useDeck((s) => s.setCurrent);
	const current = useDeck((s) => s.current);
	const insertReq = useDeck((s) => s.insertReq);
	const [text, setText] = useState("");
	// 이 기기를 쓰는 팀원 — 정하기 전에는 요청칸 위에 이름 칸이 뜨고 보내기가 막힌다
	const team = useSettings((x) => x.s.collab.on);
	const myName = useSettings((x) => x.s.me).trim();
	const needName = team && !myName;
	const saveName = (v: string) => { if (v.trim()) useSettings.getState().set((x) => ({ ...x, me: v.trim() })); };
	// 쪽 목록 · 이어 보기에서 쪽을 끌어 요청칸 위에 올린 동안 — 놓으면 @쪽 이 들어간다
	const [dropping, setDropping] = useState(false);
	const mentionSlide = useDeck((s) => s.mentionSlide);
	const attach = useAttach((s) => s.files);
	const ta = useRef<HTMLTextAreaElement>(null);
	// @ 고르기 창 — start 는 @ 자리, sel 은 고른 줄
	const [pick, setPick] = useState<{ start: number; q: string; sel: number } | null>(null);
	// 「/」 명령 창 — 요청칸 글 전체가 「/낱말」 하나일 때만 뜬다. 글 가운데의 / (날짜 · 경로)는 글이다
	const [slash, setSlash] = useState<{ q: string; sel: number } | null>(null);
	const cmds = useMemo(() => (slash ? slashList(slash.q) : []), [slash?.q]);
	const runCmd = (i: number) => {
		const c = cmds[i];
		if (!c) return;
		setText("");
		setSlash(null);
		c.run();
	};
	// 지난 요청 — ↑ ↓ 로 꺼낸다. 이 덱의 내 요청을 오래된 차례로, 같은 글이 잇따르면 하나로.
	// at 은 꺼내 보는 자리(null 이면 쓰던 글), draft 는 꺼내기 전에 쓰던 글 — 맨 아래로 내려오면 되살린다
	// 꺼낼 때 그 자리에서 센다. 대화를 구독하면 답이 흘러오는 동안(30ms마다) 요청칸 전체가 다시 그려져 치는 글이 늦게 따라왔다 (2026.12.03)
	const askedNow = () => {
		const out: string[] = [];
		for (const x of useDeck.getState().turns) if (x.request?.trim() && (!x.by || x.by === meName) && out.at(-1) !== x.request) out.push(x.request);
		return out;
	};
	const recall = useRef<{ at: number; draft: string } | null>(null);
	/** 지난 요청 d 칸(−1 위 · +1 아래)으로. 움직였으면 true */
	const walk = (d: -1 | 1) => {
		const asked = askedNow();
		const r = recall.current;
		const at = (r ? r.at : asked.length) + d;
		if (at < 0 || at > asked.length || (!r && d > 0)) return false;
		const draft = r ? r.draft : text;
		const next = at === asked.length ? draft : asked[at];
		recall.current = at === asked.length ? null : { at, draft };
		setText(next);
		setPick(null);
		setSlash(null);
		requestAnimationFrame(() => ta.current?.setSelectionRange(next.length, next.length));
		return true;
	};
	const versions = useDeck((s) => s.versions);
	// 「@v…」 를 적는 중이면 판 고르기, 아니면 쪽 고르기
	const vpick = !!pick && isVersionQuery(pick.q);
	const cands = useMemo(() => (pick && !vpick ? mentionCandidates({ slides: refs }, pick.q, current) : []), [pick, vpick, refs, current]);
	const vcands = useMemo(() => (pick && vpick ? versionCandidates(versions, pick.q) : []), [pick, vpick, versions]);
	const count = vpick ? vcands.length : cands.length;
	const sense = (value: string, caret: number) => {
		const m = typingMention(value, caret);
		setPick(m ? { ...m, sel: 0 } : null);
		const s = /^\/([^\s/]*)$/.exec(value);
		setSlash(s && !m ? { q: s[1], sel: 0 } : null);
	};
	// 범위 — 이 요청이 닿는 쪽 · 참고할 판 (「@6」 · 「@v12」 꼴). 글 밖에 따로 쥐고 보낼 때 글 앞에 붙인다.
	// 2026.11.26 : 전에는 범위를 고르면 요청 글에 「@6」이 끼어들었다. 글은 사람이 쓴 그대로 두고, 범위는 칩으로만 보인다.
	// 요청칸에 @ 를 직접 치면 전처럼 글 안에 남는다(칩도 함께 선다)
	const [scope, setScope] = useState<string[]>([]);
	const addScope = (tag: string) => setScope((v) => (v.includes(tag) ? v : [...v, tag]));
	// 범위 메뉴의 「다른 쪽 · 지난 판」이 고르기 창을 열었다 — 고르면 글이 아니라 범위로, 그만두면 넣었던 @ 를 걷는다
	const toScope = useRef(false);
	const cancelPick = () => {
		if (toScope.current && pick) {
			const end = pick.start + 1 + pick.q.length;
			setText((x) => (x.slice(0, pick.start) + x.slice(end)).replace(/ $/, ""));
		}
		toScope.current = false;
		setPick(null);
	};
	/** 글의 [from, to) 를 「@번호 」 · 「@v번호 」로 바꾸고 커서를 그 뒤에 둔다. 범위 메뉴에서 연 창이면 글에서 걷고 범위에 더한다 */
	const put = (from: number, to: number, tag: string) => {
		if (toScope.current) {
			toScope.current = false;
			addScope(tag);
			const next = (text.slice(0, from).replace(/ $/, "") + text.slice(to)).trimEnd();
			setText(next);
			setPick(null);
			requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus(); el.setSelectionRange(next.length, next.length); } });
			return;
		}
		const ins = `${tag} `;
		const next = text.slice(0, from) + ins + text.slice(to).replace(/^ /, "");
		setText(next);
		setPick(null);
		requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus(); el.setSelectionRange(from + ins.length, from + ins.length); } });
	};
	/** 고르기 창의 i 번째 줄을 넣는다 */
	const choose = (i: number, to: number) => put(pick!.start, to, vpick ? `@#${vcands[i].n}` : `@${cands[i].no}`);
	// 방향키로 고른 줄이 고르기 창 밖으로 나가지 않게
	useEffect(() => { document.querySelector(".picker .on")?.scrollIntoView({ block: "nearest" }); }, [pick?.sel]);
	// 「이 쪽 언급」 — 커서 자리에 넣는다. 앞 글자에 붙지 않게 빈칸을 둔다. 「요청 다시 쓰기」 — 칸 전체를 바꾼다
	useEffect(() => {
		if (!insertReq) return;
		openTalk(false);
		const el = ta.current;
		if (insertReq.whole) {
			setText(insertReq.text);
			requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(insertReq.text.length, insertReq.text.length); });
			return;
		}
		// 쪽 · 판 언급(쪽 목록 메뉴 · 쪽 끌어 놓기 · 판 메뉴)은 범위로 — 글에는 넣지 않는다
		if (/^@[#v]?\d+(-\d+)?$/.test(insertReq.text)) {
			addScope(insertReq.text);
			requestAnimationFrame(() => el?.focus());
			return;
		}
		const at = el ? el.selectionStart : text.length;
		const pad = at > 0 && !/\s/.test(text[at - 1]) ? " " : "";
		const ins = `${pad}${insertReq.text} `;
		setText(text.slice(0, at) + ins + text.slice(at));
		requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + ins.length, at + ins.length); });
	}, [insertReq]);
	useEffect(() => {
		const el = ta.current!;
		el.style.height = "auto";
		el.style.height = Math.min(220, el.scrollHeight) + "px";
	}, [text]);
	// 쓰던 글이 있으면 쉬는 틈 자동 설치를 미룬다. 다시 켜면 이 글이 사라진다 (updater.ts)
	const hasDraft = !!text.trim();
	useEffect(() => { noteDraft(hasDraft); }, [hasDraft]);
	useEffect(() => () => noteDraft(false), []);
	// 핀이 새로 꽂히면 대화를 편다 — 접힌 채로 두면 의견을 적을 칸이 보이지 않는다
	const pinCount = useRef(pins.length);
	useEffect(() => { if (pins.length > pinCount.current) openTalk(false); pinCount.current = pins.length; }, [pins.length]);
	// 「/」 — 어디서든 요청칸으로(접혀 있으면 편다). 입력 중인 칸에서는 그냥 글자다
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			if (e.key !== "/" || e.ctrlKey || e.altKey || e.metaKey) return;
			if ((e.target as Element).closest?.("input, textarea, [contenteditable]")) return;
			e.preventDefault();
			openTalk();
		};
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	}, []);

	// 보낼 글 — 범위를 앞에 붙인다
	// 2026.11.27 : 요청칸 아래 「→ 대화 n」(보낼 대화 미리 보기)을 지웠다. 바꿀 수 없는 표시라 보내기 단추의 일부로 읽혔다.
	//   보낼 대화는 보낼 때 routeOf 가 고르고, 보던 대화와 다르면 그 대화로 넘어가며 알림(routedTo)이 뜬다
	const full = scope.length ? `${scope.join(" ")} ${text}` : text;
	// 협업을 켜면 세션마다 줄을 서므로 도는 중에도 보낼 수 있다. 꺼져 있으면 전처럼 도는 동안은 막는다
	// 브라우저 팀원이 호스트와 끊겼으면 보내지 않는다 — 보낸 글이 어디에도 닿지 않고 사라졌다
	const offline = useCollab((c) => remote && (!c.connected || c.ended));
	// 내 PC 의 Claude — 이 기기가 붙여 두었으면(runner.rs) 요청칸에 고르기가 선다. 끄면 소유자 PC 의 Claude
	const hasRunner = useCollab((c) => remote && !!c.members.find((m) => m.conn === c.conn)?.runner);
	const mine = useMine();
	useEffect(() => { if (hasRunner && !mine.seen) useMine.setState({ seen: true }); }, [hasRunner]);
	// 세션 공유가 꺼진 공유 덱의 앱 창 — 늘 내 PC 의 Claude 로 보낸다(고르기 없음). 아직 안 붙었으면 보내기를 막는다 (collab.ts claudeFor)
	const shareOn = useCollab((c) => c.shareClaude);
	const ownOnly = remote && appWindow && !shareOn;
	const needRunner = ownOnly && !hasRunner;
	// 내 Claude 를 쓰던 중 끊겼다 — 소유자 Claude 로 넘기지 않고 보내기를 막는다. 단추를 누르면 소유자 Claude 로 바꾼다
	const runnerLost = remote && !ownOnly && mine.use && mine.seen && !hasRunner;
	const can = (team || !running) && !needName && !offline && !runnerLost && !needRunner && (text.trim() || pins.length || attach.length);
	const go = async () => {
		if (!can) return;
		// 주소가 있는데 웹 찾기가 꺼져 있으면 묻는다 (urlAsk.ts · 2026.12.04). 묻는 동안 글은 그대로 칸에 있다
		if (!(await urlOk(full))) return;
		// 보내다 실패하면(그 사이 끊김 · 호스트 거절) 비웠던 글 · 첨부를 되살린다. 그새 새로 적은 글은 덮지 않는다
		const was = { text, attach, scope };
		send(full, attach).catch(() => {
			setText((x) => x || was.text);
			setScope((x) => (x.length ? x : was.scope));
			if (!useAttach.getState().files.length) useAttach.setState({ files: was.attach });
		});
		setText("");
		setScope([]);
		setPick(null);
		setSlash(null);
		recall.current = null;
		useAttach.getState().clear();
	};
	// 붙여 넣은 파일(그림 · PDF · 글)은 .decko/attach 에 두고 경로를 요청에 붙인다 (attach.ts). 글자만 붙이면 그대로 글이다
	const onPaste = (e: React.ClipboardEvent) => {
		const files = [...e.clipboardData.files];
		if (!files.length) return;
		e.preventDefault();
		useAttach.getState().addBlobs(files);
	};
	const slideNo = (id: string) => refs.findIndex((s) => s.id === id) + 1;
	// 슬라이드 차례로 늘어놓는다 — 같은 쪽 안은 꽂은 차례
	const trayGroups = useMemo(() => {
		const m = new Map<string, typeof pins>();
		for (const p of pins) m.set(p.slide, [...(m.get(p.slide) || []), p]);
		return [...m.entries()].sort((a, b) => slideNo(a[0]) - slideNo(b[0]));
	}, [pins, refs]);
	// 칩을 누르면 그 쪽으로 가서 무대의 핀 메모를 연다 — 의견은 가리킨 자리 곁에서 고친다
	const openPin = (id: string, slide: string) => { setCurrent(slideNo(slide) - 1); usePinOpen.setState({ id }); };

	// 지금 대화가 돌고 있고 쓴 것이 없으면 멈춤. 쓰고 있으면 보내기(그 세션 앞 턴이 끝난 뒤 돈다)
	const sendBtn = myRun && !can ? (
		<button className="send stop" onClick={() => stop(myRun)}>{t("stop")}</button>
	) : (
		<button className={"send" + (pins.length ? " pins" : "")} disabled={!can} onClick={go}>
			{/* 좁은 대화칸에서는 「보내기 n」 으로 줄인다 — 긴 이름이 범위 단추를 밀어 「프레젠테이…」 로 잘랐다 (app.css @container composer) */}
			{pins.length ? <span><span className="send-long">{t("sendPins")}</span><span className="send-short">{t("send")}</span> {pins.length}</span> : t("send")}<kbd>↵</kbd>
		</button>
	);
	return (
		<div className="composer">
			{needName && (
				<div className="whoami" title={t("myNameNote")}>
					<span>{t("myName")}</span>
					<input className="field" placeholder={t("myNamePh")} aria-label={t("myName")}
						onBlur={(e) => saveName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") saveName(e.currentTarget.value); }} />
				</div>
			)}
			{/* 핀 띠 — 2026.12.01 : 세로 목록(핀 하나에 한 줄 · 접기)을 걷고 가로 한 줄 띠로 바꿨다. 줄을 줄이고 접게 해도 핀이 쌓이면 목록이 요청칸을 밀어 올려 대화를 가렸다.
			    띠는 높이가 늘 한 줄이고 넘치면 옆으로 민다(휠도 옆으로). 의견은 여기서 고치지 않는다 — 칩을 누르면 그 쪽으로 넘어가 무대의 핀 메모가 열린다.
			    번호는 무대 핀과 같은 덱 전체 차례 · 칩에 마우스를 올리면 무대의 그 핀이 반짝인다 · 의견을 안 단 핀은 테만 두른다 · 여러 쪽이면 쪽 번호로 끊는다 */}
			{pins.length > 0 && (
				<div className="tray" role="group" aria-label={t("pins")} onMouseLeave={() => usePinHot.setState({ id: null })}>
					<span className="tray-lbl" title={t("pinTrayHead")}>{t("pins")} <b>{pins.length}</b></span>
					<HScroll className="tray-row" onWheel={(e) => { if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY; }}>
						{trayGroups.map(([slide, list]) => (
							<Fragment key={slide}>
								{trayGroups.length > 1 && <button className="tray-sl" onClick={() => setCurrent(slideNo(slide) - 1)} title={t("slideNo").replace("{n}", String(slideNo(slide)))}>{slideNo(slide)}</button>}
								{list.map((p) => {
									const n = allPins.indexOf(p) + 1;
									const what = pointed(p.target, p.shape);
									return (
										<span key={p.id} className={"tray-chip" + (p.text.trim() ? "" : " empty")} onMouseEnter={() => usePinHot.setState({ id: p.id })}>
											<button className="open" onClick={() => openPin(p.id, p.slide)} aria-label={`${t("pin")} ${n}`}
												title={[t("slideNo").replace("{n}", String(slideNo(p.slide))), what, p.text.trim() || t("pinTrayBlank")].filter(Boolean).join(" · ")}>
												<b>{n}</b>
												{p.shape && <i>{MARK_GLYPH[p.shape.kind]}</i>}
												{/* 2026.12.02 : 의견도 가리킨 것도 없으면 글을 두지 않는다 — 칩마다 「의견 없음」 이 붙어 좁은 칸에서 두 개 반만 보였다. 테만 두른 번호가 이미 「의견 없음」 이다 */}
												{(p.text.trim() || what) && <span>{p.text.trim() || what}</span>}
											</button>
											<button className="x" onClick={() => remove(p.id)} aria-label={t("delete")} title={t("delete")}>
												<svg width="8" height="8" viewBox="0 0 10 10" aria-hidden><path d="M2 2l6 6M8 2L2 8" /></svg>
											</button>
										</span>
									);
								})}
							</Fragment>
						))}
					</HScroll>
				</div>
			)}
			<div className={"box" + (dropping ? " dropping" : "")} data-drop={t("dropMention")}
				onDragOver={(e) => { if (!e.dataTransfer.types.includes(SLIDE_MIME)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setDropping(true); }}
				onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false); }}
				onDrop={(e) => {
					setDropping(false);
					const no = refs.findIndex((s) => s.id === e.dataTransfer.getData(SLIDE_MIME)) + 1;
					if (!no) return;
					e.preventDefault();
					mentionSlide(no);
				}}>
				{/* 첨부는 범위 줄(어디에 닿는가)과 따로, 글 위 한 줄에. 「무엇을 함께 보내는가」 */}
				{attach.length > 0 && <div className="attach-row">{attach.map((a) => <AttachTile key={a} rel={a} onRemove={() => useAttach.getState().remove(a)} />)}</div>}
				{slash && (
					<div className="picker slash" role="listbox" aria-label={t("slashPass")}>
						{cmds.length === 0 && <div className="none">{t("slashNone")}</div>}
						{cmds.map((c, i) => (
							<button key={c.name} role="option" aria-selected={i === slash.sel} className={i === slash.sel ? "on" : ""}
								onMouseDown={(e) => { e.preventDefault(); runCmd(i); }}
								onMouseEnter={() => setSlash({ ...slash, sel: i })}>
								<span className="mono">/{c.name}</span>
								<span className="title">{t(c.label)}</span>
								</button>
						))}
						<div className="foot">{t("slashPass")}</div>
					</div>
				)}
				{pick && (
					<div className="picker" role="listbox" aria-label={t("slides")}>
						{count === 0 && <div className="none">{vpick ? t("mentionVersionNone") : t("mentionNone")}</div>}
						{vcands.map((c, i) => (
							<button key={c.hash} role="option" aria-selected={i === pick.sel} className={"ver" + (i === pick.sel ? " on" : "")}
								onMouseDown={(e) => { e.preventDefault(); choose(i, ta.current?.selectionStart ?? text.length); }}
								onMouseEnter={() => setPick({ ...pick, sel: i })}>
								<span className="mono">v{c.n}</span>
								<span className="title">{c.subject}</span>
								<span className="here mono">{c.date.slice(5, 16)}</span>
							</button>
						))}
						{cands.map((m, i) => (
							<button key={m.id} role="option" aria-selected={i === pick.sel} className={i === pick.sel ? "on" : ""}
								onMouseDown={(e) => { e.preventDefault(); choose(i, ta.current?.selectionStart ?? text.length); }}
								onMouseEnter={() => setPick({ ...pick, sel: i })}>
								<span className="mono">@{m.no}</span>
								{/* 작은 미리보기 — 제목이 없는 쪽(가져온 덱에 흔하다)도 모양으로 가려 고르게 */}
								<span className="pthumb" style={{ height: sw ? (64 * sh) / sw : undefined }}><PickThumb id={m.id} file={m.file} w={sw} h={sh} /></span>
								<span className="title">{m.title || t("untitled")}</span>
								{m.no === current + 1 && <span className="here">{t("here")}</span>}
							</button>
						))}
					</div>
				)}
				<textarea ref={ta} rows={2} value={text} placeholder={t("composerHint")} onPaste={onPaste}
					onChange={(e) => { recall.current = null; setText(e.target.value); sense(e.target.value, e.target.selectionStart); }}
					onClick={(e) => sense(text, e.currentTarget.selectionStart)}
					onBlur={() => { cancelPick(); setSlash(null); }}
					onKeyDown={(e) => {
						if (e.nativeEvent.isComposing) return;
						// 고르기 창이 떠 있으면 위아래 · Enter · Tab · Esc 는 창이 쓴다
						if (pick && count) {
							if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setPick({ ...pick, sel: (pick.sel + (e.key === "ArrowDown" ? 1 : count - 1)) % count }); return; }
							if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(pick.sel, e.currentTarget.selectionStart); return; }
						}
						if (pick && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelPick(); return; }
						// 명령 창 — 고른 명령을 돌린다. 맞는 것이 없으면 Enter 는 글 그대로 보낸다
						if (slash && cmds.length) {
							if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setSlash({ ...slash, sel: (slash.sel + (e.key === "ArrowDown" ? 1 : cmds.length - 1)) % cmds.length }); return; }
							if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") { e.preventDefault(); runCmd(slash.sel); return; }
						}
						if (slash && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setSlash(null); return; }
						// 지난 요청 — 커서가 첫 줄(↑) · 끝 줄(↓)에 있을 때만. 여러 줄 글 안에서 줄을 옮기는 ↑ ↓ 는 그대로 둔다.
						// 쓰던 글이 있으면 ↑ 는 커서가 맨 앞일 때만 꺼낸다. 글 끝에서 무심코 누른 ↑ 가 쓰던 글을 덮지 않게
						if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
							const el = e.currentTarget;
							const up = e.key === "ArrowUp";
							const edge = up
								? !text.slice(0, el.selectionStart).includes("\n") && (!!recall.current || !text.trim() || el.selectionStart === 0)
								: !text.slice(el.selectionEnd).includes("\n") && !!recall.current;
							if (edge && walk(up ? -1 : 1)) { e.preventDefault(); return; }
						}
						if (e.key === "Enter" && (e.ctrlKey || !e.shiftKey)) { e.preventDefault(); go(); }
					}}
					onKeyUp={(e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) sense(text, e.currentTarget.selectionStart); }} />
				<div className="bar">
					<ScopeLine text={text} setText={setText} ta={ta} scope={scope} setScope={setScope} addScope={addScope} toScope={toScope} />
					{/* 2026.12.02 : 공유 덱 창에 막 들어온 몇 초(내 Claude 가 붙기 전)에도 붉은 「연결 끊김」이 섰고, 누를 수 없는 표시가 단추처럼 테를 둘렀다.
					    한 번도 붙은 적 없으면 「연결 중」, 붙었다 끊기면 「끊김」. 고를 수 없는 표시는 점과 글만 두고, 고르는 것만 단추 테를 두른다 */}
					{ownOnly ? (
						<span className={"runner-pick fixed" + (hasRunner ? " on" : mine.seen ? " lost" : " wait")} title={hasRunner ? t("runnerOwnHint") : t("runnerNeed")}>
							<i aria-hidden />{hasRunner ? t("runnerMineShort") : mine.seen ? t("runnerLost") : t("runnerWait")}
						</span>
					) : hasRunner ? (
						<button className={"runner-pick" + (mine.use ? " on" : "")} aria-pressed={mine.use} onClick={() => mine.set(!mine.use)} title={mine.use ? t("runnerMineOnHint") : t("runnerMineOffHint")}>
							<i aria-hidden />{mine.use ? t("runnerMineShort") : t("runnerHostShort")}
						</button>
					) : runnerLost ? (
						<button className="runner-pick lost" onClick={() => mine.set(false)} title={t("runnerLostHint")}>{t("runnerLost")}</button>
					) : mine.seen && !mine.use ? (
						<button className="runner-pick" onClick={() => mine.set(true)} title={t("runnerMineOffHint")}><i aria-hidden />{t("runnerHostShort")}</button>
					) : null}
					{sendBtn}
				</div>
			</div>
		</div>
	);
}

/**
 * 범위 줄. 이 요청이 닿는 곳을 보내기 바로 옆에 보인다.
 *   고른 쪽 · 판마다 칩 「6쪽 ×」 「v12 판 ×」 (누르면 그 쪽 · 판으로, × 는 범위에서 뺀다)
 *   고른 것이 없으면 「덱 전체 ▾」. 누르면 메뉴: 덱 전체 · 지금 보는 쪽 · 다른 쪽 고르기 · 지난 판 참고
 * 2026.11.26 : 「덱 전체 · n쪽만 · @」 세 단추를 메뉴 하나로 줄였다. @ 는 화면에 드러내지 않는다 — 요청칸에 직접 치는 사람만 쓴다
 */
function ScopeLine({ text, setText, ta, scope, setScope, addScope, toScope }: {
	text: string; setText: (v: string) => void; ta: React.RefObject<HTMLTextAreaElement | null>;
	scope: string[]; setScope: (f: (v: string[]) => string[]) => void; addScope: (tag: string) => void; toScope: React.MutableRefObject<boolean>;
}) {
	const t = useT();
	const refs = slideRefs(useDeck((s) => slideRefKey(s.deck)));
	const current = useDeck((s) => s.current);
	const versions = useDeck((s) => s.versions);
	const setCurrent = useDeck((s) => s.setCurrent);
	const setPreview = useDeck((s) => s.setPreview);
	const [menu, setMenu] = useState(false);
	const sketching = useDeck((s) => s.tool === "sketch");
	const wrap = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		if (!menu) return;
		const k = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(false); };
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setMenu(false); } };
		addEventListener("mousedown", k);
		addEventListener("keydown", esc, true);
		return () => { removeEventListener("mousedown", k); removeEventListener("keydown", esc, true); };
	}, [menu]);
	/** 클립. 파일을 골라 붙인다. 읽을 수 있는 종류만 보이게 거른다 */
	const choose = async () => {
		const p = await pickFiles({ multiple: true, filters: [{ name: t("attachKinds"), extensions: TAKE_EXT }] });
		const list = Array.isArray(p) ? p : p ? [p] : [];
		if (list.length) await useAttach.getState().addPaths(list);
		ta.current?.focus();
	};
	// 칩 — 범위(글 밖)와, 요청칸에 직접 친 @ (글 안). 글 안 것은 × 가 글에서 뺀다
	const inText = useMemo(() => [
		...mentionTokens(text).filter((x) => x.from >= 1 && x.from <= refs.length).map((x) => ({ start: x.start, end: x.end, from: x.from, to: x.to, v: 0 })),
		...versionTokens(text).filter((x) => versions.some((c) => c.n === x.n)).map((x) => ({ start: x.start, end: x.end, from: 0, to: 0, v: x.n })),
	].sort((a, b) => a.start - b.start), [text, refs, versions]);
	const parse = (tag: string) => {
		const v = /^@[#v](\d+)$/.exec(tag);
		if (v) return { from: 0, to: 0, v: +v[1] };
		const m = /^@(\d+)(?:-(\d+))?$/.exec(tag)!;
		return { from: +m[1], to: +(m[2] ?? m[1]), v: 0 };
	};
	const chips = [
		...scope.map((tag) => ({ key: "s" + tag, ...parse(tag), drop: () => setScope((x) => x.filter((y) => y !== tag)) })),
		...inText.map((x) => ({ key: "t" + x.start, ...x, drop: () => { setText((text.slice(0, x.start) + text.slice(x.end).replace(/^ /, "")).replace(/^ /, "")); requestAnimationFrame(() => ta.current?.focus()); } })),
	];
	const slideTitle = (no: number) => refs[no - 1]?.title || "";
	const label = (x: { from: number; to: number; v: number }) =>
		x.v ? t("scopeVer").replace("{n}", String(x.v)) : x.from === x.to ? t("scopeSlide").replace("{n}", String(x.from)) : t("scopeSlides").replace("{a}", String(x.from)).replace("{b}", String(x.to));
	/** 덱 전체 — 범위와 글 안의 @ 를 모두 걷는다 */
	const all = () => {
		setScope(() => []);
		let next = text;
		for (const x of [...inText].reverse()) next = next.slice(0, x.start) + next.slice(x.end).replace(/^ /, "");
		setText(next.replace(/^ /, ""));
		setMenu(false);
		requestAnimationFrame(() => ta.current?.focus());
	};
	/** 고르기 창 열기 — 글 끝에 「@」(쪽) · 「@#」(지난 변경)를 넣어 창을 띄우고, 고르면 글에서 걷어 범위로 옮긴다 (Composer put) */
	const openPicker = (tag: "@" | "@#") => {
		setMenu(false);
		const el = ta.current;
		if (!el) return;
		el.focus();
		const pad = text && !/\s$/.test(text) ? " " : "";
		const next = text + pad + tag;
		toScope.current = true;
		// 리액트가 쥔 값을 바꾸고 input 사건을 일으켜 고르기 창 감지(sense)가 돌게 한다
		const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
		set.call(el, next);
		el.setSelectionRange(next.length, next.length);
		el.dispatchEvent(new Event("input", { bubbles: true }));
	};
	const here = `@${current + 1}`;
	return (
		<div className="scope" aria-label={t("scope")}>
			{/* 클립은 맨 앞 — 칩이 늘어도 자리가 바뀌지 않고, 줄이 넘치지 않는다 */}
			{!remote && <button className="scope-btn clip" onClick={choose} title={t("attachAdd")} aria-label={t("attachAdd")}>
				<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d="M10.5 4.5 5.4 9.6a1.6 1.6 0 0 0 2.3 2.3l5.4-5.4a3 3 0 0 0-4.3-4.3L3.3 7.7a4.4 4.4 0 0 0 6.2 6.2l4-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
			</button>}
			{/* 자료함 (2026.12.02) — 이 덱에 붙였던 자료를 골라 이번 요청에 넣는다. 다시 끌어 오지 않고, 필요한 것만 보낸다 */}
			{!remote && <MaterialBox />}
			{/* 스케치로 요청 (2026.12.01) — 그린 배치를 그림으로 붙여 보내는 일이라 첨부 곁에 둔다 (Sketch.tsx). 무대 도구 띠에서 옮겨 왔다 */}
			<button className={"scope-btn clip" + (sketching ? " on" : "")} aria-pressed={sketching} onClick={() => useDeck.getState().setTool(sketching ? "select" : "sketch")} title={t("sketchOpen")} aria-label={t("sketchOpen")}>
				<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">{SKETCH_ICON}</svg>
			</button>
			<span className="scope-chips" onWheel={(e) => { if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY; }}>
			{chips.map((x) => (
				<span className="scope-chip" key={x.key}>
					<button onClick={() => { if (x.v) { const c = versions.find((k) => k.n === x.v); if (c) setPreview(c); } else setCurrent(x.from - 1); }}
						title={(x.v ? versions.find((c) => c.n === x.v)?.subject : x.from === x.to ? slideTitle(x.from) : "") || undefined}>{label(x)}</button>
					<button className="x" onClick={x.drop} aria-label={`${label(x)} ${t("delete")}`}>×</button>
				</span>
			))}
			</span>
			<span className="scope-wrap" ref={wrap}>
				<button className={"scope-btn pick" + (menu ? " on" : "")} onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="menu" title={t("scopeMenu")}>
					<span className="lbl">{chips.length ? t("scopeMore") : t("scopeAll")}</span>
					<svg className="caret" width="8" height="8" viewBox="0 0 8 8" aria-hidden><path d="M1.5 3l2.5 2.5L6.5 3" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
				</button>
				{menu && (
					<div className="scope-menu" role="menu">
						<button role="menuitemradio" aria-checked={!chips.length} onClick={all}>
							<b>{t("scopeAll")}</b><span>{t("scopeAllHint")}</span>
						</button>
						<button role="menuitem" disabled={scope.includes(here)} onClick={() => { addScope(here); setMenu(false); ta.current?.focus(); }}>
							<b>{t("scopeHere").replace("{n}", String(current + 1))}</b><span>{slideTitle(current + 1) || t("scopeHereHint")}</span>
						</button>
						<button role="menuitem" onClick={() => openPicker("@")}>
							<b>{t("scopeOther")}</b><span>{t("scopeOtherHint")}</span>
						</button>
						{versions.length > 1 && (
							<button role="menuitem" onClick={() => openPicker("@#")}>
								<b>{t("scopeVersion")}</b><span>{t("scopeVersionHint")}</span>
							</button>
						)}
					</div>
				)}
			</span>
		</div>
	);
}

/** 첨부 하나. 그림은 알아볼 크기의 미리보기, 그 밖은 이름과 확장자. 누르면 탐색기에서 그 파일을 보인다. onRemove 가 있으면 모서리 × */
function AttachTile({ rel, onRemove }: { rel: string; onRemove?: () => void }) {
	const t = useT();
	const id = useDeck((s) => s.id);
	const dir = useDeck((s) => s.dir);
	// PDF 의 글자만 짝(x.pdf.txt)은 그 PDF 이름으로 보이고 확장자 자리에 「PDF · 글자」 (2026.12.02)
	const textOnly = isPdfText(rel);
	const name = attachName(materialOf(rel));
	const ext = textOnly ? `PDF · ${t("attTextOnly")}` : (/\.([a-z0-9]+)$/i.exec(name)?.[1] || "").toUpperCase();
	const stem = name.replace(/\.[a-z0-9]+$/i, "");
	const [busy, setBusy] = useState(false);
	// 보낼 첨부(onRemove 가 있는 것)의 PDF 만 — 원본 ↔ 글자만. 글자만은 처음 누를 때 뽑아 x.pdf.txt 로 둔다(pdfAsText)
	const flip = async () => {
		if (textOnly) return useAttach.getState().swap(rel, materialOf(rel));
		setBusy(true);
		try {
			const to = await pdfAsText(dir, rel);
			if (to) useAttach.getState().swap(rel, to);
			else useDeck.getState().notify(`${stem}: ${t("attNoPdfText")}`, "err");
		} catch (e) {
			useDeck.getState().notify(`${stem}: ${e instanceof Error ? e.message : String(e)}`, "err");
		} finally {
			setBusy(false);
		}
	};
	return (
		<span className={"att" + (isImage(rel) ? " img" : "")}>
			<button onClick={() => api.reveal(join(dir, rel))} title={name} aria-label={name}>
				{isImage(rel) ? <img src={deckUrl(id, rel)} alt="" /> : <><span className="nm">{stem}</span><span className="ext">{ext}</span></>}
			</button>
			{onRemove && (isPdf(rel) || textOnly) && (
				<button className="mode" disabled={busy} onClick={flip} title={textOnly ? t("attOriginalHint") : t("attTextOnlyHint")}>
					{busy ? "…" : textOnly ? t("attOriginal") : t("attTextOnly")}
				</button>
			)}
			{onRemove && <button className="x" onClick={onRemove} aria-label={`${name} ${t("delete")}`}>×</button>}
		</span>
	);
}
