// 바깥 제어 — 앱 밖 Claude Code 가 CLI 로 보낸 명령을 받아 처리한다 (src-tauri/src/control.rs · cli.rs).
//
//   status · refresh         열린 덱 · 앱 안 Claude 가 일하는 중인지 / CLI 가 판을 남긴 뒤 판 목록 다시 읽기
//   open                     덱을 화면에 연다 · 그 쪽으로 간다
//   new · import             저장 폴더에 새 덱 — 앱의 처음 화면 · 가져오기와 같은 길(createDeck · flows.importDeck)
//   export · shot · inspect  웹뷰가 쪽을 그려야 하는 일 — 내보내기와 같은 런타임(rt.js)의 extract · snapshot 을 쓴다
//   check · audit · release  비교 검사 · 점검 · 릴리즈 — 앱의 단추와 같은 함수(runCheck · runAudit · makeRelease)
//   style                    덱이 따를 스타일 · 그림 규칙 — 앱 안 Claude 의 시스템 프롬프트와 같은 글(prompt.ts houseStyle · imageRules)
//   pins · unpin             사용자가 꽂은 핀을 앱 안 턴과 같은 글(pinLine) · 같은 표시 그림(markedPictures)으로 / 다 고친 핀 지우기
//   gen                      그림 자리(data-gen) 채우기 — 앱 안 턴 끝과 같은 함수(fillGenerated)
//   touch                    CLI 가 덱을 다룰 때마다 알린다 → store.outside. 그 덱에서 보내기 전에 한 번 묻는다
//   agent_*                  앱 안 턴의 도구 (2026.12.03 · MCP 다리 mcp.rs → control.rs 「턴 도구」). 지금 도는 턴의 작업 사본만 온다.
//                            look(그림 + 규칙 점검) · measure(규칙 점검) · pptx(PPTX 에서 굳는 것) · icon(아이콘 찾기) · fonts(깔린 글꼴).
//                            답은 MCP 내용 꼴({content, isError?})이다. 글은 Claude 가 읽으므로 영어로 쓴다
//
// 열려 있지 않은 덱도 화면을 바꾸지 않고 처리한다 — deck:// 에 잠깐 올렸다가(api.open) 감시만 내린다.
// 오래 걸리는 일은 오른쪽 아래 진행 막대(jobs)에 「CLI · …」 로 보인다 — 사용자가 밖에서 무엇을 시켰는지 알게.
// 앱 안 Claude 가 일하는 중이면 화면의 덱을 바꾸지 않는다 — 덱을 닫으면 그 턴이 멈춘다 (store.closeProject).
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, bytesFromB64, join } from "./api";
import { createDeck, type Deck, readDeck, slideSize } from "./deck";
import { freeDir, importDeck } from "./flows";
import { linkFonts } from "./fonts";
import { ask, offscreen } from "./frames";
import { tNow } from "./i18n";
import { fillGenerated } from "./imagegen";
import { describe, markedPictures } from "./markup";
import { deckTemplate, houseStyle, imageRules, pageMargins, type PinNote, pinLine, targetRules, templateRules, WRITING_RULES } from "./prompt";
import { templateOf, useSettings } from "./settings";
import { buildHtml } from "./exportHtml";
import { makeRelease, OUTSIDE_MS, type Pin, type Release, sameDir, useDeck } from "./store";

type Args = Record<string, any>;


/** 덱을 deck:// 에 올려 둔 채 fn 을 돌린다. 화면에 열린 덱이면 그 id 를 그대로 쓴다 */
async function withDeck<T>(dir: string, fn: (id: string, deck: Deck) => Promise<T>): Promise<T> {
	const deck = await readDeck(dir);
	const st = useDeck.getState();
	if (sameDir(st.dir, dir)) return fn(st.id, deck);
	// 열린 덱은 openProject 가 글꼴을 이었다. 열지 않은 덱도 그리기 전에 잇는다 — 안 그러면 쪽 그림 · 내보내기가 대체 글꼴로 나온다
	await linkFonts(dir, deck).catch(() => {});
	const id = await api.open(dir);
	try {
		return await fn(id, deck);
	} finally {
		// 연 만큼 닫는다 — 감시는 연 수를 세어, 그새 사용자가 이 덱을 열었으면 그쪽 몫으로 남는다 (project.rs project_close)
		await api.close(id).catch(() => {});
	}
}

