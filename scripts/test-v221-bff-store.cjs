'use strict';
// Real PostgreSQL semantics in an ephemeral PGlite instance. No external
// network, production auth schema, account data, keys or tokens.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const B=require('../community/bff/session-security.cjs'),{createSessionStore}=require('../community/bff/session-store.cjs');
(async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await db.exec(fs.readFileSync(path.join(__dirname,'../community/bff/session-store.review.sql'),'utf8'));
  const table='alm_bff_private.session_records',owner=()=>db.exec('reset role'),runtime=()=>db.exec('set role alm_bff_runtime');
  for(const role of ['anon','authenticated','service_role']){
   await owner();await db.exec('set role '+role);
   await assert.rejects(db.query('select * from '+table),/permission denied/);
   await assert.rejects(db.query("delete from "+table),/permission denied/);
  }
  await owner();
  const vault=B.createVault({activeKeyId:'fixture',keys:new Map([['fixture',Buffer.alloc(32,7)]])});
  const time=Date.now(),absolute=time+3600000,idle=time+600000;
  const record={schema:1,assurance:'aal1',purpose:'normal',userId:'00000000-0000-4000-8000-000000000001',providerSessionId:'00000000-0000-4000-8000-000000000002',accessToken:'fixture-access',refreshToken:'fixture-refresh',accessExpiresAt:time+300000,createdAt:time,lastSeenAt:time,absoluteExpiresAt:absolute};
  const store=createSessionStore(db),id=B.newSessionId(),next=B.newSessionId(),payload=vault.seal(id,record);
  await runtime();
  assert.equal(await store.insert(id,payload,absolute,idle),true);
  assert.equal(await store.insert(id,payload,absolute,idle),false);
  assert.equal(await store.insert(B.newSessionId(),payload,time+B.MAX_AGE_MS+60000,idle),false);
  await assert.rejects(store.insert(B.newSessionId(),'raw-token',absolute,idle),/ALM_BFF_STORE_INPUT/);
  const claims=await Promise.all([store.acquire(id),store.acquire(id)]),lease=claims.find(Boolean);
  assert.equal(claims.filter(Boolean).length,1);assert.equal(vault.open(id,lease.sealed).record.refreshToken,'fixture-refresh');
  assert.equal(await store.commit(id,{...lease,revision:lease.revision+1},payload,idle),false);
  assert.equal(await store.commit(id,lease,payload,absolute+1),false);
  assert.equal(await store.commit(id,lease,payload,idle),true);
  const second=await store.acquire(id);assert(second&&second.revision>lease.revision);
  assert.equal(await store.commit(id,lease,payload,idle),false);
  const nextPayload=vault.seal(next,record);
  assert.equal(await store.insert(next,nextPayload,absolute,idle),true);
  await assert.rejects(store.rotate(id,second,next,nextPayload,idle),/^Error: ALM_BFF_STORE_UNAVAILABLE$/);
  assert.equal(await store.revoke(next),true);
  assert.equal(await store.rotate(id,second,next,nextPayload,idle),true);
  assert.equal(await store.acquire(id),null);
  const third=await store.acquire(next);assert.equal(third.absoluteUntil,absolute);
  assert.equal(vault.open(next,third.sealed).record.userId,record.userId);
  assert.equal(await store.revoke(next),true);
  assert.equal(await store.commit(next,third,nextPayload,idle),false,'Late refresh cannot resurrect logged-out session');
  assert.equal(await store.acquire(next),null);
  const orphan=B.newSessionId(),orphanPayload=vault.seal(orphan,record);
  assert(await store.insert(orphan,orphanPayload,absolute,idle));
  const orphanLease=await store.acquire(orphan);assert(orphanLease);
  await owner();await db.query('update '+table+' set lease_until=1 where session_hash=$1',[B.sessionKey(orphan)]);
  await runtime();assert.equal(await store.acquire(orphan),null,'No replay after ambiguous expired lease');
  assert.equal(await store.commit(orphan,orphanLease,orphanPayload,idle),false);
  const another=B.newSessionId();assert(await store.insert(another,vault.seal(another,record),absolute,idle));
  await owner();await db.query('update '+table+' set idle_until=1 where session_hash=$1',[B.sessionKey(another)]);
  await runtime();assert.equal(await store.cleanup(1),1);assert.equal(await store.cleanup(1),1);assert.equal(await store.cleanup(100),0);
  assert.equal(await store.acquire(orphan),null);assert.equal(await store.acquire(another),null);
  const abandoned=B.newSessionId(),abandonedPayload=vault.seal(abandoned,record);
  assert(await store.insert(abandoned,abandonedPayload,absolute,idle));const a=await store.acquire(abandoned);
  assert.equal(await store.abandon(abandoned,{...a,revision:a.revision+1}),false);
  assert.equal(await store.abandon(abandoned,a),true);assert.equal(await store.commit(abandoned,a,abandonedPayload,idle),false);
  await owner();
  assert.equal((await db.query('select count(*)::int as n from '+table)).rows[0].n,0);
  assert.equal((await db.query("select rolbypassrls from pg_roles where rolname='alm_bff_runtime'")).rows[0].rolbypassrls,false);
  console.log('OK BFF PostgreSQL store: private ACL/RLS, bounded expiry, exclusive fenced lease, atomic rotation, collision rollback, no logout resurrection, fail-closed orphan cleanup.');
 }finally{await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
