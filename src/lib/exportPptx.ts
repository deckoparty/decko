// 웹 슬라이드 → PPTX. 쪽마다 화면 밖 iframe 에 1:1 로 그려 런타임(rt.js extract)이 잰 좌표로 PowerPoint 도형을 만든다.
// 상자 → 도형 · 글자 묶음 → 글상자 · 표 → 표 · 그림/SVG → 그림 · 차트(data-chart) → PowerPoint 차트. 96px = 1in.
// 한 요소(카드 · 행 · 목록 칸)에서 나온 도형은 다 만든 뒤 PowerPoint 그룹으로 묶는다 (groupSlides).
// 애니메이션(data-anim)은 그 요소에서 나온 도형 · 그룹에 PowerPoint 나타내기 효과(<p:timing>)로 붙인다 (animTiming).
// 그림은 서식(자르기 · 밝기 · 대비 · 회색조 · 테두리 · 모서리 · 그림자 · 투명도)을 옮길 수 있으면 원본 그림에 PowerPoint 그림 서식으로 단다 (picParts).
// 도형 효과(네온 · 부드러운 가장자리 · 반사 · 입체 효과 · 3차원 회전)는 다 쓴 뒤 도형의 spPr 에 PowerPoint 효과로 넣는다 (putEffects · put3d).
// 머리글/바닥글은 rt.js 가 그린 자리에 글상자를 두고, 번호 · 자동 날짜는 PowerPoint 필드로 바꾼다 (putFields) — 쪽을 옮겨도 번호가 맞다.
// 「메모 및 유인물」 머리글/바닥글은 메모 마스터 · 메모 쪽 · 유인물 마스터로, 슬라이드 시작 번호는 firstSlideNum 으로 낸다 (putNotesHf · 2026.12.02).
// 슬라이드 마스터 · 덱 레이아웃에 그려 넣은 것(층)은 slideMaster1 · slideLayoutN 의 도형으로, 「배경 그래픽 숨기기」는 showMasterSp="0" 으로 낸다 (putLayers · layerPptx.ts · 2026.12.02).
// 글상자의 텍스트 방향 · 안쪽 여백 · 단은 PowerPoint 글상자의 vert · lIns … · numCol 로 (textBox · putCols · 2026.12.02).
// 차트의 추세선 · 오차 막대 · 차트 스타일 번호는 pptxgenjs 가 쓰지 못해 다 쓴 차트 XML 에 넣는다 (putCharts · chart.ts chartXml).
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { deckUrl } from "./api";
import { type ChartLook, type ChartSpec, chartPptx, chartXml } from "./chart";
import { type Anim, animClass, animSort, animsOf, animSteps, type Deck, pathSegs, slideSize, type Transition, TRANSITION_DIRS, trDir } from "./deck";
import { putCustShows, putShowPr } from "./showSetup";
import { installedNames } from "./fonts";
import { inkPoints } from "./slideInk";
import { parse, toOMML } from "./math";
import { ask, offscreen, tell } from "./frames";
import { firstNumOf, handoutMasterXml, hfOf, putFirstNum, putHandoutMaster, putNotesMasterHf, putNotesSlideHf } from "./headerFooter";
import { JUMP_MARK, parseLink, PPT_JUMP, pptxLink, putJumps } from "./links";
import { guideXml, putGuides } from "./grid";
import { type Range, ranges, sectionXml, putSections } from "./sections";
import { hideMasterSp, layoutPart, layoutTitles, putLayerShapes } from "./layerPptx";
import { layoutList } from "./layouts";
import { type Key, tNow } from "./i18n";

const IN = (px: number) => px / 96;
/** 서식 띠가 넣는 모양 도형 — rt.js GEOM 과 같은 이름 (PowerPoint 기본 도형 이름) */
const GEOMS = new Set(["triangle", "rtTriangle", "diamond", "parallelogram", "trapezoid", "hexagon", "chevron", "homePlate", "rightArrow", "leftArrow", "upArrow", "downArrow", "round2SameRect"]);
const PT = (px: number) => Math.round(px * 0.75 * 10) / 10;

/** 사용자 지정 도형의 점 — rt.js parseNodes 꼴. 옛 뽑기 결과는 [x, y] 다 */
type FreeNode = { x: number; y: number; ix: number; iy: number; ox: number; oy: number };
const asNode = (p: FreeNode | [number, number]): FreeNode => (Array.isArray(p) ? { x: p[0], y: p[1], ix: p[0], iy: p[1], ox: p[0], oy: p[1] } : p);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
/** 사용자 지정 도형의 고리들(0~1) → pptxgenjs 자유형 점 (w · h 를 곱한다 · 보통 인치).
 *  고리마다 첫 점에서 새로 시작해(moveTo) 선분마다 lnTo · cubicBezTo 를 잇고 닫는다. 마지막 점 → 첫 점 선분이 곡선이면 그것도 긋는다.
 *  선분은 앞 점의 나가는 손잡이(o)나 뒤 점의 들어오는 손잡이(i)가 점에서 떨어져 있으면 곡선이다 (rt.js curved).
 *  2026.12.02 : 점 편집의 곡선 점 — 전에는 꺾은선(lnTo)만 썼다 */
export function custPoints(rings: (FreeNode | [number, number])[][], w: number, h: number) {
	const out: Record<string, unknown>[] = [];
	for (const ring of rings) {
		const r = ring.map(asNode);
		if (r.length < 2) continue;
		out.push({ x: r[0].x * w, y: r[0].y * h, moveTo: true });
		r.forEach((a, i) => {
			const b = r[(i + 1) % r.length];
			if (!near(a.ox, a.x) || !near(a.oy, a.y) || !near(b.ix, b.x) || !near(b.iy, b.y)) out.push({ x: b.x * w, y: b.y * h, curve: { type: "cubic", x1: a.ox * w, y1: a.oy * h, x2: b.ix * w, y2: b.iy * h } });
			else if (i < r.length - 1) out.push({ x: b.x * w, y: b.y * h });
		});
		out.push({ close: true });
	}
	return out;
}

// PowerPoint 는 「정확히」 줄 간격에서 첫 줄 기준선을 글상자 위에서 약 0.716 × 줄 높이 + 0.089 × 글자 크기 아래에 둔다.
// 브라우저는 글꼴의 위 · 아래 높이로 정한다 — 그 차이만큼 글상자를 옮겨야 글자가 같은 높이에 선다.
// 2026.11.17 : Pretendard 로 크기 12~56px × 줄 높이 1.0~1.8 의 28칸을 내보내 PowerPoint 쪽 그림과 견주어 맞췄다 (남은 어긋남 1px 안 — 줄 높이 1.0 은 글자가 상자 위로 넘쳐 재지 못했다).
const PPT_BASE_LH = 0.716;
const PPT_BASE_SZ = 0.089;
/** 위 두 항을 넣은 뒤에도 남던 한결같은 1px 위로 뜸 */
const PPT_BASE_PX = -0.9;

const dashOf = (d?: string | null) => (d === "dashed" ? "dash" : d === "dotted" ? "sysDot" : "solid") as "dash" | "sysDot" | "solid";

// 굵기 → 글꼴 이름. PowerPoint 는 한 가족 안에서 보통 · 굵게 둘만 고른다 — 500 · 600 같은 굵기는
// 「Pretendard Medium」 · 「Pretendard SemiBold」 처럼 따로 깔린 이름으로 골라야 웹과 같은 굵기가 된다.
const WEIGHT_NAMES: Record<number, string[]> = {
	100: ["Thin", "Hairline"], 200: ["ExtraLight", "UltraLight"], 300: ["Light"], 400: ["Regular"],
	500: ["Medium"], 600: ["SemiBold", "DemiBold"], 700: ["Bold"], 800: ["ExtraBold", "UltraBold"], 900: ["Black", "Heavy"],
};
const GENERIC = new Set(["sans-serif", "serif", "monospace", "system-ui", "cursive", "fantasy", ""]);

interface FontCtx { have: Set<string>; missing: Set<string> }
function faceOf(list: string, weight: number, f: FontCtx): { face: string | undefined; bold: boolean } {
	const w = Math.min(900, Math.max(100, Math.round(weight / 100) * 100));
	const has = (n: string) => f.have.has(n.toLowerCase());
	const families = list.split("|").filter(Boolean);
	// 브라우저처럼 목록에서 이 PC 에 깔린 첫 글꼴을 고른다. 하나도 없으면 첫 글꼴을 쓰고 「없는 글꼴」로 알린다
	const family = families.find((x) => !GENERIC.has(x) && (has(x) || WEIGHT_NAMES[w].some((n) => has(`${x} ${n}`))));
	if (!family) {
		const first = families.find((x) => !GENERIC.has(x));
		if (!first) return { face: undefined, bold: weight >= 600 };
		f.missing.add(first);
		return { face: first, bold: w >= 600 };
	}
	if (w !== 400 && w !== 700) for (const n of WEIGHT_NAMES[w]) if (has(`${family} ${n}`)) return { face: `${family} ${n}`, bold: false };
	return { face: family, bold: w >= 600 };
}

/** 글머리 — 번호면 시작 번호, 아니면 기호. indent 는 글이 시작하는 자리(pt) · 기호는 그 왼쪽 내어쓰기 자리에 선다 */
function bulletOpt(b: { num?: number; char?: string }, indentPx: number) {
	return b.num
		? { type: "number", numberStartAt: b.num, indent: PT(indentPx) }
		: { characterCode: ((b.char || "•").codePointAt(0) ?? 0x2022).toString(16).toUpperCase().padStart(4, "0"), indent: PT(indentPx) };
}

/** 문단 서식 (rt.js colText 의 para) → pptxgenjs 문단 옵션. 글머리 없는 문단의 왼쪽 들여쓰기는 pptxgenjs 가 쓰지 못해 옮기지 않는다 */
export function paraOpts(p: { lh?: number; before?: number; lead?: number; bullet?: { num?: number; char?: string } | null }) {
	return {
		lineSpacing: p.lh ? PT(p.lh) : undefined,
		paraSpaceBefore: p.before ? PT(p.before) : undefined,
		bullet: p.bullet ? bulletOpt(p.bullet, p.lead || 0) : undefined,
	};
}

/** 텍스트 방향 · 여백 · 단을 단 글상자의 자리 (rt.js 가 잰 글 자리 · px) — 글상자를 여백만큼 넓히고 그 몫을 PowerPoint 안쪽 여백으로 둔다 (2026.12.02).
 *  PowerPoint 는 같은 글꼴도 브라우저보다 조금 넓게 그려 줄 방향으로 4% 넓힌다 — 가로 글은 너비, 세로 글은 높이를 글이 시작하는 쪽 반대로.
 *  세로 90° · 스택형은 위에서, 270° 는 아래에서 시작한다. 기준선 맞춤(shift)은 가로 글의 위 맞춤에만 쓴다
 *  돌린 글은 여백을 넓히지 않는다 — 넓힌 상자의 가운데가 돌린 축과 어긋난다 */
export function textBox(it: { x: number; y: number; w: number; h: number; align?: string; vert?: string; ins?: number[]; rot?: number }, shift = 0) {
	const side = !!it.vert;
	const extra = (side ? it.h : it.w) * 0.04;
	const back = it.align === "center" ? extra / 2 : (it.align === "right") !== (it.vert === "vert270") ? extra : 0;
	const [t, r, b, l] = it.ins && !it.rot ? it.ins : [0, 0, 0, 0];
	return {
		x: (side ? it.x : it.x - back) - l, y: (side ? it.y - back : it.y + shift) - t,
		w: it.w + (side ? 0 : extra) + l + r, h: Math.max(it.h + (side ? extra : 0), 1) + t + b,
		// pptxgenjs 의 margin 은 [왼쪽, 오른쪽, 아래, 위] pt 차례다
		margin: [l, r, b, t].map((v) => v * 0.75),
	};
}

/** 런타임이 잰 글자 조각 → pptxgenjs 글 조각. <br> 은 앞 조각의 줄바꿈이 된다.
 *  lk 는 링크 주소 → pptxgenjs 링크 (이 문서의 슬라이드 · 쇼 이동까지, links.ts pptxLink). 없으면 웹 · 메일 주소만 */
function toRuns(runs: any[], f: FontCtx, lk?: (href: string) => ReturnType<typeof pptxLink>) {
	return runs
		.map((r: any, j: number) => {
			if (r.br) return null;
			const next = runs[j + 1];
			const fc = faceOf(r.font || "", r.weight ?? (r.bold ? 700 : 400), f);
			return {
				text: r.text,
				options: {
					// 위 · 아래 첨자는 둘레 글 크기로 넘기고 baseline 을 단다 — PowerPoint 가 첨자를 스스로 줄인다 (30000 · -25000 은 PowerPoint 기본값)
					fontSize: PT(r.script ? r.script.size : r.size), bold: fc.bold, italic: r.italic, color: r.color, fontFace: fc.face,
					baseline: r.script ? (r.script.kind === "super" ? 600 : -500) : undefined,
					// 텍스트 윤곽선 (-webkit-text-stroke) → 글자 윤곽선 <a:ln>
					outline: r.stroke ? { color: r.stroke.hex, size: PT(r.stroke.w) } : undefined,
					charSpacing: r.spacing ? PT(r.spacing) : undefined,
					highlight: r.highlight || undefined,
					// 2026.12.01 : 이 문서의 슬라이드(#slide:id) · 쇼 이동(#jump:…)도 PowerPoint 링크로 (links.ts). 그 밖의 쪽 안 이동(#…)은 링크가 아니다
					hyperlink: r.link ? (lk ? lk(r.link) : /^(https?:|mailto:)/i.test(r.link) ? { url: r.link } : undefined) : undefined,
					underline: r.underline ? { style: "sng" } : undefined, strike: r.strike ? "sngStrike" : undefined,
					transparency: r.alpha != null && r.alpha < 1 ? Math.round((1 - r.alpha) * 100) : undefined,
					// 단을 나눈 글(rt.js colText)은 문단 여럿이 글상자 하나에 든다 — 문단마다 맞춤 · 줄 간격 · 앞 간격 · 글머리 (2026.12.02).
					// 맞춤은 문단의 모든 조각에 단다: pptxgenjs 는 맞춤이 앞 조각과 다르면 문단을 새로 연다
					...(r.align ? { align: r.align === "justify" ? "justify" : r.align } : {}),
					...(r.para ? paraOpts(r.para) : {}),
					breakLine: !!next?.br,
					// 브라우저가 줄을 바꾼 자리 — 같은 문단 안 줄 바꿈
					softBreakBefore: !!r.soft && j > 0 && !runs[j - 1]?.br,
				},
			};
		})
		.filter(Boolean) as any[];
}

/** 편집할 수 없는 그림으로 굳은 요소 하나 — 슬라이드 좌표(px) */
export interface Locked { x: number; y: number; w: number; h: number; tag: string }

/** 원래 그림인 요소 — 통째로 구워도 잃는 것이 없다 */
const PICTURE_TAGS = new Set(["img", "svg", "canvas", "video", "picture"]);

/**
 * data 는 날바이트 — base64 로 싸면 큰 덱에서 메모리가 몇 벌로 불어난다 (가져오기와 같은 까닭).
 * locked 는 쪽마다 자식까지 통째로 그림이 된 요소(변형 · 필터 · 글자 그림자 · 목록 글머리 …).
 * 비교 검사가 이것을 따로 센다 — 그림이 되면 PowerPoint 그림과 웹이 똑같아 차이 0% 로 통과하지만, 글자 · 도형은 더 고치지 못한다.
 */
export interface Built { data: Uint8Array; missingFonts: string[]; locked: Locked[][]; /** 묶기 · 구역 · 안내선 후처리가 실패해 그 서식 없이 저장했다 */ partial: boolean;
	/** 웹에서만 도는 것 — 라이브 요소 수 · CSS 움직임 수 · 그 쪽 번호. PPTX 에는 그 순간의 그림 · 멈춘 모습으로 들어갔다 (2026.12.02) */
	still: { live: number; motion: number; slides: number[]; /** 덱 크기와 다른 쪽: 그 쪽 그림을 덱 쪽 가운데에 맞춰 넣었다 (2026.12.04) */ sized?: number[] } }

/**
 * exact=true 면 쪽마다 웹을 2배로 구운 그림 한 장을 깔고, 그 위에 같은 자리의 글상자를 투명하게 얹는다.
 * 글자 획 가장자리까지 웹과 같다 — 대신 PowerPoint 에서 모양을 고치지 못한다(글은 찾기 · 복사만).
 */
