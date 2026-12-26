(()=>{'use strict';const D=window.ALM_DESIGN,$=id=>document.getElementById(id),t=D.t;let airing,update,native,checking=false,updateBusy=false,starting=false,dismissed=null;
 async function api(url,body){const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error();return r.json();}
 function render(){if(!airing)return;$('airingEnabled').checked=airing.enabled;$('airingPanel').classList.toggle('airing-chosen',!!airing.chosen);if($('notificationEnabled'))$('notificationEnabled').checked=airing.enabled;}
 async function check(){if(checking)return;checking=true;try{airing=await api('/api/airing/check',{force:false});render();const n=await api('/api/airing/notifications');for(const item of n.items||[]){if(!n.muted)window.notifyApp?.(item.title+' · '+t('airingEpisode',{episode:item.episode}));await api('/api/airing/ack',{key:item.key});}}catch{}finally{checking=false;}}
 function paintUpdate(){if(!update)update={available:false,releaseUrl:'https://github.com/Gentil-Robot/Anime-Local-Manager/releases'};const busy=['checking','downloading','preparing','installing'].includes(native?.phase);$('almUpdateCheck').disabled=updateBusy||busy;
  const phase=native?.phase,status=$('almUpdateStatus');status.textContent=updateBusy?(window.ALM_UPDATE_COPY?.text('checking',D.language())||t('updateCheck')):phase==='downloading'?t('updateProgress',{percent:native.progress}):phase==='ready'?t('updateReady'):['preparing','installing'].includes(phase)?t('updateInstalling'):phase==='error'?t(native.error?.startsWith('ALM_UPDATE_HELPER_')?'updateHandoffFailed':native.error==='ALM_UPDATE_INSTALL_FAILED'?'updateInstallFailed':native.error==='ALM_UPDATE_ASSET_MISSING'?'updateAssetMissing':native.error==='ALM_UPDATE_PACKAGE_MANAGER'?'updateUnsupported':'updateError'):update.error?t('updateError'):update.available?t('updateAvailable',{version:update.latest}):t('updateCurrent');
  $('almUpdateLink').hidden=!update.available;$('almUpdateLink').href=update.releaseUrl;$('almUpdateDownload').hidden=!update.available||native?.supported===false||phase==='ready'||phase==='installing';$('almUpdateDownload').disabled=busy;$('almUpdateInstall').hidden=phase!=='ready'&&!(phase==='error'&&native.canRetry);$('almUpdateCancel').hidden=phase!=='downloading';const progress=$('almUpdateProgress');
  progress.hidden=!['downloading','preparing','installing'].includes(phase);
  if(phase==='downloading')progress.value=native.progress||0;else progress.removeAttribute('value');
  progress.setAttribute('aria-label',t(phase==='downloading'?'updateDownload':'updateInstall'));
  $('almUpdateNotice').hidden=!(update.available&&!update.error&&D.storage.get('alm.update.dismissed')!==update.latest);$('almUpdateNoticeText').textContent=t('updateAvailable',{version:update.latest});$('almUpdateUnsupported').hidden=!!native?.supported;
  if(native?.onlineInstaller){
   const install=$('almUpdateNoticeOpen'),button=$('almUpdateDownload');
   install.removeAttribute('data-design-text');install.classList.add('primary');
   const i=['fr','en','ja','es','de','pt-BR','zh-CN'].indexOf(D.language());
   install.textContent=['Installer la MAJ','Install update','更新をインストール','Instalar actualización','Update installieren','Instalar atualização','安装更新'][i]||'Install update';
   install.disabled=starting||busy||updateBusy||!native.supported||!update.available||!!update.error;
   $('almUpdateNotice').hidden=install.disabled||phase==='error'||dismissed===update.latest;
   button.disabled=install.disabled;
   $('almUpdateInstall').disabled=starting||busy||updateBusy;
  }
 }
 async function checkUpdate(force=false){if(updateBusy)return;updateBusy=true;paintUpdate();try{update=await api('/api/updates/check',{force});try{native=await window.animeManager?.updateState?.()||{supported:false};}catch{native={supported:false};}}catch{update={available:false,error:'ALM_UPDATE_SOURCE',releaseUrl:'https://github.com/Gentil-Robot/Anime-Local-Manager/releases'};native={supported:false};}finally{updateBusy=false;paintUpdate();window.ALM_NOTIFICATIONS?.refresh?.();}}
 function showUpdates(){if(!$('settingsDialog')?.open)$('settingsBtn').click();window.ALM_SETTINGS?.select('updates');}
 function openUpdates(){showUpdates();checkUpdate(true);}

 function init(){const panel=document.createElement('section');panel.id='airingPanel';panel.className='studio-panel airing-panel';panel.setAttribute('data-no-i18n','');panel.innerHTML='<label class="checkbox-row"><input type="checkbox" id="airingEnabled"><span data-design-text="airingEnabled"></span></label>';$('animeGrid').before(panel);
  $('airingEnabled').onchange=async()=>{try{airing=await api('/api/airing/settings',{enabled:$('airingEnabled').checked});render();if(airing.enabled)check();}catch{window.notifyApp?.(t('airingError'),'error');}};
  const preferences=document.createElement('section');preferences.className='studio-panel notification-settings';preferences.setAttribute('data-no-i18n','');preferences.innerHTML='<h3 data-design-text="notificationTitle"></h3><label class="checkbox-row"><input type="checkbox" id="notificationEnabled"><span data-design-text="airingEnabled"></span></label><p data-design-text="notificationHint"></p><button type="button" id="notificationTest" data-design-text="notificationTest"></button><p id="notificationTestStatus" role="status"></p>';$('settingsPanel-appearance').append(preferences);
  $('notificationEnabled').onchange=async()=>{try{airing=await api('/api/airing/settings',{enabled:$('notificationEnabled').checked});render();if(airing.enabled)check();}catch{window.notifyApp?.(t('airingError'),'error');}};
  $('notificationTest').onclick=async()=>{const b=$('notificationTest');b.disabled=true;try{if(window.animeManager?.testNotification)await window.animeManager.testNotification();else await api('/api/notifications/test',{});if(await window.ALM_NOTIFICATIONS?.refresh()===false)throw Error('ALM_NOTIFICATION_STORE');$('notificationTestStatus').textContent=t('notificationStored');}catch{$('notificationTestStatus').textContent=t('notificationError');}finally{b.disabled=false;}};
  const p=document.createElement('section');p.className='studio-panel alm-update-panel';p.setAttribute('data-no-i18n','');p.innerHTML='<p data-design-text="updateHint"></p><div class="update-actions"><button type="button" id="almUpdateCheck" data-design-text="updateCheck"></button><button type="button" id="almUpdateDownload" class="primary" data-design-text="updateDownload" hidden></button><button type="button" id="almUpdateInstall" class="primary" data-design-text="updateInstall" hidden></button><button type="button" id="almUpdateCancel" data-design-text="chooseCancel" hidden></button></div><progress id="almUpdateProgress" max="100" value="0" data-design-aria="updateDownload" hidden></progress><p id="almUpdateStatus" role="status"></p><p id="almUpdateUnsupported" data-design-text="updateUnsupported"></p><a id="almUpdateLink" class="studio-link-button" target="_blank" rel="noopener noreferrer" data-design-text="updateOpen" hidden></a>';$('settingsPanel-updates')?.append(p);
  const notice=document.createElement('aside');notice.id='almUpdateNotice';notice.className='alm-update-notice';notice.setAttribute('data-no-i18n','');notice.hidden=true;notice.innerHTML='<strong id="almUpdateNoticeText"></strong><button type="button" id="almUpdateNoticeOpen" data-design-text="updateTitle"></button><button type="button" id="almUpdateLater" data-design-text="updateLater"></button>';document.body.append(notice);
  $('almUpdateCheck').onclick=()=>checkUpdate(true);$('almUpdateNoticeOpen').onclick=()=>{
   if(!native?.onlineInstaller)return openUpdates();
   if(!$('almUpdateNotice').hidden&&!starting)startDownload(true);
  };window.ALM_UPDATES={open:openUpdates};window.animeManager?.onUpdateOpen?.(openUpdates);$('almUpdateLater').onclick=()=>{if(native?.onlineInstaller)dismissed=update?.latest;else D.storage.set('alm.update.dismissed',update?.latest||'');paintUpdate();};
  async function startDownload(fromNotice){
   const action=$('almUpdateDownload');
   if(starting||updateBusy||action.disabled||(action.hidden&&!(fromNotice&&native?.phase==='ready'))||!update?.available)return;
   starting=true;paintUpdate();
   try{native=await window.animeManager.updateDownload();}
   catch{native={phase:'error',reason:'bridge',error:'ALM_UPDATE_IPC',supported:true,onlineInstaller:native?.onlineInstaller};}
   finally{starting=false;paintUpdate();}
   if(fromNotice&&native?.phase==='error')showUpdates();
  }
  $('almUpdateDownload').onclick=()=>startDownload(false);
  let confirming=false;
  $('almUpdateInstall').onclick=async()=>{
    if(confirming)return;
    confirming=true;
    try{
      if(!await window.showAppConfirm(t('updateConfirm'),{title:t('updateTitle'),okText:t('updateInstall'),cancelText:t('chooseCancel')}))return;
      native={...native,phase:'preparing'};paintUpdate();
      native=await window.animeManager.updateInstall();paintUpdate();
    }catch{
      try{native=await window.animeManager.updateState();}catch{native={...native,phase:'error',canRetry:true};}
      paintUpdate();
      if(native?.phase!=='error')$('almUpdateStatus').textContent=t('updateError');
    }finally{confirming=false;}
  };
  $('almUpdateCancel').onclick=()=>window.animeManager?.updateCancel();window.animeManager?.onUpdate?.(state=>{native=state;paintUpdate();if(state.phase==='error'&&state.onExit)showUpdates();});api('/api/airing').then(s=>{airing=s;render();}).catch(()=>{});D.applyText();
  window.animeManager?.onEpisode?.(id=>window.ALM_CATALOG.openEpisode(id));window.addEventListener('alm:language-changed',()=>{render();paintUpdate();});setTimeout(()=>{if((window._almAnimes||[]).some(a=>a.status==='Watching'))check();checkUpdate();},2500);setInterval(()=>{if((window._almAnimes||[]).some(a=>a.status==='Watching'))check();},15*60000);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();})();
