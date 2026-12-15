-- Decko 클라우드 : 공용 D1 하나. 사용자 · 기기 · 구독 · 결제 · 동기화 목록 · 올리는 중인 파일.
-- 파일 내용은 R2 공용 버킷 하나에 u/<user_id>/ 밑으로만 둔다(자원을 사용자마다 만들지 않는다).

CREATE TABLE users (
	id TEXT PRIMARY KEY,
	google_sub TEXT NOT NULL UNIQUE,
	email TEXT NOT NULL,
	name TEXT NOT NULL DEFAULT '',
	created_at INTEGER NOT NULL,
	used_bytes INTEGER NOT NULL DEFAULT 0,     -- 지워지지 않은 파일 크기 합 (할당량 비교 기준)
	seq INTEGER NOT NULL DEFAULT 0              -- 변경 번호 : 파일이 바뀔 때마다 하나씩 올라간다
);

CREATE TABLE devices (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id),
	name TEXT NOT NULL,
	platform TEXT NOT NULL DEFAULT '',
	created_at INTEGER NOT NULL,
	last_seen INTEGER NOT NULL,
	revoked_at INTEGER
);
CREATE INDEX devices_user ON devices(user_id);

-- 세션 토큰은 해시만 둔다
CREATE TABLE sessions (
	token_hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id),
	device_id TEXT NOT NULL REFERENCES devices(id),
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_device ON sessions(device_id);

-- 구글 로그인 한 판 : 앱이 만든 PKCE 도전값 · 앱이 듣는 로컬 포트 · 앱의 state
CREATE TABLE auth_states (
	state TEXT PRIMARY KEY,
	challenge TEXT NOT NULL,
	port INTEGER NOT NULL,
	client_state TEXT NOT NULL,
	expires_at INTEGER NOT NULL
);

-- 구글 확인을 마치고 앱에 돌려줄 한 번짜리 코드 (앱이 verifier 로 바꿔 간다)
CREATE TABLE auth_codes (
	code_hash TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id),
	challenge TEXT NOT NULL,
	expires_at INTEGER NOT NULL
);

CREATE TABLE subscriptions (
	user_id TEXT PRIMARY KEY REFERENCES users(id),
	paddle_customer_id TEXT,
	paddle_subscription_id TEXT UNIQUE,
	plan TEXT NOT NULL,                         -- 지금 쓰는 요금제 basic · plus · pro
	pending_plan TEXT,                          -- 다음 결제일부터 바뀔 요금제 (다운그레이드)
	status TEXT NOT NULL,                       -- active · past_due · canceled
	period_end INTEGER NOT NULL,                -- 이미 결제한 이용 기간의 끝
	cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
	expired_at INTEGER,                         -- 이용이 끝난 때 : 이로부터 30일 뒤 클라우드 데이터를 지운다
	updated_at INTEGER NOT NULL
);

CREATE TABLE payments (
	id TEXT PRIMARY KEY,                        -- Paddle 거래 id
	user_id TEXT NOT NULL REFERENCES users(id),
	plan TEXT NOT NULL,
	amount INTEGER NOT NULL,                    -- 원
	currency TEXT NOT NULL,
	origin TEXT NOT NULL,                       -- web · subscription_recurring · subscription_charge …
	paid_at INTEGER NOT NULL
);
CREATE INDEX payments_user ON payments(user_id, paid_at);

CREATE TABLE webhook_events (
	id TEXT PRIMARY KEY,                        -- Paddle event_id : 같은 알림을 두 번 처리하지 않는다
	received_at INTEGER NOT NULL
);

-- 동기화 목록 : 파일 하나 = 줄 하나. 지운 파일은 deleted=1 로 남겨 다른 기기가 알게 한다
CREATE TABLE objects (
	user_id TEXT NOT NULL REFERENCES users(id),
	key TEXT NOT NULL,                          -- 덱폴더/상대경로
	size INTEGER NOT NULL,
	sha256 TEXT NOT NULL,
	rev INTEGER NOT NULL,                       -- 이 파일이 바뀔 때마다 1씩 (낙관적 잠금)
	seq INTEGER NOT NULL,                       -- users.seq 의 그때 값 : 변경 피드의 차례
	deleted INTEGER NOT NULL DEFAULT 0,
	mtime INTEGER NOT NULL DEFAULT 0,
	device_id TEXT,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, key)
);
CREATE INDEX objects_seq ON objects(user_id, seq);

-- 큰 파일 나눠 올리기 (R2 multipart). 끊겨도 받은 조각을 알려 줘 이어 올린다
CREATE TABLE uploads (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id),
	key TEXT NOT NULL,
	r2_key TEXT NOT NULL,
	r2_upload_id TEXT NOT NULL,
	size INTEGER NOT NULL,
	sha256 TEXT NOT NULL,
	base_rev INTEGER NOT NULL,
	mtime INTEGER NOT NULL DEFAULT 0,
	device_id TEXT,
	created_at INTEGER NOT NULL
);
CREATE INDEX uploads_user ON uploads(user_id);

CREATE TABLE upload_parts (
	upload_id TEXT NOT NULL REFERENCES uploads(id),
	n INTEGER NOT NULL,
	etag TEXT NOT NULL,
	size INTEGER NOT NULL,
	PRIMARY KEY (upload_id, n)
);