export async function buildPptx(deck: Deck, projectId: string, progress: (i: number, n: number) => void, exact = false): Promise<Built> {
	// 깔린 글꼴은 가족 이름 · 전체 이름을 나라말마다 본다 — 한글 이름(「에스코어 드림 5 Medium」)도 깔린 것으로 알아본다
	const fonts: FontCtx = { have: await installedNames(), missing: new Set() };
	const pptx = new PptxGenJS();
	pptx.defineLayout({ name: "DECK", width: IN(deck.size.w), height: IN(deck.size.h) });
	pptx.layout = "DECK";
	pptx.title = deck.title;
	// 덱 파일인 레이아웃마다 PowerPoint 레이아웃 하나 — 그 레이아웃 쪽이 거기 걸리고, 층 도형이 그 레이아웃에 들어간다 (putLayers)
	const titles = layoutTitles(deck, (id) => tNow(`lay_${id}` as Key));
	for (const name of titles.values()) pptx.defineSlideMaster({ title: name });
	// 쪽마다 만든 도형의 묶음 사슬 · 묶음 이름 · 애니메이션 — exact 는 그림 한 장 위 투명 글이라 묶지도 움직이지도 않는다(null)
	const plan: (Plan | null)[] = [];
	const locked: Locked[][] = [];
	const still: Built["still"] = { live: 0, motion: 0, slides: [], sized: [] };
	// 쪽마다 PowerPoint 필드로 바꿀 것 (번호 · 자동 날짜) — 다 쓴 뒤 표지 글을 필드로 바꾼다 (putFields)
	const fields: Fld[][] = [];
	// 쪽마다 넣은 차트 (addChart 차례) — 다 쓴 차트 XML 에 추세선 · 오차 막대 · 스타일을 넣는다 (chart.ts chartXml)
	const charts: { spec: ChartSpec; look: ChartLook }[][] = [];
	// 링크 주소 → pptxgenjs 링크 — 이 문서의 슬라이드는 쪽 차례 번호로 (links.ts)
	const lk = (href: string) => pptxLink(href, deck.slides);

	for (let i = 0; i < deck.slides.length; i++) {
		progress(i, deck.slides.length);
		const ref = deck.slides[i];
		// 숨은 iframe 이 가끔 답하지 않는다 (2026.11.17 실측 — 같은 쪽을 다시 띄우면 1초 안에 끝났다). 새로 띄워 두 번까지 묻는다
		// 2026.11.30 : exact 는 같은 창에서 쪽 그림까지 뜬다. 그림 한 장 위 투명 글이라 글 자리만 쓰고 요소 굽기(bake)는 버리므로 굽지 않는다.
		//              전에는 쪽마다 창을 둘 띄우고(글꼴 기다림 두 번) 그림 · 장식을 모두 구워 버렸다. 점검이 같은 창에서 재기 · 쪽 그림을 하듯 하고,
		//              extract 가 잠깐 바꾸는 것(돌린 요소의 transform)은 끝나면 되돌려 둔다
		let res: any, snap: any;
		// 덱 크기와 다른 쪽 (2026.12.04 쪽마다 다른 크기): PPTX 는 한 파일에 쪽 크기가 하나뿐이다.
		//   그 쪽은 제 크기로 그린 그림을 덱 쪽 가운데에 맞춰 넣는다(남는 자리는 바탕). 고칠 수 있는 도형으로 옮기면 자리 · 글자 크기를 모두 다시 셈해야 하고,
		//   덱 크기로 줄이면 카드뉴스 글이 읽히지 않을 만큼 작아진다. 내보내기 창이 미리 알린다 (DeckActions sizedRow)
		const sz = slideSize(deck, ref), odd = sz.w !== deck.size.w || sz.h !== deck.size.h;
		for (let attempt = 0; ; attempt++) {
			const { win, dispose } = await offscreen(projectId, ref.file, sz.w, sz.h);
			try {
				// 머리글/바닥글을 먼저 그리게 한다 — 뽑기가 그 자리 · 글꼴을 잰다. 화면 밖 창은 앱이 쪽마다 보내 주지 않는다
				tell(win, { t: "hf", ...(hfOf(deck, i) ?? {}) });
				res = await ask(win, exact || odd ? { t: "extract", bake: false } : { t: "extract" }, 20000);
				if ((exact || odd) && !res.error) snap = await ask(win, { t: "snapshot", scale: 2 }, 60000);
				break;
			}
			catch (e) { if (attempt >= 1) throw e; }
			finally { dispose(); }
		}
		if (res.error) throw new Error(`${i + 1}쪽: ${res.error}`);
		const data = res.data;
		const lv = data.items.filter((it: any) => it.baked === "live").length, mv = (data.motion || []).length;
		if (lv || mv) { still.live += lv; still.motion += mv; still.slides.push(i + 1); }
		locked.push(odd ? [] : data.items
			.filter((it: any) => it.type === "image" && it.baked === "whole" && !PICTURE_TAGS.has(it.tag))
			.map((it: any) => ({ x: Math.round(it.x), y: Math.round(it.y), w: Math.round(it.w), h: Math.round(it.h), tag: it.tag })));
		const master = ref.layout ? titles.get(ref.layout) : undefined;
		const slide = master ? pptx.addSlide({ masterName: master }) : pptx.addSlide();
		// 숨긴 슬라이드 (PowerPoint 「슬라이드 숨기기」)
		if (ref.skip) (slide as any).hidden = true;
		// 머리글/바닥글 — 쪽의 다른 도형을 다 둔 뒤 맨 위에 둔다. 번호 · 자동 날짜는 표지 글을 넣고 끝에 필드로 바꾼다
		const flds: Fld[] = [];
		fields.push(flds);
		const chs: { spec: ChartSpec; look: ChartLook }[] = [];
		charts.push(chs);
		const addHf = () => {
			const v = hfOf(deck, i);
			const boxes = (data.hf || []) as { kind: string; text: string; x: number; y: number; w: number; h: number; size: number; color: string; alpha: number; font: string; align: string }[];
			for (const b of boxes) {
				const fld: Fld | null = b.kind === "sn" ? { type: "slidenum", lang: v?.dateField?.lang ?? "ko-KR", text: b.text }
					: b.kind === "dt" && v?.dateField ? { type: `datetime${v.dateField.fmt}`, lang: v.dateField.lang, text: b.text } : null;
				const text = fld ? `__DECKO_FLD_${flds.push(fld) - 1}__` : b.text;
				// 번호는 자리 수가 늘어도(9 → 10) 오른쪽 끝이 그대로이게 넓게 잡고 오른쪽 맞춤, 날짜는 오른쪽으로 넉넉히
				const w = b.kind === "sn" ? Math.max(b.w, 120) : b.kind === "dt" ? Math.max(b.w * 1.2, 220) : b.w;
				const x = b.kind === "sn" ? b.x + b.w - w : b.x;
				slide.addText([{ text, options: { fontSize: PT(b.size), color: b.color, fontFace: faceOf(b.font, 400, fonts).face, transparency: b.alpha < 1 ? Math.round((1 - b.alpha) * 100) : undefined } }] as any,
					{ x: IN(x), y: IN(b.y), w: IN(w), h: IN(Math.max(b.h, 1)), margin: 0, align: b.align, valign: "bottom", fit: "none", wrap: false } as any);
			}
			return boxes.length;
		};
		if (odd) {
			if (snap.error) throw new Error(`${i + 1}쪽: ${snap.error}`);
			plan.push(null);
			still.sized!.push(i + 1);
			const k = Math.min(deck.size.w / sz.w, deck.size.h / sz.h), w = sz.w * k, h = sz.h * k;
			if (data.background) slide.background = { color: data.background.hex };
			slide.addImage({ data: snap.data.replace(/^data:/, ""), x: IN((deck.size.w - w) / 2), y: IN((deck.size.h - h) / 2), w: IN(w), h: IN(h) });
			if (ref.notes) slide.addNotes(ref.notes);
			continue;
		}
		if (exact) {
			if (snap.error) throw new Error(`${i + 1}쪽: ${snap.error}`);
			plan.push(null);
			slide.addImage({ data: snap.data.replace(/^data:/, ""), x: 0, y: 0, w: IN(deck.size.w), h: IN(deck.size.h) });
			if (ref.notes) slide.addNotes(ref.notes);
			for (const it of data.items) {
				if (it.type !== "text") continue;
				slide.addText(toRuns(it.runs, fonts, lk).map((r: any) => ({ ...r, options: { ...r.options, transparency: 100 } })) as any, { x: IN(it.x), y: IN(it.y), w: IN(it.w * 1.04), h: IN(Math.max(it.h, 1)), margin: 0, vert: it.vert || undefined, valign: it.valign, fit: "none", wrap: true } as any);
			}
			// 쪽 그림에는 머리글/바닥글이 없다(쪽 밖에 그린다) — 보이는 글상자로 얹는다
			addHf();
			continue;
		}
		if (data.background) slide.background = { color: data.background.hex };
		if (ref.notes) slide.addNotes(ref.notes);
		const chains: number[][] = [];
		// 애니메이션 — rt.js 가 data-anim 요소의 번호(g) · 속성 · 단락(문단 · 목록 항목) 요소 번호를 문서 차례로 준다.
		// 한 요소의 효과 여럿(첫 효과 · data-anim-more)을 효과 하나씩으로 편다
		const anims = ((data.anims || []) as { g: number; attrs: Record<string, string>; paras?: number[] }[])
			.flatMap((a) => animsOf((k) => a.attrs[k]).map((anim) => ({ g: a.g, anim, paras: a.paras || [] })));
		const pics: Plan["pics"] = [], fits: Plan["fits"] = [], tbls: Plan["tbls"] = [], cols: Plan["cols"] = [];
		// 수식 — 이름표를 단 글상자로 먼저 만들고, 다 쓴 뒤 PowerPoint 수식(OMML)으로 바꾼다 (putEquations)
		const eqs: Plan["eqs"] = [];
		// 비디오 · 오디오 — 이름표로 PowerPoint 미디어 도형을 찾아 재생 설정(시작 · 반복 · 볼륨 · 숨기기)을 타이밍에 붙인다
		const medias: Plan["medias"] = [];
		// 그라데이션 · 그림 채우기 · 화살촉 크기 — pptxgenjs 가 못 쓰는 것을 다 쓴 뒤 도형 순번으로 찾아 넣는다 (putFill · putHeadSize)
		const fills: Plan["fills"] = [], heads: Plan["heads"] = [], fxs: Plan["fxs"] = [];
		// 모양 도형의 조절값: pptxgenjs 는 프리셋 도형에 avLst 를 못 단다 (putAdj · 2026.12.04)
		const adjs: Plan["adjs"] = [];
		// 입체 효과 · 3차원 회전 — 다 쓴 뒤 도형의 spPr 에 scene3d · sp3d 로 넣는다 (put3d · 2026.12.02)
		const s3ds: Plan["s3ds"] = [];
		// 연필 잉크 — 선을 무늬 채우기로 바꿔 결을 낸다 (pencilLine · 2026.12.02)
		const pencils: Plan["pencils"] = [];
		// 도형 링크 · 동작 설정 · 대체 텍스트 — rt.js 가 그 요소의 번호(g)와 값을 준다. 다 쓴 뒤 도형의 cNvPr 에 넣는다 (groupSlides)
		plan.push({ chains, names: data.groups || {}, marks: data.marks || [], anims, pics, fits, eqs, medias, fills, heads, fxs, adjs, s3ds, pencils, links: data.links || [], alts: data.alts || [], tbls, cols });
		for (const it of data.items) {
			// 아래 일곱 갈래는 도형을 꼭 하나씩 만든다 — 슬라이드 XML 의 도형 순서와 이 사슬 순서가 맞아야 묶을 수 있다
			if (["box", "line", "image", "text", "table", "chart", "eq", "media", "ink"].includes(it.type)) chains.push(it.g || []);
			// rt.js 가 단 3차원 회전(it.cam) · 상자의 입체 효과(it.fx.bevel). 표 · 차트(graphicFrame)는 put3d 가 건너뛴다
			const bevel = it.type === "box" ? it.fx?.bevel || null : null;
			if (it.cam || bevel) s3ds.push({ i: chains.length - 1, cam: it.cam || null, bevel });
			if (it.type === "box") {
				const isRound = it.round;
				// 모양 도형(서식 띠의 삼각형 · 화살표 …)은 data-shape 이름이 곧 PowerPoint 도형 이름이다 (rt.js GEOM)
				const geom = it.geom && GEOMS.has(it.geom) ? (it.geom as any) : null;
				// 사용자 지정 도형(도형 병합 · 점 편집) — PowerPoint 자유형(custGeom). 고리마다 처음 점에서 새로 시작하고 닫는다 (2026.12.01 · 곡선 2026.12.02 custPoints)
				const free = it.geom === "custom" && Array.isArray(it.path) && it.path.length ? it.path as Parameters<typeof custPoints>[0] : null;
				const shape = free ? ("custGeom" as any) : geom ?? (isRound ? pptx.ShapeType.ellipse : it.radius > 0.5 ? pptx.ShapeType.roundRect : pptx.ShapeType.rect);
				// 선은 PowerPoint 가 도형 테두리 가운데에 긋는다 — CSS border(안쪽)와 같은 자리가 되게 도형을 선 두께 반만큼 줄인다.
				// 2026.11.24 : 줄이지 않아 테두리 있는 상자가 PPTX 에서 선 두께만큼 커졌다
				// 모양 도형은 줄이지 않는다 — 화면도 선 가운데를 윤곽에 맞춰 긋는다 (rt.js 「모양 도형의 윤곽선 · 그림자」 · 2026.12.02)
				const g = it.line && !free && !geom ? it.line.w / 2 : 0;
				slide.addShape(shape, {
					x: IN(it.x + g), y: IN(it.y + g), w: IN(Math.max(0, it.w - g * 2)), h: IN(Math.max(0, it.h - g * 2)),
					// 그라데이션 · 그림 채우기는 첫 색으로 자리만 잡고 다 쓴 뒤 바꾼다 (putFill)
					fill: it.fill && !it.bg ? { color: it.fill.hex, transparency: Math.round((1 - it.fill.alpha) * 100) } : it.bg ? { color: it.bg.grad?.stops[0].hex || "FFFFFF" } : { type: "none" },
					line: it.line ? { color: it.line.hex, width: PT(it.line.w), dashType: dashOf(it.line.dash), transparency: Math.round((1 - it.line.alpha) * 100) } : { type: "none" },
					rectRadius: !free && !geom && !isRound && it.radius > 0.5 ? IN(Math.max(0, Math.min(it.radius, Math.min(it.w, it.h) / 2) - g)) : undefined,
					points: free ? custPoints(free, IN(it.w), IN(it.h)) : undefined,
					rotate: it.rot || undefined,
					// 바깥 그림자 — 거리 · 방향은 x · y 어긋남에서, 흐림은 CSS blur 그대로 (가져오기가 blurRad 를 그대로 blur 로 썼다)
					shadow: it.shadow ? shadowOf(it.shadow) : undefined,
				} as any);
				if (it.bg) fills.push({ i: chains.length - 1, bg: it.bg, w: it.w, h: it.h });
				if (geom && Array.isArray(it.adj) && it.adj.length) adjs.push({ i: chains.length - 1, adj: it.adj });
				if (it.fx) fxs.push({ i: chains.length - 1, fx: it.fx });
			} else if (it.type === "line") {
				// 선은 상자의 왼쪽 위 → 오른쪽 아래로 그어진다. 다른 방향(돌린 선 · 화살표)은 뒤집어 처음 · 끝을 맞춘다 — 화살촉이 끝에 서야 한다
				// 촉 종류는 rt.js headsOf 가 읽은 것 — 예전 뽑기 결과(heads 없음)는 data-arrow 값으로 (end · both 는 삼각형)
				const hd = it.heads || { begin: it.arrow === "both" ? "triangle" : "none", end: it.arrow === "end" || it.arrow === "both" ? "triangle" : "none", size: "med" };
				slide.addShape(pptx.ShapeType.line, {
					x: IN(Math.min(it.x1, it.x2)), y: IN(Math.min(it.y1, it.y2)), w: IN(Math.abs(it.x2 - it.x1)), h: IN(Math.abs(it.y2 - it.y1)),
					flipH: it.x2 < it.x1 - 0.01 || undefined, flipV: it.y2 < it.y1 - 0.01 || undefined,
					line: { color: it.color, width: PT(it.w), dashType: dashOf(it.dash), endArrowType: hd.end !== "none" ? hd.end : undefined, beginArrowType: hd.begin !== "none" ? hd.begin : undefined },
				} as any);
				if (hd.size && hd.size !== "med" && (hd.begin !== "none" || hd.end !== "none")) heads.push({ i: chains.length - 1, size: hd.size });
			} else if (it.type === "image") {
				// 서식을 단 그림 — 테두리는 PowerPoint 가 그림 가장자리 가운데에 긋는다. 상자처럼 선 두께 반만큼 줄여 같은 자리에 둔다
				const g = it.pic?.line ? it.pic.line.w / 2 : 0;
				// 아이콘(svg) — pptxgenjs 가 SVG 와 PNG 대체 그림을 함께 담고 blip 에 asvg:svgBlip 을 단다 (PowerPoint 아이콘과 같은 꼴 · 2026.12.02).
				// 대체 그림은 pptxgenjs 가 이 데이터 주소를 그대로 그림으로 띄워 그리므로 「data:」 를 떼지 않는다. 투명도는 그림 투명도로
				slide.addImage({ data: it.svg ? it.data : it.data.replace(/^data:/, ""), x: IN(it.x + g), y: IN(it.y + g), w: IN(Math.max(1, it.w - g * 2)), h: IN(Math.max(1, it.h - g * 2)), altText: it.alt || undefined, rotate: it.rot || undefined,
					transparency: it.svg && it.alpha < 0.999 ? Math.round((1 - it.alpha) * 100) : undefined });
				if (it.pic) pics.push({ i: chains.length - 1, fmt: it.pic, w: it.w - g * 2, h: it.h - g * 2 });
			} else if (it.type === "text") {
				// PowerPoint 는 같은 글꼴도 브라우저보다 조금 넓게 그린다 — 줄바꿈이 달라지지 않게 줄 방향으로 4% 넓힌다 (정렬 방향 반대쪽으로 · textBox)
				// 위 맞춤일 때만 옮긴다 — 가운데 · 아래 맞춤은 PowerPoint 가 줄 묶음 전체를 상자 안에서 다시 놓는다. 세로 글은 기준선이 세로라 옮기지 않는다
				const shift = !it.vert && it.baseline != null && it.lineHeight && it.valign === "top" ? it.baseline - (PPT_BASE_LH * it.lineHeight + PPT_BASE_SZ * it.size0 + PPT_BASE_PX) : 0;
				const tb = textBox(it, shift);
				const runs = toRuns(it.runs, fonts, lk);
				// 글머리 문단 (서식 띠의 글머리 기호 · 번호): 내어쓰기는 rt.js 가 잰 표지 너비. 번호는 문단마다 글상자가 따로라 시작 번호를 준다
				if (it.bullet && runs[0]) (runs[0] as any).options.bullet = bulletOpt(it.bullet, it.bullet.indent);
				// 자동 맞춤 — 글자는 원래 크기로 쓰고 fontScale 을 달아 PowerPoint 가 같은 비율로 줄여 그리게 한다 (fitXml)
				if (it.fit) fits.push({ i: chains.length - 1, mode: it.fit.mode, scale: it.fit.scale });
				// 단 — pptxgenjs 가 numCol 을 쓰지 못해 다 쓴 뒤 넣는다 (putCols)
				if (it.cols) cols.push({ i: chains.length - 1, n: it.cols.n, gap: it.cols.gap });
				slide.addText(runs as any, {
					x: IN(tb.x), y: IN(tb.y), w: IN(tb.w), h: IN(tb.h),
					margin: tb.margin, vert: it.vert || undefined, valign: it.valign, align: it.align === "justify" ? "justify" : it.align, fit: "none", wrap: true,
					lineSpacing: it.lineHeight ? PT(it.lineHeight) : undefined,
					// 글자 그림자 — 채우기 없는 글상자의 도형 그림자는 PowerPoint 가 글자 그림자로 그린다
					shadow: it.tshadow ? shadowOf(it.tshadow) : undefined,
					rotate: it.rot || undefined,
				} as any);
			} else if (it.type === "media") {
				// 파일은 덱 주소로 읽어 통째로 담는다 (pptxgenjs 는 base64 만 받는다). 주소는 쪽 파일에서 본 상대 주소다
				const at = (u: string) => decodeURIComponent(new URL(u, `http://deck/${ref.file}`).pathname.slice(1));
				const file = at(it.src), ext = file.split(".").pop()!.toLowerCase();
				const res = await fetch(deckUrl(projectId, file));
				if (!res.ok) throw new Error(`${i + 1}쪽: ${file} 을 읽지 못했다`);
				const name = `${it.kind === "audio" ? "Audio" : "Video"} ${medias.length + 1}`;
				const cover = it.kind === "video" && it.poster ? await dataUrlOf(deckUrl(projectId, at(it.poster))).catch(() => undefined) : await speakerPng();
				slide.addMedia({
					type: it.kind === "audio" ? "audio" : "video", data: `${it.kind}/${ext};base64,${b64(new Uint8Array(await res.arrayBuffer()))}`, extn: ext, cover,
					x: IN(it.x), y: IN(it.y), w: IN(it.w), h: IN(it.h), objectName: name,
				} as any);
				medias.push({ name, kind: it.kind, start: it.start, loop: it.loop, vol: it.vol, hide: it.hide, dur: it.dur || 0 });
			} else if (it.type === "eq") {
				const name = `Equation ${eqs.length + 1}`;
				const rPr = `<a:rPr lang="en-US" sz="${Math.round(PT(it.size) * 100)}"><a:solidFill><a:srgbClr val="${it.color}"/></a:solidFill><a:latin typeface="Cambria Math" panose="02040503050406030204" pitchFamily="18" charset="0"/></a:rPr>`;
				eqs.push({ name, omml: toOMML(parse(it.src), rPr), align: it.align === "center" ? "ctr" : it.align === "right" ? "r" : "l" });
				// 바꾸지 못한 PowerPoint(2007)에는 식 원문이 글로 남는다 (mc:Fallback)
				slide.addText(it.src, { x: IN(it.x), y: IN(it.y), w: IN(it.w), h: IN(Math.max(it.h, 1)), margin: 0, valign: "middle", fontSize: PT(it.size), color: it.color, fontFace: "Cambria Math", objectName: name } as any);
			} else if (it.type === "ink") {
				// 잉크 — PowerPoint 자유형 선 (2026.12.01). 점 · 곡선을 PowerPoint 에서 「점 편집」으로 고칠 수 있다. 형광펜은 반투명
				slide.addShape("custGeom" as any, {
					x: IN(it.x), y: IN(it.y), w: IN(Math.max(it.w, 1)), h: IN(Math.max(it.h, 1)),
					points: inkPoints(it.d, it.sx, it.sy), fill: { type: "none" },
					line: { color: it.color, width: PT(it.width), transparency: Math.round((1 - Math.min(1, it.alpha)) * 100), cap: "round" },
				} as any);
				if (it.pencil) pencils.push({ i: chains.length - 1, hex: it.color, alpha: Math.min(1, it.alpha) });
			} else if (it.type === "chart") {
				// 차트 — PowerPoint 에서 「데이터 편집」으로 값을 고칠 수 있는 차트 (2026.12.01). 색 · 글꼴은 쪽에서 잰 테마 그대로
				const c = chartPptx(it.spec, it.look);
				chs.push({ spec: it.spec, look: it.look });
				const box = { x: IN(it.x), y: IN(it.y), w: IN(it.w), h: IN(it.h), ...c.opts };
				// 콤보(막대 + 보조 축 꺾은선)는 갈래 목록으로 부른다 (pptxgenjs addChart(types[], opts))
				if (c.multi) slide.addChart(c.multi as any, box as any);
				else slide.addChart(c.type as any, c.data, box as any);
			} else if (it.type === "table") {
				const rows = it.rows.map((row: any[]) => row.map((c) => ({
					text: c.runs?.length ? toRuns(c.runs, fonts, lk) : c.text,
					options: {
						fontSize: PT(c.size), bold: c.bold, color: c.color, fontFace: faceOf(c.font || "", c.bold ? 700 : 400, fonts).face, valign: c.valign,
						fill: c.fill ? { color: c.fill } : undefined, align: c.align === "center" ? "center" : c.align === "right" ? "right" : "left",
						colspan: c.colspan > 1 ? c.colspan : undefined, rowspan: c.rowspan > 1 ? c.rowspan : undefined,
						// 네 변을 따로 (위 · 오른쪽 · 아래 · 왼쪽) — 표 디자인의 테두리 메뉴는 변마다 다르게 긋는다. 옛 뽑기 결과(bd 없음)는 아래 변 하나로 네 변을
						border: c.bd ? c.bd.map((b: any) => (b ? { type: b.dash === "dashed" || b.dash === "dotted" ? "dash" : "solid", pt: PT(b.w), color: b.hex } : { type: "none" }))
							: c.border && c.bw ? [{ type: "solid", pt: PT(c.bw), color: c.border }, { type: "solid", pt: PT(c.bw), color: c.border }, { type: "solid", pt: PT(c.bw), color: c.border }, { type: "solid", pt: PT(c.bw), color: c.border }] : undefined,
						// pptxgenjs 는 윗여백이 1 보다 작으면 네 값을 모두 인치로, 아니면 pt 로 읽는다 — 윗여백이 1pt 아래인 칸(원본 여백 0)에서
						// 나머지 4pt 가 4인치가 되어 표가 무너졌다 (2026.11.18). 그래서 윗여백에 맞춰 단위를 골라 넘긴다
						// 웹 칸 크기에는 테두리 두께 절반이 들어 있고 PowerPoint 칸에는 없다 — 그 절반을 여백에 돌려 줘야 행 높이 · 글 자리가 같다
						margin: c.pad ? ((pad: number[]) => (IN(pad[0]) < 1 ? pad.map(IN) : pad.map(PT)))(c.pad.map((v: number) => v + (c.bw || 0) / 2)) : 3,
					},
				})));
				slide.addTable(rows, { x: IN(it.x), y: IN(it.y), w: IN(it.w), colW: it.colW.map(IN), rowH: it.rowH.map(IN) } as any);
				const vert = it.rows.flat().map((c: any) => c.dir || null);
				if (vert.some(Boolean) || it.shadow) tbls.push({ i: chains.length - 1, vert, shadow: it.shadow || null });
			}
		}
		// 머리글/바닥글 글상자도 도형 하나씩 — 묶지 않는 빈 사슬로 센다 (도형 수와 사슬 수가 맞아야 묶기 · 애니메이션이 붙는다)
		for (let k = addHf(); k > 0; k--) chains.push([]);
	}
	progress(deck.slides.length, deck.slides.length);
	const raw = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
	// 묶기 · 그림 합치기가 어긋나도 내보내기는 살린다 — 손보지 않은 파일이 손보다 깨진 파일보다 낫다. partial 이면 화면이 그 빠짐을 알린다
	let partial = false;
	const tidy = await tidyZip(raw, plan, deck.slides.map((s) => s.transition), fields, ranges(deck.slides, deck.sections), deck.guides, deck.slides.map((s) => s.id), deck, charts).catch((e) => { console.warn("tidy", e); partial = true; return raw; });
	const out = await putLayers(tidy, deck, projectId, titles, exact).then((r) => { for (const f of r.missing) fonts.missing.add(f); return r.data; }).catch((e) => { console.warn("layer", e); partial = true; return tidy; });
	return { data: out, missingFonts: [...fonts.missing], locked, partial, still };
}

