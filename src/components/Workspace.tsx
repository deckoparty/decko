import { feature } from "../lib/productSignals";
// 작업 화면 — 왼쪽 쪽 목록 · 가운데 무대(슬라이드 + 도구 띠) · 오른쪽 대화. 판 목록은 제목 줄(TitleBar)에 있다.
//
// 목차
//   SlideFrame    슬라이드 iframe 하나. 크기를 맞춰 줄이고, 다시 그릴 표식(rev)이 바뀌면 새로 읽는다
//                 무대 것은 쪽 둘레 작업 영역(bleedOf)만큼 키워 쪽 밖 개체도 보인다 · 창 밖으로 나간 끌기는 앱 창이 넘겨준다(relay)
//                 창 안쪽 왼 · 위 작업 영역은 넉넉히 두고 웬만해선 바꾸지 않는다(steadyBleed) · 무대 칸 크기는 그리기 전에 잰다(useBox) — 리본 · 대화 칸을 접고 펼 때 쪽이 튀지 않게
//   SwapFrame     다시 그릴 때 새 창을 옛 창 밑에서 다 그린 뒤 갈아 끼운다 — 흰 번쩍임 없이. 무대 · 이어 보기가 쓴다 · 무대는 앞뒤 쪽을 미리 읽어 두어 휠로 넘기면 바로 바뀐다(warm)
//                 처음 뜰 때는 다 그려질 때까지 쪽 크기의 빈 틀(스켈레톤)을 보인다
//   ThumbFrame    쪽 목록 미리보기 — 슬라이드 창을 잠깐 띄워 그림으로 굽고 내린다 (thumbs.ts · 2026.12.02)
//   useSlideRev · keepFrames   쪽 그림마다 제 rev 만 구독한다(쪽 목록은 잠잠해진 뒤 굽는다) · 이어 보기 차례가 바뀌어도 쪽 창을 다시 읽지 않고 옮긴다(moveBefore)
//   Rail          쪽 목록 — 끌어서 순서 바꾸기 · 여러 개 고르기(Ctrl · Shift · Ctrl+A, railSel.ts) · Delete 로 빼기 · 쪽 사이 + 로 빈 쪽 · 판 비교 중이면 바뀐 쪽 · 새 쪽 표시 · 쪽 담당(우클릭으로 맡기기 · 「내 담당만」)
//                 구역이 있으면 구역 머리(접기 · 이름 바꾸기 · 우클릭 구역 메뉴)를 그 첫 쪽 위에 둔다 (Sections.tsx SectionHead · 2026.12.01)
//   Stage         무대 — 도구(고르기 · 펜 · 화살표 · 상자) · 직접 편집 메시지 받기 · 지난 판 미리 보기 · 휠로 쪽 넘기기 · 판 비교 (VersionLens.tsx)
//                 리본(Ribbon.tsx) — 무대 맨 위에 늘 붙어 있다(접으면 탭만) · 미니 도구 모음(FormatBar) — 요소를 고르면 그 곁에 선다.
//                 둘의 명령은 슬라이드 창이 받아 고친 뒤 편집 메시지로 돌려보낸다
//   MarkLayer     표시 층 — 그어 놓은 표시를 그리고, 긋는 도구일 때 긋기를 받는다 · StageTools 도구 띠
//   Flow          이어 보기 — 모든 쪽을 세로로 늘어놓고 스크롤로 넘긴다. 가운데 온 쪽이 지금 쪽이 된다
//   우클릭 메뉴   slideItems(쪽 목록 · 이어 보기) · Stage 의 무대 메뉴 · ptItems(점 편집 중 점 · 세그먼트) — 메뉴 틀은 ContextMenu.tsx
//                 글을 고치는 중이면 글자 서식(textMenu.ts): 크기 · 자간 · 글꼴 · 굵게 · 단락
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useGlide } from "../lib/glide";
import { api, deckUrl } from "../lib/api";
import { layerFor, useLayer } from "../lib/layer";
import { layoutList } from "../lib/layouts";
import { type Deck, type SlideStatus, slideSize } from "../lib/deck";
import { ranges } from "../lib/sections";
import { appCmd } from "../lib/appCmd";
import { hfOf, slideIndex } from "../lib/headerFooter";
import { HeaderFooterDialog } from "./HeaderFooter";
import { SlideMaster } from "./SlideMaster";
import { type FrameEdit, opOf } from "../lib/edits";
import { SLIDE_SANDBOX, ask, onFrame, tell } from "../lib/frames";
import { useT } from "../lib/i18n";
import { aimAbove, aimAt, badgeAt, MARK, MARK_GLYPH, pinCountKey, pointed, type Shape, shapePath, tiny, type Tool, tagWord } from "../lib/markup";
import { me, type Pin, setStageMorph, useDeck, usePinHot, usePinOpen } from "../lib/store";
import { type MenuItem, openMenu } from "./ContextMenu";
import { foldRemoved, VersionBar, VersionLens } from "./VersionLens";
import { FormatBar, layoutItems, loadFonts, Ribbon, type SelInfo, useThemeVars } from "./Ribbon";
import { fmtHotkey, shapeMenuItems, textMenuItems } from "../lib/textMenu";
import { MARK_TOOLS } from "./RibbonTabs";
import { SketchBoard } from "./Sketch";
import { AssignBoard, AssignTag, EditingNote, SlideFaces, StageFaces, assignItems } from "./Collab";
import { useCollab, useFrameMode, useRole } from "../lib/collab";
import { CheckBar, CheckMarks, PageGuides } from "./CheckMarks";
import { statusItems } from "../lib/slideStatus";
import { ClaudeMarks, ClaudeStatus, RAIL_LABEL, useClaudeRail } from "./ClaudeMarks";
import { remote } from "../lib/transport";
import { useSettings } from "../lib/settings";
import Talk, { openTalk, useTalkFold } from "./Talk";
import { AnimPane, useAnimPane } from "./AnimPane";
import { hoverObj, objLabel, type ObjRow, SelPane, SelTrail, useSelPane } from "./SelPane";
import { FmtPane, useFmtPane } from "./FmtPane";
import { useEq } from "./Equation";
import { ShowSetupHost } from "./ShowSetup";
import { InkKeep } from "./ShowTools";
import { NotesPane, SlideShow, StageStatus, stageAt, startShow, useLiveZoom, useView, useWheelNav, zoomAnchor, zoomWheel } from "./Show";
import { gridKey, guideItems, StageGuides, useSnapSync } from "./Rulers";
import { useGrid } from "../lib/grid";
import { SectionHead, sectionItems, setViewMode, useSections } from "./Sections";
import { FontReplaceDialog } from "./FontReplace";
import { SlideSizeDialog, slideSizeMenu } from "./DesignTools";
import { Outline, useOutline } from "./Outline";
import { FindBar, useFind } from "./Find";
import { compAct, compItems } from "./CompMenu";
import { PaintBox } from "./Paints";
import { TplReview } from "./TplReview";
import { useZoomThumbs } from "./Zoom";
import { bakeHost, bakeWidth, digest, dropCardShot, dropShots, keepLive, liveAsk, putShot, quietBakes, releaseBakes, takeSlot, useThumbs } from "../lib/thumbs";
import { pickedIds, pickSlides, useRailSel } from "../lib/railSel";
import { inkState, recognize, smoothPath, splitStroke, triangleInk, useInk } from "../lib/slideInk";
import { useInkMath } from "./InkMath";
import { useSync } from "./Trust";
import { useCloudSync } from "./CloudSync";

/** 무대 작업 영역 — 쪽 둘레에 둔 여백(쪽 픽셀, 왼 · 위 · 오른 · 아래) */
type Bleed = { l: number; t: number; r: number; b: number };
const NO_BLEED: Bleed = { l: 0, t: 0, r: 0, b: 0 };
/** 작업 영역을 올려 잡는 단위 (쪽 픽셀) */
const BLEED_STEP = 512;
/** 무대 칸(cw × ch 화면 픽셀)에서 쪽이 (left, top) 에 scale 배로 놓였을 때 쪽 둘레에 남는 자리 — 창이 무대 칸을 꼭 덮게 한다.
 *  2026.12.02 : BLEED_STEP 단위로 올려 잡는다. 배율마다 꼭 맞추면 확대/축소할 때마다 창 크기 · 작업 영역이 바뀌어
 *  슬라이드 창이 통째로 다시 배치되고(rt.js setBleed) 차트를 다시 그렸다. 칸보다 큰 몫은 무대가 잘라 낸다(bleed-clip) —
 *  잘라 내지 않으면 굴려 보는 무대(확대)에서 스크롤 자리가 늘어난다 (2026.12.01 에 내림으로 잰 까닭) */
export function bleedOf(cw: number, ch: number, left: number, top: number, w: number, h: number, scale: number): Bleed {
	const k = (v: number) => Math.ceil(Math.max(0, v / scale) / BLEED_STEP) * BLEED_STEP;
	return { l: k(left), t: k(top), r: k(cw - left - w * scale), b: k(ch - top - h * scale) };
}

/** 창 안쪽에 둘 왼 · 위 작업 영역 — 모자라거나 너무 남을 때만 새로 정하고, 그 사이에서는 지난 값을 그대로 쓴다.
 *  왼 · 위 작업 영역은 창 안에서 쪽을 그만큼 안쪽에 두는 값이라(rt.js setBleed) 메시지로 건너가 창이 다음 그림에서야 따라온다.
 *  바깥(창 자리 · 크기)은 앱이 같은 그림에서 옮기므로, 값이 바뀌는 그림마다 쪽이 그 차이만큼 튀었다 가 돌아왔다.
 *  넉넉히 두면 리본 · 대화 칸을 접고 펴거나 창 크기를 바꿔도 안쪽 값이 그대로라 바깥만 움직이고 쪽은 제자리다.
 *  남는 왼 · 위 자리는 무대 칸 밖으로 나가 잘린다(굴리는 자리를 늘리지 않는다). 오른 · 아래는 창 크기일 뿐이라 늘 맞춘다 (2026.12.02)
 *  여유는 화면 픽셀로 잰다(약 1000px) — 쪽 픽셀로 정하면 크게 확대했을 때 화면 밖 창이 수천 px 로 커진다 */
export function steadyBleed(prev: Bleed, need: Bleed, scale: number): Bleed {
	const keep = (p: number, n: number) => {
		const slack = Math.max(1000 / scale, n);
		return p >= n && p - n <= slack ? p : Math.ceil(n + slack / 2);
	};
	return { l: keep(prev.l, need.l), t: keep(prev.t, need.t), r: need.r, b: need.b };
}

/** 무대 칸 크기를 재는 ResizeObserver — 잰 값을 그 그림이 그려지기 전에 반영한다 (flushSync).
 *  그냥 setState 하면 React 가 다음 일감에서 그려, 리본 · 대화 칸을 접고 펴는 그림 한 장은 칸만 새 크기이고
 *  쪽 · 아래 도구 띠는 옛 자리에 그려졌다 — 도구 띠가 100px 넘게 튀어 번쩍였다 (2026.12.02 실측) */
function useBox(ref: React.RefObject<HTMLElement | null>): { w: number; h: number } {
	const [box, setBox] = useState({ w: 0, h: 0 });
	useLayoutEffect(() => {
		const el = ref.current!;
		const ro = new ResizeObserver(() => flushSync(() => setBox((o) => (o.w === el.clientWidth && o.h === el.clientHeight ? o : { w: el.clientWidth, h: el.clientHeight }))));
		ro.observe(el);
		return () => ro.disconnect();
	}, []);
	return box;
}

/** 쪽 파일 하나에 깔 층 파일: 「마스터|레이아웃」(덱 기준 경로). 깔 것이 없으면(마스터도 덱 파일인 레이아웃도 없다 · 배경 그래픽 숨기기) 빈 글 */
function layerFilesOf(d: Deck | null, file: string): string {
	const i = d ? slideIndex(d, file) : -1, ref = i >= 0 ? d!.slides[i] : undefined;
	const lay = d && ref ? layoutList(d).find((l) => l.id === ref.layout)?.file : undefined;
	return d && ref && !ref.hideBg && (d.master || lay) ? `${d.master ?? ""}|${lay ?? ""}` : "";
}

/** 쪽 파일 하나의 마스터 · 레이아웃 층 HTML (layer.ts) — 읽는 동안은 null. 층에 드는 것(마스터 · 그 쪽 레이아웃 · 배경 그래픽 숨기기 · 틀 파일 번호)이 바뀔 때만 다시 읽는다 */
function useLayerHtml(file: string): string | null {
	return useLayerRead(file).html;
}

/** 층 HTML 과 그것이 어느 층 파일 묶음(「마스터|레이아웃」)에서 읽은 것인지. 레이아웃을 바꾸면 새 층을 다 읽을 때까지 html 은 옛 층이다 */
function useLayerRead(file: string): { html: string | null; of: string } {
	// 깔 것이 없으면 빈 열쇠: 읽지 않는다
	const key = useDeck((s) => layerFilesOf(s.deck, file));
	const rev = useLayer((s) => s.rev);
	const [read, setRead] = useState<{ html: string | null; of: string }>({ html: null, of: "" });
	useEffect(() => {
		const { dir, deck } = useDeck.getState();
		const i = deck ? slideIndex(deck, file) : -1;
		if (!deck || i < 0 || !key) return setRead((r) => (r.html ? { html: "", of: key } : r));
		let on = true;
		void layerFor(deck, i, (rel) => api.readText(dir, rel)).then((h) => { if (on) setRead({ html: h, of: key }); });
		return () => { on = false; };
	}, [file, key, rev]);
	return read;
}

/** 담당이 아니라 내용 없이 자리만 받은 쪽 (2026.11.27 collab.rs limit_view) — 쪽 그림 대신. 소유자가 「담당 쪽만 보이기」를 켠 사람에게만 생긴다 */
function LockedSlide({ width, height }: { width: number; height: number }) {
	const t = useT();
	return <div className="slide-locked" style={{ width, height }}><span>{t("slideLocked")}</span></div>;
}

/** onPlay — 슬라이드 쇼의 쪽: 애니메이션 요소를 처음부터 숨겨 열고(anim=start) 읽히면 창을 넘긴다. 모드는 보기 그대로 */
/** onView — 창이 뜨면 알린다(모드 · 주소는 그대로). 전환 미리 보기의 형태 변환이 두 쪽의 창을 쓴다 */
/** bleed — 무대만: 쪽 둘레 작업 영역(쪽 픽셀). 창을 그만큼 키워 쪽 밖에 둔 개체도 보이고 잡히게 한다 (rt.js setBleed · bleedOf) */
export function SlideFrame({ file, rev, width, height, w, h, onWin, revHash, onPlay, onView, bleed, quiet }: { file: string; rev: number; width: number; height?: number; w: number; h: number; onWin?: (win: Window | null) => void; revHash?: string; onPlay?: (win: Window) => void; onView?: (win: Window) => void; bleed?: Bleed; quiet?: boolean }) {
	const id = useDeck((s) => s.id);
	const frames = useDeck((s) => s.frames);
	// 공유 덱 창에서는 권한 · 담당에 맞춘 모드 (collab.ts useFrameMode) — 소유자 앱은 그대로
	const deckMode = useDeck((s) => s.mode);
	const frameMode = useFrameMode(file, deckMode);
	// 지난 판을 보는 중이면 보기만 — 2026.11.27 : 끌어 옮기고 글을 고칠 수 있게 보였지만 아무것도 저장되지 않았다 (preview 중 메시지는 버린다)
	const mode = revHash ? "view" : frameMode;
	const ref = useRef<HTMLIFrameElement>(null);
	// 읽힌 창 — 떼어 낼 때는 iframe.contentWindow 가 이미 null 이라 그것으로는 frames 에서 지우지 못하고 쌓였다
	const winRef = useRef<Window | null>(null);
	const s = width / w;
	const src = deckUrl(id, file, revHash) + `?v=${rev}` + (onPlay ? "&anim=start" : "");
	// 모드가 바뀌면 다시 알린다 — store 의 도구 고르기는 모든 창에 덱 모드를 그대로 보내므로, 권한으로 좁힌 모드를 그 뒤에 덮어 쓴다
	// 덱 모드가 바뀐 뒤에도 다시 덮는다 — 좁힌 모드가 그대로여도 store 가 방금 모든 창에 덱 모드를 보냈다
	useEffect(() => { if (onWin && winRef.current) winRef.current.postMessage({ __deck: 1, t: "mode", mode }, "*"); }, [mode, deckMode]);
	// 미리 읽어 둔 창이 무대 창이 되거나 물러날 때 (SwapFrame warm) — 이미 읽힌 창이라 onLoad 가 다시 오지 않는다.
	// 무대 창이 되면 편집 모드와 창을 넘기고, 물러나면 보기로 돌려 고른 것을 놓게 한다
	const active = !!onWin;
	const wasActive = useRef(active);
	useEffect(() => {
		if (wasActive.current === active) return;
		wasActive.current = active;
		const win = winRef.current;
		if (!win) return;
		win.postMessage({ __deck: 1, t: "mode", mode: active ? mode : "view" }, "*");
		if (active) onWin?.(win);
	}, [active]);
	// 머리글/바닥글 — 이 쪽 차례로 정한 날짜 · 번호 · 바닥글 글. 글이 바뀔 때만 다시 보낸다 (headerFooter.ts hfOf).
	// 글 한 줄로 구독한다 — 객체로 받으면 덱이 바뀔 때마다 모든 쪽 창이 다시 그려진다
	const hf = useDeck((s) => {
		const d = s.deck, i = d ? slideIndex(d, file) : -1;
		const v = d && i >= 0 ? hfOf(d, i) : null;
		return v ? `${v.date ?? ""}\n${v.num ?? ""}\n${v.footer ?? ""}` : "";
	});
	const hfMsg = () => { const [date, num, footer] = hf.split("\n"); return { __deck: 1, t: "hf", date, num, footer }; };
	useEffect(() => { winRef.current?.postMessage(hfMsg(), "*"); }, [hf]);
	// 마스터 · 레이아웃 층 — 이 쪽 뒤에 깔 그림 (layer.ts). 덱 · 틀 파일이 바뀌면 다시 읽어 보낸다
	const layer = useLayerHtml(file);
	const layerMsg = () => ({ __deck: 1, t: "layer", html: layer ?? "" });
	useEffect(() => { if (layer != null) winRef.current?.postMessage(layerMsg(), "*"); }, [layer]);
	// 화면 배율 — 슬라이드 창은 쪽 픽셀로 그려 통째로 줄이므로(transform) 창 안에서는 화면에 몇 배로 보이는지 모른다.
	// 붙기 범위 · 끌기 시작 거리 · 손잡이 크기를 화면 픽셀로 맞추게 알린다 (rt.js zoomK)
	const scaleMsg = () => ({ __deck: 1, t: "scale", k: s });
	useEffect(() => { winRef.current?.postMessage(scaleMsg(), "*"); }, [s]);
	const bl = bleed ?? NO_BLEED;
	const bleedMsg = () => ({ __deck: 1, t: "bleed", left: bl.l, top: bl.t });
	useEffect(() => { winRef.current?.postMessage(bleedMsg(), "*"); }, [bl.l, bl.t]);
	// quiet — 이 창이 화면에 안 보이면 끝없이 도는 움직임을 멈춘다 (rt.js pace). 보이는 무대 · 쇼는 보내지 않는다
	useEffect(() => { winRef.current?.postMessage({ __deck: 1, t: "pace", on: !quiet }, "*"); }, [quiet]);
	useEffect(() => {
		const f = ref.current;
		return () => {
			const win = winRef.current ?? f?.contentWindow;
			if (win) frames.delete(win);
			winRef.current = null;
			onWin?.(null);
		};
	}, [src]);
	if (!file) return <LockedSlide width={width} height={height ?? (width * h) / w} />;
	return (
		<iframe
			ref={ref}
			src={src}
			// 슬라이드는 늘 이름 없는 출처(sandbox)에서 돈다. 앱 명령은 창 권한으로 막히고, 쪽 HTML 의 다른 스크립트는 응답 CSP(런타임 nonce)가 막는다.
			// 2026.11.27 : 전에는 공유 덱 창에서만 걸었다. 사본에서 가져온 쪽 · 앞으로 사본으로 받는 쪽은 남이 쓴 HTML 이라 내 앱 창에서도 건다.
			// 슬라이드와는 postMessage 로만 주고받고(frames.ts), deck:// 는 Access-Control-Allow-Origin: * 를 달아(lib.rs ok) 그림 · 글꼴이 그대로 읽힌다
			sandbox={SLIDE_SANDBOX}
			// 비디오 · 오디오 — 슬라이드 창은 다른 출처라 앱 창에서 누른 것(F5 · 클릭 · 「재생」)이 재생 허락으로 넘어가지 않는다.
			// 자동 재생 권한을 넘겨 주어야 쇼 · 「재생」 단추에서 소리 있는 재생이 막히지 않는다 (2026.12.01 「삽입 › 미디어」)
			allow="autoplay"
			title={file}
			width={w + bl.l + bl.r}
			height={h + bl.t + bl.b}
			style={bleed
				// 쪽 왼쪽 위가 제자리에 오게 작업 영역만큼 당긴다. 쪽 밖은 투명해 무대 바탕이 보인다 (쪽 바탕은 쪽이 칠한다).
				// color-scheme 을 슬라이드 창과 맞춘다: 어두운 앱(dark)과 다르면 웹뷰가 iframe 뒤에 불투명한 흰 바탕을 깔아 작업 영역이 하얗게 덮인다
				? { transform: `scale(${s})`, transformOrigin: "0 0", width: w + bl.l + bl.r, height: h + bl.t + bl.b, position: "absolute", left: -bl.l * s, top: -bl.t * s, background: "transparent", colorScheme: "normal" }
				: { transform: `scale(${s})`, transformOrigin: "0 0", width: w, height: height ? height / s : h }}
			onLoad={() => {
				const win = ref.current?.contentWindow;
				if (!win) return;
				winRef.current = win;
				frames.add(win);
				// 리본 「애니메이션」 탭이 열려 있으면 편집 쪽에 효과 차례 번호를 단다 — 고칠 때마다 쪽이 다시 읽혀도 남게 여기서 알린다. 표 눈금선 보기도 같다
				win.postMessage({ __deck: 1, t: "mode", mode: onWin ? mode : "view", badges: useView.getState().badges, ink: inkState(), tblGrid: useGrid.getState().tblGrid }, "*");
				win.postMessage(hfMsg(), "*");
				if (layer) win.postMessage(layerMsg(), "*");
				win.postMessage(scaleMsg(), "*");
				if (bleed) win.postMessage(bleedMsg(), "*");
				if (quiet) win.postMessage({ __deck: 1, t: "pace", on: false }, "*");
				onWin?.(win);
				onPlay?.(win);
				onView?.(win);
			}}
		/>
	);
}

