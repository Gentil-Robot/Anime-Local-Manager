'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');

const DEFAULT_BUDGET=512*1024*1024;
const RESERVE=64*1024*1024;
const MONTH=30*24*60*60*1000;
const pattern=/^alm-cover-[a-f0-9]{40}\.(?:jpg|png|webp|gif|avif)$/;

const identity=(root,stat)=>[root.dev,root.ino,stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join('/');

async function room(directory,bytes,statfs=fs.statfs){
 try{
  const {bavail,bsize}=await statfs(directory);
  return bavail*bsize>=RESERVE+bytes;
 }catch(error){
  // Some network file systems do not report available space.
  if(['ENOSYS','ENOTSUP','EOPNOTSUPP'].includes(error.code))return true;
  throw error;
 }
}
function referenced(rows){
 const names=new Set();
 for(const a of rows)for(const source of [a.poster,a.imageUrl,a.customPoster]){
  if(typeof source!=='string')continue;
  const raw=source.split(/[?#]/,1)[0].replaceAll('\\','/');
  let name=raw.slice(raw.lastIndexOf('/')+1);
  try{name=decodeURIComponent(name);}catch{}
  if(pattern.test(name.toLowerCase()))names.add(name.toLowerCase());
 }
 return names;
}
async function scan(directory,onlyCovers=false){
 const root=await fs.lstat(directory);
 if(!root.isDirectory()||root.isSymbolicLink())throw Error('ALM_COVER_DIRECTORY');
 const entries=await fs.readdir(directory);
 const names=onlyCovers?entries.filter(name=>pattern.test(name)):entries;
 const items=[];
 let count=0,bytes=0;
 for(let i=0;i<names.length;i+=16){
  await Promise.all(names.slice(i,i+16).map(async name=>{
   let stat;
   try{stat=await fs.lstat(path.join(directory,name));}
   catch(e){if(e.code==='ENOENT')return;throw e;}
   if(!stat.isFile())return;
   count++;bytes+=stat.size;
   if(pattern.test(name)&&stat.nlink===1)items.push({
    name,bytes:stat.size,when:stat.mtimeMs,created:stat.birthtimeMs,
    id:identity(root,stat)
   });
  }));
 }
 return {items,count,bytes};
}
const sum=items=>items.reduce((n,item)=>n+item.bytes,0);
async function removeUnchanged(directory,item){
 try{
  const file=path.join(directory,item.name);
  const [root,stat]=await Promise.all([fs.lstat(directory),fs.lstat(file)]);
  if(!root.isDirectory()||!stat.isFile()||stat.nlink!==1||identity(root,stat)!==item.id)return false;
  await fs.unlink(file);
  return true;
 }catch{return false;}
}
async function trim(directory,maxBytes,preserve,library){
 const {items}=await scan(directory,true);
 let total=sum(items);
 if(total<=maxBytes)return;
 const keep=referenced(library());
 const disposable=items.filter(item=>!keep.has(item.name));
 total=sum(disposable);
 for(const item of disposable.sort((a,b)=>a.when-b.when)){
  if(total<=maxBytes)break;
  if(path.join(directory,item.name)===preserve)continue;
  if(await removeUnchanged(directory,item))total-=item.bytes;
 }
}
function mountCoverStorage(app,{imagesDir,db,now=Date.now}){
 const previews=new Map();
 async function snapshot(){
  await db.whenReady();
  const {items,count,bytes}=await scan(imagesDir);
  const lowSpace=!await room(imagesDir,8*1024*1024);
  const keep=referenced(db.getAllAnimes());
  const files=items.filter(item=>!keep.has(item.name));
  const latest=files.reduce((t,item)=>Math.max(t,item.created),0);
  return {files,images:{count,bytes},covers:{bytes:sum(files),count:files.length,maxBytes:DEFAULT_BUDGET,
   latest:latest>0?new Date(latest).toISOString():null,lowSpace}};
 }
 app.post('/api/storage/covers/preview',async(req,res)=>{
  res.set('Cache-Control','no-store');
  const scope=req.body?.scope;
  if(scope!=='old'&&scope!=='all')return res.status(400).json({code:'ALM_COVER_SCOPE'});
  try{
   const snapshotFiles=(await snapshot()).files;
   const files=scope==='old'?snapshotFiles.filter(item=>item.when<now()-MONTH):snapshotFiles;
   for(const [key,value] of previews)if(value.until<=now())previews.delete(key);
   while(previews.size>=3)previews.delete(previews.keys().next().value);
   const token=crypto.randomUUID();
   if(files.length)previews.set(token,{files,until:now()+60000});
   res.json({token,count:files.length,bytes:sum(files)});
  }catch{res.status(503).json({code:'ALM_COVER_PREVIEW'});}
 });
 app.post('/api/storage/covers/cleanup',async(req,res)=>{
  res.set('Cache-Control','no-store');
  const token=req.body?.token,job=previews.get(token);
  previews.delete(token);
  if(!job||job.until<=now())return res.status(409).json({code:'ALM_CLEANUP_EXPIRED'});
  try{
   const current=new Map((await snapshot()).files.map(item=>[item.name,item.id]));
   let count=0,bytes=0;
   // The client supplies only the ticket. Recheck each identity immediately
   // before removal so a refreshed cover is not part of an earlier preview.
   for(const item of job.files){
    if(current.get(item.name)!==item.id)continue;
    if(await removeUnchanged(imagesDir,item)){count++;bytes+=item.bytes;}
   }
   res.json({count,bytes,skipped:job.files.length-count});
  }catch{res.status(503).json({code:'ALM_COVER_CLEANUP'});}
 });
 return async()=>{const {images,covers}=await snapshot();return {images,covers};};
}
module.exports={mountCoverStorage,room,DEFAULT_BUDGET,trim};
