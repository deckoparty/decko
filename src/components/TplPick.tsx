// 처음 화면의 템플릿 고르기 — 이름 목록 대신 템플릿마다 작은 표지를 그려 모양을 보고 고른다.
// 2026.11.30 : 드롭다운을 바꿨다. 「기본」 · 「산림인접건축_최종보고_v1.1_20261125」처럼 이름만으로는 어떤 모양인지 몰라 설정에 들어가 봐야 했다.
//   표지는 템플릿의 바탕 · 글자색 · 강조색 · 제목 글꼴 · 보조 색으로 그리고, 적고 있는 주제를 제목 자리에 넣는다. 만들 덱의 첫 쪽을 미리 보는 셈이다.
//   템플릿은 몇 벌 안 되므로 접지 않고 다 펼친다(라디오 · ← → 로 옮긴다). 많아지면 줄이 옆으로 흐른다.
// 2026.12.04 : 쪽 크기를 함께 고른다 (SizePick · SizeChip). 크기마다 실제 비율의 작은 사각형을 그려 견주게 하고,
//   템플릿 표지도 고른 비율로 그린다. 그 크기용 샘플(카드뉴스 · 세로)은 「샘플」로 표시해 내 템플릿 옆에 둔다 (formats.ts · presets.ts).
//   표지 제목 자리에는 요청 글 대신 덱 제목(직접 적었거나 Claude 가 제안한 것)을 넣는다. 없으면 템플릿의 견본 글
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import fontUrl from "pretendard/dist/web/variable/woff2/PretendardVariable.woff2?url";
import { coverFromLayout, escapeHtml, themeCss } from "../lib/deck";
import { api, deckUrl, join } from "../lib/api";
import { SLIDE_SANDBOX } from "../lib/frames";
import { useT } from "../lib/i18n";
import { withOld } from "../lib/legacy";
import type { Template } from "../lib/settings";
import { addTemplateFromPath, TEMPLATE_EXT } from "../lib/templates";
import { sampleText } from "../lib/presets";
import { NEW_SIZES, type SizeId, sizeOf, templateBase } from "../lib/formats";
import { styleSampleTitle } from "../lib/stylePresets";
import type { Key } from "../lib/i18n";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";

/** 표지 폭(px) — 쪽(1280)을 이만큼 줄여 그린다 */
const W = 184;
const K = W / 1280;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const face = (f: string) => `"${f}", "Pretendard Variable", "Malgun Gothic", sans-serif`;

/** 표지 상자: 폭 184 · 높이 136 안에 비율대로 (16:9 는 184×104, 1:1 은 136×136, 9:16 은 77×136) */
const BOX = { w: 184, h: 136 };
const WIDE_BOX = { w: W, h: 104 };
export function coverBox(size: { w: number; h: number }, max = BOX) {
	const r = size.w / size.h;
	const w = Math.min(max.w, max.h * r);
	return { w: Math.round(w), h: Math.round(w / r) };
}