/** 슬라이드 마스터 · 덱 레이아웃의 층 → PPTX 마스터 · 레이아웃 도형, 「배경 그래픽 숨기기」 → showMasterSp="0" (layerPptx.ts).
 *  틀 파일들을 쪽처럼 한 번 더 내보내(같은 도형 만들기 길) 그 쪽 도형을 slideMaster1 · 그 이름의 slideLayout 으로 옮긴다 */
async function putLayers(data: Uint8Array, deck: Deck, projectId: string, titles: Map<string, string>, exact = false): Promise<{ data: Uint8Array; missing: string[] }> {
	const parts = [...(deck.master ? [{ key: "", file: deck.master }] : []), ...layoutList(deck).filter((l) => l.file && titles.has(l.id)).map((l) => ({ key: l.id, file: l.file! }))];
	// exact(웹과 똑같이)는 쪽 그림 한 장이 층까지 담아 마스터 도형을 덮는다 — 마스터 · 레이아웃 도형은 PowerPoint 에서 고치게 두되 쪽에는 그리지 않는다
	const hide = deck.slides.map((s) => exact ? !!parts.length : !!s.hideBg);
	if (!parts.length && !hide.some(Boolean)) return { data, missing: [] };
	const main = await JSZip.loadAsync(data);
	let missing: string[] = [];
	if (parts.length) {
		// 틀 파일은 화면 밖 창에서 층을 받지 않는다(store setLayerSource) — 자기 그림만 뽑힌다
		const pseudo: Deck = { format: deck.format, title: deck.title, size: deck.size, theme: deck.theme, created: deck.created, slides: parts.map((p, i) => ({ id: `layer${i}`, file: p.file })) };
		const built = await buildPptx(pseudo, projectId, () => {});
		missing = built.missingFonts;
		const layer = await JSZip.loadAsync(built.data);
		for (let i = 0; i < parts.length; i++) {
			const part = parts[i].key ? await layoutPart(main, titles.get(parts[i].key)!) : "ppt/slideMasters/slideMaster1.xml";
			if (part) await putLayerShapes(main, layer, i + 1, part, String(i + 1));
		}
	}
	for (let i = 0; i < hide.length; i++) {
		const f = hide[i] && main.file(`ppt/slides/slide${i + 1}.xml`);
		if (f) main.file(`ppt/slides/slide${i + 1}.xml`, hideMasterSp(await f.async("string")));
	}
	return { data: await main.generateAsync({ type: "uint8array", compression: "DEFLATE" }), missing };
}

// ── 머리글/바닥글 필드 ────────────────────────────────────────────────────
// pptxgenjs 는 필드를 쓰지 못한다(슬라이드 번호는 쓰지만 자리 · 글꼴을 우리 재기와 맞출 수 없다). 표지 글 __DECKO_FLD_n__ 을 넣은 글 조각을
// <a:fld> 로 바꾼다. 서식(rPr)은 그대로 두고 언어만 필드 꼴의 언어로 — PowerPoint 는 datetimeN 을 그 언어의 꼴로 그린다(ko-KR 이면 2026년 12월 1일).
// 2026.12.01 : 이 PC 의 PowerPoint 로 확인했다 — 열 때 오늘 날짜로 다시 채우고, 쪽을 옮기면 번호가 따라온다

/** 필드 하나 — type 은 slidenum · datetime1 ~ 13, text 는 열기 전에 보일 글 */
export interface Fld { type: string; lang: string; text: string }

/** 슬라이드 XML 의 표지 글 조각을 필드로. 쪽 번호 i 는 필드 id(GUID)를 겹치지 않게 만드는 데만 쓴다 */
export function putFields(xml: string, flds: Fld[], i: number) {
	if (!flds.length) return xml;
	const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	// rPr 안은 제 글 조각을 벗어나지 못하게 — <a:t> · </a:r> 를 넘지 않는다. 느슨하게 두면 앞 글 조각의 rPr 부터 다음 표지까지 한 덩이로 잡혀
	// 사이의 보통 글(바닥글)이 필드가 되었다 (2026.12.01 시험에서 잡았다)
	return xml.replace(/<a:r>(<a:rPr\b[^>]*?(?:\/>|>(?:(?!<\/a:rPr>|<a:t>|<\/a:r>)[\s\S])*<\/a:rPr>))<a:t>__DECKO_FLD_(\d+)__<\/a:t><\/a:r>/g, (all, rpr: string, n: string) => {
		const f = flds[+n];
		if (!f) return all;
		const id = `{C1A0D5E0-${String(i % 10000).padStart(4, "0")}-4000-8000-${String(+n).padStart(12, "0")}}`;
		const pr = /\blang="[^"]*"/.test(rpr) ? rpr.replace(/\blang="[^"]*"/, `lang="${f.lang}"`) : rpr.replace("<a:rPr", `<a:rPr lang="${f.lang}"`);
		return `<a:fld id="${id}" type="${f.type}">${pr}<a:t>${esc(f.text)}</a:t></a:fld>`;
	});
}

// ── 화면 전환 ──────────────────────────────────────────────────────────
// pptxgenjs 는 전환을 쓰지 못한다. 다 쓴 슬라이드 XML 의 <p:clrMapOvr> 뒤(스키마 차례: cSld · clrMapOvr · transition · timing)에 넣는다.
// 기간은 PowerPoint 2007 꼴의 세 걸음(spd)으로만 쓴다 — 정확한 초(p14:dur)는 mc:AlternateContent 로 감싸야 해서 깨질 자리가 늘어난다.
// 방향(효과 옵션)은 기본값이면 쓰지 않는다 — PowerPoint 도 기본값은 빼고 쓴다. 쇼(app.css tr-*)와 같은 방향이다.
// 형태 변환은 PowerPoint 2016 이 더한 요소라(p159:morph) mc:AlternateContent 로 감싸고, 모르는 프로그램은 밝기 변화로 읽게 한다.
// 슬라이드 뿌리는 mc · p159 를 선언하지 않으므로 그 요소에서 선언한다 (LibreOffice sd/source/filter/eppt/pptx-epptooxml.cxx 와 같은 꼴)

