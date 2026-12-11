'use strict';
// Server-only lifecycle. The provider adapter must authenticate with verified
// Supabase Auth identity and enforce ALM's existing session/MFA RPC policy.
// This module is not a request router and accepts no untrusted provider object.
const B=require('./session-security.cjs');
const {randomUUID}=require('node:crypto');
const S=require('../../public/community-security');
const Sensitive=require('./sensitive-input.cjs');
const Community=require('./community-contract.cjs');
const RECOVERY_MS=10*60000,REFRESH_MARGIN_MS=60000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=code=>{throw Error(code);};
function credentials(value){
 if(!value||typeof value.userId!=='string'||!UUID.test(value.userId)||typeof value.providerSessionId!=='string'||!UUID.test(value.providerSessionId))fail('ALM_BFF_PROVIDER_IDENTITY');
 const {userId,providerSessionId,accessToken,refreshToken,accessExpiresAt}=value;
 for(const token of [accessToken,refreshToken])if(typeof token!=='string'||!token||Buffer.byteLength(token)>16384||/[\x00-\x20\x7f]/.test(token))fail('ALM_BFF_PROVIDER_IDENTITY');
 if(!Number.isSafeInteger(accessExpiresAt)||accessExpiresAt<1)fail('ALM_BFF_PROVIDER_IDENTITY');
 return {userId,providerSessionId,accessToken,refreshToken,accessExpiresAt};
}
function verified(value,record){
 if(value?.active!==true||value.userId!==record.userId||value.providerSessionId!==record.providerSessionId||!['aal1','aal2'].includes(value.assurance)||typeof value.mfaRequired!=='boolean'||typeof value.locked!=='boolean')fail('ALM_BFF_PROVIDER_IDENTITY');
 if(!Array.isArray(value.factors)||value.factors.length>10)fail('ALM_BFF_PROVIDER_IDENTITY');
 const seen=new Set(),factors=value.factors.map(f=>{
  if(!f||typeof f.id!=='string'||!UUID.test(f.id)||seen.has(f.id)||typeof f.name!=='string'||f.name.length>80||f.type!=='totp')fail('ALM_BFF_PROVIDER_IDENTITY');
  seen.add(f.id);return {id:f.id,name:f.name,type:'totp'};
 });
 return {assurance:value.assurance,mfaRequired:value.mfaRequired,locked:value.locked,factors,enabled:typeof value.enabled==='boolean'?value.enabled:value.mfaRequired||value.locked||factors.length>0};
}
function deadline(record){return Math.min(record.absoluteExpiresAt,record.lastSeenAt+B.IDLE_MS);}
function body(record,proof){
 return {connected:record.purpose==='normal'&&!proof.mfaRequired&&!proof.locked,user:{id:record.userId},mfaRequired:proof.mfaRequired,locked:proof.locked,recovery:record.purpose==='recovery',assurance:proof.assurance,mfaEnabled:proof.enabled,...(record.attemptId?{authAttemptId:record.attemptId}:{}),factors:record.purpose==='normal'||proof.mfaRequired?proof.factors:[],...(record.pendingEnrollment?{pendingEnrollment:record.pendingEnrollment}:{})};
}
function createSessionLifecycle({store,vault,provider,csrfKey,now=Date.now,timeoutMs=10000}){
 if(!Buffer.isBuffer(csrfKey)||csrfKey.length!==32||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000||typeof now!=='function'||!['insert','acquire','commit','rotate','revoke','abandon','discardUnavailable'].every(k=>typeof store?.[k]==='function')||!['seal','open'].every(k=>typeof vault?.[k]==='function')||!['validate','refresh','verifyMfa','changeRecoveredPassword','revoke'].every(k=>typeof provider?.[k]==='function'))fail('ALM_BFF_LIFECYCLE_CONFIG');
 const csrfSecret=Buffer.from(csrfKey);
 async function bounded(action){
  const controller=new AbortController();let timer;
  try{
   return await Promise.race([Promise.resolve().then(()=>action(controller.signal)),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('ALM_BFF_PROVIDER_TIMEOUT'));},timeoutMs);})]);
  }finally{clearTimeout(timer);controller.abort();}
 }
 function response(id,record,proof,setCookie=false){
  const headers=B.noStoreHeaders();
  if(setCookie)headers['Set-Cookie']=B.cookie(id,Math.min(B.MAX_COOKIE_AGE,Math.ceil((record.absoluteExpiresAt-now())/1000)));
  return {headers,body:{...body(record,proof),csrfToken:B.csrfToken(id,csrfSecret)}};
 }
 async function establish(serverAuthResult,{purpose='normal'}={}){
  // The caller must complete pre-login CSRF, captcha and the chosen verified
  // login/recovery flow before calling this method. Never accept browser JWTs.
  if(!['normal','recovery'].includes(purpose))fail('ALM_BFF_LIFECYCLE_INPUT');
  const tokens=credentials(serverAuthResult);
  let proof;
  try{proof=verified(await bounded(signal=>provider.validate(tokens,{signal})),tokens);}catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
  const time=now(),id=B.newSessionId(),record={schema:1,...tokens,attemptId:randomUUID(),createdAt:time,lastSeenAt:time,absoluteExpiresAt:time+(purpose==='recovery'?RECOVERY_MS:B.MAX_AGE_MS),assurance:proof.assurance,purpose};
  if(record.accessExpiresAt<=time)fail('ALM_BFF_AUTH_UNAVAILABLE');
  if(!await store.insert(id,vault.seal(id,record),record.absoluteExpiresAt,deadline(record)))fail('ALM_BFF_SESSION_UNAVAILABLE');
  return response(id,record,proof,true);
 }
 async function runSession(id,mfaInput=null,recoveryPassword=null,communityRequest=null,expectedAttempt=null){
  const lease=await store.acquire(id);
  // Missing, busy and old rotated IDs all fail without clearing a possibly
  // newer browser cookie. The HTTP adapter must handle retry/login safely.
  if(!lease)fail('ALM_BFF_SESSION_UNAVAILABLE');
  try{
   const opened=vault.open(id,lease.sealed),original=opened.record;
   if(original.absoluteExpiresAt!==lease.absoluteUntil||deadline(original)!==lease.idleUntil)fail('ALM_BFF_RECORD');
   let record={...original},mfaAccepted=false,recoveryResult=null,recoveryDenied=null,communityResult=null,contextChanged=false;
   const proof=await bounded(async signal=>{
    if(record.accessExpiresAt<=now()+REFRESH_MARGIN_MS){
     const updated=credentials(await provider.refresh(record,{signal}));
     if(updated.userId!==record.userId||updated.providerSessionId!==record.providerSessionId||updated.accessExpiresAt<=now())fail('ALM_BFF_PROVIDER_IDENTITY');
     record={...record,...updated};
    }
    let result=verified(await provider.validate(record,{signal}),record);
    if(expectedAttempt!==null&&record.attemptId!==expectedAttempt){contextChanged=true;return result;}
    if(mfaInput&&result.mfaRequired&&!result.locked&&result.factors.some(f=>f.id===mfaInput.factorId)){
     const changed=await provider.verifyMfa(record,mfaInput,{signal});
     if(changed!==null){
      const updated=credentials(changed);
      if(updated.userId!==record.userId||updated.providerSessionId!==record.providerSessionId||updated.accessExpiresAt<=now())fail('ALM_BFF_PROVIDER_IDENTITY');
      record={...record,...updated};
      result=verified(await provider.validate(record,{signal}),record);
      if(result.assurance!=='aal2'||result.mfaRequired||result.locked)fail('ALM_BFF_PROVIDER_IDENTITY');
      mfaAccepted=true;
     }
    }
    if(signal.aborted||record.accessExpiresAt<=now())fail('ALM_BFF_PROVIDER_TIMEOUT');
    if(recoveryPassword!==null){
     if(record.purpose!=='recovery')recoveryDenied='ALM_BFF_RECOVERY_REQUIRED';
     else if(result.mfaRequired||result.locked)recoveryDenied='ALM_BFF_MFA_REQUIRED';
     else{
      // Consume the fenced recovery record before the external mutation.
      // An ambiguous provider result must never allow a password-reset replay.
      if(!await store.abandon(id,lease)||signal.aborted)fail('ALM_BFF_SESSION_UNAVAILABLE');
      const changed=await provider.changeRecoveredPassword(record,recoveryPassword,{signal});
      if(changed?.passwordChanged!==true||typeof changed.providerRevoked!=='boolean')fail('ALM_BFF_PROVIDER_IDENTITY');
      recoveryResult={passwordChanged:true,providerRevoked:changed.providerRevoked};
     }
    }
    if(communityRequest){
     if(record.purpose!=='normal'||result.mfaRequired||result.locked)communityResult={ok:false,code:'ALM_BFF_REAUTH_REQUIRED'};
     else{
      communityResult=await provider.communityAction(record,communityRequest.operation,communityRequest.input,{signal});
      if(!communityResult||typeof communityResult.ok!=='boolean'||signal.aborted)fail('ALM_BFF_PROVIDER_IDENTITY');
      result=verified(await provider.validate(record,{signal}),record);
      if(result.mfaRequired||result.locked)communityResult={ok:false,code:'ALM_BFF_REAUTH_REQUIRED'};
     }
    }
    return result;
   });
   if(recoveryResult)return {headers:{...B.noStoreHeaders(),'Set-Cookie':B.clearCookie()},body:{ok:true,connected:false,...recoveryResult}};
   record.lastSeenAt=now();record.assurance=proof.assurance;
   const rotate=mfaAccepted||original.assurance!==record.assurance,nextId=rotate?B.newSessionId():id;
   const encrypted=vault.seal(nextId,record),idle=deadline(record);
   const saved=rotate?await store.rotate(id,lease,nextId,encrypted,idle):await store.commit(id,lease,encrypted,idle);
   if(!saved)fail('ALM_BFF_SESSION_UNAVAILABLE');
   const reply=response(nextId,record,proof,rotate);
   if(contextChanged){Object.assign(reply.body,{ok:false,code:'ALM_BFF_SESSION_CHANGED'});return reply;}
   if(mfaInput)reply.body.mfaAccepted=mfaAccepted;
   if(recoveryDenied)Object.assign(reply.body,{ok:false,code:recoveryDenied});
   if(communityRequest){if(communityResult.ok){reply.body.communityData=communityResult.data;}else Object.assign(reply.body,{ok:false,code:communityResult.code});}
   return reply;
  }catch{
   // A timed-out/ambiguous refresh must not be retried from an old token.
   // Fencing prevents removal of another worker's replacement session.
   try{await store.abandon(id,lease);}catch{}
   fail('ALM_BFF_SESSION_UNAVAILABLE');
  }
 }
 function status(id){return runSession(id);}
 function communityAction(id,operation,input,expectedAttempt=null){
  Community.validate(operation,input);
  if(typeof provider.communityAction!=='function')fail('ALM_BFF_LIFECYCLE_CONFIG');
  return runSession(id,null,null,{operation,input},expectedAttempt);
 }
 async function verifyMfa(id,input,expectedAttempt=null){
  if(!input||typeof input.factorId!=='string'||!UUID.test(input.factorId)||typeof input.code!=='string'||!/^\d{6}$/.test(input.code))fail('ALM_BFF_LIFECYCLE_INPUT');
  return runSession(id,{factorId:input.factorId,code:input.code},null,null,expectedAttempt);
 }
 async function finishRecovery(id,password,expectedAttempt=null){
  if(typeof password!=='string'||!S.password(password))fail('ALM_BFF_LIFECYCLE_INPUT');
  return runSession(id,null,password,null,expectedAttempt);
 }
 async function sensitiveAction(id,operation,input,expectedAttempt=null){
  const args=operation==='sensitive'?Sensitive.sensitiveInput(input):Sensitive.pendingInput(operation,input);
  if(typeof provider.sensitiveAction!=='function')fail('ALM_BFF_LIFECYCLE_CONFIG');
  const lease=await store.acquire(id);
  if(!lease)fail('ALM_BFF_SESSION_UNAVAILABLE');
  try{
   const original=vault.open(id,lease.sealed).record;
   if(original.absoluteExpiresAt!==lease.absoluteUntil||deadline(original)!==lease.idleUntil)fail('ALM_BFF_RECORD');
   let record={...original},denied=null,out=null;
   const proof=await bounded(async signal=>{
    if(record.accessExpiresAt<=now()+REFRESH_MARGIN_MS){
     const updated=credentials(await provider.refresh(record,{signal}));
     if(updated.userId!==record.userId||updated.providerSessionId!==record.providerSessionId||updated.accessExpiresAt<=now())fail('ALM_BFF_PROVIDER_IDENTITY');
     record={...record,...updated};
    }
    const before=verified(await provider.validate(record,{signal}),record);
    if(expectedAttempt!==null&&record.attemptId!==expectedAttempt)denied='ALM_BFF_SESSION_CHANGED';
    else if(record.purpose!=='normal'||before.mfaRequired||before.locked)denied='ALM_BFF_REAUTH_REQUIRED';
    else if(operation==='sensitive'&&record.pendingEnrollment)denied='ALM_BFF_ENROLLMENT_PENDING';
    else if(operation!=='sensitive'&&(!record.pendingEnrollment||record.pendingEnrollment.factorId!==args.factorId||(operation==='verifyEnrollment'&&record.pendingEnrollment.expiresAt<=now())))denied='ALM_BFF_REAUTH_REQUIRED';
    if(denied)return before;
    out=await provider.sensitiveAction(record,operation,args,{signal});
    if(signal.aborted)fail('ALM_BFF_PROVIDER_TIMEOUT');
    if(operation==='sensitive'&&args.action==='delete'){
     if(out?.deleted!==true)fail('ALM_BFF_PROVIDER_IDENTITY');
     return before;
    }
    const tokens=credentials(out?.tokens);
    if(tokens.userId!==record.userId||tokens.accessExpiresAt<=now()||(operation==='sensitive')===(tokens.providerSessionId===record.providerSessionId)||typeof out.accepted!=='boolean')fail('ALM_BFF_PROVIDER_IDENTITY');
    record={...record,...tokens,...(operation==='sensitive'?{attemptId:randomUUID()}:{})};
    if(operation==='sensitive'&&args.action==='mfa-enroll'){
     if(!out.accepted)fail('ALM_BFF_PROVIDER_IDENTITY');
     const setup=Sensitive.enrollment(out.setup);
     record.pendingEnrollment={factorId:setup.id,expiresAt:Math.min(now()+Sensitive.ENROLL_MS,record.absoluteExpiresAt)};
     out={accepted:true,setup};
    }else{
     if(out.setup!==null)fail('ALM_BFF_PROVIDER_IDENTITY');
     if(operation==='verifyEnrollment'&&out.accepted||operation==='cancelEnrollment')delete record.pendingEnrollment;
     out={accepted:out.accepted};
    }
    const after=verified(await provider.validate(record,{signal}),record);
    if(after.mfaRequired||after.locked||(operation==='verifyEnrollment'&&out.accepted&&(after.assurance!=='aal2'||!after.factors.some(f=>f.id===args.factorId))))fail('ALM_BFF_PROVIDER_IDENTITY');
    return after;
   });
   if(out?.deleted===true){
    if(!await store.abandon(id,lease))fail('ALM_BFF_SESSION_UNAVAILABLE');
    return {headers:{...B.noStoreHeaders(),'Set-Cookie':B.clearCookie()},body:{ok:true,connected:false,accountDeleted:true}};
   }
   record.lastSeenAt=now();record.assurance=proof.assurance;
   const rotate=original.providerSessionId!==record.providerSessionId||original.assurance!==record.assurance||(!denied&&operation==='verifyEnrollment'&&out.accepted);
   const next=rotate?B.newSessionId():id,sealed=vault.seal(next,record);
   const saved=rotate?await store.rotate(id,lease,next,sealed,deadline(record)):await store.commit(id,lease,sealed,deadline(record));
   if(!saved)fail('ALM_BFF_SESSION_UNAVAILABLE');
   const reply=response(next,record,proof,rotate);
   if(denied)Object.assign(reply.body,{ok:false,code:denied});
   else{
    reply.body.sensitiveAccepted=out.accepted;
    if(out.setup)reply.body.enrollment={...out.setup,expiresAt:record.pendingEnrollment.expiresAt};
   }
   return reply;
  }catch{
   try{await store.abandon(id,lease);}catch{}
   fail('ALM_BFF_SESSION_UNAVAILABLE');
  }
 }
 async function resetSession(id){
  // This is an explicit re-login action, not an automatic response to
  // a failed status check. The cooperating browser must hold its
  // origin-wide auth lock from bootstrap through response consumption.
  if(!await store.discardUnavailable(id))fail('ALM_BFF_SESSION_UNAVAILABLE');
  return {headers:{...B.noStoreHeaders(),'Set-Cookie':[B.clearCookie(),B.clearPreauthCookie()]},body:{ok:true,reset:true,loginRequired:true}};
 }
 async function logout(id,expectedAttempt=null,cancel=false){
  // Route caller must check exact Origin and session-bound CSRF first.
  // Local deletion must succeed before returning a clear-cookie response.
  const lease=await store.acquire(id);
  // A concurrent assurance rotation could otherwise move the record to a
  // new cookie between our unsuccessful acquire and deletion of the old ID.
  // Never send a clear-cookie success for a busy or replaced identifier.
  if(!lease)fail('ALM_BFF_SESSION_UNAVAILABLE');
  let record=null;
  try{record=vault.open(id,lease.sealed).record;}catch{}
  if(expectedAttempt!==null&&record?.attemptId!==expectedAttempt){
   if(!await store.commit(id,lease,lease.sealed,lease.idleUntil))fail('ALM_BFF_SESSION_UNAVAILABLE');
   return {headers:B.noStoreHeaders(),body:cancel?{ok:true,cancelled:false}:{ok:false,code:'ALM_BFF_SESSION_CHANGED'}};
  }
  if(!await store.abandon(id,lease))fail('ALM_BFF_SESSION_UNAVAILABLE');
  let providerRevoked=false;
  if(record)try{providerRevoked=await bounded(signal=>provider.revoke(record,{signal}))===true;}catch{}
  return {headers:{...B.noStoreHeaders(),'Set-Cookie':B.clearCookie()},body:{ok:true,localRevoked:true,providerRevoked,...(cancel?{cancelled:true}:{})}};
 }
 return Object.freeze({establish,status,verifyMfa,finishRecovery,sensitiveAction,communityAction,resetSession,logout});
}
module.exports={createSessionLifecycle};
