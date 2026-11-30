'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),source=read('public/alm-v2.js');
const start=source.indexOf('function buildNewsQueryParamsV2('),end=source.indexOf('function setNewsQuickRangeV2(',start);
assert(start>=0&&end>start);
const context=vm.createContext({URLSearchParams,_newsLang:'fr'});vm.runInContext(source.slice(start,end),context);
for(const lang of ['fr','ja','es','en','de','pt-BR','zh-CN','all']){context._newsLang=lang;const p=context.buildNewsQueryParamsV2(false,1000,1000);assert.equal(p.get('lang'),lang==='all'?null:lang);assert.equal(p.get('offset'),'1000');assert.equal(p.get('limit'),'1000');}
assert(source.includes('scope === _newsLang && !controller.signal.aborted'));
assert(source.includes('scope !== _newsLang || cache !== _newsCache'));
const server=read('server.js');assert(server.includes("res.set('Cache-Control','private, no-cache');"));assert(server.includes('mediaCoverGate.permits(id)'));
console.log('OK scoped news requests for seven languages and all; stale pagination and private cover revalidation guards.');
