/* clients.js — Directorio de clientes: nombre, teléfono, grupo de precio asignado, historial. */

let _clientSearch = '';


async function confirmDeleteClient(id) {
  const c = AppState.clients.find(x => x.id === id);
  if (!c) return;
  if (confirmDialog(`¿Eliminar a "${c.name}" del directorio? El historial de ventas ya registrado se conserva.`)) {
    try {
      await DB.delete('clients', id);
      AppState.clients = AppState.clients.filter(x => x.id !== id);
      renderClients();
      showToast('Cliente eliminado de Supabase');
    } catch (err) {
      showToast(err.message || 'No se pudo eliminar el cliente.', 'error');
    }
  }
}

function openClientHistory(id) {
  const c = AppState.clients.find(x => x.id === id);
  if (!c) return;
  const purchases = AppState.sales.filter(s => s.clientId === id).slice().reverse();

  const html = `
    <h2>Historial — ${escapeHtml(c.name)} <span class="x" id="closeSheet">✕</span></h2>
    ${purchases.length === 0 ? `<div class="empty"><span class="ic">📭</span><h3>Sin compras aún</h3></div>` :
      purchases.map(s => {
        const items = s.items || [];
        const summary = items.length === 1 ? items[0].productName : `${items[0] ? items[0].productName : ''} +${items.length - 1} más`;
        const totalUnits = items.reduce((sum, it) => sum + it.qty, 0);
        return `
        <div class="histitem histitem-clickable" data-saleid="${s.id}">
          <div class="l">
            <div class="pname">${escapeHtml(summary)}</div>
            <div class="meta">${s.type === 'unit' ? 'Unitaria' : 'Por mayor'} · ${totalUnits} unid. · ${fmtDate(s.date)}</div>
          </div>
          <div class="r">
            <div>+${fmtMoney(s.total)}</div>
            <div class="histReceiptHint">🧾 Ver recibo</div>
          </div>
        </div>
      `;
      }).join('')}
    <div class="actions">
      <button class="btn block" id="closeSheet2">Cerrar</button>
    </div>
  `;
  openSheet(html, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    $('#closeSheet2', overlay).addEventListener('click', close);
    $all('.histitem-clickable', overlay).forEach(el => el.addEventListener('click', () => {
      const sale = AppState.sales.find(s => s.id === el.dataset.saleid);
      if (sale) openReceiptPreview(sale);
    }));
  });
}


/* Busca o crea un cliente rápido desde el flujo de venta, sin salir de la pantalla. */


window.renderClients = renderClients;
window.openClientForm = openClientForm;
window.findOrCreateClientQuick = findOrCreateClientQuick;

