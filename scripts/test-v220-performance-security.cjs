'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{performance}=require('node:perf_hooks');
const M=require('../public/v220-watch-model'),store=require('../lib/media-associations'),{createPreviewCoverGate}=require('../lib/media-cover-preview'),{createCoverCache,safeSource}=require('../lib/cover-cache');
const {validIpcSender,localAuthority}=require('../lib/local-security');
const main=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),start=main.indexOf('  function scanLinkRows('),end=main.indexOf("  ipcMain.handle('media-summary'",start);
assert(start>=0&&end>start);
// Exact bounded integrity-read memo. This counts repair passes rather than
// assuming a fixed machine speed; each read must return an independent snapshot.
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),memoStart=server.indexOf('let libraryReadMemo=null;'),memoEnd=server.indexOf('function readAnimes(',memoStart);
assert(memoStart>=0&&memoEnd>memoStart);
let repairs=0,dirty=false,ready=true;
const checked=new Function('db','crypto','ensureLibraryIntegrity',server.slice(memoStart,memoEnd)+';return checkedLibraryItems;')({isReady:()=>ready},require('node:crypto'),items=>{repairs++;return {items:items.map(item=>({...item,notes:item.notes||''})),changed:dirty};});
const memoStats=[];
for(const count of [100,1000,5000,10000]){
 const fixture=Array.from({length:count},(_,i)=>({id:i+1,title:'Fictional '+i,status:'Watching',tags:['fixture'],notes:'Keep'}));
 const previous=repairs,t0=performance.now();let first=checked(fixture);const cold=performance.now()-t0,t1=performance.now();
 first[0].tags.push('changed by caller');first[0].notes='changed by caller';
 const second=checked(fixture.map(a=>({...a,tags:['fixture']})));
 const warm=performance.now()-t1;assert.equal(repairs-previous,1,'Same snapshot repairs once: '+count);assert.equal(second[0].notes,'Keep');assert.deepEqual(second[0].tags,['fixture']);
 fixture[0]={...fixture[0],notes:'Changed in storage',tags:['fixture']};assert.equal(checked(fixture)[0].notes,'Changed in storage');assert.equal(repairs-previous,2);
 memoStats.push({count,coldMs:Math.round(cold),warmMs:Math.round(warm),repairPasses:repairs-previous});
}
dirty=true;const dirtyFixture=[{id:1,title:'Dirty'}],previous=repairs;checked(dirtyFixture);checked(dirtyFixture);assert.equal(repairs-previous,2,'A repair still needed is never cached');
dirty=false;const oversized=[{id:2,title:'Large',notes:'x'.repeat(2*1024*1024+1)}],beforeLarge=repairs;checked(oversized);checked(oversized);assert.equal(repairs-beforeLarge,2,'Bounded memory: oversized snapshots bypass memo');
ready=false;const beforeReady=repairs;checked([{id:3,title:'Startup'}]);checked([{id:3,title:'Startup'}]);assert.equal(repairs-beforeReady,2);
console.log('ALM_INTEGRITY_MEMO_FIXTURE '+JSON.stringify(memoStats));
const scanned=Array.from({length:1000},(_,i)=>({relativePath:'episode-'+i+'.mkv',episodeGuess:i+1}));
const linked={key:'episode-42.mkv',malId:5,episodeGuess:4,episodeEndGuess:6,seasonGuess:2};
let hashes=0;
const scanRows=new Function('mediaLinks','mediaStore',main.slice(start,end)+';return scanLinkRows;')(()=>[linked],{key:(_root,file)=>{hashes++;return file;},pathIdentity:(_root,file)=>file,indexPaths:()=>new Map()});
const single=scanRows({root:'/fixture',files:scanned},42);
assert.equal(hashes,1,'Dissociating a single file must not calculate hashes for the entire scan');
assert.equal(single[0].index,42);assert.equal(single[0].episodeEndGuess,6);
const records=Array.from({length:1000},(_,i)=>({id:i+1,status:'Watching',episodesSeen:1+i%20,episodesTotal:50,title:'Anime '+i,watchEvents:Array.from({length:100},(_,j)=>({date:new Date(1700000000000+j*86400000+i*60000).toISOString()}))}));
let calls=0;const parse=Date.parse;Date.parse=(...args)=>{calls++;return parse(...args);};let rows,ms;
try{const start=performance.now();rows=M.resumeRows(records);ms=performance.now()-start;}finally{Date.parse=parse;}
assert.equal(rows.length,1000);assert(calls<=100000,'Watch dates parsed once per record, not per comparison');
let time=100;const gate=createPreviewCoverGate({limit:2,ttlMs:50,now:()=>time});
assert(!gate.permits(1));gate.remember([{malId:1},{malId:2},{malId:-1}]);assert(gate.permits(1));gate.remember([{malId:3}]);assert(!gate.permits(1)&&gate.permits(3));time+=51;assert(!gate.permits(3));assert(!gate.permits('https://example.com'));
const mainFrame={url:'http://127.0.0.1:3123/'},contents={mainFrame},win={webContents:contents};
assert(validIpcSender({sender:contents,senderFrame:mainFrame},win,'http://127.0.0.1:3123'));
assert(!validIpcSender({sender:contents,senderFrame:{url:mainFrame.url}},win,'http://127.0.0.1:3123'),'Subframe IPC rejected');
assert(!validIpcSender({sender:{},senderFrame:mainFrame},win,'http://127.0.0.1:3123'));
assert(!localAuthority('external.invalid:3123',3123));assert(!localAuthority('127.0.0.1:4444',3123));
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alm-perf-'));try{
 const file=path.join(dir,'links.json'),root=path.join(dir,'video');fs.mkdirSync(root);
 for(let i=1;i<=12;i++){const filename='Episode '+i+'.mkv';fs.writeFileSync(path.join(root,filename),'fixture');store.record(file,{root,relativePath:filename,filename,malId:50,episodeGuess:i});}
 let reads=0;const old=fs.readFileSync;fs.readFileSync=function(name,...args){if(name===file)reads++;return old.call(this,name,...args);};
 try{const result=await store.availability(file,Array.from({length:12},(_,i)=>({malId:50,episode:i+1})));assert(result.every(r=>r.available));assert.equal(reads,1,'One snapshot for the full availability batch');}finally{fs.readFileSync=old;}
 let downloads=0;
 const cache=createCoverCache({directory:path.join(dir,'covers'),fetchImage:async(url,opts)=>{assert.equal(opts.requireHttps,true);assert(opts.allowedHosts.has('cdn.myanimelist.net'));downloads++;return {bytes:Buffer.concat([Buffer.from([0xff,0xd8,0xff]),Buffer.alloc(1021,0x4f)])};}});
 const url='https://cdn.myanimelist.net/images/anime/1/fixture.jpg';
 assert.equal(await cache.get(url,{offline:true}),'');assert.equal(downloads,0);
 const covers=await Promise.all(Array.from({length:8},()=>cache.get(url)));
 assert(covers[0]);assert.equal(new Set(covers).size,1);assert.equal(downloads,1);
 assert.equal(await cache.get(url,{offline:true}),covers[0]);assert.equal(downloads,1);
 assert.equal(safeSource('https://cdn.myanimelist.net@evil.invalid/test.jpg'),'');
 assert.equal(await cache.get('http://127.0.0.1:3123/a.jpg'),'');assert.equal(downloads,1);
 console.log('ALM_PERFORMANCE_FIXTURE '+JSON.stringify({watching:rows.length,dateParses:calls,sortMs:Math.round(ms),availabilityFileReads:reads,coverDownloads:downloads,coverGate:'bounded+expiring'}));
}finally{fs.rmSync(dir,{force:true,recursive:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
