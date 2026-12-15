// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let ready = true;
vi.mock("../lib/cloudFeature", () => ({ cloudFeatureEnabled: () => ready }));
vi.mock("../lib/transport", () => ({ remote: false }));
import CloudNudge from "./CloudNudge";

let host: HTMLDivElement;
let root: Root;
const show = (decks: number, onOpen = () => {}) => act(async () => root.render(<CloudNudge decks={decks} onOpen={onOpen} />));
const buttons = () => [...host.querySelectorAll("button")];

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	ready = true;
	localStorage.clear();
	host = document.createElement("div");
	root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });

it("신규 구독이나 가격을 제안하지 않고 동기화 설정으로 보낸다", async () => {
	const open = vi.fn();
	await show(2, open);
	const go = buttons().find((b) => b.classList.contains("cl-nudge-go"));
	expect(host.textContent).not.toMatch(/\d+\s*(원|GB)|₩|Subscribe|구독하기/);
	expect(go).toBeDefined();
	await act(async () => go!.click());
	expect(open).toHaveBeenCalled();
});

it("덱이 없거나 클라우드가 닫힌 빌드에서는 보이지 않는다", async () => {
	await show(0);
	expect(host.firstChild).toBeNull();
	ready = false;
	await show(3);
	expect(host.firstChild).toBeNull();
});

it("닫으면 14일 동안 다시 띄우지 않는다", async () => {
	await show(2);
	await act(async () => buttons().find((b) => b.getAttribute("aria-label"))!.click());
	expect(host.firstChild).toBeNull();
	act(() => root.unmount());
	root = createRoot(host);
	await show(2);
	expect(host.firstChild).toBeNull();
});
