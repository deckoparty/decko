// 앱 설정 — %APPDATA%/party.decko/settings.json 한 파일. 모양은 여기서 정하고 Rust 는 읽고 쓰기만 한다.
import { type CloudSettings, FREE_CLOUD, normCloud } from "./cloudShape";
import { emit, listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api } from "./api";
import { type Catalog, EMPTY_CATALOG, normCatalog } from "./catalog";
import { remote } from "./transport";

/** 협업 브라우저의 설정 — 그 브라우저에만 남긴다 (이름 · 말 · 테마). 호스트 설정 파일은 원격에서 읽지도 쓰지도 않는다 */
const REMOTE_KEY = "decko.remote.settings";

export type ImageProvider = "svg" | "codex-cli" | "gemini-cli" | "openai" | "gemini";

/** 글자 위계 다섯 단계 — theme.css 의 .t-display … .t-caption 과 --fs-* · --fw-* 변수가 된다 */
export const LEVELS = ["display", "title", "subtitle", "body", "caption"] as const;
export type Level = (typeof LEVELS)[number];
export interface TypeStep { size: number; weight: number }

/** 템플릿 — 덱 만드는 스타일 한 벌. 새 덱의 theme.css 와 매 턴 Claude 에게 실리는 스타일 규칙이 여기서 나온다.
 *  덱은 deck.json 의 template 에 어느 템플릿으로 만들었는지 남겨, 기본 템플릿을 바꿔도 지난 덱은 제 스타일을 따른다.
 *  파일로 주고받을 때는 templates.ts 의 decko-template/1 (.deckot) 꼴이다.
 *  2026.11.26 : 제목 글꼴 · 보조 색 · 글자 위계 · 여백을 더했다. 점검(audit.ts)이 이 값으로 쪽이 템플릿을 벗어났는지 잰다 */
export interface Template {
	id: string;
	name: string;
	/** 본문 글꼴 */
	font: string;
	/** 제목 글꼴 (display · title · subtitle). 비면 본문 글꼴 */
	headFont: string;
	ink: string;
	paper: string;
	accent: string;
	/** 보조 색 — 차트 계열 · 갈래 색. theme.css 의 --c1 … */
	palette: string[];
	/** 글자 위계 — px · 굵기 */
	scale: Record<Level, TypeStep>;
	/** 쪽 가장자리에서 글까지 띄울 거리 px */
	margin: number;
	radius: number;
	stroke: number;
	shadow: "none" | "soft";
	icon: "line" | "solid";
	/** 그림 생성 도구에 함께 넘기는 화풍 (SVG 만 쓸 때는 쓰지 않는다) */
	imageStyle: string;
	/** 글로 적는 스타일 규칙 — 표지 배치 · 머리글 · 글 양 같은 것. 시스템 프롬프트 끝에 붙는다 */
	guide: string;
	/** 어디서 왔는지 — PPTX · 템플릿 파일에서 들였으면 그 파일 이름 */
	from?: string;
	/** 슬라이드 레이아웃을 이 템플릿의 HTML 로 (layouts.ts LayoutId → <section class="slide" data-layout> HTML). 없는 틀은 기본 틀 (2026.12.01) */
	layouts?: Partial<Record<string, string>>;
	/** 레이아웃 목록 — 차례 · 이름 (「슬라이드 마스터 › 템플릿으로 저장」 · 2026.12.02). 새로 만든 틀(id 가 L…)의 HTML 은 layouts 에 같은 id 로 있다.
	 *  이 템플릿으로 새 덱을 만들면 deck.json layouts 가 된다. 없으면 기본 아홉 틀 */
	layoutList?: { id: string; name?: string }[];
	/** 슬라이드 마스터의 <section> — 그려 넣은 도형 · 글 · 그림이 모든 쪽 뒤에 깔린다 (layer.ts · 2026.12.02). 이 템플릿으로 만든 덱의 layouts/master.html 이 된다 */
	master?: string;
	/** 시작 쪽들 — 이 템플릿으로 새 덱을 만들면 표지 한 장 대신 이 쪽들로 시작한다 (starters.ts · 2026.12.03).
	 *  포트폴리오 같은 샘플이 배치(소개 · 도표 · 폰 화면 …)를 잡아 둔다. 색 · 글꼴은 테마 변수로만 써서 템플릿을 고치면 따라 바뀐다 */
	starter?: { title: string; html: string }[];
	/** 원본 그대로 — 들인 PPTX 를 앱 데이터 폴더(templates/<id>/source/original.pptx · 장표 폴더로 풀어 둠)에 두고, 새로 만들면 그 쪽들을 그대로 가져온다 (2026.12.03).
	 *  색 · 글꼴만 뽑는 「파일에서 추가」로는 원본 배치가 남지 않았다. 앱 데이터 폴더 기준 상대 경로 */
	original?: string;
	/** 쪽 크기 px: 없으면 16:9(1280 × 720). 이력서 같은 세로 문서는 A4 세로 794 × 1123 (2026.12.04). 새 덱의 deck.size 가 된다 */
	/*  크기를 정한 템플릿은 같은 비율의 새 덱에서만 고른다(formats.ts fitsSize). 크기가 없는 템플릿은 어느 크기에서나 쓰고, 글자 크기 · 여백을 짧은 변 비율만큼 맞춘다 (fitTemplate) */
	size?: { w: number; h: number };
}