/** 전환 요소 하나 — <p:push dir="u"/> 같은. 형태 변환의 대체(Fallback)는 밝기 변화 */
function trElement(tr: Transition) {
	const d = trDir(tr);
	const dirAttr = d && d !== TRANSITION_DIRS[tr.kind]?.[0] ? d : undefined;
	switch (tr.kind) {
		case "uncover": return `<p:pull${dirAttr ? ` dir="${dirAttr}"` : ""}/>`;
		case "split": {
			const [orient, io] = (d ?? "horz-out").split("-");
			return `<p:split${orient !== "horz" ? ` orient="${orient}"` : ""}${io !== "out" ? ` dir="${io}"` : ""}/>`;
		}
		case "wheel": return `<p:wheel spokes="1"/>`;
		case "morph": return `<p:fade/>`;
		default: return `<p:${tr.kind}${dirAttr ? ` dir="${dirAttr}"` : ""}/>`;
	}
}

/** 전환 하나의 XML — 없으면 빈 글 */
export function transitionXml(tr: Transition | undefined) {
	if (!tr) return "";
	const spd = tr.kind === "cut" || tr.dur <= 0.5 ? "fast" : tr.dur <= 0.9 ? "med" : "slow";
	const adv = (tr.noClick ? ` advClick="0"` : "") + (tr.after != null ? ` advTm="${Math.round(tr.after * 1000)}"` : "");
	// 효과 없이 시간만 둔 쪽 (전환 「없음」 · 예행 연습) — PowerPoint 도 효과 요소 없이 이렇게 쓴다
	if (tr.kind === "none") return adv ? `<p:transition${adv}/>` : "";
	const plain = `<p:transition spd="${spd}"${adv}>${trElement(tr)}</p:transition>`;
	if (tr.kind !== "morph") return plain;
	return `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">` +
		`<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">` +
		`<p:transition spd="${spd}"${adv}><p159:morph option="byObject"/></p:transition></mc:Choice>` +
		`<mc:Fallback>${plain}</mc:Fallback></mc:AlternateContent>`;
}

/** 슬라이드 XML 에 전환을 넣는다 — 이미 있으면 바꾼다 */
export function putTransition(xml: string, tr: Transition | undefined) {
	const t = transitionXml(tr);
	if (!t) return xml;
	// 형태 변환은 mc:AlternateContent 로 감쌌다 — 감싼 것째 걷는다 (전환 말고 다른 것을 감싼 것은 건드리지 않는다)
	const clean = xml.replace(/<mc:AlternateContent[^>]*><mc:Choice[^>]*><p:transition[\s\S]*?<\/mc:AlternateContent>|<p:transition[\s>][\s\S]*?<\/p:transition>|<p:transition\/>/, "");
	const at = clean.indexOf("</p:clrMapOvr>");
	if (at >= 0) return clean.slice(0, at + 14) + t + clean.slice(at + 14);
	const end = clean.lastIndexOf("</p:sld>");
	return end < 0 ? xml : clean.slice(0, end) + t + clean.slice(end);
}

// ── 애니메이션 ──────────────────────────────────────────────────────────
// pptxgenjs 는 애니메이션도 쓰지 못한다. PowerPoint 가 나타내기 효과를 쓸 때와 같은 나무를 만든다 (LibreOffice 의 PPTX 내보내기 sd/source/filter/eppt/pptx-animations.cxx 와 견주었다):
//   tmRoot › mainSeq › 클릭 묶음 par(delay=indefinite) › 시간 묶음 par(delay=앞 묶음이 끝나는 때) › 효과 par(presetID · nodeType)
// 효과 번호는 PowerPoint 효과 갤러리의 번호다 (LibreOffice oox/source/ppt/commontimenodecontext.cxx 대응표):
//   나타내기 1 · 날아오기 2 · 밝기 변화 10 · 닦아내기 22 · 떠오르기 42 · 확대/축소 53
//   강조 (2026.12.01) 크게/작게 6 · 회전 8 · 펄스 26 · 흔들기 32 / 끝내기 사라지기 1 · 날아가기 2 · 밝기 변화 10 · 확대/축소 53 (presetClass 가 갈래를 가른다)
// bldLst 는 쓰지 않는다 — 없으면 PowerPoint 가 「한 개체로」 움직인다 (LibreOffice 도 쓰지 않는다).
// 전환은 이 뒤(tidyZip)에 </p:clrMapOvr> 바로 뒤로 들어가 스키마 차례(transition · timing)가 맞는다

const PRESET: Record<Anim["kind"], number> = {
	appear: 1, fly: 2, fade: 10, wipe: 22, float: 42, zoom: 53,
	grow: 6, spin: 8, pulse: 26, teeter: 32,
	disappear: 1, "fly-out": 2, "fade-out": 10, "zoom-out": 53,
	// 이동 경로 (2026.12.01) — 선(아래로) 42 · 호(아래로) 37 · 회전(아래로) 50 · 도형(원) 1 · 루프 24 · 사용자 지정 0
	"path-line": 42, "path-arc": 37, "path-turn": 50, "path-circle": 1, "path-loop": 24, "path-custom": 0,
};
/** 이동 경로 꼴 → PowerPoint path 글 — 「M 0 0 L 0 0.25 E」. 수는 쪽 너비 · 높이 비율이고, 요소의 지금 자리가 원점이다 */
export const pptxPath = (p: string) => pathSegs(p).map((s) => `${s.c} ${s.v.join(" ")}`).join(" ") + " E";
/** 방향 → PowerPoint presetSubtype (위 1 · 오른쪽 2 · 아래 4 · 왼쪽 8) */
const SUBTYPE: Record<Anim["dir"], number> = { top: 1, right: 2, bottom: 4, left: 8 };
/** 닦아내기 방향 → 필터. 「아래에서」는 아래에서 위로(up) 드러난다 */
const WIPE: Record<Anim["dir"], string> = { bottom: "up", top: "down", left: "right", right: "left" };

