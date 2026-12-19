'use strict';
// SDK query contract + fenced local session boundary. All data fictional.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto'),{createClient}=require('@supabase/supabase-js'),{PGlite}=require('@electric-sql/pglite');
const C=require('../community/bff/community-contract.cjs'),{executeCommunityAction}=require('../community/bff/community-actions.cjs');
const B=require('../community/bff/session-security.cjs'),{createSessionStore}=require('../community/bff/session-store.cjs'),{createPreauthStore}=require('../community/bff/preauth-store.cjs'),{createSessionLifecycle}=require('../community/bff/session-lifecycle.cjs'),{createAuthRoutes}=require('../community/bff/auth-routes.cjs');
(async()=>{
 const uid=randomUUID(),sid=randomUUID(),other=randomUUID(),friendId=randomUUID(),recommendId=randomUUID(),token='fixture-private-access';
 const profile={id:uid,handle:'fixture',display_name:'Fixture',discriminator:1234,visibility:'friends',share_library:true};
 const rows=[{owner_id:uid,mal_id:1,title:'Fixture anime',status:'Watching',score:8,episodes_seen:1,episodes_total:12,genres:['Action'],studios:[],favorite:false}];
 let calls=[],foreign=false,hidden=false;
 const fetchImpl=async(input,init)=>{
  const u=new URL(String(input)),h=new Headers(init.headers);
  assert.equal(u.origin,'https://abcdefghijklmnopqrst.supabase.co');assert.equal(h.get('authorization'),'Bearer '+token);
  calls.push({path:u.pathname,query:u.searchParams,method:init.method,body:init.body?JSON.parse(init.body):null});
  const json=data=>new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
  if(u.pathname==='/rest/v1/alm_profiles'){
   const id=u.searchParams.get('id');assert(['eq.'+uid,'eq.'+other].includes(id));
   return json(id==='eq.'+uid?[profile]:hidden?[]:[{...profile,id:other,handle:'friend'}]);
  }
  if(u.pathname==='/rest/v1/alm_library'){assert.match(u.searchParams.get('owner_id'),/^eq\./);return json(foreign?[{...rows[0],owner_id:other}]:u.searchParams.get('owner_id')==='eq.'+uid?rows:[]);}
  if(['/rest/v1/alm_dna','/rest/v1/alm_activity','/rest/v1/alm_friendships','/rest/v1/alm_recommendations'].includes(u.pathname))return json([]);
  if(u.pathname==='/rest/v1/rpc/alm_account_age_state')return json({recorded:true,adult:false,excludeAdult:true});
  if(u.pathname==='/rest/v1/rpc/alm_request_friend_v2')return json({ok:true,id:friendId});
  if(u.pathname==='/rest/v1/rpc/alm_save_identity')return json(profile);
  if(u.pathname==='/rest/v1/rpc/alm_register_device'||u.pathname==='/rest/v1/rpc/alm_publish_profile'||u.pathname==='/rest/v1/rpc/alm_withdraw_profile'||u.pathname==='/rest/v1/rpc/alm_friend_action'||u.pathname==='/rest/v1/rpc/alm_read_recommendation')return new Response(null,{status:204});
  if(u.pathname==='/rest/v1/rpc/alm_recommend')return json(recommendId);
  throw Error('Unexpected fixture request '+u.pathname);
 };
 const sdk=createClient('https://abcdefghijklmnopqrst.supabase.co','sb_publishable_fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:'Bearer '+token},fetch:fetchImpl}});
 const action=(operation,input={})=>executeCommunityAction(sdk,uid,operation,input,{signal:new AbortController().signal});
 const mine=await action('own');assert(mine.ok);assert(!Object.hasOwn(mine.data,'items'));assert.equal(mine.data.age.excludeAdult,true);
 const page=await action('libraryPage',{id:null,after:0,view:'full'});assert(page.ok);assert.equal(page.data.items[0].owner_id,uid);assert.equal(page.data.nextCursor,null);
 assert(!JSON.stringify(mine).includes(token));
 assert.equal((await action('requestFriend',{handle:'Fixture#1234'})).data.id,friendId);
 assert.equal((await action('saveProfile',{profile:{display_name:'Fixture'}})).ok,true);
 const published=await action('publish',{profile:{display_name:'Fixture',visibility:'friends',share_library:true},favorites:[{malId:1,value:true}]});assert(published.ok);
 const publishCall=calls.find(c=>c.path.endsWith('/alm_publish_profile'));assert.equal(publishCall.body.p_profile.id,uid);
 assert(publishCall.body.p_items.every(i=>i.mal_id===1));
 assert.equal((await action('publish',{profile:{},favorites:[{malId:999,value:true}]})).code,'INVALID_INPUT');
 assert.equal((await action('friendProfile',{id:other})).data.profile.id,other);
 hidden=true;assert.equal((await action('friendProfile',{id:other})).code,'ALM_COMMUNITY_PROFILE_PRIVATE');hidden=false;
 foreign=true;await assert.rejects(action('libraryPage',{id:null,after:0,view:'full'}),/UNAVAILABLE/);foreign=false;
 for(const [op,input] of [['rpc',{name:'alm_delete_account'}],['own',{ownerId:other}],['libraryPage',{id:null,after:-1,view:'full'}],['libraryPage',{id:null,after:0,view:'full',ownerId:other}],['friendAction',{id:friendId,action:'other'}],['saveProfile',{profile:{role:'service_role'}}]])assert.throws(()=>C.validate(op,input),/INPUT/);
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await db.exec(fs.readFileSync(path.join(__dirname,'../community/bff/session-store.review.sql'),'utf8'));
  await db.exec('set role alm_bff_runtime');
  const store=createSessionStore(db),preauth=createPreauthStore(db,Buffer.alloc(32,9)),vault=B.createVault({activeKeyId:'fixture',keys:new Map([['fixture',Buffer.alloc(32,7)]])}),csrfKey=Buffer.alloc(32,8);
  const creds={userId:uid,providerSessionId:sid,accessToken:token,refreshToken:'fixture-private-refresh',accessExpiresAt:Date.now()+600000};
  let required=false,executions=0;
  const provider={async login(){return creds;},async signup(){return true;},async resendSignup(){return true;},async confirmSignup(){return true;},async requestRecovery(){return true;},async verifyRecovery(){return creds;},async validate(){return {active:true,userId:uid,providerSessionId:sid,assurance:'aal1',mfaRequired:required,locked:false,factors:[]};},async refresh(){throw Error('Unexpected refresh');},async verifyMfa(){return null;},async changeRecoveredPassword(){throw Error('Unexpected recovery');},async revoke(){return true;},async communityAction(rec,op,args,{signal}){assert.equal(rec.userId,uid);executions++;return executeCommunityAction(sdk,rec.userId,op,args,{signal});}};
  const lifecycle=createSessionLifecycle({store,vault,provider,csrfKey}),origin='https://preview.example.invalid',router=createAuthRoutes({origin,csrfKey,preauth,provider,lifecycle});
  const call=(route,body,session,csrf,from=origin,expected)=>router.handle({path:route,method:'POST',headers:{origin:from,'content-type':'application/json','sec-fetch-site':'same-origin',cookie:session,'x-alm-csrf':csrf,'x-alm-attempt':expected},rawBody:Buffer.from(JSON.stringify(body))},{clientIdentity:'fixture-community-ingress'});
  const normal=await lifecycle.establish(creds),cookie=normal.headers['Set-Cookie'].split(';')[0];
  const denied=await call('/community/own',{},cookie,'bad');assert.equal(denied.status,403);
  assert.equal((await call('/community/own',{ownerId:other},cookie,normal.body.csrfToken)).status,400);
  assert.equal((await call('/community/own',{},cookie,normal.body.csrfToken,'https://other.invalid')).status,403);
  assert.equal((await call('/community/rpc',{name:'alm_delete_account'},cookie,normal.body.csrfToken)).status,404);assert.equal(executions,0);
  const stale=await call('/community/own',{},cookie,normal.body.csrfToken,origin,other);assert.equal(stale.body.code,'ALM_BFF_SESSION_CHANGED');assert.equal(executions,0);
  const staleCancel=await call('/mfa/cancel',{attemptId:other},cookie,normal.body.csrfToken);assert.deepEqual(staleCancel.body,{ok:true,cancelled:false});assert(!staleCancel.headers['Set-Cookie']);
  const data=await call('/community/own',{},cookie,normal.body.csrfToken,origin,normal.body.authAttemptId);assert.equal(data.status,200);assert.equal(data.body.communityData.profile.id,uid);assert(!JSON.stringify(data.body).includes(token));
  required=true;const mfa=await call('/community/own',{},cookie,normal.body.csrfToken);assert.equal(mfa.body.code,'ALM_BFF_REAUTH_REQUIRED');assert.equal(executions,1);
  required=false;const recovery=await lifecycle.establish(creds,{purpose:'recovery'});
  const restricted=await call('/community/own',{},recovery.headers['Set-Cookie'].split(';')[0],recovery.body.csrfToken);assert.equal(restricted.body.code,'ALM_BFF_REAUTH_REQUIRED');assert.equal(executions,1);
 }finally{await db.close();}
 console.log('OK BFF community: explicit user-JWT SDK reads/writes, server-derived owner and publication, no arbitrary RPC/table, foreign row rejected, CSRF/Origin, MFA/recovery gates.');
})().catch(error=>{console.error(error);process.exitCode=1;});