/** 갈아 끼우는 슬라이드 — 쪽을 넘기거나 다시 그릴 때 새 iframe 을 옛 것 밑에서 읽고, 다 그려진 뒤에 옛 것을 걷는다.
 *  iframe 하나를 바로 갈아 끼우면 새 문서가 그려지기 전의 빈 흰 바탕이 매번 번쩍인다.
 *  읽는 중에 또 넘기면 마지막 쪽을 기다린다 — 그동안 보이는 것은 옛 쪽이거나, 가는 길에 먼저 다 그려진 쪽이다.
 *  2026.12.02 : 무대에만 썼더니 요소를 옮길 때마다 쪽 목록 · 이어 보기의 같은 쪽 그림이 하얗게 번쩍였다 — 그곳들도 이것으로 그린다.
 *  warm — 무대만: 앞뒤 쪽을 보이지 않게 미리 읽어 둔다. 휠 · 방향키로 넘기면 다 그려진 창을 바로 보인다.
 *  2026.12.02 : 넘길 때마다 쪽 HTML · 글꼴을 새로 읽어 그린 뒤에야 바뀌어, 휠을 잇달아 굴리면 옛 쪽에 멈췄다가 한꺼번에 건너뛰었다.
 *  보이는 창 하나만 불투명하고 나머지는 투명(opacity 0) · 누름을 받지 않는다. visibility: hidden 이나 화면 밖으로 두면
 *  브라우저(Chromium)가 남의 출처 창의 그리기를 멈출 수 있어 다 그려졌다는 답(settle · rAF 두 번)이 늦는다.
 *  onWin 이 없으면 보기 전용 쪽(썸네일)이다. onGone: 이것이 통째로 내려갈 때 (새 창이 옛 창을 걷을 때는 부르지 않는다).
 *  onReady: 지금 쪽이 다 그려졌을 때. 쪽 목록 그림과 앞뒤 쪽 미리 읽기를 그때 푼다 (2026.12.04).
 *  poster: 지금 쪽의 쪽 목록 그림. 지금 쪽 창이 아직이면 옛 쪽 · 빈 틀 위에 이것을 쪽 크기로 늘여 보인다 (2026.12.04).
 *  휠을 빨리 굴려 미리 읽은 앞뒤 쪽을 넘어가면 새 창이 그려질 때까지(실측 최대 0.4초) 옛 쪽에 멈춰 있었다. 그동안 누름은 그림이 받는다.
 *  보이는 것은 새 쪽인데 밑의 옛 쪽이 눌려 고쳐지지 않게 */
type Layer = { k: string; file: string; rev: number; revHash?: string; at?: number };
export type Warm = { file: string; rev: number; at: number };
export function SwapFrame({ file, rev, revHash, at, warm, onWin, onGone, onReady, asleep, poster, ...size }: { file: string; rev: number; revHash?: string; at?: number; warm?: Warm[]; width: number; height?: number; w: number; h: number; bleed?: Bleed; onWin?: (win: Window, file: string, rev: number) => void; onGone?: () => void; onReady?: () => void; asleep?: boolean; poster?: string }) {
	const keyOf = (f: string, r: number) => `${f}|${r}|${revHash || ""}`;
	const cur: Layer = { k: keyOf(file, rev), file, rev, revHash, at };
	const [, redraw] = useReducer((n: number) => n + 1, 0);
	// 끼운 창마다 끼운 차례 — 차례대로 늘어놓아 React 가 iframe 을 옮기지 않게 한다 (iframe 은 DOM 에서 옮기면 다시 읽힌다).
	// 같은 쪽을 걷었다가 다시 끼우면 새 차례를 받아, 걷힌 창이 늦게 보낸 「다 그렸다」를 새 창 것으로 잘못 받지 않는다
	const born = useRef(new Map<string, number>());
	const seq = useRef(0);
	// 다 그려진 창 · 지금 보이는 창
	const ready = useRef(new Set<string>());
	const vis = useRef<Layer | null>(null);
	const latest = useRef(cur);
	latest.current = cur;
	const gone = useRef(onGone);
	gone.current = onGone;
	const readyCb = useRef(onReady);
	readyCb.current = onReady;
	const alive = useRef(true);
	useEffect(() => {
		alive.current = true;
		return () => { alive.current = false; gone.current?.(); };
	}, []);
	useEffect(() => { if (!file) readyCb.current?.(); }, [file]);
	// 보일 창 — 지금 쪽이 다 그려졌으면 그것, 아니면 보이던 창을 그대로 둔다 (처음에는 지금 쪽)
	const was = vis.current;
	const v = ready.current.has(cur.k) ? cur : was && born.current.has(was.k) ? was : cur;
	vis.current = v;
	const list: Layer[] = [];
	for (const l of [...(warm ?? []).filter((x) => x.file).map((x): Layer => ({ k: keyOf(x.file, x.rev), file: x.file, rev: x.rev, revHash, at: x.at })), cur, v])
		if (!list.some((o) => o.k === l.k)) list.push(l);
	for (const l of list) if (!born.current.has(l.k)) born.current.set(l.k, ++seq.current);
	for (const k of [...born.current.keys()]) if (!list.some((l) => l.k === k)) { born.current.delete(k); ready.current.delete(k); }
	const layers = list.sort((a, b) => born.current.get(a.k)! - born.current.get(b.k)!);
	// 잠긴 쪽은 읽을 창이 없어 「다 그려지면 갈아 끼우기」가 끝나지 않는다 — 바로 보인다
	if (!file) return <LockedSlide width={size.width} height={size.height ?? (size.width * size.h) / size.w} />;
	// 아직 다 그려진 창이 하나도 없다(처음 뜰 때) — 읽는 창은 숨기고 쪽 크기의 빈 틀(스켈레톤)을 보인다.
	// 전에는 읽는 동안의 빈 창이 그대로 보여, 덱을 열거나 쪽 목록을 굴리면 빈 칸에 글 · 그림이 조각조각 튀어나왔다 (2026.12.02)
	const blank = !ready.current.has(v.k);
	const sheetH = size.height ?? (size.width * size.h) / size.w;
	// 다른 쪽으로 넘어갈 때(또는 처음 뜰 때)만. 같은 쪽을 고쳐 다시 읽는 동안은 보이던 창이 더 새 모습이다. 쪽 목록 그림은 아직 고치기 전 모습일 수 있다
	const posterOn = !!poster && !ready.current.has(cur.k) && (blank || v.file !== cur.file);
	return (
		<>
			{blank && !posterOn && <div className="slide-skel" aria-hidden style={{ width: size.width, height: sheetH }} />}
			{layers.map((l) => {
				const on = l.k === v.k && !blank;
				return (
					<div key={l.k} style={{ position: "absolute", left: 0, top: 0, opacity: on ? undefined : 0, pointerEvents: on ? undefined : "none" }}>
						<SlideFrame file={l.file} rev={l.rev} revHash={l.revHash} {...size} quiet={!!asleep || !(l.k === v.k && !blank)}
							// 걷히는 옛 창이 null 을 알려도 지금 창을 지우지 않는다 (통째로 내려갈 때는 onGone)
							onWin={l.k !== cur.k || !onWin ? undefined : (win) => { if (win) onWin(win, l.file, l.rev); }}
							onView={(win) => {
								// 새 창이 글꼴을 다 읽고 자동 맞춤까지 그린 뒤 보인다 (rt.js settle).
								// load 만 보고 바꾸면 대신 글꼴로 그린 글이 한 번 출렁이고, 넘치는 글은 줄어들기 전 크기로 잠깐 보였다. 답이 없어도 1.5초 뒤에는 바꾼다
								const mine = born.current.get(l.k);
								ask(win, { t: "settle" }, 1500).catch(() => {}).then(() => {
									if (born.current.get(l.k) !== mine) return;
									ready.current.add(l.k);
									const c = latest.current, o = vis.current;
									if (l.k === c.k) {
										if (alive.current) readyCb.current?.();
										return redraw();
									}
									// 가는 길에 지나는 쪽 — 마지막 쪽이 아직이면 먼저 보인다. 휠을 잇달아 굴려도 옛 쪽에 멈춰 있지 않는다
									if (!ready.current.has(c.k) && o && l.at != null && c.at != null && o.at != null && (l.at - o.at) * (c.at - l.at) > 0) { vis.current = l; redraw(); }
								});
							}} />
					</div>
				);
			})}
			{posterOn && <img className="slide-poster" src={poster} alt="" draggable={false} style={{ width: size.width, height: sheetH }} />}
		</>
	);
}

/** 쪽 하나의 다시 그릴 표식(rev) — 그 쪽 것만 구독한다. 목록이 rev 표를 통째로 받으면 쪽 하나가 바뀔 때마다 모든 항목이 다시 그려진다.
 *  lag — 바뀐 뒤 그만큼 잠잠해지면 넘긴다. 쪽 목록 그림은 방향키로 요소를 한 칸씩 옮기는 동안 칸마다 다시 굽지 않고, 멈춘 뒤 한 번 굽는다 (2026.12.02) */
function useSlideRev(id: string, lag = 0): number {
	const rev = useDeck((s) => s.rev[id] || 0);
	const [late, setLate] = useState(rev);
	useEffect(() => {
		if (!lag) return;
		const h = setTimeout(() => setLate(rev), lag);
		return () => clearTimeout(h);
	}, [rev, lag]);
	return lag ? late : rev;
}

/** 쪽 그림 창(iframe)이 든 목록의 차례가 바뀌어도 창을 다시 읽지 않게 한다 — React 는 항목을 insertBefore · appendChild 로 옮기는데,
 *  iframe 은 DOM 에서 옮기면 처음부터 다시 읽혀 쪽 그림이 비었다가 다시 그려졌다. 브라우저가 상태를 지키는 옮기기(moveBefore · Chromium 133~)를
 *  주면 이 목록 안에서의 옮기기는 그것으로 한다. 없거나 거절하면 예전대로 옮긴다 (2026.12.02 · 이어 보기에서 쪽 차례가 바뀔 때) */
function keepFrames(el: HTMLElement | null) {
	const mv = (el as (HTMLElement & { moveBefore?: (n: Node, r: Node | null) => void }) | null)?.moveBefore;
	if (!el || !mv) return;
	const move = <T extends Node>(node: T, ref: Node | null, plain: () => T): T => {
		if (node.parentNode !== el || !el.isConnected) return plain();
		try { mv.call(el, node, ref); return node; } catch { return plain(); }
	};
	el.insertBefore = <T extends Node>(node: T, ref: Node | null) => move(node, ref, () => Node.prototype.insertBefore.call(el, node, ref) as T);
	el.appendChild = <T extends Node>(node: T) => move(node, null, () => Node.prototype.appendChild.call(el, node) as T);
}

/** 끌기 넘겨주기 — 슬라이드 창 안에서 시작한 끌기(범위 선택 · 옮기기 · 크기 · 넣기 · 잉크)가 창 밖으로 나가면 move · up 이 앱 창으로 온다.
 *  그것을 그 창 기준 자리로 바꿔 돌려보낸다(rt.js ptr). 창이 포인터를 붙잡으면(setPointerCapture) 앱 창에는 오지 않아 넘길 것도 없다.
 *  2026.12.01 : 쪽 밖으로 끌면 범위 선택 상자가 쪽 가장자리에 멈추고, 쪽 밖에서 손을 떼면 끌기가 끝나지 않았다 (PowerPoint 는 끊기지 않는다) */
let unrelay: (() => void) | null = null;
function relay(win: Window, on: boolean) {
	unrelay?.();
	if (!on) return;
	const f = [...document.querySelectorAll("iframe")].find((x) => x.contentWindow === win);
	if (!f) return;
	const send = (e: PointerEvent, type: "move" | "up") => {
		const r = f.getBoundingClientRect(), k = r.width / (f.offsetWidth || r.width) || 1;
		win.postMessage({ __deck: 1, t: "ptr", type, x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k, buttons: e.buttons, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey }, "*");
	};
	const move = (e: PointerEvent) => send(e, "move");
	const up = (e: PointerEvent) => { send(e, "up"); unrelay?.(); };
	addEventListener("pointermove", move, true);
	addEventListener("pointerup", up, true);
	addEventListener("pointercancel", up, true);
	unrelay = () => {
		removeEventListener("pointermove", move, true);
		removeEventListener("pointerup", up, true);
		removeEventListener("pointercancel", up, true);
		unrelay = null;
	};
}

/** 쪽 넘김 키 —앱 화면에서 누른 것도, 슬라이드 창이 넘겨준 것(rt.js key)도 여기서 처리한다. 처리했으면 true.
 *  슬라이드 안에서 요소를 고른 동안의 방향키는 rt.js 가 그 요소를 옮기는 데 쓰고 여기로 넘기지 않는다 */
function navKey(key: string): boolean {
	const st = useDeck.getState();
	const n = st.deck?.slides.length || 1;
	if (key === "ArrowDown" || key === "PageDown" || key === "ArrowRight") st.setCurrent(st.current + 1);
	else if (key === "ArrowUp" || key === "PageUp" || key === "ArrowLeft") st.setCurrent(st.current - 1);
	else if (key === "Home") st.setCurrent(0);
	else if (key === "End") st.setCurrent(n - 1);
	else return false;
	return true;
}

/** 도구 키 — 앱 화면에서 누른 것도, 슬라이드 창이 넘겨준 것(rt.js key)도 여기서 처리한다. 처리했으면 true.
 *  V 선택 · 1 핀(P) · 2 펜 · 3 화살표 · C 비교 · S 이어 보기 · F 서식 도구.
 *  2026.12.01 : 1 을 핀에 주고 펜 · 화살표를 한 칸씩 밀었다. 상자(3)는 걷었고 스케치(4)는 요청칸 · 검토 탭에서 연다 — 의견 도구와 같은 줄에 있어 헷갈렸다 */
function toolKey(raw: string): boolean {
	const st = useDeck.getState(), key = raw.toLowerCase();
	if (key === "v" || key === "e") st.setTool("select");
	else if (key === "p" || key === "1") st.setTool("pin");
	else if (key === "2") st.setTool("pen");
	else if (key === "3") st.setTool("arrow");
	else if (key === "4") st.setTool("memo");
	else if (key === "c") { if (st.vdiff) st.closeCompare(); else st.startCompare(); }
	else if (key === "s") setViewMode(st.flow ? "normal" : "flow");
	else return false;
	return true;
}

/** Ctrl+F 찾기 · Ctrl+H 바꾸기 · Ctrl+K 링크 · Ctrl+M 새 슬라이드 · Ctrl+P 인쇄 (PowerPoint 와 같다). 앱 화면에서 누른 것도 슬라이드 창이 넘겨준 것도. 처리했으면 true */
function barKey(raw: string): boolean {
	const k = raw.toLowerCase();
	// Ctrl+M 새 슬라이드 (지금 쪽 다음)
	if (k === "m" || k === "newslide") { const st = useDeck.getState(); void st.addSlide(st.current + 1); return true; }
	// Ctrl+P 인쇄 — 웹뷰의 인쇄(앱 화면 통째로) 대신 인쇄 창 (Print.tsx)
	if (k === "p" || k === "print") { appCmd("print"); return true; }
	const mode = k === "f" || k === "find" ? "find" : k === "h" || k === "replace" ? "replace" : k === "k" || k === "link" ? "link" : null;
	if (!mode) return false;
	useFind.getState().show(mode);
	return true;
}

/** F5 처음부터 · Shift+F5 지금 쪽부터 슬라이드 쇼 · Alt+F5 지금 쪽부터 발표자 보기 (PowerPoint 와 같다). 웹뷰의 새로 고침 대신 */
function showKey(here: boolean, presenter?: boolean) {
	if (presenter) startShow(undefined, true);
	else startShow(here ? undefined : 0);
}

/** Esc — 비교를 닫고, 지난 판을 보는 중이면 지금으로 돌아오고, 아니면 고르기 도구로. 앱 화면에서 누른 것도 슬라이드 창이 넘겨준 것도 */
function escKey() {
	// 잉크 도구(펜 · 형광펜 · 지우개 · 올가미)를 쓰는 중이면 그것부터 내려놓는다 (PowerPoint 와 같다)
	if (useInk.getState().tool) return useInk.getState().setTool(null);
	const st = useDeck.getState();
	// 빠진 쪽 목록을 펴 두었으면 그것부터 접는다 — 한 번에 비교까지 닫히면 목록을 보던 자리를 잃는다
	if (st.vdiff) { if (!foldRemoved()) st.closeCompare(); }
	else if (st.preview) st.setPreview(null);
	else st.setTool("select");
}

/** 쪽을 끌 때 쪽 id 를 싣는다 — 요청칸에 놓으면 @쪽 으로 들어간다 (Talk Composer) */
export const SLIDE_MIME = "application/x-decko-slide";
function dragSlide(e: React.DragEvent, id: string) {
	e.dataTransfer.setData(SLIDE_MIME, id);
	e.dataTransfer.effectAllowed = "copyMove";
}

/** 쪽 상태 표 — 쪽 목록 번호 칸. 상태가 없으면 아무것도 그리지 않는다. 누르면 그 자리에서 상태를 바꾼다 (2026.12.03 · 전에는 우클릭 하위 메뉴뿐이었다) */
function StatusTag({ id, status, readOnly }: { id: string; status?: SlideStatus; readOnly: boolean }) {
	const t = useT();
	if (!status) return null;
	const title = `${t("statusMenu")} · ${t(`status_${status}`)}`;
	if (readOnly) return <span className={"status " + status} title={title}>{t(`statusShort_${status}`)}</span>;
	return <button className={"status " + status} title={title} aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); openMenu(e, statusItems([id], t).sub); }}>{t(`statusShort_${status}`)}</button>;
}

/** 검토 진행 띠 — 쪽 목록 머리. 쪽마다 한 칸을 차례대로 상태 색으로 칠하고 「확정 n / 전체」를 붙인다 (2026.12.03 · Figma 「Ready for dev」).
 *  칸을 누르면 그 쪽으로, 「다음 검토」는 지금 쪽 뒤의 검토 요청 쪽으로(끝이면 처음부터). 상태를 단 쪽이 하나도 없으면 그리지 않는다 */
function ReviewStrip() {
	const t = useT();
	const slides = useDeck((s) => s.deck?.slides);
	const current = useDeck((s) => s.current);
	if (!slides?.some((s) => s.status)) return null;
	const done = slides.filter((s) => s.status === "done").length, review = slides.filter((s) => s.status === "review").length;
	const next = () => {
		const n = slides.length;
		// 누른 때의 지금 쪽 — 그린 때의 값은 잇달아 누르면 한 박자 늦다
		const at = useDeck.getState().current;
		for (let k = 1; k <= n; k++) { const i = (at + k) % n; if (slides[i].status === "review") return useDeck.getState().setCurrent(i); }
	};
	return (
		<div className="review-strip">
			<div className="cells" role="list" aria-label={t("reviewStrip")}>
				{slides.map((s, i) => (
					<button key={s.id} role="listitem" className={"cell " + (s.status ?? "none") + (i === current ? " on" : "")}
						onClick={() => useDeck.getState().setCurrent(i)} title={`${i + 1} · ${s.status ? t(`status_${s.status}`) : t("statusNone")}${s.title ? ` · ${s.title}` : ""}`} aria-label={`${i + 1}`} />
				))}
			</div>
			{/* 목록 폭이 좁아 한 줄에 다 넣으면 가운뎃점이 줄 끝에 매달렸다 — 확정 수와 남은 검토를 두 줄로 */}
			<div className="sum"><b>{t("reviewDone").replace("{n}", String(done)).replace("{all}", String(slides.length))}</b></div>
			{review > 0 && (
				<div className="sum">
					<span>{t("reviewLeft").replace("{n}", String(review))}</span>
					<button className="next" onClick={next} title={t("reviewNextHint")}>{t("reviewNext")} ›</button>
				</div>
			)}
		</div>
	);
}

