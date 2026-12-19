'use strict';
// Real fenced/encrypted PGlite session store; deliberately fictional provider.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto'),{PGlite}=require('@electric-sql/pglite');
const B=require('../community/bff/session-security.cjs'),{createSessionStore}=require('../community/bff/session-store.cjs'),{createSessionLifecycle}=require('../community/bff/session-lifecycle.cjs'),{sensitiveInput}=require('../community/bff/sensitive-input.cjs');
const idFrom=r=>B.readSessionCookie(r.headers['Set-Cookie'].split(';')[0]);
(async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await db.exec(fs.readFileSync(path.join(__dirname,'../community/bff/session-store.review.sql'),'utf8'));
  await db.exec('set role alm_bff_runtime');
  const store=createSessionStore(db),vault=B.createVault({activeKeyId:'fixture',keys:new Map([['fixture',Buffer.alloc(32,7)]])});
  const uid=randomUUID(),sid=randomUUID(),factorId=randomUUID(),secret='ABCDEFGHIJKLMNOP234567';
  const base={userId:uid,providerSessionId:sid,accessToken:'fixture-private-access',refreshToken:'fixture-private-refresh',accessExpiresAt:Date.now()+600000};
  const input={action:'mfa-enroll',target:null,password:'fixture-only',captchaToken:'fixture-captcha',factorId:null,code:null,name:'Fixture',confirm:null};
  for(const invalid of [{...input,action:'other'},{...input,target:uid},{...input,captchaToken:''},{...input,factorId,code:null},{...input,name:'\n'},{...input,action:'delete',name:null,confirm:null}])assert.throws(()=>sensitiveInput(invalid),/INPUT/);
  let required=false,assurance='aal1',factors=[],calls=0,wrongIdentity=false;
  const provider={
   async validate(rec){return {active:true,userId:rec.userId,providerSessionId:rec.providerSessionId,assurance,mfaRequired:required,locked:false,factors};},
   async refresh(){throw Error('Unexpected refresh');},async verifyMfa(){return null;},async changeRecoveredPassword(){throw Error('Unexpected recovery');},async revoke(){return true;},
   async sensitiveAction(record,operation,args){
    calls++;
    const tokens={...base,providerSessionId:operation==='sensitive'?randomUUID():record.providerSessionId,userId:wrongIdentity?randomUUID():uid};
    if(operation==='sensitive'&&args.action==='delete')return {deleted:true};
    if(operation==='sensitive'&&args.action==='mfa-enroll')return {tokens,accepted:true,setup:{id:factorId,secret,uri:'otpauth://totp/Fixture?secret='+secret}};
    if(operation==='verifyEnrollment'&&args.code==='123456'){assurance='aal2';factors=[{id:factorId,name:'Fixture',type:'totp'}];}
    return {tokens,accepted:operation!=='verifyEnrollment'||args.code==='123456',setup:null};
   }
  };
  const make=()=>createSessionLifecycle({store,vault,provider,csrfKey:Buffer.alloc(32,8)}),svc=make();
  const recovery=idFrom(await svc.establish(base,{purpose:'recovery'}));
  assert.equal((await svc.sensitiveAction(recovery,'sensitive',input)).body.code,'ALM_BFF_REAUTH_REQUIRED');assert.equal(calls,0);
  await svc.logout(recovery);
  const old=idFrom(await svc.establish(base)),enrolled=await svc.sensitiveAction(old,'sensitive',input),pendingId=idFrom(enrolled);
  assert.notEqual(pendingId,old);assert.equal(await store.acquire(old),null);assert(enrolled.body.sensitiveAccepted);assert.equal(enrolled.body.enrollment.secret,secret);
  assert.equal(enrolled.body.pendingEnrollment.factorId,factorId);assert(enrolled.body.pendingEnrollment.expiresAt<=Date.now()+240000);
  const lease=await store.acquire(pendingId),record=vault.open(pendingId,lease.sealed).record;
  assert.notEqual(record.providerSessionId,sid);assert.deepEqual(record.pendingEnrollment,enrolled.body.pendingEnrollment);assert(!JSON.stringify(record).includes(secret));assert(!JSON.stringify(record).includes(input.password));assert(await store.commit(pendingId,lease,lease.sealed,lease.idleUntil));
  const later=make(),status=await later.status(pendingId);assert(!Object.hasOwn(status.body,'enrollment'));assert(!JSON.stringify(status.body).includes(secret));
  assert.equal((await later.sensitiveAction(pendingId,'sensitive',input)).body.code,'ALM_BFF_ENROLLMENT_PENDING');
  assert.equal((await later.sensitiveAction(pendingId,'verifyEnrollment',{factorId:randomUUID(),code:'123456'})).body.code,'ALM_BFF_REAUTH_REQUIRED');assert.equal(calls,1);
  const bad=await later.sensitiveAction(pendingId,'verifyEnrollment',{factorId,code:'000000'});assert.equal(bad.body.sensitiveAccepted,false);assert(bad.body.pendingEnrollment);
  const accepted=await later.sensitiveAction(pendingId,'verifyEnrollment',{factorId,code:'123456'}),next=idFrom(accepted);assert.notEqual(next,pendingId);assert(accepted.body.sensitiveAccepted);assert.equal(accepted.body.assurance,'aal2');assert(!Object.hasOwn(accepted.body,'pendingEnrollment'));
  assert.equal(await store.acquire(pendingId),null);
  const revoke={...input,action:'revoke',name:null,factorId,code:'123456'};
  const rotated=await later.sensitiveAction(next,'sensitive',revoke),finalId=idFrom(rotated);assert.notEqual(finalId,next);
  const deleted=await later.sensitiveAction(finalId,'sensitive',{...revoke,action:'delete',confirm:'DELETE'});assert(deleted.body.accountDeleted);assert.equal(deleted.headers['Set-Cookie'],B.clearCookie());assert.equal(await store.acquire(finalId),null);
  const another=idFrom(await svc.establish(base));wrongIdentity=true;
  await assert.rejects(svc.sensitiveAction(another,'sensitive',revoke),/UNAVAILABLE/);assert.equal(await store.acquire(another),null);
  console.log('OK BFF sensitive lifecycle: recovery denied, fresh provider/cookie binding, encrypted pending enrollment survives new instance, no secret retained, wrong factor/code refused, completion and account deletion fenced.');
 }finally{await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
