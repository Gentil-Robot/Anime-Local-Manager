'use strict';
// Linux CI. One disposable browser profile, ephemeral TLS on loopback only.
// Use the real header, router and CSRF code with fictional identity and storage.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto'),https=require('node:https');
const {spawn,execFileSync}=require('node:child_process');
const B=require('../community/bff/session-security.cjs');
const {createHttpHandler}=require('../community/bff/http-handler.cjs');
const {createAuthRoutes}=require('../community/bff/auth-routes.cjs');
const origin='https://localhost';
const csp=require('../community/site/vercel.json').headers[0].headers.find(h=>h.key==='Content-Security-Policy').value;

// Served as an external script so the real site policy applies.
async function exercise(){
 function check(ok){if(!ok)throw Error('fixture assertion');}
 async function send(path,body={},token){
  const r=await fetch('/api/bff/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{'x-alm-csrf':token}:{})},body:JSON.stringify(body)});
  check(r.headers.get('Cache-Control').includes('no-store'));
  return {status:r.status,body:await r.json()};
 }
 try{
  check(window.isSecureContext && !window.inlineRan);
  const pre=await send('bootstrap');
  check(pre.status===200 && !pre.body.hasSession && document.cookie==='');
  const input={email:'fixture@example.invalid',password:crypto.randomUUID(),captchaToken:'fixture'};
  check((await send('login',input)).status===403);
  check((await send('login',input,pre.body.csrfToken)).status===200);
  check(document.cookie==='');
  const session=await send('bootstrap');
  check(session.body.hasSession && session.body.csrfToken!==pre.body.csrfToken);
  check((await send('status',{},pre.body.csrfToken)).status===403);
  check((await send('status',{},session.body.csrfToken)).status===200);
  check((await send('logout',{},session.body.csrfToken)).status===200);
  check((await send('status',{},session.body.csrfToken)).status===401);
  await fetch('/passed',{method:'POST'});
 }catch{await fetch('/failed',{method:'POST'});}
}
async function run(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alm-tls-'));
 let browser,server,timer;
 try{
  const key=path.join(dir,'temporary.key'),cert=path.join(dir,'temporary.crt');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',key,'-out',cert],{stdio:'ignore'});
  const tls={key:fs.readFileSync(key),cert:fs.readFileSync(cert)};
  const spki=crypto.createHash('sha256').update(new crypto.X509Certificate(tls.cert).publicKey.export({format:'der',type:'spki'})).digest('base64');
  const once=new Set(),csrfKey=crypto.randomBytes(32);
  let current=null,logins=0,validated=0,logouts=0;
  const unavailable=async()=>{throw Error('no real providers');};
  const provider={login:async()=>{logins++;return {};},signup:unavailable,resendSignup:unavailable,confirmSignup:unavailable,requestRecovery:unavailable,verifyRecovery:unavailable,revoke:unavailable};
  const lifecycle={
   async establish(){current=B.newSessionId();return {headers:{'Set-Cookie':B.cookie(current)},body:{ok:true}};},
   async status(id){assert.equal(id,current);validated++;return {body:{ok:true}};},
   async logout(id){assert.equal(id,current);current=null;logouts++;return {headers:{'Set-Cookie':B.clearCookie()},body:{ok:true}};},
   verifyMfa:unavailable,finishRecovery:unavailable,sensitiveAction:unavailable,communityAction:unavailable,resetSession:unavailable
  };
  const router=createAuthRoutes({origin,csrfKey,provider,lifecycle,preauth:{issue:id=>once.add(id),consume:id=>once.delete(id),allow:()=>true}});
  const api=createHttpHandler({router,clientIdentity:()=> 'fixture-loopback'});
  const {promise,resolve,reject}=Promise.withResolvers();
  server=https.createServer(tls,(req,res)=>{
   if(req.headers.host!=='localhost'){res.writeHead(400);res.end();return;}
   if(req.url==='/'){
    res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':csp});
    res.end('<!doctype html><title>Fixture</title><script>window.inlineRan=true</script><script src="/exercise.js"></script>');return;
   }
   if(req.url==='/exercise.js'){res.writeHead(200,{'Content-Type':'application/javascript'});res.end('('+exercise.toString()+')();');return;}
   if(req.method==='POST' && req.headers.origin===origin && ['/passed','/failed'].includes(req.url)){
    res.writeHead(204);res.end();resolve(req.url);return;
   }
   if(req.url.startsWith('/api/bff/'))return api(req,res);
   res.writeHead(404);res.end();
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  // Map localhost:443 to a random unprivileged port. Trust only this test key.
  browser=spawn('google-chrome',['--headless','--disable-background-networking','--disable-sync','--no-first-run',
    '--ignore-certificate-errors-spki-list='+spki,'--host-resolver-rules=MAP localhost:443 127.0.0.1:'+server.address().port,
    '--user-data-dir='+path.join(dir,'profile'),origin],{stdio:'ignore'});
  browser.once('error',reject);browser.once('exit',()=>reject(Error('Browser exited early')));
  timer=setTimeout(()=>reject(Error('Loopback HTTPS fixture timed out')),30000);
  assert.equal(await promise,'/passed');
  assert.equal(logins,1);assert.equal(validated,1);assert.equal(logouts,1);assert.equal(current,null);
  console.log('OK Chrome HTTPS: CSP inline refusal, HttpOnly cookie round trip, missing/stale CSRF denied, login, status, logout, no remote Auth.');
 }finally{
  clearTimeout(timer);
  if(browser?.pid && browser.exitCode===null){
   await new Promise(ok=>{browser.once('exit',ok);browser.kill();setTimeout(()=>{if(browser.exitCode===null)browser.kill('SIGKILL');ok();},3000).unref();});
  }
  server?.closeAllConnections();server?.close();
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:150});
 }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
