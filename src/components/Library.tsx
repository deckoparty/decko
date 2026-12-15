// 처음 화면의 덱 관리 (2026.12.02) — 왼쪽 탐색 · 오른쪽 카드.
//   전에는 「최근 덱」 카드 한 줄뿐이라 덱이 쌓이면 찾기 어려웠고, 카드 메뉴의 내보내기는 Decko 파일 하나였다.
//   왼쪽: 가져오기 · 파일 열기 · 초대 링크(가져오는 일) → 모든 덱 · 즐겨찾기 · 공유 덱 → 폴더 나무.
//   폴더는 앱 안의 분류다 — 디스크의 덱 폴더는 그대로 둔다 (catalog.ts 머리말).
//   끌어 옮기기는 포인터로 한다 — 창에 파일 끌어 놓기(tauri dragDropEnabled)를 켜 두면 HTML 끌기(dragover · drop)가 웹뷰에 오지 않는다 (Workspace 쪽 옮기기와 같은 까닭).
//   고르기: Ctrl · Shift + 누르기, 카드 왼쪽 위 동그라미. 고른 것이 있으면 누르기가 열기 대신 고르기다(사진 앱처럼) · Esc 로 끝낸다.
// 2026.12.03 : 고르면 머리 줄 전체가 고른 것 띠로 바뀐다 — 제목 자리에만 띠를 넣으니 찾기 · 정렬이 아랫줄로 밀려 누른 카드가 손 밑에서 내려갔다.
//   보고 있는 폴더가 곧 만들 곳이다 — 위 주제 칸 밑에 그 경로를 적고, 만들거나 가져온 것을 그 폴더에 넣는다 (flows.ts homeFolder).
//   카드를 정렬이 이미 나눈 차례대로 묶어 머리를 단다 — 최근 사용은 「최근에 연 것 · 그 밖」, 수정한 날짜는 오늘 · 지난 7일 · 지난 30일 · 달.
//   「어제」는 따로 두지 않는다 — 한두 장짜리 묶음이 줄 하나를 통째로 차지해 아래로 길어졌다.
//   폴더 수는 하위 폴더 안의 것까지 센다 · 폴더 타일에 든 수와 마지막으로 고친 때 · 카드의 폴더 표시는 경로 전체.
// 2026.12.03 : 협업 표식 · 분류: 공유는 「누구와」가 궁금한 일이라 「공유」 딱지 대신 사람을 보인다.
//   카드: 지금 공유 중이면 미리보기 위에 「공유 중 · n명」, 아래 줄 끝에 들어와 있는 사람 머리글자. 공유가 끝나면 둘 다 사라진다 (2026.12.04).
//   왼쪽 「공유 덱」은 「내가 공유함」(내 카드 그대로 · 공유 중인 것이 먼저)과 「나와 공유됨」(참여한 곳 · SharedDecks) 두 묶음이다.
//   전에는 참여한 곳만 모여 내가 공유한 덱은 다른 카드와 구별되지 않았다.
// 2026.12.03 : 폴더 아이콘(이모지). 나무 줄의 아이콘 자리에 마우스를 올리면 펼침 단추가 된다(노션). 펼침 단추 자리를 따로 비워 두니
//   하위 폴더가 없는 맨 위 폴더까지 미분류보다 한 칸 들어가 미분류의 하위처럼 보였다. 아이콘은 우클릭 「아이콘 변경」 · 제목 앞 아이콘을 눌러 고른다.
// 2026.12.03 : 휴지통을 앱 안에 둔다 (trash.rs). 왼쪽 맨 아래 「휴지통」에서 복원 · 영구 삭제 · 비우기를 한다.
//   전에는 Windows 휴지통으로 보내 앱에서는 지운 것이 보이지 않았다. 이제 보낼 때 묻지 않고 알림의 「실행 취소」로 되돌린다 (Google 드라이브와 같다).
//   보낼 때 폴더 · 즐겨찾기 · 최근 목록 자리를 함께 맡겨 두고(keep), 복원하면 그 자리로 돌아간다. 카드를 「휴지통」으로 끌어 놓아도 보낸다.
//
//   useLibItems   저장 폴더의 덱 + 최근 · 폴더 · 즐겨찾기에 든 바깥 덱 읽기
//   useBin        앱 휴지통 목록 읽기
//   groups        카드 묶음 머리 — 정렬이 나눈 차례에 붙이는 이름
//   Library       탐색 · 머리(제목 · 찾기 · 정렬 · 고른 것 띠) · 폴더 타일 · 카드 · 끌기 유령
//   useDragMove   포인터 끌기 — 5px 넘게 움직이면 시작, 놓을 자리는 [data-drop], 접힌 폴더 위에 머물면 편다
//   FolderRow     폴더 나무 한 줄 (하위는 스스로 그린다) · FIcon 폴더 아이콘
//   DeckCard      카드 한 장 · DeckThumb 첫 쪽 미리보기
//   TrashCard     휴지통 카드 한 장 (누르면 고르기 · 복원 단추)
import { askIn } from "./AskBox";
import { Fragment, memo, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, deckUrl, type LibItem, type TrashItem, type TrashKeep } from "../lib/api";
import {
	type Catalog, childrenOf, type Folder, flatTree, folderOf, forgetDirs, isStarred, keyOf, knownDirs, moveFolder, newFolder,
	pathOf, place, removeFolder, renameFolder, setFolderIcon, type Sort, star, within,
} from "../lib/catalog";
import { readDeck, writeDeck } from "../lib/deck";
import { setDeckCount } from "../lib/deckCount";
import { maybeSeed } from "../lib/samples";
import { exportDecks, type Fmt, FMTS } from "../lib/exportMany";
import { homeFolder, openAny, useOpening } from "../lib/flows";
import { ask as askFrame, onFrame, SLIDE_SANDBOX } from "../lib/frames";
import { type Key, useT } from "../lib/i18n";
import { useSettings } from "../lib/settings";
import { useDeck } from "../lib/store";
import { bakeHost, bakeWidth, keepLive, liveAsk, putCardShot, takeSlot, useCardShots } from "../lib/thumbs";
import { remote } from "../lib/transport";
import { openWindow } from "../lib/windows";
import { NameFaces, useLiveShare } from "./Collab";
import { below, type MenuItem, openMenu } from "./ContextMenu";
import IconPicker from "./IconPicker";
import SharedDecks from "./SharedDecks";

export type View = { k: "all" } | { k: "starred" } | { k: "shared" } | { k: "trash" } | { k: "folder"; id: string };
const VIEW_KEY = "decko.home.view";
const OPEN_KEY = "decko.home.open";
const readJson = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || "") ?? d; } catch { return d; } };
const writeJson = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const setCatalog = (fn: (c: Catalog) => Catalog) => useSettings.getState().set((s) => ({ ...s, catalog: fn(s.catalog) }));
const titleOf = (it: { dir: string; deck: any }): string => it.deck?.title || it.dir.split(/[\\/]/).pop()!;

/** 마지막으로 읽은 목록 — 처음 화면에 돌아오면 이것부터 보이고 뒤에서 새로 읽는다 */
let lastLib: { items: LibItem[]; inLib: Set<string> } | null = null;

/** 저장 폴더의 덱 + 그 밖에서 최근에 열었거나 폴더 · 즐겨찾기에 넣은 덱. items 가 null 이면 아직 읽는 중.
 *  폴더 · 즐겨찾기가 바뀌어도 다시 읽지 않는다 — 넣을 수 있는 덱은 이미 목록에 있는 덱뿐이고, 별표 하나에 저장 폴더 전체를 다시 읽지 않게 */
export function useLibItems() {
	// 설정 전체가 아니라 쓰는 칸만 — 다른 설정을 고칠 때마다 처음 화면 전체가 다시 그려지지 않게
	const library = useSettings((x) => x.s.library);
	const recent = useSettings((x) => x.s.recent);
	// 지난번 목록부터 보인다. 덱을 닫고 돌아올 때마다 빈 카드 자리에서 다시 채워지며 화면이 출렁이지 않게 (2026.12.03)
	const [items, setItems] = useState<LibItem[] | null>(lastLib?.items ?? null);
	// 저장 폴더 안의 덱 — 폴더를 읽어 늘 다시 뜨므로 「목록에서 제거」를 주지 않는다 (치우려면 휴지통)
	const [inLib, setInLib] = useState<Set<string>>(lastLib?.inLib ?? new Set());
	const [tick, setTick] = useState(0);
	useEffect(() => {
		let on = true;
		(async () => {
			const show = async (list: { dir: string; deck: unknown; modified: number }[]) => {
				const seen = new Set(list.map((l) => keyOf(l.dir)));
				const dirs: string[] = [];
				for (const d of [...recent, ...knownDirs(useSettings.getState().s.catalog)]) {
					if (seen.has(keyOf(d))) continue;
					seen.add(keyOf(d));
					dirs.push(d);
				}
				// 저장 폴더 밖 덱은 함께 읽는다 (하나씩 기다리면 덱 수만큼 늦었다)
				const read = await Promise.all(dirs.map((d) => api.readText(d, "deck.json").then((t) => ({ dir: d, deck: JSON.parse(t), modified: 0 }) as LibItem, () => null)));
				const extra = read.filter((x): x is LibItem => !!x);
				if (!on) return;
				lastLib = { items: [...list, ...extra], inLib: new Set(list.map((l) => keyOf(l.dir))) };
				setInLib(lastLib.inLib);
				setItems(lastLib.items);
				setDeckCount(lastLib.items.length);
			};
			let lib = await api.library(library).catch(() => []);
			// 있는 목록을 먼저 보여 준다. 샘플을 까는 동안 처음 화면이 빈 채로 기다리지 않게
			await show(lib);
			// 처음 설치면 샘플 덱을 깔고 다시 읽는다 (samples.ts)
			if (!on || remote || !await maybeSeed(lib.length)) return;
			lib = await api.library(library).catch(() => []);
			await show(lib);
		})();
		return () => { on = false; };
	}, [library, recent, tick]);
	const reload = useCallback(() => setTick((n) => n + 1), []);
	return { items, inLib, reload };
}