/** 초대 링크를 내주는 길 — app: 앱끼리(p2p.rs) · office: 같은 사무실 망 브라우저(collab_lan) · internet: 어디서나 브라우저(tunnel.rs) */
export type ShareVia = "app" | "office" | "internet";

export interface Settings {
	lang: "ko" | "en";
	theme: "system" | "dark" | "light";
	/** 덱 폴더들이 쌓이는 저장 폴더 */
	library: string;
	recent: string[];
	/** isolated — 대화 요청을 사용자 Claude 설정과 떼어 돌린다 (claude.rs 머리말 · 2026.12.01). 옛 설정은 격리
	 *  engine — 앱 안 요청을 돌릴 CLI (2026.12.02 · engine.rs). path · model 은 Claude Code 의 것이고, codex · gemini 는 그 CLI 의 경로 · 모델이다.
	 *  팀원 PC 실행(runner.rs)은 엔진과 상관없이 path · model 로 Claude 를 쓴다
	 *  selfCheck : 고친 뒤 점검 (2026.12.03 · audit.ts selfCheck). 턴이 고친 쪽을 앱이 재어 새로 생긴 문제를 같은 턴에 한 번 더 고치게 한다. 기본 켬
	 *  tools : 작업 중 그려 보기 (2026.12.03 · mcp.rs). 턴 안에서 Claude 가 슬라이드를 그려 보고 재는 도구. 기본 켬. Gemini 는 붙이지 않는다
	 *  web   : 웹 찾기 (2026.12.03). 쪽 고치기 턴에 웹 검색 · 웹 읽기를 준다. 기본 끔: 덱 내용이 검색어로 나가고 웹 글의 숨은 지시가 섞여 든다 */
	claude: { path: string; model: string; effort: string; isolated: boolean; engine: Engine; codex: EngineCli; gemini: EngineCli; selfCheck: boolean; tools: boolean; web: boolean };
	image: { provider: ImageProvider; openaiKey: string; geminiKey: string; openaiModel: string; geminiModel: string };
	templates: Template[];
	/** 새 덱에 쓰는 템플릿 id */
	template: string;
	/** auto — 새 판을 저절로 확인 · install — 찾으면 내려받아 쉬는 틈에 저절로 설치 (2026.11.25~ 기본 켬) */
	update: { auto: boolean; install: boolean };
	/** 앱 밖 에이전트가 CLI 로 이 앱을 부리는 것을 받을지 (control.rs · remote.ts).
	 *  skillDirs — 에이전트 스킬을 더 깔 폴더 (2026.12.02). Claude Code · Codex · Gemini 자리는 늘 보이므로 그 밖의 에이전트 것만 */
	remote: { enabled: boolean; skillDirs: string[] };
	/** 「설정 › 협업」(기본 꺼짐). on 이면 팀원 세션 — 쪽마다 처음 고친 세션을 이어 쓰고, 요청 · 판에 보낸 사람이 남는다.
	 *  꺼져 있으면 전처럼 대화 세션 하나 · 이름 없이 돈다 */
	/** via — 초대 링크를 어떻게 내줄지 (2026.11.27, 공유 창 맨 위). 다음 공유도 이것으로 연다 (collab.ts setVia).
	 *  shareClaude — 소유자가 자기 Claude 와 세션을 팀원과 함께 쓴다 (2026.11.27, 기본 꺼짐). 끄면 앱 팀원은 자기 PC 의 Claude · 자기 세션 (store Session.owner) */
	collab: { on: boolean; via: ShareVia; shareClaude: boolean };
	/** 이 기기를 쓰는 팀원 이름 — 협업을 켰을 때 대화의 요청과 판(git 작성자)에 남는다. 기기마다 한 번 정한다 */
	me: string;
	/** 앱으로 들어간 공유 덱 — 호스트 주소(origin)와 마지막으로 연 때. 기기 쿠키가 앱에 남아 주소만으로 다시 들어간다 (collab.rs collab_join) */
	shared: SharedDeck[];
	/** 처음 화면의 폴더 · 즐겨찾기 · 정렬 (2026.12.02 · catalog.ts) */
	catalog: Catalog;
	/** 샘플 템플릿에 고친 값 — 샘플 id → 바꾼 칸 (presets.ts freshPresets · 2026.12.03).
	 *  샘플을 고쳐도 내 템플릿에 복사하지 않고 샘플 자리에 그대로 남긴다(저절로 저장). 「원래대로」면 그 샘플의 항목을 지운다 */
	sampleEdits: Record<string, Partial<Template>>;
	/** 처음 설치 샘플 덱을 이미 다뤘는지 (samples.ts · 2026.12.03). 켜진 뒤로는 저장 폴더가 비어도 다시 깔지 않는다 */
	samples: boolean;
	/** 새 덱의 만들 방향 기본값 (2026.12.04). 처음 화면에서 새 덱마다 바꿀 수 있고, 덱이 생긴 뒤에는 덱 메뉴에서 바꾼다 (deck.json target) */
	target: DeckTarget;
	/** 처음 설정(Onboarding.tsx)을 마쳤거나 건너뛰었는지. 설정 파일이 없던 처음 설치에서만 false 로 시작한다 */
	onboarded: boolean;
	/** 덱 화면 따라 하기(Tour.tsx)를 한 번 보였는지 (2026.12.04). 처음 설치에서만 false 로 시작해, 처음 연 덱에서 저절로 한 번 돈다 */
	toured: boolean;
	/** 클라우드 동기화 (cloud.ts · 2026.12.15). 기본은 꺼짐 — 로컬만 쓴다. 전체 또는 고른 덱만 동기화한다 */
	cloud: CloudSettings;
}
/** 만들 방향. pptx: PowerPoint 에서 고칠 덱 · web: 앱 화면 · HTML 로 보일 덱 (prompt.ts targetRules) */
export type DeckTarget = "pptx" | "web";
export type Engine = "claude" | "codex" | "gemini";
export const ENGINES: Engine[] = ["claude", "codex", "gemini"];
/** 화면에 보이는 엔진 이름 */
export const ENGINE_NAME: Record<Engine, string> = { claude: "Claude Code", codex: "Codex CLI", gemini: "Gemini CLI" };
/** 설치 안내 — 처음 화면(없을 때)과 「설정 › 에이전트」가 연다 */
export const ENGINE_INSTALL: Record<Engine, string> = { claude: "https://claude.com/claude-code", codex: "https://developers.openai.com/codex/cli", gemini: "https://github.com/google-gemini/gemini-cli" };
/** path 가 비면 저절로 찾는다 · model 이 비면 그 CLI 의 기본 모델 */
export interface EngineCli { path: string; model: string }