/* ===== NATURA VIDA V7.2.3 — Clientes saneados, mayoristas ligeros y WhatsApp ===== */
function onlyDigitsV723(value) {
  return String(value || '').replace(/\D+/g, '');
}
function normalizePhoneV723(value) {
  let d = onlyDigitsV723(value);
  if (d.startsWith('591')) d = d.slice(3);
  if (d.startsWith('0') && d.length > 8) d = d.replace(/^0+/, '');
  return d.slice(-8);
}
function whatsappInternationalPhoneV131(value) {
  const raw = String(value || '').trim(), digits = onlyDigitsV723(raw);
  if (/^00/.test(raw)) return /^00[1-9]\d{7,14}$/.test(digits) ? digits.slice(2) : '';
  if (/^\+/.test(raw) || /^591\d{7,8}$/.test(digits)) return /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
  return /^[1-9]\d{6,7}$/.test(digits) ? '591' + digits : '';
}
function whatsappUrlV723(phone, message = '') {
  const d = whatsappInternationalPhoneV131(phone);
  return d ? `https://wa.me/${d}${message ? '?text=' + encodeURIComponent(message) : ''}` : '';
}
function whatsappIntentV725(phone, message = '', business = false) {
  const d = whatsappInternationalPhoneV131(phone);
  if (!d) return '';
  const pkg = business ? 'com.whatsapp.w4b' : 'com.whatsapp';
  const fallback = encodeURIComponent(`https://play.google.com/store/apps/details?id=${pkg}`);
  return `intent://send?phone=${d}${message ? '&text=' + encodeURIComponent(message) : ''}#Intent;scheme=whatsapp;package=${pkg};S.browser_fallback_url=${fallback};end`;
}
function openWhatsAppV723(phone, name = '') {
  const msg = name ? `Hola ${name}, le escribo de Natura Vida Bolivia.` : 'Hola, le escribo de Natura Vida Bolivia.';
  const url = whatsappUrlV723(phone, msg);
  if (!url) return showToast('Ingresa un número válido para abrir WhatsApp.', 'error');
  if (document.querySelector('#nvWhatsAppChoiceV131')) return;
  const android = /Android/i.test(navigator.userAgent);
  const dialog = document.createElement('dialog'), origin=document.activeElement;
  dialog.id='nvWhatsAppChoiceV131';
  dialog.className='nvWhatsAppChoiceV131';
  dialog.setAttribute('aria-labelledby','nvWhatsAppTitleV131');
  dialog.innerHTML=`<div class="nvWhatsAppHeadV131"><h2 id="nvWhatsAppTitleV131">Abrir conversación</h2><button type="button" aria-label="Cerrar">✕</button></div>
    ${android?`<a href="${escapeHtml(whatsappIntentV725(phone,msg))}">${whatsappButtonLabelV725()} WhatsApp</a>
    <a href="${escapeHtml(whatsappIntentV725(phone,msg,true))}">${whatsappButtonLabelV725()} WhatsApp Business</a>`:''}
    <a class="nvWhatsAppWebV131" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Continuar en el navegador</a>`;
  dialog.addEventListener('close',()=>{dialog.remove();if(origin?.isConnected)origin.focus();},{once:true});
  dialog.querySelector('button').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click', e=>{if(e.target===dialog)dialog.close();});
  document.body.append(dialog);
  dialog.showModal();
}
function whatsappButtonLabelV725(){ return '<svg class="waSvgV730" viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3a12.7 12.7 0 0 0-11 19l-1.7 6.2 6.4-1.7A12.8 12.8 0 1 0 16 3Zm0 23.2c-2.1 0-4.1-.6-5.8-1.6l-.4-.2-3.8 1 1-3.7-.3-.4a10.5 10.5 0 1 1 9.3 4.9Zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.8.2-.8 1-1 1.2-.4.2-.7.1a8.5 8.5 0 0 1-2.5-1.6 9.4 9.4 0 0 1-1.7-2.1c-.2-.3 0-.5.1-.7l.5-.6.3-.6c.1-.2 0-.5 0-.7s-.8-2-1.1-2.7c-.3-.7-.6-.6-.8-.6h-.7c-.2 0-.6.1-.9.4-.3.3-1.2 1.2-1.2 2.9s1.2 3.3 1.4 3.5c.2.2 2.4 3.7 5.8 5.2.8.3 1.4.5 1.9.7.8.3 1.6.2 2.2.1.7-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.4-.3-.7-.5Z"/></svg>'; }
function customerTypeForSaleV723(saleType) {
  if (['market', 'reseller_wholesale', 'wholesale', 'representative_transfer'].includes(String(saleType || ''))) return 'wholesale';
  if (['unit', 'reseller_unit'].includes(String(saleType || ''))) return 'unit';
  return 'unclassified';
}
function customerTypeLabelV723(type) {
  return ({ unit: 'Unitario', wholesale: 'Mayorista', mixed: 'Mixto', unclassified: 'Sin clasificar' })[type || 'unclassified'] || 'Sin clasificar';
}
function clientWholesaleMarkV131(client){
  return client.customerType==='wholesale'?'<em class="nv131ClientWholesaleMark" title="Mayorista" role="img" aria-label="Mayorista">M</em>':'';
}
function customerTypeClassV723(type) {
  return ({ unit: 'unit', wholesale: 'wholesale', mixed: 'mixed', unclassified: 'unclassified' })[type || 'unclassified'] || 'unclassified';
}
function clientTypeMatchesV723(client, preferred, showAll = false) {
  if (showAll || !preferred) return true;
  const t = client.customerType || client.type || 'unclassified';
  if (t === 'mixed' || t === 'unclassified') return true;
  return t === preferred;
}
function clientSearchTextV723(client) {
  return normalizeSearch([client.name, client.phone, client.businessName, client.city, client.address].filter(Boolean).join(' '));
}
function clientSalesV723(clientOrId) {
  const id = typeof clientOrId === 'string' ? clientOrId : clientOrId && clientOrId.id;
  const c = typeof clientOrId === 'object' ? clientOrId : AppState.clients.find(x => x.id === id);
  const name = c ? normalizeSearch(c.name) : '';
  if(!id)return [];
  const sameName=(AppState.clients||[]).filter(x=>name&&normalizeSearch(x.name)===name);
  return (AppState.sales || []).filter(s => {
    const linked=String(s.clientId??s.client_id??'').trim();
    if(linked)return linked===String(id);
    if(!name||normalizeSearch(s.clientName)!==name)return false;
    const salePhone=normalizePhoneV723(s.clientPhone||'');
    const candidates=salePhone?sameName.filter(x=>normalizePhoneV723(x.phone||'')===salePhone):sameName;
    return candidates.length===1&&String(candidates[0].id)===String(id);
  });
}
function commercialStatusV723(client) {
  const sales = clientSalesV723(client).filter(s => !s.deletedAt);
  if (!sales.length) return { label: 'Nuevo', cls: 'blue' };
  const now = Date.now();
  const last = Math.max(...sales.map(s => Number(s.date || s.createdAt || 0)).filter(Boolean));
  const days = last ? Math.floor((now - last) / 86400000) : 999;
  const total = sales.reduce((sum, s) => sum + Number(s.total || 0), 0);
  if (days > 90) return { label: 'Inactivo', cls: 'gray' };
  if (sales.length >= 5 || total >= 2000) return { label: 'Consolidado', cls: 'green' };
  if (sales.length >= 2) return { label: 'Recurrente', cls: 'yellow' };
  return { label: 'En seguimiento', cls: 'orange' };
}
function betterClientNameV723(a, b) {
  const an = String(a || '').trim();
  const bn = String(b || '').trim();
  if (!an) return bn;
  if (!bn) return an;
  return bn.length > an.length ? bn : an;
}
function mergeTextV723(a, b) {
  return String(a || '').trim() || String(b || '').trim();
}
function buildClientRecordV723(base = {}, data = {}) {
  const phone = normalizePhoneV723(data.phone ?? base.phone);
  const customerType = data.customerType || base.customerType || data.type || base.type || 'unclassified';
  return Object.assign({}, base, data, {
    id: base.id || data.id || uid('cli'),
    name: String(data.name ?? base.name ?? '').trim(),
    phone,
    customerType,
    businessName: String(data.businessName ?? base.businessName ?? '').trim(),
    city: String(data.city ?? base.city ?? '').trim(),
    address: String(data.address ?? base.address ?? '').trim(),
    latitude: data.latitude ?? base.latitude ?? '',
    longitude: data.longitude ?? base.longitude ?? '',
    locationLabel: String(data.locationLabel ?? base.locationLabel ?? base.location ?? '').trim(),
    storePhoto: data.storePhoto || base.storePhoto || '',
    notes: String(data.notes ?? base.notes ?? '').trim(),
    aliases: Array.from(new Set([...(base.aliases || []), ...(data.aliases || [])].filter(Boolean))),
    createdAt: base.createdAt || data.createdAt || Date.now(),
    updatedAt: Date.now()
  });
}

function clientPinPointV131(lat,lng) {
  if(lat==null||lng==null||String(lat).trim()===''||String(lng).trim()==='')return null;
  const latitude=Number(lat),longitude=Number(lng);
  return Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180
    ? {latitude:Number(latitude.toFixed(6)),longitude:Number(longitude.toFixed(6))} : null;
}

function clientKnownAddressV131(client={}) {
  return [client?.address,client?.locationLabel,client?.location]
    .map(value=>String(value??'').trim())
    .find(text=>text&&!/^(?:gps(?: capturado| registrado)?|ubicaci[oó]n capturada|punto de mapa|coordenadas)\s*[:·-]\s*[+-]?\d|^[+-]?\d{1,3}(?:\.\d+)?\s*[,;]\s*[+-]?\d{1,3}(?:\.\d+)?\s*$/i.test(text))||'';
}
window.clientKnownAddressV131=clientKnownAddressV131;

