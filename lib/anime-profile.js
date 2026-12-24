'use strict';
// Only a public MAL identifier leaves the local engine. No titles, scores or file names.
const {aniListFetch}=require('./anilist-fetch');
const QUERY = [
 'query ALMProfile($mal: Int!) { Media(idMal:$mal,type:ANIME){',
 ' id idMal season seasonYear status format episodes',
 ' tags { name rank isGeneralSpoiler isMediaSpoiler isAdult }',
 ' characters(page:1,perPage:12,sort:[ROLE,RELEVANCE]){ edges {',
 ' node { id name { full native } image { medium } }',
 ' voiceActors(language:JAPANESE){ id name { full native } image { medium } } } }',
 ' staff(page:1,perPage:12,sort:[RELEVANCE]) { edges { role node { id name { full native } image { medium } } } }',
 ' relations { edges { relationType node { ...Entry } } }',
 ' recommendations(page:1,perPage:12,sort:[RATING_DESC]){ nodes { mediaRecommendation { ...Entry } } }',
 ' } } fragment Entry on Media { id idMal type format isAdult startDate { year } title { romaji english native } coverImage { large } }'
].join('\n');
const id=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000?n:0;
const clean=v=>typeof v==='string'?v.trim().slice(0,200):'';
const arr=v=>Array.isArray(v)?v:[];
function image(src){
 return typeof src==='string'&&/^https:\/\/s[0-9]+\.anilist\.co\/file\/[a-zA-Z0-9/_.-]+$/.test(src)&&src.length<500&&!src.includes('..')?src:'';
}
function person(node){
 const name=clean(node?.name?.full)||clean(node?.name?.native);
 return name?{name,photo:image(node?.image?.medium)}:null;
}
function profile(m,mal){
 if(!id(mal)||m?.idMal!==mal||!id(m.id))return null;
 const people=arr(m.characters?.edges).slice(0,12).flatMap(edge=>{
  const character=person(edge?.node);
  return character?[{...character,voice:person(arr(edge.voiceActors)[0])}]:[];
 });
 const staff=[],seen=new Set();
 for(const edge of arr(m.staff?.edges).slice(0,12)){
  const member=person(edge?.node),role=clean(edge?.role);
  if(!member||!role||seen.has(member.name+'|'+role))continue;
  seen.add(member.name+'|'+role);staff.push({...member,role});
 }
 const used=new Set([mal]),related=[],sources=[],similar=[];
 function add(node,relation){
  if(!node||node.isAdult!==false||!id(node.id))return;
  const title=clean(node.title?.romaji)||clean(node.title?.english)||clean(node.title?.native);
  if(!title)return;
  const entry={title,anilistId:node.id,malId:id(node.idMal),type:clean(node.format),poster:image(node.coverImage?.large),year:id(node.startDate?.year)};
  if(node.type==='MANGA'&&relation==='ADAPTATION'){
   if(sources.length<4&&!sources.some(x=>x.anilistId===entry.anilistId))sources.push(entry);
   return;
  }
  if(node.type!=='ANIME'||!entry.malId||used.has(entry.malId)||node.id===m.id)return;
  const target=relation==='SIMILAR'?similar:related;
  if(target.length>=10)return;
  used.add(entry.malId);target.push({...entry,relation});
 }
 for(const edge of arr(m.relations?.edges)){
  if(['PREQUEL','SEQUEL','SIDE_STORY','ADAPTATION','PARENT','SPIN_OFF','ALTERNATIVE'].includes(edge?.relationType))add(edge.node,edge.relationType);
 }
 for(const row of arr(m.recommendations?.nodes))add(row?.mediaRecommendation,'SIMILAR');
 related.sort((a,b)=>(a.year||9999)-(b.year||9999));
 const tags=arr(m.tags).filter(x=>x&&x.isAdult===false&&x.isGeneralSpoiler===false&&x.isMediaSpoiler===false&&x.rank>=60).map(x=>clean(x.name)).filter(Boolean).slice(0,8);
 return {malId:mal,anilistId:m.id,people,staff,related,sources,similar,tags,
  season:clean(m.season),year:id(m.seasonYear),status:clean(m.status),format:clean(m.format),episodes:id(m.episodes)};
}
function createProfiles({request=aniListFetch,clock=Date.now,offline=()=>process.env.ALM_LOCAL_ONLY==='1'||process.env.ALM_RELEASE_SMOKE==='1'}={}){
 const cache=new Map(),pending=new Map();
 function save(mal,value){
  cache.delete(mal);cache.set(mal,{until:clock()+(value?3600000:60000),value});
  if(cache.size>80)cache.delete(cache.keys().next().value);
  return value;
 }
 return async function lookup(mal){
  if(!id(mal))return null;
  const old=cache.get(mal);
  if(offline()||old?.until>clock()||request.cooldown?.())return old?.value||null;
  if(pending.has(mal))return pending.get(mal);
  if(pending.size>=3)return old?.value||null;
  const work=Promise.resolve().then(async()=>{
   const r=await request('https://graphql.anilist.co',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},timeoutMs:8500,maxBytes:512*1024,body:JSON.stringify({query:QUERY,variables:{mal}})});
   if(!r.ok)throw Error('ALM_PROFILE_UNAVAILABLE');
   const body=await r.json(),data=profile(body?.data?.Media,mal);
   if(!data||body?.errors?.length)throw Error('ALM_PROFILE_INCOMPLETE');
   return save(mal,data);
  }).catch(()=>{save(mal,null);if(old?.value)cache.get(mal).value=old.value;return old?.value||null;}).finally(()=>pending.delete(mal));
  pending.set(mal,work);return work;
 };
}
module.exports={profile,createProfiles};
