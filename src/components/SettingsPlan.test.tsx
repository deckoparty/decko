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
type NativeClose = { payload?: { cancel: "checking" | "discarded" | "pending" | "failed" } };
let closed: ((event?: NativeClose) => void) | undefined;
vi.mock("@tauri-apps/api/webviewWindow", () => ({
	getCurrentWebviewWindow: () => ({
		listen: async (name: string, listener: (event?: NativeClose) => void) => {
			if (name === "decko-checkout-closed") closed = listener;
			return () => { closed = undefined; };
		},
	}),
}));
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
	vi.spyOn(api, "partyStatus").mockResolvedValue({ account: "a12345", persistent: true });
	vi.spyOn(api, "cloudStatus").mockResolvedValue({ configured: true, link: null });
	vi.spyOn(api, "cloudLibrary").mockResolvedValue({ ...active, decks: [] });
	vi.spyOn(api, "cloudPlan").mockResolvedValue(free);
	vi.spyOn(api, "cloudBilling").mockResolvedValue(undefined);
	vi.spyOn(api, "cloudDiscardDraft").mockResolvedValue({ discarded: true });
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(() => {
	act(() => root.unmount());
	host.remove();
	useSettings.setState({ s: initial });
	useDeck.setState({ openProject: originalOpen });
	vi.useRealTimers();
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
		await click("Decko 계정");
		expect(button("Decko 계정").getAttribute("aria-current")).toBe("page");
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
		expect(button("Decko account")).toBeDefined();
		expect(host.textContent).toContain("Coming soon");
		expect(host.textContent).toContain("10 GB₩2,900 / month");
		expect(host.querySelector(".cloud-plan button, .cloud-plan a")).toBeNull();
		expect(api.cloudPlan).not.toHaveBeenCalled();
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("leaves remote collaboration windows on their existing non-billing tabs", async () => {
		flags.remote = true;
		await render();
		expect(button("Decko 계정")).toBeUndefined();
		expect(button("요금제")).toBeUndefined();
		expect(button("클라우드")).toBeUndefined();
		expect(host.querySelector(".pane h3")?.textContent).toBe("일반");
		expect(api.cloudPlan).not.toHaveBeenCalled();
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
});

describe("Decko Cloud monthly subscriptions", () => {
	it("keeps the code field hidden until requested and clears it on dismissal", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...free, voucher: { redeemAvailable: true } });
		const redeem = vi.spyOn(api, "cloudRedeemVoucher").mockResolvedValue(undefined);
		await render();
		const input = () => host.querySelector<HTMLInputElement>(".account-code input")!;
		expect(input()).toBeNull();
		expect(button("코드 등록").getAttribute("aria-expanded")).toBe("false");
		await click("코드 등록");
		expect(document.activeElement).toBe(input());
		input().value = "partial";
		await click("등록");
		expect(input().getAttribute("aria-invalid")).toBe("true");
		expect(redeem).not.toHaveBeenCalled();
		await act(async () => { input().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
		expect(input()).toBeNull();
		expect(document.activeElement).toBe(button("코드 등록"));
		await click("코드 등록");
		expect(input().value).toBe("");
		expect(input().getAttribute("aria-invalid")).toBe("false");
		const code = "DP-G-" + "A".repeat(48);
		input().value = code.toLowerCase();
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...free, canWrite: true, quotaBytes: 10e9,
			voucher: { redeemAvailable: false, grant: { tier: "10gb", until } } });
		await click("등록");
		expect(redeem).toHaveBeenCalledExactlyOnceWith(free.scope, code);
		expect(api.cloudBilling).not.toHaveBeenCalled();
		expect(button("코드 등록")).toBeUndefined();
		expect(host.textContent).toContain("이용권 · 10 GB");
	});
	it("shows the three monthly choices, ignoring any former local Pro flag", async () => {
		await render();
		for (const text of ["이 기기의 덱", "무료", "10 GB월 2,900원", "50 GB월 5,900원", "100 GB월 9,900원", "a12345"])
			expect(host.textContent).toContain(text);
		expect(host.textContent).not.toMatch(/연간|동기화 설정|구독 관리|3개/);
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it.each([
		["ko", "동기화 한도: 파일당 16 MiB · 덱당 1 GB", "계정 전체 저장량에 이전 버전도 포함됩니다.", "원본 PPTX, Git 기록, 대화는 동기화하지 않습니다."],
		["en", "Sync limits: 16 MiB per file · 1 GB per deck", "Previous versions count toward your account storage.", "Original PPTX files, Git history, and chats do not sync."],
	] as const)("shows the sync limits without a collapsed control (%s)", async (lang, limits, storage, scope) => {
		useSettings.setState({ s: { ...useSettings.getState().s, lang } });
		await render();
		const section = host.querySelector(".account-sync")!;
		expect(section.querySelector("details, summary, [aria-expanded]")).toBeNull();
		expect(section.querySelector(".sync-facts")?.textContent).toContain(limits);
		expect(section.querySelector(".sync-facts")?.textContent).toContain(storage);
		expect(section.querySelector(".sync-facts")?.textContent).toContain(scope);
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
		expect(host.textContent).not.toContain("신규 구독 마감");
		expect(host.textContent).toContain("100 GB월 9,900원");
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
		expect(host.textContent).toContain("50 GB 결제 대기");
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
		expect(host.textContent).toContain("이용 기한");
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
		await click("다시 확인");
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

const until = "2099-01-31T12:30:00.000Z";
const draft: CloudPlan = { ...free, billing: { ...free.billing, availableTiers: ["10gb"], pendingTier: "10gb" } };
const ten: CloudPlan = { ...active, quotaBytes: 10e9, billing: { ...active.billing, tier: "10gb" } };
describe("one Decko account tab", () => {
	it("keeps login out of General and focuses the old cloud destination without duplicating storage", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(active);
		await act(async () => root.render(<Settings onClose={() => {}} />));
		expect(host.textContent).not.toMatch(/decko\.party|로그아웃/);
		expect(api.partyStatus).not.toHaveBeenCalled();
		await act(async () => root.render(<Settings key="link" tab="cloud" onClose={() => {}} />));
		expect(button("Decko 계정").getAttribute("aria-current")).toBe("page");
		expect(host.querySelectorAll("nav button.on")).toHaveLength(1);
		expect(button("클라우드")).toBeUndefined();
		expect(button("요금제")).toBeUndefined();
		expect(document.activeElement?.textContent).toBe("클라우드 동기화");
		expect(host.querySelectorAll("meter")).toHaveLength(1);
		expect(api.cloudLibrary).toHaveBeenCalledTimes(1);
	});
	it("shows plans before login, then checks the account; logout removes the private list", async () => {
		vi.mocked(api.partyStatus).mockResolvedValue({ account: null, persistent: false });
		vi.spyOn(api, "partySignIn").mockResolvedValue({ account: "a12345", persistent: true });
		vi.spyOn(api, "partySignOut").mockResolvedValue();
		vi.spyOn(api, "pptUsagePing").mockResolvedValue();
		vi.mocked(api.cloudPlan).mockResolvedValue(active);
		vi.mocked(api.cloudLibrary).mockResolvedValue({ ...active, decks: [{ title: "demo deck", revision: 1, deckId: "x", updatedAt: until }] });
		await render();
		expect(document.activeElement?.textContent).toBe("요금제");
		expect(host.textContent).toContain("50 GB월 5,900원");
		expect(api.cloudPlan).not.toHaveBeenCalled();
		expect(api.cloudLibrary).not.toHaveBeenCalled();
		await click("로그인");
		expect(host.textContent).toContain("demo deck");
		await click("로그아웃");
		expect(host.textContent).not.toMatch(/a12345|demo deck|구독 관리|구독하기/);
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("does not display cloud decks for a different subject", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(active);
		vi.mocked(api.cloudLibrary).mockResolvedValue({ ...active, scope: "other", decks: [{ title: "foreign", revision: 1, deckId: "z", updatedAt: until }] });
		await render();
		expect(host.textContent).not.toContain("foreign");
		expect(host.textContent).toContain("다른 계정");
	});
});

describe("resume a draft, never grant on close", () => {
	it("reopens the original order after closing and allows only explicit browser fallback", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(draft);
		await render();
		expect(host.textContent).not.toContain("신규 구독 마감");
		expect(button("결제 다시 열기")).toBeDefined();
		await click("결제 다시 열기");
		expect(api.cloudBilling).toHaveBeenCalledExactlyOnceWith(free.scope, "10gb");
		const previous = vi.mocked(api.cloudPlan).mock.calls.length;
		await act(async () => closed?.());
		expect(api.cloudPlan).toHaveBeenCalledTimes(previous + 1);
		expect(host.querySelector("meter")).toBeNull();
		await click("브라우저에서 열기");
		expect(api.cloudBilling).toHaveBeenLastCalledWith(free.scope, "10gb", true);
		vi.mocked(api.cloudPlan).mockResolvedValue(ten);
		await act(async () => closed?.());
		expect(host.textContent).toContain("5 GB / 10 GB");
		expect(button("결제 다시 열기")).toBeUndefined();
		expect(api.cloudBilling).toHaveBeenCalledTimes(2);
	});
	it("shows one recheck control next to the verified draft without a second pending footer", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(draft);
		await render();
		expect(host.querySelector(".account-pending [role=status]")?.textContent).toBe("10 GB 결제 대기");
		expect(host.querySelector(".cloud-plan .cloud-message")).toBeNull();
		expect([...host.querySelectorAll("button")].filter(b => b.textContent === "다시 확인")).toHaveLength(1);
		await click("다시 확인");
		expect(api.cloudBilling).not.toHaveBeenCalled();
		expect(button("결제 다시 열기")).toBeDefined();
	});
	it("keeps the native retry and explicit browser option after a popup error", async () => {
		vi.mocked(api.cloudBilling).mockRejectedValueOnce("checkout_window");
		await render();
		await click("10 GB 구독하기");
		expect(host.textContent).toContain("결제창을 열 수 없어요");
		expect(button("결제 다시 열기")).toBeDefined();
		expect(api.cloudBilling).toHaveBeenCalledTimes(1);
		await click("브라우저에서 열기");
		expect(api.cloudBilling).toHaveBeenLastCalledWith(free.scope, "10gb", true);
	});
	it("discovers the verified draft after a native window failure without offering a new charge", async () => {
		vi.mocked(api.cloudBilling).mockRejectedValueOnce("checkout_window");
		await render();
		vi.mocked(api.cloudPlan).mockResolvedValue(draft);
		await click("10 GB 구독하기");
		expect(button("결제 다시 열기")).toBeDefined();
		expect(button("미결제 주문 취소")).toBeUndefined();
		expect(host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button")[1].disabled).toBe(true);
		expect(api.cloudBilling).toHaveBeenCalledTimes(1);
	});
	it("resumes with the current production API, which reports just the allowed tier", async () => {
		await render();
		const legacy = { ...draft, billing: { ...draft.billing, pendingTier: undefined } };
		vi.mocked(api.cloudPlan).mockResolvedValue(legacy);
		await click("10 GB 구독하기");
		expect(host.textContent).toContain("10 GB 결제 대기");
		await act(async () => closed?.());
		await click("결제 다시 열기");
		expect(api.cloudBilling).toHaveBeenCalledTimes(2);
		expect(api.cloudBilling).toHaveBeenLastCalledWith(free.scope, "10gb");
		expect(host.textContent).not.toMatch(/신규 구독 마감|차액 확인|미결제 주문 취소/);
	});
	it("does not recommend another payment on popup failure if a different device paid", async () => {
		vi.mocked(api.cloudBilling).mockRejectedValueOnce("checkout_window");
		await render();
		vi.mocked(api.cloudPlan).mockResolvedValue(ten);
		await click("10 GB 구독하기");
		expect(host.textContent).toContain("5 GB / 10 GB");
		expect(host.textContent).not.toMatch(/결제 다시 열기|결제창을 열 수 없어요|구독하기/);
		expect(api.cloudBilling).toHaveBeenCalledTimes(1);
	});
});

describe("account recovery when requests race", () => {
	it("checks again when X arrives during an older session request", async () => {
		let resolve!: (result: CloudPlan) => void;
		vi.mocked(api.cloudPlan).mockReturnValueOnce(new Promise<CloudPlan>((done) => { resolve = done; })).mockResolvedValue(ten);
		await render();
		await act(async () => closed?.());
		await act(async () => resolve(draft));
		expect(api.cloudPlan).toHaveBeenCalledTimes(2);
		expect(host.textContent).toContain("5 GB / 10 GB");
		expect(host.textContent).not.toContain("결제 다시 열기");
	});
	it("allows disconnecting a linked deck offline without revealing the previous account's cloud list", async () => {
		const original = useDeck.getState().dir;
		try {
			useDeck.setState({ dir: "/tmp/fixture" });
			vi.mocked(api.partyStatus).mockRejectedValue("offline");
			vi.mocked(api.cloudStatus).mockResolvedValue({ configured: true, link: { scope: "prev", revision: 2, deckId: "demo" } });
			const disconnect = vi.spyOn(api, "cloudDisconnect").mockResolvedValue();
			await render();
			await click("연결 끊기");
			expect(disconnect).toHaveBeenCalledExactlyOnceWith("/tmp/fixture");
			expect(api.cloudLibrary).not.toHaveBeenCalled();
			expect(api.cloudPlan).not.toHaveBeenCalled();
		} finally { useDeck.setState({ dir: original }); }
	});
	it("recovers a temporarily unavailable order without guessing which tier is full", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...free, billing: { ...free.billing, checkoutEnabled: false, availableTiers: [] } });
		await render();
		expect(host.textContent).not.toContain("신규 구독 마감");
		vi.mocked(api.cloudPlan).mockResolvedValue(draft);
		await click("다시 확인");
		expect(button("결제 다시 열기")).toBeDefined();
	});
});

const plans = ["10gb", "50gb", "100gb"] as const;
const draftFor = (tier: (typeof plans)[number]): CloudPlan => ({
	...free, billing: { ...free.billing, pendingTier: tier, pendingUntil: until, availableTiers: [tier] },
});
const allPlans: CloudPlan = {
	...free, billing: { ...free.billing, availableTiers: [...plans] },
};
const disabledPlans = () => [...host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button")].map(el => el.disabled);
const signalClose = (cancel: NonNullable<NativeClose["payload"]>["cancel"]) =>
	act(async () => closed?.({ payload: { cancel } }));

describe("cancel unpaid checkout on actual native window close", () => {
	it.each(plans)("restores all choices on confirmed native X for %s, without silently buying another", async tier => {
		vi.mocked(api.cloudPlan).mockResolvedValue(allPlans);
		await render();
		await act(async () => host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button")[plans.indexOf(tier)].click());
		vi.mocked(api.cloudPlan).mockResolvedValue(draftFor(tier));
		await click(tier.replace("gb", " GB") + " 구독하기");
		expect(api.cloudBilling).toHaveBeenCalledExactlyOnceWith(free.scope, tier);
		expect(button("미결제 주문 취소")).toBeUndefined();

		await signalClose("checking");
		expect(host.textContent).toContain("미결제 주문 취소를 확인");
		expect(disabledPlans()).toEqual([true, true, true]);
		expect(button("결제 다시 열기")).toBeUndefined();
		vi.mocked(api.cloudPlan).mockResolvedValue(allPlans);
		await signalClose("discarded");
		expect(host.textContent).toContain("미결제 주문을 취소했어요.");
		expect(disabledPlans()).toEqual([false, false, false]);
		expect(api.cloudDiscardDraft).not.toHaveBeenCalled();

		await act(async () => host.querySelectorAll<HTMLButtonElement>(".cloud-tiers button")[(plans.indexOf(tier) + 1) % 3].click());
		expect(api.cloudBilling).toHaveBeenCalledTimes(1);
		expect(host.textContent).not.toContain("결제 다시 열기");
		expect(host.textContent).toContain("구독하기");
	});
	it("does not redraw a draft from a session read started before X was confirmed", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(draftFor("100gb"));
		await render();
		let resolve!: (plan: CloudPlan) => void;
		vi.mocked(api.cloudPlan).mockImplementationOnce(() => new Promise(done => { resolve = done; })).mockResolvedValue(allPlans);
		await click("다시 확인");
		await signalClose("checking");
		await signalClose("discarded");
		await act(async () => resolve(draftFor("100gb")));
		expect(host.textContent).toContain("미결제 주문을 취소했어요.");
		expect(disabledPlans()).toEqual([false, false, false]);
		expect(button("결제 다시 열기")).toBeUndefined();
	});
	it("retains the server gate on a lost or processing response, including after reopening Settings", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(draftFor("100gb"));
		await render();
		await signalClose("checking");
		const stillChecking = { ...free, billing: { ...free.billing, checkoutEnabled: false, availableTiers: [], checkoutChecking: true } };
		vi.mocked(api.cloudPlan).mockResolvedValue(stillChecking);
		await signalClose("pending");
		expect(host.textContent).toContain("결제 상태를 확인하고 있어요");
		expect(disabledPlans()).toEqual([true, true, true]);
		expect(button("결제 다시 열기")).toBeUndefined();
		await act(async () => root.render(<Settings key="reloaded" tab="plan" onClose={() => {}} />));
		expect(host.textContent).toContain("결제 상태를 확인하고 있어요");
		vi.mocked(api.cloudPlan).mockResolvedValue(ten);
		await click("다시 확인");
		expect(host.textContent).toContain("5 GB / 10 GB");
		expect(host.textContent).not.toMatch(/결제를 취소했어요|결제 다시 열기|구독하기/);
	});
	it("keeps an uncertain offline failure closed, then shows a fresh selection only after verifying", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(draftFor("100gb"));
		await render();
		await signalClose("checking");
		vi.mocked(api.cloudPlan).mockRejectedValue("offline");
		await signalClose("failed");
		expect(disabledPlans()).toEqual([true, true, true]);
		expect(host.textContent).not.toContain("결제를 취소했어요");
		vi.mocked(api.cloudPlan).mockResolvedValue(allPlans);
		await click("다시 확인");
		expect(disabledPlans()).toEqual([false, false, false]);
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("lets an older unpaid order be cleared with its original deadline without reopening checkout", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(draftFor("100gb"));
		await render();
		expect(button("미결제 주문 취소")).toBeDefined();
		vi.mocked(api.cloudPlan).mockResolvedValue(allPlans);
		await click("미결제 주문 취소");
		expect(api.cloudDiscardDraft).toHaveBeenCalledExactlyOnceWith(free.scope, "100gb", until);
		expect(disabledPlans()).toEqual([false, false, false]);
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("does not infer intentional cancellation from a programmatic close or browser fallback", async () => {
		vi.mocked(api.cloudPlan).mockResolvedValue(draftFor("100gb"));
		await render();
		await click("브라우저에서 열기");
		await act(async () => closed?.({}));
		expect(api.cloudBilling).toHaveBeenCalledExactlyOnceWith(free.scope, "100gb", true);
		expect(api.cloudDiscardDraft).not.toHaveBeenCalled();
		expect(disabledPlans()).toEqual([true, true, false]);
		expect(host.textContent).not.toContain("결제를 취소했어요");
	});
});

const upgradeTen: CloudPlan = { ...ten, billing: { ...ten.billing, paidUntil: until, upgradeTiers: ["50gb", "100gb"], upgradePending: false } };
const quote = {
	quoteId: "a".repeat(64), fromTier: "10gb" as const, tier: "50gb" as const,
	nowKrw: 0 as const, mode: "next-renewal" as const, nextKrw: 5900, nextBilledAt: until, expiresAt: "2099-01-01T12:30:00.000Z",
};
describe("same-subscription upgrade", () => {
	beforeEach(() => {
		vi.mocked(api.cloudPlan).mockResolvedValue(upgradeTen);
		vi.spyOn(api, "cloudUpgradePreview").mockResolvedValue(quote);
		vi.spyOn(api, "cloudUpgrade").mockResolvedValue();
	});
	it("moves keyboard focus to the estimate rather than the charge button and restores it on cancel", async () => {
		await render();
		await click("50 GB 변경 확인");
		expect(document.activeElement).toBe(host.querySelector(".account-quote"));
		await click("취소");
		expect(document.activeElement).toBe(button("50 GB 변경 확인"));
		expect(api.cloudUpgrade).not.toHaveBeenCalled();
	});
	it("retires an estimate if the latest read locks upgrades even with stale tier hints", async () => {
		await render();
		await click("50 GB 변경 확인");
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...upgradeTen, billing: { ...upgradeTen.billing, upgradeBlocked: "billing_past_due" } });
		await act(async () => closed?.());
		expect(host.textContent).toContain("미납");
		expect(host.querySelector(".account-quote")).toBeNull();
		vi.mocked(api.cloudPlan).mockResolvedValue(upgradeTen);
		await click("다시 확인");
		expect(button("50 GB 변경 확인")).toBeDefined();
		expect(host.querySelector(".account-quote")).toBeNull();
		expect(api.cloudUpgrade).not.toHaveBeenCalled();
	});
	it("reviews the prorated amount first, consumes it once and waits for a verified entitlement", async () => {
		await render();
		await click("50 GB 변경 확인");
		expect(api.cloudUpgradePreview).toHaveBeenCalledExactlyOnceWith(ten.scope, "50gb");
		expect(api.cloudUpgrade).not.toHaveBeenCalled();
		const panel = host.querySelector(".account-quote")!;
		for (const text of ["10 GB → 50 GB", "오늘 결제 없음", "다음 갱신", "월 5,900원", "매월 자동 갱신"]) expect(panel.textContent).toContain(text);
		await click("취소");
		expect(api.cloudUpgrade).not.toHaveBeenCalled();
		await click("50 GB 변경 확인");
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...upgradeTen, billing: { ...upgradeTen.billing, upgradePending: true, upgradeTiers: [] } });
		const pay = button("갱신일부터 변경");
		await act(async () => { pay.click(); pay.click(); });
		expect(api.cloudUpgrade).toHaveBeenCalledExactlyOnceWith(ten.scope, "50gb", quote.quoteId);
		expect(host.textContent).toContain("5 GB / 10 GB");
		expect(host.textContent).toContain("지금 결제되는 금액은 없어요");
		expect(host.textContent).not.toMatch(/변경 확인|구독하기/);
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...upgradeTen, billing: { ...upgradeTen.billing,
			upgradePending: false, upgradeTiers: [], upgradeScheduled: { tier: "50gb", startsAt: until } } });
		await click("다시 확인");
		expect(host.textContent).toContain("50 GB 변경 예약");
		expect(host.textContent).toContain("5 GB / 10 GB");
		vi.mocked(api.cloudPlan).mockResolvedValue(active);
		await act(async () => closed?.());
		expect(host.textContent).toContain("5 GB / 50 GB");
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it("invalidates the preview after changing the target", async () => {
		await render();
		await click("50 GB 변경 확인");
		await choice();
		expect(host.querySelector(".account-quote")).toBeNull();
		await click("100 GB 변경 확인");
		expect(api.cloudUpgradePreview).toHaveBeenLastCalledWith(ten.scope, "100gb");
		expect(host.querySelector(".account-quote")).toBeNull(); // stale 50 GB response
		expect(api.cloudUpgrade).not.toHaveBeenCalled();
	});
	it("does not use an expired quote", async () => {
		vi.useFakeTimers();
		vi.mocked(api.cloudUpgradePreview).mockResolvedValue({ ...quote, expiresAt: new Date(Date.now() + 1000).toISOString() });
		await render();
		await click("50 GB 변경 확인");
		await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
		expect(host.textContent).toContain("확인 시간이 지났어요");
		expect(host.querySelector(".account-quote")).toBeNull();
		expect(api.cloudUpgrade).not.toHaveBeenCalled();
	});
	it.each([
		["billing_past_due", "미납"],
		["billing_renewal_lock", "30분"],
		["billing_changed", "상태나 금액이 바뀌"],
		["offline", "서버에 연결할 수 없"],
	])("keeps the current plan for %s and never blindly resubmits a charge", async (reason, copy) => {
		vi.mocked(api.cloudUpgrade).mockRejectedValue(reason);
		await render();
		await click("50 GB 변경 확인");
		await click("갱신일부터 변경");
		expect(host.textContent).toContain(copy);
		expect(host.textContent).toContain("5 GB / 10 GB");
		expect(host.querySelector(".account-quote")).toBeNull();
		if (reason === "offline" || reason === "billing_changed") expect(button("50 GB 변경 확인")).toBeUndefined();
		await click("다시 확인");
		expect(api.cloudUpgrade).toHaveBeenCalledTimes(1);
		expect(api.cloudBilling).not.toHaveBeenCalled();
	});
	it.each(["billing_renewal_lock", "billing_past_due"] as const)("shows confirmed reason %s even before a new preview", async (upgradeBlocked) => {
		vi.mocked(api.cloudPlan).mockResolvedValue({ ...upgradeTen, billing: { ...upgradeTen.billing, upgradeBlocked, upgradeTiers: [] } });
		await render();
		expect(host.textContent).toContain(upgradeBlocked === "billing_past_due" ? "미납" : "30분");
		expect(button("구독 관리").disabled).toBe(false);
		expect(host.textContent).not.toContain("변경 확인");
	});
});


it("reviews the 50 to 100 GB upgrade without enabling a second subscription", async () => {
	vi.mocked(api.cloudPlan).mockResolvedValue({ ...active, billing: { ...active.billing, paidUntil: until, upgradeTiers: ["100gb"], upgradePending: false } });
	const estimate = { ...quote, fromTier: "50gb" as const, tier: "100gb" as const, nextKrw: 9900 };
	const beforeCharge = vi.spyOn(api, "cloudUpgrade").mockResolvedValue();
	vi.spyOn(api, "cloudUpgradePreview").mockResolvedValue(estimate);
	await render();
	await click("100 GB 변경 확인");
	expect(host.querySelector(".account-quote")?.textContent).toContain("50 GB → 100 GB");
	expect(host.querySelector(".account-quote")?.textContent).toContain("월 9,900원");
	expect(host.textContent).not.toContain("GB 구독하기");
	expect(beforeCharge).not.toHaveBeenCalled();
	expect(api.cloudBilling).not.toHaveBeenCalled();
});