/** 쪽 하나의 우클릭 항목 — 쪽 목록 · 이어 보기가 같이 쓴다. 빼기는 Delete 키와 같다.
 *  more 는 삭제 바로 앞에 끼울 하위 메뉴(구역 · 담당). 2026.12.03 : 구역 메뉴 9줄 · 담당 사람 수만큼이 그대로 이어 붙어 20줄을 넘었다 —
 *  하위 메뉴로 접어 삭제 앞에 둔다. 삭제는 늘 맨 끝 */
function slideItems(i: number, n: number, t: ReturnType<typeof useT>, more: MenuItem[] = []): MenuItem[] {
	const st = useDeck.getState();
	return [
		{ label: t("mention"), run: () => st.mentionSlide(i + 1) },
		"-",
		{ label: t("insertAbove"), run: () => st.addSlide(i) },
		{ label: t("insertBelow"), run: () => st.addSlide(i + 1) },
		{ label: t("duplicate"), run: () => st.duplicateSlide(i) },
		{ label: t("skipSlide"), checked: !!st.deck?.slides[i]?.skip, run: () => st.toggleSkip(i) },
		...(st.deck?.slides[i] ? [statusItems([st.deck.slides[i].id], t), slideSizeMenu([st.deck.slides[i].id], t)] : []),
		"-",
		{ label: t("moveUp"), run: () => st.moveSlide(i, i - 1), disabled: i === 0 },
		{ label: t("moveDown"), run: () => st.moveSlide(i, i + 2), disabled: i >= n - 1 },
		"-",
		...more,
		"-",
		{ label: t("removeSlide"), kbd: "Delete", danger: true, run: () => st.removeSlide(i), disabled: n < 2 },
	];
}

/** 여러 쪽을 고른 채 우클릭 — 고른 쪽 모두에 한다 (PowerPoint 와 같다). ids 는 목차 차례 (railSel pickedIds) */
function multiItems(ids: string[], t: ReturnType<typeof useT>): MenuItem[] {
	const st = useDeck.getState();
	const slides = st.deck?.slides ?? [];
	const at = ids.map((id) => slides.findIndex((s) => s.id === id)).filter((k) => k >= 0);
	const n = String(at.length);
	const hidden = at.every((k) => slides[k].skip);
	return [
		{ label: t("mentionN"), run: () => st.mentionSlide(at.map((k) => k + 1)) },
		"-",
		// 뒤 쪽부터 — 복제는 바로 뒤에 끼워 넣으니 앞 쪽의 자리가 밀리지 않는다
		{ label: t("duplicateN").replace("{n}", n), run: () => { for (const k of [...at].reverse()) void st.duplicateSlide(k); } },
		{ label: t("skipSlide"), checked: hidden, run: () => void st.editDeck((d) => ({ ...d, slides: d.slides.map((s) => (ids.includes(s.id) ? { ...s, skip: hidden ? undefined : true } : s)) })) },
		statusItems(ids, t),
		slideSizeMenu(ids, t),
		"-",
		{ label: t("removeSlidesN").replace("{n}", n), kbd: "Delete", danger: true, run: () => st.removeSlides(ids), disabled: at.length >= slides.length },
	];
}

/** 점 편집 중 우클릭한 점(v) · 선분(s) — rt.js contextmenu 가 보낸다. k 는 점 종류(c 꼭짓점 · s 부드러운 점 · t 직선 점) */
type PtHit = { kind: "v" | "s"; ri: number; pi: number; k?: string; t?: number; curved?: boolean };
/** 점 편집 메뉴 — PowerPoint 의 점 · 세그먼트 우클릭 메뉴와 같은 차례. 고르면 rt.js ptOp 이 고친다 (2026.12.02) */
function ptItems(pt: PtHit, t: ReturnType<typeof useT>, op: (v: Record<string, unknown>) => void): MenuItem[] {
	const at = { ri: pt.ri, pi: pt.pi };
	if (pt.kind === "s") return [
		{ label: t("ptAdd"), run: () => op({ op: "add", ...at, t: pt.t }) },
		"-",
		{ label: t("ptSegLine"), checked: !pt.curved, run: () => op({ op: "line", ...at }) },
		{ label: t("ptSegCurve"), checked: !!pt.curved, run: () => op({ op: "curve", ...at }) },
		"-",
		{ label: t("ptExit"), kbd: "Esc", run: () => op({ op: "exit" }) },
	];
	return [
		{ label: t("ptDelete"), kbd: "Delete", run: () => op({ op: "del", ...at }) },
		"-",
		{ label: t("ptSmooth"), checked: pt.k === "s", run: () => op({ op: "smooth", ...at }) },
		{ label: t("ptStraight"), checked: pt.k === "t", run: () => op({ op: "straight", ...at }) },
		{ label: t("ptCorner"), checked: pt.k === "c", run: () => op({ op: "corner", ...at }) },
		"-",
		{ label: t("ptExit"), kbd: "Esc", run: () => op({ op: "exit" }) },
	];
}

/** 지난 판을 보는 동안의 우클릭 — 지난 판의 쪽은 고칠 수 없으니 돌아가거나 되돌리는 것만 둔다 */
function previewItems(t: ReturnType<typeof useT>): MenuItem[] {
	const st = useDeck.getState();
	const p = st.preview;
	return p ? [
		{ label: t("backToNow"), run: () => st.setPreview(null) },
		{ label: t("restore"), run: () => st.restore(p), disabled: !!st.running },
	] : [];
}

/** 옆 영역 너비 — 이 PC 에만 남긴다(설정 파일에 넣을 만한 값이 아니다). 저장소가 막혀도 기본값으로 그린다 */
function useWidth(key: string, init: number, min: number, max: number) {
	const k = "decko.width." + key;
	const [w, setW] = useState(() => {
		try { const v = Number(localStorage.getItem(k)); return v ? Math.min(max, Math.max(min, v)) : init; } catch { return init; }
	});
	const set = useCallback((v: number | null) => {
		const n = v == null ? init : Math.round(Math.min(max, Math.max(min, v)));
		setW(n);
		try { localStorage.setItem(k, String(n)); } catch {}
	}, [k, init, min, max]);
	return [w, set] as const;
}

/** 영역 경계 손잡이 — 끌기 · 화살표 키(Shift 는 크게)로 너비를 바꾸고, 두 번 누르면 기본 너비로 돌린다.
 *  끄는 동안 iframe 이 포인터를 가로채면 손을 놓쳐서 포인터를 손잡이에 붙잡아 둔다. */
function Splitter({ side, at, set, label }: { side: "left" | "right"; at: number; set: (v: number | null) => void; label: string }) {
	const [drag, setDrag] = useState(false);
	const start = useRef({ x: 0, w: 0 });
	const dir = side === "left" ? 1 : -1;
	return (
		<div
			className={"split" + (drag ? " on" : "")}
			style={side === "left" ? { left: at - 3 } : { right: at - 3 }}
			role="separator"
			aria-orientation="vertical"
			aria-label={label}
			aria-valuenow={at}
			tabIndex={0}
			onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, w: at }; setDrag(true); }}
			onPointerMove={(e) => { if (drag) set(start.current.w + (e.clientX - start.current.x) * dir); }}
			onPointerUp={() => setDrag(false)}
			onPointerCancel={() => setDrag(false)}
			onDoubleClick={() => set(null)}
			onKeyDown={(e) => {
				const step = e.shiftKey ? 48 : 12;
				if (e.key === "ArrowLeft") set(at - step * dir);
				else if (e.key === "ArrowRight") set(at + step * dir);
				else if (e.key === "Home" || e.key === "Enter") set(null);
				else return;
				e.preventDefault();
				e.stopPropagation();
			}}
		/>
	);
}

export default function Workspace() {
	const setTool = useDeck((s) => s.setTool);
	// 공유 폴더 우편함을 정한 덱이면 열려 있는 동안 주고받는다 (sync.rs). 공유 덱 창(팀원)은 소유자의 것이라 하지 않는다
	const line = useDeck((s) => s.line);
	const deckDir = useDeck((s) => s.dir);
	useSync(remote || line?.sian ? null : deckDir);
	useCloudSync(remote || line?.sian ? null : deckDir);
	// 확대/축소 미리 보기 — 가리키는 쪽이 바뀌면 다시 굽는다 (Zoom.tsx)
	useZoomThumbs();
	// 쪽 목록 그림은 덱을 닫거나 바꾸면 버린다 (thumbs.ts). 고쳤을 수 있으니 처음 화면 카드 그림도 버린다
	const deckId = useDeck((s) => s.id);
	useEffect(() => () => { dropShots(); dropCardShot(deckDir); }, [deckId]);
	const setCurrent = useDeck((s) => s.setCurrent);
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			const tgt = e.target as Element;
			if (e.key === "F5") { showKey(e.shiftKey, e.altKey); e.preventDefault(); return; }
			// Alt+F9 안내선 · Shift+F9 눈금선 (PowerPoint 와 같다 · Rulers.tsx). 요청칸 · 찾기 칸에서 치는 중이면 넘긴다
			if (e.key === "F9" && !e.ctrlKey && !tgt.closest?.("input, textarea, [contenteditable]") && gridKey(e.altKey, e.shiftKey)) { e.preventDefault(); return; }
			if (e.ctrlKey && !e.altKey && barKey(e.key)) { e.preventDefault(); return; }
			if (tgt.closest?.("input, textarea, [contenteditable]") || e.ctrlKey || e.altKey || e.metaKey) return;
			if (!toolKey(e.key) && !navKey(e.key)) {
				if (e.key === "Escape") escKey();
				else return;
			}
			e.preventDefault();
		};
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	}, [setTool, setCurrent]);
	const t = useT();
	const [railW0, setRailW0] = useWidth("rail", 164, 96, 280);
	// 개요 보기는 글을 읽고 쓰는 칸이라 쪽 목록보다 넓다 — 너비를 따로 기억한다 (2026.12.01)
	const outline = useOutline((s) => s.on);
	const [outW, setOutW] = useWidth("outline", 320, 220, 600);
	const railW = outline ? outW : railW0, setRailW = outline ? setOutW : setRailW0;
	const tone = useView((s) => s.tone);
	const [talkW, setTalkW] = useWidth("talk", 384, 300, 720);
	// 대화를 접으면 등뼈 폭만 남는다 — 무대가 그만큼 넓어진다. 펼 때는 접기 전 너비로
	const folded = useTalkFold((s) => s.folded);
	const sideW = folded ? 44 : talkW;
	// 접고 펴는 동안만 칸 너비가 미끄러진다 — 대화 내용은 편 너비(--talk-w) 그대로 오른쪽에 붙어 서랍처럼 드러난다 (app.css .work.glide)
	const glide = useGlide(String(folded));
	const show = useView((s) => s.show);
	return (
		<main onPointerDownCapture={(e) => { if (e.isTrusted) feature("edit"); }}
			onKeyDownCapture={(e) => { if (e.isTrusted && !e.repeat) feature("edit"); }} className={"work" + (tone !== "color" ? ` tone-${tone}` : "") + (glide ? " glide" : "")} style={{ gridTemplateColumns: `${railW}px minmax(0, 1fr) ${sideW}px`, "--talk-w": `${talkW}px` } as React.CSSProperties}>
			{show && <SlideShow />}
			{/* 쇼를 마친 뒤 잉크를 남길지 — 쇼가 닫혀도 떠 있어야 해서 쇼 밖에 둔다 */}
			<InkKeep />
			{/* 슬라이드 쇼 설정 · 쇼 재구성 창 · 예행 연습 시간 저장 묻기 (ShowSetup.tsx) */}
			<ShowSetupHost />
			{outline ? <Outline /> : <Rail />}
			<FontReplaceDialog />
			<SlideSizeDialog />
			<Stage />
			<Talk />
			{/* 무대는 360px 아래로 줄이지 않는다 — 옆 영역을 넓혀도 슬라이드가 보여야 한다 */}
			<Splitter side="left" at={railW} set={(v) => setRailW(v == null ? v : Math.min(v, innerWidth - sideW - 360))} label={t("slides")} />
			{!folded && <Splitter side="right" at={talkW} set={(v) => setTalkW(v == null ? v : Math.min(v, innerWidth - railW - 360))} label={t("talk")} />}
		</main>
	);
}

// ── 쪽 목록 ──
function usePreviewDeck(): Deck | null {
	const preview = useDeck((s) => s.preview);
	const id = useDeck((s) => s.id);
	const [d, setD] = useState<Deck | null>(null);
	useEffect(() => {
		if (!preview) return setD(null);
		fetch(deckUrl(id, "deck.json", preview.hash)).then((r) => r.json()).then(setD, () => setD(null));
	}, [preview, id]);
	return d;
}

