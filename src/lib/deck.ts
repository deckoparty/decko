// 프로젝트 파일 꼴 (decko/1)
//
//   <프로젝트 폴더>/
//     deck.json            목차 — 제목 · 크기 · 쪽 순서. 쪽 순서는 이 배열 하나만 정본이다
//     theme.css            모든 쪽이 함께 쓰는 서식 (글꼴 · 색 변수 · .slide 틀 · 공통 부품)
//     slides/<id>.html     한 쪽에 한 파일. <section class="slide"> 하나가 1280×720 한 장이다
//     assets/              그림 · 글꼴. gen-*.png 는 그림 생성 도구가 만든 것
//     components/<id>.html 컴포넌트 원본 (deck.json components · 쪽 안의 인스턴스는 data-comp · components.ts)
//     source/              가져온 원본 — original.pptx · pages/<n>.png (PowerPoint 가 그린 원본 쪽 그림)
//     releases/            릴리즈 — r<k>-v<n>.pptx · releases.json
//     .decko/          앱 상태(판에 넣지 않는다) — pins.json · talk.json · run/
//     .git/                판 이력. v<n> = 커밋 수 · 릴리즈 = 태그 r<k>
//
// 한 파일로 주고받을 때는 폴더째 zip 으로 묶은 .decko 를 쓴다 (판 이력 포함).
// 쪽 id 는 파일 이름과 같다 — 순서를 바꿔도 파일 이름이 바뀌지 않아 판 사이 비교가 쉽다.

import fontUrl from "pretendard/dist/web/variable/woff2/PretendardVariable.woff2?url";
import { api, join } from "./api";
import type { Section } from "./sections";
import type { HeaderFooter, NotesHF } from "./headerFooter";
import { type DeckLayout, isBuiltIn, layoutFile, layoutHtml, PH_PROMPT } from "./layouts";
import { MASTER_FILE, placeholdersOnly } from "./layer";
import type { CompRef } from "./components";
import { fitTemplate, sameRatio } from "./formats";
import { type Key, tNow } from "./i18n";
import { type DeckTarget, type Settings, type Template, templateOf } from "./settings";

export const FORMAT = "decko/1";

/** hidden — 공유 덱 창에서 담당이 아니라 내용 없이 자리만 받은 쪽 (collab.rs limit_view). file 이 빈 글이다 */
/** skip — 숨긴 슬라이드 (PowerPoint 「슬라이드 숨기기」): 쇼에서 건너뛰고 PPTX 에서도 숨긴다 */
/** transition — 이 쪽으로 들어올 때의 화면 전환 (PowerPoint 「전환」 탭). 슬라이드 쇼가 그리고 PPTX 의 <p:transition> 으로 나간다 */
/** hf — 이 쪽만 다른 머리글/바닥글 (「머리글/바닥글 › 적용」). 없으면 덱의 hf 를 따른다 (headerFooter.ts) */
/** layout — 이 쪽을 만든 슬라이드 레이아웃 (layouts.ts). 제목 슬라이드(머리글/바닥글의 「제목 슬라이드에는 표시 안 함」) · 새 슬라이드의 틀을 정한다 */
/** hideBg — 「배경 그래픽 숨기기」: 마스터 · 레이아웃 그림을 이 쪽 뒤에 깔지 않는다 (layer.ts · PPTX showMasterSp="0") · 2026.12.02 */
/** status — 이 쪽의 검토 상태 (Figma 「Ready for dev」 · 2026.12.03). 작성 중 · 검토 요청 · 확정. 쪽 목록에 표가 서고, 확정한 쪽은 Claude 가 짚어 말하지 않으면 고치지 않는다 (prompt.ts) */
/** size: 이 쪽만 다른 크기 (2026.12.04). 없으면 덱 크기. 쪽 파일의 <section class="slide"> 에도 같은 width · height 를 인라인으로 적는다(slideSizeHtml) */
export interface SlideRef { id: string; file: string; title?: string; notes?: string; hidden?: boolean; skip?: boolean; transition?: Transition; hf?: HeaderFooter; layout?: string; hideBg?: boolean; status?: SlideStatus; size?: { w: number; h: number } }

/** 이 쪽의 크기: 쪽마다 정한 크기(ref.size), 없으면 덱 크기 (2026.12.04 슬라이드마다 다른 크기) */
export const slideSize = (deck: Pick<Deck, "size">, ref?: Pick<SlideRef, "size"> | null): { w: number; h: number } => ref?.size ?? deck.size;
/** 덱 크기와 다른 크기의 쪽이 있는가: 내보내기 안내 · PPTX 가 본다 */
export const mixedSizes = (deck: Pick<Deck, "size" | "slides">) => deck.slides.some((x) => x.size && (x.size.w !== deck.size.w || x.size.h !== deck.size.h));
export type SlideStatus = "draft" | "review" | "done";
export const SLIDE_STATUSES: SlideStatus[] = ["draft", "review", "done"];

/** 화면 전환 — 이름은 대개 PowerPoint 전환 요소 이름 그대로다(<p:fade/> · <p:push/> …). 다른 것: uncover → <p:pull/> · morph → <p159:morph/>.
 *  dur 초 · after 가 있으면 그 초가 지나면 저절로 다음 쪽 (「다음 시간 후」). 클릭으로 넘기기는 늘 된다.
 *  dir — 효과 옵션 (TRANSITION_DIRS). 없으면 PowerPoint 기본(밀어내기 · 닦아내기 · 덮기 · 벗기기는 오른쪽에서, 나누기는 가로 바깥쪽, 블라인드는 가로)
 *  2026.12.01 : 잘라내기 · 벗기기 · 도형(원) · 바퀴(살 하나) · 블라인드 · 형태 변환과 방향을 더했다
 *  2026.12.01 : "none" 을 더했다 — 효과 없이 「다음 시간 후」만 둔 쪽 (PowerPoint 「없음」 · 예행 연습이 시간을 적는다). 갤러리(TRANSITIONS)에는 없다 */
