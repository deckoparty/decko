// 처음 화면 — 위에 주제 한 줄(쓰면 바로 Claude 가 짓기 시작) · 가져오기 · 열기, 그 아래 최근 덱을 첫 쪽 미리보기 카드로 깐다.
// 창에 끌어 놓기는 DropZone(App 에 하나)이 받는다.
// 2026.11.18 : 최근 목록을 오른쪽 글자 줄에서 화면 대부분을 쓰는 카드로 바꿨다 — 가장 잦은 일이 지난 덱을 여는 것이고, 덱은 모양으로 알아본다.
// 2026.11.26 : 「공유 덱 열기」 — 팀원이 보낸 초대 링크를 브라우저 대신 이 앱의 새 창으로 연다 (collab.rs collab_join). 들어간 곳은 아래 「공유 덱」에 남는다.
// 2026.11.27 : 최근 덱 카드에 관리 메뉴(우클릭 · 카드 위 「⋯」) — 이름 바꾸기 · 탐색기 · Decko 파일 내보내기 · 목록에서 빼기 · 휴지통. 전에는 열기밖에 없어 지우려면 탐색기로 가야 했다.
// 2026.11.30 : 화면을 「새로 만들기」(위)와 「열기」(아래) 두 덩어리로 나눴다. 가져오기 · 열기 · 공유 단추가 주제 칸 밑 템플릿 고르기와 한 줄에 섞여 있었다.
//   템플릿은 드롭다운 대신 표지 그림으로 고른다 (TplPick.tsx).
// 2026.11.30 : 템플릿 표지 줄을 접어 둔다. 늘 펼쳐 두니 만들지 않을 때도 최근 목록을 300px 가까이 밀어냈다.
//   주제를 적기 시작하면 펴지고(템플릿은 만드는 그 순간에만 필요하다) · 지우면 접힌다. 칩을 누르거나 Esc 로 직접 펴고 접는다.
// 2026.12.02 : 「초대 링크로 참여」를 가운데 대화 상자로(SharedDecks.tsx JoinDialog). 카드 줄을 새로 펴 최근 목록을 밀었고 닫을 길이 없었다.
//   「PPTX 가져오기」를 「가져오기」 메뉴로 넓혔다 — PowerPoint · PDF · HTML · 문서 (flows.ts importAny). 「덱 열기」는 무엇을 여는지 몰라 「Decko 파일 열기」.
// 2026.11.30 : 주제 칸에 자료(그림 · PDF · 글 · Word · 엑셀 · PowerPoint · 한글)를 넣는다 — 「자료 넣기」 단추 · 붙여 넣기 · 창에 끌어 놓기.
//   덱 폴더가 아직 없어 attach.ts 의 staged 에 모아 두고, 만들 때 첫 요청에 붙인다 (flows.ts startNew). 주제 없이 자료만 넣어도 시작한다.
// 2026.12.02 : 카드 메뉴 「새 창에서 열기」 · 가운데 단추로 누르기 — 이 창의 덱 · 도는 Claude 는 그대로 두고 다른 덱을 새 창에 연다 (windows.ts)
// 2026.12.02 : 목록을 왼쪽 탐색 + 오른쪽 카드로 다시 짰다 (Library.tsx) — 폴더 · 즐겨찾기 · 정렬 · 찾기 · 여럿 고르기 · 끌어 옮기기 · 카드 메뉴 「내보내기 ›」 모든 형식.
//   가져오기 · 파일 열기 · 초대 링크는 왼쪽 맨 위로 옮겼다(바깥에서 덱을 들여오는 일). 오른쪽 머리는 보고 있는 목록의 일(찾기 · 정렬)만 둔다.
//   주제 칸을 Composer 로 떼었다 — 글자를 칠 때마다 목록 전체가 다시 그려지지 않게.
// 2026.12.03 : 「Decko 파일 열기」(Ctrl+Shift+O)를 없앴다. .decko 는 가져오기 메뉴의 한 갈래로(저장 폴더에 사본을 푸는 일이 가져오기와 같다),
//   팀원이 보낸 .deckob 는 「초대 링크로 참여」 창의 「파일로 참여」로 옮겼다. 저장 폴더 밖 덱 폴더는 창에 끌어 놓아 연다.
//
//   Home         엔진 확인 · 목록 읽기 · 가져오기 · 초대 링크 · 화면 틀
//   Composer     새로 만들기(내용 · 제목 제안 · 자료 · 크기 · 템플릿 · 만들 방향)
//   OpenActs     왼쪽 맨 위 — 가져오기 · 초대 링크로 참여
//   TargetChip   이번 새 덱의 만들 방향 (2026.12.04)
//   ChoiceMenu   갈래 고르기 메뉴. 갈래마다 무엇이 되는지 한 줄 (가져오기 · 만들 방향)
//   Snow         12월 한 달 은은하게 내리는 눈 (Snow.tsx · 2026.12.03)
//   Fireworks    1월 1 ~ 10일 새해 불꽃놀이 (Fireworks.tsx · 2026.12.29)
import { PptUsage } from "./PptUsage";
import { urlOk } from "../lib/urlAsk";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { IMPORT_EXT, type ImportKind, importAny, startNew, useOpening } from "../lib/flows";
import { withOld } from "../lib/legacy";
import { useT } from "../lib/i18n";
import { type DeckTarget, ENGINE_INSTALL, ENGINE_NAME, engineRun, useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";
import { TAKE_EXT, useAttach } from "../lib/attach";
import Library, { Ico, ICON, useLibItems } from "./Library";
import type { SettingsTab } from "./Settings";
import { JoinDialog, useInviteClip, useInvitePaste } from "./SharedDecks";
import TplPick, { SizeChip, SizePick, TplChip } from "./TplPick";
import { fitsSize, NEW_SIZES, sameRatio, type SizeId, sizeIdOf, sizeOf } from "../lib/formats";
import { freshPresets, sampleIdOf, SIZE_SAMPLE } from "../lib/presets";
import { addPreset } from "../lib/templates";
import { contentSize, enoughChange, stopTitle, suggestTitle } from "../lib/suggest";
import Snow, { isChristmas } from "./Snow";
import Fireworks, { isNewYear, Sunrise } from "./Fireworks";
import CloudNudge from "./CloudNudge";

export default function Home({ onSettings, showUsageChoice }: { onSettings?: (tab?: SettingsTab) => void; showUsageChoice?: boolean }) {
	const t = useT();
	// 고른 엔진(Claude Code · Codex · Gemini)이 있는지 — 설정의 경로(비면 저절로 찾기)로 한 번 본다. 엔진 · 경로를 고치면 다시
	// 쓰는 칸만 고른다 — 설정 전체를 보면 다른 설정 하나를 고칠 때마다 처음 화면 · 카드 목록 전체가 다시 그려졌다 (2026.12.03)
	const engine = useSettings((x) => engineRun(x.s).engine);
	const claudePath = useSettings((x) => engineRun(x.s).claudePath);
	const template = useSettings((x) => x.s.template);
	const templates = useSettings((x) => x.s.templates);
	const [noClaude, setNoClaude] = useState(false);
	useEffect(() => {
		let on = true;
		api.claudeDetect(claudePath, engine).then((d) => on && setNoClaude(!d), () => on && setNoClaude(true));
		return () => { on = false; };
	}, [claudePath, engine]);
	const busy = useDeck((x) => x.busy);
	const opening = useOpening((x) => !!x.path);
	const { items, inLib, reload } = useLibItems();
	// 이번에 만들 덱의 템플릿 — 처음엔 설정의 「새 덱」 템플릿. 여기서 바꿔도 설정은 그대로 둔다
	const [tpl, setTpl] = useState(template);
	// 지운 템플릿을 골라 두었으면 설정의 것으로
	const pick = templates.some((x) => x.id === tpl) ? tpl : template;
	// 초대 링크 대화 상자 — null 이면 닫힘, 글이 있으면 그 링크로 바로 참여 (입력칸 밖 Ctrl+V)
	const [join, setJoin] = useState<string | null>(null);
	useInvitePaste(setJoin);
	// 템플릿마다 쓰는 덱 수 — 표지 밑에 적어, 늘 쓰던 것을 알아보게 한다
	const used = useMemo(() => {
		const m = new Map<string, number>();
		for (const it of items ?? []) if (it.deck?.template) m.set(it.deck.template, (m.get(it.deck.template) || 0) + 1);
		return m;
	}, [items]);

	// 갈래를 주면 그 파일만, 없으면(Ctrl+O) 가져올 수 있는 것 모두. 엔진이 다시 짓는 갈래는 지금 고른 템플릿으로
	const pickImport = async (kind?: ImportKind) => {
		const all = Object.values(IMPORT_EXT).flat();
		const p = await open({ filters: kind ? [{ name: t(IMPORT_LABEL[kind]), extensions: withOld(IMPORT_EXT[kind]) }] : [{ name: t("importAll"), extensions: withOld(all) }] });
		if (typeof p === "string") importAny(p, pick);
	};
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); pickImport(); }
		};
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	});

	return (
		<main className="home">
			{(busy || opening) && <div className="progress-line" />}
			<Snow />
			<Fireworks />
			<Library items={items} inLib={inLib} reload={reload}
				foot={onSettings && <CloudNudge decks={items?.length ?? 0} onOpen={() => onSettings("cloud")} />}
				side={<OpenActs engine={ENGINE_NAME[engine].split(" ")[0]} onImport={pickImport} onJoin={() => setJoin("")} />}
				top={(into) => (
					<section className="home-top">
						{/* Claude Code 를 못 찾으면 처음부터 알린다 — 2026.11.27 : 첫 요청을 보내 덱이 만들어진 뒤에야 실패로 알았다 */}
						{noClaude && (
							<div className="home-warn" role="alert">
								<span>{engine === "claude" ? t("claudeMissing") : t("engineMissing").replace("{name}", ENGINE_NAME[engine])}</span>
								<button className="ghost" onClick={() => void openUrl(ENGINE_INSTALL[engine]).catch(() => {})}>{t("claudeInstall")}</button>
								{onSettings && <button className="ghost" onClick={() => onSettings("agent")}>{t("settings")}</button>}
							</div>
						)}
						{showUsageChoice && <PptUsage initial />}
						<Composer pick={tpl} onPick={setTpl} used={used} into={into} noClaude={noClaude} onSettings={onSettings} />
					</section>
				)} />
			{join !== null && <JoinDialog initial={join} onClose={() => setJoin(null)} />}
		</main>
	);
}