function openCustomerPinV131({client=null,name='',phone='',onSaved}={}) {
  const customer=String(client?.name||name||'').trim();
  if(!customer)return showToast('Escribe primero el nombre del cliente.','error');
  const originalPoint=clientPinPointV131(client?.latitude,client?.longitude);
  let point=originalPoint,map=null,marker=null,busy=false,record=null;
  const action=client?'Guardar ubicación':'Crear ficha y guardar ubicación';
  openSheet(`<h2>Ubicación del cliente <button type="button" class="x" id="nvPinClose" aria-label="Cerrar">×</button></h2>
    <p><strong>${escapeHtml(customer)}</strong> · Opcional</p>
    <div class="actions"><button type="button" class="btn outline" id="nvPinGps">Usar mi GPS</button><button type="button" class="btn outline" id="nvPinMapToggle">Abrir mapa</button></div>
    <div class="hidden" id="nvPinMap" aria-label="Mapa para elegir la ubicación" style="height:245px;margin-top:8px;border-radius:12px;z-index:0"></div>
    <div class="field"><label for="nvPinLabel">Dirección o referencia (opcional)</label><input id="nvPinLabel" maxlength="240" value="${escapeHtml(clientKnownAddressV131(client))}" placeholder="Calle, zona o referencia" aria-describedby="nvPinAddressHelp"><small id="nvPinAddressHelp">El GPS guarda el punto. Escribe la calle, zona o referencia que puedas confirmar en el mapa.</small><small id="nvPinStreetStatus" class="muted" role="status"></small></div>
    <div id="nvPinPoint" class="muted" aria-live="polite"></div><p id="nvPinStatus" class="muted" role="status"></p>
    <button class="btn block" id="nvPinSave" type="button">${action}</button>`,(root,close)=>{
    const find=id=>root.querySelector('#'+id),status=find('nvPinStatus'),save=find('nvPinSave'),label=find('nvPinLabel'),mapBox=find('nvPinMap');
    const streetStatus=find('nvPinStreetStatus');
    let lookupId=0,suggestion='',typed=false;
    label.addEventListener('input',()=>{typed=true;suggestion='';lookupId++;streetStatus.textContent='';});
    function suggestReference(){
      const request=++lookupId;
      if(!point||busy||typed||label.value.trim()||typeof window.nvSuggestPinReferenceV131!=='function')return;
      streetStatus.textContent='Buscando una referencia cercana…';
      const {latitude,longitude}=point;
      window.nvSuggestPinReferenceV131(latitude,longitude).then(found=>{
        if(!root.isConnected||busy||lookupId!==request||typed||label.value.trim())return;
        if(!found){streetStatus.textContent='No encontré una referencia confirmable para este punto.';return;}
        suggestion=found.label.slice(0,240);label.value=suggestion;
        streetStatus.textContent='Sugerencia aproximada de OpenStreetMap. Revísala antes de guardar.';
      }).catch(()=>{
        if(root.isConnected&&!busy&&lookupId===request)streetStatus.textContent='No pude consultar las referencias. Puedes escribirla a mano.';
      });
    }
    const finish=()=>{lookupId++;map?.remove();close();};
    find('nvPinClose').onclick=()=>{if(!busy)finish();};
    root.addEventListener('click',event=>{if(event.target===root)map?.remove();});
    function update(next,center=false) {
      const previous=point;
      point=clientPinPointV131(next?.latitude,next?.longitude);
      if(previous?.latitude!==point?.latitude||previous?.longitude!==point?.longitude){
        if(suggestion&&label.value===suggestion){label.value='';suggestion='';}
        streetStatus.textContent='';
      }
      find('nvPinPoint').textContent=point?`${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`:'Sin punto seleccionado.';
      save.disabled=!point||busy;
      if(map&&point){
        const pair=[point.latitude,point.longitude];
        if(!marker){
          marker=window.L.marker(pair,{draggable:true}).addTo(map);
          marker.on('dragend',()=>{const p=marker.getLatLng();update({latitude:p.lat,longitude:p.lng});});
        }else marker.setLatLng(pair);
        if(center)map.setView(pair,17);
      }
      suggestReference();
    }
    update(point);
    find('nvPinGps').onclick=()=>{
      const button=find('nvPinGps');
      if(!navigator.geolocation){status.textContent='GPS no disponible. Puedes marcar un punto en el mapa.';return;}
      button.disabled=true;status.textContent='Buscando tu ubicación…';
      navigator.geolocation.getCurrentPosition(result=>{
        if(!root.isConnected)return;button.disabled=false;
        const p=clientPinPointV131(result.coords.latitude,result.coords.longitude);
        if(!p){status.textContent='El GPS no devolvió un punto válido.';return;}
        update(p,true);status.textContent=`Ubicación detectada (precisión aproximada: ${Math.round(result.coords.accuracy)} m). Revisa antes de guardar.`;
      },error=>{
        if(!root.isConnected)return;button.disabled=false;
        status.textContent=error.code===1?'No se concedió permiso de ubicación. Puedes marcar el punto manualmente.':'No se encontró tu ubicación. Puedes marcar el punto manualmente.';
      },{enableHighAccuracy:true,timeout:12000,maximumAge:0});
    };
    find('nvPinMapToggle').onclick=async()=>{
      const button=find('nvPinMapToggle');button.disabled=true;
      try{
        if(!window.L)await window.ensureLeafletV9?.();
        if(!root.isConnected||map)return;
        if(!window.L)throw Error('Mapa no cargado');
        mapBox.classList.remove('hidden');
        map=window.L.map(mapBox).setView(point?[point.latitude,point.longitude]:[-17.7833,-63.1821],point?17:12);
        window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
        map.on('click',e=>update({latitude:e.latlng.lat,longitude:e.latlng.lng}));
        update(point);status.textContent='Toca el mapa o mueve el pin para corregir el punto.';
      }catch{status.textContent='No se pudo cargar el mapa. Puedes usar el GPS sin abrirlo.';button.disabled=false;}
    };
    save.onclick=async()=>{
      if(!point||busy)return;
      busy=true;save.disabled=true;
      try{
        const address=label.value.trim().slice(0,240);
        record=buildClientRecordV723(record||client||{},{...point,address,locationLabel:address,...(!client?{name:customer,phone,customerType:'wholesale'}:{})});
        const saved=await saveClientV723(record);
        finish();showToast('Ubicación guardada en la ficha del cliente.');onSaved?.(saved);
      }catch{status.textContent='No se pudo guardar. Reintenta sin cerrar la ficha.';}
      finally{busy=false;save.disabled=false;}
    };
  });
}
window.openCustomerPinV131=openCustomerPinV131;

async function saveClientV723(record) {
  await DB.put('clients', record);
  const idx = AppState.clients.findIndex(c => c.id === record.id);
  if (idx >= 0) AppState.clients[idx] = record; else AppState.clients.push(record);
  return record;
}

function clientCardHtmlV723(c) {
  const purchases = clientSalesV723(c);
  const status = commercialStatusV723(c);
  const type = c.customerType || 'unclassified';
  const photo = c.storePhoto ? `<img src="${escapeHtml(c.storePhoto)}" loading="lazy" decoding="async" alt="">` : `<span>${type === 'wholesale' ? '🏪' : '👤'}</span>`;
  return `<div class="card clientCardV723" data-id="${c.id}" data-search="${escapeHtml([c.name,c.phone,c.businessName,c.city,c.address].filter(Boolean).join(' '))}">
    <div class="clientPhotoV723">${photo}</div>
    <div class="clientMainV723">
      <div class="clientTopV723"><div class="name">${escapeHtml(c.name || 'Sin nombre')}${clientWholesaleMarkV131(c)}</div><span class="typePillV723 ${customerTypeClassV723(type)}">${customerTypeLabelV723(type)}</span></div>
      ${c.businessName && c.businessName !== c.name ? `<div class="costline">🏪 ${escapeHtml(c.businessName)}</div>` : ''}
      <div class="costline">📞 ${escapeHtml(c.phone || 'sin teléfono')} ${c.phone ? `<button class="waMiniV723 waIconOnlyV725" data-wa="${c.id}" title="Abrir WhatsApp" aria-label="Abrir WhatsApp" aria-haspopup="dialog">${whatsappButtonLabelV725()}</button>` : ''}</div>
      <div class="costline">🛒 ${purchases.length} compra(s) · <span class="trust ${status.cls}">${status.label}</span>${(c.priceGroupId || Number(c.customDiscountPercent||0)>0) ? ` · <span class="priceBadge group" title="${escapeHtml(window.clientBenefitLabelV730 ? clientBenefitLabelV730(c) : 'Beneficio comercial')}">Beneficio</span>` : ''}</div>
      ${c.city || c.address ? `<div class="costline">📍 ${escapeHtml([c.city, c.address].filter(Boolean).join(' · '))}</div>` : ''}
    </div>
    <div class="cardactions">
      <button class="accountClientBtnV820" data-id="${c.id}">💳 Estado de cuenta</button>
      <button class="histClientBtn" data-id="${c.id}">📜 Historial</button>
      <button class="quoteClientBtnV725" data-id="${c.id}">💬 Precios</button>
      <button class="benefitClientBtnV725" data-id="${c.id}">🎁 Beneficio</button>
      ${['wholesale','mixed'].includes(c.customerType) ? `<button type="button" class="nvPinClientCard" data-id="${escapeHtml(c.id)}" aria-label="Ubicación del cliente" title="Ubicación del cliente">📍</button>` : ''}
      <button class="editClientBtn" data-id="${c.id}">✏️ Editar</button>
      <button class="danger delClientBtn" data-id="${c.id}">🗑️</button>
    </div>
  </div>`;
}