export type TransitionKind = "fade" | "push" | "wipe" | "split" | "cover" | "uncover" | "zoom" | "cut" | "circle" | "wheel" | "blinds" | "morph" | "none";
/** l · r · u · d 는 PPTX dir 값 그대로 — 움직이는 쪽이다(l = 왼쪽으로 = 오른쪽에서 들어온다). 나누기는 「방향-안팎」, 블라인드는 horz · vert */
export type TransitionDir = "l" | "r" | "u" | "d" | "horz-out" | "horz-in" | "vert-out" | "vert-in" | "horz" | "vert";
/** noClick: 「마우스를 클릭할 때」를 끈 쪽: 쇼에서 눌러도 쪽을 넘기지 않는다(클릭 애니메이션은 돈다 · 키보드로는 넘긴다). PPTX advClick="0" (2026.12.04) */
export interface Transition { kind: TransitionKind; dur: number; after?: number; dir?: TransitionDir; noClick?: true }
export const TRANSITIONS: TransitionKind[] = ["morph", "fade", "push", "wipe", "split", "cover", "uncover", "zoom", "circle", "wheel", "blinds", "cut"];
/** PowerPoint 가 전환마다 처음 주는 기간(초) */
export const TRANSITION_DUR: Record<TransitionKind, number> = { fade: 0.7, push: 1, wipe: 1, split: 1.25, cover: 1, uncover: 1, zoom: 0.5, cut: 0, circle: 2, wheel: 2, blinds: 1.6, morph: 2, none: 0 };
/** 효과 옵션 — 고를 수 있는 방향. 첫째가 기본값이다 */
export const TRANSITION_DIRS: Partial<Record<TransitionKind, TransitionDir[]>> = {
	push: ["l", "r", "u", "d"], wipe: ["l", "r", "u", "d"], cover: ["l", "r", "u", "d"], uncover: ["l", "r", "u", "d"],
	split: ["horz-out", "horz-in", "vert-out", "vert-in"], blinds: ["horz", "vert"],
};
/** 이 전환에 맞는 방향 — 고를 수 없거나 모르는 값이면 기본값 */
export const trDir = (tr: Transition): TransitionDir | undefined => {
	const all = TRANSITION_DIRS[tr.kind];
	return all ? (tr.dir && all.includes(tr.dir) ? tr.dir : all[0]) : undefined;
};
/** 그릴 전환이 있는가 — 「없음」(시간만 둔 쪽)은 그리지 않는다 */
export const drawsTransition = (tr: Transition | undefined): tr is Transition => !!tr && tr.kind !== "none";

/** 애니메이션 (PowerPoint 「애니메이션」 탭) — 쪽 HTML 의 요소 속성에 적는다. deck.json 이 아니라 요소에 두는 까닭은
 *  Claude 가 쪽을 고쳐 요소를 옮기거나 지워도 효과가 그 요소를 따라가야 해서다 (자식 번호 길 · id 로 가리키면 고칠 때마다 어긋난다).
 *  첫 효과는 낱 속성으로 — 대부분의 요소는 효과가 하나라 읽기 쉽다:
 *    data-anim="fade"          효과 (나타내기 appear · fade · fly · wipe · zoom · float / 강조 pulse · spin · grow · teeter / 끝내기 disappear · fade-out · fly-out · zoom-out)
 *    data-anim-order="2"       쪽 안 차례 (1 부터). 없으면 차례 있는 것 뒤에 문서 차례로
 *    data-anim-start="with"    시작 — 없으면 클릭할 때 · with 이전 효과와 함께 · after 이전 효과 다음에
 *    data-anim-dur="0.5"       재생 시간(초) — 없으면 효과 기본값
 *    data-anim-delay="0.25"    지연(초) — 없으면 0
 *    data-anim-dir="left"      날아오기 · 닦아내기 · 날아가기의 방향 (bottom · top · left · right) — 없으면 아래 (PowerPoint 기본)
 *    data-anim-by="p"          단락별로 — 안의 문단 · 목록 항목마다 따로 나온다. 없으면 하나의 개체로
 *    data-anim-path="M0,0L0,0.25"  이동 경로 (path-*) — 요소의 지금 자리에서 얼마나 옮기나. 쪽 너비 · 높이에 대한 비율(PowerPoint 와 같은 단위), M · L · C 만
 *    data-anim-trigger="btn"   트리거 — 쇼에서 이 data-name(없으면 id)의 개체를 누를 때 돈다. 없으면 차례대로 (2026.12.01)
 *  둘째 효과부터는 한 속성에 「;」로 잇는다 (2026.12.01 「애니메이션 추가」). 값의 이름은 위와 같다:
 *    data-anim-more="kind=spin order=4 start=with; kind=fade-out order=6 dur=1"
 *  슬라이드 쇼가 rt.js 로 그리고, PPTX 에는 PowerPoint 효과(<p:timing>)로 나간다 (exportPptx.ts animTiming) */
export type AnimKind = "appear" | "fade" | "fly" | "wipe" | "zoom" | "float" | "pulse" | "spin" | "grow" | "teeter" | "disappear" | "fade-out" | "fly-out" | "zoom-out"
	| "path-line" | "path-arc" | "path-turn" | "path-circle" | "path-loop" | "path-custom";
