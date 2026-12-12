'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createAniListFetch}=require('../lib/anilist-fetch');
const {createSeasonRelationCheckpoint}=require('../lib/season-relations-checkpoint');
const {createMaintenance}=require('../lib/maintenance');
const {createMetadataProviders}=require('../lib/metadata-providers');
const {fetchSeasonBatchWithCooldown,seasonScanTerminal,deferSeasonProvider}=require('../lib/season-scan-control');
const endpoint='https://graphql.anilist.co',base=Date.parse('2026-12-07T08:00:00Z');
const limited=ms=>Object.assign(Error('ALM_ANILIST_RATE_LIMIT'),{code:'ALM_ANILIST_RATE_LIMIT',retryable:false,retryAfterMs:ms});
const newJob=()=>({controller:new AbortController(),networkRequests:0,phase:'relations',cancelRequested:false,retryAt:0});
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alm221-provider-'));
 try{
  let now=base,calls=0;
  const file=path.join(dir,'pause.json'),first=createAniListFetch({now:()=>now,fetchImpl:async()=>{calls++;return new Response(null,{status:429,headers:{'Retry-After':'45'}});}});
  first.configurePauseFile(file);
  await assert.rejects(first(endpoint),e=>e.code==='ALM_ANILIST_RATE_LIMIT');
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).until,base+45000);
  const restarted=createAniListFetch({now:()=>now,fetchImpl:async()=>{calls++;return new Response('{}');}});
  restarted.configurePauseFile(file);
  assert.equal(restarted.cooldown().retryAfterMs,45000);
  await assert.rejects(restarted(endpoint),e=>e.code==='ALM_ANILIST_RATE_LIMIT');assert.equal(calls,1);
  now+=45001;assert.equal((await restarted(endpoint)).status,200);assert.equal(calls,2);assert.equal(restarted.cooldown(),null);
  fs.writeFileSync(file,JSON.stringify({schema:1,until:now+999999999,status:429}));
  const invalid=createAniListFetch({now:()=>now});invalid.configurePauseFile(file);assert.equal(invalid.cooldown(),null);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 let now=base,job=newJob(),calls=0,waits=[],phases=[];
 const delay=async(ms,signal)=>{assert.equal(signal,job.controller.signal);waits.push(ms);now+=ms;};
 const batch=[{malId:1}];
 const recovered=await fetchSeasonBatchWithCooldown(job,batch,async(items,{signal})=>{assert.equal(items,batch);assert.equal(signal,job.controller.signal);if(++calls===1)throw limited(25000);return new Map([['1',[]]]);},{now:()=>now,delay,onProgress:()=>phases.push(job.phase)});
 assert.deepEqual(waits,[25000]);assert.deepEqual(phases,['cooldown','relations']);assert.equal(calls,2);assert(recovered.has('1'));assert.equal(job.retryAt,0);
 job=newJob();calls=0;waits=[];
 await assert.rejects(fetchSeasonBatchWithCooldown(job,batch,async()=>{calls++;throw limited(200000);},{now:()=>now,delay}),/ALM_ANILIST_RATE_LIMIT/);
 assert.equal(calls,1);assert.equal(job.rateLimited,true);assert.equal(waits.length,0);assert(deferSeasonProvider(job,null));assert(seasonScanTerminal('partial'));
 job=newJob();calls=0;waits=[];
 await assert.rejects(fetchSeasonBatchWithCooldown(job,batch,async()=>{calls++;throw limited(1000);},{now:()=>now,delay}),/ALM_ANILIST_RATE_LIMIT/);
 assert.equal(calls,2);assert.deepEqual(waits,[1000]);assert.equal(job.rateLimited,true);
 job=newJob();calls=0;
 const cancelled=await fetchSeasonBatchWithCooldown(job,batch,async()=>{calls++;throw limited(30000);},{now:()=>now,delay:async(ms,signal)=>{job.cancelRequested=true;job.controller.abort();assert(signal.aborted);throw Error('aborted');}});
 assert.equal(cancelled,null);assert.equal(calls,1);
 job=newJob();calls=0;let start;const started=new Promise(resolve=>start=resolve);
 const request=fetchSeasonBatchWithCooldown(job,batch,async(_items,{signal})=>{calls++;return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});start();});});
 await started;job.cancelRequested=true;job.controller.abort();assert.equal(await request,null);assert.equal(calls,1);
 const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),ui=fs.readFileSync(path.join(__dirname,'../public/alm-v2.js'),'utf8');
 const startRelation=server.indexOf('async function fetchSeasonRelations('),endRelation=server.indexOf('function anilistSeasonRelationLabel',startRelation);
 let raw,configured=true,providerCalls=0;
 const lookup=vm.runInNewContext(server.slice(startRelation,endRelation)+';fetchSeasonRelations',{metadataProviders:{configured:()=>configured,byId:async()=>{providerCalls++;return raw;}}});
 raw={source:'Kitsu'};assert.equal((await lookup(1)).ok,false);
 raw={source:'MyAnimeList',relations:[],relationsKnown:false};assert.equal((await lookup(1)).ok,false);
 raw={source:'MyAnimeList',relations:[],relationsKnown:true};assert.equal((await lookup(1)).ok,true);
 configured=false;assert.equal((await lookup(1)).ok,false);assert.equal(providerCalls,3);
 // Run the real UI recovery function against local mocked responses. An
 // interrupted scan must retain the previous list and clear the stale id.
 const begin=ui.indexOf('async function recoverSeasonScanV221('),end=ui.indexOf('async function loadSeasonNews(',begin);
 let rendered=false,progress=null;
 const ctx={_seasonScanJobId:'old',_seasonNewsData:[{malId:10}],seasonJobFetchV221:async url=>url.includes('/job/')?{status:404,ok:false}:url.endsWith('/seasons/job')?{status:503,ok:false}:{status:200,ok:true,body:{news:[{malId:10}],scanState:{status:'running'}}},document:{getElementById:()=>null},rememberSeasonScanMetaV2(){},updateSeasonProgress:j=>progress=j,renderSeasonNewsPage:()=>rendered=true};
 const poll=vm.runInNewContext(ui.slice(begin,end)+';pollSeasonScanJob',ctx);
 await poll('old');assert.equal(ctx._seasonScanJobId,'');assert.equal(progress.status,'partial');assert.equal(ctx._seasonNewsData[0].malId,10);assert(rendered);
 // Execute the real cancellation endpoint and early scan branch. The disk
 // still holds a previous successful scan when the new job is cancelled.
 let persisted={jobId:'previous',status:'done',completedAt:'2026-12-01T12:00:00Z',count:1};
 const writes=[],priorNews=[{malId:10}],early={jobId:'new',force:true,controller:new AbortController(),cancelRequested:false,status:'running',retryAt:0};
 let handler,response,httpStatus=200,failWrite=false;
 const cancelContext={readSeasonScanState:()=>persisted,writeSeasonScanState:state=>{if(failWrite)throw Error('fixture write failure');persisted=state;writes.push(state.status);},_seasonScanJobs:{new:early},_activeSeasonScanJobId:'new',seasonScanTerminal,app:{post:(_path,fn)=>handler=fn},db:{whenReady:async()=>{}},readAnimesAsync:async()=>[],readNewsResults:()=>priorNews,syncLegacySeasonProgress(){},console:{warn(){}}};
 const helperStart=server.indexOf('function persistSeasonScanCancellation('),helperEnd=server.indexOf('function seasonScanLibraryFingerprint(',helperStart);
 const routeStart=server.indexOf('app.post("/api/news/seasons/job/:jobId/cancel"'),routeEnd=server.indexOf('// Route historique',routeStart);
 const scanStart=server.indexOf('async function executeSeasonScan('),scanEnd=server.indexOf('app.get("/api/news/seasons/progress/',scanStart);
 const execute=vm.runInNewContext(server.slice(helperStart,helperEnd)+server.slice(routeStart,routeEnd)+server.slice(scanStart,scanEnd)+';executeSeasonScan',cancelContext);
 const res={status:n=>{httpStatus=n;return res;},json:value=>{response=value;return res;}};
 failWrite=true;handler({params:{jobId:'new'}},res);assert.equal(httpStatus,503);assert.equal(response.ok,false);
 failWrite=false;httpStatus=200;handler({params:{jobId:'new'}},res);assert.equal(httpStatus,200);assert.equal(response.ok,true);
 assert(early.controller.signal.aborted);assert.equal(persisted.jobId,'new');assert.equal(persisted.status,'cancelled');assert.equal(persisted.cancelled,true);assert.equal(persisted.completedAt,'2026-12-01T12:00:00Z');
 const earlyResult=await execute(early);assert.equal(earlyResult.cancelled,true);assert.equal(earlyResult.news,priorNews);assert.equal(early.status,'cancelled');assert.deepEqual(writes,['cancelled','cancelled']);
 // Guard all partial/legacy-cache and cancellation paths in the actual scan.
 assert(server.includes('if (job.cancelRequested || !resolved) break;'));
 // A successfully fetched empty relation list survives a fresh engine instance;
 // expired and malformed rows never masquerade as fresh provider evidence.
 const cacheDir=fs.mkdtempSync(path.join(os.tmpdir(),'alm221-checkpoint-'));
 try{
  let clock=base;const file=path.join(cacheDir,'relations.json');
  const first=createSeasonRelationCheckpoint(file,{now:()=>clock});
  first.putBatch(new Map([['1',[]],['2',[{relation:'Sequel',entry:[{mal_id:3,type:'anime',name:'Fixture'}]}]],['__proto__',[]]]));
  const recovered=createSeasonRelationCheckpoint(file,{now:()=>clock});
  assert.deepEqual(recovered.get(1,60000).relations,[]);
  assert.equal(recovered.get(2,60000).relations[0].entry[0].mal_id,3);
  assert.equal(recovered.get('__proto__',60000),null);
  clock+=60001;assert.equal(recovered.get(1,60000),null);
  fs.writeFileSync(file,'not json');assert.equal(createSeasonRelationCheckpoint(file,{now:()=>clock}).get(1,60000),null);
  const maint=createMaintenance({directory:cacheDir,now:()=>clock,network:async()=>({online:true,metered:false}),handlers:{seasons:async()=>({ok:true,skipped:true,reason:'provider-cooldown',retryAt:clock+3600000})}});
  maint.configure({enabled:true,tasks:{news:{enabled:false},catalog:{enabled:false},application:{enabled:false},seasons:{enabled:true,hours:24}}});
  const state=await maint.run({force:true});
  assert.equal(state.tasks.seasons.phase,'skipped');assert.equal(state.tasks.seasons.lastSuccess,'');assert.equal(Date.parse(state.tasks.seasons.nextRetry),clock+3600000);
  await maint.stop();
 }finally{fs.rmSync(cacheDir,{recursive:true,force:true});}
 // Compare eviction against the previous linear implementation using a
 // bounded Unicode fixture; count full-cache serializations, not wall time.
 const budgetDir=fs.mkdtempSync(path.join(os.tmpdir(),'alm221-checkpoint-budget-'));
 try{
  const target=path.join(budgetDir,'cache.json'),budget=4096,clock=base;
  const rows=new Map(Array.from({length:128},(_,i)=>[String(i+1),[{relation:'Sequel',entry:[{mal_id:i+1000,type:'anime',name:'é漢字'.repeat(48)+i}]}]]));
  const reference=[...rows].map(([id,relations])=>[id,{checkedAt:clock,relations}]);
  while(reference.length&&Buffer.byteLength(JSON.stringify({schema:1,entries:reference},null,2))>budget)reference.shift();
  assert(reference.length>0&&reference.length<rows.size/4);
  const checkpoint=createSeasonRelationCheckpoint(target,{now:()=>clock,maxBytes:budget});
  const stringify=JSON.stringify;let passes=0;
  try{
   JSON.stringify=function(value,...args){if(value?.schema===1&&Array.isArray(value.entries))passes++;return stringify.call(this,value,...args);};
   checkpoint.putBatch(rows);
  }finally{JSON.stringify=stringify;}
  const stored=fs.readFileSync(target,'utf8');
  assert.equal(stored,JSON.stringify({schema:1,entries:reference},null,2));
  assert(Buffer.byteLength(stored)<=budget);
  assert(passes<=Math.ceil(Math.log2(rows.size))+3,'Too many full-cache serializations: '+passes);
  assert.equal(checkpoint.get(1,60000),null);
  const restarted=createSeasonRelationCheckpoint(target,{now:()=>clock,maxBytes:budget});
  assert.deepEqual(restarted.get(128,60000),checkpoint.get(128,60000));
  const exact=Buffer.byteLength(stored);
  const exactTarget=path.join(budgetDir,'exact.json');
  createSeasonRelationCheckpoint(exactTarget,{now:()=>clock,maxBytes:exact}).putBatch(rows);
  assert.equal(fs.readFileSync(exactTarget,'utf8'),stored);
  const emptyTarget=path.join(budgetDir,'empty.json');
  createSeasonRelationCheckpoint(emptyTarget,{now:()=>clock,maxBytes:32}).putBatch(rows);
  assert.deepEqual(JSON.parse(fs.readFileSync(emptyTarget,'utf8')).entries,[]);
  console.log('ALM_CHECKPOINT_BUDGET='+JSON.stringify({rows:rows.size,retained:reference.length,bytes:Buffer.byteLength(stored),serializationPasses:passes,linearReferencePasses:rows.size-reference.length+2}));
 }finally{fs.rmSync(budgetDir,{recursive:true,force:true});}
 let pacedClock=base,starts=[];
 const paced=createAniListFetch({now:()=>pacedClock,fetchImpl:async()=>{starts.push(pacedClock);return new Response('{}');}});
 paced.configurePacing({delay:async(ms,signal)=>{assert(!signal.aborted);pacedClock+=ms;}});
 await Promise.all([paced(endpoint),paced(endpoint),paced(endpoint)]);
 assert.deepEqual(starts,[base,base+2100,base+4200]);
 assert(server.includes('saveVerifiedRelations(resolved)'));
 assert(server.includes('!Array.isArray(media?.relations?.edges)'));
 assert(server.includes('state.jobId === job.jobId && state.status === "running"'));
 assert(server.includes('job.controller.abort()'));
 assert(server.includes('incomplete ? [...news, ...readNewsResults(), ...previousResults] : news'));
 assert(server.includes('!cachedState?.status && !cachedState?.completedAt'));
 assert(server.includes('status: finalStatus'));
 // Cancellation must abort the owning MAL request, never switch to Kitsu,
 // poison the shared provider cooldown, or cancel another caller's request.
 let providerStarts=[],activeSignals=[],releaseProvider;
 const waitFor=async(predicate)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setImmediate(resolve));}throw Error('Fixture did not reach provider');};
 const provider=createMetadataProviders({getClientId:()=>'fixture-client',fetchText:async(url,{signal})=>{
  providerStarts.push(url);activeSignals.push(signal);
  if(signal)return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});releaseProvider=resolve;});
  return {response:{ok:true},text:JSON.stringify({id:9,title:'Fixture',related_anime:[]})};
 }});
 const abort=new AbortController(),owned=provider.byId(9,{signal:abort.signal});
 await waitFor(()=>releaseProvider);
 abort.abort();await assert.rejects(owned,/ALM_PROVIDER_CANCELLED/);
 assert.equal(providerStarts.length,1);assert(activeSignals[0].aborted);
 assert.equal((await provider.byId(9)).mal_id,9);assert.equal(providerStarts.length,2);
 // A queued cancellation must not start a fourth HTTP request or leak a slot.
 let queuedCalls=0,unblock=[];
 const queued=createMetadataProviders({getClientId:()=>'',fetchText:async(_url,{signal})=>{
  queuedCalls++;return new Promise((resolve,reject)=>{unblock.push(()=>resolve({response:{ok:true},text:'{"data":[],"included":[]}'}));signal?.addEventListener('abort',()=>reject(Error('aborted')),{once:true});});
 }});
 const running=[1,2,3].map(id=>queued.byId(id));
 await waitFor(()=>queuedCalls===3);
 const qAbort=new AbortController(),fourth=queued.byId(4,{signal:qAbort.signal});
 qAbort.abort();await assert.rejects(fourth,/ALM_PROVIDER_CANCELLED/);assert.equal(queuedCalls,3);
 unblock.splice(0).forEach(fn=>fn());await Promise.all(running);
 const last=queued.byId(5);await waitFor(()=>queuedCalls===4);unblock.splice(0).forEach(fn=>fn());await last;
 assert(server.includes('fetchSeasonRelations(malId,{signal:job.controller.signal})'));
 assert(server.includes('AbortSignal.any([job.controller.signal,AbortSignal.timeout(11000)])'));
 console.log('OK V2.2.1: persisted AniList cooldown, bounded automatic retry, no repeated rate-limit retries, abortable network/wait, trustworthy relation fallback, partial-result preservation and restart recovery.');
})().catch(error=>{console.error(error);process.exitCode=1;});
