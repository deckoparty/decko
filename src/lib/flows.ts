// 프로젝트를 들이는 길 — 새로 만들기 · 가져오기(PPTX · PDF · HTML · 문서 · .decko) · 폴더나 .deckob 열기. 처음 화면과 끌어 놓기가 함께 쓴다.
// 2026.12.02 : 가져오기를 PPTX 밖으로 넓혔다 (importAny). PPTX 와 Decko 가 내보낸 HTML 은 슬라이드를 그대로 옮기고,
//   PDF · 그 밖의 HTML · 문서는 새 덱의 첫 요청에 붙여 엔진이 편집할 수 있는 슬라이드로 다시 짓는다.
import { create } from "zustand";
import { api, join } from "./api";
import { useAttach } from "./attach";
import { createDeck, type Deck, newId, readDeck, safeName, writeDeck } from "./deck";
import type { ViewSlide } from "./exportHtml";
import { linkFonts } from "./fonts";
import { type DeckTarget, useSettings } from "./settings";
import { me, useDeck } from "./store";
import { tNow } from "./i18n";
import { HeldElsewhere } from "./windows";
import { place } from "./catalog";
import { asNew, exportedHtml } from "./legacy";
import { canAddDeck } from "./plan";

/** 처음 화면이 지금 보고 있는 폴더 — Library 가 정하고, 처음 화면을 떠나면 비운다. 거기서 만들거나 가져온 덱을 그 폴더에 넣는다.
 *  2026.12.03 : 폴더를 보면서 만든 덱이 미분류로 가서, 돌아와 보면 보던 폴더에 없었다.
 *  만들기 전에 읽어 둔다 — 새 덱을 열면 처음 화면이 내려가며 비운다 */
export const homeFolder = { id: null as string | null };
const fileInto = (folder: string | null, dir: string) => {
	if (folder) useSettings.getState().set((s) => ({ ...s, catalog: place(s.catalog, [dir], folder) }));
};

/** 저장 폴더 안에서 아직 없는 폴더 이름 — 같은 이름이 있으면 뒤에 번호를 붙인다 */
export async function freeDir(name: string) {
	const lib = useSettings.getState().s.library;
	let n = safeName(name), i = 2;
	const base = n;
	while (await api.exists(lib, n)) n = `${base} ${i++}`;
	return join(lib, n);
}

const titleOf = (brief: string) => {
	const line = brief.trim().split(/\r?\n/)[0];
	return line.length > 48 ? line.slice(0, 46) + "…" : line;
};

/** 새 덱. 처음 화면에 모아 둔 자료(attach.ts staged)가 있으면 첫 요청에 붙인다.
 *  2026.11.30 : 주제 없이 자료만 넣어도 시작한다: 제목은 첫 자료의 이름, 요청은 「자료로 만들어 달라」
 *  2026.12.04 : brief 는 Claude 에게 보낼 내용, opts.title 은 덱 제목(직접 적었거나 Claude 가 제안한 것), opts.size 는 쪽 크기.
 *    요청 글 첫 줄을 제목 · 표지에 넣지 않는다(사용자). 제목이 없으면 비워 두고 첫 요청에서 Claude 가 짓는다 (prompt.ts deckOutline).
 *    폴더 이름은 자료 이름이나 「제목 없는 덱」. name 은 가져오기(PDF · HTML · 문서)가 넘기는 원본 파일 이름이라 그대로 제목이 된다
 *  2026.12.04 : opts.target 은 처음 화면에서 고른 만들 방향. 없으면 설정의 기본값 (createDeck) */
export async function startNew(brief: string, template?: string, name?: string, opts: { title?: string; size?: { w: number; h: number }; target?: DeckTarget } = {}) {
	// 무료는 덱 3개까지 — 넘으면 결제 안내만 띄우고 만들지 않는다 (plan.ts · 2026.12.10)
	if (!(await canAddDeck())) return;
	const s = useSettings.getState().s;
	const into = homeFolder.id;
	const staged = useAttach.getState().staged;
	const title = opts.title?.trim() ? titleOf(opts.title) : name ? titleOf(name) : "";
	const dir = await freeDir(title || (staged.length ? titleOf(staged[0].name.replace(/\.[a-z0-9]+$/i, "")) : tNow("untitled")));
	await createDeck(dir, title, s, template, { size: opts.size, target: opts.target });
	fileInto(into, dir);
	await useDeck.getState().openProject(dir);
	const files = staged.length ? await useAttach.getState().flush() : [];
	const text = brief.trim() || (files.length ? tNow("briefFromFiles") : "");
	if (text) useDeck.getState().send(text, files);
	// 자료만 넣었는데 하나도 읽지 못했다 — 파일마다의 까닭(글자 없음 · 암호)은 이미 알렸다. 덱은 표지 한 장으로 남고 Claude 는 시작하지 않았다는 것을 따로 알린다.
	// 2026.11.30 : 알림 없이 빈 덱만 열려 Claude 가 일하는 중인지 멈춘 것인지 알 수 없었다
	else if (staged.length) useDeck.getState().notify(tNow("briefNoFiles"), "err", { sticky: true });
}

