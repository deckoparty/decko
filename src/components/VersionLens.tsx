// 판 비교 렌즈 — 무대 위에서 고른 판(가름선 왼쪽)과 지금(오른쪽)을 같은 자리 · 같은 크기로 겹쳐 본다. 슬라이드를 끌면 가름선이 따라온다.
// 두 쪽 모두 웹이 그린 슬라이드다 — 지난 판은 deck://<id>@<커밋>/ 에서 읽는다.
// 2026.11.24 : PowerPoint 대조 렌즈(CompareLens)를 걷고 이것으로 바꿨다. 어느 쪽이 무엇인지 헷갈리지 않게 이름표를 띠와 슬라이드 위에 크게 단다.
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useT } from "../lib/i18n";
import { useDeck } from "../lib/store";
import { SlideFrame } from "./Workspace";

export function VersionLens({ slideId, w, h, scale }: { slideId: string; w: number; h: number; scale: number }) {
	const t = useT();
	const vdiff = useDeck((s) => s.vdiff)!;
	const [split, setSplit] = useState(0.5);
	const [drag, setDrag] = useState(false);
	const past = vdiff.past.slides.find((s) => s.id === slideId);
	const move = (e: React.PointerEvent) => {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		setSplit(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
	};
	const name = `#${vdiff.base.n}`;
	if (!past) {
		// 고른 판 뒤에 생긴 쪽 — 견줄 것이 없다
		return (
			<div className="lens" style={{ width: w * scale, height: h * scale, cursor: "default" }}>
				<span className="lens-tag l">{t("vsNotInBase").replace("{v}", name)}</span>
				<span className="lens-tag r now">{t("vsNow")}</span>
			</div>
		);
	}
	return (
		<div className="lens" style={{ width: w * scale, height: h * scale }}
			onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag(true); move(e); }}
			onPointerMove={(e) => { if (drag) move(e); }}
			onPointerUp={() => setDrag(false)}
			role="slider" aria-label={`${name} · ${t("vsNow")}`} aria-valuenow={Math.round(split * 100)} tabIndex={0}
			onKeyDown={(e) => {
				if (e.key === "ArrowLeft") setSplit((v) => Math.max(0, v - 0.05));
				if (e.key === "ArrowRight") setSplit((v) => Math.min(1, v + 0.05));
			}}>
			{/* 지금은 무대가 이미 그리고 있다 — 그 위 가름선 왼쪽에만 지난 판을 덮는다 */}
			<div className="lens-past" style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }}>
				<SlideFrame quiet file={past.file} rev={0} revHash={vdiff.base.hash} w={w} h={h} width={w * scale} />
			</div>
			<div className="lens-line" style={{ left: `${split * 100}%` }} />
			<span className="lens-tag l">{name} · {vdiff.base.date.slice(5, 16)}</span>
			<span className="lens-tag r now">{t("vsNow")}</span>
		</div>
	);
}

/** 무대 위 띠 — 고른 판 · 바뀐 쪽 넘기기 · 이 쪽만 되돌리기 · 판 언급 · 닫기. 빠진 쪽이 있으면 아래 줄에 되살리기.
 *  빠진 쪽은 「그 판 뒤에 지운 쪽」이 아니라 「그 판에는 있고 지금은 없는 쪽」이다 — 가져온 PPTX 의 견본 쪽처럼 손으로 지운 적 없는 쪽도 든다 */
