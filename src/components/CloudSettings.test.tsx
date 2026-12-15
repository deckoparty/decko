// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { GB, useCloud } from "../lib/cloud";
import { useSettings } from "../lib/settings";
import Settings from "./Settings";

vi.mock("../lib/transport", () => ({ remote: false, call: vi.fn(), appWindow: false, remoteDeck: { dir: "", id: "", key: "" } }));

const initial = useSettings.getState().s;
const initialCloud = useCloud.getState();
let root: Root | undefined;
let host: HTMLDivElement;

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => {
	if (root) act(() => root!.unmount());
	root = undefined;
	host?.remove();
	useSettings.setState({ s: initial });
	useCloud.setState(initialCloud, true);
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const sub = (over: object = {}) => ({ plan: "plus", status: "active", pendingPlan: null, renewsAt: Date.UTC(2027, 0, 15), endsAt: null, cancelAtPeriodEnd: false, ...over });
const me = (plan: string | null, subscription: any, used = 0) => ({
	user: { id: "u", email: "a@b.c", name: "A" },
	usage: { used, quota: plan === "plus" ? 50 * GB : plan === "pro" ? 100 * GB : plan === "basic" ? 10 * GB : 0 },
	entitlement: { state: plan ? "active" : "none", plan, quota: 50 * GB, canUpload: !!plan, canRead: !!plan, endsAt: subscription?.endsAt ?? null, deleteAt: null },
	subscription,
});

async function open(linked: boolean, m?: ReturnType<typeof me>, devices: any[] = []) {
	vi.spyOn(api, "cloudSession").mockResolvedValue(linked ? { linked: true, email: "a@b.c", server: "x" } : { linked: false, server: "x" });
	vi.spyOn(api, "cloudApi").mockImplementation(async (_m, path) => path === "/v1/me" ? { status: 200, body: m } : { status: 200, body: { devices } });
	vi.spyOn(api, "library").mockResolvedValue([]);
	useSettings.setState({ s: { ...initial, lang: "ko", library: "lib" } });
	host = document.createElement("div");
	document.body.append(host);
	const mounted = root = createRoot(host);
	await act(async () => mounted.render(<Settings onClose={() => {}} tab={"cloud" as any} />));
	await act(async () => { await Promise.resolve(); });
	return host;
}
const text = () => host.textContent ?? "";

describe("설정 › 클라우드", () => {
	it("로그인하지 않아도 보이고, 네 요금제의 가격과 용량을 보인다. 로그인은 연결 단추로만", async () => {
		await open(false);
		const t = text();
		expect(t).toContain("로컬 저장과 모든 기본 기능은 평생 무료 · 무제한");
		for (const x of ["2,900원", "5,900원", "9,900원", "클라우드 10GB", "클라우드 50GB", "클라우드 100GB"]) expect(t).toContain(x);
		expect([...host.querySelectorAll("button")].some((b) => b.textContent === "Google 계정 연결")).toBe(true);
		expect(t).not.toContain("연결 해제");
		// 구독 전에는 동기화를 켤 수 없다
		const on = [...host.querySelectorAll(".seg button")].find((b) => b.textContent === "켜기") as HTMLButtonElement | undefined;
		expect(on?.disabled ?? true).toBe(true);
	});

	it("구독 중이면 다음 결제일 · 사용량 · 해지 단추를 보이고, 로컬 기능은 막지 않는다", async () => {
		await open(true, me("plus", sub(), 5 * GB), [{ id: "d1", name: "PC", platform: "windows", created_at: 1, last_seen: Date.UTC(2026, 11, 14), current: true }]);
		const t = text();
		expect(t).toContain("a@b.c 연결됨");
		expect(t).toContain("다음 결제일 2027년 1월 15일");
		expect(t).toContain("5.0 GB / 50 GB");
		expect([...host.querySelectorAll("button")].some((b) => b.textContent === "구독 해지")).toBe(true);
		expect(t).toContain("업그레이드");
		expect(t).toContain("다운그레이드");
		expect(t).toContain("이 기기");
	});

	it("해지하면 이용 종료 예정일을 알리고 해지 철회를 둔다", async () => {
		await open(true, me("plus", sub({ cancelAtPeriodEnd: true, renewsAt: null, endsAt: Date.UTC(2027, 0, 15) })));
		expect(text()).toContain("2027년 1월 15일까지 이용 · 그 뒤로 자동 결제 없음");
		expect([...host.querySelectorAll("button")].some((b) => b.textContent === "해지 철회")).toBe(true);
	});

	it("다운그레이드를 예약했으면 언제부터 바뀌는지 보인다", async () => {
		await open(true, me("pro", sub({ plan: "pro", pendingPlan: "basic" })));
		expect(text()).toContain("2027년 1월 15일부터 Basic 요금제로 바뀔 예정");
	});

	it("서버에 닿지 않아도 화면은 그대로이고 안내만 보인다", async () => {
		vi.spyOn(api, "cloudSession").mockResolvedValue({ linked: true, email: "a@b.c", server: "x" });
		vi.spyOn(api, "cloudApi").mockRejectedValue("연결 실패");
		vi.spyOn(api, "library").mockResolvedValue([]);
		useSettings.setState({ s: { ...initial, lang: "ko", library: "lib" } });
		host = document.createElement("div");
		document.body.append(host);
		const mounted = root = createRoot(host);
		await act(async () => mounted.render(<Settings onClose={() => {}} tab={"cloud" as any} />));
		await act(async () => { await Promise.resolve(); });
		expect(text()).toContain("클라우드 서버에 연결하지 못했습니다");
		expect(text()).toContain("2,900원");
	});
});
