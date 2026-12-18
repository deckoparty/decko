// 열린 프로젝트 하나의 상태 — 덱 · 쪽마다 다시 그릴 표식 · 핀 · 대화 · 판.
//
// 목차
//   열기 · 닫기          openProject · closeProject (폴더 감시와 deck:// 등록은 Rust)
//   핫 리로드            onFs — deck.json 이면 목차를, 쪽 HTML 이면 그 쪽만, CSS 면 CSS 만 다시 읽힌다
//   핀                   addPin · updatePin · removePin → .decko/pins.json
//   담당                 setAssign → .decko/assign.json — 공유 덱에서 쪽마다 맡은 팀원. 권한으로 막는 것은 collab.ts · 담당 밖 쓰기 되돌리기는 send 의 fence
//   무대 보기            setFlow — 한 쪽 보기 ↔ 이어 보기(모든 쪽을 세로로 스크롤)
//   요청칸 채우기        mentionSlide — 요청칸에 @쪽 넣기 · refill — 지난 요청을 다시 쓰기 (우클릭 메뉴 · 쪽 목록에서)
//   쪽 손보기            addSlide · duplicateSlide · moveSlide · removeSlide — 쪽 목록 · 우클릭 메뉴가 같이 쓴다 · setTransition — 리본 「전환」 · setHeaderFooter — 「머리글/바닥글」
//                        moveSlides · removeSlides — 여러 슬라이드를 한 걸음으로 (구역을 지키며 옮기고 지운다)
//                        addSection · renameSection · removeSection · moveSection · clearSections — 구역 (sections.ts). 슬라이드를 옮기거나 지워도 구역이 이어진다
//   대화                 send → 작업 사본 맞추기 → claude 한 턴 → 그림 채우기 → 덱 위에 얹기(겹치면 보류) → .decko/talk.json
//   보류                 refreshHolds · holdRetry · holdTake · holdDrop — 덱에 얹지 못한 턴의 변경 묶음 (vcs.rs 「작업 사본」)
//   가지 · 사본          newSian · openSian · openMain · mergeSian · updateSian · dropSian · forkDeck · sendToOrigin · fetchFork (branch.rs)
//   바깥 작업            outside · OUTSIDE_MS — 앱 밖 Claude Code 가 방금 다룬 덱이면 send 가 보내기 전에 한 번 묻는다 (remote.ts touch)
//   직접 편집            applyDirect → 원본 HTML 에 되쓰고 잠시 뒤 한 판으로 남김. 본 쪽 그림 이후 남이 고쳤으면 받지 않는다(base)
//   되돌리기             undo · redo (step) — 무대에 보이는 쪽이면 창을 새로 읽지 않고 바뀐 곳만 그려 넣는다 (morph.ts · setStageMorph)
//   판 · 릴리즈          refreshVersions · preview · restore · release (릴리즈 본체는 파일 끝 makeRelease — 바깥 CLI 도 쓴다)
//   판 비교              startCompare · closeCompare · restoreSlide — 고른 판과 지금을 쪽마다 견주고 한 쪽만 되돌린다 (versions.ts)
//   판 멘션              mentionVersion · send 의 @v<n> — 그 판 파일을 펼쳐 Claude 가 참고로 읽는다 (versions.ts versionContext)
//   내보낸 PPTX 확인     verifyPptx — 내보내기 · 릴리즈 뒤 PowerPoint 가 그린 모양을 웹과 견주어 다를 때만 알린다 (check.ts) · fixDiff
import { feature, exportDuration } from "./productSignals";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, type Commit, type Hold, join, type Landed, type Sian, type Where } from "./api";
import { type Deck, newId, readDeck, rethemeCss, slideHtml, slideSize, type Transition, writeDeck } from "./deck";
import { type Change, templateChanges, updateKey } from "./tplUpdate";
import { COMP_ID, compFile, detachAll, detachIn, mainFrom, makeIn, newCompId, resetIn, syncSlide } from "./components";
import { addSection, moveIds, moveSection, normalize, removeIds, removeSection, renameSection } from "./sections";
import { summarySections, zoomGrid, zoomHtml } from "./zoom";
import { applyOp, applyOpText, locate, type Op } from "./edits";
import { type Morph, morphOps } from "./morph";
import type { HeaderFooter, NotesHF } from "./headerFooter";
import { baseName, type DeckLayout, isBuiltIn, layoutHtml, layoutLabel, layoutList, type PhName, PH_PROMPT, relayout, sectionOf, withLayoutId } from "./layouts";
import { fitPlan, fitSlideHtml, resizeThemeCss, sectionSizeHtml } from "./design";
import { fitK, fitTemplate } from "./formats";
import { layerFor, placeholdersOnly, useLayer } from "./layer";
import { setLayerSource } from "./frames";
// 내보내기 · 검사(pptxgenjs · jszip)는 쓸 때 불러온다 — 시작 청크를 가볍게
import type { Built } from "./exportPptx";
import type { Report } from "./check";
import { tell } from "./frames";
import { type Key, tNow } from "./i18n";
import { remote } from "./transport";
import { type Assign, mergeAssign, type RosterAssigned, splitAssign } from "./rosterAssign";
import { HeldElsewhere } from "./windows";
import { type FontGap, askClaude, installFiles, linkFonts, replaceFonts } from "./fonts";
import { open as pickFiles } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { fillGenerated } from "./imagegen";
import { adoptAttached } from "./adopt";
import { markedPictures, needsPicture, type Shape, type Tool } from "./markup";
import { type Mention, type VersionMention, mentionsIn, versionMentionsIn } from "./mention";
import { deckTemplate, pageMargins, type PinNote, systemPrompt, turnPrompt } from "./prompt";
import { liveDelta, liveEnd, liveFinish, liveInput, liveMessage, liveStart } from "./live";
import { type Step, closeAll, toolInfo } from "./trail";
import { engineRun, type Template, templateOf, useSettings } from "./settings";
// 내보내기 창이 PPTX 에서 달라지는 것을 세느라 이미 첫 묶음에 든다 — 동적으로 불러도 따로 쪼개지지 않는다
import { buildHtml } from "./exportHtml";
import { dropLiveShots, pauseBakes } from "./thumbs";
import { type VersionDiff, diffVersion, restoreSlide as restoreSlideFile, versionContext } from "./versions";

/** 핀 하나 — shape 가 있으면 그어 놓은 표시(펜 · 화살표 · 예전 상자)이고 x, y 는 가리킨 자리다. 번호 표식 자리는 모양에서 잰다 (markup.ts badgeAt) */
/** by — 꽂은 사람 (협업 의견). done — 해결됨 (무대 · 목록에서 감춘다). 바깥 CLI 가 읽는 꼴은 그대로 — 칸만 더했다 */
/** memo — 나만 보는 메모 (Claude 에게 보내지 않는다 · 2026.12.03). done 이면 끝낸 메모 · 해결한 의견 */
export interface Pin { id: string; slide: string; x: number; y: number; text: string; target?: PinNote["target"]; shape?: Shape; at: number; by?: string; done?: boolean; memo?: boolean }
/** 내 핀인가 — 요청칸 위 초안 · 보내기에 드는 것은 내가 꽂은 열린 핀만 (다른 사람 의견은 무대 · 의견 목록에) */
// 메모(memo)는 요청에 들지 않는다 — 고칠 곳을 적어 두는 것이라 보내기에 섞이면 안 된다
export const isMine = (p: Pin, who: string) => !p.done && !p.memo && (!p.by || p.by === who);
/** 대화 칸 핀 목록에서 마우스를 올린 핀 — 무대의 그 핀이 반짝여 어느 것인지 보인다 (Talk.tsx Composer · Workspace.tsx PinMark). 덱에 남지 않는다 */
export const usePinHot = create<{ id: string | null }>(() => ({ id: null }));
/** 대화 칸 핀 띠에서 누른 핀 — 무대가 그 쪽으로 넘어가며 그 핀의 메모를 연다 (Talk.tsx Composer · Workspace.tsx). 받은 무대가 비운다 */
export const usePinOpen = create<{ id: string | null }>(() => ({ id: null }));
export interface ToolUse { name: string; file?: string }
export interface Turn {
	id: string;
	at: number;
	request: string;
	pins: PinNote[];
	/** 요청 글의 @쪽 멘션을 보낼 때 푼 것 — 쪽 순서가 나중에 바뀌어도 같은 쪽을 가리킨다 */
	mentions?: Mention[];
	/** 요청 글의 @v<n> 판 멘션 — 지난 대화에서 그 판을 열 수 있게 커밋을 남긴다 */
	versionMentions?: VersionMention[];
	/** 사용자가 붙인 첨부 (.decko/attach/…). 지난 요청에 무엇을 붙였는지 보인다. 표시 그림(marks-*)은 앱이 만든 것이라 넣지 않는다 */
	attach?: string[];
	reply: string;
	tools: ToolUse[];
	/** queued — 같은 세션의 앞 턴이 돌고 있거나 동시에 돌 수 있는 수가 찼다. 자리가 나면 돈다 */
	status: "queued" | "running" | "done" | "failed" | "stopped";
	cost?: number;
	version?: { n: number; short: string; hash: string };
	error?: string;
	phase?: string;
	/** 작업 과정 (2026.12.01 trail.ts) — 생각 · 도구 · 앱이 한 일을 시간순으로. 이 칸이 생기기 전의 턴에는 없다 */
	trail?: Step[];
	/** 실제로 돌기 시작한 때 · 끝난 때 (기다린 시간은 빼고) — 걸린 시간을 보인다 */
	startedAt?: number;
	endedAt?: number;
	/** 보낸 팀원 — 그 기기의 설정 「내 이름」 */
	by?: string;
	/** 이 턴이 이어 쓴 세션 (Session.key) */
	session?: string;
	/** 팀원 PC 의 Claude 로 돈 턴 — 그 기기와 사람 (collab.rs 「팀원 PC 의 Claude」). 없으면 이 PC 의 Claude */
	runner?: { device: string; name: string };
	/** 덱에 얹지 못하고 보류로 남은 턴 (2026.11.27 vcs.rs 「작업 사본」) — 그 사이 같은 곳을 남이 고쳤다. name 은 보류 갈래 이름(턴 id) · files 는 겹친 파일 */
	held?: { name: string; files: string[] };
}
/**
 * 대화 세션 하나. key 는 앱이 붙인 이름(s1 · s2 …), claude 는 Claude Code 의 세션 id (첫 턴이 돌아야 생긴다)
 * 쪽은 처음 고친 세션으로 확정되고(bind), 그 뒤 그 쪽을 고치는 요청은 그 세션을 이어 쓴다. 세션 하나가 여러 쪽을 맡을 수 있다.
 * owner — 그 세션을 쓰는 팀원 기기 (2026.11.27). 없으면 소유자 묶음(소유자 · 브라우저 팀원).
 *   소유자가 「세션 공유」를 켜지 않으면(기본) 앱 팀원은 자기 PC 의 Claude 로 자기 세션 묶음만 쓴다 — 고르기 · 확정 · 「지금 대화」 모두 묶음 안에서 (routeOf pool).
 *   켜면 전처럼 묶음 없이 모두가 한 세션들을 이어 쓴다
 * by — 그 세션을 연 사람의 이름 (2026.11.27). 세션 공유면 owner 가 비어 누구 대화인지 알 길이 없었다. 옛 세션은 첫 턴의 by 로 본다 (sessionBy)
 */
export interface Session { key: string; claude: string | null; at: number; owner?: string; by?: string }
/** 협업 브라우저에서 온 요청 — by 는 서버가 정한 기기 이름. onStart 는 턴이 만들어지자마자(끝나기 전에) 부른다 */
export interface SendFrom { by: string; current: string | null; talkKey: string | null; pins: Pin[]; onStart?: (r: { key: string; via?: number; turn: string }) => void;
	/** 보낸 팀원의 PC 에서 Claude 를 돌린다 — 그 기기 id (collab.ts 가 그 기기가 붙어 있는지 본다) */
	runner?: string;
	/** 세션 묶음 (Session.owner) — "" 은 소유자 묶음, 없으면 묶음 없이(세션 공유). 정하는 곳은 collab.ts claudeFor */
	pool?: string;
	/** 이 사람이 고쳐도 되는 쪽 파일 (2026.11.27 「담당 쪽만」 권한) — 있으면 Claude 에게 그 쪽만 고치라 이르고, 턴이 그 밖을 고쳤으면 턴 앞 내용으로 되돌린다 */
	scope?: string[];
	/** 이 사람에게 보이지 않는 쪽 파일 (2026.11.27 담당 쪽만 보기) — 사본에서 빼고 돌린 뒤 되돌려 놓는다. Claude 가 읽고 답에 옮기지 못하게 */
	hide?: string[] }
/** 화면 뒤에서 도는 긴 일(PPTX 가져오기) 하나. n 이 0 이면 아직 전체 양을 모른다 */
/** stop: 있으면 진행 막대에 「멈추기」가 선다 (추가 기능 실행) */
export interface Job { id: string; label: string; i: number; n: number; note?: string; stop?: () => void }
/** file — 버전과 함께 만든 PPTX (releases/r<k>-v<n>.pptx). 2026.12.02 부터 앱의 버전은 PPTX 를 만들지 않아 "" 이다 (CLI release --pptx 만 만든다) */
export interface Release { name: string; tag: string; n: number; hash: string; file: string; notes: string; at: string }
/** 화면에 보이는 버전 이름 — git 태그 r<k> 를 v<k> 로. 2026.11.30 : 「판 r3」 → 「버전 v3」. 태그 · 파일 이름(releases/r<k>-v<n>.pptx)은 그대로 둔다 */
export const verOf = (tag: string) => tag.replace(/^r(?=\d)/, "v");
export type Mode = "view" | "pin" | "edit";

interface S {
	dir: string;
	id: string;
	deck: Deck | null;
	rev: Record<string, number>;
	/** 무대 창을 다시 읽을 표식 — rev 와 같이 오르되, 무대 창이 이미 그려 둔 손 편집(liveOut)으로만 바뀐 때는 그대로다. 없으면 rev 를 쓴다 */
	frameRev: Record<string, number>;
	/** theme.css 등 .css 가 바뀐 때 (열 때 · deck-fs). 리본 · 미니 도구 모음의 테마 색 칸이 이것으로 다시 읽는다 (2026.11.30) */
	cssRev: number;
	current: number;
	mode: Mode;
	/** 이어 보기 — 무대에 모든 쪽을 세로로 늘어놓고 스크롤로 넘긴다. 보기 모드에서만 쓴다 */
	flow: boolean;
	/** 무대 도구 — 고르기(보면서 바로 고치기) · 펜 · 화살표 · 상자. mode 는 이것에서 나온다(고르기 → edit, 나머지 → pin).
	 *  2026.11.18 : 보기 · 표시 · 편집 세 모드를 도구 하나로 합쳤다 — 보다가 고치려면 매번 모드를 바꿔야 했다 */
	tool: Tool | "select" | "sketch";
	/** 요청칸에 넣어 달라는 글 — 커서 자리에 끼우거나(whole 아님) 칸 전체를 바꾼다. k 는 같은 글을 거듭 보내도 다시 넣게 하는 표식 */
	insertReq: { text: string; whole?: boolean; k: number } | null;
	pins: Pin[];
	/** 템플릿 업데이트 검토 — 바뀐 값 전후와 적용 · 건너뛰기 (TplReview.tsx · tplUpdate.ts). open 이면 판이 보인다 */
	tplReview: TplReview | null;
	/** 투표 수 — 투표 id → 보기마다 표 수 (polls.ts · 2026.12.03). 누가 무엇을 골랐는지는 소유자 앱만 들고(pollVoters) 공유에는 수만 간다 */
	polls: Record<string, number[]>;
	/** 표 하나 — 그 사람(voter)이 전에 넣은 표는 바뀐다. opt 가 null 이면 거둔다 · pollReset 결과를 지운다 */
	vote: (poll: string, opt: number | null, voter: string) => void;
	pollReset: (poll: string) => void;
	/** 쪽 담당 — 쪽 id → 맡은 팀원 이름들 (2026.11.27). 판에 넣지 않는다(.decko) — 담당을 바꿨다고 판이 생기면 판 목록이 흐려진다 */
	assign: Record<string, string[]>;
	turns: Turn[];
	sessions: Session[];
	/** 쪽 id → 그 쪽을 처음 고친 세션 key */
	bind: Record<string, string>;
	/** 지금 대화 — 대화칸에 보이는 세션이자, 아직 어느 세션도 고치지 않은 쪽에 대한 요청이 가는 세션.
	 *  마지막에 쓰인 세션 · 「새 대화」로 연 세션 · 세션 목록에서 고른 세션 */
	talkKey: string | null;
	/** 도는 턴이 하나라도 있으면 그중 하나 (판 되돌리기 · 쪽 되돌리기를 막는 데 쓴다).
	 *  2026.11.27 : 턴이 작업 사본에서 돌게 되어 손 편집 · Ctrl+Z 는 막지 않는다 — 겹치면 턴 쪽이 보류로 남는다 */
	running: string | null;
	/** 세션 key → 그 세션에서 도는 턴 — 다른 세션끼리는 함께 돈다 */
	runs: Record<string, string>;
	versions: Commit[];
	releases: Release[];
	/** 덱에 들어가지 못한 변경 묶음 — 새것부터 (vcs.rs 보류 갈래) */
	holds: Hold[];
	/** 이 덱이 어느 줄인가 (branch.rs) — sian 이 있으면 가지 폴더를 연 것, main 은 본 덱 폴더, origin 은 사본의 원본 */
	line: Where | null;
	/** 본 덱의 가지들 — 새것부터 */
	sians: Sian[];
	preview: Commit | null;
	/** 되돌릴 수 있는 걸음 수 · 다시 할 수 있는 걸음 수 — 제목 줄 단추가 켜고 끈다 */
	hist: { u: number; r: number };
	/** 협업: 사람마다 되돌릴 수 있는 걸음 수 (브라우저 팀원의 제목 줄 단추) */
	histBy: Record<string, { u: number; r: number }>;
	/** 협업: 쪽마다 마지막으로 손으로 고친 사람 · 때 — 「○○ 님이 고치는 중」 */
	editing: Record<string, { by: string; at: number }>;
	busy: string | null;
	/** busy 와 달리 화면을 막지 않는 일. 프로젝트를 닫아도 남는다 */
	jobs: Job[];
	toast: { text: string; kind: "ok" | "err"; action?: { label: string; run: () => void }; more?: { label: string; run: () => void }[]; sticky?: boolean } | null;
	frames: Set<Window>;
	/** 판 비교 — 고른 판(base)과 지금. 켜져 있으면 무대가 비교 렌즈, 쪽 목록이 바뀐 쪽을 보인다 */
	vdiff: VersionDiff | null;
	/** 비교 렌즈에 바뀐 곳(빨간 덧칠)을 그린다 */
	/** 앱 밖 Claude Code 가 CLI 로 마지막에 다룬 덱 · 때 · 명령 (remote.ts touch). OUTSIDE_MS 안이면 그 덱에서 보내기 전에 한 번 묻는다 */
	outside: { dir: string; at: number; cmd: string } | null;