function renderClients() {
  $('#fabAdd').classList.remove('hidden');
  $('#fabAdd').onclick = () => openClientForm(null);
  const main = $('#mainArea');
  const duplicates = findClientDuplicateGroupsV723();
  main.innerHTML = `
    <section class="v7PageHead"><span class="v7Eyebrow">Directorio comercial</span><h1>Clientes</h1><p>Clientes unitarios y mayoristas con WhatsApp, estado automático e historial.</p></section>
    <div class="toolrow clientToolbarV723"><input type="text" id="searchInput" placeholder="Buscar cliente, teléfono o tienda..." value="${escapeHtml(_clientSearch)}"><button class="btn outline" id="cleanClientsV723">Saneamiento${duplicates.length ? ` (${duplicates.length})` : ''}</button></div>
    ${AppState.clients.length === 0 ? `<div class="empty"><span class="ic">👤</span><h3>Aún no hay clientes</h3><p>Se agregan automáticamente al registrar una venta, o créalos aquí.</p></div>` : `<div class="clientListV723">${AppState.clients.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''))).map(clientCardHtmlV723).join('')}</div>`}
  `;
  bindStableSearch('#searchInput', '#mainArea .clientCardV723', value => { _clientSearch = value; });
  $('#cleanClientsV723')?.addEventListener('click', openClientCleanupV723);
  $all('.nvPinClientCard').forEach(b=>b.addEventListener('click',()=>{const c=AppState.clients.find(x=>x.id===b.dataset.id);if(c)openCustomerPinV131({client:c});}));
  $all('.editClientBtn').forEach(b => b.addEventListener('click', () => openClientForm(b.dataset.id)));
  $all('.delClientBtn').forEach(b => b.addEventListener('click', () => confirmDeleteClient(b.dataset.id)));
  $all('.histClientBtn').forEach(b => b.addEventListener('click', () => openClientHistory(b.dataset.id)));
  $all('.accountClientBtnV820').forEach(b => b.addEventListener('click', () => window.openClientAccountV820 ? openClientAccountV820(b.dataset.id) : openClientHistory(b.dataset.id)));
  $all('.waMiniV723').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const c = AppState.clients.find(x => x.id === b.dataset.wa); if (c) openWhatsAppV723(c.phone, c.name); }));
  $all('.quoteClientBtnV725').forEach(b => b.addEventListener('click', () => { const c=AppState.clients.find(x=>x.id===b.dataset.id); if(c && window.openQuoteForm) openQuoteForm({client:c, priceGroupId:c.priceGroupId||''}); }));
  $all('.benefitClientBtnV725').forEach(b => b.addEventListener('click', () => openClientBenefitV725(b.dataset.id)));
}

function patchClientsRealtimeV9(context = {}) {
  if (AppState.currentTab !== 'clientes') return false;
  const list = document.querySelector('#mainArea .clientListV723');
  if (!list || !context?.payload) return false;
  const eventType = String(context.payload.eventType || context.payload.event || '').toUpperCase();
  const row = context.payload.new && Object.keys(context.payload.new).length ? context.payload.new : context.payload.old;
  const id = String(row?.id || '');
  if (!id) return false;
  const existing = list.querySelector(`.clientCardV723[data-id="${CSS.escape(id)}"]`);
  if (eventType === 'DELETE') {
    existing?.remove();
    return true;
  }
  const client = (AppState.clients || []).find(item => String(item.id) === id);
  if (!client) return false;
  const holder = document.createElement('div');
  holder.innerHTML = clientCardHtmlV723(client);
  const card = holder.firstElementChild;
  if (!card) return false;
  if (existing) existing.replaceWith(card);
  else list.appendChild(card);
  if (_clientSearch) {
    const needle = normalizeSearch(_clientSearch);
    card.style.display = normalizeSearch(card.dataset.search || '').includes(needle) ? '' : 'none';
  }
  // Conecta sólo los botones de la tarjeta nueva,
  // sin reconstruir el listado ni perder scroll/búsqueda.
  card.querySelector('.nvPinClientCard')?.addEventListener('click',()=>{const c=AppState.clients.find(x=>String(x.id)===id);if(c)openCustomerPinV131({client:c});});
  card.querySelector('.editClientBtn')?.addEventListener('click', () => openClientForm(id));
  card.querySelector('.delClientBtn')?.addEventListener('click', () => confirmDeleteClient(id));
  card.querySelector('.histClientBtn')?.addEventListener('click', () => openClientHistory(id));
  card.querySelector('.accountClientBtnV820')?.addEventListener('click', () => window.openClientAccountV820 ? openClientAccountV820(id) : openClientHistory(id));
  card.querySelector('.waMiniV723')?.addEventListener('click', e => { e.stopPropagation(); const item=AppState.clients.find(x=>String(x.id)===id); if(item) openWhatsAppV723(item.phone,item.name); });
  card.querySelector('.quoteClientBtnV725')?.addEventListener('click', () => { const item=AppState.clients.find(x=>String(x.id)===id); if(item && window.openQuoteForm) openQuoteForm({client:item,priceGroupId:item.priceGroupId||''}); });
  card.querySelector('.benefitClientBtnV725')?.addEventListener('click', () => openClientBenefitV725(id));
  return true;
}

window.patchClientsRealtimeV9 = patchClientsRealtimeV9;

function clientEditDistanceV802(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a.length) return b.length; if (!b.length) return a.length;
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0]; previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = old;
    }
  }
  return previous[b.length];
}

