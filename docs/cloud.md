# 클라우드 동기화

[← README](../README.md)

**로컬 저장과 모든 기본 기능은 평생 무료 · 무제한입니다.** 로그인도 결제도 없이 덱을 만들고 고치고 내보냅니다.
유료인 것은 **여러 기기에서 덱을 맞춰 주는 클라우드 동기화** 하나뿐이고, 요금제 사이의 차이는 클라우드 저장 용량뿐입니다.

| 요금제 | 월 가격 | 로컬 저장 | 클라우드 용량 |
| - | -: | - | -: |
| 무료 | 0원 | 무제한 | 없음 |
| Basic | 2,900원 | 무제한 | 10GB |
| Plus | 5,900원 | 무제한 | 50GB |
| Pro | 9,900원 | 무제한 | 100GB |

## 쓰는 사람에게

「설정 › 클라우드」에서 합니다. 동기화를 켜기 전에는 아무것도 묻지 않습니다.

1. **Google 계정 연결** — 브라우저에서 계정을 고르면 끝입니다. 회원가입 · 비밀번호는 없고, 계정은 「내 클라우드 데이터와 구독」을 알아보는 데만 씁니다. 다른 PC 에서 같은 계정을 연결하면 같은 구독 · 같은 클라우드를 씁니다.
2. **요금제 구독** — 결제 페이지(Paddle)가 브라우저로 열리고, 결제를 마치면 앱이 저절로 이어집니다.
3. **동기화 켜기** — 전체 또는 고른 덱만. 바뀐 파일만 올리고 받습니다. 두 기기에서 같은 파일을 고쳤다면 이 PC 의 사본을 「충돌」 이름으로 남기고 클라우드 것을 받습니다(어느 쪽도 지우지 않습니다).

| 하고 싶은 일 | 어떻게 되나 |
| - | - |
| 요금제 올리기 | 차액만 바로 결제하고 곧바로 새 용량 |
| 요금제 내리기 | 다음 결제일부터. 그때까지는 지금 용량 |
| 구독 해지 | 다음 자동 결제만 취소. 이미 결제한 기간(다음 결제일 전날까지)은 요금제 · 용량 그대로. 끝나기 전에 「해지 철회」 가능 |
| 구독 만료 | 클라우드 동기화만 멈춥니다. 클라우드 데이터는 **30일** 보관 — 그동안 내려받거나 다시 구독하면 그대로 이어집니다. 이 PC 의 덱과 모든 기본 기능은 그대로 |
| 용량 초과 | 새로 올리는 것만 멈춥니다. 내려받기 · 지우기 · 로컬 저장은 그대로 |
| 서버가 멈춤 | 로컬 기능에는 영향이 없습니다. 동기화만 다음 번에 다시 시도합니다 |

**동기화하지 않는 것**: 판 이력(`.git`), `.decko/` 의 임시 · 캐시 · 설정, 그리고 API 키 · 토큰 · 비밀번호가 든 파일(이름이 `.env` · `*.pem` · `*secret*` · `*credential*` 같거나, 내용에 `sk-ant-` · 개인 키 · AWS · Google 키가 보이는 작은 글 파일). 대화 기록 · 세션 · 첨부 · 핀 · 점검 기록(`.decko/talk` · `sessions` · `attach` …)과 덱 파일은 올라갑니다.

## 구조

```
앱(Tauri)  ──cloud.rs──▶  Cloudflare Worker (cloud/)  ──▶  D1  (사용자 · 기기 · 구독 · 결제 · 파일 목록 · 용량)
   │  토큰은 Rust 가 쥠                │                  └▶  R2  (파일 내용 · u/<사용자>/ 아래만)
   │  화면(웹뷰)은 토큰을 못 봄         └──▶ Google OAuth · Paddle
```

