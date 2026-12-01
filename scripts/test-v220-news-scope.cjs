'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),source=read('public/alm-v2.js');
const start=source.indexOf('function buildNewsQueryParamsV2('),end=source.indexOf('function setNewsQuickRangeV2(',start);
const pageStart=source.indexOf('async function loadMoreNewsFromServerV2()'),pageEnd=source.indexOf('async function updateNewsRetentionV2(',pageStart);
assert(start>=0&&end>start&&pageStart>=0&&pageEnd>pageStart);
const requests=[],notices=[],button={disabled:false,textContent:''};
const context=vm.createContext({
 URLSearchParams,_newsLang:'fr',_newsQueryScope:'fr',_newsRequestSerial:1,_newsMoreFlight:null,_newsCache:[{newsKey:'fr-1'}],_newsMeta:{truncated:true,offset:0,count:1},_newsDisplayLimit:31,
 document:{getElementById:()=>button},newsKeyV2:item=>item.newsKey,renderNewsV2:()=>{},
 syncNewsHistoryMetaV2:data=>{context._newsMeta={...context._newsMeta,...data};},
 window:{notifyApp:msg=>notices.push(msg)},
 fetch:url=>new Promise(resolve=>requests.push({params:new URL(url,'http://127.0.0.1:3123').searchParams,resolve}))
});
vm.runInContext(source.slice(start,end)+'\n'+source.slice(pageStart,pageEnd),context);
for(const lang of ['fr','ja','es','en','de','pt-BR','zh-CN','all']){context._newsLang=lang;const p=context.buildNewsQueryParamsV2(false,1000,1000);assert.equal(p.get('lang'),lang==='all'?null:lang);assert.equal(p.get('offset'),'1000');assert.equal(p.get('limit'),'1000');for(const filter of ['category','from','to'])assert(!p.has(filter));}
assert(source.includes('scope === _newsLang && !controller.signal.aborted'));
const server=read('server.js');assert(server.includes("res.set('Cache-Control','private, no-cache');"));assert(server.includes('mediaCoverGate.permits(id)'));
function answer(request,items,truncated=true,ok=true){request.resolve({ok,json:async()=>({items,truncated,error:ok?undefined:'STALE_ERROR'})});}
(async()=>{
 context._newsLang='fr';
 const old=context.loadMoreNewsFromServerV2();await context.loadMoreNewsFromServerV2();assert.equal(requests.length,1,'Duplicate requests must coalesce');
 assert.equal(requests[0].params.get('lang'),'fr');assert.equal(requests[0].params.get('offset'),'1');
 context._newsRequestSerial++;context._newsLang=context._newsQueryScope='ja';context._newsCache=[{newsKey:'ja-1'}];context._newsMeta={truncated:true,offset:0,count:1};
 const active=context.loadMoreNewsFromServerV2();assert.equal(requests[1].params.get('lang'),'ja');assert.equal(requests[1].params.get('offset'),'1');
 answer(requests[0],[],false,false);await old;assert.equal(notices.length,0,'Stale errors do not affect the current language');
 answer(requests[1],[{newsKey:'ja-1'},{newsKey:'ja-2'}]);await active;assert.equal(context._newsCache.length,2,'Duplicate article ignored');
 const last=context.loadMoreNewsFromServerV2();assert.equal(requests[2].params.get('offset'),'3','Pagination advances by consumed server rows, not local unique rows');
 answer(requests[2],[{newsKey:'ja-3'}],false);await last;assert.equal(context._newsCache.length,3);assert.equal(context._newsMeta.truncated,false);
 await context.loadMoreNewsFromServerV2();assert.equal(requests.length,3,'Complete history does not fetch again');
 context._newsLang='es';context._newsQueryScope='es';context._newsRequestSerial++;context._newsCache=[{newsKey:'es-1'}];context._newsMeta={truncated:true,offset:0,count:1};
 const staleSuccess=context.loadMoreNewsFromServerV2();context._newsLang='fr';context._newsQueryScope='fr';context._newsRequestSerial++;context._newsCache=[{newsKey:'fr-2'}];
 answer(requests[3],[{newsKey:'es-2'}],false);await staleSuccess;assert.equal(context._newsCache.length,1);assert.equal(context._newsCache[0].newsKey,'fr-2','Late articles cannot enter another language');
 console.log('OK scoped news requests for seven languages and all; deduplication, cursor, stale success/error and private cover revalidation guards.');
})().catch(error=>{console.error(error);process.exitCode=1;});
