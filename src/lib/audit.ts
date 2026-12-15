// 점검(audit) — 쪽마다 서식(템플릿) · 배치 · 표현에서 규칙에 걸린 곳을 짚는다. 고치지는 않는다: 「Claude 에게 고치기」가 따로 보낸다.
// 앱의 「점검」 단추와 바깥 CLI 의 audit 가 같은 함수다. 결과는 .decko/audit/report.json 에도 남는다.
// 2026.11.26 : 화면 이름을 「감사」에서 「점검」으로, 갈래 「AI 티」를 「표현」으로 바꿨다 (감사는 「고맙다」로도 읽힌다). 코드 안 이름(audit · slop)은 그대로다.
//              걸린 요소의 자리(boxes)를 함께 남겨 무대에 표시하고, 사람이 적은 추가 지시(note.md)를 고치기 요청에 싣는다
//
// 목차
//   재기          런타임(rt.js)의 audit 이 보이는 요소마다 자리 · 계산된 서식을 준다 (굽지 않아 빠르다)
//   템플릿        글꼴 · 색 · 글자 위계 · 모서리 · 그림자 · 여백 — 덱의 템플릿 값과 견준다. 가져온 PPTX 덱은 템플릿이 없어 건너뛴다
//   표현          긴 대시 · 장식 이모지 · 그라데이션 · 글자 그림자
//   배치          쪽 밖으로 넘친 것 · 읽기 어려운 명도 대비 · 쪽 제목 자리가 쪽마다 조금씩 다른 것 (덱 전체를 보고 정한다)
//   Claude 검토   고르면 쪽 그림을 함께 찍어 review.ts 에 넘긴다 — 규칙이 못 보는 것을 짚고, 규칙 결과 가운데 의도한 것을 가린다
//   고친 뒤 점검  selfCheck · selfCheckPrompt: Claude 가 고친 쪽만 고치기 전 판과 견줘 새로 생긴 문제를 같은 턴에 돌려준다
//
// 짚는 기준은 prompt.ts templateRules 가 Claude 에게 말한 규칙과 같아야 한다 — 말하지 않은 것으로 짚으면 고쳐도 다시 걸린다.
// 2026.11.26 : 처음 만들었다. 문턱(크기 4가지 · 제목 자리 12~80px)은 실제 덱을 돌려 보며 조정한다
// 2026.11.30 : 규칙에는 <잰 값이 사실인 것>만 둔다. 상투어 목록 · 글 300자 · 글머리 6줄 · 강조색 3곳 · 같은 꼴 카드 · 영문 대문자 머리표는
//              기댈 표준이 없는 감이라 Claude 검토(review.ts REVIEW_GUIDE)로 옮겼다 — 개조식 장표처럼 빽빽한 것이 맞는 덱에서 쪽마다 걸려 정작 고칠 것이 묻혔다.
//              대신 표준(WCAG 2.x 명도 대비)이 있는 대비 검사를 더했다
import { api, bytesFromB64, join } from "./api";
import { type Deck, type Margins, slideSize } from "./deck";
import { ask, offscreen } from "./frames";
import { type Key, tNow } from "./i18n";
import type { Template } from "./settings";

/** review — Claude 검토 (review.ts). 규칙 갈래가 아니라 고를 때만 돈다 */
export type AuditKind = "template" | "slop" | "layout" | "review";
export interface Box { x: number; y: number; w: number; h: number }
export interface Finding {
	rule: string;
	kind: AuditKind;
	/** 화면에 보일 한 줄 (설정 말) */
	msg: string;
	/** Claude 에게 보낼 한 줄 (영어 · 어느 요소인지 포함) */
	fix: string;
	/** 걸린 요소의 자리 (쪽 px) — 무대에 겹쳐 그린다. 쪽 전체에 걸린 것(글 양 · 크기 가짓수)은 비어 있다 */
	boxes?: Box[];
	/** Claude 검토가 짚은 것의 무게 */
	sev?: "high" | "medium" | "low";
	/** Claude 검토가 의도한 것으로 본 규칙 결과 — 그 까닭. 목록에는 흐리게 남고, 건수 · 고치기 요청에서는 빠진다 */
	ok?: string;
	/** 문제별로 묶어 볼 때 슬라이드 줄에 붙는 짧은 값 (글꼴 이름 · 색 · 곳 수). 2026.11.30 : 묶음 머리가 문제 이름을 말하므로 줄에는 값만 둔다 */
	detail?: string;
	/** 바로 고치기 — Claude 에게 보내지 않고 앱이 그 자리에서 한다 (2026.12.01). fit: 그 상자들에 자동 맞춤 켜기 · alt: 그 요소를 골라 대체 텍스트 창 */
	act?: { kind: "fit" | "alt"; paths: number[][] };
}
export interface SlideAudit { id: string; no: number; title?: string; findings: Finding[] }
/** kinds: 고른 갈래 · note: 사람이 적은 추가 지시 · margins: 쪽 여백 */
/** reviewError: Claude 검토를 골랐는데 돌지 못했을 때 그 까닭 (규칙 점검 결과는 그대로 쓴다)
 *  scope: 범위를 정해 점검했을 때 그 슬라이드 id (없으면 덱 전체). 「다시 점검」이 같은 범위를 쓴다 */
