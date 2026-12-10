// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { DAY_MS, usePlanSheet } from "../lib/plan";
import { useSettings } from "../lib/settings";
import PlanSheet from "./PlanSheet";
import Settings from "./Settings";

vi.mock("../lib/samples", async (importOriginal) => ({ ...await importOriginal<typeof import("../lib/samples")>(), SAMPLES: [] }));

const initial = useSettings.getState().s;
let root: Root | undefined;
let host: HTMLDivElement;
const closeSettings = vi.fn();

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

afterEach(() => {
	if (root) act(() => root!.unmount());
	root = undefined;
	host?.remove();
	useSettings.setState({ s: initial });
	usePlanSheet.setState({ open: false });
	closeSettings.mockClear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

async function openPlan(count: number | null, until = 0) {
	const library = vi.spyOn(api, "library");
	if (count === null) library.mockRejectedValue(new Error("library"));
	else library.mockResolvedValue(Array.from({ length: count }, (_, i) => ({ dir: `deck-${i}`, deck: { title: `Deck ${i}` }, modified: i })));
	useSettings.setState({ s: { ...initial, lang: "ko", library: "library", plan: { pro: !!until, until } } });
	host = document.createElement("div");
	document.body.append(host);
	const mounted = root = createRoot(host);
	await act(async () => mounted.render(<><Settings onClose={closeSettings} /><PlanSheet /></>));
	const tab = [...host.querySelectorAll("nav button")].find((b) => b.textContent === "요금제") as HTMLButtonElement;
	await act(async () => tab.click());
	return host.querySelector("meter");
}

describe("설정 › 요금제", () => {
	it.each([[0, 0], [1, 1], [3, 3], [5, 3]])("덱 %i개의 실제 수를 보이고 막대는 %i에서 멈춘다", async (count, fill) => {
		const meter = await openPlan(count);
		expect(meter?.getAttribute("value")).toBe(String(fill));
		expect(meter?.getAttribute("max")).toBe("3");
		expect(meter?.getAttribute("aria-valuetext")).toBe(`덱 ${count} / 3개`);
		expect(host.textContent).toContain(`덱 ${count} / 3개`);
		expect(host.textContent).not.toContain("Deck 0");
	});

	it("덱 수 읽기에 실패하면 빈 막대 대신 오류를 보인다", async () => {
		expect(await openPlan(null)).toBeNull();
		expect(host.textContent).toContain("덱 수를 불러오지 못했습니다");
	});

	it("Pro 는 덱 한도 대신 남은 날짜를 보인다", async () => {
		const now = Date.UTC(2026, 11, 10);
		vi.spyOn(Date, "now").mockReturnValue(now);
		const meter = await openPlan(5, now + 40 * DAY_MS);
		expect(meter?.getAttribute("value")).toBe("40");
		expect(meter?.getAttribute("aria-valuetext")).toBe("40일 남음");
		expect(host.textContent).toContain("덱 5개 · 개수 제한 없음");
	});

	it("덱 집계 기준은 도움말에만 보인다", async () => {
		await openPlan(1);
		const help = host.querySelector<HTMLButtonElement>(".pl-help button")!;
		const tip = document.getElementById(help.getAttribute("aria-describedby")!)!;
		expect(tip.hidden).toBe(true);
		act(() => help.focus());
		expect(tip.hidden).toBe(false);
		expect(tip.textContent).toContain("휴지통의 덱은 세지 않습니다");
		act(() => help.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
		expect(tip.hidden).toBe(true);
	});

	it.each(["배경", "닫기", "Escape"])("%s: 요금제 안내만 닫고 설정 탭에 머문다", async (dismiss) => {
		await openPlan(1);
		const subscribe = [...host.querySelectorAll(".pane button")].find((b) => b.textContent === "구독하기") as HTMLButtonElement;
		act(() => subscribe.click());
		expect(usePlanSheet.getState().open).toBe(true);
		expect(useSettings.getState().s.plan.pro).toBe(false);
		const dialog = host.querySelector(".plan-sheet")!;
		const x = dialog.querySelector<HTMLButtonElement>(".plan-x")!;
		if (dismiss === "Escape") {
			act(() => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
		} else {
			const target = dismiss === "배경" ? dialog.parentElement! : x;
			act(() => target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })));
			if (dismiss === "닫기") act(() => x.click());
		}
		expect(host.querySelector(".plan-sheet")).toBeNull();
		expect(closeSettings).not.toHaveBeenCalled();
		expect(host.querySelector(".pane h3")?.textContent).toBe("요금제");
		expect(document.activeElement).toBe(subscribe);
	});
});
