# 덱코 PPT 클라우드 구독

이 Worker는 덱코 PPT 주문과 결제사가 확인한 유료 기간을 연결한다. 데스크톱의 요금제 설정, 결제창 성공 이벤트, 덱코랜드 이용권으로는 저장 용량이 생기지 않는다. 연간 17,500원 상품은 신규 판매하지 않는다.

| 키 | 월 결제액(세금 포함) | 클라우드 용량 |
| --- | ---: | ---: |
| `10gb` | 2,900원 | 10,000,000,000 B |
| `50gb` | 5,900원 | 50,000,000,000 B |
| `100gb` | 9,900원 | 100,000,000,000 B |

## 배포 경계

기본 진입점은 항상 404다. 라우트, workers.dev, 미리보기는 끈다. 아래 URL은 공용 호스트가 아니라 [Cloudflare 서비스 바인딩](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/)을 위한 주소다. 저장소나 다른 앱에 계정·결제 권한을 공유하지 않는다.

| 호출자 | `decko-ppt-entitlements`의 진입점 | 경로 |
| --- | --- | --- |
| 동기화 서버 `ENTITLEMENTS` | `EntitlementReader` | `GET https://entitlements.internal/v1/decko_ppt/{accountId}` |
| 동기화 서버 `BILLING` | `PptBilling` | `POST https://billing.internal/v1/{checkout,discard-draft,manage,webhook,can-erase,erase}` |
| 검증된 결제 게이트웨이 | `BillingGateway` | `POST https://billing.internal/v1/verify` |

