// 처음 화면 제목 줄 왼쪽의 마스코트. 앱 아이콘의 산호빛 도마뱀이다 (2026.12.03).
//   눈은 마우스를 따라가고 가끔 깜빡인다. 누르면 살짝 눌리고 눈웃음을 지으며 새 덱 주제 칸으로 간다.
// 2026.12.03 : 제목 줄 가운데에서 왼쪽 위로 옮기고 처음 화면에만 둔다. 덱을 여는 화면에서는 덱 이름 옆에서 눈에 걸렸다.
//   그래서 덱에서 누르면 대화칸을 펴던 일 · 작업 중 도움말은 걷었다.
// 2026.12.03 : 몸을 손으로 그린 SVG 에서 아이콘 그림(눈만 지운 것 · assets/mascot-body.png)으로 바꿨다.
//   원 여러 개로 이은 발가락 · 모서리가 작은 크기에서 울퉁불퉁하게 보였다. 눈만 그림 조각으로 얹어 움직인다.
//   몸 기울기 · 뛰기 · 꼬리 흔들기 · 작업 중 두리번거림도 걷었다. 머리와 손발이 함께 기울어 어색했고, 제목 줄에서 눈에 거슬렸다.
//   작고 단순하게 둔다: 크기 34px 에서 20px 로 · 움직임은 눈 따라가기 · 깜빡임 · 누를 때 눈웃음만.
//   몸 그림은 design/icon-1024.png 의 눈 자리를 몸 색으로 칠하고 내용 상자(41,187 ~ 983,876)로 잘라 96px 로 줄인 것이다.
//   아래 좌표는 그 잘린 그림의 1024 배율 좌표다.
import { useEffect, useRef, useState } from "react";
import body from "../assets/mascot-body.png";
import { GLASSES_AT, useDeckCount } from "../lib/deckCount";
import { useT } from "../lib/i18n";
import { isNewYear } from "./Fireworks";
import { isChristmas, isSnowSeason, useDark } from "./Snow";

const EYE = "#391b10";
const W = 942, H = 689;
/** 눈 (아이콘에서 잰 자리) · 눈이 움직일 수 있는 폭 */
const EYES = [251, 605].map((x) => ({ x, y: 233, w: 67, h: 140 }));
const REACH_X = 46, REACH_Y = 32;
/** 12월 · 어두운 테마에는 두 눈 언덕 위에 눈이 조금 쌓인다 (2026.12.04 · 사용자). 처음 화면에 내리는 눈(Snow.tsx)과 같은 때, decko.party 덱코와 같은 모양.
 *  언덕 꼭대기는 잘린 그림 좌표로 (236,0) · (667,0). 오른쪽은 왼쪽을 x=451.5 로 뒤집은 것 */
/** 덱이 GLASSES_AT 개 모이면 쓰는 동그란 안경 (2026.12.04 · 사용자). 눈이 움직이는 끝(REACH)까지 알 안에 들도록 반지름을 잡았다.
 *  안경은 눈을 따라가지 않고 얼굴에 붙어 있다 */
const LENS_R = 135;
const LENSES = EYES.map((e) => ({ cx: e.x + e.w / 2, cy: e.y + e.h / 2 }));
/** 크리스마스(12월 21 ~ 25일)에는 오른쪽 눈 언덕에 산타 모자를 비스듬히 쓴다 (2026.12.09 · 사용자). 테마와 상관없이.
 *  모자 아래 언덕의 눈은 모자에 가려 그리지 않는다. 꼭지는 오른쪽 위로 넘어가 방울이 달린다 */
const HAT_CONE = "M505 88C535 -70 640 -225 785 -252C870 -268 935 -225 945 -150C910 -190 855 -195 815 -165C772 -128 772 -20 798 88Z";
const SNOW_CAPS = ["M105 105C150 -20 330 -25 405 78C385 70 370 92 345 85C320 100 295 80 270 95C245 82 220 100 195 88C170 100 145 85 125 100C118 98 112 104 105 105Z", "M798 105 C753 -20 573 -25 498 78 C518 70 533 92 558 85 C583 100 608 80 633 95 C658 82 683 100 708 88 C733 100 758 85 778 100 C785 98 791 104 798 105Z"];

