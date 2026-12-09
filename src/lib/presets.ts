// 샘플 템플릿 — 앱에 담겨 나가는 템플릿 몇 벌. 처음 깐 사람에게 「기본」 한 벌만 있으면 어떤 모양이 되는지 고를 것이 없었다.
//
// 2026.12.02 : 세 벌을 더했다. 흔히 쓰는 발표 분위기(산뜻한 보고서 · 짙은 키노트 · 따뜻한 기획안)를
//   색 · 글자 위계 · 여백 · 모서리와 Claude 지침으로 새로 지었다. 다른 서비스의 템플릿 디자인 · 그림은 옮기지 않는다(재배포가 막혀 있다).
//   색은 바탕 위 대비를 맞췄다: 글자 14:1 이상 · 강조색 4:1 이상 (점검 audit.ts 가 낮은 대비를 걸러 낸다).
//   글꼴은 앱이 함께 쓰는 Pretendard 하나 · 굵기 400/600/700/800 만 쓴다 — PPTX 는 이 PC 에 깔린 글꼴로 나가 굵기 이름이 없으면 다른 글꼴로 바뀐다.
//
// 2026.12.03 : 포트폴리오 발표 세 벌을 맨 앞에 더했다(개발자 · 디자이너 · 면접 자기소개). 취업 · 이직 포트폴리오를 만드는 사람이 많은데
//   샘플이 보고서 · 키노트 · 기획안뿐이라 어울리는 것이 없었다. 지침은 포트폴리오에 늘 나오는 쪽(소개 · 기술 · 프로젝트 · 성과 · 연락처)의 자리를 정한다.
//
// 2026.12.03 : 산뜻한 파랑 보고서 · 짙은 남색 키노트 · 따뜻한 주황 기획안을 뺐다(사용자 요청). 이미 내 템플릿에 들인 것은 그대로 남는다.
// 2026.12.03 : 샘플을 내 템플릿에 들여도 샘플 줄에 그대로 남는다 — 들일 때 새 id(샘플 id + 「-」 + 꼬리)로 복사한다. 같은 샘플을 여러 번 들여 고쳐 쓸 수 있다.
//
// 2026.12.04 : 세로 이력서 두 벌(모던 · 클래식)을 더했다(사용자: 「세로 버전 이력서 같은 것도 템플릿 두 개만」). 쪽 크기는 A4 세로 794 × 1123 —
//   Template.size 로 새 덱의 쪽 크기가 된다. 시작 쪽은 이력서 + 경력기술서 / 이력서 + 자기소개서.
//
// 설정에 들어가지 않은 채로 「설정 › 템플릿」(처음 화면의 「템플릿 관리」) 갤러리에만 표지가 보인다 — 처음 화면 템플릿 줄에는 내지 않는다. 고르면 같은 id 로 설정의 템플릿 목록에 복사해 넣는다 —
//   그 뒤로는 사용자의 템플릿이라 고치고 지워도 된다. (2026.12.03 부터 샘플 id-꼬리 새 id 로 복사해, 샘플은 샘플 줄에 늘 남는다.)
import type { Settings, Template } from "./settings";
import { SCALE } from "./settings";
import { starterSlides } from "./starters";
import { stylePresets, styleSampleId } from "./stylePresets";

type Lang = Settings["lang"];
interface Preset extends Omit<Template, "name" | "guide"> { name: Record<Lang, string>; guide: Record<Lang, string> }

