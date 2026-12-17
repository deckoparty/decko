// 백엔드(src-tauri) 명령을 부르는 얇은 층. 이름은 Rust 명령과 같다. 길(Tauri · 협업 브라우저)은 transport.ts 가 고른다.
import { call as invoke, remote, remoteDeck } from "./transport";

/** author — 이 판을 시킨 팀원 이름 (직접 편집 · 바깥 CLI 의 판은 Decko) */
export interface Commit { n: number; hash: string; short: string; date: string; subject: string; tags: string[]; author: string }
/** 덱에 들어가지 못한 변경 묶음 (vcs.rs Hold) — name 은 그 턴 id. conflicts 는 얹으려다 겹친 파일(얹을 때만 안다) */
export interface Hold { name: string; hash: string; author: string; subject: string; date: string; files: string[]; conflicts: string[] }
/** 턴의 변경을 덱 위에 얹은 결과 (vcs.rs Landed) */
export type Landed = { kind: "none" } | { kind: "applied"; commit: Commit; files: string[] } | { kind: "held"; hold: Hold };
/** 갈래 (branch.rs) — 가지 하나. ahead 는 줄기에 없는 변경 수 · behind 는 받지 않은 줄기의 변경 수 · path 는 열어 둔 작업 폴더 */
export interface Sian { id: string; name: string; by: string; hash: string; date: string; ahead: number; behind: number; path: string | null; chain?: ChainRelation }
/** 사본에서 가져올 때 사본의 서명 기록이 이 덱의 것과 어떤 사이인가 (trust.rs compare_copy) */
export type ChainRelation = "none" | "same" | "ahead" | "behind" | "diverged" | "foreign" | "invalid";
/** 명부 · 승인 기록 (trust.rs View) */
export type TrustRole = "approve" | "edit" | "assigned" | "comment" | "view";
export interface TrustPerson { id: string; name: string; role: TrustRole; keys: number; slides: string[]; me: boolean; devices: { key: string; mine: boolean }[] }
/** 명부 고치기 하나 (trust.rs Edit) : 지금 승인자 과반이 서명해야 선다 */
export type TrustEdit =
	| { kind: "role"; person: string; role: TrustRole }
	| { kind: "remove"; person: string }
	| { kind: "slides"; person: string; slides: string[] }
	| { kind: "key"; person: string; key: string }
	| { kind: "review"; on: boolean };
