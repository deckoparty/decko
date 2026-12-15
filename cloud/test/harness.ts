// 시험용 바깥 자원 : D1 은 node:sqlite 로, R2 는 메모리로 흉내 낸다. Google · Paddle 호출은 stub 으로 갈아 끼운다.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHmac, createHash } from "node:crypto";
import { handle } from "../src/index";
import type { Env } from "../src/types";

class Stmt {
	constructor(private db: DatabaseSync, private sql: string, private args: unknown[] = []) {}
	bind(...a: unknown[]) { return new Stmt(this.db, this.sql, a.map((x) => (x === undefined ? null : x))); }
	async run() { const r = this.db.prepare(this.sql).run(...(this.args as any[])); return { success: true, meta: { changes: Number(r.changes) }, results: [] }; }
	async first<T>() { return (this.db.prepare(this.sql).get(...(this.args as any[])) ?? null) as T | null; }
	async all<T>() { return { results: this.db.prepare(this.sql).all(...(this.args as any[])) as T[], success: true, meta: {} }; }
}
export function fakeD1() {
	const db = new DatabaseSync(":memory:");
	db.exec("PRAGMA foreign_keys = OFF");
	const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
	for (const f of readdirSync(dir).sort()) db.exec(readFileSync(join(dir, f), "utf8"));
	return {
		raw: db,
		prepare: (sql: string) => new Stmt(db, sql),
		async batch(list: Stmt[]) { db.exec("BEGIN"); try { const out = []; for (const s of list) out.push(await s.run()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } },
	} as unknown as D1Database & { raw: DatabaseSync };
}

const hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
async function bytesOf(body: unknown): Promise<Uint8Array> {
	if (body instanceof Uint8Array) return body;
	return new Uint8Array(await new Response(body as any).arrayBuffer());
}
export function fakeR2() {
	const store = new Map<string, Uint8Array>();
	const mp = new Map<string, { key: string; parts: Map<number, Uint8Array> }>();
	const bucket = {
		store,
		async put(key: string, body: unknown, opts?: { sha256?: string }) {
			const b = await bytesOf(body);
			if (opts?.sha256 && hex(b) !== opts.sha256) throw new Error("checksum mismatch");
			store.set(key, b);
		},
		async get(key: string, opts?: { range?: { offset: number; length: number } }) {
			const b = store.get(key);
			if (!b) return null;
			const s = opts?.range ? b.slice(opts.range.offset, opts.range.offset + opts.range.length) : b;
			return { body: new Response(s).body };
		},
		async delete(k: string | string[]) { for (const x of Array.isArray(k) ? k : [k]) store.delete(x); },
		async list({ prefix = "" }: { prefix?: string }) { return { objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
		async createMultipartUpload(key: string) { const id = `mp${mp.size + 1}`; mp.set(id, { key, parts: new Map() }); return up(id); },
		resumeMultipartUpload(_: string, id: string) { return up(id); },
	};
	function up(id: string) {
		return {
			uploadId: id,
			async uploadPart(n: number, body: unknown) { const b = await bytesOf(body); mp.get(id)!.parts.set(n, b); return { partNumber: n, etag: `e-${id}-${n}-${hex(b).slice(0, 6)}` }; },
			async complete(parts: { partNumber: number }[]) {
				const m = mp.get(id)!;
				const all = parts.map((p) => m.parts.get(p.partNumber)!);
				const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
				let o = 0; for (const x of all) { out.set(x, o); o += x.length; }
				store.set(m.key, out); mp.delete(id);
			},
			async abort() { mp.delete(id); },
		};
	}
	return bucket as unknown as R2Bucket & { store: Map<string, Uint8Array> };
}

export const SECRET = "pdl_ntfset_test_secret";
export interface World {
	env: Env; db: ReturnType<typeof fakeD1>; r2: ReturnType<typeof fakeR2>; now: number;
	calls: { method: string; url: string; body: any }[];
	google: { sub: string; email: string; name: string };
	call(path: string, init?: RequestInit & { token?: string }): Promise<Response>;
	login(sub?: string, email?: string): Promise<{ token: string; userId: string; deviceId: string }>;
	paddleEvent(type: string, data: any): Promise<Response>;
	subscribe(userId: string, plan?: "basic" | "plus" | "pro", opts?: { periodEnd?: number; subId?: string }): Promise<void>;
}

export function world(): World {
	const db = fakeD1(), r2 = fakeR2();
	const env = {
		DB: db, FILES: r2, PUBLIC_URL: "https://cloud.test", PADDLE_ENV: "sandbox", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsecret",
		PADDLE_API_KEY: "pk", PADDLE_WEBHOOK_SECRET: SECRET, PADDLE_PRICE_BASIC: "pri_basic", PADDLE_PRICE_PLUS: "pri_plus", PADDLE_PRICE_PRO: "pri_pro",
	} as Env;
	const w: World = {
		env, db, r2, now: Date.UTC(2026, 11, 15), calls: [], google: { sub: "g-1", email: "a@example.com", name: "A" },
		async call(path, init = {}) {
			const f = async (input: any, i: any) => {
				const url = String(input);
				w.calls.push({ method: i?.method ?? "GET", url, body: i?.body && typeof i.body === "string" && i.body[0] === "{" ? JSON.parse(i.body) : i?.body });
				if (url.startsWith("https://oauth2.googleapis.com/token")) {
					const p = (s: string) => Buffer.from(JSON.stringify(s)).toString("base64url");
					const payload = Buffer.from(JSON.stringify({ iss: "https://accounts.google.com", aud: "gid", sub: w.google.sub, email: w.google.email, email_verified: true, name: w.google.name, exp: Math.floor(w.now / 1000) + 3600 })).toString("base64url");
					return new Response(JSON.stringify({ id_token: `${p("h")}.${payload}.sig` }));
				}
				if (url.endsWith("/customers")) return new Response(JSON.stringify({ data: { id: "ctm_1" } }));
				if (url.endsWith("/transactions")) return new Response(JSON.stringify({ data: { id: "txn_1", checkout: { url: "https://pay.test/checkout?txn=txn_1" } } }));
				if (url.includes("/portal-sessions")) return new Response(JSON.stringify({ data: { urls: { general: { overview: "https://portal.test/x" } } } }));
				return new Response(JSON.stringify({ data: {} }));
			};
			const { token, ...rest } = init;
			const headers = new Headers(rest.headers);
			if (token) headers.set("authorization", `Bearer ${token}`);
			// 실제 요청에는 늘 붙는 길이 (서버가 Content-Length 로 크기를 안다)
			if (typeof rest.body === "string" && !headers.has("content-length")) headers.set("content-length", String(Buffer.byteLength(rest.body)));
			if (rest.body instanceof Uint8Array && !headers.has("content-length")) headers.set("content-length", String(rest.body.length));
			return handle(new Request(`https://cloud.test${path}`, { ...rest, headers, redirect: "manual" } as any), env, w.now, f as any);
		},
		async login(sub = "g-1", email = "a@example.com") {
			w.google = { sub, email, name: "A" };
			const verifier = "v".repeat(43) + sub.replace(/\W/g, "");
			const challenge = createHash("sha256").update(verifier).digest("base64url");
			const start = await w.call(`/auth/google/start?challenge=${challenge}&port=5555&state=client-state-1`);
			const gState = new URL(start.headers.get("location")!).searchParams.get("state")!;
			const cb = await w.call(`/auth/google/callback?code=gcode&state=${gState}`);
			const back = new URL(cb.headers.get("location")!);
			const tok = await w.call("/auth/token", { method: "POST", body: JSON.stringify({ code: back.searchParams.get("code"), verifier, deviceName: "PC", platform: "windows" }) });
			const j: any = await tok.json();
			return { token: j.token, userId: j.user.id, deviceId: j.deviceId };
		},
		async paddleEvent(type, data) {
			const body = JSON.stringify({ event_id: `evt_${Math.random().toString(36).slice(2)}`, event_type: type, data });
			const ts = Math.floor(w.now / 1000);
			const h1 = createHmac("sha256", SECRET).update(`${ts}:${body}`).digest("hex");
			return w.call("/webhooks/paddle", { method: "POST", body, headers: { "paddle-signature": `ts=${ts};h1=${h1}` } });
		},
		async subscribe(userId, plan = "basic", opts = {}) {
			const end = opts.periodEnd ?? w.now + 30 * 86_400_000;
			await w.paddleEvent("subscription.created", {
				id: opts.subId ?? "sub_1", status: "active", customer_id: "ctm_1", custom_data: { user_id: userId },
				items: [{ price: { id: `pri_${plan}` } }], current_billing_period: { starts_at: new Date(w.now).toISOString(), ends_at: new Date(end).toISOString() }, scheduled_change: null,
			});
		},
	};
	return w;
}

export const sha = (b: string | Uint8Array) => createHash("sha256").update(b).digest("hex");