/** PPTX 로 나갈 모양: 바깥 CLI 의 inspect 와 턴 도구 pptx 가 같이 쓴다 */
async function inspectSlides(id: string, deck: Deck, list: { no: number; ref: Deck["slides"][number] }[]) {
	const out = [];
	for (const { no, ref } of list) {
		const { w: W, h: H } = slideSize(deck, ref);
		const { win, dispose } = await offscreen(id, ref.file, W, H);
		let res: any;
		try { res = await ask(win, { t: "extract" }, 30000); } finally { dispose(); }
		if (res.error) throw new Error(`${no}쪽: ${res.error}`);
		const items: any[] = res.data.items;
		const count: Record<string, number> = {};
		for (const it of items) count[it.type] = (count[it.type] || 0) + 1;
		const r = (v: number) => Math.round(v);
		const boxOf = (it: any) => it.type === "line"
			? { x: r(Math.min(it.x1, it.x2)), y: r(Math.min(it.y1, it.y2)), w: r(Math.abs(it.x2 - it.x1)), h: r(Math.abs(it.y2 - it.y1)) }
			: { x: r(it.x), y: r(it.y), w: r(it.w), h: r(it.h) };
		// 쪽 밖으로 1px 넘게 나간 것 — PPTX 에서는 잘리지 않고 쪽 밖에 그대로 보인다
		const overflow = items
			.map((it) => ({ it, b: boxOf(it) }))
			.filter(({ b }) => b.x < -1 || b.y < -1 || b.x + b.w > W + 1 || b.y + b.h > H + 1)
			.map(({ it, b }) => ({ type: it.type, ...b, text: it.runs ? it.runs.map((x: any) => x.text || "").join("").slice(0, 40) : undefined }));
		out.push({
			no,
			id: ref.id,
			file: ref.file,
			count,
			// 그림으로 굳는 것 — whole: 그 요소와 자식 전부(<img> · <svg> 는 원래 그림이라 괜찮다) · background: 바탕만 그림, 글자는 편집 가능
			baked: items.filter((it) => it.type === "image").map((it) => ({ baked: it.baked, tag: it.tag, ...boxOf(it) })),
			overflow,
			// CSS 움직임 — PPTX 에서는 멈춘 모습. 라이브 요소는 baked 에 「live」로 든다
			motion: res.data.motion || [],
			fails: res.data.fails,
		});
	}
	return out;
}

// ── 턴 도구 (agent_*) ──
// 턴 하나가 도구를 여러 번 부르므로 작업 사본을 deck:// 에 올려 두고 잠깐 쉬면 내린다. 부를 때마다 올렸다 내리면 처음 그리기(약 4초)를 매번 치른다.
// 글꼴은 잇지 않는다(linkFonts 는 theme.css 를 고쳐 쓴다). 작업 사본은 글꼴을 이어 둔 덱의 사본이라 이미 이어져 있고, 앱이 쓴 줄이 Claude 의 변경에 섞이면 안 된다
const mounts = new Map<string, { id: Promise<string>; timer?: ReturnType<typeof setTimeout> }>();
const MOUNT_IDLE = 90_000;

async function withWork<T>(dir: string, fn: (id: string, deck: Deck) => Promise<T>): Promise<T> {
	const key = dir.replace(/\\/g, "/").toLowerCase();
	let m = mounts.get(key);
	if (!m) mounts.set(key, (m = { id: api.open(dir) }));
	clearTimeout(m.timer);
	const mount = m;
	try {
		const id = await mount.id;
		return await fn(id, await readDeck(dir));
	} catch (e) {
		// 올리지 못했으면 다음 호출이 다시 올린다
		if (!(await mount.id.then(() => true, () => false))) mounts.delete(key);
		throw e;
	} finally {
		mount.timer = setTimeout(() => {
			mounts.delete(key);
			mount.id.then((id) => api.close(id)).catch(() => {});
		}, MOUNT_IDLE);
	}
}