/** 앱 휴지통 목록: 지운 때 최근 것부터. 다른 창이 보낸 것도 보이게 휴지통을 열 때마다 다시 읽는다 */
function useBin(looking: boolean) {
	const [bin, setBin] = useState<TrashItem[] | null>(null);
	const [tick, setTick] = useState(0);
	useEffect(() => {
		let on = true;
		api.trashList().then((x) => on && setBin(x), () => on && setBin([]));
		return () => { on = false; };
	}, [tick, looking]);
	const reload = useCallback(() => setTick((n) => n + 1), []);
	return { bin, reloadBin: reload };
}

/** 정렬 — 최근 사용은 최근 목록 차례, 그 밖은 고친 때. 이름은 사람이 붙인 번호가 숫자 차례로 */
function sorted(list: LibItem[], sort: Sort, recent: string[]) {
	const rank = (d: string) => { const i = recent.findIndex((r) => keyOf(r) === keyOf(d)); return i < 0 ? 999 : i; };
	const by = sort === "name" ? (a: LibItem, b: LibItem) => titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true })
		: sort === "modified" ? (a: LibItem, b: LibItem) => b.modified - a.modified
		: (a: LibItem, b: LibItem) => rank(a.dir) - rank(b.dir) || b.modified - a.modified;
	return [...list].sort(by);
}

/** 「방금 · 3시간 전 · 어제 · 3일 전」 — 일주일이 넘으면 날짜 */
function ago(ms: number, lang: string) {
	if (!ms) return "";
	const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
	const min = Math.round((Date.now() - ms) / 60000);
	if (min < 1) return rtf.format(0, "second");
	if (min < 60) return rtf.format(-min, "minute");
	if (min < 60 * 24) return rtf.format(-Math.round(min / 60), "hour");
	const day = Math.round(min / 1440);
	return day <= 7 ? rtf.format(-day, "day") : new Date(ms).toLocaleDateString(lang);
}

const SORT_LABEL: Record<Sort, Key> = { opened: "sortOpened", modified: "sortModified", name: "sortName" };

/** 카드 묶음 머리 — 정렬이 이미 나눈 차례에 이름을 붙인다. 묶음이 하나뿐이거나 이름순이면 null (머리 없이 깐다).
 *  돌려주는 배열은 카드마다 그 자리에서 새 묶음이 시작하면 [이름, 수], 아니면 null */
function groups(list: LibItem[], sort: Sort, recent: string[], lang: string, t: (k: Key) => string): ([string, number] | null)[] | null {
	if (sort === "name" || list.length < 2) return null;
	const rec = new Set(recent.map(keyOf));
	const day0 = new Date().setHours(0, 0, 0, 0);
	const label = (it: LibItem) => {
		if (sort === "opened") return rec.has(keyOf(it.dir)) ? t("grpOpened") : t("grpOther");
		const ms = it.modified;
		if (!ms) return t("grpUnknown");
		if (ms >= day0) return t("grpToday");
		if (ms >= day0 - 7 * 86400000) return t("grpWeek");
		if (ms >= day0 - 30 * 86400000) return t("grpMonth");
		return new Date(ms).toLocaleDateString(lang, { year: "numeric", month: "long" });
	};
	const ls = list.map(label);
	const out = ls.map((g, i) => (i && ls[i - 1] === g ? null : ([g, 0] as [string, number])));
	let head = 0;
	ls.forEach((_, i) => { if (out[i]) head = i; out[head]![1]++; });
	return out.filter(Boolean).length > 1 ? out : null;
}

type Payload = { k: "decks"; dirs: string[]; label: string } | { k: "folder"; id: string; label: string };

