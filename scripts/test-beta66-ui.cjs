'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),tick=()=>new Promise(r=>setTimeout(r,30));
const A='00000000-0000-0000-0000-000000000001',B='00000000-0000-0000-0000-000000000002',C='00000000-0000-0000-0000-000000000003';
(async()=>{
 const dom=new JSDOM(read('public/index.html'),{url:'http://127.0.0.1:3123',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 try{
  await new Promise(r=>w.document.addEventListener('DOMContentLoaded',r,{once:true}));
  let language='fr';const copies={},posts=[],opened=[];w.ALM_I18N={getLanguage:()=>language};w.showV2Page=()=>{};w.matchMedia=()=>({matches:true});w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};w.ALM_SCROLL_PROGRESS={mount(){}};w.ALM_COMMUNITY_ERROR=e=>e.message;w.ALM_CLIPBOARD={copy:async()=>true};
  const evaluate=f=>w.eval(read('public/'+f));for(const f of ['design-copy.js','design-core.js','watch-status.js','season-reference.js','series-state.js','community-content.js','community-age.js','community-model.js','community-security.js','community-copy.js','community-upgrade-copy.js','community-workspace-copy.js'])evaluate(f);
  const M=w.ALM_COMMUNITY_MODEL,profile=M.profile({id:A,display_name:'Me',discriminator:1,visibility:'friends',share_library:true});
  const local=[{malId:80,title:'My watching',status:'Watching'},{malId:81,title:'My paused',status:'On-Hold'},{malId:25,title:'Private adult',status:'Completed',score:10}];
  const own={profile,items:M.ownItems(local),dna:[],activity:[]},network={available:true,libraries:2,animes:5001},friend={profile:M.profile({id:B,display_name:'Friend',discriminator:2,visibility:'friends'}),items:M.items([{malId:1,title:'Series',status:'Completed',episodesSeen:12,episodesTotal:12,score:9,type:'TV'},{malId:5,title:'Series Season 2',status:'Watching',episodesSeen:3,episodesTotal:12,score:8,type:'TV'},{malId:6,title:'Paused',status:'On-Hold',type:'TV'}]),dna:[],activity:[]};
  friend.items.forEach(i=>i.image_url='https://cdn.myanimelist.net/images/anime/'+i.mal_id+'.jpg');
  w.ALM_COMMUNITY_API=async(endpoint,method='GET',body)=>{
   if(endpoint==='status')return {configured:true,connected:true,user:{id:A,email:'fixture@invalid.test'},identity:profile,own,sync:{auto:true,publishedAt:'2026-10-17',dirty:false},notifications:{count:0}};
   if(endpoint==='friends')return {userId:A,cards:[friend.profile,{id:C,display_name:'Second',discriminator:3}],relationships:[B,C].map(id=>({id,requester:A,recipient:id,status:'accepted'})),libraryStats:network};
   if(endpoint==='profiles/'+B)return friend;
   if(endpoint==='recommendations')return {userId:A,items:[]};
   throw Error('Unexpected endpoint '+endpoint);
  };
  w.fetch=async(url,opts={})=>{if(url==='/api/animes'&&opts.method==='POST'){const payload=JSON.parse(opts.body);posts.push(payload);local.push(payload);own.items=M.ownItems(local);return {ok:true,json:async()=>payload};}if(url==='/api/animes')return {ok:true,json:async()=>local};throw Error('Unexpected fetch '+url);};
  w.ALM_CATALOG={openRecords:(records,index)=>opened.push({records,index})};
  for(const f of ['community-requests.js','community-charter.js','community-workspace.js','community.js','community-ui-extra.js'])evaluate(f);
  for(const tab of ['summary','friends','library']){await w.ALM_COMMUNITY.open('',tab);assert.equal(w.document.querySelectorAll('.comm-network-stats-five .comm-stat').length,5,tab);assert.deepEqual([...w.document.querySelectorAll('.comm-network-stats-five strong')].map(n=>n.textContent),['2','0','2','2','5001']);}
  await w.ALM_COMMUNITY.open('','friend-library');assert.equal(w.document.querySelectorAll('.comm-network-stats-five').length,0);assert.equal(w.document.querySelectorAll('.comm-friend-library-header .comm-network-stats-two .comm-stat').length,3);
  const choice=w.document.getElementById('commFriendChoice');choice.value='Friend#0002';choice.form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick();
  assert.deepEqual([...w.document.querySelectorAll('.comm-library-stats strong')].map(n=>n.textContent),['3','1','1','1','0']);
  const series=w.document.querySelector('.comm-series-card');assert(series.querySelector('img'));assert(!series.querySelector('summary'));assert(series.querySelector('.comm-series-meta').textContent.includes('15 / 24'));assert.equal(w.document.querySelectorAll('.comm-grid>.comm-series-card').length,1);
  series.querySelector('.series-show').click();await tick();const modal=w.document.getElementById('commDialog');assert(modal.open);assert.equal(modal.querySelectorAll('[data-comm-action=anime-detail]').length,2);assert(modal.textContent.includes('Series Season 2'));
  modal.querySelector('[data-comm-action=anime-detail][data-mal-id="5"]').click();await tick();assert.equal(opened.length,1);assert.equal(opened[0].index,1);assert.equal(opened[0].records.length,2);for(const r of opened[0].records)for(const privateKey of ['status','score','episodesSeen','favorite'])assert(!(privateKey in r));
  // V2.2.0: the season dialog uses the same explicit status selector as other shared cards.
  const seasonCard=modal.querySelector('[data-comm-anime="5"]'),seasonStatus=seasonCard.querySelector('[data-comm-status-choice]'),seasonApply=seasonCard.querySelector('[data-comm-action=add-status]');
  assert.equal(seasonCard.querySelectorAll('[data-comm-action=add-status]').length,1);
  assert.deepEqual([...seasonStatus.options].slice(1).map(o=>o.value),[...w.ALM_WATCH_STATUS.values]);
  assert.equal(seasonStatus.value,'','Friend status is not a local status');
  assert(seasonApply.disabled,'No status is applied without an explicit selection');
  seasonStatus.value='Watching';seasonStatus.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert(!seasonApply.disabled);assert.equal(posts.length,0,'Selection alone must not write');
  seasonApply.click();seasonApply.click();await tick();
  assert.equal(posts.length,1,'Repeated confirmation must not duplicate an anime');
  assert.equal(posts[0].status,'Watching');assert.equal(posts[0].episodesSeen,'0');assert.equal(posts[0].score,'0');assert.equal(posts[0].malId,5);
  assert.equal(seasonStatus.value,'Watching');assert.equal(seasonApply.textContent,'Modifier');assert(seasonApply.disabled,'Saved status is a no-op');
  assert(!seasonStatus.disabled);assert.equal(seasonCard.querySelector('.comm-status-control').dataset.currentStatus,'Watching');
  assert.equal(friend.items.find(i=>i.mal_id===5).episodes_seen,3,'Shared progress is unchanged');assert.equal(friend.items.find(i=>i.mal_id===5).score,8,'Shared score is unchanged');modal.close();
  w.document.querySelector('[data-comm-stat="On-Hold"]').click();assert.equal(w.document.querySelectorAll('#commLibraryResults [data-comm-anime]').length,1);assert.equal(w.document.querySelector('#commLibraryResults [data-comm-anime]').dataset.commAnime,'6');w.document.getElementById('commResetFilters').click();
  const search=w.document.querySelector('[data-comm-filter=query]');search.value='Series';search.dispatchEvent(new w.Event('input',{bubbles:true}));network.animes=5002;await w.ALM_COMMUNITY.refresh();await tick();assert.equal(w.document.querySelector('[data-community-stat=friendLibraryAnimes] strong').textContent,'5002');assert.equal(w.document.querySelector('[data-comm-filter=query]').value,search.value);assert.equal(search.value,'Series');
  await w.ALM_COMMUNITY_WORKSPACE.openAccount();const exclusion=w.document.querySelector('#commAccountSettings [aria-describedby=commAdultShareHint]');assert(exclusion.checked&&exclusion.disabled);assert.equal(exclusion.nextElementSibling.textContent,'Exclure les contenus adultes de mon partage');assert(!exclusion.nextElementSibling.textContent.includes('Ecchi'));w.document.getElementById('commDialog').close();
  for(const code of ['fr','en','es','de','ja','pt-BR','zh-CN']){language=code;w.document.documentElement.lang=code;w.dispatchEvent(new w.Event('alm:language-changed'));for(const key of ['onhold','viewSeasons','visibleSeasons','friendLibraries','friendLibraryAnimes','excludeAdultSharing','adultSharingHelp'])assert.notEqual(w.ALM_COMMUNITY_T(key),key,code+key);}
  const stats=read('public/app.js').split('function renderStats() {')[1].split('\nfunction render()')[0];vm.runInNewContext('function renderStats(){'+stats+'\nrenderStats();',{animes:[{status:'Completed'},{status:'Watching'},{status:'On-Hold'},{status:'On Hold'},{status:'Plan to Watch'}],safeText:(k,n)=>copies[k]=n});assert.equal(copies.onholdCount,2);assert.equal(copies.totalCount,5);
  const layout=w.document.createElement('style');layout.textContent=read('public/design.css')+'\n'+read('public/community.css')+'\n'+read('public/community-workspace.css');w.document.head.append(layout);
  const hero=w.document.querySelector('.hero');assert.equal(w.getComputedStyle(hero).gridTemplateColumns,'repeat(5,minmax(0,1fr))');assert.deepEqual([...hero.querySelectorAll('.stat-card>span')].map(n=>n.id),['totalCount','completedCount','onholdCount','watchingCount','planCount']);
  const clip=w.document.querySelector('#aboutPage .donation-karaoke'),banner=w.document.querySelector('#dnaDashboard .dna-site-banner');
  assert(clip,'About keeps the video player');assert(clip.parentElement.classList.contains('about-media-main'));
  assert.equal(w.document.querySelector('#aboutPage .about-site-row, #aboutPage .alm-retro-banner, #aboutPage .about-site-link'),null);
  assert(banner,'Anime DNA keeps the linked GIF');assert.equal(banner.previousElementSibling.id,'dnaSideStats');assert.equal(banner.parentElement.id,'dnaDashboard');
  assert.equal(w.document.querySelectorAll('.alm-retro-banner').length,1);assert.equal(banner.href,'https://animelocalmanager.com/');assert.equal(banner.target,'_blank');assert(banner.relList.contains('noopener'));assert(banner.relList.contains('noreferrer'));assert.equal(banner.getAttribute('data-design-aria'),'bannerLabel');
  const image=banner.querySelector('#almRetroBanner');assert(image);assert.equal(image.getAttribute('src'),'/assets/design/alm-retro-banner.gif');assert.equal(image.getAttribute('width'),'450');assert.equal(image.getAttribute('height'),'140');assert.equal(w.document.querySelectorAll('#aboutPage .wallpaper-grid a').length,4);
  console.log('OK Beta66 UI: full series cards and season dialog, real anime popup scope, safe quick additions, five/three community counters, live counts without lost filters, paused counts and filter, mandatory content option in seven languages, linked GIF in Anime DNA, About video and four wallpapers retained.');
 }finally{w.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
