// 리본 · 미니 도구 모음 — PowerPoint 와 같은 두 자리. 리본은 무대 맨 위에 늘 붙어 있고(접으면 탭만), 미니 도구 모음은 고른 요소 곁에 선다.
// 슬라이드 창(rt.js)에 cmd 로 시키고, 고른 것의 서식은 sel 로 받는다. 고친 것은 rt.js 가 patch · append … 로 돌려보내
// 무대(Workspace.tsx Stage)가 원본 HTML 에 되쓴다 — 손 편집과 같은 길이라 Ctrl+Z · 판에 그대로 들어간다.
//
// 목차
//   SelInfo       rt.js 가 알려 주는 고른 것의 서식
//   useRibbon     리본 접힘 · 고른 탭 (이 PC 에 기억)
//   FormatBar     미니 도구 모음 — 고른 요소 곁 한 줄. 요소 위에 둘 자리가 있으면 위, 없으면 아래. 무대 밖으로 나가지 않게 당긴다
//     Quick       글자 크기 · 굵게 · 기울임 · 밑줄 · 글꼴 색 · 가로 맞춤 · 채우기 (고른 것에 닿는 것만) · 요청에 넣기
//   Ribbon        무대 맨 위 리본 — PowerPoint 탭 차례 그대로: 홈 · 삽입 · 그리기 · 디자인 · 전환 · 슬라이드 쇼 · 검토 · 보기
//                 + 고르면 도형 서식 · 표를 고르면 표. 펼침 · 접힘 두 상태, 접혀 있으면 탭을 눌러 잠깐 연다
//                 그리기 · 디자인 · 전환 · 슬라이드 쇼 · 검토 · 보기는 RibbonTabs.tsx (이 파일은 고른 것의 서식을 다루는 탭)
//   Grp · Big · Field   묶음(이름은 아래 · 좁아도 묶음째 접힌다) · 큰 단추(그림 위 · 이름 아래) · 값 칸(Enter 입힘 · Esc 되돌림)
//     HomeTab     클립보드(붙여넣기 · 잘라내기 · 복사 · 서식 복사) · 슬라이드(새 슬라이드 · 레이아웃 · 다시 설정 · 구역 · 삭제)
//                 · 글꼴(두 줄: 이름 · 크기 · 크게 · 작게 · 서식 지우기 / 굵게 … 취소선 · 문자 간격 · 대/소문자 · 강조 색 · 글꼴 색)
//                 · 단락(두 줄: 글머리 기호 · 번호 · 수준 · 줄 간격 · 텍스트 방향 / 가로 맞춤 · 단 · 텍스트 맞춤) · 그리기(도형 · 정렬 · 채우기 · 윤곽선 · 효과 · 복제 · 삭제)
//                 · 편집(찾기 · 바꾸기 · 선택)
//                 글꼴 · 크기 · 간격 · 대소문자 · 색 · 강조 색은 글자를 골라 두었으면 그 글자에만 (rt.js textStyle)
//     FontList    찾기 칸이 붙은 글꼴 목록
//     InsertTab   새 슬라이드 · 표(칸 고르기) · 그림 · 도형 · 링크 · 글상자 · 머리글/바닥글 · 슬라이드 번호 · 날짜 및 시간 · 기호
//     ShapeTab    채우기 · 윤곽선(색 · 두께 · 대시) · 그림자 · 모서리 · 투명도 · 텍스트 상자(자동 맞춤 · 텍스트 방향 · 여백 · 단) · 정렬 · 맞춤 · 크기(cm)
//                 · 레이아웃 · 컴포넌트(FigmaGrp: 자동 레이아웃 · 컴포넌트 만들기 · 반영 · 되돌리기 · 분리 · 2026.12.04)
//                 · 도형 편집(EditShapePop: 도형 모양 변경 · 점 편집) · 회전(흐름 배치 요소도 · info.turn)
//     TextDirBtn · ColumnsPop · InsetPop   텍스트 방향 · 단 · 텍스트 상자 여백 — 홈 › 단락과 도형 서식 › 텍스트 상자가 함께 쓴다 (2026.12.02)
//     ZoomTab     확대/축소를 고르면 「그림 서식」 대신 — 이미지 변경 · 확대/축소로 돌아가기 · 확대/축소 배경 · 기간 · 테두리 · 효과 · 정렬 · 크기 (2026.12.02)
//     표          테이블 디자인 · 레이아웃 두 탭 — TableTabs.tsx (2026.12.01 한 탭에서 PowerPoint 와 같은 두 탭으로 나눴다)
//     차트 디자인   차트를 고르면 선다 — ChartTab.tsx (2026.12.01)
//   Pop           단추 아래로 여는 작은 판: 색 · 표 칸 · 도형 · 기호가 함께 쓴다 (big 이면 큰 단추로)
//   ColorPop      색 고르기 — 테마 색(덱 theme.css 변수) · 표준 색 · 없음 · 다른 색
//   insertImage   그림 파일을 assets/ 에 복사하고 쪽 가운데에 넣는다
//
// 글을 고치는 중에도 쓰는 단추(굵게 · 색 · 기호 …)는 누를 때 포커스를 뺏지 않는다(onMouseDown preventDefault).
// 뺏으면 고치던 글이 끝나 고른 글자가 풀리고, 고른 글자에만 입히는 굵게 · 색이 글 전체로 간다.
//
// 2026.11.27 : 한 줄에 모은 도구를 탭으로 나눴다. PowerPoint 를 쓰던 사람이 찾는 자리(홈의 글꼴 · 단락, 도형 서식의 크기)에 둔다
// 2026.11.30 : 리본을 걷고 고른 요소 곁 띠 · 도구 띠의 「삽입」 상자로 옮겼다가 같은 날 되돌렸다 (사용자 결정 · PowerPoint 기능을 그대로 옮겨 온다).
//   도구는 무대 맨 위 리본 한 자리에 고정하고, 상태는 펼침 · 접힘 둘만 둔다(숨김 없음 · 여닫는 단추가 갈라지지 않는다).
//   접기 · 펴기는 PowerPoint 와 같다 — 탭 두 번 누르기 · Ctrl+F1 · 탭 줄 오른쪽 끝 단추. 고른 요소 곁에는 PowerPoint 의 미니 도구 모음만 남긴다
// 2026.11.30 : PowerPoint 를 대신하는 것이 목표다(사용자 결정) — 탭 · 묶음 · 큰 단추 자리를 PowerPoint 와 같게 두고, 묶음 이름을 아래에 쓴다.
//   탭은 기능이 들어올 때 세운다(녹음/녹화는 아직). 무엇이 남았는지는 design/파워포인트 이식/리본 이식 계획.md
// 2026.12.01 : 그림을 고르면 「도형 서식」 대신 「그림 서식」이 선다 (PowerPoint 와 같다 · PictureTab)
// 2026.12.01 : 「애니메이션」 탭을 세웠다 — 나타내기 효과 여섯 · 효과 옵션(방향) · 타이밍 · 차례 (RibbonTabs AnimationsTab)
import { open } from "@tauri-apps/plugin-dialog";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { api, deckUrl } from "../lib/api";
import { IMAGE_EXT } from "../lib/attach";
import type { ChartSpec } from "../lib/chart";
import { type Anim, slideSize } from "../lib/deck";
import { fontIndex } from "../lib/fonts";
import { parseLen } from "../lib/units";
import type { TblDir, TblInfo } from "../lib/tableStyle";
import { appCmd } from "../lib/appCmd";
import { tell } from "../lib/frames";
import { type Key, useT } from "../lib/i18n";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";
import { type MenuItem, openMenu, under } from "./ContextMenu";
import { LINE_HEIGHTS, MARKS, nextSize, SIZES, SPACINGS, STD, THEME } from "../lib/textMenu";
import { LayoutThumb, useDeckLayouts } from "./SlideMaster";
import { EqEditor, useEq } from "./Equation";
import { BgRemoveDialog, usePicBg } from "./PicTools";
import { InkMath } from "./InkMath";
import { useFind } from "./Find";
import { useZoomKind, zoomBackground, zoomChangeImage, zoomResetImage } from "./Zoom";
import { type ZoomKind, ZOOM_SEC, zoomPicKind } from "../lib/zoom";
import { sectionItems } from "./Sections";
import { ChartInsert, ChartTab } from "./ChartTab";
import { AddinsTab } from "./Extensions";
import { remote } from "../lib/transport";
import { IconPop } from "./InkTools";
import { compAct, CompInsert, compItems, SameChip, SelChips } from "./CompMenu";
import { pollHtml } from "../lib/polls";
import { type ObjRow, useSelPane } from "./SelPane";
import { useFmtPane } from "./FmtPane";
import { AnimationsTab, DesignTab, DrawTab, PlaybackTab, ReviewTab, ShowTab, TransitionsTab, ViewTab } from "./RibbonTabs";
import { TableDesignTab, TableLayoutTab, TEXT_DIRS } from "./TableTabs";
import { HScroll } from "./HScroll";
import { useGlide } from "../lib/glide";
import { openTalk, PanelIcon, useTalkFold } from "./talkFold";
import { pickedIds } from "../lib/railSel";

export interface SelInfo {
	tag: string;
	/** 고른 것이 든 컴포넌트 인스턴스의 id (rt.js · components.ts). 여러 개를 골랐으면 null */
	comp?: string | null;
	/** 이 쪽에서 더 고를 수 있는 같은 부품 수 (rt.js sameOf · 미니 도구 모음 「같은 것 n」) */
	same?: number;
	/** 고른 것이 든 투표 상자의 id (rt.js 투표 · polls.ts) */
	poll?: string | null;
	/** 그 투표의 결과를 숨겨 두었나 (data-poll-hide) */
	pollHide?: boolean;
	/** 여러 덩이를 품은 상자 (두 번 누르기 · Enter 로 안으로) · 안쪽 덩이 (Esc 로 밖으로) — rt.js compound · unitUp */
	inside?: boolean;
	inner?: boolean;
	/** 계층 경로 — 쪽의 첫 개체부터 고른 개체까지 (상태 표시줄 경로 막대 · rt.js trailOf). 여러 개를 골랐으면 null */
	trail?: { path: number[]; name: ObjRow["name"] }[] | null;
	/** 고른 것의 자리(자식 번호 길) — 값 칸이 열릴 때 잡아 두는 대상 */
	target?: number[] | null;
	editing: boolean;
	/** 옮기기 · 크기 · 맞춤을 할 수 있다 (절대 위치 상자, 흐름 배치의 덩이 요소) */
	box: boolean;
	/** 절대 위치 상자 — 앞뒤 순서는 이것만. 흐름 요소의 순서를 바꾸면 겹침이 아니라 배치 차례가 바뀐다 */
	abs: boolean;
	/** flex 상자 — 글 세로 맞춤을 할 수 있다 */
	flex: boolean;
	image: boolean;
	/** 글자 크기 px (쪽 1px = 0.75pt) */
	size: number;
	/** 줄 간격 — 글자 크기의 배수 (normal 이면 null) */
	lh: number | null;
	bold: boolean;
	italic: boolean;
	underline: boolean;
	strike: boolean;
	/** 첫 글꼴 이름 */
	font: string;
	/** 문자 간격 pt */
	ls: number;
	/** text-transform */
	tt: string;
	/** 글머리 기호 · 번호 */
	list: "bu" | "num" | null;
	color: string | null;
	align: string;
	valign: string;
	fill: string | null;
	line: { hex: string | null; w: number } | null;
	dash: string | null;
	/** 상자의 그린 크기 px */
	w: number;
	h: number;
	radius: number;
	/** 모서리가 % 로 (알약 · 원) */
	round: boolean;
	shadow: boolean;
	/** 불투명도 % */
	opacity: number;
	/** 표 칸 안 */
	cell: boolean;
	/** 서식 복사 붓을 들고 있다 */
	painter: boolean;
	/** 글이 들어갈 자리가 있다 (기호 넣기) */
	text: boolean;
	/** 글자를 골랐다: 고치는 중 고른 글자, 또는 마치기 전에 골라 둔 글자 */
	ranged: boolean;
	/** 표 칸이 합쳐져 있다 (나누기) */
	merged: boolean;
	/** 모양 도형 이름 (data-shape) · 화살표 */
	geom: string | null;
	arrow: boolean;
	/** 화살표 · 선의 두 끝 촉 (rt.js headsOf) — 화살표가 아니면 null */
	heads: { begin: string; end: string; size: string } | null;
	/** 조절점: 모양 도형의 조절값(PowerPoint adj) · 네모의 모서리 반지름(radius, px)과 저마다의 끝. 하나를 골랐을 때만 (rt.js adjInfo · 2026.12.04) */
	adj?: { kind: string; a: number[]; max: number[] } | null;
	/** 바탕이 그라데이션 · 그림 · 질감이면 그 갈래 */
	fillKind: "gradient" | "picture" | "texture" | null;
	/** 도형 효과 (rt.js fxOf) — 네온 · 부드러운 가장자리(px) · 반사 · 입체 효과 · 3차원 회전(PowerPoint 미리 설정 이름) · 그림자(box-shadow 층) */
	fx: { glow: { r: number; color: string } | null; soft: number; reflect: string | null; bevel?: string | null; cam?: string | null; shadow: string | null } | null;
	/** 글자 효과 — 텍스트 그림자 · 텍스트 윤곽선 · 위/아래 첨자 */
	tshadow: boolean;
	tstroke: { w: number; hex: string | null } | null;
	script: "sup" | "sub" | null;
	/** 함께 고른 수 (Shift · Ctrl 누르기 · 범위 끌기 · Ctrl+A). 서식 띠에 보이는 값은 첫째 것 */
	count: number;
	/** 고른 것 가운데 잉크 획 수 — 「잉크를 수식으로」가 선다 (2026.12.02) */
	inks?: number;
	/** 그룹으로 묶을 수 있다 · 그룹을 풀 수 있다 */
	groupable: boolean;
	grouped: boolean;
	/** 자동 레이아웃 — 틀로 묶을 수 있다 · 고른 상자의 틀 값(flex · grid 면) · 자동 레이아웃으로 만든 틀이다 (rt.js frameSel · layoutOf) */
	framable?: boolean;
	layout?: Layout | null;
	frame?: boolean;
	/** 돌리기 전 상자의 왼쪽 위 (쪽 px) · 돌린 각도 0~359 · 뒤집기. turn 은 돌리고 뒤집을 수 있는가 (흐름 배치 요소도 · rt.js turnOf) */
	x: number;
	y: number;
	turn?: boolean;
	rot: number;
	flipH: boolean;
	flipV: boolean;
	/** 고른 것이 비디오 · 오디오면 그 재생 설정 (rt.js mediaOf) — 「재생」 탭이 선다 */
	media: { kind: "video" | "audio"; start: "click" | "auto"; loop: boolean; vol: number; hide: boolean } | null;
	/** 고른 것이 수식이면 그 식 원문 (data-eq) — 「삽입 › 수식」이 새로 넣지 않고 그 식을 고친다 */
	eq: string | null;
	/** 애니메이션 효과 (data-anim) — no 는 편집 화면의 차례 번호 (클릭 묶음 번호 · 저절로 도는 첫 묶음은 0) */
	anim: (Anim & { no: number; slot: number; count: number }) | null;
	/** 링크 — 도형 링크 · 마우스를 위로 가져갈 때(동작 설정) · 고른 글의 링크 주소. 대체 텍스트 · 장식용 (2026.12.01) */
	link?: string | null;
	linkHover?: string | null;
	textLink?: string | null;
	alt?: string;
	deco?: boolean;
	/** 고른 것이 확대/축소(data-zoom) 그림이면 — 「확대/축소」 서식 탭이 선다. id 는 가리키는 쪽 · ids 는 함께 고른 확대/축소들이 가리키는 쪽 (rt.js zoomOf · 2026.12.02) */
	zoom?: { kind: ZoomKind; id: string | null; ret: boolean; dur: number | null; src: string; ids: string[] } | null;
	/** 애니메이션 복사 중 (rt.js animPainter) */
	animPaint?: boolean;
	/** 고른 것이 차트(data-chart) 상자면 그 값 — 「차트 디자인」 탭이 선다 */
	chart: ChartSpec | null;
	/** 표(또는 그 칸)를 골랐을 때 — 「테이블 디자인 · 레이아웃」 탭이 보일 값 (rt.js tblInfo) */
	tbl: TblInfo | null;
	/** 그림 서식 (그림을 골랐을 때) — crop 은 [위, 오른쪽, 아래, 왼쪽] 원본에 대한 비율 · bright · contrast 는 -1~1 · ratio 는 원본 가로/세로.
	 *  recolor 는 강조색으로 다시 칠하기(accent1-dark …) · src 는 그림 주소 · orig/bg 는 배경 제거로 만든 그림의 원본 · 값 (PicTools.tsx) */
	pic: { crop: number[]; bright: number; contrast: number; gray: boolean; sat: number; sepia: boolean; blur: number; cropping: boolean; ratio: number;
		recolor: string | null; src: string; orig: string | null; bg: string | null } | null;
	/** 자동 맞춤 (data-fit) — shrink 넘칠 때 텍스트 크기 조정 · grow 도형을 텍스트 크기에 맞춤. fitScale 은 지금 줄인 비율 */
	fit: "shrink" | "grow" | null;
	fitScale: number;
	/** 텍스트 방향 (rt.js dirOf · 넷 밖의 세로쓰기면 null) · 단 (단을 달 글 덩이가 없으면 null) · 상자 안쪽 여백 [위, 오른쪽, 아래, 왼쪽] px (2026.12.02) */
	tdir?: TblDir | null;
	cols?: { n: number; gap: number } | null;
	pad?: number[];
	/** 점 편집 중 (rt.js pts) */
	pointEdit?: boolean;
}

type Tab = "home" | "insert" | "draw" | "design" | "transitions" | "animations" | "show" | "review" | "view" | "addins" | "shape" | "picture" | "zoom" | "table" | "tableLayout" | "chart" | "playback";
/** 늘 서는 탭 — PowerPoint 차례. 「파일」은 두지 않는다.
 *  2026.12.02 : 탭 줄 맨 왼쪽의 「파일」 단추(강조 색으로 칠한 메뉴)를 걷었다. 메뉴 8개 가운데 7개(처음 화면 · 내보내기 · PDF · 변경 기록 ·
 *  페이지 설정 · 폴더 · 옵션)가 바로 위 제목 줄에 이미 있었고, 저장이 없는 앱이라 PowerPoint 「파일」의 몫(저장 · 다른 이름으로 저장)도 없다.
 *  남은 하나인 인쇄는 내보내기 상자로 옮겼다. 덱 단위 일은 제목 줄, 리본은 슬라이드 안의 내용만 다룬다 */
/** 2026.12.01 : 「추가 기능」은 PowerPoint 처럼 보기 뒤에 선다. 협업 브라우저에는 없다: 추가 기능은 소유자 PC 에 깔린다 (Extensions.tsx) */
const MAIN: [Tab, Key][] = [["home", "rbHome"], ["insert", "rbInsert"], ["draw", "rbDraw"], ["design", "rbDesign"], ["transitions", "rbTransitions"], ["animations", "rbAnimations"], ["show", "slideShow"], ["review", "rbReview"], ["view", "rbView"], ...(remote ? [] : [["addins", "addins"] as [Tab, Key]])];
/** 슬라이드 창 하나를 고치는 탭 — 지난 판 · 이어 보기 · 비교 중에는 흐리게 둔다. 보기 · 쇼 · 검토는 그때도 쓴다(이어 보기에서 돌아오는 단추가 보기에 있다) */
const EDIT_TABS = new Set<Tab>(["home", "insert", "animations", "shape", "picture", "zoom", "table", "tableLayout", "chart", "playback"]);

