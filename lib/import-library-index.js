'use strict';

const {norm,slot,sameSeason}=require('./season-identity');

// Keep the candidate set small, then apply the same season checks as the
// library repair pass. Never infer identity from insertion order.
function keys(row) {
  const {root,season,part}=slot(row);
  const title=norm(row.title);
  const series=row.betaseriesSeriesId||row.betaseriesId;
  const official=[],local=[];
  if(row.malId)official.push('mal:'+row.malId);
  if(row.anilistId)official.push('ani:'+row.anilistId);
  if(title)local.push('title:'+title);
  if(season&&root)local.push('root:'+season+':'+part+':'+root);
  if(season&&series)local.push('series:'+season+':'+part+':'+series);
  return {official,local};
}

function conflict() {
  // The working copy is still private. Fail before commit and before any
  // review decisions are recorded instead of choosing between two records.
  throw new Error('Plusieurs fiches ou références incompatibles. Vérifie les identifiants et les saisons avant de relancer l’import.');
}

function createImportIndex(rows) {
  const buckets=new Map();
  let lastId=0;
  function index(position,add) {
    const row=rows[position], {official,local}=keys(row);
    for(const key of [...official,...local]) {
      let bucket=buckets.get(key);
      if(add) {
        if(!bucket)buckets.set(key,bucket=new Set());
        bucket.add(position);
      } else {
        bucket.delete(position);
        if(!bucket.size)buckets.delete(key);
      }
    }
  }
  for(let i=0;i<rows.length;i++) {
    lastId=Math.max(lastId,Number(rows[i].id)||0);
    index(i,true);
  }
  function locate(incoming) {
    const {official,local}=keys(incoming);
    let match=-1;
    for(const key of official) {
      for(const i of buckets.get(key)||[]) {
        if((match!==-1&&match!==i)||!sameSeason(rows[i],incoming))conflict();
        match=i;
      }
    }
    if(match!==-1)return match;
    for(const key of local) {
      for(const i of buckets.get(key)||[]) {
        if(i===match||!sameSeason(rows[i],incoming))continue;
        if(match!==-1)conflict();
        match=i;
      }
    }
    return match;
  }
  // Neither incoming records nor their original preview IDs are mutated.
  function apply(incoming,merge) {
    const position=locate(incoming);
    if(position===-1) {
      rows.push({...incoming,id:++lastId});
      index(rows.length-1,true);
      return 'added';
    }
    const previous=rows[position];
    const next=merge(previous,incoming);
    index(position,false);
    rows[position]={...next,id:previous.id};
    index(position,true);
    return 'updated';
  }
  return {apply};
}

module.exports={createImportIndex};