export default function TplPick({ templates, value, def, title, used, size = { w: 1280, h: 720 }, samples, onPick, onManage }: {
	templates: Template[];
	value: string;
	/** 설정의 「새 덱」 템플릿 */
	def: string;
	/** 표지 제목 자리에 넣을 글 — 적고 있는 주제 */
	title: string;
	/** 템플릿 id → 그 템플릿을 쓰는 덱 수 */
	used: Map<string, number>;
	/** 만들 쪽 크기: 표지를 이 비율로 그린다 */
	size?: { w: number; h: number };
	/** 아직 들이지 않은 샘플 id: 「샘플」로 표시한다. 고르고 만들면 그때 내 템플릿으로 들어간다 (Home.tsx Composer go) */
	samples?: Set<string>;
	onPick: (id: string) => void;
	onManage?: () => void;
}) {
	const t = useT();
	const lang = useSettings((x) => x.s.lang);
	const add = async () => {
		const p = await open({ filters: [{ name: t("templates"), extensions: withOld([TEMPLATE_EXT, "pptx", "potx"]) }] });
		if (typeof p !== "string") return;
		const { notify } = useDeck.getState();
		try { const n = await addTemplateFromPath(p); onPick(n.id); notify(`${t("tplAdded")} · ${n.name}`); }
		catch (e) { notify(String(e), "err"); }
	};
	const box = coverBox(size);
	const row = useRef<HTMLDivElement>(null);
	const [scroll, setScroll] = useState({ prev: false, next: false });
	const syncScroll = (el: HTMLDivElement) => {
		const prev = el.scrollLeft > 1, next = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
		setScroll((s) => s.prev === prev && s.next === next ? s : { prev, next });
	};
	useLayoutEffect(() => {
		const el = row.current!;
		const ro = new ResizeObserver(() => syncScroll(el));
		ro.observe(el);
		syncScroll(el);
		return () => ro.disconnect();
	}, [templates.length, box.w]);
	const browse = (direction: -1 | 1) => {
		const el = row.current!;
		const stride = Math.max(112, box.w) + 16;
		el.scrollBy({ left: direction * stride * Math.max(1, Math.floor(el.clientWidth / stride)) });
	};
	return (
		<div className="tpl-pick">
			<div className="tpl-head">
				<span id="tpl-pick-k">{t("templatePick")}</span>
				{onManage && <button onClick={onManage}>{t("tplManage")}</button>}
				{(scroll.prev || scroll.next) && <div className="tpl-nav">
					{([-1, 1] as const).map((dir) => {
						const label = t(dir === -1 ? "tplBrowsePrev" : "tplBrowseNext");
						const available = dir === -1 ? scroll.prev : scroll.next;
						return <button key={dir} onClick={() => available && browse(dir)} aria-disabled={!available}
							aria-label={label} title={label} aria-controls="tpl-covers">
							<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d={dir === -1 ? "M9 3 5 7l4 4" : "m5 3 4 4-4 4"} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
						</button>;
					})}
				</div>}
			</div>
			<div className="tpl-row" id="tpl-covers" role="radiogroup" aria-labelledby="tpl-pick-k" ref={row} onScroll={(e) => syncScroll(e.currentTarget)}>
				{templates.map((x) => {
					const n = used.get(x.id) || 0;
					const meta = [samples?.has(x.id) ? t("tplSample") : "", x.id === def ? t("tplIsDefault") : "", n ? t("tplUsedN").replace("{n}", String(n)) : ""].filter(Boolean).join(" · ");
					return (
						<label key={x.id} className={"tpl-tile" + (x.id === value ? " on" : "")} style={{ width: Math.max(112, box.w) }} title={x.from ? `${x.name}\n${t("tplFrom")} ${x.from}` : x.name}>
							<input type="radio" name="tpl-pick" value={x.id} checked={x.id === value} onChange={() => onPick(x.id)} />
							<Cover tpl={x} title={title || styleSampleTitle(x.id, lang) || sampleText(x.id, lang)?.title || t("tplSampleTitle")} box={box} />
							<span className="nm">{x.name || t("untitled")}</span>
							{meta && <span className="meta">{meta}</span>}
						</label>
					);
				})}
				<button className="tpl-tile add" onClick={add} title={t("tplDropHint")} style={{ width: Math.max(112, box.w) }}>
					<span className="cover" style={{ width: box.w, height: box.h }}>+</span>
					<span className="nm">{t("tplFromFile")}</span>
					<span className="meta">PPTX · POTX · CTPL</span>
				</button>
			</div>
		</div>
	);
}

/** 주제 줄 안의 템플릿 칩 — 접혀 있어도 지금 고른 템플릿이 무엇인지(작은 표지 · 이름) 읽히고, 누르면 표지 줄을 펴고 접는다 */
export function TplChip({ tpl, open, onToggle }: { tpl: Template; open: boolean; onToggle: () => void }) {
	const t = useT();
	return (
		<button className={"tpl-chip" + (open ? " on" : "")} onClick={onToggle} aria-expanded={open} aria-controls="tpl-fold"
			aria-label={`${t("templatePick")}: ${tpl.name}`} title={`${t("templatePick")}: ${tpl.name}`}>
			<span className="mini" style={{ background: tpl.paper }}><i style={{ background: tpl.accent }} /><i style={{ background: tpl.ink }} /></span>
			<span className="nm">{tpl.name || t("untitled")}</span>
			<svg className="caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
		</button>
	);
}