/** 효과 갈래 — PowerPoint presetClass 이름 그대로 (나타내기 · 강조 · 끝내기 · 이동 경로) */
export type AnimClass = "entr" | "emph" | "exit" | "path";
export type AnimStart = "click" | "with" | "after";
export type AnimDir = "bottom" | "top" | "left" | "right";
/** one 하나의 개체로 · p 단락별로 */
export type AnimBy = "one" | "p";
/** path — 이동 경로 (쪽 비율, 「M0,0L0,0.25」) · trigger — 누르면 이 효과가 도는 개체의 data-name 또는 id */
export interface Anim { kind: AnimKind; start: AnimStart; dur: number; delay: number; dir: AnimDir; order: number | null; by: AnimBy; path?: string; trigger?: string }
export const ANIM_GROUPS: Record<AnimClass, AnimKind[]> = {
	entr: ["appear", "fade", "fly", "wipe", "zoom", "float"],
	emph: ["pulse", "spin", "grow", "teeter"],
	exit: ["disappear", "fade-out", "fly-out", "zoom-out"],
	path: ["path-line", "path-arc", "path-turn", "path-circle", "path-loop", "path-custom"],
};
export const ANIMS: AnimKind[] = [...ANIM_GROUPS.entr, ...ANIM_GROUPS.emph, ...ANIM_GROUPS.exit, ...ANIM_GROUPS.path];
export const animClass = (k: AnimKind): AnimClass => (ANIM_GROUPS.emph.includes(k) ? "emph" : ANIM_GROUPS.exit.includes(k) ? "exit" : ANIM_GROUPS.path.includes(k) ? "path" : "entr");
/** PowerPoint 가 효과마다 처음 주는 재생 시간(초) — 나타내기 · 사라지기는 시간이 없다 */
export const ANIM_DUR: Record<AnimKind, number> = {
	appear: 0, fade: 0.5, fly: 0.5, wipe: 0.5, zoom: 0.5, float: 1,
	pulse: 0.5, spin: 2, grow: 2, teeter: 1,
	disappear: 0, "fade-out": 0.5, "fly-out": 0.5, "zoom-out": 0.5,
	"path-line": 2, "path-arc": 2, "path-turn": 2, "path-circle": 2, "path-loop": 2, "path-custom": 2,
};
/** 방향을 고를 수 있는 효과 */
const FOUR: AnimDir[] = ["bottom", "left", "right", "top"];
export const ANIM_DIRS: Partial<Record<AnimKind, AnimDir[]>> = { fly: FOUR, wipe: FOUR, "fly-out": FOUR };
/** 첫 효과의 낱 속성과 둘째부터의 묶음 속성 — 리본이 쓰고 지우는 것은 이것뿐이다 (edits.ts isAnimAttr) */
export const ANIM_ATTRS = ["data-anim", "data-anim-order", "data-anim-start", "data-anim-dur", "data-anim-delay", "data-anim-dir", "data-anim-by", "data-anim-path", "data-anim-trigger", "data-anim-more"];

/** 이동 경로 꼴 — 「M0,0L0,0.25」(쉼표로 x,y · 띄어쓰기 없음: data-anim-more 가 띄어쓰기로 값을 가른다) */
const PATH_RE = /^M-?[\d.]+,-?[\d.]+([LC](-?[\d.]+,-?[\d.]+)(,-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+)?)+$/;
/** 트리거 이름 — data-name · id 그대로. 띄어쓰기 · 「;」 · 「=」는 묶음 속성을 깨므로 받지 않는다 */
const TRIGGER_RE = /^[^\s;=]{1,80}$/;
/** 이동 경로 갤러리의 기본 꼴 — 쪽 높이에 대한 길이로 그려 쪽 비율(aspect = 너비/높이)로 바꾼다. rt.js pathPreset 과 같다.
 *  선은 아래로 · 호는 아래로 볼록 · 회전은 아래로 가다 오른쪽 · 도형은 원(시계 방향) · 루프는 한 바퀴 돌아 오른쪽으로 (PowerPoint 갤러리 첫 칸) */
export function pathPreset(kind: AnimKind, aspect = 16 / 9): string {
	const k = 0.5523, r = 0.12;
	const P: Record<string, number[][]> = {
		"path-line": [[0, 0], [0, 0.25]],
		"path-arc": [[0, 0], [0, 0.2, 0.3, 0.2, 0.3, 0]],
		"path-turn": [[0, 0], [0, 0.2, 0.05, 0.25, 0.2, 0.25]],
		"path-circle": [[0, 0], [k * r, 0, r, r - k * r, r, r], [r, r + k * r, k * r, 2 * r, 0, 2 * r], [-k * r, 2 * r, -r, r + k * r, -r, r], [-r, r - k * r, -k * r, 0, 0, 0]],
		"path-loop": [[0, 0], [0.2, 0, 0.22, 0.2, 0.1, 0.2], [-0.02, 0.2, 0, 0, 0.3, 0.05]],
	};
	const segs = P[kind] ?? P["path-line"];
	const f = (v: number, i: number) => String(Math.round((i % 2 ? v : v / aspect) * 10000) / 10000);
	return segs.map((s, i) => (i ? (s.length > 2 ? "C" : "L") : "M") + s.map(f).join(",")).join("");
}
/** 이동 경로 꼴 → 점 목록 [명령, 수...] — 쇼 · 내보내기 · 무대 그리기가 함께 쓴다 */
export function pathSegs(p: string): { c: "M" | "L" | "C"; v: number[] }[] {
	return [...p.matchAll(/([MLC])([-\d.,]+)/g)].map((m) => ({ c: m[1] as "M" | "L" | "C", v: m[2].split(",").map(Number) }));
}

