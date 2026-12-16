// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, type CloudPlan } from "../lib/api";
import { openAny, startNew } from "../lib/flows";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";
import Settings from "./Settings";

vi.mock("../lib/samples", async (orig) => ({ ...await orig<typeof import("../lib/samples")>(), SAMPLES: [] }));
const flags = vi.hoisted(() => ({ cloudReady: true, remote: false }));
vi.mock("../lib/cloudFeature", () => ({ cloudFeatureEnabled: () => flags.cloudReady }));
vi.mock("../lib/transport", async (orig) => ({
	...await orig<typeof import("../lib/transport")>(),
	get remote() { return flags.remote; },
}));

const initial = useSettings.getState().s;
const originalOpen = useDeck.getState().openProject;
const free: CloudPlan = {
	scope: "user-a", accountHint: "a12345", canWrite: false, quotaBytes: 0, usedBytes: 0,
	billing: { tier: null, checkoutEnabled: true, manageEnabled: false },
};
const active: CloudPlan = {
	...free, canWrite: true, quotaBytes: 50e9, usedBytes: 5e9,
	billing: { tier: "50gb", checkoutEnabled: false, manageEnabled: true },
};
let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	flags.cloudReady = true;
	flags.remote = false;
	useSettings.setState({ s: { ...initial, lang: "ko", library: "/library", plan: { pro: true, until: Date.now() + 86400000 } } });
	vi.spyOn(api, "cloudPlan").mockResolvedValue(free);
	vi.spyOn(api, "cloudBilling").mockResolvedValue(undefined);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(() => {
	act(() => root.unmount());
	host.remove();
	useSettings.setState({ s: initial });
	useDeck.setState({ openProject: originalOpen });
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const render = () => act(async () => root.render(<Settings onClose={() => {}} tab="plan" />));
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name)!;
const click = (name: string) => act(async () => button(name).click());
const choice = () => act(async () => host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button")[1].click());

describe("offline Plans menu", () => {
	it("opens from local Settings and shows only informational monthly prices", async () => {
		flags.cloudReady = false;
		await act(async () => root.render(<Settings onClose={() => {}} />));
		expect(button("클라우드")).toBeUndefined();
		await click("요금제");
		expect(button("요금제").getAttribute("aria-current")).toBe("page");
		expect(host.textContent).toContain("판매 준비 중");
		expect(host.textContent).toContain("로그인 없이 원하는 만큼");
		expect([...host.querySelectorAll("ul.cloud-tier-preview li")].map(li => li.textContent)).toEqual([
			"10 GB월 2,900원", "50 GB월 5,900원", "100 GB월 9,900원",
		]);
		expect(host.querySelector(".cloud-plan button, .cloud-plan a")).toBeNull();
		expect(api.cloudPlan).not.toHaveBeenCalled();
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("labels a direct preview in English without contacting cloud or checkout", async () => {
		flags.cloudReady = false;
		useSettings.setState({ s: { ...initial, lang: "en" } });
		await render();
		expect(button("Plans")).toBeDefined();
		expect(host.textContent).toContain("Coming soon");
		expect(host.textContent).toContain("10 GB₩2,900 / month");
		expect(host.querySelector(".cloud-plan button, .cloud-plan a")).toBeNull();
		expect(api.cloudPlan).not.toHaveBeenCalled();
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("leaves remote collaboration windows on their existing non-billing tabs", async () => {
		flags.remote = true;
		await render();
		expect(button("요금제")).toBeUndefined();
		expect(button("클라우드")).toBeUndefined();
		expect(host.querySelector(".pane h3")?.textContent).toBe("일반");
		expect(api.cloudPlan).not.toHaveBeenCalled();
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
});

describe("Decko Cloud monthly subscriptions", () => {
	it("shows the three monthly choices, ignoring any former local Pro flag", async () => {
		await render();
		for (const text of ["이 기기의 덱", "무료", "10 GB월 2,900원", "50 GB월 5,900원", "100 GB월 9,900원", "a12345"])
			expect(host.textContent).toContain(text);
		expect(host.textContent).not.toMatch(/연간|동기화 설정|구독 관리|3개/);
		expect(host.textContent).toContain("계정 전체 저장량");
		expect(host.textContent).toContain("파일 하나는 16 MiB");
		expect(host.textContent).toContain("원본 PPTX, Git 기록, 대화는 동기화하지 않습니다.");
		expect(host.querySelector(".cloud-caption")?.nextElementSibling?.textContent).toContain("이전 클라우드 버전");
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it.each([
		["paused", undefined],
		["full", []],
	] as const)("does not offer a purchase when the service is %s", async (_, availableTiers) => {
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...free, billing: {
			...free.billing, checkoutEnabled: false, availableTiers: availableTiers && [...availableTiers],
		} });
		await render();
		expect(host.querySelector(".cloud-buy")).toBeNull();
		expect([...host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button")].every(el => el.disabled)).toBe(true);
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("lists the monthly choices before sign-in, without enabling purchase", async () => {
		vi.mocked(api.cloudPlan).mockRejectedValue("unauthorized");
		await render();
		for (const text of ["10 GB월 2,900원", "50 GB월 5,900원", "100 GB월 9,900원", "계정 전체 저장량", "로그인하세요"])
			expect(host.textContent).toContain(text);
		expect([...host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button")].every((b) => b.disabled)).toBe(true);
		expect(host.textContent).not.toContain("구독하기");
	});
	it("only offers tiers with verified remaining capacity", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...free, billing: { ...free.billing, availableTiers: ["50gb"] } });
		await render();
		const tiers = host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button");
		expect([...tiers].map((b) => b.disabled)).toEqual([true, false, true]);
		expect(host.textContent).toContain("신규 구독 마감");
		await click("50 GB 구독하기");
		expect(api.cloudBilling).toHaveBeenCalledExactlyOnceWith(free.scope, "50gb");
	});
	it("binds checkout to the account and selected tier, never promotes on browser launch alone", async () => {
		const legacy = useSettings.getState().s.plan;
		await render();
		await choice();
		const buy = button("50 GB 구독하기");
		await act(async () => { buy.click(); buy.click(); });
		expect(api.cloudBilling).toHaveBeenCalledExactlyOnceWith(free.scope, "50gb");
		await click("다시 확인");
		expect(host.textContent).toContain("구독 확인 대기 중");
		expect(host.querySelector("meter")).toBeNull();
		vi.mocked(api.cloudPlan).mockResolvedValue(active);
		await act(async () => { window.dispatchEvent(new Event("focus")); });
		expect(host.textContent).toContain("5 GB / 50 GB");
		expect(host.textContent).toContain("구독 관리");
		expect(host.textContent).not.toContain("구독하기");
		expect(useSettings.getState().s.plan).toBe(legacy);
	});
	it("rejects a paid session returned for another account on browser return", async () => {
		await render();
		await click("10 GB 구독하기");
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...active, scope: "user-b" });
		await click("다시 확인");
		expect(host.textContent).toContain("계정이 바뀌어");
		expect(host.textContent).not.toMatch(/구독하기|구독 관리|동기화 설정/);
	});
	it("labels the verified paid-through date without suggesting a renewal or deletion", async () => {
		const paidUntil = "2099-01-01T12:30:00.000Z";
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...active, billing: { ...active.billing, paidUntil } });
		await render();
		expect(host.querySelector("time")?.dateTime).toBe(paidUntil);
		expect(host.textContent).toContain("결제 확인된 이용 기한");
		expect(host.textContent).not.toMatch(/다음 결제일|삭제 예정/);
	});
	it("retains read access guidance and opens only an authorized subscription portal", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...active, canWrite: false, usedBytes: 51e9 });
		await render();
		expect(host.textContent).toContain("51 GB / 50 GB");
		expect(host.textContent).toContain("사본은 내려받을 수");
		expect(host.querySelector("meter")?.value).toBe(1);
		await click("구독 관리");
		expect(api.cloudBilling).toHaveBeenCalledExactlyOnceWith(free.scope, null);
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...active, billing: { ...active.billing, manageEnabled: false } });
		await click("다시 확인");
		expect(button("구독 관리")).toBeUndefined();
	});
	it.each(["unauthorized", "offline", "unavailable"])("fails closed on %s, local decks stay free", async (reason) => {
		vi.mocked(api.cloudPlan).mockRejectedValue(reason);
		await render();
		expect(host.textContent).toContain("무료");
		expect(host.textContent).not.toMatch(/구독하기|구독 관리|동기화 설정/);
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("prevents duplicate subscription during a server-side pending transaction", async () => {
		vi.mocked(api.cloudBilling).mockRejectedValue("billing_pending");
		await render();
		await click("10 GB 구독하기");
		expect(host.textContent).toContain("처리 중인 구독");
		expect(host.textContent).not.toContain("구독하기");
		await click("결제창을 닫았어요");
		expect(button("10 GB 구독하기")).toBeDefined();
	});
	it("creates fourth and fifth decks and imports both local package kinds offline without an entitlement", async () => {
		useSettings.setState({ s: { ...useSettings.getState().s, plan: { pro: false, until: 0 } } });
		const opened = vi.fn().mockResolvedValue(undefined);
		useDeck.setState({ openProject: opened });
		vi.mocked(api.cloudPlan).mockRejectedValue("offline");
		const library = vi.spyOn(api, "library").mockResolvedValue(Array.from({ length: 4 }, () => ({} as Awaited<ReturnType<typeof api.library>>[number])));
		vi.spyOn(api, "exists").mockImplementation(async (_, path) => path === "assets/fonts/PretendardVariable.woff2");
		vi.spyOn(api, "vcsInit").mockResolvedValue(undefined);
		const writes = vi.spyOn(api, "writeText").mockResolvedValue(undefined);
		vi.spyOn(api, "syncOpen").mockImplementation(async (_, dir) => dir);
		vi.spyOn(api, "unpack").mockImplementation(async (_, dir) => dir);
		await startNew("", "basic", "Fourth");
		await startNew("", "basic", "Fifth");
		await openAny("/input/Sixth.deckob");
		await openAny("/input/Seventh.decko");
		expect(opened.mock.calls.map(([path]) => path)).toEqual(["/library/Fourth", "/library/Fifth", "/library/Sixth", "/library/Seventh"]);
		expect(writes.mock.calls.filter(([, name]) => name === "deck.json")).toHaveLength(2);
		expect(library).not.toHaveBeenCalled();
		expect(api.cloudPlan).not.toHaveBeenCalled();
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
});
