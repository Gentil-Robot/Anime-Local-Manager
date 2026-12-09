'use strict';
const {boundedTextFetch}=require('./bounded-text-fetch');
const fs=require('node:fs');
const {atomicJson}=require('./atomic-file');
const {setTimeout:timer}=require('node:timers/promises');

const ENDPOINT='https://graphql.anilist.co';
const MAX_PAUSE_MS=24*60*60*1000;

function retryDelay(headers,now){
 const value=String(headers?.get?.('retry-after')||'').trim();
 const seconds=/^\d+$/.test(value)?Number(value)*1000:0;
 const date=value&&!/^\d+$/.test(value)?Date.parse(value)-now:0;
 const reset=Number(headers?.get?.('x-ratelimit-reset'))*1000-now;
 const delays=[seconds,date,reset].filter(v=>Number.isFinite(v)&&v>0);
 return Math.min(MAX_PAUSE_MS,delays.length?Math.max(...delays):60000);
}

// One pause per process, shared by searches, schedules, recommendations and
// service diagnostics. It does not add retries or a new provider quota.
function createAniListFetch({fetchImpl=(...args)=>global.fetch(...args),now=Date.now,fetchText=boundedTextFetch}={}){
 let pauseUntil=0,pauseStatus=429,pauseFile='';
 let startInterval=0,nextStartAt=0,startTail=Promise.resolve(),queuedStarts=0,waitStart=(ms,signal)=>timer(ms,undefined,{signal});
 const wrappers=new WeakMap(),owned=new WeakSet();
 function paused(){
  const error=Error('ALM_ANILIST_RATE_LIMIT');
  return Object.assign(error,{code:'ALM_ANILIST_RATE_LIMIT',status:pauseStatus,retryable:false,retryAfterMs:Math.max(0,pauseUntil-now())});
 }
 // Store only the provider deadline, never credentials, queries or user data.
 function configurePauseFile(file){
  if(typeof file!=='string'||!file||pauseFile&&pauseFile!==file)throw Error('ALM_ANILIST_PAUSE_FILE');
  pauseFile=file;
  try{
   if(fs.statSync(file).size>4096)return;
   const state=JSON.parse(fs.readFileSync(file,'utf8')),time=now();
   if(state?.schema===1&&Number.isSafeInteger(state.until)&&state.until>time&&state.until<=time+MAX_PAUSE_MS&&[429,503].includes(state.status)&&state.until>pauseUntil){
    pauseUntil=state.until;pauseStatus=state.status;
   }
  }catch{}
 }
 function pause(headers,status=429){
  const until=now()+retryDelay(headers,now());
  if(until>pauseUntil){
   pauseUntil=until;pauseStatus=status;
   if(pauseFile)try{atomicJson(pauseFile,{schema:1,until:pauseUntil,status:pauseStatus});}catch(error){console.warn('[anilist] Cooldown storage unavailable:',error.code||'ALM_COOLDOWN_WRITE');}
  }
 }
 function configurePacing({intervalMs=2100,delay=(ms,signal)=>timer(ms,undefined,{signal})}={}){
  if(!Number.isFinite(intervalMs)||intervalMs<2100||intervalMs>60000||typeof delay!=='function')throw Error('ALM_ANILIST_PACING');
  startInterval=intervalMs;waitStart=delay;
 }
 async function waitForStart(signal){
  if(!startInterval)return;
  if(queuedStarts>=32)throw Object.assign(Error('ALM_ANILIST_QUEUE_FULL'),{code:'ALM_ANILIST_QUEUE_FULL',retryable:false});
  queuedStarts++;
  const turn=startTail.then(async()=>{
   if(signal?.aborted)throw Error('Source request cancelled');
   if(pauseUntil>now())throw paused();
   const wait=Math.max(0,nextStartAt-now());
   if(wait)await waitStart(wait,signal);
   if(signal?.aborted)throw Error('Source request cancelled');
   if(pauseUntil>now())throw paused();
   nextStartAt=now()+startInterval;
  });
  startTail=turn.catch(()=>{}).finally(()=>{queuedStarts--;});
  await turn;
 }
 async function run(input,options={},transport=fetchImpl){
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  if(url.href!==ENDPOINT+'/')throw Error('ALM_ANILIST_ORIGIN');
  if(options.signal?.aborted)throw Error('Source request cancelled');
  if(pauseUntil>now())throw paused();
  const result=await fetchText(ENDPOINT,{
   timeoutMs:12000,maxBytes:8*1024*1024,...options,maxRedirects:0,
   fetchImpl:async(address,init)=>{
    // Another in-flight response may have established a pause while validation
    // was pending. Never start a new request in that interval.
    if(pauseUntil>now())throw paused();
    await waitForStart(init.signal);
    if(pauseUntil>now())throw paused();
    const response=await transport(address,init);
    if(response.status===429||(response.status===503&&response.headers?.get?.('retry-after'))){
     pause(response.headers,response.status);
     await Promise.resolve(response.body?.cancel?.()).catch(()=>{});
     throw paused();
    }
    if(response.headers?.get?.('x-ratelimit-remaining')==='0')pause(response.headers);
    const limit=Number(response.headers?.get?.('x-ratelimit-limit'));
    if(startInterval&&Number.isFinite(limit)&&limit>0&&limit<30)startInterval=Math.max(startInterval,Math.min(60000,Math.ceil(60000/limit)+100));
    return response;
   }
  });
  // Some GraphQL failures use HTTP 200. Treat their provider status identically.
  if(result.text.includes('"errors"')){
   let body;try{body=JSON.parse(result.text);}catch{}
   if(body?.errors?.some?.(e=>Number(e?.status)===429)){
    pause(result.response.headers);
    throw paused();
   }
  }
  const headers=new Headers(result.response.headers);
  // The original stream has already been decoded and bounded in full.
  headers.delete('content-encoding');headers.delete('content-length');
  const response=new Response([204,205,304].includes(result.response.status)?null:result.text,{status:result.response.status,statusText:result.response.statusText,headers});
  Object.defineProperty(response,'url',{value:result.finalUrl||ENDPOINT});
  return response;
 }
 const fetch=(input,options)=>run(input,options);owned.add(fetch);
 fetch.configurePauseFile=configurePauseFile;
 fetch.configurePacing=configurePacing;
 fetch.cooldown=()=>pauseUntil>now()?{status:pauseStatus,retryAt:pauseUntil,retryAfterMs:pauseUntil-now()}:null;
 fetch.withFetch=transport=>{
  if(!transport||owned.has(transport))return transport||fetch;
  if(!wrappers.has(transport)){const wrapper=(input,options)=>run(input,options,transport);wrappers.set(transport,wrapper);owned.add(wrapper);}
  return wrappers.get(transport);
 };
 return fetch;
}

const aniListFetch=createAniListFetch();
module.exports={createAniListFetch,aniListFetch,withAniListFetch:aniListFetch.withFetch,retryDelay};
