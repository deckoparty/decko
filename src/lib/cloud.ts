// 클라우드 동기화 (2026.12.15) — 로컬 저장 · 모든 기본 기능은 평생 무료 · 무제한이고, 유료는 「클라우드 동기화」 하나뿐이다.
// 요금제 사이의 차이는 클라우드 저장 용량뿐 (Basic 10GB · Plus 50GB · Pro 100GB). 서버는 cloud/ (Cloudflare Worker), 설정은 docs/cloud.md.
//
//   로그인 없이 쓴다   Google 계정은 「이 사람의 클라우드와 구독」을 알아보는 데만 쓴다. 동기화를 켤 때만 연결을 부탁한다
//   서버가 정한다      구독 · 용량 · 접근 권한은 서버가 계산해 준 값(/v1/me)을 보여 줄 뿐이다. 이 파일은 권한을 판단하지 않는다
//   토큰은 화면에 없다  인증 토큰은 Rust(cloud.rs)가 쥐고, 화면은 api.cloudApi 로 부탁만 한다
//   서버가 죽어도     모든 호출은 실패를 상태로만 남기고 던지지 않는다 — 덱 만들기 · 고치기 · 내보내기와 무관하다
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { create } from "zustand";
import { api } from "./api";
import { useSettings } from "./settings";
import { remote } from "./transport";

export const GB = 1024 ** 3;
export type PlanId = "basic" | "plus" | "pro";
/** 서버 cloud/src/plans.ts 와 같은 값 (보여 주기용 — 결제 금액 · 용량은 서버가 정한다) */
export const PLAN_LIST: { id: PlanId; price: number; gb: number; rank: number }[] = [
	{ id: "basic", price: 2900, gb: 10, rank: 1 },
	{ id: "plus", price: 5900, gb: 50, rank: 2 },
	{ id: "pro", price: 9900, gb: 100, rank: 3 },
];
export const planRank = (p: string | null | undefined) => PLAN_LIST.find((x) => x.id === p)?.rank ?? 0;

export interface Entitlement { state: "active" | "grace" | "none" | "deleted"; plan: PlanId | null; quota: number; canUpload: boolean; canRead: boolean; endsAt: number | null; deleteAt: number | null }
export interface Subscription { plan: PlanId; status: string; pendingPlan: PlanId | null; renewsAt: number | null; endsAt: number | null; cancelAtPeriodEnd: boolean }
export interface Me { user: { id: string; email: string; name: string }; usage: { used: number; quota: number }; entitlement: Entitlement; subscription: Subscription | null }
export interface CloudDevice { id: string; name: string; platform: string; created_at: number; last_seen: number; current: boolean }
export interface SyncReport {
	pulled: number; pushed: number; deletedLocal: number; deletedRemote: number; conflicts: string[]; skipped: string[]; quotaExceeded: boolean; errors: string[];
	error: { code: "offline" | "unauthorized" | "no_subscription" | "expired" | "server"; message: string; deleteAt?: number | null } | null;
	remoteDecks: { name: string; files: number; bytes: number }[]; at: number;
}
export { type CloudSettings, FREE_CLOUD, normCloud } from "./cloudShape";
import type { CloudSettings } from "./cloudShape";

interface S {
	linked: boolean;
	email: string;
	/** 서버에 처음 물어 보기 전에는 false — 화면이 「불러오는 중」을 보인다 */
	loaded: boolean;
	me: Me | null;
	devices: CloudDevice[];
	/** 로그인 · 결제 확인처럼 사용자가 기다리는 일 */
	busy: "login" | "pay" | "change" | null;
	syncing: boolean;
	progress: { phase: string; done: number; total: number; file: string } | null;
	report: SyncReport | null;
	/** 서버에 닿지 못했을 때 등 — 화면 알림 글 (로컬 기능은 영향 없음) */
	problem: string | null;
}
export const useCloud = create<S>(() => ({ linked: false, email: "", loaded: false, me: null, devices: [], busy: null, syncing: false, progress: null, report: null, problem: null }));
const set = (p: Partial<S>) => useCloud.setState(p);

