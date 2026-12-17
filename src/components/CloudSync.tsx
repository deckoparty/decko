import { useEffect, useRef, useState } from "react";
import { api, type CloudDeck, type CloudLibrary, type CloudStatus } from "../lib/api";
import { cloudFeatureEnabled } from "../lib/cloudFeature";
import { freeDir } from "../lib/flows";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";
import { space, syncLimits, syncScope } from "../lib/plan";
import { isMain } from "../lib/windows";

const messages: Record<string, [string, string]> = {
	unavailable: ["이 버전은 아직 클라우드에 연결되지 않았습니다.", "Cloud isn’t configured for this build."],
	unauthorized: ["기본 창의 설정 > Decko 계정에서 로그인하세요.", "Sign in under Settings > Decko account in the main window."],
	account: ["다른 계정에 연결된 덱입니다. 기존 계정으로 로그인하세요.", "Sign in with the account this deck is linked to."],
	offline: ["연결이 끊겼습니다. 이 기기에서는 계속 편집할 수 있습니다.", "Offline. Your local deck is still editable."],
	busy: ["다른 동기화가 끝나면 다시 시도하세요.", "Another sync is in progress."],
	pending: ["저장 중인 변경이 있습니다. 저장이 끝난 뒤 다시 시도하세요.", "Wait for pending edits to finish saving."],
	personal: ["개인 덱의 기본 버전만 연결할 수 있습니다.", "Only a personal deck’s main version can be linked."],
	conflict: ["변경이 겹쳐 두 버전을 모두 보존했습니다. 아래에서 클라우드 사본을 열어 비교하세요.", "Both versions were kept. Open the cloud copy below to compare."],
	quota: ["이전 버전을 포함한 저장 용량이 부족합니다. 요금제에서 사용량을 확인하세요.", "Cloud storage is full, including older versions. Check Plan for usage."],
	history_quota: ["이전 버전을 포함한 보관 한도에 도달했습니다. 이 기기의 파일을 지워도 공간이 늘어나지 않습니다.", "The version history limit has been reached. Deleting local files won’t free server space."],
	local_file_limit: [
		"파일 하나가 16 MiB를 초과해 동기화를 시작하지 않았습니다. 파일은 전송되지 않았고 이 기기의 덱도 그대로입니다.",
		"A file exceeds 16 MiB. No files were sent, and the deck on this device is unchanged.",
	],
	local_index_limit: [
		"덱 설정 파일이 1 MiB를 초과했습니다. 파일은 전송되지 않았고 이 기기의 덱도 그대로입니다.",
		"The deck settings file exceeds 1 MiB. No files were sent, and the deck on this device is unchanged.",
	],
	file_limit: [
		"서버의 파일 크기 제한에 걸려 새 클라우드 버전을 만들지 못했습니다. 일부 파일은 먼저 전송됐을 수 있지만 이 기기의 덱은 그대로입니다.",
		"The server file limit blocked a new cloud version. Some files may already have been sent, but the deck on this device is unchanged.",
	],
	deck_limit: ["이 덱의 크기가 덱당 한도인 1 GB를 초과했습니다.", "The deck exceeds the 1 GB per-deck limit."],
	manifest_limit: ["덱 목록은 파일 2,048개, 목록 크기 1 MiB까지 지원합니다.", "The file manifest is limited to 2,048 entries and 1 MiB."],
	subscription: ["구독이 비활성 상태입니다. 사본은 내려받을 수 있습니다.", "Subscription inactive. You can still download copies."],
	unsupported: ["지원하지 않는 파일이나 인터랙티브 요소가 있습니다.", "This deck contains unsupported files or interactive elements."],
	too_large: ["덱당 1 GB, 파일당 16 MiB, 파일 2,048개까지 지원합니다.", "Limits: 1 GB per deck, 16 MiB per file, 2,048 files."],
	integrity: ["파일 검증에 실패해 적용을 중단했습니다.", "File verification failed. Changes were not applied."],
	destination: ["자료함에 새 폴더를 만들 수 없습니다.", "Couldn’t create a new folder in your library."],
	invalid: ["덱의 파일 구성을 확인할 수 없습니다.", "The deck format couldn’t be verified."],
	limited: ["요청이 많습니다. 잠시 후 다시 시도하세요.", "Too many requests. Try again later."],
	open: ["자료함에 저장했습니다. 자료함에서 직접 열어 주세요.", "Saved. Open the new copy from your library."],
};
const explain = (reason: string, ko: boolean) => messages[reason]?.[ko ? 0 : 1] ??
	(ko ? "동기화를 마치지 못했습니다. 다시 시도하세요." : "Couldn’t finish syncing. Try again.");

