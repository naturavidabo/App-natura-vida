/* Natura Vida · installation assistant. Native consent is always browser-controlled. */
(()=>{
 'use strict';
 const key='nv.install.snooze.v1',delay=3*86400000,media=window.matchMedia('(display-mode: standalone)');
 const initialRecovery=/(?:[?#&])(?:type=recovery|access_token=|refresh_token=|token_hash=|code=)/i.test(location.href);
 const recoveryLink=()=>initialRecovery||/(?:[?#&])(?:type=recovery|access_token=|refresh_token=|token_hash=|code=)/i.test(location.href)||!!document.querySelector('.loginShell [type=password]');
 const canDisplay=()=>!recoveryLink()&&!document.querySelector('.nvAiChatFirstV131')&&!document.querySelector('dialog[open]');
 let deferred=null,installed=false,accepted=false,busy=false,ready=false,snoozeUntil=0,helpOpen=false;
 const standalone=()=>installed||media.matches||navigator.standalone===true||window.matchMedia('(display-mode: window-controls-overlay)').matches;
 const platform=()=>/iPad|iPhone|iPod/i.test(navigator.userAgent)||(/Mac/i.test(navigator.platform||'')&&navigator.maxTouchPoints>1)?'ios':/Android/i.test(navigator.userAgent)?'android':/Mac/i.test(navigator.platform||'')?'mac':'desktop';
 const inApp=()=>/FBAN|FBAV|Instagram|WhatsApp|Line\/|TikTok|; wv\)/i.test(navigator.userAgent);
 const get=id=>document.getElementById(id);
 function readSnooze(){try{snoozeUntil=Math.max(snoozeUntil,Number(localStorage.getItem(key))||0)}catch{}}
 function snooze(){snoozeUntil=Date.now()+delay;try{localStorage.setItem(key,String(snoozeUntil))}catch{}}
 function instructions(){
  if(inApp())return 'Abre el menú del navegador interno y elige Abrir en navegador. Puedes usar Chrome, Samsung Internet o Safari. Luego vuelve a tocar Instalar.';
  if(platform()==='ios')return 'Toca Compartir (cuadrado con flecha hacia arriba). Busca Añadir a pantalla de inicio y confirma. Si no aparece, abre este enlace en Safari.';
  if(platform()==='android')return 'Abre el menú ⋮ o ☰ de tu navegador y elige Instalar aplicación, Añadir a pantalla de inicio o Añadir página a → Pantalla de inicio. Confirma. Si no aparece, prueba Chrome.';
  if(platform()==='mac')return 'En Safari, abre Archivo → Añadir al Dock. En Chrome o Edge, busca el icono de instalación junto a la dirección o la opción Instalar en el menú.';
  return 'Busca el icono de instalación junto a la barra de direcciones o abre el menú del navegador y elige Instalar aplicación. Si no está disponible, prueba Chrome o Edge.';
 }
 function render(){
  if(!ready)return;
  const root=get('nvInstallBanner'),btn=get('nvInstallAction'),help=get('nvInstallHelp'),desc=get('nvInstallDesc');if(!root)return;
  root.hidden=standalone()||accepted||!canDisplay()||(!helpOpen&&Date.now()<snoozeUntil);
  btn.disabled=busy;btn.textContent=deferred?'Instalar ahora':'Cómo instalar';
  desc.textContent='Abre Natura Vida desde tu pantalla de inicio, sin buscar el enlace.';
  help.hidden=!helpOpen;help.textContent=instructions();
 }
 function show(){if(standalone()){window.showToast?.('Natura Vida ya está instalada.');return;}if(recoveryLink())return;accepted=false;helpOpen=true;render();get('nvInstallBanner')?.scrollIntoView({block:'start',behavior:'auto'});}
 async function install(){
  if(standalone()||busy||!canDisplay())return;
  if(!deferred){helpOpen=true;render();return;}
  const event=deferred;deferred=null;busy=true;render();
  try{
   // Called directly from the button click; no await before invoking prompt().
   await event.prompt();const choice=await event.userChoice;
   if(choice?.outcome==='accepted'){accepted=true;helpOpen=false;}
   else {snooze();helpOpen=false;}
  }catch{helpOpen=true;}
  finally{busy=false;render();}
 }
 function close(){snooze();helpOpen=false;render();}
 async function share(){
  const url=new URL('./',location.href);url.search='';url.hash='';
  const status=get('nvInstallShareStatus');
  try{
   if(typeof navigator.share==='function'){await navigator.share({title:'Natura Vida Bolivia',text:'Accede a tu espacio comercial',url:url.href});return;}
   if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url.href);if(status&&!get('nvInstallBanner')?.hidden)status.textContent='Enlace copiado.';else if(typeof window.toast==='function')window.toast('Enlace copiado');else window.alert('Enlace copiado.');return;}
  }catch(e){if(e?.name==='AbortError')return;}
  window.prompt('Copia este enlace para compartir la aplicación:',url.href);
 }
 function init(){
  if(ready)return;ready=true;readSnooze();
  get('nvInstallAction')?.addEventListener('click',install);
  get('nvInstallClose')?.addEventListener('click',close);
  get('nvInstallShare')?.addEventListener('click',share);
  render();
  window.addEventListener('nv:ai-route-changed',()=>requestAnimationFrame(render));
  window.addEventListener('nv:session-state',()=>requestAnimationFrame(render));
  document.addEventListener('visibilitychange',render);
 }
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferred=event;accepted=false;render();});
 window.addEventListener('appinstalled',()=>{deferred=null;installed=true;accepted=false;helpOpen=false;render();});
 if(media.addEventListener)media.addEventListener('change',render);else media.addListener?.(render);
 window.NVInstall={show,share,isInstalled:standalone};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