const OFFLINE = "offline";
/** 서버 호출 — 실패는 던지지 않고 {status:0} 으로 돌려준다 */
async function call(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<{ status: number; body: any }> {
	try {
		return await api.cloudApi(method, path, body ?? null);
	} catch (e) {
		return { status: 0, body: { error: OFFLINE, message: String(e) } };
	}
}

/** 로그인 상태 · 구독 · 용량 · 기기를 서버에서 다시 받는다 */
export async function refresh() {
	if (remote) return;
	let s: { linked: boolean; email?: string } = { linked: false };
	try { s = await api.cloudSession(); } catch { /* 옛 앱 */ }
	if (!s.linked) { set({ linked: false, email: "", me: null, devices: [], loaded: true, problem: null }); return; }
	set({ linked: true, email: s.email ?? "" });
	const [me, dev] = await Promise.all([call("GET", "/v1/me"), call("GET", "/v1/devices")]);
	if (me.status === 401) { set({ linked: false, email: "", me: null, devices: [], loaded: true, problem: "auth" }); return; }
	if (me.status !== 200) { set({ loaded: true, problem: OFFLINE }); return; }
	set({ me: me.body, devices: dev.body?.devices ?? [], loaded: true, problem: null });
}

export async function login(): Promise<string | null> {
	set({ busy: "login" });
	try {
		await api.cloudLogin();
		await refresh();
		return null;
	} catch (e) {
		return String(e);
	} finally {
		set({ busy: null });
	}
}

export async function logout() {
	await api.cloudLogout().catch(() => {});
	setCloud({ enabled: false });
	set({ linked: false, email: "", me: null, devices: [], report: null, problem: null });
}

export function setCloud(patch: Partial<CloudSettings>) {
	useSettings.getState().set((s) => ({ ...s, cloud: { ...s.cloud, ...patch } }));
}

type Reply = { ok: true; body: any } | { ok: false; code: string; message: string };
async function act(path: string, body?: unknown, method: "POST" | "DELETE" = "POST"): Promise<Reply> {
	const r = await call(method, path, body);
	await refresh();
	return r.status >= 200 && r.status < 300 ? { ok: true, body: r.body } : { ok: false, code: r.body?.error ?? "error", message: r.body?.message ?? "요청을 처리하지 못했습니다" };
}

/** 구독이 켜질 때까지(결제 페이지에서 마칠 때까지) 4초마다 본다. 10분 넘으면 그만둔다 */
async function waitActive(): Promise<boolean> {
	for (let i = 0; i < 150; i++) {
		await new Promise((r) => setTimeout(r, 4000));
		await refresh();
		if (useCloud.getState().me?.entitlement.state === "active") return true;
		if (useCloud.getState().busy !== "pay") return false;
	}
	return false;
}

/** 첫 구독 (또는 만료 뒤 재구독) : 결제 페이지를 브라우저로 열고 결제가 끝날 때까지 기다린다 */
export async function subscribe(plan: PlanId): Promise<Reply & { active?: boolean }> {
	set({ busy: "pay" });
	try {
		const r = await call("POST", "/v1/billing/checkout", { plan });
		if (r.status !== 200 || !r.body?.url) return { ok: false, code: r.body?.error ?? "error", message: r.body?.message ?? "결제 페이지를 만들지 못했습니다" };
		await openUrl(r.body.url);
		const active = await waitActive();
		return { ok: true, body: r.body, active };
	} finally {
		set({ busy: null });
	}
}
export const stopWaiting = () => set({ busy: null });

/** 요금제 변경 — 올리기는 차액을 바로 결제하고 즉시, 내리기는 다음 결제일부터 */
export async function changePlan(plan: PlanId) {
	set({ busy: "change" });
	try { return await act("/v1/billing/change", { plan }); } finally { set({ busy: null }); }
}
export const cancelSub = () => act("/v1/billing/cancel");
export const resumeSub = () => act("/v1/billing/resume");
export async function openPortal() {
	const r = await call("POST", "/v1/billing/portal");
	if (r.status === 200 && r.body?.url) await openUrl(r.body.url);
	return r.status === 200;
}
export async function revokeDevice(id: string) {
	const r = await act(`/v1/devices/${id}`, undefined, "DELETE");
	return r;
}

// ── 동기화 돌리기 ───────────────────────────────────────────────

/** 서버가 허락할 때만 동기화한다 (구독 중이거나, 만료 뒤 보관 기간 중 내려받기) */
const may = () => {
	const c = useCloud.getState(), on = useSettings.getState().s.cloud.enabled;
	return on && c.linked && !!c.me?.entitlement.canRead;
};

export async function syncNow(): Promise<SyncReport | null> {
	const st = useCloud.getState(), s = useSettings.getState().s;
	if (remote || st.syncing || !st.linked || !s.library) return null;
	set({ syncing: true, progress: null });
	try {
		const r = await api.cloudSyncRun(s.library, s.cloud.mode === "select" ? s.cloud.decks : null);
		set({ report: r, problem: r.error?.code === "offline" ? OFFLINE : null });
		if (r.error?.code === "unauthorized") await refresh();
		else await refresh(); // 사용량 갱신
		return r;
	} catch (e) {
		set({ problem: OFFLINE });
		return null;
	} finally {
		set({ syncing: false, progress: null });
	}
}

let started = false;
/** 앱이 켜질 때 한 번 — 동기화가 켜져 있을 때만 1분마다 · 창에 돌아올 때 돈다. 꺼져 있으면 서버를 부르지 않는다 */
export function startCloud() {
	if (started || remote) return;
	started = true;
	void listen<{ phase: string; done: number; total: number; file: string }>("cloud-progress", (e) => set({ progress: e.payload })).catch(() => {});
	void refresh();
	let last = 0;
	const tick = () => {
		if (Date.now() - last < 30_000) return;
		if (!useSettings.getState().s.cloud.enabled || !useCloud.getState().linked) return;
		last = Date.now();
		void (useCloud.getState().me ? Promise.resolve() : refresh()).then(() => { if (may()) void syncNow(); });
	};
	setInterval(tick, 60_000);
	addEventListener("focus", tick);
	setTimeout(tick, 5000);
}

// ── 보이기 ──────────────────────────────────────────────────────

export const won = (n: number, ko: boolean) => (ko ? `${n.toLocaleString("ko-KR")}원` : `₩${n.toLocaleString("en-US")}`);
export function bytesText(n: number) {
	if (n >= GB) return `${(n / GB).toFixed(n >= 10 * GB ? 0 : 1)} GB`;
	if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(n >= 100 * 1024 ** 2 ? 0 : 1)} MB`;
	return `${Math.max(0, Math.round(n / 1024))} KB`;
}
export const dateText = (ms: number, ko: boolean) => new Date(ms).toLocaleDateString(ko ? "ko-KR" : "en-US", { year: "numeric", month: "short", day: "numeric" });
