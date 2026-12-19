'use strict';
// Browser and server share only this operation/field contract.
const FIELDS=Object.freeze({
 dashboard:[],own:[],libraryPage:['id','after','view'],saveProfile:['profile'],publish:['profile','favorites'],withdraw:[],age:['birthDate','attested','excludeAdult'],
 friends:[],requestFriend:['handle'],friendAction:['id','action'],friendProfile:['id'],sessions:[],
 recommendations:[],recommend:['recipient','malId','message'],readRecommendation:['id']
});
const READS=Object.freeze(['dashboard','own','libraryPage','friends','friendProfile','sessions','recommendations']);
// Decimal bytes, not MiB: reserve 500 kB under Vercel's 4.5 MB
// non-streamed response limit. A library page has its own smaller budget.
const MAX_REQUEST=512*1024,MAX_RESPONSE=4_000_000,MAX_PAGE_BYTES=3_800_000;
const MAX_PAGE_ROWS=1000,MAX_LIBRARY_ROWS=20000,MAX_READ_CALLS=120;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const malId=v=>Number.isSafeInteger(v)&&v>0&&v<=2147483647;
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
const fail=()=>{throw Error('ALM_BFF_COMMUNITY_INPUT');};
const text=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
function profile(p){
 const strings={display_name:60,displayName:60,bio:240,avatar_image:65536,avatar:20,banner:20,accent:20,visibility:20,handle:40,id:36};
 const flags=['allow_requests','share_library','share_favorites','share_watching','share_dna','share_activity'];
 if(!plain(p))fail();
 for(const [k,v] of Object.entries(p)){
  if(Object.hasOwn(strings,k)){if(typeof v!=='string'||v.length>strings[k])fail();}
  else if(flags.includes(k)){if(typeof v!=='boolean')fail();}
  else if(k==='featured'){if(!Array.isArray(v)||v.length>5||!v.every(malId))fail();}
  else if(k==='discriminator'){if(v!==null&&(!Number.isSafeInteger(v)||v<1))fail();}
  else fail();
 }
 return p;
}
function validate(operation,input){
 if(!Object.hasOwn(FIELDS,operation)||!plain(input)||Object.keys(input).length!==FIELDS[operation].length||FIELDS[operation].some(k=>!Object.hasOwn(input,k)))fail();
 switch(operation){
  case 'libraryPage':if((input.id!==null&&!uuid(input.id))||(input.after!==0&&!malId(input.after))||!['full','comparison'].includes(input.view)||(input.view==='comparison'&&input.id!==null))fail();break;
  case 'saveProfile':profile(input.profile);break;
  case 'publish':{
   profile(input.profile);
   if(!Array.isArray(input.favorites)||input.favorites.length>20000)fail();
   const ids=new Set();
   for(const f of input.favorites){if(!plain(f)||Object.keys(f).length!==2||!malId(f.malId)||typeof f.value!=='boolean'||ids.has(f.malId))fail();ids.add(f.malId);}
   break;
  }
  case 'age':if((input.birthDate!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate||''))||typeof input.attested!=='boolean'||typeof input.excludeAdult!=='boolean')fail();break;
  case 'requestFriend':if(!text(input.handle,90)||!input.handle.trim())fail();break;
  case 'friendAction':if(!uuid(input.id)||!['accept','decline','remove','block','unblock'].includes(input.action))fail();break;
  case 'friendProfile':case 'readRecommendation':if(!uuid(input.id))fail();break;
  case 'recommend':if(!uuid(input.recipient)||!malId(input.malId)||typeof input.message!=='string'||input.message.length>500)fail();break;
 }
 return input;
}
const ROUTES=Object.freeze(Object.fromEntries(Object.keys(FIELDS).map(operation=>['/community/'+operation,operation])));
module.exports={FIELDS,READS,ROUTES,MAX_REQUEST,MAX_RESPONSE,MAX_PAGE_BYTES,MAX_PAGE_ROWS,MAX_LIBRARY_ROWS,MAX_READ_CALLS,validate,uuid,malId};