/** 새로 만들기: 내용 · 제목 · 자료 · 크기 · 템플릿. 글자를 칠 때 이 안만 다시 그린다.
 *  into 는 보고 있는 폴더의 경로: 거기에 넣는다는 것을 주제 줄 밑에 적는다(flows.ts homeFolder). 모르게 넣으면 미분류에서 찾게 된다
 *  2026.12.04 : 내용과 제목을 나눴다 (사용자 「내용을 먼저 쓰고 그걸 기반해서 제목이 지어지는 ux」).
 *    요청 글 첫 줄이 덱 제목 · 표지 · 템플릿 표지에 그대로 들어가 「~만들어 줘」가 제목이 됐다. 이제 내용을 쓰다 멈추면 Claude 가 제목을 제안하고(suggest.ts suggestTitle),
 *    제목 칸은 비워 둔 채 시작해도 그 제안을 쓴다. 직접 적은 제목이 있으면 묻지 않는다.
 *    내용이 길어지면 글자가 26px 에서 15px 까지 부드럽게 작아진다(contentSize): 긴 설명을 붙여 넣어도 칸이 화면을 다 밀어내지 않고 한눈에 훑인다.
 *    크기(와이드 · 세로 · 카드뉴스 …)를 고르면 템플릿 줄이 그 크기에 맞는 것만 그 비율의 표지로 보인다 (formats.ts fitsSize) */
