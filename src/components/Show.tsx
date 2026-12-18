import { feature } from "../lib/productSignals";
// 무대 아래 상태 띠 · 발표자 메모 · 슬라이드 쇼 — PowerPoint 아래쪽 상태 표시줄과 「슬라이드 쇼」 자리 (2026.11.27)
//
// 목차
//   useView       확대 배율(null 이면 창에 맞춤) · 메모 칸 펼침 · 슬라이드 쇼 켬. 펼침은 이 PC 에만 기억한다
//   ZOOMS · zoomStep   배율 단계 (PowerPoint 확대/축소 단추와 같은 걸음). 상태 줄 단추가 쓴다
//   glideZoom · zoomWheel   배율을 몇 프레임에 걸쳐 옮긴다 · Ctrl+휠은 굴린 양만큼 커서 자리를 붙든 채 (zoomAnchor)
//   StageStatus   쪽 번호 · 보기 전환 · 조작 안내 · 메모 · 슬라이드 쇼 · 축소 · 배율 · 확대 · 창에 맞춤
//   NotesPane     지금 쪽의 발표자 메모. 칸을 떠날 때 deck.json 에 쓴다 (Ctrl+Z 로 되돌린다)
//   SlideShow     창을 가득 채워 한 쪽씩. → · Space · Enter · 누르기 다음, ← · Backspace 이전, Home · End, Esc 끝. 쪽 번호를 치고 Enter 로 그 쪽
//                 슬라이드 창은 보기 모드로 띄우고 위를 투명한 판으로 덮는다 — 포커스가 슬라이드 창으로 가면 키가 쇼에 오지 않는다
//                 화면 전환(deck.json transition)은 앞 쪽 위에 들어오는 쪽을 CSS 애니메이션으로 그린다 · 「다음 시간 후」면 저절로 넘긴다
//                 애니메이션(쪽 HTML 의 data-anim)은 넘기기 전에 한 번 누를 때마다 다음 묶음을 재생한다 — 뒤로 가면 한 묶음씩 거둔다.
//                 앞으로 들어온 쪽은 효과 요소를 숨긴 채 열고(저절로 도는 첫 묶음은 전환이 끝나면 재생), 뒤로 들어온 쪽은 다 보인 채로 연다
//                 발표자 보기(presenter)면 왼쪽에 지금 쪽을 크게, 오른쪽에 다음 쪽 · 메모를, 위에 경과 시간 · 시각 · 쪽 번호를 둔다 (PowerPoint Alt+F5).
//                 모니터가 둘 이상이면 다른 모니터에 보는 사람 화면을 띄워(audience.rs · Audience.tsx) 쪽 · 애니메이션 · 전환 · 끝 화면을 사건으로 맞춘다.
//                 하나면 발표자 보기만 연다 — 한 화면에서 연습하거나, 화면 공유로 지금 쪽만 내보낼 때 (2026.12.01)
//                 쇼 중 도구(ShowTools.tsx) — 펜 · 형광펜 · 지우개 · 레이저 · 확대 · 검은/흰 화면 · 모든 슬라이드 보기 · 단추 줄. 키는 ink.ts showKeyAction (2026.12.01)
//                 슬라이드 쇼 설정(deck.show · showSetup.ts) — 쪽 차례(범위 · 쇼 재구성 · 숨긴 슬라이드) · 반복 · 애니메이션 없이 · 시간 사용 ·
//                 대화형 자동 진행(키오스크: 누르기 · 키로 넘기지 않는다) · 창에서 보기(전체 화면 없이). 예행 연습이면 쪽마다 시간을 잰다 (ShowSetup.tsx)
//   previewTransition  「전환 › 미리 보기」 — 창 안에서 지금 쪽의 전환을 한 번 보이고 닫는다
import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { drawsTransition, type SlideRef, slideSize } from "../lib/deck";
import { useT } from "../lib/i18n";
import { emitTo, listen } from "@tauri-apps/api/event";
import { api } from "../lib/api";
import { ask, onFrame, tell } from "../lib/frames";
import { linkIndex, parseLink } from "../lib/links";
import { type ZoomKind, ZOOM_SEC, zoomUntil } from "../lib/zoom";
import { openUrl } from "@tauri-apps/plugin-opener";
import { remote } from "../lib/transport";
import type { AudienceMsg } from "./Audience";
import { useDeck } from "../lib/store";
import { setViewMode } from "./Sections";
import { showKeyAction, type Stroke } from "../lib/ink";
import { showOrder } from "../lib/showSetup";
import { RehearseBar, useShowSetup } from "./ShowSetup";
import { clearInk, InkLayer, ShowGrid, ShowScreen, ShowToolbar, useShowTools } from "./ShowTools";
import { trClass, useMorph } from "./TransitionFx";
import { SlideFrame } from "./Workspace";

const NOTES_KEY = "decko.notes";
/** 확대/축소 — 미리 보기 자리(쪽 px) · 갈래 · 돌아오기 · 기간(data-zoom-dur · 없으면 ZOOM_SEC) (rt.js linkAt) */
type Zoom = { kind: ZoomKind; ret: boolean; dur?: number | null; x: number; y: number; w: number; h: number };
/** preview — 「전환 › 미리 보기」: 쇼를 창 안에서만 열어 지금 쪽의 전환을 한 번 보이고 저절로 닫는다 */
/** badges — 리본 「애니메이션」 탭이 열려 있다: 편집 쪽에 효과 차례 번호를 단다 (PowerPoint 와 같다) */
/** presenter — 지금 쇼가 발표자 보기다 · usePresenter — 「발표자 보기 사용」(F5 도 발표자 보기로 연다 · 이 PC 에 기억) */
const PRESENTER_KEY = "decko.presenter";
/** 보는 사람 화면을 띄울 모니터 — auto(발표자 보기가 없는 모니터) · primary(주 모니터) · 모니터 순번. 이 PC 에 기억 */
const MONITOR_KEY = "decko.monitor";
/** reading — 읽기용 보기: 쇼를 앱 창 안에서(전체 화면 없이) 아래 상태 줄과 함께 (PowerPoint 「보기 › 읽기용 보기」 · 2026.12.01)
 *  tone: 보기의 컬러 · 회색조. 화면에만 걸고 파일은 바꾸지 않는다 (PowerPoint 「보기 › 컬러/회색조」) */
export type Tone = "color" | "gray";
export const useView = create<{ custom: string | null; rehearse: boolean; zoom: number | null; notes: boolean; show: boolean; preview: boolean; reading: boolean; tone: Tone; setTone: (t: Tone) => void; presenter: boolean; usePresenter: boolean; monitor: string; setMonitor: (m: string) => void; badges: boolean; setZoom: (z: number | null) => void; toggleNotes: () => void; setShow: (on: boolean, preview?: boolean, presenter?: boolean) => void; setUsePresenter: (on: boolean) => void; setBadges: (on: boolean) => void }>()((set, get) => ({
	zoom: null,
	reading: false,
	tone: "color",
	setTone: (tone) => set({ tone }),
	// 지금 쇼가 도는 쇼 재구성 이름 (없으면 설정의 범위) · 예행 연습 중
	custom: null,
	rehearse: false,
	presenter: false,
	monitor: (() => { try { return localStorage.getItem(MONITOR_KEY) || "auto"; } catch { return "auto"; } })(),
	setMonitor: (monitor) => {
		set({ monitor });
		try { localStorage.setItem(MONITOR_KEY, monitor); } catch {}
	},
	usePresenter: (() => { try { return localStorage.getItem(PRESENTER_KEY) === "1"; } catch { return false; } })(),
	setUsePresenter: (usePresenter) => {
		set({ usePresenter });
		try { localStorage.setItem(PRESENTER_KEY, usePresenter ? "1" : "0"); } catch {}
	},
	badges: false,
	setBadges: (badges) => {
		set({ badges });
		for (const w of useDeck.getState().frames) w.postMessage({ __deck: 1, t: "badges", on: badges }, "*");
	},
	notes: (() => { try { return localStorage.getItem(NOTES_KEY) === "1"; } catch { return false; } })(),
	show: false,
	preview: false,
	// 바로 정하는 배율은 미끄러지던 것을 멈춘다 — 안 그러면 다음 프레임에 옛 목표로 되돌아간다
	setZoom: (zoom) => { set({ zoom: zoom == null ? null : clampZoom(zoom) }); stopGlide(); },
	toggleNotes: () => {
		const notes = !get().notes;
		set({ notes });
		try { localStorage.setItem(NOTES_KEY, notes ? "1" : "0"); } catch {}
	},
	setShow: (show, preview = false, presenter = false) => set({ show, preview: show && preview, presenter: show && !preview && presenter, reading: false }),
}));

