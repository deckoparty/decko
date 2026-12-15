import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
const built = await build({entryPoints:["src/request-limits.ts"],bundle:true,write:false,format:"esm"});
const {checkRequestLimit} = await import("data:text/javascript;base64,"+Buffer.from(built.outputFiles[0].text).toString("base64"));
const alice="a".repeat(64), bob="b".repeat(64);
test("authenticated accounts and sale/write lanes are limited independently", async()=>{
  const calls=[];
  const write = {limit: async ({key})=>{calls.push(key);return {success: !key.endsWith(alice)}}};
  const sale = {limit: async ({key})=>{calls.push(key);return {success: true}}};
  const env={PPT_WRITE_LIMIT:write,PPT_CHECKOUT_LIMIT:sale,REQUIRE_REQUEST_LIMITS:"true"};
  await assert.rejects(checkRequestLimit(env,alice,"write"),{status:429});
  await checkRequestLimit(env,bob,"write");
  await checkRequestLimit(env,alice,"checkout");
  assert.deepEqual(calls,["ppt:write:"+alice,"ppt:write:"+bob,"ppt:checkout:"+alice]);
});
test("enabled limiter outages fail closed for mutations and optional local fixtures remain usable", async()=>{
  for(const lane of ["write","checkout"]) {
    await assert.rejects(checkRequestLimit({REQUIRE_REQUEST_LIMITS:"true"},alice,lane),{status:503});
    await checkRequestLimit({},alice,lane);
  }
  await assert.rejects(checkRequestLimit({PPT_WRITE_LIMIT:{limit(){throw new Error("private error")}}},alice,"write"),
    {status:503,message:"request_limit_unavailable"});
});