function Composer({ pick, onPick, used, into, noClaude, onSettings }: { pick: string; onPick: (id: string) => void; used: Map<string, number>; into: string; noClaude: boolean; onSettings?: (tab?: SettingsTab) => void }) {
	const t = useT();
	const templates = useSettings((x) => x.s.templates);
	const def = useSettings((x) => x.s.template);
	const lang = useSettings((x) => x.s.lang);
	const [brief, setBrief] = useState("");
	const [title, setTitle] = useState("");
	const [size, setSize] = useState<SizeId>("wide");
	const staged = useAttach((x) => x.staged);
	const ready = !!brief.trim() || staged.length > 0;
	// 템플릿 줄 — null 이면 주제를 따라간다(적으면 펴짐). 칩 · Esc 로 정하면 그 값. 주제가 비거나 새로 적기 시작하면 다시 따라간다
	const [fold, setFold] = useState<boolean | null>(null);
	const shown = fold ?? ready;
	// 이번에 만들 덱의 만들 방향 (2026.12.04). 처음엔 설정의 기본값이다. 템플릿처럼 여기서 바꿔도 설정은 그대로 둔다.
	// 기본값을 바꾸면(설정 · 처음 설정) 따라간다
	const defTarget = useSettings((x) => x.s.target);
	const [target, setTarget] = useState<DeckTarget>(defTarget);
	useEffect(() => setTarget(defTarget), [defTarget]);
	const [working, setWorking] = useState(false);

	// 고를 크기: 기본 여섯에 내 템플릿의 크기(16:10 · A4 가로 덱에서 저장한 것)를 더한다. 없으면 그 템플릿이 처음 화면에 아예 뜨지 않았다 (2026.12.04)
	const sizes = useMemo(() => [...NEW_SIZES, ...new Set(templates.map((x) => (x.size ? sizeIdOf(x.size) : null)).filter((id): id is SizeId => !!id && !NEW_SIZES.includes(id)))], [templates]);
	// 이 크기에서 고를 수 있는 템플릿: 내 템플릿 가운데 맞는 것, 그리고 그 크기용 샘플 가운데 아직 들이지 않은 것
	const dims = sizeOf(size);
	const mine = useMemo(() => templates.filter((x) => fitsSize(x, dims)), [templates, dims]);
	// 샘플은 템플릿 관리에서 고친 것까지(freshPresets). 전에는 원본 샘플을 보여 주고 들였다 (2026.12.04)
	const sampleEdits = useSettings((x) => x.s.sampleEdits);
	const samples = useMemo(() => freshPresets({ lang, sampleEdits }).filter((p) => p.size && sameRatio(p.size, dims) && !templates.some((x) => sampleIdOf(x.id) === p.id)), [lang, sampleEdits, templates, dims]);
	const choices = useMemo(() => [...mine, ...samples], [mine, samples]);
	// 고른 템플릿이 이 크기에 없으면 그 크기의 대표 샘플(들였으면 그 복사본), 없으면 설정의 「새 덱」 템플릿, 크기를 가리지 않는 것, 맞는 것 가운데 첫째 차례
	const rep = SIZE_SAMPLE[size];
	const chosen = choices.find((x) => x.id === pick)
		?? (rep ? choices.find((x) => sampleIdOf(x.id) === rep) : undefined)
		?? choices.find((x) => x.id === def)
		?? choices.find((x) => !x.size)
		?? choices[0] ?? templates[0];

	// ── 제목 제안 ── 내용을 쓰다 1.2초 멈추면 묻는다. 직접 적은 제목이 있거나 엔진이 없으면 묻지 않는다.
	// 글자 하나 고칠 때마다 다시 묻지 않게, 지난번에 물은 내용과 충분히 달라졌을 때만 (enoughChange)
	const [sugg, setSugg] = useState<{ for: string; title: string } | null>(null);
	const [asking, setAsking] = useState(false);
	const asked = useRef("");
	const ask = (text: string) => {
		asked.current = text;
		setAsking(true);
		suggestTitle(text, staged.map((x) => x.name)).then(
			(x) => { if (asked.current === text) { setSugg({ for: text, title: x }); setAsking(false); } },
			() => { if (asked.current === text) setAsking(false); },
		);
	};
	useEffect(() => {
		const text = brief.trim();
		if (title.trim() || noClaude || text.length < 8 || !enoughChange(asked.current, text)) return;
		const k = setTimeout(() => ask(text), 1200);
		return () => clearTimeout(k);
	}, [brief, title, noClaude]);
	// 내용을 다 지우면 지난 제안도 걷는다: 다른 덱을 새로 적기 시작한 것이다
	useEffect(() => { if (!brief.trim()) { setSugg(null); asked.current = ""; stopTitle(); setAsking(false); } }, [brief]);
	useEffect(() => () => stopTitle(), []);
	const proposal = !title.trim() && sugg ? sugg.title : "";

	// 크기를 바꾸면 그 크기의 대표 템플릿을 고른다: 그 크기로 내가 저장한 템플릿, 없으면 그 크기의 대표 샘플(카드뉴스 · 세로 · presets.ts SIZE_SAMPLE).
	// 둘 다 없으면 고르던 것을 그대로 둔다. 크기를 가리지 않는 템플릿은 글자 크기만 맞춰 어느 크기에나 쓸 수 있다.
	// 이력서처럼 쓰임이 좁은 샘플은 저절로 고르지 않는다 (A4 세로를 골랐다고 이력서가 되면 안 된다)
	const pickSize = (id: SizeId) => {
		setSize(id);
		const d = sizeOf(id);
		const own = templates.find((x) => x.size && sameRatio(x.size, d) && !sampleIdOf(x.id))?.id ?? SIZE_SAMPLE[id];
		if (own) onPick(own);
	};

	const go = async () => {
		if (working) return;
		// 주소가 있는데 웹 찾기가 꺼져 있으면 묻는다 (urlAsk.ts · 2026.12.04)
		if (!(await urlOk(brief))) return;
		setWorking(true);
		stopTitle();
		try {
			// 샘플을 골랐으면 그때 내 템플릿으로 들인다: 표지만 보고 지나간 샘플까지 설정에 쌓이지 않게
			const tpl = templates.some((x) => x.id === chosen.id) ? chosen.id : addPreset(chosen).id;
			await startNew(brief, tpl, undefined, { title: title.trim() || proposal, size: { w: dims.w, h: dims.h }, target });
		} catch (e) { useDeck.getState().notify(String(e), "err"); }
		finally { setWorking(false); }
	};
	const pickMaterial = async () => {
		const p = await open({ multiple: true, filters: [{ name: t("attachKinds"), extensions: TAKE_EXT }] });
		const list = Array.isArray(p) ? p : p ? [p] : [];
		if (list.length) useAttach.getState().stage(list);
		document.getElementById("brief")?.focus();
	};
	const fs = contentSize(brief);
	const xmas = isChristmas();
	const count = brief.trim().length;
	return (
		<>
			{working && <div className="progress-line" />}
			<div className="brief">
				<textarea
					id="brief"
					aria-label={t("brief")}
					autoFocus
					rows={1}
					placeholder={xmas ? t("mascotXmas") : isNewYear() ? t("briefNewYear").replace("{y}", String(new Date(Date.now() + 31 * 864e5).getFullYear())) : t("briefHint")}
					className={xmas ? "xmas" : isNewYear() ? "newyear" : undefined}
					value={brief}
					style={{ "--fs": `${fs.size}px`, "--lh": fs.line, "--fw": fs.weight } as React.CSSProperties}
					onChange={(e) => { if (!brief.trim() !== !e.target.value.trim()) setFold(null); setBrief(e.target.value); }}
					// 파일을 붙여 넣으면 자료로 모은다. 글자만 붙이면 그대로 내용이다: 긴 글을 통째로 붙여도 된다
					onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); useAttach.getState().stage(f); } }}
					onKeyDown={(e) => {
						if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); }
						if (e.key === "Escape" && shown) { e.preventDefault(); setFold(false); }
					}}
				/>
				{/* 크리스마스(12월 21 ~ 25일)에는 자리 글을 「메리 크리스마스!」 하나로 두고 글자마다 빨강 · 초록을 번갈아 칠한다 (2026.12.09 · 사용자).
				    placeholder 는 한 글자씩 색을 줄 수 없어, 칸이 비었을 때 같은 자리에 같은 글꼴로 겹쳐 그린다. 진짜 placeholder 는 읽기 프로그램용으로 남기고 투명하게 둔다 */}
				{!brief && <Sunrise />}
				{xmas && !brief && (
					<div className="brief-xmas" aria-hidden style={{ "--fs": `${fs.size}px`, "--lh": fs.line, "--fw": fs.weight } as React.CSSProperties}>
						{[...t("mascotXmas")].map((c, i, all) => {
							// 빈칸은 세지 않고 글자마다 빨강 · 초록을 번갈아 준다
							const n = all.slice(0, i).filter((x) => x.trim()).length;
							return <span key={i} className={n % 2 ? "g" : "r"}>{c}</span>;
						})}
					</div>
				)}
				{/* 제목: 내용을 적기 시작하면 펴진다. 제안은 칸을 채우지 않고 자리 글로 보이고, 비워 둔 채 시작하면 그 제안이 제목이 된다 */}
				<div className={"title-fold" + (ready || title ? " on" : "")} inert={!(ready || title)}>
					<div className="title-line">
						<label htmlFor="deck-title">{t("newTitle")}</label>
						<input id="deck-title" className={proposal ? "has-proposal" : undefined} value={title} spellCheck={false}
							placeholder={proposal || (asking ? t("newTitleAsking") : noClaude ? t("newTitleHint") : t("newTitleAuto"))}
							onChange={(e) => setTitle(e.target.value)}
							onKeyDown={(e) => {
								// Tab 으로 제안을 받는다 (버전 이름 제안과 같은 손짓 · History.tsx)
								if (e.key === "Tab" && !e.shiftKey && !title && proposal) { e.preventDefault(); setTitle(proposal); }
								if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); go(); }
							}} />
						<span className="title-state" aria-live="polite">
							{asking ? <><i className="dots" aria-hidden />{t("newTitleAsking")}</>
								: proposal ? <><kbd>Tab</kbd>{t("newTitleTake")}</> : null}
						</span>
						{!noClaude && !title.trim() && brief.trim().length >= 8 && !asking && (
							<button className="again" onClick={() => ask(brief.trim())} title={t("newTitleAgain")} aria-label={t("newTitleAgain")}>
								<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v2.8h-2.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
							</button>
						)}
					</div>
				</div>
				<div className="line">
					<button className="material" onClick={pickMaterial} title={t("homeAttachHint")}>
						<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden><path d="M10.5 4.5 5.4 9.6a1.6 1.6 0 0 0 2.3 2.3l5.4-5.4a3 3 0 0 0-4.3-4.3L3.3 7.7a4.4 4.4 0 0 0 6.2 6.2l4-4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
						{t("homeAttach")}
					</button>
					<SizeChip size={dims} open={shown} onToggle={() => setFold(!shown)} />
					<TplChip tpl={chosen} open={shown} onToggle={() => setFold(!shown)} />
					<TargetChip value={target} def={defTarget} onPick={setTarget} />
					{/* 긴 설명을 붙였을 때만 글자 수: 얼마나 넣었는지 가늠하게 */}
					{count >= 200 && <span className="count">{t("newCount").replace("{n}", count.toLocaleString())}</span>}
					<button className="send" onClick={go} disabled={working}>{ready ? t("start") : t("new")}<kbd>↵</kbd></button>
				</div>
				{into && <div className="dest"><Ico d={ICON.folder} />{t("newInto").replace("{path}", into)}</div>}
				{staged.length > 0 && (
					<div className="attach-row staged" aria-label={t("homeAttach")}>
						{staged.map((x, i) => (
							<span className="att" key={(x.path || x.name) + i}>
								<button title={x.path || x.name} aria-label={x.name} tabIndex={-1}>
									<span className="nm">{x.name.replace(/\.[a-z0-9]+$/i, "")}</span><span className="ext">{(/\.([a-z0-9]+)$/i.exec(x.name)?.[1] || "").toUpperCase()}</span>
								</button>
								<button className="x" onClick={() => useAttach.getState().unstage(i)} aria-label={`${x.name} ${t("delete")}`}>×</button>
							</span>
						))}
					</div>
				)}
			</div>
			{/* 크기 · 템플릿: 템플릿이 한 벌뿐이어도 펼친다. 만들 첫 쪽의 모양을 보여 주고, 「파일에서 추가」로 템플릿이 있다는 것을 알린다.
			    접힌 동안은 inert — 숨은 표지에 Tab 이 들어가지 않게 */}
			<div className={"tpl-fold" + (shown ? " on" : "")} id="tpl-fold" inert={!shown}>
				<div className="tpl-pick-wrap">
					<SizePick value={size} onPick={pickSize} sizes={sizes} />
					<TplPick templates={choices} value={chosen.id} def={def} title={title.trim() || proposal} used={used} size={dims}
						samples={new Set(samples.map((x) => x.id))} onPick={onPick} onManage={onSettings && (() => onSettings("templates"))} />
				</div>
			</div>
		</>
	);
}

