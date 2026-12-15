// 결제 서버가 검증·정규화한 덱코 전용 영수증이다. 결제사 원문이나 앱의 요금제 설정은 받지 않는다.
import type { Catalog } from "./catalog";
export const product = "decko_ppt";
export const endpoint = "https://entitlements.internal/v1/decko_ppt/";
export const hexId = /^[a-f0-9]{64}$/;
export const maxTerm = 31 * 86400000;
const encode = (value: string) => new TextEncoder().encode(value);
const hex = (data: ArrayBuffer) =>
	Array.from(new Uint8Array(data), (byte) => byte.toString(16).padStart(2, "0")).join("");
const bytes = (key: string) => Uint8Array.from(key.match(/../g)!, (pair) => parseInt(pair, 16));

export async function subject(accountId: string, pepper: string) {
	const key = await crypto.subtle.importKey("raw", bytes(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return hex(await crypto.subtle.sign("HMAC", key, encode(product + ":" + accountId)));
}

type Receipt =
	| { kind: "enroll"; account: string; subscription: string }
	| { kind: "erase"; account: string; subscription: null }
	| { kind: "state"; subscription: string; revision: number; ends: number };

export type Verified = { sku: string; event: string; fingerprint: string; receipt: Receipt };

function iso(value: unknown) {
	if (typeof value !== "string") return NaN;
	const time = Date.parse(value);
	return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
}

function validId(value: unknown): value is string {
	return typeof value === "string" && hexId.test(value);
}

async function normalize(data: unknown, prices: Catalog["prices"], pepper: string): Promise<Receipt | null> {
	if (!data || typeof data !== "object" || Array.isArray(data)) return null;
	const d = data as Record<string, unknown>;
	const { kind, accountId, subscriptionId, revision } = d;
	const common = ["product", "eventId", "kind"];
	const only = (...names: string[]) => Object.keys(d).every(k => common.includes(k) || names.includes(k));
	if (d.product !== product || !validId(d.eventId)) return null;
	if (kind === "erase" && validId(accountId) && only("accountId"))
		return { kind, account: await subject(accountId, pepper), subscription: null };
	const price = prices.find(p => p.sku === d.sku);
	if (!validId(subscriptionId) || !price) return null;
	if (kind === "enroll" && validId(accountId) && only("accountId", "subscriptionId", "sku"))
		return { kind, account: await subject(accountId, pepper), subscription: subscriptionId };
	// 이후에는 원장에 등록된 주체만 사용한다. 영수증에 다른 주체를 끼워 넣을 수 없다.
	if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) return null;
	const fields = ["subscriptionId", "sku", "revision"];
	if (kind === "paid" && only(...fields, "currency", "amount", "startsAt", "expiresAt")) {
		const start = iso(d.startsAt);
		const ends = iso(d.expiresAt);
		if (d.amount !== price.amount || d.currency !== "KRW" || !Number.isFinite(start) || !Number.isFinite(ends)
			|| start > Date.now() || ends <= start || ends - start > maxTerm) return null;
		return { kind: "state", subscription: subscriptionId, revision, ends };
	}
	if (typeof kind === "string" && only(...fields)
		&& ["expired", "paused", "canceled", "past_due", "refunded", "chargeback", "revoked"].includes(kind))
		return { kind: "state", subscription: subscriptionId, revision, ends: 0 };
	return null;
}

// 상품·환경·시각과 변환 전 본문에 함께 서명한다. 만료 후 재전송할 때에는 동일 본문에 새 시각으로 다시 서명한다.
export async function receive(request: Request, mode: string, prices: Catalog["prices"], secret: string, pepper: string) {
	const timestamp = request.headers.get("x-decko-timestamp") ?? "";
	const signature = request.headers.get("x-decko-signature") ?? "";
	const fresh = () => Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) <= 300;
	if (!/^\d{10}$/.test(timestamp) || !fresh() || !hexId.test(signature) || !request.body)
		return 401;
	if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return 415;
	const prefix = encode("decko_ppt:receipt:v1:" + mode + ":" + timestamp + ":");
	const buffer = new Uint8Array(4096 + prefix.length);
	buffer.set(prefix);
	let length = prefix.length;
	const reader = request.body.getReader();
	while (true) {
		const { value, done } = await reader.read();
		if (done) break;
		if (value.length + length > buffer.length) {
			await reader.cancel();
			return 413;
		}
		buffer.set(value, length);
		length += value.length;
	}
	const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
	if (!fresh() || !await crypto.subtle.verify("HMAC", key, bytes(signature), buffer.subarray(0, length))) return 401;
	const body = buffer.subarray(prefix.length, length);
	let raw;
	try {
		raw = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(body));
	} catch {
		return 400;
	}
	const receipt = await normalize(raw, prices, pepper);
	if (!receipt) return 422;
	const fingerprint = hex(await crypto.subtle.digest("SHA-256", body));
	return { sku: raw.sku ?? "", event: raw.eventId as string, fingerprint, receipt } satisfies Verified;
}
