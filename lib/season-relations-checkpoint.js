'use strict';
// A bounded, per-profile metadata checkpoint. Only successful provider
// responses are recorded, including an explicitly verified empty relation list.
const fs=require('node:fs');
const {atomicJson}=require('./atomic-file');
const DAY=86400000,MAX_AGE=10*DAY,MAX_BYTES=8*1024*1024,MAX_ENTRIES=2048;
const keyOf=id=>{const key=String(id||'');return /^[1-9]\d{0,14}$/.test(key)&&Number.isSafeInteger(Number(key))?key:'';};
const validRelations=value=>Array.isArray(value)&&value.length<=256&&value.every(group=>group&&typeof group.relation==='string'&&Array.isArray(group.entry)&&group.entry.length<=512&&group.entry.every(row=>row&&typeof row==='object'&&!Array.isArray(row)));
function createSeasonRelationCheckpoint(file,{now=Date.now,maxBytes=MAX_BYTES,maxEntries=MAX_ENTRIES}={}){
 const entries=new Map();
 function read(){
  try{
   if(fs.statSync(file).size>maxBytes)return;
   const state=JSON.parse(fs.readFileSync(file,'utf8'));
   if(state?.schema!==1||!Array.isArray(state.entries))return;
   for(const pair of state.entries.slice(0,maxEntries)){
    if(!Array.isArray(pair)||pair.length!==2)continue;
    const [id,entry]=pair,key=keyOf(id),age=now()-Number(entry?.checkedAt);
    if(key&&Number.isSafeInteger(entry?.checkedAt)&&age>=0&&age<MAX_AGE&&validRelations(entry.relations))entries.set(key,entry);
   }
  }catch{}
 }
 read();
 function get(id,ttl){
  const item=entries.get(keyOf(id)),age=now()-Number(item?.checkedAt);
  return item&&age>=0&&age<Math.min(MAX_AGE,Math.max(0,Number(ttl)||0))?structuredClone(item):null;
 }
 function putBatch(rows){
  const checkedAt=now();
  for(const [id,relations] of rows){
   const key=keyOf(id);
   if(!key||!validRelations(relations)||Buffer.byteLength(JSON.stringify(relations))>256*1024)continue;
   entries.delete(key);entries.set(key,{checkedAt,relations:structuredClone(relations)});
  }
  for(const [key,item] of entries)if(checkedAt-item.checkedAt>=MAX_AGE||item.checkedAt>checkedAt)entries.delete(key);
  while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
  let state={schema:1,entries:[...entries]};
  if(state.entries.length&&Buffer.byteLength(JSON.stringify(state,null,2))>maxBytes){
   // The serialized size decreases monotonically as oldest entries are
   // removed. Find the largest fitting suffix without serializing the
   // entire cache once per eviction. Preserve exact JSON byte accounting.
   const ordered=state.entries;
   let low=1,high=ordered.length;
   while(low<high){
    const mid=Math.floor((low+high)/2);
    const bytes=Buffer.byteLength(JSON.stringify({schema:1,entries:ordered.slice(mid)},null,2));
    if(bytes<=maxBytes)high=mid;else low=mid+1;
   }
   for(let i=0;i<low;i++)entries.delete(ordered[i][0]);
   state={schema:1,entries:ordered.slice(low)};
  }
  atomicJson(file,state);
 }
 return {get,putBatch};
}
module.exports={createSeasonRelationCheckpoint};