function Rail() {
	const t = useT();
	const live = useDeck((s) => s.deck)!;
	const preview = useDeck((s) => s.preview);
	const past = usePreviewDeck();
	const deck = preview && past ? past : live;
	const current = useDeck((s) => s.current);
	const setCurrent = useDeck((s) => s.setCurrent);
	// 핀 개수만 — 의견 글이 바뀌는 동안 쪽 그림(iframe)을 다시 그리지 않는다
	const pinKey = useDeck((s) => pinCountKey(s.pins));
	const pinN = useMemo(() => pinNums(pinKey), [pinKey]);
	// 마지막 턴의 도구 목록만 — 글자가 흐르는 동안(답만 바뀜) 쪽 목록이 다시 그려지지 않게
	const lastTools = useDeck((s) => s.turns[s.turns.length - 1]?.tools);
	const vdiff = useDeck((s) => s.vdiff);
	const mentionSlide = useDeck((s) => s.mentionSlide);
	const moveSlides = useDeck((s) => s.moveSlides);
	const addSlide = useDeck((s) => s.addSlide);
	const removeSlides = useDeck((s) => s.removeSlides);
	// 고른 쪽 (railSel.ts · 2026.12.03) — 그냥 누르기 · Ctrl · Shift 로 여러 개. 지금 쪽이 고른 것 밖으로 가면(휠 · 방향키) 그 쪽 하나로 돌아간다
	const selIds = useRailSel((s) => s.ids);
	const curId = live.slides[current]?.id;
	useEffect(() => { if (curId && !useRailSel.getState().ids.includes(curId)) useRailSel.setState({ ids: [curId], anchor: curId }); }, [curId]);
	const picked = useMemo(() => new Set(curId && selIds.includes(curId) ? selIds : curId ? [curId] : []), [selIds, curId]);
	const pick = (e: React.MouseEvent | React.KeyboardEvent, i: number) => {
		if (preview) return setCurrent(i);
		const order = live.slides.map((s) => s.id);
		const r = pickSlides(order, useRailSel.getState(), order[i], e.shiftKey ? "range" : e.ctrlKey || e.metaKey ? "toggle" : "one");
		useRailSel.setState({ ids: r.ids, anchor: r.anchor });
		setCurrent(order.indexOf(r.current));
	};
	// 끄는 쪽 자리와 함께 옮기는 쪽 수 — 여러 개면 끄는 쪽에 수를 달고 나머지 고른 쪽은 흐리게
	const [drag, setDrag] = useState<{ i: number; n: number } | null>(null);
	const [dropAt, setDropAt] = useState<number | null>(null);
	// 쪽 끌어 옮기기 — 포인터로 (2026.12.02). 전에는 HTML 끌기(draggable · dragover · drop)였는데, 창에 파일 끌어 놓기(tauri dragDropEnabled)를 켜 두면
	//   Windows WebView2 가 페이지 안 끌기의 dragover · drop 을 보내지 않아 7번을 1번 자리로 끌어도 옮겨지지 않았다.
	//   5px 넘게 움직이면 끌기로 본다. 쪽 위에 놓으면 그 쪽의 위 반이면 앞, 아래 반이면 뒤로 옮기고, 요청칸에 놓으면 그 쪽을 요청에 넣는다(전의 끌어 놓기와 같다)
	//   끄는 쪽은 PowerPoint 처럼 손을 따라 움직이고(transform — 쪽 그림 iframe 을 다시 읽지 않는다), 놓으면 쪽들이 새 자리로 미끄러져 간다(FLIP)
	//   2026.12.03 : 고른 쪽이 여럿이면 함께 옮긴다. Ctrl · Shift 를 누른 채 누르면 끌지 않고 고르기만 한다
	const press = useRef<{ i: number; ids: string[]; x: number; y: number; on: boolean; el: HTMLElement | null; top: number } | null>(null);
	const dragged = useRef(false);
	/** 놓은 순간 쪽마다의 자리 — 쪽 차례가 바뀌어 다시 그려진 뒤(useLayoutEffect) 그 자리에서 새 자리로 미끄러지게 */
	const flip = useRef<{ at: Map<HTMLElement, DOMRect> } | null>(null);
	const glide = () => {
		const f = flip.current;
		if (!f) return;
		flip.current = null;
		const els = [...f.at.keys()].filter((el) => el.isConnected);
		for (const el of els) { el.style.transition = "none"; el.style.transform = ""; el.style.zIndex = ""; el.style.pointerEvents = ""; }
		const moves = els.map((el) => { const a = f.at.get(el)!, b = el.getBoundingClientRect(); return [el, a.left - b.left, a.top - b.top] as const; }).filter(([, dx, dy]) => Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5);
		for (const [el, dx, dy] of moves) el.style.transform = `translate(${dx}px, ${dy}px)`;
		void document.body.offsetHeight;
		for (const [el] of moves) {
			el.style.transition = "transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)";
			el.style.transform = "";
			el.addEventListener("transitionend", () => { el.style.transition = ""; }, { once: true });
		}
	};
	// 차례가 바뀐 그림이 화면에 오르기 전에 미끄러짐을 건다
	useLayoutEffect(glide, [deck.slides]);
	const railDrag = (e: React.PointerEvent, i: number) => {
		if (e.button !== 0 || preview || e.shiftKey || e.ctrlKey || e.metaKey) return;
		// 고른 쪽 하나를 끌면 고른 쪽 모두를(목차 차례로), 고르지 않은 쪽을 끌면 그 쪽만 옮긴다
		const id = deck.slides[i].id;
		const ids = picked.size > 1 && picked.has(id) ? live.slides.filter((s) => picked.has(s.id)).map((s) => s.id) : [id];
		press.current = { i, ids, x: e.clientX, y: e.clientY, on: false, el: e.currentTarget.closest<HTMLElement>(".rail-item"), top: listRef.current?.scrollTop ?? 0 };
		const box = () => document.querySelector(".talk .box");
		/** 놓을 자리 — 쪽 번호(「이 자리 앞에」) · 요청칸이면 "talk" · 그 밖이면 null */
		const target = (x: number, y: number): number | "talk" | null => {
			const el = document.elementFromPoint(x, y);
			if (!el) return null;
			if (box()?.contains(el)) return "talk";
			const item = el.closest<HTMLElement>(".rail-item[data-i]");
			if (item) {
				const r = item.getBoundingClientRect();
				return Number(item.dataset.i) + (y > r.top + r.height / 2 ? 1 : 0);
			}
			return el.closest(".rail-end") ? deck.slides.length : null;
		};
		let raf = 0, want: number | null = null;
		const move_ = (ev: PointerEvent) => {
			const p = press.current;
			if (!p) return;
			if (!p.on) {
				if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 5) return;
				p.on = true;
				setDrag({ i: p.i, n: p.ids.length });
				document.body.classList.add("rail-dragging");
				// 끄는 쪽이 놓을 자리 찾기(elementFromPoint)를 가리지 않게
				if (p.el) { p.el.style.pointerEvents = "none"; p.el.style.zIndex = "5"; p.el.style.transition = "none"; }
			}
			// 목록 끝에 닿으면 굴린다 — 긴 덱에서 아래 쪽을 위로 끌 때
			const r = listRef.current?.getBoundingClientRect();
			if (r && ev.clientY < r.top + 32) listRef.current!.scrollBy(0, -14);
			else if (r && ev.clientY > r.bottom - 32) listRef.current!.scrollBy(0, 14);
			// 손을 따라 — 목록이 굴러간 만큼 더한다
			if (p.el) p.el.style.transform = `translate(${ev.clientX - p.x}px, ${ev.clientY - p.y + (listRef.current?.scrollTop ?? 0) - p.top}px) scale(1.04)`;
			const at = target(ev.clientX, ev.clientY);
			// 놓을 자리는 한 프레임에 한 번만 — 움직일 때마다 쪽 목록 전체를 다시 그리면 긴 덱에서 끊긴다
			want = typeof at === "number" ? at : null;
			if (!raf) raf = requestAnimationFrame(() => { raf = 0; setDropAt(want); });
			box()?.classList.toggle("dropping", at === "talk");
		};
		const up = (ev: PointerEvent) => {
			removeEventListener("pointermove", move_);
			removeEventListener("pointerup", up);
			removeEventListener("pointercancel", up);
			if (raf) cancelAnimationFrame(raf);
			const p = press.current;
			press.current = null;
			if (!p?.on) return;
			document.body.classList.remove("rail-dragging");
			box()?.classList.remove("dropping");
			setDrag(null);
			setDropAt(null);
			// 끌기 뒤에 따라오는 누르기(click)가 놓은 자리의 쪽을 고르지 않게
			dragged.current = true;
			setTimeout(() => { dragged.current = false; }, 0);
			const at = ev.type === "pointercancel" ? null : target(ev.clientX, ev.clientY);
			// 쪽마다 지금 자리를 적어 둔다(끄는 쪽은 놓은 자리). 차례가 바뀌면 그 자리에서 새 자리로, 안 바뀌면 끄는 쪽만 제자리로 미끄러진다
			const items = [...(listRef.current?.querySelectorAll<HTMLElement>(".rail-item") ?? [])];
			flip.current = { at: new Map(items.map((el) => [el, el.getBoundingClientRect()])) };
			// 차례는 화면에 바로 들어가고 파일은 뒤에서 쓴다 (store putDeck) — 바뀌었으면 다시 그린 뒤 미끄러진다(useLayoutEffect).
			// 제 자리 · 목록 밖 · 요청칸 · 팀원(소유자만 옮긴다)이면 차례가 그대로다 — 끄는 쪽만 제자리로
			const before = useDeck.getState().deck;
			if (typeof at === "number") moveSlides(p.ids, at);
			if (useDeck.getState().deck === before) glide();
			if (at === "talk") { const now = useDeck.getState().deck?.slides ?? []; mentionSlide(p.ids.map((x) => now.findIndex((s) => s.id === x) + 1).filter((n) => n > 0)); }
		};
		addEventListener("pointermove", move_);
		addEventListener("pointerup", up);
		addEventListener("pointercancel", up);
	};
	const lastFiles = useMemo(() => new Set(lastTools?.map((x) => x.file).filter(Boolean)), [lastTools]);
	// Claude 가 지금 만지는 쪽 (2026.12.01 live.ts) — 읽는 중 · 고치는 중 · 고침(반영 대기) · 방금 바뀜
	// 작업 과정(trail.ts)이 미리보기 위에 얹던 글 띠는 걷었다 — 작은 쪽 그림을 가렸다. 번호 칸의 ✻ 와 테두리로 보인다
	const claudeAt = useClaudeRail();
	const listRef = useRef<HTMLDivElement>(null);
	// 구역 — 첫 쪽 자리마다 구역 머리. 접은 구역의 쪽은 목록에서 감춘다
	const secs = useMemo(() => ranges(deck.slides, deck.sections), [deck.slides, deck.sections]);
	const folded = useSections((s) => s.folded);
	useEffect(() => { listRef.current?.querySelectorAll(".rail-item.on")[0]?.scrollIntoView({ block: "nearest" }); }, [current]);
	// 쪽 담당 (2026.11.27) — 담당이 하나라도 있으면 목록 머리에 거르기(모든 쪽 · 내 담당 · 사람마다 · 담당 없음)와 「담당표」. 소유자 · 팀원 누구나.
	// 「담당 쪽만」 권한이면 맡지 않은 쪽을 흐리게. 담당 쪽만 보는 사람에게 남의 쪽은 잠긴 자리로 온다(LockedSlide)
	const assign = useDeck((s) => s.assign);
	const me = useSettings((s) => s.s.me.trim());
	const role = useRole();
	const sharing = useCollab((c) => !!c.info);
	const people = useMemo(() => [...new Set(Object.values(assign).flat())].sort((a, b) => a.localeCompare(b)), [assign]);
	// null 모든 쪽 · "" 담당 없음 · 이름 그 사람 담당
	const [only, setOnly] = useState<string | null>(null);
	const [board, setBoard] = useState(false);
	const shows = (id: string) => only === null || (only === "" ? !assign[id]?.length : !!assign[id]?.includes(only));
	const label = only === null ? t("assignAll") : only === "" ? t("assignNobody") : only === me ? t("assignMineOpt") : t("assignOf").replace("{name}", only);
	const pickWho = (e: React.MouseEvent) => openMenu(e, [
		{ label: t("assignAll"), checked: only === null, run: () => setOnly(null) },
		...(me && people.includes(me) ? [{ label: t("assignMineOpt"), checked: only === me, run: () => setOnly(me) }] : []),
		...(people.some((p) => p !== me) ? ["-" as const] : []),
		...people.filter((p) => p !== me).map((p) => ({ label: t("assignOf").replace("{name}", p), checked: only === p, run: () => setOnly(p) })),
		"-" as const,
		{ label: t("assignNobody"), checked: only === "", run: () => setOnly("") },
	]);

	return (
		<nav className="rail" ref={listRef} aria-label={t("slides")}
			// 굴리는 동안은 쪽 그림을 새로 굽지 않고, 멈추면 그때 보이는 쪽부터 굽는다 (thumbs.ts quietBakes · 2026.12.04)
			onScroll={() => quietBakes(250)}
			onKeyDown={(e) => {
				if (preview || (e.target as Element).closest?.("input, textarea, [contenteditable]")) return;
				const order = live.slides.map((s) => s.id);
				// Delete · Backspace 고른 쪽 모두 삭제 · Ctrl+A 모두 고르기 · Shift+↑↓ 고른 범위 넓히기 · Esc 지금 쪽 하나로 (PowerPoint 와 같다)
				if (e.key === "Delete" || e.key === "Backspace") {
					removeSlides(pickedIds());
					// 누르던 쪽이 지워져 초점이 문서로 빠지면 이어서 Delete 를 눌러도 목록이 받지 못한다 — 새 지금 쪽으로
					requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(".rail-item.on .thumb")?.focus({ preventScroll: true }));
				}
				else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") useRailSel.setState({ ids: order, anchor: useRailSel.getState().anchor ?? curId ?? null });
				else if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
					const to = Math.max(0, Math.min(order.length - 1, current + (e.key === "ArrowUp" ? -1 : 1)));
					const r = pickSlides(order, useRailSel.getState(), order[to], "range");
					useRailSel.setState({ ids: r.ids, anchor: r.anchor });
					setCurrent(to);
				} else if (e.key === "Escape" && picked.size > 1 && curId) useRailSel.setState({ ids: [curId], anchor: curId });
				else return;
				e.preventDefault();
				// 앱 전체 키(쪽 넘김 · 도구 · Esc)로 가지 않게
				e.stopPropagation();
			}}>
			{(people.length > 0 || (sharing && !remote)) && (
				<div className="rail-filter">
					<button className={"rail-mine" + (only !== null ? " on" : "")} onClick={pickWho} aria-haspopup="menu" title={t("assignFilterHint")}>
						{label}{only !== null && <span className="n">{deck.slides.filter((s) => shows(s.id)).length}</span>}
					</button>
					<button className={"rail-board" + (board ? " on" : "")} onClick={() => setBoard(!board)} aria-expanded={board} title={t("assignBoardHint")}>{t("assignBoard")}</button>
				</div>
			)}
			{board && <AssignBoard onClose={() => setBoard(false)} />}
			{!preview && <ReviewStrip />}
			{deck.slides.map((sl, i) => {
				const isMine = !!assign[sl.id]?.includes(me);
				const sec = secs.find((r) => i >= r.from && i < r.to);
				const head = sec && sec.from === i ? <SectionHead key={"sec-" + sec.start} r={sec} readOnly={!!preview} /> : null;
				// 쪽마다 쪽 id 로 키를 준 묶음 하나 — 배열([머리, 항목])로 돌려주면 바깥 목록이 자리 번호로 키가 잡혀, 쪽 차례가 바뀌면
				// 같은 자리에 온 다른 쪽 항목을 지우고 새로 만들었다(미리보기도 새로 · 2026.12.02). 묶음이면 항목을 옮기기만 한다
				if (sec && folded.has(sec.start)) return <Fragment key={sl.id}>{head}</Fragment>;
				if (!shows(sl.id)) return <Fragment key={sl.id}>{head}</Fragment>;
				const n = pinN.get(sl.id)?.open ?? 0;
				// 비교 차이는 숫자 대신 미리보기 테두리로 — 숫자는 비교 렌즈를 켰을 때만. 0.1% 차이에 모든 쪽이 빨간 글자로 칠해지면 무엇이 급한지 안 보인다
				// 판 비교 중이면 고른 판과 다른 쪽에 점선 테두리 · 그 뒤에 생긴 쪽에 「새」 — 바뀐 쪽만 골라 넘겨 볼 수 있게
				const vs = !preview ? vdiff?.slides[sl.id] : undefined;
				return <Fragment key={sl.id}>{head}
					<div data-i={i} className={"rail-item" + (i === current ? " on" : "") + (!preview && picked.has(sl.id) ? " sel" : "") + (dropAt === i ? " drop-before" : "") + (drag?.i === i ? " dragging" : "") + (drag && drag.n > 1 && drag.i !== i && picked.has(sl.id) ? " carried" : "") + (vs ? " drift" : "") + (role === "assigned" && !isMine ? " notmine" : "") + (sl.hidden ? " locked" : "") + (sl.skip ? " skip" : "")}
						// 누른 쪽을 지금 쪽으로 — PowerPoint 처럼 메뉴가 가리키는 쪽이 무대에 보인다. 여러 개 고른 쪽 위에서는 고른 것을 그대로 두고 고른 쪽 모두에
						onContextMenu={(e) => {
							if (!preview && picked.size > 1 && picked.has(sl.id)) return openMenu(e, multiItems(pickedIds(), t));
							if (!preview) useRailSel.setState({ ids: [sl.id], anchor: sl.id });
							setCurrent(i);
							openMenu(e, preview ? previewItems(t) : slideItems(i, live.slides.length, t, [{ label: t("rbSection"), sub: sectionItems(t, i) }, ...assignItems(sl.id, t)]));
						}}>
						<div className="no">
							{/* 숨긴 슬라이드는 PowerPoint 처럼 번호에 빗금 */}
							<span title={sl.skip ? t("skipSlide") : undefined}>{i + 1}</span>
							{n > 0 && <span className="pins" title={`${t("pins")} ${n}`} />}
							{vs && <span className="drift">{vs === "added" ? t("vsAdded") : t("vsChangedOne")}</span>}
							{/* Claude 가 이 쪽을 만지는 중 — 핀 점 · 「바뀜」 과 같은 번호 칸에. 글 띠를 미리보기 위에 얹으면 작은 쪽 그림을 가린다 */}
							{claudeAt.has(sl.file) && !preview && <span className={"claude-at " + claudeAt.get(sl.file)} role="img" title={`Claude · ${t(RAIL_LABEL[claudeAt.get(sl.file)!])}`} aria-label={`Claude · ${t(RAIL_LABEL[claudeAt.get(sl.file)!])}`}>✻</span>}
							<StatusTag id={sl.id} status={sl.status} readOnly={!!preview} />
							<AssignTag slideId={sl.id} />
							<SlideFaces slideId={sl.id} />
							{!preview && <button className="at" onClick={() => mentionSlide(i + 1)} title={`${t("mention")} (@${i + 1})`} aria-label={`${t("mention")} @${i + 1}`}>@</button>}
						</div>
						<button className={"thumb" + (claudeAt.has(sl.file) && !preview ? " claude-" + claudeAt.get(sl.file) : "")} style={{ "--ar": slideSize(deck, sl).w / slideSize(deck, sl).h } as React.CSSProperties} draggable={false} onPointerDown={(e) => railDrag(e, i)}
							onClick={(e) => { if (!dragged.current) pick(e, i); }} aria-pressed={!preview && picked.size > 1 ? picked.has(sl.id) : undefined} title={[sl.title || `${i + 1}`, vs && vdiff ? `#${vdiff.base.n} ${vs === "added" ? t("vsAdded") : t("vsChangedOne")}` : "", lastFiles.has(sl.file) ? t("changed") : ""].filter(Boolean).join(" · ")} aria-current={i === current}>
							<ThumbFrame sid={sl.id} file={sl.file} w={slideSize(deck, sl).w} h={slideSize(deck, sl).h} revHash={preview?.hash} />
							{lastFiles.has(sl.file) && !preview && <span className="fresh" aria-label={t("changed")} />}
							{drag?.i === i && drag.n > 1 && <span className="drag-n" aria-hidden>{drag.n}</span>}
						</button>
						{/* 쪽 사이 틈에 손을 대면 「+」 줄이 뜬다 — 끝에만 있는 빈 쪽 상자보다 원하는 자리에 바로 끼운다 */}
						{!preview && <button className="rail-ins" onClick={() => addSlide(i + 1)} title={t("addSlide")} aria-label={`${t("addSlide")} (${i + 1} ↓)`}><i /></button>}
					</div>
				</Fragment>;
			})}
			{!preview && (
				<div className={"rail-end" + (dropAt === deck.slides.length ? " drop-before" : "")}>
					<button onClick={() => addSlide(deck.slides.length)}>+ {t("addSlide")}</button>
				</div>
			)}
		</nav>
	);
}

/** 쪽 목록에서 이 미리보기가 보이는 자리에서 얼마나 떨어져 있는가 (px · 보이면 0). 굽기 차례에 쓴다 (thumbs.ts takeSlot prio) */
function railDistance(el: HTMLElement | null): number {
	const list = el?.closest(".rail");
	if (!el || !list) return 0;
	const r = el.getBoundingClientRect(), v = list.getBoundingClientRect();
	return r.bottom < v.top ? v.top - r.bottom : r.top > v.bottom ? r.top - v.bottom : 0;
}

/** 쪽 목록 미리보기는 목록에서 보이는 언저리(위아래 한 화면쯤)에 있을 때만 굽는다.
 *  쪽마다 늘 띄우면 큰 덱(수백 쪽 · 큰 그림)을 여는 순간 iframe 이 쪽 수만큼 원본 크기로 그림을 읽어 웹뷰가 버벅이거나 멈춘다.
 *  내보내기 · 비교 검사는 화면 밖 틀(offscreen)을 따로 쓰므로 이것과 무관하다.
 *  2026.12.02 : 미리보기를 늘 살아 있는 슬라이드 창으로 두던 것을 구운 그림으로 바꿨다 (thumbs.ts). 창은 구울 때만 잠깐 뜨고 내려간다.
 *               보이는 언저리 쪽마다 원본 크기 문서 · 런타임이 돌아 덱 하나에 문서가 20개 남짓이었다 — 이제 무대와 앞뒤 쪽 셋만 남는다.
 *               그림은 덱을 닫을 때까지 남아, 멀리 굴렸다 돌아와도 다시 굽지 않는다.
 *  2026.12.04 : memo: 쪽을 넘기거나 메모를 저장하면 목록 전체가 다시 그려지지만, 파일 · 크기가 그대로인 미리보기는 관찰을 다시 걸지 않는다 */
const ThumbFrame = memo(function ThumbFrame({ sid, ...p }: { sid: string; file: string; w: number; h: number; revHash?: string }) {
	const ref = useRef<HTMLDivElement>(null);
	// 이 쪽의 rev 만 — 방향키로 요소를 한 칸씩 옮기는 동안은 굽지 않고 멈춘 뒤 한 번 굽는다 (useSlideRev)
	const rev = useSlideRev(sid, 350);
	const [width, setWidth] = useState(0);
	const [near, setNear] = useState(false);
	useLayoutEffect(() => {
		const el = ref.current!;
		const ro = new ResizeObserver(() => setWidth(el.clientWidth));
		ro.observe(el);
		const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: el.closest(".rail"), rootMargin: "100% 0px" });
		io.observe(el);
		return () => { ro.disconnect(); io.disconnect(); };
	}, []);
	const id = useDeck((s) => s.id);
	// 층(마스터 · 레이아웃) · 머리글/바닥글이 바뀌어도 다시 굽는다 — 둘 다 쪽 파일 밖에 있어 rev 가 그대로다
	// 깔 층이 없는 쪽은 null 로 남는다(useLayerHtml): 빈 층으로 친다. 깔 층이 있는 쪽은 다 읽을 때까지 굽지 않는다 (2026.12.04).
	// 전에는 층 없이 한 번 굽고 층이 읽히면 또 구웠다. 디스크에 남기면서는 층 빠진 그림이 다음에 열 때 먼저 보였다
	const layerFiles = useDeck((s) => layerFilesOf(s.deck, p.file));
	const layerRead = useLayerRead(p.file);
	const layer = layerRead.html ?? "";
	// 레이아웃을 바꾼 직후에는 옛 층이 남아 있다. 새 층 파일 묶음을 다 읽은 뒤에 굽는다 (2026.12.04 · 전에는 옛 층으로 한 번 더 구웠다)
	const layerReady = !layerFiles || (layerRead.html !== null && layerRead.of === layerFiles);
	const hf = useDeck((s) => {
		const d = s.deck, i = d ? slideIndex(d, p.file) : -1;
		const v = d && i >= 0 ? hfOf(d, i) : null;
		return v ? `${v.date ?? ""}\n${v.num ?? ""}\n${v.footer ?? ""}` : "";
	});
	// 서식(.css)만 바뀌어도 다시 굽는다. 쪽 파일이 그대로라 rev 가 안 바뀌어, 서식 「변형」이나 Claude 가 theme.css 만 고치면 쪽 목록이 옛 색으로 남았다 (2026.12.03).
	// 쪽 rev 처럼 잠잠해진 뒤 한 번만 (변형을 잇달아 누르는 동안 굽지 않게)
	const cssNow = useDeck((s) => s.cssRev);
	const [css, setCss] = useState(cssNow);
	useEffect(() => {
		const h = setTimeout(() => setCss(cssNow), 350);
		return () => clearTimeout(h);
	}, [cssNow]);
	const bw = width > 0 ? bakeWidth(width) : 0;
	const slot = `${id}|${p.file}|${p.revHash ?? ""}`;
	const key = !bw || !layerReady ? null : `${rev}|${css}|${digest(layer)}|${digest(hf)}|${bw}`;
	const shot = useThumbs((s) => s.shots[slot]);
	const fresh = !!shot && shot.key === key;
	// 구울 자리를 받은 동안만 슬라이드 창을 띄운다. done — 받은 자리를 돌려주기
	const [baking, setBaking] = useState(false);
	const done = useRef<() => void>(() => {});
	// 디스크에 남긴 그림 (thumbcache.rs · 2026.12.04). 굽기 전에 앱 캐시 폴더에서 먼저 찾고, 없으면 구워서 담는다.
	// 화면 열쇠의 rev · css 는 이번에 연 동안만 쓰는 수라 빼고 층 · 머리글 · 폭만 소금으로 준다. 쪽 파일 · 서식 · 그림 · 층 파일(deps)은 Rust 가 내용으로 센다.
	// 지난 판 미리 보기(revHash)와 협업 브라우저(remote)는 쓰지 않는다
	const disk = useRef<{ key: string; salt: string; deps: string[]; disk: string } | null>(null);
	useEffect(() => {
		// 지난 판 미리 보기로 들어가고 나올 때도 다시 찾는다(slot). 전에는 디스크 열쇠가 남아 지난 판 그림이 지금 쪽 그림으로 담겼다 (2026.12.04)
		disk.current = null;
		if (!near || !key || fresh || !p.file) return;
		let off = false, stop = () => {};
		// 쪽 크기도 넣는다. 파일이 같아도 크기가 다른 덱이면 그림 비율이 다르다 (2026.12.04)
		const salt = `${digest(layer)}|${digest(hf)}|${bw}|${p.w}x${p.h}`;
		const deps = layerFiles.split("|").filter(Boolean);
		const found = remote || p.revHash ? Promise.resolve(null) : api.thumbCached(id, p.file, salt, deps).catch(() => null);
		void found.then((d) => {
			if (off) return;
			disk.current = d?.key ? { key, salt, deps, disk: d.key } : null;
			if (d?.png) return void putShot(slot, key, "data:image/png;base64," + d.png);
			stop = takeSlot((release) => { done.current = release; setBaking(true); }, () => railDistance(ref.current));
		});
		// 열쇠가 바뀌면 지난 굽기를 걷는다. 새 자리를 받으면 다시 띄운다
		return () => { off = true; stop(); setBaking(false); };
	}, [near, key, fresh, slot]);
	useEffect(() => () => done.current(), []);
	// mine — 그 굽기가 받았던 자리. 굽는 사이 열쇠가 바뀌어 새 굽기가 자리를 받았으면 지난 굽기는 새 굽기를 걷지 않는다.
	// 2026.12.03 : 전에는 지난 굽기가 끝나며 새 굽기의 창과 자리까지 걷어, 다음 편집까지 쪽 그림이 옛 모습으로 멈춰 있었다
	const finish = (mine: () => void) => {
		mine();
		if (done.current !== mine) return;
		setBaking(false);
		done.current = () => {};
	};
	const bake = (win: Window) => {
		const want = key!, mine = done.current;
		const keep = !p.revHash && disk.current?.key === want ? disk.current : null;
		void (async () => {
			try {
				// 층은 이 쪽 창이 따로 읽어 늦게 깔 수 있다 — 구울 그림에 들어가게 먼저 깔고 기다린다
				if (layer) await ask(win, { t: "layer", html: layer }, 8000).catch(() => {});
				await ask(win, { t: "settle" }, 3000).catch(() => {});
				// 기억해 둔 라이브 요소 그림을 실어 보낸다. 라이브 문서가 다시 뜨기를 기다리지 않는다 (thumbs.ts liveAsk)
				const live = liveAsk();
				const r: any = await ask(win, { t: "snapshot", scale: bw / p.w, live: live.known }, 20000);
				keepLive(r?.live, live.gen);
				if (r?.data) {
					await putShot(slot, want, r.data);
					// 굽기 전에 받은 열쇠로 담는다. 그 사이 쪽이 바뀌었으면 Rust 가 다시 센 열쇠가 달라 담지 않는다
					if (keep) void api.thumbStore(id, p.file, keep.salt, keep.deps, keep.disk, r.data).catch(() => {});
				}
			} catch { /* 굽지 못하면 지난 그림을 그대로 둔다 — 다음에 쪽이 바뀌면 다시 굽는다 */ }
			finally { finish(mine); }
		})();
	};
	if (!p.file) return <div ref={ref} style={{ position: "absolute", inset: 0 }}><LockedSlide width={width} height={(width * p.h) / p.w} /></div>;
	return (
		<div ref={ref} style={{ position: "absolute", inset: 0 }}>
			{shot ? <img className="thumb-img" src={shot.url} alt="" draggable={false} /> : <span className="thumb-wait" aria-hidden />}
			{/* 굽는 창 — 쪽 목록 자리가 아니라 창 왼쪽 위의 굽는 자리(bakeHost)에 보이지 않게 띄운다.
			    목록에서 화면 밖에 있는 쪽 자리에 두면 브라우저가 그 창의 그리기(rAF)를 멈춰 「다 그렸다」(settle) 답이 시한(3초)까지 오지 않았다 (2026.12.02 실측: 보이는 쪽 0.1초 · 화면 밖 쪽 3초) */}
			{baking && width > 0 && createPortal(
				<SlideFrame key={key} quiet file={p.file} rev={rev} revHash={p.revHash} w={p.w} h={p.h} width={width} onView={bake} />,
				bakeHost(),
			)}
		</div>
	);
});

