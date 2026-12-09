// Deck styles: visual tokens, editable layouts, and an agent-facing Markdown guide.
// Shapes below are part of the template, not pictures. All colors follow theme.css.
import { LAYOUTS } from "./layouts";
import type { Settings, Template } from "./settings";

type Local = [ko: string, en: string];
type Box = [x: number, y: number, w: number, h: number]; // percentages of the slide
interface Layout {
	title: Box;
	copy: Box;
	art: string[];
	align?: "center" | "right";
}
interface Style {
	key: string;
	name: Local;
	sample: Local;
	colors: [ink: string, paper: string, accent: string, ...series: string[]];
	type: [display: number, title: number, weight: number];
	shape: [margin: number, radius: number, stroke: number];
	cover: Layout;
	body: Layout;
	intent: Local;
	composition: Local;
	surfaces: Local;
	avoid: Local;
	image: string;
}

const token = (name: string) => `var(--${name})`;
const tint = (name: string, pct: number) => `color-mix(in srgb, ${token(name)} ${pct}%, var(--paper))`;
const pos = ([x, y, w, h]: Box) => `position:absolute;left:${x}%;top:${y}%;width:${w}%;height:${h}%`;
const shape = (box: Box, color: string, extra = "", ellipse = false) =>
	`<div data-deco${ellipse ? ' data-shape="ellipse"' : ""} style="${pos(box)};background:${color}${extra ? `;${extra}` : ""}"></div>`;
const rect = (box: Box, fill: string, extra?: string) => shape(box, token(fill), extra);
const dot = (box: Box, fill: string) => shape(box, token(fill), "border-radius:50%", true);
const round = "border-radius:var(--radius)";
const frame = (border: string) => `border:var(--stroke) solid ${token(border)}`;
const rule = (x: number, y: number, w: number, fill = "line") => rect([x, y, w, 0.3], fill);
const softPanel = (box: Box) => shape(box, tint("ink", 3), `${round};border:var(--stroke) solid var(--line)`);
const glass = (box: Box) => shape(box, tint("accent", 19), `${round};border:var(--stroke) solid var(--c1)`);
const relief = (x: number, y: number, w: number, h: number) => [
	rect([x - 0.55, y - 0.9, w, h], "c1", round),
	shape([x + 0.65, y + 1.1, w, h], tint("ink", 16), round),
	rect([x, y, w, h], "paper", round),
];

