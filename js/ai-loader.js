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
  function cloudFace(size=34){
    return `<svg width="${size}" height="${size}" viewBox="0 0 44 44" aria-hidden="true" focusable="false"><g class="nvAiCloudFloat">
    <path d="M11 32c-5 0-8-3-8-7.1 0-4 3-7 7-7.3C10.2 11 14.6 7 20 7c4.6 0 8.4 2.7 10 6.8 5.7-.7 11 3.1 11 8.7 0 5.3-3.5 9.5-9.4 9.5z" fill="#f5fff0" stroke="#246847" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M13 14q1.5-3.5 6-4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse class="nvAiCloudEye" cx="16" cy="21" rx="1.9" ry="2.2" fill="#183f2e"/><ellipse class="nvAiCloudEye" cx="28" cy="21" rx="1.9" ry="2.2" fill="#183f2e"/>
    <circle cx="10.7" cy="25.1" r="2.1" fill="#f7c2a8"/><circle cx="33.3" cy="25.1" r="2.1" fill="#f7c2a8"/>
    <path d="M18.6 25.1q3.4 3.8 6.8 0" fill="none" stroke="#1f573a" stroke-width="1.65" stroke-linecap="round"/>
    <path class="nvAiCloudSpark" d="M36 5v8m-4-4h8" fill="none" stroke="#a06a25" stroke-width="1.4" stroke-linecap="round"/>
    </g></svg>`;
  }
  window.nvAiCloudFaceV131=cloudFace;
  function installHeaderStyle(){
    if(document.getElementById('nvAiHeaderStyle'))return;
    const style=document.createElement('style');style.id='nvAiHeaderStyle';
    style.textContent='.nvAiHeaderButton{box-sizing:border-box;position:fixed;z-index:45;right:max(12px,calc((100vw - 520px)/2 + 12px));bottom:calc(86px + env(safe-area-inset-bottom,0px));display:grid;place-items:center;width:54px;height:54px;padding:2px 2px 10px;border:1px solid #b5dcc0;border-radius:18px;background:linear-gradient(145deg,#f6fff6,#d7f2dc);color:#164a30;box-shadow:0 4px 16px #073d2842;cursor:pointer}.nvAiHeaderButton:hover{background:#eefced}.nvAiHeaderButton:focus-visible{outline:2px solid #246847;outline-offset:2px}.nvAiHeaderButton span{position:absolute;bottom:4px;font:800 9px/1 system-ui,sans-serif;color:#164a30}body:has(#cartBar:not(.hidden)) .nvAiHeaderButton{bottom:calc(158px + env(safe-area-inset-bottom,0px))}body:has(.overlay,.nvAiOverlay,.v801MapFullscreen,dialog[open]) .nvAiHeaderButton{display:none}.nvAiCloudFloat{animation:nvAiCloudBreathe 7.2s ease-in-out infinite}.nvAiCloudEye{transform-box:fill-box;transform-origin:center;animation:nvAiCloudBlink 6.3s ease-in-out infinite}@keyframes nvAiCloudBreathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.3px)}}@keyframes nvAiCloudBlink{0%,43%,49%,100%{transform:scaleY(1)}45%,47%{transform:scaleY(.12)}}.nvAiHeaderButton .nvAiCloudUnreadV131{top:-5px;right:-6px;bottom:auto;min-width:19px;height:19px;display:grid;place-items:center;box-sizing:border-box;padding:1px 4px;border:2px solid #fff;border-radius:20px;background:#9d3b30;color:#fff;font-size:10px}.nvAiHeaderButton .nvAiCloudUnreadV131[hidden]{display:none}.nvAiHeaderButton:not(.has-inbox) .nvAiCloudSpark{opacity:.28}.nvAiNewInboxV131 .nvAiCloudSpark{animation:nvAiNoticeV131 .62s ease-in-out 2;transform-box:fill-box;transform-origin:center}@keyframes nvAiNoticeV131{50%{transform:rotate(24deg) scale(1.25)}}@media(prefers-reduced-motion:reduce){.nvAiCloudFloat,.nvAiCloudEye,.nvAiNewInboxV131 .nvAiCloudSpark{animation:none}}';
    document.head.appendChild(style);
  }
  function ensureFloatingLauncher(){
    let button=document.getElementById('nvAiHeaderButton');
    const blocked=window.NATURA_INLINE_AI_NAV===false||!adminAllowed()||String(window.AppState?.currentTab||'')==='asistente-ia'||document.querySelector('.loginShell');
    if(blocked){button?.remove();return;}
    if(!button){
      installHeaderStyle();
      button=document.createElement('button');button.id='nvAiHeaderButton';button.className='nvAiHeaderButton';button.type='button';
      button.innerHTML=cloudFace()+'<span class="nvAiCloudTagV131" aria-hidden="true">IA</span><span class="nvAiCloudUnreadV131" aria-hidden="true" hidden></span>';
      button.setAttribute('aria-haspopup','dialog');
      button.onclick=openAI;
      document.body.append(button);
    }
    const label=window.NATURA_ONLINE_CONFIG?.externalAIEnabled===true?'Abrir asistente Natura':'Abrir asistente Natura (modo local)';
    const raw=window.getInboxUnreadForAssistantV131?.();
    const count=Number.isSafeInteger(raw)&&raw>0?raw:0;
    const badge=button.querySelector('.nvAiCloudUnreadV131');
    badge.hidden=!count;badge.textContent=count>99?'99+':count?String(count):'';
    button.classList.toggle('has-inbox',count>0);
    if(count>Number(button.dataset.unread||0)&&document.visibilityState==='visible'){
      button.classList.remove('nvAiNewInboxV131');
      requestAnimationFrame(()=>{if(button.isConnected&&button.classList.contains('has-inbox'))button.classList.add('nvAiNewInboxV131');});
    }else if(!count)button.classList.remove('nvAiNewInboxV131');
    button.dataset.unread=String(count);
    const description=count?label+'. '+count+(count===1?' mensaje sin leer':' mensajes sin leer'):label;
    button.setAttribute('aria-label',description);button.title=description;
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
  window.addEventListener('nv:inbox-unread',ensureFab);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initBridge,{once:true});
  else initBridge();
})();