	openProject: (dir: string) => Promise<void>;
	closeProject: () => Promise<void>;
	setCurrent: (i: number) => void;
	setFlow: (on: boolean) => void;
	setTool: (t: Tool | "select" | "sketch") => void;
	/** 요청칸에 @번호 를 넣는다. 여러 개면 한 번에 (쪽 목록에서 여러 개를 고른 채 끌어 놓기 · 우클릭) */
	mentionSlide: (no: number | number[]) => void;
	refill: (text: string) => void;
	/** 새 슬라이드 — layout 이 없으면 PowerPoint 처럼 지금 쪽과 같은 틀(제목 슬라이드 다음이면 제목 및 내용) */
	addSlide: (at: number, layout?: string) => Promise<void>;
	/** 요약 확대/축소 — 고른 쪽들을 구역의 시작으로 삼고, 첫째 앞에 구역 확대/축소를 모은 요약 쪽을 넣는다 (zoom.ts). 미리 보기 그림은 부른 쪽이 먼저 굽는다 */
	addZoomSummary: (starts: string[]) => Promise<void>;
	/** 레이아웃 바꾸기 — 틀로 만든 쪽이면 개체 틀 내용을 옮겨 바로 바꾸고, 아니면 Claude 에게 배치를 맡긴다 (layouts.ts relayout) */
	setLayout: (i: number, layout: string) => Promise<void>;
	/** 덱 레이아웃 목록(deck.json layouts)과 틀 파일(layouts/<id>.html)을 한 걸음으로 쓴다 — 「보기 › 슬라이드 마스터」 (layouts.ts · 2026.12.02) */
	editLayouts: (layouts: DeckLayout[], files: { file: string; text: string }[], patch?: { master?: string }) => Promise<void>;
	/** 「레이아웃 › 다시 설정」 — 개체 틀의 자리 · 크기 · 서식을 틀대로 (내용 · 개체 틀 밖 요소는 그대로). 틀로 만든 쪽이 아니면 false */
	resetLayout: (i: number) => Promise<boolean>;
	/** 「디자인 › 슬라이드 크기」 — deck.json 크기 · theme.css .slide 크기와, 맞춤 · 최대화면 모든 쪽 내용의 배율 · 자리. 한 걸음 */
	setSlideSize: (size: { w: number; h: number }, mode: "fit" | "max") => Promise<void>;
	/** 고른 쪽만 다른 크기로 (2026.12.04): 쪽 내용을 맞춤 · 최대화로 옮기고 <section> 에 인라인 크기를, deck.json 쪽에 size 를 적는다. null 이면 덱 크기로 되돌린다. 한 걸음 */
	resizeSlides: (ids: string[], size: { w: number; h: number } | null, mode: "fit" | "max") => Promise<void>;
	/** 덱의 theme.css 를 통째로 바꾼다 — 「슬라이드 마스터」. 되돌리기 한 걸음 */
	setThemeCss: (css: string) => Promise<void>;
	duplicateSlide: (i: number) => Promise<void>;
	/** 발표자 메모 (deck.json 의 쪽 notes) — 내보내면 PowerPoint 슬라이드 노트가 된다 */
	setNotes: (slideId: string, notes: string) => Promise<void>;
	/** 슬라이드 숨기기 — 쇼에서 건너뛰고 PPTX 에서도 숨긴 슬라이드가 된다 */
	toggleSkip: (i: number) => void;
	/** 화면 전환 — ids 의 쪽에 같은 값을 쓴다(「모두 적용」이면 모든 쪽). null 이면 걷는다. 한 걸음으로 되돌린다 */
	setTransition: (ids: string[], tr: Transition | null) => Promise<void>;
	/** deck.json 을 한 번에 고친다 — 되돌리기 한 칸 (슬라이드 쇼 설정 · 쇼 재구성 · 예행 연습 시간) */
	editDeck: (fn: (d: Deck) => Deck) => Promise<void>;
	/** 「디자인 › 테마」 · 설정 「이 덱에 적용」 — theme.css 의 색 · 글꼴 변수와 deck.json 의 템플릿을 되돌리기 한 걸음으로 */
	applyTheme: (tpl: Template) => Promise<void>;
	/** 머리글/바닥글 — "all" 이면 덱 값으로 쓰고 쪽마다 다르게 둔 것을 걷는다(「모두 적용」), ids 면 그 쪽만 다르게(「적용」). 한 걸음으로 되돌린다 */
	setHeaderFooter: (hf: HeaderFooter, scope: "all" | string[]) => Promise<void>;
	/** 머리글/바닥글 「메모 및 유인물」 — 덱에 하나 (인쇄가 쓴다) */
	setNotesHeaderFooter: (hf: NotesHF) => Promise<void>;
	/** 찾기 — 쪽마다 찾은 수 (글자만, 태그 · 속성은 보지 않는다) */
	findText: (q: string, cs: boolean) => Promise<number[]>;
	/** 바꾸기 — slideIds 가 없으면 모든 쪽. 바꾼 수. 여러 쪽을 바꿔도 되돌리기 한 걸음 (2026.12.02 · 전에는 쪽마다 한 걸음이라 「모두 바꾸기」를 쪽 수만큼 눌러 되돌렸다) */
	replaceText: (q: string, to: string, cs: boolean, slideIds?: string[]) => Promise<number>;
	/** 컴포넌트 (components.ts · Figma 「Components」 · 2026.12.03). 쪽 안의 요소는 그 쪽 id 와 자식 번호 길로 가리킨다.
	 *  compMake 고른 요소를 원본으로 — 새 id (이미 인스턴스면 null). join 이면 바로 앞의 그 쪽 편집(여러 개를 묶은 것)과 되돌리기 한 걸음이다 · compSync 원본에 맞추기 — 맞춘 인스턴스 수 (ids 가 없으면 모두)
	 *  compPush 이 인스턴스를 원본으로 삼고 다른 인스턴스를 맞춘다 · compReset 원본대로 되돌리기 · compDetach 인스턴스 분리
	 *  compMain 원본 HTML · compRename 이름 바꾸기 · compRemove 목록에서 지우고 모든 인스턴스를 분리한다 */
	compMake: (slideId: string, path: number[], info: { name?: string; w?: number; h?: number; join?: boolean }) => Promise<string | null>;
	compSync: (ids?: string[]) => Promise<number>;
	compPush: (slideId: string, path: number[]) => Promise<number>;
	compReset: (slideId: string, path: number[]) => Promise<void>;
	compDetach: (slideId: string, path: number[]) => Promise<void>;
	compMain: (id: string) => Promise<string | null>;
	compRename: (id: string, name: string) => Promise<void>;
	compRemove: (id: string) => Promise<void>;
	moveSlide: (from: number, to: number) => void;
	removeSlide: (i: number) => void;
	/** 여러 슬라이드를 한 걸음으로. to 는 「이 자리 앞에」(옮기기 전 자리) */
	moveSlides: (ids: string[], to: number) => void;
	removeSlides: (ids: string[]) => void;
	/** 구역 — at 번째 슬라이드에서 새 구역을 열고 그 시작 id 를 돌려준다 (이름 바꾸기 칸을 바로 열려고) */
	addSection: (at: number) => Promise<string | null>;
	renameSection: (start: string, name: string) => void;
	removeSection: (start: string) => void;
	moveSection: (start: string, dir: -1 | 1) => void;
	clearSections: () => void;
	/** 안내선 — 덱 전체가 함께 쓴다. 빈 것이면 deck.json 에서 걷는다. 되돌리기 한 칸 */
	setGuides: (g: { x: number[]; y: number[] }) => void;
	/** by · id — 협업 브라우저 팀원이 꽂은 핀 (그 사람 이름 · 브라우저가 정한 id).
	 *  핀 꽂기 · 메모 고치기 · 지우기 · 해결은 by 의 되돌리기(Ctrl+Z) 한 걸음이 된다 (2026.12.01) */
	addPin: (p: Omit<Pin, "id" | "at" | "by">, by?: string, id?: string) => string;
	updatePin: (id: string, text: string, by?: string) => void;
	/** keep — 되돌리기에 쌓지 않는다 (CLI 가 고친 뒤 핀을 걷을 때: 사람이 한 일이 아니다) */
	removePin: (id: string, by?: string, keep?: boolean) => void;
	/** 꽂기만 하고 비워 둔 채 닫은 핀을 없앤다 — 꽂은 걸음까지 되돌리기에서 빼서 꽂은 적 없는 것처럼 (2026.12.01) */
	discardPin: (id: string) => void;
	/** 의견 해결 · 다시 열기 */
	resolvePin: (id: string, done: boolean, by?: string) => void;
	/** 쪽 담당을 정한다 — 소유자만 (공유 덱 창에서는 막힌다) */
	setAssign: (slideId: string, names: string[]) => void;
	/** 의견 하나를 그 쪽의 세션에 보낸다 — 「○○ 님 의견을 반영해 줘」. from 이 없으면 이 기기 사람이 보낸다 */
	sendPin: (id: string, from?: { by: string; talkKey: string | null; runner?: string; pool?: string; scope?: string[]; hide?: string[] }) => Promise<void>;
	/** force — 앱 밖 Claude Code 가 방금 이 덱을 다뤘어도 보낸다 (알림의 「그래도 보내기」).
	 *  from — 협업 브라우저 팀원이 보낸 요청 (collab.ts). 보낸 사람 · 그 사람이 보던 쪽 · 그 사람의 지금 대화로 처리하고, 호스트 화면(보는 대화 · 핀)은 건드리지 않는다 */
	send: (text: string, attachments?: string[], force?: boolean, from?: SendFrom) => Promise<void>;
	/** turn 을 주지 않으면 지금 대화의 도는 턴 */
	stop: (turn?: string) => void;
	/** 새 세션을 열어 지금 대화로 삼는다 — 대화칸이 빈 새 대화가 된다 */
	newTalk: () => void;
	/** 그 세션의 대화를 본다 — 지금 대화가 된다 (처음 고치는 쪽이 이 세션으로 간다) */
	viewSession: (key: string) => void;
	/** by — 고친 사람 (협업 브라우저 팀원이면 그 이름, 없으면 이 기기의 이름) */
	/** base — 고친 사람이 보던 쪽 그림의 다시 그릴 표식(rev). 그 뒤 남이 그 쪽을 바꿨으면 받지 않는다 — 요소 번호 길이 다른 요소를 가리킨다 */
	/** live — 무대 창이 이미 그려 둔 편집(자리 · 크기 · 서식 style 만). 쓴 뒤 무대 창을 다시 읽지 않는다 (liveOut) */
	applyDirect: (slideId: string, path: number[] | null, op: Op, by?: string, base?: number, live?: boolean) => Promise<void>;
	/** 손으로 고친 것(끌기 · 방향키 이동 · 글 고치기 · 지우기)을 한 걸음 되돌린다 (Ctrl+Z) · 다시 한다 (Ctrl+Y). by 의 걸음만 */
	undo: (by?: string) => Promise<void>;
	redo: (by?: string) => Promise<void>;
	refreshVersions: () => Promise<void>;
	setPreview: (c: Commit | null) => void;
	restore: (c: Commit) => Promise<void>;
	refreshHolds: () => Promise<void>;
	/** 보류한 것을 다시 얹어 본다 — 그 사이 겹친 곳이 풀렸으면 들어간다 */
	holdRetry: (name: string) => Promise<void>;
	/** 보류한 것으로 바꾼다 — 그 묶음이 고친 파일을 묶음 내용 그대로. 덮인 지금 내용은 지난 판에 남는다 */
	holdTake: (name: string) => Promise<void>;
	/** 보류한 것을 버린다 */
	holdDrop: (name: string) => Promise<void>;
	refreshSians: () => Promise<void>;
	/** 가지를 만들어 연다 — from(변경 하나)에서, 없으면 줄기의 지금에서 */
	newSian: (name: string, from?: string) => Promise<void>;
	openSian: (id: string) => Promise<void>;
	/** 가지에서 줄기(본 덱)으로 */
	openMain: () => Promise<void>;
	/** 가지를 줄기에 넣는다. prefer 는 겹쳤을 때 사람이 고른 쪽 (theirs = 가지 것) — 겹쳐서 못 넣었으면 false */
	mergeSian: (id: string, prefer?: "ours" | "theirs") => Promise<boolean>;
	/** 지금 연 가지에 줄기의 변경을 받는다. prefer 는 겹쳤을 때 (theirs = 줄기 것) */
	updateSian: (prefer?: "ours" | "theirs") => Promise<boolean>;
	/** 가지를 치운다 (지우지 않고 치워 둔다) */
	dropSian: (id: string) => Promise<void>;
	/** 덱을 사본으로 떼어 가 연다 */
	forkDeck: (dest: string) => Promise<void>;
	/** 사본의 변경을 원본 덱의 가지로 보낸다 */
	sendToOrigin: (name: string) => Promise<void>;
	/** 사본 폴더의 변경을 이 덱의 가지로 가져온다 */
	fetchFork: (from: string, name: string) => Promise<void>;
	/** 여러 파일(쪽 HTML · theme.css · deck.json)을 한 걸음으로 쓴다 — Ctrl+Z 한 번에 모두 돌아간다. 바뀐 파일 수를 돌려준다 */
	writeFiles: (files: { file: string; text: string }[]) => Promise<number>;
	/** src — 이 창에 열지 않은 덱을 낸다 (처음 화면 카드의 「내보내기」 · exportMany.ts). 없으면 지금 연 덱. 냈으면 true */
	exportTo: (path: string, exact?: boolean, src?: ExportSrc) => Promise<boolean>;
	/** PDF — PowerPoint 가 있으면 내보낸 PPTX 를 PowerPoint 가 PDF 로, 없으면 쪽 그림으로 (pdf.ts) */
	exportPdf: (path: string, src?: ExportSrc) => Promise<boolean>;
	/** HTML — 브라우저로 여는 한 파일. 움직임 · 라이브 요소까지 그대로 (exportHtml.ts) */
	exportHtml: (path: string, src?: ExportSrc) => Promise<boolean>;
	/** 버전 저장 — 지금 변경에 이름 · 설명을 붙인다. 저장됨은 부른 쪽(내보내기 상자)이 보인다. by — 팀원이 남겼으면 그 이름 (collab.ts release 의도) */
	release: (name: string, notes: string, by?: string) => Promise<Release | null>;
	/** action 이 있거나 sticky 면 사용자가 닫을 때까지 둔다 */
	/** more — 단추가 둘 이상 필요한 알림 (글꼴: 대체 글꼴로 바꾸기 · 파일로 설치 · 받는 곳 열기) */
	notify: (text: string, kind?: "ok" | "err", opt?: { action?: { label: string; run: () => void }; more?: { label: string; run: () => void }[]; sticky?: boolean }) => void;
	/** 못 찾은 글꼴을 Claude 에게 맡긴다 — 사용자가 알림의 「맡기기」를 눌렀을 때만 부른다 */
	fixFonts: (missing: string[]) => Promise<void>;
	saveDeck: (deck: Deck) => Promise<void>;
	/** 고른 판과 지금을 견준다. base 가 없으면 직전 판 */
	startCompare: (base?: Commit) => Promise<void>;
	closeCompare: () => void;
	/** 비교 중인 판에서 이 쪽만 되돌린다 (지금 없는 쪽이면 되살린다) — 한 판으로 남긴다 */
	restoreSlide: (slideId: string) => Promise<void>;
	/** 비교 막대에서 빠진 쪽을 끼운 것을 물린다 — 끼우기 바로 전 판(back)으로 돌아가고 비교는 연 채로 둔다 */
	undoRestoreSlide: (back: Commit) => Promise<void>;
	/** 요청칸에 @v<n> 을 넣는다 */
	mentionVersion: (n: number) => void;
	fixDiff: (report: Report) => void;
}

/** 사건 리스너(deck-fs · claude)는 앱에 한 벌만 — 덱을 열 때마다 붙였다 떼면, openProject 가 겹쳐 불릴 때(다시 켠 뒤 덱 열기 + 사용자 클릭 등)
 *  두 벌 붙어 Claude 글자가 두 번 찍혔다. 받은 사건은 지금 연 덱(id) · 지금 도는 턴 것만 쓴다 */
let listening: Promise<unknown> | null = null;
/** 이 앱을 켜 둔 동안 글꼴을 물어본 프로젝트 — 열 때마다 같은 것을 다시 묻지 않는다 */
const fontAsked = new Set<string>();
let directTimer: ReturnType<typeof setTimeout> | undefined;
// 되돌리기 — 손으로 고치기 전의 슬라이드 파일 글을 쌓는다. 파일을 통째로 되쓰면 감시가 쪽을 다시 그린다.
// Claude 턴 · 판 되돌리기 · 다른 덱 열기 때 비운다 — 그 뒤에 옛 글을 되쓰면 Claude 가 고친 것이 함께 사라진다.
// Claude 의 턴 자체는 「판」으로 되돌린다
// 협업: 걸음마다 고친 사람(by)을 단다 — 되돌리기는 사람마다 제 것만 (팀원의 Ctrl+Z 가 다른 사람이 고친 것을 걷지 않게)
// 협업: after 는 그 걸음 직후의 파일 글 — 되돌릴 때 파일이 아직 그 글이어야 되쓴다. 그 사이 다른 사람이 같은 쪽을 고쳤으면
// 파일을 통째로 되쓰면 그 사람이 고친 것까지 사라진다 (2026.11.25 협업 시험에서 찾음) — 그때는 되돌리지 않고 알린다
/** group — 여러 파일을 한 번에 바꾼 걸음(writeFiles)의 번호. 되돌리기 · 다시 하기는 같은 번호의 걸음을 함께 넘긴다 (2026.12.01) */
type FileSnap = { file: string; text: string; after: string | null; by: string; group?: number };
/** 핀 한 걸음 — 그 핀의 앞(was) · 뒤(now) 모습. null 은 없음(꽂기 앞 · 지우기 뒤). 파일이 아니라 앱이 쥔 핀 목록을 되돌린다 (2026.12.01) */
type PinSnap = { pin: string; was: Pin | null; now: Pin | null; by: string; idx?: number };
type Snap = FileSnap | PinSnap;
/** 쪽 파일마다 마지막으로 손 편집 · 되돌리기가 쓴 글과 그 사람 — applyDirect 의 base 검사가 「자기가 방금 고친 것」을 가린다 */
const lastOut = new Map<string, { text: string; by: string }>();
/** 무대 창이 이미 그려 둔 손 편집이 쓴 글 — 쪽 파일마다 마지막 하나. 폴더 감시가 그 파일이 바뀌었다고 알려도 글이 이것과 같으면
 *  무대 창을 다시 읽지 않는다 (frameRev 를 그대로 둔다). 다르면 그 사이 다른 것이 썼다 — 지우고 다시 읽는다.
 *  2026.12.02 : 끌어 옮기기 · 크기 · 회전을 놓을 때마다 쪽 창을 통째로 새로 읽어 갈아 끼웠다. 그 사이 이어서 끌면 끌던 창이 걷혀 끌기가 끊겼다 */
const liveOut = new Map<string, { text: string; at: number }>();
/** 감시 사건이 알린 쪽 파일이 무대 창이 그려 둔 그대로인가 — 손 편집이 쓴 지 5초 안이고 지금 글이 그 글과 같을 때만 */
async function isLiveWrite(dir: string, file: string): Promise<boolean> {
	const w = liveOut.get(file);
	if (!w) return false;
	const now = Date.now() - w.at < 5000 ? await api.readText(dir, file).catch(() => null) : null;
	if (now != null && now === w.text) return true;
	liveOut.delete(file);
	return false;
}
/** 무대가 단다 — 그 쪽 파일을 지금 무대 창이 보이고 있으면 고침을 그 창에 그려 넣고 됐는지 답한다. 그 창이 아니면 null (Workspace.tsx Stage) */
let stageMorph: ((file: string, ops: Morph[]) => Promise<boolean> | null) | null = null;
export const setStageMorph = (f: typeof stageMorph) => { stageMorph = f; };
let undoStack: Snap[] = [];
let redoStack: Snap[] = [];
const UNDO_MAX = 100;
// 쌓임은 모듈 변수라 화면이 모른다 — 바뀔 때마다 걸음 수를 상태로 알린다
const histOf = (by: string) => ({ u: undoStack.filter((x) => x.by === by).length, r: redoStack.filter((x) => x.by === by).length });
const syncHist = () => {
	const names = new Set([...undoStack, ...redoStack].map((x) => x.by));
	useDeck.setState({ hist: histOf(me()), histBy: Object.fromEntries([...names].map((n) => [n, histOf(n)])) });
};
/** keepPins — 핀 걸음은 남긴다. 파일 걸음을 비우는 까닭(옛 글을 되쓰면 Claude 가 고친 것이 사라진다)이 핀에는 없다 (2026.12.01) */
const clearUndo = (keepPins = false) => {
	const keep = (x: Snap) => keepPins && "pin" in x;
	undoStack = undoStack.filter(keep);
	redoStack = redoStack.filter(keep);
	syncHist();
};
/** 핀 걸음을 쌓는다 — 손 편집과 같은 줄에 서서, Ctrl+Z 가 핀 · 쪽 고치기를 한 일 차례대로 되돌린다.
 *  2026.12.01 : 전에는 되돌리기가 파일만 알아, 핀을 꽂은 뒤 Ctrl+Z 를 누르면 핀은 남고 그 전의 쪽 고치기가 되돌려졌다.
 *  표시 모드의 Ctrl+Z 만 따로 「이 쪽의 마지막 핀 지우기」였고, 핀 메모 칸에 커서가 있으면 그마저 닿지 않았다 */
function pinStep(by: string, pin: string, was: Pin | null, now: Pin | null, idx?: number) {
	if (JSON.stringify(was) === JSON.stringify(now)) return;
	undoStack.push({ pin, was, now, by, idx });
	if (undoStack.length > UNDO_MAX) undoStack.shift();
	redoStack = redoStack.filter((x) => x.by !== by);
	syncHist();
}
// 손 편집 · 되돌리기는 한 줄로 차례대로 돈다 — 방향키 이동을 쓰는 중에 Ctrl+Z 가 같은 파일을 읽고 쓰면 하나가 다른 것을 덮는다
let queue: Promise<unknown> = Promise.resolve();
// 턴의 변경을 덱 위에 얹는 일도 이 줄에 선다 — 얹는 사이에 손 편집이 같은 파일을 쓰면 하나가 다른 것을 덮는다
const serial = <T,>(f: () => Promise<T>): Promise<T> => { const r = queue.then(f, f); queue = r.catch(() => {}); return r; };

let compareTimer: ReturnType<typeof setTimeout> | undefined;
/** 비교 중에 파일이 바뀌면(Claude 턴 · 손 편집 · 되돌리기) 잠잠해진 뒤 다시 견준다 */
function refreshCompare(get: () => S, set: (p: Partial<S>) => void) {
	clearTimeout(compareTimer);
	compareTimer = setTimeout(async () => {
		const { dir, id, deck, vdiff } = get();
		if (!deck || !vdiff) return;
		const next = await diffVersion(dir, id, deck, vdiff.base).catch(() => null);
		if (next && get().vdiff?.base.hash === vdiff.base.hash) set({ vdiff: next });
	}, 800);
}

type Setter = (p: Partial<S>) => void;

/** 폴더 감시가 파일마다 마지막으로 알린 때 — 턴을 얹은 뒤 감시가 알리지 않은 파일을 가려낸다 (startRun) */
const fsSeen = new Map<string, number>();

/** 바뀐 파일(덱 폴더 기준 상대 경로) → 목차 · 쪽 그림 · 무대 창 · 서식을 다시 읽힌다. 폴더 감시(deck-fs)와 턴 얹기 뒤 확인이 함께 쓴다 */
async function filesChanged(get: () => S, set: Setter, paths: string[]) {
	// 라이브 문서나 그것이 쓰는 그림이 바뀌면 기억해 둔 라이브 요소 그림을 버린다. 다음 쪽 그림이 지금 모습을 새로 찍는다 (thumbs.ts liveAsk)
	dropSlideTexts(get().dir, paths);
	if (paths.some((p) => (p.startsWith("assets/") && !p.startsWith("assets/fonts/")) || p.startsWith("live/"))) dropLiveShots();
	if (paths.includes("deck.json")) {
		try { const d = await readDeck(get().dir); if (!sameDeck(get().deck, d)) set({ deck: d }); } catch { /* 쓰는 도중 — 다음 사건에서 다시 읽는다 */ }
	}
	if (!get().deck) return;
	// 컴포넌트 원본이 바뀌었으면 인스턴스를 맞춘다 (components.ts · 2026.12.03)
	compsChanged(get, paths);
	// 무대 창이 이미 그려 둔 손 편집만 쓴 쪽 파일 — 쪽 그림(rev)은 새로 하되 무대 창은 다시 읽지 않는다 (liveOut)
	const quiet = new Set((await Promise.all(paths.map(async (p) => (await isLiveWrite(get().dir, p) ? p : "")))).filter(Boolean));
	// 그림 · 라이브 요소는 여러 쪽이 쓸 수 있다. 쓰는 쪽만 다시 그린다 (slidesUsing)
	const id = get().id;
	const shared = paths.filter((p) => (p.startsWith("assets/") && !p.startsWith("assets/fonts/")) || p.startsWith("live/"));
	const using = shared.length && get().deck ? await slidesUsing(get().dir, get().deck!, shared) : new Set<string>();
	const deck = get().deck;
	if (!deck || get().id !== id) return;
	const rev = { ...get().rev }, frameRev = { ...get().frameRev };
	const now = Date.now();
	let hit = false;
	for (const s of deck.slides) {
		const uses = using === "all" || using.has(s.file);
		if (!uses && !paths.includes(s.file)) continue;
		// 쓰는 그림이 함께 바뀌었으면 손 편집만 쓴 쪽이라도 무대 창을 다시 읽는다
		frameRev[s.id] = quiet.has(s.file) && !uses ? frameRev[s.id] ?? rev[s.id] ?? 0 : now;
		rev[s.id] = now;
		hit = true;
	}
	// 마스터 · 레이아웃 파일 — 쪽 뒤에 깔리는 층 · 갤러리 그림을 다시 읽힌다 (layer.ts)
	if (paths.some((p) => p.startsWith("layouts/"))) useLayer.getState().bump();
	if (paths.some((p) => p.endsWith(".css"))) {
		for (const w of get().frames) tell(w, { t: "css" });
		set({ cssRev: Date.now() });
	}
	// 쪽 파일이 하나도 안 바뀌었으면(deck.json · theme.css 만) rev 를 새로 넣지 않는다 — rev 를 보는 곳이 모두 다시 그려진다
	if (hit) set({ rev, frameRev });
	if (get().vdiff) refreshCompare(get, set);
}

/** 그림(assets/) · 라이브 문서(live/)가 바뀌었을 때 다시 그릴 쪽 파일 (2026.12.03).
 *  전에는 어느 쪽이 쓰는지 찾지 않고 모든 쪽을 다시 그렸다. Claude 가 그림을 하나 넣을 때마다 쪽 목록에 보이는 쪽(20개 안팎)을 모두 다시 구워
 *  (쪽 하나 0.5~1.4초 · 그동안 앱이 버벅인다) 만드는 동안 화면이 무거웠다. 이제 그 파일 경로가 든 쪽만 다시 그린다.
 *  서식 · 마스터 · 레이아웃 · 라이브 문서가 쓰는 파일이면 어느 쪽에 걸리는지 몰라 전처럼 모두. 아무도 안 쓰는 새 파일이면 없다.
 *  그 파일을 쓰는 쪽은 뒤이어 쪽 파일이 바뀌며 다시 그려진다 */
/** 쪽 · 서식 · 레이아웃 · 라이브 문서 글. 그림이 연달아 들어와도 안 바뀐 파일은 다시 읽지 않는다.
 *  파일이 바뀌면 filesChanged 가 그 경로를 지우고, 덱을 닫으면 모두 지운다 */
const slideTexts = new Map<string, string>();
const textKey = (dir: string, rel: string) => `${dir}\0${rel}`;
export function dropSlideTexts(dir: string, paths?: string[]) {
	if (!dir) return;
	if (!paths) {
		const p = `${dir}\0`;
		for (const k of slideTexts.keys()) if (k.startsWith(p)) slideTexts.delete(k);
		return;
	}
	for (const rel of paths) slideTexts.delete(textKey(dir, rel));
}
async function cachedText(dir: string, rel: string): Promise<string> {
	const k = textKey(dir, rel);
	const hit = slideTexts.get(k);
	if (hit != null) return hit;
	try {
		const t = await api.readText(dir, rel);
		slideTexts.set(k, t);
		return t;
	} catch {
		return "";
	}
}

export async function slidesUsing(dir: string, deck: Deck, paths: string[]): Promise<Set<string> | "all"> {
	// 쪽 HTML 은 ../assets/a b.png 처럼 그대로 쓰거나 ../assets/a%20b.png 처럼 인코딩해 쓴다
	const uses = (text: string) => paths.some((p) => text.includes(p) || text.includes(encodeURI(p)));
	const others = [deck.theme || "theme.css"];
	for (const sub of ["layouts", "live"]) {
		for (const [n] of await api.list(dir, sub).catch(() => [] as [string, number, number][])) if (/\.(html?|css|svg|js)$/i.test(n)) others.push(`${sub}/${n}`);
	}
	if ((await Promise.all(others.map((f) => cachedText(dir, f)))).some(uses)) return "all";
	const texts = await Promise.all(deck.slides.map((s) => cachedText(dir, s.file)));
	return new Set(deck.slides.filter((_, i) => uses(texts[i])).map((s) => s.file));
}

/** 판 끝이 그대로면 변경 기록 전체를 다시 읽지 않는다. n 은 첫 부모 커밋 수라 목록 길이와 같다 (vcs.rs) */
export function sameTip(cur: Commit[], head: Commit[]): boolean {
	const a = cur[0], b = head[0];
	if (!a || !b) return !a && !b;
	if (a.hash !== b.hash || a.n !== b.n || cur.length !== b.n || a.tags.length !== b.tags.length) return false;
	for (let i = 0; i < a.tags.length; i++) if (a.tags[i] !== b.tags[i]) return false;
	return true;
}

/** 덱을 연 직후 delay 만큼은 기다렸다가, 그 다음 빈 틈에 돌린다. 바로 빈 틈을 보면 첫 그림과 겹친다 */
function whenIdle(fn: () => void, delay = 1500) {
	window.setTimeout(() => {
		if (typeof requestIdleCallback === "function") requestIdleCallback(() => fn(), { timeout: 600 });
		else fn();
	}, delay);
}

