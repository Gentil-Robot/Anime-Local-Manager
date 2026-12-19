'use strict';
// Private store; no browser IP headers accepted here. The future ingress
// adapter must supply a trusted, normalized client identifier.
const {createHmac}=require('node:crypto');
const {sessionKey,PREAUTH_AGE}=require('./session-security.cjs');
const NONCES='alm_bff_private.preauth_nonces',RATE='alm_bff_private.auth_rate_windows';
const CLOCK='floor(extract(epoch from clock_timestamp())*1000)::bigint';
const WINDOW=5*60000,LIMITS=Object.freeze({bootstrap:30,login:10,status:120,logout:30,verifyMfa:10,requestRecovery:5,verifyRecovery:10,finishRecovery:5,signup:5,resendSignup:5,confirmSignup:10,resetSession:10,sensitive:5,verifyEnrollment:10,cancelEnrollment:10,communityRead:120,communityWrite:30,cancelLogin:30});
function createPreauthStore(executor,rateKey){
 if(!executor||typeof executor.query!=='function'||!Buffer.isBuffer(rateKey)||rateKey.length!==32)throw Error('ALM_BFF_PREAUTH_CONFIG');
 const key=Buffer.from(rateKey);
 async function rows(sql,params){
  try{const result=await executor.query(sql,params);if(!Array.isArray(result?.rows))throw Error();return result.rows;}
  catch{throw Error('ALM_BFF_PREAUTH_UNAVAILABLE');}
 }
 async function issue(id){
  return (await rows('insert into '+NONCES+' (nonce_hash,expires_at) values ($1,'+CLOCK+'+$2::bigint) on conflict do nothing returning nonce_hash',[sessionKey(id),PREAUTH_AGE*1000])).length===1;
 }
 async function consume(id){
  return (await rows('delete from '+NONCES+' where nonce_hash=$1 and expires_at>'+CLOCK+' returning nonce_hash',[sessionKey(id)])).length===1;
 }
 async function allow(action,clientIdentity){
  if(!Object.hasOwn(LIMITS,action)||typeof clientIdentity!=='string'||!clientIdentity||clientIdentity.length>128||/[\x00-\x20\x7f]/.test(clientIdentity))throw Error('ALM_BFF_PREAUTH_INPUT');
  const hash=createHmac('sha256',key).update('ALM BFF rate v1\0').update(action).update('\0').update(clientIdentity).digest('hex');
  // One row per action/client. Use the database clock to reset expired
  // counters atomically; concurrent requests cannot exceed the limit.
  const result=await rows('insert into '+RATE+' as r (bucket_hash,window_until,hits) values ($1,'+CLOCK+'+$2::bigint,1) on conflict (bucket_hash) do update set window_until=case when r.window_until<='+CLOCK+' then excluded.window_until else r.window_until end,hits=case when r.window_until<='+CLOCK+' then 1 else r.hits+1 end where r.window_until<='+CLOCK+' or r.hits<$3 returning hits',[hash,WINDOW,LIMITS[action]]);
  return result.length===1;
 }
 async function cleanup(limit=100){
  if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('ALM_BFF_PREAUTH_INPUT');
  // Nonces intentionally grant no UPDATE privilege, which FOR UPDATE
  // would require. The bounded DELETE rechecks expiry on the target row
  // so a rate window renewed concurrently is not removed by stale selection.
  const purge=async(table,id,expiry)=>(await rows('with expired as (select '+id+' from '+table+' where '+expiry+'<='+CLOCK+' order by '+expiry+','+id+' limit $1) delete from '+table+' t using expired e where t.'+id+'=e.'+id+' and t.'+expiry+'<='+CLOCK+' returning t.'+id,[limit])).length;
  return {nonces:await purge(NONCES,'nonce_hash','expires_at'),rates:await purge(RATE,'bucket_hash','window_until')};
 }
 return Object.freeze({issue,consume,allow,cleanup});
}
module.exports={createPreauthStore};