/** 효과 하나 — get 은 이름(kind · order · start · dur · delay · dir · by) → 값 */
function animOne(get: (name: string) => string | null | undefined): Anim | null {
	const kind = get("kind") as AnimKind;
	if (!ANIMS.includes(kind)) return null;
	const num = (v: string | null | undefined, d: number) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) && n >= 0 ? n : d; };
	const start = get("start");
	const dir = get("dir") as AnimDir;
	const order = parseInt(get("order") ?? "", 10);
	const still = kind === "appear" || kind === "disappear";
	return {
		kind, start: start === "with" || start === "after" ? start : "click",
		dur: still ? 0 : num(get("dur"), ANIM_DUR[kind]), delay: num(get("delay"), 0),
		dir: ANIM_DIRS[kind]?.includes(dir) ? dir : "bottom", order: Number.isFinite(order) ? order : null,
		by: get("by") === "p" ? "p" : "one",
		...(ANIM_GROUPS.path.includes(kind) ? { path: PATH_RE.test(get("path") ?? "") ? get("path")! : pathPreset(kind) } : {}),
		...(TRIGGER_RE.test(get("trigger") ?? "") ? { trigger: get("trigger")! } : {}),
	};
}

/** 요소 속성 → 효과들 (첫 효과 · 묶음 속성의 효과 차례로). get 은 속성 읽기 (DOM · 뽑기 결과 어디서나 쓰게) */
export function animsOf(get: (name: string) => string | null | undefined): Anim[] {
	const first = animOne((k) => get(k === "kind" ? "data-anim" : `data-anim-${k}`));
	const more = (get("data-anim-more") || "").split(";").map((part) => {
		const kv = new Map(part.trim().split(/\s+/).map((t) => t.split("=") as [string, string]).filter((x) => x.length === 2));
		return animOne((k) => kv.get(k));
	});
	return [first, ...more].filter((a): a is Anim => !!a);
}

/** 요소의 첫 효과 (없으면 null) */
export const animOf = (get: (name: string) => string | null | undefined): Anim | null => animsOf(get)[0] ?? null;

/** 효과들 → 요소 속성 (없앨 것은 null). 기본값은 적지 않는다 — HTML 이 짧고 Claude 가 읽기 쉽다. rt.js animWrite 와 같다 */
export function animAttrs(list: Anim[]): Record<string, string | null> {
	const out: Record<string, string | null> = Object.fromEntries(ANIM_ATTRS.map((k) => [k, null]));
	const fields = (a: Anim) => ({
		kind: a.kind, order: a.order != null ? String(a.order) : null, start: a.start === "click" ? null : a.start,
		dur: a.kind === "appear" || a.kind === "disappear" || a.dur === ANIM_DUR[a.kind] ? null : String(a.dur),
		delay: a.delay ? String(a.delay) : null, dir: ANIM_DIRS[a.kind] && a.dir !== "bottom" ? a.dir : null, by: a.by === "p" ? "p" : null,
		path: animClass(a.kind) === "path" && a.path ? a.path : null, trigger: a.trigger || null,
	});
	if (!list.length) return out;
	for (const [k, v] of Object.entries(fields(list[0]))) out[k === "kind" ? "data-anim" : `data-anim-${k}`] = v;
	const more = list.slice(1).map((a) => Object.entries(fields(a)).filter(([, v]) => v != null).map(([k, v]) => `${k}=${v}`).join(" "));
	out["data-anim-more"] = more.length ? more.join("; ") : null;
	return out;
}

/** 효과 차례 — order 있는 것 먼저(작은 순), 같으면 · 없으면 문서 차례. 들어온 목록은 문서 차례여야 한다 */
export function animSort<T extends { anim: Anim }>(list: T[]): T[] {
	return list.map((x, i) => ({ x, i })).sort((a, b) => (a.x.anim.order ?? Infinity) - (b.x.anim.order ?? Infinity) || a.i - b.i).map((v) => v.x);
}

/** 쇼에서 한 번 누를 때 함께 나오는 묶음 — 클릭할 때가 새 묶음을 연다. 첫 효과가 클릭이 아니면 첫 묶음은 쪽이 뜨자마자 저절로 돈다(auto).
 *  at 은 묶음 시작에서 이 효과가 시작하는 때(초): 함께는 앞 효과와 같이, 다음에는 앞 효과가 끝난 뒤, 거기에 지연을 더한다.
 *  PowerPoint 와 같게 「다음에」는 바로 앞 효과가 아니라 지금까지 돈 것 중 가장 늦게 끝나는 때를 기다린다 */