/** 앱 안 요청을 돌릴 엔진과 그 실행 파일 · 모델 — claude_run 에 그대로 넘긴다 (api.claudeRun) */
export function engineRun(s: Settings): { engine: Engine; claudePath: string; model: string } {
	const c = s.claude;
	return c.engine === "claude" ? { engine: "claude", claudePath: c.path, model: c.model } : { engine: c.engine, claudePath: c[c.engine].path, model: c[c.engine].model };
}

/** mine — 이 소유자에게 내 PC 의 Claude 를 쓰게 한다 (runner.rs). 앱으로 들어가면 켜진다(2026.11.27, join.ts) · 사람이 끈 것(false)은 그대로. 없으면 아직 정하지 않았다 */
export interface SharedDeck { url: string; at: number; mine?: boolean; title?: string }

export const SCALE: Record<Level, TypeStep> = {
	display: { size: 64, weight: 700 },
	title: { size: 40, weight: 700 },
	subtitle: { size: 28, weight: 600 },
	body: { size: 24, weight: 400 },
	caption: { size: 16, weight: 400 },
};

export const BASIC: Template = {
	id: "basic", name: "기본", font: "Pretendard", headFont: "", ink: "#16181D", paper: "#FFFFFF", accent: "#E5482D",
	palette: ["#2B6CB0", "#2F855A", "#B7791F"], scale: SCALE, margin: 72,
	radius: 10, stroke: 1.5, shadow: "none", icon: "line", imageStyle: "", guide: "",
};

