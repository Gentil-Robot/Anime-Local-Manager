'use strict';
const fs=require('node:fs'),path=require('node:path');
// One policy per process lifetime, so a saved change never leaves a half-online session.
function requested(directory){
 try{return JSON.parse(fs.readFileSync(path.join(directory,'maintenance-settings.json'),'utf8')).localOnly===true;}
 catch(error){return error.code!=='ENOENT';}
}
function start(directory){
 const local=process.env.ALM_LOCAL_ONLY==='1'||requested(directory);
 if(local)process.env.ALM_LOCAL_ONLY='1';
 return local;
}
function assertOnline(){
 if(process.env.ALM_LOCAL_ONLY==='1')throw Error('ALM_LOCAL_ONLY');
}
function engineFetch(transport){
 return async function localFetch(input,options){
  const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);
  if(u.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(u.hostname))throw Error('ALM_LOCAL_ONLY');
  return transport(input,{...options,redirect:'error'});
 };
}
module.exports={requested,start,assertOnline,engineFetch};
