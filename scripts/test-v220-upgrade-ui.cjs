'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('public/index.html');
for(const id of ['v220SavedRows','v220Connectivity','v220MissingRows','v220MediaTab','v220CheckPossession'])
 assert(html.includes('id="'+id+'"'),'Missing local-first UI: '+id);
assert(html.indexOf('/v220-media-match.js')<html.indexOf('/v220-features.js'));
assert(html.indexOf('/v220-episode-gaps.js')<html.indexOf('/v220-features.js'));
const {window}=new JSDOM(html,{url:'http://127.0.0.1:3123/',runScripts:'outside-only',pretendToBeVisual:true});
const library=[
 {id:1,malId:11,title:'Frieren',status:'Watching',manualSeasonNumber:1,episodesSeen:10,episodesTotal:28},
 {id:2,malId:12,title:'Frieren',status:'Watching',manualSeasonNumber:2,episodesSeen:2,episodesTotal:12}
];
window.ALM_DESIGN={language:()=> 'fr'};
window._almAnimes=library;
window.showV2Page=(page)=>{window.document.getElementById(page)?.classList.remove('hidden');};
window.notifyApp=()=>{};
window.fetch=async(url,opts)=>{if(url==='/api/v220/sequels')return {ok:true,json:async()=>({items:[]})};
 if(url==='/api/v220/media-candidates'){assert.equal(opts.method,'POST');return {ok:true,json:async()=>({items:{Frieren:[],Naruto:[]}})};}
 if(url==='/api/airing')return {ok:true,json:async()=>({items:[{animeId:1,episode:11,airingAt:Math.floor(Date.now()/1000)-30},{animeId:1,episode:13,airingAt:Math.floor(Date.now()/1000)-10},{animeId:1,episode:14,airingAt:Math.floor(Date.now()/1000)+1000}]})};
 throw Error('unexpected network '+url);};
let openCount=0,associationCount=0,summaryReads=0;
window.animeManager={
 mediaSummary:async()=>{summaryReads++;return [{malId:11,count:2,latestEpisode:13,episodes:[11,13]}];},
 mediaSaved:async()=>[{key:'a'.repeat(64),malId:11,episodeGuess:11,filename:'Frieren S01E11.mkv',folder:'Series',legacy:false}],
 mediaOpenEpisode:async(id,ep)=>{assert.equal(id,11);assert.equal(ep,11);openCount++;return {ok:true,filename:'Frieren S01E11.mkv'};},
 mediaSelectAndScan:async()=>({root:'D:\\MyAnime',files:[
  {index:0,filename:'Frieren S01E11.mkv',relativePath:'Frieren S01E11.mkv',titleGuess:'Frieren',seasonGuess:1,episodeGuess:11,sizeBytes:1000},
  {index:1,filename:'Frieren - 11.mkv',relativePath:'Frieren - 11.mkv',titleGuess:'Frieren',seasonGuess:0,episodeGuess:11,sizeBytes:1000},
  {index:2,filename:'Naruto S01E03.mkv',relativePath:'Naruto S01E03.mkv',titleGuess:'Naruto',seasonGuess:1,episodeGuess:3,sizeBytes:1000}
 ],summary:{videoFiles:3}}),
 mediaAssociate:async(index,malId,correction)=>{assert.equal(index,0);assert.equal(malId,11);assert.equal(correction.episode,11);assert.equal(correction.season,1);associationCount++;return {key:'a'.repeat(64)};},
 mediaCheckEpisodes:async requests=>requests.map(r=>({...r,available:r.episode===11,code:r.episode===11?'':'ALM_MEDIA_FILE_UNAVAILABLE'})),
 mediaDissociate:async()=>true
};
window.eval(read('public/v220-media-match.js'));
window.eval(read('public/v220-episode-gaps.js'));
window.eval(read('public/v220-features.js'));
window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
const flush=()=>new Promise(resolve=>setTimeout(resolve,35));
(async()=>{
 await flush();
 assert(window.document.querySelector('#v220SavedRows').textContent.includes('Frieren S01E11.mkv'),'Saved links should be visible without rescanning or Internet');
 assert(window.document.querySelector('#v220MissingRows').textContent.includes('12'),'Only gaps between linked 11 and 13 are reported');
 const before=summaryReads;for(let i=0;i<5;i++){window.dispatchEvent(new window.Event('alm:library-rendered'));window.dispatchEvent(new window.Event('alm:collection-changed'));}await flush();
 assert.equal(summaryReads,before,'Ordinary library renders reuse the association snapshot without disk I/O');
 const opener=window.document.querySelector('#v220SavedRows button');
 assert(opener&&!opener.disabled);opener.click();await flush();assert.equal(openCount,1,'File open requires explicit action');
 window.document.getElementById('v220MediaTab').click();
 window.document.getElementById('v220MediaChoose').click();await flush();
 const cards=[...window.document.querySelectorAll('#v220MediaRows .alm-v220-media-card')];
 assert.equal(cards.length,3);
 const exact=cards[0].querySelector('button.alm-v220-action');
 assert(exact&&!exact.disabled,'Exact known-season match is suggested for confirmation');
 const ambiguous=cards[1].querySelector('button.alm-v220-action');
 assert(ambiguous.disabled,'A title shared by two seasons must not be preselected');
 const choices=[...cards[1].querySelector('select').options].map(o=>o.value);
 assert(choices.includes('11')&&choices.includes('12'),'Both candidate seasons are offered for review');
 const unrelated=cards[2].querySelector('button.alm-v220-action');
 assert(unrelated.disabled,'A substring title must not auto-link to a different anime');
 exact.click();await flush();assert.equal(associationCount,1);
 window.document.getElementById('navSeasonNews').click();await flush();
 const possession=window.document.getElementById('v220PossessionRows');
 assert(possession.textContent.includes('Associé · à vérifier'));
 assert(!possession.textContent.includes('Épisode 14'),'Future episodes cannot be marked aired');
 window.document.getElementById('v220CheckPossession').click();await flush();
 assert(possession.textContent.includes('Fichier présent'));
 assert(possession.textContent.includes('Fichier inaccessible ou ambigu'));
 Object.defineProperty(window.navigator,'onLine',{value:false,configurable:true});
 window.dispatchEvent(new window.Event('offline'));
 assert(window.document.getElementById('v220Connectivity').textContent.includes('Hors connexion'));
 assert(window.document.getElementById('v220SavedRows').textContent.includes('Frieren'));
 window.close();
 console.log('OK V2.2 UX: offline persisted links, local file action, verified episode gaps, ambiguous matching and user-only associations.');
})().catch(error=>{console.error(error);window.close();process.exitCode=1;});
