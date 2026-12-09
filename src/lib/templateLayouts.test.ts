// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { api } from "./api";
import { createDeck } from "./deck";
import { layerFor } from "./layer";
import { freshPresets } from "./presets";
import { systemPrompt } from "./prompt";
import { BASIC, merge } from "./settings";
import { templateJson } from "./templates";

afterEach(() => vi.restoreAllMocks());

it("목록에서 빠진 샘플의 사본도 지침과 레이아웃을 유지한다", async () => {
	const files = new Map<string, string>();
	vi.spyOn(api, "vcsInit").mockResolvedValue(undefined);
	vi.spyOn(api, "exists").mockResolvedValue(true);
	vi.spyOn(api, "writeText").mockImplementation(async (_, rel, text) => { files.set(rel, text); });
	const tpl = {
		...BASIC,
		id: "rec-style-glass-ab1234",
		name: "내 표지",
		guide: "### 표지와 본문\n제목은 가운데에 둔다.",
		layoutList: [{ id: "title" }, { id: "titleContent" }, { id: "blank" }],
		layouts: {
			title: `<section class="slide" data-layout="title"><div data-deco></div><div class="t-display" data-ph="title"></div></section>`,
			titleContent: `<section class="slide" data-layout="titleContent"><div class="t-body" data-ph="body"></div></section>`,
		},
	};
	const settings = merge({ templates: [tpl], template: tpl.id });
	expect(settings.templates).toEqual([tpl]);
	expect(freshPresets(settings).some((p) => p.id.startsWith("rec-style-"))).toBe(false);
	expect(JSON.parse(templateJson(settings.templates[0])).template.guide).toBe(tpl.guide);

	const deck = await createDeck("/sample", "Notes & sketches", settings, tpl.id);
	expect(deck.template).toBe(tpl.id);
	expect(deck.layouts).toEqual([{ id: "title", file: "layouts/title.html" }, { id: "titleContent", file: "layouts/titleContent.html" }, { id: "blank" }]);
	expect(files.get("layouts/titleContent.html")).toContain('data-ph="body"');
	const cover = deck.slides[0];
	expect(cover.layout).toBe("title");
	expect(files.get(cover.file)).toContain("Notes &amp; sketches");
	expect(files.get(cover.file)).not.toContain("data-deco");
	const layer = await layerFor(deck, 0, async (file) => files.get(file)?.replace(/<link[^>]+>/g, "") ?? null);
	expect(layer).toContain("data-deco");
	expect(layer).not.toContain("data-ph");
	expect(systemPrompt(settings, deck)).toContain(tpl.guide);
});