/** 새로 이은 글꼴이 이미 그린 글자에 늦게 입히는 일이 있어 쪽을 모두 다시 띄운다 */
function redrawSlides(get: () => S, set: Setter) {
	const now = Date.now(), rev = { ...get().rev };
	for (const s of get().deck?.slides || []) rev[s.id] = now;
	set({ rev, frameRev: { ...get().frameRev, ...rev } });
}

/** 까닭에 들어온 주소 · 긴 글을 걷는다 — 알림 한 줄에 URL 이 그대로 찍혀 읽기 어려웠다 (2026.11.30) */
const shortReason = (r: string) => {
	const s = r.replace(/\(?https?:\/\/\S+\)?/g, "").replace(/\s+/g, " ").trim();
	return s.length > 40 ? s.slice(0, 39) + "…" : s;
};

/**
 * 글꼴 설정 뒤에도 남은 글꼴을 알리고 끝낼 길을 단추로 준다.
 * 대체 글꼴이 깔렸으면 「바꾸기」, 아니면 「파일로 설치」(손으로 받은 파일) + 「받는 곳 열기」.
 * 2026.11.30 : 전에는 까닭만 길게 늘어놓고 끝나, 무엇을 해야 하는지 알 수 없었다
 */
function fontGaps(get: () => S, set: Setter, head: string, gaps: FontGap[]) {
	const subs = gaps.filter((g) => g.substitute);
	const rest = gaps.filter((g) => !g.substitute);
	// 바꿀 글꼴이 있는 줄은 fonts.ts 가 지은 짧은 글이라 자르지 않는다 (유료 · 새 이름 · 못 받아 비슷한 글꼴)
	const lines = gaps.map((g) => `${g.name}: ${g.substitute ? g.reason : shortReason(g.reason)}`);
	const text = `${head}. 아직 없는 글꼴 ${gaps.length}개 · ${lines.join(" / ")}`;
	const pages = [...new Set(rest.map((g) => g.page).filter((p): p is string => !!p))];
	const action = subs.length
		? { label: subs.length === 1 ? `${subs[0].substitute} 로 바꾸기` : "대체 글꼴로 바꾸기", run: () => void swapToSubstitutes(get, set, subs, rest) }
		: { label: "파일로 설치", run: () => void installPicked(get, set) };
	const more = [
		...(subs.length && rest.length ? [{ label: "파일로 설치", run: () => void installPicked(get, set) }] : []),
		// 페이지를 연 뒤에도 알림을 다시 띄운다 — 받은 다음 「파일로 설치」를 눌러야 한다
		...(pages.length ? [{ label: "받는 곳 열기", run: () => { for (const p of pages.slice(0, 3)) void openUrl(p).catch(() => {}); setTimeout(() => fontGaps(get, set, head, gaps)); } }] : []),
	];
	get().notify(text, "err", { action, more, sticky: true });
}

async function swapToSubstitutes(get: () => S, set: Setter, subs: FontGap[], rest: FontGap[]) {
	const { dir, deck } = get();
	if (!deck) return;
	try {
		await replaceFonts(dir, deck, Object.fromEntries(subs.map((g) => [g.name, g.substitute!])));
		if (get().dir !== dir) return;
		if (!get().running) await api.commit(dir, "글꼴 바꾸기").catch(() => null);
		redrawSlides(get, set);
		const done = subs.map((g) => `${g.name} → ${g.substitute}`).join(" · ");
		if (rest.length) fontGaps(get, set, `글꼴을 바꿨습니다 (${done})`, rest);
		else get().notify(`글꼴을 바꿨습니다 · ${done}`, "ok");
	} catch (e) {
		get().notify(String(e), "err", { sticky: true });
	}
}

/** 사용자가 받은 글꼴 파일을 골라 깐다 */
async function installPicked(get: () => S, set: Setter) {
	const { dir, deck } = get();
	if (!deck) return;
	const picked = await pickFiles({ multiple: true, title: "받은 글꼴 파일 고르기", filters: [{ name: "글꼴 (zip · ttf · otf · ttc)", extensions: ["zip", "ttf", "otf", "ttc"] }] }).catch(() => null);
	const paths = (Array.isArray(picked) ? picked : picked ? [picked] : []).map(String);
	if (!paths.length) return;
	try {
		const r = await installFiles(dir, deck, paths);
		if (get().dir !== dir) return;
		if (!get().running) await api.commit(dir, "글꼴 연결").catch(() => null);
		redrawSlides(get, set);
		const head = r.installed.length ? `글꼴 파일 ${r.installed.length}개를 설치했습니다` : `설치하지 못했습니다${r.errors.length ? ` · ${shortReason(r.errors[0])}` : ""}`;
		if (!r.missing.length) get().notify(head, "ok");
		else get().notify(`${head}. 아직 없는 글꼴: ${r.missing.join(" · ")}`, "err", { action: { label: "파일로 설치", run: () => void installPicked(get, set) }, sticky: true });
	} catch (e) {
		get().notify(String(e), "err", { sticky: true });
	}
}

/** 내보낸 파일을 쓴다 — 호스트 앱은 고른 경로에, 공유 덱 창 · 협업 브라우저는 그 이름으로 내려받기.
 *  2026.12.02 : 공유 덱 창에는 파일 · 저장 대화 상자 권한이 없어(collab.rs collab_join) 내보내기를 아예 감췄다. 만드는 일(쪽 그림 · PPTX 굽기)은 화면 안에서 끝나므로
 *               쓰는 자리만 브라우저 내려받기로 바꾸면 팀원도 내보낼 수 있다 */
export async function writeOut(path: string, data: Uint8Array, type = "application/octet-stream") {
	if (!remote) return api.absWriteBytes(path, data);
	const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
	const a = Object.assign(document.createElement("a"), { href: url, download: path.split(/[\\/]/).pop()! });
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** 이 창에 열지 않은 덱을 낼 때 — 처음 화면 카드의 「내보내기」 (exportMany.ts).
 *  quiet — 여러 덱을 한 번에 낼 때 덱마다 「냈습니다」를 띄우지 않는다(다 끝나고 한 번). label — 진행 글 앞에 붙일 덱 이름 */
export interface ExportSrc { deck: Deck; id: string; dir: string; quiet?: boolean; label?: string }
const busyOf = (src?: ExportSrc, i?: number, n?: number) => [src?.label, tNow("exporting"), i ? `${i}/${n}` : ""].filter(Boolean).join(" ");

/** 끝난 알림의 「폴더에서 보기」 — 내려받기에는 열 폴더가 없다 */
const revealOf = (path: string) => (remote ? undefined : { label: tNow("showInFolder"), run: () => void api.reveal(path).catch(() => {}) });

/** 웹에서만 도는 것이 PPTX 에 멈춘 그림으로 들어갔다는 한 줄 (없으면 빈 글). 내보내기 창이 미리 알린 것을 끝난 뒤에도 남긴다 (2026.12.02) */
function stillText(st: Built["still"]) {
	// 덱 크기와 다른 쪽을 그림으로 맞춰 넣었다 (2026.12.04)
	const sized = st.sized?.length ? tNow("sizedRow").replace("{s}", st.sized.join(" · ")) : "";
	if (!st.live && !st.motion) return sized;
	return (sized ? sized + " · " : "") + tNow("pptxStill").replace("{live}", String(st.live)).replace("{motion}", String(st.motion)).replace("{s}", tNow("stillSlides").replace("{s}", st.slides.join(" · ")));
}

/**
 * 내보낸 PPTX 를 PowerPoint 로 그려 웹과 견준다 — 화면을 막지 않는 뒤 일(jobs)로. 같으면 한 줄, 다르거나 그림으로 굳은 곳이 있으면
 * 그 쪽 번호와 「차이 고치기」를 알린다. PowerPoint 가 없는 PC 에서는 확인하지 못했다고만 알린다.
 * 2026.11.24 : 무대의 「비교」(PowerPoint 대조 렌즈)를 걷고 여기로 옮겼다 — 사용자가 바라는 것은 늘 「완전히 같다」라서, 켜서 볼 화면보다 내보낼 때 저절로 확인하는 편이 맞다.
 */
function verifyPptx(get: () => S, deck: Deck, built: Built, reveal?: { label: string; run: () => void }) {
	const { dir, id, versions } = get();
	const job = "verify" + Date.now().toString(36);
	const note = (n: string) => useDeck.setState((st) => ({
		jobs: st.jobs.some((j) => j.id === job) ? st.jobs.map((j) => (j.id === job ? { ...j, note: n } : j)) : [...st.jobs, { id: job, label: tNow("verifying"), i: 0, n: 0, note: n }],
	}));
	note("PowerPoint");
	import("./check").then(({ runCheck, needsFix, SAME }) => runCheck(dir, id, deck, versions[0]?.n ?? 0, note, built)
		.then((report) => {
			if (get().dir !== dir) return;
			const bad = report.slides.filter(needsFix);
			// 같으면 내보낸 파일로 가는 단추를 다시 단다 — 검사 결과가 앞 알림(폴더에서 보기)을 덮는다
			if (!bad.length) return get().notify(tNow("pptxSame"), "ok", reveal ? { action: reveal, sticky: false } : {});
			// 모양이 다른 쪽이 먼저다. 그림으로 굳은 곳만 있으면(돌린 배지처럼 일부러 쓴 효과일 수 있다) 알리기만 하고 붉게 칠하지 않는다
			const differ = bad.filter((x) => x.score > SAME).map((x) => x.no);
			const stiff = bad.filter((x) => x.locked?.length).map((x) => x.no);
			const msg = [differ.length ? `${tNow("pptxDiffers")} ${differ.join(" · ")}` : "", stiff.length ? `${tNow("lockedSlides")} ${stiff.join(" · ")}` : ""].filter(Boolean).join(". ");
			get().notify(msg, differ.length ? "err" : "ok", { action: { label: tNow("fixDiff"), run: () => get().fixDiff(report) } });
		})
		.catch((e) => { if (get().dir === dir) get().notify(`${tNow("pptxNoCheck")}. ${String(e)}`, "err"); })
		.finally(() => { useDeck.setState((st) => ({ jobs: st.jobs.filter((j) => j.id !== job) })); }))
		// 검사 모듈을 불러오지 못했을 때
		.catch((e) => { useDeck.setState((st) => ({ jobs: st.jobs.filter((j) => j.id !== job) })); get().notify(String(e), "err"); });
}

/** 손으로 고친 것은 몇 번이고 이어서 하므로 잠잠해지면 한 판으로 묶는다. 그새 턴이 돌면 끝난 뒤로 미룬다 */
/** 잠잠해지기 전까지 손으로 고친 사람들 — 그 판의 작성자 */
let directBy = new Set<string>();
function directCommit(dir: string, get: () => S, by: string) {
	clearTimeout(directTimer);
	directBy.add(by);
	directTimer = setTimeout(async () => {
		if (get().dir !== dir) return;
		// 판이 새로 생겼을 때만 판 목록을 다시 읽는다 — 고친 뒤 되돌려 바뀐 것이 없으면 판도 없다 (git 을 세 번 부른다)
		if (await flushDirect(dir)) get().refreshVersions();
	}, 4000);
}
/** 남은 손 편집을 지금 판으로 — 턴의 작업 사본을 맞추기 전 · 턴을 덱에 얹기 전. 판으로 남지 않은 손 편집은 사본에 들지 않는다.
 *  2026.11.27 : 턴이 도는 동안 미루던 것을 그만뒀다 — 턴이 덱에 바로 쓰지 않으니 섞일 것이 없다 */
async function flushDirect(dir: string) {
	clearTimeout(directTimer);
	const authors = [...directBy].filter(Boolean).join(" · ");
	directBy = new Set();
	return api.commit(dir, tNow("direct"), authors || me()).catch(() => null);
}

/** from 에서 하나 꺼내 그 파일을 되쓰고, 지금 글은 to 에 쌓는다 — undo · redo 가 같은 길을 반대로 쓴다 */
async function step(get: () => S, from: Snap[], to: Snap[], by: string) {
	const { dir, deck } = get();
	if (!dir || !deck || get().preview) return;
	// 이 사람의 마지막 걸음 — 다른 사람의 걸음은 건너뛴다
	const k = from.map((x) => x.by).lastIndexOf(by);
	if (k < 0) return;
	const [snap] = from.splice(k, 1);
	if ("pin" in snap) {
		const cur = get().pins.find((p) => p.id === snap.pin) ?? null;
		// 그 사이 핀이 바뀌었으면(Claude 에게 보냄 · 팀원이 고침) 이 걸음은 버리고 그 앞 걸음을 되돌린다 — 보낸 핀은 되살릴 것이 아니다
		if (JSON.stringify(cur) !== JSON.stringify(snap.now)) return step(get, from, to, by);
		const list = get().pins;
		const at = list.findIndex((p) => p.id === snap.pin);
		const rest = list.filter((p) => p.id !== snap.pin);
		// 지운 핀은 제 자리(차례 idx)로 — 핀 번호가 차례라 뒤로 가면 번호가 바뀐다
		const back = (w: Pin) => { const i = Math.min(snap.idx ?? rest.length, rest.length); return [...rest.slice(0, i), w, ...rest.slice(i)]; };
		const pins = snap.was ? (at >= 0 ? list.map((p) => (p.id === snap.pin ? snap.was! : p)) : back(snap.was)) : rest;
		useDeck.setState({ pins });
		persistPins(dir, pins);
		to.push({ pin: snap.pin, was: snap.now, now: snap.was, by, idx: at >= 0 ? at : snap.idx });
		syncHist();
		const i = deck.slides.findIndex((x) => x.id === (snap.was ?? snap.now)?.slide);
		if (by === me() && i >= 0 && i !== get().current) get().setCurrent(i);
		return;
	}
	const now = await api.readText(dir, snap.file).catch(() => null);
	if (snap.after != null && now !== snap.after) {
		syncHist();
		const msg = tNow("undoBlocked");
		if (by !== me()) throw new Error(msg);
		return get().notify(msg, "err");
	}
	// 무대에 보이는 쪽이면 창을 새로 읽지 않고 바뀐 곳만 그려 넣는다 (morph.ts · 2026.12.02) — 전에는 Ctrl+Z 마다 창을 통째로 새로 읽어
	// 반 초쯤 뒤에야 바뀌고 고른 것이 풀렸다. 감시 사건이 창을 다시 읽지 않게 손 편집처럼 쓰기 전에 적어 둔다 (liveOut)
	const ops = now != null && by === me() ? morphOps(now, snap.text) : null;
	const put = ops?.length ? stageMorph?.(snap.file, ops) ?? null : null;
	if (put) liveOut.set(snap.file, { text: snap.text, at: Date.now() });
	await api.writeText(dir, snap.file, snap.text);
	lastOut.set(snap.file, { text: snap.text, by });
	findCache.delete(dir + "|" + snap.file);
	// 창이 받지 못했으면(글을 고치는 중 · 길을 못 찾음) 예전처럼 창을 새로 읽는다
	if (put) void put.then((ok) => {
		if (ok) return;
		liveOut.delete(snap.file);
		const id = deck.slides.find((x) => x.file === snap.file)?.id;
		if (id) useDeck.setState((st) => ({ frameRev: { ...st.frameRev, [id]: Date.now() } }));
	});
	if (now != null) to.push({ file: snap.file, text: now, after: snap.text, by, group: snap.group });
	syncHist();
	// 되돌린 쪽이 다른 쪽이면 그 쪽으로 간다 — 보이지 않는 곳에서 바뀌면 되돌렸는지 알 수 없다 (호스트 화면만 — 팀원의 되돌리기로 호스트가 보는 쪽이 넘어가지 않게)
	const i = deck.slides.findIndex((x) => x.file === snap.file);
	if (by === me() && i >= 0 && i !== get().current) get().setCurrent(i);
	markEditing(get, deck.slides[i]?.id, by);
	directCommit(dir, get, by);
	// 묶음 걸음 — 같은 번호의 다음 걸음도 넘긴다 (글꼴 바꾸기 · 개요의 쪽 합치기 · 슬라이드 크기 맞춤이 Ctrl+Z 한 번에 돌아간다)
	if (snap.group != null) {
		const k2 = from.map((x) => x.by).lastIndexOf(by);
		if (k2 >= 0 && "file" in from[k2] && (from[k2] as FileSnap).group === snap.group) return step(get, from, to, by);
	}
}
let groupSeq = 0;

/** 쪽 HTML(글 또는 문서)의 .slide 안 글 조각 — 찾기 · 바꾸기가 본다. 스크립트 · 스타일 글은 뺀다 */
function textNodes(src: string | Document): Text[] {
	const doc = typeof src === "string" ? new DOMParser().parseFromString(src, "text/html") : src;
	const root = doc.querySelector(".slide") || doc.body;
	const w = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const out: Text[] = [];
	for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement?.closest("script, style")) out.push(n as Text);
	return out;
}
function countIn(s: string, q: string, cs: boolean) {
	if (!q) return 0;
	const a = cs ? s : s.toLowerCase(), b = cs ? q : q.toLowerCase();
	let n = 0;
	for (let i = a.indexOf(b); i >= 0; i = a.indexOf(b, i + b.length)) n++;
	return n;
}
/** 찾기가 읽은 쪽의 글 조각 — 덱 폴더 · 쪽 파일마다, 그 쪽의 rev 가 같으면 다시 읽지 않는다 (2026.11.30).
 *  전에는 칠 때마다 · 쪽 하나가 바뀔 때마다 모든 쪽 파일을 읽어 다시 풀었다(가져온 100쪽 덱이면 100번). 덱을 열 때 비운다 */
const findCache = new Map<string, { rev: number; texts: string[] }>();
/** 덱을 다시 읽은 것이 지금 덱과 같으면 넣지 않는다 (2026.11.30) — 같은 덱도 새 객체면 덱을 보는 곳(쪽 목록 · 무대 · 대화의 턴마다)이
 *  모두 다시 그려지고, 공유 중이면 팀원에게 덱을 통째로 다시 보낸다. saveDeck 뒤 감시가 같은 deck.json 을 한 번 더 읽어 늘 겹쳤다 */
const sameDeck = (a: Deck | null, b: Deck) => !!a && JSON.stringify(a) === JSON.stringify(b);

/** 개체 틀의 안내 글 — 앱 언어로 (layouts.ts PH_PROMPT) */
export const phPrompt = (n: PhName) => tNow((PH_PROMPT[n] ?? PH_PROMPT[baseName(n)] ?? "phBody") as Key);

/** 덱 레이아웃의 틀 HTML(<section>) — 덱이 고친 파일이 있으면 그 파일, 아니면 템플릿이 준 HTML, 아니면 기본 틀. 모르는 id 면 null (2026.12.02) */
export async function layoutSection(dir: string, deck: Deck, id: string): Promise<string | null> {
	const l = layoutList(deck).find((x) => x.id === id) ?? (isBuiltIn(id) ? { id } : null);
	if (!l) return null;
	if (l.file) {
		const sec = sectionOf((await api.readText(dir, l.file).catch(() => "")) || "");
		if (sec) return withLayoutId(sec, id);
	}
	const tpl = templateOf(useSettings.getState().s, deck.template).layouts;
	return isBuiltIn(id) ? layoutHtml(id, phPrompt, tpl) : tpl?.[id] ?? null;
}

/** 쪽 더하기 · 빼기 · 옮기기 · 복제도 Ctrl+Z 로 되돌린다. 바꾸기 전후의 deck.json 글을 한 걸음으로 쌓는다.
 *  뺀 쪽의 HTML 파일은 남으므로 deck.json 만 되쓰면 되살아난다. 되쓴 deck.json 은 감시가 목차로 다시 읽는다.
 *  2026.11.27 : 전에는 쪽을 지우면 되돌릴 길이 비교(C)의 「빠진 쪽」뿐이었고, Ctrl+Z 는 다른 쪽의 예전 손 편집을 되돌렸다.
 *  also: deck.json 과 함께 바뀌는 다른 파일(레이아웃을 바꾼 쪽 HTML · theme.css). 바뀐 것을 모두 한 묶음 걸음으로 쌓는다.
 *  2026.12.02 : 전에는 deck.json 만 쌓아, 레이아웃 변경을 Ctrl+Z 하면 목차의 레이아웃 이름만 돌아가고 쪽은 새 배치로 남았다 */
function deckStep(get: () => S, change: () => Promise<void>, also: string[] = []) {
	return serial(async () => {
		const dir = get().dir;
		const files = ["deck.json", ...also];
		const before = await Promise.all(files.map((f) => api.readText(dir, f).catch(() => null)));
		await change();
		const after = await Promise.all(files.map((f) => api.readText(dir, f).catch(() => null)));
		const by = me();
		const steps = files.flatMap((file, k) => (before[k] != null && after[k] != null && before[k] !== after[k] ? [{ file, text: before[k]!, after: after[k], by }] : []));
		if (!steps.length) return;
		const group = steps.length > 1 ? ++groupSeq : undefined;
		for (const x of steps) { undoStack.push({ ...x, group }); lastOut.set(x.file, { text: x.after!, by }); }
		while (undoStack.length > UNDO_MAX) undoStack.shift();
		redoStack = redoStack.filter((x) => x.by !== by);
		syncHist();
	});
}

/** 목차와 지금 쪽을 화면에 한 번에 넣고 deck.json 은 뒤에서 쓴다 (되돌리기 한 걸음은 deckStep 그대로). 쪽 목록 끌어 옮기기 · 지우기가 쓴다.
 *  목차 · 지금 쪽을 따로 넣으면 그 사이 한 그림 동안 무대가 엉뚱한 쪽을 읽는다. 쓰기가 실패하면 파일 그대로 다시 읽어 화면을 되돌리고 알린다 */
function putDeck(get: () => S, set: Setter, deck: Deck, current: number) {
	set({ deck, current });
	deckStep(get, () => writeDeck(get().dir, deck)).catch(async (e) => {
		const d = await readDeck(get().dir).catch(() => null);
		if (d && get().deck === deck) {
			const id = deck.slides[get().current]?.id;
			set({ deck: d, current: Math.max(0, d.slides.findIndex((s) => s.id === id)) });
		}
		get().notify(String(e), "err");
	});
}

/** 템플릿 업데이트 검토 (tplUpdate.ts · Figma 「라이브러리 업데이트」 · 2026.12.03) — 이 덱의 템플릿이 theme.css 에 베낀 뒤로 바뀌었으면
 *  무엇이 바뀌었는지 알리고 「업데이트 적용」을 건넨다. 한 업데이트는 이번 실행에서 한 번만 묻고, 「건너뛰기」는 이 PC 가 기억한다 */
const tplAsked = new Set<string>();
export interface TplReview { name: string; changes: Change[]; open: boolean; apply: () => void; skip: () => void }
let tplToast: S["toast"] = null;
let tplWatch: (() => void) | null = null;
let tplTimer = 0;
async function checkTemplate(get: () => S, set: Setter) {
	const { dir, id, deck } = get();
	if (remote || get().preview || !deck?.template) return;
	const tpl = useSettings.getState().s.templates.find((x) => x.id === deck.template);
	if (!tpl) return;
	const key = updateKey(id, tpl);
	if (tplAsked.has(key) || localStorage.getItem(key)) return;
	const css = await api.readText(dir, deck.theme || "theme.css").catch(() => null);
	const changes = css == null ? null : templateChanges(css, tpl);
	if (!changes?.length || get().dir !== dir) return;
	tplAsked.add(key);
	// 2026.12.03 : 알림 한 줄에 「강조 색 · 제목 글꼴」만 적던 것을 검토 판으로 — 무엇이 어떻게 바뀌는지 보여야 적용을 정한다 (TplReview.tsx)
	const review: TplReview = {
		name: tpl.name, changes, open: false,
		apply: () => void get().applyTheme(tpl).then(() => { set({ tplReview: null }); get().notify(tNow("tplUpdateDone"), "ok"); }, (e) => get().notify(String(e), "err")),
		skip: () => { try { localStorage.setItem(key, "1"); } catch {} set({ tplReview: null }); },
	};
	set({ tplReview: review });
	get().notify(tNow("tplUpdated").replace("{name}", tpl.name).replace("{n}", String(changes.length)), "ok", {
		sticky: true,
		action: { label: tNow("tplReview"), run: () => { const r = get().tplReview; if (r) set({ tplReview: { ...r, open: true }, toast: null }); } },
	});
	tplToast = get().toast;
}
/** 다른 길(설정 › 템플릿 「이 덱에 적용」)로 적용했으면 남은 업데이트 알림을 걷는다 */
function tplToastDone(get: () => S, set: Setter) {
	if (tplToast && get().toast === tplToast) set({ toast: null });
	tplToast = null;
	set({ tplReview: null });
}

/** 여러 파일을 되돌리기 한 걸음으로 쓴다 (컴포넌트 만들기 · 맞추기 · 반영). group 을 주면 그 걸음에 잇는다.
 *  쓴 쪽은 「고치는 중」으로 알리고, 잠잠해지면 한 판으로 남긴다 (손 편집과 같다) */