const STYLES: Style[] = [
	{
		key: "editorial", name: ["매거진 에디토리얼", "Magazine editorial"], sample: ["동네를 읽는 법", "Reading the city"],
		colors: ["#24221D", "#F6F0E5", "#993C2D", "#CEC0A9", "#725A42", "#3F5F50"], type: [102, 58, 600], shape: [76, 0, 1],
		cover: { title: [7, 24, 52, 43], copy: [7, 72, 48, 15], art: [rule(7, 13, 51, "ink"), rule(7, 69, 51, "ink"), rect([63, 0, 37, 100], "c1"), rect([67, 8, 33, 84], "accent"), rect([76, 23, 24, 54], "c2"), rect([76, 63, 24, 14], "ink")] },
		body: { title: [7, 14, 31, 61], copy: [45, 18, 47, 68], art: [rule(7, 12, 85, "ink"), rect([40, 16, 0.16, 68], "line"), rule(7, 87, 85, "ink")] },
		intent: ["잡지의 펼침면처럼 제목과 이미지가 먼저 읽히고, 본문과 캡션은 한 호의 문법으로 묶인다.", "Read like a magazine spread: headline and image lead, with prose and captions paced like a single issue."],
		composition: ["표지는 왼쪽에 큰 제목과 가는 횡선, 오른쪽에 한 장의 풀블리드 사진. 본문은 좁은 제목 단과 넓은 기사·사진 단을 가는 세로선으로 나눈다. 사진에는 캡션을 바로 붙인다.", "Cover: large headline and hairline rules on the left, one full-bleed image on the right. Inside: a narrow headline column and a wide story or image column divided by a hairline. Put captions next to their images."],
		surfaces: ["따뜻한 종이와 먹색을 기본으로, 벽돌색은 인용문이나 강조선 한 곳에. 세리프 제목 글꼴이 설치돼 있다면 템플릿에서 선택하고 한글까지 확인한다.", "Start with warm paper and dark ink; reserve brick for one pull quote or rule. If an installed editorial serif is available, set it as the template heading face and check script coverage."],
		avoid: ["캡션을 카드 배지로 만들거나 잡지처럼 보이려고 모든 쪽을 작은 글로 채우지 않는다.", "No badge-style captions or walls of small print masquerading as editorial design."],
		image: "editorial documentary photography, warm paper tones, decisive crop, no lettering",
	},
	{
		key: "bauhaus", name: ["바우하우스", "Bauhaus"], sample: ["형태와 기능", "Form and function"],
		colors: ["#181816", "#F5EEDD", "#AC2E25", "#234A93", "#EAB741", "#423C32"], type: [100, 60, 800], shape: [72, 0, 2],
		cover: { title: [7, 27, 49, 40], copy: [7, 77, 48, 12], art: [rect([0, 0, 6, 100], "ink"), rect([72, 0, 28, 50], "c1"), rect([83, 50, 17, 50], "accent"), dot([59, 37, 27, 48], "c2"), rule(7, 73, 45, "accent")] },
		body: { title: [28, 12, 65, 20], copy: [28, 39, 65, 46], art: [rect([0, 0, 20, 39], "c1"), dot([6, 29, 15.75, 28], "c2"), rect([0, 63, 20, 37], "accent"), rule(28, 34, 65, "ink")] },
		intent: ["간결한 기하와 비대칭 균형으로 내용을 조직한다.", "Organize the message through simple geometry and asymmetric balance."],
		composition: ["표지는 왼쪽 타이포와 오른쪽 기하로 균형을 잡는다. 본문은 좁은 기하 띠 옆에 제목과 설명을 같은 축으로 둔다. 다음 구역에서는 기하의 위치나 비율 중 하나만 바꾼다.", "Balance left-set type against a geometric composition on the cover. Align body and heading on one axis beside a narrow geometric strip. In the next section, vary either scale or placement, not both."],
		surfaces: ["먹색은 글자, 파랑·빨강·노랑은 큰 면이나 범주에 쓴다. 원과 사각형을 여백과 함께 구성하고 그림자는 쓰지 않는다.", "Use ink for text and blue, red, and yellow for large planes or categories. Compose circles and rectangles with negative space, not shadows."],
		avoid: ["모든 물체에 원색을 입히거나 알아볼 수 있는 원본 포스터를 복제하지 않는다.", "Do not give every object a primary color or reproduce a recognizable historical poster."],
		image: "abstract geometric study with asymmetric primary-color planes, no lettering",
	},
	{
		key: "minimal", name: ["미니멀리즘", "Minimalism"], sample: ["남겨야 할 것", "What stays"],
		colors: ["#1D201E", "#FAFAF6", "#41644D", "#53645C", "#9BA69A", "#D6DBD3"], type: [88, 50, 600], shape: [100, 0, 1],
		cover: { title: [12, 29, 76, 31], copy: [20, 67, 60, 12], align: "center", art: [rect([48.5, 63, 3, 0.4], "accent")] },
		body: { title: [13, 23, 70, 22], copy: [13, 53, 63, 29], art: [rule(13, 48, 9, "accent")] },
		intent: ["슬라이드마다 한 생각만 남기고, 여백이 읽는 순서를 만든다.", "Leave one thought per slide and let space set the reading order."],
		composition: ["표지는 가운데 제목 하나와 짧은 횡선. 본문에서는 같은 왼쪽 기준선에 제목과 한 덩어리의 설명을 놓고 끝 쪽 여백을 비워 둔다. 수치가 핵심이면 수치와 단위를 한 덩어리로 크게 둔다.", "Center one headline above a short rule on the cover. Inside, align the heading and one block of copy to a common left edge and leave the outer field empty. When a number is the point, give it and its unit the same focal area."],
		surfaces: ["종이색과 먹색만으로 먼저 구성한다. 강조색은 결론·수치·짧은 횡선 중 하나에만 쓴다.", "Compose in paper and ink first. Spend the accent on one conclusion, number, or short rule."],
		avoid: ["빈자리를 배지나 아이콘으로 메우거나, 보조 글자를 너무 작고 연하게 만들지 않는다.", "Do not fill the empty field with badges or icons, or make supporting text too small or faint."],
		image: "single object study, quiet lighting and generous negative space, no lettering",
	},
	{
		key: "brutalist", name: ["브루탈리즘", "Brutalism"], sample: ["다시 짓는 규칙", "Break the grid"],
		colors: ["#171714", "#F5F4ED", "#65409C", "#D4F652", "#B7AEDA", "#5C6054"], type: [120, 68, 800], shape: [64, 0, 4],
		cover: { title: [7, 15, 75, 52], copy: [7, 78, 71, 11], art: [rect([0, 0, 100, 7], "ink"), rect([83, 7, 17, 93], "ink"), rect([87, 15, 13, 48], "c1"), rect([0, 69, 83, 6], "c1"), rect([0, 75, 83, 0.5], "ink")] },
		body: { title: [9, 13, 80, 28], copy: [9, 52, 80, 32], art: [rect([0, 0, 5, 100], "ink"), rect([5, 42, 88, 4], "c1"), rect([5, 46, 88, 0.6], "ink"), rect([93, 10, 0.5, 77], "ink")] },
		intent: ["두꺼운 선과 큰 활자로 주장을 편집한다. 배치는 거칠어 보여도 기준선은 정확하다.", "Set claims in heavy type with emphatic rules. Keep the grid precise even when its expression looks raw."],
		composition: ["표지는 왼쪽 큰 제목, 위쪽 검은 띠, 오른쪽에 한 개의 신호색 면. 본문에서는 제목과 근거를 굵은 횡선으로 분리한다. 큰 숫자는 장식이 아니라 논점일 때만 쓴다.", "Cover: oversized left-aligned type, a black top band, one signal-color block on the right. Inside, separate claim and evidence with a heavy rule. Give large numbers a role in the argument, not decoration."],
		surfaces: ["모서리는 각지게. 굵은 선과 단색 면으로 대비를 만들고, 본문은 종이색 바탕 위 먹색으로 읽히게 둔다.", "Keep square corners. Build contrast with heavy rules and solid color planes; leave body copy dark on paper."],
		avoid: ["일부러 읽기 순서를 깨거나 텍스트를 겹치지 않는다. 모든 구획에 테두리를 두껍게 두르지 않는다.", "Do not sabotage reading order or overlap text. Do not outline every region."],
		image: "high-contrast black and white concrete architecture or photocopy textures, no lettering",
	},
	{
		key: "retro-y2k", name: ["레트로 Y2K", "Retro Y2K"], sample: ["미래에 접속 중", "Dial into tomorrow"],
		colors: ["#EEF1FF", "#16132B", "#FF94E0", "#7EF5F2", "#8B7AF3", "#4B3A8A"], type: [94, 58, 800], shape: [64, 20, 2],
		cover: { title: [9, 28, 51, 38], copy: [9, 73, 51, 10], art: [rect([5, 10, 90, 80], "paper", `${round};${frame("c2")}`), rect([9, 15, 18, 2], "c1", "border-radius:100px"), rule(9, 69, 49, "accent"), dot([68, 18, 23, 41], "c1"), dot([73, 27, 13, 23], "c2"), dot([77, 34, 5, 9], "paper"), rect([64, 65, 23, 6], "accent", "border-radius:100px"), rect([72, 74, 13, 5], "c2", "border-radius:100px")] },
		body: { title: [10, 20, 79, 22], copy: [10, 49, 79, 31], art: [rect([5, 9, 90, 82], "c3", `${round};${frame("c2")}`), rect([10, 14, 15, 1.4], "c1", "border-radius:100px"), rule(10, 43, 80, "accent")] },
		intent: ["2000년대 초 디지털 기기의 어두운 화면과 선명한 신호색을 빌린다.", "Borrow the dark screens and vivid signal colors of early-2000s digital devices."],
		composition: ["표지는 창 프레임 안에 큰 제목과 궤도 모티프 하나. 본문은 창 머리와 내용 영역을 신호색 선 하나로 구분한다.", "Cover: one oversized title and one orbital motif inside a window frame. Inside: separate the window header from its content with one signal-colored rule."],
		surfaces: ["웹 우선: 크롬 광택이나 느린 궤도 움직임은 장식 한 곳에만. PPTX 우선: 겹친 단색 타원과 캡슐로 광택을 암시한다. 글자는 밝은 먹색 그대로 둔다.", "Web: use a chrome gradient or slow orbit on one decorative element. PPTX: suggest shine with layered solid ellipses and capsules. Keep text in bright ink."],
		avoid: ["본문에 글로우, 급한 점멸, 가짜 조작 버튼을 넣지 않는다.", "Avoid glowing body copy, fast flashing, and faux controls."],
		image: "early 2000s digital editorial, chrome orbit and translucent plastic, no lettering",
	},
	{
		key: "glass", name: ["글래스모피즘", "Glassmorphism"], sample: ["투명한 경계", "Through the glass"],
		colors: ["#F2F5FF", "#182344", "#AEC2FF", "#7089CB", "#617ABD", "#5668A5"], type: [97, 57, 600], shape: [84, 32, 1.5],
		cover: { title: [20, 29, 60, 29], copy: [19, 61, 62, 14], align: "center", art: [dot([62, 6, 31.5, 56], "c2"), dot([8, 44, 27, 48], "c3"), glass([13, 18, 74, 64])] },
		body: { title: [13, 20, 67, 18], copy: [13, 44, 67, 35], art: [dot([69, 11, 27, 48], "c2"), glass([8, 13, 78, 75]), rule(13, 39, 67, "c1")] },
		intent: ["서로 다른 깊이를 한 겹의 반투명 면으로 보여 준다. 읽는 자리는 항상 안정적이다.", "Show separation in depth with one translucent plane; keep the reading surface stable."],
		composition: ["표지는 중심의 판 한 장, 본문은 같은 판을 왼쪽으로 당겨 정렬한다. 깊이를 보여 줄 배경 도형은 판 바깥에서도 일부 보이게 둔다.", "Center one pane on the cover and offset it to the left on content slides. Keep part of the background geometry visible outside the pane so depth has a purpose."],
		surfaces: ["웹 우선: 판의 투명도를 낮추고 backdrop-filter로 뒤쪽만 흐린다. PPTX 우선: 예시처럼 판을 진한 단색 틴트와 밝은 가는 테두리로 대체한다. 어떤 배경에서도 글자 대비를 확인한다.", "Web: use a sufficiently opaque translucent fill with backdrop-filter behind the pane. PPTX: use the sample's solid tint and thin light outline instead. Check text contrast against every underlying background."],
		avoid: ["유리판을 여러 겹 쌓거나 글자에 흐림을 적용하지 않는다.", "Do not stack several glass panes or blur the text itself."],
		image: "soft-focus blue-toned light fields with no fine details behind text, no lettering",
	},
	{
		key: "flat", name: ["플랫 디자인", "Flat design"], sample: ["같은 방향으로", "Moving together"],
		colors: ["#152824", "#F2FAF6", "#00695B", "#B8DFD4", "#F7C763", "#2479A6"], type: [90, 55, 700], shape: [72, 12, 2],
		cover: { title: [7, 25, 47, 39], copy: [7, 70, 44, 15], art: [rect([56, 0, 44, 100], "c1"), rect([64, 18, 28, 28], "accent", round), rect([74, 49, 18, 20], "c2", round), rect([60, 64, 18, 22], "c3", round)] },
		body: { title: [8, 12, 81, 20], copy: [13, 40, 75, 43], art: [rect([7, 34, 86, 54], "c1", round), rect([8, 40, 2, 42], "accent", round)] },
		intent: ["명확한 정보 구역과 단색 형태만으로 관계를 전달한다.", "Use clean information regions and solid shapes to communicate relationships."],
		composition: ["표지는 제목과 두세 개의 단순한 도형으로 나눈다. 본문은 제목 아래 한 개의 색면에 관련 근거를 모으고, 비교가 필요할 때만 같은 폭으로 나눈다.", "Split the cover between type and two or three simple shapes. Inside, group related evidence on one color field; split it into equal widths only for comparisons."],
		surfaces: ["색면과 간격으로 구분한다. 채운 아이콘을 쓸 때는 같은 크기와 무게를 유지하고, 도표의 범주는 직접 이름을 붙인다.", "Separate by solid fill and spacing. Keep filled icons at a consistent visual weight and label chart categories directly."],
		avoid: ["그라데이션, 그림자, 유리 효과, 입체 아이콘을 쓰지 않는다.", "No gradients, shadows, glass effects, or dimensional icons."],
		image: "flat vector illustration with solid color regions and minimal details, no lettering",
	},
	{
		key: "material", name: ["머터리얼", "Material"], sample: ["더 가까운 지도", "A map within reach"],
		colors: ["#22213A", "#F8F5FF", "#4F489B", "#DDD7FA", "#C6DDEE", "#A59BDD"], type: [84, 52, 700], shape: [80, 28, 1],
		cover: { title: [11, 26, 48, 36], copy: [11, 68, 48, 13], art: [rect([7, 14, 86, 72], "c1", round), rect([66, 31, 21, 48], "c3", round), rect([65, 26, 21, 48], "c2", round), softPanel([64, 21, 21, 48]), rect([68, 28, 13, 5], "accent", "border-radius:100px"), rule(68, 39, 12), rule(68, 45, 9)] },
		body: { title: [11, 16, 77, 18], copy: [15, 45, 71, 31], art: [rect([7, 10, 86, 79], "c1", round), softPanel([11, 38, 78, 44])] },
		intent: ["바탕과 내용 면의 층을 나눠, 지금 읽을 곳이 어디인지 깊이로도 알려 준다.", "Use surface levels to distinguish the current reading plane from its background."],
		composition: ["표지에서는 큰 바탕 면 안에 제목과 한 장의 들린 도판. 본문에서는 제목을 바탕 면에 두고 근거 묶음을 도드라진 위쪽 면 하나에 담는다.", "Cover: keep the heading and one raised illustration on a large tonal surface. Inside, set the heading on the base surface and place the supporting evidence on one raised plane."],
		surfaces: ["톤 차이와 부드러운 모서리로 레이어 순서를 보인다. 실제 높낮이 의미가 있을 때만 바깥 그림자 한 겹을 보탠다.", "Use tonal elevation and soft corners to show layer order. Add a single soft outer shadow only when it clarifies actual depth."],
		avoid: ["모든 문단을 같은 카드로 만들거나 슬라이드에 앱 인터페이스를 흉내 내지 않는다.", "Do not put every paragraph in an equal card or turn the slide into faux app chrome."],
		image: "tonal layered illustration, crisp soft edges with one visual focus, no lettering",
	},
	{
		key: "neumorphism", name: ["뉴모피즘", "Neumorphism"], sample: ["표면의 감각", "The feel of a surface"],
		colors: ["#292A39", "#E6E7EE", "#4E4C86", "#FAFAFF", "#9294B2", "#BABBD1"], type: [90, 56, 600], shape: [84, 32, 1],
		cover: { title: [17, 30, 66, 28], copy: [19, 65, 62, 13], align: "center", art: [...relief(11, 17, 78, 66), rect([46, 60, 8, 0.5], "accent", "border-radius:100px")] },
		body: { title: [12, 14, 76, 19], copy: [16, 48, 68, 30], art: [...relief(11, 38, 78, 46)] },
		intent: ["표면과 같은 색의 판을 빛과 그늘 두 방향으로 살짝 들어 올린다. 글자만큼은 표면에서 분명히 분리한다.", "Lift a same-color panel with opposed highlight and shade, while keeping text well distinct from the surface."],
		composition: ["표지는 중앙의 양각판 하나, 본문은 바탕 위 제목과 그 아래 양각으로 들어 올린 근거 영역. 관련 없는 요소까지 입체로 만들지 않는다.", "Put one centered raised plate on the cover. Inside, set the title directly on the base and raise one field of related evidence beneath it."],
		surfaces: ["웹 우선: 같은 표면색에 상단 왼쪽 밝은 그림자와 하단 오른쪽 어두운 그림자를 한 쌍만 둔다. PPTX 우선: 예시처럼 오프셋된 단색 면 두 개로 가장자리를 만든다.", "Web: use one pair of light upper-left and dark lower-right shadows on the same fill as the background. PPTX: use two offset solid shapes to make the relief, as in the sample."],
		avoid: ["연한 글자와 회색 아이콘, 깊이 차이만으로 표현한 정보나 상태는 피한다.", "Avoid faint text or icons and never use depth alone to encode information or status."],
		image: "monochromatic molded clay surfaces lit from the upper left, no lettering",
	},
];