/** top 은 보고 있는 폴더의 경로(「경영 보고 › 2026」 · 폴더가 아니면 빈 글)를 받아 위 칸을 그린다 — 새로 만들 곳을 주제 칸 곁에 적는다 */
export default function Library({ items, inLib, reload, top, side, foot }: { items: LibItem[] | null; inLib: Set<string>; reload: () => void; top: (into: string) => ReactNode; side: ReactNode; foot?: ReactNode }) {
	const t = useT();
	const c = useSettings((x) => x.s.catalog);
	const recent = useSettings((x) => x.s.recent);
	const shared = useSettings((x) => x.s.shared.length);
	const lang = useSettings((x) => x.s.lang);
	const library = useSettings((x) => x.s.library);
	const busy = useDeck((x) => x.busy);
	// 2026.12.04 : 「미분류」 보기를 걷었다 — 지난번에 그 보기로 닫았으면 모든 덱으로 연다
	const [view, setViewRaw] = useState<View>(() => { const x = readJson<View>(VIEW_KEY, { k: "all" }); return (x.k as string) === "unfiled" ? { k: "all" } : x; });
	const [open, setOpen] = useState<Set<string>>(() => new Set(readJson<string[]>(OPEN_KEY, [])));
	const [q, setQ] = useState("");
	const [sel, setSel] = useState<Set<string>>(new Set());
	const anchor = useRef<string | null>(null);
	const [renaming, setRenaming] = useState<string | null>(null);
	const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
	const [iconFor, setIconFor] = useState<{ id: string; at: { x: number; y: number; top?: number } } | null>(null);
	// 보기를 옮기면 아이콘 창을 닫는다. 창은 그 자리의 아이콘 밑에 떠 있어, 남으면 다른 폴더 제목 밑에서 앞 폴더의 아이콘을 바꾼다
	useEffect(() => setIconFor(null), [view]);
	const search = useRef<HTMLInputElement>(null);

	// 공유: 지금 공유하는 덱(앱에 하나) · 이 PC 에서 공유한 적 있는 덱 수. 목록을 읽기 전에는 기록 수로 (왼쪽 항목이 깜빡이지 않게)
	const live = useLiveShare();
	const isLive = (dir: string) => !!live && keyOf(live.dir) === keyOf(dir);
	// 「공유 덱 › 내가 공유함」은 지금 공유 중인 덱만 (2026.12.03 · 사용자: 공유를 닫은 덱이 공유 덱에 남아 있었다).
	const hostedN = items ? items.filter((it) => isLive(it.dir)).length : live ? 1 : 0;
	// 지운 폴더 · 공유가 없어진 공유 보기는 모든 덱으로
	const v: View = view.k === "folder" && !c.folders.some((f) => f.id === view.id) ? { k: "all" } : view.k === "shared" && !shared && !hostedN ? { k: "all" } : view;
	const toggleOpen = (id: string, on?: boolean) => setOpen((o) => {
		const n = new Set(o);
		if (on ?? !n.has(id)) n.add(id); else n.delete(id);
		writeJson(OPEN_KEY, [...n]);
		return n;
	});
	const setView = (x: View) => {
		setViewRaw(x); writeJson(VIEW_KEY, x); setSel(new Set()); setQ("");
		// 연 폴더가 나무에서도 보이게 위 폴더들과 그 폴더를 편다 — 타일 · 경로로 들어가면 나무의 어디인지 놓쳤다
		if (x.k === "folder") for (const f of pathOf(c, x.id)) if (childrenOf(c, f.id).length) toggleOpen(f.id, true);
	};
	// 여기서 만들거나 가져온 덱이 들어갈 폴더 (flows.ts) — 처음 화면을 떠나면 비운다
	const into = v.k === "folder" ? v.id : null;
	useEffect(() => { homeFolder.id = into; return () => { homeFolder.id = null; }; }, [into]);
	const pathName = (id: string) => pathOf(c, id).map((f) => f.name).join(" › ");
	const inBin = v.k === "trash";
	const { bin, reloadBin } = useBin(inBin);

	// 덱마다 든 폴더 · 폴더마다 덱 수 — 지금 있는 덱만 센다(지운 덱이 숫자에 남지 않게)
	const where = useMemo(() => new Map((items ?? []).map((it) => [keyOf(it.dir), folderOf(c, it.dir)])), [items, c]);
	const counts = useMemo(() => {
		const m = new Map<string | null, number>();
		for (const f of where.values()) m.set(f, (m.get(f) || 0) + 1);
		return m;
	}, [where]);
	// 나무 · 타일의 수는 하위 폴더 안의 것까지 — 「경영 보고 1」인데 열면 하위 폴더에 더 있어 헷갈렸다. 마지막으로 고친 때도 함께 (타일)
	const deep = useMemo(() => {
		const n = new Map<string | null, number>([[null, counts.get(null) || 0]]);
		const last = new Map<string, number>();
		for (const it of items ?? []) {
			for (const f of pathOf(c, where.get(keyOf(it.dir)) ?? null)) {
				n.set(f.id, (n.get(f.id) || 0) + 1);
				last.set(f.id, Math.max(last.get(f.id) || 0, it.modified));
			}
		}
		return { n, last };
	}, [items, where, counts, c]);
	const starredN = (items ?? []).filter((it) => isStarred(c, it.dir)).length;

	const inView = (it: LibItem) => {
		const f = where.get(keyOf(it.dir)) ?? null;
		if (v.k === "trash") return false;
		if (v.k === "starred") return isStarred(c, it.dir);
		if (v.k === "folder") return f === v.id;
		if (v.k === "shared") return isLive(it.dir);
		return true;
	};
	const needle = q.trim().toLowerCase();
	const filtered = items ? items.filter((it) => inView(it) && (!needle || titleOf(it).toLowerCase().includes(needle))) : null;
	// 내가 공유함은 지금 공유 중인 덱뿐이라 정렬 고르기는 이 보기에 없다
	const shown = !filtered ? null
		: v.k === "shared" ? filtered
		: sorted(filtered, c.sort, recent);
	const subfolders = v.k === "folder" ? childrenOf(c, v.id) : [];
	const picked = (shown ?? []).filter((it) => sel.has(keyOf(it.dir)));
	// 공유 보기는 묶음 머리가 곧 「내가 공유함」: 나와 공유됨(아래)과 나란히 읽히게 하나뿐이어도 단다
	const heads = !shown ? null
		: v.k === "shared" ? shown.map((_, i) => (i ? null : ([t("sharedMine"), shown.length] as [string, number])))
		: groups(shown, c.sort, recent, lang, t);
	// 휴지통 보기: 고르기는 같은 sel 을 쓰되 열쇠가 휴지통 id 다
	const binShown = bin ? bin.filter((x) => !needle || titleOf(x).toLowerCase().includes(needle)) : null;
	const binPicked = inBin ? (binShown ?? []).filter((x) => sel.has(x.id)) : [];
	const keys = inBin ? (binShown ?? []).map((x) => x.id) : (shown ?? []).map((x) => keyOf(x.dir));

	// ── 옮기기 · 즐겨찾기 — 알림에 「실행 취소」를 단다. 끌어 놓기는 손이 미끄러지기 쉽다
	const withUndo = (before: Catalog, msg: string) => useDeck.getState().notify(msg, "ok", { action: { label: t("undo"), run: () => setCatalog(() => before) }, sticky: false });
	const folderName = (id: string) => c.folders.find((f) => f.id === id)?.name ?? "";
	const moveDecks = (dirs: string[], to: string | null) => {
		const before = c;
		if (dirs.every((d) => folderOf(c, d) === to)) return;
		setCatalog((x) => place(x, dirs, to));
		const one = dirs.length === 1;
		withUndo(before, (to ? t(one ? "movedTo1" : "movedTo").replace("{name}", folderName(to)) : t(one ? "movedOut1" : "movedOut")).replace("{n}", String(dirs.length)));
	};
	const starDecks = (dirs: string[], on: boolean) => {
		const before = c;
		setCatalog((x) => star(x, dirs, on));
		if (dirs.length > 1 || !on) withUndo(before, (on ? t("starredN") : t("unstarredN")).replace("{n}", String(dirs.length)));
	};
	const addFolder = (parent: string | null) => {
		const before = new Set(c.folders.map((f) => f.id));
		setCatalog((x) => newFolder(x, parent, t("folderNew")));
		const made = useSettings.getState().s.catalog.folders.find((f) => !before.has(f.id));
		if (!made) return;
		if (parent) toggleOpen(parent, true);
		setRenamingFolder(made.id);
	};
	const dropFolder = async (id: string) => {
		const f = c.folders.find((x) => x.id === id);
		if (!f) return;
		const n = counts.get(id) || 0;
		const kids = childrenOf(c, id).length;
		const ask = f.parent ? t("folderDeleteAsk").replace("{up}", folderName(f.parent)) : t("folderDeleteAskTop");
		if ((n || kids) && (await askIn(t("folderDelete"), ask.replace("{name}", f.name).replace("{n}", String(n)), [{ id: "ok", label: t("folderDelete"), primary: true }], t("cancel"))) !== "ok") return;
		setCatalog((x) => removeFolder(x, id));
	};

	// ── 휴지통 · 이름 바꾸기 · 목록에서 제거
	const forgetRecent = (dirs: string[]) => {
		const ks = new Set(dirs.map(keyOf));
		useSettings.getState().set((s) => ({ ...s, recent: s.recent.filter((d) => !ks.has(keyOf(d))) }));
	};
	// 앱 휴지통으로: 묻지 않고 보내고 알림의 「실행 취소」로 되돌린다. 하나가 실패해도 나머지는 보내고, 실패한 것만 모아 알린다.
	// 다른 창에서 열린 덱은 보내지 않는다: 그 창이 쥔 폴더가 발밑에서 사라진다
	const trash = async (list: LibItem[]) => {
		if (!list.length) return;
		const now = useSettings.getState().s;
		const gone: TrashItem[] = [];
		const fail: string[] = [];
		for (const it of list) {
			if (await api.windowHolder(it.dir).catch(() => null)) { fail.push(titleOf(it) + ": " + t("deckTrashHeld")); continue; }
			const r = now.recent.findIndex((d) => keyOf(d) === keyOf(it.dir));
			const keep: TrashKeep = { folder: folderOf(now.catalog, it.dir), starred: isStarred(now.catalog, it.dir), ...(r >= 0 ? { recent: r } : {}) };
			try { gone.push(await api.trashDeck(it.dir, keep)); } catch (e) { fail.push(titleOf(it) + ": " + String(e)); }
		}
		if (gone.length) {
			const dirs = gone.map((x) => x.dir);
			forgetRecent(dirs);
			setCatalog((x) => forgetDirs(x, dirs));
			setSel(new Set());
			reload();
			reloadBin();
		}
		const { notify } = useDeck.getState();
		if (fail.length) notify(fail.join("\n"), "err");
		else notify(gone.length > 1 ? t("deckTrashedMany").replace("{n}", String(gone.length)) : t("deckTrashed"), "ok", { action: { label: t("undo"), run: () => void restore(gone, true) }, sticky: false });
	};
	// 원래 자리로: 맡겨 둔 폴더(아직 있으면) · 즐겨찾기 · 최근 목록 자리까지. quiet 는 실행 취소(카드가 제자리에 돌아오니 「열기」를 달지 않는다)
	const restore = async (list: TrashItem[], quiet = false) => {
		const back: { dir: string; was: TrashItem }[] = [];
		const fail: string[] = [];
		for (const it of list) {
			try { back.push({ dir: await api.trashRestore(it.id, library), was: it }); } catch (e) { fail.push(titleOf(it) + ": " + String(e)); }
		}
		const st = useSettings.getState();
		st.set((s) => {
			let cat = s.catalog;
			let rec = [...s.recent];
			for (const { dir, was } of back) {
				const k = was.keep;
				if (k?.folder && cat.folders.some((f) => f.id === k.folder)) cat = place(cat, [dir], k.folder);
				if (k?.starred) cat = star(cat, [dir], true);
				if (typeof k?.recent === "number" && !rec.some((d) => keyOf(d) === keyOf(dir))) rec.splice(Math.min(k.recent, rec.length), 0, dir);
			}
			return { ...s, catalog: cat, recent: rec.slice(0, 12) };
		});
		setSel(new Set());
		reload();
		reloadBin();
		const { notify } = useDeck.getState();
		if (fail.length) return notify(fail.join("\n"), "err");
		// 같은 이름이 생겼거나 원래 드라이브가 없어 다른 자리로 돌아갔으면 어디인지 알린다
		const moved = back.filter((b) => keyOf(b.dir) !== keyOf(b.was.dir));
		if (moved.length) return notify(t("trashRestoredTo").replace("{path}", moved.map((b) => b.dir).join("\n")), "ok", { sticky: false });
		const one = back.length === 1 ? back[0].dir : null;
		notify(back.length > 1 ? t("trashRestoredMany").replace("{n}", String(back.length)) : t("trashRestored"), "ok",
			one && !quiet ? { action: { label: t("open"), run: () => openAny(one) }, sticky: false } : { sticky: false });
	};
	// 영구 삭제: 되살릴 수 없으니 여럿이어도 한 번 묻는다. all 은 「휴지통 비우기」
	const purge = async (list: TrashItem[], all = false) => {
		if (!list.length) return;
		const msg = all ? t("trashEmptyAsk").replace("{n}", String(list.length))
			: list.length === 1 ? t("trashPurgeAsk").replace("{name}", titleOf(list[0])) : t("trashPurgeManyAsk").replace("{n}", String(list.length));
		const label = all ? t("trashEmptyAll") : t("trashPurge");
		// 2026.12.04 : Windows 메시지 창 대신 앱 안 상자(AskBox)로 묻는다 (사용자). 되살릴 수 없어 단추를 붉게
		if ((await askIn(label, msg, [{ id: "ok", label, danger: true }], t("cancel"))) !== "ok") return;
		let n = 0;
		const fail: string[] = [];
		for (const it of list) {
			try { await api.trashPurge(it.id); n++; } catch (e) { fail.push(titleOf(it) + ": " + String(e)); }
		}
		setSel(new Set());
		reloadBin();
		const { notify } = useDeck.getState();
		if (fail.length) notify(fail.join("\n"), "err");
		else notify(n > 1 ? t("trashPurgedMany").replace("{n}", String(n)) : t("trashPurged"));
	};
	// 저장 폴더 밖의 덱을 목록에서만 뺀다 — 파일은 둔다. 저장 폴더 안의 것은 폴더를 읽어 늘 다시 뜨므로 대상이 아니다
	const forget = (dirs: string[]) => {
		const out = dirs.filter((d) => !inLib.has(keyOf(d)));
		if (!out.length) return;
		forgetRecent(out);
		setCatalog((x) => forgetDirs(x, out));
		setSel(new Set());
	};
	const rename = async (dir: string, title: string) => {
		setRenaming(null);
		try {
			const d = await readDeck(dir);
			if (!title || title === d.title) return;
			await writeDeck(dir, { ...d, title });
			reload();
		} catch (e) { useDeck.getState().notify(String(e), "err"); }
	};

	// ── 메뉴
	const moveItems = (dirs: string[]): MenuItem[] => {
		const cur = dirs.length === 1 ? folderOf(c, dirs[0]) : undefined;
		return [
			{ label: t("libUnfiled"), checked: cur === null, run: () => moveDecks(dirs, null) },
			...(c.folders.length ? ["-" as const] : []),
			...flatTree(c).map(({ f, depth }) => ({ label: " ".repeat(depth) + (f.icon ? f.icon + " " : "") + f.name, checked: cur === f.id, run: () => moveDecks(dirs, f.id) })),
			"-",
			{ label: t("folderNew") + "…", run: () => {
				const before = new Set(c.folders.map((f) => f.id));
				setCatalog((x) => newFolder(x, null, t("folderNew")));
				const made = useSettings.getState().s.catalog.folders.find((f) => !before.has(f.id));
				if (made) { setCatalog((x) => place(x, dirs, made.id)); setRenamingFolder(made.id); }
			} },
		];
	};
	const exportItems = (list: LibItem[]): MenuItem[] => FMTS.map((f) => ({
		label: t(f.label),
		kbd: "." + f.ext,
		run: () => void exportDecks(list.map((it) => ({ dir: it.dir, title: titleOf(it) })), f.k as Fmt),
	}));
	const manyMenu = (list: LibItem[]): MenuItem[] => {
		const dirs = list.map((x) => x.dir);
		const allStarred = list.every((it) => isStarred(c, it.dir));
		return [
			{ label: allStarred ? t("starRemove") : t("starAdd"), run: () => starDecks(dirs, !allStarred) },
			{ label: t("moveTo"), sub: moveItems(dirs) },
			{ label: t("export"), sub: exportItems(list) },
			"-",
			...(list.some((it) => !inLib.has(keyOf(it.dir))) ? [{ label: t("deckForget"), run: () => forget(dirs) }] : []),
			{ label: t("deckTrash"), danger: true, run: () => void trash(list) },
		];
	};
	const deckMenu = (e: React.MouseEvent | MouseEvent, it: LibItem) => {
		// 고른 것 가운데 하나를 눌렀으면 고른 것 모두에 — 탐색기와 같다
		if (sel.has(keyOf(it.dir)) && picked.length > 1) return openMenu(e, manyMenu(picked));
		const on = isStarred(c, it.dir);
		openMenu(e, [
			{ label: t("open"), run: () => openAny(it.dir) },
			{ label: t("winNewHome"), run: () => openWindow(it.dir) },
			{ label: t("deckRename"), kbd: "F2", run: () => setRenaming(it.dir) },
			// Ctrl+누르기 · 동그라미를 모르는 사람의 길 — 하나를 고르면 그 뒤로는 누르기가 고르기다
			{ label: t("deckSelect"), run: () => { anchor.current = keyOf(it.dir); setSel(new Set([keyOf(it.dir)])); } },
			"-",
			{ label: on ? t("starRemove") : t("starAdd"), run: () => starDecks([it.dir], !on) },
			{ label: t("moveTo"), sub: moveItems([it.dir]) },
			{ label: t("export"), sub: exportItems([it]) },
			{ label: t("deckReveal"), run: () => api.reveal(it.dir) },
			"-",
			...(inLib.has(keyOf(it.dir)) ? [] : [{ label: t("deckForget"), run: () => forget([it.dir]) }]),
			{ label: t("deckTrash"), danger: true, run: () => void trash([it]) },
		]);
	};
	/** 아이콘 창은 누른 줄 · 타일 · 제목의 아이콘 바로 밑에 연다. 「⋯」 단추로 연 메뉴는 그 단추 밑 */
	const pickIcon = (id: string, from?: Element | null) => {
		const r = from?.closest("[role=treeitem], .folder-tile, .lib-crumb")?.querySelector(".ico")?.getBoundingClientRect();
		const b = from?.getBoundingClientRect();
		setIconFor({ id, at: r ? { x: r.left - 6, y: r.bottom + 6, top: r.top } : { x: b?.left ?? 200, y: (b?.bottom ?? 200) + 4, top: b?.top } });
	};
	const folderMenu = (e: React.MouseEvent | MouseEvent, id: string) => {
		const from = e.target instanceof Element ? e.target : null;
		openMenu(e, [
			{ label: t("open"), run: () => setView({ k: "folder", id }) },
			{ label: t("folderNewSub"), run: () => addFolder(id) },
			{ label: t("folderRename"), kbd: "F2", run: () => setRenamingFolder(id) },
			{ label: t("iconPick") + "…", run: () => pickIcon(id, from) },
			"-",
			{ label: t("folderDelete"), danger: true, run: () => void dropFolder(id) },
		]);
	};
	// 휴지통 카드: 고른 것 가운데 하나를 눌렀으면 고른 것 모두에
	const binMenu = (e: React.MouseEvent | MouseEvent, it: TrashItem) => {
		const list = sel.has(it.id) && binPicked.length > 1 ? binPicked : [it];
		openMenu(e, [
			{ label: t("trashRestore"), run: () => void restore(list) },
			"-",
			{ label: t("trashPurge"), danger: true, run: () => void purge(list) },
		]);
	};

	// ── 고르기
	// k 는 카드 열쇠: 덱은 keyOf(경로), 휴지통은 휴지통 id
	const pick = (e: React.MouseEvent, k: string) => {
		if (e.shiftKey && anchor.current) {
			const [a, b] = [keys.indexOf(anchor.current), keys.indexOf(k)].sort((x, y) => x - y);
			if (a >= 0) { setSel(new Set([...sel, ...keys.slice(a, b + 1)])); return; }
		}
		const n = new Set(sel);
		if (n.has(k)) n.delete(k); else n.add(k);
		anchor.current = k;
		setSel(n);
	};

	// ── 끌기
	const accept = (p: Payload, to: string) => {
		if (p.k === "folder") return to === "top" ? !!c.folders.find((f) => f.id === p.id)?.parent : to.startsWith("f:") && !within(c, to.slice(2), p.id) && c.folders.find((f) => f.id === p.id)?.parent !== to.slice(2);
		if (to === "starred") return p.dirs.some((d) => !isStarred(c, d));
		if (to === "trash") return true;
		const f = to === "top" ? null : to.slice(2);
		return p.dirs.some((d) => folderOf(c, d) !== f);
	};
	const drop = (p: Payload, to: string) => {
		if (p.k === "folder") {
			const before = c;
			setCatalog((x) => moveFolder(x, p.id, to === "top" ? null : to.slice(2)));
			withUndo(before, t("folderMoved").replace("{name}", p.label));
			if (to !== "top") toggleOpen(to.slice(2), true);
			return;
		}
		if (to === "starred") return starDecks(p.dirs, true);
		if (to === "trash") { const ks = new Set(p.dirs.map(keyOf)); return void trash((items ?? []).filter((it) => ks.has(keyOf(it.dir)))); }
		moveDecks(p.dirs, to === "top" ? null : to.slice(2));
	};
	const { drag, begin, moved, ghost } = useDragMove(accept, drop, (id) => toggleOpen(id, true));
	const lifting = drag?.p.k === "decks" ? new Set(drag.p.dirs.map(keyOf)) : null;
	const deckPayload = (it: LibItem): Payload => {
		const k = keyOf(it.dir);
		const list = sel.has(k) ? picked : [it];
		return { k: "decks", dirs: list.map((x) => x.dir), label: titleOf(list[0] ?? it) };
	};

	// Esc 고르기 끝 · Ctrl+A 모두 고르기 · Delete 휴지통(휴지통 보기에서는 영구 삭제) · Ctrl+F 찾기: 입력칸 안에서는 그 칸의 일이다
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			const typing = (e.target as Element).closest?.("input, textarea, [contenteditable]");
			// 처음 설정 · 설정 같은 대화 상자가 떠 있으면 그 뒤의 목록을 건드리지 않는다. Ctrl+A · Delete 로 가려진 덱을 모두 휴지통에 넣을 수 있었다 (2026.12.04)
			if (document.querySelector('[aria-modal="true"]')) return;
			if (e.ctrlKey && e.key.toLowerCase() === "f") { e.preventDefault(); search.current?.focus(); return; }
			if (typing || drag) return;
			if (e.key === "Escape" && sel.size) { e.preventDefault(); setSel(new Set()); }
			else if (e.ctrlKey && e.key.toLowerCase() === "a" && keys.length) { e.preventDefault(); setSel(new Set(keys)); }
			else if (e.key === "Delete" && binPicked.length) { e.preventDefault(); void purge(binPicked); }
			else if (e.key === "Delete" && picked.length) { e.preventDefault(); void trash(picked); }
		};
		addEventListener("keydown", k);
		return () => removeEventListener("keydown", k);
	});

	const nav = (x: View, label: string, icon: ReactNode, n: number | string, drop?: string, extra?: ReactNode) => {
		const on = v.k === x.k && (x.k !== "folder" || (v.k === "folder" && v.id === x.id));
		return (
			<button className={"nav-item" + (on ? " on" : "") + (drop && drag?.over === drop ? " over" : "")} data-drop={drop} aria-current={on ? "page" : undefined}
				onClick={() => { if (!moved.current) setView(x); }}>
				{icon}<span className="nm">{label}</span>{extra}<span className="c">{n || ""}</span>
			</button>
		);
	};
	const crumbs = v.k === "folder" ? pathOf(c, v.id) : [];
	const title = v.k === "all" ? t("libAll") : v.k === "starred" ? t("libStarred") : v.k === "shared" ? t("sharedDecks") : v.k === "trash" ? t("libTrash") : "";
	const empty = needle ? t("searchEmpty").replace("{q}", q.trim())
		: v.k === "starred" ? t("starredEmpty") : v.k === "trash" ? t("trashEmpty") : v.k === "folder" ? (subfolders.length ? "" : t("folderEmpty")) : v.k === "shared" ? "" : t("decksEmpty");
	// 휴지통 카드의 미리보기 · 원래 자리: 목록을 다시 읽을 때만 새로 만든다 (DeckThumb 은 item 이 같으면 다시 그리지 않는다)
	const binThumb = useMemo(() => new Map((bin ?? []).map((x) => [x.id, { dir: x.path, deck: x.deck, modified: x.at } as LibItem])), [bin]);
	const fromOf = (it: TrashItem) => (it.keep?.folder && c.folders.some((f) => f.id === it.keep!.folder) ? pathName(it.keep.folder) : "");

	return (
		<div className={"lib" + (drag ? " dragging" : "")}>
			<nav className="lib-side" aria-label={t("libFolders")}>
				<div className="side-acts">{side}</div>
				<div className="side-nav">
					{nav({ k: "all" }, t("libAll"), <Ico d={ICON.all} />, items?.length ?? "")}
					{nav({ k: "starred" }, t("libStarred"), <Ico d={ICON.star} />, starredN, "starred")}
					{/* 지금 공유 중이면 점: 처음 화면에 있는 동안에도 공유는 켜져 있고 팀원은 기다린다 */}
					{(shared > 0 || hostedN > 0) && nav({ k: "shared" }, t("sharedDecks"), <Ico d={ICON.shared} />, shared + hostedN, undefined,
						live && <span className="live-dot" role="img" aria-label={t("shareLive")} title={t("shareLive")} />)}
				</div>
				<div className={"side-sec" + (drag?.over === "top" ? " over" : "")} data-drop="top">
					<span>{t("libFolders")}</span>
					<button className="add" onClick={() => addFolder(null)} aria-label={t("folderNew")} title={t("folderNew")}><Ico d={ICON.plus} /></button>
				</div>
				<div className="side-tree" role="tree" aria-label={t("libFolders")} onContextMenu={(e) => openMenu(e, [{ label: t("folderNew"), run: () => addFolder(null) }])}>
					{/* 2026.12.04 : 「미분류」 줄을 걷었다(사용자: 폴더를 만들면 미분류가 생기는 게 거슬린다). 덱을 폴더 밖으로 꺼내려면
					    「폴더」 머리에 끌어 놓거나 「이동 › 폴더 없음」을 고른다 */}
					{childrenOf(c, null).map((f) => (
						<FolderRow key={f.id} id={f.id} depth={0} c={c} v={v} open={open} counts={deep.n} over={drag?.over ?? null} lifting={drag?.p.k === "folder" ? drag.p.id : null}
							renaming={renamingFolder} onRenamed={(id, name) => { setRenamingFolder(null); setCatalog((x) => renameFolder(x, id, name)); }}
							onPick={(id) => { if (!moved.current) setView({ k: "folder", id }); }} onToggle={toggleOpen} onMenu={folderMenu}
							onRename={setRenamingFolder} onDrag={(e, id) => begin(e, () => ({ k: "folder", id, label: folderName(id) }))} />
					))}
					{!c.folders.length && <button className="side-tip" onClick={() => addFolder(null)}>{t("folderTip")}</button>}
				</div>
				{/* 맨 아래: 카드를 끌어 놓으면 보낸다 */}
				<div className="side-foot">
					{foot}
					{nav({ k: "trash" }, t("libTrash"), <Ico d={ICON.trash} />, bin?.length ?? "", "trash")}
				</div>
			</nav>
			<div className="lib-main">
				{top(into ? pathName(into) : "")}
				<section className="home-decks" aria-label={title || crumbs.map((f) => f.name).join(" / ")}>
					<div className="lib-head">
						{binPicked.length ? (
							<div className="sel-bar" role="toolbar" aria-label={t("selN").replace("{n}", String(binPicked.length))}>
								<button className="x" onClick={() => setSel(new Set())} aria-label={t("selClear")} title={`${t("selClear")} (Esc)`}>×</button>
								<b>{t("selN").replace("{n}", String(binPicked.length))}</b>
								<button onClick={() => void restore(binPicked)}><Ico d={ICON.restore} />{t("trashRestore")}</button>
								<button className="danger" onClick={() => void purge(binPicked)} title={`${t("trashPurge")} (Delete)`}>{t("trashPurge")}</button>
								{binShown && binPicked.length < binShown.length && (
									<button className="all" onClick={() => setSel(new Set(keys))} title={`${t("selAll")} (Ctrl+A)`}>{t("selAll")}</button>
								)}
							</div>
						) : picked.length ? (
							<div className="sel-bar" role="toolbar" aria-label={t("selN").replace("{n}", String(picked.length))}>
								<button className="x" onClick={() => setSel(new Set())} aria-label={t("selClear")} title={`${t("selClear")} (Esc)`}>×</button>
								<b>{t("selN").replace("{n}", String(picked.length))}</b>
								<button onClick={(e) => openMenu(below(e.currentTarget), moveItems(picked.map((x) => x.dir)))}><Ico d={ICON.folder} />{t("moveTo")}</button>
								<button onClick={() => starDecks(picked.map((x) => x.dir), !picked.every((it) => isStarred(c, it.dir)))}><Ico d={ICON.star} />{picked.every((it) => isStarred(c, it.dir)) ? t("starRemove") : t("starAdd")}</button>
								<button onClick={(e) => openMenu(below(e.currentTarget), exportItems(picked))}><Ico d={ICON.out} />{t("export")}</button>
								{picked.some((it) => !inLib.has(keyOf(it.dir))) && <button onClick={() => forget(picked.map((x) => x.dir))} title={t("deckForgetManyHint")}>{t("deckForget")}</button>}
								<button className="danger" onClick={() => void trash(picked)}>{t("deckTrash")}</button>
								{shown && picked.length < shown.length && (
									<button className="all" onClick={() => setSel(new Set(shown.map((x) => keyOf(x.dir))))} title={`${t("selAll")} (Ctrl+A)`}>{t("selAll")}</button>
								)}
							</div>
						) : (
							<h2 className="lib-title">
								{v.k === "folder" ? (
									<>
										{crumbs.map((f, i) => (
											<span key={f.id} className="lib-crumb">
												{i > 0 && <i aria-hidden>›</i>}
												{i < crumbs.length - 1
													? <button data-drop={"f:" + f.id} className={drag?.over === "f:" + f.id ? "over" : undefined} onClick={() => setView({ k: "folder", id: f.id })}>{f.name}</button>
													: (
														<span className="here" onContextMenu={(e) => folderMenu(e, f.id)}>
															<button className="ficon" onClick={(e) => pickIcon(f.id, e.currentTarget)} title={t("iconPick")} aria-label={t("iconPick")}><FIcon f={f} /></button>
															<span onDoubleClick={() => setRenamingFolder(f.id)}>{f.name}</span>
														</span>
													)}
											</span>
										))}
									</>
								) : title}
								<span className="c">{v.k === "shared" ? shared + hostedN : inBin ? binShown?.length ?? "" : shown?.length ?? ""}</span>
							</h2>
						)}
						<div className="lib-tools">
							{busy && <span className="busy-note" role="status">{busy}</span>}
							{/* 고르는 동안은 띠가 머리 줄 전체다 — 찾기 · 정렬은 고르기를 끝내면 돌아온다 */}
							{v.k !== "shared" && !picked.length && !binPicked.length && (
								<>
									<label className="find">
										<Ico d={ICON.find} />
										<input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("libSearch")} aria-label={t("libSearch")}
											onKeyDown={(e) => { if (e.key === "Escape" && q) { e.preventDefault(); e.stopPropagation(); setQ(""); } }} />
									</label>
									{inBin ? (
										!!bin?.length && <button className="tool danger" onClick={() => void purge(bin, true)}><Ico d={ICON.trash} />{t("trashEmptyAll")}</button>
									) : <button className="tool" title={t("sortBy")} onClick={(e) => openMenu(below(e.currentTarget), (Object.keys(SORT_LABEL) as Sort[]).map((k) => ({ label: t(SORT_LABEL[k]), checked: c.sort === k, run: () => setCatalog((x) => ({ ...x, sort: k })) })))}>
										<Ico d={ICON.sort} />{t(SORT_LABEL[c.sort])}
									</button>}
									{v.k === "folder" && <button className="tool" onClick={() => addFolder(v.id)}><Ico d={ICON.plus} />{t("folderNew")}</button>}
								</>
							)}
						</div>
					</div>
					{inBin ? (
						<>
							{!!bin?.length && <p className="bin-note">{t("trashNote")}</p>}
							{!binShown ? null : binShown.length === 0 ? (
								<div className="decks-empty">{empty}</div>
							) : (
								<div className="decks" onPointerDown={(e) => { if (e.target === e.currentTarget && sel.size) setSel(new Set()); }}>
									{binShown.map((it) => (
										<TrashCard key={it.id} it={it} thumb={binThumb.get(it.id)!} t={t} lang={lang} from={fromOf(it)} selected={sel.has(it.id)} selecting={sel.size > 0}
											onPick={(e) => pick(e, it.id)} onMenu={(e) => binMenu(e, it)} />
									))}
								</div>
							)}
						</>
					) : (
						<>
							{subfolders.length > 0 && !needle && (
								<div className="folder-tiles">
									{subfolders.map((f) => (
										<div key={f.id} className={"folder-tile" + (drag?.over === "f:" + f.id ? " over" : "") + (drag?.p.k === "folder" && drag.p.id === f.id ? " lifting" : "")} data-drop={"f:" + f.id}
											onPointerDown={(e) => begin(e, () => ({ k: "folder", id: f.id, label: f.name }))} onContextMenu={(e) => folderMenu(e, f.id)}>
											<button className="body" onClick={() => { if (!moved.current) setView({ k: "folder", id: f.id }); }}>
												<FIcon f={f} />
												<span className="nm">{f.name}</span>
												<span className="meta">
													{deep.n.get(f.id) ? t("folderItems").replace("{n}", String(deep.n.get(f.id))) : t("folderNone")}
													{deep.last.get(f.id) ? " · " + ago(deep.last.get(f.id)!, lang) : ""}
												</span>
											</button>
											<button className="more" aria-label={t("deckMenu")} onClick={(e) => folderMenu(below(e.currentTarget), f.id)}>⋯</button>
										</div>
									))}
								</div>
							)}
							{!shown ? (
								<div className="decks" aria-busy="true">
									{Array.from({ length: Math.min(6, Math.max(1, recent.length)) }, (_, i) => (
										<div className="deck-card skel-card" key={i} aria-hidden><span className="dthumb skel" /><span className="t skel-line" /></div>
									))}
								</div>
							) : shown.length === 0 ? (
								empty && <div className={"decks-empty" + (v.k === "folder" || v.k === "starred" ? " drop-hint" : "")}>{empty}</div>
							) : (
								<div className="decks" onPointerDown={(e) => { if (e.target === e.currentTarget && sel.size) setSel(new Set()); }}>
									{shown.map((it, i) => {
										const k = keyOf(it.dir);
										const f = where.get(k) ?? null;
										const g = heads?.[i];
										return (
											<Fragment key={it.dir}>
												{g && <h3 className="deck-group">{g[0]}<span className="c">{g[1]}</span></h3>}
												<DeckCard it={it} t={t} lang={lang} selected={sel.has(k)} selecting={sel.size > 0} starred={isStarred(c, it.dir)}
													folder={v.k !== "folder" && f ? pathName(f) : ""} folderIcon={f ? c.folders.find((x) => x.id === f)?.icon : undefined} lifting={!!lifting?.has(k)} renaming={renaming === it.dir}
													live={live && isLive(it.dir) ? live.people : null}
													onOpen={(e) => { if (moved.current) return; if (e.ctrlKey || e.metaKey || e.shiftKey || sel.size) pick(e, k); else openAny(it.dir); }}
													onPick={(e) => pick(e, k)} onStar={() => starDecks([it.dir], !isStarred(c, it.dir))} onMenu={(e) => deckMenu(e, it)}
													onRename={() => setRenaming(it.dir)} onRenamed={(title) => void rename(it.dir, title)}
													onDrag={(e) => begin(e, () => deckPayload(it))} />
											</Fragment>
										);
									})}
								</div>
							)}
							{/* 나와 공유됨: 팀원이 공유한 덱에 참여했던 곳. 내 PC 에 파일이 없어 첫 쪽 미리보기 없이 소유자 · 들어간 때로 보인다 */}
							{v.k === "shared" && shared > 0 && (
								<>
									<h3 className="deck-group share-sec">{t("sharedWithMe")}<span className="c">{shared}</span></h3>
									<SharedDecks />
								</>
							)}
						</>
					)}
				</section>
			</div>
			{iconFor && (
				<IconPicker at={iconFor.at} value={c.folders.find((f) => f.id === iconFor.id)?.icon} recent={c.folders.flatMap((f) => (f.icon && f.id !== iconFor.id ? [f.icon] : []))}
					onPick={(x) => setCatalog((cc) => setFolderIcon(cc, iconFor.id, x))} onClose={() => setIconFor(null)} />
			)}
			{drag && (
				<div className="drag-ghost" ref={ghost} aria-hidden>
					{drag.p.k === "folder" ? <FIcon f={c.folders.find((x) => drag.p.k === "folder" && x.id === drag.p.id)} /> : <Ico d={ICON.deck} />}
					<span className="nm">{drag.p.label}</span>
					{drag.p.k === "decks" && drag.p.dirs.length > 1 && <span className="n">{drag.p.dirs.length}</span>}
				</div>
			)}
		</div>
	);
}