// ── 무대 ──
function Stage() {
	const t = useT();
	const live = useDeck((s) => s.deck)!;
	const preview = useDeck((s) => s.preview);
	const past = usePreviewDeck();
	const deck = preview && past ? past : live;
	const current = useDeck((s) => s.current);
	const mode = useDeck((s) => s.mode);
	const applyDirect = useDeck((s) => s.applyDirect);
	const restore = useDeck((s) => s.restore);
	const setPreview = useDeck((s) => s.setPreview);
	const compare = useDeck((s) => !!s.vdiff && !s.preview);
	const flowOn = useDeck((s) => s.flow);
	const tool = useDeck((s) => s.tool);
	// 비교 렌즈는 한 쪽 무대에만 있다 — 비교 중에는 이어 보기를 잠시 접는다
	const flow = flowOn && !compare;
	const wheelNav = useWheelNav();
	// 휠로 쪽을 넘기는 동안은 쪽 목록 그림을 새로 굽지 않는다. 굽는 창이 뜨는 일이 넘기기와 겹쳐 끊기지 않게 (thumbs.ts quietBakes · 2026.12.04)
	const wheel = (dy: number, mode = 0) => { quietBakes(300); wheelNav(dy, mode); };
	const canvas = useRef<HTMLDivElement>(null);
	const box = useBox(canvas);
	const [active, setActive] = useState<string | null>(null);
	useDropEmpty(active);
	// 대화 칸 핀 띠에서 누른 핀 — 그 메모를 연다 (쪽은 띠가 이미 넘겼다)
	const pinAsk = usePinOpen((o) => o.id);
	useEffect(() => { if (!pinAsk) return; setActive(pinAsk); usePinOpen.setState({ id: null }); }, [pinAsk]);
	const win = useRef<Window | null>(null);
	// 무대 창이 새로 읽힌 횟수 — 창은 ref 라 바뀌어도 다시 그려지지 않는다. Claude 표시(ClaudeMarks)가 새 쪽에서 자리를 다시 재게
	const [winN, setWinN] = useState(0);
	// 무대 슬라이드 창 → 그 쪽 id. 쪽을 넘긴 직후 옛 창이 늦게 보낸 편집(방향키 이동 · 그림 넣기)도 제 쪽에 쓴다 — 지금 쪽에 쓰면 엉뚱한 쪽이 고쳐진다
	// 무대 창 → 그 쪽 id 와 그 창이 그린 다시 그릴 표식(rev) — 손 편집이 「본 그림 뒤에 남이 바꿨는지」를 소유자가 가리게 함께 보낸다 (store applyDirect base)
	const owner = useRef(new WeakMap<Window, { id: string; rev: number }>());
	const [selInfo, setSelInfo] = useState<SelInfo | null>(null);
	const themeVars = useThemeVars();
	const [fonts, setFonts] = useState<string[]>([]);
	useEffect(() => { loadFonts().then(setFonts, () => {}); }, []);
	// 우클릭 메뉴가 여는 순간의 고른 것 — 메뉴는 고르기(sel) 바로 뒤에 와서 상태가 아직 다시 그려지지 않았다
	const selNow = useRef<SelInfo | null>(null);
	selNow.current = selInfo;
	const selKey = useRef("");
	const [placing, setPlacing] = useState<string | null>(null);
	// 쪽에서 옮기기 · 크기 · 회전을 하는 동안: 미니 도구 모음을 걷는다 (rt.js moving · 2026.12.04)
	const [moving, setMoving] = useState(false);
	const notesOpen = useView((s) => s.notes);
	const animPane = useAnimPane((s) => s.open);
	const selPane = useSelPane((s) => s.open);
	const fmtPane = useFmtPane((s) => s.open);
	const findOpen = useFind((s) => s.open);
	const slide = deck.slides[Math.min(current, deck.slides.length - 1)];
	// 지금 쪽의 크기 (2026.12.04): 쪽마다 다른 크기를 둘 수 있다. 무대 배율 · 자리 · 핀 · 안내선이 모두 이 크기를 쓴다
	const size = slideSize(deck, slide);
	// 이 쪽이 다시 읽혀야 할 때만 무대가 다시 그려지게 숫자만 본다.
	// rev 맵 전체를 보면, 끌어 놓은 뒤 파일을 쓴 것만으로도 리본 · 무대가 통째로 다시 그려져 끝이 끊긴다 (2026.12.02)
	const shownRev = useDeck((s) => (slide ? s.frameRev[slide.id] ?? s.rev[slide.id] ?? 0 : 0));
	// 앞뒤 쪽 — 미리 읽어 두어 휠 · 방향키로 넘기면 바로 보인다 (SwapFrame warm). 같은 까닭으로 글 한 줄로 구독한다.
	// 넘겨 온 쪽으로는 한 쪽 더 — 휠을 잇달아 굴리면 바로 다음 쪽만으로는 읽기가 따라가지 못한다
	const at = Math.min(current, deck.slides.length - 1);
	const way = useRef({ at, d: 1 });
	if (at !== way.current.at) way.current = { at, d: at > way.current.at ? 1 : -1 };
	const nearKey = useDeck((s) => JSON.stringify([at - 1, at + 1, at + 2 * way.current.d].flatMap((i) => {
		const sl = deck.slides[i];
		// 크기가 다른 쪽은 미리 읽지 않는다: 미리 띄운 창은 지금 쪽 크기로 그려져, 넘겼을 때 다시 그려야 한다
		const o = sl && slideSize(deck, sl);
		return sl && o!.w === size.w && o!.h === size.h ? [{ file: sl.file, rev: s.frameRev[sl.id] ?? s.rev[sl.id] ?? 0, at: i }] : [];
	})));
	const warm = useMemo(() => JSON.parse(nearKey) as Warm[], [nearKey]);
	// 덱을 연 직후에는 보이는 쪽만 읽는다. 앞뒤 쪽을 같이 띄우면 첫 그림이 늦다.
	// 지금 쪽이 다 그려지면 바로 풀고, 그 신호가 없으면 800ms 가 상한이다 (2026.12.04)
	const deckId = useDeck((s) => s.id);
	const [warmOn, setWarmOn] = useState(false);
	const warmGen = useRef(0);
	useEffect(() => {
		const gen = ++warmGen.current;
		setWarmOn(false);
		const t = window.setTimeout(() => { if (warmGen.current === gen) setWarmOn(true); }, 800);
		return () => window.clearTimeout(t);
	}, [deckId]);
	const stageReady = () => { releaseBakes(); setWarmOn(true); };
	// 지금 쪽의 쪽 목록 그림: 새 쪽 창이 그려질 때까지 무대에 크게 보인다 (SwapFrame poster)
	// 쪽 목록 그림이 이 쪽의 지금 rev 로 구운 것일 때만 (열쇠 앞머리가 rev). Claude 가 화면 밖 쪽을 고친 뒤 넘어가면 옛 그림이 잠깐 보였다 (2026.12.04)
	const slideRev = useDeck((s) => (slide ? s.rev[slide.id] || 0 : 0));
	const poster = useThumbs((s) => {
		const shot = slide ? s.shots[`${deckId}|${slide.file}|${preview?.hash ?? ""}`] : undefined;
		return shot?.key.startsWith(`${slideRev}|`) ? shot.url : undefined;
	});
	// 눈금 · 안내선 붙기를 무대 슬라이드 창에 알린다 (Rulers.tsx)
	const sendSnap = useSnapSync(win);

	const pad = 36;
	// 아래 여백 — 도구 띠(무대 아래 가운데) 자리. 맞춤 화면에서 띠가 슬라이드를 가리지 않게 비워 둔다 (2026.12.01 StageTools)
	const foot = preview ? pad : TOOLS_FOOT;
	// 맞춤 배율 · 지금 배율. 확대해서 쪽이 무대보다 크면 무대를 굴려 본다 (scrolls)
	const fit = Math.max(0.05, Math.min((box.w - pad * 2) / size.w, (box.h - pad - foot) / size.h));
	const zoom = useView((s) => s.zoom);
	const scale = flow ? fit : zoom ?? fit;
	const fitRef = useRef(fit), scaleRef = useRef(scale);
	fitRef.current = fit;
	const W = size.w * scale, H = size.h * scale;
	const { left, top, sx: scrollX, sy: scrollY } = stageAt(scale, box.w, box.h, size.w, size.h, pad, foot, null);
	const scrolls = useRef(false);
	scrolls.current = !flow && (scrollX || scrollY);
	// 무대 내용의 넓이 — 굴려 보면 굴리는 넓이, 아니면 무대 칸
	const cw = scrollX ? W + pad * 2 : box.w, ch = scrollY ? H + pad + foot : box.h;
	// 작업 영역 — 슬라이드 창이 무대 칸(굴려 보면 굴리는 넓이)을 꼭 덮는다. 쪽 밖에 둔 개체가 보이고, 쪽 밖에서 시작한 범위 선택 · 끌기가 끊기지 않는다 (PowerPoint 와 같다)
	// 왼 · 위는 넉넉히 두고 웬만해선 바꾸지 않는다 (steadyBleed)
	const bleedRef = useRef(NO_BLEED);
	const bleed = bleedRef.current = steadyBleed(bleedRef.current, bleedOf(cw, ch, left, top, size.w, size.h, scale), scale);

	// ── 확대/축소 ── 움직이는 동안은 쪽(.sheet)을 transform 으로만 키우고, 다 끝나면 실제 배율로 그린다 (Show.tsx useLiveZoom)
	const sheet = useRef<HTMLDivElement>(null);
	const geo = useRef({ bw: 0, bh: 0, w: 0, h: 0, foot: 0 });
	geo.current = { bw: box.w, bh: box.h, w: size.w, h: size.h, foot };
	// 화면에 보이는 그대로의 배율 · 쪽 자리 · 무대 굴림 (transform 을 빼고). 새 배율로 그릴 때 브라우저가 굴림을 먼저 끝으로 잘라 버리므로
	// 그때 el.scrollLeft 를 읽으면 늦다 — 2026.12.02 : 단추로 줄여 굴림 끝이 당겨지면 정하는 순간 쪽이 60px 튀었다
	const shown = useRef({ k: scale, left, top, sl: 0, st: 0 });
	/** k 배에서 쪽 자리. 기준점이 없으면 지금 무대 가운데에 보이는 쪽 자리를 붙든다 */
	const placeAt = (k: number) => {
		const g = geo.current, v = shown.current;
		const a = zoomAnchor ?? { cx: g.bw / 2, cy: g.bh / 2, sx: (v.sl + g.bw / 2 - v.left) / v.k, sy: (v.st + g.bh / 2 - v.top) / v.k };
		return stageAt(k, g.bw, g.bh, g.w, g.h, pad, g.foot, a);
	};
	const unlive = () => {
		const s = sheet.current;
		if (s) { s.style.transform = ""; s.style.willChange = ""; }
		canvas.current?.classList.remove("zooming");
	};
	useEffect(() => useLiveZoom.subscribe(({ k }) => {
		const el = canvas.current, s = sheet.current, v = shown.current;
		if (!el || !s) return;
		// 다 끝났다 — 실제 배율이 그대로면 바로 걷고, 바뀌었으면 새 배율로 그린 프레임에 걷는다(아래 useLayoutEffect)
		if (k == null) return void (Math.abs((useView.getState().zoom ?? fitRef.current) - v.k) < 1e-9 && unlive());
		const p = placeAt(k);
		const dx = p.left - p.sl - (v.left - v.sl), dy = p.top - p.st - (v.top - v.st);
		s.style.willChange = "transform";
		s.style.transform = `translate(${dx}px, ${dy}px) scale(${k / v.k})`;
		el.classList.add("zooming");
	}), []);
	// 실제 배율이 바뀌었다 — 움직이던 transform 을 걷고, 기준점(Ctrl+휠의 커서 자리 · 없으면 무대 가운데)이 제자리에 남게 무대를 굴린다.
	// 2026.12.02 : 전에는 굴림 자리를 그대로 두어 키울 때마다 보던 곳이 오른쪽 아래로 밀려 나갔다
	useLayoutEffect(() => {
		const el = canvas.current;
		scaleRef.current = scale;
		unlive();
		if (!el) return;
		if (!flow && shown.current.k !== scale) {
			const p = placeAt(scale);
			el.scrollLeft = p.sl;
			el.scrollTop = p.st;
		}
		shown.current = { k: scale, left, top, sl: el.scrollLeft, st: el.scrollTop };
	}, [scale, left, top]);

	// 직접 편집 — 무대 iframe 이 보낸 것만 받는다
	// 잉크 도구가 바뀌면 모든 슬라이드 창에 알린다 — 편집 창만 받아 쓴다 (rt.js setInk)
	useEffect(() => useInk.subscribe(() => { for (const w of useDeck.getState().frames) w.postMessage({ __deck: 1, t: "ink", ink: inkState() }, "*"); }), []);
	// 선택 창 · 애니메이션 창이 닫혀 있으면 쪽 창이 목록을 걷지 않는다 (rt.js watch)
	useEffect(() => { win.current?.postMessage({ __deck: 1, t: "watch", pane: selPane, anim: animPane }, "*"); }, [selPane, animPane, winN]);
	useEffect(() => onFrame((m, src) => {
		const seen = owner.current.get(src as Window);
		if (!seen) return;
		const sid = seen.id;
		// 이 창이 이미 그려 둔 편집은 쓴 뒤 창을 다시 읽지 않는다 (store liveOut) — 자리 · 크기 · 서식(style), 그리고 rt.js 가 화면과 원본의
		// 요소 짜임이 같다고 표시한(live) 글 고치기 · 새 글상자. 이 창이 그 쪽의 마지막 그림일 때만: 다시 읽을 창이 이미 오는 중이면 그 창은 이 편집 앞의 글을 읽었다
		const edit = (path: number[] | null, op: Parameters<typeof applyDirect>[2]) => {
			const st = useDeck.getState(), drawn = st.frameRev[sid] ?? st.rev[sid] ?? 0;
			const live = src === win.current && seen.rev === drawn && liveMsg(m);
			return applyDirect(sid, path, op, undefined, seen.rev, live);
		};
		const now = src === win.current;
		// 슬라이드 창 위에서 굴린 휠 · 누른 넘김 키 (rt.js 가 넘겨준다) · 고른 것의 서식 · 넣는 중인 것
		// 휠: Ctrl 이면 확대/축소, 확대해서 쪽이 무대보다 크면 무대를 굴린다, 아니면 쪽 넘기기
		if (now && m.t === "wheel") {
			if (m.ctrl) {
				const c = canvas.current?.getBoundingClientRect(), r = canvas.current?.querySelector(".sheet")?.getBoundingClientRect();
				// 쪽이 지금 화면에 보이는 배율 — 움직이는 중이면 transform 으로 키운 배율이다
				const k = useLiveZoom.getState().k ?? scaleRef.current;
				const at = c && r && typeof m.x === "number" ? { sx: m.x, sy: m.y, cx: r.left - c.left + m.x * k, cy: r.top - c.top + m.y * k } : null;
				return zoomWheel(m.dy, m.mode || 0, fitRef.current, at);
			}
			if (scrolls.current && canvas.current) return void canvas.current.scrollBy({ left: m.dx || 0, top: m.dy });
			return wheel(m.dy, m.mode || 0);
		}
		if (now && m.t === "key") return void (m.key === "Escape" ? escKey() : m.key === "F5" ? showKey(!!m.shift) : m.key === "F9" ? void gridKey(!!m.alt, !!m.shift) : m.bar ? barKey(m.key) : navKey(m.key) || toolKey(m.key));
		// 2026.11.30 : 같은 서식이면 다시 넣지 않는다 — 글을 고치는 동안 글자 하나 · 커서 한 칸마다 같은 것이 와서 무대 · 서식 띠가 통째로 다시 그려졌다
		if (now && m.t === "sel") {
			selNow.current = m.info;
			const k = JSON.stringify(m.info);
			if (k === selKey.current) return;
			selKey.current = k;
			return setSelInfo(m.info);
		}
		// 같은 것 수는 쪽 전체를 잰 뒤에 온다 (rt.js sameCount). 서식 전체를 다시 넣지 않는다
		if (now && m.t === "selPatch" && selNow.current && typeof m.same === "number" && selNow.current.same !== m.same) {
			const info = { ...selNow.current, same: m.same };
			selNow.current = info;
			selKey.current = JSON.stringify(info);
			return setSelInfo(info);
		}
		if (now && m.t === "placing") return setPlacing(m.kind);
		if (now && m.t === "moving") return setMoving(!!m.on);
		if (now && m.t === "grab") { if (!m.on) setMoving(false); return relay(src as Window, !!m.on); }
		// 범위로 고른 뒤 키보드(Delete)가 이 창으로 오게 — 슬라이드 창이 포커스를 달라고 한다
		if (now && m.t === "focus") {
			for (const el of document.querySelectorAll("iframe")) if (el.contentWindow === src) { el.focus(); break; }
			return;
		}
		// 잉크 획 하나 — 다듬어서(ink.ts) 돌려준다. 「잉크를 도형으로」가 켜져 있으면 선 · 화살표 · 사각형 · 타원 · 삼각형으로 알아본다 (형광펜은 그대로)
		if (now && m.t === "inkStroke" && Array.isArray(m.pts) && m.pts.length) {
			const st = inkState(), pen = st.pen;
			const rec = useInk.getState().shapes && !st.hl ? recognize(m.pts) : null;
			const msg = rec?.kind === "triangle" ? { ink: triangleInk(rec.r, pen.width) } : rec ? { shape: rec } : { ink: smoothPath(m.pts, pen.width) };
			return void (src as Window).postMessage({ __deck: 1, t: "inkPut", id: m.id, pen, hl: st.hl, kind: st.kind, ...msg }, "*");
		}
		// 점 지우개 — 지우개가 닿은 획마다 남은 토막을 다듬어 돌려준다 (slideInk.ts splitStroke · 2026.12.02). 토막이 없으면 그 획은 지운다
		if (now && m.t === "inkErase" && Array.isArray(m.inks) && Array.isArray(m.er) && m.er.length) {
			const inks = m.inks.map((k: { n: number; pts: [number, number][]; w: number }) => {
				const runs = splitStroke(k.pts, m.er, (+m.r || 8) + (k.w || 2) / 2);
				return { n: k.n, parts: runs ? runs.map((run) => smoothPath(run, k.w || 2)) : null };
			});
			return void (src as Window).postMessage({ __deck: 1, t: "inkSplit", id: m.id, inks }, "*");
		}
		// 잉크를 수식으로 — 고른 잉크를 그린 그림이 오면 수식 읽기 상자를 연다 (InkMath.tsx)
		if (now && m.t === "inkImage" && typeof m.png === "string") return void useInkMath.getState().show(m.png);
		// 애니메이션 창 목록 — 지금 쪽 창이 편집 모드에서 바뀔 때마다 보낸다 (rt.js postAnimList)
		if (now && m.t === "anims") return void useAnimPane.setState({ list: Array.isArray(m.list) ? m.list : [] });
		if (now && m.t === "objs") return void useSelPane.setState({ list: Array.isArray(m.list) ? m.list : [] });
		// 슬라이드 창이 명령을 하지 않은 까닭 (묶기 · 풀기가 자리를 지키지 못할 때 · rt.js groupFlow). 정해 둔 글만 보인다
		if (now && m.t === "notice" && (m.key === "groupKeepFail" || m.key === "ungroupKeepFail" || m.key === "compGroupFail")) return void useDeck.getState().notify(t(m.key));
		// Ctrl+Alt+K — 고른 것을 컴포넌트로 (CompMenu.tsx · 2026.12.03). 공유 덱 창에서는 소유자만 만든다.
		// 창에 「comp」 명령을 돌려주면 여러 개는 묶은 뒤 compGo 가 온다. grouped 면 묶기와 만들기가 되돌리기 한 걸음이다
		if (now && m.t === "compKey") return void (!remote && tell(src as Window, { t: "cmd", cmd: "comp" }));
		if (now && m.t === "compGo") return void (!remote && compAct(src as Window, sid, "make", t, !!m.grouped));
		// 같은 것 모두 선택 — 키로 불렀는데 더 고를 것이 없을 때만 (rt.js selectSame). 고른 결과는 선택 테두리와 상태 표시줄 「n개 선택」이 보인다
		if (now && m.t === "sameFound") return void useDeck.getState().notify(t("sameNone"));
		// 도형 병합 — 슬라이드 창이 고른 도형의 꼭짓점을 보내면 여기서 계산해 결과 조각을 돌려준다 (merge.ts · rt.js mergeApply)
		if (now && m.t === "mergeGeo") {
			const from = src;
			void import("../lib/merge").then(({ mergeShapes, toPiece }) => {
				const out = Array.isArray(m.shapes) ? mergeShapes(m.op, m.shapes) : [];
				if (!out.length) return useDeck.getState().notify(t("mergeEmpty"));
				tell(from, { t: "cmd", cmd: "mergeApply", v: { paths: m.paths, pieces: out.map(toPiece) } });
			});
			return;
		}
		// 고치는 중 띠의 잘라내기 · 복사: 고른 글자를 클립보드에 쓴다. 단추를 누른 직후라 사용자 활성이 남아 있어 쓸 수 있다
		if (now && m.t === "clip") return void navigator.clipboard.writeText(String(m.text ?? "")).catch(() => useDeck.getState().notify(t("rbClipFail"), "err"));
		if (preview) return;
		if (m.t === "undo") return void useDeck.getState().undo();
		if (m.t === "redo") return void useDeck.getState().redo();
		if (m.t === "copy") {
			const c = { html: m.html, slide: sid, n: 0, sys: null as string | null };
			clip = c;
			// 이때 시스템 클립보드의 글을 적어 둔다 — 붙일 때 이것과 다르면 그 뒤에 밖에서 글을 복사한 것이다
			void api.clipText().then((x) => { c.sys = x; }, () => {});
		}
		else if (m.t === "pasteReq") { if (now) paste(sid); }
		// 수식을 두 번 눌렀다 — 수식 편집 상자 (Equation.tsx)
		else if (m.t === "eqEdit") { if (now) useEq.getState().show(String(m.src ?? ""), true); }
		// 여러 요소를 한 번에 고친 것 (여러 개 고르기 · 묶기) — 파일 한 번 쓰기 · 되돌리기 한 칸
		else if (m.t === "batch" && Array.isArray(m.ops)) {
			const ops = m.ops.map((o: FrameEdit) => opOf(o)).filter((x: ReturnType<typeof opOf>): x is NonNullable<typeof x> => !!x);
			if (ops.length === m.ops.length) edit([], { t: "batch", ops });
		} else {
			const one = opOf(m as FrameEdit);
			if (one) edit(one.path, one.op);
		}
	}), [preview]);
	// 되돌리기 · 다시 하기를 지금 무대 창에 바로 그려 넣는다 (store step · morph.ts). 이 쪽의 마지막 그림인 창일 때만 —
	// 다시 읽을 창이 이미 오는 중이면 그 창은 되돌리기 앞의 글을 읽었을 수 있다
	useEffect(() => {
		if (preview) return;
		setStageMorph((file, ops) => {
			const w = win.current, seen = w && owner.current.get(w);
			const st = useDeck.getState(), sl = st.deck?.slides.find((x) => x.file === file);
			if (!w || !seen || !sl || seen.id !== sl.id || seen.rev !== (st.frameRev[sl.id] ?? st.rev[sl.id] ?? 0)) return null;
			return ask<{ ok?: boolean }>(w, { t: "morph", ops }, 1500).then((r) => !!r.ok, () => false);
		});
		return () => setStageMorph(null);
	}, [preview]);
	// 쪽을 넘기거나 지난 판을 보면 옛 쪽의 고른 것을 내려놓는다 — 새 창이 다시 알린다
	useEffect(() => { selKey.current = ""; setSelInfo(null); setPlacing(null); setMoving(false); }, [slide?.id, preview]);
	const cmd = (c: string, v?: unknown) => tell(win.current, { t: "cmd", cmd: c, v });
	// 그리기 대기 중 Esc — 「삽입」 단추를 누른 뒤라 포커스가 앱에 있으면 슬라이드 창이 Esc 를 못 받는다
	useEffect(() => {
		if (!placing) return;
		const k = (e: KeyboardEvent) => { if (e.key === "Escape") { cmd("place", null); e.stopImmediatePropagation(); } };
		addEventListener("keydown", k, true);
		return () => removeEventListener("keydown", k, true);
	}, [placing]);
	// 범위로 여러 개를 고르면 포커스가 슬라이드 창 밖에 남는다. Delete · 글자 크기 · 자간도 그때 먹는다 (2026.12.02)
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			if (e.isComposing || e.altKey || e.metaKey) return;
			const tgt = e.target as HTMLElement | null;
			if (tgt?.closest?.("input, textarea, select, [contenteditable], .rail, .outline, dialog, [role='dialog']")) return;
			if (preview || compare || flow || mode !== "edit" || !selNow.current) return;
			const fmt = e.ctrlKey ? fmtHotkey(e) : null;
			if (fmt) { cmd(fmt.cmd, fmt.dir); e.preventDefault(); return; }
			if (e.ctrlKey || (e.key !== "Delete" && e.key !== "Backspace")) return;
			cmd("remove");
			e.preventDefault();
		};
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	}, [preview, compare, flow, mode]);
	/** 붙여 넣기 — 복사해 둔 요소를 지금 쪽에 붙인다. 같은 쪽이면 붙일 때마다 20px 씩 비껴 놓는다 — 원본 위에 겹치면 붙었는지 안 보인다.
	 *  복사해 둔 요소가 없거나, 그 뒤에 다른 곳에서 글을 복사했으면 그 글을 새 글상자로 붙인다 (PowerPoint 와 같다).
	 *  2026.12.02 : 전에는 앱 안에서 복사한 요소만 붙였다 — 메모장 · 웹에서 복사한 글을 Ctrl+V 해도 아무 일이 없거나 예전에 복사한 도형이 붙었다 */
	const paste = (sid: string) => {
		const c = clip;
		void api.clipText().catch(() => "").then((sys) => {
			const text = sys.replace(/\r\n?/g, "\n").replace(/\s+$/, "");
			if (c && (!text || c.sys == null || sys === c.sys)) return tell(win.current, { t: "cmd", cmd: "paste", v: c.html, dx: c.slide === sid ? 20 * ++c.n : 0 });
			if (!text || !deck) return;
			const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
			const { w, h } = size;
			const html = `<div style="position:absolute;left:${Math.round(w * 0.1)}px;top:${Math.round(h * 0.35)}px;width:${Math.round(w * 0.8)}px">${text.split("\n").map(esc).join("<br>")}</div>`;
			tell(win.current, { t: "cmd", cmd: "paste", v: html, dx: 0 });
		});
	};

	/** 슬라이드 (x, y) 에 핀을 꽂고 의견 칸을 연다. 표시면 그 모양도 함께. 그 자리(표시면 가운데) 요소는 슬라이드 창에 물어 붙인다 */
	const pinAt = async (x: number, y: number, shape?: Shape) => {
		if (!slide) return;
		setActive(await placePin(slide.id, win.current, x, y, shape, !shape && useDeck.getState().tool === "memo"));
	};
	const onMark = (s: Shape) => markToPin(s, pinAt);
	// 요소를 요청에 넣기 — 그 요소를 가리키는 핀(의견은 비움)을 꽂고, 대화칸의 그 핀 칸에 커서를 둔다.
	// 보내면 핀처럼 쪽 · 태그 · 글 · 경로가 Claude 에게 간다 (prompt.ts pinLine). 2026.11.26 : 「요소를 지목해 Claude 에게 넣는 길」을 찾지 못했다는 요청
	const askAbout = (x: number, y: number, target: Pin["target"]) => {
		if (!slide) return;
		const id = useDeck.getState().addPin({ slide: slide.id, x, y, text: "", target });
		openTalk(false);
		requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`.tray input[data-pin="${id}"]`)?.focus());
	};
	const askSelected = async () => {
		if (!win.current) return;
		try {
			const h: any = await ask(win.current, { t: "selHit" }, 1500);
			if (!h.none) askAbout(h.x, h.y, { tag: h.tag, text: h.text, path: h.path });
		} catch {}
	};
	// 2026.12.01 : 긋는 도구일 때 Ctrl+Z 를 「이 쪽의 마지막 표시 지우기」로 따로 받던 것을 걷었다 — 이제 앱의 되돌리기(App.tsx)가 핀 · 표시도 차례대로 되돌리고 Ctrl+Y 로 다시 한다.
	//   도구 띠의 「마지막 표시 삭제」 단추는 남긴다 (지운 것도 되돌리기 한 걸음이다)
	const undoMark = () => {
		const st = useDeck.getState();
		const last = st.pins.filter((p) => p.slide === slide?.id).sort((a, b) => b.at - a.at)[0];
		if (last) { st.removePin(last.id); setActive(null); }
	};

	// 무대 우클릭 — 슬라이드 창 안에서 누른 것은 frames.ts 가 다시 쏴 준다(__deck 에 창이 잰 자리 · 요소)
	const stageMenu = (e: React.MouseEvent) => {
		if (!slide) return;
		if (preview) return openMenu(e, previewItems(t));
		const st = useDeck.getState();
		const hit = (e.nativeEvent as MouseEvent & { __deck?: { x: number; y: number; path: number[] | null; tag: string; text: string; textEdit?: boolean; pt?: PtHit | null; stack?: { path: number[]; name: ObjRow["name"]; depth: number; on: boolean }[] } }).__deck;
		// 점 편집 중 점 · 선분을 우클릭했다 — PowerPoint 처럼 점 편집 메뉴만 연다 (rt.js ptOp · 2026.12.02)
		if (hit?.pt && mode === "edit" && !flow && !compare) return openMenu(e, ptItems(hit.pt, t, (v) => cmd("ptOp", v)));
		// 쪽 밖(작업 영역)을 누른 우클릭이면 핀을 꽂을 자리가 없다
		const onSlide = (x: number, y: number) => x >= 0 && y >= 0 && x <= size.w && y <= size.h;
		let at = hit && onSlide(hit.x, hit.y) ? { x: hit.x, y: hit.y } : null;
		const sheet = !flow && canvas.current?.querySelector(".sheet");
		// 새 안내선을 둘 자리. 쪽 밖(작업 영역)을 눌렀으면 축마다 쪽 끝으로 당긴다 (「눈금 및 안내선 › 세로 · 가로 안내선 추가」)
		let gp: { x: number; y: number } | null = at;
		if (sheet) {
			const r = sheet.getBoundingClientRect();
			const x = (e.clientX - r.left) / scale, y = (e.clientY - r.top) / scale;
			if (!at && onSlide(x, y)) at = { x, y };
			gp ??= { x: Math.min(Math.max(x, 0), size.w), y: Math.min(Math.max(y, 0), size.h) };
		}
		const i = current;
		// 글자를 고친 채 누른 우클릭 — 개체 메뉴 대신 글자 서식 (크기 · 자간 · 굵게 · 단락)
		if (hit?.textEdit && mode === "edit" && !flow && !compare) {
			return openMenu(e, textMenuItems(t, selNow.current, cmd, themeVars, fonts, () => useFind.getState().show("link")));
		}
		// 그 자리에 겹친 개체들 — 감싼 카드 · 묶음과 뒤에 깔린 판까지 바깥부터 안쪽 차례로. 깊이 든 요소를 두 번 누르기 · Esc 없이 바로 고른다
		// (Figma 「레이어 선택」 · 2026.12.03). 줄에 머무르면 쪽에서 그 개체에 테가 뜬다
		const stack = mode === "edit" && !flow && !compare ? hit?.stack ?? [] : [];
		const pickItems: MenuItem[] = stack.length > 1 ? [{
			label: t("selectAt"),
			sub: stack.map((o) => ({ label: "\u2003".repeat(Math.min(o.depth, 6)) + objLabel(o.name, t), checked: o.on, run: () => tell(win.current, { t: "panePick", path: o.path }), hover: (on: boolean) => hoverObj(win.current, on ? o.path : null) })),
		}] : [];
		// 2026.12.03 : 개체를 누른 메뉴가 22줄이라 어지러웠다 — 누른 것에 대한 일만 남긴다.
		//   도구(선택 · 핀 · 펜 · 화살표) · 이어 보기 · 비교는 도구 띠 · 단축키에 있어 뺐다.
		//   슬라이드 일(새 슬라이드 · 복제)은 빈 자리를 누른 메뉴에만 둔다 — 개체 메뉴 끝의 「슬라이드 삭제」는 개체 삭제와 헷갈렸다
		const editing = mode === "edit" && !flow && !compare;
		const el = !flow && !compare && hit?.path?.length ? { ...hit, path: hit.path } : null;
		const sel = selNow.current;
		//   차례 (2026.12.03 다시) : Claude 에게 맡기기 · 핀이 이 앱의 첫 일이라 맨 위 → 개체 선택 → 잘라내기 · 복사 · 붙여넣기 · 복제
		//   → 도형 채우기 · 윤곽선 · 두께 · 대시(하위 메뉴 · 2026.12.04) → 그룹 · 순서 ▸ · 자동 레이아웃 → 링크 · 대체 텍스트 → 삭제.
		//   「정렬」은 「맞춤」과 헷갈려 앞뒤 순서만 「순서 ▸」로 묶는다 (Google 슬라이드와 같다)
		const order: MenuItem[] = sel?.abs ? (["front", "forward", "backward", "back"] as const).map((v) => ({ label: t(({ front: "rbFront", forward: "rbForward", backward: "rbBackward", back: "rbBack" } as const)[v]), run: () => cmd("arrange", v) })) : [];
		const pasteItem: MenuItem = { label: t("rbPaste"), kbd: "Ctrl+V", run: () => paste(slide.id) };
		// 도형 서식은 하위 메뉴로: 색 칸을 맨 위에 늘어놓으면 메뉴가 다시 화면을 채운다 (2026.12.04)
		const shape: MenuItem[] = editing && el ? shapeMenuItems(t, sel, cmd, themeVars) : [];
		const objEdit: MenuItem[] = editing && el ? [
			{ label: t("rbCut"), kbd: "Ctrl+X", run: () => cmd("cut") },
			{ label: t("rbCopy"), kbd: "Ctrl+C", run: () => cmd("copy") },
			pasteItem,
			{ label: t("rbDup"), kbd: "Ctrl+D", run: () => cmd("dup") },
			"-",
			...shape,
			// 도형 서식 창: PowerPoint 우클릭 「도형 서식」 · 「그림 서식」 (2026.12.04)
			...(shape.length || sel?.image ? [{ label: t(sel?.image ? "fpPicMenu" : "fpMenu"), run: () => useFmtPane.getState().setOpen(true) }] : []),
			...(shape.length || sel?.image ? ["-" as const] : []),
			// 같은 부품을 모두 고르고 · 쓰인 색을 한꺼번에 바꾼다 (Figma 「Select matching layers」 · 「Selection colors」 · 2026.12.03)
			{ label: t("selectSame"), kbd: "Ctrl+Alt+A", run: () => cmd("selectSame") },
			{ label: `${t("paintTitle")}…`, run: () => useFind.getState().show("paints") },
			"-",
			...(sel?.groupable ? [{ label: t("rbGroup"), kbd: "Ctrl+G", run: () => cmd("group") }] : []),
			...(sel?.grouped ? [{ label: t(sel.frame ? "rbFrameUnwrap" : "rbUngroup"), kbd: "Ctrl+Shift+G", run: () => cmd("ungroup") }] : []),
			...(order.length ? [{ label: t("rbOrder"), sub: order }] : []),
			// 자동 레이아웃 — 고른 것을 틀로 묶기 · 고른 틀의 방향 · 맞춤 · 간격 (Ribbon.tsx layoutItems · 2026.12.03 #186)
			...layoutItems(t, sel, cmd),
			// 컴포넌트 — 만들기 · 인스턴스면 반영 · 되돌리기 · 분리 (CompMenu.tsx · 2026.12.03)
			// 만들기는 창에 맡긴다: 여러 개를 골랐으면 먼저 묶어야 한다 (rt.js compSel)
			...(remote ? [] : compItems(t, sel, (what) => void (what === "make" ? cmd("comp") : compAct(win.current, slide.id, what, t)))),
			// 투표 상자 — 모인 표를 비운다 (polls.ts · 2026.12.03). 수가 없으면 두지 않는다
			// 결과 숨기기 — 발표자가 공개할 때까지 막대 · 수를 감춘다 (2026.12.03)
			...(!remote && sel?.poll ? [{ label: t("pollHide"), checked: !!sel.pollHide, run: () => cmd("pollHide", !sel.pollHide) }] : []),
			...(!remote && sel?.poll && st.polls[sel.poll]?.some((n) => n > 0) ? [{ label: t("pollReset"), run: () => st.pollReset(sel.poll!) }] : []),
			"-",
			// 링크 · 대체 텍스트 (2026.12.01) — PowerPoint 우클릭의 「링크」 · 「대체 텍스트 보기」 자리
			...(sel ? [{ label: t("linkInsert"), kbd: "Ctrl+K", run: () => useFind.getState().show("link") }, { label: t("altTitle"), run: () => useFind.getState().show("alt") }] : []),
		] : editing ? [
			pasteItem, { label: t("rbSelectAll"), kbd: "Ctrl+A", run: () => cmd("selectAll") },
			// 빈 곳 우클릭 「눈금 및 안내선」: 누른 자리에 세로 · 가로 안내선을 더한다 (PowerPoint 와 같다 · 2026.12.04)
			"-", { label: t("rbGridSet"), sub: guideItems(t, gp) },
		] : [];
		openMenu(e, [
			el ? { label: `${t("askEl")} · ${tagWord(el.tag)}`, run: () => askAbout(el.x, el.y, { tag: el.tag, text: el.text, path: el.path }) } : { label: t("mention"), run: () => st.mentionSlide(i + 1) },
			...(at && !flow && !compare ? [{ label: t("pinHere"), run: () => pinAt(at.x, at.y) }] : []),
			"-",
			...pickItems,
			"-",
			...objEdit,
			"-",
			...(editing && el ? [
				// 여러 개를 골랐으면 고른 것 모두를 지운다 (Delete 와 같다). 하나를 골랐어도 Delete 와 같은 범위로 — 상자 안 글을 눌렀으면 상자째
				// (2026.12.02 · 전에는 누른 자리의 요소만 지워 상자 안 글만 빠지고 빈 상자가 남았다). 고른 것이 없을 때만 누른 요소를 지운다
				(sel?.count ?? 0) > 1
					? { label: t("rbDelete"), kbd: "Delete", danger: true, run: () => cmd("remove") }
					: { label: `${t("removeEl")} · ${tagWord(el.tag)}`, kbd: "Delete", danger: true, run: () => sel ? cmd("remove") : applyDirect(slide.id, el.path, { t: "remove" }, undefined, win.current ? owner.current.get(win.current)?.rev : undefined) },
				// 빈 자리는 쪽 일 — 새 슬라이드 · 복제만. 「슬라이드 삭제」는 잘못 누르기 쉬운 자리라 쪽 목록 메뉴 · Delete 키에만 둔다 (2026.12.03)
			] : el ? [] : [
				{ label: t("insertBelow"), run: () => st.addSlide(i + 1) },
				{ label: t("duplicate"), run: () => st.duplicateSlide(i) },
			]),
		]);
	};

	const markSlide = deck.slides[Math.min(current, deck.slides.length - 1)]?.id;
	// 이 쪽에 핀이 있는지만 — 의견 글이 바뀌어도 무대 슬라이드 창은 다시 그리지 않는다
	const canUndoMark = useDeck((s) => s.pins.some((p) => p.slide === markSlide));
	if (!slide) return <section className="stage" />;

	return (
		<section className="stage" data-mode={preview ? "view" : mode} aria-label={t("slides")}>
			<Ribbon win={win} info={selInfo} placing={placing} off={!!preview || flow || !!compare} />
			<div className="stage-main">
			<div className="stage-banner">
				<StageFaces slideId={slide.id} />
				<EditingNote slideId={slide.id} />
				{!preview && !compare && <ClaudeStatus file={slide.file} />}
				{!preview && !compare && !flow && <CheckBar slideId={slide.id} />}
				{compare && <VersionBar slideId={slide.id} />}
				{preview && (
					<div className="past" role="status">
						<span className="node">{preview.n ? `#${preview.n}` : preview.short}</span>
						<span style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis" }}>{preview.subject}</span>
						<span className="dim mono">{preview.date}</span>
						<button className="primary" onClick={() => restore(preview)}>{t("restore")}</button>
						<button onClick={() => useDeck.getState().startCompare(preview)}>{t("compareWith")}</button>
						<button onClick={() => useDeck.getState().mentionVersion(preview.n)} title={t("mentionVersionHint")}>{t("mentionVersion")}</button>
						<button onClick={() => setPreview(null)}>{t("backToNow")}</button>
					</div>
				)}
			</div>
			<div className="stage-row">
			<div className="canvas" ref={canvas} style={scrolls.current ? { overflow: "auto" } : undefined} onContextMenu={stageMenu}
				onScroll={(e) => { shown.current.sl = e.currentTarget.scrollLeft; shown.current.st = e.currentTarget.scrollTop; }}
				onWheel={flow ? undefined : (e) => {
					if (!e.ctrlKey) return void (!scrolls.current && wheel(e.deltaY, e.deltaMode));
					const c = e.currentTarget.getBoundingClientRect(), r = sheet.current?.getBoundingClientRect(), k = useLiveZoom.getState().k ?? scale;
					zoomWheel(e.deltaY, e.deltaMode, fit, r ? { sx: (e.clientX - r.left) / k, sy: (e.clientY - r.top) / k, cx: e.clientX - c.left, cy: e.clientY - c.top } : null);
				}}>
				{/* 굴려 볼 때 오른쪽 · 아래 여백까지 닿게 하는 자리 */}
				{scrolls.current && <div aria-hidden style={{ position: "absolute", left: 0, top: 0, width: W + pad * 2, height: H + pad + foot, pointerEvents: "none" }} />}
				{flow ? <Flow deck={deck} revHash={preview?.hash} /> : box.w > 0 && (
					<div className="sheet" ref={sheet} style={{ left, top, width: size.w * scale, height: size.h * scale }}>
						<div style={{ width: size.w * scale, height: size.h * scale, position: "relative" }}>
							{/* 작업 영역을 무대 내용 넓이로 잘라 낸다 — 창은 BLEED_STEP 으로 올려 잡아 그보다 크다 (bleedOf) */}
							<div className="bleed-clip" style={{ position: "absolute", left: -left, top: -top, width: cw, height: ch, overflow: "hidden" }}>
							<div style={{ position: "absolute", left, top }}>
								<SwapFrame file={slide.file} rev={shownRev} at={at} warm={warmOn ? warm : []} w={size.w} h={size.h} width={size.w * scale} revHash={preview?.hash} bleed={bleed}
									onReady={stageReady} poster={poster}
									onWin={(w, file, r) => { win.current = w; setWinN((n) => n + 1); sendSnap(w); const id = useDeck.getState().deck?.slides.find((s) => s.file === file)?.id; if (id) owner.current.set(w, { id, rev: r }); }} />
							</div>
							</div>
						</div>
						{!preview && !compare && <PageGuides w={size.w} h={size.h} scale={scale} />}
						{!preview && !compare && <CheckMarks slideId={slide.id} scale={scale} />}
						{!preview && !compare && <ClaudeMarks file={slide.file} scale={scale} win={win} winN={winN} />}
						{compare && <VersionLens slideId={slide.id} w={size.w} h={size.h} scale={scale} />}
						{!preview && !compare && (
							<SlideMarks slideId={slide.id} w={size.w} h={size.h} scale={scale} drawing={mode === "pin" && tool !== "sketch"} active={active} setActive={setActive} onMark={onMark} onPin={pinAt} />
						)}
						{!preview && !compare && tool === "sketch" && <SketchBoard slideId={slide.id} w={size.w} h={size.h} scale={scale} room={box.h - top - size.h * scale} />}
						{selInfo && !preview && !compare && tool === "select" && !placing && !moving && <FormatBar win={win} info={selInfo} onAsk={askSelected} at={{ left, top, scale, w: box.w, h: box.h }} />}
					</div>
				)}
				{/* 눈금자 · 눈금선 · 안내선 — 한 장씩 보기에서만 (이어 보기에는 고칠 쪽 하나가 없다) */}
				{!flow && box.w > 0 && <StageGuides w={size.w} h={size.h} scale={scale} left={left} top={top} readOnly={!!preview || !!compare} />}
			</div>
			{/* 애니메이션 창 — PowerPoint 처럼 무대 오른쪽에 붙어 슬라이드 자리를 줄인다 (2026.12.01) */}
			{animPane && !preview && !flow && !compare && <AnimPane win={win} />}
			{/* 선택 창 — 애니메이션 창과 같은 자리. 둘 다 열면 나란히 선다 (2026.12.01) */}
			{selPane && !preview && !flow && !compare && <SelPane win={win} />}
			{/* 도형 서식 창: 같은 자리 (2026.12.04 · 우클릭 「도형 서식…」 · 도형 서식 › 서식 창) */}
			{fmtPane && !preview && !flow && !compare && <FmtPane win={win} info={mode === "edit" ? selInfo : null} />}
			</div>
			{/* 스케치 중에는 도구 띠를 걷는다 — 스케치 판이 제 도구 줄을 갖고, 두 줄이 같이 서면 어느 펜인지 헷갈린다 */}
			{/* 도구 띠 — 무대 아래 가운데. 한 쪽 보기 · 이어 보기 모두 같은 자리다 (굴려도 남는다) */}
			{/* 쪽이 무대보다 커서(확대 · 이어 보기) 띠 자리까지 쪽이 들어오면 띠를 물린다 (recede) */}
			{!preview && box.w > 0 && tool !== "sketch" && <StageTools x={box.w / 2} y={box.h - 12} onUndo={undoMark} canUndo={canUndoMark} recede={flow || scrollY} />}
			{!preview && !flow && <FindBar win={win} info={selInfo} />}
			{!preview && !flow && findOpen === "paints" && <PaintBox win={win} />}
			{/* 템플릿 업데이트 검토 — 알림의 「검토」로 연다 (store checkTemplate · 2026.12.03) */}
			{!preview && <TplReview />}
			<HeaderFooterDialog />
			<SlideMaster />
			{notesOpen && !flow && <NotesPane slideId={slide.id} />}
			<StageStatus fit={fit} scale={scale} hint={preview || compare ? "" : stageHint(t, { tool, flow, sel: selInfo, placing })}
				lead={mode === "edit" && tool === "select" && !preview && !compare && !flow && selInfo?.trail?.length ? <SelTrail win={win} trail={selInfo.trail} /> : null} />
			</div>
		</section>
	);
}

