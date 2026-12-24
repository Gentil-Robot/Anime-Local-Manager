'use strict';
// ALM 2.2.0 — opt-in media links. Paths never leave userData and are not
// exported, uploaded, included in cloud profiles or stored in the SQL catalog.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {atomicWrite}=require('./atomic-file');
const {VIDEO_EXTENSIONS}=require('./local-media-index');
const MAX_ASSOCIATIONS=3000,MAX_FILE_BYTES=1024*1024;
function save(file,items){const payload=JSON.stringify({schema:1,items});if(items.length>MAX_ASSOCIATIONS||Buffer.byteLength(payload,'utf8')>MAX_FILE_BYTES)throw Error('ALM_MEDIA_ASSOCIATION_LIMIT');atomicWrite(file,payload);}
const key=(root,relative)=>crypto.createHash('sha256').update(root+'\0'+relative).digest('hex');
const integer=(value,max)=>Number.isSafeInteger(Number(value))&&Number(value)>=0&&Number(value)<=max;
function relativeIsSafe(relative){
 if(typeof relative!=='string'||!relative||relative.length>1500||relative.includes('\0')||path.isAbsolute(relative))return false;
 const parts=relative.split(/[\\/]/);
 if(parts.some(part=>!part||part==='.'||part==='..'||part.includes(':')))return false;
 return VIDEO_EXTENSIONS.has(path.extname(parts.at(-1)).toLowerCase());
}
function validRoot(root){return typeof root==='string'&&root.length<1900&&path.isAbsolute(root)&&!root.includes('\0');}
function contained(root,absolute){
 const delta=path.relative(root,absolute);
 return !!delta&&delta!=='.'&&delta!=='..'&&!delta.startsWith('..'+path.sep)&&!path.isAbsolute(delta);
}
// One physical path may be selected from a folder or directly. Compare
// normalized paths without probing every NAS file or changing stored keys.
function pathIdentity(root,relative){
 if(!validRoot(root)||!relativeIsSafe(relative))return null;
 const full=path.resolve(root,relative);if(!contained(root,full))return null;
 return process.platform==='win32'?full.toLowerCase():full;
}
function indexPaths(rows){
 const index=new Map();for(const row of rows){const id=pathIdentity(row.root,row.relativePath);if(id&&!index.has(id))index.set(id,row);}return index;
}
function load(file,{strict=false}={}){
 try{
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>MAX_FILE_BYTES)throw Error('ALM_MEDIA_ASSOCIATIONS_INVALID');
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(data?.schema!==1||!Array.isArray(data.items)||data.items.length>MAX_ASSOCIATIONS)throw Error('ALM_MEDIA_ASSOCIATIONS_INVALID');
  const rows=data.items.filter(x=>x&&/^[a-f0-9]{64}$/.test(x.key)&&integer(x.malId,100000000)&&Number(x.malId)>0
   &&typeof x.filename==='string'&&x.filename.length<350&&integer(x.episodeGuess??0,999)
   &&integer(x.seasonGuess??0,99)
   &&integer(x.episodeEndGuess??0,999)
   &&(!Number(x.episodeEndGuess)||Number(x.episodeGuess)>0&&Number(x.episodeEndGuess)>=Number(x.episodeGuess)&&Number(x.episodeEndGuess)-Number(x.episodeGuess)<=6)
   &&(x.wholeWork!==true||Number(x.episodeGuess??0)===0&&!Number(x.episodeEndGuess))
   &&((!x.root&&!x.relativePath)||(validRoot(x.root)&&relativeIsSafe(x.relativePath)&&x.filename===x.relativePath.split(/[\\/]/).at(-1)&&x.key===key(x.root,x.relativePath))));
  // Read-only access may ignore a damaged row, but mutations must not rewrite
  // the file and silently discard it. Retain the original for explicit repair.
  if(strict&&(rows.length!==data.items.length||new Set(rows.map(row=>row.key)).size!==rows.length))throw Error('ALM_MEDIA_ASSOCIATIONS_INVALID');
  // Older stores can contain numeric strings. Normalize the in-memory
  // representation without touching the file during a read.
  return rows.map(row=>({...row,malId:Number(row.malId),episodeGuess:Number(row.episodeGuess??0),seasonGuess:Number(row.seasonGuess??0),episodeEndGuess:Number(row.episodeEndGuess??0),wholeWork:row.wholeWork===true}));
 }catch(error){if(error.code==='ENOENT')return [];throw error;}
}
function record(file,{root,relativePath,filename,malId,episodeGuess=0,seasonGuess=0,episodeEndGuess=0,wholeWork=false}={},{newOnly=false}={}){
 const id=Number(malId),ep=Number(episodeGuess),season=Number(seasonGuess),end=Number(episodeEndGuess)||0;
 if(!validRoot(root)||!relativeIsSafe(relativePath)||typeof filename!=='string'||filename.length>300
   ||filename!==relativePath.split(/[\\/]/).at(-1)||!integer(id,100000000)||id<1
   ||!integer(ep,999)||!integer(season,99)||!integer(end,999)||wholeWork===true&&(ep!==0||end!==0)||end&&(!ep||end<ep||end-ep>6))throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
 const full=path.resolve(root,relativePath);
 if(!contained(root,full))throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
 const entry={key:key(root,relativePath),malId:id,episodeGuess:ep,seasonGuess:season,episodeEndGuess:end,filename,
   root,relativePath,wholeWork:wholeWork===true,at:new Date().toISOString()};
 const prior=load(file,{strict:true}),physical=pathIdentity(root,relativePath);
 if(prior.some(row=>row.key===entry.key?newOnly||Number(row.malId)!==id:pathIdentity(row.root,row.relativePath)===physical))throw Error('ALM_MEDIA_FILE_ALREADY_LINKED');
 let items=prior.filter(x=>x.key!==entry.key);
 if(items.length>=MAX_ASSOCIATIONS)throw Error('ALM_MEDIA_ASSOCIATION_LIMIT');
 items.push(entry);save(file,items);return {...(newOnly?{at:entry.at}:{}),key:entry.key,malId:id,episodeGuess:ep,seasonGuess:season,episodeEndGuess:end,wholeWork:entry.wholeWork};
}
// Only receipts held by the desktop for the active scan can be used.
// Nothing is written if even one link was edited, removed or made a favorite.
function undoNewLinks(file,entries,favoriteKeys){
 if(!Array.isArray(entries)||!entries.length||entries.length>1000||!(favoriteKeys instanceof Set))throw Error('ALM_MEDIA_INDEX_INVALID');
 const rows=load(file,{strict:true}),active=new Map(rows.map(row=>[row.key,row])),keys=new Set();
 for(const entry of entries){
  const row=active.get(entry?.key);
  if(!row||!entry.at||entry.at!==row.at||entry.malId!==row.malId||row.undo||keys.has(row.key)||favoriteKeys.has(row.key)||
    row.episodeGuess!==entry.episodeGuess||row.episodeEndGuess!==entry.episodeEndGuess||
    row.seasonGuess!==entry.seasonGuess||row.wholeWork!==entry.wholeWork)return false;
  keys.add(row.key);
 }
 save(file,rows.filter(row=>!keys.has(row.key)));
 return true;
}
function remove(file,hash){
 if(!/^[a-f0-9]{64}$/.test(String(hash||'')))throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
 const old=load(file,{strict:true}),items=old.filter(x=>x.key!==hash);
 if(items.length!==old.length)save(file,items);
 return items.length!==old.length;
}
function summary(file){
 const counts=new Map();
 for(const row of load(file)){
  const old=counts.get(row.malId)||{malId:row.malId,count:0,latestEpisode:0,episodes:[]};
  old.count++;
  const end=Math.max(row.episodeGuess,Math.min(row.episodeEndGuess||0,row.episodeGuess+6));
  old.latestEpisode=Math.max(old.latestEpisode,end);
  if(row.episodeGuess>0)for(let i=row.episodeGuess;i<=end;i++)old.episodes.push(i);
  counts.set(row.malId,old);
 }
 return [...counts.values()].map(row=>({...row,episodes:[...new Set(row.episodes)].sort((a,b)=>a-b)}));
}
// Only benign metadata is returned over IPC; root and absolute paths stay in main.
function list(file){
 return load(file).map(row=>({key:row.key,malId:row.malId,episodeGuess:row.episodeGuess||0,
  seasonGuess:row.seasonGuess||0,episodeEndGuess:row.episodeEndGuess||0,wholeWork:row.wholeWork===true,filename:row.filename,folder:row.root?path.basename(row.root):'',
  ...(validUndo(row.undo)?{undoToken:row.undo.token}:{}),legacy:!row.root||!row.relativePath}));
}
async function locate(file,malId,episode,options={}){
 return locateFromRows(load(file),malId,episode,options);
}
function matchesExpectation(row,expected){
 if(expected===undefined)return true;
 return !!expected&&expected.first===row.episodeGuess&&expected.end===row.episodeEndGuess&&
   expected.season===row.seasonGuess&&expected.whole===row.wholeWork;
}
async function locateKey(file,malId,hash,options={}){
 const id=Number(malId);
 if(!Number.isSafeInteger(id)||id<1||!/^[a-f0-9]{64}$/.test(String(hash||'')))return {ok:false,code:'ALM_MEDIA_SELECTION_INVALID'};
 const find=()=>load(file).find(item=>item.malId===id&&item.key===hash);
 const row=find();
 if(!row)return {ok:false,code:'ALM_MEDIA_EPISODE_NOT_ASSOCIATED'};
 if(!matchesExpectation(row,options.expected))return {ok:false,code:'ALM_MEDIA_FILE_CHANGED'};
 // Time out only the lookup. A late filesystem response can never launch a player.
 const timeout=Math.min(15000,Math.max(100,Number(options.timeoutMs)||10000));
 let timer,located;
 try{
  located=await Promise.race([
   locateFromRows([row],id,row.episodeGuess,options),
   new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false,code:'ALM_MEDIA_CHECK_TIMEOUT'}),timeout);})
  ]);
 }finally{clearTimeout(timer);}
 if(!located.ok)return located;
 // A slow share can finish resolving after a correction or an unlink.
 const current=find();
 if(!current||current.at!==row.at||current.episodeGuess!==row.episodeGuess||current.episodeEndGuess!==row.episodeEndGuess||
    current.seasonGuess!==row.seasonGuess||current.wholeWork!==row.wholeWork)return {ok:false,code:'ALM_MEDIA_FILE_CHANGED'};
 return located;
}
async function locateFromRows(rows,malId,episode,{fsp=fs.promises}={}){
 const id=Number(malId),ep=Number(episode);
 if(!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(ep)||ep<0||ep>999)return {ok:false,code:'ALM_MEDIA_SELECTION_INVALID'};
 const matches=rows.filter(row=>row.malId===id&&(ep===0?row.wholeWork===true&&row.episodeGuess===0:row.episodeGuess>0&&ep>=row.episodeGuess&&ep<=Math.max(row.episodeGuess,row.episodeEndGuess||0)));
 if(matches.length===0)return {ok:false,code:'ALM_MEDIA_EPISODE_NOT_ASSOCIATED'};
 if(matches.length!==1)return {ok:false,code:'ALM_MEDIA_EPISODE_AMBIGUOUS'};
 const row=matches[0];
 if(!validRoot(row.root)||!relativeIsSafe(row.relativePath))return {ok:false,code:'ALM_MEDIA_LEGACY_LINK'};
 const full=path.resolve(row.root,row.relativePath);
 if(!contained(row.root,full))return {ok:false,code:'ALM_MEDIA_PATH_INVALID'};
 try{
  const rootStat=await fsp.lstat(row.root),stat=await fsp.lstat(full);
  if(!rootStat.isDirectory()||rootStat.isSymbolicLink()||!stat.isFile()||stat.isSymbolicLink())
   return {ok:false,code:'ALM_MEDIA_FILE_CHANGED'};
  const actualRoot=await fsp.realpath(row.root),actual=await fsp.realpath(full);
  if(!contained(actualRoot,actual))return {ok:false,code:'ALM_MEDIA_OUTSIDE_ROOT'};
  return {ok:true,absolutePath:actual,filename:row.filename};
 }catch(error){
  if(['EACCES','EPERM','ENOENT','ENOTDIR','EIO','ENODEV','ETIMEDOUT','EHOSTUNREACH'].includes(error.code))
   return {ok:false,code:'ALM_MEDIA_FILE_UNAVAILABLE'};
  throw error;
 }
}
// Explicit, bounded availability probe. No paths leave the main process.
// A timeout or disconnected NAS is "unverified/unavailable", never a missing-video claim.
async function availability(file,requests,{limit=40,timeoutMs=3500,locateEpisode=locate}={}){
 const cap=Math.max(1,Math.min(40,Number(limit)||40)),timeout=Math.max(100,Math.min(10000,Number(timeoutMs)||3500));
 const unique=new Map();
 for(const r of (Array.isArray(requests)?requests.slice(0,120):[])){
  const id=Number(r?.malId),ep=Number(r?.episode);
  if(Number.isSafeInteger(id)&&id>0&&id<=100000000&&Number.isSafeInteger(ep)&&ep>0&&ep<=999)unique.set(id+':'+ep,{malId:id,episode:ep});
  if(unique.size>=cap)break;
 }
 const entries=[...unique.values()],out=[];
 // Read and validate the bounded association file once for the entire batch.
 const snapshot=entries.length&&locateEpisode===locate?load(file):null;
 const lookup=snapshot?(id,ep)=>locateFromRows(snapshot,id,ep):(id,ep)=>locateEpisode(file,id,ep);
 // At most four filesystem checks at a time; abandon the rest on a timeout.
 for(let i=0;i<entries.length;i+=4){
  const batch=entries.slice(i,i+4);
  const results=await Promise.all(batch.map(async r=>{
   let timer;try{
    const result=await Promise.race([Promise.resolve().then(()=>lookup(r.malId,r.episode)),new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false,code:'ALM_MEDIA_CHECK_TIMEOUT'}),timeout);})]);
    return {...r,available:result?.ok===true,code:result?.ok?'':String(result?.code||'ALM_MEDIA_FILE_UNAVAILABLE')};
   }catch{return {...r,available:false,code:'ALM_MEDIA_FILE_UNAVAILABLE'};}finally{clearTimeout(timer);}
  }));out.push(...results);
  if(results.some(r=>r.code==='ALM_MEDIA_CHECK_TIMEOUT'))break;
 }return out;
}
// Keep one reversible edit with its own link. No absolute path, alternate
// anime ID or renderer-supplied snapshot participates in restoration.
function validUndo(value){
 if(!value||typeof value.token!=='string'||!/^[a-f0-9]{32}$/.test(value.token))return false;
 const {episodeGuess:ep,episodeEndGuess:end,seasonGuess:season,wholeWork:whole}=value;
 return Number.isSafeInteger(ep)&&integer(ep,999)&&Number.isSafeInteger(season)&&integer(season,99)&&
  Number.isSafeInteger(end)&&integer(end,999)&&(!end||ep>0&&end>=ep&&end-ep<=6)&&
  typeof whole==='boolean'&&(!whole||ep===0&&end===0);
}
function position(row){
 const {episodeGuess,episodeEndGuess,seasonGuess,wholeWork}=row;
 return {episodeGuess,episodeEndGuess,seasonGuess,wholeWork};
}
function editable(items,malId,hash){
 if(!Number.isSafeInteger(malId)||malId<1||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
 const row=items.find(item=>item.malId===malId&&item.key===hash);
 if(!row||!row.root||!row.relativePath)throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
 return row;
}
function relabel(file,malId,hash,episode,season,expected){
 if(!Number.isSafeInteger(episode)||episode<0||episode>999||!Number.isSafeInteger(season)||season<0||season>99)throw Error('ALM_MEDIA_ASSOCIATION_INVALID');
 const items=load(file,{strict:true}),row=editable(items,malId,hash);
 if(!matchesExpectation(row,expected))return {ok:false,code:'ALM_MEDIA_FILE_CHANGED'};
 if(episode!==row.episodeGuess||season!==row.seasonGuess||row.wholeWork!==(episode===0)){
  row.undo={...position(row),token:crypto.randomBytes(16).toString('hex')};
  if(!episode||episode!==row.episodeGuess)row.episodeEndGuess=0;
  row.episodeGuess=episode;row.seasonGuess=season;row.wholeWork=episode===0;row.at=new Date().toISOString();
  save(file,items);
 }
 return {key:row.key,malId,...position(row)};
}
function undoRelabel(file,malId,hash,token){
 const items=load(file,{strict:true}),row=editable(items,malId,hash);
 if(!validUndo(row.undo)||row.undo.token!==token)return {ok:false,code:'ALM_MEDIA_FILE_CHANGED'};
 Object.assign(row,position(row.undo));delete row.undo;row.at=new Date().toISOString();
 save(file,items);
 return {ok:true,key:row.key,malId,...position(row)};
}
module.exports={key,load,record,undoNewLinks,remove,summary,list,locate,locateKey,relabel,undoRelabel,availability,relativeIsSafe,contained,pathIdentity,indexPaths};