/** 슬라이드 번호 → 쪽. 틀리면 Claude 가 바로 고칠 수 있게 영어로 */
function pickFor(deck: Deck, nums: unknown): { no: number; ref: Deck["slides"][number] }[] {
	const all = deck.slides.map((ref, i) => ({ no: i + 1, ref }));
	if (!Array.isArray(nums) || !nums.length) return all;
	const bad = nums.filter((n) => !Number.isInteger(n) || n < 1 || n > all.length);
	if (bad.length) throw new Error(`No slide ${bad.join(", ")}: the deck has ${all.length} slides (numbers follow deck.json order, 1 = first). If you just added a slide, add it to deck.json first.`);
	return [...new Set(nums as number[])].map((n) => all[n - 1]);
}

const say = (text: string) => ({ type: "text", text });
const fail = (text: string) => ({ content: [say(text)], isError: true });

/** 점검 결과 한 덩이: 고칠 말(fix)만. 화면 글(msg)은 사람이 읽는 한국어 요약이다 */
function findingLines(findings: { fix: string }[]) {
	return findings.length ? findings.map((f) => `  - ${f.fix}`).join("\n") : "  (the rule check found nothing)";
}

const agentHandlers: Record<string, (a: Args) => Promise<unknown>> = {
	agent_look: async ({ dir, slides, scale }) => {
		if (!Array.isArray(slides) || !slides.length) return fail('Give the slides to render, e.g. {"slides": [2]}.');
		if (slides.length > 6) return fail("At most 6 slides per call. Use measure for many slides, or call look again for the rest.");
		return withWork(dir, async (id, deck) => {
			const list = pickFor(deck, slides);
			const s = useSettings.getState().s;
			const tpl = deckTemplate(s, deck);
			const pm = pageMargins(deck, tpl);
			const margins = deck.page || !pm ? pm : { ...pm, t: 24, b: 24 };
			// 배율은 1280px 너비 기준: 큰 쪽 크기(1920 등)도 같은 토큰으로 본다
			const k = Math.max(0.25, Math.min(1, Number(scale) || (list.length <= 2 ? 1 : 0.5)));
			const { auditSlide, ownColors, SELF_SKIP } = await import("./audit");
			const content: unknown[] = [];
			const shots: { no: number; ref: (typeof list)[number]["ref"]; w: number; h: number; res: any; snap: any }[] = [];
			for (const { no, ref } of list) {
				const { w, h } = slideSize(deck, ref);
				const { win, dispose } = await offscreen(id, ref.file, w, h);
				let res: any, snap: any;
				// 같은 창에서 재고 찍는다: 잰 자리와 그림이 어긋나지 않게 (audit.ts runAudit 와 같은 까닭)
				try {
					res = await ask(win, { t: "audit", line: false }, 20000);
					snap = await ask(win, { t: "snapshot", scale: k * Math.min(1, 1280 / w) }, 60000);
				} finally { dispose(); }
				shots.push({ no, ref, w, h, res, snap });
			}
			// 여러 쪽에 되풀이되는 템플릿 밖 색은 덱의 색이다 (audit.ts ownColors)
			const deckColors = ownColors(shots.filter((x) => !x.res.error && !x.snap.error).map((x) => x.res.data.nodes), tpl);
			for (const { no, ref, w, h, res, snap } of shots) {
				if (res.error || snap.error) { content.push(say(`Slide ${no} (${ref.file}) could not be rendered: ${res.error || snap.error}`)); continue; }
				const found = auditSlide(res.data.nodes, res.data.w, res.data.h, tpl, margins, deck.target === "web", deckColors).filter((f) => !SELF_SKIP.has(f.rule));
				const [head, data] = String(snap.data).split(",");
				content.push(say(`Slide ${no} (${ref.file}), ${w}×${h}px:\n${findingLines(found)}`));
				content.push({ type: "image", data, mimeType: /image\/(\w+)/.exec(head)?.[0] ?? "image/png" });
			}
			return { content };
		});
	},

	agent_measure: async ({ dir, slides }) =>
		withWork(dir, async (id, deck) => {
			const list = pickFor(deck, slides);
			const s = useSettings.getState().s;
			const tpl = deckTemplate(s, deck);
			const { runAudit } = await import("./audit");
			const all = list.length === deck.slides.length;
			const r = await runAudit(dir, id, deck, tpl, () => {}, { margins: pageMargins(deck, tpl), only: all ? undefined : list.map((x) => x.ref.id) });
			// 대체 텍스트는 앱에 바로 고치기가 있고, 템플릿 회색은 Claude 가 고칠 수 없는 템플릿 구획이다 (audit.ts SELF_SKIP). 제목 자리는 여러 쪽을 함께 볼 때만 뜻이 있어 남긴다
			const bad = r.slides.map((x) => ({ ...x, findings: x.findings.filter((f) => f.rule !== "alt" && f.rule !== "contrastTpl") })).filter((x) => x.findings.length);
			const head = `Checked ${list.length} slide${list.length > 1 ? "s" : ""}${tpl ? ` against the template "${tpl.name}"` : " (imported deck: its own look is kept, so only layout and wording are checked)"}.`;
			if (!bad.length) return { content: [say(`${head} No problems found.`)] };
			return { content: [say(`${head} Fix these, or leave one that is intentional (a full-bleed band, a logo color) and say so:\n` + bad.map((x) => `- slide ${x.no} (${deck.slides[x.no - 1]?.file ?? x.id}):\n${findingLines(x.findings)}`).join("\n"))] };
		}),

	agent_pptx: async ({ dir, slides }) =>
		withWork(dir, async (id, deck) => {
			const out = await inspectSlides(id, deck, pickFor(deck, slides));
			// 원래 그림인 것(<img> · <svg>)은 굳어도 잃는 것이 없어 뺀다
			const brief = out.map((x) => ({
				slide: x.no,
				file: x.file,
				becomesPicture: x.baked.filter((b: any) => !(b.baked === "whole" && (b.tag === "img" || b.tag === "svg"))),
				pastTheEdge: x.overflow,
				motionThatStops: x.motion,
			})).filter((x) => x.becomesPicture.length || x.pastTheEdge.length || x.motionThatStops.length);
			if (!brief.length) return { content: [say("Everything on these slides exports as editable PowerPoint shapes, text and pictures. Nothing is past the slide edge.")] };
			return { content: [say(
				"How these slides come out in PowerPoint. becomesPicture: the element (baked: \"whole\" = with all its children, text no longer editable; \"background\" = only its fill becomes a picture, text stays editable; \"live\" = a live element exported as a still). pastTheEdge: boxes outside the slide (they show outside the slide in PowerPoint). motionThatStops: CSS animations that are still in PPTX. Coordinates are slide pixels.\n" +
				JSON.stringify(brief),
			)] };
		}),

	agent_icon: async ({ query, limit }) => {
		const { findIcons, iconSvg } = await import("./icons");
		const n = Math.max(1, Math.min(12, Number(limit) || 6));
		// 낱말이 여럿이면 모두 든 것부터, 없으면 낱말 하나씩 (「데이터 보안」 → 「보안」)
		const q = String(query || "").trim();
		let hits = q ? findIcons(q) : [];
		if (!hits.length) hits = [...new Set(q.split(/\s+/).flatMap((w) => findIcons(w)))];
		if (!hits.length) return { content: [say(`No icon matches "${q}". Try a simpler or English word (e.g. "chart", "shield", "people"), or draw a simple shape.`)] };
		const lines = hits.slice(0, n).map(([group, name, ko, , inner]) => `${name} (${group} · ${ko})\n${iconSvg(name, inner, "width:48px;height:48px;color:var(--accent)")}`);
		return { content: [say(`Icons for "${q}" (${hits.length} found, showing ${lines.length}). Keep data-icon, viewBox and stroke="currentColor"; change only the style (position, width, height, color):\n\n${lines.join("\n\n")}`)] };
	},

	agent_fonts: async ({ query }) => {
		const { fontIndex } = await import("./fonts");
		const q = String(query || "").trim().toLowerCase().replace(/\s+/g, "");
		const names = [...new Set((await fontIndex()).flatMap((f) => f.family))].filter((n) => !q || n.toLowerCase().replace(/\s+/g, "").includes(q)).sort((a, b) => a.localeCompare(b));
		if (!names.length) return { content: [say(q ? `No installed font matches "${query}". Use the template fonts.` : "The font list could not be read.")] };
		const shown = names.slice(0, 200);
		return { content: [say(`${names.length} installed font famil${names.length > 1 ? "ies" : "y"}${q ? ` matching "${query}"` : ""}${shown.length < names.length ? ` (first ${shown.length})` : ""}:\n${shown.join("\n")}`)] };
	},
};

