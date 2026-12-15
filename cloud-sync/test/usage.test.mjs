import assert from "node:assert/strict";
import {test} from "node:test";
import {readdir,readFile} from "node:fs/promises";
import {build} from "esbuild";
import {Miniflare,convertV4MiniflareOptions,Response} from "miniflare";

const date = "2026-12-14", moment = Date.parse(date + "T15:00:00Z");
const account = char => char.repeat(64);
const token = char => "ppt." + char.repeat(2) + "." + char.repeat(64);
const event = { platform: "macos", version: "0.17.0" };
const bindings = { PPT_USAGE_ENABLED: "true", PPT_USAGE_START: "2026-12-13", PPT_USAGE_PEPPER: "f".repeat(64) };
const bundle = async (opts) => (await build({ ...opts, bundle:true, write:false, format:"esm", external:["cloudflare:workers"] })).outputFiles[0].text;
const main = await bundle({entryPoints:["src/index.ts"]});
const timed = await bundle({stdin:{contents:`
  import {usageDay, usageOverview, usageVisit, pruneUsage, eraseUsage} from "./src/usage";
  export default { async fetch(req,env){
    const u=new URL(req.url), now=Number(u.searchParams.get("now")), id=u.searchParams.get("id");
    if(u.pathname==="/dates")return Response.json(usageDay(now));
    if(u.pathname==="/overview")return Response.json(await usageOverview(env,now));
    if(u.pathname==="/prune"){ await pruneUsage(env,now); return new Response(null,{status:204}); }
    if(u.pathname==="/erase"){ return Response.json(await eraseUsage(env,id,now)); }
    return usageVisit(req,env,now);
  }};
`,resolveDir:process.cwd(),loader:"ts"}});
let identityChecks=0;
const identity = async req => {
 identityChecks++;
 assert.equal(req.url,"https://land.decko.party/auth/ppt/me");
 const match = /^Bearer ppt\.([a-f0-9])\1\.([a-f0-9])\2{63}$/.exec(req.headers.get("authorization"));
 return match && match[1]===match[2] && match[1]!=="f" ? Response.json({account:account(match[1])}) : new Response(null,{status:401});
};
const fixture=async(settings, script=main, limited=true, withIdentity=true)=>{
 const mf=new Miniflare(convertV4MiniflareOptions({host:"127.0.0.1",cf:false,workers:[{
   name:"sync", compatibilityDate:"2026-12-01",modules:true,script,
   d1Databases:["DB"],r2Buckets:["BLOBS"],bindings:{SYNC_ENABLED:"false",BILLING_ENABLED:"false",...settings},
   ratelimits:limited?{PPT_USAGE_LIMIT:{namespace_id:"812734101",simple:{limit:5,period:60}}}:undefined,
   serviceBindings:withIdentity?{IDENTITY:identity}:{},
   outboundService:()=>{throw Error("unintended egress");},
 },...(script===main?[{
   name:"office",compatibilityDate:"2026-12-01",modules:true,
   script:`export default {async fetch(req,env){return Response.json(await env.ANALYTICS.overview())}}`,
   serviceBindings:{ANALYTICS:{name:"sync",entrypoint:"PptAnalyticsRead"}},
 }]:[])]}));
 const db=await mf.getD1Database("DB","sync");
 try {
  for(const file of (await readdir("migrations")).sort()){
   const sql=(await readFile("migrations/"+file,"utf8")).replace(/^--.*$/gm,"").trim();
   await db.batch(sql.split(/;\s*(?=CREATE |INSERT INTO r2_budget |$)/).filter(Boolean).map(stmt=>db.prepare(stmt+";")));
  }
  const worker=await mf.getWorker("sync");
  return {mf,db,worker,dispose:()=>mf.dispose()};
 }catch(err){await mf.dispose();throw err;}
};
const post=(worker,path,char="a",data=event,headers={})=>worker.fetch("https://sync.test"+path,{
 method:"POST",headers:{authorization:"Bearer "+token(char),"content-type":"application/json",...headers},body:JSON.stringify(data),
});
const read=async(worker,path,at=moment)=> (await worker.fetch(`https://sync.test${path}?now=${at}`)).json();
const count=async db=>(await db.prepare("SELECT count(*) AS n FROM ppt_usage_day").first()).n;