// Don't open a second copy over the user's working deck. Every restore lands in
// a fresh directory and window. Linking from another device is a separate action.
export function CloudSync({ onAccount, onPlan, embedded = false, localOnly = false, scope, onUsage }: {
	onAccount: () => void; onPlan?: () => void; embedded?: boolean; localOnly?: boolean; scope?: string;
	onUsage?: (library: CloudLibrary) => void;
}) {
	const dir = useDeck((s) => s.dir || null);
	const title = useDeck((s) => s.deck?.title);
	const editing = useDeck((s) => !!(s.line?.sian || s.running || s.busy));
	const ko = useSettings((s) => s.s.lang === "ko");
	const [local, setLocal] = useState<CloudStatus>();
	const [lib, setLib] = useState<CloudLibrary>();
	const [problem, setProblem] = useState("");
	const [synced, setSynced] = useState(false);
	const [busy, setBusy] = useState(false);
	const generation = useRef(0);
	const working = useRef(false);
	const link = local?.link;

	async function load(id: number, updateUsage = false) {
		const state = await api.cloudStatus(dir);
		if (generation.current !== id) return;
		setLocal(state);
		// A logged-out or offline user must still be able to disconnect a
		// local deck without requesting the previous account's cloud catalog.
		if (localOnly) return;
		if (!state.configured) throw "unavailable";
		const library = await api.cloudLibrary();
		if (generation.current !== id) return;
		if (scope && library.scope !== scope) throw "account";
		setLib(library);
		if (updateUsage) onUsage?.(library);
	}
	async function perform(action?: () => Promise<void>) {
		if (working.current) return;
		working.current = true;
		const id = ++generation.current;
		setBusy(true);
		setProblem("");
		setSynced(false);
		try {
			if (action) await action();
			if (generation.current === id) await load(id, !!action);
		} catch (e) {
			if (generation.current !== id) return;
			// A first PUT may have been interrupted. Re-read its pending link so
			// disconnect and retry are possible even without a network connection.
			if (action) {
				try { await load(id); } catch { if (generation.current === id) setLib(undefined); }
			} else setLib(undefined);
			if (generation.current === id) setProblem(String(e));
		} finally {
			if (generation.current === id) {
				working.current = false;
				setBusy(false);
			}
		}
	}
	useEffect(() => {
		setLib(undefined);
		setLocal(undefined);
		void perform();
		return () => { generation.current++; working.current = false; };
	}, [dir, localOnly]);
	const run = () => perform(async () => {
		if (!lib?.canWrite || !dir || editing) return;
		const result = await api.cloudRun(dir, link ? null : lib.scope);
		if (result.received && useDeck.getState().dir === dir) await useDeck.getState().refreshVersions();
		if (useDeck.getState().dir === dir) setSynced(true);
	});
	const restore = (item: CloudDeck, follow: boolean) => perform(async () => {
		if (!lib || (follow && !lib.canWrite)) return;
		const name = ("Cloud " + item.title).replace(/[. ]+$/, "");
		const dest = await freeDir(name);
		await api.cloudRestore(lib.scope, item.deckId, item.revision, dest, follow);
		try { await api.windowOpen(dest); } catch { throw "open"; }
	});
	const mismatch = !!link && !!lib && lib.scope !== link.scope;
	const success = synced && !busy && !problem && !mismatch;
	const subtitle = !link ? (ko ? "슬라이드와 미디어를 동기화합니다." : "Sync slides and media.")
		: !link.revision ? (ko ? "첫 전송 대기" : "Waiting for first upload")
		: (success ? ko ? "동기화됨" : "Synced" : ko ? "연결됨" : "Linked") + " · v" + link.revision;
	return <section className="cloud" aria-busy={busy}>
		{lib && !embedded && <div className="cloud-line">
			<div className="cloud-item">
				<b>{lib.canWrite ? "Decko Cloud" : ko ? "읽기 전용" : "Read only"}</b>
				<span className="note">{space(lib.usedBytes)}{lib.quotaBytes ? " / " + space(lib.quotaBytes) : ko ? " 보관 중" : " saved"}</span>
			</div>
			{lib.quotaBytes > 0 && <meter className="pl-meter" aria-label={ko ? "저장 공간" : "Storage"} min={0} max={1} value={Math.min(lib.usedBytes / lib.quotaBytes, 1)} aria-valuetext={space(lib.usedBytes) + " / " + space(lib.quotaBytes)} />}
			{onPlan && <button className="ghost" disabled={busy} onClick={onPlan}>{ko ? "요금제" : "Plan"}</button>}
		</div>}
		{dir && (lib || link) && <div className="cloud-line">
			<div className="cloud-item">
				<b>{title || (ko ? "현재 덱" : "Current deck")}</b>
				<span role="status" className={success ? "note ok" : "note"}>{subtitle}</span>
				{!link && !embedded && <>
					<span className="note">{syncLimits(ko)}</span>
					<span className="note">{syncScope(ko)}</span>
				</>}
			</div>
			{link && <button className="link" disabled={busy} onClick={() => perform(() => api.cloudDisconnect(dir))}>
				{ko ? "연결 끊기" : "Disconnect"}</button>}
			{lib?.canWrite && !mismatch && <button className="ghost" disabled={busy || editing} onClick={run}>
				{link ? ko ? "지금 동기화" : "Sync now" : ko ? "이 덱 동기화 켜기" : "Enable sync for this deck"}</button>}
		</div>}
		{(busy || problem || mismatch) && <div className="cloud-message" role="status">
			<span>{busy ? ko ? "처리 중…" : "Working…" : explain(problem || "account", ko)}</span>
			{!busy && problem === "unauthorized" && isMain && <button className="ghost" onClick={onAccount}>{ko ? "계정 설정" : "Account settings"}</button>}
			{!busy && problem && !["unauthorized", "unavailable", "conflict"].includes(problem) &&
				<button className="ghost" onClick={() => perform()}>{ko ? "다시 확인" : "Check again"}</button>}
		</div>}
		{lib && <>
			{(!embedded || dir) && <h4>{ko ? "클라우드에 있는 덱" : "Cloud decks"}</h4>}
			{!lib.decks.length && <p className="note">{ko ? "덱을 열고 동기화를 켜면 다른 기기에서도 열 수 있습니다." : "Open a deck and enable sync to use it on another device."}</p>}
			{lib.decks.map((d) => <div className="cloud-line" key={d.deckId}>
				<div className="cloud-item">
					<b>{d.title}</b>
					<span className="note">v{d.revision} · {new Date(d.updatedAt).toLocaleString(ko ? "ko-KR" : "en", { dateStyle: "medium", timeStyle: "short" })}</span>
				</div>
				<button className={lib.canWrite && d.deckId !== link?.deckId ? "link" : "ghost"} disabled={busy} onClick={() => restore(d, false)}>{ko ? "사본 열기" : "Open copy"}</button>
				{lib.canWrite && d.deckId !== link?.deckId && <button className="ghost" disabled={busy} onClick={() => restore(d, true)}>
					{ko ? "연결해서 열기" : "Open & sync"}</button>}
			</div>)}
		</>}
	</section>;
}