// 배율 걸음 (쪽 실제 크기 = 1)
const ZOOMS = [0.1, 0.25, 0.33, 0.5, 0.66, 0.75, 0.9, 1, 1.25, 1.5, 2, 3, 4];
const clampZoom = (z: number) => Math.max(0.1, Math.min(4, z));
/** 지금 배율 cur(fit 이 맞춤 배율)에서 한 걸음 크게(+1) · 작게(-1). null 은 「맞춤」 */
export function nextZoom(dir: 1 | -1, cur: number, fit: number): number | null {
	const next = dir > 0 ? ZOOMS.find((z) => z > cur + 0.005) : [...ZOOMS].reverse().find((z) => z < cur - 0.005);
	// 맞춤 배율을 지나가면 거기서 한 번 멈춘다 — 다시 「맞춤」으로 돌아오기 쉽게
	if (next != null && (cur - fit) * (next - fit) < 0) return null;
	return next ?? cur;
}
/** 한 걸음 크게 · 작게 (상태 줄 단추). 걸음 사이를 미끄러져 간다 */
export function zoomStep(dir: 1 | -1, fit: number) {
	const z = useView.getState().zoom;
	// 미끄러지는 중에 또 누르면 가던 목표에서 한 걸음 더 — 빨리 여러 번 눌러도 걸음이 씹히지 않는다
	const cur = glide ? glide.to : z ?? fit;
	glideZoom(nextZoom(dir, cur, fit), fit);
}

/** Ctrl+휠 한 번이 옮길 배율 — 굴린 양(px)에 비례해 곱한다. 마우스 휠 한 칸(100px)이 약 20 %, 터치패드 오므리기는 작은 양이 잦게 온다.
 *  맞춤 배율을 지나가면 거기서 한 번 멈춘다 (zoomStep 과 같다). null 은 「맞춤」 */
export function wheelZoom(cur: number, fit: number, px: number): number | null {
	const next = clampZoom(cur * Math.exp(-px * 0.0018));
	if ((cur - fit) * (next - fit) < 0) return null;
	return next;
}

// 2026.12.02 : 배율을 한 번에 갈아 끼우던 것을 몇 프레임에 걸쳐 옮긴다 — 걸음(66 → 75 → 90 %)마다 쪽이 뚝뚝 튀었고,
//   Ctrl+휠은 터치패드가 잘게 보내는 것도 한 번에 한 걸음씩 뛰어 걷잡을 수 없었다.
// 2026.12.02 : 움직이는 동안은 실제 배율(useView.zoom)을 건드리지 않는다. 프레임마다 실제 배율을 바꾸면 슬라이드 창(다른 프로세스)이
//   창 크기 · 작업 영역 · 차트 · 도형을 매번 다시 배치하고 그려, 앱 화면보다 늦게 따라오며 다시 읽히듯 끊겼다.
//   이제 움직이는 동안의 배율은 useLiveZoom 에만 두고 무대가 이미 그린 그림을 transform 으로만 키운다(합성기 · 다시 그리지 않음).
//   손을 멈추고 SETTLE 이 지나면 한 번만 실제 배율로 정한다 — 지도 · 디자인 도구가 쓰는 방식
/** 움직이는 중에 보이는 배율. null 이면 움직이지 않는다 (Workspace 가 transform 으로 그린다 · 상태 줄 % 가 따라간다) */
export const useLiveZoom = create<{ k: number | null }>()(() => ({ k: null }));
/** 마지막 움직임 뒤 실제 배율로 정하기까지 (ms) — 터치패드 오므리기 사이의 짧은 틈에는 정하지 않는다 */
const SETTLE = 140;
/** 미끄러지는 중인 목표 배율 · 끝나면 「맞춤」(null)으로 둘지 · 맞춤 배율 */
let glide: { to: number; fit: boolean; fitK: number; raf: number; t: number } | null = null;
let settle: ReturnType<typeof setTimeout> | null = null;
/** 확대/축소의 기준점 — 쪽 좌표 (sx, sy) 를 무대 화면 (cx, cy) 에 둔다 (zoomAnchor) */
export type Anchor = { sx: number; sy: number; cx: number; cy: number };
/** 무대 칸 bw × bh 에 w × h 쪽을 k 배로 놓은 자리 — 쪽 왼쪽 위(무대 내용 기준 left · top)와 무대 굴림(sl · st).
 *  a 를 주면 그 기준점이 화면에서 제자리에 오게 굴린다(굴릴 수 있는 만큼). 확대/축소가 움직이는 동안의 transform 과
 *  다 끝난 뒤 실제 배율로 그린 자리가 같은 셈을 써야, 정하는 순간 쪽이 튀지 않는다 */
export function stageAt(k: number, bw: number, bh: number, w: number, h: number, pad: number, foot: number, a: Anchor | null) {
	const W = w * k, H = h * k;
	const sx = W + pad * 2 > bw, sy = H + pad + foot > bh;
	const left = sx ? pad : (bw - W) / 2, top = sy ? pad : pad + (bh - pad - foot - H) / 2;
	const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));
	const sl = sx && a ? clamp(left + a.sx * k - a.cx, W + pad * 2 - bw) : 0;
	const st = sy && a ? clamp(top + a.sy * k - a.cy, H + pad + foot - bh) : 0;
	return { left, top, sl, st, sx, sy };
}
/** 확대/축소의 기준점 — 쪽 좌표 (sx, sy) 가 무대 화면의 (cx, cy) 에 머물게 무대를 굴린다 (Workspace 가 읽는다).
 *  없으면 무대 가운데를 기준으로 한다 */
export let zoomAnchor: Anchor | null = null;
function stopGlide() {
	if (glide?.raf) cancelAnimationFrame(glide.raf);
	if (settle) clearTimeout(settle);
	glide = null;
	settle = null;
	if (useLiveZoom.getState().k != null) useLiveZoom.setState({ k: null });
}
/** 움직임을 실제 배율로 정한다. 실제 배율을 먼저 바꾼다 — 무대가 새 배율로 그린 그 프레임에 transform 을 걷어야 번쩍이지 않는다 */
function commitGlide() {
	const g = glide;
	settle = null;
	if (!g) return;
	glide = null;
	useView.setState({ zoom: g.fit ? null : g.to });
	useLiveZoom.setState({ k: null });
}
function glideTick(now: number) {
	const g = glide;
	if (!g) return;
	const cur = useLiveZoom.getState().k ?? useView.getState().zoom ?? g.fitK;
	// 로그 눈금에서 남은 거리의 일정 몫씩 — 크게 키울 때도 작게 줄일 때도 같은 빠르기로 보인다. 약 0.15 초에 거의 닿는다
	const k = 1 - Math.exp(-(now - g.t) / 45);
	g.t = now;
	const left = Math.log(g.to / cur);
	if (Math.abs(left) < 0.003) {
		g.raf = 0;
		useLiveZoom.setState({ k: g.to });
		settle = setTimeout(commitGlide, SETTLE);
		return;
	}
	useLiveZoom.setState({ k: cur * Math.exp(left * k) });
	g.raf = requestAnimationFrame(glideTick);
}
/** 배율 z(null 은 맞춤)로 미끄러져 간다. anchor 를 주면 그 자리를 붙든 채 커지고 작아진다 */
export function glideZoom(z: number | null, fit: number, anchor: typeof zoomAnchor = null) {
	const to = z == null ? fit : clampZoom(z);
	zoomAnchor = anchor;
	const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (reduce || typeof requestAnimationFrame !== "function") {
		stopGlide();
		return useView.setState({ zoom: z == null ? null : to });
	}
	if (settle) { clearTimeout(settle); settle = null; }
	const g = glide ?? (glide = { to, fit: z == null, fitK: fit, raf: 0, t: 0 });
	Object.assign(g, { to, fit: z == null, fitK: fit });
	if (!g.raf) { g.t = performance.now(); g.raf = requestAnimationFrame(glideTick); }
}
/** Ctrl+휠 — dy 는 휠 이벤트의 deltaY, mode 는 deltaMode(0 px · 1 줄 · 2 쪽) */
export function zoomWheel(dy: number, mode: number, fit: number, anchor: typeof zoomAnchor) {
	const px = mode === 1 ? dy * 33 : mode === 2 ? dy * 600 : dy;
	const cur = glide ? glide.to : useView.getState().zoom ?? fit;
	glideZoom(wheelZoom(cur, fit, px), fit, anchor);
}