test("unconfigured app stays quiet before auth and provides no public or private fake stats",async()=>{
 const x=await fixture({});
 try{
  const calls=identityChecks;
  assert.equal((await post(x.worker,"/v1/analytics/visit")).status,404);
  assert.equal(identityChecks,calls);
  assert.equal(await count(x.db),0);
  const office=await x.mf.getWorker("office");
  const result=await(await office.fetch("https://office.test")).json();
  assert.equal(result.trackingSince,null);
  assert.deepEqual(result.days,[]);
  assert.equal(result.timeZone,"Asia/Seoul");
 }finally{await x.dispose();}
});

test("native bearer required, strict body, authenticated one-per-day without cloud plan or public aggregate",async()=>{
 const x=await fixture(bindings);
 try{
  assert.equal((await post(x.worker,"/v1/analytics/visit","f")).status,401);
  const beforeBrowser = identityChecks;
  // Miniflare may reject the Origin at its outer guard before the Worker.
  assert([401,403].includes((await post(x.worker,"/v1/analytics/visit","a",event,{origin:"https://evil.test"})).status));
  assert.equal(identityChecks,beforeBrowser);
  assert.equal((await post(x.worker,"/v1/analytics/visit","a",{...event,deck:"private-title.pptx"})).status,400);
  assert.equal((await post(x.worker,"/v1/analytics/visit","a",{...event,version:"0.17.0-machine-5"})).status,400);
  assert.equal((await post(x.worker,"/v1/analytics/visit","a",{...event,version:"x".repeat(300)})).status,413);
  const first=await post(x.worker,"/v1/analytics/visit");
  assert.equal(first.status,204);assert.match(first.headers.get("cache-control"),/no-store/);
  assert.equal((await post(x.worker,"/v1/analytics/visit","a",{platform:"windows",version:"0.17.1"})).status,204);
  assert.equal((await post(x.worker,"/v1/analytics/visit","b",{platform:"windows",version:"0.17.1"})).status,204);
  assert.equal(await count(x.db),2);
  const rows=(await x.db.prepare("SELECT * FROM ppt_usage_day").all()).results;
  assert(rows.every(r=>r.daily_subject.length===64 && r.daily_subject!==account("a") && r.daily_subject!==account("b")));
  assert(rows.some(r=>r.platform==="macos") && rows.some(r=>r.platform==="windows"));
  assert.notEqual((await x.worker.fetch("https://sync.test/v1/analytics/overview")).status,200);
  const office=await x.mf.getWorker("office");
  const result=await(await office.fetch("https://office.test")).json();
  assert.equal(result.days.at(-1).activeAccounts,2);
  assert.deepEqual(result.platforms,[]);
  assert(!JSON.stringify(result).includes(rows[0].daily_subject));
 }finally{await x.dispose();}
});

test("KST boundaries, independent day subjects, historical gaps and min-five breakdown",async()=>{
 const x=await fixture(bindings,timed);
 try{
  const before=moment-1;
  assert.equal(await read(x.worker,"/dates",before),"2026-12-14");
  assert.equal(await read(x.worker,"/dates",moment),"2026-12-15");
  for(const id of ["1","2","3","4","5"]){
   assert.equal((await post(x.worker,`/visit?now=${before}`,id)).status,204);
  }
  await post(x.worker,`/visit?now=${before}`,"6",{platform:"linux",version:"0.16.0"});
  await post(x.worker,`/visit?now=${moment}`,"1");
  const ids=(await x.db.prepare("SELECT daily_subject FROM ppt_usage_day").all()).results;
  assert.equal(new Set(ids.map(r=>r.daily_subject)).size,7);
  let result=await read(x.worker,"/overview");
  assert.deepEqual(result.days,[{day:"2026-12-14",activeAccounts:6},{day:"2026-12-15",activeAccounts:1}]);
  assert.equal(result.breakdownDay,"2026-12-14");
  assert.deepEqual(result.platforms,[{platform:"macos",activeAccounts:5}]);
  assert.deepEqual(result.versions,[{version:"0.17.0",activeAccounts:5}]);
  const tomorrow=moment+86_400_000;
  await x.worker.fetch("https://sync.test/prune?now="+tomorrow);
  result=await read(x.worker,"/overview",tomorrow);
  assert.deepEqual(result.days.at(-1),{day:"2026-12-15",activeAccounts:1});
  assert.equal(result.today,"2026-12-16");
  assert.deepEqual(result.platforms,[]);
 }finally{await x.dispose();}
});

