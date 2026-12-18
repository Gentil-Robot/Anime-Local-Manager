'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const source=read('community/web-client.js'),start=source.indexOf('function almWebSessionOptions('),end=source.indexOf('const ready=fetch(',start);
assert(start>=0&&end>start,'Web session adapter is missing');
const options=vm.runInNewContext(source.slice(start,end)+';almWebSessionOptions',{URL,Uint8Array});
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k),values};};
const url='https://abcdefghijklmnopqrst.supabase.co',legacyKey='sb-abcdefghijklmnopqrst-auth-token',local=storage(),tab=storage();
local.setItem(legacyKey,'fixture-old-session');local.setItem(legacyKey+'-code-verifier','fixture-verifier');local.setItem('language','fr');
const windowFor=(sessionStorage,localStorage=local)=>({sessionStorage,localStorage,crypto:crypto.webcrypto});
const first=options(windowFor(tab),url);
assert.equal(local.getItem(legacyKey),null);assert.equal(local.getItem(legacyKey+'-code-verifier'),null);assert.equal(local.getItem('language'),'fr');
assert.notEqual(first.storageKey,legacyKey);
first.storage.setItem(first.storageKey,'fixture-session');
assert.equal(tab.getItem(first.storageKey),'fixture-session');assert.equal(local.getItem(first.storageKey),null);
const reload=options(windowFor(tab),url);assert.equal(reload.storageKey,first.storageKey);assert.equal(reload.storage.getItem(reload.storageKey),'fixture-session');
const other=options(windowFor(storage()),url);assert.notEqual(other.storageKey,first.storageKey);assert.equal(other.storage.getItem(other.storageKey),null);
reload.storage.removeItem(reload.storageKey);assert.equal(tab.getItem(reload.storageKey),null);
const blocked={crypto:crypto.webcrypto,get localStorage(){throw Error('blocked');},get sessionStorage(){throw Error('blocked');}};
const fallback=options(blocked,url);fallback.storage.setItem(fallback.storageKey,'memory-only');assert.equal(fallback.storage.getItem(fallback.storageKey),'memory-only');fallback.storage.removeItem(fallback.storageKey);assert.equal(fallback.storage.getItem(fallback.storageKey),null);
const failure=storage(),limited=options(windowFor(failure),url);limited.storage.setItem(limited.storageKey,'before');
failure.setItem=()=>{throw Error('quota');};limited.storage.setItem(limited.storageKey,'after');
assert.equal(limited.storage.getItem(limited.storageKey),'after');assert.equal(failure.getItem(limited.storageKey),null);assert.equal(local.getItem(limited.storageKey),null);
assert(source.includes('auth:almWebSessionOptions(window,c.url)'));
assert(read('community/site/web-client.js').includes('-alm-tab'));
const cfg=JSON.parse(read('community/site/vercel.json'));
assert.equal(cfg.public,false);
const headers=Object.fromEntries(cfg.headers.find(x=>x.source==='/(.*)').headers.map(h=>[h.key.toLowerCase(),h.value]));
assert.match(headers['strict-transport-security'],/max-age=31536000; includeSubDomains/);
assert(!/\bpreload\b/.test(headers['strict-transport-security']));
assert.equal(headers['access-control-allow-origin'],'https://animelocalmanager.com');
assert.equal(headers['access-control-allow-credentials'],undefined);
assert.equal(cfg.headers.flatMap(rule=>rule.headers).filter(h=>h.key.toLowerCase()==='access-control-allow-origin').length,1);
const csp=headers['content-security-policy'];
for(const part of ["default-src 'self'","object-src 'none'","frame-ancestors 'none'","base-uri 'none'","form-action 'self'","https://challenges.cloudflare.com","https://www.youtube-nocookie.com","upgrade-insecure-requests"])assert(csp.includes(part),part);
assert(!/unsafe-inline|unsafe-eval/.test(csp));assert.equal(headers['x-content-type-options'],'nosniff');assert.equal(headers['x-frame-options'],'DENY');assert.equal(headers['referrer-policy'],'no-referrer');
for(const route of ['/compte.html','/confirmation.html','/web-client.js'])assert(cfg.headers.some(x=>x.source===route&&x.headers.some(h=>h.key==='Cache-Control'&&h.value==='no-store')));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'alm-web-hardening-'));
try{
 const from=path.join(temp,'src'),to=path.join(temp,'out');fs.mkdirSync(from);
 for(const name of ['index.html','compte.html','confirmation.html','web-client.js','vercel.json','THIRD-PARTY-NOTICES.txt','release-manifest.json','SOURCE-MANIFEST.json','.env','private.db','web-client.js.map','secret.pem'])fs.writeFileSync(path.join(from,name),'fixture');
 fs.writeFileSync(path.join(from,'community-config.json'),JSON.stringify({url,publishableKey:'sb_publishable_fixture'}));
 fs.mkdirSync(path.join(from,'assets'));fs.writeFileSync(path.join(from,'assets','anime-local-manager-logo.png'),'fixture');fs.writeFileSync(path.join(from,'assets','secret.key'),'fixture');
 fs.mkdirSync(path.join(from,'api'));fs.writeFileSync(path.join(from,'api','visitor-locale.js'),'fixture');
 const deploy=require('./prepare-web-deploy.cjs').stage;
 function sealFixture(){
  const files=fs.readdirSync(from,{recursive:true}).map(name=>name.split(path.sep).join('/')).filter(name=>name!=='release-manifest.json'&&fs.statSync(path.join(from,name)).isFile()).map(name=>{
   const bytes=fs.readFileSync(path.join(from,name));return {path:name,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
  });
  fs.writeFileSync(path.join(from,'release-manifest.json'),JSON.stringify({schema:1,files}));
 }
 sealFixture();
 const result=deploy(from,to);
 for(const name of ['index.html','web-client.js','vercel.json','community-config.json','THIRD-PARTY-NOTICES.txt','assets/anime-local-manager-logo.png','api/visitor-locale.js'])assert(result.includes(name),name);
 for(const name of ['release-manifest.json','SOURCE-MANIFEST.json','.env','private.db','web-client.js.map','secret.pem','assets/secret.key'])assert(!fs.existsSync(path.join(to,name)),name);
 assert.throws(()=>require('./prepare-web-deploy.cjs').stage(from,to),/empty/);
 const empty=path.join(temp,'blocked');
 const rejected=pattern=>{assert.throws(()=>deploy(from,empty),pattern);assert.deepEqual(fs.readdirSync(empty),[]);};
 fs.writeFileSync(path.join(from,'web-client.js'),'modified');rejected(/integrity/);
 fs.writeFileSync(path.join(from,'web-client.js'),'fixture');
 fs.writeFileSync(path.join(from,'debug.js'),'fixture');sealFixture();rejected(/Unreviewed web file/);fs.unlinkSync(path.join(from,'debug.js'));
 fs.writeFileSync(path.join(from,'index.html'),'sb_'+'secret_'+crypto.randomBytes(20).toString('hex'));sealFixture();rejected(/Private value/);
 fs.writeFileSync(path.join(from,'index.html'),'fixture');sealFixture();
 for(const bad of [{publishableKey:'sb_secret_fixture'},{captchaSiteKey:{hidden:'fixture'}},{privateKey:'fixture'}]){
  fs.writeFileSync(path.join(from,'community-config.json'),JSON.stringify({url,publishableKey:'sb_publishable_fixture',...bad}));sealFixture();rejected(/Invalid public configuration/);
 }
 fs.writeFileSync(path.join(from,'community-config.json'),JSON.stringify({url,publishableKey:'sb_publishable_fixture',publicEndpoint:url+'/functions/v1/other'}));sealFixture();rejected(/Invalid public endpoint/);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
console.log('OK web hardening: tab-scoped storage, legacy cleanup, fallback, CSP, HSTS, sensitive cache rules and allowlisted staging (offline fixtures).');