async function writeGroup(get: () => S, writes: { file: string; before: string | null; after: string }[], group = ++groupSeq) {
	const { dir, deck } = get();
	const by = me();
	for (const w of writes) {
		if (w.before === w.after) continue;
		await api.writeText(dir, w.file, w.after);
		lastOut.set(w.file, { text: w.after, by });
		findCache.delete(dir + "|" + w.file);
		// 새 파일(원본을 처음 쓸 때)은 되돌릴 앞 글이 없다 — 목차 걸음을 되돌리면 쓰이지 않는다
		if (w.before != null) undoStack.push({ file: w.file, text: w.before, after: w.after, by, group });
		markEditing(get, deck?.slides.find((s) => s.file === w.file)?.id, by);
	}
	while (undoStack.length > UNDO_MAX) undoStack.shift();
	redoStack = redoStack.filter((x) => x.by !== by);
	syncHist();
	directCommit(dir, get, by);
}
const lastGroup = () => groupSeq;

/** 인스턴스를 원본에 맞춘다 — ids 가 없으면 모든 컴포넌트. 바뀐 쪽만 쓰고, 맞춘 인스턴스 수를 돌려준다 */
async function syncComps(get: () => S, ids?: string[], group?: number) {
	const { dir, deck } = get();
	const list = (deck?.components ?? []).filter((c) => !ids || ids.includes(c.id));
	if (!deck || !list.length) return 0;
	const mains = new Map<string, string>();
	for (const c of list) { const m = await api.readText(dir, compFile(c.id)).catch(() => null); if (m?.trim()) mains.set(c.id, m.trim()); }
	if (!mains.size) return 0;
	const writes: { file: string; before: string; after: string }[] = [];
	let n = 0;
	for (const s of deck.slides) {
		if (!s.file) continue;
		const src = await api.readText(dir, s.file).catch(() => null);
		if (src == null || !src.includes("data-comp")) continue;
		const r = syncSlide(src, mains);
		if (r) { writes.push({ file: s.file, before: src, after: r.html }); n += r.n; }
	}
	if (writes.length) await writeGroup(get, writes, group);
	return n;
}

/** 원본 파일이 바뀌었다(Claude · 바깥 CLI · 다른 창) — 잠깐 모았다가 그 컴포넌트의 인스턴스를 맞춘다. 공유 덱 창은 소유자 앱이 맞춘다 */
let compTimer = 0;
const compDirty = new Set<string>();
function compsChanged(get: () => S, paths: string[]) {
	if (remote) return;
	for (const p of paths) { const m = /^components\/(c[a-z0-9]{4,16})\.html$/.exec(p); if (m) compDirty.add(m[1]); }
	if (!compDirty.size) return;
	clearTimeout(compTimer);
	compTimer = window.setTimeout(() => {
		const ids = [...compDirty];
		compDirty.clear();
		void serial(() => syncComps(get, ids)).then((n) => { if (n) get().notify(tNow("compSynced").replace("{n}", String(n)), "ok"); }, () => {});
	}, 600);
}

/** 추가 기능(extHost.ts)이 쓰는 파일: 손 편집과 같은 되돌리기 줄에 한 걸음씩 쌓는다. 실행이 끝나면 extCommit 이 변경 하나로 남긴다.
 *  쓰기 전에 남은 손 편집을 먼저 변경으로 남긴다: 그대로 두면 사람이 고친 것이 추가 기능의 변경 이름 아래 섞인다 (2026.12.01) */
export const extWrite = (file: string, text: string) => serial(async () => {
	const { dir } = useDeck.getState();
	if (!dir) throw new Error(tNow("extNoDeck"));
	if (directBy.size) await flushDirect(dir);
	const before = await api.readText(dir, file).catch(() => null);
	if (before === text) return;
	await api.writeText(dir, file, text);
	const by = me();
	lastOut.set(file, { text, by });
	// 새 파일(새 슬라이드)은 되돌릴 앞 글이 없다: 목차(deck.json) 걸음을 되돌리면 그 슬라이드가 빠진다
	if (before == null) return;
	undoStack.push({ file, text: before, after: text, by });
	if (undoStack.length > UNDO_MAX) undoStack.shift();
	redoStack = redoStack.filter((x) => x.by !== by);
	syncHist();
});
export const extCommit = (message: string) => serial(async () => {
	const { dir } = useDeck.getState();
	if (!dir) return;
	if (await api.commit(dir, message, me()).catch(() => null)) await useDeck.getState().refreshVersions();
});

/** 이 쪽을 지금 손으로 고친 사람 — 협업 화면이 「○○ 님이 고치는 중」을 보인다 */
function markEditing(get: () => S, slideId: string | undefined, by: string) {
	if (!slideId) return;
	useDeck.setState({ editing: { ...get().editing, [slideId]: { by, at: Date.now() } } });
}

/** 앱 밖 Claude Code 의 마지막 명령 뒤 이 시간 안이면 그 덱에서 보내기 전에 묻는다.
 *  2026.11.25 : 5분. 바깥 세션은 파일을 고치는 몇 분 동안 CLI 를 부르지 않기도 해서 짧게 잡으면 한창 고치는 중에 풀린다 */
export const OUTSIDE_MS = 5 * 60 * 1000;
/** CLI 가 주는 경로(D:\…)와 앱이 쥔 경로를 견준다 — 빗금 · 대소문자 · 끝 빗금이 달라도 같은 폴더 */
export const sameDir = (a: string, b: string) => {
	const n = (p: string) => p.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
	return !!a && !!b && n(a) === n(b);
};

const persistPins = (dir: string, pins: Pin[]) => api.writeText(dir, ".decko/pins.json", JSON.stringify(pins, null, 1)).catch(() => {});

/** 투표 (2026.12.03) — 누가 어느 보기를 골랐는지. 앱 상태 폴더에 둔다(판에 넣지 않는다): 회의마다 바뀌는 값이라 변경 기록을 어지럽히지 않게.
 *  공유에는 수만 올린다(polls) — 누가 무엇을 골랐는지는 소유자 PC 밖으로 나가지 않는다 */
type Voters = Record<string, Record<string, number>>;
const POLLS_FILE = ".decko/polls.json";
let pollVoters: Voters = {};
/** 담당의 두 원본 (rosterAssign.ts) : assign.json 몫과 명부에서 「담당 슬라이드만」인 사람. store.assign 은 둘을 합친 것이다 */
let fileAssign: Assign = {};
let rosterPeople: RosterAssigned[] = [];

/** 명부에서 담당이 권한이 되는 사람 (나는 빼고). 원격 화면은 소유자가 합친 담당을 받으므로 읽지 않는다 */
async function rosterOf(dir: string): Promise<RosterAssigned[]> {
	if (remote) return [];
	const v = await api.trustState(dir).catch(() => null);
	return (v?.people ?? []).filter((p) => p.role === "assigned" && !p.me).map((p) => ({ id: p.id, name: p.name, slides: p.slides }));
}
const POLL_ID = /^v[a-z0-9]{4,16}$/;
const pollCounts = (v: Voters) => Object.fromEntries(Object.entries(v).map(([id, by]) => {
	const n: number[] = [];
	for (const opt of Object.values(by)) if (Number.isInteger(opt) && opt >= 0 && opt < 20) n[opt] = (n[opt] ?? 0) + 1;
	return [id, Array.from(n, (x) => x ?? 0)];
}));
const persistPolls = (dir: string) => api.writeText(dir, POLLS_FILE, JSON.stringify(pollVoters, null, 1)).catch(() => {});
/** .decko/talk.json — sessionId 는 세션이 하나뿐이던 때(2026.11.25 전)의 칸. 옛 앱도 읽게 지금 대화의 세션을 적어 둔다 */
type TalkFile = { turns: Turn[]; sessions?: Session[]; bind?: Record<string, string>; talkKey?: string | null; sessionId?: string | null };
export const persistTalk = (dir: string, st: Pick<S, "turns" | "sessions" | "bind" | "talkKey">) => {
	const file: TalkFile = {
		sessions: st.sessions,
		bind: st.bind,
		talkKey: st.talkKey,
		sessionId: st.sessions.find((x) => x.key === st.talkKey)?.claude ?? null,
		// 기다리던 턴도 멈춘 것으로 — 다시 켜면 줄이 비어 있어 「대기 중」인 채 영영 돌지 않는다 (2026.11.27). 멈춘 턴은 「요청 다시 쓰기」로 되살린다
		turns: st.turns.map((t) => (t.status === "running" || t.status === "queued" ? { ...t, status: "stopped", trail: closeAll(t.trail) } : t)),
	};
	return api.writeText(dir, ".decko/talk.json", JSON.stringify(file, null, 1)).catch(() => {});
};
/** 다음 세션 — s1 · s2 … (번호는 묶음과 상관없이 덱 하나에서 이어 간다). pool 이 팀원 기기면 그 사람 세션 */
export const nextSession = (list: Session[], pool?: string, by?: string): Session => ({ key: "s" + (Math.max(0, ...list.map((x) => Number(x.key.slice(1)) || 0)) + 1), claude: null, at: Date.now(), ...(pool ? { owner: pool } : {}), ...(by ? { by } : {}) });
/** 세션을 연 사람 — 적어 둔 이름, 없으면(옛 세션) 그 세션 첫 턴을 보낸 사람 */
export const sessionBy = (s: Session, turns: Turn[], first?: string) => s.by || turns.find((x) => (x.session ?? first) === s.key && x.by)?.by || "";
/** 소유자 화면이 쓰는 묶음 — 세션 공유를 켰으면 묶음 없이, 아니면 소유자 묶음("") */
export const hostPool = (): string | undefined => (useSettings.getState().s.collab.shareClaude ? undefined : "");
/** 그 묶음의 세션인가 — pool 이 없으면(세션 공유) 모두 */
export const inPool = (x: Session, pool?: string) => pool === undefined || (x.owner ?? "") === pool;
/** 쪽 확정의 열쇠 — 소유자 묶음 · 세션 공유는 쪽 id 그대로(옛 talk.json 과 같다), 팀원 묶음은 「기기/쪽」 */
export const bindKey = (pool: string | undefined, slide: string) => (pool ? `${pool}/${slide}` : slide);
/** 「설정 › 협업」이 켜져 있나 — 꺼져 있으면 세션 하나 · 이름 없이 전처럼 돈다 */
export const team = () => useSettings.getState().s.collab.on;
/** 이 기기를 쓰는 팀원 — 협업을 켰을 때만. 판의 작성자로도 남긴다 (꺼져 있으면 빈 글 → 판 작성자는 전처럼 Decko) */
export const me = () => (team() ? useSettings.getState().s.me.trim() : "");
/** 새 Claude 세션 id (--session-id) */
const uuid = (): string =>
	crypto.randomUUID?.() ??
	[...crypto.getRandomValues(new Uint8Array(16))]
		.map((b, i) => (i === 6 ? (b & 15) | 64 : i === 8 ? (b & 63) | 128 : b).toString(16).padStart(2, "0"))
		.join("")
		.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
/** 세션 기록을 잃었을 때 새 세션 앞에 붙일 요약 — 이 세션의 최근 요청 · 답 · 고친 파일과 시킨 사람 (오래된 것부터) */
export function recapOf(turns: Turn[], key: string, skip: string): string {
	const mine = turns.filter((t) => t.session === key && t.id !== skip && t.status !== "running").slice(-8);
	if (!mine.length) return "";
	const cut = (s: string, n: number) => {
		const one = s.replace(/\s+/g, " ").trim();
		return one.length > n ? one.slice(0, n) + "…" : one;
	};
	const lines = mine.map((t) => {
		const files = [...new Set(t.tools.map((x) => x.file).filter(Boolean))];
		return `- ${t.by ? `${t.by}: ` : ""}${cut(t.request || t.pins.map((p) => p.text).join(" · "), 300)}\n  → ${cut(t.reply || t.error || "", 400)}` + (files.length ? `\n  files: ${files.join(", ")}` : "");
	});
	return `The earlier Claude session for these slides could not be restored. Recent requests in this session, oldest first:\n${lines.join("\n")}\n\n`;
}

/**
 * 이 요청이 갈 세션 — 보내기와 요청칸의 「보낼 곳」 미리보기가 같은 규칙을 쓴다.
 * 협업을 켜면: 요청이 가리키는 쪽(@쪽 → 핀을 꽂은 쪽 → 지금 보는 쪽)을 처음 고친 세션이 있으면 그 세션을 잇는다 — 다른 팀원이 쓰던 세션이어도.
 * 처음 보는 쪽이면 지금 대화(마지막에 쓰인 세션 · 「새 대화」로 연 세션). 꺼져 있으면 늘 지금 대화.
 * 세션이 하나도 없으면 key 가 null — 보낼 때 새로 연다.
 * via 는 세션을 정한 쪽의 번호 (지금 대화로 가면 없음)
 */
export function routeOf(st: Pick<S, "deck" | "current" | "pins" | "bind" | "sessions" | "talkKey">, text: string, pool?: string): { key: string | null; via?: number; targets: string[] } {
	// 묶음 밖 세션은 없는 것으로 본다 — 남의 세션을 보던 중에 보내도 내 세션으로 간다
	const mine = st.sessions.filter((x) => inPool(x, pool));
	const live = (k?: string | null) => !!k && mine.some((x) => x.key === k);
	const talk = live(st.talkKey) ? st.talkKey : mine.at(-1)?.key ?? null;
	const deck = st.deck;
	if (!deck) return { key: talk, targets: [] };
	const mentions = mentionsIn(text, deck);
	const cur = deck.slides[st.current];
	const targets = mentions.length ? mentions.map((m) => m.id) : st.pins.length ? st.pins.map((p) => p.slide) : cur ? [cur.id] : [];
	if (!team()) return { key: talk, targets };
	const hit = targets.find((id) => live(st.bind[bindKey(pool, id)]));
	if (hit) return { key: st.bind[bindKey(pool, hit)], via: deck.slides.findIndex((x) => x.id === hit) + 1, targets };
	return { key: talk, targets };
}
/** 답 글자 조각을 잠깐(30ms) 모았다 한 번에 넣는다. 조각마다 turns 를 바꾸면 대화 · 쪽 목록이 조각 수만큼 다시 그려진다.
 *  requestAnimationFrame 이 아니라 타이머 — 창을 내리거나 가려도 글자가 쌓이게. 생각 글(think)도 같은 길로 모은다 */
let textTimer: ReturnType<typeof setTimeout> | undefined;
function flushText(get: () => S, set: (p: Partial<S>) => void) {
	clearTimeout(textTimer);
	textTimer = undefined;
	if (!pendingText.size) return;
	const add = new Map(pendingText);
	pendingText.clear();
	set({ turns: get().turns.map((t) => {
		const a = add.get(t.id);
		if (!a) return t;
		// 생각 글은 하는 중인 생각 단계 끝에 붙인다 (trail.ts)
		let trail = t.trail;
		if ((a.think || a.tokens != null) && trail?.length) {
			const i = trail.length - 1, s = trail[i];
			if (s.k === "think" && s.end == null) trail = [...trail.slice(0, i), { ...s, text: s.text + a.think, tokens: a.tokens ?? s.tokens }];
		}
		return { ...t, reply: t.reply + a.text, trail };
	}) });
}
const pendingText = new Map<string, { text: string; think: string; tokens?: number }>();
const pendingOf = (turn: string) => { const p = pendingText.get(turn) ?? { text: "", think: "" }; pendingText.set(turn, p); return p; };
function queueText(get: () => S, set: (p: Partial<S>) => void, turn: string, text: string, think = false) {
	const p = pendingOf(turn);
	if (think) p.think += text; else p.text += text;
	textTimer ??= setTimeout(() => flushText(get, set), 30);
}
/** 생각 토큰 어림 수 — 생각 글이 비어 오는 모델에서는 이것만이 「생각이 나아간다」는 표시다 */
function queueTokens(get: () => S, set: (p: Partial<S>) => void, turn: string, n: number) {
	pendingOf(turn).tokens = n;
	textTimer ??= setTimeout(() => flushText(get, set), 30);
}

const readJson = async <T,>(dir: string, rel: string, d: T): Promise<T> => {
	try { return JSON.parse(await api.readText(dir, rel)); } catch { return d; }
};

/** 도는 턴 → 그 턴의 작업 사본 (도구 줄의 경로를 덱 기준으로 바꾼다) */
const workOf = new Map<string, string>();
/** p 가 dir 폴더 안인가 */
const within = (dir: string, p: string) => p.replace(/\\/g, "/").toLowerCase().startsWith(dir.replace(/\\/g, "/").replace(/\/$/, "").toLowerCase() + "/");
/** Claude 가 고친 파일 경로를 프로젝트 기준 상대 경로로 */
const relOf = (dir: string, p?: string) => {
	if (!p) return undefined;
	const a = p.replace(/\\/g, "/"), d = dir.replace(/\\/g, "/").replace(/\/$/, "") + "/";
	return a.toLowerCase().startsWith(d.toLowerCase()) ? a.slice(d.length) : a;
};

/** 동시에 도는 턴의 가장 많은 수 — Claude 프로세스 · 사용량이 한꺼번에 몰리지 않게 */
const MAX_RUNS = 3;
/** 턴이 고친 파일을 알려 주는 도구 — 함께 돈 턴의 판에 이 파일들만 담는다 */
const EDIT_TOOLS = ["Write", "Edit", "MultiEdit", "NotebookEdit"];
/** slides — 그 요청이 가리킨 쪽(routeOf targets). 다른 세션이 같은 쪽을 고치는 동안은 돌지 않는다 */
type Waiting = { turn: string; key: string; slides: string[]; exec: () => Promise<void>; done: () => void };
/** 기다리는 턴 — 앞에서부터, 그 세션이 비고 자리가 나면 돈다 */
let waiting: Waiting[] = [];
/** 턴 세우기는 한 줄로 — 「도는 중 · 기다리는 턴」을 본 뒤 턴을 세우기까지 판 남기기를 기다리는 틈에 다른 요청(다른 팀원 · 같은 요청 두 번)이
 *  끼어들면 한 세션에 턴 둘이 함께 돌았다 (2026.11.25 협업 시험에서 찾음). 실행은 세션마다 따로 돈다 */
let sendChain: Promise<unknown> = Promise.resolve();

const setRuns = (set: (p: Partial<S>) => void, runs: Record<string, string>) => set({ runs, running: Object.values(runs)[0] ?? null });
/** 도는 세션 → 그 턴이 가리킨 쪽 */
const runSlides: Record<string, string[]> = {};
/** 세션 key 의 요청이 쪽 slides 를 고치려 할 때 막히나 — 다른 세션이 그 쪽을 고치는 중이거나, 앞서 기다리는 다른 세션 요청(before)이 그 쪽을 가리킨다 */
function clash(key: string, slides: string[], before: Waiting[]) {
	if (!slides.length) return false;
	const held = new Set<string>();
	for (const [k, ids] of Object.entries(runSlides)) if (k !== key) ids.forEach((id) => held.add(id));
	for (const w of before) if (w.key !== key) w.slides.forEach((id) => held.add(id));
	return slides.some((id) => held.has(id));
}

function startRun(get: () => S, set: (p: Partial<S>) => void, w: Waiting) {
	setRuns(set, { ...get().runs, [w.key]: w.turn });
	runSlides[w.key] = w.slides;
	// 걸린 시간은 여기서부터 — 기다린 시간은 「대기 중」으로 따로 보인다
	set({ turns: get().turns.map((t) => (t.id === w.turn ? { ...t, status: t.status === "queued" ? "running" : t.status, startedAt: Date.now(), trail: t.trail ?? [] } : t)) });
	const dir = get().dir;
	w.exec().finally(() => {
		const runs = { ...get().runs };
		delete runs[w.key];
		delete runSlides[w.key];
		setRuns(set, runs);
		if (get().dir === dir) {
			persistTalk(dir, get());
			get().refreshVersions();
		}
		w.done();
		pump(get, set);
	});
}

/** 자리가 났다 — 기다리는 턴을 앞에서부터 돌린다 (그 세션이 비어 있고 동시 상한 안이면) */
function pump(get: () => S, set: (p: Partial<S>) => void) {
	const list = [...waiting];
	for (const [i, w] of list.entries()) {
		const runs = get().runs;
		if (Object.keys(runs).length >= MAX_RUNS) break;
		// 앞서 기다리는(아직 못 돈) 다른 세션 요청과 같은 쪽이면 그 뒤에 — 먼저 온 요청이 먼저 고친다
		if (runs[w.key] || clash(w.key, w.slides, list.slice(0, i).filter((x) => waiting.includes(x)))) continue;
		waiting = waiting.filter((x) => x !== w);
		startRun(get, set, w);
	}
}

/** 「담당 쪽만」 팀원의 턴이 고치면 안 되는 파일의 지금 내용 — 덱 목차 · 테마 · 담당 밖 쪽. 없는 파일은 넣지 않는다(새로 만든 파일은 막지 않는다) */
async function fenceOf(dir: string, deck: Deck, scope: string[]): Promise<Map<string, string>> {
	const keep = new Set(scope);
	const files = ["deck.json", "theme.css", ...deck.slides.map((s) => s.file).filter((f) => !keep.has(f))];
	const m = new Map<string, string>();
	for (const f of files) {
		const t = await api.readText(dir, f).catch(() => null);
		if (t != null) m.set(f, t);
	}
	return m;
}

/** 턴이 고친 담당 밖 파일을 턴 앞 내용으로 — 되돌린 파일 이름을 돌려준다. 고쳤다는 도구가 없는 파일은 건드리지 않는다(함께 돈 다른 턴의 것일 수 있다) */
async function unfence(dir: string, fence: Map<string, string>, tools: ToolUse[]): Promise<string[]> {
	const touched = new Set(tools.filter((x) => EDIT_TOOLS.includes(x.name)).map((x) => x.file).filter((x): x is string => !!x));
	const undone: string[] = [];
	for (const [f, before] of fence) {
		if (!touched.has(f)) continue;
		const now = await api.readText(dir, f).catch(() => null);
		if (now === before) continue;
		await api.writeText(dir, f, before).catch(() => {});
		undone.push(f);
	}
	return undone;
}

/** 사본에서 비워 둔 남의 쪽 — 이 내용으로 덮는다. 쪽 틀은 남겨 덱이 깨지지 않는다 */
const HIDDEN_SLIDE = `<section class="slide"><!-- This slide is hidden from the teammate who sent this request. It exists, but do not read, edit or describe it. --></section>\n`;
const HIDDEN_NOTE = "Some slides are hidden from this teammate: their files are blanked and they have no title in the slide list. Do not try to read, recreate, reorder or describe them.\n\n";
type Hidden = { deck: Deck; restore: () => Promise<void> };
/** 담당 쪽만 보는 사람의 턴 — 사본의 남의 쪽을 비우고 덱 목차의 그 쪽 제목을 지운다. restore 는 몇 번 불러도 같다 */
async function hideIn(work: string, deck: Deck, files: string[]): Promise<Hidden> {
	const kept = new Map<string, string>();
	for (const f of [...files, "deck.json"]) {
		const t = await api.readText(work, f).catch(() => null);
		if (t != null) kept.set(f, t);
	}
	for (const f of files) if (kept.has(f)) await api.writeText(work, f, HIDDEN_SLIDE);
	const masked: Deck = { ...deck, slides: deck.slides.map((s) => (files.includes(s.file) ? { ...s, title: "" } : s)) };
	const raw = kept.get("deck.json");
	if (raw) {
		try {
			const j = JSON.parse(raw);
			j.slides = (j.slides ?? []).map((s: { file?: string; title?: string }) => (s.file && files.includes(s.file) ? { ...s, title: "" } : s));
			await api.writeText(work, "deck.json", JSON.stringify(j, null, 1));
		} catch { /* 목차를 못 읽으면 제목은 그대로 — 쪽 내용은 이미 비웠다 */ }
	}
	return { deck: masked, restore: async () => { for (const [f, t] of kept) await api.writeText(work, f, t); } };
}

/** Claude 에게 담당 쪽만 고치라 이른다 */
const scopeNote = (scope: string[]) =>
	`This teammate may change only these slide files: ${scope.join(", ")}. Do not edit deck.json, theme.css or any other slide — such edits are undone after the turn. If the request needs changes elsewhere, say so in the reply instead.\n\n`;

