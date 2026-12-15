// 서버가 쓰는 바깥 자원 · 비밀 (wrangler.toml 의 [vars] · wrangler secret)
export interface Env {
	DB: D1Database;
	FILES: R2Bucket;
	PUBLIC_URL: string;
	PADDLE_ENV: "sandbox" | "production";
	GOOGLE_CLIENT_ID: string;
	GOOGLE_CLIENT_SECRET: string;
	PADDLE_API_KEY: string;
	PADDLE_WEBHOOK_SECRET: string;
	PADDLE_PRICE_BASIC: string;
	PADDLE_PRICE_PLUS: string;
	PADDLE_PRICE_PRO: string;
}

export interface Ctx {
	env: Env;
	now: number;
	/** 시험이 Google · Paddle 대신 끼우는 바깥 호출 */
	fetch: typeof fetch;
}

export interface Authed extends Ctx {
	userId: string;
	deviceId: string;
}
