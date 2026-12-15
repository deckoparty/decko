<div align="center">

<img src="design/icon-1024.png" width="112" alt="">

# Decko (덱코)

**AI 에이전트와 함께 만드는 발표 자료**

[내려받기](https://decko.party/) &nbsp;·&nbsp; [사용 설명서](docs/guide.md) &nbsp;·&nbsp; [업데이트 내역](CHANGELOG.md)

<br>

<img src="docs/assets/app.webp" width="100%" alt="Decko 편집 화면. 왼쪽에 슬라이드 목록과 검토 진행 띠, 가운데에 차트 슬라이드, 오른쪽에 에이전트와 나눈 대화가 있다">

</div>

<br>

## 주제에서 덱까지

주제를 적으면 에이전트가 표지부터 차트와 표까지 구성해요.

<img src="docs/assets/make.webp" width="100%" alt="처음 화면에 주제를 쓰고 시작을 누르면 에이전트가 표지부터 차트 · 표 슬라이드까지 일곱 장을 만든다">

## 짚어서 수정

펜으로 동그라미를 치고 한마디 남기면, 그 부분만 다시 그려요.

<img src="docs/assets/pin.webp" width="100%" alt="슬라이드의 나무 그림을 펜으로 동그라미 치고 의견을 적자 에이전트가 그 자리만 작은 숲 그림으로 바꾼다">

## 움직이는 슬라이드

3D 장면과 인터랙티브 차트도 슬라이드 한 장에 담겨요.

<img src="docs/assets/live.webp" width="100%" alt="회색 도시 블록 위로 나무가 하나씩 자라며 숲이 1000곳까지 늘어나는 3D 장면이 천천히 돈다">

## PowerPoint 호환

내보낸 PPTX는 글상자, 도형, 표 하나하나를 PowerPoint에서 바로 고칠 수 있어요.

<img src="docs/assets/pptx.webp" width="100%" alt="왼쪽은 Decko 에서 만든 차트 슬라이드, 오른쪽은 내보낸 PPTX 를 PowerPoint 가 그린 모습. 오른쪽의 점선 29개가 각각 따로 편집되는 글상자와 도형이다">

<img src="docs/assets/export.svg" width="100%" alt="덱 하나를 PowerPoint(.pptx), PDF(.pdf), HTML(.html) 세 형식으로 낸다">

## 함께 검토

링크 하나로 팀원을 초대하고, 슬라이드마다 검토 상태를 관리해요.

<img src="docs/assets/review.webp" width="100%" alt="슬라이드 목록 위의 검토 진행 띠에 확정 2/8, 검토 요청 2 가 보이고, 공유 창에서 초대 방식을 고른다">

## 버전 비교

지난 버전과 나란히 비교하고, 필요한 슬라이드만 되돌려요.

<img src="docs/assets/compare.webp" width="100%" alt="비교 막대를 좌우로 끌면 처음 만든 빨간 막대 차트와 지금의 초록 막대 차트가 겹쳐 보인다">

<br>

## 시작하기

1. [다운로드 페이지](https://decko.party/)에서 내려받아 설치해요. 지난 버전은 [릴리스](https://github.com/deckoparty/decko/releases)에 있어요.
2. 주제를 적거나 자료 파일을 끌어 놓아요.
3. <kbd>Ctrl</kbd>+<kbd>E</kbd>로 내보내요.

Windows 10 · 11, [Claude Code](https://claude.com/claude-code), [Git](https://git-scm.com)이 필요해요. 에이전트는 [Codex CLI](https://developers.openai.com/codex/cli)나 [Gemini CLI](https://github.com/google-gemini/gemini-cli)로 바꿀 수 있어요.

> [!NOTE]
> ClaudePPT의 새 이름이에요. 기존 덱은 제자리에 남아요. 앱 식별자가 다른 버전에서 업데이트한다면 [앱 데이터 이전](docs/reference.md#앱-데이터-이전)으로 설정과 추가 기능을 가져오세요.

### macOS 빌드 (Apple Silicon)

Apple Silicon Mac용으로 공증된 DMG는 [GitHub 릴리스](https://github.com/deckoparty/decko/releases)에서 Windows 설치 파일과 함께 받을 수 있어요. macOS 자동 업데이트는 제공하지 않아요.

직접 빌드하려면 Xcode, Node.js 24 이상, Rust가 설치된 Mac에서 `npm ci` 후 `npm run tauri build`를 실행하세요. 설치 이미지는 `src-tauri/target/release/bundle/dmg/`에 생겨요. GitHub Actions의 `macos_only` 수동 실행은 릴리스에 게시하지 않고 `Decko-macOS-arm64` 아티팩트만 만들어요.

## 더 알아보기

[Decko Party 로그인과 클라우드 동기화](docs/party-login.md) · 로컬 덱은 계정이나 구독 없이 개수 제한 없이 만들고 가져와요. 클라우드는 서버를 연결한 빌드에서 사용자가 선택한 개인 덱에만 켤 수 있어요.

[사용 설명서](docs/guide.md) · [버전과 브랜치](docs/history.md) · [PPTX 내보내기](docs/pptx.md) · [움직이는 슬라이드](docs/web.md) · [공유](docs/sharing.md) · [터미널에서 쓰기](docs/claude-code.md) · [추가 기능](docs/extensions.md)

버그와 제안은 [이슈](https://github.com/deckoparty/decko/issues)로 알려 주세요. 기여 방법은 [CONTRIBUTING.md](CONTRIBUTING.md), 보안 문제는 [SECURITY.md](SECURITY.md)에 있어요. [MIT 라이선스](LICENSE)
