'use strict';
// PGlite private schema + actual HTTP-independent router + fake provider.
// Requests are fictional and never leave the process.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const B=require('../community/bff/session-security.cjs'),{createSessionStore}=require('../community/bff/session-store.cjs'),{createPreauthStore}=require('../community/bff/preauth-store.cjs'),{createSessionLifecycle}=require('../community/bff/session-lifecycle.cjs'),{createAuthRoutes,MAX_BODY}=require('../community/bff/auth-routes.cjs');
const origin='https://preview.example.invalid',csrfKey=Buffer.alloc(32,8);
const clientIdentity='fixture-ingress-client';
const request=(path,body={},headers={})=>({path,method:'POST',headers:{origin,'content-type':'application/json','sec-fetch-site':'same-origin',...headers},rawBody:Buffer.from(JSON.stringify(body))});
const cookiePart=value=>value.split(';')[0];
(async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await db.exec(fs.readFileSync(path.join(__dirname,'../community/bff/session-store.review.sql'),'utf8'));
  const tables=['preauth_nonces','auth_rate_windows'].map(t=>'alm_bff_private.'+t);
  for(const role of ['anon','authenticated','service_role']){
   await db.exec('reset role;set role '+role);
   for(const table of tables)await assert.rejects(db.query('select * from '+table),/permission denied/);
  }
  await db.exec('reset role;set role alm_bff_runtime');
  const preauth=createPreauthStore(db,Buffer.alloc(32,9));
  const store=createSessionStore(db),vault=B.createVault({activeKeyId:'fixture',keys:new Map([['fixture',Buffer.alloc(32,7)]])});
  const uid='00000000-0000-4000-8000-000000000001',sid='00000000-0000-4000-8000-000000000002';
  const creds={userId:uid,providerSessionId:sid,accessToken:'fixture-private-access',refreshToken:'fixture-private-refresh',accessExpiresAt:Date.now()+600000};
  const factorId='00000000-0000-4000-8000-000000000004',factors=[{id:factorId,name:'Fixture',type:'totp'}];
  let logins=0,revocations=0,verifiedMfa=0,required=true;
  const provider={async login(input){logins++;assert.equal(input.captchaToken,'fixture-captcha');return creds;},async validate(){return {active:true,userId:uid,providerSessionId:sid,assurance:required?'aal1':'aal2',mfaRequired:required,locked:false,factors};},async verifyMfa(record,input){verifiedMfa++;assert.equal(input.factorId,factorId);if(input.code!=='123456')return null;required=false;return {...record,accessToken:'fixture-private-upgraded',refreshToken:'fixture-private-upgraded-refresh'};},async refresh(){throw Error('Unexpected refresh');},async revoke(){revocations++;return true;}};
  const lifecycle=createSessionLifecycle({store,vault,provider,csrfKey});
  const api=createAuthRoutes({origin,csrfKey,preauth,provider,lifecycle});
  const call=req=>api.handle(req,{clientIdentity});
  assert.equal((await call(request('/rpc/anything'))).status,404);
  assert.equal((await call(request('/bootstrap',{}, {origin:'https://other.invalid'}))).status,403);
  assert.equal((await call(request('/bootstrap',{extra:true}))).status,400);
  assert.equal((await call({...request('/bootstrap'),rawBody:Buffer.alloc(MAX_BODY+1)})).status,400);
  assert.equal((await call(request('/bootstrap',{}, {'content-length':'100'}))).status,400);
  assert.equal((await api.handle(request('/bootstrap'),{})).status,503);
  const first=await call(request('/bootstrap'));assert.equal(first.status,200);assert.equal(first.body.hasSession,false);
  const nonceCookie=cookiePart(first.headers['Set-Cookie']),nonce=B.readPreauthCookie(nonceCookie);
  assert(first.headers['Set-Cookie'].includes('HttpOnly; SameSite=Strict'));assert(!first.body.csrfToken.includes(nonce));
  assert(B.validCsrf(nonce,first.body.csrfToken,csrfKey,true));assert(!B.validCsrf(nonce,first.body.csrfToken,csrfKey));
  const login={email:'fixture@example.invalid',password:'fixture-password',captchaToken:'fixture-captcha'};
  assert.equal((await call(request('/login',{...login,access_token:'not-accepted'},{cookie:nonceCookie,'x-alm-csrf':first.body.csrfToken}))).status,400);
  assert.equal((await call(request('/login',login,{cookie:nonceCookie,'x-alm-csrf':'bad'}))).status,403);assert.equal(logins,0);
  const pair=await Promise.all([call(request('/login',login,{cookie:nonceCookie,'x-alm-csrf':first.body.csrfToken})),call(request('/login',login,{cookie:nonceCookie,'x-alm-csrf':first.body.csrfToken}))]);
  assert.deepEqual(pair.map(x=>x.status).sort(),[200,403]);assert.equal(logins,1);
  const logged=pair.find(x=>x.status===200),sessionCookie=cookiePart(logged.headers['Set-Cookie'][0]),id=B.readSessionCookie(sessionCookie);
  assert.equal(logged.headers['Set-Cookie'][1],B.clearPreauthCookie());assert(!logged.body.connected);assert(B.validCsrf(id,logged.body.csrfToken,csrfKey));assert.deepEqual(logged.body.factors,factors);
  assert(!JSON.stringify(logged.body).includes('fixture-private'));assert(!JSON.stringify(logged.body).includes(id));
  assert.equal((await call(request('/login',login,{cookie:sessionCookie,'x-alm-csrf':logged.body.csrfToken}))).status,409);
  const boot=await call(request('/bootstrap',{}, {cookie:sessionCookie}));assert(boot.body.hasSession);assert(!boot.headers['Set-Cookie']);assert(!Object.hasOwn(boot.body,'connected'));
  assert.equal((await call(request('/status',{}, {cookie:sessionCookie}))).status,403);
  const status=await call(request('/status',{}, {cookie:sessionCookie,'x-alm-csrf':boot.body.csrfToken}));assert.equal(status.status,200);assert(!status.body.connected);
  const mfaHeaders={cookie:sessionCookie,'x-alm-csrf':status.body.csrfToken};
  assert.equal((await call(request('/mfa/verify',{factorId,code:123456},mfaHeaders))).status,400);
  assert.equal((await call(request('/mfa/verify',{factorId,code:'123456'},{cookie:sessionCookie}))).status,403);
  const wrongMfa=await call(request('/mfa/verify',{factorId,code:'000000'},mfaHeaders));assert.equal(wrongMfa.status,200);assert.equal(wrongMfa.body.mfaAccepted,false);assert(!wrongMfa.body.connected);
  const mfa=await call(request('/mfa/verify',{factorId,code:'123456'},mfaHeaders));assert.equal(mfa.status,200);assert(mfa.body.connected);assert(mfa.body.mfaAccepted);assert.equal(verifiedMfa,2);
  const upgradedCookie=cookiePart(mfa.headers['Set-Cookie']);assert.notEqual(upgradedCookie,sessionCookie);
  assert.equal((await call(request('/mfa/verify',{factorId,code:'123456'},mfaHeaders))).status,409);
  assert(!JSON.stringify(mfa.body).includes('fixture-private'));
  const out=await call(request('/logout',{}, {cookie:upgradedCookie,'x-alm-csrf':mfa.body.csrfToken}));assert.equal(out.status,200);assert(out.body.providerRevoked);assert.equal(out.headers['Set-Cookie'],B.clearCookie());assert.equal(revocations,1);
  const stale=await call(request('/status',{}, {cookie:sessionCookie,'x-alm-csrf':boot.body.csrfToken}));assert.equal(stale.status,409);assert(!stale.headers['Set-Cookie']);
  // Shared rate window permits only 10 login attempts per ingress identity.
  const allowed=await Promise.all(Array.from({length:15},()=>preauth.allow('login','fixture-parallel-rate')));
  assert.equal(allowed.filter(Boolean).length,10);assert(await preauth.allow('login','fixture-different-client'));
  await db.exec('reset role');
  const rows=(await db.query('select bucket_hash from alm_bff_private.auth_rate_windows')).rows;
  assert(rows.every(x=>/^[a-f0-9]{64}$/.test(x.bucket_hash)));assert(!JSON.stringify(rows).includes(clientIdentity));
  await db.exec('update alm_bff_private.auth_rate_windows set window_until=1;set role alm_bff_runtime');
  assert(await preauth.allow('login','fixture-parallel-rate'));
  const expired=B.newSessionId();assert(await preauth.issue(expired));
  await db.exec('reset role');await db.query('update alm_bff_private.preauth_nonces set expires_at=1 where nonce_hash=$1',[B.sessionKey(expired)]);await db.exec('set role alm_bff_runtime');
  await assert.rejects(db.query('update alm_bff_private.preauth_nonces set expires_at=1'),/permission denied/);
  assert.equal(await preauth.consume(expired),false);const cleaned=await preauth.cleanup(1);assert.equal(cleaned.nonces,1);assert.equal(cleaned.rates,1);
  assert(await preauth.allow('login','fixture-parallel-rate')); // Renewed bucket remains usable.
  console.log('OK BFF auth routes: private one-use nonce, exact Origin, bounded JSON, CSRF domain separation, no bearer input/output, replay rejection, shared rate limits and cleanup (offline).');
 }finally{await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