/** 주고받기 상태 (sync.rs Status) */
export interface SyncStatus {
	peers: number; member: boolean; approver: boolean; unsent: boolean; sent_at: string | null; sent_to: string | null; behind: boolean; pending: number;
	props: { key: string; id: string; name: string; at: string; ahead: number; mine: boolean }[];
	joins: { key: string; name: string; at: string }[];
	mailbox: string | null;
}
export interface SyncImported { chain: ChainRelation; adopted: boolean; props: number; joins: number; conflicts: string[] }
export interface SyncRan { sent: string | null; received: number; waiting: number; errors: string[]; conflicts: string[] }
export interface PeerRan { asked: number; reached: number; received: number; conflicts: string[]; errors: string[] }
/** 서명 대기 명부 판 (trust.rs PendingView) : changes 의 kind 는 add · remove · role · keys · rename · slides · review */
export interface TrustPending { hash: string; signed: string[]; mine: boolean; changes: { kind: "add" | "remove" | "role" | "keys" | "rename" | "slides" | "review"; name: string; from: string | null; to: string | null }[] }
export interface TrustView { deck: string; n: number; sealed: boolean; people: TrustPerson[]; review: boolean; me: string; approver: boolean; fragile: boolean; pending: TrustPending[] }
/** 이 폴더는 어느 덱의 어느 줄인가 — sian 이 있으면 가지 폴더, main 은 본 덱 폴더 */
export interface Where { main: string; sian: string | null; name: string | null; origin: string | null }
/** 합친 결과 — ok 가 아니면 겹친 파일 */
export interface Merged { ok: boolean; commit: Commit | null; conflicts: string[] }
/** 변경 그래프 (branch.rs vcs_graph) — nodes 는 새것부터(부모보다 늘 위), heads 는 줄마다의 끝 */
export interface GraphNode { hash: string; short: string; parents: string[]; author: string; date: string; subject: string; tags: string[] }
export interface GraphHead { kind: "main" | "sian" | "hold"; id: string; name: string; hash: string }
export interface LibItem { dir: string; deck: any; modified: number }
/** 앱 휴지통의 덱 (trash.rs): dir 은 원래 경로, path 는 휴지통 안 경로, at 은 지운 때. keep 은 지울 때 화면이 맡긴 폴더 · 즐겨찾기 · 최근 목록 자리 */
export interface TrashItem { id: string; dir: string; path: string; deck: any; at: number; keep: TrashKeep | null }
export interface TrashKeep { folder?: string | null; starred?: boolean; recent?: number }
/** 설정 「바깥 연결」 — 통로 · 최근 바깥 명령 · 스킬 상태 (control.rs remote_info) */
export interface RemoteInfo {
	enabled: boolean;
	port: number;
	control: string;
	recent: { at: string; cmd: string; dir: string; ok: boolean; error: string | null; ms: number }[];
}
/** 에이전트 스킬 한 자리 (cli.rs skill_state). agent 는 claude · codex · gemini, 사용자가 더한 폴더면 "" */
export interface SkillSpot { dir: string; agent: string; installed: boolean; current: boolean; exe: string; linked: string | null }
export interface Tool { name: string; path: string | null; version: string }
/** 찾은 에이전트 CLI — 실행 파일(npm 꾸러미면 그 스크립트)과 --version 이 찍은 글 */
export interface Detected { path: string; version: string }
/** efforts — 그 모델이 받는 추론 강도 (Codex 만 알려 준다). 비면 가리지 않는다 */
export interface EngineModel { id: string; name: string; efforts?: string[] }
/** Claude 구독 한도 (usage.rs) — used 는 0~100 %. state: ok · none(구독 로그인 없음) · expired(토큰 만료) · error */
export interface UsageWindow { key: string; model: string | null; used: number; resets_at: string | null }
export interface ClaudeUsage { state: "ok" | "none" | "expired" | "error"; plan: string | null; windows: UsageWindow[]; error: string | null; at: number }
/** 깔린 글꼴 하나. family = 가족 이름(나라말마다) · full = 전체 이름들 · local = @font-face local() 에 쓸 영어 전체 이름 */
/** metrics = [winAscent, winDescent, typoAscender, typoDescender, typoLineGap] (em 비율) · typo = USE_TYPO_METRICS */
export interface FontFace { file: string; family: string[]; full: string[]; local: string; bold: boolean; italic: boolean; weight: number; metrics: number[]; typo: boolean }

/** 깔린 추가 기능 폴더 하나 (extension.rs Item): manifest 를 못 읽었으면 error */
export interface ExtItem { id: string; dir: string; manifest: any; error: string | null }

export type PptUsageStatus = { available: boolean; opted_in: boolean | null; choice_session: string | null };
export type PartyStatus = { account: string | null; persistent: boolean };

export type CloudLink = { deckId: string; scope: string; revision: number };
export type CloudStatus = { configured: boolean; link: CloudLink | null };
export type CloudDeck = { deckId: string; revision: number; title: string; updatedAt: string };
export type CloudTier = "10gb" | "50gb" | "100gb";
export type UpgradeQuote = {
	quoteId: string; fromTier: CloudTier; tier: CloudTier; mode: "next-renewal"; nowKrw: 0; nextKrw: number;
	nextBilledAt: string; expiresAt: string;
};
export type CloudPlan = {
	scope: string; accountHint: string; canWrite: boolean; usedBytes: number; quotaBytes: number;
	billing: {
		tier: CloudTier | null; checkoutEnabled: boolean; manageEnabled: boolean; availableTiers?: CloudTier[];
		paidUntil?: string; pendingTier?: CloudTier; pendingUntil?: string; checkoutChecking?: boolean;
		upgradeTiers?: CloudTier[]; upgradePending?: boolean;
		upgradeScheduled?: { tier: CloudTier; startsAt: string };
		upgradeBlocked?: "billing_renewal_lock" | "billing_past_due" | "billing_no_renewal";
	};
	voucher?: { redeemAvailable: boolean; grant?: { tier: CloudTier; until: string } };
};
export type CloudLibrary = { scope: string; canWrite: boolean; usedBytes: number; quotaBytes: number; decks: CloudDeck[] };

