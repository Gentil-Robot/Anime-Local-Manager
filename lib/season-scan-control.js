'use strict';
const {setTimeout:timer}=require('node:timers/promises');
const MAX_WAIT_MS=120000;
const seasonScanTerminal=status=>['done','cancelled','error','partial'].includes(status);
function deferSeasonProvider(job,cooldown){
 if(cooldown&&Number.isFinite(cooldown.retryAt)&&cooldown.retryAt>0){
  job.retryAt=Math.max(job.retryAt||0,cooldown.retryAt);
  job.rateLimited=true;
 }
 return Boolean(job.rateLimited);
}
// One bounded provider wait per scan. Never loop through remaining batches
// while the shared provider gate is closed. Abort the wait and HTTP request
// using the same controller when the user requests cancellation.
async function fetchSeasonBatchWithCooldown(job,batch,fetchBatch,{now=Date.now,delay=(ms,signal)=>timer(ms,undefined,{signal}),onProgress=()=>{}}={}){
 let transientRetried=false;
 const signal=job.controller.signal;
 while(!job.cancelRequested&&!signal.aborted){
  try{
   job.networkRequests++;
   return await fetchBatch(batch,{signal});
  }catch(error){
   if(job.cancelRequested||signal.aborted)return null;
   if(error?.code==='ALM_ANILIST_RATE_LIMIT'){
    const wait=Math.max(1000,Number(error.retryAfterMs)||60000);
    job.retryAt=Math.max(job.retryAt||0,now()+wait);
    const remaining=Math.max(0,job.retryAt-now());
    if(job.cooldownWaited||remaining>MAX_WAIT_MS){
     deferSeasonProvider(job,{retryAt:job.retryAt});
     throw error;
    }
    job.cooldownWaited=true;
    job.phase='cooldown';job.phaseStartedAt=now();
    job.current='AniList : limite temporaire atteinte. Reprise après le délai demandé.';
    onProgress();
    try{await delay(remaining,signal);}catch(e){if(job.cancelRequested||signal.aborted)return null;throw e;}
    if(job.cancelRequested||signal.aborted)return null;
    job.retryAt=0;job.phase='relations';job.phaseStartedAt=now();
    job.current='Reprise des relations AniList après temporisation.';
    onProgress();
   }else{
    if(transientRetried||error?.retryable===false||[400,401,403].includes(error?.status))throw error;
    transientRetried=true;
    try{await delay(420,signal);}catch(e){if(job.cancelRequested||signal.aborted)return null;throw e;}
   }
  }
 }
 return null;
}
module.exports={fetchSeasonBatchWithCooldown,seasonScanTerminal,deferSeasonProvider};
