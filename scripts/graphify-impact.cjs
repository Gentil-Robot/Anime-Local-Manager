'use strict';
// Compare file-level graph evidence between two exact source checkouts.
// Never use unconnected symbols as proof of dead code or infer causality
// from extracted edges. This report is a review aid, not a release gate.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const VERSION='0.9.129',CAP=100,GRAPH='.release-work/graphify/graphify-out/graph.json';
const sort=items=>[...items].sort();
function trackedFiles(root){
 const out=execFileSync('git',['ls-files','--stage','-z'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
 const result=new Map();
 for(const row of out.split('\0').filter(Boolean)){
  const i=row.indexOf('\t'),m=/^(\d+) ([a-f0-9]+) 0$/.exec(row.slice(0,i));
  assert(i>0&&m,'Unexpected git index record');
  const name=row.slice(i+1);
  assert(!result.has(name),'Duplicate tracked path');
  result.set(name,m[1]+':'+m[2]);
 }
 return result;
}
function sourcePath(root,value,tracked){
 if(typeof value!=='string'||!value||value.includes('\0'))return '';
 const resolved=path.resolve(root,value.replace(/\\/g,'/'));
 const relative=path.relative(root,resolved).split(path.sep).join('/');
 if(!relative||relative==='..'||relative.startsWith('../')||path.isAbsolute(relative)||!tracked.has(relative))return '';
 return relative;
}
function snapshot(graph,root,tracked){
 assert.equal(graph?.graph?.graphify_version,VERSION,'Graph versions must match the pinned extractor');
 const edges=graph.links??graph.edges;
 assert(Array.isArray(graph.nodes)&&graph.nodes.length>0&&Array.isArray(edges)&&edges.length>0);
 const index=new Map(),files=new Map(),pairs=new Map();
 for(const n of graph.nodes){
  assert(n.id!==undefined&&!index.has(n.id),'Missing or duplicate graph node id');
  const file=sourcePath(root,n.source_file,tracked);
  index.set(n.id,file);
  if(file)files.set(file,(files.get(file)||0)+1);
 }
 for(const edge of edges){
  assert(index.has(edge.source)&&index.has(edge.target),'Dangling graph edge');
  const a=index.get(edge.source),b=index.get(edge.target);
  if(!a||!b||a===b)continue;
  const key=JSON.stringify(sort([a,b]));
  pairs.set(key,(pairs.get(key)||0)+1);
 }
 return {files,pairs,nodes:graph.nodes.length,edges:edges.length};
}
function compare(before,after,oldFiles,newFiles){
 const changed=sort(new Set([...oldFiles.keys(),...newFiles.keys()])).filter(name=>oldFiles.get(name)!==newFiles.get(name));
 const changedSet=new Set(changed);
 const indexed=changed.filter(n=>before.files.has(n)||after.files.has(n));
 const unindexed=changed.filter(n=>!before.files.has(n)&&!after.files.has(n));
 const neighbors=new Set(),deltas=[];
 for(const key of sort(new Set([...before.pairs.keys(),...after.pairs.keys()]))){
  const [a,b]=JSON.parse(key),oldCount=before.pairs.get(key)||0,newCount=after.pairs.get(key)||0;
  if(changedSet.has(a)&&!changedSet.has(b))neighbors.add(b);
  if(changedSet.has(b)&&!changedSet.has(a))neighbors.add(a);
  if(oldCount!==newCount)deltas.push({files:[a,b],before:oldCount,after:newCount});
 }
 const tests=sort(new Set([...changed,...neighbors])).filter(name=>/^scripts\/test-/.test(name)&&newFiles.has(name));
 const stats=s=>({nodes:s.nodes,edges:s.edges,sourceFiles:s.files.size,linkedFilePairs:s.pairs.size});
 const bounded=items=>({count:items.length,items:items.slice(0,CAP),truncated:items.length>CAP});
 return {before:stats(before),after:stats(after),changedTrackedFiles:bounded(changed),changedIndexedFiles:bounded(indexed),changedWithoutGraphSymbols:bounded(unindexed),connectedFiles:bounded(sort(neighbors)),candidateTests:bounded(tests),changedFileRelations:bounded(deltas),limitations:'File-level graph connections are hints, not execution order, complete coverage, or proof of unused code. Tests and dynamic calls require direct source review.'};
}
function load(root){
 const tracked=trackedFiles(root),graph=JSON.parse(fs.readFileSync(path.join(root,GRAPH),'utf8'));
 const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 return {tracked,graph:snapshot(graph,root,tracked),sha};
}
if(require.main===module){
 assert.equal(process.argv.length,4,'Usage: node scripts/graphify-impact.cjs BASELINE_CHECKOUT HEAD_CHECKOUT');
 const before=load(path.resolve(process.argv[2])),after=load(path.resolve(process.argv[3]));
 const report=compare(before.graph,after.graph,before.tracked,after.tracked);
 console.log('ALM_GRAPH_IMPACT='+JSON.stringify({baseline:before.sha,head:after.sha,...report}));
}
module.exports={sourcePath,snapshot,compare};
