'use strict';
// Never recurse, scan Downloads or delete a profile.
const fs=require('node:fs'),path=require('node:path');
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const MARK='alm-session.json';
const SCRATCH=['verified','ALM-Updater.exe','aster.bgra','event','authorized','stop'];
const pid=n=>Number.isSafeInteger(n)&&n>0&&n<=0x7fffffff;
function gone(n){
 if(!pid(n))return false;
 try{process.kill(n,0);return false;}catch(err){return err.code==='ESRCH';}
}
function directory(file){
 const stat=fs.lstatSync(file);
 return stat.isDirectory()&&!stat.isSymbolicLink()&&path.relative(fs.realpathSync.native(file),path.resolve(file))==='';
}
function marker(dir,nonce){
 const file=path.join(dir,MARK),s=fs.lstatSync(file);
 if(!s.isFile()||s.nlink!==1||s.size>512)return null;
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 if(data.schema!==1||data.nonce!==nonce||!pid(data.parent)||!(data.helper===null||pid(data.helper)))return null;
 return data;
}
function discard(dir){
 // Missing files are expected. If a file is locked, keep the marker for a retry.
 for(const name of [...SCRATCH,MARK]){
  const file=path.join(dir,name);
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(!stat)continue;
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)return false;
  fs.unlinkSync(file);
 }
 return true;
}
function recover(profile,restartNonce){
 const root=path.join(profile,'updates');
 let cleaned=0;
 try{
  if(!directory(profile)||!directory(root))return 0;
  for(const nonce of fs.readdirSync(root)){
   if(!UUID.test(nonce)||nonce===restartNonce)continue;
   try{
    const dir=path.join(root,nonce);
    if(!directory(dir))continue;
    const owner=marker(dir,nonce);
    if(!owner||!gone(owner.parent)||(owner.helper!==null&&!gone(owner.helper)))continue;
    // The parent alone owns the files before Rust starts.
    if(!directory(root)||!directory(dir))continue;
    const name=owner.basename;
    if(/^[a-f0-9-]{36}-Anime-Local-Manager-\d+\.\d+\.\d+-Setup-x64\.exe$/.test(name)){
     const ready=require('./windows-update-launcher').readState(path.join(root,'ready.json'));
     const file=path.join(root,name),info=fs.lstatSync(file,{throwIfNoEntry:false});
     if(name!==ready?.basename&&info?.isFile()&&info.nlink===1)fs.unlinkSync(file);
    }
    if(discard(dir))cleaned++;
   }catch{/* Unknown, inaccessible or still locked. Leave it for a later startup. */}
  }
 }catch{/* Missing or unavailable update storage must not block startup. */}
 return cleaned;
}
module.exports={recover};