export function animSteps<T extends { anim: Anim }>(sorted: T[]): { auto: boolean; steps: { item: T; at: number }[][] } {
	const steps: { item: T; at: number }[][] = [];
	let prev = 0, end = 0;
	for (const item of sorted) {
		const a = item.anim;
		let base: number;
		if (a.start === "click" || !steps.length) { steps.push([]); prev = 0; end = 0; base = 0; }
		else base = a.start === "with" ? prev : end;
		const at = base + a.delay;
		steps[steps.length - 1].push({ item, at });
		prev = base;
		// 「함께」의 기준은 지연을 뺀 앞 효과의 시작이다 — PowerPoint 도 지연은 그 효과에만 붙인다
		end = Math.max(end, at + a.dur);
	}
	return { auto: !!sorted.length && sorted[0].anim.start !== "click", steps };
}
/** 슬라이드 쇼 설정 (PowerPoint 「슬라이드 쇼 설정」 창) — 없는 값은 PowerPoint 기본값이다 (showSetup.ts)
 *  type        보기 형식: speaker 발표자가 진행(전체 화면) · window 웹 형식 창에서(앱 창 안) · kiosk 대화형 자동 진행(전체 화면 · 반복 · 누르기로 넘기지 않는다)
 *  loop        Esc 키를 누를 때까지 계속 실행 · noNarration 내레이션 없이 보기 · noAnimation 애니메이션 없이 보기
 *  range       슬라이드 범위 — {from, to} (1 부터) 또는 {custom: 쇼 재구성 이름}. 없으면 모두
 *  manual      화면 전환을 수동으로 — 「다음 시간 후」를 쓰지 않는다
 *  penColor · laserColor   쇼 중 펜 · 레이저 포인터 색 (#rrggbb) */
export interface ShowSettings {
	type?: "speaker" | "window" | "kiosk";
	loop?: boolean;
	noNarration?: boolean;
	noAnimation?: boolean;
	range?: { from: number; to: number } | { custom: string };
	manual?: boolean;
	penColor?: string;
	laserColor?: string;
}
/** 쇼 재구성 (PowerPoint 「슬라이드 쇼 재구성」) — 이름과 쪽 id 차례 */
export interface CustomShow { name: string; slides: string[] }
export interface Deck {
	format: string;
	title: string;
	size: { w: number; h: number };
	slides: SlideRef[];
	theme: string;
	source?: { kind: "new" | "pptx"; file?: string; pages?: number };
	/** 만들 때 쓴 템플릿 id (settings.templates) — 매 턴 그 템플릿의 스타일 규칙이 실린다. 가져온 PPTX 는 없다 */
	template?: string;
	/** 템플릿 편집용 덱 — 이 템플릿 id 의 레이아웃 · 마스터를 고치려고 앱 데이터 폴더(tpl-edit/<id>)에 둔 덱 (2026.12.03).
	 *  열면 슬라이드 마스터가 바로 뜨고 「템플릿에 저장」이 그 템플릿을 덮어쓴다. 최근 목록 · 처음 화면에는 올리지 않는다 (flows.ts editTemplateLayouts) */
	tplEdit?: string;
	/** 쪽 설정 — 이 덱의 쪽 여백(px). 없으면 템플릿 여백을 네 변에 똑같이 쓴다 (2026.11.26) */
	page?: { margin: Margins };
	/** 구역 (PowerPoint 「구역」) — 구역마다 이름과 첫 슬라이드 id. 다음 구역 앞까지가 한 구역이다 (sections.ts) · 2026.12.01 */
	sections?: Section[];
	/** 머리글/바닥글 — 「모두 적용」한 값 (headerFooter.ts) */
	hf?: HeaderFooter;
	/** 머리글/바닥글 「메모 및 유인물」 — 슬라이드 노트 · 유인물 인쇄에 쓴다 (headerFooter.ts NotesHF) · 2026.12.01 */
	hfNotes?: NotesHF;
	/** 슬라이드 시작 번호 (PowerPoint 「슬라이드 크기 › 사용자 지정」) — 첫 쪽의 번호. 없으면 1. PPTX presentation.xml 의 firstSlideNum (headerFooter.ts firstNumOf) · 2026.12.02 */
	firstNum?: number;
	/** 이 덱의 슬라이드 레이아웃 (「보기 › 슬라이드 마스터」에서 새로 만들기 · 이름 바꾸기 · 삭제 · 복제) — 차례 · 이름과, 고친 틀이면 그 파일 layouts/<id>.html.
	 *  없으면 기본 아홉 틀 (layouts.ts DeckLayout) · 2026.12.02 */
	layouts?: DeckLayout[];
	/** 슬라이드 마스터 파일 (layouts/master.html) — 개체 틀이 아닌 요소가 모든 쪽 뒤에 깔린다 (layer.ts) · 2026.12.02 */
	master?: string;
	/** 안내선 (PowerPoint 「안내선」) — 세로 안내선의 x · 가로 안내선의 y (쪽 px). 덱에 두어 팀원 · PPTX 가 같은 안내선을 본다 (grid.ts) · 2026.12.01 */
	guides?: { x: number[]; y: number[] };
	/** 슬라이드 쇼 설정 (PowerPoint 「슬라이드 쇼 설정」) · 2026.12.01 */
	show?: ShowSettings;
	/** 만들 방향 (2026.12.02) — "web" 이면 앱 화면 · HTML 로 보일 덱이라 Claude 가 라이브 요소 · CSS 움직임을 먼저 고른다(prompt.ts targetRules).
	 *  없으면 PowerPoint 편집 우선: 라이브 요소는 움직임 · 조작을 바랄 때만 */
	target?: "web";
	/** theme.css 의 템플릿 글자 위계 · 여백 배율 (템플릿 기준). 「디자인 › 슬라이드 크기」로 바꾼 덱만 적는다 (2026.12.04).
	 *  없으면 덱 크기의 짧은 변 비율(formats.ts fitTemplate). 템플릿을 다시 적용하면 걷는다 */
	tplK?: number;
	/** 쇼 재구성 — 이름 붙인 쪽 묶음. 쪽 id 로 가리켜 순서를 바꾸거나 쪽을 고쳐도 따라간다 · 2026.12.01 */
	customShows?: CustomShow[];
	/** 컴포넌트 — 원본은 components/<id>.html, 쪽 안의 인스턴스는 data-comp="<id>" (components.ts · 2026.12.03) */
	components?: CompRef[];
	created: string;
	/** 2026.11.27 부터 쓰지 않는다: 저장할 때마다 바뀌어 두 사람의 변경이 늘 겹쳤다. 옛 덱에 남은 값은 저장할 때 지운다 */
	updated?: string;
}

