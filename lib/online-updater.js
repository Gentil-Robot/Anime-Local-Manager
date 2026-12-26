'use strict';
// Only used by the installed Windows x64 application. Keep the existing HTTPS
// downloader and publisher policy. Rust owns the visible window and NSIS handoff.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process'),{setTimeout:sleep}=require('node:timers/promises');
const {atomicJson,atomicWrite}=require('./atomic-file');
const {chooseAsset,createIntegratedUpdater}=require('./integrated-updater');
const {readState}=require('./windows-update-launcher');
const {recover}=require('./updater-recovery');
function session(directory,asset,file,language,onExit,cancel){
 const nonce=crypto.randomUUID(),dir=path.join(directory,nonce),at=n=>path.join(dir,n);
 const basename=path.basename(file);
 if(path.dirname(file)!==directory||!/^[a-f0-9-]{36}-Anime-Local-Manager-\d+\.\d+\.\d+-Setup-x64\.exe$/.test(basename))throw Error('ALM_UPDATE_URL');
 fs.mkdirSync(dir,{mode:0o700});
 const register=helper=>atomicJson(at('alm-session.json'),{schema:1,nonce,parent:process.pid,helper,basename});
 register(null);
 const packed=JSON.parse(fs.readFileSync(path.join(__dirname,'updater-bundle.json'),'utf8'));
 for(const name of ['ALM-Updater.exe','aster.bgra']){
  const data=Buffer.from(packed[name].base64,'base64');
  if(crypto.createHash('sha256').update(data).digest('hex')!==packed[name].sha256)throw Error('ALM_UPDATE_CHECKSUM');
  fs.writeFileSync(at(name),data,{flag:'wx',mode:0o700});
 }
 const child=spawn(at('ALM-Updater.exe'),[String(process.pid),asset.digest,nonce,language||'fr',asset.version,String(asset.size),basename,...(onExit?['--on-exit']:[])],
  {cwd:dir,stdio:'ignore',detached:true,windowsHide:false});
 let exited=false;
 child.once('error',()=>{exited=true;});child.once('exit',()=>{exited=true;});
 child.unref();
 if(child.pid)register(child.pid);
 const failed=()=>exited||fs.existsSync(at('failure'));
 const poll=setInterval(()=>{if(failed())cancel();},200);
 poll.unref();
 async function wait(event,ms){
  const limit=Date.now()+ms;
  while(Date.now()<limit){
   if(failed())break;
   if(fs.existsSync(at('event'))&&fs.readFileSync(at('event'),'utf8')===event)return;
   await sleep(120);
  }
  throw Error('ALM_UPDATE_HELPER_FAILED');
 }
 return {file,stop(){atomicWrite(at('stop'),nonce);},
  finish(handed){clearInterval(poll);if(!handed)try{atomicWrite(at('rejected'),nonce);}catch{}},
  async handoff(job,backup){
   if(file!==job.file||asset.digest!==job.digest||job.version!==asset.version)throw Error('ALM_UPDATE_CHECKSUM');
   atomicWrite(at('verified'),nonce);
   await wait('backup',120000);
   const saved=await backup();
   if(!saved?.ok||!fs.statSync(saved.file).size)throw Error('ALM_UPDATE_BACKUP');
   if(!onExit)atomicJson(path.join(directory,'update-install.json'),{nonce,version:asset.version,phase:'restarting'});
   atomicWrite(at('authorized'),nonce);
   await wait('closing',120000);
  }};
}
function create(options,{backup,freeze,network,offline}){
 const {directory,onChange,getRelease,language,quit}=options;
 recover(path.dirname(directory));
 let active=null,attempted=false,panel=null,direct=false,closing=false,handed=false,failed=null;
 const notify=s=>({...s,onlineInstaller:true,onExit:closing});
 const base=createIntegratedUpdater({...options,
  onChange:s=>{failed=null;onChange(notify(s));},
  onFile:(asset,file)=>{if(direct)panel=session(directory,asset,file,language,closing,()=>base.cancel());},
  launch:async job=>{
   // Revalidate cached packages against GitHub, never trust just the local ready marker.
   const asset=chooseAsset(await getRelease(true),options);
   if(asset.digest!==job.digest||asset.version!==job.version||fs.statSync(job.file).size!==asset.size)throw Error('ALM_UPDATE_CHECKSUM');
   panel??=session(directory,asset,job.file,language,closing,()=>base.cancel());
   await panel.handoff(job,async()=>{freeze(true);return backup();});
   handed=true;
  },quit});
 function state(){return notify(failed||base.state());}
 async function execute(onExit){
  closing=!!onExit;
  try{
   if(offline)throw Error('ALM_LOCAL_ONLY');
   let current=base.state();
   if(onExit){
    const net=await network();
    if(!net.online||(!current.canRetry&&current.phase!=='ready'&&onExit.unmeteredOnly&&net.metered!==false))return null;
    const offer=await getRelease(false);
    if(!offer.available||offer.error||offer.channel!==onExit.channel||
       (onExit.channel!=='beta'&&offer.prerelease))return null;
   }
   direct=true;
   if(current.phase!=='ready'&&!current.canRetry){
    current=await base.download();
    if(current.phase!=='ready')return state();
   }
   const result=await base.install();return notify(result);
  }catch(error){
   failed={...base.state(),phase:'error',error:error.message?.startsWith('ALM_UPDATE_')?error.message:'ALM_UPDATE_INSTALL_FAILED'};
   onChange(state());return state();
  }finally{
   panel?.finish(handed);panel=null;direct=false;closing=false;
   if(!handed)freeze(false);
  }
 }
 function start(onExit=false){
  if(active)return active;
  attempted=true;
  active=execute(onExit).finally(()=>{active=null;});
  return active;
 }
 return {state,download:()=>start(),install:()=>start(),busy:()=>!!active,
  prefetch:()=>active||base.download(),cancel(){base.cancel();if(panel)panel.stop();},
  onExit(saved){
   if(offline||attempted||active||!saved.enabled||!saved.installOnExit||!saved.tasks.application.enabled)return null;
   const pending=start(saved);
   return pending.then(result=>{if(!result)quit();});
  }};
}
module.exports={create,session};