// Never activate synchronization in a browser or on a draft branch. A null
// opt-in cannot create a binding, even if a disconnect races a scheduled tick.
export function useCloudSync(dir: string | null) {
	const head = useDeck((s) => s.versions[0]?.hash);
	const running = useRef(false);
	const lastNotice = useRef("");
	useEffect(() => {
		if (!cloudFeatureEnabled() || !dir) return;
		let live = true;
		const tick = async () => {
			const eligible = () => {
				const s = useDeck.getState();
				return live && !s.running && !s.busy && !s.line?.sian && s.dir === dir;
			};
			if (!eligible() || running.current || navigator.onLine === false) return;
			running.current = true;
			try {
				const status = await api.cloudStatus(dir);
				if (!eligible() || !status.configured || !status.link) return;
				const result = await api.cloudRun(dir, null);
				if (!live) return;
				lastNotice.current = "";
				if (result.received) await useDeck.getState().refreshVersions();
			} catch (e) {
				const reason = String(e);
				const key = dir + ":" + reason;
				if (!live || lastNotice.current === key || ["pending", "busy", "disabled", "offline", "unavailable", "denied"].includes(reason)) return;
				lastNotice.current = key;
				useDeck.getState().notify(explain(reason, useSettings.getState().s.lang === "ko"), "err");
			} finally { running.current = false; }
		};
		const first = setTimeout(tick, 8000);
		const every = setInterval(tick, 120000);
		addEventListener("online", tick);
		return () => {
			live = false;
			clearTimeout(first);
			clearInterval(every);
			removeEventListener("online", tick);
		};
	}, [dir, head]);
}