export interface AuditReport { at: string; template: string | null; kinds: AuditKind[]; note: string; margins: Margins | null; slides: SlideAudit[]; reviewError?: string; scope?: string[]; web?: boolean }
/** 규칙 갈래 — 갈래를 주지 않으면 이것만 본다 (Claude 검토는 시간이 들어 고를 때만) */
export const AUDIT_KINDS: AuditKind[] = ["template", "layout", "slop"];

/** 추가 지시 — 덱 안(.decko/audit/note.md)에 두어 팀원 · 바깥 CLI 도 같은 지시를 쓴다 */
const NOTE = ".decko/audit/note.md";
export const readAuditNote = (dir: string) => api.readText(dir, NOTE).then((t) => t.trim(), () => "");
export const writeAuditNote = (dir: string, text: string) => api.writeText(dir, NOTE, text.trim() + "\n");

/** 런타임이 주는 요소 하나 (rt.js auditNodes) */
export interface Node {
	path: number[] | null; tag: string; cls: string;
	x: number; y: number; w: number; h: number;
	text: string; tbox: { x: number; y: number; w: number; h: number } | null;
	/** 문단 글 — 굵게 · 색 바꾼 낱말까지 이어 읽은 블록 요소의 글 (Claude 검토가 읽는다). 블록이 아니면 빈 글 */
	line: string;
	font: string; size: number; weight: number;
	color: string | null; fill: string | null; border: string | null;
	radius: number; shadow: boolean; tshadow: boolean; gradient: boolean; clip: boolean;
	/** 글 뒤에 실제로 깔린 바탕색 · 투명도까지 겹친 글자색 (대비 검사). 그림 · 그라데이션 위의 글은 모른다(null) */
	bg: string | null; ink: string | null;
	/** 높이를 정한 상자의 글이 상자 아래로 넘친다 (자동 맞춤을 켠 상자는 빼고) · 대체 텍스트가 없는 그림 · 차트 */
	spill?: boolean; noAlt?: boolean;
}

const BASE = ".decko/audit";
/** Claude 검토가 볼 쪽 그림 자리 · 너비 — 쪽이 많아도 그림 값이 커지지 않게 1280px 까지 줄인다 */
export const SHOTS = `${BASE}/shots`;
export const SHOT_W = 1280;

// ── 색 ──
type RGB = [number, number, number];
const rgb = (hex: string): RGB => { const h = hex.replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB; };
const far = (a: RGB, b: RGB) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
const mix = (a: RGB, b: RGB, p: number): RGB => [0, 1, 2].map((i) => a[i] * p + b[i] * (1 - p)) as RGB;

/** 템플릿 색인가 — 템플릿 색 · 파생색(muted · line · soft)과 같거나, 템플릿 색을 바탕 · 흰색 · 검은색 쪽으로 옅게 · 짙게 한 색이면 된다.
 *  옅게 깐 강조색 바탕(color-mix 10%)까지 짚으면 짚는 것이 너무 많아 진짜 벗어난 색이 묻힌다 */
function colorCheck(tpl: Template) {
	const ink = rgb(tpl.ink), paper = rgb(tpl.paper);
	const bases = [tpl.ink, tpl.accent, ...tpl.palette].map(rgb);
	const fixed = [ink, paper, ...bases, mix(ink, paper, 0.6), mix(ink, paper, 0.55), mix(ink, paper, 0.14), mix(ink, paper, 0.05)];
	const ends: RGB[] = [paper, [255, 255, 255], [0, 0, 0], ink];
	return (hex: string) => {
		const x = rgb(hex);
		if (fixed.some((c) => far(c, x) <= 10)) return true;
		for (const c of bases) for (const e of ends) {
			const d = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
			const len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
			if (!len) continue;
			const t = Math.max(0, Math.min(1, ((x[0] - c[0]) * d[0] + (x[1] - c[1]) * d[1] + (x[2] - c[2]) * d[2]) / len));
			if (far(x, [c[0] + d[0] * t, c[1] + d[1] * t, c[2] + d[2] * t]) <= 8) return true;
		}
		return false;
	};
}

/** 덱이 스스로 쓰는 색 (2026.12.15) — 템플릿 팔레트 밖이어도 여러 쪽에 되풀이되는 색은 사람이 덱의 색으로 정한 것이다(원본 색감 되살리기 · 브랜드 색).
 *  쪽마다 한 번씩 세어 쪽 수의 3(적으면 전부)쪽 이상에 나오면 덱의 색으로 보고 「템플릿 밖」으로 짚지 않는다. 한 쪽에만 나온 낯선 색은 그대로 짚는다.
 *  전에는 덱 전체 색을 바꿔도 템플릿 팔레트는 그대로라 같은 경고가 쪽마다 남았고, 고친 뒤 점검이 Claude 에게 색을 되돌리라고 되돌려 보냈다 */
