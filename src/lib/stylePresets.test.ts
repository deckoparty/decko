// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { coverFromLayout, createDeck } from "./deck";
import { fitsSize, sizeOf } from "./formats";
import { layerFor } from "./layer";
import { phsOf } from "./layouts";
import { systemPrompt } from "./prompt";
import { DEFAULTS, normalizeTemplate } from "./settings";
import { stylePresets, styleSampleTitle } from "./stylePresets";
import { templateJson } from "./templates";

afterEach(() => vi.restoreAllMocks());

describe("디자인 스타일", () => {
	it("한국어·영어로 서로 다른 편집용 표지와 본문을 제공하고 다른 비율의 목록을 바꾸지 않는다", () => {
		for (const lang of ["ko", "en"] as const) {
			const styles = stylePresets(lang);
			expect(styles).toHaveLength(9);
			const geometries = { title: new Set<string>(), titleContent: new Set<string>() };
			for (const p of styles) {
				expect(fitsSize(p, sizeOf("wide"))).toBe(true);
				expect(fitsSize(p, sizeOf("portrait"))).toBe(false);
				for (const id of ["title", "titleContent"] as const) {
					const html = p.layouts![id]!;
					const slots = phsOf(html);
					expect(slots.map((x) => x.name)).toEqual(["title", id === "title" ? "subtitle" : "body"]);
					expect(slots.every(({ x, y, w, h }) => x > 0 && y > 0 && x + w <= 100 && y + h <= 100)).toBe(true);
					geometries[id].add(JSON.stringify(slots));
					expect(html).toContain("data-deco");
					expect(html).not.toMatch(/<img|<svg|#[0-9a-f]{3,6}\b|gradient\(/i);
				}
				const sample = styleSampleTitle(p.id, lang)!;
				expect(coverFromLayout(p.layouts!.title!, sample)).toContain(sample);
				const saved = normalizeTemplate(JSON.parse(templateJson(p)).template);
				expect(saved.guide.match(/^### /gm)).toHaveLength(4);
				expect(saved.guide).toBe(p.guide);
				expect(saved.layouts).toEqual(p.layouts);
			}
			for (const g of Object.values(geometries)) expect(g.size).toBe(styles.length);
		}
	});

	it("새 덱은 스타일 틀을 보관하고, 표지 장식은 레이아웃 층에 한 번만 그린다", async () => {
		const files = new Map<string, string>();
		vi.spyOn(api, "vcsInit").mockResolvedValue(undefined);
		vi.spyOn(api, "exists").mockResolvedValue(true);
		vi.spyOn(api, "writeText").mockImplementation(async (_, rel, text) => { files.set(rel, text); });
		const tpl = stylePresets("en").find((p) => p.id === "rec-style-glass")!;
		const settings = { ...DEFAULTS, templates: [tpl] };
		const deck = await createDeck("/sample", "Notes & sketches", settings, tpl.id);
		expect(deck.layouts).toContainEqual({ id: "title", file: "layouts/title.html" });
		expect(deck.layouts).toContainEqual({ id: "titleContent", file: "layouts/titleContent.html" });
		expect(deck.layouts).toContainEqual({ id: "blank" });
		expect(files.get("layouts/titleContent.html")).toContain('data-ph="body"');
		const cover = deck.slides[0];
		expect(cover.layout).toBe("title");
		expect(files.get(cover.file)).toContain("Notes &amp; sketches");
		expect(files.get(cover.file)).not.toContain("data-deco");
		const layer = await layerFor(deck, 0, async (file) => files.get(file)?.replace(/<link[^>]+>/g, "") ?? null);
		expect(layer).toContain("data-deco");
		expect(layer).not.toContain("data-ph");
		expect(systemPrompt(settings, deck)).toContain(tpl.guide);
		expect(systemPrompt(settings, deck)).not.toContain("## Output target of this deck: web");
		expect(systemPrompt(settings, { ...deck, target: "web" })).toContain("## Output target of this deck: web");
	});
});
