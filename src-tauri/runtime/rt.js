// 슬라이드 런타임 — deck:// 이 슬라이드 HTML 을 내줄 때 </body> 앞에 끼워 넣는다 (원본 파일에는 없다).
// 앱 화면(부모 창)과 postMessage 로만 말한다. 슬라이드 좌표는 늘 1:1 픽셀(보통 1280×720)이다 — 확대 · 축소는 부모가 한다.
//
// 목차
//   pathOf · label        요소 ↔ 자식 번호 길 (원본 HTML 에 되쓸 때 같은 요소를 찾는다)
//   편집                  고르기 · 글자 고치기 · 옮기기 · 크기 손잡이 · 넣기 · 순서 · 맞춤 · 복제 · 복사 · 서식 (서식 띠 명령 cmd)
//                         · 글머리 기호 · 번호 · 표 넣기와 행 · 열 · 서식 복사 · 서식 지우기 · 기호 · 수식(eq · 두 번 누르면 eqEdit)
//                         · 도형 효과(fx: 그림자 · 네온 · 부드러운 가장자리 · 반사 · 입체 효과 --fx-bevel · 3차원 회전 --fx-3d)
//                         · 표 디자인 · 레이아웃 (tableSet: 선택 범위 · 표 스타일 · 음영 · 테두리 · 맞춤 · 여백 · 텍스트 방향 · 셀 분할)
//                         · 표 칸 글 고치기 동안 열 너비 붙잡기(holdCols) · 눈금선 보기(drawTblGrid: 편집 화면에만 점선)
//   message               부모 창이 보낸 말 처리
//   굽기                  bake — 브라우저가 그린 그대로 PNG (PowerPoint 가 같게 못 그리는 것 · 비교 검사)
//   PPTX 좌표 뽑기        color · runsOf(글자 조각과 줄 바꿈 자리) · extract — 도형으로 같게 그릴 수 있으면 도형, 아니면 굽기
//   자동 맞춤             data-fit — 넘칠 때 텍스트 크기 조정(shrink · 이 창에서만 줄인다) · 도형을 텍스트 크기에 맞춤(grow)
//   텍스트 방향 · 단 · 여백  writing-mode(tdir) · column-count(cols) · padding(inset). 뽑기에서 글상자 vert · numCol · 안쪽 여백으로 (colText 는 단을 나눈 문단들을 글상자 하나로)
//   개체 틀               레이아웃의 빈 개체 틀(data-ph)은 편집 화면에서만 점선 테두리 · 안내 글(::before) — 쇼 · 뽑기 · 굽기에는 없다 (layouts.ts)
//   그림 서식             자르기(object-view-box) · 가로 세로 비율 · 도형에 맞춰 자르기 · 밝기 · 대비 · 회색조(filter) · 원래대로. PPTX 는 그림 그대로 + 서식(picItem)
//                         강조색으로 다시 칠하기(recolorDefs · SVG 필터) · 배경 제거로 만든 그림으로 바꾸기(picFile)
//   차트                  data-chart(JSON) 로 SVG 그리기 · 리본 「차트」 명령(chart) · 뽑기에서 PowerPoint 차트 항목으로
//   머리글/바닥글         날짜 · 바닥글 · 슬라이드 번호를 쪽 위에 따로 그린다 (.slide 밖 — 원본에 되쓰지 않고 자식 번호 길도 그대로). 뽑기가 그 자리를 잰다
//   마스터 · 레이아웃 층  앱이 보낸 마스터 · 레이아웃 도형(layer)을 쪽 바탕 위 · 쪽 내용 아래에 깐다 (#deck-layer). 자식 번호 길 · 고르기 · 선택 창 · 뽑기 · 점검에서 빠지고 굽기에는 든다 (2026.12.02)
//   미디어                비디오 · 오디오 넣기(media) · 「재생」 탭(mediaSet · mediaPlay) · 쇼에서 클릭 순서 · 자동 실행
//   잉크                  리본 「그리기」 펜 · 연필 · 형광펜 · 지우개 · 점 지우개 · 올가미 — 그은 점을 앱에 넘기고(inkStroke) 다듬은 것을 받아(inkPut) 쪽에 넣는다
//                         · 점 지우개(inkErase → inkSplit) · 잉크를 수식으로(inkImage → eq {ink})
//   도형 병합 · 점 편집    사용자 지정 도형(data-shape="custom" · data-path) · 병합 요청(mergeGeo) · 결과 넣기(mergeApply) · 꼭짓점 끌기
//                         · 곡선 점(베지어 손잡이) · 점 추가 · 삭제 · 점 종류(ptOp) · 돌린 도형의 점 편집 · 도형 모양 변경(shapeTo)
//   모양 도형 그리기       윤곽선 · 그림자가 있는 모양 도형(data-deck-geo)을 ::before(바탕) · ::after(윤곽선 SVG) · drop-shadow 로 모양대로 그린다 (paintGeo)
//   회전 · 대칭            옮길 수 있는 요소면 흐름 배치도 돌리고 뒤집는다 (turnOf · 회전 손잡이 · rotate · rotateTo · flip)
//   선택 창               쪽의 개체 목록(objs) · 고르기 · 숨기기(data-hide) · 이름(data-name) · 겹침 순서 · Tab 으로 다음 개체
//                         · 계층 경로(trailOf · 상태 표시줄 경로 막대) · 누른 자리에 겹친 덩이(stackAt · 우클릭 「선택」) · 앱에서 올린 개체에 테(paneHover)
//   같은 것 · 선택 영역 색  지문(sigOf)이 같은 덩이를 모두 고르기(selectSame · Ctrl+Alt+A) · 고른 것(없으면 쪽)에 쓰인 색 목록(paintList)과
//                         한 색을 한꺼번에 바꾸기(swapPaint: 글자는 같은 색을 물려준 윗 요소에 · currentColor 그림은 그 SVG 의 글자 색에) · 2026.12.03
//   흐름 배치 · 자동 레이아웃  flex · grid 틀 안의 덩이를 끌면 놓은 틈으로 차례를 바꾼다(flowSlot · slotAt · dropSlot)
//                         · 고른 것을 가로 줄 · 세로 줄 · 격자 틀로 묶기(frameSel · Shift+A) · 틀의 방향 · 간격 · 맞춤 · 열 수(frameSet) · 풀기(unframeKids)
//   링크 · 대체 텍스트     도형 링크 · 동작 설정(data-link · data-link-hover) · 대체 텍스트(alt · aria-label · data-deco) · 쇼에서 누른 자리의 링크(linkAt)
//                         확대/축소(data-zoom) 넣기(zoomPut) · 미리 보기 그림 새로 읽기(zoomRefresh) · 「확대/축소」 서식 탭(zoomSet: 돌아가기 · 전환 시간 · 그림)
//   컴포넌트              인스턴스(data-comp)는 보라 테로 고르고, 고른 것이 든 인스턴스 id 를 서식 알림(sel.comp)에 싣는다. Ctrl+Alt+K 는 앱에 compKey, 앱이 「comp」 명령으로 돌려주면 여러 개는 묶어서 compGo (components.ts · 2026.12.03)
//   라이브 요소           슬라이드 안 <iframe src="../live/…"> (live.js 가 도는 웹 문서) — 썸네일에서 멈추기(pace) · 편집 중 누름 막기 · 굽기 때 지금 모습(liveShot)
//                         · HTML 내보내기용 그려진 문서(pageHtml)
//   애니메이션            data-anim 속성 읽기 · 리본 「애니메이션」 명령(anim) · 편집 화면의 차례 번호 · 쇼에서 한 번 누를 때마다 다음 묶음 재생
//
// 받는 말                         보내는 말
//   css                 CSS 만 다시 읽기       ready {w,h}
//   mode {mode}         view · pin · edit      hit {req, path, tag, text}
//   hit {req,x,y}       그 자리 요소 찾기       edit {path, html}         글자를 고쳤다
//   extract {req}       PPTX 용 좌표 뽑기      patch {path, style}       끌어 옮겼다 · 크기를 바꿨다
//   snapshot {req}      슬라이드 전체 굽기     snapshot {req, data}
//   audit {req}         감사용 서식 재기       audited {req, data}
//   settle {req}        다 그려지면 답         settled {req}             글꼴 · 자동 맞춤까지 끝났다 (앱이 옛 쪽 창을 걷는다)
//   html {req}          그려진 문서 (HTML 내보내기)  htmled {req, data: {html, base}}
//   liveRects {req}     라이브 요소 자리 (쇼)     liveRects {req, rects: [{x,y,w,h}]}
//   paints {req, whole} 선택 영역 색 목록         paints {req?, scope, picked, list: [{hex,alpha,n,kinds}], theme}   바꾼 뒤에는 req 없이 다시 보낸다
//   paintHover {key, whole}  그 색을 쓴 곳에 점선 테 (key 가 없으면 걷는다)
//   cmd selectSame · paintSwap {pairs: [{from, to}], whole}      sameFound {n}             같은 것을 몇 개 더 골랐는지
//                                              remove {path}             지웠다
//                                              extracted {req, data}
//                                              wheel {dy} · key {key}    휠 · 쪽 넘김 키 (무대가 쪽을 넘긴다)
//                                              menu {x, y, path, tag, text, pt, stack}  우클릭 — 앱이 그 자리에 메뉴를 연다 (pt: 점 편집 중 누른 점 · 선분 · stack: 그 자리에 겹친 덩이)
//   cmd {cmd, v}        서식 띠 명령           sel {info}                고른 것의 서식 (없으면 null)
//   anim {req,shown,play}  쇼: 앞 shown 묶음만 보이기 · play 면 마지막 묶음을 재생     animed {req, n, auto}
//   morphInfo {req}     형태 변환: 앞 쪽 개체의 자리 · 모양      morphed {req, items}
//   morphIn {req,items,dur}  형태 변환: 새 쪽에서 맞춰 움직이기  morphed {req, keys}
//   morphOut {keys}     형태 변환: 앞 쪽에서 맞은 개체 숨기기 · 바탕 비우기
//   morph {req, ops}    되돌리기: 원본 차이를 그 자리에 (morph.ts)   morphOk {req, ok}     ok 가 아니면 앱이 창을 새로 읽는다
//   triggerAt {req,x,y} 쇼: 그 자리의 트리거 개체를 눌렀으면 그 효과를 돌린다   triggered {req, hit}
//   animNames {req}     트리거로 고를 개체 목록                                   animNamed {req, list}
//   animPreview {from}  편집 화면에서 쪽의 효과를 차례로 한 번 (from 효과부터)        attr {path, attrs}    애니메이션 속성을 바꿨다
//   animPick {path,slot}  애니메이션 창에서 효과를 골랐다                            anims {list}          쪽의 효과 목록 (애니메이션 창)
//   badges {on}         편집 화면에 효과 차례 번호 (리본 「애니메이션」 탭)
//   tblGrid {on}        편집 화면에 표 눈금선 (리본 「레이아웃 › 눈금선 보기」 · mode 에도 tblGrid 로 온다)
//   cmd chart {insert|spec}  차트 넣기 · 고치기                                       attr {path, attrs}    data-chart 를 바꿨다
//   hf {date,num,footer}  머리글/바닥글 글 (없으면 지운다) — 앱이 덱의 값으로 쪽마다 정해 보낸다 (headerFooter.ts hfOf)
//   layer {req?, html}  마스터 · 레이아웃 층 HTML (빈 글이면 걷는다) — 그림을 다 읽으면 layered {req} (layer.ts)
//   snap {grid, guides} 끌기가 붙을 눈금 간격(px · 0 이면 끄기)과 안내선 {x, y} (리본 「보기 › 표시」 · grid.ts)
//   bleed {left, top}   무대 창만: 쪽 둘레 작업 영역 — 창 안에서 쪽을 그만큼 안쪽에 둔다. 주고받는 자리(hit · menu · selHit)는 그대로 쪽 기준
//                                              eqEdit {src}          수식을 두 번 눌렀다 — 앱이 수식 편집 상자를 연다
//                                              placing {kind}            넣기 중인 것 (끝나면 null)
//                                              append {html} · after {path, html} · order {path, to}  넣었다 · 복제했다 · 순서를 바꿨다
//                                              copy {html} · pasteReq    복사 · 붙여 넣기 (앱이 복사한 요소를 들고 있다)
(() => {
	const root = document.querySelector(".slide") || document.body;
	// 여러 요소를 한 번에 고치는 동안(together) 편집 메시지를 모았다가 batch 하나로 보낸다 — 파일 한 번 쓰기 · 되돌리기 한 칸 (2026.11.27)
	const EDITS = new Set(["edit", "patch", "remove", "append", "after", "order", "attr"]);
	// 2026.11.30 : 묶음 안의 서식 바꾸기 · 되쓰기는 손잡이 놓기 · 서식 알림(sel) · 고른 것 남기기(keep)를 끝에서 한 번만 한다(later).
	//              전에는 요소마다 해서, n 개를 맞춤 · 옮기면 레이아웃을 2n 번 다시 재고 앱이 무대 · 서식 띠를 n 번 다시 그렸다
	let batch = null, later = null;
	const post = (m) => { if (batch && EDITS.has(m.t)) batch.push(m); else parent.postMessage({ __deck: 1, ...m }, "*"); };
	const together = (fn) => {
		if (batch) return fn();
		batch = [];
		later = null;
		try { return fn(); }
		finally {
			const ops = batch, el = later;
			batch = null;
			later = null;
			if (el) keep(sel || el);
			if (ops.length === 1) post(ops[0]); else if (ops.length) post({ t: "batch", ops });
			if (el) { placeHandles(); announce(); }
		}
	};
	// 모양을 따라 그리는 도형(data-deck-geo · 「모양 도형의 윤곽선 · 그림자」)은 이 창에서 제 바탕 · 테두리 · 그림자를 끄고 ::before · ::after 로 그린다.
	// 그 요소를 잴 때는 표시를 잠깐 떼고 원래 계산 값을 준다 — 서식 띠 · 내보내기 · 서식 복사가 늘 원본 style 의 값을 읽게 (2026.12.02)
	const bare = (el, fn) => {
		const g = el.getAttribute("data-deck-geo");
		if (g == null) return fn();
		el.removeAttribute("data-deck-geo");
		try { return fn(); } finally { el.setAttribute("data-deck-geo", g); }
	};
	const css = (el) => {
		const s = getComputedStyle(el);
		if (!el.hasAttribute?.("data-deck-geo")) return s;
		return new Proxy(s, { get: (t, k) => { const v = bare(el, () => t[k]); return typeof v === "function" ? (...a) => bare(el, () => v.apply(t, a)) : v; } });
	};
	document.documentElement.style.overflow = "hidden";
	// 보이지 않는 쪽 창(미리 읽기 · 쪽 그림 굽기 · 모든 슬라이드 보기)은 끝없이 도는 CSS 움직임을 멈춘다.
	// 보이는 무대 · 슬라이드 쇼는 그대로 돈다. 한 번 도는 등장은 restMotion 이 이미 끝 모습으로 두었다 (2026.12.03)
	const quietCss = document.createElement("style");
	quietCss.textContent = "html[data-deck-quiet] :not(#deck-ui):not(#deck-ui *){animation-play-state:paused !important}";
	document.documentElement.append(quietCss);
	let paceOn = true;
	const pausedVid = new Set();
	const setPace = (on) => {
		if (paceOn === on) return;
		paceOn = on;
		document.documentElement.toggleAttribute("data-deck-quiet", !on);
		for (const v of document.querySelectorAll("video")) {
			if (!on && !v.paused) { pausedVid.add(v); v.pause(); }
			else if (on && pausedVid.has(v)) { pausedVid.delete(v); void v.play().catch(() => {}); }
		}
	};

	// 요소 → 슬라이드 뿌리부터의 자식 번호 길. 부모가 원본 HTML 을 DOMParser 로 읽어 같은 길로 찾아간다.
	// 마스터 · 레이아웃 층(#deck-layer)은 원본에 없는 뿌리 자식이라 빼고 센다 (2026.12.02)
	const LAYER = "deck-layer";
	const kidsOf = (e) => [...e.children].filter((c) => c.id !== LAYER);
	const pathOf = (el) => {
		const p = [];
		for (let e = el; e && e !== root; e = e.parentElement) {
			if (!e.parentElement || e.id === LAYER) return null;
			p.unshift(kidsOf(e.parentElement).indexOf(e));
		}
		return p;
	};
	const atPath = (p) => p.reduce((e, i) => (e ? kidsOf(e)[i] ?? null : null), root);
	// 고친 요소를 다시 그린 뒤에도 고른 채로 — 원본에 되쓰면 앱이 이 쪽을 새로 읽어(핫 리로드) 고른 것 · 키보드 자리가 사라진다.
	// 그러면 Enter 로 마친 뒤 Enter · F2 로 이어 고치지 못한다. 되쓰기 직전에 길을 적어 두고, 다시 뜬 무대 쪽이 edit 모드를 받으면 되살린다.
	// 쪽 목록 미리보기는 view 모드를 받으므로 되살리지 않는다 (2026.11.25)
	const KEEP = "deck-keep:" + location.pathname;
	// 2026.11.27 : 슬라이드가 sandbox(이름 없는 출처)에서 돌아 sessionStorage 가 막히므로 앱 화면에 맡긴다 (frames.ts keep · keepAsk)
	// 여러 개를 골랐으면 함께 고른 것도 적는다 — 옮긴 뒤 다시 읽은 쪽에서 하나만 남으면 이어서 맞춤 · 채우기를 할 수 없다
	// 그림 자르기 중이면 그것도 적는다 — 손잡이를 놓을 때마다 원본에 써서 쪽이 다시 읽히는데, 그때마다 자르기가 풀리면 한 번에 한 변씩만 자를 수 있다
	const keep = (el, others = el === sel ? more : []) => post({ t: "keep", key: KEEP, k: { path: pathOf(el), more: others.filter((x) => x.isConnected).map(pathOf), at: Date.now(), crop: cropping === el,
		cell: lastCell?.isConnected && el.contains(lastCell) ? pathOf(lastCell) : null, scope: tscope?.table === el ? tscope.kind : null } });
	const label = (el) => {
		const t = (el.innerText || el.getAttribute("alt") || "").replace(/\s+/g, " ").trim();
		return t.length > 60 ? t.slice(0, 60) + "…" : t;
	};

	// ── 편집 ── 서식 띠(앱 Ribbon.tsx)와 함께 PowerPoint 의 「홈 · 삽입」 도구 노릇을 한다
	//   고르기          상자(절대 위치 요소) 안을 눌러도 처음에는 상자를 고른다. 고른 상자를 다시 누르면 누른 자리 글 고치기 · 글이 없는 자리면 그 안의 요소 고르기
	//   글 고치기       두 번 누르기(누른 낱말이 골라진다) · 고른 상자를 한 번 더 누르기(누른 자리에 커서) · 고른 요소에서 Enter · F2(글 전체를 고른다)
	//   마치기 · 취소   Enter 또는 밖을 누르면 원본에 되쓴다 · Esc 는 고치기 전으로 · Shift+Enter 는 줄 바꿈(<br>)
	//   붙여 넣기       글자만 — 다른 문서의 서식(style · 글꼴 · 색)이 섞이면 PPTX 로 나갈 때 모양이 틀어진다
	//   옮기기 · 크기   끌기 · 방향키 1px(Shift 10px) · 손잡이 8개(모서리 + Shift 는 비율 지킴, 그림은 늘 지킴)
	//                   손잡이 위는 크기(손잡이가 채워지고 ↔ 커서), 상자 안 나머지는 옮기기(✥ 커서) 두 갈래뿐이다. 글을 고치는 동안에도 손잡이가 남고
	//                   테두리는 점선이 된다 — 그때 손잡이를 끌면 크기, 테두리 띠를 끌면 옮기기, 글 위는 글자 고르기(I 커서)
	// 2026.12.02 : 글 위 커서가 I자인데 끌면 상자가 옮겨지고, 글을 고치기 시작하면 손잡이가 사라져 언제 크기 · 옮기기가 되는지 알 수 없었다
	//              (사용자: 「선택된 글상자가 언제 크기 조정이 활성화되고 언제 이동이 활성화되는지 명확하지 않다」)
	//   넣기            서식 띠가 place 를 보내면 끌어서 글상자 · 도형 · 선을 그린다(누르기만 하면 기본 크기). 그림은 쪽 가운데에 바로
	//   요소            Delete 지우기 · Ctrl+D 복제 · Ctrl+C · Ctrl+V 복사 · 붙여 넣기(다른 쪽에도) · Ctrl+B · I · U
	// 2026.11.25 : 두 번 누르기만 있었고 Enter 가 <div> 를 끼워 넣고 Esc 도 저장했다 — 제목을 고치다 Enter 로 마치려 하면 구조가 깨졌다
	// 2026.11.25 : 서식 띠 · 넣기 · 손잡이 · 복제 · 복사를 더했다. 상자를 먼저 고르게 바꿨다 — 누른 글 조각만 골라져 도형 · 카드를 끌 수 없었다
	let mode = "view", sel = null, drag = null, edit = null, picked = 0, place = null, size = null, fresh = null, band = null, turn = null;
	// 함께 고른 다른 요소들 (sel 말고). 여러 개 고르기 (2026.11.27)
	let more = [];
	// 서식 복사: 띠의 붓을 누르면 고른 것의 서식을 들고 있다가, 다음에 누른 요소에 입힌다 (PowerPoint 서식 복사와 같이 한 번만)
	let painter = null;
	// 마지막으로 고친 표 칸 · 고치다 마친 자리에서 골라 둔 글자: 띠의 입력칸 · 메뉴를 누르면 고치기가 끝나(포커스가 떠나) 칸 · 고른 글자를 잃는다.
	// 그 뒤에 온 표 · 글꼴 명령이 그 자리에 닿게 기억해 둔다. 쪽을 다시 누르거나 다른 것을 고르면 버린다 (2026.11.27)
	let lastCell = null, lastRange = null;
	// 눈금선 보기 (레이아웃 › 눈금선 보기 · 2026.12.02)
	let tblGridOn = false;
	// 글을 고치는 동안 서식 띠가 바꾼 서식 (요소 → style). 고치는 중에 파일을 쓰면 앱이 쪽을 다시 읽어 고치던 글이 끊긴다 — 마칠 때 함께 쓴다
	const pending = new Map();
	const style = document.createElement("style");
	style.textContent = `
		[data-deck-edit] .slide *:hover { cursor: default }
		[data-deck-edit] [data-deck-sel] { outline: calc(1.5px / var(--deck-z, 1)) solid #e5482d !important; outline-offset: calc(1px / var(--deck-z, 1)) }
		/* 컴포넌트 인스턴스는 보라 테로 — 고친 것이 원본과 이어진 부품이라는 것이 보이게 (Figma 와 같은 색 · 2026.12.03) */
		[data-deck-edit] [data-comp][data-deck-sel] { outline-color: #9747ff !important }
		/* 선택 영역 색 판의 줄에 올린 동안 — 그 색을 쓴 곳 (paintMark) */
		[data-deck-edit] [data-deck-paint] { outline: calc(1.5px / var(--deck-z, 1)) dashed #2b6cb0 !important; outline-offset: calc(2px / var(--deck-z, 1)) }
		/* 같은 것 n 칩에 올린 동안 — 함께 고를 것들 (sameShow) */
		[data-deck-edit] [data-deck-same] { outline: calc(1.5px / var(--deck-z, 1)) dashed #e5482d !important; outline-offset: calc(1px / var(--deck-z, 1)) }
		[data-deck-edit] [data-deck-tsel] { background-image: linear-gradient(rgba(229,72,45,.18), rgba(229,72,45,.18)) !important }
		[data-deck-edit] [contenteditable=true] { outline: calc(1.5px / var(--deck-z, 1)) dashed #e5482d !important; cursor: text }
		[data-deck-edit] [data-deck-ebox] { outline: calc(1.5px / var(--deck-z, 1)) dashed #e5482d !important; outline-offset: calc(1px / var(--deck-z, 1)) }
		[data-deck-edit] [data-deck-ebox] [contenteditable=true]:not(td, th) { outline: none !important }
		[data-deck-edit][data-deck-cur=text] .slide *:hover { cursor: text }
		[data-deck-edit][data-deck-cur=move] .slide:hover, [data-deck-edit][data-deck-cur=move] .slide *:hover { cursor: move }
		[data-deck-place], [data-deck-place] * { cursor: crosshair !important }
		[data-deck-paint], [data-deck-paint] * { cursor: copy !important }
		[data-deck-ink=pen] .slide, [data-deck-ink=pen] .slide *, [data-deck-ink=pencil] .slide, [data-deck-ink=pencil] .slide *, [data-deck-ink=highlighter] .slide, [data-deck-ink=highlighter] .slide * { cursor: crosshair !important }
		[data-deck-ink=eraser] .slide, [data-deck-ink=eraser] .slide *, [data-deck-ink=pointEraser] .slide, [data-deck-ink=pointEraser] .slide * { cursor: cell !important }
		[data-deck-ink] #deck-ui .hov { display: none !important }
		#deck-layer { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; height: 100% !important; margin: 0 !important; z-index: -1 !important; pointer-events: none !important; overflow: hidden }
		#deck-layer * { pointer-events: none !important; outline: none !important }
		.slide:has(> #deck-layer) { isolation: isolate }
		#deck-ui { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2147483647; pointer-events: none }
		#deck-ui .h { position: absolute; width: calc(10px / var(--deck-z, 1)); height: calc(10px / var(--deck-z, 1)); margin: calc(-5px / var(--deck-z, 1)) 0 0 calc(-5px / var(--deck-z, 1)); box-sizing: border-box; background: #fff; border: calc(1.5px / var(--deck-z, 1)) solid #e5482d; border-radius: calc(2px / var(--deck-z, 1)); pointer-events: auto }
		#deck-ui .h[data-dir]::before, #deck-ui .spin::before { content: ""; position: absolute; inset: calc(-5px / var(--deck-z, 1)) }
		#deck-ui:not(.crop) .h[data-dir]:hover, #deck-ui .spin:hover { background: #e5482d }
		#deck-ui .guide { position: absolute; background: #d6336c; display: none }
		#deck-ui .guide.gv { width: calc(1px / var(--deck-z, 1)) !important } #deck-ui .guide.gh { height: calc(1px / var(--deck-z, 1)) !important }
		#deck-ui .gap { position: absolute; display: none; box-sizing: border-box; border: 0 solid #d6336c }
		#deck-ui .gap.gh { height: calc(9px / var(--deck-z, 1)); margin-top: calc(-4.5px / var(--deck-z, 1)); border-left-width: calc(1px / var(--deck-z, 1)); border-right-width: calc(1px / var(--deck-z, 1)); background: linear-gradient(#d6336c, #d6336c) center / 100% calc(1px / var(--deck-z, 1)) no-repeat }
		#deck-ui .gap.gv { width: calc(9px / var(--deck-z, 1)); margin-left: calc(-4.5px / var(--deck-z, 1)); border-top-width: calc(1px / var(--deck-z, 1)); border-bottom-width: calc(1px / var(--deck-z, 1)); background: linear-gradient(#d6336c, #d6336c) center / calc(1px / var(--deck-z, 1)) 100% no-repeat }
		#deck-ui .hov { position: absolute; box-sizing: border-box; border: calc(1px / var(--deck-z, 1)) solid rgba(229,72,45,.32); display: none }
		#deck-ui .slot { position: absolute; display: none; background: #E5482D; border-radius: calc(2px / var(--deck-z, 1)); box-shadow: 0 0 0 calc(1px / var(--deck-z, 1)) #fff }
		#deck-ui .hov.far { border: calc(2px / var(--deck-z, 1)) solid rgba(229,72,45,.7) }
		#deck-ui .scope { position: absolute; box-sizing: border-box; border: calc(1px / var(--deck-z, 1)) dashed rgba(229,72,45,.55); display: none }
		#deck-ui .ghost { position: absolute; box-sizing: border-box; border: calc(1px / var(--deck-z, 1)) dashed #e5482d; background: rgba(229,72,45,.06) }
		#deck-ui .spin { border-radius: 50%; cursor: grab }
		::highlight(deck-find) { background-color: #ffd84d; color: #111 }
		[data-deck-anim-hide] { visibility: hidden !important }
		html:not([data-deck-showall]) [data-hide] { visibility: hidden !important }
		[data-deck-fit="kids"] > * { zoom: var(--deck-fit, 1) }
		[data-deck-fit="self"] { font-size: calc(var(--deck-fit-fs) * var(--deck-fit, 1)) !important }
		[data-fit="grow"] { height: auto !important }
		[data-deck-edit] [data-ph] { outline: 1px dashed rgba(128,128,128,.5); outline-offset: -1px }
		[data-deck-edit] [data-ph]:empty::before { content: attr(data-ph-text); color: var(--muted, #999); opacity: .75 }
		#deck-ui .tg { position: absolute; box-sizing: border-box; border: 0 dashed rgba(70,110,200,.65) }
		#deck-ui .tg.h { height: 0; margin-top: -.5px; border-top-width: 1px } #deck-ui .tg.v { width: 0; margin-left: -.5px; border-left-width: 1px }
		#deck-ui.crop .h { background: #111; border-color: #fff; border-radius: 0 }
		#deck-ui .cropbg { position: absolute; opacity: .35; pointer-events: none; outline: 1px dashed #e5482d }
		#deck-hf { position: absolute; pointer-events: none; z-index: 2147483646; font-family: var(--font, sans-serif); color: var(--muted, #888); font-size: 14px; line-height: 1.3 }
		#deck-hf > div { position: absolute; bottom: max(10px, calc(var(--margin-b, var(--margin, 48px)) * 0.36)); white-space: nowrap }
		#deck-hf .dt { left: var(--margin-l, var(--margin, 48px)) }
		#deck-hf .ft { left: 25%; right: 25%; text-align: center }
		#deck-hf .sn { right: var(--margin-r, var(--margin, 48px)); text-align: right }
		#deck-ui .ab { position: absolute; min-width: 15px; height: 15px; padding: 0 3px; box-sizing: border-box; background: #fff; border: 1px solid #8a8a8a; color: #333; font: 600 10px/13px system-ui, sans-serif; text-align: center; border-radius: 2px }
		#deck-ui .ab.em { border-color: #d4a017 } #deck-ui .ab.out { border-color: #c0392b }
		#deck-ui .ab.on { background: #e5482d; border-color: #e5482d; color: #fff }
		#deck-ui .ab.trig { background: #fff3c4; border-color: #c99a00; color: #7a5a00; }
		#deck-ui .spin:active { cursor: grabbing }
		#deck-ui .adj { position: absolute; width: calc(10px / var(--deck-z, 1)); height: calc(10px / var(--deck-z, 1)); margin: calc(-5px / var(--deck-z, 1)) 0 0 calc(-5px / var(--deck-z, 1)); box-sizing: border-box; background: #ffd84a; border: calc(1.5px / var(--deck-z, 1)) solid #7a5a00; border-radius: 50%; pointer-events: auto; cursor: pointer; z-index: 1 }
		#deck-ui .adj::before { content: ""; position: absolute; inset: calc(-5px / var(--deck-z, 1)) }
		#deck-ui .adj:hover { background: #ffc400 }
		.slide iframe { pointer-events: none }
		[data-deck-live] .slide iframe { pointer-events: auto }`;
	document.head.appendChild(style);
	// 손잡이 · 그리는 틀은 .slide 밖(<html> 바로 밑)에 둔다 — 쪽 안에 두면 자식 번호 길이 원본과 어긋나고 굽기 · 뽑기에 섞인다
	const ui = document.createElement("div");
	ui.id = "deck-ui";
	const DIRS = { nw: "nwse", n: "ns", ne: "nesw", e: "ew", se: "nwse", s: "ns", sw: "nesw", w: "ew" };
	const handles = Object.entries(DIRS).map(([d, c]) => {
		const h = document.createElement("div");
		h.className = "h";
		h.dataset.dir = d;
		h.style.cursor = c + "-resize";
		h.style.display = "none";
		ui.appendChild(h);
		return h;
	});
	// 안쪽 덩이를 골랐으면 그 윗 덩이를 옅은 점선으로 — 지금 어느 단계에 들어와 있는지 (#175)
	const scopeBox = document.createElement("div");
	scopeBox.className = "scope";
	ui.appendChild(scopeBox);
	// 마우스를 올린 덩이 — 누르면 골라질 것. 전에는 맨 안쪽 요소(:hover)에 테가 떠 누르면 다른 것이 골라졌다 (#175)
	const hovBox = document.createElement("div");
	hovBox.className = "hov";
	ui.appendChild(hovBox);
	// 흐름 배치 안에서 끌 때 들어갈 틈 (drawSlot)
	const slotBar = document.createElement("div");
	slotBar.className = "slot";
	ui.appendChild(slotBar);
	const ghost = document.createElement("div");
	ghost.className = "ghost";
	ghost.style.display = "none";
	ui.appendChild(ghost);
	const spin = document.createElement("div");
	spin.className = "h spin";
	spin.style.display = "none";
	ui.appendChild(spin);
	// 붙기 안내선 — 세로 하나 · 가로 하나
	// 방향 이름은 gv · gh — 손잡이 class(.h)와 겹치면 손잡이 서식(크기 · 테두리 · 음수 여백)을 받아 가로 안내선 · 간격 표시가 화면 5px 비껴 그려졌다 (2026.12.02)
	const [gx, gy] = ["gv", "gh"].map((k) => { const g = document.createElement("div"); g.className = "guide " + k; ui.appendChild(g); return g; });
	// 같은 간격 표시 — 간격마다 양 끝 눈금이 있는 짧은 선 (PowerPoint 의 간격 맞춤 표시). 한 번에 넷까지 (가로 둘 · 세로 둘)
	const gaps = [0, 1, 2, 3].map(() => { const g = document.createElement("div"); g.className = "gap"; ui.appendChild(g); return g; });
	document.documentElement.appendChild(ui);
	const P = (v) => Math.round(v) + "px";
	// 화면 배율 — 이 창은 쪽 픽셀로 그려져 앱이 통째로 줄여 보인다(transform). 앱이 알려 준다 (Workspace.tsx SlideFrame scale).
	// 붙기 범위 · 끌기 시작 거리 · 손잡이 크기처럼 손이 느끼는 값은 쪽 픽셀이 아니라 화면 픽셀로 정해야 배율과 상관없이 같다.
	// 2026.12.02 : 쪽 픽셀로 정해 두어 60% 로 보면 손잡이가 7px, 확대하면 붙기가 너무 멀리서 끌어당겼다
	let zoomK = 1;
	/** 화면 n 픽셀 = 쪽 몇 픽셀 */
	const scr = (n) => n / zoomK;
	const zoomCss = document.createElement("style");
	document.head.appendChild(zoomCss);
	const setZoomK = (k) => {
		zoomK = Math.min(8, Math.max(0.05, +k || 1));
		zoomCss.textContent = `:root { --deck-z: ${zoomK} }`;
		placeHandles();
		liveSync();
	};

	// 글자 크기 · 자간 단축키를 연달아 누르면 파일 쓰기를 한 번으로 모은다. select 보다 먼저 두어, 고르기를 바꾸기 전에 남은 것을 쓴다.
	// holdPost 이면 setStyle 은 화면만 고치고 파일은 아직 쓰지 않는다
	let flushFmt = () => {};
	let holdPost = false;
	// 서식 창 밀대를 끄는 중: 글을 고치는 중이면 끌기 앞 모습을 한 번만 찍는다(liveMark). noMark 인 동안은 editMark 가 찍지 않는다 (2026.12.04)
	let liveMark = false, noMark = false;
	/** 끌기 앞 모습 (liveMark 와 함께) · 처음 값에 놓으면 되돌린다 */
	let liveSnap = null;
	const select = (el, others = []) => {
		flushFmt();
		if (sel) sel.removeAttribute("data-deck-sel");
		for (const x of more) x.removeAttribute("data-deck-sel");
		lastRange = null;
		if (lastCell && !(el && (el === lastCell || el.contains(lastCell)))) lastCell = null;
		sel = el;
		if (cropping && cropping !== el) cropping = null;
		more = el ? others.filter((x) => x !== el && x.isConnected) : [];
		if (sel) sel.setAttribute("data-deck-sel", "");
		for (const x of more) x.setAttribute("data-deck-sel", "");
		placeHandles();
		announce();
	};
	// ── 여러 개 고르기 ── Shift · Ctrl 누르기로 더하고 빼기 · 빈 곳에서 끌어 범위 고르기 · Ctrl+A. 첫째(sel)가 서식 띠에 보이는 기준이다
	/** 고른 것 모두 (첫째가 맨 앞). 하나만 골랐으면 [sel] */
	const picks = () => (sel ? [sel, ...more.filter((x) => x.isConnected && x !== sel)] : []);
	/** 누른 요소를 고른 것에 더하거나 뺀다 */
	const togglePick = (el) => {
		if (!sel) return select(el);
		const all = picks();
		if (all.includes(el)) { const rest = all.filter((x) => x !== el); return select(rest[0] || null, rest.slice(1)); }
		// 한 요소와 그 안의 요소를 함께 고르면 옮길 때 두 번 옮겨진다 — 감싼 쪽만 남긴다
		const keepOut = all.filter((x) => !x.contains(el) && !el.contains(x));
		if (!keepOut.length) return select(el);
		select(keepOut[0], [...keepOut.slice(1), el]);
	};
	/** 이 요소만 보이는가. 조상은 호출하는 쪽이 이미 보이는 것으로 확인했다 — visible 은 요소마다 뿌리까지 계산 스타일을 다시 읽는다 */
	const shown = (el) => {
		const s = css(el);
		return s.display !== "none" && s.visibility !== "hidden" && +s.opacity !== 0;
	};
	/** 범위 안에 통째로 든 요소 중 가장 바깥 것들. 범위에 걸치기만 한 요소는 그 안을 더 본다 (PowerPoint 범위 고르기) */
	const inside = (R) => {
		const S = root.getBoundingClientRect(), out = [];
		// 뿌리가 숨으면 아래도 숨는다 (visible 이 조상까지 보는 것과 같다). 보이는 부모의 자식은 자기 스타일만 보면 된다
		if (!visible(root)) return out;
		const walk = (p) => {
			for (const c of p.children) {
				if (c.id === "deck-ui" || c.id === LAYER || !shown(c)) continue;
				const r = c.getBoundingClientRect();
				if (r.width < 1 && r.height < 1) continue;
				const x = r.left - S.left, y = r.top - S.top;
				const full = x >= R.x - 0.5 && y >= R.y - 0.5 && x + r.width <= R.x + R.w + 0.5 && y + r.height <= R.y + R.h + 0.5;
				const hit = x < R.x + R.w && x + r.width > R.x && y < R.y + R.h && y + r.height > R.y;
				if (full && canMove(c)) out.push(groupOf(c));
				else if (hit) walk(c);
			}
		};
		walk(root);
		return [...new Set(out)];
	};
	// ── 덩이 ── 고르기 · 선택 창 · 묶기 · 모두 고르기가 함께 쓰는 단위 (2026.12.02 · #175 #176).
	//   덩이   옮길 수 있는 요소(canMove). 자식 하나뿐인 감싸기 칸은 그 자식과 한 덩이로 접고 바깥 것으로 센다 (shapeOf 와 같은 기준)
	//   틀     쪽을 가득 덮는 틀(Claude 가 짓는 쪽에 흔하다). 누르기 · 모두 고르기 · Tab 은 건너뛰고 그 안의 덩이를 첫 단위로 본다
	//   단계   고른 덩이의 윗 덩이 안을 누르면 그 단계의 덩이를 고른다 — 카드 하나를 골라 들어가면 곁의 카드도 카드 단위로 (Figma 와 같다)
	//   들어가기 · 나오기   여러 덩이를 품은 상자는 그룹처럼 상자부터 고르고, 두 번 누르면 · Enter 면 한 단계 안으로, Esc 면 한 단계 밖으로. Alt+누르기는 가장 안쪽을 바로
	/** 쪽을 가득 덮는 틀들 — 바깥부터. 쪽 넓이의 90% 넘게 덮고 그 안에 덩이가 있는 요소 하나뿐일 때 한 겹씩 들어간다.
	 *  전에는 「자식이 둘 넘는 외톨이」였다 — 쪽에 문단 둘인 글상자 하나만 있어도 그 글상자를 틀로 보고 문단을 골랐다 */
	let frameMemo = null, frameGen = 0, frameDirty = false, chromeWait = 0;
	// 쪽 구조(자식 · class · 손을 뗀 뒤의 style)가 바뀌기 전에는 틀을 다시 재지 않는다.
	// 끌기 · 크기 · 회전은 프레임마다 style 만 바꾸는데, 250ms 마다 쪽 전체를 다시 재면 그때 끊긴다 (2026.12.03)
	new MutationObserver((recs) => {
		for (const r of recs) {
			const t = r.target;
			if (t.nodeType === 1 && (t.id === "deck-ui" || t.closest?.("#deck-ui"))) continue;
			if (r.type === "attributes") {
				const n = r.attributeName || "";
				// 자리 · 크기(style)와 고르기 표시는 틀이 누구인지를 바꾸지 않는다. 방향키 · 끌기마다 쪽을 다시 재지 않게 건너뛴다.
				// 나타내기 · 숨기기로 덮는 틀이 바뀌는 것은 아래 1.5초 갱신이 따라잡는다
				if (n === "style" || n.startsWith("data-deck-")) continue;
			}
			frameGen++;
			frameDirty = true;
			if (!busy()) frameMemo = null;
			return;
		}
	}).observe(root, { subtree: true, childList: true, attributes: true });
	const frames = () => {
		// 끄는 중에는 지난 틀을 그대로 쓴다. 멈추면 구조가 바뀐 뒤에만, 아니면 1.5초마다 한 번(움직임으로만 나타났다 사라지는 요소) 다시 잰다
		if (frameMemo && busy()) return frameMemo.v;
		if (frameMemo && !frameDirty && frameMemo.gen === frameGen && performance.now() - frameMemo.at < 1500) return frameMemo.v;
		frameDirty = false;
		const S = root.getBoundingClientRect(), out = [];
		let all = inside({ x: 0, y: 0, w: S.width, h: S.height });
		while (all.length === 1 && !all[0].hasAttribute("data-group") && !all[0].matches(NOTEXT)) {
			const r = all[0].getBoundingClientRect(), kids = [...all[0].children].filter((c) => canMove(c) && shown(c));
			if (!kids.length || r.width < S.width * 0.9 || r.height < S.height * 0.9) break;
			out.push(all[0]);
			all = kids;
		}
		frameMemo = { at: performance.now(), gen: frameGen, v: out, top: all };
		return out;
	};
	/** 쪽의 개체들 — 틀 안의 덩이들. 누르기 · 모두 고르기의 첫 단위 */
	const topItems = () => { frames(); return frameMemo.top.filter((x) => x.isConnected); };
	const isFrame = (el) => frames().includes(el);
	/** 덩이의 바깥 것 — 자식 하나뿐인 감싸기 칸까지 오른다. 쪽 뿌리 · 틀에서 멈춘다 */
	const outerOf = (x) => {
		while (!movable(x) && x.parentElement && x.parentElement !== root && root.contains(x.parentElement) && x.parentElement.children.length === 1 && !isFrame(x.parentElement)) x = x.parentElement;
		return x;
	};
	/** 덩이의 안쪽 것 — 자식 하나뿐이면 그 자식까지 내려간다 (outerOf 의 거꾸로) */
	const innerOf = (x) => {
		while (x.children.length === 1 && canMove(x.children[0]) && !movable(x.children[0])) x = x.children[0];
		return x;
	};
	/** 덩이 안의 덩이들 (그린 차례). 런타임이 만든 것 · 스크립트 · 마스터 층은 뺀다 */
	const unitKids = (u) => [...innerOf(u).children].filter((c) => c.id !== LAYER && !/^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName) && !c.hasAttribute("data-deck-gen") && canMove(c));
	/** 윗 덩이 — 쪽 뿌리 · 틀 바로 아래면 null */
	const unitUp = (u) => {
		const p = u?.parentElement;
		if (!p || p === root || !root.contains(p) || isFrame(p)) return null;
		return outerOf(p);
	};
	/** 덩이 u 안에서 t 를 품은 바로 아래 덩이 */
	const kidAt = (u, t) => unitKids(u).find((c) => c === t || c.contains(t)) || null;
	// ── 흐름 배치 안에서 끌어 차례 바꾸기 ── (2026.12.03)
	//   flex · grid 틀 안의 덩이를 끌면 어긋나게 옮기지 않고, 놓은 자리의 이웃 사이로 차례를 옮긴다 (Figma 자동 레이아웃과 같다).
	//   끄는 동안은 요소가 손을 따라오고, 들어갈 틈에 강조색 막대가 선다. 놓으면 끌기 전 style 로 돌리고 원본에는 order 하나만 쓴다.
	//   전에는(#175) position: relative 어긋남으로 옮겨 이웃과 겹쳤고, 차례를 바꾸려면 선택 창에서 줄을 끌어야 했다. 조금씩 비키기는 방향키가 그대로 맡는다
	/** 끌어 차례를 바꿀 수 있는 흐름 덩이면 {par, sibs, mode, rev, k0}. mode — row(가로 flex) · col(세로 flex) · grid(읽는 차례: 줄 바꿈 flex · 격자) */
	const flowSlot = (el) => {
		if (!el || movable(el) || isFrame(el) || !canMove(el)) return null;
		const par = el.parentElement;
		if (!par || !(par === root || root.contains(par))) return null;
		const ps = css(par);
		// flex · grid 틀 안만 — 보통 흐름(세로로 쌓인 블록) 안의 덩이는 #184 처럼 어긋나게 옮긴다. 카드 안 제목을 따로 옮기는 길이 남는다
		if (!/flex|grid/.test(ps.display)) return null;
		const sibs = [...par.children].filter((c) => c !== el && c.id !== LAYER && !/^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName) && !c.hasAttribute("data-deck-gen") && canMove(c) && !movable(c) && visible(c));
		if (!sibs.length) return null;
		const grid = ps.display.includes("grid"), flex = ps.display.includes("flex"), colDir = flex && ps.flexDirection.startsWith("column");
		const mode = grid || ps.flexWrap !== "nowrap" ? "grid" : colDir ? "col" : "row";
		const kids = [...par.children];
		return { par, sibs, mode, rev: flex && ps.flexDirection.endsWith("reverse"), k0: sibs.filter((c) => kids.indexOf(c) < kids.indexOf(el)).length };
	};
	/** (x, y) 에 놓으면 들어갈 틈 — 그 앞에 오는 이웃 수 (이웃은 문서 차례) */
	const slotAt = (f, x, y) => f.sibs.filter((c) => {
		const r = c.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
		if (f.mode === "row") return f.rev ? x < cx : x > cx;
		if (f.mode === "col") return f.rev ? y < cy : y > cy;
		return y > r.bottom || (y >= r.top && x > cx);
	}).length;
	/** 틈 k 에 막대를 그린다 — 가로 배치는 세로 막대, 세로 쌓기는 가로 막대. k 가 제자리면 걷는다 */
	const drawSlot = (f, k) => {
		if (!f || k == null || k === f.k0) { slotBar.style.display = "none"; return; }
		const a = f.sibs[k - 1]?.getBoundingClientRect(), b = f.sibs[k]?.getBoundingClientRect(), w = scr(3);
		// 줄이 바뀌는 틈(격자 · 줄 바꿈)은 뒤 것의 앞 가장자리에 — 두 줄 사이 가운데는 빈 곳이라 어디로 들어가는지 안 보인다
		const sameLine = a && b && (f.mode !== "grid" || Math.abs(a.top - b.top) < 2);
		let L, T, W, H;
		if (f.mode === "col") {
			const y = sameLine ? (f.rev ? (a.top + b.bottom) / 2 : (a.bottom + b.top) / 2) : b ? (f.rev ? b.bottom + w : b.top - w) : f.rev ? a.top - w : a.bottom + w;
			const xs = [a, b].filter(Boolean);
			L = Math.min(...xs.map((r) => r.left)); W = Math.max(...xs.map((r) => r.right)) - L; T = y - w / 2; H = w;
		} else {
			const lead = f.rev && f.mode === "row";
			const x = sameLine ? (lead ? (a.left + b.right) / 2 : (a.right + b.left) / 2) : b ? (lead ? b.right + w : b.left - w) : lead ? a.left - w : a.right + w;
			const ys = sameLine ? [a, b] : [b || a];
			T = Math.min(...ys.map((r) => r.top)); H = Math.max(...ys.map((r) => r.bottom)) - T; L = x - w / 2; W = w;
		}
		Object.assign(slotBar.style, { display: "block", left: L + "px", top: T + "px", width: W + "px", height: H + "px" });
	};
	/** 끌기를 놓았다 — 끌기 전 style 로 돌리고, 틈이 바뀌었으면 그 자리로 옮겨 원본에 order 를 쓴다 */
	const dropSlot = (d) => {
		const f = d.flow, el = d.el;
		slotBar.style.display = "none";
		if (d.style0 == null) el.removeAttribute("style"); else el.setAttribute("style", d.style0);
		if (d.slot == null || d.slot === f.k0 || !el.isConnected) return false;
		const from = pathOf(el), next = f.sibs[d.slot] || null;
		el.remove();
		if (next) f.par.insertBefore(el, next); else f.sibs[f.sibs.length - 1].after(el);
		// 차례 번호는 원본의 자식 차례 — 쪽 뿌리면 원본에 없는 마스터 · 레이아웃 층을 빼고 센다 (kidsOf)
		post({ t: "order", path: from, to: kidsOf(f.par).indexOf(el) });
		keep(el);
		return true;
	};
	/** 바탕 · 테두리 · 그림자로 그려지는 상자인가 — 풀면 그 꾸밈이 사라진다 */
	const decorated = (el) => {
		const s = css(el);
		return !!color(s.backgroundColor) || s.backgroundImage !== "none" || s.boxShadow !== "none" || ["Top", "Right", "Bottom", "Left"].some((k) => s["border" + k + "Style"] !== "none" && parseFloat(s["border" + k + "Width"]) > 0);
	};
	const selectAll = () => { const all = topItems(); if (all.length) select(all[0], all.slice(1)); };

	// ── 같은 것 모두 선택 · 선택 영역 색 ── (Figma 「Select matching layers」 · 「Selection colors」 · 2026.12.03)
	/** 같은 것의 지문. 클래스가 있으면 태그 + 클래스다: Claude 가 짓는 쪽은 같은 부품(카드 · 배지 · 제목)에 같은 클래스를 단다.
	 *  클래스가 없으면(가져온 PPTX · 손으로 넣은 상자) 그려진 서식으로 가른다: 상자는 바탕 · 테두리 · 모서리, 글은 첫 글자의 글꼴 · 크기 · 굵기 · 색 */
	const sigOf = (el) => {
		const cls = typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean).sort().join(".") : "";
		if (cls) return el.tagName + "." + cls;
		if (el.tagName === "IMG" || el.tagName.toLowerCase() === "svg") return el.tagName + (el.hasAttribute("data-icon") ? ":icon" : "");
		const s = css(el), rn = firstRun(el), ts = rn ? css(rn) : null;
		const side = (k) => (s.getPropertyValue(`border-${k}-style`) === "none" ? "" : s.getPropertyValue(`border-${k}-width`) + color(s.getPropertyValue(`border-${k}-color`))?.hex);
		return [el.tagName, color(s.backgroundColor)?.hex, s.backgroundImage === "none" ? "" : "img", side("top"), side("left"), s.borderTopLeftRadius, el.getAttribute("data-shape") || "",
			ts ? [ts.fontFamily, ts.fontSize, ts.fontWeight, color(ts.color)?.hex].join(",") : ""].join("|");
	};
	/** 고를 수 있는 덩이인가 — 앱이 그린 것 · 층 · 숨긴 것 · 차트 안(차트가 다시 그린다)은 빼고 */
	const pickable = (x) => x !== root && !x.closest("#deck-ui, #" + LAYER + ", [data-deck-gen], [data-hide], [data-chart] *") && (canMove(x) || x.tagName === "IMG" || x.matches("svg[data-icon]")) && visible(x);
	/** 고른 것과 지문이 같은 덩이들 — 고른 것 안팎의 요소 · 이미 찾은 것 안의 요소는 빼, 같은 단계의 것만 남는다.
	 *  2026.12.03 : 미니 도구 모음의 「같은 것 n」 칩이 고를 때마다 수를 묻는다 — 고른 것 · 쪽이 그대로면 잠깐 지난 값을 쓴다 (쪽의 요소마다 서식을 잰다) */
	let sameMemo = null;
	const sameOf = (base) => {
		if (sameMemo && sameMemo.at > performance.now() - 400 && sameMemo.base.length === base.length && sameMemo.base.every((x, i) => x === base[i])) return sameMemo.v;
		const sigs = new Set(base.map(sigOf));
		// 클래스가 있으면 그 클래스만 찾는다. 쪽의 모든 요소 서식을 재면 고를 때마다 끊긴다 (2026.12.03)
		const classed = base.every((el) => typeof el.className === "string" && el.className.trim());
		let nodes;
		if (classed) {
			try {
				const q = [...new Set(base.flatMap((el) => String(el.className).trim().split(/\s+/).filter(Boolean).map((c) => "." + CSS.escape(c))))].join(",");
				nodes = q ? root.querySelectorAll(q) : [];
			} catch { nodes = root.querySelectorAll("*"); }
		} else nodes = root.querySelectorAll("*");
		const hits = [...nodes].filter((x) => !base.some((b) => b === x || b.contains(x) || x.contains(b)) && sigs.has(sigOf(x)) && pickable(x));
		const v = hits.filter((x) => !hits.some((y) => y !== x && y.contains(x)));
		sameMemo = { at: performance.now(), base: [...base], v };
		return v;
	};
	// 클래스가 없는 쪽(가져온 PPTX)의 전체 측정은 한가할 때로 미룬다. 칩 수는 selPatch 로 나중에 맞춘다
	let sameShown = 0, sameHold = null, sameIdle = 0, sameIdleRic = false;
	const sameIdleCancel = () => {
		if (!sameIdle) return;
		if (sameIdleRic) cancelIdleCallback(sameIdle); else clearTimeout(sameIdle);
		sameIdle = 0;
	};
	const sameCount = (base) => {
		if (!base.length) { sameIdleCancel(); sameShown = 0; sameHold = null; return 0; }
		if (sameMemo && sameMemo.at > performance.now() - 400 && sameMemo.base.length === base.length && sameMemo.base.every((x, i) => x === base[i])) return sameMemo.v.length;
		if (base.every((el) => typeof el.className === "string" && el.className.trim())) { sameIdleCancel(); sameShown = sameOf(base).length; sameHold = base; return sameShown; }
		const held = sameHold && sameHold.length === base.length && sameHold.every((x, i) => x === base[i]);
		if (!held) { sameShown = 0; sameHold = base; }
		if (!sameIdle) {
			const run = () => {
				sameIdle = 0;
				const b = sameHold;
				if (!b || edit) return;
				const now = picks();
				if (now.length !== b.length || now.some((x, i) => x !== b[i])) return;
				const n = sameOf(b).length;
				if (n === sameShown) return;
				sameShown = n;
				post({ t: "selPatch", same: n });
			};
			if (window.requestIdleCallback) { sameIdleRic = true; sameIdle = requestIdleCallback(run, { timeout: 320 }); }
			else { sameIdleRic = false; sameIdle = setTimeout(run, 48); }
		}
		return sameShown;
	};
	/** 같은 것 모두 선택 — 더 고를 것이 없으면 앱이 「같은 것이 없습니다」를 알린다 (칩은 있을 때만 서니 키로 부른 때다) */
	const selectSame = () => {
		const base = picks();
		if (!base.length) return;
		if (edit) edit.el.blur();
		sameShow(false);
		const add = sameOf(base);
		if (!add.length) return post({ t: "sameFound", n: 0 });
		select(base[0], [...base.slice(1), ...add]);
	};
	/** 칩에 마우스를 올린 동안 더 고를 것들에 점선 테 — 누르기 전에 범위가 보이게 */
	const sameShow = (on) => {
		for (const x of root.querySelectorAll("[data-deck-same]")) x.removeAttribute("data-deck-same");
		if (on && sel && !edit) for (const x of sameOf(picks())) x.setAttribute("data-deck-same", "");
	};

	/** 색을 쓰는 자리 — 범위 안 요소마다 글자 · 바탕 · 테두리 · SVG 채우기 · 윤곽선. 그라데이션 · 그림자 색은 세지 않는다.
	 *  글자 색은 제 글을 가진 요소에서만 센다: 물려받은 색까지 세면 감싸는 상자마다 한 번씩 더 세어진다 */
	const PAINTED = /^(path|rect|circle|ellipse|line|polyline|polygon|text|tspan)$/;
	const paintUses = (scope) => {
		const out = [];
		// color() 는 못 읽는 값(url(#그라데이션) 같은 것)을 검정으로 읽는다 — 색 값만 넘긴다
		const col = (v) => (/^(rgb|#|color\(|oklch|hsl|lab|lch)/.test(v || "") ? color(v) : null);
		for (const top of scope) for (const x of [top, ...top.querySelectorAll("*")]) {
			if (x.closest("#deck-ui, #" + LAYER + ", [data-deck-gen], [data-chart], script, style") || !visible(x)) continue;
			const s = css(x);
			if (x.namespaceURI === "http://www.w3.org/2000/svg") {
				if (!PAINTED.test(x.tagName)) continue;
				const f = col(s.fill), k = col(s.stroke);
				if (f) out.push({ el: x, k: "fill", c: f });
				if (k && parseFloat(s.strokeWidth) > 0) out.push({ el: x, k: "stroke", c: k });
				continue;
			}
			if (ownText(x)) { const c = col(s.color); if (c) out.push({ el: x, k: "color", c }); }
			const bg = col(s.backgroundColor);
			if (bg) out.push({ el: x, k: "background-color", c: bg });
			for (const side of ["top", "right", "bottom", "left"]) {
				if (s.getPropertyValue(`border-${side}-style`) === "none" || !(parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0)) continue;
				const c = col(s.getPropertyValue(`border-${side}-color`));
				if (c) out.push({ el: x, k: `border-${side}-color`, c });
			}
		}
		return out;
	};
	/** 색 범위 — 고른 것, 없거나 whole 이면 쪽 전체 (판의 「고른 것 · 이 슬라이드」 · 2026.12.03) */
	let paintWhole = false;
	const paintScope = () => (sel && !paintWhole ? picks() : [root]);
	const ckey = (c) => c.hex + (c.alpha < 1 ? "/" + c.alpha : "");
	/** 테마 색 — 변수 이름 → 그려지는 색(hex). color-mix 로 지은 --muted · --line · --soft 도 그려진 값으로 견준다 */
	const THEME_VARS = ["--ink", "--paper", "--accent", "--muted", "--line", "--soft", "--c1", "--c2", "--c3", "--c4", "--c5", "--c6"];
	const themeHex = () => {
		const out = {}, rs = getComputedStyle(document.documentElement);
		for (const v of THEME_VARS) {
			if (!rs.getPropertyValue(v).trim()) continue;
			const c = color(rgbOf(`var(${v})`));
			if (c && c.alpha === 1) out[v] = c.hex;
		}
		return out;
	};
	/** 범위에 쓰인 색 목록 — 많이 쓴 것부터. kinds 는 어디에 쓰였는지 (글자 · 바탕 · 테두리 · 그림). theme 은 테마 색 (판이 테마 밖 색을 가린다) */
	const paintList = () => {
		const m = new Map();
		for (const u of paintUses(paintScope())) {
			const key = ckey(u.c), it = m.get(key) || { hex: u.c.hex, alpha: u.c.alpha, n: 0, kinds: [] };
			it.n++;
			const kind = u.k === "color" ? "text" : u.k === "background-color" ? "fill" : u.k.startsWith("border") ? "line" : "svg";
			if (!it.kinds.includes(kind)) it.kinds.push(kind);
			m.set(key, it);
		}
		return { scope: sel && !paintWhole ? "sel" : "slide", picked: sel ? picks().length : 0, list: [...m.values()].sort((a, b) => b.n - a.n), theme: themeHex() };
	};
	/** 판의 줄에 올린 색을 쓰는 곳에 점선 테 — key 가 없으면 걷는다 */
	const paintMark = (key) => {
		for (const x of root.querySelectorAll("[data-deck-paint]")) x.removeAttribute("data-deck-paint");
		if (!key) return;
		for (const u of paintUses(paintScope())) if (ckey(u.c) === key) (u.el.namespaceURI === "http://www.w3.org/2000/svg" ? u.el.ownerSVGElement || u.el : u.el).setAttribute("data-deck-paint", "");
	};
	/** SVG 채우기 · 윤곽선이 currentColor 에서 오는가 — 그러면 그 SVG 의 글자 색을 바꾼다 (아이콘마다 길 수십 개에 fill 을 박지 않게) */
	const fromCurrent = (el, k) => {
		for (let x = el; x && x.namespaceURI === "http://www.w3.org/2000/svg"; x = x.parentElement) {
			const v = x.style.getPropertyValue(k) || x.getAttribute(k);
			if (v) return /^currentcolor$/i.test(v.trim()) ? el.ownerSVGElement || el.closest("svg") : null;
		}
		return null;
	};
	/** 범위 안에서 색을 바꾼다 — pairs 는 [{from, to}]. 여럿이어도 한 걸음으로 쓴다(판의 「테마 밖 색 모두 바꾸기」). 반투명 색은 그 투명도를 지킨다 */
	const swapPaint = (pairs) => {
		pairs = (Array.isArray(pairs) ? pairs : []).filter((p) => p && p.from && typeof p.to === "string" && p.to);
		if (!pairs.length) return;
		if (edit) edit.el.blur();
		paintMark(null);
		const scope = paintScope(), want = new Map(pairs.map((p) => [ckey(p.from), p]));
		const put = new Map();
		const set = (el, k, val) => put.set(el, { ...(put.get(el) || {}), [k]: val });
		const inScope = (x) => scope.some((s) => s === x || s.contains(x));
		for (const u of paintUses(scope)) {
			const key = ckey(u.c), p = want.get(key);
			if (!p) continue;
			const val = p.from.alpha < 1 ? `color-mix(in srgb, ${p.to} ${Math.round(p.from.alpha * 100)}%, transparent)` : p.to;
			if (u.k === "color") {
				// 같은 색을 물려준 윗 요소까지 오른다 — 목록 항목마다가 아니라 목록 하나에 쓴다. 쪽 뿌리와 범위 밖은 넘지 않는다
				let o = u.el;
				while (o.parentElement && o.parentElement !== root && inScope(o.parentElement) && ckey(color(css(o.parentElement).color) || { hex: "", alpha: 1 }) === key) o = o.parentElement;
				set(o, "color", val);
			} else if (u.k === "fill" || u.k === "stroke") {
				const svg = fromCurrent(u.el, u.k);
				if (svg) set(svg, "color", val); else set(u.el, u.k, val);
			} else set(u.el, u.k, val);
		}
		if (!put.size) return;
		together(() => { for (const [el, st] of put) setStyle(el, st); });
		post({ t: "paints", ...paintList() });
	};
	/** 요소가 든 묶음 중 가장 바깥 묶음 (묶음 안 요소를 누르면 묶음째 고른다) */
	const groupOf = (el) => { let g = el; for (let e = el; e && e !== root; e = e.parentElement) if (e.hasAttribute?.("data-group")) g = e; return g; };
	const movable = (el) => !!el && el !== root && el.nodeType === 1 && ["absolute", "fixed"].includes(css(el).position);
	/** 끌어 옮기고 크기를 바꿀 수 있는 요소 — 절대 위치 상자, 그리고 흐름 배치(flex · grid · 보통 흐름)의 덩이 요소.
	 *  흐름 요소는 position: relative 와 left · top 어긋남으로 옮긴다. 이웃 요소의 자리는 그대로이고, 내보내기는 그린 자리를 재므로 PPTX 도 같다.
	 *  2026.11.25 : Claude 가 짓는 쪽은 대부분 흐름 배치라 절대 위치만 옮기게 하면 끌어 옮기기가 거의 먹지 않았다 */
	const canMove = (el) => {
		if (!el || el === root || el.nodeType !== 1 || !root.contains(el)) return false;
		if (movable(el)) return true;
		const s = css(el);
		return s.display !== "inline" && s.display !== "contents" && !s.display.startsWith("table") && ["static", "relative"].includes(s.position);
	};
	/** 옮기기 시작점 — 지금 left · top 과, 흐름 요소라 옮길 때 position: relative 를 붙여야 하는지 */
	const posOf = (el) => {
		const s = css(el), abs = movable(el);
		return { l: parseFloat(s.left) || (abs ? el.offsetLeft : 0), t: parseFloat(s.top) || (abs ? el.offsetTop : 0), rel: s.position === "static" };
	};
	/** 옮긴 뒤 원본에 쓸 style — 붙인 position: relative 도 함께 */
	const posPatch = (el, keys) => {
		const st = el.style.position ? { position: el.style.position } : {};
		for (const k of keys) st[k] = el.style[k];
		return st;
	};
	/** 끄는 동안은 소수 픽셀로 두고, 놓을 때 반올림한다. 매 움직임마다 정수로 끊으면 확대해서 보면 한 칸씩 뛴다 (2026.12.02) */
	const roundBox = (el, keys) => {
		for (const k of keys) {
			const n = parseFloat(el.style[k]);
			if (Number.isFinite(n)) el.style[k] = Math.round(n) + "px";
		}
	};
	/** 상자 — 그 요소부터 위로 처음 만나는 절대 위치 요소. 글상자 · 도형 · 카드처럼 통째로 옮기는 단위 */
	const boxOf = (el) => { for (let e = el; e && e !== root && e !== document.body; e = e.parentElement) if (movable(e)) return groupOf(e); return null; };
	/** 글을 고치는 동안 손잡이를 다는 상자 — 고치는 글을 담은 가장 가까운 절대 위치 요소, 없으면 옮길 수 있는 그 글 요소.
	 *  boxOf 와 달리 묶음째가 아니다: 묶음 안 도형의 글을 고치다 손잡이를 끌면 그 도형만 바뀐다 (PowerPoint 와 같다) */
	const editBoxOf = (el) => { for (let e = el; e && e !== root && e !== document.body; e = e.parentElement) if (movable(e)) return e; return canMove(el) ? el : null; };
	/** 채우기 · 윤곽선 · 세로 맞춤이 닿는 요소 — 도형 안 글(외동 자식)을 골랐거나 고치는 중이면 그 도형 */
	const shapeOf = (el) => { let x = el; while (!movable(x) && x.parentElement && x.parentElement !== root && x.parentElement.children.length === 1) x = x.parentElement; return x; };
	/** 돌리고 뒤집는 요소 — 옮길 수 있는 요소면 다 (절대 위치 상자 · 흐름 배치의 덩이). 도형 안 글을 골랐으면 그 도형, 흐름 요소면 고른 그 요소.
	 *  transform 은 배치를 바꾸지 않아 흐름 요소를 돌려도 이웃 자리는 그대로다. shapeOf 는 외동 자식이면 감싼 칸까지 올라가 고른 것과 다른 것이 돈다.
	 *  2026.12.02 : 절대 위치 상자만 돌렸다 — Claude 가 짓는 쪽은 대부분 흐름 배치라 거의 돌릴 수 없었다 (끌어 옮기기 2026.11.25 와 같은 기준으로 넓혔다) */
	const turnOf = (el) => { const b = el && shapeOf(el); return b && movable(b) ? b : canMove(el) ? el : null; };
	// 수식(data-eq)은 글로 고치지 않는다 — MathML 안을 글자 고치기로 건드리면 식이 깨지고 원문(data-eq)과 어긋난다. 두 번 누르면 수식 편집 상자가 뜬다
	const NOTEXT = "img, svg, table, video, canvas, iframe, math, [data-eq], [data-media]";
	const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
	// 글을 고칠 수 있는 요소 — 그림 · 표처럼 글 상자로 다루지 않는 것을 품지 않고, 글이 있거나 비어 있는 것(빈 도형 · 새 글상자).
	// 비어 있어도 선 · 띠처럼 납작한 것은 뺀다 — 고르고 Enter 를 누르면 선 안에 커서가 서서 선이 부푼다
	const editable = (el) => !!el && el !== root && root.contains(el) && !el.matches(NOTEXT) && !el.querySelector(NOTEXT) &&
		(!!(el.innerText || "").trim() || (el.children.length === 0 && shapeOf(el).getBoundingClientRect().height >= 8));
	/** 누른 자리에서 고칠 글 덩이 — 글 조각(span · b …)이면 그것을 품은 덩이까지 오르고, 외동 자식만 둔 상자면 그 자식까지 내려간다 */
	const textAt = (t, lim) => {
		let x = t;
		while (x && x !== lim && x !== root && INLINE.has(x.tagName)) x = x.parentElement;
		while (x && x.children.length === 1 && !ownText(x) && !INLINE.has(x.children[0].tagName) && !x.children[0].matches(NOTEXT)) x = x.children[0];
		// 목록 문단이면 목록 전체를 고친다: Enter 로 다음 항목을 이어 쓰려면 문단들을 담은 그릇이 고치는 자리여야 한다
		const li = x?.closest?.("[data-li]");
		if (li && li.parentElement && li.parentElement !== root && root.contains(li) && editable(li.parentElement)) x = li.parentElement;
		return editable(x) ? x : null;
	};
	/** 원본에 쓸 HTML — 런타임이 붙인 표시(고름 · 고치는 중)를 걷는다 */
	const clean = (el) => {
		const c = el.cloneNode(true);
		for (const x of [c, ...c.querySelectorAll("*")]) { x.removeAttribute("data-deck-sel"); x.removeAttribute("data-deck-ebox"); x.removeAttribute("contenteditable"); x.removeAttribute("data-deck-anim-hide"); x.removeAttribute("data-deck-tsel"); x.removeAttribute("data-deck-fit"); x.removeAttribute("data-deck-geo"); x.removeAttribute("data-deck-mine"); x.style?.removeProperty("--deck-fit"); x.style?.removeProperty("--deck-fit-fs"); if (x.getAttribute("style") === "") x.removeAttribute("style"); }
		// 차트 그림은 런타임이 그린 것이다 — 원본에는 값(data-chart)만 남긴다
		for (const g of c.querySelectorAll("[data-deck-gen]")) g.remove();
		// 점 지우개가 긋는 동안 씌운 가림 — 화면에서만 쓴다 (eraseMask)
		for (const g of c.querySelectorAll("mask[id^=erase]")) g.remove();
		for (const g of c.querySelectorAll("[mask^='url(#erase']")) g.removeAttribute("mask");
		return c;
	};

	/** 표 디자인 · 레이아웃 탭이 보일 값 — 표(또는 그 칸)를 골랐을 때. cell 은 지금 칸(글을 고친 칸)이 있을 때만 */
	const tblInfo = (el) => {
		const inCell = el.closest?.("td, th");
		const td = inCell && root.contains(inCell) ? inCell : lastCell?.isConnected && el.contains(lastCell) ? lastCell : null;
		const table = (td || el).closest?.("table");
		if (!table || !root.contains(table)) return null;
		const cs = td ? css(td) : null;
		const dir = !cs ? null : cs.writingMode === "sideways-lr" ? "vert270" : cs.writingMode.startsWith("vertical") ? (cs.textOrientation === "sideways" ? "vert" : "stack") : "horz";
		return {
			style: table.getAttribute("data-tbl-style"), opts: (table.getAttribute("data-tbl-opts") ?? "hdr").split(/\s+/).filter(Boolean),
			scope: tscope?.table === table ? tscope.kind : "cell",
			cell: td ? {
				dir, align: cs.textAlign === "start" ? "left" : cs.textAlign === "end" ? "right" : cs.textAlign, valign: cs.verticalAlign,
				pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((x) => Math.round(parseFloat(x) * 10) / 10),
				rowH: Math.round(td.parentElement.getBoundingClientRect().height), colW: Math.round(td.getBoundingClientRect().width), merged: td.colSpan > 1 || td.rowSpan > 1,
				// 칸의 바탕 색 (표 디자인 › 음영의 지금 색). 표 명령 뒤에는 표를 고른 채 칸만 기억하므로 고른 것의 채우기와 다르다 (2026.12.04)
				fill: color(cs.backgroundColor)?.hex || null,
			} : null,
		};
	};
	/** 고른 글자 범위의 첫 글자를 품은 요소 — 글자 서식 칸이 그 값을 보인다 */
	const rangeEl = (rg) => {
		let n = rg && (rg.startContainer.nodeType === 1 ? rg.startContainer.childNodes[rg.startOffset] || rg.startContainer : rg.startContainer);
		if (n?.nodeType === 3) n = n.parentElement;
		return n?.nodeType === 1 ? n : null;
	};
	/** 요소 안 첫 글자를 품은 요소 — 글머리 표지 · 스크립트는 건너뛴다 */
	const firstRun = (el) => {
		const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.trim() && !n.parentElement.closest("[data-bu], script, style")) return n.parentElement;
		return null;
	};
	/** 고치는 중 커서만 옮긴 것인지 — 굵기 · 링크 · 고른 범위가 그대로면 서식 띠를 다시 묻지 않는다 */
	let editSeen = "";
	const editSeenOf = () => {
		if (!edit) return "";
		const s = getSelection();
		if (!s.rangeCount) return "0";
		let sup = "";
		const host = s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement;
		for (let e = host; e && edit.el.contains(e); e = e.parentElement) {
			const va = css(e).verticalAlign;
			if (va === "super" || va === "sub") { sup = va; break; }
		}
		const a = host?.closest?.("a[href]");
		// 고른 글자가 바뀌면 그 글자의 크기 · 굵기 · 색도 본다 — 크기가 다른 글자를 새로 고르면 크기 칸이 따라간다
		const rs = !s.isCollapsed && rangeEl(s.getRangeAt(0)), rc = rs && edit.el.contains(rs) ? css(rs) : null;
		return (s.isCollapsed ? "c" : "r") + "|" + sup + "|" + (a && edit.el.contains(a) ? a.getAttribute("href") : "") + (rc ? "|" + [rc.fontSize, rc.fontWeight, rc.fontStyle, rc.color, rc.fontFamily].join(";") : "");
	};
	/** 고른 것 · 고치는 글의 서식을 앱에 알린다 — 서식 띠가 눌린 단추 · 글자 크기 · 색을 보인다. 애니메이션 창 목록도 함께 (바뀐 때만) */
	const announce = () => {
		postAnimList();
		postObjs();
		const el = edit ? edit.el : sel;
		if (mode !== "edit" || !el || !el.isConnected) return post({ t: "sel", info: null });
		const b = shapeOf(el), s = css(el), bs = css(b);
		// 글자를 골랐으면 글자 서식 칸(글꼴 · 크기 · 굵게 · 색 …)은 그 글자의 값 (2026.12.02) — 상자 전체의 값을 보이면
		// 고른 글자만 키운 뒤에도 크기 칸이 옛 값에 머물고, 이어서 크게 · 작게 · 방향키로 한 칸씩 바꾸면 그 옛 값에서 센다
		const rg = edit && ranged() ? getSelection().getRangeAt(0) : !edit && lastRange?.el.isConnected && el.contains(lastRange.el) ? lastRange.range : null;
		// 고른 글자가 없으면 첫 글자의 서식 — 가져온 PPTX 글은 서식이 문단 · 조각마다 붙어 있어 상자의 값은 보이는 글과 다르다 (PowerPoint 도 첫 글자 값을 보인다)
		// 표 칸을 끌어 골랐으면 그 첫 칸의 글 (cellPick)
		const rn = rangeEl(rg) || firstRun((tscope?.kind === "range" && rangeCells()?.[0]) || el), ts = rn && el.contains(rn) ? css(rn) : s;
		const side = ["Top", "Right", "Bottom", "Left"].find((k) => bs["border" + k + "Style"] !== "none" && parseFloat(bs["border" + k + "Width"]) > 0);
		// 크기 · 위치는 돌리기 전 상자로 잰다 (PowerPoint 의 크기 칸과 같다). 돌린 요소의 감싼 네모는 크기 칸에 넣으면 커진다
		const br = posBox(b), mk = listOf(el), tb = turnOf(el);
		post({ t: "sel", info: {
			font: ts.fontFamily.split(",")[0].replace(/["']/g, "").trim(), strike: ts.textDecorationLine.includes("line-through"),
			ls: Math.round((parseFloat(ts.letterSpacing) || 0) * 0.75 * 10) / 10, tt: ts.textTransform,
			list: mk ? (/\d/.test(mk.getAttribute("data-bu")) ? "num" : "bu") : null,
			w: Math.round(br.w), h: Math.round(br.h), radius: parseFloat(bs.borderTopLeftRadius) || 0, round: bs.borderTopLeftRadius.includes("%"),
			shadow: bs.boxShadow !== "none", opacity: Math.round((+bs.opacity || 1) * 100), dash: side ? bs["border" + side + "Style"] : null,
			// 도형 효과 · 글자 효과 — 리본의 눌린 칸
			fx: fxOf(b), tshadow: s.textShadow !== "none", tstroke: (parseFloat(s.webkitTextStrokeWidth) || 0) > 0 ? { w: parseFloat(s.webkitTextStrokeWidth), hex: color(s.webkitTextStrokeColor)?.hex || null } : null,
			script: scriptAt(edit ? edit.el : el),
			cell: (!!el.closest?.("td, th") && root.contains(el.closest("td, th"))) || (!!lastCell && lastCell.isConnected && el.contains(lastCell)), painter: !!painter, animPaint: !!animPainter,
			tbl: tblInfo(el),
			text: !!edit || !!textAt(el, null), ranged: ranged() || !!lastRange,
			tag: el.tagName.toLowerCase(), editing: !!edit, box: canMove(b), abs: movable(b), flex: bs.display.includes("flex"), image: b.tagName === "IMG",
			geom: b.getAttribute?.("data-shape") || null, arrow: b.hasAttribute?.("data-arrow") || false, pointEdit: !!pts && pts.el === b,
			heads: b.hasAttribute?.("data-arrow") ? headsOf(b) : null,
			// 조절점: 모양 도형의 조절값 · 네모의 모서리 반지름과 그 끝 (서식 창 밀대 · 2026.12.04). 여러 개를 골랐으면 없다
			adj: !edit && !more.length ? adjInfo(b) : null,
			// 바탕 채우기 — 그라데이션 · 그림 · 질감이면 그 갈래 (채우기 판이 눌린 칸을 보인다)
			fillKind: /gradient\(/.test(bs.backgroundImage) ? "gradient" : /url\(/.test(bs.backgroundImage) ? (bs.backgroundRepeat.startsWith("repeat") ? "texture" : "picture") : null,
			eq: el.closest?.("[data-eq]")?.getAttribute("data-eq") ?? null,
			media: mediaOf(el.closest?.("[data-media]")),
			// 애니메이션 — 고른 상자의 효과와 그 차례 번호(PowerPoint 편집 화면의 번호 · 저절로 도는 묶음은 0)
			// 자동 맞춤 — 그 상자의 data-fit 과 지금 줄인 비율
			fit: b.getAttribute?.("data-fit") || null, fitScale: fitScale.get(b) ?? 1,
			// 텍스트 방향 · 단 · 여백 — 리본의 눌린 칸과 값. 단은 단을 달 글 덩이가 없으면(표 · flex 여러 덩이) null (2026.12.02)
			tdir: dirOf(css(textAt(el, null) || el)),
			cols: (() => { const h = colHost(el); return h ? textCols(css(h)) || { n: 1, gap: 0 } : null; })(),
			pad: padsOf(bs).map((x) => Math.round(x * 10) / 10),
			// 링크 — 도형 링크 · 마우스를 위로 가져갈 때 (동작 설정), 고른 글의 링크 주소(링크 창이 채워 연다). 대체 텍스트 · 장식용
			link: b.getAttribute?.("data-link") || null, linkHover: b.getAttribute?.("data-link-hover") || null,
			textLink: (() => { const a = (edit && getSelection().anchorNode?.parentElement?.closest?.("a[href]")) || (textAt(el, null) || el).querySelector?.("a[href]"); return a && root.contains(a) ? a.getAttribute("href") : null; })(),
			alt: altOf(b), deco: b.hasAttribute?.("data-deco") || false,
			// 확대/축소 — 「확대/축소」 서식 탭이 선다 (zoomOf)
			zoom: zoomOf(b) && { ...zoomOf(b), ids: [...new Set(picks().map(shapeOf).map(zoomOf).map((z) => z?.id).filter(Boolean))] },
			anim: animInfo(b),
			// 그림 서식 — 자른 몫(위 · 오른쪽 · 아래 · 왼쪽, 원본에 대한 비율) · 밝기 · 대비 · 회색조 · 자르는 중
			// 배경 제거 · 꾸밈 효과 — 그림 주소 · 원본 · 값 (앱이 원본에서 새 그림을 만든다 · PicTools.tsx)
			pic: b.tagName === "IMG" ? { crop: cropOf(b).map((x) => Math.round(x * 1000) / 1000), ...picFx(b), cropping: cropping === b, ratio: b.naturalWidth && b.naturalHeight ? b.naturalWidth / b.naturalHeight : 0,
				src: b.getAttribute("src") || "", orig: b.getAttribute("data-pic-orig"), bg: b.getAttribute("data-pic-bg") } : null,
			// 차트 — 고른 것이 차트 상자(또는 그 안)면 그 값. 리본 「차트 디자인」 탭이 선다
			chart: chartOf(chartBox(b) || chartBox(el)),
			merged: (() => { const td = el.closest?.("td, th") || (lastCell?.isConnected && el.contains(lastCell) ? lastCell : null); return !!td && (td.colSpan > 1 || td.rowSpan > 1); })(),
			// 고른 것(고치는 글)의 자리 — 리본 값 칸이 열릴 때 잡아 두었다가 명령에 실어 보낸다 (command 의 path)
			target: pathOf(el),
			// 단계 — 여러 덩이를 품은 상자(두 번 누르면 · Enter 로 안으로)인지, 안쪽 덩이(Esc 로 밖으로)인지. 상태 표시줄 안내가 쓴다 (#175)
			inside: !edit && !more.length && compound(el), inner: !edit && !more.length && !!unitUp(outerOf(el)),
			// 계층 경로 — 상태 표시줄의 경로 막대 (하나를 골랐거나 글을 고칠 때 · trailOf)
			trail: more.length ? null : trailOf(el),
			// 자동 레이아웃 — 묶을 수 있는가 · 고른 상자의 틀 값(flex · grid) · 우리가 만든 틀인가
			framable: !edit && canFrame(), layout: !edit && !more.length ? layoutOf(sel) : null, frame: !edit && !more.length && sel?.getAttribute?.("data-group") === "frame",
			count: edit ? 1 : picks().length, inks: edit ? 0 : picks().filter((x) => x.matches?.("svg[data-ink]")).length, groupable: !edit && canGroup(), grouped: !edit && !more.length && canUngroup(sel),
			// 같은 것 — 이 쪽에서 더 고를 수 있는 같은 부품 수 (미니 도구 모음 「같은 것 n」 칩 · 2026.12.03). 글을 고치는 동안은 재지 않는다
			same: edit ? 0 : sameCount(picks()),
			// 컴포넌트 — 고른 것이 든 인스턴스의 id (components.ts · 2026.12.03). 우클릭 메뉴가 반영 · 되돌리기 · 분리를, 아니면 「컴포넌트 만들기」를 단다
			comp: !more.length && root.contains(el.closest?.("[data-comp]")) ? el.closest("[data-comp]").getAttribute("data-comp") : null,
			// 투표 상자 — 고른 것이 든 투표의 id (우클릭 「투표 결과 지우기」 · 2026.12.03)
			poll: !more.length && root.contains(el.closest?.("[data-poll]")) ? el.closest("[data-poll]").getAttribute("data-poll") : null,
			pollHide: !more.length && !!el.closest?.("[data-poll]")?.hasAttribute("data-poll-hide"),
			// 돌리기 · 뒤집기 — 옮길 수 있는 요소면 흐름 배치도 (turnOf). turn 이 거짓이면 서식 띠의 회전 단추 · 각도 칸이 잠긴다
			x: Math.round(br.x), y: Math.round(br.y), turn: !!tb, rot: rotOf(tb || b), flipH: flipOf(tb || b, "x"), flipV: flipOf(tb || b, "y"),
			size: parseFloat(ts.fontSize), lh: Math.round((parseFloat(s.lineHeight) / parseFloat(s.fontSize)) * 100) / 100 || null, bold: +ts.fontWeight >= 600, italic: ts.fontStyle === "italic", underline: ts.textDecorationLine.includes("underline"),
			color: color(ts.color)?.hex || null, align: ts.textAlign,
			// 세로 맞춤은 띠의 세 값으로 — 계산 값 표기가 엔진마다 다르다 (WebView2 는 flex-start 를 flow-start 로 돌려준다)
			valign: /end/.test(bs.alignItems) ? "flex-end" : /center/.test(bs.alignItems) ? "center" : "flex-start",
			fill: color(bs.backgroundColor)?.hex || null,
			line: side ? { hex: color(bs["border" + side + "Color"])?.hex || null, w: parseFloat(bs["border" + side + "Width"]) } : null,
		} });
		if (edit) editSeen = editSeenOf();
	};
	/** 마우스를 올린 덩이 (hoverOn) */
	let hovered = null;
	const placeHover = () => {
		const h = mode === "edit" && !drag && !size && !turn && !band && hovered?.isConnected && !picks().includes(hovered) && hovered !== edit?.box ? hovered : null;
		// "block" 으로 켠다 — 빈 값이면 손잡이 층 CSS 의 display: none 으로 돌아가 테가 한 번도 보이지 않았다 (2026.12.03)
		hovBox.style.display = h ? "block" : "none";
		if (!h) return;
		const r = h.getBoundingClientRect();
		Object.assign(hovBox.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
	};
	const placeScope = () => {
		const up = mode === "edit" && !edit && sel?.isConnected && root.contains(sel) ? unitUp(outerOf(sel)) : null;
		scopeBox.style.display = up ? "block" : "none";
		if (!up) return;
		const r = up.getBoundingClientRect();
		Object.assign(scopeBox.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
	};
	const placeHandles = () => {
		// 끄는 동안에도 불린다. 꺼진 눈금선 · 차례 번호 · 점 편집은 요소를 걷었다 다시 만들지 않는다 (2026.12.02)
		// 켜져 있으면 프레임마다 번호 · 눈금선을 지우고 칸을 모두 다시 쟀다. 손잡이만 따라가고, 번호 · 눈금선은 손을 뗀 뒤 한 번 그린다 (2026.12.03)
		if (busy() && (badges || tblGridOn)) {
			if (!chromeWait) {
				const draw = () => {
					chromeWait = 0;
					if (busy()) { chromeWait = requestAnimationFrame(draw); return; }
					if (badges) drawBadges();
					if (tblGridOn) drawTblGrid();
				};
				chromeWait = requestAnimationFrame(draw);
			}
		} else {
			if (chromeWait) { cancelAnimationFrame(chromeWait); chromeWait = 0; }
			if (badges) drawBadges();
			if (tblGridOn) drawTblGrid();
		}
		if (pts || ptHandles.length) drawPts();
		placeAdj();
		placeCrop();
		for (const h of handles) h.style.display = "none";
		spin.style.display = "none";
		placeScope();
		placeHover();
		// 점 편집 중에는 크기 손잡이 대신 꼭짓점만 (PowerPoint 와 같다)
		// 글을 고치는 동안에는 고치는 상자에 — 손잡이가 사라져 크기를 바꾸려면 고치기부터 마쳐야 했다 (2026.12.02)
		const s = edit ? edit.box : sel;
		if (mode !== "edit" || !s || !s.isConnected || (pts && pts.el === s)) return;
		// 여러 개를 골랐으면 모두를 감싼 네모에 손잡이 — 끌면 모두 함께 늘고 준다 (2026.12.02 : 전에는 테두리만 있어 하나씩 바꿔야 했다)
		if (!edit && more.length) return placeGroupHandles();
		if (!canMove(s)) return;
		const r = s.getBoundingClientRect();
		// 회전 손잡이: 위 가운데에서 조금 위, 돌린 만큼 함께 돈다. 흐름 요소도 (2026.12.02 · turnOf) — 이웃 자리는 그대로이고 돌린 모양만 겹쳐 보인다
		if (r.width >= 8 && r.height >= 8 && cropping !== s) {
			const b = posBox(s), a = (rotOf(s) * Math.PI) / 180, S = root.getBoundingClientRect(), d = b.h / 2 + scr(22);
			spin.style.left = S.left + b.x + b.w / 2 + Math.sin(a) * d + "px";
			spin.style.top = S.top + b.y + b.h / 2 - Math.cos(a) * d + "px";
			spin.style.display = "";
		}
		// 돌린 요소는 손잡이를 돌린 상자의 모서리 · 변 가운데에 둔다 (rotGeo). 2026.12.02 : 전에는 손잡이를 감췄다
		if (rotOf(s) % 360) {
			const g = rotGeo(s);
			if (!g) return;
			const flatH = g.h < 8, flatW = g.w < 8, [ox, oy] = pushOf(g.w, g.h);
			for (const h of handles) {
				const d = h.dataset.dir;
				if ((flatH && d !== "e" && d !== "w") || (flatW && d !== "n" && d !== "s")) continue;
				const [x, y] = g.at(...unitOf(d), ox, oy);
				h.style.left = x + "px";
				h.style.top = y + "px";
				h.style.cursor = g.cursor(...unitOf(d));
				h.style.display = "";
			}
			return;
		}
		// 선처럼 납작한 요소는 길이 손잡이만 — 두께는 서식 띠의 윤곽선 두께로 바꾼다
		boxHandles(r, r.height < 8, r.width < 8);
	};
	/** 화면에서 낮거나 좁은 상자는 손잡이를 상자 밖으로 민다. 그 축으로 밀 거리 (ox, oy · 쪽 px).
	 *  손잡이(화면 10px)는 변 위에 반씩 걸치는데, 줄여 보면 한 줄 글 상자가 화면 10~20px 라 위 · 아래 가운데 손잡이가 글 한가운데를 덮었다.
	 *  글을 잡고 끌면 옮겨지지 않고 높이가 바뀌었다 (2026.12.02 사용자: 「텍스트 박스를 드래그할 때 이동이 아니라 크기 조정이 된다」).
	 *  화면 40px 아래면 손잡이 안쪽 끝을 변에 맞춰 상자 안을 비운다. 상자 안을 끌면 늘 옮기기, 손잡이를 끌면 늘 크기 조정이다 */
	const pushOf = (w, h) => [w < scr(40) ? scr(5) : 0, h < scr(40) ? scr(5) : 0];
	/** 네모 r(창 좌표)의 모서리 · 변 가운데에 크기 손잡이 */
	const boxHandles = (r, flatH, flatW) => {
		const [ox, oy] = pushOf(r.right - r.left, r.bottom - r.top);
		for (const h of handles) {
			const d = h.dataset.dir;
			if ((flatH && d !== "e" && d !== "w") || (flatW && d !== "n" && d !== "s")) continue;
			h.style.left = (d.includes("w") ? r.left - ox : d.includes("e") ? r.right + ox : (r.left + r.right) / 2) + "px";
			h.style.top = (d.includes("n") ? r.top - oy : d.includes("s") ? r.bottom + oy : (r.top + r.bottom) / 2) + "px";
			h.style.cursor = DIRS[d] + "-resize";
			h.style.display = "";
		}
	};
	/** 손잡이 방향 → 상자 가운데에서 본 단위 (ux, uy) — e 면 (1, 0), nw 면 (-1, -1) */
	const unitOf = (d) => [d.includes("e") ? 1 : d.includes("w") ? -1 : 0, d.includes("s") ? 1 : d.includes("n") ? -1 : 0];
	/** 돌린 요소의 자리 셈 — 가운데(cx, cy · 창 좌표) · 돌리기 전 크기(w, h) · 각도.
	 *  자기 축의 점 (lx, ly) 는 뒤집은 뒤 돌려 창에 놓인다 (transform 의 rotate() scaleX(-1) 차례). 가운데 맞춤 translate 같은 다른 변형이 섞였으면 셈이 어긋나 null */
	const rotGeo = (el) => {
		const p = tfOf(el);
		if (p.rest || !movable(el) || cropping === el) return null;
		const b = posBox(el), S = root.getBoundingClientRect(), a = (p.rot * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
		const fx = p.x ? -1 : 1, fy = p.y ? -1 : 1, cx = S.left + b.x + b.w / 2, cy = S.top + b.y + b.h / 2;
		/** 자기 축 → 창 방향 */
		const toScr = (lx, ly) => [lx * fx * c - ly * fy * sn, lx * fx * sn + ly * fy * c];
		return {
			w: b.w, h: b.h, rot: p.rot, fx, fy, c, sn, toScr,
			/** 창 방향 → 자기 축 */
			toLocal: (dx, dy) => [(dx * c + dy * sn) * fx, (-dx * sn + dy * c) * fy],
			// ox · oy 는 상자 밖으로 더 밀 거리 (pushOf)
			at: (ux, uy, ox = 0, oy = 0) => { const [x, y] = toScr(ux * (b.w / 2 + ox), uy * (b.h / 2 + oy)); return [cx + x, cy + y]; },
			// 손잡이가 화면에서 향하는 쪽에 맞는 커서 — 45° 마다 네 가지
			cursor: (ux, uy) => { const [x, y] = toScr(ux, uy), deg = ((((Math.atan2(y, x) * 180) / Math.PI) % 180) + 180) % 180; return ["ew", "nwse", "ns", "nesw"][Math.round(deg / 45) % 4] + "-resize"; },
		};
	};
	/** 여러 개를 고른 크기 손잡이 — 모두 절대 위치 상자일 때만 (흐름 요소는 늘리면 이웃이 밀린다) */
	const groupBox = () => {
		const all = picks();
		if (all.length < 2 || !all.every((x) => x.isConnected && movable(x))) return null;
		const S = root.getBoundingClientRect(), rs = all.map((x) => x.getBoundingClientRect());
		const L = Math.min(...rs.map((r) => r.left)), T = Math.min(...rs.map((r) => r.top)), R = Math.max(...rs.map((r) => r.right)), B = Math.max(...rs.map((r) => r.bottom));
		return { all, rs, S, x: L - S.left, y: T - S.top, w: R - L, h: B - T, r: { left: L, top: T, right: R, bottom: B } };
	};
	const placeGroupHandles = () => {
		const g = groupBox();
		if (g) boxHandles(g.r, g.h < 8, g.w < 8);
	};
	/** 늘리고 줄일 때 width · height 에서 뺄 안쪽 여백 · 테두리 — box-sizing 이 content-box 일 때만.
	 *  잡은 크기는 테두리까지(offsetWidth)라 그대로 쓰면 잡자마자 여백 · 테두리만큼 툭 커진다 */
	const padOf = (el) => {
		const cs = css(el);
		if (cs.boxSizing === "border-box") return { padX: 0, padY: 0 };
		const sum = (...k) => k.reduce((a, n) => a + (parseFloat(cs[n]) || 0), 0);
		return { padX: sum("paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"), padY: sum("paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth") };
	};
	/** 돌린 요소 크기 끌기 — 끈 만큼을 요소 자기 축으로 바꿔 크기를 정하고, 맞은편 변 · 모서리가 화면에서 제자리에 있게 가운데를 옮긴다.
	 *  Ctrl 이면 가운데가 그대로, Shift(그림은 늘) 모서리면 비율을 지킨다. 돌린 상자는 붙기 · 넘어가 뒤집기를 하지 않는다 */
	const rotSizeMove = (e) => {
		const s = size, g = s.geo, [ux, uy] = unitOf(s.dir), k2 = e.ctrlKey ? 2 : 1;
		const [lx, ly] = g.toLocal(e.clientX - s.x, e.clientY - s.y);
		let w = s.w + k2 * ux * lx, h = s.h + k2 * uy * ly;
		if (ux && uy && (e.shiftKey || s.img)) { const kx = w / s.w, ky = h / s.h, k = Math.abs(kx) >= Math.abs(ky) ? kx : ky; w = s.w * k; h = s.h * k; }
		w = Math.max(Math.min(8, s.w), w);
		h = Math.max(Math.min(8, s.h), h);
		const [ox, oy] = e.ctrlKey ? [0, 0] : g.toScr((ux * (w - s.w)) / 2, (uy * (h - s.h)) / 2);
		const st = s.el.style;
		if (ux) { st.width = P(Math.max(0, w - s.padX)); s.props.add("width"); }
		if (uy) { st.height = P(Math.max(0, h - s.padY)); s.props.add("height"); }
		st.left = P(s.l + ox - (w - s.w) / 2);
		st.top = P(s.t + oy - (h - s.h) / 2);
		s.props.add("left").add("top");
	};
	/** 여러 개 크기 끌기 — 감싼 네모를 늘린 비율대로 저마다의 가운데 자리와 크기를 늘린다. 글자 크기는 그대로다 (PowerPoint 와 같다).
	 *  돌린 것이 섞였으면 늘 비율을 지킨다 — 돌린 상자를 한 축으로만 늘리면 어느 변이 늘지 모호하다 */
	const groupSizeMove = (e) => {
		const s = size, U = s.U, d = s.dir, [ux, uy] = unitOf(d), k2 = e.ctrlKey ? 2 : 1;
		let W = U.w + k2 * ux * (e.clientX - s.x), H = U.h + k2 * uy * (e.clientY - s.y);
		const ratio = s.turned || (ux && uy && (e.shiftKey || s.img));
		if (ratio) {
			const kx = W / U.w, ky = H / U.h, k = !uy ? kx : !ux ? ky : Math.abs(kx) >= Math.abs(ky) ? kx : ky;
			W = U.w * k; H = U.h * k;
		}
		const g = !e.altKey ? snapSize({ z: s.z, w: U.w, h: U.h }, d, W, H, k2, ratio) : null;
		if (g?.w != null || g?.h != null) {
			if (ratio) { const k = g.w != null ? g.w / U.w : g.h / U.h; W = U.w * k; H = U.h * k; }
			else { if (g.w != null) W = g.w; if (g.h != null) H = g.h; }
		}
		showGuides(s.z, g);
		W = Math.max(Math.min(8, U.w), W);
		H = Math.max(Math.min(8, U.h), H);
		const kx = U.w ? W / U.w : 1, ky = U.h ? H / U.h : 1;
		// 붙박는 자리 — 끄는 변의 맞은편 (Ctrl 이면 가운데)
		const ax = e.ctrlKey ? U.x + U.w / 2 : ux < 0 ? U.x + U.w : U.x, ay = e.ctrlKey ? U.y + U.h / 2 : uy < 0 ? U.y + U.h : U.y;
		const sx = ux || ratio, sy = uy || ratio;
		for (const it of s.group) {
			const w = sx ? it.w * kx : it.w, h = sy ? it.h * ky : it.h;
			const cx = sx ? ax + (it.cx - ax) * kx : it.cx, cy = sy ? ay + (it.cy - ay) * ky : it.cy;
			const st = it.el.style;
			if (sx) { st.width = P(Math.max(0, w - it.padX)); st.left = P(it.l + cx - it.cx - (w - it.w) / 2); it.props.add("width").add("left"); }
			if (sy) { st.height = P(Math.max(0, h - it.padY)); st.top = P(it.t + cy - it.cy - (h - it.h) / 2); it.props.add("height").add("top"); }
		}
	};

	/** 서식을 바꾼다 — 고르는 중이면 바로 원본에 쓰고, 글을 고치는 중이면 마칠 때 함께 쓴다 */
	const setStyle = (el, st) => {
		// CSS 변수가 든 font 묶음(`font: 600 28px var(--font)`)은 먼저 낱 속성으로 푼다 — 크기 하나만 바꾸면 브라우저가
		// 나머지(글꼴 이름 · 굵기)를 빈 값으로 만들어 글꼴이 날아간다 (setLine 주석과 같은 까닭). 글꼴 이름의 변수는 그대로 살린다
		const raw = el.style.getPropertyValue("font");
		if (raw.includes("var(") && Object.keys(st).some((k) => k.startsWith("font-") || k === "line-height")) {
			const s = css(el);
			st = { font: "", "font-style": s.fontStyle, "font-weight": s.fontWeight, "font-size": s.fontSize, "line-height": s.lineHeight, "font-family": /(var\(--[^)]*\))\s*$/.exec(raw)?.[1] || s.fontFamily, ...st };
		}
		for (const [k, v] of Object.entries(st)) el.style.setProperty(k, v);
		if (holdPost) return;
		if (edit) pending.set(el, { ...(pending.get(el) || {}), ...st });
		else {
			if (batch) later = el; else keep(sel || el);
			post({ t: "patch", path: pathOf(el), style: st });
			if (batch) return;
		}
		placeHandles();
		announce();
	};
	const flushPending = () => {
		for (const [el, st] of pending) if (el.isConnected) post({ t: "patch", path: pathOf(el), style: st });
		pending.clear();
	};

	// ── 글 고치는 동안의 되돌리기 ── (2026.12.02)
	// 전에는 글을 고치는 중 Ctrl+Z 가 웹뷰 자체 되돌리기였다. 그것은 친 글자만 알고, 리본으로 바꾼 맞춤 · 줄 간격 · 글자 크기(style 을 직접 고친 것 ·
	// 고른 글자를 span 으로 감싼 것)는 모른다 — 가운데 맞춤 뒤 Ctrl+Z 를 누르면 맞춤은 그대로이고 그 앞에 친 글자가 지워졌다.
	// 그래서 고치는 동안의 걸음을 여기서 쌓는다: 바꾸기 직전마다 그 글의 HTML · 그 글과 위 상자들의 style · 커서 자리를 찍어 두고,
	// Ctrl+Z · Ctrl+Y 는 찍어 둔 모습으로 돌린다. 이어 친 글자 · 이어 지운 글자는 한 걸음으로 묶는다(1.5초 안).
	// 이 고치기에서 되돌릴 것이 없으면 Ctrl+Z 는 고치기를 마치고 앱의 되돌리기로 넘긴다 (PowerPoint 와 같다 — 커서만 둔 채 Ctrl+Z 는 그 앞 일을 되돌린다)
	let eh = { undo: [], redo: [], kind: "", at: 0, base: new Map() };
	/** 고치는 글과 그 위 상자들 — 고치는 중 setStyle 이 닿는 곳 (글 자체 · 세로 맞춤 · 여백은 위 상자) */
	const chainOf = (el) => { const a = []; for (let x = el; x && x !== document.body; x = x.parentElement) { a.push(x); if (x === root) break; } return a; };
	// 커서는 자식 번호 길로 적는다 — 되돌리면 HTML 을 통째로 다시 넣으므로 같은 짜임이 서고, 같은 길이 같은 자리를 가리킨다
	const nodePath = (host, n) => { const p = []; for (; n && n !== host; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n)); return n === host ? p : null; };
	const nodeAt = (host, p) => p.reduce((n, i) => n?.childNodes[i], host);
	const caretOf = (host) => {
		const s = getSelection();
		if (!s.rangeCount) return null;
		const r = s.getRangeAt(0), a = nodePath(host, r.startContainer), b = nodePath(host, r.endContainer);
		return a && b ? { a, ao: r.startOffset, b, bo: r.endOffset } : null;
	};
	const snapOf = (el) => ({ html: el.innerHTML, styles: chainOf(el).map((x) => [x, x.getAttribute("style")]), caret: caretOf(el) });
	const sameSnap = (a, b) => a.html === b.html && a.styles.length === b.styles.length && a.styles.every(([x, s], i) => b.styles[i][0] === x && b.styles[i][1] === s);
	const putSnap = (el, s) => {
		el.innerHTML = s.html;
		for (const m of el.querySelectorAll("[data-bu]")) m.contentEditable = "false";
		for (const [x, st] of s.styles) { if (st == null) x.removeAttribute("style"); else x.setAttribute("style", st); }
		// 마칠 때 쓸 서식(pending)도 돌린 모습으로 — 고치기 앞 모습으로 다 돌아갔으면 쓸 것이 없다. 아니면 지금 값(걷은 것은 빈 값 = 원본에서도 걷힌다)
		for (const [x, st] of pending) {
			if (eh.base.has(x) && x.getAttribute("style") === eh.base.get(x)) pending.delete(x);
			else for (const k of Object.keys(st)) st[k] = x.style.getPropertyValue(k);
		}
		const c = s.caret, a = c && nodeAt(el, c.a), b = c && nodeAt(el, c.b);
		if (a && b) try { const r = document.createRange(); r.setStart(a, c.ao); r.setEnd(b, c.bo); getSelection().removeAllRanges(); getSelection().addRange(r); } catch {}
		placeHandles();
		announce();
	};
	/** 글을 바꾸기 직전에 부른다. kind 가 "type"(치기) · "del"(지우기)이면 같은 종류가 1.5초 안에 이어질 때 한 걸음으로 묶는다 */
	const editMark = (kind = "op") => {
		if (!edit || noMark) return;
		const now = Date.now(), joined = kind !== "op" && kind === eh.kind && now - eh.at < 1500;
		eh.kind = kind;
		eh.at = now;
		if (joined) return;
		const s = snapOf(edit.el), top = eh.undo[eh.undo.length - 1];
		eh.redo = [];
		if (top && sameSnap(top, s)) return;
		eh.undo.push(s);
		if (eh.undo.length > 200) eh.undo.shift();
	};
	/** 고치는 중 Ctrl+Z · Ctrl+Y — 지금 모습과 같은 걸음(바꾸지 않은 명령)은 건너뛴다. 돌릴 것이 없으면 false */
	const editStep = (redo) => {
		const from = redo ? eh.redo : eh.undo, to = redo ? eh.undo : eh.redo, now = snapOf(edit.el);
		let s = from.pop();
		while (s && sameSnap(s, now)) s = from.pop();
		if (!s) return false;
		to.push(now);
		putSnap(edit.el, s);
		eh.kind = "";
		return true;
	};
	addEventListener("beforeinput", (e) => {
		if (!edit) return;
		const t = e.inputType || "";
		// 웹뷰가 스스로 되돌리려 하면(메뉴 · 다른 키) 이 쌓임으로 — 웹뷰의 되돌리기는 서식 바꾼 것을 모른다
		if (t === "historyUndo" || t === "historyRedo") { e.preventDefault(); editStep(t === "historyRedo"); return; }
		editMark(/^insert(Text|CompositionText|ReplacementText)$/.test(t) ? "type" : t.startsWith("delete") ? "del" : "op");
	}, true);

	/** 글 고치기를 시작한다. at 이 있으면 그 자리에 커서, all 이면 글 전체를 고른다. 둘 다 없으면 브라우저가 고른 그대로(두 번 누르기의 낱말) */
	const startEdit = (el, at, all) => {
		if (edit || place || !(el === fresh || editable(el))) return;
		// box: 고치는 동안 점선 테두리와 손잡이를 다는 상자 (editBoxOf)
		// from: 고치기 전에 고른 덩이 — Enter · Esc 로 마치면 그 단계로 돌아간다 (카드 안 제목을 골라 고쳤으면 제목, 카드를 골라 고쳤으면 카드)
		edit = { el, before: el.innerHTML, cancel: false, cols: holdCols(el), box: editBoxOf(el), from: sel && sel.contains(el) ? sel : null };
		edit.box?.setAttribute("data-deck-ebox", "");
		eh = { undo: [], redo: [], kind: "", at: 0, base: new Map(chainOf(el).map((x) => [x, x.getAttribute("style")])) };
		select(null);
		// 빈 요소는 높이가 없어 커서가 서지 않는다 — 고치는 동안만 <br> 로 한 줄을 세운다 (마칠 때 글이 없으면 걷는다)
		if (!el.innerHTML.trim()) el.innerHTML = "<br>";
		el.contentEditable = "true";
		// 글머리 표지는 고치지 못하게: 표지 바로 뒤에 커서를 두고 글을 치면 웹뷰가 글을 표지 span 안에 넣는다 (마칠 때 걷는다)
		for (const m of el.querySelectorAll("[data-bu]")) m.contentEditable = "false";
		el.focus();
		const s = getSelection();
		// all: true 면 글 전체를 고르고, "end" 면 글 끝에 커서
		let r = at ? document.caretRangeFromPoint(at.x, at.y) : all ? document.createRange() : null;
		// 누른 자리가 글 밖(상자 여백)이면 커서가 고치는 요소 밖에 서서 친 글이 엉뚱한 곳에 들어간다 — 글 끝에 둔다
		if (at && (!r || !el.contains(r.startContainer))) { r = document.createRange(); r.selectNodeContents(el); r.collapse(false); }
		if (r) {
			if (all) r.selectNodeContents(el);
			if (all === "end") r.collapse(false);
			s.removeAllRanges();
			s.addRange(r);
		}
		el.addEventListener("blur", finishEdit, { once: true });
		announce();
	};
	/** 원본에 쓸 html 을 다시 읽으면 화면의 요소 짜임과 같은가 — 같아야 쓴 뒤 창을 다시 읽지 않아도 자식 번호 길이 맞는다 (Workspace live).
	 *  outer 가 아니면(글 고치기) 다르면 화면 쪽을 원본과 같게 다시 넣고 true. 고치는 칸이 만든 짜임(p 안 div 등)이 다시 읽으면 달라지는 일이 있다 */
	const shapeSig = (n) => [...n.querySelectorAll("*")].map((x) => x.tagName).join(",");
	const sameShape = (el, html, outer) => {
		const t = document.createElement("template");
		t.innerHTML = html;
		const a = outer ? (t.content.firstElementChild ? t.content.firstElementChild.tagName + "|" + shapeSig(t.content.firstElementChild) : "") : shapeSig(t.content);
		const b = outer ? el.tagName + "|" + shapeSig(el) : shapeSig(el);
		if (a === b) return true;
		if (outer) return false;
		el.innerHTML = html;
		return true;
	};
	const finishEdit = () => {
		if (!edit) return;
		const rg = ranged() ? getSelection().getRangeAt(0).cloneRange() : null;
		const { el, before, cancel, cols, box: ebox, from } = edit;
		edit = null;
		// 고치던 상자의 점선 · 손잡이를 걷는다 — 원본에 쓰기(clean) 전에. 마친 뒤 고를 것이 없으면(빈 새 글상자) 손잡이가 빈자리에 남는다
		ebox?.removeAttribute("data-deck-ebox");
		placeHandles();
		if (cols) letCols(cols);
		el.removeAttribute("contenteditable");
		for (const m of el.querySelectorAll("[data-bu]")) m.removeAttribute("contenteditable");
		if (cancel) el.innerHTML = before;
		if (!(el.innerText || "").trim() && !el.querySelector(NOTEXT)) el.innerHTML = "";
		if (fresh) {
			// 새 글상자는 아직 원본에 없다 — 쓴 글 · 서식을 담아 통째로 덧붙인다. 아무것도 안 썼으면 걷는다
			const box = fresh;
			fresh = null;
			pending.clear();
			if (!box.innerHTML) { box.remove(); if (!sel) announce(); return; }
			keep(box);
			const html = clean(box).outerHTML;
			// 새 상자는 쪽 끝에 붙는다 — 원본도 끝에 붙이므로 짜임이 같으면 다시 읽지 않는다
			post({ t: "append", html, live: box === root.lastElementChild && sameShape(box, html, true) });
			if (!sel) select(box);
			return;
		}
		renumber(el);
		// 상자(도형 · 글상자 · 카드) 안 글을 마쳤으면 그 상자를 고른 채로 둔다 — 이어서 채우기 · 옮기기를 한다 (PowerPoint 와 같다)
		const box = boxOf(el) || el;
		// 고치는 동안 바꾼 서식과 글을 한 번에 쓴다 — 마친 뒤 Ctrl+Z 한 번이 그 고치기를 통째로 되돌린다 (2026.12.02 · 전에는 서식 · 글 두 걸음이었다)
		together(() => {
			flushPending();
			// 자동 너비 표의 칸 글을 바꿨으면 붙잡았던 열 너비를 표에 남긴다. 칸 글과 함께 표째로 쓴다 (되돌리기 한 칸 · 짜임은 같아 쪽을 다시 읽지 않는다)
			if (el.innerHTML !== before && cols) {
				const { table } = cols, own = { "table-layout": "fixed" };
				setCols(table, cols.W, own);
				for (const [k, x] of Object.entries(own)) table.style.setProperty(k, x);
				keep(box);
				together(() => { post({ t: "edit", path: pathOf(table), html: clean(table).innerHTML, live: true }); post({ t: "patch", path: pathOf(table), style: own }); });
			}
			else if (el.innerHTML !== before) { keep(box); const html = el.innerHTML; sameShape(el, html); post({ t: "edit", path: pathOf(el), html, live: true }); }
		});
		// Enter · Esc 로 마쳤으면 그 요소를 고른 채로 둔다. 다른 요소를 눌러 마쳤으면 그 요소가 이미 골라져 있다 — 덮지 않는다
		if (!sel) select(from?.isConnected && from.contains(el) ? from : box);
		// 칸 · 고른 글자는 고르기(select) 뒤에 적는다: select 가 지난 것을 버린다
		const td = el.closest("td, th");
		if (td && root.contains(td)) lastCell = td;
		// 글을 고치다 마쳐도 고른 글자는 남긴다 — 우클릭 메뉴 · 리본이 그 글자에만 서식을 입힌다. 글을 비워 버리면 범위는 죽는다
		if (rg && !cancel && el.contains(rg.startContainer)) lastRange = { el, range: rg };
		announce();
	};
	/** 글자만 끼운다 — 줄은 <br> 로 */
	const insertPlain = (text) => {
		editMark();
		const lines = text.replace(/\r\n?/g, "\n").split("\n");
		lines.forEach((l, i) => {
			if (i) document.execCommand("insertLineBreak");
			if (l) document.execCommand("insertText", false, l);
		});
	};
	// 고치는 중 고른 글자가 생기고 사라질 때 띠에 알린다: 잘라내기 · 복사 단추가 고른 글자가 있을 때만 켜진다.
	// 커서만 한 칸 옮기면 서식은 그대로다 — 그때마다 글꼴 · 크기 · 상자 크기를 다시 재면 글 고치기가 끊긴다 (2026.12.02)
	let selTick = 0;
	document.addEventListener("selectionchange", () => {
		if (!edit || selTick) return;
		selTick = requestAnimationFrame(() => {
			selTick = 0;
			const m = editSeenOf();
			if (m === editSeen) return;
			editSeen = m;
			announce();
		});
	});
	addEventListener("paste", (e) => {
		if (!edit) return;
		e.preventDefault();
		insertPlain(e.clipboardData?.getData("text/plain") || "");
	});
	addEventListener("drop", (e) => {
		if (!edit) return;
		e.preventDefault();
		const t = e.dataTransfer?.getData("text/plain");
		if (!t) return;
		const r = document.caretRangeFromPoint(e.clientX, e.clientY);
		if (r) { getSelection().removeAllRanges(); getSelection().addRange(r); }
		insertPlain(t);
	});

	// ── 넣기 ── 서식 띠에서 고른 것을 끌어서 그린다
	const setPlace = (p) => {
		if (p && edit) edit.el.blur();
		place = p;
		document.documentElement.toggleAttribute("data-deck-place", !!p);
		ghost.style.display = "none";
		if (p) select(null);
		post({ t: "placing", kind: p ? p.kind : null });
	};
	const slideXY = (e) => { const S = root.getBoundingClientRect(); return [e.clientX - S.left, e.clientY - S.top]; };
	/** 그리는 틀 — 선 · 화살표는 아무 방향이나 (Shift 면 45° 씩), 상자는 Shift 면 정사각형 · Ctrl 이면 누른 자리를 가운데로 (PowerPoint 와 같다) */
	const placeRect = (e) => {
		const [x, y] = slideXY(e), { x0, y0, kind } = place;
		let w = x - x0, h = y - y0;
		if (kind === "line" || kind === "arrow") {
			if (e.shiftKey) { const L = Math.hypot(w, h), a = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * (Math.PI / 4); w = Math.cos(a) * L; h = Math.sin(a) * L; }
			return { x: Math.min(x0, x0 + w), y: Math.min(y0, y0 + h), w: Math.abs(w), h: Math.abs(h), dx: w, dy: h };
		}
		else if (e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
		if (e.ctrlKey) return { x: x0 - Math.abs(w), y: y0 - Math.abs(h), w: Math.abs(w) * 2, h: Math.abs(h) * 2 };
		return { x: Math.min(x0, x0 + w), y: Math.min(y0, y0 + h), w: Math.abs(w), h: Math.abs(h) };
	};
	// 도형 — 글은 안쪽 <p> 에 둔다. 가운데 맞춤을 flex 로 하는데, 글을 flex 상자에 바로 넣으면 Shift+Enter 의 <br> 가 줄을 못 바꾼다.
	// 내보낼 때 바깥 상자는 PowerPoint 도형, <p> 는 그 위 글상자가 되어 한 그룹으로 묶인다
	const SHAPE = "display:flex;align-items:center;justify-content:center;text-align:center;padding:12px 16px;background:var(--accent, #2f6fde);color:var(--paper, #fff)";
	// 모양 도형 — PowerPoint 기본 도형과 같은 꼭짓점을 px 로 잘라 그린다 (clip-path). 내보낼 때 data-shape 이름 그대로 PowerPoint 도형이 되어 PowerPoint 에서도 고칠 수 있다.
	// 꼭짓점은 PowerPoint 도형 정의와 같은 셈이다. 조절값 a 는 PowerPoint 의 adj · adj1 · adj2 (100000 분율): 기울기 · 화살촉은 짧은 변 s 에 대한 비율,
	// 화살표 몸통은 높이(위 · 아래 화살표는 너비)에 대한 비율. 요소의 data-adj 에 두고 없으면 PowerPoint 기본값(ADJ)이다. 크기를 바꾸면 다시 깎는다 (reshape)
	const A = (v, max) => Math.min(Math.max(0, v), max) / 100000;
	const GEOM = {
		triangle: (w, h, s, [a]) => [[w * A(a, 100000), 0], [w, h], [0, h]],
		rtTriangle: (w, h) => [[0, h], [0, 0], [w, h]],
		diamond: (w, h) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]],
		parallelogram: (w, h, s, [a]) => { const x = Math.min(s * A(a, Infinity), w); return [[0, h], [x, 0], [w, 0], [w - x, h]]; },
		trapezoid: (w, h, s, [a]) => { const x = Math.min(s * A(a, Infinity), w / 2); return [[0, h], [x, 0], [w - x, 0], [w, h]]; },
		hexagon: (w, h, s, [a]) => { const x = Math.min(s * A(a, Infinity), w / 2); return [[0, h / 2], [x, 0], [w - x, 0], [w, h / 2], [w - x, h], [x, h]]; },
		chevron: (w, h, s, [a]) => { const x = Math.min(s * A(a, Infinity), w); return [[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h], [x, h / 2]]; },
		homePlate: (w, h, s, [a]) => { const x = Math.min(s * A(a, Infinity), w); return [[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h]]; },
		rightArrow: (w, h, s, [a1, a2]) => { const t = (h * A(a1, 100000)) / 2, x = w - Math.min(s * A(a2, Infinity), w); return [[0, h / 2 - t], [x, h / 2 - t], [x, 0], [w, h / 2], [x, h], [x, h / 2 + t], [0, h / 2 + t]]; },
		leftArrow: (w, h, s, [a1, a2]) => { const t = (h * A(a1, 100000)) / 2, x = Math.min(s * A(a2, Infinity), w); return [[0, h / 2], [x, 0], [x, h / 2 - t], [w, h / 2 - t], [w, h / 2 + t], [x, h / 2 + t], [x, h]]; },
		upArrow: (w, h, s, [a1, a2]) => { const t = (w * A(a1, 100000)) / 2, y = Math.min(s * A(a2, Infinity), h); return [[0, y], [w / 2, 0], [w, y], [w / 2 + t, y], [w / 2 + t, h], [w / 2 - t, h], [w / 2 - t, y]]; },
		downArrow: (w, h, s, [a1, a2]) => { const t = (w * A(a1, 100000)) / 2, y = h - Math.min(s * A(a2, Infinity), h); return [[w / 2 - t, 0], [w / 2 + t, 0], [w / 2 + t, y], [w, y], [w / 2, h], [0, y], [w / 2 - t, y]]; },
	};
	// 조절값 기본 (PowerPoint presetShapeDefinitions 의 avLst). 이름은 내보낼 때 쓴다: 하나면 adj, 둘이면 adj1 · adj2
	const ADJ = { triangle: [50000], parallelogram: [25000], trapezoid: [25000], hexagon: [25000], chevron: [50000], homePlate: [50000], rightArrow: [50000, 50000], leftArrow: [50000, 50000], upArrow: [50000, 50000], downArrow: [50000, 50000] };
	/** 요소의 조절값: data-adj 의 수(빈칸으로 나눔), 빠진 것은 기본값 */
	const adjOf = (el, k = el?.getAttribute?.("data-shape")) => {
		const d = ADJ[k] || [], v = (el?.getAttribute?.("data-adj") || "").trim().split(/\s+/).map((x) => (x ? Number(x) : NaN));
		return d.map((x, i) => (Number.isFinite(v[i]) ? v[i] : x));
	};
	/** 모양 도형의 꼭짓점 (px). a 가 없으면 기본 조절값 */
	const geomPts = (kind, w, h, a = ADJ[kind] || []) => GEOM[kind](w, h, Math.min(w, h), a);
	const clipOf = (kind, w, h, a) => `polygon(${geomPts(kind, w, h, a).map(([x, y]) => `${Math.round(x * 10) / 10}px ${Math.round(y * 10) / 10}px`).join(", ")})`;
	/** 모양 도형의 크기가 바뀌었으면 다시 깎을 style (아니면 빈 것) */
	const reshape = (el) => {
		const k = el.getAttribute?.("data-shape");
		if (k === "custom") return { "clip-path": customClip(el.getAttribute("data-path"), el.offsetWidth, el.offsetHeight) };
		return GEOM[k] ? { "clip-path": clipOf(k, el.offsetWidth, el.offsetHeight, adjOf(el, k)) } : {};
	};
	// 화살표 — 가로 선 하나에 촉(<i>)을 달고 돌려서 방향을 낸다. 선 · 촉 색은 color 하나(currentColor)라 윤곽선 색을 바꾸면 함께 바뀐다
	// 비스듬한 선도 같은 꼴로 촉 없이 그린다 (data-arrow="none") — 테두리 선은 가로 · 세로로만 그을 수 있다
	const arrowHtml = (at, len, deg, t = 2, head = true) => `<div data-arrow="${head ? "end" : "none"}" style="${at}width:${P(len)};height:0;color:var(--ink, #222);border-top:${t}px solid currentColor${deg ? `;transform:rotate(${Math.round(deg * 10) / 10}deg)` : ""}">${head ? headHtml("end", "triangle", "med", t) : ""}</div>`;
	// 화살촉 (도형 윤곽선 › 화살표 모양) — 촉은 화살표 안 <i data-h="begin|end" data-k="종류" data-s="크기"> 하나씩이다. 속성을 촉에 두는 까닭:
	// 촉을 바꾸면 화살표의 안쪽 HTML 만 되쓰면 된다(rewrite) — 화살표 요소 자체의 속성을 바꾸는 편집 길을 새로 열지 않는다.
	// 이름 없는 <i> 는 예전 화살표의 끝 삼각형이다 (2026.12.01 전에 만든 쪽). 내보낼 때 종류 · 크기가 PowerPoint 선 끝 모양(headEnd · tailEnd)이 된다
	const HEADS = ["none", "triangle", "stealth", "diamond", "oval", "arrow"];
	const HEAD_K = { sm: 0.7, med: 1, lg: 1.4 };
	/** 촉 하나의 모양 — 선 두께 t, 선 가운데에 맞춘다. 끝(end)은 오른쪽을, 시작(begin)은 왼쪽을 향한다 */
	const headCss = (side, kind, size, t) => {
		const k = HEAD_K[size] || 1, L = (6 + t * 4) * k, H = (3 + t * 2) * k;
		const end = side === "end", edge = end ? "right" : "left";
		const at = (w, h, off) => `position:absolute;${edge}:${P(off)};top:${P(-(t / 2) - h / 2)};width:${P(w)};height:${P(h)}`;
		const poly = (pts) => `;background:currentColor;clip-path:polygon(${(end ? pts : pts.map(([x, y]) => [100 - x, y])).map(([x, y]) => `${x}% ${y}%`).join(",")})`;
		if (kind === "stealth") return at(L, H * 2, -1) + poly([[0, 0], [100, 50], [0, 100], [35, 50]]);
		if (kind === "diamond") return at(L, H * 2, -L / 2) + poly([[50, 0], [100, 50], [50, 100], [0, 50]]);
		if (kind === "oval") return at(H * 2, H * 2, -H) + ";background:currentColor;border-radius:50%";
		if (kind === "arrow") return at(L, H * 2, -1) + poly([[0, 0], [100, 50], [0, 100], [0, 100 - 100 * t / (H * 2)], [100 - 100 * t / L, 50], [0, 100 * t / (H * 2)]]);
		// 삼각형 — 예전 촉과 같은 테두리 삼각형 (크기 보통이면 모양이 바뀌지 않는다)
		return `position:absolute;${edge}:-1px;top:${P(-(t / 2) - H)};width:0;height:0;border-${end ? "left" : "right"}:${P(L)} solid currentColor;border-top:${P(H)} solid transparent;border-bottom:${P(H)} solid transparent`;
	};
	const headHtml = (side, kind, size, t) => `<i data-h="${side}" data-k="${kind}" data-s="${size}" style="${headCss(side, kind, size, t)}"></i>`;
	/** 화살표 · 선의 두 끝 — 촉 <i> 에서 읽는다. 크기는 두 끝이 같이 쓴다 (PowerPoint 는 끝마다 따로지만 갤러리는 같게 준다) */
	const headsOf = (el) => {
		const out = { begin: "none", end: "none", size: "med" };
		for (const i of el.querySelectorAll(":scope > i")) {
			const side = i.getAttribute("data-h") || "end", kind = i.getAttribute("data-k") || "triangle";
			if (side !== "begin" && side !== "end") continue;
			out[side] = HEADS.includes(kind) ? kind : "triangle";
			if (i.getAttribute("data-s") in HEAD_K) out.size = i.getAttribute("data-s");
		}
		return out;
	};
	/** 촉을 다시 단다 — 종류 · 크기 · 선 두께가 바뀌었을 때 */
	const putHeads = (el, h) => {
		for (const i of el.querySelectorAll(":scope > i")) i.remove();
		const t = parseFloat(el.style.borderTopWidth || css(el).borderTopWidth) || 2;
		for (const side of ["begin", "end"]) if (h[side] && h[side] !== "none") el.insertAdjacentHTML("beforeend", headHtml(side, h[side], h.size || "med", t));
	};
	const makeEl = (kind, r) => {
		const at = `position:absolute;left:${P(r.x)};top:${P(r.y)};`;
		const t = document.createElement("template");
		if (kind === "text") t.innerHTML = `<div style="${at}width:${P(r.w)}"><br></div>`;
		else if (kind === "arrow" || (kind === "line" && r.dx && r.dy)) {
			// 끈 두 점의 가운데에 길이만큼 가로 선을 두고 돌린다 — 가운데를 축으로 도니 양 끝이 끈 자리에 온다. 가로 · 세로 선은 아래의 테두리 선으로
			const len = Math.max(8, Math.hypot(r.dx, r.dy)), deg = (Math.atan2(r.dy, r.dx) * 180) / Math.PI, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
			t.innerHTML = arrowHtml(`position:absolute;left:${P(cx - len / 2)};top:${P(cy - 1)};`, len, deg, 2, kind === "arrow");
		}
		else if (GEOM[kind]) t.innerHTML = `<div data-shape="${kind}" style="${at}width:${P(r.w)};height:${P(r.h)};box-sizing:border-box;${SHAPE};clip-path:${clipOf(kind, r.w, r.h)}"><p style="margin:0;width:100%"></p></div>`;
		else if (kind === "line") t.innerHTML = r.h > r.w
			? `<div style="${at}width:0;height:${P(r.h)};border-left:var(--stroke, 2px) solid var(--ink, #222)"></div>`
			: `<div style="${at}width:${P(r.w)};height:0;border-top:var(--stroke, 2px) solid var(--ink, #222)"></div>`;
		// border-box: 안쪽 여백이 크기에 더해지지 않게 — 2026.11.27 : 빠져 있어 끌어 그린 네모보다 가로 32 · 세로 24px 크게 들어갔다
		else t.innerHTML = `<div style="${at}width:${P(r.w)};height:${P(r.h)};box-sizing:border-box;${SHAPE}${kind === "round" ? ";border-radius:16px" : kind === "ellipse" ? ";border-radius:50%" : ""}"><p style="margin:0;width:100%"></p></div>`;
		return t.content.firstElementChild;
	};
	const finishPlace = (e) => {
		const p = place;
		let r = placeRect(e);
		// 누르기만 했을 때의 크기 — PowerPoint 기본값: 1인치(96px) 정사각형, 몇 도형만 제 비율(삼각형 · 육각형 1060704 EMU 너비 등). 선은 1인치.
		// 2026.11.27 : 200×120 등 종류별 크기 → PowerPoint 와 같게. 글상자는 글에 따라 자라는 폭이 없어 그대로 둔다
		const D = { text: [360, 0], line: [96, 0], arrow: [96, 0], triangle: [111, 96], hexagon: [111, 96], parallelogram: [128, 96], trapezoid: [96, 128] }[p.kind] || [96, 96];
		// 누르기만 했다 — 누른 자리를 왼쪽 위로 기본 크기
		if (r.w < 6 && r.h < 6) r = { x: p.x0, y: p.y0, w: D[0], h: D[1], dx: D[0], dy: D[1] };
		else if (p.kind === "text") r.w = Math.max(r.w, 40);
		setPlace(null);
		const el = makeEl(p.kind, r);
		root.appendChild(el);
		if (p.kind === "text") { fresh = el; startEdit(el, null, true); return; }
		keep(el);
		post({ t: "append", html: clean(el).outerHTML });
		select(el);
	};
	/** 그림 — 쪽의 60% 안에 들게 줄여 가운데에 놓는다 */
	const putImage = async (src) => {
		if (edit) edit.el.blur();
		const probe = new Image();
		probe.src = src;
		await within(probe.decode(), 5000);
		const S = root.getBoundingClientRect(), nw = probe.naturalWidth || 400, nh = probe.naturalHeight || 300;
		const k = Math.min(1, (S.width * 0.6) / nw, (S.height * 0.6) / nh), w = nw * k, h = nh * k;
		const el = document.createElement("img");
		el.setAttribute("src", src);
		el.setAttribute("alt", "");
		el.setAttribute("style", `position:absolute;left:${P((S.width - w) / 2)};top:${P((S.height - h) / 2)};width:${P(w)};height:${P(h)}`);
		root.appendChild(el);
		keep(el);
		post({ t: "append", html: el.outerHTML });
		select(el);
	};

	/** 아이콘 — 앱이 준 svg(icons.ts iconSvg)를 쪽 가운데에 1인치로. 색은 테마 강조색 */
	const putIcon = (html) => {
		if (edit) edit.el.blur();
		const t = document.createElement("template");
		t.innerHTML = String(html || "");
		const el = t.content.firstElementChild;
		if (!el || el.tagName.toLowerCase() !== "svg" || !el.hasAttribute("data-icon")) return;
		const S = root.getBoundingClientRect();
		el.setAttribute("style", `position:absolute;left:${P((S.width - 96) / 2)};top:${P((S.height - 96) / 2)};width:96px;height:96px;color:var(--accent, #2f6fde)`);
		root.appendChild(el);
		keep(el);
		post({ t: "append", html: el.outerHTML });
		select(el);
	};

	// ── 요소 ── 순서 · 맞춤 · 복제 · 복사
	const arrange = (how, x = sel) => {
		// 흐름 요소는 순서를 바꾸면 겹침이 아니라 배치 차례가 바뀐다 — 절대 위치 상자만
		if (!movable(shapeOf(x))) return;
		const el = shapeOf(x), p = el.parentElement, n = p.children.length, i = [...p.children].indexOf(el);
		const to = how === "front" ? n - 1 : how === "back" ? 0 : how === "forward" ? Math.min(n - 1, i + 1) : Math.max(0, i - 1);
		if (to === i) return;
		const from = pathOf(el);
		el.remove();
		p.insertBefore(el, p.children[to] ?? null);
		post({ t: "order", path: from, to });
		// 여러 개를 고른 채면 고른 것을 그대로 둔다 (옮긴 요소는 같은 노드라 표시가 남는다)
		if (more.length) return keep(sel);
		keep(el);
		select(el);
	};
	/** 쪽 가장자리 · 가운데에 맞춘다 (PowerPoint 「슬라이드에 맞춤」). 그린 자리와 쪽의 차이만큼 left · top 을 민다 — 절대 · 흐름 요소에 같이 맞는다 */
	const alignTo = (how) => {
		const el = shapeOf(sel);
		if (!canMove(el)) return;
		const r = el.getBoundingClientRect(), S = root.getBoundingClientRect(), p = posOf(el);
		const dx = { left: S.left - r.left, center: S.left + (S.width - r.width) / 2 - r.left, right: S.right - r.right }[how];
		const dy = { top: S.top - r.top, middle: S.top + (S.height - r.height) / 2 - r.top, bottom: S.bottom - r.bottom }[how];
		setStyle(el, { ...(p.rel ? { position: "relative" } : {}), ...(dx != null ? { left: P(p.l + dx) } : { top: P(p.t + dy) }) });
	};
	// 똑똑한 복제 (PowerPoint 와 같다) — 복제한 것을 옮겨 두고 다시 Ctrl+D 를 누르면 그 옮긴 만큼씩 이어서 복제한다. 같은 간격으로 늘어놓을 때 쓴다
	// 요소가 아니라 길(pathOf)로 기억한다 — 파일에 쓴 뒤 쪽을 다시 읽으면 요소가 새것으로 바뀐다
	let lastDup = null;
	const xyOf = (el) => ({ x: parseFloat(css(el).left) || el.offsetLeft, y: parseFloat(css(el).top) || el.offsetTop });
	const dupStep = (all) => {
		const L = lastDup, now = all.map((x) => pathOf(x).join());
		if (L && L.copies.length === now.length && now.every((p) => L.copies.includes(p))) {
			const a = atPath(L.src0), b = atPath(L.copy0);
			if (a && b) { const p = xyOf(a), q = xyOf(b); return { dx: q.x - p.x, dy: q.y - p.y }; }
		}
		return { dx: 20, dy: 20 };
	};
	const rememberDup = (srcs, copies) => { lastDup = { src0: pathOf(srcs[0]), copy0: pathOf(copies[0]), copies: copies.map((x) => pathOf(x).join()) }; };
	const dup = () => {
		const el = shapeOf(sel), c = clean(el), { dx, dy } = dupStep([el]);
		if (movable(el)) { const p = xyOf(el); c.style.left = P(p.x + dx); c.style.top = P(p.y + dy); }
		const path = pathOf(el);
		el.after(c);
		keep(c);
		post({ t: "after", path, html: c.outerHTML });
		select(c);
		rememberDup([el], [c]);
	};
	/** 여러 개 복제 — 문서 차례대로 하나씩 바로 뒤에 넣고, 새로 생긴 것들을 고른다 */
	const dupMany = () => {
		const all = picks().sort((a, c) => (a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
		const made = [], { dx, dy } = dupStep(all);
		together(() => {
			for (const el of all) {
				const c = clean(el);
				if (movable(el)) { const p = xyOf(el); c.style.left = P(p.x + dx); c.style.top = P(p.y + dy); }
				post({ t: "after", path: pathOf(el), html: c.outerHTML });
				el.after(c);
				made.push(c);
			}
		});
		select(made[0], made.slice(1));
		keep(made[0]);
		rememberDup(all, made);
	};
	/** 복사 — 다른 쪽에 붙여도 같은 자리 · 크기로 서게 절대 위치로 바꿔 넘긴다 (붙여 넣기는 쪽 맨 위에 놓는다). 여러 개면 이어 붙인 HTML 하나로 */
	const copy = () => {
		const S = root.getBoundingClientRect();
		const html = picks().map((x) => {
			const el = more.length ? x : shapeOf(x), c = clean(el);
			if (!movable(el) || el.offsetParent !== root) {
				const r = el.getBoundingClientRect();
				Object.assign(c.style, { position: "absolute", left: P(r.left - S.left), top: P(r.top - S.top), width: P(r.width), margin: "0" });
			}
			return c.outerHTML;
		}).join("");
		post({ t: "copy", html });
	};
	const paste = (html, dx) => {
		const t = document.createElement("template");
		t.innerHTML = String(html || "").trim();
		const els = [...t.content.children];
		if (!els.length) return;
		together(() => {
			for (const el of els) {
				if (dx) { el.style.left = P((parseFloat(el.style.left) || 0) + dx); el.style.top = P((parseFloat(el.style.top) || 0) + dx); }
				root.appendChild(el);
				post({ t: "append", html: el.outerHTML });
			}
		});
		select(els[0], els.slice(1));
		keep(els[0]);
	};

	// ── 서식 ──
	/** 글을 고치는 중에 글자 일부를 골랐는가 — 그러면 굵게 · 색은 고른 글자에만 */
	const ranged = () => {
		if (!edit) return false;
		const s = getSelection();
		return !!s.rangeCount && !s.isCollapsed && edit.el.contains(s.anchorNode);
	};
	const exec = (c, v) => { document.execCommand("styleWithCSS", false, true); document.execCommand(c, false, v); announce(); };
	/** var(--accent) 같은 색을 rgb 로 — execCommand 는 CSS 변수를 받지 않는다 */
	const rgbOf = (v) => {
		const probe = document.createElement("span");
		probe.style.color = v;
		root.appendChild(probe);
		const c = css(probe).color;
		probe.remove();
		return c;
	};
	/** 그 요소에 굵게 · 기울임 · 밑줄 · 취소선이 켜져 있는가 */
	const toggled = (el, what) => {
		const s = css(el);
		return what === "bold" ? +s.fontWeight >= 600 : what === "italic" ? s.fontStyle === "italic" : s.textDecorationLine.includes(what === "strike" ? "line-through" : "underline");
	};
	/** 켜고 끈다. on 을 주면 그 쪽으로 맞춘다 (여러 개를 고른 채 누르면 첫째를 기준으로 모두 같게) */
	const toggle = (what, el = edit ? edit.el : sel, on) => {
		if (!ranged() && !more.length) revive();
		if (ranged()) return exec(what === "strike" ? "strikeThrough" : what);
		// 켜졌는지는 첫 글자로 본다 — 서식 띠의 눌림과 같다. 상자 값으로 보면 가져온 PPTX 글(조각마다 굵게)은 늘 「꺼짐」이라 끌 수가 없었다 (2026.12.02)
		const run = firstRun(el) || el, s = css(run), cur = toggled(run, what);
		if (on !== undefined && on === cur) return;
		// 밑줄 · 취소선은 한 속성(text-decoration)을 나눠 쓴다: 하나를 켜고 끌 때 다른 하나를 지우지 않는다
		const deco = (k) => {
			const on = new Set(s.textDecorationLine.split(/\s+/).filter((x) => x && x !== "none"));
			if (on.has(k)) on.delete(k); else on.add(k);
			return on.size ? [...on].join(" ") : "none";
		};
		// 안쪽 조각의 같은 서식과, 끌 때는 그 서식을 거는 태그(<b> · <i> …)도 걷는다 (boxStyle)
		const TAG = { bold: "b, strong", italic: "i, em", underline: "u", strike: "s, strike, del" }[what];
		if (what === "bold") boxStyle(el, { "font-weight": cur ? "400" : "700" }, cur && TAG);
		else if (what === "italic") boxStyle(el, { "font-style": cur ? "normal" : "italic" }, cur && TAG);
		else if (what === "strike") boxStyle(el, { "text-decoration": deco("line-through") }, cur && TAG);
		else boxStyle(el, { "text-decoration": deco("underline") }, cur && TAG);
	};
	// ── 도형 효과 (2026.12.01 「도형 효과」) ── 그림자 · 네온 · 부드러운 가장자리 · 반사.
	// 화면에는 CSS 로 그린다: 그림자 · 네온은 box-shadow 층(네온은 늘 마지막 층), 부드러운 가장자리는 네 변을 투명하게 깎는 mask, 반사는 -webkit-box-reflect.
	// 무엇을 켰는지는 사용자 지정 속성(--fx-glow · --fx-soft · --fx-reflect)에 같이 적는다. --fx- 를 붙이는 까닭: 테마에 --soft 라는 색 변수가 있어 그 이름을 쓰면 요소 안 테마 색을 덮는다 — 내보낼 때 CSS 꼴을 거꾸로 짐작하지 않고 이것으로 PowerPoint 효과를 만든다 (exportPptx putEffects)
	const REFLECT = { tight: { end: 35, a: 0.5, d: 0 }, half: { end: 55, a: 0.5, d: 5 }, full: { end: 90, a: 0.5, d: 0 } };
	const glowLayer = (g) => `0 0 ${g.r}px ${Math.round(g.r / 3)}px ${g.color}`;
	// 2026.12.02 : 입체 효과 · 3차원 회전 (PowerPoint 「도형 효과 › 입체 효과 · 3차원 회전 · 미리 설정」). 켠 것은 --fx-bevel · --fx-3d 에 PowerPoint 이름으로 적고,
	//   내보낼 때 그 이름 그대로 sp3d › bevelT(prst) · scene3d › camera(prst) 가 된다 (exportPptx put3d).
	// 입체 효과 — PowerPoint 는 빛을 받은 모서리 면을 그린다. 화면은 안쪽 그림자 층(밝은 위 · 왼쪽, 어두운 아래 · 오른쪽)으로 6pt 너비의 모서리를 흉내 낼 뿐이라
	//   면의 굴곡 · 반짝임은 PowerPoint 와 같지 않다. 층은 box-shadow 의 그림자 층 뒤 · 네온 층 앞에 둔다 (fxOf 가 끝에서부터 걷어 낸다)
	const BEVEL = {
		circle: ["inset 2px 2px 3px rgba(255, 255, 255, 0.55)", "inset -3px -3px 6px rgba(0, 0, 0, 0.4)"],
		relaxedInset: ["inset 0 0 0 1px rgba(255, 255, 255, 0.35)", "inset 3px 3px 5px rgba(0, 0, 0, 0.35)", "inset -2px -2px 3px rgba(255, 255, 255, 0.35)"],
		angle: ["inset 8px 8px 0 -4px rgba(255, 255, 255, 0.25)", "inset -8px -8px 0 -4px rgba(0, 0, 0, 0.4)"],
		softRound: ["inset 0 0 4px 3px rgba(0, 0, 0, 0.3)", "inset 0 0 0 1px rgba(255, 255, 255, 0.4)"],
		convex: ["inset 0 10px 12px -6px rgba(255, 255, 255, 0.5)", "inset 0 -10px 12px -6px rgba(0, 0, 0, 0.4)"],
		slope: ["inset 5px 5px 0 -1px rgba(0, 0, 0, 0.3)", "inset -5px -5px 0 -1px rgba(255, 255, 255, 0.3)"],
	};
	// 3차원 회전 — PowerPoint 카메라 미리 설정의 [X 회전(경도) · Y 회전(위도) · 원근]. PowerPoint 로 그려 본 모양에 맞춘 값이다 (2026.12.02 실측).
	//   화면은 rotateX(-Y) rotateY(-X), 원근이면 perspective(1500px) 를 앞에 둔다. 1500px 는 PowerPoint 원근(시야 45°)이 그린 앞뒤 변 길이 비에 맞춘 값으로,
	//   PowerPoint 처럼 도형 크기와 상관없이 같다. 빛에 따라 면이 밝아지고 어두워지는 것은 그리지 않는다
	const CAM = {
		isometricLeftDown: [45, 35.3, 0], isometricRightUp: [315, 35.3, 0],
		isometricOffAxis1Left: [64, 18, 0], isometricOffAxis1Right: [334, 18, 0], isometricOffAxis2Left: [26, 18, 0], isometricOffAxis2Right: [296, 18, 0],
		perspectiveLeft: [20, 0, 1], perspectiveRight: [340, 0, 1], perspectiveAbove: [0, 340, 1], perspectiveBelow: [0, 20, 1],
		perspectiveRelaxed: [0, 309.6, 1], perspectiveRelaxedModerately: [0, 324.8, 1],
	};
	const signed = (d) => Math.round(((((d + 180) % 360) + 360) % 360 - 180) * 10) / 10;
	const camCss = (k) => { const c = CAM[k]; return c ? `${c[2] ? "perspective(1500px) " : ""}rotateX(${signed(-c[1])}deg) rotateY(${signed(-c[0])}deg)` : ""; };
	const CAM_RE = /(perspective|rotateX|rotateY|rotateZ|rotate3d)\([^)]*\)\s*/g;
	/** 지금 켠 효과 — 네온 { r, color } · 부드러운 가장자리 px · 반사 종류 · 입체 효과 · 3차원 회전 이름 · 그림자(box-shadow 의 네온 · 입체 아닌 층) */
	const fxOf = (el) => {
		if (!el?.style) return null;
		const st = el.style, g = st.getPropertyValue("--fx-glow").trim(), soft = parseFloat(st.getPropertyValue("--fx-soft")) || 0, reflect = st.getPropertyValue("--fx-reflect").trim() || null;
		const bv = st.getPropertyValue("--fx-bevel").trim(), cam = st.getPropertyValue("--fx-3d").trim();
		const gm = /^([\d.]+)px\s+(.+)$/.exec(g);
		const glow = gm ? { r: +gm[1], color: gm[2] } : null;
		const bevel = bv in BEVEL ? bv : null;
		const layers = splitTop(css(el).boxShadow === "none" ? "" : st.boxShadow || "");
		if (glow) layers.pop();
		if (bevel) layers.splice(Math.max(0, layers.length - BEVEL[bevel].length));
		return { glow, soft, reflect: reflect in REFLECT ? reflect : null, bevel, cam: cam in CAM ? cam : null, shadow: layers.join(", ") || null };
	};
	const setFx = (el, v) => {
		const cur = fxOf(el) || {};
		const next = { ...cur, ...v };
		const shadow = "shadow" in v ? v.shadow : cur.shadow;
		const bevel = next.bevel in BEVEL ? next.bevel : null;
		const st = {
			"box-shadow": [shadow, ...(bevel ? BEVEL[bevel] : []), next.glow ? glowLayer(next.glow) : null].filter(Boolean).join(", ") || "none",
			"--fx-glow": next.glow ? `${next.glow.r}px ${next.glow.color}` : "",
			"--fx-bevel": bevel || "",
		};
		if ("cam" in v) {
			// 돌리기(rotate) · 뒤집기는 그대로 두고 3차원 회전 함수만 바꾼다
			const p = tfOf(el), k = v.cam in CAM ? v.cam : null;
			p.rest = [k ? camCss(k) : "", p.rest.replace(CAM_RE, "").trim()].filter(Boolean).join(" ");
			Object.assign(st, { "--fx-3d": k || "", transform: tfText(p) });
		}
		if ("soft" in v) {
			const r = v.soft || 0;
			// 네 변에서 r 만큼 투명하게 — 가로 · 세로 띠를 겹친다(intersect)
			const m = r ? `linear-gradient(to right, transparent, #000 ${r}px, #000 calc(100% - ${r}px), transparent), linear-gradient(to bottom, transparent, #000 ${r}px, #000 calc(100% - ${r}px), transparent)` : "";
			Object.assign(st, { "--fx-soft": r ? r + "px" : "", "mask-image": m, "-webkit-mask-image": m, "mask-composite": r ? "intersect" : "" });
		}
		if ("reflect" in v) {
			const k = REFLECT[v.reflect];
			Object.assign(st, { "--fx-reflect": k ? v.reflect : "", "-webkit-box-reflect": k ? `below ${k.d}px linear-gradient(transparent ${100 - k.end}%, rgba(255, 255, 255, ${k.a}))` : "" });
		}
		setStyle(el, st);
	};
	/** 위 · 아래 첨자 — 글자를 골랐으면 그 글자, 아니면 글 전체. 이미 그 첨자면 푼다 */
	const scriptAt = (host) => {
		if (!host) return null;
		const s0 = getSelection();
		let n = edit && s0.rangeCount ? s0.anchorNode : host.querySelector?.("sup, sub, [style*=vertical-align]") || host;
		for (let e = n?.nodeType === 3 ? n.parentElement : n; e && host.contains(e); e = e.parentElement) {
			const va = css(e).verticalAlign;
			if (va === "super" || va === "sub") return va === "super" ? "sup" : "sub";
		}
		return null;
	};
	const setScript = (el, kind) => {
		if (!(edit && ranged()) && !more.length) revive();
		if (edit && ranged()) return exec(kind === "sup" ? "superscript" : "subscript");
		const host = edit ? edit.el : textAt(el, null);
		if (!host) return;
		const on = scriptAt(host) === kind;
		// 풀기 — <sup> · <sub> 와 첨자 꾸밈을 걷어 글만 남긴다
		for (const e of [...host.querySelectorAll("sup, sub")]) e.replaceWith(...e.childNodes);
		for (const e of [...host.querySelectorAll("span")]) if (/vertical-align/.test(e.getAttribute("style") || "")) { e.style.removeProperty("vertical-align"); e.style.removeProperty("font-size"); if (!e.getAttribute("style")) e.replaceWith(...e.childNodes); }
		if (!on) { const all = document.createRange(); all.selectNodeContents(host); wrapRange(host, all, { "vertical-align": kind === "sup" ? "super" : "sub", "font-size": "66%" }); }
		rewrite(host);
	};
	/** 윤곽선 — 한 변만 그은 요소(선 · 밑줄 띠)는 그 변만 바꾼다. 네 변을 다 켜면 선이 상자가 된다.
	 *  늘 묶음 속성(border · border-top …) 전체를 다시 쓴다. `border: 1px solid var(--line)` 처럼 CSS 변수가 든 묶음에서
	 *  border-top-width 하나만 바꾸면 브라우저가 나머지 낱 속성을 빈 값으로 만들어 원본에 `border-top-style: ;` 가 남고 선이 사라진다 (2026.11.25 실측) */
	const setLine = (el, v) => {
		// 화살표: 선 · 촉이 color 하나를 같이 쓴다. 두께는 선과 촉 크기를 함께, 없음은 고르지 않는다(지우기로)
		if (el.hasAttribute("data-arrow")) {
			if (v.color) setStyle(el, { color: v.color });
			if (v.dash) setStyle(el, { "border-top-style": v.dash });
			if (v.width) together(() => { const h = headsOf(el); setStyle(el, { "border-top-width": P(v.width) }); if (el.querySelector(":scope > i")) { putHeads(el, h); rewrite(el); } });
			// 화살표 모양 — 시작 · 끝 종류, 크기
			if (v.begin || v.end || v.size) { const h = { ...headsOf(el), ...(v.begin ? { begin: v.begin } : {}), ...(v.end ? { end: v.end } : {}), ...(v.size ? { size: v.size } : {}) }; putHeads(el, h); rewrite(el); }
			return;
		}
		if (v.none) return setStyle(el, { border: "none" });
		const s = css(el), all = ["top", "right", "bottom", "left"];
		const on = all.filter((k) => s.getPropertyValue(`border-${k}-style`) !== "none" && parseFloat(s.getPropertyValue(`border-${k}-width`)) > 0);
		const of = (k) => `${v.width ? v.width + "px" : on.length ? s.getPropertyValue(`border-${k}-width`) : "2px"} ${v.dash || (on.length ? s.getPropertyValue(`border-${k}-style`) : "solid")} ${v.color || (on.length ? s.getPropertyValue(`border-${k}-color`) : "var(--ink, #222)")}`;
		if (!on.length || on.length === 4) return setStyle(el, { border: of(on[0] || "top") });
		setStyle(el, Object.fromEntries(on.map((k) => [`border-${k}`, of(k)])));
	};

	// ── 글머리 기호 · 번호 ── 문단마다 data-li 를 달고 맨 앞에 표지(span data-bu)를 둔다. 내어쓰기는 padding-left 와 음수 text-indent.
	// 표지를 글자(::marker · list-style)로 두지 않는 까닭: 목록 항목(list-item)은 내보낼 때 통째로 그림이 된다 (extract needsDeep).
	// 표지 span 이 있으면 내보내기가 그 문단을 PowerPoint 글머리 문단으로 바꾼다 (extract 「글자」) (2026.11.27)
	const MARK = "display:inline-block;min-width:1.3em;text-indent:0";
	const listOf = (el) => (el.closest?.("[data-li]") && root.contains(el.closest("[data-li]")) ? el.closest("[data-li]").querySelector(":scope > [data-bu]") : el.querySelector?.("[data-li] > [data-bu]")) || null;
	/** 목록을 다는 그릇: 외동 덩이 자식만 둔 상자(도형의 <p>)면 그 자식까지 내려간다. 고른 것이 목록 문단이면 그 부모 */
	const listHost = (el) => {
		const li = el.closest?.("[data-li]");
		if (li && root.contains(li) && li.parentElement) return li.parentElement;
		let h = el;
		while (h.children.length === 1 && !ownText(h) && !INLINE.has(h.children[0].tagName) && !h.children[0].matches(NOTEXT)) h = h.children[0];
		return h;
	};
	/** 고친 그릇을 원본에 되쓴다: 글을 고치는 중이면 마칠 때 innerHTML 째로 쓰이므로 따로 보내지 않는다 */
	const rewrite = (host) => {
		if (edit && edit.el.contains(host)) return announce();
		if (batch) later = host; else keep(sel || host);
		post({ t: "edit", path: pathOf(host), html: host.innerHTML });
		if (batch) return;
		placeHandles();
		announce();
	};
	/** 그 글의 목록 갈래 — "num" · "bu" · null (setList 가 켜고 끄는 기준) */
	const listKindOf = (el) => {
		const mk = [...listHost(el).children].find((c) => c.hasAttribute("data-li"))?.querySelector(":scope > [data-bu]");
		return mk ? (/\d/.test(mk.getAttribute("data-bu")) ? "num" : "bu") : null;
	};
	const setList = (el, kind) => {
		const host = listHost(el);
		let items = [...host.children].filter((c) => c.hasAttribute("data-li"));
		const mk = items[0]?.querySelector(":scope > [data-bu]");
		const cur = mk ? (/\d/.test(mk.getAttribute("data-bu")) ? "num" : "bu") : null;
		if (cur === kind) {
			// 끄기: 표지와 내어쓰기만 걷는다. 줄마다 나눈 문단은 그대로 둔다
			for (const li of items) {
				li.querySelector(":scope > [data-bu]")?.remove();
				li.removeAttribute("data-li");
				li.style.removeProperty("padding-left");
				li.style.removeProperty("text-indent");
				if (!li.getAttribute("style")) li.removeAttribute("style");
			}
			return rewrite(host);
		}
		if (!items.length) {
			const blocks = [...host.children].filter((c) => !INLINE.has(c.tagName) && !c.matches(NOTEXT) && !css(c).display.startsWith("inline"));
			const loose = [...host.childNodes].some((n) => (n.nodeType === 3 && n.nodeValue.trim()) || (n.nodeType === 1 && !blocks.includes(n) && n.tagName !== "BR"));
			if (blocks.length && !loose) items = blocks;
			else {
				// 줄 바꿈(<br>)으로만 나뉜 글: 줄마다 문단으로. 빈 줄은 뺀다
				const lines = host.innerHTML.split(/<br\s*\/?>/i).filter((l) => l.replace(/<[^>]*>|&nbsp;|\s/g, ""));
				host.innerHTML = (lines.length ? lines : [""]).map((l) => `<div>${l}</div>`).join("");
				items = [...host.children];
			}
		}
		items.forEach((li, i) => {
			const m0 = kind === "num" ? `${i + 1}.` : "•";
			li.setAttribute("data-li", "");
			if (!li.style.paddingLeft) li.style.paddingLeft = "1.3em";
			li.style.textIndent = "-1.3em";
			let m = li.querySelector(":scope > [data-bu]");
			if (!m) { m = document.createElement("span"); m.setAttribute("style", MARK); li.prepend(m); }
			m.setAttribute("data-bu", m0);
			m.textContent = m0;
		});
		rewrite(host);
	};
	/** 번호 목록이면 차례대로 다시 매긴다: 항목을 지우거나 Enter 로 늘린 뒤 */
	const renumber = (host) => {
		for (const h of new Set([...host.querySelectorAll("[data-li]")].map((li) => li.parentElement))) {
			const items = [...h.children].filter((c) => c.hasAttribute("data-li"));
			if (!/\d/.test(items[0]?.querySelector(":scope > [data-bu]")?.getAttribute("data-bu") || "")) continue;
			items.forEach((li, i) => { const m = li.querySelector(":scope > [data-bu]"); if (m) { m.setAttribute("data-bu", `${i + 1}.`); m.textContent = `${i + 1}.`; } });
		}
	};
	/** 목록을 고치는 중 Enter: 다음 항목을 연다 (PowerPoint 와 같다). 빈 항목에서 누르면 그 항목을 걷고 마친다. 목록 밖이면 false */
	const listEnter = () => {
		const s = getSelection(), at = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
		const li = at?.closest?.("[data-li]");
		if (!li || !edit.el.contains(li) || li === edit.el) return false;
		const mk = li.querySelector(":scope > [data-bu]");
		const rest = [...li.childNodes].filter((n) => n !== mk).map((n) => n.textContent).join("").trim();
		if (!rest) { if ([...li.parentElement.children].length > 1) li.remove(); edit.el.blur(); return true; }
		document.execCommand("insertParagraph");
		// 웹뷰가 새로 연 문단: 속성(data-li · 내어쓰기)을 앞 항목에서 받고, 표지를 맨 앞에 둔다
		const s2 = getSelection(), now = s2.anchorNode && (s2.anchorNode.nodeType === 1 ? s2.anchorNode : s2.anchorNode.parentElement);
		let nl = now;
		while (nl && nl.parentElement !== li.parentElement) nl = nl.parentElement;
		if (nl && nl !== li) {
			for (const a of ["data-li", "style"]) if (!nl.hasAttribute(a) && li.hasAttribute(a)) nl.setAttribute(a, li.getAttribute(a));
			let m = nl.querySelector(":scope > [data-bu]");
			if (m && m !== nl.firstElementChild) { m.remove(); m = null; }
			if (!m && mk) { m = mk.cloneNode(true); nl.prepend(m); }
			if (m) m.contentEditable = "false";
			// 커서를 표지 뒤로: 표지 안에서 글을 쓰면 표지가 늘어난다
			if (m) { const r = document.createRange(); r.setStartAfter(m); r.collapse(true); s2.removeAllRanges(); s2.addRange(r); }
		}
		renumber(edit.el);
		return true;
	};
	/** 들여쓰기: 목록이면 문단마다, 아니면 그 글 덩이의 왼쪽 안쪽 여백을 24px 씩 (PowerPoint 「목록 수준 늘림 · 줄임」) */
	const indent = (el, d) => {
		const host = listHost(el), items = [...host.children].filter((c) => c.hasAttribute("data-li"));
		if (!items.length) return setStyle(el, { "padding-left": P(Math.max(0, (parseFloat(css(el).paddingLeft) || 0) + 24 * d)) });
		for (const li of items) {
			const min = parseFloat(css(li.querySelector(":scope > [data-bu]") || li).minWidth) || 0;
			li.style.paddingLeft = P(Math.max(min, (parseFloat(css(li).paddingLeft) || 0) + 24 * d));
		}
		rewrite(host);
	};

	// ── 수식 ── 앱이 식 원문(src)과 그린 MathML(html)을 보낸다 (math.ts). 고른 것이 수식이면 바꾸고, 아니면 쪽 가운데쯤에 새로 넣는다
	const putEq = (v) => {
		if (!v || typeof v.src !== "string" || typeof v.html !== "string") return;
		if (edit) edit.el.blur();
		// 잉크를 수식으로 (2026.12.02) — 고른 잉크 자리(왼쪽 위)에 잉크 높이에 맞는 글자 크기로 넣고 그 잉크를 지운다. 되돌리기 한 칸
		const im = v.ink && inkMath ? inkMath : null;
		inkMath = null;
		if (im) {
			const el = document.createElement("div");
			el.setAttribute("data-eq", v.src);
			el.setAttribute("style", `position:absolute;left:${P(Math.round(im.box.x))};top:${P(Math.round(im.box.y))};font-size:${Math.round(Math.max(20, Math.min(120, im.box.h * 0.6)))}px;color:var(--ink, #1a1a1a)`);
			el.innerHTML = v.html;
			flushInk(true);
			together(() => {
				for (const x of im.els) if (x.isConnected) { post({ t: "remove", path: pathOf(x) }); x.remove(); }
				root.appendChild(el);
				post({ t: "append", html: el.outerHTML });
			});
			keep(el);
			select(el);
			return;
		}
		const cur = sel?.closest?.("[data-eq]");
		if (cur && root.contains(cur)) {
			cur.setAttribute("data-eq", v.src);
			cur.innerHTML = v.html;
			keep(cur);
			// 원문 속성까지 바꾸므로 요소째 갈아 끼운다 — 바로 뒤에 새 것을 넣고 옛것을 지워 겹침 차례를 지킨다
			together(() => { post({ t: "after", path: pathOf(cur), html: clean(cur).outerHTML }); post({ t: "remove", path: pathOf(cur) }); });
			return;
		}
		const S = root.getBoundingClientRect();
		const el = document.createElement("div");
		el.setAttribute("data-eq", v.src);
		el.setAttribute("style", `position:absolute;left:${P(S.width * 0.3)};top:${P(S.height * 0.4)};font-size:40px;color:var(--ink, #1a1a1a)`);
		el.innerHTML = v.html;
		root.appendChild(el);
		keep(el);
		post({ t: "append", html: el.outerHTML });
		select(el);
	};

	// ── 표 ── 넣기와 행 · 열 고치기. 고친 표는 innerHTML 째로 되쓴다
	// 2026.12.02 : 새 표의 머리글 행을 강조 색으로 칠하던 PowerPoint 기본 꼴을 걷었다. 머리글은 굵은 글과 짙은 아래 선뿐이다. 색은 「표 스타일」로 고른다.
	//   열 너비는 처음부터 고정(table-layout: fixed · 칸마다 너비)이다. 자동 너비면 칸에 글을 칠 때마다 그 열이 다른 열을 밀어낸다 (PowerPoint 표도 열 너비가 고정이다)
	const putTable = ({ r, c }) => {
		if (edit) edit.el.blur();
		const S = root.getBoundingClientRect(), w = Math.min(S.width * 0.8, c * 180);
		const pad = `padding:8px 12px;text-align:left;width:${P(w / c)};box-sizing:border-box`, line = "1px solid var(--line, #c8c8c8)";
		// 머리글 칸은 네 변을 따로 쓴다. var() 가 든 border 줄임 속성 위에 border-bottom 을 덮으면 나머지 변이 사라진다 (splitBorder 와 같은 까닭)
		const head = `<tr>${`<th style="${pad};border-top:${line};border-right:${line};border-left:${line};border-bottom:2px solid var(--ink, #1a1a1a);font-weight:700"></th>`.repeat(c)}</tr>`;
		const body = `<tr>${`<td style="${pad};border:${line}"></td>`.repeat(c)}</tr>`.repeat(Math.max(0, r - 1));
		const t = document.createElement("template");
		t.innerHTML = `<table style="position:absolute;left:${P((S.width - w) / 2)};top:${P(S.height * 0.3)};width:${P(w)};border-collapse:collapse;table-layout:fixed"><tbody>${head}${body}</tbody></table>`;
		const el = t.content.firstElementChild;
		root.appendChild(el);
		// 빈 칸에는 글 한 줄 높이가 없어 행이 납작하다. 글을 치는 순간 행이 불쑥 커지지 않게 행마다 한 줄 높이를 둔다
		const probe = el.rows[0].cells[0];
		probe.innerHTML = "<br>";
		const h = probe.getBoundingClientRect().height;
		probe.innerHTML = "";
		for (const tr of el.rows) tr.style.height = P(h);
		keep(el);
		post({ t: "append", html: el.outerHTML });
		select(el);
	};
	/** 표의 눈금 — 합친 칸이 덮는 자리까지 map[행][열] 에 그 칸을, pos 에 칸마다 시작 자리를 */
	const grid = (table) => {
		const map = [], pos = new Map();
		[...table.rows].forEach((tr, r) => {
			map[r] ||= [];
			let c = 0;
			for (const cell of tr.cells) {
				while (map[r][c]) c++;
				pos.set(cell, { r, c });
				for (let dr = 0; dr < cell.rowSpan; dr++) for (let dc = 0; dc < cell.colSpan; dc++) (map[r + dr] ||= [])[c + dc] = cell;
				c += cell.colSpan;
			}
		});
		return { map, pos };
	};
	// ── 표 디자인 · 레이아웃 ── 리본의 표 탭 둘 (Ribbon.tsx TableDesignTab · TableLayoutTab)
	//   선택     셀 · 행 · 열 · 표 — 다음 칸 서식이 닿을 범위. 쪽을 누르면 푼다
	//   스타일   앱이 보낸 규칙(tableStyle.ts tblRules)을 칸 자리마다 인라인 서식으로 — 표에 data-tbl-style · data-tbl-opts 를 남긴다
	//   칸 서식  음영 · 테두리(모든 · 바깥쪽 · 안쪽 · 위 · 아래 · 왼쪽 · 오른쪽 · 안쪽 가로 · 안쪽 세로 · 없음) · 맞춤 · 셀 여백 · 텍스트 방향
	//   크기     행 높이 · 열 너비 · 같게 · 표 크기 · 셀 분할
	// 칸은 innerHTML 째로, 표 자체의 속성 · 서식(스타일 이름 · 그림자 · 너비)은 attr · patch 로 함께 되쓴다 (innerHTML 에 들지 않는다)
	let tscope = null;
	/** 지금 칸에서 「선택」 범위의 칸들 */
	const scopeOf = (table, td) => {
		const g = grid(table), at = g.pos.get(td), all = [...new Set(g.map.flat())].filter(Boolean);
		const kind = tscope?.table === table ? tscope.kind : "cell";
		// 끌어 고른 칸 범위 — 처음 칸과 끝 칸을 품는 네모에 걸친 칸 모두 (병합 칸은 걸치기만 해도 든다)
		if (kind === "range") {
			const A = g.pos.get(tscope.a), B = g.pos.get(tscope.b);
			if (!A || !B) return [td];
			const r1 = Math.min(A.r, B.r), r2 = Math.max(A.r + tscope.a.rowSpan - 1, B.r + tscope.b.rowSpan - 1);
			const c1 = Math.min(A.c, B.c), c2 = Math.max(A.c + tscope.a.colSpan - 1, B.c + tscope.b.colSpan - 1);
			return all.filter((c) => { const p = g.pos.get(c); return p.r <= r2 && p.r + c.rowSpan - 1 >= r1 && p.c <= c2 && p.c + c.colSpan - 1 >= c1; });
		}
		if (!at || kind === "cell") return [td];
		if (kind === "table") return all;
		const inRows = (c) => { const p = g.pos.get(c); return p.r <= at.r + td.rowSpan - 1 && p.r + c.rowSpan - 1 >= at.r; };
		const inCols = (c) => { const p = g.pos.get(c); return p.c <= at.c + td.colSpan - 1 && p.c + c.colSpan - 1 >= at.c; };
		return all.filter(kind === "row" ? inRows : inCols);
	};
	const markScope = () => {
		for (const x of root.querySelectorAll("[data-deck-tsel]")) x.removeAttribute("data-deck-tsel");
		if (tscope?.table?.isConnected && lastCell?.isConnected && tscope.table.contains(lastCell)) for (const c of scopeOf(tscope.table, lastCell)) c.setAttribute("data-deck-tsel", "");
	};
	// ── 표 칸 끌어 고르기 (2026.12.10 · 사용자: 「표를 드래그해서 한꺼번에 수정이 안 된다」) ──
	// 고른 표(또는 고치는 칸)의 칸을 누르고 같은 표의 다른 칸으로 끌면 그 사이 네모의 칸들을 고른다 (PowerPoint 와 같다).
	// 고른 칸에는 글자 서식(크기 · 글꼴 · 색 · 굵게 …) · 채우기, 표 탭의 칸 서식(음영 · 테두리 · 맞춤)이 한꺼번에 들어가고, Delete 는 칸 글을 비운다.
	// 고르지 않은 표는 지금처럼 누르고 끌면 표를 옮긴다. 고른 표는 테두리 띠로 옮긴다 (칸 안에서 끌면 칸 고르기)
	let cellPick = null;
	const cellPickDown = (e) => {
		cellPick = null;
		if (mode !== "edit" || e.button !== 0 || e.shiftKey || e.ctrlKey || e.altKey) return;
		const td = e.target?.closest?.("td, th"), table = td?.closest("table");
		if (!td || !table || !root.contains(table)) return;
		if (sel === table || sel?.closest?.("table") === table || (edit && table.contains(edit.el))) cellPick = { table, a: td, on: false };
	};
	/** 끄는 중 — 다른 칸에 닿으면 칸 고르기로 바꾼다. 이 움직임을 맡았으면 true */
	const cellPickMove = (e) => {
		if (!cellPick) return false;
		if (!(e.buttons & 1)) { cellPick = null; return false; }
		const { table, a } = cellPick;
		const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("td, th");
		const inT = hit && hit.closest("table") === table ? hit : null;
		if (!cellPick.on && inT && inT !== a) {
			cellPick.on = true;
			if (edit) leaveEdit();
			drag = null;
			select(table);
			getSelection()?.removeAllRanges();
		}
		if (cellPick.on) {
			if (inT && (tscope?.kind !== "range" || tscope.b !== inT)) {
				tscope = { table, kind: "range", a, b: inT };
				lastCell = a;
				markScope();
				announce();
			}
			return true;
		}
		// 아직 처음 칸 안 — 고른 표를 옮기지 않는다. 고치는 중이면 웹뷰가 칸 안 글자를 고른다
		return drag?.el === table && !drag.moved;
	};
	/** 끌어 고른 칸들 — 고른 표가 그대로일 때만 */
	const rangeCells = () => (!edit && tscope?.kind === "range" && tscope.table.isConnected && sel === tscope.table && tscope.a?.isConnected && tscope.b?.isConnected ? scopeOf(tscope.table, tscope.a) : null);
	/** 칸 범위에 칸마다 입히는 명령 — 글자 서식 · 문단 맞춤 · 줄 간격 (채우기는 표 음영으로) */
	const RANGE_CMDS = new Set(["toggle", "font", "spacing", "case", "size", "color", "highlight", "clear", "tshadow", "tstroke", "script", "align", "lineHeight"]);
	/** 표의 열 너비(px) — 한 열만 덮는 칸에서 잰다 */
	const colWidths = (table, g = grid(table)) => {
		const n = Math.max(...g.map.map((r) => r.length));
		return Array.from({ length: n }, (_, c) => {
			const one = g.map.map((r) => r[c]).find((x) => x && x.colSpan === 1);
			return one ? one.getBoundingClientRect().width : table.getBoundingClientRect().width / n;
		});
	};
	/** 열 너비를 W 로 — 한 열만 덮는 칸에 너비를, 표에 그 합을. 칸은 border-box 라 잰 너비 그대로 쓴다 */
	const setCols = (table, W, own) => {
		const g = grid(table);
		for (const c of new Set(g.map.flat())) {
			if (!c) continue;
			if (c.colSpan === 1) { c.style.setProperty("width", P(W[g.pos.get(c).c])); c.style.setProperty("box-sizing", "border-box"); }
			else c.style.removeProperty("width");
		}
		// PPTX 에서 가져온 표는 <col> 로 열 너비를 정한다 (importPptx). 고정 너비 표에서는 칸 너비보다 col 너비가 이기므로 함께 고친다
		const cols = table.querySelectorAll(":scope > colgroup > col");
		if (cols.length === W.length) cols.forEach((x, i) => x.style.setProperty("width", P(W[i])));
		own.width = P(W.reduce((a, b) => a + b, 0));
	};
	/** 표 칸 글을 고치는 동안 열 너비를 붙잡는다. 자동 너비 표(Claude 가 지은 표 대부분)는 글자 하나마다 열 너비를 다시 나눠
	 *  치는 칸이 옆 열을 밀어내며 늘어난다. 첫 행 칸에 지금 너비를 적고 고정 너비로 둔다 (마칠 때 letCols 가 되돌린다 · 짜임은 그대로라 자식 번호 길이 안 바뀐다) */
	const holdCols = (el) => {
		const table = el.closest("td, th")?.closest("table");
		if (!table || !root.contains(table) || css(table).tableLayout === "fixed") return null;
		const g = grid(table), W = colWidths(table, g), sum = (a) => a.reduce((x, y) => x + y, 0);
		// 붙잡는 속성만 적어 두고 되돌린다. 고치는 동안 그 칸에 입힌 다른 서식(글꼴 크기 등)은 살린다
		const was = [], put = (el, k, v) => { was.push([el, k, el.style.getPropertyValue(k)]); el.style.setProperty(k, v); };
		for (const c of table.rows[0]?.cells || []) {
			const k = g.pos.get(c).c;
			put(c, "width", sum(W.slice(k, k + c.colSpan)) + "px");
			put(c, "box-sizing", "border-box");
		}
		put(table, "width", sum(W) + "px");
		put(table, "table-layout", "fixed");
		return { table, W, was };
	};
	const letCols = ({ was }) => {
		for (const [el, k, v] of was.reverse()) { if (v) el.style.setProperty(k, v); else el.style.removeProperty(k); }
		for (const [el] of was) if (el.getAttribute("style") === "") el.removeAttribute("style");
	};
	/** Tab · Shift+Tab: 표 칸 글을 고치는 중이면 다음 · 이전 칸으로 옮겨 그 칸 글을 모두 고른다. 마지막 칸에서 Tab 이면 아래에 행을 하나 더 낸다 (PowerPoint 와 같다).
	 *  새 행은 짜임이 같게 쓰고(live) 쪽을 다시 읽지 않는다. 다시 읽으면 막 시작한 글 고치기가 끊긴다. 표 칸이 아니면 false */
	const tabCell = (d) => {
		const td = edit.el.closest("td, th"), table = td?.closest("table");
		if (!table || !root.contains(table)) return false;
		const cells = [...table.rows].flatMap((tr) => [...tr.cells]);
		edit.el.blur();
		let next = cells[cells.indexOf(td) + d];
		if (!next && d > 0) {
			// 머리글 행 아래에 낼 때는 몸 행 꼴을 따른다 (tableOp rowBelow 와 같다)
			const tr = td.parentElement, model = (tr.querySelector("th") && [...table.rows].find((x) => !x.querySelector("th"))) || tr, nr = model.cloneNode(false);
			for (const c of model.cells) { const x = c.cloneNode(false); for (const a of ["id", "colspan", "rowspan", "data-deck-sel", "data-deck-tsel"]) x.removeAttribute(a); nr.appendChild(x); }
			tr.after(nr);
			next = nr.cells[0];
			post({ t: "edit", path: pathOf(table), html: clean(table).innerHTML, live: true });
		}
		const at = next && (textAt(next, table) || next);
		if (at) startEdit(at, null, true);
		return true;
	};
	/** 칸의 border 줄임 속성을 네 변으로 푼다 — 값에 var() 가 든 줄임 속성은 브라우저가 낱 속성으로 나누지 못해,
	 *  그 위에 border-top 하나만 쓰면 나머지 세 변이 빈 값이 되어 사라진다 (2026.12.01 시험 판에서 확인: 요약 행 · 이웃 칸의 변이 PPTX 에서 없음) */
	const SIDES = ["top", "right", "bottom", "left"];
	const splitBorder = (el) => {
		const sh = el.style.getPropertyValue("border");
		if (!sh) return;
		el.style.removeProperty("border");
		for (const side of SIDES) el.style.setProperty("border-" + side, sh);
	};
	/** 칸 한 변의 테두리 — 겹친 이웃 칸의 마주 보는 변도 같게 (표 테두리는 겹쳐 그려져, 한쪽만 고치면 다른 쪽이 남아 보인다) */
	const OPP = { top: "bottom", bottom: "top", left: "right", right: "left" };
	const setBorders = (table, cells, b) => {
		const g = grid(table);
		// off — 고른 변만 걷는다 (지우개가 표 바깥 선을 지울 때)
		const val = b.which === "none" || b.off ? "none" : `${b.w || 1}px ${b.style || "solid"} ${b.color || "var(--ink, #1a1a1a)"}`;
		const ps = cells.map((el) => ({ el, ...g.pos.get(el), r2: g.pos.get(el).r + el.rowSpan - 1, c2: g.pos.get(el).c + el.colSpan - 1 }));
		const minR = Math.min(...ps.map((x) => x.r)), maxR = Math.max(...ps.map((x) => x.r2)), minC = Math.min(...ps.map((x) => x.c)), maxC = Math.max(...ps.map((x) => x.c2));
		const nbs = (x, side) => {
			const out = new Set();
			if (side === "top") for (let k = x.c; k <= x.c2; k++) out.add(g.map[x.r - 1]?.[k]);
			if (side === "bottom") for (let k = x.c; k <= x.c2; k++) out.add(g.map[x.r2 + 1]?.[k]);
			if (side === "left") for (let k = x.r; k <= x.r2; k++) out.add(g.map[k]?.[x.c - 1]);
			if (side === "right") for (let k = x.r; k <= x.r2; k++) out.add(g.map[k]?.[x.c2 + 1]);
			return [...out].filter(Boolean);
		};
		for (const x of ps) {
			const outer = { top: x.r === minR, bottom: x.r2 === maxR, left: x.c === minC, right: x.c2 === maxC };
			for (const side of ["top", "bottom", "left", "right"]) {
				const on = b.which === "all" || b.which === "none" || (b.which === "outside" && outer[side]) || (b.which === "inside" && !outer[side]) ||
					(b.which === "insideH" && !outer[side] && (side === "top" || side === "bottom")) || (b.which === "insideV" && !outer[side] && (side === "left" || side === "right")) ||
					(b.which === side && outer[side]);
				if (!on) continue;
				splitBorder(x.el);
				x.el.style.setProperty("border-" + side, val);
				if (outer[side]) for (const nb of nbs(x, side)) { splitBorder(nb); nb.style.setProperty("border-" + OPP[side], val); }
			}
		}
	};
	/** 앱이 보낸 표 스타일 규칙을 칸마다 — tableStyle.ts tblCellStyle 과 같은 차례(칸 → 몸 · 줄무늬 → 첫째 열 → 머리글 · 요약 행) */
	const TBL_MANAGED = ["background", "background-color", "color", "font-weight", "border", "border-top", "border-right", "border-bottom", "border-left"];
	const applyTblRules = (table, rules, opts) => {
		const g = grid(table), rows = g.map.length, o = new Set(opts);
		for (const c of new Set(g.map.flat())) {
			if (!c) continue;
			const at = g.pos.get(c), r2 = at.r + c.rowSpan - 1;
			const head = o.has("hdr") && at.r === 0, total = o.has("tot") && r2 === rows - 1 && !head;
			const st = { ...rules.cell };
			if (!head && !total) {
				const bi = at.r - (o.has("hdr") ? 1 : 0);
				Object.assign(st, o.has("brow") ? (bi % 2 === 0 ? rules.band1 : rules.band2 ?? rules.body) : rules.body);
			}
			if (o.has("fcol") && at.c === 0) Object.assign(st, rules.first);
			if (head) Object.assign(st, rules.header);
			if (total) Object.assign(st, rules.total);
			if (at.r === 0 && rules.edgeTop) st["border-top"] = rules.edgeTop;
			if (r2 === rows - 1 && rules.edgeBottom) st["border-bottom"] = rules.edgeBottom;
			// border 줄임 속성은 네 변으로 풀어 쓴다 (splitBorder 와 같은 까닭) — 변마다 덮는 값(border-top …)이 있으면 그것이 이긴다
			if (st.border) { for (const side of SIDES) st["border-" + side] ??= st.border; delete st.border; }
			for (const k of TBL_MANAGED) c.style.removeProperty(k);
			for (const [k, v] of Object.entries(st)) if (typeof v === "string" && /^[a-z-]+$/.test(k)) c.style.setProperty(k, v);
		}
	};
	/** 셀 분할 — 지금 칸을 R 행 × C 열로. 칸이 그보다 좁으면 격자 행 · 열을 늘리고, 같은 줄을 지나는 다른 칸은 그만큼 넓힌다 (PowerPoint 와 같다) */
	const splitCell = (table, td, R, C) => {
		R = Math.max(1, Math.min(20, R | 0)); C = Math.max(1, Math.min(20, C | 0));
		if (R === 1 && C === 1) return;
		let g = grid(table), at = g.pos.get(td);
		if (td.colSpan < C) {
			const add = C - td.colSpan, edge = at.c + td.colSpan - 1;
			for (const c of new Set(g.map.map((row) => row[edge]))) if (c && c !== td) c.colSpan += add;
			td.colSpan = C;
		}
		g = grid(table); at = g.pos.get(td);
		if (td.rowSpan < R) {
			const add = R - td.rowSpan, edge = at.r + td.rowSpan - 1, rows = [...table.rows];
			for (const c of new Set(g.map[edge])) if (c && c !== td) c.rowSpan += add;
			for (let k = 0; k < add; k++) rows[edge].after(document.createElement("tr"));
			td.rowSpan = R;
		}
		g = grid(table); at = g.pos.get(td);
		const rows = [...table.rows], cs = td.colSpan, rs = td.rowSpan, end = at.c + cs - 1;
		// 넣을 자리 — 칸 덩이 오른쪽에서 시작하는 첫 칸 (바꾸기 전 눈금으로 미리 잰다. 바꾸는 중에는 칸이 비는 자리로 당겨져 잘못 잰다)
		const anchor = Array.from({ length: rs }, (_, k) => [...(rows[at.r + k]?.cells || [])].find((x) => x !== td && g.pos.get(x)?.c > end) || null);
		const cw = Array.from({ length: C }, (_, i) => Math.floor(cs / C) + (i < cs % C ? 1 : 0));
		const rh = Array.from({ length: R }, (_, i) => Math.floor(rs / R) + (i < rs % R ? 1 : 0));
		const blank = () => { const x = td.cloneNode(false); for (const a of ["id", "colspan", "rowspan", "data-deck-sel", "data-deck-tsel"]) x.removeAttribute(a); return x; };
		let r = 0;
		rh.forEach((h, ri) => {
			let last = null;
			cw.forEach((w, ci) => {
				const cell = ri === 0 && ci === 0 ? td : blank();
				cell.colSpan = w; cell.rowSpan = h;
				if (cell !== td) {
					if (last) last.after(cell);
					else if (anchor[r]) anchor[r].before(cell);
					else rows[at.r + r].appendChild(cell);
				}
				last = cell;
			});
			r += h;
		});
	};
	/** 표 디자인 · 레이아웃 명령 하나 */
	const tableSet = (table, td, v) => {
		if (v.select) {
			tscope = v.select === "cell" ? null : { table, kind: v.select };
			if (v.select === "table" && !td) select(table);
			markScope();
			return announce();
		}
		const cells = td ? scopeOf(table, td) : [...new Set(grid(table).map.flat())].filter(Boolean);
		const own = {}, attrs = {};
		if (v.style || v.opts) {
			const opts = v.opts ?? (table.getAttribute("data-tbl-opts") ?? "hdr").split(/\s+/).filter(Boolean);
			const id = v.style?.id ?? table.getAttribute("data-tbl-style");
			const rules = v.style?.rules ?? v.rules;
			if (rules) applyTblRules(table, rules, opts);
			if (id) attrs["data-tbl-style"] = id;
			attrs["data-tbl-opts"] = opts.join(" ");
		}
		if ("shade" in v) for (const c of cells) { c.style.removeProperty("background-color"); if (v.shade) c.style.setProperty("background", v.shade); else c.style.removeProperty("background"); }
		if (v.borders) setBorders(table, cells, v.borders);
		if (v.align) for (const c of cells) { c.style.setProperty("text-align", v.align); for (const b of c.querySelectorAll(":scope > p, :scope > div")) b.style.removeProperty("text-align"); }
		if (v.valign) for (const c of cells) c.style.setProperty("vertical-align", v.valign);
		if (Array.isArray(v.pad)) for (const c of cells) c.style.setProperty("padding", v.pad.map((x) => P(Math.max(0, +x || 0))).join(" "));
		if (v.dir) for (const c of cells) for (const [k, x] of Object.entries(v.dir)) { if (x) c.style.setProperty(k, x); else c.style.removeProperty(k); }
		const trsOf = () => [...new Set(cells.map((c) => c.parentElement))];
		const colsOf = () => { const g = grid(table), s = new Set(); for (const c of cells) { const p = g.pos.get(c); for (let k = 0; k < c.colSpan; k++) s.add(p.c + k); } return [...s]; };
		if (v.rowH > 0) for (const tr of trsOf()) tr.style.height = P(v.rowH);
		if (v.colW > 0) { const W = colWidths(table); for (const k of colsOf()) W[k] = v.colW; setCols(table, W, own); }
		if (v.distRows) { const trs = td ? trsOf() : [...table.rows]; const avg = trs.reduce((s, tr) => s + tr.getBoundingClientRect().height, 0) / trs.length; for (const tr of trs) tr.style.height = P(avg); }
		if (v.distCols) { const W = colWidths(table), ks = td ? colsOf() : W.map((_, i) => i); const avg = ks.reduce((s, k) => s + W[k], 0) / ks.length; for (const k of ks) W[k] = avg; setCols(table, W, own); }
		if (v.split && td) splitCell(table, td, v.split.r, v.split.c);
		tblWrite(table, td, own, attrs);
	};
	/** 고친 표를 되쓴다 — 칸은 innerHTML 째로, 표 자체의 속성 · 서식(own)은 attr · patch 로 함께 (묶음 하나 · 되돌리기 한 칸) */
	const tblWrite = (table, td, own = {}, attrs = {}) => {
		for (const [k, x] of Object.entries(own)) { if (x) table.style.setProperty(k, x); else table.style.removeProperty(k); }
		for (const [k, x] of Object.entries(attrs)) table.setAttribute(k, x);
		select(table);
		if (td?.isConnected) lastCell = td;
		keep(table);
		together(() => {
			post({ t: "edit", path: pathOf(table), html: clean(table).innerHTML });
			if (Object.keys(attrs).length) post({ t: "attr", path: pathOf(table), attrs });
			if (Object.keys(own).length) post({ t: "patch", path: pathOf(table), style: own });
		});
		markScope();
		announce();
	};
	/** 칸 td 를 side 쪽 건너편 칸들과 합친다 — 합친 것이 네모일 때만 (넓이의 합 = 감싼 네모). 왼쪽 위 칸이 남고 글은 읽는 차례로 줄을 바꿔 잇는다 */
	const mergeSide = (table, td, side) => {
		const g = grid(table), at = g.pos.get(td);
		if (!at) return false;
		const r2 = at.r + td.rowSpan - 1, c2 = at.c + td.colSpan - 1, nbs = new Set();
		if (side === "right") for (let k = at.r; k <= r2; k++) nbs.add(g.map[k]?.[c2 + 1]);
		if (side === "left") for (let k = at.r; k <= r2; k++) nbs.add(g.map[k]?.[at.c - 1]);
		if (side === "bottom") for (let k = at.c; k <= c2; k++) nbs.add(g.map[r2 + 1]?.[k]);
		if (side === "top") for (let k = at.c; k <= c2; k++) nbs.add(g.map[at.r - 1]?.[k]);
		const list = [...nbs];
		if (!list.length || list.some((x) => !x || x === td)) return false;
		const box = [td, ...list].map((c) => { const p = g.pos.get(c); return { c, r: p.r, col: p.c, rs: c.rowSpan, cs: c.colSpan }; });
		const R0 = Math.min(...box.map((x) => x.r)), R1 = Math.max(...box.map((x) => x.r + x.rs)), C0 = Math.min(...box.map((x) => x.col)), C1 = Math.max(...box.map((x) => x.col + x.cs));
		if (box.reduce((s, x) => s + x.rs * x.cs, 0) !== (R1 - R0) * (C1 - C0)) return false;
		const keeper = box.find((x) => x.r === R0 && x.col === C0)?.c;
		if (!keeper) return false;
		// 합친 칸의 아래 · 오른쪽 변은 그 가장자리에 있던 칸의 테두리를 물려받는다 — 남는 칸의 옛 안쪽 선이 합친 칸 바깥에 남지 않게
		const edge = { bottom: box.find((x) => x.r + x.rs === R1), right: box.find((x) => x.col + x.cs === C1) };
		for (const [side, x] of Object.entries(edge)) {
			if (!x || x.c === keeper) continue;
			splitBorder(x.c);
			const v = x.c.style.getPropertyValue("border-" + side);
			if (v) { splitBorder(keeper); keeper.style.setProperty("border-" + side, v); }
		}
		// 남는 칸이 왼쪽 위라 읽는 차례의 맨 앞이다 — 나머지 글을 차례로 뒤에 잇는다
		box.sort((a, b) => a.r - b.r || a.col - b.col);
		for (const { c } of box) {
			if (c === keeper) continue;
			if ((c.innerText || "").trim()) { if ((keeper.innerText || "").trim()) keeper.append(document.createElement("br")); keeper.append(...c.childNodes); }
			c.remove();
		}
		keeper.colSpan = C1 - C0;
		keeper.rowSpan = R1 - R0;
		return true;
	};

	// ── 눈금선 보기 ── 레이아웃 › 눈금선 보기 (2026.12.02): 테두리가 없는 칸 경계를 편집 화면에만 점선으로 (#deck-ui · 쪽 · 굽기 · 뽑기에는 없다).
	// 2026.12.02 : 표 그리기 · 지우개(끌어 칸 나누기 · 선 눌러 합치기)를 뺐다. 셀 병합 · 분할 · 테두리 메뉴로 같은 일을 하고, 쓰임에 비해 무겁다
	/** 표 눈금선 — 테두리 없는 칸 경계에 점선. 안쪽 선은 위 · 왼쪽 칸이 아래 · 오른쪽 변으로 한 번만 긋고, 건너편 칸에 테두리가 있으면 그 몫은 건너뛴다 */
	const noLine = (s, side) => { const k = "border" + side[0].toUpperCase() + side.slice(1); return s[k + "Style"] === "none" || s[k + "Style"] === "hidden" || !(parseFloat(s[k + "Width"]) > 0); };
	const drawTblGrid = () => {
		for (const x of ui.querySelectorAll(".tg")) x.remove();
		if (!tblGridOn || mode !== "edit") return;
		const seg = (axis, at, a, b) => {
			if (b - a < 1) return;
			const d = document.createElement("div");
			d.className = "tg " + axis;
			Object.assign(d.style, axis === "h" ? { left: a + "px", top: at + "px", width: b - a + "px" } : { left: at + "px", top: a + "px", height: b - a + "px" });
			ui.appendChild(d);
		};
		for (const table of root.querySelectorAll("table")) {
			if (!visible(table)) continue;
			const g = grid(table);
			for (const c of new Set(g.map.flat())) {
				if (!c) continue;
				const p = g.pos.get(c), r = c.getBoundingClientRect(), s = css(c), r2 = p.r + c.rowSpan, c2 = p.c + c.colSpan;
				for (const side of ["top", "right", "bottom", "left"]) {
					if (!noLine(s, side)) continue;
					const H = side === "top" || side === "bottom", nbs = new Set();
					if (side === "top") for (let k = p.c; k < c2; k++) nbs.add(g.map[p.r - 1]?.[k]);
					if (side === "bottom") for (let k = p.c; k < c2; k++) nbs.add(g.map[r2]?.[k]);
					if (side === "left") for (let k = p.r; k < r2; k++) nbs.add(g.map[k]?.[p.c - 1]);
					if (side === "right") for (let k = p.r; k < r2; k++) nbs.add(g.map[k]?.[c2]);
					const list = [...nbs].filter(Boolean), at = { top: r.top, bottom: r.bottom, left: r.left, right: r.right }[side];
					if (!list.length) { seg(H ? "h" : "v", at, H ? r.left : r.top, H ? r.right : r.bottom); continue; }
					if (side === "top" || side === "left") continue;
					for (const nb of list) {
						if (!noLine(css(nb), side === "bottom" ? "top" : "left")) continue;
						const q = nb.getBoundingClientRect();
						seg(H ? "h" : "v", at, H ? Math.max(r.left, q.left) : Math.max(r.top, q.top), H ? Math.min(r.right, q.right) : Math.min(r.bottom, q.bottom));
					}
				}
			}
		}
	};
	// 칸 글을 고치면 칸 크기가 바뀐다 — 눈금선을 따라 옮긴다
	// 글을 치는 동안 상자가 자라면 손잡이도 따라간다 (고치는 동안 손잡이가 남는다 · placeHandles)
	addEventListener("input", () => { if (edit) placeHandles(); else if (tblGridOn) drawTblGrid(); }, true);
	document.fonts?.ready.then(() => { if (tblGridOn) drawTblGrid(); });
	const tableOp = (how) => {
		const at = edit ? edit.el : sel;
		const td = at?.closest?.("td, th") || (lastCell?.isConnected && at?.contains(lastCell) ? lastCell : null);
		const table = td?.closest("table") || at?.closest?.("table");
		// 표 전체에 하는 것(스타일 · 옵션 · 「표 선택」)은 칸을 몰라도 된다
		const whole = how && typeof how === "object" && (how.style || how.opts || how.select === "table");
		if (!table || !root.contains(table) || (!td && how !== "del" && !whole)) return;
		if (edit) edit.el.blur();
		if (how === "del") { post({ t: "remove", path: pathOf(table) }); table.remove(); return select(null); }
		// 표 디자인 · 레이아웃 탭 (2026.12.01) — { 이름: 값 } 꼴. 칸 서식은 「선택」 범위(셀 · 행 · 열 · 표)의 칸에 입힌다
		if (how && typeof how === "object") return tableSet(table, td, how);
		const tr = td.parentElement, rows = [...table.rows], ri = rows.indexOf(tr), ci = td.cellIndex;
		const blank = (c) => { const x = c.cloneNode(false); x.removeAttribute("data-deck-sel"); x.removeAttribute("colspan"); x.removeAttribute("rowspan"); return x; };
		if (how === "rowAbove" || how === "rowBelow") {
			// 머리 행(th) 위 · 아래에 넣는 행은 몸 행 꼴을 따른다: 머리 행이 둘이 되지 않게
			const model = (how === "rowBelow" && rows[ri + 1]) || (tr.querySelector("th") && rows.find((x) => !x.querySelector("th"))) || tr;
			const nr = model.cloneNode(false);
			for (const c of model.cells) nr.appendChild(blank(c));
			if (how === "rowAbove" && !tr.querySelector("th")) tr.before(nr); else tr.after(nr);
		} else if (how === "colLeft" || how === "colRight") {
			for (const row of rows) {
				const c = row.cells[Math.min(ci, row.cells.length - 1)];
				if (!c) continue;
				if (how === "colLeft") c.before(blank(c)); else c.after(blank(c));
			}
		} else if (how === "rowDel") {
			if (rows.length < 2) { post({ t: "remove", path: pathOf(table) }); table.remove(); return select(null); }
			tr.remove();
		} else if (how === "colDel") {
			if (Math.max(...rows.map((x) => x.cells.length)) < 2) { post({ t: "remove", path: pathOf(table) }); table.remove(); return select(null); }
			for (const row of rows) row.cells[ci]?.remove();
		} else if (how === "mergeRight" || how === "mergeDown") {
			// 오른쪽 · 아래로 붙은 칸들과 합친다 (PowerPoint 「셀 병합」) — mergeSide
			if (!mergeSide(table, td, how === "mergeRight" ? "right" : "bottom")) return;
		} else if (how === "split") {
			// 합친 칸을 다시 나눈다 — 칸마다 빈 칸을 채워 넣는다
			if (td.colSpan < 2 && td.rowSpan < 2) return;
			const g = grid(table), at = g.pos.get(td), cs = td.colSpan, rs = td.rowSpan;
			td.colSpan = 1;
			td.rowSpan = 1;
			for (let k = 1; k < cs; k++) td.after(blank(td));
			for (let r = at.r + 1; r < at.r + rs; r++) {
				const row = rows[r];
				if (!row) continue;
				// 그 행에서 이 칸보다 오른쪽에서 시작하는 첫 칸 앞에 끼운다
				const after = [...row.cells].find((c) => g.pos.get(c)?.c > at.c);
				for (let k = 0; k < cs; k++) { const x = blank(td); if (after) after.before(x); else row.appendChild(x); }
			}
		}
		select(table);
		keep(table);
		post({ t: "edit", path: pathOf(table), html: table.innerHTML });
		announce();
	};

	// ── 고른 글자에만 ── 글꼴 · 크기 · 간격 · 대소문자 · 색 · 강조 색은 글자를 골랐으면 그 글자만 span 으로 감싸 입힌다 (PowerPoint 와 같다).
	// 글 마디 단위로 감싼다: 범위를 통째로 꺼내 감싸면(extractContents) 문단을 넘는 범위에서 문단이 쪼개진다. 글머리 표지는 건너뛴다
	const wrapRange = (host, range, st) => {
		const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT), cut = [];
		for (let n; (n = w.nextNode());) {
			if (!n.nodeValue || !range.intersectsNode(n) || n.parentElement.closest("[data-bu]")) continue;
			const a = n === range.startContainer ? range.startOffset : 0, b = n === range.endContainer ? range.endOffset : n.nodeValue.length;
			if (a < b) cut.push([n, a, b]);
		}
		const spans = [];
		for (let [n, a, b] of cut) {
			if (b < n.nodeValue.length) n.splitText(b);
			if (a > 0) n = n.splitText(a);
			const p = n.parentElement;
			// 이미 그 글만 감싼 span 이면 거기에 더한다: 감싸기를 거듭해도 span 이 겹겹이 쌓이지 않게
			const sp = p !== host && p.tagName === "SPAN" && p.childNodes.length === 1 ? p : document.createElement("span");
			for (const [k, v] of Object.entries(st)) sp.style.setProperty(k, v);
			if (sp !== p) { n.replaceWith(sp); sp.appendChild(n); }
			spans.push(sp);
		}
		return spans;
	};
	/** 요소 전체에 글 · 문단 서식 — 안쪽 문단 · 글 조각에 같은 속성이 박혀 있으면 걷고 요소에 쓴다 (2026.12.02).
	 *  가져온 PPTX 글은 문단(<p>)마다 맞춤 · 줄 간격, 조각(<span>)마다 크기 · 글꼴 · 색이 붙어 있어, 상자에만 쓰면 파일은 바뀌어도 화면은 그대로였다
	 *  (PowerPoint 는 상자를 고르고 크기를 바꾸면 안의 글 전체가 바뀐다 · 서식 지우기 clearFmt 와 같은 까닭).
	 *  안쪽의 따로 놓인 개체(절대 위치)와 위/아래 첨자 조각(vertical-align)은 건드리지 않는다 — 첨자의 작은 글자 · 다른 상자의 서식은 제 것이다 */
	const boxStyle = (el, st, unwrap) => {
		const keys = Object.keys(st);
		const own = (x) => { for (let p = x; p && p !== el; p = p.parentElement) if (movable(p)) return false; return true; };
		const inner = [...el.querySelectorAll("[style]")].filter((x) => !x.hasAttribute("data-bu") && !x.style.verticalAlign && keys.some((k) => x.style.getPropertyValue(k)) && own(x));
		// unwrap — 이 선택자의 태그는 풀어 글만 남긴다 (굵게를 끌 때 <b> · <strong>)
		const tags = unwrap ? [...el.querySelectorAll(unwrap)].filter(own) : [];
		if (!inner.length && !tags.length) return setStyle(el, st);
		together(() => {
			for (const x of tags) x.replaceWith(...x.childNodes);
			for (const x of inner) { for (const k of keys) x.style.removeProperty(k); if (!x.getAttribute("style")) x.removeAttribute("style"); }
			rewrite(el);
			setStyle(el, st);
		});
	};
	/** 글 서식: 고친 중 고른 글자 · 마치기 전에 골라 둔 글자가 있으면 그 글자에만, 없으면 요소 전체에 */
	const textStyle = (el, st) => {
		const live = edit && ranged();
		const r = live ? { host: edit.el, range: getSelection().getRangeAt(0) } : lastRange?.el.isConnected && sel && (sel === lastRange.el || sel.contains(lastRange.el)) ? lastRange : null;
		if (!r) return boxStyle(el, st);
		const spans = wrapRange(r.host ?? r.el, r.range, st);
		if (live) {
			// 고른 자리를 감싼 글자로 다시 잡는다: 이어서 다른 서식을 또 입힐 수 있게
			if (spans.length) { const g = document.createRange(); g.setStartBefore(spans[0]); g.setEndAfter(spans[spans.length - 1]); getSelection().removeAllRanges(); getSelection().addRange(g); }
			return announce();
		}
		lastRange = null;
		rewrite(r.host ?? r.el);
	};
	/** 강조 색: 글자를 골랐으면 그 글자, 아니면 그 글 전체 */
	const highlight = (el, v) => {
		if (edit && ranged()) return exec("hiliteColor", v === "transparent" ? v : rgbOf(v));
		if (lastRange?.el.isConnected) return textStyle(el, { "background-color": v });
		const host = edit ? edit.el : textAt(el, null);
		if (!host) return;
		const all = document.createRange();
		all.selectNodeContents(host);
		wrapRange(host, all, { "background-color": v });
		rewrite(host);
	};
	/** 고치는 중 잘라내기 · 복사: 고른 글자를 앱에 넘긴다(앱이 클립보드에 쓴다). 잘라내기면 그 글자를 지운다 */
	const clipText = (cut) => {
		if (!ranged()) return;
		post({ t: "clip", text: getSelection().toString() });
		if (cut) { editMark(); document.execCommand("delete"); }
		announce();
	};

	// ── 서식 복사 · 지우기 ──
	const PAINT_TEXT = ["font-family", "font-size", "font-weight", "font-style", "text-decoration", "color", "letter-spacing", "text-transform", "line-height"];
	const PAINT_BOX = ["background-color", "border-top", "border-right", "border-bottom", "border-left", "border-radius", "box-shadow", "opacity"];
	const startPaint = (el, lock) => {
		if (painter && !lock) painter = null;
		else {
			const b = shapeOf(el), s = css(el), bs = css(b);
			// 도형(바탕 · 테두리가 있는 것)에서 집었을 때만 상자 서식도 옮긴다: 맨 글에서 집어 도형에 찍으면 도형 바탕이 지워진다
			const shape = !!color(bs.backgroundColor) || ["Top", "Right", "Bottom", "Left"].some((k) => bs["border" + k + "Style"] !== "none" && parseFloat(bs["border" + k + "Width"]) > 0);
			painter = {
				text: Object.fromEntries(PAINT_TEXT.map((k) => [k, s.getPropertyValue(k)])),
				box: shape ? Object.fromEntries(PAINT_BOX.map((k) => [k, bs.getPropertyValue(k)])) : null,
				// 두 번 누르면 계속 찍는다 (PowerPoint 서식 복사 두 번 누르기). Esc · 쪽 바탕 · 붓 단추로 끝낸다
				lock: !!lock,
			};
		}
		document.documentElement.toggleAttribute("data-deck-paint", !!painter);
		announce();
	};
	const paintOn = (t) => {
		const p = painter;
		if (!p.lock) { painter = null; document.documentElement.removeAttribute("data-deck-paint"); }
		const box = boxOf(t) || t, tt = textAt(t, null) || (editable(t) ? t : null);
		together(() => {
			if (tt) setStyle(tt, p.text);
			if (p.box) setStyle(shapeOf(tt || box), p.box);
		});
		select(box);
	};
	const clearFmt = (el) => {
		if (!ranged() && !more.length) revive();
		if (ranged()) return exec("removeFormat");
		// 글 조각(span · b …)에 박힌 서식도 걷는다: 가져온 PPTX 글은 서식이 조각마다 붙어 있다.
		// 조각 되쓰기(edit)와 상자 서식(patch)을 한 번에 보낸다 — 되돌리기 한 걸음 (2026.12.02 · 전에는 두 걸음이었다)
		together(() => {
			const runs = [...el.querySelectorAll("*")].filter((x) => INLINE.has(x.tagName) && !x.hasAttribute("data-bu") && x.getAttribute("style"));
			for (const x of runs) for (const k of PAINT_TEXT) x.style.removeProperty(k);
			if (runs.length) rewrite(el);
			setStyle(el, Object.fromEntries(PAINT_TEXT.filter((k) => k !== "line-height").map((k) => [k, ""])));
		});
	};
	/** 기호 넣기: 고치는 중이면 커서 자리에, 아니면 고른 글 끝에 */
	const putSymbol = (ch) => {
		if (!edit) {
			const tt = sel && textAt(sel, null);
			if (!tt) return;
			startEdit(tt, null, true);
			getSelection().collapseToEnd();
		}
		document.execCommand("insertText", false, ch);
		announce();
	};
	/** 하이퍼링크 — 고친 중 고른 글자 · 골라 둔 글자(lastRange)에, 없으면 그 글 전체에. 빈 주소면 걷는다.
	 *  이미 링크 안이면 그 링크의 주소만 바꾼다 (링크 안에 링크를 넣지 않는다) */
	const putLink = (el, url) => {
		const live = edit && ranged();
		const r = live ? { host: edit.el, range: getSelection().getRangeAt(0) } : lastRange?.el.isConnected ? lastRange : null;
		const host = r ? r.host ?? r.el : edit ? edit.el : textAt(el, null);
		if (!host) return;
		let range = r?.range;
		if (!range) { range = document.createRange(); range.selectNodeContents(host); }
		const near = [...host.querySelectorAll("a[href]")].filter((a) => range.intersectsNode(a));
		if (!url) { for (const a of near) a.replaceWith(...a.childNodes); }
		else {
			const inA = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest?.("a[href]");
			const a0 = inA(range.startContainer);
			if (a0 && a0 === inA(range.endContainer) && host.contains(a0)) a0.setAttribute("href", url);
			else for (const sp of wrapRange(host, range, {})) {
				const old = sp.closest("a[href]");
				if (old && host.contains(old)) { old.setAttribute("href", url); continue; }
				const a = document.createElement("a");
				a.setAttribute("href", url);
				sp.replaceWith(a);
				// 서식 없이 감싼 span 은 걷는다
				if (sp.getAttribute("style")) a.appendChild(sp); else a.append(...sp.childNodes);
			}
		}
		// 아무 서식 없는 빈 span 은 걷는다 (감싸기 · 링크 걷기가 남긴 껍데기)
		for (const s of [...host.querySelectorAll("span")]) if (!s.attributes.length) s.replaceWith(...s.childNodes);
		lastRange = null;
		if (live) return announce();
		rewrite(host);
	};
	const removeSel = () => {
		// 여러 개면 하나씩 지우며 그때그때 길을 잰다 — 묶음은 같은 차례로 원본에 적용된다 (edits.ts batch)
		together(() => { for (const el of picks()) { const x = more.length ? el : shapeOf(el); if (!x.isConnected) continue; post({ t: "remove", path: pathOf(x) }); x.remove(); } });
		select(null);
	};

	// ── 회전 · 대칭 ── 인라인 transform 의 rotate() · scaleX(-1) · scaleY(-1) 만 고친다. 다른 변형(가운데 맞춤 translate 등)은 그대로 둔다.
	// 돌린 요소는 내보낼 때 그림으로 구워진다 (needsDeep) — 모양은 같지만 PowerPoint 에서 글을 고치려면 돌리기를 풀어야 한다
	const TF = /(rotate|scaleX|scaleY)\([^)]*\)\s*/g;
	const tfOf = (el) => {
		const s = el.style?.transform || "";
		const r = /rotate\((-?[\d.]+)deg\)/.exec(s);
		// 인라인 변형이 없으면 스타일시트의 변형(가운데 맞춤 translate 등)을 계산 값으로 이어 받는다 — 안 그러면 돌리는 순간 그 변형이 덮여 상자가 튄다
		const sheet = !s && el.nodeType === 1 ? css(el).transform : "none";
		return { rest: s ? s.replace(TF, "").trim() : sheet !== "none" ? sheet : "", rot: r ? +r[1] : 0, x: /scaleX\(-1\)/.test(s), y: /scaleY\(-1\)/.test(s) };
	};
	const tfText = (p) => [p.rest, p.rot % 360 ? `rotate(${Math.round(p.rot * 10) / 10}deg)` : "", p.x ? "scaleX(-1)" : "", p.y ? "scaleY(-1)" : ""].filter(Boolean).join(" ");
	/** 돌린 각도 0~359 */
	const rotOf = (el) => (el ? ((Math.round(tfOf(el).rot) % 360) + 360) % 360 : 0);
	const flipOf = (el, k) => !!el && tfOf(el)[k];
	/** 쪽 좌표로 잰 돌리기 전 상자 — 돌리기 · 뒤집기는 가운데를 축으로 하므로 가운데는 그대로다. PowerPoint 의 위치 · 크기와 같은 수 */
	const posBox = (el) => {
		const S = root.getBoundingClientRect(), r = el.getBoundingClientRect();
		const w = el.offsetWidth ?? r.width, h = el.offsetHeight ?? r.height;
		return { x: r.left + r.width / 2 - S.left - w / 2, y: r.top + r.height / 2 - S.top - h / 2, w, h };
	};
	const setRot = (el, deg) => { const p = tfOf(el); p.rot = deg; setStyle(el, { transform: tfText(p) }); };
	const setFlip = (el, k) => { const p = tfOf(el); p[k] = !p[k]; setStyle(el, { transform: tfText(p) }); };
	/** 위치 — 쪽 왼쪽 위에서 잰 돌리기 전 상자의 왼쪽 위 (px). 지금 자리와의 차이만큼 left · top 을 민다 */
	const setPos = (el, v) => {
		if (!canMove(el)) return;
		const b = posBox(el), p = posOf(el), st = p.rel ? { position: "relative" } : {};
		if (v.x != null) st.left = P(p.l + v.x - b.x);
		if (v.y != null) st.top = P(p.t + v.y - b.y);
		setStyle(el, st);
	};

	// ── 여러 개 맞춤 · 배분 · 묶기 ──
	/** 고른 것들을 서로에 맞춘다 (PowerPoint 「선택한 개체 맞춤」). 하나뿐이면 쪽에 맞춘다 */
	const alignMany = (how) => {
		const all = picks().filter(canMove);
		if (all.length < 2) return alignTo(how);
		const rs = all.map((x) => x.getBoundingClientRect());
		const L = Math.min(...rs.map((r) => r.left)), T = Math.min(...rs.map((r) => r.top)), R = Math.max(...rs.map((r) => r.right)), B = Math.max(...rs.map((r) => r.bottom));
		together(() => all.forEach((x, i) => {
			const r = rs[i], p = posOf(x);
			const dx = { left: L - r.left, center: (L + R) / 2 - (r.left + r.width / 2), right: R - r.right }[how];
			const dy = { top: T - r.top, middle: (T + B) / 2 - (r.top + r.height / 2), bottom: B - r.bottom }[how];
			setStyle(x, { ...(p.rel ? { position: "relative" } : {}), ...(dx != null ? { left: P(p.l + dx) } : { top: P(p.t + dy) }) });
		}));
	};
	/** 가로 · 세로 간격을 같게 (PowerPoint 「가로 간격을 동일하게」). 셋 이상일 때 양 끝은 그대로 두고 가운데 것들을 민다 */
	const distribute = (axis) => {
		const all = picks().filter(canMove);
		if (all.length < 3) return;
		const h = axis === "h", A = h ? "left" : "top", Z = h ? "width" : "height";
		const items = all.map((x) => ({ x, r: x.getBoundingClientRect() })).sort((a, b) => a.r[A] - b.r[A]);
		const first = items[0].r, last = items[items.length - 1].r;
		const gap = (last[A] + last[Z] - first[A] - items.reduce((s, it) => s + it.r[Z], 0)) / (items.length - 1);
		let at = first[A] + first[Z] + gap;
		together(() => items.slice(1, -1).forEach(({ x, r }) => {
			const p = posOf(x), d = at - r[A];
			setStyle(x, { ...(p.rel ? { position: "relative" } : {}), [h ? "left" : "top"]: P((h ? p.l : p.t) + d) });
			at += r[Z] + gap;
		}));
	};
	/** 글만 든 덩이 — 그림 · 표 · 꾸민 상자 · 절대 위치 상자를 품지 않는다 (문단 여럿인 글상자도 여기 든다) */
	const textish = (el) => !el.matches(NOTEXT) && !el.querySelector(NOTEXT) && unitKids(el).every((c) => !movable(c) && !decorated(c) && textish(c));
	/** 여러 덩이를 품은 상자 — 묶음 · 아이콘과 글이 든 카드 · 카드 여럿을 담은 칸. 그룹처럼 누르면 상자부터 고르고, 두 번 누르면 한 단계 들어간다.
	 *  글만 든 글상자는 여기 들지 않는다 — 누르면 지금처럼 바로 글을 고친다 (2026.12.01 「텍스트 박스 옮기기가 너무 어렵다」) */
	const compound = (el) => !!el && (el.hasAttribute("data-group") || (unitKids(el).length >= 2 && !textish(el)));
	/** 누른 요소 t 에서 고를 덩이. 고른 덩이의 윗 덩이 안이면 그 단계에서, 아니면 상자(절대 위치) · 쪽의 개체 단위로 */
	const unitAt = (t) => {
		if (!t || t === root || !root.contains(t) || t.closest("#" + LAYER)) return null;
		if (sel && sel.isConnected && root.contains(sel)) for (let p = unitUp(outerOf(sel)); p; p = unitUp(p)) if (p === t || p.contains(t)) return kidAt(p, t) || p;
		const b = boxOf(t);
		if (b && !isFrame(b)) return b;
		return topItems().find((u) => u === t || u.contains(t)) || null;
	};
	/** 누른 자리의 가장 안쪽 덩이 — Alt+누르기 (Figma 의 Ctrl+누르기) */
	const deepAt = (t) => {
		let x = t;
		while (x && x !== root && root.contains(x) && !canMove(x)) x = x.parentElement;
		return x && x !== root && root.contains(x) && !isFrame(x) ? outerOf(x) : null;
	};
	/** 묶을 수 있다 — 둘 이상이고 한 부모 아래 있으며, 모두 절대 위치이거나 모두 흐름 배치의 이웃한 덩이다.
	 *  흐름 배치는 감싸는 칸을 그 자리에 끼워 묶는다 (groupFlow). 떨어진 덩이를 감싸면 사이의 것을 건너뛸 수 없어 막는다 (2026.12.02 · #176 · 전에는 절대 위치만) */
	const canGroup = () => {
		const a = picks();
		if (a.length < 2 || !a.every((x) => x.parentElement === a[0].parentElement)) return false;
		if (a.every(movable)) return true;
		if (!a.every((x) => canMove(x) && !movable(x))) return false;
		const kids = [...a[0].parentElement.children], at = a.map((x) => kids.indexOf(x)).sort((x, y) => x - y);
		return at[at.length - 1] - at[0] === at.length - 1;
	};
	// ── 자동 레이아웃 ── 고른 것을 가로 줄 · 세로 줄 · 격자 틀(flex · grid)로 감싼다 (Figma 자동 레이아웃 · 2026.12.03 #186)
	//   그룹은 자리 그대로 묶을 뿐이라 하나를 빼거나 더하면 나머지를 손으로 다시 맞춰야 했다. 틀은 차례 · 간격 · 맞춤을 맡아 나머지가 저절로 자리를 잡고,
	//   Claude 가 짓는 쪽과 같은 짜임이 되어 다시 맡겨도 구조가 이어진다. 간격 · 맞춤은 지금 놓인 모습에서 시작한다.
	//   절대 위치 요소를 묶으면 틀이 그 자리의 절대 위치 상자가 되고 안은 흐름 배치가 된다. 흐름 배치의 이웃한 덩이는 그 자리에 틀을 끼운다.
	//   틀(data-group="frame")은 그룹처럼 눌러 고르고, 두 번 누르면 안으로 들어간다. 풀면(그룹 해제) 안의 것이 보이던 자리 그대로 남는다.
	//   방향 · 간격 · 맞춤 · 열 수는 고른 상자가 flex · grid 면 무엇이든 바꾼다 — Claude 가 지은 틀도 (frameSet)
	/** 묶을 수 있다 — 둘 이상, 한 부모 아래, 모두 절대 위치이거나 모두 흐름 배치의 이웃한 덩이 (canGroup 과 같은 기준) */
	const canFrame = () => canGroup();
	/** 고른 덩이의 틀 값 — flex · grid 상자면 {dir, gap, align, cols}, 아니면 null */
	const layoutOf = (el) => {
		const b = el && root.contains(el) && el !== root ? innerOf(el) : null;
		if (!b || isFrame(b) || !unitKids(el).length) return null;
		const s = css(b);
		if (!/flex|grid/.test(s.display)) return null;
		const dir = s.display.includes("grid") ? "grid" : s.flexDirection.startsWith("column") ? "col" : "row";
		const gap = Math.round(parseFloat(dir === "col" ? s.rowGap : s.columnGap) || 0);
		const ai = s.alignItems, align = /center/.test(ai) ? "center" : /end/.test(ai) ? "end" : /start/.test(ai) ? "start" : "stretch";
		return { dir, gap, align, cols: dir === "grid" ? s.gridTemplateColumns.split(/\s+/).filter(Boolean).length : 0 };
	};
	/** 네모들이 놓인 모습 — 방향(auto 면 넓게 퍼진 쪽) · 그 축의 차례 · 사이 간격 평균 · 맞춤(가장 고르게 맞은 변) · 격자면 열 수 */
	const measureLay = (els, want) => {
		const rs = els.map((x) => x.getBoundingClientRect()), cx = rs.map((r) => r.left + r.width / 2), cy = rs.map((r) => r.top + r.height / 2);
		const spread = (a) => Math.max(...a) - Math.min(...a);
		const dir = want === "row" || want === "col" || want === "grid" ? want : spread(cx) >= spread(cy) ? "row" : "col";
		// 격자는 윗변이 가까운 것끼리 한 줄로 — 줄마다 왼쪽부터
		const idx = els.map((_, i) => i);
		let rows = [];
		if (dir === "grid") {
			for (const i of [...idx].sort((a, b) => rs[a].top - rs[b].top)) { const row = rows.find((g) => Math.abs(rs[g[0]].top - rs[i].top) < rs[g[0]].height / 2); if (row) row.push(i); else rows.push([i]); }
			rows = rows.map((g) => g.sort((a, b) => rs[a].left - rs[b].left));
		} else rows = [[...idx].sort((a, b) => (dir === "row" ? rs[a].left - rs[b].left : rs[a].top - rs[b].top))];
		const order = rows.flat(), gaps = [];
		for (const g of rows) for (let k = 1; k < g.length; k++) { const a = rs[g[k - 1]], b = rs[g[k]]; gaps.push(dir === "col" ? b.top - a.bottom : b.left - a.right); }
		for (let k = 1; k < rows.length; k++) gaps.push(Math.min(...rows[k].map((i) => rs[i].top)) - Math.max(...rows[k - 1].map((i) => rs[i].bottom)));
		const gap = Math.max(0, Math.round(gaps.length ? gaps.reduce((s, v) => s + v, 0) / gaps.length : 0));
		// 맞춤 — 줄(가로)이면 위 · 가운데 · 아래, 세로 쌓기면 왼쪽 · 가운데 · 오른쪽 중 가장 덜 흩어진 것
		const lo = rs.map((r) => (dir === "col" ? r.left : r.top)), hi = rs.map((r) => (dir === "col" ? r.right : r.bottom)), mid = lo.map((v, i) => (v + hi[i]) / 2);
		// 양 끝이 다 맞았으면(같은 높이로 늘어선 카드) 늘이기 — 위로 맞추면 글이 짧은 카드가 줄어든다
		const align = spread(lo) < 1 && spread(hi) < 1 && els.length > 1 ? "stretch" : [["start", spread(lo)], ["center", spread(mid)], ["end", spread(hi)]].sort((a, b) => a[1] - b[1])[0][0];
		return { dir, order: order.map((i) => els[i]), gap, align, cols: dir === "grid" ? Math.max(...rows.map((g) => g.length)) : 0 };
	};
	const ALIGN = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
	/** 틀 style — 방향 · 간격 · 맞춤 · 격자 열 수 */
	const layStyle = (m) => m.dir === "grid"
		? `display:grid;grid-template-columns:repeat(${m.cols},auto);gap:${m.gap}px;align-items:${m.align === "stretch" ? "stretch" : ALIGN[m.align].replace("flex-", "")}`
		: `display:flex;flex-direction:${m.dir === "col" ? "column" : "row"};gap:${m.gap}px;align-items:${ALIGN[m.align]}`;
	/** 틀 안으로 들어갈 자식 — 자리(position · left · top · 오른쪽 · 아래 · 여백)는 틀이 맡으니 걷고, 퍼센트 크기는 지금 크기로 굳힌다 */
	const frameKid = (x, flow) => {
		const c = clean(x), s = css(x);
		for (const k of ["position", "left", "top", "right", "bottom", "margin", "margin-left", "margin-top", "margin-right", "margin-bottom", "inset"]) c.style.removeProperty(k);
		// 흐름 배치의 덩이는 너비를 부모 칸 · 줄이 정했다(격자 1fr · 블록 가득) — 틀 안에서는 글 폭으로 줄어드니 그린 너비로 굳힌다
		const content = s.boxSizing !== "border-box" ? (parseFloat(s.paddingLeft) || 0) + (parseFloat(s.paddingRight) || 0) + (parseFloat(s.borderLeftWidth) || 0) + (parseFloat(s.borderRightWidth) || 0) : 0;
		if (/%/.test(x.style.width) || (flow && !x.style.width)) c.style.width = P(x.offsetWidth - content);
		if (/%/.test(x.style.height)) c.style.height = P(x.offsetHeight);
		c.style.flex = "none";
		if (c.getAttribute("style") === "") c.removeAttribute("style");
		return c;
	};
	/** 고른 것을 틀로 감싼다. dir — row · col · grid · auto(넓게 퍼진 쪽) */
	const frameSel = (dir) => {
		if (edit || !canFrame()) return;
		const all = picks(), par = all[0].parentElement, dom = [...par.children].filter((c) => all.includes(c));
		const m = measureLay(all, dir), abs = all.every(movable);
		const g = document.createElement("div");
		g.setAttribute("data-group", "frame");
		if (abs) {
			const L = Math.min(...all.map((x) => x.offsetLeft)), T = Math.min(...all.map((x) => x.offsetTop));
			g.setAttribute("style", `position:absolute;left:${P(L)};top:${P(T)};` + layStyle(m));
		} else {
			// 흐름 배치 — 부모가 격자면 덮던 칸을 그대로 차지한다 (groupFlow 와 같다)
			const rs = all.map((x) => x.getBoundingClientRect());
			const U = { l: Math.min(...rs.map((r) => r.left)), t: Math.min(...rs.map((r) => r.top)), r: Math.max(...rs.map((r) => r.right)), b: Math.max(...rs.map((r) => r.bottom)) };
			const span = css(par).display.includes("grid") ? gridSpan(par, U) || "" : "";
			g.setAttribute("style", layStyle(m) + ";flex:none" + span);
		}
		g.append(...m.order.map((x) => frameKid(x, !abs)));
		// 원본에 쓰는 차례는 groupSel 과 같다 — 문서에서 마지막 것 뒤에 넣고 고른 것을 지운다. 흐름 배치면 첫 것 자리로 옮긴다
		const last = dom[dom.length - 1], first = dom[0];
		together(() => {
			post({ t: "after", path: pathOf(last), html: g.outerHTML });
			last.after(g);
			if (!abs && first !== last) { const from = pathOf(g); g.remove(); first.before(g); post({ t: "order", path: from, to: kidsOf(par).indexOf(g) }); }
			for (const x of dom) { post({ t: "remove", path: pathOf(x) }); x.remove(); }
		});
		select(g);
		keep(g);
	};
	/** 고른 틀의 방향 · 간격 · 맞춤 · 열 수를 바꾼다 — {dir} · {gap} · {align} · {cols} */
	const frameSet = (v) => {
		const el = !edit && !more.length ? sel : null, now = layoutOf(el);
		if (!now || !v || typeof v !== "object") return;
		const b = innerOf(el), n = unitKids(el).length, st = {};
		// 바꾼 항목의 속성만 쓴다 — 간격만 바꿨는데 Claude 가 지은 격자의 열(repeat(3, 1fr))이나 맞춤까지 덮으면 배치가 달라진다
		if (v.dir && v.dir !== now.dir) {
			if (v.dir === "grid") Object.assign(st, { display: "grid", "grid-template-columns": `repeat(${Math.max(1, Math.min(12, Math.ceil(Math.sqrt(n))))},auto)`, "flex-direction": "", "flex-wrap": "" });
			else Object.assign(st, { display: "flex", "flex-direction": v.dir === "col" ? "column" : "row", "grid-template-columns": "" });
		}
		if (v.cols > 0 && (v.dir || now.dir) === "grid") st["grid-template-columns"] = `repeat(${Math.max(1, Math.min(12, Math.round(v.cols)))},auto)`;
		// gap 묶음 하나로 — row-gap · column-gap 은 gap 의 낱 속성이라 따로 지우면 방금 넣은 간격까지 지워진다
		if (v.gap != null) st.gap = Math.max(0, Math.min(400, Math.round(+v.gap || 0))) + "px";
		if (ALIGN[v.align]) st["align-items"] = (v.dir || now.dir) === "grid" && v.align !== "stretch" ? ALIGN[v.align].replace("flex-", "") : ALIGN[v.align];
		// 이미 그 값인 것 · 없는 것을 지우라는 것은 쓰지 않는다 — 원본 style 이 쓸데없이 길어지지 않게
		for (const k of Object.keys(st)) if (b.style.getPropertyValue(k) === st[k] || (st[k] === "" && !b.style.getPropertyValue(k))) delete st[k];
		if (Object.keys(st).length) setStyle(b, st);
	};
	/** 틀 풀기 — 안의 것을 보이던 자리 그대로 꺼낸다. 절대 위치 틀이면 절대 위치로(그린 크기로 굳힌다), 흐름 배치 틀이면 부모의 흐름 배치로 돌아간다 */
	const unframeKids = (g) => {
		if (!movable(g)) return [...g.children].map((x) => { const c = clean(x); c.style.removeProperty("flex"); if (c.getAttribute("style") === "") c.removeAttribute("style"); return c; });
		const gl = g.offsetLeft + g.clientLeft, gt = g.offsetTop + g.clientTop;
		return [...g.children].map((x) => {
			const c = clean(x), s = css(x);
			c.style.removeProperty("flex");
			c.style.position = "absolute";
			c.style.left = P(gl + x.offsetLeft - (parseFloat(s.marginLeft) || 0));
			c.style.top = P(gt + x.offsetTop - (parseFloat(s.marginTop) || 0));
			// 늘이기(stretch)로 잡혔던 크기도 그대로 남게 그린 크기로
			if (s.boxSizing !== "border-box") c.style.boxSizing = "border-box";
			c.style.width = P(x.offsetWidth);
			c.style.height = P(x.offsetHeight);
			return c;
		});
	};
	/** 묶음 풀기 — 묶음으로 만든 것, 바탕 · 테두리 없이 절대 위치 요소만 둔 상자 (가져온 PPTX 의 그룹), 꾸밈 없는 흐름 배치 칸.
	 *  돌린 묶음은 풀면 자식 자리가 어긋난다. 꾸민 상자는 풀면 바탕 · 테두리가 사라져 막는다. 흐름 칸은 풀어서 자리가 바뀌면 그때 막는다 (ungroupFlow) */
	const canUngroup = (el) => {
		if (!el || !canMove(el) || el.children.length < 1 || rotOf(el) || flipOf(el, "x") || flipOf(el, "y")) return false;
		if (el.getAttribute("data-group") === "flow" || el.getAttribute("data-group") === "frame") return true;
		if (!movable(el)) return !decorated(el) && !isFrame(el) && el.children.length > 1 && [...el.children].every(canMove);
		if (![...el.children].every((c) => movable(c))) return false;
		if (el.hasAttribute("data-group")) return true;
		return el.children.length > 1 && !decorated(el);
	};
	/** 묶기 · 풀기로 자리가 바뀌는지 — 부모의 자식들(과 풀린 자식들)이 그 자리 그대로인가. 화면 1px 안팎은 같다고 본다 */
	const keepsPlace = (els) => {
		const rs = els.map((x) => x.getBoundingClientRect());
		return () => els.every((x, i) => { const r = x.getBoundingClientRect(), b = rs[i]; return Math.abs(r.left - b.left) + Math.abs(r.top - b.top) + Math.abs(r.width - b.width) + Math.abs(r.height - b.height) < 2; });
	};
	/** 격자(grid) 부모 안에서 네모 U 가 덮는 칸 줄 번호 — 「grid-column: a / b; grid-row: c / d」. 칸 경계에 맞지 않으면 null */
	const gridSpan = (par, U) => {
		const s = css(par), R = par.getBoundingClientRect();
		/** 칸마다 [시작, 끝] (화면 좌표). 계산 값은 칸 너비를 px 로 풀어 준다 */
		const cells = (list, gap, at) => list.split(/\s+/).map(parseFloat).map((v) => { const c = [at, at + v]; at += v + gap; return c; });
		const cx = cells(s.gridTemplateColumns, parseFloat(s.columnGap) || 0, R.left + par.clientLeft + (parseFloat(s.paddingLeft) || 0));
		const cy = cells(s.gridTemplateRows, parseFloat(s.rowGap) || 0, R.top + par.clientTop + (parseFloat(s.paddingTop) || 0));
		const at = (cs, k, v) => cs.findIndex((c) => Math.abs(c[k] - v) < 1.5);
		const a = at(cx, 0, U.l), b = at(cx, 1, U.r), c = at(cy, 0, U.t), d = at(cy, 1, U.b);
		return a < 0 || b < a || c < 0 || d < c ? null : `;grid-column:${a + 1} / ${b + 2};grid-row:${c + 1} / ${d + 2}`;
	};
	/** 흐름 배치의 이웃한 덩이들을 자리 그대로 감싼다 — 감싸는 칸을 그 자리에 끼우고, 이웃 · 자기 자리가 바뀌지 않는 꼴을 차례로 해 본다.
	 *    ① 꾸밈 없는 칸 (보통 흐름 · 세로 쌓기)  ② 부모의 flex 줄 · 간격 · 맞춤을 그대로 옮긴 칸  ③ 그린 자리로 굳힌 칸(안은 절대 위치 · 격자면 덮던 칸을 그대로)
	 *  모두 자리가 바뀌면 묶지 않는다. 고른 것을 절대 위치로 굳혀 빼내면 빈자리로 이웃이 밀려들고, 부모째 굳히면 Claude 가 지은 배치가 사라진다 */
	const groupFlow = (order, par) => {
		const kids = [...par.children], same = keepsPlace(kids), ps = css(par);
		const rs = order.map((x) => x.getBoundingClientRect());
		const U = { l: Math.min(...rs.map((r) => r.left)), t: Math.min(...rs.map((r) => r.top)), r: Math.max(...rs.map((r) => r.right)), b: Math.max(...rs.map((r) => r.bottom)) };
		const ways = [];
		if (!/flex|grid/.test(ps.display)) ways.push({ g: "" });
		if (ps.display.includes("flex")) ways.push({ g: `display:flex;flex-direction:${ps.flexDirection};flex-wrap:${ps.flexWrap};align-items:${ps.alignItems};row-gap:${ps.rowGap};column-gap:${ps.columnGap};flex:none` });
		const span = ps.display.includes("grid") ? gridSpan(par, U) : "";
		if (span != null) ways.push({ g: `position:relative;flex:none;box-sizing:border-box;width:${P(U.r - U.l)};height:${P(U.b - U.t)};margin:0${span}`,
			kid: (x, i) => `position:absolute;box-sizing:border-box;margin:0;left:${P(rs[i].left - U.l)};top:${P(rs[i].top - U.t)};width:${P(rs[i].width)};height:${P(rs[i].height)}` });
		const st0 = order.map((x) => x.getAttribute("style"));
		const g = document.createElement("div");
		order[0].before(g);
		g.append(...order);
		let ok = null;
		for (const w of ways) {
			g.setAttribute("style", w.g);
			order.forEach((x, i) => { if (w.kid) x.setAttribute("style", (st0[i] ? st0[i].replace(/;?\s*$/, ";") : "") + w.kid(x, i)); });
			const good = same() && order.every((x, i) => { const r = x.getBoundingClientRect(); return Math.abs(r.left - rs[i].left) + Math.abs(r.top - rs[i].top) < 2; });
			order.forEach((x, i) => { if (st0[i] == null) x.removeAttribute("style"); else x.setAttribute("style", st0[i]); });
			if (good) { ok = w; break; }
		}
		// 해 본 것을 걷는다 — 원본에 쓰는 것은 아래에서 groupSel 과 같은 차례로
		for (const x of order) g.before(x);
		g.remove();
		if (!ok) return null;
		const out = document.createElement("div");
		out.setAttribute("data-group", "flow");
		if (ok.g) out.setAttribute("style", ok.g);
		out.append(...order.map((x, i) => {
			const c = clean(x);
			// 굳힌 칸이면 풀 때 흐름 배치로 돌아가게 원래 style 을 적어 둔다 (ungroupSel)
			if (ok.kid) { c.setAttribute("data-flow-style", st0[i] ?? ""); c.setAttribute("style", (st0[i] ? st0[i].replace(/;?\s*$/, ";") : "") + ok.kid(x, i)); }
			return c;
		}));
		return out;
	};
	/** 자식을 옮겨 심을 때의 style — 퍼센트 크기는 새 부모 기준이 되면 달라지므로 px 로 굳힌다. 오른쪽 · 아래 기준 자리는 걷는다 */
	const replant = (x, left, top) => {
		const c = clean(x), s = css(x);
		c.style.left = P(left - (parseFloat(s.marginLeft) || 0));
		c.style.top = P(top - (parseFloat(s.marginTop) || 0));
		c.style.removeProperty("right");
		c.style.removeProperty("bottom");
		if (/%/.test(x.style.width)) c.style.width = P(x.offsetWidth);
		if (/%/.test(x.style.height)) c.style.height = P(x.offsetHeight);
		return c;
	};
	const groupSel = () => {
		if (edit || !canGroup()) return;
		const all = picks(), par = all[0].parentElement, order = [...par.children].filter((c) => all.includes(c));
		let g;
		if (all.every(movable)) {
			const L = Math.min(...order.map((x) => x.offsetLeft)), T = Math.min(...order.map((x) => x.offsetTop));
			const R = Math.max(...order.map((x) => x.offsetLeft + x.offsetWidth)), B = Math.max(...order.map((x) => x.offsetTop + x.offsetHeight));
			g = document.createElement("div");
			g.setAttribute("data-group", "");
			g.setAttribute("style", `position:absolute;left:${P(L)};top:${P(T)};width:${P(R - L)};height:${P(B - T)}`);
			g.append(...order.map((x) => replant(x, x.offsetLeft - L, x.offsetTop - T)));
		} else if (!(g = groupFlow(order, par))) return post({ t: "notice", key: "groupKeepFail" });
		const last = order[order.length - 1];
		together(() => {
			post({ t: "after", path: pathOf(last), html: g.outerHTML });
			last.after(g);
			for (const x of order) { post({ t: "remove", path: pathOf(x) }); x.remove(); }
		});
		select(g);
		keep(g);
	};
	/** 고른 것을 컴포넌트로 만든다. 여러 개면 먼저 그룹으로 묶고 그 그룹을 원본으로 삼는다 (Figma 「Create component」 · 2026.12.03).
	 *  묶기 편집이 앱에 먼저 가야 앱이 쪽 파일에서 그룹을 찾는다. grouped 이면 앱이 묶기와 만들기를 되돌리기 한 걸음으로 잇는다 (store compMake join) */
	const compSel = () => {
		if (!sel) return;
		if (!more.length) return post({ t: "compGo" });
		if (!canGroup()) return post({ t: "notice", key: "compGroupFail" });
		groupSel();
		// 흐름 배치에서 자리를 지키며 묶지 못하면 groupSel 이 까닭을 알리고 고른 것이 그대로 남는다
		if (!more.length) post({ t: "compGo", grouped: true });
	};
	const ungroupSel = () => {
		const g = sel;
		if (edit || more.length || !canUngroup(g)) return;
		let kids;
		if (g.getAttribute("data-group") === "frame") kids = unframeKids(g);
		else if (g.getAttribute("data-group") === "flow") {
			// 흐름 배치를 감싼 묶음 — 자식을 그 자리에 돌려놓는다. 굳힌 칸이었으면 적어 둔 원래 style 로 (groupFlow)
			kids = [...g.children].map((x) => {
				const c = clean(x);
				if (c.hasAttribute("data-flow-style")) {
					const s = c.getAttribute("data-flow-style");
					if (s) c.setAttribute("style", s); else c.removeAttribute("style");
					c.removeAttribute("data-flow-style");
				}
				return c;
			});
		} else if (!movable(g)) {
			// 꾸밈 없는 흐름 칸 — 풀어서 안의 것 · 이웃 자리가 그대로일 때만 (아니면 Claude 가 지은 배치가 흐트러진다)
			const inner = [...g.children], same = keepsPlace([...g.parentElement.children].filter((x) => x !== g).concat(inner)), at = g.nextSibling, par = g.parentElement;
			g.before(...inner);
			g.remove();
			const ok = same();
			par.insertBefore(g, at);
			g.append(...inner);
			if (!ok) return post({ t: "notice", key: "ungroupKeepFail" });
			kids = inner.map((x) => clean(x));
		} else {
			const gl = g.offsetLeft + g.clientLeft, gt = g.offsetTop + g.clientTop;
			kids = [...g.children].map((x) => replant(x, gl + x.offsetLeft, gt + x.offsetTop));
		}
		together(() => {
			post({ t: "after", path: pathOf(g), html: kids.map((c) => c.outerHTML).join("") });
			g.after(...kids);
			post({ t: "remove", path: pathOf(g) });
			g.remove();
		});
		select(kids[0], kids.slice(1));
		keep(kids[0]);
	};
	/** 서식 창 밀대가 끄는 동안 보내는 명령 (cmd live): 화면만 바꾼다 */
	const LIVE = new Set(["adj", "opacity"]);
	/** 여러 개를 고른 채 한 요소씩 해도 되는 명령 — 서식 · 순서 · 크기 · 돌리기 */
	const EACH = new Set(["toggle", "font", "spacing", "case", "size", "color", "align", "lineHeight", "valign", "fill", "line", "radius", "shadow", "opacity", "clear", "highlight", "dim", "rotate", "rotateTo", "flip", "shapeTo", "arrange", "fx", "qstyle", "tshadow", "tstroke", "tdir", "cols", "inset"]);
	/** 고치기를 마친 뒤에도 고른 글자가 있으면 그 범위로 다시 들어간다.
	 *  우클릭 메뉴는 창 포커스를 걷어 고치기가 끝나므로, 서식 명령 앞에서 고른 글자를 되돌린다 */
	const revive = () => {
		if (edit && ranged()) return true;
		if (edit || more.length) return false;
		const lr = lastRange;
		if (!lr?.el.isConnected) return false;
		let ok = false;
		try { ok = lr.el.contains(lr.range.startContainer); } catch { ok = false; }
		if (!ok) return false;
		if (sel && sel !== lr.el && !sel.contains(lr.el) && !lr.el.contains(sel)) return false;
		const range = lr.range;
		startEdit(lr.el);
		if (!edit) return false;
		const s = getSelection();
		s.removeAllRanges();
		try { s.addRange(range); } catch { return false; }
		return ranged();
	};
	/** 고른 글자 자리에 붙인다. 고른 글자가 없으면 그 글 끝에 */
	const pasteIntoText = (text) => {
		const s = String(text ?? "");
		if (!s) return;
		if (!edit && !revive()) {
			const el = sel && (textAt(sel, null) || (editable(sel) ? sel : null));
			if (!el) return;
			startEdit(el, null, "end");
		}
		if (!edit) return;
		document.execCommand("insertText", false, s);
		announce();
	};
	/** 서식 띠가 보낸 명령 */
	const command = (cmd, v, m) => {
		if (cmd === "sizeStep") return void sizeStep(v > 0 ? 1 : -1);
		if (cmd === "spaceStep") return void spaceStep(v > 0 ? 1 : -1);
		editMark();
		// 값 칸이 잡아 둔 대상 (2026.12.02) — 칸에 치다가 Enter 없이 다른 요소를 누르면, 친 값은 칸을 연 때의 요소에 들어간다 (PowerPoint 와 같다).
		//   전에는 새로 누른 요소에 들어가거나(두 요소의 값이 같을 때) 친 값이 사라졌다. 그 요소가 없어졌으면 버린다
		if (m?.path && (EACH.has(cmd) || cmd === "pos")) {
			const at = atPath(m.path);
			if (!at || at === root) return;
			if (at !== (edit ? edit.el : sel)) return together(() => one(cmd, v, at));
		}
		if (cmd === "cutText" || cmd === "copyText") { if (revive()) clipText(cmd === "cutText"); return; }
		if (cmd === "pasteText") return pasteIntoText(v);
		if (cmd === "place") return setPlace(v ? { kind: v } : null);
		if (cmd === "image") return void putImage(v);
		if (cmd === "icon") return putIcon(v);
		if (cmd === "paste") return paste(v, m.dx || 0);
		if (cmd === "pasteReq") return post({ t: "pasteReq" });
		if (cmd === "table") return putTable(v);
		if (cmd === "eq") return putEq(v);
		if (cmd === "inkImage") return void inkImage();
		if (cmd === "chart") return chartCmd(v);
		if (cmd === "media") return putMedia(v);
		if (cmd === "mediaSet") return mediaSet(v);
		if (cmd === "mediaPlay") return mediaPlay();
		if (cmd === "tbl") return tableOp(v);
		if (cmd === "zoomSet") return zoomSet(v);
		// 순서 · 맞춤 · 복제 · 지우기 · 목록은 고친 글을 먼저 마친다: 고치는 중인 요소의 번호 길이 바뀌면 글이 엉뚱한 요소에 쓰인다
		// 고치는 중 잘라내기 · 복사는 고른 글자의 일이다 (Ctrl+X · Ctrl+C 가 웹뷰에서 한다): 상자째 잘라 내지 않는다
		if ((cmd === "cut" || cmd === "copy") && edit) return clipText(cmd === "cut");
		if (["arrange", "alignTo", "dup", "remove", "list", "indent", "dim", "pos", "rotate", "rotateTo", "flip", "shapeTo", "points", "ptOp", "group", "comp", "ungroup", "distribute", "anim", "fit", "shapeLink", "alt"].includes(cmd) && edit) edit.el.blur();
		if (cmd === "anim") {
			// 트리거를 이름 없는 개체로 — 그 개체에 이름부터 달고 그 이름을 쓴다
			if (v && v.trigger && typeof v.trigger === "object") { const el = atPath(v.trigger.path || []); if (!el || el === root) return; return together(() => animCmd({ ...v, trigger: trigName(el) })); }
			return animCmd(v);
		}
		if (cmd === "animPaint") return startAnimPaint(!!v?.sticky);
		if (cmd === "pane") return paneCmd(v);
		if (cmd === "shapeLink") return shapeLinkCmd(v);
		if (cmd === "alt") return altCmd(v);
		if (cmd === "zoomPut") return zoomPut(v);
		if (cmd === "merge") return mergeReq(v);
		if (cmd === "mergeApply") return mergeApply(v);
		if (cmd === "points") return pointsToggle();
		if (cmd === "ptOp") return ptOp(v);
		if (cmd === "fit") return fitCmd(v);
		// 값 칸이 잡아 둔 대상(m.path)이 있으면 그 도형에. 칸에 치다가 다른 도형을 누르면 친 값은 칸을 연 때의 도형에 들어간다 (EACH 와 같다)
		if (cmd === "adj") return adjCmd(v, m?.path ? atPath(m.path) || root : null);
		if (PIC_CMDS.has(cmd)) {
			// 그림 여럿을 골랐으면 그림마다 같은 서식을 한 걸음으로 — 자르기 · 그림 바꾸기는 하나에만 (2026.12.02 · 전에는 첫째에만 들어갔다)
			const imgs = !edit && more.length && !["crop", "picFile"].includes(cmd) ? picks().map(shapeOf).filter((b) => b?.tagName === "IMG") : [];
			if (imgs.length > 1) return together(() => { for (const b of imgs) picCmd(cmd, v, b); });
			const b = sel && shapeOf(sel);
			return b?.tagName === "IMG" ? picCmd(cmd, v, b) : undefined;
		}
		if (cmd === "selectAll") return selectAll();
		if (cmd === "selectSame") return selectSame();
		if (cmd === "pollHide") return pollHideCmd(!!v);
		// 판이 고른 범위(whole: 이 슬라이드)로 바꾼다 · v 는 {pairs, whole} (2026.12.03 · 전에는 {from, to} 하나)
		if (cmd === "paintSwap") { paintWhole = !!v?.whole; return swapPaint(v?.pairs); }
		if (cmd === "group") return groupSel();
		if (cmd === "comp") return compSel();
		if (cmd === "ungroup") return ungroupSel();
		if (cmd === "frame") return frameSel(v);
		if (cmd === "frameSet") return frameSet(v);
		if (cmd === "distribute") return distribute(v);
		// 여러 개를 골랐다 — 맞춤은 서로에게, 복제 · 복사 · 지우기는 모두를, 서식 · 순서 · 돌리기는 하나씩 같은 값으로. 묶음 하나로 쓴다
		if (!edit && more.length) {
			if (cmd === "alignTo") return alignMany(v);
			// 글머리 · 번호 · 위/아래 첨자 — 굵게처럼 첫째를 기준으로 모두 같은 쪽으로 (켜져 있으면 모두 끄고, 아니면 모두 켠다).
			// 들여쓰기는 하나씩. 2026.12.02 : 전에는 여럿을 골라도 첫째에만 들어갔다
			if (cmd === "list" || cmd === "script") {
				const has = (x) => (cmd === "list" ? listKindOf(x) : scriptAt(textAt(x, null) || x)) === v;
				const on = has(sel);
				return together(() => { for (const x of picks()) if ((textAt(x, null) || editable(x)) && has(x) === on) (cmd === "list" ? setList : setScript)(x, v); });
			}
			if (cmd === "indent") return together(() => { for (const x of picks()) indent(x, v); });
			if (cmd === "dup") return dupMany();
			if (cmd === "copy") return copy();
			if (cmd === "cut") { copy(); return removeSel(); }
			if (cmd === "remove") return removeSel();
			if (cmd === "pos") {
				// 첫째의 자리를 옮긴 만큼 모두 민다 — 서로의 배치는 그대로
				const b0 = posBox(sel), dx = v.x != null ? v.x - b0.x : 0, dy = v.y != null ? v.y - b0.y : 0;
				return together(() => { for (const x of picks()) { const b = posBox(x); setPos(x, { x: b.x + dx, y: b.y + dy }); } });
			}
			if (EACH.has(cmd)) {
				// 굵게 같은 켜고 끄기는 첫째를 기준으로 모두 같은 쪽으로 — 하나씩 뒤집으면 섞인 채로 남는다
				const force = cmd === "toggle" ? !toggled(firstRun(sel) || sel, v) : undefined;
				let all = picks();
				// 맨 앞 · 맨 뒤로 보낼 때 고른 것끼리의 앞뒤는 지킨다
				// 맨 앞 · 뒤로는 문서 차례, 맨 뒤 · 앞으로는 거꾸로 — 붙은 둘을 한 칸 옮길 때 앞의 것이 뒤의 것을 뛰어넘지 않게
				if (cmd === "arrange") all = all.sort((a, c) => (a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1) * (v === "front" || v === "backward" ? 1 : -1));
				return together(() => { for (const x of all) one(cmd, v, x, force); });
			}
		}
		// 표 칸을 끌어 골랐다 — 글자 서식은 칸마다, 채우기는 그 칸들의 음영으로 (cellPick)
		const cells = (RANGE_CMDS.has(cmd) || cmd === "fill") && rangeCells();
		if (cells?.length) {
			if (cmd === "fill") return tableSet(tscope.table, tscope.a, { shade: v === "transparent" ? null : v });
			// 굵게 같은 켜고 끄기는 첫 칸을 기준으로 모두 같은 쪽으로
			const force = cmd === "toggle" ? !toggled(firstRun(cells[0]) || cells[0], v) : undefined;
			return together(() => { for (const c of cells) one(cmd, v, c, force); });
		}
		const el = edit ? edit.el : sel;
		if (el) one(cmd, v, el);
	};
	/** 명령 하나를 요소 하나에 */
	const one = (cmd, v, el, force) => {
		// 글자 서식은 고른 범위가 있으면 그 글자만. 여러 개 고르기는 요소마다 전체를 입힌다
		if (!more.length && ["toggle", "font", "spacing", "case", "size", "color", "highlight", "script", "clear", "tshadow", "tstroke"].includes(cmd)) revive();
		// 고치는 중이면 바꾸기 앞 모습을 찍어 둔다 — 고치는 중 Ctrl+Z 가 이 서식을 되돌린다
		editMark();
		const b = shapeOf(el);
		if (cmd === "toggle") toggle(v, el, force);
		else if (cmd === "pos") setPos(b, v);
		else if (cmd === "link") putLink(el, v);
		else if (cmd === "rotate") { const x = turnOf(el); if (x) setRot(x, rotOf(x) + v); }
		else if (cmd === "rotateTo") { const x = turnOf(el); if (x) setRot(x, v); }
		else if (cmd === "flip") { const x = turnOf(el); if (x) setFlip(x, v); }
		else if (cmd === "shapeTo") shapeTo(b, v);
		else if (cmd === "painter") startPaint(el, v === "lock");
		else if (cmd === "clear") clearFmt(el);
		else if (cmd === "symbol") putSymbol(v);
		else if (cmd === "font") textStyle(el, { "font-family": v || "" });
		// 글자 간격은 pt 로 받는다 (PowerPoint 「문자 간격」과 같은 수)
		else if (cmd === "spacing") textStyle(el, { "letter-spacing": v ? Math.round((v / 0.75) * 100) / 100 + "px" : "" });
		else if (cmd === "case") textStyle(el, { "text-transform": v === "none" ? "" : v });
		else if (cmd === "highlight") highlight(el, v);
		else if (cmd === "list") setList(el, v);
		else if (cmd === "indent") indent(el, v);
		else if (cmd === "radius") setStyle(b, { "border-radius": v });
		// 그림자는 바깥 그림자 하나: 내보낼 때 PowerPoint 도형 그림자로 그대로 간다 (simpleShadow)
		else if (cmd === "shadow") setFx(b, { shadow: v ? "0 4px 14px rgba(0,0,0,0.22)" : null });
		// 도형 효과 · 빠른 스타일 · 글자 효과 (2026.12.01)
		else if (cmd === "fx") setFx(b, v || {});
		else if (cmd === "qstyle") setStyle(b, { background: v.fill, border: v.line ? `${v.line.w}px solid ${v.line.color}` : "none", color: v.text, "box-shadow": v.shadow ? "0 4px 14px rgba(0,0,0,0.22)" : "none", "--fx-glow": "", "--fx-bevel": "", "--fx-soft": "", "--fx-reflect": "", "mask-image": "", "-webkit-mask-image": "", "-webkit-box-reflect": "" });
		else if (cmd === "tshadow") textStyle(el, { "text-shadow": v ? "1.5px 1.5px 2px rgba(0,0,0,0.4)" : "none" });
		else if (cmd === "tstroke") textStyle(el, { "-webkit-text-stroke": v ? `${v.w}px ${v.color}` : "" });
		else if (cmd === "script") setScript(el, v);
		else if (cmd === "opacity") setStyle(b, { opacity: v >= 100 ? "" : String(v / 100) });
		else if (cmd === "dim") {
			if (!canMove(b)) return;
			// 칸의 값은 그린 크기(테두리 · 안쪽 여백 포함)다. 안쪽 여백이 있는 상자에 그대로 쓰면 여백만큼 커진다 — 지금 그린 크기와의 차이만큼 고친다
			for (const [k, x] of Object.entries(v)) { const cur = k === "width" ? b.offsetWidth : b.offsetHeight; b.style.setProperty(k, P((parseFloat(css(b)[k]) || 0) + x - cur)); }
			setStyle(b, { ...Object.fromEntries(Object.keys(v).map((k) => [k, b.style.getPropertyValue(k)])), ...reshape(b) });
		}
		else if (cmd === "cut") { if (sel) { copy(); removeSel(); } }
		else if (cmd === "color") { if (ranged()) exec("foreColor", rgbOf(v)); else textStyle(el, { color: v }); }
		// 글자 크기는 pt 로 받는다 (PowerPoint 와 같은 수). 쪽 1px = 0.75pt
		else if (cmd === "size") textStyle(el, { "font-size": Math.round((v / 0.75) * 100) / 100 + "px" });
		else if (cmd === "align") boxStyle(el, { "text-align": v });
		// 줄 간격 — 글자 크기의 배수로 쓴다 (단위 없는 line-height). 내보낼 때는 그린 줄 높이(px)를 잰다
		else if (cmd === "lineHeight") boxStyle(el, { "line-height": String(v) });
		else if (cmd === "valign") setStyle(b, { "align-items": v });
		// 텍스트 방향 · 단 · 여백 (2026.12.02)
		else if (cmd === "tdir") setDir(b, v);
		else if (cmd === "cols") setTextCols(el, v);
		else if (cmd === "inset") setInset(b, v);
		// 아이콘은 선 그림이라 채우기 색이 곧 아이콘 색이다 (currentColor)
		else if (cmd === "fill") setStyle(b, b.matches?.("svg[data-icon]") ? { color: v === "transparent" ? "" : v } : { background: v });
		else if (cmd === "line") setLine(b, v);
		else if (cmd === "arrange") arrange(v, el);
		else if (cmd === "alignTo") alignTo(v);
		else if (cmd === "dup") dup();
		else if (cmd === "copy") { if (sel) copy(); }
		else if (cmd === "remove") removeSel();
	};

	// ── 붙기 ── 끌어 옮길 때 쪽 가장자리 · 가운데, 이웃 요소의 가장자리 · 가운데에 붙는다. Alt 를 누르고 끌면 붙지 않는다 (PowerPoint 와 같다)
	// 2026.12.01 : 안내선(보일 때)과 눈금(「개체를 눈금에 맞춤」)에도 붙는다 — 앱이 snap 으로 알려 준다. 눈금은 쪽 가운데가 0 이다 (grid.ts snapAxis)
	// 2026.12.02 : 붙는 거리를 화면 픽셀로 (요소 · 안내선 5px — 붙으면 안내선이 그어져 왜 멈췄는지 보인다).
	//   눈금은 보이지 않을 때가 많아 훨씬 약하게 — 화면 2px 와 눈금 간격의 1/8 중 작은 것. 눈금 사이에서는 손을 그대로 따라간다.
	//   전에는 둘 다 쪽 8px 였다. 기본 간격(0.5cm ≈ 19px)이면 거의 늘 눈금에 붙어 있다가 다음 눈금으로 뛰어, 크기를 바꾸면 뚝뚝 끊겼다
	const snapTol = () => scr(5);
	const gridTol = () => Math.min(scr(2), snapCfg.grid / 8);
	let snapCfg = { grid: 0, guides: { x: [], y: [] } };
	/** v 의 가장 가까운 눈금 — 눈금에 맞춤이 꺼졌으면 null */
	const gridAt = (v, len) => (snapCfg.grid > 0 ? len / 2 + Math.round((v - len / 2) / snapCfg.grid) * snapCfg.grid : null);
	/** 끌기 시작 때 붙을 자리를 모은다 — 쪽, 쪽의 자식들, 끄는 요소의 형제들 (끄는 요소 · 그 조상 · 자손은 빼고) */
	const snapTargets = (el, group = [el]) => {
		const S = root.getBoundingClientRect(), xs = [0, S.width / 2, S.width, ...snapCfg.guides.x], ys = [0, S.height / 2, S.height, ...snapCfg.guides.y], rects = [];
		const near = new Set([...kidsOf(root), ...group.flatMap((g) => (g.parentElement ? [...g.parentElement.children] : []))]);
		for (const o of near) {
			if (group.some((g) => o === g || o.contains(g) || g.contains(o)) || o.id === "deck-ui" || !visible(o)) continue;
			const r = o.getBoundingClientRect();
			if (r.width < 4 && r.height < 4) continue;
			xs.push(r.left - S.left, r.left - S.left + r.width / 2, r.right - S.left);
			ys.push(r.top - S.top, r.top - S.top + r.height / 2, r.bottom - S.top);
			rects.push({ x: [r.left - S.left, r.right - S.left], y: [r.top - S.top, r.bottom - S.top] });
		}
		// 여러 개를 함께 끌면 모두를 감싼 네모로 붙는다
		const rs = group.map((g) => g.getBoundingClientRect());
		const L = Math.min(...rs.map((r) => r.left)), T = Math.min(...rs.map((r) => r.top)), R = Math.max(...rs.map((r) => r.right)), B = Math.max(...rs.map((r) => r.bottom));
		return { xs, ys, rects, x0: L - S.left, y0: T - S.top, w: R - L, h: B - T, S };
	};
	/** 같은 간격 자리 (PowerPoint 의 간격 맞춤) — 한 축(a: "x" · "y")에서 끄는 상자의 시작 자리 p 가까이에
	 *  ① 같은 줄 이웃 둘 사이 간격만큼 그 바깥에 붙는 자리, ② 두 이웃 사이 한가운데(양쪽 간격이 같은 자리)를 찾는다.
	 *  같은 줄 = 다른 축(c)에서 끄는 상자 [q, q+n] 와 겹치는 요소들. 고친 어긋남 d 와 그릴 간격 선들(segs: [시작, 끝, 다른 축 자리])을 낸다 */
	const snapGap = (z, a, p, q) => {
		const c = a === "x" ? "y" : "x", len = a === "x" ? z.w : z.h, n = a === "x" ? z.h : z.w;
		const row = z.rects.filter((r) => r[c][0] < q + n && r[c][1] > q).sort((u, v) => u[a][0] - v[a][0]);
		let b = null;
		const tol = snapTol(), take = (at, segs) => { const d = at - p; if (Math.abs(d) <= tol && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, segs }; };
		const mid = (u, v) => (Math.max(u[c][0], v[c][0], q) + Math.min(u[c][1], v[c][1], q + n)) / 2;
		for (let i = 0; i + 1 < row.length; i++) {
			const u = row[i], v = row[i + 1], g = v[a][0] - u[a][1];
			if (g <= 0) continue;
			const m = mid(u, v);
			take(v[a][1] + g, [[u[a][1], v[a][0], m], [v[a][1], v[a][1] + g, m]]);
			take(u[a][0] - g - len, [[u[a][0] - g, u[a][0], m], [u[a][1], v[a][0], m]]);
			if (g > len) { const s = (u[a][1] + v[a][0] - len) / 2; take(s, [[u[a][1], s, m], [s + len, v[a][0], m]]); }
		}
		return b;
	};
	/** 옮긴 만큼(dx, dy)에서 가장 가까운 붙을 자리로 고친 어긋남과 안내선 */
	const snapMove = (z, dx, dy) => {
		const tol = snapTol(), gt = gridTol();
		const best = (own, cands) => {
			let b = null;
			for (const o of own) for (const c of cands) { const d = c - o; if (Math.abs(d) <= tol && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, at: c }; }
			return b;
		};
		const x = z.x0 + dx, y = z.y0 + dy;
		let bx = best([x, x + z.w / 2, x + z.w], z.xs), by = best([y, y + z.h / 2, y + z.h], z.ys);
		// 가장자리 · 가운데 붙기보다 같은 간격 자리가 더 가까우면 그쪽에 붙는다
		const ex = snapGap(z, "x", x, y), ey = snapGap(z, "y", y, x);
		const segs = [];
		if (ex && (!bx || Math.abs(ex.d) < Math.abs(bx.d))) { bx = { d: ex.d }; segs.push(...ex.segs.map((s) => ["h", ...s])); }
		if (ey && (!by || Math.abs(ey.d) < Math.abs(by.d))) { by = { d: ey.d }; segs.push(...ey.segs.map((s) => ["v", ...s])); }
		// 눈금 — 왼쪽 위 모서리를 눈금에 (PowerPoint 와 같다). 요소 · 안내선에 더 가까이 붙었으면 그쪽이 이긴다. 눈금에는 안내선을 긋지 않는다
		const qx = gridAt(x, z.S.width), qy = gridAt(y, z.S.height);
		if (qx != null && Math.abs(qx - x) <= gt && (!bx || Math.abs(qx - x) < Math.abs(bx.d))) bx = { d: qx - x };
		if (qy != null && Math.abs(qy - y) <= gt && (!by || Math.abs(qy - y) < Math.abs(by.d))) by = { d: qy - y };
		return { dx: dx + (bx ? bx.d : 0), dy: dy + (by ? by.d : 0), gx: bx?.at, gy: by?.at, segs };
	};
	/** 크기를 끄는 중 움직이는 변이 붙을 자리 — 붙으면 그때의 너비 · 높이(w · h)와 안내선 자리. k2 는 Ctrl(가운데 기준)이면 2: 한 변이 d 움직이면 크기는 2d 바뀐다 */
	const snapSize = (s, d, w, h, k2, ratio) => {
		const z = s.z, out = {};
		// 크기 끌기도 눈금에 — 움직이는 변이 가장 가까운 눈금에 붙는다 (안내선은 그리지 않는다)
		const tol = snapTol(), gt = gridTol();
		const near = (v, cands, len) => {
			let b = null;
			for (const c of cands) { const dd = c - v; if (Math.abs(dd) <= tol && (!b || Math.abs(dd) < Math.abs(b.d))) b = { d: dd, at: c }; }
			const q = gridAt(v, len);
			if (q != null && Math.abs(q - v) <= gt && (!b || Math.abs(q - v) < Math.abs(b.d))) b = { d: q - v };
			return b;
		};
		// 끌기 전 상자(z.x0 · z.y0 · s.w · s.h)에서 움직이는 변의 지금 자리
		const cx = z.x0 + s.w / 2, cy = z.y0 + s.h / 2;
		let bx = null, by = null;
		if (d.includes("e")) { const b = near(k2 === 2 ? cx + w / 2 : z.x0 + w, z.xs, z.S.width); if (b) bx = { ...b, w: w + k2 * b.d }; }
		else if (d.includes("w")) { const b = near(k2 === 2 ? cx - w / 2 : z.x0 + s.w - w, z.xs, z.S.width); if (b) bx = { ...b, w: w - k2 * b.d }; }
		if (d.includes("s")) { const b = near(k2 === 2 ? cy + h / 2 : z.y0 + h, z.ys, z.S.height); if (b) by = { ...b, h: h + k2 * b.d }; }
		else if (d.includes("n")) { const b = near(k2 === 2 ? cy - h / 2 : z.y0 + s.h - h, z.ys, z.S.height); if (b) by = { ...b, h: h - k2 * b.d }; }
		// 비율을 지키면 가까운 쪽 하나만
		if (bx && by && ratio) { if (Math.abs(bx.d) <= Math.abs(by.d)) by = null; else bx = null; }
		if (bx) { out.w = bx.w; out.gx = bx.at; }
		if (by) { out.h = by.h; out.gy = by.at; }
		return out;
	};
	// 상자 가장자리 띠 — 이 안을 누르면 글이 아니라 상자를 잡는다 (PowerPoint 의 테두리 잡기).
	// 화면 5px — 작은 상자는 글 자리가 남게 짧은 변의 1/4 까지만 (2026.12.02 : 전에는 쪽 6px 라 줄여 보면 2~3px 이었다)
	const rimOf = (b) => Math.min(scr(5), Math.min(b.width, b.height) / 4);
	/** 글을 고치는 중 (x, y) 가 그 상자의 테두리 띠인가 — 테두리 안쪽 rimOf 부터 바깥 화면 5px 까지. 눌러 끌면 상자를 옮긴다.
	 *  고치는 글이 상자를 가득 채우면 상자 안 띠가 화면 1~2px 라 바깥으로도 넓힌다. 돌린 상자는 감싼 네모와 테두리가 달라 보지 않는다 */
	const onRim = (el, x, y) => {
		if (!el?.isConnected || rotOf(el) % 360) return false;
		const r = el.getBoundingClientRect(), o = scr(5), i = rimOf(r);
		return x >= r.left - o && x <= r.right + o && y >= r.top - o && y <= r.bottom + o && !(x > r.left + i && x < r.right - i && y > r.top + i && y < r.bottom - i);
	};
	/** 글 고치기를 마치고 고치던 상자를 고른다 — 손잡이 · 테두리를 잡아 크기를 바꾸거나 옮기기 직전에. 마친 글은 원본에 쓴다 (finishEdit) */
	const leaveEdit = () => {
		const b = edit?.box;
		if (!edit) return null;
		edit.el.blur();
		if (edit) finishEdit();
		if (b?.isConnected && sel !== b) select(b);
		return b?.isConnected ? b : null;
	};
	/** (x, y) 에서 누르면 고칠 글 요소 — 글 요소의 네모 안이고 상자 가장자리 띠 밖일 때만. 아직 고르지 않은 그룹 · 표는 빼고 지금처럼 고르기부터 한다 */
	const textHit = (t, m, x, y) => {
		// 그룹은 PowerPoint 처럼 그룹 → 안의 도형 → 글 차례로 들어간다: 그룹 안 도형을 이미 골라 둔 때만 글을 바로 고친다
		// 2026.12.02 : 아이콘 · 제목 · 설명이 든 카드처럼 여러 덩이를 품은 상자도 그렇다 — 카드 안 글을 누르면 곧장 고치기로 가 안쪽 요소를 고를 길이 없었다 (#175)
		if (!t || t === root || (m && compound(m))) return null;
		const tt = textAt(t, null);
		if (!tt || !root.contains(tt) || tt.closest("table") || !(tt.innerText || "").trim()) return null;
		const r = tt.getBoundingClientRect();
		if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
		const b = (m && m.contains(tt) ? m : tt).getBoundingClientRect(), rim = rimOf(b);
		if (x - b.left < rim || b.right - x < rim || y - b.top < rim || b.bottom - y < rim) return null;
		return tt;
	};
	/** 누른 자리 둘레(화면 6px)에서 가장 가까운 글 요소 — 글 없는 도형 t 를 눌렀을 때 바로 곁의 글을 대신 잡으려고. 고른 것 표시(#deck-ui)와 t 안의 것은 뺀다 */
	const textNear = (t, x, y) => {
		const R = scr(6);
		let best = null, bd = Infinity;
		for (const [kx, ky] of [[0, -0.5], [0, 0.5], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
			const el = document.elementFromPoint(x + kx * R, y + ky * R);
			if (!el || el === t || el === root || !root.contains(el) || el.closest("#deck-ui") || t.contains(el)) continue;
			const tt = textAt(el, null);
			if (!tt || !(tt.innerText || "").trim()) continue;
			const d = Math.hypot(kx, ky);
			if (d < bd) { bd = d; best = el; }
		}
		return best;
	};
	const showGuides = (z, g) => {
		Object.assign(gx.style, g?.gx != null ? { display: "block", left: z.S.left + g.gx - 0.5 + "px", top: z.S.top + "px", width: "1px", height: z.S.height + "px" } : { display: "none" });
		Object.assign(gy.style, g?.gy != null ? { display: "block", top: z.S.top + g.gy - 0.5 + "px", left: z.S.left + "px", height: "1px", width: z.S.width + "px" } : { display: "none" });
		gaps.forEach((el, i) => {
			const s = g?.segs?.[i];
			el.className = "gap" + (s ? " g" + s[0] : "");
			Object.assign(el.style, !s ? { display: "none" } : s[0] === "h"
				? { display: "block", left: z.S.left + s[1] + "px", top: z.S.top + s[3] + "px", width: s[2] - s[1] + "px", height: "" }
				: { display: "block", top: z.S.top + s[1] + "px", left: z.S.left + s[3] + "px", height: s[2] - s[1] + "px", width: "" });
		});
	};

	// ── 잉크 ── 리본 「그리기」의 펜 · 형광펜 · 지우개 · 올가미 (앱 ink.ts). 「Claude 의견 표시」(쪽 위에 겹친 표시)와 달리 쪽에 남는다
	//   펜 · 연필 · 형광펜   그은 점들을 앱에 넘긴다(inkStroke). 앱이 다듬거나 도형으로 알아본 것을 돌려주면(inkPut) 쪽에 넣는다
	//   지우개       누르고 지나간 잉크 획을 통째로 지운다 (PowerPoint 획 지우개). 놓을 때 한 번에 쓴다
	//   점 지우개    지나간 몫만 지운다 — 긋는 동안은 가림(mask)으로 지운 듯 보이고, 놓으면 획을 점으로 펴서 앱이 남은 토막으로 나눈다(inkErase → inkSplit)
	//   올가미       그은 고리 안에 가운데가 든 개체를 고른다. 고른 것을 누르면 보통처럼 끌어 옮긴다
	//   잉크를 수식으로  고른 잉크를 흰 바탕 그림으로 앱에 넘긴다(inkImage). 앱이 Claude 로 읽어 고친 식을 보내면(eq · ink) 잉크 자리에 수식을 넣고 잉크를 지운다
	// 2026.12.01 : 획마다 원본에 쓰면 쪽이 다시 읽혀(핫 리로드) 다음 획을 긋는 도중 창이 바뀐다 — 쉬는 틈(1.2초)에 모아서 쓴다
	const SVGNS = "http://www.w3.org/2000/svg";
	let ink = { tool: null, pen: null, hl: false, kind: "pen" }, stroke = null, inkSeq = 0, inkPending = [], inkTimer = 0;
	const inkWait = new Map(), eraseWait = new Map();
	/** 점 지우개의 반지름 (쪽 px) — 앱은 여기에 획 두께 반을 더해 지운다 */
	const ERASE_R = 8;
	/** 잉크를 수식으로 바꿀 때 고른 잉크 — 수식이 들어오면 지운다 */
	let inkMath = null;
	const inkLayer = document.createElementNS(SVGNS, "svg");
	inkLayer.setAttribute("style", "position:fixed;left:0;top:0;width:100vw;height:100vh;overflow:visible;pointer-events:none");
	ui.appendChild(inkLayer);
	const setInk = (v) => {
		ink = { tool: v?.tool || null, pen: v?.pen || null, hl: !!v?.hl, kind: v?.kind || (v?.hl ? "highlighter" : "pen") };
		document.documentElement.setAttribute("data-deck-ink", ink.tool || "");
		if (!ink.tool) { document.documentElement.removeAttribute("data-deck-ink"); flushInk(true); return; }
		if (edit) edit.el.blur();
		if (place) setPlace(null);
		if (ink.tool !== "lasso") select(null);
	};
	const livePath = (pen, hl, dash) => {
		const p = document.createElementNS(SVGNS, "path");
		p.setAttribute("fill", "none");
		p.setAttribute("stroke", pen?.color || "#000");
		p.setAttribute("stroke-width", String(pen?.width || 2));
		p.setAttribute("stroke-linecap", "round");
		p.setAttribute("stroke-linejoin", "round");
		if (hl) p.setAttribute("stroke-opacity", "0.5");
		// 연필은 긋는 동안 결 없이 조금 옅게 — 결 필터는 다 그은 뒤(inkEl) 단다
		else if (pen && ink.kind === "pencil") p.setAttribute("stroke-opacity", "0.75");
		if (dash) { p.setAttribute("stroke", "#e5482d"); p.setAttribute("stroke-width", "1.5"); p.setAttribute("stroke-dasharray", "5 4"); }
		inkLayer.appendChild(p);
		return p;
	};
	/** 쪽 좌표 점들 → 화면(창) 좌표 꺾은선 — 긋는 동안 보이는 것. box 를 넘기면 획마다 쪽 네모를 다시 재지 않는다 */
	const liveD = (pts, S = root.getBoundingClientRect()) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x + S.left} ${y + S.top}`).join(" ");
	/** 잉크 요소 — 쪽에 그대로 남는 svg. 크기를 바꾸면 경로가 늘고 줄며 선 두께는 그대로다 (non-scaling-stroke).
	 *  2026.12.02 : 연필은 결(feTurbulence 잡음으로 획을 군데군데 비운다)을 svg 안 필터로 그린다. 필터 자리는 쪽 좌표로 넉넉히 —
	 *  기본(도형 상자 기준)이면 곧은 가로선처럼 높이가 0 인 획은 필터 자리도 0 이라 사라진다 */
	const inkEl = (v) => {
		const t = document.createElement("template");
		const p = v.pen || {}, kind = v.kind === "pencil" || v.kind === "highlighter" ? v.kind : v.hl ? "highlighter" : "pen";
		const fid = kind === "pencil" ? `pencil${Date.now().toString(36)}${++inkSeq}` : "";
		const defs = fid ? `<defs><filter id="${fid}" filterUnits="userSpaceOnUse" x="-40" y="-40" width="${v.w + 80}" height="${v.h + 80}"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.2 0 0 0 -0.5" result="g"/><feComposite in="SourceGraphic" in2="g" operator="in"/></filter></defs>` : "";
		t.innerHTML = `<svg data-ink="${kind}" xmlns="${SVGNS}" viewBox="0 0 ${v.w} ${v.h}" preserveAspectRatio="none" fill="none" style="position:absolute;left:${P(v.x)};top:${P(v.y)};width:${P(v.w)};height:${P(v.h)};overflow:visible">${defs}<path d="${v.d}" stroke="${p.color || "#000"}" stroke-width="${p.width || 2}"${kind === "highlighter" ? ' stroke-opacity="0.5"' : ""}${fid ? ` filter="url(#${fid})"` : ""} stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
		return t.content.firstElementChild;
	};
	/** 잉크 svg 의 획 — 맨 위 path 하나 (defs · 가림 안의 path 는 아니다) */
	const inkPath = (svg) => svg.querySelector(":scope > path");
	/** 알아본 도형 — 쪽의 보통 도형으로. 펜 색 · 두께를 윤곽선으로 두고 채우기는 비운다 (PowerPoint 「잉크를 도형으로」와 같다) */
	const inkShape = (s, pen) => {
		const c = pen?.color || "#000", w = Math.max(1, pen?.width || 2);
		const el = makeEl(s.kind === "rect" ? "rect" : s.kind, s.r);
		if (el.hasAttribute("data-arrow")) {
			el.style.color = c;
			el.style.borderTopWidth = P(w);
			const head = el.querySelector(":scope > i");
			if (head) head.setAttribute("style", arrowHead(w));
		} else if (s.kind === "line") {
			el.style.borderTopColor = el.style.borderLeftColor = c;
			if (el.style.borderTopWidth) el.style.borderTopWidth = P(w); else el.style.borderLeftWidth = P(w);
		} else {
			el.style.background = "transparent";
			el.style.border = `${P(w)} solid ${c}`;
			el.style.color = c;
		}
		return el;
	};
	/** 모아 둔 획을 원본에 쓴다 — 긋는 중이면 다음 쉬는 틈으로 미룬다 (now 면 바로) */
	const flushInk = (now) => {
		clearTimeout(inkTimer);
		if (!inkPending.length) return;
		if (stroke && !now) { inkTimer = setTimeout(flushInk, 1200); return; }
		const list = inkPending.filter((el) => el.isConnected);
		inkPending = [];
		if (list.length) together(() => { for (const el of list) post({ t: "append", html: clean(el).outerHTML }); });
	};
	const inkLater = () => { clearTimeout(inkTimer); inkTimer = setTimeout(flushInk, 1200); };
	/** 앱이 다듬은 획 · 알아본 도형을 넣는다 */
	const inkPut = (m) => {
		const live = inkWait.get(m.id);
		inkWait.delete(m.id);
		live?.remove();
		const el = m.shape ? inkShape(m.shape, m.pen) : m.ink ? inkEl({ ...m.ink, pen: m.pen, hl: m.hl, kind: m.kind }) : null;
		if (!el) return;
		root.appendChild(el);
		inkPending.push(el);
		inkLater();
	};
	/** 지우개 — 누른 자리를 지나는 잉크 획. 획 두께가 얇아도 잡히게 6px 넓혀 잰다. all 이면 맨 위 하나가 아니라 겹친 획 모두 (점 지우개 · 엇갈린 획을 함께 지운다) */
	const inkAt = (x, y, all) => {
		const hits = [];
		for (const svg of [...root.querySelectorAll("svg[data-ink]")].reverse()) {
			if (svg.style.display === "none") continue;
			const path = inkPath(svg), ctm = path?.getScreenCTM();
			if (!ctm) continue;
			const pt = new DOMPoint(x, y).matrixTransform(ctm.inverse());
			const w0 = path.getAttribute("stroke-width");
			path.setAttribute("stroke-width", String((parseFloat(w0) || 2) + 12));
			path.removeAttribute("vector-effect");
			const hit = path.isPointInStroke(pt);
			path.setAttribute("stroke-width", w0);
			path.setAttribute("vector-effect", "non-scaling-stroke");
			if (hit && !all) return svg;
			if (hit) hits.push(svg);
		}
		return all ? hits : null;
	};
	const inPoly = (poly, x, y) => {
		let c = false;
		for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
			const [xi, yi] = poly[i], [xj, yj] = poly[j];
			if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
		}
		return c;
	};
	/** 점 지우개 가림 — 획 위에 지우개 길을 검게 그린 mask 를 씌워 지운 듯 보인다. 놓은 뒤 앱이 나눈 토막으로 바꾸면 걷는다 */
	const eraseMask = (svg) => {
		const path = inkPath(svg), id = `erase${++inkSeq}`;
		const made = !svg.querySelector(":scope > defs");
		const defs = made ? svg.insertBefore(document.createElementNS(SVGNS, "defs"), svg.firstChild) : svg.querySelector(":scope > defs");
		const mask = document.createElementNS(SVGNS, "mask");
		mask.setAttribute("id", id);
		mask.setAttribute("maskUnits", "userSpaceOnUse");
		for (const [k, v] of Object.entries({ x: "-100000", y: "-100000", width: "200000", height: "200000" })) mask.setAttribute(k, v);
		mask.innerHTML = `<rect x="-100000" y="-100000" width="200000" height="200000" fill="#fff"/><path fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round"/>`;
		defs.appendChild(mask);
		path?.setAttribute("mask", `url(#${id})`);
		return {
			/** 쪽 좌표 지우개 길 → 이 svg 안 좌표로 그린다. 두께는 앱이 지우는 너비(반지름 + 획 두께 반)와 같게 */
			draw(pts) {
				const ctm = svg.getScreenCTM();
				if (!ctm || !path) return;
				const S = root.getBoundingClientRect(), inv = ctm.inverse(), sc = Math.sqrt(Math.abs(ctm.a * ctm.d - ctm.b * ctm.c)) || 1;
				const local = pts.map(([x, y]) => new DOMPoint(x + S.left, y + S.top).matrixTransform(inv));
				const mp = mask.lastElementChild;
				mp.setAttribute("d", local.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ") + (local.length === 1 ? " l0.01 0" : ""));
				mp.setAttribute("stroke-width", String(((ERASE_R + (parseFloat(path.getAttribute("stroke-width")) || 2) / 2) * 2) / sc));
			},
			drop() { path?.removeAttribute("mask"); (made ? defs : mask).remove(); },
		};
	};
	/** 잉크 획을 쪽 좌표 점들로 편다 — 2px 안팎 간격. 크기를 바꾸거나 돌린 잉크도 화면에 그려진 그대로 잰다 */
	const inkSample = (svg) => {
		const path = inkPath(svg), ctm = path?.getScreenCTM();
		if (!path || !ctm) return [];
		const S = root.getBoundingClientRect(), L = path.getTotalLength(), sc = Math.sqrt(Math.abs(ctm.a * ctm.d - ctm.b * ctm.c)) || 1;
		const n = Math.max(1, Math.min(4000, Math.ceil((L * sc) / 2)));
		const out = [];
		for (let i = 0; i <= n; i++) {
			const p = path.getPointAtLength((L * i) / n).matrixTransform(ctm);
			out.push([Math.round((p.x - S.left) * 10) / 10, Math.round((p.y - S.top) * 10) / 10]);
		}
		return out;
	};
	/** 앱이 나눈 토막으로 획을 갈아 끼운다 (inkErase 의 답). 토막이 하나도 없으면 그 획은 지운다 · null 이면 닿지 않은 획이라 그대로 */
	const inkSplit = (m) => {
		const w = eraseWait.get(m.id);
		eraseWait.delete(m.id);
		if (!w) return;
		for (const x of w.masks.values()) x.drop();
		const jobs = [];
		for (const k of m.inks || []) {
			const old = w.list[k.n], path = old && inkPath(old);
			if (!old?.isConnected || !path || !Array.isArray(k.parts)) continue;
			const pen = { color: path.getAttribute("stroke") || "#000", width: parseFloat(path.getAttribute("stroke-width")) || 2 };
			const kind = old.getAttribute("data-ink") || "pen";
			jobs.push([old, k.parts.map((p) => inkEl({ ...p, pen, kind, hl: kind === "highlighter" }))]);
		}
		if (!jobs.length) return;
		// 원본에도 같은 차례로 — 옛 획 바로 뒤에 토막을 넣고(겹침 차례를 지킨다) 옛 획을 지운다
		together(() => {
			for (const [old, els] of jobs) {
				const at = pathOf(old);
				for (const el of [...els].reverse()) post({ t: "after", path: at, html: clean(el).outerHTML });
				post({ t: "remove", path: at });
				old.after(...els);
				old.remove();
			}
		});
	};
	/** 잉크를 수식으로 — 고른 잉크를 흰 바탕에 검은 선으로 그린 그림(PNG)을 앱에 보낸다. 긴 변이 900px 안팎이 되게 키운다 (Claude 가 작은 글씨를 잘 못 읽는다) */
	const inkImage = async () => {
		const els = picks().filter((x) => x.matches?.("svg[data-ink]"));
		if (!els.length) return;
		const S = root.getBoundingClientRect();
		const rs = els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left - S.left, y: r.top - S.top, w: r.width, h: r.height }; });
		const pad = 16, x0 = Math.min(...rs.map((r) => r.x)) - pad, y0 = Math.min(...rs.map((r) => r.y)) - pad;
		const W = Math.max(...rs.map((r) => r.x + r.w)) - x0 + pad, H = Math.max(...rs.map((r) => r.y + r.h)) - y0 + pad;
		const k = Math.min(4, Math.max(1, 900 / Math.max(W, H)));
		const inner = els.map((el, i) => {
			const c = el.cloneNode(true), path = inkPath(c);
			c.removeAttribute("style");
			for (const [a, v] of Object.entries({ x: rs[i].x - x0, y: rs[i].y - y0, width: rs[i].w, height: rs[i].h })) c.setAttribute(a, String(v));
			c.querySelector(":scope > defs")?.remove();
			if (path) { path.setAttribute("stroke", "#000"); path.removeAttribute("stroke-opacity"); path.removeAttribute("filter"); path.removeAttribute("mask"); path.setAttribute("stroke-width", String(Math.max(2, (parseFloat(path.getAttribute("stroke-width")) || 2) * k))); }
			return new XMLSerializer().serializeToString(c);
		}).join("");
		const img = new Image();
		img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="${SVGNS}" width="${Math.round(W * k)}" height="${Math.round(H * k)}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${inner}</svg>`);
		await img.decode();
		const cv = document.createElement("canvas");
		cv.width = Math.round(W * k);
		cv.height = Math.round(H * k);
		cv.getContext("2d").drawImage(img, 0, 0);
		inkMath = { els, box: { x: x0 + pad, y: y0 + pad, w: W - pad * 2, h: H - pad * 2 } };
		post({ t: "inkImage", png: cv.toDataURL("image/png") });
	};
	/** 누르기 — 잉크 도구가 맡았으면 true */
	const inkDown = (e) => {
		if (!ink.tool || e.button !== 0) return false;
		if (ink.tool === "lasso") {
			// 올가미로 고른 것을 다시 누르면 보통처럼 끈다
			if (sel && picks().some((x) => x === e.target || x.contains(e.target))) return false;
			select(null);
			stroke = { lasso: true, pts: [slideXY(e)], live: livePath(null, false, true) };
		} else if (ink.tool === "eraser") {
			stroke = { erase: new Set() };
			inkMove(e);
		} else if (ink.tool === "pointEraser") {
			stroke = { perase: new Map(), pts: [] };
			inkMove(e);
		} else {
			stroke = { pts: [slideXY(e)], live: livePath(ink.pen, ink.hl), box: root.getBoundingClientRect() };
			stroke.live.setAttribute("d", liveD(stroke.pts, stroke.box));
		}
		e.preventDefault();
		return true;
	};
	const inkMove = (e) => {
		if (!stroke) return false;
		if (stroke.erase) {
			const hit = inkAt(e.clientX, e.clientY);
			if (hit && !stroke.erase.has(hit)) { stroke.erase.add(hit); hit.style.display = "none"; }
			return true;
		}
		if (stroke.perase) {
			// 빠르게 끌면 사건 사이가 멀다 — 앞 점과의 사이를 4px 마다 짚어 닿은 획을 찾는다
			const S = root.getBoundingClientRect();
			for (const ev of e.getCoalescedEvents?.() || [e]) {
				const p = slideXY(ev), q = stroke.pts[stroke.pts.length - 1] || p, n = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 4));
				stroke.pts.push(p);
				for (let i = 1; i <= n; i++) {
					const x = q[0] + ((p[0] - q[0]) * i) / n, y = q[1] + ((p[1] - q[1]) * i) / n;
					for (const hit of inkAt(x + S.left, y + S.top, true)) if (!stroke.perase.has(hit)) stroke.perase.set(hit, eraseMask(hit));
				}
			}
			for (const m of stroke.perase.values()) m.draw(stroke.pts);
			return true;
		}
		for (const ev of e.getCoalescedEvents?.() || [e]) stroke.pts.push(slideXY(ev));
		stroke.live.setAttribute("d", liveD(stroke.pts, stroke.box) + (stroke.lasso ? " Z" : ""));
		return true;
	};
	const inkUp = () => {
		if (!stroke) return false;
		const s = stroke;
		stroke = null;
		if (s.erase) {
			// 아직 원본에 쓰지 않은 획은 모아 둔 것에서만 빼고, 쓴 획은 지운다
			const done = [...s.erase], waiting = new Set(inkPending);
			inkPending = inkPending.filter((el) => !s.erase.has(el));
			const written = done.filter((el) => el.isConnected && !waiting.has(el));
			for (const el of done) if (waiting.has(el)) el.remove();
			if (written.length) { flushInk(true); together(() => { for (const el of written) { post({ t: "remove", path: pathOf(el) }); el.remove(); } }); }
			return true;
		}
		if (s.perase) {
			const list = [...s.perase.keys()];
			if (!list.length) return true;
			// 모아 둔 획을 먼저 원본에 쓴다 — 나눈 토막으로 갈아 끼울 때 옛 획의 자리(pathOf)가 원본에도 있어야 한다
			flushInk(true);
			const id = ++inkSeq;
			eraseWait.set(id, { list, masks: s.perase });
			post({ t: "inkErase", id, r: ERASE_R, er: s.pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]), inks: list.map((svg, n) => ({ n, w: parseFloat(inkPath(svg)?.getAttribute("stroke-width")) || 2, pts: inkSample(svg) })) });
			return true;
		}
		s.live.remove();
		if (s.lasso) {
			const kids = kidsOf(root).filter((el) => !["SCRIPT", "STYLE"].includes(el.tagName) && visible(el));
			const got = kids.filter((el) => { const r = el.getBoundingClientRect(), S = root.getBoundingClientRect(); return inPoly(s.pts, r.left + r.width / 2 - S.left, r.top + r.height / 2 - S.top); });
			if (got.length) { select(got[0], got.slice(1)); picked = Date.now(); }
			return true;
		}
		const id = ++inkSeq;
		const keepLive = livePath(ink.pen, ink.hl);
		keepLive.setAttribute("d", liveD(s.pts, s.box));
		inkWait.set(id, keepLive);
		post({ t: "inkStroke", id, pts: s.pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]) });
		return true;
	};

	// 2026.12.01 : 누를 때마다 앱 창에 알린다 — 앱의 드롭다운 · 펼친 리본 · 메뉴는 창의 mousedown 으로 바깥 누름을 아는데,
	//   이 창(iframe) 안의 누름은 앱 창에 오지 않아 슬라이드를 눌러도 열린 판이 닫히지 않았다 (frames.ts outside). 모드와 상관없이 맨 먼저(capture) 보낸다
	addEventListener("pointerdown", () => post({ t: "down" }), true);
	// 표 칸 끌어 고르기의 처음 칸 — 아래 누르기 길이 표 고르기 · 고치기를 바꾸기 전에 본다
	addEventListener("pointerdown", (e) => cellPickDown(e), true);
	addEventListener("pointerdown", (e) => {
		if (mode !== "edit") return;
		flushNudge();
		if (inkDown(e)) return;
		if (tscope) { tscope = null; markScope(); }
		if (place) {
			if (e.button !== 0) return setPlace(null);
			[place.x0, place.y0] = slideXY(e);
			e.preventDefault();
			return;
		}
		// 사용자 지정 경로 그리기 — 누를 때마다 점, 두 번 누르기(dblclick)로 마친다. pointerdown 의 detail 은 늘 0 이라 여기서는 두 번 누르기를 모른다
		if (pathDraw) {
			if (e.button !== 0) { endPathDraw(false); e.preventDefault(); return; }
			const q = slideXY(e), last = pathDraw.pts[pathDraw.pts.length - 1];
			if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 3) pathDraw.pts.push(q);
			drawPathDraft();
			e.preventDefault();
			return;
		}
		// 애니메이션 복사 중: 누른 개체에 붙인다. 쪽 바탕 · 오른쪽 단추를 누르면 그만둔다
		if (animPainter) {
			const t = e.target;
			if (e.button === 0 && t !== root && root.contains(t) && !t.closest?.("#deck-ui")) {
				const box = shapeOf(t);
				if (box && box !== root) { animCmd({ replace: animPainter.list, at: { path: pathOf(box), slot: 0 } }); select(box); }
				if (!animPainter?.sticky) endAnimPaint();
			} else endAnimPaint();
			e.preventDefault();
			return;
		}
		// 서식 복사 중: 누른 요소에 찍고 끝낸다. 쪽 바탕 · 오른쪽 단추를 누르면 그만둔다
		if (painter) {
			const t = e.target;
			if (e.button === 0 && t !== root && root.contains(t) && !t.closest?.("#deck-ui")) paintOn(t);
			else { painter = null; document.documentElement.removeAttribute("data-deck-paint"); announce(); }
			e.preventDefault();
			return;
		}
		// 회전 손잡이 — 가운데를 축으로 누른 자리 쪽을 향해 돈다
		if (e.target === spin) {
			if (edit && e.button === 0) leaveEdit();
			if (sel && e.button === 0) {
				const r = sel.getBoundingClientRect();
				turn = { el: sel, cx: r.left + r.width / 2, cy: r.top + r.height / 2, tf: tfOf(sel), moved: false, style0: sel.getAttribute("style") };
				spin.setPointerCapture(e.pointerId);
			}
			e.preventDefault();
			return;
		}
		// 조절점: 크기 손잡이보다 먼저 (화살표 몸통 조절점은 왼쪽 변 위에 겹칠 수 있다)
		const ah = e.target.closest?.("#deck-ui .adj");
		if (ah) {
			if (e.button === 0) adjDown(e, ah);
			e.preventDefault();
			return;
		}
		// 크기 손잡이
		// 점 편집의 꼭짓점 — 크기 손잡이(.h)보다 먼저 본다
		const ph = e.target.closest?.("#deck-ui .pt");
		// 꼭짓점을 누르면 그 점을 고르고(손잡이가 보인다) 끈다. 손잡이(side)를 누르면 손잡이를 끈다. Ctrl+클릭한 점은 지운다 (PowerPoint 와 같다).
		// 끄는 동안 점 · 손잡이를 다시 그리므로(drawPts) 누른 손잡이가 아니라 문서가 포인터를 붙잡는다
		if (ph && pts && e.button === 0) {
			const rings = parseNodes(pts.el.getAttribute("data-path")), ri = +ph.dataset.ri, pi = +ph.dataset.pi, side = ph.dataset.side || "";
			if (rings[ri]?.[pi]) {
				if (e.ctrlKey && !side) { ptOp({ op: "del", ri, pi }); e.preventDefault(); return; }
				if (!side) pts.cur = { ri, pi };
				ptDrag = { el: pts.el, rings, ri, pi, side, n0: { ...rings[ri][pi] }, F: ptFrame(pts.el), cx: e.clientX, cy: e.clientY, moved: false };
				try { document.documentElement.setPointerCapture(e.pointerId); } catch {}
				drawPts();
			}
			e.preventDefault();
			return;
		}
		// 점 편집 중 선분을 Ctrl+클릭하면 그 자리에 점을 더한다
		if (pts && e.button === 0 && e.ctrlKey && sel === pts.el) {
			const s = segAt(e.clientX, e.clientY);
			if (s) { ptOp({ op: "add", ri: s.ri, pi: s.pi, t: s.t }); e.preventDefault(); return; }
		}
		const hd = e.target.closest?.("#deck-ui .h");
		if (hd) {
			// 글을 고치는 중 손잡이 — 고치기를 마치고 그 상자의 크기를 바꾼다 (PowerPoint 와 같다)
			if (edit && e.button === 0 && !hd.classList.contains("pt")) leaveEdit();
			const gb = sel && more.length && e.button === 0 ? groupBox() : null;
			if (gb) {
				// 여러 개 — 저마다의 자리 · 크기 · 가운데(쪽 좌표)를 잡아 둔다. 돌린 것도 가운데는 감싼 네모의 가운데다
				size = { dir: hd.dataset.dir, x: e.clientX, y: e.clientY, U: { x: gb.x, y: gb.y, w: gb.w, h: gb.h }, z: snapTargets(sel, gb.all),
					img: gb.all.some((x) => x.tagName === "IMG"), turned: gb.all.some((x) => rotOf(x) % 360),
					group: gb.all.map((el, i) => ({ el, ...posOf(el), w: el.offsetWidth, h: el.offsetHeight, cx: gb.rs[i].left + gb.rs[i].width / 2 - gb.S.left, cy: gb.rs[i].top + gb.rs[i].height / 2 - gb.S.top, style0: el.getAttribute("style"), props: new Set(), ...padOf(el) })) };
				hd.setPointerCapture(e.pointerId);
			} else if (sel && e.button === 0) {
				const p = posOf(sel);
				size = { el: sel, dir: hd.dataset.dir, x: e.clientX, y: e.clientY, l: p.l, t: p.t, rel: p.rel, w: sel.offsetWidth, h: sel.offsetHeight, img: sel.tagName === "IMG", props: new Set(), z: snapTargets(sel), style0: sel.getAttribute("style"), tf: tfOf(sel), text: !!(sel.innerText || "").trim(), ...padOf(sel) };
				if (cropping === sel) size.crop = cropOf(sel);
				else if (rotOf(sel) % 360) size.geo = rotGeo(sel);
				hd.setPointerCapture(e.pointerId);
			}
			e.preventDefault();
			return;
		}
		// 글을 고치는 중 상자 테두리 띠를 누름 — 고치기를 마치고 상자를 옮긴다. 끌지 않고 떼면 상자를 고른 채로 둔다 (PowerPoint 의 테두리 잡기)
		if (edit && e.button === 0 && !e.shiftKey && !e.ctrlKey && onRim(edit.box, e.clientX, e.clientY)) {
			const b = leaveEdit();
			if (b) {
				picked = Date.now();
				drag = { el: b, x: e.clientX, y: e.clientY, ...posOf(b), moved: false };
				e.preventDefault();
				return;
			}
		}
		// 고른 상자의 테두리 바깥 띠(화면 5px)를 누름: 그 자리가 뒤에 깔린 판 · 쪽이어도 고른 상자를 옮긴다 (PowerPoint 의 테두리 잡기). 안쪽 띠는 아래 길이 맡는다.
		// 2026.12.04 : 고른 상자의 글 위가 I자(글자 고르기)가 되어, 글이 상자를 가득 채우면 옮길 데가 안쪽 띠 몇 px 뿐이었다
		if (!edit && sel && !more.length && e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.altKey && canMove(sel) && !sel.contains(e.target) && !e.target.closest?.("#deck-ui") && onRim(sel, e.clientX, e.clientY)) {
			drag = { el: sel, x: e.clientX, y: e.clientY, ...posOf(sel), moved: false };
			e.preventDefault();
			return;
		}
		// 글을 고치는 중 그 글 밖을 누름 — 먼저 고치기를 마친다(쓴 글은 원본에 쓴다). 그 뒤는 고치지 않을 때의 길을 그대로 탄다:
		// 다른 글상자의 글이면 끌면 옮기기 · 떼면 누른 자리 커서, Shift · Ctrl 이면 고른 것에 더하기, 빈 곳이면 풀기 · 범위 고르기.
		// 2026.12.02 : 아래 길들의 preventDefault 가 웹뷰의 포커스 이동도 막아 고치던 글이 blur 되지 않았다 — 다른 글상자를 눌러도
		//              고른 표시만 생기고 커서 · 키 입력은 처음 글상자에 남아, 빈 곳을 한 번 누른 뒤에야 옮겨 갈 수 있었다 (#174)
		// 고치는 요소 안(같은 글의 다른 문단 · 줄)은 지금처럼 웹뷰 기본 동작에 맡긴다
		if (edit && !edit.el.contains(e.target)) {
			edit.el.blur();
			if (edit) finishEdit();
		}
		let t = e.target.closest("[contenteditable=true]") ? null : e.target;
		// 2026.12.02 : 글 없는 도형(바탕 판 · 띠) 위를 눌렀어도 화면 6px 안에 글 요소가 있으면 그것을 잡는다 — 한 줄짜리 글상자는 줄여 보면 화면 20px 남짓이라
		//   글을 잡으려다 조금만 비껴도 뒤에 깔린 큰 판이 잡혔다 (사용자: 「글 블록을 옮기려는데 왼쪽 검정 도형이 잡힌다」)
		if (t && t !== root && root.contains(t) && e.button === 0 && !edit && t !== sel && !(t.innerText || "").trim()) t = textNear(t, e.clientX, e.clientY) || t;
		// 빈 곳 — 끌면 범위 고르기 (Shift · Ctrl 이면 고른 것에 더한다). 누르기만 하면 고른 것을 푼다.
		// 쪽 전체를 덮는 틀의 빈 자리도 빈 곳이다 (전에는 틀이 골라져 쪽 전체에 손잡이가 섰다)
		if (!t || t === root || t === document.body || t === document.documentElement || isFrame(t)) {
			const add = (e.shiftKey || e.ctrlKey) && !!sel;
			if (!add) select(null);
			if (t && e.button === 0 && !edit) { const [x0, y0] = slideXY(e); band = { x0, y0, add, moved: false }; e.preventDefault(); }
			return;
		}
		// Alt+누르기 — 누른 자리의 가장 안쪽 덩이를 곧장 고른다 (Figma 의 Ctrl+누르기 · Ctrl 은 여기서 더하기 · 복제 끌기라 Alt). 끌면 그것만 옮긴다
		if (e.altKey && !e.shiftKey && !e.ctrlKey && e.button === 0 && !edit) {
			const u = deepAt(t);
			if (u) {
				if (u !== sel) picked = Date.now();
				select(u);
				drag = { el: u, x: e.clientX, y: e.clientY, ...posOf(u), moved: false };
				e.preventDefault();
				return;
			}
		}
		// Shift · Ctrl 누르기 — 고른 것에 더하거나 뺀다 (덩이 단위 · 지금 단계)
		if ((e.shiftKey || e.ctrlKey) && e.button === 0 && !edit) {
			const b = unitAt(t) || (canMove(t) ? t : null);
			// Ctrl(+Shift) 누르고 끌기 — 복제해서 옮긴다 (PowerPoint Ctrl+끌기). 고른 것을 누르면 고른 것 모두, 아니면 누른 것 하나.
			// 끌지 않고 떼면 고른 것에 더하거나 뺀다
			const many = b && picks().includes(b) ? picks() : b ? [b] : [];
			if (b && e.ctrlKey && many.every(movable)) {
				drag = { el: b, x: e.clientX, y: e.clientY, moved: false, copy: true, group: many.map((x) => ({ el: x, ...posOf(x) })) };
				e.preventDefault();
				return;
			}
			if (b && sel) { togglePick(b); picked = Date.now(); e.preventDefault(); return; }
		}
		// 누른 자리에서 고를 덩이 — 지금 단계 안이면 그 단계의 덩이, 아니면 상자 · 쪽의 개체 (unitAt)
		const m = unitAt(t);
		// 여러 개를 고른 채 그중 하나를 누름 — 끌면 모두 함께 옮긴다. 끌지 않고 떼면 그것 하나만 고른다 (pointerup)
		if (more.length && (e.button === 0 || e.button === 2)) {
			const hitPick = picks().find((x) => x === t || x.contains(t));
			// 우클릭은 고른 것을 그대로 두고 메뉴만 연다 (그룹 · 지우기를 모두에)
			if (hitPick && e.button === 2) return;
			if (hitPick) {
				drag = { el: hitPick, x: e.clientX, y: e.clientY, moved: false, group: picks().map((x) => ({ el: x, ...posOf(x) })) };
				e.preventDefault();
				return;
			}
		}
		// 글 위를 누름 — PowerPoint 와 같이 끌면 상자를 옮기고, 끌지 않고 떼면 누른 자리에 커서를 두고 고친다 (pointerup editAt).
		// 이미 고치는 중인 상자 안에서 끌 때만 글자를 고른다 (그 누름은 웹뷰 기본 동작으로 간다).
		// 2026.11.27 : 전에는 첫 누름은 상자 고르기, 450ms 뒤 한 번 더 눌러야 고쳤다
		// 2026.12.01 : 누르자마자 고치기로 들어가 끌면 글자만 골라졌다. 상자를 옮기려면 가장자리 6px 띠를 잡아야 했는데, 이 폭은 쪽 크기 기준이라
		//              38% 로 보면 화면에서 2px 남짓이었고 여백 없는 제목은 잡을 데가 없었다 (사용자: 「텍스트 박스 옮기기가 너무 어렵다」)
		const tt = e.button === 0 && !e.shiftKey && !e.ctrlKey && !edit ? textHit(t, m, e.clientX, e.clientY) : null;
		if (tt) {
			picked = Date.now();
			const box = m && canMove(m) ? m : canMove(tt) ? tt : null;
			// 고르지 않은 상자이거나 옮길 수 없는 글이면 누르자마자 고친다. 이미 고른 상자의 글이면 I자 커서대로 그 자리에 커서를 두고, 끌면 글자를 고른다.
			// 고른 상자는 테두리 띠(textHit 가 뺀다)와 글 밖 자리로 옮긴다 (PowerPoint 와 같다)
			// 2026.12.04 : 고른 상자의 글 위도 이동 커서였다 (사용자: 「텍스트 박스 선택 상태에서 텍스트에 커서가 가있다면 텍스트 커서로 바뀌어야 해」)
			// 돌린 상자는 테두리 띠(onRim)를 보지 않아 잡을 데가 없다. 그래서 예전처럼 끌면 옮기고 떼면 고친다 (2026.12.04)
			if (!box || (box === sel && !more.length && !(rotOf(box) % 360))) return startEdit(tt, { x: e.clientX, y: e.clientY });
			select(box);
			drag = { el: box, x: e.clientX, y: e.clientY, ...posOf(box), moved: false, editAt: tt };
			e.preventDefault();
			return;
		}
		// 고른 상자를 다시 누름 — 끌면 옮기고, 끌지 않고 떼면 누른 자리 글 고치기. 두 번 누르기의 둘째 누름과 가르려고 시간을 본다
		if (m && m === sel && e.button === 0 && Date.now() - picked > 450) {
			drag = { el: m, x: e.clientX, y: e.clientY, ...posOf(m), moved: false, again: true, hit: t };
			e.preventDefault();
			return;
		}
		// 누른 덩이를 고른다. 안쪽 단계에 들어와 있으면 unitAt 이 그 단계의 덩이를 준다 (전에는 맨 안쪽 요소를 그대로 골랐다)
		const el = m || t;
		const again = el === sel && e.button === 0 && Date.now() - picked > 450;
		if (el !== sel) picked = Date.now();
		select(el);
		// 우클릭은 고르기만 한다 — 끌기를 시작하면 메뉴를 여는 동안 요소가 손에 붙는다.
		// 옮길 수 있는 요소는 끌기부터 — 끌지 않고 떼었고 이미 골라 둔 요소였으면 그때 글 고치기 (pointerup)
		if (canMove(el) && e.button === 0) {
			drag = { el, x: e.clientX, y: e.clientY, ...posOf(el), moved: false, again, hit: t };
			e.preventDefault();
			return;
		}
		if (again) {
			const tt = textAt(t, el);
			if (tt) return startEdit(tt, { x: e.clientX, y: e.clientY });
		}
	}, true);
	// 끄는 동안 포인터를 이 창에 붙잡는다 — 슬라이드 창(iframe) 밖으로 나가도 move · up 이 여기로 온다 (PowerPoint 는 쪽 밖에서 놓아도 끌기가 끝난다).
	// 누르는 순간이 아니라 처음 움직일 때 잡는다: 누를 때 잡으면 click · dblclick 의 대상이 문서 뿌리로 바뀌어 두 번 눌러 고치기가 끊긴다
	// 2026.12.01 : 범위 선택 · 옮기기 · 넣기 · 잉크가 쪽 밖으로 나가면 move 가 끊기고, 밖에서 뗀 up 을 못 받아 손을 뗀 뒤에도 끌기가 남았다
	// 붙잡기만으로는 모자란 웹뷰가 있다 (iframe 밖으로 나가면 move 가 앱 창으로 간다) — 앱에 끌기 중임을 알려(grab) 앱 창이 받은 move · up 을 넘겨받는다(ptr · Workspace.tsx relay)
	let grabbed = false;
	// 옮기기 · 크기 · 회전 · 범위 고르기가 실제로 움직이기 시작했다. 앱이 그동안 미니 도구 모음을 걷는다 (Canva · Google 프레젠테이션과 같다).
	// grab 은 누르다 손이 조금 떨려도 가므로 쓰지 않는다: 그러면 누를 때마다 도구 모음이 번쩍인다 (2026.12.04)
	let moving = false;
	const setMoving = (on) => { if (moving !== on) { moving = on; post({ t: "moving", on }); } };
	const hold = (e, cap) => {
		if (cap) try { if (e.pointerId != null && !document.documentElement.hasPointerCapture(e.pointerId)) document.documentElement.setPointerCapture(e.pointerId); } catch {}
		if (!grabbed) { grabbed = true; post({ t: "grab", on: true }); }
	};
	// function 으로 둔다 — 위의 틀 캐시(frames)가 초기화 중에도 부르므로, const 면 아직 생기기 전이라 깨진다
	function busy() { return !!(drag || band || size || turn || ptDrag || adjDrag || stroke || (place && place.x0 != null)); }
	/** 마우스를 올린 덩이 — 손잡이 층(#deck-ui)에 테를 그린다. 쪽 요소에 표시를 달면 원본에 되쓰는 HTML 에 섞일 수 있다 */
	// far — 앱(선택 창 · 경로 막대 · 우클릭 메뉴)에서 가리킨 것: 눈이 쪽에 있지 않으니 더 굵게 (2026.12.03)
	const hoverOn = (el, far = false) => {
		hovered = el && root.contains(el) ? el : null;
		hovBox.classList.toggle("far", far && !!hovered);
		placeHover();
	};
	document.documentElement.addEventListener("pointerleave", () => hoverOn(null));
	// 끄는 자리를 이 창(무대의 작업 영역) 안으로 묶는다 — 포인터가 쪽 목록 · 대화 칸까지 나가도 개체는 보이는 작업 영역 끝에 선다.
	// 묶지 않으면 보이지 않는 곳에 놓여 다시 잡을 수 없다 (무대는 쪽 밖으로 굴러가지 않는다)
	const inView = (e) => {
		const x = Math.min(Math.max(e.clientX, 0), innerWidth - 1), y = Math.min(Math.max(e.clientY, 0), innerHeight - 1);
		if (x === e.clientX && y === e.clientY) return e;
		return { clientX: x, clientY: y, buttons: e.buttons, button: e.button, pointerType: e.pointerType, pointerId: e.pointerId, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, target: e.target, preventDefault: () => e.preventDefault() };
	};
	// 포인터는 한 프레임에 여러 번 온다. 마지막 자리만 그린다 — 매번 레이아웃을 다시 재면 끌기 · 크기 조절이 뚝뚝 끊긴다.
	// 잉크는 사건 사이 점을 버려서는 안 되므로 바로 그린다 (getCoalescedEvents). 2026.12.02
	let moveQueued = null, moveFrame = 0;
	function flushMove() {
		if (moveFrame) { cancelAnimationFrame(moveFrame); moveFrame = 0; }
		const ev = moveQueued;
		moveQueued = null;
		if (ev) paintMove(ev);
		if (!moving && (drag?.moved || size || turn?.moved || band?.moved || adjDrag?.moved || ptDrag?.moved)) setMoving(true);
	}
	function move(e) {
		e = inView(e);
		if (cellPickMove(e)) { e.preventDefault(); return; }
		// 단추를 뗀 채 움직인다 — 붙잡기가 풀려(창 밖 · 다른 창으로 전환) up 을 못 받았다. 거기서 끌기를 마친다
		if (!e.buttons && e.pointerType === "mouse" && busy()) { flushMove(); return up(e); }
		// 크기 · 회전 손잡이 · 꼭짓점은 누를 때 손잡이가 이미 붙잡았다 — 앱 창 넘겨받기만 건다
		if (e.buttons && busy()) hold(e, !(size || turn || ptDrag || adjDrag));
		if (stroke) return paintMove(e);
		moveQueued = e;
		if (!moveFrame) moveFrame = requestAnimationFrame(flushMove);
	}
	function paintMove(e) {
		e = inView(e);
		if (pathDraw) { pathDraw.at = slideXY(e); drawPathDraft(); return; }
		if (inkMove(e)) return;
		if (ptDrag) return ptMove(e);
		if (adjDrag) return adjMove(e);
		if (place && place.x0 != null) {
			const r = placeRect(e), S = root.getBoundingClientRect();
			Object.assign(ghost.style, { display: "", left: S.left + r.x + "px", top: S.top + r.y + "px", width: Math.max(2, r.w) + "px", height: Math.max(2, r.h) + "px" });
			return;
		}
		if (size?.crop) { cropMove(size, e.clientX - size.x, e.clientY - size.y); placeHandles(); return; }
		if (size?.group) { groupSizeMove(e); placeHandles(); return; }
		if (size?.geo) { rotSizeMove(e); placeHandles(); return; }
		if (size) {
			const d = size.dir, dx = e.clientX - size.x, dy = e.clientY - size.y;
			// Ctrl 이면 가운데를 두고 양쪽이 함께 (PowerPoint 와 같다)
			const k2 = e.ctrlKey ? 2 : 1;
			let w = size.w + k2 * (d.includes("e") ? dx : d.includes("w") ? -dx : 0);
			let h = size.h + k2 * (d.includes("s") ? dy : d.includes("n") ? -dy : 0);
			const ratio = d.length === 2 && (e.shiftKey || size.img);
			if (ratio) { const kx = w / size.w, ky = h / size.h, k = Math.abs(kx) >= Math.abs(ky) ? kx : ky; w = size.w * k; h = size.h * k; }
			// 움직이는 변을 쪽 · 이웃 요소의 가장자리 · 가운데에 붙인다 (PowerPoint 는 크기를 끌 때도 붙는다). Alt 면 붙지 않는다.
			// 비율을 지키는 중이면 더 가까운 한 변만 붙이고 다른 변은 비율로 따라간다 — 둘 다 붙이면 비율이 깨진다
			const g = !e.altKey && size.z ? snapSize(size, d, w, h, k2, ratio) : null;
			if (g?.w != null || g?.h != null) {
				if (ratio) { const k = g.w != null ? g.w / size.w : g.h / size.h; w = size.w * k; h = size.h * k; }
				else { if (g.w != null) w = g.w; if (g.h != null) h = g.h; }
			}
			showGuides(size.z, g);
			// 맞은편 변 너머로 끌면 반대쪽으로 넘어간다 (PowerPoint 는 그 축을 뒤집는다). 너비 · 높이가 음수면 넘어간 것이다
			const fx = /[ew]/.test(d) && w < 0, fy = /[ns]/.test(d) && h < 0;
			w = Math.max(Math.min(8, size.w), Math.abs(w));
			h = Math.max(Math.min(8, size.h), Math.abs(h));
			const st = size.el.style, px = (v) => v + "px";
			if (/[ew]/.test(d)) { st.width = px(Math.max(0, w - size.padX)); size.props.add("width"); }
			if (/[ns]/.test(d)) { st.height = px(Math.max(0, h - size.padY)); size.props.add("height"); }
			if (e.ctrlKey) {
				if (/[ew]/.test(d)) { st.left = px(size.l - (w - size.w) / 2); size.props.add("left"); }
				if (/[ns]/.test(d)) { st.top = px(size.t - (h - size.h) / 2); size.props.add("top"); }
			} else {
				// 붙박인 맞은편 변을 기준으로 놓는다: w 손잡이면 오른쪽 변, e 손잡이면 왼쪽 변. 끄는 중 Ctrl 을 떼면 맞은편 변을 제자리로
				const left = d.includes("w") ? (fx ? size.l + size.w : size.l + size.w - w) : d.includes("e") && fx ? size.l - w : null;
				if (left != null) { st.left = px(left); size.props.add("left"); }
				else if (size.props.has("left")) st.left = px(size.l);
				const top = d.includes("n") ? (fy ? size.t + size.h : size.t + size.h - h) : d.includes("s") && fy ? size.t - h : null;
				if (top != null) { st.top = px(top); size.props.add("top"); }
				else if (size.props.has("top")) st.top = px(size.t);
			}
			// 글이 없는 도형 · 그림만 실제로 뒤집는다 — 글을 품은 상자를 HTML 로 뒤집으면 글자가 거울상이 된다(PowerPoint 는 글을 뒤집지 않는다)
			if (!size.text && (fx || fy || size.props.has("transform"))) {
				st.transform = tfText({ ...size.tf, x: size.tf.x !== fx, y: size.tf.y !== fy });
				size.props.add("transform");
			}
			if (size.rel && (size.props.has("left") || size.props.has("top"))) st.position = "relative";
			placeHandles();
			return;
		}
		if (turn) {
			let a = (Math.atan2(e.clientX - turn.cx, -(e.clientY - turn.cy)) * 180) / Math.PI;
			// Shift 는 15° 씩, 아니면 0 · 90 · 180 · 270° 근처(4° 안)에서 붙는다
			if (e.shiftKey) a = Math.round(a / 15) * 15;
			else { const q = Math.round(a / 90) * 90; if (Math.abs(a - q) < 4) a = q; }
			turn.moved = true;
			turn.el.style.transform = tfText({ ...turn.tf, rot: Math.round(a) });
			placeHandles();
			return;
		}
		if (band) {
			const [x, y] = slideXY(e), S = root.getBoundingClientRect();
			if (!band.moved && Math.hypot(x - band.x0, y - band.y0) < scr(4)) return;
			band.moved = true;
			band.r = { x: Math.min(x, band.x0), y: Math.min(y, band.y0), w: Math.abs(x - band.x0), h: Math.abs(y - band.y0) };
			Object.assign(ghost.style, { display: "", left: S.left + band.r.x + "px", top: S.top + band.r.y + "px", width: band.r.w + "px", height: band.r.h + "px" });
			return;
		}
		if (!drag) {
			// 손을 떼고 움직이는 중 — 끌면 무엇이 될지 커서로 보인다. 손잡이는 자기 커서(↔)를 쓴다.
			//   고치는 중: 테두리 띠는 이동(✥), 글 위는 I자(글자 고르기)
			//   고치지 않을 때: 옮길 수 있는 상자는 글 위까지 이동(✥) — 끌면 상자가 옮겨진다. 끌지 않고 떼면 그 자리에 커서가 선다.
			//   옮길 수 없는 글 · 이미 고른 상자의 글은 I자 (누르자마자 고치기)
			// 2026.12.02 : 글 위를 I자로 보여 끌면 글자가 골라질 것처럼 보였는데 상자가 옮겨졌다 — 이동 커서는 테두리 5px 띠에서만 보였다
			if (mode === "edit" && !e.buttons) {
				const t = e.target, x = e.clientX, y = e.clientY;
				let cur = "", hov = null;
				if (t?.closest?.("#deck-ui")) cur = "";
				else if (edit) {
					cur = onRim(edit.box, x, y) ? "move" : "";
					if (!edit.el.contains(t)) hov = e.altKey ? deepAt(t) : unitAt(t);
				} else if (sel && !more.length && !e.altKey && canMove(sel) && !sel.contains(t) && onRim(sel, x, y)) {
					// 고른 상자의 테두리 바깥 띠: 누르면 그 상자를 옮긴다 (pointerdown 의 테두리 잡기)
					cur = "move";
				} else {
					// 누르면 골라질 덩이에 옅은 테 — Alt 를 누르고 있으면 가장 안쪽 덩이
					const m = t && t !== root && root.contains(t) && !isFrame(t) ? unitAt(t) : null, tt = e.altKey ? null : textHit(t, m, x, y);
					hov = e.altKey ? deepAt(t) : m || (tt && canMove(tt) ? tt : null);
					// 이미 고른 상자 하나의 글 위는 I자 (누르면 그 자리에 커서 · 끌면 글자 고르기). 테두리 띠는 textHit 가 빼므로 이동으로 남는다
					const box = tt && (m && canMove(m) ? m : canMove(tt) ? tt : null);
					if (tt) cur = box && !(box === sel && !more.length && !(rotOf(box) % 360)) ? "move" : "text";
					else if (hov && canMove(hov)) cur = "move";
				}
				if (document.documentElement.dataset.deckCur !== cur) document.documentElement.dataset.deckCur = cur;
				hoverOn(hov);
			}
			return;
		}
		let dx = e.clientX - drag.x, dy = e.clientY - drag.y;
		// 화면 4px 넘게 움직여야 끌기다 — 누르다 손이 조금 떨려도 상자가 밀리지 않고 누른 자리 글 고치기로 간다 (2026.12.02 : 전에는 쪽 3px · 60% 로 보면 화면 2px)
		if (!drag.moved && Math.hypot(dx, dy) < scr(4)) return;
		// Shift 를 누르고 끌면 가로 · 세로 한쪽으로만 (PowerPoint 와 같다)
		if (e.shiftKey) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
		// Ctrl+끌기: 처음 움직일 때 제자리에 복제본을 두고 복제본을 끈다 (원본에 쓰는 것은 놓을 때)
		if (!drag.moved && drag.copy) {
			drag.group = drag.group.map((it) => { const c = clean(it.el); if (it.rel) c.style.position = "relative"; it.el.after(c); return { ...it, el: c, src: it.el }; });
			drag.el = drag.group[0].el;
		}
		// 흐름 배치의 덩이 하나를 끈다 — 어긋나게 옮기지 않고 놓은 틈으로 차례를 바꾼다 (flowSlot)
		if (!drag.moved && !drag.group && !drag.copy) {
			drag.flow = flowSlot(drag.el);
			if (drag.flow) drag.style0 = drag.el.getAttribute("style");
		}
		if (!drag.moved) {
			drag.z = snapTargets(drag.el, drag.group ? drag.group.map((g) => g.el) : [drag.el]);
			// Esc 로 끌기를 그만둘 때 되돌릴 인라인 자리
			drag.orig = (drag.group || [drag]).map((it) => ({ el: it.el, left: it.el.style.left, top: it.el.style.top, position: it.el.style.position }));
		}
		drag.moved = true;
		if (drag.flow) {
			// 손을 따라 반투명하게 — 놓을 틈은 막대로 보인다. 쪽 안내선에 붙이지 않는다 (놓으면 배치가 자리를 정한다)
			if (drag.rel) drag.el.style.position = "relative";
			Object.assign(drag.el.style, { left: drag.l + dx + "px", top: drag.t + dy + "px", opacity: "0.6", zIndex: "2" });
			drag.slot = slotAt(drag.flow, e.clientX, e.clientY);
			drawSlot(drag.flow, drag.slot);
			placeHandles();
			return;
		}
		const g = e.altKey ? null : snapMove(drag.z, dx, dy);
		if (g) ({ dx, dy } = g);
		showGuides(drag.z, g);
		for (const it of drag.group || [drag]) {
			if (it.rel) it.el.style.position = "relative";
			it.el.style.left = (it.l + dx) + "px";
			it.el.style.top = (it.t + dy) + "px";
		}
		placeHandles();
	}
	addEventListener("pointermove", move);
	function up(e) {
		// 아직 그리지 않은 마지막 이동을 먼저 반영한다 — 놓은 자리가 한 프레임 뒤에 남지 않게
		flushMove();
		e = inView(e);
		try {
		if (grabbed) { grabbed = false; post({ t: "grab", on: false }); }
		setMoving(false);
		// 칸을 끌어 골랐으면 놓기에서 할 것이 없다 (고른 표 · 칸 범위가 그대로 남는다)
		if (cellPick) { const on = cellPick.on; cellPick = null; if (on) return; }
		if (inkUp()) return;
		if (ptDrag) return ptUp();
		if (adjDrag) return adjUp();
		if (place && place.x0 != null) return finishPlace(e);
		if (size?.group) {
			const moved = size.group.filter((it) => it.props.size && it.el.isConnected);
			if (moved.length) {
				together(() => { for (const it of moved) { const cut = reshape(it.el); for (const [k, v] of Object.entries(cut)) it.el.style.setProperty(k, v); post({ t: "patch", path: pathOf(it.el), style: { ...posPatch(it.el, it.props), ...cut } }); } });
				keep(sel);
			}
			size = null;
			showGuides(null, null);
			announce();
			return;
		}
		if (size) {
			if (size.props.size) {
				roundBox(size.el, [...size.props]);
				const cut = reshape(size.el);
				for (const [k, v] of Object.entries(cut)) size.el.style.setProperty(k, v);
				keep(size.el);
				post({ t: "patch", path: pathOf(size.el), style: { ...posPatch(size.el, size.props), ...cut, ...(size.crop ? { "object-view-box": size.el.style.objectViewBox } : {}) } });
			}
			size = null;
			showGuides(null, null);
			// 서식 띠의 크기 · 위치 칸이 끈 뒤의 값을 보이게 (전에는 다른 것을 고를 때까지 옛 값이 남았다)
			announce();
			return;
		}
		if (turn) {
			if (turn.moved) { keep(turn.el); post({ t: "patch", path: pathOf(turn.el), style: { transform: turn.el.style.transform } }); announce(); }
			turn = null;
			return;
		}
		if (band) {
			const b = band;
			band = null;
			ghost.style.display = "none";
			if (!b.moved) return;
			const got = inside(b.r);
			const all = b.add ? [...picks(), ...got.filter((x) => !picks().some((p) => p === x || p.contains(x) || x.contains(p)))] : got;
			if (all.length) { select(all[0], all.slice(1)); picked = Date.now(); }
			return;
		}
		// 복제냐 옮기기냐는 놓는 순간의 Ctrl 로 정한다 (PowerPoint 와 같다): 끄는 도중 Ctrl 을 누르면 복제, 놓기 전에 떼면 옮기기
		if (drag?.moved) {
			const items = drag.group || [drag];
			for (const it of items) roundBox(it.el, ["left", "top"]);
			if (drag.copy && !e.ctrlKey) {
				// 복제본이 선 자리로 원본을 옮기고 복제본은 걷는다
				for (const it of items) { for (const k of ["left", "top", "position"]) it.src.style[k] = it.el.style[k]; it.el.remove(); it.el = it.src; }
				drag.copy = false;
				drag.el = items[0].el;
			} else if (!drag.copy && e.ctrlKey && items.every((it) => movable(it.el))) {
				// 옮긴 자리에 복제본을 만들고 원본은 제자리로
				const group = items.map((it, i) => { const c = clean(it.el), o = drag.orig[i]; it.el.style.left = o.left; it.el.style.top = o.top; it.el.style.position = o.position; return { el: c, src: it.el }; });
				drag = { el: group[0].el, moved: true, copy: true, group };
			}
		}
		if (drag?.copy) {
			showGuides(null, null);
			const d = drag;
			drag = null;
			if (!d.moved) { togglePick(d.el); return; }
			// 복제본을 걷었다가 하나씩 다시 넣으며 원본 바로 뒤 자리로 보낸다 — 길은 그때그때 잰다
			const made = d.group.map((it) => it.el);
			for (const c of made) c.remove();
			together(() => d.group.forEach((it) => { post({ t: "after", path: pathOf(it.src), html: it.el.outerHTML }); it.src.after(it.el); }));
			select(made[0], made.slice(1));
			keep(made[0]);
			return;
		}
		if (drag?.group) {
			showGuides(null, null);
			if (drag.moved) { together(() => { for (const it of drag.group) post({ t: "patch", path: pathOf(it.el), style: posPatch(it.el, ["left", "top"]) }); }); keep(sel); announce(); }
			else { picked = Date.now(); select(drag.el); }
			drag = null;
			return;
		}
		if (drag?.moved && drag.flow) { dropSlot(drag); placeHandles(); announce(); }
		else if (drag?.moved) { showGuides(null, null); keep(drag.el); post({ t: "patch", path: pathOf(drag.el), style: posPatch(drag.el, ["left", "top"]) }); announce(); }
		// 글 위를 누르고 끌지 않고 뗐다 — 그 자리에 커서
		else if (drag?.editAt) startEdit(drag.editAt, { x: e.clientX, y: e.clientY });
		// 고른 상자를 끌지 않고 뗐다 — 누른 자리 글 고치기. 글이 없는 자리(그림 · 아이콘)면 그 자리를 품은 바로 아래 덩이를 고른다.
		// 여러 덩이를 품은 상자면 누른 자리의 덩이가 글 요소이고 그 글 위일 때만 고친다 (카드 바탕 · 아이콘 자리는 한 단계 들어간다).
		// 2026.12.02 : 맨 안쪽 요소(span · svg 의 path)를 골라 옮기기 단위로 맞지 않았다 (#175)
		else if (drag?.again) {
			const k = kidAt(drag.el, drag.hit), at = { x: e.clientX, y: e.clientY };
			const tt = compound(drag.el) ? k && textHit(drag.hit, k, at.x, at.y) : textAt(drag.hit, drag.el);
			if (tt) {
				startEdit(tt, at);
				// 둘째 누름이 바로 오면(두 번 누르기) 고치기를 걷고 한 단계 들어간다 (dblclick)
				if (edit && compound(drag.el)) edit.tap = { box: drag.el, at: Date.now() };
			} else if (k) { select(k); picked = Date.now(); keep(k); }
		}
		drag = null;
		} finally {
			// 빈 곳에서 끌어 여러 개를 고르면 pointerdown 의 preventDefault 가 이 창으로 포커스가 오는 것을 막는다.
			// 글 고치기를 연 직후가 아니면 포커스를 이 창으로 돌려, Delete 가 고른 요소를 지우게 한다 (2026.12.02)
			if (mode === "edit" && !edit) post({ t: "focus" });
		}
	}
	addEventListener("pointerup", up);
	// 웹뷰가 포인터를 거둬 갔다(창 전환 · 터치 스크롤) — 거기서 끌기를 마친다. 남겨 두면 다음 움직임에 요소가 손에 붙어 따라온다
	addEventListener("pointercancel", up);
	/** 그 자리의 낱말 범위 — 띄어쓰기로 가른다 (한글은 어절) */
	const wordAt = (x, y) => {
		const r = document.caretRangeFromPoint(x, y);
		if (!r || r.startContainer.nodeType !== 3) return null;
		const s = r.startContainer.nodeValue;
		let a = r.startOffset, b = a;
		while (a > 0 && /\S/.test(s[a - 1])) a--;
		while (b < s.length && /\S/.test(s[b])) b++;
		if (a === b) return null;
		const w = document.createRange();
		w.setStart(r.startContainer, a);
		w.setEnd(r.startContainer, b);
		return w;
	};
	// 두 번 누르기 — 글 고치기를 시작하고 누른 낱말을 고른다. 끌기 때문에 누름의 기본 동작을 막아서 브라우저가 낱말을 고르지 않는다 —
	// 그래서 직접 고른다 (2026.11.25 : 낱말이 안 골라져 두 번 누른 뒤 굵게를 누르면 글 전체가 굵어졌다)
	addEventListener("dblclick", (e) => {
		if (pathDraw) { endPathDraw(true); e.preventDefault(); return; }
		// 여러 덩이를 품은 상자를 다시 누르자마자 고치기로 들어갔으면(떼기의 again) 걷고 한 단계 들어간다 — 쓴 글이 없어 원본에 쓰지 않는다
		if (mode === "edit" && edit?.tap && Date.now() - edit.tap.at < 600 && edit.el.innerHTML === edit.before) {
			const box = edit.tap.box;
			edit.el.blur();
			if (edit) finishEdit();
			const k = box.isConnected && kidAt(box, e.target);
			if (k) { select(k); picked = Date.now(); keep(k); getSelection().removeAllRanges(); }
			return;
		}
		if (mode !== "edit" || edit || place || e.target.closest?.("#deck-ui")) return;
		// 여러 덩이를 품은 상자(그룹 · 아이콘과 글이 든 카드 · 카드 여럿을 담은 칸) 안이면 누른 자리의 바로 아래 덩이를 고른다.
		// 또 두 번 누르면 한 단계 더, 글 요소까지 내려가면 그때 글 고치기 (PowerPoint 그룹 · Figma 와 같다 · 2026.12.02 #175)
		if (sel && !more.length && compound(sel) && sel.contains(e.target)) {
			const k = kidAt(sel, e.target);
			if (k) { select(k); picked = Date.now(); keep(k); }
			return;
		}
		const eq = e.target.closest?.("[data-eq]");
		if (eq && root.contains(eq)) { select(eq); return post({ t: "eqEdit", src: eq.getAttribute("data-eq") || "" }); }
		const tt = textAt(e.target, null);
		startEdit(tt);
		const w = edit && wordAt(e.clientX, e.clientY);
		if (w && tt.contains(w.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(w); }
	});
	// 슬라이드 안 링크를 눌러도 슬라이드 창이 그 주소로 넘어가지 않게 한다 — 넘어가면 무대 · 쪽 그림이 남의 페이지가 되고 편집이 끊긴다.
	// 링크는 PPTX 로 내보낸 뒤 PowerPoint 에서 쓴다 (2026.11.27)
	addEventListener("click", (e) => { if (e.target.closest?.("a[href]")) e.preventDefault(); }, true);
	// 휠 · 쪽 넘김 키는 앱으로 넘긴다 — 슬라이드 창이 받아 버리면 무대 위에서 휠을 굴리거나, 슬라이드를 한 번 누른 뒤 방향키를 눌러도 쪽이 안 넘어간다
	// Ctrl+휠은 무대 확대/축소다 — 웹뷰가 슬라이드 창만 따로 키우지 않게 막는다. 커서 자리(쪽 px)도 보내 그 자리를 붙든 채 키운다
	addEventListener("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); post({ t: "wheel", dy: e.deltaY, dx: e.deltaX, mode: e.deltaMode, ctrl: e.ctrlKey, x: e.clientX - bleed.l, y: e.clientY - bleed.t }); }, { passive: false });
	// 우클릭도 앱으로 넘긴다 — 웹뷰 기본 메뉴(뒤로 · 새로 고침 · 이모지)는 슬라이드 창을 엉뚱한 곳으로 보내거나, 글자 서식(크기 · 자간)이 없다.
	// 글자를 고치는 중이면 글자 메뉴(textEdit)를 연다. 기본 메뉴는 쓰지 않는다
	addEventListener("contextmenu", (e) => {
		if (mode === "edit" && edit && (e.target === edit.el || edit.el.contains(e.target))) {
			e.preventDefault();
			const el = edit.el;
			post({ t: "menu", x: e.clientX - bleed.l, y: e.clientY - bleed.t, cx: e.clientX, cy: e.clientY, path: pathOf(el), tag: el.tagName.toLowerCase(), text: label(el), textEdit: true });
			return;
		}
		e.preventDefault();
		const el = e.target.nodeType === 1 && root.contains(e.target) ? (sel && sel.contains(e.target) ? sel : e.target) : root;
		// x · y 는 쪽 기준 자리, cx · cy 는 이 창 기준 자리 (작업 영역만큼 다르다 · frames.ts refire 가 우클릭을 다시 쏠 자리)
		// 점 편집 중이면 누른 점 · 선분을 함께 보낸다 — 앱이 PowerPoint 의 점 편집 메뉴(점 추가 · 점 삭제 · 부드러운 점 …)를 연다 (2026.12.02)
		let pt = null;
		if (pts && sel === pts.el) {
			const ph = e.target.closest?.("#deck-ui .pt");
			if (ph && !ph.dataset.side) {
				const ri = +ph.dataset.ri, pi = +ph.dataset.pi, n = parseNodes(pts.el.getAttribute("data-path"))[ri]?.[pi];
				if (n) { pt = { kind: "v", ri, pi, k: n.k }; pts.cur = { ri, pi }; drawPts(); }
			} else if (!ph) {
				const s = segAt(e.clientX, e.clientY);
				if (s) pt = { kind: "s", ri: s.ri, pi: s.pi, t: s.t, curved: s.curved };
			}
		}
		// stack — 그 자리에 겹친 덩이들 (우클릭 「선택」 하위 메뉴 · stackAt)
		const stack = mode === "edit" && !pt ? stackAt(e.clientX, e.clientY) : [];
		post({ t: "menu", x: e.clientX - bleed.l, y: e.clientY - bleed.t, cx: e.clientX, cy: e.clientY, path: pathOf(el), tag: el.tagName.toLowerCase(), text: el === root ? "" : label(el), pt, stack });
	});
	// 아직 파일에 쓰지 않은 방향키 이동을 바로 쓴다 — 되돌리기 · 쪽 넘김 전에 (늦게 쓰이면 되돌림을 덮거나, 쪽을 넘긴 뒤에 쓰인다)
	// ── PowerPoint 단축키 ── Ctrl+E · L · R · J 맞춤, Ctrl+] · [ (Ctrl+Shift+> · <) 글자 크기, Ctrl+Shift+[ · ] 자간, Ctrl+Shift+C · V 서식 복사 · 붙여 넣기
	// 판정은 textMenu.ts fmtHotkey 와 같다. code 를 본다 — 한글 입력 중 key 는 ㅐ · ㅔ 라 ] 만 보면 글자 키우기가 안 먹는다
	const PTS = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 88, 96];
	const PTS_DN = [...PTS].reverse();
	const nextPt = (pt, dir) => dir > 0 ? PTS.find((s) => s > pt + 0.05) ?? pt + 4 : PTS_DN.find((s) => s < pt - 0.05) ?? Math.max(1, pt - 1);
	// 글자를 골랐으면 그 글자의 크기 · 자간에서 센다 (리본 크기 칸과 같다)
	const fmtHost = (el) => (ranged() && rangeEl(getSelection().getRangeAt(0))) || firstRun(el) || el;
	const ptNow = (el) => Math.round(parseFloat(css(fmtHost(el)).fontSize) * 0.75 * 10) / 10;
	const lsNow = (el) => { const px = parseFloat(css(fmtHost(el)).letterSpacing); return Number.isFinite(px) ? Math.round(px * 0.75 * 10) / 10 : 0; };
	// 키를 누르고 있는 동안은 화면만 바꾸고, 손을 떼면 파일에 한 번 쓴다. 매번 쓰면 쪽 그림이 끊긴다
	let fmtBurst = null;
	flushFmt = () => {
		const b = fmtBurst;
		if (!b) return;
		clearTimeout(b.timer);
		fmtBurst = null;
		command(b.cmd, b.value);
	};
	const queueFmt = (cmd, value) => {
		const el = edit ? edit.el : sel;
		// 글을 고치거나 글자만 골랐거나 여러 개거나 글꼴 묶음이 있으면 바로 쓴다.
		// 묶음은 크기만 늦춰 쓰면 글꼴 변수가 파일에 안 남고, 여러 개는 요소마다 따로 써야 한다
		if (edit || lastRange || more.length || el?.style.getPropertyValue("font").includes("var(")) { command(cmd, value); return; }
		if (fmtBurst && fmtBurst.cmd !== cmd) flushFmt();
		holdPost = true;
		try { command(cmd, value); } finally { holdPost = false; }
		if (fmtBurst) clearTimeout(fmtBurst.timer);
		fmtBurst = { cmd, value, timer: setTimeout(flushFmt, 180) };
	};
	// 표 칸을 끌어 골랐으면 첫 칸의 값에서 센다 (표 전체의 첫 글은 머리 줄이라 크기가 다르다)
	const sizeStep = (dir) => {
		const el = edit ? edit.el : rangeCells()?.[0] || sel;
		if (!el) return false;
		queueFmt("size", nextPt(ptNow(el), dir));
		return true;
	};
	const spaceStep = (dir) => {
		const el = edit ? edit.el : rangeCells()?.[0] || sel;
		if (!el) return false;
		queueFmt("spacing", Math.round((lsNow(el) + 0.5 * dir) * 10) / 10);
		return true;
	};
	let fmt = null;
	const hotkey = (e) => {
		const k = e.key.toLowerCase(), code = e.code, el = edit ? edit.el : sel;
		if (!el) return false;
		if (!e.shiftKey && ["e", "l", "r", "j"].includes(k)) { command("align", { e: "center", l: "left", r: "right", j: "justify" }[k]); return true; }
		const grow = (!e.shiftKey && (code === "BracketRight" || e.key === "]")) || (e.shiftKey && (code === "Period" || e.key === ">" || e.key === "."));
		const shrink = (!e.shiftKey && (code === "BracketLeft" || e.key === "[")) || (e.shiftKey && (code === "Comma" || e.key === "<" || e.key === ","));
		if (grow || shrink) return sizeStep(grow ? 1 : -1);
		if (e.shiftKey && code === "BracketRight") return spaceStep(1);
		if (e.shiftKey && code === "BracketLeft") return spaceStep(-1);
		if (e.shiftKey && k === "c") {
			const s = css(el), b = shapeOf(el), bs = css(b);
			fmt = { text: Object.fromEntries(PAINT_TEXT.map((x) => [x, s.getPropertyValue(x)])), box: color(bs.backgroundColor) ? Object.fromEntries(PAINT_BOX.map((x) => [x, bs.getPropertyValue(x)])) : null };
			return true;
		}
		if (e.shiftKey && k === "v" && fmt) {
			const f = fmt;
			// 글을 고치는 중이면 그 글에 (상자 서식은 마칠 때 함께 쓴다)
			together(() => { for (const x of edit ? [edit.el] : picks()) { const tt = edit ? x : textAt(x, null) || x; setStyle(tt, f.text); if (f.box) setStyle(shapeOf(tt), f.box); } });
			return true;
		}
		return false;
	};
	/** 글 고치는 중 Ctrl+A — 상자(글상자 · 도형 · 카드) 안 글 전체를 고른다 (PowerPoint 와 같다).
	 *  글 고치기는 누른 문단(p · h3 …) 하나만 고치는 자리로 잡아, 문단이 여럿인 상자에서는 웹뷰의 모두 고르기가 그 문단만 골랐다 (2026.12.08).
	 *  그 상자 안에서 고칠 수 있는 가장 큰 그릇으로 고치기를 옮겨 연다. 옮길 그릇이 없으면 false — 웹뷰의 모두 고르기에 맡긴다 */
	const widenEdit = () => {
		const { el, box, from } = edit;
		const lim = box && box !== el ? box : from;
		if (!lim || lim === el || !lim.contains(el)) return false;
		let up = null;
		for (let x = el.parentElement; x && x !== root && lim.contains(x); x = x.parentElement) if (editable(x)) up = x;
		if (!up) return false;
		el.blur();
		if (edit) return false;
		startEdit(up, null, true);
		return !!edit;
	};
	// 여러 개를 함께 밀었으면 모두를 묶음 하나로 쓴다
	let nudge = null;
	const flushNudge = () => { flushFmt(); if (nudge) { clearTimeout(nudge.timer); const f = nudge.fn; nudge = null; f(); } };
	addEventListener("keydown", (e) => {
		// 점 편집을 마친다
		if (pts && (e.key === "Escape" || e.key === "Enter")) { pts = null; placeHandles(); announce(); e.preventDefault(); e.stopPropagation(); return; }
		// 고른 점이 있으면 Delete 는 그 점만 지운다 — 도형째 지우지 않는다
		if (pts && pts.cur && (e.key === "Delete" || e.key === "Backspace")) { ptOp({ op: "del", ...pts.cur }); e.preventDefault(); e.stopPropagation(); return; }
		if (cropping && (e.key === "Escape" || e.key === "Enter")) { cropping = null; placeHandles(); announce(); e.preventDefault(); e.stopPropagation(); return; }
		const k = e.key.toLowerCase(), ctrl = e.ctrlKey && !e.altKey;
		// 끄는 중 Esc — 끌기를 그만두고 제자리로 (PowerPoint 와 같다). 복제 끌기면 복제본을 걷는다
		if (e.key === "Escape" && drag?.moved) {
			if (drag.flow) { drag.slot = null; dropSlot(drag); drag = null; placeHandles(); e.preventDefault(); return; }
			for (const o of drag.orig || []) { if (drag.copy) o.el.remove(); else { o.el.style.left = o.left; o.el.style.top = o.top; o.el.style.position = o.position; } }
			drag = null;
			showGuides(null, null);
			placeHandles();
			e.preventDefault();
			return;
		}
		// 조절점을 끄는 중 Esc: 끌기 전으로
		if (e.key === "Escape" && adjDrag) { adjCancel(); e.preventDefault(); return; }
		// 크기 · 회전을 끄는 중 Esc — 끌기 전 style 그대로 돌린다 (PowerPoint 와 같다)
		if (e.key === "Escape" && (size || turn)) {
			for (const o of size?.group || [size || turn]) { if (o.style0 == null) o.el.removeAttribute("style"); else o.el.setAttribute("style", o.style0); }
			size = turn = null;
			showGuides(null, null);
			placeHandles();
			announce();
			e.preventDefault();
			return;
		}
		// Ctrl+M 새 슬라이드 (지금 쪽 다음) — 앱이 한다
		if (ctrl && !e.shiftKey && k === "m") { if (edit) edit.el.blur(); post({ t: "key", key: "newSlide", bar: true }); e.preventDefault(); return; }
		// F5 · Shift+F5 는 슬라이드 쇼 (PowerPoint 와 같다) — 웹뷰가 슬라이드 창을 새로 고치지 않게 앱으로 넘긴다
		if (e.key === "F5") { if (edit) edit.el.blur(); post({ t: "key", key: "F5", shift: e.shiftKey }); e.preventDefault(); return; }
		// Alt+F9 안내선 · Shift+F9 눈금선 켜고 끄기 (PowerPoint 와 같다). 앱이 한다
		if (e.key === "F9" && !ctrl && (e.altKey || e.shiftKey)) { post({ t: "key", key: "F9", alt: e.altKey, shift: e.shiftKey }); e.preventDefault(); return; }
		// Tab · Shift+Tab — 다음 · 앞 개체를 고른다 (PowerPoint 와 같다). 글을 고치는 중이면 글의 Tab 이다
		if (e.key === "Tab" && mode === "edit" && !edit && !ctrl && !e.altKey) { flushNudge(); cycleSel(e.shiftKey ? -1 : 1); e.preventDefault(); return; }
		// Ctrl+F 찾기 · Ctrl+H 바꾸기 · Ctrl+K 링크는 앱의 칸이 연다. 글을 고치는 중이면 고른 글자를 기억해 둔다(lastRange) — 칸으로 포커스가 가면 고치기가 끝난다
		if (ctrl && !e.shiftKey && ["f", "h", "k", "p"].includes(k)) { post({ t: "key", key: { f: "find", h: "replace", k: "link", p: "print" }[k], bar: true }); e.preventDefault(); return; }
		// 되돌리기 · 다시 하기는 앱이 한다 (손으로 고친 것을 파일째 되쓴다).
		// 글 고치기(edit) 중이면 그 고치기의 걸음부터 (editStep) — 돌릴 것이 없으면 고치기를 마치고 앱의 되돌리기로 넘긴다.
		// 요소를 지운 뒤 커서가 글 칸에 남아 있어도 Ctrl+Z 는 그 지우기를 되돌린다 (2026.12.02)
		if (ctrl && ["z", "y"].includes(k) && edit) {
			e.preventDefault();
			// 한글 조합 중에는 조합부터 끝난다 — 조합 도중 HTML 을 갈아 끼우면 조합 글자가 엉뚱한 곳에 남는다
			if (e.isComposing) return;
			const redo = k === "y" || e.shiftKey;
			if (editStep(redo)) return;
			// 다시 할 것이 없는데 이 고치기에서 한 일이 있으면 그대로 둔다 — 앱의 다시 하기로 넘기면 고친 것 위에 옛 걸음이 덮인다
			if (redo && eh.undo.length) return;
			edit.el.blur();
			post({ t: redo ? "redo" : "undo" });
			return;
		}
		if (ctrl && ["z", "y"].includes(k) && !edit) {
			// 아직 파일에 쓰지 않은 방향키 이동이 있으면 먼저 쓴다 — 안 그러면 되돌린 뒤에 늦게 쓰여 되돌림을 덮는다
			flushNudge();
			post({ t: k === "y" || e.shiftKey ? "redo" : "undo" });
			e.preventDefault();
			return;
		}
		// 고른 요소가 없으면(보기만 하는 중) 넘김 키는 쪽을 넘긴다 — 고르기 도구가 늘 켜져 있어도 방향키로 쪽을 넘길 수 있게.
		// 쪽 넘김 키(PageUp · PageDown · Home · End)는 고른 요소가 있어도 넘긴다 — 방향키만 요소 옮기기에 쓴다.
		// 2026.11.27 : 슬라이드를 한 번 누르면 거의 늘 무언가 골라져, Esc 를 먼저 누르기 전에는 PageDown 이 듣지 않았다
		const pageKey = ["PageDown", "PageUp", "Home", "End"].includes(e.key);
		if ((pageKey || mode !== "edit" || !sel) && !place && !document.activeElement?.isContentEditable && (pageKey || e.key.startsWith("Arrow")) && !e.ctrlKey && !e.altKey) {
			flushNudge();
			post({ t: "key", key: e.key });
			e.preventDefault();
			return;
		}
		// 도구 키(V · 1~4 · C · S · F)도 앱으로 넘긴다 — 슬라이드를 한 번 누르면 포커스가 이 창에 와서 앱이 키를 못 받는다.
		// 요소를 고른 채로는 넘기지 않는다 — 2026.11.27 : PowerPoint 처럼 상자를 고르고 타자를 치면 C 에 비교가, S 에 이어 보기가 켜졌다
		if (!edit && !(mode === "edit" && sel) && !e.ctrlKey && !e.altKey && !e.metaKey && /^[vepcsf1-4]$/i.test(e.key) && !document.activeElement?.isContentEditable) {
			if (place) setPlace(null);
			post({ t: "key", key: e.key });
			e.preventDefault();
			return;
		}
		// Esc 는 앱이 한다(비교 닫기 · 지난 판 보기에서 지금으로) — 글을 고치는 중 · 넣는 중 · 고른 것이 있으면 여기서 먼저 푼다
		if (e.key === "Escape" && !edit && !place && !(mode === "edit" && sel)) { post({ t: "key", key: e.key }); e.preventDefault(); return; }
		if (mode !== "edit") return;
		if (edit) {
			// Esc 는 쓴 글을 남기고 마친다(PowerPoint 와 같다) — 되돌리려면 Ctrl+Z.
			// 2026.11.27 : 전에는 Esc 가 쓴 글을 모두 버렸고, 파일에 쓰이지 않아 Ctrl+Z 로도 못 살렸다
			if (e.key === "Escape") { edit.el.blur(); e.preventDefault(); }
			// 스크립트가 부른 execCommand 는 beforeinput 을 내지 않는다 — 목록 Enter · 줄 바꿈은 여기서 걸음을 찍는다
			else if (e.key === "Enter" && !e.shiftKey && !e.isComposing && (editMark(), listEnter())) e.preventDefault();
			else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { edit.el.blur(); e.preventDefault(); }
			else if (e.key === "Enter" && e.shiftKey && !e.isComposing) { editMark(); document.execCommand("insertLineBreak"); e.preventDefault(); }
			// Tab 을 그냥 두면 포커스가 슬라이드 창 밖으로 빠져 글 고치기가 끊긴다. 표 칸이면 옆 칸으로 (2026.12.02)
			else if (e.key === "Tab" && !ctrl && !e.altKey && !e.isComposing && tabCell(e.shiftKey ? -1 : 1)) e.preventDefault();
			else if (ctrl && !e.shiftKey && !e.isComposing && (k === "a" || e.code === "KeyA") && widenEdit()) e.preventDefault();
			else if (ctrl && hotkey(e)) e.preventDefault();
			return;
		}
		if (place) { if (e.key === "Escape") { setPlace(null); e.preventDefault(); } return; }
		if (pathDraw && (e.key === "Escape" || e.key === "Enter")) { endPathDraw(e.key === "Enter"); e.preventDefault(); return; }
		if (animPainter && e.key === "Escape") { endAnimPaint(); e.preventDefault(); return; }
		if (painter && e.key === "Escape") { painter = null; document.documentElement.removeAttribute("data-deck-paint"); announce(); e.preventDefault(); return; }
		// 붙여 넣기는 고른 것이 없어도 된다 — 복사한 요소는 앱이 들고 있다가 paste 명령으로 돌려준다
		if (ctrl && !e.shiftKey && k === "v") { post({ t: "pasteReq" }); e.preventDefault(); return; }
		// 모두 고르기 (PowerPoint 와 같다)
		// 한글 입력 상태면 e.key 가 「ㅁ」으로 온다 — 자판 자리(code)로도 본다
		if (ctrl && !e.shiftKey && (k === "a" || e.code === "KeyA")) { flushNudge(); selectAll(); e.preventDefault(); return; }
		if (!sel) return;
		if (ctrl && !e.shiftKey && k === "c") { command("copy"); e.preventDefault(); }
		else if (ctrl && !e.shiftKey && k === "x") { command("cut"); e.preventDefault(); }
		else if (ctrl && !e.shiftKey && k === "d") { command("dup"); e.preventDefault(); }
		// Ctrl+Alt+K — 고른 것을 컴포넌트로 (Figma 와 같은 키 · 2026.12.03). 앱이 소유자 창인지 보고 「comp」 명령으로 돌려준다 (compSel).
		// 여러 개를 골랐어도 보낸다: 공유 참여자 창에서 묶기만 되고 만들기는 안 되는 일이 없도록 묶기는 앱이 허락한 뒤에 한다
		else if (e.ctrlKey && e.altKey && !e.shiftKey && e.code === "KeyK") { flushNudge(); post({ t: "compKey" }); e.preventDefault(); }
		// 묶기 · 묶음 풀기 (Ctrl+G · Ctrl+Shift+G)
		else if (ctrl && k === "g") { flushNudge(); command(e.shiftKey ? "ungroup" : "group"); e.preventDefault(); }
		// Shift+A — 고른 것을 자동 레이아웃 틀로 (Figma 와 같다). 넓게 퍼진 쪽으로 가로 줄 · 세로 줄을 고른다. 둘 이상 골랐을 때만이라 글상자 하나에 대문자 A 를 치는 것과 겹치지 않는다. 한글 입력 중에는 key 가 ㅁ 이라 code 를 본다
		else if (!ctrl && !e.altKey && e.shiftKey && e.code === "KeyA" && canFrame()) { flushNudge(); command("frame", "auto"); e.preventDefault(); }
		// Ctrl+Alt+A — 같은 것 모두 선택 (Figma 「Select matching layers」와 같은 키). 한글 입력 중에도 되게 code 를 본다
		else if (e.ctrlKey && e.altKey && !e.shiftKey && e.code === "KeyA") { flushNudge(); selectSame(); e.preventDefault(); }
		else if (ctrl && ["b", "i", "u"].includes(k)) { command("toggle", { b: "bold", i: "italic", u: "underline" }[k]); e.preventDefault(); }
		else if (ctrl && hotkey(e)) e.preventDefault();
		// Alt+← → 로 15° 씩 돌린다 (PowerPoint 와 같다)
		else if (e.altKey && !e.ctrlKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { command("rotate", e.key === "ArrowLeft" ? -15 : 15); e.preventDefault(); }
		// Ctrl+방향키 — 1px 씩 조금 옮기기 (PowerPoint 의 미세 이동)
		else if (ctrl && e.key.startsWith("Arrow") && picks().every(canMove)) nudgeBy(e, 1);
		else if (e.ctrlKey || e.altKey) return;
		// Enter — 여러 덩이를 품은 상자면 첫 덩이로 들어간다 (Figma 와 같다). 글상자면 지금처럼 글 고치기. F2 는 늘 글 고치기
		else if (e.key === "Enter" && !more.length && compound(sel) && unitKids(sel).length) {
			const k = unitKids(sel)[0];
			select(k);
			picked = Date.now();
			keep(k);
			e.preventDefault();
		}
		else if ((e.key === "Enter" || e.key === "F2") && !more.length && textAt(sel, null)) {
			startEdit(textAt(sel, null), null, true);
			e.preventDefault();
		} else if (e.key === "Delete" || e.key === "Backspace") {
			// 리본 「지우기」와 같은 것을 지운다 — 글 하나만 든 카드면 카드째 (전에는 글만 지워 빈 카드가 남았다)
			flushNudge();
			// 표 칸을 끌어 골랐으면 그 칸들의 글만 비운다 — 표째 지우지 않는다 (PowerPoint 와 같다)
			const cells = rangeCells();
			if (cells?.length) {
				editMark();
				together(() => { for (const c of cells) if (c.innerHTML) { c.innerHTML = ""; post({ t: "edit", path: pathOf(c), html: "", live: true }); } });
				announce();
				e.preventDefault();
				return;
			}
			removeSel();
			e.preventDefault();
		} else if (e.key.startsWith("Arrow") && picks().every(canMove)) nudgeBy(e, NUDGE);
		// Esc — 안쪽 덩이를 골랐으면 그 윗 덩이로, 맨 윗단이면 고르기 풀기 (Figma 와 같다)
		else if (e.key === "Escape") { const up = !more.length && root.contains(sel) ? unitUp(outerOf(sel)) : null; select(up); if (up) keep(up); }
		// 고른 것이 하나고 글을 품었으면 글자 키로 바로 글 끝에 이어 쓴다 (PowerPoint 와 같다: 바꿔 쓰지 않고 끝에 붙는다).
		// 한글은 첫 키가 조합 중(Process)으로 온다 — 그때도 고치기를 열어 두면 조합이 그 글로 들어간다
		else if (!more.length && (e.key.length === 1 || e.key === "Process") && textAt(sel, null)) {
			flushNudge();
			startEdit(textAt(sel, null), null, "end");
		}
	});
	// 방향키 한 번에 미는 거리 — PowerPoint 기본 격자(1/12인치)와 같다. Ctrl 이면 1px.
	// 2026.11.27 : 1px(Shift 10px) → 8px. PowerPoint 에서 Shift+방향키는 이동이 아니라 크기 바꾸기다
	const NUDGE = 8;
	/** 고른 것을 방향키 쪽으로 d px 민다 — 마지막 키 뒤 잠깐 있다가 묶음 하나로 쓴다.
	 *  Shift 면 옮기지 않고 크기를 바꾼다: → 넓게 · ← 좁게 · ↑ 높게 · ↓ 낮게, 왼쪽 위는 그대로 (PowerPoint 와 같다) */
	function nudgeBy(e, d) {
			const all = picks(), grow = e.shiftKey, keys = grow ? ["width", "height"] : ["left", "top"];
			for (const el of all) {
				if (grow) {
					const w = el.offsetWidth, h = el.offsetHeight, img = el.tagName === "IMG";
					const dw = e.key === "ArrowRight" ? d : e.key === "ArrowLeft" ? -d : 0, dh = e.key === "ArrowUp" ? d : e.key === "ArrowDown" ? -d : 0;
					// 그림은 비율을 지킨다 (손잡이로 끌 때와 같다)
					const nw = Math.max(8, img && dh ? w * (h + dh) / h : w + dw), nh = Math.max(8, img && dw ? h * (w + dw) / w : h + dh);
					el.style.width = P(nw);
					el.style.height = P(nh);
					for (const [k, v] of Object.entries(reshape(el))) el.style.setProperty(k, v);
					continue;
				}
				const { l, t, rel } = posOf(el);
				if (rel) el.style.position = "relative";
				if (e.key === "ArrowLeft") el.style.left = l - d + "px";
				if (e.key === "ArrowRight") el.style.left = l + d + "px";
				if (e.key === "ArrowUp") el.style.top = t - d + "px";
				if (e.key === "ArrowDown") el.style.top = t + d + "px";
			}
			placeHandles();
			announce();
			// 다른 것을 밀던 중이면 그것을 먼저 쓴다 — 타이머를 갈아 끼우면 앞의 이동이 파일에 안 남는다
			if (nudge && (nudge.all.length !== all.length || nudge.all.some((x, i) => x !== all[i]))) flushNudge();
			if (nudge) clearTimeout(nudge.timer);
			const first = sel, props = new Set([...(nudge?.props || []), ...keys]);
			const fn = () => { keep(first, all.slice(1)); together(() => { for (const el of all) if (el.isConnected) { const cut = props.has("width") ? reshape(el) : {}; for (const [k, v] of Object.entries(cut)) el.style.setProperty(k, v); post({ t: "patch", path: pathOf(el), style: { ...posPatch(el, [...props]), ...cut } }); } }); };
			nudge = { fn, all, props, timer: setTimeout(() => { nudge = null; fn(); }, 400) };
			e.preventDefault();
	}

	// ── 자동 맞춤 ── PowerPoint 「텍스트 자동 맞춤」 (도형 서식 › 자동 맞춤 · 2026.12.01)
	//   data-fit="shrink"  넘칠 때 텍스트 크기 조정 — 글이 상자를 넘치면 넘치지 않을 때까지 글을 줄인다(25% 까지).
	//                      자식 요소는 zoom 으로(줄 바꿈 자리도 PowerPoint 처럼 다시 정해진다), 맨 글만 든 요소는 제 글자 크기로 줄인다.
	//                      줄인 비율은 이 창에서만 쓴다(--deck-fit) — 원본 HTML 에 쓰지 않으니 글을 고치거나 Claude 가 쪽을 바꾸면 다시 잰다
	//   data-fit="grow"    도형을 텍스트 크기에 맞춤 — 상자 높이가 글을 따라간다 (CSS height:auto)
	//   내보내기는 원래 글자 크기에 PowerPoint fontScale(normAutofit) · spAutoFit 를 달아 PowerPoint 에서도 계속 맞춰진다
	const FIT_MIN = 0.25;
	const fitScale = new WeakMap();
	let fitting = false;
	const fitOne = (el) => {
		el.style.removeProperty("--deck-fit");
		el.style.removeProperty("--deck-fit-fs");
		el.removeAttribute("data-deck-fit");
		if (el.getAttribute("data-fit") !== "shrink" || !visible(el)) return void fitScale.delete(el);
		// 세로 글 · 단을 나눈 글은 넘친 글이 옆(새 줄 · 새 단)으로 간다 — 너비로도 잰다 (2026.12.02)
		const tx = textAt(el, null) || el, side = !!vertOf(css(tx)) || !!textCols(css(tx));
		const over = () => el.scrollHeight > el.clientHeight + 1 || (side && el.scrollWidth > el.clientWidth + 1);
		if (!over()) return void fitScale.set(el, 1);
		// 맨 글이 섞였으면 제 글자 크기를(자식 중 em 으로 쓴 것도 따라온다), 아니면 자식마다 zoom
		const self = ![...el.children].some((c) => !["BR", "SCRIPT", "STYLE"].includes(c.tagName)) || [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
		if (self) el.style.setProperty("--deck-fit-fs", css(el).fontSize);
		el.setAttribute("data-deck-fit", self ? "self" : "kids");
		let lo = FIT_MIN, hi = 1;
		for (let i = 0; i < 9; i++) {
			const mid = (lo + hi) / 2;
			el.style.setProperty("--deck-fit", String(mid));
			if (over()) hi = mid; else lo = mid;
		}
		const s = Math.floor(lo * 100) / 100;
		el.style.setProperty("--deck-fit", String(s));
		fitScale.set(el, s);
	};
	const fitAll = () => {
		fitting = true;
		// 줄여 두었다가 자동 맞춤을 끈 상자([data-deck-fit])도 — 걷지 않으면 끈 뒤에도 줄어든 채로 남는다
		try { for (const el of root.querySelectorAll('[data-fit="shrink"], [data-deck-fit]')) fitOne(el); }
		finally { fitObs.takeRecords(); fitting = false; }
	};
	// 글을 고치는 동안에도 그 자리에서 줄인다 (PowerPoint 와 같다) — 한 틀에 한 번
	let fitQueued = false;
	const fitObs = new MutationObserver(() => {
		if (fitting || fitQueued || !root.querySelector("[data-fit]")) return;
		fitQueued = true;
		requestAnimationFrame(() => { fitQueued = false; fitAll(); });
	});
	fitObs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["style", "class", "data-fit"] });
	/** 자동 맞춤 명령 — shrink · grow · null(자동 맞춤 안 함). 고른 것 모두의 상자에 */
	const fitCmd = (v) => {
		// 글을 고치던 상자도 — 고치기를 마친 뒤에도 고른 것이 비어 있을 수 있다
		const targets = [...new Set((picks().length ? picks() : edit ? [edit.el] : []).map(shapeOf))].filter((x) => x && x !== root && x.isConnected);
		if (!targets.length) return;
		const val = v === "shrink" || v === "grow" ? v : null;
		together(() => {
			for (const el of targets) {
				// 「도형을 텍스트 크기에 맞춤」을 끄면 지금 높이를 남긴다 — 꺼도 상자가 옛 높이로 튀지 않게 (PowerPoint 와 같다)
				if (el.getAttribute("data-fit") === "grow" && val !== "grow") setStyle(el, { height: P(el.offsetHeight) });
				if (val) el.setAttribute("data-fit", val); else el.removeAttribute("data-fit");
				post({ t: "attr", path: pathOf(el), attrs: { "data-fit": val } });
			}
			later = sel || targets[0];
		});
		fitAll();
	};

	// ── 텍스트 방향 · 단 · 여백 ── PowerPoint 「홈 › 단락 › 텍스트 방향 · 단」 · 「도형 서식 › 텍스트 상자 › 여백」 (2026.12.02)
	//   텍스트 방향  상자(shapeOf)에 writing-mode · text-orientation — 표 칸과 같은 값 (tableStyle.ts TBL_DIRS). 내보내기는 글상자 bodyPr vert
	//   단          글 덩이(colHost)에 column-count · column-gap. flex 상자에는 단이 먹지 않아 그 안 외동 글 덩이에 단다. 내보내기는 bodyPr numCol · spcCol
	//   여백        상자의 padding — 내보내기는 글상자 안쪽 여백(lIns · tIns · rIns · bIns). 상자 크기는 그대로 두고 안쪽에서 덜어 낸다
	// 2026.12.02 : 스택형은 vertical-lr — PowerPoint 스택형(wordArtVert)은 줄이 왼쪽에서 오른쪽으로 쌓인다 (쪽 그림으로 견주었다. vertical-rl 이면 웹은 오른쪽 끝에 선다).
	//   표 칸의 스택형(vertical-rl)과 Claude 가 쓴 vertical-rl + upright 는 오른쪽부터 쌓는 wordArtVertRtl 로 그대로 나간다
	const TDIRS = { horz: ["", ""], vert: ["vertical-rl", "sideways"], vert270: ["sideways-lr", ""], stack: ["vertical-lr", "upright"] };
	/** 계산 서식 → PowerPoint bodyPr vert. 가로면 null, PowerPoint 에 없는 꼴(vertical-lr 의 옆으로 누운 글 …)이면 undefined — 그때는 전처럼 그림으로 굽는다 */
	const vertOf = (s) => s.writingMode === "horizontal-tb" ? null : s.writingMode === "sideways-lr" ? "vert270"
		: s.writingMode === "vertical-rl" ? (s.textOrientation === "sideways" ? "vert" : s.textOrientation === "upright" ? "wordArtVertRtl" : "eaVert")
		: s.writingMode === "vertical-lr" && s.textOrientation === "upright" ? "wordArtVert" : undefined;
	/** 리본의 텍스트 방향 칸 — 넷 중 하나가 아니면 null (눌린 칸 없음) */
	const dirOf = (s) => ({ null: "horz", vert: "vert", vert270: "vert270", wordArtVert: "stack", wordArtVertRtl: "stack" })[String(vertOf(s))] || null;
	/** 단 — 둘 이상일 때만 { n, gap(px) }. column-gap: normal 은 브라우저가 1em 으로 그린다 */
	const textCols = (s) => { const n = parseInt(s.columnCount, 10) || 1; return n > 1 ? { n, gap: s.columnGap === "normal" ? parseFloat(s.fontSize) || 0 : parseFloat(s.columnGap) || 0 } : null; };
	/** 안쪽 여백 [위, 오른쪽, 아래, 왼쪽] px */
	const padsOf = (s) => ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(s["padding" + k]) || 0);
	/** 단을 달 글 덩이 — 고른 것의 글 덩이(textAt). flex · grid · 표는 단이 먹지 않으므로 외동 자식으로 내려가고, 그래도 아니면 null */
	const colHost = (el) => {
		let t = textAt(el, null) || el;
		if (t && /flex|grid/.test(css(t).display) && t.children.length === 1 && !ownText(t)) t = t.children[0];
		return t && t !== root && root.contains(t) && !/flex|grid|table/.test(css(t).display) && !t.matches(NOTEXT) ? t : null;
	};
	// 여백 · 단 간격은 0.1px 까지 — cm 로 적은 값(0.25cm = 9.45px)이 정수로 깎이면 칸에 0.24cm 로 돌아온다
	const P1 = (v) => Math.round(v * 10) / 10 + "px";
	/** 테두리 · 안쪽 여백을 뺀 높이 (content-box 높이) */
	const innerH = (el) => {
		const s = css(el);
		return s.boxSizing === "border-box" ? el.offsetHeight : el.offsetHeight - ["Top", "Bottom"].reduce((a, k) => a + (parseFloat(s["padding" + k]) || 0) + (parseFloat(s["border" + k + "Width"]) || 0), 0);
	};
	const setDir = (b, v) => {
		const d = TDIRS[v];
		if (!d || !b || b === root) return;
		together(() => setDirIn(b, v, d));
	};
	const setDirIn = (b, v, d) => {
		const st = { "writing-mode": d[0], "text-orientation": d[1] };
		// 상자 크기는 그대로 두고 글 방향만 바꾼다 (PowerPoint 와 같다). 높이가 글을 따라가던 상자는 지금 높이로 굳힌다 —
		// 세로 글은 줄이 높이 방향으로 뻗어, 높이가 정해지지 않으면 쪽 아래 끝까지 한 줄로 늘어진다
		if (v !== "horz" && !b.style.height && b.getAttribute("data-fit") !== "grow") st.height = P(innerH(b));
		setStyle(b, st);
		// 도형 안 글 덩이(width: 100%)는 세로 글에서 너비가 줄 길이가 아니라 줄이 쌓이는 폭이 되어 글이 오른쪽 끝에 붙는다 —
		// 줄 길이(세로)를 상자에 채우게 높이 100% 로 바꾼다. 그래야 도형의 가운데 맞춤이 PowerPoint 처럼 글을 가운데에 둔다
		const k = b.children.length === 1 ? b.children[0] : null;
		if (k && /flex/.test(css(b).display)) {
			if (v !== "horz" && k.style.width === "100%") setStyle(k, { width: "", height: "100%" });
			else if (v === "horz" && k.style.height === "100%" && !k.style.width) setStyle(k, { height: "", width: "100%" });
		}
	};
	const setTextCols = (el, v) => {
		const t = colHost(el);
		if (!t || !v) return;
		const n = Math.max(1, Math.min(16, Math.round(+v.n || 1)));
		// PowerPoint 는 단을 열여섯까지 둔다. 간격은 늘 적는다 — 적지 않으면 브라우저는 1em, PowerPoint 는 0 으로 그려 서로 달라진다
		// 높이가 정해진 상자는 PowerPoint 처럼 첫 단을 끝까지 채우고 다음 단으로 (column-fill: auto). 높이가 글을 따르는 상자는 auto 면 한 단에 다 들어가 고르게 나눈다(balance)
		setStyle(t, n > 1 ? { "column-count": String(n), "column-gap": P1(Math.max(0, +v.gap || 0)), "column-fill": t.style.height ? "auto" : "" } : { "column-count": "", "column-gap": "", "column-fill": "" });
	};
	const setInset = (b, v) => {
		if (!b || b === root || !Array.isArray(v) || v.length !== 4) return;
		const st = { padding: v.map((x) => P1(Math.max(0, +x || 0))).join(" ") };
		// 여백은 상자 안쪽에서 덜어 낸다 (PowerPoint 와 같다) — 안쪽 여백이 크기에 더해지는 상자(content-box)는 그린 크기 그대로 border-box 로 바꾼다
		if (css(b).boxSizing !== "border-box" && (b.style.width || b.style.height)) {
			st["box-sizing"] = "border-box";
			if (b.style.width) st.width = P(b.offsetWidth);
			if (b.style.height) st.height = P(b.offsetHeight);
		}
		setStyle(b, st);
	};

	// ── 그림 서식 ── PowerPoint 「그림 서식」 탭 (2026.12.01)
	//   자르기    CSS object-view-box: inset(위 오른쪽 아래 왼쪽) — 원본 그림에 대한 % 라 PPTX 의 srcRect 로 그대로 간다.
	//             자르기 모드(cropping)에서 손잡이는 그림 크기를 바꾸지 않고 보이는 몫만 바꾼다. 원본 전체는 흐리게 깔아 보인다
	//   수정 · 색  CSS filter: brightness(1+밝기) contrast(1+대비) saturate(채도) grayscale(1) sepia(1) blur(px). PowerPoint 의 밝기 · 대비(lum)와 셈이 달라 웹과 조금 다르게 보인다
	//              2026.12.01 : 채도(PPTX hsl sat) · 다시 칠하기 세피아(duotone) · 꾸밈 효과 흐리게(blur)를 더했다
	//   강조색으로 다시 칠하기  filter: url(#recolor-accent1-dark) — 테마 강조색 1~6(--accent · --c1~--c5) × 어둡게 · 밝게. 같은 이름의 SVG 필터를
	//              런타임이 쪽 밖에 그린다(recolorDefs · 원본에 되쓰지 않는다). PPTX 는 PowerPoint 와 같은 duotone (2026.12.02)
	//   배경 제거   앱이 원본에서 새 PNG 를 만들어 assets/ 에 두고 picFile 로 src 를 바꾼다 (PicTools.tsx · picEffects.ts).
	//              원본 data-pic-orig · 배경 제거 값 data-pic-bg 를 남겨 그림 원래대로 · 다시 고치기가 원본에서 한다 (2026.12.02)
	//   테두리 · 그림자 · 모서리 · 투명도는 도형과 같은 명령(line · shadow · radius · opacity)을 쓴다
	let cropping = null;
	const PIC_CMDS = new Set(["crop", "cropRatio", "cropShape", "picAdjust", "picRecolor", "picReset", "picFile"]);
	// 다시 칠하기 강조색 — PowerPoint 의 강조 1~6 자리에 덱 테마 색. 없으면 Office 기본 색
	const RECOLOR_VARS = ["--accent", "--c1", "--c2", "--c3", "--c4", "--c5"];
	const OFFICE_ACCENTS = ["4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"];
	const RECOLOR = /url\(\s*["']?#recolor-(accent[1-6])-(dark|light)["']?\s*\)/;
	/** 강조 n 의 색 (RRGGBB) — 변수 값이 color-mix 여도 브라우저가 푼 색 */
	const accentHex = (n) => {
		const k = RECOLOR_VARS[n - 1];
		if (!css(document.documentElement).getPropertyValue(k).trim()) return OFFICE_ACCENTS[n - 1];
		const probe = document.createElement("i");
		ui.appendChild(probe);
		probe.style.color = `var(${k})`;
		const c = color(css(probe).color);
		probe.remove();
		return c?.hex || OFFICE_ACCENTS[n - 1];
	};
	/** DrawingML 색 바꾸기 — shade · tint 는 선형 RGB 에서, satMod 는 HSL 채도에 (PowerPoint · LibreOffice 와 같은 셈) */
	const drawingColor = (hex, { shade, tint, satMod }) => {
		const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
		const gam = (l) => Math.max(0, Math.min(1, l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055));
		let [r, g, b] = [0, 2, 4].map((i) => gam(((l) => (shade != null ? l * shade : tint != null ? 1 - (1 - l) * tint : l))(lin(parseInt(hex.slice(i, i + 2), 16) / 255))));
		if (satMod != null) {
			const mx = Math.max(r, g, b), mn = Math.min(r, g, b), L = (mx + mn) / 2, d = mx - mn;
			let H = 0, S = d ? d / (1 - Math.abs(2 * L - 1)) : 0;
			if (d) H = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
			S = Math.min(1, S * satMod);
			const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs((H % 2) - 1)), m = L - C / 2;
			[r, g, b] = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][Math.floor(H) % 6].map((v) => v + m);
		}
		return [r, g, b];
	};
	/** 다시 칠하기 두 끝 색 [어두운 쪽, 밝은 쪽] (0~1) — exportPptx picParts 의 duotone 과 같은 값 */
	const recolorPair = (hex, dark) => (dark ? [drawingColor(hex, { shade: 0.45, satMod: 1.35 }), [1, 1, 1]] : [[0, 0, 0], drawingColor(hex, { tint: 0.45, satMod: 4 })]);
	/** 다시 칠하기 SVG 필터 열둘 — 밝기(PowerPoint 회색조와 같은 무게)를 두 색 사이로 옮긴다. 쪽 밖(<html> 바로 밑)에 둔다:
	 *  display:none 안의 필터는 Chromium 이 쓰지 않는다. 테마가 바뀌면(css) 다시 그린다 */
	let recolorSvg = null;
	const recolorDefs = () => {
		const fl = [];
		for (let n = 1; n <= 6; n++) for (const dark of [true, false]) {
			const [a, b] = recolorPair(accentHex(n), dark);
			const row = (c) => `${0.299 * (b[c] - a[c])} ${0.587 * (b[c] - a[c])} ${0.114 * (b[c] - a[c])} 0 ${a[c]}`;
			fl.push(`<filter id="recolor-accent${n}-${dark ? "dark" : "light"}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${row(0)} ${row(1)} ${row(2)} 0 0 0 1 0"/></filter>`);
		}
		if (!recolorSvg) {
			recolorSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			recolorSvg.setAttribute("data-deck-gen", "");
			recolorSvg.setAttribute("aria-hidden", "true");
			recolorSvg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none");
			document.documentElement.appendChild(recolorSvg);
		}
		recolorSvg.innerHTML = fl.join("");
	};
	const cropBg = document.createElement("img");
	cropBg.className = "cropbg";
	cropBg.style.display = "none";
	ui.appendChild(cropBg);
	/** 자른 몫 [위, 오른쪽, 아래, 왼쪽] — 원본에 대한 비율(0~1). px 로 적혀 있으면 원본 크기로 나눈다 */
	const cropOf = (el) => {
		const v = css(el).objectViewBox || "none";
		const m = /inset\(([^)]*)\)/.exec(v);
		if (!m) return [0, 0, 0, 0];
		const parts = m[1].trim().split(/\s+/);
		const four = [parts[0], parts[1] ?? parts[0], parts[2] ?? parts[0], parts[3] ?? parts[1] ?? parts[0]];
		return four.map((x, i) => {
			const n = parseFloat(x) || 0;
			const base = i % 2 ? el.naturalWidth : el.naturalHeight;
			return Math.max(0, Math.min(0.99, x.endsWith("%") ? n / 100 : base ? n / base : 0));
		});
	};
	const insetText = (c) => `inset(${c.map((x) => Math.round(x * 10000) / 100 + "%").join(" ")})`;
	/** 밝기 · 대비(-1~1) · 회색조 — 그 요소의 filter 에서 읽는다 */
	const picFx = (el) => {
		const f = css(el).filter || "";
		const g = (n, d) => { const m = new RegExp(n + "\\(([\\d.]+)\\)").exec(f); return m ? parseFloat(m[1]) : d; };
		const bl = /blur\(([\d.]+)px\)/.exec(f);
		return {
			bright: Math.round((g("brightness", 1) - 1) * 100) / 100, contrast: Math.round((g("contrast", 1) - 1) * 100) / 100, gray: g("grayscale", 0) >= 0.5,
			sat: Math.round(g("saturate", 1) * 100) / 100, sepia: g("sepia", 0) >= 0.5, blur: bl ? parseFloat(bl[1]) : 0,
			recolor: (() => { const m = RECOLOR.exec(f); return m ? `${m[1]}-${m[2]}` : null; })(),
		};
	};
	const fxText = (x) => [
		x.bright ? `brightness(${Math.round((1 + x.bright) * 100) / 100})` : "", x.contrast ? `contrast(${Math.round((1 + x.contrast) * 100) / 100})` : "",
		x.sat != null && Math.abs(x.sat - 1) > 0.001 ? `saturate(${Math.round(x.sat * 100) / 100})` : "",
		x.gray ? "grayscale(1)" : "", x.sepia ? "sepia(1)" : "", x.recolor ? `url(#recolor-${x.recolor})` : "", x.blur ? `blur(${Math.round(x.blur * 10) / 10}px)` : "",
	].filter(Boolean).join(" ");
	/** 자르기 손잡이 끌기 — 그림이 놓인 자리 · 배율은 그대로 두고 끄는 변만 옮기며 그만큼 자른 몫을 바꾼다 (PowerPoint 자르기와 같다) */
	const cropMove = (sz, dx, dy) => {
		const [t0, r0, b0, l0] = sz.crop, d = sz.dir;
		// 원본 전체가 지금 배율로 그려질 크기
		const W = sz.w / Math.max(0.01, 1 - l0 - r0), H = sz.h / Math.max(0.01, 1 - t0 - b0);
		let x = sz.l, y = sz.t, w = sz.w, h = sz.h, [t, r, b, l] = sz.crop;
		const MIN = 8;
		if (d.includes("e")) { w = Math.max(MIN, Math.min(sz.w + dx, (1 - l0) * W)); r = 1 - l0 - w / W; }
		if (d.includes("w")) { const m = Math.max(-l0 * W, Math.min(dx, sz.w - MIN)); x = sz.l + m; w = sz.w - m; l = l0 + m / W; }
		if (d.includes("s")) { h = Math.max(MIN, Math.min(sz.h + dy, (1 - t0) * H)); b = 1 - t0 - h / H; }
		if (d.includes("n")) { const m = Math.max(-t0 * H, Math.min(dy, sz.h - MIN)); y = sz.t + m; h = sz.h - m; t = t0 + m / H; }
		const st = sz.el.style;
		st.width = P(w); st.height = P(h);
		sz.props.add("width"); sz.props.add("height");
		if (x !== sz.l) { st.left = P(x); sz.props.add("left"); }
		if (y !== sz.t) { st.top = P(y); sz.props.add("top"); }
		st.objectViewBox = insetText([t, r, b, l].map((v) => Math.max(0, v)));
	};
	/** 자르는 중 — 손잡이를 검게, 원본 전체를 흐리게 그 자리에 */
	const placeCrop = () => {
		const on = mode === "edit" && cropping && cropping === sel && cropping.isConnected;
		ui.classList.toggle("crop", !!on);
		if (!on) { cropBg.style.display = "none"; return; }
		const r = cropping.getBoundingClientRect(), [t, rr, b, l] = cropOf(cropping);
		const W = r.width / Math.max(0.01, 1 - l - rr), H = r.height / Math.max(0.01, 1 - t - b);
		if (cropBg.src !== cropping.currentSrc) cropBg.src = cropping.currentSrc || cropping.src;
		Object.assign(cropBg.style, { display: "", left: r.left - l * W + "px", top: r.top - t * H + "px", width: W + "px", height: H + "px", filter: css(cropping).filter });
	};
	const picCmd = (cmd, v, el) => {
		const nw = el.naturalWidth || el.offsetWidth, nh = el.naturalHeight || el.offsetHeight;
		if (cmd === "crop") { cropping = v ? el : null; placeHandles(); announce(); return; }
		if (cmd === "cropRatio") {
			// 가로 세로 비율로 자르기 — 원본 가운데에서 그 비율로 가장 크게. 너비는 두고 높이를 맞춘다 (가운데는 그대로)
			const R = +v, src = nw / nh;
			if (!(R > 0)) return;
			const c = src > R ? [0, (1 - R / src) / 2, 0, (1 - R / src) / 2] : [(1 - src / R) / 2, 0, (1 - src / R) / 2, 0];
			const w = el.offsetWidth, h0 = el.offsetHeight, h = w / R;
			const st = { "object-view-box": insetText(c), height: P(h) };
			if (movable(el)) st.top = P(posOf(el).t + (h0 - h) / 2);
			cropping = el;
			return setStyle(el, st);
		}
		if (cmd === "cropShape") {
			// 도형에 맞춰 자르기 — 사각형 · 타원 · 둥근 사각형(PowerPoint 기본 모서리 16.7%)
			const r = v === "ellipse" ? "50%" : v === "roundRect" ? P(Math.min(el.offsetWidth, el.offsetHeight) * 0.16667) : "";
			return setStyle(el, { "border-radius": r });
		}
		if (cmd === "picAdjust") return setStyle(el, { filter: fxText({ ...picFx(el), ...v }) });
		// 다시 칠하기 — 원래 색 · 회색조 · 세피아 · 강조 n 어둡게/밝게 (PowerPoint 「색 › 다시 칠하기」). 하나만 고른다. 채도는 그대로 둔다
		if (cmd === "picRecolor") {
			const rc = /^accent[1-6]-(dark|light)$/.test(v) ? v : null;
			if (rc) recolorDefs();
			return setStyle(el, { filter: fxText({ ...picFx(el), gray: v === "gray", sepia: v === "sepia", recolor: rc }) });
		}
		// 배경 제거: 앱이 만든 그림으로 바꾼다. 값이 null 인 속성은 걷는다 (원본으로 돌아가면 둘 다 null).
		// data-pic-fx 는 꾸밈 효과를 뺀 뒤(2026.12.04) 옛 덱에 남은 것을 걷기만 한다
		if (cmd === "picFile") {
			const attrs = { src: v.src, "data-pic-orig": v.orig ?? null, "data-pic-bg": v.bg ?? null, "data-pic-fx": null };
			for (const [k, x] of Object.entries(attrs)) if (x == null) el.removeAttribute(k); else el.setAttribute(k, x);
			return together(() => { post({ t: "attr", path: pathOf(el), attrs }); later = sel || el; });
		}
		if (cmd === "picReset") {
			// 그림 원래대로: 서식을 모두 걷고 원본 비율로 (너비는 둔다). 배경 제거(옛 덱은 꾸밈 효과)로 바꾼 그림이면 원본 그림으로
			cropping = null;
			return together(() => {
				const orig = el.getAttribute("data-pic-orig");
				if (orig) picCmd("picFile", { src: orig }, el);
				setStyle(el, { filter: "", "object-view-box": "", "border-radius": "", "box-shadow": "", opacity: "", border: "", height: P(el.offsetWidth * nh / nw) });
			});
		}
	};
	/** 내보내기 — 그림의 서식을 PowerPoint 그림 서식으로 옮길 수 있으면 원본 그림 + 서식. 아니면 null (전처럼 굽는다).
	 *  옮기는 것: 자르기(object-view-box · object-fit: cover) · 밝기 · 대비 · 회색조 · 투명도 · 네 변이 같은 테두리 · 같은 모서리(둥근 사각형 · 타원) · 바깥 그림자 하나 */
	const picItem = async (el, s, r, op) => {
		if (s.transform !== "none" || s.clipPath !== "none" || (s.maskImage && s.maskImage !== "none") || s.mixBlendMode !== "normal" || s.writingMode !== "horizontal-tb") return null;
		if (s.filter !== "none" && !/^(\s*((brightness|contrast|grayscale|saturate|sepia)\([\d.]+\)|blur\([\d.]+px\)|url\(\s*["']?#recolor-accent[1-6]-(dark|light)["']?\s*\)))+\s*$/.test(s.filter)) return null;
		if (!["fill", "cover", "contain"].includes(s.objectFit)) return null;
		if (["Top", "Right", "Bottom", "Left"].some((k) => parseFloat(s["padding" + k]))) return null;
		const nw = el.naturalWidth, nh = el.naturalHeight;
		if (!nw || !nh) return null;
		const sides = ["Top", "Right", "Bottom", "Left"].map((k) => [parseFloat(s["border" + k + "Width"]) || 0, s["border" + k + "Style"], s["border" + k + "Color"]].join("|"));
		if (new Set(sides).size > 1) return null;
		const bw = parseFloat(s.borderTopWidth) || 0, on = bw > 0 && s.borderTopStyle !== "none";
		// contain 은 그림이 실제로 그려진 자리만 원본 그림으로 넣는다 (테두리 · 둥근 모서리 · 그림자는 칸 전체에 걸리므로 굽는다).
		// 빈 여백까지 한 장으로 구우면 PowerPoint 가 그림 가장자리에 가는 선을 그렸다
		if (s.objectFit === "contain") {
			if (on || parseFloat(s.borderTopLeftRadius) || s.boxShadow !== "none") return null;
			const k = Math.min(r.w / nw, r.h / nh), w = nw * k, h = nh * k;
			const [px, py] = s.objectPosition.split(/\s+/).map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : 0.5));
			r = { x: r.x + (r.w - w) * px, y: r.y + (r.h - h) * (py ?? 0.5), w, h };
		}
		if (on && !["solid", "dashed", "dotted"].includes(s.borderTopStyle)) return null;
		const rad = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
		if (new Set(rad).size > 1 || rad[0].trim().includes(" ")) return null;
		if (s.boxShadow !== "none" && !simpleShadow(s)) return null;
		let data = await toData(el.currentSrc || el.src);
		// PowerPoint 2019 앞 판은 WebP 를 못 연다 — contain 으로 놓은 WebP 는 PNG 로 바꿔 넣는다
		if (s.objectFit === "contain" && /^data:image\/webp[;,]/i.test(data || "")) {
			const img = new Image();
			img.src = data;
			await img.decode();
			const cv = document.createElement("canvas");
			cv.width = nw; cv.height = nh;
			cv.getContext("2d").drawImage(img, 0, 0);
			data = cv.toDataURL("image/png");
		}
		if (!/^data:image\/(png|jpe?g|gif)[;,]/i.test(data || "")) return null;
		// 채도 · 흐리게는 그림 픽셀에 입혀 넘긴다 — PowerPoint 에서 같은 효과를 서식으로 다는 꼴이 결과 그림을 본 그림으로 둬야 해서다 (exportPptx.ts picParts).
		// 원본 크기에서 입히므로 흐리게 반지름은 원본 대 화면 배율만큼 키운다. 나머지(자르기 · 밝기 · 대비 · 색 · 테두리)는 그대로 PowerPoint 서식이다
		const fx0 = picFx(el);
		if (Math.abs(fx0.sat - 1) > 0.001 || fx0.blur > 0) {
			const img = new Image();
			img.src = data;
			await img.decode();
			const cv = document.createElement("canvas");
			cv.width = nw; cv.height = nh;
			const g = cv.getContext("2d");
			const k = nw / Math.max(1, r.w);
			g.filter = [Math.abs(fx0.sat - 1) > 0.001 ? `saturate(${fx0.sat})` : "", fx0.blur ? `blur(${fx0.blur * k}px)` : ""].filter(Boolean).join(" ");
			g.drawImage(img, 0, 0, nw, nh);
			data = cv.toDataURL("image/png");
		}
		// 자른 몫 [위, 오른쪽, 아래, 왼쪽] — object-fit: cover 면 그림 칸 비율에 맞춰 object-position 쪽으로 더 자른다
		let [t, rr, b, l] = cropOf(el);
		if (s.objectFit === "cover") {
			const cw = Math.max(1, r.w - 2 * (on ? bw : 0)), ch = Math.max(1, r.h - 2 * (on ? bw : 0));
			const sw = nw * (1 - l - rr), sh = nh * (1 - t - b);
			const pos = s.objectPosition.split(/\s+/).map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : 0.5));
			if (sw / sh > cw / ch) { const ex = (sw - sh * (cw / ch)) / nw; l += ex * pos[0]; rr += ex * (1 - pos[0]); }
			else { const ex = (sh - sw * (ch / cw)) / nh; t += ex * (pos[1] ?? 0.5); b += ex * (1 - (pos[1] ?? 0.5)); }
		}
		const fx = picFx(el), lc = on ? color(s.borderTopColor) : null;
		return {
			type: "image", x: r.x, y: r.y, w: r.w, h: r.h, data, alt: el.getAttribute("alt") || "", tag: "img",
			pic: {
				crop: [t, rr, b, l], bright: fx.bright, contrast: fx.contrast, gray: fx.gray, sepia: fx.sepia, alpha: op,
				// 강조색으로 다시 칠하기 — 그 강조색 값과 어둡게 · 밝게 (exportPptx picParts 가 PowerPoint duotone 으로)
				recolor: fx.recolor ? { hex: accentHex(+fx.recolor[6]), dark: fx.recolor.endsWith("dark") } : null,
				line: lc ? { hex: lc.hex, alpha: lc.alpha, w: bw, dash: s.borderTopStyle } : null,
				radius: parseFloat(rad[0]) || 0, round: rad[0].includes("%") && parseFloat(rad[0]) >= 50, shadow: simpleShadow(s),
			},
		};
	};
	// ── 차트 ── PowerPoint 「삽입 › 차트」 (2026.12.01). 값은 차트 상자의 data-chart 속성(JSON) 하나에 있고, 그림은 여기서 그 값으로 그린다.
	//   꼴은 앱의 chart.ts chartOf 와 같다 — 한쪽을 고치면 다른 쪽도
	//   그린 SVG 는 data-deck-gen 을 달아 원본에 되쓰지 않는다(clean) — HTML 에 그림이 남으면 Claude 가 값만 고쳤을 때 그림과 어긋난다
	//   명령    chart {insert: 종류} 쪽 가운데에 예제 차트 · {spec} 고른 차트의 값 · 종류 · 제목 · 범례를 바꾼다
	//   뽑기    extract 가 차트 상자를 굽지 않고 chart 항목(값 + 테마 색 · 글꼴)으로 넘긴다 — 내보내면 PowerPoint 차트가 된다
	//   2026.12.02 축 최소 · 최대 · 주 단위 · 차트 스타일(배경 · 테두리 · 막대 간격) · 추세선 · 오차 막대도 그린다. 셈은 chart.ts 와 같다
	const CHART_TYPES = ["col", "bar", "line", "pie", "area", "doughnut", "scatter"];
	const canStack = (t) => t === "col" || t === "bar" || t === "area";
	const isRound = (t) => t === "pie" || t === "doughnut";
	const chartOf = (el) => {
		let j;
		try { j = JSON.parse(el?.getAttribute?.("data-chart") || ""); } catch { return null; }
		if (!j || typeof j !== "object") return null;
		const cats = Array.isArray(j.cats) ? j.cats.slice(0, 50).map((c) => String(c ?? "")) : [];
		const series = (Array.isArray(j.series) ? j.series : []).slice(0, 12).filter((s) => s && typeof s === "object")
			.map((s, i) => ({ name: String(s.name ?? `계열 ${i + 1}`), values: cats.map((_, k) => { const v = Number(Array.isArray(s.values) ? s.values[k] : 0); return Number.isFinite(v) ? v : 0; }) }));
		if (!cats.length || !series.length) return null;
		const type = CHART_TYPES.includes(j.type) ? j.type : "col";
		const pick = (v, ok, d) => (ok.includes(v) ? v : d);
		return {
			type, title: typeof j.title === "string" ? j.title : "", legend: j.legend !== false, labels: j.labels === true, cats, series,
			stack: canStack(type) ? pick(j.stack, ["none", "stacked", "percent"], "none") : "none",
			combo: type === "col" && series.length > 1 && j.combo === true,
			legendPos: pick(j.legendPos, ["b", "t", "r", "l"], "b"), labelPos: pick(j.labelPos, ["auto", "out", "in", "ctr"], "auto"),
			grid: j.grid !== false, catTitle: typeof j.catTitle === "string" ? j.catTitle : "", valTitle: typeof j.valTitle === "string" ? j.valTitle : "",
			palette: pick(j.palette, ["theme", "mono", "gray"], "theme"),
			colors: Array.isArray(j.colors) ? j.colors.slice(0, 50).map((c) => (typeof c === "string" && /^#?[0-9a-f]{6}$/i.test(c) ? (c.startsWith("#") ? c : "#" + c).toLowerCase() : null)) : [],
			// 2026.12.02 축 최소 · 최대 · 주 단위 · 차트 스타일 · 추세선 · 오차 막대 (chart.ts chartOf 와 같은 규칙)
			valMin: numOr(j.valMin), valMax: numOr(j.valMax) !== null && (numOr(j.valMin) === null || j.valMin < j.valMax) ? j.valMax : null,
			valUnit: numOr(j.valUnit) !== null && j.valUnit > 0 ? j.valUnit : null,
			style: Number.isInteger(j.style) && j.style >= 1 && j.style <= 7 ? j.style : 1,
			gap: Number.isInteger(j.gap) && j.gap >= 0 && j.gap <= 500 ? j.gap : null,
			bg: pick(j.bg, ["none", "soft", "dark"], "none"), border: j.border === true,
			trend: pick(j.trend, ["none", ...TRENDS], "none"),
			trendSer: Number.isInteger(j.trendSer) && j.trendSer >= 0 && j.trendSer < series.length ? j.trendSer : -1,
			err: pick(j.err, ["none", "stdErr", "percent", "stdDev", "fixed"], "none"),
			errVal: numOr(j.errVal) !== null && j.errVal > 0 ? j.errVal : null,
		};
	};
	const numOr = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
	const TRENDS = ["linear", "exp", "log", "poly", "power", "movingAvg"];
	const TREND_NAME = { linear: ["선형", "Linear"], exp: ["지수", "Expon."], log: ["로그", "Log."], poly: ["다항식", "Poly."], power: ["거듭제곱", "Power"], movingAvg: ["2 구간 이동 평균", "2 per. Mov. Avg."] };
	/** 추세선을 그릴 계열 번호 — 누적 · 원형에는 없다 (chart.ts trendSeries) */
	const trendSeries = (spec) => (spec.trend === "none" || isRound(spec.type) || spec.stack !== "none" ? [] : spec.trendSer >= 0 ? [spec.trendSer] : spec.series.map((_, i) => i));
	/** 범례에 나오는 추세선 이름 — 한글 차트는 PowerPoint 한국어판 이름 (chart.ts trendName) */
	const trendName = (spec, si) => {
		const ko = /[가-힣]/.test(spec.cats.join("") + spec.series.map((s) => s.name).join("") + spec.title);
		return `${TREND_NAME[spec.trend][ko ? 0 : 1]} (${spec.series[si]?.name ?? ""})`;
	};
	/** 추세선 식 · 오차 막대 크기 — chart.ts trendFit · errSizes 와 같은 셈 (시험은 그쪽에 있다). 한쪽을 고치면 다른 쪽도 */
	const trendFit = (xs, ys, type) => {
		const n = Math.min(xs.length, ys.length);
		if (type === "none" || n < 2) return null;
		if (type === "movingAvg") return { pts: xs.slice(1, n).map((x, i) => [x, (ys[i] + ys[i + 1]) / 2]) };
		const line = (X, Y) => {
			const mx = X.reduce((a, b) => a + b, 0) / n, my = Y.reduce((a, b) => a + b, 0) / n;
			const sxx = X.reduce((a, x) => a + (x - mx) ** 2, 0), sxy = X.reduce((a, x, i) => a + (x - mx) * (Y[i] - my), 0);
			if (!sxx) return null;
			const b = sxy / sxx;
			return { a: my - b * mx, b };
		};
		const X = xs.slice(0, n), Y = ys.slice(0, n);
		if (type === "linear") { const l = line(X, Y); return l && { f: (x) => l.a + l.b * x }; }
		if (type === "exp") { if (Y.some((y) => y <= 0)) return null; const l = line(X, Y.map(Math.log)); return l && { f: (x) => Math.exp(l.a + l.b * x) }; }
		if (type === "log") { if (X.some((x) => x <= 0)) return null; const l = line(X.map(Math.log), Y); return l && { f: (x) => l.a + l.b * Math.log(x) }; }
		if (type === "power") { if (X.some((x) => x <= 0) || Y.some((y) => y <= 0)) return null; const l = line(X.map(Math.log), Y.map(Math.log)); return l && { f: (x) => Math.exp(l.a) * x ** l.b }; }
		if (n < 3) return null;
		const S = (p) => X.reduce((a, x) => a + x ** p, 0), T = (p) => X.reduce((a, x, i) => a + x ** p * Y[i], 0);
		const m = [[n, S(1), S(2)], [S(1), S(2), S(3)], [S(2), S(3), S(4)]], r = [T(0), T(1), T(2)];
		const det = (q) => q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0]);
		const d = det(m);
		if (Math.abs(d) < 1e-12) return null;
		const [c0, c1, c2] = [0, 1, 2].map((j) => det(m.map((row, i) => row.map((v, k) => (k === j ? r[i] : v)))) / d);
		return { f: (x) => c0 + c1 * x + c2 * x * x };
	};
	const ERR_DEFAULT = { stdErr: 0, percent: 5, stdDev: 1, fixed: 1 };
	const errSizes = (ys, type, val) => {
		const n = ys.length;
		if (type === "none" || !n) return null;
		const v = val ?? ERR_DEFAULT[type];
		if (type === "percent") return { at: null, size: ys.map((y) => (Math.abs(y) * v) / 100) };
		if (type === "fixed") return { at: null, size: ys.map(() => Math.abs(v)) };
		if (n < 2) return { at: null, size: ys.map(() => 0) };
		const mean = ys.reduce((a, b) => a + b, 0) / n;
		const sd = Math.sqrt(ys.reduce((a, y) => a + (y - mean) ** 2, 0) / (n - 1));
		if (type === "stdErr") return { at: null, size: ys.map(() => sd / Math.sqrt(n)) };
		return { at: mean, size: ys.map(() => sd * Math.abs(v)) };
	};
	/** 차트 상자 또는 그 안 — 고른 것에서 차트를 찾는다 */
	const chartBox = (el) => (el && el.closest ? el.closest("[data-chart]") : null);
	/** 두 색 섞기 (hex 6자리) — 색 변경의 단색 · 회색 차례를 만든다 */
	const blendHex = (a, b, t) => {
		const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
		return [0, 2, 4].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, "0")).join("").toUpperCase();
	};
	/** 테마 색 · 글꼴 — 강조색 다음 테마 색 여섯 (theme.css --accent · --c1…--c6). 변수 값이 color-mix 여도 브라우저가 푼 색을 읽는다.
	 *  spec 을 주면 colors 는 계열(원형은 조각) 차례로 푼 색이다: 직접 고른 계열 색 → 색 변경(테마 · 단색 · 회색). 내보내기도 이 색을 그대로 쓴다 */
	const chartLook = (el, spec) => {
		const probe = document.createElement("i");
		ui.appendChild(probe);
		const read = (v) => { probe.style.color = ""; probe.style.color = v; return color(css(probe).color)?.hex || null; };
		const theme = [...new Set(["--accent", "--c1", "--c2", "--c3", "--c4", "--c5", "--c6"].map((k) => (css(document.documentElement).getPropertyValue(k).trim() ? read(`var(${k})`) : null)).filter(Boolean))];
		const line = (css(document.documentElement).getPropertyValue("--line").trim() && read("var(--line)")) || "D9D9D9";
		const soft = (css(document.documentElement).getPropertyValue("--soft").trim() && read("var(--soft)")) || "F2F2F2";
		const paper = (css(document.documentElement).getPropertyValue("--paper").trim() && read("var(--paper)")) || "FFFFFF";
		probe.remove();
		const s = css(el);
		const base = theme.length ? theme : ["4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"];
		let colors = base;
		if (spec) {
			const n = Math.max(1, isRound(spec.type) ? spec.cats.length : spec.series.length);
			colors = Array.from({ length: n }, (_, i) => {
				const own = spec.colors?.[i];
				if (own) return own.replace("#", "").toUpperCase();
				if (spec.palette === "mono") return blendHex(base[0], "FFFFFF", n > 1 ? (0.65 * i) / (n - 1) : 0);
				if (spec.palette === "gray") return blendHex("404040", "FFFFFF", n > 1 ? (0.7 * i) / (n - 1) : 0);
				return base[i % base.length];
			});
		}
		const ink = color(s.color)?.hex || "333333";
		// 차트 스타일의 배경 · 테두리 — 어두운 바탕은 글자 색을 바탕으로 쓰고 글 · 눈금선을 종이 색 쪽으로 뒤집는다 (내보내기도 이 색을 그대로 쓴다)
		const dark = spec?.bg === "dark";
		return {
			colors, font: s.fontFamily.split(",")[0].replace(/["']/g, "").trim(), ink: dark ? paper : ink, line: dark ? blendHex(ink, paper, 0.3) : line,
			size: parseFloat(s.fontSize) || 14,
			bg: dark ? ink : spec?.bg === "soft" ? soft : "", edge: spec?.border ? (dark ? blendHex(ink, paper, 0.3) : line) : "",
		};
	};
	const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	const num = (v) => String(Math.round(v * 100) / 100);
	/** 눈금 — 0 을 품고 다섯 칸 안팎의 보기 좋은 걸음 (1 · 2 · 5 × 10ⁿ). zero 가 false 면 0 을 품지 않는다 (분산형 X 축) */
	const ticks = (lo, hi, zero = true) => {
		if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
		if (hi === lo) hi = lo + 1;
		const raw = (hi - lo) / 5, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((m) => m * mag).find((x) => x >= raw);
		const out = [];
		for (let v = Math.floor(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
		if (out[out.length - 1] < hi) out.push(out[out.length - 1] + step);
		return out;
	};
	const drawn = new WeakMap();
	/** 자르기 틀(clipPath) id — 한 쪽에 차트가 여럿이어도 겹치지 않게 */
	let chartSeq = 0;
	/** 차트 상자 안에 SVG 를 그린다 — 값 · 크기가 그대로면 다시 그리지 않는다 */
	const drawChart = (el, force) => {
		const spec = chartOf(el);
		const w = el.clientWidth, h = el.clientHeight;
		const key = (el.getAttribute("data-chart") || "") + "|" + w + "x" + h;
		const old = el.querySelector(":scope > [data-deck-gen]");
		if (!force && old && drawn.get(el) === key) return;
		drawn.set(el, key);
		old?.remove();
		if (!spec || w < 20 || h < 20) return;
		const L = chartLook(el, spec), fs = L.size, ink = "#" + L.ink, grid = "#" + L.line;
		const col = (i) => "#" + L.colors[i % L.colors.length];
		const round = isRound(spec.type);
		const out = [];
		// 차트 영역 배경 · 테두리 (차트 스타일)
		if (L.bg || L.edge) out.push(`<rect x=".5" y=".5" width="${num(w - 1)}" height="${num(h - 1)}" fill="${L.bg ? "#" + L.bg : "none"}"${L.edge ? ` stroke="#${L.edge}"` : ""}/>`);
		const text = (x, y, t, a = "middle", extra = "", fill = ink) => out.push(`<text x="${num(x)}" y="${num(y)}" text-anchor="${a}" dominant-baseline="central" fill="${fill}" ${extra}>${esc(t)}</text>`);
		let top = 6, bottom = h - 6, left = 6, right = w - 6;
		if (spec.title) { text(w / 2, top + fs * 0.8, spec.title, "middle", `font-size="${num(fs * 1.4)}"`); top += fs * 1.9; }
		const trends = trendSeries(spec);
		// 범례 — 아래 · 위는 가로 한 줄 가운데, 왼쪽 · 오른쪽은 세로 목록 가운데 (PowerPoint 범례 위치). 원형 · 도넛형은 항목 · 나머지는 계열.
		// 추세선은 계열 다음에 점선으로 (PowerPoint 범례도 「선형 (계열 1)」 을 더한다)
		if (spec.legend) {
			const names = [...(round ? spec.cats : spec.series.map((s) => s.name)), ...trends.map((si) => trendName(spec, si))];
			const nk = round ? spec.cats.length : spec.series.length;
			const key = (x, y, i) => out.push(i < nk ? `<rect x="${num(x)}" y="${num(y - fs * 0.35)}" width="${num(fs * 0.7)}" height="${num(fs * 0.7)}" fill="${col(i)}"/>`
				: `<line x1="${num(x - fs * 0.3)}" y1="${num(y)}" x2="${num(x + fs * 0.8)}" y2="${num(y)}" stroke="${col(trends[i - nk])}" stroke-width="2" stroke-dasharray="2 2"/>`);
			if (spec.legendPos === "b" || spec.legendPos === "t") {
				const widths = names.map((n) => fs * 1.2 + n.length * fs * 0.62 + fs);
				let x = (w - widths.reduce((a, b) => a + b, 0)) / 2;
				const y = spec.legendPos === "b" ? bottom - fs * 0.7 : top + fs * 0.7;
				names.forEach((n, i) => { key(x, y, i); text(x + fs * 0.95, y, n, "start"); x += widths[i]; });
				if (spec.legendPos === "b") bottom -= fs * 1.8; else top += fs * 1.8;
			} else {
				const lw = Math.max(...names.map((n) => n.length)) * fs * 0.62 + fs * 2;
				const x = spec.legendPos === "r" ? right - lw + fs * 0.4 : left + fs * 0.2;
				let y = (top + bottom) / 2 - ((names.length - 1) * fs * 1.5) / 2;
				names.forEach((n, i) => { key(x, y, i); text(x + fs * 0.95, y, n, "start"); y += fs * 1.5; });
				if (spec.legendPos === "r") right -= lw; else left += lw;
			}
		}
		if (round) {
			const vals = spec.series[0].values.map((v) => Math.max(0, v)), sum = vals.reduce((a, b) => a + b, 0) || 1;
			const cx = (left + right) / 2, cy = (top + bottom) / 2, r = Math.max(4, Math.min(right - left - 10, bottom - top) / 2);
			// 도넛형은 구멍 크기 50% (PowerPoint 기본)
			const ri = spec.type === "doughnut" ? r * 0.5 : 0;
			// 12시에서 시계 방향 (PowerPoint 기본 첫 조각 각도 0°)
			let a0 = -Math.PI / 2;
			vals.forEach((v, i) => {
				const a1 = a0 + (v / sum) * Math.PI * 2;
				const p = (a, rr) => `${num(cx + rr * Math.cos(a))} ${num(cy + rr * Math.sin(a))}`;
				const big = a1 - a0 > Math.PI ? 1 : 0;
				if (v >= sum) out.push(ri ? `<path d="M${p(0, r)}A${num(r)} ${num(r)} 0 1 1 ${p(Math.PI, r)}A${num(r)} ${num(r)} 0 1 1 ${p(0, r)}ZM${p(0, ri)}A${num(ri)} ${num(ri)} 0 1 0 ${p(Math.PI, ri)}A${num(ri)} ${num(ri)} 0 1 0 ${p(0, ri)}Z" fill="${col(i)}" fill-rule="evenodd"/>` : `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" fill="${col(i)}"/>`);
				else if (ri) out.push(`<path d="M${p(a0, r)}A${num(r)} ${num(r)} 0 ${big} 1 ${p(a1, r)}L${p(a1, ri)}A${num(ri)} ${num(ri)} 0 ${big} 0 ${p(a0, ri)}Z" fill="${col(i)}" stroke="#fff" stroke-width="1"/>`);
				else out.push(`<path d="M${num(cx)} ${num(cy)}L${p(a0, r)}A${num(r)} ${num(r)} 0 ${big} 1 ${p(a1, r)}Z" fill="${col(i)}" stroke="#fff" stroke-width="1"/>`);
				if (spec.labels && v > 0) { const m = (a0 + a1) / 2, rr = ri ? (r + ri) / 2 : r * 0.65; text(cx + rr * Math.cos(m), cy + rr * Math.sin(m), num(v), "middle", "", "#fff"); }
				a0 = a1;
			});
		} else {
			const horiz = spec.type === "bar", scatter = spec.type === "scatter", pct = spec.stack === "percent", stacked = spec.stack !== "none";
			// 콤보 — 마지막 계열은 보조 축 꺾은선. 나머지가 주 축 막대
			const main = spec.combo ? spec.series.slice(0, -1) : spec.series, side = spec.combo ? spec.series[spec.series.length - 1] : null;
			// 누적 — 항목마다 앞 계열들 위(음수는 아래)에 쌓는다. 100% 누적은 항목 합(절댓값)을 100 으로
			const n = spec.cats.length;
			const tot = spec.cats.map((_, k) => main.reduce((a, s) => a + Math.abs(s.values[k]), 0) || 1);
			const val = (s, k) => (pct ? (s.values[k] / tot[k]) * 100 : s.values[k]);
			const base = main.map(() => new Array(n).fill(0));
			if (stacked) {
				const pos = new Array(n).fill(0), neg = new Array(n).fill(0);
				main.forEach((s, si) => s.values.forEach((_, k) => { const v = val(s, k); base[si][k] = v >= 0 ? pos[k] : neg[k]; if (v >= 0) pos[k] += v; else neg[k] += v; }));
			}
			// 오차 막대 — 계열마다 크기 · 가운데 (표준 편차는 계열 평균). 100% 누적에는 그리지 않는다.
			// 누적은 쌓은 값(그 조각의 끝)으로 센다 — 2026.12.02 PowerPoint 실측: 크기 · 평균 모두 쌓은 값 기준이었다
			const cum = main.map((s, si) => s.values.map((_, k) => (stacked ? base[si][k] : 0) + val(s, k)));
			const errOf = (ys) => (spec.err !== "none" && !pct ? errSizes(ys, spec.err, spec.errVal) : null);
			const E = cum.map(errOf), E2 = side ? errOf(side.values) : null;
			const ectr = (si, k) => E[si].at ?? cum[si][k];
			// 자동 축은 오차 막대 끝까지 품는다 (PowerPoint 와 같다 — 추세선은 품지 않는다)
			const ends = main.flatMap((s, si) => (E[si] ? s.values.flatMap((_, k) => [ectr(si, k) - E[si].size[k], ectr(si, k) + E[si].size[k]]) : []));
			const all = (stacked ? main.flatMap((s, si) => s.values.map((_, k) => base[si][k] + val(s, k))).concat(0) : main.flatMap((s) => s.values)).concat(ends);
			const auto = pct ? ticks(Math.min(0, ...all), 100) : ticks(Math.min(...all), Math.max(...all));
			// 축 최소 · 최대 · 주 단위 (PowerPoint 「축 서식 › 경계 · 단위」). 비운 칸은 자동. 100% 누적은 쓰지 않는다
			const fixed = !pct && (spec.valMin !== null || spec.valMax !== null || spec.valUnit !== null);
			let tk = auto, lo = auto[0], hi = auto[auto.length - 1];
			if (fixed) {
				lo = spec.valMin ?? (spec.valMax !== null && spec.valMax <= lo ? spec.valMax - (auto[1] - auto[0]) * 5 : lo);
				hi = spec.valMax ?? (hi > lo ? hi : lo + (auto[1] - auto[0]) * 5);
				const nice = ticks(lo, hi, false);
				let step = spec.valUnit ?? (spec.valMin === null && spec.valMax === null ? auto[1] - auto[0] : nice[1] - nice[0]);
				// 눈금이 너무 촘촘하면(단위가 범위에 비해 아주 작으면) 자동 단위로 — 눈금 글이 겹쳐 읽을 수 없다
				if ((hi - lo) / step > 100) step = nice[1] - nice[0];
				tk = [];
				for (let v = lo; v <= hi + step * 1e-9; v += step) tk.push(Math.round(v / step * 1e6) / 1e6 * step);
			}
			const sideEnds = E2 ? side.values.flatMap((v, k) => [(E2.at ?? v) - E2.size[k], (E2.at ?? v) + E2.size[k]]) : [];
			const tk2 = side ? ticks(Math.min(...side.values, ...sideEnds), Math.max(...side.values, ...sideEnds)) : null;
			const xs = scatter ? spec.cats.map((c) => Number(c) || 0) : null;
			// 분산형 X 축도 0 부터 — PowerPoint 자동 축과 같다 (점이 왼쪽 끝에 붙지 않는다)
			const tkx = scatter ? ticks(Math.min(...xs), Math.max(...xs)) : null;
			const lab = (v) => num(v) + (pct ? "%" : "");
			// 값 축 글 너비 · 항목 축 글 높이 · 축 제목만큼 비운다
			const vw = Math.max(...tk.map((v) => lab(v).length)) * fs * 0.62 + 8;
			const vw2 = tk2 ? Math.max(...tk2.map((v) => num(v).length)) * fs * 0.62 + 8 : 0;
			const cw = horiz ? Math.max(...spec.cats.map((c) => c.length)) * fs * 0.9 + 10 : vw;
			const tv = spec.valTitle ? fs * 1.6 : 0, tc = spec.catTitle ? fs * 1.6 : 0;
			const x0 = left + 2 + cw + (horiz ? 0 : tv), x1 = right - 6 - vw2, y0 = top + fs * 0.6, y1 = bottom - (horiz ? fs * 1.6 : fs * 1.7) - (horiz ? tv : tc);
			if (spec.valTitle) { if (horiz) text((x0 + x1) / 2, bottom - fs * 0.7, spec.valTitle); else text(left + fs * 0.7, (y0 + y1) / 2, spec.valTitle, "middle", `transform="rotate(-90 ${num(left + fs * 0.7)} ${num((y0 + y1) / 2)})"`); }
			if (spec.catTitle) { if (horiz) text(left + fs * 0.7, (y0 + y1) / 2, spec.catTitle, "middle", `transform="rotate(-90 ${num(left + fs * 0.7)} ${num((y0 + y1) / 2)})"`); else text((x0 + x1) / 2, bottom - fs * 0.7, spec.catTitle); }
			const band = (horiz ? y1 - y0 : x1 - x0) / n;
			// 값 → 자리 (세로 막대 · 꺾은선 · 영역 · 분산형은 y, 가로 막대는 x)
			const at = (v) => (horiz ? x0 + ((v - lo) / (hi - lo)) * (x1 - x0) : y1 - ((v - lo) / (hi - lo)) * (y1 - y0));
			const at2 = tk2 ? (v) => y1 - ((v - tk2[0]) / (tk2[tk2.length - 1] - tk2[0])) * (y1 - y0) : null;
			const atx = tkx ? (v) => x0 + ((v - tkx[0]) / (tkx[tkx.length - 1] - tkx[0])) * (x1 - x0) : null;
			for (const v of tk) {
				const p = at(v);
				if (spec.grid) out.push(horiz ? `<line x1="${num(p)}" y1="${num(y0)}" x2="${num(p)}" y2="${num(y1)}" stroke="${grid}"/>` : `<line x1="${num(x0)}" y1="${num(p)}" x2="${num(x1)}" y2="${num(p)}" stroke="${grid}"/>`);
				if (horiz) text(p, y1 + fs * 0.8, lab(v)); else text(x0 - 6, p, lab(v), "end");
			}
			if (tk2) for (const v of tk2) text(x1 + 6, at2(v), num(v), "start");
			if (scatter) for (const v of tkx) text(atx(v), y1 + fs * 0.85, num(v));
			else spec.cats.forEach((c, k) => { const m = (horiz ? y0 : x0) + band * (k + 0.5); if (horiz) text(x0 - 6, m, c, "end"); else text(m, y1 + fs * 0.85, c); });
			// 가로 축이 값 축을 지나는 자리 — 0, 축 범위 밖이면 가까운 끝 (PowerPoint 「가로 축 교차: 자동」)
			const z = at(Math.min(Math.max(0, lo), hi));
			// 막대 두께 — 간격 너비(gap %)를 주면 PowerPoint 처럼 막대 하나 너비에 대한 비율, 없으면 항목 칸의 62%
			const nb = stacked ? 1 : main.length;
			const bw = spec.gap !== null ? band / (nb + spec.gap / 100) : (band * 0.62) / nb, gw = bw * nb;
			// 그림 영역 밖으로 나간 것은 자른다 — 축 범위를 고정했거나 추세선이 범위를 넘을 때 (PowerPoint 도 자른다)
			const cid = `cc${++chartSeq}`;
			out.push(`<defs><clipPath id="${cid}"><rect x="${num(Math.min(x0, x1))}" y="${num(y0 - 1)}" width="${num(Math.abs(x1 - x0))}" height="${num(y1 - y0 + 2)}"/></clipPath></defs>`);
			// 추세선 — 계열 그림 뒤에 (PowerPoint 도 막대 · 영역 뒤에 그린다). 항목 축은 x = 1 … n, 가로 막대는 PowerPoint 처럼 아래 항목부터 센다
			for (const si of trends) {
				const s = spec.series[si], onSide = side && si === spec.series.length - 1, vy = onSide ? at2 : at;
				const X = scatter ? xs : s.values.map((_, k) => k + 1), Y = horiz ? [...s.values].reverse() : s.values;
				const fit = trendFit(X, Y, spec.trend);
				if (!fit) continue;
				// x(1부터) → 항목 축 자리
				const cx = (x) => (scatter ? atx(x) : horiz ? y0 + band * (n - x + 0.5) : x0 + band * (x - 0.5));
				const ax = Math.min(...X), bx = Math.max(...X);
				const pts = fit.pts || Array.from({ length: 49 }, (_, i) => { const x = ax + ((bx - ax) * i) / 48; return [x, fit.f(x)]; });
				const d = pts.filter((p) => Number.isFinite(p[1])).map((p) => (horiz ? `${num(vy(p[1]))},${num(cx(p[0]))}` : `${num(cx(p[0]))},${num(vy(p[1]))}`)).join(" ");
				out.push(`<polyline clip-path="url(#${cid})" points="${d}" fill="none" stroke="${col(si)}" stroke-width="2" stroke-dasharray="2 2"/>`);
			}
			const marks = out.length;
			// 레이블 자리 — 막대 끝 바깥(out) · 안쪽 끝(in) · 가운데(ctr). 누적은 가운데가 기본 (PowerPoint 와 같다)
			const lp = spec.labelPos === "auto" ? (stacked ? "ctr" : "out") : spec.labelPos;
			const barLabel = (v, p, q, thick, mid) => {
				// p · q 는 막대의 시작 · 끝 자리, mid 는 막대 두께 방향 가운데
				const dir = Math.sign(q - p) || 1, inset = fs * 0.8;
				const at1 = lp === "ctr" ? (p + q) / 2 : lp === "in" ? q - dir * inset : q + dir * inset;
				// 글 색은 자리와 상관없이 글자 색 — PowerPoint 도 막대 안 레이블을 글자 색으로 그린다 (2026.12.01 견주었다)
				const fill = ink;
				if (horiz) text(at1, mid, lab(v), lp === "out" ? (dir < 0 ? "end" : "start") : "middle", "", fill);
				else text(mid, at1, lab(v), "middle", "", fill);
			};
			if (spec.type === "col" || horiz) {
				// 묶은 막대 — 항목 칸의 62%(또는 간격 너비)를 계열 수로 나눈다. 누적은 한 막대에 쌓는다
				main.forEach((s, si) => s.values.forEach((_, k) => {
					const v = val(s, k), b0 = stacked ? base[si][k] : 0;
					const o = band * k + (band - gw) / 2 + (stacked ? 0 : bw * si), p = at(b0), q = at(b0 + v);
					if (horiz) out.push(`<rect x="${num(Math.min(p, q))}" y="${num(y0 + o)}" width="${num(Math.abs(q - p))}" height="${num(bw)}" fill="${col(si)}"/>`);
					else out.push(`<rect x="${num(x0 + o)}" y="${num(Math.min(p, q))}" width="${num(bw)}" height="${num(Math.abs(q - p))}" fill="${col(si)}"/>`);
					if (spec.labels) barLabel(v, p, q, bw, horiz ? y0 + o + bw / 2 : x0 + o + bw / 2);
				}));
			} else if (scatter) {
				main.forEach((s, si) => s.values.forEach((v, k) => {
					out.push(`<circle cx="${num(atx(xs[k]))}" cy="${num(at(v))}" r="4" fill="${col(si)}"/>`);
					if (spec.labels) text(atx(xs[k]), at(v) - fs * 0.8, num(v));
				}));
			} else {
				main.forEach((s, si) => {
					const pts = s.values.map((_, k) => [x0 + band * (k + 0.5), at((stacked ? base[si][k] : 0) + val(s, k))]);
					const line = pts.map((p) => `${num(p[0])},${num(p[1])}`).join(" ");
					if (spec.type === "area") {
						// 누적 영역은 앞 계열의 위 선을 바닥으로 — 겹쳐 보이지 않게 칠한다
						const floor = stacked ? s.values.map((_, k) => `${num(x0 + band * (k + 0.5))},${num(at(base[si][k]))}`).reverse().join(" ") : `${num(pts[pts.length - 1][0])},${num(z)} ${num(pts[0][0])},${num(z)}`;
						out.push(`<polygon points="${line} ${floor}" fill="${col(si)}" fill-opacity="${stacked ? 1 : 0.85}"/>`);
					} else {
						out.push(`<polyline points="${line}" fill="none" stroke="${col(si)}" stroke-width="2.5" stroke-linejoin="round"/>`);
						for (const p of pts) out.push(`<circle cx="${num(p[0])}" cy="${num(p[1])}" r="3.5" fill="${col(si)}"/>`);
					}
					if (spec.labels) s.values.forEach((_, k) => text(pts[k][0], pts[k][1] - fs * 0.8, lab(val(s, k))));
				});
			}
			// 오차 막대 — 값 축 방향으로 ±크기, 끝에 짧은 가로대 (PowerPoint 기본 「끝 스타일: 캡」). 막대는 그 막대 가운데, 꺾은선 · 영역은 점에
			const whisker = (c, a, b) => {
				const e = 3;
				if (horiz) out.push(`<path d="M${num(a)} ${num(c)}H${num(b)}M${num(a)} ${num(c - e)}v${e * 2}M${num(b)} ${num(c - e)}v${e * 2}" stroke="${ink}" fill="none"/>`);
				else out.push(`<path d="M${num(c)} ${num(a)}V${num(b)}M${num(c - e)} ${num(a)}h${e * 2}M${num(c - e)} ${num(b)}h${e * 2}" stroke="${ink}" fill="none"/>`);
			};
			const across = (si, k) => (scatter ? atx(xs[k]) : spec.type === "col" || horiz ? (horiz ? y0 : x0) + band * k + (band - gw) / 2 + (stacked ? gw / 2 : bw * si + bw / 2) : x0 + band * (k + 0.5));
			main.forEach((s, si) => { if (E[si]) s.values.forEach((_, k) => whisker(across(si, k), at(ectr(si, k) - E[si].size[k]), at(ectr(si, k) + E[si].size[k]))); });
			// 보조 축 꺾은선은 자기 자동 축이라 자르지 않는다
			if (fixed) { out.splice(marks, 0, `<g clip-path="url(#${cid})">`); out.push("</g>"); }
			if (side) {
				const si = spec.series.length - 1;
				const pts = side.values.map((v, k) => [x0 + band * (k + 0.5), at2(v)]);
				out.push(`<polyline points="${pts.map((p) => `${num(p[0])},${num(p[1])}`).join(" ")}" fill="none" stroke="${col(si)}" stroke-width="2.5" stroke-linejoin="round"/>`);
				for (const p of pts) out.push(`<circle cx="${num(p[0])}" cy="${num(p[1])}" r="3.5" fill="${col(si)}"/>`);
				if (spec.labels) side.values.forEach((v, k) => text(pts[k][0], pts[k][1] - fs * 0.8, num(v)));
			}
			if (E2) side.values.forEach((v, k) => whisker(x0 + band * (k + 0.5), at2((E2.at ?? v) - E2.size[k]), at2((E2.at ?? v) + E2.size[k])));
			out.push(horiz ? `<line x1="${num(z)}" y1="${num(y0)}" x2="${num(z)}" y2="${num(y1)}" stroke="${ink}" stroke-opacity="0.45"/>` : `<line x1="${num(x0)}" y1="${num(z)}" x2="${num(x1)}" y2="${num(z)}" stroke="${ink}" stroke-opacity="0.45"/>`);
		}
		const t = document.createElement("template");
		// 누름은 차트 상자가 받는다(pointer-events) — SVG 조각이 골라지거나 글 고치기가 시작되지 않게
		t.innerHTML = `<svg data-deck-gen="" xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;left:0;top:0;pointer-events:none;overflow:visible" font-size="${num(fs)}">${out.join("")}</svg>`;
		if (css(el).position === "static") el.style.position = "relative";
		el.appendChild(t.content.firstElementChild);
	};
	const drawCharts = () => { for (const el of root.querySelectorAll("[data-chart]")) drawChart(el); };
	// 차트 상자가 새로 들어오거나(복제 · 붙여 넣기 · 끌어 복사) 값 · 크기가 바뀌면 다시 그린다. 그린 것은 drawn 이 걸러 되풀이하지 않는다
	let chartTick = 0;
	const chartSoon = () => { if (!chartTick) chartTick = requestAnimationFrame(() => { chartTick = 0; drawCharts(); }); };
	new MutationObserver((ms) => { if (ms.some((m) => m.type === "attributes" || [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.("[data-chart]") || n.querySelector?.("[data-chart]"))))) chartSoon(); })
		.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-chart", "style"] });
	// 2026.12.02 : 창 크기(resize)가 아니라 쪽 크기가 바뀔 때만 다시 그린다. 무대는 작업 영역만큼 창을 키우고 줄여서,
	//   확대/축소할 때마다 차트를 통째로 다시 그려 깜박였다. 쪽이 <body> 인 옛 쪽은 창과 함께 커지니 전처럼 따라간다
	new ResizeObserver(chartSoon).observe(root);
	/** 리본 명령 — 새 차트 넣기 · 고른 차트 고치기 */
	const chartCmd = (v) => {
		if (!v || typeof v !== "object") return;
		if (v.insert) {
			if (edit) edit.el.blur();
			const S = root.getBoundingClientRect(), w = Math.round(S.width * 0.5), h = Math.round(S.height * 0.5);
			const t = document.createElement("template");
			t.innerHTML = `<div style="position:absolute;left:${P((S.width - w) / 2)};top:${P((S.height - h) / 2)};width:${P(w)};height:${P(h)};font-size:16px"></div>`;
			const el = t.content.firstElementChild;
			el.setAttribute("data-chart", JSON.stringify(v.insert));
			root.appendChild(el);
			keep(el);
			post({ t: "append", html: clean(el).outerHTML });
			drawChart(el, true);
			select(el);
			return;
		}
		const el = chartBox(sel) || (sel && chartBox(shapeOf(sel)));
		if (!el || !v.spec) return;
		const json = JSON.stringify(v.spec);
		if (json.length > 20000) return;
		el.setAttribute("data-chart", json);
		drawChart(el, true);
		together(() => { post({ t: "attr", path: pathOf(el), attrs: { "data-chart": json } }); later = sel || el; });
	};

	// ── 애니메이션 ── (PowerPoint 「애니메이션」 탭). 속성 · 차례 규칙은 앱의 deck.ts animsOf · animAttrs · animSort · animSteps 와 같다 — 한쪽을 고치면 다른 쪽도
	//   속성    첫 효과는 data-anim(효과) · -order(차례) · -start(click · with · after) · -dur · -delay(초) · -dir · -by(p 단락별로)
	//           둘째 효과부터 data-anim-more="kind=spin order=4 start=with; …" (2026.12.01 「애니메이션 추가」)
	//   갈래    나타내기(entr) · 강조(emph: 보이는 채로 움직인다) · 끝내기(exit: 움직인 뒤 숨는다)
	//   명령    anim {kind} 고른 효과 바꾸기(null 이면 없애기 · 효과가 없으면 넣기) · {add} 효과 더하기 · {start} {dur} {delay} {dir} {by}
	//           · {move: -1|1} 차례 한 칸 · {moveTo} 차례 그 자리로. at {path, slot} 이 있으면 그 효과에(애니메이션 창), 없으면 고른 것 모두의 고른 효과에
	// ── 미디어 ── 「삽입 › 미디어 › 비디오 · 오디오」 · 「재생」 탭 (2026.12.01). 설정은 요소 속성에 둔다 — 애니메이션과 같은 까닭(요소를 따라간다)
	//   <video data-media="click" src poster …>                       비디오 — 쪽에 첫 장면(poster)이 보인다
	//   <div data-media="click" data-audio …><svg/><audio src></div>   오디오 — 쪽에는 스피커 그림, 소리는 안의 <audio>
	//   data-media        시작: click(클릭할 때 · 클릭 순서에 든다) · auto(자동 실행 · 쪽이 뜨면)
	//   data-media-loop   중지할 때까지 반복 · data-media-vol 0~1 볼륨 · data-media-hide 쇼 동안 숨기기(오디오)
	const MEDIA_ATTRS = ["data-media", "data-media-loop", "data-media-vol", "data-media-hide"];
	const mediaEl = (box) => (box?.tagName === "VIDEO" || box?.tagName === "AUDIO" ? box : box?.querySelector?.("video, audio")) || null;
	const mediaOf = (box) => {
		if (!box?.hasAttribute?.("data-media")) return null;
		const v = parseFloat(box.getAttribute("data-media-vol"));
		return {
			kind: box.hasAttribute("data-audio") ? "audio" : "video", start: box.getAttribute("data-media") === "auto" ? "auto" : "click",
			loop: box.hasAttribute("data-media-loop"), vol: v >= 0 && v <= 1 ? v : 1, hide: box.hasAttribute("data-media-hide"),
		};
	};
	const SPEAKER = `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true"><path d="M10 24h12l14-12v40L22 40H10z" fill="#4a4a4a"/><path d="M44 22a14 14 0 0 1 0 20M50 16a22 22 0 0 1 0 32" fill="none" stroke="#4a4a4a" stroke-width="4" stroke-linecap="round"/></svg>`;
	/** 넣기 — 앱이 assets/ 에 복사한 파일 주소 · 첫 장면 · 원래 크기를 보낸다. 쪽 가운데, 쪽의 60% 안으로 */
	const putMedia = (v) => {
		if (!v || typeof v.src !== "string") return;
		if (edit) edit.el.blur();
		const S = root.getBoundingClientRect();
		let el;
		if (v.kind === "audio") {
			const t = document.createElement("template");
			t.innerHTML = `<div data-media="click" data-audio="" style="position:absolute;left:${P(S.width / 2 - 32)};top:${P(S.height / 2 - 32)};width:64px;height:64px">${SPEAKER}<audio src="${v.src.replace(/"/g, "&quot;")}" preload="metadata"></audio></div>`;
			el = t.content.firstElementChild;
		} else {
			const nw = v.w || 1280, nh = v.h || 720, k = Math.min((S.width * 0.6) / nw, (S.height * 0.6) / nh), w = nw * k, h = nh * k;
			el = document.createElement("video");
			el.setAttribute("data-media", "click");
			el.setAttribute("src", v.src);
			if (v.poster) el.setAttribute("poster", v.poster);
			el.setAttribute("preload", "metadata");
			el.setAttribute("style", `position:absolute;left:${P((S.width - w) / 2)};top:${P((S.height - h) / 2)};width:${P(w)};height:${P(h)};object-fit:contain;background:#000`);
		}
		root.appendChild(el);
		keep(el);
		post({ t: "append", html: el.outerHTML });
		select(el);
	};
	/** 「재생」 탭 — 고른 미디어의 시작 · 반복 · 볼륨 · 숨기기. 기본값은 적지 않는다 */
	const mediaSet = (v) => {
		const box = sel?.closest?.("[data-media]");
		if (!box || !root.contains(box) || !v || typeof v !== "object") return;
		const attrs = {};
		const put = (n, val) => { const now = val == null ? null : String(val); if (box.getAttribute(n) === now) return; if (now == null) box.removeAttribute(n); else box.setAttribute(n, now); attrs[n] = now; };
		if ("start" in v) put("data-media", v.start === "auto" ? "auto" : "click");
		if ("loop" in v) put("data-media-loop", v.loop ? "" : null);
		if ("vol" in v) { const x = Math.round(Math.max(0, Math.min(1, +v.vol || 0)) * 100) / 100; put("data-media-vol", x >= 1 ? null : x); }
		if ("hide" in v && box.hasAttribute("data-audio")) put("data-media-hide", v.hide ? "" : null);
		if (!Object.keys(attrs).length) return;
		keep(box);
		post({ t: "attr", path: pathOf(box), attrs });
		announce();
	};
	/** 편집 화면 「재생」 — 고른 미디어를 재생 · 일시 중지 (쇼를 열지 않고 들어 본다) */
	const mediaPlay = () => {
		const m = mediaEl(sel?.closest?.("[data-media]"));
		if (!m) return;
		if (m.paused) void m.play().catch(() => {}); else m.pause();
	};
	/** 쇼 — 재생 · 처음으로 되돌리기 */
	const playMedia = (box) => {
		const m = mediaEl(box), o = mediaOf(box);
		if (!m || !o) return;
		m.loop = o.loop;
		m.volume = o.vol;
		void m.play().catch(() => {});
	};
	const stopMedia = (box) => { const m = mediaEl(box); if (m) { m.pause(); try { m.currentTime = 0; } catch {} } };
	/** 클릭 순서에 드는 미디어 — 애니메이션 묶음 뒤에 문서 차례로 (PowerPoint 에서 미디어를 넣으면 애니메이션 창 끝에 붙는 것과 같다) */
	const clickMedia = () => [...root.querySelectorAll('[data-media="click"]')].filter((el) => mediaOf(el));
	// 쇼 — 숨길 오디오는 처음부터 숨긴다
	if (/[?&]anim=start\b/.test(location.search)) for (const el of root.querySelectorAll("[data-media-hide]")) el.style.visibility = "hidden";

	// ── 애니메이션 ── 나타내기 효과 (PowerPoint 「애니메이션」 탭). 속성 · 차례 규칙은 앱의 deck.ts animOf · animSort · animSteps 와 같다 — 한쪽을 고치면 다른 쪽도
	//   속성    data-anim(효과) · -order(차례) · -start(click · with · after) · -dur · -delay(초) · -dir(bottom · top · left · right)
	//   명령    anim {kind} 효과 넣기 · 바꾸기(null 이면 없애기) · {start} {dur} {delay} {dir} 타이밍 · {move: -1|1} 차례 앞 · 뒤로. 고른 것 모두에
	//           차례는 늘 1 부터 빈틈없이 다시 매긴다 — Claude 가 읽는 HTML 에서 차례가 곧 보이는 번호다
	//   고른 효과  animSlot — 한 요소에 효과가 여럿이면 리본이 다루는 효과 (애니메이션 창에서 고른다 · 요소를 새로 고르면 첫 효과)
	//   창       편집 모드에서 쪽의 효과 목록을 앱에 알린다(anims) — 리본 「애니메이션 창」이 그린다
	//   쇼      쪽을 anim=start 로 열면 처음에 안 보일 요소를 미리 숨긴다(깜빡임 없이). anim {shown, play} 로 묶음을 하나씩. 브라우저 Web Animations 로 그린다
	const ANIM_DUR = { appear: 0, fade: 0.5, fly: 0.5, wipe: 0.5, zoom: 0.5, float: 1, pulse: 0.5, spin: 2, grow: 2, teeter: 1, disappear: 0, "fade-out": 0.5, "fly-out": 0.5, "zoom-out": 0.5,
		"path-line": 2, "path-arc": 2, "path-turn": 2, "path-circle": 2, "path-loop": 2, "path-custom": 2 };
	const ANIM_EMPH = new Set(["pulse", "spin", "grow", "teeter"]), ANIM_EXIT = new Set(["disappear", "fade-out", "fly-out", "zoom-out"]);
	const ANIM_PATH = new Set(["path-line", "path-arc", "path-turn", "path-circle", "path-loop", "path-custom"]);
	const ANIM_DIRS = new Set(["fly", "wipe", "fly-out"]);
	const animClass = (k) => (ANIM_EMPH.has(k) ? "emph" : ANIM_EXIT.has(k) ? "exit" : ANIM_PATH.has(k) ? "path" : "entr");
	const ANIM_ATTRS = ["data-anim", "data-anim-order", "data-anim-start", "data-anim-dur", "data-anim-delay", "data-anim-dir", "data-anim-by", "data-anim-path", "data-anim-trigger", "data-anim-more"];
	// 이동 경로 · 트리거 (2026.12.01) — deck.ts PATH_RE · TRIGGER_RE · pathPreset · pathSegs 와 같다
	const PATH_RE = /^M-?[\d.]+,-?[\d.]+([LC](-?[\d.]+,-?[\d.]+)(,-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+)?)+$/;
	const TRIGGER_RE = /^[^\s;=]{1,80}$/;
	/** 쪽 너비/높이 — 경로 비율을 쪽 px 로 바꿀 때 */
	const slideWH = () => [root.offsetWidth || 1280, root.offsetHeight || 720];
	const pathPreset = (kind) => {
		const k = 0.5523, r = 0.12, [W, H] = slideWH(), aspect = W / H;
		const P = {
			"path-line": [[0, 0], [0, 0.25]],
			"path-arc": [[0, 0], [0, 0.2, 0.3, 0.2, 0.3, 0]],
			"path-turn": [[0, 0], [0, 0.2, 0.05, 0.25, 0.2, 0.25]],
			"path-circle": [[0, 0], [k * r, 0, r, r - k * r, r, r], [r, r + k * r, k * r, 2 * r, 0, 2 * r], [-k * r, 2 * r, -r, r + k * r, -r, r], [-r, r - k * r, -k * r, 0, 0, 0]],
			"path-loop": [[0, 0], [0.2, 0, 0.22, 0.2, 0.1, 0.2], [-0.02, 0.2, 0, 0, 0.3, 0.05]],
		};
		const segs = P[kind] || P["path-line"];
		const f = (v, i) => String(Math.round((i % 2 ? v : v / aspect) * 10000) / 10000);
		return segs.map((sg, i) => (i ? (sg.length > 2 ? "C" : "L") : "M") + sg.map(f).join(",")).join("");
	};
	/** 경로 → 쪽 px 의 SVG d (원점은 0,0) */
	const pathD = (path) => {
		const [W, H] = slideWH();
		return [...(path || "").matchAll(/([MLC])([-\d.,]+)/g)].map((m) => m[1] + " " + m[2].split(",").map((v, i) => +v * (i % 2 ? H : W)).join(" ")).join(" ");
	};
	/** 경로 위 점들 (쪽 px) — 쇼의 움직임 · 끝 자리. 그리지 않은 SVG 경로는 길이를 못 재므로 잠깐 문서에 붙인다 */
	const pathPoints = (path, n = 48) => {
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), el = document.createElementNS("http://www.w3.org/2000/svg", "path");
		svg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
		el.setAttribute("d", pathD(path));
		svg.appendChild(el);
		document.documentElement.appendChild(svg);
		try {
			const L = el.getTotalLength(), out = [];
			for (let i = 0; i <= n; i++) { const q = el.getPointAtLength((L * i) / n); out.push([q.x, q.y]); }
			return out;
		} catch { return [[0, 0]]; } finally { svg.remove(); }
	};
	const HIDE = "data-deck-anim-hide";
	let badges = false, animRun = [], animHeld = [], animToken = 0, previewRun = 0, animSlot = 0, animSlotFor = null, animPosted = "";
	// 선택 창 · 애니메이션 창이 열려 있을 때만 목록을 걷는다. 닫혀 있으면 고를 때마다 쪽 전체를 재지 않는다 (2026.12.03)
	let paneOn = false, animOn = false;
	const animOne = (get) => {
		const kind = get("kind");
		if (!kind || !(kind in ANIM_DUR)) return null;
		const num = (v, d) => { const n = parseFloat(v); return n >= 0 ? n : d; };
		const st = get("start"), dir = get("dir"), o = parseInt(get("order"), 10);
		return {
			kind, start: st === "with" || st === "after" ? st : "click",
			dur: kind === "appear" || kind === "disappear" ? 0 : num(get("dur"), ANIM_DUR[kind]), delay: num(get("delay"), 0),
			dir: ANIM_DIRS.has(kind) && ["top", "left", "right"].includes(dir) ? dir : "bottom", order: Number.isFinite(o) ? o : null,
			by: get("by") === "p" ? "p" : "one",
			...(ANIM_PATH.has(kind) ? { path: PATH_RE.test(get("path") || "") ? get("path") : pathPreset(kind) } : {}),
			...(TRIGGER_RE.test(get("trigger") || "") ? { trigger: get("trigger") } : {}),
		};
	};
	/** 요소의 효과들 — 첫 효과(낱 속성) · 묶음 속성 차례로 */
	const animsOf = (el) => {
		if (!el?.getAttribute) return [];
		const first = animOne((k) => el.getAttribute(k === "kind" ? "data-anim" : "data-anim-" + k));
		const more = (el.getAttribute("data-anim-more") || "").split(";").map((part) => {
			const kv = new Map(part.trim().split(/\s+/).map((t) => t.split("=")).filter((x) => x.length === 2));
			return animOne((k) => kv.get(k));
		});
		return [first, ...more].filter(Boolean);
	};
	/** 효과들 → 속성 (없앨 것은 null) — deck.ts animAttrs 와 같다 */
	const animWrite = (list) => {
		const out = Object.fromEntries(ANIM_ATTRS.map((k) => [k, null]));
		const fields = (a) => ({
			kind: a.kind, order: a.order != null ? String(a.order) : null, start: a.start === "click" ? null : a.start,
			dur: a.kind === "appear" || a.kind === "disappear" || a.dur === ANIM_DUR[a.kind] ? null : String(a.dur),
			delay: a.delay ? String(a.delay) : null, dir: ANIM_DIRS.has(a.kind) && a.dir !== "bottom" ? a.dir : null, by: a.by === "p" ? "p" : null,
			path: ANIM_PATH.has(a.kind) && a.path ? a.path : null, trigger: a.trigger || null,
		});
		if (!list.length) return out;
		for (const [k, v] of Object.entries(fields(list[0]))) out[k === "kind" ? "data-anim" : "data-anim-" + k] = v;
		const more = list.slice(1).map((a) => Object.entries(fields(a)).filter(([, v]) => v != null).map(([k, v]) => k + "=" + v).join(" "));
		out["data-anim-more"] = more.length ? more.join("; ") : null;
		return out;
	};
	/** 단락 — 안의 덩이 자식(문단 · 목록 항목). 둘이 안 되면 요소 하나. 내보낼 때 저마다 글상자가 되는 단위와 같다 */
	const parasOf = (el) => {
		const kids = [...el.children].filter((c) => c.tagName !== "SCRIPT" && c.tagName !== "STYLE" && css(c).display !== "none" && !css(c).display.startsWith("inline")
			// innerText 는 숨긴(visibility) 글을 빼고 돌려준다 — 쇼에서 단락을 숨긴 뒤 다시 세면 단락이 사라져 묶음 수가 바뀌었다. 글은 textContent 로 센다
			&& ((c.textContent || "").trim() || c.querySelector("img, svg")));
		return kids.length > 1 ? kids : [el];
	};
	/** 쪽의 효과 — 차례대로. owner 는 효과를 단 요소 · slot 은 그 요소 안 몇째 효과 */
	const animList = () => {
		const out = [];
		let i = 0;
		for (const el of root.querySelectorAll("[data-anim]")) if (!el.closest("#" + LAYER)) animsOf(el).forEach((anim, slot) => out.push({ owner: el, slot, anim, i: i++ }));
		return out.sort((a, b) => (a.anim.order ?? Infinity) - (b.anim.order ?? Infinity) || a.i - b.i);
	};
	/** 효과 → 움직일 요소들. 단락별로면 단락마다 같은 효과 (둘째 단락부터도 같은 시작 — PowerPoint 와 같다) */
	const animItems = (list = mainList()) => list.flatMap((e) => (e.anim.by === "p" ? parasOf(e.owner) : [e.owner]).map((el) => ({ el, anim: e.anim, eff: e })));
	/** 트리거 이름 → 그 개체 (data-name 먼저, 없으면 id). 쪽 안에 없으면 null — 그 효과는 트리거 없이 차례대로 돈다 (내보내기도 같다) */
	const trigEl = (name) => {
		if (!name) return null;
		const el = root.querySelector(`[data-name="${CSS.escape(name)}"]`) || document.getElementById(name);
		return el && root.contains(el) ? el : null;
	};
	/** 주 순서(클릭마다)의 효과 · 트리거마다의 효과 */
	const mainList = () => animList().filter((e) => !trigEl(e.anim.trigger));
	const trigLists = () => {
		const m = new Map();
		for (const e of animList()) { const t = trigEl(e.anim.trigger); if (t) { if (!m.has(e.anim.trigger)) m.set(e.anim.trigger, { el: t, list: [] }); m.get(e.anim.trigger).list.push(e); } }
		return m;
	};
	// 쇼에서 트리거마다 몇 묶음 돌았나 — 쪽에 들어올 때 비운다 · 지금 주 순서 묶음 수
	const trigPlayed = new Map();
	let lastShown = 0;
	/** 한 번 누를 때 함께 나오는 묶음 · 묶음 안에서 시작하는 때(초) — deck.ts animSteps 와 같다 */
	const animSteps = (list) => {
		const steps = [];
		let prev = 0, end = 0;
		for (const item of list) {
			const a = item.anim;
			let base;
			if (a.start === "click" || !steps.length) { steps.push([]); prev = end = base = 0; }
			else base = a.start === "with" ? prev : end;
			const at = base + a.delay;
			steps[steps.length - 1].push({ item, at });
			prev = base;
			end = Math.max(end, at + a.dur);
		}
		return { auto: !!list.length && list[0].anim.start !== "click", steps };
	};
	/** 묶음 번호 — PowerPoint 편집 화면처럼 클릭 묶음 번호이고, 쪽이 뜨자마자 도는 첫 묶음은 0 */
	const stepNo = (auto, i) => (auto ? i : i + 1);
	/** 요소를 새로 고르면 첫 효과부터 */
	const slotOf = (el) => { if (el !== animSlotFor) { animSlot = 0; animSlotFor = el; } return animSlot; };
	/** 리본 · 애니메이션 창 명령 */
	// ── 링크 · 대체 텍스트 ──
	/** 대체 텍스트 — 그림은 alt, 그 밖은 aria-label */
	const altOf = (el) => (el?.tagName === "IMG" ? el.getAttribute("alt") : el?.getAttribute?.("aria-label")) || "";
	/** 링크로 받을 주소 — 웹 · 메일 · 이 문서의 슬라이드(#slide:id) · 첫째 · 마지막 · 다음 · 이전(#jump:…). 그 밖은 걷는다 */
	const LINK_OK = /^(https?:\/\/|mailto:|#slide:[\w-]+$|#jump:(first|last|next|prev)$)/i;
	/** 리본 「링크」(글이 없는 도형 · 그림) · 「동작」 — 고른 상자에 도형 링크를 단다. 값이 null · 빈 글이면 걷고, 주지 않은 쪽은 그대로 */
	const shapeLinkCmd = (v) => {
		if (!v || typeof v !== "object") return;
		const targets = [...new Set(picks().map(shapeOf))].filter((x) => x && x !== root && x.isConnected);
		if (!targets.length) return;
		together(() => {
			for (const el of targets) {
				const attrs = {};
				for (const [k, n] of [["click", "data-link"], ["hover", "data-link-hover"]]) {
					if (!(k in v)) continue;
					const val = v[k] && LINK_OK.test(v[k]) ? String(v[k]) : null;
					if (val == null) el.removeAttribute(n); else el.setAttribute(n, val);
					attrs[n] = val;
				}
				post({ t: "attr", path: pathOf(el), attrs });
			}
			later = sel || targets[0];
		});
	};
	/** 확대/축소 넣기 — 앱이 자리 · 그림까지 짠 HTML 들을 쪽에 붙이고 모두 고른다 (zoom.ts zoomHtml) */
	const zoomPut = (v) => {
		const list = Array.isArray(v?.html) ? v.html : [];
		if (!list.length) return;
		if (edit) edit.el.blur();
		const made = [];
		together(() => {
			for (const h of list) {
				const t = document.createElement("template");
				t.innerHTML = String(h);
				const el = t.content.firstElementChild;
				if (!el || el.tagName !== "IMG" || !el.hasAttribute("data-zoom")) continue;
				root.appendChild(el);
				post({ t: "append", html: el.outerHTML });
				made.push(el);
			}
		});
		if (made.length) { select(made[0], made.slice(1)); keep(made[0], made.slice(1)); }
	};
	/** 확대/축소 서식 탭이 보일 값 — 확대/축소 그림이 아니면 null. id 는 가리키는 쪽, src 는 지금 그림(앱이 미리 보기 · 바탕 없는 미리 보기 · 바꾼 그림을 가린다) */
	const zoomOf = (el) => {
		if (el?.tagName !== "IMG" || !el.hasAttribute("data-zoom")) return null;
		return { kind: el.getAttribute("data-zoom") === "section" ? "section" : "slide", id: /^#slide:(.+)$/.exec(el.getAttribute("data-link") || "")?.[1] || null,
			ret: el.getAttribute("data-zoom-return") !== "0", dur: parseFloat(el.getAttribute("data-zoom-dur")) || null, src: (el.getAttribute("src") || "").split("?")[0] };
	};
	/** 확대/축소 서식 — 고른 확대/축소 그림 모두에. v: { ret 돌아가기 · dur 전환 시간(초 · 0 이면 기본) · src 그림 (문자열 또는 가리키는 쪽 id → 그림) } */
	const zoomSet = (v) => {
		if (!v || typeof v !== "object") return;
		const targets = [...new Set(picks().map(shapeOf))].filter((x) => zoomOf(x));
		if (!targets.length) return;
		if (edit) edit.el.blur();
		together(() => {
			for (const el of targets) {
				const attrs = {};
				if ("ret" in v) attrs["data-zoom-return"] = v.ret ? null : "0";
				if ("dur" in v) attrs["data-zoom-dur"] = v.dur > 0 ? String(Math.round(v.dur * 100) / 100) : null;
				const src = typeof v.src === "string" ? v.src : v.src && typeof v.src === "object" ? v.src[zoomOf(el).id] : null;
				if (typeof src === "string" && src) attrs.src = src;
				for (const [k, x] of Object.entries(attrs)) { if (x == null) el.removeAttribute(k); else el.setAttribute(k, x); }
				if (Object.keys(attrs).length) { later = el; post({ t: "attr", path: pathOf(el), attrs }); }
			}
		});
		announce();
	};
	/** 대체 텍스트 · 장식용으로 표시 — 고른 상자에 */
	const altCmd = (v) => {
		if (!v || typeof v !== "object") return;
		const targets = [...new Set(picks().map(shapeOf))].filter((x) => x && x !== root && x.isConnected);
		if (!targets.length) return;
		together(() => {
			for (const el of targets) {
				const n = el.tagName === "IMG" ? "alt" : "aria-label";
				const text = String(v.alt || "").trim().slice(0, 2000) || null;
				if (text == null) el.removeAttribute(n); else el.setAttribute(n, text);
				if (v.deco) el.setAttribute("data-deco", ""); else el.removeAttribute("data-deco");
				post({ t: "attr", path: pathOf(el), attrs: { [n]: text, "data-deco": v.deco ? "" : null } });
			}
			later = sel || targets[0];
		});
	};
	const animCmd = (v) => {
		if (!v || typeof v !== "object") return;
		let targets, slot;
		if (v.at) {
			const el = atPath(v.at.path || []);
			if (!el || el === root) return;
			targets = [el];
			slot = Math.max(0, v.at.slot | 0);
		} else {
			targets = [...new Set(picks().map(shapeOf))].filter((x) => x && x !== root && x.isConnected);
			slot = targets[0] ? slotOf(targets[0]) : 0;
		}
		if (!targets.length) return;
		// 쪽의 효과 전체를 한 줄로 두고 고친 뒤, 요소마다 속성으로 되쓴다
		let all = animList();
		const owners = new Set([...all.map((e) => e.owner), ...targets]);
		const mineOf = (el) => all.filter((e) => e.owner === el).sort((a, b) => a.slot - b.slot);
		const pickOf = (el) => mineOf(el)[slot];
		const sec = (x) => Math.round(Math.max(0, Math.min(60, +x || 0)) * 100) / 100;
		const fresh = (kind, k) => ({ kind, start: "click", dur: ANIM_DUR[kind], delay: 0, dir: "bottom", order: 100000 + k, by: "one", ...(ANIM_PATH.has(kind) ? { path: v.path && PATH_RE.test(v.path) ? v.path : pathPreset(kind) } : {}) });
		// 사용자 지정 경로 — 경로를 받지 않았으면 쪽에 그리기부터 (그리기를 마치면 path 를 들고 다시 온다)
		if (((v.kind || v.add) === "path-custom") && !v.path) return startPathDraw(targets[0], "add" in v);
		let k = 0;
		if ("kind" in v || "add" in v) {
			const kind = "add" in v ? v.add : v.kind;
			if (kind && !(kind in ANIM_DUR)) return;
			for (const el of targets) {
				const cur = "add" in v ? null : pickOf(el);
				if (!kind) { if (cur) all = all.filter((e) => e !== cur); continue; }
				if (cur) {
					// 효과를 바꾸면 그 효과의 기본 재생 시간 · 방향으로 돌아간다 (PowerPoint 와 같다)
					cur.anim = { ...cur.anim, kind, dur: ANIM_DUR[kind], dir: ANIM_DIRS.has(kind) ? cur.anim.dir : "bottom" };
					// 이동 경로 — 새 효과의 기본 꼴 (받은 경로가 있으면 그것). 경로가 아닌 효과로 바꾸면 경로를 버린다
					if (ANIM_PATH.has(kind)) cur.anim.path = v.path && PATH_RE.test(v.path) ? v.path : pathPreset(kind); else delete cur.anim.path;
				} else {
					const n = mineOf(el).length;
					all.push({ owner: el, slot: n, anim: fresh(kind, k++), i: 1e9 + k });
					// 더한 효과를 고른 효과로 — 이어서 타이밍을 바로 고치게
					if ("add" in v && el === targets[0]) { animSlot = n; animSlotFor = el; }
				}
			}
			all.sort((a, b) => (a.anim.order ?? Infinity) - (b.anim.order ?? Infinity) || a.i - b.i);
		} else if ("replace" in v) {
			// 애니메이션 복사 — 누른 개체의 효과를 복사한 효과들로 바꾼다. 쪽 끝 차례로 붙는다 (PowerPoint 애니메이션 복사와 같다)
			const list = Array.isArray(v.replace) ? v.replace.filter((a) => a && a.kind in ANIM_DUR) : [];
			for (const el of targets) {
				all = all.filter((e) => e.owner !== el);
				list.forEach((a, j) => all.push({ owner: el, slot: j, anim: { ...a, order: 100000 + k++ }, i: 1e9 + k }));
			}
		} else if ("move" in v || "moveTo" in v) {
			const mine = targets.map(pickOf).filter(Boolean);
			if ("moveTo" in v) {
				const e = mine[0];
				if (!e) return;
				all = all.filter((x) => x !== e);
				all.splice(Math.max(0, Math.min(all.length, v.moveTo | 0)), 0, e);
			} else {
				// 고른 것을 한 칸씩 — 붙어 있는 둘을 옮길 때 앞의 것이 뒤의 것을 뛰어넘지 않게 옮기는 쪽 끝부터
				const idx = all.map((x, i) => (mine.includes(x) ? i : -1)).filter((i) => i >= 0);
				for (const i of v.move < 0 ? idx : idx.reverse()) {
					const j = i + (v.move < 0 ? -1 : 1);
					if (j < 0 || j >= all.length || mine.includes(all[j])) continue;
					[all[i], all[j]] = [all[j], all[i]];
				}
			}
		} else {
			for (const el of targets) {
				const e = pickOf(el);
				if (!e) continue;
				const a = { ...e.anim };
				if ("start" in v) a.start = v.start === "with" || v.start === "after" ? v.start : "click";
				if ("dur" in v && a.dur > 0) { const d = sec(v.dur); if (d > 0) a.dur = d; }
				if ("delay" in v) a.delay = sec(v.delay);
				if ("dir" in v && ANIM_DIRS.has(a.kind)) a.dir = ["top", "left", "right"].includes(v.dir) ? v.dir : "bottom";
				if ("by" in v) a.by = v.by === "p" ? "p" : "one";
				// 트리거 — 이름(없으면 트리거 없음). 이름이 없는 개체를 고르면 그 개체에 이름부터 단다(animNames · trigName)
				if ("trigger" in v) { if (v.trigger && TRIGGER_RE.test(v.trigger)) a.trigger = v.trigger; else delete a.trigger; }
				e.anim = a;
			}
		}
		all.forEach((e, i) => { e.anim = { ...e.anim, order: i + 1 }; });
		const touched = new Map();
		for (const el of owners) {
			if (!el.isConnected) continue;
			const want = animWrite(mineOf(el).map((e) => e.anim));
			const diff = {};
			for (const [n, val] of Object.entries(want)) {
				if (el.getAttribute(n) === val) continue;
				if (val == null) el.removeAttribute(n); else el.setAttribute(n, val);
				diff[n] = val;
			}
			if (Object.keys(diff).length) touched.set(el, diff);
		}
		const left = mineOf(targets[0]).length;
		if (animSlotFor === targets[0] && animSlot >= left) animSlot = Math.max(0, left - 1);
		if (!touched.size) return announce();
		together(() => {
			for (const [el, attrs] of touched) post({ t: "attr", path: pathOf(el), attrs });
			later = sel || targets[0];
		});
	};
	/** 애니메이션 창 — 쪽의 효과를 차례대로 앱에 알린다 (바뀐 때만) */
	const postAnimList = () => {
		if (mode !== "edit" || !animOn) return;
		// 번호는 같은 효과 목록(effs)에서 — animList 를 다시 부르면 다른 물건이라 번호를 못 찾는다
		const effs = animList(), { auto, steps } = animSteps(animItems(effs)), no = new Map();
		steps.forEach((st, i) => { for (const { item } of st) if (!no.has(item.eff)) no.set(item.eff, stepNo(auto, i)); });
		const cur = sel ? shapeOf(sel) : null;
		const list = effs.map((e) => ({
			path: pathOf(e.owner), slot: e.slot, kind: e.anim.kind, start: e.anim.start, by: e.anim.by, no: no.get(e) ?? 0,
			// 글이 없는 도형은 이름표 · id · class 로 (내보낼 때 그룹 이름과 같은 차례)
			label: label(e.owner) || e.owner.dataset?.name || e.owner.getAttribute("aria-label") || e.owner.id || (typeof e.owner.className === "string" && e.owner.className.trim().split(/\s+/)[0]) || e.owner.tagName.toLowerCase(),
			on: e.owner === cur && e.slot === slotOf(cur),
		}));
		const s = JSON.stringify(list);
		if (s === animPosted) return;
		animPosted = s;
		post({ t: "anims", list });
	};
	// ── 선택 창 ── PowerPoint 「홈 › 정렬 › 선택 창」 (2026.12.01). 쪽의 개체를 맨 위(나중에 그린 것)부터 늘어놓는다.
	//   개체  쪽 뿌리의 자식, 그룹(data-group)이면 그 안 자식도 한 단계 들여서. 흐름 배치 요소도 개체로 보인다 (PowerPoint 에는 없는 것이라 순서 바꾸기는 절대 위치 상자만)
	//   숨기기 data-hide — 편집 화면 · 쇼 · 쪽 그림 · PDF 에서 숨고, PPTX 에는 숨긴 도형(hidden="1")으로 나간다. 지우지 않고 남겨 두는 PowerPoint 의 숨기기와 같다
	//   이름  data-name — PPTX 의 도형 · 그룹 이름이 된다 (PowerPoint 선택 창에서도 같은 이름)
	let objsPosted = "";
	/** 개체의 보일 이름 — 붙인 이름 · 글 · 종류 + 번호 */
	const objName = (el, i) => {
		if (el.dataset?.name) return el.dataset.name;
		// 여러 개체를 품은 상자 — 짜임(격자 · 가로 줄 · 세로 줄 · 그룹)과 첫 글로 (2026.12.03). 전에는 안의 글을 모두 이어 붙여
		//   카드 여럿을 담은 칸이 「첫째 카드 설명 하나 둘째 카드 …」로 보여 선택 창 · 경로 막대에서 어느 단계인지 알 수 없었다
		if (compound(el)) {
			const s = css(innerOf(el)), f = firstRun(el), of = ((f && (f.innerText || f.textContent)) || "").replace(/\s+/g, " ").trim();
			const kind = el.hasAttribute("data-group") && el.getAttribute("data-group") !== "frame" ? "group" : s.display.includes("grid") ? "grid" : s.display.includes("flex") ? (s.flexDirection.startsWith("column") ? "col" : "row") : "group";
			return { kind, i: i + 1, of: of.length > 24 ? of.slice(0, 24) + "…" : of };
		}
		// 숨긴 개체는 innerText 가 비어 나온다(보이지 않는 글) — 그때는 글 그대로(textContent)
		const raw = label(el) || (el.textContent || "").replace(/\s+/g, " ").trim();
		const t = raw.length > 60 ? raw.slice(0, 60) + "…" : raw;
		if (t) return t;
		const kind = el.hasAttribute("data-group") ? "group" : el.tagName === "IMG" ? "picture" : el.hasAttribute("data-chart") ? "chart" : el.tagName === "TABLE" || el.querySelector?.("table") ? "table"
			: el.hasAttribute("data-eq") ? "equation" : /^(VIDEO|AUDIO)$/.test(el.tagName) || el.hasAttribute("data-media") ? "media" : el.hasAttribute("data-arrow") ? "arrow" : "shape";
		return { kind, i: i + 1 };
	};
	/** 쪽의 개체 — 맨 위부터 쪽의 실제 짜임대로. 덩이마다 그 안의 덩이를 한 단계 들여서 바로 뒤에 (펼침 · 접기는 앱이 kids 로 한다).
	 *  2026.12.02 : 쪽 뿌리의 자식과 묶음 안 한 단계만 보였다 — 쪽 전체를 덮는 틀로 짠 쪽은 개체가 하나뿐이고 카드 안의 요소는 없었다 (#176) */
	const objTree = () => {
		const out = [], cur = new Set(picks().map(outerOf)), fr = frames();
		const walk = (u, depth) => {
			const kids = u === root ? kidsOf(root).filter((x) => !/^(SCRIPT|STYLE|TEMPLATE)$/.test(x.tagName) && !x.hasAttribute("data-deck-gen")) : unitKids(u);
			for (let i = kids.length - 1; i >= 0; i--) {
				const el = kids[i], sub = unitKids(el);
				out.push({ path: pathOf(el), name: objName(el, i), named: !!el.dataset?.name, hidden: el.hasAttribute("data-hide"), on: cur.has(el), abs: movable(el), depth, group: el.hasAttribute("data-group"), kids: sub.length, frame: fr.includes(el) });
				if (sub.length) walk(el, depth + 1);
			}
		};
		walk(root, 0);
		return out;
	};
	/** 덩이의 차례 번호 — 이름 없는 덩이를 「도형 3」처럼 부를 때 (objTree 와 같은 셈) */
	const objIdx = (u) => {
		const p = u.parentElement;
		const sib = p === root ? kidsOf(root).filter((x) => !/^(SCRIPT|STYLE|TEMPLATE)$/.test(x.tagName) && !x.hasAttribute("data-deck-gen")) : unitKids(p);
		return Math.max(0, sib.indexOf(u));
	};
	/** 고른 것의 계층 경로 — 쪽의 첫 단위(틀 안)부터 그 덩이까지. 상태 표시줄의 경로 막대가 보이고, 누르면 그 단계를 고른다 (2026.12.03) */
	const trailOf = (el) => {
		let x = el;
		while (x && x !== root && root.contains(x) && !canMove(x)) x = x.parentElement;
		if (!x || x === root || !root.contains(x) || isFrame(x)) return null;
		const out = [];
		for (let u = outerOf(x); u && out.length < 12; u = unitUp(u)) out.unshift({ path: pathOf(u), name: objName(u, objIdx(u)) });
		return out;
	};
	/** 누른 자리에 겹친 덩이들 — 바깥부터 안쪽 차례 · 선택 창과 같은 들여쓰기. 우클릭 「선택」 하위 메뉴가 늘어놓는다 (Figma 「레이어 선택」 · 2026.12.03).
	 *  감싼 상자뿐 아니라 그 자리에 겹쳐 그려진 다른 개체(뒤에 깔린 판)도 든다 */
	const stackAt = (x, y) => {
		const hits = new Set();
		for (const t of document.elementsFromPoint(x, y)) {
			if (t === root || !root.contains(t) || t.closest("#deck-ui") || t.closest("#" + LAYER)) continue;
			for (let u = deepAt(t); u && !hits.has(u); u = unitUp(u)) hits.add(u);
		}
		if (!hits.size) return [];
		const rows = objTree().filter((o) => !o.hidden && hits.has(atPath(o.path)));
		const d0 = Math.min(...rows.map((o) => o.depth));
		return rows.slice(0, 24).map((o) => ({ path: o.path, name: o.name, depth: o.depth - d0, on: o.on }));
	};
	/** 선택 창 목록을 앱에 알린다 (바뀐 때만) */
	const postObjs = () => {
		if (mode !== "edit" || !paneOn) return;
		const list = objTree(), j = JSON.stringify(list);
		if (j === objsPosted) return;
		objsPosted = j;
		post({ t: "objs", list });
	};
	/** Tab · Shift+Tab — 맨 아래 개체부터 그린 차례로 돈다 (PowerPoint 와 같다). 숨긴 개체는 건너뛴다 */
	// 2026.12.02 : 고른 덩이와 같은 단계에서 돈다 — 카드 안 제목을 골랐으면 그 카드 안의 덩이들, 쪽 전체 틀로 짠 쪽이면 틀 안의 덩이들 (#175)
	const cycleSel = (d) => {
		const up = sel && root.contains(sel) ? unitUp(outerOf(sel)) : null, fr = frames();
		const base = up || fr[fr.length - 1] || null;
		const all = (base ? unitKids(base) : kidsOf(root)).filter((x) => !/^(SCRIPT|STYLE|TEMPLATE)$/.test(x.tagName) && !x.hasAttribute("data-hide") && !x.hasAttribute("data-deck-gen") && visible(x));
		if (!all.length) return;
		const at = sel ? all.indexOf(outerOf(sel)) : -1;
		const next = all[at < 0 ? (d > 0 ? 0 : all.length - 1) : (at + d + all.length) % all.length];
		select(next);
		picked = Date.now();
		keep(next);
	};
	/** 선택 창 명령 — {hide: {path, on}} · {hideAll: on} · {name: {path, name}} · {move: {path, over}}: over 의 바로 위(같은 부모 안)로 */
	const paneCmd = (v) => {
		if (!v || typeof v !== "object") return;
		paneDo(v);
		// 파일에 쓰면 쪽을 다시 읽어 목록이 새로 오지만, 그 전에 창이 바로 바뀌게
		postObjs();
	};
	const paneDo = (v) => {
		const at = (p) => { const el = Array.isArray(p) ? atPath(p) : null; return el && el !== root ? el : null; };
		const attr = (el, k, val) => {
			if (val == null) el.removeAttribute(k); else el.setAttribute(k, val);
			return { t: "attr", path: pathOf(el), attrs: { [k]: val } };
		};
		if (v.hide) {
			const el = at(v.hide.path);
			if (!el) return;
			// 숨기면 고른 것에서 뺀다 — 보이지 않는 개체가 손잡이와 서식 띠를 붙들고 있지 않게
			if (v.hide.on && sel && (el === sel || el.contains(sel))) select(null);
			together(() => post(attr(el, "data-hide", v.hide.on ? "" : null)));
		} else if ("hideAll" in v) {
			// 모두 숨기기는 맨 윗단만 (안의 것은 따라 숨는다) · 모두 표시는 어느 단계에 숨긴 것이든
			const els = objTree().filter((o) => !v.hideAll || o.depth === 0).map((o) => atPath(o.path)).filter((el) => el && el.hasAttribute("data-hide") !== !!v.hideAll);
			if (!els.length) return;
			if (v.hideAll) select(null);
			together(() => { for (const el of els) post(attr(el, "data-hide", v.hideAll ? "" : null)); });
		} else if (v.name) {
			const el = at(v.name.path), name = String(v.name.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
			if (!el || (el.dataset?.name || "") === name) return;
			together(() => post(attr(el, "data-name", name || null)));
		} else if (v.move) {
			// 끌어 놓은 줄의 위(below 면 아래)로 옮긴다. 목록은 나중에 그린 것부터라 「위」는 원본에서 그 요소 바로 뒤다.
			// 같은 부모 안이면 차례만 — 절대 위치는 겹침 순서, 흐름 배치는 배치 차례가 바뀐다 (선택 창에서 일부러 끌었으니 받는다 · 2026.12.02 #176).
			// 다른 묶음 안으로 넣거나 밖으로 빼면 절대 위치 요소는 쪽에서 보이던 자리 그대로 두고(새 부모 기준으로 left · top 을 다시 잰다), 흐름 배치는 새 자리의 배치를 따른다
			const el = at(v.move.path), over = at(v.move.over), below = !!v.move.below;
			if (!el || !over || el === over || el.contains(over)) return;
			const p = over.parentElement, from = pathOf(el);
			if (el.parentElement === p) {
				el.remove();
				const to = [...p.children].indexOf(over) + (below ? 0 : 1);
				p.insertBefore(el, p.children[to] ?? null);
				post({ t: "order", path: from, to });
			} else {
				const r0 = el.getBoundingClientRect(), abs = movable(el);
				el.remove();
				over.after(el);
				if (abs) {
					const r1 = el.getBoundingClientRect(), s = css(el);
					el.style.left = P((parseFloat(s.left) || el.offsetLeft) + r0.left - r1.left);
					el.style.top = P((parseFloat(s.top) || el.offsetTop) + r0.top - r1.top);
					el.style.removeProperty("right");
					el.style.removeProperty("bottom");
				}
				const html = clean(el).outerHTML;
				el.remove();
				// 원본에도 같은 차례로: 옛 자리에서 지우고 → over 뒤에 넣고 → 아래면 over 앞으로. 길은 앞의 것을 한 뒤의 문서에서 잰다 (edits.ts batch)
				together(() => {
					post({ t: "remove", path: from });
					post({ t: "after", path: pathOf(over), html });
					over.after(el);
					if (below) { post({ t: "order", path: pathOf(el), to: [...p.children].indexOf(over) }); over.before(el); }
				});
			}
			keep(el);
			select(el);
		}
	};
	// ── 도형 병합 · 점 편집 · 모양 변경 ── PowerPoint 「도형 서식 › 도형 병합 · 도형 편집 › 점 편집 · 도형 모양 변경」 (2026.12.01)
	//   사용자 지정 도형  data-shape="custom" + data-path(0~1 로 맞춘 고리들, 「점 점 …;다음 고리」). clip-path: path(evenodd …) 로 그리고 크기가 바뀌면 다시 깎는다 (reshape).
	//                     점 하나는 「x,y」(꼭짓점) 또는 「x,y,ix,iy,ox,oy[,s|t]」 — 들어오는(i) · 나가는(o) 베지어 손잡이와 점 종류(s 부드러운 점 · t 직선 점 · 없으면 꼭짓점).
	//                     두 점 사이는 앞 점의 나가는 손잡이나 뒤 점의 들어오는 손잡이가 점에서 떨어져 있으면 곡선이다 (2026.12.02 · 전에는 꺾은선만).
	//                     내보내면 PowerPoint 자유형(custGeom · lnTo · cubicBezTo)이 된다. 윤곽선 · 그림자는 모양을 따라 그린다 (아래 「모양 도형의 윤곽선 · 그림자」)
	//   병합              고른 도형마다 꼭짓점 고리(쪽 px · 곡선은 꺾은선으로 편다)를 앱에 보내고(mergeGeo), 앱이 불 연산한 조각(mergeApply)으로 바꾼다 — 계산 라이브러리는 앱에 있다 (merge.ts)
	//   점 편집           꼭짓점 · 손잡이 끌기, 선분 Ctrl+클릭은 점 추가 · 점 Ctrl+클릭 · Delete 는 점 삭제. 우클릭하면 앱이 점 편집 메뉴를 연다(menu pt → ptOp).
	//                     다른 도형이면 먼저 사용자 지정 도형으로 바꾼다 (PowerPoint 와 같다). 돌리거나 뒤집은 도형도 된다 — 손잡이 자리 · 끈 거리를 도형 안 좌표로 돌려 잰다 (ptFrame)
	//   모양 변경         shapeTo — 꼴(data-shape · 둥근 모서리)만 바꾸고 채우기 · 윤곽선 · 글 · 자리 · 크기는 그대로 둔다
	const isGeom = (k) => !!GEOM[k] || k === "custom";
	const near = (a, b) => Math.abs(a - b) < 1e-6;
	const node = (x, y) => ({ x, y, ix: x, iy: y, ox: x, oy: y, k: "c" });
	/** a → b 선분이 곡선인가 (curved(n, n) 은 「n 에 손잡이가 있는가」) */
	const curved = (a, b) => !near(a.ox, a.x) || !near(a.oy, a.y) || !near(b.ix, b.x) || !near(b.iy, b.y);
	const parseNodes = (d) => (d || "").split(";").map((r) => r.trim().split(/\s+/).map((tok) => {
		const p = tok.split(","), k = /^[st]$/.test(p[p.length - 1]) ? p.pop() : "c", n = p.map(Number);
		if (!n.every(Number.isFinite)) return null;
		if (n.length === 2) return { ...node(n[0], n[1]), k };
		return n.length === 6 ? { x: n[0], y: n[1], ix: n[2], iy: n[3], ox: n[4], oy: n[5], k } : null;
	})).filter((r) => r.every(Boolean) && (r.length >= 3 || (r.length === 2 && (curved(r[0], r[1]) || curved(r[1], r[0])))));
	const R4 = (v) => Math.round(v * 10000) / 10000;
	const fmtNodes = (rings) => rings.map((r) => r.map((n) => (n.k === "c" && !curved(n, n) ? `${R4(n.x)},${R4(n.y)}` : [n.x, n.y, n.ix, n.iy, n.ox, n.oy].map(R4).join(",") + (n.k === "c" ? "" : "," + n.k))).join(" ")).join(";");
	/** a → b 곡선 위 점 (0 ≤ t ≤ 1) */
	const bezAt = (a, b, t) => { const u = 1 - t; return [u * u * u * a.x + 3 * u * u * t * a.ox + 3 * u * t * t * b.ix + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * a.oy + 3 * u * t * t * b.iy + t * t * t * b.y]; };
	/** 고리를 꺾은선으로 편다 — 곡선 선분은 n 토막. 병합 · 상자 맞추기가 쓴다 */
	const flatRing = (r, n = 16) => r.flatMap((a, i) => { const b = r[(i + 1) % r.length]; return curved(a, b) ? Array.from({ length: n }, (_, k) => bezAt(a, b, k / n)) : [[a.x, a.y]]; });
	const parseD = (d) => parseNodes(d).map((r) => flatRing(r)).filter((r) => r.length >= 3);
	const fmtD = (rings) => fmtNodes(rings.map((r) => r.map(([x, y]) => node(x, y))));
	const f1 = (v) => Math.round(v * 10) / 10;
	/** 고리들 → SVG 경로(px) */
	const ringsD = (rings, w, h) => rings.map((r) => `M${f1(r[0].x * w)} ${f1(r[0].y * h)}` + r.map((a, i) => {
		const b = r[(i + 1) % r.length];
		return curved(a, b) ? ` C${f1(a.ox * w)} ${f1(a.oy * h)} ${f1(b.ix * w)} ${f1(b.iy * h)} ${f1(b.x * w)} ${f1(b.y * h)}` : ` L${f1(b.x * w)} ${f1(b.y * h)}`;
	}).join("") + " Z").join(" ");
	const customClip = (d, w, h) => `path(evenodd, '${ringsD(parseNodes(d), w, h)}')`;
	/** 모양 도형의 윤곽 경로(px) — 사용자 지정 도형 · 모양 도형. 아니면 null */
	const shapeD = (el, w, h) => {
		const k = el.getAttribute("data-shape");
		if (k === "custom") return ringsD(parseNodes(el.getAttribute("data-path")), w, h);
		return GEOM[k] ? "M" + geomPts(k, w, h, adjOf(el, k)).map(([x, y]) => `${f1(x)} ${f1(y)}`).join(" L") + " Z" : null;
	};
	/** 도형의 꼭짓점 고리 — 돌리기 전 상자 안 px (local). 타원 · 둥근 모서리 · 곡선은 꺾은선으로 */
	const localRings = (el) => {
		const w = el.offsetWidth, h = el.offsetHeight, k = el.getAttribute("data-shape"), s = css(el);
		if (k === "custom") return parseD(el.getAttribute("data-path")).map((r) => r.map(([x, y]) => [x * w, y * h]));
		if (GEOM[k]) return [geomPts(k, w, h, adjOf(el, k))];
		const rad = s.borderTopLeftRadius || "0";
		const ell = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
		if (rad.includes("%") && parseFloat(rad) >= 50) return [ell(w / 2, h / 2, w / 2, h / 2, 0, Math.PI * 2, 64).slice(0, -1)];
		const r = Math.min(parseFloat(rad) || 0, w / 2, h / 2);
		if (r < 0.5) return [[[0, 0], [w, 0], [w, h], [0, h]]];
		const q = Math.PI / 2;
		return [[...ell(w - r, r, r, r, -q, 0, 8), ...ell(w - r, h - r, r, r, 0, q, 8), ...ell(r, h - r, r, r, q, 2 * q, 8), ...ell(r, r, r, r, 2 * q, 3 * q, 8)]];
	};
	/** 점 편집을 시작할 때의 점들 (0~1) — 타원은 부드러운 점 넷, 둥근 네모는 모서리마다 곡선 하나 (PowerPoint 와 같다). 그 밖은 꼭짓점 고리 */
	const KAPPA = 0.5523;
	const nodeRings = (el) => {
		const w = el.offsetWidth || 1, h = el.offsetHeight || 1, k = el.getAttribute("data-shape"), rad = css(el).borderTopLeftRadius || "0";
		if (k === "custom") return parseNodes(el.getAttribute("data-path"));
		const N = (x, y, ix, iy, ox, oy, kind = "c") => ({ x: x / w, y: y / h, ix: ix / w, iy: iy / h, ox: ox / w, oy: oy / h, k: kind });
		if (!GEOM[k] && rad.includes("%") && parseFloat(rad) >= 50) {
			const a = (w / 2) * KAPPA, b = (h / 2) * KAPPA;
			return [[N(w / 2, 0, w / 2 - a, 0, w / 2 + a, 0, "s"), N(w, h / 2, w, h / 2 - b, w, h / 2 + b, "s"), N(w / 2, h, w / 2 + a, h, w / 2 - a, h, "s"), N(0, h / 2, 0, h / 2 + b, 0, h / 2 - b, "s")]];
		}
		const r = GEOM[k] ? 0 : Math.min(parseFloat(rad) || 0, w / 2, h / 2);
		if (r >= 0.5) {
			const c = r * KAPPA;
			return [[N(r, 0, r - c, 0, r, 0), N(w - r, 0, w - r, 0, w - r + c, 0), N(w, r, w, r - c, w, r), N(w, h - r, w, h - r, w, h - r + c),
				N(w - r, h, w - r + c, h, w - r, h), N(r, h, r, h, r - c, h), N(0, h - r, 0, h - r + c, 0, h - r), N(0, r, 0, r, 0, r - c)]];
		}
		return localRings(el).map((ring) => ring.map(([x, y]) => node(x / w, y / h)));
	};
	/** 쪽 px 고리 — 자리 · 돌리기를 넣는다 */
	const slideRings = (el) => {
		const b = posBox(el), a = (rotOf(el) * Math.PI) / 180, cx = b.w / 2, cy = b.h / 2, cs = Math.cos(a), sn = Math.sin(a);
		return localRings(el).map((r) => r.map(([x, y]) => [b.x + cx + (x - cx) * cs - (y - cy) * sn, b.y + cy + (x - cx) * sn + (y - cy) * cs]));
	};
	/** 병합 요청 — 고른 도형이 둘 이상이고 모두 절대 위치 상자일 때. 첫째가 처음 고른 것이다 (빼기의 기준 · 결과 서식) */
	const mergeReq = (op) => {
		const all = picks().map(shapeOf).filter((x, i, a) => a.indexOf(x) === i && x !== root && movable(x));
		if (all.length < 2) return;
		post({ t: "mergeGeo", op, paths: all.map(pathOf), shapes: all.map(slideRings) });
	};
	/** 병합 결과로 바꾼다 — 첫째의 서식(채우기 · 윤곽선 · 그림자 · 투명도 · 글)을 따른 사용자 지정 도형. 조각이 여럿이면 글은 비운다.
	 *  2026.12.02 : 윤곽선 · 그림자도 남긴다 (PowerPoint 와 같다) — 전에는 네모로 그려져 걷었다 */
	const mergeApply = (v) => {
		const src = (v?.paths || []).map(atPath).filter((x) => x && x !== root);
		const pieces = (v?.pieces || []).filter((p) => p && p.d && p.w > 0 && p.h > 0);
		if (src.length < 2 || !pieces.length) return;
		const first = src[0];
		const make = (p, keepText) => {
			const c = clean(first);
			for (const k of ["clip-path", "border-radius", "transform", "rotate"]) c.style.removeProperty(k);
			Object.assign(c.style, { position: "absolute", left: P(p.x), top: P(p.y), width: P(p.w), height: P(p.h), boxSizing: "border-box" });
			c.style.setProperty("clip-path", customClip(p.d, p.w, p.h));
			c.setAttribute("data-shape", "custom");
			c.setAttribute("data-path", p.d);
			c.removeAttribute("data-name");
			// 조각이 여럿이면 id 가 겹친다 — 하나일 때만 첫 도형의 id 를 잇는다
			if (!keepText) c.removeAttribute("id");
			if (!keepText) c.innerHTML = `<p style="margin:0;width:100%"></p>`;
			return c;
		};
		const made = [];
		together(() => {
			let anchor = first;
			for (const p of pieces) {
				const c = make(p, pieces.length === 1);
				post({ t: "after", path: pathOf(anchor), html: c.outerHTML });
				anchor.after(c);
				anchor = c;
				made.push(c);
			}
			for (const el of src) { post({ t: "remove", path: pathOf(el) }); el.remove(); }
			later = made[0];
		});
		select(made[0], made.slice(1));
	};
	/** 도형 모양 변경 — kind 는 삽입 › 도형의 이름 (rect · round · ellipse · GEOM 의 모양). 점 편집 중이었으면 끝낸다.
	 *  네모는 border-radius 0 을 적는다 — 비우면 class 의 둥근 모서리가 되살아나 네모가 되지 않는다 */
	const shapeTo = (el, kind) => {
		if (!el || el === root || !canMove(el) || el.matches(NOTEXT) || el.hasAttribute("data-arrow") || el.hasAttribute("data-group")) return;
		if (!GEOM[kind] && !["rect", "round", "ellipse"].includes(kind)) return;
		if (pts?.el === el) pts = null;
		const geo = !!GEOM[kind];
		together(() => {
			if (geo) el.setAttribute("data-shape", kind); else el.removeAttribute("data-shape");
			el.removeAttribute("data-path");
			// 조절값은 꼴마다 뜻이 달라 걷는다 (새 꼴의 기본값으로)
			el.removeAttribute("data-adj");
			post({ t: "attr", path: pathOf(el), attrs: { "data-shape": geo ? kind : null, "data-path": null, "data-adj": null } });
			setStyle(el, { "clip-path": geo ? clipOf(kind, el.offsetWidth, el.offsetHeight) : "", "border-radius": kind === "ellipse" ? "50%" : kind === "round" ? "16px" : geo ? "" : "0" });
		});
	};

	// ── 조절점 ── (2026.12.04) PowerPoint 의 노란 조절점. 도형 하나를 고르면 그 꼴을 바꾸는 점이 선다
	//   모양 도형   조절값(data-adj · PowerPoint adj)을 바꾼다. 삼각형 꼭짓점 · 평행 사변형 기울기 · 화살촉 길이 · 화살표 몸통 두께 …
	//   네모 · 그림  모서리 둥글기(border-radius px). 위 변을 따라 끌면 모서리가 둥글어진다 (PowerPoint 둥근 사각형 · Figma 모서리 반경)
	// 끄는 동안은 이 창만 바꾸고 놓을 때 원본에 한 번 쓴다. 서식 창의 밀대도 같은 값을 바꾼다 (명령 adj)
	// 손잡이마다 at: 도형 안 자리(px), val: 끈 자리 → 조절값, max: 조절값의 끝. w · h 는 도형 크기, s 는 짧은 변
	const ADJ_H = {
		triangle: [{ at: (w, h, s, a) => [w * A(a[0], 100000), 0], val: (x, y, w) => (x / w) * 100000, max: () => 100000 }],
		parallelogram: [{ at: (w, h, s, a) => [Math.min(s * A(a[0], Infinity), w), 0], val: (x, y, w, h, s) => (x / s) * 100000, max: (w, h, s) => (100000 * w) / s }],
		trapezoid: [{ at: (w, h, s, a) => [Math.min(s * A(a[0], Infinity), w / 2), 0], val: (x, y, w, h, s) => (x / s) * 100000, max: (w, h, s) => (50000 * w) / s }],
		chevron: [{ at: (w, h, s, a) => [w - Math.min(s * A(a[0], Infinity), w), 0], val: (x, y, w, h, s) => ((w - x) / s) * 100000, max: (w, h, s) => (100000 * w) / s }],
		rightArrow: [
			{ at: (w, h, s, a) => [0, h / 2 - (h * A(a[0], 100000)) / 2], val: (x, y, w, h) => ((h / 2 - y) * 2 * 100000) / h, max: () => 100000 },
			{ at: (w, h, s, a) => [w - Math.min(s * A(a[1], Infinity), w), 0], val: (x, y, w, h, s) => ((w - x) / s) * 100000, max: (w, h, s) => (100000 * w) / s },
		],
		leftArrow: [
			{ at: (w, h, s, a) => [w, h / 2 - (h * A(a[0], 100000)) / 2], val: (x, y, w, h) => ((h / 2 - y) * 2 * 100000) / h, max: () => 100000 },
			{ at: (w, h, s, a) => [Math.min(s * A(a[1], Infinity), w), 0], val: (x, y, w, h, s) => (x / s) * 100000, max: (w, h, s) => (100000 * w) / s },
		],
		upArrow: [
			{ at: (w, h, s, a) => [w / 2 - (w * A(a[0], 100000)) / 2, h], val: (x, y, w) => ((w / 2 - x) * 2 * 100000) / w, max: () => 100000 },
			{ at: (w, h, s, a) => [0, Math.min(s * A(a[1], Infinity), h)], val: (x, y, w, h, s) => (y / s) * 100000, max: (w, h, s) => (100000 * h) / s },
		],
		downArrow: [
			{ at: (w, h, s, a) => [w / 2 - (w * A(a[0], 100000)) / 2, 0], val: (x, y, w) => ((w / 2 - x) * 2 * 100000) / w, max: () => 100000 },
			{ at: (w, h, s, a) => [0, h - Math.min(s * A(a[1], Infinity), h)], val: (x, y, w, h, s) => ((h - y) / s) * 100000, max: (w, h, s) => (100000 * h) / s },
		],
	};
	ADJ_H.hexagon = ADJ_H.trapezoid;
	ADJ_H.homePlate = ADJ_H.chevron;
	// 모서리 둥글기: 값은 반지름 px, 끝은 짧은 변의 반 (알약 꼴)
	const RADIUS_H = [{ at: (w, h, s, a) => [a[0], 0], val: (x) => x, max: (w, h, s) => s / 2 }];
	/** 지금 모서리 반지름(px): % 는 짧은 변에 대어 px 로 */
	const radOf = (b) => {
		const v = css(b).borderTopLeftRadius || "0", n = parseFloat(v) || 0, s = Math.min(b.offsetWidth, b.offsetHeight);
		return Math.min(v.includes("%") ? (n / 100) * s : n, s / 2);
	};
	/** 모서리를 둥글릴 수 있는 상자: 바탕 · 네 변 윤곽선 · 그림이 있는 네모. 타원 · 선 · 표 · 차트 · 아이콘 · 묶음은 아니다 */
	const roundable = (b) => {
		if (b.hasAttribute("data-shape") || b.hasAttribute("data-arrow") || b.hasAttribute("data-group") || chartBox(b)) return false;
		if (b.tagName !== "IMG" && b.matches(NOTEXT)) return false;
		const s = css(b), rad = s.borderTopLeftRadius || "";
		if (rad.includes("%") && parseFloat(rad) >= 50) return false;
		if (b.tagName === "IMG") return true;
		const full = ["Top", "Right", "Bottom", "Left"].every((k) => s["border" + k + "Style"] !== "none" && parseFloat(s["border" + k + "Width"]) > 0);
		return !!color(s.backgroundColor) || s.backgroundImage !== "none" || full;
	};
	/** 그 상자의 조절점: kind(모양 이름 · radius) · 지금 값 · 손잡이들. 없으면 null */
	const adjSpec = (b) => {
		if (!b || b === root || !canMove(b)) return null;
		const k = b.getAttribute("data-shape");
		if (ADJ_H[k]) return { kind: k, a: adjOf(b, k), hs: ADJ_H[k] };
		return roundable(b) ? { kind: "radius", a: [radOf(b)], hs: RADIUS_H } : null;
	};
	/** 서식 창에 보일 조절값: 값과 끝 (서식 창이 밀대를 그린다) */
	const adjInfo = (b) => {
		const sp = adjSpec(b);
		if (!sp) return null;
		const w = b.offsetWidth, h = b.offsetHeight, s = Math.min(w, h) || 1;
		return { kind: sp.kind, a: sp.a.map((v) => Math.round(v)), max: sp.hs.map((hd) => Math.max(0, Math.round(hd.max(w, h, s)))) };
	};
	/** 조절점을 달 상자: 하나만 골랐고 끄는 중이 아니고 화면에서 너무 작지 않을 때 */
	const adjFor = () => {
		if (mode !== "edit" || edit || more.length || pts || !sel?.isConnected || drag || size || turn || band || place) return null;
		const b = shapeOf(sel);
		if (!b || b === root || cropping === b || tfOf(b).rest || b.offsetWidth < scr(24) || b.offsetHeight < scr(24)) return null;
		return adjSpec(b) ? b : null;
	};
	let adjDrag = null;
	const adjEls = [];
	const placeAdj = () => {
		const b = adjDrag ? adjDrag.el : adjFor();
		const sp = b && (adjDrag ? { ...adjDrag.sp, a: adjDrag.a } : adjSpec(b));
		const n = sp ? sp.hs.length : 0;
		while (adjEls.length < n) {
			const h = document.createElement("div");
			h.className = "adj";
			h.dataset.i = String(adjEls.length);
			ui.appendChild(h);
			adjEls.push(h);
		}
		adjEls.forEach((h, i) => { h.style.display = i < n ? "block" : "none"; });
		if (!n) return;
		const F = ptFrame(b), s = Math.min(F.w, F.h);
		sp.hs.forEach((hd, i) => {
			let [x, y] = hd.at(F.w, F.h, s, sp.a);
			// 둥글지 않은 네모: 모서리 크기 손잡이와 겹치지 않게 위 변을 따라 조금 안쪽에 둔다
			if (sp.kind === "radius") x = Math.max(x, Math.min(scr(14), F.w / 2));
			// 크기 손잡이(모서리 · 변 가운데) 위에 오면 도형 가운데 쪽으로 비켜 둔다. 조절점이 먼저 잡혀 그 손잡이로 크기를 못 바꾸게 된다
			// (삼각형 꼭짓점 기본값은 위 가운데 손잡이와 같은 자리다). 보이는 자리만 옮긴다: 끌기는 끈 만큼을 값 자리에 더하므로 튀지 않는다
			const d = scr(12);
			if ([0, 0.5, 1].some((u) => [0, 0.5, 1].some((v) => (u !== 0.5 || v !== 0.5) && Math.hypot(x - u * F.w, y - v * F.h) < d))) {
				const dx = F.w / 2 - x, dy = F.h / 2 - y, L = Math.hypot(dx, dy) || 1, k = Math.min(d * 1.4, L) / L;
				x += dx * k;
				y += dy * k;
			}
			const [X, Y] = toScreen(F, x / F.w, y / F.h);
			adjEls[i].style.left = X + "px";
			adjEls[i].style.top = Y + "px";
		});
	};
	/** 조절값을 이 창에 그린다 (원본에는 안 쓴다) */
	const adjPaint = (el, kind, a) => {
		if (kind === "radius") return void el.style.setProperty("border-radius", P(a[0]));
		el.setAttribute("data-adj", a.map(Math.round).join(" "));
		el.style.setProperty("clip-path", clipOf(kind, el.offsetWidth, el.offsetHeight, a));
	};
	/** 조절값을 원본에 쓴다: 기본값과 같으면 data-adj 를 걷는다. holdPost(서식 창 밀대를 끄는 중)면 이 창만 */
	const adjSet = (el, kind, a) => {
		if (holdPost) { adjPaint(el, kind, a); placeHandles(); return; }
		if (kind === "radius") return setStyle(el, { "border-radius": P(a[0]) });
		const v = a.map(Math.round), plain = v.every((x, i) => x === ADJ[kind][i]);
		together(() => {
			if (plain) el.removeAttribute("data-adj"); else el.setAttribute("data-adj", v.join(" "));
			post({ t: "attr", path: pathOf(el), attrs: { "data-adj": plain ? null : v.join(" ") } });
			setStyle(el, { "clip-path": clipOf(kind, el.offsetWidth, el.offsetHeight, v) });
		});
	};
	/** 서식 창 밀대: v { i, v } 는 i 째 조절값을 v 로, v { i, p } 는 그 도형의 끝값에 대한 p % 로.
	 *  값 칸은 % 를 보낸다. 칸에 치다가 다른 도형을 누르면 칸을 연 도형(at)에 들어가는데, 끝값은 도형 크기마다 달라 % 를 그 도형에서 센다 */
	const adjCmd = (v, at) => {
		const b = at ? (at === root ? null : shapeOf(at)) : sel && !more.length ? shapeOf(sel) : null, sp = adjSpec(b);
		if (!sp || !sp.hs[v?.i]) return;
		const w = b.offsetWidth, h = b.offsetHeight, s = Math.min(w, h) || 1, a = [...sp.a];
		const max = sp.hs[v.i].max(w, h, s);
		a[v.i] = v.p != null ? (Math.min(100, Math.max(0, +v.p || 0)) / 100) * max : Math.min(Math.max(0, +v.v || 0), max);
		adjSet(b, sp.kind, a);
	};
	const adjDown = (e, h) => {
		const b = adjFor(), sp = adjSpec(b), i = +h.dataset.i;
		if (!sp || !sp.hs[i]) return;
		const F = ptFrame(b);
		adjDrag = { el: b, sp, i, F, p0: sp.hs[i].at(F.w, F.h, Math.min(F.w, F.h), sp.a), cx: e.clientX, cy: e.clientY, a: [...sp.a], style0: b.getAttribute("style"), adj0: b.getAttribute("data-adj"), moved: false };
		try { document.documentElement.setPointerCapture(e.pointerId); } catch {}
	};
	/** 끈 만큼을 도형 안 좌표로 돌려(돌리기 · 뒤집기) 잡은 자리에 더한다. 누른 자리가 손잡이 가운데에서 비껴 있어도 값이 튀지 않는다 */
	const adjMove = (e) => {
		const g = adjDrag;
		if (!g.moved && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < scr(2)) return;
		g.moved = true;
		const [ax, ay] = toLocal(g.F, g.cx, g.cy), [bx, by] = toLocal(g.F, e.clientX, e.clientY);
		const W = g.F.w, H = g.F.h, s = Math.min(W, H), hd = g.sp.hs[g.i];
		const x = g.p0[0] + (bx - ax) * W, y = g.p0[1] + (by - ay) * H;
		g.a[g.i] = Math.min(Math.max(0, hd.val(x, y, W, H, s)), hd.max(W, H, s));
		adjPaint(g.el, g.sp.kind, g.a);
		placeHandles();
	};
	const adjUp = () => {
		const g = adjDrag;
		adjDrag = null;
		if (!g.moved || !g.el.isConnected) return void placeHandles();
		adjSet(g.el, g.sp.kind, g.a);
	};
	const adjCancel = () => {
		const g = adjDrag;
		adjDrag = null;
		if (g.style0 == null) g.el.removeAttribute("style"); else g.el.setAttribute("style", g.style0);
		if (g.adj0 == null) g.el.removeAttribute("data-adj"); else g.el.setAttribute("data-adj", g.adj0);
		placeHandles();
	};

	// 점 편집 — pts: 고치는 도형 · 고른 점(cur { ri, pi } — 그 점의 손잡이를 보인다)
	let pts = null, ptDrag = null;
	const ptHandles = [];
	const ptLines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	ptLines.setAttribute("style", "position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;display:none");
	ui.appendChild(ptLines);
	/** 도형 안 좌표(0~1) ↔ 창 좌표. 돌리기 · 뒤집기는 가운데를 축으로 한다 — transform 의 rotate() scaleX(-1) 차례대로 뒤집은 뒤 돌린다 */
	const ptFrame = (el) => {
		const S = root.getBoundingClientRect(), b = posBox(el), p = tfOf(el), a = (p.rot * Math.PI) / 180;
		const w = el.offsetWidth || 1, h = el.offsetHeight || 1;
		return { w, h, cx: S.left + b.x + w / 2, cy: S.top + b.y + h / 2, cs: Math.cos(a), sn: Math.sin(a), fx: p.x ? -1 : 1, fy: p.y ? -1 : 1 };
	};
	const toScreen = (F, x, y) => { const lx = (x - 0.5) * F.w * F.fx, ly = (y - 0.5) * F.h * F.fy; return [F.cx + lx * F.cs - ly * F.sn, F.cy + lx * F.sn + ly * F.cs]; };
	const toLocal = (F, X, Y) => { const dx = X - F.cx, dy = Y - F.cy, lx = dx * F.cs + dy * F.sn, ly = -dx * F.sn + dy * F.cs; return [(lx * F.fx) / F.w + 0.5, (ly * F.fy) / F.h + 0.5]; };
	const drawPts = () => {
		for (const h of ptHandles) h.remove();
		ptHandles.length = 0;
		ptLines.style.display = "none";
		if (!pts || !pts.el.isConnected || mode !== "edit" || sel !== pts.el) { if (pts && sel !== pts.el) pts = null; return; }
		const F = ptFrame(pts.el), rings = parseNodes(pts.el.getAttribute("data-path"));
		if (pts.cur && !rings[pts.cur.ri]?.[pts.cur.pi]) pts.cur = null;
		const dot = (X, Y, data, kind) => {
			const d = document.createElement("div"), hd = kind === "hd", sz = scr(hd ? 8 : 9);
			d.className = "h pt";
			for (const [k, v] of Object.entries(data)) d.dataset[k] = v;
			Object.assign(d.style, { left: X + "px", top: Y + "px", width: sz + "px", height: sz + "px", margin: `${-sz / 2}px 0 0 ${-sz / 2}px`, background: hd ? "#fff" : kind === "on" ? "#e5482d" : "#000", borderColor: hd ? "#000" : "#fff", borderRadius: "0", cursor: "move" });
			ui.appendChild(d);
			ptHandles.push(d);
		};
		let lines = "";
		rings.forEach((r, ri) => r.forEach((n, pi) => {
			const [X, Y] = toScreen(F, n.x, n.y), on = !!pts.cur && pts.cur.ri === ri && pts.cur.pi === pi;
			// 고른 점의 손잡이 — 점에서 떨어진 것만 (곧은 선분 쪽 손잡이는 점 위에 겹쳐 있다)
			if (on) for (const s of ["i", "o"]) {
				if (near(n[s + "x"], n.x) && near(n[s + "y"], n.y)) continue;
				const [HX, HY] = toScreen(F, n[s + "x"], n[s + "y"]);
				lines += `<line x1="${X}" y1="${Y}" x2="${HX}" y2="${HY}"/>`;
				dot(HX, HY, { ri, pi, side: s }, "hd");
			}
			dot(X, Y, { ri, pi }, on ? "on" : "pt");
		}));
		if (lines) { ptLines.innerHTML = `<g stroke="#e5482d" stroke-width="${scr(1)}">${lines}</g>`; ptLines.style.display = ""; }
	};
	/** 점 편집 켜고 끄기 — 사용자 지정 도형이 아니면 먼저 바꾼다(지금 모양 그대로의 점으로). 흐름 배치 · 돌린 도형도 된다 (2026.12.02) */
	const pointsToggle = () => {
		const el = sel && turnOf(sel);
		if (pts) { pts = null; drawPts(); placeHandles(); return announce(); }
		if (!el || el === root || el.matches(NOTEXT) || el.hasAttribute("data-arrow") || el.hasAttribute("data-group")) return;
		if (el.getAttribute("data-shape") !== "custom") {
			const w = el.offsetWidth, h = el.offsetHeight, d = fmtNodes(nodeRings(el));
			together(() => {
				el.setAttribute("data-shape", "custom");
				el.setAttribute("data-path", d);
				el.removeAttribute("data-adj");
				post({ t: "attr", path: pathOf(el), attrs: { "data-shape": "custom", "data-path": d, "data-adj": null } });
				// 윤곽선 · 그림자는 남긴다 — 모양을 따라 그린다 (2026.12.02 · 전에는 네모 상자 것이라 걷었다)
				setStyle(el, { "clip-path": customClip(d, w, h), "border-radius": "" });
			});
		}
		if (sel !== el) select(el);
		pts = { el, cur: null };
		placeHandles();
		announce();
	};
	/** 꼭짓점 · 손잡이를 끈다. 원본에는 놓을 때 쓴다 (ptUp) — 끄는 동안은 이 창의 data-path · clip-path 만 바꾼다 */
	const ptMove = (e) => {
		const g = ptDrag, n = g.rings[g.ri][g.pi], n0 = g.n0;
		if (!g.moved && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < scr(2)) return;
		g.moved = true;
		const [ax, ay] = toLocal(g.F, g.cx, g.cy), [bx, by] = toLocal(g.F, e.clientX, e.clientY), dx = bx - ax, dy = by - ay;
		if (!g.side) Object.assign(n, { x: n0.x + dx, y: n0.y + dy, ix: n0.ix + dx, iy: n0.iy + dy, ox: n0.ox + dx, oy: n0.oy + dy });
		else {
			const s = g.side, o = s === "i" ? "o" : "i", W = g.F.w, H = g.F.h;
			n[s + "x"] = n0[s + "x"] + dx;
			n[s + "y"] = n0[s + "y"] + dy;
			// 부드러운 점은 맞은편 손잡이를 같은 길이로 마주 세우고, 직선 점은 맞은편 길이는 두고 방향만 맞춘다. 꼭짓점은 따로 논다 (PowerPoint 와 같다)
			if (n.k !== "c") {
				const vx = (n[s + "x"] - n.x) * W, vy = (n[s + "y"] - n.y) * H, len = Math.hypot(vx, vy);
				const keep = n.k === "s" ? len : Math.hypot((n0[o + "x"] - n.x) * W, (n0[o + "y"] - n.y) * H);
				if (len > 0.01) { n[o + "x"] = n.x - ((vx / len) * keep) / W; n[o + "y"] = n.y - ((vy / len) * keep) / H; }
			}
		}
		const d = fmtNodes(g.rings);
		g.el.setAttribute("data-path", d);
		g.el.style.setProperty("clip-path", customClip(d, g.F.w, g.F.h));
		drawPts();
	};
	const ptUp = () => {
		const g = ptDrag;
		ptDrag = null;
		if (!g.moved) return void drawPts();
		ptCommit(g.el, g.rings, g.F);
	};
	/** 고친 점들을 원본에 쓴다 — 점이 상자 밖으로 나갔거나 상자가 남으면 상자를 모양에 맞춰 늘이고 줄인다 (PowerPoint 자유형과 같다).
	 *  돌리거나 뒤집은 도형은 새 상자 가운데가 옮긴 만큼을 쪽 방향으로 돌려 left · top 을 민다 — 그래야 건드리지 않은 점이 제자리에 남는다 */
	const ptCommit = (el, rings, F = ptFrame(el)) => {
		const w = F.w, h = F.h, p = posOf(el), all = rings.flatMap((r) => flatRing(r, 24));
		const x0 = Math.min(...all.map((q) => q[0])), y0 = Math.min(...all.map((q) => q[1])), x1 = Math.max(...all.map((q) => q[0])), y1 = Math.max(...all.map((q) => q[1]));
		const sx = x1 - x0 || 1, sy = y1 - y0 || 1, nw = Math.max(1, sx * w), nh = Math.max(1, sy * h);
		const fx = (v) => (v - x0) / sx, fy = (v) => (v - y0) / sy;
		const d = fmtNodes(rings.map((r) => r.map((n) => ({ ...n, x: fx(n.x), ix: fx(n.ix), ox: fx(n.ox), y: fy(n.y), iy: fy(n.iy), oy: fy(n.oy) }))));
		const lx = ((x0 + x1) / 2 - 0.5) * w * F.fx, ly = ((y0 + y1) / 2 - 0.5) * h * F.fy;
		const dx = lx * F.cs - ly * F.sn, dy = lx * F.sn + ly * F.cs;
		// 칸 값은 그린 크기다 — 안쪽 여백 · 테두리가 크기에 더해지는 상자면 그만큼 뺀다 (dim 과 같다)
		const s = css(el), cw = (parseFloat(s.width) || w) + nw - w, ch = (parseFloat(s.height) || h) + nh - h;
		together(() => {
			el.setAttribute("data-path", d);
			post({ t: "attr", path: pathOf(el), attrs: { "data-path": d } });
			setStyle(el, { ...(p.rel ? { position: "relative" } : {}), left: P(p.l + dx + (w - nw) / 2), top: P(p.t + dy + (h - nh) / 2), width: P(cw), height: P(ch), "clip-path": customClip(d, nw, nh) });
		});
		placeHandles();
	};
	/** 창 자리 (X, Y) 가까이(화면 8px)의 선분 — { ri, pi(앞 점), t(선분 위 자리 0~1), curved } 또는 null */
	const segAt = (X, Y) => {
		if (!pts || !pts.el.isConnected) return null;
		const F = ptFrame(pts.el), rings = parseNodes(pts.el.getAttribute("data-path"));
		let best = null;
		rings.forEach((r, ri) => r.forEach((a, pi) => {
			const b = r[(pi + 1) % r.length], cv = curved(a, b), N = cv ? 48 : 1;
			let prev = toScreen(F, a.x, a.y);
			for (let k = 1; k <= N; k++) {
				const q = cv ? bezAt(a, b, k / N) : [b.x, b.y], cur = toScreen(F, q[0], q[1]);
				const vx = cur[0] - prev[0], vy = cur[1] - prev[1], L2 = vx * vx + vy * vy || 1;
				const u = Math.max(0, Math.min(1, ((X - prev[0]) * vx + (Y - prev[1]) * vy) / L2));
				const dist = Math.hypot(prev[0] + vx * u - X, prev[1] + vy * u - Y);
				if (dist < scr(8) && (!best || dist < best.d)) best = { ri, pi, t: (k - 1 + u) / N, curved: cv, d: dist };
				prev = cur;
			}
		}));
		return best;
	};
	/** 점 편집 명령 — 앱의 점 편집 메뉴(우클릭) · Ctrl+클릭 · Delete. PowerPoint 와 같은 이름:
	 *  add 점 추가 · del 점 삭제 · smooth 부드러운 점 · straight 직선 점 · corner 꼭짓점 · line 직선 선분 · curve 곡선 선분 · exit 점 편집 끝내기 */
	const ptOp = (v) => {
		if (!v || !pts || !pts.el.isConnected) return;
		if (v.op === "exit") return pointsToggle();
		const el = pts.el, F = ptFrame(el), W = F.w, H = F.h, rings = parseNodes(el.getAttribute("data-path")), r = rings[v.ri], n = r?.[v.pi];
		if (!n) return;
		const nx = r[(v.pi + 1) % r.length], pv = r[(v.pi - 1 + r.length) % r.length];
		if (v.op === "add") {
			// 곡선이면 그 자리에서 둘로 나눈다(드 카스텔조) — 모양은 그대로이고 새 점은 부드러운 점
			const t = Math.min(0.99, Math.max(0.01, +v.t || 0.5));
			const L = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
			let m;
			if (curved(n, nx)) {
				const a = L([n.x, n.y], [n.ox, n.oy]), b = L([n.ox, n.oy], [nx.ix, nx.iy]), c = L([nx.ix, nx.iy], [nx.x, nx.y]), ab = L(a, b), bc = L(b, c), q = L(ab, bc);
				[n.ox, n.oy] = a;
				[nx.ix, nx.iy] = c;
				m = { x: q[0], y: q[1], ix: ab[0], iy: ab[1], ox: bc[0], oy: bc[1], k: "s" };
			} else { const q = L([n.x, n.y], [nx.x, nx.y]); m = node(q[0], q[1]); }
			r.splice(v.pi + 1, 0, m);
			pts.cur = { ri: v.ri, pi: v.pi + 1 };
		} else if (v.op === "del") {
			// 점이 셋 아래로 줄면 모양이 없어진다 — 고리가 여럿이면 그 고리를 지우고, 하나뿐이면 지우지 않는다
			if (r.length <= 3) { if (rings.length < 2) return; rings.splice(v.ri, 1); }
			else r.splice(v.pi, 1);
			pts.cur = null;
		} else if (v.op === "smooth" || v.op === "straight") {
			// 손잡이가 없으면 앞뒤 이웃을 잇는 방향으로 세운다 (길이는 각 이웃까지의 1/3). 있으면 마주 보게 펴고, 부드러운 점은 길이도 같게
			const X = n.x * W, Y = n.y * H;
			let ux, uy, li, lo;
			if (!curved(n, n)) {
				const ax = pv.x * W, ay = pv.y * H, bx = nx.x * W, by = nx.y * H;
				ux = bx - ax; uy = by - ay;
				li = Math.hypot(X - ax, Y - ay) / 3; lo = Math.hypot(bx - X, by - Y) / 3;
			} else {
				const ix = n.ix * W, iy = n.iy * H, ox = n.ox * W, oy = n.oy * H;
				ux = ox - ix; uy = oy - iy;
				li = Math.hypot(X - ix, Y - iy); lo = Math.hypot(ox - X, oy - Y);
			}
			if (v.op === "smooth") li = lo = (li + lo) / 2;
			const len = Math.hypot(ux, uy) || 1;
			ux /= len; uy /= len;
			Object.assign(n, { ix: (X - ux * li) / W, iy: (Y - uy * li) / H, ox: (X + ux * lo) / W, oy: (Y + uy * lo) / H, k: v.op === "smooth" ? "s" : "t" });
			pts.cur = { ri: v.ri, pi: v.pi };
		} else if (v.op === "corner") { n.k = "c"; pts.cur = { ri: v.ri, pi: v.pi }; }
		else if (v.op === "line") { n.ox = n.x; n.oy = n.y; nx.ix = nx.x; nx.iy = nx.y; n.k = nx.k = "c"; }
		else if (v.op === "curve") { n.ox = n.x + (nx.x - n.x) / 3; n.oy = n.y + (nx.y - n.y) / 3; nx.ix = nx.x - (nx.x - n.x) / 3; nx.iy = nx.y - (nx.y - n.y) / 3; }
		else return;
		ptCommit(el, rings, F);
	};

	// ── 모양 도형의 윤곽선 · 그림자 ── (2026.12.02)
	// clip-path 로 깎은 도형(모양 도형 · 사용자 지정 도형)은 테두리 · 그림자까지 깎여, 윤곽선은 네모 테두리 조각만 남고 그림자는 보이지 않았다.
	// 윤곽선(네 변 border)이나 그림자(box-shadow)가 있으면 그 요소에 data-deck-geo 를 달아 이 창에서만 제 바탕 · 테두리 · 그림자 · 깎기를 끄고
	//   ::before  바탕(색 · 그라데이션 · 그림)을 모양대로 깎아 칠한다
	//   ::after   윤곽선을 SVG 로 긋는다 — PowerPoint 처럼 선 가운데가 윤곽에 온다
	//   filter    그림자 · 네온을 drop-shadow 로 — 깎인 바탕 · 윤곽선을 따라 드리운다
	// 값은 늘 원본 style(background · border · box-shadow)에 있다. css() 는 표시를 잠깐 떼고 재고(bare), 원본에 쓸 때는 clean() 이 걷는다.
	// 내보내면 PowerPoint 도형의 윤곽선(ln) · 그림자(effectLst)가 된다 (뽑기 「상자」 · exportPptx)
	const geoSheet = document.createElement("style");
	document.head.appendChild(geoSheet);
	const GEO_BASE = `[data-deck-geo] { background: none !important; border-color: transparent !important; box-shadow: none !important; clip-path: none !important; isolation: isolate }
[data-deck-geo]::before, [data-deck-geo]::after { content: "" !important; position: absolute !important; display: block !important; pointer-events: none; z-index: -1; box-sizing: border-box; margin: 0; padding: 0; border: 0; transform: none }`;
	const geoIds = new WeakMap();
	let geoNext = 0, geoTick = 0;
	/** box-shadow 한 층 → drop-shadow. 퍼짐은 뺀다 (drop-shadow 에는 없다) */
	const dropOf = (part) => {
		const n = (part.match(/-?[\d.]+px/g) || []).map(parseFloat), c = part.replace(/-?[\d.]+px/g, "").trim();
		return n.length >= 2 ? `drop-shadow(${n[0]}px ${n[1]}px ${n[2] || 0}px ${c || "rgba(0, 0, 0, 0.3)"})` : "";
	};
	/** 한 도형의 그리기 규칙 — 모양 도형에 윤곽선이나 그림자가 있을 때만. 아니면 null (전처럼 clip-path 로 깎는다) */
	const geoRule = (el, id) => {
		if (!isGeom(el.getAttribute("data-shape"))) return null;
		const s = css(el), W = el.offsetWidth, H = el.offsetHeight;
		const full = ["Top", "Right", "Bottom", "Left"].every((k) => (parseFloat(s["border" + k + "Width"]) || 0) > 0 && s["border" + k + "Style"] !== "none");
		const lw = full ? parseFloat(s.borderTopWidth) : 0;
		const shadow = s.boxShadow && s.boxShadow !== "none" ? s.boxShadow.split(/,(?![^(]*\))/).filter((p) => !/\binset\b/.test(p)).map(dropOf).filter(Boolean) : [];
		if ((!lw && !shadow.length) || W < 1 || H < 1) return null;
		const d = shapeD(el, W, H);
		if (!d) return null;
		const at = `[data-deck-geo="${id}"]`, bl = parseFloat(s.borderLeftWidth) || 0, bt = parseFloat(s.borderTopWidth) || 0;
		let r = `${at}::before { left: ${-bl}px; top: ${-bt}px; width: ${W}px; height: ${H}px; background-color: ${s.backgroundColor}; background-image: ${s.backgroundImage}; background-size: ${s.backgroundSize}; background-position: ${s.backgroundPosition}; background-repeat: ${s.backgroundRepeat}; clip-path: path(evenodd, '${d}') }\n`;
		if (lw) {
			// 꺾인 모서리(miter)는 선 굵기의 두 배까지 나간다 — 그만큼 넉넉히 그린다
			const pad = Math.ceil(lw * 2 + 2), st = s.borderTopStyle;
			const dash = st === "dashed" ? ` stroke-dasharray="${lw * 3} ${lw * 2}"` : st === "dotted" ? ` stroke-dasharray="0 ${lw * 2}" stroke-linecap="round"` : "";
			const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W + pad * 2}" height="${H + pad * 2}" viewBox="${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}"><path d="${d}" fill="none" stroke-width="${lw}" stroke-linejoin="miter" style="stroke:${s.borderTopColor}"${dash}/></svg>`;
			r += `${at}::after { left: ${-bl - pad}px; top: ${-bt - pad}px; width: ${W + pad * 2}px; height: ${H + pad * 2}px; background: url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / 100% 100% no-repeat }\n`;
		}
		if (shadow.length) r += `${at} { filter: ${s.filter && s.filter !== "none" ? s.filter + " " : ""}${shadow.join(" ")} !important }\n`;
		return r;
	};
	const paintGeo = () => {
		if (geoTick) cancelAnimationFrame(geoTick);
		geoTick = 0;
		let out = "";
		for (const el of root.querySelectorAll("[data-shape], [data-deck-geo]")) {
			let id = geoIds.get(el);
			if (!id) geoIds.set(el, (id = ++geoNext));
			const r = geoRule(el, id);
			if (r) { out += r; if (el.getAttribute("data-deck-geo") !== String(id)) el.setAttribute("data-deck-geo", id); }
			else el.removeAttribute("data-deck-geo");
		}
		const text = out ? GEO_BASE + "\n" + out : "";
		if (geoSheet.textContent !== text) geoSheet.textContent = text;
	};
	const geoSoon = () => { if (!geoTick) geoTick = requestAnimationFrame(paintGeo); };
	// 글을 고치면 「도형을 텍스트 크기에 맞춤」 도형의 높이가 바뀐다 — 글자 바뀜도 본다
	new MutationObserver(geoSoon).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["style", "class", "data-shape", "data-path"] });
	// 쪽 크기가 바뀔 때만 (위 차트와 같은 까닭)
	new ResizeObserver(geoSoon).observe(root);
	paintGeo();
	/** 리본에 보일 고른 효과 — 효과 · 차례 번호 · 몇째(slot) · 요소의 효과 수 */
	const animInfo = (b) => {
		const effs = animsOf(b);
		if (!effs.length) return null;
		const slot = Math.min(slotOf(b), effs.length - 1);
		const items = animItems(), { auto, steps } = animSteps(items);
		let no = 0;
		steps.forEach((st, i) => { for (const { item } of st) if (item.eff.owner === b && item.eff.slot === slot && !no) no = stepNo(auto, i); });
		return { ...effs[slot], no, slot, count: effs.length };
	};
	// ── 사용자 지정 경로 그리기 · 애니메이션 복사 ──
	//   그리기: 누를 때마다 점을 하나씩, 두 번 누르기 · Enter 로 마친다(점 둘 이상), Esc 는 그만두기. 첫 점은 요소 가운데
	//   복사: 고른 개체의 효과를 들고 누른 개체에 붙인다. 두 번 눌러 켠 것(sticky)은 Esc 까지 계속 붙인다 (PowerPoint 와 같다)
	let pathDraw = null, animPainter = null;
	const startPathDraw = (el, add) => {
		if (!el) return;
		const r = el.getBoundingClientRect(), S = root.getBoundingClientRect();
		pathDraw = { el, add, pts: [[r.left - S.left + r.width / 2, r.top - S.top + r.height / 2]], at: null };
		document.documentElement.setAttribute("data-deck-place", "");
		drawPathDraft();
	};
	const drawPathDraft = () => {
		ui.querySelector(".mpd")?.remove();
		if (!pathDraw) return;
		const S = root.getBoundingClientRect(), pts = [...pathDraw.pts, ...(pathDraw.at ? [pathDraw.at] : [])];
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("class", "mpd");
		svg.setAttribute("style", `position:absolute;left:${S.left}px;top:${S.top}px;width:1px;height:1px;overflow:visible`);
		svg.innerHTML = `<polyline points="${pts.map((q) => q.join(",")).join(" ")}" fill="none" stroke="#e5482d" stroke-width="1.5" stroke-dasharray="5 4"/><circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="4.5" fill="#3aa757" stroke="#fff"/>`;
		ui.appendChild(svg);
	};
	const endPathDraw = (keep) => {
		const d = pathDraw;
		pathDraw = null;
		document.documentElement.removeAttribute("data-deck-place");
		ui.querySelector(".mpd")?.remove();
		if (!keep || !d || d.pts.length < 2) return;
		const [W, H] = slideWH(), [x0, y0] = d.pts[0], f = (v) => String(Math.round(v * 10000) / 10000);
		const path = "M0,0" + d.pts.slice(1).map(([x, y]) => "L" + f((x - x0) / W) + "," + f((y - y0) / H)).join("");
		select(d.el);
		animCmd({ [d.add ? "add" : "kind"]: "path-custom", path });
	};
	const startAnimPaint = (sticky) => {
		const src = sel ? shapeOf(sel) : null, list = src ? animsOf(src) : [];
		if (!list.length && !animPainter) return;
		animPainter = { list: animPainter && sticky ? animPainter.list : list.map((a) => ({ ...a, order: null })), sticky };
		document.documentElement.setAttribute("data-deck-paint", "");
		announce();
	};
	const endAnimPaint = () => { animPainter = null; if (!painter) document.documentElement.removeAttribute("data-deck-paint"); announce(); };
	/** 트리거로 고를 개체 — 이름(data-name) · id 가 있는 개체와 쪽의 맨 위 개체들. 이름이 없으면 글로 이름표를 보인다 */
	const animNames = () => {
		const out = [], seen = new Set();
		const add = (el) => {
			if (!el || seen.has(el) || el === root || !visible(el)) return;
			seen.add(el);
			const name = el.dataset?.name || el.id || "";
			out.push({ name, label: name || label(el) || el.tagName.toLowerCase(), path: pathOf(el) });
		};
		for (const el of root.querySelectorAll("[data-name], [id]")) if (!el.closest("#" + LAYER)) add(el);
		for (const el of kidsOf(root)) add(el);
		return out;
	};
	/** 이름 없는 개체를 트리거로 — 글에서 이름을 지어(겹치면 뒤에 수) data-name 으로 단다 */
	const trigName = (el) => {
		if (el.dataset?.name || el.id) return el.dataset.name || el.id;
		const base = (label(el) || el.tagName.toLowerCase()).replace(/[\s;=]+/g, "_").slice(0, 40) || "obj";
		let n = base, i = 2;
		while (root.querySelector(`[data-name="${CSS.escape(n)}"]`)) n = base + "_" + i++;
		el.setAttribute("data-name", n);
		post({ t: "attr", path: pathOf(el), attrs: { "data-name": n } });
		return n;
	};
	/** 편집 화면의 차례 번호 — 움직일 요소 왼쪽 위 바깥에 (효과가 여럿이면 옆으로 잇는다). 고른 것의 번호는 칠한다 */
	const drawBadges = () => {
		for (const b of ui.querySelectorAll(".ab, .mp")) b.remove();
		if (!badges || mode !== "edit") return;
		// 이동 경로 — 요소 가운데에서 시작하는 점선 · 시작(초록) · 끝(빨강) (PowerPoint 편집 화면과 같다)
		for (const e of animList()) {
			if (!ANIM_PATH.has(e.anim.kind) || !e.owner.isConnected || !visible(e.owner)) continue;
			const r = e.owner.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
			const pts = pathPoints(e.anim.path, 64), [ex, ey] = pts[pts.length - 1];
			const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("class", "mp");
			svg.setAttribute("style", `position:absolute;left:${cx}px;top:${cy}px;width:1px;height:1px;overflow:visible`);
			svg.innerHTML = `<polyline points="${pts.map((q) => q.join(",")).join(" ")}" fill="none" stroke="#555" stroke-width="1.5" stroke-dasharray="5 4"/>` +
				`<circle cx="0" cy="0" r="4.5" fill="#3aa757" stroke="#fff"/><circle cx="${ex}" cy="${ey}" r="4.5" fill="#e5482d" stroke="#fff"/>`;
			ui.appendChild(svg);
		}
		drawTrigBadges();
		const items = animItems(), { auto, steps } = animSteps(items), at = new Map(), mine = new Set(picks().map(shapeOf));
		steps.forEach((st, i) => {
			for (const { item } of st) {
				const el = item.el;
				if (!el.isConnected || !visible(el)) continue;
				const r = el.getBoundingClientRect();
				const key = Math.round(r.left) + "," + Math.round(r.top), k = at.get(key) || 0;
				at.set(key, k + 1);
				const b = document.createElement("div");
				b.className = "ab" + (mine.has(item.eff.owner) ? " on" : "") + (animClass(item.anim.kind) === "exit" ? " out" : animClass(item.anim.kind) === "emph" ? " em" : "");
				b.textContent = String(stepNo(auto, i));
				b.style.left = Math.max(0, r.left - 17 - k * 17) + "px";
				b.style.top = Math.max(0, r.top) + "px";
				ui.appendChild(b);
			}
		});
	};
	/** 트리거 효과 표시 — 번호 대신 번개 (PowerPoint 편집 화면과 같다) */
	const drawTrigBadges = () => {
		if (!badges || mode !== "edit") return;
		const mine = new Set(picks().map(shapeOf));
		for (const [, t] of trigLists()) for (const e of t.list) {
			if (!e.owner.isConnected || !visible(e.owner)) continue;
			const r = e.owner.getBoundingClientRect(), b = document.createElement("div");
			b.className = "ab trig" + (mine.has(e.owner) ? " on" : "");
			b.textContent = "⚡";
			b.title = e.anim.trigger;
			b.style.left = Math.max(0, r.left - 17) + "px";
			b.style.top = Math.max(0, r.top + 17) + "px";
			ui.appendChild(b);
		}
	};
	/** 효과 하나 그리기 — at 초 뒤에 시작. 나타내기는 시작 전에 첫 모습(안 보임)으로 머문다(fill backwards) */
	const animate = (el, a, at) => {
		const o = { duration: Math.max(1, a.dur * 1000), delay: at * 1000, fill: "backwards", easing: "ease-out" };
		const S = root.getBoundingClientRect(), r = el.getBoundingClientRect(), op = css(el).opacity;
		// 쪽 밖까지의 거리 — translate 속성은 요소의 transform(돌리기)과 따로 얹힌다
		const off = (dir) => ({ dx: dir === "left" ? S.left - r.right : dir === "right" ? S.right - r.left : 0, dy: dir === "top" ? S.top - r.bottom : dir === "bottom" ? S.bottom - r.top : 0 });
		switch (a.kind) {
			case "appear": return [el.animate([{ visibility: "hidden" }, { visibility: "hidden" }], { duration: Math.max(1, at * 1000) })];
			case "fade": return [el.animate([{ opacity: 0 }, { opacity: op }], o)];
			case "fly": { const { dx, dy } = off(a.dir); return [el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], o)]; }
			case "wipe": {
				// 모양 도형은 clip-path 로 그린 것이라 덮어쓰면 모양이 풀린다 — 밝기 변화로 대신한다
				if (css(el).clipPath !== "none") return [el.animate([{ opacity: 0 }, { opacity: op }], o)];
				const from = { bottom: "inset(100% 0 0 0)", top: "inset(0 0 100% 0)", left: "inset(0 100% 0 0)", right: "inset(0 0 0 100%)" }[a.dir];
				return [el.animate([{ clipPath: from }, { clipPath: "inset(0 0 0 0)" }], { ...o, easing: "linear" })];
			}
			case "zoom": return [el.animate([{ scale: "0", opacity: 0 }, { scale: "1", opacity: op }], o)];
			case "float": return [el.animate([{ opacity: 0, translate: `0 ${S.height * 0.1}px` }, { opacity: op, translate: "0 0" }], { ...o, easing: "cubic-bezier(0, 0, .2, 1)" })];
			// 강조 — 보이는 채로. 시작 전 모습이 따로 없다(fill none). 크게/작게는 끝 모습(1.5배)으로 남는다
			case "pulse": return [el.animate([{ scale: "1" }, { scale: "1.05" }, { scale: "1" }], { ...o, fill: "none", easing: "ease-in-out" })];
			case "spin": return [el.animate([{ rotate: "0deg" }, { rotate: "360deg" }], { ...o, fill: "none", easing: "ease-in-out" })];
			case "grow": return [el.animate([{ scale: "1" }, { scale: "1.5" }], { ...o, fill: "forwards", easing: "ease-in-out" })];
			case "teeter": return [el.animate([0, 2, -4, 4, -4, 2, 0].map((d) => ({ rotate: d + "deg" })), { ...o, fill: "none", easing: "linear" })];
			// 끝내기 — 끝 모습(안 보임)으로 남는다(fill forwards). 다 돌면 숨김 표시로 바꾼다(showAnims)
			case "disappear": return [el.animate([{ visibility: "visible" }, { visibility: "visible" }], { duration: Math.max(1, at * 1000) })];
			case "fade-out": return [el.animate([{ opacity: op }, { opacity: 0 }], { ...o, fill: "forwards", easing: "ease-in" })];
			case "fly-out": { const { dx, dy } = off(a.dir); return [el.animate([{ translate: "0 0" }, { translate: `${dx}px ${dy}px` }], { ...o, fill: "forwards", easing: "ease-in" })]; }
			case "zoom-out": return [el.animate([{ scale: "1", opacity: op }, { scale: "0", opacity: 0 }], { ...o, fill: "forwards", easing: "ease-in" })];
		}
		// 이동 경로 — 경로 위 점을 차례로 지나 끝 자리에 머문다. 앞서 옮긴 자리 위에 더한다(composite add)
		if (ANIM_PATH.has(a.kind)) return [el.animate(pathPoints(a.path).map(([x, y]) => ({ translate: `${x}px ${y}px` })), { ...o, fill: "forwards", easing: "ease-in-out", composite: "add" })];
		return [];
	};
	/** 쇼 — (x, y) 를 눌렀다. 그 자리가 트리거 개체(또는 그 안)면 그 트리거의 다음 묶음을 돌리고 true. PowerPoint 처럼 주 순서는 넘기지 않는다 */
	const triggerAt = (x, y) => {
		const S = root.getBoundingClientRect(), hit = document.elementFromPoint(S.left + x, S.top + y);
		if (!hit) return false;
		for (const [name, t] of trigLists()) {
			if (!t.el.contains(hit)) continue;
			const steps = animSteps(animItems(t.list)).steps, i = trigPlayed.get(name) || 0;
			if (i >= steps.length) return true;
			showAnims(lastShown, false);
			trigPlayed.set(name, i + 1);
			const token = animToken;
			for (const { item, at } of steps[i]) {
				const c = animClass(item.anim.kind);
				if (c === "entr" || c === "exit") item.el.removeAttribute(HIDE);
				const runs = animate(item.el, item.anim, at);
				animRun.push(...runs);
				if (c === "exit") Promise.all(runs.map((r) => r.finished)).then(() => { if (token === animToken) item.el.setAttribute(HIDE, ""); }, () => {});
			}
			return true;
		}
		return false;
	};
	/** 쇼 — 앞 shown 묶음까지 돈 모습으로 두고, play 면 마지막 묶음(shown-1)을 재생한다. 돌던 효과는 거둔다.
	 *  요소마다 보임은 나타내기 · 끝내기 효과로 정한다: 첫 그런 효과가 나타내기면 처음엔 숨고, 돈 효과 가운데 마지막 것을 따른다. 강조는 보임을 바꾸지 않는다 */
	/** 경로 효과의 끝 자리(쪽 px) — 쇼에서 앞서 돈 경로는 끝 자리에 머문다 */
	const pathEnd = (a) => { const pts = pathPoints(a.path, 1); return pts[pts.length - 1] || [0, 0]; };
	const holdPath = (el, a) => { const [x, y] = pathEnd(a); return el.animate([{ translate: `${x}px ${y}px` }, { translate: `${x}px ${y}px` }], { duration: 1, fill: "forwards", composite: "add" }); };
	const showAnims = (shown, play) => {
		lastShown = shown;
		const token = ++animToken;
		for (const x of [...animRun, ...animHeld]) try { x.cancel(); } catch {}
		animRun = [];
		animHeld = [];
		const { auto, steps } = animSteps(animItems());
		// 「클릭할 때」 미디어는 애니메이션 묶음 뒤에 한 클릭씩 든다
		const media = clickMedia();
		shown = Math.max(0, Math.min(shown, steps.length + media.length));
		media.forEach((box, k) => { const i = steps.length + k; if (i >= shown) stopMedia(box); else if (play && i === shown - 1) playMedia(box); });
		const vis = new Map();
		// 처음 보임 — 주 순서 · 트리거 효과를 차례대로 보아 그 요소의 첫 나타내기 · 끝내기를 따른다
		const trigs = [...trigLists()].map(([name, t]) => ({ name, steps: animSteps(animItems(t.list)).steps }));
		for (const st of [...steps, ...trigs.flatMap((t) => t.steps)]) for (const { item } of st) { const c = animClass(item.anim.kind); if ((c === "entr" || c === "exit") && !vis.has(item.el)) vis.set(item.el, c === "exit"); }
		steps.forEach((st, i) => {
			if (i >= shown) return;
			for (const { item } of st) {
				const c = animClass(item.anim.kind);
				if (c === "entr") vis.set(item.el, true);
				else if (c === "exit") vis.set(item.el, false);
				// 앞서 돈 크게/작게 · 이동 경로는 끝 모습 그대로
				else if (item.anim.kind === "grow" && !(play && i === shown - 1)) animHeld.push(item.el.animate([{ scale: "1.5" }, { scale: "1.5" }], { duration: 1, fill: "forwards" }));
				else if (c === "path" && !(play && i === shown - 1)) animHeld.push(holdPath(item.el, item.anim));
			}
		});
		// 트리거로 이미 돈 묶음 — 끝 모습으로
		for (const t of trigs) t.steps.forEach((st, i) => {
			if (i >= (trigPlayed.get(t.name) || 0)) return;
			for (const { item } of st) {
				const c = animClass(item.anim.kind);
				if (c === "entr") vis.set(item.el, true);
				else if (c === "exit") vis.set(item.el, false);
				else if (item.anim.kind === "grow") animHeld.push(item.el.animate([{ scale: "1.5" }, { scale: "1.5" }], { duration: 1, fill: "forwards" }));
				else if (c === "path") animHeld.push(holdPath(item.el, item.anim));
			}
		});
		// 미디어 클릭(애니메이션 묶음 뒤)이면 돌릴 효과가 없다
		const playing = play && shown && shown <= steps.length ? steps[shown - 1] : [];
		// 지금 도는 끝내기는 다 돌 때까지 보인다
		for (const { item } of playing) if (animClass(item.anim.kind) === "exit") vis.set(item.el, true);
		for (const [el, v] of vis) if (v) el.removeAttribute(HIDE); else el.setAttribute(HIDE, "");
		for (const { item, at } of playing) {
			const runs = animate(item.el, item.anim, at);
			animRun.push(...runs);
			if (animClass(item.anim.kind) === "exit") Promise.all(runs.map((x) => x.finished)).then(() => { if (token === animToken) item.el.setAttribute(HIDE, ""); }, () => {});
		}
		return { n: steps.length + media.length, auto, shown };
	};
	/** 편집 화면 「미리 보기」 · 애니메이션 창 「재생」 — from 효과({path, slot})가 든 묶음부터 차례로 한 번 돌리고 제 모습으로 */
	const previewAnims = async (from) => {
		const { steps } = animSteps(animItems());
		let first = 0;
		if (from) {
			const el = atPath(from.path || []);
			first = Math.max(0, steps.findIndex((st) => st.some(({ item }) => item.eff.owner === el && item.eff.slot === (from.slot | 0))));
		}
		// 미리 보기를 다시 누르면 앞의 것은 거기서 멈춘다
		const run = ++previewRun;
		showAnims(first, false);
		for (let i = first + 1; i <= steps.length; i++) {
			showAnims(i, true);
			await Promise.all(animRun.map((x) => x.finished.catch(() => {})));
			await new Promise((f) => setTimeout(f, 250));
			if (run !== previewRun) return;
		}
		++animToken;
		for (const x of [...animRun, ...animHeld]) try { x.cancel(); } catch {}
		animRun = [];
		animHeld = [];
		for (const el of root.querySelectorAll("[" + HIDE + "]")) el.removeAttribute(HIDE);
	};
	// ── 마스터 · 레이아웃 층 (2026.12.02) ── 슬라이드 마스터 · 레이아웃에 그려 넣은 도형 · 글 · 그림 (앱 layer.ts 가 보낸 HTML).
	// 쪽 뿌리의 첫 자식으로 깔고 z-index -1 · 뿌리 isolation 으로 쪽 바탕 위 · 쪽 내용 아래에 그린다 — PowerPoint 의 마스터 도형과 같은 겹침.
	// 원본에는 없다: 자식 번호 길(kidsOf)에서 빠지고, 누를 수 없고(pointer-events), 뽑기 · 점검은 떼고 잰다. 굽기(쪽 그림 · 인쇄 · PDF)에는 그대로 든다
	const layerBox = document.createElement("div");
	layerBox.id = LAYER;
	layerBox.setAttribute("aria-hidden", "true");
	const putLayer = () => { if (root !== document.body && layerBox.parentElement !== root) root.insertBefore(layerBox, root.firstChild); };
	const setLayer = async (html) => {
		if (!html) return void layerBox.remove();
		if (layerBox.innerHTML !== html) layerBox.innerHTML = html;
		putLayer();
		for (const el of layerBox.querySelectorAll("[data-chart]")) drawChart(el);
		await within(Promise.all([...layerBox.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))), 5000).catch(() => {});
	};
	const withoutLayer = async (fn) => {
		const on = layerBox.isConnected;
		if (on) layerBox.remove();
		try { return await fn(); }
		finally { if (on) putLayer(); }
	};

	// ── 머리글/바닥글 ── 쪽 뿌리 밖(<html> 바로 밑)에 쪽과 같은 자리 · 크기의 판을 깔고 그 위에 세 칸을 둔다.
	// 쪽 안에 넣으면 편집이 원본에 되쓸 때 섞이고, 새로 넣은 요소의 자식 번호가 원본과 어긋난다.
	// 자리는 PowerPoint 기본과 같다: 날짜 왼쪽 · 바닥글 가운데 · 번호 오른쪽, 쪽 여백 안쪽 아래
	const hfBox = document.createElement("div");
	hfBox.id = "deck-hf";
	let hfLast = null;
	const drawHf = (v) => {
		hfLast = v;
		hfBox.replaceChildren();
		const parts = [["dt", v?.date], ["ft", v?.footer], ["sn", v?.num]].filter(([, x]) => x);
		if (!parts.length) return hfBox.remove();
		const r = root.getBoundingClientRect();
		Object.assign(hfBox.style, { left: r.left + scrollX + "px", top: r.top + scrollY + "px", width: r.width + "px", height: r.height + "px" });
		for (const [k, x] of parts) { const d = document.createElement("div"); d.className = k; d.textContent = x; hfBox.appendChild(d); }
		if (!hfBox.isConnected) document.documentElement.appendChild(hfBox);
	};

	// ── 작업 영역 ── 무대는 이 창을 무대 전체 크기로 띄우고, 쪽을 (l, t) 만큼 안쪽에 둔다 (Workspace.tsx bleedOf).
	// 쪽 밖으로 옮긴 개체도 보이고 다시 잡히며, 쪽 밖을 눌러 범위 선택을 시작할 수 있다 — PowerPoint 의 회색 작업 영역과 같다.
	// 쪽 둘레 바깥은 투명하게 비워 무대 바탕이 보이게 한다: 쪽 바탕을 <body> 에만 칠한 쪽이면 그 칠을 쪽에 옮긴다.
	// 쇼 · 쪽 목록 · 내보내기 · 굽기 창은 이것을 받지 않아 지금처럼 쪽 크기로 잘린다 (2026.12.01)
	let bleed = { l: 0, t: 0 };
	const bleedCss = document.createElement("style");
	bleedCss.id = "deck-bleed";
	const setBleed = (l, t) => {
		bleed = { l: Math.max(0, Math.round(+l || 0)), t: Math.max(0, Math.round(+t || 0)) };
		const de = document.documentElement, on = root !== document.body && (bleed.l > 0 || bleed.t > 0);
		bleedCss.remove();
		de.style.removeProperty("padding");
		if (!on) return void (placeHandles(), hfLast && drawHf(hfLast));
		// 쪽 바탕 — 쪽 자신이 칠하지 않았으면 <body> · <html> 의 칠, 그것도 없으면 흰 바탕 (전에 iframe 이 깔던 바탕)
		const bare = (s) => (s.backgroundColor === "rgba(0, 0, 0, 0)" || s.backgroundColor === "transparent") && s.backgroundImage === "none";
		const own = css(root), paint = [document.body, de].map(css).find((s) => !bare(s));
		const bg = !bare(own) ? "" : paint ? `background-color:${paint.backgroundColor}!important;background-image:${paint.backgroundImage}!important;background-size:${paint.backgroundSize}!important;background-position:${paint.backgroundPosition}!important;background-repeat:${paint.backgroundRepeat}!important` : "background:#fff!important";
		bleedCss.textContent = `html{color-scheme:normal!important}html,body{background:transparent!important}body{overflow:visible!important}.slide{overflow:visible!important;${bg}}`;
		document.head.appendChild(bleedCss);
		de.style.setProperty("padding", `${bleed.t}px 0 0 ${bleed.l}px`, "important");
		placeHandles();
		if (hfLast) drawHf(hfLast);
	};

	// 쇼가 연 쪽 — 그리기 전에 숨긴다 (메시지를 기다리면 다 보였다가 사라진다)
	if (/[?&]anim=start\b/.test(location.search)) showAnims(0, false);

	// ── 형태 변환 (Morph) ── 슬라이드 쇼에서 앞 쪽과 이 쪽에 함께 있는 개체를 앞 자리 · 크기 · 돌림 · 색에서 제자리로 움직인다 (앱 TransitionFx useMorph).
	//   같은 개체로 보는 차례 (PowerPoint 는 「!!이름」 · 같은 글 · 같은 종류 도형 차례로 맞춘다):
	//     1. data-name 이 같다   2. id 가 같다   3. 그림 주소가 같다   4. 태그와 글이 같다(200자까지)   5. 글 없는 도형은 같은 꼴(태그 · data-shape · 둥근 정도)끼리 문서 차례로
	//   한 쪽에서 같은 열쇠가 둘 이상이면 그 열쇠는 쓰지 않는다. 바깥 요소와 열쇠가 같은 안쪽 요소(같은 글을 감싼 p)는 바깥 하나로 본다.
	//   맞은 요소의 안쪽은 따로 맞추지 않는다 — 바깥이 움직이면 함께 움직인다
	const morphKeys = () => {
		const out = new Map(), seen = new Map(), shapes = new Map();
		const walk = (el, parentKey) => {
			for (const ch of el.children) {
				if (ch.tagName === "SCRIPT" || ch.tagName === "STYLE" || ch.id === "deck-ui" || ch.id === "deck-hf" || ch.id === LAYER) continue;
				let k = null;
				const nm = ch.getAttribute("data-name");
				if (nm) k = "n:" + nm;
				else if (ch.id) k = "i:" + ch.id;
				else if (ch.tagName === "IMG") k = "img:" + (ch.getAttribute("src") || "");
				else {
					const tx = (ch.textContent || "").replace(/\s+/g, " ").trim();
					if (tx && tx.length <= 200) k = "t:" + ch.tagName + ":" + tx;
					else if (!tx) {
						const s = css(ch);
						if (s.backgroundColor !== "rgba(0, 0, 0, 0)" || s.borderTopStyle !== "none" || ch.tagName === "svg") {
							const sig = ch.tagName + "|" + (ch.getAttribute("data-shape") || "") + "|" + (s.borderTopLeftRadius.includes("%") ? "round" : parseFloat(s.borderTopLeftRadius) > 0.5 ? "rr" : "");
							const n = shapes.get(sig) || 0;
							shapes.set(sig, n + 1);
							k = "o:" + sig + "#" + n;
						}
					}
				}
				if (k && k === parentKey) k = null;
				if (k) { out.set(ch, k); seen.set(k, (seen.get(k) || 0) + 1); }
				walk(ch, k || parentKey);
			}
		};
		walk(root, null);
		for (const [el, k] of out) if (seen.get(k) > 1) out.delete(el);
		return out;
	};
	/** 요소의 가운데(돌려도 그대로) · 돌리기 전 크기. 돌린 요소의 감싼 네모로 재면 크기가 부풀어 맞춰 줄이기가 어긋난다 */
	const morphBox = (el, S) => {
		const r = el.getBoundingClientRect();
		const w = el.offsetWidth || r.width, h = el.offsetHeight || r.height;
		return { cx: r.left - S.left + r.width / 2, cy: r.top - S.top + r.height / 2, w, h };
	};
	/** 앞 쪽(나가는 쪽)에서 — 열쇠마다 자리 · 크기 · 돌림 · 투명도 · 색 */
	const morphInfo = () => {
		const S = root.getBoundingClientRect(), items = [];
		for (const [el, key] of morphKeys()) {
			if (!visible(el)) continue;
			const s = css(el);
			items.push({ key, ...morphBox(el, S), rot: rotOf(el), op: s.opacity, bg: s.backgroundColor, color: s.color });
		}
		return { items };
	};
	/** 새 쪽(들어오는 쪽)에서 — 맞은 요소는 앞 자리에서 제자리로, 맞지 않은 요소는 흐리게 나타난다. 맞은 열쇠를 돌려준다(앞 쪽이 그것을 숨긴다) */
	const morphIn = (items, dur) => {
		const old = new Map((items || []).map((it) => [it.key, it]));
		const keys = morphKeys(), used = [];
		const S = root.getBoundingClientRect(), ms = Math.max(1, dur * 1000), o = { duration: ms, easing: "ease-in-out" };
		const go = (el, it) => {
			const b = morphBox(el, S), s = css(el);
			const dx = it.cx - b.cx, dy = it.cy - b.cy;
			const sx = b.w > 0.5 ? it.w / b.w : 1, sy = b.h > 0.5 ? it.h / b.h : 1;
			// transform 째로 움직인다 — 늘이기(scale)를 요소 제 돌림보다 안쪽에 두어야 돌린 요소를 늘일 때 평행사변형으로 찌그러지지 않는다.
			// (scale 속성은 transform 바깥에 얹혀 돌린 뒤에 늘인다.) 두 끝의 함수 목록을 같게 두어(rotate 를 늘 쓴다) 행렬로 섞이지 않고 각도대로 돈다
			const p = tfOf(el), rot = p.rot, from = rot + ((it.rot - rot + 540) % 360 - 180);
			const tf = (x, y, r, kx, ky) => [`translate(${x}px, ${y}px)`, p.rest, `rotate(${r}deg)`, p.x ? "scaleX(-1)" : "", p.y ? "scaleY(-1)" : "", `scale(${kx}, ${ky})`].filter(Boolean).join(" ");
			el.animate([
				{ transform: tf(dx, dy, from, sx, sy), opacity: it.op, backgroundColor: it.bg, color: it.color },
				{ transform: tf(0, 0, rot, 1, 1), opacity: s.opacity, backgroundColor: s.backgroundColor, color: s.color },
			], o);
		};
		const visit = (el) => {
			let n = 0;
			for (const ch of el.children) {
				if (ch.tagName === "SCRIPT" || ch.tagName === "STYLE" || ch.id === "deck-ui" || ch.id === LAYER) continue;
				const k = keys.get(ch), it = k && old.get(k);
				if (it) { used.push(k); go(ch, it); n++; continue; }
				const inner = visit(ch);
				if (!inner) ch.animate([{ opacity: 0 }, { opacity: css(ch).opacity }], o);
				n += inner;
			}
			return n;
		};
		visit(root);
		return { keys: used };
	};
	/** 앞 쪽 — 새 쪽이 맞춘 요소는 숨기고 바탕을 비운다. 남은 것(새 쪽에 없는 개체)만 위에서 흐려진다 */
	const morphOut = (want) => {
		const set = new Set(want || []);
		for (const [el, k] of morphKeys()) if (set.has(k)) el.style.visibility = "hidden";
		for (const el of [document.documentElement, document.body, root]) el.style.background = "transparent";
	};

	/** 서식 다시 읽기 중인지 · 그 사이 또 왔는지 (아래 「css」) */
	let cssBusy = false, cssAgain = false;
	addEventListener("message", async (e) => {
		// 부모(앱 · 협업 화면)가 보낸 것만. 쪽 안의 iframe 이 같은 꼴로 편집 · 모드 변경을 못 하게
		if (e.source !== parent) return;
		const m = e.data;
		if (!m || !m.__deck) return;
		if (m.t === "css") {
			// 새 링크를 옛 링크 바로 앞에 붙여 읽고, 쓰던 글꼴의 새 정의까지 읽힌 뒤에 옛 것을 걷는다 (2026.12.02).
			// 전에는 href 를 바로 바꿔 새 서식이 올 때까지 서식 없는 쪽이 한 그림 그려졌다 — 글꼴이 바뀌고 상자 · 바탕이 사라져 쪽이 하얗게 번쩍였다 (WebView2 실측).
			// 앞에 붙이는 까닭: 같은 글꼴 이름은 뒤에 정의된 것이 이긴다. 뒤에 붙이면 아직 안 읽힌 새 @font-face 가 이겨 그동안 대신 글꼴로 그려졌다.
			// 그 사이(길어야 1초) 옛 서식이 새 서식을 덮어 옛 모습이 보이다가 한 번에 바뀐다.
			// 2026.12.03 : 읽는 중에 또 오면 지금 것이 끝난 뒤 한 번만 더 읽는다. 전에는 아직 걷히지 않은 옛 링크를 다시 복제해
			//              새 링크 둘이 남았고, 앱이 바로 보내는 것과 폴더 감시가 보내는 것이 겹칠 때마다 서식 링크가 하나씩 쌓였다
			if (cssBusy) { cssAgain = true; return; }
			cssBusy = true;
			do {
				cssAgain = false;
				const used = new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family}|${f.weight}|${f.style}`));
				// 링크가 끝내 답하지 않아도 5초 뒤에는 풀린다. 안 풀리면 다음 서식 바꾸기를 모두 건너뛴다
				await within(Promise.all([...document.querySelectorAll("link[rel=stylesheet]:not([data-deck-next])")].map((l) => new Promise((done) => {
					const n = l.cloneNode();
					n.setAttribute("data-deck-next", "");
					n.href = l.href.split("?")[0] + "?t=" + Date.now();
					const swap = async () => {
						const wait = [...document.fonts].filter((f) => f.status === "unloaded" && used.has(`${f.family}|${f.weight}|${f.style}`)).map((f) => f.load().catch(() => {}));
						await within(Promise.all(wait), 1000).catch(() => {});
						n.removeAttribute("data-deck-next");
						l.remove();
						done();
					};
					n.onload = swap;
					n.onerror = swap;
					l.before(n);
				}))), 5000);
			} while (cssAgain);
			cssBusy = false;
			// 쪽 바탕을 <body> 에서 옮겨 칠했으면 새 서식으로 다시 잰다 (작업 영역)
			setTimeout(() => { if (bleed.l || bleed.t) setBleed(bleed.l, bleed.t); else placeHandles(); if (recolorSvg) recolorDefs(); }, 300);
		} else if (m.t === "ptr") {
			// 앱 창이 넘겨준 끌기 move · up — 포인터가 이 창 밖에 있다. 자리는 이 창 기준 (Workspace.tsx relay)
			if (!grabbed) return;
			const e = { clientX: +m.x || 0, clientY: +m.y || 0, buttons: m.type === "up" ? 0 : +m.buttons || 1, button: 0, pointerType: "mouse", shiftKey: !!m.shift, ctrlKey: !!m.ctrl, altKey: !!m.alt, target: document.documentElement, preventDefault() {} };
			if (m.type === "up") up(e); else move(e);
		} else if (m.t === "scale") {
			setZoomK(m.k);
		} else if (m.t === "bleed") {
			setBleed(m.left, m.top);
		} else if (m.t === "pace") {
			setPace(!!m.on);
		} else if (m.t === "watch") {
			paneOn = !!m.pane;
			animOn = !!m.anim;
			if (paneOn) postObjs();
			if (animOn) postAnimList();
		} else if (m.t === "mode") {
			mode = m.mode;
			// 숨긴 투표는 편집 화면에서만 수가 보인다 — 모드가 바뀌면 다시 그린다
			pollSoon();
			if (m.ink) setInk(mode === "edit" ? m.ink : null);
			if (typeof m.badges === "boolean") { badges = m.badges; drawBadges(); }
			if (typeof m.tblGrid === "boolean") tblGridOn = m.tblGrid;
			document.documentElement.toggleAttribute("data-deck-edit", mode === "edit");
			liveSync();
			drawTblGrid();
			if (mode !== "edit") { if (place) setPlace(null); select(null); }
			else {
				post({ t: "keepAsk", key: KEEP });
			}
		} else if (m.t === "keepIs") {
			if (mode !== "edit") return;
			const k = m.k;
			const el = k && Date.now() - k.at < 5000 && k.path ? atPath(k.path) : null;
			if (el && el !== root) {
				if (k.crop && el.tagName === "IMG") cropping = el;
				select(el, (k.more || []).map(atPath).filter((x) => x && x !== root));
				// 표 — 되쓰기 전에 고르던 칸 · 「선택」 범위 (select 가 지난 칸을 버리므로 그 뒤에)
				const cell = k.cell ? atPath(k.cell) : null;
				if (cell && el.contains(cell)) { lastCell = cell; tscope = k.scope && k.scope !== "range" ? { table: el, kind: k.scope } : null; markScope(); announce(); }
				picked = Date.now(); window.focus();
			}
			// 다시 읽은 쪽이면 띠에 지금 고른 것(없으면 없음)을 알린다: 띠가 옛 쪽의 고른 것을 들고 있지 않게
			else announce();
		} else if (m.t === "find") {
			// 찾기 칠하기 — CSS 강조 표시라 문서를 바꾸지 않는다 (굽기 · 뽑기 · 원본에 섞이지 않는다)
			try {
				if (!window.CSS?.highlights) return;
				const q = String(m.q || "");
				if (!q) return void CSS.highlights.delete("deck-find");
				const want = m.cs ? q : q.toLowerCase(), ranges = [];
				const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
				for (let n = w.nextNode(); n; n = w.nextNode()) {
					if (n.parentElement?.closest("script, style")) continue;
					const s = m.cs ? n.nodeValue : n.nodeValue.toLowerCase();
					for (let i = s.indexOf(want); i >= 0; i = s.indexOf(want, i + want.length)) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + want.length); ranges.push(r); }
				}
				CSS.highlights.set("deck-find", new Highlight(...ranges));
			} catch {}
		} else if (m.t === "claudeFind") {
			// Claude 가 고치는 자리 (2026.12.01 live.ts · ClaudeMarks.tsx) — 고침 조각의 글 · 선택자로 요소를 찾아 쪽 기준 자리만 돌려준다.
			// 표시는 앱이 무대 위에 그린다: 쪽 안에 그리면 말풍선이 쪽 가장자리에서 잘리고, 굽기 · 뽑기에 섞일 수 있다
			let groups = [];
			try { groups = (m.groups || []).map(claudeBoxes); } catch {}
			post({ t: "claudeFind", req: m.req, groups });
		} else if (m.t === "cmd") {
			// live: 서식 창 밀대를 끄는 동안. 화면만 바꾸고 파일은 손을 뗄 때 한 번 쓴다 (되돌리기 한 칸 · 2026.12.04)
			//   글을 고치는 중이면 고치기 되돌리기에 끌기 앞 모습을 한 번만 찍는다. 눈금마다 찍으면 Ctrl+Z 가 끈 걸음을 하나씩 되밟는다.
			//   done 은 끌다가 처음 값에 놓았다는 뜻: 처음 값으로 화면만 돌리고 끌기를 마친다
			if (mode === "edit" && m.live && LIVE.has(m.cmd)) {
				if (!liveMark) {
					editMark();
					liveMark = true;
					// 끌기 앞 style · data-adj 를 찍어 둔다. 처음 값에 놓으면(done) 이것을 그대로 되돌린다 (2026.12.04).
					// 전에는 고른 것 알림의 반올림한 값으로 명령을 다시 돌려, 12% 모서리가 px 로 바뀌거나 여럿 고른 투명도가 첫 개체 값으로 칠해졌다
					liveSnap = [...new Set([sel, edit?.box, ...more].filter(Boolean).flatMap((x) => [x, shapeOf(x)]))]
						.map((el) => ({ el, style: el.getAttribute("style"), adj: el.getAttribute("data-adj") }));
				}
				if (m.done && liveSnap) {
					for (const o of liveSnap) {
						if (o.style == null) o.el.removeAttribute("style"); else o.el.setAttribute("style", o.style);
						if (o.adj == null) o.el.removeAttribute("data-adj"); else o.el.setAttribute("data-adj", o.adj);
					}
					liveSnap = null;
					liveMark = false;
					placeHandles();
					return;
				}
				holdPost = noMark = true;
				try { command(m.cmd, m.v, m); } finally { holdPost = noMark = false; }
				if (m.done) liveMark = false;
				placeHandles();
			} else if (mode === "edit" && liveMark && LIVE.has(m.cmd)) {
				liveMark = false;
				liveSnap = null;
				noMark = true;
				try { command(m.cmd, m.v, m); } finally { noMark = false; }
			} else if (mode === "edit") command(m.cmd, m.v, m);
		} else if (m.t === "anim") {
			// 쪽에 들어왔다(enter 를 받음) — 트리거로 돈 것을 비운다
			if ("enter" in m) trigPlayed.clear();
			post({ t: "animed", req: m.req, ...showAnims(Number(m.shown) || 0, !!m.play) });
			// 앞으로 들어온 쪽 — 「자동 실행」 미디어를 틀고, 끝난 모습으로 열어 둔 등장 움직임을 처음부터 다시 튼다 (restMotion)
			if (m.enter) for (const el of root.querySelectorAll('[data-media="auto"]')) playMedia(el);
			if (m.enter) replayMotion();
		} else if (m.t === "slideBg") {
			// 디자인 › 배경 판이 지금 쪽 바탕 색을 표시하려고 묻는다 (2026.12.04)
			post({ t: "slideBg", req: m.req, hex: color(css(root).backgroundColor)?.hex || null });
		} else if (m.t === "triggerAt") {
			post({ t: "triggered", req: m.req, hit: triggerAt(+m.x || 0, +m.y || 0) });
		} else if (m.t === "animNames") {
			post({ t: "animNamed", req: m.req, list: animNames() });
		} else if (m.t === "linkAt") {
			// 쇼 — 누른(마우스를 올린) 자리의 링크. 글 링크가 먼저, 다음은 그 자리를 품은 요소의 도형 링크 · 동작
			const el = document.elementFromPoint(m.x, m.y);
			const a = el?.closest?.("a[href]");
			const href = m.hover ? el?.closest?.("[data-link-hover]")?.getAttribute("data-link-hover") : a && root.contains(a) ? a.getAttribute("href") : el?.closest?.("[data-link]")?.getAttribute("data-link");
			const any = !!(a || el?.closest?.("[data-link], [data-link-hover]"));
			// 확대/축소 — 쇼가 그 미리 보기 자리에서 확대해 들어가고, 끝나면 돌아온다
			const z = !m.hover && !a ? el?.closest?.("[data-zoom]") : null;
			const S = root.getBoundingClientRect(), zr = z?.getBoundingClientRect();
			const zoom = z && zr ? { kind: z.getAttribute("data-zoom") === "section" ? "section" : "slide", ret: z.getAttribute("data-zoom-return") !== "0", dur: parseFloat(z.getAttribute("data-zoom-dur")) || null, x: zr.left - S.left, y: zr.top - S.top, w: zr.width, h: zr.height } : null;
			post({ t: "linkAt", req: m.req, href: href || null, any, zoom });
		} else if (m.t === "zoomRefresh") {
			// 확대/축소 미리 보기를 새로 구웠다 — 같은 주소라 그림을 다시 읽게 한다 (원본 HTML 은 그대로)
			for (const img of root.querySelectorAll("img[data-zoom]")) if ((img.getAttribute("src") || "").split("?")[0] === m.src) img.src = m.src + "?t=" + Date.now();
		} else if (m.t === "selectPath") {
			// 점검 「대체 텍스트 쓰기」 — 그 요소를 고른다
			const el = mode === "edit" && Array.isArray(m.path) ? atPath(m.path) : null;
			if (el && el !== root) { select(el); picked = Date.now(); }
		} else if (m.t === "morph") {
			// 되돌리기 · 다시 하기 — 앱이 두 원본의 차이를 요소 길로 보낸다 (morph.ts). 창을 새로 읽지 않고 그 자리만 고친다 (2026.12.02).
			// 전에는 Ctrl+Z 마다 창을 통째로 새로 읽어 늦고 고른 것이 풀렸다. 차트 · 모양 도형 · 자동 맞춤은 바뀐 것을 지켜보는 MutationObserver 가 다시 그린다.
			// 길은 모두 고치기 전 문서 기준이라 먼저 다 찾고 고친다. 글을 고치는 중이거나 하나라도 못 찾으면 고치지 않고 ok: false — 앱이 창을 새로 읽는다
			const ops = Array.isArray(m.ops) ? m.ops : [];
			const found = ops.map((o) => ({ o, el: Array.isArray(o.path) ? atPath(o.path) : null, ref: o.insert != null && o.before >= 0 ? atPath([...o.path, o.before]) : null }));
			if (edit || found.some((x) => !x.el || (x.o.insert != null && x.o.before >= 0 && !x.ref))) return post({ t: "morphOk", req: m.req, ok: false });
			for (const { o, el, ref } of found) {
				if (o.attrs) { for (const [k, v] of Object.entries(o.attrs)) { if (v == null) el.removeAttribute(k); else el.setAttribute(k, v); } }
				else if (o.html != null) el.innerHTML = o.html;
				else if (o.outer != null) el.outerHTML = o.outer;
				else if (o.insert != null) { if (ref) ref.insertAdjacentHTML("beforebegin", o.insert); else el.insertAdjacentHTML("beforeend", o.insert); }
				else if (o.remove) el.remove();
			}
			more = more.filter((x) => x.isConnected);
			if (sel && !sel.isConnected) select(null);
			else if (sel) placeHandles();
			announce();
			drawBadges();
			post({ t: "morphOk", req: m.req, ok: true });
		} else if (m.t === "morphInfo") {
			post({ t: "morphed", req: m.req, ...morphInfo() });
		} else if (m.t === "morphIn") {
			post({ t: "morphed", req: m.req, ...morphIn(m.items, Number(m.dur) || 2) });
		} else if (m.t === "morphOut") {
			morphOut(m.keys);
		} else if (m.t === "animPreview") {
			if (mode === "edit" && !edit) void previewAnims(m.from);
		} else if (m.t === "panePick") {
			// 선택 창에서 개체를 골랐다 — add 면 고른 것에 더하거나 뺀다 (Ctrl · Shift). 숨긴 개체는 고르지 않는다 (PowerPoint 와 같다)
			const el = mode === "edit" && atPath(m.path || []);
			if (!el || el === root || el.closest("[data-hide]")) return;
			if (edit) edit.el.blur();
			if (m.add && sel) togglePick(el); else select(el);
			picked = Date.now();
		} else if (m.t === "sameHover") {
			// 미니 도구 모음 「같은 것 n」 칩에 올렸다 · 내렸다 (2026.12.03)
			if (mode === "edit") sameShow(!!m.on);
		} else if (m.t === "compHtml") {
			// 고른 것이 든 인스턴스의 지금 HTML — 앱이 원본과 견주어 「원본과 다름」을 보인다 (CompMenu.tsx · components.ts drifted)
			const inst = (sel || edit?.el)?.closest?.("[data-comp]");
			post({ t: "compHtml", req: m.req, html: inst && root.contains(inst) ? clean(inst).outerHTML : null });
		} else if (m.t === "paneHover") {
			// 선택 창 줄 · 경로 막대 · 우클릭 「선택」 메뉴에 마우스를 올렸다 — 쪽에서 그 개체에 옅은 테 (2026.12.03). path 가 없으면 걷는다
			const el = mode === "edit" && Array.isArray(m.path) ? atPath(m.path) : null;
			hoverOn(el && el !== root && !el.closest("[data-hide]") ? el : null, true);
		} else if (m.t === "animPick") {
			// 애니메이션 창에서 효과 하나를 골랐다 — 그 요소를 고르고 그 효과를 리본이 다룰 효과로
			const el = mode === "edit" && atPath(m.path || []);
			if (el && el !== root) { animSlotFor = shapeOf(el); animSlot = Math.max(0, m.slot | 0); select(el); }
		} else if (m.t === "hf") {
			drawHf(m);
		} else if (m.t === "layer") {
			await setLayer(m.html);
			if (m.req) post({ t: "layered", req: m.req });
		} else if (m.t === "snap") {
			const nums = (a) => (Array.isArray(a) ? a.filter((v) => typeof v === "number" && isFinite(v)) : []);
			snapCfg = { grid: Math.max(0, +m.grid || 0), guides: { x: nums(m.guides?.x), y: nums(m.guides?.y) } };
		} else if (m.t === "ink") {
			if (mode === "edit") setInk(m.ink);
		} else if (m.t === "inkPut") {
			if (mode === "edit") inkPut(m);
		} else if (m.t === "inkSplit") {
			if (mode === "edit") inkSplit(m);
		} else if (m.t === "badges") {
			badges = !!m.on;
			drawBadges();
		} else if (m.t === "tblGrid") {
			tblGridOn = !!m.on;
			drawTblGrid();
		} else if (m.t === "hit") {
			// 앱이 주는 자리는 쪽 기준이다 — 작업 영역만큼 밀어 창 기준으로
			const el = document.elementFromPoint(m.x + bleed.l, m.y + bleed.t) || root;
			post({ t: "hit", req: m.req, path: pathOf(el), tag: el.tagName.toLowerCase(), text: el === root ? "" : label(el), cls: el.className && typeof el.className === "string" ? el.className : "" });
		} else if (m.t === "selHit") {
			// 고른 요소 — 「요청에 넣기」가 그 요소 가운데에 핀을 꽂는다 (자리 · 경로 · 글). 글을 고치는 중이면 고치는 요소
			const el = sel || (edit && edit.el);
			if (!el || el === root) post({ t: "selHit", req: m.req, none: true });
			else {
				const r = el.getBoundingClientRect();
				// w · h · name — 「컴포넌트 만들기」가 크기 · 이름으로 쓴다 (2026.12.03)
				post({ t: "selHit", req: m.req, path: pathOf(el), tag: el.tagName.toLowerCase(), text: label(el), x: r.left + r.width / 2 - bleed.l, y: r.top + r.height / 2 - bleed.t, w: r.width, h: r.height, name: el.getAttribute("data-name") || "" });
			}
		} else if (m.t === "snapshot") {
			// 비교 검사용 — 슬라이드 전체를 1:1 로 굽는다
			try {
				await within(document.fonts.ready, 3000);
				const S = root.getBoundingClientRect();
				// clear — 쪽 바탕을 비우고 굽는다 (확대/축소 「확대/축소 배경」: 미리 보기가 놓인 쪽의 바탕에 녹아든다). 이 창은 미리 보기용으로 띄운 창이라 되돌리지 않아도 되지만 되돌린다
				const bg0 = root.style.getPropertyValue("background"), pr0 = root.style.getPropertyPriority("background");
				if (m.clear) root.style.setProperty("background", "transparent", "important");
				// live: 앱이 기억해 둔 라이브 요소 그림. 실어 보낸 굽기만 기억에서 쓰고 새로 찍은 것을 돌려준다 (liveShot)
				const fresh = m.live ? {} : null;
				if (m.live) { liveKnown = m.live; liveFresh = fresh; }
				try { post({ t: "snapshot", req: m.req, data: await bake(root, { x: 0, y: 0, w: S.width, h: S.height }, true, m.scale || 1), live: fresh }); }
				finally {
					if (m.live) liveKnown = liveFresh = null;
					if (m.clear) { if (bg0) root.style.setProperty("background", bg0, pr0); else root.style.removeProperty("background"); }
				}
			} catch (err) { post({ t: "snapshot", req: m.req, error: String(err) }); }
		} else if (m.t === "extract") {
			// 층은 마스터 · 레이아웃 도형으로 따로 나간다(exportPptx layerParts) — 쪽 도형에 겹쳐 넣지 않게 떼고 잰다
			try { post({ t: "extracted", req: m.req, data: await withoutLayer(() => extract(m)) }); }
			catch (err) { post({ t: "extracted", req: m.req, error: String(err) }); }
		} else if (m.t === "audit") {
			try { await within(document.fonts.ready, 3000); post({ t: "audited", req: m.req, data: await withoutLayer(() => auditNodes(m)) }); }
			catch (err) { post({ t: "audited", req: m.req, error: String(err) }); }
		} else if (m.t === "settle") {
			// 다 그려졌는가 — 글꼴을 다 읽고 자동 맞춤(맨 아래 fitAll · 먼저 걸어 두어 먼저 돈다)까지 한 뒤 두 프레임.
			// 앱은 이 답을 받고서야 옛 쪽 창을 걷는다 (Workspace.tsx SwapFrame). 글꼴이 늦으면 1초만 기다린다 — 그동안 옛 쪽이 보인다
			await within(document.fonts.ready, 1000);
			requestAnimationFrame(() => requestAnimationFrame(() => post({ t: "settled", req: m.req })));
		} else if (m.t === "html") {
			try { await within(document.fonts.ready, 3000); post({ t: "htmled", req: m.req, data: pageHtml() }); }
			catch (err) { post({ t: "htmled", req: m.req, error: String(err) }); }
		} else if (m.t === "paints") {
			// 선택 영역 색 — 고른 것(없으면 쪽 전체)에 쓰인 색 목록 (리본 「홈 › 편집 › 선택 영역 색」)
			paintWhole = !!m.whole;
			post({ t: "paints", req: m.req, ...(mode === "edit" ? paintList() : { scope: "slide", picked: 0, list: [], theme: {} }) });
		} else if (m.t === "paintHover") {
			// 판의 줄에 올린 색 · 내렸다 — 그 색을 쓴 곳에 점선 테 (2026.12.03)
			if (mode === "edit") { paintWhole = !!m.whole; paintMark(typeof m.key === "string" ? m.key : null); }
		} else if (m.t === "liveRects") {
			// 쇼 — 라이브 요소 자리(쪽 픽셀). 쇼가 덮개에 그 자리만 구멍을 내어 장면을 만지게 한다 (Show.tsx holes). 투표 상자도 — 쇼에서 보기를 눌러 표를 넣는다 (2026.12.03)
			const S = root.getBoundingClientRect();
			post({ t: "liveRects", req: m.req, rects: [...liveFrames(), ...root.querySelectorAll("[data-poll]")].map((f) => f.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r) => ({ x: r.left - S.left, y: r.top - S.top, w: r.width, h: r.height })) });
		} else if (m.t === "polls") {
			// 투표 수 — 앱이 보낸다 (polls.ts). mine 은 이 화면 사람이 고른 보기
			pollData = m.data && typeof m.data === "object" ? m.data : {};
			myVotes = m.mine && typeof m.mine === "object" ? m.mine : {};
			pollHost = !!m.host;
			if (m.labels && typeof m.labels === "object") pollLabels = { ...pollLabels, ...m.labels };
			drawPolls();
		}
	});

	// ── PPTX 좌표 뽑기 ──
	// 브라우저가 실제로 그린 자리를 잰다 — PPT 쪽에서 배치를 다시 계산하지 않아야 웹과 PPT 가 따로 놀지 않는다.
	// 상자(바탕 · 테두리)는 도형, 글자 묶음은 글상자, 표는 표, 그림 · SVG 는 그림(PNG)으로 넘긴다.
	const INLINE = new Set(["SPAN", "B", "STRONG", "I", "EM", "U", "A", "BR", "SUP", "SUB", "CODE", "SMALL", "MARK", "S", "DEL", "INS", "LABEL", "ABBR", "Q"]);
	// rgb() 밖의 색(color-mix 가 낳는 color(srgb …) · oklch …)은 1px 캔버스에 칠해 픽셀로 읽는다
	const px = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	px.canvas.width = px.canvas.height = 1;
	const color = (c) => {
		if (!c || c === "transparent" || c === "none") return null;
		const m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\)/.exec(c);
		if (!m) {
			px.clearRect(0, 0, 1, 1);
			px.fillStyle = "#000"; px.fillStyle = c;
			px.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = px.getImageData(0, 0, 1, 1).data;
			if (a === 0) return null;
			return { hex: [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase(), alpha: Math.round((a / 255) * 100) / 100 };
		}
		let a = m[4] == null ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : +m[4];
		if (a === 0) return null;
		return { hex: [m[1], m[2], m[3]].map((v) => Math.round(+v).toString(16).padStart(2, "0")).join("").toUpperCase(), alpha: a };
	};
	const visible = (el) => {
		for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
			const s = css(e);
			if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false;
		}
		return true;
	};
	// claudeFind 한 묶음(고침 하나) → 자리들. 글이 있으면 그 글을 품은 가장 안쪽 요소, 없으면 선택자(class · id · CSS 규칙)로 찾는다.
	// 한 고침의 글 조각이 여럿이면(카드 제목 + 본문) 함께 품은 가장 가까운 요소 하나로 묶는다 — 사람 눈에는 「카드 하나를 고친다」다.
	// 묶은 요소가 쪽 대부분(60% 넘게)을 덮으면 묶지 않는다: 쪽 전체 테두리는 어디를 고치는지 알려 주지 못한다
	const claudeBoxes = ({ texts = [], sels = [] }) => {
		const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
		const all = [...root.querySelectorAll("*")].filter((e) => !e.closest("script, style, #deck-ui, #deck-layer") && e.namespaceURI !== "http://www.w3.org/2000/svg" && visible(e));
		const own = new Map(all.map((e) => [e, norm(e.textContent)]));
		let found = [];
		for (const t of texts) {
			const q = norm(t);
			if (!q) continue;
			const hit = all.filter((e) => own.get(e).includes(q));
			found.push(...hit.filter((e) => !hit.some((o) => o !== e && e.contains(o))).slice(0, 3));
		}
		if (!found.length) for (const s of sels) { try { found.push(...[...root.querySelectorAll(s)].filter(visible).slice(0, 4)); } catch {} }
		// 글 조각(굵게 · 색 바꾼 낱말)은 그것을 담은 블록으로 — 낱말 하나에 테두리를 두르면 무엇을 고치는지 읽히지 않는다
		found = [...new Set(found.map((e) => { while (e.parentElement && e.parentElement !== root && css(e).display === "inline") e = e.parentElement; return e; }))];
		const S = root.getBoundingClientRect();
		if (found.length > 1 && texts.length > 1) {
			let c = found[0];
			while (c && c !== root && !found.every((e) => c.contains(e))) c = c.parentElement;
			const r = c && c !== root ? c.getBoundingClientRect() : null;
			if (r && r.width * r.height < S.width * S.height * 0.6) found = [c];
		}
		return found.slice(0, 6).map((e) => {
			const r = e.getBoundingClientRect();
			return { x: Math.round(r.left - S.left), y: Math.round(r.top - S.top), w: Math.round(r.width), h: Math.round(r.height) };
		}).filter((b) => b.w > 1 && b.h > 1);
	};
	// 감사(audit.ts)용 — 보이는 요소마다 그려진 자리와 계산된 서식. 굽지 않아 extract 보다 훨씬 빠르다.
	// SVG 속은 그림이라 세지 않는다 (그림 안 색 · 글꼴은 템플릿 밖이어도 PowerPoint 에서 그림이다)
	// 2026.11.30 : 보임 · 투명도 · 가상 요소 바탕은 조상을 거슬러 재는데, 같은 상자 · 쪽 뿌리를 글마다 다시 쟀다. 한 번 감사하는 동안은 쪽이 바뀌지 않으니 요소마다 한 번만 잰다 (mm).
	//   문단 글(line)은 Claude 검토만 읽는다 — 검토를 함께 돌릴 때(m.line)만 모은다
	const auditNodes = (m = {}) => {
		const S = root.getBoundingClientRect();
		const nodes = [];
		const mm = { vis: new Map(), op: new Map(), pse: new Map() };
		const shown = (e) => {
			if (!e || e === document.documentElement) return true;
			let v = mm.vis.get(e);
			if (v === undefined) {
				const s = css(e);
				v = !(s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) && shown(e.parentElement);
				mm.vis.set(e, v);
			}
			return v;
		};
		for (const el of [root, ...root.querySelectorAll("*")]) {
			const tag = el.tagName.toLowerCase();
			if (el !== root && el.parentElement && el.parentElement.closest("svg")) continue;
			if (!shown(el)) continue;
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) continue;
			const s = css(el);
			const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(" ").replace(/\s+/g, " ").trim();
			// 글이 실제로 놓인 범위 — 칸이 쪽 너비 전체여도 가운데 맞춤 글은 가장자리에서 멀다. 여백은 이것으로 잰다
			let tb = null;
			if (own) {
				const rg = document.createRange();
				for (const n of el.childNodes) {
					if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
					rg.selectNodeContents(n);
					const q = rg.getBoundingClientRect();
					if (!q.width) continue;
					tb = tb ? { l: Math.min(tb.l, q.left), t: Math.min(tb.t, q.top), r: Math.max(tb.r, q.right), b: Math.max(tb.b, q.bottom) } : { l: q.left, t: q.top, r: q.right, b: q.bottom };
				}
			}
			const fill = color(s.backgroundColor);
			const bw = Math.max(...["Top", "Right", "Bottom", "Left"].map((k) => (s["border" + k + "Style"] !== "none" ? parseFloat(s["border" + k + "Width"]) || 0 : 0)));
			nodes.push({
				path: pathOf(el), tag, cls: typeof el.className === "string" ? el.className : "",
				x: Math.round(r.left - S.left), y: Math.round(r.top - S.top), w: Math.round(r.width), h: Math.round(r.height),
				text: own.slice(0, 300),
				// 문단 글 — Claude 검토가 읽는 글. own 은 굵게 · 색 바꾼 낱말(인라인 요소)을 빼고 이어 붙여 「야간 가 늘었다」처럼 끊겨,
				// 그대로 넘기면 멀쩡한 띄어쓰기를 틀렸다고 짚는다. 글이나 인라인 글을 직접 품은 블록 요소에만 단다 (안쪽 블록의 글을 겹쳐 담지 않으려고)
				// 2026.11.30 : innerText 는 안쪽 블록(제목 · 다른 문단)까지 담아 「야간 신고 3월 이후 두 배 늘었다」처럼 제목과 본문이 한 문장으로 붙고 제목 글이 두 번 갔다 — 안쪽 블록은 빼고 모은다
				// 상자 넘침 — 높이를 정한 상자의 글이 상자 아래로 넘친다 (자동 맞춤을 켠 상자는 빼고). 점검 「글이 상자를 넘칩니다」
				spill: !!el.style.height && el !== root && !el.hasAttribute("data-fit") && !!(el.innerText || "").trim() && el.scrollHeight - el.clientHeight > 2,
				// 대체 텍스트가 없는 그림 · 차트 (장식용으로 표시한 것은 빼고)
				noAlt: (el.tagName === "IMG" || el.hasAttribute("data-chart")) && !altOf(el) && !el.hasAttribute("data-deco"),
				line: m.line && !INLINE.has(el.tagName) && (own || [...el.children].some((c) => INLINE.has(c.tagName) && c.textContent.trim())) ? lineOf(el).slice(0, 600) : "",
				tbox: tb ? { x: Math.round(tb.l - S.left), y: Math.round(tb.t - S.top), w: Math.round(tb.r - tb.l), h: Math.round(tb.b - tb.t) } : null,
				font: s.fontFamily.split(",")[0].replace(/["']/g, "").trim(),
				size: Math.round(parseFloat(s.fontSize) * 10) / 10, weight: +s.fontWeight || 400,
				color: own ? color(s.color)?.hex || null : null,
				fill: fill && fill.alpha > 0.05 ? fill.hex : null,
				border: bw > 0 ? color(s.borderTopColor)?.hex || null : null,
				radius: parseFloat(s.borderTopLeftRadius) || 0,
				shadow: s.boxShadow !== "none", tshadow: s.textShadow !== "none",
				gradient: /gradient\(/.test(s.backgroundImage), clip: (s.webkitBackgroundClip || s.backgroundClip) === "text",
				...(own && tb ? backOf(el, (tb.l + tb.r) / 2, (tb.t + tb.b) / 2, s, mm) : { bg: null, ink: null }),
			});
		}
		return { w: S.width, h: S.height, nodes };
	};
	/** 블록 요소의 문단 글 — 자기 글과 인라인 요소의 글만 잇는다. 안쪽 블록 · 숨은 요소는 빼고, <br> · 블록 자리는 띄어 쓴다 */
	const lineOf = (el) => {
		let out = "";
		const walk = (n) => {
			for (const c of n.childNodes) {
				if (c.nodeType === 3) { out += c.nodeValue; continue; }
				if (c.nodeType !== 1) continue;
				if (c.tagName === "BR") { out += " "; continue; }
				const d = css(c).display;
				if (d === "none") continue;
				if (INLINE.has(c.tagName) && !d.includes("block") && !d.includes("flex") && !d.includes("grid") && d !== "table") walk(c);
				else out += " ";
			}
		};
		walk(el);
		return out.replace(/\s+/g, " ").trim();
	};
	// 명도 대비(audit.ts contrast)용 — 글 가운데 점 아래에 실제로 깔린 것을 위에서부터 훑어 바탕색을 겹쳐 얻는다.
	// 조상만 따라가면 안 된다: 손으로 놓은 쪽은 글상자와 도형이 형제로 겹쳐 있어, 조상의 바탕은 흰색인데 글은 진한 도형 위에 놓인다.
	// 그림 · 그라데이션 · 도형 그림(svg · canvas · video)이 깔렸으면 바탕을 모르는 것으로 두고(null) 재지 않는다 — 어림으로 짚으면 엉뚱한 곳이 걸린다
	// 2026.11.30 : ::before · ::after 로 그린 바탕(알약 · 배지 · 덮개)도 elementsFromPoint 에 잡히지 않는다. 그런 것이 깔렸으면 모르는 것으로 둔다 —
	//   그러지 않으면 어두운 알약 위 흰 글을 흰 바탕 위 흰 글(1:1)로 짚어 「글을 어둡게」 고치라는 요청이 나갔다
	const mixHex = (top, a, under) => top.match(/../g).map((h, i) => Math.round(parseInt(h, 16) * a + parseInt(under.slice(i * 2, i * 2 + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("").toUpperCase();
	const backOf = (el, x, y, s, mm) => {
		const none = { bg: null, ink: null };
		const pseudo = (e) => { let v = mm.pse.get(e); if (v === undefined) mm.pse.set(e, (v = paintsPseudo(e))); return v; };
		const opa = (e) => {
			if (!e || e === document.documentElement) return 1;
			let v = mm.op.get(e);
			if (v === undefined) mm.op.set(e, (v = (+css(e).opacity || 1) * opa(e.parentElement)));
			return v;
		};
		const at = document.elementsFromPoint(x, y);
		const i = at.indexOf(el);
		if (i < 0) return none;
		const layers = [];
		for (const e of at.slice(i)) {
			const t = e.tagName.toLowerCase();
			if (e !== el && ["img", "svg", "canvas", "video", "iframe", "object"].includes(t)) return none;
			const es = css(e);
			if (es.backgroundImage !== "none" || pseudo(e)) return none;
			const f = color(es.backgroundColor);
			if (!f) continue;
			const a = f.alpha * opa(e);
			layers.push([f.hex, a]);
			if (a >= 0.99) break;
		}
		// 아무것도 깔리지 않았으면 웹뷰 바탕(흰색) — PowerPoint 쪽 바탕도 흰색이다
		let bg = "FFFFFF";
		for (let k = layers.length - 1; k >= 0; k--) bg = mixHex(layers[k][0], Math.min(1, layers[k][1]), bg);
		const c = color(s.color);
		if (!c) return none;
		return { bg, ink: mixHex(c.hex, Math.min(1, c.alpha * opa(el)), bg) };
	};
	/** ::before · ::after 가 바탕을 그린다 (색 · 그림 · 안쪽 그림자) */
	// 모양 도형의 ::before · ::after 는 런타임이 그린 바탕 · 윤곽선이다 (data-deck-geo) — 원본에 없으니 치지 않는다
	const paintsPseudo = (e) => !e.hasAttribute?.("data-deck-geo") && ["::before", "::after"].some((k) => {
		const ps = getComputedStyle(e, k);
		if (ps.content === "none" || ps.content === "normal" || ps.display === "none") return false;
		return (color(ps.backgroundColor)?.alpha ?? 0) > 0.05 || ps.backgroundImage !== "none" || ps.boxShadow !== "none";
	});
	const opacityOf = (el) => { let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) o *= +css(e).opacity || 1; return o; };
	// 글꼴 목록 전체를 넘긴다 — 앞 글꼴이 이 PC 에 없으면 브라우저는 다음 글꼴로 그린다. 내보내기도 같은 차례로 고른다
	const fontOf = (s) => s.fontFamily.split(",").map((f) => f.replace(/["']/g, "").trim()).filter(Boolean).join("|");
	/** 글머리 표지: 목록 문단(data-li)의 맨 앞 span. 글상자 안 글로 치지 않고 PowerPoint 글머리로 넘긴다 (setList) */
	const isMark = (n) => n.nodeType === 1 && n.hasAttribute("data-bu") && !!n.parentElement?.hasAttribute("data-li") && n === n.parentElement.firstElementChild;
	const isTextBlock = (el) => {
		let text = false;
		for (const n of el.childNodes) {
			if (n.nodeType === 3) { if (n.nodeValue.trim()) text = true; }
			else if (n.nodeType === 1 && !isMark(n)) { if (!INLINE.has(n.tagName) || css(n).display.includes("block") || css(n).display === "flex") return false; }
		}
		return text || (el.innerText || "").trim() !== "";
	};
	// 숨은 iframe 에서는 글꼴 · 그림 준비가 끝없이 미뤄질 때가 있다 — 기다림마다 한도를 둔다
	const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))]);
	const hasInlineOnly = (el) => [...el.children].every((c) => isMark(c) || INLINE.has(c.tagName) && !css(c).display.includes("block"));

	// ── 투표 ── (2026.12.03 · Figma Slides 「라이브 상호작용」)
	// 쪽 안의 투표 상자: <div data-poll="v…"><p>질문</p><ol><li>보기</li>…</ol></div>. 질문 · 보기는 보통 글이라 고치고 PPTX 로 그대로 나간다.
	// 막대 · 표 수는 여기서 그린다(data-deck-gen · 원본에 되쓰지 않는다). 수는 앱이 보낸다(polls) — 소유자 앱이 사람마다 한 표로 센다 (polls.ts)
	//   누름   보기 모드(공유 참여자의 무대 · 슬라이드 쇼)에서 보기를 누르면 vote {poll, opt} 를 앱에 올린다. 쇼는 덮개에 이 자리 구멍을 낸다 (liveRects)
	//   숨김   data-poll-hide 면 편집 화면 밖에서는 막대 · 수를 감추고 응답 수만 보인다 — 먼저 나온 결과에 표가 쏠리지 않게 (Figma 「결과 숨기기」 · 2026.12.03).
	//          소유자 앱의 보기 · 쇼에는 「결과 공개」 단추가 서고, 누르면 pollReveal 로 앱이 속성을 걷는다 (polls.ts)
	//   응답   상자 끝에 「응답 n」 — 참여가 오는 것이 보이게. 글은 앱이 보낸다(labels · 이 창에는 말 사전이 없다)
	let pollData = {}, myVotes = {}, pollTick = 0, pollHost = false, pollLabels = { total: "{n}", hidden: "", hiddenTag: "", reveal: "" };
	const pollStyle = document.createElement("style");
	pollStyle.textContent = `[data-poll] li{position:relative;isolation:isolate}
[data-poll] li>.deck-poll-bar{position:absolute;left:0;top:0;bottom:0;z-index:-1;border-radius:inherit;background:color-mix(in srgb,var(--accent,#e5482d) 22%,transparent);transition:width .4s ease}
[data-poll] li>.deck-poll-n{float:right;margin-left:.6em;font-variant-numeric:tabular-nums;opacity:.75}
[data-poll] li[data-deck-mine]>.deck-poll-n::before{content:"✓ "}
[contenteditable] .deck-poll-n,[contenteditable] .deck-poll-bar{display:none}
:root:not([data-deck-edit]) [data-poll] li{cursor:pointer}
[data-poll]>.deck-poll-total{display:flex;align-items:center;gap:.6em;margin-top:.7em;font-size:.72em;opacity:.7;font-variant-numeric:tabular-nums}
[data-poll]>.deck-poll-total button{font:inherit;padding:.2em .7em;border:1px solid currentColor;border-radius:999px;background:none;color:inherit;cursor:pointer;opacity:1}`;
	document.head.appendChild(pollStyle);
	/** 투표 상자의 보기들 — 그 상자 바로 안의 목록 항목만 (안에 든 다른 투표 상자의 것은 빼고) */
	const pollOpts = (el) => [...el.querySelectorAll("li")].filter((li) => li.closest("[data-poll]") === el);
	const drawPolls = () => {
		for (const el of root.querySelectorAll("[data-poll]")) {
			const id = el.getAttribute("data-poll"), counts = Array.isArray(pollData[id]) ? pollData[id] : [];
			const total = counts.reduce((a, b) => a + (+b || 0), 0);
			// 숨긴 투표 — 편집 화면 밖에서는 막대 · 수를 비운다. 내가 고른 표시(✓)는 남는다
			const hide = el.hasAttribute("data-poll-hide") && mode !== "edit";
			pollOpts(el).forEach((li, i) => {
				let bar = li.querySelector(":scope > .deck-poll-bar"), n = li.querySelector(":scope > .deck-poll-n");
				if (!bar) { bar = document.createElement("span"); bar.className = "deck-poll-bar"; bar.setAttribute("data-deck-gen", ""); li.prepend(bar); }
				if (!n) { n = document.createElement("span"); n.className = "deck-poll-n"; n.setAttribute("data-deck-gen", ""); li.appendChild(n); }
				const c = +counts[i] || 0, p = total ? Math.round((c / total) * 100) : 0;
				bar.style.width = hide ? "0" : p + "%";
				n.textContent = hide ? "" : total ? `${c} · ${p}%` : "0";
				li.toggleAttribute("data-deck-mine", myVotes[id] === i);
			});
			// 응답 수 줄 — 상자 끝. 숨긴 투표면 「결과는 발표자가 공개합니다」, 소유자 앱의 보기 · 쇼면 「결과 공개」 단추
			let tl = el.querySelector(":scope > .deck-poll-total");
			if (!tl) { tl = document.createElement("div"); tl.className = "deck-poll-total"; tl.setAttribute("data-deck-gen", ""); el.appendChild(tl); }
			// 편집 화면에서는 숨겨 둔 투표인지를 적는다 (발표 때 결과가 안 보이는 까닭을 알게)
			const tag = hide ? (!pollHost && pollLabels.hidden) : mode === "edit" && el.hasAttribute("data-poll-hide") && pollLabels.hiddenTag;
			tl.textContent = pollLabels.total.replace("{n}", String(total)) + (tag ? " · " + tag : "");
			if (hide && pollHost && pollLabels.reveal) {
				const b = document.createElement("button");
				b.type = "button";
				b.textContent = pollLabels.reveal;
				b.setAttribute("data-poll-reveal", "");
				tl.appendChild(b);
			}
		}
	};
	const pollSoon = () => { if (!pollTick) pollTick = requestAnimationFrame(() => { pollTick = 0; drawPolls(); }); };
	// 보기를 더하거나 Claude 가 쪽을 고쳐 새 항목이 생기면 다시 그린다. 내가 넣은 표시(그 안의 「결과 공개」 단추까지)는 세지 않는다 — 세면 그릴 때마다 다시 그려 멈추지 않는다
	new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && !n.closest?.("[data-deck-gen]") && (n.closest?.("[data-poll]") || n.querySelector?.("[data-poll]"))))) pollSoon(); })
		.observe(root, { childList: true, subtree: true });
	addEventListener("click", (e) => {
		if (mode !== "view") return;
		const li = e.target.closest?.("[data-poll] li"), el = li?.closest("[data-poll]");
		if (!li || !el || !root.contains(el)) return;
		const opt = pollOpts(el).indexOf(li);
		if (opt < 0) return;
		e.preventDefault();
		e.stopPropagation();
		post({ t: "vote", poll: el.getAttribute("data-poll"), opt });
	}, true);
	// 「결과 공개」 — 소유자 앱의 보기 · 쇼에서만 선다. 앱이 이 쪽 파일에서 data-poll-hide 를 걷는다 (polls.ts)
	addEventListener("click", (e) => {
		const b = e.target.closest?.("[data-poll-reveal]"), el = b?.closest("[data-poll]");
		if (!b || !el || !root.contains(el)) return;
		e.preventDefault();
		e.stopPropagation();
		el.removeAttribute("data-poll-hide");
		drawPolls();
		post({ t: "pollReveal", path: pathOf(el), file: decodeURIComponent(location.pathname) });
	}, true);
	/** 편집 화면의 「결과 숨기기」 — 고른 것이 든 투표 상자에 속성을 달고 걷는다 (우클릭 메뉴) */
	const pollHideCmd = (on) => {
		const el = (sel || edit?.el)?.closest?.("[data-poll]");
		if (!el || !root.contains(el)) return;
		if (on) el.setAttribute("data-poll-hide", ""); else el.removeAttribute("data-poll-hide");
		post({ t: "attr", path: pathOf(el), attrs: { "data-poll-hide": on ? "" : null } });
		drawPolls();
		announce();
	};

	// ── 라이브 요소 ── (2026.12.02)
	// 슬라이드 안 <iframe src="../live/<이름>.html">. 그 문서는 스크립트 · 캔버스 · WebGL 이 도는 웹 페이지이고 live.js 가 함께 돈다 (lib.rs is_live).
	// 이 창(슬라이드)은 그 창과만 말하고, 앱 창은 이 창이 아닌 곳에서 온 말을 버린다 (frames.ts).
	//   pace      쪽 목록 썸네일처럼 작게(배율 0.25 미만) 그리는 창에서는 멈춘다 — 쪽마다 장면이 돌면 앱이 느려진다
	//   누름      편집 · 핀 중에는 iframe 이 누름을 가져가지 않는다(위 style) — 둘러싼 상자를 골라 옮긴다. 보기 모드에서만 장면을 만진다
	//   liveShot  굽기(PPTX · PDF · 쪽 그림)가 iframe 자리에 넣을 지금 모습. data-poster 가 있으면 그 그림
	const liveWait = new Map(), liveHello = new WeakSet();
	const liveFrames = () => [...root.querySelectorAll("iframe")];
	const liveRun = () => zoomK >= 0.25;
	function liveSync() {
		document.documentElement.toggleAttribute("data-deck-live", mode === "view" && liveRun());
		for (const f of liveFrames()) f.contentWindow?.postMessage({ __live: 1, t: "pace", run: liveRun() }, "*");
	}
	addEventListener("message", (e) => {
		const m = e.data;
		if (!m || !m.__live) return;
		const f = liveFrames().find((x) => x.contentWindow === e.source);
		if (!f) return;
		if (m.t === "hello") {
			liveHello.add(f);
			f.contentWindow.postMessage({ __live: 1, t: "pace", run: liveRun() }, "*");
		} else if (m.t === "snapped" && liveWait.has(m.req)) {
			liveWait.get(m.req)(m);
			liveWait.delete(m.req);
		} else if (m.t === "key" && mode === "view" && typeof m.key === "string" && /^(Arrow(Left|Right|Up|Down)|Page(Up|Down)|Home|End|Escape)$/.test(m.key)) {
			post({ t: "key", key: m.key });
		}
	});
	// 앱이 기억해 둔 라이브 요소 그림 (2026.12.03). 쪽 목록 · 처음 화면 카드 그림은 구울 때마다 새 창을 띄우므로, 라이브 문서도 매번 새로 떠서
	// 라이브러리(three.js · d3)를 읽고 「떴다」고 답할 때까지 기다렸다. 쪽마다 0.1~0.3초가 더 들고, 라이브러리를 읽는 동안 앱이 60ms 남짓 멈췄다.
	// 앱이 굽기(snapshot)에 아는 그림(liveKnown)을 실어 보내면 기다리지 않고 쓰고, 새로 찍은 그림은 답에 실어 돌려준다(liveFresh).
	// 열쇠는 문서 주소 · 상자 크기 · 배율. 라이브 문서는 틀 크기에 맞춰 그리므로 크기가 다르면 다른 그림이다.
	// 앱은 live/ · assets/ 의 파일이 바뀌거나 덱을 닫으면 버린다 (thumbs.ts). PPTX 내보내기 · 비교 검사는 싣지 않아 늘 지금 모습을 찍는다
	let liveKnown = null, liveFresh = null;
	const liveKey = (f, scale) => { const r = f.getBoundingClientRect(); return `${f.src}|${Math.round(r.width)}x${Math.round(r.height)}|${scale}`; };
	/** 라이브 요소의 지금 모습 (data: PNG). 그 창이 아직 뜨지 않았으면 5초까지 기다린다. 끝내 답이 없으면 null — 빈 자리로 둔다 */
	async function liveShot(f, scale = 2) {
		const poster = f.getAttribute("data-poster");
		if (poster) return toData(new URL(poster, location.href).href);
		const key = liveKey(f, scale), fresh = liveFresh;
		if (liveKnown?.[key]) return liveKnown[key];
		for (let i = 0; i < 50 && !liveHello.has(f); i++) await new Promise((r) => setTimeout(r, 100));
		const win = f.contentWindow;
		if (!win || !liveHello.has(f)) return null;
		const req = Math.random().toString(36).slice(2);
		const m = await within(new Promise((r) => { liveWait.set(req, r); win.postMessage({ __live: 1, t: "snap", req, scale }, "*"); }), 10000);
		liveWait.delete(req);
		const data = m && typeof m.data === "string" && m.data.startsWith("data:image/") ? m.data : null;
		if (data && fresh) fresh[key] = data;
		return data;
	}
	/** 그려진 문서 — 차트 · 머리글/바닥글 · 층 · 모양 도형처럼 이 런타임이 그린 것까지 담고, 편집 틀 · 스크립트는 뺀다.
	 *  주소는 상대 주소 그대로다. 내보내는 쪽(exportHtml.ts)이 base 기준으로 그림 · 서식 · 라이브 문서를 읽어 한 파일에 담는다 */
	function pageHtml() {
		if (geoTick) paintGeo();
		const doc = document.documentElement.cloneNode(true);
		for (const el of doc.querySelectorAll("#deck-ui, #deck-bleed, script")) el.remove();
		for (const el of doc.querySelectorAll("[data-deck-sel], [data-deck-tsel], [data-deck-ebox], [contenteditable]")) for (const a of ["data-deck-sel", "data-deck-tsel", "data-deck-ebox", "contenteditable"]) el.removeAttribute(a);
		for (const a of ["data-deck-edit", "data-deck-cur", "data-deck-live", "data-deck-showall", "data-deck-place", "data-deck-paint", "data-deck-ink"]) doc.removeAttribute(a);
		return { html: "<!doctype html>\n" + doc.outerHTML, base: location.href.split(/[?#]/)[0] };
	}

	// ── 굽기 — 요소를 브라우저가 그린 그대로 PNG 로 ──
	// PowerPoint 가 같은 모양으로 그릴 수 없는 것(그라데이션 · 그림자 · 변형 · 필터 · ::before/::after · 그림 · SVG)은
	// 계산된 서식을 모두 박은 복제본을 SVG foreignObject 에 넣어 같은 엔진으로 그린다. 그림 · 글꼴은 data: 로 바꿔 넣는다
	// (그렇지 않으면 그림이 비거나 캔버스가 막힌다). deep=false 면 자식 없이 그 요소의 바탕 · 테두리 · 그림자만 굽는다.
	const dataCache = new Map();
	const toData = (url) => {
		if (!url || url.startsWith("data:")) return Promise.resolve(url);
		if (!dataCache.has(url)) {
			dataCache.set(url, fetch(url).then((r) => r.blob()).then((b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); })).catch(() => url));
		}
		return dataCache.get(url);
	};
	// <img> 를 그려질 크기로 줄여 넣는다 (2026.12.03). 원본을 통째로 base64 로 넣으면 사진 한 장(수 MB)이 쪽 목록 240px 그림에도 그대로 들어가
	// SVG 를 만들고 · 읽고 · 그리는 일이 모두 그만큼 커진다. 원본 크기(naturalWidth)를 이미 아니까 줄일 때만 받아 한 번에 줄인다(createImageBitmap resize).
	// 줄일 크기는 상자 크기 × 굽는 배율을 덮는 쪽(max)으로 잡고 가로세로 비율을 지켜 object-fit cover · contain · fill 모두 모자라지 않다.
	// 1.5배 넘게 클 때만 줄인다. PPTX 내보내기(배율 2)는 대개 원본 그대로 들어간다.
	// 원본 크기에 따라 그려지는 크기가 바뀌는 것(object-fit none · scale-down · 자르기 object-view-box)은 줄이지 않는다
	const sizedCache = new Map();
	const RASTER = /^image\/(png|jpeg|webp|gif|bmp)$/;
	const imgData = (s, scale) => {
		const url = s.currentSrc || s.src, nw = s.naturalWidth, nh = s.naturalHeight;
		if (!url || url.startsWith("data:") || !nw || !nh) return toData(url);
		const cs = getComputedStyle(s);
		if (cs.objectFit === "none" || cs.objectFit === "scale-down" || (cs.objectViewBox && cs.objectViewBox !== "none")) return toData(url);
		const r = s.getBoundingClientRect();
		const f = Math.max((r.width * scale) / nw, (r.height * scale) / nh);
		if (!(f > 0) || f > 1 / 1.5) return toData(url);
		// 32px 단위로 올린다. 같은 그림을 비슷한 크기로 여러 번 구울 때 다시 쓴다
		const w = Math.min(nw, Math.ceil((nw * f) / 32) * 32), h = Math.max(1, Math.round((nh * w) / nw)), key = `${url}|${w}`;
		if (!sizedCache.has(key)) {
			sizedCache.set(key, (async () => {
				const b = await (await fetch(url)).blob();
				if (!RASTER.test(b.type)) return toData(url);
				const bm = await createImageBitmap(b, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
				const c = document.createElement("canvas");
				c.width = w; c.height = h;
				c.getContext("2d").drawImage(bm, 0, 0);
				bm.close();
				return b.type === "image/jpeg" ? c.toDataURL("image/jpeg", 0.92) : c.toDataURL("image/png");
			})().catch(() => toData(url)));
		}
		return sizedCache.get(key);
	};
	const URLS = /url\(\s*["']?([^"')]+)["']?\s*\)/g;
	const inlineUrls = async (v, base = location.href) => {
		let out = v;
		for (const m of [...v.matchAll(URLS)]) {
			// url(#이름) 은 같은 문서 안 참조(화살촉 marker · 그라데이션 · 자르기)다 — 받아 넣으면 이 쪽 HTML 전체가 되어 구운 그림에서 화살촉이 사라졌다 (2026.11.23)
			if (m[1].startsWith("#")) continue;
			out = out.replace(m[0], `url("${await toData(new URL(m[1], base).href)}")`);
		}
		return out;
	};
	// 글꼴 — 문서의 @font-face 를 가족 이름별로 모아 두고, 굽는 요소 안 글자가 쓰는 가족만 넣는다. data: 로 바꾸는 것은 처음 쓸 때 한 번.
	// 2026.11.25 : 전에는 굽기마다 모든 글꼴(덱에 든 Pretendard 만 2MB 넘음)을 통째로 넣어, 글자 없는 그림 · 도형 · 바탕을 구울 때도 SVG 가 몇 MB 였다
	const famKey = (f) => f.trim().replace(/^["']|["']$/g, "").toLowerCase();
	let faceList = null;
	const faces = () => (faceList ||= (() => {
		const out = [];
		for (const sh of document.styleSheets) {
			let rules;
			try { rules = sh.cssRules; } catch { continue; }
			for (const r of rules) if (r instanceof CSSFontFaceRule) out.push({ fam: famKey(r.style.getPropertyValue("font-family")), src: r.cssText, base: sh.href || location.href, css: null });
		}
		return out;
	})());
	/** 구운 그림에 그려질 글자가 쓰는 가족 — 얕게 구우면 자식(글자)은 빠지고 ::before · ::after 만 남는다. 글자가 없으면 비어 있다 */
	const usedFamilies = (el, deep) => {
		const fams = new Set();
		const pseudo = (e) => ["::before", "::after"].some((w) => { const c = getComputedStyle(e, w).content; return !!c && c !== "none" && c !== "normal" && !!unquote(c); });
		for (const e of deep ? [el, ...el.querySelectorAll("*")] : [el]) {
			const text = deep && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
			if (text || pseudo(e)) for (const f of css(e).fontFamily.split(",")) fams.add(famKey(f));
		}
		return fams;
	};
	const fontCss = async (fams) => {
		const out = [];
		for (const f of faces()) {
			if (!fams.has(f.fam)) continue;
			f.css ||= inlineUrls(f.src, f.base);
			out.push(await f.css);
		}
		return out.join("\n");
	};
	// 논리 속성(inset-inline-start · margin-block-end · inline-size …)은 옮기지 않는다 — 계산 값에는 물리 속성(left · margin-bottom · width)과
	// 둘 다 들어 있고, 뒤에 오는 논리 속성이 나중에 바꾼 left · width 를 이겨 복제본이 슬라이드 (0,0) 으로 간다.
	// (2026.11.17 : 다른 요소 안에 놓인 그림 · SVG 가 빈 그림으로 구워진 까닭이었다)
	const LOGICAL = /^(inset|inline-size|block-size|(min|max)-(inline|block)-size)|-(inline|block)(-|$)/;
	const styleText = async (cs) => {
		let t = "";
		for (let i = 0; i < cs.length; i++) {
			const k = cs[i];
			if (LOGICAL.test(k)) continue;
			let v = cs.getPropertyValue(k);
			if (v.includes("url(")) v = await inlineUrls(v);
			t += `${k}:${v};`;
		}
		return t;
	};
	// 서식 줄이기 (2026.12.03). 계산 값을 모두(속성 400개 남짓) 적으면 요소 하나가 10KB 가까이 되어, 요소 200개 쪽의 SVG 가 2MB 를 넘었다.
	// 그 글을 만들고(200ms) · 직렬화하고 · 읽는(180ms) 일이 쪽 하나 굽기의 절반이었다(그림 많은 가져온 덱 실측).
	// 값이 「부모 값 = 초기값」과 같으면 적지 않는다. 상속되는 속성이면 부모에게서, 아니면 초기값으로 복제본도 같은 값이 된다.
	// 다만 브라우저 기본 서식이 그 태그에 정한 속성(p 여백 · h1 글자 크기 · ul 들여쓰기 …)은 적지 않으면 기본 서식이 들어오므로 늘 적는다.
	// 기본 서식은 태그마다 탐침(all: revert)을 만들어 기본 서식 없는 span 과 견주어 알아낸다. 링크 · 입력 요소 · 표현 속성(align · width …)이 있는 요소는 모두 적는다
	const FULL_TAG =/^(a|input|button|select|textarea|option|optgroup|details|summary|dialog|fieldset|legend|progress|meter|iframe|canvas|video|audio|object|embed)$/i;
	const HINT_ATTR = /^(align|valign|bgcolor|background|border|bordercolor|cellpadding|cellspacing|color|face|size|width|height|hspace|vspace|nowrap|frame|rules|type|start|clear|noshade|char|charoff)$/i;
	let probeBox = null, probeSvg = null, probeUsers = 0, initVals = null, baseVals = null;
	const uaCache = new Map();
	const valsOf = (cs) => { const o = {}; for (let i = 0; i < cs.length; i++) o[cs[i]] = cs.getPropertyValue(cs[i]); return o; };
	/** 탐침 자리를 편다. 굽는 동안만 문서 끝(쪽 밖)에 두고 마지막 굽기가 걷는다(probeDone). 그려진 문서(pageHtml)에 섞이지 않게.
	 *  PPTX 뽑기는 한 창에서 여러 요소를 겹쳐 굽는다. 먼저 끝난 쪽이 걷으면 남은 쪽의 탐침 값이 빈다 */
	const probeDone = () => { if (--probeUsers <= 0) { probeUsers = 0; probeBox?.remove(); } };
	function probeOpen() {
		probeUsers++;
		if (!probeBox) {
			probeBox = document.createElement("div");
			probeBox.setAttribute("style", "all:initial;position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none");
			probeBox.setAttribute("aria-hidden", "true");
			probeSvg = document.createElementNS(SVGNS, "svg");
			probeSvg.setAttribute("style", "all:revert");
			probeBox.append(probeSvg);
		}
		document.documentElement.append(probeBox);
		if (initVals) return;
		const init = document.createElement("span"), base = document.createElement("span");
		init.setAttribute("style", "all:initial");
		base.setAttribute("style", "all:revert");
		probeBox.append(init, base);
		const ics = getComputedStyle(init);
		initVals = valsOf(ics);
		baseVals = valsOf(getComputedStyle(base));
		PROPS = propsOf(ics);
		init.remove();
		base.remove();
	}
	/** 브라우저 기본 서식이 이 태그에 정한 속성. 탐침을 못 만드는 태그면 null (모두 적는다) */
	function uaOf(s) {
		const svg = s.namespaceURI === SVGNS, key = (svg ? "svg:" : "") + s.localName;
		if (!uaCache.has(key)) {
			let set = null;
			try {
				const p = svg ? document.createElementNS(SVGNS, s.localName) : document.createElement(s.localName);
				p.setAttribute("style", "all:revert");
				(svg ? probeSvg : probeBox).append(p);
				const v = valsOf(getComputedStyle(p));
				p.remove();
				set = new Set(Object.keys(v).filter((k) => v[k] !== baseVals[k]));
			} catch { /* 모두 적는다 */ }
			uaCache.set(key, set);
		}
		return uaCache.get(key);
	}
	/** 서식을 옮길 속성 목록 · 초기값 · 이름 → 차례 (2026.12.04). 탐침(all: initial)의 계산된 서식에서 한 번만 만든다.
	 *  논리 속성은 적지 않으므로(LOGICAL) 아예 읽지 않는다. 요소마다 속성 500개 가까이를 이름 · 정규식 · 객체로 다루던 것이 굽기 시간의 큰 몫이었다
	 *  (외부보고 15쪽 요소 315개 · 212ms → 79ms, 나온 서식 글은 같다) */
	let PROPS = null;
	function propsOf(cs) {
		const names = [], init = [], at = new Map();
		for (let i = 0; i < cs.length; i++) {
			const k = cs[i];
			if (LOGICAL.test(k)) continue;
			at.set(k, names.length);
			names.push(k);
			init.push(cs.getPropertyValue(k));
		}
		return { names, init, at, len: cs.length, first: cs[0], last: cs[cs.length - 1] };
	}
	/** 기본 서식이 정한 속성(uaOf)을 PROPS 차례의 참 · 거짓 목록으로: 속성마다 Set 을 찾지 않게 */
	const uaFlagCache = new WeakMap();
	function uaFlags(set) {
		let f = uaFlagCache.get(set);
		if (!f) { f = PROPS.names.map((k) => set.has(k)); uaFlagCache.set(set, f); }
		return f;
	}
	/** 요소의 서식 글. up 은 복제본에서 부모가 될 요소의 값(뿌리면 null: 복제본은 초기값만 물려받는다). 이 요소의 값도 돌려준다 (PROPS 차례의 배열) */
	async function ownStyle(s, cs, up) {
		const svg = s.namespaceURI === SVGNS;
		const ua = FULL_TAG.test(s.localName) || (!svg && [...s.attributes].some((a) => HINT_ATTR.test(a.name))) ? null : uaOf(s);
		const full = !ua;
		const P = PROPS;
		// 이 요소의 속성 목록이 탐침과 다르면 예전처럼 하나씩 읽는다
		if (!P || cs.length !== P.len || cs[0] !== P.first || cs[cs.length - 1] !== P.last) return ownStyleEach(s, cs, up, svg, ua, full);
		const flags = ua && uaFlags(ua);
		const upA = Array.isArray(up) ? up : null;
		const mine = new Array(P.names.length);
		let t = "";
		for (let i = 0; i < P.names.length; i++) {
			const k = P.names[i];
			let v = cs.getPropertyValue(k);
			mine[i] = v;
			// SVG 는 같은 이름의 속성값(fill="…")이 복제본에 남는다. 그 속성은 계산 값으로 늘 덮는다
			if (!full && v === P.init[i] && (up ? (upA ? upA[i] : up[k]) : P.init[i]) === v && !flags[i] && !(svg && s.hasAttribute(k))) continue;
			if (v.includes("url(")) v = await inlineUrls(v);
			t += `${k}:${v};`;
		}
		return [t, mine];
	}
	/** 예전 길: 계산된 서식을 그 차례대로 하나씩. 값은 이름 → 값 객체로 돌려준다 */
	async function ownStyleEach(s, cs, up, svg, ua, full) {
		const mine = {};
		const upA = Array.isArray(up) ? up : null;
		let t = "";
		for (let i = 0; i < cs.length; i++) {
			const k = cs[i];
			let v = cs.getPropertyValue(k);
			mine[k] = v;
			if (LOGICAL.test(k)) continue;
			const pv = !up ? initVals[k] : upA ? upA[PROPS?.at.get(k) ?? -1] : up[k];
			if (!full && v === initVals[k] && pv === v && !ua.has(k) && !(svg && s.hasAttribute(k))) continue;
			if (v.includes("url(")) v = await inlineUrls(v);
			t += `${k}:${v};`;
		}
		return [t, mine];
	}
	const unquote = (c) => (/^["'].*["']$/.test(c) ? c.slice(1, -1).replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1") : "");
	async function styledClone(el, deep, scale) {
		probeOpen();
		const vals = new Map();
		const clone = el.cloneNode(deep);
		const srcs = deep ? [el, ...el.querySelectorAll("*")] : [el];
		const dsts = deep ? [clone, ...clone.querySelectorAll("*")] : [clone];
		// 요소가 수백 개면 서식 옮기기가 한 덩어리로 수백 ms 돈다. 슬라이드 창은 앱 화면과 한 스레드라 그동안 앱이 멈춘다. 12ms 마다 한 번 비켜 준다 (2026.12.03)
		let slice = performance.now();
		for (let i = 0; i < srcs.length; i++) {
			if (performance.now() - slice > 12) { await new Promise((r) => setTimeout(r)); slice = performance.now(); }
			const s = srcs[i], d = dsts[i];
			d.removeAttribute("data-deck-sel");
			d.removeAttribute("contenteditable");
			// 보이는 그대로 굽는다 — 모양 도형(data-deck-geo)은 css() 가 원래 값(깎기 · 네모 테두리)을 주므로 화면에 그린 계산 값을 쓴다
			const [st, mine] = await ownStyle(s, getComputedStyle(s), i === 0 ? null : vals.get(s.parentElement) ?? null);
			d.setAttribute("style", st);
			vals.set(s, mine);
			if (s.tagName === "IMG") d.setAttribute("src", await imgData(s, scale));
			if (s.tagName === "image" || s.tagName === "use") {
				const h = s.getAttribute("href") || s.getAttribute("xlink:href");
				if (h && !h.startsWith("#")) d.setAttribute("href", await toData(new URL(h, location.href).href));
			}
			// 라이브 요소 — 복제본 안의 iframe 은 빈 칸으로 그려진다. 그 창이 준 지금 모습으로 바꾼다
			if (s.tagName === "IFRAME") {
				const im = document.createElement("img");
				// 작게 굽는 쪽 그림(배율 1 미만)은 라이브 요소도 그만큼만 찍는다. 앱이 기억해 두는 그림이 작아진다 (liveKnown). 내보내기 · 비교 검사는 전처럼 2배
				const data = await liveShot(s, scale >= 1 ? 2 : Math.min(2, Math.max(0.5, scale * 2)));
				if (data) im.src = data;
				im.setAttribute("style", d.getAttribute("style"));
				d.replaceWith(im);
				continue;
			}
			if (s.tagName === "CANVAS") {
				const im = document.createElement("img");
				im.src = s.toDataURL();
				im.setAttribute("style", d.getAttribute("style"));
				d.replaceWith(im);
				continue;
			}
			for (const which of ["::before", "::after"]) {
				const ps = getComputedStyle(s, which);
				if (!ps.content || ps.content === "none" || ps.content === "normal") continue;
				const sp = document.createElement("span");
				sp.setAttribute("style", await styleText(ps));
				sp.textContent = unquote(ps.content);
				which === "::before" ? d.prepend(sp) : d.append(sp);
			}
		}
		return clone;
	}
	/** 요소 하나를 굽는다. box 는 슬라이드 좌표로 그릴 영역(그림자가 넘치면 넓힌다). */
	async function bake(el, box, deep, scale = 2) {
		// 숨은 창에서는 다음 그림 틀이 늦게 온다 — 모양 도형 그리기가 밀려 있으면 먼저 한다
		if (geoTick) paintGeo();
		const S = root.getBoundingClientRect();
		// 변형 전 자리 — 복제본을 같은 자리에 두면 변형 · 그림자가 원래대로 그려진다
		const old = el.style.transform;
		const tf = css(el).transform;
		if (tf !== "none") el.style.transform = "none";
		const L = el.getBoundingClientRect();
		if (tf !== "none") el.style.transform = old;
		const clone = await styledClone(el, deep, scale).finally(probeDone);
		if (el !== root) {
			clone.style.position = "absolute";
			clone.style.left = L.left - S.left + "px";
			clone.style.top = L.top - S.top + "px";
			clone.style.margin = "0";
		}
		clone.style.boxSizing = "border-box";
		clone.style.width = L.width + "px";
		clone.style.height = L.height + "px";
		const wrap = document.createElement("div");
		wrap.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
		wrap.setAttribute("style", `position:relative;width:${S.width}px;height:${S.height}px;overflow:hidden;margin:0;background:transparent`);
		const st = document.createElement("style");
		const fams = usedFamilies(el, deep);
		st.textContent = fams.size ? await fontCss(fams) : "";
		wrap.append(st, clone);
		// 다시 칠하기 필터(url(#recolor-…))는 쪽 밖에 있다 — 구운 그림 문서 안에도 함께 넣어야 색이 입혀진다 (2026.12.02)
		if (recolorSvg && clone.outerHTML.includes("#recolor-accent")) wrap.append(recolorSvg.cloneNode(true));
		const xml = new XMLSerializer().serializeToString(wrap);
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${box.w}" height="${box.h}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}"><foreignObject x="0" y="0" width="${S.width}" height="${S.height}">${xml}</foreignObject></svg>`;
		const img = new Image();
		img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
		await within(img.decode(), 8000);
		// 그리지 못한 그림을 빈칸으로 넘기지 않는다 — 빈 그림은 PPT 에서 「빠진 요소」가 된다
		if (!img.complete || !img.naturalWidth) throw new Error("bake: decode failed");
		const c = document.createElement("canvas");
		c.width = Math.max(1, Math.round(box.w * scale));
		c.height = Math.max(1, Math.round(box.h * scale));
		c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
		return c.toDataURL("image/png");
	}
	/** 그림자 · 외곽선 · 필터가 상자 밖으로 그리는 여유 */
	const overflowOf = (s) => {
		let pad = 0;
		if (s.boxShadow !== "none") {
			for (const part of s.boxShadow.split(/,(?![^(]*\))/)) {
				if (part.includes("inset")) continue;
				const n = (part.replace(/rgba?\([^)]*\)|color\([^)]*\)/g, "").match(/-?[\d.]+px/g) || []).map(parseFloat);
				pad = Math.max(pad, Math.abs(n[0] || 0) + Math.abs(n[1] || 0) + (n[2] || 0) * 1.5 + Math.max(0, n[3] || 0));
			}
		}
		if (s.outlineStyle !== "none") pad = Math.max(pad, (parseFloat(s.outlineWidth) || 0) + Math.abs(parseFloat(s.outlineOffset) || 0));
		if (s.filter !== "none") pad = Math.max(pad, 40);
		return Math.ceil(pad);
	};
	const pseudoOn = (el, w) => { if (el.hasAttribute?.("data-deck-geo")) return false; const c = getComputedStyle(el, w).content; return !!c && c !== "none" && c !== "normal"; };
	/** 자식까지 통째로 구워야 하는가 — 그 요소의 효과가 자식의 모양까지 바꾼다 */
	/** 글자 그림자 하나(퍼짐 없음) — PowerPoint 글상자 그림자로 옮긴다. 여럿이면 null (굽는다) */
	const simpleTextShadow = (s) => {
		if (!s.textShadow || s.textShadow === "none" || splitTop(s.textShadow).length > 1) return null;
		const c = color((/rgba?\([^)]*\)|color\([^)]*\)/.exec(s.textShadow) || [])[0]);
		const n = (s.textShadow.replace(/rgba?\([^)]*\)|color\([^)]*\)/g, "").match(/-?[\d.]+px/g) || []).map(parseFloat);
		return c && n.length >= 2 ? { x: n[0], y: n[1], blur: n[2] || 0, ...c } : null;
	};
	/** 내보낼 도형 효과 — 네온(반지름 px · 색) · 부드러운 가장자리(px) · 반사 종류 · 입체 효과 이름. 없으면 null (3차원 회전은 one 이 따로 단다) */
	const fxItem = (el) => {
		const fx = fxOf(el);
		if (!fx || (!fx.glow && !fx.soft && !fx.reflect && !fx.bevel)) return null;
		const gc = fx.glow ? color(fx.glow.color) : null;
		return { glow: fx.glow && gc ? { r: fx.glow.r, hex: gc.hex, alpha: gc.alpha } : null, soft: fx.soft || 0, reflect: fx.reflect, bevel: fx.bevel };
	};
	/** 도형 효과가 그린 것을 걷어 낸 계산 서식 — 네온 · 입체 효과 층 · 부드러운 가장자리 mask 는 내보낼 때 PowerPoint 효과로 따로 간다 (fxOf) */
	const plainStyle = (el, s) => {
		const fx = el.style?.getPropertyValue("--fx-glow") || el.style?.getPropertyValue("--fx-soft") || el.style?.getPropertyValue("--fx-bevel") ? fxOf(el) : null;
		if (!fx) return s;
		return new Proxy(s, { get: (t, k) => (k === "boxShadow" ? fx.shadow || "none" : (k === "maskImage" || k === "webkitMaskImage") && fx.soft ? "none" : typeof t[k] === "function" ? t[k].bind(t) : t[k]) });
	};
	const needsDeep = (el, s) =>
		["IMG", "CANVAS", "VIDEO", "PICTURE", "IFRAME", "svg"].includes(el.tagName) ||
		s.transform !== "none" || s.filter !== "none" || (s.backdropFilter && s.backdropFilter !== "none") || s.mixBlendMode !== "normal" ||
		(s.clipPath !== "none" && !isGeom(el.getAttribute?.("data-shape"))) || (s.maskImage && s.maskImage !== "none") || (s.webkitMaskImage && s.webkitMaskImage !== "none") ||
		(s.textShadow !== "none" && !simpleTextShadow(s)) || vertOf(s) === undefined || s.backgroundClip === "text" || s.webkitBackgroundClip === "text" ||
		(s.display === "list-item" && s.listStyleType !== "none") ||
		// 2026.12.02 : 세로 글(텍스트 방향 넷)은 PowerPoint 글상자 vert 로, 단을 나눈 글은 글상자 하나의 numCol 로 옮긴다. 그 밖의 세로쓰기 · 글 아닌 것이 든 단은 전처럼 굽는다
		(!!textCols(s) && !(isTextBlock(el) && hasInlineOnly(el)) && !paraLeaves(el));
	/** 단을 나눈 덩이의 문단 — 글 · 인라인만 든 맨 안쪽 덩이를 문서 차례로. 그림 · 표 · 맨 글이 섞였거나 문단이 없으면 null (통째로 굽는다).
	 *  문단마다 글상자를 따로 두면 단 경계에서 잘린 문단의 자리를 잴 수 없어 글상자 하나에 모은다 (colText) */
	const paraLeaves = (el) => {
		const out = [];
		const walk = (e) => {
			for (const n of e.childNodes) {
				if (n.nodeType === 3) { if (n.nodeValue.trim()) return false; continue; }
				if (n.nodeType !== 1 || ["SCRIPT", "STYLE", "BR"].includes(n.tagName) || !visible(n)) continue;
				if (n.matches(NOTEXT) || n.querySelector(NOTEXT)) return false;
				if (isTextBlock(n) && hasInlineOnly(n)) out.push(n);
				else if (n.children.length && walk(n) === false) return false;
			}
		};
		return walk(el) === false || !out.length ? null : out;
	};
	/** 바깥 그림자 하나(안쪽 · 퍼짐 없음) — PowerPoint 도형 그림자로 그대로 옮긴다. 그 밖의 그림자는 null (상자를 굽는다).
	 *  2026.11.24 : 가져온 PPTX 의 도형 그림자를 box-shadow 로 그리게 되어, 굽지 않고 도형 그림자로 내보낸다 */
	const simpleShadow = (s) => {
		if (s.boxShadow === "none" || s.boxShadow.split(/,(?![^(]*\))/).length > 1 || s.boxShadow.includes("inset")) return null;
		const c = color((/rgba?\([^)]*\)|color\([^)]*\)/.exec(s.boxShadow) || [])[0]);
		const n = (s.boxShadow.replace(/rgba?\([^)]*\)|color\([^)]*\)/g, "").match(/-?[\d.]+px/g) || []).map(parseFloat);
		if (!c || n.length < 2 || (n[3] || 0) !== 0) return null;
		return { x: n[0], y: n[1], blur: n[2] || 0, ...c };
	};
	/** 괄호 밖 쉼표로 가른다 — rgb(1, 2, 3) 안의 쉼표는 가르지 않는다 */
	const splitTop = (v) => {
		const out = [];
		let d = 0, at = 0;
		for (let i = 0; i < v.length; i++) {
			if (v[i] === "(") d++;
			else if (v[i] === ")") d--;
			else if (v[i] === "," && !d) { out.push(v.slice(at, i).trim()); at = i + 1; }
		}
		out.push(v.slice(at).trim());
		return out.filter(Boolean);
	};
	/** 그라데이션 칸이 색 자리(색 + 자리%)인가 — 아니면 방향 · 모양 머리다. color() 는 모르는 말도 검정으로 읽어 쓰지 못한다 */
	const isStop = (p) => CSS.supports("color", p.replace(/\s+-?[\d.]+%$/, ""));
	const TO = { "to top": 0, "to top right": 45, "to right top": 45, "to right": 90, "to bottom right": 135, "to right bottom": 135, "to bottom": 180, "to bottom left": 225, "to left bottom": 225, "to left": 270, "to top left": 315, "to left top": 315 };
	/** 바탕 그림(background-image) → PowerPoint 채우기 (2026.12.01 「도형 채우기 › 그라데이션 · 그림 · 질감」).
	 *  선형 · 방사형 그라데이션 하나, 그림 하나(바둑판 · 꽉 채우기 · 늘이기)만 옮긴다. 여럿을 겹쳤거나 모르는 꼴이면 null — 전처럼 굽는다 */
	const bgOf = (s) => {
		const v = (s.backgroundImage || "").trim();
		if (!v || v === "none" || splitTop(v).length !== 1) return null;
		const g = /^(linear|radial)-gradient\((.*)\)$/.exec(v);
		if (g) {
			const parts = splitTop(g[2]);
			let angle = 180;
			if (g[1] === "linear") {
				const a = /^(-?[\d.]+)deg$/.exec(parts[0]);
				if (a) { angle = ((+a[1] % 360) + 360) % 360; parts.shift(); }
				else if (parts[0] in TO) angle = TO[parts.shift()];
				else if (!isStop(parts[0])) return null;
			} else if (!isStop(parts[0])) {
				// 방사형은 가운데에서 퍼지는 것만 — 다른 자리(at 30% 20%)는 PowerPoint 채우기로 같게 못 그린다
				if (!/^(circle|ellipse)?\s*((closest|farthest)-(side|corner))?\s*(at (center|50% 50%))?$/.test(parts[0])) return null;
				parts.shift();
			}
			const stops = parts.map((p) => {
				const m = /^(.*?)(?:\s+(-?[\d.]+)%)?$/.exec(p);
				const c = color(m[1].trim());
				return { pos: m[2] == null ? null : +m[2] / 100, hex: c ? c.hex : "FFFFFF", alpha: c ? c.alpha : 0, bad: /px|em|calc/.test(p) };
			});
			if (stops.length < 2 || stops.some((x) => x.bad)) return null;
			// 자리를 적지 않은 색은 앞뒤 사이에 고르게 (CSS 와 같다)
			if (stops[0].pos == null) stops[0].pos = 0;
			if (stops[stops.length - 1].pos == null) stops[stops.length - 1].pos = 1;
			for (let i = 1; i < stops.length; i++) {
				if (stops[i].pos != null) continue;
				let j = i; while (stops[j].pos == null) j++;
				for (let k = i; k < j; k++) stops[k].pos = stops[i - 1].pos + ((stops[j].pos - stops[i - 1].pos) * (k - i + 1)) / (j - i + 1);
			}
			return { grad: { radial: g[1] === "radial", angle, stops: stops.map(({ pos, hex, alpha }) => ({ pos: Math.max(0, Math.min(1, pos)), hex, alpha })) } };
		}
		const u = /^url\("?(.*?)"?\)$/.exec(v);
		if (!u) return null;
		const rep = s.backgroundRepeat, size = s.backgroundSize;
		const mode = rep.startsWith("repeat") && size === "auto" ? "tile" : size === "cover" ? "cover" : size === "100% 100%" ? "stretch" : null;
		return mode ? { pic: { url: u[1], mode } } : null;
	};
	/** 그림 채우기의 바이트 · 크기 — 내보낼 때만 읽는다 */
	const picFill = async (url) => {
		const b = await (await fetch(url)).blob();
		const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
		const im = new Image();
		im.src = data;
		await im.decode();
		return { data, iw: im.naturalWidth, ih: im.naturalHeight };
	};
	/** 그 요소의 바탕 · 테두리만 구우면 되는가 — PowerPoint 도형으로 같은 모양이 안 나온다 */
	const needsShallow = (el, s) => {
		if ((s.backgroundImage !== "none" && !bgOf(s)) || (s.boxShadow !== "none" && !simpleShadow(s)) || (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0)) return true;
		if (pseudoOn(el, "::before") || pseudoOn(el, "::after")) return true;
		const rad = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
		if (new Set(rad).size > 1 || rad[0].trim().includes(" ")) return true;
		const sides = ["Top", "Right", "Bottom", "Left"].map((k) => [parseFloat(s["border" + k + "Width"]) || 0, s["border" + k + "Style"], s["border" + k + "Color"]]).filter(([w, st]) => w > 0 && st !== "none");
		if (sides.some(([, st]) => !["solid", "dashed", "dotted"].includes(st))) return true;
		// 네 변이 다 있는데 굵기 · 모양 · 색이 다르거나, 일부 변만 있으면서 모서리가 둥글면 도형 · 선으로 같게 못 그린다
		if (sides.length === 4 && new Set(sides.map((x) => x.join("|"))).size > 1) return true;
		if (sides.length > 0 && sides.length < 4 && parseFloat(rad[0]) > 0) return true;
		return false;
	};

	// 첫 줄 기준선 — 첫 글자의 글자 상자 위끝 + 글꼴 위 높이(ascent). DOM 을 건드리지 않고 잰다
	// (flex 상자에 재는 요소를 넣으면 배치가 바뀐다). 줄 높이가 normal 이면 글꼴의 위 · 아래 높이 합이다.
	const metric = document.createElement("canvas").getContext("2d");
	const fontMetrics = (s) => {
		metric.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
		const m = metric.measureText("가Ag");
		return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent };
	};
	function firstBaseline(el) {
		const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		for (let n; (n = w.nextNode());) {
			const i = n.nodeValue.search(/\S/);
			if (i < 0) continue;
			const r = document.createRange();
			r.setStart(n, i); r.setEnd(n, i + 1);
			const rect = r.getClientRects()[0];
			if (!rect) continue;
			const s = css(n.parentElement);
			return { y: rect.top + fontMetrics(s).asc, size: parseFloat(s.fontSize), s };
		}
		return null;
	}

	// 글자 조각. 브라우저가 실제로 줄을 바꾼 자리에서 조각을 나누고 soft 를 단다 — PPT 에서 같은 자리에 줄 바꿈(<a:br>)을 넣어
	// 한국어 낱말 끊기(keep-all)와 줄 수가 웹과 같게 된다. PowerPoint 는 한국어를 글자 단위로 끊는다.
	// 2026.12.02 : 세로 글은 줄이 옆으로 넘어간다 — 글자의 왼쪽 좌표로 줄을 가른다 (90° 는 왼쪽으로, 270° · 스택형은 오른쪽으로).
	//   단을 나눈 글(up · 제 단)은 다음 단 머리에서 줄이 위로 돌아간다 — 그것도 줄 바꿈이다
	function runsOf(el, noMark, up) {
		const runs = [];
		// 지금 줄이 차지한 자리 — 줄이 나아가는 쪽 좌표의 시작(top) · 끝(bottom). 가로 글은 위 · 아래, 세로 글은 옆
		const line = { top: null, bottom: null };
		const range = document.createRange();
		const es = css(el), v = vertOf(es), wrapUp = !!up || !!textCols(es);
		const spanAt = (n, i) => {
			range.setStart(n, i); range.setEnd(n, i + 1);
			const r = range.getClientRects()[0];
			if (!r) return null;
			if (!v) return [r.top, r.bottom];
			return v === "vert270" || v === "wordArtVert" ? [r.left, r.right] : [-r.right, -r.left];
		};
		const walk = (node) => {
			for (const n of node.childNodes) {
				if (n.nodeType === 3) {
					const s = css(n.parentElement), c = color(s.color);
					const tt = s.textTransform;
					const raw = tt === "uppercase" ? n.nodeValue.toUpperCase() : tt === "lowercase" ? n.nodeValue.toLowerCase() : n.nodeValue;
					// white-space: pre · pre-wrap · break-spaces 는 빈칸이 곧 들여쓰기다 — 합치거나 덜어 내지 않는다
					const pre = /^(pre|pre-wrap|break-spaces)$/.test(s.whiteSpace);
					const clean = pre ? (x) => x.replace(/\t/g, "    ").replace(/\r?\n/g, "") : (x) => x.replace(/\s+/g, " ");
					if (!raw.trim() && !runs.length && !pre) continue;
					const style = {
						size: parseFloat(s.fontSize), weight: +s.fontWeight || 400, bold: +s.fontWeight >= 600, italic: s.fontStyle === "italic",
						spacing: parseFloat(s.letterSpacing) || 0,
						underline: s.textDecorationLine.includes("underline"), strike: s.textDecorationLine.includes("line-through"),
						color: c ? c.hex : "000000", alpha: c ? c.alpha : 1, font: fontOf(s),
						// 글 조각(인라인)의 바탕색 = PowerPoint 의 글자 강조 표시. 문단 · 상자 바탕은 상자가 따로 그린다
						highlight: s.display.startsWith("inline") && n.parentElement !== el ? color(s.backgroundColor)?.hex || null : null,
						// 위 · 아래 첨자 — PowerPoint 는 첨자를 스스로 줄여 그린다. 크기는 첨자가 아닌 둘레 글의 크기로 넘긴다 (두 번 줄지 않게)
						script: (() => { for (let e = n.parentElement; e && e !== el.parentElement; e = e.parentElement) { const va = css(e).verticalAlign; if (va === "super" || va === "sub") return { kind: va, size: parseFloat(css(e.parentElement).fontSize) }; } return null; })(),
						// 텍스트 윤곽선 (-webkit-text-stroke) — PowerPoint 글자 윤곽선
						stroke: (parseFloat(s.webkitTextStrokeWidth) || 0) > 0 ? { w: parseFloat(s.webkitTextStrokeWidth), hex: color(s.webkitTextStrokeColor)?.hex || "000000" } : null,
						// 하이퍼링크 — 그 글 덩이 안의 <a href> (PowerPoint 글 하이퍼링크)
						link: (() => { const a = n.parentElement.closest("a[href]"); return a && el.contains(a) ? a.getAttribute("href") : null; })(),
					};
					let start = 0, soft = false;
					// 첨자 글자는 위 · 아래로 비켜 앉아 줄이 바뀐 것처럼 보인다 — 줄 바뀜 판정에서 뺀다 (2026.12.01 : H₂O 의 ₂ 앞에 줄바꿈이 끼었다)
					for (let i = 0; i < raw.length && !style.script; i++) {
						if (/\s/.test(raw[i])) continue;
						const at = spanAt(n, i);
						if (!at) continue;
						const [top, bottom] = at, half = (bottom - top) / 2;
						// 2026.12.03 : 윗변이 내려간 것만으로 줄 바꿈을 보지 않는다. 「4<span>건</span>」처럼 큰 숫자 옆 작은 단위는 바닥선이 같아
						//   윗변만 수십 px 아래다 — 그것을 줄 바꿈으로 보아 PPT 에서 단위가 한 줄 아래로 떨어졌다.
						//   지금 줄의 아랫변 가까이(글자 높이의 절반 안)까지 내려와야 다음 줄이다. 줄 높이가 글자보다 좁아 줄끼리 겹쳐도 가른다
						const down = line.top != null && top > line.top + 2 && top > line.bottom - half;
						const back = wrapUp && line.top != null && top < line.top - 2 && bottom < line.top + half;
						if (down || back) {
							// 빈칸을 지키는 글은 새 줄 앞의 들여쓰기가 새 줄 몫이다
							const nl = pre ? raw.lastIndexOf("\n", i) : -1;
							const cut = nl >= start ? nl + 1 : i;
							if (cut > start) runs.push({ ...style, pre, text: clean(raw.slice(start, cut)), soft });
							else if (!runs.length || runs[runs.length - 1].br) { /* 앞에 조각이 없으면 줄 바꿈만 */ }
							start = cut;
							soft = true;
							line.top = top; line.bottom = bottom;
						} else if (line.top == null) { line.top = top; line.bottom = bottom; }
						else { line.top = Math.min(line.top, top); line.bottom = Math.max(line.bottom, bottom); }
					}
					runs.push({ ...style, pre, text: clean(raw.slice(start)), soft });
				} else if (n.nodeType === 1) {
					if (n.tagName === "BR") { runs.push({ text: "\n", br: true }); line.top = line.bottom = null; }
					else if (noMark && isMark(n)) { /* 글머리 표지는 문단의 글머리로 넘긴다 */ }
					else if (visible(n)) walk(n);
				}
			}
		};
		walk(el);
		// 줄 끝 · 줄 머리 빈칸은 덜어 낸다 — 들여쓰기 줄바꿈과 끊긴 자리의 빈칸이 PPT 에서 빈칸으로 남는다
		runs.forEach((r, i) => {
			if (r.br) return;
			const next = runs[i + 1];
			if (!r.pre && (i === 0 || r.soft || runs[i - 1]?.br)) r.text = r.text.replace(/^\s+/, "");
			if (!next || next.soft || next.br) r.text = r.text.replace(/\s+$/, "");
		});
		return runs.filter((r) => r.br || r.text !== "");
	}

	/** bake: false 면 요소를 굽지 않고 자리만 — exact 내보내기는 쪽 그림 한 장 위 투명 글이라 구운 것을 버린다 (2026.11.30) */
	/** 아이콘 svg → 홀로 서는 SVG 데이터 주소 (2026.12.02). PowerPoint 아이콘처럼 svgBlip 으로 나가 「도형으로 변환」 · 그래픽 채우기가 된다.
	 *  currentColor 는 지금 색(#RRGGBB)으로 — PowerPoint 는 CSS 색 상속을 모른다. 너비 · 높이는 4배: pptxgenjs 가 이 크기로 PNG 대체 그림을 그린다.
	 *  글자 색의 투명도는 빼고 돌려준다 — 그림 투명도(alphaModFix)로 단다 */
	const iconSvgData = (el, r) => {
		const c = el.cloneNode(true), col = color(css(el).color) || { hex: "000000", alpha: 1 }, k = 4;
		for (const a of [...c.attributes]) if (a.name === "style" || a.name === "class" || a.name.startsWith("data-")) c.removeAttribute(a.name);
		c.setAttribute("width", String(Math.max(1, Math.round(r.w * k))));
		c.setAttribute("height", String(Math.max(1, Math.round(r.h * k))));
		for (const x of [c, ...c.querySelectorAll("*")]) for (const a of ["stroke", "fill"]) if (x.getAttribute(a) === "currentColor") x.setAttribute(a, "#" + col.hex);
		const text = new XMLSerializer().serializeToString(c);
		return { data: "data:image/svg+xml;base64," + btoa(String.fromCharCode(...new TextEncoder().encode(text))), alpha: col.alpha };
	};
	/** 내보내기 재기 — 숨긴 개체(data-hide)도 재야 PPTX 에 숨긴 도형으로 남는다. 재는 동안만 숨기기를 푼다 */
	async function extract(opts = {}) {
		document.documentElement.setAttribute("data-deck-showall", "");
		try { return await extractAll(opts); }
		finally { document.documentElement.removeAttribute("data-deck-showall"); }
	}
	async function extractAll(opts = {}) {
		const cook = (el, box, deep) => (opts.bake === false ? Promise.resolve(null) : bake(el, box, deep));
		await within(document.fonts.ready, 3000);
		const S = root.getBoundingClientRect();
		const R = (r) => ({ x: r.left - S.left, y: r.top - S.top, w: r.width, h: r.height });
		const items = [];
		const fails = [];
		const rs = css(root);
		const bg = color(rs.backgroundColor) || color(css(document.body).backgroundColor);
		// 슬라이드 바탕에 그림 · 그라데이션 · 장식이 있으면 바탕을 구워 맨 아래에 깐다
		if (rs.backgroundImage !== "none" || pseudoOn(root, "::before") || pseudoOn(root, "::after")) {
			try { items.push({ type: "image", x: 0, y: 0, w: S.width, h: S.height, data: await cook(root, { x: 0, y: 0, w: S.width, h: S.height }, false), baked: "background", tag: "section" }); } catch {}
		}
		// 조상이 넘친 부분을 자르면(overflow) 굽는 상자도 그만큼 줄인다 — 잘라 쓴 그림(PPT 의 그림 자르기)이 PPTX 에서 원본 크기로 튀어나왔다 (2026.11.18)
		const clipped = (el, box) => {
			let x0 = box.x, y0 = box.y, x1 = box.x + box.w, y1 = box.y + box.h;
			for (let a = el.parentElement; a && a !== root && a !== document.body; a = a.parentElement) {
				const o = css(a);
				if (o.overflowX === "visible" && o.overflowY === "visible") continue;
				const c = R(a.getBoundingClientRect());
				if (o.overflowX !== "visible") { x0 = Math.max(x0, c.x); x1 = Math.min(x1, c.x + c.w); }
				if (o.overflowY !== "visible") { y0 = Math.max(y0, c.y); y1 = Math.min(y1, c.y + c.h); }
			}
			return x1 - x0 < 0.5 || y1 - y0 < 0.5 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
		};
		/** 넘친 부분을 자르는 둥근 조상과 모서리를 맞댄 상자가 화면에서 잘려 보이는 반지름 [왼위, 오른위, 오른아래, 왼아래] */
		const cornersOf = (el, box) => {
			const out = [0, 0, 0, 0];
			for (let a = el.parentElement; a && a !== root && a !== document.body; a = a.parentElement) {
				const o = css(a);
				if (o.overflowX === "visible" || o.overflowY === "visible") continue;
				const c = R(a.getBoundingClientRect()), px = (k) => parseFloat(o[k]) || 0;
				const bt = px("borderTopWidth"), br = px("borderRightWidth"), bb = px("borderBottomWidth"), bl = px("borderLeftWidth");
				const left = box.x <= c.x + bl + 1, top = box.y <= c.y + bt + 1, right = box.x + box.w >= c.x + c.w - br - 1, bottom = box.y + box.h >= c.y + c.h - bb - 1;
				[[left && top, "borderTopLeftRadius", bl], [right && top, "borderTopRightRadius", br], [right && bottom, "borderBottomRightRadius", br], [left && bottom, "borderBottomLeftRadius", bl]]
					.forEach(([hit, k, w], i) => { if (hit) out[i] = Math.max(out[i], px(k) - w); });
			}
			return out;
		};
		/** 구운 그림의 모서리를 둥글게 도려낸다 */
		const roundPng = async (data, box, radii) => {
			if (!data || !radii.some((x) => x > 0.5)) return data;
			const img = new Image();
			img.src = data;
			await img.decode();
			const cv = document.createElement("canvas");
			cv.width = img.naturalWidth; cv.height = img.naturalHeight;
			const g = cv.getContext("2d");
			g.beginPath();
			g.roundRect(0, 0, cv.width, cv.height, radii.map((x) => x * (cv.width / box.w)));
			g.clip();
			g.drawImage(img, 0, 0);
			return cv.toDataURL("image/png");
		};
		// 묶음 — 도형마다 그것을 낳은 요소와 그 조상 요소의 번호(g)를 단다. 내보낼 때 같은 요소에서 나온 도형 둘 이상을
		// PowerPoint 그룹으로 묶는다 (exportPptx.ts groupSlides). 카드 하나가 상자 · 제목 · 본문으로 흩어지면 옮길 때 하나씩 끌어야 했다
		const groups = {}, animEls = [], gidOf = new Map(), marks = [], links = [], alts = [];
		let gid = 0;
		/** 도형 하나를 (cx, cy) 를 축으로 deg 만큼 돌린다 — 가운데 자리를 옮기고 PowerPoint 회전 각을 더한다. 선은 두 끝을 옮긴다 */
		const turnItem = (it, cx, cy, deg) => {
			const a = (deg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
			const rot = (x, y) => [cx + (x - cx) * cs - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * cs];
			if (it.type === "line") { [it.x1, it.y1] = rot(it.x1, it.y1); [it.x2, it.y2] = rot(it.x2, it.y2); return; }
			const [nx, ny] = rot(it.x + it.w / 2, it.y + it.h / 2);
			it.x = nx - it.w / 2;
			it.y = ny - it.h / 2;
			it.rot = (((it.rot || 0) + deg) % 360 + 360) % 360;
		};
		/** 단을 나눈 글상자의 높이 — PowerPoint 는 첫 단을 글상자 끝까지 채우므로, 글상자를 웹의 첫 단 글 높이(+ 줄 반 칸)로 줄여야 같은 줄에서 다음 단으로 넘어간다.
		 *  고르게 나눈 단(column-fill: balance)과, 첫 단부터 채워도 브라우저가 마지막 두 줄을 함께 넘기는 경우(widows)다 (2026.12.02 쪽 그림으로 견주었다) */
		const balancedH = (ch, s, x, top, w, h, lh) => {
			const c = textCols(s);
			if (!c) return h;
			const right = S.left + x + (w - c.gap * (c.n - 1)) / c.n + 1, rg = document.createRange();
			rg.selectNodeContents(ch);
			const bs = [...rg.getClientRects()].filter((q) => q.width > 0 && q.left < right).map((q) => q.bottom - S.top);
			return bs.length ? Math.min(h, Math.max(...bs) - top + lh / 2) : h;
		};
		/** 단을 나눈 덩이 → 글상자 하나 (2026.12.02). 문단마다 맞춤 · 글머리 · 앞 여백 · 줄 높이 · 왼쪽 들여쓰기를 첫 조각(para)에 단다 (exportPptx toRuns).
		 *  글상자는 덩이의 안쪽 여백 안(content box) — 단 사이 간격 · 단 수는 PowerPoint 가 그린다 */
		const colText = (ch, s, r, op) => {
			const paras = paraLeaves(ch);
			if (!paras) return null;
			const ALIGN = (a) => (a === "start" ? "left" : a === "end" ? "right" : a);
			const runs = [];
			paras.forEach((p, k) => {
				const ps = css(p), mark = [...p.children].find(isMark);
				// 단 경계에서 줄이 위로 돌아가도 줄 바꿈으로 본다 (runsOf up)
				const pr = runsOf(p, !!mark, true);
				if (!pr.length) return;
				if (runs.length) runs.push({ text: "\n", br: true });
				// 왼쪽 들여쓰기 — 덩이 안쪽 왼쪽에서 이 문단 글까지 (조상 목록의 여백 · 안쪽 여백까지). 단 안에서 같은 거리다
				let lead = parseFloat(ps.paddingLeft) || 0;
				for (let e = p; e && e !== ch; e = e.parentElement) { const es = css(e); lead += (parseFloat(es.marginLeft) || 0) + (e === p ? 0 : (parseFloat(es.paddingLeft) || 0)) + (parseFloat(es.borderLeftWidth) || 0); }
				// 글머리 — 앱의 목록 문단(data-bu 표지)이나 목록 항목(li 의 disc · decimal)
				const li = ps.display === "list-item" && ps.listStyleType !== "none";
				const bullet = mark ? (/^\d+/.test(mark.getAttribute("data-bu")) ? { num: parseInt(mark.getAttribute("data-bu"), 10) } : { char: mark.getAttribute("data-bu") || "•" })
					: li ? (/decimal|numeric/.test(ps.listStyleType) ? { num: [...p.parentElement.children].filter((x) => x.tagName === "LI").indexOf(p) + 1 } : { char: "•" }) : null;
				const lhRaw = parseFloat(ps.lineHeight), fm = fontMetrics(ps);
				// 앞 문단과의 사이 — 맞닿은 여백은 큰 쪽 하나 (CSS 여백 겹침)
				const before = k ? Math.max(parseFloat(css(paras[k - 1]).marginBottom) || 0, parseFloat(ps.marginTop) || 0) : 0;
				const para = { align: ALIGN(ps.textAlign), lh: isNaN(lhRaw) ? fm.asc + fm.desc : lhRaw, before, lead: bullet ? Math.max(lead, 1) : lead, bullet };
				// 맞춤은 문단의 모든 조각에 — pptxgenjs 는 맞춤이 다른 조각에서 문단을 새로 연다
				for (const x of pr) if (!x.br) x.align = para.align;
				pr[0].para = para;
				runs.push(...pr);
			});
			if (!runs.length) return null;
			const pl = parseFloat(s.paddingLeft) + (parseFloat(s.borderLeftWidth) || 0), pr = parseFloat(s.paddingRight) + (parseFloat(s.borderRightWidth) || 0);
			const pt = parseFloat(s.paddingTop) + (parseFloat(s.borderTopWidth) || 0), pb = parseFloat(s.paddingBottom) + (parseFloat(s.borderBottomWidth) || 0);
			const top = r.y + pt, fb = firstBaseline(paras[0]), p0 = runs.find((x) => x.para).para;
			return { type: "text", x: r.x + pl, y: top, w: r.w - pl - pr, h: balancedH(ch, s, r.x + pl, top, r.w - pl - pr, r.h - pt - pb, p0.lh), runs, align: p0.align, valign: "top", lineHeight: p0.lh,
				baseline: fb ? fb.y - S.top - top : null, size0: fb ? fb.size : parseFloat(css(paras[0]).fontSize), alpha: op,
				ins: padsOf(s), vert: vertOf(s) || undefined, cols: textCols(s) };
		};
		/** 돌리기만 한 요소의 각도 — 인라인 transform 이 rotate() 하나뿐이고 표가 없을 때. 아니면 0 (전처럼 굽는다) */
		const spinOf = (ch) => {
			if (!ch.style?.transform) return 0;
			const p = tfOf(ch);
			if (!p.rot || p.x || p.y || p.rest || ch.tagName === "TABLE" || ch.querySelector("table")) return 0;
			return p.rot;
		};
		const visit = async (el, chain) => {
			for (const ch of el.children) {
				if (!(ch instanceof Element) || ch.tagName === "SCRIPT" || ch.tagName === "STYLE" || !visible(ch)) continue;
				const me = [...chain, ++gid];
				// 그룹 이름 — PowerPoint 「선택 창」에서 알아보게 이름표 · 첫 줄 글 · class 순으로 고른다 (div 만으로는 어느 묶음인지 모른다)
				const line = (ch.innerText || "").trim().split(/\r?\n/)[0].trim();
				groups[gid] = ch.dataset?.name || ch.getAttribute("aria-label") || ch.id || (line && (line.length > 24 ? line.slice(0, 24) + "…" : line)) || (typeof ch.className === "string" && ch.className.trim().split(/\s+/)[0]) || ch.tagName.toLowerCase();
				// 애니메이션 — 이 요소에서 나온 도형 · 그룹에 효과를 건다 (exportPptx.ts groupSlides). 단락별 효과의 단락 번호는 다 돈 뒤에 잇는다
				gidOf.set(ch, gid);
				if (ch.hasAttribute("data-anim")) animEls.push({ el: ch, g: gid });
				// 선택 창의 숨기기 · 이름 — 이 요소에서 나온 도형 · 그룹에 단다 (exportPptx.ts groupSlides marks)
				// 2026.12.01 : id 도 적는다 — 애니메이션 트리거가 data-name 이 없는 개체를 id 로 가리킨다
				if (ch.hasAttribute("data-hide") || ch.dataset?.name || ch.id) marks.push({ g: gid, hide: ch.hasAttribute("data-hide"), name: ch.dataset?.name || "", id: ch.id || "" });
				// 도형 링크 · 동작 설정 — 그 요소에서 나온 도형마다 건다 (PowerPoint 는 그룹에 링크를 걸지 않는다)
				if (ch.hasAttribute("data-link") || ch.hasAttribute("data-link-hover")) links.push({ g: gid, click: ch.getAttribute("data-link"), hover: ch.getAttribute("data-link-hover") });
				// 대체 텍스트 — 그림은 alt, 그 밖은 aria-label. 장식용(data-deco)이면 PowerPoint 「장식용으로 표시」
				{ const a = altOf(ch); if (a || ch.hasAttribute("data-deco")) alts.push({ g: gid, alt: a || "", deco: ch.hasAttribute("data-deco") }); }
				const start = items.length;
				await one(ch, me);
				// 자동 맞춤 — 그 상자에서 나온 글에 줄인 비율 · 늘이기를 단다. zoom 아래에서 브라우저는 글자 크기 · 줄 높이를 줄이기 전 값으로 주고(kids),
				// 제 글자 크기를 줄인 상자는 줄인 값을 준다(self). PPTX 는 원래 크기 + fontScale 이라 둘 다 원래 크기로 맞추고, 줄 높이는 실제로 그린 값으로
				const fitMode = ch.getAttribute?.("data-fit"), fs = fitScale.get(ch) ?? 1, how = ch.getAttribute?.("data-deck-fit");
				if (fitMode) for (let k = start; k < items.length; k++) {
					const it = items[k];
					if (it.type !== "text" || it.fit) continue;
					it.fit = { mode: fitMode, scale: fitMode === "shrink" ? fs : 1 };
					if (fitMode !== "shrink" || fs >= 1) continue;
					if (how === "kids") { if (it.lineHeight) it.lineHeight *= fs; if (it.size0) it.size0 *= fs; }
					else for (const r of it.runs || []) if (r.size) r.size /= fs;
				}
				// 자손이 먼저 자기 번호를 달았으므로 아직 비어 있는 것이 이 요소가 낳은 도형이다
				for (let k = start; k < items.length; k++) if (!items[k].g) items[k].g = me;
			}
		};
		const one = async (ch, me, spun, flat) => {
			// 3차원 회전 (--fx-3d · 2026.12.02) — 화면의 perspective · rotateX · rotateY 를 잠시 풀고 재어, 그 요소에서 나온 도형마다 PowerPoint 3차원 회전(scene3d camera)을 단다.
			// 그림으로 굽지 않으니 PowerPoint 에서 3차원 서식으로 고칠 수 있다. PowerPoint 는 도형마다 제 가운데를 축으로 돌리므로,
			// 자식이 여럿인 상자는 화면(상자 전체가 한 판으로 돈다)과 조금 다르게 보인다
			const cam = flat ? "" : ch.style?.getPropertyValue?.("--fx-3d").trim();
			if (cam && cam in CAM) {
				const old = ch.style.transform, start = items.length;
				ch.style.transform = old.replace(CAM_RE, "").trim();
				try { await one(ch, me, spun, true); } finally { ch.style.transform = old; }
				for (let k = start; k < items.length; k++) items[k].cam ??= cam;
				return;
			}
			// 돌린 요소 (회전 손잡이 · 서식 띠가 단 rotate 하나) — 돌리기를 잠시 풀고 재어, 그 안에서 나온 도형을 가운데를 축으로 돌려 PowerPoint 회전으로 넘긴다.
			// 그림으로 굽지 않으니 PowerPoint 에서도 글 · 도형을 고칠 수 있다. 뒤집기 · 다른 변형이 섞였거나 표가 들었으면 전처럼 통째로 굽는다 (2026.11.27)
			const deg = spun ? 0 : spinOf(ch);
			if (deg) {
				const old = ch.style.transform, c0 = ch.getBoundingClientRect(), cx = c0.left + c0.width / 2 - S.left, cy = c0.top + c0.height / 2 - S.top;
				const start = items.length;
				ch.style.transform = "none";
				try { await one(ch, me, true, flat); } finally { ch.style.transform = old; }
				for (let k = start; k < items.length; k++) turnItem(items[k], cx, cy, deg);
				return;
			}
			const s = plainStyle(ch, css(ch)), r = R(ch.getBoundingClientRect()), op = opacityOf(ch);
			if (r.w < 0.5 || r.h < 0.5) return;
			// 미디어 — 파일 주소 · 설정만 넘긴다. 내보내기가 파일을 읽어 PowerPoint 미디어로 넣는다 (exportPptx.ts)
			if (ch.hasAttribute("data-media")) {
				const o = mediaOf(ch), me2 = mediaEl(ch);
				if (o && me2) items.push({ type: "media", ...r, ...o, src: me2.getAttribute("src") || "", poster: ch.getAttribute("poster") || "", dur: Number.isFinite(me2.duration) ? Math.round(me2.duration * 1000) : 0 });
				return;
			}
			// 수식 — 식 원문 · 글자 크기 · 색 · 맞춤만 넘긴다. 내보내기가 PowerPoint 수식(OMML)으로 다시 짓는다 (math.ts · exportPptx.ts putEquations)
			if (ch.hasAttribute("data-eq")) {
				const c = color(s.color);
				// 제어 문자는 뺀다 — PPTX XML 에 들어가면 PowerPoint 가 파일을 열지 못한다
				items.push({ type: "eq", ...r, src: (ch.getAttribute("data-eq") || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""), size: parseFloat(s.fontSize) || 32, color: c ? c.hex : "000000", align: s.textAlign === "center" ? "center" : s.textAlign === "right" || s.textAlign === "end" ? "right" : "left" });
				return;
			}
			// 아이콘 — 선 그림 svg 를 SVG 그림 그대로 (PowerPoint 아이콘처럼 PNG 대체 그림과 함께 svgBlip 으로 담는다 · exportPptx). 통째로 굽기(bake)는
			// svg 를 foreignObject 에 싸서 그리는데 이 svg 에서 「decode failed」로 빠졌다 (2026.12.01). currentColor 는 지금 색으로 바꿔 쓴다
			// 2026.12.02 : 4배 PNG 만 넘기던 것을 SVG 로 바꿨다 — PowerPoint 에서 색을 바꾸거나 도형으로 풀 수 없었다
			if (ch.matches?.("svg[data-icon]")) {
				if (opts.bake === false) return;
				try { const sv = iconSvgData(ch, r); items.push({ type: "image", ...r, data: sv.data, svg: true, alpha: op * sv.alpha, alt: ch.getAttribute("aria-label") || ch.getAttribute("data-icon") || "", baked: "whole", tag: "svg" }); } catch (e) { fails.push(`icon ${String(e)}`); }
				return;
			}
			// 잉크 — PowerPoint 자유형 선으로 (exportPptx.ts · ink.ts inkPoints). 그림으로 굽지 않아 PowerPoint 에서 점을 고칠 수 있다
			if (ch.hasAttribute("data-ink") && ch.tagName.toLowerCase() === "svg") {
				// 2026.12.02 : 연필은 결 필터(defs)가 앞에 있어 맨 위 path 를 찾는다. 결은 PowerPoint 선의 무늬 채우기로 나간다 (exportPptx pencilLine)
				const path = ch.querySelector(":scope > path"), vb = ch.viewBox?.baseVal, c = color(path?.getAttribute("stroke") || "");
				if (path && vb && vb.width && vb.height && c) {
					items.push({ type: "ink", ...r, d: path.getAttribute("d") || "", sx: r.w / vb.width, sy: r.h / vb.height, color: c.hex, width: parseFloat(path.getAttribute("stroke-width")) || 2, alpha: (parseFloat(path.getAttribute("stroke-opacity") ?? "1") || 1) * op, pencil: ch.getAttribute("data-ink") === "pencil" });
					return;
				}
			}
			// 차트 — 값 그대로 PowerPoint 차트로 (exportPptx.ts chartPptx). 읽을 수 없는 값이면 아래로 내려가 그림으로 굽는다
			if (ch.hasAttribute("data-chart")) {
				const spec = chartOf(ch);
				if (spec) { items.push({ type: "chart", ...r, spec, look: chartLook(ch, spec) }); return; }
			}
			// 화살표 — 끝에 촉이 달린 PowerPoint 선 하나 (촉 <i> 는 따로 넘기지 않는다)
			if (ch.hasAttribute("data-arrow")) {
				const c = color(s.color) || color(s.borderTopColor), w = parseFloat(s.borderTopWidth) || 2;
				if (c) items.push({ type: "line", x1: r.x, y1: r.y + w / 2, x2: r.x + r.w, y2: r.y + w / 2, color: c.hex, w, dash: s.borderTopStyle, arrow: ch.getAttribute("data-arrow"), heads: headsOf(ch) });
				return;
			}
			// 그림 — 서식을 PowerPoint 그림 서식으로 옮길 수 있으면 원본 그림 그대로 (PowerPoint 에서 다시 자르고 고친다)
			if (ch.tagName === "IMG") { const it = await picItem(ch, s, r, op); if (it && !cornersOf(ch, it).some((x) => x > 0.5)) { items.push(it); return; } }
			// 통째로 굽기 — 그 요소와 자식이 한 장의 그림이 된다
			if (needsDeep(ch, s)) {
				const pad = overflowOf(s), box = clipped(ch, { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 });
				if (!box) return;
				// 라이브 요소는 「live」 — 편집 가능하게 바꿀 길이 없고, PPTX 에서는 그 순간의 그림이 된다 (내보내기 안내 · inspect)
				try { items.push({ type: "image", ...box, data: await roundPng(await cook(ch, box, true), box, cornersOf(ch, box)), alt: ch.getAttribute("alt") || ch.getAttribute("title") || "", baked: ch.tagName === "IFRAME" ? "live" : "whole", tag: ch.tagName.toLowerCase() }); } catch (e) { fails.push(`${ch.tagName} ${String(e)}`); }
				return;
			}
			// 바탕 · 테두리만 굽기 — 글자 · 자식은 그 위에 그대로 편집할 수 있게 남는다
			const shallow = needsShallow(ch, s);
			if (shallow) {
				const pad = overflowOf(s), box = { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
				try { items.push({ type: "image", ...box, data: await cook(ch, box, false), baked: "background", tag: ch.tagName.toLowerCase() }); } catch (e) { fails.push(`${ch.tagName} ${String(e)}`); }
			}
			// 상자
			const fill = color(s.backgroundColor);
			const bw = parseFloat(s.borderTopWidth) || 0, bc = color(s.borderTopColor);
			const sides = ["Top", "Right", "Bottom", "Left"].map((k) => (parseFloat(s["border" + k + "Width"]) || 0) > 0 && s["border" + k + "Style"] !== "none");
			const full = sides.every(Boolean);
			// 바탕 그라데이션 · 그림 — PowerPoint 채우기로 (exportPptx putFill). 그림은 여기서 바이트를 읽어 넘긴다
			let bg = shallow ? null : bgOf(s);
			if (bg?.grad) bg = { grad: { ...bg.grad, stops: bg.grad.stops.map((x) => ({ ...x, alpha: x.alpha * op })) } };
			if (bg?.pic) { try { bg = { pic: { ...bg.pic, ...(await picFill(bg.pic.url)), alpha: op } }; } catch (e) { fails.push(`fill ${String(e)}`); bg = null; } }
			if (!shallow && (fill || bg || (full && bc && bw))) {
				let geom = isGeom(ch.getAttribute("data-shape")) ? ch.getAttribute("data-shape") : undefined;
				let radius = parseFloat(s.borderTopLeftRadius) || 0, adj = ADJ[geom] && ch.hasAttribute("data-adj") ? adjOf(ch, geom) : undefined;
				// 위 두 모서리 · 아래 두 모서리가 다르게 잘리면 PowerPoint 「둥근 위쪽 모서리」 도형(round2SameRect: 위 · 아래 반지름)
				const [tl, tr, br, bl] = !geom && !radius ? cornersOf(ch, r) : [0, 0, 0, 0];
				if (Math.max(tl, tr, br, bl) > 0.5 && tl === tr && br === bl) {
					if (tl === br) radius = tl;
					else { geom = "round2SameRect"; adj = [tl, br].map((x) => Math.round((x / Math.min(r.w, r.h)) * 100000)); }
				}
				// 모양 도형의 윤곽선도 넘긴다 — 화면이 모양을 따라 긋는다 (2026.12.02 「모양 도형의 윤곽선 · 그림자」). 사용자 지정 도형의 점은 곡선 손잡이째 (parseNodes)
				// 조절값: 바꾼 것만 (PowerPoint 도형의 avLst · exportPptx putAdj)
				items.push({ type: "box", ...r, geom, path: geom === "custom" ? parseNodes(ch.getAttribute("data-path")) : undefined, adj, bg, fill: fill ? { ...fill, alpha: fill.alpha * op } : null, line: full && bc && bw ? { ...bc, w: bw, dash: s.borderTopStyle } : null, radius, round: s.borderTopLeftRadius.includes("%") && parseFloat(s.borderTopLeftRadius) >= 50, shadow: simpleShadow(s), fx: fxItem(ch) });
			}
			// 한 변만 그은 선 (구분선 · 밑줄 강조)
			if (!shallow && !full) {
				["Top", "Right", "Bottom", "Left"].forEach((k, i) => {
					if (!sides[i]) return;
					const w = parseFloat(s["border" + k + "Width"]), c = color(s["border" + k + "Color"]);
					if (!c) return;
					const L = { Top: [r.x, r.y + w / 2, r.x + r.w, r.y + w / 2], Bottom: [r.x, r.y + r.h - w / 2, r.x + r.w, r.y + r.h - w / 2], Left: [r.x + w / 2, r.y, r.x + w / 2, r.y + r.h], Right: [r.x + r.w - w / 2, r.y, r.x + r.w - w / 2, r.y + r.h] }[k];
					items.push({ type: "line", x1: L[0], y1: L[1], x2: L[2], y2: L[3], color: c.hex, w, dash: s["border" + k + "Style"] });
				});
			}
			// 단을 나눈 글 덩이 — 문단들을 글상자 하나로 모아 PowerPoint 단(numCol)으로 (2026.12.02). 글 덩이 하나뿐이면 아래 「글자」가 한다
			if (textCols(s) && !(isTextBlock(ch) && hasInlineOnly(ch))) {
				const t = colText(ch, s, r, op);
				if (t) items.push(t);
				return;
			}
			// 표
			if (ch.tagName === "TABLE") {
				const rows = [...ch.rows].map((tr) => [...tr.cells].map((td) => {
					const cs = css(td), c = color(cs.color), b = color(cs.backgroundColor) || color(css(tr).backgroundColor);
					// 칸 글자는 안쪽 span 마다 서식이 달라 조각(run)으로 넘긴다. 문단(p · div)이 나뉘면 줄을 바꾼다
					const runs = [];
					const blocks = [...td.querySelectorAll("p, div, li")].filter((e) => !e.querySelector("p, div, li") && (e.innerText || "").trim());
					// 줄 높이 · 문단 사이를 문단마다 단다 (exportPptx paraOpts) — 없으면 PowerPoint 기본 줄 간격이 되고 사이 여백이 사라진다
					const lineRuns = (bl, before) => {
						const own = runsOf(bl), lh = parseFloat(css(bl).lineHeight) || undefined;
						own.forEach((x, i) => { if (!x.br && (i === 0 || own[i - 1].br)) x.para = { lh, before: i === 0 ? before : 0 }; });
						return own;
					};
					if (blocks.length) blocks.forEach((bl, k) => {
						if (k) runs.push({ text: "\n", br: true });
						runs.push(...lineRuns(bl, k ? Math.max(parseFloat(css(blocks[k - 1]).marginBottom) || 0, parseFloat(css(bl).marginTop) || 0) : 0));
					});
					else runs.push(...lineRuns(td, 0));
					// 세로 칸 — 줄이 바뀐 자리를 글자 위치(위쪽 좌표)로 찾는데, 세로쓰기는 글자마다 위쪽 좌표가 달라 글자마다 줄이 갈렸다 (2026.12.01 PowerPoint 에서 「80」 이 두 줄)
					if (cs.writingMode !== "horizontal-tb") for (const run of runs) run.soft = false;
					const va = { top: "top", bottom: "bottom" }[cs.verticalAlign] || "middle";
					const pa = blocks[0] ? css(blocks[0]).textAlign : cs.textAlign;
					return { runs, text: td.innerText.trim(), size: parseFloat(cs.fontSize), bold: +cs.fontWeight >= 600, color: c ? c.hex : "000000", fill: b ? b.hex : null, align: pa, valign: va, font: fontOf(cs), colspan: td.colSpan, rowspan: td.rowSpan, border: color(cs.borderBottomColor)?.hex || null, bw: parseFloat(cs.borderBottomWidth) || 0, pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat),
						// 네 변 테두리 (위 · 오른쪽 · 아래 · 왼쪽) — 표 디자인의 테두리 메뉴가 변마다 다르게 긋는다 (2026.12.01)
						bd: ["Top", "Right", "Bottom", "Left"].map((k) => { const w = parseFloat(cs["border" + k + "Width"]) || 0, st = cs["border" + k + "Style"], bc = color(cs["border" + k + "Color"]); return w > 0 && st !== "none" && st !== "hidden" && bc ? { hex: bc.hex, w, dash: st } : null; }),
						// 텍스트 방향 → PowerPoint 칸 vert (모든 텍스트 90° · 270° · 스택형)
						dir: cs.writingMode === "sideways-lr" ? "vert270" : cs.writingMode.startsWith("vertical") ? (cs.textOrientation === "sideways" ? "vert" : cs.textOrientation === "upright" ? "wordArtVert" : "eaVert") : null };
				}));
				// 열 너비는 모든 칸의 좌우 경계에서 구한다 — 첫 행에 합친 칸(colspan)이 있으면 첫 행 칸 수가 열 수보다 적어 열이 통째로 밀린다 (2026.11.18)
				const edges = [...new Set([...ch.rows].flatMap((tr) => [...tr.cells].flatMap((td) => { const b = td.getBoundingClientRect(); return [Math.round(b.left * 2) / 2, Math.round(b.right * 2) / 2]; })))].sort((x, y) => x - y)
					.filter((x, i, a) => i === 0 || x - a[i - 1] > 2);
				const colW = edges.slice(1).map((x, i) => x - edges[i]);
				const rowH = [...ch.rows].map((tr) => tr.getBoundingClientRect().height);
				items.push({ type: "table", ...r, rows, colW, rowH, shadow: simpleShadow(s) });
				return;
			}
			// 글자
			if (isTextBlock(ch) && hasInlineOnly(ch)) {
				const pl = parseFloat(s.paddingLeft) + (parseFloat(s.borderLeftWidth) || 0), pr = parseFloat(s.paddingRight) + (parseFloat(s.borderRightWidth) || 0);
				const pt = parseFloat(s.paddingTop) + (parseFloat(s.borderTopWidth) || 0), pb = parseFloat(s.paddingBottom) + (parseFloat(s.borderBottomWidth) || 0);
				const mark = [...ch.children].find(isMark), runs = runsOf(ch, !!mark);
				if (runs.length) {
					const flex = s.display.includes("flex") || s.display.includes("grid");
					// 끝 맞춤은 표기가 엔진마다 다르다 — WebView2 는 flex-end 를 flow-end 로 돌려준다. 그래서 「end 로 끝나는가」로 본다
					// (2026.11.25 : flex-end 만 보아 아래 맞춤 글이 PPTX 에서 위 맞춤으로 나갔다)
					const END = /(^|-)end$/;
					const valign = flex ? (s.alignItems === "center" ? "middle" : END.test(s.alignItems) ? "bottom" : "top") : s.verticalAlign === "middle" ? "middle" : "top";
					let align = s.textAlign;
					if (flex && (s.justifyContent === "center")) align = "center";
					if (flex && (END.test(s.justifyContent) || s.justifyContent === "right")) align = "right";
					// 줄 높이는 늘 px 로 넘긴다 — normal 을 PowerPoint 기본 줄 간격에 맡기면 글꼴마다 어긋난다
					const fb = firstBaseline(ch);
					const lhRaw = parseFloat(s.lineHeight);
					const fm = fontMetrics(fb ? fb.s : s);
					const lh = isNaN(lhRaw) ? fm.asc + fm.desc : lhRaw;
					const top = r.y + pt;
					// 글머리 문단: 글상자를 표지 자리(내어쓰기만큼 왼쪽)에서 열고, 글머리와 글 사이를 내어쓰기 너비로 둔다
					const ti = mark ? Math.min(0, parseFloat(s.textIndent) || 0) : 0;
					const bullet = mark ? { ...(/^\d+/.test(mark.getAttribute("data-bu")) ? { num: parseInt(mark.getAttribute("data-bu"), 10) } : { char: mark.getAttribute("data-bu") || "•" }), indent: -ti || mark.getBoundingClientRect().width } : undefined;
					items.push({ type: "text", x: r.x + pl + ti, y: top, w: r.w - pl - pr - ti, h: balancedH(ch, s, r.x + pl, top, r.w - pl - pr, r.h - pt - pb, lh), runs, bullet, align: align === "start" ? "left" : align === "end" ? "right" : align, valign, lineHeight: lh, baseline: fb ? fb.y - S.top - top : null, size0: fb ? fb.size : parseFloat(s.fontSize), alpha: op, tshadow: simpleTextShadow(s),
						// 텍스트 상자 여백 · 텍스트 방향 · 단 (2026.12.02) — 내보내기가 글상자를 여백만큼 넓혀 PowerPoint 안쪽 여백으로 · bodyPr vert · numCol 로
						ins: padsOf(s), vert: vertOf(s) || undefined, cols: textCols(s) || undefined });
				}
				return;
			}
			// 블록 자식과 섞인 맨 글자 — 글자 조각마다 따로
			for (const n of ch.childNodes) {
				if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
				const range = document.createRange(); range.selectNodeContents(n);
				const rr = R(range.getBoundingClientRect()), c = color(s.color);
				items.push({ type: "text", ...rr, runs: [{ text: n.nodeValue.trim(), size: parseFloat(s.fontSize), bold: +s.fontWeight >= 600, italic: s.fontStyle === "italic", color: c ? c.hex : "000000", font: fontOf(s) }], align: "left", valign: "top", vert: vertOf(s) || undefined });
			}
			await visit(ch, me);
		};
		await visit(root, []);
		const anims = animEls.map(({ el, g }) => ({
			g, attrs: Object.fromEntries(ANIM_ATTRS.map((n) => [n, el.getAttribute(n)]).filter(([, v]) => v != null)),
			// 단락 — 내보내면 저마다 글상자가 되는 덩이 자식. 단락별 효과가 있을 때만
			paras: animsOf(el).some((a) => a.by === "p") ? parasOf(el).filter((x) => x !== el).map((x) => gidOf.get(x)).filter(Boolean) : [],
		}));
		// 머리글/바닥글 칸의 자리 · 글꼴 — 내보내기가 같은 자리에 PowerPoint 필드로 쓴다 (exportPptx.ts)
		const hf = [...hfBox.children].map((el) => {
			const cs = css(el), r = R(el.getBoundingClientRect()), c = color(cs.color);
			return { kind: el.className, text: el.textContent, ...r, size: parseFloat(cs.fontSize), color: c ? c.hex : "888888", alpha: c ? c.alpha : 1, font: fontOf(cs), align: el.className === "ft" ? "center" : el.className === "sn" ? "right" : "left" };
		});
		// CSS 움직임(@keyframes · transition) — PowerPoint 로는 옮기지 못하고 멈춘 모습으로 나간다. 애니메이션 효과(data-anim)는 이 런타임이 Web Animations 로 돌려 여기 들지 않는다
		const motion = [];
		const moving = new Set();
		for (const a of document.getAnimations?.() ?? []) {
			if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) continue;
			const t = a.effect?.target;
			if (!t || !root.contains(t) || moving.has(t)) continue;
			moving.add(t);
			motion.push({ tag: t.tagName.toLowerCase(), name: a.animationName || a.transitionProperty || "", ...R(t.getBoundingClientRect()) });
		}
		return { w: S.width, h: S.height, background: bg, items, fails, groups, anims, hf, marks, links, alts, motion };
	}

	// ── CSS 움직임 ── 쪽 HTML 의 @keyframes · transition 가운데 끝이 있는 것(등장 · 한 번 돌기). 끝없이 도는 것(배경 흐름)은 건드리지 않는다.
	// 2026.12.02 : 웹 우선 덱에서 Claude 가 opacity 0 에서 시작하는 등장 움직임을 쓰자, 쪽 그림 · 썸네일 · PPTX 가 움직임 첫 순간을 떠 빈 쪽이 되었다.
	//              PowerPoint 처럼 편집 · 그림 뜨기는 끝난 모습, 슬라이드 쇼는 들어올 때 재생으로 나눈다
	const finiteMotion = () => (document.getAnimations?.() ?? []).filter((a) => (a instanceof CSSAnimation || a instanceof CSSTransition) && a.effect?.getComputedTiming().endTime !== Infinity);
	function restMotion() { for (const a of finiteMotion()) try { a.finish(); } catch {} }
	function replayMotion() { for (const a of finiteMotion()) try { a.cancel(); a.play(); } catch {} }

	// 자동 맞춤 — 처음 그릴 때 · 글꼴이 다 읽힌 뒤 (글꼴이 바뀌면 글 폭이 달라진다). 뽑기(extract)도 글꼴을 기다리므로 그보다 먼저 맞춰진다
	fitAll();
	within(document.fonts.ready, 3000).then(fitAll);
	// 다시 칠하기 필터 열둘은 늘 그려 둔다 (작다) — 붙여 넣은 그림 · Claude 가 쓴 그림에도 곧바로 입혀지고, 쪽 그림(목록 · PDF · 비교)이 곧바로 굽는다
	recolorDefs();
	// 시험 도구(tools/cdp.mjs)가 슬라이드 안에서 굽기 · 뽑기를 바로 부를 수 있게
	window.__rt = { bake, extract, styledClone };
	// 차트는 준비를 알리기 전에 그린다 — 쪽 그림(목록 · PDF · 비교)이 곧바로 굽는다. 여기서야 color() 등이 다 섰다
	drawCharts();
	// 투표 막대 자리도 — 수는 ready 를 받은 앱이 보낸다 (polls.ts)
	drawPolls();
	// 이 런타임보다 먼저 뜬 라이브 창은 인사(hello)를 놓쳤다 — 다시 묻는다
	for (const f of liveFrames()) f.contentWindow?.postMessage({ __live: 1, t: "ask" }, "*");
	// 한 번 도는 CSS 움직임(등장)은 끝난 모습으로 연다 — 편집 화면 · 쪽 목록 · 쪽 그림 · PPTX · PDF 가 그 모습을 본다. 슬라이드 쇼는 들어올 때 다시 튼다(anim enter)
	restMotion();
	post({ t: "ready", w: root.getBoundingClientRect().width, h: root.getBoundingClientRect().height });
})();