/** 템플릿의 레이아웃 · 마스터를 고치는 덱을 연다 — 「설정 › 템플릿 › 직접 만들기」 · 「⋯ › 레이아웃 고치기」 (2026.12.03).
 *  레이아웃은 덱의 「슬라이드 마스터」에서만 그린다. 설정 안에 편집기를 따로 두지 않고, 그 템플릿으로 편집용 덱을 하나 지어 마스터 보기로 연다.
 *  덱은 앱 데이터 폴더(tpl-edit/<템플릿 id>)에 두어 저장 폴더 · 처음 화면에 나오지 않는다. 다시 열면 고치던 덱을 그대로 잇는다 */
export async function editTemplateLayouts(id: string) {
	const s = useSettings.getState().s;
	const tpl = s.templates.find((x) => x.id === id);
	if (!tpl) return;
	const dir = join((await api.paths()).data, "tpl-edit", id);
	if (!(await api.exists(dir, "deck.json"))) {
		const deck = await createDeck(dir, tpl.name, s, id);
		await writeDeck(dir, { ...deck, tplEdit: id });
	}
	await useDeck.getState().openProject(dir);
}

/** PPTX 하나를 저장 폴더에 새 덱으로 들인다 — 첫 판을 남기고, PowerPoint 가 있으면 원본 쪽 그림을 뒤에서 뽑는다.
 *  화면의 가져오기(importFile)와 바깥 CLI(remote.ts)가 함께 쓴다. 덱을 열지는 않는다 */
export async function importDeck(path: string, step: (i: number, n: number) => void) {
	const name = path.split(/[\\/]/).pop()!.replace(/\.pptx$/i, "");
	const dir = await freeDir(name);
	const bytes = new Uint8Array(await api.absReadBytes(path));
	const { importPptx } = await import("./importPptx");
	const { deck, warnings } = await importPptx(bytes, path, dir, name, useSettings.getState().s, step);
	// 글꼴 별칭을 첫 판에 함께 담는다. 2026.11.24 : 열 때만 이어서, 열지 않고 가져온 덱(CLI --no-open)의 쪽 그림 · 내보내기가 대체 글꼴로 가늘게 나왔다
	await linkFonts(dir, deck).catch(() => {});
	// 첫 판은 여기서 남긴다 — 바로 열지 않으면 openProject 의 첫 판 남기기가 늦어져, 아래 「원본 쪽 그림」이 첫 판 이름을 가져간다
	await api.commit(dir, "PPTX 가져옴", me());
	// 원본 쪽 그림 — PowerPoint 가 있으면 뒤에서 뽑는다. 없으면 조용히 넘어간다
	api.pptSnapshot(join(dir, "source", "original.pptx"), join(dir, "source", "pages"), deck.size.w, deck.size.h).then(async (pages) => {
		if (!pages) return;
		// Claude 턴이 도는 중이면 끝나기를 기다린다 — 반쯤 고친 파일이 「원본 쪽 그림」 판에 섞이고 deck.json 을 덮어쓰지 않게
		while (useDeck.getState().running) await new Promise((r) => setTimeout(r, 1000));
		const d = await readDeck(dir);
		d.source = { ...(d.source || { kind: "pptx" }), pages };
		await writeDeck(dir, d);
		await api.commit(dir, "원본 쪽 그림 저장");
		if (useDeck.getState().dir === dir) useDeck.getState().refreshVersions();
	}, () => {});
	return { dir, name, deck, warnings };
}

/** PPTX 가져오기는 화면을 막지 않는다 — 오른쪽 아래 작은 진행 막대(jobs)만 띄우고, 그동안 다른 프로젝트를 보거나 고칠 수 있다.
 *  끝났을 때 아무 프로젝트도 열려 있지 않으면 바로 열고, 무언가 작업 중이면 화면을 빼앗지 않고 알림의 「열기」로 둔다. */