export const api = {
	// Only the local main window. No app token crosses the native boundary.
	pptUsageStatus: () => invoke<PptUsageStatus>("ppt_usage_status"),
	pptUsageSet: (share: boolean, choiceSession: string) => invoke<void>("ppt_usage_set", { share, choiceSession }),
	pptUsagePing: () => invoke<void>("ppt_usage_ping"),
	partyStatus: () => invoke<PartyStatus>("party_status"),
	partySignIn: () => invoke<PartyStatus>("party_sign_in"),
	partyCancel: () => invoke<void>("party_cancel"),
	partySignOut: () => invoke<void>("party_sign_out"),
	// Only native app windows can use the private library. The opaque scope pins
	// a choice made in this window; it cannot confer access or a subscription.
	cloudStatus: (dir: string | null) => invoke<CloudStatus>("cloud_status", { dir }),
	cloudLibrary: () => invoke<CloudLibrary>("cloud_library"),
	cloudPlan: () => invoke<CloudPlan>("cloud_plan"),
	cloudRedeemVoucher: (scope: string, code: string) => invoke<void>("cloud_redeem_voucher", { scope, code }),
	// Native opens a validated first-party checkout or Paddle customer portal.
	// The desktop UI receives neither a login credential nor a payment URL.
	cloudBilling: (scope: string, tier: CloudTier | null, browser = false) => invoke<void>("cloud_billing", { scope, tier, browser }),
	cloudDiscardDraft: (scope: string, tier: CloudTier, pendingUntil: string) =>
		invoke<{ discarded: true } | { pending: true }>("cloud_billing_discard_draft", { scope, tier, pendingUntil }),
	cloudUpgradePreview: (scope: string, tier: CloudTier) => invoke<UpgradeQuote>("cloud_upgrade_preview", { scope, tier }),
	cloudUpgrade: (scope: string, tier: CloudTier, quoteId: string) => invoke<void>("cloud_upgrade", { scope, tier, quoteId }),
	cloudRun: (dir: string, optIn: string | null) => invoke<{ deckId: string; revision: number; received: boolean }>("cloud_run", { dir, optIn }),
	cloudDisconnect: (dir: string) => invoke<void>("cloud_disconnect", { dir }),
	cloudRestore: (scope: string, deckId: string, revision: number, dest: string, follow: boolean) =>
		invoke<void>("cloud_restore", { scope, deckId, revision, dest, follow }),
	readText: (root: string, rel: string) => invoke<string>("fs_read_text", { root, rel }),
	clipText: () => invoke<string>("clip_text"),
	writeText: (root: string, rel: string, text: string) => invoke<void>("fs_write_text", { root, rel, text }),
	writeB64: (root: string, rel: string, data: string) => invoke<void>("fs_write_base64", { root, rel, data }),
	exists: (root: string, rel: string) => invoke<boolean>("fs_exists", { root, rel }),
	/** 폴더 바로 아래 파일들 — [이름, 크기, 고친 때 ms] (자료함) */
	list: (root: string, rel: string) => invoke<[string, number, number][]>("fs_list", { root, rel }),
	/** 첨부 폴더의 파일 하나 지우기 (자료함) — 그 폴더 바로 아래 이름만 받는다 */
	removeAttach: (root: string, name: string) => invoke<void>("fs_remove_attach", { root, name }),
	/** 큰 파일은 base64 를 거치지 않고 날바이트로 — 그림 · 동영상 · 원본 PPTX */
	writeBytes: (root: string, rel: string, data: Uint8Array) => invoke<void>("fs_write_bytes", data, { headers: { "x-root": encodeURIComponent(root), "x-rel": encodeURIComponent(rel) } }),
	absReadBytes: (path: string) => invoke<ArrayBuffer>("abs_read_bytes", { path }),
	absWriteBytes: (path: string, data: Uint8Array) => invoke<void>("abs_write_bytes", data, { headers: { "x-path": encodeURIComponent(path) } }),
	absCopyIn:(src: string, root: string, rel: string) => invoke<void>("abs_copy_in", { src, root, rel }),

	paths: () => invoke<{ data: string; library: string }>("app_paths"),
	settingsLoad: () => invoke<any>("settings_load"),
	settingsSave: (value: unknown) => invoke<void>("settings_save", { value }),
	open: (dir: string) => invoke<string>("project_open", { dir }),
	/** 옛 이름(ClaudePPT)으로 남은 덱을 옮긴다 (legacy.rs). 덱을 읽기 전에 부른다 */
	upgrade: (dir: string) => invoke<void>("deck_upgrade", { dir }),
	close: (id: string) => invoke<void>("project_close", { id }),
	library: (dir: string) => invoke<LibItem[]>("library_list", { dir }),
	pack: (dir: string, out: string) => invoke<void>("pack_deck", { dir, out }),
	unpack: (file: string, dest: string) => invoke<string>("unpack_deck", { file, dest }),
	reveal: (path: string) => invoke<void>("reveal", { path }),
	/** 있는 .pdf 를 기본 PDF 프로그램으로 연다 (인쇄) */
	openPdf: (path: string) => invoke<void>("open_pdf", { path }),
	/** 모니터 목록 · 보는 사람 화면 (슬라이드 쇼를 다른 모니터에). open 은 모니터가 하나면 false */
	monitorsList: () => invoke<{ name: string; x: number; y: number; w: number; h: number; primary: boolean; main: boolean }[]>("monitors_list"),
	audienceOpen: (choice: string) => invoke<boolean>("audience_open", { choice }),
	audienceClose: () => invoke<void>("audience_close"),
	/** 덱 창 여러 개 (windows.rs) — 새 창 · 다른 창이 쥔 덱(그 창을 앞으로) · 이 창이 연 덱 · 남은 창 수 · 다른 창들의 덱 */
	windowOpen: (dir: string | null) => invoke<string>("window_open", { dir }),
	windowHolder: (dir: string) => invoke<string | null>("window_holder", { dir }),
	windowClaim: (dir: string | null) => invoke<void>("window_claim", { dir }),
	windowOthers: () => invoke<number>("window_others"),
	windowDecks: () => invoke<string[]>("window_decks"),
	/** 앱 휴지통 (trash.rs): 보내기는 deck.json 이 있는 폴더만 받는다. 복원은 되돌린 경로를 돌려준다 (원래 자리를 못 쓰면 fallback 아래) */
	trashDeck: (dir: string, keep: TrashKeep) => invoke<TrashItem>("deck_trash", { dir, keep }),
	trashList: () => invoke<TrashItem[]>("trash_list"),
	trashRestore: (id: string, fallback: string) => invoke<string>("trash_restore", { id, fallback }),
	trashPurge: (id: string) => invoke<void>("trash_purge", { id }),

	vcsInit: (dir: string) => invoke<void>("vcs_init", { dir }),
	/** author — 이 판을 시킨 팀원 이름. 주면 git 작성자로 남는다 */
	commit: (dir: string, message: string, author?: string) => invoke<Commit | null>("vcs_commit", { dir, message, author: author || null }),
	/** 작업 사본 (vcs.rs) — Claude 턴은 세션마다 둔 사본에서 돌고, 끝나면 묶음 하나로 덱 위에 얹는다. 겹치면 보류 갈래로 남는다 */
	workPrepare: (dir: string, key: string) => invoke<{ path: string; base: string }>("vcs_work_prepare", { dir, key }),
	workBring: (dir: string, key: string, paths: string[]) => invoke<void>("vcs_work_bring", { dir, key, paths }),
	workFinish: (dir: string, key: string, turn: string, message: string, author?: string) => invoke<Landed>("vcs_work_finish", { dir, key, turn, message, author: author || null }),
	holds: (dir: string) => invoke<Hold[]>("vcs_holds", { dir }),
	holdRetry: (dir: string, name: string) => invoke<Landed>("vcs_hold_retry", { dir, name }),
	holdTake: (dir: string, name: string, message: string, author?: string) => invoke<Commit | null>("vcs_hold_take", { dir, name, message, author: author || null }),
	holdDrop: (dir: string, name: string) => invoke<void>("vcs_hold_drop", { dir, name }),
	/** 갈래 (branch.rs) — 가지 · 사본 · 그래프. dir 은 본 덱 폴더 (가지 폴더에서는 where().main) */
	where: (dir: string) => invoke<Where>("vcs_where", { dir }),
	sians: (dir: string) => invoke<Sian[]>("vcs_sians", { dir }),
	sianNew: (dir: string, name: string, by?: string, from?: string) => invoke<Sian>("vcs_sian_new", { dir, name, by: by || null, from: from || null }),
	sianOpen: (dir: string, id: string) => invoke<string>("vcs_sian_open", { dir, id }),
	/** prefer — 겹친 곳을 어느 쪽 것으로 (ours: 받는 쪽 · theirs: 들어오는 쪽). 겹친 것을 보고 사람이 고른 때만 준다 */
	sianMerge: (dir: string, id: string, message: string, author?: string, prefer?: "ours" | "theirs") => invoke<Merged>("vcs_sian_merge", { dir, id, message, author: author || null, prefer: prefer || null }),
	sianUpdate: (dir: string, id: string, author?: string, prefer?: "ours" | "theirs") => invoke<Merged>("vcs_sian_update", { dir, id, author: author || null, prefer: prefer || null }),
	sianDrop: (dir: string, id: string) => invoke<void>("vcs_sian_drop", { dir, id }),
	graph: (dir: string, limit?: number) => invoke<{ nodes: GraphNode[]; heads: GraphHead[] }>("vcs_graph", { dir, limit }),
	fork: (dir: string, dest: string) => invoke<void>("vcs_fork", { dir, dest }),
	forkSend: (dir: string, name: string, by?: string) => invoke<string>("vcs_fork_send", { dir, name, by: by || null }),
	forkFetch: (dir: string, from: string, name: string, by?: string) => invoke<Sian>("vcs_fork_fetch", { dir, from, name, by: by || null }),
	trustState: (dir: string) => invoke<TrustView | null>("trust_state", { dir }),
	/** 명부가 바뀌었다 : 공유 중이면 붙어 있는 사람의 권한 · 이름을 다시 맞춘다 (collab.rs). 공유 중이 아니면 아무것도 안 한다 */
	collabRosterChanged: () => invoke<unknown>("collab_roster_changed"),
	trustRename: (dir: string, name: string) => invoke<TrustView>("trust_rename", { dir, name }),
	trustEdit: (dir: string, edit: TrustEdit) => invoke<TrustView>("trust_edit", { dir, edit }),
	trustRecovery: (dir: string) => invoke<{ secret: string; pending: boolean }>("trust_recovery", { dir }),
	trustRecover: (dir: string, secret: string) => invoke<TrustView>("trust_recover", { dir, secret }),
	trustCosign: (dir: string, hash: string) => invoke<TrustView>("trust_cosign", { dir, hash_: hash }),
	trustPendingDrop: (dir: string, hash: string) => invoke<void>("trust_pending_drop", { dir, hash_: hash }),
	syncStatus: (dir: string) => invoke<SyncStatus | null>("sync_status", { dir }),
	syncExport: (dir: string, out: string, full: boolean) => invoke<string | null>("sync_export", { dir, out, full }),
	syncImport: (dir: string, file: string) => invoke<SyncImported>("sync_import", { dir, file }),
	/** prefer : 겹친 것을 보고 고른 쪽 (theirs 제안 것 · ours 지금 메인 것) */
	syncApprove: (dir: string, key: string, id: string, prefer?: "ours" | "theirs") => invoke<string[]>("sync_approve", { dir, key, id, prefer: prefer ?? null }),
	/** 승인된 메인을 내 브랜치에 다시 병합한다. prefer : theirs 받은 메인 것 · ours 내 것. 겹친 파일이 남으면 돌려준다 */
	syncCatchUp: (dir: string, prefer?: "ours" | "theirs") => invoke<string[]>("sync_catch_up", { dir, prefer: prefer ?? null }),
	syncJoin: (dir: string, name: string) => invoke<void>("sync_join", { dir, name }),
	syncAdmit: (dir: string, key: string, role: TrustRole) => invoke<void>("sync_admit", { dir, key, role }),
	syncMailboxSet: (dir: string, folder: string | null) => invoke<void>("sync_mailbox_set", { dir, folder }),
	syncMailboxRun: (dir: string) => invoke<SyncRan>("sync_mailbox_run", { dir }),
	syncOpen: (file: string, dest: string) => invoke<string>("sync_open", { file, dest }),
	syncPeersRun: (dir: string) => invoke<PeerRan>("sync_peers_run", { dir }),
	log: (dir: string, limit?: number) => invoke<Commit[]>("vcs_log", { dir, limit }),
	tag: (dir: string, name: string) => invoke<void>("vcs_tag", { dir, name }),
	restore: (dir: string, hash: string, message: string, author?: string) => invoke<Commit | null>("vcs_restore", { dir, hash, message, author: author || null }),

	/** engine 을 주지 않으면 Claude Code. codex · gemini 는 그 CLI 를 찾는다 (engine.rs) */
	claudeDetect: (path: string, engine?: string) => invoke<Detected | null>("claude_detect", { path, engine: engine ?? null }),
	/** 「설정 › 에이전트 › 모델」 드롭다운에 놓을 모델 (engine.rs models) */
	engineModels: (engine: string) => invoke<EngineModel[]>("engine_models", { engine }),
	/** engine: 이 요청을 돌릴 CLI (settings.ts engineRun). claudePath · model 은 그 엔진의 것이다.
	 *  tools: 쪽 고치기에 턴 도구(그려 보기 · 재기, mcp.rs)를 붙인다 · web: 쪽 고치기에 웹 찾기를 준다 (claude.rs 머리말 2026.12.03) */
	claudeRun: (spec: { turn: string; dir: string; cwd?: string; prompt: string; system: string; claudePath: string; model: string; effort: string; resume?: string | null; sessionId?: string | null; mode?: "fonts" | "review"; isolated?: boolean; engine?: string; tools?: boolean; web?: boolean }) => invoke<{ code: number; stderr: string }>("claude_run", { spec }),
	claudeStop: (turn: string) => invoke<void>("claude_stop", { turn }),
	/** force 가 아니면 1분 안의 지난 답을 준다 */
	claudeUsage: (force = false) => invoke<ClaudeUsage>("claude_usage", { force }),
	/** 팀원 PC 의 Claude 로 돌린다 (collab.rs claude_run_remote) — claudeRun 과 같은 답 */
	claudeRunRemote: (spec: { turn: string; dir: string; work?: string; device: string; prompt: string; system: string; resume?: string | null; sessionId?: string | null }) => invoke<{ code: number; stderr: string }>("claude_run_remote", { spec }),

	toolsDetect: () => invoke<Tool[]>("tools_detect"),
	imageGenerate: (spec: { provider: string; prompt: string; out: string; apiKey?: string; model?: string; size?: string }) => invoke<string>("image_generate", { spec }),
	fontIndex: () => invoke<FontFace[]>("font_index"),
	fontInstall: (urls: string[]) => invoke<{ url: string; files: string[]; error: string | null }[]>("font_install", { urls }),
	fontInstallFiles: (paths: string[]) => invoke<{ url: string; files: string[]; error: string | null }[]>("font_install_files", { paths }),
	/** 쪽 목록 그림 저장소 (thumbcache.rs): id 는 덱 id · salt 는 층 · 머리글 · 굽는 폭 · deps 는 층 파일(마스터 · 레이아웃). key 가 없으면 담지 않는다 · png 는 base64 */
	thumbCached: (id: string, file: string, salt: string, deps: string[]) => invoke<{ key: string | null; png: string | null }>("thumb_cached", { id, file, salt, deps }),
	thumbStore: (id: string, file: string, salt: string, deps: string[], key: string, png: string) => invoke<boolean>("thumb_store", { id, file, salt, deps, key, png }),
	remoteInfo: () => invoke<RemoteInfo>("remote_info"),
	skillList: (extra: string[]) => invoke<SkillSpot[]>("skill_list", { extra }),
	skillInstall: (dir: string) => invoke<SkillSpot>("skill_install", { dir }),
	skillRemove: (dir: string) => invoke<void>("skill_remove", { dir }),
	/** dir 안 EMF · WMF 를 긴 변 max 픽셀 PNG 로 바꾼다 (Windows GDI+) — "<너비>x<높이>" */
	metafilePng: (dir: string, src: string, out: string, max = 1600) => invoke<string>("metafile_png", { dir, src, out, max }),
	pptSnapshot: (pptx: string, outDir: string, width = 1280, height = 720) => invoke<number>("ppt_snapshot", { pptx, outDir, width, height }),
	/** PPTX → PDF (PowerPoint). 없으면 오류 */
	pptPdf: (pptx: string, pdf: string) => invoke<void>("ppt_pdf", { pptx, pdf }),

	/** 추가 기능 (extension.rs): 받은 .deckox 는 stage 로 풀어 검사만 하고, 사용자가 승인하면 accept 로 깐다 */
	extRoot: () => invoke<string>("ext_root"),
	extList: () => invoke<ExtItem[]>("ext_list"),
	extStage: (file: string) => invoke<{ token: string; manifest: any; installed: any | null }>("ext_stage", { file }),
	extAccept: (token: string) => invoke<string>("ext_accept", { token }),
	extDiscard: (token: string) => invoke<void>("ext_discard", { token }),
	extRemove: (id: string) => invoke<void>("ext_remove", { id }),
	extPack: (id: string, out: string) => invoke<void>("ext_pack", { id, out }),
};

