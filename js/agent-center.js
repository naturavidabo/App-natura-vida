/* Centro V13.1.0 — operaciones deterministas, revisión y reintentos con el mismo UUID. */
(()=>{
 const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
 const active=()=>typeof isAdmin==='function'&&isAdmin()&&!!window.AppState?.session?.onlineUserId&&!window.AppState.session.sessionDegraded&&!window.AppState.session.pendingApproval;
 const actor=()=>String(window.AppState?.session?.onlineUserId||'');
 const key=()=>`nv12_pending_command:${window.NATURA_ONLINE_CONFIG?.supabaseUrl}:${actor()}`;
 function readPending(){const raw=localStorage.getItem(key());return raw?JSON.parse(raw):null;}
 function savePending(d){localStorage.setItem(key(),JSON.stringify(d));}
 function clearPending(){localStorage.removeItem(key());}
 async function call(route,body){const owner=actor(),sb=window.getSupabaseClient?.();if(!sb)throw Error('Sin conexión');const {data}=await sb.auth.getSession();if(!data.session||data.session.user.id!==owner||actor()!==owner||!active())throw Error('Sesión no autorizada');const cfg=window.NATURA_ONLINE_CONFIG;const r=await fetch(cfg.supabaseUrl+'/functions/v1/nv-agent/'+route,{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,apikey:cfg.supabaseAnonKey,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const j=await r.json().catch(()=>({}));if(!active()||actor()!==owner)throw Error('Sesión cambiada');if(!r.ok){const e=Error(j.error||'Operación no disponible');e.status=r.status;e.code=j.code;throw e;}return j;}
 let panel,commandPanel,busy=false,sessionActor='';

 setInterval(()=>{if(!active()||sessionActor!==actor()){if(panel?.open)panel.close();if(commandPanel?.open)commandPanel.close();}},500);
 function button(text,fn){const b=el('button',text);b.type='button';b.className='btn';b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){alert(e.message);}finally{b.disabled=false;}};return b;}
 const price=v=>`Bs ${Number(v).toFixed(2)}`;
 const stockValue=(order,when)=>Number.isSafeInteger(order['available_'+when])?order['available_'+when]:order[when];
 const amount=(d,v)=>d.kind==='price'?price(v):`${v} unidades`;
 function describe(d){return `${d.product_name} · SKU ${d.sku||'sin SKU'} · ${d.kind==='price'?'Precio público':'Stock central'}: ${amount(d,d.before)} → ${amount(d,d.after)}${d.kind==='stock'?` (+${d.delta})`:''}`;}
 function draftCard(d){
  const box=el('div');box.className='nvStockReviewV131';
  const title=el('div');title.append(el('strong',d.product_name||'Producto'),el('small','SKU: '+(d.sku||'sin código')));
  const metrics=el('dl');
  const values=d.kind==='stock'?[['Stock físico actual',amount(d,d.before)],['Comprometido',Number.isSafeInteger(d.committed)?amount(d,d.committed):'No verificado'],['Disponible actual',amount(d,stockValue(d,'before'))],['Ingreso','+'+amount(d,d.delta)],['Stock físico final',amount(d,d.after)],['Disponible final',amount(d,stockValue(d,'after'))]]:[['Precio público actual',amount(d,d.before)],['Precio público nuevo',amount(d,d.after)]];
  for(const [k,v] of values){const group=el('div');group.append(el('dt',k),el('dd',v));metrics.append(group);}
  box.append(title,metrics);return box;
 }
 const instructionText=q=>String(q||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ').replace(/^(?:(?:pepe|por favor|a ver|bueno)[,;:]\s*|por favor\s+|pepe\s+){1,3}/,'').replace(/^[¿¡]+\s*/,'').replace(/,? por favor[.!]?$/,'').replace(/[.!]$/,'');
 const incrementVerb='(?:ingresa|ingresar|ingresale|incorpora|incorporar|mete|metele|agrega|agregar|agregale|anade|anadir|anadele|aumenta|aumentar|aumentale|incrementa|incrementar|incrementale|suma|sumar|sumale|sube|subir|subele)';
 const beginsIncrement=new RegExp('^(?:no )?'+incrementVerb+'\\b');
 const mentionsAdjustment=/^(?:no )?(?:deja|dejalo|dejala|fija|fijalo|pon|ponlo|ponle|ajusta|ajustalo)\b.*\b(?:stock|existencias|unidades|en\s+[a-z0-9]+$)/;
 const inventoryPrice=/^(?:no )?(?:cambia|cambiar|modifica|modificar|actualiza|actualizar|fija|establece|pon|ajusta|baja|bajar|reduce|sube|subir) (?:el )?precio(?: publico)?\b/;
 function priceOrderIntent(text){return inventoryPrice.test(text)&&(!/\b(?:venta|recibo|factura|pedido|cliente|cobro|saldo)\b/.test(text)||/\b(?:inventario|precio publico)\b/.test(text));}
 const quantityStart=/^(?:\d|un(?:a|o)?\b|dos\b|tres\b|cuatro\b|cinco\b|seis\b|siete\b|ocho\b|nueve\b|diez\b|once\b|doce\b|trece\b|catorce\b|quince\b|dieci|veint|treinta\b|cuarenta\b|cincuenta\b|sesenta\b|setenta\b|ochenta\b|noventa\b|cien\b)/;
 function inventoryCommandIntent(q){
  const text=instructionText(q).replace(/^(?:quiero que|necesito que|podrias|puedes) /,'').replace(/^(?:ingreses|agregues|anadas|sumes|incrementes) /,'agrega ').replace(/^(?:cambies|modifiques|actualices) /,'cambia ');
  if(!text||text.length>500)return false;
  if(priceOrderIntent(text)||mentionsAdjustment.test(text))return true;
  if(!beginsIncrement.test(text)||/\b(?:precio|saldo|cobro|factura|recibo|tarea|descuento)\b/.test(text))return false;
  return /\b(?:stock|existencias|inventario|unidad(?:es)?|frasco(?:s)?)\b/.test(text)||quantityStart.test(text.replace(beginsIncrement,'').trim())||/^subele\b/.test(text);
 }
 function localInstructionNotice(q){
  const text=instructionText(q);
  if(/^no\b/.test(text)&&inventoryCommandIntent(text))return 'No preparé ningún cambio.';
  if(priceOrderIntent(text))return '';
  if(mentionsAdjustment.test(text)||new RegExp('^'+incrementVerb+' (?:el )?stock .+ a (?:[0-9]+|[a-z]+(?: y [a-z]+)?)(?: unidad(?:es)?)?$').test(text))return '¿Quieres sumar unidades o fijar el total? Aquí puedes sumar. Para fijar el total, usa Inventario → Editar producto → Stock actual. No se modificó nada.';
  if(beginsIncrement.test(text)){
   const rest=text.replace(beginsIncrement,'').trim().replace(/^(?:a(?:l)? inventario|en (?:el )?inventario),?\s+/, '');
   if(/^(?:al|a |a la|en el)\b/.test(rest))return '¿Cuántas unidades quieres sumar? No usaré la presentación como cantidad.';
   const only=rest.replace(/ (?:unidad(?:es)?|frasco(?:s)?)$/,'');
   if(quantityStart.test(only)&&/^(?:[0-9]+|[a-z]+(?: y [a-z]+)?)$/.test(only))return '¿A qué producto quieres sumar esas unidades? Escribe el nombre o SKU junto con la cantidad.';
  }
  return '';
 }
 // Normalize a quantity stated before “el stock” into the existing server grammar.
 function normalizeStockInstruction(question){
  const original=String(question||'');
  if(original.length>500)return original;
  const match=instructionText(original).match(new RegExp('^('+incrementVerb+') (\\d+|[a-z]+(?: y [a-z]+)?)(?: unidad(?:es)?| frasco(?:s)?)? el stock (?:del|de la|de) (.+)$'));
  return match&&quantityStart.test(match[2])?'Agrega '+match[2]+' unidades al stock de '+match[3]:original;
 }
 async function syncResult(d){try{await window.syncCloudProductByIdV9?.(d.product_id);if(d.kind==='stock'&&typeof syncGenericCloudStoreToLocalV9==='function')await syncGenericCloudStoreToLocalV9('inventoryMovements');}catch(_){return false;}return true;}
 function ensureDialog(){const d=el('dialog');d.className='nv121Dialog';document.body.append(d);return d;}
 function showCommand(q='',direct=null,onCommitted=null){
  if(window.NATURA_ONLINE_CONFIG?.assistantReadOnly===true)return false;
  if(!active()||busy)return;sessionActor=actor();if(!commandPanel){commandPanel=ensureDialog();commandPanel.id='nv12CommandDialog';commandPanel.classList.add('nvStockCommandV131');commandPanel.addEventListener('cancel',e=>{if(busy)e.preventDefault();});}const d=commandPanel;d.replaceChildren();let generation=0,checking=false;
  const content=el('section'),status=el('p'),input=el('input');input.id='nv12Instruction';input.setAttribute('aria-label','Instrucción de inventario');input.placeholder='Ej.: Agrega 30 frascos al aceite de 100 ml';input.value=q;input.maxLength=500;input.style.width='100%';status.id='nv12CommandStatus';status.setAttribute('role','status');
  const draftArea=el('section');draftArea.id='nv12Draft';
  function setBusy(v){busy=v;input.disabled=v;prepareBtn.disabled=v;}
  function clearDraft(){draftArea.replaceChildren();}
  function showDone(result,synced){const instruction=input.value.trim();input.value='';if(onCommitted){try{onCommitted(result,instruction);}catch(_){}}clearDraft();status.textContent=`Guardado en Supabase: ${result.product_name||''} · ${amount(result,stockValue(result,'before'))} → ${amount(result,stockValue(result,'after'))}. ${result.movement_id?'Movimiento registrado. ':''}${synced?'':'Actualiza el inventario para ver los nuevos datos.'}`;prepareBtn.disabled=false;input.disabled=false;}
  async function finish(pending,result){if(!result||result.request_id!==pending.request_id||result.product_id!==pending.product_id||result.kind!==pending.kind||Number(result.before)!==pending.before||Number(result.after)!==pending.after)throw Error('Respuesta no verificable; consulta el estado antes de repetir.');if(actor()!==sessionActor||!active())return;clearPending();const synced=await syncResult(pending);if(active()&&actor()===sessionActor&&d.open&&status.isConnected)showDone(result,synced);}
  async function apply(pending){if(busy||!active()||actor()!==sessionActor)return;setBusy(true);try{savePending(pending);status.textContent='Guardando…';const r=await call('admin',{...pending,action:'apply_command',confirmed:true});await finish(pending,r.result);}catch(e){status.textContent='Resultado no confirmado. '+e.message+' No crees otra orden: consulta o reintenta la misma solicitud.';renderPending(pending,e.status===409||e.code==='WRITES_DISABLED');}finally{setBusy(false);if(readPending()) {prepareBtn.disabled=true;input.disabled=true;}}}
  function renderPending(pending,rejected=false){clearDraft();input.disabled=true;prepareBtn.disabled=true;draftArea.append(draftCard(pending),button('Consultar estado',async()=>{const r=await call('admin',{action:'command_status',request_id:pending.request_id});if(r.result)await finish(pending,r.result);else status.textContent='Aún no hay operación confirmada. Reintenta esta misma solicitud; no generes otra.';}),button('Reintentar misma solicitud',()=>apply(pending)));if(rejected)draftArea.append(button('Descartar solicitud rechazada',async()=>{const r=await call('admin',{action:'command_status',request_id:pending.request_id});if(r.result)return finish(pending,r.result);clearPending();clearDraft();input.disabled=false;prepareBtn.disabled=false;status.textContent='Solicitud rechazada sin registro. Prepara otra con valores actuales.';}));}
  function renderDraft(pending,canApply=true){clearDraft();draftArea.append(draftCard(pending));if(!canApply){status.textContent='Vista previa: los cambios por asistente están en pausa. No se guardó nada.';return;}status.textContent='Revisa los valores antes de confirmar. No se ha guardado nada.';const confirmBtn=button('Confirmar y guardar',()=>{if(readPending())return renderPending(readPending());return apply(pending);});confirmBtn.id='nv12Confirm';const cancelBtn=button('Cancelar',()=>{generation++;clearDraft();status.textContent='Cancelado. No se envió ninguna escritura.';});cancelBtn.id='nv12Cancel';cancelBtn.className='btn outline';const actions=el('div');actions.className='nvStockReviewActionsV131';actions.append(cancelBtn,confirmBtn);draftArea.append(actions);}
  async function prepare(question,selectedId){
   if(checking||busy)return;
   if(readPending())return renderPending(readPending());
   clearDraft();
   if(!String(question||'').trim()){status.textContent='Escribe qué producto y cuántas unidades quieres sumar.';input.focus();return;}
   const current=++generation, notice=localInstructionNotice(question);
   if(notice){status.textContent=notice;return;}
   if(navigator.onLine===false){status.textContent='Necesito conexión para comprobar el stock actual. No se modificó nada.';return;}
   checking=true;input.blur();
   prepareBtn.disabled=true;prepareBtn.textContent='Verificando…';
   d.setAttribute('aria-busy','true');
   status.textContent='Verificando el producto y su stock en Supabase. Todavía no se guardó nada.';
   const currentDialog=()=>current===generation&&d.open&&status.isConnected&&actor()===sessionActor&&!readPending();
   try{
    const r=await call('admin',{action:'propose_command',question:normalizeStockInstruction(question),selected_id:selectedId});
    if(!currentDialog())return;
    if(r.draft){renderDraft(r.draft,r.can_apply!==false);return;}
    status.textContent=r.question||'No encontré una operación que pueda preparar. Revisa el nombre del producto.';
    for(const x of r.choices||[]){const pick=button(`${x.name} · SKU ${x.sku||'sin SKU'}`,()=>prepare(question,x.id));pick.className='btn outline block nvStockChoiceV131';draftArea.append(pick);}
   }catch(e){
    if(!currentDialog())return;
    const blocked=e.status===503?'El asistente de inventario no está disponible.':e.status===403||e.status===401?'No pude verificar el permiso de tu sesión.':e.name==='TimeoutError'?'La lectura tardó demasiado.':'No pude comprobar el producto y su stock actual.';
    status.textContent=blocked+' No se modificó nada. Puedes volver a preparar.';
   }finally{
    checking=false;
    if(status.isConnected){prepareBtn.textContent='Preparar operación';prepareBtn.disabled=busy||!!readPending();d.removeAttribute('aria-busy');}
   }
  }
  const prepareBtn=button('Preparar operación',()=>prepare(input.value));prepareBtn.id='nv12Prepare';input.addEventListener('input',()=>{generation++;if(!readPending())clearDraft();status.textContent='';});input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();void prepare(input.value);}});
  const head=el('header');head.className='nv121DialogHead';const close=button('Cerrar',()=>{if(!busy)d.close();});close.className='btn outline';head.append(el('h2','Orden de inventario'),close);d.setAttribute('aria-label','Orden de inventario');const examples=el('div');examples.className='nv121Examples';for(const [label,example] of [['Cambiar precio','Cambia el precio público del aceite de 100 ml a Bs '],['Agregar stock','Agrega 10 unidades al stock del aceite de 100 ml']]){const b=button(label,()=>{if(input.disabled)return;input.value=example;input.dispatchEvent(new Event('input'));input.focus();});b.className='btn outline';examples.append(b);}const tips=el('details');tips.append(el('summary','Ejemplos'),examples);prepareBtn.classList.add('nvStockPrepareV131');d.append(head,input,prepareBtn,status,draftArea,tips);
  if(!d.open)d.showModal();const pending=readPending();if(pending){status.textContent='Hay una solicitud confirmada cuyo resultado debe verificarse.';renderPending(pending);}else if(direct)renderDraft(direct);else if(q)prepare(q);
  return true;
 }
 window.nv12AskBusinessV131=async question=>{
  if(!active()||navigator.onLine===false)return null;
  const query=instructionText(question);
  if(window.NATURA_ONLINE_CONFIG?.agentGeminiIntentEnabled!==true&&!/^(?:quiero (?:buscar|encontrar)|busca(?:r|me)?)\s+/.test(query)&&!/\b(?:negocio|facturamos|facture|facturacion|deben|reponer|precio[s]?|cuesta|vale|ventas?|vendio|vendi|vendimos|stock|inventario|existencias|queda(?:n)?|pedido(?:s)?|cliente[s]?|clienta[s]?|cobranzas|cobrar|pendientes de pago|agotarse|prioridades|priorizo|prioritario|primero)\b/.test(query))return null;
  const combined=query.match(/^[¿¡]*(?:cuanto (?:vendimos|vendi|se vendio)|(?:las? )?ventas(?: registradas)?(?: de)?) (?:en )?(hoy|ayer|esta semana|este mes)[?.!,; ]* y [¿¡]*(?:cuanto (?:me )?(?:falta|queda|hay)(?: por| para)? cobrar|saldo por cobrar|cuentas por cobrar)[?.!]*$/);
  if(!combined)return call('admin',{action:'business_query',question,allow_gemini:window.NATURA_ONLINE_CONFIG?.agentGeminiIntentEnabled===true});
  const owner=actor();
  const fetchVerified=async (intent,part)=>{
   const result=await call('admin',{action:'business_query',question:part});
   return result?.intent===intent&&result.source==='supabase'&&Number.isFinite(Date.parse(result.checked_at))&&typeof result.answer==='string'?result:null;
  };
  const parts=await Promise.allSettled([
   fetchVerified('sales_today','¿Cuánto vendimos '+combined[1]+'?'),
   fetchVerified('receivables_open','¿Cuánto falta por cobrar?')
  ]);
  if(!active()||actor()!==owner)throw Error('Sesión no autorizada');
  const [sales,receivables]=parts.map(p=>p.status==='fulfilled'?p.value:null);
  const verified=Boolean(sales&&receivables&&!receivables.partial);
  return {intent:'sales_and_receivables',source:verified?'supabase':null,
   checked_at:verified?receivables.checked_at:null,partial:!verified,verifiedParts:Number(Boolean(sales))+Number(Boolean(receivables)),
   sales,receivables,
   answer:[sales?.answer||'No pude verificar las ventas de ese periodo.',receivables?.answer||'No pude verificar lo que falta por cobrar.'].join(' ')};
 };
 window.nv131AskReadAssistant=async question=>{
  if(!active()||navigator.onLine===false)throw Error('No hay conexión para consultar.');
  const sb=window.getSupabaseClient?.();if(!sb)throw Error('No hay sesión disponible.');
  const {data,error}=await sb.auth.getSession();
  const session=data?.session,cfg=window.NATURA_ONLINE_CONFIG;
  if(error||session?.user?.id!==actor()||!active()||!cfg?.supabaseUrl)throw Error('Sesión no autorizada.');
  const response=await fetch(cfg.supabaseUrl+'/functions/v1/nv-read-assistant',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,apikey:cfg.supabaseAnonKey,'Content-Type':'application/json'},body:JSON.stringify({question}),signal:AbortSignal.timeout(6500)});
  if(!response.ok)throw Error('Consulta no verificada.');
  return response.json();
 };
 window.nv136AskStockDetail=async ids=>{if(!active()||navigator.onLine===false)throw Error('Sesión no autorizada');return call('admin',{action:'inventory_stock_detail',product_ids:ids});};
 window.nv1322AgentHealth=()=>call('admin',{action:'agent_health'});
 window.nv134ProbeGemini=()=>call('admin',{action:'agent_probe',allow_gemini:window.NATURA_ONLINE_CONFIG?.agentGeminiIntentEnabled===true});
 window.nv12IsInventoryCommand=inventoryCommandIntent;
 window.nv12OpenCommand=(q,onCommitted)=>showCommand(q,null,readPending()?null:onCommitted);
 async function refresh(){if(!active())return;const currentActor=actor();const p=await call('admin',{action:'overview'});if(!active()||actor()!==currentActor||!panel?.open)return;const content=panel.querySelector('section');content.replaceChildren();content.append(el('h3','Órdenes de inventario'),button('Abrir asistente operativo',()=>showCommand()),el('h3','Pedidos y conversaciones'));for(const x of p.inbox){const row=el('article');row.style.cssText='padding:10px;border-bottom:1px solid #ccc';row.append(el('strong',x.channel+' · '+x.status),el('p',x.kind==='order'?`${x.data.name} · ${x.data.phone} · Bs ${x.data.total} · ${x.data.items.map(i=>i.name+' × '+i.quantity).join(', ')}`:`${x.data.from}: ${x.data.text}`));if(x.status==='pending')row.append(button('Marcar revisado',async()=>{const r=await call('admin',{action:'review_inbox',id:x.id});if(!r.reviewed)throw Error('El estado cambió; actualiza la bandeja.');await refresh();}));if(x.channel==='whatsapp')row.append(button('Responder',async()=>{const text=prompt('Respuesta al cliente');if(text?.trim()&&confirm('¿Enviar mensaje a este cliente?')){await call('admin',{action:'reply_whatsapp',id:x.id,text});alert('Solicitud aceptada por Meta; entrega no confirmada.');}}));content.append(row);}content.append(el('h3','Precios públicos'));for(const x of p.products){const row=el('p',`${x.name} · ${price(x.public_price)} · Stock ${x.stock} `);row.append(button('Cambiar precio',()=>{const s=prompt('Nuevo precio público en Bs',x.public_price);if(s===null||!s.trim())return;const v=Number(s.replace(',','.'));if(!Number.isFinite(v)||v<=0||v>1000000||Math.abs(v*100-Math.round(v*100))>1e-6)throw Error('Precio inválido');showCommand('Cambia el precio público del '+(x.sku||x.name)+' a Bs '+v); }));content.append(row);}content.append(el('h3','Diagnóstico reciente'),el('p',p.diagnostics.length+' eventos registrados (no equivale a prueba de todos los botones)'),el('h3','Auditoría de operaciones'));for(const d of p.diagnostics)content.append(el('p',`${d.created_at} · ${d.kind} · ${d.component}`));for(const x of p.audit)content.append(el('p',`${x.created_at} · ${x.action} · ${x.detail.product_id}: ${x.detail.before??x.detail.old_price} → ${x.detail.after??x.detail.new_price} · ${x.actor||''}`));}
 window.nv12OpenAgentCenter=()=>{if(!active()){window.showToast?.('Se requiere una sesión administrativa en línea.','error');return;}sessionActor=actor();if(!panel){panel=ensureDialog();panel.id='nv121OperationsDialog';panel.setAttribute('aria-label','Bandeja y auditoría');const head=el('header');head.className='nv121DialogHead';const close=button('Cerrar',()=>panel.close());close.className='btn outline';head.append(el('h2','Bandeja y auditoría'),close);panel.append(head,button('Actualizar',refresh),el('section'));panel.addEventListener('close',()=>panel.querySelector('section').replaceChildren());}if(!panel.open)panel.showModal();panel.querySelector('section').textContent='Consultando Supabase…';refresh().catch(e=>{panel.querySelector('section').textContent=e.message;});};
 let commercial,commercialActor='';
 window.nv123OpenCommercial=()=>{
  if(!active())return;const owner=actor();commercialActor=owner;
  if(!commercial){commercial=ensureDialog();commercial.id='nv123Commercial';commercial.setAttribute('aria-label','Pedidos omnicanal');commercial.addEventListener('close',()=>commercial.replaceChildren());}
  const d=commercial;d.replaceChildren();const head=el('header');head.className='nv121DialogHead';head.append(el('h2','Pedidos omnicanal'),button('Cerrar',()=>d.close()));const status=el('p','Consultando solicitudes…');status.setAttribute('role','status');const content=el('section');let page=0,filter='all',generation=0;
  const valid=()=>d.open&&active()&&actor()===owner;const labels={pending:'Recibido',quoted:'Cotizado',confirmed:'Confirmado',cancelled:'Cancelado',sold:'Venta registrada'};
  const itemsText=q=>q.items.map(i=>`${i.name} × ${i.quantity} · ${price(i.unit_price)}`).join(' | ')+` · Total ${price(q.total)}`;
  async function load(){const g=++generation;content.replaceChildren();status.textContent='Consultando…';try{const data=await call('admin',{action:'commercial_list',page});if(!valid()||g!==generation)return;status.textContent=`Página ${page+1} · Los pedidos no reservan stock ni son cobros.`;
   const products=data.products||[],orders=new Map((data.orders||[]).map(o=>[o.inbox_id,o]));let shown=0;
   for(const src of data.sources||[]){const ord=orders.get(src.id),state=ord?.state||'pending';if(filter!=='all'&&filter!==src.channel)continue;shown++;const card=el('article');card.className='nv123OrderCard';card.append(el('h3',(src.channel==='web'?'Tienda web':'WhatsApp')+' · '+labels[state]),el('small',new Date(src.created_at).toLocaleString('es-BO')+' · '+src.id));
    const q=ord?.quote||(src.kind==='order'?src.data:null);card.append(el('p',src.channel==='web'?`${src.data.name} · ${src.data.phone}`:`${src.data.from} · ${src.data.text}`));if(q)card.append(el('p',itemsText(q)));
    if(state==='pending'||state==='quoted'){
     let name,selects=[];if(src.channel==='whatsapp'){name=el('input');name.placeholder='Nombre confirmado del cliente';name.maxLength=100;name.value=q?.name||'';name.setAttribute('aria-label','Nombre del cliente');const list=el('div');const add=(id='',qty=1)=>{if(selects.length>=20)return;const row=el('div');row.className='nv123Line';const sel=el('select');sel.setAttribute('aria-label','Producto');const empty=el('option','Selecciona producto / SKU');empty.value='';sel.append(empty);for(const p of products){const opt=el('option',`${p.name} · ${p.sku||p.id} · ${price(p.public_price)}`);opt.value=p.id;sel.append(opt);}sel.value=id;const n=el('input');n.type='number';n.min=1;n.max=100;n.value=qty;n.setAttribute('aria-label','Cantidad');const pair={sel,n};selects.push(pair);row.append(sel,n,button('Quitar',()=>{selects=selects.filter(x=>x!==pair);row.remove();}));list.append(row);};if(q?.items?.length)q.items.forEach(i=>add(i.id,i.quantity));else add();card.append(name,list,button('Añadir producto',()=>add()));}
     card.append(button(state==='quoted'?'Actualizar cotización':'Preparar cotización',async()=>{const request={id:src.id,...(src.channel==='whatsapp'?{name:name.value,items:selects.map(x=>({id:x.sel.value,quantity:Number(x.n.value)}))}:{})};const r=await call('admin',{action:'commercial_preview',...request});if(!valid())return;if(!confirm(itemsText(r.quote)+'\nGuardar cotización sin reservar stock ni cobrar?'))return;try{await call('admin',{action:'commercial_transition',transition:'quote',...request,quote:r.quote,revision:r.revision,confirmed:true});}finally{if(valid())await load();}}));
    }
    const change=async transition=>{if(!confirm(transition==='confirm'?'¿El cliente aceptó esta cotización? No se reserva stock ni se cobra.':'¿Cancelar esta solicitud?'))return;try{await call('admin',{action:'commercial_transition',id:src.id,transition,revision:ord.revision,confirmed:true});}finally{if(valid())await load();}};
    if(state==='quoted')card.append(button('Confirmar aceptación del cliente',()=>change('confirm')));
    if(state==='quoted'||state==='confirmed')card.append(button('Cancelar pedido',()=>change('cancel')));
    if(state==='confirmed')card.append(button('Preparar venta y cobro',async()=>{const r=await call('admin',{action:'commercial_prepare',id:src.id});if(!valid())return;if(!confirm('Abrir venta existente con los datos cotizados. El cobro se confirma en Ventas.'))return;const sync=await window.syncCloudProductsToLocal?.();if(sync?.ok===false)throw Error('No se pudo actualizar el catálogo');if(!valid())return;if(typeof window.nv123PrepareSale!=='function')throw Error('Módulo de ventas no disponible');const ok=window.nv123PrepareSale(r.order.quote,r.sale_id);if(ok)d.close();}));
    if(state==='sold')card.append(el('p','Venta vinculada: '+ord.sale_id+'. Consulta el recibo y el estado actual de cobro en Ventas.'));
    if(src.channel==='whatsapp')card.append(button('Responder por WhatsApp',async()=>{const text=prompt('Respuesta al cliente',q?itemsText(q):'');if(!text?.trim()||!confirm('¿Enviar este mensaje al cliente?'))return;await call('admin',{action:'reply_whatsapp',id:src.id,text});alert('Meta aceptó la solicitud; entrega no confirmada. Si hay un corte, verifica antes de reenviar.');}));
    content.append(card);
   }if(!shown)content.append(el('p','No hay solicitudes de este canal en la página.'));const nav=el('div');if(page>0)nav.append(button('Anterior',()=>{page--;return load();}));if(data.sources.length===30&&page<100)nav.append(button('Siguiente',()=>{page++;return load();}));content.append(nav);
  }catch(e){if(valid()&&g===generation)status.textContent='No verificado: '+e.message;}}
  const tabs=el('div');tabs.className='nv123Line';for(const [label,value] of [['Todos','all'],['Web','web'],['WhatsApp','whatsapp']])tabs.append(button(label,()=>{filter=value;page=0;return load();}));d.append(head,tabs,button('Actualizar',load),status,content);if(!d.open)d.showModal();load();
 };
 setInterval(()=>{if(commercial?.open&&(!active()||actor()!==commercialActor))commercial.close();},500);
 window.nv13ReadWorkspace=async()=>{const current=actor();if(!active()||!window.requireAuth?.()||window.AppState?.session?.statusCanonical!=='activo')throw Error('Sesión no autorizada');const result=await call('admin',{action:'workspace'});if(!active()||actor()!==current||!window.requireAuth?.()||window.AppState?.session?.statusCanonical!=='activo')throw Error('Sesión no autorizada');return result;};
 let workspace,workspaceActor='';
 window.nv122OpenWorkspace=()=>{
  if(!active()){window.showToast?.('Se requiere una sesión administrativa en línea.','error');return;}
  const currentActor=actor();workspaceActor=currentActor;if(!workspace){workspace=ensureDialog();workspace.id='nv122Workspace';workspace.setAttribute('aria-label','Radar empresarial');workspace.addEventListener('close',()=>workspace.replaceChildren());}
  const d=workspace;d.replaceChildren();const head=el('header');head.className='nv121DialogHead';head.append(el('h2','Radar empresarial'),button('Cerrar',()=>d.close()));const status=el('p','Consulta datos del servidor. No realiza cambios.');status.setAttribute('role','status');const content=el('section');let generation=0;
  async function load(){const g=++generation;content.replaceChildren();status.textContent='Consultando Supabase…';try{
   const p=await call('admin',{action:'workspace'});if(!active()||actor()!==currentActor||!d.open||g!==generation)return;
   if(p.source!=='supabase'||!Array.isArray(p.products)||!p.counts||!p.configuration)throw Error('Servidor sin versión compatible.');
   const {summarize,query}=window.NV122Workspace;const summary=summarize(p.products,window.AppState?.settings?.lowStockThreshold);status.textContent='Consulta al servidor: '+new Date(p.checked_at).toLocaleString('es-BO')+'. Los conteos no son una auditoría completa.';
   const grid=el('div');grid.className='nv122Metrics';for(const [label,n] of [['Productos activos',summary.total],['Stock bajo (≤ '+summary.limit+')',summary.low.length],['Pedidos web pendientes',p.counts.web],['WhatsApp pendientes',p.counts.whatsapp],['Eventos técnicos 24 h',p.counts.errors],['Operaciones IA 24 h',p.counts.operations]]){const card=el('div');card.append(el('strong',Number.isSafeInteger(n)?String(n):'No disponible'),el('span',label));grid.append(card);}content.append(grid);
   const input=el('input');input.id='nv122Query';input.placeholder='Stock del aceite de 100 ml';input.maxLength=300;input.setAttribute('aria-label','Consultar precio o stock');const answer=el('div');answer.id='nv122Answer';answer.setAttribute('aria-live','polite');const ask=()=>{answer.replaceChildren();const r=query(input.value,p.products);answer.append(el('p',r.message));for(const x of r.matches||[]){const value=r.kind==='price'?x.public_price:x.stock;const line=()=>{answer.replaceChildren(el('p',`${x.name} · SKU ${x.sku||'sin SKU'} · ${value===null||value===undefined?'No disponible':r.kind==='price'?price(value):value+' unidades'}`));};if(r.exact)line();else answer.append(button(`${x.name} · ${x.sku||'sin SKU'}`,line));}};input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ask();}};content.append(el('h3','Consulta rápida'),input,button('Consultar',ask),answer);
   content.append(el('h3','Prioridades de inventario'));if(!summary.low.length&&!summary.issues.length)content.append(el('p','Sin alertas de stock bajo ni valores inválidos según esta consulta.'));for(const x of summary.low.slice(0,30))content.append(el('p',`${x.name} · ${x.sku||'sin SKU'} · ${x.stock} unidades. Revisar reposición.`));for(const x of summary.issues.slice(0,30))content.append(el('p',`${x.name} · Revisar precio o stock inválido.`));if(summary.low.length>30||summary.issues.length>30)content.append(el('p','Se muestran hasta 30 alertas de cada tipo; los conteos son completos para la consulta.'));
   content.append(el('h3','Configuración del servidor'));const c=p.configuration;for(const [label,v] of [['Escrituras de inventario',c.writes],['Tienda web',c.web],['Chat local de tienda',c.web_chat],['WhatsApp',c.whatsapp],['Variables Meta presentes (no verifica credenciales)',c.meta_credentials_present]])content.append(el('p',label+': '+(v===true?'Habilitado':v===false?'En pausa / incompleto':'No verificado')));content.append(el('p','Gemini: '+(c.external_ai==='configured_not_verified'?'Configurado; respuesta real aún no verificada':'En pausa')+'. Pepe: vínculo no verificado. Las banderas no certifican conectividad ni costos.'));
  }catch(e){if(g===generation&&d.open&&actor()===currentActor)status.textContent='No verificado: '+e.message;}}
  d.append(head,button('Actualizar datos',load),status,content);if(!d.open)d.showModal();load();
 };
 setInterval(()=>{if(workspace?.open&&(!active()||actor()!==workspaceActor))workspace.close();},500);
 let last=0;function log(kind,e){if(!active()||Date.now()-last<30000)return;last=Date.now();const name=String(e.filename||'').split('/').pop().split('?')[0].replace('.js','');call('diagnostics',{kind,component:['app','sales','products','clients'].includes(name)?name:'unknown'}).catch(()=>{});}window.addEventListener('error',e=>log('js_error',e));window.addEventListener('unhandledrejection',e=>log('unhandled_rejection',e));
})();