/** 슬라이드 쇼를 연다 — from 이 없으면 지금 쪽부터. presenter 를 주지 않으면 「발표자 보기 사용」을 따른다 */
export function startShow(from?: number, presenter = useView.getState().usePresenter, opts: { custom?: string | null; rehearse?: boolean } = {}) {
	const st = useDeck.getState();
	if (!st.deck?.slides.length) return;
	// 쇼가 도는 쪽 — 쇼 재구성 · 설정의 범위 · 숨긴 슬라이드 (showSetup.ts). 처음부터면 그 첫 쪽, 지금 쪽이 그 안에 없어도 첫 쪽
	const custom = opts.custom ?? null;
	const order = showOrder(st.deck, custom);
	if (from != null || !order.includes(st.current)) st.setCurrent(order[0] ?? 0);
	useView.setState({ custom, rehearse: !!opts.rehearse });
	// 예행 연습은 보통 쇼로 연다 (PowerPoint 와 같다 — 녹화 띠가 왼쪽 위에 선다)
	useView.getState().setShow(true, false, presenter && !opts.rehearse);
	feature("present");
	// 슬라이드 창에 포커스가 남으면 쇼의 키가 무대 슬라이드로 가 고른 것이 옮겨진다 — 앱으로 가져온다
	(document.activeElement as HTMLElement | null)?.blur?.();
	window.focus();
	// 창 전체 화면 — 웹뷰가 받지 않으면 앱 창 안을 채우는 것으로 그친다. 「웹 형식 창에서」는 앱 창 안에서만
	if (st.deck.show?.type !== "window") document.documentElement.requestFullscreen?.().catch(() => {});
}

/** 읽기용 보기 — 지금 쪽부터 앱 창 안에서. 전체 화면 · 발표자 보기는 쓰지 않는다 */
export function startReading() {
	const st = useDeck.getState();
	if (!st.deck?.slides.length) return;
	useView.getState().setShow(true);
	useView.setState({ reading: true });
	(document.activeElement as HTMLElement | null)?.blur?.();
	window.focus();
}

/** 전환 미리 보기 — 지금 쪽의 전환을 앞 쪽(첫 쪽이면 검은 화면)에서 한 번 보인다. 전체 화면은 켜지 않는다 */
export function previewTransition() {
	const st = useDeck.getState();
	if (!st.deck?.slides[st.current]?.transition) return;
	useView.getState().setShow(true, true);
	(document.activeElement as HTMLElement | null)?.blur?.();
}

const Ico = ({ d }: { d: string }) => <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d={d} /></svg>;

/** 안내 글의 [키] 를 키 모양으로 — 글 사이에서 누를 키가 먼저 눈에 띈다 */
const Keys = ({ text }: { text: string }) => <>{text.split(/\[([^\]]+)\]/).map((x, i) => (i % 2 ? <kbd key={i}>{x}</kbd> : x))}</>;

// 2026.12.01 : 상태 표시줄의 단추를 모두 아이콘으로 — PowerPoint 상태 표시줄처럼. 글자 단추(한 장씩 · 이어 보기 · 여러 슬라이드 · 발표자 메모 · 슬라이드 쇼)가
//              조작 안내 자리를 밀어내 좁은 창에서는 안내가 보이지 않았다. 이름은 마우스를 올리면 보인다
/** lead — 조작 안내 앞에 둘 것 (고른 개체의 계층 경로 막대 · SelPane.tsx SelTrail) */
export function StageStatus({ fit, scale, hint, lead }: { fit: number; scale: number; hint?: string; lead?: React.ReactNode }) {
	const t = useT();
	const n = useDeck((s) => s.deck?.slides.length || 0);
	const current = useDeck((s) => s.current);
	const flow = useDeck((s) => s.flow);
	const { zoom, notes, toggleNotes } = useView();
	// 확대/축소가 움직이는 동안은 보이는 배율을 따라간다 (useLiveZoom)
	const live = useLiveZoom((s) => s.k);
	return (
		<div className="stage-status" role="toolbar" aria-label={t("viewBar")}>
			<span className="dim mono">{t("slideOf").replace("{n}", String(Math.min(current + 1, n))).replace("{m}", String(n))}</span>
			<i className="sep" />
			{lead}
			{lead && <i className="sep" />}
			{/* 조작 안내 — 자리를 고정해 글이 바뀌어도 옆 단추가 움직이지 않는다. 좁으면 끝을 줄여 보이고, 올리면 전체 글 */}
			<span className="st-hint" role="status" title={hint?.replace(/[[\]]/g, "")}>{hint && <Keys text={hint} />}</span>
			<button aria-pressed={notes} onClick={toggleNotes} title={`${t("notes")}: ${t("notesHint")}`} aria-label={t("notes")}>
				<Ico d="M3 2.5h10v11H3zM5.5 5.5h5M5.5 8h5M5.5 10.5h3" />
			</button>
			<i className="sep" />
			{/* 보기 전환 — 발표자 메모 · 슬라이드 쇼 · 확대와 같은 「어떻게 보나」 묶음이다 */}
			<button aria-pressed={!flow} onClick={() => setViewMode("normal")} title={`${t("single")} (S)`} aria-label={t("single")}>
				<Ico d="M1.5 3h13v10h-13zM5.5 3v10" />
			</button>
			<button aria-pressed={flow} onClick={() => setViewMode("flow")} title={`${t("flow")} (S)`} aria-label={t("flow")}>
				<Ico d="M3.5 1.5h9v5.5h-9zM3.5 9h9v5.5h-9z" />
			</button>
			<button onClick={() => startShow()} title={`${t("showFromHere")} (Shift+F5)`} aria-label={t("slideShow")}>
				<Ico d="M1.5 2.5h13v9h-13zM8 11.5v2M5 13.5h6M6.8 4.8l2.8 2.2-2.8 2.2z" />
			</button>
			<i className="sep" />
			<button onClick={() => zoomStep(-1, fit)} title={`${t("zoomOut")} (Ctrl+${t("wheel")})`} aria-label={t("zoomOut")}><Ico d="M3.5 8h9" /></button>
			<button className="pct mono" onClick={() => glideZoom(zoom == null ? 1 : null, fit)} title={zoom == null ? t("zoom100") : t("zoomFit")}>{Math.round((live ?? scale) * 100)}%</button>
			<button onClick={() => zoomStep(1, fit)} title={`${t("zoomIn")} (Ctrl+${t("wheel")})`} aria-label={t("zoomIn")}><Ico d="M3.5 8h9M8 3.5v9" /></button>
			<button aria-pressed={zoom == null} onClick={() => glideZoom(null, fit)} title={t("zoomFit")} aria-label={t("zoomFit")}><Ico d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" /></button>
		</div>
	);
}

export function NotesPane({ slideId }: { slideId: string }) {
	const t = useT();
	const saved = useDeck((s) => s.deck?.slides.find((x) => x.id === slideId)?.notes || "");
	const setNotes = useDeck((s) => s.setNotes);
	const [text, setText] = useState(saved);
	const dirty = useRef(false);
	const textRef = useRef(text);
	textRef.current = text;
	// 쪽을 넘기거나 밖에서(Claude · 되돌리기) 바뀌면 칸을 새 값으로. 쓰는 중이면 덮지 않는다
	useEffect(() => { if (!dirty.current) setText(saved); }, [saved, slideId]);
	const commit = () => { if (dirty.current) { dirty.current = false; void setNotes(slideId, text); } };
	// 쓰다가 쪽을 넘기면 그 쪽에 남긴다
	useEffect(() => () => { if (dirty.current) { dirty.current = false; void useDeck.getState().setNotes(slideId, textRef.current); } }, [slideId]);
	return (
		<div className="notes-pane">
			<textarea value={text} placeholder={t("notesPlaceholder")} aria-label={t("notes")} spellCheck={false}
				onChange={(e) => { dirty.current = true; setText(e.target.value); }}
				onBlur={commit}
				onKeyDown={(e) => { if (e.key === "Escape") { (e.target as HTMLTextAreaElement).blur(); e.stopPropagation(); } }} />
		</div>
	);
}

