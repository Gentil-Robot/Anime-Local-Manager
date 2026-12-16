'use strict';
// Server-only foundation. No browser import, HTTP endpoint or persistent store
// until the BFF integration is reviewed. Never log inputs or decrypted records.
const crypto=require('node:crypto');
const Sensitive=require('./sensitive-input.cjs');
const COOKIE='__Host-alm_session',PREAUTH_COOKIE='__Host-alm_pre_auth',PREAUTH_AGE=300,ID_BYTES=32,ID_LENGTH=43;
const MAX_COOKIE_AGE=8*3600,MAX_TOKEN_BYTES=16384,MAX_SEALED_LENGTH=65536;
const IDLE_MS=30*60000,MAX_AGE_MS=MAX_COOKIE_AGE*1000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const KEY_ID=/^[a-zA-Z0-9_-]{1,24}$/;
const fail=code=>{throw Error(code);};
function decode(text,bytes,max=MAX_SEALED_LENGTH){
 if(typeof text!=='string'||!text||text.length>max||!/^[A-Za-z0-9_-]+$/.test(text))fail('ALM_BFF_ENCODING');
 const raw=Buffer.from(text,'base64url');
 if(raw.toString('base64url')!==text||(bytes!==null&&raw.length!==bytes))fail('ALM_BFF_ENCODING');
 return raw;
}
function sessionId(value){decode(value,ID_BYTES,ID_LENGTH);return value;}
function newSessionId(){return crypto.randomBytes(ID_BYTES).toString('base64url');}
function sessionKey(id){return crypto.createHash('sha256').update(sessionId(id)).digest('hex');}
function readOpaqueCookie(header,cookieName){
 if(header==null||header==='')return null;
 if(typeof header!=='string'||header.length>8192)fail('ALM_BFF_COOKIE');
 let found=null;
 for(const part of header.split(';')){
  const index=part.indexOf('=');
  const name=(index<0?part:part.slice(0,index)).trim();
  if(name!==cookieName)continue;
  if(found!==null||index<0)fail('ALM_BFF_COOKIE');
  try{found=sessionId(part.slice(index+1).trim());}catch{fail('ALM_BFF_COOKIE');}
 }
 return found;
}
function readSessionCookie(header){return readOpaqueCookie(header,COOKIE);}
function readPreauthCookie(header){return readOpaqueCookie(header,PREAUTH_COOKIE);}
function preauthCookie(id){return PREAUTH_COOKIE+'='+sessionId(id)+'; Path=/; Max-Age='+PREAUTH_AGE+'; Secure; HttpOnly; SameSite=Strict';}
function clearPreauthCookie(){return PREAUTH_COOKIE+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict';}
function cookie(id,maxAge=MAX_COOKIE_AGE){
 sessionId(id);
 if(!Number.isSafeInteger(maxAge)||maxAge<1||maxAge>MAX_COOKIE_AGE)fail('ALM_BFF_COOKIE_AGE');
 return COOKIE+'='+id+'; Path=/; Max-Age='+maxAge+'; Secure; HttpOnly; SameSite=Lax';
}
function clearCookie(){return COOKIE+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax';}
function keyBytes(key){
 if(!Buffer.isBuffer(key)||key.length!==32)fail('ALM_BFF_KEY');
 return Buffer.from(key);
}
function csrfToken(id,key){
 return crypto.createHmac('sha256',keyBytes(key)).update('ALM BFF CSRF v1\0').update(sessionId(id)).digest('base64url');
}
function preauthCsrf(id,key){return crypto.createHmac('sha256',keyBytes(key)).update('ALM BFF preauth CSRF v1\0').update(sessionId(id)).digest('base64url');}
function validCsrf(id,token,key,preauth=false){
 const expected=Buffer.from((preauth?preauthCsrf:csrfToken)(id,key),'base64url');
 let supplied;try{supplied=decode(token,32,43);}catch{return false;}
 return crypto.timingSafeEqual(expected,supplied);
}
function exactOrigin(value){
 if(typeof value!=='string'||value.length>253)fail('ALM_BFF_ORIGIN');
 let u;try{u=new URL(value);}catch{fail('ALM_BFF_ORIGIN');}
 if(u.protocol!=='https:'||u.origin!==value||u.username||u.password||u.port)fail('ALM_BFF_ORIGIN');
 return u.origin;
}
function header(headers,name){
 const value=headers?.[name];
 if(value===undefined)return undefined;
 if(typeof value!=='string'||value.includes('\r')||value.includes('\n'))fail('ALM_BFF_HEADER');
 return value;
}
// Route-specific allowlist, same-origin POST only; read endpoints must also
// prevent cross-site data reads and use no-store. Never trust forwarded Host.
function assertSameOriginJson(req,origin){
 const trusted=exactOrigin(origin),headers=req?.headers;
 if(req?.method!=='POST')fail('ALM_BFF_METHOD');
 if(header(headers,'origin')!==trusted)fail('ALM_BFF_ORIGIN');
 const site=header(headers,'sec-fetch-site');
 if(site!==undefined&&site!=='same-origin')fail('ALM_BFF_ORIGIN');
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(header(headers,'content-type')||''))fail('ALM_BFF_CONTENT_TYPE');
}
function assertMutation(req,{origin,id,csrfKey}){
 assertSameOriginJson(req,origin);
 const headers=req.headers;
 if(readSessionCookie(header(headers,'cookie'))!==sessionId(id))fail('ALM_BFF_COOKIE');
 if(!validCsrf(id,header(headers,'x-alm-csrf'),csrfKey))fail('ALM_BFF_CSRF');
}
function noStoreHeaders(){return {'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Vercel-CDN-Cache-Control':'no-store',"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Pragma':'no-cache','X-Content-Type-Options' :'nosniff','Referrer-Policy':'no-referrer'};}
function validateSession(value,now,{checkExpiry=true}={}){
 const required=['schema','userId','providerSessionId','accessToken','refreshToken','accessExpiresAt','createdAt','lastSeenAt','absoluteExpiresAt','assurance','purpose'];
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==required.length+(Object.hasOwn(value,'pendingEnrollment')?1:0)+(Object.hasOwn(value,'attemptId')?1:0)||required.some(k=>!Object.hasOwn(value,k))||value.schema!==1)fail('ALM_BFF_RECORD');
 if(!['aal1','aal2'].includes(value.assurance)||!['normal','recovery'].includes(value.purpose))fail('ALM_BFF_RECORD');
 if(!UUID.test(value.userId)||typeof value.userId!=='string'||!UUID.test(value.providerSessionId)||typeof value.providerSessionId!=='string')fail('ALM_BFF_RECORD');
 for(const k of ['accessToken','refreshToken'])if(typeof value[k]!=='string'||!value[k]||Buffer.byteLength(value[k])>MAX_TOKEN_BYTES||/[\x00-\x20\x7f]/.test(value[k]))fail('ALM_BFF_RECORD');
 for(const k of ['accessExpiresAt','createdAt','lastSeenAt','absoluteExpiresAt'])if(!Number.isSafeInteger(value[k])||value[k]<1)fail('ALM_BFF_RECORD');
 if(value.lastSeenAt<value.createdAt||value.absoluteExpiresAt<=value.createdAt||value.absoluteExpiresAt-value.createdAt>MAX_AGE_MS||value.lastSeenAt>value.absoluteExpiresAt||value.createdAt>now+30000||value.lastSeenAt>now+30000)fail('ALM_BFF_RECORD');
 // Access JWT expiry is deliberately separate: an expired JWT can be refreshed
 // under the store's exclusive lease while the BFF session itself is alive.
 if(value.purpose==='recovery'&&value.absoluteExpiresAt-value.createdAt>10*60000)fail('ALM_BFF_RECORD');
 if(Object.hasOwn(value,'attemptId')&&(typeof value.attemptId!=='string'||!UUID.test(value.attemptId)))fail('ALM_BFF_RECORD');
 if(Object.hasOwn(value,'pendingEnrollment')){try{Sensitive.pending(value.pendingEnrollment,value);}catch{fail('ALM_BFF_RECORD');}}
 if(checkExpiry&&(now>=value.absoluteExpiresAt||now-value.lastSeenAt>=IDLE_MS))fail('ALM_BFF_EXPIRED');
 return value;
}
// AES-256-GCM record encryption with authenticated key id and binding to the
// hash of the opaque cookie ID. Separate CSRF key required by caller.
function createVault({activeKeyId,keys,now=Date.now}){
 if(typeof activeKeyId!=='string'||!KEY_ID.test(activeKeyId)||!(keys instanceof Map)||keys.size<1||keys.size>4||!keys.has(activeKeyId)||typeof now!=='function')fail('ALM_BFF_KEY');
 const keyring=new Map();
 for(const [id,key] of keys){if(typeof id!=='string'||!KEY_ID.test(id))fail('ALM_BFF_KEY');keyring.set(id,keyBytes(key));}
 const aad=(id,kid)=>Buffer.from('ALM BFF vault v1\0'+kid+'\0'+sessionKey(id),'utf8');
 function seal(id,record){
  validateSession(record,now());
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',keyring.get(activeKeyId),iv);
  cipher.setAAD(aad(id,activeKeyId));
  const body=Buffer.concat([cipher.update(JSON.stringify(record),'utf8'),cipher.final()]);
  const encoded=['v1',activeKeyId,iv.toString('base64url'),body.toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.');
  if(encoded.length>MAX_SEALED_LENGTH)fail('ALM_BFF_RECORD');
  return encoded;
 }
 function open(id,encoded){
  let record,kid;
  try{
   if(typeof encoded!=='string'||encoded.length>MAX_SEALED_LENGTH)fail('ALM_BFF_RECORD');
   const parts=encoded.split('.');
   if(parts.length!==5||parts[0]!=='v1'||!KEY_ID.test(parts[1])||!keyring.has(parts[1]))fail('ALM_BFF_RECORD');
   kid=parts[1];
   const iv=decode(parts[2],12,16),body=decode(parts[3],null),tag=decode(parts[4],16,22);
   const decipher=crypto.createDecipheriv('aes-256-gcm',keyring.get(kid),iv);
   decipher.setAAD(aad(id,kid));decipher.setAuthTag(tag);
   record=JSON.parse(Buffer.concat([decipher.update(body),decipher.final()]).toString('utf8'));
  }catch{fail('ALM_BFF_RECORD');}
  validateSession(record,now());
  return {record,needsRotation:kid!==activeKeyId};
 }
 return Object.freeze({seal,open});
}
module.exports=Object.freeze({COOKIE,PREAUTH_COOKIE,PREAUTH_AGE,MAX_COOKIE_AGE,MAX_AGE_MS,IDLE_MS,newSessionId,sessionKey,readSessionCookie,readPreauthCookie,preauthCookie,clearPreauthCookie,cookie,clearCookie,csrfToken,preauthCsrf,validCsrf,assertSameOriginJson,assertMutation,noStoreHeaders,createVault});