const PRESETS: Preset[] = [
	{
		id: "rec-dev-portfolio", name: { ko: "개발자 포트폴리오", en: "Developer portfolio" },
		font: "Pretendard", headFont: "", ink: "#111827", paper: "#FFFFFF", accent: "#0B7A47",
		palette: ["#16A34A", "#0F172A", "#64748B"],
		scale: { display: { size: 64, weight: 800 }, title: { size: 36, weight: 700 }, subtitle: { size: 22, weight: 600 }, body: { size: 19, weight: 400 }, caption: { size: 14, weight: 400 } },
		margin: 80, radius: 10, stroke: 1, shadow: "none", icon: "line", imageStyle: "깔끔한 앱 · 웹 화면 목업, 흰 바탕, 초록 포인트",
		guide: {
			ko: "- 표지: 이름을 크게(강조색 아님, 글자색), 그 위에 작은 강조색 글자로 직무(Backend Developer 등), 아래 한 줄 소개. 오른쪽 아래에 GitHub · 블로그 · 이메일을 작은 글자로.\n- 소개 쪽: 왼쪽에 사진 자리(둥근 모서리 사각), 오른쪽에 한 줄 소개와 강점 세 가지.\n- 기술 스택 쪽: Backend · Database · Infra · Collaboration 처럼 갈래별 한 줄, 기술 이름은 옅은 강조색 바탕의 작은 칩으로.\n- 프로젝트 쪽(프로젝트마다 한두 쪽): 위에 프로젝트 이름 · 기간 · 인원 · 내 역할. 왼쪽 절반은 화면 캡처 자리, 오른쪽은 문제 → 해결 → 성과 세 칸. 성과는 숫자(응답 시간 40% 단축 등)를 강조색으로 크게.\n- 마지막 쪽: 감사 인사와 연락처 · 링크.",
			en: "- Cover: the name large (in ink, not the accent), the role (e.g. Backend Developer) in small accent text above it, a one-line intro below. GitHub, blog and email in small text at bottom right.\n- About: a photo slot on the left (rounded rectangle), a one-line intro and three strengths on the right.\n- Tech stack: one line per group (Backend, Database, Infra, Collaboration), each technology as a small chip on a light accent tint.\n- Projects (one or two slides each): name, period, team size and my role at the top. Left half is a screenshot slot; right half has three blocks: problem, solution, result. Results as large accent numbers (e.g. 40% faster responses).\n- Last slide: thanks plus contact and links.",
		},
	},
	{
		id: "rec-design-portfolio", name: { ko: "디자이너 포트폴리오", en: "Designer portfolio" },
		font: "Pretendard", headFont: "", ink: "#141414", paper: "#F7F6F2", accent: "#D23A1F",
		palette: ["#1F1F1F", "#9A948A", "#E9E5DC"],
		scale: { display: { size: 80, weight: 800 }, title: { size: 40, weight: 700 }, subtitle: { size: 20, weight: 600 }, body: { size: 17, weight: 400 }, caption: { size: 13, weight: 400 } },
		margin: 64, radius: 0, stroke: 1, shadow: "none", icon: "line", imageStyle: "작업물을 돋보이게 하는 미니멀한 흑백 사진, 넓은 여백",
		guide: {
			ko: "- 작업물이 주인공이다. 한 쪽에 작업 하나, 그림을 쪽의 3분의 2 이상으로 크게 두고 글은 한쪽 가장자리에 작게.\n- 표지: 아주 큰 이름 한 줄과 작은 직무 · 연도. 장식은 강조색 짧은 가로선 하나만.\n- 작업 쪽: 작업 번호(01 · 02)를 강조색으로, 그 옆에 작업 이름 · 클라이언트 · 연도 · 맡은 일을 캡션 크기로. 설명은 세 줄 이내.\n- 과정을 보일 때는 같은 크기 그림 3~4장을 격자로(스케치 → 시안 → 완성).\n- 상자 · 그림자 · 둥근 모서리를 쓰지 않는다. 구역은 여백과 가는 선으로만 나눈다.",
			en: "- The work is the hero. One project per slide, the image filling at least two thirds of the slide, text small along one edge.\n- Cover: one very large name with a small role and year. The only decoration is one short accent rule.\n- Project slides: the project number (01, 02) in the accent, beside it name, client, year and role at caption size. At most three lines of description.\n- To show process, place 3 to 4 equal images in a grid (sketch, draft, final).\n- No boxes, shadows or rounded corners. Separate areas only with white space and thin rules.",
		},
	},
	{
		id: "rec-interview-intro", name: { ko: "면접 자기소개 발표", en: "Interview self-introduction" },
		font: "Pretendard", headFont: "", ink: "#F4F4F5", paper: "#17181C", accent: "#FFB547",
		palette: ["#7DD3FC", "#A3E635", "#A1A1AA"],
		scale: { display: { size: 68, weight: 800 }, title: { size: 40, weight: 700 }, subtitle: { size: 24, weight: 600 }, body: { size: 21, weight: 400 }, caption: { size: 15, weight: 400 } },
		margin: 88, radius: 12, stroke: 1.5, shadow: "none", icon: "line", imageStyle: "어두운 배경의 차분한 인물 · 작업 공간 사진, 따뜻한 빛",
		guide: {
			ko: "- 5~10분 발표용. 한 쪽에 한 메시지, 글은 적게 크게.\n- 표지: 「지원 직무 · 이름」과 한 줄 슬로건. 슬로건의 핵심 낱말 하나만 강조색.\n- 경력 · 경험 쪽: 가로 타임라인(연도 · 소속 · 한 줄 성과), 점과 연도는 강조색.\n- 강점 쪽: 강점 세 가지를 나란히 세 칸, 칸마다 근거 경험 한 줄.\n- 성과 쪽: 핵심 숫자 하나를 표지 제목만큼 크게 두고 그 아래 맥락 한 줄.\n- 마지막 쪽: 「왜 이 회사인가」 한 줄과 입사 후 하고 싶은 일 세 가지, 연락처.\n- 구역은 옅은 면(글자색 6% 섞음)으로 나누고 테두리 상자는 쓰지 않는다.",
			en: "- For a 5 to 10 minute talk. One message per slide; little text, set large.\n- Cover: the role applied for and the name, plus a one-line slogan with only one key word in the accent.\n- Career and experience: a horizontal timeline (year, organisation, one-line result) with accent dots and years.\n- Strengths: three strengths side by side, each with one line of supporting experience.\n- Results: one key number as large as the cover title, with one line of context below.\n- Last slide: one line on why this company, three things to do after joining, and contact details.\n- Separate areas with a faint fill (ink mixed in at 6%), never outlined boxes.",
		},
	},
	{
		id: "rec-resume-modern", name: { ko: "모던 이력서 (A4 세로)", en: "Modern resume (A4 portrait)" },
		font: "Pretendard", headFont: "", ink: "#1A1D23", paper: "#FFFFFF", accent: "#2F5BD3",
		palette: ["#2F5BD3", "#0F766E", "#64748B"],
		scale: { display: { size: 40, weight: 800 }, title: { size: 19, weight: 700 }, subtitle: { size: 15, weight: 600 }, body: { size: 13, weight: 400 }, caption: { size: 11.5, weight: 400 } },
		margin: 48, radius: 8, stroke: 1, shadow: "none", icon: "line", imageStyle: "밝은 배경의 단정한 증명사진",
		size: { w: 794, h: 1123 },
		guide: {
			ko: "- A4 세로(794 × 1123px) 이력서다. 쪽 하나가 종이 한 장이므로 글이 쪽 밖으로 넘치지 않게 줄이고, 넘치면 쪽을 나눈다.\n- 왼쪽 260px 띠(옅은 강조색 바탕)에 사진 · 연락처 · 기술 칩 · 자격 · 관심 분야. 갈래 이름은 작은 굵은 대문자 강조색.\n- 오른쪽 본문: 맨 위 직무(작은 강조색) · 이름(크게) · 두 줄 소개, 그 아래 경력 · 프로젝트 · 학력 · 수상. 항목마다 기간(캡션) · 이름(부제목) · 성과 글머리표 1~2줄. 성과는 숫자로.\n- 둘째 쪽은 경력기술서: 프로젝트마다 옅은 면 카드에 문제 → 해결 → 성과.\n- 장식 · 그림자 · 차트는 쓰지 않는다. 인쇄 · PDF 로 내보내기 좋게.",
			en: "- An A4 portrait resume (794 × 1123px). One slide is one sheet of paper: keep text inside the page and split into another page if it overflows.\n- A 260px left band (light accent tint) with photo, contact, skill chips, certificates and interests. Section labels in small bold uppercase accent.\n- Main column: role (small accent), name (large), a two-line intro, then experience, projects, education and awards. Each entry: dates (caption), name (subtitle), one or two bullet results with numbers.\n- Second page is career details: one light card per project with problem, solution and result.\n- No decoration, shadows or charts. Keep it print and PDF friendly.",
		},
	},
	{
		id: "rec-resume-classic", name: { ko: "클래식 이력서 (A4 세로)", en: "Classic resume (A4 portrait)" },
		font: "Pretendard", headFont: "", ink: "#1C1917", paper: "#FFFFFF", accent: "#7C2D12",
		palette: ["#7C2D12", "#44403C", "#A8A29E"],
		scale: { display: { size: 36, weight: 800 }, title: { size: 18, weight: 700 }, subtitle: { size: 15, weight: 700 }, body: { size: 13, weight: 400 }, caption: { size: 11.5, weight: 400 } },
		margin: 56, radius: 0, stroke: 1, shadow: "none", icon: "line", imageStyle: "흰 배경의 단정한 증명사진",
		size: { w: 794, h: 1123 },
		guide: {
			ko: "- A4 세로(794 × 1123px) 이력서다. 쪽 하나가 종이 한 장이므로 글이 쪽 밖으로 넘치지 않게 줄이고, 넘치면 쪽을 나눈다.\n- 한 단 구성: 맨 위 이름 · 지원 직무 · 연락처 한 줄, 오른쪽 위에 증명사진(3:4), 그 아래 강조색 굵은 가로선.\n- 갈래(학력 · 경력 · 기술 · 자격 · 수상)마다 왼쪽 120px 칸에 갈래 이름(강조색), 오른쪽에 「기간 | 내용」 줄. 갈래 사이는 가는 선.\n- 맨 아래 오른쪽에 「위 내용은 사실과 다름이 없습니다」 · 날짜 · 이름.\n- 둘째 쪽은 자기소개서: 번호 붙은 문항(성장 과정 · 지원 동기 · 장단점 · 포부)마다 제목과 4~5줄 문단, 줄 간격 넉넉히.\n- 둥근 모서리 · 색 면 · 그림자를 쓰지 않는다. 선과 여백으로만 나눈다.",
			en: "- An A4 portrait resume (794 × 1123px). One slide is one sheet of paper: keep text inside the page and split into another page if it overflows.\n- Single column: name, role applied for and one contact line at the top, an ID photo (3:4) top right, then a bold accent rule.\n- Each section (education, experience, skills, certificates, awards) has its name in a 120px left column (accent) and \"dates | details\" lines on the right. Thin rules between sections.\n- A signed statement with date and name at the bottom right.\n- Second page is a cover letter: numbered questions (background, motivation, strengths, goals), each a heading and a 4 to 5 line paragraph with generous line spacing.\n- No rounded corners, colour fills or shadows. Separate only with rules and white space.",
		},
	},
	// 2026.12.04 : 크기별 샘플: 카드뉴스(1:1 · 4:5) · 세로 발표(9:16). size 가 있어 같은 비율의 새 덱에서만 보인다 (formats.ts fitsSize).
	//   글자 위계는 그 크기에서 휴대폰으로 읽히는 값으로 따로 잡았다(1080 쪽의 본문 34px 은 휴대폰 화면에서 약 11pt)
	{
		id: "rec-card-square", name: { ko: "카드뉴스 (정사각)", en: "Card news (square)" }, size: { w: 1080, h: 1080 },
		font: "Pretendard", headFont: "", ink: "#191919", paper: "#FFFFFF", accent: "#C2410C",
		palette: ["#0F766E", "#1E3A8A", "#78716C"],
		scale: { display: { size: 92, weight: 800 }, title: { size: 60, weight: 800 }, subtitle: { size: 38, weight: 700 }, body: { size: 34, weight: 400 }, caption: { size: 24, weight: 400 } },
		margin: 96, radius: 28, stroke: 2, shadow: "none", icon: "solid", imageStyle: "밝고 단순한 평면 일러스트, 흰 바탕, 주황 포인트",
		guide: {
			ko: "- SNS 카드뉴스. 한 장에 한 메시지, 글은 두세 줄 안으로 크게. 넘겨 보며 읽으니 장마다 첫눈에 읽혀야 한다.\n- 표지: 짧은 분류 꼬리표(강조색) · 두 줄 안의 큰 제목 · 아래에 계정 이름과 「넘겨 보기 →」.\n- 본문 장: 위에 장 제목 한 줄, 가운데에 핵심 하나(큰 숫자 · 요점 세 개 · 그림 하나 중 하나). 요점은 옅은 강조색 면 위에 번호와 함께.\n- 숫자는 표지 제목보다 크게, 강조색으로. 출처는 장 아래 캡션 크기로.\n- 마지막 장: 요약 한 줄 · 저장 · 공유 권유 · 계정. 모든 장 아래 오른쪽에 쪽 번호(2 / 6).\n- 6~10장. 표 · 긴 문단 · 작은 글자는 쓰지 않는다.",
			en: "- Social media card news. One message per card, two or three lines at most, set large. Readers swipe, so each card must read at a glance.\n- Cover: a short accent tag, a large title within two lines, and the account name with \"Swipe →\" at the bottom.\n- Inner cards: one title line at the top and a single focus in the middle (a big number, three points, or one picture). Points sit on a light accent fill with their numbers.\n- Numbers larger than the cover title, in the accent. Sources at caption size at the bottom.\n- Last card: a one-line summary, a prompt to save and share, and the account. Card numbers (2 / 6) at bottom right on every card.\n- 6 to 10 cards. No tables, long paragraphs or small text.",
		},
	},
	{
		id: "rec-card-45", name: { ko: "카드뉴스 (세로 4:5)", en: "Card news (4:5)" }, size: { w: 1080, h: 1350 },
		font: "Pretendard", headFont: "", ink: "#F5F7FA", paper: "#102033", accent: "#FFD43B",
		palette: ["#7DD3FC", "#86EFAC", "#94A3B8"],
		scale: { display: { size: 96, weight: 800 }, title: { size: 62, weight: 800 }, subtitle: { size: 40, weight: 700 }, body: { size: 36, weight: 400 }, caption: { size: 26, weight: 400 } },
		margin: 96, radius: 28, stroke: 2, shadow: "none", icon: "solid", imageStyle: "어두운 남색 바탕의 선명한 평면 일러스트, 노란 포인트",
		guide: {
			ko: "- 세로 4:5 카드뉴스(피드에서 가장 크게 보이는 비율). 한 장에 한 메시지, 위에서 아래로 읽힌다.\n- 표지: 위에 짧은 꼬리표, 쪽 가운데보다 조금 아래에 큰 제목 두 줄, 맨 아래에 계정 · 「넘겨 보기 →」.\n- 본문 장: 위 3분의 1 에 장 제목, 아래 3분의 2 에 핵심 하나(큰 숫자 · 요점 셋 · 그림).\n- 강조는 노란 강조색 한 가지. 요점은 옅은 면 위에, 테두리 상자는 쓰지 않는다.\n- 마지막 장: 요약 · 저장 권유 · 계정. 모든 장 아래 오른쪽에 쪽 번호.",
			en: "- 4:5 portrait card news (the largest ratio in a feed). One message per card, read top to bottom.\n- Cover: a short tag at the top, a large two-line title a little below the middle, the account and \"Swipe →\" at the bottom.\n- Inner cards: the card title in the top third, one focus in the lower two thirds (a big number, three points or a picture).\n- Only the yellow accent for emphasis. Points on a light fill, never outlined boxes.\n- Last card: summary, a prompt to save, the account. Card numbers at bottom right on every card.",
		},
	},
	{
		id: "rec-story-916", name: { ko: "세로 발표 (9:16)", en: "Vertical deck (9:16)" }, size: { w: 720, h: 1280 },
		font: "Pretendard", headFont: "", ink: "#161616", paper: "#F4F1EA", accent: "#2B59C3",
		palette: ["#C2410C", "#15803D", "#78716C"],
		scale: { display: { size: 64, weight: 800 }, title: { size: 42, weight: 700 }, subtitle: { size: 28, weight: 600 }, body: { size: 24, weight: 400 }, caption: { size: 17, weight: 400 } },
		margin: 56, radius: 18, stroke: 1.5, shadow: "none", icon: "line", imageStyle: "따뜻한 종이 바탕의 차분한 사진, 세로 구도",
		guide: {
			ko: "- 휴대폰 · 세로 모니터로 보는 세로 발표. 위에서 아래로 한 줄기로 읽힌다.\n- 표지: 위에 작은 날짜 · 분류, 가운데에 큰 제목 두 줄과 한 줄 부제, 아래 절반에 대표 그림.\n- 본문 쪽: 맨 위에 쪽 제목, 그 아래 요점을 세로로 쌓는다(번호는 강조색 큰 글자). 가로로 두 칸 넘게 나누지 않는다.\n- 차트는 쪽 너비를 다 쓰고 높이를 짧게. 표는 두 열까지.\n- 마지막 쪽: 한 줄 마무리와 연락처.",
			en: "- A vertical deck viewed on phones or portrait monitors, read top to bottom in one stream.\n- Cover: a small date or tag at the top, a large two-line title and one-line subtitle in the middle, a key picture in the lower half.\n- Content slides: the title at the top, points stacked vertically below (numbers in large accent text). Never more than two columns side by side.\n- Charts use the full width and stay short. Tables at most two columns.\n- Last slide: one closing line and contact details.",
		},
	},
];

