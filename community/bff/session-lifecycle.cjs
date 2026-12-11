'use strict';
// Server-only lifecycle. The provider adapter must authenticate with verified
// Supabase Auth identity and enforce ALM's existing session/MFA RPC policy.
// This module is not a request router and accepts no untrusted provider object.
const B=require('./session-security.cjs');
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
 return {assurance:value.assurance,mfaRequired:value.mfaRequired,locked:value.locked};
}
function deadline(record){return Math.min(record.absoluteExpiresAt,record.lastSeenAt+B.IDLE_MS);}
function body(record,proof){
 return {connected:record.purpose==='normal'&&!proof.mfaRequired&&!proof.locked,user:{id:record.userId},mfaRequired:proof.mfaRequired,locked:proof.locked,recovery:record.purpose==='recovery',assurance:proof.assurance};
}
function createSessionLifecycle({store,vault,provider,csrfKey,now=Date.now,timeoutMs=10000}){
 if(!Buffer.isBuffer(csrfKey)||csrfKey.length!==32||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000||typeof now!=='function'||!['insert','acquire','commit','rotate','revoke','abandon'].every(k=>typeof store?.[k]==='function')||!['seal','open'].every(k=>typeof vault?.[k]==='function')||!['validate','refresh','revoke'].every(k=>typeof provider?.[k]==='function'))fail('ALM_BFF_LIFECYCLE_CONFIG');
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
  const time=now(),id=B.newSessionId(),record={schema:1,...tokens,createdAt:time,lastSeenAt:time,absoluteExpiresAt:time+(purpose==='recovery'?RECOVERY_MS:B.MAX_AGE_MS),assurance:proof.assurance,purpose};
  if(record.accessExpiresAt<=time)fail('ALM_BFF_AUTH_UNAVAILABLE');
  if(!await store.insert(id,vault.seal(id,record),record.absoluteExpiresAt,deadline(record)))fail('ALM_BFF_SESSION_UNAVAILABLE');
  return response(id,record,proof,true);
 }
 async function status(id){
  const lease=await store.acquire(id);
  // Missing, busy and old rotated IDs all fail without clearing a possibly
  // newer browser cookie. The HTTP adapter must handle retry/login safely.
  if(!lease)fail('ALM_BFF_SESSION_UNAVAILABLE');
  try{
   const opened=vault.open(id,lease.sealed),original=opened.record;
   if(original.absoluteExpiresAt!==lease.absoluteUntil||deadline(original)!==lease.idleUntil)fail('ALM_BFF_RECORD');
   let record={...original};
   const proof=await bounded(async signal=>{
    if(record.accessExpiresAt<=now()+REFRESH_MARGIN_MS){
     const updated=credentials(await provider.refresh(record,{signal}));
     if(updated.userId!==record.userId||updated.providerSessionId!==record.providerSessionId||updated.accessExpiresAt<=now())fail('ALM_BFF_PROVIDER_IDENTITY');
     record={...record,...updated};
    }
    const result=verified(await provider.validate(record,{signal}),record);
    if(signal.aborted||record.accessExpiresAt<=now())fail('ALM_BFF_PROVIDER_TIMEOUT');
    return result;
   });
   record.lastSeenAt=now();record.assurance=proof.assurance;
   const rotate=original.assurance!==record.assurance,nextId=rotate?B.newSessionId():id;
   const encrypted=vault.seal(nextId,record),idle=deadline(record);
   const saved=rotate?await store.rotate(id,lease,nextId,encrypted,idle):await store.commit(id,lease,encrypted,idle);
   if(!saved)fail('ALM_BFF_SESSION_UNAVAILABLE');
   return response(nextId,record,proof,rotate);
  }catch{
   // A timed-out/ambiguous refresh must not be retried from an old token.
   // Fencing prevents removal of another worker's replacement session.
   try{await store.abandon(id,lease);}catch{}
   fail('ALM_BFF_SESSION_UNAVAILABLE');
  }
 }
 async function logout(id){
  // Route caller must check exact Origin and session-bound CSRF first.
  // Local deletion must succeed before returning a clear-cookie response.
  const lease=await store.acquire(id);
  // A concurrent assurance rotation could otherwise move the record to a
  // new cookie between our unsuccessful acquire and deletion of the old ID.
  // Never send a clear-cookie success for a busy or replaced identifier.
  if(!lease)fail('ALM_BFF_SESSION_UNAVAILABLE');
  let record=null;
  try{record=vault.open(id,lease.sealed).record;}catch{}
  if(!await store.abandon(id,lease))fail('ALM_BFF_SESSION_UNAVAILABLE');
  let providerRevoked=false;
  if(record)try{providerRevoked=await bounded(signal=>provider.revoke(record,{signal}))===true;}catch{}
  return {headers:{...B.noStoreHeaders(),'Set-Cookie':B.clearCookie()},body:{ok:true,localRevoked:true,providerRevoked}};
 }
 return Object.freeze({establish,status,logout});
}
module.exports={createSessionLifecycle};