/** 휠로 쪽 넘기기 — 마우스 휠은 한 칸에 한 쪽. 터치패드로 조금씩 민 양은 모여서 한 쪽 넘기고, 잠깐 쉰다.
 *  쉬지 않으면 터치패드 관성 한 번에 열 쪽씩 날아간다 */
//  2026.11.30 : 무대(Workspace)에서 옮겨 와 슬라이드 쇼도 쓴다(step) — 쇼는 휠 사건마다 한 쪽씩 넘겨 터치패드 한 번에 여러 쪽이 지나갔다
//  2026.12.02 : 마우스 휠 칸은 쉬지 않고 바로 넘긴다 (PowerPoint 와 같다). 전에는 넘긴 뒤 0.26초 동안 들어온 휠을 모두 버려
//               열 칸을 0.8초에 굴려도 세 쪽만 넘어가 걸리는 듯 끊겼다 (실측). 쉬는 시간은 잘게 이어 오는 터치패드 굴림에만 둔다
export function useWheelNav(step?: (d: 1 | -1) => void) {
	const acc = useRef(0);
	const until = useRef(0);
	// 앞 휠 사건의 때 · 양 — 마우스 한 칸과 터치패드 굴림을 가른다
	const last = useRef({ at: 0, dy: 0 });
	const stepRef = useRef(step);
	stepRef.current = step;
	return useCallback((raw: number, mode = 0) => {
		const now = performance.now();
		// 줄 · 쪽 단위(deltaMode 1 · 2)로 오는 휠은 픽셀로 바꾼다 — 안 그러면 한 칸(3줄)이 문턱에 못 미쳐 넘어가지 않는다
		const dy = mode === 1 ? raw * 33 : mode === 2 ? raw * 600 : raw;
		const prev = last.current;
		last.current = { at: now, dy };
		const go = (d: 1 | -1) => {
			if (stepRef.current) stepRef.current(d);
			else { const st = useDeck.getState(); st.setCurrent(st.current + d); }
			acc.current = 0;
			until.current = now + 260;
		};
		// 마우스 휠 한 칸 — 큰 양이 한 번에 온다. 앞 사건과 떨어져 있거나(터치패드는 그림마다 잘게 이어 온다) 앞 칸과 양이 똑같으면(빨리 굴린 휠) 칸으로 본다
		if (Math.abs(dy) >= 50 && (now - prev.at > 40 || dy === prev.dy)) return go(dy > 0 ? 1 : -1);
		// 터치패드 — 모인 양이 문턱을 넘으면 한 쪽 넘기고 잠깐 쉰다
		if (now < until.current) return;
		acc.current += dy;
		if (Math.abs(acc.current) >= 60) go(acc.current > 0 ? 1 : -1);
	}, []);
}

type Hole = { x: number; y: number; w: number; h: number };
/** 덮개 전체에서 구멍(쪽 픽셀 × k)을 뺀 모양 — evenodd 라 겹친 사각형이 구멍이 된다 */
export const holePath = (w: number, h: number, holes: Hole[], k: number) =>
	`path(evenodd, "M0 0H${w}V${h}H0Z${holes.map((r) => `M${r.x * k} ${r.y * k}h${r.w * k}v${r.h * k}h${-r.w * k}Z`).join("")}")`;