export function ownColors(sets: Node[][], tpl: Template | null): Set<string> {
	if (!tpl || sets.length < 2) return new Set();
	const ok = colorCheck(tpl), need = Math.min(3, sets.length), n = new Map<string, number>();
	for (const ns of sets) {
		const seen = new Set<string>();
		for (const x of ns) for (const c of [x.color, x.fill, x.border]) if (c && !ok(c)) seen.add(c);
		for (const c of seen) n.set(c, (n.get(c) || 0) + 1);
	}
	return new Set([...n].filter(([, k]) => k >= need).map(([c]) => c));
}

/** 명도 대비 (WCAG 2.x) — 1 ~ 21 */
const lum = (hex: string) => rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
export const contrastOf = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** 큰 글 — 18pt(24px) 이상 또는 14pt(18.66px) 이상 굵은 글. 쪽은 96dpi 라 pt × 4/3 = px 이다 (PowerPoint 로 나가도 같은 크기) */
const bigText = (n: Node) => n.size >= 24 || (n.size >= 18.66 && n.weight >= 700);

// ── 말 ──
// 그림 글자로 그려지는 것만 — ↗ ▶ ★ 처럼 글자로 그려지는 기호는 도표에 흔히 써서 뺀다
const EMOJI = new RegExp("\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F", "gu");