const find = (id: string) => STYLES.find(({ key }) => id === `rec-style-${key}` || id.startsWith(`rec-style-${key}-`));
export const styleSampleId = (id: string) => { const style = find(id); return style ? `rec-style-${style.key}` : null; };
export const styleSampleTitle = (id: string, lang: Settings["lang"]) => find(id)?.sample[lang === "ko" ? 0 : 1];

function layout(l: Layout, cover: boolean, ko: boolean) {
	const id = cover ? "title" : "titleContent";
	const ph = (box: Box, name: string, level: string, hint: string, v: string) =>
		`<div class="t-${level}" data-ph="${name}" data-ph-text="${hint}" style="${pos(box)};display:flex;flex-direction:column;justify-content:${v};text-align:${l.align ?? "left"};overflow-wrap:anywhere"${cover ? ' data-fit="shrink"' : ""}></div>`;
	return `<section class="slide" data-layout="${id}">\n${[
		...l.art,
		ph(l.title, "title", cover ? "display" : "title", ko ? "제목을 입력하세요" : "Click to add title", "center"),
		ph(l.copy, cover ? "subtitle" : "body", cover ? "subtitle" : "body", cover ? (ko ? "부제를 입력하세요" : "Click to add subtitle") : (ko ? "내용을 입력하세요" : "Click to add text"), "flex-start"),
	].join("\n")}\n</section>`;
}