/** 요청 한 턴을 세운다 — 세션 고르기 · 턴 만들기. 바로 돌거나 기다린다. 돌려주는 약속은 그 턴이 끝날 때 풀린다 */
async function sendTurn(get: () => S, set: (p: Partial<S>) => void, text: string, attachments: string[], force: boolean, from?: SendFrom): Promise<{ done: Promise<void> } | undefined> {
	const { dir, deck } = get();
	if (!deck) return;
	const deck0 = deck;
	// 협업 팀원의 요청은 그 사람이 보던 쪽 · 그 사람의 핀으로
	const pins = from ? from.pins : get().pins.filter((p) => isMine(p, me()));
	const current = from ? Math.max(0, deck.slides.findIndex((x) => x.id === from.current)) : get().current;
	if (!text.trim() && !pins.length && !attachments.length) return;
	// 협업을 켰으면 누가 보냈는지 남겨야 한다 — 이름이 없으면 보내지 않는다 (요청칸 위에 이름 칸이 뜬다).
	// 브라우저 팀원의 요청은 서버가 기기마다 정한 이름
	const by = from ? from.by : me();
	if (!from && team() && !by) {
		if (text.trim()) get().refill(text);
		get().notify(tNow("myNameAsk"), "err");
		return;
	}
	// 앱 밖 Claude Code 가 방금 이 덱을 다뤘으면 한 번 묻는다 — 그쪽이 고치던 파일이 이 턴의 판에 섞이고, 같은 쪽을 둘이 고치면 한쪽이 덮인다.
	// 요청칸은 보내며 비워지므로 글을 되돌려 놓는다
	const out = get().outside;
	if (!force && !from && out && sameDir(out.dir, dir) && Date.now() - out.at < OUTSIDE_MS) {
		if (text.trim()) get().refill(text);
		const run = () => {
			if (text.trim()) get().refill("");
			get().send(text, attachments, true);
		};
		get().notify(tNow("outsideBusy").replace("{cmd}", out.cmd), "err", { action: { label: tNow("sendAnyway"), run } });
		return;
	}
	clearUndo(true);
	const s = useSettings.getState().s;
	const order = (id: string) => deck.slides.findIndex((x) => x.id === id) + 1;
	// 다른 사람이 남긴 의견이면 Claude 에게 누구의 의견인지 알린다
	const notes: PinNote[] = pins.map((p, i) => ({ n: i + 1, slide: p.slide, slideNo: order(p.slide), x: p.x, y: p.y, text: p.text, target: p.target, shape: p.shape, by: p.by && p.by !== by ? p.by : undefined }));
	const cur = deck.slides[current];
	const mentions = mentionsIn(text, deck);
	const versionMentions = versionMentionsIn(text, get().versions);
	// 세션 고르기 (routeOf). 보고 있던 대화와 다른 세션으로 가면 알리고, 대화칸도 그 세션으로 옮긴다 — 보낸 요청이 보이게
	// 세션 묶음 — 팀원 요청은 collab.ts 가 정해 온 것, 소유자 것은 소유자 묶음 (세션 공유면 묶음 없이)
	const pool = from ? from.pool : hostPool();
	const route = routeOf(from ? { ...get(), current, talkKey: from.talkKey, pins } : get(), text, pool);
	let { sessions } = get();
	let key = route.key;
	if (!key) {
		const ns = nextSession(sessions, pool, from ? from.by : me());
		sessions = [...sessions, ns];
		key = ns.key;
		set({ sessions });
	}
	// 이 요청이 가리킨 쪽(@쪽 · 핀 · 보던 쪽)을 바로 이 세션에 붙인다 — 턴이 끝나기 전에 같은 쪽 요청이 오면 다른 세션으로 가서
	// 두 세션이 같은 파일을 함께 고치지 않게 (같은 세션이면 차례로 기다린다). 이미 다른 세션에 붙은 쪽은 그대로
	const claim = { ...get().bind };
	for (const id of route.targets) if (!claim[bindKey(pool, id)]) claim[bindKey(pool, id)] = key;
	set({ bind: claim });
	if (!from && get().talkKey && key !== get().talkKey && route.via) get().notify(tNow("routedTo").replace("{no}", String(route.via)).replace("{n}", key.slice(1)), "ok");
	// 같은 세션의 앞 턴이 돌거나 기다리는 중이면, 또는 동시에 도는 수가 찼으면 기다린다 — 같은 세션은 차례로, 다른 세션끼리는 함께
	// 다른 세션이 같은 쪽을 고치는 중이거나 그 쪽 요청이 먼저 기다리고 있어도 기다린다 — 세션 묶음이 사람마다라 같은 쪽을 두 세션이 함께 고칠 수 있다 (한쪽이 덮인다)
	const wait = !!get().runs[key] || waiting.some((w) => w.key === key) || Object.keys(get().runs).length >= MAX_RUNS || clash(key, route.targets, waiting);
	const turn: Turn = { id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now(), request: text.trim(), pins: notes, mentions, versionMentions, attach: attachments.length ? [...attachments] : undefined, reply: "", tools: [], status: wait ? "queued" : "running", by: by || undefined, session: key, runner: from?.runner ? { device: from.runner, name: by } : undefined };
	// 지금 대화 = 마지막에 쓰인 세션. 팀원의 요청이면 호스트가 보는 대화는 그대로 두고 그 팀원의 핀만 걷는다
	set(from ? { turns: [...get().turns, turn], pins: get().pins.filter((p) => !pins.includes(p)) } : { turns: [...get().turns, turn], pins: get().pins.filter((p) => !pins.includes(p)), talkKey: key });
	persistPins(dir, get().pins);
	persistTalk(dir, get());
	from?.onStart?.({ key, via: route.via, turn: turn.id });
	const patch = (fn: (t: Turn) => Turn) => set({ turns: get().turns.map((t) => (t.id === turn.id ? fn(t) : t)) });
	// 앱이 하는 일 — 끝줄의 phase 와 함께 작업 과정(trail.ts)에 한 단계로 남긴다. 빈 label 이면 하던 일을 닫기만 한다
	const stage = (label?: string) => patch((t) => {
		const now = Date.now();
		const trail = (t.trail ?? []).map((x) => (x.k === "phase" && x.end == null ? { ...x, end: now } : x));
		return { ...t, phase: label, trail: label ? [...trail, { k: "phase", at: now, label }] : trail };
	});

	// 실행 — 자리가 나면 돈다. 세션의 Claude id · 덱은 돌 때 읽는다 (앞 턴이 그 세션을 열었거나 쪽을 바꿨을 수 있다)
	const exec = async () => {
		const session = get().sessions.find((x) => x.key === key)!;
		const deck = get().deck ?? deck0;
		// 작업 사본 (2026.11.27 vcs.rs) — 이 턴은 덱이 아니라 이 세션의 사본에서 돈다. 손 편집이 남았으면 먼저 판으로 남겨 사본에 넣는다
		let work = "";
		let hidden: Hidden | null = null;
		try {
			work = await serial(async () => { await flushDirect(dir); return (await api.workPrepare(dir, key)).path; });
			workOf.set(turn.id, work);
			// 「담당 쪽만」 — 담당 밖 파일을 턴 앞에 떠 둔다. 이르는 것만으로는 Claude 가 덱 목차 · 다른 쪽을 고칠 수 있다
			const fence = from?.scope ? await fenceOf(work, deck, from.scope) : null;
			// 담당 쪽만 보는 사람 (2026.11.27) — 보이지 않는 쪽은 사본에서 내용을 비우고 덱 목차의 제목도 지운다. 그대로 두면 Claude 가 읽고 답에 옮긴다.
			// 끝나면 그대로 되돌려 놓는다(hidden.restore) — 빈 내용이 덱에 얹히면 남의 쪽이 지워진다
			hidden = from?.hide?.length ? await hideIn(work, deck, from.hide) : null;
			const seen = hidden?.deck ?? deck;
			// 표시가 있거나 요소를 못 잡은 핀이 있으면 그 쪽 그림 위에 핀 · 표시를 그려 붙인다. 못 만들어도 좌표 글은 가므로 턴은 그대로 돈다.
			// 2026.12.01 : 빈자리에 꽂은 핀도 그림을 붙인다 — 잡은 요소가 없으면 글로는 좌표 한 쌍뿐이라 그 자리에 무엇이 있는지 알 길이 없다
			const marked = new Set(notes.filter(needsPicture).map((n) => n.slide));
			if (marked.size) {
				stage(tNow("marking"));
				attachments = [...attachments, ...(await markedPictures(dir, get().id, deck, notes.filter((n) => marked.has(n.slide))).catch(() => []))];
				stage();
			}
			// 핀이 가리킨 요소를 사본의 쪽 파일에서 찾아 CSS 경로 · HTML 조각을 붙인다 (2026.11.27) — 태그 · 글만 주면 Claude 가 쪽 전체를 보고 짐작했다
			for (const n of notes) {
				const file = deck.slides.find((x) => x.id === n.slide)?.file;
				if (!file) continue;
				n.file = file;
				if (!n.target?.path?.length || n.shape) continue;
				const src = await api.readText(work, file).catch(() => null);
				const at = src ? locate(src, n.target.path, n.target.text) : null;
				if (at) n.target = { ...n.target, ...at };
			}
			// 첨부 · 표시 그림은 덱의 .decko 에 있다 — 판에 들지 않아 사본에 없으므로 옮긴다
			if (attachments.length) await api.workBring(dir, key, attachments);
			// 판 멘션 — 그 판 파일을 .decko/versions/v<n>/ 에 펼치고 지금과 다른 쪽을 적어 넘긴다. 못 펼친 판은 번호만이라도 알린다
			const vlines: string[] = [];
			for (const v of versionMentions) {
				const c = get().versions.find((x) => x.hash === v.hash);
				// 지난 변경은 모든 쪽의 옛 내용이다 — 담당 쪽만 보는 사람에게는 펼치지 않는다
				if (hidden) { vlines.push(`- @#${v.n}: not available to this teammate`); continue; }
				vlines.push(c ? await versionContext(work, get().id, deck, c).catch((e) => `- @#${v.n}: could not be read (${e})`) : `- @#${v.n}: not found`);
			}
			// 협업을 켜면 한 세션을 여러 팀원이 이어 쓰므로 누가 시킨 것인지 알린다 — 「아까 말한 것」이 누구 말인지 가린다
			// 범위를 정하지 않은 요청(@쪽 · 핀 · 담당 쪽 없음)은 「덱 전체」 — 보던 쪽만 고치지 않고 덱 전체를 맡긴다 (prompt.ts WHOLE_NOTE)
			const whole = !fence && !hidden && !mentions.length && !notes.length;
			const prompt = (by ? `Request from teammate: ${by}\n\n` : "") + (fence ? scopeNote(from!.scope!) : "") + (hidden ? HIDDEN_NOTE : "") + turnPrompt(text, notes, cur ? { id: cur.id, no: current + 1 } : null, attachments, mentions, vlines, seen, whole);
			// 새 세션은 앱이 id 를 정한다 — 턴이 멈춰도 그 세션의 기록을 찾아 덱에 남긴다 (claude.rs)
			// 팀원 PC 의 Claude 로 보낸 턴이면 claude 만 그 PC 에서 돈다 — 줄 · 파일은 이 PC 로 와서 이 PC 에서 돈 턴과 똑같이 그려지고 판에 남는다.
			// 모델 · 생각 깊이 · claude 경로는 그 PC 의 설정을 쓴다 (runner.rs)
			// 턴 도구 · 웹 찾기 (2026.12.03 claude.rs): 이 PC 에서 도는 턴만. 팀원 PC 에는 다리가 닿는 앱이 없고, Gemini 는 앱의 MCP 서버를 받는 길을 확인하지 못했다.
			// 시스템 프롬프트도 실제로 붙는 도구에 맞춘다: 없는 도구를 쓰라고 하면 Claude 가 찾다 헛돈다
			const can = { tools: !turn.runner && s.claude.tools && s.claude.engine !== "gemini", web: !turn.runner && s.claude.web };
			const run = (p: string, resume: string | null) => turn.runner
				? api.claudeRunRemote({ turn: turn.id, dir, work, device: turn.runner.device, prompt: p, system: systemPrompt(s, seen), resume, sessionId: resume ? null : uuid() })
				: api.claudeRun({ turn: turn.id, dir, cwd: work, prompt: p, system: systemPrompt(s, seen, can), ...engineRun(s), effort: s.claude.effort, isolated: s.claude.isolated, ...can, resume, sessionId: resume ? null : uuid() });
			let r = await run(prompt, session.claude);
			flushText(get, set);
			// 세션 기록을 claude 쪽에서도 덱에서도 찾지 못했다 (기록 없이 옮겨 온 덱 · 지운 기록 · UUID 가 아닌 옛 id). 그대로 두면 이 세션을 이을 때마다 실패하고
			// 장표의 맥락이 끊긴다 — 이 세션의 지난 요청 · 답을 요약해 앞에 붙여 새 Claude 세션으로 한 번 더 돌린다
			if (session.claude && r.code !== 0 && /No conversation found|requires a valid session ID/i.test(r.stderr) && get().turns.find((t) => t.id === turn.id)?.status !== "stopped") {
				set({ sessions: get().sessions.map((x) => (x.key === key ? { ...x, claude: null } : x)) });
				patch((t) => ({ ...t, error: undefined, reply: "", tools: [], cost: undefined, trail: closeAll(t.trail) }));
				stage(tNow("sessionRecovering"));
				r = await run(recapOf(get().turns, key, turn.id) + prompt, null);
				flushText(get, set);
				stage();
				// 협업이 꺼져 있으면 세션 번호가 화면에 없다 — 번호 없이 알린다
				get().notify(team() ? tNow("sessionRecovered").replace("{n}", key.slice(1)) : tNow("sessionRecoveredOne"), "ok");
			}
			const t0 = get().turns.find((t) => t.id === turn.id)!;
			let status: Turn["status"] = t0.status === "stopped" ? "stopped" : r.code === 0 && !t0.error ? "done" : "failed";
			// 로그인이 안 됐으면 CLI 의 영어 줄 앞에 할 일을 적는다 (2026.11.27)
			if (status === "failed" && !t0.error) {
				const tail = r.stderr.trim().split("\n").slice(-3).join("\n") || `exit ${r.code}`;
				const login = /not logged in|\/login|invalid api key|authenticat|unauthori[sz]ed|oauth token/i.test(r.stderr);
				patch((t) => ({ ...t, error: login ? `${tNow("claudeLogin")}\n${tail}` : tail }));
			}
			// 비워 둔 남의 쪽 · 덱 목차를 되돌린다 — 울타리(unfence)보다 먼저, 그래야 비운 것을 「고친 것」으로 알리지 않는다
			await hidden?.restore();
			// 담당 밖을 고쳤으면 턴 앞 내용으로 되돌리고 알린다
			if (fence) {
				const undone = await unfence(work, fence, get().turns.find((t) => t.id === turn.id)!.tools);
				if (undone.length) patch((t) => ({ ...t, error: [t.error, tNow("scopeUndone").replace("{files}", undone.join(", "))].filter(Boolean).join("\n") }));
			}
			// 그림 자리 채우기 — 사본에서. 덱에는 얹을 때 함께 들어간다
			const fresh = await readDeck(work).catch(() => deck);
			if (status !== "stopped" && s.image.provider !== "svg") {
				const errs = await fillGenerated(work, fresh, s, (p) => stage(`${tNow("generating")} · ${p}`));
				stage();
				if (errs.length) patch((t) => ({ ...t, error: [t.error, ...errs].filter(Boolean).join("\n") }));
			}
			// 붙인 사진을 쪽에 썼으면 assets/ 로 들이고 경로를 바꾼다 — Claude 는 이진 파일을 복사하지 못한다 (adopt.ts)
			await adoptAttached(work, fresh).catch((e) => patch((t) => ({ ...t, error: [t.error, String(e)].filter(Boolean).join("\n") })));
			// 이 턴이 처음 고친 쪽은 이 세션으로 확정한다 — 이미 다른 세션에 확정된 쪽은 그대로 둔다
			const wrote = new Set(get().turns.find((t) => t.id === turn.id)!.tools.filter((x) => x.name === "Write" || x.name === "Edit" || x.name === "MultiEdit").map((x) => x.file));
			const bind = { ...get().bind };
			for (const sl of fresh.slides) if (wrote.has(sl.file) && !bind[bindKey(pool, sl.id)]) bind[bindKey(pool, sl.id)] = key;
			set({ bind });
			const summary = (text.trim() || notes.map((n) => n.text).join(" · ") || "핀").replace(/\s+/g, " ").slice(0, 72);
			// 덱 위에 얹는다 — 손 편집과 같은 줄에 서서(serial), 남은 손 편집을 먼저 판으로 남긴 뒤 3방향으로. 그 사이 남이 같은 곳을 고쳤으면
			// 덱은 그대로 두고 이 턴의 변경을 통째로 보류로 남긴다 (반쯤 들어가지 않는다).
			// name 은 보류 갈래 이름이다. 고친 뒤 점검의 두 번째 얹기는 이름을 달리한다 (같은 이름이면 첫 보류를 덮는다)
			const land = async (name: string, subject: string): Promise<Landed> => {
				if (!stopped()) stage(tNow("trailLanding"));
				const landAt = Date.now();
				const landed: Landed = await serial(async () => { await flushDirect(dir); return api.workFinish(dir, key, name, subject, by); });
				if (get().dir === dir) { const d = await readDeck(dir).catch(() => null); if (d && !sameDeck(get().deck, d)) set({ deck: d }); }
				// 얹은 파일을 폴더 감시가 알리지 않았으면 직접 다시 읽힌다 — 감시가 끊겨도 Claude 가 고친 것이 화면에 들어온다.
				// 2026.12.02 : 감시가 내려간 채 턴이 끝나 「2번 슬라이드를 채웠다」는 답만 오고 무대 · 쪽 목록은 빈 개체 틀 그대로였다 (lib.rs watchers)
				if (landed.kind === "applied" && landed.files.length) {
					setTimeout(() => {
						const missed = landed.files.filter((p) => (fsSeen.get(p) ?? 0) < landAt);
						if (missed.length && get().dir === dir) void filesChanged(get, set, missed);
					}, 1500);
				}
				if (landed.kind === "held") {
					const files = landed.hold.conflicts;
					patch((t) => ({ ...t, held: { name: landed.hold.name, files } }));
					get().refreshHolds();
					if (get().dir === dir) get().notify(tNow("heldToast").replace("{files}", files.join(", ")), "err", { sticky: true });
				}
				return landed;
			};
			const stopped = () => get().turns.find((t) => t.id === turn.id)?.status === "stopped" || status === "stopped";
			/** 고친 쪽을 재고, 새 문제가 있으면 한 번 더 돌려 얹는다. 얹었으면 그 판을 돌려준다 */
			const selfFix = async (files: string[], first: Commit, subject: string): Promise<Commit | null> => {
				stage(tNow("selfChecking"));
				const now = await readDeck(dir);
				const tpl = deckTemplate(s, now);
				// 고치기 전 판: 얹기는 cherry-pick 이라 바로 앞 판(첫 갈래 번호 n-1)이 이 턴이 고치기 직전의 덱이다
				const before = (await api.log(dir).catch(() => [])).find((v) => v.n === first.n - 1)?.hash ?? null;
				const { selfCheck, selfCheckPrompt } = await import("./audit");
				const found = await selfCheck(get().id, now, tpl, pageMargins(now, tpl), files, before, new Set(deck.slides.map((x) => x.file)));
				stage();
				if (!found.length || stopped()) return null;
				stage(tNow("selfFixing").replace("{n}", String(found.reduce((n, x) => n + x.findings.length, 0))));
				// 두 번째 실행의 답은 첫 답 뒤에 이어 붙고, 비용은 둘을 더한다 (result 사건이 cost 를 그 실행 값으로 덮는다)
				const cost0 = get().turns.find((t) => t.id === turn.id)?.cost ?? 0;
				patch((t) => ({ ...t, cost: undefined, reply: t.reply.trim() ? t.reply.trim() + "\n\n" : t.reply }));
				await serial(async () => { await flushDirect(dir); await api.workPrepare(dir, key); });
				const r2 = await run(selfCheckPrompt(found), get().sessions.find((x) => x.key === key)?.claude ?? null);
				flushText(get, set);
				patch((t) => ({ ...t, cost: cost0 + (t.cost ?? 0) || undefined }));
				stage();
				// 두 번째 실행이 실패했어도 첫 실행은 이미 얹혔다. 턴은 그대로 「끝남」, 사본에 남은 것은 다음 턴이 보류로 옮긴다
				if (r2.code !== 0 || stopped()) return null;
				const l2 = await land(turn.id + "c", tNow("selfFixSubject").replace("{s}", subject));
				return l2.kind === "applied" ? l2.commit : null;
			};
			const landed = await land(turn.id, summary);
			let c = landed.kind === "applied" ? landed.commit : null;
			// 고친 뒤 점검 (2026.12.03 audit.ts selfCheck): Claude 는 그려진 쪽을 보지 못한다. 얹힌 쪽을 앱이 재어 고치기 전에 없던 문제가 생겼으면
			// 같은 세션에 한 번 더 고치게 한다. 한 번만: 다시 걸려도 사람이 점검에서 본다.
			// 담당 쪽만 고치는 팀원의 턴은 건너뛴다. 울타리 · 비운 쪽을 두 번째 실행에도 다시 세워야 해서, 그 길은 첫 실행만 탄다
			if (landed.kind === "applied" && c && status === "done" && s.claude.selfCheck && !fence && !hidden && get().dir === dir) {
				const fixed = await selfFix(landed.files, c, summary).catch(() => null);
				if (fixed) c = fixed;
			}
			patch((t) => ({ ...t, status, phase: undefined, trail: closeAll(t.trail), endedAt: Date.now(), version: c ? { n: c.n, short: c.short, hash: c.hash } : undefined }));
			// 슬라이드 위 표시를 걷고, 덱에 얹혔으면 바뀐 자리를 잠깐 빛낸다 (live.ts)
			liveFinish(turn.id, landed.kind === "applied" && status !== "stopped");
		} catch (e) {
			patch((t) => ({ ...t, status: "failed", error: String(e), phase: undefined, trail: closeAll(t.trail), endedAt: Date.now() }));
		} finally {
			// 도중에 멈췄어도 비워 둔 쪽은 되돌려 둔다 — 다음 턴이 사본을 맞출 때 남은 것을 보류로 옮기므로, 빈 쪽이 보류에 실려 남지 않게
			await hidden?.restore().catch(() => {});
			workOf.delete(turn.id);
			// 실패 · 멈춤 — 걷기만 한다 (얹힌 턴은 위에서 이미 걷었다)
			liveFinish(turn.id, false);
		}
	};

	// 약속을 바로 돌려주면 async 함수가 그것을 풀어 끝날 때까지 기다린다 — 감싸서 돌려준다 (턴 세우기 줄이 턴이 끝날 때까지 막혔다)
	return {
		done: new Promise<void>((done) => {
			const w: Waiting = { turn: turn.id, key, slides: route.targets, exec, done };
			if (wait) waiting.push(w);
			else startRun(get, set, w);
		}),
	};
}

/** 보류 하나를 다룬다 — 손 편집과 같은 줄에서(덱 파일을 쓴다). 끝나면 그 턴의 보류 표시를 걷고 목록 · 판을 새로 읽는다 */
/** 명부를 다시 읽어 담당을 맞추고, 공유 중이면 붙어 있는 사람의 권한 · 이름도 맞춘다 (collab.rs collab_roster_changed) */
async function refreshRoster(get: () => S, set: (p: Partial<S>) => void) {
	const { dir } = get();
	if (!dir || remote) return;
	const people = await rosterOf(dir);
	if (get().dir !== dir) return;
	const changed = JSON.stringify(people) !== JSON.stringify(rosterPeople);
	rosterPeople = people;
	if (changed) {
		set({ assign: mergeAssign(fileAssign, rosterPeople) });
		await api.collabRosterChanged().catch(() => {});
	}
}

async function holdAction(get: () => S, set: (p: Partial<S>) => void, name: string, f: (dir: string) => Promise<boolean>) {
	const { dir } = get();
	if (!dir) return;
	try {
		const done = await serial(async () => { await flushDirect(dir); return f(dir); });
		if (done) {
			set({ turns: get().turns.map((t) => (t.held?.name === name ? { ...t, held: undefined } : t)) });
			persistTalk(dir, get());
		}
		if (get().dir === dir) set({ deck: await readDeck(dir).catch(() => get().deck) });
	} catch (e) {
		get().notify(String(e), "err");
	}
	await get().refreshHolds();
	await get().refreshVersions();
}

/** 가지 · 사본 일 하나 — 남은 손 편집을 먼저 판으로 남기고(손 편집과 같은 줄에서), 본 덱 폴더로 한다. 끝나면 가지 · 변경 목록을 새로 읽는다.
 *  덱을 바꿔 여는 일(가지 열기 · 줄기로)은 도는 턴이 있으면 하지 않는다 — 닫으면 도는 턴이 멈춘다. same 이면 이 덱에 머문다 */
async function lineAction(get: () => S, f: (main: string) => Promise<void>, same = false) {
	const { dir, line } = get();
	if (!dir) return;
	if (!same && (get().running || waiting.length)) return get().notify(tNow("sianBusy"), "err");
	try {
		await serial(() => flushDirect(dir));
		await f(line?.main ?? dir);
	} catch (e) {
		get().notify(String(e), "err", { sticky: true });
	}
	await get().refreshSians();
	await get().refreshVersions();
}