/** 포인터 끌기. 누른 채 5px 넘게 움직이면 시작한다 — 그보다 작으면 그냥 누르기(열기 · 고르기)다.
 *  놓을 자리는 [data-drop] 이고, 받지 못하는 자리(제 하위 폴더 · 이미 든 폴더)는 밝히지 않는다.
 *  접힌 폴더([data-expand]) 위에 0.6초 머물면 편다 — 깊은 폴더로 한 번에 옮긴다. 끄는 동안 Esc 는 끌기만 그만둔다 */
function useDragMove(accept: (p: Payload, to: string) => boolean, drop: (p: Payload, to: string) => void, expand: (id: string) => void) {
	const [drag, setDrag] = useState<{ p: Payload; over: string | null } | null>(null);
	const ghost = useRef<HTMLDivElement>(null);
	const at = useRef({ x: 0, y: 0 });
	// 끌기를 놓은 뒤 따라오는 click 을 삼킨다 — 안 그러면 놓은 자리의 폴더 · 카드가 열린다
	const moved = useRef(false);
	const fns = useRef({ accept, drop, expand });
	fns.current = { accept, drop, expand };
	const place = () => { if (ghost.current) ghost.current.style.transform = `translate(${at.current.x + 14}px, ${at.current.y + 10}px)`; };
	useLayoutEffect(place, [drag]);
	const begin = (e: React.PointerEvent, make: () => Payload) => {
		if (e.button !== 0 || (e.target as Element).closest("input, .more, .pick, .star, .twist")) return;
		e.stopPropagation();
		const x0 = e.clientX, y0 = e.clientY;
		let p: Payload | null = null;
		let over: string | null = null;
		let timer = 0;
		const move = (ev: PointerEvent) => {
			at.current = { x: ev.clientX, y: ev.clientY };
			if (!p) {
				if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
				p = make();
				setDrag({ p, over: null });
			}
			place();
			const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-drop]");
			const to = el?.dataset.drop && fns.current.accept(p, el.dataset.drop) ? el.dataset.drop : null;
			if (to === over) return;
			over = to;
			setDrag({ p, over });
			clearTimeout(timer);
			const ex = el?.dataset.expand;
			if (to && ex) timer = window.setTimeout(() => fns.current.expand(ex), 600);
		};
		const end = (ok: boolean) => {
			removeEventListener("pointermove", move);
			removeEventListener("pointerup", up);
			removeEventListener("pointercancel", cancel);
			removeEventListener("keydown", esc, true);
			clearTimeout(timer);
			if (!p) return;
			moved.current = true;
			setTimeout(() => { moved.current = false; }, 0);
			setDrag(null);
			if (ok && over) fns.current.drop(p, over);
		};
		const up = () => end(true);
		const cancel = () => end(false);
		const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape" && p) { ev.preventDefault(); ev.stopPropagation(); end(false); } };
		addEventListener("pointermove", move);
		addEventListener("pointerup", up);
		addEventListener("pointercancel", cancel);
		addEventListener("keydown", esc, true);
	};
	return { drag, begin, moved, ghost };
}

