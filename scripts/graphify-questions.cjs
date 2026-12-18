'use strict';
// Developer-only: controlled, bounded query batch. No shell, no live database.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function validate(config){
 assert.equal(config?.schema,1);
 assert(Array.isArray(config.questions)&&config.questions.length>=1&&config.questions.length<=12);
 const names=new Set();
 for(const item of config.questions){
  assert(item&&/^[a-z][a-z0-9-]{0,39}$/.test(item.name)&&!names.has(item.name),'Invalid query label');
  names.add(item.name);
  assert(typeof item.query==='string'&&item.query.length>=2&&item.query.length<=160&&/^[\p{L}\p{N}][\p{L}\p{N} ._:/-]*$/u.test(item.query),'Invalid query text');
 }
 return config.questions;
}
function run(){
 const questions=validate(JSON.parse(fs.readFileSync(path.join(__dirname,'graphify-questions.json'),'utf8')));
 for(const {name,query} of questions){
  const child=spawnSync(process.execPath,[path.join(__dirname,'graphify-local.cjs'),'query',query],{cwd:root,encoding:'utf8',shell:false,timeout:60000,maxBuffer:1024*1024});
  if(child.error||child.status!==0||!child.stdout?.trim())throw Error('Graphify query failed: '+name);
  // One escaped log line; cap output and make truncation explicit.
  const output=child.stdout;
  console.log('ALM_GRAPH_QUERY='+JSON.stringify({name,query,output:output.slice(0,8000),truncated:output.length>8000}));
 }
}
module.exports={validate};
if(require.main===module)run();
