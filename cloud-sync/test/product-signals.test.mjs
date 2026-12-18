import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile} from "node:fs/promises";
import {build} from "esbuild";
import {Miniflare,convertV4MiniflareOptions} from "miniflare";
const dayMs=86400000, midnight=Date.UTC(2026,11,16,15), day=Math.floor((midnight+32400000)/dayMs);
const origin="https://sync.decko.party/v1/analytics/signals";
const opts={bundle:true,write:false,format:"esm",external:["cloudflare:workers"]};
const main=(await build({...opts,entryPoints:["src/index.ts"]})).outputFiles[0].text;
const script=(await build({...opts,stdin:{contents:`
  import {registerSignal,signalReport,pruneSignals} from "./src/product-signals";
  export default { async fetch(req,env) {
    const t=Number(req.headers.get("test-clock"));
    try {
      if(req.url.endsWith("/private"))return Response.json(await signalReport(env,t));
      if(req.url.endsWith("/prune")){await pruneSignals({...env,PPT_SIGNALS:"off"},t);return new Response(null,{status:204});}
      return registerSignal(req,env,t).catch(e=>new Response(null,{status:e.status||503}));
    } catch(e){return new Response(null,{status:e.status||503});}
  }};
`,resolveDir:process.cwd(),loader:"ts"}})).outputFiles[0].text;
const bindings={PPT_SIGNALS:"reviewed-direct-v1",PPT_SIGNALS_KEY:"a".repeat(64),PPT_SIGNALS_BUILDS:"1.0.92"};
const setup=async(bundle=script,config=bindings)=>{
 const mf=new Miniflare(convertV4MiniflareOptions({host:"127.0.0.1",cf:false,workers:[{
  name:"sync",compatibilityDate:"2026-12-01",modules:true,script:bundle,d1Databases:["PPT_SIGNALS_DB"],
  ratelimits:{PPT_SIGNALS_LIMIT:{namespace_id:"812734122",simple:{limit:1000,period:60}}},
  bindings:config,outboundService:()=>{throw Error("unintended egress");},
 },...(bundle===main?[{name:"office",compatibilityDate:"2026-12-01",modules:true,
 script:"export default {async fetch(req,env){return Response.json(await env.READ.signals())}}",
 serviceBindings:{READ:{name:"sync",entrypoint:"PptSignalsRead"}}}]:[])]}));
 const worker=await mf.getWorker("sync"),db=await mf.getD1Database("PPT_SIGNALS_DB","sync");
 const schema=await readFile("signal-migrations/0001_product_counts.sql","utf8");
 await db.batch(schema.split(";").map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 const post=async(mod={},headers={},n=0)=>{
   const now=bundle===main?Date.now():midnight+n*dayMs;
   return (await worker.fetch(origin,{method:"POST",body:JSON.stringify({v:1,day:Math.floor((now+32400000)/dayMs),
      token:"1".repeat(64),build:"1.0.92",metric:"active.all",...mod}),
      headers:{"test-clock":String(now),"content-type":"application/json",...headers}})).status;
 };
 const get=async(n=0,path="private")=>worker.fetch(origin+"/"+path,{headers:{"test-clock":String(midnight+n*dayMs)}});
 return {mf,db,worker,post,get,report:async n=>(await get(n)).json()};
};
test("gates: private binding only, signed-out installation, no auth lookup, document store or raw customer data",async()=>{
 const off=await setup(main,{});
 try{assert.equal(await off.post(),404);}finally{await off.mf.dispose();}
 const x=await setup(main);
 try{
  for(const headers of [{DNT:"1"},{"sec-gpc":"1"}])assert.equal(await x.post({},headers),204);
  for(const key of ["origin","referer","authorization","cookie"])assert.equal(await x.post({},{[key]:key==="origin"?"https://foreign.invalid":"synthetic"}),key==="origin"?403:400,key);
  for(const data of [{metric:"deck.name"},{version:"x"},{build:"2.0.0"},{day:0},{token:"X"},{event:"file"}])assert.equal(await x.post(data),400);
  const read=async()=> (await (await x.mf.getWorker("office")).fetch("https://admin.invalid")).json();
  assert.equal((await read()).all.dau,null);
  assert.equal(await x.post(),204);
  assert.equal((await read()).all.dau,1);
  assert.notEqual((await x.worker.fetch(origin)).status,200);
 }finally{await x.mf.dispose();}
});
test("KST, idempotent counts, non-additive DAU/MAU, seven closed days, suppression and expiration even while off",async()=>{
 const x=await setup();
 try{
   for(let n=0;n<30;n++){
     assert.equal(await x.post({}, {}, n),204);
     assert.equal(await x.post({}, {}, n),204);
     if(n===0){
       await x.post({metric:"active.guest"});
       await x.post({token:"2".repeat(64)});
       for(const metric of ["pdf.fallback","pptx.held","release","platform.macos"]){
         for(let j=0;j<(metric==="pptx.held"?4:5);j++){
           const data={metric,token:String(j).repeat(64)};
           assert.equal(await x.post(data),204);
           assert.equal(await x.post(data),204);
         }
       }
     }
   }
   assert.equal(await x.post({day:day-1}),400);
   const s=await x.report(29);
   assert.deepEqual(s.all,{dau:1,mau:2});
   assert.deepEqual(s.guest,{dau:null,mau:1});
   assert.deepEqual(s.rows,[]);
   const audit=await x.report(1);
   assert.deepEqual(audit.rows.map(r=>[r.metric,r.count]),[["pdf.fallback",5],["platform.macos",5],["release.1.0",5]]);
   assert.equal(audit.all.mau,null);
   assert.equal(JSON.stringify(s).includes("1".repeat(64)),false);
   await x.get(30,"prune");
   assert.equal((await x.db.prepare("SELECT count(*) AS n FROM signal_marks").first()).n,0);
   assert.equal((await x.db.prepare("SELECT count(*) AS n FROM signal_activity").first()).n,1);
   await x.get(59,"prune");
   for(const table of ["signal_activity","signal_marks","signal_counts"]){
    assert.equal((await x.db.prepare("SELECT count(*) AS n FROM "+table).first()).n,0);
   }
 }finally{await x.mf.dispose();}
});
