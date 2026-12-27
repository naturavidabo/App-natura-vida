/* Natura Vida — Asistente Administrativo.
   Acceso exclusivo para administrador central. Ninguna acción se ejecuta automáticamente.
   Cálculos locales; el motor externo permanece en pausa en esta candidata. */
(function(){
  'use strict';

  const VERSION=window.NATURA_ONLINE_CONFIG?.version||'13.1.0';
  const MAX_ENTRIES=40;
  const MAX_ARCHIVES=12;
  const MAX_ACTION_HISTORY=40;
  const AI_FUNCTION_NAME='nv-ai-assistant';
  const ENGINE_TIMEOUT_MS=16000;
  const REQUEST_WATCHDOG_MS=22000;
  const ENGINE_HEALTH_TTL=5*60*1000;
  let lastNonAiTab='inicio';
  let assistantContext={tab:'inicio',label:'Negocio general'};
  let pendingQuestion='';
  let pendingRequestId='';
  let lastQuestionAt=0;
  let answerTimer=null;
  let fabPositionTimer=null;
  let activeSpeechV826=null;
  let activeSpeechButtonV826=null;
  let directorModeV830='auto';
  const externalEngineAllowed=()=>window.NATURA_ONLINE_CONFIG?.assistantReadOnly!==true&&window.NATURA_ONLINE_CONFIG?.externalAIEnabled===true;
  let engineState={mode:externalEngineAllowed()?'checking':'local',configured:false,migrationReady:false,responseVerified:false,model:'gemini-3.1-flash-lite',checkedAt:0,usage:null,message:externalEngineAllowed()?'Comprobando motor IA':'Modo local: sin motor externo conectado'};
  let engineHealthRequestV131=null, engineActorV131='';
  const CONTROL_TASKS_TABLE_V834='nv_ai_control_tasks';
  const CONTROL_STATE_TABLE_V834='nv_ai_control_state';
  let controlSyncTimerV834=null;
  let controlRealtimeChannelV834=null;
  let controlSyncStateV834={status:'local',message:'Control local',lastSyncAt:0,lastError:'',migrationReady:null};
  let controlReminderShownV834='';

  function adminAllowed(){
    try { return !!(window.requireAuth && requireAuth() && window.isAdmin && isAdmin() && !window.AppState?.session?.pendingApproval && !window.AppState?.session?.sessionDegraded && window.AppState?.session?.statusCanonical === "activo"); }
    catch(_) { return false; }
  }
  function userKey(){
    const s=window.AppState?.session||{};
    return String(s.onlineUserId||s.userId||s.email||'central-admin').replace(/[^a-zA-Z0-9_-]/g,'_');
  }
  function syncEngineActorV131(){
    const actor=adminAllowed()?userKey():'';
    if(actor===engineActorV131)return;
    engineActorV131=actor;engineHealthRequestV131=null;
    engineState={mode:externalEngineAllowed()?'checking':'local',configured:false,migrationReady:false,responseVerified:false,model:'gemini-3.1-flash-lite',checkedAt:0,usage:null,message:externalEngineAllowed()?'Comprobando motor IA':'Modo local: sin motor externo conectado'};
  }
  function historyKey(){ return `nv_ai_conversation_v812_${userKey()}`; }
  function archiveKey(){ return `nv_ai_archives_v824_${userKey()}`; }
  function dashboardKey(){ return `nv_ai_dashboard_collapsed_v824_${userKey()}`; }
  function actionHistoryKey(){ return `nv_ai_action_history_v822_${userKey()}`; }
  function composerDraftKey(){ return `nv_ai_composer_draft_v824_${userKey()}`; }
  function directorModeKeyV830(){ return `nv_ai_director_mode_v830_${userKey()}`; }
  function controlTasksKeyV832(){ return `nv_ai_control_tasks_v832_${userKey()}`; }
  function controlAlertStateKeyV832(){ return `nv_ai_control_alert_state_v832_${userKey()}`; }
  function contextScopeV134(){const s=window.AppState?.session;const url=window.NATURA_ONLINE_CONFIG?.supabaseUrl;return adminAllowed()&&s?.onlineUserId&&url?url+':'+String(s.onlineUserId):'';}
  function dailySummaryKeyV832(){ return `nv_ai_daily_summary_v832_${userKey()}`; }
  function weeklySummaryKeyV835(){ return `nv_ai_weekly_summary_v835_${userKey()}`; }
  function proactiveStateKeyV835(){ return `nv_ai_proactive_state_v835_${userKey()}`; }
  function readDirectorModeV830(){ try{const v=localStorage.getItem(directorModeKeyV830());return ['auto','operate','analyze'].includes(v)?v:'auto';}catch(_){return'auto';} }
  function setDirectorModeV830(value){ directorModeV830=['auto','operate','analyze'].includes(value)?value:'auto'; try{localStorage.setItem(directorModeKeyV830(),directorModeV830);}catch(_){} updateDirectorModeUIV830(); }
  function isOperationalCommandV830(value){ const q=normalizedName(value); if(isSalesOpsV11(value))return true; if(/^(cuanto|cuantos|cuantas|cual|cuales|como|por que|que)\b|\b(analiza|compara|explica|muestrame un resumen|estadisticas)\b/.test(q.replace(/^¿/,'')))return false; return /(vende|venta|vender|cotiza|cotizacion|cotización|recibo|pago|pag[oó]|cuota|plan de pago|rendicion|rendición|registra|prepara|elabora|genera|hazme|descuento|rebaja|precio final|promocion|promoción|producir|produccion|producción|orden de produccion|tarea|recordatorio|seguimiento)/.test(q); }
  function effectiveDirectorModeV830(question){ return directorModeV830==='auto'?(isOperationalCommandV830(question)?'operate':'analyze'):directorModeV830; }
  function updateDirectorModeUIV830(){ document.querySelectorAll('[data-ai-mode-v830]').forEach(b=>{const active=b.dataset.aiModeV830===directorModeV830;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}); const label=document.getElementById('nvAiModeLabelV830'); if(label)label.textContent=directorModeV830==='operate'?'Preparar operación':directorModeV830==='analyze'?'Analizar negocio':'Automático'; }
  function readComposerDraft(){ try{return String(localStorage.getItem(composerDraftKey())||'').slice(0,1200);}catch(_){return'';} }
  function saveComposerDraft(value){ try{const v=String(value||'').slice(0,1200);if(v)localStorage.setItem(composerDraftKey(),v);else localStorage.removeItem(composerDraftKey());}catch(_){} }
  function clearComposerDraft(){ try{localStorage.removeItem(composerDraftKey());}catch(_){} }
  function esc(v){
    return window.escapeHtml ? escapeHtml(String(v??'')) : String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  }
  function money(v){ return window.fmtMoney ? fmtMoney(Number(v)||0) : `Bs ${(Number(v)||0).toFixed(2)}`; }
  function uid(){ return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`; }
  function clampText(v,max=300){ return String(v??'').replace(/\s+/g,' ').trim().slice(0,max); }
  function safeHtml(v){ return esc(v).replace(/\n/g,'<br>'); }
  function geminiIntentAllowedV1322(){ return window.NATURA_ONLINE_CONFIG?.agentGeminiIntentEnabled===true&&adminAllowed(); }
  function engineLabel(mode=engineState.mode){
    if(mode==='external')return engineState.responseVerified?'Motor conectado':'Motor por verificar';
    if(mode==='checking')return 'Comprobando motor';
    if(mode==='unavailable')return 'Motor no disponible';
    if(!geminiIntentAllowedV1322())return 'Modo local · Sin motor externo';
    const now=Date.now();
    const verified=readConversation().some(entry=>entry.role==='assistant'&&now-entry.at>=0&&now-entry.at<86400000&&String(entry.response?.diagnostic||'').startsWith('Interpretado por Gemini:'));
    return verified?'Gemini conectado · Motor local':'Gemini por verificar · Motor local';
  }
  function engineClass(mode=engineState.mode){ return mode==='external'?(engineState.responseVerified?'online':'checking'):mode==='checking'?'checking':mode==='unavailable'?'warning':'local'; }
  function getSupabaseForAI(){ try { return window.getSupabaseClient ? getSupabaseClient() : null; } catch(_) { return null; } }
  function withTimeout(promise,ms=ENGINE_TIMEOUT_MS){
    let timer;
    return Promise.race([
      Promise.resolve(promise).finally(()=>clearTimeout(timer)),
      new Promise((_,reject)=>{ timer=setTimeout(()=>reject(new Error('El motor IA tardó demasiado en responder.')),ms); })
    ]);
  }
  function botSvg(extraClass=''){
    if(window.nvAiCloudFaceV131&&extraClass!=='is-fab')return window.nvAiCloudFaceV131(extraClass==='mini'?28:44);
    const suffix=extraClass?` ${extraClass}`:'';
    return `<svg class="nvAiBotSvg${suffix}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle class="nvAiBotHalo" cx="32" cy="32" r="29"/><circle class="nvAiBotHaloInner" cx="32" cy="32" r="24"/>
      <path class="nvAiBotAntenna" d="M32 8v8"/><circle class="nvAiBotAntennaTip" cx="32" cy="7" r="3.4"/>
      <path class="nvAiBotEar" d="M14 27H9v11h5M50 27h5v11h-5"/>
      <rect class="nvAiBotHead" x="13" y="17" width="38" height="33" rx="13"/><rect class="nvAiBotScreen" x="18" y="23" width="28" height="18" rx="9"/>
      <circle class="nvAiBotEye leftEye" cx="26" cy="32" r="2.7"/><circle class="nvAiBotEye rightEye" cx="38" cy="32" r="2.7"/>
      <path class="nvAiBotSmile" d="M27 37c3.2 2.1 6.8 2.1 10 0"/><path class="nvAiBotBase" d="M23 51h18"/>
      <path class="nvAiBotSpark" d="M50 12l1.5 3.5L55 17l-3.5 1.5L50 22l-1.5-3.5L45 17l3.5-1.5z"/>
    </svg>`;
  }

  function currentContext(){
    const tab=String(window.AppState?.currentTab||'inicio');
    const account=window.__nv820ActiveAccountContext;
    if(tab==='estado-cuenta'&&account?.clientId) return {tab,label:`Estado de cuenta: ${account.name||'Cliente'}`,clientId:String(account.clientId)};
    const map={inicio:'Negocio general',vender:'Venta actual',clientes:'Clientes',inventario:'Inventario',territorio:'Territorio','por-cobrar':'Cobranzas','estado-cuenta':'Estado de cuenta','reglas-comerciales':'Reglas comerciales',produccion:'Producción',egresos:'Finanzas',historial:'Historial de ventas','centro-comercial':'Centro comercial'};
    return {tab,label:map[tab]||'Negocio general'};
  }
  function focusedClientRecord(){
    const id=assistantContext?.clientId||window.__nv820ActiveAccountContext?.clientId;
    return id?(window.AppState?.clients||[]).find(c=>String(c.id)===String(id))||null:null;
  }
  function focusedAccountContext(){
    const raw=window.__nv820ActiveAccountContext;
    if(!raw?.clientId||String(raw.clientId)!==String(assistantContext?.clientId||raw.clientId)) return null;
    return raw;
  }
  function dataset(){
    const s=window.AppState||{};
    return {sales:s.sales||[],historicalReceivables:s.historicalReceivables||[],clients:s.clients||[],products:s.products||[],expenses:s.expenses||[],payments:s.receivablePayments||[],settings:s.settings||{},productionOrders:s.productionOrders||[],productionBatches:s.productionBatches||[],rawMaterials:s.rawMaterials||[]};
  }
  // V9: memoria efímera de cálculo. Vive sólo durante una consulta/render de IA;
  // nunca sustituye AppState ni persiste datos, sólo evita recorrer los mismos
  // arreglos varias veces para la misma respuesta.
  let aiCalcMemoV9=new Map();
  function resetAiCalcMemoV9(){aiCalcMemoV9=new Map();}
  function memoAiCalcV9(key,compute){
    if(aiCalcMemoV9.has(key))return aiCalcMemoV9.get(key);
    const value=compute();aiCalcMemoV9.set(key,value);return value;
  }
  function salesStats(periodDays=30){
    return memoAiCalcV9(`sales:${periodDays}`,()=>{
    const {sales,products}=dataset();
    const now=Date.now();
    const boliviaDate=new Date(now-4*3600000);
    const from=periodDays===1?Date.UTC(boliviaDate.getUTCFullYear(),boliviaDate.getUTCMonth(),boliviaDate.getUTCDate(),4):now-periodDays*86400000;
    const rows=sales.filter(x=>x&&!x.voided&&x.paymentStatus!=='voided'&&Number(new Date(x.date||x.createdAt||0))>=from && (!window.saleVisibleToCurrentBusinessV801 || saleVisibleToCurrentBusinessV801(x)));
    let revenue=0,cost=0,units=0,unknownCosts=0;
    const byProduct=new Map();
    rows.forEach(s=>{
      revenue+=Number(s.total)||0;
      if(!s.items?.length)unknownCosts++;
      (s.items||[]).forEach(it=>{
        const qty=Number(it.qty||it.quantity)||0;
        units+=qty;
        const product=products.find(p=>String(p.id)===String(it.productId))||{};
        const unitCost=Number(it.cost ?? it.unitCost ?? product.cost ?? product.baseCost ?? (window.grossCost?grossCost(product):0))||0;
        if(qty>0&&unitCost<=0)unknownCosts++;
        const unitPrice=Number(it.price||it.unitPrice)||0;
        cost+=unitCost*qty;
        const key=it.productId||it.name||'sin-producto';
        const prev=byProduct.get(key)||{name:it.name||product.name||'Producto',qty:0,revenue:0,cost:0};
        prev.qty+=qty; prev.revenue+=unitPrice*qty; prev.cost+=unitCost*qty;
        byProduct.set(key,prev);
      });
    });
    return {rows,revenue,cost,profit:revenue-cost,margin:revenue?((revenue-cost)/revenue*100):0,units,unknownCosts,byProduct:[...byProduct.values()].sort((a,b)=>(b.revenue-b.cost)-(a.revenue-a.cost))};
    });
  }
  function clientStats(){
    return memoAiCalcV9('clients',()=>{
    const {clients,sales}=dataset();
    const cutoff=Date.now()-30*86400000;
    const lastPurchase=new Map();
    for(const sale of sales){
      const id=String(sale?.clientId||'');
      if(!id||sale.voided||sale.paymentStatus==='voided'||(window.saleVisibleToCurrentBusinessV801&&!saleVisibleToCurrentBusinessV801(sale)))continue;
      const value=sale.date||sale.createdAt;
      const at=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?Date.parse(value+'T00:00:00-04:00'):dateMs(value);
      if(at>(lastPurchase.get(id)||0))lastPurchase.set(id,at);
    }
    const inactive=clients.filter(c=>{
      const last=lastPurchase.get(String(c.id||''));
      return last>0&&last<cutoff;
    });
    const incomplete=clients.filter(c=>!String(c.phone||c.whatsapp||'').trim() || !String(c.name||c.businessName||'').trim());
    return {inactive,incomplete,total:clients.length,lastPurchase};
    });
  }
  function stockStats(){
    return memoAiCalcV9('stock',()=>{
    const {products}=dataset();
    const threshold=Number(dataset().settings.lowStockThreshold||5);
    const available=products.filter(p=>p.status!=='archived'&&p.stock!=null&&String(p.stock).trim()!==''&&Number.isFinite(Number(p.stock)));
    const critical=available.filter(p=>Number(p.stock)<=threshold);
    const negative=available.filter(p=>Number(p.stock)<0);
    return {critical,negative,total:available.length,threshold};
    });
  }
  function normalizedName(v){ return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim(); }
  function clientDisplayName(c){ return c?clampText(c?.name||c?.businessName||c?.contactName||'Cliente',100):''; }
  function clientDebtInfo(client){
    if(!client?.id) return {totalDebt:0,pendingCount:0};
    const rs=receivableStats();
    const names=new Set([normalizedName(client.name),normalizedName(client.businessName),normalizedName(client.contactName)].filter(Boolean));
    const rows=rs.open.filter(x=>String(x.clientId||'')===String(client.id)||names.has(normalizedName(x.clientName||x.customerName)));
    return {totalDebt:round2(rows.reduce((s,x)=>s+Number(x.balance||0),0)),pendingCount:rows.length,rows};
  }
  function round2(v){ return Math.round((Number(v)||0)*100)/100; }
  function compactNameV8211(value){
    return normalizedName(value).replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
  }
  function extractExplicitClientQueryV8211(query){
    const raw=String(query||'').replace(/\s+/g,' ').trim();
    const patterns=[
      /(?:para\s+(?:la\s+)?cliente(?:\s+de)?|cliente(?:\s+de)?|a\s+nombre\s+de)\s+(.+?)(?=\s+(?:con\s+(?:una|un|el|la)|por\s+(?:un|una|el|la|bs|bob)|pago|forma\s+de\s+pago|tipo\s+de\s+venta|a\s+credito|al\s+contado|en\s+efectivo|por\s+qr|y\s+(?:una|un|dos|tres|cuatro|cinco|\d+)\s+(?:aceites?|frascos?|unidades?)|$))/i,
      /(?:venta|recibo|cotizacion|cotización)\s+(?:para|de)\s+(.+?)(?=\s+(?:con|por|pago|forma|tipo|y\s+(?:una|un|dos|tres|cuatro|cinco|\d+)\s+(?:aceites?|frascos?|unidades?)|$))/i
    ];
    for(const pattern of patterns){const match=raw.match(pattern);if(match&&compactNameV8211(match[1]).length>=2)return match[1].trim().replace(/[.,;:]+$/,'');}
    return '';
  }
  function clientCandidatesV8211(query){
    const needle=compactNameV8211(query);
    if(!needle)return [];
    const wanted=needle.split(' ').filter(Boolean);
    const rows=(dataset().clients||[]).map(client=>{
      const variants=[client.name,client.businessName,client.contactName].map(compactNameV8211).filter(Boolean);
      let score=0;
      variants.forEach(hay=>{
        if(hay===needle)score=Math.max(score,120);
        else if(hay.startsWith(needle)||needle.startsWith(hay))score=Math.max(score,96-Math.abs(hay.length-needle.length));
        else if(hay.includes(needle)||needle.includes(hay))score=Math.max(score,86-Math.abs(hay.length-needle.length));
        const tokens=hay.split(' ').filter(Boolean);const common=wanted.filter(w=>tokens.some(t=>t===w||t.startsWith(w)||w.startsWith(t))).length;
        if(common)score=Math.max(score,common*24+(common===wanted.length?22:0)-Math.max(0,tokens.length-wanted.length)*2);
      });
      return {client,score,name:clientDisplayName(client)};
    }).filter(row=>row.score>=24).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'es'));
    return rows.slice(0,5);
  }
  function resolveClientFromText(query){
    const rows=clientCandidatesV8211(query);
    if(!rows.length)return null;
    if(rows[0].score>=90&&(rows.length===1||rows[0].score-rows[1].score>=10))return rows[0].client;
    if(rows[0].score>=55&&(rows.length===1||rows[0].score-rows[1].score>=18))return rows[0].client;
    return null;
  }
  function extractMoneyAmount(query){
    const q=String(query||'').replace(/\s/g,'');
    const patterns=[/(?:bs|bob|bolivianos?)\.?([0-9]+(?:[.,][0-9]{1,2})?)/i,/([0-9]+(?:[.,][0-9]{1,2})?)\s*(?:bs|bob|bolivianos?)/i,/cuota(?:de)?([0-9]+(?:[.,][0-9]{1,2})?)/i,/pago(?:de)?([0-9]+(?:[.,][0-9]{1,2})?)/i];
    for(const re of patterns){const m=q.match(re);if(m){const n=Number(m[1].replace(',','.'));if(Number.isFinite(n)&&n>0)return n;}}
    return 0;
  }
  function extractFrequency(query){
    const q=normalizedName(query);
    if(/semanal|cada semana/.test(q))return'weekly';
    if(/quincenal|cada quincena/.test(q))return'biweekly';
    return'monthly';
  }
  function frequencyLabel(value){return value==='weekly'?'Semanal':value==='biweekly'?'Quincenal':'Mensual';}
  function friendlyMissingFieldV829(value){
    const key=normalizedName(value).replace(/\s+/g,'_');
    const map={payment_method:'forma de pago',forma_de_pago:'forma de pago',sale_type:'tipo de venta',tipo_de_venta:'tipo de venta',client:'cliente',cliente:'cliente',product:'producto',producto:'producto',quantity:'cantidad',cantidad:'cantidad',amount:'monto',monto:'monto',installment_amount:'monto de la cuota',monto_de_la_cuota:'monto de la cuota'};
    return map[key]||String(value||'').replace(/_/g,' ').trim();
  }
  function isNonBlockingSaleFieldV829(value){
    const key=normalizedName(value).replace(/\s+/g,'_');
    return ['payment_method','forma_de_pago','sale_type','tipo_de_venta'].includes(key);
  }
  function inferSaleTypeV829(client,question,supplied=''){
    if(['unit','market','representative_transfer','reseller_unit','reseller_wholesale'].includes(String(supplied||'')))return String(supplied);
    const q=normalizedName(question);if(/representante|traspaso/.test(q))return'representative_transfer';if(/mayorista|por mayor/.test(q))return'market';if(/revendedor|reventa/.test(q))return'reseller_wholesale';
    const type=normalizedName([client?.customerType,client?.type,client?.priceGroupName].filter(Boolean).join(' '));
    if(/mayorista|wholesale|mercado/.test(type))return'market';if(/revendedor|reseller/.test(type))return'reseller_wholesale';return'unit';
  }
  function resolveDraftActionV829(question,response={}){
    const supplied=response?.draftAction&&typeof response.draftAction==='object'?response.draftAction:null;
    const q=normalizedName(question);
    const explicitClientQuery=extractExplicitClientQueryV8211(question);
    const requestedClientQuery=explicitClientQuery||String(supplied?.client_query||'').trim();
    const candidateRows=requestedClientQuery?clientCandidatesV8211(requestedClientQuery):[];
    const detectedClient=requestedClientQuery?resolveClientFromText(requestedClientQuery):null;
    const account=focusedAccountContext();
    const contextualClient=!explicitClientQuery?(focusedClientRecord()||((account?.clientId)?(dataset().clients||[]).find(c=>String(c.id)===String(account.clientId)):null)):null;
    const client=detectedClient||contextualClient;
    const amount=Number(supplied?.amount||supplied?.installment_amount||extractMoneyAmount(question))||0;
    let type=String(supplied?.type||'');
    if(!type||type==='none'){
      if(/plan.{0,16}(pago|cuota)|cuota.{0,14}(mes|mensual|seman|quincen)/.test(q))type='create_payment_plan';
      else if(/rendir|rendicion|rendición|entregar efectivo|caja de vendedor/.test(q))type='seller_settlement';
      else if(/(?:crear|crea|preparar|prepara|proponer|propone|arma|armar|diseña|disena|lanza|lanzar|haz).{0,28}promocion|promocion.{0,28}(producto|descuento|campaña|campana)/.test(q))type='prepare_promotion';
      else if(/(?:crear|crea|preparar|prepara|programar|programa|producir|produce|fabrica|fabricar|envasar|envasa).{0,30}(orden de )?produccion|orden de produccion|producir.{0,30}(aceite|frasco|unidades?)/.test(q))type='prepare_production';
      else if(/(?:crear|crea|anota|agrega|programa|programar|recordar|recuerda|recordatorio).{0,20}tarea|tarea.{0,20}(para|de|sobre)/.test(q))type='create_task';
      else if(/cotiza|cotizacion|cotización|presupuesto|oferta/.test(q))type='create_quote';
      else if(/(venta|vende|vender|recibo).{0,55}(aceite|producto|frasco|unidad)|(?:elabora|prepara|genera|hazme).{0,30}(venta|recibo).{0,55}(aceite|producto|frasco)/.test(q))type='prepare_sale';
      else if(/(registro|registra|registrar|pago|pago de).{0,30}(recibo|deuda|cuenta)|ha pagado|pago parcial/.test(q))type='register_payment';
      else if(/(haz|genera|generar|prepara).{0,20}recibo/.test(q))type='generate_receipt';
      else type='none';
    }
    const suppliedItems=Array.isArray(supplied?.items)?supplied.items:[];
    let items=[];
    if(suppliedItems.length){
      items=suppliedItems.map(it=>{const p=productByQuestion(it?.product_query||question);const base={productId:p?.id||'',productName:p?.name||it?.product_query||'Producto',quantity:Math.max(1,Math.min(999,Number(it?.quantity)||1)),stock:Number(p?.stock||0),unitPrice:productPriceV827(p),unitCost:productCostV827(p)};return applySaleAdjustmentV8211(base,parseSaleAdjustmentV8211(question,it));});
    }else{
      items=parseRequestedItemsV829(question);
      if(!items.length){const detectedProduct=productByQuestion(question);if(detectedProduct)items=[{productId:detectedProduct.id,productName:detectedProduct.name,quantity:extractQuantityV827(question),stock:Number(detectedProduct.stock||0),unitPrice:productPriceV827(detectedProduct),unitCost:productCostV827(detectedProduct)}];}
    }
    const merged=new Map();items.forEach(it=>{const key=String(it.productId||normalizedName(it.productName));const prev=merged.get(key);if(prev)prev.quantity+=Number(it.quantity||0);else merged.set(key,{...it});});items=[...merged.values()];
    const globalAdjustment=parseSaleAdjustmentV8211(question,supplied||{});
    if(globalAdjustment.kind&&items.length===1)items=[applySaleAdjustmentV8211(items[0],globalAdjustment)];
    const missing=[];
    if(['create_payment_plan','register_payment','generate_receipt'].includes(type)&&!client?.id)missing.push('cliente');
    if(['prepare_promotion','prepare_production'].includes(type)&&(!items.length||items.some(x=>!x.productId)))missing.push('producto');
    if(['create_payment_plan','register_payment','generate_receipt'].includes(type)&&!amount)missing.push(type==='create_payment_plan'?'monto de la cuota':'monto pagado');
    if(['prepare_sale','create_quote'].includes(type)&&(!items.length||items.some(x=>!x.productId)))missing.push('producto');
    if(['prepare_sale','create_quote'].includes(type)&&explicitClientQuery&&!client?.id)missing.push(candidateRows.length>1?'cliente por confirmar':'cliente');
    if(['prepare_sale','create_quote'].includes(type)&&globalAdjustment.kind&&items.length>1&&!items.some(x=>Number(x.manualPrice)>0))missing.push('producto de la rebaja');
    const externalMissing=(Array.isArray(response?.missingFields)?response.missingFields:[]).map(friendlyMissingFieldV829).filter(Boolean).filter(field=>!(['prepare_sale','create_quote'].includes(type)&&isNonBlockingSaleFieldV829(field)));
    const saleType=inferSaleTypeV829(client,question,supplied?.sale_type||'');
    const promotionPercent=Number(supplied?.discount_percent)||((q.match(/(\d+(?:[.,]\d+)?)\s*%/)||[])[1]?Number((q.match(/(\d+(?:[.,]\d+)?)\s*%/)||[])[1].replace(',','.')):0);
    const productionQuantity=Math.max(0,Number(supplied?.quantity)||extractExplicitQuantityV832(question));
    const suppliedPriority=String(supplied?.priority||'').trim();
    const taskPriority=['urgent','high','normal','low'].includes(suppliedPriority)?suppliedPriority:(/urgente|critica|crítica/.test(q)?'urgent':/alta|prioridad alta/.test(q)?'high':/baja/.test(q)?'low':'normal');
    const taskDueDate=String(supplied?.due_date||'').trim()||(()=>{const d=new Date();if(/pasado manana|pasado mañana/.test(q))d.setDate(d.getDate()+2);else if(/manana|mañana/.test(q))d.setDate(d.getDate()+1);return d.toISOString().slice(0,10);})();
    const parsedTaskTitle=clampText(String(question||'').replace(/^(crea|crear|anota|agrega|programa|recordar|recordatorio)\s+(una\s+)?tarea\s*(para|de|sobre)?\s*/i,''),140);
    const taskTitle=type==='create_task'?clampText(supplied?.task_title||parsedTaskTitle||'Tarea del director',140):'';
    const responsibleMatch=String(question||'').match(/(?:responsable|asignada? a|asignar a)\s+([a-záéíóúñ ]{2,60}?)(?=\s+(?:para|antes|hoy|mañana|manana|pasado|el|la)\b|[,.]|$)/i);
    const taskResponsible=clampText(supplied?.responsible||responsibleMatch?.[1]||'Administrador central',120);
    return {type,clientId:client?.id||'',clientName:clientDisplayName(client),clientQuery:requestedClientQuery,clientCandidates:candidateRows.map(row=>({id:row.client.id,name:clientDisplayName(row.client),score:row.score})),amount,installmentAmount:Number(supplied?.installment_amount)||amount,frequency:supplied?.frequency||extractFrequency(question),startDate:supplied?.start_date||new Date().toISOString().slice(0,10),note:clampText(supplied?.note||question,240),paymentMethod:supplied?.payment_method||paymentMethodFromTextV827(question),saleType,items,promotionPercent:round2(promotionPercent),productionQuantity,taskTitle,taskPriority,taskDueDate,taskResponsible,adjustment:globalAdjustment,missingFields:[...new Set([...externalMissing,...missing].map(friendlyMissingFieldV829))],account:client?clientDebtInfo(client):account};
  }
  const resolveDraftActionV825=resolveDraftActionV829;
  function dateMs(v){ const n=Number(new Date(v||0)); return Number.isFinite(n)?n:0; }
  function daysSince(v){ const n=dateMs(v); return n?Math.max(0,Math.floor((Date.now()-n)/86400000)):9999; }
  function receivableStats(){
    return memoAiCalcV9('receivables',()=>{
    const {sales,historicalReceivables,payments}=dataset();
    const operations=[...(sales||[]),...(historicalReceivables||[])];
    const open=[];
    operations.forEach(x=>{
      let balance=0, paid=0;
      if(window.NVFinancialCoreV820){ paid=NVFinancialCoreV820.paidTotal(x,payments||[]); balance=NVFinancialCoreV820.balance(x,payments||[]); }
      else { const direct=Number(x.paidAmount||x.amountPaid)||0; const extra=(payments||[]).filter(p=>p.status!=='voided').reduce((sum,p)=>sum+(String(p.saleId||'')===String(x.id||'')?Number(p.amount||0):0),0); paid=Math.min(Number(x.total||0),direct+extra); balance=Math.max(0,Number(x.total||0)-paid); }
      if(balance>.009) open.push({...x,paid,balance,historical:!!(x.historicalActive||x.sourceSystem==='Mi Negocio')});
    });
    return {open,total:open.reduce((a,x)=>a+x.balance,0),overdue:open.filter(x=>dateMs(x.dueDate||x.originalDate||x.date)<Date.now()),historical:open.filter(x=>x.historical)};
    });
  }
  function productPriceV827(product){
    if(!product)return 0;
    try{const calculated=window.unitPrice?Number(unitPrice(product)):0;if(calculated>0)return calculated;}catch(_){}
    return Number(product.price??product.unitPrice??product.retailPrice??product.publicPrice??product.marketPrice??0)||0;
  }
  function productCostV827(product){
    if(!product)return 0;
    try{const calculated=window.grossCost?Number(grossCost(product)):0;if(calculated>0)return calculated;}catch(_){}
    return Number(product.cost??product.unitCost??product.baseCost??product.realCost??0)||0;
  }
  function productByQuestion(q){
    const products=dataset().products||[]; const nq=normalizedName(q);
    const tokens=nq.split(/\s+/).filter(w=>w.length>1&&!['aceite','coco','frasco','unidad','unidades','venta','recibo','cotizacion','cotización','elabora','prepara'].includes(w));
    const size=(nq.match(/\b(60|100|115|125|200|500)\s*ml\b/)||[])[1]||'';
    const material=/\bpet\b/.test(nq)?'pet':/vidrio/.test(nq)?'vidrio':'';
    const rows=products.map(p=>{const hay=normalizedName([p.name,p.presentation,p.packageType,p.category].filter(Boolean).join(' '));let score=0;tokens.forEach(w=>{if(hay.includes(w))score+=w.length>=3?3:1;});if(size&&hay.includes(size))score+=8;if(material&&hay.includes(material))score+=6;if(/aceite/.test(nq)&&/aceite/.test(hay))score+=3;if(/coco/.test(nq)&&/coco/.test(hay))score+=3;return {p,score};}).sort((a,b)=>b.score-a.score);
    return rows[0]?.score>=5?rows[0].p:null;
  }
  function wordNumberV827(word){const map={un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,quince:15,veinte:20,treinta:30};return map[normalizedName(word)]||0;}
  function extractQuantityV827(query){
    const q=normalizedName(query);
    const explicit=q.match(/\b(\d{1,3})\s*(?:unidades?|frascos?|aceites?|productos?)\b/)||q.match(/(?:cantidad|cant\.?|x)\s*(\d{1,3})\b/);
    if(explicit){const n=Number(explicit[1]);if(n>0&&n<=999)return n;}
    const words=q.split(/\s+/);
    for(let i=0;i<words.length;i++){const n=wordNumberV827(words[i]);if(n&&/(?:unidades?|frascos?|aceites?|productos?)/.test(words[i+1]||''))return n;}
    for(const word of words){const n=wordNumberV827(word);if(n)return n;}
    const bare=q.match(/\b(\d{1,3})\b(?!\s*ml)/);
    if(bare){const n=Number(bare[1]);if(n>0&&n<=999&&!['60','100','115','125','200','500'].includes(bare[1]))return n;}
    return 1;
  }
  function extractExplicitQuantityV832(query){
    const q=normalizedName(query);
    const explicit=q.match(/\b(\d{1,3})\s*(?:unidades?|frascos?|aceites?|productos?)\b/)||q.match(/(?:cantidad|cant\.?|x)\s*(\d{1,3})\b/);
    if(explicit){const n=Number(explicit[1]);if(n>0&&n<=999)return n;}
    const words=q.split(/\s+/);
    for(let i=0;i<words.length;i++){const n=wordNumberV827(words[i]);if(n&&/(?:unidades?|frascos?|aceites?|productos?)/.test(words[i+1]||''))return n;}
    return 0;
  }
  function paymentMethodFromTextV827(query){const q=normalizedName(query);if(/\bqr\b|transferencia|deposito|depósito/.test(q))return'qr';if(/credito|crédito|a cuenta|por cobrar/.test(q))return'credit';if(/efectivo|contado/.test(q))return'cash';return'';}
  function parseSaleAdjustmentV8211(query,supplied={}){
    const q=compactNameV8211(query);let kind='';let value=0;
    const finalMatch=q.match(/(?:precio\s+final|dejalo\s+en|déjalo\s+en|cobrar\s+a)\s*(?:bs|bob)?\s*(\d+(?:[.,]\d{1,2})?)/i);
    const pctMatch=q.match(/(?:rebaja|descuento)\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*%/i);
    const amountMatch=q.match(/(?:rebaja|descuento)\s+(?:de\s+)?(?:bs|bob)?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:bolivianos?|bs|bob)?/i);
    if(finalMatch){kind='final';value=Number(finalMatch[1].replace(',','.'));}
    else if(pctMatch){kind='discount_percent';value=Number(pctMatch[1].replace(',','.'));}
    else if(amountMatch){kind='discount_amount';value=Number(amountMatch[1].replace(',','.'));}
    else if(Number(supplied?.final_unit_price)>0){kind='final';value=Number(supplied.final_unit_price);}
    else if(Number(supplied?.discount_percent)>0){kind='discount_percent';value=Number(supplied.discount_percent);}
    else if(Number(supplied?.discount_amount)>0){kind='discount_amount';value=Number(supplied.discount_amount);}
    return {kind,value:Number.isFinite(value)&&value>0?round2(value):0,reason:kind?clampText(`Ajuste solicitado por el administrador: ${String(query||'')}`,180):''};
  }
  function applySaleAdjustmentV8211(item,adjustment){
    if(!item||!adjustment?.kind||!(adjustment.value>0))return item;
    const base=Number(item.unitPrice||0);let final=base;
    if(adjustment.kind==='final')final=adjustment.value;
    if(adjustment.kind==='discount_amount')final=base-adjustment.value;
    if(adjustment.kind==='discount_percent')final=base-(base*adjustment.value/100);
    final=round2(Math.max(0,final));
    return {...item,manualPrice:final,adjustmentMode:adjustment.kind,adjustmentValue:adjustment.value,adjustmentReason:adjustment.reason};
  }
  function parseRequestedItemsV829(query){
    const q=normalizedName(query);const found=[];
    const numberWords='un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta';
    const re=new RegExp(`\\b(\\d{1,3}|${numberWords})\\b\\s*(?:aceites?|frascos?|unidades?|productos?)?\\s*(?:de\\s*)?(60|100|115|125|200|500)\\s*ml(?:\\s*(pet|vidrio))?`,'g');
    let match;
    while((match=re.exec(q))){
      const qty=Number(match[1])||wordNumberV827(match[1])||1;const size=match[2];const material=match[3]||'';
      const product=productByQuestion(`aceite de coco ${size} ml ${material}`);
      if(product)found.push({productId:product.id,productName:product.name,quantity:Math.max(1,Math.min(999,qty)),stock:Number(product.stock||0),unitPrice:productPriceV827(product),unitCost:productCostV827(product)});
    }
    return found;
  }
  function saleTypeLabelV829(value){return ({unit:'Unitaria',market:'Mayorista',representative_transfer:'Representantes',reseller_unit:'Reventa unitaria',reseller_wholesale:'Reventa mayorista'})[value]||'Venta normal';}
  function productOptionsV829(selectedId,selectedName=''){
    const products=(dataset().products||[]).filter(p=>p.status!=='archived');const selected=products.find(p=>String(p.id)===String(selectedId));const size=(normalizedName(selected?.name||selectedName).match(/\\b(60|100|115|125|200|500)\\s*ml\\b/)||[])[1]||'';
    const rows=products.filter(p=>!size||normalizedName(p.name).includes(size)).slice(0,30);if(selected&&!rows.some(p=>String(p.id)===String(selected.id)))rows.unshift(selected);
    return rows.map(p=>`<option value="${esc(p.id)}" ${String(p.id)===String(selectedId)?'selected':''}>${esc(p.name)} · stock ${Number(p.stock||0)} · ${esc(money(productPriceV827(p)))}</option>`).join('');
  }

  function promotionCandidates(){
    const st=salesStats(30), products=dataset().products||[];
    const sold=new Map(st.byProduct.map(x=>[normalizedName(x.name),x.qty]));
    return products.map(p=>{ const stock=Number(p.stock||0); const qty=sold.get(normalizedName(p.name))||0; const cost=Number(p.cost??p.baseCost??(window.grossCost?grossCost(p):0))||0; const price=Number(p.price??p.retailPrice??p.publicPrice??(window.unitPrice?unitPrice(p):0))||0; const margin=price?((price-cost)/price*100):0; return {p,stock,qty,margin,score:(stock>10?2:0)+(qty<3?2:0)+(margin>25?1:0)}; }).filter(x=>x.score>=3).sort((a,b)=>b.score-a.score).slice(0,6);
  }
  function recommendations(){
    const rec=[]; const st=salesStats(30), cs=clientStats(), ss=stockStats(), rs=receivableStats();
    if(ss.negative.length) rec.push({level:'critical',title:'Corregir stock negativo',detail:`${ss.negative.length} producto(s) presentan stock negativo.`,question:'¿Qué productos tienen stock negativo?'});
    if(ss.critical.length) rec.push({level:'high',title:'Priorizar reposición',detail:`${ss.critical.length} producto(s) están en stock crítico.`,question:'¿Tengo stock crítico?'});
    if(rs.overdue.length) rec.push({level:'high',title:'Revisar cobranzas vencidas',detail:`${rs.overdue.length} cuenta(s) vencidas por ${money(rs.overdue.reduce((a,x)=>a+x.balance,0))}.`,question:'¿Qué cuentas están vencidas?'});
    if(cs.inactive.length) rec.push({level:'medium',title:'Recuperar clientes inactivos',detail:`${cs.inactive.length} cliente(s) no compran hace más de 30 días.`,question:'¿Qué clientes requieren seguimiento?'});
    if(st.margin>0&&st.margin<25) rec.push({level:'high',title:'Revisar margen',detail:`El margen promedio de 30 días es ${st.margin.toFixed(1)}%.`,question:'¿Cómo está mi margen?'});
    promotionCandidates().slice(0,2).forEach(x=>rec.push({level:'medium',title:`Impulsar ${x.p.name||'producto'}`,detail:`Stock ${x.stock}; movimiento bajo y margen estimado ${x.margin.toFixed(1)}%.`,question:`Analiza una promoción para ${x.p.name||'este producto'}`}));
    return rec.slice(0,6);
  }


  function readControlTasksV832(){
    try{const rows=JSON.parse(localStorage.getItem(controlTasksKeyV832())||'[]');return (Array.isArray(rows)?rows:[]).filter(Boolean).slice(-200);}catch(_){return[];}
  }
  let controlSyncVisualTimerV9=null;
  function paintControlSyncStateV9(){
    document.querySelectorAll('[data-control-sync-v834]').forEach(el=>{el.textContent=controlSyncStateV834.status==='online'?'Sincronizado':controlSyncStateV834.status==='syncing'?'Sincronizando…':controlSyncStateV834.status==='setup'?'Falta activar nube':'Modo local';el.dataset.state=controlSyncStateV834.status;});
    try{window.dispatchEvent(new CustomEvent('nv:ai-control-sync',{detail:{...controlSyncStateV834}}));}catch(_){}
  }
  function setControlSyncStateV834(patch={}){
    controlSyncStateV834={...controlSyncStateV834,...patch};
    clearTimeout(controlSyncVisualTimerV9);
    controlSyncVisualTimerV9=null;
    if(controlSyncStateV834.status==='syncing'){
      // Una sincronización breve no necesita hacerse visible: evita "Sincronizando/Sincronizado".
      controlSyncVisualTimerV9=setTimeout(()=>{controlSyncVisualTimerV9=null;if(controlSyncStateV834.status==='syncing')paintControlSyncStateV9();},700);
      return;
    }
    paintControlSyncStateV9();
  }
  function currentControlUserIdV834(){return String(window.AppState?.session?.onlineUserId||window.AppState?.session?.userId||'');}
  function controlCloudAvailableV834(){return !!(navigator.onLine&&currentControlUserIdV834()&&getSupabaseForAI());}
  function normalizeControlTaskV834(task={}){
    return {id:String(task.id||uid()),title:clampText(task.title||'Tarea del director',160),detail:clampText(task.detail||task.notes||'',320),priority:['urgent','high','normal','low'].includes(task.priority)?task.priority:'normal',status:['pending','in_progress','completed','cancelled'].includes(task.status)?task.status:'pending',dueDate:String(task.dueDate||new Date().toISOString().slice(0,10)).slice(0,10),area:clampText(task.area||'administration',60),source:clampText(task.source||'assistant',60),responsible:clampText(task.responsible||task.assigneeName||'Administrador central',120),clientId:String(task.clientId||''),clientName:clampText(task.clientName||'',160),createdAt:Number(task.createdAt)||Date.now(),updatedAt:Number(task.updatedAt)||Date.now(),syncStatus:task.syncStatus||'local'};
  }
  function mapControlTaskFromCloudV834(row={}){const payload=row.payload||{};return normalizeControlTaskV834({id:row.id,title:row.title,detail:row.detail,priority:row.priority,status:row.status,dueDate:row.due_date,area:row.area,source:row.source,responsible:payload.responsible,clientId:payload.clientId,clientName:payload.clientName,createdAt:Date.parse(row.created_at)||Date.now(),updatedAt:Date.parse(row.updated_at)||Date.now(),syncStatus:'cloud'});}
  function mapControlTaskToCloudV834(task,userId){const t=normalizeControlTaskV834(task);return {id:t.id,owner_user_id:userId,title:t.title,detail:t.detail,priority:t.priority,status:t.status,due_date:t.dueDate||null,area:t.area,source:t.source,payload:{responsible:t.responsible,clientId:t.clientId,clientName:t.clientName},created_at:new Date(t.createdAt).toISOString(),updated_at:new Date(t.updatedAt).toISOString()};}
  function saveControlTasksV832(rows,options={}){const clean=(rows||[]).map(normalizeControlTaskV834).slice(-200);try{localStorage.setItem(controlTasksKeyV832(),JSON.stringify(clean));}catch(_){}updateControlIndicatorsV832();if(!options.skipSync)scheduleControlSyncV834();return clean;}
  function upsertControlTaskV832(task){
    const rows=readControlTasksV832();const next=normalizeControlTaskV834({...task,updatedAt:Date.now(),syncStatus:'pending'});const i=rows.findIndex(x=>String(x.id)===String(next.id));if(i>=0)rows[i]={...rows[i],...next};else rows.push(next);saveControlTasksV832(rows);return next;
  }
  function readAlertStateV832(){try{const value=JSON.parse(localStorage.getItem(controlAlertStateKeyV832())||'{}');return value&&typeof value==='object'?value:{};}catch(_){return{};}}
  function saveAlertStateV832(value,options={}){try{localStorage.setItem(controlAlertStateKeyV832(),JSON.stringify(value||{}));}catch(_){}updateControlIndicatorsV832();if(!options.skipSync)queueControlStateSyncV834('alert-snoozes',value||{});}
  function isMissingControlTableV834(error){return /does not exist|schema cache|could not find the table|42p01/i.test(String(error?.message||error||''));}
  function mergeAlertStateV834(localState={},cloudState={}){const out={...cloudState};Object.entries(localState||{}).forEach(([key,value])=>{if(!out[key]||Number(value?.updatedAt||0)>=Number(out[key]?.updatedAt||0))out[key]=value;});return out;}
  async function pushControlStateV834(stateKey,payload){
    if(!controlCloudAvailableV834())return {ok:false,status:'local'};const sb=getSupabaseForAI(),userId=currentControlUserIdV834();
    const {error}=await sb.from(CONTROL_STATE_TABLE_V834).upsert({owner_user_id:userId,state_key:String(stateKey),payload:payload||{},updated_at:new Date().toISOString()},{onConflict:'owner_user_id,state_key'});
    if(error)throw error;return {ok:true};
  }
  function queueControlStateSyncV834(stateKey,payload){if(!controlCloudAvailableV834())return;setTimeout(()=>pushControlStateV834(stateKey,payload).then(()=>setControlSyncStateV834({status:'online',message:'Control sincronizado',lastSyncAt:Date.now(),lastError:'',migrationReady:true})).catch(error=>{const missing=isMissingControlTableV834(error);setControlSyncStateV834({status:missing?'setup':'local',message:missing?'Ejecuta la migración V8.3.4':'Sincronización pendiente',lastError:String(error?.message||error),migrationReady:missing?false:controlSyncStateV834.migrationReady});}),80);}
  function scheduleControlSyncV834(delay=350){clearTimeout(controlSyncTimerV834);controlSyncTimerV834=setTimeout(()=>syncControlCenterV834({silent:true}).catch(()=>{}),delay);}
  async function syncControlCenterV834(options={}){
    if(verifiedReaderOnlyV131())return {ok:false};
    if(!controlCloudAvailableV834()){setControlSyncStateV834({status:'local',message:navigator.onLine?'Sesión no disponible':'Sin conexión'});return {ok:false,status:'local'};}
    const sb=getSupabaseForAI(),userId=currentControlUserIdV834();setControlSyncStateV834({status:'syncing',message:'Sincronizando control…'});
    try{
      const [taskResult,stateResult]=await Promise.all([sb.from(CONTROL_TASKS_TABLE_V834).select('*').eq('owner_user_id',userId).order('updated_at',{ascending:true}),sb.from(CONTROL_STATE_TABLE_V834).select('*').eq('owner_user_id',userId)]);
      if(taskResult.error)throw taskResult.error;if(stateResult.error)throw stateResult.error;
      const local=readControlTasksV832().map(normalizeControlTaskV834),cloud=(taskResult.data||[]).map(mapControlTaskFromCloudV834),merged=new Map();
      [...cloud,...local].forEach(task=>{const old=merged.get(task.id);if(!old||Number(task.updatedAt)>=Number(old.updatedAt))merged.set(task.id,task);});
      const rows=[...merged.values()].sort((a,b)=>a.createdAt-b.createdAt).slice(-200);const cloudMap=new Map(cloud.map(x=>[x.id,x]));
      const toPush=rows.filter(t=>!cloudMap.has(t.id)||Number(t.updatedAt)>Number(cloudMap.get(t.id).updatedAt)+500).map(t=>mapControlTaskToCloudV834(t,userId));
      if(toPush.length){const {error}=await sb.from(CONTROL_TASKS_TABLE_V834).upsert(toPush,{onConflict:'owner_user_id,id'});if(error)throw error;}
      rows.forEach(t=>t.syncStatus='cloud');saveControlTasksV832(rows,{skipSync:true});
      const states=new Map((stateResult.data||[]).map(row=>[row.state_key,row]));const cloudAlerts=states.get('alert-snoozes')?.payload||{};const mergedAlerts=mergeAlertStateV834(readAlertStateV832(),cloudAlerts);saveAlertStateV832(mergedAlerts,{skipSync:true});
      if(JSON.stringify(mergedAlerts)!==JSON.stringify(cloudAlerts))await pushControlStateV834('alert-snoozes',mergedAlerts);
      const today=new Date().toISOString().slice(0,10),summaryKey=`daily-summary:${today}`,cloudSummary=states.get(summaryKey)?.payload||null;let localSummary=null;try{localSummary=JSON.parse(localStorage.getItem(dailySummaryKeyV832())||'null');}catch(_){}
      const summary=(!cloudSummary||Number(localSummary?.createdAt||0)>=Number(cloudSummary?.createdAt||0))?localSummary:cloudSummary;if(summary)try{localStorage.setItem(dailySummaryKeyV832(),JSON.stringify(summary));}catch(_){}if(summary&&JSON.stringify(summary)!==JSON.stringify(cloudSummary))await pushControlStateV834(summaryKey,summary);
      const weekKey=`weekly-summary:${weekStartV835()}`,cloudWeekly=states.get(weekKey)?.payload||null;let localWeekly=null;try{localWeekly=JSON.parse(localStorage.getItem(weeklySummaryKeyV835())||'null');}catch(_){}
      const weekly=(!cloudWeekly||Number(localWeekly?.createdAt||0)>=Number(cloudWeekly?.createdAt||0))?localWeekly:cloudWeekly;if(weekly)try{localStorage.setItem(weeklySummaryKeyV835(),JSON.stringify(weekly));}catch(_){}if(weekly&&JSON.stringify(weekly)!==JSON.stringify(cloudWeekly))await pushControlStateV834(weekKey,weekly);
      const cloudProactive=states.get('proactive-state')?.payload||{};let localProactive={};try{localProactive=JSON.parse(localStorage.getItem(proactiveStateKeyV835())||'{}');}catch(_){}const proactive=Number(localProactive?.shownAt||0)>=Number(cloudProactive?.shownAt||0)?localProactive:cloudProactive;try{localStorage.setItem(proactiveStateKeyV835(),JSON.stringify(proactive||{}));}catch(_){}if(JSON.stringify(proactive)!==JSON.stringify(cloudProactive))await pushControlStateV834('proactive-state',proactive);
      setControlSyncStateV834({status:'online',message:'Tareas y prioridades sincronizadas',lastSyncAt:Date.now(),lastError:'',migrationReady:true});updateControlIndicatorsV832();if(!options.silent)window.showToast?.('Centro ejecutivo sincronizado.');return {ok:true,count:rows.length};
    }catch(error){const missing=isMissingControlTableV834(error);setControlSyncStateV834({status:missing?'setup':'local',message:missing?'Falta ejecutar la migración V8.3.4':'Se conserva el control local',lastError:String(error?.message||error),migrationReady:missing?false:controlSyncStateV834.migrationReady});if(!options.silent)window.showToast?.(missing?'Ejecuta la migración V8.3.4 en Supabase.':'No se pudo sincronizar; las tareas siguen guardadas en este dispositivo.','error');return {ok:false,error};}
  }
  function installControlRealtimeV834(){
    if(!controlCloudAvailableV834())return;const sb=getSupabaseForAI(),userId=currentControlUserIdV834();if(controlRealtimeChannelV834)try{sb.removeChannel(controlRealtimeChannelV834);}catch(_){}
    controlRealtimeChannelV834=sb.channel(`nv-ai-control-v834-${userId}`).on('postgres_changes',{event:'*',schema:'public',table:CONTROL_TASKS_TABLE_V834,filter:`owner_user_id=eq.${userId}`},()=>scheduleControlSyncV834(120)).on('postgres_changes',{event:'*',schema:'public',table:CONTROL_STATE_TABLE_V834,filter:`owner_user_id=eq.${userId}`},()=>scheduleControlSyncV834(120)).subscribe(status=>{if(status==='SUBSCRIBED')setControlSyncStateV834({status:'online',message:'Control en tiempo real'});});
  }
  function installControlSyncV834(){
    syncControlCenterV834({silent:true}).then(()=>installControlRealtimeV834()).catch(()=>{});
    window.addEventListener('online',()=>syncControlCenterV834({silent:true}).then(()=>installControlRealtimeV834()).catch(()=>{}));
    window.addEventListener('nv:session-state',event=>{if(event?.detail?.state==='active')syncControlCenterV834({silent:true}).then(()=>installControlRealtimeV834()).catch(()=>{});});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncControlCenterV834({silent:true}).then(()=>showControlReminderV834()).catch(()=>{});});
  }
  function productCommercialHealthV832(){
    return memoAiCalcV9('product-health',()=>{
    const {products,sales,productionOrders}=dataset();const since=Date.now()-30*86400000;const sold=new Map();
    (sales||[]).filter(row=>dateMs(row.date||row.createdAt)>=since).forEach(row=>(row.items||[]).forEach(item=>{const key=String(item.productId||normalizedName(item.name));sold.set(key,(sold.get(key)||0)+Number(item.qty||item.quantity||0));}));
    const threshold=Number(dataset().settings.lowStockThreshold||5);return (products||[]).filter(p=>p.status!=='archived').map(product=>{const key=String(product.id||normalizedName(product.name));const units30=Number(sold.get(key)||sold.get(normalizedName(product.name))||0);const daily=units30/30;const stock=Number(product.stock||0);const coverage=daily>0?stock/daily:(stock>threshold?999:0);const openPlanned=(productionOrders||[]).filter(o=>String(o.productId)===String(product.id)&&['planned','in_progress'].includes(o.status)).reduce((sum,o)=>sum+Number(o.plannedOutput||0),0);const target=Math.max(threshold*3,Math.ceil(daily*30*1.15));const suggested=Math.max(0,Math.ceil(target-stock-openPlanned));const price=productPriceV827(product),cost=productCostV827(product),margin=price?((price-cost)/price*100):0;return {product,units30,daily,stock,coverage,openPlanned,suggested,price,cost,margin};}).sort((a,b)=>a.coverage-b.coverage||b.suggested-a.suggested);
    });
  }
  function controlAlertsV832(includeSnoozed=false){
    const memoKey=includeSnoozed?'alerts:all':'alerts:active';
    return memoAiCalcV9(memoKey,()=>{
    const rows=[];const rs=receivableStats(),cs=clientStats(),st=salesStats(30),health=productCommercialHealthV832(),state=readAlertStateV832(),now=Date.now();
    health.filter(x=>x.stock<0).forEach(x=>rows.push({id:`stock-negative:${x.product.id}`,priority:'urgent',area:'inventario',title:`Stock negativo: ${x.product.name}`,detail:`Existencia registrada ${x.stock}. Requiere saneamiento antes de vender o producir.`,question:`Analiza el stock de ${x.product.name}`,actionTab:'inventario'}));
    health.filter(x=>x.stock>=0&&x.coverage<=7&&x.suggested>0).slice(0,8).forEach(x=>rows.push({id:`production:${x.product.id}`,priority:x.coverage<=3?'urgent':'high',area:'production',title:`Producir ${x.product.name}`,detail:`Cobertura estimada ${x.coverage===999?'sin consumo':x.coverage.toFixed(1)+' días'}; sugerencia ${x.suggested} unidad(es), descontando órdenes abiertas.`,question:`Prepara una orden de producción de ${x.suggested} unidades de ${x.product.name}`,actionTab:'produccion',productId:x.product.id,suggestedQuantity:x.suggested}));
    if(rs.overdue.length)rows.push({id:'receivables-overdue',priority:'high',area:'collections',title:'Cobranzas vencidas',detail:`${rs.overdue.length} cuenta(s) vencidas por ${money(rs.overdue.reduce((a,x)=>a+Number(x.balance||0),0))}.`,question:'¿Qué cobranzas debo priorizar?',actionTab:'por-cobrar'});
    if(cs.inactive.length)rows.push({id:'inactive-clients',priority:'normal',area:'sales',title:'Clientes sin recompra',detail:`${cs.inactive.length} cliente(s) sin movimiento en más de 30 días.`,question:'Prepara seguimientos para clientes inactivos',actionTab:'clientes'});
    if(st.margin>0&&st.margin<25)rows.push({id:'low-margin',priority:'high',area:'sales',title:'Margen comercial bajo',detail:`Margen estimado de 30 días: ${st.margin.toFixed(1)}%. Revisa descuentos y costos.`,question:'Evalúa el margen y los descuentos',actionTab:'reglas-comerciales'});
    const oldOrders=(dataset().productionOrders||[]).filter(o=>['planned','in_progress'].includes(o.status)&&daysSince(o.createdAt||o.updatedAt)>7);if(oldOrders.length)rows.push({id:'old-production-orders',priority:'normal',area:'production',title:'Órdenes de producción demoradas',detail:`${oldOrders.length} orden(es) abiertas por más de siete días.`,question:'Evalúa las órdenes de producción pendientes',actionTab:'produccion'});
    return rows.filter(row=>{const st=state[row.id];return includeSnoozed||!st?.snoozeUntil||Number(st.snoozeUntil)<=now;}).sort((a,b)=>({urgent:0,high:1,normal:2,low:3}[a.priority]-({urgent:0,high:1,normal:2,low:3}[b.priority])));
    });
  }
  function personnelScoreV835(){
    const tasks=readControlTasksV832(),completed=tasks.filter(x=>x.status==='completed').length,open=tasks.filter(x=>['pending','in_progress'].includes(x.status)).length;
    const assigned=tasks.filter(x=>String(x.responsible||'').trim()).length;
    const completion=tasks.length?completed/tasks.length*100:78;
    const assignment=tasks.length?assigned/tasks.length*100:80;
    const overdue=taskOverviewV834().overdue.length;
    return Math.max(0,Math.min(100,Math.round(completion*.55+assignment*.25+Math.max(0,100-overdue*12)*.20)));
  }
  function businessEvaluationV832(){
    return memoAiCalcV9('business-evaluation',()=>{
    const st=salesStats(30),ss=stockStats(),rs=receivableStats(),cs=clientStats(),health=productCommercialHealthV832();
    const marginScore=Math.max(0,Math.min(100,st.margin?st.margin/30*100:50));const inventoryScore=Math.max(0,100-ss.critical.length*12-ss.negative.length*30);const collectionBase=rs.total>0?Math.max(0,100-(rs.overdue.reduce((a,x)=>a+Number(x.balance||0),0)/Math.max(rs.total,1))*100):100;const customerScore=Math.max(0,100-(cs.total?cs.inactive.length/cs.total*100:0));const productionRisk=health.filter(x=>x.coverage<=7&&x.suggested>0).length;const productionScore=Math.max(0,100-productionRisk*12);const salesScore=st.rows.length?Math.min(100,55+Math.log10(st.rows.length+1)*25):35;const personnelScore=personnelScoreV835();const dimensions=[['Ventas',salesScore],['Margen',marginScore],['Inventario',inventoryScore],['Cobranzas',collectionBase],['Clientes',customerScore],['Producción',productionScore],['Personal',personnelScore]].map(([name,value])=>({name,score:Math.round(Number(value))}));const score=Math.round(dimensions.reduce((sum,x)=>sum+x.score,0)/dimensions.length);const number=new Intl.NumberFormat('es-BO',{maximumFractionDigits:1});
    const item=(n,singular,plural)=>number.format(n)+' '+(n===1?singular:plural);
    const overdueBalance=rs.overdue.reduce((a,x)=>a+Number(x.balance||0),0);
    const tasks=readControlTasksV832();
    const overdueTasks=taskOverviewV834().overdue.length;
    const details={
      'Ventas':st.rows.length?item(st.rows.length,'venta registrada','ventas registradas')+' en 30 días.':'No hay ventas registradas en los últimos 30 días.',
      'Margen':st.margin?'Margen estimado: '+number.format(st.margin)+'%. La referencia del panel es 30%.':'El cálculo no tiene un margen distinto de cero para evaluar; usa una nota de referencia.',
      'Inventario':[ss.negative.length?item(ss.negative.length,'producto con stock negativo','productos con stock negativo'):'',ss.critical.length?item(ss.critical.length,'producto con stock crítico','productos con stock crítico')+' (umbral: '+number.format(ss.threshold??5)+' u.)':''].filter(Boolean).join(' y ')+'.',
      'Cobranzas':item(rs.overdue.length,'cuenta vencida','cuentas vencidas')+' por '+money(overdueBalance)+'.',
      'Clientes':item(cs.inactive.length,'cliente sin movimiento','clientes sin movimiento')+' en los últimos 30 días.',
      'Producción':item(productionRisk,'producto','productos')+' con cobertura estimada de hasta 7 días y reposición sugerida.',
      'Personal':tasks.length?item(tasks.filter(x=>x.status==='completed').length,'tarea completada','tareas completadas')+' de '+number.format(tasks.length)+(overdueTasks?'; '+item(overdueTasks,'tarea vencida','tareas vencidas'):'')+'.':'No hay tareas registradas; el panel usa una nota de referencia.'
    };
    const review=dimensions.filter(x=>x.score<100).sort((a,b)=>a.score-b.score).slice(0,2).map(x=>({name:x.name,score:x.score,impact:(100-x.score)/dimensions.length,detail:details[x.name]}));
    return {score,label:score>=85?'Sólido':score>=70?'Estable':score>=55?'En observación':'Prioridad alta',dimensions,review,note:'Indicador operativo interno; no sustituye una auditoría financiera.'};
    });
  }
  function taskOverviewV834(){
    const today=new Date().toISOString().slice(0,10),open=readControlTasksV832().filter(x=>['pending','in_progress'].includes(x.status)),overdue=open.filter(x=>x.dueDate&&x.dueDate<today),dueToday=open.filter(x=>x.dueDate===today),urgent=open.filter(x=>x.priority==='urgent'||x.priority==='high');
    return {today,open,overdue,dueToday,urgent};
  }
  function executiveOverviewV834(){
    const tasks=taskOverviewV834(),alerts=controlAlertsV832(),evaluation=businessEvaluationV832();const priority=tasks.overdue[0]||tasks.urgent[0]||alerts[0]||tasks.dueToday[0]||null;
    return {tasks,alerts,evaluation,priority,title:priority?.title||'Operación bajo control',detail:priority?.detail||'No existen tareas vencidas ni alertas críticas activas.'};
  }
  function dailySummaryV832(){
    const today=salesStats(1),week=salesStats(7),ev=executiveOverviewV834(),tasks=ev.tasks;
    return {date:new Date().toISOString().slice(0,10),createdAt:Date.now(),title:'Resumen ejecutivo automático',body:`Hoy se registran ${today.rows.length} venta(s) por ${money(today.revenue)}. En siete días: ${money(week.revenue)}. Salud operativa: ${ev.evaluation.score}/100 (${ev.evaluation.label}).`,facts:[`${ev.alerts.length} alerta(s) activa(s).`,`${tasks.open.length} tarea(s) abierta(s): ${tasks.overdue.length} vencida(s) y ${tasks.dueToday.length} para hoy.`,ev.priority?`Prioridad principal: ${ev.priority.title}.`:'Sin prioridades críticas activas.']};
  }
  function ensureDailySummaryV832(){
    const summary=dailySummaryV832();try{const old=JSON.parse(localStorage.getItem(dailySummaryKeyV832())||'null');if(old?.date===summary.date)return old;localStorage.setItem(dailySummaryKeyV832(),JSON.stringify(summary));queueControlStateSyncV834(`daily-summary:${summary.date}`,summary);return summary;}catch(_){return summary;}
  }
  function weekStartV835(value=new Date()){const d=new Date(value);const day=(d.getDay()+6)%7;d.setHours(0,0,0,0);d.setDate(d.getDate()-day);return d.toISOString().slice(0,10);}
  function weeklySummaryV835(){
    const current=salesStats(7),fortnight=salesStats(14),previousRevenue=Math.max(0,fortnight.revenue-current.revenue),previousRows=Math.max(0,fortnight.rows.length-current.rows.length),delta=previousRevenue>0?((current.revenue-previousRevenue)/previousRevenue*100):current.revenue>0?100:0;
    const ev=executiveOverviewV834(),top=current.byProduct?.[0],tasks=ev.tasks;
    return {weekStart:weekStartV835(),createdAt:Date.now(),title:'Resumen ejecutivo semanal',body:`En los últimos siete días se registraron ${current.rows.length} venta(s) por ${money(current.revenue)}. Frente a la semana anterior, la variación estimada es ${delta>=0?'+':''}${delta.toFixed(1)}%.`,facts:[top?`Producto con mayor movimiento: ${top.name}, ${Number(top.qty||0)} unidad(es).`:'Sin producto líder identificable esta semana.',`${ev.alerts.length} alerta(s) activa(s) y ${tasks.open.length} tarea(s) abierta(s).`,`${tasks.overdue.length} tarea(s) vencida(s); salud operativa ${ev.evaluation.score}/100.`],metrics:{currentRevenue:current.revenue,previousRevenue,currentSales:current.rows.length,previousSales:previousRows,delta:Number(delta.toFixed(1))}};
  }
  function ensureWeeklySummaryV835(force=false){
    const next=weeklySummaryV835();try{const old=JSON.parse(localStorage.getItem(weeklySummaryKeyV835())||'null');if(!force&&old?.weekStart===next.weekStart)return old;localStorage.setItem(weeklySummaryKeyV835(),JSON.stringify(next));queueControlStateSyncV834(`weekly-summary:${next.weekStart}`,next);return next;}catch(_){return next;}
  }
  function proactiveActionsV835(){
    const overview=executiveOverviewV834(),actions=[];const add=a=>{if(a&&!actions.some(x=>x.id===a.id))actions.push(a);};
    if(overview.tasks.overdue.length)add({id:'resolve-overdue',priority:'urgent',title:'Resolver tareas vencidas',detail:`${overview.tasks.overdue.length} tarea(s) requieren decisión.`,kind:'tasks',tab:'tasks'});
    overview.alerts.slice(0,5).forEach(a=>{
      if(a.id==='receivables-overdue')add({id:a.id,priority:a.priority,title:'Preparar gestión de cobranza',detail:a.detail,kind:'assistant',question:'Analiza las cobranzas vencidas y prepara la acción más prioritaria para revisión.'});
      else if(String(a.id).startsWith('production:'))add({id:a.id,priority:a.priority,title:'Preparar producción',detail:a.detail,kind:'assistant',question:a.question});
      else if(a.id==='inactive-clients')add({id:a.id,priority:a.priority,title:'Preparar seguimiento comercial',detail:a.detail,kind:'assistant',question:'Analiza los clientes inactivos y prepara un seguimiento comercial para revisión.'});
      else if(a.id==='low-margin')add({id:a.id,priority:a.priority,title:'Revisar promoción y margen',detail:a.detail,kind:'assistant',question:'Evalúa el margen actual y prepara una promoción segura para el producto más conveniente.'});
      else add({id:a.id,priority:a.priority,title:a.title,detail:a.detail,kind:'module',module:a.actionTab||'inicio'});
    });
    return actions.slice(0,6);
  }
  function readProactiveStateV835(){try{const v=JSON.parse(localStorage.getItem(proactiveStateKeyV835())||'{}');return v&&typeof v==='object'?v:{};}catch(_){return{};}}
  function saveProactiveStateV835(value){try{localStorage.setItem(proactiveStateKeyV835(),JSON.stringify(value||{}));}catch(_){}queueControlStateSyncV834('proactive-state',value||{});}
  function proactiveFingerprintV835(){const o=executiveOverviewV834();return [o.tasks.overdue.length,o.tasks.dueToday.length,o.alerts.map(x=>x.id).join('|'),o.evaluation.score].join(':');}
  function showProactiveBriefV835(force=false){
    const state=readProactiveStateV835(),today=new Date().toISOString().slice(0,10),fingerprint=proactiveFingerprintV835(),overview=executiveOverviewV834();
    if(!force&&state.date===today&&state.fingerprint===fingerprint)return;
    if(!overview.tasks.overdue.length&&!overview.alerts.some(x=>['urgent','high'].includes(x.priority)))return;
    saveProactiveStateV835({date:today,fingerprint,shownAt:Date.now()});
    window.showToast?.(`Director: ${overview.title}. Abre Control para revisar y actuar.`);
  }
  function showControlReminderV834(){
    const today=new Date().toISOString().slice(0,10);if(controlReminderShownV834===today)return;controlReminderShownV834=today;showProactiveBriefV835(false);
  }
  function updateControlIndicatorsV832(){const alerts=controlAlertsV832(),tasks=readControlTasksV832().filter(x=>['pending','in_progress'].includes(x.status)),works=readActionHistory().filter(x=>x.status==='pending'),evalData=businessEvaluationV832();const count=document.getElementById('nvAiControlCountV832');if(count)count.textContent=String(alerts.length+tasks.length);const center=document.getElementById('nvAiAdminCenterCountV840');if(center)center.textContent=String(alerts.length+tasks.length+works.length);const health=document.getElementById('nvAiStatHealthV832');if(health)health.textContent=`${evalData.score}/100`;const pending=document.getElementById('nvAiStatTasksV832');if(pending)pending.textContent=String(tasks.length);}
  function snoozeAlertV832(id,days=3){const state=readAlertStateV832();state[id]={snoozeUntil:Date.now()+days*86400000,updatedAt:Date.now()};saveAlertStateV832(state);}
  function taskGroupsV835(tasks){
    const today=new Date().toISOString().slice(0,10),tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10),open=tasks.filter(x=>['pending','in_progress'].includes(x.status));
    return {overdue:open.filter(x=>x.dueDate&&x.dueDate<today),today:open.filter(x=>x.dueDate===today),upcoming:open.filter(x=>x.dueDate>today).sort((a,b)=>String(a.dueDate).localeCompare(String(b.dueDate))),completed:tasks.filter(x=>x.status==='completed'),unscheduled:open.filter(x=>!x.dueDate),tomorrow};
  }
  function controlTaskCardV835(t){const today=new Date().toISOString().slice(0,10),late=['pending','in_progress'].includes(t.status)&&t.dueDate&&t.dueDate<today;return `<article class="${esc(t.status)} ${esc(t.priority)} ${late?'overdue':''}"><div><span>${esc(t.area||'administración')} · ${t.syncStatus==='cloud'?'nube':'pendiente'}</span><strong>${esc(t.title)}</strong><p>${esc(t.detail||'Sin detalle')}</p><small>Responsable: ${esc(t.responsible||'Administrador central')} · ${esc(t.dueDate||'sin fecha')}${late?' · VENCIDA':''}</small></div><button data-task-toggle-v832="${esc(t.id)}">${t.status==='completed'?'Reabrir':'Completar'}</button></article>`;}
  function openAdministrativeCenterV840(){
    closeActionSheet();
    const works=readActionHistory().filter(x=>x.status==='pending').slice().reverse();
    const tasks=readControlTasksV832().filter(x=>['pending','in_progress'].includes(x.status));
    const alerts=controlAlertsV832();
    const overview=executiveOverviewV834();
    const daily=ensureDailySummaryV832();
    const critical=alerts.filter(x=>['urgent','high'].includes(x.priority));
    document.body.insertAdjacentHTML('beforeend',`<div class="nvAiOverlay" id="nvAiAdminCenterOverlayV840"><section class="nvAiSheet nvAiAdminCenterV840" role="dialog" aria-modal="true" aria-labelledby="nvAiAdminCenterTitleV840"><div class="nvAiHandle"></div><button class="nvAiClose" id="nvAiAdminCenterCloseV840" type="button">×</button><div class="nvAiActionSheetHead"><div class="nvAiAvatar">${botSvg()}</div><div><h2 id="nvAiAdminCenterTitleV840">Centro Administrativo Inteligente</h2><p>Operaciones, prioridades, tareas y control en una sola vista.</p></div></div><div class="nvAiAdminPriorityV840 ${esc(overview.priority?.priority||'normal')}"><span>Prioridad actual</span><strong>${esc(overview.title)}</strong><p>${esc(overview.detail)}</p></div><div class="nvAiAdminMetricsV840"><button data-admin-v840="works"><b>${works.length}</b><span>Trabajos por aprobar</span></button><button data-admin-v840="tasks"><b>${tasks.length}</b><span>Tareas abiertas</span></button><button data-admin-v840="alerts"><b>${critical.length}</b><span>Alertas prioritarias</span></button><button data-admin-v840="evaluation"><b>${overview.evaluation.score}</b><span>Salud /100</span></button></div><article class="nvAiAdminSummaryV840"><span>Resumen automático</span><strong>${esc(daily.title)}</strong><p>${esc(daily.body)}</p><button type="button" data-admin-v840="summary">Ver resumen completo</button></article><section class="nvAiAdminWorkPreviewV840"><div><strong>Operaciones preparadas</strong><small>Ninguna se ejecuta sin tu aprobación.</small></div>${works.length?works.slice(0,4).map(x=>`<article><div><b>${esc(x.label||x.type)}</b><small>${esc(x.clientName||x.detail||'Pendiente de revisión')}</small></div><span>Pendiente</span></article>`).join(''):'<p>No hay operaciones pendientes de aprobación.</p>'}<button class="btn block" type="button" data-admin-v840="works">Abrir trabajos del asistente</button></section></section></div>`);
    const overlay=document.getElementById('nvAiAdminCenterOverlayV840');
    const close=()=>overlay?.remove();
    document.getElementById('nvAiAdminCenterCloseV840')?.addEventListener('click',close);
    overlay?.addEventListener('click',event=>{if(event.target===overlay)close();});
    overlay?.querySelectorAll('[data-admin-v840]').forEach(button=>button.addEventListener('click',()=>{
      const target=button.dataset.adminV840;close();
      if(target==='works')return showActionHistory();
      if(target==='tasks')return openControlCenterV832('tasks');
      if(target==='alerts')return openControlCenterV832('alerts');
      if(target==='evaluation')return openControlCenterV832('evaluation');
      if(target==='summary')return openControlCenterV832('summary');
    }));
  }

  function openControlCenterV832(initial='overview'){
    closeActionSheet();let tab=initial;
    const render=()=>{
      const root=document.getElementById('nvAiControlBodyV832');if(!root)return;
      const alerts=controlAlertsV832(),tasks=readControlTasksV832().slice().sort((a,b)=>String(a.status).localeCompare(String(b.status))||String(a.dueDate).localeCompare(String(b.dueDate))),ev=businessEvaluationV832(),summary=ensureDailySummaryV832(),weekly=ensureWeeklySummaryV835(),overview=executiveOverviewV834(),proactive=proactiveActionsV835(),groups=taskGroupsV835(tasks);
      document.querySelectorAll('[data-control-tab-v832]').forEach(b=>b.classList.toggle('active',b.dataset.controlTabV832===tab));
      if(tab==='overview'){
        root.innerHTML=`<section class="nvAiExecutiveOverviewV834"><div class="nvAiExecutivePriorityV834 ${overview.priority?.priority||'normal'}"><span>Prioridad del día</span><strong>${esc(overview.title)}</strong><p>${esc(overview.detail)}</p></div><div class="nvAiExecutiveMetricsV834"><div><b>${overview.tasks.overdue.length}</b><span>Vencidas</span></div><div><b>${overview.tasks.dueToday.length}</b><span>Para hoy</span></div><div><b>${overview.alerts.filter(x=>x.priority==='urgent').length}</b><span>Críticas</span></div><div><b>${overview.evaluation.score}</b><span>Salud /100</span></div></div><section class="nvAiProactiveActionsV835"><div><span>Acciones recomendadas</span><small>El Director prepara; tú revisas y apruebas.</small></div>${proactive.map(a=>`<article class="${esc(a.priority||'normal')}"><div><strong>${esc(a.title)}</strong><p>${esc(a.detail)}</p></div><button data-proactive-action-v835="${esc(a.id)}">Preparar</button></article>`).join('')||'<p class="nvAiNoRec">No existen acciones urgentes para preparar.</p>'}</section><button class="btn outline block" id="nvAiSyncControlV834">Sincronizar ahora</button><small class="nvAiControlSyncLineV834"><i data-control-sync-v834 data-state="${esc(controlSyncStateV834.status)}">${controlSyncStateV834.status==='online'?'Sincronizado':controlSyncStateV834.status==='syncing'?'Sincronizando…':controlSyncStateV834.status==='setup'?'Falta activar nube':'Modo local'}</i>${controlSyncStateV834.lastSyncAt?` · ${new Date(controlSyncStateV834.lastSyncAt).toLocaleString('es-BO')}`:''}</small></section>`;
      }else if(tab==='alerts'){
        root.innerHTML=alerts.length?alerts.map(a=>`<article class="nvAiControlAlertV832 ${a.priority}"><div><span>${a.priority==='urgent'?'Crítica':a.priority==='high'?'Alta':'Normal'}</span><strong>${esc(a.title)}</strong><p>${esc(a.detail)}</p></div><div class="nvAiControlActionsV832"><button data-alert-prepare-v835="${esc(a.id)}">Preparar acción</button><button data-alert-task-v832="${esc(a.id)}">Crear tarea</button><button data-alert-open-v832="${esc(a.actionTab||'inicio')}">Abrir módulo</button><button data-alert-snooze-v832="${esc(a.id)}">Posponer 3 días</button></div></article>`).join(''):'<div class="v7Empty small"><h3>Sin alertas activas</h3><p>No se detectaron condiciones prioritarias con los datos actuales.</p></div>';
      }else if(tab==='tasks'){
        const groupHtml=(title,rows)=>rows.length?`<section class="nvAiTaskGroupV835"><h3>${esc(title)} <b>${rows.length}</b></h3><div class="nvAiControlTaskListV832">${rows.map(controlTaskCardV835).join('')}</div></section>`:'';
        root.innerHTML=`<div class="nvAiTaskToolbarV834"><button class="btn block" id="nvAiNewTaskV832">+ Nueva tarea</button><button class="btn outline" id="nvAiSyncTasksV834">↻ Sincronizar</button></div>${groupHtml('Vencidas',groups.overdue)}${groupHtml('Para hoy',groups.today)}${groupHtml('Próximas',groups.upcoming)}${groupHtml('Sin fecha',groups.unscheduled)}${groupHtml('Completadas',groups.completed)}${tasks.length?'':'<p>Sin tareas registradas.</p>'}`;
      }else if(tab==='evaluation'){
        root.innerHTML=`<div class="nvAiEvaluationHeroV832"><span>Salud operativa</span><strong>${ev.score}/100</strong><b>${esc(ev.label)}</b><small>${esc(ev.note)}</small></div><div class="nvAiEvaluationGridV832">${ev.dimensions.map(x=>`<div><span>${esc(x.name)}</span><b>${x.score}</b><i><em style="width:${x.score}%"></em></i></div>`).join('')}</div>`;
      }else{
        root.innerHTML=`<div class="nvAiSummarySwitchV835"><button class="active" data-summary-kind-v835="daily">Diario</button><button data-summary-kind-v835="weekly">Semanal</button></div><article class="nvAiDailySummaryV832" id="nvAiDailyCardV835"><span>${new Date(summary.createdAt).toLocaleString('es-BO')}</span><h3>${esc(summary.title)}</h3><p>${esc(summary.body)}</p><ul>${summary.facts.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><button class="btn outline block" id="nvAiRefreshSummaryV832">Regenerar resumen diario</button></article><article class="nvAiDailySummaryV832 hidden" id="nvAiWeeklyCardV835"><span>Semana desde ${esc(weekly.weekStart)}</span><h3>${esc(weekly.title)}</h3><p>${esc(weekly.body)}</p><div class="nvAiWeeklyMetricsV835"><div><small>Esta semana</small><b>${money(weekly.metrics.currentRevenue)}</b></div><div><small>Anterior</small><b>${money(weekly.metrics.previousRevenue)}</b></div><div><small>Variación</small><b>${weekly.metrics.delta>=0?'+':''}${weekly.metrics.delta}%</b></div></div><ul>${weekly.facts.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><button class="btn outline block" id="nvAiRefreshWeeklyV835">Regenerar resumen semanal</button></article>`;
      }
      bind(proactive,overview);
    };
    const runProactive=(action)=>{if(!action)return;if(action.kind==='tasks'){tab='tasks';return render();}closeActionSheet();if(action.kind==='assistant'){window.navigateTo?.('asistente-ia');setTimeout(()=>ask(action.question),100);}else window.navigateTo?.(action.module||'inicio');};
    const bind=(proactive,overview)=>{
      document.querySelectorAll('[data-proactive-action-v835]').forEach(b=>b.onclick=()=>runProactive(proactive.find(x=>x.id===b.dataset.proactiveActionV835)));
      document.querySelectorAll('[data-alert-prepare-v835]').forEach(b=>b.onclick=()=>{const action=proactive.find(x=>x.id===b.dataset.alertPrepareV835);runProactive(action||{kind:'module',module:controlAlertsV832(true).find(x=>x.id===b.dataset.alertPrepareV835)?.actionTab});});
      document.querySelectorAll('[data-alert-task-v832]').forEach(b=>b.onclick=()=>{const a=controlAlertsV832(true).find(x=>x.id===b.dataset.alertTaskV832);if(a){upsertControlTaskV832({id:`alert-task:${a.id}`,title:a.title,detail:a.detail,priority:a.priority,responsible:'Administrador central',area:a.area,source:'alert'});window.showToast?.('Tarea creada y preparada para sincronizar.');tab='tasks';render();}});
      document.querySelectorAll('[data-alert-open-v832]').forEach(b=>b.onclick=()=>{closeActionSheet();window.navigateTo?.(b.dataset.alertOpenV832);});
      document.querySelectorAll('[data-alert-snooze-v832]').forEach(b=>b.onclick=()=>{snoozeAlertV832(b.dataset.alertSnoozeV832,3);render();});
      document.querySelectorAll('[data-task-toggle-v832]').forEach(b=>b.onclick=()=>{const rows=readControlTasksV832();const t=rows.find(x=>String(x.id)===String(b.dataset.taskToggleV832));if(t){t.status=t.status==='completed'?'pending':'completed';t.updatedAt=Date.now();t.syncStatus='pending';saveControlTasksV832(rows);render();}});
      document.getElementById('nvAiNewTaskV832')?.addEventListener('click',()=>openActionReview({type:'create_task',label:'Crear tarea',taskTitle:'',taskResponsible:'Administrador central',taskPriority:'normal',taskDueDate:new Date().toISOString().slice(0,10),summary:'Registrar una tarea interna para seguimiento.'}));
      document.getElementById('nvAiRefreshSummaryV832')?.addEventListener('click',()=>{const next=dailySummaryV832();try{localStorage.setItem(dailySummaryKeyV832(),JSON.stringify(next));}catch(_){}queueControlStateSyncV834(`daily-summary:${next.date}`,next);render();});
      document.getElementById('nvAiRefreshWeeklyV835')?.addEventListener('click',()=>{ensureWeeklySummaryV835(true);render();});
      document.querySelectorAll('[data-summary-kind-v835]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-summary-kind-v835]').forEach(x=>x.classList.toggle('active',x===b));document.getElementById('nvAiDailyCardV835')?.classList.toggle('hidden',b.dataset.summaryKindV835!=='daily');document.getElementById('nvAiWeeklyCardV835')?.classList.toggle('hidden',b.dataset.summaryKindV835!=='weekly');});
      document.getElementById('nvAiSyncControlV834')?.addEventListener('click',async()=>{await syncControlCenterV834({silent:false});render();});
      document.getElementById('nvAiSyncTasksV834')?.addEventListener('click',async()=>{await syncControlCenterV834({silent:false});render();});
    };
    document.body.insertAdjacentHTML('beforeend',`<div class="nvAiOverlay" id="nvAiActionOverlay"><section class="nvAiSheet nvAiActionSheet nvAiControlSheetV832" role="dialog" aria-modal="true"><div class="nvAiHandle"></div><button class="nvAiClose" id="nvAiActionClose" type="button">×</button><div class="nvAiActionSheetHead"><div class="nvAiAvatar">${botSvg()}</div><div><h2>Director Ejecutivo Proactivo</h2><p>Detecta, prioriza y prepara acciones. Nada se ejecuta sin tu aprobación.</p><small data-control-sync-v834 data-state="${esc(controlSyncStateV834.status)}">${controlSyncStateV834.status==='online'?'Sincronizado':controlSyncStateV834.status==='syncing'?'Sincronizando…':controlSyncStateV834.status==='setup'?'Falta activar nube':'Modo local'}</small></div></div><div class="nvAiControlTabsV832"><button data-control-tab-v832="overview">Hoy</button><button data-control-tab-v832="alerts">Alertas</button><button data-control-tab-v832="tasks">Agenda</button><button data-control-tab-v832="evaluation">Evaluación</button><button data-control-tab-v832="summary">Resúmenes</button></div><div id="nvAiControlBodyV832"></div></section></div>`);
    document.getElementById('nvAiActionClose').onclick=closeActionSheet;document.getElementById('nvAiActionOverlay').onclick=e=>{if(e.target.id==='nvAiActionOverlay')closeActionSheet();};document.querySelectorAll('[data-control-tab-v832]').forEach(b=>b.onclick=()=>{tab=b.dataset.controlTabV832;render();});render();syncControlCenterV834({silent:true}).then(render).catch(()=>{});
  }
  function waitForV832(test,callback,attempt=0){if(test())return callback();if(attempt>=12)return callback(new Error('La ventana tardó demasiado en abrir.'));setTimeout(()=>waitForV832(test,callback,attempt+1),80);}
  async function openPromotionDraftV832(action){
    try { if (window.ensureCommercialRulesModuleV9) await ensureCommercialRulesModuleV9(); }
    catch (_) { return window.showToast?.('El módulo de promociones no está disponible.','error'); }
    window.navigateTo?.('reglas-comerciales');
    waitForV832(()=>typeof window.openPromotionFormV807==='function',(loadError)=>{if(loadError)return window.showToast?.('El módulo de promociones no está disponible.','error');window.openPromotionFormV807();waitForV832(()=>!!document.getElementById('nv807PromoName'),(formError)=>{if(formError)return window.showToast?.('No se pudo preparar la promoción.','error');const product=(dataset().products||[]).find(p=>String(p.id)===String(action.productId||action.items?.[0]?.productId));const set=(id,value)=>{const el=document.getElementById(id);if(el){el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}};set('nv807PromoName',action.promotionName||`Promoción ${product?.name||'Natura Vida'}`);set('nv807PromoPercent',Number(action.promotionPercent||5));set('nv807PromoActive','0');set('nv807PromoScope','product');set('nv807PromoProduct',product?.id||'');set('nv807PromoStart',action.startsAt||new Date().toISOString().slice(0,10));const end=new Date();end.setDate(end.getDate()+Math.max(1,Number(action.durationDays||7)));set('nv807PromoEnd',action.endsAt||end.toISOString().slice(0,10));set('nv807PromoNote',action.note||'Promoción preparada por el Director Comercial IA. Está pausada para revisar margen y activarla manualmente.');window.showToast?.('Promoción preparada en estado pausado. Revisa y guarda.');});});
  }
  function openProductionDraftV832(action){
    window.navigateTo?.('produccion');
    waitForV832(()=>typeof window.openProductionOrderFormV740==='function',(loadError)=>{if(loadError)return window.showToast?.('El módulo de producción no está disponible.','error');window.openProductionOrderFormV740();waitForV832(()=>!!document.getElementById('orderProductV740'),(formError)=>{if(formError)return window.showToast?.('No se pudo preparar la orden de producción.','error');const set=(id,value)=>{const el=document.getElementById(id);if(el){el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}};set('orderProductV740',action.productId||action.items?.[0]?.productId||'');set('orderOutputV740',Number(action.productionQuantity||action.items?.[0]?.quantity||1));set('orderNoteV740',action.note||'Orden preparada por el Director Comercial IA. Revisar insumos antes de crear.');window.showToast?.('Orden de producción preparada. Revisa insumos y guarda.');});});
  }

  function clientCommercialRows(){
    return memoAiCalcV9('client-commercial',()=>{
    const {clients,sales}=dataset();
    const rs=receivableStats();
    const balanceByClient=new Map();
    rs.open.forEach(x=>{
      const amount=Number(x.balance||0);
      const idKey=String(x.clientId||'');
      const nameKey=normalizedName(x.clientName||x.customerName||'');
      if(idKey) balanceByClient.set(idKey,(balanceByClient.get(idKey)||0)+amount);
      if(nameKey) balanceByClient.set(nameKey,(balanceByClient.get(nameKey)||0)+amount);
    });
    return clients.map(c=>{
      const own=sales.filter(x=>String(x.clientId||'')===String(c.id||''));
      const last=Math.max(0,...own.map(x=>dateMs(x.date||x.createdAt)));
      const revenue=own.reduce((a,x)=>a+(Number(x.total)||0),0);
      const idKey=String(c.id||''); const nameKey=normalizedName(c.name||c.businessName||'');
      const balance=Math.max(balanceByClient.get(idKey)||0,balanceByClient.get(nameKey)||0);
      return {name:clampText(c.name||c.businessName||'Cliente',90),sales:own.length,revenue:Number(revenue.toFixed(2)),daysSinceLast:last?daysSince(last):null,balance:Number(balance.toFixed(2)),region:clampText(c.regionName||c.region||c.city||'',50)};
    });
    });
  }
  function aiContextScopeV9(question=''){
    const q=normalizedName(question);
    const scope=new Set();
    const add=(...items)=>items.forEach(x=>scope.add(x));
    if(/venta|vendid|utilidad|ganancia|margen|ingreso|factur|producto.*vend|recibo|cotiz/.test(q)) add('sales','inventory','customers');
    if(/stock|inventar|producto|precio|costo|mayorista|represent/.test(q)) add('inventory');
    if(/cliente|seguimiento|inactiv|comprador/.test(q)) add('customers','sales');
    if(/cobran|deuda|debe|saldo|pago|moros|cuenta/.test(q)) add('receivables','customers');
    if(/finanz|egreso|gasto|caja|rentab/.test(q)) add('finance','sales');
    if(/produccion|producir|insumo|materia prima|lote/.test(q)) add('production','inventory','sales');
    if(/regla|descuento|promocion|promoción|margen minimo|margen mínimo/.test(q)) add('rules','inventory');
    if(/tarea|prioridad|alerta|resumen|negocio|empresa|como va|cómo va|situacion|situación|general/.test(q)) add('overview');
    if(!scope.size) add('overview');
    if(scope.has('overview')) add('sales','inventory','customers','receivables');
    return scope;
  }

  function businessSnapshot(question=''){
    const scope=aiContextScopeV9(question);
    const needSales=scope.has('sales')||scope.has('overview')||scope.has('production');
    const needInventory=scope.has('inventory')||scope.has('overview')||scope.has('production');
    const needCustomers=scope.has('customers')||scope.has('overview');
    const needReceivables=scope.has('receivables')||scope.has('overview');
    const today=needSales?salesStats(1):{rows:[],revenue:0,cost:0,profit:0,margin:0,units:0,byProduct:[]};
    const week=needSales?salesStats(7):{rows:[],revenue:0,cost:0,profit:0,margin:0,units:0,byProduct:[]};
    const month=needSales?salesStats(30):{rows:[],revenue:0,cost:0,profit:0,margin:0,units:0,byProduct:[]};
    const ss=needInventory?stockStats():{critical:[],negative:[],total:0};
    const rs=needReceivables?receivableStats():{open:[],total:0,overdue:[],historical:[]};
    const clients=needCustomers?clientCommercialRows():[];
    const productRows=month.byProduct.slice(0,12).map(x=>({name:clampText(x.name,90),units:Number(x.qty||0),revenue:Number(x.revenue.toFixed(2)),profit:Number((x.revenue-x.cost).toFixed(2)),margin:Number((x.revenue?((x.revenue-x.cost)/x.revenue*100):0).toFixed(1))}));
    const productMap=new Map((dataset().products||[]).map(p=>[normalizedName(p.name),p]));
    productRows.forEach(x=>{ const p=productMap.get(normalizedName(x.name))||{}; x.stock=Number(p.stock||0); x.price=productPriceV827(p); x.cost=productCostV827(p); });
    const topClients=clients.sort((a,b)=>(b.balance-a.balance)||(b.revenue-a.revenue)).slice(0,14);
    const receivables=rs.open.slice().sort((a,b)=>Number(b.balance||0)-Number(a.balance||0)).slice(0,14).map(x=>({client:clampText(x.clientName||x.customerName||'Cliente',90),balance:Number(Number(x.balance||0).toFixed(2)),paid:Number(Number(x.paid||0).toFixed(2)),daysOverdue:Math.max(0,daysSince(x.dueDate||x.originalDate||x.date)),historical:!!x.historical}));
    const settings=dataset().settings||{};
    return {
      generatedAt:new Date().toISOString(),
      localCoreConfirmedAt:window.NVCoreSyncEvidence?.userId===window.AppState?.session?.userId?window.NVCoreSyncEvidence?.confirmedAt||null:null,
      context:{tab:assistantContext.tab,label:assistantContext.label,questionTopic:clampText(question,140),scope:[...scope]},
      privacy:{phonesExcluded:true,addressesExcluded:true,emailsExcluded:true,rawReceiptsExcluded:true},
      metrics:{
        auditSignals:(()=>{try{return auditSignalsV11();}catch(_){return null;}})(),
        today:{operations:today.rows.length,revenue:Number(today.revenue.toFixed(2)),profit:Number(today.profit.toFixed(2)),margin:Number(today.margin.toFixed(1))},
        sevenDays:{operations:week.rows.length,revenue:Number(week.revenue.toFixed(2)),profit:Number(week.profit.toFixed(2)),margin:Number(week.margin.toFixed(1))},
        thirtyDays:{operations:month.rows.length,revenue:Number(month.revenue.toFixed(2)),profit:Number(month.profit.toFixed(2)),margin:Number(month.margin.toFixed(1)),units:month.units},
        receivables:{operations:rs.open.length,total:Number(rs.total.toFixed(2)),overdue:rs.overdue.length,historical:rs.historical.length},
        inventory:{products:ss.total,critical:ss.critical.length,negative:ss.negative.length},
        customers:needCustomers?{total:(dataset().clients||[]).length,inactive30Days:clientStats().inactive.length,incomplete:clientStats().incomplete.length}:{total:0,inactive30Days:0,incomplete:0}
      },
      commercialRules:(scope.has('rules')||scope.has('overview'))?{minimumMargin:Number(settings.minMargin??settings.minimumMargin??25)||25,maximumDiscount:Number(settings.maxDiscount??settings.maximumDiscount??10)||10,currency:'BOB'}:null,
      topProducts:productRows,
      catalogProducts:needInventory?(dataset().products||[]).filter(p=>p.status!=='archived').slice(0,40).map(p=>({name:clampText(p.name||'Producto',100),presentation:clampText(p.presentation||p.packageType||'',50),stock:Number(p.stock||0),price:productPriceV827(p),cost:productCostV827(p)})):[],
      criticalStock:ss.critical.slice(0,12).map(p=>({name:clampText(p.name||'Producto',90),stock:Number(p.stock||0),price:productPriceV827(p),cost:productCostV827(p)})),
      customersForFollowUp:topClients,
      topReceivables:receivables,
      focusedAccount:(()=>{const a=focusedAccountContext();return a?{client:clampText(a.name||'Cliente',90),totalBought:Number(Number(a.totalBought||0).toFixed(2)),totalPaid:Number(Number(a.totalPaid||0).toFixed(2)),totalDebt:Number(Number(a.totalDebt||0).toFixed(2)),pendingOperations:Number(a.pendingCount||0),daysLate:Number(a.daysLate||0),oldestDebtDate:a.oldestDebtDate?new Date(Number(a.oldestDebtDate)).toISOString().slice(0,10):null,lastPaymentDate:a.lastPaymentDate?new Date(Number(a.lastPaymentDate)).toISOString().slice(0,10):null}:null;})(),
      alerts:scope.has('overview')?controlAlertsV832().slice(0,10).map(x=>({level:x.priority,title:clampText(x.title,100),detail:clampText(x.detail,180)})):[],
      control:scope.has('overview')?{evaluation:businessEvaluationV832(),dailySummary:dailySummaryV832(),weeklySummary:weeklySummaryV835(),proactiveActions:proactiveActionsV835().map(x=>({priority:x.priority,title:x.title,detail:x.detail})),pendingTasks:readControlTasksV832().filter(x=>['pending','in_progress'].includes(x.status)).slice(0,20),production:productCommercialHealthV832().filter(x=>x.suggested>0).slice(0,12).map(x=>({product:x.product.name,stock:x.stock,coverageDays:Number(x.coverage===999?999:x.coverage.toFixed(1)),suggestedProduction:x.suggested,openPlanned:x.openPlanned}))}:null
    };
  }
  function conversationForEngine(){
    return readConversation().slice(-8).map(x=>x.role==='user'?{role:'user',text:clampText(x.text,600)}:{role:'assistant',text:clampText(`${x.response?.title||''}. ${String(x.response?.body||'').replace(/<[^>]*>/g,' ')}`,700)});
  }
  function normalizeEngineResponse(data){
    const a=data?.answer||{};const draftRaw=a.draft_action&&typeof a.draft_action==='object'?a.draft_action:null;const draftType=String(draftRaw?.type||a.intent||'analysis');const operational=['prepare_sale','create_quote','create_payment_plan','register_payment','generate_receipt','seller_settlement','prepare_promotion','prepare_production','create_task'].includes(draftType);
    const facts=(Array.isArray(a.facts)?a.facts:[]).slice(0,operational?3:6).map(x=>clampText(x,220)).filter(Boolean);
    const rec=(Array.isArray(a.recommendations)?a.recommendations:[]).slice(0,operational?2:5).map(x=>clampText(x,240)).filter(Boolean);
    const risks=(Array.isArray(a.risks)?a.risks:[]).slice(0,operational?2:4).map(x=>clampText(x,220)).filter(Boolean);
    const next=(Array.isArray(a.next_questions)?a.next_questions:[]).slice(0,operational?2:4).map(x=>clampText(x,150)).filter(Boolean);
    const tabMap={ventas:'historial',clientes:'clientes',inventario:'inventario',cobranzas:'por-cobrar','reglas-comerciales':'reglas-comerciales',territorio:'territorio',finanzas:'egresos',rendicion:'rendicion-caja'};
    const area=String(a.action_area||'none');const action=tabMap[area]?{label:`Abrir ${area.replace('-',' ')}`,tab:tabMap[area]}:null;
    const missingFields=(Array.isArray(a.missing_fields)?a.missing_fields:[]).map(friendlyMissingFieldV829).filter(Boolean).filter(field=>!(['prepare_sale','create_quote'].includes(draftType)&&isNonBlockingSaleFieldV829(field)));
    const bodyParts=[safeHtml(a.summary||'Análisis completado con los datos disponibles.')];if(missingFields.length)bodyParts.push(`<span class="nvAiMissingV825">Para continuar necesito: ${esc(missingFields.join(', '))}.</span>`);
    return {title:clampText(a.title||'Análisis inteligente',100),body:bodyParts.join('<br>'),list:[...facts.map(x=>`Dato: ${x}`),...rec.map(x=>`Sugerencia: ${x}`),...risks.map(x=>`Riesgo: ${x}`)],suggestions:next,action,intent:clampText(a.intent||'analysis',60),missingFields,draftAction:draftRaw?{type:clampText(draftRaw.type||'none',60),client_query:clampText(draftRaw.client_query||'',100),amount:Number(draftRaw.amount)||0,installment_amount:Number(draftRaw.installment_amount)||0,frequency:clampText(draftRaw.frequency||'',30),start_date:clampText(draftRaw.start_date||'',20),note:clampText(draftRaw.note||'',240),payment_method:clampText(draftRaw.payment_method||'',20),sale_type:clampText(draftRaw.sale_type||'',30),discount_percent:Number(draftRaw.discount_percent)||0,quantity:Number(draftRaw.quantity)||0,priority:clampText(draftRaw.priority||'',20),due_date:clampText(draftRaw.due_date||'',20),task_title:clampText(draftRaw.task_title||'',140),responsible:clampText(draftRaw.responsible||'',120),items:Array.isArray(draftRaw.items)?draftRaw.items.slice(0,8).map(it=>({product_query:clampText(it?.product_query||'',120),quantity:Math.max(1,Math.min(999,Number(it?.quantity)||1)),discount_amount:Number(it?.discount_amount)||0,discount_percent:Number(it?.discount_percent)||0,final_unit_price:Number(it?.final_unit_price)||0})):[]}:null,confidence:['alta','media','baja'].includes(String(a.confidence))?String(a.confidence):'media',engine:'external',model:clampText(data?.model||engineState.model,60),usage:data?.usage||null,privacy:data?.privacy||{snapshotOnly:true},operationalIntent:operational};
  }
  function shapeOperationalResponseV829(question,response){
    const draft=resolveDraftActionV829(question,response);if(!['prepare_sale','create_quote'].includes(draft.type))return response;
    const base={...response,draftAction:draft,missingFields:draft.missingFields};
    if(draft.missingFields.length)return {...base,title:draft.type==='create_quote'?'Completemos la cotización':'Completemos la venta',body:`Puedo preparar el trabajo, pero necesito: <b>${esc(draft.missingFields.join(' y '))}</b>.`,list:[],suggestions:[],operationalReady:false};
    const units=draft.items.reduce((n,x)=>n+Number(x.quantity||0),0);const total=draft.items.reduce((n,x)=>n+Number(x.quantity||0)*Number((x.manualPrice ?? x.unitPrice) || 0),0);const stockOk=draft.items.every(x=>Number(x.stock||0)>=Number(x.quantity||0));const clientText=draft.clientName?` para <b>${esc(draft.clientName)}</b>`:'';
    return {...base,title:draft.type==='create_quote'?'Cotización lista para revisar':'Venta y recibo listos para revisar',body:`Preparé ${units} unidad(es)${clientText}. ${total>0?`Total estimado: <b>${money(total)}</b>.`:''} La forma de pago se elegirá al confirmar y el recibo se generará después de guardar la venta.`,cards:[['Cliente',draft.clientName||'Por definir'],['Unidades',units],['Total estimado',total>0?money(total):'Revisar precio'],['Stock',stockOk?'Disponible':'Revisar']],list:draft.items.map(x=>`${x.quantity} × ${x.productName} · ${money(x.manualPrice??x.unitPrice)}${Number(x.manualPrice)>0&&Number(x.manualPrice)!==Number(x.unitPrice)?` (antes ${money(x.unitPrice)})`:''} · stock ${x.stock}`),suggestions:[],operationalReady:true};
  }
  async function checkEngine(force=false){
    if(verifiedReaderOnlyV131())return null;
    syncEngineActorV131();
    if(!adminAllowed()) return engineState;
    if(!externalEngineAllowed()){engineState={...engineState,mode:'local',configured:false,responseVerified:false,checkedAt:0,usage:null,message:geminiIntentAllowedV1322()?'El motor local responde. Gemini puede interpretar algunas consultas; se indica si intervino.':'El análisis funciona sin proveedor externo.'};updateEngineUI();return engineState;}
    if(!navigator.onLine){engineState={...engineState,mode:'unavailable',responseVerified:false,checkedAt:0,message:'Sin internet. El análisis local sigue disponible.'};updateEngineUI();return engineState;}
    if(engineHealthRequestV131)return engineHealthRequestV131;
    if(!force && engineState.checkedAt && Date.now()-engineState.checkedAt<ENGINE_HEALTH_TTL) return engineState;
    const sb=getSupabaseForAI();
    if(!sb?.functions?.invoke){return engineUnavailableV131('No se pudo verificar el motor. El análisis local sigue disponible.');}
    engineState={...engineState,mode:'checking',message:'Comprobando motor IA'}; updateEngineUI();
    const user=userKey();
    const request=(async()=>{
      try{
        const result=await withTimeout(sb.functions.invoke(AI_FUNCTION_NAME,{body:{action:'health'}}),4000);
        if(!adminAllowed()||user!==userKey())return engineState;
        if(result?.error||result?.data?.ok!==true||typeof result.data.configured!=='boolean')return engineUnavailableV131();
        const {configured,migrationReady,model,usage}=result.data;
        const mode=configured?(migrationReady?'external':'unavailable'):'local';
        engineState={mode,configured,migrationReady:!!migrationReady,responseVerified:false,model:model||engineState.model,checkedAt:Date.now(),usage:mode==='external'?usage||null:null,message:mode==='external'?'Hay un proveedor configurado; falta confirmar una respuesta.':configured?'El motor aún no está listo. Puedes seguir con el análisis local.':'No hay un proveedor externo conectado. Puedes seguir con el análisis local.'};
        updateEngineUI();return engineState;
      }catch(_){return adminAllowed()&&user===userKey()?engineUnavailableV131():engineState;}
    })().finally(()=>{if(engineHealthRequestV131===request)engineHealthRequestV131=null;});
    engineHealthRequestV131=request;
    return request;
  }
  function engineUnavailableV131(message='El motor externo no está disponible. Puedes seguir con el análisis local.'){
    engineState={...engineState,mode:'unavailable',responseVerified:false,checkedAt:Date.now(),usage:null,message};
    updateEngineUI();return engineState;
  }
  async function answerWithEngine(question){
    if(!externalEngineAllowed()||!adminAllowed())throw new Error('Modo local sin envío externo de datos');
    const user=userKey();
    const health=await checkEngine(false);
    if(health.mode!=='external'||!adminAllowed()||user!==userKey()) throw new Error(health.message||'Motor externo no disponible.');
    const sb=getSupabaseForAI();
    let result;
    try{result=await withTimeout(sb.functions.invoke(AI_FUNCTION_NAME,{body:{action:'chat'}}),7000);}
    catch(_){if(adminAllowed()&&user===userKey())engineUnavailableV131();throw Error('El motor externo no respondió.');}
    if(!adminAllowed()||user!==userKey())throw Error('La sesión del asistente cambió.');
    if(result?.error||!result?.data?.ok||!result.data.answer||typeof result.data.answer!=='object'){
      engineUnavailableV131();throw Error('El motor externo no devolvió una respuesta válida.');
    }
    engineState={...engineState,mode:'external',configured:true,migrationReady:true,responseVerified:true,model:result.data.model||engineState.model,usage:result.data.usage||engineState.usage,checkedAt:Date.now(),message:'Última consulta externa respondida correctamente.'};
    updateEngineUI();
    return shapeOperationalResponseV829(question,normalizeEngineResponse(result.data));
  }
  function updateEngineUI(){
    const chatBadge=document.getElementById('nvAiChatEngineV131');if(chatBadge)chatBadge.textContent=engineLabel();
    const badge=document.getElementById('nvAiEngineBadge');
    if(badge){ badge.className=`nvAiEngineBadge ${engineClass()}`; badge.innerHTML=`<i></i><span>${esc(engineLabel())}</span>`; badge.title=engineState.message||engineLabel(); }
    const usage=document.getElementById('nvAiUsage');
    if(usage){ const u=engineState.usage; usage.textContent=engineState.mode==='external'&&engineState.responseVerified&&u&&Number.isFinite(Number(u.used))?`${u.used}/${u.limit} consultas hoy`:engineState.message; }
    document.querySelectorAll?.('.nvAiEngineMini').forEach(el=>{ el.className=`nvAiEngineMini ${engineClass()}`; el.textContent=engineLabel(); });
  }

  function discountSimulation(product,percent=5,qty=1){
    if(!product) return null; const price=productPriceV827(product); const cost=productCostV827(product); const pct=Math.max(0,Math.min(100,Number(percent)||0)); const final=price*(1-pct/100); const profit=(final-cost)*qty; const margin=final?((final-cost)/final*100):0; const settings=dataset().settings||{}; const minMargin=Number(settings.minMargin??settings.minimumMargin??25)||25; return {price,cost,pct,final,profit,margin,minMargin,allowed:margin>=minMargin};
  }

  function readActionHistory(){
    try{const rows=JSON.parse(localStorage.getItem(actionHistoryKey())||'[]');return (Array.isArray(rows)?rows:[]).slice(-MAX_ACTION_HISTORY);}catch(_){return [];}
  }
  function saveActionHistory(rows){try{localStorage.setItem(actionHistoryKey(),JSON.stringify((rows||[]).slice(-MAX_ACTION_HISTORY)));}catch(_){}}
  function recordAction(action,status='confirmed',detail=''){
    const rows=readActionHistory();action.workId=action.workId||uid();const next={id:action.workId,type:action.type,label:action.label||action.type,status,detail:clampText(detail,240),clientId:action.clientId||'',clientName:action.clientName||'',at:Date.now()};const index=rows.findIndex(x=>String(x.id)===String(action.workId));if(index>=0)rows[index]={...rows[index],...next};else rows.push(next);saveActionHistory(rows);updateActionCount();return next;
  }
  function updateActionCount(){const el=document.getElementById('nvAiActionCount');if(el)el.textContent=String(readActionHistory().filter(x=>x.status==='pending').length);}
  function normalizedPhoneForWa(phone){let digits=String(phone||'').replace(/\D/g,'');if(!digits)return'';if(digits.startsWith('00'))digits=digits.slice(2);if(digits.length===8)digits='591'+digits;if(digits.startsWith('0')&&digits.length===9)digits='591'+digits.slice(1);return digits;}
  function clientMessage(kind,client,account){
    const name=client?.name||client?.businessName||account?.name||'cliente';
    if(kind==='collection') return `Buenas tardes, ${name}. Le escribimos de Natura Vida Bolivia para compartirle el estado actualizado de su cuenta. El saldo pendiente registrado es ${money(account?.totalDebt||0)}. Podemos coordinar el pago o revisar el detalle de sus operaciones. Gracias por su atención.`;
    return `Buenas tardes, ${name}. Esperamos que se encuentre muy bien. Queríamos consultar si necesita reponer sus productos Natura Vida. Podemos prepararle una cotización y coordinar la entrega.`;
  }
  function buildActionProposals(question,response={}){
    const q=normalizedName(question);const account=focusedAccountContext();const client=focusedClientRecord()||resolveClientFromText(question);const actions=[];
    if(detectSalesOpV11(question)&&!salesOpsProposalV11(question))return [];
    const add=a=>{if(a&&!actions.some(x=>x.type===a.type&&String(x.clientId||'')===String(a.clientId||'')))actions.push(a);};
    const opsV11=salesOpsProposalV11(question);if(opsV11)return [opsV11];
    const draft=resolveDraftActionV825(question,response);
    if(draft.type!=='none'&&!draft.missingFields.length){
      if(draft.type==='create_payment_plan')add({type:'create_payment_plan',label:'Preparar plan de pagos',clientId:draft.clientId,clientName:draft.clientName,installmentAmount:draft.installmentAmount,frequency:draft.frequency,startDate:draft.startDate,note:draft.note,totalDebt:Number(draft.account?.totalDebt||0),summary:`Crear un borrador ${frequencyLabel(draft.frequency).toLowerCase()} de ${money(draft.installmentAmount)} para revisión.`});
      if(draft.type==='register_payment')add({type:'register_payment',label:'Preparar registro de pago',clientId:draft.clientId,clientName:draft.clientName,amount:draft.amount,note:draft.note,summary:`Abrir el formulario con ${money(draft.amount)}; el pago no se guarda hasta confirmar.`});
      if(draft.type==='generate_receipt')add({type:'generate_receipt',label:'Preparar pago y recibo',clientId:draft.clientId,clientName:draft.clientName,amount:draft.amount,note:draft.note,summary:`Registrar ${money(draft.amount)} después de revisar y generar el recibo correspondiente.`});
      if(draft.type==='seller_settlement')add({type:'seller_settlement',label:'Abrir rendición de caja',summary:'Revisar efectivo bajo custodia, cobros digitales y saldo a entregar.'});
      if(draft.type==='prepare_sale')add({type:'prepare_sale',label:'Preparar venta y recibo',clientId:draft.clientId,clientName:draft.clientName,clientCandidates:draft.clientCandidates,items:draft.items,paymentMethod:draft.paymentMethod,saleType:draft.saleType,note:draft.note,summary:`Cargar ${draft.items.reduce((n,x)=>n+Number(x.quantity||0),0)} unidad(es) en Ventas para revisión.`});
      if(draft.type==='prepare_promotion'){const item=draft.items?.[0];add({type:'prepare_promotion',label:'Preparar promoción',productId:item?.productId||'',productName:item?.productName||'',items:draft.items,promotionPercent:draft.promotionPercent||5,durationDays:7,note:draft.note,summary:`Abrir una promoción de ${Number(draft.promotionPercent||5)}% para revisión y activación manual.`});}
      if(draft.type==='prepare_production'){const item=draft.items?.[0];const health=productCommercialHealthV832().find(x=>String(x.product.id)===String(item?.productId));add({type:'prepare_production',label:'Preparar orden de producción',productId:item?.productId||'',productName:item?.productName||'',items:draft.items,productionQuantity:Number(draft.productionQuantity||health?.suggested||item?.quantity||1),note:draft.note,summary:`Abrir una orden de producción prellenada para revisión de insumos.`});}
      if(draft.type==='create_task')add({type:'create_task',label:'Crear tarea de control',taskTitle:draft.taskTitle||'Tarea del Director',taskResponsible:draft.taskResponsible||'Administrador central',taskPriority:draft.taskPriority||'normal',taskDueDate:draft.taskDueDate,note:draft.note,summary:'Registrar una tarea interna para seguimiento.'});
      if(draft.type==='create_quote')add({type:'create_quote',label:'Preparar cotización',clientId:draft.clientId,clientName:draft.clientName,clientCandidates:draft.clientCandidates,items:draft.items,note:draft.note,summary:`Preparar una cotización con ${draft.items.length} producto(s) para revisión.`});
      if(actions.length)return actions.slice(0,1);
    }
    const activeClient=client||((account?.clientId)?(dataset().clients||[]).find(c=>String(c.id)===String(account.clientId)):null);
    const activeName=clientDisplayName(activeClient)||account?.name;
    const activeId=activeClient?.id||account?.clientId;
    if(activeId){
      const debt=account||clientDebtInfo(activeClient);
      if(Number(debt.totalDebt||0)>.009||/deuda|cobran|pago|estado de cuenta/.test(q)){
        add({type:'prepare_collection_message',label:'Preparar mensaje de cobro',clientId:activeId,clientName:activeName,summary:`Revisar un mensaje por ${money(debt.totalDebt||0)}.`});
        add({type:'generate_collection_document',label:'Generar recibo consolidado',clientId:activeId,clientName:activeName,summary:'Genera el documento de cobro después de tu confirmación.'});
      }
      add({type:'create_quote',label:'Preparar cotización',clientId:activeId,clientName:activeName,summary:'Abre una cotización prellenada para revisión.'});
    }
    if(response.action?.tab)add({type:'open_tab',label:response.action.label||'Abrir módulo',tab:response.action.tab,summary:'Solo cambia de pantalla; no modifica datos.'});
    if(/inventario|stock/.test(q))add({type:'open_tab',label:'Abrir inventario',tab:'inventario',summary:'Revisar existencias y movimientos.'});
    if(/cliente|seguimiento|inactiv/.test(q)&&!activeClient)add({type:'open_tab',label:'Abrir clientes',tab:'clientes',summary:'Revisar la cartera comercial.'});
    if(/deuda|cobran|vencid/.test(q)&&!account)add({type:'open_tab',label:'Abrir cuentas por cobrar',tab:'por-cobrar',summary:'Revisar saldos y estados de cuenta.'});
    if(/descuento|margen|promoci/.test(q))add({type:'open_tab',label:'Abrir reglas comerciales',tab:'reglas-comerciales',summary:'Simular y revisar márgenes antes de autorizar.'});
    return actions.slice(0,5);
  }
  function enrichResponse(response,question){const r=response||{};const draft=resolveDraftActionV829(question,r);r.proposals=buildActionProposals(question,r);if(r.proposals.length&&draft.type!=='none'&&!draft.missingFields.length)r.operationalReady=true;return r;}
  async function auditAssistantAction(action,status){
    try{if(window.writeAudit)await writeAudit('ai_action_'+status,'assistant',action.clientId||action.tab||action.type,null,{type:action.type,label:action.label,clientId:action.clientId||null,clientName:action.clientName||null});}catch(_){ }
  }
  function closeActionSheet(){document.getElementById('nvAiActionOverlay')?.remove();}
  function showActionHistory(){
    closeActionSheet();const rows=readActionHistory().slice().reverse();const labels={pending:'Pendiente',confirmed:'Aprobado',rejected:'Rechazado'};
    document.body.insertAdjacentHTML('beforeend',`<div class="nvAiOverlay" id="nvAiActionOverlay"><section class="nvAiSheet nvAiActionSheet" role="dialog" aria-modal="true"><div class="nvAiHandle"></div><button class="nvAiClose" id="nvAiActionClose" type="button">×</button><div class="nvAiActionSheetHead"><div class="nvAiAvatar">${botSvg()}</div><div><h2>Trabajos del asistente</h2><p>Borradores pendientes, aprobados y rechazados.</p></div></div><div class="nvAiWorkSummaryV827"><span><b>${rows.filter(x=>x.status==='pending').length}</b> pendientes</span><span><b>${rows.filter(x=>x.status==='confirmed').length}</b> aprobados</span><span><b>${rows.filter(x=>x.status==='rejected').length}</b> rechazados</span></div><div class="nvAiActionHistory nvAiWorkListV827">${rows.length?rows.map(x=>`<article class="${esc(x.status||'pending')}"><div><strong>${esc(x.label||x.type)}</strong><small>${esc(x.clientName||x.detail||'Trabajo del asistente')}</small><time>${new Date(Number(x.at)||Date.now()).toLocaleString('es-BO')}</time></div><span>${esc(labels[x.status]||x.status)}</span></article>`).join(''):'<p>Sin trabajos preparados todavía.</p>'}</div></section></div>`);
    document.getElementById('nvAiActionClose').onclick=closeActionSheet;document.getElementById('nvAiActionOverlay').onclick=e=>{if(e.target.id==='nvAiActionOverlay')closeActionSheet();};
  }
  function openMessageReview(action){
    const client=(window.AppState?.clients||[]).find(c=>String(c.id)===String(action.clientId))||{};const account=focusedAccountContext();const kind=action.type==='prepare_collection_message'?'collection':'followup';const message=clientMessage(kind,client,account);
    closeActionSheet();document.body.insertAdjacentHTML('beforeend',`<div class="nvAiOverlay" id="nvAiActionOverlay"><section class="nvAiSheet nvAiActionSheet" role="dialog" aria-modal="true"><div class="nvAiHandle"></div><button class="nvAiClose" id="nvAiActionClose" type="button">×</button><div class="nvAiActionSheetHead"><div class="nvAiAvatar">${botSvg()}</div><div><h2>${esc(action.label)}</h2><p>Revisa el texto. El asistente no lo envía automáticamente.</p></div></div><label class="nvAiMessageDraft"><span>Mensaje</span><textarea id="nvAiDraftText" rows="7">${esc(message)}</textarea></label><div class="nvAiActionButtons"><button class="btn outline" id="nvAiCopyDraft" type="button">Copiar</button><button class="btn" id="nvAiOpenWhatsapp" type="button">Abrir WhatsApp</button></div></section></div>`);
    const close=closeActionSheet;document.getElementById('nvAiActionClose').onclick=close;document.getElementById('nvAiActionOverlay').onclick=e=>{if(e.target.id==='nvAiActionOverlay')close();};
    document.getElementById('nvAiCopyDraft').onclick=async()=>{const text=document.getElementById('nvAiDraftText').value;try{await navigator.clipboard.writeText(text);window.showToast?.('Mensaje copiado.');}catch(_){document.getElementById('nvAiDraftText').select();window.showToast?.('Selecciona y copia el mensaje.');}recordAction(action,'confirmed','Mensaje preparado y copiado');await auditAssistantAction(action,'confirmed');};
    document.getElementById('nvAiOpenWhatsapp').onclick=async()=>{const text=document.getElementById('nvAiDraftText').value;const phone=normalizedPhoneForWa(client.phone||client.whatsapp||account?.phone||'');if(!phone){window.showToast?.('Este cliente no tiene un número de WhatsApp registrado.','error');document.getElementById('nvAiDraftText')?.focus();return;}recordAction(action,'confirmed','Mensaje preparado para WhatsApp');await auditAssistantAction(action,'confirmed');window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`,'_blank','noopener');};
  }
  function actionDetailHtmlV825(action){
    const rows=[];
    if(action.clientName)rows.push(['Cliente',action.clientName]);
    if(Number(action.totalDebt||0)>0)rows.push(['Deuda actual',money(action.totalDebt)]);
    if(Number(action.amount||0)>0)rows.push(['Monto',money(action.amount)]);
    if(Number(action.installmentAmount||0)>0)rows.push(['Cuota propuesta',money(action.installmentAmount)]);
    if(action.frequency)rows.push(['Frecuencia',frequencyLabel(action.frequency)]);
    if(action.startDate)rows.push(['Inicio',new Date(`${action.startDate}T12:00:00`).toLocaleDateString('es-BO')]);
    if(Array.isArray(action.items)&&action.items.length){rows.push(['Productos',action.items.map(x=>`${Number(x.quantity||1)} × ${x.productName||'Producto'}`).join(' · ')]);const total=action.items.reduce((sum,x)=>sum+Number(x.quantity||0)*Number((x.manualPrice ?? x.unitPrice) || 0),0);if(total>0)rows.push(['Total estimado',money(total)]);}
    if(['prepare_sale','create_quote'].includes(action.type))rows.push(['Tipo de venta',saleTypeLabelV829(action.saleType)]);
    if(action.type==='prepare_promotion'){rows.push(['Producto',action.productName||action.items?.[0]?.productName||'Por definir']);rows.push(['Descuento',`${Number(action.promotionPercent||0)}%`]);rows.push(['Duración',`${Number(action.durationDays||7)} días`]);}
    if(action.type==='prepare_production'){rows.push(['Producto',action.productName||action.items?.[0]?.productName||'Por definir']);rows.push(['Cantidad sugerida',`${Number(action.productionQuantity||0)} unidades`]);}
    if(action.type==='create_task'){rows.push(['Tarea',action.taskTitle||'Por definir']);rows.push(['Responsable',action.taskResponsible||'Administrador central']);rows.push(['Prioridad',action.taskPriority||'normal']);rows.push(['Fecha límite',action.taskDueDate||'Sin fecha']);}
    if(action.type==='prepare_sale')rows.push(['Forma de pago',action.paymentMethod?(({cash:'Efectivo',qr:'QR / transferencia',credit:'A crédito'})[action.paymentMethod]||action.paymentMethod):'Elegir al confirmar']);
    return rows.length?`<div class="nvAiActionFactsV825">${rows.map(x=>`<span><small>${esc(x[0])}</small><b>${esc(x[1])}</b></span>`).join('')}</div>`:'';
  }
  function editableActionFieldsV826(action){
    const moneyTypes=['register_payment','generate_receipt'];const plan=action.type==='create_payment_plan';const sale=['prepare_sale','create_quote'].includes(action.type);const promotion=action.type==='prepare_promotion';const production=action.type==='prepare_production';const task=action.type==='create_task';
    if(!plan&&!moneyTypes.includes(action.type)&&!sale&&!promotion&&!production&&!task)return '';
    return `<div class="nvAiActionEditorV826 hidden" id="nvAiActionEditorV826">
      ${sale?`${(action.clientCandidates||[]).length?`<div class="field"><label>Cliente encontrado</label><select id="nvAiEditClientV8211"><option value="">Seleccionar cliente…</option>${(action.clientCandidates||[]).map(c=>`<option value="${esc(c.id)}" ${String(c.id)===String(action.clientId)?'selected':''}>${esc(c.name)}</option>`).join('')}</select><small>El asistente no sustituirá el nombre escrito por otro cliente sin tu selección.</small></div>`:''}<div class="nvAiSaleItemsV829">${(action.items||[]).map((item,index)=>`<div class="nvAiSaleItemEditorV829 nvAiSaleItemEditorV8211" data-ai-edit-item="${index}"><label>Producto ${index+1}</label><select id="nvAiEditProductV829_${index}">${productOptionsV829(item.productId,item.productName)}</select><label>Cantidad</label><input id="nvAiEditQtyV829_${index}" type="number" inputmode="numeric" min="1" step="1" value="${Number(item.quantity||1)}"><label>Precio unitario</label><input id="nvAiEditPriceV8211_${index}" type="number" inputmode="decimal" min="0.01" step="0.01" value="${Number((item.manualPrice ?? item.unitPrice) || 0)}"><small>${Number(item.manualPrice)>0&&Number(item.manualPrice)!==Number(item.unitPrice)?`Ajuste aplicado: ${money(Number(item.unitPrice)-Number(item.manualPrice))} de rebaja.`:'Precio del catálogo o grupo comercial.'}</small></div>`).join('')}</div>${action.type==='prepare_sale'?`<div class="field-row"><div class="field"><label>Tipo de venta</label><select id="nvAiEditSaleTypeV829"><option value="unit" ${action.saleType==='unit'?'selected':''}>Unitaria</option><option value="market" ${action.saleType==='market'?'selected':''}>Mayorista</option><option value="representative_transfer" ${action.saleType==='representative_transfer'?'selected':''}>Representantes</option><option value="reseller_unit" ${action.saleType==='reseller_unit'?'selected':''}>Reventa unitaria</option><option value="reseller_wholesale" ${action.saleType==='reseller_wholesale'?'selected':''}>Reventa mayorista</option></select></div><div class="field"><label>Forma de pago</label><select id="nvAiEditPaymentV829"><option value="" ${!action.paymentMethod?'selected':''}>Elegir al confirmar</option><option value="cash" ${action.paymentMethod==='cash'?'selected':''}>Efectivo</option><option value="qr" ${action.paymentMethod==='qr'?'selected':''}>QR / transferencia</option><option value="credit" ${action.paymentMethod==='credit'?'selected':''}>A crédito</option></select></div></div>`:''}`:''}
      ${promotion?`<div class="field"><label>Producto</label><select id="nvAiPromoProductV832">${productOptionsV829(action.productId||action.items?.[0]?.productId,action.productName)}</select></div><div class="field-row"><div class="field"><label>Descuento %</label><input id="nvAiPromoPercentV832" type="number" min="0.1" max="100" step="0.1" value="${Number(action.promotionPercent||5)}"></div><div class="field"><label>Duración (días)</label><input id="nvAiPromoDaysV832" type="number" min="1" max="120" value="${Number(action.durationDays||7)}"></div></div>`:''}${production?`<div class="field"><label>Producto a producir</label><select id="nvAiProductionProductV832">${productOptionsV829(action.productId||action.items?.[0]?.productId,action.productName)}</select></div><div class="field"><label>Cantidad planificada</label><input id="nvAiProductionQtyV832" type="number" min="1" step="1" value="${Number(action.productionQuantity||1)}"></div>`:''}${task?`<div class="field"><label>Tarea</label><input id="nvAiTaskTitleV832" value="${esc(action.taskTitle||'')}"></div><div class="field"><label>Responsable</label><input id="nvAiTaskResponsibleV835" value="${esc(action.taskResponsible||'Administrador central')}" placeholder="Persona responsable"></div><div class="field-row"><div class="field"><label>Prioridad</label><select id="nvAiTaskPriorityV832"><option value="urgent" ${action.taskPriority==='urgent'?'selected':''}>Urgente</option><option value="high" ${action.taskPriority==='high'?'selected':''}>Alta</option><option value="normal" ${!action.taskPriority||action.taskPriority==='normal'?'selected':''}>Normal</option><option value="low" ${action.taskPriority==='low'?'selected':''}>Baja</option></select></div><div class="field"><label>Fecha límite</label><input id="nvAiTaskDueV832" type="date" value="${esc(action.taskDueDate||new Date().toISOString().slice(0,10))}"></div></div>`:''}
      ${moneyTypes.includes(action.type)?`<div class="field"><label>Monto</label><input id="nvAiEditAmountV826" type="number" inputmode="decimal" min="0.01" step="0.01" value="${Number(action.amount||0)||''}"></div>`:''}
      ${plan?`<div class="field-row"><div class="field"><label>Cuota</label><input id="nvAiEditInstallmentV826" type="number" inputmode="decimal" min="0.01" step="0.01" value="${Number(action.installmentAmount||0)||''}"></div><div class="field"><label>Frecuencia</label><select id="nvAiEditFrequencyV826"><option value="monthly" ${action.frequency==='monthly'?'selected':''}>Mensual</option><option value="biweekly" ${action.frequency==='biweekly'?'selected':''}>Quincenal</option><option value="weekly" ${action.frequency==='weekly'?'selected':''}>Semanal</option></select></div></div><div class="field"><label>Primera fecha</label><input id="nvAiEditStartV826" type="date" value="${esc(action.startDate||new Date().toISOString().slice(0,10))}"></div>`:''}
      <div class="field"><label>Nota para el formulario</label><textarea id="nvAiEditNoteV826" rows="2">${esc(action.note||'')}</textarea></div><small>Los cambios se aplican únicamente al borrador. El formulario final todavía requerirá confirmación.</small>
    </div>`;
  }
  function applyEditedActionV826(action){
    const amount=document.getElementById('nvAiEditAmountV826');
    const installment=document.getElementById('nvAiEditInstallmentV826');
    const frequency=document.getElementById('nvAiEditFrequencyV826');
    const start=document.getElementById('nvAiEditStartV826');
    const note=document.getElementById('nvAiEditNoteV826');
    if(amount){const value=Number(amount.value||0);if(!(value>0))throw new Error('Ingresa un monto válido.');action.amount=value;}
    if(installment){const value=Number(installment.value||0);if(!(value>0))throw new Error('Ingresa una cuota válida.');action.installmentAmount=value;}
    if(frequency)action.frequency=frequency.value;
    if(start)action.startDate=start.value;
    if(note)action.note=note.value.trim();
    if(action.type==='prepare_promotion'){const product=(dataset().products||[]).find(p=>String(p.id)===String(document.getElementById('nvAiPromoProductV832')?.value||action.productId));const pct=Number(document.getElementById('nvAiPromoPercentV832')?.value||0);const days=Number(document.getElementById('nvAiPromoDaysV832')?.value||0);if(!product)throw new Error('Selecciona un producto.');if(!(pct>0))throw new Error('Ingresa un descuento válido.');if(!(days>0))throw new Error('Ingresa una duración válida.');action.productId=product.id;action.productName=product.name;action.items=[{productId:product.id,productName:product.name,quantity:1,stock:Number(product.stock||0),unitPrice:productPriceV827(product),unitCost:productCostV827(product)}];action.promotionPercent=pct;action.durationDays=Math.floor(days);}
    if(action.type==='prepare_production'){const product=(dataset().products||[]).find(p=>String(p.id)===String(document.getElementById('nvAiProductionProductV832')?.value||action.productId));const qty=Number(document.getElementById('nvAiProductionQtyV832')?.value||0);if(!product)throw new Error('Selecciona un producto.');if(!(qty>0))throw new Error('Ingresa una cantidad válida.');action.productId=product.id;action.productName=product.name;action.productionQuantity=Math.floor(qty);action.items=[{productId:product.id,productName:product.name,quantity:Math.floor(qty),stock:Number(product.stock||0),unitPrice:productPriceV827(product),unitCost:productCostV827(product)}];}
    if(action.type==='create_task'){const title=String(document.getElementById('nvAiTaskTitleV832')?.value||action.taskTitle||'').trim();if(!title)throw new Error('Escribe la tarea.');action.taskTitle=title;action.taskResponsible=String(document.getElementById('nvAiTaskResponsibleV835')?.value||action.taskResponsible||'Administrador central').trim();action.taskPriority=document.getElementById('nvAiTaskPriorityV832')?.value||'normal';action.taskDueDate=document.getElementById('nvAiTaskDueV832')?.value||new Date().toISOString().slice(0,10);}
    if(['prepare_sale','create_quote'].includes(action.type)){
      const clientSelect=document.getElementById('nvAiEditClientV8211');if(clientSelect){const selected=(dataset().clients||[]).find(c=>String(c.id)===String(clientSelect.value));if(!selected)throw new Error('Selecciona el cliente correcto.');action.clientId=selected.id;action.clientName=clientDisplayName(selected);}
      action.items=(action.items||[]).map((item,index)=>{const productId=document.getElementById(`nvAiEditProductV829_${index}`)?.value||item.productId;const product=(dataset().products||[]).find(p=>String(p.id)===String(productId));const qty=Number(document.getElementById(`nvAiEditQtyV829_${index}`)?.value||item.quantity||0);const price=Number(document.getElementById(`nvAiEditPriceV8211_${index}`)?.value||item.manualPrice||item.unitPrice||0);if(!product)throw new Error(`Selecciona un producto válido en la fila ${index+1}.`);if(!(qty>0))throw new Error(`Ingresa una cantidad válida en la fila ${index+1}.`);if(!(price>0))throw new Error(`Ingresa un precio válido en la fila ${index+1}.`);const base=productPriceV827(product);return {productId:product.id,productName:product.name,quantity:Math.floor(qty),stock:Number(product.stock||0),unitPrice:base,unitCost:productCostV827(product),manualPrice:round2(price),adjustmentMode:price!==base?'final':'',adjustmentValue:price!==base?round2(base-price):0,adjustmentReason:price!==base?(item.adjustmentReason||action.note||'Precio ajustado por el Asistente IA'):''};});
      const saleType=document.getElementById('nvAiEditSaleTypeV829');const payment=document.getElementById('nvAiEditPaymentV829');if(saleType)action.saleType=saleType.value;if(payment)action.paymentMethod=payment.value;
    }
    return action;
  }
  function openActionReview(action){
    if(verifiedReaderOnlyV131())return;
    if(!adminAllowed()||!action||!action.type)return;
    if(action.type==='prepare_collection_message'||action.type==='prepare_followup_message')return openMessageReview(action);
    action={...action};
    recordAction(action,'pending',action.summary||'Pendiente de revisión');
    closeActionSheet();
    document.body.insertAdjacentHTML('beforeend',`<div class="nvAiOverlay" id="nvAiActionOverlay"><section class="nvAiSheet nvAiActionSheet" role="dialog" aria-modal="true"><div class="nvAiHandle"></div><button class="nvAiClose" id="nvAiActionClose" type="button">×</button><div class="nvAiActionSheetHead"><div class="nvAiAvatar">${botSvg()}</div><div><h2>Trabajo preparado por el asistente</h2><p>Revisa, edita, aprueba o rechaza. Nada se guarda automáticamente.</p></div></div><div class="nvAiActionReview"><strong>${esc(action.label||'Acción propuesta')}</strong><p>${esc(action.summary||'La aplicación abrirá el flujo correspondiente para tu revisión.')}</p>${actionDetailHtmlV825(action)}</div>${editableActionFieldsV826(action)}<div id="nvAiActionValidationV826" class="nv826PaymentValidation"></div><div class="nvAiActionButtons nvAiActionButtonsV826"><button class="btn outline danger" id="nvAiRejectAction" type="button">Rechazar</button><button class="btn outline" id="nvAiEditAction" type="button">Editar</button><button class="btn" id="nvAiConfirmAction" type="button">Aprobar y continuar</button></div></section></div>`);
    const close=closeActionSheet;
    const validation=document.getElementById('nvAiActionValidationV826');
    document.getElementById('nvAiActionClose').onclick=close;
    document.getElementById('nvAiActionOverlay').onclick=e=>{if(e.target.id==='nvAiActionOverlay')close();};
    document.getElementById('nvAiRejectAction').onclick=async()=>{recordAction(action,'rejected','Acción rechazada por el administrador');await auditAssistantAction(action,'rejected');close();window.showToast?.('La propuesta fue rechazada.');};
    document.getElementById('nvAiEditAction').onclick=()=>{const editor=document.getElementById('nvAiActionEditorV826');if(!editor)return window.showToast?.('Esta acción se edita en su formulario final.');editor.classList.toggle('hidden');document.getElementById('nvAiEditAction').textContent=editor.classList.contains('hidden')?'Editar':'Ocultar edición';};
    document.getElementById('nvAiConfirmAction').onclick=async()=>{
      const button=document.getElementById('nvAiConfirmAction');
      try{applyEditedActionV826(action);}catch(err){validation.textContent=err.message||'Revisa los datos.';return;}
      button.disabled=true;button.textContent='Preparando…';
      recordAction(action,'confirmed',action.summary||'Acción aprobada');await auditAssistantAction(action,'confirmed');close();
      if(['sale_void','sale_edit','sale_adjust_payment','open_receipt'].includes(action.type)){
        const saleV11=(AppState.sales||[]).find(x=>String(x.id)===String(action.saleId));
        if(!saleV11)return window.showToast?.('No encontré la venta. Puede que ya haya sido anulada.','error');
        if(action.type==='sale_void'&&window.openVoidSaleSheetV11)return openVoidSaleSheetV11(saleV11,false);
        if(action.type==='sale_edit'&&window.loadSaleIntoCartV11){AppState.currentTab='vender';if(window.render)render();return loadSaleIntoCartV11(saleV11,true);}
        if(action.type==='sale_adjust_payment'&&window.openAdjustPaymentSheetV11)return openAdjustPaymentSheetV11(saleV11,Number(action.amount)>0?Math.min(Number(action.amount),Number(saleV11.total||0)):undefined);
        if(action.type==='open_receipt'&&window.openSaleReceiptSafeV829){const rr=await openSaleReceiptSafeV829(saleV11);if(!rr?.ok)window.showToast?.(rr?.message||'No se pudo abrir el recibo.','error');return;}
        return window.showToast?.('Esa acción no está disponible ahora.','error');
      }
      if(action.type==='open_backorders'&&window.openBackordersSheetV11)return openBackordersSheetV11();
      if(action.type==='open_tab')return window.navigateTo?.(action.tab||'inicio');
      if(action.type==='seller_settlement')return window.navigateTo?.('rendicion-caja');
      if(['generate_collection_document','create_payment_plan','register_payment','generate_receipt'].includes(action.type) && window.ensureFinancialAccountsModuleV9) await ensureFinancialAccountsModuleV9();
      if(action.type==='generate_collection_document'&&window.requestClientDocumentV820)return requestClientDocumentV820(action.clientId,'COB');
      if(action.type==='create_payment_plan'&&window.openPaymentPlanFormV820)return openPaymentPlanFormV820(action.clientId,{installmentAmount:action.installmentAmount,frequency:action.frequency,startDate:action.startDate,notes:action.note||'Plan preparado por el Asistente IA',source:'ai'});
      if((action.type==='register_payment'||action.type==='generate_receipt')&&window.openPaymentFormV820)return openPaymentFormV820(action.clientId,{amount:action.amount,note:action.note||'Pago preparado por el Asistente IA',source:'ai'});
      if(action.type==='prepare_sale'&&window.prepareSaleDraftV827)return window.prepareSaleDraftV827({items:action.items||[],clientId:action.clientId||'',paymentMethod:action.paymentMethod||'',saleType:action.saleType||'',note:action.note||'Venta preparada por el Asistente IA',source:'ai'});
      if(action.type==='prepare_promotion')return openPromotionDraftV832(action);
      if(action.type==='prepare_production')return openProductionDraftV832(action);
      if(action.type==='create_task'){upsertControlTaskV832({title:action.taskTitle,detail:action.note||action.summary,priority:action.taskPriority,dueDate:action.taskDueDate,responsible:action.taskResponsible||'Administrador central',area:'administration',source:'assistant'});window.showToast?.('Tarea registrada en Iniciativa y control.');return;}
      if(action.type==='create_quote'){try{if(!window.openQuoteForm&&window.ensureQuotesModuleV9)await ensureQuotesModuleV9();}catch(_){return window.showToast?.('No se pudo cargar Cotizaciones.','error');}if(window.openQuoteForm){const client=(window.AppState?.clients||[]).find(c=>String(c.id)===String(action.clientId));return window.openQuoteForm({client:client||null,priceGroupId:client?.priceGroupId||'',items:action.items||[],source:'ai'});}}
      window.showToast?.('La acción quedó preparada, pero el módulo no está disponible en esta sesión.','error');
    };
  }
  function answerLocal(question){
    const q=String(question||'').toLowerCase();
    const st=salesStats(q.includes('hoy')?1:q.includes('semana')?7:30), cs=clientStats(), ss=stockStats(), rs=receivableStats();
    const focused=focusedAccountContext();
    const draft=resolveDraftActionV825(question,{});
    if(draft.type==='prepare_sale'||draft.type==='create_quote'){
      if(draft.missingFields.length)return {title:draft.type==='create_quote'?'Completemos la cotización':'Completemos la venta',body:`Puedo preparar el trabajo, pero necesito: <b>${esc(draft.missingFields.join(' y '))}</b>. Indica producto, presentación y cantidad.`,missingFields:draft.missingFields,draftAction:draft};
      const units=draft.items.reduce((n,x)=>n+Number(x.quantity||0),0);const total=draft.items.reduce((n,x)=>n+Number(x.quantity||0)*Number((x.manualPrice ?? x.unitPrice) || 0),0);const stockOk=draft.items.every(x=>Number(x.stock||0)>=Number(x.quantity||0));
      return {title:draft.type==='create_quote'?'Cotización preparada':'Venta y recibo preparados',body:`Preparé un borrador con <b>${units} unidad(es)</b>${total>0?` por un total estimado de <b>${money(total)}</b>`:''}. ${stockOk?'El stock registrado es suficiente.':'Hay una cantidad que supera el stock disponible y debe revisarse.'}`,cards:[['Unidades',units],['Total estimado',total>0?money(total):'Revisar precio'],['Stock',stockOk?'Disponible':'Revisar'],['Estado','Pendiente de aprobación']],list:draft.items.map(x=>`${x.quantity} × ${x.productName} · stock ${x.stock} · ${money(x.manualPrice??x.unitPrice)}`),draftAction:draft,suggestions:[draft.type==='create_quote'?'Abrir cotización':'Preparar la venta','Editar cantidades']};
    }
    if(draft.type==='prepare_promotion'){if(draft.missingFields.length)return {title:'Completemos la promoción',body:`Necesito: <b>${esc(draft.missingFields.join(' y '))}</b>. Indica el producto y el porcentaje.`,draftAction:draft,missingFields:draft.missingFields};const item=draft.items[0],sim=discountSimulation((dataset().products||[]).find(p=>String(p.id)===String(item.productId)),draft.promotionPercent||5,1);return {title:'Promoción lista para revisar',body:`Preparé una propuesta de <b>${Number(draft.promotionPercent||5)}%</b> para <b>${esc(item.productName)}</b>. ${sim?`Precio promocional ${money(sim.final)} y margen estimado ${sim.margin.toFixed(1)}%.`:''}`,cards:sim?[['Precio normal',money(sim.price)],['Precio promoción',money(sim.final)],['Margen',sim.margin.toFixed(1)+'%'],['Regla',sim.allowed?'Permitida':'Revisar']]:undefined,draftAction:draft,list:['La promoción se abrirá prellenada.','Solo quedará activa después de guardarla manualmente.']};}
    if(draft.type==='prepare_production'){if(draft.missingFields.length)return {title:'Completemos la producción',body:`Necesito: <b>${esc(draft.missingFields.join(' y '))}</b>.`,draftAction:draft,missingFields:draft.missingFields};const item=draft.items[0],health=productCommercialHealthV832().find(x=>String(x.product.id)===String(item.productId)),qty=Number(draft.productionQuantity||health?.suggested||item.quantity||1);draft.productionQuantity=qty;return {title:'Orden de producción lista para revisar',body:`Preparé <b>${qty} unidad(es)</b> de <b>${esc(item.productName)}</b>. La aplicación abrirá la orden para que revises los insumos.`,cards:[['Stock actual',health?.stock??item.stock],['Cobertura',health?.coverage===999?'Sin consumo':`${Number(health?.coverage||0).toFixed(1)} días`],['Órdenes abiertas',health?.openPlanned||0],['Cantidad sugerida',qty]],draftAction:draft};}
    if(draft.type==='create_task')return {title:'Tarea lista para registrar',body:`Preparé la tarea <b>${esc(draft.taskTitle||'Tarea del director')}</b> con prioridad ${esc(draft.taskPriority||'normal')}.`,cards:[['Fecha límite',draft.taskDueDate],['Estado','Pendiente de aprobación']],draftAction:draft};
    if(draft.type==='create_payment_plan'){
      if(draft.missingFields.length)return {title:'Completemos el plan de pagos',body:`Puedo prepararlo, pero necesito: <b>${esc(draft.missingFields.join(' y '))}</b>. Ejemplo: “Plan para María Pérez con cuota de Bs 100 al mes”.`,suggestions:['Plan para María Pérez con cuota de Bs 100 al mes','Abrir cuentas por cobrar'],missingFields:draft.missingFields,draftAction:draft};
      const debt=Number(draft.account?.totalDebt||0),months=draft.installmentAmount>0?Math.ceil(debt/draft.installmentAmount):0;
      return {title:`Plan de pagos para ${draft.clientName}`,body:`Preparé un borrador de plan <b>${frequencyLabel(draft.frequency).toLowerCase()}</b> con cuota de <b>${money(draft.installmentAmount)}</b>. ${debt>0?`La deuda actual es ${money(debt)} y requeriría aproximadamente ${months} cuota(s).`:''}`,cards:[['Deuda',money(debt)],['Cuota',money(draft.installmentAmount)],['Frecuencia',frequencyLabel(draft.frequency)],['Cuotas aprox.',months||'—']],list:['La fecha y el detalle podrán ajustarse antes de guardar.','No se registra nada hasta tu confirmación.'],draftAction:draft,suggestions:['Preparar el plan','¿Qué pasa si la cuota es mayor?']};
    }
    if(draft.type==='register_payment'||draft.type==='generate_receipt'){
      if(draft.missingFields.length)return {title:'Completemos el pago',body:`Puedo preparar el registro y su recibo, pero necesito: <b>${esc(draft.missingFields.join(' y '))}</b>. Ejemplo: “María Pérez pagó Bs 500; prepara el recibo”.`,missingFields:draft.missingFields,draftAction:draft};
      return {title:`Pago de ${draft.clientName}`,body:`Preparé un borrador por <b>${money(draft.amount)}</b>. Al continuar se abrirá el formulario para revisar método, fecha, comprobante y aplicación a la deuda.`,cards:[['Monto',money(draft.amount)],['Cliente',draft.clientName],['Estado','Pendiente de revisión']],draftAction:draft,list:['El pago no se guarda automáticamente.','Después de confirmar, la aplicación genera el recibo correspondiente.']};
    }
    if(draft.type==='seller_settlement')return {title:'Rendición de caja',body:'Puedo abrir el control de efectivo del vendedor, separar cobros digitales y preparar la rendición para confirmación.',draftAction:draft};
    if(focused&&/analiza|resumen|cliente|cuenta|deuda|cobran|qué debo|que debo|prioridad/.test(q)) return {title:`Estado de cuenta de ${focused.name||'cliente'}`,body:`El cliente registra una deuda de <b>${money(focused.totalDebt||0)}</b> en ${Number(focused.pendingCount||0)} operación(es). Ha pagado ${money(focused.totalPaid||0)} de un total comprado de ${money(focused.totalBought||0)}.`,cards:[['Deuda',money(focused.totalDebt||0)],['Pagado',money(focused.totalPaid||0)],['Operaciones',Number(focused.pendingCount||0)],['Atraso',`${Number(focused.daysLate||0)} días`]],list:[focused.oldestDebtDate?`Deuda más antigua: ${new Date(Number(focused.oldestDebtDate)).toLocaleDateString('es-BO')}`:'No hay fecha de deuda antigua registrada.',focused.lastPaymentDate?`Último pago: ${new Date(Number(focused.lastPaymentDate)).toLocaleDateString('es-BO')}`:'No existe un pago posterior registrado.','Revisa el detalle antes de contactar al cliente y conserva cada operación por separado.'],suggestions:['Prepara un mensaje de cobro','Genera el recibo consolidado','¿Qué riesgo tiene esta cuenta?']};
    if (/evaluacion|evaluación|salud operativa|califica el negocio/.test(q)){const ev=businessEvaluationV832();return {title:`Evaluación operativa: ${ev.score}/100`,body:`El negocio se encuentra en estado <b>${esc(ev.label)}</b>. ${esc(ev.note)}`,cards:ev.dimensions.map(x=>[x.name,`${x.score}/100`]),action:{label:'Abrir Iniciativa y control',tab:'asistente-ia'}};}
    if (/tareas|pendientes de hoy|control operativo/.test(q)){const tasks=readControlTasksV832().filter(x=>['pending','in_progress'].includes(x.status));return {title:'Tareas de control',body:`Hay <b>${tasks.length} tarea(s)</b> abiertas.`,list:tasks.slice(0,10).map(x=>`${x.title} · ${x.dueDate} · ${x.priority}`),suggestions:['Crear una tarea urgente','Dame el resumen automático']};}
    if (/produccion|producción|reponer|cobertura/.test(q)){const rows=productCommercialHealthV832().filter(x=>x.suggested>0).slice(0,8);return {title:'Planificación de producción',body:rows.length?'Productos con reposición sugerida según stock y movimiento de 30 días.':'No detecté necesidad inmediata de producción con los datos actuales.',list:rows.map(x=>`${x.product.name}: stock ${x.stock}, cobertura ${x.coverage===999?'sin consumo':x.coverage.toFixed(1)+' días'}, producir ${x.suggested}`),action:{label:'Abrir producción',tab:'produccion'},suggestions:rows.slice(0,3).map(x=>`Prepara una orden de producción de ${x.suggested} unidades de ${x.product.name}`)};}
    if (/resumen semanal|informe semanal|semana ejecutiva/.test(q)){const sum=ensureWeeklySummaryV835();return {title:sum.title,body:sum.body,list:sum.facts,cards:[['Esta semana',money(sum.metrics.currentRevenue)],['Semana anterior',money(sum.metrics.previousRevenue)],['Variación',`${sum.metrics.delta>=0?'+':''}${sum.metrics.delta}%`]],suggestions:['Abrir iniciativa y control','¿Qué acción debo priorizar?']};}
    if (/resumen automatico|resumen automático|informe diario/.test(q)){const sum=ensureDailySummaryV832();return {title:sum.title,body:sum.body,list:sum.facts,suggestions:['Abrir iniciativa y control','Dame el resumen semanal','¿Qué debo atender primero?']};}
    if (/resumen|panorama|cómo va|como va/.test(q)) return {title:'Resumen ejecutivo',body:`En el periodo analizado hay <b>${st.rows.length} ventas</b> por ${money(st.revenue)}, utilidad estimada de ${money(st.profit)} y margen de ${st.margin.toFixed(1)}%.`,cards:[['Ventas',st.rows.length],['Ingresos',money(st.revenue)],['Por cobrar',money(rs.total)],['Alertas',recommendations().length]],list:recommendations().slice(0,4).map(x=>`${x.title}: ${x.detail}`),suggestions:['¿Qué debo atender primero?','¿Qué clientes requieren seguimiento?','¿Tengo stock crítico?']};
    if (/(últim[ao]s?|ultim[ao]s?|recientes?)\s+ventas?|ventas?\s+recientes?/.test(q)) { const recent=(AppState.sales||[]).slice().sort((a,b)=>Number(b.date||0)-Number(a.date||0)).slice(0,5); return {title:'Últimas ventas',body:recent.length?`Estas son tus <b>${recent.length}</b> ventas más recientes. Para anular, corregir o dejar saldo, entra a <b>Vender → Últimas</b>.`:'Todavía no hay ventas registradas.',list:recent.map(v=>`${esc(v.clientName||'Cliente')} · ${money(v.total)}${Number(v.pendingBalance||0)>0.009?` · debe ${money(v.pendingBalance)}`:''} · ${new Date(Number(v.date||0)).toLocaleString('es-BO',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}`),suggestions:['Resumen de ventas de hoy','¿Quién me debe?']}; }
    if (/venta|vendimos|factur/.test(q)){
      const estimated=!st.unknownCosts;
      return {title:'Análisis de ventas',body:st.rows.length?`En los registros disponibles hay <b>${st.rows.length} ventas</b> por ${money(st.revenue)}. ${estimated?`La utilidad estimada es ${money(st.profit)} y el margen ${st.margin.toFixed(1)}%.`:'Faltan costos detallados para estimar la utilidad.'} El total vendido no equivale al dinero cobrado.`:'No hay ventas del período en los datos disponibles.',cards:st.rows.length?[['Ventas',st.rows.length],['Total vendido',money(st.revenue)],...(estimated?[['Utilidad estimada',money(st.profit)],['Margen estimado',st.margin.toFixed(1)+'%']]:[])]:undefined,action:{label:'Abrir ventas',tab:'vender'}};
    }
    if (/pedidos?/.test(q)&&/representantes?|pendientes|abiertos/.test(q)){
      const rows=Array.isArray(AppState.purchaseOrders)?AppState.purchaseOrders.filter(Boolean):[];
      const review=rows.filter(o=>['submitted','modified'].includes(o.status)).length;
      const payment=rows.filter(o=>o.status==='approved_pending_payment').length;
      return {title:'Pedidos de representantes',body:rows.length?'Resumen de los pedidos de representantes disponibles en este dispositivo. No incluye mayoristas, tienda ni WhatsApp.':'No tengo pedidos de representantes en la copia disponible. Eso no confirma que no haya pedidos pendientes.',cards:rows.length?[['Por revisar',review],['Por pagar',payment]]:undefined,action:{label:'Abrir pedidos',tab:'pedidos'}};
    }
    if (/utilidad|margen|producto.*mejor|más rentable/.test(q)) { const top=st.byProduct.slice(0,5); return {title:'Productos con mayor utilidad estimada',body:top.length?'Cálculo basado en ventas y costos registrados.':'No hay ventas suficientes en el periodo.',table:top.map(x=>[x.name,x.qty,money(x.revenue-x.cost),x.revenue?(((x.revenue-x.cost)/x.revenue)*100).toFixed(1)+'%':'0%']),suggestions:['¿Qué producto debería impulsar?','Simular descuento del 5%']}; }
    if (/stock|inventario|agot/.test(q)) return {title:'Estado de inventario',body:ss.total?`De los <b>${ss.total} productos con stock registrado</b>, ${ss.critical.length} están en nivel crítico y ${ss.negative.length} tienen stock negativo.`:'No tengo existencias registradas en los datos disponibles.',list:ss.critical.slice(0,8).map(p=>`${p.name||'Producto'}: ${Number(p.stock)} unidad(es)`),action:{label:'Abrir inventario',tab:'inventario'}};
    if (/cliente|seguimiento|inactiv/.test(q)) return {title:'Seguimiento de clientes',body:`Se identificaron <b>${cs.inactive.length} clientes</b> sin movimiento en los últimos 30 días y ${cs.incomplete.length} fichas incompletas.`,list:cs.inactive.slice(0,8).map(c=>`${c.name||c.businessName||'Cliente sin nombre'} · ${c.phone||c.whatsapp||'sin teléfono'}`),action:{label:'Abrir clientes',tab:'clientes'},suggestions:['Preparar mensaje de seguimiento','¿Cuántas fichas están incompletas?']};
    if (/cobran|deuda|vencid|por cobrar/.test(q)) return {title:'Cobranzas',body:`El saldo pendiente estimado es ${money(rs.total)} en ${rs.open.length} cuenta(s). ${rs.overdue.length} están vencidas.`,cards:[['Pendientes',rs.open.length],['Saldo',money(rs.total)],['Vencidas',rs.overdue.length]],list:rs.overdue.slice(0,6).map(x=>`${x.clientName||x.customerName||'Cliente'}: ${money(x.balance)}`),action:{label:'Abrir cuentas por cobrar',tab:'por-cobrar'}};
    if (/qué debo|prioridad|alerta|recomienda|recomendación/.test(q)) { const rec=recommendations(); return {title:'Prioridades recomendadas',body:rec.length?'Estas recomendaciones se basan en datos y reglas locales verificables.':'No detecté alertas relevantes con los datos disponibles.',list:rec.map(x=>`${x.title} — ${x.detail}`),suggestions:rec.slice(0,3).map(x=>x.question)}; }
    if (/mensaje|whatsapp/.test(q)) return {title:'Mensaje sugerido',body:'Buenas tardes. Esperamos que se encuentre muy bien. Queríamos consultar si necesita reponer sus productos Natura Vida. Podemos prepararle su pedido y coordinar la entrega. <br><br><small>Revisa y personaliza el texto antes de enviarlo.</small>'};
    if (/descuento|promoci/.test(q)) { const product=productByQuestion(q); const pm=q.match(/(\d+(?:[.,]\d+)?)\s*%/); const pct=pm?Number(pm[1].replace(',','.')):5; const sim=discountSimulation(product,pct,1); if(sim) return {title:`Simulación: ${product.name||'Producto'}`,body:`Con ${sim.pct}% de descuento, el precio sería ${money(sim.final)}, la utilidad por unidad ${money(sim.final-sim.cost)} y el margen ${sim.margin.toFixed(1)}%. ${sim.allowed?'<b>Está dentro del margen mínimo.</b>':'<b>No cumple el margen mínimo configurado.</b>'}`,cards:[['Precio actual',money(sim.price)],['Precio final',money(sim.final)],['Margen',sim.margin.toFixed(1)+'%'],['Resultado',sim.allowed?'Permitido':'No recomendado']],action:{label:'Abrir reglas comerciales',tab:'reglas-comerciales'}}; return {title:'Simulación comercial segura',body:'Indica el nombre del producto y el porcentaje. Ejemplo: “Simula 5% de descuento para Aceite de Coco 500 ml”.',action:{label:'Abrir reglas comerciales',tab:'reglas-comerciales'}}; }
    return {title:'Necesito un detalle',body:'¿Qué dato quieres consultar o qué tarea quieres preparar? Indica el producto, cliente o área correspondiente.',clarification:true};
  }

  // ===== V11: secretaría, auditoría y consejería de ventas (cálculos por código, acciones con tu aprobación) =====
  function salesListV11(){return (AppState.sales||[]).filter(s=>s&&!s.voided).slice().sort((a,b)=>Number(b.date||0)-Number(a.date||0));}
  function saleOfClientV11(client){
    if(!client)return null;
    const name=normalizedName(clientDisplayName(client));
    return salesListV11().find(s=>String(s.clientId||'')===String(client.id)||(name&&normalizedName(s.clientName||'')===name))||null;
  }
  function detectSalesOpV11(question){
    const q=normalizedName(question);
    if(!/venta|recibo|comprobante|pedido|entreg|faltan/.test(q))return null;
    if(/(prepara|nueva venta|vende|vendele|cotiza)/.test(q))return null;
    let op='';
    if(/\b(anula|anular|anulame|cancela|cancelar)\b/.test(q))op='sale_void';
    else if(/\b(edita|editar|editame|modifica|modificar|corrige|corregir|cambia|cambiar|agrega|agregar|quita|quitar)\b/.test(q)&&/(venta|pedido)/.test(q))op='sale_edit';
    else if(/(me pago solo|solo me pago|pago solo|solo pago|dejo a deber|queda debiendo|quedo debiendo|al fio|a credito)/.test(q)&&/venta/.test(q)&&extractMoneyAmount(question)>0)op='sale_adjust_payment';
    else if(/(recibo|comprobante|factura)/.test(q)&&/(ultima|reciente|muestra|mostrar|ver |reimprime|enviame|mandame|de la venta)/.test(q))op='open_receipt';
    else if(/(por entregar|pendientes? de entrega|faltantes?|sin entregar|entregar (los )?pendientes?)/.test(q))op='open_backorders';
    if(!op)return null;
    const named = q.match(/(?:venta|pedido|recibo|comprobante|factura)\s+(?:de|para|a nombre de)\s+(?!la ultima venta\b|el ultimo pedido\b|la venta reciente\b)(.+)/);
    const client=named?resolveClientFromText(named[1]):(resolveClientFromText(question)||focusedClientRecord());
    let sale=null;
    const explicitLatest = /\b(ultima|ultimo|reciente)\b/.test(q) && !named;
    if(op!=='open_backorders'){sale=client?saleOfClientV11(client):null;if(!sale&&!client&&explicitLatest)sale=salesListV11()[0]||null;}
    return {op,sale,client,amount:op==='sale_adjust_payment'?extractMoneyAmount(question):0};
  }
  function saleLabelV11(s){return `${esc(s.clientName||'Cliente')} · ${money(s.total)} · ${new Date(Number(s.date||0)).toLocaleString('es-BO',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}`;}
  function salesOpsResponseV11(question){
    const d=detectSalesOpV11(question);if(!d)return null;
    if(d.op==='open_backorders'){
      const st=window.backordersStatsV11?backordersStatsV11():{units:0,sales:[],byProduct:{}};
      return {title:'Pendientes de entrega',body:st.units>0?`Tienes <b>${st.units}</b> unidad(es) vendidas sin stock en <b>${st.sales.length}</b> venta(s).`:'No hay ventas pendientes de entrega.',list:Object.values(st.byProduct||{}).map(b=>`${esc(b.name)} · faltan ${b.missing} (stock ${b.stock}) — ${esc(b.clients.join(', '))}`),suggestions:['Auditoría rápida','¿Qué me aconsejas hacer hoy?']};
    }
    if(!d.sale)return {title:'No encontré esa venta',body:'No pude identificar la venta. Dime el nombre del cliente o entra a <b>Vender → Últimas</b>.',suggestions:['Últimas ventas']};
    const verbo={sale_void:'anular',sale_edit:'editar',sale_adjust_payment:'cambiar el cobro de',open_receipt:'abrir el recibo de'}[d.op];
    const extra=d.op==='sale_adjust_payment'?`Propongo dejar cobrado <b>${money(Math.min(d.amount,Number(d.sale.total||0)))}</b> y el resto como saldo.`:'';
    return {title:'Venta encontrada',body:`Encontré esta venta para ${verbo}: <b>${saleLabelV11(d.sale)}</b>. ${extra} No cambio nada sin tu confirmación.`,suggestions:['Auditoría rápida']};
  }
  function salesOpsProposalV11(question){
    const d=detectSalesOpV11(question);if(!d)return null;
    if(d.op==='open_backorders')return {type:'open_backorders',label:'Abrir pendientes de entrega',summary:'Muestra lo vendido sin stock y permite entregar cuando produzcas.'};
    if(!d.sale)return null;
    const b={saleId:d.sale.id,clientName:d.sale.clientName||''};
    const who=`${d.sale.clientName||'cliente'} (${money(d.sale.total)})`;
    if(d.op==='sale_void')return Object.assign({type:'sale_void',label:'Anular esta venta',summary:`Abre la anulación de la venta de ${who}. Pedirá el motivo y devolverá el stock.`},b);
    if(d.op==='sale_edit')return Object.assign({type:'sale_edit',label:'Editar esta venta',summary:`Carga la venta de ${who} para cambiar productos o cantidades. Se mantiene el mismo recibo.`},b);
    if(d.op==='sale_adjust_payment')return Object.assign({type:'sale_adjust_payment',label:'Cambiar lo cobrado',amount:d.amount,summary:`Abre el cambio de cobro de la venta de ${who} con ${money(d.amount)} cobrados.`},b);
    if(d.op==='open_receipt')return Object.assign({type:'open_receipt',label:'Ver recibo',summary:`Abre el recibo guardado de la venta de ${who}.`},b);
    return null;
  }
  function auditDataV11(){
    const sales=salesListV11(),now=Date.now(),d30=now-30*86400000;
    const bal=s=>window.saleBalanceV725?Number(saleBalanceV725(s)||0):Number(s.pendingBalance||0);
    const debts=sales.map(s=>({s,b:bal(s)})).filter(x=>x.b>.009);
    const sum=arr=>arr.reduce((a,x)=>a+x.b,0);
    const oldDebts=debts.filter(x=>Number(x.s.date||0)<d30);
    const byClient={};
    debts.forEach(x=>{const k=String(x.s.clientId||x.s.clientName||'?');const e=byClient[k]||(byClient[k]={name:x.s.clientName||'Cliente',clientId:x.s.clientId,amount:0,oldAmount:0});e.amount+=x.b;if(Number(x.s.date||0)<d30)e.oldAmount+=x.b;});
    const debtors=Object.values(byClient).sort((a,b)=>b.amount-a.amount);
    const noPhone=debtors.filter(dd=>{const c=(AppState.clients||[]).find(c=>String(c.id)===String(dd.clientId));return !(c&&String(c.phone||'').trim());});
    const edited=sales.filter(s=>s.edited&&Number(s.editedAt||0)>=d30);
    const editedDelta=edited.reduce((a,s)=>a+(Number(s.total||0)-Number(s.previousTotal||0)),0);
    let belowCost=0,belowCostLoss=0;
    sales.filter(s=>Number(s.date||0)>=d30).forEach(s=>(s.items||[]).forEach(i=>{const p=(AppState.products||[]).find(x=>x.id===i.productId);if(!p)return;const cost=productCostV827(p),price=Number(i.unitPrice||0);if(cost>0&&price>0&&price<cost){belowCost++;belowCostLoss+=(cost-price)*Number(i.qty||0);}}));
    const anon=sales.filter(s=>Number(s.date||0)>=d30&&normalizedName(s.clientName||'')==='cliente ocasional');
    const bo=window.backordersStatsV11?backordersStatsV11():{units:0,sales:[],byProduct:{}};
    return {salesCount:sales.length,debtTotal:sum(debts),oldDebtCount:oldDebts.length,oldDebtTotal:sum(oldDebts),debtors,noPhone,edited,editedDelta,belowCost,belowCostLoss,anonCount:anon.length,anonTotal:anon.reduce((a,s)=>a+Number(s.total||0),0),backorders:bo};
  }
  function auditSignalsV11(){
    const a=auditDataV11();
    return {salesReviewed:a.salesCount,debtTotal:round2(a.debtTotal),debtOver30DaysCount:a.oldDebtCount,debtOver30DaysTotal:round2(a.oldDebtTotal),debtorsWithoutPhone:a.noPhone.length,editedSales30d:a.edited.length,belowCostLines30d:a.belowCost,belowCostLoss30d:round2(a.belowCostLoss),occasionalClientSales30d:a.anonCount,backorderUnits:a.backorders.units,backorderSales:a.backorders.sales.length};
  }
  function auditReportV11(){
    const a=auditDataV11(),list=[];
    const worst=a.debtors.filter(d=>d.oldAmount>0).sort((x,y)=>y.oldAmount-x.oldAmount).slice(0,3).map(d=>`${esc(d.name)} ${money(d.oldAmount)}`).join(', ');
    if(a.oldDebtCount)list.push(`🔴 ${a.oldDebtCount} venta(s) con saldo de más de 30 días: ${money(a.oldDebtTotal)}. Mayores: ${worst}.`);
    if(a.belowCost)list.push(`🔴 ${a.belowCost} línea(s) vendidas por debajo del costo en 30 días (pérdida aprox. ${money(a.belowCostLoss)}). Revisa esos precios.`);
    if(a.backorders.units)list.push(`🟠 ${a.backorders.units} unidad(es) vendidas sin stock en ${a.backorders.sales.length} venta(s): hay que producir o reponer.`);
    if(a.noPhone.length)list.push(`🟠 ${a.noPhone.length} cliente(s) con deuda sin teléfono: ${a.noPhone.slice(0,3).map(d=>esc(d.name)).join(', ')}. No podrás cobrarles por mensaje.`);
    if(a.edited.length)list.push(`🔵 ${a.edited.length} venta(s) editadas en 30 días (diferencia neta ${a.editedDelta>=0?'+':''}${money(a.editedDelta)}).`);
    if(a.anonCount)list.push(`🔵 ${a.anonCount} venta(s) a "Cliente ocasional" por ${money(a.anonTotal)}: sin trazabilidad de cliente.`);
    if(!list.length)list.push('✅ No encontré señales de alerta en tus ventas de los últimos 30 días.');
    return {title:'Auditoría rápida de ventas',body:`Revisé <b>${a.salesCount}</b> ventas registradas. Saldo de ventas por cobrar: <b>${money(a.debtTotal)}</b>. Cifras de ventas disponibles en la copia local; no incluyen necesariamente toda la cartera histórica.`,list,suggestions:['¿Qué me aconsejas hacer hoy?','Pendientes de entrega'],action:a.debtTotal>.009?{tab:'por-cobrar',label:'Abrir cuentas por cobrar'}:undefined};
  }
  function adviceV11(){
    const a=auditDataV11(),ss=stockStats(),list=[];
    if(a.oldDebtTotal>.009){const w=a.debtors.filter(d=>d.oldAmount>0).sort((x,y)=>y.oldAmount-x.oldAmount)[0];list.push(`1. Cobra primero: ${money(a.oldDebtTotal)} llevan más de 30 días${w?`; empieza por ${esc(w.name)} (${money(w.oldAmount)})`:''}. Es dinero ya vendido.`);}
    const bp=Object.values(a.backorders.byProduct||{}).sort((x,y)=>y.missing-x.missing)[0];
    if(bp)list.push(`${list.length+1}. Produce o repón ${esc(bp.name)}: faltan ${bp.missing} para cumplir ventas ya hechas (${esc(bp.clients.join(', '))}).`);
    if(a.belowCost)list.push(`${list.length+1}. Corrige precios: ${a.belowCost} línea(s) se vendieron bajo el costo (${money(a.belowCostLoss)} de pérdida aprox.).`);
    if(a.noPhone.length)list.push(`${list.length+1}. Pide el teléfono a ${a.noPhone.slice(0,3).map(d=>esc(d.name)).join(', ')}: tienen deuda y no puedes contactarlos.`);
    const crit=(ss.critical||[]).slice(0,3).map(p=>esc(p.name));
    if(crit.length)list.push(`${list.length+1}. Stock crítico: ${crit.join(', ')}.`);
    if(!list.length)list.push('No aparecen estas alertas en los datos disponibles. Buen momento para visitar clientes inactivos.');
    return {title:'Qué te aconsejo hacer hoy',body:'Ordené las prioridades por impacto en dinero, con datos reales de tu sistema.',list:list.slice(0,5),suggestions:['Auditoría rápida','Pendientes de entrega'],action:a.oldDebtTotal>.009?{tab:'por-cobrar',label:'Abrir cuentas por cobrar'}:undefined};
  }
  function isAuditOrAdviceV11(value){const q=normalizedName(value);return /(audit|revisa mi negocio|revisa las ventas|irregularidad|inconsistenc|control interno)/.test(q)?'audit':(/(aconsej|que me recomiendas|prioridades|que hago hoy|por donde empiezo)/.test(q)?'advice':'');}
  function auditOrAdviceV11(question){const k=isAuditOrAdviceV11(question);return k==='audit'?auditReportV11():k==='advice'?adviceV11():null;}
  function isSalesOpsV11(value){return !!isAuditOrAdviceV11(value)||!!detectSalesOpV11(value);}

  function directorOperationalResponseV830(question){
    const v11=salesOpsResponseV11(question)||auditOrAdviceV11(question);
    if(v11){
      const r=enrichResponse(v11,question);
      r.engine='director';r.model='Núcleo operativo Natura Vida';r.confidence=v11.title==='No encontré esa venta'?'baja':'alta';r.directorMode='operate';
      r.body=`<span class="nvAiDirectorStampV830">Núcleo operativo verificable</span>${r.body||''}`;
      return r;
    }
    const local=answerLocal(question);
    const draft=resolveDraftActionV829(question,local||{});
    if(!draft||draft.type==='none') return null;
    let response=enrichResponse(local||{},question);
    response=shapeOperationalResponseV829(question,response);
    response.engine='director';
    response.model='Núcleo operativo Natura Vida';
    response.confidence=draft.missingFields?.length?'media':'alta';
    response.directorMode='operate';
    response.title=response.title||'Trabajo preparado por el Director Administrativo';
    response.body=`<span class="nvAiDirectorStampV830">Núcleo operativo verificable</span>${response.body||''}`;
    return response;
  }
  function mergeDirectorWithExternalV830(question,external){
    const deterministic=directorOperationalResponseV830(question);
    if(!deterministic) return external;
    const draft=deterministic.draftAction||resolveDraftActionV829(question,deterministic);
    if(external?.body && !draft?.missingFields?.length){
      deterministic.list=[...(deterministic.list||[]),...((external.list||[]).filter(Boolean).slice(0,2))];
      deterministic.externalInsight=true;
    }
    return deterministic;
  }

  function normalizeEntry(entry){
    if(!entry||typeof entry!=='object') return null;
    const base={id:entry.id||uid(),requestId:String(entry.requestId||''),at:Number(entry.at)||Date.now()};
    if(entry.role==='user' && typeof entry.text==='string') return {...base,role:'user',text:entry.text.slice(0,1500)};
    if(entry.role==='assistant' && entry.response && typeof entry.response==='object') return {...base,role:'assistant',response:entry.response};
    return null;
  }
  function entryFingerprintV824(entry){
    if(!entry) return '';
    if(entry.role==='user') return `u:${normalizedName(entry.text)}`;
    const r=entry.response||{};
    return `a:${normalizedName([r.title,r.body,(r.list||[]).join('|')].join('|')).slice(0,900)}`;
  }
  function dedupeEntriesV824(entries){
    const out=[]; const requests=new Set();
    (entries||[]).map(normalizeEntry).filter(Boolean).forEach(entry=>{
      if(entry.requestId && requests.has(`${entry.role}:${entry.requestId}`)) return;
      const last=out[out.length-1];
      if(last && last.role===entry.role && entryFingerprintV824(last)===entryFingerprintV824(entry)) return;
      out.push(entry);
      if(entry.requestId) requests.add(`${entry.role}:${entry.requestId}`);
    });
    return out.slice(-MAX_ENTRIES);
  }
  function readConversation(){
    try {
      const data=JSON.parse(localStorage.getItem(historyKey())||'[]');
      const clean=dedupeEntriesV824(Array.isArray(data)?data:[]);
      if(JSON.stringify(clean)!==JSON.stringify(Array.isArray(data)?data:[])) writeConversation(clean);
      return clean;
    } catch(_) { return []; }
  }
  function writeConversation(entries){
    try { localStorage.setItem(historyKey(),JSON.stringify(dedupeEntriesV824(entries))); }
    catch(_) {}
  }
  function addEntry(entry){
    const rows=readConversation();
    const normalized=normalizeEntry(entry);
    if(!normalized) return null;
    if(normalized.requestId && rows.some(x=>x.role===normalized.role&&x.requestId===normalized.requestId)) return rows.find(x=>x.role===normalized.role&&x.requestId===normalized.requestId)||null;
    const last=rows[rows.length-1];
    if(last && last.role===normalized.role && entryFingerprintV824(last)===entryFingerprintV824(normalized)) return last;
    rows.push(normalized);
    writeConversation(rows);
    return normalized;
  }
  function clearConversation(){
    try { localStorage.removeItem(historyKey()); } catch(_) {}
  }
  function readArchivesV824(){
    try{const rows=JSON.parse(localStorage.getItem(archiveKey())||'[]');return (Array.isArray(rows)?rows:[]).slice(-MAX_ARCHIVES);}catch(_){return[];}
  }
  function saveArchivesV824(rows){try{localStorage.setItem(archiveKey(),JSON.stringify((rows||[]).slice(-MAX_ARCHIVES)));}catch(_){} }
  function conversationTitleV824(entries){
    const first=(entries||[]).find(x=>x.role==='user'&&String(x.text||'').trim());
    return clampText(first?.text||assistantContext.label||'Conversación del asistente',58);
  }
  function archiveCurrentConversationV824(){
    const entries=readConversation(); if(!entries.length) return null;
    const archives=readArchivesV824();
    const fingerprint=entryFingerprintV824(entries[0])+entryFingerprintV824(entries[entries.length-1]);
    if(!archives.some(x=>x.fingerprint===fingerprint)) archives.push({id:uid(),title:conversationTitleV824(entries),context:assistantContext.label,createdAt:entries[0]?.at||Date.now(),updatedAt:entries[entries.length-1]?.at||Date.now(),fingerprint,entries});
    saveArchivesV824(archives); return archives[archives.length-1]||null;
  }
  function startNewConversationV824(){
    archiveCurrentConversationV824(); clearConversation(); pendingQuestion=''; pendingRequestId=''; renderConversation(false); renderThreadPanelV825(); setDashboardCollapsedV824(false);
  }
  function restoreArchiveV824(id){
    const archive=readArchivesV824().find(x=>x.id===id); if(!archive) return;
    archiveCurrentConversationV824(); writeConversation(archive.entries||[]); document.getElementById('nvAiHistoryOverlay')?.remove(); renderConversation(false); renderThreadPanelV825(); setTimeout(()=>scrollLatestV824(true),60);
  }
  function deleteArchiveV824(id){ saveArchivesV824(readArchivesV824().filter(x=>x.id!==id)); renderThreadPanelV825(); showConversationHistoryV824(); }
  function dashboardCollapsedV824(){
    try{const raw=localStorage.getItem(dashboardKey());if(raw!==null)return raw==='1';}catch(_){}
    return readConversation().length>=4;
  }
  function setDashboardCollapsedV824(value){
    try{localStorage.setItem(dashboardKey(),value?'1':'0');}catch(_){}
    const dashboard=document.getElementById('nvAiDashboardV824'); if(dashboard) dashboard.classList.toggle('collapsed',!!value);
    const label=document.getElementById('nvAiDashboardStateV824'); if(label) label.textContent=value?'Mostrar':'Ocultar';
    const arrow=document.getElementById('nvAiDashboardArrowV824'); if(arrow) arrow.textContent=value?'⌄':'⌃';
  }
  function showConversationHistoryV824(){
    document.getElementById('nvAiHistoryOverlay')?.remove();
    const archives=readArchivesV824().slice().reverse(), current=readConversation();
    document.body.insertAdjacentHTML('beforeend',`<div class="nvAiOverlay" id="nvAiHistoryOverlay"><section class="nvAiSheet" role="dialog" aria-modal="true"><div class="nvAiHandle"></div><button class="nvAiClose" id="nvAiHistoryCloseV824" type="button">×</button><div class="nvAiSheetIntro"><div class="nvAiAvatar">${botSvg()}</div><div><h2>Chats</h2><p>Guardados en este dispositivo.</p></div></div><div class="nvAiHistoryListV824"><article class="nvAiHistoryItemV824"><strong>Chat actual</strong><small>${current.length} mensajes</small><button id="nvAiOpenCurrentV131" type="button">Volver al chat</button></article>${archives.length?archives.map(a=>`<article class="nvAiHistoryItemV824"><strong>${esc(a.title)}</strong><small>${new Date(a.updatedAt||Date.now()).toLocaleString('es-BO')} · ${(a.entries||[]).length} mensajes</small><div><button type="button" data-open-archive="${esc(a.id)}">Abrir</button><button type="button" class="danger" data-delete-archive="${esc(a.id)}">Borrar</button></div></article>`).join(''):'<p class="nvAiNoRec">Todavía no existen conversaciones archivadas.</p>'}</div><div class="nvAiActionButtons" style="margin-top:12px"><button class="btn" id="nvAiNewFromHistoryV824" type="button">Nueva conversación</button></div></section></div>`);
    document.getElementById('nvAiHistoryCloseV824').onclick=()=>document.getElementById('nvAiHistoryOverlay')?.remove();
    document.getElementById('nvAiHistoryOverlay').onclick=e=>{if(e.target.id==='nvAiHistoryOverlay')e.currentTarget.remove();};
    document.querySelectorAll('[data-open-archive]').forEach(b=>b.onclick=()=>restoreArchiveV824(b.dataset.openArchive));
    document.querySelectorAll('[data-delete-archive]').forEach(b=>b.onclick=()=>{if(!window.confirm||window.confirm('¿Borrar esta conversación archivada?'))deleteArchiveV824(b.dataset.deleteArchive);});
    document.getElementById('nvAiOpenCurrentV131').onclick=()=>{document.getElementById('nvAiHistoryOverlay')?.remove();scrollLatestV824(true);};
    document.getElementById('nvAiNewFromHistoryV824').onclick=()=>{startNewConversationV824();document.getElementById('nvAiHistoryOverlay')?.remove();};
  }

  function renderThreadPanelV825(){
    const panel=document.getElementById('nvAiThreadPanelV825');if(!panel)return;
    const current=readConversation(),archives=readArchivesV824().slice().reverse();
    panel.innerHTML=`<div class="nvAiThreadsHeadV825"><strong>Conversaciones</strong><button type="button" id="nvAiThreadNewV825">＋</button></div><button type="button" class="nvAiThreadCurrentV825 active"><span>${esc(conversationTitleV824(current)||assistantContext.label||'Conversación actual')}</span><small>${current.length} mensaje(s) · actual</small></button><div class="nvAiThreadArchiveV825">${archives.length?archives.map(a=>`<article><button type="button" data-thread-open="${esc(a.id)}"><span>${esc(a.title)}</span><small>${new Date(a.updatedAt||Date.now()).toLocaleDateString('es-BO')} · ${(a.entries||[]).length}</small></button><button class="delete" type="button" data-thread-delete="${esc(a.id)}" aria-label="Borrar conversación">×</button></article>`).join(''):'<p>Los chats anteriores aparecerán aquí.</p>'}</div><button type="button" class="nvAiThreadAllV825" id="nvAiThreadAllV825">Administrar historial</button>`;
    panel.querySelector('#nvAiThreadNewV825').onclick=()=>{if(!window.confirm||window.confirm('¿Iniciar una conversación nueva?')){startNewConversationV824();panel.classList.remove('open');}};
    panel.querySelector('#nvAiThreadAllV825').onclick=showConversationHistoryV824;
    panel.querySelectorAll('[data-thread-open]').forEach(b=>b.onclick=()=>{restoreArchiveV824(b.dataset.threadOpen);panel.classList.remove('open');});
    panel.querySelectorAll('[data-thread-delete]').forEach(b=>b.onclick=e=>{e.stopPropagation();if(!window.confirm||window.confirm('¿Borrar esta conversación?')){saveArchivesV824(readArchivesV824().filter(x=>x.id!==b.dataset.threadDelete));renderThreadPanelV825();}});
  }
  function toggleThreadsV825(force){const panel=document.getElementById('nvAiThreadPanelV825');if(!panel)return;panel.classList.toggle('open',typeof force==='boolean'?force:!panel.classList.contains('open'));}

  function plainTextV826(value){
    const el=document.createElement('div');el.innerHTML=String(value||'');return String(el.textContent||el.innerText||'').replace(/\s+/g,' ').trim();
  }
  function responseSpeechTextV826(r){
    const parts=[r?.title,plainTextV826(r?.body)];
    (r?.cards||[]).forEach(row=>parts.push(`${row[0]}: ${row[1]}`));
    (r?.list||[]).forEach(item=>parts.push(item));
    return parts.filter(Boolean).join('. ').slice(0,6000);
  }
  function resetSpeechButtonsV826(){
    document.querySelectorAll('[data-ai-speak]').forEach(button=>{button.classList.remove('speaking');button.textContent='🔊 Escuchar';});
    activeSpeechButtonV826=null;activeSpeechV826=null;
  }
  function stopSpeechV826(){
    try{window.speechSynthesis?.cancel();}catch(_){}
    resetSpeechButtonsV826();
  }
  function speakTextV826(text,button){
    if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined'){window.showToast?.('La lectura en voz alta no está disponible en este dispositivo.','error');return;}
    if(button?.classList.contains('speaking')){stopSpeechV826();return;}
    stopSpeechV826();
    const utterance=new SpeechSynthesisUtterance(String(text||''));
    utterance.lang='es-BO';utterance.rate=.96;utterance.pitch=1;utterance.volume=1;
    const voices=window.speechSynthesis.getVoices?.()||[];
    utterance.voice=voices.find(v=>/^es(-|_)/i.test(v.lang)&&/boliv|latino|español/i.test(v.name))||voices.find(v=>/^es(-|_)/i.test(v.lang))||null;
    utterance.onend=resetSpeechButtonsV826;utterance.onerror=resetSpeechButtonsV826;
    activeSpeechV826=utterance;activeSpeechButtonV826=button;
    if(button){button.classList.add('speaking');button.textContent='■ Detener';}
    window.speechSynthesis.speak(utterance);
  }

  function wholesaleBadgeV131(type){
    return type==='wholesale'?'<em class="nv131ClientWholesaleMark" title="Mayorista" role="img" aria-label="Mayorista">M</em>':'';
  }
  async function verifiedClientRowsV131(result,verified){
    if(!verified||result.intent!=='client_search'||!Array.isArray(result.client_matches))return [];
    const matches=result.client_matches.slice(0,12);
    if(!matches.length)return matches;
    try{
      const query=window.getSupabaseClient?.()?.from('clients').select('id,customer_type:payload->>customerType,deleted:payload->deletedAt,status:payload->>status').in('id',matches.map(c=>c.id));
      if(!query)return matches;
      const {data,error}=await withTimeout(query,1500);
      if(error||!Array.isArray(data))return matches;
      const wholesale=new Set(data.filter(c=>c.customer_type==='wholesale'&&!c.deleted&&!['archived','deleted'].includes(c.status)).map(c=>c.id));
      return matches.map(c=>({...c,customer_type:wholesale.has(c.id)?'wholesale':null}));
    }catch(_){return matches;}
  }

  function businessReportV131(result){
    if(result?.intent==='business_priorities'&&result.source==='supabase'&&result.priorities){
      const v=result.priorities;
      const number=x=>Number.isSafeInteger(x)&&x>=0?String(x):'Sin verificar';
      const amount=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?'Bs '+new Intl.NumberFormat('es-BO',{maximumFractionDigits:2}).format(x):'Sin verificar';
      const rows=[['Pedidos con faltantes',number(v.short),''],['Pedidos que podés completar',number(v.ready),''],['Saldo de ventas registradas',amount(v.due),''],['Productos con stock bajo',number(v.low),'']];
      if(v.orders_unverified>0)rows.push(['Pedidos sin verificar',number(v.orders_unverified),'']);
      if(v.stock_unverified>0)rows.push(['Productos sin verificar',number(v.stock_unverified),'']);
      return {rows,valueHeading:'Dato',note:'Sugerencia de revisión. No cambia pedidos, cobros ni inventario.',intro:true};
    }
    const combined=result?.intent==='sales_and_receivables';
    if(!combined&&result?.intent!=='receivables_open')return null;
    const verified=x=>x?.source==='supabase'&&Number.isFinite(Date.parse(x.checked_at));
    const sales=verified(result.sales)?result.sales:null, debt=verified(combined?result.receivables:result)?(combined?result.receivables:result):null;
    const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
    if(!valid(sales?.total_bob)&&!valid(debt?.pending_bob)&&!valid(debt?.pending_orders_bob))return null;
    const amount=v=>valid(v)?'Bs '+new Intl.NumberFormat('es-BO',{minimumFractionDigits:0,maximumFractionDigits:2}).format(v):'Sin verificar';
    const count=(v,one,many)=>Number.isSafeInteger(v)&&v>=0?v+' '+(v===1?one:many):'';
    const rows=[];
    if(combined)rows.push([sales&&['today','yesterday','week','month'].includes(sales.period)?verifiedSalesTitleV131(sales.period):'Ventas del periodo',amount(sales?.total_bob),count(sales?.count,'venta','ventas')]);
    rows.push(['Saldo de ventas registradas',amount(debt?.pending_bob),'']);
    rows.push(['Pedidos por entregar y cobrar',amount(debt?.pending_orders_bob),valid(debt?.pending_orders_bob)?count(debt?.pending_orders_count,'pedido','pedidos'):'']);
    return {rows,note:(combined?'Lo vendido no equivale a lo cobrado. ':'')+'Los pedidos aún no son ventas. No incluye cuentas históricas importadas.'};
  }
  function deliveryReadinessReportV131(result){
    const plan=result?.delivery_plan;
    if(result?.intent!=='delivery_readiness'||result?.source!=='supabase'||!Number.isFinite(Date.parse(result.checked_at))||!Array.isArray(plan?.orders))return null;
    const rows=plan.orders.slice(0,20).filter(o=>o&&typeof o.name==='string'&&['ready','short','unverified'].includes(o.state)).map(o=>{
      const shortages=Array.isArray(o.shortages)?o.shortages.filter(x=>x&&typeof x.name==='string'&&Number.isSafeInteger(x.units)&&x.units>0).slice(0,6).map(x=>x.name+': faltan '+x.units):[];
      const unknown=Array.isArray(o.unknown)?o.unknown.filter(x=>typeof x==='string').slice(0,6):[];
      return {name:o.name,state:o.state,detail:[...shortages,...(unknown.length?['Sin confirmar: '+unknown.join(', ')]:[]),...(o.truncated?['Hay más productos por revisar.']:[])].join(' · ')};
    });
    const omitted=Number.isSafeInteger(plan.omitted)&&plan.omitted>0?plan.omitted:0;
    return {rows,omitted};
  }
  function renderDeliveryReadinessV131(r){
    const plan=r.deliveryReport,labels={ready:'Completo',short:'Con faltantes',unverified:'Sin verificar'};
    const note='Se revisan de más antiguo a más reciente y solo se asigna stock en el cálculo a pedidos completos. No se reservó stock ni se confirmó ninguna entrega.';
    const compact=plan.rows.map(o=>o.name+': '+labels[o.state]+(o.detail?' ('+o.detail+')':''));
    const more=plan.omitted?'Hay '+plan.omitted+' pedidos más. Abrí Pedidos para verlos.':'';
    const summary=[r.title,plainTextV826(r.body),...compact,more,note].filter(Boolean).join('\n');
    return `<p>${r.body}</p>${plan.rows.length?`<table class="nvAiBusinessReportV131 nvAiDeliveryReportV131" aria-label="Disponibilidad por pedido"><thead><tr><th scope="col">Pedido</th><th scope="col">Con el stock actual</th></tr></thead><tbody>${plan.rows.map(o=>`<tr><th scope="row">${esc(o.name)}${o.detail?`<small>${esc(o.detail)}</small>`:''}</th><td>${esc(labels[o.state])}</td></tr>`).join('')}</tbody></table>`:''}${more?`<p class="nvAiBusinessNoteV131">${esc(more)}</p>`:''}<p class="nvAiBusinessNoteV131">${esc(note)}</p><button class="nvAiInlineAction" type="button" data-ai-copy-summary="${esc(encodeURIComponent(summary))}">Copiar resumen</button>`;
  }
  function renderBusinessReportV131(r){
    if(r.deliveryReport)return renderDeliveryReadinessV131(r);

    const report=r.businessReport;
    if(!report?.rows?.length)return '<p>'+(r.body||'')+'</p>';
    const summary=[r.title,...report.rows.map(([label,value,count])=>label+': '+value+(count?' ('+count+')':'')),report.note].join('\n');
    return `${report.intro?`<p>${r.body||''}</p>`:''}<table class="nvAiBusinessReportV131" aria-label="${esc(r.title)}"><thead><tr><th scope="col">Concepto</th><th scope="col">${esc(report.valueHeading||'Importe')}</th></tr></thead><tbody>${report.rows.map(([label,value,count])=>`<tr><th scope="row">${esc(label)}${count?`<small>${esc(count)}</small>`:''}</th><td>${esc(value)}</td></tr>`).join('')}</tbody></table><p class="nvAiBusinessNoteV131">${esc(report.note)}</p>${report.intro?'':`<details class="nvAiBusinessDetailV131"><summary>Ver detalle</summary><p>${r.body||''}</p></details>`}<button class="nvAiInlineAction" type="button" data-ai-copy-summary="${esc(encodeURIComponent(summary))}">Copiar resumen</button>`;
  }

  function renderResponse(r,entry={}){
    if(verifiedReaderOnlyV131())r={...r,proposals:[],action:null};
    const source=r.clarification?'':r.engine==='partial-verified'?'<span class="nvAiAnswerSource fallback">Verificación parcial</span>':r.engine==='supabase'?'<span class="nvAiAnswerSource local">Supabase · verificado</span>':r.engine==='unverified'?'<span class="nvAiAnswerSource fallback">Sin dato confirmado</span>':r.engine==='external'?`<span class="nvAiAnswerSource external">IA · ${esc(r.model||'Motor externo')}</span>`:r.engine==='director'?'<span class="nvAiAnswerSource directorV830">Director operativo</span>':r.engine==='local-fallback'?'<span class="nvAiAnswerSource fallback">Respaldo local</span>':'<span class="nvAiAnswerSource local">Cálculo local</span>';
    const confidence=r.confidence?`<span class="nvAiConfidence">Confianza ${esc(r.confidence)}</span>`:'';
    return `<article class="nvAiMessage assistant" data-request-id="${esc(entry.requestId||'')}"><div class="nvAiBotMini">${botSvg('mini')}</div><div class="nvAiBubble"><div class="nvAiAnswerHead"><strong>${esc(r.title)}</strong><span>${source}${confidence}</span></div>${renderBusinessReportV131(r)}${r.cards?`<div class="nvAiMetrics">${r.cards.map(x=>`<div><small>${esc(x[0])}</small><b>${esc(x[1])}</b></div>`).join('')}</div>`:''}${r.table?`<div class="nvAiTable"><div class="head"><span>Producto</span><span>Unid.</span><span>Utilidad</span><span>Margen</span></div>${r.table.map(row=>`<div>${row.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`).join('')}</div>`:''}${r.proposals?.length?`<div class="nvAiActionPanel ${r.operationalReady?'readyV829':''}"><span>${r.operationalReady?'Trabajo listo para revisión':'Acciones con confirmación'}</span><div class="nvAiActionGrid">${r.proposals.map((a,index)=>`<button class="${index===0&&r.operationalReady?'primaryV829':''}" type="button" data-ai-action="${esc(encodeURIComponent(JSON.stringify(a)))}"><b>${esc(a.label)}</b><small>${esc(a.summary||'Revisar antes de continuar')}</small></button>`).join('')}</div></div>`:''}${!verifiedReaderOnlyV131()&&r.repDraft?`<button type="button" class="btn outline" data-ai-rep-draft="${esc(r.repDraft)}">Revisar borrador</button>`:''}${r.clientMatches?.length?`<div class="nvAiStartCardsV131" role="group" aria-label="Fichas encontradas">${r.clientMatches.map((c,i)=>`<button type="button" data-ai-client-id="${esc(c.id)}" data-ai-client-name="${esc(c.name)}" data-ai-client-description="${esc(c.description||'')}"><b>${esc(c.name)}${wholesaleBadgeV131(c.customer_type)}</b><span>${esc(c.description||'Sin zona registrada')} · Ver ficha${r.clientMatches.filter(x=>x.name===c.name&&x.description===c.description).length>1?' '+(i+1):''}</span></button>`).join('')}</div>`:''}${r.list?.length?`<ul>${r.list.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}${r.diagnostic?`<div class="nvAiDiagnosticV824"><strong>${r.readOnlyQuery?'Verificación de datos':'Diagnóstico del motor'}</strong><br>${esc(r.diagnostic)}</div>`:''}${r.action&&!r.proposals?.some(a=>a.type==='open_tab'&&a.tab===r.action.tab)?`<button class="nvAiInlineAction" type="button" data-ai-tab="${esc(r.action.tab)}">${esc(r.action.label)}</button>`:''}${r.stockChoices?.length?`<div class="nvAiStartCardsV131" aria-label="Productos encontrados">${r.stockChoices.map(x=>`<button type="button" data-ai-stock-name="${esc(x.name)}" data-ai-stock-sku="${esc(x.sku||'')}" data-ai-stock-kind="${x.kind==='price'?'price':'stock'}"><b>${esc(x.name)}</b><span>${x.kind==='price'?'Ver precios':'Ver stock disponible'}</span></button>`).join('')}</div>`:''}${r.suggestions?.length?`<div class="nvAiSuggestions">${r.suggestions.map(x=>`<button type="button" data-ai-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>`:''}<div class="nvAiSpeechToolsV826"><button type="button" data-ai-speak="${esc(encodeURIComponent(responseSpeechTextV826(r)))}">🔊 Escuchar</button></div></div></article>`;
  }
  function renderEntry(entry){
    if(entry.role==='user') return `<article class="nvAiMessage user" data-ai-entry="${esc(entry.id)}" data-request-id="${esc(entry.requestId||'')}"><div class="nvAiBubble">${esc(entry.text)}</div></article>`;
    return renderResponse(entry.response||{title:'Respuesta',body:'Sin contenido.'},entry);
  }
  function paintAssistantInboxV131(){
    const banner=document.getElementById('nvAiInboxNoticeV131');
    if(!banner)return;
    const count=window.getInboxUnreadForAssistantV131?.();
    banner.hidden=!adminAllowed()||!Number.isSafeInteger(count)||count<1;
    if(!banner.hidden)banner.textContent=count===1?'1 mensaje sin leer · Abrir buzón':count+' mensajes sin leer · Abrir buzón';
  }
  window.addEventListener('nv:inbox-unread',paintAssistantInboxV131);
  const verifiedSalesTitleV131=period=>({today:'Ventas de hoy',yesterday:'Ventas de ayer',week:'Ventas de esta semana',month:'Ventas de este mes'})[period]||'Ventas de hoy';
  const verifiedReaderOnlyV131=()=>window.NATURA_ONLINE_CONFIG?.assistantReadOnly===true;
  function welcomeHtml(){
    if(verifiedReaderOnlyV131())return `<div class="nvAiChatWelcomeV131"><strong>¿Qué querés consultar?</strong><p>Solo lectura. Esta versión no registra cambios.</p><div class="nvAiStartCardsV131" role="group" aria-label="Consultas de solo lectura"><button type="button" data-ai-q="Clientes"><b>Clientes</b><span>Buscar por nombre o ciudad</span></button><button type="button" data-ai-q="¿Cuántas ventas se registraron hoy?"><b>Ventas de hoy</b><span>Cantidad y total registrado</span></button><button type="button" data-ai-q="¿Cuánto se vendió ayer?"><b>Ventas de ayer</b><span>Resumen del día anterior</span></button><button type="button" data-ai-q="¿Cuánto falta cobrar?"><b>Por cobrar</b><span>Ventas con saldo pendiente</span></button></div></div>`;
    return `<div class="nvAiChatWelcomeV131"><strong>¿En qué te ayudo?</strong><p>Consulta tu negocio o prepara un cambio para revisar.</p><div class="nvAiStartCardsV131" role="group" aria-label="Consultas del negocio"><button type="button" data-ai-q="¿Cuántas ventas se registraron hoy?"><b>Ventas de hoy</b><span>Cantidad y total registrado</span></button><button type="button" data-ai-q="¿Qué productos tienen stock bajo?"><b>Stock bajo</b><span>Saldo después de compromisos</span></button><button type="button" data-ai-q="¿Cuántos pedidos mayoristas están por entregar?"><b>Pedidos por entregar</b><span>Mayoristas pendientes</span></button><button type="button" data-ai-q="¿Cuánto falta cobrar?"><b>Por cobrar</b><span>Ventas con saldo pendiente</span></button><button type="button" data-ai-q="¿Qué pedidos puedo entregar hoy?"><b>Qué pedidos puedo entregar</b><span>Cruzar pedidos con stock disponible</span></button></div></div>`;
  }
  function thinkingHtml(){
    return `<article class="nvAiMessage assistant nvAiThinking"><div class="nvAiBotMini">${botSvg('mini')}</div><div class="nvAiBubble"><span class="nvAiTyping"><i></i><i></i><i></i></span><small>${engineState.mode==='external'?'Consultando el motor IA…':'Calculando con los datos locales…'}</small></div></article>`;
  }
  function bindInline(root=document){
    root.querySelectorAll?.('[data-ai-copy-summary]').forEach(b=>{b.onclick=async()=>{
      if(!adminAllowed())return;
      const content=decodeURIComponent(b.dataset.aiCopySummary||'');
      try{
        if(!navigator.clipboard?.writeText)throw Error('Portapapeles no disponible');
        await navigator.clipboard.writeText(content);
        b.textContent='Resumen copiado';
      }catch(_){
        const field=document.createElement('textarea');field.value=content;field.readOnly=true;
        field.setAttribute('aria-label','Resumen para copiar');field.className='nvAiBusinessCopyV131';
        b.after(field);field.focus();field.select();b.remove();
        window.showToast?.('Selecciona y copia el resumen.','info');
      }
    };});
    root.querySelectorAll?.('[data-ai-stock-name]').forEach(b=>{b.onclick=()=>{
      const name=b.dataset.aiStockName,sku=b.dataset.aiStockSku;
      if(name){const prefix=b.dataset.aiStockKind==='price'?'Precio de ':'Stock de ';void ask(prefix+name,{stockLookup:prefix+(sku?'SKU '+sku:name)});}
    };});
    root.querySelectorAll?.('[data-ai-client-id]').forEach(b=>{b.onclick=async()=>{
      if(!adminAllowed())return;
      const viewer=userKey(),id=b.dataset.aiClientId;
      const sb=window.getSupabaseClient?.();
      if(!sb?.from){window.showToast?.('No pude verificar esta ficha.','error');return;}
      b.disabled=true;let timer;
      try{
        const query=sb.from('clients').select('id,name,city:payload->>city,business:payload->>businessName,zone:payload->>zone,region:payload->>regionName,location_label:payload->>locationLabel,customer_type:payload->>customerType,deleted:payload->deletedAt,status:payload->>status').eq('id',id).maybeSingle();
        const {data,error}=await Promise.race([query,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tiempo agotado')),6500);})]);
        if(!b.isConnected||userKey()!==viewer||!adminAllowed())return;
        if(error||data?.id!==id||data.deleted||['archived','deleted'].includes(data.status))throw Error('Ficha no disponible');
        const local=()=> (window.AppState?.clients||[]).find(c=>String(c.id)===id);
        const allowedEdit=()=>userKey()===viewer&&adminAllowed()&&!verifiedReaderOnlyV131();
        const canEdit=allowedEdit(), current=local();
        const business=data.business&&data.business!==data.name?data.business:'';
        const place=[...new Set([data.city||data.region,data.zone].filter(Boolean))].join(' · ');
        const mapLabel=data.location_label?'Ubicación guardada':'Sin ubicación guardada';
        const type=({retail:'Unitario',wholesale:'Mayorista',unit:'Unitario'})[data.customer_type]||'';
        window.openSheet?.(`<section class="nvAiCustomerProfileV131"><h2>${esc(data.name)} <button type="button" id="nvAiClientClose" aria-label="Cerrar ficha">×</button></h2><p>Perfil de cliente${type?' · '+esc(type):''}${business?' · '+esc(business):''}</p><dl><div><dt>Ciudad o zona</dt><dd>${esc(place||'Sin zona registrada')}</dd></div><div><dt>Mapa</dt><dd>${esc(mapLabel)}</dd></div></dl><div class="actions">${canEdit?(current?'<button type="button" class="btn" id="nvAiClientEdit">Editar ficha</button><button type="button" class="btn outline" id="nvAiClientMap">Ubicar en el mapa</button>':'<button type="button" class="btn outline" id="nvAiOpenDirectory">Abrir Clientes</button>'):''}${current?'<button type="button" class="btn outline" id="nvAiClientPurchases">Ver historial de compras</button>':''}</div><p class="muted">Todavía no se modificó ningún dato.</p></section>`,(overlay,close)=>{
          overlay.querySelector('#nvAiClientClose').onclick=close;
          overlay.querySelector('#nvAiClientPurchases')?.addEventListener('click',()=>{close();if(userKey()===viewer&&adminAllowed()&&local())window.openClientHistory?.(id);});
          overlay.querySelector('#nvAiClientEdit')?.addEventListener('click',()=>{if(!allowedEdit()||!local())return;close();window.openClientForm?.(id);});
          overlay.querySelector('#nvAiClientMap')?.addEventListener('click',()=>{const client=local();if(!allowedEdit()||!client)return;close();if(typeof window.openCustomerPinV131==='function')window.openCustomerPinV131({client});else window.openClientForm?.(id);});
          overlay.querySelector('#nvAiOpenDirectory')?.addEventListener('click',()=>{if(!allowedEdit())return;close();window.navigateTo?.('clientes');});
        });
      }catch(_){if(b.isConnected&&userKey()===viewer&&adminAllowed())window.showToast?.('No pude verificar esta ficha. Vuelve a buscarla.','error');}
      finally{clearTimeout(timer);b.disabled=false;}
    };});
    root.querySelectorAll?.('[data-ai-rep-draft]').forEach(b=>{b.onclick=async()=>{
      if(!adminAllowed()||verifiedReaderOnlyV131())return;
      const author=userKey();b.disabled=true;
      try{await window.ensureOrdersV7ModuleV9?.();
        if(!b.isConnected||!adminAllowed()||userKey()!==author||verifiedReaderOnlyV131())return;
        if(typeof window.openRepresentativeDraftV131!=='function')throw Error('Formulario no disponible');
        await window.openRepresentativeDraftV131(b.dataset.aiRepDraft);}
      catch(_){window.showToast?.('No se pudo abrir el borrador de representante.','error');}
      finally{b.disabled=false;}
    };});
    root.querySelectorAll?.('[data-ai-tab]').forEach(b=>{ b.onclick=()=>window.navigateTo(b.dataset.aiTab); });
    root.querySelectorAll?.('[data-ai-q]').forEach(b=>{ b.onclick=()=>ask(b.dataset.aiQ); });
    root.querySelectorAll?.('[data-ai-action]').forEach(b=>{ b.onclick=()=>{try{openActionReview(JSON.parse(decodeURIComponent(b.dataset.aiAction)));}catch(_){window.showToast?.('No se pudo abrir la acción propuesta.','error');}}; });
    root.querySelectorAll?.('[data-ai-speak]').forEach(b=>{b.onclick=()=>{try{speakTextV826(decodeURIComponent(b.dataset.aiSpeak||''),b);}catch(_){window.showToast?.('No se pudo iniciar la lectura.','error');}};});
  }
  function scrollLatestV824(force=false){
    const feed=document.getElementById('nvAiFeed'); if(!feed) return;
    const nearBottom=feed.scrollHeight-feed.clientHeight-feed.scrollTop<240;
    if(force||nearBottom||pendingQuestion)feed.scrollTo({top:feed.scrollHeight,behavior:force?'instant':'smooth'});
  }
  function updateJumpV824(){
    const btn=document.getElementById('nvAiJumpLatestV824'); if(!btn) return;
    const feed=document.getElementById('nvAiFeed');
    const nearBottom=!feed||feed.scrollHeight-feed.clientHeight-feed.scrollTop<240;
    btn.classList.toggle('show',!nearBottom&&readConversation().length>2);
  }
  function renderConversation(preserveBottom=true){
    const feed=document.getElementById('nvAiFeed');
    if(!feed) return;
    const near=feed.scrollHeight-feed.clientHeight-feed.scrollTop<160;
    const entries=readConversation();
    feed.innerHTML=(entries.length?entries.map(renderEntry).join(''):welcomeHtml())+(pendingQuestion?thinkingHtml():'');
    bindInline(feed);
    if((preserveBottom&&near)||pendingQuestion)requestAnimationFrame(()=>scrollLatestV824(true));
    updateJumpV824();
  }

  function setComposerBusyV831(busy,label=''){
    const send=document.getElementById('nvAiSend');
    const input=document.getElementById('nvAiInput');
    if(send){send.disabled=!!busy;send.classList.toggle('busy',!!busy);send.textContent=busy?'…':'➤';send.setAttribute('aria-label',busy?(label||'Procesando'):'Enviar');}
    if(input) input.disabled=!!busy;
  }
  function resetPendingV831(message=''){
    clearTimeout(answerTimer);
    pendingQuestion=''; pendingRequestId='';
    setComposerBusyV831(false);
    if(String(window.AppState?.currentTab)==='asistente-ia') renderConversation(true);
    if(message) window.showToast?.(message,'error');
  }
  function autoGrowComposerV831(input){
    if(!input)return;input.style.height='auto';input.style.height=`${Math.min(124,Math.max(46,input.scrollHeight))}px`;
  }
  function isClientCountQuestionV1322(question){
    return /^(?:(?:quiero saber|necesito saber|dime|decime|indicame)\s+)?(?:cuant[oa]s client(?:es|as)(?: (?:registrad[oa]s|en total))?(?: (?:tengo|tenemos|hay|estan registrad[oa]s))?(?: (?:registrad[oa]s|en total))?|(?:dame |muestra(?:me)? )?(?:el )?total de client(?:es|as)(?: registrad[oa]s)?)[.!?]*$/.test(question.replace(/^[¿¡]\s*/, '').replace(/\s+/g,' '));
  }
  async function countClientsInSupabaseV1322(localOnly=false){
    const fallback={title:'Total de clientes sin verificar',body:'No pude comprobar el total en Supabase. Prefiero no mostrar un número sin verificar.',engine:'unverified',readOnlyQuery:true,action:{tab:'clientes',label:'Abrir Clientes'}};
    const uid=window.AppState?.session?.onlineUserId;
    if(localOnly||!navigator.onLine||!uid||!adminAllowed())return fallback;
    const sb=getSupabaseForAI();
    if(!sb?.auth?.getSession||!sb?.from)return fallback;
    try {
      const auth=await withTimeout(sb.auth.getSession(),3000);
      if(auth?.error||auth?.data?.session?.user?.id!==uid||window.AppState?.session?.onlineUserId!==uid||!adminAllowed())return fallback;
      const result=await withTimeout(sb.from('clients').select('id',{count:'exact',head:true}),5500);
      if(result?.error||!Number.isSafeInteger(result?.count)||result.count<0||window.AppState?.session?.onlineUserId!==uid||!adminAllowed())return fallback;
      const checked=new Intl.DateTimeFormat('es-BO',{timeZone:'America/La_Paz',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date());
      return {title:'Total de clientes',body:'Tenés <b>'+new Intl.NumberFormat('es-BO').format(result.count)+'</b> '+(result.count===1?'cliente registrado.':'clientes registrados.'),engine:'supabase',readOnlyQuery:true,diagnostic:'Consultado en Supabase a las '+checked+' (hora de Bolivia).',action:{tab:'clientes',label:'Abrir Clientes'}};
    } catch(_){return fallback;}
  }

  async function ask(question, options={}){
    resetAiCalcMemoV9();
    const input=document.getElementById('nvAiInput');
    const q=String(question||input?.value||'').trim();
    const now=Date.now();
    if(!q || !adminAllowed()) return;
    // Keep the user's words in the chat; strip only conversational framing for a directory search.
    const lookupText=q.replace(/^(?:(?:ya|bueno|a ver|pepe|por favor)\s*[,;:]\s*|[¿¡])+\s*/i,'')
      .replace(/(?:\s*[,;]\s*|\s+[¿])(?:¿?no\??|por favor)[.!?\s]*$/i,'').replace(/[,;]+$/,'').trim();
    const lookup=lookupText.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    const clientCountLookup=isClientCountQuestionV1322(lookup);
    const inventoryFollow=window.NVPepeInventoryRead?.inventoryFollowup(q,readConversation(),contextScopeV134(),now);
    if(inventoryFollow?.clarify){
      if(pendingQuestion)return;
      const id=uid();addEntry({role:'user',text:q,requestId:id,at:now});
      if(input){input.value='';autoGrowComposerV831(input);}clearComposerDraft();
      addEntry({role:'assistant',requestId:id,at:Date.now(),response:{title:'¿De qué producto?',body:'Indica el producto o presentación para consultar el dato actualizado. No hay un contexto de inventario reciente verificado.',engine:'local',readOnlyQuery:true}});renderConversation(true);return;
    }
    const legacyInventoryGroup=inventoryFollow?null:window.NVPepeInventoryRead?.parse(q);
    const extendedCandidate=inventoryFollow||window.NVPepeInventoryRead?.parseInventoryOperation(q)||window.NVPepeInventoryRead?.parseExtended(q);
    const inventoryExtended=legacyInventoryGroup&&extendedCandidate?.metric==='available'?null:extendedCandidate;
    const inventoryGroup=inventoryExtended||legacyInventoryGroup;
    if(inventoryExtended?.metric==='operation_guidance'){
        if(pendingQuestion)return;
        const id=uid();addEntry({role:'user',text:q,requestId:id,at:now});
        if(input){input.value='';autoGrowComposerV831(input);}clearComposerDraft();
        addEntry({role:'assistant',requestId:id,at:Date.now(),response:{title:'Revisemos el movimiento',body:'No ejecuté cambios. Para una salida indica «Retira 5 unidades del stock de SKU …»; para ajuste «Ajusta el stock de SKU … a 12 unidades»; para traslado «Transfiere 5 unidades de SKU … desde el stock central al punto …». Estas órdenes generan una vista previa, no un movimiento.',engine:'local',readOnlyQuery:true,action:{tab:'inventario',label:'Abrir inventario'}}});renderConversation(true);return;
    }
    const clientLookup=/^(?:clientes?\b|clientas?\b|(?:quiero (?:buscar|encontrar)|busca(?:r|me)?)\s+)/.test(lookup)
      ||/^(?:muestra(?:me)?|lista|dame)\b.*\b(?:clientes?|clientas?)\b/.test(lookup);
    const bareName=lookupText.match(/^(?:busca(?:r|me)?|quiero (?:buscar|encontrar))\s+(?:a\s+)?([\p{L}][\p{L}\p{M}' -]{1,75})$/iu)?.[1];
    const plainName=bareName?.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const follow=inventoryFollow?null:window.NV134Context?.followup(q,readConversation(),contextScopeV134(),now);
    if(follow?.clarify){
      if(pendingQuestion)return;
      const id=uid();addEntry({role:'user',text:q,requestId:id,at:now});
      if(input){input.value='';autoGrowComposerV831(input);}clearComposerDraft();
      addEntry({role:'assistant',requestId:id,at:now,response:{title:'¿Qué quieres consultar?',body:'Indica si te refieres a ventas de ayer, hoy, esta semana o este mes. No tengo una consulta de ventas reciente verificada.',engine:'local',readOnlyQuery:true}});renderConversation(true);return;
    }
    const queryText=follow?.question||options.stockLookup|| (bareName&&!/\b(?:clientes?|clientas?|ventas?|pedidos?|stock|inventario|cobrar|cobranzas|pagos?|recibos?|facturas?|productos?)\b/.test(plainName)
      ?'Busca clientes con '+bareName:clientLookup?lookupText:q);
    if(verifiedReaderOnlyV131()){
      if(pendingQuestion)return;
      const id=uid(),owner=userKey();
      addEntry({role:'user',text:q,requestId:id,at:now});
      if(input){input.value='';autoGrowComposerV831(input);}
      clearComposerDraft();pendingQuestion=q;pendingRequestId=id;
      setComposerBusyV831(true,'Consultando');renderConversation(true);
      try{
        const result=await withTimeout(window.nv131AskReadAssistant(queryText),8000);
        if(!adminAllowed()||userKey()!==owner||pendingRequestId!==id)return;
        const verified=result.source==='supabase'&&Number.isFinite(Date.parse(result.checked_at));
        const clientMatches=await verifiedClientRowsV131(result,verified);
        if(!adminAllowed()||userKey()!==owner||pendingRequestId!==id)return;
        const headings={sales_today:verifiedSalesTitleV131(result.period),receivables_open:'Por cobrar',client_search:'Clientes'};
        addEntry({role:'assistant',requestId:id,at:Date.now(),response:{title:headings[result.intent]||'Consulta de Natura',body:esc(result.answer||'No hay un resultado verificable.'),engine:verified?'supabase':'unverified',readOnlyQuery:true,clientMatches}});
      }catch(_){
        if(adminAllowed()&&userKey()===owner&&pendingRequestId===id)addEntry({role:'assistant',requestId:id,at:Date.now(),response:{title:'Consulta no verificada',body:'No pude leer los datos actuales. No tomé ninguna acción.',engine:'unverified'}});
      }finally{if(pendingRequestId===id)resetPendingV831();}
      return;
    }

    const orderWords=q.split(/\b(?:con\s+)?nota(?: de entrega)?\s*:/i,1)[0].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(!options.localOnly&&directorModeV830!=='analyze'&&/\brepresentantes?\b/.test(orderWords)
       &&/\b(?:prepara(?:me|r)?|crea(?:me|r)?|arma(?:me|r)?|haz(?:me)?|hace(?:r|me)?|realiza(?:me|r)?|registra(?:me|r)?|vende(?:r|le)?|envia(?:me|r|le)?|despacha(?:me|r)?|programa(?:me|r)?)\b/.test(orderWords)
       &&/\b(?:pedidos?|ventas?|vende(?:r|le)?|envios?|despacho|envia(?:me|r|le)?|despacha(?:me|r)?)\b/.test(orderWords)){
      const draftId=uid(),negated=/\b(?:no|sin)\b/.test(orderWords),send=/\b(?:despacho|envia(?:me|r|le)?|despacha(?:me|r)?)\b/.test(orderWords)||(!/\b(?:pedidos?|ventas?)\b/.test(orderWords)&&/\benvios?\b/.test(orderWords));
      if(input?.value.trim()===q){input.value='';autoGrowComposerV831(input);clearComposerDraft();}
      addEntry({role:'user',text:q,requestId:draftId,at:now});
      addEntry({role:'assistant',requestId:draftId,at:Date.now(),response:{
        title:negated?'No ejecuté ninguna acción':send?'Revisar envío a representante':'Revisar pedido a representante',
        body:negated?'No registré un pedido ni un despacho.':send?'Primero se verifica el pedido pagado y su entrega pendiente. Desde el chat todavía no se puede preparar ni registrar ese despacho. No moví stock ni envié nada.':'Puedo preparar un borrador para revisar. Abrilo para comprobar destinatario, productos y cantidades. No registré un pedido ni moví stock.',
        engine:'local',repDraft:!negated&&!send?q:null,action:!negated&&send?{tab:'pedidos',label:'Abrir Pedidos y cobros'}:null
      }});
      renderConversation(true);renderThreadPanelV825();
      return;
    }
    if(!inventoryExtended&&window.nv12IsInventoryCommand?.(q)&&(options.localOnly||directorModeV830==='analyze')){
      if(pendingQuestion)return;const id=uid();addEntry({role:'user',text:q,requestId:id,at:now});if(input){input.value='';autoGrowComposerV831(input);}clearComposerDraft();addEntry({role:'assistant',requestId:id,at:Date.now(),response:{title:'Orden de inventario reconocida',body:'Estás en modo de análisis. Cambia a Automático o Preparar para revisar esta operación. No modifiqué precios ni stock.',engine:'local',readOnlyQuery:true}});renderConversation(true);renderThreadPanelV825();return;
    }
    if(!inventoryExtended&&!options.localOnly && directorModeV830!=='analyze' && window.nv12IsInventoryCommand?.(q)){
      const author=userKey(), id=uid();
      const opened=window.nv12OpenCommand(q,(result,instruction)=>{
        if(userKey()!==author||!adminAllowed())return;
        if(input?.isConnected&&input.value.trim()===q){input.value='';autoGrowComposerV831(input);clearComposerDraft();}
        if(!result?.request_id)return;
        if(instruction&&instruction!==q)addEntry({role:'user',text:instruction,requestId:id+'-edit',at:Date.now()});
        const before=result.available_before??result.before, after=result.available_after??result.after;
        const format=value=>result.kind==='price'?money(Number(value)):String(value).replace(/^-/,'−')+' unidades';
        addEntry({role:'assistant',requestId:'operacion:'+result.request_id,at:Date.now(),response:{title:'Guardado en Supabase',body:esc((result.product_name||'Producto')+' · '+format(before)+' → '+format(after)),engine:'supabase'}});
        renderConversation(false);renderThreadPanelV825();
      });
      if(opened){addEntry({role:'user',text:q,requestId:id,at:now});renderConversation(false);renderThreadPanelV825();}
      return;
    }
    if(pendingQuestion){window.showToast?.('La consulta anterior sigue procesándose. Esperá unos segundos.','error');return;}
    const last=readConversation().slice(-1)[0];
    if(last?.role==='user'&&normalizedName(last.text)===normalizedName(q)&&now-last.at<1800) return;
    if(now-lastQuestionAt<300) return;
    lastQuestionAt=now;
    if(input){input.value='';autoGrowComposerV831(input);}
    clearComposerDraft();
    const requestId=uid();
    const requestActor=userKey();
    try{addEntry({role:'user',text:q,requestId,at:now});}
    catch(error){window.showToast?.('No se pudo guardar la consulta localmente.','error');return;}
    pendingQuestion=q; pendingRequestId=requestId;
    setComposerBusyV831(true,'Procesando consulta');
    renderConversation(true);
    clearTimeout(answerTimer);
    answerTimer=setTimeout(()=>{
      if(pendingRequestId!==requestId||!adminAllowed()||requestActor!==userKey())return;
      addEntry({role:'assistant',requestId,response:{title:'El asistente fue recuperado',body:'La consulta excedió el tiempo permitido y fue cancelada para evitar que la pantalla quede bloqueada. Puedes volver a enviarla.',diagnostic:'Tiempo máximo de espera superado.',engine:'local'},at:Date.now()});
      resetPendingV831('El asistente fue liberado automáticamente.');
    },REQUEST_WATCHDOG_MS);
    try{
      let response;
      const mode=options.localOnly?'analyze':effectiveDirectorModeV830(q);
      const financialEstimate=window.NV133Finance?.answer(q);
      const mayUseExternal=!options.localOnly&&externalEngineAllowed()&&!financialEstimate;
      const periodSales=/\b(?:ventas?|vendi|vendimos|vendio)\b/.test(lookup)&&/\b(?:hoy|ayer|esta semana|este mes)\b/.test(lookup);
      const pendingWholesale=/\bpedidos?\b/.test(lookup)&&/\bmayoristas?\b/.test(lookup)&&/\b(?:por entregar|pendientes?)\b/.test(lookup)&&!/\b(?:crea|creame|confirma|confirmame|registra|registrame|entrega|entregame|cancela|cancelame|anula|anulame|edita|editame|modifica|modificame|cambia|cambiame|prepara|preparame|cobra|cobrame|despacha|despachame)\b/.test(lookup);
      const stockLookup=Boolean(options.stockLookup)||/^(?:(?:cuanto|cuantos|cuantas|que|dame|decime|consulta|ver|muestra)\b.*\b(?:stock|existencias|inventario)\b|(?:stock|existencias|inventario)\b)/.test(lookup)&&!window.nv12IsInventoryCommand?.(q);
      const collectLookup=/^(?:cobranzas|saldo por cobrar|cuentas por cobrar|cuanto (?:me )?(?:falta|queda|hay)(?: por| para)? cobrar|que ventas (?:siguen |estan )?pendientes de (?:pago|cobro))[?.!]*$/.test(lookup);
      const readinessLookup=/^(?:que (?:pedidos (?:mayoristas )?)?(?:puedo|podemos) (?:entregar|completar)(?: hoy)?(?: con (?:mi |el )?(?:stock|inventario)(?: actual)?)?|(?:cuales|cuantos) pedidos (?:mayoristas )?(?:puedo entregar|tienen stock|puedo completar)(?: hoy)?|pedidos (?:mayoristas )?(?:listos para entregar|que puedo entregar))[?.!]*$/.test(lookup);
      const prioritiesLookup=/^(?:que (?:debo|tengo que|me conviene) (?:atender|hacer|revisar) primero(?: hoy)?|que priorizo(?: hoy)?|prioridades (?:del negocio|de hoy)|que es prioritario hoy)[?.!]*$/.test(lookup);
      const expandedRead=/\b(?:como (?:esta|va|marcha) (?:mi |el )?negocio|resumen (?:del|de mi) negocio|panorama del negocio|inventario completo|reponer|quienes me deben|cuanto cuesta|cuanto vale|precio(?:s)? (?:publico |mayorista |revendedor )?(?:de|del|de la))\b/.test(lookup);
      const needsVerifiedRead=!!inventoryGroup||!!follow||clientCountLookup||expandedRead||clientLookup||periodSales||pendingWholesale||stockLookup||collectLookup||readinessLookup||prioritiesLookup;
      const deterministic=!needsVerifiedRead&&mode==='operate'?directorOperationalResponseV830(q):null;
      let live=null, attemptedLive=false;
      if(!financialEstimate&&!clientCountLookup&&!inventoryGroup&&!options.localOnly&&!deterministic&&!window.nv12IsInventoryCommand?.(q)&&window.nv12AskBusinessV131){
        try{live=await withTimeout(window.nv12AskBusinessV131(readinessLookup?'¿Qué pedidos puedo entregar hoy?':queryText),window.NATURA_ONLINE_CONFIG?.agentGeminiIntentEnabled===true||periodSales&&/\bcobrar\b/.test(lookup)?16500:10000);}
        catch(_){attemptedLive=true;}
      }
      if(inventoryGroup){
        const unavailable={title:'Inventario sin verificar',body:'No pude verificar esta consulta de inventario en Supabase. Especifica una presentación o grupo más pequeño; no asumiré datos faltantes.',engine:'unverified',readOnlyQuery:true,action:{tab:'inventario',label:'Abrir inventario'}};
        response=unavailable;
        const owner=window.AppState?.session?.onlineUserId;
        const valid=id=>!!owner&&(!id||id===owner)&&adminAllowed()&&window.AppState?.session?.onlineUserId===owner;
        if(!options.localOnly&&navigator.onLine&&valid()){
          try{
            const result=await withTimeout((inventoryExtended?window.NVPepeInventoryRead.readExtended(inventoryExtended,getSupabaseForAI(),valid):window.NVPepeInventoryRead.read(inventoryGroup,getSupabaseForAI(),valid)),10000);
            if(valid())response={title:inventoryExtended?'Consulta de inventario':'Existencias disponibles',body:esc(result.answer),engine:result.partial?'partial-verified':'supabase',readOnlyQuery:true,diagnostic:inventoryExtended?'Lectura de inventario en Supabase.':'Saldo central después de compromisos.',action:{tab:['materials','lots'].includes(inventoryExtended?.metric)?'produccion':'inventario',label:['materials','lots'].includes(inventoryExtended?.metric)?'Abrir producción':'Abrir inventario'},nv136InventoryContext:result.partial?null:window.NVPepeInventoryRead.makeContext(inventoryGroup,contextScopeV134())};
          }catch(_){}
        }
      } else if(financialEstimate){
        response={...financialEstimate,body:esc(financialEstimate.body),action:{tab:'egresos',label:'Abrir Finanzas'}};
      } else if(clientCountLookup){
        response=await countClientsInSupabaseV1322(options.localOnly===true);
      } else if(live&&live.intent!=='unsupported'&&typeof live.answer==='string'){
        const verified=live.source==='supabase'&&typeof live.checked_at==='string'&&Number.isFinite(Date.parse(live.checked_at));
        const titles={multi_read:'Consulta combinada',business_overview:'Panorama del negocio',inventory_overview:'Inventario disponible',product_price:'Precios por producto',business_priorities:'Qué atender primero',delivery_readiness:'Qué pedidos podés entregar',sales_and_receivables:'Ventas y cobranzas',sales_today:verifiedSalesTitleV131(live.period),low_stock:'Stock bajo',product_stock:'Stock por producto',wholesale_pending:'Pedidos por entregar',receivables_open:'Por cobrar',client_search:'Clientes',clarify:'Necesito un detalle'};
        const checked=verified?new Intl.DateTimeFormat('es-BO',{timeZone:'America/La_Paz',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(live.checked_at)):'';
        const stockChoices=['product_stock','product_price'].includes(live.intent)&&verified&&Array.isArray(live.matches)?live.matches.slice(0,6).filter(x=>x&&typeof x.name==='string'&&x.name).map(x=>({...x,kind:live.intent==='product_price'?'price':'stock'})):[];
        response={title:titles[live.intent]||'Consulta del negocio',body:esc(stockChoices.length?'Encontré varios productos. Elegí cuál querés consultar.':live.answer),stockChoices,businessReport:businessReportV131(live),deliveryReport:deliveryReadinessReportV131(live),action:live.intent==='delivery_readiness'?{tab:'pedidos',label:'Abrir Pedidos'}:null,clientMatches:await verifiedClientRowsV131(live,verified),engine:live.partial&&live.verifiedParts>0?'partial-verified':verified?(live.partial?'partial-verified':'supabase'):live.intent==='clarify'?'local':'unverified',readOnlyQuery:true,diagnostic:[live.interpreter==='gemini'?'Interpretado por Gemini: '+live.interpreted_query+'.':null,live.partial&&live.verifiedParts?'Verificación parcial en Supabase.':verified?'Consultado en Supabase a las '+checked+' (hora de Bolivia).':''].filter(Boolean).join(' ')};
      } else if(follow){
        response={title:'Ventas sin verificar',body:'No pude actualizar el periodo solicitado desde Supabase. No usé los importes anteriores.',engine:'unverified',readOnlyQuery:true};
      } else if(expandedRead&&!options.localOnly){
        response={title:'Consulta sin verificar',body:'No pude confirmar el dato solicitado en Supabase. No tomaré una decisión a partir de una cifra no verificada.',engine:'unverified',readOnlyQuery:true};
      } else if(prioritiesLookup&&!options.localOnly){
        response={title:'Prioridades sin verificar',body:'No pude comprobar los datos de pedidos, cobranzas e inventario. No puedo recomendar qué atender primero todavía.',engine:'unverified',readOnlyQuery:true};
      } else if(readinessLookup&&!options.localOnly){
        response={title:'Entregas sin verificar',body:'No pude cruzar pedidos y stock actual. No puedo confirmar qué pedidos están completos.',engine:'unverified',readOnlyQuery:true};
      } else if(pendingWholesale&&!options.localOnly){
        response={title:'Pedidos mayoristas sin verificar',body:'No pude comprobar cuántos pedidos mayoristas quedan por entregar. No equivale a cero ni a faltantes de una venta.',engine:'unverified',readOnlyQuery:true};
      } else if(periodSales&&!options.localOnly){
        response={title:'Ventas sin verificar',body:'No pude comprobar las ventas de ese periodo en Supabase. No voy a sustituir el dato por un cálculo local.',engine:'unverified',readOnlyQuery:true};
      } else if(clientLookup){
        response={title:'No pude verificar la búsqueda',body:'No tengo un resultado confirmado de Clientes. Prueba con «Busca cliente» y el nombre, o abre el directorio.',engine:'unverified',readOnlyQuery:true,action:{tab:'clientes',label:'Abrir Clientes'}};
      } else if((stockLookup||collectLookup)&&!options.localOnly){
        response={title:stockLookup?'Stock sin verificar':'Cobranzas sin verificar',body:'No pude consultar el dato actual. Prefiero no mostrar un número estimado como si estuviera confirmado.',engine:'unverified',readOnlyQuery:true};
      } else if(deterministic){
        // Las operaciones se preparan de inmediato con datos locales verificables. Gemini no puede bloquear el flujo.
        response=deterministic;
      } else if(mode==='analyze'){
        const local=answerLocal(q); local.engine='local'; response=local;
        if(mayUseExternal){
          try{ response=await withTimeout(answerWithEngine(q),12000); }
          catch(_){if(engineState.mode==='external'||engineState.mode==='checking')engineUnavailableV131();response=local;if(engineState.mode!=='local'){response.engine='local-fallback';response.diagnostic='El motor no pudo responder. Esta respuesta usa los datos disponibles del dispositivo.';}}
        }
      } else {
        response=answerLocal(q);response.engine='local';
        // Unknown operational language can use the external interpreter, but remains a draft.
        if(mayUseExternal){
          try{response=await withTimeout(answerWithEngine(q),12000);}
          catch(_){if(engineState.mode==='external'||engineState.mode==='checking')engineUnavailableV131();if(engineState.mode!=='local'){response.diagnostic='El motor no pudo responder. Esta respuesta usa los datos disponibles del dispositivo.';response.engine='local-fallback';}}
        }
      }
      if(pendingRequestId!==requestId||!adminAllowed()||requestActor!==userKey())return;
      if(!response.readOnlyQuery&&!response.clarification){
        response=enrichResponse(response,q);
        if(attemptedLive&&response.engine!=='external'){
          response.engine='local-fallback';
          response.diagnostic=['No pude consultar Supabase en vivo. Esto usa la copia disponible en el dispositivo, no confirma el dato actual.',response.diagnostic].filter(Boolean).join(' ');
        }
      }
      if(mode==='analyze'){response.operationalReady=false;response.proposals=(response.proposals||[]).filter(a=>['open_tab','open_backorders','open_receipt'].includes(a.type));}
      if(live&&response.engine==='supabase')response.nv134ReadContext=window.NV134Context?.context(live,contextScopeV134())||null;
      response.directorMode=mode;
      const evidence=window.NVCoreSyncEvidence;
      if(!response.readOnlyQuery&&!response.clarification&&(!navigator.onLine||!evidence||evidence.userId!==window.AppState?.session?.userId||Date.now()-evidence.confirmedAt>300000)){response.diagnostic=[response.diagnostic,'La copia local no tiene sincronización central reciente confirmada. Verifica los importes antes de operar.'].filter(Boolean).join(' ');}
      addEntry({role:'assistant',response,requestId,at:Date.now()});
      if(live?.interpreter==='gemini')updateEngineUI();
      renderThreadPanelV825();
      const primaryWork=response.operationalReady&&response.proposals?.[0]?response.proposals[0]:null;
      if(primaryWork)setTimeout(()=>{if(String(window.AppState?.currentTab)==='asistente-ia')openActionReview(primaryWork);},240);
    }catch(error){
      if(pendingRequestId===requestId&&adminAllowed()&&requestActor===userKey())addEntry({role:'assistant',requestId,response:{title:'No pude completar la consulta',body:'La operación fue detenida sin guardar cambios. El asistente ya está disponible para volver a intentar.',diagnostic:clampText(error.message||'',220),engine:'local'},at:Date.now()});
    }finally{
      if(pendingRequestId===requestId)resetPendingV831();
    }
  }

  function renderHealthReviewV1322(){
    const review=businessEvaluationV832().review||[];
    const points=new Intl.NumberFormat('es-BO',{minimumFractionDigits:1,maximumFractionDigits:1});
    return review.length?'Qué baja la nota: '+review.map(x=>x.name+' '+x.score+'/100 (−'+points.format(x.impact)+' pts del total). '+x.detail).join(' '):'Ningún área baja la nota según los datos disponibles.';
  }
  function renderPanelCriticalStockV1322(ss){
    if(!ss.total)return '<small>Sin datos de stock en el panel.</small>';
    if(!ss.critical.length)return '<small>Ningún producto con stock bajo.</small>';
    const number=new Intl.NumberFormat('es-BO',{maximumFractionDigits:2});
    const name=p=>String(p.name||p.productName||'Producto sin nombre');
    const rows=[...ss.critical].sort((a,b)=>Number(a.stock)-Number(b.stock)||name(a).localeCompare(name(b),'es'));
    const list=items=>'<ul style="margin:.3rem 0;padding-left:1rem;font-size:.76rem;line-height:1.4">'+items.map(p=>'<li>'+esc(name(p))+' · '+number.format(Number(p.stock))+' u.</li>').join('')+'</ul>';
    const extra=rows.slice(4);
    const limit=Number.isFinite(ss.threshold)?'<small>Umbral: '+number.format(ss.threshold)+' u.</small>':'';
    return limit+list(rows.slice(0,4))+(extra.length?'<details><summary>Ver '+number.format(extra.length)+' más</summary>'+list(extra)+'</details>':'');
  }
  function renderPanelRepeatClientsV1322(cs){
    if(!cs.total)return '<small>Sin datos de clientes en el panel.</small>';
    if(!cs.inactive.length)return '<small>Ningún cliente con más de 30 días sin recompra.</small>';
    const date=new Intl.DateTimeFormat('es-BO',{timeZone:'America/La_Paz',day:'numeric',month:'short',year:'numeric'});
    const key=c=>String(c.id||'');
    const name=c=>clientDisplayName(c)||'Cliente sin nombre';
    const rows=[...cs.inactive].sort((a,b)=>cs.lastPurchase.get(key(a))-cs.lastPurchase.get(key(b))||name(a).localeCompare(name(b),'es'));
    return '<details><summary style="font-size:.78rem;cursor:pointer">Ver última compra</summary><ol aria-label="Clientes sin recompra, del más antiguo al más reciente" style="margin:.35rem 0;padding-left:1rem;font-size:.76rem;line-height:1.4">'+rows.map(c=>'<li style="padding:.22rem 0;overflow-wrap:anywhere">'+esc(name(c))+'<small>Última compra: '+esc(date.format(new Date(cs.lastPurchase.get(key(c)))))+'</small></li>').join('')+'</ol></details>';
  }
  function statsSnapshot(){
    const st=salesStats(30),cs=clientStats(),ss=stockStats();
    return {st,cs,ss};
  }
  function updateAssistantHeader(){
    const {st,cs,ss}=statsSnapshot();
    const ctxLabel=document.getElementById('nvAiContextLabel');
    if(ctxLabel) ctxLabel.textContent=assistantContext.label;
    const values={nvAiStatSales:money(st.revenue),nvAiStatProfit:money(st.profit),nvAiStatStock:ss.critical.length,nvAiStatFollow:cs.inactive.length,nvAiStatHealthV832:`${businessEvaluationV832().score}/100`,nvAiStatTasksV832:readControlTasksV832().filter(x=>['pending','in_progress'].includes(x.status)).length};
    Object.entries(values).forEach(([id,value])=>{ const el=document.getElementById(id); if(el) el.textContent=String(value); });
    const healthReview=document.getElementById('nvAiHealthReviewV1322');if(healthReview)healthReview.textContent=renderHealthReviewV1322();
    const criticalStock=document.getElementById('nvAiPanelCriticalStockV1322');if(criticalStock){const markup=renderPanelCriticalStockV1322(ss);if(criticalStock.dataset.markup!==markup){criticalStock.innerHTML=markup;criticalStock.dataset.markup=markup;}}
    const repeatClients=document.getElementById('nvAiPanelRepeatClientsV1322');if(repeatClients){const markup=renderPanelRepeatClientsV1322(cs);if(repeatClients.dataset.markup!==markup){const wasOpen=repeatClients.querySelector('details')?.open===true;repeatClients.innerHTML=markup;repeatClients.dataset.markup=markup;if(wasOpen&&repeatClients.querySelector('details'))repeatClients.querySelector('details').open=true;}}
  }
  function renderRecommendations(){
    updateControlIndicatorsV832();
    const box=document.getElementById('nvAiRecommendations'); if(!box) return;
    const rec=recommendations(); box.innerHTML=rec.length?rec.map(x=>`<button type="button" class="${esc(x.level)}" data-ai-q="${esc(x.question)}"><span></span><div><strong>${esc(x.title)}</strong><small>${esc(x.detail)}</small></div><b>›</b></button>`).join(''):'<p class="nvAiNoRec">Sin alertas prioritarias con los datos actuales.</p>'; bindInline(box);
    const topics=document.getElementById('nvAiTopicTabs'); if(topics){ topics.innerHTML=['Resumen','Ventas','Clientes','Inventario','Producción','Cobranzas','Descuentos','Control'].map(x=>`<button type="button" data-ai-q="${x==='Resumen'?'Dame un resumen':x==='Ventas'?'Analiza las ventas':x==='Clientes'?'¿Qué clientes requieren seguimiento?':x==='Inventario'?'¿Tengo stock crítico?':x==='Producción'?'¿Qué debo producir?':x==='Cobranzas'?'¿Qué cuentas están vencidas?':x==='Control'?'Dame la evaluación operativa':'Simular descuento del 5%'}">${x}</button>`).join(''); bindInline(topics); }
  }
  let cleanupAiDictationV131=null;
  function buildAssistantPage(){
    cleanupAiDictationV131?.();
    const {st,cs,ss}=statsSnapshot();
    const main=document.getElementById('mainArea');
    main.innerHTML=`<section class="nvAiPage nvAiPageV825 nvAiChatFirstV131">
      <header class="nvAiHead nvAiChatHeadV131"><button id="nvAiBack" type="button" aria-label="Volver">‹</button><div class="nvAiChatTitleV131"><h1>Asistente Natura</h1><small id="nvAiChatEngineV131">${esc(engineLabel())}</small></div><button id="nvAiChatsTopV131" type="button" aria-label="Chats" title="Chats">Chats</button><button id="nvAiNewV824" type="button" aria-label="Nuevo chat" title="Nuevo chat">＋</button><button id="nvAiToolsV131" type="button" style="font-size:.72rem;font-weight:800" aria-label="Panel gerencial" title="Panel gerencial" aria-haspopup="dialog">Panel</button></header>
      <div class="nvAiWorkspaceV825">
        <aside class="nvAiThreadPanelV825" id="nvAiThreadPanelV825" aria-label="Conversaciones del asistente"></aside>
        <div class="nvAiChatColumnV825" aria-label="Chat con el asistente">
          <dialog class="nvAiToolsDialogV131" id="nvAiToolsDialogV131" aria-labelledby="nvAiToolsTitleV131">
            <div class="nvAiToolsHeadV131"><h2 id="nvAiToolsTitleV131">Panel gerencial</h2><button type="button" id="nvAiCloseToolsV131" aria-label="Cerrar herramientas">✕</button></div>
            <section class="nv134ToolGroup" aria-label="Dirección inteligente"><strong>Modo de Pepe: <span id="nvAiModeLabelV830">Automático</span></strong><div class="nv134ModeRow" role="group" aria-label="Modo de trabajo"><button type="button" class="btn outline" data-ai-mode-v830="auto">Automático</button><button type="button" class="btn outline" data-ai-mode-v830="analyze">Analizar</button><button type="button" class="btn outline" data-ai-mode-v830="operate">Preparar</button></div><small>Preparar nunca confirma ni guarda cambios automáticamente.</small><div class="nv134ModeRow"><button type="button" class="btn" id="nv134AdminCenter">Centro administrativo</button><button type="button" class="btn outline" id="nv134FullReview">Diagnóstico del negocio</button><button type="button" class="btn outline" id="nv134Finance">Finanzas</button><button type="button" class="btn outline" id="nv134Tech">Supervisor</button></div></section>
            
          <section class="nvAiDashboardV824" id="nvAiDashboardV824"><div class="nvAiDashboardBodyV824"><div class="nvAiQuickStats"><div><small>Ventas 30 días</small><b id="nvAiStatSales">${money(st.revenue)}</b></div><div><small>Utilidad estimada</small><b id="nvAiStatProfit">${money(st.profit)}</b></div><div><small>Stock crítico</small><b id="nvAiStatStock">${ss.critical.length}</b><div id="nvAiPanelCriticalStockV1322" style="overflow-wrap:anywhere">${renderPanelCriticalStockV1322(ss)}</div></div><div><small>Clientes sin recompra</small><b id="nvAiStatFollow">${cs.inactive.length}</b><div id="nvAiPanelRepeatClientsV1322">${renderPanelRepeatClientsV1322(cs)}</div></div><div><small>Salud operativa</small><b id="nvAiStatHealthV832">${businessEvaluationV832().score}/100</b><small id="nvAiHealthReviewV1322" style="display:block;white-space:normal;line-height:1.4">${esc(renderHealthReviewV1322())}</small></div><div><small>Tareas pendientes</small><b id="nvAiStatTasksV832">${readControlTasksV832().filter(x=>['pending','in_progress'].includes(x.status)).length}</b></div></div><section class="nvAiRecPanel"><div class="nvAiRecHead"><strong>Recomendaciones de hoy</strong><button id="nvAiRefreshRec" type="button">Actualizar</button></div><div id="nvAiRecommendations" class="nvAiRecommendations"></div></section><div class="nvAiTopicTabs" id="nvAiTopicTabs"></div></div></section>
          <div class="nvAiTopics" style="display:flex;gap:6px;flex-wrap:wrap" role="group" aria-label="Consultas rápidas"><button class="btn outline sm" type="button" data-nv-ai-local="¿Cuántas ventas se registraron hoy?">Ventas de hoy</button><button class="btn outline sm" type="button" data-nv-ai-local="¿Qué productos tienen stock crítico?">Stock crítico</button><button class="btn outline sm" type="button" data-nv-ai-local="¿Cuántos pedidos mayoristas están por entregar?">Pedidos</button></div>
          </dialog>
          <button type="button" id="nvAiInboxNoticeV131" class="btn outline nvAiInboxNoticeV131" hidden></button><div class="nvAiFeed" id="nvAiFeed" aria-live="polite"></div><button type="button" class="nvAiJumpLatestV824" id="nvAiJumpLatestV824" aria-label="Ir al mensaje más reciente">↓</button>
          <small id="nvAiMicStatusV131" class="nvAiMicStatusV131" role="status" aria-live="polite"></small><div class="nvAiComposer"><textarea id="nvAiInput" rows="1" placeholder="Escribe tu consulta…"  aria-label="Consulta para el asistente" data-nv-no-dirty="true"></textarea><button id="nvAiMicV131" type="button" aria-label="Dictar consulta" title="Dictar consulta"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="8.5" y="2.5" width="7" height="13" rx="3.5"/><path d="M5.5 11.5v1a6.5 6.5 0 0 0 13 0v-1M12 19v3m-3 0h6"/></svg></button><button id="nvAiSend" type="button" aria-label="Enviar">➤</button></div>
        </div>
      </div>
    </section>`;
    main.querySelector('.nvAiPage').dataset.readOnly=String(verifiedReaderOnlyV131());
    document.getElementById('nvAiBack').onclick=()=>window.navigateTo(lastNonAiTab||'inicio');
    document.getElementById('nvAiInboxNoticeV131').onclick=()=>{if(adminAllowed())void window.openInboxPanel?.();};
    paintAssistantInboxV131();
    const toolsDialog=document.getElementById('nvAiToolsDialogV131');
    const toolsButton=document.getElementById('nvAiToolsV131');
    if(verifiedReaderOnlyV131())toolsButton.remove();
    toolsButton.onclick=()=>{if(!verifiedReaderOnlyV131()&&!toolsDialog.open)toolsDialog.showModal();};
    document.getElementById('nvAiCloseToolsV131').onclick=()=>toolsDialog.close();
    toolsDialog.addEventListener('click',event=>{
      if(event.target===toolsDialog||event.target.closest('#nvAiThreadsToggleV825,#nvAiHistoryV824,[data-nv-ai-local],[data-ai-q]'))toolsDialog.close();
    },true);
    document.getElementById('nvAiFeed').addEventListener('scroll',updateJumpV824,{passive:true});

    directorModeV830=verifiedReaderOnlyV131()?'analyze':readDirectorModeV830();
    main.querySelectorAll('[data-ai-mode-v830]').forEach(b=>{b.onclick=()=>{if(adminAllowed()&&!verifiedReaderOnlyV131())setDirectorModeV830(b.dataset.aiModeV830);};});
    updateDirectorModeUIV830();
    const runTool=fn=>{if(!adminAllowed()||verifiedReaderOnlyV131())return;toolsDialog.close();fn();};
    document.getElementById('nv134AdminCenter').onclick=()=>runTool(openAdministrativeCenterV840);
    document.getElementById('nv134FullReview').onclick=()=>runTool(()=>void ask('Panorama del negocio'));
    document.getElementById('nv134Finance').onclick=()=>runTool(()=>window.NV133Finance?.open());
    document.getElementById('nv134Tech').onclick=()=>runTool(()=>window.nv124OpenSupervisor?.());
    document.getElementById('nvAiChatsTopV131').onclick=showConversationHistoryV824;
    document.getElementById('nvAiNewV824').onclick=()=>{ if(!window.confirm||window.confirm('¿Iniciar una conversación nueva? La actual quedará guardada en Historial.')) startNewConversationV824(); };
    document.getElementById('nvAiJumpLatestV824').onclick=()=>scrollLatestV824(true);
    document.getElementById('nvAiSend').onclick=()=>ask();
    main.querySelectorAll('[data-nv-ai-local]').forEach(button=>button.onclick=()=>ask(button.dataset.nvAiLocal,{localOnly:true}));
    document.getElementById('nvAiRefreshRec').onclick=renderRecommendations;
    const aiInput=document.getElementById('nvAiInput');
    const chatPage=main.querySelector('.nvAiChatFirstV131'),viewport=window.visualViewport;
    const nav=document.querySelector('nav.bottom');
    let fitFrame=0;
    const fitChat=()=>{
      if(!chatPage?.isConnected)return;
      const viewHeight=viewport?.height||innerHeight;
      const visibleBottom=(viewport?.offsetTop||0)+viewHeight;
      const focused=document.activeElement===aiInput;
      const hasKeyboard=focused&&innerHeight-viewHeight>110;
      if(!hasKeyboard&&Math.abs(window.scrollY)>1)window.scrollTo({top:0,behavior:'instant'});
      const top=chatPage.getBoundingClientRect().top;
      const navTop=nav?.getBoundingClientRect().top;
      const bottom=!hasKeyboard&&navTop>0?Math.min(visibleBottom,navTop):visibleBottom;
      chatPage.classList.toggle('has-keyboard',hasKeyboard);
      chatPage.style.setProperty('--nv131-chat-height',Math.max(0,Math.floor(bottom-top-4))+'px');
    };
    const scheduleFit=()=>{
      if(fitFrame)return;
      fitFrame=requestAnimationFrame(()=>{fitFrame=0;fitChat();});
    };
    fitChat();
    scheduleFit();
    const geometryEvents=[[window,'resize'],[window,'scroll'],[viewport,'resize'],[viewport,'scroll'],[aiInput,'focus'],[aiInput,'blur']];
    for(const [target,event] of geometryEvents)target?.addEventListener(event,scheduleFit,{passive:true});
    const navResize=nav&&typeof ResizeObserver==='function'?new ResizeObserver(scheduleFit):null;
    navResize?.observe(nav);
    new MutationObserver((_,observer)=>{
      if(chatPage.isConnected)return;
      for(const [target,event] of geometryEvents)target?.removeEventListener(event,scheduleFit);
      if(fitFrame)cancelAnimationFrame(fitFrame);
      navResize?.disconnect();mountedDictation?.();
      if(cleanupAiDictationV131===mountedDictation)cleanupAiDictationV131=null;
      observer.disconnect();
    }).observe(main,{childList:true});

    aiInput.value=readComposerDraft();
    cleanupAiDictationV131=window.NVAIDictation?.mount({
      button:document.getElementById('nvAiMicV131'),input:aiInput,status:document.getElementById('nvAiMicStatusV131'),language:'es-BO',send:document.getElementById('nvAiSend')
    })||null;
    if(!cleanupAiDictationV131)document.getElementById('nvAiMicV131').onclick=()=>{
      document.getElementById('nvAiMicStatusV131').textContent='Usa el micrófono del teclado para dictar.';
      aiInput.focus();
    };

    const mountedDictation=cleanupAiDictationV131;
    aiInput.addEventListener('input',()=>{if(!aiInput.readOnly)saveComposerDraft(aiInput.value);autoGrowComposerV831(aiInput);});
    autoGrowComposerV831(aiInput);
    aiInput.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey&&!aiInput.readOnly){ e.preventDefault(); ask(); } });
    window.removeEventListener('scroll',updateJumpV824); window.addEventListener('scroll',updateJumpV824,{passive:true});
    renderThreadPanelV825();
    if(!verifiedReaderOnlyV131()){ensureDailySummaryV832();syncControlCenterV834({silent:true}).catch(()=>{});}
    showControlReminderV834();
    renderRecommendations();
    updateControlIndicatorsV832();
    renderConversation(false);
    updateEngineUI();
    checkEngine(false).catch(()=>{});
  }
  function renderAssistant(options={}){
    syncEngineActorV131();
    if(!adminAllowed()){
      window.navigateTo?.('inicio');
      return;
    }
    const existing=document.querySelector('.nvAiPage');
    if(existing && !options.force && existing.dataset.readOnly===String(verifiedReaderOnlyV131())){
      updateAssistantHeader();
      renderConversation(false);
      return;
    }
    buildAssistantPage();
  }

  function closeSheet(){ document.getElementById('nvAiOverlay')?.remove(); }
  async function openFull(question=''){
    assistantContext=currentContext();
    lastNonAiTab=assistantContext.tab==='asistente-ia'?'inicio':assistantContext.tab;
    closeSheet();
    await window.navigateTo('asistente-ia');
    if(!adminAllowed()||String(window.AppState?.currentTab)!=='asistente-ia')return;
    if(question){void ask(question);return;}
    document.getElementById('nvAiInput')?.focus({preventScroll:true});
  }
  function openSheet(){
    if(!adminAllowed()) return;
    ensureAiDemandServicesV9();
    closeSheet();
    const ctx=currentContext();
    const hasHistory=readConversation().length>0;
    document.body.insertAdjacentHTML('beforeend',`<div class="nvAiOverlay" id="nvAiOverlay"><section class="nvAiSheet" role="dialog" aria-modal="true" aria-labelledby="nvAiSheetTitle"><div class="nvAiHandle"></div><button class="nvAiClose" id="nvAiClose" type="button" aria-label="Cerrar">×</button><div class="nvAiSheetIntro"><div class="nvAiAvatar">${botSvg()}</div><div><h2 id="nvAiSheetTitle">Asistente Natura</h2><p>${hasHistory?'Tu conversación está guardada.':'¿En qué puedo ayudarte?'}</p></div></div><div class="nvAiSheetContext"><span>Contexto: <b>${esc(ctx.label)}</b></span><em class="nvAiEngineMini ${engineClass()}">${esc(engineLabel())}</em></div><div class="nvAiQuickComposerV8211"><textarea id="nvAiQuickInputV8211" rows="2" placeholder="Escribe una orden rápida…" data-nv-no-dirty="true"></textarea><button id="nvAiQuickSendV8211" type="button">Enviar</button></div><div class="nvAiSheetActions">${[['Resumen de hoy','¿Cómo van las ventas hoy?'],['Analizar ventas','¿Qué productos dejan mayor utilidad?'],['Revisar clientes','¿Qué clientes requieren seguimiento?']].map(x=>`<button type="button" data-sheet-q="${esc(x[1])}">${esc(x[0])}</button>`).join('')}<button class="primary" id="nvAiOpenFull" type="button">${hasHistory?'Continuar conversación':'Abrir asistente completo'}</button></div></section></div>`);
    document.getElementById('nvAiClose').onclick=closeSheet;
    document.getElementById('nvAiOverlay').onclick=e=>{ if(e.target.id==='nvAiOverlay') closeSheet(); };
    document.getElementById('nvAiOpenFull').onclick=()=>openFull();
    const quickInput=document.getElementById('nvAiQuickInputV8211');
    document.getElementById('nvAiQuickSendV8211').onclick=()=>{const value=String(quickInput?.value||'').trim();if(!value)return window.showToast?.('Escribe una orden para el asistente.','error');openFull(value);};
    quickInput?.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();document.getElementById('nvAiQuickSendV8211')?.click();}});
    document.querySelectorAll('[data-sheet-q]').forEach(b=>{ b.onclick=()=>openFull(b.dataset.sheetQ); });
  }

  function rectOverlapArea(a,b){const w=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));const h=Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));return w*h;}
  function positionFabSmartV827(){
    const fab=document.getElementById('nvAiFab');if(!fab)return;
    clearTimeout(fabPositionTimer);fabPositionTimer=setTimeout(()=>{
      if(!document.body.contains(fab))return;
      const size=Math.max(52,Math.round(fab.getBoundingClientRect().width||56));const side=12;
      const nav=document.querySelector('.bottomNav,.v7BottomNav');const navTop=nav?.getBoundingClientRect().top||innerHeight-82;const baseTop=Math.max(78,navTop-size-12);
      const candidates=[{name:'right',left:innerWidth-side-size,top:baseTop},{name:'left',left:side,top:baseTop},{name:'right-raised',left:innerWidth-side-size,top:Math.max(82,baseTop-82)},{name:'left-raised',left:side,top:Math.max(82,baseTop-82)}];
      const controls=[...document.querySelectorAll('button:not(#nvAiFab),a[href],input,select,textarea,[role="button"],.btn,.cartBar,#goToCheckout,.stickyActions')].filter(el=>{if(el.closest('.bottomNav,.v7BottomNav,.nvAiOverlay,#nvAiFab')||el.disabled)return false;const r=el.getBoundingClientRect(),cs=getComputedStyle(el);return cs.visibility!=='hidden'&&cs.display!=='none'&&r.width>24&&r.height>24&&r.bottom>0&&r.top<innerHeight;}).map(el=>el.getBoundingClientRect());
      let best=candidates[0],bestScore=Infinity;candidates.forEach(c=>{const r={left:c.left-10,right:c.left+size+10,top:c.top-10,bottom:c.top+size+10};let score=0;controls.forEach(x=>score+=rectOverlapArea(r,x));if(score<bestScore){bestScore=score;best=c;}});
      fab.dataset.anchor=best.name;fab.style.left=`${Math.max(8,best.left)}px`;fab.style.right='auto';fab.style.top=`${Math.max(72,best.top)}px`;fab.style.bottom='auto';
    },90);
  }
  function ensureFab(){
    let fab=document.getElementById('nvAiFab');
    const tab=String(window.AppState?.currentTab||'');
    const blocked=window.NATURA_INLINE_AI_NAV!==false || !adminAllowed() || tab==='asistente-ia' || document.querySelector('.loginShell') || document.querySelector('.nvAiOverlay');
    if(blocked){ fab?.remove(); return; }
    if(!fab){
      fab=document.createElement('button');
      fab.id='nvAiFab'; fab.className='nvAiFab'; fab.type='button';
      fab.innerHTML=`<span class="nvAiFabFace">${botSvg('is-fab')}</span><span class="nvAiFabBadge">IA</span>`;
      fab.setAttribute('aria-label','Abrir Asistente IA');
      fab.onclick=openSheet;
      document.body.appendChild(fab);
    }
    positionFabSmartV827();
  }

  let aiDemandStartedV9=false;
  function ensureAiDemandServicesV9(){
    if(verifiedReaderOnlyV131())return;
    if(aiDemandStartedV9)return;
    aiDemandStartedV9=true;
    checkEngine(false).catch(()=>{});
    installControlSyncV834();
    Promise.resolve(syncControlCenterV834({silent:true})).catch(()=>{});
    const background=()=>{ensureDailySummaryV832();ensureWeeklySummaryV835();};
    if('requestIdleCallback' in window)requestIdleCallback(background,{timeout:1800});else setTimeout(background,500);
  }

  function openForContext(context={},question=''){
    if(!adminAllowed()) return;
    ensureAiDemandServicesV9();
    const ctx={...currentContext(),...context};assistantContext=ctx;lastNonAiTab=ctx.tab==='asistente-ia'?'inicio':ctx.tab;closeSheet();window.navigateTo?.('asistente-ia');if(question)setTimeout(()=>ask(question),100);
  }

  function install(){
    if(window.__NV_AI_V825_INSTALLED) return;
    window.__NV_AI_V825_INSTALLED=true;
    window.__NV_AI_V824_INSTALLED=true;

    // V9: navegación y render ya conocen la pestaña asistente-ia. La IA no
    // reemplaza window.navigateTo ni window.render del resto de Natura Vida.
    let aiFabPositionRafV9=0;
    const scheduleFabPositionV9=()=>{if(aiFabPositionRafV9)return;aiFabPositionRafV9=requestAnimationFrame(()=>{aiFabPositionRafV9=0;positionFabSmartV827();});};
    window.addEventListener('resize',scheduleFabPositionV9,{passive:true});
    window.addEventListener('orientationchange',scheduleFabPositionV9,{passive:true});
    document.addEventListener('focusin',scheduleFabPositionV9);
    document.addEventListener('focusout',scheduleFabPositionV9);
    window.addEventListener('nv:ai-route-changed',()=>{syncEngineActorV131();ensureFab();});
    window.addEventListener('offline',()=>{if(externalEngineAllowed()&&adminAllowed())engineUnavailableV131('Sin internet. El análisis local sigue disponible.');});
    window.addEventListener('online',()=>{if(document.getElementById('nvAiChatEngineV131')&&externalEngineAllowed()&&adminAllowed())void checkEngine(true);});
    setTimeout(ensureFab,250);

    // API pública vigente. V829 se conserva temporalmente porque la regresión
    // operativa y borradores históricos aún la consumen.
    window.renderAIAssistantV9=renderAssistant;
    window.renderAIAssistantV840=renderAssistant;
    window.renderAIAssistantV829=renderAssistant;
    window.openAIAssistantChatV131=openFull;
    window.openAIAssistantSheetV9=openSheet;
    window.openAIAssistantSheetV840=openSheet;
    window.refreshAIFabV9=ensureFab;
  }

  window.__nvAiV840={VERSION,openAdministrativeCenterV840,readConversation,writeConversation,addEntry,clearConversation,readArchivesV824,archiveCurrentConversationV824,startNewConversationV824,dedupeEntriesV824,readActionHistory,answerLocal,businessSnapshot,recommendations,discountSimulation,checkEngine,answerWithEngine,renderAssistant,openSheet,openForContext,openActionReview,ask,botSvg,speakTextV826,stopSpeechV826,resolveDraftActionV829,buildActionProposals,shapeOperationalResponseV829,directorOperationalResponseV830,setDirectorModeV830,resetPendingV831,openControlCenterV832,readControlTasksV832,controlAlertsV832,businessEvaluationV832,dailySummaryV832,weeklySummaryV835,ensureWeeklySummaryV835,proactiveActionsV835,showProactiveBriefV835,productCommercialHealthV832,taskOverviewV834,executiveOverviewV834,syncControlCenterV834,installControlSyncV834,get controlSyncStateV834(){return {...controlSyncStateV834};},get directorMode(){return directorModeV830;},get engineState(){return {...engineState};}};
  window.__nvAiV9=window.__nvAiV840;
  window.__nvAiV829=window.__nvAiV840;
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',install,{once:true});
  else install();
})();