const HEX = /^#[0-9A-F]{6}$/i;
/** 어디서 왔든(옛 설정 · 템플릿 파일 · PPTX) 빠진 칸을 기본값으로 채우고 틀린 값을 걸러 낸다 */
export function normalizeTemplate(x: any): Template {
	const t: Template = { ...BASIC, ...(x || {}) };
	const step = (v: any, d: TypeStep): TypeStep => ({
		size: Number.isFinite(+v?.size) && +v.size > 4 ? Math.round(+v.size * 10) / 10 : d.size,
		weight: Number.isFinite(+v?.weight) ? Math.min(900, Math.max(100, Math.round(+v.weight / 100) * 100)) : d.weight,
	});
	t.scale = Object.fromEntries(LEVELS.map((l) => [l, step(x?.scale?.[l], SCALE[l])])) as Record<Level, TypeStep>;
	t.palette = Array.isArray(x?.palette) ? x.palette.filter((c: any) => typeof c === "string" && HEX.test(c)).map((c: string) => c.toUpperCase()).slice(0, 6) : BASIC.palette;
	for (const k of ["ink", "paper", "accent"] as const) if (!HEX.test(t[k])) t[k] = BASIC[k];
	t.headFont = typeof t.headFont === "string" ? t.headFont : "";
	t.margin = Number.isFinite(+t.margin) ? Math.min(200, Math.max(0, Math.round(+t.margin))) : BASIC.margin;
	t.layoutList = Array.isArray(x?.layoutList) ? x.layoutList.filter((l: any) => typeof l?.id === "string" && /^[\w-]{1,40}$/.test(l.id)).map((l: any) => ({ id: l.id, ...(typeof l.name === "string" && l.name.trim() ? { name: l.name.slice(0, 80) } : {}) })) : undefined;
	if (!t.layoutList?.length) delete t.layoutList;
	if (typeof t.master !== "string" || !/<section/i.test(t.master)) delete t.master;
	t.starter = Array.isArray(x?.starter) ? x.starter.filter((p: any) => typeof p?.title === "string" && typeof p?.html === "string" && /<section/i.test(p.html)).slice(0, 40).map((p: any) => ({ title: p.title.slice(0, 80), html: p.html })) : undefined;
	if (!t.starter?.length) delete t.starter;
	if (!(t.size && Number.isFinite(+t.size.w) && Number.isFinite(+t.size.h) && +t.size.w >= 200 && +t.size.h >= 200 && +t.size.w <= 4000 && +t.size.h <= 4000)) delete t.size;
	else t.size = { w: Math.round(+t.size.w), h: Math.round(+t.size.h) };
	if (typeof t.original !== "string" || !/^templates\/[\w-]+\/(source\/)?original\.pptx$/.test(t.original)) delete t.original;
	return t;
}