function FolderRow(p: {
	id: string; depth: number; c: Catalog; v: View; open: Set<string>; counts: Map<string | null, number>; over: string | null; lifting: string | null; renaming: string | null;
	onPick: (id: string) => void; onToggle: (id: string) => void; onMenu: (e: React.MouseEvent | MouseEvent, id: string) => void;
	onRename: (id: string) => void; onRenamed: (id: string, name: string) => void; onDrag: (e: React.PointerEvent, id: string) => void;
}) {
	const { id, depth, c } = p;
	const f = c.folders.find((x) => x.id === id)!;
	const kids = childrenOf(c, id);
	const isOpen = p.open.has(id);
	const on = p.v.k === "folder" && p.v.id === id;
	return (
		<>
			<div role="treeitem" aria-expanded={kids.length ? isOpen : undefined} aria-selected={on} tabIndex={0}
				className={"nav-item folder" + (on ? " on" : "") + (p.over === "f:" + id ? " over" : "") + (p.lifting === id ? " lifting" : "")}
				style={{ paddingLeft: 8 + depth * 16 }} data-drop={"f:" + id} data-expand={kids.length && !isOpen ? id : undefined}
				onClick={() => p.onPick(id)} onPointerDown={(e) => p.onDrag(e, id)} onContextMenu={(e) => p.onMenu(e, id)} onDoubleClick={() => p.onRename(id)}
				onKeyDown={(e) => {
					if (e.target !== e.currentTarget) return;
					if (e.key === "Enter") p.onPick(id);
					else if (e.key === "F2") { e.preventDefault(); p.onRename(id); }
					else if ((e.key === "ArrowRight" && !isOpen && kids.length) || (e.key === "ArrowLeft" && isOpen)) { e.preventDefault(); p.onToggle(id); }
				}}>
				{/* 아이콘 자리 하나에 아이콘과 펼침 단추를 겹친다. 마우스를 올리면 하위가 있는 폴더만 펼침 단추로 바뀐다 */}
				<span className={"slot" + (kids.length ? " kids" : "")}>
					<FIcon f={f} open={isOpen && kids.length > 0} />
					{kids.length > 0 && (
						<button className="twist" tabIndex={-1} aria-hidden onClick={(e) => { e.stopPropagation(); p.onToggle(id); }}>
							<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden style={{ transform: isOpen ? "rotate(90deg)" : undefined }}><path d="M3.5 2l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
						</button>
					)}
				</span>
				{p.renaming === id ? (
					<input className="field" autoFocus defaultValue={f.name} aria-label={c.folders.find((x) => x.id === id)?.name} onFocus={(e) => e.target.select()}
						onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
						onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = f.name; e.currentTarget.blur(); } }}
						onBlur={(e) => p.onRenamed(id, e.target.value)} />
				) : <span className="nm">{f.name}</span>}
				<span className="c">{p.counts.get(id) || ""}</span>
			</div>
			{isOpen && kids.map((k) => <FolderRow key={k.id} {...p} id={k.id} depth={depth + 1} />)}
		</>
	);
}