/** 복사한 요소 (Ctrl+C · 우클릭 복사) — 앱을 켠 동안만. 다른 쪽에도 붙인다. n 은 같은 쪽에 붙인 횟수 */
let clip: { html: string; slide: string; n: number; sys: string | null } | null = null;

/** 슬라이드 창이 이미 그려 둔 편집인가 — style 만 바꾼 것, 또는 rt.js 가 짜임이 같다고 표시한 글 고치기(edit) · 새 상자(append) */
function liveMsg(x: any): boolean {
	if (x?.t === "patch") return true;
	if (x?.t === "edit" || x?.t === "append") return x.live === true;
	return x?.t === "batch" && Array.isArray(x.ops) && x.ops.length > 0 && x.ops.every(liveMsg);
}

// ── 표시 ──
/** 그 쪽 (x, y) 에 핀을 꽂고 id 를 돌려준다. 표시면 그 모양도 함께. 가리킨 자리의 요소는 슬라이드 창에 물어 붙인다.
 *  2026.12.01 : 전에는 표시를 감싼 네모 가운데를 물어 화살표가 지나가는 빈자리 · 엉뚱한 요소가 잡혔다.
 *  화살표 — 머리의 요소가 target, 꼬리의 요소는 shape.from (「이것을 저기로」를 Claude 가 가린다).
 *  펜 — 가운데. 비었으면 선 바로 위(밑줄은 글자 아래를 지나간다) */