export default function Mascot() {
	const t = useT();
	const btn = useRef<HTMLButtonElement>(null);
	const look = useRef<SVGGElement>(null);
	const [blink, setBlink] = useState(false);
	const [happy, setHappy] = useState(false);
	const dark = useDark();
	const snow = isSnowSeason() && dark;
	const xmas = isChristmas();
	const newYear = isNewYear();
	const glasses = useDeckCount((s) => s.n) >= GLASSES_AT;

	// 눈: 그릴 때마다 React 를 거치지 않고 transform 만 바꾼다(부드러움은 CSS transition). 마우스가 창 밖이면 정면을 본다.
	// 슬라이드 창(iframe) 위에서는 움직임이 이 문서에 오지 않아 마지막 자리를 보고 있다.
	// 도마뱀 자리는 제목 줄이 바뀔 때만 잰다. 마우스가 움직일 때마다 재면, 쪽을 끄는 동안 창 전체가 다시 배치된다.
	useEffect(() => {
		let raf = 0, x = 0, y = 0, away = true;
		let cx = 0, cy = 0, px = Number.NaN, py = Number.NaN;
		const b = btn.current;
		const measure = () => {
			if (!b) return;
			const r = b.getBoundingClientRect();
			cx = r.left + r.width / 2;
			cy = r.top + r.height / 2;
		};
		measure();
		const ro = new ResizeObserver(measure);
		if (b) ro.observe(b);
		const center = b?.parentElement;
		if (center) ro.observe(center);
		const bar = b?.closest(".titlebar");
		if (bar && bar !== center) ro.observe(bar);
		addEventListener("resize", measure);
		const draw = () => {
			raf = 0;
			if (!look.current) return;
			let ex = 0, ey = 0;
			if (!away) {
				const dx = x - cx, dy = y - cy;
				const d = Math.hypot(dx, dy) || 1;
				// 가까우면 덜 굴린다. 바로 위에서는 정면을 보고, 200px 밖이면 끝까지 본다
				const k = Math.min(1, d / 200);
				ex = (dx / d) * REACH_X * k;
				ey = (dy / d) * REACH_Y * k;
			}
			// 같은 자리면 쓰지 않는다. 눈 좌표는 1024 배율이라 1 단위는 화면의 1/47px 이다
			const rx = Math.round(ex), ry = Math.round(ey);
			if (rx === px && ry === py) return;
			px = rx; py = ry;
			look.current.style.transform = `translate(${rx}px, ${ry}px)`;
		};
		const move = (e: PointerEvent) => { x = e.clientX; y = e.clientY; away = false; if (!raf) raf = requestAnimationFrame(draw); };
		const leave = (e: MouseEvent) => { if (!e.relatedTarget) { away = true; if (!raf) raf = requestAnimationFrame(draw); } };
		addEventListener("pointermove", move, { passive: true });
		document.addEventListener("mouseout", leave);
		return () => { removeEventListener("pointermove", move); document.removeEventListener("mouseout", leave); removeEventListener("resize", measure); ro.disconnect(); cancelAnimationFrame(raf); };
	}, []);

	// 깜빡임: 3 ~ 7초마다 한 번
	useEffect(() => {
		let timer = 0;
		const next = () => {
			timer = window.setTimeout(() => {
				setBlink(true);
				timer = window.setTimeout(() => { setBlink(false); next(); }, 130);
			}, 3000 + Math.random() * 4000);
		};
		next();
		return () => clearTimeout(timer);
	}, []);

	const poke = () => {
		setHappy(true);
		window.setTimeout(() => setHappy(false), 650);
		const brief = document.getElementById("brief");
		brief?.scrollIntoView({ block: "nearest" });
		brief?.focus();
	};

	const label = xmas ? t("mascotXmas") : t("mascotNew");
	return (
		<button ref={btn} className={"mascot" + (blink && !happy ? " blink" : "")} onClick={poke} title={label} aria-label={label}>
			<svg width="20" height={(20 * H) / W} viewBox={`0 0 ${W} ${H}`} overflow="visible" aria-hidden>
				<image href={body} width={W} height={H} />
				{snow && <g className="m-snow" fill="#fff">{(xmas ? SNOW_CAPS.slice(0, 1) : SNOW_CAPS).map((d) => <path key={d} d={d} />)}</g>}
				{xmas && (
					<g className="m-hat">
						<path d={HAT_CONE} fill="#d8333f" />
						<rect x="470" y="48" width="360" height="100" rx="50" fill="#fff" transform="rotate(-6 650 98)" />
						<circle cx="945" cy="-150" r="62" fill="#fff" />
					</g>
				)}
				{/* 1월 1 ~ 10일: 복주머니를 차고, 누르면 엽전이 톡 튀어나온다 (2026.12.29 · 사용자) */}
				{newYear && (
					<g className="m-pouch">
						{happy && (
							<g className="m-coin">
								<circle cx="880" cy="430" r="120" fill="#f4bd2f" stroke="#a87410" strokeWidth="28" />
								<rect x="846" y="396" width="68" height="68" fill="#a87410" />
							</g>
						)}
						<path d="M820 430C700 500 640 610 690 700C740 780 980 780 1030 700C1080 610 1020 500 900 430Z" fill="#c81e36" stroke="#fff" strokeWidth="26" />
						<path d="M820 440L770 330Q860 380 860 320Q880 385 960 330L900 440Z" fill="#c81e36" />
						<rect x="790" y="420" width="140" height="44" rx="22" fill="#f4bd2f" />
						<circle cx="860" cy="610" r="62" fill="#f4bd2f" />
					</g>
				)}
				<g ref={look} className="m-look">
					{happy ? (
						<g fill="none" stroke={EYE} strokeWidth="38" strokeLinecap="round">
							{EYES.map((e) => <path key={e.x} d={`M${e.x - 4} ${e.y + 96}Q${e.x + e.w / 2} ${e.y - 6} ${e.x + e.w + 4} ${e.y + 96}`} />)}
						</g>
					) : (
						<g className="m-eyes" fill={EYE}>
							{EYES.map((e) => <rect key={e.x} x={e.x} y={e.y} width={e.w} height={e.h} rx={e.w / 2} />)}
						</g>
					)}
				</g>
				{glasses && (
					<g className="m-glasses" stroke={EYE} strokeWidth="42" strokeLinecap="round">
						{LENSES.map((l) => <circle key={l.cx} cx={l.cx} cy={l.cy} r={LENS_R} fill="#fff" fillOpacity="0.18" />)}
						<path fill="none" d={`M${LENSES[0].cx + LENS_R} ${LENSES[0].cy - 10}Q${(LENSES[0].cx + LENSES[1].cx) / 2} ${LENSES[0].cy - 60} ${LENSES[1].cx - LENS_R} ${LENSES[1].cy - 10}`} />
						<path fill="none" d={`M${LENSES[0].cx - LENS_R} ${LENSES[0].cy - 20}L${LENSES[0].cx - LENS_R - 90} ${LENSES[0].cy - 50}M${LENSES[1].cx + LENS_R} ${LENSES[1].cy - 20}L${LENSES[1].cx + LENS_R + 90} ${LENSES[1].cy - 50}`} />
					</g>
				)}
			</svg>
		</button>
	);
}
