'use strict';
// Browser-side transport candidate. NOT imported by the deployed bundle.
// All cookie-changing calls from cooperating tabs must use this lock,
// including bootstrap, MFA, recovery, logout and the explicit stale reset.
const Community=require('./community-contract.cjs');
const LOCK='alm-bff-auth-v1';
const ROUTES=Object.freeze({
 login:'/login',signup:'/signup',resendSignup:'/signup/resend',confirmSignup:'/signup/confirm',
 requestRecovery:'/recovery/request',verifyRecovery:'/recovery/verify',
 status:'/status',verifyMfa:'/mfa/verify',finishRecovery:'/recovery/password',
 resetSession:'/session/reset',logout:'/logout',sensitive:'/sensitive',verifyEnrollment:'/mfa/enrollment/verify',cancelEnrollment:'/mfa/enrollment/cancel',cancelLogin:'/mfa/cancel'
});
const PUBLIC_ACTIONS=new Set(['login','signup','resendSignup','confirmSignup','requestRecovery','verifyRecovery']);
const fail=code=>{throw Error(code);};
const csrfValid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
async function boundedResponse(response,max){
 // Count decoded transport bytes before JSON parsing. The fallback handles
 // synthetic responses in offline tests; native browsers expose a reader.
 if(response.body?.getReader&&typeof TextDecoder==='function'){
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,parts=[];
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    bytes+=value.byteLength;
    if(bytes>max)fail('ALM_BFF_RESPONSE');
    parts.push(decoder.decode(value,{stream:true}));
   }
   parts.push(decoder.decode());
   return parts.join('');
  }catch{try{await reader.cancel();}catch{}fail('ALM_BFF_RESPONSE');}
  finally{reader.releaseLock();}
 }
 const raw=await response.text();
 if(new Blob([raw]).size>max)fail('ALM_BFF_RESPONSE');
 return raw;
}
function createBrowserAuthTransport({locks,fetchImpl}){
 if(typeof locks?.request!=='function'||typeof fetchImpl!=='function')fail('ALM_BFF_BROWSER_UNSUPPORTED');
 async function post(route,body,csrf,attempt=null){
  const headers={'Content-Type':'application/json','Accept':'application/json'};
  if(csrf!==undefined)headers['X-ALM-CSRF']=csrf;
  if(attempt!==null){if(!Community.uuid(attempt))fail('ALM_BFF_BROWSER_INPUT');headers['X-ALM-Attempt']=attempt;}
  const response=await fetchImpl('/api/bff'+route,{
   method:'POST',headers,body:JSON.stringify(body),credentials:'same-origin',mode:'same-origin',
   cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'
  });
  if(!Number.isInteger(response?.status)||response.status<200||response.status>599||!/^application\/json(?:\s*;|$)/i.test(response.headers?.get('content-type')||''))fail('ALM_BFF_RESPONSE');
  const raw=await boundedResponse(response,route.startsWith('/community/')?Community.MAX_RESPONSE:65536);
  let value;
  try{value=JSON.parse(raw);}catch{fail('ALM_BFF_RESPONSE');}
  if(!value||Object.getPrototypeOf(value)!==Object.prototype)fail('ALM_BFF_RESPONSE');
  // No bearer tokens, cookie identifiers or arbitrary provider responses
  // belong in the public transport contract.
  const allowed=new Set(['ok','code','accepted','confirmed','loginRequired','hasSession','csrfToken','connected','user','mfaRequired','locked','recovery','assurance','factors','mfaAccepted','passwordChanged','providerRevoked','localRevoked','reset','sensitiveAccepted','accountDeleted','pendingEnrollment','enrollment','communityData','authAttemptId','mfaEnabled','cancelled']);
  if(Object.hasOwn(value,'communityData')&&!route.startsWith('/community/'))fail('ALM_BFF_RESPONSE');
  if(Object.keys(value).some(k=>!allowed.has(k)))fail('ALM_BFF_RESPONSE');
  if(value.user!==undefined&&(!value.user||Object.keys(value.user).length!==1||typeof value.user.id!=='string'))fail('ALM_BFF_RESPONSE');
  if(value.factors!==undefined&&(!Array.isArray(value.factors)||value.factors.length>10||value.factors.some(f=>!f||Object.keys(f).length!==3||typeof f.id!=='string'||typeof f.name!=='string'||f.type!=='totp')))fail('ALM_BFF_RESPONSE');
  const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
  if(value.pendingEnrollment!==undefined&&(!value.pendingEnrollment||Object.keys(value.pendingEnrollment).length!==2||!uuid(value.pendingEnrollment.factorId)||!Number.isSafeInteger(value.pendingEnrollment.expiresAt)))fail('ALM_BFF_RESPONSE');
  if(value.enrollment!==undefined){
   const e=value.enrollment;
   if(route!=='/sensitive'||!e||Object.keys(e).length!==4||!uuid(e.id)||typeof e.secret!=='string'||!/^[A-Z2-7]{16,256}$/i.test(e.secret)||typeof e.uri!=='string'||!e.uri.startsWith('otpauth://totp/')||e.uri.length>2048||!Number.isSafeInteger(e.expiresAt))fail('ALM_BFF_RESPONSE');
  }
  const {csrfToken,...publicBody}=value;
  return {status:response.status,body:publicBody,csrfToken};
 }
 async function request(action,body={},operation=null,attempt=null){
  if(!body||Object.getPrototypeOf(body)!==Object.prototype||(!operation&&(typeof action!=='string'||!Object.hasOwn(ROUTES,action))))fail('ALM_BFF_BROWSER_INPUT');
  if(operation)Community.validate(operation,body);
  // No per-tab fallback, lock stealing, auto-retry, or request replay.
  // Read the current cookie-bound CSRF only after acquiring the lock.
  return locks.request(LOCK,{mode:'exclusive'},async lock=>{
   if(!lock)fail('ALM_BFF_BROWSER_UNSUPPORTED');
   const bootstrap=await post('/bootstrap',{});
   if(bootstrap.status!==200)return {status:bootstrap.status,body:bootstrap.body};
   if(typeof bootstrap.body.hasSession!=='boolean'||!csrfValid(bootstrap.csrfToken))fail('ALM_BFF_RESPONSE');
   if(PUBLIC_ACTIONS.has(action)&&bootstrap.body.hasSession)return {status:409,body:{ok:false,code:'ALM_BFF_SESSION_PRESENT'}};
   if(!PUBLIC_ACTIONS.has(action)&&!bootstrap.body.hasSession){
    if(action==='status')return {status:200,body:{connected:false,loginRequired:true}};
    return {status:401,body:{ok:false,code:'ALM_BFF_LOGIN_REQUIRED'}};
   }
   const result=await post(operation?'/community/'+operation:ROUTES[action],body,bootstrap.csrfToken,attempt);
   // Consume response while locked. The browser handles HttpOnly cookies.
   // Return no CSRF token to callers; refresh it for the next operation.
   return {status:result.status,body:result.body};
  });
 }
 // One bootstrap per logical read, not per page. Keep the existing
 // origin-wide lock until all responses are consumed. Each page still
 // passes the CSRF/attempt/MFA/session checks and the shared read quota.
 // No CSRF token is retained after the lock or returned to the adapter.
 async function withCommunityReads(attempt,fn){
  if(!Community.uuid(attempt)||typeof fn!=='function')fail('ALM_BFF_BROWSER_INPUT');
  return locks.request(LOCK,{mode:'exclusive'},async lock=>{
   if(!lock)fail('ALM_BFF_BROWSER_UNSUPPORTED');
   const bootstrap=await post('/bootstrap',{});
   if(bootstrap.status!==200)fail(bootstrap.body.code||'ALM_BFF_UNAVAILABLE');
   if(typeof bootstrap.body.hasSession!=='boolean'||!csrfValid(bootstrap.csrfToken))fail('ALM_BFF_RESPONSE');
   if(!bootstrap.body.hasSession)fail('ALM_BFF_LOGIN_REQUIRED');
   let csrf=bootstrap.csrfToken,active=true,busy=false,calls=0;
   const send=async(operation,body={})=>{
    if(!active||busy||!Community.READS.includes(operation)||++calls>Community.MAX_READ_CALLS)fail('ALM_BFF_BROWSER_INPUT');
    Community.validate(operation,body);busy=true;
    try{
     const result=await post('/community/'+operation,body,csrf,attempt);
     if(result.status===200&&result.body.ok!==false){
      if(!csrfValid(result.csrfToken))fail('ALM_BFF_RESPONSE');
      csrf=result.csrfToken;
     }else active=false;
     return {status:result.status,body:result.body};
    }catch(error){active=false;throw error;}
    finally{busy=false;}
   };
   try{return await fn(send);}finally{active=false;csrf=null;}
  });
 }
 return Object.freeze({withCommunityReads,call:(action,body,attempt=null)=>request(action,body,null,attempt),community:(operation,body={},attempt=null)=>request(null,body,operation,attempt)});
}
module.exports={createBrowserAuthTransport};
