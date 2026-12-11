'use strict';
// Use the actual pinned SDK against an in-process fake fetch transport.
// No real network, real credentials or production sessions.
const assert=require('node:assert/strict');
const {createSupabaseProvider}=require('../community/bff/supabase-provider.cjs');
const url='https://abcdefghijklmnopqrst.supabase.co',key='sb_publishable_fixture_test';
const uid='00000000-0000-4000-8000-000000000001',sid='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003';
const exp=Math.floor(Date.now()/1000)+600;
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(extra={}){
 return enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:uid,session_id:sid,iss:url+'/auth/v1',aud:'authenticated',role:'authenticated',aal:'aal1',exp,iat:exp-600,...extra})+'.'+Buffer.alloc(32,1).toString('base64url');
}
let active=jwt(),refresh='fixture-refresh',user={id:uid,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{aal:'aal2',mfa_required:false},created_at:'2026-01-01T00:00:00Z'};
let policy={version:1,required:true,locked:false,currentLevel:'aal1'},revoked=false,failRpc=false,refreshClaims={},calls=[];
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
async function fetchImpl(input,init){
 const target=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url),h=new Headers(init.headers);
 assert.equal(target.origin,url);assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert(!init.signal.aborted);
 assert.equal(h.get('apikey'),key);
 const auth=h.get('authorization');
 calls.push({path:target.pathname,grant:target.searchParams.get('grant_type'),auth});
 if(target.pathname==='/auth/v1/.well-known/jwks.json')return json({keys:[]});
 if(target.pathname==='/auth/v1/user'){
  if(auth!=='Bearer '+active)return json({message:'invalid',code:'bad_jwt'},401);
  return json(user);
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
 if(target.pathname==='/rest/v1/rpc/alm_security_state'){
  assert.equal(auth,'Bearer '+active);
  return failRpc?json({message:'SESSION_EXPIRED',code:'P0001',details:null,hint:null},400):json(policy);
 }
 if(target.pathname==='/rest/v1/rpc/alm_logout_session'){
  assert.equal(auth,'Bearer '+active);revoked=true;return json({ok:true});
 }
 throw Error('Unexpected fixture request');
}
(async()=>{
 const provider=createSupabaseProvider({url,publishableKey:key,fetchImpl}),signal=new AbortController().signal;
 assert.throws(()=>createSupabaseProvider({url,publishableKey:'sb_secret_fixture'}),/CONFIG/);
 assert.throws(()=>createSupabaseProvider({url:url+'/other',publishableKey:key}),/CONFIG/);
 await assert.rejects(provider.login({email:'fixture@example.invalid',password:'fixture-password'},{signal}),/INPUT/);
 const rec=await provider.login({email:'fixture@example.invalid',password:'fixture-password',captchaToken:'fixture-captcha'},{signal});
 assert.deepEqual(rec,{userId:uid,providerSessionId:sid,accessToken:active,refreshToken:refresh,accessExpiresAt:exp*1000});
 const proof=await provider.validate(rec,{signal});assert.deepEqual(proof,{active:true,userId:uid,providerSessionId:sid,assurance:'aal1',mfaRequired:true,locked:false});
 assert(calls.some(c=>c.path==='/rest/v1/rpc/alm_security_state'));
 failRpc=true;await assert.rejects(provider.validate(rec,{signal}),/^Error: ALM_BFF_AUTH_UNAVAILABLE$/);failRpc=false;
 policy.currentLevel='aal2';await assert.rejects(provider.validate(rec,{signal}),/UNAVAILABLE/);policy.currentLevel='aal1';
 await assert.rejects(provider.validate({...rec,providerSessionId:other},{signal}),/UNAVAILABLE/);
 user={...user,email_confirmed_at:null};await assert.rejects(provider.validate(rec,{signal}),/UNAVAILABLE/);user={...user,email_confirmed_at:'2026-01-01T00:00:00Z'};
 const next=await provider.refresh(rec,{signal});assert.equal(next.refreshToken,'fixture-refreshed');assert.equal(next.providerSessionId,sid);
 assert.equal(await provider.revoke({...next,providerSessionId:other},{signal}),false);assert.equal(revoked,false);
 assert.equal(await provider.revoke(next,{signal}),true);assert(revoked);
 refreshClaims={session_id:other};await assert.rejects(provider.refresh(next,{signal}),/UNAVAILABLE/);
 const cancelled=new AbortController();cancelled.abort();await assert.rejects(provider.validate(rec,{signal:cancelled.signal}),/UNAVAILABLE/);
 console.log('OK BFF Supabase adapter: actual pinned SDK, captcha login, verified JWT identity, live session RPC, AAL consistency, refresh binding and current-session revocation (fake transport).');
})().catch(error=>{console.error(error);process.exitCode=1;});
