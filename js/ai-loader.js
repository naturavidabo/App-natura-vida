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
    try{await loadAI();window.openAIAssistantSheetV9?.();}
    catch(_){window.showToast?.('No se pudo cargar el Asistente IA. Revisa tu conexión.','error');}
  }
  function ensureFab(){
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
  window.addEventListener('nv:ai-route-changed',ensureFab);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(ensureFab,250));
  else setTimeout(ensureFab,250);
})();