// 요금제 (2026.12.10 · 사용자: 굿노트처럼 무료로는 덱 3개까지, 더 쓰려면 연 단위 결제).
//   FREE_DECKS   무료로 둘 수 있는 덱 수. 저장 폴더의 덱만 센다 — 처음 설치 샘플 덱 · 휴지통 · 템플릿 편집용 덱은 세지 않는다
//   PRICE_YEAR   연 결제 가격(원). 17,500원 = 받을 몫 15,000원 + 결제 수수료 2,500원 (사용자)
//   canAddDeck   새 덱이 저장 폴더에 생기기 전에 부른다 (flows.ts startNew · importFile · openAny .decko · .deckob · Decko HTML).
//                자리가 없으면 결제 안내를 띄우고 false
//   결제는 처음 화면 밖이 아니라 설정 › 요금제 탭에서 한다 (Settings.tsx PlanPane). 「구독하기」 · 「업그레이드」는 요금제 설명 페이지(PlanSheet.tsx)를 연다.
import { create } from "zustand";
import { askIn } from "../components/AskBox";
import { api, type LibItem } from "./api";
import { isPro } from "./planShape";
import { tNow } from "./i18n";
import { SAMPLES, sampleFiles } from "./samples";
import { useSettings } from "./settings";

export { isPro };

export const FREE_DECKS = 3;
export const PRICE_YEAR = 17500;
export const PRICE_FEE = 2500;


/** 원 단위 가격 글 — 17500 → 「17,500원」 · "₩17,500" */
export const won = (n: number, ko: boolean) => (ko ? `${n.toLocaleString("ko-KR")}원` : `₩${n.toLocaleString("en-US")}`);

let sampleTitles: Promise<Set<string>> | null = null;
/** 처음 설치 샘플 덱의 제목 — 샘플은 무료 개수에 넣지 않는다 (samples.ts) */
function samples() {
	sampleTitles ??= Promise.all(SAMPLES.map(async (id) => {
		const f = sampleFiles(id).text.find((x) => x.rel === "deck.json");
		try { return f ? (JSON.parse(await f.load()).title as string) : ""; } catch { return ""; }
	})).then((list) => new Set(list.filter(Boolean)));
	return sampleTitles;
}

/** 무료 개수에 드는 덱 — 저장 폴더의 덱에서 샘플을 뺀다. 최근에 고친 것이 앞이다:
 *  설정 › 요금제가 자리마다 실제 덱을 보여 주며, 무엇이 자리를 차지하는지 먼저 읽히게 하려고 (2026.12.10) */
export async function ownDecks(): Promise<LibItem[]> {
	const lib = useSettings.getState().s.library;
	if (!lib) return [];
	const [list, sample] = await Promise.all([api.library(lib).catch((): LibItem[] => []), samples()]);
	return list.filter((x) => !sample.has(String(x.deck?.title ?? ""))).sort((a, b) => b.modified - a.modified);
}

export const usedDecks = async () => (await ownDecks()).length;

/** 새 덱을 하나 더 둘 수 있는지 — 안 되면 결제 안내를 띄운다 */
export async function canAddDeck(): Promise<boolean> {
	if (isPro(useSettings.getState().s.plan)) return true;
	const used = await usedDecks();
	if (used < FREE_DECKS) return true;
	await showPaywall(used);
	return false;
}

/** 요금제 설명 페이지 (PlanSheet.tsx) — 설정 › 요금제 「구독하기」와 아래 업그레이드 안내가 연다 */
export const usePlanSheet = create<{ open: boolean }>(() => ({ open: false }));
export const openPlanSheet = () => usePlanSheet.setState({ open: true });

/** 무료 덱 수를 넘었을 때 — 만들지 않고 업그레이드를 권한다. 「업그레이드」는 요금제 설명 페이지를 연다 */
export async function showPaywall(used: number) {
	const pick = await askIn(
		tNow("planLimitTitle").replace("{n}", String(FREE_DECKS)),
		tNow("planLimitText").replace("{used}", String(used)),
		[{ id: "up", label: tNow("planUpgrade"), primary: true }],
		tNow("planLater"),
	);
	if (pick === "up") openPlanSheet();
}

/** Pro 켜기 · 끄기 — 켜면 오늘부터 1년. 결제가 붙으면 결제 확인 뒤에만 부른다 */
export function setPro(on: boolean) {
	const until = on ? Date.now() + 365 * 24 * 3600 * 1000 : 0;
	useSettings.getState().set((s) => ({ ...s, plan: { pro: on, until } }));
}
