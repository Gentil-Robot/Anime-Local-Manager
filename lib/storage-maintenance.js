'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cache=require('./update-cache');
const current=require('../package.json').version;
function mountStorage(app,{dataDir,imagesDir,db}){
 const inspectImages=require('./cover-storage').mountCoverStorage(app,{imagesDir,db});
 let lastIntegrity={result:'not-run',at:null};
 const jobs=new Map(),updates=path.join(path.dirname(dataDir),'updates');
 const stat=file=>{try{const s=fs.lstatSync(file);return s.isFile()&&!s.isSymbolicLink()?s:null;}catch{return null;}};
 const candidates=()=>cache.candidates({directory:updates,current});
 function inspect(imageStats){return {integrity:{...lastIntegrity},database:db.storageStatus(),memory:process.memoryUsage(),collection:db.getQuickStats(),catalogue:db.getMetadataCount(),files:['collection.sqlite','catalogue.sqlite','caches.sqlite','animes.json','animes.json.bak'].map(name=>({name,bytes:stat(path.join(dataDir,name))?.size||0})),...imageStats,cleanup:candidates().reduce((n,c)=>n+c.bytes,0)};}
 app.get('/api/storage/status',(_req,res)=>res.json(db.storageStatus()));
 app.get('/api/storage',async(_req,res)=>{try{res.set('Cache-Control','no-store');res.json(inspect(await inspectImages()));}catch{res.status(503).json({code:'ALM_STORAGE_UNAVAILABLE'});}});
 app.post('/api/storage/check',async(_req,res)=>{try{await db.whenReady();const result=db.checkIntegrity();lastIntegrity={result:result.ok?'ok':'error',at:new Date().toISOString()};res.json(result);}catch{lastIntegrity={result:'error',at:new Date().toISOString()};res.status(503).json({code:'ALM_STORAGE_INTEGRITY'});}});
 app.post('/api/storage/cleanup/preview',(_req,res)=>{for(const [id,j]of jobs)if(j.until<Date.now())jobs.delete(id);while(jobs.size>=3)jobs.delete(jobs.keys().next().value);const files=candidates(),token=crypto.randomUUID();jobs.set(token,{files,until:Date.now()+60000});res.json({token,bytes:files.reduce((n,c)=>n+c.bytes,0),files:files.map(({name,bytes})=>({name,bytes}))});});
 app.post('/api/storage/cleanup', (req,res)=>{const job=jobs.get(req.body?.token);if(!job||job.until<Date.now())return res.status(409).json({code:'ALM_CLEANUP_EXPIRED'});jobs.delete(req.body.token);res.json(cache.remove({directory:updates,current,files:job.files}));});
 return {integrity:()=>({...lastIntegrity})};
}
module.exports={mountStorage};
