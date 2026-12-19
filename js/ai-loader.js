/* Natura Vida V9 — puente liviano del Asistente IA. */
(() => {
  'use strict';
  const AI_ASSET_VERSION_V9 = (() => {
    try {
      const uri = document.currentScript?.src || document.querySelector('script[src*="ai-loader.js"]')?.src;
      return uri ? new URL(uri, location.href).searchParams.get('v') || '13.1.0' : '13.1.0';
    } catch (_) { return '13.1.0'; }
  })();
  let loading=null;
  function adminAllowed(){ try{return !!(window.requireAuth && requireAuth() && window.isAdmin&&isAdmin() && !window.AppState?.session?.pendingApproval && !window.AppState?.session?.sessionDegraded && window.AppState?.session?.statusCanonical === "activo");}catch(_){return false;} }
  function loadAI(){
    if(window.renderAIAssistantV9)return Promise.resolve(window.__nvAiV9||true);
    if(loading)return loading;
    loading=new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src='js/ai-assistant.js?v='+encodeURIComponent(AI_ASSET_VERSION_V9);
      s.async=true;
      const timer=setTimeout(()=>{s.remove();reject(new Error('Tiempo de carga agotado'));},12000);
      s.onload=()=>{clearTimeout(timer);window.renderAIAssistantV9?resolve(window.__nvAiV9||true):reject(new Error('IA no inicializada'));};
      s.onerror=()=>{clearTimeout(timer);s.remove();reject(new Error('No se pudo cargar IA'));};
      document.head.appendChild(s);
    }).catch(error=>{loading=null;throw error;});
    return loading;
  }
  async function openAI(){
    if(!adminAllowed())return;
    try{
      await loadAI();
      if(!adminAllowed())return;
      if(window.openAIAssistantChatV131){await window.openAIAssistantChatV131();return;}
      window.openAIAssistantSheetV9?.();
      const panel=document.getElementById('nvAiOverlay');
      const input=panel?.querySelector('#nvAiQuickInputV8211');
      if(input){
        input.placeholder='Escribe tu consulta…';
        input.setAttribute('aria-label','Escribe tu consulta');
        input.focus({preventScroll:true});
      }
    }
    catch(_){window.showToast?.('No se pudo cargar el Asistente IA. Revisa tu conexión.','error');}
  }
  const headerFace = '<svg width="29" height="27" viewBox="0 0 34 32" aria-hidden="true" focusable="false"><g class="nvAiCloudFloat"><path d="M9.3 25a6.25 6.25 0 0 1-.4-12.5 8.5 8.5 0 0 1 15.6-.9A6.7 6.7 0 0 1 24 25Z" fill="#eaffec" stroke="#246847" stroke-linejoin="round" stroke-width="1.6"/><circle class="nvAiCloudEye" cx="13.2" cy="17.6" r="1.25" fill="#195939"/><circle class="nvAiCloudEye" cx="21.1" cy="17.6" r="1.25" fill="#195939"/><path d="M14.6 21q2.45 2.15 4.9 0" fill="none" stroke="#195939" stroke-width="1.35" stroke-linecap="round"/></g></svg>';
  function installHeaderStyle(){
    if(document.getElementById('nvAiHeaderStyle'))return;
    const style=document.createElement('style');style.id='nvAiHeaderStyle';
    style.textContent='.nvAiHeaderButton{box-sizing:border-box;position:fixed;z-index:45;right:max(12px,calc((100vw - 520px)/2 + 12px));bottom:calc(86px + env(safe-area-inset-bottom,0px));display:grid;place-items:center;width:54px;height:54px;padding:2px 2px 10px;border:1px solid #b5dcc0;border-radius:18px;background:linear-gradient(145deg,#f6fff6,#d7f2dc);color:#164a30;box-shadow:0 4px 16px #073d2842;cursor:pointer}.nvAiHeaderButton:hover{background:#eefced}.nvAiHeaderButton:focus-visible{outline:2px solid #246847;outline-offset:2px}.nvAiHeaderButton span{position:absolute;bottom:4px;font:800 9px/1 system-ui,sans-serif;color:#164a30}body:has(#cartBar:not(.hidden)) .nvAiHeaderButton{bottom:calc(158px + env(safe-area-inset-bottom,0px))}body:has(.overlay,.nvAiOverlay,.v801MapFullscreen,dialog[open]) .nvAiHeaderButton{display:none}.nvAiCloudFloat{animation:nvAiCloudBreathe 7.2s ease-in-out infinite}.nvAiCloudEye{transform-box:fill-box;transform-origin:center;animation:nvAiCloudBlink 6.3s ease-in-out infinite}@keyframes nvAiCloudBreathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.3px)}}@keyframes nvAiCloudBlink{0%,43%,49%,100%{transform:scaleY(1)}45%,47%{transform:scaleY(.12)}}@media(prefers-reduced-motion:reduce){.nvAiCloudFloat,.nvAiCloudEye{animation:none}}';
    document.head.appendChild(style);
  }
  function ensureFloatingLauncher(){
    let button=document.getElementById('nvAiHeaderButton');
    const blocked=window.NATURA_INLINE_AI_NAV===false||!adminAllowed()||String(window.AppState?.currentTab||'')==='asistente-ia'||document.querySelector('.loginShell');
    if(blocked){button?.remove();return;}
    if(!button){
      installHeaderStyle();
      button=document.createElement('button');button.id='nvAiHeaderButton';button.className='nvAiHeaderButton';button.type='button';
      button.innerHTML=headerFace+'<span aria-hidden="true">IA</span>';
      button.setAttribute('aria-haspopup','dialog');
      button.onclick=openAI;
      document.body.append(button);
    }
    const label=window.NATURA_ONLINE_CONFIG?.externalAIEnabled===true?'Abrir asistente Natura':'Abrir asistente Natura (modo local)';
    button.setAttribute('aria-label',label);button.title=label;
  }
  function ensureFab(){
    ensureFloatingLauncher();
    let fab=document.getElementById('nvAiFab');
    const blocked=window.NATURA_INLINE_AI_NAV!==false||!adminAllowed()||String(window.AppState?.currentTab||'')==='asistente-ia'||document.querySelector('.loginShell');
    if(blocked){fab?.remove();return;}
    if(fab)return;
    fab=document.createElement('button');fab.id='nvAiFab';fab.className='nvAiFab';fab.type='button';
    fab.innerHTML='<span class="nvAiFabFace" aria-hidden="true">✦</span><span class="nvAiFabBadge">IA</span>';
    fab.setAttribute('aria-label','Abrir Asistente IA');fab.onclick=openAI;document.body.appendChild(fab);
  }
  window.ensureAIAssistantModuleV9=loadAI;
  window.refreshAIFabBridgeV9=ensureFab;
  function initBridge(){
    const main=document.getElementById('mainArea');
    if(main&&typeof MutationObserver==='function')new MutationObserver(ensureFab).observe(main,{childList:true});
    ensureFab();
  }
  window.addEventListener('nv:ai-route-changed',ensureFab);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initBridge,{once:true});
  else initBridge();
})();