export const useDeck = create<S>()((set, get) => ({
	dir: "",
	id: "",
	deck: null,
	rev: {},
	frameRev: {},
	cssRev: 0,
	current: 0,
	mode: "edit",
	flow: (() => { try { return localStorage.getItem("decko.flow") === "1"; } catch { return false; } })(),
	tool: "select",
	insertReq: null,
	pins: [],
	tplReview: null,
	polls: {},
	vote: (poll, opt, voter) => {
		const { dir } = get();
		if (!dir || !POLL_ID.test(poll) || !voter || (opt != null && !(Number.isInteger(opt) && opt >= 0 && opt < 20))) return;
		const by = { ...(pollVoters[poll] ?? {}) };
		if (opt == null) delete by[voter]; else by[voter] = opt;
		pollVoters = { ...pollVoters, [poll]: by };
		set({ polls: pollCounts(pollVoters) });
		void persistPolls(dir);
	},
	pollReset: (poll) => {
		const { dir } = get();
		if (!dir || !(poll in pollVoters)) return;
		const { [poll]: _, ...rest } = pollVoters;
		pollVoters = rest;
		set({ polls: pollCounts(pollVoters) });
		void persistPolls(dir);
	},
	assign: {},
	turns: [],
	sessions: [],
	bind: {},
	talkKey: null,
	running: null,
	runs: {},
	versions: [],
	releases: [],
	holds: [],
	line: null,
	sians: [],
	preview: null,
	hist: { u: 0, r: 0 },
	histBy: {},
	editing: {},
	busy: null,
	jobs: [],
	toast: null,
	frames: new Set(),
	vdiff: null,
	outside: null,

	openProject: async (dir) => {
		// 다른 창이 연 덱이면 그 창을 앞으로 가져오고 여기서는 열지 않는다 — 두 창이 한 덱을 고치면 서로의 저장 · Claude 결과를 덮는다 (windows.ts).
		// 닫기보다 먼저 묻는다 — 지금 연 덱을 닫은 뒤에 막히면 이 창은 빈 채로 남는다
		if (!remote && (await api.windowHolder(dir).catch(() => null))) throw new HeldElsewhere();
		await get().closeProject();
		if (!remote) await api.upgrade(dir).catch(() => {});
		const deck = await readDeck(dir);
		const id = await api.open(dir);
		if (!remote) api.windowClaim(dir).catch(() => {});
		// 쪽 목록 · 대화 · 판 기록은 서로 안 기다리므로 함께 읽는다. git 저장소가 생긴 뒤에 가지인지를 본다
		const [pins, assignFile, roster, voters, talk, releases, line] = await Promise.all([
			readJson<Pin[]>(dir, ".decko/pins.json", []),
			readJson<Assign>(dir, ".decko/assign.json", {}),
			rosterOf(dir),
			readJson<Voters>(dir, POLLS_FILE, {}),
			readJson<TalkFile>(dir, ".decko/talk.json", { turns: [] }),
			readJson<Release[]>(dir, "releases/releases.json", []),
			api.vcsInit(dir).then(() => api.where(dir).catch(() => null)),
		]);
		fileAssign = assignFile;
		rosterPeople = roster;
		const assign = mergeAssign(fileAssign, rosterPeople);
		pollVoters = voters;
		const polls = pollCounts(pollVoters);
		// 2026.11.25 전 talk.json 은 세션 하나(sessionId)뿐이었다 — 그 세션을 세션 1 로 옮기고 지난 턴을 그 세션에 단다.
		// 쪽 확정(bind)은 비워 둔다 — 그 쪽들은 다음에 고칠 때 지금 대화(= 세션 1)로 가서 확정된다
		const sessions: Session[] = talk.sessions ?? (talk.sessionId ? [{ key: "s1", claude: talk.sessionId, at: 0 }] : []);
		const turns = talk.sessions ? talk.turns : talk.turns.map((t) => ({ ...t, session: t.session ?? sessions[0]?.key }));
		const talkKey = talk.talkKey ?? sessions.at(-1)?.key ?? null;
		clearUndo();
		findCache.clear();
		set({ dir, id, deck, rev: {}, frameRev: {}, cssRev: Date.now(), current: 0, mode: "edit", tool: "select", pins, polls, assign, turns, sessions, bind: talk.bind ?? {}, talkKey, versions: [], releases, holds: [], line, sians: [], preview: null, vdiff: null });
		// 쪽 그림 굽기는 무대가 그린 뒤로 미룬다. 열자마자 목록 창과 무대 창이 같이 뜨면 첫 쪽이 늦게 나온다.
		// 1.2초는 상한이다. 무대가 먼저 그려지면 releaseBakes 가 남은 대기를 푼다 (2026.12.04)
		pauseBakes(1200);
		// 템플릿 편집용 덱(tplEdit)도 올리지 않는다 — 앱 데이터 폴더에 두고 설정 › 템플릿에서만 연다 (2026.12.03)
		if (!line?.sian && !deck.tplEdit) useSettings.getState().remember(dir);
		// 처음 여는 프로젝트(가져오기 직후)면 첫 판을 남긴다. 보류 · 가지는 첫 그림 뒤에 읽는다
		const log = await api.log(dir, 1);
		if (get().dir === dir && !log.length) await api.commit(dir, deck.source?.kind === "pptx" ? "PPTX 가져옴" : "새로 만듦", me());
		// 판 목록은 바로 읽는다. 제목 줄의 판 번호가 1.5초 넘게 비었다가 들어서며 가운데 제목을 옆으로 밀었다 (2026.12.03).
		// git 하나를 띄우는 일이라 첫 그림(무대 · 쪽 그림)과 다투지 않는다
		if (get().dir === dir) void get().refreshVersions();
		whenIdle(() => {
			if (get().dir !== dir) return;
			get().refreshHolds();
			get().refreshSians();
		});
		// 템플릿이 그 뒤 바뀌었으면 알린다 (tplUpdate.ts · 2026.12.03)
		void checkTemplate(get, set);
		tplWatch ??= useSettings.subscribe((a, b) => {
			if (a.s.templates === b.s.templates) return;
			// 템플릿을 고치는 동안 칸마다 묻지 않게 잠깐 모은다
			clearTimeout(tplTimer);
			tplTimer = window.setTimeout(() => void checkTemplate(get, set), 1500);
		});
		listening ??= Promise.all([
			listen<{ id: string; paths: string[] }>("deck-fs", (e) => {
				if (e.payload.id !== get().id) return;
				const now = Date.now();
				for (const p of e.payload.paths) fsSeen.set(p, now);
				return filesChanged(get, set, e.payload.paths);
			}),
			listen<{ turn: string; line: string }>("claude", (e) => {
				const { turn, line } = e.payload;
				let m: any;
				try { m = JSON.parse(line); } catch { return; }
				// 지금 이 프로젝트에서 돌고 있는 턴의 사건만 받는다 — 다른 턴의 세션 id 가 섞이면 다음 턴이 엉뚱한 대화를 잇는다
				if (!Object.values(get().runs).includes(turn)) return;
				// 생각 조각 · 생각 토큰 수도 글자처럼 모은다 — 조각마다 오므로 하나씩 넣으면 대화가 조각 수만큼 다시 그려진다
				const delta = (m.type === "stream_event" && m.event?.type === "content_block_delta" && (m.event.delta?.type === "text_delta" || m.event.delta?.type === "thinking_delta" || m.event.delta?.type === "input_json_delta")) || (m.type === "system" && m.subtype === "thinking_tokens");
				// 글자가 아닌 사건(새 말 덩이 · 도구 · 끝) 앞에서는 모아 둔 글자를 먼저 넣는다 — 순서가 바뀌지 않게
				if (!delta) flushText(get, set);
				const patch = (fn: (t: Turn) => Turn) => set({ turns: get().turns.map((t) => (t.id === turn ? fn(t) : t)) });
				// Claude Code 의 세션 id 는 이 턴이 이어 쓴 세션에 적는다 — 다음에 그 세션을 이을 때 쓴다
				const keep = (sid: string) => {
					const key = get().turns.find((t) => t.id === turn)?.session;
					if (key) set({ sessions: get().sessions.map((x) => (x.key === key ? { ...x, claude: sid } : x)) });
				};
				// 작업 과정 (trail.ts) — 마지막 단계를 고치거나 새 단계를 잇는다
				const step = (fn: (trail: Step[]) => Step[]) => patch((t) => ({ ...t, trail: fn(t.trail ?? []) }));
				// 경로는 그 턴의 작업 사본 기준 — 사본 밖(덱 폴더 경로가 남은 옛 기록)이면 덱 기준으로도 본다
				const rel = (p?: string) => { const w = workOf.get(turn); return relOf(w && p && within(w, p) ? w : get().dir, p); };
				const now = Date.now();
				const ev = m.type === "stream_event" ? m.event : null;
				if (m.type === "system" && m.subtype === "init" && m.session_id) keep(m.session_id);
				else if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta") {
					queueText(get, set, turn, ev.delta.text);
				} else if (ev?.type === "content_block_delta" && ev.delta?.type === "thinking_delta") {
					// 생각 글은 모델 · 설정에 따라 빈 조각만 온다 — 그때는 아래 토큰 수만 보인다
					if (ev.delta.thinking) queueText(get, set, turn, ev.delta.thinking, true);
				} else if (m.type === "system" && m.subtype === "thinking_tokens") {
					if (typeof m.estimated_tokens === "number") queueTokens(get, set, turn, m.estimated_tokens);
				} else if (ev?.type === "content_block_start") {
					const b = ev.content_block;
					// 도구는 입력이 다 오기 전에 이름부터 세운다 — 「고치는 중」이 입력(새 HTML)을 다 받을 때까지 기다리지 않게
					if (b?.type === "thinking") step((tr) => [...tr, { k: "think", at: now, text: "" }]);
					else if (b?.type === "tool_use") {
						step((tr) => [...tr, { k: "tool", at: now, id: b.id, name: b.name }]);
						// 슬라이드 위 표시 (live.ts) — 고칠 글이 흘러오는 동안 그 자리를 짚으려고 이름부터 세운다
						liveStart(turn, ev.index, b.id, b.name);
					}
					else if (b?.type === "text") step((tr) => [...tr, { k: "say", at: now }]);
				} else if (ev?.type === "content_block_stop") {
					// 생각 · 답 덩이는 여기서 끝난다. 도구는 결과(tool_result)가 와야 끝난다
					step((tr) => { const s = tr.at(-1); return s && s.end == null && (s.k === "think" || s.k === "say") ? [...tr.slice(0, -1), { ...s, end: now }] : tr; });
				} else if (ev?.type === "content_block_delta" && ev.delta?.type === "input_json_delta") {
					liveDelta(turn, ev.index, ev.delta.partial_json || "", rel);
				} else if (ev?.type === "message_start") {
					liveMessage(turn);
					// 도구를 쓴 뒤 새 말 덩이 — 앞 덩이와 띄운다
					patch((t) => ({ ...t, reply: t.reply && !t.reply.endsWith("\n\n") ? t.reply + "\n\n" : t.reply }));
				} else if (m.type === "assistant") {
					const uses = (m.message?.content || []).filter((c: any) => c.type === "tool_use");
					for (const u of uses) liveInput(u.id, u.name, u.input, rel);
					if (uses.length) patch((t) => {
						const info = new Map<string, ReturnType<typeof toolInfo>>(uses.map((u: any) => [u.id, toolInfo(u.name, u.input, rel)]));
						// 시작 사건을 못 받은 도구(팀원 PC 에서 돈 옛 판 · 끊겼다 이어짐)는 여기서 세운다
						const known = new Set((t.trail ?? []).flatMap((s) => (s.k === "tool" ? [s.id] : [])));
						const trail = [...(t.trail ?? []).map((s) => (s.k === "tool" && info.has(s.id) ? { ...s, ...info.get(s.id) } : s)),
							...uses.filter((u: any) => !known.has(u.id)).map((u: any): Step => ({ k: "tool", at: now, id: u.id, name: u.name, ...info.get(u.id) }))];
						return { ...t, trail, tools: [...t.tools, ...uses.map((u: any) => ({ name: u.name, file: rel(u.input?.file_path || u.input?.path || u.input?.pattern) }))] };
					});
				} else if (m.type === "user" && Array.isArray(m.message?.content)) {
					// 도구 결과 — 그 도구 단계를 닫는다. 실패면 표시해 둔다 (Claude 가 보통 다시 해 본다)
					const res = new Map<string, boolean>(m.message.content.filter((c: any) => c.type === "tool_result").map((c: any) => [c.tool_use_id, !!c.is_error]));
					for (const [id, err] of res) liveEnd(id, err);
					if (res.size) step((tr) => tr.map((s) => (s.k === "tool" && s.end == null && res.has(s.id) ? { ...s, end: now, err: res.get(s.id) || undefined } : s)));
				} else if (m.type === "result") {
					if (m.session_id) keep(m.session_id);
					patch((t) => ({ ...t, cost: m.total_cost_usd, reply: (t.reply.trim() || m.result || "").trim(), error: m.is_error ? m.result || "error" : t.error, trail: closeAll(t.trail) }));
				}
			}),
		]);
		await listening;
		// 글꼴 잇기 — 화면을 막지 않고 뒤에서 한다 (깔린 글꼴을 처음 읽을 때 몇 초 걸린다).
		// 폴더 감시 사건을 받기 시작한 뒤에 돌린다. 2026.11.20 : 전에는 받기 전에 돌려, 글꼴 목록을 이미 읽어 둔 두 번째 가져오기에서
		// theme.css 를 먼저 고쳐 버렸다 — 그 사건을 놓친 쪽들이 대체 글꼴로 남아 「목차」가 두 줄로 꺾였다.
		// 고쳤으면 쪽을 다시 띄운다 — 새 @font-face 를 CSS 다시 읽기만으로는 이미 그린 글자에 늦게 입히는 일이 있어 확실히 한다
		linkFonts(dir, deck).then(({ missing, changed }) => {
			if (get().dir !== dir) return;
			const finish = () => {
				if (get().dir !== dir) return;
				// 글꼴을 이었으면 쪽을 다시 띄운다. 열리는 중에 하면 첫 쪽이 두 번 읽혀 늦게 나온다
				if (changed) redrawSlides(get, set);
				if (!missing.length || fontAsked.has(dir)) return;
				fontAsked.add(dir);
				const list = missing.slice(0, 4).join(" · ") + (missing.length > 4 ? ` 외 ${missing.length - 4}개` : "");
				get().notify(`이 PC 에 없는 글꼴 ${missing.length}개: ${list}. Claude 에게 글꼴 설정을 요청할까요?`, "ok", { action: { label: "요청", run: () => get().fixFonts(missing) } });
			};
			if (changed) whenIdle(finish, 2000);
			else finish();
		}, () => {});
	},

	closeProject: async () => {
		// 턴이 도는 중에 닫으면 끝난 턴이 다음에 연 프로젝트의 덱 · 대화를 덮어쓴다 — 먼저 멈추고 끝나기를 기다린다
		if (get().running || waiting.length) {
			for (const w of [...waiting]) get().stop(w.turn);
			for (const id of Object.values(get().runs)) get().stop(id);
			while (get().running) await new Promise((r) => setTimeout(r, 200));
		}
		clearTimeout(directTimer);
		const { id, dir } = get();
		dropSlideTexts(dir);
		if (id) await api.close(id).catch(() => {});
		if (id && !remote) await api.windowClaim(null).catch(() => {});
		pollVoters = {};
		set({ dir: "", id: "", deck: null, turns: [], sessions: [], bind: {}, talkKey: null, pins: [], polls: {}, tplReview: null, assign: {}, versions: [], holds: [], line: null, sians: [], preview: null, running: null, runs: {}, vdiff: null });
		// 닫은 덱의 슬라이드 창은 더 말을 받지 않는다 — 남은 것을 비운다
		get().frames.clear();
	},

	setCurrent: (i) => set({ current: Math.max(0, Math.min(i, (get().deck?.slides.length || 1) - 1)) }),

	setTool: (tool) => {
		const mode: Mode = tool === "select" ? "edit" : "pin";
		// 2026.11.20 : 이어 보기에서도 긋는다 — 여러 쪽을 훑으며 의견을 다는 일이 잦고, 이어 보기의 쪽은 무대 너비만큼 커서 자리가 거칠지 않다.
		//              (전에는 긋는 도구를 고르면 한 쪽 보기로 돌아갔다)
		// 스케치는 한 쪽 보기에서만 그린다 — 판이 쪽 하나를 덮어 쓰므로 이어 보기면 접는다
		if (tool === "sketch" && get().flow) get().setFlow(false);
		set({ tool, mode });
		for (const w of get().frames) tell(w, { t: "mode", mode });
	},
	setFlow: (flow) => {
		set({ flow });
		try { localStorage.setItem("decko.flow", flow ? "1" : "0"); } catch {}
	},
	mentionSlide: (no) => set({ insertReq: { text: [no].flat().map((n) => `@${n}`).join(" "), k: Date.now() } }),
	refill: (text) => set({ insertReq: { text, whole: true, k: Date.now() } }),

	// 쪽을 빼도 HTML 파일은 남긴다 — 지난 판 미리 보기 · 되돌리기가 그 파일을 읽는다
	addSlide: (at, layout) => deckStep(get, async () => {
		const { dir, deck } = get();
		if (!deck) return;
		// 덱 레이아웃 목록에 있는 틀만 — 지운 틀을 앞 쪽이 쓰고 있으면 「제목 및 내용」, 그것도 지웠으면 제목 슬라이드가 아닌 첫 틀
		const list = layoutList(deck), has = (x?: string): x is string => !!x && list.some((l) => l.id === x);
		const before = deck.slides[at - 1]?.layout;
		const lay = layout ?? (has(before) && before !== "title" ? before : has("titleContent") ? "titleContent" : (list.find((l) => l.id !== "title") ?? list[0]).id);
		const id = newId();
		const settings = useSettings.getState().s;
		// 덱 파일인 틀의 그림(개체 틀이 아닌 요소)은 복사하지 않는다 — 쪽 뒤에 층으로 깔린다 (layer.ts)
		// 원본 그대로 들인 틀(whole)은 통째로 — 원본 쪽 모양 그대로 새 쪽이 된다 (2026.12.03)
		const entry = layoutList(deck).find((l) => l.id === lay);
		const raw = (await layoutSection(dir, deck, lay)) ?? layoutHtml("titleContent", phPrompt, templateOf(settings, deck.template).layouts);
		const section = entry?.file && !entry.whole ? placeholdersOnly(raw) : raw;
		// 바로 앞 쪽이 다른 크기면 그 크기로 (2026.12.04): 카드뉴스 쪽들 사이에 끼운 새 쪽이 덱 크기로 튀어나오지 않게. 틀의 개체 틀은 쪽 % 라 어느 크기에나 맞는다
		const own = deck.slides[at - 1]?.size ?? (at === 0 ? deck.slides[0]?.size : undefined);
		await api.writeText(dir, `slides/${id}.html`, slideHtml(own ? sectionSizeHtml(section, own) : section, settings.lang));
		const s = [...deck.slides];
		s.splice(at, 0, { id, file: `slides/${id}.html`, layout: lay, ...(own ? { size: { ...own } } : {}) });
		await get().saveDeck({ ...deck, slides: s });
		feature("add");
		get().setCurrent(at);
	}),
	addZoomSummary: (starts) => deckStep(get, async () => {
		const { dir, deck } = get();
		if (!deck || !starts.length) return;
		const at = Math.min(...starts.map((s) => deck.slides.findIndex((x) => x.id === s)).filter((i) => i >= 0));
		if (!Number.isFinite(at)) return;
		const settings = useSettings.getState().s;
		const name = tNow("zoomSummaryTitle");
		// 제목만 틀에 제목을 채우고, 제목 아래에 구역 확대/축소를 늘어놓는다
		const doc = new DOMParser().parseFromString(layoutHtml("titleOnly", phPrompt, templateOf(settings, deck.template).layouts), "text/html");
		const sec = doc.querySelector("section.slide");
		if (!sec) return;
		const title = sec.querySelector('[data-ph="title"]');
		if (title) title.textContent = name;
		const rects = zoomGrid(starts.length, deck.size.w, deck.size.h, 170);
		sec.insertAdjacentHTML("beforeend", starts.map((s, k) => zoomHtml("section", s, deck.slides.find((x) => x.id === s)?.title || `${k + 1}`, rects[k])).join(""));
		const id = newId();
		await api.writeText(dir, `slides/${id}.html`, slideHtml(sec.outerHTML, settings.lang));
		const slides = [...deck.slides];
		slides.splice(at, 0, { id, file: `slides/${id}.html`, layout: "titleOnly", title: name });
		// 요약 쪽은 제 구역(「요약」)에 둔다 — 첫 구역은 늘 첫 쪽에서 시작하므로(sections.ts normalize) 그냥 두면 고른 구역의 시작을 빼앗는다
		const sections = [...summarySections({ ...deck, slides }, starts).filter((x) => x.start !== id), { name, start: id }];
		await get().saveDeck({ ...deck, slides, sections: normalize(slides, sections) });
		get().setCurrent(at);
	}),
	setLayout: async (i, layout) => {
		const { dir, deck } = get();
		const ref = deck?.slides[i];
		if (!deck || !ref?.file || ref.layout === layout) return;
		const src = await api.readText(dir, ref.file).catch(() => "");
		const target = await layoutSection(dir, deck, layout);
		// 원본 그대로 들인 틀(whole)로 바꾸면 쪽을 그 원본 쪽으로 통째로 바꾼다 (사용자 · 2026.12.03) — 개체 틀만 옮기면 원본 모양이 되지 않았다
		const whole = layoutList(deck).find((l) => l.id === layout)?.whole;
		const out = src && target ? (whole ? slideHtml(target, useSettings.getState().s.lang) : relayout(src, layout, phPrompt, target)) : null;
		// 쪽 HTML 과 deck.json 을 한 걸음으로 — 되돌리면 둘 다 돌아간다
		await deckStep(get, async () => {
			if (out) await api.writeText(dir, ref.file, out);
			const d = get().deck!;
			await get().saveDeck({ ...d, slides: d.slides.map((s) => (s.id === ref.id ? { ...s, layout } : s)) });
		}, [ref.file]);
		// 틀로 만든 쪽이 아니면(Claude 가 자유롭게 짠 쪽) 배치를 Claude 에게 — 내용을 잃지 않게 옮기는 일은 글을 읽어야 한다
		if (!out) void get().send(`@${i + 1} ${tNow("layoutAsk").replace("{name}", layoutLabel(layoutList(deck).find((l) => l.id === layout) ?? { id: layout }, (x) => tNow(`lay_${x}` as Key)))}`);
	},
	resetLayout: async (i) => {
		const { dir, deck } = get();
		const ref = deck?.slides[i];
		if (!deck || !ref?.file) return false;
		const src = await api.readText(dir, ref.file).catch(() => "");
		const lay = /data-layout="([\w]+)"/.exec(src)?.[1] ?? ref.layout;
		const target = lay ? await layoutSection(dir, deck, lay) : null;
		const out = src && lay && target ? relayout(src, lay, phPrompt, target) : null;
		if (!out) return false;
		await get().writeFiles([{ file: ref.file, text: out }]);
		return true;
	},
	editLayouts: async (layouts, files, patch) => {
		const deck = get().deck;
		if (!deck) return;
		const next = { ...deck, layouts, ...(patch ?? {}) };
		const { updated: _, ...plain } = next as Deck & { updated?: unknown };
		await get().writeFiles([...files, { file: "deck.json", text: JSON.stringify(plain, null, 2) + "\n" }]);
		set({ deck: next });
	},
	setSlideSize: async (size, mode) => {
		const { dir, deck } = get();
		if (!deck || (deck.size.w === size.w && deck.size.h === size.h)) return;
		const { k, dx, dy } = fitPlan(deck.size, size, mode);
		const files: { file: string; text: string }[] = [];
		const theme = deck.theme || "theme.css";
		const css = await api.readText(dir, theme).catch(() => null);
		if (css != null) files.push({ file: theme, text: resizeThemeCss(css, size, k) });
		// 쪽마다 크기를 정해 둔 쪽은 그대로 둔다 (2026.12.04). 그 쪽은 인라인 크기라 덱 크기를 바꿔도 모양이 같다
		for (const sl of deck.slides) {
			if (!sl.file || sl.size) continue;
			const src = await api.readText(dir, sl.file).catch(() => null);
			if (src != null) files.push({ file: sl.file, text: fitSlideHtml(src, k, dx, dy) });
		}
		// theme.css 를 k 배 했으니 템플릿 배율도 k 배 (prompt.ts deckTemplate). 새 크기의 짧은 변 비율과 같으면 적지 않는다
		const tpl = templateOf(useSettings.getState().s, deck.template);
		const tplK = Math.round((deck.tplK ?? fitK(tpl, deck.size)) * k * 10000) / 10000;
		const { tplK: _k, ...rest } = deck;
		const next: Deck = { ...rest, size: { w: size.w, h: size.h }, ...(Math.abs(tplK - fitK(tpl, size)) < 0.01 ? {} : { tplK }) };
		const { updated: _, ...plain } = next as Deck & { updated?: unknown };
		files.push({ file: "deck.json", text: JSON.stringify(plain, null, 2) + "\n" });
		await get().writeFiles(files);
		set({ deck: next, cssRev: get().cssRev + 1 });
		for (const w of get().frames) w.postMessage({ __deck: 1, t: "css" }, "*");
	},
	// 쪽마다 다른 크기 (2026.12.04 사용자 「각 슬라이드마다 다른 해상도도 지원」). 덱 크기와 같아지면 쪽의 크기 표시를 걷는다
	resizeSlides: async (ids, size, mode) => {
		const { dir, deck } = get();
		if (!deck) return;
		const to = size ?? deck.size;
		const own = to.w === deck.size.w && to.h === deck.size.h ? null : { w: to.w, h: to.h };
		const files: { file: string; text: string }[] = [];
		const slides = [];
		for (const sl of deck.slides) {
			const from = slideSize(deck, sl);
			if (!ids.includes(sl.id) || !sl.file || (from.w === to.w && from.h === to.h && !sl.size === !own)) { slides.push(sl); continue; }
			const src = await api.readText(dir, sl.file).catch(() => null);
			if (src == null) { slides.push(sl); continue; }
			const { k, dx, dy } = fitPlan(from, to, mode);
			files.push({ file: sl.file, text: sectionSizeHtml(fitSlideHtml(src, k, dx, dy), own) });
			const { size: _s, ...rest } = sl;
			slides.push(own ? { ...rest, size: own } : rest);
		}
		if (!files.length) return;
		const next = { ...deck, slides };
		const { updated: _, ...plain } = next as Deck & { updated?: unknown };
		files.push({ file: "deck.json", text: JSON.stringify(plain, null, 2) + "\n" });
		await get().writeFiles(files);
		set({ deck: next });
	},
	toggleSkip: (i) => void deckStep(get, async () => {
		const deck = get().deck;
		if (!deck?.slides[i]) return;
		await get().saveDeck({ ...deck, slides: deck.slides.map((s, k) => (k === i ? { ...s, skip: s.skip ? undefined : true } : s)) });
	}),
	editDeck: (fn) => deckStep(get, async () => {
		const deck = get().deck;
		if (deck) await get().saveDeck(fn(deck));
	}),
	// 2026.12.02 : 전에는 theme.css · deck.json 을 바로 써서 되돌리기에 없었고, Ctrl+Z 가 그 전의 다른 손 편집을 되돌렸다
	applyTheme: (tpl) => {
		const file = get().deck?.theme || "theme.css";
		return deckStep(get, async () => {
			const { dir, deck } = get();
			if (!deck) return;
			// 덱 크기에 맞춘 글자 크기 · 여백으로 (카드뉴스 덱에 가로 템플릿을 적용해도 글이 작아지지 않게 · formats.ts · 2026.12.04)
			await api.writeText(dir, file, rethemeCss(await api.readText(dir, file), fitTemplate(tpl, deck.size)));
			// 템플릿 구획을 덱 크기에 맞춰 다시 지었으니 「슬라이드 크기」로 남긴 배율을 걷는다
			const { tplK: _k, ...rest } = deck;
			await get().saveDeck({ ...rest, template: tpl.id });
			tplToastDone(get, set);
		}, [file]);
	},
	setTransition: (ids, tr) => deckStep(get, async () => {
		const deck = get().deck;
		if (!deck) return;
		const on = new Set(ids);
		await get().saveDeck({ ...deck, slides: deck.slides.map((s) => (on.has(s.id) ? { ...s, transition: tr ?? undefined } : s)) });
	}),
	setHeaderFooter: (hf, scope) => deckStep(get, async () => {
		const deck = get().deck;
		if (!deck) return;
		if (scope === "all") await get().saveDeck({ ...deck, hf, slides: deck.slides.map(({ hf: _, ...s }) => s) });
		else { const on = new Set(scope); await get().saveDeck({ ...deck, slides: deck.slides.map((s) => (on.has(s.id) ? { ...s, hf } : s)) }); }
	}),
	setNotesHeaderFooter: (hfNotes) => deckStep(get, async () => {
		const deck = get().deck;
		if (deck) await get().saveDeck({ ...deck, hfNotes });
	}),
	findText: async (q, cs) => {
		const { dir, deck } = get();
		if (!deck || !q) return deck?.slides.map(() => 0) ?? [];
		return Promise.all(deck.slides.map(async (s) => {
			if (!s.file) return 0;
			const key = dir + "|" + s.file, r = get().rev[s.id] || 0;
			let c = findCache.get(key);
			if (!c || c.rev !== r) {
				const src = await api.readText(dir, s.file).catch(() => "");
				c = { rev: r, texts: textNodes(src).map((t) => t.nodeValue || "") };
				findCache.set(key, c);
			}
			return c.texts.reduce((n, t) => n + countIn(t, q, cs), 0);
		}));
	},
	replaceText: (q, to, cs, slideIds) => serial(async () => {
		const { dir, deck } = get();
		if (!deck || !q) return 0;
		const by = me(), group = ++groupSeq;
		let total = 0;
		for (const s of deck.slides) {
			if (!s.file || (slideIds && !slideIds.includes(s.id))) continue;
			const before = await api.readText(dir, s.file).catch(() => null);
			if (before == null) continue;
			const doc = new DOMParser().parseFromString(before, "text/html");
			let n = 0;
			for (const t of textNodes(doc)) {
				const c = countIn(t.nodeValue || "", q, cs);
				if (!c) continue;
				n += c;
				t.nodeValue = (t.nodeValue || "").replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), cs ? "g" : "gi"), () => to);
			}
			if (!n) continue;
			const doctype = /^\s*<!doctype[^>]*>/i.exec(before)?.[0] ?? "<!doctype html>";
			const after = doctype + "\n" + doc.documentElement.outerHTML + "\n";
			await api.writeText(dir, s.file, after);
			findCache.delete(dir + "|" + s.file);
			lastOut.set(s.file, { text: after, by });
			undoStack.push({ file: s.file, text: before, after, by, group });
			if (undoStack.length > UNDO_MAX) undoStack.shift();
			markEditing(get, s.id, by);
			total += n;
		}
		if (total) { redoStack = redoStack.filter((x) => x.by !== by); syncHist(); directCommit(dir, get, by); }
		return total;
	}),
	compMake: (slideId, path, info) => serial(async () => {
		const { dir, deck } = get();
		const s = deck?.slides.find((x) => x.id === slideId);
		if (!deck || !s?.file) return null;
		const before = await api.readText(dir, s.file);
		const id = newCompId();
		const r = makeIn(before, path, id);
		if (!r) return null;
		const list = deck.components ?? [];
		const name = (info.name?.trim() || `${tNow("compDefault")} ${list.length + 1}`).slice(0, 40);
		const deckBefore = await api.readText(dir, "deck.json");
		const group = ++groupSeq;
		// 여러 개를 골라 만들면 창이 먼저 그룹으로 묶어 쓴다 (rt.js compSel). 그 묶기가 이 쪽의 마지막 걸음이면 같은 걸음으로 이어
		// 되돌리기 한 번에 묶기 전으로 돌아간다. 아니면 되돌렸을 때 원본만 빠지고 그룹이 남는다
		const top = info.join ? undoStack[undoStack.length - 1] : undefined;
		if (top && "file" in top && top.file === s.file && top.by === me() && top.after === before && top.group == null) top.group = group;
		const next: Deck = { ...deck, components: [...list, { id, name, ...(info.w ? { w: Math.round(info.w) } : {}), ...(info.h ? { h: Math.round(info.h) } : {}) }] };
		// 원본 파일 → 쪽 → 목차 차례로 쓴다. 되돌리면 쪽 표시와 목차 항목이 함께 빠진다 (원본 파일은 목차에 없으면 쓰이지 않는다)
		await api.writeText(dir, compFile(id), r.main + "\n");
		await writeGroup(get, [{ file: s.file, before, after: r.html }], group);
		await get().saveDeck(next);
		const deckAfter = await api.readText(dir, "deck.json").catch(() => null);
		if (deckAfter != null) { undoStack.push({ file: "deck.json", text: deckBefore, after: deckAfter, by: me(), group: lastGroup() }); syncHist(); }
		return id;
	}),
	compSync: (ids) => serial(() => syncComps(get, ids)),
	compPush: (slideId, path) => serial(async () => {
		const { dir, deck } = get();
		const s = deck?.slides.find((x) => x.id === slideId);
		if (!deck || !s?.file) return 0;
		const r = mainFrom(await api.readText(dir, s.file), path);
		if (!r || !deck.components?.some((c) => c.id === r.id)) return 0;
		const file = compFile(r.id), before = await api.readText(dir, file).catch(() => null);
		await writeGroup(get, [{ file, before, after: r.main + "\n" }]);
		return syncComps(get, [r.id], lastGroup());
	}),
	compReset: (slideId, path) => serial(async () => {
		const { dir, deck } = get();
		const s = deck?.slides.find((x) => x.id === slideId);
		if (!deck || !s?.file) return;
		const before = await api.readText(dir, s.file);
		const id = mainFrom(before, path)?.id;
		const main = id ? await api.readText(dir, compFile(id)).catch(() => null) : null;
		const after = main ? resetIn(before, path, main) : null;
		if (after) await writeGroup(get, [{ file: s.file, before, after }]);
	}),
	compDetach: (slideId, path) => serial(async () => {
		const { dir, deck } = get();
		const s = deck?.slides.find((x) => x.id === slideId);
		if (!deck || !s?.file) return;
		const before = await api.readText(dir, s.file);
		const after = detachIn(before, path);
		if (after) await writeGroup(get, [{ file: s.file, before, after }]);
	}),
	compMain: async (id) => {
		if (!COMP_ID.test(id)) return null;
		return api.readText(get().dir, compFile(id)).catch(() => null);
	},
	compRename: (id, name) => deckStep(get, async () => {
		const deck = get().deck;
		const v = name.trim().slice(0, 40);
		if (!deck?.components || !v) return;
		await get().saveDeck({ ...deck, components: deck.components.map((c) => (c.id === id ? { ...c, name: v } : c)) });
	}),
	compRemove: (id) => serial(async () => {
		const { dir, deck } = get();
		if (!deck?.components?.some((c) => c.id === id)) return;
		// 인스턴스를 모두 분리한 뒤 목록에서 지운다 — 표시가 남으면 Claude 가 없는 원본을 찾는다. 원본 파일은 되돌리기에 남겨 둔다
		const writes: { file: string; before: string; after: string }[] = [];
		for (const s of deck.slides) {
			if (!s.file) continue;
			const before = await api.readText(dir, s.file).catch(() => null);
			const after = before?.includes(id) ? detachAll(before, id) : null;
			if (before != null && after) writes.push({ file: s.file, before, after });
		}
		const deckBefore = await api.readText(dir, "deck.json");
		if (writes.length) await writeGroup(get, writes);
		await get().saveDeck({ ...deck, components: deck.components.filter((c) => c.id !== id) });
		const deckAfter = await api.readText(dir, "deck.json").catch(() => null);
		if (deckAfter != null) { undoStack.push({ file: "deck.json", text: deckBefore, after: deckAfter, by: me(), group: writes.length ? lastGroup() : undefined }); syncHist(); }
	}),
	setNotes: (slideId, notes) => deckStep(get, async () => {
		const deck = get().deck;
		const ref = deck?.slides.find((s) => s.id === slideId);
		const v = notes.replace(/\s+$/, "");
		if (!deck || !ref || (ref.notes || "") === v) return;
		await get().saveDeck({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, notes: v || undefined } : s)) });
	}),
	duplicateSlide: (i) => deckStep(get, async () => {
		const { dir, deck } = get();
		const src = deck?.slides[i];
		if (!deck || !src) return;
		const id = newId();
		// 같은 slides/ 폴더에 두므로 그림 · CSS 의 상대 경로가 그대로 맞는다
		await api.writeText(dir, `slides/${id}.html`, await api.readText(dir, src.file));
		const s = [...deck.slides];
		s.splice(i + 1, 0, { ...src, id, file: `slides/${id}.html` });
		await get().saveDeck({ ...deck, slides: s });
		get().setCurrent(i + 1);
	}),
	/** to 는 「이 자리 앞에」 — 끌어 놓기가 주는 값 그대로다 */
	moveSlide: (from, to) => {
		const deck = get().deck;
		if (!deck?.slides[from] || from === to || from + 1 === to) return;
		get().moveSlides([deck.slides[from].id], to);
	},
	removeSlide: (i) => {
		const id = get().deck?.slides[i]?.id;
		if (id) get().removeSlides([id]);
	},
	// 2026.12.01 : 구역이 생기면서 옮기기 · 지우기를 sections.ts 로 모았다 — 구역 시작 슬라이드가 빠져도 구역이 이어진다
	// 2026.12.03 : 옮기기 · 지우기는 화면에 먼저 넣고(목차 · 지금 쪽을 한 번에) 파일은 뒤에서 쓴다 (putDeck).
	//   전에는 지금 쪽 번호만 먼저 바꾸고 deck.json 을 읽고 · 쓰고 · 다시 읽은 뒤에야 목차를 바꿔, 그동안 무대가 옛 차례의 엉뚱한 쪽과 그 앞뒤 쪽 창을 읽었다가
	//   다시 읽었고(3번을 8번 뒤로 끌면 8번 쪽 창 넷을 헛되이 읽음 · 미리보기 실측), 끌어 놓은 쪽은 쓰기가 끝날 때까지 놓은 자리에 떠 있었다
	moveSlides: (ids, to) => {
		const deck = get().deck;
		if (!deck || !ids.length) return;
		const cur = deck.slides[get().current]?.id;
		const r = moveIds(deck.slides, deck.sections, ids, to);
		if (r.slides.every((s, k) => s === deck.slides[k]) && JSON.stringify(r.sections) === JSON.stringify(normalize(deck.slides, deck.sections))) return;
		// 지금 쪽은 옮긴 것의 첫 쪽 — PowerPoint 처럼 옮긴 곳이 무대에 보인다
		const focus = r.slides.findIndex((s) => s.id === ids[0]);
		putDeck(get, set, { ...deck, slides: r.slides, sections: r.sections }, focus >= 0 ? focus : Math.max(0, r.slides.findIndex((s) => s.id === cur)));
	},
	removeSlides: (ids) => {
		const deck = get().deck;
		if (!deck) return;
		const r = removeIds(deck.slides, deck.sections, ids);
		// 쪽이 하나도 남지 않게는 지우지 않는다 — 빈 덱은 무대 · 쇼 · 내보내기가 다룰 것이 없다
		if (!r.slides.length || r.slides.length === deck.slides.length) return;
		const cur = get().current;
		const before = deck.slides.slice(0, cur).filter((s) => ids.includes(s.id)).length;
		putDeck(get, set, { ...deck, slides: r.slides, sections: r.sections }, Math.min(cur - before, r.slides.length - 1));
	},
	addSection: async (at) => {
		let made: string | null = null;
		await deckStep(get, async () => {
			const deck = get().deck;
			if (!deck?.slides[at]) return;
			const sections = addSection(deck.slides, deck.sections, at, tNow("secUntitled"), tNow("secDefault"));
			made = deck.slides[at].id;
			await get().saveDeck({ ...deck, sections });
		});
		return made;
	},
	renameSection: (start, name) => void deckStep(get, async () => {
		const deck = get().deck;
		const v = name.trim();
		if (!deck || !v) return;
		await get().saveDeck({ ...deck, sections: renameSection(deck.sections, start, v) });
	}),
	removeSection: (start) => void deckStep(get, async () => {
		const deck = get().deck;
		if (!deck) return;
		await get().saveDeck({ ...deck, sections: removeSection(deck.slides, deck.sections, start) });
	}),
	moveSection: (start, dir) => void deckStep(get, async () => {
		const deck = get().deck;
		if (!deck) return;
		const cur = deck.slides[get().current]?.id;
		const r = moveSection(deck.slides, deck.sections, start, dir);
		get().setCurrent(Math.max(0, r.slides.findIndex((s) => s.id === cur)));
		await get().saveDeck({ ...deck, slides: r.slides, sections: r.sections });
	}),
	clearSections: () => void deckStep(get, async () => {
		const deck = get().deck;
		if (!deck?.sections) return;
		await get().saveDeck({ ...deck, sections: undefined });
	}),
	setGuides: (g) => void deckStep(get, async () => {
		const deck = get().deck;
		if (!deck) return;
		const uniq = (a: number[]) => [...new Set(a.map((v) => Math.round(v * 2) / 2))].sort((p, q) => p - q);
		// 모두 지워도 빈 목록으로 남긴다. guides 가 없으면 가운데 안내선 둘이 다시 보인다 (grid.ts guideList · 2026.12.04)
		await get().saveDeck({ ...deck, guides: { x: uniq(g.x), y: uniq(g.y) } });
	}),

	addPin: (p, by = me(), id) => {
		const pin: Pin = { ...p, id: id && /^[a-z0-9]{4,16}$/.test(id) && !get().pins.some((x) => x.id === id) ? id : Math.random().toString(36).slice(2, 9), at: Date.now(), by: by || undefined };
		const pins = [...get().pins, pin];
		set({ pins });
		persistPins(get().dir, pins);
		pinStep(by, pin.id, null, pin);
		return pin.id;
	},
	updatePin: (id, text, by = me()) => {
		const was = get().pins.find((p) => p.id === id) ?? null;
		const pins = get().pins.map((p) => (p.id === id ? { ...p, text } : p));
		set({ pins });
		persistPins(get().dir, pins);
		if (was) pinStep(by, id, was, pins.find((p) => p.id === id)!);
	},
	removePin: (id, by = me(), keep = false) => {
		const idx = get().pins.findIndex((p) => p.id === id);
		const was = get().pins[idx] ?? null;
		const pins = get().pins.filter((p) => p.id !== id);
		set({ pins });
		persistPins(get().dir, pins);
		if (was && !keep) pinStep(by, id, was, null, idx);
	},
	discardPin: (id) => {
		get().removePin(id, me(), true);
		const other = (x: Snap) => !("pin" in x) || x.pin !== id;
		undoStack = undoStack.filter(other);
		redoStack = redoStack.filter(other);
		syncHist();
	},
	resolvePin: (id, done, by = me()) => {
		const was = get().pins.find((p) => p.id === id) ?? null;
		const pins = get().pins.map((p) => (p.id === id ? { ...p, done: done || undefined } : p));
		set({ pins });
		persistPins(get().dir, pins);
		if (was) pinStep(by, id, was, pins.find((p) => p.id === id)!);
	},
	setAssign: (slideId, names) => {
		const { dir } = get();
		const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
		// 2026.12.03 : 명부에서 「담당 슬라이드만」인 사람의 담당은 명부를 고친다(그 사람의 권한이 명부에서 나온다). 나머지는 assign.json
		const r = splitAssign(slideId, clean, fileAssign, rosterPeople);
		fileAssign = r.file;
		set({ assign: mergeAssign(fileAssign, rosterPeople) });
		api.writeText(dir, ".decko/assign.json", JSON.stringify(fileAssign, null, 1)).catch(() => {});
		for (const c of r.changes) {
			api.trustEdit(dir, { kind: "slides", person: c.id, slides: c.slides })
				// 승인자 과반이 모자라면 서명 대기로 남는다 : 담당은 서명이 모여 명부가 바뀐 뒤에 바뀐다
				.then((v) => { if (v.pending.length) get().notify(tNow("assignRosterPending"), "ok"); })
				.catch((e) => get().notify(String(e), "err"))
				.finally(() => void refreshRoster(get, set));
		}
	},
	sendPin: async (id, from) => {
		const p = get().pins.find((x) => x.id === id);
		if (!p) return;
		const by = from?.by ?? me();
		await get().send(tNow("pinSendText").replace("{name}", p.by || by), [], true, { by, current: p.slide, talkKey: from ? from.talkKey : get().talkKey, pins: [p], runner: from?.runner, pool: from ? from.pool : hostPool(), scope: from?.scope, hide: from?.hide });
	},

	send: async (text, attachments = [], force = false, from) => {
		const made = sendChain.then(() => sendTurn(get, set, text, attachments, force, from));
		sendChain = made.catch(() => {});
		// 세워졌으면 그 턴이 끝날 때까지 기다린다 (부른 쪽이 끝을 기다리게 — 그림판 · 처음 만들기)
		await (await made)?.done;
	},

	newTalk: () => {
		const { dir, sessions, talkKey, turns } = get();
		if (!dir) return;
		// 지금 대화가 아직 한 번도 쓰이지 않았으면 새로 만들지 않는다 — 빈 세션이 쌓이지 않게
		const cur = sessions.find((x) => x.key === talkKey);
		const ns = cur && inPool(cur, hostPool()) && !cur.claude && !turns.some((t) => t.session === cur.key) ? cur : nextSession(sessions, hostPool(), me());
		if (ns !== cur) set({ sessions: [...sessions, ns], talkKey: ns.key });
		// 대화 파일을 누르는 자리에서 통째로 쓰면, 긴 대화를 걷어 내는 그림과 겹쳐 끊긴다
		window.setTimeout(() => { if (get().dir === dir) persistTalk(dir, get()); }, 0);
		get().notify(tNow("newTalkDone").replace("{n}", ns.key.slice(1)), "ok");
	},

	viewSession: (key) => {
		const { dir, sessions } = get();
		if (!dir || !sessions.some((x) => x.key === key)) return;
		set({ talkKey: key });
		window.setTimeout(() => { if (get().dir === dir) persistTalk(dir, get()); }, 0);
	},

	stop: (turn) => {
		const st = get();
		const r = turn ?? (st.talkKey ? st.runs[st.talkKey] : undefined) ?? st.running;
		if (!r) return;
		set({ turns: get().turns.map((t) => (t.id === r ? { ...t, status: "stopped" } : t)) });
		// 기다리던 턴이면 줄에서 빼고 끝낸다
		const w = waiting.find((x) => x.turn === r);
		if (w) {
			waiting = waiting.filter((x) => x !== w);
			persistTalk(st.dir, get());
			w.done();
			return;
		}
		api.claudeStop(r);
	},

	applyDirect: (slideId, path, op, by = me(), base, live) => serial(async () => {
		const { dir, deck } = get();
		const ref = deck?.slides.find((s) => s.id === slideId);
		if (!ref) return;
		const before = await api.readText(dir, ref.file).catch(() => null);
		// 고친 사람이 본 쪽 그림 뒤에 남이 그 쪽을 바꿨으면 받지 않는다 — 요소 번호 길이 다른 요소를 가리켜 엉뚱한 곳이 바뀐다.
		// 자기가 방금 고친 것(그 그림이 아직 다시 그려지기 전)은 이어서 받는다 — 파일이 그 사람이 마지막으로 쓴 그대로면 그 사람 화면과 같다
		if (base !== undefined && base !== (get().rev[slideId] || 0) && !(before != null && lastOut.get(ref.file)?.by === by && lastOut.get(ref.file)?.text === before)) {
			if (by !== me()) throw new Error(tNow("editStale"));
			return get().notify(tNow("editStale"), "err");
		}
		// 2026.11.30 : 읽은 글에 바로 적용해 쓴다 — 전에는 고칠 때마다(끌기 · 방향키 · 글 고치기) 같은 파일을 세 번 읽었다
		if (before == null) { if (!(await applyOp(dir, ref.file, path, op))) return; }
		else {
			const after = applyOpText(before, path, op);
			if (after == null) return;
			// 쓰기 전에 둔다 — 감시 사건이 쓰기 응답보다 먼저 올 수 있다
			if (live) liveOut.set(ref.file, { text: after, at: Date.now() }); else liveOut.delete(ref.file);
			await api.writeText(dir, ref.file, after);
			lastOut.set(ref.file, { text: after, by });
			undoStack.push({ file: ref.file, text: before, after, by });
			if (undoStack.length > UNDO_MAX) undoStack.shift();
			// 새로 고치면 그 사람의 「다시 하기」만 버린다
			redoStack = redoStack.filter((x) => x.by !== by);
			syncHist();
		}
		markEditing(get, slideId, by);
		directCommit(dir, get, by);
	}),

	setThemeCss: (css) => serial(async () => {
		const { dir, deck } = get();
		if (!deck) return;
		const file = deck.theme || "theme.css", by = me();
		const before = await api.readText(dir, file).catch(() => null);
		if (before === css) return;
		await api.writeText(dir, file, css);
		if (before != null) {
			undoStack.push({ file, text: before, after: css, by });
			if (undoStack.length > UNDO_MAX) undoStack.shift();
			redoStack = redoStack.filter((x) => x.by !== by);
			syncHist();
		}
		directCommit(dir, get, by);
	}),

	writeFiles: (files) => serial(async () => {
		const { dir } = get();
		if (!dir || get().preview) return 0;
		const by = me(), group = ++groupSeq;
		let n = 0;
		for (const f of files) {
			const before = await api.readText(dir, f.file).catch(() => null);
			if (before === f.text) continue;
			await api.writeText(dir, f.file, f.text);
			lastOut.set(f.file, { text: f.text, by });
			findCache.delete(dir + "|" + f.file);
			if (before != null) undoStack.push({ file: f.file, text: before, after: f.text, by, group });
			const id = get().deck?.slides.find((x) => x.file === f.file)?.id;
			markEditing(get, id, by);
			n++;
		}
		while (undoStack.length > UNDO_MAX) undoStack.shift();
		if (n) { redoStack = redoStack.filter((x) => x.by !== by); syncHist(); directCommit(dir, get, by); }
		return n;
	}),
	undo: (by = me()) => serial(() => step(get, undoStack, redoStack, by)),
	redo: (by = me()) => serial(() => step(get, redoStack, undoStack, by)),

	refreshVersions: async () => {
		const { dir } = get();
		if (!dir) return;
		// 같은 목록이면 넣지 않는다 (2026.11.30) — 새 객체로 바뀌면 판을 단 턴마다 다시 그려지고, 공유 중이면 목록을 통째로 다시 보낸다.
		// 2026.12.07 : 끝이 그대로면 기록 전체를 읽지 않는다. 손 편집이 잠잠해질 때마다 전체 기록을 다시 읽고 있었다
		const head = await api.log(dir, 1).catch(() => [] as Commit[]);
		if (get().dir !== dir) return;
		if (!sameTip(get().versions, head)) {
			const versions = await api.log(dir).catch(() => []);
			if (get().dir === dir && JSON.stringify(versions) !== JSON.stringify(get().versions)) set({ versions });
		}
		// 명부도 판과 함께 바뀐다(명부 고치기 · 받은 변경 파일) : 담당과 공유 중인 사람의 권한을 다시 맞춘다
		await refreshRoster(get, set);
	},

	refreshHolds: async () => {
		const { dir } = get();
		if (!dir) return;
		const holds = await api.holds(dir).catch(() => []);
		if (get().dir === dir) set({ holds });
	},

	holdRetry: (name) => holdAction(get, set, name, async (dir) => {
		const r = await api.holdRetry(dir, name);
		get().notify(tNow(r.kind === "held" ? "heldStill" : "heldLanded"), r.kind === "held" ? "err" : "ok");
		return r.kind !== "held";
	}),
	holdTake: (name) => holdAction(get, set, name, async (dir) => {
		const h = get().holds.find((x) => x.name === name);
		await api.holdTake(dir, name, tNow("heldTakeMsg").replace("{subject}", h?.subject ?? name), h?.author && h.author !== "Decko" ? h.author : me());
		get().notify(tNow("heldTaken"), "ok");
		return true;
	}),
	holdDrop: (name) => holdAction(get, set, name, async (dir) => {
		await api.holdDrop(dir, name);
		return true;
	}),

	refreshSians: async () => {
		const { dir, line } = get();
		if (!dir) return;
		const sians = await api.sians(line?.main ?? dir).catch(() => []);
		if (get().dir === dir) set({ sians });
	},

	newSian: (name, from) => lineAction(get, async (main) => {
		const s = await api.sianNew(main, name, me(), from);
		await get().openProject(s.path!);
		get().notify(tNow("sianOpened").replace("{name}", s.name), "ok");
	}),
	openSian: (id) => lineAction(get, async (main) => {
		const path = await api.sianOpen(main, id);
		await get().openProject(path);
	}),
	openMain: () => lineAction(get, async (main) => { await get().openProject(main); }),
	mergeSian: async (id, prefer) => {
		let ok = false;
		await lineAction(get, async (main) => {
			const s = get().sians.find((x) => x.id === id);
			const r = await api.sianMerge(main, id, tNow("sianMergeMsg").replace("{name}", s?.name ?? id), me(), prefer);
			ok = r.ok;
			if (!r.ok) return get().notify(tNow("sianClash").replace("{files}", r.conflicts.join(", ")), "err", { sticky: true });
			get().notify(tNow(r.commit ? "sianMerged" : "sianNothing").replace("{name}", s?.name ?? id), "ok");
		}, true);
		return ok;
	},
	updateSian: async (prefer) => {
		let ok = false;
		const id = get().line?.sian;
		if (!id) return false;
		await lineAction(get, async (main) => {
			const r = await api.sianUpdate(main, id, me(), prefer);
			ok = r.ok;
			if (!r.ok) return get().notify(tNow("sianClash").replace("{files}", r.conflicts.join(", ")), "err", { sticky: true });
			get().notify(tNow(r.commit ? "sianUpdated" : "sianUpToDate"), "ok");
			set({ deck: await readDeck(get().dir).catch(() => get().deck) });
		}, true);
		return ok;
	},
	dropSian: (id) => lineAction(get, async (main) => {
		// 그 가지를 보고 있으면 줄기로 나간 뒤 치운다 — 연 폴더를 닫지 않으면 지우지 못한다
		if (get().line?.sian === id) await get().openProject(main);
		await api.sianDrop(main, id);
		get().notify(tNow("sianDropped"), "ok");
	}),
	forkDeck: (dest) => lineAction(get, async () => {
		const title = get().deck?.title ?? "";
		await api.fork(get().dir, dest);
		await get().openProject(dest);
		const d = get().deck;
		if (d) await get().saveDeck({ ...d, title: tNow("forkTitle").replace("{title}", title) });
		get().notify(tNow("forkMade"), "ok");
	}),
	sendToOrigin: (name) => lineAction(get, async () => {
		await api.forkSend(get().dir, name, me());
		get().notify(tNow("forkSent"), "ok");
	}),
	fetchFork: (from, name) => lineAction(get, async (main) => {
		const s = await api.forkFetch(main, from, name, me());
		// 서명 기록이 맞지 않는 사본은 가지로는 들이되 알린다: 넣기 전에 사람이 살펴보게.
		// 사본은 저마다 새 기록을 시작하는 다른 덱이라(branch.rs vcs_fork) 「다른 덱」은 흔한 일이다 : 알리지 않는다
		const warn = s.chain === "diverged" ? "chainDiverged" : s.chain === "invalid" ? "chainInvalid" : null;
		get().notify(tNow("forkFetched").replace("{name}", s.name) + (warn ? ". " + tNow(warn) : ""), warn ? "err" : "ok", warn ? { sticky: true } : {});
	}),

	setPreview: (c) => set({ preview: c && c.hash === get().versions[0]?.hash ? null : c, ...(c ? { vdiff: null } : {}) }),

	restore: async (c) => {
		const { dir } = get();
		set({ busy: tNow("restore") });
		clearUndo(true);
		try {
			const head0 = get().versions[0]?.hash;
			await api.restore(dir, c.hash, `변경 #${c.n} 복원`, me());
			set({ preview: null, vdiff: null, deck: await readDeck(dir) });
			await get().refreshVersions();
			// 되돌렸다고 알리고, 되돌리기 바로 전 판으로 돌아갈 단추를 단다 — 되돌리기는 손 편집 되돌리기(Ctrl+Z)를 비운다.
			// 2026.11.27 : 전에는 아무 알림도 없었다
			const vs = get().versions;
			if (vs[0] && vs[0].hash !== head0 && vs[1]) {
				const back = vs[1];
				get().notify(tNow("restoredTo").replace("{n}", String(c.n)), "ok", { action: { label: tNow("restoreBack"), run: () => void get().restore(back) }, sticky: false });
			}
		} catch (e) {
			get().notify(String(e), "err");
		} finally {
			set({ busy: null });
		}
	},

	exportTo: async (path, exact = false, src) => {
		const { deck, id } = src ?? get();
		if (!deck) return false;
		let started = performance.now();
		feature("pptx_start");
		set({ busy: busyOf(src) });
		try {
			const { buildPptx } = await import("./exportPptx");
			const b = await buildPptx(deck, id, (i, n) => set({ busy: busyOf(src, i, n) }), exact);
			const name = path.split(/[\\/]/).pop()!;
			const reveal = revealOf(path);
			// PowerPoint 에서 같은 파일을 열어 두면 쓰기가 막힌다(os error 32) — 다 구운 것을 버리지 않고, 닫은 뒤 「다시 쓰기」로 그대로 쓴다.
			// 2026.11.27 : 전에는 끝까지 구운 뒤 「os error 32」만 보이고, 처음부터 다시 내보내야 했다
			const write = async () => {
				try {
					await writeOut(path, b.data);
				} catch (e) {
					if (!/os error 3[23]\b/.test(String(e))) throw e;
					feature("pptx_held");
					get().notify(tNow("pptxLocked").replace("{name}", name), "err", { action: { label: tNow("writeAgain"), run: () => {
						started = performance.now();
						feature("pptx_retry");
						void write().catch((e) => { feature("pptx_failed"); get().notify(String(e), "err"); });
					} } });
					return false;
				}
				// 깔리지 않은 글꼴은 PowerPoint 에서 다른 글꼴로 보인다 — 알린다
				const extra = [b.missingFonts.length ? `${tNow("missingFont")}: ${b.missingFonts.join(", ")}` : "", b.partial ? tNow("pptxPartial") : ""].filter(Boolean).join(" · ");
				if (!src?.quiet || extra) get().notify([name, extra, stillText(b.still)].filter(Boolean).join(" · "), extra ? "err" : "ok", { action: reveal, sticky: false });
				// 「모양 그대로」는 쪽 그림이라 견줄 것이 없다. 공유 덱 창은 이 PC 의 PowerPoint 를 부르지 못한다.
				// 처음 화면에서 낸 덱은 견주지 않는다 — 「차이 고치기」는 이 창에 열린 덱의 Claude 에 맡기는 일이다
				if (!exact && !remote && !src) verifyPptx(get, deck, b, reveal);
				feature("pptx_complete");
				exportDuration(started);
				return true;
			};
			return await write();
		} catch (e) {
			feature("pptx_failed");
			get().notify(String(e), "err");
			return false;
		} finally {
			set({ busy: null });
		}
	},

	exportPdf: async (path, src) => {
		const { deck, id, dir } = src ?? get();
		if (!deck) return false;
		const started = performance.now();
		feature("pdf_start");
		const busy = (i: number, n: number) => set({ busy: busyOf(src, i, n) });
		set({ busy: busyOf(src) });
		try {
			let pictures = false, still = "";
			try {
				// 공유 덱 창(남의 PC)에서는 호스트의 PowerPoint 를 부르지 않는다 — 바로 쪽 그림으로
				if (remote) throw new Error("remote");
				const { buildPptx } = await import("./exportPptx");
				const b = await buildPptx(deck, id, busy);
				if (b.partial) get().notify(tNow("pptxPartial"), "err");
				still = stillText(b.still);
				// 다리 놓는 PPTX 는 앱 상태 자리에 — 판(git)에 들지 않고, 다음 PDF 가 덮어쓴다
				await api.writeBytes(dir, ".decko/run/pdf.pptx", b.data);
				await api.pptPdf(join(dir, ".decko", "run", "pdf.pptx"), path);
			} catch (e) {
				if (!remote) console.warn("pdf: PowerPoint", e);
				feature("pdf_fallback");
				pictures = true;
				const { slidesPdf } = await import("./pdf");
				await writeOut(path, await slidesPdf(deck, id, busy), "application/pdf");
			}
			const name = path.split(/[\\/]/).pop()!;
			if (!src?.quiet) get().notify([name, pictures && !remote ? tNow("pdfAsImages") : "", still].filter(Boolean).join(" · "), "ok", { action: revealOf(path), sticky: false });
			feature("pdf_complete");
			exportDuration(started);
			return true;
		} catch (e) {
			feature("pdf_failed");
			get().notify(String(e), "err");
			return false;
		} finally {
			set({ busy: null });
		}
	},

	exportHtml: async (path, src) => {
		const { deck, id } = src ?? get();
		if (!deck) return false;
		set({ busy: busyOf(src) });
		try {
			const b = await buildHtml(deck, id, (i, n) => set({ busy: busyOf(src, i, n) }), useSettings.getState().s.lang);
			await writeOut(path, b.data, "text/html");
			const name = path.split(/[\\/]/).pop()!;
			const msg = [tNow("htmlDone").replace("{name}", name).replace("{n}", String(b.slides)), b.live ? tNow("htmlLive").replace("{n}", String(b.live)) : ""].filter(Boolean).join(" · ");
			if (!src?.quiet) get().notify(msg, "ok", { action: revealOf(path), sticky: false });
			return true;
		} catch (e) {
			get().notify(String(e), "err");
			return false;
		} finally {
			set({ busy: null });
		}
	},

	release: async (name, notes, by) => {
		const { dir, deck, id } = get();
		if (!deck) return null;
		set({ busy: tNow("release") });
		try {
			const rel = await makeRelease(dir, id, deck, get().releases, name, notes, undefined, by);
			set({ releases: [...get().releases, rel] });
			await get().refreshVersions();
			return rel;
		} catch (e) {
			get().notify(String(e), "err");
			return null;
		} finally {
			set({ busy: null });
		}
	},

	notify: (text, kind = "ok", opt = {}) => {
		const sticky = opt.sticky ?? !!opt.action;
		const toast = { text, kind, action: opt.action, more: opt.more, sticky };
		set({ toast });
		// 누를 단추가 있거나 꼭 읽어야 할 글이면 사용자가 닫을 때까지 둔다 — 다른 일을 하다 돌아와도 놓치지 않게.
		// 단추가 있어도 sticky: false 면(「폴더에서 보기」 같은 덤) 조금 길게 두고 스스로 닫는다
		// 이 알림만 닫는다 — 글로 견주면 같은 글의 새 알림(다시 쓴 뒤의 파일 이름)을 앞 알림의 시계가 닫았다
		if (!sticky) setTimeout(() => { if (get().toast === toast) set({ toast: null }); }, kind === "err" ? 7000 : opt.action ? 8000 : 3500);
	},

	fixFonts: async (missing) => {
		const { dir, deck } = get();
		if (!deck) return;
		const id = "font" + Date.now().toString(36);
		const note = (n: string) => useDeck.setState((s) => ({
			jobs: s.jobs.some((j) => j.id === id) ? s.jobs.map((j) => (j.id === id ? { ...j, note: n } : j)) : [...s.jobs, { id, label: "글꼴 설정", i: 0, n: 0, note: n }],
		}));
		note("시작");
		try {
			const r = await askClaude(dir, deck, missing, note);
			if (get().dir !== dir) return;
			if (!get().running) await api.commit(dir, "글꼴 연결").catch(() => null);
			redrawSlides(get, set);
			const done = r.installed.length ? `글꼴 파일 ${r.installed.length}개를 설치했습니다` : "설치한 글꼴이 없습니다";
			if (!r.gaps.length) return get().notify(done, "ok");
			fontGaps(get, set, done, r.gaps);
		} catch (e) {
			get().notify(`글꼴 설정에 실패했습니다. ${String(e)}`, "err", { sticky: true });
		} finally {
			useDeck.setState((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }));
		}
	},

	startCompare: async (base) => {
		const { dir, id, deck } = get();
		if (!deck) return;
		// 손으로 고친 것이 남아 있으면 먼저 판으로 — 「지금」이 판 목록의 맨 위와 같아야 헷갈리지 않는다.
		// 직전 판은 그 뒤에 고른다 — 먼저 고르면 방금 남긴 판 하나를 건너뛴다
		clearTimeout(directTimer);
		if (!get().running) { await api.commit(dir, tNow("direct"), me()).catch(() => null); await get().refreshVersions(); }
		const versions = get().versions;
		const c = base ?? versions[1];
		if (!c || c.hash === versions[0]?.hash) return get().notify(tNow("vsNoBase"), "err");
		try {
			const vdiff = await diffVersion(dir, id, deck, c);
			if (get().dir !== dir) return;
			set({ vdiff, preview: null });
			// 지금 쪽이 그대로면 첫 바뀐 쪽으로 간다
			const cur = deck.slides[get().current];
			if (cur && !vdiff.slides[cur.id]) {
				const k = deck.slides.findIndex((x) => vdiff.slides[x.id]);
				if (k >= 0) get().setCurrent(k);
			}
		} catch (e) {
			get().notify(String(e), "err");
		}
	},

	closeCompare: () => set({ vdiff: null }),

	restoreSlide: async (slideId) => {
		const { dir, id, deck, vdiff } = get();
		if (!deck || !vdiff) return;
		if (get().running) return get().notify(tNow("working"), "err");
		clearUndo(true);
		clearTimeout(directTimer);
		try {
			await api.commit(dir, tNow("direct"), me()).catch(() => null);
			const next = await restoreSlideFile(dir, id, deck, vdiff, slideId);
			if (next !== deck) await get().saveDeck(next);
			const no = next.slides.findIndex((x) => x.id === slideId) + 1;
			const head0 = get().versions[0]?.hash;
			await api.commit(dir, `슬라이드 ${no}: 변경 #${vdiff.base.n} 복원`, me());
			await get().refreshVersions();
			if (no > 0) get().setCurrent(no - 1);
			set({ vdiff: await diffVersion(dir, id, get().deck!, vdiff.base) });
			// 빠진 쪽을 다시 끼웠으면 전체 복원처럼 알리고 끼우기 바로 전 판으로 돌아갈 단추를 단다.
			// 2026.12.03 : 누르면 바로 끼워지고 Ctrl+Z 도 비워져(clearUndo) 잘못 누른 것을 되돌릴 길이 변경 기록뿐이었다
			const vs = get().versions;
			if (next !== deck && vs[0] && vs[0].hash !== head0 && vs[1]) {
				const back = vs[1];
				const title = next.slides[no - 1]?.title || tNow("slideNo").replace("{n}", String(no));
				get().notify(tNow("restoredSlide").replace("{title}", title), "ok", { action: { label: tNow("restoreBack"), run: () => void get().undoRestoreSlide(back) }, sticky: false });
			}
		} catch (e) {
			get().notify(String(e), "err");
		}
	},

	// 빠진 쪽 끼우기를 물린다 — 끼우기 바로 전 판으로 돌아간다(그 사이 고친 것이 있으면 함께 물린다. 전체 복원의 「복원 취소」와 같다).
	// restore 를 쓰지 않는 것은 그쪽이 비교를 닫기 때문이다 — 비교를 보며 끼운 것이니 물린 뒤에도 같은 기준으로 다시 견준다
	undoRestoreSlide: async (back) => {
		const { dir, id } = get();
		if (get().running) return get().notify(tNow("working"), "err");
		set({ busy: tNow("restore") });
		clearUndo(true);
		try {
			await api.restore(dir, back.hash, `변경 #${back.n} 복원`, me());
			set({ deck: await readDeck(dir) });
			await get().refreshVersions();
			// 끼웠던 쪽을 보고 있었다 — 그 쪽이 빠지면 고른 쪽 번호가 끝을 넘어 목록에 고른 표시가 사라진다
			const n = get().deck!.slides.length;
			if (get().current >= n) get().setCurrent(Math.max(0, n - 1));
			const v = get().vdiff;
			if (v && get().dir === dir) set({ vdiff: await diffVersion(dir, id, get().deck!, v.base) });
		} catch (e) {
			get().notify(String(e), "err");
		} finally {
			set({ busy: null });
		}
	},

	mentionVersion: (n) => set({ insertReq: { text: `@#${n}`, k: Date.now() } }),

	// 고칠 거리가 남은 쪽의 웹 · PPT · 차이 그림과 굳은 요소 자리를 붙여 Claude 에게 고치게 한다.
	// 고칠 곳은 HTML 쪽이다 — PowerPoint 가 같게 그릴 수 있는 꼴(프롬프트 「PPTX export」 절)로 바꾸게 한다.
	// 2026.11.24 : 굳은 요소도 함께 넘긴다. 전에는 「그림이 되는 것은 괜찮다」고 해서, 글 덩어리가 통째 그림이 되어도 고치지 않았다
	fixDiff: (report) => {
		import("./check").then(({ needsFix, SAME }) => {
			if (!get().deck) return;
			const bad = report.slides.filter(needsFix);
			if (!bad.length) return;
			const lines = bad.map((x) => {
				const parts = [`- slide ${x.no} (slides/${x.id}.html):`];
				if (x.score > SAME) parts.push(`${x.score}% of pixels differ — web ${x.web}, PowerPoint ${x.ppt}, red mask ${x.diff}.`);
				if (x.locked?.length) parts.push(`baked as a non-editable picture (${x.stiff}% of the slide): ${x.locked.map((b) => `<${b.tag}> at x${b.x} y${b.y} ${b.w}×${b.h}px`).join(", ")}.`);
				return parts.join(" ");
			});
			const text = [
				"The exported PPTX is not yet a faithful, editable copy of the web slides. Fix each slide below by changing its HTML/CSS while keeping the same look.",
				"Pixel differences: Read the web picture, the PowerPoint picture and the red difference mask, and find what renders differently in PowerPoint. Typical causes: text that wraps or sits at a different height (give text boxes enough width, use explicit line-height, avoid mixing block children with bare text), fonts not installed on this PC" + (report.missingFonts.length ? ` (missing: ${report.missingFonts.join(", ")})` : "") + ".",
				"Baked elements: the element and everything inside it become one flat picture, so its text and shapes cannot be edited in PowerPoint. This happens with transform/rotation, filter, blend modes, clip-path, mask, text-shadow, vertical writing-mode, background-clip:text and list markers. Rewrite them with editable means (flat colors, solid borders, explicit bullet spans, no effect on text containers) when the same look can be kept; if the effect is essential to the design (a rotated badge, a decorative shape), leave it and say so.",
				...lines,
			].join("\n");
			get().send(text);
		}).catch((e) => get().notify(String(e), "err"));
	},

	saveDeck: async (deck) => {
		await writeDeck(get().dir, deck);
		set({ deck });
	},
}));