/** 왼쪽 맨 위 — 바깥에서 덱을 들여오는 일. 복사해 둔 초대 링크가 있으면 점으로 알린다 */
function OpenActs({ engine, onImport, onJoin }: { engine: string; onImport: (k?: ImportKind) => void; onJoin: () => void }) {
	const t = useT();
	const [importOpen, setImportOpen] = useState(false);
	const clip = useInviteClip();
	return (
		<>
			<span className="import-wrap">
				<button onClick={() => setImportOpen(!importOpen)} aria-haspopup="menu" aria-expanded={importOpen} title={`${t("importHint")} (Ctrl+O)`}>
					<Ico d={ICON.import} />{t("openPptx")}
					<svg className="caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M2.5 3.8 5 6.3l2.5-2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
				</button>
				{importOpen && (
					<ChoiceMenu onClose={() => setImportOpen(false)} onPick={(k) => { setImportOpen(false); onImport(k); }}
						items={(Object.keys(IMPORT_LABEL) as ImportKind[]).map((k) => ({
							k, label: <>{t(IMPORT_LABEL[k])}<span className="ext">{IMPORT_EXT[k].map((x) => "." + x).join(" ")}</span></>, hint: t(IMPORT_HINT[k]).replace("{engine}", engine),
						}))} />
				)}
			</span>
			<button className={clip ? "has-clip" : undefined} onClick={onJoin} aria-haspopup="dialog" title={clip ? t("joinClipNote") : t("joinClipHint")}>
				<Ico d={ICON.link} />{t("joinShared")}
			</button>
		</>
	);
}

