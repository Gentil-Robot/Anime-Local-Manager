'use strict';
// Candidate adapter for the existing ALM UI. No Supabase SDK, bearer storage,
// generic RPC or table access in the browser. Per-tab drafts are non-secret.
const C=require('./community-contract.cjs');
function createWebApi({transport,model,config}){
 if(typeof transport?.call!=='function'||typeof transport?.community!=='function'||typeof transport?.withCommunityReads!=='function'||typeof model?.profile!=='function'||typeof model?.summary!=='function'||typeof model?.compare!=='function')throw Error('ALM_BFF_BROWSER_UNSUPPORTED');
 let queue=Promise.resolve(),owner=null,attempt=null,draft=null,lastOwn=null;
 const favorites=new Map();
 function clear(){owner=null;attempt=null;draft=null;lastOwn=null;favorites.clear();}
 function checked(result){
  if(result?.status!==200||!result.body||result.body.ok===false){
   const code=result?.body?.code||'ALM_BFF_UNAVAILABLE';
   if(['ALM_BFF_SESSION_CHANGED','ALM_BFF_SESSION_UNAVAILABLE','ALM_BFF_LOGIN_REQUIRED'].includes(code))clear();
   throw Error(code);
  }
  return result.body;
 }
 function observe(body){
  const next=body.user?.id||null;
  if(next!==owner||(next&&attempt!==null&&body.authAttemptId!==attempt)){clear();owner=next;}
  if(next){if(!C.uuid(body.authAttemptId))throw Error('ALM_BFF_RESPONSE');attempt=body.authAttemptId;}
  else clear();
  return body;
 }
 const mfa=body=>({available:true,enabled:body.mfaEnabled===true,required:body.mfaRequired===true,locked:body.locked===true,currentLevel:body.assurance||'aal1',factors:body.factors||[],backupReady:(body.factors||[]).length>=2,attemptId:body.authAttemptId});
 async function auth(action,input={},expected=null){return checked(await transport.call(action,input,expected));}
 async function statusOnly(){return observe(await auth('status'));}
 function requireAttempt(){if(!attempt||!owner)throw Error('SESSION_EXPIRED');return attempt;}
 function communityData(response,expected,currentOwner){
  const result=checked(response);
  if(result.user?.id!==currentOwner||result.authAttemptId!==expected){clear();throw Error('SESSION_EXPIRED');}
  if(!Object.hasOwn(result,'communityData'))throw Error('ALM_BFF_RESPONSE');
  return result.communityData;
 }
 async function community(action,input={}){
  const expected=requireAttempt(),currentOwner=owner;
  return communityData(await transport.community(action,input,expected),expected,currentOwner);
 }
 async function reads(fn){
  const expected=requireAttempt(),currentOwner=owner;
  try{return await transport.withCommunityReads(expected,send=>fn(async(action,input={})=>communityData(await send(action,input),expected,currentOwner)));}
  catch(error){
   if(['ALM_BFF_SESSION_CHANGED','ALM_BFF_SESSION_UNAVAILABLE','ALM_BFF_LOGIN_REQUIRED','ALM_BFF_REAUTH_REQUIRED','SESSION_EXPIRED'].includes(error.message))clear();
   throw error;
  }
 }
 // Accumulate in private memory only. Do not expose a partial dataset to
 // sorting, totals, favorites or comparisons. Reject repeats, foreign
 // rows, invalid cursor progression, unexpected shape and oversized lists.
 async function library(read,id,expectedProfile,view='full'){
  const target=id??owner,items=[];
  let after=0,revision,first=true;
  for(let page=0;page<C.MAX_READ_CALLS;page++){
   const data=await read('libraryPage',{id,after,view});
   if(!data||Object.keys(data).length!==4||data.ownerId!==target||
      !(data.profileRevision===null||typeof data.profileRevision==='string'&&data.profileRevision.length<=80)||
      !Array.isArray(data.items)||data.items.length>C.MAX_PAGE_ROWS||
      !(data.nextCursor===null||C.malId(data.nextCursor)))throw Error('ALM_BFF_RESPONSE');
   if(expectedProfile!==undefined&&data.profileRevision!==expectedProfile)throw Error('ALM_BFF_RESPONSE');
   if(!first&&revision!==data.profileRevision)throw Error('ALM_BFF_RESPONSE');
   first=false;revision=data.profileRevision;
   let last=after;
   for(const item of data.items){
    if(!item||item.owner_id!==target||!C.malId(item.mal_id)||item.mal_id<=last)throw Error('ALM_BFF_RESPONSE');
    last=item.mal_id;items.push(item);
    if(items.length>C.MAX_LIBRARY_ROWS)throw Error('PAYLOAD_LIMIT');
   }
   if(data.nextCursor===null)return items;
   if(last===after||data.nextCursor!==last)throw Error('ALM_BFF_RESPONSE');
   after=last;
  }
  throw Error('PAYLOAD_LIMIT');
 }
 async function hydrateOwn(read,meta){
  if(meta?.profile?.id!==owner){clear();throw Error('SESSION_EXPIRED');}
  const items=await library(read,null,meta.profile.updated_at);
  return {...meta,items,summary:model.summary(items)};
 }
 async function freshOwn(){lastOwn=null;return reads(async read=>hydrateOwn(read,await read('own')));}
 async function friend(id){
  return reads(async read=>{
   const meta=await read('friendProfile',{id});
   if(meta?.profile?.id!==id||!Array.isArray(meta.dna)||!Array.isArray(meta.activity))throw Error('ALM_BFF_RESPONSE');
   // The comparison only uses my MAL IDs, statuses and genres. Do not
   // send my complete library a second time, nor trust a stale draft.
   const mine=await library(read,null,undefined,'comparison');
   const items=await library(read,id,meta.profile.updated_at);
   return {...meta,items,summary:model.summary(items),comparison:model.compare(mine,items,meta.dna)};
  });
 }
 function ownWithDrafts(data){
  if(data?.profile?.id!==owner){clear();throw Error('SESSION_EXPIRED');}
  lastOwn=data;
  return {...data,profile:draft||data.profile,items:data.items.map(i=>favorites.has(i.mal_id)?{...i,favorite:favorites.get(i.mal_id)}:i)};
 }
 const blank=()=>({profile:model.profile(),items:[],summary:model.summary([]),dna:[],activity:[],age:{available:false,recorded:false,adult:false,excludeAdult:true}});
 function sensitive(input,action){
  return {action,target:['mfa-remove','revoke-session'].includes(action)?input.target:null,password:input.password,captchaToken:input.captchaToken,factorId:input.factorId||null,code:input.code||null,name:action==='mfa-enroll'?input.name:null,confirm:action==='delete'?'DELETE':null};
 }
 async function handle(endpoint,method='GET',input={}){
  if(endpoint==='status'){
   const session=await statusOnly(),connected=session.connected===true;
   lastOwn=null;
   const dash=connected?await reads(async read=>{
    const data=await read('dashboard');
    return {...data,own:await hydrateOwn(read,data.own)};
   }):null,own=dash?ownWithDrafts(dash.own):blank();
   return {configured:true,connected,mfaRequired:session.mfaRequired===true,mfa:mfa(session),user:session.user?{id:session.user.id,email:dash?.email||''}:null,identity:dash?.identity||null,confirmed:connected,profileSaved:connected&&!!dash?.identity?.id,sync:{auto:false,publishedAt:dash?.identity?.visibility==='friends'?dash.identity.updated_at:null,dirty:!!draft||favorites.size>0},captchaSiteKey:String(config.captchaSiteKey||''),publicEndpoint:String(config.publicEndpoint||''),notifications:dash?.notifications||{count:0,requests:[],recommendations:[]},own};
  }
  if(endpoint==='auth'){
   if(input.mode==='signup'){
    await auth('signup',{email:input.email,password:input.password,captchaToken:input.captchaToken,birthDate:input.birthDate,ageAttested:input.ageAttested,charterAccepted:input.charterAccepted,charterVersion:input.charterVersion});
    return {connected:false,confirmationRequired:true};
   }
   if(input.mode!=='login')throw Error('INVALID_INPUT');
   const session=observe(await auth('login',{email:input.email,password:input.password,captchaToken:input.captchaToken}));
   return {connected:session.connected,confirmationRequired:false,mfaRequired:session.mfaRequired,mfa:mfa(session),authAttemptId:session.authAttemptId};
  }
  if(endpoint==='resend'||endpoint==='recovery'){
   await auth(endpoint==='resend'?'resendSignup':'requestRecovery',{email:input.email,captchaToken:input.captchaToken});return {ok:true};
  }
  if(endpoint==='logout'){const reply=await auth('logout',{},requireAttempt());clear();if(!reply.providerRevoked)throw Error('SESSION_EXPIRED');return {ok:true};}
  if(endpoint==='mfa')return mfa(await statusOnly());
  if(endpoint==='mfa/cancel'){
   if(!C.uuid(input.attemptId))throw Error('INVALID_INPUT');
   const reply=await auth('cancelLogin',{attemptId:input.attemptId});
   if(reply.cancelled)clear();return {ok:true};
  }
  if(endpoint==='mfa/verify'){
   if(input.attemptId!==requireAttempt())throw Error('SESSION_EXPIRED');
   const session=observe(await auth('verifyMfa',{factorId:input.factorId,code:input.code},input.attemptId));
   if(!session.mfaAccepted)throw Error('MFA_CODE_INVALID');
   return {ok:true,mfa:mfa(session)};
  }
  if(['mfa/enroll','mfa/change','sensitive'].includes(endpoint)){
   const action=endpoint==='mfa/enroll'?'mfa-enroll':endpoint==='mfa/change'?(input.action==='remove'?'mfa-remove':input.action==='disable'?'mfa-disable':null):input.action;
   if(!action)throw Error('INVALID_INPUT');
   const reply=await auth('sensitive',sensitive(input,action),requireAttempt());
   if(reply.accountDeleted){clear();return {ok:true};}
   observe(reply);if(!reply.sensitiveAccepted)throw Error('REAUTH_REQUIRED');
   return action==='mfa-enroll'?reply.enrollment:{ok:true,mfa:mfa(reply)};
  }
  if(endpoint==='mfa/enroll/verify'||endpoint==='mfa/enroll/cancel'){
   const verify=endpoint.endsWith('/verify'),payload=verify?{factorId:input.factorId,code:input.code}:{factorId:input.factorId};
   const reply=observe(await auth(verify?'verifyEnrollment':'cancelEnrollment',payload,requireAttempt()));
   if(!reply.sensitiveAccepted)throw Error('MFA_CODE_INVALID');return {ok:true,mfa:mfa(reply)};
  }
  if(endpoint==='age')return community('age',{birthDate:input.birthDate||null,attested:input.attested===true,excludeAdult:input.excludeAdult!==false});
  if(endpoint==='profile'){
   lastOwn=null;
   const meta=await community('saveProfile',{profile:model.profile(input)});
   const result=await reads(read=>hydrateOwn(read,meta));
   draft=model.profile(result.profile);return ownWithDrafts(result);
  }
  if(endpoint==='favorite'){
   const own=lastOwn||await freshOwn(),id=Number(input.malId);
   if(!own.items.some(i=>i.mal_id===id))throw Error('ALM_COMMUNITY_ANIME');
   favorites.set(id,input.value===true);return ownWithDrafts(own);
  }
  if(endpoint==='publish'){
   // The write independently validates the caller-owned library on the
   // server. Only a profile is needed to prepare the existing request.
   const profile=draft||lastOwn?.profile||(await community('own')).profile;
   if(profile?.id!==owner){clear();throw Error('SESSION_EXPIRED');}
   const reply=await community('publish',{profile:model.profile(profile),favorites:[...favorites].map(([malId,value])=>({malId,value}))});
   draft=null;lastOwn=null;favorites.clear();return reply;
  }
  if(endpoint==='withdraw'){const reply=await community('withdraw');draft=null;lastOwn=null;favorites.clear();return reply;}
  if(endpoint==='friends')return method==='GET'?community('friends'):community('requestFriend',{handle:input.handle});
  if(endpoint==='sessions')return community('sessions');
  if(endpoint==='recommendations')return method==='GET'?community('recommendations'):community('recommend',{recipient:input.recipient,malId:Number(input.malId),message:String(input.message||'')});
  const match=String(endpoint).match(/^(friends|profiles|recommendations)\/([^/]+)(\/read)?$/);
  if(match){
   let id;try{id=decodeURIComponent(match[2]);}catch{throw Error('INVALID_INPUT');}
   if(!C.uuid(id))throw Error('INVALID_INPUT');
   if(match[1]==='friends'&&!match[3]&&method==='POST')return community('friendAction',{id,action:input.action});
   if(match[1]==='profiles'&&!match[3]&&method==='GET')return friend(id);
   if(match[1]==='recommendations'&&match[3]&&method==='POST')return community('readRecommendation',{id});
  }
  throw Error('INVALID_INPUT');
 }
 function serial(fn){const task=queue.then(fn);queue=task.catch(()=>{});return task;}
 return Object.freeze({
  api:(...args)=>serial(()=>handle(...args)),
  // Explicit callback/reset actions. No automatic retry of any mutation.
  confirm:(tokenHash)=>serial(()=>auth('confirmSignup',{tokenHash})),
  recover:(tokenHash)=>serial(async()=>observe(await auth('verifyRecovery',{tokenHash}))),
  recoveryStatus:()=>serial(statusOnly),
  finishRecovery:(password)=>serial(async()=>{const result=await auth('finishRecovery',{password},requireAttempt());clear();return result;}),
  reset:()=>serial(async()=>{const result=await auth('resetSession');clear();return result;})
 });
}
module.exports={createWebApi};