export async function importFile(path: string) {
	if (!(await canAddDeck())) return;
	const st = useDeck.getState();
	const name = path.split(/[\\/]/).pop()!.replace(/\.pptx$/i, "");
	const id = "imp" + Date.now().toString(36);
	const into = homeFolder.id;
	const step = (i: number, n: number) => useDeck.setState((s) => ({
		jobs: s.jobs.some((j) => j.id === id) ? s.jobs.map((j) => (j.id === id ? { ...j, i, n } : j)) : [...s.jobs, { id, label: name, i, n }],
	}));
	step(0, 0);
	try {
		const { dir, warnings } = await importDeck(path, step);
		fileInto(into, dir);
		const ko = useSettings.getState().s.lang === "ko";
		const names: Record<string, [string, string]> = { emf: ["EMF 그림", "EMF images"], chart: ["차트", "charts"], object: ["개체", "objects"], custGeom: ["자유형 도형", "freeform shapes"] };
		const differ = warnings.length ? (ko ? "원본과 다를 수 있음: " : "May differ from original: ") + warnings.map((w) => names[w]?.[ko ? 0 : 1] || w).join(" · ") : "";
		if (!useDeck.getState().deck) {
			await st.openProject(dir);
			if (differ) st.notify(differ);
		} else {
			st.notify(`${name} · ${tNow("imported")}${differ ? " · " + differ : ""}`, "ok", { action: { label: tNow("open"), run: () => useDeck.getState().openProject(dir) } });
		}
	} catch (e) {
		st.notify(`${name} · ${String(e)}`, "err");
	} finally {
		useDeck.setState((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }));
	}
}

/** 여는 중인 덱 (2026.12.03). 카드를 누른 뒤 작업 화면이 뜨기까지(덱 읽기 · 폴더 감시 · 판 기록 준비) 처음 화면에 진행 줄과 그 카드 표시를 띄운다.
 *  전에는 그동안 아무 표시가 없어 두 번 누르게 되고, 두 번째 열기가 첫 열기와 겹쳐 폴더 감시가 하나 더 걸린 채 남았다 */
export const useOpening = create<{ path: string | null }>(() => ({ path: null }));

export async function openAny(path: string) {
	// PPTX 는 따로 진행 막대를 띄우고 오래 걸린다(importFile). 그동안 다른 덱 열기를 막지 않게 먼저 보낸다
	if (/\.pptx$/i.test(path)) return importFile(path);
	// 여는 동안 들어온 열기는 버린다 (두 번 누르기 · 다른 카드 누르기)
	if (useOpening.getState().path) return;
	useOpening.setState({ path });
	const st = useDeck.getState();
	const into = homeFolder.id;
	try {
		// 묶음 파일 (sync.rs) : 팀원이 보낸 덱을 처음 받는다. 승인 기록을 검증한 뒤 연다
		if (/\.deckob$/i.test(path)) {
			if (!(await canAddDeck())) return;
			const name = path.split(/[\\/]/).pop()!.replace(/\.deckob$/i, "");
			const dir = await api.syncOpen(path, await freeDir(name));
			fileInto(into, dir);
			return await st.openProject(dir);
		}
		if (/\.decko$/i.test(asNew(path))) {
			if (!(await canAddDeck())) return;
			const name = asNew(path).split(/[\\/]/).pop()!.replace(/\.decko$/i, "");
			const dir = await api.unpack(path, await freeDir(name));
			fileInto(into, dir);
			return await st.openProject(dir);
		}
		const dir = /deck\.json$/i.test(path) ? path.replace(/[\\/]deck\.json$/i, "") : path;
		await st.openProject(dir);
	} catch (e) {
		// 다른 창이 연 덱 — 그 창이 앞으로 왔다 (windows.ts)
		if (e instanceof HeldElsewhere) return;
		st.notify(String(e), "err");
	} finally {
		useOpening.setState({ path: null });
	}
}

/** 가져오기 갈래와 확장자 — 처음 화면 「가져오기」 메뉴 · 파일 고르기 거르개
 *  2026.12.03 : .decko 를 가져오기에 넣었다. 따로 있던 「Decko 파일 열기」도 저장 폴더에 사본을 풀어 여는 일이라 가져오기와 같았다.
 *  .deckob 는 사본이 아니라 팀의 덱에 들어가는 일이라 「초대 링크로 참여」 창에 둔다 (SharedDecks.tsx JoinDialog) */
export const IMPORT_EXT = { pptx: ["pptx"], pdf: ["pdf"], html: ["html", "htm"], doc: ["docx", "hwpx", "md", "txt"], decko: ["decko"] } as const;
export type ImportKind = keyof typeof IMPORT_EXT;
export const importKindOf = (path: string): ImportKind | null => {
	const ext = (/\.([a-z0-9]+)$/i.exec(asNew(path))?.[1] || "").toLowerCase();
	return (Object.keys(IMPORT_EXT) as ImportKind[]).find((k) => (IMPORT_EXT[k] as readonly string[]).includes(ext)) ?? null;
};

