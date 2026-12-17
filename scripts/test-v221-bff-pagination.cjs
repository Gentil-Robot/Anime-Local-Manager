'use strict';
// Dependency-free integration: actual ALM HTTP handler/router/lifecycle,
// browser transport and UI adapter; only loopback, fictional SDK/store.
// No hosted Supabase, Vercel, external HTTP, real users or credentials.
const assert=require('node:assert/strict'),http=require('node:http');
const {randomUUID}=require('node:crypto'),{performance}=require('node:perf_hooks');
const C=require('../community/bff/community-contract.cjs'),M=require('../public/community-model');
const {executeCommunityAction}=require('../community/bff/community-actions.cjs');
const B=require('../community/bff/session-security.cjs');
const {createSessionLifecycle}=require('../community/bff/session-lifecycle.cjs');
const {createAuthRoutes}=require('../community/bff/auth-routes.cjs');
const {createHttpHandler}=require('../community/bff/http-handler.cjs');
const {createBrowserAuthTransport}=require('../community/bff/browser-auth-transport.cjs');
const {createWebApi}=require('../community/bff/web-api.cjs');
const owner=randomUUID(),friend=randomUUID(),other=randomUUID(),sid=randomUUID();
const origin='https://preview.example.invalid',csrfKey=Buffer.alloc(32,8);
const credentials={userId:owner,providerSessionId:sid,accessToken:'fictional-secret-access',refreshToken:'fictional-secret-refresh',accessExpiresAt:Date.now()+600000};
const revision='2026-12-17T00:00:00Z';
const profile=id=>({id,handle:id===owner?'fixture':'friend',display_name:'Fixture',discriminator:1234,visibility:'friends',share_library:true,share_dna:true,share_activity:true,updated_at:revision});
const statuses=M.STATUSES;
function rows(count,id,dense=false){
 return Array.from({length:count},(_,i)=>({
  owner_id:id,mal_id:2*i+(id===owner?2:i%2?3:2),
  title:(dense?'物語'.repeat(145):'架空のアニメ — Épisode fictif '.repeat(5))+' '+(i+1),
  image_url:'https://cdn.myanimelist.net/images/anime/'+(i+1)+'.jpg',
  status:statuses[i%statuses.length],score:i%11,episodes_seen:i%13,episodes_total:12,type:'TV',year:2026,start_date:'2026-01-01',public_score:8.2,rank:i+1,
  genres:dense?Array.from({length:20},(_,j)=>'龍'.repeat(78)+String(j).padStart(2,'0')):['Action','幻想','Aventure','Science-fiction'],
  studios:dense?Array.from({length:20},(_,j)=>'映'.repeat(78)+String(j).padStart(2,'0')):['Studio imaginaire','スタジオ架空'],favorite:i%7===0
 }));
}
const clean=arr=>arr.map(r=>({...M.item(r),owner_id:r.owner_id}));
const dna=[{genre:'Action',count:34}],activity=[{date:'2026-12-16',episodes:3}];
function memoryStore(){
 const map=new Map();
 return {
  async insert(id,sealed,absoluteUntil,idleUntil){if(map.has(id))return false;map.set(id,{sealed,absoluteUntil,idleUntil,revision:0,leaseId:null});return true;},
  async acquire(id){const r=map.get(id);if(!r||r.leaseId)return null;r.leaseId=randomUUID();r.revision++;return {...r};},
  async commit(id,l,sealed,idleUntil){const r=map.get(id);if(!r||r.leaseId!==l.leaseId||r.revision!==l.revision)return false;Object.assign(r,{sealed,idleUntil,leaseId:null});return true;},
  async rotate(id,l,next,sealed,idleUntil){const r=map.get(id);if(!r||r.leaseId!==l.leaseId)return false;map.delete(id);map.set(next,{...r,sealed,idleUntil,leaseId:null});return true;},
  async revoke(id){return map.delete(id);},async abandon(id,l){if(map.get(id)?.leaseId!==l.leaseId)return false;return map.delete(id);},
  async discardUnavailable(id){return !map.has(id);}
 };
}
async function harness(count,{dense=false}={}){
 const mine=rows(count,owner,dense),theirs=rows(count,friend,dense);
 const profiles=new Map([[owner,profile(owner)],[friend,profile(friend)]]),libraries=new Map([[owner,mine],[friend,theirs]]);
 const rpcCalls=[],queries=[],wire=[],rates=new Map();
 let hidden=false,foreign=false,duplicate=false,required=false,assurance='aal2',override=null,afterResponse=null,oversize=false,lockDepth=0,peakLocks=0,lockQueue=Promise.resolve(),cookie='';
 const sdk={
  from(table){
   assert(['alm_profiles','alm_library','alm_dna','alm_activity','alm_friendships','alm_recommendations'].includes(table));
   let filter={},after=null,limit=null,range=null,ordering=null,columns=null;
   const q={select(v){columns=v;return q;},eq(k,v){filter[k]=v;return q;},gt(k,v){assert.equal(k,'mal_id');after=v;return q;},order(k){ordering=k;return q;},
    limit(n){limit=n;return q;},range(a,b){range=[a,b];return q;},is(k,v){filter[k]=v;return q;},then(resolve,reject){
     try{
      queries.push({table,filter:{...filter},after,limit,range,ordering,columns});
      let data=[];
      if(table==='alm_profiles'){assert(filter.id);if(!(hidden&&filter.id===friend)&&profiles.has(filter.id))data=[profiles.get(filter.id)];}
      if(table==='alm_library'){
       assert(filter.owner_id);assert(libraries.has(filter.owner_id)||filter.owner_id===other);
       if(!(hidden&&filter.owner_id===friend))data=libraries.get(filter.owner_id)||[];
       if(after!==null){assert.equal(limit,500);assert.equal(ordering,'mal_id');assert.equal(range,null);data=data.filter(r=>r.mal_id>after);}
       if(filter.mal_id!==undefined)data=data.filter(r=>r.mal_id===filter.mal_id);
       if(range)data=data.slice(range[0],range[1]+1);
       if(foreign&&data.length)data=[{...data[0],owner_id:other},...data.slice(1)];
       if(duplicate&&data.length>1)data=[data[0],data[0],...data.slice(2)];
      }
      if(table==='alm_dna'||table==='alm_activity')data=[{owner_id:filter.owner_id,data:table==='alm_dna'?dna:activity}];
      if(limit!==null)data=data.slice(0,limit);
      if(columns)data=data.map(row=>Object.fromEntries(columns.split(',').filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]])));
      resolve({data,error:null});
     }catch(e){reject(e);}
    }};
   return q;
  },
  async rpc(name,args){
   rpcCalls.push({name,args});
   if(name==='alm_account_age_state')return {data:{recorded:true,adult:true,excludeAdult:true}};
   if(name==='alm_save_identity'){const p={...profiles.get(owner),...args.p_profile,updated_at:'2026-12-17T01:00:00Z'};profiles.set(owner,p);return {data:p};}
   if(name==='alm_register_device'||name==='alm_publish_profile'||name==='alm_withdraw_profile')return {data:null};
   if(name==='alm_recommend')return {data:randomUUID()};
   throw Error('Unexpected fictional RPC '+name);
  }
 };
 const provider={
  async login(){return credentials;},async signup(){return true;},async resendSignup(){return true;},async confirmSignup(){return true;},
  async requestRecovery(){return true;},async verifyRecovery(){return credentials;},async revoke(){return true;},
  async validate(rec){return {active:true,userId:rec.userId,providerSessionId:rec.providerSessionId,assurance,mfaRequired:required,locked:false,enabled:true,factors:[]};},
  async refresh(){throw Error('Unexpected refresh');},async verifyMfa(){return null;},async changeRecoveredPassword(){throw Error('Unexpected recovery');},
  async communityAction(rec,op,args,{signal}){
   assert.equal(rec.userId,owner);assert.equal(rec.accessToken,credentials.accessToken);
   const answer=await executeCommunityAction(sdk,rec.userId,op,args,{signal});
   if(op==='dashboard'&&answer.ok)answer.data.email='fixture@example.invalid';
   return answer;
  }
 };
 const store=memoryStore(),vault=B.createVault({activeKeyId:'fixture',keys:new Map([['fixture',Buffer.alloc(32,7)]])});
 const lifecycle=createSessionLifecycle({store,vault,provider,csrfKey});
 const preauth={async issue(){return true;},async consume(){return true;},async allow(action){
  const n=(rates.get(action)||0)+1;rates.set(action,n);
  return n<=({bootstrap:30,communityRead:120,communityWrite:30}[action]||120);
 }};
 const router=createAuthRoutes({origin,csrfKey,lifecycle,provider,preauth});
 const server=http.createServer(createHttpHandler({clientIdentity:()=> 'fixture-loopback',router:{handle(req,ctx){
  if(oversize)return {status:200,headers:B.noStoreHeaders(),body:{value:'龍'.repeat(1_400_000)}};
  return router.handle(req,ctx);
 }}}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const established=await lifecycle.establish(credentials);
 let attempt=established.body.authAttemptId,csrf=established.body.csrfToken;
 cookie=established.headers['Set-Cookie'].split(';')[0];
 const locks={request(name,opts,fn){assert.equal(name,'alm-bff-auth-v1');assert.deepEqual(opts,{mode:'exclusive'});const task=lockQueue.then(async()=>{lockDepth++;peakLocks=Math.max(peakLocks,lockDepth);try{return await fn({name});}finally{lockDepth--;}});lockQueue=task.catch(()=>{});return task;}};
 async function direct(route,body,headers={}){
  return fetch(base+'/api/bff'+route,{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:cookie,'X-ALM-CSRF':csrf,'X-ALM-Attempt':attempt,...headers},body:JSON.stringify(body)});
 }
 const transport=createBrowserAuthTransport({locks,fetchImpl:async(route,init)=>{
  assert.equal(lockDepth,1);assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');assert.equal(init.mode,'same-origin');assert(!init.headers.Authorization);
  const r=await fetch(base+route,{...init,headers:{...init.headers,Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:cookie}});
  const bytes=Buffer.from(await r.arrayBuffer());
  assert.equal(bytes.length,Number(r.headers.get('content-length')));
  assert(bytes.length<=C.MAX_RESPONSE);assert.match(r.headers.get('cache-control'),/no-store/);
  assert(!bytes.includes(credentials.accessToken));assert(!bytes.includes(credentials.refreshToken));
  const parsed=JSON.parse(bytes.toString('utf8')),page=parsed.communityData;
  wire.push({route,status:r.status,bytes:bytes.length,count:route.endsWith('/libraryPage')&&page?page.items.length:0,input:JSON.parse(init.body)});
  for(const set of r.headers.getSetCookie())cookie=set.split(';')[0];
  if(parsed.csrfToken)csrf=parsed.csrfToken;
  if(afterResponse)await afterResponse(route,parsed);
  const altered=override?.(route,parsed);
  return new Response(altered===undefined?bytes:JSON.stringify(altered),{status:r.status,headers:r.headers});
 }});
 const web=createWebApi({transport,model:M,config:{captchaSiteKey:'fixture'}});
 return {web,transport,owner,friend,mine,theirs,profiles,wire,queries,rates,rpcCalls,direct,base,attempt,get csrf(){return csrf;},get peakLocks(){return peakLocks;},
  setHidden(v){hidden=v;},setForeign(v){foreign=v;},setDuplicate(v){duplicate=v;},setRequired(v){required=v;},setAssurance(v){assurance=v;},
  setOverride(v){override=v;},setAfterResponse(v){afterResponse=v;},setOversize(v){oversize=v;},
  async recovery(){const r=await lifecycle.establish(credentials,{purpose:'recovery'});cookie=r.headers['Set-Cookie'].split(';')[0];attempt=r.body.authAttemptId;csrf=r.body.csrfToken;},
  async close(){await new Promise(resolve=>server.close(resolve));}
 };
}
function pages(wire){return wire.filter(x=>x.route.endsWith('/libraryPage'));}
function size(wire){return Math.max(...wire.map(x=>x.bytes));}
async function volume(n,dense=false){
 const h=await harness(n,{dense});
 try{
  const start=performance.now(),expected=clean(h.mine),expectedFriend=clean(h.theirs);
  const status=await h.web.api('status'),statusWire=h.wire.slice();
  assert.equal(status.own.items.length,n);assert.deepEqual(status.own.items,expected);
  assert.deepEqual(status.own.summary,M.summary(expected));assert.deepEqual(status.own.dna,dna);assert.deepEqual(status.own.activity,activity);
  assert.equal(status.user.email,'fixture@example.invalid');assert.equal(statusWire.filter(x=>x.route.endsWith('/bootstrap')).length,2);
  assert(pages(statusWire).every(x=>x.count<=C.MAX_PAGE_ROWS));
  if(!dense)assert.equal(pages(statusWire).length,Math.floor(n/C.MAX_PAGE_ROWS)+1);
  else assert(pages(statusWire).length>Math.floor(n/C.MAX_PAGE_ROWS)+1,'UTF-8 budget must split more than the count cap');
  const begin=h.wire.length,view=await h.web.api('profiles/'+friend),friendWire=h.wire.slice(begin);
  assert.deepEqual(view.items,expectedFriend);assert.deepEqual(view.summary,M.summary(expectedFriend));
  assert.deepEqual(view.comparison,M.compare(expected,expectedFriend,dna));assert(pages(friendWire).some(x=>x.input.view==='comparison'));assert(h.queries.some(q=>q.table==='alm_library'&&q.columns==='owner_id,mal_id,status,genres'));assert.equal(friendWire.filter(x=>x.route.endsWith('/bootstrap')).length,1);
  assert.equal(h.peakLocks,1);assert(h.rates.get('bootstrap')<=30);assert(h.rates.get('communityRead')<=120);
  assert(h.queries.filter(q=>q.table==='alm_library').every(q=>q.after!==null&&q.limit===500&&q.range===null));
  // Existing logical UI contract, not paged/partial values.
  const favored=await h.web.api('favorite','PUT',{malId:expected.at(-1).mal_id,value:true});
  assert.equal(favored.items.length,n);assert.equal(favored.items.at(-1).favorite,true);
  const oldBytes=Buffer.byteLength(JSON.stringify({profile:status.own.profile,items:expected,summary:M.summary(expected),dna,activity}));
  console.log(JSON.stringify({fixture:dense?'dense UTF-8':'standard UTF-8',animes:n,oldFullOwnBytes:oldBytes,ownPages:pages(statusWire).length,friendPlusOwnPages:pages(friendWire).length,maxOwnHttpBytes:size(statusWire),maxFriendHttpBytes:size(friendWire),ownHttpBytesTotal:statusWire.reduce((a,x)=>a+x.bytes,0),friendHttpBytesTotal:friendWire.reduce((a,x)=>a+x.bytes,0),comparisonHttpBytesTotal:pages(friendWire).filter(x=>x.input.view==='comparison').reduce((a,x)=>a+x.bytes,0),bootstrap:h.rates.get('bootstrap'),communityRead:h.rates.get('communityRead'),elapsedMs:Math.round(performance.now()-start)}));
 }finally{await h.close();}
}
async function edges(){
 for(const n of [0,499,500,501,999,1001]){
  const h=await harness(n);
  try{
   const result=await h.web.api('status');
   assert.deepEqual(result.own.items,clean(h.mine));
   assert.equal(pages(h.wire).length,Math.floor(n/C.MAX_PAGE_ROWS)+1);
  }finally{await h.close();}
 }
 const extra=await harness(20001);
 try{await assert.rejects(extra.web.api('status'),/PAYLOAD_LIMIT/);}finally{await extra.close();}
 const h=await harness(2001);
 try{
  let competing;
  h.setAfterResponse((route,data)=>{
   if(!competing&&route.endsWith('/libraryPage')&&data.communityData?.nextCursor!==null){
    h.setAssurance('aal1'); // next lifecycle response rotates the cookie
    competing=h.transport.call('status'); // waits on the same origin lock
   }
  });
  const result=await h.web.api('status');
  assert.equal(result.own.items.length,2001);
  assert(competing);assert.equal((await competing).status,200);
  assert.equal(h.peakLocks,1);
  assert(h.wire.slice(-2).every((x,i)=>x.route.endsWith(i===0?'/bootstrap':'/status')));
  assert.equal(pages(h.wire).length,3);
 }finally{await h.close();}
 const single=await harness(1);
 try{
  single.mine[0].image_url='https://cdn.myanimelist.net/'+ 'a'.repeat(4_000_000);
  await assert.rejects(single.web.api('status'),/PAYLOAD_LIMIT/);
 }finally{await single.close();}
 console.log('OK: 0/499/500/501/999/1001 boundaries, 20,001 refused, oversized row refused, rotated CSRF and concurrent tab serialized.');
}
async function guards(){
 const h=await harness(1001);
 try{
  const valid={id:null,after:0,view:'full'},route='/community/libraryPage';
  for(const invalid of [{id:null,after:-1,view:'full'},{id:'invalid',after:0,view:'full'},{id:null,after:2147483648,view:'full'},{id:null,after:'0',view:'full'},{id:null,after:0,view:'full',limit:999999},{id:null,after:0,view:'full',ownerId:other},{id:null,after:0,view:'full',rpc:'alm_delete_account'}]){
   assert.throws(()=>C.validate('libraryPage',invalid),/INPUT/);assert.equal((await h.direct(route,invalid)).status,400);
  }
  assert.equal((await h.direct(route,{id:friend,after:0,view:'comparison'})).status,400);
  assert.equal((await h.direct(route,{id:null,after:0,view:'arbitrary'})).status,400);
  assert.equal((await h.direct(route,valid,{'X-ALM-Attempt':''})).status,400);
  assert.equal((await h.direct(route,valid,{'X-ALM-CSRF':'bad'})).status,403);
  assert.equal((await h.direct(route,valid,{Origin:'https://other.invalid'})).status,403);
  assert.equal((await h.direct(route,valid,{Cookie:''})).status,401);
  assert.equal((await (await h.direct(route,valid,{'X-ALM-Attempt':other})).json()).code,'ALM_BFF_SESSION_CHANGED');
  assert.equal(h.queries.length,0);
  assert.equal((await (await h.direct(route,{id:other,after:0,view:'full'})).json()).code,'ALM_COMMUNITY_PROFILE_PRIVATE');
  h.setRequired(true);assert.equal((await (await h.direct(route,valid)).json()).code,'ALM_BFF_REAUTH_REQUIRED');h.setRequired(false);
  assert.equal((await h.web.api('status')).own.items.length,1001);
  // A repeat/foreign row from the provider fails, rather than yielding data.
  h.setForeign(true);await assert.rejects(h.web.api('status'),/SESSION_UNAVAILABLE/);h.setForeign(false);
 }finally{await h.close();}
 // Mid-read failures use fresh independent sessions; a malformed later page
 // must never return the first, partial page or replay the request.
 for(const fault of ['cursor','foreign','revision','mfa','private','duplicate','rate','missing','oversize']){
  const h=await harness(1002);
  try{
   if(fault==='private'){
    await h.web.api('status');
    h.setAfterResponse((route,data)=>{if(route.endsWith('/libraryPage')&&data.communityData?.ownerId===friend)h.setHidden(true);});
    await assert.rejects(h.web.api('profiles/'+friend),/PROFILE_PRIVATE/);
   }else{
    h.setOverride((route,data)=>{
     if(!route.endsWith('/libraryPage')||!data.communityData||data.communityData.items[0]?.mal_id<2001)return;
     const p=data.communityData;
     if(fault==='cursor')p.nextCursor=2;
     if(fault==='foreign')p.items[0].owner_id=other;
     if(fault==='revision')p.profileRevision='changed';
     if(fault==='missing')delete p.nextCursor;
     return data;
    });
    h.setAfterResponse((route,data)=>{
     if(!route.endsWith('/libraryPage')||data.communityData?.nextCursor===null)return;
     if(fault==='mfa')h.setRequired(true);
     if(fault==='duplicate')h.setDuplicate(true);
     if(fault==='rate')h.rates.set('communityRead',120);
     if(fault==='oversize')h.setOversize(true);
    });
    await assert.rejects(h.web.api('status'),/ALM_BFF_RESPONSE|ALM_BFF_REAUTH_REQUIRED|SESSION_UNAVAILABLE|RATE_LIMIT|UNAVAILABLE/);
    assert.equal(pages(h.wire).length,2,'no automatic replay or partial success: '+fault);
   }
  }finally{await h.close();}
 }
 const h2=await harness(1001);
 try{
  const status=await h2.web.api('status'),last=status.own.items.at(-1).mal_id;
  const updated=await h2.web.api('profile','PUT',{...status.own.profile,display_name:'Updated'});
  assert.equal(updated.items.length,1001);assert.equal(updated.profile.display_name,'Updated');
  await h2.web.api('favorite','PUT',{malId:last,value:true});
  const reply=await h2.web.api('publish','POST',{});assert(reply.ok);
  const published=h2.rpcCalls.find(x=>x.name==='alm_publish_profile');
  const expected=M.shared({...status.own,profile:M.profile(updated.profile),items:status.own.items.map(i=>i.mal_id===last?{...i,favorite:true}:i)});
  assert.deepEqual(published.args.p_items,expected.items);assert.equal(published.args.p_profile.id,owner);
  assert.equal((await h2.direct('/community/publish',{profile:{},favorites:[{malId:2147483647,value:true}]})).status,200);
  assert.equal(h2.rpcCalls.filter(x=>x.name==='alm_publish_profile').length,1);
  const eligible=h2.mine.find(r=>M.shareAllowed(M.item(r),status.own.age));
  assert(eligible,'fixture must contain a catalog-permitted ID');
  const before=h2.queries.length;
  assert((await h2.web.api('recommendations','POST',{recipient:friend,malId:eligible.mal_id,message:'Fixture'})));
  const targeted=h2.queries.slice(before).filter(q=>q.table==='alm_library');
  assert.equal(targeted.length,1);assert.equal(targeted[0].filter.mal_id,eligible.mal_id);assert.equal(targeted[0].limit,1);
  await assert.rejects(h2.web.api('recommendations','POST',{recipient:friend,malId:2147483647,message:'Fixture'}),/ALM_COMMUNITY_ANIME/);
  await h2.recovery();assert.equal((await (await h2.direct('/community/libraryPage',{id:null,after:0,view:'full'})).json()).code,'ALM_BFF_REAUTH_REQUIRED');
 }finally{await h2.close();}
 // Unicode byte guard: <4M JS code units, >4M UTF-8 bytes.
 const transport=createBrowserAuthTransport({locks:{request:(_n,_o,fn)=>fn({})},fetchImpl:async route=>new Response(route.endsWith('/bootstrap')?JSON.stringify({hasSession:true,csrfToken:'A'.repeat(43)}):JSON.stringify({communityData:'龍'.repeat(1_400_000)}),{headers:{'content-type':'application/json'}})});
 await assert.rejects(transport.withCommunityReads(randomUUID(),send=>send('libraryPage',{id:null,after:0,view:'full'})),/ALM_BFF_RESPONSE/);
 console.log('OK: strict cursor/owner/session/CSRF/Origin/MFA/recovery, rate limits, privacy changes, duplicate/malformed responses, HTTP and browser UTF-8 caps, save/draft/publish, no partial UI response or retry.');
}
(async()=>{
 for(const n of [1000,5000,20000])await volume(n);
 await volume(1000,true);
 await edges();
 await guards();
})().catch(err=>{console.error(err);process.exitCode=1;});
