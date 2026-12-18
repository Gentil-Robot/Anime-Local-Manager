'use strict';
// Built browser bundle -> real loopback HTTP -> encrypted PGlite session
// store and fictional provider. JSDOM and cookie jar simulate the browser;
// no live Auth, real email, external HTTP, or real TLS cookie claim.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {randomUUID}=require('node:crypto'),{JSDOM}=require('jsdom'),{PGlite}=require('@electric-sql/pglite');
const B=require('../community/bff/session-security.cjs'),{createSessionStore}=require('../community/bff/session-store.cjs'),{createPreauthStore}=require('../community/bff/preauth-store.cjs'),{createSessionLifecycle}=require('../community/bff/session-lifecycle.cjs'),{createAuthRoutes}=require('../community/bff/auth-routes.cjs'),{createHttpHandler}=require('../community/bff/http-handler.cjs'),{prepare}=require('./prepare-bff-preview.cjs');
const M=require('../public/community-model');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'alm-bff-e2e-')),db=new PGlite();let server,dom;
 try{
  const out=path.join(root,'site');prepare(out);
  const bundle=fs.readFileSync(path.join(out,'web-client.js'),'utf8'),cfg=JSON.parse(fs.readFileSync(path.join(out,'community-config.json'),'utf8'));
  assert.equal(cfg.url,'https://abcdefghijklmnopqrst.supabase.co');assert(!fs.existsSync(path.join(out,'api')));assert(!fs.existsSync(path.join(out,'vercel.json')));
  assert(fs.existsSync(path.join(out,'PREVIEW-ONLY.txt')));assert(!bundle.includes('duzwwoyqproxpytmfzdx'));assert(!bundle.includes('@supabase/supabase-js'));
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await db.exec(fs.readFileSync(path.join(__dirname,'../community/bff/session-store.review.sql'),'utf8'));
  await db.exec('set role alm_bff_runtime');
  const store=createSessionStore(db),preauth=createPreauthStore(db,Buffer.alloc(32,9)),vault=B.createVault({activeKeyId:'fixture',keys:new Map([['fixture',Buffer.alloc(32,7)]])}),csrfKey=Buffer.alloc(32,8);
  const uid=randomUUID(),sid=randomUUID(),origin='https://preview.example.invalid',creds={userId:uid,providerSessionId:sid,accessToken:'fixture-private-access',refreshToken:'fixture-private-refresh',accessExpiresAt:Date.now()+600000};
  const own={profile:M.profile({id:uid,display_name:'Fixture'}),age:{available:true,recorded:true,adult:true,excludeAdult:true}};
  let confirms=0,publishes=0;
  const provider={async login(){return creds;},async signup(){return true;},async resendSignup(){return true;},async confirmSignup(){confirms++;return true;},async requestRecovery(){return true;},async verifyRecovery(){return creds;},async validate(){return {active:true,userId:uid,providerSessionId:sid,assurance:'aal1',enabled:false,mfaRequired:false,locked:false,factors:[]};},async refresh(){throw Error('Unexpected refresh');},async verifyMfa(){return null;},async changeRecoveredPassword(){throw Error('Unexpected recovery');},async revoke(){return true;},async communityAction(rec,op,args){assert.equal(rec.userId,uid);if(op==='dashboard')return {ok:true,data:{email:'fixture@example.invalid',identity:own.profile,own,notifications:{count:0,requests:[],recommendations:[]}}};if(op==='libraryPage')return {ok:true,data:{ownerId:uid,profileRevision:null,items:[{mal_id:1,owner_id:uid,favorite:false}],nextCursor:null}};if(op==='publish'){assert.deepEqual(args.favorites,[{malId:1,value:true}]);publishes++;return {ok:true,data:{ok:true}};}throw Error('Unexpected community action');}};
  const lifecycle=createSessionLifecycle({store,vault,provider,csrfKey}),router=createAuthRoutes({origin,csrfKey,preauth,provider,lifecycle});
  server=http.createServer(createHttpHandler({router,clientIdentity:()=> 'fixture-loopback'}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port,jar=new Map();let queue=Promise.resolve(),wire=[];
  function makeWindow(url){
   const page=new JSDOM('<!doctype html><body><section id="webLanding"></section><section id="webActivation" hidden></section><section id="communityPage"></section><section id="webRecovery" hidden></section></body>',{url,runScripts:'outside-only'});
   const w=page.window;w.eval(fs.readFileSync(path.join(__dirname,'../public/community-model.js'),'utf8'));w.eval(fs.readFileSync(path.join(__dirname,'../public/community-security.js'),'utf8'));w.ALM_COMMUNITY_T=k=>k;w.ALM_DESIGN={language:()=> 'fr'};
   Object.defineProperty(w.navigator,'locks',{value:{request(_name,_opts,fn){const work=queue.then(()=>fn({name:'alm-bff-auth-v1'}));queue=work.catch(()=>{});return work;}}});
   w.fetch=async(route,init={})=>{
    if(route==='/community-config.json'){assert(!w.location.hash);return new Response(JSON.stringify(cfg),{headers:{'content-type':'application/json'}});}
    assert(route.startsWith('/api/bff/'));assert(!init.headers.Authorization);wire.push(route);
    const headers={...init.headers,Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')};
    const response=await fetch(base+route,{...init,headers});
    for(const value of response.headers.getSetCookie()){const pair=value.split(';')[0],i=pair.indexOf('='),name=pair.slice(0,i);if(!pair.slice(i+1))jar.delete(name);else jar.set(name,pair.slice(i+1));}
    return response;
   };
   const legacy='sb-abcdefghijklmnopqrst-auth-token';w.localStorage.setItem(legacy,'legacy-token');w.sessionStorage.setItem(legacy+'-web-test','legacy-token');w.localStorage.setItem('unrelated','preserved');
   w.eval(bundle);return page;
  }
  dom=makeWindow(origin+'/compte.html');const w=dom.window;
  const signed=await w.ALM_COMMUNITY_API('auth','POST',{mode:'login',email:'fixture@example.invalid',password:'fixture-only',captchaToken:'fixture'});assert(signed.connected);
  assert(jar.has(B.COOKIE));assert(!JSON.stringify(signed).includes(creds.accessToken));
  const data=await w.ALM_COMMUNITY_API('status');assert.equal(data.user.id,uid);assert.equal(data.user.email,'fixture@example.invalid');
  await w.ALM_COMMUNITY_API('favorite','PUT',{malId:1,value:true});await w.ALM_COMMUNITY_API('publish','POST',{});assert.equal(publishes,1);
  assert.equal(w.localStorage.getItem('sb-abcdefghijklmnopqrst-auth-token'),null);assert.equal(w.sessionStorage.getItem('sb-abcdefghijklmnopqrst-auth-token-web-test'),null);assert.equal(w.localStorage.getItem('unrelated'),'preserved');
  await w.ALM_COMMUNITY_API('logout','POST',{});assert(!jar.has(B.COOKIE));dom.window.close();
  dom=makeWindow(origin+'/confirmation.html#type=confirmation&alm_token=fixture-confirmation-token-hash-0123456789');
  assert.equal(dom.window.location.hash,'');
  for(let i=0;i<20&&!dom.window.document.querySelector('#webActivation button');i++)await tick();
  assert.equal(confirms,0,'GET/navigation must not consume the link');
  const button=dom.window.document.querySelector('#webActivation button');assert(button);button.click();
  for(let i=0;i<100&&dom.window.document.getElementById('webActivation').textContent!=='activationSuccess';i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(confirms,1);assert.equal(dom.window.document.getElementById('webActivation').textContent,'activationSuccess');assert(!jar.has(B.COOKIE));
  console.log('OK BFF preview: isolated bundle without SDK, actual loopback HTTP and encrypted store, UI login/dashboard/publish/logout, legacy-token removal, explicit confirmation POST.');
 }finally{dom?.window.close();if(server)await new Promise(resolve=>server.close(resolve));await db.close();fs.rmSync(root,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
