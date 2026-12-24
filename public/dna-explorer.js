'use strict';
// The dashboard supplies the exact rows it used for the radar. All filtering stays local.
(function(root,factory){
 if(typeof module==='object'&&module.exports){
  module.exports=factory(require('./dna-radar'),require('./v220-personal-insights-model'));
 }else root.ALM_DNA_EXPLORER=factory(root.ALM_DNA_RADAR,root.ALM_V220_PERSONAL_INSIGHTS);
})(typeof window==='undefined'?null:window,(radar,scores)=>{
 const families=radar.FAMILIES.map(f=>[f.key,f.genres.map(radar.normalize)]);
 const known=new WeakMap();
 function describe(a){
  const genres=Array.isArray(a.genres)?a.genres:String(a.genres||'').split(/[,;|]/);
  const old=known.get(a);
  if(old&&genres.length===old.genres.length&&genres.every((g,i)=>g===old.genres[i]))return old;
  const keys=radar.animeGenreSet(a);
  const axes=families.filter(([,terms])=>terms.some(k=>keys.has(k))).map(([key])=>key);
  const state={genres:genres.slice(),axes};
  known.set(a,state);return state;
 }
 function year(a){
  const date=String(a.startDate||a.year||'').trim();
  return /^(19|20|21)\d{2}(?:$|[-/])/.test(date)?date.slice(0,4):'';
 }
 function explore(rows,filter={}){
  const selected=[];
  let sum=0,rated=0,undated=0;
  for(const a of rows){
   if(!a||filter.type&&filter.type!==a.type||filter.status&&filter.status!==a.status)continue;
   const y=year(a);
   if(filter.period==='?'?!!y:filter.period&&!y)continue;
   if(filter.period&&filter.period!=='?'&&filter.period!==y)continue;
   if(filter.axis||filter.genre){
    const info=describe(a);
    if(filter.axis&&!info.axes.includes(filter.axis))continue;
    if(filter.genre&&!info.genres.some(g=>String(g).trim()===filter.genre))continue;
   }
   const score=scores.score(a.score);
   if(score!==null){sum+=score;rated++;}
   if(!y)undated++;
   selected.push(a);
  }
  return {selected,total:rows.length,rated,unrated:selected.length-rated,undated,average:rated?sum/rated:null};
 }
 const copy={
  fr:['Comprendre mon radar','Chaque fiche compte une fois par axe. Les saisons enregistrées séparément comptent chacune. La moyenne exclut les fiches sans note.','Axe','Année de première diffusion','Format','Genre','Statut','Tous','Année inconnue','Réinitialiser','Sans note','Moyenne','Précédent','Suivant','Aucun titre pour ces filtres.','Action','Fantasy','Aventure','Émotion','Mystère','Humour'],
  en:['Explore my radar','Each record counts once per axis. Separate seasons count individually. The average excludes unrated titles.','Axis','First aired','Format','Genre','Status','All','Unknown year','Reset','Unrated','Average','Previous','Next','No matching titles.','Action','Fantasy','Adventure','Emotion','Mystery','Humor'],
  es:['Entender mi radar','Cada ficha cuenta una vez por eje. Las temporadas separadas cuentan individualmente. La media excluye los títulos sin nota.','Eje','Año de estreno','Formato','Género','Estado','Todos','Año desconocido','Restablecer','Sin nota','Media','Anterior','Siguiente','No hay coincidencias.','Acción','Fantasía','Aventura','Emoción','Misterio','Humor'],
  de:['Mein Radar im Detail','Jeder Eintrag zählt einmal pro Achse. Getrennte Staffeln zählen einzeln. Der Durchschnitt berücksichtigt nur bewertete Titel.','Achse','Erstausstrahlung','Format','Genre','Status','Alle','Jahr unbekannt','Zurücksetzen','Ohne Note','Durchschnitt','Zurück','Weiter','Keine passenden Titel.','Action','Fantasy','Abenteuer','Emotion','Mystery','Humor'],
  ja:['レーダーの内訳','各軸で1作品につき1回集計します。別登録のシーズンは個別に数え、未評価作品は平均から除きます。','軸','初放送年','形式','ジャンル','視聴状況','すべて','年不明','リセット','未評価','平均','前へ','次へ','該当する作品がありません。','アクション','ファンタジー','冒険','感情','ミステリー','コメディ'],
  'pt-BR':['Entenda seu radar','Cada ficha conta uma vez por eixo. Temporadas separadas contam individualmente. A média exclui títulos sem nota.','Eixo','Ano de estreia','Formato','Gênero','Status','Todos','Ano desconhecido','Redefinir','Sem nota','Média','Anterior','Próximo','Nenhum título encontrado.','Ação','Fantasia','Aventura','Emoção','Mistério','Humor'],
  'zh-CN':['了解我的雷达图','每条记录在每个维度只计算一次。独立记录的各季分别计算，平均分不含未评分的作品。','维度','首播年份','类型','题材','状态','全部','年份未知','重置','未评分','平均分','上一页','下一页','没有符合条件的作品。','动作','奇幻','冒险','情感','悬疑','喜剧']
 };
 const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
 function button(label,action){
  const b=node('button',label);b.type='button';b.onclick=action;return b;
 }
 let filter={},offset=0;
 function render(rows,legend){
  const host=document.getElementById('dnaExplorer');
  if(!host||!legend)return;
  host.hidden=false;
  const lang=window.ALM_DESIGN?.language?.()||'fr',t=copy[lang]||copy.en;
  const caption=node('summary',t[0]),body=node('div',null,'dna-explorer-body');
  host.replaceChildren(caption,body);
  let ready=false;
  const size=12;
  function build(){
   ready=true;
   const controls=node('div',null,'dna-explorer-controls'),summary=node('p'),grid=node('div',null,'dna-explorer-grid'),pager=node('div',null,'dna-explorer-pager');
   summary.setAttribute('role','status');
   const unique=items=>Array.from(new Set(items.filter(Boolean))).sort((a,b)=>a.localeCompare(b,lang));
   function selector(key,label,values,format=v=>v){
    const wrap=node('label',label),select=node('select');
    select.name=key;
    for(const value of ['',...values]){
     const option=node('option',value?format(value):t[7]);option.value=value;select.append(option);
    }
    if(!values.includes(filter[key]))delete filter[key];
    select.value=filter[key]||'';
    select.onchange=()=>{filter[key]=select.value;offset=0;update();};
    wrap.append(select);controls.append(wrap);
   }
   selector('axis',t[2],families.map(f=>f[0]),value=>t[15+families.findIndex(f=>f[0]===value)]);
   selector('period',t[3],[...unique(rows.map(year)).reverse(),'?'],v=>v==='?'?t[8]:v);
   selector('type',t[4],unique(rows.map(a=>String(a.type||''))));
   selector('genre',t[5],unique(rows.flatMap(a=>describe(a).genres.map(g=>String(g||'').trim()))),g=>window.ALM_CONTENT_LANGUAGE?.genre(g)||g);
   selector('status',t[6],unique(rows.map(a=>String(a.status||''))),s=>window.ALM_WATCH_STATUS?.label(s)||s);
   controls.append(button(t[9],()=>{
    filter={};offset=0;
    for(const select of controls.querySelectorAll('select'))select.value='';
    // Programmatic changes don't fire change events on the native controls.
    window.ALM_SELECTS?.refresh();
    update();
   }));
   const prev=button('‹ '+t[12],()=>page(-1)),next=button(t[13]+' ›',()=>page(1)),pos=node('span');
   pager.append(prev,pos,next);
   body.replaceChildren(node('p',t[1]),controls,summary,grid,pager);
   let result;
   function update(){
    result=explore(rows,filter);
    const count=result.selected.length;
    const avg=result.average===null?'—':result.average.toLocaleString(lang,{maximumFractionDigits:2})+'/10';
    summary.textContent=[count+' / '+result.total+' ('+(result.total?Math.round(count/result.total*100):0)+' %)',t[10]+' · '+result.unrated,t[11]+' · '+avg,t[8]+' · '+result.undated].join('   •   ');
    page(0);
   }
   function page(delta){
    const list=result.selected;
    offset=Math.min(Math.max(0,offset+delta*size),Math.max(0,Math.floor((list.length-1)/size)*size));
    grid.replaceChildren();
    for(let i=offset;i<Math.min(offset+size,list.length);i++){
     const a=list[i],score=scores.score(a.score);
     const b=button('',()=>window.ALM_CATALOG?.openRecords(list,i,b));
     b.append(node('strong',window.ALM_TITLES?.title(a)||a.title),node('span',score===null?t[10]:score+'/10'));
     const genres=describe(a).genres.filter(Boolean).map(g=>window.ALM_CONTENT_LANGUAGE?.genre(g)||g);
     b.append(node('small',[year(a)||t[8],a.type,...genres].filter(Boolean).join(' · ')));
     grid.append(b);
    }
    if(!list.length)grid.append(node('p',t[14]));
    pager.hidden=list.length<=size;prev.disabled=offset===0;next.disabled=offset+size>=list.length;
    pos.textContent=(offset+1)+'–'+Math.min(offset+size,list.length)+' / '+list.length;
   }
   update();
  }
  host.ontoggle=()=>{if(host.open&&!ready)build();};
  if(host.open)build();
  legend.querySelectorAll('.dna-radar-legend-item').forEach((item,index)=>{
   if(!families[index])return;
   item.tabIndex=0;item.setAttribute('role','button');item.setAttribute('aria-controls',host.id);
   item.setAttribute('aria-label',t[0]+' · '+t[15+index]+' · '+item.textContent.trim());
   item.onclick=()=>{
    filter={axis:families[index][0]};offset=0;host.open=true;build();
    caption.focus({preventScroll:true});host.scrollIntoView({block:'nearest'});
   };
   item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();item.click();}};
  });
 }
 // Only use explicit high ratings. A shared genre never implies a positive rating.
 function explanationIndex(rows){
  const pool=new Map();
  for(const a of rows){
   const score=scores.score(a?.score);
   if(!score||score<8||!a.title)continue;
   const genres=Array.from(new Set(describe(a).genres.filter(g=>typeof g==='string').map(g=>g.trim()).filter(Boolean))).slice(0,16);
   for(let i=0;i<genres.length;i++)for(let j=i;j<genres.length;j++){
    const key=JSON.stringify([genres[i],genres[j]].sort()),old=pool.get(key);
    if(!old||old.score<score)pool.set(key,{a,score});
   }
  }
  return candidate=>{
   const source=Array.isArray(candidate?.genres)&&candidate.genres.length?candidate.genres:candidate?.matchedGenres;
   const genres=Array.from(new Set((Array.isArray(source)?source:[candidate?.matchedGenre]).filter(g=>typeof g==='string').map(g=>g.trim()).filter(Boolean))).slice(0,16);
   let best=null;
   for(let i=0;i<genres.length;i++)for(let j=i;j<genres.length;j++){
    const match=pool.get(JSON.stringify([genres[i],genres[j]].sort()));
    if(!match||candidate.malId&&Number(candidate.malId)===Number(match.a.malId))continue;
    const shared=i===j?[genres[i]]:[genres[i],genres[j]];
    if(!best||shared.length>best.shared.length||shared.length===best.shared.length&&match.score>best.score)best={...match,shared};
   }
   return best;
  };
 }
 function explain(container,rows){
  const cards=container.querySelectorAll('.reco-card[data-record]');
  if(!cards.length)return;
  const find=explanationIndex(rows);
  const title={fr:'En commun avec',en:'Shared with',es:'En común con',de:'Gemeinsam mit',ja:'共通点','pt-BR':'Em comum com','zh-CN':'共同点'};
  const label=title[window.ALM_DESIGN?.language?.()]||title.en;
  for(const card of cards){
   const meta=card.querySelector('.reco-card-meta');
   if(!meta)continue;
   meta.querySelector('.dna-why')?.remove();
   let data;
   try{data=JSON.parse(card.dataset.record);}catch{continue;}
   const why=find(data);if(!why)continue;
   const name=window.ALM_TITLES?.title(why.a)||why.a.title;
   const genres=why.shared.map(g=>window.ALM_CONTENT_LANGUAGE?.genre(g)||g);
   const detail=node('small',label+' '+name+' ('+why.score+'/10) · '+genres.join(' · '),'dna-why');
   detail.setAttribute('data-no-i18n','');meta.append(detail);
  }
 }
 return {explore,render,explanationIndex,explain};
});
