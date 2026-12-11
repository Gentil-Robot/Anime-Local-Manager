'use strict';
// Server-only adapter for the pinned SDK. No browser storage, user-supplied
// endpoints, service-role key, global Auth client or arbitrary RPC proxy.
const {createClient}=require('@supabase/supabase-js');
const S=require('../../public/community-security');
const R=require('./registration-input.cjs');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const PATHS=new Set(['/auth/v1/token','/auth/v1/user','/auth/v1/.well-known/jwks.json','/auth/v1/recover','/auth/v1/signup','/auth/v1/resend','/auth/v1/verify','/auth/v1/logout','/rest/v1/rpc/alm_security_state','/rest/v1/rpc/alm_logout_session']);
const fail=code=>{throw Error(code);};
function token(value){if(typeof value!=='string'||!value||Buffer.byteLength(value)>16384||/[\x00-\x20\x7f]/.test(value))fail('ALM_BFF_AUTH_INPUT');return value;}
function createSupabaseProvider({url,publishableKey,webOrigin,fetchImpl=globalThis.fetch,now=Date.now}={}){
 if(typeof url!=='string'||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)||typeof fetchImpl!=='function'||typeof now!=='function')fail('ALM_BFF_AUTH_CONFIG');
 if(webOrigin!==undefined){
  let origin;try{origin=new URL(webOrigin);}catch{fail('ALM_BFF_AUTH_CONFIG');}
  if(origin.protocol!=='https:'||origin.origin!==webOrigin||origin.port||origin.username||origin.password)fail('ALM_BFF_AUTH_CONFIG');
 }
 function client(signal,accessToken,mfaFactor=null,noRefresh=false){
  if(!signal||signal.aborted)fail('ALM_BFF_AUTH_UNAVAILABLE');
  const headers=accessToken?{Authorization:'Bearer '+token(accessToken)}:{};
  return createClient(url,publishableKey,{
   auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
   global:{headers,fetch:async(input,init={})=>{
    const target=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    const factorPath=mfaFactor&&['challenge','verify'].some(action=>target.pathname==='/auth/v1/factors/'+mfaFactor+'/'+action);
    // A seeded MFA client may never implicitly refresh outside the fenced
    // lifecycle. Its allowed factor endpoints are bound to one trusted ID.
    if(target.origin!==url||target.username||target.password||(!PATHS.has(target.pathname)&&!factorPath)||((mfaFactor||noRefresh)&&target.pathname==='/auth/v1/token'))fail('ALM_BFF_AUTH_DESTINATION');
    const combined=init.signal?AbortSignal.any([signal,init.signal]):signal;
    if(combined.aborted)fail('ALM_BFF_AUTH_UNAVAILABLE');
    return fetchImpl(input,{...init,signal:combined,redirect:'error',cache:'no-store'});
   }}
  });
 }
 function result(response){
  if(response?.error||response?.data==null)fail('ALM_BFF_AUTH_UNAVAILABLE');
  return response.data;
 }
 async function claims(sdk,jwt){
  const c=result(await sdk.auth.getClaims(token(jwt))).claims;
  if(!c||typeof c.sub!=='string'||!UUID.test(c.sub)||typeof c.session_id!=='string'||!UUID.test(c.session_id)||c.iss!==url+'/auth/v1'||c.aud!=='authenticated'||c.role!=='authenticated'||!['aal1','aal2'].includes(c.aal)||!Number.isSafeInteger(c.exp)||!Number.isSafeInteger(c.exp*1000)||c.exp*1000<=now())fail('ALM_BFF_PROVIDER_IDENTITY');
  return c;
 }
 async function fromAuth(sdk,data){
  const session=data?.session,user=data?.user;
  if(!session||!user)fail('ALM_BFF_AUTH_UNAVAILABLE');
  const accessToken=token(session.access_token),refreshToken=token(session.refresh_token),c=await claims(sdk,accessToken);
  if(user.id!==c.sub||session.user?.id!==c.sub)fail('ALM_BFF_PROVIDER_IDENTITY');
  return {userId:c.sub,providerSessionId:c.session_id,accessToken,refreshToken,accessExpiresAt:c.exp*1000};
 }
 async function login(input,{signal}={}){
  // This method is not an HTTP handler. Caller must enforce pre-login CSRF,
  // rate limits and Origin. No arbitrary request fields or browser JWTs.
  if(!input||typeof input.email!=='string'||input.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)||typeof input.password!=='string'||!input.password||input.password.length>128||typeof input.captchaToken!=='string'||!input.captchaToken||input.captchaToken.length>2048)fail('ALM_BFF_AUTH_INPUT');
  try{
   const sdk=client(signal);
   return await fromAuth(sdk,result(await sdk.auth.signInWithPassword({email:input.email,password:input.password,options:{captchaToken:input.captchaToken}})));
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function signup(input,{signal}={}){
  const registration=R.registration(input);
  if(!webOrigin)fail('ALM_BFF_AUTH_CONFIG');
  try{
   const sdk=client(signal);
   const data=result(await sdk.auth.signUp({email:registration.email,password:registration.password,options:{data:registration.data,emailRedirectTo:webOrigin+'/confirmation.html',captchaToken:registration.captchaToken}}));
   // Email confirmation must be enabled. An unexpectedly issued session
   // is never persisted in the BFF, or disclosed to the browser.
   if(data.session){
    const tokens=await fromAuth(sdk,data);
    await revoke(tokens,{signal});
    fail('ALM_BFF_AUTH_UNAVAILABLE');
   }
   return true;
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function resendSignup(input,{signal}={}){
  const {email,captchaToken}=R.emailCaptcha(input);
  if(!webOrigin)fail('ALM_BFF_AUTH_CONFIG');
  try{
   const sdk=client(signal);
   const answer=await sdk.auth.resend({type:'signup',email,options:{emailRedirectTo:webOrigin+'/confirmation.html',captchaToken}});
   if(answer?.error)fail('ALM_BFF_AUTH_UNAVAILABLE');
   return true;
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function confirmSignup(input,{signal}={}){
  if(typeof input?.tokenHash!=='string'||!/^[A-Za-z0-9_-]{20,256}$/.test(input.tokenHash))fail('ALM_BFF_AUTH_INPUT');
  try{
   const sdk=client(signal);
   // The current SDK uses type=email for hashed email confirmations.
   // Regardless of the verified token subtype, this action cannot establish
   // a BFF session, alter a password or access community data.
   const data=result(await sdk.auth.verifyOtp({token_hash:input.tokenHash,type:'email'}));
   const tokens=await fromAuth(sdk,data);
   const user=result(await sdk.auth.getUser(tokens.accessToken)).user;
   const confirmed=user?.id===tokens.userId&&!!user.email_confirmed_at;
   const providerRevoked=await revoke(tokens,{signal});
   if(!confirmed||!providerRevoked)fail('ALM_BFF_AUTH_UNAVAILABLE');
   return true;
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function requestRecovery(input,{signal}={}){
  if(!webOrigin||!S.email(input?.email)||typeof input.captchaToken!=='string'||!input.captchaToken||input.captchaToken.length>2048)fail('ALM_BFF_AUTH_INPUT');
  try{
   const sdk=client(signal);
   const answer=await sdk.auth.resetPasswordForEmail(input.email,{redirectTo:webOrigin+'/compte.html',captchaToken:input.captchaToken});
   if(answer?.error)fail('ALM_BFF_AUTH_UNAVAILABLE');
   return true;
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function verifyRecovery(input,{signal}={}){
  if(typeof input?.tokenHash!=='string'||!/^[A-Za-z0-9_-]{20,256}$/.test(input.tokenHash))fail('ALM_BFF_AUTH_INPUT');
  try{
   const sdk=client(signal);
   return await fromAuth(sdk,result(await sdk.auth.verifyOtp({token_hash:input.tokenHash,type:'recovery'})));
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function validate(record,{signal}={}){
  try{
   const sdk=client(signal,record.accessToken),c=await claims(sdk,record.accessToken);
   if(c.sub!==record.userId||c.session_id!==record.providerSessionId||c.exp*1000!==record.accessExpiresAt)fail('ALM_BFF_PROVIDER_IDENTITY');
   // getClaims verifies the JWT, but neither a locally valid JWT nor editable
   // user_metadata proves a live ALM session. Check Auth and the server RPC.
   const user=result(await sdk.auth.getUser(record.accessToken)).user;
   if(user?.id!==c.sub||!user.email_confirmed_at)fail('ALM_BFF_PROVIDER_IDENTITY');
   const policy=result(await sdk.rpc('alm_security_state',{}));
   if(policy.version!==1||typeof policy.required!=='boolean'||typeof policy.locked!=='boolean'||policy.currentLevel!==c.aal)fail('ALM_BFF_PROVIDER_IDENTITY');
   if(!Array.isArray(policy.factors)||policy.factors.length>10)fail('ALM_BFF_PROVIDER_IDENTITY');
   const factors=policy.factors.filter(f=>f?.type==='totp').map(f=>{
    if(typeof f.id!=='string'||!UUID.test(f.id)||typeof f.name!=='string'||f.name.length>80)fail('ALM_BFF_PROVIDER_IDENTITY');
    return {id:f.id,name:f.name,type:'totp'};
   });
   return {active:true,userId:c.sub,providerSessionId:c.session_id,assurance:c.aal,mfaRequired:policy.required,locked:policy.locked,factors};
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function refresh(record,{signal}={}){
  try{
   const sdk=client(signal);
   const next=await fromAuth(sdk,result(await sdk.auth.refreshSession({refresh_token:token(record.refreshToken)})));
   if(next.userId!==record.userId||next.providerSessionId!==record.providerSessionId)fail('ALM_BFF_PROVIDER_IDENTITY');
   return next;
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function verifyMfa(record,{factorId,code},{signal}={}){
  if(typeof factorId!=='string'||!UUID.test(factorId)||typeof code!=='string'||!/^\d{6}$/.test(code))fail('ALM_BFF_AUTH_INPUT');
  try{
   const proof=await validate(record,{signal});
   if(!proof.mfaRequired||proof.locked||!proof.factors.some(f=>f.id===factorId))return null;
   // The lifecycle has refreshed near-expiry tokens while holding its lease.
   // The SDK may not perform another token exchange while seeded for MFA.
   if(record.accessExpiresAt<=now()+30000)fail('ALM_BFF_AUTH_UNAVAILABLE');
   const sdk=client(signal,undefined,factorId);
   const seeded=result(await sdk.auth.setSession({access_token:token(record.accessToken),refresh_token:token(record.refreshToken)}));
   if(seeded.session?.access_token!==record.accessToken||seeded.session?.refresh_token!==record.refreshToken)fail('ALM_BFF_PROVIDER_IDENTITY');
   const verified=await sdk.auth.mfa.challengeAndVerify({factorId,code});
   if(verified?.error?.code==='mfa_verification_failed')return null;
   const data=result(verified),accessToken=token(data.access_token),refreshToken=token(data.refresh_token),c=await claims(sdk,accessToken);
   if(c.sub!==record.userId||c.session_id!==record.providerSessionId||c.aal!=='aal2'||data.user?.id!==c.sub)fail('ALM_BFF_PROVIDER_IDENTITY');
   return {userId:c.sub,providerSessionId:c.session_id,accessToken,refreshToken,accessExpiresAt:c.exp*1000};
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function changeRecoveredPassword(record,password,{signal}={}){
  if(record.purpose!=='recovery'||typeof password!=='string'||!S.password(password))fail('ALM_BFF_AUTH_INPUT');
  try{
   const proof=await validate(record,{signal});
   if(proof.mfaRequired||proof.locked||record.accessExpiresAt<=now()+30000)fail('ALM_BFF_AUTH_UNAVAILABLE');
   const sdk=client(signal,undefined,null,true);
   const seeded=result(await sdk.auth.setSession({access_token:token(record.accessToken),refresh_token:token(record.refreshToken)}));
   if(seeded.session?.access_token!==record.accessToken||seeded.session?.refresh_token!==record.refreshToken)fail('ALM_BFF_PROVIDER_IDENTITY');
   const user=result(await sdk.auth.updateUser({password})).user;
   if(user?.id!==record.userId)fail('ALM_BFF_PROVIDER_IDENTITY');
   // Explicit global revocation for password recovery only, using the
   // recovering user's JWT. Do not mask an unconfirmed provider result.
   let providerRevoked=false;
   try{const signedOut=await sdk.auth.admin.signOut(record.accessToken,'global');providerRevoked=signedOut?.error===null;}catch{}
   return {passwordChanged:true,providerRevoked};
  }catch{fail('ALM_BFF_AUTH_UNAVAILABLE');}
 }
 async function revoke(record,{signal}={}){
  // Existing ALM RPC deletes only the authenticated provider session; no
  // global signOut or admin API. Report confirmation only on explicit success.
  try{
   const sdk=client(signal,record.accessToken),c=await claims(sdk,record.accessToken);
   if(c.sub!==record.userId||c.session_id!==record.providerSessionId)fail('ALM_BFF_PROVIDER_IDENTITY');
   return result(await sdk.rpc('alm_logout_session',{})).ok===true;
  }catch{return false;}
 }
 return Object.freeze({login,signup,resendSignup,confirmSignup,requestRecovery,verifyRecovery,validate,refresh,verifyMfa,changeRecoveredPassword,revoke});
}
module.exports={createSupabaseProvider};