test("retention and account erasure remove daily subjects and reject late re-creation",async()=>{
 const x=await fixture(bindings,timed);
 try{
  await post(x.worker,`/visit?now=${moment}`,"a");
  await post(x.worker,`/visit?now=${moment-1}`,"a");
  await post(x.worker,`/visit?now=${moment}`,"b");
  await x.db.prepare("INSERT INTO accounts (account_id,erased) VALUES (?,1)").bind(account("a")).run();
  const removed=await(await x.worker.fetch(`https://sync.test/erase?id=${account("a")}&now=${moment}`)).json();
  assert.equal(removed,true);
  await post(x.worker,`/visit?now=${moment}`,"a");
  assert.equal(await count(x.db),1);
  assert.deepEqual((await read(x.worker,"/overview")).days,[
    {day:"2026-12-14",activeAccounts:0},{day:"2026-12-15",activeAccounts:1},
  ]);
  const later=moment+35*86_400_000;
  await x.worker.fetch("https://sync.test/prune?now="+later);
  assert.equal(await count(x.db),0);
  assert.deepEqual((await read(x.worker,"/overview",later)).days,[]);
 }finally{await x.dispose();}
});


test("a separate usage limiter caps repeated posts and fails closed when missing",async()=>{
 const allowed=await fixture(bindings);
 const unbound=await fixture(bindings,main,false);
 try{
  for(let n=0;n<5;n++)assert.equal((await post(allowed.worker,"/v1/analytics/visit")).status,204);
  const blocked=await post(allowed.worker,"/v1/analytics/visit");
  assert.equal(blocked.status,429);assert.equal(blocked.headers.get("retry-after"),"60");
  assert.equal((await post(allowed.worker,"/v1/analytics/visit","b")).status,204);
  assert.equal(await count(allowed.db),2);
  assert.equal((await post(unbound.worker,"/v1/analytics/visit")).status,503);
  assert.equal(await count(unbound.db),0);
  await unbound.worker.scheduled();
  assert.equal((await unbound.db.prepare("SELECT count(*) AS n FROM ppt_usage_observed").first()).n,0);
 }finally{await allowed.dispose();await unbound.dispose();}
});

test("cron cannot invent a measured zero when no possible native visit succeeds", async()=>{
 const off=await fixture({...bindings,PPT_USAGE_ENABLED:"false"});
 const noIdentity=await fixture(bindings,main,true,false);
 const noTraffic=await fixture(bindings);
 try {
  for(const x of [off,noIdentity,noTraffic]){
   await x.worker.scheduled();
   assert.equal((await x.db.prepare("SELECT count(*) AS n FROM ppt_usage_observed").first()).n,0);
   const o=await x.mf.getWorker("office");
   const overview=await(await o.fetch("https://office.test")).json();
   assert.deepEqual(overview.days,[]);
   assert.equal(overview.breakdownDay,null);
  }
  assert.equal((await post(noIdentity.worker,"/v1/analytics/visit")).status,503);
  assert.equal(await count(noIdentity.db),0);
 } finally{for(const x of [off,noIdentity,noTraffic])await x.dispose();}
});
