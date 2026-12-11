'use strict';
// A server-only PostgreSQL store, tested against local PGlite. The executor
// must belong to a dedicated least-privilege role; never use the browser SDK
// or a service-role client. No production connection is created here.
const {randomUUID}=require('node:crypto');
const {sessionKey,MAX_AGE_MS,IDLE_MS}=require('./session-security.cjs');
const TABLE='alm_bff_private.session_records';
const CLOCK='floor(extract(epoch from clock_timestamp())*1000)::bigint';
const LEASE_MS=30000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function invalid(){throw Error('ALM_BFF_STORE_INPUT');}
function sealed(value){
 if(typeof value!=='string'||value.length<40||value.length>65536||!/^v1\.[A-Za-z0-9_-]{1,24}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/.test(value))invalid();
 return value;
}
function timestamp(value){if(!Number.isSafeInteger(value)||value<1)invalid();return value;}
function fence(lease){
 if(!lease||typeof lease.leaseId!=='string'||!UUID.test(lease.leaseId)||!Number.isSafeInteger(lease.revision)||lease.revision<1)invalid();
 return [lease.leaseId,lease.revision];
}
function createSessionStore(executor){
 if(!executor||typeof executor.query!=='function')invalid();
 // Never let a DB/driver error expose a session record or query parameter.
 async function rows(sql,params=[]){
  try{const result=await executor.query(sql,params);if(!Array.isArray(result?.rows))throw Error();return result.rows;}
  catch{throw Error('ALM_BFF_STORE_UNAVAILABLE');}
 }
 async function insert(id,payload,absoluteUntil,idleUntil){
  const absolute=timestamp(absoluteUntil),idle=timestamp(idleUntil);
  if(idle>absolute)invalid();
  const result=await rows(
   'insert into '+TABLE+' (session_hash,sealed,absolute_until,idle_until) select $1,$2,$3::bigint,$4::bigint where $3::bigint>'+CLOCK+' and $3::bigint<='+CLOCK+'+$5::bigint and $4::bigint>'+CLOCK+' and $4::bigint<='+CLOCK+'+$6::bigint on conflict do nothing returning session_hash',
   [sessionKey(id),sealed(payload),absolute,idle,MAX_AGE_MS,IDLE_MS]);
  return result.length===1;
 }
 async function acquire(id){
  const leaseId=randomUUID();
  // Never take over an expired lease. A crashed worker may already have
  // rotated the provider refresh token. Fail closed and require re-login;
  // cleanup removes the orphan rather than replaying a possibly used token.
  const result=await rows(
   'update '+TABLE+' set lease_id=$2,lease_until='+CLOCK+'+$3::bigint,revision=revision+1 where session_hash=$1 and absolute_until>'+CLOCK+' and idle_until>'+CLOCK+' and lease_id is null returning sealed,revision,absolute_until,idle_until,lease_until',
   [sessionKey(id),leaseId,LEASE_MS]);
  if(!result.length)return null;
  const row=result[0];
  return {leaseId,revision:Number(row.revision),sealed:row.sealed,absoluteUntil:Number(row.absolute_until),idleUntil:Number(row.idle_until),leaseUntil:Number(row.lease_until)};
 }
 async function commit(id,lease,payload,idleUntil){
  const [leaseId,revision]=fence(lease),idle=timestamp(idleUntil);
  // Compare-and-swap only. A concurrent logout deletes the row and this
  // operation can never recreate it. The absolute deadline cannot increase.
  const result=await rows(
   'update '+TABLE+' set sealed=$4,idle_until=$5::bigint,lease_id=null,lease_until=null where session_hash=$1 and lease_id=$2 and revision=$3 and lease_until>'+CLOCK+' and absolute_until>'+CLOCK+' and idle_until>'+CLOCK+' and $5::bigint>'+CLOCK+' and $5::bigint<=absolute_until and $5::bigint<='+CLOCK+'+$6::bigint returning session_hash',
   [sessionKey(id),leaseId,revision,sealed(payload),idle,IDLE_MS]);
  return result.length===1;
 }
 async function rotate(id,lease,nextId,payload,idleUntil){
  const [leaseId,revision]=fence(lease),oldKey=sessionKey(id),nextKey=sessionKey(nextId),idle=timestamp(idleUntil);
  if(oldKey===nextKey)invalid();
  // One atomic statement, preserves the absolute deadline. An ID collision
  // fails the statement and rolls back deletion; no ON CONFLICT swallow.
  const result=await rows(
   'with prior as (delete from '+TABLE+' where session_hash=$1 and lease_id=$2 and revision=$3 and lease_until>'+CLOCK+' and absolute_until>'+CLOCK+' and idle_until>'+CLOCK+' and $6::bigint>'+CLOCK+' and $6::bigint<=absolute_until and $6::bigint<='+CLOCK+'+$7::bigint returning absolute_until) insert into '+TABLE+' (session_hash,sealed,absolute_until,idle_until) select $4,$5,absolute_until,$6::bigint from prior returning session_hash',
   [oldKey,leaseId,revision,nextKey,sealed(payload),idle,IDLE_MS]);
  return result.length===1;
 }
 async function revoke(id){
  return (await rows('delete from '+TABLE+' where session_hash=$1 returning session_hash',[sessionKey(id)])).length===1;
 }
 async function abandon(id,lease){
  const [leaseId,revision]=fence(lease);
  return (await rows('delete from '+TABLE+' where session_hash=$1 and lease_id=$2 and revision=$3 returning session_hash',[sessionKey(id),leaseId,revision])).length===1;
 }
 async function discardUnavailable(id){
  // Never delete a live row or a live lease. Expired/ambiguous leases
  // cannot be reused, and their fenced commits cannot resurrect a row.
  const key=sessionKey(id);
  const removed=await rows('delete from '+TABLE+' where session_hash=$1 and (absolute_until<='+CLOCK+' or idle_until<='+CLOCK+' or lease_until<='+CLOCK+') returning session_hash',[key]);
  if(removed.length)return true;
  return (await rows('select 1 from '+TABLE+' where session_hash=$1',[key])).length===0;
 }
 async function cleanup(limit=100){
  if(!Number.isSafeInteger(limit)||limit<1||limit>100)invalid();
  const result=await rows('with expired as (select session_hash from '+TABLE+' where absolute_until<='+CLOCK+' or idle_until<='+CLOCK+' or lease_until<='+CLOCK+' order by absolute_until,session_hash limit $1 for update skip locked) delete from '+TABLE+' s using expired e where s.session_hash=e.session_hash returning s.session_hash',[limit]);
  return result.length;
 }
 return Object.freeze({insert,acquire,commit,rotate,revoke,abandon,discardUnavailable,cleanup});
}
module.exports={createSessionStore,LEASE_MS};