/** 쪽 여백 — 위 · 오른쪽 · 아래 · 왼쪽 (CSS padding 차례) */
export interface Margins { t: number; r: number; b: number; l: number }

/** 쪽 설정 구획 — 템플릿 구획 뒤에 둔다. 「이 덱에 적용」(rethemeCss)은 템플릿 구획만 갈아 끼우므로 쪽 설정이 남는다 */
const PAGE_START = "/* @page start";
const PAGE_END = "/* @page end */";

/** theme.css 에 쪽 여백 변수(--margin-t · -r · -b · -l)를 쓴다. null 이면 구획을 걷는다 — 그때 Claude 에게는 var(--margin) 만 말한다(prompt.ts pageRules) */
export function repageCss(css: string, m: Margins | null) {
	const a = css.indexOf(PAGE_START), b = css.indexOf(PAGE_END);
	const rest = a >= 0 && b > a ? css.slice(0, a).replace(/\n+$/, "\n") + css.slice(b + PAGE_END.length).replace(/^\n+/, "\n") : css;
	if (!m) return rest;
	const block = `${PAGE_START} · 쪽 설정(제목 줄 「쪽 설정」)이 쓰는 구획. 여백은 거기서 바꾼다 */
:root { --margin-t: ${m.t}px; --margin-r: ${m.r}px; --margin-b: ${m.b}px; --margin-l: ${m.l}px; }
${PAGE_END}`;
	const e = rest.indexOf(TPL_END);
	if (e >= 0) { const at = e + TPL_END.length; return rest.slice(0, at) + "\n\n" + block + rest.slice(at); }
	const root = /:root\s*\{[^}]*\}/.exec(rest);
	if (root) { const at = root.index + root[0].length; return rest.slice(0, at) + "\n\n" + block + rest.slice(at); }
	return block + "\n\n" + rest;
}

export const newId = () => "s" + Math.random().toString(36).slice(2, 8);

export async function readDeck(dir: string): Promise<Deck> {
	const d = JSON.parse(await api.readText(dir, "deck.json"));
	return { size: { w: 1280, h: 720 }, theme: "theme.css", slides: [], ...d };
}

export async function writeDeck(dir: string, deck: Deck) {
	delete deck.updated;
	await api.writeText(dir, "deck.json", JSON.stringify(deck, null, 2) + "\n");
}