/** 릴리즈 하나 — 남은 변경을 판으로 남기고, PPTX 를 releases/ 에 굽고, 기록 · 태그를 단다.
 *  앱의 「릴리즈」 단추와 바깥 CLI(remote.ts)가 함께 쓴다. prev 는 지금까지의 releases.json */
/** 버전 — 지금 변경에 이름 · 설명을 붙여 git 태그 r<k> 로 남긴다. pptx 를 주면 그 PPTX 도 releases/ 에 만든다 (CLI release --pptx).
 *  2026.12.02 : 앱의 버전은 PPTX 를 만들지 않는다. 버전을 남기는 일과 파일로 내는 일이 한 단추에 묶여 있었다 */
export async function makeRelease(dir: string, id: string, deck: Deck, prev: Release[], name: string, notes: string, pptx?: { progress: (i: number, n: number) => void; onBuilt?: (b: Built) => void }, by = me()): Promise<Release> {
	await api.commit(dir, tNow("direct"), by).catch(() => null);
	const log = await api.log(dir);
	const head = log[0];
	// 번호는 git 태그에서 — releases.json 이 지워지거나 어긋나도 같은 r<k> 를 두 번 달지 않는다
	const used = log.flatMap((c) => c.tags).map((t) => Number(/^r(\d+)$/.exec(t)?.[1] || 0));
	const k = Math.max(0, ...used, ...prev.map((r) => +r.tag.slice(1) || 0)) + 1;
	const tag = `r${k}`;
	// 버전이 가리키는 것은 내용 판(head)이다. 버전 판은 기록(과 PPTX)만 더한다
	let file = "";
	if (pptx) {
		file = `releases/${tag}-v${head.n}.pptx`;
		const { buildPptx } = await import("./exportPptx");
		const b = await buildPptx(deck, id, pptx.progress);
		await api.writeBytes(dir, file, b.data);
		pptx.onBuilt?.(b);
	}
	const rel: Release = { name: name.trim() || verOf(tag), tag, n: head.n, hash: head.hash, file, notes: notes.trim(), at: new Date().toISOString() };
	await api.writeText(dir, "releases/releases.json", JSON.stringify([...prev, rel], null, 2) + "\n");
	await api.commit(dir, `버전 ${verOf(tag)} · ${rel.name}`, by);
	await api.tag(dir, tag);
	return rel;
}

// 화면 밖 쪽 창(내보내기 · 쪽 그림 · 인쇄 · PDF · 점검)에도 마스터 · 레이아웃 층을 깐다 (frames.ts offscreen · layer.ts).
// 틀 파일 자신(layouts/)에는 깔지 않는다 — 마스터 보기가 따로 보낸다
setLayerSource(async (file) => {
	const { dir, deck } = useDeck.getState();
	if (!deck || file.startsWith("layouts/")) return "";
	const i = deck.slides.findIndex((s) => s.file === file);
	return i < 0 ? "" : layerFor(deck, i, (rel) => api.readText(dir, rel));
});
