import { type Catalog, type Tier } from "./catalog";
import { hexId } from "./receipts";

const day = 86400000;
const duration = 7 * day;
const attempts = 8;
const window = 600000;
const pageSize = 25;
type Days = 30 | 90;
type Actor = { alias: string; key: string };
export const authority = { app: "decko_ppt", version: 1 } as const;
const uuid = (s: unknown): s is string => typeof s === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
const validCursor = (s: unknown): s is string | null => s === null || (typeof s === "string" && /^pg1_[A-Za-z0-9_-]{32}$/.test(s));
const tier = (s: unknown): s is Tier => s === "10gb" || s === "50gb" || s === "100gb";
const terms = (s: unknown): s is Days => s === 30 || s === 90;
const ref = (s: unknown): s is string => typeof s === "string" && /^DP-[A-F0-9]{20}$/.test(s);
const voucherCode = /^DP-G-[A-F0-9]{48}$/;
const unavailable = () => ({ ...authority, state: "unavailable" as const });
const conflict = () => ({ ...authority, state: "conflict" as const });
const stamp = (t: number) => new Date(t).toISOString();
const hex = (b: Uint8Array) => Array.from(b,n=>n.toString(16).padStart(2,"0")).join("").toUpperCase();
const data = (s:string) => new TextEncoder().encode(s);
const digest = async (s:string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",data(s)))).toLowerCase();

export function shape(key: unknown, fields: string[]): key is Record<string, unknown> {
  return !!key && typeof key === "object" && !Array.isArray(key) && Object.keys(key).length === fields.length &&
    fields.every(f => Object.hasOwn(key,f));
}
export function readAction(input: unknown) {
  if (shape(input, ["action", "cursor"]) && validCursor(input.cursor) && (input.action === "paid" || input.action === "codes"))
    return { action: input.action, cursor: input.cursor } as const;
  return shape(input, ["action", "ref"]) && input.action === "lookup" && ref(input.ref)
    ? { action: "lookup", ref: input.ref } as const : null;
}
export function writeAction(input: unknown) {
  if (!shape(input, ["operator","action"])) return null;
  const { operator, action } = input;
  if (!shape(operator, ["alias","key"]) || typeof operator.alias !== "string" || !/^[A-Za-z0-9_-]{2,32}$/.test(operator.alias)
    || typeof operator.key !== "string" || !hexId.test(operator.key)) return null;
  const actor = { alias: operator.alias, key: operator.key };
  if (shape(action, ["action","id"]) && action.action === "reveal" && uuid(action.id))
    return { action: "reveal", actor, id: action.id } as const;
  if (shape(action, ["action","confirm","requestId","id"]) && action.action === "revoke" &&
    action.confirm === true && uuid(action.requestId) && uuid(action.id))
    return { action: "revoke", actor, id: action.id, requestId: action.requestId } as const;
  if (shape(action, ["action","confirm","requestId","tier","grantDays"]) && action.action === "issue" &&
    action.confirm === true && uuid(action.requestId) && tier(action.tier) && terms(action.grantDays))
    return { action: "issue", actor, requestId: action.requestId, tier: action.tier, grantDays: action.grantDays } as const;
  return null;
}
export function redeemInput(input: unknown) {
  return shape(input, ["accountId","code"]) && typeof input.accountId === "string" && hexId.test(input.accountId)
    && typeof input.code === "string" && voucherCode.test(input.code)
    ? { accountId: input.accountId, code: input.code } : null;
}

const asBase64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromBase64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Store only application-bound SHA-256 for the 192-bit random bearer; never store the secret. */
const hashVoucher = (raw: string) => digest(`decko_ppt/office-voucher/v1/${raw}`);

/** Keyset cursors are opaque authenticated values, product- and query-bound. */
async function pageCursor(pepper: string, kind: 'paid' | 'codes', token: string | null) {
  const key = await crypto.subtle.importKey('raw', data(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sign = async (prefix: Uint8Array) => {
    const input = new Uint8Array([...data(`decko_ppt/office/${kind}/v1/`), ...prefix]);
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, input));
  };
  let after = Number.MAX_SAFE_INTEGER;
  if (token) {
    if (!validCursor(token)) throw new Error('Invalid cursor');
    const bytes = fromBase64(token.slice(4));
    if (bytes.length !== 24 || asBase64(bytes) !== token.slice(4)) throw new Error('Invalid cursor');
    const actual = await sign(bytes.slice(0, 8));
    let differs = 0;
    for (let i = 0; i < 16; i++) differs |= actual[i]! ^ bytes[8 + i]!;
    if (differs) throw new Error('Invalid cursor');
    after = Number(new DataView(bytes.buffer).getBigUint64(0));
    if (!Number.isSafeInteger(after) || after < 1) throw new Error('Invalid cursor');
  }
  return {
    after,
    async next(row: number) {
      const prefix = new Uint8Array(8);
      new DataView(prefix.buffer).setBigUint64(0, BigInt(row));
      return `pg1_${asBase64(new Uint8Array([...prefix, ...(await sign(prefix)).slice(0, 16)]))}`;
    },
  };
}


type SqlValue = string | number | null;
type StageStorage = {
  sql: { exec<T extends Record<string, SqlValue>>(q: string, ...args: SqlValue[]): { toArray(): T[] } };
  transactionSync<T>(run: () => T): T;
};
type Row = {
  seq: number;
  id: string;
  target: string | null;
  issued: number;
  expires: number;
  used: number | null;
  revoked: number | null;
  tier: Tier;
  days: Days;
  until: number | null;
};
const projection = 'rowid AS seq,id,target,issued,expires,used,revoked,tier,days,until';
const publicGift = (row: Row, now: number) => ({
  id: row.id,
  tier: row.tier,
  authority: 'product-grant',
  grantDays: row.days,
  status: row.revoked !== null ? 'revoked' : row.used !== null ? 'redeemed' : row.expires <= now ? 'expired' : 'issued',
  issuedAt: stamp(row.issued),
  redeemBy: stamp(row.expires),
  accountRef: row.target?.slice(-8) ?? null,
  usedAt: row.used === null ? null : stamp(row.used),
  revokedAt: row.revoked === null ? null : stamp(row.revoked),
});

/** PPT authority; different tables, actors, and code prefix from paid invoices. */
export class PptVouchers {
  constructor(
    private readonly storage: StageStorage,
    private readonly now: () => number = Date.now,
  ) {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS gift_codes_v1 (
        id TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, issued_by TEXT NOT NULL, digest TEXT UNIQUE,
        target TEXT, issued INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER, revoked INTEGER, tier TEXT NOT NULL, days INTEGER NOT NULL, until INTEGER
      );
      CREATE INDEX IF NOT EXISTS gift_grant_v1 ON gift_codes_v1(target,until);
      CREATE TABLE IF NOT EXISTS gift_revoke_v1 (
        request_id TEXT PRIMARY KEY, id TEXT NOT NULL, revoked_by TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS gift_limits_v1 (target TEXT PRIMARY KEY, expires INTEGER NOT NULL, n INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS gift_limit_expiry_v1 ON gift_limits_v1(expires);
    `);
  }
  private get sql() {
    return this.storage.sql;
  }
  private byId(id: string) {
    return this.sql.exec<Row>(`SELECT ${projection} FROM gift_codes_v1 WHERE id=?`, id).toArray()[0] ?? null;
  }
  active(target: string) {
    return this.sql.exec<{tier: Tier; until: number}>(
      'SELECT tier,until FROM gift_codes_v1 WHERE target=? AND used IS NOT NULL AND revoked IS NULL AND until>? ORDER BY until DESC LIMIT 1',
      target, this.now(),
    ).toArray()[0] ?? null;
  }
  async read(token: string | null, pepper: string) {
    try {
      const page = await pageCursor(pepper, 'codes', token);
      const now = this.now();
      const rows = this.sql
        .exec<Row>(
          `SELECT ${projection} FROM gift_codes_v1 WHERE rowid<? ORDER BY rowid DESC LIMIT ?`,
          page.after,
          pageSize + 1,
        )
        .toArray();
      return {
        ...authority,
        state: 'ready' as const,
        verifiedAt: stamp(now),
        items: rows.slice(0, pageSize).map((r) => publicGift(r, now)),
        next: rows.length > pageSize ? await page.next(rows[pageSize - 1]!.seq) : null,
      };
    } catch {
      return unavailable();
    }
  }
  private async code(id: string, secret: string) {
    const key = await crypto.subtle.importKey("raw", data(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const bytes = await crypto.subtle.sign("HMAC", key, data("decko_ppt/invite/v1/" + id));
    return "DP-G-" + hex(new Uint8Array(bytes, 0, 24));
  }
  async reveal(id: string, secret: string) {
    const code = await this.code(id, secret);
    const hash = await hashVoucher(code);
    // Check after all async work. Redemption, expiry, revocation and key rotation close access.
    const row = this.sql.exec<{ id: string }>(
      "SELECT id FROM gift_codes_v1 WHERE id=? AND digest=? AND used IS NULL AND revoked IS NULL AND expires>?",
      id, hash, this.now(),
    ).toArray()[0];
    return row ? { ...authority, state: "revealed" as const, id, code } : conflict();
  }
  async issue(operator: Actor, requestId: string, tier: Tier, days: Days, key: string) {
    const who = await digest(`decko_ppt/office-voucher/operator/${operator.key}`);
    const id = crypto.randomUUID();
    const secret = await this.code(id, key);
    const hash = await hashVoucher(secret);
    return this.storage.transactionSync(() => {
      const old = this.sql
        .exec<{ id: string; issued_by: string; tier: Tier; days: Days }>('SELECT id,issued_by,tier,days FROM gift_codes_v1 WHERE request_id=?', requestId)
        .toArray()[0];
      if (old)
        return old.issued_by === who && old.tier === tier && old.days === days ? { ...authority, state: 'issued-before' as const, id: old.id } : conflict();
      const time = this.now();
      this.sql.exec(
        'INSERT INTO gift_codes_v1(id,request_id,issued_by,digest,issued,expires,tier,days) VALUES (?,?,?,?,?,?,?,?)',
        id,
        requestId,
        who,
        hash,
        time,
        time + duration, tier, days,
      );
      return { ...authority, state: 'issued' as const, item: publicGift(this.byId(id)!, time) };
    });
  }
  async revoke(operator: Actor, id: string, requestId: string) {
    const who = await digest(`decko_ppt/office-voucher/operator/${operator.key}`);
    return this.storage.transactionSync(() => {
      const replay = this.sql
        .exec<{ id: string; revoked_by: string }>(
          'SELECT id,revoked_by FROM gift_revoke_v1 WHERE request_id=?',
          requestId,
        )
        .toArray()[0];
      const row = this.byId(id);
      if (!row || (replay && (replay.id !== id || replay.revoked_by !== who))) return conflict();
      if (row.revoked === null && row.used === null && row.expires <= this.now()) return conflict();
      const at = this.now();
      if (!replay) this.sql.exec('INSERT INTO gift_revoke_v1 VALUES (?,?,?,?)', requestId, id, who, at);
      if (row.revoked === null) this.sql.exec('UPDATE gift_codes_v1 SET revoked=?,digest=NULL WHERE id=?', at, id);
      return { ...authority, state: 'revoked' as const, item: publicGift(this.byId(id)!, at) };
    });
  }
  async redeem(target: string, raw: string, canUse: (tier: Tier) => boolean = () => true) {
    if (!hexId.test(target) || !voucherCode.test(raw)) return 'invalid';
    const hash = await hashVoucher(raw);
    return this.storage.transactionSync(() => {
      const now = this.now();
      if (this.sql.exec('SELECT 1 FROM erased WHERE owner=?', target).toArray().length) return 'invalid';
      this.sql.exec('DELETE FROM gift_limits_v1 WHERE expires<=?', now);
      const [limited] = this.sql
        .exec<{ n: number }>(
          `INSERT INTO gift_limits_v1 VALUES (?,?,1)
         ON CONFLICT(target) DO UPDATE SET n=MIN(n+1,?) RETURNING n`,
          target,
          now + window,
          attempts + 1,
        )
        .toArray();
      if (!limited || limited.n > attempts) return 'rate';
      const [row] = this.sql.exec<Row>(`SELECT ${projection} FROM gift_codes_v1 WHERE digest=?`, hash).toArray();
      if (!row || row.revoked !== null) return 'invalid';
      if (row.used !== null) return row.target === target && (row.until ?? 0) > now ? 'active' : 'invalid';
      if (row.expires <= now || this.active(target) || !canUse(row.tier)) return 'invalid';
      this.sql.exec('UPDATE gift_codes_v1 SET target=?,used=?,until=? WHERE id=? AND used IS NULL', target, now, now+row.days*day, row.id);
      return 'active';
    });
  }
  eraseInside(target: string) {
    this.sql.exec('UPDATE gift_codes_v1 SET target=NULL,digest=NULL,revoked=COALESCE(revoked,?) WHERE target=?', this.now(),target);
    this.sql.exec('DELETE FROM gift_limits_v1 WHERE target=?',target);
  }
  erase(target: string) {
    return this.storage.transactionSync(()=>this.eraseInside(target));
  }
}


type PaidRead = NonNullable<ReturnType<typeof readAction>>;
type Paid = { seq:number; ref:string; sku:string; ends:number; orderState:string|null };

// This projection reads only verified entitlement state. Never use attempted orders to invent paid accounts.
// The index's random references are unrelated to Paddle IDs or account hashes.
function officeIndex(sql: SqlStorage) {
  sql.exec("CREATE TABLE IF NOT EXISTS office_ppt_refs_v1(sub TEXT UNIQUE NOT NULL, ref TEXT UNIQUE NOT NULL)");
}
export function rememberPaid(sql: SqlStorage, sub: string) {
  officeIndex(sql);
  sql.exec("INSERT OR IGNORE INTO office_ppt_refs_v1 VALUES (?,'DP-' || hex(randomblob(10)))",sub);
}
export async function pptPaid(
  sql: SqlStorage, prices: Catalog["prices"], secret: string, input: Exclude<PaidRead, {action:"codes"}>, now = Date.now(),
) {
  officeIndex(sql);
  // The local sandbox allows a small bounded catch-up. An incomplete projection is unavailable, not a partial list.
  sql.exec(`INSERT OR IGNORE INTO office_ppt_refs_v1(sub,ref)
    SELECT id,'DP-' || hex(randomblob(10)) FROM subscriptions s WHERE owner IS NOT NULL AND revision>0 AND ends>0 AND
    NOT EXISTS(SELECT 1 FROM office_ppt_refs_v1 r WHERE r.sub=s.id) ORDER BY id LIMIT 251`);
  if (sql.exec("SELECT 1 FROM subscriptions s WHERE s.owner IS NOT NULL AND s.revision>0 AND s.ends>0 AND NOT EXISTS(SELECT 1 FROM office_ppt_refs_v1 r WHERE r.sub=s.id) LIMIT 1").toArray().length)
    return unavailable();
  const select = `SELECT r.rowid AS seq,r.ref,s.sku,s.ends,o.state AS orderState
   FROM office_ppt_refs_v1 r JOIN subscriptions s ON s.id=r.sub
   LEFT JOIN orders o ON o.sub=s.id AND o.state!='canceled' AND o.owner=s.owner WHERE s.owner IS NOT NULL AND s.revision>0`;
  const show = (row: Paid) => {
    const tier = prices.find(p=>p.sku===row.sku)?.tier;
    if (!tier) throw new Error("Unknown SKU");
    const status = row.orderState === "past_due" ? "past-due" : row.ends === 0 ? "revoked"
      : row.ends <= now ? "expired" : row.orderState === "no_renewal" ? "ending" : "active";
    return { ref:row.ref,tier,status,endsAt:row.ends > 0 ? stamp(row.ends) : null,verifiedAt:stamp(now) };
  };
  try {
    if (input.action === "lookup") {
      const [row] = sql.exec<Paid>(select + " AND r.ref=? LIMIT 1", input.ref).toArray();
      return row ? { ...authority,state:"ready" as const,item:show(row) } : { ...authority,state:"not-found" as const };
    }
    const page = await pageCursor(secret,"paid",input.cursor);
    const rows = sql.exec<Paid>(select + " AND r.rowid<? ORDER BY r.rowid DESC LIMIT ?",page.after,pageSize+1).toArray();
    return { ...authority,state:"ready" as const,verifiedAt:stamp(now),items:rows.slice(0,pageSize).map(show),
      next:rows.length>pageSize ? await page.next(rows[pageSize-1]!.seq) : null };
  } catch { return unavailable(); }
}
