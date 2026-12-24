(()=>{
 'use strict';
 const words={
  fr:['Lire dans ALM','Fermer','Lecteur système','Reprendre à','Depuis le début','Ouverture du fichier…','Lecture impossible. Vérifie le fichier, le partage ou essaie le lecteur système.','La position n’a pas pu être enregistrée.','Vitesse','Épisodes vus','Épisode suivant','Choisir une source','Lecture terminée','Pour les autres pistes ou sous-titres, utilise le lecteur système.'],
  en:['Play in ALM','Close','System player','Resume at','Start over','Opening file…','Cannot play. Check the file or share, or try the system player.','Could not save your position.','Speed','Episodes watched','Next episode','Choose a source','Playback finished','Use the system player for other audio tracks or subtitles.'],
  es:['Ver en ALM','Cerrar','Reproductor del sistema','Continuar en','Desde el inicio','Abriendo archivo…','No se puede reproducir. Revisa el archivo o la red o prueba el reproductor del sistema.','No se pudo guardar la posición.','Velocidad','Episodios vistos','Siguiente episodio','Elegir fuente','Reproducción terminada','Usa el reproductor del sistema para otras pistas o subtítulos.'],
  de:['In ALM abspielen','Schließen','Systemplayer','Fortsetzen bei','Von Anfang an','Datei wird geöffnet…','Wiedergabe fehlgeschlagen. Datei oder Freigabe prüfen oder Systemplayer verwenden.','Position konnte nicht gespeichert werden.','Tempo','Gesehene Folgen','Nächste Folge','Quelle wählen','Wiedergabe beendet','Für weitere Tonspuren oder Untertitel den Systemplayer verwenden.'],
  ja:['ALMで再生','閉じる','標準プレーヤー','続きから再生','最初から','ファイルを開いています…','再生できません。ファイルや共有先を確認するか、標準プレーヤーをお試しください。','再生位置を保存できませんでした。','速度','視聴済み','次の話','再生元を選択','再生終了','他の音声や字幕には標準プレーヤーをご利用ください。'],
  'pt-BR':['Assistir no ALM','Fechar','Player do sistema','Retomar em','Desde o início','Abrindo arquivo…','Não foi possível reproduzir. Confira o arquivo ou a rede ou use o player do sistema.','Não foi possível salvar a posição.','Velocidade','Episódios vistos','Próximo episódio','Escolher fonte','Reprodução concluída','Para outras faixas ou legendas, use o player do sistema.'],
  'zh-CN':['在 ALM 中播放','关闭','系统播放器','继续播放','从头播放','正在打开文件…','无法播放。请检查文件或共享位置，或使用系统播放器。','无法保存播放位置。','速度','已看集数','下一集','选择来源','播放结束','如需其他音轨或字幕，请使用系统播放器。']
 };
 const t=i=>(words[window.ALM_DESIGN?.language?.()]||words.fr)[i];
 const make=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
 function button(text,action){
  const b=make('button',text);b.type='button';b.setAttribute('data-no-i18n','');
  b.onclick=e=>{e.stopPropagation();action(b);};return b;
 }
 function time(seconds){
  const n=Math.floor(seconds),pad=v=>String(v).padStart(2,'0');
  return (n>=3600?Math.floor(n/3600)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60);
 }
 const post=(route,body,options={})=>fetch('/api/local-playback/'+route,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),...options
 });
 const supported=row=>!row.legacy&&(row.wholeWork||row.episodeGuess>0)&&/\.(?:mp4|m4v|webm|mkv)$/i.test(row.filename);
 let playing=false,lastClose=Promise.resolve();
 function launch(anime,row,trigger){
  if(playing||!supported(row)||!trigger.isConnected)return;
  const id=Number(anime.malId),expected=window.ALM_V220_WATCH_MODEL.fileExpectation(row);
  const dialog=make('dialog'),head=make('header'),video=make('video'),actions=make('footer'),prompt=make('div'),status=make('p'),warning=make('p');
  const controller=new AbortController();
  let ticket='',seq=0,started=false,stopped=false,lastWrite=0,completed=false;
  dialog.className='alm-player';dialog.setAttribute('data-no-i18n','');dialog.setAttribute('aria-label',t(0));
  const filename=make('strong',row.filename);filename.setAttribute('translate','no');
  head.append(filename,button(t(1),()=>dialog.close()));
  video.controls=true;video.playsInline=true;video.preload='metadata';video.tabIndex=0;
  video.setAttribute('aria-label',row.filename);
  status.setAttribute('role','status');status.textContent=t(5);
  warning.setAttribute('role','alert');
  const speed=make('select'),label=make('label',t(8)+' ');
  for(const n of [0.5,0.75,1,1.25,1.5,2]){const option=make('option',n+'×');option.value=String(n);speed.append(option);}
  speed.value='1';speed.onchange=()=>{video.playbackRate=Number(speed.value);};label.append(speed);
  const external=button(t(2),async b=>{
   b.disabled=true;video.pause();
   try{
    const reply=await window.animeManager.mediaOpenKey(id,row.key,expected);
    if(reply?.ok){dialog.close();return;}
   }catch{}
   b.disabled=false;status.textContent=t(6);
  });
  const choose=button(t(11),()=>{
   dialog.close();window.ALM_SOURCES?.open(anime,trigger,{episode:row.episodeGuess});
  });
  actions.append(label,external,choose);
  const progress=make('div'),current=()=>window._almAnimes?.find(a=>Number(a.id)===Number(anime.id)&&Number(a.malId)===id);
  const step=current()&&window.ALM_CATALOG?.createEpisodeStepper?.(current());
  if(step)progress.append(make('span',t(9)),step);
  const next=button(t(10),()=>{
   dialog.close();
   window.ALM_SOURCES?.open(current()||anime,trigger,{episode:Math.max(row.episodeEndGuess||0,row.episodeGuess)+1});
  });
  next.hidden=true;actions.append(next);
  prompt.className='alm-player-prompt';progress.className='alm-player-progress';
  dialog.append(head,video,prompt,status,warning,actions,progress,make('small',t(13)));
  document.body.append(dialog);dialog.showModal();playing=true;
  const failure=()=>{if(!stopped){prompt.replaceChildren();video.pause();status.textContent=t(6);}};
  async function save(close=false){
   if(!ticket||(!close&&!started))return;
   const seconds=completed?0:started&&!video.seeking&&Number.isFinite(video.currentTime)&&video.currentTime>0?video.currentTime:undefined;
   if(!close&&seconds===undefined)return;
   lastWrite=performance.now();
   const n=++seq;
   try{
    const response=await post('position',{ticket,seq:n,seconds,close},{keepalive:close});
    if(!response.ok)throw Error();
    if(n===seq&&seconds!==undefined)warning.textContent='';
   }catch{
    if(n!==seq)return;
    if(stopped)window.notifyApp?.(t(7),'error');else warning.textContent=t(7);
   }
  }
  function stop(){
   if(stopped)return;
   stopped=true;controller.abort();
   lastClose=save(true);
   video.pause();video.removeAttribute('src');video.load();
   window.removeEventListener('pagehide',stop);
   dialog.remove();playing=false;
   if(trigger.isConnected)trigger.focus({preventScroll:true});
  }
  window.addEventListener('pagehide',stop);
  dialog.addEventListener('close',stop,{once:true});
  // Leave Space to native controls. Intercept seeking before the event
  // can reach either the media controls or the surrounding gallery.
  dialog.addEventListener('keydown',e=>{
   if(e.target!==video||e.ctrlKey||e.altKey||e.metaKey||!Number.isFinite(video.duration))return;
   if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;
   e.preventDefault();e.stopPropagation();
   video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+(e.key==='ArrowRight'?10:-10)));
  },true);
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  video.addEventListener('playing',()=>{
   started=true;completed=false;next.hidden=true;prompt.replaceChildren();status.textContent='';
  });
  video.addEventListener('pause',()=>{if(!stopped&&!video.ended)void save();});
  video.addEventListener('timeupdate',()=>{if(!stopped&&!video.paused&&performance.now()-lastWrite>=10000)void save();});
  video.addEventListener('ended',async()=>{
   if(stopped||!started)return;
   completed=true;status.textContent=t(12);void save();
   const ep=Math.max(row.episodeEndGuess||0,row.episodeGuess)+1;
   if(row.wholeWork||ep>999||!current())return;
   try{
    const files=await window.animeManager.mediaSavedFor(id);
    const queue=window.ALM_V220_WATCH_MODEL.seasonQueue(current(),files);
    if(completed&&!stopped&&!queue.mixed&&queue.byEpisode.get(ep-1)?.some(f=>f.key===row.key)&&queue.byEpisode.has(ep))
     next.hidden=false;
   }catch{}
  });
  video.addEventListener('error',failure);
  function play(at){
   if(stopped)return;
   prompt.replaceChildren();status.textContent='';
   if(at)video.currentTime=at;
   video.play().catch(error=>{if(error.name!=='NotAllowedError'&&error.name!=='AbortError')failure();});
  }
  async function start(){
   await lastClose;
   if(stopped)return;
   const response=await post('open',{malId:id,key:row.key,expected},{signal:controller.signal});
   if(!response.ok)throw Error();
   const info=await response.json();
   if(stopped||!/^[a-f0-9]{48}$/.test(info.ticket))return;
   ticket=info.ticket;
   if(!info.writable)warning.textContent=t(7);
   video.addEventListener('loadedmetadata',()=>{
    if(stopped)return;
    if(!video.videoWidth||!Number.isFinite(video.duration))return failure();
    if(info.seconds>0&&info.seconds<video.duration){
     status.textContent='';
     const resume=button(t(3)+' '+time(info.seconds),()=>play(info.seconds));
     prompt.append(resume,button(t(4),()=>play(0)));resume.focus();
    }else play(0);
   },{once:true});
   video.src='/api/local-playback/video/'+ticket;
  }
  void start().catch(failure);
 }
 function create(anime,row){
  if(!supported(row)||!window.animeManager?.mediaOpenKey)return null;
  const b=button(t(0),trigger=>launch(anime,row,trigger));
  b.dataset.sourceAction='play-alm';return b;
 }
 function createNext(anime,episode){
  if(!window.animeManager?.mediaSavedFor||!window.animeManager.mediaOpenKey)return null;
  const b=button(t(0)+' · '+episode,async trigger=>{
   trigger.disabled=true;
   try{
    const rows=await window.animeManager.mediaSavedFor(Number(anime.malId));
    if(!trigger.isConnected)return;
    const choices=window.ALM_V220_WATCH_MODEL.episodeOptions(anime,episode,rows);
    if(choices.length===1&&supported(choices[0]))launch(anime,choices[0],trigger);
    else window.ALM_SOURCES?.open(anime,trigger,{episode});
   }catch{window.notifyApp?.(t(6),'error');}
   finally{trigger.disabled=false;}
  });
  b.className='alm-watch-local-open';b.dataset.sourceAction='play-alm';
  return b;
 }
 window.ALM_PLAYBACK={create,createNext,systemLabel:()=>t(2)};
})();
