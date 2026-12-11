'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.release-work/graphify/graphify-out');
const graph=JSON.parse(fs.readFileSync(path.join(out,'graph.json'),'utf8'));
const links=graph.links||graph.edges, nodes=graph.nodes;
assert(Array.isArray(nodes)&&Array.isArray(links)&&nodes.length&&links.length);
const paths=new Map(),incoming=new Map(),ids=new Set(nodes.map(n=>n.id));
function relative(value){
 if(typeof value!=='string'||!value)return '';
 const name=path.isAbsolute(value)?path.relative(root,value):value;
 return name.replace(/\\/g,'/').replace(/^\.\//,'');
}
for(const edge of links){assert(ids.has(edge.source)&&ids.has(edge.target),'Dangling graph edge');incoming.set(edge.target,(incoming.get(edge.target)||0)+1);}
for(const n of nodes){
 const file=relative(n.source_file);
 if(!file||file.startsWith('../')||!fs.existsSync(path.resolve(root,file))||!fs.statSync(path.resolve(root,file)).isFile())continue;
 assert(!/^(?:data|node_modules|dist|logs|\.release-work|\.git)\//.test(file),'Unexpected indexed path: '+file);
 assert(!/(?:^|\/)(?:\.env[^/]*|[^/]+\.(?:pem|pfx|p12|key|sqlite3?|db))$/.test(file),'Potentially sensitive indexed path: '+file);
 paths.set(file,(paths.get(file)||0)+1);
}
for(const required of ['main.js','preload.js','server.js','db.js'])assert(paths.has(required),'Missing core graph coverage: '+required);
const byArea={};for(const [file,count] of paths){const area=file.includes('/')?file.split('/')[0]:'root';byArea[area]=(byArea[area]||0)+count;}
const hubs=[...incoming.entries()].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([id,inDegree])=>{const n=nodes.find(x=>x.id===id);return {label:n?.label,file:relative(n?.source_file),inDegree};});
console.log('ALM_GRAPH_REVIEW='+JSON.stringify({nodes:nodes.length,edges:links.length,sourceFiles:paths.size,byArea,hubs,zeroIncoming:nodes.filter(n=>!incoming.has(n.id)).length,sqlFiles:[...paths.keys()].filter(f=>f.endsWith('.sql')).length}));
console.log('Graph leads only: incoming edges, cycles and hubs do not prove dead code, security vulnerabilities or performance defects. Confirm IPC, dynamic JS, HTML handlers, SQL strings and test fixtures in the sources.');