/** 진행 막대 하나를 띄우고 일을 돌린다 */
async function job<T>(label: string, fn: (step: (i: number, n: number) => void) => Promise<T>): Promise<T> {
	const id = "cli" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
	const step = (i: number, n: number) => useDeck.setState((s) => ({
		jobs: s.jobs.some((j) => j.id === id) ? s.jobs.map((j) => (j.id === id ? { ...j, i, n } : j)) : [...s.jobs, { id, label: `CLI · ${label}`, i, n }],
	}));
	step(0, 0);
	try { return await fn(step); } finally { useDeck.setState((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })); }
}

/** 쪽 번호(1부터) 목록 → 쪽. null 이면 모든 쪽 */
function pick(deck: Deck, nums: number[] | null) {
	const all = deck.slides.map((ref, i) => ({ no: i + 1, ref }));
	if (!nums) return all;
	const bad = nums.filter((n) => n < 1 || n > all.length);
	if (bad.length) throw new Error(`없는 쪽: ${bad.join(", ")} (이 덱은 ${all.length}쪽)`);
	return nums.map((n) => all[n - 1]);
}

const titleOf = (dir: string, d: Deck) => d.title || dir.split(/[\\/]/).pop();

/** 덱의 핀 — 화면에 열린 덱이면 앱이 쥔 것(파일보다 앞설 수 있다), 아니면 .decko/pins.json */
async function pinsOf(dir: string): Promise<Pin[]> {
	const st = useDeck.getState();
	if (sameDir(st.dir, dir)) return st.pins;
	try { return JSON.parse(await api.readText(dir, ".decko/pins.json")); } catch { return []; }
}

