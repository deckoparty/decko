// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, type CloudLibrary, type CloudLink } from "../lib/api";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";
import { CloudSync, useCloudSync } from "./CloudSync";

vi.mock("../lib/samples", async (original) => ({ ...await original<typeof import("../lib/samples")>(), SAMPLES: [] }));
const enabled = vi.hoisted(() => ({ value: true }));
vi.mock("../lib/cloudFeature", () => ({ cloudFeatureEnabled: () => enabled.value }));
const initial = useSettings.getState().s;
const initialDeck = useDeck.getState();
const linked: CloudLink = { scope: "user-a", deckId: "slide1", revision: 2 };
const profile: CloudLibrary = {
	scope: "user-a", canWrite: true, usedBytes: 3500000, quotaBytes: 10000000000,
	decks: [{ deckId: "slide1", title: "기획안", revision: 3, updatedAt: "2026-12-15T01:22:33Z" }],
};
let host: HTMLDivElement;
let root: Root;
const openAccount = vi.fn();
beforeEach(() => {
	enabled.value = true;
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	useSettings.setState({ s: { ...initial, lang: "ko", library: "/tmp/library", plan: { pro: true, until: Date.now() + 100000 } } });
	useDeck.setState({ dir: "/tmp/personal" });
	host = document.createElement("div");
	root = createRoot(host);
	vi.spyOn(api, "cloudStatus").mockResolvedValue({ configured: true, link: null });
	vi.spyOn(api, "cloudLibrary").mockResolvedValue(profile);
	vi.spyOn(api, "cloudRun").mockResolvedValue({ deckId: linked.deckId, revision: linked.revision, received: false });
	vi.spyOn(api, "cloudDisconnect").mockResolvedValue();
	vi.spyOn(api, "cloudRestore").mockResolvedValue();
	vi.spyOn(api, "windowOpen").mockResolvedValue("deck-2");
	vi.spyOn(api, "exists").mockResolvedValue(false);
});
afterEach(() => {
	act(() => root.unmount());
	useSettings.setState({ s: initial });
	useDeck.setState(initialDeck);
	vi.restoreAllMocks();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	openAccount.mockClear();
});
const show = () => act(async () => root.render(<CloudSync onAccount={openAccount} />));
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name);
const click = (name: string) => act(async () => {
	expect(button(name)).toBeDefined();
	button(name)!.click();
});
it("구성이 없는 빌드에서는 네트워크 호출이나 업로드 없이 멈춘다", async () => {
	vi.mocked(api.cloudStatus).mockResolvedValue({ configured: false, link: null });
	await show();
	expect(api.cloudLibrary).not.toHaveBeenCalled();
	expect(api.cloudRun).not.toHaveBeenCalled();
	expect(host.textContent).toContain("연결되지 않았습니다");
});
it("로그인은 계정 화면으로 안내하고 자격 증명을 입력받지 않는다", async () => {
	vi.mocked(api.cloudLibrary).mockRejectedValue("unauthorized");
	await show();
	expect(host.querySelector("input")).toBeNull();
	await click("계정 설정");
	expect(openAccount).toHaveBeenCalledOnce();
});
it("이 덱을 직접 선택해야 서버 계정으로 첫 전송하며 중복 실행하지 않는다", async () => {
	await show();
	expect(api.cloudRun).not.toHaveBeenCalled();
	vi.mocked(api.cloudStatus).mockResolvedValue({ configured: true, link: linked });
	await act(async () => { button("이 덱 동기화 켜기")!.click(); button("이 덱 동기화 켜기")!.click(); });
	expect(api.cloudRun).toHaveBeenCalledExactlyOnceWith("/tmp/personal", "user-a");
	expect(host.textContent).toContain("동기화됨 · v2");
	await click("연결 끊기");
	expect(api.cloudDisconnect).toHaveBeenCalledWith("/tmp/personal");
});
it("로컬 Pro 설정과 무관하게 만료 계정은 별도의 사본만 연다", async () => {
	vi.mocked(api.cloudLibrary).mockResolvedValue({ ...profile, canWrite: false });
	vi.mocked(api.exists).mockResolvedValueOnce(true);
	await show();
	expect(button("이 덱 동기화 켜기")).toBeUndefined();
	expect(button("연결해서 열기")).toBeUndefined();
	await click("사본 열기");
	expect(api.cloudRestore).toHaveBeenCalledExactlyOnceWith("user-a", "slide1", 3, "/tmp/library/Cloud 기획안 2", false);
	expect(api.windowOpen).toHaveBeenCalledWith("/tmp/library/Cloud 기획안 2");
	expect(api.cloudRun).not.toHaveBeenCalled();
});
it("다른 기기에서 열 때만 요청한 판과 계정으로 연결한다", async () => {
	useDeck.setState({ dir: "" });
	await show();
	await click("연결해서 열기");
	expect(api.cloudRestore).toHaveBeenCalledExactlyOnceWith("user-a", "slide1", 3, "/tmp/library/Cloud 기획안", true);
});
it("같은 쪽 충돌은 원본을 덮지 않고 클라우드 사본을 열 수 있게 한다", async () => {
	vi.mocked(api.cloudStatus).mockResolvedValue({ configured: true, link: linked });
	vi.mocked(api.cloudRun).mockRejectedValue("conflict");
	await show();
	await click("지금 동기화");
	expect(host.textContent).toContain("두 버전을 모두 보존");
	expect(button("연결해서 열기")).toBeUndefined();
	await click("사본 열기");
	expect(api.cloudRestore).toHaveBeenCalledExactlyOnceWith("user-a", "slide1", 3, "/tmp/library/Cloud 기획안", false);
});
it("다른 계정에 연결된 덱은 자동으로 옮기지 않는다", async () => {
	vi.mocked(api.cloudStatus).mockResolvedValue({ configured: true, link: { ...linked, scope: "user-b" } });
	await show();
	expect(button("지금 동기화")).toBeUndefined();
	expect(host.textContent).toContain("기존 계정");
	expect(api.cloudRun).not.toHaveBeenCalled();
});
function Auto() { useCloudSync("/tmp/personal"); return null; }
it("자동 실행은 연결된 덱만 처리하고 오프라인 이후 다시 연결되면 기존 링크를 사용한다", async () => {
	vi.useFakeTimers();
	vi.stubGlobal("navigator", { onLine: true });
	await act(async () => root.render(<Auto />));
	await vi.advanceTimersByTimeAsync(8001);
	expect(api.cloudRun).not.toHaveBeenCalled();
	vi.mocked(api.cloudStatus).mockResolvedValue({ configured: true, link: linked });
	vi.stubGlobal("navigator", { onLine: false });
	await vi.advanceTimersByTimeAsync(120001);
	expect(api.cloudRun).not.toHaveBeenCalled();
	vi.stubGlobal("navigator", { onLine: true });
	await act(async () => window.dispatchEvent(new Event("online")));
	expect(api.cloudRun).toHaveBeenCalledExactlyOnceWith("/tmp/personal", null);
});

