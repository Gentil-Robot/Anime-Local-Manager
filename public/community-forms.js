(() => {
 'use strict';const t=window.ALM_COMMUNITY_T,e=window.ALM_DESIGN.escape,S=window.ALM_COMMUNITY_SECURITY;
 let script,configuration;
 async function config(){if(configuration?.captchaSiteKey)return configuration;if(window.ALM_COMMUNITY_WEB){const r=await fetch('/community-config.json',{cache:'no-store'});if(!r.ok)throw Error('ALM_NETWORK');configuration=await r.json();}else{const r=await fetch('/api/community/public-config');if(!r.ok)throw Error('ALM_NETWORK');configuration=await r.json();}if(configuration.publicEndpoint&&!configuration.captchaSiteKey){const r=await fetch(configuration.publicEndpoint+'/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(r.ok)configuration={...configuration,...await r.json()};}return configuration;}
 async function mount(container,key,action='auth',onState=()=>{}){
  let token='',widget,active=true;
  if(!key){container.textContent=t('captchaError');throw Error('ALM_CAPTCHA_REQUIRED');}
  if(!script)script=new Promise((resolve,reject)=>{
   const s=document.createElement('script');
   s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;
   const failed=()=>{clearTimeout(timer);s.remove();reject(Error('ALM_NETWORK'));};
   const timer=setTimeout(failed,15000);
   s.onload=()=>{clearTimeout(timer);if(window.turnstile?.render)resolve();else failed();};
   s.onerror=failed;document.head.append(s);
  }).catch(error=>{script=undefined;throw error;});
  await script;
  if(!container.isConnected)throw Error('ALM_CAPTCHA_REQUIRED');
  function change(state,value='',code=''){
   if(!active)return;
   token=value;
   if(state==='error')container.setAttribute('aria-label',t('captchaError'));
   else container.removeAttribute('aria-label');
   onState(state,/^\d{6}$/.test(String(code))?String(code):'');
  }
  widget=window.turnstile.render(container,{
   sitekey:key,action,language:({'pt-BR':'pt','zh-CN':'zh-CN'}[window.ALM_DESIGN.language()]||window.ALM_DESIGN.language()),
   callback:value=>change('ready',value),
   'expired-callback':()=>change('expired'),
   'timeout-callback':()=>change('expired'),
   'error-callback':code=>{change('error','',code);return true;}
  });
  return {
   token(){if(!token)throw Error('ALM_CAPTCHA_REQUIRED');return token;},
   reset(){if(active){change('pending');window.turnstile.reset(widget);}},
   destroy(){if(active){active=false;token='';window.turnstile.remove(widget);}}
  };
 }
 const categories=['problem','idea','question','collaboration','privacyRequest','other'];
 async function submit(body){const c=await config();if(!/^https:\/\/duzwwoyqproxpytmfzdx\.supabase\.co\/functions\/v1\/alm-public$/.test(c.publicEndpoint||''))throw Error('ALM_COMMUNITY_NOT_READY');let r;try{r=await fetch(c.publicEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});}catch{throw Error('ALM_NETWORK');}const data=await r.json();if(!r.ok||!data.ok){const error=Error(data.code||'error');error.retryAfter=r.headers?.get('Retry-After');throw error;}return data;}
 async function open(type='contact',category='question',options={}){
 const diagnostic=options.diagnostic&&window.ALM_SUPPORT?window.ALM_SUPPORT.normalize(options.diagnostic):null;
 let dialog=document.getElementById('almPublicDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='almPublicDialog';dialog.className='comm-dialog';dialog.setAttribute('data-no-i18n','');document.body.append(dialog);}const news=type==='newsletter';
 dialog.innerHTML=`<form><h2>${e(t(news?'newsletter':'contact'))}</h2><p class="comm-help">${e(t(news?'newsletterHint':'contactHint'))}</p>${news?'':`<p class="comm-help">${e(t('contactLimits'))}</p><label>${e(t('category'))}<select name="category">${categories.map(k=>`<option value="${k}" ${category===k?'selected':''}>${e(t(k))}</option>`).join('')}</select></label>`}<label>${e(t('email'))}<input type="email" name="email" required maxlength="254" autocomplete="email"></label>${news?'':`<label>${e(t('message'))}<textarea name="message" required minlength="20" maxlength="4000" rows="6"></textarea></label>`}${diagnostic?`<label class="comm-check"><input type="checkbox" name="attach_diagnostic" checked><span>${e(t('attachDiagnostic'))}</span></label><p class="comm-help">${e(t('diagnosticPrivacy'))}</p><details><summary>${e(t('previewDiagnostic'))}</summary><textarea class="comm-diagnostic-preview" readonly rows="10" aria-label="${e(t('previewDiagnostic'))}">${e(JSON.stringify(diagnostic,null,2))}</textarea></details>`:''}<label class="comm-check"><input type="checkbox" name="consent" required><span>${e(t(news?'newsletterConsent':'contactConsent'))}</span></label><p class="comm-help"><a href="/privacy-policy.html" target="_blank" rel="noopener noreferrer">${e(t('privacyPolicy'))}</a></p><div class="alm-honeypot" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div><div class="alm-captcha"></div><p class="comm-status" role="status"></p><div class="comm-actions comm-dialog-footer"><button type="submit">${e(t(news?'subscribe':'send'))}</button><button type="button" data-close>${e(t('close'))}</button></div></form>`;
 dialog.innerHTML='<div class="comm-dialog-scroll">'+dialog.innerHTML+'</div>';dialog.showModal();window.ALM_SCROLL_PROGRESS?.mount();const form=dialog.querySelector('form'),status=form.querySelector('[role=status]'),button=form.querySelector('[type=submit]');let captcha,diagnosticSupported=true,requestId=crypto.randomUUID();button.disabled=true;dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>{captcha?.destroy();form.reset();};
 try{const c=await config();if(diagnostic){try{const r=await fetch(c.publicEndpoint+'/config',{cache:'no-store',signal:AbortSignal.timeout(6000)});const capability=r.ok?await r.json():{};diagnosticSupported=capability.diagnosticVersion===1&&(diagnostic.sectionsVersion!==2||capability.diagnosticSectionsVersion>=2);}catch{diagnosticSupported=false;}if(!diagnosticSupported)status.textContent=t('diagnosticServicePending');}captcha=await mount(form.querySelector('.alm-captcha'),c.captchaSiteKey,type);button.disabled=!!diagnostic&&!diagnosticSupported;form.elements.attach_diagnostic?.addEventListener('change',()=>{button.disabled=!captcha||form.elements.attach_diagnostic.checked&&!diagnosticSupported;status.textContent=button.disabled?t('diagnosticServicePending'):'';});}catch(error){status.textContent=window.ALM_COMMUNITY_ERROR(error);}
 form.onsubmit=async ev=>{ev.preventDefault();button.disabled=true;try{const data=new FormData(form);if(diagnostic&&data.has('attach_diagnostic')&&!diagnosticSupported)throw Error('ALM_DIAGNOSTIC_UNAVAILABLE');await submit({requestId,action:type,email:String(data.get('email')).trim().toLowerCase(),category:data.get('category'),message:data.get('message'),consent:data.has('consent'),website:data.get('website'),captchaToken:captcha.token(),locale:window.ALM_DESIGN.language(),...(diagnostic&&data.has('attach_diagnostic')?{diagnostic}:{})});requestId=crypto.randomUUID();status.textContent=t(news?'newsletterPending':'contactSent');form.querySelector('input[name=email]').value='';if(form.elements.message)form.elements.message.value='';}catch(error){status.textContent=window.ALM_COMMUNITY_ERROR(error);}finally{captcha?.reset();button.disabled=!!diagnostic&&form.elements.attach_diagnostic?.checked&&!diagnosticSupported;}};
 }
 window.ALM_CAPTCHA={mount,config};window.ALM_PUBLIC_FORMS={open,submit};
 document.addEventListener('click',event=>{const b=event.target.closest('[data-alm-form]');if(b){event.preventDefault();open(b.dataset.almForm,b.dataset.category||'question').catch(()=>{});}});
 window.addEventListener('DOMContentLoaded',()=>{const panel=document.getElementById('newsletterAction');if(!panel)return;const query=new URLSearchParams(location.hash.slice(1)||location.search),token=query.get('token'),action=query.get('action');history.replaceState(null,'',location.pathname);if(!token||!['confirm','unsubscribe'].includes(action)){panel.textContent=t('expiredLink');return;}const button=document.createElement('button'),status=document.createElement('p');status.setAttribute('role','status');button.type='button';button.textContent=t(action==='confirm'?'newsletterConfirm':'unsubscribe');panel.replaceChildren(button,status);button.onclick=async()=>{button.disabled=true;try{await submit({action:'newsletter-'+action,token});status.textContent=t(action==='confirm'?'newsletterConfirmed':'unsubscribed');button.remove();}catch(error){status.textContent=window.ALM_COMMUNITY_ERROR(error);button.disabled=false;}};});
})();