function normalizeClientMatchV802(value) {
  return normalizeSearch(value || '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function clientSimilarityScoreV802(query, client) {
  const q = normalizeClientMatchV802(query || '');
  const names = [client?.name, client?.businessName, ...(client?.aliases || [])].filter(Boolean).map(normalizeClientMatchV802);
  if (!q || !names.length) return 0;
  let best = 0;
  for (const name of names) {
    if (!name) continue;
    if (q === name) best = Math.max(best, 100);
    else if (name.startsWith(q) || q.startsWith(name)) best = Math.max(best, 94);
    else if (name.includes(q) || q.includes(name)) best = Math.max(best, 86);
    const qTokens = q.split(' ').filter(Boolean); const nTokens = name.split(' ').filter(Boolean);
    const overlap = qTokens.filter(token => nTokens.some(n => n.startsWith(token) || token.startsWith(n))).length;
    if (overlap > 0 && qTokens.length) best = Math.max(best, 58 + Math.round(30 * overlap / qTokens.length));
    const distance = clientEditDistanceV802(q, name);
    const ratio = 1 - distance / Math.max(q.length, name.length, 1);
    best = Math.max(best, Math.round(ratio * 82));
  }
  return Math.max(0, Math.min(100, best));
}

function clientSuggestionsV802(query, options = {}) {
  const q = String(query || '').trim();
  const phone = normalizePhoneV723(q);
  if (normalizeSearch(q).length < 2 && phone.length < 3) return [];
  const preferred = options.preferredType || '';
  return (AppState.clients || [])
    .filter(c => !options.excludeId || c.id !== options.excludeId)
    .map(client => {
      let score = clientSimilarityScoreV802(q, client);
      const clientPhone = normalizePhoneV723(client.phone || '');
      if (phone && clientPhone === phone) score = 110;
      else if (phone.length >= 3 && clientPhone && clientPhone.includes(phone)) score = Math.max(score, 98);
      const extra = normalizeSearch([client.city, client.address, client.locationLabel].join(' '));
      if (extra.includes(normalizeSearch(q))) score = Math.max(score, 70);
      if (preferred && clientTypeMatchesV723(client, preferred, false)) score += 4;
      return { client, score };
    })
    .filter(row => row.score >= 48)
    .sort((a, b) => b.score - a.score || String(a.client.name || '').localeCompare(String(b.client.name || '')))
    .slice(0, Number(options.limit || 6));
}

function findLikelyDuplicateClientV802(name, phone, excludeId = '') {
  const normalizedPhone = normalizePhoneV723(phone || '');
  const candidates = (AppState.clients || []).filter(c => c.id !== excludeId);
  if (normalizedPhone) {
    const exactPhone = candidates.find(c => normalizePhoneV723(c.phone || '') === normalizedPhone);
    if (exactPhone) return { client: exactPhone, score: 110, reason: 'mismo teléfono' };
  }
  const rows = candidates.map(client => ({ client, score: clientSimilarityScoreV802(name, client) })).sort((a, b) => b.score - a.score);
  if (rows[0] && rows[0].score >= 90) return { ...rows[0], reason: 'nombre muy parecido' };
  return null;
}

function clientAutocompleteQueryStateV824(value) {
  const raw = String(value || '').trim();
  const normalized = normalizeClientMatchV802(raw);
  const tokens = normalized.split(' ').filter(token => token.length >= 2);
  const phone = normalizePhoneV723(raw);
  return {
    raw,
    normalized,
    tokens,
    phone,
    enoughToSuggest: normalized.length >= 4 || phone.length >= 4,
    autoExpand: tokens.length >= 2 || phone.length >= 5
  };
}

function bindClientAutocompleteV802(options = {}) {
  const input = options.input; const container = options.container;
  if (!input || !container) return () => {};
  let hideTimer = null;
  let expanded = false;
  let lastValue = '';
  const visibleLimit = Math.max(1, Number(options.visibleLimit || 2));
  const totalLimit = Math.max(visibleLimit, Number(options.limit || 6));
  const hide = () => {
    expanded = false;
    container.classList.add('hidden');
    container.classList.remove('peekV824', 'expandedV824');
    container.innerHTML = '';
  };
  const selectClient = client => {
    if (!client) return;
    const proceed = !options.confirmSelect || !window.confirm || window.confirm(`¿Usar el cliente existente “${client.businessName || client.name || 'Cliente'}”?\n\nEl formulario actual se completará con sus datos.`);
    if (!proceed) return;
    hide();
    if (typeof options.onSelect === 'function') options.onSelect(client);
  };
  const rowHtml = ({ client, score }) => `<article class="clientSuggestionRowV824" data-id="${client.id}">
      <span class="clientSuggestionAvatarV802">${escapeHtml(String(client.name || client.businessName || 'C').trim().charAt(0).toUpperCase())}</span>
      <span class="clientSuggestionTextV824"><strong>${escapeHtml(client.businessName || client.name || 'Cliente')}${clientWholesaleMarkV131(client)}</strong><small>${escapeHtml([client.phone || 'sin teléfono', client.city || client.address || customerTypeLabelV723(client.customerType)].filter(Boolean).join(' · '))}</small></span>
      <span class="clientSuggestionMatchV824">${score >= 100 ? 'Exacto' : score >= 90 ? 'Muy similar' : 'Posible'}</span>
      <button type="button" class="clientSuggestionUseV824" data-use-id="${client.id}">Usar</button>
    </article>`;
  const render = () => {
    const currentValue = input.value;
    if (currentValue !== lastValue) expanded = false;
    lastValue = currentValue;
    if (typeof options.onTyping === 'function') options.onTyping(currentValue);
    const state = clientAutocompleteQueryStateV824(currentValue);
    if (!state.enoughToSuggest) return hide();
    const rows = clientSuggestionsV802(currentValue, { ...options, limit: totalLimit }).filter(row => row.score >= Number(options.minimumScore || 64));
    if (!rows.length) return hide();

    const automatic = state.autoExpand || rows[0]?.score >= 100;
    if (!automatic && !expanded) {
      container.innerHTML = `<button type="button" class="clientSuggestionPeekV824"><span>${rows.length} coincidencia${rows.length === 1 ? '' : 's'} posible${rows.length === 1 ? '' : 's'}</span><small>Ver sin interrumpir el formulario</small></button>`;
      container.classList.remove('hidden', 'expandedV824');
      container.classList.add('peekV824');
      $('.clientSuggestionPeekV824', container)?.addEventListener('mousedown', e => e.preventDefault());
      $('.clientSuggestionPeekV824', container)?.addEventListener('click', () => { expanded = true; render(); });
      return;
    }

    const shown = rows.slice(0, expanded ? totalLimit : visibleLimit);
    container.innerHTML = `<div class="clientSuggestionHeadV824"><span>Clientes parecidos</span><button type="button" class="clientSuggestionHideV824" aria-label="Ocultar coincidencias">Ocultar</button></div>
      <div class="clientSuggestionListV824">${shown.map(rowHtml).join('')}</div>
      <div class="clientSuggestionFooterV824">
        ${rows.length > shown.length ? `<button type="button" class="clientSuggestionMoreV824">Ver ${rows.length - shown.length} más</button>` : ''}
        <button type="button" class="clientCreateNewV824">No es ninguno · seguir escribiendo</button>
      </div>`;
    container.classList.remove('hidden', 'peekV824');
    container.classList.add('expandedV824');
    container.querySelectorAll('button').forEach(button => button.addEventListener('mousedown', e => e.preventDefault()));
    container.querySelectorAll('[data-use-id]').forEach(button => button.addEventListener('click', () => {
      const client = (AppState.clients || []).find(c => String(c.id) === String(button.dataset.useId));
      selectClient(client);
    }));
    $('.clientSuggestionMoreV824', container)?.addEventListener('click', () => { expanded = true; render(); });
    $('.clientSuggestionHideV824', container)?.addEventListener('click', hide);
    $('.clientCreateNewV824', container)?.addEventListener('click', () => { hide(); input.focus(); });
  };
  input.addEventListener('input', render);
  input.addEventListener('focus', () => {
    const state = clientAutocompleteQueryStateV824(input.value);
    if (state.autoExpand) render();
  });
  input.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  input.addEventListener('blur', () => { clearTimeout(hideTimer); hideTimer = setTimeout(hide, 240); });
  return hide;
}

function openClientForm(id, prefill = {}) {
  const c = id ? AppState.clients.find(x => x.id === id) : null;
  const current = buildClientRecordV723(c || {}, prefill || {});
  let photoData = current.storePhoto || '';
  const html = `
    <h2>${c ? 'Editar cliente' : 'Nuevo cliente'} <span class="x" id="closeSheet">✕</span></h2>
    <div class="field"><label>${current.customerType === 'wholesale' ? 'Nombre de tienda / negocio' : 'Nombre del cliente'}</label><div class="clientAutocompleteV802"><div class="clientInputRow"><input type="text" id="f_cname" autocomplete="off" placeholder="Ej: Comercial María" value="${escapeHtml(current.name || '')}"><button type="button" class="miniClientPick hidden" id="clientFormMatchCountV131" aria-controls="clientFormSuggestionsV802" aria-expanded="false"></button></div><div id="clientFormSuggestionsV802" class="clientSuggestionsV802 hidden"></div></div></div>
    <div class="field-row"><div class="field"><label>Celular / WhatsApp</label><div class="clientInputRow"><input type="tel" inputmode="tel" id="f_cphone" autocomplete="off" placeholder="Ej: 71234567" value="${escapeHtml(current.phone || '')}"><button type="button" class="waIconBtnV723" id="f_cwa" aria-label="Abrir WhatsApp" title="Abrir WhatsApp" aria-haspopup="dialog">${whatsappButtonLabelV725()}</button></div></div><div class="field"><label>Tipo</label><select id="f_ctype"><option value="unit" ${current.customerType==='unit'?'selected':''}>Unitario</option><option value="wholesale" ${current.customerType==='wholesale'?'selected':''}>Mayorista</option><option value="mixed" ${current.customerType==='mixed'?'selected':''}>Mixto</option><option value="unclassified" ${current.customerType==='unclassified'?'selected':''}>Sin clasificar</option></select></div></div>
    <div id="wholesaleFieldsV723" class="wholesaleFieldsV723">
      <div class="field"><label>Ciudad</label><input id="f_ccity" autocomplete="off" value="${escapeHtml(current.city || '')}" placeholder="Ej: Santa Cruz"></div>
      <div class="field"><label>Dirección</label><input id="f_caddress" autocomplete="off" value="${escapeHtml(current.address || '')}" placeholder="Mercado, avenida, local o referencia principal"></div>
      <div class="field-row"><div class="field"><label>Latitud</label><input id="f_clat" readonly value="${escapeHtml(current.latitude || '')}"></div><div class="field"><label>Longitud</label><input id="f_clng" readonly value="${escapeHtml(current.longitude || '')}"></div></div>
      <button type="button" class="btn ghost block" id="captureClientGpsV723">Capturar ubicación GPS</button>
      <div class="field"><label>Dato de ubicación</label><input id="f_clocation" autocomplete="off" value="${escapeHtml(current.locationLabel || '')}" placeholder="Se completa al capturar GPS o puedes escribir referencia corta"></div>
      <div class="field"><label>Foto de tienda</label><label class="photoClientPickV723"><input type="file" id="f_cphoto" accept="image/*" capture="environment"><span id="clientPhotoTextV723">${photoData ? 'Cambiar foto' : 'Tocar para sacar/subir foto'}</span><img id="clientPhotoPreviewV723" class="${photoData ? '' : 'hidden'}" src="${photoData}" alt=""></label></div>
    </div>
    <div class="field"><label>Observaciones</label><textarea id="f_cnotes" rows="3" placeholder="Dato útil para atender mejor al cliente">${escapeHtml(current.notes || '')}</textarea></div>
    ${((window.isReseller && isReseller()) || AppState.settings.priceGroupsEnabled) ? `<div class="field"><label>Grupo de precio asignado</label><select id="f_cgroup"><option value="">Sin grupo</option>${AppState.priceGroups.map(g => `<option value="${g.id}" ${current.priceGroupId === g.id ? 'selected' : ''}>${escapeHtml(g.name)}</option>`).join('')}</select></div>` : ''}
    <div class="actions"><button class="btn outline block" id="cancelForm">Cancelar</button><button class="btn block" id="saveForm">${c ? 'Guardar cambios' : 'Crear cliente'}</button></div>
  `;
  return openSheet(html, (overlay, close) => {
    const typeSel = $('#f_ctype', overlay);
    const toggleWholesale = () => { const t = typeSel.value; $('#wholesaleFieldsV723', overlay).classList.toggle('hidden', !(t === 'wholesale' || t === 'mixed')); };
    toggleWholesale();
    typeSel.addEventListener('change', toggleWholesale);
    $('#closeSheet', overlay).addEventListener('click', close);
    $('#cancelForm', overlay).addEventListener('click', close);
    bindCheckoutClientIndicatorV131({
      input: $('#f_cname', overlay),
      button: $('#clientFormMatchCountV131', overlay),
      list: $('#clientFormSuggestionsV802', overlay),
      excludeId: c?.id || '',
      onSelect: existingClient => {
        close();
        if (window._afterClientSaved) { const callback = window._afterClientSaved; window._afterClientSaved = null; callback(existingClient); }
        else { AppState.lastClient = existingClient; setTimeout(() => openClientForm(existingClient.id), 80); }
        showToast('Cliente existente seleccionado.');
      }
    });
    $('#f_cwa', overlay).addEventListener('click', () => openWhatsAppV723($('#f_cphone', overlay).value, $('#f_cname', overlay).value));
    $('#captureClientGpsV723', overlay)?.addEventListener('click', () => {
      if (!navigator.geolocation) return showToast('Este dispositivo no permite ubicación.', 'error');
      const btn = $('#captureClientGpsV723', overlay); btn.disabled = true; btn.textContent = 'Capturando ubicación…';
      navigator.geolocation.getCurrentPosition(pos => {
        const lat = pos.coords.latitude.toFixed(6); const lng = pos.coords.longitude.toFixed(6);
        $('#f_clat', overlay).value = lat; $('#f_clng', overlay).value = lng;
        if (!$('#f_clocation', overlay).value.trim()) $('#f_clocation', overlay).value = `GPS capturado: ${lat}, ${lng}`;
        btn.disabled = false; btn.textContent = 'Ubicación GPS capturada';
      }, () => { btn.disabled = false; btn.textContent = 'Capturar ubicación GPS'; showToast('No se pudo capturar ubicación.', 'error'); }, { enableHighAccuracy: true, timeout: 12000 });
    });
    $('#f_cphoto', overlay)?.addEventListener('change', async e => {
      const file = e.target.files && e.target.files[0]; if (!file) return;
      try { photoData = await readImageFile(file, { optimize: true, maxEdge: 900, quality: 0.86, mimeType: 'image/jpeg' }); $('#clientPhotoPreviewV723', overlay).src = photoData; $('#clientPhotoPreviewV723', overlay).classList.remove('hidden'); $('#clientPhotoTextV723', overlay).textContent = 'Foto lista'; }
      catch (err) { showToast(err.message || 'No se pudo leer la foto.', 'error'); }
    });
    $('#saveForm', overlay).addEventListener('click', async () => {
      const name = $('#f_cname', overlay).value.trim();
      if (!name) return showToast('Ponle un nombre al cliente o tienda.', 'error');
      const type = $('#f_ctype', overlay).value || 'unclassified';
      const record = buildClientRecordV723(c || {}, {
        name,
        phone: $('#f_cphone', overlay).value,
        customerType: type,
        priceGroupId: $('#f_cgroup', overlay) ? $('#f_cgroup', overlay).value : '',
        city: $('#f_ccity', overlay) ? $('#f_ccity', overlay).value : '',
        address: $('#f_caddress', overlay) ? $('#f_caddress', overlay).value : '',
        latitude: $('#f_clat', overlay) ? $('#f_clat', overlay).value : '',
        longitude: $('#f_clng', overlay) ? $('#f_clng', overlay).value : '',
        locationLabel: $('#f_clocation', overlay) ? $('#f_clocation', overlay).value : '',
        storePhoto: photoData,
        notes: $('#f_cnotes', overlay).value
      });
      const btn = $('#saveForm', overlay); btn.disabled = true; btn.textContent = 'Guardando en Supabase…';
      try { await saveClientV723(record); AppState.lastClient = record; close(); if (window._afterClientSaved) { window._afterClientSaved(record); window._afterClientSaved = null; } if (AppState.currentTab === 'clientes') renderClients(); showToast(c ? 'Cliente actualizado.' : 'Cliente creado.'); }
      catch (err) { btn.disabled = false; btn.textContent = c ? 'Guardar cambios' : 'Crear cliente'; showToast(err.message || 'No se pudo guardar el cliente.', 'error'); }
    });
  });
}

async function findOrCreateClientQuick(name, phone, customerType = 'unclassified', extra = {}, options = {}) {
  name = String(name || '').trim(); phone = normalizePhoneV723(phone || '');
  if (!name) return null;
  let existing = null;
  if (options.matchExisting !== false) {
    if (phone) existing = AppState.clients.find(c => normalizePhoneV723(c.phone) === phone);
    if (!existing) existing = AppState.clients.find(c => normalizeSearch(c.name) === normalizeSearch(name));
  }
  if (existing) {
    const updated = buildClientRecordV723(existing, Object.assign({}, extra, { name: betterClientNameV723(existing.name, name), phone: phone || existing.phone, customerType: existing.customerType && existing.customerType !== 'unclassified' ? existing.customerType : customerType }));
    await saveClientV723(updated); AppState.lastClient = updated; return updated;
  }
  const data = buildClientRecordV723({}, Object.assign({}, extra, { name, phone, customerType }));
  await saveClientV723(data); AppState.lastClient = data; return data;
}

function openClientSelectorSheet(options = {}) {
  const preferred = options.customerType || customerTypeForSaleV723(options.saleType);
  let showAll = false;
  const title = preferred === 'wholesale' ? 'Seleccionar mayorista' : 'Seleccionar cliente';
  openSheet(`
    <h2>${title} <span class="x" id="closeSheet">✕</span></h2>
    <div class="clientPickerHeadV723"><input id="clientPickerSearchV723" autocomplete="off" placeholder="Buscar por nombre o teléfono"><button class="btn outline" id="clientPickerAllV723">Ver todos</button></div>
    <div id="clientPickerListV723" class="clientPickerListV723"></div>
    <button class="btn block" id="createPickerClientV723">+ Crear nuevo ${preferred === 'wholesale' ? 'mayorista' : 'cliente'}</button>
  `, (overlay, close) => {
    const render = () => {
      const q = normalizeSearch($('#clientPickerSearchV723', overlay).value);
      const clients = AppState.clients.filter(c => clientTypeMatchesV723(c, preferred, showAll)).filter(c => !q || clientSearchTextV723(c).includes(q)).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
      $('#clientPickerListV723', overlay).innerHTML = clients.length ? clients.map(c => {
        const status = commercialStatusV723(c);
        return `<button type="button" class="clientPickItemV723" data-id="${c.id}"><strong>${escapeHtml(c.name || 'Sin nombre')}${clientWholesaleMarkV131(c)}</strong><span>${escapeHtml(c.phone || 'sin teléfono')} · ${customerTypeLabelV723(c.customerType)}</span><small>${status.label}${c.city ? ` · ${escapeHtml(c.city)}` : ''}</small></button>`;
      }).join('') : `<div class="v7Empty small"><span>👤</span><p>No hay coincidencias.</p></div>`;
      $all('.clientPickItemV723', overlay).forEach(b => b.addEventListener('click', () => { const c = AppState.clients.find(x => x.id === b.dataset.id); if (c && options.onSelect) options.onSelect(c); close(); }));
    };
    $('#closeSheet', overlay).addEventListener('click', close);
    $('#clientPickerSearchV723', overlay).addEventListener('input', render);
    $('#clientPickerAllV723', overlay).addEventListener('click', () => { showAll = !showAll; $('#clientPickerAllV723', overlay).textContent = showAll ? 'Filtrar' : 'Ver todos'; render(); });
    $('#createPickerClientV723', overlay).addEventListener('click', () => { const name = $('#clientPickerSearchV723', overlay).value.trim(); close(); window._afterClientSaved = c => { if (options.onSelect) options.onSelect(c); }; openClientForm(null, { name, customerType: preferred }); });
    render();
    setTimeout(() => $('#clientPickerSearchV723', overlay)?.focus(), 80);
  });
}

function findClientDuplicateGroupsV723() {
  const groups = [];
  const used = new Set();
  const clients = AppState.clients || [];
  for (let i = 0; i < clients.length; i++) {
    const a = clients[i]; if (used.has(a.id)) continue;
    const phoneA = normalizePhoneV723(a.phone); const nameA = normalizeSearch(a.name);
    const matches = clients.filter((b, idx) => idx > i && !used.has(b.id) && ((phoneA && normalizePhoneV723(b.phone) === phoneA) || (nameA && normalizeSearch(b.name) && (normalizeSearch(b.name).includes(nameA) || nameA.includes(normalizeSearch(b.name))))));
    if (matches.length) { const group = [a, ...matches]; group.forEach(c => used.add(c.id)); groups.push(group); }
  }
  return groups;
}
async function mergeClientGroupV723(group) {
  if (!group || group.length < 2) return;
  const target = group.slice().sort((a,b)=>String(b.name||'').length-String(a.name||'').length)[0];
  const merged = group.reduce((acc, c) => buildClientRecordV723(acc, {
    name: betterClientNameV723(acc.name, c.name), phone: acc.phone || c.phone, customerType: acc.customerType !== 'unclassified' ? acc.customerType : (c.customerType || 'unclassified'), businessName: mergeTextV723(acc.businessName, c.businessName), city: mergeTextV723(acc.city, c.city), address: mergeTextV723(acc.address, c.address), latitude: acc.latitude || c.latitude, longitude: acc.longitude || c.longitude, locationLabel: mergeTextV723(acc.locationLabel, c.locationLabel || c.location), storePhoto: acc.storePhoto || c.storePhoto, notes: [acc.notes, c.notes].filter(Boolean).join(acc.notes && c.notes ? '\n' : ''), aliases: [...(acc.aliases || []), c.name].filter(Boolean)
  }), target);
  await saveClientV723(merged);
  const duplicateIds = group.map(c => c.id).filter(id => id !== merged.id);
  for (const sale of AppState.sales || []) {
    if (duplicateIds.includes(sale.clientId)) {
      const updatedSale = Object.assign({}, sale, { clientId: merged.id, clientName: merged.name, clientPhone: merged.phone });
      await DB.put('sales', updatedSale).catch(() => null);
      const idx = AppState.sales.findIndex(s => s.id === sale.id); if (idx >= 0) AppState.sales[idx] = updatedSale;
    }
  }
  for (const id of duplicateIds) { await DB.delete('clients', id).catch(() => null); }
  AppState.clients = AppState.clients.filter(c => !duplicateIds.includes(c.id));
}
function openClientCleanupV723() {
  const groups = findClientDuplicateGroupsV723();
  openSheet(`<h2>Saneamiento de clientes <span class="x" id="closeSheet">✕</span></h2>${groups.length ? groups.map((g,i)=>`<div class="duplicateBoxV723"><strong>Posible duplicado ${i+1}</strong>${g.map(c=>`<p>${escapeHtml(c.name)} · ${escapeHtml(c.phone || 'sin teléfono')}</p>`).join('')}<button class="btn block mergeGroupV723" data-i="${i}">Fusionar este grupo</button></div>`).join('') : `<div class="v7Empty"><span>✓</span><h3>No se detectaron duplicados claros</h3><p>La revisión usa coincidencia de teléfono y nombres muy parecidos.</p></div>`}<button class="btn outline block" id="closeSheet2">Cerrar</button>`, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close); $('#closeSheet2', overlay).addEventListener('click', close);
    $all('.mergeGroupV723', overlay).forEach(b => b.addEventListener('click', async () => { b.disabled = true; b.textContent = 'Fusionando…'; await mergeClientGroupV723(groups[Number(b.dataset.i)]); showToast('Clientes fusionados.'); close(); renderClients(); }));
  });
}