export function slideHtml(body: string, lang = "ko") {
	return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="../theme.css">
</head>
<body>
${body}
</body>
</html>
`;
}

const family = (f: string) => `"${f}", "Malgun Gothic", sans-serif`;

// 템플릿 구획 — theme.css 안에서 템플릿이 쓰는 곳. 「이 덱에 적용」은 이 구획만 갈아 끼운다 (rethemeCss).
// 2026.11.26 : 글자 위계(.t-*) · 제목 글꼴 · 보조 색 · 여백을 더하며 구획을 표시로 둘렀다. 전에는 :root 변수 여섯 개만 바꿨다
const TPL_START = "/* @template start";
const TPL_END = "/* @template end */";

/** 템플릿 구획 — :root 변수와 글자 위계 클래스. 쪽은 색 · 글꼴 · 크기를 이 이름으로만 쓴다 */
export function templateBlock(sh: Template) {
	const s = sh.scale;
	const step = (l: keyof Template["scale"], extra: string) =>
		`.t-${l} { font-size: var(--fs-${l}); font-weight: var(--fw-${l}); ${extra} }`;
	return `${TPL_START} 「${sh.name.replace(/\*\//g, "")}」 · 설정 › 템플릿이 쓰는 구획. 고치려면 템플릿을 바꾸고 「이 덱에 적용」 */
:root {
	--ink: ${sh.ink};
	--paper: ${sh.paper};
	--accent: ${sh.accent};
${sh.palette.map((c, i) => `\t--c${i + 1}: ${c};\n`).join("")}	--muted: color-mix(in srgb, var(--ink) 60%, var(--paper));
	--line: color-mix(in srgb, var(--ink) 14%, var(--paper));
	--soft: color-mix(in srgb, var(--ink) 5%, var(--paper));
	--radius: ${sh.radius}px;
	--stroke: ${sh.stroke}px;
	--margin: ${sh.margin}px;
	--font: ${family(sh.font)};
	--font-head: ${sh.headFont.trim() ? family(sh.headFont.trim()) : "var(--font)"};
${(Object.keys(s) as (keyof Template["scale"])[]).map((l) => `\t--fs-${l}: ${s[l].size}px; --fw-${l}: ${s[l].weight};\n`).join("")}}
${step("display", "font-family: var(--font-head); line-height: 1.15; letter-spacing: -0.02em;")}
${step("title", "font-family: var(--font-head); line-height: 1.2; letter-spacing: -0.01em;")}
${step("subtitle", "font-family: var(--font-head); line-height: 1.3;")}
${step("body", "line-height: 1.45;")}
${step("caption", "line-height: 1.4; color: var(--muted);")}
${TPL_END}`;
}

export function themeCss(sh: Template, size = { w: 1280, h: 720 }) {
	return `/* 모든 쪽이 함께 쓰는 서식. 색 · 글꼴 · 글자 크기는 변수와 .t-* 클래스로만 쓴다 — 바꾸면 모든 쪽이 따라 바뀐다. */
@font-face { font-family: "Pretendard"; src: url("assets/fonts/PretendardVariable.woff2") format("woff2"); font-weight: 45 920; }

${templateBlock(sh)}

html, body { margin: 0; padding: 0; background: var(--paper); }
* { box-sizing: border-box; }

.slide {
	position: relative;
	width: ${size.w}px;
	height: ${size.h}px;
	overflow: hidden;
	background: var(--paper);
	color: var(--ink);
	font-family: var(--font);
	font-size: 24px;
	line-height: 1.45;
	word-break: keep-all;
}
.slide h1, .slide h2, .slide h3, .slide p { margin: 0; }
`;
}

/** 덱의 theme.css 에서 템플릿 구획만 갈아 끼운다 — 쪽마다 쓴 클래스 · 글자 틀 같은 나머지 서식은 그대로 둔다.
 *  구획 표시가 없는 옛 덱은 첫 :root 규칙 바로 뒤에 구획을 넣는다. 같은 :root 라 뒤에 온 구획의 값이 이긴다 —
 *  옛 :root 를 지우지 않는 것은 Claude 가 거기 더해 둔 변수를 살리려고 */
export function rethemeCss(css: string, tpl: Template) {
	const block = templateBlock(tpl);
	const a = css.indexOf(TPL_START), b = css.indexOf(TPL_END);
	if (a >= 0 && b > a) return css.slice(0, a) + block + css.slice(b + TPL_END.length);
	const root = /:root\s*\{[^}]*\}/.exec(css);
	if (root) return css.slice(0, root.index + root[0].length) + "\n\n" + block + css.slice(root.index + root[0].length);
	return block + "\n\n" + css;
}

/** theme.css 의 :root 변수 → 템플릿 값. 「지금 덱에서 가져오기」가 쓴다 — 가져온 PPTX 의 글꼴 · 색을 템플릿으로 남겨 다음 덱에 다시 쓰려고.
 *  색 칸이 #RRGGBB 만 받으므로 그 꼴이 아닌 값(color-mix · rgb)은 건너뛴다. 같은 변수가 여러 번 있으면 뒤의 것(템플릿 구획)이 이긴다 */
export function themeVars(css: string): Partial<Template> {
	const get = (k: string) => [...css.matchAll(new RegExp(`(?<![\\w-])${k}\\s*:\\s*([^;]+);`, "g"))].pop()?.[1].trim();
	const hex = (v?: string) => {
		if (!v) return undefined;
		if (/^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase();
		if (/^#[0-9a-f]{3}$/i.test(v)) return ("#" + [...v.slice(1)].map((c) => c + c).join("")).toUpperCase();
		return undefined;
	};
	const num = (v?: string) => (v && !isNaN(parseFloat(v)) ? parseFloat(v) : undefined);
	const first = (v?: string) => (v && !v.startsWith("var(") ? v.split(",")[0].trim().replace(/^["']|["']$/g, "") : undefined);
	const palette = Array.from({ length: 6 }, (_, i) => hex(get(`--c${i + 1}`))).filter((c): c is string => !!c);
	const scale: Partial<Template["scale"]> = {};
	for (const l of ["display", "title", "subtitle", "body", "caption"] as const) {
		const size = num(get(`--fs-${l}`)), weight = num(get(`--fw-${l}`));
		if (size) scale[l] = { size, weight: weight || 400 };
	}
	const out: Partial<Template> = {
		ink: hex(get("--ink")), paper: hex(get("--paper")), accent: hex(get("--accent")),
		radius: num(get("--radius")), stroke: num(get("--stroke")), margin: num(get("--margin")),
		font: first(get("--font")), headFont: first(get("--font-head")),
		palette: palette.length ? palette : undefined,
		scale: Object.keys(scale).length === 5 ? (scale as Template["scale"]) : undefined,
	};
	return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== ""));
}

/** 빈 프로젝트를 만든다. 첫 쪽은 표지 하나. 템플릿을 주지 않으면 기본 템플릿.
 *  2026.12.03 : 템플릿에 시작 쪽들(starter)이 있으면 그 쪽들로 시작한다 — 포트폴리오 샘플처럼 배치를 잡아 둔 템플릿 (starters.ts) */
/** 제목 슬라이드 틀로 지은 표지 — 제목 개체 틀에 덱 제목을 넣는다. 다른 개체 틀은 비운 채(안내 글만) 둔다 */
export function coverFromLayout(section: string, title: string) {
	return section.replace(/(<[^>]*\sdata-ph="title"[^>]*>)\s*(<\/)/, (_, open: string, close: string) => `${open}${escapeHtml(title)}${close}`);
}

/** opts.size 는 새 덱 만들기에서 고른 쪽 크기 (formats.ts · 2026.12.04). 템플릿이 같은 비율의 크기를 정해 두었으면 그 크기를 그대로 쓴다:
 *  시작 쪽이 그 크기의 px 로 놓여 있다(A4 이력서 794×1123). 크기를 주지 않으면 템플릿 크기, 그것도 없으면 1280×720.
 *  템플릿은 그 크기에 맞춰 글자 크기 · 여백을 고쳐 쓴다(fitTemplate). title 이 비면 표지의 제목 자리를 비워 두고, 첫 요청에서 Claude 가 짓는다 (prompt.ts deckOutline)
 *  opts.target 은 처음 화면에서 고른 만들 방향, 없으면 설정의 기본값 */
export async function createDeck(dir: string, title: string, s: Settings, template?: string, opts: { size?: { w: number; h: number }; target?: DeckTarget } = {}): Promise<Deck> {
	const picked = templateOf(s, template);
	const want = opts.size;
	const size = want && !(picked.size && sameRatio(picked.size, want)) ? want : picked.size ?? want ?? { w: 1280, h: 720 };
	const tpl = fitTemplate(picked, size);
	// 만들 방향 (2026.12.04): 처음 화면에서 고른 것, 없으면 설정의 기본값. deck.json 에는 web 일 때만 적는다(없으면 PowerPoint 편집 우선)
	const aim = (opts.target ?? s.target) === "web" ? { target: "web" as const } : {};
	// 원본 그대로 들인 템플릿 — 보관해 둔 PPTX 를 가져오기와 같은 길로 들여 원본 쪽 · 배치 · 그림을 그대로 쓴다 (2026.12.03).
	// 보관 파일이 없으면(지웠거나 다른 PC 에서 옮겨 온 설정) 아래 보통 길로 만든다
	if (tpl.original) {
		const src = join((await api.paths()).data, tpl.original);
		const bytes = await api.absReadBytes(src).then((b) => new Uint8Array(b), () => null);
		if (bytes) {
			const { importPptx } = await import("./importPptx");
			const { deck } = await importPptx(bytes, src, dir, title, s, () => {}, { asLayouts: true });
			deck.template = tpl.id;
			if (aim.target) deck.target = aim.target;
			await writeDeck(dir, deck);
			return deck;
		}
	}
	await api.vcsInit(dir);
	const id = newId();
	const starter = tpl.starter?.length ? tpl.starter.map((p) => ({ ...p, id: newId() })) : null;
	// 템플릿이 제목 슬라이드 틀을 고쳤으면 표지를 그 틀로 짓고 제목 자리에 덱 제목을 넣는다 (2026.12.03).
	//   전에는 늘 기본 표지(가운데 큰 제목)라, 마스터 보기에서 고친 제목 틀이 새 덱 첫 쪽에 보이지 않아 템플릿 저장이 안 된 것처럼 보였다 (사용자)
	// 2026.12.04 : 제목이 아직 없거나 가로 16:9 가 아니면 제목 슬라이드 틀로 짓는다. 요청 글을 제목 자리에 넣지 않고(사용자),
	//   아래 기본 표지(64px · 좌우 120px)는 1280×720 에만 맞아 세로 · 카드뉴스에서 넘쳤다. 틀은 쪽 % 와 테마 글자 크기를 쓴다
	const wide = size.w === 1280 && size.h === 720;
	const layouts: DeckLayout[] = (tpl.layoutList ?? []).flatMap((l) => {
		const hasFile = !!tpl.layouts?.[l.id];
		return hasFile || isBuiltIn(l.id) ? [{ ...l, ...(hasFile ? { file: layoutFile(l.id) } : {}) }] : [];
	});
	const titleLayout = tpl.layouts?.title;
	const cover = starter ? null
		: titleLayout ? coverFromLayout(layouts.some((l) => l.id === "title" && l.file) ? placeholdersOnly(titleLayout) : titleLayout, title)
		: !title || !wide ? coverFromLayout(layoutHtml("title", (n) => tNow((PH_PROMPT[n] ?? "phBody") as Key)), title)
		: null;
	const deck: Deck = {
		format: FORMAT,
		title,
		size: { w: size.w, h: size.h },
		slides: starter ? starter.map((p) => ({ id: p.id, file: `slides/${p.id}.html`, title: p.title })) : [{ id, file: `slides/${id}.html`, title, ...(cover ? { layout: "title" } : {}) }],
		theme: "theme.css",
		source: { kind: "new" },
		template: tpl.id,
		created: new Date().toISOString(),
		...aim,
	};
	await embedFont(dir);
	await api.writeText(dir, "theme.css", themeCss(tpl, size));
	if (starter) for (const p of starter) await api.writeText(dir, `slides/${p.id}.html`, slideHtml(p.html, s.lang));
	else if (cover) await api.writeText(dir, `slides/${id}.html`, slideHtml(cover, s.lang));
	else await api.writeText(dir, `slides/${id}.html`, slideHtml(`<section class="slide" style="display:flex;flex-direction:column;justify-content:center;padding:0 120px">
	<h1 style="font-size:64px;font-weight:700;letter-spacing:-0.02em">${escapeHtml(title)}</h1>
</section>`, s.lang));
	// 명시한 틀의 디자인을 덱에 복사해 설정을 지우거나 공유해도 유지한다. 장식은 레이아웃 층에 한 번만 둔다.
	for (const l of layouts) if (l.file) await api.writeText(dir, l.file, slideHtml(tpl.layouts![l.id]!, s.lang));
	if (layouts.length) deck.layouts = layouts;
	if (tpl.master) {
		await api.writeText(dir, MASTER_FILE, slideHtml(tpl.master, s.lang));
		deck.master = MASTER_FILE;
	}
	await writeDeck(dir, deck);
	return deck;
}

// 샘플 덱을 여러 개 깔 때 2MB 글꼴을 덱마다 다시 받지 않게 한 번만 읽는다
let fontBytes: Promise<Uint8Array> | null = null;
export async function embedFont(dir: string) {
	if (await api.exists(dir, "assets/fonts/PretendardVariable.woff2")) return;
	fontBytes ??= fetch(fontUrl).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b));
	const buf = await fontBytes.catch((e) => { fontBytes = null; throw e; });
	await api.writeBytes(dir, "assets/fonts/PretendardVariable.woff2", buf); // 2026.11.30 : 2MB 글꼴을 base64 로 바꾸지 않고 바이트 그대로
}

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** 폴더 이름으로 쓸 수 있게 다듬는다. */
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "deck";
