# 개발

[← README](../README.md)

개발 실행 · 자동 시험 · 릴리즈와 자동 업데이트 · 코드 구조입니다. 기여 규칙은 [CONTRIBUTING.md](../CONTRIBUTING.md) 에 있습니다.

```
npm install
npm run tauri dev       # 개발 실행
npm run tauri build     # 설치 파일 (src-tauri/target/release/bundle/nsis)
npx tsc --noEmit        # 화면 타입 검사
cd src-tauri && cargo check
```

- 화면을 자동으로 시험하려면 WebView2 원격 디버깅을 켜고 띄운 뒤 `tools/cdp.mjs` 로 JS 를 돌리거나 화면을 찍는다.
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 npm run tauri dev` → `node tools/cdp.mjs eval "<js>"` · `node tools/cdp.mjs shot out.png` (`@파일` 로 스크립트 파일).
  개발 실행에서는 `window.__app` 에 상태 저장소(deck · settings) · 흐름(flows) · api 가 걸린다.
  슬라이드 iframe 에 붙으려면 `CDP_TARGET=<슬라이드 파일 이름>` 을 준다: 거기서는 `window.__rt` 에 bake · extract 가 있다.

## 릴리즈 · 자동 업데이트

- **앱 버전 번호 규칙 (2026.11.23)**: 기여 PR 은 버전 번호를 올리지 않는다. 병합한 뒤 관리자가 올린다. 수정할 때마다 패치 번호를 하나 올린다(`0.1.2` → `0.1.3`). 사용자가 「릴리즈」라고 하면 마이너 번호를 올리고 패치는 0 으로(`0.1.3` → `0.2.0`) 그 버전을 낸다.
  패치 버전은 쌓아 두기만 하고 GitHub 릴리즈로 내지 않는다: 깔린 앱이 받는 것은 릴리즈한 마이너 버전뿐이다.
- **PR 자동 병합 · 패치 릴리즈 (2026.11.27)**: PR 에서 CI(`check`)가 통과하면 `.github/workflows/automerge.yml` 이 사람 승인 없이 squash 로 넣고,
  태그 · `tauri.conf.json` 버전 중 가장 큰 것의 패치 +1 을 병합 커밋에 태그(`v<버전>`)로 달아 릴리즈를 부른다. 노트는 PR 제목 한 줄.
  릴리즈는 main ref 에서 태그 · 병합 커밋을 입력으로 받아 돈다(2026.12.02): 태그 ref 로 돌면 Rust 빌드 캐시가 그 태그에만 남아 다음 버전이 처음부터 컴파일하기 때문이다. 설치 파일 빌드는 `check` 를 기다리지 않고 함께 돈다.
  main 의 버전 번호 파일은 수정하지 않는다(로컬에서 올려 두고 아직 밀지 않은 버전과 부딪히지 않게). 빌드할 때 `.github/scripts/set-version.mjs` 가 태그 버전으로 맞춘다.
  그래서 main 의 버전 번호는 릴리즈한 버전보다 뒤처질 수 있다. 다음 버전을 올릴 때는 `gh release list` 의 최신 버전보다 크게 올린다. 서명 키 비밀이 없으면 태그만 달리고 설치 파일은 나가지 않는다.
- `package.json` · `src-tauri/Cargo.toml` · `src-tauri/tauri.conf.json` 의 버전과 `CHANGELOG.md` 구획을 함께 올리고 커밋한 뒤 `git tag v<버전> && git push origin v<버전>`.
  `.github/workflows/release.yml` 이 설치 파일 · 서명 · `latest.json` 을 GitHub 릴리즈에 올린다.
- 설치된 앱은 켤 때와 1시간마다 `releases/latest/download/latest.json` 을 보고 새 버전이면 제목 줄에 「업데이트 <번호>」 칩이 서고, 처음 찾은 버전은 업데이트 내용을 저절로 편다.
  **자동 설치**(기본 켬)면 뒤에서 내려받아 두었다가 쉬는 틈에 저절로 설치하고 다시 켠다: 앱 안 Claude · 내보내기 같은 일이 없고, 앱 밖 Claude Code 가 2분 넘게 조용하고, 창을 2분 넘게 떠나 있었거나 5분 넘게 손대지 않았을 때(슬라이드 · 입력칸에 커서가 있으면 기다린다). 다시 켜면 열어 두었던 덱을 다시 연다.
  칩의 「설치하고 다시 켜기」로 바로 받을 수도 있다. 창으로 돌아왔을 때 30분 넘게 안 봤으면 한 번 더 본다. 「설정 › 업데이트」에서 자동 확인 · 자동 설치를 끄고 켠다. 개발 실행에서는 확인하지 않는다.
- 업데이트 주소는 `tauri.conf.json` 의 `plugins.updater.endpoints` (`deckoparty/decko` 의 최신 릴리즈).
- 서명 키는 `~/.tauri/decko.key`(비밀번호 없음). 저장소 비밀 `TAURI_SIGNING_PRIVATE_KEY` 에 같은 내용을 넣는다.
- 저장소 비밀이 없으면 CI 는 빌드를 건너뛴다. 그때는 키가 있는 PC 에서 서명 키를 주고 `npm run tauri build` 를 돌린 뒤 `git push origin main && node tools/release-local.mjs`: 설치 파일 · 서명 · `latest.json` 을 `v<버전>` 릴리즈로 올린다 (2026.11.18 0.1.1 을 이 길로 냈다).
  **키를 잃으면 이미 깔린 앱은 더는 업데이트를 받지 못한다**: 공개 키가 앱 안에 박혀 있다.

## 구조

| 자리 | 하는 일 |
| - | - |
| `src-tauri/src/lib.rs` | 명령 등록 · `deck://` 프로토콜 (슬라이드에 런타임을 끼워 내준다, `<id>@<커밋>` 이면 그 변경 때의 파일) |
| `src-tauri/src/claude.rs` | claude 헤드리스 실행 · 격리 인자 · stream-json 을 사건으로 |
| `src-tauri/src/vcs.rs` | 변경(git): 남기기 · 이력 · 태그 · 복원(앞으로만) · 요청의 임시 작업 폴더와 충돌한 변경 |
| `src-tauri/src/branch.rs` | 브랜치 · 사본(clone) · 변경 그래프 |
| `src-tauri/src/watch.rs` | 덱 폴더 감시 → `deck-fs` 사건 |
| `src-tauri/src/cli.rs` · `src-tauri/src/main.rs` | CLI: 인자가 있으면 창 없이 명령으로 · 앱 없이 하는 일 · 앱 부르기(꺼져 있으면 띄운다) · `skill` 깔기 |
| `src-tauri/src/control.rs` · `src/lib/remote.ts` | 명령 받기 통로: 토큰 붙은 JSON 한 줄을 받아 화면에 「remote」 사건으로 넘기고 답을 기다린다 · 화면의 처리기 |
| `skill/SKILL.md` | 스킬 「decko」 본문 (실행 파일에 담겨 `skill` 이 깐다) |
| `src-tauri/src/imagegen.rs` | 그림 공급자 감지 · 생성 |
| `src-tauri/src/pptsnap.rs` | PowerPoint 로 원본 슬라이드 이미지 |
| `src-tauri/runtime/rt.js` | 슬라이드 안 런타임: CSS 다시 읽기 · 핀 위치 · 직접 편집 · PPTX 좌표 |
| `src/lib/markup.ts` | 의견 도구(핀 · 펜 · 화살표) · 표시 모양 · 번호 자리 · Claude 에게 보낼 좌표 설명 · 표시를 그려 넣은 슬라이드 이미지 |
| `src/components/ContextMenu.tsx` | 우클릭 메뉴 틀: 영역의 onContextMenu 가 항목을 주고, 슬라이드 창 안 우클릭은 `frames.ts` 가 iframe 에 다시 쏴 준다 |
| `src/lib/store.ts` | 열린 덱 상태 · 대화 요청 · 핀 · 변경 · 버전 · 충돌한 변경 · 브랜치 · 사본 |
| `src/lib/prompt.ts` · `mention.ts` | 앱 시스템 프롬프트 · 요청문 · `@3` · `@#12` 언급 풀이 |
| `src/lib/importPptx.ts` · `exportPptx.ts` | PPTX ↔ 웹 |
| `src/lib/versions.ts` · `src/components/VersionLens.tsx` | 변경 비교 · 슬라이드 복원 · 변경 언급 · 비교 렌즈 |
| `src/lib/check.ts` | 내보낸 PPTX 확인 (PowerPoint ↔ 웹) |
| `src/lib/templates.ts` · `importPptx.ts` 의 템플릿 뽑기 | 템플릿 파일(.deckot) 주고받기 · PPTX · POTX 마스터에서 템플릿 뽑기 |
| `src/lib/stylePresets.ts` · `stylePresets.test.ts` | 와이드 디자인 스타일: 색·글자 토큰, 한국어/영어 Markdown 가이드, 표지·본문의 편집 가능한 레이아웃. 새 덱은 틀을 `layouts/`로 복사한다. 글래스모피즘의 단색 대안은 [NN/g의 가독성·대비 원칙](https://www.nngroup.com/articles/glassmorphism/), 머터리얼의 표면 층은 [Material의 elevation](https://m3.material.io/styles/elevation/overview)을 참고했다. |
| `src/lib/audit.ts` · `checkView.ts` · `src/components/CheckMarks.tsx` | 점검: 서식 · 배치 · 표현 규칙에 걸린 곳 찾기 (런타임 `audit` 이 잰 서식으로) · 무대 위 표시 · 여백 안내선 |
| `src-tauri/src/fonts.rs` · `src/lib/fonts.ts` | 글꼴 맞추기: 깔린 글꼴 이름 표 읽기 · 원본 이름 별칭(`theme.css` 의 앱 구획) · 없는 글꼴 받아 깔기 |
| `src-tauri/src/extension.rs` · `src/lib/extensions.ts` · `extHost.ts` · `src/components/Extensions.tsx` | 추가 기능: `.deckox` 받기 · 검사 · 깔기 / manifest 검사 · 권한 · Claude 로 만들기 / 격리 실행과 `decko` API / 리본 탭 · 설정 · 승인 창 |
| `src/components/` | 제목 줄 · 홈 화면 · 작업 화면(슬라이드 목록 · 무대 · 리본 · 도구 모음) · 변경 기록 그래프(`History.tsx`) · 대화 · 설정 |