/** 파일 하나를 새 덱으로 가져온다. template 은 엔진이 다시 지을 때 쓸 템플릿 (PPTX · Decko HTML 은 원본 모양을 그대로 둔다) */
export async function importAny(path: string, template?: string) {
	const kind = importKindOf(path);
	if (kind === "pptx") return importFile(path);
	if (kind === "decko") return openAny(path);
	if (!kind) return useDeck.getState().notify(tNow("dropNo"), "err");
	try {
		if (kind === "html") {
			const text = new TextDecoder().decode(new Uint8Array(await api.absReadBytes(path)));
			const own = parseDeckoHtml(text);
			if (own) return await importDeckoHtml(path, own);
		}
		// 엔진이 다시 짓는다 — 처음 화면에 모아 둔 자료와 섞이지 않게 이 파일 하나만 붙인다
		const keep = useAttach.getState().staged;
		useAttach.setState({ staged: [] });
		useAttach.getState().stage([path]);
		try { await startNew(tNow(kind === "pdf" ? "importPdfBrief" : kind === "html" ? "importHtmlBrief" : "importDocBrief"), template, path.split(/[\\/]/).pop()!.replace(/\.[a-z0-9]+$/i, "")); }
		finally { if (!useDeck.getState().deck) useAttach.setState({ staged: keep }); }
	} catch (e) {
		useDeck.getState().notify(String(e), "err");
	}
}

/** Decko 가 내보낸 HTML 한 파일 (exportHtml.ts viewerHtml) — 아니면 null.
 *  쪽 문서의 자리표(__DECKOR<n>__)를 자원 표의 data: 주소로 되돌리고, 내보낼 때 단 쪽 넘김 스크립트(withSlideKeys)를 뗀다 */
export function parseDeckoHtml(raw: string): { title: string; size: { w: number; h: number }; slides: ViewSlide[] } | null {
	const text = exportedHtml(raw);
	if (!/<meta name="generator" content="Decko">/i.test(text)) return null;
	const json = (id: string) => {
		const m = new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(text);
		try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
	};
	const res: string[] | null = json("decko-res");
	const slides: ViewSlide[] | null = json("decko-slides");
	const size = /var W=(\d+),H=(\d+)/.exec(text);
	if (!Array.isArray(res) || !Array.isArray(slides) || !slides.length || !size) return null;
	const title = /<title>([\s\S]*?)<\/title>/.exec(text)?.[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim() || "";
	const fill = (html: string) => html
		.replace(/__DECKOR(\d+)__/g, (m, i) => res[+i] ?? m)
		.replace(/<script>addEventListener\("keydown"[\s\S]*?<\/script>(?=\s*<\/body>|\s*$)/i, "");
	return { title, size: { w: +size[1], h: +size[2] }, slides: slides.map((x) => ({ ...x, html: fill(x.html) })) };
}

/** 쪽 문서를 그대로 새 덱의 슬라이드 파일로 — 노트 · 전환 · 제목도 옮긴다 */
async function importDeckoHtml(path: string, own: NonNullable<ReturnType<typeof parseDeckoHtml>>) {
	if (!(await canAddDeck())) return;
	const st = useDeck.getState();
	const s = useSettings.getState().s;
	const into = homeFolder.id;
	const title = own.title || path.split(/[\\/]/).pop()!.replace(/\.html?$/i, "");
	const dir = await freeDir(title);
	const deck: Deck = await createDeck(dir, title, s);
	const refs = [];
	for (const [i, x] of own.slides.entries()) {
		// 첫 쪽은 createDeck 가 만든 표지 자리에 쓴다. 쓰지 않는 표지 파일이 남지 않게
		const id = i ? newId() : deck.slides[0].id;
		const file = i ? `slides/${id}.html` : deck.slides[0].file;
		await api.writeText(dir, file, x.html);
		refs.push({ id, file, ...(x.title ? { title: x.title } : {}), ...(x.notes ? { notes: x.notes } : {}), ...(x.tr ? { transition: x.tr as any } : {}), ...(x.w && x.h ? { size: { w: x.w, h: x.h } } : {}) });
	}
	await writeDeck(dir, { ...deck, size: own.size, slides: refs });
	await api.commit(dir, "HTML 가져옴", me());
	fileInto(into, dir);
	await st.openProject(dir);
}
