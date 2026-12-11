'use strict';
// Offline lifecycle test: real encrypted store and a fake Auth provider.
// No network or browser JWT, and no production data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const B=require('../community/bff/session-security.cjs'),{createSessionStore}=require('../community/bff/session-store.cjs'),{createSessionLifecycle}=require('../community/bff/session-lifecycle.cjs');
const idFrom=response=>B.readSessionCookie(response.headers['Set-Cookie'].split(';')[0]);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
(async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await db.exec(fs.readFileSync(path.join(__dirname,'../community/bff/session-store.review.sql'),'utf8'));
  await db.exec('set role alm_bff_runtime');
  const store=createSessionStore(db),vault=B.createVault({activeKeyId:'fixture',keys:new Map([['fixture',Buffer.alloc(32,7)]])});
  const csrfKey=Buffer.alloc(32,8),uid='00000000-0000-4000-8000-000000000001',sid='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003';
  const factorId='00000000-0000-4000-8000-000000000004',factors=[{id:factorId,name:'Fixture',type:'totp'}];
  let assurance='aal1',required=true,refreshes=0,revocations=0,refreshGate=null,validateGate=null,wrong=false;
  const provider={
   async validate(record,{signal}){assert(!signal.aborted);if(validateGate){validateGate.entered.resolve();await validateGate.release.promise;}return {active:true,userId:wrong?other:record.userId,providerSessionId:record.providerSessionId,assurance,mfaRequired:required,locked:false,factors};},
   async refresh(record,{signal}){refreshes++;assert(!signal.aborted);if(refreshGate){refreshGate.entered.resolve();await refreshGate.release.promise;}return {...record,accessToken:'fixture-renewed-access',refreshToken:'fixture-renewed-refresh',accessExpiresAt:Date.now()+600000};},
   async verifyMfa(record,input){assert.equal(input.factorId,factorId);if(input.code!=='123456')return null;assurance='aal2';required=false;return {...record,accessToken:'fixture-mfa-access',refreshToken:'fixture-mfa-refresh'};},
   async changeRecoveredPassword(record,password){assert.equal(record.purpose,'recovery');assert.equal(password,'Fictional-verified-987!');return {passwordChanged:true,providerRevoked:true};},
   async revoke(){revocations++;return true;}
  };
  const make=()=>createSessionLifecycle({store,vault,provider,csrfKey,timeoutMs:10000});
  const service=make();
  const tokens={userId:uid,providerSessionId:sid,accessToken:'fixture-original-access',refreshToken:'fixture-original-refresh',accessExpiresAt:Date.now()+30000};
  const first=await service.establish(tokens),id=idFrom(first);
  assert(id);assert.equal(first.body.connected,false);assert.equal(first.body.mfaRequired,true);assert(B.validCsrf(id,first.body.csrfToken,csrfKey));
  assert(!JSON.stringify(first.body).includes('fixture-original'));assert(!JSON.stringify(first.body).includes(id));
  refreshGate={entered:deferred(),release:deferred()};const inFlight=service.status(id);
  await refreshGate.entered.promise;
  await assert.rejects(make().status(id),/ALM_BFF_SESSION_UNAVAILABLE/);
  refreshGate.release.resolve();const refreshed=await inFlight;refreshGate=null;
  assert.equal(refreshes,1);assert(!refreshed.headers['Set-Cookie']);assert(!JSON.stringify(refreshed.body).includes('fixture-renewed'));
  const rejected=await service.verifyMfa(id,{factorId,code:'000000'});assert.equal(rejected.body.mfaAccepted,false);assert(!rejected.headers['Set-Cookie']);assert(!rejected.body.connected);
  const upgraded=await service.verifyMfa(id,{factorId,code:'123456'}),next=idFrom(upgraded);assert(upgraded.body.mfaAccepted);assert(next&&next!==id);assert(upgraded.body.connected);
  assert(!B.validCsrf(next,first.body.csrfToken,csrfKey));assert(B.validCsrf(next,upgraded.body.csrfToken,csrfKey));
  await assert.rejects(service.status(id),/ALM_BFF_SESSION_UNAVAILABLE/);
  assert.equal((await service.status(next)).body.assurance,'aal2');
  const recovery=await service.establish({...tokens,accessExpiresAt:Date.now()+600000},{purpose:'recovery'}),recoveryId=idFrom(recovery);
  assert(recovery.body.recovery);assert(!recovery.body.connected);
  assert(recovery.headers['Set-Cookie'].includes('Max-Age=600'));
  assert(!(await service.status(recoveryId)).body.connected);
  assert.deepEqual((await service.status(recoveryId)).body.factors,[]);
  assert.equal((await service.verifyMfa(recoveryId,{factorId,code:'123456'})).body.mfaAccepted,false);
  const closed=await service.logout(recoveryId);assert(closed.body.providerRevoked);assert.equal(revocations,1);
  assert.equal(closed.headers['Set-Cookie'],B.clearCookie());
  const invalid=await service.establish({...tokens,accessExpiresAt:Date.now()+600000}),invalidId=idFrom(invalid);
  wrong=true;await assert.rejects(service.status(invalidId),/ALM_BFF_SESSION_UNAVAILABLE/);wrong=false;
  assert.equal(await store.acquire(invalidId),null,'Provider identity mismatch removes local record');
  // A status worker may rotate the cookie. Logout cannot truthfully clear
  // the old identifier while that worker owns the lease. Retry on the new ID.
  assurance='aal1';required=true;
  validateGate={entered:deferred(),release:deferred()};const late=service.status(next);
  await validateGate.entered.promise;
  await assert.rejects(make().logout(next),/ALM_BFF_SESSION_UNAVAILABLE/);
  validateGate.release.resolve();const downgraded=await late;validateGate=null;
  const replacement=idFrom(downgraded);assert(replacement&&replacement!==next);
  await assert.rejects(make().logout(next),/ALM_BFF_SESSION_UNAVAILABLE/);
  const logout=await make().logout(replacement);assert(logout.body.localRevoked);assert(logout.body.providerRevoked);
  assert.equal(await store.acquire(next),null);assert.equal(await store.acquire(replacement),null);
  // A normal session cannot turn into a recovery session by posting a
  // password. A provider-verified recovery record may complete only once.
  const resetPassword='Fictional-verified-987!';
  const ordinary=await service.establish({...tokens,accessExpiresAt:Date.now()+600000}),ordinaryId=idFrom(ordinary);
  assert.equal((await service.finishRecovery(ordinaryId,resetPassword)).body.code,'ALM_BFF_RECOVERY_REQUIRED');
  await service.logout(ordinaryId);
  assurance='aal1';required=true;
  const recoveryPending=await service.establish({...tokens,accessExpiresAt:Date.now()+600000},{purpose:'recovery'}),pendingId=idFrom(recoveryPending);
  assert(recoveryPending.body.recovery);assert(!recoveryPending.body.connected);assert.deepEqual(recoveryPending.body.factors,factors);
  assert.equal((await service.finishRecovery(pendingId,resetPassword)).body.code,'ALM_BFF_MFA_REQUIRED');
  const recoveredMfa=await service.verifyMfa(pendingId,{factorId,code:'123456'}),recoveredId=idFrom(recoveredMfa);
  assert(recoveredMfa.body.mfaAccepted);assert(recoveredMfa.body.recovery);assert(!recoveredMfa.body.connected);
  const completed=await service.finishRecovery(recoveredId,resetPassword);
  assert.deepEqual(completed.body,{ok:true,connected:false,passwordChanged:true,providerRevoked:true});assert.equal(completed.headers['Set-Cookie'],B.clearCookie());
  await assert.rejects(service.finishRecovery(recoveredId,resetPassword),/UNAVAILABLE/);
  const timed=await service.establish({...tokens,accessExpiresAt:Date.now()+600000}),timedId=idFrom(timed);
  const slow={...provider,validate:async()=>new Promise(()=>{})};
  const timeout=createSessionLifecycle({store,vault,provider:slow,csrfKey,timeoutMs:20});
  await assert.rejects(timeout.status(timedId),/ALM_BFF_SESSION_UNAVAILABLE/);
  assert.equal(await store.acquire(timedId),null);
  console.log('OK BFF lifecycle: verified identity, no bearer response, exclusive refresh, MFA cookie rotation, recovery isolation, logout fencing, bounded provider timeout.');
 }finally{await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
