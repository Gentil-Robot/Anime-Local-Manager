'use strict';
// Fixed user-scoped operations; the provider supplies a per-request SDK
// client authorized by the verified user's JWT (never service_role).
const M=require('../../public/community-model'),A=require('../../public/community-age'),S=require('../../public/community-security');
const C=require('./community-contract.cjs'),{libraryStats}=require('../library-stats');
const TABLES=Object.freeze(['alm_profiles','alm_library','alm_dna','alm_activity','alm_friendships','alm_recommendations']);
const RPCS=Object.freeze(['alm_ensure_identity','alm_register_device','alm_account_age_state','alm_set_account_age','alm_save_identity','alm_publish_profile','alm_withdraw_profile','alm_friend_cards','alm_request_friend_v2','alm_friend_action','alm_sessions','alm_recommend','alm_read_recommendation']);
const PROFILE='id,handle,display_name,discriminator,bio,avatar_image,avatar,banner,accent,visibility,allow_requests,share_library,share_favorites,share_watching,share_dna,share_activity,featured,updated_at';
const LIBRARY='owner_id,mal_id,title,image_url,status,score,episodes_seen,episodes_total,type,year,start_date,public_score,rank,genres,studios,favorite';
const COMPARISON_LIBRARY='owner_id,mal_id,status,genres';
const FRIEND='id,requester,recipient,status,blocked_by,created_at';
const RECOMMENDATION='id,sender,recipient,anime,message,created_at,read_at';
const DOMAIN=new Set(['INVALID_INPUT','AGE_INVALID','AGE_LOCKED','CONTENT_NOT_SHARED','PROFILE_UNAVAILABLE','RATE_LIMIT','PAYLOAD_LIMIT','FRIEND_DAILY_LIMIT','RECOMMEND_DAILY_LIMIT','RECOMMEND_DUPLICATE','ALM_COMMUNITY_PROFILE_PRIVATE','ALM_COMMUNITY_ANIME','FRIEND_REQUIRED','ACTION_DENIED','NOT_FOUND']);
class DomainError extends Error{constructor(code){super(code);this.code=code;}}
function check(r){
 if(r?.error||r?.data?.ok===false){
  const source=r.error||r.data,raw=String(source.code||''),mapped=S.errorCode(source);
  const known=DOMAIN.has(raw)?raw:DOMAIN.has(mapped)?mapped:null;
  if(known)throw new DomainError(known);
  throw Error('ALM_BFF_COMMUNITY_UNAVAILABLE');
 }
 return r?.data;
}
function list(value,max){if(!Array.isArray(value)||value.length>max)throw Error('ALM_BFF_COMMUNITY_RESPONSE');return value;}
function project(value,keys){if(!value||Object.getPrototypeOf(value)!==Object.prototype)throw Error('ALM_BFF_COMMUNITY_RESPONSE');return Object.fromEntries(keys.split(',').filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]));}
const one=value=>Array.isArray(value)?value[0]:value;
function profile(value){const p=M.profile(value);if(!C.uuid(p.id))throw Error('ALM_BFF_COMMUNITY_RESPONSE');return {...p,updated_at:typeof value.updated_at==='string'&&value.updated_at.length<=80?value.updated_at:null};}
function item(value,owner){if(value.owner_id!==owner)throw Error('ALM_BFF_COMMUNITY_RESPONSE');const i=M.item(value);if(!i||!C.malId(i.mal_id))throw Error('ALM_BFF_COMMUNITY_RESPONSE');return {...i,owner_id:owner};}
function dna(values){return list(values,12).map(v=>({genre:String(v.genre||'').slice(0,80),count:Math.max(0,Math.min(20000,Number(v.count)||0))}));}
function activity(values){return list(values,366).map(v=>({date:String(v.date||'').slice(0,10),episodes:Math.max(0,Math.min(100000000,Number(v.episodes)||0))}));}
function age(value){return {available:true,recorded:value?.recorded===true,adult:value?.recorded===true&&value?.adult===true,excludeAdult:value?.recorded!==true||value?.adult!==true||value?.excludeAdult!==false};}
function recommendation(value,owner){
 const r=project(value,RECOMMENDATION);
 if(r.recipient!==owner||!C.uuid(r.id)||!C.uuid(r.sender)||!C.malId(r.anime?.mal_id))throw Error('ALM_BFF_COMMUNITY_RESPONSE');
 r.anime={mal_id:r.anime.mal_id,title:String(r.anime.title||'').slice(0,300),image_url:M.poster(r.anime.image_url)};
 return r;
}
function outgoingProfile(input,identity){
 const p=M.profile(input);
 if(/[#\x00-\x1f\x7f]/.test(p.display_name))throw new DomainError('INVALID_INPUT');
 return {...p,id:identity.id,handle:identity.handle,discriminator:identity.discriminator};
}
async function executeCommunityAction(client,owner,operation,input,{signal,deviceName='Web'}={}){
 C.validate(operation,input);
 if(!C.uuid(owner)||signal?.aborted)throw Error('ALM_BFF_COMMUNITY_UNAVAILABLE');
 const rpc=async(name,args={})=>{if(signal?.aborted)throw Error('ALM_BFF_COMMUNITY_UNAVAILABLE');return check(await client.rpc(name,args));};
 async function identity(){
  let found=list(check(await client.from('alm_profiles').select(PROFILE).eq('id',owner).limit(1)),1)[0];
  if(!found)found=one(await rpc('alm_ensure_identity',{p_profile:{}}));
  if(found?.id!==owner)throw Error('ALM_BFF_COMMUNITY_RESPONSE');
  return profile(found);
 }
 async function visibleProfile(id){
  const found=list(check(await client.from('alm_profiles').select(PROFILE).eq('id',id).limit(1)),1)[0];
  if(!found)throw new DomainError('ALM_COMMUNITY_PROFILE_PRIVATE');
  if(found.id!==id)throw Error('ALM_BFF_COMMUNITY_RESPONSE');
  return profile(found);
 }
 // Keyset pagination, using only the verified caller's JWT and RLS.
 // At most two 500-row DB queries per HTTP page (same upstream batch
 // size as before). A full page may need a final empty confirmation;
 // never assume a server-configured row limit permits a 501st row.
 // Never skip a row when the UTF-8 byte budget closes the page early.
 async function libraryPage(id,after,view){
  // Fetch only the revision (RLS still controls visibility on each page).
  let p=list(check(await client.from('alm_profiles').select('id,updated_at').eq('id',id).limit(1)),1)[0];
  if(!p&&id===owner)p=await identity();
  if(!p)throw new DomainError('ALM_COMMUNITY_PROFILE_PRIVATE');
  if(p.id!==id)throw Error('ALM_BFF_COMMUNITY_RESPONSE');
  const profileRevision=typeof p.updated_at==='string'&&p.updated_at.length<=80?p.updated_at:null;
  const comparison=view==='comparison';
  const columns=comparison?COMPARISON_LIBRARY:LIBRARY;
  const items=[];
  let bytes=4096,cursor=after;
  const result=nextCursor=>({ownerId:id,profileRevision,items,nextCursor});
  while(items.length<C.MAX_PAGE_ROWS){
   if(signal?.aborted)throw Error('ALM_BFF_COMMUNITY_UNAVAILABLE');
   const batch=list(check(await client.from('alm_library').select(columns).eq('owner_id',id).gt('mal_id',cursor).order('mal_id').limit(500)),500);
   const clean=batch.map(v=>{const i=item(v,id);return comparison?{owner_id:i.owner_id,mal_id:i.mal_id,status:i.status,genres:i.genres}:i;});
   let previous=cursor;
   for(const v of clean){if(v.mal_id<=previous)throw Error('ALM_BFF_COMMUNITY_RESPONSE');previous=v.mal_id;}
   for(const v of clean){
    const size=Buffer.byteLength(JSON.stringify(v))+1;
    if(bytes+size>C.MAX_PAGE_BYTES){
     if(!items.length)throw new DomainError('PAYLOAD_LIMIT');
     return result(cursor);
    }
    items.push(v);bytes+=size;cursor=v.mal_id;
   }
   if(clean.length<500)return result(null);
  }
  return result(cursor);
 }
 // Internal publication only: never serialize this complete list into a
 // browser response. Keep the existing authoritative server-side policy.
 async function rows(id){
  const all=[];
  for(let offset=0;offset<20000;offset+=500){
   if(signal?.aborted)throw Error('ALM_BFF_COMMUNITY_UNAVAILABLE');
   const batch=list(check(await client.from('alm_library').select(LIBRARY).eq('owner_id',id).order('mal_id').range(offset,offset+499)),500);
   all.push(...batch.map(v=>item(v,id)));if(batch.length<500)return all;
  }
  return all;
 }
 async function section(table,id,clean){
  const result=list(check(await client.from(table).select('owner_id,data').eq('owner_id',id).limit(1)),1);
  if(result.length&&result[0].owner_id!==id)throw Error('ALM_BFF_COMMUNITY_RESPONSE');
  return clean(result[0]?.data||[]);
 }
 async function own(){
  const p=await identity(),[d,a,settings]=await Promise.all([section('alm_dna',owner,dna),section('alm_activity',owner,activity),rpc('alm_account_age_state')]);
  return {profile:p,dna:d,activity:a,sharedActivity:a,sharedDna:d,age:age(settings)};
 }
 async function recommendations(unread=false){
  let query=client.from('alm_recommendations').select(RECOMMENDATION).eq('recipient',owner);
  if(unread)query=query.is('read_at',null);
  return list(check(await query.order('created_at',{ascending:false}).limit(100)),100).map(r=>recommendation(r,owner));
 }
 async function relationships(pending=false){
  let query=client.from('alm_friendships').select(FRIEND);
  if(pending)query=query.eq('recipient',owner).eq('status','pending');else query=query.or('requester.eq.'+owner+',recipient.eq.'+owner);
  const result=list(check(await query.order('created_at',{ascending:false}).limit(1000)),1000).map(v=>project(v,FRIEND));
  if(result.some(v=>!C.uuid(v.id)||!C.uuid(v.requester)||!C.uuid(v.recipient)||!(v.requester===owner||v.recipient===owner)||(pending&&(v.recipient!==owner||v.status!=='pending'))))throw Error('ALM_BFF_COMMUNITY_RESPONSE');
  return result;
 }
 try{
  let data;
  switch(operation){
   case 'dashboard':{
    const [mine,requests,recs]=await Promise.all([own(),relationships(true),recommendations(true)]);
    // Existing device registration is an idempotent upsert keyed by session.
    await rpc('alm_register_device',{p_name:deviceName,p_platform:'web'});
    data={identity:mine.profile,own:mine,notifications:{count:requests.length+recs.length,requests,recommendations:recs}};break;
   }
   case 'own':data=await own();break;
   case 'libraryPage':data=await libraryPage(input.id??owner,input.after,input.view);break;
   case 'saveProfile':{
    const p=outgoingProfile(input.profile,await identity()),saved=one(await rpc('alm_save_identity',{p_profile:p}));
    if(saved?.id!==owner)throw Error('ALM_BFF_COMMUNITY_RESPONSE');
    const mine=await own();data={...mine,profile:{...p,id:saved.id,handle:saved.handle,discriminator:saved.discriminator,updated_at:mine.profile.updated_at}};break;
   }
   case 'publish':{
    const [meta,items]=await Promise.all([own(),rows(owner)]),mine={...meta,items},p=outgoingProfile(input.profile,mine.profile),drafts=new Map(input.favorites.map(f=>[f.malId,f.value]));
    const owned=new Set(mine.items.map(i=>i.mal_id));if([...drafts.keys()].some(id=>!owned.has(id)))throw new DomainError('INVALID_INPUT');
    const shared=M.shared({...mine,profile:p,items:mine.items.map(i=>drafts.has(i.mal_id)?{...i,favorite:drafts.get(i.mal_id)}:i)});
    await rpc('alm_publish_profile',{p_profile:shared.profile,p_items:shared.items,p_dna:shared.dna,p_activity:shared.activity});data={ok:true};break;
   }
   case 'withdraw':await rpc('alm_withdraw_profile');data={ok:true};break;
   case 'age':{
    if(input.birthDate)try{A.declaration({birthDate:input.birthDate,ageAttested:input.attested});}catch{throw new DomainError('AGE_INVALID');}
    data=age(await rpc('alm_set_account_age',{p_birth_date:input.birthDate,p_attested:input.attested,p_exclude_adult:input.excludeAdult}));break;
   }
   case 'friends':{
    const relations=await relationships(),ids=new Set(relations.map(v=>v.requester===owner?v.recipient:v.requester));
    const cards=list(await rpc('alm_friend_cards'),1000).map(v=>project(v,'id,handle,display_name,discriminator,avatar'));
    if(cards.some(v=>!ids.has(v.id)))throw Error('ALM_BFF_COMMUNITY_RESPONSE');
    data={userId:owner,relationships:relations,cards,libraryStats:await libraryStats(client,owner,relations)};break;
   }
   case 'requestFriend':data=project(await rpc('alm_request_friend_v2',{p_identifier:input.handle}),'ok,id,already');break;
   case 'friendAction':await rpc('alm_friend_action',{p_id:input.id,p_action:input.action});data={ok:true};break;
   case 'friendProfile':{
    const id=input.id,p=await visibleProfile(id);
    const [d,a]=await Promise.all([section('alm_dna',id,dna),section('alm_activity',id,activity)]);
    data={profile:p,dna:d,activity:a};break;
   }
   case 'sessions':
    await identity();
    data=list(await rpc('alm_sessions'),1000).map(v=>project(v,'id,created_at,last_seen,current,device_name,platform'));break;
   case 'recommendations':data={userId:owner,items:await recommendations()};break;
   case 'recommend':{
    await identity();
    const [found,settings]=await Promise.all([client.from('alm_library').select(LIBRARY).eq('owner_id',owner).eq('mal_id',input.malId).limit(1),rpc('alm_account_age_state')]);
    const raw=list(check(found),1)[0],anime=raw?item(raw,owner):null;
    if(anime&&anime.mal_id!==input.malId)throw Error('ALM_BFF_COMMUNITY_RESPONSE');
    if(!anime)throw new DomainError('ALM_COMMUNITY_ANIME');
    if(!M.shareAllowed(anime,age(settings)))throw new DomainError('CONTENT_NOT_SHARED');
    const id=await rpc('alm_recommend',{p_recipient:input.recipient,p_anime:{mal_id:anime.mal_id,title:anime.title,image_url:M.poster(anime.image_url)},p_message:input.message});
    if(!C.uuid(id))throw Error('ALM_BFF_COMMUNITY_RESPONSE');data=id;break;
   }
   case 'readRecommendation':await rpc('alm_read_recommendation',{p_id:input.id});data={ok:true};break;
   default:throw Error('ALM_BFF_COMMUNITY_INPUT');
  }
  if(signal?.aborted)throw Error('ALM_BFF_COMMUNITY_UNAVAILABLE');
  if(Buffer.byteLength(JSON.stringify(data))>C.MAX_RESPONSE-4096)throw new DomainError('PAYLOAD_LIMIT');
  return {ok:true,data};
 }catch(error){if(error instanceof DomainError)return {ok:false,code:error.code};throw Error('ALM_BFF_COMMUNITY_UNAVAILABLE');}
}
module.exports={executeCommunityAction,TABLES,RPCS};
