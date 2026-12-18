// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSettings } from "../lib/settings";
import { productPreference, type SignalState } from "../lib/productSignals";
import { PptUsage } from "./PptUsage";

const build = vi.hoisted(() => ({ enabled: true }));
vi.mock("../lib/transport", async importOriginal => ({ ...await importOriginal<typeof import("../lib/transport")>(), remote: false }));
vi.mock("../lib/productSignals", async importOriginal => ({
	...await importOriginal<typeof import("../lib/productSignals")>(),
	accountUsageBuild: false,
	get signalsBuild() { return build.enabled; },
}));

let host: HTMLDivElement;
let root: Root;
let state: SignalState;
const defaults = useSettings.getState().s;
beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	useSettings.setState({ s: { ...defaults, lang: "en" } });
	build.enabled = true;
	state = { available: true, enabled: true, noticed: false, revision: 0 };
	host = document.createElement("div");
	root = createRoot(host);
	vi.spyOn(productPreference, "read").mockImplementation(async () => state);
	vi.spyOn(productPreference, "set").mockImplementation(async (enabled, revision) => {
		if (revision !== state.revision) throw Error("stale");
		state = { ...state, enabled, noticed: true, revision: revision + 1 };
		return state;
	});
});
afterEach(() => {
	act(() => root.unmount());
	useSettings.setState({ s: defaults });
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
const show = (initial = false) => act(async () => root.render(<PptUsage initial={initial} />));
const toggle = () => host.querySelector<HTMLButtonElement>('[role="switch"]')!;

it("stores a guest preference even when transmission is disabled", async () => {
	build.enabled = false;
	await show(true);
	expect(host.textContent).toBe("");
	await show();
	expect(host.textContent).toContain("doesn’t send");
	expect(toggle().getAttribute("aria-checked")).toBe("true");
	await act(async () => toggle().click());
	expect(productPreference.set).toHaveBeenCalledExactlyOnceWith(false, 0);
});

it("explains default sharing without an account", async () => {
	await show(true);
	const buttons = host.querySelectorAll("button");
	expect(Array.from(buttons, b => b.textContent)).toEqual(["Don’t share", "Keep sharing"]);
	expect(productPreference.set).not.toHaveBeenCalled();
	await act(async () => buttons[1]!.click());
	expect(productPreference.set).toHaveBeenCalledExactlyOnceWith(true, 0);
	expect(host.textContent).toBe("");
});

it("respects a refusal and allows a later opt-in from settings", async () => {
	await show(true);
	expect(host.textContent).toContain("without signing in");
	expect(productPreference.set).not.toHaveBeenCalled();
	await act(async () => host.querySelector("button")!.click());
	expect(productPreference.set).toHaveBeenCalledExactlyOnceWith(false, 0);
	expect(host.textContent).toBe("");
	await show();
	expect(host.querySelectorAll("button")).toHaveLength(1);
	expect(toggle().getAttribute("aria-checked")).toBe("false");
	await act(async () => toggle().click());
	expect(productPreference.set).toHaveBeenLastCalledWith(true, 1);
	expect(toggle().getAttribute("aria-checked")).toBe("true");
});
it("respects an old refusal, disabled builds and newer state in another window", async () => {
	state = { ...state, enabled: false, noticed: true };
	await show(true);
	expect(host.textContent).toBe("");
	await show();
	state = { ...state, revision: 2 };
	await act(async () => toggle().click());
	expect(toggle().getAttribute("aria-checked")).toBe("false");
	expect(host.querySelector('[role="alert"]')).not.toBeNull();
	state = { ...state, available: false };
	await act(async () => { window.dispatchEvent(new Event("focus")); });
	expect(host.textContent).toBe("");
});
it.each([{globalPrivacyControl:true},{doNotTrack:"1"}])("blocks when %o is set", async flags => {
	vi.stubGlobal("navigator", { ...navigator, ...flags });
	await show(true);
	expect(host.textContent).toBe("");
	await show();
	expect(toggle().disabled).toBe(true);
	expect(toggle().getAttribute("aria-checked")).toBe("false");
	expect(productPreference.set).not.toHaveBeenCalled();
});
