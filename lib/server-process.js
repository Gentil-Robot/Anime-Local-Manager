'use strict';
const path=require('node:path');
const startupStages=['loading','schema','validated','written-5000','written-10000','written-15000',
 'written-20000','written-25000','written-30000','catalogue','indexes'];

function createServerProcess(utilityProcess,{forceKill=pid=>process.kill(pid,'SIGKILL'),drainMs=250,credentials}={}) {
 const env={...process.env};
 if(credentials){
  for(const name of Object.keys(env)){
   if(/^(?:ALM_(?:CONFIG_KEY|SESSION_TOKEN)|NODE_OPTIONS|NODE_PATH|ELECTRON_RUN_AS_NODE)$/i.test(name)
      || (/^(?:VERCEL_|SUPABASE_|RESEND_|CLOUDFLARE_|BLOB_|TURNSTILE_|AWS_|GITHUB_|GH_|NPM_)/i.test(name)
          && /(?:PASSWORD|CREDENTIAL|KEY|SECRET|TOKEN|DATABASE_URL)/i.test(name)))delete env[name];
  }
 }
 const child=utilityProcess.fork(path.join(__dirname,credentials?'desktop-host.js':'server-host.js'),[],{serviceName:'ALM local engine',env,stdio:'pipe'});
 const outputStreams=[child.stdout,child.stderr].filter(Boolean);
 const pending=new Map(),exitListeners=new Set(),callbacks=new Set();
 let serial=0,notifier=null,updateNotifier=null,secrets=null,maintenanceUpdate=null,stopped=false,expectedStop=false;
 let stderr='',stdout='',exitCode=null,fatal='',exitResult=null,resolveExit;
 const redactionSecrets=new Set();
 if(credentials){
  for(const value of [credentials.token,credentials.configKey])if(value)redactionSecrets.add(value);
 }
 const exited=new Promise(resolve=>resolveExit=resolve);
 const redact=value=>{
  let text=String(value);
  for(const [key,secret] of Object.entries(process.env))if(/(?:KEY|TOKEN|PASSWORD|SECRET)/i.test(key)&&secret&&secret.length>=6)redactionSecrets.add(secret);
  for(const secret of redactionSecrets)text=text.split(secret).join('[masqué]');
  return text.replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/g,'$1[masqué]@');
 };
 redact(''); // Capture this engine's credentials before a replacement rotates them.
 child.stdout?.on('data',chunk=>{stdout=(stdout+redact(chunk.toString())).slice(-8192);});
 child.stderr?.on('data',chunk=>{stderr=(stderr+redact(chunk.toString())).slice(-16384);});
 const stoppedError=()=>Object.assign(Error('ALM_ENGINE_STOPPED'+(Number.isInteger(exitCode)?' (code '+exitCode+')':'')+': '+redact(stderr.trim()||fatal||stdout.trim()||'Aucun détail du moteur.')),{code:'ALM_ENGINE_STOPPED',exitCode});
 const emitExit=listener=>{
  try {Promise.resolve(listener(exitResult)).catch(error=>console.error('[engine supervisor]',redact(error?.message||error)));}
  catch(error){console.error('[engine supervisor]',redact(error?.message||error));}
 };
 child.on('error',(type,location)=>{fatal=redact(type instanceof Error?type.message:String(type||'')+' '+String(location||''));});
 const rpc=(method,args=[],timeoutMs=method==='maintenanceRun'||method==='stop'?30*60000:30000)=>new Promise((resolve,reject)=>{
  if(stopped)return reject(stoppedError());
  const id=++serial;
  const item={resolve,reject,stage:-1};
  const expire=()=>{
   if(!pending.delete(id))return;
   item.clear();
   const error=Object.assign(Error('ALM_ENGINE_TIMEOUT'),{code:'ALM_ENGINE_TIMEOUT',method});
   if(method==='start')error.stage=startupStages[item.stage]||'launch';
   reject(error);
  };
  item.timer=setTimeout(expire,timeoutMs);
  // A cold import can span multiple RPC intervals. Bound total startup as well
  // as inactivity so a hung engine can never keep the updater waiting forever.
  if(method==='start'){
   item.deadline=setTimeout(expire,75000);
   item.advance=stage=>{
    const index=startupStages.indexOf(stage);
    if(index<=item.stage)return;
    item.stage=index;
    clearTimeout(item.timer);
    item.timer=setTimeout(expire,timeoutMs);
   };
  }
  item.clear=()=>{clearTimeout(item.timer);clearTimeout(item.deadline);};
  pending.set(id,item);
  try{child.postMessage({id,method,args});}catch(error){pending.delete(id);item.clear();reject(error);}
 });
 async function replyCallback(message) {
  let value,error;
  try {
   if(message.callback==='notify')value=await notifier?.(message.args[0]);
   else if(message.callback==='notifyUpdate')value=await updateNotifier?.(message.args[0]);
   else if(message.callback==='loadSecret')value=await secrets?.load();
   else if(message.callback==='saveSecret')value=await secrets?.save(message.args[0]);
   else if(message.callback==='maintenanceUpdate')value=await maintenanceUpdate?.(message.args[0]);
   else throw Error('ALM_ENGINE_CALLBACK');
  }catch(e){error=e?.message||String(e);}
  // Already-started writes can finish, but a late reply must never escape as
  // an unhandled rejection after the child transport closes.
  if(!stopped)try{child.postMessage({callbackResult:message.id,value,error});}catch(e){fatal=redact(e?.message||e);}
 }
 child.on('message',message=>{
  if(stopped)return;
  if(typeof message?.startup==='string'&&message.id===undefined){
   for(const item of pending.values())item.advance?.(message.startup);
   return;
  }
  if(message.callback){
   const work=replyCallback(message);callbacks.add(work);
   work.then(()=>callbacks.delete(work),()=>callbacks.delete(work));return;
  }
  const item=pending.get(message.id);if(!item)return;
  pending.delete(message.id);item.clear();
  if(message.error)item.reject(Error(message.error));else item.resolve(message.value);
 });
 child.once('exit',code=>{
  stopped=true;exitCode=code;resolveExit();
  for(const item of pending.values())item.clear();
  // Notify the supervisor even when no RPC was pending. Drain captured pipes
  // briefly: Electron clears child.stdout/stderr before all bytes arrive.
  let finished=false,timer;const listeners=new Map();
  const finish=()=>{
   if(finished)return;finished=true;clearTimeout(timer);
   for(const [stream,done]of listeners){stream.removeListener('end',done);stream.removeListener('close',done);}
   for(const item of pending.values())item.reject(stoppedError());pending.clear();
   exitResult={code:exitCode,expected:expectedStop,error:stoppedError().message};
   for(const listener of [...exitListeners])emitExit(listener);
  };
  const open=outputStreams.filter(stream=>!stream.readableEnded&&!stream.destroyed);
  if(!open.length){setImmediate(finish);return;}
  const waiting=new Set(open);
  for(const stream of open){const done=()=>{waiting.delete(stream);if(!waiting.size)finish();};listeners.set(stream,done);stream.once('end',done);stream.once('close',done);}
  timer=setTimeout(finish,drainMs);
 });
 async function bounded(promise,timeoutMs,code) {
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error(code),{code})),timeoutMs);})]);}
  finally{clearTimeout(timer);}
 }
 if(credentials){
  try{child.postMessage({token:credentials.token,configKey:credentials.configKey});}
  catch{child.kill();throw Error('ALM_ENGINE_BOOTSTRAP');}
 }
 return {
  PORT:3123,remote:true,
  async startServer(port){const result=await rpc('start',[port]);return {almPort:result.port,listening:true,close:()=>rpc('stop')};},
  startReleaseNotifications(callback){notifier=callback;return rpc('notifications');},
  configureUpdateNotifications(callback){updateNotifier=callback;return rpc('updateNotifications');},
  configureBackupSecrets(store){secrets=store;return rpc('secrets');},
  testNotification(callback){notifier=callback;return rpc('testNotification');},
  checkUpdates(force,channel){return rpc('updates',[force,channel]);},
  configureMaintenanceUpdate(callback){maintenanceUpdate=callback;return rpc('maintenanceCallback');},
  runMaintenance(options){return rpc('maintenanceRun',[options]);},maintenanceState(){return rpc('maintenanceState');},
  configureMaintenance(input){return rpc('maintenanceConfig',[input]);},prepareUpdateBackup(){return rpc('updateBackup');},stopBackups(){},
  ping(timeoutMs=5000){return rpc('ping',[],timeoutMs);},
  hasExited:()=>stopped,
  onExit(listener){exitListeners.add(listener);if(exitResult)queueMicrotask(()=>{if(exitListeners.has(listener))emitExit(listener);});return()=>exitListeners.delete(listener);},
  diagnostics:()=>({code:exitCode,stopped,pid:child.pid||null,detail:redact(stderr.trim()||fatal||stdout.trim()||'Aucun détail du moteur.')}),
  async settleCallbacks(timeoutMs=15000){await bounded(Promise.allSettled([...callbacks]),timeoutMs,'ALM_ENGINE_CALLBACK_TIMEOUT');},
  async shutdown(){expectedStop=true;if(!stopped)await rpc('stop');},
  kill(){expectedStop=true;if(!stopped)child.kill();},
  async terminate({graceMs=3000,forceMs=3000}={}){
   expectedStop=true;if(stopped)return;
   child.kill();
   try{await bounded(exited,graceMs,'ALM_ENGINE_TERMINATE_TIMEOUT');return;}catch(error){if(stopped)return;}
   const pid=child.pid;
   if(Number.isInteger(pid)&&pid>0&&!stopped)forceKill(pid);
   await bounded(exited,forceMs,'ALM_ENGINE_TERMINATE_TIMEOUT');
  }
 };
}
module.exports={createServerProcess};
