'use strict';
// Candidate adapter for the existing ALM UI. No Supabase SDK, bearer storage,
// generic RPC or table access in the browser. Per-tab drafts are non-secret.
const C=require('./community-contract.cjs');
function createWebApi({transport,model,config}){
 if(typeof transport?.call!=='function'||typeof transport?.community!=='function'||typeof model?.profile!=='function')throw Error('ALM_BFF_BROWSER_UNSUPPORTED');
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
  if(next!==owner){clear();owner=next;}
  if(next){if(!C.uuid(body.authAttemptId))throw Error('ALM_BFF_RESPONSE');attempt=body.authAttemptId;}
  else clear();
  return body;
 }
 const mfa=body=>({available:true,enabled:body.mfaEnabled===true,required:body.mfaRequired===true,locked:body.locked===true,currentLevel:body.assurance||'aal1',factors:body.factors||[],backupReady:(body.factors||[]).length>=2,attemptId:body.authAttemptId});
 async function auth(action,input={},expected=null){return checked(await transport.call(action,input,expected));}
 async function statusOnly(){return observe(await auth('status'));}
 function requireAttempt(){if(!attempt||!owner)throw Error('SESSION_EXPIRED');return attempt;}
 async function community(action,input={}){
  const expected=requireAttempt(),currentOwner=owner;
  const result=checked(await transport.community(action,input,expected));
  if(result.user?.id!==currentOwner||result.authAttemptId!==expected){clear();throw Error('SESSION_EXPIRED');}
  if(!Object.hasOwn(result,'communityData'))throw Error('ALM_BFF_RESPONSE');
  return result.communityData;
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
   const dash=connected?await community('dashboard'):null,own=dash?ownWithDrafts(dash.own):blank();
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
   const result=await community('saveProfile',{profile:model.profile(input)});
   draft=model.profile(result.profile);return ownWithDrafts(result);
  }
  if(endpoint==='favorite'){
   const own=lastOwn||await community('own'),id=Number(input.malId);
   if(!own.items.some(i=>i.mal_id===id))throw Error('ALM_COMMUNITY_ANIME');
   favorites.set(id,input.value===true);return ownWithDrafts(own);
  }
  if(endpoint==='publish'){
   const own=lastOwn||await community('own');
   const reply=await community('publish',{profile:model.profile(draft||own.profile),favorites:[...favorites].map(([malId,value])=>({malId,value}))});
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
   if(match[1]==='profiles'&&!match[3]&&method==='GET')return community('friendProfile',{id});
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