const IMPORT_LABEL = { pptx: "importPptx", pdf: "importPdf", html: "importHtml", doc: "importDoc", decko: "importDecko" } as const;
const IMPORT_HINT = { pptx: "importPptxHint", pdf: "importPdfHint", html: "importHtmlHint", doc: "importDocHint", decko: "importDeckoHint" } as const;

/** 만들 방향 칩 (2026.12.04): 이번 새 덱을 PowerPoint 편집 우선으로 만들지, 웹 표현 우선으로 만들지.
 *  사용자: 「기본 선택일 뿐이니까 새로운 슬라이드 만들 때에도 고를 수 있어야 하고」. 설정의 기본값과 다르게 골랐으면 칩을 강조해 알린다 */
function TargetChip({ value, def, onPick }: { value: DeckTarget; def: DeckTarget; onPick: (v: DeckTarget) => void }) {
	const t = useT();
	const [open, setOpen] = useState(false);
	const name = t(value === "web" ? "targetWebShort" : "targetPptxShort");
	return (
		<span className="import-wrap">
			<button className={"tpl-chip target-chip" + (open ? " on" : "") + (value !== def ? " changed" : "")} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
				aria-label={`${t("targetHead")}: ${name}`} title={`${t("targetHead")}: ${t(value === "web" ? "targetWeb" : "targetPptx")}`}>
				<span className="nm">{name}</span>
				<svg className="caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
			</button>
			{open && (
				<ChoiceMenu onClose={() => setOpen(false)} onPick={(v) => { setOpen(false); onPick(v); document.getElementById("brief")?.focus(); }} right
					items={TARGETS.map((v) => ({ k: v, on: v === value, label: <>{t(v === "web" ? "targetWeb" : "targetPptx")}{v === def && <span className="ext">{t("targetDefault")}</span>}</>, hint: t(v === "web" ? "targetWebHint" : "targetPptxHint") }))} />
			)}
		</span>
	);
}
const TARGETS: DeckTarget[] = ["pptx", "web"];