export function VersionBar({ slideId }: { slideId: string }) {
	const t = useT();
	const vdiff = useDeck((s) => s.vdiff)!;
	const versions = useDeck((s) => s.versions);
	const deck = useDeck((s) => s.deck)!;
	const current = useDeck((s) => s.current);
	const running = useDeck((s) => !!s.running || !!s.busy);
	const { startCompare, closeCompare, restoreSlide, mentionVersion, setCurrent } = useDeck.getState();
	const name = `#${vdiff.base.n}`;
	const state = vdiff.slides[slideId];
	const changed = deck.slides.map((s, i) => (vdiff.slides[s.id] ? i : -1)).filter((i) => i >= 0);
	const prev = [...changed].reverse().find((i) => i < current);
	const next = changed.find((i) => i > current);
	return (
		<>
			<div className="past vbar" role="status">
				<select value={vdiff.base.hash} onChange={(e) => { const c = versions.find((v) => v.hash === e.target.value); if (c) startCompare(c); }} aria-label={t("vsBase")} title={vdiff.base.subject}>
					{versions.slice(1).map((c) => <option key={c.hash} value={c.hash}>#{c.n} · {c.subject.slice(0, 40)}</option>)}
				</select>
				<span className="dim">↔ <b>{t("vsNow")}</b></span>
				<span>{t("vsChanged")} <b className="mono">{changed.length}</b>{vdiff.theme ? ` · ${t("vsTheme")}` : ""}</span>
				<span className="nav">
					<button onClick={() => prev != null && setCurrent(prev)} disabled={prev == null} aria-label={t("vsPrev")} title={t("vsPrev")}>◀</button>
					<button onClick={() => next != null && setCurrent(next)} disabled={next == null} aria-label={t("vsNext")} title={t("vsNext")}>▶</button>
				</span>
				<button className="primary" onClick={() => restoreSlide(slideId)} disabled={running || state !== "changed"}
					title={state === "added" ? t("vsNotInBase").replace("{v}", name) : !state ? t("vsSame") : ""}>
					{t("vsRestoreSlide").replace("{v}", name)}
				</button>
				<button onClick={() => mentionVersion(vdiff.base.n)} title={t("mentionVersionHint")}>@{name}</button>
				<button onClick={closeCompare} title="Esc">{t("close")}</button>
			</div>
			{vdiff.removed.length > 0 && <RemovedList />}
		</>
	);
}

/** 빠진 쪽 목록을 폈는가 — Esc 가 비교를 닫기 전에 목록부터 접게 밖에서도 본다 */
const useRemovedOpen = create<{ open: boolean }>(() => ({ open: false }));
/** 펴 둔 빠진 쪽 목록을 접는다. 접었으면 true — Esc 는 그때 비교를 닫지 않는다 (Workspace escKey) */
export function foldRemoved() {
	if (!useRemovedOpen.getState().open) return false;
	useRemovedOpen.setState({ open: false });
	return true;
}

/** 고른 판에는 있고 지금은 없는 쪽 — 「…N장 ▾」 한 줄로 접어 두고 펴면 원래 번호 차례의 세로 목록. 번호가 있어 제목이 같은 쪽도 가린다.
 *  2026.12.03 : 띠 아래에 단추를 늘어놓았더니 템플릿 견본처럼 수십 장이면 무대를 덮었다. 장 수와 상관없이 늘 같은 꼴로 둔다 */
function RemovedList() {
	const t = useT();
	const vdiff = useDeck((s) => s.vdiff)!;
	const running = useDeck((s) => !!s.running || !!s.busy);
	const { restoreSlide } = useDeck.getState();
	const open = useRemovedOpen((s) => s.open);
	const box = useRef<HTMLDivElement>(null);
	const name = `#${vdiff.base.n}`;
	const list = vdiff.removed;
	// 목록 밖(무대 · 리본)을 누르면 접는다. 알림의 「복원 취소」는 방금 누른 것을 물리는 것이라 펴 둔 채로 둔다
	useEffect(() => {
		if (!open) return;
		const off = (e: PointerEvent) => {
			const el = e.target as Element | null;
			if (el && (box.current?.contains(el) || el.closest(".toast"))) return;
			useRemovedOpen.setState({ open: false });
		};
		document.addEventListener("pointerdown", off, true);
		return () => document.removeEventListener("pointerdown", off, true);
	}, [open]);
	// 비교를 닫으면 다음에 열 때는 접힌 채로 시작한다
	useEffect(() => () => useRemovedOpen.setState({ open: false }), []);
	const title = (r: (typeof list)[number]) => r.title || t("slideNo").replace("{n}", String(r.at + 1));
	const head = t("vsRemovedN").replace("{v}", name).replace("{n}", String(list.length));
	return (
		<div ref={box} className={"past vbar sub fold" + (open ? " open" : "")} role="status">
			<button className="fold-head" onClick={() => useRemovedOpen.setState({ open: !open })} aria-expanded={open}>
				<span>{head}</span><span className="caret" aria-hidden>{open ? "▴" : "▾"}</span>
			</button>
			{open && (
				<ul aria-label={head}>
					{list.map((r) => (
						<li key={r.id}>
							<span className="no mono">{r.at + 1}</span>
							<span className="tt" title={r.file}>{title(r)}</span>
							<button onClick={() => restoreSlide(r.id)} disabled={running}>↺ {t("vsRestoreOne")}</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
