'use strict';
// Candidate resolution for the V2.2.1 review runner. Never writes Git refs,
// publishes packages, accesses deployment credentials or runs lifecycle scripts.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const npm=(args)=>execFileSync('npm',[...args,'--registry=https://registry.npmjs.org'],{encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,env:{...process.env,npm_config_ignore_scripts:'true'}});
assert.equal(process.platform,'linux');
assert.equal(process.versions.node,'24.24.0');
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_REPOSITORY,'Gentil-Robot/Anime-Local-Manager');
assert.equal(process.env.GITHUB_EVENT_NAME,'pull_request');
assert.equal(process.env.GITHUB_BASE_REF,'release/v2.2.1');
assert(['feature/v2.2.1-integration','feature/v2.2.1-combined-review'].includes(process.env.GITHUB_HEAD_REF),'unexpected review branch');
const original=fs.readFileSync('package-lock.json'),before=JSON.parse(original),pkg=read('package.json');
const targets={'electron-builder':'26.18.1',electron:'45.8.1','@supabase/supabase-js':'2.120.1','@electric-sql/pglite':'0.3.16','sql.js':'1.17.0',tar:'8.1.7',ws:'8.23.2'};
const inventory={};
// Check the patched development-only semver 7 line in this disposable lock.
// Preserve semver 5 for callers that require its older API.
const semver7='7.8.6';
// Review only. Do not change the glob 7 callback API used by asar/rimraf.
// Both modern minimatch consumers use named exports. Keep 3 and 5 intact.
const matcher=process.env.ALM_REVIEW_MINIMATCH==='1'?'11.0.8':null;
// Keep incompatible major lines separate: the Electron downloader needs v7;
// node-gyp needs v6. The candidate must match registry integrity for each.
const undiciTargets={'node_modules/undici':'7.30.5','node_modules/node-gyp/node_modules/undici':'6.29.2'};
const undiciDist={};
for(const version of Object.values(undiciTargets)){
 const dist=JSON.parse(npm(['view','undici@'+version,'dist','--json']));
 assert.match(dist.integrity,/^sha512-[A-Za-z0-9+/]{86}==$/);
 assert.equal(dist.tarball,'https://registry.npmjs.org/undici/-/undici-'+version+'.tgz');
 undiciDist[version]=dist;
}
assert.equal(before.packages['node_modules/node-gyp/node_modules/undici'].integrity,undiciDist['6.29.2'].integrity,'independent registry check for existing undici 6.29.2');
for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})){
 const dist=JSON.parse(npm(['view',name,'dist-tags','--json']));
 inventory[name]={current:version,tags:dist};
}
for(const [name,version] of Object.entries({...targets,...(matcher?{minimatch:matcher}:{}),semver:semver7})){
 const info=JSON.parse(npm(['view',name+'@'+version,'version','dist','engines','--json']));
 assert.equal(info.version,version,name);
 assert.match(info.dist.integrity,/^sha512-[A-Za-z0-9+/]{86}==$/);
 assert.equal(new URL(info.dist.tarball).origin,'https://registry.npmjs.org');
 inventory[name]={...inventory[name],target:version,engines:info.engines,integrity:info.dist.integrity};
}
console.log('ALM_V221_INVENTORY='+JSON.stringify({node:process.versions.node,npm:npm(['--version']).trim(),inventory}));
pkg.devDependencies.electron=targets.electron;
pkg.devDependencies['electron-builder']=targets['electron-builder'];
pkg.dependencies['@supabase/supabase-js']=targets['@supabase/supabase-js'];
pkg.dependencies['sql.js']=targets['sql.js'];
pkg.devDependencies['@electric-sql/pglite']=targets['@electric-sql/pglite'];
// tar 8 is a major upgrade, deliberately confined to a disposable candidate.
// Never force old callback-based glob or rimraf callers onto incompatible APIs.
pkg.overrides={...pkg.overrides,...(matcher?{'minimatch@9':matcher,'minimatch@10':matcher}:{}),'semver@7':semver7,tar:targets.tar,ws:targets.ws,'@electron/get':{'.':'5.1.0',undici:'7.30.5'},'node-gyp':{undici:'6.29.2'}};
fs.writeFileSync('package.json',JSON.stringify(pkg,null,2)+'\n');
console.log(npm(['install','--package-lock-only','--ignore-scripts','--engine-strict','--no-audit','--no-fund']));
const lockBytes=fs.readFileSync('package-lock.json'),after=JSON.parse(lockBytes);
for(const [name,version] of Object.entries(targets)){
 const matches=Object.entries(after.packages).filter(([location])=>location.endsWith('node_modules/'+name));
 assert(matches.length,name+' missing from candidate');
 for(const [location,entry] of matches){assert.equal(entry.version,version,location);assert.equal(entry.integrity,inventory[name].integrity,location);assert.equal(new URL(entry.resolved).origin,'https://registry.npmjs.org');}
}
for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})){
 assert.equal(after.packages['node_modules/'+name].version,version,name+' direct pin');
}
for(const name of ['tar','ws','glob','minimatch'])for(const [location,entry] of Object.entries(after.packages))if(location.endsWith('node_modules/'+name))assert.equal(entry.dev,true,location+' must remain development-only');
for(const [location,version] of Object.entries(undiciTargets)){
 const entry=after.packages[location];assert(entry,location);assert.equal(entry.version,version);assert.equal(entry.integrity,undiciDist[version].integrity);assert.equal(entry.resolved,undiciDist[version].tarball);assert.equal(entry.dev,true);
}
const semvers=Object.entries(after.packages).filter(([location])=>location.endsWith('node_modules/semver'));
assert(semvers.some(([,entry])=>entry.version===semver7));
for(const [location,entry] of semvers){
 if(entry.version.startsWith('7.')){
  assert.equal(entry.version,semver7,location);assert.equal(entry.dev,true);
  assert.equal(entry.integrity,inventory.semver.integrity);
  assert.equal(entry.resolved,'https://registry.npmjs.org/semver/-/semver-'+semver7+'.tgz');
 }else assert.deepEqual(entry,before.packages[location],location);
}
if(matcher)for(const [location,entry] of Object.entries(after.packages)){
 if(!location.endsWith('node_modules/minimatch'))continue;
 if(/^(3|5)\./.test(entry.version)){assert.deepEqual(entry,before.packages[location]);continue;}
 assert.equal(entry.version,matcher,location);
 assert.equal(entry.integrity,inventory.minimatch.integrity,location);
 assert.equal(entry.resolved,'https://registry.npmjs.org/minimatch/-/minimatch-'+matcher+'.tgz');
}
const modified=Object.fromEntries(Object.entries(after.packages).filter(([name,value])=>JSON.stringify(before.packages[name])!==JSON.stringify(value)));
const removed=Object.keys(before.packages).filter(name=>!Object.hasOwn(after.packages,name));
const report={schema:1,undiciTargets,undiciDist,beforeSha256:hash(original),afterSha256:hash(lockBytes),targets,inventory,packageChanges:{dependencies:pkg.dependencies,devDependencies:pkg.devDependencies,overrides:pkg.overrides},lockRoot:Object.fromEntries(Object.entries(after).filter(([name])=>name!=='packages')),modified,removed};
fs.mkdirSync('.release-work',{recursive:true});fs.writeFileSync('.release-work/v221-dependency-review.json',JSON.stringify(report,null,2)+'\n');
console.log('ALM_V221_LOCK_DELTA='+JSON.stringify(report));
console.log('Candidate resolved from official registry; installation, audit and native builds still required.');
