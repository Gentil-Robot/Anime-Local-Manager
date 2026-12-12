'use strict';
// Read-only anonymous checks. Never print response bodies, cookie values, or tokens.
const assert=require('node:assert/strict');
const target=new URL(process.argv[2]||'https://animelocalmanager.com');
if(target.protocol!=='https:'||target.username||target.password||target.search||target.hash||target.pathname!=='/'||target.port||!(/^(?:www\.)?animelocalmanager\.com$/.test(target.hostname)||/^anime-local-manager(?:-[a-z0-9-]+)?\.vercel\.app$/.test(target.hostname)))throw Error('Use an ALM HTTPS origin');
let failures=0;
function check(name,ok){console.log((ok?'OK ':'FAIL ')+name);if(!ok)failures++;}
async function get(url,method='GET'){
 const r=await fetch(url,{method,redirect:'manual',signal:AbortSignal.timeout(12000),headers:{'User-Agent':'ALM-Web-Security-Check/1.0'}});
 if(r.body)await r.body.cancel();return r;
}
async function main(){
 const http=new URL(target);http.protocol='http:';
 const redirect=await get(http);let location=null;
 try{location=new URL(redirect.headers.get('location')||'',http);}catch{}
 check('HTTP redirects to HTTPS',redirect.status>=300&&redirect.status<400&&location?.protocol==='https:'&&location.hostname===target.hostname);
 for(const route of ['/','/compte.html','/confirmation.html']){
  const r=await get(new URL(route,target)),h=r.headers;
  check(route+' HTTP 200',r.status===200);
  const hsts=h.get('strict-transport-security')||'',csp=h.get('content-security-policy')||'';
  const max=Number(hsts.match(/(?:^|;)\s*max-age=(\d+)/i)?.[1]||0);
  check(route+' HSTS',max>=31536000&&/;\s*includeSubDomains\b/i.test(hsts));
  check(route+' enforcing CSP',!!csp&&!/unsafe-inline|unsafe-eval/i.test(csp)&&/object-src\s+'none'/i.test(csp)&&/frame-ancestors\s+'none'/i.test(csp)&&/base-uri\s+'none'/i.test(csp));
  check(route+' nosniff / referrer / anti-frame',h.get('x-content-type-options')==='nosniff'&&h.get('referrer-policy')==='no-referrer'&&h.get('x-frame-options')==='DENY');
  check(route+' no-store',/\bno-store\b/i.test(h.get('cache-control')||''));
  check(route+' no runtime version header',!h.has('x-powered-by')&&!/\b(?:nginx|apache|node(?:\.js)?|express|php)\/[\d.]+/i.test(h.get('server')||''));
  for(const cookie of h.getSetCookie()){
   const name=cookie.split('=',1)[0].trim();
   if(/(?:session|auth|^sb-|^alm[-_]|^__Host-)/i.test(name)){
    const attrs=cookie.slice(cookie.indexOf(';')+1);
    check(route+' session-like cookie flags (value omitted)',/(?:^|;)\s*secure(?:;|$)/i.test(attrs)&&/(?:^|;)\s*httponly(?:;|$)/i.test(attrs)&&/(?:^|;)\s*samesite=(?:lax|strict)(?:;|$)/i.test(attrs));
   }
  }
 }
 for(const route of ['/release-manifest.json','/SOURCE-MANIFEST.json','/web-client.js.map','/vercel.json','/.env','/.git/config','/package.json','/_src','/_logs']){
  const r=await get(new URL(route,target));check(route+' not public',[401,403,404,410].includes(r.status));
 }
 console.log('Anonymous checks only: authenticated cookies, token lifecycle and browser MFA require a dedicated test account.');
 process.exitCode=failures?1:0;
}
main().catch(error=>{console.error('Check failed: '+(error.cause?.code||error.name));process.exitCode=1;});