const WEIGHTS = [1, 2, 3, 4, 6, 8];
// 가로 맞춤 — 홈 · 간단히가 함께 쓴다
const ALIGNS = [["left", "rbLeft", "M2.5 4h11M2.5 7h7M2.5 10h11M2.5 13h7"], ["center", "rbCenter", "M2.5 4h11M4.5 7h7M2.5 10h11M4.5 13h7"], ["right", "rbRight", "M2.5 4h11M6.5 7h7M2.5 10h11M6.5 13h7"], ["justify", "rbJustify", "M2.5 4h11M2.5 7h11M2.5 10h11M2.5 13h7"]] as const;
const RADII: [string, Key][] = [["0", "rbRadius0"], ["6px", "rbRadiusS"], ["16px", "rbRadiusM"], ["32px", "rbRadiusL"], ["9999px", "rbRadiusFull"]];
// 슬라이드에 자주 넣는 기호: 한글 문서에서 쓰는 원 번호 · 낫표 · 단위를 함께 둔다
const SYMBOLS = "• · ※ → ← ↑ ↓ ↔ ⇒ ▶ ▷ ◀ ■ □ ● ○ ◆ ◇ ▲ △ ★ ☆ ✓ ✔ ✗ ① ② ③ ④ ⑤ ⑥ ㉠ ㉡ ㉢ ± × ÷ ≠ ≤ ≥ ° ℃ ㎡ ㎞ … 「 」 『 』".split(" ");
// 도형 갤러리 — [넣을 것, 이름, 16×16 그림]. 모양 도형 이름은 PowerPoint 기본 도형 이름 그대로다 (rt.js GEOM · exportPptx GEOMS)
const SHAPE_SETS: [Key, [string, Key, string][]][] = [
	["rbShLines", [
		["line", "rbLine", "M2 8h12"],
		["arrow", "rbArrowLine", "M2 13L13 3M8 3h5v5"],
	]],
	["rbShBasic", [
		["rect", "rbRect", "M2 3.5h12v9H2z"],
		["round", "rbRound", "M5 3.5h6a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-3a3 3 0 0 1 3-3z"],
		["ellipse", "rbEllipse", "M8 3a6 5 0 1 1 0 10A6 5 0 1 1 8 3z"],
		["triangle", "rbTriangle", "M8 2.5l6 11H2z"],
		["rtTriangle", "rbRtTriangle", "M2.5 2.5v11h11z"],
		["diamond", "rbDiamond", "M8 2l6 6-6 6-6-6z"],
		["parallelogram", "rbParallelogram", "M5 3.5h9l-3 9H2z"],
		["trapezoid", "rbTrapezoid", "M5 3.5h6l3 9H2z"],
		["hexagon", "rbHexagon", "M2 8l3-5h6l3 5-3 5H5z"],
	]],
	["rbShArrows", [
		["rightArrow", "rbRightArrow", "M2 6h7V3l5 5-5 5v-3H2z"],
		["leftArrow", "rbLeftArrow", "M14 6H7V3L2 8l5 5v-3h7z"],
		["upArrow", "rbUpArrow", "M6 14V7H3l5-5 5 5h-3v7z"],
		["downArrow", "rbDownArrow", "M6 2v7H3l5 5 5-5h-3V2z"],
		["homePlate", "rbHomePlate", "M2 4h8l4 4-4 4H2z"],
		["chevron", "rbChevron", "M2 4h8l4 4-4 4H2l4-4z"],
	]],
];
/** 쪽 1px → cm (96px = 1in = 2.54cm) */
const CM = 2.54 / 96;
/** 리본 접힘 · 고른 탭 — 이 PC 에 기억한다. 처음에는 펼쳐 둔다 (PowerPoint 와 같다) */
const MINI_KEY = "decko.ribbonMini";
const TAB_KEY = "decko.ribbonTab";
export const useRibbon = create<{ mini: boolean; tab: Tab; setMini: (v: boolean) => void; setTab: (t: Tab) => void }>()((set) => ({
	mini: (() => { try { return localStorage.getItem(MINI_KEY) === "1"; } catch { return false; } })(),
	tab: (() => { try { const v = localStorage.getItem(TAB_KEY) as Tab; return v === "shape" || v === "picture" || v === "zoom" || MAIN.some(([k]) => k === v) ? v : "home"; } catch { return "home"; } })(),
	setMini: (mini) => {
		set({ mini });
		try { localStorage.setItem(MINI_KEY, mini ? "1" : "0"); } catch {}
	},
	setTab: (tab) => {
		set({ tab });
		// 표 탭은 기억하지 않는다: 표를 고를 때만 서는 탭이라 다음에 켤 때는 없을 때가 많다
		try { if (tab !== "table" && tab !== "tableLayout") localStorage.setItem(TAB_KEY, tab); } catch {}
	},
}));

/** 누를 때 포커스를 뺏지 않는다 — 슬라이드 창에서 고치던 글을 살린다 */
export const hold = (e: React.MouseEvent) => e.preventDefault();

export const Icon = ({ d, children }: { d?: string; children?: React.ReactNode }) => (
	<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>{d ? <path d={d} /> : children}</svg>
);
export const Caret = () => <svg className="caret" width="8" height="8" viewBox="0 0 8 8" aria-hidden><path d="M1.5 3l2.5 2.5L6.5 3" /></svg>;

/** 마지막으로 읽은 테마 변수 — 덱 id · 테마 파일 · css 가 바뀐 때(cssRev)가 같으면 다시 읽지 않는다 */
let varsMemo: { key: string; vars: Record<string, string> } | null = null;

/** 덱 theme.css 의 :root 변수 — 테마 색 칸을 덱 색으로 칠한다.
 *  2026.11.30 : 미니 도구 모음(FormatBar)은 고를 때마다 새로 떠서 그때마다 theme.css 를 다시 읽고 한 번 더 그렸다 (협업 브라우저에서는 호스트까지 왕복).
 *  css 가 바뀌지 않았으면 읽어 둔 것을 바로 쓴다. 띠가 떠 있는 동안 theme.css 가 바뀌면 이제 그 자리에서 다시 읽는다 */
export function useThemeVars() {
	const id = useDeck((s) => s.id);
	const theme = useDeck((s) => s.deck?.theme || "theme.css");
	const rev = useDeck((s) => s.cssRev);
	const key = `${id}|${theme}|${rev}`;
	const [vars, setVars] = useState<Record<string, string>>(() => (varsMemo?.key === key ? varsMemo.vars : {}));
	useEffect(() => {
		if (!id) return;
		if (varsMemo?.key === key) return setVars(varsMemo.vars);
		let on = true;
		fetch(deckUrl(id, theme) + "?t=" + Date.now()).then((r) => r.text()).then((css) => {
			// :root 가 여럿일 수 있다 — 옛 덱은 처음 :root 뒤에 템플릿 구획이 붙는다 (deck.rethemeCss). 뒤의 값이 이긴다
			const v: Record<string, string> = {};
			for (const root of css.matchAll(/:root\s*\{([^}]*)\}/g)) for (const m of root[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) v[m[1]] = m[2].trim();
			varsMemo = { key, vars: v };
			if (on) setVars(v);
		}, () => on && setVars({}));
		return () => { on = false; };
	}, [id, theme, key]);
	return vars;
}

/** 이 PC 에 깔린 글꼴 가족 이름: 웹뷰는 영어 가족 이름만 알아보므로 영어 이름이 있으면 그것을 쓴다 */
let familiesP: Promise<string[]> | null = null;
const families = () => (familiesP ||= fontIndex().then((faces) => {
	const s = new Set<string>();
	for (const f of faces) {
		const n = f.family.find((x) => /^[\x20-\x7e]+$/.test(x)) || f.family[0];
		if (n && !n.startsWith("@")) s.add(n);
	}
	return [...s].sort((a, b) => a.localeCompare(b));
}));
export const loadFonts = () => families();

/** 리본의 탭 · 미니 도구 모음이 함께 받는 것 */
export interface Ctx {
	t: ReturnType<typeof useT>;
	info: SelInfo | null;
	send: (cmd: string, v?: unknown) => void;
	vars: Record<string, string>;
	/** 마지막에 쓴 강조 색: 단추 아래 띠에 칠한다 */
	mark: string;
	setMark: (c: string) => void;
	/** 넣을 것을 들고 쪽에서 끌어 그린다 (글상자 · 도형). 미니 도구 모음에서는 넣지 않는다 */
	insert: (kind: string) => void;
	placing: string | null;
	win: React.MutableRefObject<Window | null>;
	/** 하나 썼다 — 접힌 리본에서 잠깐 연 도구면 들어간다 */
	onDone: () => void;
}

/** 미니 도구 모음이 놓일 무대 — 쪽의 무대 안 자리(left · top)와 배율, 무대 크기. 띠는 쪽(.sheet) 안에 그려 쪽과 함께 굴러간다 */
export interface Anchor { left: number; top: number; scale: number; w: number; h: number }

/** 미니 도구 모음 — PowerPoint 처럼 고른 요소 곁에 자주 쓰는 것만 한 줄. 전체 도구는 무대 맨 위 리본에 있다.
 *  2026.11.30 : 「더 보기」로 리본 전체를 요소 곁에 덧붙이던 것을 걷었다 — 리본을 무대 맨 위에 고정해 두므로 같은 도구가 두 자리에 설 까닭이 없다 */
export function FormatBar({ win, info, onAsk, at }: { win: React.MutableRefObject<Window | null>; info: SelInfo; onAsk?: () => void; at: Anchor }) {
	// 그리는 동안 적는다 — 값 칸의 효과(자식)가 부모의 효과보다 먼저 돌아, 효과에서 적으면 칸이 옛 대상을 본다
	selTarget = info.target ?? null;
	const t = useT();
	const vars = useThemeVars();
	const [mark, setMark] = useState("#FFFF00");
	const send = (cmd: string, v?: unknown) => cmdTo(win, cmd, v);
	const c: Ctx = { t, info, send, vars, mark, setMark, insert: () => {}, placing: null, win, onDone: () => {} };
	// 자리: 요소 위 → 아래 → (둘 다 모자라면) 요소 안 위쪽. 위는 쪽 안에 들 때만 쓴다 — 무대 여백으로 나가면 도구 띠(쪽 왼쪽 위)와 겹친다
	const rowRef = useRef<HTMLDivElement>(null);
	// tail: 끝 칩(SelChips · SameChip) 폭과 그 앞 틈. 칩은 고른 뒤 잠깐 있다가 서므로, 가운데 맞춤에서 빼야 칩이 설 때 띠 전체가 옆으로 밀리지 않는다 (2026.12.04)
	const [row, setRow] = useState({ w: 0, h: 0, tail: 0 });
	useLayoutEffect(() => {
		const ro = new ResizeObserver(() => {
			const r = rowRef.current;
			const tail = r ? [...r.querySelectorAll<HTMLElement>(":scope > .fb-comp, :scope > .fb-same")].reduce((n, el) => n + el.offsetWidth + 8, 0) : 0;
			setRow(r ? { w: r.offsetWidth, h: r.offsetHeight, tail } : { w: 0, h: 0, tail: 0 });
		});
		if (rowRef.current) ro.observe(rowRef.current);
		return () => ro.disconnect();
	}, []);
	const GAP = 10, EDGE = 8;
	const sy = info.y * at.scale, sb = (info.y + info.h) * at.scale;
	const minY = -at.top + EDGE, maxY = at.h - at.top - row.h - EDGE;
	const above = sy - GAP - row.h, below = sb + GAP;
	const y = above >= -EDGE ? above : below <= maxY ? below : Math.max(minY, Math.min(maxY, sy + GAP));
	// 2026.12.04 : 도형 왼쪽 끝에 붙으면 넓은 도형에서 도구가 한쪽으로 치우친다. 가로 가운데 위에 둔다
	const x = Math.max(-at.left + EDGE, Math.min(at.w - at.left - row.w - EDGE, (info.x + info.w / 2) * at.scale - (row.w - row.tail) / 2));
	// 색 · 목록 판은 아래로 열면 무대 끝에 잘릴 때 위로 연다
	const up = at.top + y + row.h + 300 > at.h;
	return (
		<div className={"ribbon fmtbar" + (up ? " up" : "")} role="toolbar" aria-label={t("rbMini")}
			style={{ left: x, top: y, visibility: row.w ? undefined : "hidden" }} onClick={(e) => e.stopPropagation()}>
			<div ref={rowRef} className="fb-row" style={{ maxWidth: at.w - EDGE * 2 }}>
				<Quick {...c} />
				{/* 2026.12.04 : 글자를 걷고 그림만 둔다. 이름은 풍선 도움말 (사용자: 「굳이 텍스트까지 필요 없거나」) */}
				{onAsk && (
					<button className="rb-ask" onClick={onAsk} title={`${t("askEl")} · ${t("askElHint")}`} aria-label={t("askEl")}>
						<Icon d="M3 3.5h10v7H7.5L4.5 13v-2.5H3z" />
					</button>
				)}
				{/* 고른 것이 무엇과 이어져 있는지: 컴포넌트 ◇ · 같은 것 수 (CompMenu.tsx · 2026.12.03). 맨 끝에 두어 서고 걷혀도 앞의 단추 자리가 움직이지 않는다 */}
				<SelChips win={win} info={info} />
				<SameChip win={win} info={info} />
			</div>
		</div>
	);
}

/** 리본 — 무대 맨 위에 붙어 있다. 홈 · 삽입은 늘, 도형 서식은 무언가 골랐을 때, 표는 표를 골랐을 때 선다.
 *  상태는 펼침 · 접힘(탭만) 둘뿐이고 숨기지 않는다. 접기 · 펴기는 PowerPoint 와 같다: 탭 두 번 누르기 · Ctrl+F1 · 탭 줄 오른쪽 끝 단추.
 *  접혀 있을 때 탭을 누르면 도구가 슬라이드 위로 잠깐 내려오고, 하나 쓰거나 밖을 누르거나 Esc 면 다시 들어간다.
 *  off: 지난 판 보기 · 이어 보기 · 비교 중 — 고칠 슬라이드 창이 하나로 정해지지 않아 도구를 흐리게 둔다 */
// 2026.12.01 : memo — 리본은 무대 맨 위에 늘 붙어 있어, 창 · 칸 크기를 끄는 동안(틀마다) · 쪽 파일이 바뀔 때마다 무대와 함께 열린 탭 전체(단추 60여 개)가 다시 그려졌다. 받는 것은 그대로다
export const Ribbon = memo(function Ribbon({ win, info, placing, off }: { win: React.MutableRefObject<Window | null>; info: SelInfo | null; placing: string | null; off: boolean }) {
	selTarget = info?.target ?? null;
	const t = useT();
	const tool = useDeck((s) => s.tool);
	const setTool = useDeck((s) => s.setTool);
	const saved = useRibbon((s) => s.tab);
	const setTab = useRibbon((s) => s.setTab);
	const mini = useRibbon((s) => s.mini);
	const setMini = useRibbon((s) => s.setMini);
	const talkFolded = useTalkFold((s) => s.folded);
	const vars = useThemeVars();
	const [mark, setMark] = useState("#FFFF00");
	const [peek, setPeek] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const open = !mini || peek;
	// 접고 펴는 동안 도구 줄 높이가 미끄러진다. 접을 때는 줄어드는 동안 도구를 남겨 둔다 (app.css .rb-body · glide.ts)
	const glide = useGlide(String(mini));
	const closing = glide && !open;
	// 접힌 리본에서 잠깐 연 도구는 하나 쓰면 들어간다 (PowerPoint 와 같다). 펼친 리본은 그대로
	const done = () => { if (useRibbon.getState().mini) setPeek(false); };
	const raw = (cmd: string, v?: unknown) => cmdTo(win, cmd, v);
	const send = (cmd: string, v?: unknown) => { raw(cmd, v); done(); };
	/** 넣기 — 긋는 도구였으면 고르기로 돌린다 (모드가 먼저 가야 슬라이드 창이 명령을 받는다) */
	const insert = (kind: string) => {
		if (tool !== "select") setTool("select");
		raw("place", placing === kind ? null : kind);
		done();
	};
	const inTable = !!info?.cell || info?.tag === "table";
	// 2026.12.02 : 확대/축소를 고르면 「그림 서식」 대신 「확대/축소」 탭이 선다 (PowerPoint 와 같다 · ZoomTab)
	const tabs: [Tab, Key][] = [...MAIN, ...(info ? [info.zoom ? ["zoom", "rbZoomFmt"] as [Tab, Key] : info.image ? ["picture", "rbPicFmt"] as [Tab, Key] : ["shape", "rbShapeFmt"] as [Tab, Key]] : []), ...(inTable ? [["table", "rbTblDesign"] as [Tab, Key], ["tableLayout", "rbTblLayout"] as [Tab, Key]] : []), ...(info?.chart ? [["chart", "rbChartDesign"] as [Tab, Key]] : []), ...(info?.media ? [["playback", "rbPlayback"] as [Tab, Key]] : [])];
	// 서식 탭을 보다가 그림 ↔ 도형으로 고른 것이 바뀌면 그 짝 탭으로 (PowerPoint 와 같다)
	// 확대/축소 ↔ 그림 · 도형도 그 짝 탭으로 (셋 다 「고른 것의 서식」 자리다)
	const fmt: Tab | null = info ? (info.zoom ? "zoom" : info.image ? "picture" : "shape") : null;
	const want: Tab = fmt && (saved === "shape" || saved === "picture" || saved === "zoom") ? fmt : saved;
	const tab: Tab = tabs.some(([k]) => k === want) ? want : "home";
	const c: Ctx = { t, info, send, vars, mark, setMark, insert, placing, win, onDone: done };
	const dim = off && EDIT_TABS.has(tab);
	// 잠깐 연 도구 — 밖을 누르거나 Esc 면 들어간다. 도구 안의 판(색 · 표 칸 · 기호)이 열려 있으면 Esc 는 그 판이 먼저 받는다
	useEffect(() => {
		if (!peek) return;
		const k = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".ctxmenu")) setPeek(false); };
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !ref.current?.querySelector(".rb-menu")) setPeek(false); };
		addEventListener("mousedown", k);
		addEventListener("keydown", esc);
		return () => { removeEventListener("mousedown", k); removeEventListener("keydown", esc); };
	}, [peek]);
	// Ctrl+F1 — PowerPoint 의 리본 접기 · 펴기
	useEffect(() => {
		const k = (e: KeyboardEvent) => { if (e.ctrlKey && e.key === "F1") { e.preventDefault(); setMini(!useRibbon.getState().mini); setPeek(false); } };
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	}, []);
	const go = (k: Tab) => { setTab(k); if (mini) setPeek(!(peek && tab === k)); };
	const flip = () => { setMini(!mini); setPeek(false); };
	// 탭 줄은 ← → 로 옮겨 다닌다 (탭 목록의 키보드 규칙)
	const arrow = (e: React.KeyboardEvent, i: number) => {
		if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
		const k = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length][0];
		setTab(k);
		document.getElementById(`rb-tab-${k}`)?.focus();
		e.preventDefault();
	};

	return (
		<div ref={ref} className={"ribbon dock" + (mini ? " mini" : "") + (peek ? " peek" : "")} role="toolbar" aria-label={t("rbRibbon")}>
			<div className="rb-tabs">
				<div className="rb-tablist" role="tablist">
				{tabs.map(([k, label], i) => (
					<button key={k} id={`rb-tab-${k}`} role="tab" className={k === "shape" || k === "picture" || k === "zoom" || k === "table" || k === "tableLayout" || k === "chart" || k === "playback" ? "ctx" : undefined} aria-selected={open && tab === k} aria-controls="rb-panel" tabIndex={tab === k ? 0 : -1}
						title={t("rbTabHint")} onMouseDown={hold} onClick={() => go(k)} onDoubleClick={flip} onKeyDown={(e) => arrow(e, i)}>{t(label)}</button>
				))}
				</div>
				{/* 2026.12.07 : 대화 여닫기를 위 화살표 옆에 둔다. 대화 머리에 두면 그 단추 하나로 머리 줄이 따로 섰다 */}
				<span className="rb-end">
					<button className="rb-fold" onMouseDown={hold} onClick={flip} title={`${mini ? t("rbExpand") : t("rbCollapse")} (Ctrl+F1)`} aria-label={mini ? t("rbExpand") : t("rbCollapse")} aria-expanded={!mini}>
						<Icon d={mini ? "M4 6l4 4 4-4" : "M4 10l4-4 4 4"} />
					</button>
					<button className="rb-fold talk-side" onMouseDown={hold} onClick={() => { if (useTalkFold.getState().folded) openTalk(false); else useTalkFold.getState().set(true); }} title={`${talkFolded ? t("talkOpen") : t("talkFold")} (Ctrl+B)`} aria-label={talkFolded ? t("talkOpen") : t("talkFold")} aria-expanded={!talkFolded}>
						<PanelIcon open={!talkFolded} />
					</button>
				</span>
			</div>
			{/* 넘치면 옆으로 민다 — 기본 스크롤바 대신 얇은 띄운 막대 · 가장자리 화살표 (HScroll.tsx · 2026.12.01) */}
			{(open || closing) && (
				<div className={"rb-body" + (closing ? " closing" : glide && !mini ? " opening" : "")} inert={closing}>
				<HScroll className={"rb-tools" + (dim ? " off" : "")} id="rb-panel" role="tabpanel" aria-labelledby={`rb-tab-${tab}`} title={dim ? t("rbOff") : undefined}
					onWheel={(e) => {
						// 좁아서 옆으로 넘칠 때 세로 휠도 옆으로 민다 — 터치패드는 원래 옆으로 민다. 열린 메뉴 안(글꼴 목록)의 휠은 그 목록의 것이다
						const el = e.currentTarget;
						if ((e.target as Element).closest(".rb-menu") || el.scrollWidth <= el.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
						el.scrollLeft += e.deltaY;
					}}>
					{tab === "home" && <HomeTab {...c} />}
					{tab === "insert" && <InsertTab {...c} />}
					{tab === "draw" && <DrawTab {...c} />}
					{tab === "design" && <DesignTab {...c} />}
					{tab === "transitions" && <TransitionsTab {...c} />}
					{tab === "animations" && <AnimationsTab {...c} />}
					{tab === "show" && <ShowTab {...c} />}
					{tab === "review" && <ReviewTab {...c} />}
					{tab === "view" && <ViewTab {...c} />}
					{tab === "addins" && <AddinsTab t={t} />}
					{tab === "shape" && <ShapeTab {...c} />}
					{tab === "picture" && <PictureTab {...c} />}
					{tab === "zoom" && <ZoomTab {...c} />}
					{tab === "table" && <TableDesignTab {...c} />}
					{tab === "tableLayout" && <TableLayoutTab {...c} />}
					{tab === "chart" && <ChartTab {...c} />}
					{tab === "playback" && <PlaybackTab {...c} />}
				</HScroll>
				</div>
			)}
			<EqEditor win={win} />
			<BgRemoveDialog win={win} />
			<InkMath win={win} />
		</div>
	);
});