window.renderClients = renderClients;
window.openClientForm = openClientForm;
window.findOrCreateClientQuick = findOrCreateClientQuick;
window.openClientSelectorSheet = openClientSelectorSheet;
window.openWhatsAppV723 = openWhatsAppV723;
window.customerTypeForSaleV723 = customerTypeForSaleV723;
window.commercialStatusV723 = commercialStatusV723;
window.buildClientRecordV723 = buildClientRecordV723;
window.saveClientV723 = saveClientV723;
window.normalizePhoneV723 = normalizePhoneV723;
window.clientSalesV723 = clientSalesV723;
window.clientSimilarityScoreV802 = clientSimilarityScoreV802;
window.clientSuggestionsV802 = clientSuggestionsV802;
window.findLikelyDuplicateClientV802 = findLikelyDuplicateClientV802;
function checkoutClientMatchesV131(value, clients = AppState.clients || []) {
  const query = normalizeClientMatchV802(value).trim();
  if (query.length < 3) return [];
  const tokens = query.split(/\s+/);
  return clients.filter(c => [c.name,c.businessName,...(Array.isArray(c.aliases)?c.aliases:[])].some(name => {
    const words = normalizeClientMatchV802(name || '').split(/\s+/);
    return tokens.every(token => words.some(word => word.startsWith(token)));
  })).sort((a,b) => {
    const exact = name => normalizeClientMatchV802(name || '') === query;
    return Number(exact(b.name))-Number(exact(a.name)) || String(a.name || a.businessName || '').localeCompare(String(b.name || b.businessName || ''),'es');
  });
}