/** 주제 줄 안의 크기 칩: 고른 크기의 비율 사각형과 비율 이름. 누르면 템플릿 칩과 같은 펼침(크기 · 템플릿)을 연다 */
export function SizeChip({ size, open, onToggle }: { size: { id: SizeId; w: number; h: number }; open: boolean; onToggle: () => void }) {
	const t = useT();
	const name = t(`szn_${size.id}` as Key);
	// 18×14 칸에 비율대로 (coverBox). 전에는 정사각이 18×18 로 칸보다 컸다
	const { w, h } = coverBox(size, { w: 18, h: 14 });
	return (
		<button className={"tpl-chip size-chip" + (open ? " on" : "")} onClick={onToggle} aria-expanded={open} aria-controls="tpl-fold"
			aria-label={`${t("newSize")}: ${name}`} title={`${t("newSize")}: ${name} · ${size.w}×${size.h}px`}>
			<span className="shape" aria-hidden><i style={{ width: w, height: h }} /></span>
			<span className="nm">{t(`szr_${size.id}` as Key)}</span>
			<svg className="caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
		</button>
	);
}

/** 크기 고르기: 크기마다 실제 비율의 사각형 · 이름 · 쓰임 한 줄. 몇 가지뿐이라 다 펼쳐 두고 라디오로 고른다(← → 로 옮긴다) */
export function SizePick({ value, onPick, sizes = NEW_SIZES }: { value: SizeId; onPick: (id: SizeId) => void; sizes?: SizeId[] }) {
	const t = useT();
	return (
		<div className="size-pick">
			<div className="tpl-head"><span id="size-pick-k">{t("newSize")}</span></div>
			<div className="size-row" role="radiogroup" aria-labelledby="size-pick-k">
				{sizes.map((id) => {
					const s = sizeOf(id), { w, h } = coverBox(s, { w: 40, h: 34 });
					return (
						<label key={id} className={"size-tile" + (id === value ? " on" : "")} title={`${s.w}×${s.h}px`}>
							<input type="radio" name="size-pick" value={id} checked={id === value} onChange={() => onPick(id)} />
							<span className="shape" aria-hidden><i style={{ width: w, height: h }} /></span>
							<span className="txt">
								<b>{t(`szn_${id}` as Key)}</b>
								<span>{t(`szr_${id}` as Key)} · {t(`szu_${id}` as Key)}</span>
							</span>
						</label>
					);
				})}
			</div>
		</div>
	);
}

/** 템플릿 한 벌의 표지 (처음 화면 · 설정 › 템플릿 갤러리) — 강조 막대 · 제목(제목 글꼴) · 부제 자리에 본문 글꼴 이름 · 보조 색 점 */
/** 원본 그대로 들인 PPTX 템플릿의 첫 쪽 — 들일 때 풀어 둔 장표 폴더(templates/<id>)를 처음 화면 카드처럼 잠깐 열어 그린다 (2026.12.03).
 *  색 · 글꼴만 그린 표지는 원본과 딴판이었다. 폴더가 없으면(옛 꼴) onFail 로 보통 표지를 쓰게 한다 */
export function OrigThumb({ rel, onFail }: { rel: string; onFail: () => void }) {
	const ref = useRef<HTMLSpanElement>(null);
	const [w, setW] = useState(0);
	const [src, setSrc] = useState<{ url: string; size: { w: number; h: number } } | null>(null);
	useLayoutEffect(() => {
		const el = ref.current!;
		const ro = new ResizeObserver(() => setW(el.clientWidth));
		ro.observe(el);
		return () => ro.disconnect();
	}, []);
	useEffect(() => {
		let gone = false;
		(async () => {
			const dir = join((await api.paths()).data, ...rel.split("/").slice(0, 2));
			const d = JSON.parse(await api.readText(dir, "deck.json"));
			const first = d?.slides?.[0]?.file;
			if (!first) throw new Error("no slide");
			// deck:// 은 열어 둔 프로젝트만 내준다 — 잠깐 열어 id 만 받고 감시는 바로 끈다 (Library DeckThumb 와 같다)
			const id = await api.open(dir);
			api.close(id).catch(() => {});
			if (!gone) setSrc({ url: deckUrl(id, first), size: d.size || { w: 1280, h: 720 } });
		})().catch(() => { if (!gone) onFail(); });
		return () => { gone = true; };
	}, [rel]);
	const h = (w * 9) / 16;
	const k = src ? Math.min(w / src.size.w, h / src.size.h) : 0;
	return (
		<span className="orig-thumb" ref={ref}>
			{src && w > 0 && <iframe src={src.url} sandbox={SLIDE_SANDBOX} title="" tabIndex={-1} width={src.size.w} height={src.size.h}
				style={{ transform: `translate(${(w - src.size.w * k) / 2}px, ${(h - src.size.h * k) / 2}px) scale(${k})` }} />}
		</span>
	);
}