export function stylePresets(lang: Settings["lang"]): Template[] {
	const i = lang === "ko" ? 0 : 1;
	return STYLES.map((s) => {
		const [ink, paper, accent, ...palette] = s.colors;
		const [display, title, weight] = s.type;
		const [margin, radius, stroke] = s.shape;
		const headings = i === 0 ? ["시각 방향", "표지와 본문", "색과 표면", "피할 것"] : ["Visual direction", "Cover and content", "Color and surfaces", "Avoid"];
		const guide = [s.intent, s.composition, s.surfaces, s.avoid].map((copy, j) => `### ${headings[j]}\n${copy[i]}`).join("\n\n");
		return {
			id: `rec-style-${s.key}`, name: s.name[i], size: { w: 1280, h: 720 },
			font: "Pretendard", headFont: "", ink, paper, accent, palette,
			scale: { display: { size: display, weight }, title: { size: title, weight }, subtitle: { size: 29, weight: 600 }, body: { size: 26, weight: 400 }, caption: { size: 18, weight: 400 } },
			margin, radius, stroke, shadow: ["material", "neumorphism"].includes(s.key) ? "soft" : "none", icon: s.key === "flat" || s.key === "bauhaus" ? "solid" : "line",
			guide, imageStyle: s.image,
			layouts: { title: layout(s.cover, true, i === 0), titleContent: layout(s.body, false, i === 0) },
			layoutList: LAYOUTS.map(({ id }) => ({ id })),
		};
	});
}