it("출시 플래그가 없으면 저장판 변화·시간·온라인 복귀에도 동기화를 시작하지 않는다", async () => {
	enabled.value = false;
	vi.useFakeTimers();
	vi.stubGlobal("navigator", { onLine: true });
	vi.mocked(api.cloudStatus).mockResolvedValue({ configured: true, link: linked });
	await act(async () => root.render(<Auto />));
	await vi.advanceTimersByTimeAsync(240001);
	await act(async () => window.dispatchEvent(new Event("online")));
	expect(api.cloudStatus).not.toHaveBeenCalled();
	expect(api.cloudRun).not.toHaveBeenCalled();
});

it("옵트인 전에 총량과 파일당 제한, 이 기기에 남는 자료를 설명한다", async () => {
	await show();
	expect(button("이 덱 동기화 켜기")).toBeDefined();
	expect(host.textContent).toContain("계정 전체 저장량");
	expect(host.textContent).toContain("파일 하나는 16 MiB");
	expect(host.textContent).toContain("원본 PPTX, Git 기록, 대화는 동기화하지 않습니다.");
});
it.each([
	["local_file_limit", "파일은 전송되지 않았고"],
	["file_limit", "일부 파일은 먼저 전송됐을 수 있지만"],
])("파일 제한 원인 %s에 따라 실제 전송 여부를 구분한다", async (error, hint) => {
	vi.mocked(api.cloudRun).mockRejectedValue(error);
	await show();
	await click("이 덱 동기화 켜기");
	expect(host.textContent).toContain(hint);
	expect(host.textContent).toContain("이 기기의 덱");
	expect(host.textContent).not.toContain("동기화됨");
});
