/* NATURA VIDA V7 — compra online, pedidos y venta directa a representantes. */

(() => {
  async function openOrderReceiptV9(order, kind = 'order') {
    try { if (!window.openV7ReceiptPreview && window.ensureDocumentsV7ModuleV9) await ensureDocumentsV7ModuleV9(); }
    catch (_) { return showToast('No se pudo cargar el comprobante.', 'error'); }
    if (window.openV7ReceiptPreview) return openV7ReceiptPreview(order, kind);
    showToast('El comprobante no está disponible.', 'error');
  }
  let orderCart = {};
  let orderSearch = '';
  let orderNote = '';
  let editingOrderId = null;

  const STATUS = {
    submitted: ['Enviado', 'info'],
    modified: ['Modificado', 'warning'],
    approved_pending_payment: ['Aprobado · pendiente de pago', 'warning'],
    paid: ['Pagado · stock transferido', 'success'],
    cancelled: ['Cancelado', 'muted'],
    rejected: ['Rechazado', 'danger']
  };

  function statusMeta(status) { return STATUS[status] || [status || 'Enviado', 'info']; }
  function centralStock(p) { return Math.max(0, Number(p.adminStock != null ? p.adminStock : p.stock) || 0); }
  function assignedSupplierIdV800() { return AppState.session.supplierUserId || null; }
  function assignedSupplierNameV800() {
    const supplierId = assignedSupplierIdV800();
    const fromProfiles = supplierId && window.profileNameV800 ? profileNameV800(supplierId) : '';
    return fromProfiles || AppState.session.supplierName || 'Stock central Natura Vida';
  }
  function assignedRegionalManagerV800() { return AppState.session.managerUserId || null; }
  function representativeOrderPrice(p) {
    const base = representativePrice(p);
    const groupId = AppState.session.priceGroupId || '';
    const centralGroups = AppState.centralPriceGroups || [];
    const group = centralGroups.find(g => g.id === groupId);
    const pct = group ? Number(group.percent || 0) : 0;
    const grouped = !group ? base : group.mode === 'discount'
      ? roundBs(Math.max(0, base - (base * pct / 100)))
      : roundBs(base + (base * pct / 100));
    const discount = Math.min(100, Math.max(0, Number(AppState.session.discountPercent || 0)));
    return roundBs(grouped * (1 - discount / 100));
  }
  function cartUnits() { return Object.values(orderCart).reduce((s, q) => s + Number(q || 0), 0); }
  function cartItems() {
    return Object.entries(orderCart).map(([id, qty]) => {
      const p = AppState.products.find(x => x.id === id);
      if (!p) return null;
      const unitPrice = representativeOrderPrice(p);
      return { productId: p.id, productName: p.name, category: p.category || 'General', qty: Number(qty), unitPrice, subtotal: roundBs(unitPrice * Number(qty)) };
    }).filter(Boolean);
  }
  function cartTotal() { return cartItems().reduce((s, i) => s + i.subtotal, 0); }

  async function currentOrders() {
    const rows = await DB.getAll('purchaseOrders').catch(() => []);
    AppState.purchaseOrders = rows;
    return rows;
  }

  function changeOrderQty(productId, delta) {
    const p = AppState.products.find(x => x.id === productId);
    if (!p) return;
    const max = centralStock(p);
    const next = Math.max(0, Math.min(max, Number(orderCart[productId] || 0) + delta));
    if (next === 0) delete orderCart[productId]; else orderCart[productId] = next;
    renderOrderRequestV7();
  }

  function renderOrderCartBar() {
    let bar = $('#cartBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'cartBar';
      bar.className = 'cartBar v7CartBar';
      $('#app').appendChild(bar);
    }
    if (!cartUnits()) { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    bar.innerHTML = `<div><strong>${cartUnits()} unidad(es)</strong><span>${fmtMoney(cartTotal())}</span></div><button class="btn" id="openOrderCartV7">Ver carrito</button>`;
    $('#openOrderCartV7').addEventListener('click', openOrderCartSheet);
  }

  function orderCard(order, representativeView = false) {
    const [label, tone] = statusMeta(order.status);
    const canEdit = representativeView && ['submitted', 'modified', 'approved_pending_payment'].includes(order.status);
    const canCancel = representativeView && !['paid', 'cancelled', 'rejected'].includes(order.status);
    return `<article class="v7OrderCard ${tone}">
      <div class="v7OrderTop"><div><span class="v7DocNumber">${escapeHtml(order.orderNumber || 'Pedido')}</span><strong>${representativeView ? `Compra a ${escapeHtml(order.supplierName || assignedSupplierNameV800())}` : escapeHtml(order.representativeName || 'Representante')}</strong></div><span class="v7Status ${tone}">${escapeHtml(label)}</span></div>
      <div class="v7OrderItems">${(order.items || []).slice(0,4).map(i => `<span>${escapeHtml(i.productName)} <b>× ${i.qty}</b></span>`).join('')}${(order.items || []).length > 4 ? `<span>+ ${(order.items || []).length - 4} producto(s)</span>` : ''}</div>
      <div class="v7OrderFoot"><span>${fmtDateTime(order.createdAt)}</span><strong>${fmtMoney(order.total || 0)}</strong></div>
      <div class="v7OrderActions">
        ${canEdit ? `<button class="btn sm outline v7EditOwnOrder" data-id="${order.id}">Modificar</button>` : ''}
        ${canCancel ? `<button class="btn sm ghost dangerText v7CancelOwnOrder" data-id="${order.id}">Cancelar</button>` : ''}
        ${order.status === 'approved_pending_payment' ? `<button class="btn sm v7PaymentOrder" data-id="${order.id}">Ver QR y pagar</button>` : ''}
        ${order.status === 'paid' ? `<button class="btn sm v7ReceiptOrder" data-id="${order.id}">Ver recibo</button>` : ''}
      </div>
    </article>`;
  }

  async function renderOrderRequestV7() {
    if (isAdmin()) return renderAdminOrdersInboxV7();
    $('#fabAdd').classList.add('hidden');
    const orders = (await currentOrders()).filter(o => o.representativeId === AppState.session.userId).sort((a,b)=>b.createdAt-a.createdAt);
    const products = AppState.products.filter(p => p.status !== 'archived');
    const discount = Number(AppState.session.discountPercent || 0);
    const repGroup = (AppState.centralPriceGroups || []).find(g => g.id === (AppState.session.priceGroupId || ''));
    $('#mainArea').innerHTML = `
      <section class="v7PageHead v7BuyHead"><span class="v7Eyebrow">Abastecimiento asignado</span><h1>Compra online</h1><p>Elige productos y envía la solicitud al proveedor asignado en tu estructura comercial.</p><span class="v7DiscountChip">Proveedor: ${escapeHtml(assignedSupplierNameV800())}</span>${repGroup ? `<span class="v7DiscountChip">Grupo: ${escapeHtml(repGroup.name)}</span>` : ''}${discount > 0 ? `<span class="v7DiscountChip">Descuento personal: ${discount}%</span>` : ''}</section>
      ${editingOrderId ? `<div class="v7EditBanner"><span>Editando pedido ${escapeHtml((orders.find(o=>o.id===editingOrderId)||{}).orderNumber || '')}</span><button id="cancelEditOrderV7">Cancelar edición</button></div>` : ''}
      <div class="v7SearchBox"><span>⌕</span><input id="v7OrderSearch" placeholder="Buscar producto o categoría" value="${escapeHtml(orderSearch)}"></div>
      <section class="v7ProductGrid">
        ${products.map(p => {
          const stock = centralStock(p); const qty = Number(orderCart[p.id] || 0); const price = representativeOrderPrice(p);
          return `<article class="v7ProductCard ${stock === 0 ? 'soldout' : ''}">
            <div class="v7ProductImage">${p.photo ? `<img src="${escapeHtml(p.photo)}" alt="" loading="lazy" decoding="async" >` : '<span>NV</span>'}${stock === 0 ? '<em>AGOTADO</em>' : ''}</div>
            <div class="v7ProductBody"><small>${escapeHtml(p.category || 'General')}</small><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.description || '')}</p><div class="v7ProductPrice"><strong>${fmtMoney(price)}</strong><span>${stock} disponibles</span></div>
            <div class="v7Stepper"><button data-minus="${p.id}" ${stock===0?'disabled':''}>−</button><b>${qty}</b><button data-plus="${p.id}" ${stock===0?'disabled':''}>+</button></div></div>
          </article>`;
        }).join('') || `<div class="v7Empty"><span>🌿</span><h3>No hay productos disponibles</h3><p>El catálogo aparecerá cuando el administrador publique productos activos.</p></div>`}
      </section>
      <section class="v7Panel v7OrderHistory"><div class="v7PanelHead"><div><span class="v7Eyebrow">Registro permanente</span><h2>Mis pedidos</h2></div><span>${orders.length}</span></div>${orders.map(o=>orderCard(o,true)).join('') || '<div class="v7EmptyInline"><span>🛒</span><div><strong>Aún no hiciste pedidos</strong><small>Tu historial aparecerá aquí.</small></div></div>'}</section>`;
    bindStableSearch('#v7OrderSearch', '#mainArea .v7ProductCard', value => { orderSearch = value; });
    $all('[data-plus]').forEach(b => b.addEventListener('click', () => changeOrderQty(b.dataset.plus, 1)));
    $all('[data-minus]').forEach(b => b.addEventListener('click', () => changeOrderQty(b.dataset.minus, -1)));
    if ($('#cancelEditOrderV7')) $('#cancelEditOrderV7').addEventListener('click', () => { editingOrderId = null; orderCart = {}; orderNote = ''; renderOrderRequestV7(); });
    $all('.v7EditOwnOrder').forEach(b => b.addEventListener('click', () => editOwnOrder(b.dataset.id, orders)));
    $all('.v7CancelOwnOrder').forEach(b => b.addEventListener('click', () => cancelOwnOrder(b.dataset.id)));
    $all('.v7PaymentOrder, .v7ReceiptOrder').forEach(b => b.addEventListener('click', () => {
      const o = orders.find(x => x.id === b.dataset.id); if (o) openOrderReceiptV9(o, 'order');
    }));
    renderOrderCartBar();
  }

  function editOwnOrder(id, orders) {
    const order = orders.find(o => o.id === id); if (!order) return;
    editingOrderId = id; orderCart = {}; orderNote = order.note || '';
    (order.items || []).forEach(i => { orderCart[i.productId] = Number(i.qty || 0); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderOrderRequestV7();
  }

  async function cancelOwnOrder(id) {
    if (!confirmDialog('¿Cancelar este pedido? Solo puede cancelarse antes de confirmar el pago.')) return;
    const res = await cancelPurchaseOrderV7(id);
    showToast(res.ok ? 'Pedido cancelado.' : res.message, res.ok ? undefined : 'error');
    if (res.ok) renderOrderRequestV7();
  }

  function openOrderCartSheet() {
    const items = cartItems();
    openSheet(`
      <h2>${editingOrderId ? 'Modificar pedido' : 'Confirmar pedido'} <span class="x" id="closeSheet">✕</span></h2>
      <div class="v7CartList">${items.map(i => `<div><span><strong>${escapeHtml(i.productName)}</strong><small>${i.qty} × ${fmtMoney(i.unitPrice)}</small></span><b>${fmtMoney(i.subtotal)}</b></div>`).join('')}</div>
      <div class="field"><label>Nota para el proveedor</label><textarea id="v7OrderNote" rows="3" placeholder="Ej.: enviar por flota, confirmar horario...">${escapeHtml(orderNote)}</textarea></div>
      <div class="v7TotalLine"><span>Total al contado</span><strong>${fmtMoney(cartTotal())}</strong></div>
      <div class="v7CashNotice">Proveedor asignado: <strong>${escapeHtml(assignedSupplierNameV800())}</strong>. El stock pasa a tu inventario cuando el abastecimiento y el pago sean confirmados.</div>
      <button class="btn block" id="submitOrderV7">${editingOrderId ? 'Guardar modificación' : 'Enviar pedido'}</button>
      <button class="btn outline block" id="clearOrderV7">Vaciar carrito</button>
    `, (overlay, close) => {
      $('#closeSheet', overlay).addEventListener('click', close);
      $('#clearOrderV7', overlay).addEventListener('click', () => { orderCart = {}; orderNote = ''; editingOrderId = null; close(); renderOrderRequestV7(); });
      $('#submitOrderV7', overlay).addEventListener('click', async () => {
        if (!navigator.onLine) return showToast('Se necesita internet para enviar el pedido.', 'error');
        orderNote = $('#v7OrderNote', overlay).value.trim();
        const payload = { items: cartItems(), total: cartTotal(), note: orderNote, representativeName: AppState.session.fullName, representativePhone: AppState.session.phone || '', representativeCity: AppState.session.city || '', source: 'representative', status: editingOrderId ? 'modified' : 'submitted', paymentStatus: 'pending', supplierUserId: assignedSupplierIdV800(), supplierName: assignedSupplierNameV800(), regionName: AppState.session.regionName || AppState.session.city || '', regionalManagerUserId: assignedRegionalManagerV800(), updatedAt: Date.now() };
        const btn = $('#submitOrderV7', overlay); btn.disabled = true; btn.textContent = 'Guardando en Supabase…';
        const res = editingOrderId ? await representativeUpdateOrderV7(editingOrderId, payload) : await createPurchaseOrderV7(Object.assign({ id: uid('order'), createdAt: Date.now() }, payload));
        if (!res.ok) { btn.disabled = false; btn.textContent = 'Reintentar'; return showToast(res.message, 'error'); }
        orderCart = {}; orderNote = ''; editingOrderId = null; close(); showToast('Pedido enviado correctamente.'); renderOrderRequestV7();
      });
    });
  }

  function adminOrderActions(order) {
    if (order.status === 'paid') return `<button class="btn sm v7ReceiptAdminOrder" data-id="${order.id}">Recibo</button>`;
    if (['cancelled','rejected'].includes(order.status)) return '';
    return `${['submitted','modified','approved_pending_payment'].includes(order.status) ? `<button class="btn sm outline v7AdminEditOrder" data-id="${order.id}">${order.status === 'approved_pending_payment' ? 'Modificar antes del pago' : 'Revisar / modificar'}</button>` : ''}${['submitted','modified'].includes(order.status) ? `<button class="btn sm v7ApproveOrder" data-id="${order.id}">Aprobar</button>` : ''}${order.status === 'approved_pending_payment' ? `<button class="btn sm outline v7PaymentAdminOrder" data-id="${order.id}">Orden de pago</button><button class="btn sm v7ConfirmPayment" data-id="${order.id}">Confirmar pago</button>` : ''}<button class="btn sm ghost dangerText v7RejectOrder" data-id="${order.id}">Rechazar</button>`;
  }

  let ordersHubChoiceV131=null;
  window.openWholesaleOrdersHubV131=()=>{ordersHubChoiceV131='wholesale';return window.navigateTo('pedidos');};
  async function renderAdminOrdersInboxV7(choice = null) {
    $('#fabAdd').classList.add('hidden');
    const main=$('#mainArea'), central=!!window.isAdmin?.()&&typeof window.renderWholesaleOrdersV131==='function';
    const selected=central?(choice||ordersHubChoiceV131||'wholesale'):'representatives';
    ordersHubChoiceV131=null;
    main.innerHTML=`<section class="v7PageHead v7AdminOrdersHead"><div><h1>Pedidos y cobros</h1></div></section>
    ${central?`<div class="nv131OrdersSelector" role="group" aria-label="Tipo de pedido"><button class="btn outline" type="button" data-order-kind="wholesale" aria-pressed="${selected==='wholesale'}">Clientes mayoristas</button><button class="btn outline" type="button" data-order-kind="representatives" aria-pressed="${selected==='representatives'}">Representantes</button></div>`:''}
    <section id="nv131OrdersPanel" aria-label="${selected==='wholesale'?'Clientes mayoristas':'Representantes'}"></section>`;
    main.querySelectorAll('[data-order-kind]').forEach(btn=>btn.onclick=()=>{if(btn.dataset.orderKind!==selected){void renderAdminOrdersInboxV7(btn.dataset.orderKind);main.querySelector('[data-order-kind][aria-pressed="true"]')?.focus();}});
    const host=main.querySelector('#nv131OrdersPanel');
    if(selected==='wholesale')return window.renderWholesaleOrdersV131(host);
    host.innerHTML='<p class="loading" role="status">Cargando pedidos de representantes…</p>';
    let orders,timer;
    try{
      orders=await Promise.race([
        (async()=>{const result=await refreshOrdersV7();if(result?.ok===false)throw Error('No se pudieron sincronizar los pedidos');return (await currentOrders()).sort((a,b)=>b.createdAt-a.createdAt);})(),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tiempo de espera agotado')),8000);})
      ]);
    }catch(_){
      if(!host.isConnected)return;
      host.innerHTML='<p role="status">No se pudieron cargar los pedidos de representantes.</p><button type="button" class="btn outline" data-rep-retry>Reintentar</button>';
      host.querySelector('[data-rep-retry]').onclick=()=>renderAdminOrdersInboxV7('representatives');
      return;
    }finally{clearTimeout(timer);}
    if(!host.isConnected)return;
    host.innerHTML = `
      <div class="nv131RepOrdersHeading"><h2>Compras de representantes</h2><button class="btn" id="v7DirectSaleBtn">+ Venta a representante</button></div>
      <section class="v7MetricGrid compact"><article class="v7MetricCard"><span>Nuevos</span><strong>${orders.filter(o=>['submitted','modified'].includes(o.status)).length}</strong></article><article class="v7MetricCard"><span>Pendientes de pago</span><strong>${orders.filter(o=>o.status==='approved_pending_payment').length}</strong></article><article class="v7MetricCard primary"><span>Pagados</span><strong>${orders.filter(o=>o.status==='paid').length}</strong></article></section>
      <section class="v7AdminOrderList">${orders.map(order => { const [label,tone]=statusMeta(order.status); return `<article class="v7AdminOrderCard ${tone}"><div class="v7OrderTop"><div><span class="v7DocNumber">${escapeHtml(order.orderNumber || 'Pedido')}</span><strong>${escapeHtml(order.representativeName || 'Representante')}</strong><small>${fmtDateTime(order.createdAt)} · ${order.source === 'admin_direct' ? 'Creado por vos' : 'Pedido online'}</small></div><span class="v7Status ${tone}">${escapeHtml(label)}</span></div><div class="v7OrderItems">${(order.items||[]).map(i=>`<span>${escapeHtml(i.productName)} <b>× ${i.qty}</b> · ${fmtMoney(i.subtotal)}</span>`).join('')}</div>${order.note?`<div class="v7OrderNote">${escapeHtml(order.note)}</div>`:''}<div class="v7OrderFoot"><span>${order.receiptNumber ? escapeHtml(order.receiptNumber) : order.status==='approved_pending_payment'?'Sin cobro registrado':'Pago al contado'}</span><strong>${fmtMoney(order.total)}</strong></div><div class="v7OrderActions">${adminOrderActions(order)}</div></article>`; }).join('') || '<div class="v7Empty"><span>📦</span><h3>Sin pedidos</h3><p>Las solicitudes aparecerán automáticamente.</p></div>'}</section>`;
    $('#v7DirectSaleBtn').addEventListener('click', () => openDirectRepresentativeSale());
    $all('.v7AdminEditOrder').forEach(b => b.addEventListener('click', () => openAdminOrderEditor(b.dataset.id, orders)));
    $all('.v7ApproveOrder').forEach(b => b.addEventListener('click', () => approveAdminOrder(b.dataset.id)));
    $all('.v7PaymentAdminOrder').forEach(b => b.addEventListener('click', () => { const o=orders.find(x=>x.id===b.dataset.id); if(o) openOrderReceiptV9(o,'order'); }));
    $all('.v7ConfirmPayment').forEach(b => b.addEventListener('click', () => confirmAdminOrderPayment(b.dataset.id)));
    $all('.v7RejectOrder').forEach(b => b.addEventListener('click', () => rejectAdminOrder(b.dataset.id, orders)));
    $all('.v7ReceiptAdminOrder').forEach(b => b.addEventListener('click', () => { const o=orders.find(x=>x.id===b.dataset.id); if(o) openOrderReceiptV9(o,'order'); }));
  }

  function openAdminOrderEditor(id, orders) {
    const order = orders.find(o => o.id === id); if (!order) return;
    const items = JSON.parse(JSON.stringify(order.items || []));
    const profile = (AppState.allProfiles || []).find(p => p.id === order.representativeId) || {};
    const orderDiscount = Math.min(100, Math.max(0, Number(order.representativeDiscountPercent ?? profile.representative_discount_percent ?? 0)));
    const suggestedOrderPrice = product => roundBs(representativePrice(product) * (1 - orderDiscount / 100));
    openSheet(`<h2>Revisar ${escapeHtml(order.orderNumber || 'pedido')} <span class="x" id="closeSheet">✕</span></h2><div class="v7EditOrderInfo"><strong>${escapeHtml(order.representativeName || '')}</strong><span>Toda modificación será notificada al representante.</span></div><div id="v7AdminEditItems"></div><div class="field"><label>Agregar producto</label><select id="v7AddProductSelect"><option value="">Seleccionar…</option>${AppState.products.filter(p=>centralStock(p)>0).map(p=>`<option value="${p.id}">${escapeHtml(p.name)} · ${fmtMoney(suggestedOrderPrice(p))}</option>`).join('')}</select></div><div class="field"><label>Nota del administrador</label><textarea id="v7AdminOrderNote">${escapeHtml(order.adminNote || '')}</textarea></div><div class="v7TotalLine"><span>Total actualizado</span><strong id="v7AdminEditTotal"></strong></div><button class="btn block" id="v7SaveAdminOrder">Guardar y notificar</button>`, (overlay, close) => {
      const renderItems = () => {
        $('#v7AdminEditItems', overlay).innerHTML = items.map((i,idx)=>`<div class="v7EditItem"><div><strong>${escapeHtml(i.productName)}</strong><small>Disponible: ${centralStock(AppState.products.find(p=>p.id===i.productId)||{})}</small></div><input type="number" min="0" step="1" value="${i.qty}" data-q="${idx}"><input type="number" min="0" step="0.01" value="${i.unitPrice}" data-p="${idx}"><button data-r="${idx}">×</button></div>`).join('');
        const recalc=()=>{items.forEach(i=>i.subtotal=roundBs(Number(i.qty||0)*Number(i.unitPrice||0))); $('#v7AdminEditTotal',overlay).textContent=fmtMoney(items.reduce((s,i)=>s+i.subtotal,0));};
        $all('[data-q]',overlay).forEach(el=>el.addEventListener('input',()=>{items[Number(el.dataset.q)].qty=Math.max(0,Number(el.value||0));recalc();}));
        $all('[data-p]',overlay).forEach(el=>el.addEventListener('input',()=>{items[Number(el.dataset.p)].unitPrice=Math.max(0,Number(el.value||0));recalc();}));
        $all('[data-r]',overlay).forEach(el=>el.addEventListener('click',()=>{items.splice(Number(el.dataset.r),1);renderItems();})); recalc();
      };
      renderItems();
      $('#closeSheet',overlay).addEventListener('click',close);
      $('#v7AddProductSelect',overlay).addEventListener('change',e=>{const p=AppState.products.find(x=>x.id===e.target.value);if(!p)return;const found=items.find(i=>i.productId===p.id);if(found)found.qty+=1;else { const unitPrice=suggestedOrderPrice(p); items.push({productId:p.id,productName:p.name,category:p.category||'General',qty:1,unitPrice,subtotal:unitPrice}); }e.target.value='';renderItems();});
      $('#v7SaveAdminOrder',overlay).addEventListener('click',async()=>{const clean=items.filter(i=>Number(i.qty)>0&&Number(i.unitPrice)>=0).map(i=>Object.assign(i,{subtotal:roundBs(Number(i.qty)*Number(i.unitPrice))}));if(!clean.length)return showToast('El pedido debe conservar al menos un producto.','error');const payload=Object.assign({},order,{items:clean,total:clean.reduce((s,i)=>s+i.subtotal,0),adminNote:$('#v7AdminOrderNote',overlay).value.trim(),status:'modified',updatedAt:Date.now()});const btn=$('#v7SaveAdminOrder',overlay);btn.disabled=true;btn.textContent='Guardando…';const res=await adminUpdateOrderV7(order.id,payload);if(!res.ok){btn.disabled=false;btn.textContent='Reintentar';return showToast(res.message,'error');}close();showToast('Pedido modificado y notificado.');renderAdminOrdersInboxV7('representatives');});
    });
  }

  async function approveAdminOrder(id) { const res=await adminApproveOrderV7(id); showToast(res.ok?'Pedido aprobado. Esperando pago.':res.message,res.ok?undefined:'error'); if(res.ok)renderAdminOrdersInboxV7('representatives'); }
  async function confirmAdminOrderPayment(id) {
    if(!confirmDialog('¿Confirmas que el pago total fue recibido? Al confirmar, el stock pasará al representante.')) return;
    try{if(typeof window.ensureDeliveryRequestFromOrderV771!=='function')await window.ensureIntegrationV771ModuleV9?.();
      if(typeof window.ensureDeliveryRequestFromOrderV771!=='function')throw Error('No hay gestión de entregas');}
    catch(_){return showToast('No se pudo cargar la gestión de entregas. No se registró el pago. Reintenta.', 'error');}
    const res=await adminConfirmOrderPaymentV7(id);
    if(!res.ok) return showToast(res.message,'error');
    await renderAdminOrdersInboxV7('representatives');
    const orders=await currentOrders();
    const order=orders.find(item=>item.id===id);
    let deliveryWarning='';
    if(order && window.ensureDeliveryRequestFromOrderV771){
      const profile=(AppState.allProfiles||[]).find(item=>item.id===(order.representativeId||order.representative_user_id))||{};
      const delivery=await ensureDeliveryRequestFromOrderV771(Object.assign({},order,{ representativeCity:profile.city||'',representativeAddress:profile.city||'',representativePhone:profile.phone||'' }));
      if(!delivery.ok) deliveryWarning=delivery.message||'No se creó la entrega pendiente.';
    }
    showToast(deliveryWarning?`Pago y stock confirmados. Revisa la entrega: ${deliveryWarning}`:'Pago confirmado, stock transferido y entrega enviada a planificación.',deliveryWarning?'error':undefined);
    if(order) openOrderReceiptV9(order,'order');
  }
  async function rejectAdminOrder(id, orders) { if(!confirmDialog('¿Rechazar este pedido?'))return; const order=orders.find(o=>o.id===id);const res=await adminUpdateOrderV7(id,Object.assign({},order,{status:'rejected',updatedAt:Date.now()}));showToast(res.ok?'Pedido rechazado.':res.message,res.ok?undefined:'error');if(res.ok)renderAdminOrdersInboxV7('representatives'); }

  const repDraftTextV131=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 -]/g,' ').replace(/(\d)(ml|kg|g|l)\b/g,'$1 $2').replace(/\bmililitros?\b/g,'ml').replace(/\s+/g,' ').trim();
  function parseRepresentativeDraftV131(question){
    const [instruction,note='']=String(question||'').split(/\b(?:con\s+)?nota(?: de entrega)?\s*:/i,2);
    const text=repDraftTextV131(instruction);
    const quantity='(\\d{1,5}|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
    const units='(?: (?:unidades?|frascos?|cajas?) de| de)?';
    const after=text.match(new RegExp('\\b(?:con|de) '+quantity+units+' (.+)$'));
    const before=text.match(new RegExp('\\b(?:con|de) '+quantity+units+' (.+?) (?:para|a) (?:(?:un|el|la) )?representante\\b'));
    const row=before||after;
    const target=(after&&!before?text.slice(0,after.index).trim():text).match(/\brepresentante(?: de| en| llamado)? (.+)$/)?.[1]||'';
    const words={un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10};
    return {target,quantity:row?(words[row[1]]||Number(row[1])):null,product:row?.[2]||'',note:note.trim().slice(0,240)};
  }
  async function openDirectRepresentativeSale(draft=null) {
    const initialActor=AppState.session?.onlineUserId;
    const readOnly=!!draft;
    if(!isAdmin()||(readOnly&&(!initialActor||AppState.session?.sessionDegraded||window.NATURA_ONLINE_CONFIG?.assistantReadOnly===true)))return;
    let reps=await activeRepresentativesV7();
    if(!isAdmin()||initialActor!==AppState.session?.onlineUserId)return;
    let demo=false,hints=[];
    if(readOnly){
      const canBuy=new Set(['regional_admin','regional_advanced','commercial_representative']);
      reps=reps.filter(r=>canBuy.has(r.commercial_role));
      if(!reps.length&&window.NATURA_ONLINE_CONFIG?.representativeDemoEnabled===true&&window.NATURA_ONLINE_CONFIG?.assistantRepresentativeOrdersEnabled!==true){
        reps=[{id:'demo-rep',full_name:'Representante de prueba',city:'La Paz'}];demo=true;
      }
    }
    if(!reps.length)return showToast('No hay representantes activos para ese borrador.', 'error');
    let verifiedBalance=null;
    if(readOnly){
      let timer;
      try{
        const sb=window.getSupabaseClient?.();
        if(sb?.rpc){
          const result=await Promise.race([sb.rpc('nv131_inventory_balance'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tiempo agotado')),6500);})]);
          if(!result?.error&&result?.data&&typeof result.data==='object'&&!Array.isArray(result.data))verifiedBalance=result.data;
        }
      }catch(_){}finally{clearTimeout(timer);}
      if(!isAdmin()||initialActor!==AppState.session?.onlineUserId||window.NATURA_ONLINE_CONFIG?.assistantReadOnly===true)return;
      if(!verifiedBalance)hints.push('No pude verificar el stock. El borrador no registra nada.');
    }
    const available=p=>readOnly?(verifiedBalance&&typeof verifiedBalance[p.id]==='number'?Math.max(0,verifiedBalance[p.id]):null):centralStock(p);
    const stockText=p=>available(p)===null?'stock sin verificar':available(p)+' disponibles';
    const requested=readOnly?parseRepresentativeDraftV131(draft.question):null;
    const exactRep=requested?.target?reps.filter(r=>[r.full_name,r.city,r.region_name].some(v=>repDraftTextV131(v)===requested.target)):[];
    let selectedRep=readOnly?(exactRep.length===1?exactRep[0].id:''):reps[0].id;
    if(readOnly&&!selectedRep)hints.push(exactRep.length>1?'Hay varios representantes con esa referencia. Elige el destinatario.':'Elige el representante.');
    const canRegister=readOnly&&!demo&&window.NATURA_ONLINE_CONFIG?.assistantRepresentativeOrdersEnabled===true&&verifiedBalance!==null;
    const cart = {};
    if(requested?.product){
      const tokens=requested.product.split(' ').filter(x=>!['de','del','la','el'].includes(x));
      const choices=AppState.products.filter(p=>p.status!=='archived'&&tokens.length&&tokens.every(t=>repDraftTextV131(p.name+' '+(p.sku||'')).split(' ').includes(t)));
      if(choices.length!==1)hints.push('No pude identificar un solo producto. Elígelo en el catálogo.');
      else if(!Number.isSafeInteger(requested.quantity)||requested.quantity<1||available(choices[0])===null||requested.quantity>available(choices[0]))hints.push('No se cargó la cantidad pedida: no coincide con el stock disponible para revisar.');
      else cart[choices[0].id]=requested.quantity;
    }else if(readOnly)hints.push('Elige productos y cantidades para preparar el pedido.');
    const priceForRepresentative = (product) => {
      const rep = reps.find(r => r.id === selectedRep) || {};
      const discount = Math.min(100, Math.max(0, Number(rep.representative_discount_percent || 0)));
      return roundBs(representativePrice(product) * (1 - discount / 100));
    };

    openSheet(`
      <h2>${readOnly?'Borrador para representante':'Venta directa a representante'} <span class="x" id="closeSheet">✕</span></h2>
      <div class="field">
        <label for="v7DirectRep">${demo?'Representante de prueba':'Representante activo'}</label>
        <select id="v7DirectRep">
          ${readOnly?'<option value="">Elige el representante</option>':''}
          ${reps.map(r => `<option value="${escapeHtml(r.id)}" ${r.id===selectedRep?'selected':''}>${escapeHtml(r.full_name || r.email)} · ${escapeHtml(r.city || '')}${Number(r.representative_discount_percent || 0) > 0 ? ` · descuento ${Number(r.representative_discount_percent)}%` : ''}</option>`).join('')}
        </select>
      </div>
      <div class="v7CashNotice">${readOnly?(demo?'Simulación con un representante de prueba. ':'Borrador sin registrar. ')+'No cobra, no mueve stock y no genera envíos.':'Se generará una operación pendiente de pago. El stock se transferirá al confirmar el pago.'}</div>
      ${hints.length?`<p role="status" class="muted">${escapeHtml(hints.join(' '))}</p>`:''}
      <div class="v7DirectProducts">
        ${AppState.products.filter(p => p.status !== 'archived').map(p => `
          <div>
            <span>
              <strong>${escapeHtml(p.name)}</strong>
              <small data-direct-price="${p.id}">${fmtMoney(priceForRepresentative(p))} · ${stockText(p)}</small>
            </span>
            <input type="number" min="0" step="1" max="${available(p)??0}" value="${cart[p.id]||0}" data-direct="${p.id}" ${!available(p) ? 'disabled' : ''}>
          </div>
        `).join('')}
      </div>
      <div class="field"><label for="v7DirectNote">Nota</label><textarea id="v7DirectNote" placeholder="Detalle de entrega o acuerdo">${escapeHtml(requested?.note||'')}</textarea></div>
      <div class="v7TotalLine"><span>Total</span><strong id="v7DirectTotal">Bs 0</strong></div>
      ${readOnly?(canRegister?'<button type="button" class="btn block" id="v131RegisterRepOrder">Confirmar y registrar pedido</button><p role="status" id="v131RegisterRepStatus"></p>':'')+'<button type="button" class="btn block outline" id="v7CloseDraftV131">Cerrar borrador</button>':'<button class="btn block" id="v7CreateDirectSale">Crear venta pendiente de pago</button>'}
    `, (overlay, close) => {
      const refreshVisiblePrices = () => {
        AppState.products.forEach(product => {
          const el = $(`[data-direct-price="${product.id}"]`, overlay);
          if (el) el.textContent = `${fmtMoney(priceForRepresentative(product))} · ${stockText(product)}`;
        });
      };
      const recalc = () => {
        const invalid=readOnly&&$all('[data-direct]',overlay).some(el=>!el.checkValidity());
        if(invalid){$('#v7DirectTotal',overlay).textContent='Revisa las cantidades';return;}
        $all('[data-direct]', overlay).forEach(el => {
          cart[el.dataset.direct] = Math.max(0, Number(el.value || 0));
        });
        const total = Object.entries(cart).reduce((sum, [id, qty]) => {
          const product = AppState.products.find(x => x.id === id);
          return sum + (product ? priceForRepresentative(product) * qty : 0);
        }, 0);
        $('#v7DirectTotal', overlay).textContent = fmtMoney(total);
      };

      $('#closeSheet', overlay).addEventListener('click', close);
      $('#v7DirectRep', overlay).addEventListener('change', event => {
        selectedRep = event.target.value;
        refreshVisiblePrices();
        recalc();
      });
      $all('[data-direct]', overlay).forEach(el => el.addEventListener('input', recalc));

      recalc();
      if(readOnly){
        $('#v7CloseDraftV131',overlay).onclick=close;
        if(!canRegister)return;
        const btn=$('#v131RegisterRepOrder',overlay), status=$('#v131RegisterRepStatus',overlay);
        const auth=()=>isAdmin()&&initialActor===AppState.session?.onlineUserId&&!AppState.session?.sessionDegraded&&window.NATURA_ONLINE_CONFIG?.assistantRepresentativeOrdersEnabled===true&&window.NATURA_ONLINE_CONFIG?.assistantReadOnly!==true;
        const pendingKey='nv131_rep_order_pending:'+window.NATURA_ONLINE_CONFIG.supabaseUrl+':'+initialActor;
        const lockInputs=()=>{for(const input of [...$all('[data-direct]',overlay),$('#v7DirectNote',overlay),$('#v7DirectRep',overlay)])input.disabled=true;};
        let sent=null,busy=false;
        try{
          const saved=localStorage.getItem(pendingKey);
          if(saved){
            sent=JSON.parse(saved);
            if(!sent?.p_request_id||!Array.isArray(sent.p_items)||sent.p_confirmed!==true)throw Error('Registro pendiente no verificable');
            lockInputs();
            const rep=reps.find(r=>r.id===sent.p_representative_id);
            status.textContent='Pedido pendiente de confirmar para '+(rep?.full_name||rep?.email||'el representante elegido')+' · '+fmtMoney(sent.p_items.reduce((n,x)=>n+x.qty*x.unitPrice,0))+'. Reintentá el mismo registro antes de preparar otro.';
            btn.textContent='Reintentar mismo pedido';
          }
        }catch(_){status.textContent='No puedo leer el estado del registro en este dispositivo. Revisá Pedidos antes de intentar de nuevo.';btn.disabled=true;return;}
        btn.onclick=async()=>{
          if(busy||!auth())return;
          if(!sent){
            const rep=reps.find(r=>r.id===selectedRep);
            if(!rep||rep.id==='demo-rep')return status.textContent='Elegí un representante activo.';
            const inputs=$all('[data-direct]',overlay);
            if(inputs.some(el=>!el.checkValidity()))return status.textContent='Revisá las cantidades.';
            recalc();
            const items=Object.entries(cart).filter(([,qty])=>qty>0).map(([id,qty])=>{const p=AppState.products.find(x=>x.id===id);return {productId:id,qty,unitPrice:priceForRepresentative(p)};});
            if(!items.length)return status.textContent='Elegí al menos un producto.';
            const note=$('#v7DirectNote',overlay).value.trim();
            if(note.length>240)return status.textContent='La nota admite hasta 240 caracteres.';
            if(!confirmDialog('¿Registrar el pedido para '+(rep.full_name||rep.email)+' por '+$('#v7DirectTotal',overlay).textContent+'? No se cobra ni se despacha.'))return;
            if(!auth())return;
            try{
              const already=localStorage.getItem(pendingKey);
              if(already){status.textContent='Hay un pedido pendiente de confirmar en otra pantalla. Cerrá y volvé a abrir este borrador.';return;}
              sent={p_request_id:crypto.randomUUID(),p_representative_id:rep.id,p_items:items,p_note:note,p_confirmed:true};
              localStorage.setItem(pendingKey,JSON.stringify(sent));
            }catch(_){sent=null;status.textContent='No pude guardar el estado necesario para un reintento seguro. No se envió nada.';return;}
            lockInputs();
          }
          busy=true;btn.disabled=true;status.textContent='Registrando…';
          try{
            const result=await window.getSupabaseClient().rpc('nv131_register_representative_order',sent);
            if(!auth()||!overlay.isConnected)return;
            if(result.error){
              if(['22023','42501','P0001'].includes(result.error.code)){localStorage.removeItem(pendingKey);status.textContent=result.error.message;btn.hidden=true;return;}
              throw Error('Resultado no confirmado');
            }
            if(result.data?.id!=='assistant_'+sent.p_request_id||!result.data.order_number)throw Error('Resultado no confirmado');
            localStorage.removeItem(pendingKey);
            close();
            showToast('Pedido '+result.data.order_number+' registrado. Sin cobrar ni despachar.');
            await renderAdminOrdersInboxV7('representatives');
          }catch(_){
            if(auth()&&overlay.isConnected){status.textContent='No confirmé el registro. Reintentá este mismo pedido para no duplicarlo.';btn.textContent='Reintentar mismo pedido';}
          }finally{busy=false;btn.disabled=false;}
        };
        return;
      }
      $('#v7CreateDirectSale', overlay).addEventListener('click', async () => {
        recalc();
        const rep = reps.find(r => r.id === selectedRep);
        const items = Object.entries(cart)
          .filter(([, qty]) => qty > 0)
          .map(([id, qty]) => {
            const product = AppState.products.find(x => x.id === id);
            const unitPrice = priceForRepresentative(product);
            return {
              productId: id,
              productName: product.name,
              category: product.category || 'General',
              qty,
              unitPrice,
              subtotal: roundBs(qty * unitPrice)
            };
          });

        if (!items.length) return showToast('Selecciona al menos un producto.', 'error');

        const order = {
          id: uid('order'),
          source: 'admin_direct',
          representativeName: rep.full_name || rep.email,
          representativePhone: rep.phone || '',
          representativeCity: rep.city || '',
          representativeDiscountPercent: Number(rep.representative_discount_percent || 0),
          items,
          total: items.reduce((sum, item) => sum + item.subtotal, 0),
          note: $('#v7DirectNote', overlay).value.trim(),
          status: 'approved_pending_payment',
          paymentStatus: 'pending',
          createdAt: Date.now()
        };

        const btn = $('#v7CreateDirectSale', overlay);
        btn.disabled = true;
        btn.textContent = 'Guardando…';
        const res = await adminCreateDirectOrderV7(selectedRep, order);
        if (!res.ok) {
          btn.disabled = false;
          btn.textContent = 'Reintentar';
          return showToast(res.message, 'error');
        }
        close();
        showToast('Venta creada y notificada al representante.');
        renderAdminOrdersInboxV7('representatives');
      });
    });
  }

  window.openRepresentativeDraftV131=question=>openDirectRepresentativeSale({question});
  window.parseRepresentativeDraftV131=parseRepresentativeDraftV131;
  Object.assign(window, {
    renderOrderRequest: renderOrderRequestV7,
    renderAdminOrdersInbox: renderAdminOrdersInboxV7,
    renderOrderRequestV7,
    renderAdminOrdersInboxV7
  });
})();
