(() => {
 'use strict';const $=id=>document.getElementById(id),D=window.ALM_DESIGN,t=window.ALM_COMMUNITY_T,e=D.escape;let state=null,poll=null,saving=false,lastFailure=null;
 async function json(url,method='GET',body){const r=await fetch('/api/maintenance/'+url,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(data.code||'ALM_MAINTENANCE_FAILED');return data;}
 const failureText=code=>t(({ALM_SCHEDULE_ACCESS_DENIED:'scheduleDenied',ALM_SCHEDULE_POWERSHELL_MISSING:'schedulePowerShell',ALM_SCHEDULE_SERVICE_UNAVAILABLE:'scheduleService',ALM_SCHEDULE_TIMEOUT:'scheduleTimeout',ALM_SCHEDULE_PACKAGED_ONLY:'sourceOnly',ALM_SCHEDULE_INVALID:'scheduleInvalid',ALM_SCHEDULE_TASK_CONFLICT:'scheduleConflict',ALM_SCHEDULE_LEGACY_CONFLICT:'scheduleConflict',ALM_SCHEDULE_UNVERIFIED:'scheduleUnknown'})[code]||'scheduleFailed');
 async function load(){try{state=window.animeManager?.maintenanceState?await window.animeManager.maintenanceState():{...await json('status'),schedulerSupported:false};paintStatus();}catch{const target=$('autoStatus')||$('autoMaintenance');if(target)target.textContent=t('scheduleUnavailable');}}
 const copy={
  fr:['Mode local strict après redémarrage','Dernier essai','Nouvel essai possible dès','Réessayer','Échec','Traitement interrompu','Résultat incomplet','Source indisponible','Tâche différée','Redémarre ALM pour appliquer le changement.','Mode local actif'],
  en:['Strict offline mode after restart','Last attempt','Retry after','Retry','Failed','Interrupted','Partial result','Source unavailable','Deferred','Restart ALM to apply this change.','Offline mode active'],
  es:['Modo local estricto al reiniciar','Último intento','Reintentar desde','Reintentar','Error','Interrumpido','Parcial','Fuente no disponible','Aplazado','Reinicia ALM para aplicar el cambio.','Modo local activo'],
  de:['Strikter Offline-Modus nach Neustart','Letzter Versuch','Erneut ab','Wiederholen','Fehler','Unterbrochen','Teilergebnis','Quelle nicht verfügbar','Verschoben','ALM neu starten, um die Änderung anzuwenden.','Offline-Modus aktiv'],
  ja:['再起動後に完全オフライン','最終試行','再試行可能','再試行','失敗','中断','一部完了','取得先が利用不可','延期','ALM を再起動してください。','オフラインモード'],
  'pt-BR':['Modo local estrito após reiniciar','Última tentativa','Tentar a partir de','Tentar novamente','Falha','Interrompido','Parcial','Fonte indisponível','Adiado','Reinicie o ALM para aplicar.','Modo local ativo'],
  'zh-CN':['重启后严格离线','上次尝试','可重试时间','重试','失败','已中断','部分完成','来源不可用','已推迟','请重启 ALM 以应用更改。','离线模式已启用']
 };
 const label=i=>(copy[D.language()]||copy.en)[i];
 function stamp(value){
  const n=Date.parse(value||'');
  return Number.isFinite(n)?new Intl.DateTimeFormat(D.language(),{dateStyle:'short',timeStyle:'short'}).format(n):t('never');
 }
 function paintTask(id){
  const node=$('autoLast-'+id),row=state.tasks[id]||{};
  if(!node)return;
  node.querySelector('span').textContent=t('last')+' · '+stamp(row.lastSuccess);
  const retry=node.querySelector('button'),detail=node.querySelector('small');
  const message=[];
  const setup=['needs-source','no-fallback'].includes(row.reason)&&row.phase!=='running';
  let configure=node.querySelector('[data-configure-source]');
  if(setup&&!configure){
   configure=document.createElement('button');configure.type='button';configure.dataset.configureSource='';
   configure.onclick=()=>{window.ALM_SETTINGS?.select('connections');$('malClientId')?.focus();};
   node.append(configure);
  }
  if(configure){configure.hidden=!setup;configure.textContent=D.t('malConnection');}
  if(row.phase==='running')message.push(t('running'));
  if(['error','skipped'].includes(row.phase)){
   const index=({ALM_MAINTENANCE_INTERRUPTED:5,ALM_MAINTENANCE_PARTIAL:6,ALM_MAINTENANCE_SOURCE:7,ALM_MAINTENANCE_RSS:7,ALM_MAINTENANCE_AIRING:7})[row.error];
   message.push(label(1)+' · '+stamp(row.lastAttempt)+' · '+label(row.phase==='skipped'?8:index||4));
   if(setup)message.push(D.t('malLocal'));
   if(row.reason==='provider-cooldown')message.push('AniList · '+label(8));
   if(row.error==='ALM_MAINTENANCE_PARTIAL'&&row.result?.checked){
    const missing=(row.result.deferred||0)+(row.result.failed||0);
    message.push(Math.max(0,row.result.checked-missing)+' / '+row.result.checked);
   }
   if(!setup&&Date.parse(row.nextRetry)>Date.now())message.push(label(2)+' '+stamp(row.nextRetry));
  }
  detail.textContent=message.join('\n');
  retry.hidden=(row.phase!=='error'&&!setup)||!state.settings.tasks[id].enabled||state.localOnly;
  retry.disabled=state.running||row.reason==='provider-cooldown'&&Date.parse(row.nextRetry)>Date.now();
 }
 function paintStatus(){if(!$('autoStatus')||!state)return;const task=$('autoScheduler');if(task){const s=state.schedulerState;task.textContent=state.schedulerSupported&&s?.platform==='win32'?t(!s.verified?'scheduleUnknown':s.registered&&s.matches?s.enabled?'scheduleRegistered':'scheduleDisabled':'scheduleMissing'):'';} $('autoStatus').textContent=lastFailure?failureText(lastFailure.code)+' · '+lastFailure.code+(lastFailure.hresult?' · '+lastFailure.hresult:''):state.reason==='offline'?t('offline'):['metered','network-unknown'].includes(state.reason)?t('unknown'):state.running?t('running'):'';for(const id of Object.keys(state.settings.tasks))paintTask(id);
  $('autoRun').disabled=state.running||state.localOnly;
  const pending=!!state.settings.localOnly!==!!state.localOnly;
  $('autoLocalStatus').textContent=[state.localOnly?label(10):'',pending?label(9):''].filter(Boolean).join(' · ');
  window.ALM_LOCAL_ONLY=!!state.localOnly;
 }
 function render(){if(!state)return;const s=state.settings,host=$('autoMaintenance');host.innerHTML=`<h2>${e(t('auto'))}</h2><p id="autoScheduler" class="comm-help" role="status"></p><div id="autoForm"><label class="comm-check"><input name="localOnly" type="checkbox" ${s.localOnly?'checked':''}>${e(label(0))}</label><p id="autoLocalStatus" role="status"></p>${[['enabled','enabled'],['unmeteredOnly','metered'],['installOnExit','install']].map(([key,label])=>`<label class="comm-check"><input name="${key}" type="checkbox" ${s[key]?'checked':''}>${e(t(label))}</label>`).join('')}<p class="comm-help">${e(t(state.schedulerSupported?'scheduleInfo':'sourceOnly'))}</p><label>${e(t('channel'))} <select name="channel"><option value="stable" ${s.channel==='stable'?'selected':''}>${e(t('stable'))}</option><option value="beta" ${s.channel==='beta'?'selected':''}>${e(t('beta'))}</option></select></label>${Object.entries(s.tasks).map(([id,p])=>`<div class="auto-row"><label class="comm-check"><input type="checkbox" name="task-${id}" ${p.enabled?'checked':''}>${e(t(id))}</label><select name="hours-${id}" aria-label="${e(t(id)+' · '+t('hours'))}">${[1,2,6,12,24,48,72,168].map(h=>`<option value="${h}" ${p.hours===h?'selected':''}>${h} ${e(t('hours'))}</option>`).join('')}</select><small class="alm-task-state" id="autoLast-${id}"><span></span><small></small><button type="button" data-retry-task="${id}" hidden>${e(label(3))}</button></small></div>`).join('')}<p id="autoStatus" class="comm-status" role="status" aria-live="polite"></p><div class="comm-actions"><button type="button" data-save>${e(t('save'))}</button><button type="button" id="autoRun">${e(t('run'))}</button>${state.schedulerSupported?`<button type="button" data-repair>${e(t('repairSchedule'))}</button>`:''}<button type="button" data-alm-diagnostic>${e(t('sendDiagnostic'))}</button></div></div>`;host.querySelector('[data-save]').onclick=async ev=>{ev.preventDefault();if(saving)return;saving=true;const button=ev.currentTarget;button.disabled=true;const value=name=>host.querySelector('[name="'+name+'"]'),next={localOnly:value('localOnly').checked,enabled:value('enabled').checked,unmeteredOnly:value('unmeteredOnly').checked,installOnExit:value('installOnExit').checked,channel:value('channel').value,tasks:{}};for(const id of Object.keys(s.tasks))next.tasks[id]={enabled:value('task-'+id).checked,hours:Number(value('hours-'+id).value)};try{state=window.animeManager?.maintenanceConfigure?await window.animeManager.maintenanceConfigure(next):{...await json('settings','PUT',next),schedulerSupported:false};if(state.ok===false)throw Object.assign(Error(state.code),{code:state.code,hresult:state.hresult});lastFailure=null;paintStatus();$('autoStatus').textContent=t('saved');}catch(error){const code=error.code||String(error.message||'').match(/ALM_SCHEDULE_[A-Z_]+/)?.[0]||'ALM_MAINTENANCE_FAILED';lastFailure={code,hresult:error.hresult||null};window.ALM_SUPPORT?.record('maintenance',code,error.hresult);paintStatus();}finally{saving=false;button.disabled=false;}};host.querySelector('[data-repair]')?.addEventListener('click',()=>host.querySelector('[data-save]').click());for(const button of host.querySelectorAll('[data-retry-task]'))button.onclick=async()=>{
  button.disabled=true;
  try{await json('run','POST',{task:button.dataset.retryTask});await load();}
  catch{$('autoStatus').textContent=t('error');}
  finally{paintTask(button.dataset.retryTask);}
 };$('autoRun').onclick=async()=>{try{await json('run','POST',{});await load();}catch{$('autoStatus').textContent=t('error');}};paintStatus();}
 async function init(){const parent=$('settingsPanel-updates')||document.querySelector('#settingsDialog .settings-main');if(!parent)return;const host=document.createElement('section');host.id='autoMaintenance';host.className='auto-maintenance';host.setAttribute('data-no-i18n','');parent.prepend(host);await load();render();poll=setInterval(()=>{if($('settingsDialog')?.open)load();},3000);window.addEventListener('alm:language-changed',render);window.addEventListener('pagehide',()=>clearInterval(poll),{once:true});}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