/** 간단히 — 고른 것을 손볼 때 가장 자주 누르는 것만. 고른 것에 닿지 않는 묶음은 아예 세우지 않는다(흐린 단추를 늘어놓지 않는다) */
function Quick({ t, info, send, vars }: Ctx) {
	const text = !!info && !info.image;
	const pt = info ? Math.round(info.size * 0.75 * 10) / 10 : null;
	const align = info?.align === "start" ? "left" : info?.align === "end" ? "right" : info?.align;
	// 화살표 · 선은 테두리로 그린 높이 0 상자라 채우기가 보이지 않는다 (서식 창도 뺀다)
	const fillOn = !!info && (info.cell || (info.box && !info.image && !info.arrow));
	const lineOn = !!info && !info.image && !info.tbl && !info.chart && !info.media && (info.box || info.arrow);
	return (
		<>
			{text && (
				<Grp label={t("rbFont")}>
					{/* 2026.12.02 : 글꼴을 바꾸려면 무대 맨 위 리본 「홈」까지 가야 했다. PowerPoint 미니 도구 모음처럼 맨 앞에 둔다 (#177) */}
					<FontField t={t} font={info?.font ?? ""} send={send} disabled={false} />
					<SizeField t={t} pt={pt} send={send} disabled={false} />
					<button aria-pressed={!!info?.bold} onMouseDown={hold} onClick={() => send("toggle", "bold")} title={`${t("rbBold")} (Ctrl+B)`} aria-label={t("rbBold")}><b className="glyph">가</b></button>
					<button aria-pressed={!!info?.italic} onMouseDown={hold} onClick={() => send("toggle", "italic")} title={`${t("rbItalic")} (Ctrl+I)`} aria-label={t("rbItalic")}><i className="glyph">가</i></button>
					<button aria-pressed={!!info?.underline} onMouseDown={hold} onClick={() => send("toggle", "underline")} title={`${t("rbUnderline")} (Ctrl+U)`} aria-label={t("rbUnderline")}><u className="glyph">가</u></button>
					<ColorPop label={t("rbFontColor")} current={info?.color} disabled={false} vars={vars} onPick={(v) => send("color", v)}>
						<span className="glyph">가</span>
					</ColorPop>
				</Grp>
			)}
			{text && (
				<Grp label={t("rbParagraph")}>
					{ALIGNS.slice(0, 3).map(([v, k, d]) => (
						<button key={v} aria-pressed={align === v} onMouseDown={hold} onClick={() => send("align", v)} title={t(k)} aria-label={t(k)}><Icon d={d} /></button>
					))}
				</Grp>
			)}
			{(fillOn || lineOn) && info && (
				<Grp label={t("rbShapeStyle")}>
					{fillOn && (
						<ColorPop label={info.cell ? t("rbCellFill") : t("rbFill")} current={info.fill} disabled={false} vars={vars} onPick={(v) => send("fill", v)} onNone={() => send("fill", "transparent")}>
							<Icon d="M3 9l5-5 5 5-5 5zM12.5 11.5c0 1 .7 1.5 1 1.5" />
						</ColorPop>
					)}
					{/* 2026.12.04 : 굵기 여섯 · 선 종류 셋을 나란히 두면 줄이 길다. 지금 값 하나만 보이고, 숫자는 목록에서 고른다.
					    선이 없는 도형도 굵기 · 대시를 고르면 2px 실선이 생긴다 (rt.js setLine). 화살표는 「없음」을 받지 않는다 */}
					{lineOn && (
						<>
							{fillOn && <i className="sep thin" />}
							<ColorPop label={t("rbOutline")} current={info.arrow ? info.color : info.line?.hex} disabled={false} vars={vars} onPick={(v) => send("line", { color: v })} onNone={info.arrow ? undefined : () => send("line", { none: true })}>
								<Icon><rect x="3" y="3" width="10" height="10" rx="1" /></Icon>
							</ColorPop>
							<LinePick t={t} info={info} send={send} />
						</>
					)}
				</Grp>
			)}
		</>
	);
}

const DASHES = [["solid", "rbSolid"], ["dashed", "rbDashed"], ["dotted", "rbDotted"]] as const;

/** 미니 도구 모음의 윤곽선 굵기 · 선 종류: 단추 하나와 그 아래 목록. 굵기는 숫자, 종류는 지금 선 모양만 보인다 */
function LinePick({ t, info, send }: { t: Ctx["t"]; info: SelInfo; send: Ctx["send"] }) {
	const cur = info.line?.w;
	const shown = cur != null && cur > 0 ? Math.round(cur) : null;
	const dash = (DASHES.find(([v]) => v === (info.line ? info.dash || "solid" : "solid")) ?? DASHES[0])[0];
	return (
		<>
			<button className="rb-wpick" onMouseDown={hold} title={t("rbWeight")} aria-label={t("rbWeight")} aria-haspopup="menu"
				onClick={(e) => openMenu(under(e.currentTarget), WEIGHTS.map((n) => ({ label: `${n}px`, checked: cur != null && Math.abs(cur - n) < 0.51, run: () => send("line", { width: n }) })))}>
				<span className="bar" style={{ height: Math.min(shown ?? 2, 6) }} />
				<b>{shown ?? "–"}</b>
				<Caret />
			</button>
			<button className="rb-dpick" onMouseDown={hold} title={t("rbDash")} aria-label={t("rbDash")} aria-haspopup="menu"
				onClick={(e) => openMenu(under(e.currentTarget), DASHES.map(([v, k]) => ({ label: t(k), checked: !!info.line && dash === v, run: () => send("line", { dash: v }) })))}>
				<span className="bar" style={{ borderTopStyle: dash }} />
				<Caret />
			</button>
		</>
	);
}

/** 글꼴 이름 칸 + 글꼴 목록 — 간단히 · 홈이 함께 쓴다. 비면 테마 글꼴(직접 준 글꼴을 걷는다).
 *  칸을 누르면 슬라이드 창의 글 고치기가 끝나지만, 슬라이드 창이 고른 글자를 기억해 두었다가 font 명령에서 되살려 그 글자에만 넣는다 (rt.js revive) */