function bindCheckoutClientIndicatorV131({ input,button,list,excludeId,onTyping,onSelect } = {}) {
  if (!input || !button || !list) return () => {};
  let matches = [];
  let open = false;
  const hide = () => {
    open=false;list.classList.add('hidden');list.replaceChildren();
    button.setAttribute('aria-expanded','false');
  };
  const refresh = () => {
    hide();
    matches=checkoutClientMatchesV131(input.value).filter(c => !excludeId || String(c.id) !== String(excludeId));
    button.classList.toggle('hidden',!matches.length);
    button.textContent=matches.length<100?String(matches.length):'99+';
    const label=matches.length===1?'Ver 1 cliente que coincide':`Ver ${matches.length} clientes que coinciden`;
    button.setAttribute('aria-label',label);button.title=label;
  };
  button.addEventListener('click', () => {
    if (open) return hide();
    refresh();
    if (!matches.length) return;
    matches.slice(0,12).forEach(client => {
      const row=document.createElement('button'),name=document.createElement('strong'),details=document.createElement('small');
      row.type='button';row.className='clientPickItemV723';
      name.textContent=client.name || client.businessName || 'Cliente';
      details.textContent=[client.phone || 'Sin teléfono',client.city || ''].filter(Boolean).join(' · ');
      row.append(name,details);
      row.addEventListener('click', () => { hide();onSelect?.(client);refresh(); });
      list.append(row);
    });
    if (matches.length>12){
      const limit=document.createElement('small');
      limit.textContent='Escribe más letras para ver otras coincidencias.';
      list.append(limit);
    }
    open=true;list.classList.remove('hidden');button.setAttribute('aria-expanded','true');
  });
  input.addEventListener('input', () => { onTyping?.(); refresh(); });
  [input,button,list].forEach(el=>el.addEventListener('keydown',event=>{
    if (event.key==='Escape' && open){event.preventDefault();hide();button.focus();}
  }));
  refresh();
  return refresh;
}
window.bindCheckoutClientIndicatorV131 = bindCheckoutClientIndicatorV131;

window.bindClientAutocompleteV802 = bindClientAutocompleteV802;
// openClientBenefitV725 se incorpora en commercial-center.js
