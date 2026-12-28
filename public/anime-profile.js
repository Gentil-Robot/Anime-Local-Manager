(()=>{
 'use strict';
 const copy={
  fr:['Informations','Animés liés','Œuvre d’origine','Personnages','Voix japonaises','Équipe','Œuvres similaires','Sur les autres sites','Retour à la fiche','État de diffusion','Saison','Lire l’épisode','Choisir une source','Dans ta bibliothèque','Suggestions AniList','Hiver','Printemps','Été','Automne','Terminée','En cours','À venir','Annulée','En pause'],
  en:['Information','Related anime','Source material','Characters','Japanese voices','Staff','Similar titles','External links','Back to anime','Airing status','Season','Play episode','Select a source','In your library','AniList suggestions','Winter','Spring','Summer','Fall','Finished','Airing','Upcoming','Cancelled','Hiatus'],
  es:['Información','Animes relacionados','Obra original','Personajes','Voces japonesas','Equipo','Obras similares','Enlaces externos','Volver a la ficha','Estado de emisión','Temporada','Ver episodio','Elegir fuente','En tu biblioteca','Sugerencias de AniList','Invierno','Primavera','Verano','Otoño','Finalizada','En emisión','Próximamente','Cancelada','En pausa'],
  de:['Informationen','Verwandte Anime','Originalwerk','Figuren','Japanische Stimmen','Team','Ähnliche Werke','Weitere Seiten','Zurück zum Anime','Sendestatus','Saison','Folge abspielen','Quelle wählen','In deiner Sammlung','AniList-Vorschläge','Winter','Frühling','Sommer','Herbst','Beendet','Läuft','Demnächst','Abgesetzt','Pausiert'],
  ja:['情報','関連アニメ','原作','キャラクター','日本語の声優','スタッフ','似ている作品','外部リンク','作品に戻る','放送状況','シーズン','再生','ソースを選ぶ','ライブラリ内','AniList のおすすめ','冬','春','夏','秋','放送終了','放送中','放送予定','中止','休止中'],
  'pt-BR':['Informações','Animes relacionados','Obra original','Personagens','Vozes japonesas','Equipe','Obras semelhantes','Outros sites','Voltar à ficha','Status de exibição','Temporada','Ver episódio','Escolher fonte','Na sua biblioteca','Sugestões do AniList','Inverno','Primavera','Verão','Outono','Finalizada','Em exibição','Em breve','Cancelada','Em pausa'],
  'zh-CN':['信息','相关动画','原作','角色','日语配音','制作团队','相似作品','其他网站','返回详情','播出状态','季度','播放集数','选择来源','在收藏中','AniList 推荐','冬季','春季','夏季','秋季','已完结','播出中','即将播出','已取消','暂停']
 };
 const lang=()=>window.ALM_DESIGN.language(),t=i=>(copy[lang()]||copy.en)[i];
 const id=v=>Number.isSafeInteger(Number(v))&&Number(v)>0&&Number(v)<=100000000?Number(v):0;
 const list=a=>Array.isArray(a)?a:[];
 const node=(type,cls,value)=>{const el=document.createElement(type);if(cls)el.className=cls;if(value!=null)el.textContent=String(value);return el;};
 const title=a=>window.ALM_TITLES?.title(a)||a.title;
 const genre=g=>window.ALM_CONTENT_LANGUAGE?.genre(g)||g;
 const roles={'Original Creator':'Œuvre originale','Original Story':'Scénario original','Director':'Réalisation','Series Composition':'Composition de la série','Music':'Musique','Character Design':'Design des personnages','Sound Director':'Direction sonore','Art Director':'Direction artistique','Producer':'Production','Animation Director':'Direction de l’animation','Script':'Scénario'};
 function block(label,sub){
  const area=node('section','ap-section'),h=node('h3','ap-title',label);
  if(sub)h.append(node('small','',sub));area.append(h);return area;
 }
 function visual(name,url,cls){
  const frame=node('span',cls,Array.from(name||'✦')[0]);
  frame.setAttribute('aria-hidden','true');
  if(url){
   const img=node('img');img.loading='lazy';img.decoding='async';img.alt='';img.referrerPolicy='no-referrer';
   img.onerror=()=>img.remove();img.src=url;frame.append(img);
  }
  return frame;
 }
 function people(rows,voices){
  const section=block(t(voices?3:5),voices?t(4):''),grid=node('div','ap-people');
  for(const person of rows){
   const tile=node('div','ap-person'),photo=visual(person.name,person.photo,'ap-photo');
   if(person.voice?.photo)photo.append(visual(person.voice.name,person.voice.photo,'ap-voice'));
   tile.append(photo,node('strong','',person.name));
   const subtitle=person.voice?.name||(lang()==='fr'?roles[person.role]:null)||person.role;
   if(subtitle)tile.append(node('small','',subtitle));
   grid.append(tile);
  }
  section.append(grid);return section;
 }
 function outside(label,url){
  const a=node('a','ap-link',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
 }
 function localRows(item,library){
  const related=[],similar=[],used=new Set([id(item.malId)]),genres=new Set(list(item.genres));
  const root=id(item.seriesReference?.rootMalId);
  const links=new Set();
  for(const rel of list(item.relations)){
   if(!/^(sequel|prequel|side story|spin.off|parent story)$/i.test(rel?.relation||rel?.relationType||''))continue;
   for(const e of list(rel.entry))if(e?.type==='anime')links.add(id(e.mal_id||e.malId));
  }
  for(const a of library){
   const key=id(a?.malId);
   if(!key||used.has(key))continue;
   const same=!item.seriesSeparate&&!a.seriesSeparate&&(
    (item.seriesGroupTitle&&item.seriesGroupTitle===a.seriesGroupTitle)||
    links.has(key)||(root&&item.seriesReference?.status==='verified'&&a.seriesReference?.status==='verified'&&id(a.seriesReference.rootMalId)===root));
   if(same){related.push(a);used.add(key);continue;}
   const overlap=[...new Set(list(a.genres).filter(g=>genres.has(g)))];
   if(overlap.length>=2){similar.push({a,overlap});used.add(key);}
  }
  similar.sort((a,b)=>b.overlap.length-a.overlap.length);
  return {related:related.slice(0,10),similar:similar.slice(0,20)};
 }
 // Reloading the collection redraws an open profile. A locked total can stay empty.
 const lastRefresh=new WeakMap();
 function reloadOnce(host,key){
  if(lastRefresh.get(host)===key)return;
  if(!lastRefresh.has(host))host.closest('dialog')?.addEventListener('close',()=>lastRefresh.delete(host),{once:true});
  lastRefresh.set(host,key);
  Promise.resolve().then(()=>window.reloadAnimeLibrary?.()).catch(()=>{
   if(lastRefresh.get(host)===key)lastRefresh.delete(host);
  });
 }
 function render(host,item,{localOnly,restricted}){
  const main=node('div','ap-main'),aside=node('aside','ap-aside'),layout=node('div','ap-layout');
  const facts=host.querySelector('.discovery-metadata'),synopsis=host.querySelector('.discovery-synopsis');
  const videos=synopsis?.nextElementSibling,head=host.querySelector('.discovery-detail-heading');
  if(!facts||!synopsis||!head)return;
  host.classList.add('ap-profile');
  const mal=id(item.malId),owned=window.ALM_COLLECTION.find(item);
  const back=host.id==='animePeekDetail'&&window.ALM_CATALOG?.profileBack;
  if(back){
   const b=node('button','ap-back','← '+t(8));b.type='button';b.onclick=back;host.prepend(b);
  }
  const actions=head.querySelector('.discovery-detail-actions');
  const oldLink=actions.querySelector('.discovery-mal-link');
  const info=block(t(0)),links=block(t(7)),more=node('dl','ap-extra');
  for(const entry of facts.querySelectorAll('div')){
   if(entry.querySelector('dd')?.textContent===window.ALM_DESIGN.t('searchMissing'))entry.remove();
  }
  info.append(facts,more);aside.append(info,links);
  const alt=host.querySelector('.discovery-titles');
  main.append(head);if(alt)main.append(alt);
  synopsis.querySelector('h3').className='ap-title';
  const tags=node('div','ap-tags'),gallery=node('div','ap-gallery');
  main.append(synopsis,tags,gallery);
  if(videos?.querySelector('button'))main.append(videos);
  else videos?.remove();
  head.querySelector('div > p')?.remove();
  layout.append(main,aside);host.append(layout);
  if(owned&&!restricted&&mal&&mal===id(owned.malId)){
   const row=window.ALM_V220_WATCH_MODEL?.resumeRows([owned])[0]||
    (owned.status==='Plan to Watch'&&!Number(owned.episodesSeen)&&owned.type!=='Movie'?{next:1}:null);
   if(row?.next&&window.animeManager?.mediaSavedFor&&id(owned.malId)){
    window.animeManager.mediaSavedFor(id(owned.malId)).then(files=>{
     if(!actions.isConnected||host.hidden)return;
     const choices=window.ALM_V220_WATCH_MODEL.episodeOptions(owned,row.next,files);
     if(!choices.length&&(!files.length||!window.ALM_SOURCES?.available?.()))return;
     const b=node('button','ap-play','▶ '+(choices.length===1?t(11)+' '+row.next:t(12)));b.type='button';
     b.onclick=async()=>{
      if(choices.length!==1)return window.ALM_SOURCES?.open(owned,b,{episode:row.next});
      b.disabled=true;
      try{await window.ALM_V220_WATCH_MODEL.openLinked(owned,row.next,b,window.animeManager,window.ALM_SOURCES,choices[0].key);}
      finally{b.disabled=false;}
     };
     actions.prepend(b);
     const player=choices.length===1&&window.ALM_PLAYBACK?.create(owned,choices[0]);
     if(player){
      b.textContent='▶ '+window.ALM_PLAYBACK.systemLabel()+' · '+row.next;
      b.after(player);
     }
    }).catch(()=>{});
   }
  }
  const library=list(window._almAnimes),local=restricted?{related:[],similar:[]}:localRows(item,library);
  function paint(data={}){
   if(!layout.isConnected)return;
   more.replaceChildren();links.replaceChildren(links.firstChild);gallery.replaceChildren();tags.replaceChildren();
   const unique=new Set();
   for(const g of [...list(item.genres),...list(data.tags)]){
    if(typeof g!=='string')continue;
    const label=genre(g);if(!label||unique.has(label))continue;
    unique.add(label);tags.append(node('span','',label));
   }
   function fact(label,value){
    if(!value)return;
    const pair=node('div');pair.append(node('dt','',label),node('dd','',value));more.append(pair);
   }
   const season=['WINTER','SPRING','SUMMER','FALL'].indexOf(data.season);
   const status=['FINISHED','RELEASING','NOT_YET_RELEASED','CANCELLED','HIATUS'].indexOf(data.status);
   if(season>=0)fact(t(10),[t(15+season),data.year].filter(Boolean).join(' '));
   if(status>=0)fact(t(9),t(19+status));
   const sameOwned=mal&&id(owned?.malId)===mal;
   const remote=mal&&data.malId===mal&&data.episodes<=100000?id(data.episodes):0;
   const total=id(item.episodesTotal)||(sameOwned&&id(owned.episodesTotal))||remote;
   const heading=head.querySelector('[data-profile-episodes]');
   if(heading&&total)heading.textContent=String(total);
   fact(window.ALM_DESIGN.t('searchEpisodes'),total);
   if(data.status==='FINISHED'&&remote&&sameOwned&&!id(owned.episodesTotal)&&
      (!owned.anilistId||id(owned.anilistId)===data.anilistId)){
    reloadOnce(host,[owned.id,mal,data.anilistId,remote].join(':'));
   }
   info.hidden=!facts.children.length&&!more.children.length;
   const ani=id(data.anilistId)||id(item.anilistId);
   if(ani)links.append(outside('AniList','https://anilist.co/anime/'+ani));
   if(oldLink)links.append(oldLink);
   for(const m of list(data.sources)){
    links.append(outside('AniList · '+m.title,'https://anilist.co/manga/'+m.anilistId));
    if(m.malId)links.append(outside('MyAnimeList · '+m.title,'https://myanimelist.net/manga/'+m.malId));
   }
   links.hidden=links.children.length===1;
   const seen=new Set([mal]);
   function rail(label,rows,manga=false){
    const cards=node('div','ap-cards'),records=[];
    for(const entry of rows){
     const a=entry.a||entry,key=id(a.malId);
     if(!manga&&(!key||seen.has(key)))continue;
     if(!manga)seen.add(key);
     const name=manga?a.title:title(a),button=manga?outside('', 'https://anilist.co/manga/'+a.anilistId):node('button');
     button.className='ap-card';button.textContent='';
     const pos=records.length;records.push(a.id?a:{title:a.title,malId:key,anilistId:a.anilistId,poster:a.poster,type:a.type});
     if(!manga){button.dataset.profileMal=String(key);button.type='button';button.onclick=()=>window.ALM_CATALOG?.openRelated?.(records,pos,button);}
     const localArt=String(a.poster||a.imageUrl||'');
     const url=/^\/(images|assets)\/[a-zA-Z0-9._/-]+$/.test(localArt)?localArt:a.id&&key?'/api/cover-cache/'+key:!localOnly&&/^https:\/\/s[0-9]+\.anilist\.co\/file\//.test(localArt)?localArt:'';
     const origin=entry.overlap?t(13):a.relation==='SIMILAR'?t(14):'';
     const hint=[origin,...(entry.overlap?entry.overlap.map(genre).slice(0,2):[a.type,a.year||String(a.startDate||'').slice(0,4)])].filter(Boolean).join(' · ');
     button.append(visual(name,url,'ap-art'),node('strong','',name+(manga?' ↗':'')));
     if(hint)button.append(node('small','',hint));cards.append(button);
     if(records.length===10)break;
    }
    if(!records.length)return;
    const section=block(label);section.append(cards);gallery.append(section);
   }
   if(!restricted){
    rail(t(1),[...local.related,...list(data.related)]);
    rail(t(2),list(data.sources),true);
   }
   if(data.people?.length)gallery.append(people(data.people,true));
   if(data.staff?.length)gallery.append(people(data.staff,false));
   if(!restricted)rail(t(6),[...local.similar,...list(data.similar).filter(a=>!window.isRecoHiddenV2?.(a))]);
  }
  paint();
  if(!mal||localOnly||restricted||window.ALM_LOCAL_ONLY||navigator.onLine===false)return;
  setTimeout(async()=>{
   if(!layout.isConnected||host.hidden||window.ALM_LOCAL_ONLY||navigator.onLine===false||host.closest('dialog:not([open])'))return;
   try{
    const r=await fetch('/api/discover/'+mal+'/profile',{cache:'no-store'});
    const data=r.ok&&(await r.json()).profile;
    if(data?.malId===mal&&layout.isConnected&&!window.ALM_LOCAL_ONLY&&!host.closest('dialog:not([open])'))paint(data);
   }catch{/* The local profile remains usable. */}
  },320);
 }
 window.ALM_PROFILE={render,localRows};
})();