export function SlideShow() {
	const t = useT();
	const deck = useDeck((s) => s.deck);
	const current = useDeck((s) => s.current);
	const rev = useDeck((s) => s.rev);
	const setShow = useView((s) => s.setShow);
	const preview = useView((s) => s.preview);
	const presenter = useView((s) => s.presenter);
	const custom = useView((s) => s.custom);
	const rehearse = useView((s) => s.rehearse);
	// 슬라이드 쇼 설정 — 키오스크는 반복 · 시간 사용이 늘 켜지고 누르기로 넘기지 않는다
	const setup = deck?.show || {};
	const kiosk = setup.type === "kiosk";
	const noAnim = !!setup.noAnimation;
	const readingOn = useView((s) => s.reading);
	const [box, setBox] = useState({ w: innerWidth, h: innerHeight });
	// 발표자 보기 — 이 쪽에 남은 클릭(애니메이션 묶음) 수 · 메모 글자 크기 · 경과 시간(멈춘 동안은 세지 않는다)
	const [left, setLeft] = useState(0);
	const [noteSize, setNoteSize] = useState(20);
	const [ended, setEnded] = useState(false);
	const endedRef = useRef(false);
	endedRef.current = ended;
	const typed = useRef("");
	const slide = deck?.slides[Math.min(current, (deck?.slides.length || 1) - 1)];
	const tr = slide?.transition;
	// 화면 전환 — 앞으로 넘길 때 들어오는 쪽의 전환을 그린다(PowerPoint 와 같이 뒤로 갈 때는 바로 바꾼다).
	// 쇼를 열 때도 첫 쪽의 전환을 검은 화면에서 그린다. from 은 밑에 깔 앞 쪽 (null 이면 검은 화면)
	const [anim, setAnim] = useState<{ from: SlideRef | null } | null>(() =>
		drawsTransition(tr) ? { from: preview ? deck!.slides[current - 1] ?? null : null } : null);
	// 확대/축소 (2026.12.01) — 미리 보기를 누르면 그 자리(쪽 px)에서 들어오는 쪽을 키워 그린다(zoomIn). 들어간 쪽 · 구역이 끝나면 돌아온다(zoomBack)
	const [zoomIn, setZoomIn] = useState<{ x: number; y: number; w: number; dur: number } | null>(null);
	const zoomNext = useRef<{ x: number; y: number; w: number; dur: number } | null>(null);
	const zoomBack = useRef<{ to: number; from: number; until: number } | null>(null);
	// 형태 변환 — 앞 쪽이 있을 때만. 두 쪽의 창이 떠서 맞춘 뒤(run) 그리기 시작하고, 그때부터 전환 시간을 잰다
	const morphOn = !!anim && tr?.kind === "morph" && !!anim.from && !zoomIn;
	const morph = useMorph(morphOn, anim?.from?.id ?? null, slide?.id ?? "", tr?.dur ?? 2);
	// 새 쪽 창이 다 그려질 때까지(rt.js settle) 앞 쪽을 그대로 보인다 (2026.12.03).
	// 전에는 넘기자마자 앞 쪽 층을 걷어, 새 문서가 그려지기 전의 흰 바탕이 쪽마다 번쩍였다. 전환이 있으면 빈 창이 미끄러져 들어왔다.
	// ready — 마지막으로 다 그려져 보인 쪽. 기다리는 동안 그 쪽 층을 남긴다 · wins — 쪽마다 읽힌 창 (아직 떠 있는 창을 다시 지금 쪽으로 쓸 때).
	// 남길 쪽을 렌더에서 바로 정한다: effect 로 넣으면 넘긴 직후 한 그림 동안 앞 쪽 층이 빠졌다가 다시 들어와 그 창이 새로 읽혔다
	const [ready, setReady] = useState<SlideRef | null>(null);
	const wins = useRef(new Map<string, Window>());
	const waiting = !preview && !!slide && ready?.id !== slide.id;
	const markReady = (id: string) => { const r = useDeck.getState().deck?.slides.find((s) => s.id === id); if (r) setReady(r); };
	// 답이 없어도 2초 뒤에는 보인다
	useEffect(() => {
		if (!slide || preview) return;
		const id = slide.id, h = setTimeout(() => markReady(id), 2000);
		return () => clearTimeout(h);
	}, [slide?.id]);
	const last = useRef(current);
	// 애니메이션 — 지금 쪽의 슬라이드 창 · 묶음 수 · 보인 묶음 수 · 들어온 방향 (1 앞으로 · -1 뒤로)
	const build = useRef<{ win: Window | null; n: number; auto: boolean; shown: number }>({ win: null, n: 0, auto: false, shown: 0 });
	const enter = useRef<1 | -1>(1);
	// 예행 연습 — 쪽마다 머문 시간(초). at 은 지금 쪽에 들어온 때, paused 는 멈춘 때 (멈춘 동안은 세지 않는다)
	const reh = useRef({ times: {} as Record<string, number>, at: Date.now(), paused: 0, total: 0 });
	const [rehPaused, setRehPaused] = useState(false);
	const rehNow = () => (reh.current.paused || Date.now()) - reh.current.at;
	const rehLeave = (id: string | undefined) => {
		if (!id) return;
		const ms = rehNow();
		reh.current.times[id] = (reh.current.times[id] || 0) + ms / 1000;
		reh.current.total += ms / 1000;
		reh.current.at = Date.now();
		if (reh.current.paused) reh.current.paused = Date.now();
	};
	useEffect(() => {
		const before = last.current;
		last.current = current;
		if (before === current) return;
		if (rehearse) rehLeave(deck?.slides[before]?.id);
		enter.current = current > before ? 1 : -1;
		build.current = { win: null, n: 0, auto: false, shown: 0 };
		setLeft(0);
		// 들어갔던 쪽 · 구역 밖으로 (번호 · Home · End · 다른 링크) 가면 돌아오기를 그만둔다
		const zb = zoomBack.current;
		if (zb && current !== zb.to && (current < zb.from || current > zb.until)) zoomBack.current = null;
		const z = zoomNext.current;
		zoomNext.current = null;
		if (z && deck) {
			// 확대해 들어간 쪽은 처음부터 (애니메이션을 숨긴 채 열어 차례로) — 앞 쪽 번호가 더 커도 앞으로 들어온 것으로 본다
			enter.current = 1;
			setZoomIn(z);
			setAnim({ from: deck.slides[before] ?? null });
		} else {
			setZoomIn(null);
			setAnim(current > before && drawsTransition(tr) && deck ? { from: deck.slides[before] ?? null } : null);
		}
		// 아직 떠 있는 창으로 돌아왔다(전환 중에 뒤로) — 다시 읽히지 않아 onLoad 가 오지 않으니 여기서 맞춘다
		const sl = deck?.slides[current], w = sl && wins.current.get(sl.id);
		if (sl && w && !w.closed) void onPlay(w, sl.id);
		sendSlide(current > before && drawsTransition(tr) && deck ? deck.slides[before] ?? null : null);
	}, [current]);
	// 보는 사람 화면 — 발표자 보기로 열었고 모니터가 둘 이상이면 다른 모니터에 띄운다. 그 창이 뜨면(audience-ready) 지금 상태를 다시 보낸다
	const aud = useRef(false);
	const toAud = (m: AudienceMsg) => { if (aud.current) void emitTo("audience", "audience", m).catch(() => {}); };
	/** 지금 쪽 — from 이 있으면 그 위로 전환 */
	const sendSlide = (from: SlideRef | null) => {
		const st = useDeck.getState(), sl = st.deck?.slides[st.current];
		if (!st.deck || !sl) return;
		toAud({ t: "slide", id: st.id, size: slideSize(st.deck, sl), slide: sl, rev: st.rev[sl.id] || 0, from, fromRev: from ? st.rev[from.id] || 0 : 0, dir: enter.current });
	};
	const goRef = useRef<(d: number) => void>(() => {});
	const closeRef = useRef<() => void>(() => {});
	useEffect(() => {
		if (!presenter || preview || remote) return;
		let on = true;
		const ready = listen("audience-ready", () => {
			aud.current = true;
			sendSlide(null);
			if (build.current.win) toAud({ t: "anim", shown: build.current.shown, play: false });
			// 쇼 도구 — 창이 늦게 떠도 지금 쪽의 잉크 · 검은 화면 · 확대가 맞게
			const tl = useShowTools.getState(), sl = useDeck.getState().deck?.slides[useDeck.getState().current];
			toAud({ t: "tools", strokes: (sl && tl.ink[sl.id]) || [], on: tl.inkOn, screen: tl.screen, zoom: tl.zoom });
			toAud({ t: "ended", on: endedRef.current });
		});
		// 보는 사람 화면에서 누른 키 · 누르기 — 발표자 보기에서 누른 것과 같다
		const key = listen<{ d?: number; esc?: boolean }>("audience-key", ({ payload: k }) => { if (k.esc) closeRef.current(); else if (k.d) goRef.current(k.d); });
		void api.audienceOpen(useView.getState().monitor).then((ok) => { if (on && ok) aud.current = true; }).catch(() => {});
		return () => {
			on = false;
			aud.current = false;
			void ready.then((f) => f());
			void key.then((f) => f());
			void api.audienceClose().catch(() => {});
		};
	}, [presenter, preview]);
	/** 쇼의 쪽 창이 읽혔다 — 지금 쪽이면 들어온 방향대로 처음 · 끝 모습으로. 밑에 깐 앞 쪽(새로 띄운 것)은 다 보인다 */
	const onPlay = async (win: Window, id: string) => {
		morph.register(id, win);
		wins.current.set(id, win);
		const st = useDeck.getState();
		const here = st.deck?.slides[st.current];
		if (here?.id !== id) return void tell(win, { t: "anim", shown: 9999 });
		// 라이브 요소 자리 — 덮개에 구멍을 낸다 (아래 holes). 미리 보기(전환 보기)는 만질 일이 없다
		if (!preview) void ask<{ rects?: Hole[] }>(win, { t: "liveRects" }, 1500).then((r) => { if (useDeck.getState().deck?.slides[useDeck.getState().current]?.id === id) setHoles(r.rects || []); }, () => {});
		const fwd = enter.current > 0;
		try {
			// 애니메이션 없이 보기 — 처음부터 다 보이고 묶음이 없다 (쇼 설정)
			const r = await ask<{ n: number; auto: boolean; shown: number }>(win, { t: "anim", shown: fwd && !noAnim ? 0 : 9999, play: false, enter: fwd }, 3000);
			if (noAnim) { r.n = r.shown = 0; r.auto = false; }
			build.current = { win, n: r.n, auto: r.auto, shown: r.shown };
			setLeft(r.n - r.shown);
			toAud({ t: "anim", shown: noAnim ? 9999 : r.shown, play: false });
			// 저절로 도는 첫 묶음 — 전환이 끝난 뒤에 (PowerPoint 와 같다)
			if (fwd && r.auto) setTimeout(() => { if (build.current.win === win && build.current.shown === 0) stepAnim(1); }, (here.transition?.dur ?? 0) * 1000);
		} catch {}
		// 숨길 애니메이션을 숨긴 뒤 글꼴 · 자동 맞춤까지 다 그려지면 보인다 (위 waiting)
		await ask(win, { t: "settle" }, 1500).catch(() => {});
		if (useDeck.getState().deck?.slides[useDeck.getState().current]?.id === id) markReady(id);
	};
	/** 한 묶음 앞으로(재생) · 뒤로(거두기). 할 묶음이 없으면 false — 그때 쪽을 넘긴다. 저절로 도는 첫 묶음 앞으로는 거두지 않는다 */
	const stepAnim = (d: number) => {
		const b = build.current;
		if (!b.win) return false;
		if (d > 0 && b.shown < b.n) { b.shown++; setLeft(b.n - b.shown); tell(b.win, { t: "anim", shown: b.shown, play: true }); toAud({ t: "anim", shown: b.shown, play: true }); return true; }
		if (d < 0 && b.shown > (b.auto ? 1 : 0)) { b.shown--; setLeft(b.n - b.shown); tell(b.win, { t: "anim", shown: b.shown, play: false }); toAud({ t: "anim", shown: b.shown, play: false }); return true; }
		return false;
	};
	// 전환이 끝나면 앞 쪽을 걷는다. 미리 보기면 잠깐 보인 뒤 닫는다
	useEffect(() => {
		// 새 쪽이 다 그려진 뒤에 전환을 시작하므로 시간도 그때부터 잰다 (형태 변환은 두 창을 맞춘 뒤 run 이 선다)
		if (!anim || (waiting && !morphOn) || (morphOn && !morph.run)) return;
		const id = setTimeout(() => { setAnim(null); setZoomIn(null); if (preview) setShow(false); }, (zoomIn ? zoomIn.dur : tr?.dur ?? 0) * 1000 + (preview ? 600 : 60));
		return () => clearTimeout(id);
	}, [anim, morph.run, waiting]);
	useEffect(() => {
		const r = () => setBox({ w: innerWidth, h: innerHeight });
		addEventListener("resize", r);
		return () => removeEventListener("resize", r);
	}, []);
	const n = deck?.slides.length || 0;
	const close = () => {
		setShow(false);
		if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
	};
	// PowerPoint 처럼 마지막 쪽 다음은 검은 「끝」 화면, 그다음에 닫는다. 도는 쪽은 쇼 차례(showOrder — 숨긴 슬라이드 · 범위 · 쇼 재구성)를 따른다.
	// 「Esc 키를 누를 때까지 계속 실행」 · 키오스크면 끝 다음에 첫 쪽으로
	const go = (d: number) => {
		const st = useDeck.getState();
		if (ended) { if (d > 0) close(); else setEnded(false); return; }
		if (stepAnim(d)) return;
		// 확대해 들어간 쪽 · 구역을 다 보았다 — 미리 보기가 있던 쪽으로 돌아간다 (PowerPoint 「확대/축소로 돌아가기」)
		const zb = zoomBack.current;
		if (d > 0 && zb && st.current >= zb.until) { zoomBack.current = null; st.setCurrent(zb.to); return; }
		if (!st.deck) return;
		const order = showOrder(st.deck, useView.getState().custom);
		const pos = order.indexOf(st.current);
		const next = pos >= 0 ? order[pos + d] : d > 0 ? order.find((i) => i > st.current) : [...order].reverse().find((i) => i < st.current);
		if (next != null) return st.setCurrent(next);
		if (d > 0) {
			const s = st.deck.show;
			if (s?.loop || s?.type === "kiosk") return st.setCurrent(order[0] ?? 0);
			setEnded(true);
		}
	};
	// 키는 쇼가 떠 있는 동안 한 번만 붙인다. 의존성이 없으면 발표자 시계(1초) · 쪽 넘김마다 캡처 리스너를 떼었다 다시 붙였다.
	// 넘기기 · 닫기는 ref 로 최신을 본다 — 리스너를 다시 달지 않아도 지금 쪽 · 끝 화면을 따른다
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			const st = useDeck.getState();
			const len = st.deck?.slides.length || 0;
			const tl = useShowTools.getState();
			const previewNow = useView.getState().preview;
			const done = () => { e.preventDefault(); e.stopImmediatePropagation(); };
			// 모든 슬라이드 보기가 열려 있으면 그 창의 키만 — Esc · G 로 닫는다
			if (tl.grid) { if (["Escape", "g", "G", "-"].includes(e.key)) tl.set({ grid: false }); return done(); }
			// 대화형 자동 진행(키오스크) — 키로 넘기지 않는다. Esc 만 쇼를 끝낸다 (PowerPoint 와 같다). 쇼를 연 뒤의 설정을 본다
			if (useDeck.getState().deck?.show?.type === "kiosk" && e.key !== "Escape") return done();
			const act = previewNow ? null : showKeyAction(e);
			if (act) {
				if (act.a === "tool") tl.set({ tool: act.tool, laser: null, zoom: null });
				else if (act.a === "clearInk") clearInk();
				else if (act.a === "screen") tl.set({ screen: tl.screen === act.v ? null : act.v });
				else if (act.a === "grid") tl.set({ grid: true });
				else if (act.a === "inkVisible") tl.set({ inkOn: !tl.inkOn });
				else if (act.a === "hideUi") tl.set({ uiOn: !tl.uiOn });
				typed.current = "";
				return done();
			}
			// 검은 · 흰 화면에서 다른 키를 누르면 쪽으로 돌아오고 그 키를 마저 한다 (Esc 는 돌아오기만)
			if (tl.screen) { tl.set({ screen: null }); if (e.key === "Escape") return done(); }
			// Esc 는 먼저 확대 · 펜을 내려놓는다 — 쇼는 그다음 Esc 로 끝난다 (PowerPoint 와 같다)
			if (e.key === "Escape" && (tl.zoom || tl.tool !== "arrow")) { tl.set({ zoom: null, tool: "arrow", laser: null }); return done(); }
			if (/^\d$/.test(e.key)) { typed.current += e.key; }
			else if (e.key === "Enter" && typed.current) { setEnded(false); st.setCurrent(+typed.current - 1); typed.current = ""; }
			else if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"].includes(e.key)) goRef.current(1);
			else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"].includes(e.key)) goRef.current(-1);
			else if (e.key === "Home") { setEnded(false); st.setCurrent(0); }
			else if (e.key === "End") { setEnded(false); st.setCurrent(len - 1); }
			else if (e.key === "Escape") closeRef.current();
			else return;
			if (!/^\d$/.test(e.key)) typed.current = "";
			e.preventDefault();
			e.stopImmediatePropagation();
		};
		addEventListener("keydown", k, true);
		return () => removeEventListener("keydown", k, true);
	}, []);
	useEffect(() => {
		if (preview) return;
		useShowTools.getState().start(useDeck.getState().deck?.show?.penColor);
		reh.current = { times: {}, at: Date.now(), paused: 0, total: 0 };
		return () => {
			useShowTools.getState().finish();
			// 예행 연습을 마쳤다 — 지금 쪽의 시간까지 넣고 새 시간을 저장할지 묻는다 (RehearseKeep)
			if (useView.getState().rehearse) {
				const st = useDeck.getState();
				rehLeave(st.deck?.slides[st.current]?.id);
				useShowSetup.getState().set({ rehearseAsk: { total: reh.current.total, times: { ...reh.current.times } } });
				useView.setState({ rehearse: false });
			}
			useView.setState({ custom: null });
		};
	}, []);
	// 쇼 도구 중 화면이 쓰는 것만 고른다. 레이저 자리는 매 이동마다 바뀌므로 여기 넣지 않는다 — 넣으면 슬라이드 창까지 다시 그린다
	const slideId = slide?.id;
	const zoom = useShowTools((s) => s.zoom);
	const tool = useShowTools((s) => s.tool);
	const screen = useShowTools((s) => s.screen);
	const inkOn = useShowTools((s) => s.inkOn);
	const inkNow = useShowTools((s) => (slideId ? s.ink[slideId] : undefined));
	useEffect(() => { toAud({ t: "tools", strokes: inkNow || [], on: inkOn, screen, zoom }); }, [slideId, inkNow, inkOn, screen, zoom]);
	const onInk = (_: Stroke[], laser: [number, number] | null) => toAud({ t: "laser", p: laser });
	// 전체 화면을 Esc 로 웹뷰가 먼저 풀면 쇼도 닫는다
	useEffect(() => {
		// 읽기용 보기는 처음부터 전체 화면이 아니다 — 전체 화면이 풀렸다는 알림으로 닫지 않는다
		const f = () => { if (!document.fullscreenElement && !useView.getState().reading) setShow(false); };
		document.addEventListener("fullscreenchange", f);
		return () => document.removeEventListener("fullscreenchange", f);
	}, []);
	// 다음 시간 후 — 전환이 끝나고 그 초가 지나면 넘긴다. 누르면 먼저 넘어간다.
	// 기간이 바뀌면 타이머를 다시 건다. 넘기기는 ref — 초마다 쇼를 다시 그리지 않아도 최신 go 를 부른다
	useEffect(() => {
		if (ended || preview || tr?.after == null || rehearse || (setup.manual && !kiosk)) return;
		const id = setTimeout(() => goRef.current(1), (tr.dur + tr.after) * 1000);
		return () => clearTimeout(id);
	}, [current, ended, preview, tr?.dur, tr?.after, rehearse, setup.manual, kiosk]);
	// 끝 화면도 보는 사람 화면에
	useEffect(() => { toAud({ t: "ended", on: ended }); }, [ended]);
	goRef.current = go;
	closeRef.current = close;
	// 휠은 무대와 같이 모아서 한 쪽씩 — 터치패드 한 번 밀기 · 고해상도 휠이 사건을 수십 개 보낸다
	const wheel = useWheelNav(go);
	// 링크 · 동작 설정 (2026.12.01) — 쪽 창은 덮개 밑이라 누름이 닿지 않는다. 누른 자리를 쪽 좌표로 바꿔 쪽 창에 묻고(rt.js linkAt),
	// 링크면 따라가고 아니면 다음으로. 마우스를 올리면 링크 위에서 손가락 커서 · 「마우스를 위로 가져갈 때」 동작
	const sheetRef = useRef<HTMLDivElement | null>(null);
	const [onLink, setOnLink] = useState(false);
	// 라이브 요소 (2026.12.02) — 쪽 창은 덮개 밑이라 누름이 닿지 않는다. 덮개에 라이브 요소 자리만 구멍을 내어 쇼에서도 장면을 누르고 끈다.
	// 그 안에서 친 쪽 넘김 키는 라이브 문서 → 쪽 창(rt.js) → 여기로 올라온다. 나머지 자리는 지금처럼 누르면 다음 쪽
	const [holes, setHoles] = useState<Hole[]>([]);
	useEffect(() => setHoles([]), [slide?.id]);
	useEffect(() => onFrame((m, src) => {
		if (m.t === "key" && typeof m.key === "string" && src && src === build.current.win) dispatchEvent(new KeyboardEvent("keydown", { key: m.key, shiftKey: !!m.shift }));
	}), []);
	const hover = useRef({ at: 0, href: null as string | null });
	const linkAt = async (cx: number, cy: number, over = false): Promise<{ href: string | null; any: boolean; zoom?: Zoom | null } | null> => {
		const win = build.current.win, el = sheetRef.current, d = useDeck.getState().deck;
		if (!win || !el || !d || ended) return null;
		// 쇼 확대(돋보기) 중이면 쪽이 커져 있다 — 확대 판 안 덮개의 그려진 크기로 잰다
		const r = (el.querySelector(".show-cover") ?? el).getBoundingClientRect(), k = r.width / slideSize(d, d.slides[useDeck.getState().current]).w;
		if (cx < r.left || cy < r.top || cx > r.right || cy > r.bottom) return null;
		try { return await ask(win, { t: "linkAt", x: (cx - r.left) / k, y: (cy - r.top) / k, hover: over }, 400); } catch { return null; }
	};
	const follow = (href: string, zoom?: Zoom | null) => {
		const t = parseLink(href);
		if (!t) return false;
		if (t.kind === "url") { void openUrl(t.url).catch(() => { window.open(t.url, "_blank", "noopener"); }); return true; }
		const st = useDeck.getState();
		const slides = st.deck?.slides || [];
		const i = linkIndex(t, st.current, slides);
		if (i < 0) return false;
		if (zoom && i !== st.current) {
			zoomNext.current = { x: zoom.x, y: zoom.y, w: zoom.w, dur: zoom.dur || ZOOM_SEC };
			zoomBack.current = zoom.ret ? { to: st.current, from: i, until: zoomUntil(zoom.kind, i, slides, st.deck?.sections) } : null;
		}
		setEnded(false);
		st.setCurrent(i);
		return true;
	};
	/** 트리거 (2026.12.01) — 누른 자리가 트리거 개체면 그 효과만 돌리고 쪽은 넘기지 않는다 (PowerPoint 와 같다). 보는 사람 화면도 같은 자리를 누른다 */
	const triggerAt = async (cx: number, cy: number) => {
		const win = build.current.win, el = sheetRef.current, d = useDeck.getState().deck;
		if (!win || !el || !d || ended) return false;
		const r = (el.querySelector(".show-cover") ?? el).getBoundingClientRect(), k = r.width / slideSize(d, d.slides[useDeck.getState().current]).w;
		if (cx < r.left || cy < r.top || cx > r.right || cy > r.bottom) return false;
		const x = (cx - r.left) / k, y = (cy - r.top) / k;
		const res = await ask<{ hit: boolean }>(win, { t: "triggerAt", x, y }, 400).catch(() => null);
		if (res?.hit) toAud({ t: "trig", x, y });
		return !!res?.hit;
	};
	const click = async (e: React.MouseEvent) => {
		const at = await linkAt(e.clientX, e.clientY);
		if (at?.href && follow(at.href, at.zoom)) return;
		if (await triggerAt(e.clientX, e.clientY)) return;
		// 대화형 자동 진행(키오스크)은 링크 · 동작 · 트리거만 — 누르기로 쪽을 넘기지 않는다 (PowerPoint 와 같다)
		if (kiosk) return;
		// 「마우스를 클릭할 때」를 끈 쪽은 클릭 애니메이션만 돌리고 쪽은 넘기지 않는다 (키보드 · 다음 시간 후로 넘긴다)
		if (!ended && slide?.transition?.noClick) return void stepAnim(1);
		go(1);
	};
	const move = (e: React.MouseEvent) => {
		const now = performance.now();
		if (now - hover.current.at < 120) return;
		hover.current.at = now;
		void linkAt(e.clientX, e.clientY, true).then((at) => {
			setOnLink(!!at?.any);
			// 같은 동작 위에 머무는 동안 다시 하지 않는다 — 벗어났다가 다시 올리면 한다
			if (at?.href && at.href !== hover.current.href) { hover.current.href = at.href; follow(at.href); }
			else if (!at?.href) hover.current.href = null;
		});
	};
	if (!deck || !n || !slide) return null;
	// 발표자 보기 — 왼쪽 62% 에 지금 쪽, 오른쪽에 다음 쪽 · 메모. 위 · 아래 띠의 높이
	const HEAD = 48, FOOT = 52, PAD = 16;
	// 읽기용 보기는 아래 상태 줄(32px) 자리를 비운다
	const BAR = 32;
	const reading = readingOn && !presenter;
	const area = presenter ? { x: PAD, y: HEAD + PAD, w: box.w * 0.62 - PAD * 1.5, h: box.h - HEAD - FOOT - PAD * 2 } : reading ? { x: 0, y: 0, w: box.w, h: box.h - BAR } : { x: 0, y: 0, w: box.w, h: box.h };
	// 지금 쪽의 크기 (2026.12.04 쪽마다 다른 크기)
	const size = slideSize(deck, slide);
	const s = Math.min(area.w / size.w, area.h / size.h);
	const w = size.w * s, h = size.h * s;
	// 확대 — 누른 곳을 두 배로 (그 점이 제자리에 남는다)
	const zoomStyle: React.CSSProperties | undefined = zoom ? { transformOrigin: `${(zoom[0] / size.w) * 100}% ${(zoom[1] / size.h) * 100}%`, transform: "scale(2)" } : undefined;
	const sheet = ended
		? <div className="show-end">{t("showEnd")}</div>
		: <div ref={sheetRef} className={"show-sheet" + (onLink ? " on-link" : "") + (waiting && anim && !morphOn ? " tr-wait" : "")} style={{ width: w, height: h, left: area.x + (area.w - w) / 2, top: area.y + (presenter ? 0 : (area.h - h) / 2), ...(anim && tr ? { "--tr": `${tr.dur}s` } as React.CSSProperties : {}) }}
				onClick={presenter ? (e) => { if (useShowTools.getState().tool === "arrow") void click(e); } : undefined} onMouseMove={move}>
				<div className="show-zoom" style={zoomStyle}>
					{/* 앞 쪽과 들어오는 쪽을 같은 목록에 key 로 둔다 — 넘길 때 앞 쪽의 슬라이드 창을 다시 띄우지 않는다 */}
					{/* 전환 중에 뒤로 오면 한 렌더 동안 앞 쪽이 지금 쪽과 같은 객체다. 자리로 가려 같은 key 가 둘 서지 않게 한다 (둘이면 옛 층이 걷히지 않고 남았다 · 2026.12.03) */}
					{[anim?.from ?? (waiting ? ready : null), slide].filter((x, i): x is SlideRef => !!x && (i === 1 || x.id !== slide.id)).map((r) => (
						<div key={r.id} className={"show-layer" + (zoomIn ? (r === slide ? " zoom-in" : "") : anim && tr ? trClass(tr, r === slide, !!anim.from, morph.run) : "") + (r === slide && waiting && !anim ? " show-wait" : "")}
							style={zoomIn && r === slide ? { "--zx": `${(zoomIn.x * w) / size.w}px`, "--zy": `${(zoomIn.y * h) / size.h}px`, "--zk": zoomIn.w / size.w, animationDuration: `${zoomIn.dur}s` } as React.CSSProperties : undefined}>
							<SlideFrame file={r.file} rev={rev[r.id] || 0} w={slideSize(deck, r).w} h={slideSize(deck, r).h} width={r === slide ? w : slideSize(deck, r).w * Math.min(w / slideSize(deck, r).w, h / slideSize(deck, r).h)}
								onPlay={preview ? undefined : (win) => void onPlay(win, r.id)} onView={preview ? (win) => morph.register(r.id, win) : undefined} />
						</div>
					))}
					{/* 슬라이드 창이 누름 · 키를 가져가지 않게 덮는다 */}
					<div className="show-cover" style={holes.length ? { clipPath: holePath(w, h, holes, w / size.w) } : undefined} />
					{!preview && <InkLayer slideId={slide.id} w={size.w} h={size.h} laserColor={deck.show?.laserColor} onChange={onInk} />}
				</div>
				{presenter && <ShowScreen />}
			</div>;
	const pick = (i: number) => { setEnded(false); useDeck.getState().setCurrent(i); };
	if (presenter) {
		// 다음에 나올 쪽 — 숨긴 슬라이드는 건너뛴다. 이 쪽에 클릭(애니메이션)이 남았으면 이름표가 그 수를 알린다 — 빈 칸보다 다음 쪽이 낫다
		const order = showOrder(deck, custom);
		const next = deck.slides[order[order.indexOf(current) + 1] ?? (setup.loop ? order[0] : -1)];
		const sideX = area.x + area.w + PAD, sideW = box.w - sideX - PAD;
		const ns = next ? slideSize(deck, next) : size;
		const nw = Math.max(0, Math.min(sideW, (area.h * 0.42 * ns.w) / ns.h));
		return (
			<div className="show presenter" role="dialog" aria-label={t("pvTitle")} tabIndex={-1} ref={(d) => d?.focus()}
				onContextMenu={(e) => { e.preventDefault(); go(-1); }} onWheel={(e) => wheel(e.deltaY, e.deltaMode)}>
				<div className="pv-head" style={{ height: HEAD }}>
					<PresenterClock />
					<span className="pv-no mono" aria-live="polite">{t("slideOf").replace("{n}", String(current + 1)).replace("{m}", String(n))}</span>
					<button className="pv-end" onClick={close}>{t("pvEnd")}</button>
				</div>
				{sheet}
				<div className="pv-side" style={{ left: sideX, top: area.y, width: sideW, bottom: FOOT }}>
					<div className="pv-lbl">{left > 0 ? t("pvClicksLeft").replace("{n}", String(left)) : t("pvNext")}</div>
					<div className="pv-next" style={{ width: nw, height: (nw * ns.h) / ns.w }}>
						{!next || ended
							? <div className="pv-none">{t("showEnd")}</div>
							: <SlideFrame quiet key={next.id} file={next.file} rev={rev[next.id] || 0} w={ns.w} h={ns.h} width={nw} />}
					</div>
					<div className="pv-lbl">{t("notes")}</div>
					<div className="pv-notes" style={{ fontSize: noteSize }}>{slide.notes?.trim() || <span className="dim">{t("pvNoNotes")}</span>}</div>
				</div>
				<div className="pv-foot" style={{ height: FOOT }}>
					<ShowToolbar go={go} close={close} />
					<i className="sep" />
					<button onClick={() => setNoteSize((x) => Math.max(12, x - 2))} title={t("pvSmaller")} aria-label={t("pvSmaller")}><span className="glyph">가</span><Ico d="M4 8h8" /></button>
					<button onClick={() => setNoteSize((x) => Math.min(48, x + 2))} title={t("pvBigger")} aria-label={t("pvBigger")}><span className="glyph">가</span><Ico d="M4 8h8M8 4v8" /></button>
				</div>
				<ShowGrid onPick={pick} />
			</div>
		);
	}
	return (
		<div className={"show" + (tool !== "arrow" ? " tooling" : "")} role="dialog" aria-label={t("slideShow")} tabIndex={-1} ref={(d) => d?.focus()}
			onClick={(e) => { if (screen) useShowTools.getState().set({ screen: null }); else if (tool === "arrow") void click(e); }}
			onContextMenu={(e) => { e.preventDefault(); if (tool === "arrow" && !screen && !kiosk) go(-1); }}
			onWheel={(e) => { if (!kiosk) wheel(e.deltaY, e.deltaMode); }}>
			{rehearse && !preview && (
				<RehearseBar slideAt={() => rehNow() / 1000} totalAt={() => reh.current.total + rehNow() / 1000} paused={rehPaused}
					onNext={() => go(1)}
					onRepeat={() => { reh.current.at = Date.now(); if (reh.current.paused) reh.current.paused = Date.now(); }}
					onPause={() => {
						const r = reh.current;
						if (r.paused) { r.at += Date.now() - r.paused; r.paused = 0; setRehPaused(false); }
						else { r.paused = Date.now(); setRehPaused(true); }
					}} />
			)}
			{sheet}
			{reading
				? <div className="read-bar" style={{ height: BAR }} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
					<span className="mono">{t("slideOf").replace("{n}", String(current + 1)).replace("{m}", String(n))}</span>
					<span className="grow" />
					<button onClick={() => go(-1)} title={t("pvPrev")} aria-label={t("pvPrev")}><Ico d="M10 3.5L5.5 8l4.5 4.5" /></button>
					<button onClick={() => go(1)} title={t("pvNextBtn")} aria-label={t("pvNextBtn")}><Ico d="M6 3.5L10.5 8 6 12.5" /></button>
					<button onClick={close} title={`${t("rbNormal")} (Esc)`}>{t("rbNormal")}</button>
				</div>
				: <span className="show-no mono" aria-live="polite">{ended ? "" : `${current + 1} / ${n}`}</span>}
			{/* 읽기용 보기는 아래 상태 줄이 그 자리다 — 쇼 도구 띠는 쇼에서만 */}
			{!preview && !reading && !kiosk && <ShowToolbar go={go} close={close} faint />}
			<ShowScreen />
			<ShowGrid onPick={pick} />
		</div>
	);
}

