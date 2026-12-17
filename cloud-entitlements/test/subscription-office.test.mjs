import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { enroll, id, local, paid, settings, stop } from "./local.mjs";
const base = "https://ppt-subscriptions.internal/v1/";
const input = (t, body, extra = {}) => ({
	method:"POST",headers:{"content-type":"application/json","x-fixture":t,...extra},body:JSON.stringify(body),
});
const query = {action:"paid",cursor:null};
const actor = {alias:"fixture-owner",key:id()};
const other = {alias:"fixture-other",key:id()};
const issue = () => ({action:"issue",tier:"50gb",grantDays:30,confirm:true,requestId:randomUUID()});

test("which Paddle scope, DTO or browser data is allowed has no effect until a sandbox explicitly enables the office",async t=>{
	const {client,mf} = await local(t);
	assert.equal((await client.fetch(base+"read",input("office-read",query))).status,404);
	assert.equal((await mf.dispatchFetch(base+"write",input("office-write",{operator:actor,action:issue()}))).status,404);
});

test("authoritative paid list excludes unsigned, unenrolled or unpaid scopes; revocation and pagination never expose Paddle or user IDs",async t=>{
	const {client,apply,mf} = await local(t,{...settings(),PPT_SUBSCRIPTION_OFFICE:"staged-v1",PPT_SUBSCRIPTION_CURSOR_SECRET:id()});
	const office = (body, extra) => client.fetch(base+"read",input("office-read",body,extra));
	const accountId=id(), sub=id(), unpaid=id();
	assert.equal((await mf.dispatchFetch(base+"read",input("office-read",query))).status,404);
	assert.equal((await office(query,{origin:"https://untrusted.invalid"})).status,403);
	assert.equal((await office(query,{authorization:"Bearer unrelated"})).status,404);
	assert.equal((await client.fetch(base+"write",input("office-read",{operator:actor,action:issue()}))).status,404);
	await apply(enroll(sub,accountId));
	await apply(enroll(unpaid,id()));
	assert.equal((await apply(stop(unpaid,1))).status,204);
	assert.equal((await apply(paid(sub),{headers:{"x-decko-signature":"0".repeat(64)}})).status,401);
	assert.deepEqual((await (await office(query)).json()).items,[]);
	assert.equal((await apply(paid(sub))).status,204);
	const first=await (await office(query)).json();
	assert.equal(first.items.length,1);
	const [item]=first.items;
	assert.equal(item.status,"active");
	assert.equal(item.tier,"10gb");
	assert.match(item.ref,/^DP-[A-F0-9]{20}$/);
	for(const word of [accountId,sub,unpaid,"paddle","txn_","sub_"]) assert.ok(!JSON.stringify(first).includes(word));
	const looked = await (await office({action:"lookup",ref:item.ref})).json();
	assert.equal(looked.item.ref,item.ref);
	await apply(stop(sub,2));
	const refunded=await (await office({action:"lookup",ref:item.ref})).json();
	assert.equal(refunded.item.status,"revoked");
	assert.equal(refunded.item.endsAt,null);
});

test("PPT one-time fixed-term grants modify only staged product access and never create paid or Paddle records",async t=>{
	const {client,state,apply,mf,reload}=await local(t,
		{...settings(),PPT_SUBSCRIPTION_OFFICE:"staged-v1",PPT_SUBSCRIPTION_CURSOR_SECRET:id()});
	const send=(name,body,reader=false)=>client.fetch(base+(reader?"read":"write"),input(name,body));
	const distribute=(action,operator=actor)=>send("office-write",{operator,action});
	const read=(body)=>send("office-read",body,true);
	const a=id(),b=id();
	const req=issue();
	assert.equal((await distribute({...req,tier:"pro",grantDays:null})).status,404);
	const result=await (await distribute(req)).json();
	assert.equal(result.state,"issued");
	assert.match(result.code,/^DP-G-[A-F0-9]{48}$/);
	const replay=await (await distribute(req)).json();
	assert.deepEqual(replay,{version:1,app:"decko_ppt",state:"issued-before",id:result.item.id});
	assert.equal((await (await distribute({...req,grantDays:90})).json()).state,"conflict");
	assert.equal((await (await distribute(req,other)).json()).state,"conflict");
	assert.equal((await state(a)).status,"inactive");
	const activate=(accountId,code)=>client.fetch(base+"redeem",input("voucher-redeem",{accountId,code}));
	assert.equal((await mf.dispatchFetch(base+"redeem",input("voucher-redeem",{accountId:a,code:result.code}))).status,404);
	assert.equal((await activate(a,result.code)).status,200);
	assert.equal((await activate(b,result.code)).status,404);
	assert.equal((await activate(a,result.code)).status,200);
	const entitlement=await state(a);
	assert.equal(entitlement.quotaBytes,0);
	assert.equal(entitlement.tier,null);
	assert.equal(entitlement.manageEnabled,false);
	assert.equal(entitlement.voucher.grant.quotaBytes,50_000_000_000);
	assert.ok(Date.parse(entitlement.voucher.grant.until)>Date.now()+29*86400000);
	const codes=await (await read({action:"codes",cursor:null})).json();
	assert.equal(codes.items[0].status,"redeemed");
	for(const secret of [result.code,a,b,actor.key,actor.alias]) assert.ok(!JSON.stringify(codes).includes(secret));
	assert.deepEqual((await (await read(query)).json()).items,[]);
	const sub=id();
	assert.equal((await apply(enroll(sub,a))).status,204);
	assert.equal((await apply(paid(sub))).status,204);
	assert.equal((await state(a)).quotaBytes,10_000_000_000);
	assert.equal((await state(a)).voucher.grant.tier,"50gb");
	const revoke={action:"revoke",id:result.item.id,requestId:randomUUID(),confirm:true};
	assert.equal((await (await distribute(revoke)).json()).state,"revoked");
	assert.equal((await (await distribute(revoke)).json()).state,"revoked");
	assert.equal((await activate(a,result.code)).status,404);
	assert.equal((await state(a)).quotaBytes,10_000_000_000);
	assert.equal(Object.hasOwn((await state(a)).voucher,"grant"),false);
	const another=await (await distribute(issue())).json();
	assert.equal((await activate(a,another.code)).status,200);
	assert.equal((await apply({product:"decko_ppt",eventId:id(),kind:"erase",accountId:a})).status,204);
	assert.equal((await state(a)).status,"inactive");
	assert.equal((await activate(a,another.code)).status,404);
	await reload({PPT_BILLING_ENV:"live"});
	assert.equal((await read(query)).status,404);
});