/** 폴더 아이콘: 단 이모지, 없으면 폴더 그림 (펼친 나무 줄은 열린 폴더 그림) */
function FIcon({ f, open }: { f?: Folder; open?: boolean }) {
	return f?.icon ? <span className="ico emo" aria-hidden>{f.icon}</span> : <Ico d={open ? ICON.folderOpen : ICON.folder} />;
}

function DeckCard(p: {
	it: LibItem; t: ReturnType<typeof useT>; lang: string; selected: boolean; selecting: boolean; starred: boolean; folder: string; folderIcon?: string; lifting: boolean; renaming: boolean;
	/** live: 지금 공유 중이면 들어와 있는 사람(없으면 빈 배열), 아니면 null */
	live: string[] | null;
	onOpen: (e: React.MouseEvent) => void; onPick: (e: React.MouseEvent) => void; onStar: () => void; onMenu: (e: React.MouseEvent | MouseEvent) => void;
	onRename: () => void; onRenamed: (title: string) => void; onDrag: (e: React.PointerEvent) => void;
}) {
	const { it, t } = p;
	const opening = useOpening((x) => x.path === it.dir);
	const title = titleOf(it);
	const n = <span className="n">{t("slideCount").replace("{n}", String(it.deck?.slides?.length ?? 0))}</span>;
	const when = ago(it.modified, p.lang);
	// 들어와 있는 사람: 아래 줄 끝. 지금 공유 중일 때만: 공유가 끝난 덱에 지난 사람 얼굴이 남아 지금도 들어와 있는 것처럼 보였다
	//   (2026.12.04 · 사용자). 공유 중인데 아직 아무도 없으면 사람 대신 공유 그림 하나
	const people = p.live ?? [];
	const with_ = p.live && (
		<span className="with" title={people.length ? t("shareLiveWho").replace("{names}", people.join(", ")) : t("shareLiveNoOne")}>
			{people.length ? <NameFaces names={people} /> : <Ico d={ICON.shared} />}
		</span>
	);
	const sub = (when || p.folder || with_) && (
		<span className="sub">
			{when}
			{p.folder && <span className="in">{p.folderIcon ? <span className="ico emo" aria-hidden>{p.folderIcon}</span> : <Ico d={ICON.folder} />}{p.folder}</span>}
			{with_}
		</span>
	);
	// 지금 공유 중: 첫 쪽 미리보기 위 왼쪽 아래. 열면 들어와 있는 사람과 함께 본다
	const livePill = p.live && (
		<span className="live-pill" title={p.live.length ? t("shareLiveWho").replace("{names}", p.live.join(", ")) : t("shareLiveNoOne")}>
			<span className="live-dot" aria-hidden />
			{p.live.length ? t("shareLiveN").replace("{n}", String(p.live.length)) : t("shareLive")}
		</span>
	);
	return (
		<div className={"deck-item" + (p.selected ? " sel" : "") + (p.selecting ? " selecting" : "") + (p.lifting ? " lifting" : "") + (p.starred ? " starred" : "") + (p.live ? " live" : "") + (opening ? " opening" : "")} aria-busy={opening || undefined}
			onContextMenu={p.onMenu} onPointerDown={p.onDrag}>
			{/* 이름 바꾸는 동안은 단추가 아니다 — 단추 안의 입력칸은 누를 때마다 덱을 연다 */}
			{p.renaming ? (
				<div className="deck-card">
					<DeckThumb item={it} />
					{livePill}
					<input className="t field" autoFocus defaultValue={title} aria-label={t("deckRename")} onFocus={(e) => e.target.select()}
						onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = title; e.currentTarget.blur(); } }}
						onBlur={(e) => p.onRenamed(e.target.value.trim())} />
					{n}{sub}
				</div>
			) : (
				<button className="deck-card" onClick={p.onOpen} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); openWindow(it.dir); } }} title={it.dir}
					aria-pressed={p.selecting ? p.selected : undefined}
					onKeyDown={(e) => { if (e.key === "F2") { e.preventDefault(); p.onRename(); } }}>
					<DeckThumb item={it} />
					{livePill}
					<span className="t">{title}</span>
					{n}{sub}
				</button>
			)}
			<button className="pick" aria-pressed={p.selected} aria-label={t("select")} title={t("select")} onClick={p.onPick}>
				<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
			</button>
			<div className="corner">
				<button className={"star" + (p.starred ? " on" : "")} aria-pressed={p.starred} aria-label={p.starred ? t("starRemove") : t("starAdd")} title={p.starred ? t("starRemove") : t("starAdd")} onClick={p.onStar}>
					<Ico d={ICON.star} />
				</button>
				<button className="more" aria-label={t("deckMenu")} title={t("deckMenu")} onClick={(e) => p.onMenu(below(e.currentTarget))}>⋯</button>
			</div>
		</div>
	);
}