const say = (k: Key, v: Record<string, string | number> = {}) => tNow(k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
const quote = (t: string) => `"${t.length > 40 ? t.slice(0, 38) + "…" : t}"`;
const uniq = <T,>(a: T[]) => [...new Set(a)];
const list = (a: (string | number)[], n = 4) => a.slice(0, n).join(" · ") + (a.length > n ? ` +${a.length - n}` : "");

/** 표시할 자리 — 글은 글이 실제로 놓인 범위(tbox), 아니면 요소 상자. 너무 많으면 앞의 것만 */
const boxOf = (ns: Node[], text = false): Box[] => ns.slice(0, 24).map((n) => (text && n.tbox ? n.tbox : { x: n.x, y: n.y, w: n.w, h: n.h }));

/** 쪽 하나를 잰다 — 쪽 제목 자리는 덱 전체를 본 뒤 audit 끝에서 따로 짚는다. margins 는 여백을 잴 값(없으면 재지 않는다).
 *  web — 만들 방향이 「웹 표현 우선」인 덱. PowerPoint 에서 그림으로 굳는다는 까닭뿐인 규칙(그라데이션 · 글자 효과)은 짚지 않는다 */
export function auditSlide(nodes: Node[], W: number, H: number, tpl: Template | null, margins: Margins | null, web = false, deckColors?: Set<string>): Finding[] {
	const out: Finding[] = [];
	const add = (rule: string, kind: AuditKind, msg: string, fix: string, ns: Node[] = [], text = false, detail?: string) => out.push({ rule, kind, msg, fix, boxes: boxOf(ns, text), detail });
	const places = (n: number) => say("auditPlaces", { n });
	const texts = nodes.filter((n) => n.text);
	const boxes = nodes.filter((n) => n.path?.length && (n.fill || n.border));

	if (tpl) {
		// 글꼴
		const fonts = [tpl.font, tpl.headFont].filter(Boolean).map((f) => f.toLowerCase());
		const offFont = texts.filter((n) => !["code", "pre", "kbd"].includes(n.tag) && n.font && !fonts.includes(n.font.toLowerCase()));
		if (offFont.length) {
			const names = uniq(offFont.map((n) => n.font));
			add("font", "template", say("auditFont", { v: list(names) }), `fonts outside the template (${names.join(", ")}) on ${offFont.slice(0, 3).map((n) => quote(n.text)).join(", ")}. Use var(--font) / var(--font-head).`, offFont, true, list(names));
		}
		// 색
		const ok = colorCheck(tpl);
		const off = new Map<string, string[]>();
		const offN = new Set<Node>();
		for (const n of nodes) {
			for (const [c, what] of [[n.color, "text"], [n.fill, "fill"], [n.border, "border"]] as const) {
				if (c && !ok(c) && !deckColors?.has(c)) { off.set("#" + c, [...(off.get("#" + c) || []), what === "text" ? quote(n.text) : `${what} of <${n.tag}>`]); offN.add(n); }
			}
		}
		if (off.size) {
			const cs = [...off.keys()];
			add("color", "template", say("auditColor", { v: list(cs) }), `colors outside the template: ${cs.map((c) => `${c} (${uniq(off.get(c)!).slice(0, 2).join(", ")})`).join("; ")}. Use the template variables or a tint of them.`, [...offN], false, list(cs));
		}
		// 글자 위계
		const levels = Object.values(tpl.scale).map((x) => x.size);
		const offSize = texts.filter((n) => n.size < tpl.scale.display.size && !levels.some((l) => Math.abs(l - n.size) <= 1.5));
		if (offSize.length) {
			const sz = uniq(offSize.map((n) => Math.round(n.size))).sort((a, b) => b - a);
			add("size", "template", say("auditSize", { v: list(sz.map((x) => x + "px")) }), `font sizes off the type scale (${sz.join(", ")}px) on ${offSize.slice(0, 3).map((n) => quote(n.text)).join(", ")}. Use the .t-* classes.`, offSize, true, list(sz.map((x) => x + "px")));
		}
		// 모서리 — 알약(높이 절반 이상)은 된다
		const offR = boxes.filter((n) => n.radius > 0.5 && n.radius < Math.min(n.w, n.h) / 2 - 1 && Math.abs(n.radius - tpl.radius) > 1.5);
		if (offR.length) {
			const rs = uniq(offR.map((n) => Math.round(n.radius)));
			add("radius", "template", say("auditRadius", { v: list(rs.map((r) => r + "px")), r: tpl.radius }), `corner radius ${rs.join(", ")}px on ${offR.length} shapes; the template uses ${tpl.radius}px (var(--radius)).`, offR, false, list(rs.map((r) => r + "px")));
		}
		if (tpl.shadow === "none") {
			const sh = nodes.filter((n) => n.shadow);
			if (sh.length) add("shadow", "template", say("auditShadow"), `box-shadow on ${sh.length} elements; the template uses no shadows.`, sh, false, places(sh.length));
		}
	}

	// 여백 — 글이 실제로 놓인 범위로 잰다 (가운데 맞춤 글은 칸이 넓어도 가장자리에서 멀다)
	if (margins) {
		const m = margins;
		const tight = texts.filter((n) => n.tbox && (n.tbox.x < m.l - 4 || n.tbox.x + n.tbox.w > W - m.r + 4 || n.tbox.y < m.t - 4 || n.tbox.y + n.tbox.h > H - m.b + 4));
		if (tight.length) add("margin", "layout", say("auditMargin", { n: tight.length }), `text inside the page margins (top ${m.t}, right ${m.r}, bottom ${m.b}, left ${m.l}px): ${tight.slice(0, 3).map((n) => quote(n.text)).join(", ")}.`, tight, true, places(tight.length));
	}

	// 글자 크기 가짓수 · 그라데이션 · 글자 효과는 템플릿으로 만든 덱만 본다.
	// 가져온 PPTX 는 사람이 정한 원본 모양이라, 쪽마다 걸려 정작 고친 뒤 새로 생긴 것이 묻혔다 (2026.11.26 착수보고 26쪽 덱에서 25쪽이 걸렸다)
	const own = !!tpl;
	const sizes = uniq(texts.map((n) => Math.round(n.size)));
	if (own && sizes.length > 4) add("levels", "template", say("auditLevels", { n: sizes.length }), `${sizes.length} different font sizes (${sizes.sort((a, b) => b - a).join(", ")}px); use at most 4 levels.`, [], false, list(sizes.map((x) => x + "px"), 6));

	// 넘침 — 쪽은 overflow:hidden 이라 넘친 글은 잘려 보이지 않는다. 쪽 가장자리에 걸려 잘린 것만 짚는다.
	// 2026.11.26 : 쪽 완전히 바깥에 놓인 요소는 화면에도 PowerPoint 에도 안 보여 그대로 둔다 — 가져온 PPTX 의 마스터 요소(쪽 왼쪽 바깥 쪽 번호 자리 등)가
	//              「외부보고」 59쪽 중 58쪽에서 걸려, 정작 잘린 글이 묻혔다
	const cut = (n: Node) => n.x < W && n.y < H && n.x + n.w > 0 && n.y + n.h > 0 && (n.x < -2 || n.y < -2 || n.x + n.w > W + 2 || n.y + n.h > H + 2);
	const over = nodes.filter((n) => n.path?.length && (n.text || n.fill) && cut(n));
	if (over.length) add("overflow", "layout", say("auditOverflow", { n: over.length }), `${over.length} elements run past the slide edge: ${over.slice(0, 3).map((n) => (n.text ? quote(n.text) : `<${n.tag}>`) + ` at x${n.x} y${n.y} ${n.w}×${n.h}`).join(", ")}.`, over, false, places(over.length));

	// 상자 넘침 · 대체 텍스트 (2026.12.01) — 둘 다 앱이 바로 고칠 수 있다(act): 자동 맞춤 켜기 · 대체 텍스트 창.
	// 상자 넘침은 PowerPoint 에서도 글이 도형 밖으로 삐져나온다. 대체 텍스트는 화면 읽기 프로그램이 그림을 읽는 유일한 길이다 (WCAG 1.1.1)
	const spill = nodes.filter((n) => n.spill && n.path?.length);
	if (spill.length) out.push({ rule: "spill", kind: "layout", msg: say("auditSpill", { n: spill.length }), fix: `${spill.length} text boxes overflow their own height: ${spill.slice(0, 3).map((n) => quote(n.text || n.line || n.tag)).join(", ")}. Shorten the text or make the box taller.`, boxes: boxOf(spill), detail: places(spill.length), act: { kind: "fit", paths: spill.map((n) => n.path!) } });
	const noAlt = nodes.filter((n) => n.noAlt && n.path?.length);
	if (noAlt.length) out.push({ rule: "alt", kind: "layout", msg: say("auditNoAlt", { n: noAlt.length }), fix: `${noAlt.length} pictures or charts have no alt text (${noAlt.slice(0, 3).map((n) => `<${n.tag}> at x${n.x} y${n.y}`).join(", ")}): add an alt attribute (pictures) or aria-label (charts) that says what they show.`, boxes: boxOf(noAlt), detail: places(noAlt.length), act: { kind: "alt", paths: noAlt.map((n) => n.path!) } });

	// 명도 대비 — WCAG 2.x AA: 글 4.5:1 · 큰 글 3:1. 표준이 있는 몇 안 되는 글 규칙이라 가져온 PPTX 덱도 본다.
	// 바탕을 모르는 글(그림 · 그라데이션 위 · 글자 그림자 · 그라데이션 글자)은 재지 않는다
	// 2026.11.30 : 템플릿의 --muted 를 먹색 55% → 60% 로 올렸다 (기본 템플릿 캡션이 3.95:1 로 모든 쪽에서 걸렸다).
	//              템플릿 회색(옛 55% · 지금 60%)이 흐린 것은 쪽이 아니라 템플릿 탓이라, 쪽마다 고치게 하지 않고 한 줄로 알린다 (contrastTpl · 고치기 요청에서 뺀다).
	//              옛 회색이면 템플릿을 다시 적용하면 풀리고, 지금 회색도 흐리면 템플릿의 먹색 · 바탕색을 고쳐야 한다
	const faint = texts.filter((n) => n.bg && n.ink && !n.clip && !n.tshadow && contrastOf(n.ink, n.bg) < (bigText(n) ? 3 : 4.5));
	const gray = (p: number) => (n: Node) => !!tpl && !!n.color && far(rgb(n.color), mix(rgb(tpl.ink), rgb(tpl.paper), p)) <= 3;
	const oldGray = faint.filter(gray(0.55)), tplGray = faint.filter(gray(0.6));
	const lowC = faint.filter((n) => !oldGray.includes(n) && !tplGray.includes(n));
	if (lowC.length) {
		const rs = lowC.map((n) => contrastOf(n.ink!, n.bg!));
		add("contrast", "layout", say("auditContrast", { n: lowC.length, v: Math.min(...rs).toFixed(1) }), `text too faint to read against its background (WCAG AA needs 4.5:1, 3:1 for large text): ${lowC.slice(0, 3).map((n, i) => `${quote(n.text)} #${n.ink} on #${n.bg} = ${rs[i].toFixed(1)}:1`).join(", ")}. Darken the text on a light background or lighten it on a dark one${tpl ? ", using template colors" : ""}.`, lowC, true, `${places(lowC.length)} · ${Math.min(...rs).toFixed(1)}:1`);
	}
	if (oldGray.length) add("contrastTpl", "layout", say("auditContrastTpl", { n: oldGray.length }), "caption gray from an older template version; the person re-applies the template.", oldGray, true);
	if (tplGray.length) add("contrastTpl", "layout", say("auditContrastGray", { n: tplGray.length }), "the template's own caption gray is too faint; the person changes the template colors.", tplGray, true);

	// ── 표현 ── 긴 대시는 사용자가 정한 집 규칙이다. 한국어 글에서 줄표로 쓰는 가로 막대(―)도 같이 본다
	const DASH = /[—―]/g;
	const all = texts.map((n) => n.text).join("\n");
	const dash = (all.match(DASH) || []).length;
	if (dash) add("dash", "slop", say("auditDash", { n: dash }), `${dash} em dashes (— or ―); rewrite with a comma, colon, period or parentheses.`, texts.filter((n) => /[—―]/.test(n.text)), true, places(dash));
	const emo = uniq(texts.flatMap((n) => n.text.match(EMOJI) || []));
	if (emo.length) add("emoji", "slop", say("auditEmoji", { v: emo.slice(0, 6).join(" ") }), `decorative emoji (${emo.join(" ")}); remove them or draw a proper SVG icon.`, texts.filter((n) => new RegExp(EMOJI.source, "u").test(n.text)), true, emo.slice(0, 6).join(" "));
	// 그라데이션 · 글자 효과는 취향이 아니라 내보내기의 사실이다 — PowerPoint 에서 그림으로 굳어 고칠 수 없게 된다.
	// 2026.12.02 : 웹 우선 덱은 PowerPoint 로 고치지 않으므로 짚지 않는다 — 짚으면 Claude 가 웹 표현을 납작한 색으로 되돌렸다 (prompt.ts targetRules)
	const grad = nodes.filter((n) => n.gradient && !n.clip);
	if (own && !web && grad.length) add("gradient", "slop", say("auditGradient", { n: grad.length }), `gradient backgrounds on ${grad.map((n) => `<${n.tag}>`).slice(0, 3).join(", ")}; use flat template colors (gradients become pictures in PowerPoint).`, grad, false, places(grad.length));
	const glow = nodes.filter((n) => n.tshadow || n.clip);
	if (own && !web && glow.length) add("glow", "slop", say("auditGlow", { n: glow.length }), `text-shadow or gradient-filled text on ${glow.length} elements; use plain colored text.`, glow, true, places(glow.length));
	return out;
}

/** 쪽 제목 자리 — 위쪽 1/3 안에서 가장 큰 글. 쪽마다 조금씩(12~80px) 다르면 손으로 맞춘 티가 난다. 크게 다른 쪽(표지 · 구역 머리)은 일부러 다른 배치로 본다 */
function titleSpots(per: { nodes: Node[]; H: number }[], tpl: Template | null) {
	const min = tpl ? tpl.scale.title.size * 0.8 : 28;
	return per.map(({ nodes, H }) => {
		const t = nodes.filter((n) => n.tbox && n.size >= min && n.tbox.y < H * 0.35).sort((a, b) => b.size - a.size || a.tbox!.y - b.tbox!.y)[0];
		return t ? { x: t.tbox!.x, y: t.tbox!.y, text: t.text, box: t.tbox! } : null;
	});
}

/** kinds: 볼 갈래(없으면 규칙 갈래 모두) · margins: 쪽 여백(prompt.ts pageMargins) · only: 볼 슬라이드 id(없으면 덱 전체).
 *  2026.11.30 : 범위를 더했다 — 긴 덱에서 고친 몇 장만 다시 보거나 Claude 검토(몇 분)를 몇 장에만 돌린다. 쪽 설정 없이 템플릿 여백만 있으면 위아래는 머리글 · 쪽 번호 자리라 24px 로 넉넉히 본다.
 *  step 의 note 는 Claude 검토 중의 한 줄 (그때 i · n 은 쪽 수 그대로) */
export async function runAudit(dir: string, id: string, deck: Deck, tpl: Template | null, step: (i: number, n: number, note?: string) => void, opt: { kinds?: AuditKind[]; margins?: Margins | null; only?: string[] } = {}): Promise<AuditReport> {
	const kinds = opt.kinds?.length ? opt.kinds : AUDIT_KINDS;
	const review = kinds.includes("review");
	const pm = opt.margins ?? null;
	const margins = deck.page || !pm ? pm : { ...pm, t: 24, b: 24 };
	const per: { nodes: Node[]; H: number }[] = [];
	const slides: SlideAudit[] = [];
	const pending: { ref: Deck["slides"][number]; i: number; w: number; h: number; nodes: Node[] }[] = [];
	const scope = opt.only?.length ? deck.slides.map((s, i) => (opt.only!.includes(s.id) ? i : -1)).filter((i) => i >= 0) : deck.slides.map((_, i) => i);
	for (let k = 0; k < scope.length; k++) {
		const i = scope[k];
		const ref = deck.slides[i];
		step(k, scope.length);
		// 쪽마다 다른 크기 (2026.12.04): 그 쪽의 크기로 띄워 잰다
		const { w, h } = slideSize(deck, ref);
		const { win, dispose } = await offscreen(id, ref.file, w, h);
		let res: any;
		let shot: any = null;
		try {
			res = await ask(win, { t: "audit", line: review }, 20000);
			// Claude 검토가 볼 쪽 그림 — 같은 창에서 찍어 잰 자리와 그림이 어긋나지 않는다
			if (review && !res.error) shot = await ask(win, { t: "snapshot", scale: Math.min(1, SHOT_W / w) }, 60000);
		} finally { dispose(); }
		if (res.error) throw new Error(`${i + 1}: ${res.error}`);
		if (shot?.error) throw new Error(`${i + 1}: ${shot.error}`);
		if (shot) await api.absWriteBytes(join(dir, `${SHOTS}/${i + 1}.png`), bytesFromB64(shot.data.split(",")[1]));
		const nodes: Node[] = res.data.nodes;
		per.push({ nodes, H: res.data.h });
		pending.push({ ref, i, w: res.data.w, h: res.data.h, nodes });
	}
	// 덱이 스스로 쓰는 색은 쪽을 다 잰 뒤에야 안다
	const deckColors = ownColors(pending.map((x) => x.nodes), tpl);
	for (const x of pending) slides.push({ id: x.ref.id, no: x.i + 1, title: x.ref.title, findings: auditSlide(x.nodes, x.w, x.h, tpl, margins, deck.target === "web", deckColors) });
	step(scope.length, scope.length);
	// 쪽 제목 자리 — 표지(1쪽)는 빼고, 가장 많은 쪽이 쓰는 자리(8px 칸)를 기준으로 삼는다
	const spots = titleSpots(per, tpl);
	const votes = new Map<string, number>();
	spots.forEach((s, i) => { if (s && slides[i].no > 1) { const k = `${Math.round(s.x / 8)},${Math.round(s.y / 8)}`; votes.set(k, (votes.get(k) || 0) + 1); } });
	const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
	if (best && best[1] >= 2) {
		const [bx, by] = best[0].split(",").map((v) => +v * 8);
		spots.forEach((s, i) => {
			if (!s || slides[i].no === 1) return;
			const d = Math.max(Math.abs(s.x - bx), Math.abs(s.y - by));
			if (d > 12 && d <= 80) slides[i].findings.push({ rule: "titlePos", kind: "layout", msg: say("auditTitlePos", { d }), fix: `the slide title ${quote(s.text)} sits at x${s.x} y${s.y}, but most slides put it at about x${bx} y${by}; align it.`, boxes: [s.box] });
		});
	}
	for (const s of slides) s.findings = s.findings.filter((f) => kinds.includes(f.kind));
	let report: AuditReport = { at: new Date().toISOString(), template: tpl?.name ?? null, kinds, note: await readAuditNote(dir), margins: pm, slides, ...(deck.target === "web" ? { web: true } : {}), ...(scope.length < deck.slides.length ? { scope: scope.map((i) => deck.slides[i].id) } : {}) };
	if (review) {
		const { runReview } = await import("./review");
		const n = scope.length;
		try { report = (await runReview(dir, deck, report, per.map((p) => p.nodes), (t) => step(n, n, t))) ?? { ...report, reviewError: tNow("reviewStopped") }; }
		catch (e) { report = { ...report, reviewError: String(e instanceof Error ? e.message : e) }; }
	}
	await api.writeText(dir, `${BASE}/report.json`, JSON.stringify(report, null, 1)).catch(() => {});
	return report;
}

// ── 고친 뒤 점검 (2026.12.03) ──
// Claude 는 파일 도구만 있어 자기가 쓴 쪽이 어떻게 그려졌는지 모른다. 턴이 얹힌 뒤 앱이 고친 쪽만 그려 재고,
// 고치기 전 판에 없던 문제가 생겼으면 같은 세션에 한 번 더 고치게 한다 (store.ts sendTurn). 한 번만 돈다: 다시 걸려도 사람이 점검에서 본다.
// 고치기 전 판과 견주는 까닭: 가져온 PPTX 처럼 원래 걸리는 쪽에서 낱말 하나 고친 턴이 쪽 전체 정리로 번지지 않게

/** 돌려주지 않는 규칙: 대체 텍스트(앱에 바로 고치기가 있다) · 템플릿 회색(Claude 가 고칠 수 없는 템플릿 구획) · 제목 자리(덱 전체로 정한다) */
export const SELF_SKIP = new Set(["alt", "contrastTpl", "titlePos"]);
export interface SelfFinding { id: string; no: number; file: string; findings: Finding[] }

/** 고친 뒤에 새로 생긴 것: 고치기 전에 없던 규칙이거나, 같은 규칙에 걸린 곳이 늘었다. 줄지 않은 옛 문제는 이 턴 탓이 아니라 돌려주지 않는다 */
export function newFindings(after: Finding[], before: Finding[]) {
	const count = (f: Finding) => f.boxes?.length || 1;
	return after.filter((f) => !SELF_SKIP.has(f.rule) && count(f) > before.filter((x) => x.rule === f.rule).reduce((s, x) => s + count(x), 0));
}

/** 쪽 하나를 잰다. rev 를 주면 그 판의 쪽 (deck://<id>@<커밋>/…) */
async function measure(id: string, file: string, w: number, h: number, rev?: string) {
	const { win, dispose } = await offscreen(id, file, w, h, rev);
	try {
		const res = await ask(win, { t: "audit", line: false }, 20000);
		if (res.error) throw new Error(res.error);
		return res.data as { nodes: Node[]; w: number; h: number };
	} finally { dispose(); }
}

/** files: 턴이 고친 파일 (vcs Landed.files) · before: 고치기 전 판의 커밋 (없으면 모두 새것으로 본다) · old: 고치기 전에 있던 쪽 파일 (새 쪽은 견줄 것이 없다).
 *  한 쪽을 재지 못하면 그 쪽만 건너뛴다. 점검 때문에 턴이 실패하지 않게 */
export async function selfCheck(id: string, deck: Deck, tpl: Template | null, pm: Margins | null, files: string[], before: string | null, old: Set<string>): Promise<SelfFinding[]> {
	const margins = deck.page || !pm ? pm : { ...pm, t: 24, b: 24 };
	const web = deck.target === "web";
	const touched = new Set(files.map((f) => f.replace(/\\/g, "/")));
	const out: SelfFinding[] = [];
	const measured: { i: number; ref: Deck["slides"][number]; w: number; h: number; now: Awaited<ReturnType<typeof measure>> }[] = [];
	for (const [i, ref] of deck.slides.entries()) {
		if (!touched.has(ref.file.replace(/\\/g, "/"))) continue;
		// 그 쪽의 크기로 잰다 (쪽마다 다른 크기 · 2026.12.04)
		const { w, h } = slideSize(deck, ref);
		try { measured.push({ i, ref, w, h, now: await measure(id, ref.file, w, h) }); } catch { /* 그리지 못한 쪽은 사람이 점검에서 본다 */ }
	}
	// 이번 턴이 여러 쪽에 걸쳐 쓴 템플릿 밖 색은 덱의 색이다 — 되돌리라고 하지 않는다 (ownColors)
	const deckColors = ownColors(measured.map((m) => m.now.nodes), tpl);
	for (const { i, ref, w, h, now } of measured) {
		try {
			const after = auditSlide(now.nodes, now.w, now.h, tpl, margins, web, deckColors).filter((f) => !SELF_SKIP.has(f.rule));
			if (!after.length) continue;
			let was: Finding[] = [];
			if (before && old.has(ref.file)) {
				const prev = await measure(id, ref.file, w, h, before).catch(() => null);
				if (prev) was = auditSlide(prev.nodes, prev.w, prev.h, tpl, margins, web);
			}
			const fresh = newFindings(after, was);
			if (fresh.length) out.push({ id: ref.id, no: i + 1, file: ref.file, findings: fresh });
		} catch { /* 그리지 못한 쪽은 사람이 점검에서 본다 */ }
	}
	return out;
}

/** 고친 뒤 점검이 Claude 에게 돌려줄 요청. 사람 요청이 아니라 앱의 측정이라는 것과, 다른 쪽은 건드리지 말라는 것을 함께 이른다 */
export function selfCheckPrompt(found: SelfFinding[]) {
	return [
		"The app rendered the slides you just changed and measured them. The problems below are new since your edit. Fix each one in the slide HTML/CSS, keeping the content and what the person asked for. If one is intentional (a full-bleed band, a brand color in a logo), leave it and say so in one line. Do not touch other slides. Reply in one short line.",
		...found.map((s) => `- slide ${s.no} (${s.file}): ` + s.findings.map((f) => f.fix).join(" ")),
	].join("\n");
}

/** Claude 에게 보낼 요청 — 짚은 쪽만, 쪽마다 한 줄씩. kinds 를 주면 그 갈래만. 추가 지시(note)가 있으면 모든 쪽을 그 지시로도 보게 한다.
 *  2026.11.30 : skip 을 더했다 — 사람이 「일부러 이렇게 둔 것」으로 뺀 항목(쪽 id · 그 쪽 안 차례)은 싣지 않는다. 실으면 Claude 가 의도한 모양까지 고친다
 *  2026.11.30 : 템플릿 회색이 흐린 것(contrastTpl)도 싣지 않는다. theme.css 의 템플릿 구획이라 Claude 는 고칠 수 없고, 사람이 템플릿을 다시 적용하거나 고치면 풀린다 */
export function auditFixPrompt(r: AuditReport, kinds?: AuditKind[], skip?: (slide: string, i: number) => boolean) {
	const bad = r.slides.map((s) => ({ ...s, findings: s.findings.filter((f, i) => !f.ok && f.rule !== "contrastTpl" && (!kinds || kinds.includes(f.kind)) && !skip?.(s.id, i)) })).filter((s) => s.findings.length);
	const note = r.note?.trim();
	if (!bad.length && !note) return "";
	return [
		bad.length
			? "The app checked the deck. Fix each finding below by editing the slide HTML/CSS. Keep the meaning and the content; change how it is styled and worded."
			: "The app checked the deck and its rules found nothing. Review every slide against the person's instructions below and fix what does not follow them.",
		r.template
			? `Follow the house style: template variables and the .t-* type classes, ${r.web ? "web effects and motion built from them (this deck targets the web)" : "flat colors"}, plain concrete wording. If a finding is intentional (a full-bleed band, a brand color in a logo), leave it and say so in one line.`
			: "This deck was imported from a PPTX: keep its original look; fix only wording and layout findings.",
		...bad.map((s) => `- slide ${s.no} (slides/${s.id}.html): ` + s.findings.map((f) => f.fix).join(" ")),
		...(note ? ["", `Additional instructions from the person for this check. Apply them to every slide${bad.length ? ", not only the ones listed above" : ""}:`, note] : []),
	].join("\n");
}