/** 경과 시간 · 지금 시각 · 멈춤. 쇼 전체와 떨어져 1초마다 이 칸만 다시 그린다 — 시계 틱이 슬라이드 창까지 다시 그리지 않게 */
function PresenterClock() {
	const t = useT();
	const clock = useClock(true);
	return (
		<>
			<span className="pv-time mono" title={t("pvElapsed")}>{clock.text}</span>
			<button onClick={clock.toggle} title={clock.paused ? t("pvResume") : t("pvPause")} aria-label={clock.paused ? t("pvResume") : t("pvPause")}>
				<Ico d={clock.paused ? "M5 3.5l7 4.5-7 4.5z" : "M5.5 3.5v9M10.5 3.5v9"} />
			</button>
			<button onClick={clock.reset} title={t("pvReset")} aria-label={t("pvReset")}><Ico d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 3v2.5H6" /></button>
			<span className="pv-now mono">{clock.now}</span>
		</>
	);
}

/** 발표자 보기의 시계 — 경과 시간(쇼를 연 때부터 · 멈춘 동안 빼고) · 지금 시각. 발표자 보기일 때만 1초마다 다시 그린다 */
function useClock(on: boolean) {
	const [, tick] = useState(0);
	const st = useRef({ start: Date.now(), pausedAt: 0, paused: false });
	useEffect(() => {
		if (!on) return;
		const id = setInterval(() => tick((x) => x + 1), 1000);
		return () => clearInterval(id);
	}, [on]);
	const c = st.current;
	const ms = (c.paused ? c.pausedAt : Date.now()) - c.start;
	const two = (v: number) => String(v).padStart(2, "0");
	const sec = Math.floor(ms / 1000);
	const d = new Date();
	return {
		text: `${two(Math.floor(sec / 3600))}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`,
		now: `${two(d.getHours())}:${two(d.getMinutes())}`,
		paused: c.paused,
		toggle: () => {
			if (c.paused) { c.start += Date.now() - c.pausedAt; c.paused = false; }
			else { c.pausedAt = Date.now(); c.paused = true; }
			tick((x) => x + 1);
		},
		reset: () => { c.start = Date.now(); c.pausedAt = c.start; tick((x) => x + 1); },
	};
}