/** 견본 글 — 표지 · 미리보기 쪽에 넣는다. 「발표 제목 · 핵심을 한 줄로」 같은 두루 쓰는 글로는 포트폴리오 샘플이 어떤 발표인지 보이지 않았다 (2026.12.03).
 *  Template 에 넣지 않고 id 로 찾는다 — 설정에 저장되는 템플릿 꼴(.deckot 파일)을 바꾸지 않으려고. 샘플을 내 템플릿에 들여도 id 가 같아 그대로 보인다 */
export interface SampleText { title: string; lines: [string, string, string]; cap: string }
const SAMPLES: Record<string, Record<Lang, SampleText>> = {
	"rec-dev-portfolio": {
		ko: { title: "백엔드 개발자 포트폴리오", lines: ["Java · Spring Boot · AWS", "응답 시간 40% 단축", "4인 팀 · 백엔드 담당"], cap: "GitHub · 블로그 · 이메일" },
		en: { title: "Backend developer portfolio", lines: ["Java · Spring Boot · AWS", "40% faster responses", "Team of 4 · backend lead"], cap: "GitHub · blog · email" },
	},
	"rec-design-portfolio": {
		ko: { title: "브랜드 디자이너 포트폴리오", lines: ["01 브랜드 리뉴얼", "02 앱 화면 디자인", "03 패키지 디자인"], cap: "2024~2026 · 작업 12건" },
		en: { title: "Brand designer portfolio", lines: ["01 Brand renewal", "02 App UI design", "03 Packaging"], cap: "2024 to 2026 · 12 projects" },
	},
	"rec-resume-modern": {
		ko: { title: "백엔드 개발자 홍길동", lines: ["경력 · 프로젝트 · 학력", "성과는 숫자로", "둘째 쪽 경력기술서"], cap: "A4 세로 · 이력서 두 쪽" },
		en: { title: "Jane Doe, backend developer", lines: ["Experience · projects · education", "Results in numbers", "Page 2: career details"], cap: "A4 portrait · two pages" },
	},
	"rec-resume-classic": {
		ko: { title: "이력서 · 자기소개서", lines: ["학력 · 경력 · 자격", "기간 | 내용 한 줄씩", "둘째 쪽 자기소개서"], cap: "A4 세로 · 이력서 두 쪽" },
		en: { title: "Resume and cover letter", lines: ["Education · experience · certificates", "One line per entry", "Page 2: cover letter"], cap: "A4 portrait · two pages" },
	},
	"rec-interview-intro": {
		ko: { title: "문제를 끝까지 파고드는 개발자", lines: ["3년 경력 · 프로젝트 7개", "핵심 성과는 숫자 하나로", "왜 이 회사인가"], cap: "지원 직무 · 백엔드 개발" },
		en: { title: "A developer who digs to the root", lines: ["3 years · 7 projects", "One key number", "Why this company"], cap: "Applying for · backend developer" },
	},
	"rec-card-square": {
		ko: { title: "겨울철 산불 예방 수칙", lines: ["라이터 · 성냥은 두고 갑니다", "쓰레기를 태우지 않습니다", "연기를 보면 119"], cap: "@계정 이름 · 넘겨 보기 →" },
		en: { title: "Winter wildfire safety", lines: ["Leave lighters at home", "Do not burn waste", "See smoke? Call 119"], cap: "@account · Swipe →" },
	},
	"rec-card-45": {
		ko: { title: "월급 관리 다섯 가지", lines: ["통장을 셋으로 나눕니다", "고정비부터 줄입니다", "비상금 석 달 치"], cap: "@계정 이름 · 넘겨 보기 →" },
		en: { title: "Five money habits", lines: ["Split into three accounts", "Cut fixed costs first", "Three months of savings"], cap: "@account · Swipe →" },
	},
	"rec-story-916": {
		ko: { title: "새 서비스 출시 계획", lines: ["왜 지금인가", "첫해 목표", "함께할 일"], cap: "2027 · 1분기" },
		en: { title: "New service launch plan", lines: ["Why now", "Year-one goal", "What we need"], cap: "2027 · Q1" },
	},
};
/** 크기마다 대표 샘플 (2026.12.04): 새 덱 만들기에서 그 크기를 고르면 먼저 골라 둔다. 이력서처럼 쓰임이 좁은 샘플은 넣지 않는다 */
export const SIZE_SAMPLE: Partial<Record<string, string>> = { square: "rec-card-square", card45: "rec-card-45", portrait: "rec-story-916" };

