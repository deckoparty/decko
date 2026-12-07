// @vitest-environment happy-dom
// 그림 · 라이브 문서가 바뀌면 그것을 쓰는 쪽만 다시 그린다 (store.ts slidesUsing · npm test)
import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();
let reads = 0;
vi.mock("./api", () => ({
	api: new Proxy({
		readText: async (_d: string, f: string) => { reads++; if (!files.has(f)) throw new Error("none"); return files.get(f)!; },
		list: async (_d: string, sub: string) => [...files.keys()].filter((f) => f.startsWith(sub + "/")).map((f) => [f.slice(sub.length + 1), 0, 0]),
	} as Record<string, unknown>, { get: (o, k) => o[k as string] ?? (async () => null) }),
	deckUrl: () => "",
}));

import type { Commit } from "./api";
import { dropSlideTexts, sameTip, slidesUsing } from "./store";

const deck = { format: "1", title: "t", size: { w: 1280, h: 720 }, theme: "theme.css", created: "", updated: "", slides: [{ id: "a", file: "slides/a.html" }, { id: "b", file: "slides/b.html" }, { id: "c", file: "slides/c.html" }] } as never;

describe("바뀐 그림을 쓰는 쪽", () => {
	beforeEach(() => {
		files.clear();
		reads = 0;
		dropSlideTexts("D");
		files.set("theme.css", ".slide{background:#fff}");
		files.set("slides/a.html", `<img src="../assets/photo.png">`);
		files.set("slides/b.html", `<div style="background:url('../assets/%EC%82%AC%EC%A7%84%201.png')"></div><iframe src="../live/globe.html"></iframe>`);
		files.set("slides/c.html", `<p>글만</p>`);
	});

	it("그 그림이 든 쪽만, 인코딩한 이름(한글 · 빈칸)도 찾는다", async () => {
		expect(await slidesUsing("D", deck, ["assets/photo.png"])).toEqual(new Set(["slides/a.html"]));
		expect(await slidesUsing("D", deck, ["assets/사진 1.png"])).toEqual(new Set(["slides/b.html"]));
		expect(await slidesUsing("D", deck, ["live/globe.html"])).toEqual(new Set(["slides/b.html"]));
	});

	it("아무도 안 쓰는 새 그림이면 다시 그릴 쪽이 없다", async () => {
		expect(await slidesUsing("D", deck, ["assets/new.png"])).toEqual(new Set());
	});

	it("안 바뀐 쪽은 다시 읽지 않고, 그 파일이 바뀌면 그 파일만 다시 읽는다", async () => {
		await slidesUsing("D", deck, ["assets/photo.png"]);
		const first = reads;
		await slidesUsing("D", deck, ["assets/photo.png"]);
		expect(reads).toBe(first);
		files.set("slides/c.html", `<img src="../assets/photo.png">`);
		expect(await slidesUsing("D", deck, ["assets/photo.png"])).toEqual(new Set(["slides/a.html"]));
		dropSlideTexts("D", ["slides/c.html"]);
		expect(await slidesUsing("D", deck, ["assets/photo.png"])).toEqual(new Set(["slides/a.html", "slides/c.html"]));
	});

	it("서식 · 레이아웃 · 라이브 문서가 쓰면 어느 쪽에 걸리는지 몰라 모두", async () => {
		files.set("theme.css", ".slide{background:url(assets/bg.png)}");
		expect(await slidesUsing("D", deck, ["assets/bg.png"])).toBe("all");
		files.set("layouts/master.html", `<img src="../assets/logo.png">`);
		expect(await slidesUsing("D", deck, ["assets/logo.png"])).toBe("all");
		files.set("live/globe.html", `<img src="../assets/earth.jpg">`);
		expect(await slidesUsing("D", deck, ["assets/earth.jpg"])).toBe("all");
	});
});

const commit = (p: Partial<Commit>): Commit => ({ n: 1, hash: "h", short: "h", date: "", subject: "s", tags: [], author: "m", ...p });

describe("판 끝", () => {
	it("끝 커밋 · 개수 · 태그가 같으면 기록 전체를 다시 읽지 않는다", () => {
		const a = commit({ n: 2, hash: "new", tags: ["r1"] });
		const b = commit({ n: 1, hash: "old" });
		expect(sameTip([a, b], [a])).toBe(true);
		expect(sameTip([], [])).toBe(true);
		expect(sameTip([a, b], [commit({ n: 3, hash: "next" })])).toBe(false);
		expect(sameTip([a, b], [commit({ n: 2, hash: "new", tags: ["r1", "r2"] })])).toBe(false);
		expect(sameTip([a], [])).toBe(false);
	});
});
