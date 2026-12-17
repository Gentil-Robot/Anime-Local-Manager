'use strict';
// No OS credentials, real accounts, external hosts or installed profile.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const {EventEmitter}=require('node:events');
const C=require('../lib/config-secrets'),D=require('../lib/desktop-session');
const {createServerProcess}=require('../lib/server-process');
const configKey=randomBytes(32).toString('base64'),token=randomBytes(32).toString('hex');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alm-key-boundary-'));
try{
 const file=path.join(dir,'config.json');
 const config={theme:'night',betaseriesApiKey:randomBytes(20).toString('hex'),malClientId:randomBytes(20).toString('hex'),language:'fr'};
 fs.writeFileSync(file,JSON.stringify(config));
 const before=fs.readFileSync(file);
 assert.equal(C.migrate(file,null),false);
 assert.throws(()=>C.migrate(file,'bad'),/ALM_CONFIG_KEY_INVALID/);
 assert(before.equals(fs.readFileSync(file)));
 assert.equal(C.migrate(file,configKey),true);
 assert.deepEqual(fs.readdirSync(dir),['config.json']);
 const bytes=fs.readFileSync(file),data=JSON.parse(bytes);
 assert(!bytes.includes(config.betaseriesApiKey)&&!bytes.includes(config.malClientId));
 assert.deepEqual(C.unseal(data,configKey),config);
 if(process.platform!=='win32')assert.equal(fs.statSync(file).mode&0o077,0);
 assert.equal(C.migrate(file,configKey),false);
 assert.throws(()=>C.migrate(file,randomBytes(32).toString('base64')),/ALM_CONFIG_AUTHENTICATION/);
 assert(bytes.equals(fs.readFileSync(file)));
 for(const broken of [null,{}, {...data.__protected,tag:Buffer.alloc(12).toString('base64')},
    {...data.__protected,iv:data.__protected.iv+' '},{...data.__protected,extra:true}]){
  assert.throws(()=>C.unseal({...data,__protected:broken},configKey),/ALM_CONFIG_FORMAT/);
 }
 assert.throws(()=>C.unseal({...data,betaseriesApiKey:'ignored'},configKey),/ALM_CONFIG_FORMAT/);
 const prefs=C.portable({...config,__protected:data.__protected,refreshToken:token,metadataUrl:'https://example.invalid/file',metadataManifestUrl:'https://example.invalid/manifest'});
 assert.deepEqual(prefs,{theme:'night',language:'fr'});
 assert.deepEqual({...config,...prefs},config);
 fs.writeFileSync(file,'{');
 assert.throws(()=>C.migrate(file,configKey),/ALM_CONFIG_READ_FAILED/);
 assert.equal(fs.readFileSync(file,'utf8'),'{');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
const origin='http://127.0.0.1:3123',header='x-alm-desktop-session';
let hook,active={origin,token};
const frame={},contents={id:42,mainFrame:frame,isDestroyed:()=>false,getURL:()=>origin+'/',session:{webRequest:{onBeforeSendHeaders(_,fn){hook=fn;}}}};
D.attach(contents,()=>active);
function request(url,extra={}){
 let result;
 hook({url,webContentsId:42,frame,requestHeaders:{'X-Alm-Desktop-Session':'untrusted',Accept:'*/*'},...extra},r=>{result=r.requestHeaders;});
 assert.equal(result.Accept,'*/*');assert(!Object.hasOwn(result,'X-Alm-Desktop-Session'));
 return result[header];
}
assert(request(origin+'/api/animes')===token);
assert(request(origin+'/images/one.webp')===token);
for(const route of [origin+'/',origin+'/api-other','http://127.0.0.1:3124/api/animes','https://example.invalid/api/animes'])assert.equal(request(route),undefined);
for(const extra of [{webContentsId:5},{webContentsId:undefined},{frame:{}}])assert.equal(request(origin+'/api/status',extra),undefined);
active=null;assert.equal(request(origin+'/api/animes'),undefined);
const guard=D.guard(token);
for(const value of [undefined,'',token+','+token,randomBytes(32).toString('hex'),token]){
 const req={headers:{[header]:value,cookie:'alm_session='+token}},res={setHeader(){},status(s){this.s=s;return this;},json(){return this.s;}};
 assert.equal(guard(req,res,()=>200),value===token?200:403);
 assert(!Object.hasOwn(req.headers,header));
}
const child=new EventEmitter(),sent=[];child.postMessage=data=>sent.push(data);
const original=process.env.ALM_CONFIG_KEY;
try{
 process.env.ALM_CONFIG_KEY=configKey;
 createServerProcess({fork(name,args,options){
  assert.equal(path.basename(name),'desktop-host.js');assert(!('ALM_CONFIG_KEY' in options.env));
  assert(!('ALM_SESSION_TOKEN' in options.env));assert(!JSON.stringify(args).includes(token));
  return child;
 }},{credentials:{token,configKey}});
 assert.equal(sent.length,1);
 const parentPort=new EventEmitter(),order=[];
 const boot=fs.readFileSync(path.join(__dirname,'../lib/desktop-host.js'),'utf8');
 require('node:vm').runInNewContext(boot,{process:{parentPort},require:name=>{
  order.push(name);
  if(name==='./desktop-session')return D;
  if(name==='./server-host')return {};
  throw Error('Unexpected dependency');
 }});
 assert.deepEqual(order,[]);
 parentPort.emit('message',{data:sent[0]});
 parentPort.emit('message',{data:sent[0]});
 assert.deepEqual(order,['./desktop-session','./server-host']);
 assert.throws(()=>D.init(sent[0]),/INVALID/);
 const received=D.take();assert(received.token===token&&received.configKey===configKey);
 assert.throws(()=>D.take(),/REUSED/);
}finally{if(original==null)delete process.env.ALM_CONFIG_KEY;else process.env.ALM_CONFIG_KEY=original;}
console.log('OK desktop boundary: one-time private bootstrap, window isolation, guard, migration, tamper rejection, non-portable credentials.');