function FontField({ t, font, send, disabled }: { t: Ctx["t"]; font: string; send: Ctx["send"]; disabled: boolean }) {
	const commit = (text: string) => {
		const v = text.trim().replace(/["';{}]/g, "");
		send("font", v ? `'${v}', sans-serif` : "");
	};
	return (
		<>
			<Field className="font" value={font} commit={commit} label={t("rbFont")} disabled={disabled} placeholder={t("rbFontTheme")} />
			<FontList t={t} disabled={disabled} current={font} pick={(f) => send("font", f ? `'${f}', sans-serif` : "")} />
		</>
	);
}

/** 글자 크기 칸 + 크기 목록 — 간단히 · 홈이 함께 쓴다 */
function SizeField({ t, pt, send, disabled }: { t: Ctx["t"]; pt: number | null; send: Ctx["send"]; disabled: boolean }) {
	const commit = (text: string) => {
		const v = parseFloat(text.replace(",", "."));
		if (v > 0 && v <= 400 && v !== pt) send("size", v);
	};
	return (
		<>
			<Field className="size" value={pt == null ? "" : String(pt)} commit={commit} label={t("rbFontSize")} disabled={disabled} mono step={nextSize} />
			<button className="rb-sizes" disabled={disabled} title={t("rbFontSize")} aria-label={t("rbFontSize")}
				onClick={(e) => openMenu(under(e.currentTarget.previousElementSibling ?? e.currentTarget), SIZES.map((s) => ({ label: String(s), checked: s === pt, run: () => send("size", s) })))}><Caret /></button>
		</>
	);
}

/** 도구 묶음: 좁은 무대에서 줄이 접혀도 묶음 안 단추(굵게 · 기울임꼴 …)는 한 줄에 남는다.
 *  리본에서는 PowerPoint 처럼 묶음 이름을 아래에 쓴다(미니 도구 모음에서는 감춘다). stack 이면 안의 Line 을 두 줄로 쌓는다 */
export const Grp = ({ label, stack, children }: { label: string; stack?: boolean; children: React.ReactNode }) => (
	<span className="rb-grp" role="group" aria-label={label}>
		<span className={"rb-gbody" + (stack ? " stack" : "")}>{children}</span>
		<span className="rb-glabel" aria-hidden>{label}</span>
	</span>
);
/** 쌓은 묶음의 한 줄 (글꼴 · 단락) */
export const Line = ({ children }: { children: React.ReactNode }) => <span className="rb-line">{children}</span>;
/** 작은 단추를 세로로 (잘라내기 · 복사 · 서식 복사처럼 큰 단추 곁에 세 줄) */
export const Col = ({ children }: { children: React.ReactNode }) => <span className="rb-col">{children}</span>;

/** 큰 단추 — PowerPoint 의 붙여넣기 · 새 슬라이드처럼 그림 위 · 이름 아래.
 *  menu 만 주면 단추 전체가 목록을 열고, onClick 과 menu 를 함께 주면 위(그림)는 바로 하고 아래(이름 ▾)는 목록을 연다 */
export function Big({ icon, label, title, onClick, menu, pressed, disabled }: {
	icon: React.ReactNode; label: string; title?: string; onClick?: () => void; menu?: (e: React.MouseEvent) => void; pressed?: boolean; disabled?: boolean;
}) {
	if (onClick && menu) return (
		<span className="rb-big rb-split">
			<button className="top" disabled={disabled} aria-pressed={pressed} onMouseDown={hold} onClick={onClick} title={title ?? label} aria-label={label}>{icon}</button>
			<button className="bot" disabled={disabled} onClick={menu} title={title ?? label} aria-haspopup="menu"><span>{label}</span><Caret /></button>
		</span>
	);
	return (
		<button className="rb-big" disabled={disabled} aria-pressed={pressed} onMouseDown={menu ? undefined : hold} onClick={onClick ?? menu} title={title ?? label} aria-haspopup={menu ? "menu" : undefined}>
			{icon}<span>{label}{menu && <Caret />}</span>
		</button>
	);
}

/** 슬라이드 창에 명령을 보내고, 포커스가 앱에 떨어져 있으면 슬라이드 창에 돌려준다 (2026.12.02).
 *  메뉴 · 값 칸 · 포커스를 가져가는 단추를 쓴 뒤 포커스가 앱에 남으면 그다음 키가 앱으로 가서 방향키는 고른 요소 대신 쪽을 넘기고,
 *  S · C · 1~3 은 이어 보기 · 비교 · 도구를 켜고, Ctrl+C · V · D 는 아무 일도 하지 않았다. 값 칸 · 열린 판 · 메뉴 · 대화 상자 안이면 그대로 둔다 */
export function cmdTo(win: React.MutableRefObject<Window | null>, cmd: string, v?: unknown) {
	tell(win.current, { t: "cmd", cmd, v, ...(fieldTarget ? { path: fieldTarget } : {}) });
	// 메뉴 항목은 누른 뒤 메뉴가 닫혀야 포커스가 풀린다 — 한 박자 뒤에 본다
	setTimeout(() => {
		const a = document.activeElement as HTMLElement | null;
		if (a && a !== document.body && a.closest("input, textarea, select, [contenteditable], .rb-pop, .ctxmenu, dialog, [role='dialog'], iframe")) return;
		for (const f of document.querySelectorAll("iframe")) if (f.contentWindow === win.current) { f.focus({ preventScroll: true }); break; }
	});
}

/** 지금 고른 것의 자리 — 리본 · 미니 도구 모음이 그릴 때 적는다. 값 칸이 포커스를 받을 때 잡아 둔다 */
let selTarget: number[] | null = null;
/** 값 칸이 입히는 동안만 선다 — cmdTo 가 명령에 대상(path)으로 싣는다 */
let fieldTarget: number[] | null = null;
const decOf = (s: string) => (/[.,](\d+)/.exec(s)?.[1].length ?? 0);

/** 값 칸: Enter · 칸을 떠나면 입히고, Esc 는 되돌리고 칸을 떠난다 (떠날 때 입히지 않는다).
 *  step 을 주면 칸에 커서가 있을 때 ↑ · ↓ · 휠로 한 칸씩 바로 입힌다 — PowerPoint 의 글꼴 크기 · 크기 · 회전 칸과 같다 (2026.12.02).
 *  수면 그만큼(Shift 면 10배), 함수면 그 함수가 다음 값을 준다(글자 크기는 목록의 다음 크기). min 아래로는 내려가지 않는다 */
export function Field({ value, commit, className, label, disabled, placeholder, mono, step, min }: {
	value: string; commit: (text: string) => void; className?: string; label: string; disabled?: boolean; placeholder?: string; mono?: boolean;
	step?: number | ((v: number, d: 1 | -1) => number); min?: number;
}) {
	const [text, setText] = useState(value);
	useEffect(() => setText(value), [value]);
	const cancel = useRef(false);
	const ref = useRef<HTMLInputElement>(null);
	// 칸을 연(포커스를 받은) 때 고른 것 — 칸에서 입히는 값은 그 요소에 간다
	const pinned = useRef<number[] | null>(null);
	const fire = (x: string) => { fieldTarget = pinned.current; try { commit(x); } finally { fieldTarget = null; } };
	// 고른 것이 바뀌어 칸 값이 새로 오는데 칸에 치다 만 글이 있으면, 그 글을 칸을 연 때의 요소에 먼저 입힌다 (Enter 없이 다른 요소를 누른 경우)
	const fired = useRef<string | null>(null);
	const shown = useRef(value);
	useEffect(() => {
		const el = ref.current;
		if (el && document.activeElement === el && text !== shown.current && pinned.current && JSON.stringify(pinned.current) !== JSON.stringify(selTarget)) {
			fire(text);
			fired.current = text;
		}
		shown.current = value;
	}, [value]);
	// 마지막으로 ↑ · ↓ 로 입힌 값 — 빨리 거듭 누르면 앞 값이 서식 띠에 돌아오기 전이라, 칸의 글이 아니라 이 값에서 센다
	const sent = useRef<{ text: string; v: number; at: number } | null>(null);
	const bump = (d: 1 | -1, big: boolean) => {
		if (step == null || disabled) return;
		// 단위를 붙여 친 글(「50mm」)은 칸의 단위가 아니다 — 그때는 칸에 보이던 값에서 센다
		const typed = /^\s*-?[\d.,]+\s*$/.test(text) ? parseFloat(text.replace(",", ".")) : NaN;
		const s0 = sent.current && Date.now() - sent.current.at < 800 ? sent.current.v : Number.isFinite(typed) ? typed : parseFloat(value.replace(",", "."));
		if (!Number.isFinite(s0)) return;
		const raw = Math.max(min ?? -Infinity, typeof step === "function" ? step(s0, d) : s0 + d * step * (big ? 10 : 1));
		const dec = typeof step === "function" ? 1 : Math.max(decOf(value), decOf(String(step)));
		const v = Math.round(raw * 10 ** dec) / 10 ** dec;
		const out = typeof step === "function" ? String(v) : v.toFixed(dec);
		sent.current = { text: out, v, at: Date.now() };
		setText(out);
		fire(out);
	};
	const bumpRef = useRef(bump);
	bumpRef.current = bump;
	// 휠은 칸에 커서가 있을 때만 — 지나가며 굴린 휠이 값을 바꾸지 않게. 리본의 가로 흘림(HScroll)으로 새지 않게 막는다 (그래서 passive 가 아닌 수신)
	useEffect(() => {
		const el = ref.current;
		if (!el || step == null) return;
		const w = (e: WheelEvent) => {
			if (document.activeElement !== el || !e.deltaY) return;
			e.preventDefault();
			e.stopPropagation();
			bumpRef.current(e.deltaY < 0 ? 1 : -1, e.shiftKey);
		};
		el.addEventListener("wheel", w, { passive: false });
		return () => el.removeEventListener("wheel", w);
	}, [step == null]);
	return (
		<input ref={ref} className={className} value={text} disabled={disabled} placeholder={placeholder} aria-label={label} title={label} spellCheck={false} inputMode={mono ? "decimal" : undefined}
			onChange={(e) => setText(e.target.value)}
			onFocus={() => { pinned.current = selTarget; fired.current = null; }}
			onBlur={(e) => {
				if (cancel.current) { cancel.current = false; setText(value); return; }
				// 고른 것이 바뀔 때 이미 입혔다
				if (fired.current != null && text === fired.current) { fired.current = null; return; }
				// ↑ · ↓ 로 고른 글자에 입히면 슬라이드 창이 그 글자를 다시 고치느라 포커스를 가져간다 — 칸으로 되돌려 이어서 누를 수 있게
				//   blur 때는 아직 포커스가 어디로 갈지 모른다(activeElement 가 body) — 한 박자 뒤 슬라이드 창이 가져갔으면 되돌린다
				if (sent.current && Date.now() - sent.current.at < 400 && !e.relatedTarget) {
					const el = e.currentTarget;
					setTimeout(() => { const a = document.activeElement; if (!a || a === document.body || a.tagName === "IFRAME") el.focus(); });
					return;
				}
				// 방금 ↑ · ↓ 로 입힌 값이 아직 서식 띠에 돌아오지 않았으면 다시 입히지 않는다
				if (text !== value && !(sent.current && text === sent.current.text && Date.now() - sent.current.at < 800)) {
					fire(text);
					// 칸을 연 때의 요소에 입혔고 지금은 다른 것을 골랐다 — 칸은 지금 고른 것의 값을 보인다
					if (JSON.stringify(pinned.current) !== JSON.stringify(selTarget)) setText(value);
				}
			}}
			onKeyDown={(e) => {
				if (e.key === "Enter") (e.target as HTMLInputElement).blur();
				if (e.key === "Escape") { cancel.current = true; setText(value); (e.target as HTMLInputElement).blur(); e.stopPropagation(); }
				if ((e.key === "ArrowUp" || e.key === "ArrowDown") && step != null && !e.altKey && !e.ctrlKey) { e.preventDefault(); bump(e.key === "ArrowUp" ? 1 : -1, e.shiftKey); }
				// 칸에서 치다 만 글이 없으면 Ctrl+Z · Ctrl+Y 는 앱의 되돌리기 — ↑ · ↓ 로 바꾼 뒤 커서가 칸에 남아 있어도 그 바꾸기를 되돌린다.
				// 친 글이 있으면 칸의 되돌리기(글자)를 쓴다 (핀 메모 칸과 같다)
				const z = e.key.toLowerCase();
				if (e.ctrlKey && !e.altKey && (z === "z" || z === "y") && (text === value || text === sent.current?.text)) {
					e.preventDefault();
					cancel.current = true;
					(e.target as HTMLInputElement).blur();
					const d = useDeck.getState();
					void (z === "y" || e.shiftKey ? d.redo() : d.undo());
				}
			}} />
	);
}

function HomeTab(c: Ctx) {
	const { t, info, send, vars, mark, setMark } = c;
	const pt = info ? Math.round(info.size * 0.75 * 10) / 10 : null;
	const step = (d: 1 | -1) => { if (pt != null) send("size", nextSize(pt, d)); };
	// 글꼴 이름: 비우면 직접 준 글꼴을 걷어 덱(테마) 글꼴로 돌아간다
	const none = !info;
	// 그림을 골랐으면 글꼴 · 단락은 닿을 글이 없다
	const noText = none || !!info?.image;
	// 글을 고치는 중이면 잘라내기 · 복사는 고른 글자에 닿는다: 고른 글자가 없으면 할 것이 없다
	const noClip = none || (!!info?.editing && !info.ranged);
	const align = info?.align === "start" ? "left" : info?.align === "end" ? "right" : info?.align;
	const sp = info?.ls ?? 0;
	// 붙여 넣기 — 글을 고치는 중이면 클립보드의 글을 커서 자리에 (Ctrl+V · 우클릭 「붙여 넣기」와 같다). 아니면 복사해 둔 요소를 (2026.12.02 · 전에는 고치는 중에도 요소를 붙였다)
	const paste = () => info?.editing
		? void api.clipText().then((s) => send("pasteText", s), () => useDeck.getState().notify(t("clipFail"), "err"))
		: send("pasteReq");
	return (
		<>
			<Grp label={t("rbClipboard")}>
				<Big icon={<Icon><rect x="3" y="3" width="10" height="11" rx="1" /><path d="M6 3V2h4v1M5.5 7h5M5.5 10h3" /></Icon>} label={t("rbPaste")} title={`${t("rbPaste")} (Ctrl+V)`} onClick={paste} />
				<Col>
					<button className="wide" disabled={noClip} onMouseDown={hold} onClick={() => send("cut")} title={`${t("rbCut")} (Ctrl+X)`}>
						<Icon><circle cx="4.5" cy="12" r="2" /><circle cx="11.5" cy="12" r="2" /><path d="M5.8 10.5L11 2.5M10.2 10.5L5 2.5" /></Icon>{t("rbCut")}
					</button>
					<button className="wide" disabled={noClip} onMouseDown={hold} onClick={() => send("copy")} title={`${t("rbCopy")} (Ctrl+C)`}>
						<Icon><rect x="5" y="5" width="8.5" height="8.5" rx="1" /><path d="M11 3V2.5H2.5V11H3" /></Icon>{t("rbCopy")}
					</button>
					<button className="wide" disabled={none} aria-pressed={!!info?.painter} onMouseDown={hold} onClick={() => send("painter")} onDoubleClick={() => send("painter", "lock")} title={`${t("rbPainter")}. ${t("rbPainterLock")}`}>
						<Icon d="M3 2.5h8v3.5H3zM11 4.2h2v3.3H7.5V10M6.5 10h2v4h-2z" />{t("rbPainter")}
					</button>
				</Col>
			</Grp>

			<SlidesGrp {...c} />

			<Grp label={t("rbFont")} stack>
				<Line>
					<FontField t={t} font={info?.font ?? ""} send={send} disabled={noText} />
					<SizeField t={t} pt={pt} send={send} disabled={noText} />
					<button disabled={noText} onMouseDown={hold} onClick={() => step(1)} title={`${t("rbGrow")} (Ctrl+])`} aria-label={t("rbGrow")}><span className="glyph">가<sup>+</sup></span></button>
					<button disabled={noText} onMouseDown={hold} onClick={() => step(-1)} title={`${t("rbShrink")} (Ctrl+[)`} aria-label={t("rbShrink")}><span className="glyph">가<sup>−</sup></span></button>
					<button disabled={noText} onMouseDown={hold} onClick={() => send("clear")} title={t("rbClear")} aria-label={t("rbClear")}>
						<Icon d="M3 3.5h8M7 3.5L5 12.5M9.5 9.5l4 4M13.5 9.5l-4 4" />
					</button>
				</Line>
				<Line>
					<button disabled={noText} aria-pressed={!!info?.bold} onMouseDown={hold} onClick={() => send("toggle", "bold")} title={`${t("rbBold")} (Ctrl+B)`} aria-label={t("rbBold")}><b className="glyph">가</b></button>
					<button disabled={noText} aria-pressed={!!info?.italic} onMouseDown={hold} onClick={() => send("toggle", "italic")} title={`${t("rbItalic")} (Ctrl+I)`} aria-label={t("rbItalic")}><i className="glyph">가</i></button>
					<button disabled={noText} aria-pressed={!!info?.underline} onMouseDown={hold} onClick={() => send("toggle", "underline")} title={`${t("rbUnderline")} (Ctrl+U)`} aria-label={t("rbUnderline")}><u className="glyph">가</u></button>
					<button disabled={noText} aria-pressed={!!info?.strike} onMouseDown={hold} onClick={() => send("toggle", "strike")} title={t("rbStrike")} aria-label={t("rbStrike")}><s className="glyph">가</s></button>
					<button disabled={noText} aria-pressed={!!info?.tshadow} onMouseDown={hold} onClick={() => send("tshadow", !info?.tshadow)} title={t("rbTextShadow")} aria-label={t("rbTextShadow")}><span className="glyph" style={{ textShadow: "1.5px 1.5px 1px rgba(0,0,0,.45)" }}>S</span></button>
					<button disabled={noText} aria-pressed={info?.script === "sup"} onMouseDown={hold} onClick={() => send("script", "sup")} title={t("rbSuper")} aria-label={t("rbSuper")}><span className="glyph">x<sup>2</sup></span></button>
					<button disabled={noText} aria-pressed={info?.script === "sub"} onMouseDown={hold} onClick={() => send("script", "sub")} title={t("rbSub")} aria-label={t("rbSub")}><span className="glyph">x<sub>2</sub></span></button>
					<button disabled={noText} title={`${t("rbSpacing")} (Ctrl+Shift+[)`} aria-label={t("rbSpacing")}
						onClick={(e) => openMenu(e, [
							{ label: t("rbSpTighter"), kbd: "Ctrl+Shift+[", run: () => send("spacing", Math.round(((info?.ls ?? 0) - 0.5) * 10) / 10) },
							{ label: t("rbSpLooser"), kbd: "Ctrl+Shift+]", run: () => send("spacing", Math.round(((info?.ls ?? 0) + 0.5) * 10) / 10) },
							"-",
							...SPACINGS.map(([v, k]) => ({ label: `${t(k)}${v ? ` (${v > 0 ? "+" : ""}${v}pt)` : ""}`, checked: Math.abs(sp - v) < 0.2, run: () => send("spacing", v) })),
						])}>
						<Icon d="M2 13.5L5 4l3 9.5M3 10.5h4M10 6.5h4M10 6.5l1.5-1.5M10 6.5L11.5 8M14 6.5L12.5 5M14 6.5L12.5 8" /><Caret />
					</button>
					<button disabled={noText} title={t("rbCase")} aria-label={t("rbCase")}
						onClick={(e) => openMenu(e, ([["uppercase", "rbUpper"], ["lowercase", "rbLower"], ["capitalize", "rbCap"], ["none", "rbCaseNone"]] as const).map(([v, k]) => ({ label: t(k), checked: (info?.tt || "none") === v, run: () => send("case", v) })))}>
						<span className="glyph">Aa</span><Caret />
					</button>
					<i className="sep thin" />
					<ColorPop label={t("rbHighlight")} current={mark.slice(1)} disabled={noText} vars={vars} std={MARKS} noTheme
						onPick={(v) => { setMark(v); send("highlight", v); }} onNone={() => send("highlight", "transparent")}>
						<Icon d="M4 10.5l5.5-5.5 2 2L6 12.5H4zM9.5 5l1.5-1.5 2 2L11.5 7M2.5 14.5h11" />
					</ColorPop>
					<ColorPop label={t("rbFontColor")} current={info?.color} disabled={noText} vars={vars} onPick={(v) => send("color", v)}>
						<span className="glyph">가</span>
					</ColorPop>
				</Line>
			</Grp>

			<Grp label={t("rbParagraph")} stack>
				{/* 글머리 · 번호 · 들여쓰기도 가로 맞춤처럼 포커스를 뺏지 않는다 (2026.12.04). 뺏으면 고치던 글이 끝나 고른 문단이 풀린다 */}
				<Line>
					<button disabled={noText} aria-pressed={info?.list === "bu"} onMouseDown={hold} onClick={() => send("list", "bu")} title={t("rbBullets")} aria-label={t("rbBullets")}>
						<Icon><circle cx="3.5" cy="4.5" r="1" /><circle cx="3.5" cy="8" r="1" /><circle cx="3.5" cy="11.5" r="1" /><path d="M6.5 4.5h7M6.5 8h7M6.5 11.5h7" /></Icon>
					</button>
					<button disabled={noText} aria-pressed={info?.list === "num"} onMouseDown={hold} onClick={() => send("list", "num")} title={t("rbNumbers")} aria-label={t("rbNumbers")}>
						<Icon d="M3 3.5h1v3M2.5 6.5h2M2.5 9.5c.3-.6 2-.8 2 .2 0 .8-2 1.4-2 2.3h2M6.5 4.5h7M6.5 8h7M6.5 11.5h7" />
					</button>
					<i className="sep thin" />
					<button disabled={noText} onMouseDown={hold} onClick={() => send("indent", -1)} title={t("rbOutdent")} aria-label={t("rbOutdent")}>
						<Icon d="M2.5 3h11M7 6.5h6.5M7 9.5h6.5M2.5 13h11M5 6L3 8l2 2" />
					</button>
					<button disabled={noText} onMouseDown={hold} onClick={() => send("indent", 1)} title={t("rbIndent")} aria-label={t("rbIndent")}>
						<Icon d="M2.5 3h11M7 6.5h6.5M7 9.5h6.5M2.5 13h11M3 6l2 2-2 2" />
					</button>
					<i className="sep thin" />
					<button disabled={noText} title={t("rbLineHeight")} aria-label={t("rbLineHeight")}
						onClick={(e) => openMenu(e, LINE_HEIGHTS.map((v) => ({ label: Number.isInteger(v) ? v.toFixed(1) : String(v), checked: info?.lh != null && Math.abs(info.lh - v) < 0.03, run: () => send("lineHeight", v) })))}>
						<Icon d="M7 4h7M7 8h7M7 12h7M3.5 3v10M2 4.5L3.5 3 5 4.5M2 11.5L3.5 13 5 11.5" /><Caret />
					</button>
					<i className="sep thin" />
					<TextDirBtn {...c} />
				</Line>
				<Line>
					{ALIGNS.map(([v, k, d]) => (
						<button key={v} disabled={noText} aria-pressed={align === v} onMouseDown={hold} onClick={() => send("align", v)} title={t(k)} aria-label={t(k)}><Icon d={d} /></button>
					))}
					<ColumnsPop {...c} />
					<i className="sep thin" />
					<button disabled={noText || !info?.flex} title={t("rbVAlign")} aria-label={t("rbVAlign")}
						onClick={(e) => openMenu(e, ([["flex-start", "rbTop"], ["center", "rbMiddle"], ["flex-end", "rbBottom"]] as const).map(([v, k]) => ({ label: t(k), checked: info?.valign === v, run: () => send("valign", v) })))}>
						<Icon d="M2.5 2.5h11M2.5 13.5h11M6 5.5h4v5H6z" /><Caret />
					</button>
				</Line>
			</Grp>

			{/* 그리기 — PowerPoint 홈의 도형 · 정렬 · 도형 채우기 · 윤곽선. 복제 · 삭제는 키(Ctrl+D · Delete)와 우클릭에도 있다 */}
			<Grp label={t("rbDrawing")}>
				<ShapeGallery {...c} />
				<Col><Arrange t={t} info={info} send={send} /></Col>
				<QuickStylePop {...c} />
				<Col>
					<FillPop {...c} />
					<OutlinePop {...c} />
					<EffectsPop {...c} />
				</Col>
				<Col>
					<button disabled={none} onClick={() => send("dup")} title={`${t("rbDup")} (Ctrl+D)`} aria-label={t("rbDup")}>
						<Icon><rect x="5" y="5" width="8.5" height="8.5" rx="1" /><path d="M11 3V2.5H2.5V11H3" /><path d="M9.25 7.5v4M7.25 9.5h4" /></Icon>
					</button>
					<button disabled={none} onClick={() => send("remove")} title={`${t("rbDelete")} (Delete)`} aria-label={t("rbDelete")}>
						<Icon d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9" />
					</button>
				</Col>
			</Grp>

			<Grp label={t("rbEditing")}>
				<Col>
					<button className="wide" onMouseDown={hold} onClick={() => useFind.getState().show("find")} title={`${t("rbFind")} (Ctrl+F)`}>
						<Icon><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5l3 3" /></Icon>{t("rbFind")}
					</button>
					{/* 바꾸기 ▾ — 바꾸기 · 글꼴 바꾸기 (PowerPoint 와 같다 · 2026.12.01). 글꼴 바꾸기는 덱 파일을 쓰므로 공유 덱 창에서는 뺀다 */}
					<button className="wide" onMouseDown={hold} title={`${t("rbReplace")} (Ctrl+H)`}
						onClick={(e) => openMenu(e, [
							{ label: t("rbReplace"), kbd: "Ctrl+H", run: () => useFind.getState().show("replace") },
							...(remote ? [] : [{ label: `${t("frTitle")}…`, run: () => appCmd("fontReplace") }]),
						])}>
						<Icon d="M3 5.5h8l-2-2M13 10.5H5l2 2" />{t("rbReplace")}<Caret />
					</button>
					<button className="wide" title={t("rbSelect")} onClick={(e) => openMenu(e, [
							{ label: t("rbSelectAll"), kbd: "Ctrl+A", run: () => send("selectAll") },
							// 같은 것 모두 선택 · 선택 영역 색 (Figma · 2026.12.03) — 고른 것과 같은 부품을 모두 고르고, 쓰인 색을 한꺼번에 바꾼다
							{ label: t("selectSame"), kbd: "Ctrl+Alt+A", disabled: none, run: () => send("selectSame") },
							{ label: `${t("paintTitle")}…`, run: () => useFind.getState().show("paints") },
							{ label: `${t("rbSelPane")}…`, run: () => useSelPane.getState().setOpen(true) },
						])}>
						<Icon d="M3.5 2.5l9 5-4 1.2-1.6 4.3z" />{t("rbSelect")}<Caret />
					</button>
				</Col>
			</Grp>
		</>
	);
}

/** 슬라이드: 새 슬라이드(큰 단추 · ▾ 로 레이아웃 · 복제) · 레이아웃 · 다시 설정 · 구역 · 삭제. 홈 · 삽입이 함께 쓴다
 *  2026.12.04 : 같은 일을 하는 단추가 두 자리에 있던 것을 걷었다. 「슬라이드 복제」는 새 슬라이드 ▾ 안에만(PowerPoint 와 같다),
 *  「슬라이드 숨기기」는 슬라이드 쇼 탭 · 쪽 목록 우클릭에만 둔다. 열은 PowerPoint 홈 차례(레이아웃 · 다시 설정 · 구역) */
function SlidesGrp({ t, onDone, full = true }: Ctx & { full?: boolean }) {
	const n = useDeck((s) => s.deck?.slides.length || 0);
	const layout = useDeck((s) => s.deck?.slides[s.current]?.layout);
	const st = () => useDeck.getState();
	const add = (lay?: string) => { void st().addSlide(st().current + 1, lay); onDone(); };
	const dup = () => { void st().duplicateSlide(st().current); onDone(); };
	// 쪽 목록에서 여러 개 골랐으면 고른 쪽 모두 (PowerPoint 와 같다)
	const del = () => { st().removeSlides(pickedIds()); onDone(); };
	const icon = <Icon><rect x="1.5" y="3" width="11" height="8" rx="1" /><path d="M12.5 11.5v3M11 13h3" /></Icon>;
	return (
		<Grp label={t("rbSlides")}>
			{/* 새 슬라이드 — 위는 PowerPoint 처럼 지금 쪽과 같은 틀로 바로 넣고, 아래는 레이아웃 그림에서 골라 넣는다 (layouts.ts) */}
			<Pop label={t("rbNewSlideHint")} big={t("rbNewSlide")} icon={icon} split={() => add()} className="rb-layouts-menu">
				{(close) => (
					<>
						<h4>{t("rbLayoutsHead")}</h4>
						<LayoutGrid t={t} pick={(id) => { add(id); close(); }} />
						<div className="rb-menu-sep" />
						<button className="rb-menu-row" onClick={() => { dup(); close(); }}>{t("duplicate")}</button>
					</>
				)}
			</Pop>
			{full && (
				<Col>
					<Pop label={t("rbLayout")} icon={<Icon><rect x="2" y="2.5" width="12" height="11" rx="1" /><path d="M2 6h12M7.5 6v7.5" /></Icon>} wide={<span>{t("rbLayout")}</span>} className="rb-layouts-menu">
						{(close) => (
							<>
								<h4>{t("rbLayoutsHead")}</h4>
								<LayoutGrid t={t} current={layout} pick={(id) => { void st().setLayout(st().current, id); onDone(); close(); }} />
							</>
						)}
					</Pop>
					{/* 다시 설정 — 개체 틀의 자리 · 크기 · 서식을 레이아웃대로 (PowerPoint 와 같다 · 2026.12.01). 틀로 만든 쪽이 아니면 알린다 */}
					<button className="wide" disabled={!layout} onClick={() => { void st().resetLayout(st().current).then((ok) => { if (!ok) st().notify(t("layResetNo"), "err"); }); onDone(); }} title={t("layResetHint")}>
						<Icon d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 3v2.5H6" />{t("layReset")}
					</button>
					<button className="wide" aria-haspopup="menu" onClick={(e) => openMenu(e, sectionItems(t, st().current))} title={t("rbSection")}>
						<Icon><rect x="1.5" y="2.5" width="13" height="3" rx=".5" /><path d="M3 8.5h10M3 11h10M3 13.5h6" /></Icon>{t("rbSection")}<Caret />
					</button>
				</Col>
			)}
			{/* 리본 한 열은 세 줄까지다. 네 줄이면 홈 탭만 리본이 높아져 탭을 바꿀 때마다 슬라이드가 위아래로 뛰었다 (2026.12.01) */}
			{full && (
				<Col>
					<button className="wide" disabled={n <= 1} onClick={del} title={t("removeSlide")}><Icon d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9" />{t("removeSlide")}</button>
				</Col>
			)}
		</Grp>
	);
}

/** 레이아웃 그림 — 개체 틀 자리를 쪽 모양 안에 칠한다 (PowerPoint 레이아웃 갤러리).
 *  2026.12.02 : 덱 레이아웃(마스터 보기에서 만든 · 고친 · 이름 바꾼 틀)을 차례대로 보인다 (SlideMaster useDeckLayouts) */
function LayoutGrid({ current, pick }: { t: Ctx["t"]; current?: string; pick: (id: string) => void }) {
	const views = useDeckLayouts();
	return (
		<div className="rb-layouts">
			{views.map((l) => (
				<button key={l.id} aria-pressed={current === l.id} onClick={() => pick(l.id)} title={l.label}>
					<LayoutThumb phs={l.phs} file={l.file} whole={l.whole} section={l.section} />
					<span className="ln">{l.label}</span>
				</button>
			))}
		</div>
	);
}

/** 도형 갤러리 (PowerPoint 「도형」처럼 그림으로 고른다). 고른 뒤 쪽에서 끌어 그린다 — 홈 · 삽입이 함께 쓴다 */
/** 도형 편집 — 도형 모양 변경(채우기 · 윤곽선 · 글 · 자리 · 크기는 그대로 꼴만) · 점 편집. PowerPoint 「도형 서식 › 도형 편집」 (2026.12.02).
 *  선 · 화살표는 꼴을 바꾸지 않는다 (PowerPoint 도 선을 도형으로 바꾸지 못한다) */
export function EditShapePop({ t, info, send }: Ctx) {
	const cur = info?.geom ?? (info?.round && info.radius >= 50 ? "ellipse" : (info?.radius ?? 0) > 0.5 ? "round" : "rect");
	return (
		<Pop label={t("rbEditShape")} big={t("rbEditShape")} disabled={!info?.box || !!info?.arrow || !!info?.image || !!info?.tbl || !!info?.chart}
			icon={<Icon><path d="M3 12.5L6 3.5l7 3-4 7z" /><rect x="5" y="2.5" width="2" height="2" /><rect x="12" y="5.5" width="2" height="2" /><rect x="8" y="12.5" width="2" height="2" /></Icon>}>
			{(close) => (
				<>
					<h4>{t("rbChangeShape")}</h4>
					{SHAPE_SETS.filter(([head]) => head !== "rbShLines").map(([head, list]) => (
						<div key={head} className="rb-grid rb-shapes" role="group" aria-label={t(head)}>
							{list.map(([k, name, d]) => (
								<button key={k} aria-pressed={cur === k} onMouseDown={hold} onClick={() => { send("shapeTo", k); close(); }} title={t(name)} aria-label={t(name)}>
									<Icon d={d} />
								</button>
							))}
						</div>
					))}
					<div className="rb-row rb-foot">
						<button className="wide" aria-pressed={!!info?.pointEdit} disabled={(info?.count ?? 0) > 1} onMouseDown={hold} onClick={() => { send("points"); close(); }}>{t("rbEditPoints")}</button>
					</div>
				</>
			)}
		</Pop>
	);
}

function ShapeGallery({ t, insert, placing }: Ctx) {
	return (
		<Pop label={t("rbShape")} big={t("rbShape")} current={null} icon={<Icon><rect x="2" y="2.5" width="7" height="7" rx="1" /><circle cx="10.5" cy="10.5" r="3.5" /></Icon>}>
			{(close) => (
				<>
					{SHAPE_SETS.map(([head, list]) => (
						<div key={head}>
							<h4>{t(head)}</h4>
							<div className="rb-grid rb-shapes">
								{list.map(([k, name, d]) => (
									<button key={k} aria-pressed={placing === k} onMouseDown={hold} onClick={() => { insert(k); close(); }} title={t(name)} aria-label={t(name)}>
										<Icon d={d} />
									</button>
								))}
							</div>
						</div>
					))}
				</>
			)}
		</Pop>
	);
}

/** 도형 채우기: 홈 · 도형 서식이 함께 쓴다. 색 · 그라데이션 · 그림 (PowerPoint 「도형 채우기」 목록과 같은 차례).
 *  2026.12.04 : 질감을 뺐다. 바둑판 무늬 채우기는 PowerPoint 에서도 옛 꾸밈이라 업무 덱에서 쓰지 않는다 (쪽에 이미 있는 것은 그대로 그리고 내보낸다) */
export function FillPop({ t, info, send, vars }: Ctx) {
	// 그라데이션의 바탕 색 — 지금 채우기 색, 없으면 테마 강조 색
	const base = info?.fill ? "#" + info.fill : cssHex(vars["--accent"] || "#4472C4");
	const disabled = !info;
	return (
		<ColorPop label={t("rbFill")} current={info?.fill} disabled={disabled} vars={vars} onPick={(v) => send("fill", v)} onNone={() => send("fill", "transparent")}
			extra={(close) => (
				<>
					<h4>{t("rbGradient")}</h4>
					{([["light", "rbGradLight"], ["dark", "rbGradDark"]] as const).map(([tone, k]) => (
						<div key={tone} className="rb-row rb-grads" role="group" aria-label={t(k)}>
							{GRADS.map(([dir, name]) => {
								const v = gradCss(base, tone, dir);
								return <button key={dir} style={{ background: v }} onMouseDown={hold} onClick={() => { send("fill", v); close(); }} title={`${t(k)} · ${t(name)}`} aria-label={`${t(k)} · ${t(name)}`} />;
							})}
						</div>
					))}
					<div className="rb-row">
						<button className="wide" onMouseDown={hold} onClick={() => { close(); void pickFillPicture(t("rbPicFill"), send); }} title={t("rbPicFillHint")}>
							<Icon><rect x="2" y="3" width="12" height="10" rx="1" /><path d="M2.5 10.5l3-3 2.5 2.5 2-2 3.5 3.5" /></Icon>{t("rbPicFill")}…
						</button>
					</div>
				</>
			)}>
			<Icon d="M3 9l5-5 5 5-5 5zM12.5 11.5c0 1 .7 1.5 1 1.5" />
		</ColorPop>
	);
}

// ── 그라데이션 · 그림 채우기 (2026.12.01) ──
// 값은 CSS background 하나다 — rt.js 가 그대로 그리고, 내보낼 때 PowerPoint 그라데이션 · 그림 채우기가 된다 (rt.js bgOf · exportPptx putFill).
// 그라데이션 갤러리는 PowerPoint 와 같게 지금 색의 밝은 변형 · 어두운 변형 × 방향 다섯

/** 색 판의 「지금 색」 꼴(RRGGBB). var(--x, 대체) 는 덱 테마 값으로 푼다. 풀지 못하면 null (2026.12.04 · 표 펜 색) */
export function curHex(c: string | null | undefined, vars: Record<string, string>): string | null {
	if (!c) return null;
	const m = /^var\((--[\w-]+)(?:\s*,\s*(.+))?\)$/.exec(c.trim());
	const v = m ? vars[m[1]] || m[2] || "" : c;
	return v.trim() ? cssHex(v).slice(1).toUpperCase() : null;
}
/** CSS 색 → #RRGGBB (테마 변수 값 · 이름 색 모두) */
function cssHex(c: string) {
	const x = document.createElement("canvas").getContext("2d")!;
	x.fillStyle = "#000";
	x.fillStyle = c.trim();
	return String(x.fillStyle).startsWith("#") ? String(x.fillStyle) : "#4472C4";
}
/** 두 색을 k 만큼 섞는다 (0 이면 a, 1 이면 b) */
function mix(a: string, b: string, k: number) {
	const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
	const [x, y] = [p(a), p(b)];
	return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join("");
}
const GRADS: [string, Key][] = [["180deg", "rbGradDown"], ["90deg", "rbGradRight"], ["0deg", "rbGradUp"], ["270deg", "rbGradLeft"], ["radial", "rbGradRadial"]];
/** 밝은 변형은 옅은 색 → 바탕 색, 어두운 변형은 바탕 색 → 짙은 색 */
export function gradCss(base: string, tone: "light" | "dark", dir: string) {
	const [a, b] = tone === "light" ? [mix(base, "#ffffff", 0.6), base] : [base, mix(base, "#000000", 0.45)];
	return dir === "radial" ? `radial-gradient(circle, ${a} 0%, ${b} 100%)` : `linear-gradient(${dir}, ${a} 0%, ${b} 100%)`;
}

/** 그림 채우기 — 고른 그림을 assets/ 에 복사하고 상자에 꽉 차게 (가운데를 두고 넘치는 쪽을 자른다) */
async function pickFillPicture(title: string, send: Ctx["send"]) {
	const st = useDeck.getState();
	const picked = await open({ multiple: false, title, filters: [{ name: title, extensions: [...IMAGE_EXT] }] });
	if (!picked || Array.isArray(picked)) return;
	const name = (picked.split(/[\\/]/).pop() || "image").replace(/[\\/:*?"<>|#%\s]+/g, "_");
	const rel = `assets/${Date.now().toString(36)}-${name}`;
	try { await api.absCopyIn(picked, st.dir, rel); } catch (e) { return st.notify(String(e), "err"); }
	send("fill", `url("../${rel.split("/").map(encodeURIComponent).join("/")}") center / cover no-repeat`);
}

/** 도형 윤곽선 — 색 · 두께 · 대시. 모양 도형(삼각형 · 화살표 · 자유형)도 모양을 따라 긋는다 (rt.js 「모양 도형의 윤곽선 · 그림자」 · 2026.12.02) */
export function OutlinePop({ t, info, send, vars, label }: Ctx & { label?: string }) {
	return (
		<ColorPop label={label ?? t("rbOutline")} current={info?.arrow ? info.color : info?.line?.hex} disabled={!info} vars={vars} onPick={(v) => send("line", { color: v })} onNone={() => send("line", { none: true })}
			extra={
				<>
					<h4>{t("rbWeight")}</h4>
					<div className="rb-row">
						{WEIGHTS.map((w) => (
							<button key={w} className="rb-w" aria-pressed={info?.line != null && Math.abs(info.line.w - w) < 0.51} onMouseDown={hold} onClick={() => send("line", { width: w })} title={`${w}px`}>
								<span style={{ height: w }} />
							</button>
						))}
					</div>
					<h4>{t("rbDash")}</h4>
					<div className="rb-row">
						{([["solid", "rbSolid"], ["dashed", "rbDashed"], ["dotted", "rbDotted"]] as const).map(([v, k]) => (
							<button key={v} className="rb-dash" aria-pressed={!!info?.line && info.dash === v} onMouseDown={hold} onClick={() => send("line", { dash: v })} title={t(k)} aria-label={t(k)}>
								<span style={{ borderTopStyle: v }} />
							</button>
						))}
					</div>
					{/* 화살표 · 선 — PowerPoint 「도형 윤곽선 › 화살표」의 시작 · 끝 유형과 크기 (2026.12.01) */}
					{info?.heads && (
						<>
							<h4>{t("rbArrows")}</h4>
							{(["begin", "end"] as const).map((side) => (
								<div key={side} className="rb-row rb-heads" role="group" aria-label={t(side === "begin" ? "rbArrowBegin" : "rbArrowEnd")}>
									<span className="rb-hlbl">{t(side === "begin" ? "rbArrowBegin" : "rbArrowEnd")}</span>
									{HEAD_KINDS.map(([k, name]) => (
										<button key={k} aria-pressed={info.heads![side] === k} onMouseDown={hold} onClick={() => send("line", { [side]: k })} title={t(name)} aria-label={t(name)}>
											<HeadIcon side={side} kind={k} />
										</button>
									))}
								</div>
							))}
							<div className="rb-row rb-heads" role="group" aria-label={t("rbArrowSize")}>
								<span className="rb-hlbl">{t("rbArrowSize")}</span>
								{([["sm", "rbSmall"], ["med", "rbMedium"], ["lg", "rbLarge"]] as const).map(([v, k]) => (
									<button key={v} className="wide" aria-pressed={info.heads!.size === v} onMouseDown={hold} onClick={() => send("line", { size: v })}>{t(k)}</button>
								))}
							</div>
						</>
					)}
				</>
			}>
			<Icon><rect x="3" y="3" width="10" height="10" rx="1" strokeDasharray="2 1.6" /></Icon>
		</ColorPop>
	);
}

// ── 빠른 스타일 · 도형 효과 (2026.12.01) ──
// 빠른 스타일은 PowerPoint 처럼 테마 색 × 여섯 세기(윤곽선 · 채우기 · 채우기만 · 연한 채우기 · 그라데이션 · 강한 효과). 고르면 채우기 · 윤곽선 · 글자 색 · 그림자를 한 번에 (되돌리기 한 칸)
// 도형 효과는 그림자 · 네온 · 부드러운 가장자리: 내보내면 PowerPoint 도형 효과(effectLst · sp3d · scene3d)가 된다 (rt.js setFx · exportPptx putEffects · put3d)
// 2026.12.04 : 반사 · 입체 효과 · 3차원 회전 · 미리 설정을 리본에서 뺐다. PowerPoint 2007 시절 꾸밈이라 업무 덱에서 쓰지 않고, 화면은 PowerPoint 와 가깝게만 그렸다.
//   쪽에 이미 있는 효과(--fx-bevel · --fx-3d · 반사)는 지금처럼 그리고 PPTX 로 내보낸다 (rt.js · exportPptx 는 그대로)
type QStyle = { fill: string; line: { w: number; color: string } | null; text: string; shadow?: boolean };
const QS_NAMES: Key[] = ["qs_outline", "qs_fill", "qs_fillOnly", "qs_light", "qs_grad", "qs_intense"];
/** 밝은 색 위에는 짙은 글자, 짙은 색 위에는 흰 글자 */
const textOn = (hex: string) => {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? "#222222" : "#ffffff";
};
export function quickStyles(c: string): QStyle[] {
	const tc = textOn(c);
	return [
		{ fill: "#ffffff", line: { w: 1, color: c }, text: "#222222" },
		{ fill: c, line: { w: 1, color: mix(c, "#000000", 0.3) }, text: tc },
		{ fill: c, line: null, text: tc },
		{ fill: mix(c, "#ffffff", 0.8), line: { w: 1, color: c }, text: mix(c, "#000000", 0.45) },
		{ fill: `linear-gradient(180deg, ${mix(c, "#ffffff", 0.45)} 0%, ${c} 100%)`, line: null, text: tc },
		{ fill: c, line: null, text: tc, shadow: true },
	];
}
/** 테마 색 — 글자 색 · 강조 색 · 보조 색(--c1 …), 일곱까지 */
function themeColors(vars: Record<string, string>) {
	const keys = ["--ink", "--accent", ...Object.keys(vars).filter((v) => /^--c\d$/.test(v)).sort()].filter((v) => vars[v]);
	const list = [...new Set(keys.map((v) => cssHex(vars[v]).toLowerCase()))];
	for (const f of ["#4472c4", "#ed7d31", "#a5a5a5", "#ffc000", "#5b9bd5", "#70ad47"]) if (list.length < 7 && !list.includes(f)) list.push(f);
	return list.slice(0, 7);
}
export function QuickStylePop({ t, info, send, vars }: Ctx) {
	const colors = themeColors(vars);
	return (
		<Pop label={t("rbQuickStyles")} big={t("rbQuickStyles")} disabled={!info || !!info.image || !!info.arrow} className="rb-qs"
			icon={<Icon><rect x="2" y="3" width="12" height="10" rx="2" /><path d="M5 6.5h6M5 9.5h4" /></Icon>}>
			{(close) => (
				<div className="rb-qsgrid" style={{ gridTemplateColumns: `repeat(${colors.length}, 1fr)` }}>
					{QS_NAMES.flatMap((name, row) => colors.map((c) => {
						const q = quickStyles(c)[row];
						return (
							<button key={name + c} onMouseDown={hold} onClick={() => { send("qstyle", q); close(); }} title={t(name)} aria-label={t(name)}
								style={{ background: q.fill, border: q.line ? `${q.line.w}px solid ${q.line.color}` : "1px solid transparent", color: q.text, boxShadow: q.shadow ? "0 2px 5px rgba(0,0,0,.35)" : undefined }}>가</button>
						);
					}))}
				</div>
			)}
		</Pop>
	);
}
const SHADOWS: [string, Key][] = [["0 4px 8px rgba(0,0,0,0.3)", "sh_down"], ["4px 4px 8px rgba(0,0,0,0.3)", "sh_dr"], ["0 0 10px rgba(0,0,0,0.35)", "sh_center"], ["-4px 4px 8px rgba(0,0,0,0.3)", "sh_dl"], ["0 -4px 8px rgba(0,0,0,0.3)", "sh_up"]];
/** 네온 크기 (pt) — PowerPoint 갤러리의 5 · 8 · 11pt. 쪽 px 로는 pt ÷ 0.75 */
const GLOWS = [5, 8, 11];
const SOFTS = [1.25, 2.5, 5, 10, 25];
/** 두 CSS 색이 같은가 — 표기(0.6 · .6 · 띄어쓰기)가 달라도 캔버스가 같은 꼴로 읽는다 */
const sameColor = (a: string, b: string) => { const x = document.createElement("canvas").getContext("2d")!; x.fillStyle = a; const p = String(x.fillStyle); x.fillStyle = b; return p === String(x.fillStyle); };
const rgba = (hex: string, a: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")}, ${a})`;
export function EffectsPop({ t, info, send, vars }: Ctx) {
	const fx = info?.fx;
	const colors = themeColors(vars).slice(1, 7);
	const px = (pt: number) => Math.round((pt / 0.75) * 10) / 10;
	const tile = (key: string, title: string, style: React.CSSProperties, on: boolean, run: () => void, close: () => void) => (
		<button key={key} className="rb-fxt" aria-pressed={on} onMouseDown={hold} onClick={() => { run(); close(); }} title={title} aria-label={title}><i style={style} /></button>
	);
	return (
		<Pop label={t("rbShapeEffects")} disabled={!info || !!info.image || !!info.arrow} className="rb-fx"
			icon={<Icon><rect x="3" y="3" width="8.5" height="8.5" rx="1.5" /><path d="M13.5 5.5v8h-8" /><path d="M12.5 1.5l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z" strokeWidth="1" /></Icon>}>
			{(close) => (
				<>
					{/* 리본에서 뺀 효과(반사 · 입체 효과 · 3차원 회전)가 이미 걸린 도형이면 걷어 낼 칸 하나를 맨 위에 둔다 (2026.12.04).
					    더하는 칸을 뺄 때 「없음」 칸도 함께 빠져, 예전 덱 · Claude 가 쓴 HTML 의 효과를 지울 길이 없었다 */}
					{(fx?.reflect || fx?.bevel || fx?.cam) && (
						<div className="rb-row">
							<button className="wide" onMouseDown={hold} onClick={() => { send("fx", { reflect: null, bevel: null, cam: null }); close(); }}>{t("rbFxClearOld")}</button>
						</div>
					)}
					<h4>{t("rbFxShadow")}</h4>
					<div className="rb-row rb-fxrow">
						{tile("none", t("rbFxNone"), {}, !fx?.shadow, () => send("fx", { shadow: null }), close)}
						{SHADOWS.map(([v, k]) => tile(k, t(k), { boxShadow: v.replace(/(\d+)px/g, (_, n) => `${Math.round(+n / 2)}px`) }, fx?.shadow === v, () => send("fx", { shadow: v }), close))}
					</div>
					<h4>{t("rbFxGlow")}</h4>
					<div className="rb-row rb-fxrow">
						{tile("none", t("rbFxNone"), {}, !fx?.glow, () => send("fx", { glow: null }), close)}
					</div>
					{GLOWS.map((pt) => (
						<div key={pt} className="rb-row rb-fxrow">
							{colors.map((c) => tile(c + pt, `${t("rbFxGlow")} ${pt}pt`, { boxShadow: `0 0 ${Math.round(px(pt) / 2)}px ${Math.round(px(pt) / 6)}px ${rgba(c, 0.6)}` }, !!fx?.glow && Math.abs(fx.glow.r - px(pt)) < 0.5 && sameColor(fx.glow.color, rgba(c, 0.6)), () => send("fx", { glow: { r: px(pt), color: rgba(c, 0.6) } }), close))}
						</div>
					))}
					<h4>{t("rbFxSoft")}</h4>
					<div className="rb-row rb-fxrow">
						{tile("none", t("rbFxNone"), {}, !fx?.soft, () => send("fx", { soft: 0 }), close)}
						{SOFTS.map((pt) => tile("s" + pt, `${pt}pt`, { boxShadow: `inset 0 0 ${Math.max(1, px(pt) / 2)}px ${Math.max(1, px(pt) / 3)}px var(--raise)` }, !!fx?.soft && Math.abs(fx.soft - px(pt)) < 0.5, () => send("fx", { soft: px(pt) }), close))}
					</div>
				</>
			)}
		</Pop>
	);
}

// 화살촉 종류 — 이름은 PowerPoint 한국어판 「화살표 유형」
const HEAD_KINDS: [string, Key][] = [["none", "hd_none"], ["triangle", "hd_triangle"], ["arrow", "hd_arrow"], ["stealth", "hd_stealth"], ["diamond", "hd_diamond"], ["oval", "hd_oval"]];
/** 화살촉 그림 — 선 한 줄과 그 끝(begin 은 왼쪽, end 는 오른쪽)의 촉 */
function HeadIcon({ side, kind }: { side: "begin" | "end"; kind: string }) {
	const flip = side === "begin" ? "translate(28 0) scale(-1 1)" : undefined;
	const head: Record<string, React.ReactNode> = {
		triangle: <path d="M19 2.5L26 6l-7 3.5z" fill="currentColor" />,
		arrow: <path d="M19.5 2.5L26 6l-6.5 3.5" fill="none" />,
		stealth: <path d="M19 2.5L26 6l-7 3.5 2-3.5z" fill="currentColor" />,
		diamond: <path d="M23 2.5L26.5 6 23 9.5 19.5 6z" fill="currentColor" />,
		oval: <circle cx="23" cy="6" r="3" fill="currentColor" />,
	};
	return (
		<svg width="28" height="12" viewBox="0 0 28 12" aria-hidden>
			<g transform={flip}><path d={`M2 6H${kind === "none" ? 26 : kind === "oval" || kind === "diamond" ? 21 : 22}`} />{head[kind]}</g>
		</svg>
	);
}

/** 글꼴 목록: 찾기 칸이 붙은 판. 이름을 그 글꼴로 그리고, 맨 위에 「테마 글꼴」(직접 준 글꼴 걷기)을 둔다 */
function FontList({ t, disabled, current, pick }: { t: Ctx["t"]; disabled: boolean; current: string; pick: (f: string) => void }) {
	const [fams, setFams] = useState<string[]>([]);
	const [q, setQ] = useState("");
	useEffect(() => { families().then(setFams, () => {}); }, []);
	const shown = useMemo(() => fams.filter((f) => !q || f.toLowerCase().includes(q.toLowerCase())).slice(0, 300), [fams, q]);
	return (
		<Pop label={t("rbFontList")} icon={null} disabled={disabled} className="rb-fonts" chip="rb-sizes" alignPrev>
			{(close) => (
				<>
					<input className="rb-find" autoFocus value={q} placeholder={t("rbFontFind")} aria-label={t("rbFontFind")} spellCheck={false}
						onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) { pick(shown[0]); close(); } }} />
					<div className="rb-flist" role="listbox" aria-label={t("rbFontList")}>
						{!q && <button role="option" aria-selected={false} onClick={() => { pick(""); close(); }}>{t("rbFontTheme")}</button>}
						{shown.map((f) => (
							<button key={f} role="option" aria-selected={f === current} style={{ fontFamily: `'${f}'` }} onClick={() => { pick(f); close(); }}>{f}</button>
						))}
						{!shown.length && <span className="rb-empty">{t("rbFontNone")}</span>}
					</div>
				</>
			)}
		</Pop>
	);
}

/** 자동 레이아웃 틀의 값 — 방향 · 간격(px) · 맞춤 · 격자 열 수 (rt.js layoutOf) */
export interface Layout { dir: "row" | "col" | "grid"; gap: number; align: "start" | "center" | "end" | "stretch"; cols: number }
const GAPS = [0, 8, 16, 24, 32, 48];

/** 자동 레이아웃 메뉴 — 「자동 레이아웃 추가」(고른 것을 가로 줄 · 세로 줄 · 격자 틀로)와 「자동 레이아웃」(고른 틀의 방향 · 맞춤 · 간격 · 열 수).
 *  정렬 메뉴와 쪽 우클릭이 함께 쓴다. all 이면 못 쓰는 것도 흐리게 두고(정렬 메뉴), 아니면 쓸 수 있는 것만 (우클릭) · 2026.12.03 #186 */
export function layoutItems(t: ReturnType<typeof useT>, info: SelInfo | null, send: (cmd: string, v?: unknown) => void, all = false): MenuItem[] {
	const out: MenuItem[] = [];
	if (all || info?.framable) out.push({
		label: t("rbFrameWrap"), disabled: !info?.framable,
		sub: [
			{ label: t("rbLayAuto"), kbd: "Shift+A", run: () => send("frame", "auto") },
			{ label: t("rbLayRow"), run: () => send("frame", "row") },
			{ label: t("rbLayCol"), run: () => send("frame", "col") },
			{ label: t("rbLayGrid"), run: () => send("frame", "grid") },
		],
	});
	const L = info?.layout;
	if (all || L) {
		const set = (v: Partial<Layout>) => () => send("frameSet", v);
		const ends: [Layout["align"], string][] = L?.dir === "col" ? [["start", t("rbLayLeft")], ["center", t("rbLayMiddle")], ["end", t("rbLayRight")]] : [["start", t("rbLayTop")], ["center", t("rbLayMiddle")], ["end", t("rbLayBottom")]];
		const gaps = L && !GAPS.includes(L.gap) ? [...GAPS, L.gap].sort((a, b) => a - b) : GAPS;
		out.push({
			label: t("rbAutoLayout"), disabled: !L,
			sub: !L ? [] : [
				{ label: t("rbLayRow"), checked: L.dir === "row", run: set({ dir: "row" }) },
				{ label: t("rbLayCol"), checked: L.dir === "col", run: set({ dir: "col" }) },
				{ label: t("rbLayGrid"), checked: L.dir === "grid", run: set({ dir: "grid" }) },
				"-",
				...ends.map(([a, label]) => ({ label, checked: L.align === a, run: set({ align: a }) })),
				{ label: t("rbLayStretch"), checked: L.align === "stretch", run: set({ align: "stretch" }) },
				"-",
				...gaps.map((g) => ({ label: t("rbLayGap").replace("{n}", String(g)), checked: L.gap === g, run: set({ gap: g }) })),
				...(L.dir === "grid" ? ["-" as const, ...[1, 2, 3, 4, 5, 6].map((c) => ({ label: t("rbLayCols").replace("{n}", String(c)), checked: L.cols === c, run: set({ cols: c }) }))] : []),
			],
		});
	}
	return out;
}

/** 자동 레이아웃 · 컴포넌트: Figma 에서 가져온 두 기능의 리본 자리 (도형 서식 · 2026.12.04).
 *  전에는 정렬 ▾ 안 하위 메뉴 · 우클릭 · 단축키(Shift+A · Ctrl+Alt+K)로만 닿아 있는 줄 몰랐다. 메뉴는 우클릭과 같은 항목이다 */
function FigmaGrp({ t, info, send, win }: Ctx) {
	const L = info?.layout;
	const comp = remote ? [] : compItems(t, info, (what) => {
		if (what === "make") return send("comp");
		const st = useDeck.getState();
		void compAct(win.current, st.deck?.slides[st.current]?.id, what, t);
	});
	// 하위 메뉴는 바로 펼친다: 자동 레이아웃이 있으면 그 설정(맨 끝 항목), 없으면 추가 갈래 · 컴포넌트 인스턴스면 반영 · 되돌리기 · 분리
	const subOf = (x: MenuItem | undefined): MenuItem[] => (x && x !== "-" && x.sub) || [];
	const compMenu = comp.length === 1 && subOf(comp[0]).length ? subOf(comp[0]) : comp;
	return (
		<Grp label={t("rbFigmaGrp")}>
			<Big icon={<Icon><rect x="1.5" y="3" width="13" height="10" rx="1.5" /><rect x="3.5" y="5.5" width="3" height="5" rx=".5" /><rect x="9.5" y="5.5" width="3" height="5" rx=".5" /><path d="M7.5 8h1" /></Icon>}
				label={t("rbAutoLayout")} title={`${t(L ? "rbAutoLayout" : "rbFrameWrap")} (Shift+A)`} disabled={!L && !info?.framable}
				menu={(e) => openMenu(e, [
					...(L ? subOf(layoutItems(t, info, send).at(-1)) : layoutItems(t, info, send).flatMap(subOf)),
					...(info?.frame ? ["-" as const, { label: t("rbFrameUnwrap"), kbd: "Ctrl+Shift+G", run: () => send("ungroup") }] : []),
				])} />
			<Big icon={<Icon><path d="M8 1.8l2.6 2.6L8 7 5.4 4.4zM8 9l2.6 2.6L8 14.2l-2.6-2.6zM4.4 5.4L7 8l-2.6 2.6L1.8 8zM11.6 5.4L14.2 8l-2.6 2.6L9 8z" /></Icon>}
				label={t("compTitle")} title={`${t("compMake")} (Ctrl+Alt+K)`} disabled={!compMenu.length}
				menu={(e) => openMenu(e, compMenu)} />
		</Grp>
	);
}

/** 정렬(앞뒤 순서 · 그룹) · 맞춤(하나면 쪽에, 여럿이면 서로에게 · 간격 같게) · 회전: 홈의 그리기와 도형 서식이 함께 쓴다 (PowerPoint 「정렬」) */
function Arrange({ t, info, send }: Pick<Ctx, "t" | "info" | "send">) {
	const many = (info?.count ?? 0) > 1;
	return (
		<>
			<button title={t("rbArrange")} aria-label={t("rbArrange")}
				onClick={(e) => openMenu(e, [
					{ label: t("rbFront"), run: () => send("arrange", "front"), disabled: !info?.abs },
					{ label: t("rbForward"), run: () => send("arrange", "forward"), disabled: !info?.abs },
					{ label: t("rbBackward"), run: () => send("arrange", "backward"), disabled: !info?.abs },
					{ label: t("rbBack"), run: () => send("arrange", "back"), disabled: !info?.abs },
					"-",
					{ label: t("rbGroup"), kbd: "Ctrl+G", run: () => send("group"), disabled: !info?.groupable },
					{ label: t(info?.frame ? "rbFrameUnwrap" : "rbUngroup"), kbd: "Ctrl+Shift+G", run: () => send("ungroup"), disabled: !info?.grouped },
					...layoutItems(t, info, send, true),
					"-",
					{ label: `${t("rbSelPane")}…`, run: () => useSelPane.getState().setOpen(true) },
				])}>
				<Icon><rect x="2" y="2" width="8" height="8" rx="1" /><path d="M12 6h2v8H6v-2" /></Icon><Caret />
			</button>
			<button disabled={!info?.box} title={t("rbAlign")} aria-label={t("rbAlign")}
				onClick={(e) => openMenu(e, [
					{ label: t("rbToLeft"), run: () => send("alignTo", "left") },
					{ label: t("rbToCenter"), run: () => send("alignTo", "center") },
					{ label: t("rbToRight"), run: () => send("alignTo", "right") },
					"-",
					{ label: t("rbToTop"), run: () => send("alignTo", "top") },
					{ label: t("rbToMiddle"), run: () => send("alignTo", "middle") },
					{ label: t("rbToBottom"), run: () => send("alignTo", "bottom") },
					"-",
					{ label: t("rbDistH"), run: () => send("distribute", "h"), disabled: !many || (info?.count ?? 0) < 3 },
					{ label: t("rbDistV"), run: () => send("distribute", "v"), disabled: !many || (info?.count ?? 0) < 3 },
				])}>
				<Icon d="M2.5 2v12M5 4.5h8v3H5zM5 9.5h5v3H5z" /><Caret />
			</button>
			<button disabled={!info?.turn} title={t("rbRotate")} aria-label={t("rbRotate")}
				onClick={(e) => openMenu(e, [
					{ label: t("rbRotR"), run: () => send("rotate", 90) },
					{ label: t("rbRotL"), run: () => send("rotate", -90) },
					"-",
					{ label: t("rbFlipV"), checked: !!info?.flipV, run: () => send("flip", "y") },
					{ label: t("rbFlipH"), checked: !!info?.flipH, run: () => send("flip", "x") },
				])}>
				<Icon d="M12.5 7.5A4.5 4.5 0 1 1 9.5 3.3M9 1.5l1 2-2 1" /><Caret />
			</button>
		</>
	);
}

function InsertTab(c: Ctx) {
	const { t, info, send, insert, placing, win, onDone } = c;
	const tool = useDeck((s) => s.tool);
	const setTool = useDeck((s) => s.setTool);
	const lang = useSettings((s) => s.s.lang);
	const toSelect = () => { if (tool !== "select") setTool("select"); };
	const [grid, setGrid] = useState({ r: 0, c: 0 });
	const size = (r: number, c: number) => t("rbTableN").replace("{c}", String(c)).replace("{r}", String(r));
	return (
		<>
			<SlidesGrp {...c} full={false} />
			<Grp label={t("rbTable")}>
				<Pop label={t("rbTableInsert")} big={t("rbTable")} icon={<Icon><rect x="2" y="2.5" width="12" height="11" rx="1" /><path d="M2 6h12M2 9.5h12M6 2.5v11M10 2.5v11" /></Icon>}>
					{(close) => (
						<>
							<h4>{grid.r ? size(grid.r, grid.c) : t("rbTableInsert")}</h4>
							<div className="rb-grid" onMouseLeave={() => setGrid({ r: 0, c: 0 })}>
								{Array.from({ length: 6 * 8 }, (_, i) => {
									const r = Math.floor(i / 8) + 1, c = (i % 8) + 1;
									return (
										<button key={i} aria-pressed={r <= grid.r && c <= grid.c} onMouseEnter={() => setGrid({ r, c })} onFocus={() => setGrid({ r, c })}
											onClick={() => { toSelect(); send("table", { r, c }); close(); }} aria-label={size(r, c)} />
									);
								})}
							</div>
						</>
					)}
				</Pop>
			</Grp>
			<Grp label={t("rbImages")}>
				<Big icon={<Icon><rect x="2" y="3" width="12" height="10" rx="1" /><path d="M2.5 11.5l3.5-3.5 3 3 2-2 2.5 2.5" /><circle cx="10.5" cy="6" r="1" /></Icon>} label={t("rbImage")}
					onClick={() => { onDone(); void insertImage(win, t("rbImage"), toSelect); }} />
			</Grp>
			<Grp label={t("rbIllust")}>
				<ShapeGallery {...c} />
				<ChartInsert {...c} toSelect={toSelect} />
				{/* 투표 — 발표를 보는 사람들이 보기를 눌러 고르는 상자 (polls.ts · Figma Slides 「라이브 상호작용」 · 2026.12.03) */}
				<Big icon={<Icon><rect x="2" y="2.5" width="12" height="11" rx="1" /><path d="M4.5 6h4.5M4.5 9h7M4.5 12h2.5" /></Icon>} label={t("rbPoll")} title={t("rbPollHint")}
					onClick={() => { toSelect(); send("paste", pollHtml(t, (({ deck, current }) => deck && slideSize(deck, deck.slides[current]))(useDeck.getState()) ?? undefined)); }} />
				<IconPop t={t} win={win} onDone={onDone} />
				{/* 컴포넌트 — 이 덱에서 만든 부품을 넣는다. 넣은 것은 원본을 따라간다 (CompMenu.tsx · 2026.12.03) */}
				{!remote && <CompInsert win={win} onDone={onDone} />}
			</Grp>
			<Grp label={t("rbLinks")}>
				<Big icon={<Icon d="M7 9a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8M9 7a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8" />} label={t("linkInsert")} title={`${t("linkInsert")} (Ctrl+K)`}
					disabled={!info} onClick={() => { useFind.getState().show("link"); onDone(); }} />
				{/* 동작 설정 — 누르거나 마우스를 올리면 슬라이드 · 웹 페이지로 (2026.12.01). 쇼에서 따라가고 PPTX 에는 PowerPoint 동작으로 나간다 */}
				<Big icon={<Icon d="M3 2.5l8 6-3.4.6 2 3.9-1.6.8-2-3.9L3.5 12z" />} label={t("rbAction")} title={t("rbActionHint")}
					disabled={!info} onClick={() => { useFind.getState().show("action"); onDone(); }} />
				{/* 확대/축소 (2026.12.01) — 다른 쪽 · 구역으로 확대해 들어가는 미리 보기. 쇼에서 들어갔다가 돌아온다 (Zoom.tsx) */}
				<Big icon={<Icon><rect x="1.5" y="2.5" width="13" height="11" rx="1" /><rect x="3.5" y="4.5" width="4.5" height="3.5" rx=".5" /><path d="M8 8l4 3.5M10 11.5h2V9.5" /></Icon>} label={t("rbZoomIns")} title={t("rbZoomInsHint")}
					menu={(e) => openMenu(e, ([["summary", "zoomSummary"], ["section", "zoomSection"], ["slide", "zoomSlide"]] as const).map(([k, l]) => ({ label: t(l), run: () => { useZoomKind.getState().set(k); useFind.getState().show("zoom"); onDone(); } })))} />
			</Grp>
			<Grp label={t("rbText")}>
				<Big icon={<Icon><rect x="2.5" y="3" width="11" height="10" rx="1" /><path d="M5.5 6h5M8 6v5" /></Icon>} label={t("rbTextbox")} pressed={placing === "text"} onClick={() => insert("text")} />
				{/* 머리글/바닥글 · 슬라이드 번호 — 같은 창을 연다 (PowerPoint 와 같다). 값은 덱에 두고 쪽 위에 따로 그린다 (headerFooter.ts) */}
				<Big icon={<Icon><rect x="2" y="2.5" width="12" height="11" rx="1" /><path d="M4 11.5h3M9.5 11.5h2.5" /></Icon>} label={t("rbHeaderFooter")} onClick={() => { onDone(); appCmd("headerFooter"); }} />
				<Col>
					<button className="wide" onClick={() => { onDone(); appCmd("headerFooter"); }} title={t("rbSlideNum")}>
						<Icon><rect x="2.5" y="2.5" width="11" height="11" rx="1" /><path d="M9.5 9.5h2v2M10.5 9.5v2" /></Icon>{t("rbSlideNum")}
					</button>
					{/* 날짜 및 시간 — 글이 들어갈 자리(고치는 글 · 글 상자)에 오늘 날짜를 글로 넣는다. 한글 꼴은 Intl 이 준다 (2026. 11. 30. · 2026년 11월 30일 …) */}
					<button className="wide" disabled={!info?.text} title={info?.text ? t("rbDate") : `${t("rbDate")} · ${t("rbSymbolHint")}`}
						onClick={(e) => openMenu(e, dateFormats(lang).map((s) => ({ label: s, run: () => send("symbol", s) })))}>
						<Icon><rect x="2.5" y="3.5" width="11" height="10" rx="1" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" /></Icon>{t("rbDate")}<Caret />
					</button>
				</Col>
			</Grp>
			<Grp label={t("rbSymbol")}>
				{/* 수식 — 수식을 골랐으면 그 식을 고친다 (두 번 누르기와 같다) */}
				<Big icon={<Icon d="M3 4h7M5 4v8.5M8.5 4v8.5M11 8.5l3 4M14 8.5l-3 4" />} label={info?.eq != null ? t("eqEditTitle") : t("rbEquation")} title={t("rbEquationHint")}
					onClick={() => useEq.getState().show(info?.eq ?? "", info?.eq != null)} />
				{/* 기호는 글이 들어갈 자리가 있을 때만: 고르지 않았거나 글 덩이가 여럿인 상자면 넣을 곳이 없다 */}
				<Pop label={info?.text ? t("rbSymbol") : `${t("rbSymbol")} · ${t("rbSymbolHint")}`} disabled={!info?.text} big={t("rbSymbol")} icon={<Icon d="M12.5 13H9.5v-1.5a4.5 4.5 0 1 0-3 0V13h-3" />}>
					{(close) => (
						<>
							<h4>{t("rbSymbol")}</h4>
							<div className="rb-sym">
								{SYMBOLS.map((s) => <button key={s} onMouseDown={hold} onClick={() => { send("symbol", s); close(); }} title={s}>{s}</button>)}
							</div>
						</>
					)}
				</Pop>
			</Grp>
			{/* 미디어 — 이 PC 의 파일만 (PowerPoint 「이 디바이스」). 온라인 비디오는 쪽이 오프라인이라 넣지 않는다 */}
			<Grp label={t("rbMedia")}>
				<Big icon={<Icon><rect x="1.5" y="3.5" width="10" height="9" rx="1" /><path d="M11.5 6.5l3-2v7l-3-2" /></Icon>} label={t("rbVideo")} title={t("rbVideoHint")}
					onClick={() => { c.onDone(); void insertMedia(win, "video", t); }} />
				<Big icon={<Icon d="M2.5 6h3l4-3v10l-4-3h-3zM11.5 5.5a3.5 3.5 0 0 1 0 5M13 3.5a6 6 0 0 1 0 9" />} label={t("rbAudio")} title={t("rbAudioHint")}
					onClick={() => { c.onDone(); void insertMedia(win, "audio", t); }} />
			</Grp>
		</>
	);
}

/** 넣을 수 있는 비디오 · 오디오 — 웹뷰(WebView2)가 재생하는 꼴. mov 는 H.264 면 재생되지만 아니면 못 한다 */
const VIDEO_EXT = ["mp4", "m4v", "webm", "mov"];
const AUDIO_EXT = ["mp3", "m4a", "aac", "wav", "ogg"];

/** 비디오 · 오디오 넣기 — 고른 파일을 assets/ 에 복사하고, 비디오면 첫 장면을 그림으로 떠 둔다(쪽 · PowerPoint 표지).
 *  첫 장면을 뜨지 못하면(이 웹뷰가 못 여는 꼴) 넣기 전에 알린다 — 쪽에 넣어도 재생되지 않는다 */
async function insertMedia(win: React.MutableRefObject<Window | null>, kind: "video" | "audio", t: Ctx["t"]) {
	const st = useDeck.getState();
	const title = kind === "video" ? t("rbVideo") : t("rbAudio");
	const picked = await open({ multiple: false, title, filters: [{ name: title, extensions: kind === "video" ? VIDEO_EXT : AUDIO_EXT }] });
	if (!picked || Array.isArray(picked)) return;
	const name = (picked.split(/[\\/]/).pop() || kind).replace(/[\\/:*?"<>|#%\s]+/g, "_");
	const rel = `assets/${Date.now().toString(36)}-${name}`;
	try {
		await api.absCopyIn(picked, st.dir, rel);
	} catch (e) {
		return st.notify(String(e), "err");
	}
	const src = "../" + rel.split("/").map(encodeURIComponent).join("/");
	if (kind === "audio") return tell(win.current, { t: "cmd", cmd: "media", v: { kind, src } });
	try {
		const { jpeg, w, h } = await posterOf(deckUrl(st.id, rel));
		await api.writeBytes(st.dir, rel + ".poster.jpg", jpeg);
		tell(win.current, { t: "cmd", cmd: "media", v: { kind, src, poster: src + ".poster.jpg", w, h } });
	} catch {
		st.notify(t("rbVideoCannot").replace("{name}", name), "err");
	}
}

/** 비디오의 첫 장면 — 0.5초(짧으면 1/10) 자리를 JPEG 로. 덱 주소는 다른 출처라 crossOrigin 으로 연다 (deck:// 이 ACAO * 를 단다) */
function posterOf(url: string): Promise<{ jpeg: Uint8Array; w: number; h: number }> {
	return new Promise((ok, no) => {
		const v = document.createElement("video");
		v.crossOrigin = "anonymous";
		v.muted = true;
		v.preload = "auto";
		const timer = setTimeout(() => no(new Error("timeout")), 15000);
		v.onerror = () => { clearTimeout(timer); no(new Error("video")); };
		v.onloadedmetadata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 10); };
		v.onseeked = () => {
			clearTimeout(timer);
			const c = document.createElement("canvas");
			c.width = v.videoWidth || 1280;
			c.height = v.videoHeight || 720;
			c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
			c.toBlob(async (b) => (b ? ok({ jpeg: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height }) : no(new Error("jpeg"))), "image/jpeg", 0.88);
		};
		v.src = url;
	});
}

/** 날짜 및 시간의 꼴 — PowerPoint 「날짜 및 시간」 목록처럼 오늘을 여러 꼴로. 한국어면 2026. 11. 30. · 2026년 11월 30일 · 2026년 11월 30일 월요일 · 11월 30일 (월) · 오후 6:40 */
function dateFormats(lang: string, now = new Date()) {
	const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, o).format(now);
	const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
	return [...new Set([
		f({ year: "numeric", month: "numeric", day: "numeric" }),
		f({ year: "numeric", month: "long", day: "numeric" }),
		f({ year: "numeric", month: "long", day: "numeric", weekday: "long" }),
		f({ month: "long", day: "numeric", weekday: "short" }),
		iso,
		f({ hour: "numeric", minute: "2-digit" }),
	])];
}

/** 높이 · 너비(cm) — 도형 서식 · 그림 서식의 「크기」 */
export function DimFields({ t, info, send }: Pick<Ctx, "t" | "info" | "send">) {
	const cm = (px?: number) => (px == null ? "" : (Math.round(px * CM * 100) / 100).toFixed(2));
	const dim = (k: "width" | "height", text: string) => {
		const v = parseLen(text) ?? NaN;
		const cur = k === "width" ? info?.w : info?.h;
		if (!(v > 0 && v <= 200 && cur != null && Math.abs(v / CM - cur) >= 0.5)) return;
		// 그림은 가로 세로 비율을 지킨다 — 손잡이 끌기 · Shift+방향키와 같다 (PowerPoint 그림의 「가로 세로 비율 고정」 기본값). 2026.12.02 : 전에는 칸으로 바꾸면 그림이 찌그러졌다
		const w = info?.w, h = info?.h;
		if (info?.image && w && h) {
			const px = v / CM, r = h / w;
			return send("dim", k === "width" ? { width: px, height: px * r } : { width: px / r, height: px });
		}
		send("dim", { [k]: v / CM });
	};
	const dimField = (k: "width" | "height", label: Key) => (
		<label className="rb-dim" title={t(label)}>
			<span aria-hidden>{k === "height" ? "↕" : "↔"}</span>
			<Field value={cm(k === "width" ? info?.w : info?.h)} commit={(v) => dim(k, v)} label={t(label)} disabled={!info?.box} mono step={0.1} min={0.01} />
			<span className="unit">cm</span>
		</label>
	);
	return <>{dimField("height", "rbHeight")}{dimField("width", "rbWidth")}</>;
}

// ── 텍스트 방향 · 단 · 여백 (2026.12.02) ── 홈 › 단락 과 도형 서식 › 텍스트 상자 가 함께 쓴다. 값은 rt.js setDir · setTextCols · setInset 이 쪽 HTML 에 쓴다
/** 텍스트 방향 — 가로 · 90° · 270° · 스택형 (표 칸과 같은 넷). 표 칸 안이면 표 레이아웃 탭의 것을 쓴다 */
function TextDirBtn({ t, info, send, wide }: Ctx & { wide?: boolean }) {
	const dis = !info || !!info.image || !!info.cell;
	const d = TEXT_DIRS.find(([v]) => v === (info?.tdir ?? "horz")) ?? TEXT_DIRS[0];
	return (
		<button className={wide ? "wide" : undefined} disabled={dis} title={t("rbTextDir")} aria-label={t("rbTextDir")}
			onClick={(e) => openMenu(e, TEXT_DIRS.map(([v, k]) => ({ label: t(k), checked: info?.tdir === v, run: () => send("tdir", v) })))}>
			<Icon d={d[2]} />{wide && t("rbTextDir")}<Caret />
		</button>
	);
}

// 단 그림 — 한 단 · 두 단 · 세 단
const COL_ICONS = ["M3 4h10M3 7h10M3 10h10M3 13h10", "M2.5 4h4.5M2.5 7h4.5M2.5 10h4.5M9 4h4.5M9 7h4.5M9 10h4.5", "M2 4h3M2 7h3M2 10h3M6.5 4h3M6.5 7h3M6.5 10h3M11 4h3M11 7h3M11 10h3"];

/** 단 — 한 단 · 두 단 · 세 단과 기타 단(개수 · 간격 cm). PowerPoint 처럼 단 수를 바꿔도 지금 간격은 그대로 둔다 (처음은 PowerPoint 와 같이 0) */
function ColumnsPop({ t, info, send, wide }: Ctx & { wide?: boolean }) {
	const cur = info?.cols;
	const [v, setV] = useState<{ n: string; gap: string } | null>(null);
	const form = v ?? { n: String(cur?.n ?? 1), gap: ((cur?.gap ?? 0) * CM).toFixed(2) };
	const ok = () => {
		const n = Math.round(+form.n), g = parseLen(form.gap) ?? NaN;
		if (n >= 1 && n <= 16 && g >= 0 && g < 100) send("cols", { n, gap: g / CM });
	};
	return (
		<Pop label={t("rbColumns")} disabled={!cur || !!info?.cell} icon={<Icon d={COL_ICONS[Math.min(3, cur?.n ?? 1) - 1]} />} wide={wide ? t("rbColumns") : undefined} onOpen={() => setV(null)}>
			{(close) => (
				<>
					<div className="rb-flist">
						{[1, 2, 3].map((n) => (
							<button key={n} aria-selected={(cur?.n ?? 1) === n} onMouseDown={hold} onClick={() => { send("cols", { n, gap: cur?.gap ?? 0 }); setV(null); close(); }}>
								<Icon d={COL_ICONS[n - 1]} />{t(`col_${n}` as Key)}
							</button>
						))}
					</div>
					<h4>{t("col_more")}</h4>
					{/* Enter 로도 입힌다 — 다른 값 칸과 같다 */}
					<form className="rb-form" onSubmit={(e) => { e.preventDefault(); ok(); setV(null); close(); }}>
						<label>{t("colCount")}<input type="number" min={1} max={16} value={form.n} onChange={(e) => setV({ ...form, n: e.target.value })} /></label>
						<label>{t("colGap")}<input value={form.gap} onChange={(e) => setV({ ...form, gap: e.target.value })} /><span className="unit">cm</span></label>
						<button className="send" type="submit">{t("rbOk")}</button>
					</form>
				</>
			)}
		</Pop>
	);
}

/** 텍스트 상자 여백 — 왼쪽 · 오른쪽 · 위쪽 · 아래쪽 (cm · PowerPoint 도형 서식 창 차례). 상자 크기는 그대로 두고 안쪽에서 덜어 낸다 (rt.js setInset) */
function InsetPop({ t, info, send }: Ctx) {
	const pad = info?.pad ?? [0, 0, 0, 0];
	const [v, setV] = useState<string[] | null>(null);
	// 칸 차례 → pad 차례 [위, 오른쪽, 아래, 왼쪽]
	const ORDER: [number, Key][] = [[3, "padLeft"], [1, "padRight"], [0, "padTop"], [2, "padBottom"]];
	const cur = v ?? pad.map((x) => (x * CM).toFixed(2));
	const ok = () => {
		const px = cur.map((x) => (parseLen(x) ?? NaN) / CM);
		if (px.every((x) => x >= 0 && x < 100 / CM)) send("inset", px);
	};
	return (
		<Pop label={t("rbMargins")} disabled={!info || !!info.image || !!info.cell || !!info.arrow || !info.box} icon={<Icon d="M2.5 2.5h11v11h-11zM5 5h6v6H5z" />} wide={t("rbMargins")} onOpen={() => setV(null)}>
			{(close) => (
				<form className="rb-form" onSubmit={(e) => { e.preventDefault(); ok(); setV(null); close(); }}>
					{ORDER.map(([i, k]) => (
						<label key={k}>{t(k)}<input value={cur[i]} onChange={(e) => { const n = [...cur]; n[i] = e.target.value; setV(n); }} /><span className="unit">cm</span></label>
					))}
					<button className="send" type="submit">{t("rbOk")}</button>
				</form>
			)}
		</Pop>
	);
}

function ShapeTab(c: Ctx) {
	const { t, info, send } = c;
	const none = !info;
	const cm = (px?: number) => (px == null ? "" : (Math.round(px * CM * 100) / 100).toFixed(2));
	const pos = (k: "x" | "y", text: string) => {
		const v = parseLen(text) ?? NaN;
		const cur = info?.[k];
		if (Number.isFinite(v) && v > -100 && v < 200 && cur != null && Math.abs(v / CM - cur) >= 0.5) send("pos", { [k]: v / CM });
	};
	const posField = (k: "x" | "y", label: Key) => (
		<label className="rb-dim" title={t(label)}>
			<span aria-hidden>{k === "x" ? "X" : "Y"}</span>
			<Field value={cm(info?.[k])} commit={(v) => pos(k, v)} label={t(label)} disabled={none || !info?.box} mono step={0.1} />
			<span className="unit">cm</span>
		</label>
	);
	const angle = (text: string) => {
		const v = parseFloat(text.replace(",", "."));
		if (Number.isFinite(v) && info && Math.round(((v % 360) + 360) % 360) !== info.rot) send("rotateTo", Math.round(v * 10) / 10);
	};
	const transparency = info ? 100 - info.opacity : 0;
	const fmtOpen = useFmtPane((s) => s.open);
	return (
		<>
			{/* 도형 삽입 › 도형 편집 · 도형 병합 — PowerPoint 도형 서식 탭의 첫 묶음 자리 (2026.12.01) */}
			<Grp label={t("rbInsertShapes")}>
				<EditShapePop {...c} />
				<Big icon={<Icon><circle cx="6" cy="7" r="3.8" /><circle cx="10" cy="9" r="3.8" /></Icon>} label={t("rbMergeShapes")}
					title={(info?.count ?? 0) < 2 ? t("rbMergeHint") : t("rbMergeShapes")} disabled={(info?.count ?? 0) < 2}
					menu={(e) => openMenu(e, (["union", "combine", "fragment", "intersect", "subtract"] as const).map((k) => ({ label: t(`mg_${k}` as Key), run: () => send("merge", k) })))} />
			</Grp>
			<Grp label={t("rbShapeStyle")}>
				<QuickStylePop {...c} />
				<FillPop {...c} />
				<OutlinePop {...c} />
				<EffectsPop {...c} />
				<button disabled={none} title={t("rbRadius")} aria-label={t("rbRadius")}
					onClick={(e) => openMenu(e, RADII.map(([v, k]) => ({ label: t(k), checked: info ? (v === "9999px" ? info.round || info.radius >= 999 : !info.round && Math.abs(info.radius - parseFloat(v)) < 1) : false, run: () => send("radius", v) })))}>
					<Icon d="M2.5 13.5V8a5.5 5.5 0 0 1 5.5-5.5h5.5" /><Caret />
				</button>
				<button disabled={none} title={t("rbOpacity")} aria-label={t("rbOpacity")}
					onClick={(e) => openMenu(e, [0, 25, 50, 75].map((v) => ({ label: `${v}%`, checked: Math.abs(transparency - v) < 3, run: () => send("opacity", 100 - v) })))}>
					<Icon><circle cx="8" cy="8" r="5.5" /><path d="M8 2.5v11" /><path d="M8 4.5h3.5M8 7h5M8 9.5h5M8 12h3" strokeWidth="1" /></Icon><Caret />
				</button>
			</Grp>
			{/* WordArt 스타일 — 텍스트 채우기(글꼴 색) · 텍스트 윤곽선 · 텍스트 그림자 (2026.12.01). 글자를 골랐으면 그 글자에 */}
			<Grp label={t("rbWordArt")}>
				<ColorPop label={t("rbTextFill")} current={info?.color} disabled={none || !info?.text} vars={c.vars} onPick={(v) => send("color", v)}>
					<span className="glyph" style={{ fontWeight: 700 }}>A</span>
				</ColorPop>
				<ColorPop label={t("rbTextOutline")} current={info?.tstroke?.hex} disabled={none || !info?.text} vars={c.vars}
					onPick={(v) => send("tstroke", { color: v, w: info?.tstroke?.w || 1 })} onNone={() => send("tstroke", null)}
					extra={
						<>
							<h4>{t("rbWeight")}</h4>
							<div className="rb-row">
								{[0.5, 1, 1.5, 2, 3].map((w) => (
									<button key={w} className="rb-w" aria-pressed={info?.tstroke?.w === w} onMouseDown={hold} onClick={() => send("tstroke", { color: info?.tstroke?.hex ? "#" + info.tstroke.hex : "#000000", w })} title={`${w}px`}>
										<span style={{ height: Math.max(1, w) }} />
									</button>
								))}
							</div>
						</>
					}>
					<span className="glyph" style={{ fontWeight: 700, color: "transparent", WebkitTextStroke: "1px var(--text)" } as React.CSSProperties}>A</span>
				</ColorPop>
				<button disabled={none || !info?.text} aria-pressed={!!info?.tshadow} onMouseDown={hold} onClick={() => send("tshadow", !info?.tshadow)} title={t("rbTextShadow")} aria-label={t("rbTextShadow")}>
					<span className="glyph" style={{ fontWeight: 700, textShadow: "1.5px 1.5px 1px rgba(0,0,0,.45)" }}>A</span>
				</button>
			</Grp>
			{/* 자동 맞춤 — PowerPoint 는 도형 서식 창 › 텍스트 상자에 둔다. 따로 창이 없으니 띠에 (2026.12.01) */}
			<Grp label={t("rbTextBox")}>
				<Big icon={<Icon><rect x="2.5" y="3" width="11" height="10" rx="1" /><path d="M5 6.5h6M5 9h4" /><path d="M13.5 10.5l-2 2.5M11.5 13h2" strokeWidth="1" /></Icon>} label={t("rbAutofit")} disabled={none || !info?.box}
					title={info?.fit === "shrink" && (info.fitScale ?? 1) < 1 ? `${t("rbAutofit")} · ${Math.round((info.fitScale ?? 1) * 100)}%` : t("rbAutofit")}
					menu={(e) => openMenu(e, ([[null, "rbFitNone"], ["shrink", "rbFitShrink"], ["grow", "rbFitGrow"]] as const).map(([v, k]) => ({ label: t(k), checked: (info?.fit ?? null) === v, run: () => send("fit", v) })))} />
				{/* PowerPoint 도형 서식 창 › 텍스트 상자의 텍스트 방향 · 여백 · 단 (2026.12.02) */}
				<Col>
					<TextDirBtn {...c} wide />
					<InsetPop {...c} />
					<ColumnsPop {...c} wide />
				</Col>
			</Grp>
			<Grp label={t("rbArrange")}>
				<Arrange t={t} info={info} send={send} />
			</Grp>
			<FigmaGrp {...c} />
			<Grp label={t("rbSizeGrp")}>
				<DimFields t={t} info={info} send={send} />
			</Grp>
			{/* 위치 · 회전: PowerPoint 는 서식 창에만 두지만 자주 써서 띠에도 둔다. 여러 개면 첫째의 자리를 옮긴 만큼 모두 민다 */}
			<Grp label={t("rbPosGrp")}>
				{posField("x", "rbPosX")}
				{posField("y", "rbPosY")}
				<label className="rb-dim" title={t("rbAngle")}>
					<span aria-hidden>⟳</span>
					<Field value={info ? String(info.rot) : ""} commit={angle} label={t("rbAngle")} disabled={none || !info?.turn} mono step={1} />
					<span className="unit">°</span>
				</label>
			</Grp>
			{/* 도형 서식 창: 채우기 · 선 · 모양(조절값 · 모서리 둥글기) · 크기를 오른쪽 창에서 (2026.12.04 · FmtPane) */}
			<Grp label={t("fpOpen")}>
				<Big icon={<Icon><rect x="2.5" y="2.5" width="11" height="11" rx="1" /><path d="M9.5 2.5v11M11 5.5h1M11 8h1M11 10.5h1" /></Icon>} label={t("fpOpen")} title={t("fpOpenHint")}
					pressed={fmtOpen} onClick={() => useFmtPane.getState().setOpen(!fmtOpen)} />
			</Grp>
		</>
	);
}

// 그림 서식 — 밝기 · 대비 단계 (PowerPoint 「수정」 목록과 같은 걸음) · 자르기 비율 · 도형
const PIC_STEPS = [-0.4, -0.2, 0, 0.2, 0.4];
const CROP_RATIOS: [string, number][] = [["1:1", 1], ["2:3", 2 / 3], ["3:2", 3 / 2], ["3:4", 3 / 4], ["4:3", 4 / 3], ["9:16", 9 / 16], ["16:9", 16 / 9]];

/** 그림 서식: PowerPoint 차례대로 조정(배경 제거 · 수정 · 색 · 투명도 · 원래대로) · 그림 스타일(테두리 · 효과) · 정렬 · 크기(자르기 · 높이 · 너비)
 *  2026.12.04 : 꾸밈 효과를 뺐다 (흐리게는 「수정」으로 옮겼다).
 *  2026.12.02 : 배경 제거 · 강조색으로 다시 칠하기(강조 1~6 × 어둡게 · 밝게) · 꾸밈 효과 여덟을 더했다. 배경 제거 · 꾸밈 효과는 새 그림을 assets/ 에 만들어
 *  덱 폴더에 써야 해서 협업 화면(remote)에서는 흐린다 */
function PictureTab(c: Ctx) {
	const { t, info, send } = c;
	const pic = info?.pic;
	const sign = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
	const transparency = info ? 100 - info.opacity : 0;
	return (
		<>
			<Grp label={t("rbAdjust")}>
				<Big icon={<Icon><path d="M3 13.5c1.5-3 3-4.5 5-4.5s3.5 1.5 5 4.5" /><circle cx="8" cy="5.5" r="2.5" /><path d="M1.5 1.5h3M1.5 1.5v3M14.5 1.5h-3M14.5 1.5v3" strokeWidth="1" /></Icon>} label={t("rbRemoveBg")} title={t("rbRemoveBgHint")} disabled={!pic || remote}
					onClick={() => pic && usePicBg.getState().show(pic)} />
				<Big icon={<Icon><circle cx="8" cy="8" r="5.5" /><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" /></Icon>} label={t("rbCorrections")} disabled={!pic}
					menu={(e) => openMenu(e, [
						...PIC_STEPS.map((v) => ({ label: `${t("rbBrightness")} ${v ? sign(v) : t("rbNormal0")}`, checked: Math.abs((pic?.bright ?? 0) - v) < 0.05, run: () => send("picAdjust", { bright: v }) })),
						"-" as const,
						...PIC_STEPS.map((v) => ({ label: `${t("rbContrast")} ${v ? sign(v) : t("rbNormal0")}`, checked: Math.abs((pic?.contrast ?? 0) - v) < 0.05, run: () => send("picAdjust", { contrast: v }) })),
						// 흐리게: PowerPoint 「수정 › 선명하게/부드럽게」 자리. 꾸밈 효과 판을 뺀 뒤 여기로 옮겼다 (2026.12.04)
						"-" as const,
						...[0, 2, 4, 8].map((v) => ({ label: v ? `${t("rbBlur")} ${v}px` : `${t("rbBlur")} ${t("chNone")}`, checked: Math.abs((pic?.blur ?? 0) - v) < 0.5, run: () => send("picAdjust", { blur: v }) })),
					])} />
				<Big icon={<Icon><circle cx="6" cy="6.5" r="3.5" /><circle cx="10" cy="6.5" r="3.5" /><circle cx="8" cy="10" r="3.5" /></Icon>} label={t("rbPicColor")} disabled={!pic}
					menu={(e) => openMenu(e, [
						// 채도 — PowerPoint 「색 채도」와 같은 일곱 걸음
						...[0, 0.33, 0.66, 1, 1.33, 1.66, 2].map((v) => ({ label: `${t("rbSaturation")} ${Math.round(v * 100)}%`, checked: Math.abs((pic?.sat ?? 1) - v) < 0.05, run: () => send("picAdjust", { sat: v }) })),
						"-" as const,
						{ label: t("rbOriginalColor"), checked: !pic?.gray && !pic?.sepia && !pic?.recolor, run: () => send("picRecolor", "none") },
						{ label: t("rbGrayscale"), checked: !!pic?.gray, run: () => send("picRecolor", "gray") },
						{ label: t("rbSepia"), checked: !!pic?.sepia, run: () => send("picRecolor", "sepia") },
						// 희미하게 — PowerPoint 가 밝기 +70% · 대비 -70% 로 쓰는 것과 같다
						{ label: t("rbWashout"), checked: Math.abs((pic?.bright ?? 0) - 0.7) < 0.05 && Math.abs((pic?.contrast ?? 0) + 0.7) < 0.05, run: () => send("picAdjust", { bright: 0.7, contrast: -0.7 }) },
						// 강조색으로 다시 칠하기 — PowerPoint 갤러리의 둘째 · 셋째 줄 (강조 1~6 어둡게 · 밝게). 색은 덱 테마의 강조색 · 보조 색
						...(["dark", "light"] as const).flatMap((k) => ["-" as const, ...[1, 2, 3, 4, 5, 6].map((n) => ({
							label: t(k === "dark" ? "rbRecolorDark" : "rbRecolorLight").replace("{n}", String(n)), checked: pic?.recolor === `accent${n}-${k}`, run: () => send("picRecolor", `accent${n}-${k}`),
						}))]),
					])} />
				<Big icon={<Icon><rect x="2.5" y="2.5" width="11" height="11" rx="1" /><path d="M2.5 13.5l11-11M2.5 9l6.5-6.5M7 13.5l6.5-6.5" strokeWidth="1" /></Icon>} label={t("rbPicTransparency")} disabled={!pic}
					menu={(e) => openMenu(e, [0, 15, 30, 50, 65, 80].map((v) => ({ label: `${v}%`, checked: Math.abs(transparency - v) < 3, run: () => send("opacity", 100 - v) })))} />
				<Col>
					<button className="wide" disabled={!pic} onClick={() => send("picReset")} title={t("rbPicResetHint")}><Icon d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 3v2.5H6" />{t("rbPicReset")}</button>
				</Col>
			</Grp>
			<Grp label={t("rbPicStyles")}>
				<OutlinePop {...c} />
				<button disabled={!pic} title={t("rbPicEffects")} aria-label={t("rbPicEffects")}
					onClick={(e) => openMenu(e, [
						{ label: t("rbShadow"), checked: !!info?.shadow, run: () => send("shadow", !info?.shadow) },
						"-",
						...RADII.map(([v, k]) => ({ label: t(k), checked: info ? (v === "9999px" ? info.round || info.radius >= 999 : !info.round && Math.abs(info.radius - parseFloat(v)) < 1) : false, run: () => send("radius", v) })),
					])}>
					<Icon><rect x="2.5" y="2.5" width="8.5" height="8.5" rx="2" /><path d="M13.5 5.5v8h-8" /></Icon><Caret />
				</button>
			</Grp>
			<Grp label={t("rbArrange")}>
				<Arrange t={t} info={info} send={send} />
			</Grp>
			<Grp label={t("rbSizeGrp")}>
				<Big icon={<Icon d="M4.5 1.5v10h10M1.5 4.5h10v10" />} label={t("rbCrop")} title={`${t("rbCrop")} · ${t("rbCropHint")}`} pressed={!!pic?.cropping} disabled={!pic}
					onClick={() => send("crop", !pic?.cropping)}
					menu={(e) => openMenu(e, [
						{ label: t("rbCrop"), checked: !!pic?.cropping, run: () => send("crop", !pic?.cropping) },
						"-",
						{ label: `${t("rbCropShape")} · ${t("rbShapeRect")}`, run: () => send("cropShape", "rect") },
						{ label: `${t("rbCropShape")} · ${t("rbShapeEllipse")}`, run: () => send("cropShape", "ellipse") },
						{ label: `${t("rbCropShape")} · ${t("rbShapeRoundRect")}`, run: () => send("cropShape", "roundRect") },
						"-",
						...CROP_RATIOS.map(([k, v]) => ({ label: `${t("rbAspect")} ${k}`, run: () => send("cropRatio", v) })),
					])} />
				<Col>
					<DimFields t={t} info={info} send={send} />
				</Col>
			</Grp>
		</>
	);
}

/** 확대/축소 서식 — PowerPoint 「확대/축소」 탭 차례대로 확대/축소 옵션(이미지 변경 · 돌아가기 · 배경 · 기간) · 확대/축소 스타일(테두리 · 효과) · 정렬 · 크기 (2026.12.02).
 *  테두리 · 효과는 그림 테두리 · 그림자 그대로라 PPTX 에서도 그림 서식으로 열린다. 돌아가기 · 기간은 이 앱의 쇼에서만 쓴다 (PPTX 는 그림 + 슬라이드 링크) */
function ZoomTab(c: Ctx) {
	const { t, info, send } = c;
	const z = info?.zoom;
	const pic = z ? zoomPicKind(z.src, z.id) : null;
	const ids = z?.ids.length ? z.ids : z?.id ? [z.id] : [];
	const dur = (text: string) => { const v = parseFloat(text.replace(",", ".")); if (v > 0) send("zoomSet", { dur: Math.min(10, Math.max(0.1, v)) }); };
	return (
		<>
			<Grp label={t("rbZoomOpts")}>
				<Big icon={<Icon><rect x="2.5" y="3.5" width="11" height="9" rx="1" /><path d="M2.5 11l3.5-3.5 3 3 2-2 2.5 2.5" /><circle cx="10.5" cy="6.3" r="1" /></Icon>} label={t("rbZoomImage")} disabled={!z}
					onClick={() => void zoomChangeImage(send, t("rbZoomImage"))}
					menu={(e) => openMenu(e, [
						{ label: t("rbZoomImage"), run: () => void zoomChangeImage(send, t("rbZoomImage")) },
						{ label: t("rbZoomImageReset"), disabled: pic !== "custom", run: () => void zoomResetImage(send, ids) },
					])} />
				<Col>
					<label className="rb-check" title={t("rbZoomReturnHint")}><input type="checkbox" checked={!!z?.ret} disabled={!z} onChange={(e) => send("zoomSet", { ret: e.target.checked })} />{t("rbZoomReturn")}</label>
					{/* 바꾼 그림에는 쓰지 않는다 — 쪽의 바탕을 비우고 다시 구워야 해서다 (PowerPoint 도 미리 보기에만 쓴다) */}
					<button className="wide" disabled={!z || pic === "custom"} aria-pressed={pic === "clear"} onMouseDown={hold} title={t("rbZoomBgHint")}
						onClick={() => void zoomBackground(send, pic !== "clear", ids)}>
						<Icon><rect x="2.5" y="3.5" width="11" height="9" rx="1" strokeDasharray="2 1.5" /><rect x="5" y="6" width="6" height="4" /></Icon>{t("rbZoomBg")}
					</button>
					<label className="rb-dim" title={t("rbZoomDurHint")}><Icon><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.2l2 1.3" /></Icon><span>{t("rbZoomDur")}</span><Field value={z ? (z.dur ?? ZOOM_SEC).toFixed(2) : ""} commit={dur} label={t("rbZoomDur")} disabled={!z} mono step={0.25} min={0.1} /><span className="unit">s</span></label>
				</Col>
			</Grp>
			<Grp label={t("rbZoomStyles")}>
				<OutlinePop {...c} label={t("rbZoomBorder")} />
				<button disabled={!z} title={t("rbZoomEffects")} aria-label={t("rbZoomEffects")}
					onClick={(e) => openMenu(e, [
						{ label: t("rbShadow"), checked: !!info?.shadow, run: () => send("shadow", !info?.shadow) },
						"-",
						...RADII.map(([v, k]) => ({ label: t(k), checked: info ? (v === "9999px" ? info.round || info.radius >= 999 : !info.round && Math.abs(info.radius - parseFloat(v)) < 1) : false, run: () => send("radius", v) })),
					])}>
					<Icon><rect x="2.5" y="2.5" width="8.5" height="8.5" rx="2" /><path d="M13.5 5.5v8h-8" /></Icon><Caret />
				</button>
			</Grp>
			<Grp label={t("rbArrange")}>
				<Arrange t={t} info={info} send={send} />
			</Grp>
			<Grp label={t("rbSizeGrp")}>
				<Col>
					<DimFields t={t} info={info} send={send} />
				</Col>
			</Grp>
		</>
	);
}

/** 단추 아래로 여는 작은 판. 밖을 누르거나 Esc 면 닫는다. wide 를 주면 단추에 글자도 쓴다 */
/** split — 큰 단추를 위 · 아래로 나눈다: 위(그림)는 split 을 바로 하고 아래(이름 ▾)가 판을 연다 (PowerPoint 「새 슬라이드」) */
export function Pop({ label, icon, wide, big, disabled, current, className, chip, split, onOpen, alignPrev, children }: {
	label: string; icon: React.ReactNode; wide?: React.ReactNode; big?: string; disabled?: boolean; current?: string | null; className?: string; chip?: string;
	split?: () => void;
	/** 판을 바로 앞 칸의 왼쪽 끝에 맞춰 연다 — 글꼴 이름 칸 + ▾ 처럼 칸 곁에 붙은 ▾ 가 칸 밑으로 목록을 열게 (2026.12.02) */
	alignPrev?: boolean;
	/** 판을 열 때 — 판 안 입력 칸의 치다 만 값을 비운다 (앞서 고른 요소에 치던 값이 다음 요소의 판에 남지 않게) */
	onOpen?: () => void;
	children: (close: () => void) => React.ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	// 2026.12.01 : 리본은 좁으면 옆으로 밀어 보는 칸(가로 스크롤)이라 단추 아래(absolute)에 두면 메뉴가 그 칸에 잘린다 — 창 기준 자리(fixed)에 띄운다.
	//   미니 도구 모음은 쪽(.sheet, 배율 transform) 안이라 fixed 가 쪽 기준이 되므로 전처럼 단추 아래에 둔다
	const [at, setAt] = useState<{ left: number; top: number } | null>(null);
	const toggle = () => {
		if (open) return setOpen(false);
		const r = ref.current!.getBoundingClientRect();
		const left = alignPrev ? (ref.current!.previousElementSibling ?? ref.current!).getBoundingClientRect().left : r.left;
		// 도형 서식 창도 흘려 보는 칸이라 같은 까닭으로 창 기준 자리에 띄운다 (2026.12.04)
		setAt(ref.current!.closest(".ribbon.dock, .fmt-pane") ? { left, top: r.bottom + 4 } : null);
		setOpen(true);
	};
	// 창 오른쪽 끝을 넘으면 안으로 당긴다
	useLayoutEffect(() => {
		const m = menu.current;
		if (!open || !at || !m) return;
		const over = m.getBoundingClientRect().right - (innerWidth - 8);
		if (over > 0) m.style.left = `${Math.max(8, at.left - over)}px`;
	}, [open, at]);
	useEffect(() => {
		if (!open) return;
		const k = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
		// 리본을 옆으로 밀거나 창 크기가 바뀌면 단추와 메뉴 자리가 어긋난다 — 닫는다
		const away = () => setOpen(false);
		const box = at ? ref.current?.closest(".rb-tools, .fp-body") : null;
		addEventListener("mousedown", k);
		addEventListener("keydown", esc);
		addEventListener("resize", away);
		box?.addEventListener("scroll", away);
		return () => { removeEventListener("mousedown", k); removeEventListener("keydown", esc); removeEventListener("resize", away); box?.removeEventListener("scroll", away); };
	}, [open]);
	useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
	useEffect(() => { if (open) onOpen?.(); }, [open]);
	return (
		<div className="rb-pop" ref={ref}>
			{big != null && split ? (
				<span className="rb-big rb-split">
					<button className="top" disabled={disabled} onMouseDown={hold} onClick={split} title={big} aria-label={big}>{icon}</button>
					<button className="bot" disabled={disabled} aria-expanded={open} onMouseDown={hold} onClick={toggle} title={label} aria-haspopup="dialog"><span>{big}</span><Caret /></button>
				</span>
			) : big != null ? (
				<button className="rb-big" disabled={disabled} aria-expanded={open} onMouseDown={hold} onClick={toggle} title={label} aria-label={label}>
					{icon}<span>{big}<Caret /></span>
				</button>
			) : (
				<button className={"rb-chip" + (wide ? " wide" : "") + (chip ? " " + chip : "")} disabled={disabled} aria-expanded={open} onMouseDown={hold} onClick={toggle} title={label} aria-label={label}>
					{icon}
					{wide}
					<Caret />
					{current !== undefined && <span className="rb-bar" style={{ background: current ? (current.startsWith("#") ? current : "#" + current) : "transparent" }} />}
				</button>
			)}
			{open && <div ref={menu} className={"rb-menu" + (className ? " " + className : "")} role="dialog" aria-label={label} style={at ? { position: "fixed", left: at.left, top: at.top } : undefined}>{children(() => setOpen(false))}</div>}
		</div>
	);
}

/** 색 고르기: 단추 아래 띠가 지금 색이다. 칸을 누르면 바로 입히고 닫는다 */
/** 색 판 아래에 덧붙이는 칸: 고르면 판을 닫아야 하는 칸(그라데이션)은 close 를 받는다 */
type Extra = React.ReactNode | ((close: () => void) => React.ReactNode);

export function ColorPop({ label, current, disabled, vars, std = STD, noTheme, onPick, onNone, onOpen, extra, children }: {
	label: string; current?: string | null; disabled: boolean; vars: Record<string, string>; std?: string[]; noTheme?: boolean;
	onPick: (c: string) => void; onNone?: () => void; onOpen?: () => void; extra?: Extra; children: React.ReactNode;
}) {
	const t = useT();
	const theme = noTheme ? [] : themeSwatches(vars, t);
	return (
		<Pop label={label} icon={children} disabled={disabled} current={current ?? null} onOpen={onOpen}>
			{(close) => <ColorPanel {...{ current, vars, std, theme, onPick, onNone, extra, close }} />}
		</Pop>
	);
}

/** 테마 색 칸 — [변수, 이름]. 템플릿 보조 색(--c1 …)도 테마 색 끝에 붙인다 (선택 영역 색 Paints.tsx 도 쓴다) */
export const themeSwatches = (vars: Record<string, string>, t: ReturnType<typeof useT>): [string, string][] => [
	...THEME.filter(([v]) => vars[v]).map(([v, k]): [string, string] => [v, t(k)]),
	...Object.keys(vars).filter((v) => /^--c\d$/.test(v)).sort().map((v): [string, string] => [v, `${t("paletteMore")} ${v.slice(3)}`]),
];

export function ColorPanel({ current, vars, std, theme, onPick, onNone, extra, close }: {
	current?: string | null; vars: Record<string, string>; std: string[]; theme: [string, string][];
	onPick: (c: string) => void; onNone?: () => void; extra?: Extra; close: () => void;
}) {
	const t = useT();
	const more = useRef<HTMLInputElement>(null);
	// 「다른 색」은 고르기 창을 닫을 때(change) 한 번만 입힌다 — input 사건마다 입히면 끄는 동안 수십 판이 쌓인다
	useEffect(() => {
		const el = more.current;
		if (!el) return;
		const k = () => { onPick(el.value); close(); };
		el.addEventListener("change", k);
		return () => el.removeEventListener("change", k);
	});
	const pick = (c: string) => { onPick(c); close(); };
	return (
		<>
			{theme.length > 0 && (
				<>
					<h4>{t("rbTheme")}</h4>
					{/* 덱의 변수를 이 칸들에만 건다: 앱 화면도 --accent 같은 이름을 쓴다 */}
					<div className="rb-sw" style={vars as React.CSSProperties}>
						{theme.map(([v, name]) => (
							<button key={v} style={{ background: `var(${v})` }} onMouseDown={hold} onClick={() => pick(`var(${v})`)} title={name} aria-label={name} />
						))}
					</div>
				</>
			)}
			<h4>{t("rbStd")}</h4>
			<div className="rb-sw">
				{std.map((c) => (
					<button key={c} style={{ background: c }} aria-pressed={current === c.slice(1)} onMouseDown={hold} onClick={() => pick(c)} title={c} aria-label={c} />
				))}
			</div>
			{typeof extra === "function" ? extra(close) : extra}
			<div className="rb-row rb-foot">
				{onNone && <button onMouseDown={hold} onClick={() => { onNone(); close(); }}>{t("rbNone")}</button>}
				<label className="rb-more">{t("rbMore")}<input ref={more} type="color" defaultValue={current ? "#" + current : "#000000"} /></label>
			</div>
		</>
	);
}

/** 그림 넣기 — 고른 파일을 assets/ 에 복사하고 슬라이드 창이 쪽 가운데에 놓는다 */
async function insertImage(win: React.MutableRefObject<Window | null>, title: string, before: () => void) {
	const st = useDeck.getState();
	const picked = await open({ multiple: false, title, filters: [{ name: title, extensions: [...IMAGE_EXT, "svg"] }] });
	if (!picked || Array.isArray(picked)) return;
	const name = (picked.split(/[\\/]/).pop() || "image").replace(/[\\/:*?"<>|#%\s]+/g, "_");
	const rel = `assets/${Date.now().toString(36)}-${name}`;
	try {
		await api.absCopyIn(picked, st.dir, rel);
	} catch (e) {
		return st.notify(String(e), "err");
	}
	before();
	tell(win.current, { t: "cmd", cmd: "image", v: "../" + rel.split("/").map(encodeURIComponent).join("/") });
}