function status() {
	const st = useDeck.getState();
	return {
		app: true,
		dir: st.dir || null,
		title: st.deck?.title ?? null,
		slides: st.deck?.slides.length ?? null,
		slide: st.deck ? st.current + 1 : null,
		version: st.versions[0]?.n ?? null,
		running: !!st.running,
		busy: st.busy,
		jobs: st.jobs.map((j) => j.label),
	};
}

/** 화면의 덱을 바꾼다. 앱 안 Claude 가 다른 덱을 고치는 중이면 바꾸지 않는다 */
async function show(dir: string, slide?: number | null) {
	const st = useDeck.getState();
	if (!sameDir(st.dir, dir)) {
		if (st.running) throw new Error("앱 안 Claude 가 다른 덱을 고치는 중이라 화면을 바꾸지 않았다");
		await st.openProject(dir);
		// 다른 덱 창만 남아 main 을 숨겨 두었으면 다시 보인다 — 보이지 않는 창에 덱을 열면 사람은 열린 줄 모른다 (windows.ts)
		getCurrentWindow().show().catch(() => {});
	}
	if (slide) useDeck.getState().setCurrent(slide - 1);
}

const handlers: Record<string, (a: Args) => Promise<unknown>> = {
	status: async () => status(),

	touch: async ({ dir, cmd }) => {
		const st = useDeck.getState();
		const prev = st.outside;
		const fresh = !prev || !sameDir(prev.dir, dir) || Date.now() - prev.at >= OUTSIDE_MS;
		useDeck.setState({ outside: { dir, at: Date.now(), cmd: String(cmd || "") } });
		// 처음 한 번만 알린다 — 명령마다 띄우면 알림이 쌓여 화면을 가린다
		if (fresh && sameDir(st.dir, dir)) st.notify(tNow("outsideNotice"));
		return null;
	},

	style: async ({ dir }) => {
		const s = useSettings.getState().s;
		const deck = await readDeck(dir);
		const tpl = deckTemplate(s, deck);
		return { template: tpl?.name ?? null, imported: !tpl, images: s.image.provider, style: WRITING_RULES + "\n\n" + houseStyle(s, deck) + "\n\n" + imageRules(s, tpl, true) };
	},

	pins: async ({ dir, slides, marks }) => {
		const deck = await readDeck(dir);
		const order = (id: string) => deck.slides.findIndex((x) => x.id === id) + 1;
		// 번호는 앱 안 턴과 같다 — 꽂은 차례. --slides 로 걸러도 번호는 그대로라 pins --done 에 그대로 쓴다.
		// 해결된 의견(협업)은 빼고, 팀원이 남긴 의견이면 누구의 것인지 함께 준다
		const all: PinNote[] = (await pinsOf(dir)).filter((p) => !p.done).map((p, i) => ({ n: i + 1, slide: p.slide, slideNo: order(p.slide), x: p.x, y: p.y, text: p.text, target: p.target, shape: p.shape, by: p.by }));
		const want = Array.isArray(slides) ? all.filter((p) => slides.includes(p.slideNo)) : all;
		// 표시 그림 — 좌표 글만으로는 「어디를 가리키는지」를 자주 잘못 짚는다. 앱 안 턴과 같은 그림을 .decko/attach 에 굽는다
		const pictures = marks && want.length ? await withDeck(dir, (id, d) => markedPictures(dir, id, d, want)) : [];
		return {
			count: all.length,
			pins: want.map((p) => ({
				n: p.n,
				slide: p.slideNo || null,
				file: `slides/${p.slide}.html`,
				x: Math.round(p.x),
				y: Math.round(p.y),
				text: p.text,
				target: p.target ? { tag: p.target.tag, text: p.target.text } : null,
				mark: p.shape ? describe(p.shape) : null,
				by: p.by ?? null,
			})),
			text: want.map(pinLine).join("\n"),
			marks: pictures.map((rel) => join(dir, rel)),
		};
	},

	unpin: async ({ dir, nums }) => {
		const every = await pinsOf(dir);
		// 번호는 pins 와 같이 열린 의견 차례
		const all = every.filter((p) => !p.done);
		const bad = Array.isArray(nums) ? nums.filter((n: number) => n < 1 || n > all.length) : [];
		if (bad.length) throw new Error(`없는 핀: ${bad.join(", ")} (핀 ${all.length}개)`);
		const drop = Array.isArray(nums) ? all.filter((_, i) => nums.includes(i + 1)) : all;
		const st = useDeck.getState();
		// 화면에 열린 덱은 앱이 핀을 쥐고 있다 — 파일만 고치면 다음 핀 변경 때 앱이 옛 목록으로 덮어쓴다
		// 되돌리기에 쌓지 않는다 — 사람이 지운 것이 아니라 CLI 가 고친 뒤 걷은 것이다
		if (sameDir(st.dir, dir)) for (const p of drop) useDeck.getState().removePin(p.id, undefined, true);
		else await api.writeText(dir, ".decko/pins.json", JSON.stringify(every.filter((p) => !drop.includes(p)), null, 1));
		return { removed: drop.length, left: all.length - drop.length };
	},

	gen: async ({ dir }) => {
		const s = useSettings.getState().s;
		if (s.image.provider === "svg") throw new Error("그림 생성 방식이 SVG 라 그림을 만들지 않는다 — 인라인 SVG 로 그린다 (사용자가 앱 설정에서 바꿀 수 있다)");
		const st = useDeck.getState();
		if (st.running && sameDir(st.dir, dir)) throw new Error("앱 안 Claude 가 이 덱을 고치는 중이다 — status --wait 뒤에 다시 한다");
		const deck = await readDeck(dir);
		let tried = 0;
		const errors = await job(`${titleOf(dir, deck)} · ${tNow("generating")}`, (step) => fillGenerated(dir, deck, s, () => step(++tried, 0)));
		return { filled: tried - errors.length, errors };
	},

	refresh: async ({ dir }) => {
		const st = useDeck.getState();
		if (!sameDir(st.dir, dir)) return { refreshed: false };
		await st.refreshVersions();
		try { useDeck.setState({ releases: JSON.parse(await api.readText(st.dir, "releases/releases.json")) }); } catch {}
		return { refreshed: true };
	},

	open: async ({ dir, slide }) => {
		await show(dir, slide);
		return status();
	},

	new: async ({ title, template, open }) => {
		const s = useSettings.getState().s;
		const t = String(title || "").trim() || tNow("untitled");
		// --template 은 이름(또는 id). 없거나 못 찾으면 「새 덱」 템플릿 — 틀린 이름은 조용히 넘기지 않고 고를 수 있는 이름을 알린다
		const want = String(template || "").trim();
		const tpl = want ? s.templates.find((x) => x.name === want || x.id === want) : undefined;
		if (want && !tpl) throw new Error(`없는 템플릿: ${want} (있는 것: ${s.templates.map((x) => x.name).join(", ")})`);
		const dir = await freeDir(t);
		const deck = await createDeck(dir, t, s, tpl?.id);
		let opened = false;
		if (open && !useDeck.getState().running) {
			await useDeck.getState().openProject(dir);
			opened = true;
		} else {
			await api.commit(dir, "새로 만듦");
		}
		// 바깥 세션은 앱의 시스템 프롬프트를 받지 않는다 — 같은 스타일로 만들게 템플릿 규칙을 돌려준다
		// 2026.12.04 : 설정의 만들 방향 기본값이 웹이면 새 덱도 웹 우선이다. 바깥 세션도 그 규칙으로 만들게 함께 돌려준다
		const used = templateOf(s, deck.template);
		return { dir, title: t, opened, template: used.name, style: WRITING_RULES + "\n\n" + templateRules(used, deck.target === "web") + targetRules(deck) };
	},

	import: async ({ path, open }) => {
		const name = String(path).split(/[\\/]/).pop()!;
		const r = await job(name, (step) => importDeck(path, step));
		const opened = !!open && !useDeck.getState().running;
		if (opened) await useDeck.getState().openProject(r.dir);
		return { dir: r.dir, title: r.deck.title, slides: r.deck.slides.length, warnings: r.warnings, opened };
	},

	// 꼴은 경로의 확장자로 — .html(브라우저로 여는 한 파일 · 움직임 · 라이브 요소 그대로) · .pdf · 그 밖은 .pptx (2026.12.02)
	// still: PPTX · PDF 에 그 순간의 그림 · 멈춘 모습으로 들어간 라이브 요소 수 · CSS 움직임 수 · 그 쪽 번호
	export: async ({ dir, out, exact }) =>
		withDeck(dir, (id, deck) => {
			const kind = /\.html?$/i.test(out) ? "html" : /\.pdf$/i.test(out) ? "pdf" : "pptx";
			return job(`${titleOf(dir, deck)} → ${kind.toUpperCase()}`, async (step) => {
				if (kind === "html") {
					const b = await buildHtml(deck, id, step, useSettings.getState().s.lang);
					await api.absWriteBytes(out, b.data);
					return { out, format: kind, slides: b.slides, live: b.live, bytes: b.bytes };
				}
				const { buildPptx } = await import("./exportPptx");
				const b = await buildPptx(deck, id, step, kind === "pptx" && !!exact);
				if (kind === "pdf") {
					// 화면의 「PDF」와 같다 — PowerPoint 가 PPTX 를 PDF 로. 없으면 쪽 그림 PDF (글자를 고를 수 없다)
					let pictures = false;
					try {
						await api.writeBytes(dir, ".decko/run/pdf.pptx", b.data);
						await api.pptPdf(join(dir, ".decko", "run", "pdf.pptx"), out);
					} catch {
						pictures = true;
						const { slidesPdf } = await import("./pdf");
						await api.absWriteBytes(out, await slidesPdf(deck, id, step));
					}
					return { out, format: kind, slides: deck.slides.length, pictures, still: b.still, missingFonts: b.missingFonts };
				}
				await api.absWriteBytes(out, b.data);
				return { out, format: kind, slides: deck.slides.length, exact: !!exact, missingFonts: b.missingFonts, partial: b.partial, still: b.still };
			});
		}),

	shot: async ({ dir, slides, out, scale, frames, every }) =>
		withDeck(dir, async (id, deck) => {
			const list = pick(deck, slides);
			// frames > 1 — 같은 창을 띄워 둔 채 every ms 마다 굽는다 (라이브 요소 · CSS 움직임 확인 · 2026.12.02)
			const n = Math.max(1, Math.min(12, frames || 1)), gap = Math.max(50, every || 500);
			const files: { no: number; id: string; file: string; at?: number }[] = [];
			for (const { no, ref } of list) {
				const { win, dispose } = await offscreen(id, ref.file, slideSize(deck, ref).w, slideSize(deck, ref).h);
				try {
					const t0 = Date.now();
					for (let k = 0; k < n; k++) {
						if (k) await new Promise((r) => setTimeout(r, Math.max(0, t0 + k * gap - Date.now())));
						const at = Date.now() - t0;
						const snap: any = await ask(win, { t: "snapshot", scale: scale || 1 }, 60000);
						if (snap.error) throw new Error(`${no}쪽: ${snap.error}`);
						const file = join(out, n > 1 ? `${no}-${k + 1}.png` : `${no}.png`);
						await api.absWriteBytes(file, bytesFromB64(snap.data.split(",")[1]));
						files.push({ no, id: ref.id, file, ...(n > 1 ? { at } : {}) });
					}
				} finally { dispose(); }
			}
			return { size: deck.size, scale: scale || 1, files };
		}),

	inspect: async ({ dir, slides }) =>
		withDeck(dir, async (id, deck) => ({ size: deck.size, slides: await inspectSlides(id, deck, pick(deck, slides)) })),

	check: async ({ dir }) =>
		withDeck(dir, (id, deck) =>
			job(`${titleOf(dir, deck)} · 비교`, async (step) => {
				const log = await api.log(dir, 1);
				let k = 0;
				const { runCheck } = await import("./check");
				const report = await runCheck(dir, id, deck, log[0]?.n ?? 0, () => step(++k, 0));
				return { ...report, slides: report.slides.map((x) => ({ ...x, web: join(dir, x.web), ppt: join(dir, x.ppt), diff: join(dir, x.diff) })) };
			}),
		),

	audit: async ({ dir }) =>
		withDeck(dir, (id, deck) =>
			job(`${titleOf(dir, deck)} · ${tNow("audit")}`, async (step) => {
				const { runAudit, auditFixPrompt } = await import("./audit");
				const tpl = deckTemplate(useSettings.getState().s, deck);
				const r = await runAudit(dir, id, deck, tpl, step, { margins: pageMargins(deck, tpl) });
				// 바깥 세션은 fix 줄(영어 · 어느 요소인지)로 고친다. 화면 글(msg)은 사람이 읽는 요약.
				// guide — 앱의 「Claude 검토」와 같은 지침. 바깥 세션은 그 자신이 Claude 라 앱이 또 띄우지 않고, 쪽 그림(shot)을 보며 이 지침으로 직접 검토한다
				const { REVIEW_GUIDE } = await import("./review");
				return { ...r, slides: r.slides.filter((x) => x.findings.length), prompt: auditFixPrompt(r), guide: REVIEW_GUIDE };
			}),
		),

	release: async ({ dir, name, notes, pptx }) =>
		withDeck(dir, (id, deck) =>
			job(`${titleOf(dir, deck)} · 버전 만들기`, async (step) => {
				let prev: Release[] = [];
				try { prev = JSON.parse(await api.readText(dir, "releases/releases.json")); } catch {}
				const rel = await makeRelease(dir, id, deck, prev, name || "", notes || "", pptx ? { progress: step } : undefined);
				const st = useDeck.getState();
				if (sameDir(st.dir, dir)) {
					useDeck.setState({ releases: [...prev, rel] });
					await st.refreshVersions();
				}
				return { ...rel, ...(rel.file ? { path: join(dir, rel.file) } : {}) };
			}),
		),
};

let started = false;

/** 설정을 읽은 뒤 한 번 부른다 — 저장 폴더 · 템플릿이 있어야 새 덱을 만든다 */
export async function startRemote() {
	if (started) return;
	started = true;
	await listen<{ id: string; cmd: string; args: Args }>("remote", async (e) => {
		const { id, cmd, args } = e.payload;
		const h = handlers[cmd] ?? agentHandlers[cmd];
		let reply: unknown;
		try {
			if (!h) throw new Error(`모르는 명령: ${cmd}`);
			reply = { ok: true, data: (await h(args || {})) ?? null };
		} catch (err) {
			reply = { ok: false, error: err instanceof Error ? err.message : String(err) };
		}
		await invoke("remote_reply", { id, reply });
	});
	// 설정 「바깥 연결 › 바깥 제어」를 통로에 알린다 — control.json 을 쓰기 전에, 그리고 바뀔 때마다
	const sync = (on: boolean) => invoke("remote_set_enabled", { on }).catch(() => {});
	await sync(useSettings.getState().s.remote.enabled);
	useSettings.subscribe((x, y) => { if (x.s.remote.enabled !== y.s.remote.enabled) sync(x.s.remote.enabled); });
	await invoke("remote_ready");
}
