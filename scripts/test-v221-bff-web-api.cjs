'use strict';
// Existing ALM UI contract, real Node HTTP boundary and simulated browser
// transport. No live accounts, network provider or production deployment.
const assert=require('node:assert/strict'),http=require('node:http'),{randomUUID}=require('node:crypto');
const M=require('../public/community-model'),{createWebApi}=require('../community/bff/web-api.cjs'),{createHttpHandler}=require('../community/bff/http-handler.cjs');
(async()=>{
 const owner=randomUUID(),other=randomUUID(),attempt=randomUUID(),factorId=randomUUID();
 const session={connected:true,user:{id:owner},authAttemptId:attempt,mfaEnabled:true,mfaRequired:false,locked:false,assurance:'aal2',factors:[{id:factorId,name:'Fixture',type:'totp'}]};
 const own={profile:{...M.profile({id:owner,display_name:'Fixture'}),updated_at:null},age:{available:true,recorded:true,adult:true,excludeAdult:true}};
 let active={...session},calls=[],logged=false;
 const response=body=>({status:200,body});
 const transport={
  async call(action,input,expected){calls.push({action,input,expected});if(action==='status')return response(active);if(action==='login'){logged=true;return response(active);}if(action==='cancelLogin')return response({ok:true,cancelled:false});if(action==='verifyMfa')return response({...active,mfaAccepted:true});if(action==='logout')return response({ok:true,providerRevoked:true});throw Error('Unexpected auth');},
  async withCommunityReads(expected,fn){return fn((action,input)=>this.community(action,input,expected));},
  async community(action,input,expected){calls.push({action,input,expected});if(expected!==active.authAttemptId)return response({ok:false,code:'ALM_BFF_SESSION_CHANGED'});if(action==='dashboard')return response({...active,communityData:{email:'fixture@example.invalid',identity:own.profile,own,notifications:{count:0}}});if(action==='own')return response({...active,communityData:own});if(action==='libraryPage')return response({...active,communityData:{ownerId:owner,profileRevision:null,items:[{mal_id:1,owner_id:owner,favorite:false}],nextCursor:null}});if(action==='publish')return response({...active,communityData:{ok:true}});if(action==='saveProfile')return response({...active,communityData:{...own,profile:{...own.profile,...input.profile}}});throw Error('Unexpected community action');}
 };
 const web=createWebApi({transport,model:M,config:{captchaSiteKey:'fixture'}});
 const signed=await web.api('auth','POST',{mode:'login',email:'fixture@example.invalid',password:'fixture-only',captchaToken:'fixture'});assert(logged);assert.equal(signed.authAttemptId,attempt);
 const status=await web.api('status');assert(status.connected);assert.equal(status.user.email,'fixture@example.invalid');assert.equal(status.mfa.attemptId,attempt);
 assert((await web.api('favorite','PUT',{malId:1,value:true})).items[0].favorite);
 assert((await web.api('status')).own.items[0].favorite);
 await web.api('publish','POST',{});const published=calls.find(c=>c.action==='publish');assert.deepEqual(published.input.favorites,[{malId:1,value:true}]);assert.equal(published.expected,attempt);
 await assert.rejects(web.api('mfa/verify','POST',{attemptId:other,factorId,code:'123456'}),/SESSION_EXPIRED/);
 active={...active,user:{id:other},authAttemptId:randomUUID()};
 await assert.rejects(web.api('profile','PUT',{display_name:'Wrong account'}),/SESSION_CHANGED/);
 const cancel=await web.api('mfa/cancel','POST',{attemptId:attempt});assert(cancel.ok);
 // Exercise real request/response framing on a loopback-only socket.
 let invoked=0;
 const server=http.createServer(createHttpHandler({clientIdentity:()=> 'fixture-loopback',router:{async handle(req,context){invoked++;assert.equal(context.clientIdentity,'fixture-loopback');assert.equal(req.path,'/bootstrap');assert.equal(req.rawBody.toString(),'{}');return {status:200,headers:{'Set-Cookie':['first=value; HttpOnly; Secure','second=value; HttpOnly; Secure']},body:{ok:true}};}}}));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const url='http://127.0.0.1:'+server.address().port;
  const result=await fetch(url+'/api/bff/bootstrap',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  assert.equal(result.status,200);assert.equal(result.headers.getSetCookie().length,2);assert.match(result.headers.get('cache-control'),/no-store/);assert.deepEqual(await result.json(),{ok:true});
  assert.equal((await fetch(url+'/api/bff/bootstrap')).status,405);
  assert.equal((await fetch(url+'/api/bff/bootstrap?x=1',{method:'POST',body:'{}'})).status,404);
  assert.equal((await fetch(url+'/api/bff/bootstrap',{method:'POST',body:'x'.repeat(17000)})).status,413);
  assert.equal(result.headers.get('x-frame-options'),'DENY');
  assert.match(result.headers.get('content-security-policy'),/default-src 'none'/);
  assert.equal(result.headers.get('cross-origin-resource-policy'),'same-origin');
  for(const name of ['Authorization','Proxy-Authorization','apikey','X-HTTP-Method-Override','X-Method-Override']){
   const declined=await fetch(url+'/api/bff/bootstrap',{method:'POST',headers:{'content-type':'application/json',[name]:'fixture'},body:'{}'});
   assert.equal(declined.status,400);assert.match(declined.headers.get('cache-control'),/no-store/);
  }
  assert.equal((await fetch(url+'/api/bff/bootstrap',{method:'POST',headers:{'content-type':'text/plain'},body:'{}'})).status,415);
  assert.equal(invoked,1);
 }finally{await new Promise(resolve=>server.close(resolve));}
 console.log('OK BFF existing UI API and HTTP boundary: memory drafts, expected attempt binding, old modal cancellation, multiple cookies, bounded HTTP body, no-store.');
})().catch(error=>{console.error(error);process.exitCode=1;});