/* Centro inteligente V12.1 — navegación única; no activa proveedores ni facturación. */
window.renderIntelligentHubV121 = function () {
  if (!window.isAdmin?.()) return;
  const main = document.getElementById('mainArea');
  if (!main) return;
  const online = !!window.AppState?.session?.onlineUserId && !window.AppState.session.sessionDegraded && !window.AppState.session.pendingApproval;
  const localOnly = window.NATURA_ONLINE_CONFIG?.agentGeminiIntentEnabled !== true;
  main.innerHTML = `<section class="nv121HubHero"><span class="nv121Overline">CENTRO DE CONTROL</span><h1>Natura Inteligente · Pepe</h1><p>Consulta las áreas del negocio, prepara operaciones y revisa sus fuentes antes de decidir.</p><span class="nv121State">${localOnly ? 'Motor local · Sin API externa' : 'Proveedor externo habilitado en configuración'}</span><button type="button" class="btn outline block" id="nv1322Health" ${online?'':'disabled'}>Estado del motor</button><button type="button" class="btn outline block" id="nv134ProbeGemini" ${online&&!localOnly?'':'disabled'}>Probar respuesta real de Gemini</button><p id="nv1322HealthStatus" role="status"></p><button type="button" class="btn block" id="nv134DirectorOpen" ${online?'':'disabled'}>Abrir dirección inteligente</button></section>
    <section class="nv121HubSection"><div class="nv121HubCard"><div class="nv121HubIcon">✦</div><div><h3>Equipo inteligente</h3><p>Ocho especialistas, prioridades y seguimiento en un solo lugar.</p></div><button type="button" class="btn block" id="nv13OpenAgents" ${online?'':'disabled'}>Abrir equipo inteligente</button></div></section><section class="nv121HubSection"><div class="nv121SectionHead"><h2>Supervisar</h2><span>Datos del servidor</span></div><div class="nv121HubCard"><div class="nv121HubIcon">◉</div><div><h3>Radar empresarial</h3><p>Alertas de inventario, pedidos pendientes, eventos técnicos y consultas por nombre o SKU.</p></div><button type="button" class="btn block" id="nv122OpenRadar" ${online?'':'disabled'}>Abrir radar</button></div><div class="nv121HubCard"><div class="nv121HubIcon">✓</div><div><h3>Supervisor tecnológico</h3><p>Errores observados, navegación y propuestas de revisión. Registro local sin envío de datos.</p></div><button type="button" class="btn outline block" id="nv124OpenSupervisor">Abrir diagnóstico</button></div></section><section class="nv121HubSection"><div class="nv121SectionHead"><h2>Operar</h2><span>Con confirmación</span></div><div class="nv121HubCard"><div class="nv121HubIcon">✦</div><div><h3>Asistente operativo</h3><p>Cambiar precio público o ingresar stock. Revisa el valor antes de guardar.</p></div><button type="button" class="btn block" id="nv121OpenCommand" ${online?'':'disabled'}>Preparar una orden</button>${online?'':'<small>Necesitas una sesión administrativa en línea.</small>'}</div>
    <div class="nv121HubCard"><div class="nv121HubIcon">↗</div><div><h3>Asistente de análisis</h3><p>Consulta ventas, clientes, inventario y recomendaciones del centro administrativo.</p></div><button type="button" class="btn outline block" id="nv121OpenAnalysis">Abrir asistente</button><button type="button" class="btn outline block" id="nv133OpenFinance">Gráficos financieros</button></div></section>
    <section class="nv121HubSection"><div class="nv121SectionHead"><h2>Canales comerciales</h2></div><div class="nv121HubCard"><div class="nv121HubIcon">◎</div><div><h3>Web y WhatsApp Business</h3><p>Pedidos y conversaciones en una bandeja compartida. La conexión de Meta y el despliegue web requieren configuración.</p></div><button type="button" class="btn outline block" id="nv121OpenInbox" ${online?'':'disabled'}>Bandeja y auditoría</button><button type="button" class="btn block" id="nv123OpenCommercial" ${online?'':'disabled'}>Gestionar pedidos web y WhatsApp</button></div></section>
    <section class="nv121HubSection"><div class="nv121SectionHead"><h2>Integraciones</h2><span>Configuración segura</span></div><div class="nv121ConnectorList">
      <details><summary><strong>Motor local</strong><span>Incluido</span></summary><p>Consultas y órdenes de precio y stock con aprobación vinculada al borrador del servidor.</p></details>
      <details><summary><strong>Gemini · OpenAI · Claude</strong><span>${localOnly?'En pausa':'Verificar servidor'}</span></summary><p>Gemini interpreta consultas generales autorizadas; el motor propio lee Supabase. Los otros adaptadores permanecen conservados. No se activan ni facturan desde esta pantalla. La configuración de proveedor y secretos corresponde al servidor.</p></details>
      <details><summary><strong>Pepe</strong><span>Por vincular</span></summary><p>Acceso futuro por navegador autorizado o conectores compatibles. El contrato inicial se conserva; no hay conexión personal verificada.</p></details>
      <details><summary><strong>WhatsApp y tienda web</strong><span>Por verificar</span></summary><p>Los módulos de integración se conservan. No se confirma que estén conectados a cuentas reales.</p></details>
    </div></section>`;
  main.querySelector('#nv1322Health').onclick=async()=>{const b=main.querySelector('#nv1322Health'),t=main.querySelector('#nv1322HealthStatus');b.disabled=true;t.textContent='Verificando…';try{const r=await window.nv1322AgentHealth();if(t.isConnected)t.textContent='Motor local: '+(r.local===true?'disponible':'sin verificar')+' · Aprobación: '+(r.approval===true?'preparada':'sin verificar')+' · Cambios: '+(r.writes===true?'habilitados':'en pausa')+' · Gemini: '+(r.gemini_configured===true?'configurado, sin prueba externa':'en pausa o sin configurar');}catch(_){if(t.isConnected)t.textContent='No pude verificar el agente del servidor.';}finally{if(b.isConnected)b.disabled=false;}};
  main.querySelector('#nv134ProbeGemini').onclick=async()=>{const b=main.querySelector('#nv134ProbeGemini'),t=main.querySelector('#nv1322HealthStatus'),owner=String(window.AppState?.session?.onlineUserId||'');const valid=()=>!!owner&&String(window.AppState?.session?.onlineUserId||'')===owner&&window.isAdmin?.()===true&&window.requireAuth?.()&&!window.AppState?.session?.pendingApproval&&!window.AppState?.session?.sessionDegraded;if(!valid()||!confirm('Probar Gemini con una pregunta ficticia. Usa una consulta de la cuota configurada, sin enviar datos del negocio. ¿Continuar?'))return;b.disabled=true;t.textContent='Probando respuesta real…';try{const r=await window.nv134ProbeGemini();if(t.isConnected&&valid()){const labels={verified:'Gemini respondió correctamente a una prueba real.',not_configured:'Gemini está desactivado o no configurado.',not_authorized:'Gemini no está permitido en esta configuración.',quota_or_unavailable:'Cuota agotada o control de cuota no disponible.',unexpected_intent:'Gemini respondió con una intención inesperada.',not_verified:'No se pudo verificar la respuesta de Gemini.'};t.textContent=labels[r.gemini]||'Resultado no verificable.';}}catch(_){if(t.isConnected&&valid())t.textContent='No se pudo completar la prueba.';}finally{if(b.isConnected&&valid())b.disabled=false;}};
  main.querySelector('#nv134DirectorOpen').onclick=()=>window.NV134Director?.open();
  main.querySelector('#nv13OpenAgents').onclick = () => window.nv13OpenAgents?.();
  main.querySelector('#nv124OpenSupervisor').onclick = () => window.nv124OpenSupervisor?.();
  main.querySelector('#nv122OpenRadar').onclick = () => window.nv122OpenWorkspace?.();
  main.querySelector('#nv121OpenCommand').onclick = () => window.nv12OpenCommand?.();
  main.querySelector('#nv121OpenAnalysis').onclick = () => window.navigateTo?.('asistente-ia');
  main.querySelector('#nv133OpenFinance').onclick = () => window.NV133Finance?.open();
  main.querySelector('#nv123OpenCommercial').onclick = () => window.nv123OpenCommercial?.();
  main.querySelector('#nv121OpenInbox').onclick = () => window.nv12OpenAgentCenter?.();
};
