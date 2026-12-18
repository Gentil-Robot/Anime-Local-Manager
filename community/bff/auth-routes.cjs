'use strict';
// Offline router, deliberately not mounted in Vercel. Only exact auth
// operations are accepted. No caller-supplied URLs, RPC names, or tokens.
const B=require('./session-security.cjs');
const S=require('../../public/community-security');
const R=require('./registration-input.cjs');
const Sensitive=require('./sensitive-input.cjs');
const Community=require('./community-contract.cjs');
const MAX_BODY=16*1024;
const ROUTES=Object.freeze({'/bootstrap':'bootstrap','/login':'login','/status':'status','/logout':'logout','/mfa/verify':'verifyMfa','/recovery/request':'requestRecovery','/recovery/verify':'verifyRecovery','/recovery/password':'finishRecovery','/signup':'signup','/signup/resend':'resendSignup','/signup/confirm':'confirmSignup','/session/reset':'resetSession','/sensitive':'sensitive','/mfa/enrollment/verify':'verifyEnrollment','/mfa/enrollment/cancel':'cancelEnrollment','/mfa/cancel':'cancelLogin'});
const reject=(status,code)=>({status,headers:B.noStoreHeaders(),body:{ok:false,code}});
function parseBody(req,keys,maxBody=MAX_BODY){
 if(!Buffer.isBuffer(req.rawBody)||req.rawBody.length<2||req.rawBody.length>maxBody)throw Error('ALM_BFF_BODY');
 const length=req.headers?.['content-length'];
 if(length!==undefined&&(typeof length!=='string'||!/^\d+$/.test(length)||Number(length)!==req.rawBody.length))throw Error('ALM_BFF_BODY');
 let value;
 try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(req.rawBody));}catch{throw Error('ALM_BFF_BODY');}
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))throw Error('ALM_BFF_BODY');
 return value;
}
function createAuthRoutes({origin,csrfKey,preauth,provider,lifecycle}){
 if(typeof origin!=='string'||!Buffer.isBuffer(csrfKey)||csrfKey.length!==32||!['issue','consume','allow'].every(k=>typeof preauth?.[k]==='function')||!['login','signup','resendSignup','confirmSignup','requestRecovery','verifyRecovery','revoke'].every(k=>typeof provider?.[k]==='function')||!['establish','status','verifyMfa','finishRecovery','sensitiveAction','communityAction','resetSession','logout'].every(k=>typeof lifecycle?.[k]==='function'))throw Error('ALM_BFF_ROUTE_CONFIG');
 const csrfSecret=Buffer.from(csrfKey);
 function ok(response){return {status:200,...response};}
 async function handle(req,context){
  // context is produced by trusted server ingress, never by request JSON.
  if(!req||typeof req.path!=='string'||(!Object.hasOwn(ROUTES,req.path)&&!Object.hasOwn(Community.ROUTES,req.path)))return reject(404,'ALM_BFF_ROUTE');
  const operation=Object.hasOwn(Community.ROUTES,req.path)?Community.ROUTES[req.path]:null;
  const action=operation?(Community.READS.includes(operation)?'communityRead':'communityWrite'):ROUTES[req.path];
  try{B.assertSameOriginJson(req,origin);}catch{return reject(403,'ALM_BFF_REQUEST');}
  let body,id,nonce;
  try{
   const fields={login:['email','password','captchaToken'],verifyMfa:['factorId','code'],requestRecovery:['email','captchaToken'],verifyRecovery:['tokenHash'],finishRecovery:['password'],signup:['email','password','captchaToken','birthDate','ageAttested','charterAccepted','charterVersion'],resendSignup:['email','captchaToken'],confirmSignup:['tokenHash'],sensitive:['action','target','password','captchaToken','factorId','code','name','confirm'],verifyEnrollment:['factorId','code'],cancelEnrollment:['factorId'],cancelLogin:['attemptId']};
   body=parseBody(req,operation?Community.FIELDS[operation]:fields[action]||[],operation?Community.MAX_REQUEST:MAX_BODY);
   if(operation)Community.validate(operation,body);
   if(action==='cancelLogin'&&!Community.uuid(body.attemptId))return reject(400,'ALM_BFF_REQUEST');
   if(operation==='libraryPage'&&!Community.uuid(req.headers['x-alm-attempt']))return reject(400,'ALM_BFF_REQUEST');
   if(req.headers['x-alm-attempt']!==undefined&&!Community.uuid(req.headers['x-alm-attempt']))return reject(400,'ALM_BFF_REQUEST');
   if(action==='sensitive')Sensitive.sensitiveInput(body);
   if(['verifyEnrollment','cancelEnrollment'].includes(action))Sensitive.pendingInput(action,body);
   if(action==='signup')R.registration(body);
   if(action==='resendSignup')R.emailCaptcha(body);
   if(action==='login'&&(typeof body.password!=='string'||!body.password||body.password.length>128))return reject(400,'ALM_BFF_REQUEST');
   if(['login','requestRecovery'].includes(action)&&(!S.email(body.email)||typeof body.captchaToken!=='string'||!body.captchaToken||body.captchaToken.length>2048))return reject(400,'ALM_BFF_REQUEST');
   if(['verifyRecovery','confirmSignup'].includes(action)&&(typeof body.tokenHash!=='string'||!/^[A-Za-z0-9_-]{20,256}$/.test(body.tokenHash)))return reject(400,'ALM_BFF_REQUEST');
   if(action==='finishRecovery'&&(typeof body.password!=='string'||!S.password(body.password)))return reject(400,'ALM_BFF_REQUEST');
   if(action==='verifyMfa'&&(typeof body.factorId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.factorId)||typeof body.code!=='string'||!/^\d{6}$/.test(body.code)))return reject(400,'ALM_BFF_REQUEST');
   id=B.readSessionCookie(req.headers.cookie);
   nonce=B.readPreauthCookie(req.headers.cookie);
  }catch{return reject(400,'ALM_BFF_REQUEST');}
  try{
   if(!await preauth.allow(action,context?.clientIdentity)){
    const response=reject(429,'ALM_BFF_RATE_LIMIT');
    response.headers['Retry-After']='300';
    return response;
   }
   if(action==='bootstrap'){
    // Same-origin POST bootstraps the CSRF token after reload. Do not claim
    // authentication merely because an opaque cookie is present.
    if(id)return ok({headers:B.noStoreHeaders(),body:{ok:true,hasSession:true,csrfToken:B.csrfToken(id,csrfSecret)}});
    if(nonce)await preauth.consume(nonce);
    const fresh=B.newSessionId();
    if(!await preauth.issue(fresh))return reject(503,'ALM_BFF_UNAVAILABLE');
    return ok({headers:{...B.noStoreHeaders(),'Set-Cookie':B.preauthCookie(fresh)},body:{ok:true,hasSession:false,csrfToken:B.preauthCsrf(fresh,csrfSecret)}});
   }
   if(['login','requestRecovery','verifyRecovery','signup','resendSignup','confirmSignup'].includes(action)){
    // Explicit logout before another login. A lost/replaced cookie needs a
    // reviewed recovery protocol before deployment, not a blind clear-cookie.
    if(id)return reject(409,'ALM_BFF_SESSION_PRESENT');
    if(!nonce||!B.validCsrf(nonce,req.headers['x-alm-csrf'],csrfSecret,true))return reject(403,'ALM_BFF_CSRF');
    if(!await preauth.consume(nonce))return reject(403,'ALM_BFF_CSRF');
    if(['requestRecovery','signup','resendSignup'].includes(action)){
     // Uniform accepted response, not an assertion that an account exists
     // or that delivery succeeded. The real provider applies captcha and
     // its own email throttles; never leak account-specific errors.
     try{await provider[action](body,{signal:AbortSignal.timeout(10000)});}catch{}
     return ok({headers:{...B.noStoreHeaders(),'Set-Cookie':B.clearPreauthCookie()},body:{ok:true,accepted:true}});
    }
    if(action==='confirmSignup'){
     try{if(await provider.confirmSignup(body,{signal:AbortSignal.timeout(10000)})!==true)return reject(401,'ALM_BFF_AUTH_FAILED');}
     catch{return reject(401,'ALM_BFF_AUTH_FAILED');}
     return ok({headers:{...B.noStoreHeaders(),'Set-Cookie':B.clearPreauthCookie()},body:{ok:true,confirmed:true,loginRequired:true}});
    }
    let credentials;
    try{credentials=await provider[action](body,{signal:AbortSignal.timeout(10000)});}catch{return reject(401,'ALM_BFF_AUTH_FAILED');}
    try{
     const response=await lifecycle.establish(credentials,{purpose:action==='verifyRecovery'?'recovery':'normal'});
     return ok({...response,headers:{...response.headers,'Set-Cookie':[response.headers['Set-Cookie'],B.clearPreauthCookie()]}});
    }catch{
     try{await provider.revoke(credentials,{signal:AbortSignal.timeout(5000)});}catch{}
     return reject(503,'ALM_BFF_UNAVAILABLE');
    }
   }
   if(!id)return reject(401,'ALM_BFF_LOGIN_REQUIRED');
   try{B.assertMutation(req,{origin,id,csrfKey:csrfSecret});}catch{return reject(403,'ALM_BFF_CSRF');}
   const expected=req.headers['x-alm-attempt']??null;
   try{return ok(operation?await lifecycle.communityAction(id,operation,body,expected):['sensitive','verifyEnrollment','cancelEnrollment'].includes(action)?await lifecycle.sensitiveAction(id,action,body,expected):action==='cancelLogin'?await lifecycle.logout(id,body.attemptId,true):action==='verifyMfa'?await lifecycle.verifyMfa(id,body,expected):action==='finishRecovery'?await lifecycle.finishRecovery(id,body.password,expected):action==='logout'?await lifecycle.logout(id,expected):await lifecycle[action](id));}catch{return reject(409,'ALM_BFF_SESSION_UNAVAILABLE');}
  }catch{return reject(503,'ALM_BFF_UNAVAILABLE');}
 }
 return Object.freeze({handle});
}
module.exports={createAuthRoutes,MAX_BODY};