/** 샘플 id — 샘플 자신이거나, 샘플에서 들인 내 템플릿(rec-…-꼬리)이면 그 샘플 id */
export const sampleIdOf = (id: string) => styleSampleId(id) ?? Object.keys(SAMPLES).find((k) => id === k || id.startsWith(k + "-")) ?? null;
/** 그 템플릿의 견본 글 — 없으면 null(두루 쓰는 견본 글을 쓴다) */
export const sampleText = (id: string, lang: Lang): SampleText | null => { const k = sampleIdOf(id); return k ? SAMPLES[k]?.[lang] ?? null : null; };

/** 지금 말의 샘플 템플릿 — 설정의 Template 꼴 그대로 */
export function presets(lang: Lang): Template[] {
	const samples = PRESETS.map((p) => {
		const starter = starterSlides(p.id, lang);
		return { ...p, scale: { ...SCALE, ...p.scale }, palette: [...p.palette], name: p.name[lang], guide: p.guide[lang], ...(starter ? { starter } : {}) };
	});
	return [...stylePresets(lang), ...samples];
}

/** 샘플 줄에 보일 샘플 템플릿 — 내 템플릿에 들였어도 늘 다 보인다. 샘플에 고친 값(settings.sampleEdits)을 얹는다 (2026.12.03) */
export function freshPresets(s: Pick<Settings, "lang" | "sampleEdits">): Template[] {
	return presets(s.lang).map((p) => ({ ...p, ...(s.sampleEdits?.[p.id] || {}), id: p.id }));
}