function LayoutCover({ tpl, title, box = coverBox(templateBase(tpl), WIDE_BOX) }: { tpl: Template; title: string; box?: { w: number; h: number } }) {
	const page = templateBase(tpl);
	const k = Math.min(box.w / page.w, box.h / page.h);
	const font = new URL(fontUrl, location.href).href;
	const css = themeCss(tpl, page).replace(`url("assets/fonts/PretendardVariable.woff2")`, `url("${font}")`);
	// 템플릿 HTML은 미리보기에서 스크립트나 외부 파일을 열지 않는다.
	const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src ${font}`;
	const head = title.length > 44 ? `${title.slice(0, 43)}…` : title;
	const doc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${escapeHtml(policy)}"><style>${css}\nbody{overflow:hidden}[data-ph]{overflow:hidden}</style>${coverFromLayout(tpl.layouts!.title!, head)}`;
	return <span className="cover orig" aria-hidden style={{ width: box.w, height: box.h, aspectRatio: "auto", background: tpl.paper }}>
		<iframe sandbox="" title="" tabIndex={-1} loading="lazy" width={page.w} height={page.h} srcDoc={doc}
			style={{ border: 0, position: "absolute", inset: 0, pointerEvents: "none", transformOrigin: "top left", transform: `translate(${(box.w - page.w * k) / 2}px, ${(box.h - page.h * k) / 2}px) scale(${k})` }} />
	</span>;
}

/** box 를 주면 그 크기로 그린다 (처음 화면 · 고른 쪽 크기의 비율). 없으면 서식의 16:9 상자.
 *  크기를 정한 템플릿(카드뉴스 · 세로)은 글자 · 여백을 그 쪽의 짧은 변 기준으로 줄인다: 1080 쪽의 92px 제목을 1280 기준으로 줄이면 표지에서 넘친다 */
export function Cover({ tpl, title, box }: { tpl: Template; title: string; box?: { w: number; h: number } }) {
	const [fail, setFail] = useState(false);
	if (tpl.original && !fail) return <span className="cover orig" aria-hidden style={box && { width: box.w, height: box.h }}><OrigThumb rel={tpl.original} onFail={() => setFail(true)} /></span>;
	if (tpl.layouts?.title) return <LayoutCover tpl={tpl} title={title} box={box} />;
	const k = tpl.size ? (720 / Math.min(tpl.size.w, tpl.size.h)) * K : K;
	const pad = clamp(tpl.margin * k, 9, 16);
	const head = tpl.headFont || tpl.font;
	const sub = `color-mix(in srgb, ${tpl.ink} 62%, ${tpl.paper})`;
	return (
		<span className={"cover" + (box && box.w < box.h * 0.9 ? " tall" : "")} aria-hidden style={{ background: tpl.paper, color: tpl.ink, padding: pad, borderRadius: clamp(tpl.radius * k * 2, 4, 8), ...(box ? { width: box.w, height: box.h, aspectRatio: "auto" } : tpl.size ? { aspectRatio: `${tpl.size.w} / ${tpl.size.h}` } : {}) }}>
			<i className="bar" style={{ background: tpl.accent }} />
			<b style={{ fontFamily: face(head), fontWeight: tpl.scale.display.weight, fontSize: clamp(tpl.scale.display.size * k * 1.5, 11, 16) }}>{title}</b>
			<span className="sub" style={{ fontFamily: face(tpl.font), color: sub }}>{tpl.font}</span>
			<span className="dots">{[tpl.accent, ...tpl.palette].slice(0, 6).map((c, i) => <i key={i} style={{ background: c }} />)}</span>
		</span>
	);
}