- **조회:** `accountId`는 PPT 인증 서버에서 유도한 64자리 소문자 16진수다. 응답은 `{accountId,product:"decko_ppt",status,tier,quotaBytes,expiresAt,checkoutEnabled,availableTiers,manageEnabled}`이다. 매 조회 시 서버 시각으로 만료를 검사한다. 활성 상태만 `active`와 밀리초 포함 UTC 만료 시각을 반환한다. 비활성은 `inactive`, `tier:null`, 용량 0, 만료 시각 null이다. 다른 주체·상품·요금제·용량, 잘못된 만료, 오류는 쓰기 근거가 아니다.
- **구매:** 동기화 서버가 인증 결과로 `accountId`를 고정해 `{accountId,tier}`를 보낸다. 결제사 가격을 조회해 단일 월간 상품·수량 1·원화·세금 포함·체험 없음·국가별 예외 없음을 확인한다. 서버가 [거래를 생성](https://developer.paddle.com/api-reference/transactions/create-transaction/)하고, 무작위 주문 ID와 원장에 연결한 거래만 `{url:"https://decko.party/checkout/?_ptxn=txn_…"}`로 반환한다. 공용 기본 결제 링크를 변경하지 않는다. 기존 초안은 재사용하고 상충하는 구매는 409로 막는다. 결제되지 않은 자체 초안은 1시간 경과 후 판매 기능이 켜진 동안에만 대조해 만료 처리한다. 구독을 임의로 취소하지 않는다.
- **게이트웨이:** 게이트웨이가 Paddle에서 직접 확인한 `{transactionId,priceId,subscriptionId:null,orderId}`를 제출한다. 주문 ID는 결제사 `custom_data`의 `{product:"decko_ppt",orderId:"…"}`에서 읽는다. 유지 거래는 `subscriptionId` 필수, `orderId` 생략 가능하다. 이 경우 별도 원본 조회로 고객과 이미 발급된 구독, 가격, 거래 유형도 확인한다. 성공은 200 `{verified:true}`, 불일치 403, 장애 503이다. 게이트웨이가 가격과 수량, 결제 대상 거래 상태도 확인하고 임의 거래를 열지 않아야 한다.
- **관리:** `{accountId}`를 받아 연결된 구독에 대해 [Paddle 고객 포털](https://developer.paddle.com/concepts/sell/customer-portal/)의 이메일 인증 주소만 반환한다. 여러 제품을 취급하는 판매자 계정이므로 다른 결제 정보까지 열 수 있는 자동 로그인 토큰은 발급하지 않는다.
- **계정 삭제:** 인증 서버가 세션 해제 전에 `SyncErasure.canEraseAccount`로 사전 조회한다. 동기화 서버는 `can-erase`와 최종 `erase`에 각각 `{accountId}`를 보낸다. 미결제 초안, 처리 중인 주문, 지급 정지, 미납, 갱신 중 구독, 해지 예약은 409다. 결제사가 취소를 확정해야 200이다. 실제 삭제 시 조건을 다시 검사해 원장 연결을 제거하고 영구 재등록 차단값을 남긴다. 자동 해지·환불은 하지 않는다.

## 데스크톱 결제창 닫기

- 네이티브 창은 `{accountId,tier,closeOnExit:true}`로 열고 원본 주문에 묶인 `closeToken`을 X에서만 사용한다. 같은 주문을 앱에서 다시 열면 최신 토큰만 남고, 브라우저/구버전에서 false 또는 생략으로 열면 폐기한다. 토큰을 URL·세션 응답·로그에 넣지 않는다. 결제창 내부의 Paddle 닫기, 로그아웃, 브라우저 전환, 결제 완료 후 돌아오기는 취소가 아니다.
- `discard-draft`는 `{accountId,closeToken}` 또는 수동 복구용 `{accountId,tier,pendingUntil}`만 받는다. 네이티브 토큰 발급 후 10분 동안 수동 복구 버전을 숨긴다. 이후 원래 `pendingUntil`을 제공하지만 최신 토큰도 원본 초안이 만료되기 전에는 유효하다. 다른 계정·이전 창·새 주문에 재사용할 수 없다.
- [Paddle 원거래](https://developer.paddle.com/api-reference/transactions/get-transaction/)가 미청구·미구독 `draft`/`ready`이고, 원장에 연결된 상품·요금제·수량·자동결제가 일치하며, 결제 시도가 없거나 모두 취소·실패 및 `captured_at:null`일 때만 [거래 취소](https://developer.paddle.com/api-reference/transactions/update-transaction/)를 보낸다. 승인·인증·수납 중이나 확인되지 않는 결제에는 보내지 않는다. 결제사 원본 GET이 취소와 무결제를 확인하면 200 `{discarded:true}`, 대조 중에는 202 `{pending:true}`, 만료·교체 등은 409다.
- PATCH 전 읽기 실패에는 같은 주문의 의도를 보존하고 다시 읽는다. PATCH 전송 여부가 기록된 뒤에는 **GET만** 가능하다. 확인 중 `checkoutChecking:true`로 주문·예약을 잠근다. 원거래의 서명된 결제 신호가 GET보다 먼저 도착하면 취소를 막지만, 실제 권한은 결제 원본 검증 후에만 부여한다. 기존 1시간 초안 만료도 같은 확인 규칙을 쓴다. 이 동작은 구독 취소·환불이 아니다. 이 문서의 로컬 검증에는 실제 결제·운영 호출이 없다.

## 약속한 저장 용량 한도

- `PPT_ADMISSION_MODE` 기본값은 `capped`이며 아래 총 약속량을 적용한다. 검토한 환경에서 명시적으로 `metered`이면 개인별 요금제 용량을 유지하되 전체 신규 판매 약속량을 제한하지 않는다. 다른 값은 신규 판매를 닫는다. 사용량 모드는 실제 R2/D1 저장소·요청 과금을 바꾸거나 미결제 주문의 중복 방지를 해제하지 않는다.
- 제한 모드의 `PPT_PROMISED_BYTES_LIMIT`은 이 원장에서 **총 판매 가능한 약속량**을 제한하는 정수 바이트 문자열이다. 새 결제를 열기 전 운영자가 별도로 정한다. 비어 있거나 0, 형식 오류, 안전 정수 범위 초과, 기존 주문의 미확인 가격이면 신규 결제를 거절한다. 기존 유료 기간이나 갱신·관리·본인 자료 내보내기를 막지 않는다.
- 실제 데이터 사용량을 세는 동기화 서버의 D1/R2 한도와 다르다. 같은 환경에서 **하나의 원장**만 모든 구매를 처리해야 한다. 환불·해지 후 남긴 자료, 백업, 기타 점유분과 운영 여유분은 판매 가능한 약속량을 정할 때 별도로 고려한다. 이 설정 자체는 저장소를 만들거나 비용 한도를 보장하지 않는다.
- `availableTiers`는 지금 선택 가능한 상품만 보여 주는 힌트다. 구매 직전 한 SQLite 트랜잭션에서 모든 미취소 주문의 마지막 확정 요금제를 합산하고 주문 행을 추가한 뒤 결제사에 요청한다. 초안 재접속은 기존 예약을 재사용한다. 경쟁으로 부족하면 409, 이미 발급된 결제창도 한도 초과 시 검증을 거부한다. 다른 고객의 이용량·가입 수는 반환하지 않는다.
- 가격 검증에 실패해 거래 생성 **전**인 주문만 즉시 제거한다. 생성 요청을 전송한 `issuing` 상태가 통신 장애로 남으면 자동 재발급·해제하지 않는다. 운영자가 주문 식별자로 Paddle 기록과 대조하여 실제 미생성 또는 미결제 취소를 확인하기 전까지 보류한다. 연결된 초안은 취소 알림이나 로컬 타이머만으로 해제하지 않는다. 원본 조회가 취소·미결제를 모두 확인해야 한다.
- 연체·일시 정지·분쟁·예약 변경은 약속량을 줄이지 않는다. 확정된 갱신의 하향 변경 또는 실제 구독 취소만 반영한다. 앱·게이트웨이에는 직접 상향 구매 경로가 없다. **외부 포털과 운영자 도구에서도 사전 용량 예약 없이 상향 변경을 제공하지 않는다.** 이미 외부에서 결제까지 끝난 상향 갱신은 고객의 확정 권리를 보전하되 새 약속량 전체를 집계한다. 한도가 넘어가면 신규 판매를 닫고 운영자가 용량을 확보한다.

## Paddle 이벤트와 대조

1. 전용 수신 대상은 **동기화 서버**의 `POST /v1/billing/webhook`이다. `transaction.completed`, `transaction.canceled`, `transaction.payment_failed`, `transaction.past_due`, 구독 생성·활성화·갱신·변경·일시정지·재개·취소·미납, `adjustment.created`, `adjustment.updated`를 구독한다. 수신 대상은 신규 구매나 동기화 기능을 끄더라도 계속 유지한다.
2. `Paddle-Signature`와 최대 256 KiB의 원본 바이트만 전달한다. [Paddle 서명 규칙](https://developer.paddle.com/webhooks/about/signature-verification/)에 따라 수신 키 원문으로 `ts:rawBody`의 HMAC-SHA256을 검증하고 5초를 초과한 요청을 거부한다. 서명 실패 401, 잘못된 본문 400, 초과 413, 저장 실패 503이다. 200은 중복·타 상품 무시 또는 **신호 저장**이지 권한 발급이 아니다.
3. 원장의 실제 거래·구독 ID를 찾은 경우에만 대조를 예약한다. 서명된 알림 본문만으로는 부여하지 않는다. 주문 원문, [구독과 현재 청구 기간](https://developer.paddle.com/api-reference/subscriptions/get-subscription/), [실제 결제 내역](https://developer.paddle.com/api-reference/transactions/list-transactions/), [해당 기간의 조정](https://developer.paddle.com/api-reference/adjustments/list-adjustments/)을 재조회한다. 취소·환불 등 불리한 신호는 먼저 쓰기를 닫는다. 공급자 장애에는 기간을 늘리지 않는다.
4. 조건을 충족한 단일 결제만 반영한다. 예약 변경은 선반영하지 않으며, 다음 기간에는 정확히 일치하는 갱신 거래가 있어야 한다. 해지·정지 효력일은 만료 상한이다. 부분 환불·분쟁·불분명한 일할 계산·중복 거래는 보수적으로 중단하므로 운영자가 확인한다. 하향 변경 후 초과 자료는 동기화 서버에서 지우지 않고 조회·내보내기를 허용한다.
5. SQLite에 처리 ID와 대기 작업을 보관하고 세대 번호로 뒤늦은 조회의 덮어쓰기를 막는다. 접수 후 즉시 대조하며 5분 간격 예약 실행이 실패·누락을 보완한다. 한 번에 최대 6건이다. 운영자는 실패 잔량과 처리량을 확인하고, 규모 확대 전 한도를 조정한다.

## 설정과 검증

- 격리한 환경별로 서비스와 SQLite 바인딩 `PPT_SUBSCRIPTIONS`를 분리한다. `wrangler.jsonc`의 v1은 `PptSubscriptions` 클래스를 만든다. 기존 테이블은 그대로 두고 네이티브 표시 토큰용 `checkout_presenters_v1`과 이전 주문 조회 인덱스를 추가한다. 테스트는 별도 임시 저장소다.
- 환경 변수: `PPT_BILLING_ENV` (`sandbox` 또는 `live`), `PPT_PRODUCT_ID`, `PPT_PRICE_10GB`, `PPT_PRICE_50GB`, `PPT_PRICE_100GB`, `PPT_PORTAL_ID` (cpl_…).
- 비밀 저장소: `PPT_SUBJECT_PEPPER` (환경별 무작위 32바이트를 소문자 16진수로 표기), `PPT_PADDLE_API_KEY` (해당 환경의 새 형식 키, 가격 조회·거래 조회 및 쓰기·구독 조회·조정 조회), `PPT_PADDLE_WEBHOOK_SECRET` (전용 수신 대상의 서명 키). 페퍼 변경은 기존 계정·고객 연결과 삭제 차단값을 잃게 하므로 이관 없이 회전하지 않는다. 원장에는 가명 계정·고객, 주문·거래·구독·이벤트 식별자가 남는다. 보존·복구 정책을 별도로 설정한다. URL, 표시 토큰, 서명, 수신 본문, 공급자 응답을 기록하지 않는다.
- 기본은 신규 구매 차단이다. 실제 승인 도메인, 결제 화면, 원화 가격, 이메일 관리 포털, 샌드박스 결제·환불, 알림 및 계정 복구를 확인한 뒤에만 `PPT_CHECKOUT_ENABLED=true`와 동기화 서버의 `BILLING_ENABLED=true`를 설정한다. 공유 기본 링크와 다른 앱의 카탈로그를 건드리지 않는다.
- `BillingReceipts`와 `PPT_RECEIPT_SECRET`은 Paddle 키가 없는 별도 모의 샌드박스에서만 동작한다. 운영이나 결제 게이트웨이에 바인딩하지 않는다. 테스트 본문은 실제 카드·고객 데이터가 아니다.

```sh
# Node 24 이상
npm ci --ignore-scripts
npm run typecheck
npm test
npm run test:sync   # 기본 ../cloud-sync, 다른 위치라면 SYNC_PATH로 지정
```

마지막 검증은 데스크톱이 호출하는 API부터 동기화·구독 Worker, D1·R2·SQLite까지 로컬에서 실행한다.
로그인 및 결제사 응답은 모의 데이터다. 이 테스트는 Paddle의 실제 샌드박스 판매나 운영 배포를 의미하지 않는다.


### 기존 구독의 다음 갱신부터 상향

- 기본은 꺼짐. 권한 원장에 `PPT_UPGRADES_ENABLED=renewal`을 설정해야 새 견적·확정을 받는다. 기존 신규 결제, X 미결제 취소, 포털과 동기화 설정은 별도다. 롤백 시 이 변수만 끄면 새 요청은 정지하고 이미 확정한 예약·영수증은 계속 대조한다. 예약 이력이 생긴 뒤에는 이 코드를 모르는 이전 Worker로 롤백하지 않는다.
- 기존 활성 Decko PPT 구독에서 10→50/100 GB 또는 50→100 GB만 허용한다. Paddle의 [비용 없는 상품 항목 변경](https://developer.paddle.com/api-reference/subscriptions/update-subscription/)을 사용한다. `do_not_bill`은 항목을 변경하되 지금도 다음 회차에도 별도 변경 수수료나 일할 차액을 추가하지 않는다. 다음 회차의 정상 월 구독료만 명시해 동의를 받는다. 결제일, 청구 통화, 상품, 단가, 고객, 결제 수단과 구독 ID를 새로 설정하지 않는다.
- [Paddle 견적](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/)에서 즉시 거래가 없고, 세금 포함 원화 정가·반복 청구·갱신 회차가 일치하는지 검증한다. 만료, 계정 변경, 대기 중 변경, 결제 기한 30분 미만, 판매 중단, 할인/체험/복합 상품 또는 미납이면 새로운 변경을 적용하지 않는다. 확정할 때에도 같은 견적을 다시 검증한다.
- 수락은 기존 주문에 다음 회차 변경을 먼저 저장하고 동일 구독에 PATCH 한 번만 보낸다. 오류·불명 응답에서 새 요청은 하지 않고 `pending`을 표시한다. Paddle의 실제 항목이 확인되면 `upgradeScheduled`에 적용일을 표시한다.
- 현재 구독료에 대응하는 기존 저장 용량은 남은 기간 유지한다. 검증된 **같은 구독과 고객, 정확한 다음 청구 기간과 새 상품, 통화·정가와 실제 완납, 환불/분쟁 없음**을 확인한 정상 `subscription_recurring` 영수증만 용량을 늘린다. 단순 구독 갱신 알림, PATCH 응답이나 결제 수단만 바꾼 거래로는 용량을 늘리지 않는다.
- DO의 신규 테이블은 별도 `renewal_quotes_v1`, `renewal_changes_v1`이다. 기존 매출 원장은 수정하지 않는다. 격리 검증 `npm run typecheck && npm test && npm run test:sync`는 실제 고객·판매·외부 결제를 사용하지 않는다.

### 격리 이용권 운영 바인딩

운영 연결이 없는 `sandbox + PPT_SUBSCRIPTION_OFFICE=staged-v1`에만 개별 바인딩으로 노출한다. 별도 커서 키(기존 서명·계정 키와 분리)가 필요하다. 외부 요청·일반 앱 바인딩·운영 결제 모드에서는 접근할 수 없다.

- `PptSubscriptionReader`: `POST https://ppt-subscriptions.internal/v1/read`. 유료 권한 원장만 앱 참조 코드/10·50·100GB/유효기간/상태로 축약한다. 미결제 주문·공유 코드 권리는 결제 내역이 아니다. 발급 코드 목록/커서와 잔존 권리는 읽기만 허용한다.
- `PptSubscriptionIssuer`: 같은 비공개 출처의 `/v1/write`. 콘솔이 권한을 확인한 주체로부터 명시적 발급·회수를 받으며 결제 권한이나 Paddle API 쓰기를 갖지 않는다. 7일 이내에 첫 로그인 계정이 등록하는 1회용 코드이며 30일/90일 동안 지정 용량을 제공하는 고정 기간의 별도 권리다. 원문과 계정 식별자는 목록에 없고 요청을 재시도해도 두 번째 코드가 생성되지 않는다.
- `PptVoucherRedeemer`: `POST /v1/redeem`. 인증·계정 범위를 확정한 동기화 Worker만 연결할 수 있다. 이미 보유한 유료 권리는 회수/만료되어도 유지한다. 동기화 서비스는 서명된 결제 용량과 별도 코드의 용량 중 큰 쪽을 기간 동안 적용한다. 이미 큰 유료 권리가 있거나 구매·변경이 처리 중이면 새 코드를 소모하지 않는다. 청구·갱신·업그레이드 예약을 만들거나 바꾸지 않는다.

실제 운영 브리지, 공개 코드 입력 화면, 새 과금 또는 지원 기간은 이 격리 검증과 별개다. `node --test test/subscription-office.test.mjs`가 별도 Miniflare Worker/SQLite 바인딩에서 결제 서명, 계정별 코드 등록, 공개 경로 차단과 회수를 확인한다.
