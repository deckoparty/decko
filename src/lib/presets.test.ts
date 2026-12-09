import { describe, expect, it } from "vitest";
import { contrast } from "./oklch";
import { presets } from "./presets";
import { BASIC, normalizeTemplate } from "./settings";

describe("샘플 템플릿", () => {
	it("두 말 모두 이름 · 지침이 있고 id 가 겹치지 않는다", () => {
		for (const lang of ["ko", "en"] as const) {
			const ps = presets(lang);
			expect(ps.length).toBeGreaterThan(0);
			expect(new Set(ps.map((p) => p.id)).size).toBe(ps.length);
			for (const p of ps) {
				expect(p.id).toMatch(/^rec-/);
				expect(p.id).not.toBe(BASIC.id);
				expect(p.name.trim()).not.toBe("");
				expect(p.guide.trim()).not.toBe("");
			}
		}
	});
	it("설정에 들일 때 고쳐지는 칸이 없다 — 빠지거나 틀린 값이 없다", () => {
		for (const p of presets("ko")) expect(normalizeTemplate(p)).toEqual(p);
	});
	it("바탕 위 글자는 7:1, 강조색은 3:1 을 넘는다 (점검이 낮은 대비를 걸러 낸다)", () => {
		for (const p of presets("ko")) {
			expect(contrast(p.ink, p.paper), p.id).toBeGreaterThanOrEqual(7);
			expect(contrast(p.accent, p.paper), p.id).toBeGreaterThanOrEqual(3);
		}
	});
	it("화면 글에 긴 대시를 쓰지 않는다", () => {
		for (const lang of ["ko", "en"] as const) for (const p of presets(lang)) expect(p.name + p.guide).not.toContain("—");
	});
});

describe("시작 쪽 (starters.ts)", () => {
	it("포트폴리오 샘플은 배치를 잡아 둔 쪽들로 시작하고, 쪽마다 테마 변수만 쓴다", async () => {
		const { starterSlides } = await import("./starters");
		for (const lang of ["ko", "en"] as const) for (const id of ["rec-dev-portfolio", "rec-design-portfolio", "rec-interview-intro"]) {
			const list = starterSlides(id, lang)!;
			expect(list.length, id).toBeGreaterThanOrEqual(5);
			for (const p of list) {
				expect(p.html).toMatch(/^<section class="slide"/);
				expect(p.title.trim()).not.toBe("");
				// 색을 박아 넣지 않는다 — 템플릿 색을 바꾸면 따라 바뀌어야 한다 (흰 글자 · 그림자는 예외)
				expect(p.html.replace(/#fff\b/gi, "").match(/#[0-9a-f]{3,6}\b/gi), `${id} ${p.title}`).toBeNull();
				expect(p.html).not.toContain("—");
			}
		}
		expect(starterSlides("basic", "ko")).toBeNull();
	});
	it("샘플을 설정에 들여도 시작 쪽이 남는다", () => {
		const dev = presets("ko").find((p) => p.id === "rec-dev-portfolio")!;
		expect(normalizeTemplate(dev).starter?.length).toBe(dev.starter!.length);
	});
});

describe("샘플 줄 (2026.12.03)", () => {
	it("내 템플릿에 들인 샘플도 샘플 줄에 남고, 복사본도 그 샘플의 견본 글을 쓴다", async () => {
		const { freshPresets, sampleIdOf, sampleText } = await import("./presets");
		const all = presets("ko").map((p) => p.id);
		expect(all.filter((id) => !id.startsWith("rec-style-"))).toEqual(["rec-dev-portfolio", "rec-design-portfolio", "rec-interview-intro", "rec-resume-modern", "rec-resume-classic", "rec-card-square", "rec-card-45", "rec-story-916"]);
		expect(sampleIdOf("rec-style-bauhaus-ab12cd")).toBe("rec-style-bauhaus");
		const s = { lang: "ko", templates: [{ id: "rec-dev-portfolio" }, { id: "rec-dev-portfolio-ab12cd" }] } as never;
		expect(freshPresets(s).map((p) => p.id)).toEqual(all);
		expect(sampleIdOf("rec-dev-portfolio-ab12cd")).toBe("rec-dev-portfolio");
		expect(sampleText("rec-dev-portfolio-ab12cd", "ko")?.title).toBe(sampleText("rec-dev-portfolio", "ko")?.title);
		expect(sampleIdOf("t9x8y7")).toBeNull();
	});
});

describe("샘플에 고친 값 (2026.12.03)", () => {
	it("샘플 줄은 고친 값을 얹어 보이고, 설정을 다시 읽어도 남는다", async () => {
		const { freshPresets } = await import("./presets");
		const { merge } = await import("./settings");
		const s = merge({ lang: "ko", sampleEdits: { "rec-dev-portfolio": { accent: "#123456" }, "bad id": { accent: "#000000" } } });
		expect(Object.keys(s.sampleEdits)).toEqual(["rec-dev-portfolio"]);
		const dev = freshPresets(s).find((p) => p.id === "rec-dev-portfolio")!;
		expect(dev.accent).toBe("#123456");
		expect(dev.starter?.length).toBeGreaterThan(0);
		expect(merge({}).sampleEdits).toEqual({});
	});
});

describe("세로 이력서 (2026.12.04)", () => {
	it("A4 세로 쪽 크기를 들고, 시작 쪽이 쪽 안에 있고, 저장 · 불러오기에서 크기가 남는다", () => {
		for (const id of ["rec-resume-modern", "rec-resume-classic"]) {
			const p = presets("ko").find((x) => x.id === id)!;
			expect(p.size).toEqual({ w: 794, h: 1123 });
			expect(p.starter?.length).toBe(2);
			for (const sl of p.starter!) for (const m of sl.html.matchAll(/top:(\d+)px/g)) expect(+m[1]).toBeLessThan(1123);
			expect(normalizeTemplate(JSON.parse(JSON.stringify(p))).size).toEqual({ w: 794, h: 1123 });
		}
		expect(normalizeTemplate({ ...BASIC, size: { w: 5, h: 9 } } as never).size).toBeUndefined();
		expect(normalizeTemplate({ ...BASIC }).size).toBeUndefined();
	});
});