/** 휴지통 카드: 휴지통 안에서는 열지 않는다(열면 휴지통 폴더에 고친 판이 쌓인다). 누르면 고르고, 오른쪽 위 「⋯」에서 복원 · 영구 삭제한다.
 *  2026.12.03 : 복원 단추를 따로 두지 않고 「⋯」 하나만 늘 띄운다 (사용자: 손을 올려야 보여 찾기 어렵고, 단추가 둘이라 헷갈린다) */
function TrashCard(p: {
	it: TrashItem; thumb: LibItem; t: ReturnType<typeof useT>; lang: string; from: string; selected: boolean; selecting: boolean;
	onPick: (e: React.MouseEvent) => void; onMenu: (e: React.MouseEvent | MouseEvent) => void;
}) {
	const { it, t } = p;
	return (
		<div className={"deck-item trashed" + (p.selected ? " sel" : "") + (p.selecting ? " selecting" : "")} onContextMenu={p.onMenu}>
			<button className="deck-card" onClick={p.onPick} title={it.dir} aria-pressed={p.selected}>
				<DeckThumb item={p.thumb} />
				<span className="t">{titleOf(it)}</span>
				<span className="n">{t("slideCount").replace("{n}", String(it.deck?.slides?.length ?? 0))}</span>
				<span className="sub">
					{t("trashedAgo").replace("{when}", ago(it.at, p.lang))}
					{p.from && <span className="in"><Ico d={ICON.folder} />{p.from}</span>}
				</span>
			</button>
			<button className="pick" aria-pressed={p.selected} aria-label={t("select")} title={t("select")} onClick={p.onPick}>
				<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
			</button>
			<div className="corner">
				<button className="more" aria-label={t("deckMenu")} title={t("deckMenu")} onClick={(e) => p.onMenu(below(e.currentTarget))}>⋯</button>
			</div>
		</div>
	);
}

