// 접고 펴는 칸의 미끄러짐 — 접은 상태가 바뀐 직후 잠깐만 켠다 (2026.12.02)
//
// 2026.12.02 : 리본 · 대화 칸을 접고 펴면 칸이 한 번에 뚝 바뀌어 무대 슬라이드가 튀는 것처럼 보였다.
//   늘 켜 둔 transition 은 칸 너비를 끄는 동안(Splitter)에도 걸려 손을 따라오지 않는다 — 접은 상태가 바뀔 때만 켠다.
//   켜는 것과 값이 바뀌는 것이 같은 그림에 들어가야 transition 이 걸린다: 그리기 중에 상태를 맞춰 한 번에 커밋한다.

import { useEffect, useState } from "react";

/** 미끄러지는 시간(ms) — app.css 의 .work.glide · .rb-body 와 같다 */
export const GLIDE_MS = 280;

/** 움직임 줄이기를 켠 사람에게는 미끄러뜨리지 않는다 — app.css 가 transition · animation 을 모두 끈다 */
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** key 가 바뀐 그림부터 GLIDE_MS 동안 true. 처음 그릴 때는 false (앱을 열자마자 미끄러지지 않게) */
export function useGlide(key: string): boolean {
	const [seen, setSeen] = useState(key);
	const [on, setOn] = useState(false);
	// 그리기 중의 상태 맞춤 — React 가 이 그림을 버리고 곧바로 다시 그려 바뀐 값과 켬이 한 커밋에 들어간다
	if (seen !== key) {
		setSeen(key);
		if (!still()) setOn(true);
	}
	useEffect(() => {
		if (!on) return;
		const id = setTimeout(() => setOn(false), GLIDE_MS + 40);
		return () => clearTimeout(id);
	}, [on, seen]);
	return on;
}
