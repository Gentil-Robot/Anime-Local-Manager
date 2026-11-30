'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),fsp=require('node:fs/promises');
const store=require('../lib/media-associations');
(async()=>{
 const base=await fsp.mkdtemp(path.join(os.tmpdir(),'alm22-offline-'));
 try{
  const root=path.join(base,'PC-VIDEOS'),dir=path.join(root,'Series');
  await fsp.mkdir(dir,{recursive:true});
  const file=path.join(base,'media-associations.json');
  const ep11=path.join(dir,'Anime S01E11.mkv'),ep13=path.join(dir,'Anime S01E13.mkv');
  await fsp.writeFile(ep11,'fake fixture');await fsp.writeFile(ep13,'fake fixture');
  store.record(file,{root,relativePath:'Series/Anime S01E11.mkv',filename:'Anime S01E11.mkv',malId:55,episodeGuess:11,seasonGuess:1});
  store.record(file,{root,relativePath:'Series/Anime S01E13.mkv',filename:'Anime S01E13.mkv',malId:55,episodeGuess:13,seasonGuess:1});
  const summaries=store.summary(file),saved=store.list(file);
  assert.deepEqual(summaries[0].episodes,[11,13]);
  assert.equal(summaries[0].count,2);
  assert.equal(saved.length,2);
  assert(saved.every(row=>!('root' in row)&&!('relativePath' in row)),'Absolute paths must never cross IPC');
  const reopened=await store.locate(file,55,11);
  assert.equal(reopened.ok,true,'Persisted association must work on relaunch without rescanning');
  assert.equal(reopened.absolutePath,await fsp.realpath(ep11));
  assert.equal((await store.locate(file,55,12)).ok,false,'No invented file for an unlinked episode');
 const checked=await store.availability(file,[{malId:55,episode:11},{malId:55,episode:12},{malId:55,episode:11}]);
 assert.equal(checked.length,2);assert.equal(checked[0].available,true);assert.equal(checked[1].available,false);
 assert(checked.every(r=>!('absolutePath' in r)),'IPC availability must not reveal paths');
  assert.throws(()=>store.record(file,{root,relativePath:'../outside.mkv',filename:'outside.mkv',malId:55,episodeGuess:10}),/ALM_MEDIA_ASSOCIATION_INVALID/);
  assert.throws(()=>store.record(file,{root,relativePath:'Series/launch.exe',filename:'launch.exe',malId:55,episodeGuess:10}),/ALM_MEDIA_ASSOCIATION_INVALID/);
  await fsp.unlink(ep11);
 assert.equal((await store.availability(file,[{malId:55,episode:11}]))[0].available,false);
  assert.equal((await store.locate(file,55,11)).code,'ALM_MEDIA_FILE_UNAVAILABLE','Disconnected disk is not a success');
  await fsp.writeFile(ep11,'fixture');
  const outside=path.join(base,'outside.mkv');await fsp.writeFile(outside,'fake fixture');
  try{
   await fsp.unlink(ep13);
   await fsp.symlink(outside,ep13,'file');
   assert.equal((await store.locate(file,55,13)).code,'ALM_MEDIA_FILE_CHANGED','No symlink escape');
  }catch(e){if(!['EPERM','EACCES','ENOSYS','ENOTSUP'].includes(e.code))throw e;}
  assert(store.remove(file,store.key(root,'Series/Anime S01E11.mkv')));
  assert.equal(store.summary(file)[0].count,1);
  const ova=path.join(dir,'Whole OAV.avi');await fsp.writeFile(ova,'fixture');
  store.record(file,{root,relativePath:'Series/Whole OAV.avi',filename:'Whole OAV.avi',malId:77,episodeGuess:0,wholeWork:true});
  assert.equal((await store.locate(file,77,0)).ok,true);
  assert.equal((await store.locate(file,77,1)).ok,false);
  assert.deepEqual(store.summary(file).find(r=>r.malId===77).episodes,[]);
  assert(store.list(file).find(r=>r.malId===77).wholeWork);
  assert.throws(()=>store.record(file,{root,relativePath:'Series/Whole OAV.avi',filename:'Whole OAV.avi',malId:77,episodeGuess:2,wholeWork:true}));
  const tampered=JSON.parse(await fsp.readFile(file,'utf8'));const savedOva=tampered.items.find(r=>r.malId===77);savedOva.key='0'.repeat(64);await fsp.writeFile(file,JSON.stringify(tampered));assert.equal((await store.locate(file,77,0)).ok,false,'Invalid association identity rejected');
  const corrupt=await fsp.readFile(file,'utf8');
  assert.throws(()=>store.record(file,{root,relativePath:'new.mkv',filename:'new.mkv',malId:55,episodeGuess:1}),/ALM_MEDIA_ASSOCIATIONS_INVALID/);
  assert.throws(()=>store.remove(file,store.key(root,'Series/Anime S01E13.mkv')),/ALM_MEDIA_ASSOCIATIONS_INVALID/);
  assert.equal(await fsp.readFile(file,'utf8'),corrupt,'Damaged rows must not be silently erased by a later mutation');
  const fullFile=path.join(base,'full-links.json');
  const fullRows=Array.from({length:3000},(_,i)=>{const filename='e'+i+'.mkv';return {key:store.key(root,filename),malId:55,episodeGuess:1,filename,root,relativePath:filename};});
  const fullPayload=JSON.stringify({schema:1,items:fullRows});assert(Buffer.byteLength(fullPayload)<1024*1024,'Compact fixture must fit read limit');
  await fsp.writeFile(fullFile,fullPayload);
  assert.throws(()=>store.record(fullFile,{root,relativePath:'new.mkv',filename:'new.mkv',malId:55,episodeGuess:1}),/ALM_MEDIA_ASSOCIATION_LIMIT/);
  assert.equal(await fsp.readFile(fullFile,'utf8'),fullPayload,'Association limit never erases older links');
  const byteFile=path.join(base,'byte-links.json'),wideRows=[];
  for(let i=0;i<3000;i++){const filename='wide'+i+'.mkv',relativePath=Array.from({length:6},(_,j)=>String(j).repeat(210)).join('/')+'/'+filename;const row={key:store.key(root,relativePath),malId:55,episodeGuess:1,filename,root,relativePath};const next=JSON.stringify({schema:1,items:[...wideRows,row]});if(Buffer.byteLength(next)>1024*1024-200)break;wideRows.push(row);}
  const bytePayload=JSON.stringify({schema:1,items:wideRows});await fsp.writeFile(byteFile,bytePayload);
  const largePath=Array.from({length:6},()=> 'z'.repeat(210)).join('/')+'/new.mkv';
  assert.throws(()=>store.record(byteFile,{root,relativePath:largePath,filename:'new.mkv',malId:55,episodeGuess:1}),/ALM_MEDIA_ASSOCIATION_LIMIT/);
  assert.equal(await fsp.readFile(byteFile,'utf8'),bytePayload,'Byte limit preserves original data');
  console.log('OK V2.2 offline media: secure persisted file links, IPC privacy, missing NAS, symlinks, validation and removal.');
 }finally{await fsp.rm(base,{force:true,recursive:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
