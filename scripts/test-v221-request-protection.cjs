'use strict';
// All inputs are synthetic. No network, stored secrets or real user profile.
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {EventEmitter} = require('node:events');
const {createLimiter,securityEvents,accepts} = require('../lib/request-protection');
const {seal,unseal} = require('../lib/config-secrets');
const {publicBackupError}=require('../lib/restoration');
assert.equal(publicBackupError(Error('private fixture detail')).error,'ALM_BACKUP_FORMAT');
assert.equal(publicBackupError(Error('ALM_BACKUP_NEWS_RESTORE_FAILED')).error,'ALM_BACKUP_NEWS_RESTORE_FAILED');
const config = {theme:'light',betaseriesApiKey:randomBytes(20).toString('hex')};
assert.throws(()=>seal(config,undefined),/ALM_CONFIG_KEY_UNAVAILABLE/);
assert.throws(()=>seal(config,'invalid'),/ALM_CONFIG_KEY_INVALID/);
assert.deepEqual(seal({theme:'light',betaseriesApiKey:''},null),{theme:'light',betaseriesApiKey:''});
const key = randomBytes(32).toString('base64');
const sealed = seal(config,key);
assert(!JSON.stringify(sealed).includes(config.betaseriesApiKey));
assert.deepEqual(unseal(sealed,key),config);
assert.throws(()=>unseal(sealed,randomBytes(32).toString('base64')),/ALM_CONFIG_AUTHENTICATION/);
let time=0;
const limit=createLimiter(()=>time);
function request(path,method='POST') {
  const res={setHeader(name,value){assert.equal(name,'Retry-After');assert(Number(value)>0);},
    status(value){this.value=value;return this;},json(body){assert.equal(body.code,'ALM_RATE_LIMIT');return this.value;}};
  return limit({path,method},res,()=>200);
}
for (const [path,count] of [['/api/community/auth',12],['/api/community/recovery',5],['/api/backup/preview',20]]) {
  for(let i=0;i<count;i++)assert.equal(request(path),200);
  assert.equal(request(path.toUpperCase()+'/'),429);
  assert.equal(request(path,'GET'),200);
}
assert.equal(request('/api/community/logout'),200);
assert.equal(request('/api/community/mfa/verify'),429);
assert.equal(request('/api/community/resend'),429);
assert.equal(request('/api/animes'),200);
time=60000;
assert.equal(request('/api/community/auth'),200);
const logs=[],observe=securityEvents('desktop',record=>logs.push(record),()=>time);
for(let i=0;i<1100;i++){
  const res=new EventEmitter();
  res.statusCode=403;
  res.cookie=config.betaseriesApiKey;
  observe(res);res.emit('finish');res.emit('finish');
}
assert.deepEqual(logs.map(row=>row.count),[1,5,20,100,500]);
assert(!JSON.stringify(logs).includes(config.betaseriesApiKey));
const file=(originalname,data,mimetype='application/octet-stream')=>({originalname,buffer:Buffer.from(data),mimetype});
const encrypted=Buffer.concat([Buffer.from('ALMBK01\n'),Buffer.alloc(64)]);
for (const name of ['save.alm-backup','save.almbackup','save.alm']) {
  assert(accepts('encrypted',file(name,encrypted)));
  assert(accepts('preview',file(name,encrypted)));
  assert(!accepts('encrypted',file(name,'{}')));
}
assert(accepts('preview',file('renamed.json',encrypted,'application/json')));
assert(accepts('preview',file('plain.alm-backup','{"data":{"animes":[]}}')));
assert(!accepts('preview',file('renamed.txt',encrypted)));
assert(!accepts('preview',file('invalid.json','arbitrary data')));
assert(!accepts('preview',file('invalid.alm','ALMBK01\n')));
assert(!accepts('json',file('save.json',encrypted)));
assert(accepts('preview',file('save.json',' { "data": {} }','application/json')));
assert(accepts('xml',file('list.XML','\uFEFF<?xml version="1.0"?>\n<!-- fixture -->\n<myanimelist></myanimelist>','text/xml')));
assert(accepts('csv',file('list.csv','title,year\nDemo,2026','application/vnd.ms-excel')));
assert(!accepts('csv',file('list.csv','title,year\0')));
assert(!accepts('csv',file('list.csv','title,year','image/png')));
assert(!accepts('xml',file('list.xml','<html></html>')));
assert(!accepts('json',file('file.txt','{}')));
console.log('OK server protection: key storage, route limits, bounded status events and typed imports.');
