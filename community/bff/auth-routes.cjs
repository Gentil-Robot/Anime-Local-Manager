'use strict';
// Offline router, deliberately not mounted in Vercel. Only exact auth
// operations are accepted. No caller-supplied URLs, RPC names, or tokens.
const B=require('./session-security.cjs');
const MAX_BODY=16*1024;
const ROUTES=Object.freeze({'/bootstrap':'bootstrap','/login':'login','/status':'status','/logout':'logout','/mfa/verify':'verifyMfa'});
const reject=(status,code)=>({status,headers:B.noStoreHeaders(),body:{ok:false,code}});
function parseBody(req,keys){
 if(!Buffer.isBuffer(req.rawBody)||req.rawBody.length<2||req.rawBody.length>MAX_BODY)throw Error('ALM_BFF_BODY');
 const length=req.headers?.['content-length'];
 if(length!==undefined&&(typeof length!=='string'||!/^\d+$/.test(length)||Number(length)!==req.rawBody.length))throw Error('ALM_BFF_BODY');
 let value;
 try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(req.rawBody));}catch{throw Error('ALM_BFF_BODY');}
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))throw Error('ALM_BFF_BODY');
 return value;
}
function createAuthRoutes({origin,csrfKey,preauth,provider,lifecycle}){
 if(typeof origin!=='string'||!Buffer.isBuffer(csrfKey)||csrfKey.length!==32||!['issue','consume','allow'].every(k=>typeof preauth?.[k]==='function')||!['login','revoke'].every(k=>typeof provider?.[k]==='function')||!['establish','status','verifyMfa','logout'].every(k=>typeof lifecycle?.[k]==='function'))throw Error('ALM_BFF_ROUTE_CONFIG');
 const csrfSecret=Buffer.from(csrfKey);
 function ok(response){return {status:200,...response};}
 async function handle(req,context){
  // context is produced by trusted server ingress, never by request JSON.
  if(!req||typeof req.path!=='string'||!Object.hasOwn(ROUTES,req.path))return reject(404,'ALM_BFF_ROUTE');
  const action=ROUTES[req.path];
  try{B.assertSameOriginJson(req,origin);}catch{return reject(403,'ALM_BFF_REQUEST');}
  let body,id,nonce;
  try{
   body=parseBody(req,action==='login'?['email','password','captchaToken']:action==='verifyMfa'?['factorId','code']:[]);
   if(action==='verifyMfa'&&(typeof body.factorId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.factorId)||typeof body.code!=='string'||!/^\d{6}$/.test(body.code)))return reject(400,'ALM_BFF_REQUEST');
   id=B.readSessionCookie(req.headers.cookie);
   nonce=B.readPreauthCookie(req.headers.cookie);
  }catch{return reject(400,'ALM_BFF_REQUEST');}
  try{
   if(!await preauth.allow(action,context?.clientIdentity))return reject(429,'ALM_BFF_RATE_LIMIT');
   if(action==='bootstrap'){
    // Same-origin POST bootstraps the CSRF token after reload. Do not claim
    // authentication merely because an opaque cookie is present.
    if(id)return ok({headers:B.noStoreHeaders(),body:{ok:true,hasSession:true,csrfToken:B.csrfToken(id,csrfSecret)}});
    if(nonce)await preauth.consume(nonce);
    const fresh=B.newSessionId();
    if(!await preauth.issue(fresh))return reject(503,'ALM_BFF_UNAVAILABLE');
    return ok({headers:{...B.noStoreHeaders(),'Set-Cookie':B.preauthCookie(fresh)},body:{ok:true,hasSession:false,csrfToken:B.preauthCsrf(fresh,csrfSecret)}});
   }
   if(action==='login'){
    // Explicit logout before another login. A lost/replaced cookie needs a
    // reviewed recovery protocol before deployment, not a blind clear-cookie.
    if(id)return reject(409,'ALM_BFF_SESSION_PRESENT');
    if(!nonce||!B.validCsrf(nonce,req.headers['x-alm-csrf'],csrfSecret,true))return reject(403,'ALM_BFF_CSRF');
    if(!await preauth.consume(nonce))return reject(403,'ALM_BFF_CSRF');
    let credentials;
    try{credentials=await provider.login(body,{signal:AbortSignal.timeout(10000)});}catch{return reject(401,'ALM_BFF_AUTH_FAILED');}
    try{
     const response=await lifecycle.establish(credentials);
     return ok({...response,headers:{...response.headers,'Set-Cookie':[response.headers['Set-Cookie'],B.clearPreauthCookie()]}});
    }catch{
     try{await provider.revoke(credentials,{signal:AbortSignal.timeout(5000)});}catch{}
     return reject(503,'ALM_BFF_UNAVAILABLE');
    }
   }
   if(!id)return reject(401,'ALM_BFF_LOGIN_REQUIRED');
   try{B.assertMutation(req,{origin,id,csrfKey:csrfSecret});}catch{return reject(403,'ALM_BFF_CSRF');}
   try{return ok(action==='verifyMfa'?await lifecycle.verifyMfa(id,body):await lifecycle[action](id));}catch{return reject(409,'ALM_BFF_SESSION_UNAVAILABLE');}
  }catch{return reject(503,'ALM_BFF_UNAVAILABLE');}
 }
 return Object.freeze({handle});
}
module.exports={createAuthRoutes,MAX_BODY};
