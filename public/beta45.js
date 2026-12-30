(() => {
 'use strict';const languages=['fr','en','ja','es','de','pt-BR','zh-CN'],entries={
 imageCache:['Jaquettes en cache','Cached covers','キャッシュ済み画像','Portadas en caché','Gespeicherte Cover','Capas em cache','缓存封面'],
 catalogueRecords:['fiches catalogue','catalogue records','カタログ項目','fichas del catálogo','Katalogeinträge','fichas do catálogo','目录条目'],
 storageTitle:['Stockage et intégrité','Storage and integrity','ストレージと整合性','Almacenamiento e integridad','Speicher und Integrität','Armazenamento e integridade','存储与完整性'],
 storageHelp:["Les nettoyages des installateurs et des jaquettes sont indépendants. Tes fiches et tes images personnelles sont conservées.","Installers and covers are cleared separately. Your records and personal images are kept.","インストーラーと表紙は別々に削除できます。作品情報と個人の画像は残ります。","Los instaladores y las portadas se limpian por separado. Se conservan las fichas y las imágenes personales.","Installer und Cover lassen sich getrennt bereinigen. Einträge und eigene Bilder bleiben erhalten.","Instaladores e capas são limpos separadamente. Suas fichas e imagens pessoais são mantidas.","安装包和封面可分别清理。条目和个人图片会保留。"],
 storageImages:["Toutes les images","All images","すべての画像","Todas las imágenes","Alle Bilder","Todas as imagens","所有图片"],
 coverLatest:["Dernier téléchargement","Last download","最終ダウンロード","Última descarga","Letzter Download","Último download","上次下载"],
 coverLow:["Espace disque faible. Les nouvelles jaquettes attendront.","Low disk space. New cover downloads are paused.","空き容量不足のため表紙のダウンロードを一時停止中です。","Poco espacio. Descargas de portadas en pausa.","Wenig Speicherplatz. Cover-Downloads pausieren.","Pouco espaço. Downloads de capas pausados.","磁盘空间不足，已暂停下载新封面。"],
 coverKeep:["Les jaquettes restent sur cet ordinateur jusqu’au nettoyage manuel.","Covers stay on this computer until you clean them up.","手動で削除するまで表紙を保存します。","Las portadas se conservan hasta que las borres.","Cover bleiben bis zur manuellen Bereinigung gespeichert.","As capas ficam guardadas até a limpeza manual.","封面会保留到手动清理。"],
 coverOld:["Supprimer les jaquettes non consultées depuis 30 jours","Clear covers unused for 30 days","30日間未使用の表紙を削除","Limpiar tras 30 días sin uso","Seit 30 Tagen ungenutzte Cover löschen","Limpar após 30 dias sem uso","清理 30 天未使用的封面"],
 coverAll:["Vider le cache des jaquettes","Clear cover cache","表紙キャッシュを消去","Vaciar caché de portadas","Cover-Cache leeren","Limpar cache de capas","清空封面缓存"],
 coverEmpty:["Aucune jaquette à retirer.","No covers to remove.","削除する表紙がありません。","No hay portadas para eliminar.","Keine Cover zu löschen.","Nenhuma capa para remover.","没有可清理的封面。"],
 coverConfirm:["Retirer ces jaquettes du cache ? Elles seront indisponibles hors ligne jusqu’au prochain téléchargement.","Remove these cached covers? They will be unavailable offline until downloaded again.","表紙を削除しますか？再ダウンロードするまでオフラインでは表示できません。","¿Quitar estas portadas? No estarán disponibles sin conexión hasta la próxima descarga.","Diese Cover entfernen? Bis zum erneuten Download sind sie offline nicht verfügbar.","Remover estas capas? Ficarão indisponíveis offline até o próximo download.","要清理这些封面吗？重新下载前将无法离线查看。"],
 coverDone:["Jaquettes retirées · {count} · {size} libérés · {skip} ignorées","Covers removed · {count} · {size} freed · {skip} skipped","削除した表紙 {count} 件 · {size} 解放 · {skip} 件スキップ","Portadas eliminadas · {count} · {size} liberados · {skip} omitidas","Cover gelöscht · {count} · {size} frei · {skip} übersprungen","Capas removidas · {count} · {size} liberados · {skip} ignoradas","移除 {count} 张 · 释放 {size} · 跳过 {skip} 张"],
 coverError:["Nettoyage impossible. Vérifie le stockage et relance l’aperçu.","Could not clear covers. Check storage and preview again.","削除できません。ストレージを確認し再度プレビューしてください。","No se pudo limpiar. Revisa el almacenamiento y vuelve a ver la vista previa.","Bereinigung fehlgeschlagen. Speicher prüfen und Vorschau erneut öffnen.","Falha na limpeza. Verifique o armazenamento e abra a prévia novamente.","清理失败。请检查存储并重新预览。"],
 storageCheck:['Vérifier les bases','Check databases','データベースを検証','Verificar bases','Datenbanken prüfen','Verificar bases','检查数据库'],
 storageClean:['Nettoyer les anciens installateurs','Clean old installers','古いインストーラーを削除','Limpiar instaladores antiguos','Alte Installationsdateien löschen','Limpar instaladores antigos','清理旧安装包'],
 storageCleanupEmpty:['Aucun ancien installateur à supprimer. La mise à jour prête est conservée.','No old installers to remove. The prepared update is kept.','削除する古いインストーラーはありません。準備済みの更新は保持されます。','No hay instaladores antiguos que eliminar. Se conserva la actualización preparada.','Keine alten Installationsdateien zu löschen. Das vorbereitete Update bleibt erhalten.','Nenhum instalador antigo para remover. A atualização preparada é mantida.','没有可删除的旧安装包，已准备好的更新会保留。'],
 storageCleanupDone:['Installateurs supprimés : {count} · {size} MiB libérés.','Installers removed: {count} · {size} MiB freed.','削除したインストーラー: {count} · {size} MiB 解放。','Instaladores eliminados: {count} · {size} MiB liberados.','Installationsdateien gelöscht: {count} · {size} MiB freigegeben.','Instaladores removidos: {count} · {size} MiB liberados.','已删除安装包：{count} · 释放 {size} MiB。'],
 storageCleanupPartial:['Installateurs supprimés : {count} · {size} MiB libérés. {failed} fichier(s) n’ont pas pu être supprimés. Réessaie plus tard.','Installers removed: {count} · {size} MiB freed. {failed} file(s) could not be removed. Try again later.','削除したインストーラー: {count} · {size} MiB 解放。{failed} ファイルを削除できませんでした。後で再試行してください。','Instaladores eliminados: {count} · {size} MiB liberados. No se pudieron eliminar {failed} archivos. Reintenta más tarde.','Installationsdateien gelöscht: {count} · {size} MiB freigegeben. {failed} Datei(en) konnten nicht gelöscht werden. Später erneut versuchen.','Instaladores removidos: {count} · {size} MiB liberados. Não foi possível remover {failed} arquivo(s). Tente mais tarde.','已删除安装包：{count} · 释放 {size} MiB。{failed} 个文件无法删除，请稍后重试。'],
 storageHealthy:['Intégrité vérifiée','Integrity verified','整合性を確認しました','Integridad verificada','Integrität geprüft','Integridade verificada','完整性已验证'],
 storageMirror:['Copie de récupération en cours','Recovery copy pending','復旧コピーを保存中','Copia de recuperación pendiente','Wiederherstellungskopie ausstehend','Cópia de recuperação pendente','恢复副本正在保存'],
 videoMissing:['Aucune vidéo disponible dans les sources enregistrées.','No video available in the saved sources.','保存された情報に動画はありません。','No hay vídeos en las fuentes guardadas.','Keine Videos in den gespeicherten Quellen.','Nenhum vídeo nas fontes salvas.','已保存的来源中没有视频。'],
 videoTitle:['Vidéos','Videos','動画','Vídeos','Videos','Vídeos','视频'],
 videoWatch:['Voir la vidéo','Watch video','動画を見る','Ver vídeo','Video ansehen','Ver vídeo','观看视频'],
 volume:['Volume','Volume','音量','Volumen','Lautstärke','Volume','音量'],
 mute:['Couper ou rétablir le son','Mute or unmute','ミュート切り替え','Silenciar o activar sonido','Stumm schalten oder Ton aktivieren','Silenciar ou ativar som','静音或取消静音'],
 restartRestored:['Les états locaux restaurés seront pris en compte au prochain lancement.','Restored local states will apply on the next launch.','復元したローカル状態は次回起動時に反映されます。','Los estados restaurados se aplicarán al reiniciar.','Wiederhergestellte lokale Zustände gelten beim nächsten Start.','Os estados restaurados serão aplicados na próxima abertura.','恢复的本地状态将在下次启动时生效。'],
 sourceReview:['La fiche ne correspond pas au titre attendu ? Recherchez le bon titre avant de modifier son association.','Does this record differ from the expected title? Search for the right title before changing its match.','作品が違いますか？関連付けを変更する前に正しい作品を検索してください。','¿La ficha no corresponde? Busca el título correcto antes de cambiar la asociación.','Falscher Eintrag? Vor dem Ändern der Zuordnung den richtigen Titel suchen.','Ficha incorreta? Pesquise o título correto antes de alterar a associação.','条目不正确？更改关联前请搜索正确标题。']
 };
 for(const [key,values]of Object.entries(entries))languages.forEach((lang,i)=>window.ALM_DESIGN_COPY[lang][key]=values[i]);
 const D=window.ALM_DESIGN,$=id=>document.getElementById(id),t=(key,params)=>D.t(key,params);
 function init(){
  document.querySelectorAll('.site-footer .footer-version,.sidebar-version,[data-alm-edition]').forEach(footer=>footer.textContent=D.edition());
  // The cached library poster must NEVER fall through to a direct CDN URL.
  // The local server owns the bounded queue and provider-wide cooldowns.
  document.addEventListener('error',event=>{
   const image=event.target;if(image?.tagName!=='IMG')return;
   if(image.dataset.almManagedCover==='1'){
    image.dataset.coverRetryPending='1';image.hidden=true;
    image.parentElement?.classList.add('poster-missing','image-error','is-missing');
    return;
   }
   image.hidden=true;image.dataset.newsImageFailed='1';
   image.parentElement?.classList.add('poster-missing','image-error','is-missing');
   if(image.nextElementSibling)image.nextElementSibling.hidden=false;
  },true);
  document.addEventListener('load',event=>{
   const image=event.target;if(image?.tagName!=='IMG'||image.dataset.almManagedCover!=='1')return;
   image.hidden=false;delete image.dataset.coverRetryPending;
   image.parentElement?.classList.remove('poster-missing','image-error','is-missing');
  },true);
  const visibleFailedCover=image=>{
   if(!image.isConnected||image.dataset.almManagedCover!=='1'||image.dataset.coverRetryPending!=='1')return false;
   const card=image.closest('.card,.memory-card,.discovery-detail-heading');if(!card)return false;
   const rect=card.getBoundingClientRect();
   return rect.width>0&&rect.height>0&&rect.bottom>=0&&rect.top<=window.innerHeight;
  };
  let reconnectCooldownUntil=0;
  window.addEventListener('online',async()=>{
   if(document.visibilityState==='hidden'||Date.now()<reconnectCooldownUntil)return;
   const pending=Array.from(document.querySelectorAll('img[data-alm-managed-cover="1"][data-cover-retry-pending="1"]'))
    .filter(visibleFailedCover).slice(0,12);
   if(!pending.length)return;
   reconnectCooldownUntil=Date.now()+60_000;
   try{
    const response=await fetch('/api/cover-cache/reconnect',{method:'POST',headers:{'X-ALM-Cover-Reconnect':'1'},credentials:'same-origin'});
    if(!response.ok)return;
   }catch{return;}
   // Stagger only currently visible failed posters. Every request goes back
   // through /api/cover-cache/:malId and its 3-worker queue; no CDN fallback.
   pending.forEach((image,index)=>setTimeout(()=>{
    if(!visibleFailedCover(image)||document.visibilityState==='hidden')return;
    const src=image.getAttribute('src')||'';
    let url;try{url=new URL(src,window.location.origin);}catch{return;}
    if(url.origin!==window.location.origin||!/^\/api\/cover-cache\/\d+$/.test(url.pathname))return;
    image.hidden=false;delete image.dataset.coverRetryPending;
    image.src=url.pathname+'?resume='+Date.now();
   },index*250));
  });
  document.addEventListener('click',event=>{const action=event.target.closest('[data-news-action]')?.dataset.newsAction;if(action==='refresh')window.loadNews?.(true);if(action==='reset')window.resetNewsFiltersV2?.();});
  window.notifyApp=(message,type='info')=>{let host=$('toastContainer');if(!host){host=document.createElement('div');host.id='toastContainer';document.body.append(host);}const toast=document.createElement('div'),copy=document.createElement('span'),close=document.createElement('button');toast.className='toast visible '+type;toast.setAttribute('role',type==='error'?'alert':'status');copy.textContent=String(message||'');close.type='button';close.textContent='×';close.setAttribute('aria-label',D.t('closeDetail'));toast.append(copy,close);host.append(toast);let clock;const dismiss=()=>{clock?.stop();toast.remove();};clock=window.ALM_COUNTDOWN.start(close,type==='error'?8000:5000,dismiss,toast);close.onclick=dismiss;};
  const media=$('donationKaraokeClip'),controls=document.querySelector('.donation-karaoke-controls');
  if(media&&controls){const box=document.createElement('div'),button=document.createElement('button'),range=document.createElement('input');box.className='karaoke-volume';button.id='karaokeMute';button.type='button';range.id='karaokeVolume';range.type='range';range.min='0';range.max='1';range.step='.01';range.value=D.storage.get('alm.media.volume')||'1';media.volume=Math.min(1,Math.max(0,Number(range.value)));media.muted=D.storage.get('alm.media.muted')==='true';
   const paint=()=>{button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="'+(media.muted||media.volume===0?'M17 9l5 6 M22 9l-5 6':'M17 8a6 6 0 0 1 0 8 M20 5a10 10 0 0 1 0 14')+'"/></svg>';button.title=t('mute');button.setAttribute('aria-label',t('mute'));button.setAttribute('aria-pressed',String(media.muted));range.setAttribute('aria-label',t('volume'));range.setAttribute('aria-valuetext',Math.round(media.volume*100)+'%');range.title=t('volume')+' · '+Math.round(media.volume*100)+'%';};
   range.oninput=()=>{media.volume=Number(range.value);media.muted=false;D.storage.set('alm.media.volume',range.value);D.storage.set('alm.media.muted','false');paint();};button.onclick=()=>{media.muted=!media.muted;D.storage.set('alm.media.muted',String(media.muted));paint();};media.addEventListener('volumechange',()=>{range.value=String(media.volume);paint();});box.append(button,range);const play=$('donationKaraokePlay');if(play?.parentElement===controls){const playback=document.createElement('div');playback.className='karaoke-playback';controls.insertBefore(playback,play);playback.append(play,box);}else controls.append(box);window.addEventListener('alm:language-changed',paint);paint();
  }
  let storageWarning='';const checkStorage=async()=>{try{const r=await fetch('/api/storage/status');if(!r.ok)return;const s=await r.json();if(s.error&&s.error!==storageWarning){storageWarning=s.error;window.notifyApp(t('storageTitle')+' · '+s.error,'error');}if(!s.error)storageWarning='';}catch{}};window.addEventListener('alm:collection-changed',()=>setTimeout(checkStorage,2300));checkStorage();
  const nav=$('settingsSections'),main=document.querySelector('#settingsDialog .settings-main');if(nav&&main){
   const button=document.createElement('button'),panel=document.createElement('section');button.id='settingsTab-storage';button.type='button';button.setAttribute('role','tab');button.setAttribute('aria-controls','settingsPanel-storage');button.innerHTML=D.icon('shield')+'<span data-design-text="storageTitle"></span>';button.setAttribute('aria-selected','false');panel.id='settingsPanel-storage';panel.className='settings-tab-panel storage-section';panel.hidden=true;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);
   panel.innerHTML='<h2 data-design-text="storageTitle"></h2><p data-design-text="storageHelp"></p><div id="storageFacts" class="storage-facts"></div><div class="storage-actions"><button id="storageCheck" type="button" data-design-text="storageCheck"></button><button id="storageClean" type="button" data-design-text="storageClean"></button><button type="button" data-alm-diagnostic></button></div><p id="storageState" role="status"></p>';
   panel.insertAdjacentHTML('beforeend','<section id="storageCovers" hidden><h3 data-design-text="imageCache"></h3><p data-design-text="coverKeep"></p><p id="coverUsage"></p><div class="storage-actions"><button type="button" id="coverOld" data-design-text="coverOld"></button></div><p role="status" id="coverResult"></p></section>');
   const sizeOf=bytes=>bytes>0&&bytes<104858?Math.ceil(bytes/1024)+' KiB':Number((bytes/1048576).toFixed(1))+' MiB';
   function describeCovers(covers){
    $('storageCovers').hidden=!covers;
    if(!covers)return;
    const updated=covers.latest&&new Date(covers.latest).toLocaleString(D.language?.()||document.documentElement.lang||'fr');
    $('coverUsage').textContent=[covers.count,sizeOf(covers.bytes),updated&&t('coverLatest')+' · '+updated,covers.lowSpace&&t('coverLow')].filter(v=>v||v===0).join(' · ');
   }
   nav.append(button);main.append(panel);const request=async(url,body)=>{const r=await fetch(url,body===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error(t('searchError'));return r.json();};
   const stateEngine=data=>data.database.engine;
   const refresh=async()=>{try{const data=await request('/api/storage');describeCovers(data.covers);$('storageFacts').replaceChildren();for(const file of [...data.files,{name:t('storageImages'),bytes:data.images.bytes},{name:'RAM · '+stateEngine(data),bytes:data.memory.rss}]){const box=document.createElement('div'),name=document.createElement('strong');name.textContent=file.name;box.append(name,document.createTextNode((file.bytes/1048576).toFixed(1)+' MiB'));$('storageFacts').append(box);}for(const [label,value]of [[window.ALM_COMMUNITY_T('library'),data.collection.total],[t('catalogueRecords'),data.catalogue]]){const box=document.createElement('div'),name=document.createElement('strong');name.textContent=label;box.append(name,document.createTextNode(String(value)));$('storageFacts').append(box);}const state=data.database;$('storageState').textContent=[state.engine,state.error,state.mirrorPending?t('storageMirror'):'',data.catalogue+' '+t('catalogueRecords')].filter(Boolean).join(' · ');}catch(e){$('storageState').textContent=e.message;}};
   nav.addEventListener('click',event=>{const isStorage=event.target.closest('button')===button;panel.hidden=!isStorage;button.setAttribute('aria-selected',String(isStorage));if(isStorage){for(const p of main.querySelectorAll('.settings-tab-panel'))p.hidden=p!==panel;for(const b of nav.querySelectorAll('button')){b.setAttribute('aria-selected',String(b===button));b.tabIndex=b===button?0:-1;}main.scrollTop=0;refresh();}});
   {
    const id='coverOld',scope='old';
    $(id).onclick=async()=>{
     const status=$('coverResult');
     $('coverOld').disabled=true;
     status.textContent='';
     try{
      const preview=await request('/api/storage/covers/preview',{scope});
      if(!preview.count){status.textContent=t('coverEmpty');return;}
      if(!await window.showAppConfirm([t(id),preview.count,sizeOf(preview.bytes),t('coverConfirm')].join(' · ')))return;
      const result=await request('/api/storage/covers/cleanup',{token:preview.token});
      await refresh();
      status.textContent=t('coverDone',{count:result.count,size:sizeOf(result.bytes),skip:result.skipped});
     }catch{status.textContent=t('coverError');}
     finally{$('coverOld').disabled=false;}
    };
   }
   $('storageCheck').onclick=async()=>{try{const result=await request('/api/storage/check',{});$('storageState').textContent=result.ok?t('storageHealthy'):t('searchError');window.ALM_SUPPORT?.record('storage',result.ok?null:'ALM_STORAGE_INTEGRITY');}catch(e){$('storageState').textContent=e.message;}};
   $('storageClean').onclick=async()=>{const button=$('storageClean');button.disabled=true;try{const preview=await request('/api/storage/cleanup/preview',{});if(!preview.files.length){$('storageState').textContent=t('storageCleanupEmpty');return;}if(await window.showAppConfirm(t('storageClean')+' · '+(preview.bytes/1048576).toFixed(1)+' MiB')){const result=await request('/api/storage/cleanup',{token:preview.token});await refresh();$('storageState').textContent=t(result.failed?'storageCleanupPartial':result.count?'storageCleanupDone':'storageCleanupEmpty',{count:result.count,size:(result.bytes/1048576).toFixed(1),failed:result.failed||0});}}catch(e){$('storageState').textContent=e.message;}finally{button.disabled=false;}};
   window.addEventListener('alm:language-changed',()=>{D.applyText(panel);D.applyText(button);if(!panel.hidden)refresh();});D.applyText(panel);D.applyText(button);
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
