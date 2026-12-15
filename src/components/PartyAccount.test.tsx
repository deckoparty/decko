// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, type PartyStatus } from "../lib/api";
import { useSettings } from "../lib/settings";
import { PartyAccount } from "./PartyAccount";

let host: HTMLDivElement;
let root: Root;
const initial = useSettings.getState().s;

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.spyOn(api, "pptUsagePing").mockResolvedValue();
	useSettings.setState({ s: { ...initial, lang: "ko" } });
	host = document.createElement("div");
	root = createRoot(host);
});
afterEach(() => {
	act(() => root.unmount());
	useSettings.setState({ s: initial });
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const show = () => act(async () => root.render(<PartyAccount />));
const click = (name: string) => act(async () => {
	const button = [...host.querySelectorAll("button")].find((b) => b.textContent === name);
	expect(button).toBeDefined();
	button!.click();
});

it("승인 전에는 계정 표시가 없으며 로그아웃해도 앱 설정은 그대로다", async () => {
	vi.spyOn(api, "partyStatus").mockResolvedValue({ account: null, persistent: false });
	let approve!: (profile: PartyStatus) => void;
	vi.spyOn(api, "partySignIn").mockReturnValue(new Promise<PartyStatus>((resolve) => { approve = resolve; }));
	vi.spyOn(api, "partySignOut").mockResolvedValue();
	const before = useSettings.getState().s;
	await show();
	await click("로그인");
	expect(host.textContent).toContain("기본 브라우저");
	expect(host.textContent).not.toContain("로그인됨");
	await act(async () => approve({ account: "cde45367", persistent: false }));
	expect(host.textContent).toContain("cde45367");
	expect(host.textContent).toContain("앱을 닫으면");
	await click("로그아웃");
	expect(host.textContent).not.toContain("cde45367");
	expect(useSettings.getState().s).toBe(before);
});

it("오프라인은 미가입이 아니다. 새 로그인 대신 재확인과 기기 로그아웃을 제공한다", async () => {
	vi.spyOn(api, "partyStatus").mockRejectedValueOnce("network").mockResolvedValue({ account: "cde45367", persistent: true });
	vi.spyOn(api, "partySignOut").mockRejectedValue("offline_logout");
	await show();
	expect(host.textContent).toContain("오프라인");
	await click("다시 확인");
	expect(host.textContent).toContain("로그인됨");
	await click("로그아웃");
	expect(host.textContent).toContain("서버의 세션 종료는 확인하지 못했습니다");
});

it("설정을 닫으면 대기 중인 브라우저 요청만 취소한다", async () => {
	vi.spyOn(api, "partyStatus").mockResolvedValue({ account: null, persistent: false });
	vi.spyOn(api, "partySignIn").mockReturnValue(new Promise(() => {}));
	const cancel = vi.spyOn(api, "partyCancel").mockResolvedValue();
	await show();
	await click("로그인");
	act(() => root.render(null));
	expect(cancel).toHaveBeenCalledTimes(1);
});
