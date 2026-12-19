/* NATURA VIDA V8.0.7 — inventario y ventas del representante con reglas comerciales.
   Conserva precios manuales, grupos, trazabilidad y validación de margen/descuento. */

(() => {
  const originalRenderInventario = window.renderInventario;
  const originalRenderVender = window.renderVender;
  let saleType = 'reseller_unit';
  let saleSearch = '';
  let saleCart = {};
  let saleManualPrices = {};
  let saleSelectedGroup = null;
  const linkedSellerV801 = () => AppState.session?.commercialRole === 'field_seller';

  function renderRepresentativeInventoryV7() {
    $('#fabAdd').classList.add('hidden');
    if (linkedSellerV801()) {
      const products = AppState.products.filter(p => p.status !== 'archived');
      const totalUnits = products.reduce((s,p)=>s+Number(p.stock||0),0);
      $('#mainArea').innerHTML = `<section class="v7PageHead"><span class="v7Eyebrow">Inventario delegado · solo lectura</span><h1>Stock asignado</h1><p>Vendes con el inventario de ${escapeHtml(window.profileNameV800?profileNameV800(AppState.session.stockOwnerUserId):'tu responsable')}. No puedes alterar cantidades, costos ni configuración.</p></section><section class="v7MetricGrid compact"><article class="v7MetricCard"><span>Productos</span><strong>${products.filter(p=>Number(p.stock||0)>0).length}</strong></article><article class="v7MetricCard"><span>Unidades disponibles</span><strong>${totalUnits}</strong></article><article class="v7MetricCard primary"><span>Origen</span><strong class="v801MetricText">${escapeHtml(products.find(p=>p.stockSourceLabel)?.stockSourceLabel||'Stock asignado')}</strong></article></section><div class="v7CashNotice">Cada venta descontará automáticamente el stock correcto. Para pedir producto usa <b>Más → Mi stock de trabajo</b>.</div><section class="v7ProductGrid v7OwnInventory">${products.map(p=>`<article class="v7ProductCard"><div class="v7ProductImage">${p.photo?`<img src="${escapeHtml(p.photo)}" alt="" loading="lazy" decoding="async">`:'<span>NV</span>'}</div><div class="v7ProductBody"><small>${escapeHtml(p.category||'General')}</small><h3>${escapeHtml(p.name)}</h3><div class="v7StockBig"><span>Disponible</span><strong>${Number(p.stock||0)}</strong></div><small>${escapeHtml(p.stockSourceLabel||'Stock asignado')}</small>${Number(p.stock||0)>0?`<button class="btn block v7SellOwnProduct" data-id="${p.id}">Vender</button>`:''}</div></article>`).join('')}</section>`;
      $all('.v7SellOwnProduct').forEach(b=>b.addEventListener('click',()=>{saleCart={[b.dataset.id]:1};saleManualPrices={};navigateTo('vender');}));
      return;
    }
    const receipts=window.NATURA_ONLINE_CONFIG?.representativeReceiptsEnabled===true
      && ['regional_admin','regional_advanced','commercial_representative'].includes(AppState.session?.commercialRole);
    const products = AppState.products.filter(p => p.status !== 'archived' && Number(p.stock || 0) > 0);
    const totalUnits = products.reduce((s,p)=>s+Number(p.stock||0),0);
    const invested = products.reduce((s,p)=>s+(resellerEffectiveCost(p)*Number(p.stock||0)),0);
    $('#mainArea').innerHTML = `
      <section class="v7PageHead"><span class="v7Eyebrow">Productos propios</span><h1>Inventario propio</h1><p>${receipts?'Tu stock se actualiza al confirmar la recepción o registrar una venta.':'Tu stock de compra se actualiza cuando Natura Vida confirma el pago.'}</p></section>
      <section class="v7MetricGrid compact"><article class="v7MetricCard"><span>Productos</span><strong>${products.length}</strong></article><article class="v7MetricCard"><span>Unidades</span><strong>${totalUnits}</strong></article><article class="v7MetricCard primary"><span>Inversión estimada</span><strong>${fmtMoney(invested)}</strong></article></section>
      ${receipts?'<button type="button" class="btn outline" id="nvReportStock">Reportar diferencia</button>':''}
      <div class="v7CashNotice">Puedes definir libremente tu precio unitario y mayorista. Durante la venta también puedes negociar precios por producto.</div>
      <section class="v7ProductGrid v7OwnInventory">
        ${products.map(p=>`<article class="v7ProductCard"><div class="v7ProductImage">${p.photo?`<img src="${escapeHtml(p.photo)}" alt="" loading="lazy" decoding="async">`:'<span>NV</span>'}</div><div class="v7ProductBody"><small>${escapeHtml(p.category||'General')}</small><h3>${escapeHtml(p.name)}</h3><div class="v7StockBig"><span>Stock propio</span><strong>${p.stock}</strong></div><div class="v7PricePair"><div><span>Unitario</span><strong>${fmtMoney(resellerLocalUnitPrice(p))}</strong></div><div><span>Mayorista</span><strong>${fmtMoney(resellerLocalWholesalePrice(p))}</strong></div></div><button class="btn outline block v7EditOwnPrices" data-id="${p.id}">Editar mis precios base</button><button class="btn block v7SellOwnProduct" data-id="${p.id}">Vender</button></div></article>`).join('') || `<div class="v7Empty"><span>📦</span><h3>Aún no tienes inventario</h3><p>Compra productos en Compra online. ${receipts?'Aparecerán aquí después de que confirmes lo recibido.':'Aparecerán aquí después de confirmar el pago.'}</p><button class="btn" id="goBuyFromEmpty">Ir a Compra online</button></div>`}
      </section>`;
    if(receipts)$('#nvReportStock')?.addEventListener('click',()=>{
      const user=AppState.session?.onlineUserId;
      const choices=AppState.products.filter(p=>p.status!=='archived');
      openSheet(`<h2>Reportar diferencia <span class="x" id="closeSheet">✕</span></h2><div class="field"><label for="nvReportProduct">Producto</label><select id="nvReportProduct"><option value="">Elegí un producto</option>${choices.map((p,i)=>`<option value="${i}">${escapeHtml(p.name)}</option>`).join('')}</select></div><button type="button" class="btn block" id="nvReportContinue">Continuar</button>`,(overlay,close)=>{
        $('#closeSheet',overlay).onclick=close;
        $('#nvReportContinue',overlay).onclick=async()=>{
          const value=$('#nvReportProduct',overlay).value;
          if(!value)return showToast('Elegí el producto.','error');
          try{
            await window.ensureRepReceiptCandidateV131();
            if(!overlay.isConnected||user!==AppState.session?.onlineUserId)return;
            close();window.nvRepReceiptCandidateV131?.reportStock(choices[Number(value)]);
          }catch(_){if(overlay.isConnected)showToast('No pude abrir el reporte.','error');}
        };
      });
    });
    $all('.v7EditOwnPrices').forEach(b=>b.addEventListener('click',()=>openOwnPriceEditor(b.dataset.id)));
    $all('.v7SellOwnProduct').forEach(b=>b.addEventListener('click',()=>{saleCart={[b.dataset.id]:1};saleManualPrices={};navigateTo('vender');}));
    if($('#goBuyFromEmpty'))$('#goBuyFromEmpty').addEventListener('click',()=>navigateTo('compra'));
  }

  function openOwnPriceEditor(id) {
    if (linkedSellerV801()) return showToast('El vendedor vinculado no modifica precios base ni costos.', 'error');
    const p=AppState.products.find(x=>x.id===id); if(!p)return;
    const base=resellerAcquisitionCost(p); const extra=resellerAdditionalCost(p);
    openSheet(`<h2>Mis precios base <span class="x" id="closeSheet">✕</span></h2><div class="v7ProductMini"><div>${p.photo?`<img src="${escapeHtml(p.photo)}" alt="" loading="lazy" decoding="async">`:'NV'}</div><span><strong>${escapeHtml(p.name)}</strong><small>Stock oficial: ${p.stock} · no editable</small></span></div><div class="field-row"><div class="field"><label>Costo promedio pagado a Natura Vida</label><input value="${base}" readonly></div><div class="field"><label>Transporte / costo adicional</label><input id="ownExtra" type="number" min="0" step="0.01" value="${extra||0}"></div></div><div class="field-row"><div class="field"><label>Mi precio unitario base</label><input id="ownUnit" type="number" min="0" step="0.01" value="${resellerLocalUnitPrice(p)||''}"></div><div class="field"><label>Mi precio mayorista base</label><input id="ownWholesale" type="number" min="0" step="0.01" value="${resellerLocalWholesalePrice(p)||''}"></div></div><div class="field"><label>Nota comercial opcional</label><input id="ownNote" value="${escapeHtml(p.resellerLocalNote||'')}" placeholder="Ej.: envío incluido"></div><div class="v7PricePreview"><span>Costo real estimado</span><strong id="ownCostPreview"></strong></div><button class="btn block" id="saveOwnPrices">Guardar precios base</button>`,(overlay,close)=>{
      const calc=()=>{$('#ownCostPreview',overlay).textContent=fmtMoney(base+Number($('#ownExtra',overlay).value||0));};calc();$('#ownExtra',overlay).addEventListener('input',calc);$('#closeSheet',overlay).addEventListener('click',close);
      $('#saveOwnPrices',overlay).addEventListener('click',async()=>{const additionalCost=roundBs(Number($('#ownExtra',overlay).value||0));const unitPrice=roundBs(Number($('#ownUnit',overlay).value||0));const wholesalePrice=roundBs(Number($('#ownWholesale',overlay).value||0));const real=roundBs(base+additionalCost);if(unitPrice<=0||wholesalePrice<=0)return showToast('Ingresa ambos precios de venta.','error');if(unitPrice<real||wholesalePrice<real)return showToast('Los precios base no pueden quedar por debajo de tu costo real.','error');const btn=$('#saveOwnPrices',overlay);if(window.evaluateCommercialPriceV807){const unitCheck=evaluateCommercialPriceV807(p,unitPrice,unitPrice,{roleCode:window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole,seller:true,cost:real,reason:'Configuración de precio base'});const wholesaleCheck=evaluateCommercialPriceV807(p,wholesalePrice,wholesalePrice,{roleCode:window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole,seller:true,cost:real,reason:'Configuración de precio base'});const blocked=[unitCheck,wholesaleCheck].filter(x=>!x.allowed);if(blocked.length)return showToast(blocked.flatMap(x=>x.issues).map(x=>x.message).filter((v,i,a)=>a.indexOf(v)===i).join(' '),'error');}btn.disabled=true;btn.textContent='Guardando…';const res=await updateRepresentativeInventoryRemote(p.id,0,{additionalCost,unitPrice,wholesalePrice,note:$('#ownNote',overlay).value.trim()});if(!res.ok){btn.disabled=false;btn.textContent='Reintentar';return showToast(res.message,'error');}p.resellerAdditionalCost=additionalCost;p.resellerLocalUnitPrice=unitPrice;p.resellerLocalWholesalePrice=wholesalePrice;p.resellerLocalNote=$('#ownNote',overlay).value.trim();await DB.put('products',p,{silent:true});close();showToast('Precios actualizados.');renderRepresentativeInventoryV7();});
    });
  }

  function renderInventarioV7() { return isAdmin() ? originalRenderInventario() : renderRepresentativeInventoryV7(); }

  function baseSalePrice(p) { if(linkedSellerV801()) return saleType === 'reseller_wholesale' ? (marketPrice(p)||publicPrice(p)) : (publicPrice(p)||marketPrice(p)); return saleType === 'reseller_wholesale' ? resellerLocalWholesalePrice(p) : resellerLocalUnitPrice(p); }
  function groupedSalePrice(p) { return saleSelectedGroup && window.applyPercentGroupV7 ? applyPercentGroupV7(baseSalePrice(p), saleSelectedGroup) : roundBs(baseSalePrice(p)); }
  function saleBreakdown(p) { return buildSalePriceBreakdownV7(p, { saleType, groupId: saleSelectedGroup, seller: true, basePrice: baseSalePrice(p), groupPrice: groupedSalePrice(p), manual: saleManualPrices[p.id] }); }
  function salePrice(p) { return saleBreakdown(p).unitPrice; }
  function salePriceConfigured(p) { return Number(baseSalePrice(p) || 0) > 0; }
  function saleUnits(){return Object.values(saleCart).reduce((s,q)=>s+Number(q||0),0);}
  function manualCount(){return Object.keys(saleManualPrices).filter(id=>saleManualPrices[id]).length;}

  function saleItems(){return Object.entries(saleCart).map(([id,qty])=>{
    const p=AppState.products.find(x=>x.id===id);if(!p)return null;
    const b=saleBreakdown(p); const q=Number(qty||0); const cost=window.realCostForProductV807 ? realCostForProductV807(p,{roleCode:window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole,seller:true}) : resellerEffectiveCost(p); const signed=roundBs(b.unitPrice-b.basePrice);
    return {
      productId:p.id, productName:p.name, category:p.category||'General', qty:q,
      originalUnitPrice:b.basePrice, groupUnitPrice:b.groupPrice, manualUnitPrice:b.manual?b.unitPrice:null,
      unitPrice:b.unitPrice, priceSource:b.source, priceAdjustmentType:b.sign, priceAdjustmentAmount:b.adjustmentAmount,
      priceAdjustmentSigned:b.adjustmentSigned, priceAdjustmentPercent:b.adjustmentPercent, manualPriceReason:b.manualReason||'',
      groupId:b.groupId, groupName:b.groupName,
      commercialOverride:!!b.manual?.commercialOverride, commercialRuleStatus:b.manual?.commercialRuleStatus||'',
      commercialMarginPercent:b.manual?.commercialMarginPercent??null, commercialMinimumPrice:b.manual?.commercialMinimumPrice??null,
      commercialDiscountPercent:b.manual?.commercialDiscountPercent??b.adjustmentPercent, commercialRoleCode:b.manual?.commercialRoleCode||(window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole||''),
      unitCost:cost, subtotal:roundBs(b.unitPrice*q), originalSubtotal:roundBs(b.basePrice*q), groupSubtotal:roundBs(b.groupPrice*q),
      discountAmount:signed<0?roundBs(Math.abs(signed)*q):0, surchargeAmount:signed>0?roundBs(signed*q):0,
      profit:linkedSellerV801()?0:roundBs((b.unitPrice-cost)*q), sellerUnitProfit:linkedSellerV801()?0:roundBs(b.unitPrice-cost), sellerProfit:linkedSellerV801()?0:roundBs((b.unitPrice-cost)*q)
    };
  }).filter(Boolean);}
  function saleTotal(){return saleItems().reduce((s,i)=>s+i.subtotal,0);}

  function changeSaleQty(id,delta){const p=AppState.products.find(x=>x.id===id);if(!p)return;if(delta>0&&!salePriceConfigured(p)){showToast('Configura primero tu precio base para este producto.','error');return openOwnPriceEditor(id);}const next=Math.max(0,Math.min(Number(p.stock||0),Number(saleCart[id]||0)+delta));if(next===0){delete saleCart[id];delete saleManualPrices[id];}else saleCart[id]=next;renderRepresentativeSalesV7();}

  function openRepPriceEditor(id){
    const p=AppState.products.find(x=>x.id===id); if(!p||!saleCart[id])return showToast('Agrega primero el producto al carrito.','error');
    openSalePriceEditorV7({product:p,breakdown:saleBreakdown(p),manual:saleManualPrices[id],onApply:entry=>{saleManualPrices[id]=entry;renderRepresentativeSalesV7();showToast('Precio manual aplicado.');},onReset:()=>{delete saleManualPrices[id];renderRepresentativeSalesV7();showToast('Precio restablecido.');}});
  }

  function renderSaleCartBar(){let bar=$('#cartBar');if(!bar){bar=document.createElement('div');bar.id='cartBar';bar.className='cartBar v7CartBar';$('#app').appendChild(bar);}if(!saleUnits()){bar.classList.add('hidden');return;}bar.classList.remove('hidden');bar.innerHTML=`<div><strong>${saleUnits()} unidad(es)${manualCount()?` · ${manualCount()} manual`:''}</strong><span>${fmtMoney(saleTotal())}</span></div><button class="btn" id="v7SaleCheckout">Cobrar</button>`;$('#v7SaleCheckout').addEventListener('click',openSaleCheckoutV7);}

  function renderRepresentativeSalesV7(){
    $('#fabAdd').classList.add('hidden');
    const products=AppState.products.filter(p=>p.status!=='archived'&&Number(p.stock||0)>0);
    const groupsEnabled=AppState.settings.priceGroupsEnabled&&AppState.priceGroups.length>0;
    $('#mainArea').innerHTML=`<section class="v7PageHead"><span class="v7Eyebrow">${linkedSellerV801()?'Ventas con stock vinculado':'Ventas a tus clientes'}</span><h1>Vender</h1><p>Elige venta unitaria o mayorista. Puedes aplicar grupos y excepciones manuales.</p></section><div class="v7Segment"><button data-sale-type="reseller_unit" class="${saleType==='reseller_unit'?'active':''}">Venta unitaria</button><button data-sale-type="reseller_wholesale" class="${saleType==='reseller_wholesale'?'active':''}">Venta mayorista</button></div>${groupsEnabled?`<div class="field"><label>Grupo / zona de venta opcional</label><select id="repSaleGroup"><option value="">Sin grupo / precio base</option>${AppState.priceGroups.map(g=>`<option value="${g.id}" ${saleSelectedGroup===g.id?'selected':''}>${escapeHtml(g.name)} (${g.mode==='discount'?'−':'+'}${g.percent}%)</option>`).join('')}</select><small>Los precios manuales se mantienen como excepción.</small></div>`:''}<div class="v7SearchBox"><span>⌕</span><input id="v7SaleSearch" placeholder="Buscar en mi inventario" value="${escapeHtml(saleSearch)}"></div><section class="v7ProductGrid">${products.map(p=>{const q=Number(saleCart[p.id]||0);const configured=salePriceConfigured(p);const b=saleBreakdown(p);return`<article class="v7ProductCard ${configured?'':'unpriced'} ${q>0?'v802PriceEditable':''} price-${b.source} adjust-${b.sign}"><div class="v7ProductImage">${p.photo?`<img src="${escapeHtml(p.photo)}" alt="" loading="lazy" decoding="async">`:'<span>NV</span>'}${configured?salePriceBadgeV7(b):'<em>CONFIGURA PRECIO</em>'}</div><div class="v7ProductBody"><small>${escapeHtml(p.category||'General')}</small><h3>${escapeHtml(p.name)}</h3><div class="v7ProductPrice"><strong>${configured?fmtMoney(b.unitPrice):'Sin precio'}</strong><span>Stock: ${p.stock}</span></div>${configured&&b.source!=='normal'?`<div class="priceTrace">${salePriceLabelV7(b)} · Base ${fmtMoney(b.basePrice)}</div>`:''}${configured?`<div class="v7Stepper"><button data-sale-minus="${p.id}">−</button><b>${q}</b><button data-sale-plus="${p.id}">+</button></div>${q>0?`<button class="miniEditPrice" data-rep-edit-price="${p.id}">✎ Editar precio</button>`:''}`:`<button class="btn outline block v7ConfigureSalePrice" data-id="${p.id}">Configurar precio base</button>`}</div></article>`}).join('')||`<div class="v7Empty"><span>🌱</span><h3>Sin productos para vender</h3><p>Necesitas stock confirmado en tu Inventario propio.</p></div>`}</section>`;
    $all('[data-sale-type]').forEach(b=>b.addEventListener('click',()=>{saleType=b.dataset.saleType;saleCart={};saleManualPrices={};renderRepresentativeSalesV7();}));
    const group=$('#repSaleGroup'); if(group)group.addEventListener('change',()=>{if(manualCount()){const keep=window.confirm(`Hay ${manualCount()} producto(s) con precio manual.\n\nAceptar: mantener precios manuales.\nCancelar: reemplazar todos con el grupo.`);if(!keep)saleManualPrices={};}saleSelectedGroup=group.value||null;renderRepresentativeSalesV7();});
    bindStableSearch('#v7SaleSearch','#mainArea .v7ProductCard',value=>{saleSearch=value;});$all('[data-sale-plus]').forEach(b=>b.addEventListener('click',()=>changeSaleQty(b.dataset.salePlus,1)));$all('[data-sale-minus]').forEach(b=>b.addEventListener('click',()=>changeSaleQty(b.dataset.saleMinus,-1)));$all('[data-rep-edit-price]').forEach(b=>b.addEventListener('click',()=>openRepPriceEditor(b.dataset.repEditPrice)));$all('.v7ConfigureSalePrice').forEach(b=>b.addEventListener('click',()=>openOwnPriceEditor(b.dataset.id)));renderSaleCartBar();
  }

  async function saveV7Client(data){
    let phone = window.normalizePhoneV723 ? normalizePhoneV723(data.phone || '') : String(data.phone || '').trim();
    if (window.findOrCreateClientQuick) return findOrCreateClientQuick(data.name, phone, data.customerType, data, {matchExisting:false});
    const row={id:uid('cli'),createdAt:Date.now(),...data,phone,updatedAt:Date.now()};
    await DB.put('clients',row); const idx=AppState.clients.findIndex(c=>c.id===row.id);if(idx>=0)AppState.clients[idx]=row;else AppState.clients.push(row);return row;
  }

  function openSaleCheckoutV7(){
    const items = saleItems(); const total = saleTotal();
    if (!items.length) return showToast('Selecciona al menos un producto.', 'error');
    if (items.some(i => Number(i.unitPrice || 0) <= 0) || total <= 0) return showToast('Todos los productos deben tener un precio de venta válido.', 'error');
    const initialCommercialValidation = window.validateSaleItemsV807 ? validateSaleItemsV807(items,{roleCode:window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole,seller:true}) : {allowed:true,evaluations:[],blocked:[]};
    if (!initialCommercialValidation.allowed) return showToast(initialCommercialValidation.blocked.flatMap(row=>row.issues).map(issue=>issue.message).filter((value,index,array)=>array.indexOf(value)===index).join(' '), 'error');
    const discounts=items.reduce((s,i)=>s+Number(i.discountAmount||0),0); const surcharges=items.reduce((s,i)=>s+Number(i.surchargeAmount||0),0);
    const operation = { id: uid('sale'), documentNumber: '', client: null, sale: null, submitting: false, validatedItems: items, commercialValidation: initialCommercialValidation };
    openSheet(`
      <h2>Confirmar venta <span class="x" id="closeSheet">✕</span></h2>
      <div class="v7CartList">${items.map(i => `<div class="priceLine ${i.priceSource}"><span><strong>${escapeHtml(i.productName)} ${salePriceBadgeV7({source:i.priceSource,sign:i.priceAdjustmentType})}</strong><small>${i.qty} × ${fmtMoney(i.unitPrice)} · ${salePriceLabelV7({source:i.priceSource,sign:i.priceAdjustmentType,adjustmentAmount:i.priceAdjustmentAmount,groupName:i.groupName})}</small>${i.manualPriceReason?`<small>${escapeHtml(i.manualPriceReason)}</small>`:''}</span><b>${fmtMoney(i.subtotal)}</b></div>`).join('')}</div>
      ${(discounts||surcharges)?`<div class="priceSummaryBox"><span>Rebajas: <b>${fmtMoney(discounts)}</b></span><span>Recargos: <b>${fmtMoney(surcharges)}</b></span></div>`:''}
      ${window.validateSaleItemsV807 ? `<div class="nv807CheckoutPolicy"><span class="nv807PolicyDot"></span><div><strong>Reglas comerciales verificadas</strong><small>Margen, precio mínimo y descuento autorizados para tu rol.</small></div></div>` : ''}
      <div class="v7TotalLine"><span>Total a cobrar</span><strong>${fmtMoney(total)}</strong></div>
      <div id="v7PaymentSummaryV826">${window.paymentChoiceSummaryV826 ? paymentChoiceSummaryV826(null,total) : ''}</div>
      <div class="v7CashNotice">Al continuar elegirás Efectivo, QR / transferencia o Crédito. El recibo no incorpora el QR.</div>
      <div class="sectiontitle2"><span>Cliente</span></div>
      <div class="field"><label>Nombre *</label><div class="clientAutocompleteV802"><div class="clientInputRow"><input id="v7ClientName" autocomplete="off" placeholder="Nombre del cliente o tienda"><button type="button" class="miniClientPick hidden" id="pickRepClientV723" aria-controls="v7ClientSuggestionsV802" aria-expanded="false"></button></div><div id="v7ClientSuggestionsV802" class="clientSuggestionsV802 hidden"></div></div></div>
      <div class="field"><label>WhatsApp</label><div class="clientInputRow"><input id="v7ClientPhone" inputmode="tel" autocomplete="off"><button type="button" class="waIconBtnV723" id="v7ClientWaV723" aria-label="Abrir WhatsApp" title="Abrir WhatsApp" aria-haspopup="dialog">${whatsappButtonLabelV725()}</button></div></div>
      <input type="hidden" id="v7ClientType" value="${saleType === 'reseller_wholesale' ? 'wholesale' : 'unit'}">
      ${saleType === 'reseller_wholesale' ? `<button type="button" class="btn outline block" id="registerRepWholesaleV725">Registrar datos de mayorista</button>` : ''}
      <details class="v7OptionalDetails"><summary>Datos opcionales del cliente</summary><div class="field"><label>Dirección</label><input id="v7ClientAddress"></div><div class="field"><label>Ciudad</label><input id="v7ClientCity"></div><div class="field"><label>Dato de ubicación</label><input id="v7ClientLocation"></div><div class="field"><label>Observaciones</label><textarea id="v7ClientNotes"></textarea></div></details>
      <div class="actions stickyActions"><button class="btn block" id="confirmSaleV7">Elegir forma de pago</button></div>
    `, (overlay, close) => {
      $('#closeSheet', overlay).addEventListener('click', () => { if (!operation.submitting) close(); });
      const fillClientV723 = (c) => {
        if (!c) return;
        operation.client = c;
        $('#v7ClientName', overlay).value = c.name || '';
        $('#v7ClientPhone', overlay).value = c.phone || '';
        $('#v7ClientAddress', overlay).value = c.address || '';
        $('#v7ClientCity', overlay).value = c.city || '';
        $('#v7ClientLocation', overlay).value = c.locationLabel || c.location || '';
        $('#v7ClientNotes', overlay).value = c.notes || '';
        let rebuildForBenefit = false;
        if (c.priceGroupId && c.priceGroupId !== saleSelectedGroup) {
          const g = AppState.priceGroups.find(x => x.id === c.priceGroupId);
          if (g && window.confirm(`Este cliente tiene beneficio/grupo: ${g.name}. ¿Aplicarlo a esta venta?`)) { saleSelectedGroup = c.priceGroupId; rebuildForBenefit = true; }
        }
        const personalPct = Number(c.customDiscountPercent || 0);
        const benefitActive = !c.benefitUntil || new Date(`${c.benefitUntil}T23:59:59`).getTime() >= Date.now();
        if (personalPct > 0 && benefitActive && window.confirm(`Este cliente tiene ${personalPct}% de descuento personal adicional. ¿Aplicarlo a esta venta?`)) {
          const proposed = {};
          const blockedMessages = [];
          Object.keys(saleCart).forEach(productId => {
            const product = AppState.products.find(p => p.id === productId); if (!product) return;
            const reference = groupedSalePrice(product);
            const manualPrice = roundBs(Math.max(0, reference * (1 - personalPct / 100)));
            const reason = c.benefitNote || `Beneficio personal ${personalPct}%`;
            const evaluation = window.evaluateCommercialPriceV807 ? evaluateCommercialPriceV807(product, manualPrice, reference, { roleCode: window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole, seller: true, reason }) : { allowed: true };
            if (!evaluation.allowed) blockedMessages.push(...(evaluation.issues || []).map(issue => `${product.name}: ${issue.message}`));
            else proposed[productId] = { manualPrice, mode: 'client_benefit', value: personalPct, reason, commercialRuleStatus: evaluation.status, commercialMarginPercent: evaluation.marginPercent, commercialMinimumPrice: evaluation.minimumPrice, commercialDiscountPercent: evaluation.discountPercent, commercialRoleCode: evaluation.roleCode };
          });
          if (blockedMessages.length) showToast([...new Set(blockedMessages)].join(' '), 'error');
          else { Object.assign(saleManualPrices, proposed); rebuildForBenefit = true; }
        }
        if (rebuildForBenefit) { AppState.lastClient = c; close(); setTimeout(openSaleCheckoutV7, 80); }
      };
      const clearClientV131 = () => { operation.client = null; };
      window.bindCheckoutClientIndicatorV131?.({
        input: $('#v7ClientName', overlay),
        button: $('#pickRepClientV723', overlay),
        list: $('#v7ClientSuggestionsV802', overlay),
        onTyping: () => {
          if (operation.client && $('#v7ClientPhone', overlay).value === (operation.client.phone || '')) $('#v7ClientPhone', overlay).value = '';
          clearClientV131();
        },
        onSelect: fillClientV723
      });
      $('#v7ClientPhone', overlay).addEventListener('input', clearClientV131);
      if ($('#registerRepWholesaleV725', overlay)) $('#registerRepWholesaleV725', overlay).addEventListener('click', () => { window._afterClientSaved = fillClientV723; openClientForm(null, { name: $('#v7ClientName', overlay).value.trim(), phone: $('#v7ClientPhone', overlay).value.trim(), customerType: 'wholesale' }); });
      $('#v7ClientWaV723', overlay).addEventListener('click', () => openWhatsAppV723($('#v7ClientPhone', overlay).value, $('#v7ClientName', overlay).value));
      const renderPaymentChoiceV826=()=>{const box=$('#v7PaymentSummaryV826',overlay);if(!box)return;box.innerHTML=window.paymentChoiceSummaryV826?paymentChoiceSummaryV826(operation.paymentChoice,total):'';box.querySelector('.nv826ChangePayment')?.addEventListener('click',async()=>{const choice=await openPaymentMethodSelectorV826({total,clientName:$('#v7ClientName',overlay).value.trim()||'Cliente',qrUrl:window.paymentQrSourceV826?paymentQrSourceV826():'',initial:operation.paymentChoice});if(choice){operation.paymentChoice=choice;renderPaymentChoiceV826();$('#confirmSaleV7',overlay).textContent='Confirmar venta';}});};
      renderPaymentChoiceV826();
      $('#confirmSaleV7', overlay).addEventListener('click', async () => {
        if (operation.submitting) return; const name = $('#v7ClientName', overlay).value.trim(); if (!name) return showToast('Ingresa el nombre del cliente.', 'error'); if (!navigator.onLine) return showToast('Se necesita internet para registrar la venta.', 'error');
        const btn = $('#confirmSaleV7', overlay);
        if (!operation.paymentChoice) { const choice=await openPaymentMethodSelectorV826({total,clientName:name,qrUrl:window.paymentQrSourceV826?paymentQrSourceV826():''}); if(!choice)return; operation.paymentChoice=choice;renderPaymentChoiceV826();btn.textContent='Confirmar venta';return; }
        operation.submitting = true; btn.disabled = true; btn.textContent = 'Verificando stock y guardando…';
        try {
          const productRefresh = await syncCloudProductsToLocal(); if (productRefresh && productRefresh.ok === false) throw new Error(productRefresh.message);
          operation.validatedItems = saleItems();
          operation.commercialValidation = window.validateSaleItemsV807 ? validateSaleItemsV807(operation.validatedItems,{roleCode:window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole,seller:true}) : {allowed:true,evaluations:[],blocked:[]};
          if (!operation.commercialValidation.allowed) throw new Error(operation.commercialValidation.blocked.flatMap(row=>row.issues).map(issue=>issue.message).filter((value,index,array)=>array.indexOf(value)===index).join(' '));
          for (const item of operation.validatedItems) { const current = AppState.products.find(p => p.id === item.productId); if (!current || Number(current.stock || 0) < Number(item.qty || 0)) throw new Error(`Stock insuficiente para ${item.productName}. Actualiza el carrito y vuelve a intentarlo.`); }
          if (!operation.client) operation.client = await saveV7Client({ name, phone: $('#v7ClientPhone', overlay).value.trim(), customerType: $('#v7ClientType', overlay).value, address: $('#v7ClientAddress', overlay).value.trim(), city: $('#v7ClientCity', overlay).value.trim(), locationLabel: $('#v7ClientLocation', overlay).value.trim(), notes: $('#v7ClientNotes', overlay).value.trim() });
          if (!operation.documentNumber) { const num = await nextDocumentNumberV7('NV-VTA'); if (!num.ok) throw new Error(num.message); operation.documentNumber = num.number; }
          if (!operation.sale) { const paymentChoice=operation.paymentChoice||{method:'cash',amountPaid:total,paymentStatus:'paid',verificationStatus:'not_required'}; const paidNow=roundBs(Math.min(total,Math.max(0,Number(paymentChoice.amountPaid||0)))); const pendingNow=roundBs(Math.max(0,total-paidNow)); operation.sale = { id: operation.id, documentNumber: operation.documentNumber, receiptNumber: operation.documentNumber, type: saleType, role: AppState.session.roleName, sellerId: AppState.session.onlineUserId || AppState.session.userId, sellerName: AppState.session.fullName, sellerBusinessName: window.myCommercialProfile ? (myCommercialProfile().businessName || '') : '', sellerQrUrl: window.myCommercialProfile ? (myCommercialProfile().qrUrl || '') : '', sellerReceiptMessage: window.myCommercialProfile ? (myCommercialProfile().receiptMessage || '') : '', groupId: saleSelectedGroup, groupName: saleSelectedGroup ? ((AppState.priceGroups.find(g=>g.id===saleSelectedGroup)||{}).name||'') : null, items: operation.validatedItems, total, originalTotal: operation.validatedItems.reduce((s,i)=>s+i.originalSubtotal,0), discountTotal: discounts, surchargeTotal: surcharges, commercialRulesVersion:'8.0.7', commercialCompliance:{status:operation.commercialValidation.warnings?.length?'warning':'allowed',roleCode:window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole,minimumMargins:operation.commercialValidation.evaluations?.map(e=>({productId:e.productId,marginPercent:e.marginPercent,minimumPrice:e.minimumPrice,discountPercent:e.discountPercent,status:e.status}))||[]}, sellerProfit: linkedSellerV801()?0:operation.validatedItems.reduce((sum, item) => sum + Number(item.profit || 0), 0), stockOwnerUserId:AppState.session.stockOwnerUserId||null, stockPointId:AppState.session.stockPointId||null, regionName:AppState.session.regionName||'', operationCity:AppState.session.operationCity||AppState.session.city||'', linkedSeller:linkedSellerV801(), clientId: operation.client.id, clientName: operation.client.name, clientPhone: operation.client.phone, clientCity: operation.client.city || '', clientAddress: operation.client.address || '', clientBusinessName: operation.client.businessName || '', customerType: operation.client.customerType || '', paymentMethod: paymentChoice.method, paymentStatus: paymentChoice.paymentStatus || (pendingNow>0 ? (paidNow>0?'partial':'pending') : 'paid'), paymentVerificationStatus:paymentChoice.verificationStatus||'not_required', paymentVerificationMode:paymentChoice.verificationMode||'', paymentProvider:paymentChoice.provider||'', paymentReference:paymentChoice.reference||'', paymentConfirmedAt:paymentChoice.confirmedAt||null, amountPaid: paidNow, pendingBalance: pendingNow, pendingReason: pendingNow>0 ? (paymentChoice.pendingReason||'Saldo pendiente') : '', date: Date.now(), syncStatus: 'cloud' }; }
          await DB.put('sales', operation.sale); await Promise.all([syncCloudProductsToLocal().catch(() => null), window.syncCloudSalesToLocal ? syncCloudSalesToLocal().catch(() => null) : Promise.resolve()]); if (!AppState.sales.some(s => s.id === operation.sale.id)) AppState.sales.push(operation.sale); close(); saleCart = {}; saleManualPrices = {}; showToast('Venta registrada y stock actualizado.'); try { if (!window.openV7ReceiptPreview && window.ensureDocumentsV7ModuleV9) await ensureDocumentsV7ModuleV9(); } catch (_) {} if (window.openV7ReceiptPreview) openV7ReceiptPreview(operation.sale, 'sale'); renderRepresentativeSalesV7();
        } catch (err) { operation.submitting = false; btn.disabled = false; btn.textContent = 'Reintentar la misma operación'; const message = window.messageFromError ? messageFromError(err, 'No se pudo guardar la venta.') : (err.message || 'No se pudo guardar la venta.'); showToast(message, 'error'); }
      });
    });
  }

  function renderVenderV7(){return isAdmin()?originalRenderVender():renderRepresentativeSalesV7();}
  Object.assign(window,{renderInventario:renderInventarioV7,renderVender:renderVenderV7,renderRepresentativeInventoryV7,renderRepresentativeSalesV7,openOwnPriceEditor});
})();
