'use strict';
// Use the actual pinned SDK against an in-process fake fetch transport.
// No real network, real credentials or production sessions.
const assert=require('node:assert/strict');
const {createSupabaseProvider}=require('../community/bff/supabase-provider.cjs');
const url='https://abcdefghijklmnopqrst.supabase.co',key='sb_publishable_fixture_test';
const uid='00000000-0000-4000-8000-000000000001',sid='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003';
const exp=Math.floor(Date.now()/1000)+600,factorId='00000000-0000-4000-8000-000000000004',challengeId='00000000-0000-4000-8000-000000000005';
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(extra={}){
 return enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:uid,session_id:sid,iss:url+'/auth/v1',aud:'authenticated',role:'authenticated',aal:'aal1',exp,iat:exp-600,...extra})+'.'+Buffer.alloc(32,1).toString('base64url');
}
let active=jwt(),refresh='fixture-refresh',user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{aal:'aal2',mfa_required:false},created_at:'2026-01-01T00:00:00Z'};
let passwordUpdates=0,globalRevocations=0,recoveryRequests=0,recoveryUsed=false,signups=0,resends=0,confirmationUsed=false,autoConfirm=false,localRevocations=0;
const signupInput={email:'fixture@example.invalid',password:'Fictional-verified-987!',captchaToken:'fixture-captcha',birthDate:'2000-02-29',ageAttested:true,charterAccepted:true,charterVersion:'2026-10-18'};
const confirmationHash='fixture-confirmation-token-hash-0123456789';
const webOrigin='https://preview.example.invalid',recoveryHash='fixture-recovery-token-hash-0123456789',newPassword='Fictional-verified-987!';
let policy={version:1,required:true,locked:false,currentLevel:'aal1',factors:[{id:factorId,name:'Fixture',type:'totp'}]},revoked=false,failRpc=false,refreshClaims={},calls=[];
// Auth SDK uses the response API version to select the modern error code.
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','x-supabase-api-version':'2024-01-01'}});
async function fetchImpl(input,init){
 const target=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url),h=new Headers(init.headers);
 assert.equal(target.origin,url);assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert(!init.signal.aborted);
 assert.equal(h.get('apikey'),key);
 const auth=h.get('authorization');
 calls.push({path:target.pathname,grant:target.searchParams.get('grant_type'),auth});
 if(target.pathname==='/auth/v1/.well-known/jwks.json')return json({keys:[]});
 if(target.pathname==='/auth/v1/user'){
  if(auth!=='Bearer '+active)return json({message:'invalid',code:'bad_jwt'},401);
  if(init.method==='PUT'){assert.equal(JSON.parse(init.body).password,newPassword);passwordUpdates++;}
  return json(user);
 }
 if(target.pathname==='/auth/v1/signup'){
  assert.equal(target.searchParams.get('redirect_to'),webOrigin+'/confirmation.html');
  const body=JSON.parse(init.body);assert.equal(body.email,signupInput.email);assert.equal(body.password,signupInput.password);assert.equal(body.gotrue_meta_security?.captcha_token,signupInput.captchaToken);
  assert.deepEqual(body.data,{alm_birth_date:signupInput.birthDate,alm_age_attested:true,alm_charter_accepted:true,alm_charter_version:signupInput.charterVersion});
  signups++;
  if(autoConfirm){active=jwt();refresh='fixture-auto-confirm';return json({access_token:active,refresh_token:refresh,token_type:'bearer',expires_in:600,expires_at:exp,user});}
  return json({...user,email_confirmed_at:null});
 }
 if(target.pathname==='/auth/v1/resend'){
  assert.equal(target.searchParams.get('redirect_to'),webOrigin+'/confirmation.html');
  const body=JSON.parse(init.body);assert.equal(body.type,'signup');assert.equal(body.email,signupInput.email);assert.equal(body.gotrue_meta_security?.captcha_token,signupInput.captchaToken);resends++;return json({});
 }
 if(target.pathname==='/auth/v1/recover'){
  assert.equal(target.searchParams.get('redirect_to'),webOrigin+'/compte.html');
  const body=JSON.parse(init.body);assert.equal(body.email,'fixture@example.invalid');assert.equal(body.gotrue_meta_security?.captcha_token,'fixture-captcha');recoveryRequests++;return json({});
 }
 if(target.pathname==='/auth/v1/verify'){
  const body=JSON.parse(init.body);
  if(body.type==='email'){
   assert.equal(body.token_hash,confirmationHash);
   if(confirmationUsed)return json({message:'Expired',code:'otp_expired'},403);
   confirmationUsed=true;active=jwt();refresh='fixture-confirmation-refresh';
   return json({access_token:active,refresh_token:refresh,token_type:'bearer',expires_in:600,expires_at:exp,user});
  }
  assert.equal(body.token_hash,recoveryHash);assert.equal(body.type,'recovery');
  if(recoveryUsed)return json({message:'Expired',code:'otp_expired'},403);
  recoveryUsed=true;active=jwt();refresh='fixture-recovery-refresh';policy={...policy,required:true,currentLevel:'aal1'};
  return json({access_token:active,refresh_token:refresh,token_type:'bearer',expires_in:600,expires_at:exp,user});
 }
 if(target.pathname==='/auth/v1/logout'){
  assert.equal(auth,'Bearer '+active);assert.equal(target.searchParams.get('scope'),'global');globalRevocations++;
  return new Response(null,{status:204});
 }
 if(target.pathname==='/auth/v1/token'){
  const body=JSON.parse(init.body);
  if(target.searchParams.get('grant_type')==='password'){
   assert.equal(body.email,'fixture@example.invalid');assert.equal(body.password,'fixture-password');
   assert.equal(body.gotrue_meta_security?.captcha_token,'fixture-captcha');
  }else if(target.searchParams.get('grant_type')==='refresh_token'){
   assert.equal(body.refresh_token,refresh);active=jwt(refreshClaims);refresh='fixture-refreshed';
  }else throw Error('Unexpected grant');
  return json({access_token:active,refresh_token:refresh,token_type:'bearer',expires_in:600,expires_at:exp,user});
 }
 if(target.pathname==='/auth/v1/factors/'+factorId+'/challenge'){
  assert.equal(auth,'Bearer '+active);
  return json({id:challengeId,type:'totp',expires_at:exp});
 }
 if(target.pathname==='/auth/v1/factors/'+factorId+'/verify'){
  assert.equal(auth,'Bearer '+active);
  const body=JSON.parse(init.body);assert.equal(body.challenge_id,challengeId);
  if(body.code!=='123456')return json({message:'Invalid code',code:'mfa_verification_failed'},422);
  active=jwt({aal:'aal2'});refresh='fixture-mfa-refresh';policy={...policy,required:false,currentLevel:'aal2'};
  return json({access_token:active,refresh_token:refresh,token_type:'bearer',expires_in:600,user});
 }
 if(target.pathname==='/rest/v1/rpc/alm_security_state'){
  assert.equal(auth,'Bearer '+active);
  return failRpc?json({message:'SESSION_EXPIRED',code:'P0001',details:null,hint:null},400):json(policy);
 }
 if(target.pathname==='/rest/v1/rpc/alm_logout_session'){
  assert.equal(auth,'Bearer '+active);revoked=true;localRevocations++;return json({ok:true});
 }
 throw Error('Unexpected fixture request');
}
(async()=>{
 const provider=createSupabaseProvider({url,publishableKey:key,webOrigin,fetchImpl}),signal=new AbortController().signal;
 assert.throws(()=>createSupabaseProvider({url,publishableKey:'sb_secret_fixture'}),/CONFIG/);
 assert.throws(()=>createSupabaseProvider({url:url+'/other',publishableKey:key}),/CONFIG/);
 assert.throws(()=>createSupabaseProvider({url,publishableKey:key,webOrigin: webOrigin+'/other'}),/CONFIG/);
 await assert.rejects(provider.login({email:'fixture@example.invalid',password:'fixture-password'},{signal}),/INPUT/);
 const rec=await provider.login({email:'fixture@example.invalid',password:'fixture-password',captchaToken:'fixture-captcha'},{signal});
 assert.deepEqual(rec,{userId:uid,providerSessionId:sid,accessToken:active,refreshToken:refresh,accessExpiresAt:exp*1000});
 const proof=await provider.validate(rec,{signal});assert.deepEqual(proof,{active:true,userId:uid,providerSessionId:sid,assurance:'aal1',mfaRequired:true,locked:false,factors:policy.factors});
 assert(calls.some(c=>c.path==='/rest/v1/rpc/alm_security_state'));
 failRpc=true;await assert.rejects(provider.validate(rec,{signal}),/^Error: ALM_BFF_AUTH_UNAVAILABLE$/);failRpc=false;
 policy.currentLevel='aal2';await assert.rejects(provider.validate(rec,{signal}),/UNAVAILABLE/);policy.currentLevel='aal1';
 await assert.rejects(provider.validate({...rec,providerSessionId:other},{signal}),/UNAVAILABLE/);
 user={...user,email_confirmed_at:null};await assert.rejects(provider.validate(rec,{signal}),/UNAVAILABLE/);user={...user,email_confirmed_at:'2026-01-01T00:00:00Z'};
 const next=await provider.refresh(rec,{signal});assert.equal(next.refreshToken,'fixture-refreshed');assert.equal(next.providerSessionId,sid);
 assert.equal(await provider.verifyMfa(next,{factorId:other,code:'123456'},{signal}),null);
 const beforeMfa=calls.filter(c=>c.path==='/auth/v1/token').length;
 assert.equal(await provider.verifyMfa(next,{factorId,code:'000000'},{signal}),null);
 const mfa=await provider.verifyMfa(next,{factorId,code:'123456'},{signal});
 assert.equal(mfa.providerSessionId,sid);assert.equal(mfa.refreshToken,'fixture-mfa-refresh');
 assert.equal((await provider.validate(mfa,{signal})).assurance,'aal2');
 assert.equal(calls.filter(c=>c.path==='/auth/v1/token').length,beforeMfa,'MFA must not implicitly refresh');
 assert.equal(await provider.revoke({...mfa,providerSessionId:other},{signal}),false);assert.equal(revoked,false);
 assert.equal(await provider.revoke(mfa,{signal}),true);assert(revoked);
 refreshClaims={session_id:other};await assert.rejects(provider.refresh(mfa,{signal}),/UNAVAILABLE/);
 assert(await provider.requestRecovery({email:'fixture@example.invalid',captchaToken:'fixture-captcha'},{signal}));assert.equal(recoveryRequests,1);
 const recovered=await provider.verifyRecovery({tokenHash:recoveryHash},{signal});
 await assert.rejects(provider.verifyRecovery({tokenHash:recoveryHash},{signal}),/UNAVAILABLE/);
 await assert.rejects(provider.changeRecoveredPassword(recovered,newPassword,{signal}),/INPUT/);
 await assert.rejects(provider.changeRecoveredPassword({...recovered,purpose:'recovery'},newPassword,{signal}),/UNAVAILABLE/);
 assert.equal(passwordUpdates,0);
 const verifiedRecovery=await provider.verifyMfa(recovered,{factorId,code:'123456'},{signal});
 const changed=await provider.changeRecoveredPassword({...verifiedRecovery,purpose:'recovery'},newPassword,{signal});
 assert.deepEqual(changed,{passwordChanged:true,providerRevoked:true});assert.equal(passwordUpdates,1);assert.equal(globalRevocations,1);
 const countBeforeSignup=calls.length;
 for(const invalid of [{...signupInput,ageAttested:false},{...signupInput,birthDate:'2000-02-30'},{...signupInput,charterVersion:'old'},{...signupInput,charterAccepted:'true'},{...signupInput,password:'weak'},{...signupInput,captchaToken:''}])await assert.rejects(provider.signup(invalid,{signal}));
 assert.equal(calls.length,countBeforeSignup);
 assert.equal(await provider.signup({...signupInput,metadata:{role:'service_role'},redirectTo:'https://other.invalid'},{signal}),true);assert.equal(signups,1);
 assert.equal(await provider.resendSignup(signupInput,{signal}),true);assert.equal(resends,1);
 const revocationsBefore=localRevocations;
 assert.equal(await provider.confirmSignup({tokenHash:confirmationHash},{signal}),true);
 assert.equal(localRevocations,revocationsBefore+1);
 await assert.rejects(provider.confirmSignup({tokenHash:confirmationHash},{signal}),/UNAVAILABLE/);
 autoConfirm=true;
 await assert.rejects(provider.signup(signupInput,{signal}),/UNAVAILABLE/);assert.equal(localRevocations,revocationsBefore+2);
 const cancelled=new AbortController();cancelled.abort();await assert.rejects(provider.validate(rec,{signal:cancelled.signal}),/UNAVAILABLE/);
 console.log('OK BFF Supabase adapter: actual pinned SDK, captcha login, verified JWT identity, live session RPC, AAL consistency, refresh binding, trusted TOTP challenge and current-session revocation (fake transport).');
})().catch(error=>{console.error(error);process.exitCode=1;});