export const DEFAULTS: Settings = {
	lang: "ko",
	theme: "system",
	library: "",
	recent: [],
	claude: { path: "", model: "", effort: "", isolated: true, selfCheck: true, tools: true, web: false, engine: "claude", codex: { path: "", model: "" }, gemini: { path: "", model: "" } },
	image: { provider: "svg", openaiKey: "", geminiKey: "", openaiModel: "gpt-image-1", geminiModel: "gemini-2.5-flash-image" },
	templates: [BASIC],
	template: BASIC.id,
	update: { auto: true, install: true },
	remote: { enabled: true, skillDirs: [] },
	collab: { on: false, via: "app", shareClaude: false },
	me: "",
	shared: [],
	catalog: EMPTY_CATALOG,
	sampleEdits: {},
	samples: false,
	target: "pptx",
	onboarded: false,
	toured: false,
	cloud: FREE_CLOUD,
};

export const templateId = () => "t" + Math.random().toString(36).slice(2, 8);

/** id 의 템플릿 — 없으면(지운 템플릿 · 옛 덱) 기본 템플릿 */
export function templateOf(s: Settings, id?: string): Template {
	return s.templates.find((x) => x.id === id) || s.templates.find((x) => x.id === s.template) || s.templates[0] || BASIC;
}

/** 저장된 설정(옛 꼴 포함) → 지금 꼴. 시험이 부른다 (settings.test.ts) */
export const merge = (v: any): Settings => {
	// 2026.11.24 : 「도형」 탭 · 「추가 지침」 · 이미지 화풍을 템플릿 하나로 모았다. 옛 설정은 「기본」 템플릿 하나로 옮긴다.
	// 「프롬프트」(앱 기본 프롬프트 갈아 끼우기)는 없앴다 — 바꾸면 내보내기 규칙이 빠져 PPTX 가 깨지고, 스타일은 템플릿 지침으로 충분하다
	const templates: Template[] = Array.isArray(v?.templates) && v.templates.length
		? v.templates.map(normalizeTemplate)
		: [normalizeTemplate({ ...(v?.shape || {}), imageStyle: v?.image?.style || "", guide: v?.claude?.extra || "" })];
	const { shape: _s, ...rest } = v || {};
	const { prompt: _p, extra: _e, ...claude } = v?.claude || {};
	const { style: _st, ...image } = v?.image || {};
	return {
		...DEFAULTS,
		...rest,
		claude: {
			...DEFAULTS.claude, ...claude, isolated: claude.isolated !== false, selfCheck: claude.selfCheck !== false, tools: claude.tools !== false, web: claude.web === true,
			engine: ENGINES.includes(claude.engine) ? claude.engine : "claude",
			codex: { ...DEFAULTS.claude.codex, ...(claude.codex || {}) },
			gemini: { ...DEFAULTS.claude.gemini, ...(claude.gemini || {}) },
		},
		image: { ...DEFAULTS.image, ...image },
		templates,
		template: templates.some((x) => x.id === v?.template) ? v.template : templates[0].id,
		update: { ...DEFAULTS.update, ...(v?.update || {}) },
		remote: { enabled: typeof v?.remote?.enabled === "boolean" ? v.remote.enabled : true, skillDirs: Array.isArray(v?.remote?.skillDirs) ? v.remote.skillDirs.filter((x: unknown) => typeof x === "string" && x) : [] },
		collab: { on: !!v?.collab?.on, via: (["app", "office", "internet"] as const).find((x) => x === v?.collab?.via) ?? "app", shareClaude: !!v?.collab?.shareClaude },
		me: typeof v?.me === "string" ? v.me : "",
		shared: Array.isArray(v?.shared) ? v.shared.filter((x: any) => typeof x?.url === "string" && /^(https?|decko):\/\//.test(x.url)).map((x: any) => ({ url: x.url, at: +x.at || 0, mine: typeof x.mine === "boolean" ? x.mine : undefined, title: typeof x.title === "string" ? x.title.slice(0, 120) : undefined })).slice(0, 12) : [],
		catalog: normCatalog(v?.catalog),
		sampleEdits: v?.sampleEdits && typeof v.sampleEdits === "object" && !Array.isArray(v.sampleEdits)
			? Object.fromEntries(Object.entries(v.sampleEdits).filter(([k, e]) => /^rec-[\w-]+$/.test(k) && e && typeof e === "object")) as Record<string, Partial<Template>>
			: {},
		samples: v?.samples === true,
		target: v?.target === "web" ? "web" : "pptx",
		// 처음 설정은 설정 파일이 없을 때(처음 설치)만 띄운다. 이 칸이 없는 옛 설정은 이미 쓰던 사람이라 마친 것으로 본다
		onboarded: v == null ? false : v.onboarded !== false,
		toured: v == null ? false : v.toured !== false,
		cloud: normCloud(v?.cloud),
	};
};

interface Store {
	s: Settings;
	loaded: boolean;
	load: () => Promise<void>;
	set: (fn: (s: Settings) => Settings) => void;
	remember: (dir: string) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** 덱 창끼리 설정을 맞추는 사건 · 보낸 창 표시 — 제가 보낸 것은 받지 않는다 */
const SETTINGS_EVENT = "settings-changed";
const WINDOW_KEY = Math.random().toString(36).slice(2);

export const useSettings = create<Store>()((set, get) => ({
	s: DEFAULTS,
	loaded: false,
	load: async () => {
		if (remote) {
			let raw: any = null;
			try { raw = JSON.parse(localStorage.getItem(REMOTE_KEY) || "null"); } catch {}
			const s = merge(raw);
			s.collab = { on: true, via: "app", shareClaude: false };
			if (!raw?.lang && !navigator.language.startsWith("ko")) s.lang = "en";
			return set({ s, loaded: true });
		}
		const raw = await api.settingsLoad().catch(() => null);
		const s = merge(raw);
		if (!s.library) s.library = (await api.paths()).library;
		set({ s, loaded: true });
		// 다른 덱 창이 바꾼 설정을 받는다 (2026.12.02 · windows.ts) — 받기만 하고 다시 저장하지 않는다.
		// 받지 않으면 이 창이 다음에 저장할 때 옛 설정으로 다른 창의 변경(최근 덱 · 템플릿 · 테마)을 덮는다
		listen<{ from: string; s: Settings }>(SETTINGS_EVENT, (e) => { if (e.payload.from !== WINDOW_KEY) set({ s: merge(e.payload.s) }); }).catch(() => {});
	},
	set: (fn) => {
		const s = fn(get().s);
		set({ s });
		clearTimeout(saveTimer);
		if (remote) {
			try { localStorage.setItem(REMOTE_KEY, JSON.stringify({ me: s.me, lang: s.lang, theme: s.theme })); } catch {}
			return;
		}
		// 다른 창에 알리기도 저장과 함께 잠잠해진 뒤 한 번 (2026.12.03). 설정에는 템플릿 HTML 까지 들어 있는데,
		// 색 고르기 · 여백 슬라이더를 끄는 동안 그림마다 설정 전체를 모든 창에 보내 받는 창이 그때마다 다시 그렸다
		saveTimer = setTimeout(() => {
			emit(SETTINGS_EVENT, { from: WINDOW_KEY, s }).catch(() => {});
			api.settingsSave(s).catch(() => {});
		}, 300);
	},
	remember: (dir) => get().set((s) => ({ ...s, recent: [dir, ...s.recent.filter((d) => d !== dir)].slice(0, 12) })),
}));