- 상시 서버가 없습니다. Worker 하나, D1 하나, R2 버킷 하나이고 **사용자마다 DB · 버킷을 만들지 않습니다.** 사용자별 분리는 R2 경로(`u/<user_id>/…`)와 모든 요청의 사용자 확인으로 합니다. 사용자 id 는 세션 토큰에서만 나오고 클라이언트가 정할 수 없습니다.
- **권한 · 용량은 서버만 정합니다.** 구독 상태는 Paddle 알림(서명 확인)으로 받고, 올리기 · 내려받기마다 서버가 구독과 남은 용량을 다시 계산합니다.
- **비밀은 서버에만** 있습니다(Google 클라이언트 비밀, Paddle API 키 · 알림 비밀). 앱에는 없고, 저장소에도 두지 않습니다.
- 로그인은 데스크톱 앱용 표준 방식(RFC 8252 루프백 + PKCE)입니다. 앱이 127.0.0.1 임시 포트를 열고 브라우저로 Google 로그인을 하면, 서버가 한 번짜리 코드를 그 포트로 돌려주고, 앱이 코드 + verifier 로 세션 토큰을 받습니다. 가로챈 코드만으로는 쓸 수 없습니다. 토큰은 서버에는 해시로만 두고, 앱은 Windows 보호 저장(DPAPI)으로 봉해 둡니다.
- 큰 파일은 8MiB 조각으로 올려 끊겨도 받은 조각부터 이어 올리고, 내려받기는 Range 로 이어 받습니다. 파일은 판(rev)마다 다른 R2 이름에 두고 DB 에서 확정한 뒤 옛 판을 지워서, 두 기기가 겹쳐 올려도 서버 파일이 깨지지 않습니다.

서버 코드는 `cloud/`, 앱 쪽은 `src-tauri/src/cloud.rs`(로그인 · 서버 부르기 · 동기화 엔진)와 `src/lib/cloud.ts` · `src/components/CloudSettings.tsx` 입니다.

## 서버를 세우는 순서 (아직 하지 않았습니다)

> **지금 저장소의 서버는 배포되지 않았습니다.** 자원을 만들면 비용이 생길 수 있어, 아래는 사람이 승인하고 직접 하는 순서입니다. 서버가 없어도 앱의 로컬 기능은 모두 정상입니다(「설정 › 클라우드」는 연결 실패 안내만 보입니다).

비용 감각(Cloudflare 공식 문서 기준, 2026-12-15 확인): Workers 는 무료 요금제로 시작할 수 있고, D1 · R2 에도 무료 구간이 있습니다. R2 는 **내려받기(송신) 요금이 없고** 저장량과 요청 수에만 과금되며 10GB 까지는 무료입니다. 사용자가 늘면 Workers Paid(월 $5)가 필요해지고(요청 수 · cron), R2 저장은 사용자가 쓴 만큼 늡니다. R2 Standard 저장은 GB 당 월 $0.015(2027-01-01 이후 새로 가입하는 종량제 계정은 $0.0185, 기존 계정은 2027-03-15부터)이고, 무료 구간은 저장 10GB · 쓰기 100만 · 읽기 1,000만 요청입니다. 요금제 가격(2,900 · 5,900 · 9,900원)은 저장 원가와 Paddle 수수료(5% + 50센트)를 덮도록 잡은 값입니다 — 100GB 를 꽉 채워도 저장 원가는 월 $1.5~1.9(2천~2.6천 원) 정도라, Pro 는 수수료까지 빼면 남지만 얇고 Basic 은 용량을 다 쓰는 사용자가 많으면 적자일 수 있습니다. 실제 사용량을 보며 가격 · 용량을 다시 보세요.

### 1. Cloudflare

```
cd cloud
npm ci
npx wrangler login
npx wrangler d1 create decko-cloud           # 출력된 database_id 를 wrangler.toml 에 적는다
npx wrangler r2 bucket create decko-cloud-files
npx wrangler d1 migrations apply decko-cloud --remote
```

`wrangler.toml` 의 `database_id` · `GOOGLE_CLIENT_ID` · `PUBLIC_URL` 을 채웁니다. `PUBLIC_URL` 은 Worker 의 공개 주소입니다(예: `https://cloud.decko.party` — Cloudflare 대시보드에서 Worker 에 사용자 지정 도메인을 붙입니다. 앱의 기본 주소도 이 값입니다. 다르게 쓰려면 `src-tauri/src/cloud.rs` 의 `DEFAULT_SERVER` 를 바꿉니다. 개발 중에는 환경 변수 `DECKO_CLOUD_URL` 로 바꿀 수 있습니다).

### 2. Google 로그인 (OAuth)

