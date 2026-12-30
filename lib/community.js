'use strict';
const fs=require('node:fs'),path=require('node:path'),{snapshotHash}=require('./community-snapshot');
const {createClient}=require('@supabase/supabase-js'),{atomicJson}=require('./atomic-file'),{seal,unseal}=require('./config-secrets');
const model=require('../public/community-model'),security=require('../public/community-security'),Age=require('../public/community-age'),Charter=require('../public/community-charter');
const {libraryStats}=require('../community/library-stats');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
function read(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;return fallback;}}
function configuration(raw={}){const url=String(raw.url||'').replace(/\/$/,''),key=String(raw.publishableKey||'');if(!url&&!key)return null;if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url))throw Error('ALM_COMMUNITY_CONFIGURATION');if(!key.startsWith('sb_publishable_')){let role;try{role=JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role;}catch{}if(role!=='anon')throw Error('ALM_COMMUNITY_PUBLIC_KEY');}return {url,key};}
function createCommunity({directory,getAnimes,getCatalogByMalId=()=>null,config={},encryptionKey=process.env.ALM_CONFIG_KEY,clientFactory=createClient,ready=async()=>{}}){
 const file=path.join(directory,'community-profile.json'),favoriteFile=path.join(directory,'community-favorites.json'),sessionFile=path.join(directory,'community-session.json');
 let age={available:false,recorded:false,adult:false,excludeAdult:true};
 let local=model.profile(read(file,{})),favorites=model.favoriteState(read(favoriteFile,[])),client=null;
 const settings=configuration(config),memory=new Map();
 // Supabase removes auxiliary PKCE/user keys independently of the session.
 function entries(){
  const raw=unseal(read(sessionFile,{}),encryptionKey).sessionToken;
  return Object.assign(Object.create(null),raw?JSON.parse(raw):{});
 }
 function persist(values){
  if(Object.keys(values).length)atomicJson(sessionFile,seal({sessionToken:JSON.stringify(values)},encryptionKey));
  else try{fs.unlinkSync(sessionFile);}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 const storage={
  getItem(name){return (encryptionKey?entries()[name]:memory.get(name))??null;},
  setItem(name,value){
   if(!encryptionKey){memory.set(name,value);return;}
   const values=entries();values[name]=value;persist(values);
  },
  removeItem(name){
   if(!encryptionKey){memory.delete(name);return;}
   const values=entries();if(Object.hasOwn(values,name)){delete values[name];persist(values);}
  }
 };
 if(settings)client=clientFactory(settings.url,settings.key,{auth:{storage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},global:{fetch:async(input,options)=>{const u=new URL(typeof input==='string'?input:input.url);if(u.origin!==settings.url)throw Error('ALM_COMMUNITY_ORIGIN');return fetch(input,{...options,redirect:'error',signal:options?.signal||AbortSignal.timeout(15000)});}}});
 const check=r=>{if(r.error){const e=Error('ALM_COMMUNITY_REQUEST');e.status=r.status===401?401:400;e.detail=security.errorCode(r.error);e.message=e.detail;throw e;}return r.data;};
 const requireClient=()=>{if(!client)throw Error('ALM_COMMUNITY_NOT_READY');return client;};
 const access=require('./community-session')(client),current=access.current;
 const authSecurity=require('../community/auth-security').createAuthSecurity(client,{check,changed:access.clear});
 const rpc=async(name,args)=>check(await requireClient().rpc(name,args));
 const own=()=>{const raw=getAnimes(),rows=model.ownItems(raw,favorites);return {age,profile:local,items:rows,summary:model.summary(raw),dna:model.dna(rows),activity:model.activity(raw),sharedActivity:model.activity(raw.filter(model.shareAllowed)),omitted:raw.filter(a=>!model.item(a)).length};};
 const api={
  async status({includeOwn=true}={}){const session=client?check(await client.auth.getSession()):null;const mfa=await authSecurity.state();return {configured:!!client,connected:!!session?.session&&!mfa.required&&!mfa.revoked,mfaRequired:mfa.required,mfa,user:session?.session&&!mfa.revoked?{id:session.session.user.id,email:session.session.user.email}:null,persistentSession:!!encryptionKey,...(includeOwn?{own:own()}:{})};},
  async auth(input){const c=requireClient();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.email||''))||String(input.password||'').length<12||String(input.password||'').length>128)throw Error('ALM_COMMUNITY_CREDENTIALS');const credentials={email:String(input.email).trim().slice(0,254),password:input.password};if(input.mode==='signup'&&!security.password(input.password))throw Error('ALM_PASSWORD_WEAK');const data=check(await(input.mode==='signup'?security.signupResult(c,{...credentials,options:{data:{...Age.metadata(input),...Charter.metadata(input),...security.signupMetadata(input)},emailRedirectTo:'https://animelocalmanager.com/confirmation.html',captchaToken:input.captchaToken}}):c.auth.signInWithPassword({...credentials,options:{captchaToken:input.captchaToken}})));return {connected:!!data.session,confirmationRequired:!data.session};},
  async recovery(email,captchaToken){const c=requireClient();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email||'')))throw Error('ALM_COMMUNITY_CREDENTIALS');check(await c.auth.resetPasswordForEmail(String(email).slice(0,254),{redirectTo:'https://animelocalmanager.com/compte.html',captchaToken}));return {ok:true};},
  async logout(){access.clear();try{if(client)await authSecurity.logout();}finally{age={available:false,recorded:false,adult:false,excludeAdult:true};}return {ok:true};},
  async age(){try{const result=await rpc('alm_account_age_state',{});age=result?.recorded!==undefined?{...result,available:true}:{available:false,recorded:false,adult:false,excludeAdult:true};}catch{age={available:false,recorded:false,adult:false,excludeAdult:true};}return age;},
  async saveAge(input){await current();if(input.birthDate)Age.declaration({birthDate:input.birthDate,ageAttested:input.attested});age={...await rpc('alm_set_account_age',{p_birth_date:input.birthDate||null,p_attested:input.attested===true,p_exclude_adult:input.excludeAdult!==false}),available:true};return age;},
  own,
  saveProfile(input){const next=model.profile(input);if(next.handle&&!/^[a-z0-9_]{3,40}$/.test(next.handle))throw Error('ALM_COMMUNITY_HANDLE');atomicJson(file,next);local=next;return own();},
  favorite(id,value){id=Number(id);if(!model.items(getAnimes()).some(i=>i.mal_id===id))throw Error('ALM_COMMUNITY_ANIME');const next={version:1,included:favorites.included.filter(x=>x!==id),excluded:favorites.excluded.filter(x=>x!==id)};next[value===true?'included':'excluded'].push(id);atomicJson(favoriteFile,next);favorites=next;return own();},
  async publish(){const user=await current();if(!/^[a-z0-9_]{3,40}$/.test(local.handle))throw Error('ALM_COMMUNITY_HANDLE');await api.age();const data=model.shared(own());await rpc('alm_publish_profile',{p_profile:local,p_items:data.items,p_dna:data.dna,p_activity:data.activity});return {ok:true,owner:user.id,count:data.items.length,snapshotHash:snapshotHash(data)};},
  async refreshShared(){await current();const data=model.shared(own());const result=await rpc('alm_refresh_shared_profile',{p_items:data.items,p_dna:data.dna,p_activity:data.activity});return {...result,snapshotHash:snapshotHash(data)};},
  async withdraw(){await current();await rpc('alm_withdraw_profile',{});await api.saveProfile({...local,visibility:'private',share_library:false,share_favorites:false,share_watching:false,share_dna:false,share_activity:false});return {ok:true};},
  async friends(){const user=await current();const relationships=client.from('alm_friendships').select('*').or('requester.eq.'+user.id+',recipient.eq.'+user.id).order('created_at',{ascending:false}).then(check);const [rows,cards,stats]=await Promise.all([relationships,rpc('alm_friend_cards',{}),relationships.then(rows=>libraryStats(client,user.id,rows))]);return {userId:user.id,relationships:rows,cards,libraryStats:stats};},
  async request(handle){await current();if(!/^[a-z0-9_]{3,24}$/.test(handle))throw Error('ALM_COMMUNITY_HANDLE');return rpc('alm_request_friend',{p_handle:handle});},
  async friendship(id,action){await current();if(!uuid(id)||!['accept','decline','remove','block','unblock'].includes(action))throw Error('ALM_COMMUNITY_INPUT');return rpc('alm_friend_action',{p_id:id,p_action:action});},
  async profile(id){await current();if(!uuid(id))throw Error('ALM_COMMUNITY_INPUT');const profiles=check(await client.from('alm_profiles').select('*').eq('id',id));if(!profiles.length)throw Error('ALM_COMMUNITY_PROFILE_PRIVATE');const rows=[];for(let offset=0;offset<20000;offset+=500){const batch=check(await client.from('alm_library').select('*').eq('owner_id',id).order('mal_id').range(offset,offset+499));rows.push(...batch);if(batch.length<500)break;}const [dna,activity]=await Promise.all([client.from('alm_dna').select('data').eq('owner_id',id),client.from('alm_activity').select('data').eq('owner_id',id)]);const items=rows;return {profile:profiles[0],items,summary:model.summary(items),dna:check(dna)[0]?.data||[],activity:check(activity)[0]?.data||[],comparison:model.compare(own().items,items,check(dna)[0]?.data||[])};},
  async activity(action,{id=null,malId=null,page=0,owner}={}){
   const user=await current();
   if(owner!==undefined&&owner!==user.id)throw Error('SESSION_EXPIRED');
   if(!Number.isSafeInteger(page)||page<0||page>100000)throw Error('ALM_COMMUNITY_INPUT');
   if(['seen','confirm','thanks','love','fire','watch','unreact'].includes(action)&&!uuid(id))throw Error('ALM_COMMUNITY_INPUT');
   if(action==='confirm'&&(!Number.isSafeInteger(malId)||malId<1||!getAnimes().some(a=>Number(a.malId)===malId)))throw Error('ALM_COMMUNITY_INPUT');
   const result=await rpc('alm_recommendation_activity',{p_action:action,p_id:id,p_mal:malId,p_page:page});
   if(result?.userId&&result.userId!==user.id)throw Error('SESSION_EXPIRED');
   return result;
  },
  async hideRecommendations(owner,ids){
   const user=await current();
   if(owner!==user.id)throw Error('SESSION_EXPIRED');
   if(!Array.isArray(ids)||!ids.length||ids.length>50||!ids.every(id=>typeof id==='string'&&uuid(id))||new Set(ids).size!==ids.length)throw Error('ALM_COMMUNITY_INPUT');
   return {removed:await rpc('alm_hide_recommendations',{p_ids:ids})};
  },
  async recommendations(){const user=await current();return {userId:user.id,items:check(await client.from('alm_recommendations').select('*').eq('recipient',user.id).order('created_at',{ascending:false}).limit(100))};},
  async recommend(recipient,malId,message){
   await current();if(!uuid(recipient))throw Error('ALM_COMMUNITY_INPUT');
   const id=Number(malId);if(!Number.isSafeInteger(id)||id<1)throw Error('ALM_COMMUNITY_INPUT');
   // Own library entries retain their old behaviour. Any other recommendation must
   // resolve to a verified, local MAL catalogue entry, never an arbitrary client title.
   // Sending one recommendation does not need DNA, statistics or watch-event
   // aggregation from own(). Reuse the exact owner-item normalization only.
   let anime=model.ownItems(getAnimes(),favorites).find(i=>i.mal_id===id),content=anime;
   if(!anime){const metadata=getCatalogByMalId(id);if(!metadata)throw Error('ALM_COMMUNITY_ANIME');
    content={...metadata,mal_id:id,title:metadata.officialTitle||metadata.title,image_url:metadata.imageUrl||metadata.poster||''};
    anime=model.item(content);
   }
   if(!anime?.title)throw Error('ALM_COMMUNITY_ANIME');
   await api.age();if(!model.shareAllowed(content,age))throw Error('CONTENT_NOT_SHARED');
   return rpc('alm_recommend',{p_recipient:recipient,p_anime:{mal_id:id,title:anime.title,image_url:model.poster(anime.image_url)},p_message:String(message||'').slice(0,500)});
  },
  async markRecommendation(id){await current();if(!uuid(id))throw Error('ALM_COMMUNITY_INPUT');return rpc('alm_read_recommendation',{p_id:id});},
  async close(){client?.auth.stopAutoRefresh();},
 };
 return require('./community-account')({api,client,current,check,own,directory,config,authSecurity,getProfile:()=>local,setProfile:p=>{local=model.profile(p);atomicJson(file,local);},device:{name:require('node:os').hostname(),platform:process.platform},ready});
}
function mountCommunity(app,community){const route=(method,url,fn)=>app[method](url,async(req,res)=>{res.set('Cache-Control','no-store');try{res.json(await fn(req));}catch(e){res.status(e.status||400).json({error:security.errorCode(e),detail:e.detail||''});}});route('get','/api/community/public-config',()=>community.publicConfig());route('get','/api/community/status',()=>community.status());route('post','/api/community/finish-signup',r=>community.finishSignup(r.body||{}));route('post','/api/community/age',r=>community.saveAge(r.body||{}));route('post','/api/community/auth',r=>community.auth(r.body||{}));route('post','/api/community/recovery',r=>community.recovery(r.body?.email,r.body?.captchaToken));route('post','/api/community/resend',r=>community.resend(r.body?.email,r.body?.captchaToken));route('get','/api/community/sessions',()=>community.sessions());route('post','/api/community/sessions/:id/revoke',r=>community.revokeSession(r.params.id));route('post','/api/community/sensitive',r=>community.sensitive(r.body?.action,r.body?.password,r.body?.captchaToken,r.body||{}));route('get','/api/community/mfa',()=>community.mfaState());route('post','/api/community/mfa/verify',r=>community.mfaVerify(r.body||{}));route('post','/api/community/mfa/cancel',r=>community.mfaCancel(r.body||{}));route('post','/api/community/mfa/enroll',r=>community.mfaEnroll(r.body||{}));route('post','/api/community/mfa/enroll/verify',r=>community.mfaEnrollVerify(r.body||{}));route('post','/api/community/mfa/enroll/cancel',r=>community.mfaEnrollCancel(r.body||{}));route('post','/api/community/mfa/change',r=>community.mfaChange(r.body||{}));route('post','/api/community/sync',r=>community.syncPreference(r.body?.enabled));route('post','/api/community/logout',()=>community.logout());route('put','/api/community/profile',r=>community.saveProfile(r.body||{}));route('put','/api/community/favorite',r=>community.favorite(r.body?.malId,r.body?.value));route('post','/api/community/publish',()=>community.publish());route('post','/api/community/withdraw',()=>community.withdraw());route('get','/api/community/friends',()=>community.friends());route('post','/api/community/friends',r=>community.request(String(r.body?.handle||'')));route('post','/api/community/friends/:id',r=>community.friendship(r.params.id,r.body?.action));route('get','/api/community/profiles/:id',r=>community.profile(r.params.id));
 route('get','/api/community/recommendations/history',r=>{
  const direction=r.query?.direction;
  if(!['received','sent','unread'].includes(direction))throw Error('ALM_COMMUNITY_INPUT');
  return community.activity(direction,{page:Number(r.query.page??0)});
 });
 route('post','/api/community/recommendations/hide',r=>community.hideRecommendations(r.body?.owner,r.body?.ids));
 route('post','/api/community/recommendations/activity',r=>{
  const {action,owner,id,malId}=r.body||{};
  if(!uuid(owner)||!['confirm','seen','mute','resume','thanks','love','fire','watch','unreact'].includes(action))throw Error('ALM_COMMUNITY_INPUT');
  return community.activity(action,{owner,id,malId});
 });
 route('get','/api/community/recommendations',()=>community.recommendations());route('post','/api/community/recommendations',r=>community.recommend(r.body?.recipient,r.body?.malId,r.body?.message));route('post','/api/community/recommendations/:id/read',r=>community.markRecommendation(r.params.id));}
module.exports={createCommunity,mountCommunity,configuration};
