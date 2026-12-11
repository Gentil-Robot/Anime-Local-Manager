'use strict';
// Separate BFF preview entry; the production build never imports this file.
const {createBrowserAuthTransport}=require('./browser-auth-transport.cjs');
const {createWebApi}=require('./web-api.cjs');
const w=window,d=document,M=w.ALM_COMMUNITY_MODEL,S=w.ALM_COMMUNITY_SECURITY;
w.ALM_COMMUNITY_WEB=true;
const fragment=new URLSearchParams(w.location.hash.slice(1)),query=new URLSearchParams(w.location.search);
const callback=fragment.has('alm_token')||fragment.has('access_token')||fragment.has('refresh_token')||fragment.has('error')||query.has('code')||query.has('error');
let link=null;
if(callback){
 const hash=fragment.get('alm_token'),type=fragment.get('type');
 if(typeof hash==='string'&&/^[A-Za-z0-9_-]{20,256}$/.test(hash)&&fragment.getAll('alm_token').length===1&&fragment.getAll('type').length===1&&!fragment.has('access_token')&&!fragment.has('refresh_token')&&!fragment.has('error')&&!query.has('error')&&!query.has('code')&&
    ((type==='confirmation'&&w.location.pathname==='/confirmation.html')||(type==='recovery'&&w.location.pathname==='/compte.html')))link={hash,type};
 // Strip credentials before configuration fetch, other requests or rendering.
 w.history.replaceState(null,'',w.location.pathname);
}
function removeLegacy(config){
 const base='sb-'+new URL(config.url).hostname.split('.')[0]+'-auth-token';
 for(const key of ['localStorage','sessionStorage']){
  try{const store=w[key],names=[];for(let i=0;i<store.length;i++)names.push(store.key(i));
   for(const name of names)if(name===base||name?.startsWith(base+'-'))store.removeItem(name);
  }catch{}
 }
}
const ready=w.fetch('/community-config.json',{cache:'no-store',credentials:'same-origin',redirect:'error'}).then(async response=>{
 if(!response.ok)throw Error('ALM_BFF_UNAVAILABLE');
 const config=await response.json();removeLegacy(config);
 return createWebApi({transport:createBrowserAuthTransport({locks:w.navigator.locks,fetchImpl:w.fetch.bind(w)}),model:M,config});
});
ready.catch(()=>{});
const labels={
 fr:['Confirmer mon adresse','Vérifier le lien de récupération','Me reconnecter'],
 en:['Confirm my email','Verify recovery link','Sign in again'],
 es:['Confirmar mi correo','Verificar enlace de recuperación','Volver a iniciar sesión'],
 de:['E-Mail bestätigen','Wiederherstellungslink prüfen','Erneut anmelden'],
 ja:['メールアドレスを確認','復旧リンクを確認','再ログイン'],
 'pt-BR':['Confirmar meu e-mail','Verificar link de recuperação','Entrar novamente'],
 'zh-CN':['确认我的邮箱','验证恢复链接','重新登录']
};
const t=key=>w.ALM_COMMUNITY_T?.(key)||key;
const local=i=>(labels[w.ALM_DESIGN?.language?.()]||labels.en)[i];
const panel=()=>d.getElementById('webActivation');
function isolate(){for(const id of ['webLanding','communityPage']){const el=d.getElementById(id);if(el)el.hidden=true;}}
function message(key){const el=panel();if(el){el.hidden=false;el.replaceChildren(d.createTextNode(t(key)));}}
function button(text,action){
 const el=panel();if(!el)return;
 const b=d.createElement('button');b.type='button';b.className='primary';b.textContent=text;
 b.onclick=async()=>{b.disabled=true;try{await action();}catch{message('expiredLink');}};
 el.append(d.createTextNode(' '),b);
}
function showReset(){
 message('sessionExpired');
 button(local(2),async()=>{await (await ready).reset();w.location.reload();});
}
w.ALM_COMMUNITY_API=async(...args)=>{
 try{return await (await ready).api(...args);}
 catch(error){if(args[0]==='status'&&error.message==='ALM_BFF_SESSION_UNAVAILABLE')showReset();throw error;}
};
function showRecovery(){
 isolate();const a=panel(),p=d.getElementById('webRecovery');
 if(a)a.hidden=true;if(p)p.hidden=false;d.body.classList.add('alm-recovery-mode');
}
function expired(){isolate();message('expiredLink');}
w.addEventListener('DOMContentLoaded',async()=>{
 const form=d.getElementById('webRecoveryForm'),status=d.getElementById('webRecoveryStatus');
 if(form)form.onsubmit=async ev=>{
  ev.preventDefault();const submit=form.querySelector('button[type=submit]');
  if(submit?.disabled)return;if(submit)submit.disabled=true;
  const data=new w.FormData(form),password=data.get('password');
  try{
   if(password!==data.get('confirm_password'))throw Error('ALM_PASSWORD_MISMATCH');
   if(!S.password(password))throw Error('ALM_PASSWORD_WEAK');
   const api=await ready,current=await api.recoveryStatus();
   if(!current.recovery)throw Error('SESSION_EXPIRED');
   const protection=await api.api('mfa');
   if(protection.required&&!await w.ALM_COMMUNITY_MFA.challenge(protection))throw Error('MFA_REQUIRED');
   const result=await api.finishRecovery(password);
   form.reset();
   if(result.passwordChanged!==true||result.providerRevoked!==true)throw Error('SESSION_EXPIRED');
   form.classList.add('is-complete');if(status)status.textContent=t('resetDone');
  }catch(error){if(status)status.textContent=w.ALM_COMMUNITY_ERROR?.(error)||t('error');if(submit)submit.disabled=false;}
 };
 if(callback){
  isolate();
  if(!link){expired();return;}
  message('confirm');
  button(local(link.type==='confirmation'?0:1),async()=>{
   const value=link;link=null;if(!value)throw Error('SESSION_EXPIRED');
   const api=await ready;
   if(value.type==='confirmation'){const result=await api.confirm(value.hash);if(!result.confirmed||!result.loginRequired)throw Error('SESSION_EXPIRED');message('activationSuccess');}
   else{const result=await api.recover(value.hash);if(!result.recovery)throw Error('SESSION_EXPIRED');showRecovery();}
  });
 }else if(w.location.pathname==='/confirmation.html')expired();
 else if(w.location.pathname==='/compte.html'){
  try{if((await (await ready).recoveryStatus()).recovery)showRecovery();}catch{}
 }
});
