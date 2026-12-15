// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, join } from "../lib/api";
import { importAny, openAny, startNew } from "../lib/flows";
import { merge, useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";
import Settings from "./Settings";

vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "0.0.0-test" }));
vi.mock("../lib/samples", async (orig) => ({ ...await orig<typeof import("../lib/samples")>(), SAMPLES: [] }));

const initial = useSettings.getState().s;
const originalOpen = useDeck.getState().openProject;
const library = "/library";
const files = new Map<string, string>();

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	useSettings.setState({ s: merge({ ...initial, lang: "ko", library, plan: { pro: false, until: 0 } }) });
	useDeck.setState({ openProject: vi.fn().mockResolvedValue(undefined) });
	for (const name of ["One", "Two", "Three"]) files.set(join(library, name, "deck.json"), name);
	vi.spyOn(api, "library").mockImplementation(async () => [...files.keys()].filter((p) => p.endsWith("/deck.json"))
		.map((p) => ({ dir: p.slice(0, -10), deck: { title: files.get(p) }, modified: 1 })));
	vi.spyOn(api, "exists").mockImplementation(async (dir, file) => file === "assets/fonts/PretendardVariable.woff2" || files.has(join(dir, file, "deck.json")));
	vi.spyOn(api, "vcsInit").mockResolvedValue(undefined);
	vi.spyOn(api, "writeText").mockImplementation(async (dir, rel, value) => { files.set(join(dir, rel), value); });
});

afterEach(() => {
	files.clear();
	useSettings.setState({ s: initial });
	useDeck.setState({ openProject: originalOpen });
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("로컬 덱 개수 제한 없음", () => {
	it.each([false, true])("덱 세 개가 있어도 넷째와 다섯째를 별도 폴더에 만든다 (이전 Pro: %s)", async (pro) => {
		const plan = { pro, until: pro ? 1000 : 0 };
		useSettings.setState({ s: merge({ ...useSettings.getState().s, plan }) });
		await startNew("", "basic", "Three");
		await startNew("", "basic", "Three");
		expect(files.get("/library/Three/deck.json")).toBe("Three");
		for (const dir of ["/library/Three 2", "/library/Three 3"]) {
			expect(api.vcsInit).toHaveBeenCalledWith(dir);
			expect(JSON.parse(files.get(join(dir, "deck.json"))!).title).toBe("Three");
			expect(useDeck.getState().openProject).toHaveBeenCalledWith(dir);
		}
		expect(api.library).not.toHaveBeenCalled();
		expect(useSettings.getState().s.plan).toEqual(plan);
	});

	it("기존 로컬 패키지와 서명된 공유 묶음을 각자의 경로로 가져온다", async () => {
		vi.spyOn(api, "unpack").mockImplementation(async (_, dir) => dir);
		vi.spyOn(api, "syncOpen").mockImplementation(async (_, dir) => dir);
		await importAny("/input/One.decko");
		await openAny("/input/Team.deckob");
		expect(api.unpack).toHaveBeenCalledExactlyOnceWith("/input/One.decko", "/library/One 2");
		expect(api.syncOpen).toHaveBeenCalledExactlyOnceWith("/input/Team.deckob", "/library/Team");
		expect(useDeck.getState().openProject).toHaveBeenCalledTimes(2);
		expect(api.library).not.toHaveBeenCalled();
	});

	it("내보낸 HTML을 덱 네 번째로 가져와 Git에 첫 판을 남긴다", async () => {
		const html = '<meta name="generator" content="Decko"><title>Fourth</title><script type="application/json" id="decko-res">[]</script>'
			+ '<script type="application/json" id="decko-slides">[{"html":"<section>hello</section>","notes":"note"}]</script><script>var W=900,H=500</script>';
		vi.spyOn(api, "absReadBytes").mockResolvedValue(new TextEncoder().encode(html).buffer);
		vi.spyOn(api, "commit").mockResolvedValue(null);
		await importAny("/input/slide.html");
		const deck = JSON.parse(files.get("/library/Fourth/deck.json")!);
		expect(deck.size).toEqual({ w: 900, h: 500 });
		expect(deck.slides[0].notes).toBe("note");
		expect(files.get(join("/library/Fourth", deck.slides[0].file))).toBe("<section>hello</section>");
		expect(api.commit).toHaveBeenCalledOnce();
		expect(useDeck.getState().openProject).toHaveBeenCalledWith("/library/Fourth");
		expect(api.library).not.toHaveBeenCalled();
	});

	it("설정에서 이전 연간 구독 안내와 개발용 요금제 전환을 제거한다", async () => {
		const host = document.createElement("div");
		const root = createRoot(host);
		try {
			await act(async () => root.render(<Settings tab="update" onClose={() => {}} />));
			expect(host.querySelector("nav")?.textContent).toContain("업데이트");
			const update = host.querySelector(".pane");
			expect(update?.textContent).toContain("업데이트");
			expect(update?.textContent).not.toMatch(/연간|구독하기|Decko Pro/);
		} finally {
			act(() => root.unmount());
		}
	});
});

it.each(["general", "cloud", "plan"] as const)("출시 플래그가 없으면 %s 진입에서 로그인·클라우드·요금제를 숨긴다", async tab => {
	const status = vi.spyOn(api, "partyStatus").mockResolvedValue({ account: null, persistent: false });
	const cloud = vi.spyOn(api, "cloudStatus").mockResolvedValue({ configured: false, link: null });
	const billing = vi.spyOn(api, "cloudPlan").mockRejectedValue("unavailable");
	const host = document.createElement("div");
	const root = createRoot(host);
	try {
		await act(async () => root.render(<Settings tab={tab} onClose={() => {}} />));
		expect(host.querySelector(".pane h3")?.textContent).toBe("일반");
		expect(host.textContent).not.toMatch(/Decko Party|클라우드|요금제|로그인/);
		expect(status).not.toHaveBeenCalled();
		expect(cloud).not.toHaveBeenCalled();
		expect(billing).not.toHaveBeenCalled();
	} finally {
		act(() => root.unmount());
	}
});