/** 카드의 첫 쪽 미리보기. 쪽 목록처럼 구운 그림이다 (thumbs.ts).
 *  deck:// 은 열어 둔 프로젝트만 내주므로 구울 때 잠깐 열어 id 를 받고, 다 구우면 감시를 끈다 (project_close 는 감시만 끄고 id 는 남긴다).
 *  2026.12.03 : 전에는 화면 언저리에 한 번 온 카드마다 원본 크기 슬라이드 창(런타임 포함)을 띄워 두고 내리지 않아, 처음 화면을 굴릴수록 창이 쌓여
 *               메모리가 늘었다. 이제 굽는 동안만 창을 띄운다(쪽 목록과 같은 자리 · 같은 수). 그림은 deck.json 을 고친 때 · 첫 쪽 · 굽는 폭이 같으면 다시 쓴다 */
// 2026.11.30 : memo — 주제 칸에 글자를 칠 때마다 최근 카드의 미리보기가 모두 다시 그려졌다. item 은 목록을 다시 읽을 때만 바뀐다
const DeckThumb = memo(function DeckThumb({ item }: { item: LibItem }) {
	const ref = useRef<HTMLSpanElement>(null);
	const [width, setWidth] = useState(0);
	const [near, setNear] = useState(false);
	// 그림이 읽히기 전에는 빈 틀이 물결친다(스켈레톤). 다 읽히면 살며시 드러난다. 전에는 빈 칸에 쪽이 툭 튀어나왔다 (2026.12.02)
	const [shown, setShown] = useState(false);
	const first = item.deck?.slides?.[0]?.file as string | undefined;
	// 첫 쪽의 크기 (쪽마다 다른 크기 · 2026.12.04): 첫 쪽만 카드뉴스 크기인 덱도 있다
	const size = item.deck?.slides?.[0]?.size || item.deck?.size || { w: 1280, h: 720 };
	useLayoutEffect(() => {
		const el = ref.current!;
		const ro = new ResizeObserver(() => setWidth(el.clientWidth));
		ro.observe(el);
		const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: "50% 0px" });
		io.observe(el);
		return () => { ro.disconnect(); io.disconnect(); };
	}, []);
	// 카드 틀은 16:9 로 고정하고 쪽은 그 안에 맞춰 넣는다 — 4:3 덱이 섞여도 카드 줄이 고르다
	const boxH = (width * 9) / 16;
	const k = Math.min(width / size.w, boxH / size.h);
	const bw = width > 0 ? bakeWidth(size.w * k) : 0;
	const key = first && bw ? `${item.modified}|${first}|${bw}` : null;
	const shot = useCardShots((s) => s.shots[item.dir]);
	const fresh = !!shot && shot.key === key;
	useEffect(() => {
		if (!near || !key || fresh) return;
		let gone = false, frame: HTMLIFrameElement | null = null, off = () => {};
		const stop = takeSlot((release) => void (async () => {
			let pid: string | null = null;
			try {
				pid = await api.open(item.dir);
				if (gone) return;
				const win = await new Promise<Window>((ok, fail) => {
					const f = (frame = document.createElement("iframe"));
					const timer = setTimeout(() => fail(new Error("timeout")), 20000);
					off = onFrame((m, src) => { if (m.t === "ready" && src === f.contentWindow) { clearTimeout(timer); ok(f.contentWindow!); } });
					f.setAttribute("sandbox", SLIDE_SANDBOX);
					f.width = String(size.w);
					f.height = String(size.h);
					f.tabIndex = -1;
					// 굽는 그림은 문서에서 뜨므로 창은 작게 그려도 된다. 원본 크기로 그리는 일을 줄인다
					f.style.transform = `scale(${k})`;
					f.src = deckUrl(pid!, first!);
					bakeHost().append(f);
				});
				await askFrame(win, { t: "settle" }, 3000).catch(() => {});
				const live = liveAsk();
				const r = await askFrame<{ data?: string; live?: unknown }>(win, { t: "snapshot", scale: bw / size.w, live: live.known }, 20000);
				keepLive(r.live, live.gen);
				if (r.data) await putCardShot(item.dir, key, r.data);
			} catch { /* 굽지 못하면 지난 그림(없으면 빈 틀)을 그대로 둔다 */ }
			finally {
				off();
				frame?.remove();
				if (pid) api.close(pid).catch(() => {});
				release();
			}
		})());
		return () => { gone = true; off(); frame?.remove(); stop(); };
	}, [near, key, fresh, item.dir]);
	// 16:9 가 아닌 덱(세로 · A4 · 카드뉴스)은 칸 안에 그 쪽 모양 그대로, 아래에 맞춰 놓는다. 양옆 · 위의 빈 칸은 칠하지 않는다 (2026.12.04 · 사용자: 세로인데 양옆에 검은 화면이 보인다).
	//   칸은 그대로 16:9 라 카드 줄의 높이와 제목 줄은 고르다. 테두리 · 고름 · 여는 중 표시는 쪽(.pg)에 그린다
	const fit = Math.abs(size.w / size.h - 16 / 9) > 0.02;
	const wait = !!first && !shown;
	if (fit) {
		const pw = size.w * k, ph = size.h * k;
		return (
			<span className="dthumb fit" ref={ref}>
				{width > 0 && (
					<span className={"pg" + (wait ? " skel" : "")} style={{ left: (width - pw) / 2, top: boxH - ph, width: pw, height: ph }}>
						{shot && first && <img src={shot.url} alt="" draggable={false} onLoad={() => setShown(true)} style={{ left: 0, top: 0, width: pw, height: ph, opacity: shown ? 1 : 0, transition: "opacity 0.18s" }} />}
					</span>
				)}
			</span>
		);
	}
	return (
		<span className={"dthumb" + (wait ? " skel" : "")} ref={ref}>
			{shot && first && width > 0 && (
				<img src={shot.url} alt="" draggable={false} onLoad={() => setShown(true)}
					style={{ position: "absolute", left: (width - size.w * k) / 2, top: (boxH - size.h * k) / 2, width: size.w * k, height: size.h * k, opacity: shown ? 1 : 0, transition: "opacity 0.18s" }} />
			)}
		</span>
	);
});

/** 16px 선 그림 */
export const ICON = {
	import: "M8 2.5V10M5.2 7.2L8 10l2.8-2.8M3 9.5v3c0 .6.4 1 1 1h8c.6 0 1-.4 1-1v-3",
	link: "M6.5 9.5l3-3M7 4.5l1.2-1.2a2.8 2.8 0 0 1 4 4L11 8.5M9 11.5l-1.2 1.2a2.8 2.8 0 0 1-4-4L5 7.5",
	all: "M3 3.5h4v4H3zM9 3.5h4v4H9zM3 9.5h4v4H3zM9 9.5h4v4H9z",
	star: "M8 2.3l1.75 3.6 3.95.55-2.87 2.77.7 3.93L8 11.3l-3.53 1.85.7-3.93L2.3 6.45l3.95-.55z",
	shared: "M6 7.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM2 13.5c0-2.2 1.8-3.8 4-3.8s4 1.6 4 3.8M10.8 3a2.1 2.1 0 0 1 0 4.1M12 9.9c1.2.5 2 1.8 2 3.6",
	folder: "M2 4.5c0-.6.4-1 1-1h3.2l1.5 1.6H13c.6 0 1 .4 1 1v6.4c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1z",
	folderOpen: "M2 12.5V4.5c0-.6.4-1 1-1h3.2l1.5 1.6H12c.6 0 1 .4 1 1v1.2M2 12.5l1.6-4.8c.1-.4.5-.7 1-.7H14l-1.7 5c-.1.3-.4.5-.8.5z",
	inbox: "M2.5 9.5l1.6-5.2c.1-.4.5-.8 1-.8h5.8c.5 0 .9.4 1 .8l1.6 5.2v3c0 .6-.4 1-1 1h-9c-.6 0-1-.4-1-1zM2.5 9.5h3l.8 1.5h3.4l.8-1.5h3",
	plus: "M8 3.5v9M3.5 8h9",
	find: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM10.3 10.3l3.2 3.2",
	sort: "M4.5 3v10M2.5 5l2-2 2 2M11.5 13V3M9.5 11l2 2 2-2",
	out: "M8 10V2.5M5.2 5.2L8 2.4l2.8 2.8M3 9.5v3c0 .6.4 1 1 1h8c.6 0 1-.4 1-1v-3",
	deck: "M2.5 3.5h11v8h-11zM6 13.5h4M8 11.5v2",
	trash: "M2.5 4.5h11M6.3 4.5V2.8h3.4v1.7M4 4.5l.7 8.3c0 .4.4.7.8.7h5c.4 0 .8-.3.8-.7l.7-8.3M6.6 7v4M9.4 7v4",
	restore: "M3.2 8a4.8 4.8 0 1 0 1.5-3.5M3.2 2.6v2.6h2.6",
};
export function Ico({ d }: { d: string }) {
	return <svg className="ico" width="15" height="15" viewBox="0 0 16 16" aria-hidden><path d={d} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
