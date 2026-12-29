// 처음 화면의 새해 불꽃놀이 — 1월 1일부터 10일까지만 (2026.12.29 · 사용자).
// 눈(Snow.tsx)과 같은 자리 · 같은 규칙이다: 어두운 테마에서만, 마우스를 받지 않는 캔버스 하나, 움직임 줄이기를 켠 PC 에서는 터지지 않고, 창을 내리면 쉰다.
import { useEffect, useRef } from "react";
import { useDark } from "./Snow";

/** 새해 기간인가 — 1월 1일부터 10일까지 (이 PC 의 날짜로) */
export const isNewYear = (d = new Date()) => d.getMonth() === 0 && d.getDate() <= 10;

interface Spark { x: number; y: number; vx: number; vy: number; life: number; age: number; color: string }
interface Rocket { x: number; y: number; vy: number; top: number; color: string }

const COLORS = ["#ffd36b", "#ff7a6b", "#7fd8ff", "#c6a4ff", "#8ee6a8"];

export default function Fireworks() {
	const dark = useDark();
	return isNewYear() && dark ? <Sky /> : null;
}

/** 밝은 테마의 새해 해돋이: 주제 칸 밑줄에서 작은 해가 한 번 천천히 떠오른다. 적기 시작하면 걷는다 (Home.tsx).
 *  붉은 해가 올라오며 밝아지고, 노을빛이 함께 번진다. 움직임은 app.css */
export function Sunrise() {
	const dark = useDark();
	if (!isNewYear() || dark) return null;
	return (
		<svg className="sunrise" width="120" height="56" viewBox="0 0 120 56" aria-hidden>
			<defs>
				<radialGradient id="sunrise-glow">
					<stop offset="0.3" stopColor="#ffb35c" stopOpacity="0.55" />
					<stop offset="1" stopColor="#ffb35c" stopOpacity="0" />
				</radialGradient>
			</defs>
			<circle className="glow" cx="60" cy="56" r="54" fill="url(#sunrise-glow)" />
			<g className="sun">
				<circle cx="60" cy="56" r="21" />
				<circle cx="60" cy="56" r="13" fill="#ffd27a" opacity="0.35" />
			</g>
		</svg>
	);
}

function Sky() {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const cv = ref.current;
		if (!cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const ctx = cv.getContext("2d");
		if (!ctx) return;
		let w = 0, h = 0, raf = 0, last = performance.now(), wait = 0.3, side = 0;
		const rockets: Rocket[] = [];
		let sparks: Spark[] = [];
		const fit = () => {
			const dpr = devicePixelRatio || 1;
			w = cv.clientWidth; h = cv.clientHeight;
			cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		const launch = () => {
			// 왼쪽 · 오른쪽을 번갈아 — 가운데 주제 칸 위에서는 되도록 덜 터지게
			side ^= 1;
			const x = w * (side ? 0.08 + Math.random() * 0.3 : 0.62 + Math.random() * 0.3);
			const top = h * (0.12 + Math.random() * 0.25);
			rockets.push({ x, y: h, vy: -(h - top) / 0.9, top, color: COLORS[Math.floor(Math.random() * COLORS.length)] });
		};
		const burst = (r: Rocket) => {
			const n = 44;
			const speed = 80 + Math.random() * 60;
			for (let i = 0; i < n; i++) {
				const a = (i / n) * Math.PI * 2 + Math.random() * 0.15;
				const v = speed * (0.55 + Math.random() * 0.45);
				sparks.push({ x: r.x, y: r.top, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.1 + Math.random() * 0.6, age: 0, color: r.color });
			}
		};
		const dot = (x: number, y: number, radius: number, color: string, alpha: number) => {
			ctx.globalAlpha = alpha;
			ctx.fillStyle = color;
			ctx.beginPath();
			ctx.arc(x, y, radius, 0, Math.PI * 2);
			ctx.fill();
		};
		const tick = (now: number) => {
			raf = 0;
			if (document.hidden) return;
			const step = Math.min(0.05, (now - last) / 1000);
			last = now;
			wait -= step;
			if (wait <= 0) { launch(); wait = 1.3 + Math.random() * 1.8; }
			// 매번 다 지우고 꼬리는 선으로 긋는다. 조금씩 지워 꼬리를 남기면 옅은 자국이 캔버스에 끝까지 남는다
			ctx.clearRect(0, 0, w, h);
			for (let i = rockets.length - 1; i >= 0; i--) {
				const r = rockets[i];
				r.y += r.vy * step;
				if (r.y <= r.top) { burst(r); rockets.splice(i, 1); }
				else dot(r.x, r.y, 1.4, r.color, 0.7);
			}
			for (const s of sparks) {
				s.age += step;
				s.vx *= 1 - 1.4 * step;
				s.vy = s.vy * (1 - 1.4 * step) + 45 * step;
				s.x += s.vx * step;
				s.y += s.vy * step;
				const alpha = Math.max(0, 1 - s.age / s.life) * 0.85;
				ctx.globalAlpha = alpha * 0.45;
				ctx.strokeStyle = s.color;
				ctx.lineWidth = 1.4;
				ctx.beginPath();
				ctx.moveTo(s.x, s.y);
				ctx.lineTo(s.x - s.vx * 0.09, s.y - s.vy * 0.09);
				ctx.stroke();
				dot(s.x, s.y, 1.6, s.color, alpha);
			}
			sparks = sparks.filter((s) => s.age < s.life);
			ctx.globalAlpha = 1;
			raf = requestAnimationFrame(tick);
		};
		const wake = () => { if (!document.hidden && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
		const ro = new ResizeObserver(fit);
		ro.observe(cv);
		fit();
		const idle = window.setTimeout(wake, 400);
		document.addEventListener("visibilitychange", wake);
		return () => {
			clearTimeout(idle);
			document.removeEventListener("visibilitychange", wake);
			cancelAnimationFrame(raf);
			ro.disconnect();
		};
	}, []);
	return <canvas ref={ref} className="fireworks" aria-hidden />;
}
