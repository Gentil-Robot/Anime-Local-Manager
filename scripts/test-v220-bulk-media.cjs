'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {window:w}=new JSDOM(read('public/index.html'),{url:'http://127.0.0.1:3123/',runScripts:'outside-only',pretendToBeVisual:true});
const d=w.document,$=id=>d.getElementById(id),wait=ms=>new Promise(r=>setTimeout(r,ms));
const existing={id:1,malId:10,title:'Example series',status:'Watching',episodesSeen:3},fresh={malId:20,title:'New series',type:'TV',episodes:50};
const fixture=Array.from({length:45},(_,index)=>({index,filename:'Series - '+(index+1)+'.mkv',relativePath:'Series - '+(index+1)+'.mkv',titleGuess:index===0?existing.title:fresh.title,episodeGuess:index+1,seasonGuess:1,confidence:'high'}));
fixture.push({index:45,filename:'Unknown OVA.mkv',relativePath:'Unknown OVA.mkv',titleGuess:'Unknown OVA',episodeGuess:0,seasonGuess:0,confidence:'review'});
let confirms=0,allow=false,reloads=0,adds=[],links=[],calls=0;
w._almAnimes=[existing];w.ALM_DESIGN={language:()=> 'fr'};w.notifyApp=()=>{};w.confirm=()=>{throw Error('native dialog')};w.showAppConfirm=async()=>{confirms++;return allow;};
w.ALM_BETA38={preparePayload:async payload=>payload};w.reloadAnimeLibrary=async()=>{reloads++;for(const a of adds)if(!w._almAnimes.some(x=>x.malId===a.malId))w._almAnimes.push({...a,id:2});};
w.fetch=async(url,options)=>{if(url==='/api/v220/media-candidates'){calls++;const titles=JSON.parse(options.body).titles;assert(titles.length<=40);return {ok:true,json:async()=>({items:Object.fromEntries(titles.map(t=>[t,[existing,fresh].filter(a=>a.title===t)]))})};}
 if(url==='/api/animes'){const a=JSON.parse(options.body);adds.push(a);return {ok:true,json:async()=>({ok:true})};}throw Error('Unexpected request '+url);};
w.animeManager={mediaSelectAndScan:async()=>({root:'X:/Fixture',scanId:'bulk-fixture',summary:{},files:fixture}),mediaAssociate:async(i,id,correction)=>{assert.equal(correction.scanId,'bulk-fixture');if(i===3)throw Error('ALM_MEDIA_FILE_CHANGED');links.push({i,id,correction});return {key:'key-'+i};},mediaSummary:async()=>[],mediaSaved:async()=>[]};
w.eval(read('public/watch-status.js'));w.eval(read('public/v220-media-match.js'));w.eval(read('public/v220-features.js'));d.dispatchEvent(new w.Event('DOMContentLoaded'));
async function until(test){for(let i=0;i<100;i++){if(test())return;await wait(10);}throw Error('Timed out');}
(async()=>{try{
 $('v220MediaChoose').click();await until(()=>$('v220MediaRows').querySelectorAll('.alm-v220-media-card').length===40);
 $('v220MediaSelectAll').click();await until(()=>$('v220MediaSelection').textContent==='45 / 46'&&!$('v220MediaAssociateAll').disabled);
 assert(calls<=3,'Only bounded local requests');
 $('v220MediaDeselectAll').click();assert.equal($('v220MediaSelection').textContent,'0 / 46');
 $('v220MediaSelectAll').click();await until(()=>$('v220MediaSelection').textContent==='45 / 46'&&!$('v220MediaAssociateAll').disabled);
 $('v220MediaBulkStatus').value='On-Hold';$('v220MediaApplyStatus').click();
 $('v220MediaAssociateAll').click();await until(()=>confirms===1&&!$('v220MediaAssociateAll').disabled);assert.equal(adds.length,0);assert.equal(links.length,0);
 allow=true;$('v220MediaAssociateAll').click();await until(()=>links.length===44&&reloads===1&&!$('v220MediaAssociateAll').disabled);
 assert.equal(adds.length,1);assert.equal(adds[0].status,'On-Hold');assert.equal(adds[0].episodesSeen,'0');assert.equal(existing.status,'Watching');assert.equal(existing.episodesSeen,3);
 assert(!links.some(x=>x.i===45));assert.equal($('v220MediaSelection').textContent,'1 / 46');assert($('v220MediaBulkReport').textContent.includes('ALM_MEDIA_FILE_CHANGED'));
 console.log('OK bulk media: selection across 40-row boundary, one confirmation, cancellation, common status, deduplication, preserved progress, explicit failure, no guessed OVA episode.');
}finally{w.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
