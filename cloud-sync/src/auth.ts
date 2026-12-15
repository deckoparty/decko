import { HttpError, type Env } from "./protocol";

const sessionUrl = "https://land.decko.party/auth/ppt/me";
const bearer = /^Bearer ppt\.[a-f0-9]{2}\.[a-f0-9]{64}$/;

// Pass only the native product token to the bound identity service. Never use
// a client-supplied account, plan, email, JWT payload or Deckoland session.
export async function authenticate(request: Request, env: Env, session: boolean) {
  const auth = request.headers.get("authorization");
  if (!auth || !bearer.test(auth) || ["origin", "cookie", "sec-fetch-site"].some(h => request.headers.has(h))) {
    throw new HttpError(401, "unauthorized");
  }
  const response = await env.IDENTITY.fetch(sessionUrl, {
    headers: { authorization: auth }, redirect: "manual",
  });
  if (response.status === 401 || response.status === 403) throw new HttpError(401, "unauthorized");
  if (response.status !== 200) throw new HttpError(503, "identity_unavailable");
  const { account } = await response.json<{ account: unknown }>();
  if (typeof account !== "string" || !/^[a-f0-9]{64}$/.test(account)) {
    throw new HttpError(503, "identity_unavailable");
  }
  const expected = request.headers.get("x-decko-account");
  if ((!session || expected !== null) && account !== expected) throw new HttpError(403, "account_mismatch");
  return account;
}
