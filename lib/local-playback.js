'use strict';
// Mounted only behind the desktop session guard. The client can select an
// existing association, never a path. A ticket identifies one edition.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const media=require('./media-associations');
const {atomicJson}=require('./atomic-file');
const types=new Map([['.mp4','video/mp4'],['.m4v','video/mp4'],['.webm','video/webm'],['.mkv','video/x-matroska']]);
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validSeconds=n=>Number.isFinite(n)&&n>=0&&n<=7*86400;
function loadPositions(file){
 try{
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>256*1024)throw Error('ALM_POSITIONS_INVALID');
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  if(data?.schema!==1||!Array.isArray(data.items)||data.items.length>500||
     !data.items.every(r=>r&&typeof r.id==='string'&&/^[a-f0-9]{64}$/.test(r.id)&&validSeconds(r.seconds)))throw Error('ALM_POSITIONS_INVALID');
  return data.items;
 }catch(e){if(e.code==='ENOENT')return [];throw e;}
}
function interval(range,size){
 if(range===undefined)return {start:0,end:size-1};
 const match=/^bytes=(\d{0,16})-(\d{0,16})$/.exec(range);
 if(!match||(!match[1]&&!match[2]))return null;
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
 const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 return start<size&&end>=start?{start,end}:null;
}
async function resolveFile(file,selection){
 const {malId,key,expected}=selection;
 const located=await media.locateKey(file,malId,key,{expected});
 if(!located.ok)throw Error(located.code);
 const type=types.get(path.extname(located.filename).toLowerCase());
 if(!type)throw Error('ALM_PLAYBACK_FORMAT');
 const stat=await fs.promises.lstat(located.absolutePath);
 if(!stat.isFile()||!Number.isSafeInteger(stat.size)||stat.size<12)throw Error('ALM_PLAYBACK_FILE');
 const fingerprint=s=>hash([key,malId,expected.first,expected.end,expected.season,expected.whole,s.dev,s.ino,s.size,s.mtimeMs]);
 return {type,size:stat.size,filename:located.absolutePath,id:fingerprint(stat),fingerprint};
}
function mountPlayback(app,userData,{now=Date.now}={}){
 const links=path.join(userData,'media-associations-v220.json');
 const positions=path.join(userData,'playback-positions-v230.json');
 let active=null,opening=0,streams=0;
 const current=ticket=>active&&active.ticket===ticket&&active.until>now();
 const release=()=>{active?.abort.abort();active=null;};
 const fail=(res,status,code)=>res.status(status).json({code});
 app.post('/api/local-playback/open',async(req,res)=>{
  const {malId,key,expected}=req.body||{};
  if(!Number.isSafeInteger(malId)||malId<1||malId>100000000||typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)||
     !expected||typeof expected.whole!=='boolean'||![expected.first,expected.end,expected.season].every(Number.isSafeInteger))
   return fail(res,400,'ALM_MEDIA_SELECTION_INVALID');
  if(opening)return fail(res,409,'ALM_PLAYBACK_BUSY');
  opening++;
  try{
   const selection={malId,key,expected};
   const {id}=await resolveFile(links,selection);
   if(res.destroyed)return;
   let seconds=0,writable=true;
   try{seconds=loadPositions(positions).find(r=>r.id===id)?.seconds||0;}catch{writable=false;}
   release();
   const ticket=crypto.randomBytes(24).toString('hex');
   active={id,ticket,selection,seq:0,until:now()+12*3600000,abort:new AbortController()};
   res.json({ticket,seconds,writable});
  }catch(e){
   return fail(res,409,e.message==='ALM_PLAYBACK_FORMAT'?e.message:'ALM_PLAYBACK_UNAVAILABLE');
  }finally{opening--;}
 });
 app.get('/api/local-playback/video/:ticket',async(req,res)=>{
  if(!current(req.params.ticket))return res.status(404).end();
  if(streams>=6)return res.status(429).end();
  const session=active;
  streams++;
  let handle;
  try{
   const file=await resolveFile(links,session.selection);
   if(file.id!==session.id||!current(session.ticket))return res.status(409).end();
   const {size,type}=file;
   const bounds=interval(req.headers.range,size);
   res.set({'Accept-Ranges':'bytes','Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
   if(!bounds)return res.status(416).set('Content-Range','bytes */'+size).end();
   handle=await fs.promises.open(file.filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
   const stat=await handle.stat();
   if(!stat.isFile()||file.fingerprint(stat)!==session.id||!current(session.ticket))return res.status(409).end();
   const header=Buffer.alloc(12);
   const {bytesRead}=await handle.read(header,0,header.length,0);
   // Exact bytes for ftyp (MP4) or the EBML marker (WebM / Matroska).
   if(bytesRead!==header.length ||
      (type==='video/mp4'?header.readUInt32BE(4)!==0x66747970:header.readUInt32BE(0)!==0x1a45dfa3))
    return res.status(415).end();
   if(res.destroyed||!current(session.ticket))return res.status(409).end();
   const {start,end}=bounds;
   if(req.headers.range!==undefined)res.status(206).set('Content-Range','bytes '+start+'-'+end+'/'+size);
   res.set('Content-Length',String(end-start+1));
   if(req.method==='HEAD')return res.end();
   await pipeline(handle.createReadStream({start,end}),res,{signal:session.abort.signal});
  }catch{
   if(!res.headersSent&&!res.destroyed)res.status(409).end();
   else if(!res.destroyed)res.destroy();
  }finally{streams--;if(handle)await handle.close().catch(()=>{});}
 });
 app.post('/api/local-playback/position',(req,res)=>{
  const {ticket,seq,seconds,close}=req.body||{};
  if(!current(ticket)||!Number.isSafeInteger(seq)||seq<=active.seq)return fail(res,409,'ALM_PLAYBACK_EXPIRED');
  if(seconds!==undefined&&!validSeconds(seconds))return fail(res,400,'ALM_PLAYBACK_POSITION');
  active.seq=seq;
  try{
   if(seconds!==undefined){
    const id=active.id;
    const items=loadPositions(positions).filter(r=>r.id!==id);
    if(seconds>0)items.unshift({id,seconds:Math.round(seconds*1000)/1000});
    atomicJson(positions,{schema:1,items:items.slice(0,500)});
   }
   res.status(204).end();
  }catch{fail(res,503,'ALM_PLAYBACK_SAVE_FAILED');}
  finally{if(close===true)release();}
 });
}
module.exports={mountPlayback,interval};
