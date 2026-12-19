(()=>{'use strict';
// Preserve all existing action nodes and handlers. Only their presentation changes.
const $=id=>document.getElementById(id);
let active=null,serial=0;
const label=()=>window.ALM_DESIGN?.t?.('cardOptions')||'Options';
function close(focus=false){
 const state=active;if(!state)return;active=null;
 const {menu,trigger}=state;state.observer?.disconnect();
 if(typeof menu.hidePopover==='function'){try{menu.hidePopover();}catch{}}
 menu.classList.remove('alm-options-open');trigger.setAttribute('aria-expanded','false');
 if(focus&&trigger.isConnected)trigger.focus({preventScroll:true});
}
function layoutMenu(menu){
 let pending=[];
 const flush=()=>{if(pending.length%2)pending.at(-1).classList.add('alm-options-wide');pending=[];};
 for(const item of menu.children){
  item.classList.remove('alm-options-wide');
  if(item.hidden||getComputedStyle(item).display==='none')continue;
  if(item.matches('.alm-source-trigger,[data-action="recommend"],[data-action="delete"]')){flush();item.classList.add('alm-options-wide');}
  else pending.push(item);
 }
 flush();
}
function place(menu,trigger){
 layoutMenu(menu);
 const r=trigger.getBoundingClientRect(),width=Math.max(0,Math.min(300,Math.max(220,r.width),window.innerWidth-24));
 const left=r.left+(r.width-width)/2;
 menu.style.width=width+'px';menu.style.left=Math.max(12,Math.min(left,window.innerWidth-width-12))+'px';
 const h=Math.min(menu.scrollHeight,Math.max(100,window.innerHeight-24)),below=window.innerHeight-r.bottom;
 menu.style.top=Math.max(12,below>=h+8?r.bottom+6:Math.min(r.top-h-6,window.innerHeight-h-12))+'px';
}
function open(menu,trigger){
 if(active?.menu===menu){close(true);return;}close();
 if(!menu.isConnected)return;active={menu,trigger};menu.classList.add('alm-options-open');
 trigger.setAttribute('aria-expanded','true');
 if(typeof menu.showPopover==='function'){try{menu.showPopover();}catch{close();return;}}
 place(menu,trigger);
 if(typeof MutationObserver==='function'){const observer=new MutationObserver(()=>{if(active?.menu===menu)place(menu,trigger);});observer.observe(menu,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});active.observer=observer;}
 menu.querySelector('button:not([disabled]):not([hidden]),a[href]')?.focus({preventScroll:true});
}
function decorate(){
 if(active&&!active.menu.isConnected)close();
 for(const menu of $('animeGrid')?.querySelectorAll('.card .actions')||[]){
  if(menu.classList.contains('alm-options-menu'))continue;
  const trigger=document.createElement('button');trigger.type='button';trigger.className='alm-card-options';trigger.setAttribute('data-no-i18n','');
  trigger.textContent=label()+' ▾';trigger.setAttribute('aria-expanded','false');
  menu.id=menu.id||'alm-card-options-'+(++serial);trigger.setAttribute('aria-controls',menu.id);
  menu.classList.add('alm-options-menu');menu.setAttribute('role','group');menu.setAttribute('aria-label',label());
  if(typeof menu.showPopover==='function')menu.setAttribute('popover','manual');
  menu.before(trigger);trigger.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();open(menu,trigger);});
  menu.addEventListener('click',event=>{if(event.target.closest('button,a[href]'))queueMicrotask(()=>{if(active?.menu===menu)close(false);});},true);
 }
}
document.addEventListener('pointerdown',event=>{if(active&&!active.menu.contains(event.target)&&!active.trigger.contains(event.target))close();},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active){event.preventDefault();event.stopPropagation();close(true);}},true);
document.addEventListener('scroll',event=>{if(active&&!active.menu.contains(event.target))close();},true);
window.addEventListener('resize',()=>close());
window.addEventListener('alm:view-changed',()=>close());
window.addEventListener('alm:library-rendered',decorate);
window.addEventListener('alm:language-changed',()=>{close();for(const b of document.querySelectorAll('.alm-card-options')){b.textContent=label()+' ▾';b.nextElementSibling?.setAttribute('aria-label',label());}});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',decorate,{once:true});else decorate();
window.ALM_CARD_OPTIONS={decorate,close};
})();