/** 갈래를 고르는 떠 있는 메뉴. 줄마다 이름과 무엇이 되는지 한 줄. 가져오기 · 만들 방향이 함께 쓴다.
 *  가져오기는 PPTX 만 그대로 옮기고 나머지는 엔진이 다시 짓는다는 것을 고르기 전에 알게 한다.
 *  2026.12.03 : 창에 고정해 단추 바로 아래에 띄운다. 단추가 왼쪽 칸(스크롤 상자) 안에 있어 칸 너비에서 잘렸다.
 *  고정이라 칸이 스크롤되거나 창 크기가 바뀌면 자리가 어긋난다. 그때는 닫는다.
 *  right 면 단추 오른쪽 끝에 맞춘다 (주제 줄 오른쪽의 칩) */
function ChoiceMenu<K extends string>({ items, onPick, onClose, right }: { items: { k: K; label: ReactNode; hint: string; on?: boolean }[]; onPick: (k: K) => void; onClose: () => void; right?: boolean }) {
	const ref = useRef<HTMLDivElement>(null);
	const [at, setAt] = useState<{ top: number; left: number } | null>(null);
	useLayoutEffect(() => {
		const r = ref.current?.parentElement?.getBoundingClientRect();
		const w = ref.current?.offsetWidth ?? 0;
		if (r) setAt({ top: r.bottom + 6, left: right ? Math.max(8, r.right - w) : r.left });
	}, []);
	useEffect(() => {
		const k = (e: MouseEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) onClose(); };
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
		const gone = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
		addEventListener("mousedown", k);
		addEventListener("keydown", esc);
		addEventListener("scroll", gone, true);
		addEventListener("resize", onClose);
		(ref.current?.querySelector<HTMLElement>("button[aria-checked=true]") ?? ref.current?.querySelector<HTMLElement>("button"))?.focus();
		return () => { removeEventListener("mousedown", k); removeEventListener("keydown", esc); removeEventListener("scroll", gone, true); removeEventListener("resize", onClose); };
	}, [onClose]);
	return (
		<div className="pop import-pop" role="menu" ref={ref} style={at ? { position: "fixed", top: at.top, left: at.left } : { visibility: "hidden" }}>
			{items.map((x) => (
				<button key={x.k} role={x.on === undefined ? "menuitem" : "menuitemradio"} aria-checked={x.on} onClick={() => onPick(x.k)}>
					<b>{x.label}</b>
					<span>{x.hint}</span>
				</button>
			))}
		</div>
	);
}