/** 슬라이드 주소. Windows WebView2 는 사용자 프로토콜을 http://<이름>.localhost 로 연다. 협업 브라우저는 호스트 서버의 /_/d/<덱 열쇠> */
export const deckUrl = (id: string, rel: string, rev?: string) => {
	const base = remote ? `${location.origin}/_/d/${remoteDeck.key}` : navigator.userAgent.includes("Windows") ? "http://deck.localhost" : "deck://localhost";
	return `${base}/${id}${rev ? "@" + rev : ""}/${rel.split("/").map(encodeURIComponent).join("/")}`;
};

/** 경로 잇기. 구분자는 앞 경로를 따른다: 드라이브 · 역슬래시가 있으면 Windows(\), / 로 시작하면 macOS · Linux(/), 둘 다 아니면 이 PC (2026.12.04).
 *  전에는 늘 \ 로 이어 macOS 의 /Users/a/Decko 가 \Users\a\Decko 라는 상대 경로가 됐다. 협업 브라우저는 호스트 경로를 받으므로 PC 보다 경로를 먼저 본다 */
export const join = (...p: string[]) => {
	const parts = p.filter(Boolean);
	const head = parts[0] ?? "";
	const unix = /^[A-Za-z]:|\\/.test(head) ? false : head.startsWith("/") || (typeof navigator !== "undefined" && !navigator.userAgent.includes("Windows"));
	const sep = unix ? "/" : "\\";
	return parts.join(sep).replace(/[\\/]+/g, sep);
};

export const b64FromBytes = (u8: Uint8Array) => {
	let s = "";
	for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
	return btoa(s);
};
export const bytesFromB64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