/** 효과 하나의 행동들 — set(보이기 · 숨기기) · animEffect(필터) · anim(자리 · 크기) · animRot · animScale. n() 은 cTn 번호를 하나씩 준다 */
function behaviors(a: Anim, spid: number, n: () => number) {
	const ms = Math.max(1, Math.round(a.dur * 1000));
	const tgt = `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
	const vis = (v: "visible" | "hidden", at: number) => `<p:set><p:cBhvr><p:cTn id="${n()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${at}"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${v}"/></p:to></p:set>`;
	const set = vis("visible", 0);
	// 끝내기는 움직임이 끝나는 때에 숨긴다 (PowerPoint 가 쓰는 꼴)
	const hide = () => vis("hidden", Math.max(0, ms - 1));
	const filter = (f: string, dir: "in" | "out" = "in") => `<p:animEffect transition="${dir}" filter="${f}"><p:cBhvr><p:cTn id="${n()}" dur="${ms}"/>${tgt}</p:cBhvr></p:animEffect>`;
	// 돌리기 · 크기 — by 는 1/60000 도 · 1/1000 % (100000 = 그대로)
	const rot = (by: number, dur = ms, at = 0) => `<p:animRot by="${by}"><p:cBhvr><p:cTn id="${n()}" dur="${dur}" fill="hold"${at ? `><p:stCondLst><p:cond delay="${at}"/></p:stCondLst></p:cTn>` : "/>"}${tgt}<p:attrNameLst><p:attrName>r</p:attrName></p:attrNameLst></p:cBhvr></p:animRot>`;
	const scale = (by: number, dur = ms, rev = false) => `<p:animScale><p:cBhvr><p:cTn id="${n()}" dur="${dur}"${rev ? ` autoRev="1"` : ""} fill="hold"/>${tgt}</p:cBhvr><p:by x="${by}" y="${by}"/></p:animScale>`;
	const move = (attr: string, from: string, to: string, extra = "") =>
		`<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${n()}" dur="${ms}" fill="hold"${extra}/>${tgt}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr>` +
		`<p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
	switch (a.kind) {
		case "appear": return set;
		case "fade": return set + filter("fade");
		case "wipe": return set + filter(`wipe(${WIPE[a.dir]})`);
		case "fly": {
			// 쪽 밖(0 · 1 은 쪽 끝)에서 제자리로 — PowerPoint 가 쓰는 식 그대로
			const x = a.dir === "left" ? "0-#ppt_w/2" : a.dir === "right" ? "1+#ppt_w/2" : "#ppt_x";
			const y = a.dir === "top" ? "0-#ppt_h/2" : a.dir === "bottom" ? "1+#ppt_h/2" : "#ppt_y";
			return set + move("ppt_x", x, "#ppt_x") + move("ppt_y", y, "#ppt_y");
		}
		case "zoom": return set + move("ppt_w", "0", "#ppt_w") + move("ppt_h", "0", "#ppt_h") + filter("fade");
		// 떠오르기 — 쪽 높이 10% 아래에서 밝아지며 올라온다. 끝으로 갈수록 느려진다(decel)
		case "float": return set + filter("fade") + move("ppt_x", "#ppt_x", "#ppt_x") + move("ppt_y", "#ppt_y+.1", "#ppt_y", ` decel="100000"`);
		// 강조 — 보이는 채로 움직이고 제자리로 (크게/작게는 PowerPoint 처럼 1.5배로 남는다)
		case "pulse": return scale(105000, Math.max(1, Math.round(ms / 2)), true);
		case "spin": return rot(21600000);
		case "grow": return scale(150000);
		// 흔들기 — 왼쪽 오른쪽으로 다섯 번 (1/5 씩 차례로)
		case "teeter": { const k = Math.max(1, Math.round(ms / 5)); return [120000, -240000, 240000, -240000, 120000].map((by, i) => rot(by, k, i * k)).join(""); }
		// 끝내기 — 움직인 뒤 숨긴다
		case "disappear": return vis("hidden", 0);
		case "fade-out": return filter("fade", "out") + hide();
		case "fly-out": {
			const x = a.dir === "left" ? "0-#ppt_w/2" : a.dir === "right" ? "1+#ppt_w/2" : "#ppt_x";
			const y = a.dir === "top" ? "0-#ppt_h/2" : a.dir === "bottom" ? "1+#ppt_h/2" : "#ppt_y";
			return move("ppt_x", "#ppt_x", x) + move("ppt_y", "#ppt_y", y) + hide();
		}
		case "zoom-out": return move("ppt_w", "#ppt_w", "0") + move("ppt_h", "#ppt_h", "0") + filter("fade", "out") + hide();
	}
	// 이동 경로 — 끝 자리에 머문다(fill hold). origin=layout 은 요소의 처음 자리가 원점이라는 뜻 (LibreOffice 도 이 꼴로 쓴다)
	if (animClass(a.kind) === "path") return `<p:animMotion origin="layout" path="${pptxPath(a.path ?? "M0,0L0,0.25")}" pathEditMode="relative"><p:cBhvr><p:cTn id="${n()}" dur="${ms}" fill="hold"/>${tgt}<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion>`;
	return "";
}

/** 차례대로 놓인 효과들 → <p:timing>. spid 는 슬라이드 XML 의 도형 · 그룹 번호, trig 가 있으면 그 도형을 누를 때 도는 효과(트리거) */
export function animTiming(all: { spid: number; anim: Anim; trig?: number }[], media: MediaFx[] = []) {
	if (!all.length && !media.length) return "";
	let id = 2;
	const n = () => ++id;
	// 트리거 효과는 주 순서에서 빼고 트리거 도형마다 대화형 순서(interactiveSeq)를 따로 연다 (2026.12.01)
	const effects = all.filter((e) => e.trig == null);
	const { auto, steps } = animSteps(effects);
	// 미디어 재생 — PowerPoint 가 「재생」 효과(mediacall)로 쓰는 꼴. 길이는 그 미디어의 길이(ms)
	const play = (m: MediaFx, type: string) =>
		`<p:par><p:cTn id="${n()}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="${type}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>` +
		`<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="${n()}" dur="${Math.max(1, m.dur)}" fill="hold"/><p:tgtEl><p:spTgt spid="${m.spid}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>`;
	const group = (body: string, begin: boolean) =>
		`<p:par><p:cTn id="${n()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>${begin ? `<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>` : ""}</p:stCondLst><p:childTnLst>` +
		`<p:par><p:cTn id="${n()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
	const autoMedia = media.filter((m) => m.start === "auto");
	// 「자동 실행」 — 쪽이 뜨자마자 도는 첫 묶음에 함께. 그런 묶음이 없으면 새로 연다
	const lead = autoMedia.length && !auto ? group(autoMedia.map((m) => play(m, "withEffect")).join(""), true) : "";
	/** 클릭 묶음들 → par 들. inter 면 대화형 순서 — 첫 묶음은 트리거를 누르자마자(delay 0) 돌고 다음 묶음은 다시 누를 때 */
	const clickPars = (steps: ReturnType<typeof animSteps<(typeof all)[number]>>["steps"], auto: boolean, inter: boolean) => steps.map((step, si) => {
		// 시간 묶음 — 묶음의 첫 효과와 「다음에」가 새 시간 묶음을 연다. 「함께」는 앞 효과의 시간 묶음에 든다
		const pars: { at: number; list: { e: (typeof effects)[number] }[] }[] = [];
		step.forEach(({ item, at }, k) => {
			if (!k || item.anim.start === "after") pars.push({ at: at - item.anim.delay, list: [] });
			pars[pars.length - 1].list.push({ e: item });
		});
		const outer = n();
		const inner = pars.map((p, pi) => {
			const pid = n();
			const effs = p.list.map(({ e }, k) => {
				const a = e.anim;
				// 저절로 도는 첫 묶음은 그 첫 효과도 클릭이 아니다
				const type = a.start === "after" ? "afterEffect" : a.start === "with" || (si === 0 && auto && !pi && !k) ? "withEffect" : "clickEffect";
				const sub = a.kind === "fly" || a.kind === "wipe" || a.kind === "fly-out" ? SUBTYPE[a.dir] : a.kind === "zoom" || a.kind === "zoom-out" ? 16 : 0;
				return `<p:par><p:cTn id="${n()}" presetID="${PRESET[a.kind]}" presetClass="${animClass(a.kind)}" presetSubtype="${sub}" fill="hold" grpId="0" nodeType="${type}">` +
					`<p:stCondLst><p:cond delay="${Math.round(a.delay * 1000)}"/></p:stCondLst><p:childTnLst>${behaviors(a, e.spid, n)}</p:childTnLst></p:cTn></p:par>`;
			}).join("") + (si === 0 && auto && !pi ? autoMedia.map((m) => play(m, "withEffect")).join("") : "");
			return `<p:par><p:cTn id="${pid}" fill="hold"><p:stCondLst><p:cond delay="${Math.round(p.at * 1000)}"/></p:stCondLst><p:childTnLst>${effs}</p:childTnLst></p:cTn></p:par>`;
		}).join("");
		// 저절로 도는 첫 묶음은 주 순서(id 2)가 시작할 때 같이 시작한다
		const begin = si === 0 && auto ? `<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>` : "";
		const first = inter && si === 0 ? `<p:cond delay="0"/>` : `<p:cond delay="indefinite"/>${begin}`;
		return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst>${first}</p:stCondLst><p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par>`;
	}).join("");
	const clicks = clickPars(steps, auto, false);
	// 트리거 — PowerPoint 가 쓰는 꼴: 누를 때 시작(onClick) · 다시 누르면 다음 묶음(nextCondLst) · 다 돌면 끝(endSync)
	const trigs = [...new Set(all.filter((e) => e.trig != null).map((e) => e.trig!))].map((spid) => {
		const own = all.filter((e) => e.trig === spid);
		// 대화형 순서의 첫 효과는 늘 클릭(누름)으로 연다 — 「함께 · 다음에」로 시작해도 트리거를 누를 때 돈다
		if (own[0]) own[0] = { ...own[0], anim: { ...own[0].anim, start: "click" } };
		const on = `<p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl></p:cond>`;
		const body = clickPars(animSteps(own).steps, false, true);
		return `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${n()}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq">` +
			`<p:stCondLst>${on}</p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst>${body}</p:childTnLst></p:cTn>` +
			`<p:nextCondLst>${on}</p:nextCondLst></p:seq>`;
	}).join("");
	// 「클릭할 때」 — 애니메이션 묶음 뒤에 한 클릭씩 (쇼와 같은 차례 · rt.js showAnims)
	const clickMedia = media.filter((m) => m.start === "click").map((m) => group(play(m, "clickEffect"), false)).join("");
	// 미디어 노드 — 볼륨(1/1000 %) · 음소거 · 쇼 동안 숨기기(멈춰 있을 때 숨김) · 반복. 오디오는 쪽을 넘기면 멈춘다
	const nodes = media.map((m) =>
		`<p:${m.kind}><p:cMediaNode vol="${Math.round(m.vol * 100000)}"${m.vol === 0 ? ` mute="1"` : ""}${m.hide ? ` showWhenStopped="0"` : ""}>` +
		`<p:cTn id="${n()}"${m.loop ? ` repeatCount="indefinite"` : ""} fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst>` +
		(m.kind === "audio" ? `<p:endCondLst><p:cond evt="onStopAudio" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:endCondLst>` : "") +
		`</p:cTn><p:tgtEl><p:spTgt spid="${m.spid}"/></p:tgtEl></p:cMediaNode></p:${m.kind}>`).join("");
	const slide = `<p:tgtEl><p:sldTgt/></p:tgtEl>`;
	return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>` +
		`<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${lead}${clicks}${clickMedia}</p:childTnLst></p:cTn>` +
		`<p:prevCondLst><p:cond evt="onPrev" delay="0">${slide}</p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0">${slide}</p:cond></p:nextCondLst></p:seq>` +
		`${trigs}${nodes}</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}

/** 슬라이드 XML 에 <p:timing> 을 넣는다 — 스키마 차례는 cSld · clrMapOvr · transition · timing. 이미 있으면 바꾼다 */
export function putTiming(xml: string, timing: string) {
	if (!timing) return xml;
	const clean = xml.replace(/<p:timing[\s>][\s\S]*?<\/p:timing>|<p:timing\/>/, "");
	// 형태 변환의 전환은 mc:AlternateContent 로 감싸 두므로 그 감싼 것 뒤에 — 안쪽 </p:transition> 뒤에 넣으면 mc:Choice 안에 들어간다
	const wrapped = /<mc:AlternateContent[^>]*><mc:Choice[^>]*><p:transition[\s\S]*?<\/mc:AlternateContent>/.exec(clean);
	if (wrapped) { const at = wrapped.index + wrapped[0].length; return clean.slice(0, at) + timing + clean.slice(at); }
	for (const after of ["</p:transition>", "</p:clrMapOvr>"]) {
		const at = clean.indexOf(after);
		if (at >= 0) return clean.slice(0, at + after.length) + timing + clean.slice(at + after.length);
	}
	const end = clean.lastIndexOf("</p:sld>");
	return end < 0 ? xml : clean.slice(0, end) + timing + clean.slice(end);
}

// ── 자동 맞춤 ──────────────────────────────────────────────────────────
// PowerPoint 는 글상자의 bodyPr 안에 자동 맞춤을 둔다: normAutofit(넘칠 때 텍스트 크기 조정 · fontScale 은 1/1000 %) · spAutoFit(도형을 텍스트 크기에 맞춤).
// pptxgenjs 는 fontScale 을 쓰지 못해 다 쓴 XML 에 넣는다. 글자 크기는 원래대로 두었으니(rt.js) PowerPoint 가 이 비율로 줄여 웹과 같게 그리고, 글을 고치면 다시 맞춘다

/** 자동 맞춤 → bodyPr 안 요소 */
export function fitXml(mode: string, scale: number) {
	if (mode === "grow") return "<a:spAutoFit/>";
	if (mode !== "shrink") return "";
	const fs = Math.round(Math.max(0.25, Math.min(1, scale)) * 100) * 1000;
	return fs >= 100000 ? "<a:normAutofit/>" : `<a:normAutofit fontScale="${fs}"/>`;
}

/** 단 — 글상자 bodyPr 의 numCol(단 수) · spcCol(단 사이 간격 EMU). PowerPoint 「홈 › 단락 › 단」과 같은 값 (2026.12.02) */
export function putCols(sp: Element, n: number, gapPx: number) {
	const body = kid(sp, "txBody"), pr = body && kid(body, "bodyPr");
	if (!pr || !(n > 1)) return;
	pr.setAttribute("numCol", String(Math.min(16, Math.round(n))));
	pr.setAttribute("spcCol", String(Math.round(Math.max(0, gapPx) * 9525)));
}

/** 글상자(<p:sp>)의 bodyPr 에 자동 맞춤을 넣는다 — 있던 자동 맞춤은 바꾼다 */
function putAutofit(sp: Element, xml: string) {
	const body = kid(sp, "txBody"), pr = body && kid(body, "bodyPr");
	if (!pr || !xml) return;
	for (const k of ["noAutofit", "normAutofit", "spAutoFit"]) kid(pr, k)?.remove();
	const [e] = [...new DOMParser().parseFromString(`<w xmlns:a="${NS_A}">${xml}</w>`, "application/xml").documentElement.children];
	// 스키마 차례: prstTxWarp 뒤 · scene3d · sp3d · flatTx · extLst 앞
	const before = [...pr.children].find((c) => ["scene3d", "sp3d", "flatTx", "extLst"].includes(c.localName)) || null;
	pr.insertBefore(sp.ownerDocument.importNode(e, true), before);
}

// ── 도형 채우기 · 화살촉 ──────────────────────────────────────────────
// pptxgenjs 는 도형 채우기를 단색으로만 쓰고 화살촉 크기를 쓰지 못한다. 다 쓴 슬라이드 XML 에서 도형 순번으로 찾아 PowerPoint 꼴로 바꾼다 (2026.12.01).
//   그라데이션 → <a:gradFill> (선형 lin · 방사형 path circle) · 그림 · 질감 → <a:blipFill> (질감은 tile, 꽉 채우기는 srcRect 로 자른다)
//   화살촉 크기 → <a:headEnd> · <a:tailEnd> 의 w · len (sm · med · lg)

/** rt.js bgOf 가 읽은 바탕 — 그라데이션(각은 CSS 각: 0 = 위로, 시계 방향) 또는 그림(데이터 주소 · 원본 크기) */
export interface BgFill {
	grad?: { radial: boolean; angle: number; stops: { pos: number; hex: string; alpha: number }[] };
	pic?: { data: string; mode: "tile" | "cover" | "stretch"; iw: number; ih: number; alpha: number };
}
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** CSS 그라데이션 각 → DrawingML lin ang. CSS 는 0 이 위로 · 90 이 오른쪽으로, DrawingML 은 0 이 오른쪽으로 · 90 이 아래로(1/60000 도) */
export const linAng = (cssDeg: number) => Math.round(((((cssDeg - 90) % 360) + 360) % 360) * 60000);

export function gradXml(g: NonNullable<BgFill["grad"]>) {
	const gs = g.stops.map((s) => `<a:gs pos="${Math.round(s.pos * 100000)}"><a:srgbClr val="${s.hex}">${s.alpha < 1 ? `<a:alpha val="${Math.round(s.alpha * 100000)}"/>` : ""}</a:srgbClr></a:gs>`).join("");
	const shade = g.radial ? `<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>` : `<a:lin ang="${linAng(g.angle)}" scaled="0"/>`;
	return `<a:gradFill flip="none" rotWithShape="1"><a:gsLst>${gs}</a:gsLst>${shade}<a:tileRect/></a:gradFill>`;
}

/** 꽉 채우기(cover) — 가운데를 두고 상자 비율에 맞게 원본을 잘라 낼 몫 (1/1000 %) */
export function coverRect(iw: number, ih: number, bw: number, bh: number) {
	const k = Math.max(bw / iw, bh / ih);
	const x = Math.max(0, Math.round(((iw - bw / k) / 2 / iw) * 100000)), y = Math.max(0, Math.round(((ih - bh / k) / 2 / ih) * 100000));
	return { l: x, t: y, r: x, b: y };
}

export function blipXml(rId: string, mode: "tile" | "cover" | "stretch", alpha: number, rect: { l: number; t: number; r: number; b: number } | null) {
	const blip = `<a:blip r:embed="${rId}">${alpha < 1 ? `<a:alphaModFix amt="${Math.round(alpha * 100000)}"/>` : ""}</a:blip>`;
	// 질감 — 그림 1px = 쪽 1px (둘 다 96dpi) 로 바둑판처럼 깐다
	if (mode === "tile") return `<a:blipFill dpi="0" rotWithShape="1">${blip}<a:srcRect/><a:tile tx="0" ty="0" sx="100000" sy="100000" flip="none" algn="tl"/></a:blipFill>`;
	const sr = rect ? `<a:srcRect l="${rect.l}" t="${rect.t}" r="${rect.r}" b="${rect.b}"/>` : "<a:srcRect/>";
	return `<a:blipFill dpi="0" rotWithShape="1">${blip}${sr}<a:stretch><a:fillRect/></a:stretch></a:blipFill>`;
}

/** 모양 도형의 조절값: prstGeom 의 avLst 에 adj(하나) · adj1 · adj2(둘). 값은 PowerPoint 와 같은 100000 분율 (rt.js ADJ) */
export function adjXml(adj: number[]) {
	const v = adj.map((x) => Math.round(Number(x) || 0));
	return v.map((x, k) => `<a:gd name="adj${v.length > 1 ? k + 1 : ""}" fmla="val ${x}"/>`).join("");
}
function putAdj(sp: Element, adj: number[]) {
	const geom = kid(sp, "spPr") && kid(kid(sp, "spPr")!, "prstGeom");
	if (!geom) return;
	let av = kid(geom, "avLst");
	if (!av) { av = sp.ownerDocument.createElementNS(NS_A, "a:avLst"); geom.append(av); }
	const doc = new DOMParser().parseFromString(`<w xmlns:a="${NS_A}">${adjXml(adj)}</w>`, "application/xml");
	av.replaceChildren(...[...doc.documentElement.children].map((e) => sp.ownerDocument.importNode(e, true)));
}

/** 도형의 채우기를 바꾼다 — spPr 안 채우기 자리(모양 뒤 · 윤곽선 앞) */
function putFill(sp: Element, xml: string) {
	const pr = kid(sp, "spPr");
	if (!pr) return;
	for (const c of [...pr.children]) if (["noFill", "solidFill", "gradFill", "blipFill", "pattFill", "grpFill"].includes(c.localName)) c.remove();
	const [e] = [...new DOMParser().parseFromString(`<w xmlns:a="${NS_A}" xmlns:r="${NS_R}">${xml}</w>`, "application/xml").documentElement.children];
	const before = [...pr.children].find((c) => ["ln", "effectLst", "effectDag", "scene3d", "sp3d", "extLst"].includes(c.localName)) || null;
	pr.insertBefore(sp.ownerDocument.importNode(e, true), before);
}

/** 채우기 그림을 PPTX 에 넣고 그 쪽에서 가리킬 관계 번호를 돌려준다. 같은 그림은 나중에 dedupeMedia 가 하나로 합친다 */
let fillSeq = 0;
async function addFillMedia(zip: JSZip, slideNo: number, dataUrl: string): Promise<string> {
	const m = /^data:image\/(png|jpe?g|gif);base64,(.*)$/.exec(dataUrl);
	if (!m) throw new Error("fill image");
	const ext = m[1] === "jpeg" ? "jpg" : m[1];
	const n = ++fillSeq;
	zip.file(`ppt/media/fill${slideNo}-${n}.${ext}`, m[2], { base64: true });
	const relPath = `ppt/slides/_rels/slide${slideNo}.xml.rels`;
	const rels = (await zip.file(relPath)?.async("string")) || `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
	const id = `rIdFill${n}`;
	zip.file(relPath, rels.replace("</Relationships>", `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/fill${slideNo}-${n}.${ext}"/></Relationships>`));
	// 그 확장자의 내용 형식이 없으면 PowerPoint 가 파일을 고쳐야 한다고 묻는다
	const ct = await zip.file("[Content_Types].xml")!.async("string");
	const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
	if (!new RegExp(`Extension="${ext}"`, "i").test(ct)) zip.file("[Content_Types].xml", ct.replace("<Default ", `<Default Extension="${ext}" ContentType="${mime}"/><Default `));
	return id;
}

/** CSS 그림자(x · y · 흐림 px, 색) → pptxgenjs 바깥 그림자 — 거리 · 방향은 x · y 어긋남에서, 흐림은 CSS blur 그대로 */
const shadowOf = (sh: { x: number; y: number; blur: number; hex: string; alpha: number }) => ({
	type: "outer", color: sh.hex, opacity: sh.alpha, blur: PT(sh.blur),
	offset: PT(Math.hypot(sh.x, sh.y)), angle: Math.round(((Math.atan2(sh.y, sh.x) * 180) / Math.PI + 360) % 360),
});

// ── 도형 효과 (2026.12.01) ── 네온 · 부드러운 가장자리 · 반사. 그림자는 pptxgenjs 가 쓴 outerShdw 를 그대로 둔다.
// effectLst 안 차례는 스키마대로 glow · outerShdw · reflection · softEdge
/** rt.js fxItem — 네온(반지름 px · 색) · 부드러운 가장자리(px) · 반사 종류 */
export interface Fx { glow: { r: number; hex: string; alpha: number } | null; soft: number; reflect: "tight" | "half" | "full" | null; bevel?: string | null }
/** 반사 — PowerPoint 갤러리의 근접 반사(터치) · 4pt 오프셋 절반 반사 · 전체 반사 (rt.js REFLECT 와 같은 몫) */
const REFLECTS = { tight: { end: 35000, dist: 0 }, half: { end: 55000, dist: 50800 }, full: { end: 90000, dist: 0 } };
export function fxXml(fx: Fx) {
	const glow = fx.glow ? `<a:glow rad="${Math.round(fx.glow.r * EMU)}"><a:srgbClr val="${fx.glow.hex}"><a:alpha val="${Math.round(Math.min(1, fx.glow.alpha) * 100000)}"/></a:srgbClr></a:glow>` : "";
	const k = fx.reflect ? REFLECTS[fx.reflect] : null;
	const reflection = k ? `<a:reflection blurRad="6350" stA="50000" endA="300" endPos="${k.end}" dist="${k.dist}" dir="5400000" sy="-100000" algn="bl" rotWithShape="0"/>` : "";
	const soft = fx.soft ? `<a:softEdge rad="${Math.round(fx.soft * EMU)}"/>` : "";
	return { glow, reflection, soft };
}
/** 도형의 효과 목록을 다시 쓴다 — 있던 바깥 그림자는 살린다 */
function putEffects(sp: Element, parts: ReturnType<typeof fxXml>) {
	const pr = kid(sp, "spPr");
	if (!pr) return;
	const old = kid(pr, "effectLst");
	const shadow = old ? [...old.children].find((c) => c.localName === "outerShdw") : undefined;
	const shadowXml = shadow ? new XMLSerializer().serializeToString(shadow) : "";
	old?.remove();
	const [e] = [...new DOMParser().parseFromString(`<w xmlns:a="${NS_A}"><a:effectLst>${parts.glow}${shadowXml}${parts.reflection}${parts.soft}</a:effectLst></w>`, "application/xml").documentElement.children];
	// 스키마 차례: ln 뒤 · scene3d · sp3d · extLst 앞
	const before = [...pr.children].find((c) => ["scene3d", "sp3d", "extLst"].includes(c.localName)) || null;
	pr.insertBefore(sp.ownerDocument.importNode(e, true), before);
}