1. [Google Cloud Console](https://console.cloud.google.com/) → 프로젝트 만들기 → **API 및 서비스 › OAuth 동의 화면**: 사용자 유형 「외부」, 앱 이름 Decko, 범위 `openid` · `email` · `profile`(민감하지 않은 범위라 검수가 필요 없습니다). 게시 상태를 「프로덕션」으로 둡니다.
2. **사용자 인증 정보 › OAuth 클라이언트 ID 만들기**: 유형 **웹 애플리케이션**(서버가 코드를 바꾸므로 데스크톱 유형이 아닙니다).
   **승인된 리디렉션 URI**: `<PUBLIC_URL>/auth/google/callback`
3. 클라이언트 ID 는 `wrangler.toml` 의 `GOOGLE_CLIENT_ID`, 클라이언트 보안 비밀은 `npx wrangler secret put GOOGLE_CLIENT_SECRET`.

### 3. 결제 (Paddle Billing)

Paddle 은 결제 · 세금 · 영수증을 대신 처리하는 판매 대행사(MoR)입니다. 구독 만들기 · 차액 정산 · 해지 예약은 Paddle 이 하고, 서버는 알림으로 상태만 받습니다.

1. [Paddle](https://www.paddle.com/) 계정을 만들고(먼저 **Sandbox** 에서 시험: `PADDLE_ENV = "sandbox"`), 판매자 인증(상품 · 사업 정보)을 마칩니다.
2. **Catalog › Products**: 상품 「Decko Cloud」를 만들고 가격 3개를 **월간 반복 · KRW** 로 만듭니다: Basic 2,900원 · Plus 5,900원 · Pro 9,900원. 각 가격 id(`pri_…`)를 비밀로 넣습니다:
   `npx wrangler secret put PADDLE_PRICE_BASIC` · `PADDLE_PRICE_PLUS` · `PADDLE_PRICE_PRO`
3. **Developer Tools › Authentication**: API 키를 만들어 `npx wrangler secret put PADDLE_API_KEY`. 권한은 transactions · subscriptions · customers · customer portal sessions 쓰기와 읽기면 충분합니다.
4. **Checkout › Checkout configuration**: 기본 결제 링크(Default payment link)를 정합니다. 이것이 없으면 거래를 만들 수 없습니다(Sandbox 와 운영을 따로 정합니다). 결제 페이지에 Paddle.js 를 붙인 간단한 페이지가 필요하며, 거래 주소의 `?_ptxn=…` 를 읽어 결제창을 엽니다([문서](https://developer.paddle.com/build/transactions/default-payment-link)).
5. **Developer Tools › Notifications**: 알림 대상(destination) 주소 `<PUBLIC_URL>/webhooks/paddle`, 이벤트 `subscription.created` · `subscription.updated` · `subscription.canceled` · `subscription.past_due` · `subscription.resumed` · `subscription.activated` · `transaction.completed`. 만들면 나오는 비밀 키를 `npx wrangler secret put PADDLE_WEBHOOK_SECRET`.
6. 운영으로 옮길 때는 Sandbox 와 같은 일을 Production 에서 다시 하고 `PADDLE_ENV = "production"`, 비밀 값을 운영 것으로 바꿉니다.

### 4. 배포와 확인

```
npx wrangler secret put GOOGLE_CLIENT_SECRET   # 위 비밀 5개 + 가격 3개를 모두 넣은 뒤
npx wrangler deploy
curl https://<PUBLIC_URL>/health               # {"ok":true}
```

배포 뒤 시험 순서: Sandbox 로 앱에서 Google 연결 → Basic 구독(Paddle 시험 카드 `4242 4242 4242 4242`) → 동기화 켜기 → 두 번째 PC 에서 같은 계정 연결 → 업그레이드(차액 결제) · 다운그레이드(다음 결제일) · 해지 · 철회를 차례로 확인합니다.

## 개발

```
cd cloud
npm test            # 서버 시험 : 인증 · 구독 · 용량 · 동기화 · 충돌 · 만료 (D1 · R2 · Google · Paddle 은 가짜로 갈아 끼운다)
npm run typecheck
npx wrangler dev    # 로컬 서버 (D1 · R2 는 로컬 시뮬레이션) — 앱은 DECKO_CLOUD_URL=http://127.0.0.1:8787 로 띄운다
```

앱 쪽 시험: `npm test`(화면 · 설정 갈래) · `cd src-tauri && cargo test --lib cloud`(동기화 판단 · 거르기 · 충돌 이름).
