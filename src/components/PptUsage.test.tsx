// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {api} from "../lib/api";
import {useSettings} from "../lib/settings";
import {PptUsage,usePptUsage,notifyPptUsageAccountChanged} from "./PptUsage";

vi.mock("../lib/transport", async importOriginal => ({ ...await importOriginal<typeof import("../lib/transport")>(), remote: false }));
vi.mock("../lib/productSignals", () => ({ accountUsageBuild: true }));

let choice:boolean|null;
let session:string;
let host: HTMLDivElement;
let root: Root;
const defaults = useSettings.getState().s;
beforeEach(()=>{
 vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
 choice=null;
 session="fake-session-a";
 useSettings.setState({s:{...defaults,lang:"en"}});
 host = document.createElement("div");
 root = createRoot(host);
 vi.spyOn(api,"pptUsageStatus").mockImplementation(async()=>({available:true,opted_in:choice,choice_session:session}));
 vi.spyOn(api,"pptUsageSet").mockImplementation(async (share, proof)=>{if(proof!==session)throw Error("stale session");choice=share;});
 vi.spyOn(api,"pptUsagePing").mockResolvedValue();
});
afterEach(()=>{
 act(()=>root.unmount());useSettings.setState({s:defaults});vi.restoreAllMocks();vi.unstubAllGlobals();
});
const show=(initial?:boolean)=>act(async()=>root.render(<PptUsage initial={initial}/>));
const button=(text:string)=>[...host.querySelectorAll("button")].find(b=>b.textContent===text);
const click=(text:string)=>act(async()=>{
 const btn=button(text);expect(btn).toBeDefined();btn!.click();
});
const hide=()=>act(async()=>root.render(null));

describe("optional Decko usage choice",()=>{
 it("starts off, can opt in once, and can be turned off in settings without another ping",async()=>{
  await show(true);
  expect(api.pptUsagePing).not.toHaveBeenCalled();
  await click("Share statistics");
  expect(host.textContent).toBe("");
  expect(api.pptUsageSet).toHaveBeenCalledExactlyOnceWith(true,"fake-session-a");
  expect(api.pptUsagePing).toHaveBeenCalledTimes(1);
  await hide();await show();
  expect(button("Share statistics")?.getAttribute("aria-pressed")).toBe("true");
  await click("Don’t share");
  expect(button("Don’t share")?.getAttribute("aria-pressed")).toBe("true");
  expect(api.pptUsageSet).toHaveBeenLastCalledWith(false,"fake-session-a");
  expect(api.pptUsagePing).toHaveBeenCalledTimes(1);
  await hide();await show(true);
  expect(host.textContent).toBe("");
 });
 it("declining first does not send usage or ask on the next first screen",async()=>{
  await show(true);
  await click("Don’t share");
  expect(host.textContent).toBe("");
  expect(api.pptUsagePing).not.toHaveBeenCalled();
  expect(api.pptUsageSet).toHaveBeenCalledExactlyOnceWith(false,"fake-session-a");
  await hide();await show(true);
  expect(host.textContent).toBe("");
 });
 it("hides an unavailable feature and does not send on a failed save",async()=>{
  vi.mocked(api.pptUsageStatus).mockResolvedValueOnce({available:false,opted_in:null,choice_session:null});
  await show();
  expect(host.textContent).toBe("");
  await hide();
  vi.mocked(api.pptUsageSet).mockRejectedValueOnce(Error("local"));
  await show(true);
  await click("Share statistics");
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(api.pptUsagePing).not.toHaveBeenCalled();
 });
 it("switching from an opted-in account to a new account reloads an unchosen state",async()=>{
  choice=true;
  await show();
  expect(button("Share statistics")?.getAttribute("aria-pressed")).toBe("true");
  session="fake-session-b";
  choice=null;
  await act(async()=>notifyPptUsageAccountChanged());
  expect(button("Share statistics")?.getAttribute("aria-pressed")).toBe("false");
  expect(api.pptUsagePing).not.toHaveBeenCalled();
  await click("Don’t share");
  expect(api.pptUsageSet).toHaveBeenCalledExactlyOnceWith(false,"fake-session-b");
 });
 it("only asks native code for a foreground observation; removes listeners on exit",async()=>{
  const visible=vi.spyOn(document,"visibilityState","get").mockReturnValue("hidden");
  const focus=vi.spyOn(document,"hasFocus").mockReturnValue(false);
  const Hook=()=>{usePptUsage(true);return null;};
  await act(async()=>root.render(<Hook/>));
  expect(api.pptUsagePing).not.toHaveBeenCalled();
  visible.mockReturnValue("visible");
  focus.mockReturnValue(true);
  act(()=>window.dispatchEvent(new Event("focus")));
  expect(api.pptUsagePing).toHaveBeenCalledTimes(1);
  await hide();
  act(()=>window.dispatchEvent(new Event("focus")));
  expect(api.pptUsagePing).toHaveBeenCalledTimes(1);
 });
});