// ── 입체 효과 · 3차원 회전 (2026.12.02) ── rt.js BEVEL · CAM 의 이름이 곧 PowerPoint 미리 설정 이름이다 (bevelT prst · camera prst).
// 입체 효과만 켰으면 카메라는 정면(orthographicFront). 빛은 PowerPoint 기본(3점 · 위). 입체 효과 너비 · 높이는 갤러리 기본 6pt
const BEVELS = new Set(["circle", "relaxedInset", "angle", "softRound", "convex", "slope"]);
const CAMS = new Set(["isometricLeftDown", "isometricRightUp", "isometricOffAxis1Left", "isometricOffAxis1Right", "isometricOffAxis2Left", "isometricOffAxis2Right", "perspectiveLeft", "perspectiveRight", "perspectiveAbove", "perspectiveBelow", "perspectiveRelaxed", "perspectiveRelaxedModerately"]);
export function s3dXml(cam: string | null, bevel: string | null) {
	const c = cam && CAMS.has(cam) ? cam : null, b = bevel && BEVELS.has(bevel) ? bevel : null;
	if (!c && !b) return "";
	const scene = `<a:scene3d><a:camera prst="${c || "orthographicFront"}"/><a:lightRig rig="threePt" dir="t"/></a:scene3d>`;
	return scene + (b ? `<a:sp3d><a:bevelT w="76200" h="76200" prst="${b}"/></a:sp3d>` : "");
}
/** 도형의 spPr 에 scene3d · sp3d 를 넣는다 — 스키마 차례: effectLst 뒤 · extLst 앞 */
function put3d(sp: Element, cam: string | null, bevel: string | null) {
	const pr = kid(sp, "spPr"), xml = s3dXml(cam, bevel);
	if (!pr || !xml) return;
	for (const c of [...pr.children]) if (c.localName === "scene3d" || c.localName === "sp3d") c.remove();
	const before = kid(pr, "extLst") || null;
	for (const e of [...new DOMParser().parseFromString(`<w xmlns:a="${NS_A}">${xml}</w>`, "application/xml").documentElement.children]) pr.insertBefore(sp.ownerDocument.importNode(e, true), before);
}

/** 연필 잉크의 선 — PowerPoint 선의 무늬 채우기(60%) · 무늬 사이는 같은 색 25% 로 비친다. 화면의 결(잡음 필터)과 무늬는 다르지만
 *  PowerPoint 에서도 연필처럼 거친 선으로 보인다 (2026.12.02 PowerPoint 로 그려 보고 고른 무늬). 고칠 때는 PowerPoint 「선 › 무늬」 */
export function pencilXml(hex: string, alpha: number) {
	const a = (v: number) => (v < 1 ? `<a:alpha val="${Math.round(v * 100000)}"/>` : "");
	return `<a:pattFill prst="pct60"><a:fgClr><a:srgbClr val="${hex}">${a(alpha)}</a:srgbClr></a:fgClr><a:bgClr><a:srgbClr val="${hex}">${a(alpha * 0.25)}</a:srgbClr></a:bgClr></a:pattFill>`;
}
function pencilLine(sp: Element, hex: string, alpha: number) {
	const ln = kid(sp, "spPr") && kid(kid(sp, "spPr")!, "ln");
	if (!ln) return;
	for (const c of [...ln.children]) if (["noFill", "solidFill", "gradFill", "pattFill"].includes(c.localName)) c.remove();
	const [e] = [...new DOMParser().parseFromString(`<w xmlns:a="${NS_A}">${pencilXml(hex, alpha)}</w>`, "application/xml").documentElement.children];
	// 스키마 차례: 채우기가 ln 의 맨 앞 (prstDash · 이음 · 끝 모양보다 앞)
	ln.insertBefore(sp.ownerDocument.importNode(e, true), ln.firstElementChild);
}

/** 화살촉 크기 — 선의 ln 안 headEnd · tailEnd 에 w · len */
function putHeadSize(sp: Element, size: string) {
	const ln = kid(sp, "spPr") && kid(kid(sp, "spPr")!, "ln");
	if (!ln) return;
	for (const c of [...ln.children]) if (c.localName === "headEnd" || c.localName === "tailEnd") { c.setAttribute("w", size); c.setAttribute("len", size); }
}

// ── 그림 서식 ──────────────────────────────────────────────────────────
// pptxgenjs 는 그림에 자르기 · 밝기 · 테두리를 달지 못한다. 다 쓴 슬라이드 XML 의 <p:pic> 에 PowerPoint 가 쓰는 꼴 그대로 넣는다:
//   blipFill › blip 안에 alphaModFix(투명도) · grayscl(회색조) · lum(밝기 · 대비) · duotone(세피아 · 강조색으로 다시 칠하기), blip 뒤에 srcRect(자르기). 채도 · 흐리게는 그림 픽셀에 입힌다
//   spPr 안에 prstGeom(사각형 · 타원 · 둥근 사각형) · ln(테두리) · effectLst(그림자)
// 밝기 · 대비는 웹(CSS brightness · contrast 는 곱하기)과 PowerPoint(lum 은 더하기에 가깝다)의 셈이 달라 조금 다르게 보인다

/** rt.js picItem 이 잰 그림 서식 — crop 은 [위, 오른쪽, 아래, 왼쪽] 원본에 대한 비율, bright · contrast 는 -1~1 */
export interface PicFmt {
	crop: number[]; bright: number; contrast: number; gray: boolean; alpha: number;
	/** 다시 칠하기 세피아 — 2026.12.01. 채도 · 흐리게는 그림 픽셀에 입혀 오므로 여기 없다 */
	sepia?: boolean;
	/** 강조색으로 다시 칠하기 — 2026.12.02. hex 는 쪽에서 푼 테마 색(# 없이), dark 면 「어둡게」(강조색 → 흰색) · 아니면 「밝게」(검정 → 강조색) */
	recolor?: { hex: string; dark: boolean } | null;
	line: { hex: string; alpha: number; w: number; dash: string } | null;
	radius: number; round: boolean; shadow: { x: number; y: number; blur: number; hex: string; alpha: number } | null;
}

const EMU = 9525;
const pct = (v: number) => Math.round(v * 100000);
const clr = (hex: string, alpha = 1) => `<a:srgbClr val="${hex}">${alpha < 0.999 ? `<a:alpha val="${pct(alpha)}"/>` : ""}</a:srgbClr>`;

/** 그림 서식 → 슬라이드 XML 조각. w · h 는 그림 틀 크기(px) — 둥근 사각형의 모서리 비율을 셈한다 */
export function picParts(p: PicFmt, w: number, h: number) {
	const [t, r, b, l] = p.crop;
	const srcRect = [t, r, b, l].some((v) => v > 0.0005) ? `<a:srcRect l="${pct(l)}" t="${pct(t)}" r="${pct(r)}" b="${pct(b)}"/>` : "";
	const fx = (p.alpha < 0.999 ? `<a:alphaModFix amt="${pct(p.alpha)}"/>` : "") + (p.gray ? "<a:grayscl/>" : "") +
		(p.bright || p.contrast ? `<a:lum bright="${pct(p.bright)}" contrast="${pct(p.contrast)}"/>` : "") +
		// 세피아 — PowerPoint 「다시 칠하기 › 세피아」가 쓰는 두 색(검정 · 엷은 갈색)
		(p.sepia ? `<a:duotone><a:prstClr val="black"/><a:srgbClr val="D9C3A5"><a:tint val="50000"/><a:satMod val="180000"/></a:srgbClr></a:duotone>` : "") +
		// 강조색으로 다시 칠하기 — PowerPoint 「다시 칠하기 › 강조 n 어둡게 · 밝게」와 같은 두 색 (어둡게: 45% 음영 · 채도 135% → 흰색, 밝게: 검정 → 45% 밝게 · 채도 400%).
		// 테마 색(schemeClr)이 아니라 색 값으로 쓴다 — 내보낸 PPTX 의 테마는 덱의 테마가 아니다. PowerPoint 에서 다시 칠하기를 다른 것으로 고를 수 있다
		(p.recolor ? (p.recolor.dark
			? `<a:duotone><a:srgbClr val="${p.recolor.hex}"><a:shade val="45000"/><a:satMod val="135000"/></a:srgbClr><a:prstClr val="white"/></a:duotone>`
			: `<a:duotone><a:prstClr val="black"/><a:srgbClr val="${p.recolor.hex}"><a:tint val="45000"/><a:satMod val="400000"/></a:srgbClr></a:duotone>`) : "");
	// 채도 · 흐리게는 여기서 쓰지 않는다 — 내보낼 때 그림 픽셀에 입혀 넘긴다 (rt.js picItem). blip 안의 hsl · blur 는 PowerPoint 가
	// 채도를 회색 · 검정으로, 흐리게를 빈 그림으로 그렸고, 2010 그림 효과(a14:imgEffect)는 효과를 입힌 결과를 본 그림으로 둬야 해서 소용이 없었다 (2026.12.01 PowerPoint 쪽 그림으로 확인)
	// 둥근 사각형의 adj 는 짧은 변에 대한 모서리 반지름 비율(최대 0.5)
	const geom = p.round ? { prst: "ellipse", adj: null } : p.radius > 0.5 ? { prst: "roundRect", adj: Math.min(50000, Math.round((p.radius / Math.max(1, Math.min(w, h))) * 100000)) } : { prst: "rect", adj: null };
	const ln = p.line ? `<a:ln w="${Math.round(p.line.w * EMU)}"><a:solidFill>${clr(p.line.hex, p.line.alpha)}</a:solidFill>${p.line.dash === "dashed" ? `<a:prstDash val="dash"/>` : p.line.dash === "dotted" ? `<a:prstDash val="sysDot"/>` : ""}</a:ln>` : "";
	const sh = p.shadow;
	const effect = sh ? `<a:effectLst><a:outerShdw blurRad="${Math.round(sh.blur * EMU)}" dist="${Math.round(Math.hypot(sh.x, sh.y) * EMU)}" dir="${Math.round((((Math.atan2(sh.y, sh.x) * 180) / Math.PI + 360) % 360) * 60000)}" algn="ctr" rotWithShape="0">${clr(sh.hex, sh.alpha)}</a:outerShdw></a:effectLst>` : "";
	return { srcRect, fx, geom, ln, effect };
}

/** <p:pic> 하나에 그림 서식 조각을 넣는다 — 있던 같은 요소는 바꾼다 */
function stylePic(pic: Element, parts: ReturnType<typeof picParts>) {
	const doc = pic.ownerDocument;
	const frag = (xml: string) => xml ? [...new DOMParser().parseFromString(`<w xmlns:a="${NS_A}">${xml}</w>`, "application/xml").documentElement.children].map((e) => doc.importNode(e, true)) : [];
	const blipFill = kid(pic, "blipFill"), blip = blipFill && kid(blipFill, "blip");
	if (blipFill && blip) {
		const ext = kid(blip, "extLst") || null;
		for (const e of frag(parts.fx)) blip.insertBefore(e, ext);
		kid(blipFill, "srcRect")?.remove();
		const [src] = frag(parts.srcRect);
		if (src) blipFill.insertBefore(src, blip.nextSibling);
	}
	const spPr = kid(pic, "spPr");
	const geom = spPr && kid(spPr, "prstGeom");
	if (!spPr || !geom) return;
	geom.setAttribute("prst", parts.geom.prst);
	let av = kid(geom, "avLst");
	if (!av) { av = doc.createElementNS(NS_A, "a:avLst"); geom.append(av); }
	av.replaceChildren(...frag(parts.geom.adj != null ? `<a:gd name="adj" fmla="val ${parts.geom.adj}"/>` : ""));
	kid(spPr, "ln")?.remove();
	kid(spPr, "effectLst")?.remove();
	// 스키마 차례: xfrm · prstGeom · (채우기) · ln · effectLst
	let at: Node | null = geom.nextSibling;
	while (at && at.nodeType === 1 && /Fill$/.test((at as Element).localName)) at = at.nextSibling;
	for (const e of [...frag(parts.ln), ...frag(parts.effect)]) spPr.insertBefore(e, at);
}

// ── 그룹 묶기 ──────────────────────────────────────────────────────────
// pptxgenjs 는 그룹을 만들지 못한다. 다 쓴 PPTX 의 슬라이드 XML 에서 도형을 <p:grpSp> 로 감싼다.
// 묶음 기준: 같은 요소에서 나온 도형이 둘 이상이면 그 요소가 그룹이 된다. 단
//   · 쪽 전체를 감싸는 요소는 묶지 않는다 — 모든 도형이 한 그룹이면 하나만 고르기가 늘 두 번 클릭이 된다
//   · 자식 하나만 감싼 겉 요소(같은 도형을 담은 묶음)는 안쪽 하나로 합친다 — 그룹 안에 그룹만 하나 든 껍데기를 만들지 않는다

const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";

type GNode = { id: number; kids: (GNode | number)[] };

/** 도형마다의 사슬(겉 → 안 요소 번호) → 묶음 나무. 잎은 도형 순번 */
function groupTree(chains: number[][]): (GNode | number)[] {
	const count = new Map<number, number>();
	for (const c of chains) for (const id of c) count.set(id, (count.get(id) || 0) + 1);
	const top: (GNode | number)[] = [];
	chains.forEach((chain, i) => {
		let list = top, prev = chains.length;
		for (const id of chain) {
			const n = count.get(id)!;
			if (n < 2 || n >= prev) continue;
			prev = n;
			// 한 요소의 도형은 줄지어 나오므로 같은 묶음은 늘 목록 끝에 있다
			const last = list[list.length - 1];
			let g = typeof last === "object" && last.id === id ? last : null;
			if (!g) { g = { id, kids: [] }; list.push(g); }
			list = g.kids;
		}
		list.push(i);
	});
	return top;
}

const kid = (el: Element, name: string) => [...el.children].find((c) => c.localName === name);
/** 도형 하나의 자리(EMU) — sp · pic · cxnSp 는 spPr, 표는 xfrm, 그룹은 grpSpPr */
function boundsOf(el: Element) {
	const pr = el.localName === "graphicFrame" ? el : kid(el, el.localName === "grpSp" ? "grpSpPr" : "spPr");
	const xf = pr && kid(pr, "xfrm");
	const off = xf && kid(xf, "off"), ext = xf && kid(xf, "ext");
	if (!off || !ext) return null;
	const x = +off.getAttribute("x")!, y = +off.getAttribute("y")!;
	return { x, y, r: x + +ext.getAttribute("cx")!, b: y + +ext.getAttribute("cy")! };
}

/** 차트 XML 에 pptxgenjs 가 못 쓰는 것(추세선 · 오차 막대 · c:style)을 넣는다. 쪽의 차트 관계를 rId 차례(= addChart 차례)로 짝짓는다 —
 *  차트 파일 번호는 pptxgenjs 가 내보내기를 거듭해도 이어 세므로(chart12.xml …) 쪽 차례로 셀 수 없다 */
