// 대화 칸 접힘 — 리본의 위 화살표 옆 단추와 대화 칸이 함께 쓴다.
// Talk.tsx 에 두면 리본이 대화를, 대화가 무대를, 무대가 리본을 불러 순환이 된다.
import { create } from "zustand";
import { useDeck } from "../lib/store";

/** 사이드바 접힘 — 보는 사람의 편의라 이 PC 에만 남긴다. seen 은 접을 때 본 마지막 턴(그 뒤 끝난 턴이 「새 답」) */
interface Fold { folded: boolean; seen: string | null; set: (v: boolean) => void }
const FOLD_KEY = "decko.talk.folded";
export const useTalkFold = create<Fold>()((set) => ({
	folded: (() => { try { return localStorage.getItem(FOLD_KEY) === "1"; } catch { return false; } })(),
	seen: null,
	set: (v) => {
		// 접는 순간 끝나 있는 마지막 턴을 본 것으로 친다. 도는 중이면 비워 두어 끝나면 「새 답」이 된다
		const last = useDeck.getState().turns.at(-1);
		set({ folded: v, seen: v && last && last.status !== "running" ? last.id : null });
		try { localStorage.setItem(FOLD_KEY, v ? "1" : "0"); } catch {}
	},
}));
/** 펴고 요청칸에 손을 둔다. 「/」 · 등뼈의 핀 수 · 쪽 언급이 부른다 */
export function openTalk(focus = true) {
	if (useTalkFold.getState().folded) useTalkFold.getState().set(false);
	if (focus) requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus());
}

/** 오른쪽 판 아이콘 — 열림이면 판을 밀어 닫는 쪽(»), 닫힘이면 꺼내는 쪽(«) */
export function PanelIcon({ open }: { open?: boolean }) {
	return (
		<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
			<rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
			<path d="M10 3v10" stroke="currentColor" strokeWidth="1.3" />
			<path d={open ? "M5 6.2 6.8 8 5 9.8" : "M6.8 6.2 5 8l1.8 1.8"} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}
