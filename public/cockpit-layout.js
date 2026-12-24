'use strict';
(function(){
 const ids=['v220RecentRail','v220ResumeRail','v220SequelBlock'];
 const storageKey='alm.cockpit.layout.v1';
 function normalize(input){
  const valid=value=>Array.isArray(value)?[...new Set(value.filter(id=>ids.includes(id)))]:[];
  const order=valid(input?.order);
  return {order:[...order,...ids.filter(id=>!order.includes(id))],hidden:valid(input?.hidden),
   density:['compact','large'].includes(input?.density)?input.density:'standard'};
 }
 function move(input,id,delta){
  const state=normalize(input),order=state.order,index=order.indexOf(id);
  if(index>=0&&Math.abs(delta)===1&&order[index+delta]){
   [order[index],order[index+delta]]=[order[index+delta],order[index]];
  }
  return state;
 }
 if(typeof module==='object'&&module.exports){module.exports={normalize,move};return;}
 const copy={
  fr:['Personnaliser le Cockpit','Diffusions récentes','Reprendre le visionnage','Suites manquantes','Monter','Descendre','Taille des jaquettes','Petite','Standard','Grande','Rétablir la présentation','Toutes les rubriques sont masquées. Choisis celles à afficher.'],
  en:['Customize Cockpit','Recent episodes','Resume watching','Missing sequels','Move up','Move down','Cover size','Small','Standard','Large','Restore layout','All sections are hidden. Choose which ones to show.'],
  es:['Personalizar el panel','Episodios recientes','Seguir viendo','Secuelas pendientes','Subir','Bajar','Tamaño de portada','Pequeño','Normal','Grande','Restablecer vista','Todas las secciones están ocultas. Elige cuáles mostrar.'],
  de:['Cockpit anpassen','Neue Folgen','Weiterschauen','Fehlende Fortsetzungen','Nach oben','Nach unten','Covergröße','Klein','Standard','Groß','Ansicht zurücksetzen','Alle Bereiche sind ausgeblendet. Wähle die sichtbaren Bereiche aus.'],
  ja:['コックピットの設定','最近の放送','視聴を再開','未登録の続編','上へ','下へ','ポスターの大きさ','小','標準','大','初期配置に戻す','すべて非表示です。表示する項目を選んでください。'],
  'pt-BR':['Personalizar painel','Episódios recentes','Continuar assistindo','Continuações ausentes','Subir','Descer','Tamanho das capas','Pequeno','Padrão','Grande','Restaurar layout','Todas as seções estão ocultas. Escolha quais mostrar.'],
  'zh-CN':['自定义看板','最近播出','继续观看','未收藏的续作','上移','下移','封面大小','小','标准','大','恢复布局','所有栏目均已隐藏。请选择要显示的栏目。']
 };
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;return el;};
 function init(){
  const $=id=>document.getElementById(id),root=$('v220WatchRails'),design=window.ALM_DESIGN;
  if(!root||!ids.every(id=>$(id))||$('almCockpitLayout')||!design?.storage)return;
  let state=normalize();
  try{state=normalize(JSON.parse(design.storage.get(storageKey)));}catch{}
  const details=node('details'),caption=node('summary'),panel=node('div'),empty=node('p');
  details.id='almCockpitLayout';details.setAttribute('data-no-i18n','');
  empty.id='almCockpitEmpty';empty.setAttribute('role','status');
  details.append(caption,panel);root.before(details,empty);
  function apply(save){
   root.dataset.density=state.density;
   for(const id of state.order){
    const block=$(id);
    block.hidden=state.hidden.includes(id);
    root.append(block);
   }
   empty.hidden=state.hidden.length<ids.length;
   if(save)design.storage.set(storageKey,JSON.stringify(state));
  }
  function draw(){
   const t=copy[design.language()]||copy.en;
   caption.textContent=t[0];empty.textContent=t[11];panel.replaceChildren();
   state.order.forEach((id,index)=>{
    const row=node('div'),name=t[1+ids.indexOf(id)],label=node('label'),input=node('input');
    input.type='checkbox';input.checked=!state.hidden.includes(id);input.setAttribute('aria-controls',id);
    input.onchange=()=>{
     state.hidden=input.checked?state.hidden.filter(x=>x!==id):[...new Set([...state.hidden,id])];
     apply(true);
    };
    label.append(input,document.createTextNode(name));row.append(label);
    for(const delta of [-1,1]){
     const b=node('button',delta===-1?'↑':'↓');b.type='button';
     b.disabled=!state.order[index+delta];b.setAttribute('aria-label',t[delta===-1?4:5]+' · '+name);
     b.onclick=()=>{
      state=move(state,id,delta);apply(true);draw();
      const moved=panel.children[index+delta];
      const same=moved.children[delta===-1?1:2];
      (same.disabled?moved.querySelector('input'):same).focus();
     };
     row.append(b);
    }
    panel.append(row);
   });
   const label=node('label',t[6]),density=node('select');
   ['compact','standard','large'].forEach((value,i)=>{
    const option=node('option',t[7+i]);option.value=value;density.append(option);
   });
   density.value=state.density;density.onchange=()=>{state.density=density.value;apply(true);};
   label.append(density);
   const reset=node('button',t[10]);reset.type='button';
   reset.onclick=()=>{state=normalize();apply(true);draw();caption.focus();};
   panel.append(label,reset);
  }
  apply(false);draw();window.addEventListener('alm:language-changed',draw);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