async function placePin(slideId: string, win: Window | null, x: number, y: number, shape?: Shape, memo = false) {
	let target: Pin["target"];
	try {
		if (win) {
			const hitAt = async (p: { x: number; y: number }) => { const h: any = await ask(win, { t: "hit", x: p.x, y: p.y }, 1500); return h.path?.length ? h : null; };
			if (shape?.kind === "arrow") {
				const [head, tail] = await Promise.all([hitAt(aimAt(shape)), hitAt({ x: shape.pts[0], y: shape.pts[1] })]);
				if (head) target = { tag: head.tag, text: head.text, path: head.path };
				if (tail && tail.path.join() !== head?.path.join()) shape = { ...shape, from: { tag: tail.tag, text: tail.text } };
			} else {
				const hit = (await hitAt(shape ? aimAt(shape) : { x, y })) || (shape ? await hitAt(aimAbove(shape)) : null);
				if (hit) target = { tag: hit.tag, text: hit.text, path: hit.path };
			}
		}
	} catch {}
	return useDeck.getState().addPin({ slide: slideId, x, y, text: "", target, shape, ...(memo ? { memo: true } : {}) });
}

/** 긋기를 마쳤다 — 거의 안 움직였으면 누른 것으로 보고 핀, 아니면 표시. 표시의 x · y 는 가리킨 자리다 (번호 표식은 모양에서 따로 잰다 — badgeAt) */
function markToPin(s: Shape, pinAt: (x: number, y: number, shape?: Shape) => void) {
	if (tiny(s)) return pinAt(s.pts[0], s.pts[1]);
	const a = aimAt(s);
	pinAt(a.x, a.y, s);
}

/** 한 쪽 위의 표시 · 핀 층. 한 쪽 보기와 이어 보기가 같이 쓴다 — 핀 번호는 덱 전체에서 꽂은 차례다.
 *  표시의 번호 표식은 선 밖(badgeAt)에 두고 쪽 안에 가둔다 — 쪽 가장자리에 그은 표시의 번호가 잘리지 않게 */
function SlideMarks({ slideId, w, h, scale, drawing, active, setActive, onMark, onPin }: { slideId: string; w: number; h: number; scale: number; drawing: boolean; active: string | null; setActive: (id: string | null) => void; onMark: (s: Shape) => void; onPin: (x: number, y: number) => void }) {
	const pins = useDeck((s) => s.pins);
	// 해결된 의견은 감춘다 (의견 목록의 「해결됨」에서 다시 연다)
	const mine = pins.filter((p) => p.slide === slideId && !p.done);
	// 또렷한 핀 — 연 것 · 마우스를 올린 것(핀 · 선) · 요청칸 핀 띠에서 가리킨 것. 나머지 핀과 선은 흐리게 둔다 (2026.12.01 :
	//   핀 · 선이 모두 같은 세기로 서서 지금 보는 의견이 어느 것인지 읽히지 않았고, 슬라이드 내용도 가렸다)
	const [hover, setHover] = useState<string | null>(null);
	const hot = usePinHot((h) => h.id);
	const lit = (id: string) => id === active || id === hover || id === hot;
	const edge = 13 / scale;
	const spot = (p: Pin) => {
		if (!p.shape) return { x: p.x, y: p.y };
		const b = badgeAt(p.shape, 15 / scale);
		return { x: Math.max(edge, Math.min(w - edge, b.x)), y: Math.max(edge, Math.min(h - edge, b.y)) };
	};
	return (
		<div className="overlay">
			<MarkLayer marks={mine} w={w} h={h} scale={scale} drawing={drawing} lit={lit} onHover={setHover} onOpen={(id) => setActive(id)} onMark={onMark} onPin={onPin} />
			{mine.map((p) => {
				const at = spot(p);
				return <PinMark key={p.id} pin={p} at={at} n={pins.filter((x) => !!x.memo === !!p.memo).indexOf(p) + 1} scale={scale} flip={at.x * scale > w * scale - 300} up={at.y * scale > h * scale - 190} open={active === p.id} lit={lit(p.id)} onHover={setHover} onOpen={() => setActive(active === p.id ? null : p.id)} onClose={() => setActive(null)} />;
			})}
		</div>
	);
}

/** 그어 놓은 표시와 지금 긋는 표시. drawing 이면 누르기 · 끌기를 받는다 — 핀 도구는 누른 자리에 바로 핀, 펜은 지난 길을, 화살표는 시작점에서 지금 자리까지.
 *  그리는 동안의 점은 이 층 안 상태로만 들고 있다 — 무대 전체를 다시 그리면 슬라이드 iframe 까지 흔들린다.
 *  선마다 흰 테두리(halo)를 밑에 깐다 — 붉은 도형 · 사진 위에 그은 붉은 선이 묻혔다 */
function MarkLayer({ marks, w, h, scale, drawing, lit, onHover, onOpen, onMark, onPin }: { marks: Pin[]; w: number; h: number; scale: number; drawing: boolean; lit: (id: string) => boolean; onHover: (id: string | null) => void; onOpen: (id: string) => void; onMark: (s: Shape) => void; onPin: (x: number, y: number) => void }) {
	const tool = useDeck((s) => s.tool);
	const [draft, setDraft] = useState<Shape | null>(null);
	const live = draft && !tiny(draft) ? shapePath(draft) : "";
	const at = (e: React.PointerEvent) => {
		const r = (e.currentTarget as Element).getBoundingClientRect();
		return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
	};
	return (
		<svg className={"marks" + (drawing ? " drawing" : "")} data-tool={tool} width={w * scale} height={h * scale} viewBox={`0 0 ${w} ${h}`}
			onPointerDown={drawing ? (e) => {
				if (e.button !== 0) return;
				const [x, y] = at(e);
				if (tool === "pin" || tool === "memo") return onPin(x, y);
				e.currentTarget.setPointerCapture(e.pointerId);
				setDraft({ kind: tool === "arrow" ? "arrow" : "pen", pts: tool === "arrow" ? [x, y, x, y] : [x, y] });
			} : undefined}
			onPointerMove={draft ? (e) => {
				const [x, y] = at(e);
				const p = draft.pts;
				// 펜은 2px 넘게 움직였을 때만 점을 더한다 — 점이 너무 많으면 곡선이 떨린다
				if (draft.kind === "pen") { if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) > 2 / scale) setDraft({ ...draft, pts: [...p, x, y] }); }
				else setDraft({ ...draft, pts: [p[0], p[1], x, y] });
			} : undefined}
			onPointerUp={draft ? () => { onMark(draft); setDraft(null); } : undefined}
			onPointerCancel={() => setDraft(null)}>
			{marks.filter((p) => p.shape).map((p) => {
				const d = shapePath(p.shape!);
				return (
					<g key={p.id} className={lit(p.id) ? "lit" : ""}>
						<path className="halo" d={d} />
						<path d={d} stroke={MARK} />
						{/* 선 위에 올리면 또렷해지고, 누르면 그 의견을 연다 — 흐린 선도 어느 의견인지 바로 찾는다 */}
						<path className="hit" d={d} onMouseEnter={() => onHover(p.id)} onMouseLeave={() => onHover(null)} onClick={(e) => { e.stopPropagation(); onOpen(p.id); }} />
					</g>
				);
			})}
			{live && <g className="live"><path className="halo" d={live} /><path d={live} stroke={MARK} /></g>}
		</svg>
	);
}

/** 상태 표시줄의 조작 안내 — 지금 할 수 있는 키만 한 줄. 도구 · 고른 것 · 글자 편집 중인지에 따라 바뀐다.
 *  2026.11.30 : 도구 띠 오른쪽 끝에서 옮겨 왔다. 거기서는 도구를 바꿀 때마다 글이 3초 떴다가 접히고, 띠에 손을 올리면 다시 펴져
 *  띠 폭이 계속 늘었다 줄었다 했다. 상태 표시줄은 자리가 정해져 있어 글이 바뀌어도 다른 단추가 움직이지 않는다 */
function stageHint(t: ReturnType<typeof useT>, { tool, flow, sel, placing }: { tool: Tool | "select" | "sketch"; flow: boolean; sel: SelInfo | null; placing: string | null }) {
	if (tool === "sketch") return t("sketchHint");
	if (tool === "pin") return t("toolPinHint");
	if (tool === "memo") return t("toolMemoHint");
	if (tool !== "select") return t("toolHint");
	if (flow) return t("hintFlow");
	if (placing) return t("rbPlaceHint");
	if (!sel) return t("hintNone");
	if (sel.painter) return t("rbPaintHint");
	if (sel.editing) return t("hintText");
	if ((sel.count ?? 0) > 1) return t("hintMany").replace("{n}", String(sel.count));
	if (sel.tag === "table" && !sel.cell) return t("rbCellHint");
	if (sel.inside) return t("hintInside");
	if (sel.inner) return t("hintInner");
	return t("hintOne");
}

/** 도구 띠가 쓰는 무대 아래 여백(px) — 띠 높이 38 + 아래 12 + 슬라이드와 띠 사이 14 */
const TOOLS_FOOT = 64;

/** pinCountKey 한 줄 → 쪽 id 의 전체 수 · 안 끝난 수 */
function pinNums(key: string) {
	const m = new Map<string, { all: number; open: number }>();
	for (const line of key.split("\n")) {
		if (!line) continue;
		const a = line.indexOf("\t"), b = line.lastIndexOf("\t");
		m.set(line.slice(0, a), { all: Number(line.slice(a + 1, b)), open: Number(line.slice(b + 1)) });
	}
	return m;
}

/** 무대 도구 띠 — 무대 아래 가운데, 슬라이드 밖 여백에 선다. 도구(선택 · 핀 · 펜 · 화살표).
 *  2026.12.01 : 상자 · 스케치를 걷고 핀을 더했다 (markup.ts Tool). 스케치는 요청칸 · 검토 탭에서 연다 — 의견 펜(빨강) 옆에 스케치(파랑 · 제 펜 줄)가 있어
 *  어느 쪽이 의견인지 헷갈렸다. 그리기 탭의 잉크 펜(쪽에 남는 것)과도 셋이 겹쳤다
 *  2026.11.30 : 「서식」 단추를 걷었다 — 서식은 무대 맨 위 리본과 요소 곁 미니 도구 모음이 맡는다. 「요청에 넣기」도 미니 도구 모음으로 옮겼다.
 *  같은 날 「삽입」 단추 · 그 아래 상자도 걷었다 — 리본의 「삽입」 탭이 맡는다
 *  2026.11.30 : 오른쪽 끝에 늘 떠 있던 「비교」를 걷었다 — 비교는 고친 직후에 쓰는 일이라 대화의 턴 끝줄 · 변경 기록 머리에 둔다 (단축키 C 는 그대로)
 *  슬라이드에서 손이 멀리 가지 않고, 옆 여백(36px)보다 넓은 위아래 여백을 쓴다
 *  2026.12.01 : 슬라이드 왼쪽 위에 떠 있던 것을 무대 아래 가운데로 옮겼다. 떠 있어서 그 자리의 제목 · 로고를 가렸고,
 *    끌어 옮기고 접어야만 덜 가려 떠 있는 장점이 없었다. 맞춤 배율이 띠 자리(TOOLS_FOOT)를 비워 두어 맞춤 화면에서는 슬라이드를 가리지 않는다.
 *    끌기 · 접기 · 자리 기억은 걷었다 (Figma · Miro 의 아래 도구 띠와 같은 자리)
 *  2026.12.02 : 확대해 쪽이 무대보다 커지거나 이어 보기면 띠 자리(TOOLS_FOOT)에도 쪽이 들어와 띠가 쪽 아래쪽을 가렸다 —
 *    그때는 띠를 물린다(recede): 지금 도구 단추 하나만 반투명하게 남고, 올리거나 Tab 으로 들어오면 모든 도구로 펴지며 또렷해진다.
 *    지금 도구는 물린 동안에도 읽히고, 단축키(V · P …)는 늘 된다 */