export async function putCharts(zip: JSZip, charts: { spec: ChartSpec; look: ChartLook }[][]): Promise<boolean> {
	let changed = false;
	for (let i = 0; i < charts.length; i++) {
		if (!charts[i].length) continue;
		const rels = await zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`)?.async("string");
		if (!rels) continue;
		const targets = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0])
			.filter((r) => /relationships\/chart"/.test(r))
			.map((r) => ({ n: +(r.match(/Id="rId(\d+)"/)?.[1] ?? 0), to: r.match(/Target="([^"]+)"/)?.[1] ?? "" }))
			.sort((a, b) => a.n - b.n);
		for (let k = 0; k < Math.min(targets.length, charts[i].length); k++) {
			const path = targets[k].to.startsWith("/") ? targets[k].to.slice(1) : `ppt/${targets[k].to.replace(/^\.\.\//, "")}`;
			const f = zip.file(path);
			if (!f) continue;
			const xml = await f.async("string");
			const out = chartXml(xml, charts[i][k].spec, charts[i][k].look);
			if (out !== xml) { zip.file(path, out); changed = true; }
		}
	}
	return changed;
}

/** 다 쓴 PPTX 손보기 — 도형 묶기 · 애니메이션 · 같은 그림 합치기 · 전환. 바꾼 것이 없으면 그대로 돌려준다 */
async function tidyZip(data: Uint8Array, plan: (Plan | null)[], trans: (Transition | undefined)[], fields: Fld[][] = [], secs: Range[] = [], guides?: { x: number[]; y: number[] }, ids: string[] = [], deck?: Deck, charts: { spec: ChartSpec; look: ChartLook }[][] = []): Promise<Uint8Array> {
	const zip = await JSZip.loadAsync(data);
	const charted = await putCharts(zip, charts).catch((e) => { console.warn("chart", e); return false; });
	const grouped = await groupSlides(zip, plan, ids).catch((e) => { console.warn("group", e); return false; });
	// 글 조각의 쇼 이동(#jump) — pptxgenjs 는 표지 주소로 넣었다. 관계를 걷고 PowerPoint 쇼 이동으로 (links.ts putJumps)
	const jumped = (await Promise.all(plan.map(async (_, i) => {
		const sf = zip.file(`ppt/slides/slide${i + 1}.xml`), rf = zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`);
		if (!sf || !rf) return false;
		const rels = await rf.async("string");
		if (!rels.includes(JUMP_MARK)) return false;
		const out = putJumps(await sf.async("string"), rels);
		zip.file(`ppt/slides/slide${i + 1}.xml`, out.xml);
		zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, out.rels);
		return true;
	}))).some(Boolean);
	// 수식 — 묶기 · 애니메이션 뒤에 (그 둘은 도형 번호를 매기고 XML 을 다시 쓴다. 수식 칸은 같은 번호를 그대로 지닌다)
	const eqDone = await Promise.all(plan.map(async (p, i) => {
		const f = p?.eqs.length && zip.file(`ppt/slides/slide${i + 1}.xml`);
		if (!f) return false;
		zip.file(`ppt/slides/slide${i + 1}.xml`, putEquations(await f.async("string"), p!.eqs));
		return true;
	}));
	// 머리글/바닥글 필드 — 묶기 뒤에 (묶기는 슬라이드 XML 을 통째로 다시 쓴다). 표지 글은 묶기와 상관없이 글 조각 안에 그대로 있다
	const fielded = (await Promise.all(fields.map(async (flds, i) => {
		const f = flds.length && zip.file(`ppt/slides/slide${i + 1}.xml`);
		if (!f) return false;
		zip.file(`ppt/slides/slide${i + 1}.xml`, putFields(await f.async("string"), flds, i));
		return true;
	}))).some(Boolean);
	const merged = await dedupeMedia(zip);
	// 화면 전환 — 묶기 뒤에 넣는다(묶기는 슬라이드 XML 을 통째로 다시 쓴다)
	// 2026.12.01 : 쪽 XML 을 한 쪽씩 차례로 풀던 것을 한꺼번에 푼다 (「모든 슬라이드에 적용」 뒤 긴 덱)
	const done = await Promise.all(trans.map(async (tr, i) => {
		const f = tr && zip.file(`ppt/slides/slide${i + 1}.xml`);
		if (!f) return false;
		zip.file(`ppt/slides/slide${i + 1}.xml`, putTransition(await f.async("string"), tr));
		return true;
	}));
	const moved = done.some(Boolean);
	// 구역 — PowerPoint 2010 구역(p14:sectionLst). 슬라이드 차례는 presentation.xml 의 sldIdLst 차례와 같다 (pptxgenjs 가 쪽을 넣은 차례)
	let presChanged = false;
	if (secs.length) {
		const f = zip.file("ppt/presentation.xml");
		if (f) {
			const pres = await f.async("string");
			const ids = [...pres.matchAll(/<p:sldId\b[^>]*\bid="(\d+)"/g)].map((m) => m[1]);
			if (ids.length === (secs[secs.length - 1]?.to ?? 0)) { zip.file("ppt/presentation.xml", putSections(pres, sectionXml(secs, ids))); presChanged = true; }
			else console.warn(`sections: 슬라이드 ${ids.length} ≠ ${secs[secs.length - 1]?.to}`);
		}
	}
	// 안내선 — PowerPoint 2013 안내선(p15:sldGuideLst). 쪽 px 를 PowerPoint 자리 단위(1/8 pt)로
	const gx = guideXml(guides);
	if (gx) {
		const f = zip.file("ppt/presentation.xml");
		if (f) { zip.file("ppt/presentation.xml", putGuides(await f.async("string"), gx)); presChanged = true; }
	}
	// 슬라이드 쇼 설정 · 쇼 재구성 (showSetup.ts) — 설정은 presProps.xml 의 showPr, 쇼 재구성은 presentation.xml 의 custShowLst
	if (deck?.show) {
		const f = zip.file("ppt/presProps.xml");
		if (f) { zip.file("ppt/presProps.xml", putShowPr(await f.async("string"), deck)); presChanged = true; }
	}
	if (deck?.customShows?.length) {
		const f = zip.file("ppt/presentation.xml");
		if (f) { zip.file("ppt/presentation.xml", putCustShows(await f.async("string"), deck)); presChanged = true; }
	}
	// 슬라이드 시작 번호 · 「메모 및 유인물」 머리글/바닥글 (headerFooter.ts) — 메모 마스터 · 메모 쪽 · 유인물 마스터
	if (deck && (firstNumOf(deck) !== 1 || deck.hfNotes)) { await putNotesHf(zip, deck); presChanged = true; }
	if (!grouped && !merged && !moved && !fielded && !presChanged && !eqDone.some(Boolean) && !jumped && !charted) return data;
	// 그림은 이미 압축된 꼴(PNG · JPEG)이라 다시 DEFLATE 해도 작아지지 않고 시간만 든다 — 그대로(STORE) 담는다
	for (const n of Object.keys(zip.files)) {
		if (n.startsWith("ppt/media/") && !zip.files[n].dir) zip.file(n, await zip.file(n)!.async("uint8array"), { compression: "STORE" });
	}
	return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** 슬라이드 시작 번호와 「메모 및 유인물」 머리글/바닥글을 zip 에 넣는다.
 *  유인물 마스터는 pptxgenjs 가 만들지 않아 새로 더한다 — 테마는 슬라이드 테마를 복사해 따로 둔다(PowerPoint 도 마스터마다 테마 파일이 하나다) */
export async function putNotesHf(zip: JSZip, deck: Deck) {
	const presF = zip.file("ppt/presentation.xml");
	if (!presF) return;
	let pres = putFirstNum(await presF.async("string"), firstNumOf(deck));
	const hf = deck.hfNotes;
	if (hf) {
		// pptxgenjs 는 메모 크기(notesSz)를 쪽 크기를 뒤집어 쓴다(1280 × 720 쪽이면 7.5 × 13.3in) — 그런데 메모 마스터의 개체 틀은 PowerPoint 기본
		// 7.5 × 10in 자리에 있어 바닥글 · 번호가 쪽 가운데쯤에 뜬다. 머리글/바닥글을 낼 때는 PowerPoint 기본 크기로 맞춘다
		pres = pres.replace(/<p:notesSz cx="\d+" cy="\d+"\/>/, `<p:notesSz cx="6858000" cy="9144000"/>`);
		const nm = zip.file("ppt/notesMasters/notesMaster1.xml");
		if (nm) zip.file("ppt/notesMasters/notesMaster1.xml", putNotesMasterHf(await nm.async("string"), hf));
		await Promise.all(deck.slides.map(async (_, i) => {
			const f = zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`);
			if (f) zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`, putNotesSlideHf(await f.async("string"), hf, firstNumOf(deck) + i));
		}));
		const theme = zip.file("ppt/theme/theme1.xml");
		const relF = zip.file("ppt/_rels/presentation.xml.rels"), ctF = zip.file("[Content_Types].xml"), nmRelF = zip.file("ppt/notesMasters/_rels/notesMaster1.xml.rels");
		if (theme && relF && ctF && nmRelF && !zip.file("ppt/handoutMasters/handoutMaster1.xml")) {
			// 테마를 마스터마다 따로 — pptxgenjs 는 메모 마스터가 슬라이드 마스터의 theme1 을 같이 쓴다. 그대로 두고 메모 마스터를 읽히면 PowerPoint 가 열지 못한다 (putHandoutMaster)
			const themeXml = await theme.async("string");
			let ct = await ctF.async("string");
			const addTheme = () => {
				let t = 2;
				while (zip.file(`ppt/theme/theme${t}.xml`)) t++;
				zip.file(`ppt/theme/theme${t}.xml`, themeXml);
				ct = ct.replace("</Types>", `<Override PartName="/ppt/theme/theme${t}.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/></Types>`);
				return `theme${t}.xml`;
			};
			zip.file("ppt/notesMasters/_rels/notesMaster1.xml.rels", (await nmRelF.async("string")).replace(/theme\d+\.xml/, addTheme()));
			zip.file("ppt/handoutMasters/handoutMaster1.xml", handoutMasterXml(hf, { cx: 6858000, cy: 9144000 }));
			zip.file("ppt/handoutMasters/_rels/handoutMaster1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/${addTheme()}"/></Relationships>`);
			const rels = await relF.async("string");
			const rId = `rId${Math.max(0, ...[...rels.matchAll(/Id="rId(\d+)"/g)].map((m) => +m[1])) + 1}`;
			zip.file("ppt/_rels/presentation.xml.rels", rels.replace("</Relationships>", `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/handoutMaster" Target="handoutMasters/handoutMaster1.xml"/></Relationships>`));
			zip.file("[Content_Types].xml", ct.replace("</Types>", `<Override PartName="/ppt/handoutMasters/handoutMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.handoutMaster+xml"/></Types>`));
			pres = putHandoutMaster(pres, rId);
		}
	}
	zip.file("ppt/presentation.xml", pres);
}

/** 같은 그림은 한 파일로 — pptxgenjs 는 쪽마다(같은 로고 · 같은 사진이어도) 그림 파일을 따로 넣는다.
 *  내용(SHA-1 · 크기)이 같으면 첫 파일만 두고 관계(rels)의 대상을 그리로 돌린다 */
async function dedupeMedia(zip: JSZip): Promise<boolean> {
	const media = Object.keys(zip.files).filter((n) => n.startsWith("ppt/media/") && !zip.files[n].dir);
	if (media.length < 2) return false;
	const first = new Map<string, string>();
	const alias = new Map<string, string>();
	for (const n of media) {
		const bytes = await zip.file(n)!.async("uint8array");
		const h = [...new Uint8Array(await crypto.subtle.digest("SHA-1", bytes as BufferSource))].map((b) => b.toString(16).padStart(2, "0")).join("") + ":" + bytes.length;
		const k = first.get(h);
		if (k) alias.set(n, k);
		else first.set(h, n);
	}
	if (!alias.size) return false;
	for (const n of Object.keys(zip.files).filter((n) => n.endsWith(".rels"))) {
		const x = await zip.file(n)!.async("string");
		// 「"」 까지 맞춘다 — image-1-1 이 image-1-10 의 앞부분과 섞이지 않게
		let y = x;
		for (const [dup, keep] of alias) y = y.split(`media/${dup.slice("ppt/media/".length)}"`).join(`media/${keep.slice("ppt/media/".length)}"`);
		if (y !== x) zip.file(n, y);
	}
	for (const dup of alias.keys()) zip.remove(dup);
	return true;
}

/** 쪽 하나를 손볼 거리 — 도형마다의 묶음 사슬(겉 → 안 요소 번호) · 묶음 이름 · 애니메이션을 단 요소 번호와 효과 (문서 차례) */
/** marks — 선택 창의 숨기기 · 이름을 단 요소 (rt.js extract) · links · alts — 도형 링크 · 동작 설정 · 대체 텍스트를 단 요소 */
interface Plan { chains: number[][]; names: Record<number, string>; marks: { g: number; hide: boolean; name: string; id?: string }[]; anims: { g: number; anim: Anim; paras: number[] }[]; pics: { i: number; fmt: PicFmt; w: number; h: number }[]; fits: { i: number; mode: string; scale: number }[]; eqs: Eq[]; medias: Med[]; fills: { i: number; bg: BgFill; w: number; h: number }[]; heads: { i: number; size: string }[]; fxs: { i: number; fx: Fx }[]; adjs: { i: number; adj: number[] }[]; s3ds: { i: number; cam: string | null; bevel: string | null }[]; pencils: { i: number; hex: string; alpha: number }[]; links: { g: number; click: string | null; hover: string | null }[]; alts: { g: number; alt: string; deco: boolean }[]; tbls: TblFx[]; cols: { i: number; n: number; gap: number }[] }
/** 표 하나에 pptxgenjs 가 못 쓰는 것 — 칸마다 텍스트 방향(합친 칸이 덮은 자리는 빼고 행 차례) · 표 그림자 (2026.12.01 표 디자인 · 레이아웃) */
interface TblFx { i: number; vert: (string | null)[]; shadow: { x: number; y: number; blur: number; hex: string; alpha: number } | null }
/** 미디어 하나 — 도형 이름 · 재생 설정 · 길이(ms) */
interface Med { name: string; kind: "video" | "audio"; start: "click" | "auto"; loop: boolean; vol: number; hide: boolean; dur: number }
/** 타이밍에 쓸 미디어 — 도형 번호가 붙은 것 */
export type MediaFx = Omit<Med, "name"> & { spid: number };

/** 바이트 → base64 — 큰 영상에서 String.fromCharCode(...큰 배열) 은 호출 스택을 넘긴다. 조각으로 */
function b64(u8: Uint8Array) {
	let s = "";
	for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
	return btoa(s);
}
async function dataUrlOf(url: string): Promise<string> {
	const r = await fetch(url);
	if (!r.ok) throw new Error(url);
	return `data:${r.headers.get("content-type")?.split(";")[0] || "image/jpeg"};base64,${b64(new Uint8Array(await r.arrayBuffer()))}`;
}
/** 오디오 표지 — 쪽의 스피커 그림과 같은 모양 (rt.js SPEAKER) */
async function speakerPng(): Promise<string> {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128"><path d="M10 24h12l14-12v40L22 40H10z" fill="#4a4a4a"/><path d="M44 22a14 14 0 0 1 0 20M50 16a22 22 0 0 1 0 32" fill="none" stroke="#4a4a4a" stroke-width="4" stroke-linecap="round"/></svg>`;
	const img = new Image();
	img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
	await img.decode();
	const c = document.createElement("canvas");
	c.width = c.height = 128;
	c.getContext("2d")!.drawImage(img, 0, 0, 128, 128);
	return c.toDataURL("image/png");
}
/** 수식 칸 하나 — 글상자 이름(cNvPr name) · OMML · 맞춤 */
interface Eq { name: string; omml: string; align: "l" | "ctr" | "r" }

// ── 수식 ──────────────────────────────────────────────────────────────
// PowerPoint 는 수식을 글상자 문단 안 <a14:m><m:oMathPara> 로 쓰고, a14 를 모르는 판을 위해 mc:AlternateContent 로 감싼다.
// Choice(수식) · Fallback(식 원문 글) 두 도형은 같은 번호를 지닌다 — PowerPoint 가 쓰는 꼴과 같다. 그래서 애니메이션 대상 번호도 그대로 맞는다
const NS_MATH = "http://schemas.openxmlformats.org/officeDocument/2006/math";

/** 이름표를 단 글상자를 PowerPoint 수식 도형으로 바꾼다. 못 찾은 이름은 글상자 그대로 둔다 */
export function putEquations(xml: string, eqs: Eq[]) {
	for (const q of eqs) {
		const at = xml.indexOf(`name="${q.name}"`);
		if (at < 0) continue;
		const start = xml.lastIndexOf("<p:sp>", at), end = xml.indexOf("</p:sp>", at);
		if (start < 0 || end < 0) continue;
		const sp = xml.slice(start, end + 7);
		const jc = q.align === "ctr" ? "center" : q.align === "r" ? "right" : "left";
		const para = `<a:p><a:pPr algn="${q.align}"/><a14:m><m:oMathPara xmlns:m="${NS_MATH}"><m:oMathParaPr><m:jc m:val="${jc}"/></m:oMathParaPr>${q.omml}</m:oMathPara></a14:m></a:p>`;
		// 글상자의 문단(첫 <a:p> 부터 </p:txBody> 앞까지)만 수식 문단으로 — bodyPr · lstStyle 은 그대로 둔다
		const p0 = sp.indexOf("<a:p>"), p1 = sp.lastIndexOf("</p:txBody>");
		if (p0 < 0 || p1 < p0) continue;
		const choice = sp.slice(0, p0) + para + sp.slice(p1);
		const alt = `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14">${choice}</mc:Choice><mc:Fallback>${sp}</mc:Fallback></mc:AlternateContent>`;
		xml = xml.slice(0, start) + alt + xml.slice(end + 7);
	}
	return xml;
}

/** 표의 텍스트 방향 · 그림자 — pptxgenjs 가 쓰지 못한다. 칸(a:tc)은 합친 칸이 덮은 자리(hMerge · vMerge)를 빼면 뽑은 칸과 같은 차례다 */
export function putTblFx(frame: Element, t: Pick<TblFx, "vert" | "shadow">) {
	const tbl = frame.getElementsByTagNameNS(NS_A, "tbl")[0];
	if (!tbl) return;
	const doc = frame.ownerDocument;
	const tcs = [...tbl.getElementsByTagNameNS(NS_A, "tc")].filter((tc) => !tc.hasAttribute("hMerge") && !tc.hasAttribute("vMerge"));
	t.vert.forEach((v, k) => {
		const tc = tcs[k];
		if (!v || !tc) return;
		let pr = kid(tc, "tcPr");
		if (!pr) { pr = doc.createElementNS(NS_A, "a:tcPr"); tc.appendChild(pr); }
		pr.setAttribute("vert", v);
	});
	if (!t.shadow) return;
	// 표 그림자 — tblPr 의 effectLst (스키마 차례: 채우기 · 효과 · 표 스타일 id). 거리 · 흐림은 EMU, 방향은 1/60000 도
	let pr = kid(tbl, "tblPr");
	if (!pr) { pr = doc.createElementNS(NS_A, "a:tblPr"); tbl.insertBefore(pr, tbl.firstChild); }
	for (const old of [...pr.children].filter((c) => c.localName === "effectLst")) old.remove();
	const s = t.shadow, EMU = 9525;
	const fx = doc.createElementNS(NS_A, "a:effectLst"), sh = doc.createElementNS(NS_A, "a:outerShdw"), clr = doc.createElementNS(NS_A, "a:srgbClr"), al = doc.createElementNS(NS_A, "a:alpha");
	sh.setAttribute("blurRad", String(Math.round(s.blur * EMU)));
	sh.setAttribute("dist", String(Math.round(Math.hypot(s.x, s.y) * EMU)));
	sh.setAttribute("dir", String(Math.round((((Math.atan2(s.y, s.x) * 180) / Math.PI + 360) % 360) * 60000)));
	sh.setAttribute("algn", "tl");
	sh.setAttribute("rotWithShape", "0");
	clr.setAttribute("val", s.hex);
	al.setAttribute("val", String(Math.round(s.alpha * 100000)));
	clr.appendChild(al);
	sh.appendChild(clr);
	fx.appendChild(sh);
	const styleId = kid(pr, "tableStyleId");
	pr.insertBefore(fx, styleId ?? null);
}

// ── 도형 링크 · 동작 설정 · 대체 텍스트 ──────────────────────────────────────
// 도형 링크는 cNvPr 안 <a:hlinkClick> · <a:hlinkHover> (PowerPoint 「동작 설정」의 마우스를 클릭할 때 · 마우스를 위로 가져갈 때).
//   웹 · 메일 = 관계(hyperlink, External) · 이 문서의 슬라이드 = 관계(slide) + action="ppaction://hlinksldjump" · 쇼 이동 = 관계 없이 action="ppaction://hlinkshowjump?jump=…"
// 대체 텍스트는 cNvPr 의 descr, 장식용은 cNvPr 확장 adec:decorative (PowerPoint 2019 꼴)

/** 관계 파일에 링크 관계를 더한다. add 는 cNvPr 에 쓸 { rid, action } (못 쓸 주소면 null) */
function linkRels(text: string) {
	let changed = false;
	let n = Math.max(0, ...[...text.matchAll(/\bId="rId(\d+)"/g)].map((m) => +m[1]));
	const extra: string[] = [];
	const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
	return {
		add(href: string, ids: string[]): { rid: string; action?: string } | null {
			const t = parseLink(href);
			if (!t) return null;
			if (t.kind === "jump") return { rid: "", action: `ppaction://hlinkshowjump?jump=${PPT_JUMP[t.to]}` };
			const rid = `rId${++n}`;
			changed = true;
			if (t.kind === "url") extra.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(t.url)}" TargetMode="External"/>`);
			else {
				const k = ids.indexOf(t.id);
				if (k < 0) { n--; return null; }
				extra.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slide${k + 1}.xml"/>`);
				return { rid, action: "ppaction://hlinksldjump" };
			}
			return { rid };
		},
		changed: () => changed,
		text: () => text.replace("</Relationships>", extra.join("") + "</Relationships>"),
	};
}

/** cNvPr 에 도형 링크 · 마우스를 위로 가져갈 때 — 스키마 차례는 hlinkClick · hlinkHover · extLst */
function putShapeLinks(doc: Document, c: Element, click: { rid: string; action?: string } | null, hover: { rid: string; action?: string } | null) {
	for (const n of ["hlinkClick", "hlinkHover"]) for (const e of [...c.children].filter((x) => x.localName === n)) e.remove();
	const mk = (name: string, v: { rid: string; action?: string }) => {
		const e = doc.createElementNS(NS_A, "a:" + name);
		e.setAttributeNS(NS_R, "r:id", v.rid);
		if (v.action) e.setAttribute("action", v.action);
		return e;
	};
	const first = c.firstElementChild;
	if (hover) c.insertBefore(mk("hlinkHover", hover), first);
	if (click) c.insertBefore(mk("hlinkClick", click), c.firstElementChild);
}

/** cNvPr 에 대체 텍스트 · 장식용 */
function putAlt(doc: Document, c: Element, alt: string, deco: boolean) {
	if (alt) c.setAttribute("descr", alt); else c.removeAttribute("descr");
	if (!deco) return;
	const NS_DEC = "http://schemas.microsoft.com/office/drawing/2017/decorative";
	let ext = [...c.children].find((x) => x.localName === "extLst");
	if (!ext) { ext = doc.createElementNS(NS_A, "a:extLst"); c.appendChild(ext); }
	const e = doc.createElementNS(NS_A, "a:ext");
	e.setAttribute("uri", "{C183D7F6-B498-43B3-948B-1728B52AA6E4}");
	const d = doc.createElementNS(NS_DEC, "adec:decorative");
	d.setAttribute("val", "1");
	e.appendChild(d);
	ext.appendChild(e);
}

/** ids — 쪽 차례대로의 쪽 id. 링크의 이 문서의 슬라이드(#slide:id)를 slideN.xml 로 바꾼다 */
async function groupSlides(zip: JSZip, plan: (Plan | null)[], ids: string[] = []): Promise<boolean> {
	if (!plan.some((p) => p && (p.chains.some((c) => c.length) || p.anims.length || p.pics.length || p.fits.length || p.medias.length || p.links.length || p.alts.length || p.marks.length || p.fills.length || p.heads.length || p.fxs.length || p.adjs.length || p.s3ds.length || p.pencils.length || p.tbls.length || p.cols.length))) return false;
	let changed = false;
	for (let i = 0; i < plan.length; i++) {
		const p = plan[i];
		if (!p) continue;
		const tree = groupTree(p.chains);
		const grouping = tree.some((n) => typeof n === "object");
		if (!grouping && !p.anims.length && !p.pics.length && !p.fits.length && !p.medias.length && !p.marks.length && !p.fills.length && !p.heads.length && !p.fxs.length && !p.adjs.length && !p.s3ds.length && !p.pencils.length && !p.links.length && !p.alts.length && !p.tbls.length && !p.cols.length) continue;
		const path = `ppt/slides/slide${i + 1}.xml`;
		const file = zip.file(path);
		if (!file) continue;
		const doc = new DOMParser().parseFromString(await file.async("string"), "application/xml");
		const tbl = doc.getElementsByTagNameNS(NS_P, "spTree")[0];
		if (!tbl || doc.getElementsByTagName("parsererror").length) continue;
		const shapes = [...tbl.children].filter((c) => c.localName !== "nvGrpSpPr" && c.localName !== "grpSpPr");
		// 도형 수가 사슬 수와 다르면 어느 도형이 어느 요소인지 모른다 — 그 쪽은 묶지 않는다
		if (shapes.length !== p.chains.length) { console.warn(`group: ${i + 1}쪽 도형 ${shapes.length} ≠ ${p.chains.length}`); continue; }
		let nextId = Math.max(0, ...[...doc.getElementsByTagNameNS(NS_P, "cNvPr")].map((e) => +e.getAttribute("id")! || 0)) + 1;
		const mk = (name: string, ns = NS_P) => doc.createElementNS(ns, (ns === NS_P ? "p:" : "a:") + name);
		// 만든 그룹마다 그 안의 도형 순번 — 애니메이션을 단 요소가 어느 그룹이 되었는지 찾는다
		const made = new Map<string, Element>();
		const leaves = (n: GNode | number): number[] => (typeof n === "number" ? [n] : n.kids.flatMap(leaves));
		const build = (n: GNode | number): Element => {
			if (typeof n === "number") return shapes[n];
			const kids = n.kids.map(build);
			const bs = kids.map(boundsOf).filter(Boolean) as { x: number; y: number; r: number; b: number }[];
			const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
			const cx = Math.max(...bs.map((b) => b.r)) - x, cy = Math.max(...bs.map((b) => b.b)) - y;
			const g = mk("grpSp");
			const nv = mk("nvGrpSpPr"), c = mk("cNvPr");
			c.setAttribute("id", String(nextId++));
			c.setAttribute("name", p.names[n.id] || `Group ${n.id}`);
			nv.append(c, mk("cNvGrpSpPr"), mk("nvPr"));
			// 자식 좌표계를 바깥과 같게(chOff = off · chExt = ext) — 자식 도형 좌표를 고치지 않아도 제자리다
			const pr = mk("grpSpPr"), xf = mk("xfrm", NS_A);
			const pt = (name: string, a: string, b: string, va: number, vb: number) => { const e = mk(name, NS_A); e.setAttribute(a, String(va)); e.setAttribute(b, String(vb)); return e; };
			xf.append(pt("off", "x", "y", x, y), pt("ext", "cx", "cy", cx, cy), pt("chOff", "x", "y", x, y), pt("chExt", "cx", "cy", cx, cy));
			pr.append(xf);
			g.append(nv, pr, ...kids);
			made.set(leaves(n).join(","), g);
			return g;
		};
		// 겹침 순서를 지키려고 묶음은 그 첫 도형 자리에 넣는다 — 도형은 줄지어 있으므로 사이에 다른 도형이 끼지 않는다
		// extLst 는 spTree 맨 끝이어야 한다 — 그 앞에 넣는다
		const tail = kid(tbl, "extLst") || null;
		if (grouping) for (const n of tree) tbl.insertBefore(build(n), tail);
		for (const pc of p.pics) if (shapes[pc.i]?.localName === "pic") stylePic(shapes[pc.i], picParts(pc.fmt, pc.w, pc.h));
		for (const f of p.fits) if (shapes[f.i]) putAutofit(shapes[f.i], fitXml(f.mode, f.scale));
		for (const c of p.cols) if (shapes[c.i]) putCols(shapes[c.i], c.n, c.gap);
		for (const f of p.fills) {
			if (shapes[f.i]?.localName !== "sp") continue;
			const g = f.bg.grad, pc = f.bg.pic;
			if (g) putFill(shapes[f.i], gradXml(g));
			else if (pc) putFill(shapes[f.i], blipXml(await addFillMedia(zip, i + 1, pc.data), pc.mode, pc.alpha, pc.mode === "cover" ? coverRect(pc.iw, pc.ih, f.w, f.h) : null));
		}
		for (const h of p.heads) if (shapes[h.i]) putHeadSize(shapes[h.i], h.size);
		for (const a of p.adjs) if (shapes[a.i]?.localName === "sp") putAdj(shapes[a.i], a.adj);
		for (const f of p.fxs) if (shapes[f.i]?.localName === "sp") putEffects(shapes[f.i], fxXml(f.fx));
		for (const f of p.s3ds) if (shapes[f.i]?.localName === "sp" || shapes[f.i]?.localName === "pic") put3d(shapes[f.i], f.cam, f.bevel);
		for (const f of p.pencils) if (shapes[f.i]?.localName === "sp") pencilLine(shapes[f.i], f.hex, f.alpha);
		for (const t of p.tbls) if (shapes[t.i]) putTblFx(shapes[t.i], t);
		// 도형 번호를 처음부터 다시 매긴다 — pptxgenjs 는 표(graphicFrame) 번호를 도형 번호와 겹쳐 쓴다 (2026.11.23 실측 · 58쪽 중 7쪽)
		[...doc.getElementsByTagNameNS(NS_P, "cNvPr")].forEach((e, k) => e.setAttribute("id", String(k + 1)));
		// 도형 · 그룹의 번호는 그 안 첫 cNvPr (그룹은 nvGrpSpPr 이 맨 앞이라 제 번호가 먼저 나온다)
		const idOf = (el: Element) => +el.getElementsByTagNameNS(NS_P, "cNvPr")[0]!.getAttribute("id")!;
		// 효과를 단 요소 → 그 요소에서 나온 도형들. 하나면 그 도형, 그룹이 되었으면 그 그룹,
		// 묶이지 않았으면(쪽 전체를 감싼 요소) 도형마다 같은 효과를 함께 건다
		const elsOf = (g: number) => {
			const mine = p.chains.flatMap((c, k) => (c.includes(g) ? [k] : []));
			if (!mine.length) return [];
			const one = mine.length === 1 ? shapes[mine[0]] : made.get(mine.join(","));
			return one ? [one] : mine.map((k) => shapes[k]);
		};
		const idsOf = (g: number) => elsOf(g).map(idOf);
		// 선택 창 — 숨긴 개체는 PowerPoint 의 숨긴 도형(cNvPr hidden), 붙인 이름은 도형 · 그룹 이름. 도형 여럿으로 흩어진 요소는 이름 없이 숨기기만 (2026.12.01)
		for (const mk of p.marks) {
			const els = elsOf(mk.g);
			for (const el of els) {
				const c = el.getElementsByTagNameNS(NS_P, "cNvPr")[0];
				if (!c) continue;
				if (mk.hide) c.setAttribute("hidden", "1");
				// 미디어 · 수식은 뒤 단계(재생 설정 · putEquations)가 이 이름표로 도형을 찾는다 — 그 이름은 바꾸지 않는다
				if (mk.name && els.length === 1 && !/^(Audio|Video|Equation) \d+$/.test(c.getAttribute("name") || "")) c.setAttribute("name", mk.name);
			}
		}
		// 단락별로 — 문단 · 목록 항목은 내보내면 저마다 글상자가 된다(rt.js extract). 그래서 PowerPoint 의 단락 빌드(bldP build="p") 대신
		// 단락 글상자마다 같은 효과를 차례로 건다 — 그룹 안 도형에도 효과를 걸 수 있다 (2026.12.01 PowerPoint 로 확인). 둘째 단락부터도 같은 시작이다 (PowerPoint 와 같다)
		// 트리거 — data-name(없으면 id)이 같은 요소의 첫 도형 · 그룹. 못 찾으면 트리거 없이 차례대로 돈다 (쇼도 같다)
		const trigOf = (name?: string) => {
			const mk = name ? p.marks.find((m) => m.name === name) ?? p.marks.find((m) => m.id === name) : undefined;
			return mk ? idsOf(mk.g)[0] : undefined;
		};
		const effects = animSort(p.anims).flatMap(({ g, anim, paras }) => {
			const parts = anim.by === "p" && paras.length > 1 ? paras : [g];
			const trig = trigOf(anim.trigger);
			return parts.flatMap((t) => idsOf(t).map((spid, k) => ({ spid, anim: k ? { ...anim, start: "with" as const } : anim, ...(trig != null ? { trig } : {}) })));
		});
		// 미디어 — 이름표로 도형 번호를 찾는다
		const named = new Map([...doc.getElementsByTagNameNS(NS_P, "cNvPr")].map((e) => [e.getAttribute("name") || "", +e.getAttribute("id")!]));
		const media: MediaFx[] = p.medias.flatMap(({ name, ...m }) => (named.has(name) ? [{ ...m, spid: named.get(name)! }] : []));
		// 도형 링크 · 동작 설정 — 그 요소에서 나온 도형마다 (PowerPoint 는 그룹에 링크를 걸지 않는다). 대체 텍스트 — 그 요소가 된 도형 · 그룹에
		if (p.links.length || p.alts.length) {
			const relPath = `ppt/slides/_rels/slide${i + 1}.xml.rels`;
			const relFile = zip.file(relPath);
			let rels = relFile ? await relFile.async("string") : "";
			const rel = linkRels(rels);
			for (const l of p.links) {
				const mine = p.chains.flatMap((c, k) => (c.includes(l.g) ? [k] : []));
				for (const k of mine) {
					const c = shapes[k].getElementsByTagNameNS(NS_P, "cNvPr")[0];
					if (c) putShapeLinks(doc, c, l.click ? rel.add(l.click, ids) : null, l.hover ? rel.add(l.hover, ids) : null);
				}
			}
			for (const a of p.alts) for (const spid of idsOf(a.g)) {
				const c = [...doc.getElementsByTagNameNS(NS_P, "cNvPr")].find((e) => +e.getAttribute("id")! === spid);
				if (c) putAlt(doc, c, a.alt, a.deco);
			}
			if (rel.changed()) { rels = rel.text(); zip.file(relPath, rels); }
		}
		let xml = new XMLSerializer().serializeToString(doc);
		if (effects.length || media.length) xml = putTiming(xml, animTiming(effects, media));
		// pptxgenjs 는 오디오도 a:videoFile 로 쓴다 — PowerPoint 가 오디오로 알아보게 a:audioFile 로 (관계는 이미 audio 다)
		for (const m of p.medias) {
			if (m.kind !== "audio") continue;
			const at = xml.indexOf(`name="${m.name}"`), end = xml.indexOf("</p:pic>", at);
			if (at < 0 || end < 0) continue;
			xml = xml.slice(0, at) + xml.slice(at, end).replace(/<a:videoFile /, "<a:audioFile ") + xml.slice(end);
		}
		zip.file(path, xml);
		changed = true;
	}
	return changed;
}
