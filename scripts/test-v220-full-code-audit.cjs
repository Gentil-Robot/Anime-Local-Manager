'use strict';
// Whole-tree syntax and bridge inventory. No application code is executed,
// no server or provider is contacted. This is a static gate, not a pentest.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const manifest=JSON.parse(read('SOURCE-MANIFEST.json')),paths=manifest.files.map(f=>f.path);
assert.equal(new Set(paths).size,paths.length,'Duplicate integrity manifest path');
const js=paths.filter(p=>/\.(?:js|cjs|mjs)$/.test(p)),errors=[],byArea={};
assert(js.length>200,'Whole-tree inventory unexpectedly small');
for(const file of js){
 const absolute=path.resolve(root,file),relative=path.relative(root,absolute);
 assert(relative&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative),'Manifest path escapes root');
 const source=read(file),area=file.includes('/')?file.split('/')[0]:'root';byArea[area]=(byArea[area]||0)+1;
 try{new vm.Script(source.replace(/^#![^\n]*\n/,''),{filename:file});}
 catch{
  // Node's parser handles module syntax and CommonJS wrapper semantics.
  const parsed=spawnSync(process.execPath,['--check',absolute],{encoding:'utf8',timeout:10000,windowsHide:true});
  if(parsed.status!==0)errors.push({file,error:String(parsed.stderr||parsed.error||'Syntax check failed').slice(0,1000)});
 }
}
assert.equal(errors.length,0,JSON.stringify(errors,null,2));
const main=read('main.js'),preload=read('preload.js');
const calls=[...preload.matchAll(/ipcRenderer\.invoke\(\s*(['"])([^'"]+)\1/g)].map(m=>m[2]);
const handlers=[...main.matchAll(/ipcMain\.handle\(\s*(['"])([^'"]+)\1/g)];
assert.equal(new Set(calls).size,calls.length,'Duplicate preload channel');
assert.equal(new Set(handlers.map(m=>m[2])).size,handlers.length,'Duplicate handler registration');
for(const channel of calls){
 const i=handlers.findIndex(m=>m[2]===channel);assert(i>=0,'Missing IPC handler: '+channel);
 const body=main.slice(handlers[i].index,handlers[i+1]?.index??main.length);
 assert(body.includes('trusted(event)'),'Missing sender validation: '+channel);
}
assert(main.includes('contextIsolation: true')&&main.includes('nodeIntegration: false')&&main.includes('sandbox: true'));
assert(JSON.parse(read('release-version.json')).releaseCandidate===true);
console.log('ALM_FULL_CODE_AUDIT '+JSON.stringify({javascriptFiles:js.length,byArea,manifestFiles:paths.length,ipcChannels:calls.length,syntaxErrors:errors.length}));