function StageTools({ x, y, onUndo, canUndo, recede }: { x: number; y: number; onUndo: () => void; canUndo: boolean; recede: boolean }) {
	const t = useT();
	const tool = useDeck((s) => s.tool);
	const setTool = useDeck((s) => s.setTool);
	const tools: { k: Tool | "select"; key: string; label: string; icon: React.ReactNode }[] = [
		{ k: "select", key: "V", label: t("toolSelect"), icon: <path d="M3.5 2.5l9 5-4 1.2-1.6 4.3z" /> },
		...MARK_TOOLS.map(([k, label, key, icon]) => ({ k, key, label: t(label), icon })),
	];
	return (
		<div className={"stagetools" + (recede ? " recede" : "")} role="toolbar" aria-label={t("tools")} style={{ left: x, top: y }}>
			{tools.map((b) => (
				<button key={b.k} aria-pressed={tool === b.k} onClick={() => setTool(b.k)} title={`${b.label} (${b.key})`} aria-label={b.label}>
					<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>{b.icon}</svg>
				</button>
			))}
			<MemoList />
			{tool !== "select" && (
				<>
					<i />
					<button onClick={onUndo} disabled={!canUndo} title={`${t("undoMark")} (Ctrl+Z)`} aria-label={t("undoMark")}>
						<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M5 3L2 6l3 3M2.5 6H10a3.5 3.5 0 010 7H6" /></svg>
					</button>
				</>
			)}
		</div>
	);
}

/** 도구 띠 「메모 n」 — 이 덱의 메모 목록 (2026.12.03). 누르면 그 쪽으로 가서 메모를 연다. 체크는 「완료」 — 메모가 사라진다.
 *  메모가 하나도 없으면 세우지 않는다 */
function MemoList() {
	const t = useT();
	const pins = useDeck((s) => s.pins);
	const deck = useDeck((s) => s.deck);
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		if (!open) return;
		const k = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
		addEventListener("mousedown", k);
		return () => removeEventListener("mousedown", k);
	}, [open]);
	const memos = pins.filter((p) => p.memo && !p.done);
	if (!deck || !memos.length) return null;
	const no = (id: string) => deck.slides.findIndex((s) => s.id === id) + 1;
	const list = memos.slice().sort((a, b) => no(a.slide) - no(b.slide) || a.at - b.at);
	const go = (p: Pin) => {
		useDeck.getState().setCurrent(no(p.slide) - 1);
		usePinOpen.setState({ id: p.id });
		setOpen(false);
	};
	return (
		<span className="memo-list" ref={ref}>
			<i />
			<button className="memo-n has" onClick={() => setOpen(!open)} aria-expanded={open} title={t("memoList")}>{t("memoN").replace("{n}", String(memos.length))}</button>
			{open && (
				<div className="pop memos" role="dialog" aria-label={t("memoList")}>
					{list.map((p) => (
						<div className="mm" key={p.id}>
							<button className="mm-go" onClick={() => go(p)}>
								<span className="mono">{t("slideNo").replace("{n}", String(no(p.slide)))}</span>
								<span className="mm-t">{p.text.trim() || "…"}</span>
							</button>
							<button className="mm-ck" onClick={() => useDeck.getState().removePin(p.id)} title={t("memoDone")} aria-label={t("memoDone")}>
								<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d="M3.5 8.5l3 3 6-7" /></svg>
							</button>
						</div>
					))}
				</div>
			)}
		</span>
	);
}

// ── 이어 보기 ──
// 위 여백은 오른쪽 위 「한 쪽 · 이어 보기」 단추에 첫 쪽이 가리지 않을 만큼
const FLOW_PAD = 56, FLOW_SIDE = 40, FLOW_GAP = 28;
/** 이어 보기의 쪽 너비 */
const flowWidth = (boxW: number, deck: Deck) => Math.max(160, Math.min(boxW - FLOW_SIDE * 2, deck.size.w));

/** 모든 쪽을 세로로 늘어놓는다. 스크롤해서 화면 가운데에 온 쪽이 지금 쪽이 되고, 쪽 목록 · 방향키로 지금 쪽을 바꾸면 그 쪽으로 스크롤한다.
 *  쪽은 화면 언저리에 올 때만 띄운다(ThumbFrame 과 같은 까닭 — 큰 덱에서 iframe 수십 개를 한꺼번에 띄우면 웹뷰가 멈춘다).
 *  누르면 그 쪽이 지금 쪽, 두 번 누르면 한 쪽 보기로 그 쪽을 크게 연다.
 *  펜 · 화살표 · 범위는 여기서도 쪽마다 긋는다(SlideMarks). 글자 고치기 · 끌어 옮기기는 한 쪽 보기에서 한다 */
function Flow({ deck, revHash }: { deck: Deck; revHash?: string }) {
	const t = useT();
	const current = useDeck((s) => s.current);
	const setCurrent = useDeck((s) => s.setCurrent);
	const setFlow = useDeck((s) => s.setFlow);
	const pinKey = useDeck((s) => pinCountKey(s.pins));
	const pinN = useMemo(() => pinNums(pinKey), [pinKey]);
	const mode = useDeck((s) => s.mode);
	const drawing = mode === "pin" && !revHash;
	const ref = useRef<HTMLDivElement>(null);
	const box = useBox(ref);
	const [active, setActive] = useState<string | null>(null);
	useDropEmpty(active);
	// 대화 칸 핀 띠에서 누른 핀 — 그 메모를 연다 (쪽은 띠가 이미 넘겼다)
	const pinAsk = usePinOpen((o) => o.id);
	useEffect(() => { if (!pinAsk) return; setActive(pinAsk); usePinOpen.setState({ id: null }); }, [pinAsk]);
	// 쪽마다의 슬라이드 창 — 핀을 꽂을 때 그 자리 요소를 묻는다
	const wins = useRef(new Map<string, Window>());
	// 스크롤이 바꾼 지금 쪽이면 다시 스크롤하지 않는다 — 안 그러면 스크롤과 맞춤이 서로를 끌어당긴다
	const fromScroll = useRef(false);
	const first = useRef(true);
	// 앱이 지금 쪽으로 스크롤해 가는 중이면 그 목적지(px). 가는 길에 지나는 쪽을 지금 쪽으로 잡지 않는다 — 안 그러면 중간 쪽에서 멈춘다.
	// 사용자가 도중에 휠을 굴리면 목적지에 닿지 않으므로 잠시 뒤 놓아준다
	const aim = useRef<{ y: number; until: number } | null>(null);
	// 쪽마다 자리 · 크기 (2026.12.04 쪽마다 다른 크기): 덱 크기 쪽이 flowWidth 너비가 되는 배율로 모든 쪽을 그린다. 그래야 크기 차이가 보인다.
	// 그 배율로 무대보다 넓어지는 쪽만 무대 너비로 줄인다
	const width = flowWidth(box.w, deck);
	const items = useMemo(() => {
		const k = width / deck.size.w, maxW = Math.max(160, box.w - FLOW_SIDE * 2);
		let y = FLOW_PAD;
		return deck.slides.map((sl) => {
			const s = slideSize(deck, sl), w = Math.min(maxW, s.w * k), h = (w * s.h) / s.w;
			const it = { top: y, w, h, s };
			y += h + FLOW_GAP;
			return it;
		});
	}, [deck, width, box.w]);
	const topOf = (i: number) => (i < items.length ? items[i].top : items.length ? items[items.length - 1].top + items[items.length - 1].h + FLOW_GAP : FLOW_PAD);
	const height = items[Math.min(current, items.length - 1)]?.h ?? 0;

	useEffect(() => {
		const el = ref.current;
		if (!el || !box.w) return;
		if (fromScroll.current) { fromScroll.current = false; return; }
		const y = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, topOf(current) - Math.max(FLOW_PAD, (el.clientHeight - height) / 2)));
		if (Math.abs(el.scrollTop - y) < 2) return;
		aim.current = { y, until: performance.now() + 1500 };
		el.scrollTo({ top: y, behavior: first.current ? "auto" : "smooth" });
		first.current = false;
	}, [current, box.w, height]);

	const onScroll = () => {
		const el = ref.current!;
		if (aim.current) {
			if (Math.abs(el.scrollTop - aim.current.y) >= 2 && performance.now() < aim.current.until) return;
			aim.current = null;
		}
		const mid = el.scrollTop + el.clientHeight / 2;
		const hit = items.findIndex((it) => mid < it.top + it.h + FLOW_GAP / 2);
		const i = hit < 0 ? deck.slides.length - 1 : hit;
		if (i !== useDeck.getState().current) { fromScroll.current = true; setCurrent(i); }
	};

	return (
		<div className="flow" ref={ref} onScroll={onScroll}>
			{box.w > 0 && (
				<div ref={keepFrames} style={{ position: "relative", height: topOf(deck.slides.length) - FLOW_GAP + FLOW_PAD }}>
					{deck.slides.map((sl, i) => {
						const n = pinN.get(sl.id)?.all ?? 0;
						const it = items[i];
						const pinHere = async (x: number, y: number, shape?: Shape) => {
							fromScroll.current = true;
							setCurrent(i);
							setActive(await placePin(sl.id, wins.current.get(sl.id) || null, x, y, shape));
						};
						return (
							<div key={sl.id} className={"flow-item" + (i === current ? " on" : "")} style={{ top: it.top, left: (box.w - it.w) / 2, width: it.w, height: it.h }}
								draggable={!revHash && !drawing} onDragStart={(e) => dragSlide(e, sl.id)}
								onClick={() => setCurrent(i)} onDoubleClick={() => { if (drawing) return; setCurrent(i); setFlow(false); }}
								onContextMenu={(e) => {
									setCurrent(i);
									if (revHash) return openMenu(e, previewItems(t));
									openMenu(e, [{ label: t("openSingle"), run: () => setFlow(false) }, "-", ...slideItems(i, deck.slides.length, t)]);
								}}>
								<span className="flow-no mono">{i + 1}{n > 0 && <i title={`${t("pins")} ${n}`} />}</span>
								<FlowFrame id={sl.id} file={sl.file} w={it.s.w} h={it.s.h} width={it.w} revHash={revHash}
									onWin={(w) => { if (w) wins.current.set(sl.id, w); else wins.current.delete(sl.id); }} />
								{!revHash && (
									<SlideMarks slideId={sl.id} w={it.s.w} h={it.s.h} scale={it.w / it.s.w} drawing={drawing} active={active} setActive={setActive}
										onMark={(s) => markToPin(s, pinHere)} onPin={pinHere} />
								)}
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}

function FlowFrame({ id, ...p }: { id: string; file: string; w: number; h: number; width: number; revHash?: string; onWin?: (win: Window | null) => void }) {
	const ref = useRef<HTMLDivElement>(null);
	const rev = useSlideRev(id);
	const [near, setNear] = useState(false);
	useLayoutEffect(() => {
		const el = ref.current!;
		const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: el.closest(".flow"), rootMargin: "100% 0px" });
		io.observe(el);
		return () => io.disconnect();
	}, []);
	// 쪽 위의 덮개 — 누름 · 두 번 누름을 iframe 이 삼키지 않게 한다. 휠은 덮개를 지나 스크롤 상자로 간다
	const { onWin, ...rest } = p;
	// 이어 보기에서 지금 쪽이 아닌 창은 끝없이 도는 움직임을 멈춘다 — 근처에 뜬 쪽마다 돌면 굴릴 때 끊긴다
	const here = useDeck((s) => s.deck?.slides[s.current]?.id === id);
	return <div ref={ref} className="flow-sheet">{near && <SwapFrame {...rest} rev={rev} asleep={!here} onReady={here ? releaseBakes : undefined} onWin={onWin && ((w) => onWin(w))} onGone={onWin && (() => onWin(null))} />}<div className="flow-cover" /></div>;
}

/** 핀 메모가 닫히면(다른 핀을 열거나 닫거나 바깥을 눌러) 꽂기만 하고 아무것도 적지 않은 핀을 없앤다 — 되돌리기 기록에서도 뺀다.
 *  2026.12.01 : 빈 핀이 쌓여 요청칸 핀 띠와 슬라이드를 채웠다는 요청.
 *  2026.12.02 : 펜 · 화살표 표시도 의견 없이 닫으면 없앤다(사용자 요청) — 그린 것만으로 가리키는 말이 된다고 남겼더니 빈 표시가 쌓였다.
 *  내 핀만 — 다른 사람의 의견은 건드리지 않는다 */
function useDropEmpty(active: string | null) {
	const was = useRef<string | null>(null);
	useEffect(() => {
		const id = was.current;
		was.current = active;
		if (!id || id === active) return;
		const st = useDeck.getState();
		const p = st.pins.find((x) => x.id === id);
		if (p && !p.text.trim() && (!p.by || p.by === me())) st.discardPin(id);
	}, [active]);
}

/** 핀 · 표시 번호. 핀은 끝이 그 자리를 찌르는 물방울(몸통은 위로 — 가리킨 글을 덮지 않는다), 표시는 선 밖에 둔 둥근 번호(at).
 *  2026.12.01 : 모두 불투명하게 칠하고 흰 테두리를 둘렀다. 의견을 안 단 핀이 속 빈 테두리라 아래 선 · 도형이 비쳐 번호가 읽히지 않았다 */
function PinMark({ pin, at, n, scale, flip, up, open, lit, onHover, onOpen, onClose }: { pin: Pin; at: { x: number; y: number }; n: number; scale: number; flip: boolean; up?: boolean; open: boolean; lit: boolean; onHover: (id: string | null) => void; onOpen: () => void; onClose: () => void }) {
	const t = useT();
	const update = useDeck((s) => s.updatePin);
	const remove = useDeck((s) => s.removePin);
	const meName = useSettings((x) => x.s.me).trim();
	// 대화 칸 핀 목록에서 이 핀에 마우스를 올렸다 — 무대에서 반짝인다
	const hot = usePinHot((h) => h.id === pin.id);
	// 마우스를 올리면 또렷해지고(SlideMarks lit), 의견이 있으면 말풍선이 옆으로 펴져 첫 줄을 보인다 — 열지 않고 훑어본다
	const hoverIn = { onMouseEnter: () => onHover(pin.id), onMouseLeave: () => onHover(null) };
	const peek = !open && pin.text.trim() ? <em className="peek">{pin.text.trim().split(/\r?\n/)[0]}</em> : null;
	const mine = !(pin.by && pin.by !== meName);
	const [text, setText] = useState(pin.text);
	useEffect(() => setText(pin.text), [pin.text]);
	const commit = () => { if (text !== pin.text) update(pin.id, text); };
	// 바로 고치기 (2026.11.27) — 적은 말을 이 핀 하나만 실어 바로 Claude 에게. 전에는 Enter 가 적어 두기뿐이라 요청칸에서 따로 보내야 했다
	const run = () => { commit(); onClose(); useDeck.getState().sendPin(pin.id); };
	// 2026.12.01 : 메모 상자를 머리(번호 · 가리킨 것 · 닫기) · 글 · 단추 줄로 나눴다. 전에는 단축키 안내가 입력칸 안내문에 뭉쳐 두 줄로 꺾였고,
	//   가리킨 것이 단추 줄 구석에 흐리게 붙어 무엇에 다는 의견인지 읽히지 않았다. 아래쪽 핀은 위로 연다 — 슬라이드 아래에서 잘렸다
	const side: React.CSSProperties = { ...(flip ? { left: "auto", right: 18 } : {}), ...(up ? { top: "auto", bottom: -14 } : {}) };
	const head = (
		<div className="pn-head">
			<b className="pn-n">{n}</b>
			{!mine && <span className="pn-by">{pin.by}</span>}
			<span className="pn-at" title={pointed(pin.target, pin.shape) || undefined}>
				{pin.shape ? <i>{MARK_GLYPH[pin.shape.kind]}</i> : null}
				{pointed(pin.target, pin.shape)}
			</span>
			<button className="pn-x" onClick={() => { if (mine) commit(); onClose(); }} aria-label={t("close")} title={`${t("close")} (Esc)`}>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M2 2l6 6M8 2L2 8" /></svg>
			</button>
		</div>
	);
	// 메모 — 나만 보는 메모장 (2026.12.03). 「저장」으로 적어 두고, 「완료」면 메모가 사라진다 (사용자: Claude 에게 보내기 · 끝낸 메모 목록은 두지 않는다)
	if (pin.memo) {
		return (
			<div className={"pinmark memo" + (pin.text ? "" : " draft") + (hot ? " hot" : "") + (lit ? " lit" : "")} style={{ left: at.x * scale, top: at.y * scale }} onClick={(e) => e.stopPropagation()} {...hoverIn}>
				<button className="dot" onClick={onOpen} aria-label={`${t("memo")} ${n}`}><span>{n}</span>{peek}</button>
				{open && (
					<div className="pin-note" style={side}>
						<div className="pn-head">
							<b className="pn-n">{n}</b>
							<span className="pn-at">{t("memo")}{!mine && pin.by ? ` · ${pin.by}` : ""}</span>
							<button className="pn-x" onClick={() => { commit(); onClose(); }} aria-label={t("close")} title={`${t("close")} (Esc)`}>
								<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M2 2l6 6M8 2L2 8" /></svg>
							</button>
						</div>
						<textarea autoFocus value={text} placeholder={t("memoPlaceholder")} aria-label={`${t("memo")} ${n}`} onChange={(e) => setText(e.target.value)} onBlur={commit}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit(); onClose(); }
								if (e.key === "Escape") { e.stopPropagation(); commit(); onClose(); }
							}} />
						<div className="pn-act">
							<span className="grow" />
							<button className="pn-keep" onClick={() => { remove(pin.id); onClose(); }} title={t("memoDoneHint")}>{t("memoDone")}</button>
							<button className="go" onClick={() => { commit(); onClose(); }}>{t("memoSave")}<kbd>↵</kbd></button>
						</div>
					</div>
				)}
			</div>
		);
	}
	// 다른 사람의 의견 — 고치지 않고 읽는다. 해결하거나 이 쪽 세션에 보낼 수 있다
	if (!mine) {
		return (
			<div className={"pinmark other" + (pin.shape ? " mark" : "") + (hot ? " hot" : "") + (lit ? " lit" : "")} style={{ left: at.x * scale, top: at.y * scale }} onClick={(e) => e.stopPropagation()} {...hoverIn}>
				<button className="dot" onClick={onOpen} aria-label={`${t("pin")} ${n} · ${pin.by}`} title={pin.by}><span>{n}</span>{peek}</button>
				{open && (
					<div className="pin-note" style={side} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
						{head}
						<p className="txt">{pin.text || "…"}</p>
						<div className="pn-act">
							<span className="grow" />
							<button className="pn-keep" onClick={() => { useDeck.getState().resolvePin(pin.id, true); onClose(); }}>{t("resolve")}</button>
							<button className="go" onClick={() => { useDeck.getState().sendPin(pin.id); onClose(); }} title={t("pinSendHint")}>{t("pinSendShort")}</button>
						</div>
					</div>
				)}
			</div>
		);
	}
	return (
		<div className={"pinmark" + (pin.shape ? " mark" : "") + (pin.text ? "" : " draft") + (hot ? " hot" : "") + (lit ? " lit" : "")} style={{ left: at.x * scale, top: at.y * scale }} onClick={(e) => e.stopPropagation()} {...hoverIn}>
			<button className="dot" onClick={onOpen} aria-label={`${t("pin")} ${n}`}><span>{n}</span>{peek}</button>
			{open && (
				<div className="pin-note" style={side}>
					{head}
					<textarea autoFocus value={text} placeholder={t("pinPlaceholder")} aria-label={`${t("pin")} ${n}`} onChange={(e) => setText(e.target.value)} onBlur={commit}
						onKeyDown={(e) => {
							// 2026.12.01 : 칸에서 고친 것이 없으면(방금 꽂은 핀이면 빈 칸) Ctrl+Z · Ctrl+Y 는 앱의 되돌리기 — 핀을 꽂자마자 Ctrl+Z 로 걷는다.
							//   전에는 커서가 이 칸에 있어 아무 일도 없었다. 적은 글이 있으면 칸의 되돌리기(글자)를 쓰고, 처음 글로 돌아오면 그다음부터 앱 되돌리기다
							const z = e.key.toLowerCase();
							if (e.ctrlKey && !e.altKey && (z === "z" || z === "y") && text === pin.text) {
								e.preventDefault();
								const d = useDeck.getState();
								onClose();
								void (z === "y" || e.shiftKey ? d.redo() : d.undo());
								return;
							}
							if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); return; }
							if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit(); onClose(); }
							if (e.key === "Escape") { e.stopPropagation(); commit(); onClose(); }
						}} />
					<div className="pn-act">
						<button className="pn-del" onClick={() => { remove(pin.id); onClose(); }} title={t("delete")} aria-label={t("delete")}>
							<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9" /></svg>
						</button>
						<span className="grow" />
						{/* 모아 두기 — 요청칸 위 핀 목록에 남고, 요청칸의 「핀 모아 보내기」로 다른 핀과 함께 간다 (Enter) */}
						<button className="pn-keep" onClick={() => { commit(); onClose(); }} title={t("pinKeepHint")}>{t("pinKeep")}<kbd>↵</kbd></button>
						<button className="go" onClick={run} disabled={!text.trim() && !pin.shape} title={t("pinRunHint")}>{t("pinRunNow")}<kbd>Ctrl↵</kbd></button>
					</div>
				</div>
			)}
		</div>
	);
}
