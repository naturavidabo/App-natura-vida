/* sales.js — Venta con precios flexibles por producto.
   V8.2.11: ventas verificables, descuentos preparados por IA y selector de pago premium. */

let _saleType = 'unit';
let _nvWhOpen = null;
let _saleSelectedGroup = null;
let _saleSearch = '';
let _cart = {};       // { productId: qty }
let _cartPrices = {}; // { productId: manual pricing entry }
let _saleDraftV827 = null; // Borrador preparado por IA; nunca se guarda automáticamente.


/* V8.2.9 — Selector compacto de forma de pago y preparación para verificación bancaria. */
function paymentMethodLabelV826(method) {
  return ({ cash: 'Efectivo', qr: 'QR / transferencia', credit: 'A crédito' })[String(method || '')] || 'Sin definir';
}

function paymentStatusLabelV826(status) {
  return ({ paid: 'Pagado', partial: 'Pago parcial', pending: 'Pendiente', verified: 'Verificado', pending_verification: 'Esperando confirmación' })[String(status || '')] || String(status || 'Pendiente');
}

function paymentQrSourceV826() {
  const profile = window.myCommercialProfile ? myCommercialProfile() : null;
  return String(profile?.qrUrl || AppState?.settings?.paymentQrUrl || '');
}

function paymentChoiceSummaryV826(choice, total) {
  if (!choice) return '';
  const paid = Number(choice.amountPaid || 0);
  const pending = Math.max(0, Number(total || 0) - paid);
  return `<div class="nv826PaymentSummary ${escapeHtml(choice.method || '')}"><span>${escapeHtml(paymentMethodLabelV826(choice.method))}</span><strong>${escapeHtml(paymentStatusLabelV826(choice.paymentStatus))}</strong><small>Pagado ${fmtMoney(paid)}${pending > .009 ? ` · Saldo ${fmtMoney(pending)}` : ''}</small><button type="button" class="nv826ChangePayment">Cambiar</button></div>`;
}


/* V8.2.9 — Persistencia verificable: el recibo solo depende de una venta confirmada. */
function saleStageLabelV829(stage) {
  return ({stock:'verificación de stock',client:'registro del cliente',number:'numeración del recibo',save:'guardado de la venta',refresh:'actualización de datos',receipt:'apertura del recibo'})[stage] || 'registro de la venta';
}

function saleErrorHtmlV829(message, operation) {
  const stage = saleStageLabelV829(operation?.stage);
  const id = String(operation?.id || 'sin identificador');
  return `<div class="nv829SaleError"><strong>No se pudo completar la operación</strong><span>Falla durante: ${escapeHtml(stage)}.</span><p>${escapeHtml(message)}</p><small>ID de control: ${escapeHtml(id)}. No vuelvas a crear otra venta hasta verificar esta misma operación.</small></div>`;
}

async function verifyCloudSaleV829(saleId) {
  if (!saleId || !navigator.onLine) return { ok:false, sale:null };
  try {
    if (window.findCloudSaleById) return await findCloudSaleById(saleId);
    const sb = window.getSupabaseClient ? getSupabaseClient() : null;
    if (!sb) return { ok:false, sale:null };
    const { data, error } = await sb.from('sales').select('*').eq('id', String(saleId)).maybeSingle();
    return error ? { ok:false, sale:null, message:messageFromError(error) } : { ok:true, sale:data || null };
  } catch (error) { return { ok:false, sale:null, message:String(error?.message || error || '') }; }
}

async function openSaleReceiptSafeV829(sale) {
  try {
    if (!window.openV7ReceiptPreview && window.ensureDocumentsV7ModuleV9) {
      await ensureDocumentsV7ModuleV9();
    }
    if (window.openV7ReceiptPreview) { openV7ReceiptPreview(sale, 'sale'); return {ok:true}; }
    throw new Error('El módulo visual del recibo no está disponible.');
  } catch (error) {
    console.error('NV_RECEIPT_PREVIEW_ERROR', error);
    return {ok:false, message:String(error?.message || error || 'No se pudo abrir el recibo.')};
  }
}

function paymentIconV8211(type){
  const icons={
    cash:'<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="10" width="38" height="28" rx="7"/><circle cx="24" cy="24" r="7"/><path d="M10 17h5M33 31h5"/></svg>',
    qr:'<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="7" width="13" height="13" rx="2"/><rect x="28" y="7" width="13" height="13" rx="2"/><rect x="7" y="28" width="13" height="13" rx="2"/><path d="M29 29h5v5h-5zM36 29h5M36 36h5v5M28 39h5"/></svg>',
    credit:'<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="9" width="34" height="32" rx="7"/><path d="M7 18h34M15 6v7M33 6v7M15 27h7M27 27h7M15 34h7"/></svg>'
  };return icons[type]||icons.cash;
}

function openPaymentMethodSelectorV826(options = {}) {
  const total = roundBs(Number(options.total));
  if (!Number.isFinite(total) || total <= 0) return Promise.resolve(null);
  const clientName = String(options.clientName || 'Cliente ocasional');
  const qrUrl = String(options.qrUrl || paymentQrSourceV826()).trim();
  const initial = options.initial || {};
  const alreadyPartial = !options.fullOnly && initial.amountPaid != null && Number(initial.amountPaid) >= 0 && Number(initial.amountPaid) < total;
  let partial = alreadyPartial;
  return new Promise(resolve => {
    openSheet(`
      <div class="nv8211PaymentHead"><div><h2>Pagar</h2></div><button class="x" id="closeSheet" type="button" aria-label="Cerrar">✕</button></div>
      <div class="nv826PaymentIntro"><span><small>Cliente</small><strong>${escapeHtml(clientName)}</strong></span><span><small>Total</small><b>${fmtMoney(total)}</b></span></div>
      <div class="loginLinks">
        <button class="secondaryActionBtn ${options.fullOnly?'hidden':''}" type="button" id="nvPayShowPartial" aria-controls="nv826CashPanel" aria-expanded="${alreadyPartial}">Saldo por cobrar</button>
        ${qrUrl ? '<button class="secondaryActionBtn" type="button" id="nvPayShowQr" aria-controls="nvPayQr" aria-expanded="false">Mostrar QR</button>' : ''}
      </div>
      <section id="nv826CashPanel" class="nv826PaymentPanel ${alreadyPartial ? '' : 'hidden'}">
        <div class="field"><label for="nv826CashAmount">Monto recibido</label><input id="nv826CashAmount" type="number" inputmode="decimal" min="0.01" max="${total}" step="0.01" value="${alreadyPartial && Number(initial.amountPaid)>0 ? Number(initial.amountPaid) : ''}" placeholder="Bs 0,00"></div>
        <div class="nv11PendingLine" id="nv11PendingCash" aria-live="polite"></div>
      </section>
      ${qrUrl ? `<section id="nvPayQr" class="nv826PaymentPanel hidden"><div class="nv826QrStage"><img src="${escapeHtml(qrUrl)}" alt="QR para cobrar la venta" loading="lazy" decoding="async"></div>
        <button class="btn outline block" id="nvPayRecordQr" type="button">Registrar pago completo por QR</button></section>` : ''}
      <div id="nv826PaymentValidation" class="nv826PaymentValidation" role="status"></div>
      <div class="actions two"><button class="btn outline" id="nv826CancelPayment" type="button">Cancelar</button><button class="btn" id="nv826ApplyPayment" type="button">Pagar ${fmtMoney(total)}</button></div>
    `, (overlay, close) => {
      const el = id => overlay.querySelector('#'+id);
      const validation = el('nv826PaymentValidation'), amount = el('nv826CashAmount'), summary = el('nv11PendingCash'), pay = el('nv826ApplyPayment');
      const partialButton = el('nvPayShowPartial'), partialPanel = el('nv826CashPanel');
      const qrButton = el('nvPayShowQr'), qrPanel = el('nvPayQr'), qrPay = el('nvPayRecordQr');
      let settled = false;
      let qrVisible = false;
      const finish = result => { if (settled) return; settled = true; close(); resolve(result); };
      el('closeSheet').onclick = el('nv826CancelPayment').onclick = () => finish(null);
      overlay.addEventListener('click', event => { if (event.target === overlay) finish(null); }, true);

      const readAmount = () => {
        if (!amount.value.trim()) return null;
        const number = Number(amount.value);
        return Number.isFinite(number) ? roundBs(number) : null;
      };
      const update = () => {
        const paid = readAmount(), valid = paid !== null && paid > 0 && paid <= total;
        const due = valid ? roundBs(total - paid) : total;
        summary.textContent = !valid ? '' : due > 0 ? 'Saldo por cobrar: '+fmtMoney(due) : 'Pago completo';
        summary.classList.toggle('debt', valid && due > 0);
        pay.textContent = partial && due > 0 ? 'Registrar abono' : 'Pagar '+fmtMoney(total);
        pay.disabled = partial && !valid;
        if (qrPay) qrPay.classList.toggle('hidden',partial);
      };
      partialButton.onclick = () => {
        partial = !partial;
        partialPanel.classList.toggle('hidden',!partial);
        partialButton.setAttribute('aria-expanded',String(partial));
        validation.textContent = '';
        update();
        if (partial) amount.focus();
      };
      amount.addEventListener('input', () => { validation.textContent = ''; update(); });
      if (qrButton && qrPanel && qrPay) {
        qrButton.onclick = () => {
          qrVisible = !qrVisible;
          qrPanel.classList.toggle('hidden',!qrVisible);
          qrButton.setAttribute('aria-expanded',String(qrVisible));
          qrButton.textContent = qrVisible ? 'Ocultar QR' : 'Mostrar QR';
        };
        qrPay.onclick = () => {
          if (partial || !qrVisible) return;
          // Registro manual elegido por el operador, no verificación bancaria.
          finish({method:'qr',amountPaid:total,paymentStatus:'paid',verificationStatus:'not_required',verificationMode:'manual'});
        };
      }
      pay.onclick = () => {
        const paid = partial ? readAmount() : total;
        if (paid === null || paid <= 0 || paid > total) {
          validation.textContent = 'Ingresa cuánto recibiste, sin superar el total.';
          return;
        }
        const due = roundBs(total-paid);
        finish({method:'cash',amountPaid:paid,paymentStatus:due>0?'partial':'paid',
          pendingReason:due>0?'Saldo pendiente':'',verificationStatus:'not_required'});
      };
      update();
    });
  });
}

function cartCount() {
  return Object.values(_cart).reduce((s, q) => s + Number(q || 0), 0);
}

function sellerMode() {
  return window.isReseller && isReseller();
}

function applyPercentGroup(base, groupId) {
  const g = AppState.priceGroups.find(pg => pg.id === groupId);
  const cleanBase = roundBs(base);
  if (!g) return cleanBase;
  const pct = Number(g.percent) || 0;
  if (g.mode === 'discount') return roundBs(Math.max(0, cleanBase - (cleanBase * pct / 100)));
  return roundBs(cleanBase + (cleanBase * pct / 100));
}

function saleGroupInfoV7(groupId) {
  return AppState.priceGroups.find(pg => pg.id === groupId) || null;
}

function saleManualEntryV7(entry) {
  if (!entry) return null;
  if (typeof entry === 'number') return { manualPrice: roundBs(entry), mode: 'final', value: roundBs(entry), reason: '' };
  const price = Number(entry.manualPrice ?? entry.price ?? entry.unitPrice ?? entry.value);
  if (!Number.isFinite(price) || price <= 0) return null;
  return Object.assign({}, entry, { manualPrice: roundBs(price) });
}

function basePriceForModeV7(product, saleType, isSeller) {
  if (isSeller) {
    if (saleType === 'reseller_wholesale') return roundBs(resellerLocalWholesalePrice(product) || marketPrice(product) || publicPrice(product));
    return roundBs(resellerLocalUnitPrice(product) || publicPrice(product) || marketPrice(product));
  }
  if (saleType === 'unit') return roundBs(unitPrice(product));
  if (saleType === 'representative_transfer') return roundBs(representativePrice(product));
  return roundBs(marketPrice(product));
}

function groupPriceForModeV7(product, saleType, groupId, isSeller) {
  const base = basePriceForModeV7(product, saleType, isSeller);
  if (!groupId) return base;
  if (isSeller) return applyPercentGroup(base, groupId);
  if (saleType === 'market' || saleType === 'representative_transfer') return priceForGroup(product, groupId);
  return base;
}

function buildSalePriceBreakdownV7(product, opts = {}) {
  const saleType = opts.saleType || _saleType;
  const groupId = opts.groupId || null;
  const manual = saleManualEntryV7(opts.manual);
  const isSeller = !!opts.seller;
  const basePrice = roundBs(Number(opts.basePrice ?? basePriceForModeV7(product, saleType, isSeller)) || 0);
  const groupPrice = roundBs(Number(opts.groupPrice ?? groupPriceForModeV7(product, saleType, groupId, isSeller)) || 0);
  const referencePrice = groupId ? groupPrice : basePrice;
  const unitPrice = manual ? roundBs(manual.manualPrice) : referencePrice;
  const diffFromBase = roundBs(unitPrice - basePrice);
  const diffFromReference = roundBs(unitPrice - referencePrice);
  let source = 'normal';
  if (manual) source = 'manual';
  else if (groupId && Math.abs(groupPrice - basePrice) > 0.0001) source = 'group';
  const sign = diffFromBase < 0 ? 'discount' : diffFromBase > 0 ? 'surcharge' : 'none';
  return {
    basePrice,
    groupPrice,
    referencePrice,
    unitPrice,
    manual,
    source,
    sign,
    groupId: groupId || null,
    groupName: groupId ? ((saleGroupInfoV7(groupId) || {}).name || '') : '',
    adjustmentAmount: roundBs(Math.abs(diffFromBase)),
    adjustmentSigned: diffFromBase,
    referenceAdjustmentSigned: diffFromReference,
    adjustmentPercent: basePrice ? roundBs((diffFromBase / basePrice) * 100) : 0,
    manualReason: manual ? (manual.reason || '') : ''
  };
}

function salePriceBadgeV7(b) {
  if (!b) return '';
  if (b.source === 'manual') {
    const cls = b.sign === 'discount' ? 'discount' : b.sign === 'surcharge' ? 'surcharge' : 'manual';
    return `<span class="priceBadge ${cls}">Manual</span>`;
  }
  if (b.source === 'group') return `<span class="priceBadge group">Grupo</span>`;
  return '';
}

function salePriceLabelV7(b) {
  if (!b) return 'Normal';
  if (b.source === 'manual') {
    if (b.sign === 'discount') return `Manual · rebaja ${fmtMoney(b.adjustmentAmount)}`;
    if (b.sign === 'surcharge') return `Manual · recargo ${fmtMoney(b.adjustmentAmount)}`;
    return 'Manual';
  }
  if (b.source === 'group') return `Grupo${b.groupName ? ': ' + b.groupName : ''}`;
  return 'Normal';
}

function openSalePriceEditorV7(options = {}) {
  const p = options.product;
  if (!p) return;
  const current = options.breakdown || buildSalePriceBreakdownV7(p, options);
  const existing = saleManualEntryV7(options.manual) || null;
  openSheet(`
    <h2>Editar precio <span class="x" id="closeSheet">✕</span></h2>
    <div class="v7ProductMini"><div>${p.photo ? `<img src="${escapeHtml(p.photo)}" alt="" loading="lazy" decoding="async">` : 'NV'}</div><span><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.category || 'General')}</small></span></div>
    <div class="manualPriceGrid v802EditablePriceGrid v826PriceReferenceGrid">
      <div><span>Precio de lista</span><strong>${fmtMoney(current.basePrice)}</strong></div>
      <div><span>Precio por grupo</span><strong>${fmtMoney(current.groupPrice)}</strong></div>
      <div><span>Precio actual</span><strong>${fmtMoney(current.unitPrice)}</strong></div>
    </div>
    <div class="field-row v826AdjustmentRow">
      <div class="field v826NeutralField"><label>Tipo de ajuste</label><select id="manualMode"><option value="final">Precio final</option><option value="discount_amount">Rebaja Bs</option><option value="discount_percent">Rebaja %</option><option value="surcharge_amount">Recargo Bs</option><option value="surcharge_percent">Recargo %</option></select></div>
      <div class="field v826NeutralField hidden" id="manualValueField"><label>Valor del ajuste</label><input id="manualValue" type="number" inputmode="decimal" step="0.01" value=""></div>
    </div>
    <div class="field v826ManualPriceField" id="manualFinalField"><label>Precio final manual</label><input id="manualFinal" type="number" inputmode="decimal" step="0.01" value="${existing ? existing.manualPrice : current.unitPrice}"><small>Solo este campo usa naranja porque es el valor intervenido manualmente.</small></div>
    <div class="v826CalculatedPrice hidden" id="manualCalculatedField"><span>Precio final calculado</span><strong id="manualCalculatedValue">${fmtMoney(existing ? existing.manualPrice : current.unitPrice)}</strong><small>Se calcula automáticamente según el tipo de ajuste.</small></div>
    <div class="field"><label>Motivo del ajuste</label><input id="manualReason" value="${escapeHtml(existing ? (existing.reason || '') : '')}" placeholder="Ej.: entrega, cliente antiguo, promoción"></div>
    ${window.promotionOptionsHtmlV807 ? promotionOptionsHtmlV807(p, current.referencePrice) : ''}
    <div class="v7PricePreview"><span>Diferencia frente al precio de lista</span><strong id="manualDiff"></strong></div>
    <div id="nv807PriceRulePreview" class="nv807ComplianceBox"></div>
    <div class="actions two"><button class="btn outline" id="resetManualPrice">Restablecer precio del grupo</button><button class="btn" id="applyManualPrice">Aplicar</button></div>
  `, (overlay, close) => {
    const mode = $('#manualMode', overlay);
    const value = $('#manualValue', overlay);
    const final = $('#manualFinal', overlay);
    const reason = $('#manualReason', overlay);
    const valueField = $('#manualValueField', overlay);
    const finalField = $('#manualFinalField', overlay);
    const calculatedField = $('#manualCalculatedField', overlay);
    const calculatedValue = $('#manualCalculatedValue', overlay);
    if (existing && existing.mode) mode.value = existing.mode;
    if (existing && existing.rawValue != null) value.value = existing.rawValue;
    const reference = current.groupId ? current.groupPrice : current.basePrice;
    function computeFinalFromAdjustment() {
      const v = Number(value.value || 0);
      let next = Number(final.value || 0);
      if (mode.value === 'final') next = Number(final.value || 0);
      if (mode.value === 'discount_amount') next = reference - v;
      if (mode.value === 'discount_percent') next = reference - (reference * v / 100);
      if (mode.value === 'surcharge_amount') next = reference + v;
      if (mode.value === 'surcharge_percent') next = reference + (reference * v / 100);
      if (mode.value !== 'final') final.value = Math.max(0, roundBs(next));
      if (calculatedValue) calculatedValue.textContent = fmtMoney(Math.max(0, roundBs(next)));
      updateDiff();
    }
    function syncModeFields() {
      const isFinal = mode.value === 'final';
      valueField?.classList.toggle('hidden', isFinal);
      finalField?.classList.toggle('hidden', !isFinal);
      calculatedField?.classList.toggle('hidden', isFinal);
      if (!isFinal) computeFinalFromAdjustment();
    }
    function updateDiff() {
      const price = roundBs(Number(final.value || 0));
      const diff = roundBs(price - current.basePrice);
      const el = $('#manualDiff', overlay);
      if (el) {
        if (diff > 0) el.textContent = `Recargo ${fmtMoney(diff)}`;
        else if (diff < 0) el.textContent = `Rebaja ${fmtMoney(Math.abs(diff))}`;
        else el.textContent = 'Sin diferencia';
      }
      if (window.evaluateCommercialPriceV807 && window.commercialRulePreviewHtmlV807) {
        const evaluation = evaluateCommercialPriceV807(p, price, current.referencePrice, {
          roleCode: window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole,
          seller: sellerMode(),
          reason: reason.value.trim(),
          override: existing?.commercialOverride === true
        });
        const preview = $('#nv807PriceRulePreview', overlay);
        if (preview) preview.innerHTML = commercialRulePreviewHtmlV807(evaluation);
      }
    }
    $('#closeSheet', overlay).addEventListener('click', close);
    mode.addEventListener('change', () => { if (mode.value === 'final') value.value = ''; syncModeFields(); computeFinalFromAdjustment(); });
    value.addEventListener('input', computeFinalFromAdjustment);
    final.addEventListener('input', () => { mode.value = 'final'; value.value = ''; syncModeFields(); updateDiff(); });
    reason.addEventListener('input', updateDiff);
    syncModeFields();
    $all('.nv807PromoApply', overlay).forEach(button => button.addEventListener('click', () => {
      const promotion = window.getPromotionsV807 ? getPromotionsV807().find(row => row.id === button.dataset.promoId) : null;
      if (!promotion) return;
      const nextPrice = window.promotionPriceV807 ? promotionPriceV807(promotion, current.referencePrice) : roundBs(current.referencePrice * (1 - Number(promotion.discountPercent || 0) / 100));
      mode.value = 'discount_percent';
      value.value = Number(promotion.discountPercent || 0);
      final.value = nextPrice;
      reason.value = promotion.note || `Promoción: ${promotion.name}`;
      syncModeFields();
      updateDiff();
    }));
    $('#resetManualPrice', overlay).addEventListener('click', () => { if (typeof options.onReset === 'function') options.onReset(); close(); });
    $('#applyManualPrice', overlay).addEventListener('click', () => {
      const manualPrice = roundBs(Number(final.value || 0));
      if (!Number.isFinite(manualPrice) || manualPrice <= 0) return showToast('Ingresa un precio final válido.', 'error');
      let commercialEvaluation = window.evaluateCommercialPriceV807 ? evaluateCommercialPriceV807(p, manualPrice, current.referencePrice, {
        roleCode: window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole,
        seller: sellerMode(),
        reason: reason.value.trim()
      }) : { allowed: true, issues: [], status: 'allowed' };
      let commercialOverride = false;
      if (!commercialEvaluation.allowed) {
        if (!commercialEvaluation.canOverride) {
          return showToast(commercialEvaluation.issues?.[0]?.message || 'Este precio no está autorizado por las reglas comerciales.', 'error');
        }
        if (!reason.value.trim()) return showToast('Escribe el motivo para autorizar una excepción.', 'error');
        const approved = window.confirm(`El precio incumple una regla comercial.

${commercialEvaluation.issues.map(issue => '• ' + issue.message).join('\n')}

¿Autorizar esta excepción como administrador central?`);
        if (!approved) return;
        commercialOverride = true;
        commercialEvaluation = evaluateCommercialPriceV807(p, manualPrice, current.referencePrice, {
          roleCode: 'central_admin', seller: sellerMode(), reason: reason.value.trim(), override: true
        });
      }
      const entry = {
        manualPrice,
        mode: mode.value,
        rawValue: value.value === '' ? null : Number(value.value || 0),
        reason: reason.value.trim(),
        basePrice: current.basePrice,
        groupPrice: current.groupPrice,
        groupId: current.groupId || null,
        groupName: current.groupName || '',
        commercialOverride,
        commercialRuleStatus: commercialEvaluation.status,
        commercialMarginPercent: commercialEvaluation.marginPercent,
        commercialMinimumPrice: commercialEvaluation.minimumPrice,
        commercialDiscountPercent: commercialEvaluation.discountPercent,
        commercialRoleCode: commercialEvaluation.roleCode,
        createdAt: Date.now()
      };
      if (typeof options.onApply === 'function') options.onApply(entry);
      close();
    });
    updateDiff();
  });
}

function priceForCurrentMode(p) {
  const b = buildSalePriceBreakdownV7(p, {
    saleType: _saleType,
    groupId: (_saleType === 'market' || _saleType === 'representative_transfer' || sellerMode()) ? _saleSelectedGroup : null,
    manual: _cartPrices[p.id],
    seller: sellerMode()
  });
  return b.unitPrice;
}

function sellerBaseCost(p) {
  return window.resellerEffectiveCost ? resellerEffectiveCost(p) : representativePrice(p);
}

function sellerUnitMargin(p) {
  return roundBs(priceForCurrentMode(p) - sellerBaseCost(p));
}

function manualCountV7() {
  return Object.keys(_cartPrices || {}).filter(id => saleManualEntryV7(_cartPrices[id])).length;
}

function whaleModeV131() { return _saleType === 'market' && !!window.isAdmin?.() && !sellerMode(); }

function projectedStockV131(product,quantity) {
  const available=Math.max(0,Number(product?.stock)||0);
  const missing=Math.max(0,Number(quantity||0)-available);
  return {available,missing};
}
function nvWhNoteV131(product,qty) {
  const st=projectedStockV131(product,qty);
  return st.missing>0?`<small class="nv11Short" title="Faltan ${st.missing} unidades">Stock −${st.missing}</small>`:'';
}
function nvWhShareTextV131(name, rows) {
  const clean = value => String(value ?? '').replace(/\s+/g,' ').trim();
  const customer=clean(name);
  if(!customer||!Array.isArray(rows)||!rows.length)return '';
  let total=0;
  const lines=rows.map(row=>{
    const quantity=Number(row.qty),price=Number(row.unitPrice??row.price);
    if(!Number.isInteger(quantity)||quantity<1||!Number.isFinite(price)||price<=0)return '';
    const product=AppState.products.find(p=>String(p.id)===String(row.id??row.productId));
    const label=clean(row.productName||product?.name||'');
    if(!label)return '';
    const subtotal=roundBs(quantity*price);total+=subtotal;
    return `• ${quantity} × ${label} — ${fmtMoney(subtotal)}`;
  });
  if(lines.some(line=>!line))return '';
  return ['Natura Vida · Pedido por entregar',`Cliente: ${customer}`,'',...lines,'',`Total: ${fmtMoney(roundBs(total))}`,'Pendiente de entrega y pago. No es un recibo.'].join('\n');
}
async function nvWhShareV131(name,rows,goBack) {
  const text=nvWhShareTextV131(name,rows);
  if(!text)return showToast('Revisa el nombre y los productos del pedido.','error');
  const data={text};
  if(typeof navigator.share==='function'&&(!navigator.canShare||navigator.canShare(data))){
    try{await navigator.share(data);return;}
    catch(error){if(error?.name==='AbortError')return;}
  }
  openSheet(`<h2>Compartir pedido <button type="button" class="x" id="closeSheet" aria-label="Cerrar">×</button></h2><div class="field"><label for="nvWhShareText">Texto para el cliente</label><textarea id="nvWhShareText" rows="9" readonly>${escapeHtml(text)}</textarea></div><button type="button" class="btn block" id="nvWhCopyText">Copiar texto</button><p id="nvWhCopyStatus" role="status"></p>`,(root,close)=>{
    const field=root.querySelector('#nvWhShareText'),status=root.querySelector('#nvWhCopyStatus');
    root.querySelector('#closeSheet').onclick=()=>{close();goBack?.();};
    root.querySelector('#nvWhCopyText').onclick=async()=>{
      try{await navigator.clipboard.writeText(text);status.textContent='Texto copiado.';}
      catch{field.focus();field.select();field.setSelectionRange(0,field.value.length);status.textContent='Mantén pulsado el texto y elige Copiar.';}
    };
  });
}
async function nvWhOrdersV131(host = null) {
  if(!window.isAdmin?.())return;
  const inline=host instanceof HTMLElement;
  const problem=message=>{
    if(!inline)return showToast(message,'error');
    if(!host.isConnected)return;
    host.innerHTML=`<p role="status">${escapeHtml(message)}</p><button type="button" class="btn outline" data-wh-retry>Reintentar</button>`;
    host.querySelector('[data-wh-retry]').onclick=()=>nvWhOrdersV131(host);
  };
  const sb=window.getSupabaseClient?.();
  if(!sb)return problem('Conéctate para revisar los pedidos.');
  if(inline)host.innerHTML='<p class="loading" role="status">Cargando pedidos mayoristas…</p>';
  try{
    const timeout=new AbortController();
    let timer;
    let response;
    try{
      const query=sb.from('nvwh_orders').select('id,name,phone,lines,status,revision,sale_id,client_id,updated_at').order('updated_at',{ascending:false}).limit(70);
      response=await Promise.race([typeof query.abortSignal==='function'?query.abortSignal(timeout.signal):query,
        new Promise((_,reject)=>{timer=setTimeout(()=>{timeout.abort();reject(Error('Tiempo de espera agotado'));},8000);})]);
    }finally{clearTimeout(timer);}
    const {data,error}=response;
    if(error)throw error;
    const orders=(data||[]).filter(x=>x.status==='pending'), closed=(data||[]).filter(x=>x.status!=='pending');
    const content=`
      <div id="nvWhOrderList">${orders.map((o,i)=>`<div class="histitem"><div class="l"><strong>${escapeHtml(o.name)}</strong><div class="meta">Pendiente de entrega y pago · ${(o.lines||[]).reduce((n,x)=>n+Number(x.qty),0)} unidades</div></div><div class="r"><button type="button" class="btn outline" data-wh-open="${i}">Abrir</button><button type="button" class="btn outline" data-wh-share="${i}">Compartir pedido</button><button type="button" class="btn outline" data-wh-drop="${i}">Cancelar</button></div></div>`).join('')||'<p>No tienes pedidos pendientes.</p>'}</div>
      ${closed.length?`<details><summary>Pedidos cerrados</summary>${closed.map(o=>`<div class="histitem"><div class="l"><strong>${escapeHtml(o.name)}</strong><small> · ${o.status==='delivered'?'Entregado y pagado':'Cancelado'}</small></div></div>`).join('')}</details>`:''}
    `;
    const bind=(root,close)=>{
      if(!inline)root.querySelector('#closeSheet').onclick=close;
      root.querySelectorAll('[data-wh-share]').forEach(btn=>btn.onclick=()=>{const o=orders[Number(btn.dataset.whShare)];if(o)void nvWhShareV131(o.name,o.lines);});
      root.querySelectorAll('[data-wh-open]').forEach(btn=>btn.onclick=async()=>{
        const o=orders[Number(btn.dataset.whOpen)];if(!o||!Array.isArray(o.lines)||!o.lines.length)return;
        const found=o.lines.every(i=>AppState.products.some(p=>p.id===i.id&&p.status!=='archived'));
        if(!found)return showToast('Un producto ya no está disponible. No reemplacé el carrito.','error');
        if(Object.keys(_cart).length&&_nvWhOpen?.id!==o.id&&!window.confirm('¿Abrir este pedido en vez del carrito actual?'))return;
        const client=o.client_id ? AppState.clients.find(c=>String(c.id)===String(o.client_id)) : null;
        if(o.client_id&&!client){showToast('La ficha vinculada aún no está disponible. Actualiza Clientes antes de continuar.','error');return;}
        const group=null;_saleType='market';_saleSelectedGroup=group;
        _cart=Object.fromEntries(o.lines.map(i=>[i.id,Number(i.qty)]));
        _cartPrices={};
        o.lines.forEach(i=>{
          const product=AppState.products.find(p=>p.id===i.id);
          if(product&&Math.abs(groupPriceForModeV7(product,'market',group,false)-Number(i.price))>.009)
            _cartPrices[i.id]={manualPrice:Number(i.price),mode:'final',value:Number(i.price),reason:'Precio acordado en el pedido'};
        });
        _saleDraftV827=null;_nvWhOpen=o;window._editSaleV11=null;
        window._ckCarryV11={name:o.name,phone:o.phone,client:client||null};
        close();
        if(inline&&typeof window.navigateTo==='function'){await window.navigateTo('vender');if(AppState.currentTab!=='vender')return;}
        else renderVender();
        setTimeout(openCheckoutSheet,80);
      });
      root.querySelectorAll('[data-wh-drop]').forEach(btn=>btn.onclick=async()=>{
        const o=orders[Number(btn.dataset.whDrop)];
        if(!o||btn.disabled||!window.confirm('¿Cancelar el pedido sin cambiar el stock?'))return;
        btn.disabled=true;
        try{const {data,error}=await sb.rpc('nvwh_cancel_order',{p_id:o.id,p_revision:o.revision});if(error||data!==true)throw error||Error('No se confirmó la cancelación.');
          if(_nvWhOpen?.id===o.id){_nvWhOpen=null;_cart={};_cartPrices={};if(!inline)renderVender();}
          close();showToast('Pedido cancelado. No se movió el stock.');if(!inline||host.isConnected)nvWhOrdersV131(inline?host:null);
        }catch(e){showToast(e?.message||'No se pudo cancelar.','error')}finally{btn.disabled=false;}
      });
    };
    if(inline){
      if(!host.isConnected)return;
      host.innerHTML=content;
      bind(host,()=>{});
    }else openSheet(`<h2>Pedidos mayoristas <button type="button" class="x" id="closeSheet" aria-label="Cerrar">×</button></h2>${content}`,bind);
  }catch(e){problem(e?.message||'No se pudieron abrir los pedidos.');}
}
window.renderWholesaleOrdersV131=nvWhOrdersV131;

async function nvWhSaveV131(operation,name,phone,rows) {
  const sb=window.getSupabaseClient?.();
  if(!sb||!window.isAdmin?.())throw Error('No hay una sesión autorizada para guardar pedidos.');
  if(!name.trim())throw Error('Escribe el nombre del cliente.');
  if(!operation.whId)operation.whId=crypto.randomUUID();
  const {data,error}=await sb.rpc('nvwh_prepare_order_linked',{
    p_id:operation.whId,p_revision:operation.whRevision||0,p_name:name,p_phone:window.normalizePhoneV723?normalizePhoneV723(phone):phone,p_client_id:operation.client?.id||null,
    p_lines:rows.map(x=>({id:x.productId,qty:Number(x.qty),price:roundBs(Number(x.unitPrice))})).sort((a,b)=>a.id.localeCompare(b.id))
  });
  if(error||!data?.id)throw error||Error('No se confirmó el pedido.');
  _nvWhOpen=data;operation.whRevision=Number(data.revision);operation.id='nvwh-'+data.id;
  return data;
}

function salesToolboxV770() {
  return `<section class="v770SalesTools" aria-label="Herramientas de venta">
    <button id="salesRecentV11"><span>🧾</span><strong>Historial</strong><small>Ventas y recibos</small></button>
    <button id="salesCollectV770"><span>💳</span><strong>Por cobrar</strong><small>Saldos pendientes</small></button>
    <button id="salesCatalogV770"><span>📖</span><strong>Catálogo</strong><small>Mostrar o compartir</small></button>
    ${whaleModeV131()?'<button id="nvWhOrders"><strong>Pedidos mayoristas</strong><small>Pendientes de entrega</small></button>':''}
  </section>`;
}

function bindSalesToolboxV770() {
  $('#salesCatalogV770')?.addEventListener('click', async () => { try { if (window.ensureCatalogPdfModuleV9) await ensureCatalogPdfModuleV9(); if (!window.openCatalogPdfOptions) throw Error('Catálogo no disponible'); openCatalogPdfOptions(); } catch (_) { showToast('No se pudo abrir el catálogo. Reintenta cuando tengas conexión.', 'error'); } });
  $('#salesCollectV770')?.addEventListener('click', () => window.navigateTo && navigateTo('por-cobrar'));
  $('#salesRecentV11')?.addEventListener('click', () => openRecentSalesSheetV11());
  $('#nvWhOrders')?.addEventListener('click',async()=>{
    try{if(!window.openWholesaleOrdersHubV131&&window.ensureOrdersV7ModuleV9)await window.ensureOrdersV7ModuleV9();}catch(_){}
    if(window.openWholesaleOrdersHubV131&&typeof window.navigateTo==='function')return window.openWholesaleOrdersHubV131();
    return nvWhOrdersV131();
  });
}

function latestSaleV11(sale) {
  return (AppState.sales || []).find(x => x.id === sale.id) || sale;
}

function shortNoteV11(item) {
  const pr = (AppState.products || []).find(x => x.id === item.productId);
  return pr ? nvWhNoteV131(pr,item.qty) : '';
}

function shortageSummaryV11(items) {
  let units = 0;
  (items || []).forEach(i => { const pr = (AppState.products || []).find(x => x.id === i.productId); if (pr) units += Math.max(0, Number(i.qty || 0) - Math.max(0, Number(pr.stock || 0))); });
  return units > 0 ? `<div class="nv11ShortBanner">Stock −${units} · ${whaleModeV131()?'Puedes guardar el pedido. Para entregarlo, corrige la cantidad o repón stock.':'Quedará por entregar.'}</div>` : '';
}

function backordersStatsV11() {
  const sales = (AppState.sales || []).filter(v => v && v.hasBackorder && v.backorders && Object.values(v.backorders).some(q => Number(q) > 0));
  const byProduct = {};
  sales.forEach(v => Object.entries(v.backorders).forEach(([pid, qty]) => {
    if (Number(qty) <= 0) return;
    const pr = (AppState.products || []).find(x => x.id === pid);
    const name = (pr && pr.name) || ((v.items || []).find(i => i.productId === pid) || {}).productName || 'Producto';
    byProduct[pid] = byProduct[pid] || { name, missing: 0, stock: pr ? Number(pr.stock || 0) : 0, clients: [] };
    byProduct[pid].missing += Number(qty);
    byProduct[pid].clients.push(`${v.clientName || 'Cliente'} (${qty})`);
  }));
  const units = Object.values(byProduct).reduce((a, b) => a + b.missing, 0);
  return { sales, byProduct, units };
}

function backorderChipV11() {
  const st = backordersStatsV11();
  return st.units > 0 ? `<button type="button" class="btn outline block" id="nv11BackorderChip">Entregas de ventas anteriores · ${st.units} ${st.units===1?'unidad':'unidades'}</button>` : '';
}

function openBackordersSheetV11() {
  const st = backordersStatsV11();
  const rows = Object.values(st.byProduct).map(b => `<div class="histitem"><div class="l"><div class="pname">${escapeHtml(b.name)}</div><div class="meta">${escapeHtml(b.clients.join(', '))}</div></div><div class="r"><div class="nv11Short">Faltan ${b.missing}</div><div class="meta">Stock: ${b.stock}</div></div></div>`).join('');
  const salesRows = st.sales.map(v => `<button type="button" class="btn outline block nv11DeliverBtn" data-deliver="${escapeHtml(v.id)}">Entregar ahora: ${escapeHtml(v.clientName || 'Cliente')} · ${escapeHtml(v.documentNumber || '')}</button>`).join('');
  openSheet(`<h2>Por entregar <span class="x" id="closeSheet">✕</span></h2>
    <p class="nv11Warn">Productos vendidos sin stock. Cuando produzcas, toca "Entregar ahora" y el sistema descuenta el stock disponible de cada venta.</p>
    ${rows || '<div class="empty"><span class="ic">✅</span><h3>Nada pendiente de entrega</h3></div>'}
    <div class="nv11Actions">${salesRows}</div>`, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    overlay.querySelectorAll('[data-deliver]').forEach(btn => btn.addEventListener('click', async () => {
      const sale = AppState.sales.find(x => x.id === btn.dataset.deliver);
      if (!sale || !window.editSaleRemote) return;
      btn.disabled = true; const label = btn.textContent; btn.textContent = 'Entregando…';
      const result = await editSaleRemote(sale.id, sale, (sale.items || []).map(i => ({ product_id: i.productId, qty: i.qty })), 'Entrega de pendiente', false);
      if (!result.ok) { btn.disabled = false; btn.textContent = label; return showToast(result.message || 'No se pudo entregar.', 'error'); }
      await Promise.all([
        ...(sale.items || []).map(i => window.syncCloudProductByIdV9 ? syncCloudProductByIdV9(i.productId).catch(() => null) : Promise.resolve(null)),
        window.syncCloudSaleByIdV9 ? syncCloudSaleByIdV9(sale.id).catch(() => null) : Promise.resolve(null)
      ]);
      close();
      const after = (AppState.sales || []).find(x => x.id === sale.id);
      showToast(after && after.hasBackorder ? 'Se entregó lo que había en stock; aún faltan unidades.' : 'Venta entregada completa.');
      renderVender();
    }));
  });
}

function openRecentSalesSheetV11(range = 'today') {
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const all = (AppState.sales || []).slice().sort((x, y) => Number(y.date || 0) - Number(x.date || 0));
  const inRange = r => all.filter(v => Number(v.date || 0) >= (r === 'today' ? startOfToday.getTime() : startOfToday.getTime() - 6 * 86400000));
  let current = range;
  if (current === 'today' && !inRange('today').length && inRange('week').length) current = 'week';
  const rows = inRange(current);
  const sum = rows.reduce((acc, v) => {
    const pending = Math.max(0, Number(v.pendingBalance || 0));
    acc.total += Number(v.total || 0); acc.pending += pending; return acc;
  }, { total: 0, pending: 0 });
  const line = v => {
    const items = v.items || [];
    const summary = items.length ? `${items[0].productName}${items.length > 1 ? ` +${items.length - 1} más` : ''}` : 'Venta';
    const pending = Number(v.pendingBalance || 0);
    const d = new Date(Number(v.date || Date.now()));
    const when = current === 'today' ? d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString('es-BO', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    return `<button type="button" class="histitem histitem-clickable nv11RecentRow" data-sale="${escapeHtml(v.id)}"><div class="l"><div class="pname">${escapeHtml(v.clientName || 'Cliente')}${v.edited ? ' <span class="nv11EditedTag">editada</span>' : ''}</div><div class="meta">${escapeHtml(summary)} · ${when}</div></div><div class="r"><div>${fmtMoney(v.total)}</div>${pending > 0.009 ? `<div class="nv11Debt">Debe ${fmtMoney(pending)}</div>` : '<div class="histReceiptHint">Tocar para opciones</div>'}${v.hasBackorder ? '<div class="nv11Short">Faltan por entregar</div>' : ''}</div></button>`;
  };
  openSheet(`<h2>Últimas ventas <span class="x" id="closeSheet">✕</span></h2>
    ${backorderChipV11()}
    <div class="nv11Tabs"><button type="button" data-range="today" class="${current === 'today' ? 'active' : ''}">Hoy</button><button type="button" data-range="week" class="${current === 'week' ? 'active' : ''}">Últimos 7 días</button></div>
    <div class="nv11Summary"><div><small>${rows.length} venta(s)</small><strong>${fmtMoney(sum.total)}</strong></div><div><small>Por cobrar</small><strong class="${sum.pending > 0.009 ? 'debt' : ''}">${fmtMoney(sum.pending)}</strong></div></div>
    ${rows.length ? rows.map(line).join('') : '<div class="empty"><span class="ic">📭</span><h3>Sin ventas en este período</h3></div>'}`, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    $('#nv11BackorderChip',overlay)?.addEventListener('click',()=>{close();openBackordersSheetV11();});
    overlay.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => { close(); setTimeout(() => openRecentSalesSheetV11(b.dataset.range), 60); }));
    overlay.querySelectorAll('[data-sale]').forEach(el => el.addEventListener('click', () => {
      const sale = AppState.sales.find(x => x.id === el.dataset.sale);
      if (!sale) return;
      close();
      openSaleActionsSheetV11(sale);
    }));
  });
}

function openSaleActionsSheetV11(sale) {
  const closedWholesale=String(sale.id||'').startsWith('nvwh-');
  const pending = Number(sale.pendingBalance || 0);
  openSheet(`<h2>Venta ${escapeHtml(sale.documentNumber || '')} <span class="x" id="closeSheet">✕</span></h2>
    <div class="histitem nv11SaleHead"><div class="l"><div class="pname">${escapeHtml(sale.clientName || 'Cliente')}</div><div class="meta">${(sale.items || []).map(i => `${i.qty} × ${escapeHtml(i.productName)}`).join(' · ')}</div></div><div class="r"><div>${fmtMoney(sale.total)}</div>${pending > 0.009 ? `<div class="nv11Debt">Debe ${fmtMoney(pending)}</div>` : ''}</div></div>
    <div class="nv11Actions">
      <button type="button" class="btn block" id="saleActReceiptV11">🧾 Ver recibo</button>
      ${closedWholesale?'<p class="muted">Pedido entregado y pagado. El recibo no se puede modificar. Para unidades adicionales, registra una nueva venta.</p>':`<button type="button" class="btn outline block" id="saleActPayV11">💰 Cambiar lo cobrado (dejar saldo)</button>
      <button type="button" class="btn outline block" id="saleActFixV11">✏️ Editar venta: productos y cantidades</button>
      <button type="button" class="btn outline block nv11DangerBtn" id="saleActVoidV11">🗑️ Anular venta</button>`}
    </div>`, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    $('#saleActReceiptV11', overlay).addEventListener('click', async () => {
      close();
      const result = await openSaleReceiptSafeV829(sale);
      if (!result?.ok) showToast(result?.message || 'No se pudo abrir el recibo.', 'error');
    });
    $('#saleActPayV11', overlay)?.addEventListener('click', () => { close(); openAdjustPaymentSheetV11(sale); });
    $('#saleActFixV11', overlay)?.addEventListener('click', () => { close(); loadSaleIntoCartV11(sale, true); });
    $('#saleActVoidV11', overlay)?.addEventListener('click', () => { close(); openVoidSaleSheetV11(sale, false); });
  });
}

function openAdjustPaymentSheetV11(sale, presetPaid) {
  const total = Number(sale.total || 0);
  const paidNow = Number.isFinite(Number(sale.amountPaid)) && sale.amountPaid !== undefined && sale.amountPaid !== null ? Math.min(total, Number(sale.amountPaid)) : total;
  openSheet(`<h2>Cambiar lo cobrado <span class="x" id="closeSheet">✕</span></h2>
    <div class="histitem nv11SaleHead"><div class="l"><div class="pname">${escapeHtml(sale.clientName || 'Cliente')}</div><div class="meta">Total de la venta</div></div><div class="r"><div>${fmtMoney(total)}</div></div></div>
    <div class="field"><label>¿Cuánto cobraste en realidad?</label><input id="adjPaidV11" type="number" inputmode="decimal" min="0" max="${total}" step="0.01" value="${presetPaid !== undefined && presetPaid !== null ? presetPaid : paidNow}"></div>
    <div class="nv11QuickAmt"><button type="button" data-q="all">Todo</button><button type="button" data-q="half">Mitad</button><button type="button" data-q="none">Nada · al fío</button></div>
    <div class="nv11PendingLine" id="adjPendingV11"></div>
    <div class="field"><label>Nota (opcional)</label><input id="adjNoteV11" type="text" maxlength="120" placeholder="Ej.: me paga el viernes"></div>
    <button type="button" class="btn block" id="adjConfirmV11">Guardar</button>`, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    const input = $('#adjPaidV11', overlay), line = $('#adjPendingV11', overlay);
    const refresh = () => {
      const paid = Math.min(total, Math.max(0, Number(input.value || 0)));
      const pend = roundBs(total - paid);
      line.textContent = pend > 0.009 ? `Queda debiendo: ${fmtMoney(pend)}` : 'Pago completo';
      line.classList.toggle('debt', pend > 0.009);
    };
    input.addEventListener('input', refresh);
    overlay.querySelectorAll('.nv11QuickAmt [data-q]').forEach(b => b.addEventListener('click', () => {
      input.value = b.dataset.q === 'all' ? total : b.dataset.q === 'half' ? roundBs(total / 2) : 0;
      refresh();
    }));
    refresh();
    const btn = $('#adjConfirmV11', overlay);
    btn.addEventListener('click', async () => {
      if (!window.adjustSalePaymentRemote) return showToast('El módulo online no está disponible.', 'error');
      const paid = Math.min(total, Math.max(0, Number(input.value || 0)));
      btn.disabled = true; btn.textContent = 'Guardando…';
      const result = await adjustSalePaymentRemote(sale.id, roundBs(paid), $('#adjNoteV11', overlay).value);
      if (!result.ok) { btn.disabled = false; btn.textContent = 'Guardar'; return showToast(result.message || 'No se pudo guardar el cobro.', 'error'); }
      if (window.syncCloudSaleByIdV9) await syncCloudSaleByIdV9(sale.id).catch(() => null);
      close();
      const pend = roundBs(total - paid);
      showToast(pend > 0.009 ? `Saldo registrado: ${sale.clientName || 'el cliente'} debe ${fmtMoney(pend)}.` : 'Venta marcada como cobrada completa.');
    });
  });
}

function openVoidSaleSheetV11(sale, thenFix) {
  const reasons = thenFix
    ? ['Cliente quiere más', 'Cliente quiere menos', 'Error de registro', 'Cambio de precio']
    : ['Cliente se arrepintió', 'Error de registro', 'Producto devuelto', 'Venta duplicada'];
  const warning = thenFix
    ? 'Se anulará esta venta, se devolverá el stock y se cargarán sus productos para que los cambies y vuelvas a cobrar. Si cierras sin confirmar la nueva venta, la original queda anulada.'
    : 'Se anulará la venta y se devolverá el stock. No se borra: queda registrada como anulada.';
  openSheet(`<h2>${thenFix ? 'Corregir venta' : 'Anular venta'} <span class="x" id="closeSheet">✕</span></h2>
    <p class="nv11Warn">${warning}</p>
    <div class="nv11Reasons">${reasons.map(r => `<button type="button" class="nv11Chip" data-reason="${escapeHtml(r)}">${escapeHtml(r)}</button>`).join('')}</div>
    <div class="field"><label>Motivo</label><input id="voidReasonV11" type="text" maxlength="120" placeholder="Escribe o elige un motivo"></div>
    <button type="button" class="btn block ${thenFix ? '' : 'danger'}" id="voidConfirmV11">${thenFix ? 'Anular y corregir' : 'Anular venta'}</button>`, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    const input = $('#voidReasonV11', overlay);
    overlay.querySelectorAll('[data-reason]').forEach(b => b.addEventListener('click', () => { input.value = b.dataset.reason; }));
    const btn = $('#voidConfirmV11', overlay);
    btn.addEventListener('click', async () => {
      const reason = input.value.trim();
      if (reason.length < 3) return showToast('Elige o escribe el motivo.', 'error');
      if (!window.voidSaleRemote) return showToast('El módulo online no está disponible.', 'error');
      btn.disabled = true; const label = btn.textContent; btn.textContent = 'Anulando…';
      const result = await voidSaleRemote(sale.id, reason);
      if (!result.ok) { btn.disabled = false; btn.textContent = label; return showToast(result.message || 'No se pudo anular la venta.', 'error'); }
      AppState.sales = (AppState.sales || []).filter(x => x.id !== sale.id);
      if (window.DB) DB.delete('sales', sale.id, { silent: true }).catch(() => null);
      await Promise.all([
        ...(sale.items || []).map(i => window.syncCloudProductByIdV9 ? syncCloudProductByIdV9(i.productId).catch(() => null) : Promise.resolve(null)),
        window.syncCloudSaleByIdV9 ? syncCloudSaleByIdV9(sale.id).catch(() => null) : Promise.resolve(null)
      ]);
      if (!window.syncCloudProductByIdV9 && window.syncCloudProductsToLocal) await syncCloudProductsToLocal().catch(() => null);
      close();
      if (thenFix) loadSaleIntoCartV11(sale);
      else { showToast('Venta anulada. El stock fue devuelto.'); renderVender(); }
    });
  });
}

function loadSaleIntoCartV11(sale, editMode = false) {
  _cart = {}; _cartPrices = {}; _saleDraftV827 = null; _nvWhOpen=null;
  const notes = [];
  (sale.items || []).forEach(i => {
    const p = AppState.products.find(x => x.id === i.productId);
    if (!p) { notes.push(`${i.productName} ya no existe`); return; }
    const qty = editMode ? Number(i.qty || 0) : Math.min(Number(i.qty || 0), Number(p.stock || 0));
    if (!editMode && qty < Number(i.qty || 0)) notes.push(`${i.productName}: solo hay ${p.stock}`);
    if (qty <= 0) return;
    _cart[p.id] = qty;
    if (i.manualPriceReason || i.priceSource === 'manual') {
      _cartPrices[p.id] = { manualPrice: roundBs(Number(i.unitPrice || 0)), mode: 'final', value: roundBs(Number(i.unitPrice || 0)), reason: i.manualPriceReason || 'Corrección de venta' };
    }
  });
  if (sale.type === 'wholesale' || sale.type === 'unit') _saleType = sale.type;
  const client = (AppState.clients || []).find(c => String(c.id) === String(sale.clientId)) || null;
  window._ckCarryV11 = {
    client,
    name: sale.clientName && sale.clientName !== 'Cliente ocasional' ? sale.clientName : '',
    phone: sale.clientPhone || '',
    notice: notes.length ? `Revisa: ${notes.join('; ')}` : ''
  };
  if (editMode) window._ckCarryV11.edit = sale;
  renderVender();
  if (!Object.keys(_cart).length) { window._ckCarryV11 = null; return showToast(editMode ? 'No se pudieron cargar los productos de la venta.' : 'Venta anulada. No hay stock para volver a cargarla.', 'error'); }
  showToast(editMode ? 'Edita lo que necesites y guarda: es la misma venta y el mismo recibo.' : 'Venta anulada. Cambia lo que necesites y vuelve a cobrar.');
  setTimeout(openCheckoutSheet, 150);
}

function isWholesalePriceModeV131(){return ['market','reseller_wholesale','wholesale'].includes(_saleType);}
function salePriceToneV131(){return isWholesalePriceModeV131()?'nv131WholesaleTone':'nv131UnitTone';}
function salePriceModeBadgeV131(){
  return isWholesalePriceModeV131()?'<span class="nv131WholesalePriceBadge">Precio mayorista</span>':'<span class="nv131UnitPriceBadge">Precio unitario</span>';
}

function renderVender() {
  $('#fabAdd').classList.add('hidden');
  const main = $('#mainArea');
  if (sellerMode() && !['reseller_unit', 'reseller_wholesale'].includes(_saleType)) _saleType = 'reseller_unit';
  if (AppState.products.length === 0) {
    main.innerHTML = `<div class="empty"><span class="ic">💵</span><h3>No hay productos</h3><p>Actualiza el catálogo o espera a que el administrador cargue productos.</p></div>`;
    return;
  }
  const groupsEnabled = (sellerMode() || AppState.settings.priceGroupsEnabled) && AppState.priceGroups.length > 0;
  main.innerHTML = `
    ${sellerMode() ? `
      <section class="salesCleanHeader ${salePriceToneV131()}"><div><span class="eyebrow">Ventas</span><h1>Registrar venta</h1>${salePriceModeBadgeV131()}</div><small>Puedes negociar precios por producto.</small></section>
      <div class="saletoggle salesChannelToggle cleanSaleToggle"><button data-type="reseller_unit" class="${_saleType === 'reseller_unit' ? 'active' : ''}">Unitaria</button><button data-type="reseller_wholesale" class="${_saleType === 'reseller_wholesale' ? 'active' : ''}">Mayorista</button></div>` : `
      <section class="salesCleanHeader ${salePriceToneV131()}"><div><span class="eyebrow">Ventas</span><h1>Registrar venta</h1>${salePriceModeBadgeV131()}</div><small>Precio base, grupo o precio manual por producto.</small></section>
      <div class="saletoggle salesChannelToggle cleanSaleToggle"><button data-type="unit" class="${_saleType === 'unit' ? 'active' : ''}">Unitaria</button><button data-type="market" class="${_saleType === 'market' ? 'active' : ''}">Mayorista</button><button data-type="representative_transfer" class="${_saleType === 'representative_transfer' ? 'active' : ''}">Representantes</button></div>`}
    ${salesToolboxV770()}
    ${((_saleType === 'market' || _saleType === 'representative_transfer') || sellerMode()) && groupsEnabled ? `
    <div class="field" style="margin-bottom:14px;"><label>Grupo / zona de venta (opcional)</label><select id="s_group"><option value="">Sin grupo / precio base</option>${AppState.priceGroups.map(g => `<option value="${g.id}" ${_saleSelectedGroup === g.id ? 'selected' : ''}>${escapeHtml(g.name)} (${g.mode === 'discount' ? '−' : '+'}${g.percent}%)</option>`).join('')}</select><small>Los precios manuales se mantienen como excepción.</small></div>` : ''}
    <div class="toolrow"><input type="text" id="searchInput" aria-label="Buscar producto para vender" placeholder="Buscar producto…" value="${escapeHtml(_saleSearch)}"></div>
    <div class="catalogGrid" id="catalogGrid"></div>
  `;
  bindSalesToolboxV770();
  $all('.saletoggle button').forEach(b => b.addEventListener('click', () => {
    if (_nvWhOpen && b.dataset.type !== _saleType) {
      if (!window.confirm('¿Salir del carrito del pedido? Los cambios sin guardar no se conservarán.'))return;
      _nvWhOpen=null;_cart={};window._ckCarryV11=null;
    }
    _saleType = b.dataset.type;
    _cartPrices = {};
    renderVender();
  }));
  const groupSel = $('#s_group');
  if (groupSel) groupSel.addEventListener('change', () => {
    const count = manualCountV7();
    const next = groupSel.value || null;
    if (count > 0) {
      const keep = window.confirm(`Hay ${count} producto(s) con precio manual.\n\nAceptar: mantener precios manuales.\nCancelar: reemplazar todos con el grupo.`);
      if (!keep) _cartPrices = {};
    }
    _saleSelectedGroup = next;
    renderVender();
  });
  $('#searchInput').addEventListener('input', e => { _saleSearch = e.target.value; renderCatalogGrid(); });
  renderCatalogGrid();
  renderCartBar();
}

function renderCatalogGrid() {
  const grid = $('#catalogGrid');
  if (!grid) return;
  const filtered = AppState.products.filter(p => p.status !== 'archived' && matchesSearch(p.name, _saleSearch));
  grid.innerHTML = filtered.map(p => {
    const b = buildSalePriceBreakdownV7(p, {
      saleType: _saleType,
      groupId: (_saleType === 'market' || _saleType === 'representative_transfer' || sellerMode()) ? _saleSelectedGroup : null,
      manual: _cartPrices[p.id],
      seller: sellerMode()
    });
    const qty = _cart[p.id] || 0;
    const low = p.stock <= AppState.settings.lowStockThreshold;
    return `
    <div class="catalogCard cleanSaleCard ${sellerMode() ? 'resellerCatalogCard' : ''} ${qty > 0 ? 'v802PriceEditable' : ''} price-${b.source} adjust-${b.sign}" data-id="${p.id}">
      <div class="catalogPhoto cleanSalePhoto">${p.photo ? `<img src="${escapeHtml(p.photo)}" alt="" loading="lazy" decoding="async">` : '<span class="invPhotoFallback nvLeafMark">NV</span>'}${salePriceBadgeV7(b)}</div>
      <div class="catalogBody cleanSaleBody">
        <div class="catalogMetaLine"><span>${escapeHtml(p.category || 'General')}</span><em>${salePriceLabelV7(b)}</em></div>
        <div class="catalogName">${escapeHtml(p.name)}</div>
        <div class="cleanSaleLine"><span class="catalogPrice cleanSalePrice">${fmtMoney(b.unitPrice)}</span>${qty > Number(p.stock || 0) ? `<span class="catalogStock short" title="Disponible: ${projectedStockV131(p,qty).available}">Stock −${projectedStockV131(p,qty).missing}</span>` : `<span class="catalogStock ${low ? 'low' : ''}">Stock: ${p.stock}</span>`}</div>
        ${b.source !== 'normal' ? `<div class="priceTrace">Lista ${fmtMoney(b.basePrice)}${b.source === 'group' ? ` → Grupo ${fmtMoney(b.groupPrice)}` : ` → Final ${fmtMoney(b.unitPrice)}`}</div>` : ''}
        <div class="qtyStepper cleanQtyStepper"><button class="qtyMinus" data-id="${p.id}">−</button><span class="qtyVal" data-id="${p.id}">${qty}</span><button class="qtyPlus" data-id="${p.id}">+</button></div>
        ${qty > 0 ? `<button class="miniEditPrice" data-edit-price="${p.id}">✎ Editar precio</button>` : ''}
      </div>
    </div>`;
  }).join('');
  $all('.qtyPlus', grid).forEach(b => b.addEventListener('click', () => changeQty(b.dataset.id, 1)));
  $all('.qtyMinus', grid).forEach(b => b.addEventListener('click', () => changeQty(b.dataset.id, -1)));
  $all('[data-edit-price]', grid).forEach(b => b.addEventListener('click', () => openCartPriceEditor(b.dataset.editPrice)));
}

function changeQty(productId, delta) {
  const p = AppState.products.find(x => x.id === productId);
  if (!p) return;
  const current = _cart[productId] || 0;
  let next = current + delta;
  if (next < 0) next = 0;
  if (!whaleModeV131() && next > Number(p.stock || 0) && current <= Number(p.stock || 0)) showToast(`Stock −${projectedStockV131(p,next).missing}. La diferencia queda por entregar.`);
  if (next === 0) { delete _cart[productId]; delete _cartPrices[productId]; }
  else _cart[productId] = next;
  renderCatalogGrid();
  renderCartBar();
}

function openCartPriceEditor(productId) {
  const p = AppState.products.find(x => x.id === productId);
  if (!p || !_cart[productId]) return showToast('Agrega primero el producto al carrito.', 'error');
  const groupId = (_saleType === 'market' || _saleType === 'representative_transfer' || sellerMode()) ? _saleSelectedGroup : null;
  const breakdown = buildSalePriceBreakdownV7(p, { saleType: _saleType, groupId, manual: _cartPrices[p.id], seller: sellerMode() });
  openSalePriceEditorV7({
    product: p,
    breakdown,
    manual: _cartPrices[p.id],
    onApply: entry => { _cartPrices[p.id] = entry; renderCatalogGrid(); renderCartBar(); showToast('Precio manual aplicado.'); },
    onReset: () => { delete _cartPrices[p.id]; renderCatalogGrid(); renderCartBar(); showToast('Precio restablecido.'); }
  });
}

function renderCartBar() {
  let bar = $('#cartBar');
  const count = cartCount();
  if (!bar) { bar = document.createElement('div'); bar.id = 'cartBar'; bar.className = 'cartBar'; document.getElementById('app').appendChild(bar); }
  if (count === 0) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  const total = Object.entries(_cart).reduce((s, [id, qty]) => {
    const p = AppState.products.find(x => x.id === id);
    return s + (p ? priceForCurrentMode(p) * qty : 0);
  }, 0);
  const manual = manualCountV7();
  const missing = Object.entries(_cart).reduce((sum,[id,qty])=>sum+projectedStockV131(AppState.products.find(p=>p.id===id),qty).missing,0);
  bar.classList.toggle('nv131WholesaleTone',isWholesalePriceModeV131());
  bar.classList.toggle('nv131UnitTone',!isWholesalePriceModeV131());
  bar.innerHTML = `<div class="cartBarInfo">${salePriceModeBadgeV131()}<span class="cartCount">${count} ítem(s)${manual ? ` · ${manual} manual` : ''}${missing?` <small class="nv11Short" title="Unidades que faltan: ${missing}">Stock −${missing}</small>`:''}</span><span class="cartTotal">${fmtMoney(total)}</span></div><button class="btn" id="goToCheckout">${whaleModeV131()?'Revisar pedido':'Continuar'}</button>`;
  $('#goToCheckout', bar).addEventListener('click', openCheckoutSheet);
}

function buildSaleItemsFromCartV7(items) {
  return items.map(it => {
    const product = it.product;
    const groupId = (_saleType === 'market' || _saleType === 'representative_transfer' || sellerMode()) ? _saleSelectedGroup : null;
    const b = buildSalePriceBreakdownV7(product, { saleType: _saleType, groupId, manual: _cartPrices[product.id], seller: sellerMode() });
    const resellerBase = representativePrice(product);
    const resellerRealCost = sellerMode() ? sellerBaseCost(product) : resellerBase;
    const unitCost = sellerMode() ? resellerRealCost : grossCost(product);
    const sellerUnitProfit = sellerMode() ? (b.unitPrice - resellerRealCost) : 0;
    return {
      productId: product.id,
      productName: product.name,
      category: product.category || 'General',
      qty: it.qty,
      unitCost,
      resellerBase,
      suggestedPublicPrice: publicPrice(product),
      marketPrice: marketPrice(product),
      representativePrice: representativePrice(product),
      resellerRealCost,
      resellerSaleChannel: sellerMode() ? _saleType : null,
      originalUnitPrice: b.basePrice,
      groupUnitPrice: b.groupPrice,
      manualUnitPrice: b.manual ? b.unitPrice : null,
      unitPrice: b.unitPrice,
      priceSource: b.source,
      priceAdjustmentType: b.sign,
      priceAdjustmentAmount: b.adjustmentAmount,
      priceAdjustmentSigned: b.adjustmentSigned,
      priceAdjustmentPercent: b.adjustmentPercent,
      manualPriceReason: b.manualReason || '',
      groupId: b.groupId,
      groupName: b.groupName,
      commercialOverride: !!b.manual?.commercialOverride,
      commercialRuleStatus: b.manual?.commercialRuleStatus || '',
      commercialMarginPercent: b.manual?.commercialMarginPercent ?? null,
      commercialMinimumPrice: b.manual?.commercialMinimumPrice ?? null,
      commercialDiscountPercent: b.manual?.commercialDiscountPercent ?? b.adjustmentPercent,
      commercialRoleCode: b.manual?.commercialRoleCode || (window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole || ''),
      subtotal: roundBs(b.unitPrice * it.qty),
      originalSubtotal: roundBs(b.basePrice * it.qty),
      groupSubtotal: roundBs(b.groupPrice * it.qty),
      discountAmount: b.adjustmentSigned < 0 ? roundBs(Math.abs(b.adjustmentSigned) * it.qty) : 0,
      surchargeAmount: b.adjustmentSigned > 0 ? roundBs(b.adjustmentSigned * it.qty) : 0,
      profit: roundBs((b.unitPrice - unitCost) * it.qty),
      sellerUnitProfit,
      sellerProfit: roundBs(sellerUnitProfit * it.qty)
    };
  });
}

function openCheckoutSheet() {
  if (window.canOperate && !canOperate()) { showToast('Tu cuenta aún no fue aprobada por el administrador. No puedes registrar ventas.', 'error'); return; }
  const rawItems = Object.entries(_cart).map(([id, qty]) => ({ product: AppState.products.find(x => x.id === id), qty: Number(qty || 0) })).filter(i => i.product && i.qty > 0);
  if (!rawItems.length) return showToast('Selecciona al menos un producto.', 'error');
  const saleItemsPreview = buildSaleItemsFromCartV7(rawItems);
  const commercialValidationV807 = window.validateSaleItemsV807 ? validateSaleItemsV807(saleItemsPreview, { roleCode: window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole, seller: sellerMode() }) : { allowed: true, evaluations: [], warnings: [] };
  if (!commercialValidationV807.allowed) {
    const first = commercialValidationV807.blocked[0];
    showToast(`${first.productName}: ${first.issues?.[0]?.message || 'precio no autorizado'}`, 'error');
    return;
  }
  const total = saleItemsPreview.reduce((sum, item) => sum + item.subtotal, 0);
  const sellerProfit = sellerMode() ? saleItemsPreview.reduce((sum, item) => sum + Number(item.sellerProfit || 0), 0) : 0;
  const discounts = saleItemsPreview.reduce((s, i) => s + Number(i.discountAmount || 0), 0);
  const surcharges = saleItemsPreview.reduce((s, i) => s + Number(i.surchargeAmount || 0), 0);
  const draftV827 = _saleDraftV827 || {};
  const preClientV827 = (AppState.clients || []).find(c => String(c.id) === String(draftV827.clientId || '')) || null;
  const initialClientV827 = draftV827.source==='commercial' ? {name:draftV827.name,phone:draftV827.phone} : preClientV827;
  const carryV11 = window._ckCarryV11 || null; window._ckCarryV11 = null;
  const editSaleV11 = (carryV11 && carryV11.edit) || window._editSaleV11 || null; window._editSaleV11 = null;
  const wholesaleDraftV131=whaleModeV131()&&!editSaleV11&&draftV827.source!=='commercial';
  const activeWhV131=wholesaleDraftV131?_nvWhOpen:null;
  const operation = { whId:activeWhV131?.id||null,whRevision:Number(activeWhV131?.revision||0),whBusy:false,id: activeWhV131?'nvwh-'+activeWhV131.id:draftV827.source==='commercial' ? draftV827.saleId : uid('sale'), documentNumber: '', client: carryV11 ? (carryV11.client || null) : preClientV827, sale: null, submitting: false, saved: false, stage: 'payment', preferredPaymentMethod: String(draftV827.paymentMethod || '') };
  const html = `
    <h2>${wholesaleDraftV131?'Pedido mayorista':'Confirmar venta'} <span class="x" id="closeSheet">✕</span></h2>
    <div class="${salePriceToneV131()} nv131CheckoutTone">${salePriceModeBadgeV131()}</div>
    ${wholesaleDraftV131?'<p class="muted">Pendiente de entrega y pago. Guardar no descuenta inventario.</p>':''}
    <div class="sectiontitle2"><span>Productos (${saleItemsPreview.length})</span></div>
    ${wholesaleDraftV131?`<details id="nvWhAddProductV131" class="nvWhAddProductV131">
      <summary>＋ Agregar producto</summary>
      <label for="nvWhProductV131">Producto</label>
      <select id="nvWhProductV131"><option value="">Elegir del catálogo…</option>${AppState.products.filter(p=>p.status!=='archived'&&!_cart[p.id]).map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} · ${fmtMoney(groupPriceForModeV7(p,_saleType,_saleSelectedGroup,false))}</option>`).join('')}</select>
      <label for="nvWhNewQtyV131">Cantidad</label>
      <input type="number" step="1" min="1" max="10000" value="1" inputmode="numeric" id="nvWhNewQtyV131">
      <button type="button" class="btn outline" id="nvWhApplyProductV131">Agregar al pedido</button>
      <p id="nvWhAddErrorV131" role="status"></p>
    </details>`:''}

    ${shortageSummaryV11(saleItemsPreview)}${saleItemsPreview.map(i => `<div class="histitem priceLine ${i.priceSource}"><div class="l"><div class="pname">${escapeHtml(i.productName)} ${salePriceBadgeV7({source:i.priceSource, sign:i.priceAdjustmentType})}</div><div class="meta">${i.qty} × ${fmtMoney(i.unitPrice)} · ${salePriceLabelV7({source:i.priceSource, sign:i.priceAdjustmentType, adjustmentAmount:i.priceAdjustmentAmount, groupName:i.groupName})}</div>${i.manualPriceReason ? `<small class="priceReason">${escapeHtml(i.manualPriceReason)}</small>` : ''}${shortNoteV11(i)}<div class="ckQtyV11"><button type="button" data-ck-act="dec" data-ck-pid="${escapeHtml(i.productId)}" aria-label="Quitar una unidad">−</button><b>${i.qty}</b><button type="button" data-ck-act="inc" data-ck-pid="${escapeHtml(i.productId)}" aria-label="Agregar una unidad">+</button><button type="button" class="del" data-ck-act="del" data-ck-pid="${escapeHtml(i.productId)}">Quitar</button></div></div><div class="r">${fmtMoney(i.subtotal)}</div></div>`).join('')}
    ${(discounts || surcharges) ? `<div class="priceSummaryBox"><span>Rebajas: <b>${fmtMoney(discounts)}</b></span><span>Recargos: <b>${fmtMoney(surcharges)}</b></span></div>` : ''}
    ${window.getCommercialRulesV807 && getCommercialRulesV807().enabled ? `<div class="nv807PricePolicyHint"><strong>Reglas comerciales verificadas</strong>Los precios respetan el margen mínimo y el descuento autorizado para el rol actual.</div>` : ''}
    <div class="sectiontitle2"><span>Datos del cliente</span></div>
    <div class="field"><label>Nombre del cliente <small>(opcional si paga todo)</small></label><div class="clientAutocompleteV802"><div class="clientInputRow"><input type="text" id="ck_clientname" autocomplete="off" placeholder="Ej: Juan Pérez" value="${initialClientV827 ? escapeHtml(initialClientV827.name || initialClientV827.businessName || '') : ''}"><button type="button" class="miniClientPick hidden" id="pickClientV723" aria-controls="ckClientSuggestionsV802" aria-expanded="false" aria-label="Mostrar clientes que coinciden"></button>${wholesaleDraftV131?'<button type="button" class="miniClientPick" id="nvWhClientPin" aria-label="Ubicación del cliente" title="Ubicación del cliente">📍</button>':''}</div><div id="ckClientSuggestionsV802" class="clientSuggestionsV802 hidden"></div></div></div>
    <div class="field"><label>Número de teléfono</label><div class="clientInputRow"><input type="tel" inputmode="tel" id="ck_clientphone" autocomplete="off" placeholder="Ej: 71234567" value="${initialClientV827 ? escapeHtml(initialClientV827.phone || initialClientV827.whatsapp || '') : ''}"><button type="button" class="waIconBtnV723" id="ckClientWaV723" aria-label="Abrir WhatsApp" title="Abrir WhatsApp" aria-haspopup="dialog">${whatsappButtonLabelV725()}</button></div></div>
    <p id="ckClientLinkV131" class="muted" role="status"></p>
    ${(_saleType === 'market') ? `<button type="button" class="btn outline block" id="registerWholesaleV725">Registrar datos de mayorista</button>` : ''}
    <section class="nv771DeliveryToggle ${wholesaleDraftV131?'hidden':''}"><label><input id="ck_requiresDeliveryV771" type="checkbox"><span><strong>Requiere entrega</strong><small>Crear una entrega pendiente para planificarla en una ruta.</small></span></label><div id="ck_deliveryFieldsV771" class="hidden"><div class="field-row"><div class="field"><label>Fecha solicitada</label><input id="ck_deliveryDateV771" type="date" value="${new Date().toISOString().slice(0,10)}"></div><div class="field"><label>Prioridad</label><select id="ck_deliveryPriorityV771"><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></div></div><div class="field"><label>Dirección de entrega</label><input id="ck_deliveryAddressV771" value="${initialClientV827 ? escapeHtml(initialClientV827.address || initialClientV827.locationLabel || '') : ''}" placeholder="Dirección, zona o referencia"></div><div class="field"><label>Observación de entrega</label><textarea id="ck_deliveryNotesV771" placeholder="Horario, persona de contacto o indicación especial"></textarea></div></div></section>
    <div class="totalbox"><span class="lbl">Total a cobrar</span><span class="val">${fmtMoney(total)}</span></div>
    <div id="ckPaymentSummaryV826">${paymentChoiceSummaryV826(null,total)}</div>
    <div id="ckSaleErrorV829" class="hidden" role="alert"></div>
    <div class="actions stickyActions">${wholesaleDraftV131?`<button type="button" id="nvWhSave" class="btn ${activeWhV131?'outline':''}">${activeWhV131?'Guardar cambios':'Guardar pedido'}</button>`:''}<button class="btn block ${wholesaleDraftV131&&!activeWhV131?'hidden':''}" id="confirmSale">${wholesaleDraftV131?'Confirmar entrega y pago':'Pagar'}</button></div>`;
  openSheet(html, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', () => { if (!operation.submitting) close(); });
    const fillClientV723 = (c) => {
      if (!c) return;
      operation.client = c;
      updateClientLinkV131();
      $('#ck_clientname', overlay).value = c.name || '';
      $('#ck_clientphone', overlay).value = c.phone || '';
      const deliveryAddress = $('#ck_deliveryAddressV771', overlay);
      if (deliveryAddress) deliveryAddress.value = c.address || c.locationLabel || '';
      let rebuildForBenefit = false;
      if (c.priceGroupId && (_saleType === 'market' || _saleType === 'representative_transfer' || sellerMode()) && c.priceGroupId !== _saleSelectedGroup) {
        const g = AppState.priceGroups.find(x => x.id === c.priceGroupId);
        if (g && window.confirm(`Este cliente tiene beneficio/grupo: ${g.name}. ¿Aplicarlo a esta venta?`)) {
          _saleSelectedGroup = c.priceGroupId;
          rebuildForBenefit = true;
        }
      }
      const personalPct = Number(c.customDiscountPercent || 0);
      const benefitActive = !c.benefitUntil || new Date(`${c.benefitUntil}T23:59:59`).getTime() >= Date.now();
      if (personalPct > 0 && benefitActive && window.confirm(`Este cliente tiene ${personalPct}% de descuento personal adicional. ¿Aplicarlo a los productos de esta venta?`)) {
        let blockedBenefits = 0;
        Object.keys(_cart).forEach(productId => {
          const product = AppState.products.find(p => p.id === productId);
          if (!product) return;
          const reference = groupPriceForModeV7(product, _saleType, _saleSelectedGroup, sellerMode());
          const candidate = roundBs(Math.max(0, reference * (1 - personalPct / 100)));
          const benefitReason = c.benefitNote || `Beneficio personal ${personalPct}%`;
          const validation = window.evaluateCommercialPriceV807 ? evaluateCommercialPriceV807(product, candidate, reference, { roleCode: window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole, seller: sellerMode(), reason: benefitReason }) : { allowed: true };
          if (!validation.allowed) { blockedBenefits += 1; return; }
          _cartPrices[productId] = { manualPrice: candidate, mode: 'client_benefit', value: personalPct, reason: benefitReason, commercialRuleStatus: validation.status, commercialMarginPercent: validation.marginPercent, commercialMinimumPrice: validation.minimumPrice, commercialDiscountPercent: validation.discountPercent, commercialRoleCode: validation.roleCode };
        });
        if (blockedBenefits) showToast(`${blockedBenefits} beneficio(s) no se aplicaron porque exceden las reglas comerciales.`, 'error');
        rebuildForBenefit = blockedBenefits < Object.keys(_cart).length;
      }
      if (rebuildForBenefit) {
        window._ckCarryV11 = { edit: editSaleV11, client: c, name: c.name || c.businessName || '', phone: c.phone || '' };
        close();
        setTimeout(openCheckoutSheet, 80);
      }
    };
    const nameInputV131 = $('#ck_clientname', overlay);
    const phoneInputV131 = $('#ck_clientphone', overlay);
    const updateClientLinkV131=()=>{
      const status=$('#ckClientLinkV131',overlay);if(!status)return;
      const c=operation.client, name=String(c?.name||c?.businessName||'').trim();
      const text=c?.id&&name?'Ficha vinculada: '+name:'Sin ficha vinculada. Las coincidencias no se vinculan solas.';
      if(status.textContent!==text)status.textContent=text;
    };
    const clearClientV131 = source => {
      const previous = operation.client;
      operation.client = null;
      updateClientLinkV131();
      if (!previous) return;
      if (source === 'name' && phoneInputV131.value === (previous.phone || '')) phoneInputV131.value = '';
      const address = $('#ck_deliveryAddressV771', overlay);
      if (address && address.value === (previous.address || previous.locationLabel || '')) address.value = '';
    };
    const refreshClientIndicatorV131 = window.bindCheckoutClientIndicatorV131?.({
      input: nameInputV131,
      button: $('#pickClientV723', overlay),
      list: $('#ckClientSuggestionsV802', overlay),
      onTyping: () => clearClientV131('name'),
      onSelect: fillClientV723
    });
    phoneInputV131.addEventListener('input', () => clearClientV131('phone'));
    $('#nvWhClientPin',overlay)?.addEventListener('click',()=>{
      const name=nameInputV131.value.trim();
      if(!name){nameInputV131.focus();return showToast('Escribe primero el nombre del cliente.','error');}
      window.openCustomerPinV131?.({client:operation.client,name,phone:phoneInputV131.value.trim(),onSaved:c=>{
        if(!overlay.isConnected)return;
        operation.client=c;updateClientLinkV131();nameInputV131.value=c.name;phoneInputV131.value=c.phone||'';
        refreshClientIndicatorV131?.();
      }});
    });

    if ($('#registerWholesaleV725', overlay)) $('#registerWholesaleV725', overlay).addEventListener('click', () => { window._afterClientSaved = fillClientV723; openClientForm(null, { name: $('#ck_clientname', overlay).value.trim(), phone: $('#ck_clientphone', overlay).value.trim(), customerType: 'wholesale' }); });
    $('#ckClientWaV723', overlay).addEventListener('click', () => openWhatsAppV723($('#ck_clientphone', overlay).value, $('#ck_clientname', overlay).value));
    $('#ck_requiresDeliveryV771', overlay)?.addEventListener('change', event => {
      $('#ck_deliveryFieldsV771', overlay)?.classList.toggle('hidden', !event.target.checked);
    });
    const saleErrorBoxV131 = $('#ckSaleErrorV829',overlay);
    const showOrderBlockV131 = message => {
      saleErrorBoxV131.textContent=message;
      saleErrorBoxV131.classList.add('nvWhOrderBlockV131');
      saleErrorBoxV131.classList.remove('hidden');
      saleErrorBoxV131.scrollIntoView({block:'nearest'});
    };
    $('#nvWhApplyProductV131',overlay)?.addEventListener('click',()=>{
      if(operation.submitting||operation.whBusy||operation.saved)return;
      const select=$('#nvWhProductV131',overlay), qty=Number($('#nvWhNewQtyV131',overlay).value);
      const error=$('#nvWhAddErrorV131',overlay);
      const product=AppState.products.find(p=>String(p.id)===select.value&&p.status!=='archived');
      if(!product||_cart[product.id]){error.textContent='Elige un producto que aún no esté en el pedido.';select.focus();return;}
      if(!Number.isInteger(qty)||qty<1||qty>10000){error.textContent='Ingresa una cantidad entera entre 1 y 10.000.';return;}
      const candidate=buildSaleItemsFromCartV7([{product,qty}]);
      if(!candidate[0]||candidate[0].unitPrice<=0){error.textContent='Este producto no tiene un precio mayorista válido.';return;}
      const check=window.validateSaleItemsV807?.(candidate,{roleCode:window.currentRoleCodeV807?currentRoleCodeV807():AppState.session?.commercialRole,seller:false});
      if(check?.allowed===false){error.textContent=check.blocked?.[0]?.issues?.[0]?.message||'Precio no permitido.';return;}
      _cart[product.id]=qty;
      window._ckCarryV11={client:operation.client,name:nameInputV131.value,phone:phoneInputV131.value};
      close();renderVender();setTimeout(openCheckoutSheet,80);
    });
    const saveWh = $('#nvWhSave',overlay);
    saveWh?.addEventListener('click', async () => {
      if(operation.submitting || operation.whBusy || operation.saved)return;
      operation.whBusy=true;saveWh.disabled=true;
      try{
        await nvWhSaveV131(operation,$('#ck_clientname',overlay).value.trim(),$('#ck_clientphone',overlay).value.trim(),saleItemsPreview);
        showToast('Pedido guardado. Puedes compartirlo desde Pedidos mayoristas.');
        _nvWhOpen=null;_cart={};_cartPrices={};_saleDraftV827=null;
        close();renderVender();
      }catch(e){showToast(e?.message||'No se pudo guardar el pedido.','error')}
      finally{operation.whBusy=false;saveWh.disabled=false;}
    });
    const renderPaymentChoiceV826 = () => {
      const box = $('#ckPaymentSummaryV826', overlay);
      if (box) {
        box.innerHTML = paymentChoiceSummaryV826(operation.paymentChoice, total);
        box.querySelector('.nv826ChangePayment')?.addEventListener('click', async () => {
          const choice = await openPaymentMethodSelectorV826({ total, clientName: $('#ck_clientname', overlay).value.trim() || 'Cliente', qrUrl: paymentQrSourceV826(), fullOnly:wholesaleDraftV131, initial: operation.paymentChoice });
          if (choice) { operation.paymentChoice = choice; renderPaymentChoiceV826(); $('#confirmSale', overlay).textContent = wholesaleDraftV131?'Registrar entrega y pago':'Confirmar venta'; }
        });
      }
    };
    renderPaymentChoiceV826();
    if (preClientV827 && !carryV11) fillClientV723(preClientV827);
    refreshClientIndicatorV131?.();
    if (editSaleV11) {
      operation.id = editSaleV11.id;
      operation.documentNumber = editSaleV11.documentNumber || editSaleV11.receiptNumber || '';
      const titleV11 = overlay.querySelector('h2');
      if (titleV11) titleV11.insertAdjacentHTML('afterend', `<div class="nv11EditBanner">✏️ Editando la venta ${escapeHtml(operation.documentNumber)}. Se mantiene el mismo recibo y quedará marcado como editado. Total anterior: ${fmtMoney(editSaleV11.total)}.</div>`);
      const confirmV11 = $('#confirmSale', overlay); if (confirmV11) confirmV11.textContent = 'Guardar cambios';
    }
    if (carryV11) {
      operation.client = carryV11.client || null;
      if (typeof carryV11.name === 'string') nameInputV131.value = carryV11.name;
      if (typeof carryV11.phone === 'string') phoneInputV131.value = carryV11.phone;
      refreshClientIndicatorV131?.();
      if (carryV11.notice) showToast(carryV11.notice);
    }
    updateClientLinkV131();
    overlay.querySelectorAll('[data-ck-act]').forEach(btn => btn.addEventListener('click', () => {
      if (operation.submitting || operation.saved) return;
      const pid = btn.dataset.ckPid, act = btn.dataset.ckAct;
      const product = AppState.products.find(p => p.id === pid);
      if (!product || !_cart[pid]) return;
      if (act === 'inc') {
        _cart[pid] += 1;
      } else if (act === 'dec') {
        _cart[pid] -= 1;
        if (_cart[pid] <= 0) { delete _cart[pid]; delete _cartPrices[pid]; }
      } else { delete _cart[pid]; delete _cartPrices[pid]; }
      window._ckCarryV11 = { edit: editSaleV11, client: operation.client, name: $('#ck_clientname', overlay).value, phone: $('#ck_clientphone', overlay).value, notice: operation.paymentChoice ? 'El total cambió. Revisa el cobro.' : '' };
      close();
      if (!Object.keys(_cart).length) { window._ckCarryV11 = null; renderVender(); showToast('La venta quedó vacía.'); return; }
      setTimeout(openCheckoutSheet, 80);
    }));
    if (draftV827.source === 'commercial') { const n=document.createElement('div'); n.className='nv827AiDraftNotice'; n.textContent='Pedido omnicanal confirmado. Mantén cliente, productos y precios cotizados. No implica pago previo.'; overlay.querySelector('h2')?.insertAdjacentElement('afterend',n); }
    if (draftV827.source === 'ai') {
      const notice = document.createElement('div'); notice.className = 'nv827AiDraftNotice';
      notice.innerHTML = '<strong>Trabajo preparado por el Asistente IA</strong><span>Revisa cliente, cantidades, precios y forma de pago antes de confirmar.</span>';
      overlay.querySelector('h2')?.insertAdjacentElement('afterend', notice);
    }
    $('#confirmSale', overlay).addEventListener('click', async () => {
      if (operation.submitting || operation.whBusy) return;
      const btn = $('#confirmSale', overlay);
      let clientName = $('#ck_clientname', overlay).value.trim();
      const clientPhone = $('#ck_clientphone', overlay).value.trim();
      if (operation.saved && operation.sale) {
        btn.disabled = true; btn.textContent = 'Abriendo recibo…';
        close();
        const receiptResult = await openSaleReceiptSafeV829(latestSaleV11(operation.sale));
        if (!receiptResult.ok) showToast(`La venta está guardada, pero no se pudo abrir el recibo: ${receiptResult.message}`, 'error');
        _cart = {}; _cartPrices = {}; _saleDraftV827 = null; _nvWhOpen=null; renderVender();
        return;
      }
      if (editSaleV11 && !operation.paymentChoice) {
        const prevPaid = (editSaleV11.amountPaid === undefined || editSaleV11.amountPaid === null || !Number.isFinite(Number(editSaleV11.amountPaid))) ? Number(editSaleV11.total || 0) : Number(editSaleV11.amountPaid);
        const paidKeep = roundBs(Math.min(total, Math.max(0, prevPaid)));
        operation.paymentChoice = { method: editSaleV11.paymentMethod || 'cash', amountPaid: paidKeep, paymentStatus: paidKeep >= total - .009 ? 'paid' : (paidKeep > 0 ? 'partial' : 'pending'), pendingReason: paidKeep < total - .009 ? 'Saldo pendiente tras editar la venta' : '', verificationStatus: 'not_required' };
      }
      if (!operation.paymentChoice) {
        if(wholesaleDraftV131){
          if(!operation.whId)return showOrderBlockV131('Guarda el pedido antes de confirmar entrega y pago.');
          if(!navigator.onLine)return showOrderBlockV131('Sin internet. El pedido sigue pendiente.');
          const missing=rawItems.reduce((n,i)=>n+projectedStockV131(i.product,i.qty).missing,0);
          if(missing)return showOrderBlockV131('Faltan '+missing+' unidades en stock. Corrige la cantidad que vas a entregar o repón stock.');
          if(!Number.isFinite(total)||total<=0)return showOrderBlockV131('Revisa el total del pedido antes de cobrar.');
          saleErrorBoxV131.classList.add('hidden');
        }
        operation.whBusy=wholesaleDraftV131;
        let choice;
        try{choice=await openPaymentMethodSelectorV826({total,clientName:clientName||'Cliente ocasional',qrUrl:paymentQrSourceV826(),fullOnly:wholesaleDraftV131,initial:operation.preferredPaymentMethod?{method:operation.preferredPaymentMethod}:null});}
        catch(e){if(wholesaleDraftV131)showOrderBlockV131(e?.message||'No se pudo abrir el cobro.');else showToast(e?.message||'No se pudo abrir el cobro.','error');}
        finally{operation.whBusy=false;}
        if(!choice||!overlay.isConnected)return;
        operation.paymentChoice = choice;
        renderPaymentChoiceV826();
        btn.textContent = wholesaleDraftV131?'Registrar entrega y pago':'Confirmar venta';
        return;
      }
      const pendingV11 = roundBs(Math.max(0, total - Number(operation.paymentChoice.amountPaid || 0)));
      if(wholesaleDraftV131&&pendingV11>.009){operation.paymentChoice=null;renderPaymentChoiceV826();btn.textContent='Confirmar entrega y pago';return showToast('El pedido sigue pendiente. Confirma solo cuando recibas el pago completo.','error');}
      if (!clientName) {
        if (pendingV11 > 0.009) { $('#ck_clientname', overlay).focus(); return showToast('Para dejar saldo pendiente necesito el nombre del cliente.', 'error'); }
        clientName = 'Cliente ocasional';
      }
      if (!navigator.onLine) return showToast('Sin internet. La venta no fue registrada.', 'error');
      if(draftV827.source==='commercial' && (!window.isAdmin?.() || AppState.session?.onlineUserId!==draftV827.actor || editSaleV11 || clientName.trim().toLowerCase()!==draftV827.name.trim().toLowerCase() || clientPhone.replace(/\D/g,'')!==draftV827.phone.replace(/\D/g,'') || total!==draftV827.total || saleItemsPreview.length!==draftV827.items.length || !draftV827.items.every(x=>saleItemsPreview.some(i=>i.productId===x.id&&i.qty===x.quantity&&i.unitPrice===x.unit_price))))return showToast('El pedido no coincide con la cotización confirmada. Regresa a la bandeja.','error');
      operation.submitting = true; operation.stage = 'stock'; btn.disabled = true; btn.textContent = 'Verificando stock y guardando…';
      const errorBoxV829 = $('#ckSaleErrorV829', overlay); if (errorBoxV829) { errorBoxV829.classList.add('hidden'); errorBoxV829.innerHTML = ''; }
      try {
        if(draftV827.source==='commercial'&&!operation.saved){const prior=await verifyCloudSaleV829(operation.id);if(prior.ok&&prior.sale){await window.syncCloudSaleByIdV9?.(operation.id);close();_cart={};_cartPrices={};_saleDraftV827=null;renderVender();showToast('La venta ya está registrada. Consulta su recibo en el historial.');return;}}
        const refresh = await syncCloudProductsToLocal();
        if (refresh && refresh.ok === false) throw new Error(refresh.message);
        for (const item of rawItems) {
          const current=AppState.products.find(product => product.id === item.product.id);
          if(!current)throw new Error(`El producto ${item.product.name} ya no existe. Actualiza la venta.`);
          if(wholesaleDraftV131&&projectedStockV131(current,item.qty).missing)throw new Error(`Falta stock de ${current.name} para entregar esa cantidad.`);
        }
        if(wholesaleDraftV131&&!operation.whPrepared){
          await nvWhSaveV131(operation,clientName,clientPhone,saleItemsPreview);
          operation.whPrepared=true;
        }
        operation.stage = 'client';
        if (!operation.client && normalizeSearch(clientName) !== 'cliente ocasional') {
          operation.client = await findOrCreateClientQuick(clientName, clientPhone, customerTypeForSaleV723(_saleType), {}, { matchExisting: false });
        }
        operation.stage = 'number';
        if (!operation.documentNumber) {
          const result = window.nextDocumentNumberV7 ? await nextDocumentNumberV7('NV-VTA') : { ok: false, message: 'No está disponible la numeración V7.' };
          if (!result.ok) throw new Error(result.message || 'No se pudo generar el número de recibo.');
          operation.documentNumber = result.number;
        }
        if (!operation.sale) {
          const groupName = _saleSelectedGroup ? (saleGroupInfoV7(_saleSelectedGroup) || {}).name : null;
          const paymentChoice = operation.paymentChoice || { method: 'cash', amountPaid: total, paymentStatus: 'paid', verificationStatus: 'not_required' };
          const paidNow = roundBs(Math.min(total, Math.max(0, Number(paymentChoice.amountPaid || 0))));
          const pendingNow = roundBs(Math.max(0, total - paidNow));
          const saleItems = buildSaleItemsFromCartV7(rawItems);
          const finalCommercialValidationV807 = window.validateSaleItemsV807 ? validateSaleItemsV807(saleItems, { roleCode: window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole, seller: sellerMode() }) : { allowed: true, evaluations: [] };
          if (!finalCommercialValidationV807.allowed) {
            const first = finalCommercialValidationV807.blocked[0];
            throw new Error(`${first.productName}: ${first.issues?.[0]?.message || 'precio no autorizado por las reglas comerciales'}`);
          }
          operation.sale = {
            id: operation.id,
            ...(wholesaleDraftV131?{wholesaleOrderId:operation.whId,wholesaleRevision:operation.whRevision,wholesaleDelivered:true}:{}),
            documentNumber: operation.documentNumber,
            receiptNumber: operation.documentNumber,
            paymentMethod: paymentChoice.method,
            paymentStatus: paymentChoice.paymentStatus || (pendingNow > 0 ? (paidNow > 0 ? 'partial' : 'pending') : 'paid'),
            paymentVerificationStatus: paymentChoice.verificationStatus || 'not_required',
            paymentVerificationMode: paymentChoice.verificationMode || '',
            paymentProvider: paymentChoice.provider || '',
            paymentReference: paymentChoice.reference || '',
            paymentConfirmedAt: paymentChoice.confirmedAt || null,
            amountPaid: paidNow,
            pendingBalance: pendingNow,
            pendingReason: pendingNow > 0 ? (paymentChoice.pendingReason || 'Saldo pendiente') : '',
            type: _saleType,
            role: AppState.session ? AppState.session.roleName : '',
            sellerId: AppState.session ? (AppState.session.onlineUserId || AppState.session.userId) : null,
            sellerName: AppState.session ? AppState.session.fullName : null,
            sellerBusinessName: window.myCommercialProfile ? (myCommercialProfile().businessName || '') : '',
            sellerQrUrl: window.myCommercialProfile ? (myCommercialProfile().qrUrl || '') : '',
            sellerReceiptMessage: window.myCommercialProfile ? (myCommercialProfile().receiptMessage || '') : '',
            groupId: (_saleType === 'market' || _saleType === 'representative_transfer' || sellerMode()) ? _saleSelectedGroup : null,
            groupName: (_saleType === 'market' || _saleType === 'representative_transfer' || sellerMode()) ? groupName : null,
            items: saleItems,
            total: saleItems.reduce((sum, item) => sum + item.subtotal, 0),
            originalTotal: saleItems.reduce((sum, item) => sum + item.originalSubtotal, 0),
            discountTotal: saleItems.reduce((sum, item) => sum + Number(item.discountAmount || 0), 0),
            surchargeTotal: saleItems.reduce((sum, item) => sum + Number(item.surchargeAmount || 0), 0),
            commercialRulesVersion: '8.0.7',
            commercialCompliance: {
              checked: true,
              roleCode: window.currentRoleCodeV807 ? currentRoleCodeV807() : AppState.session?.commercialRole || '',
              minimumMarginPercent: window.getCommercialRulesV807 ? getCommercialRulesV807().minimumMarginPercent : null,
              globalMaximumDiscountPercent: window.getCommercialRulesV807 ? getCommercialRulesV807().globalMaximumDiscountPercent : null,
              overrides: saleItems.filter(item => item.commercialOverride).length
            },
            sellerProfit,
            clientId: operation.client ? operation.client.id : null,
            clientName: operation.client ? operation.client.name : clientName,
            clientPhone: operation.client ? operation.client.phone : clientPhone,
            customerType: operation.client ? (operation.client.customerType || customerTypeForSaleV723(_saleType)) : customerTypeForSaleV723(_saleType),
            clientCity: operation.client ? (operation.client.city || '') : '',
            clientAddress: operation.client ? (operation.client.address || '') : '',
            requiresDelivery: !!$('#ck_requiresDeliveryV771', overlay)?.checked,
            deliveryRequestedDate: $('#ck_deliveryDateV771', overlay)?.value || '',
            deliveryAddress: $('#ck_deliveryAddressV771', overlay)?.value.trim() || (operation.client ? (operation.client.address || '') : ''),
            clientBusinessName: operation.client ? (operation.client.businessName || '') : '',
            date: editSaleV11 ? Number(editSaleV11.date || Date.now()) : Date.now(),
            syncStatus: 'cloud'
          };
        }
        operation.stage = 'save';
        if (editSaleV11 && !operation.saved) {
          const edited = await editSaleRemote(editSaleV11.id, operation.sale, (operation.sale.items || []).map(i => ({ product_id: i.productId, qty: i.qty })), 'Edición de venta');
          if (!edited.ok) throw new Error(edited.message || 'No se pudo editar la venta.');
          operation.saved = true;
        }
        if (!operation.saved) {
          try {
            await DB.put('sales', operation.sale);
            operation.saved = true;
          } catch (saveError) {
            const verification = await verifyCloudSaleV829(operation.sale.id);
            if (verification.ok && verification.sale) {
              operation.saved = true;
              await DB.put('sales', operation.sale, { silent:true });
              console.warn('NV_SALE_RECOVERED_AFTER_ERROR', operation.sale.id, saveError);
            } else {
              throw saveError;
            }
          }
        }
        operation.stage = 'refresh';
        await Promise.all([
          ...rawItems.map(item => window.syncCloudProductByIdV9 ? syncCloudProductByIdV9(item.product.id).catch(() => null) : Promise.resolve(null)),
          window.syncCloudSaleByIdV9 ? syncCloudSaleByIdV9(operation.sale.id).catch(() => null) : Promise.resolve(null)
        ]);
        if (!window.syncCloudProductByIdV9) await syncCloudProductsToLocal().catch(() => null);
        if (!window.syncCloudSaleByIdV9 && window.syncCloudSalesToLocal) await syncCloudSalesToLocal().catch(() => null);
        if (!AppState.sales.some(x => x.id === operation.sale.id)) AppState.sales.push(operation.sale);
        await writeAudit(editSaleV11 ? 'sale:edit' : 'sale:create', 'sales', operation.sale.id, null, operation.sale).catch(() => {});
        let deliveryWarning = '';
        if (!editSaleV11 && operation.sale.requiresDelivery && window.createDeliveryRequestFromSaleV771) {
          const delivery = await createDeliveryRequestFromSaleV771(operation.sale, operation.client || {}, {
            requestedDate: $('#ck_deliveryDateV771', overlay)?.value || new Date().toISOString().slice(0,10),
            priority: $('#ck_deliveryPriorityV771', overlay)?.value || 'normal',
            address: $('#ck_deliveryAddressV771', overlay)?.value.trim() || operation.sale.clientAddress || '',
            latitude: operation.client?.latitude ?? null,
            longitude: operation.client?.longitude ?? null,
            notes: $('#ck_deliveryNotesV771', overlay)?.value.trim() || ''
          });
          if (!delivery.ok) deliveryWarning = delivery.message || 'No se pudo crear la entrega pendiente.';
        }
        showToast(deliveryWarning ? `Venta guardada, pero revisa la entrega: ${deliveryWarning}` : (operation.sale.requiresDelivery ? 'Venta guardada y enviada a Entregas pendientes.' : 'Venta registrada en Supabase.'), deliveryWarning ? 'error' : undefined);
        operation.submitting = false;
        close();
        operation.stage = 'receipt';
        const receiptResult = await openSaleReceiptSafeV829(latestSaleV11(operation.sale));
        if (!receiptResult.ok) showToast(`La venta se guardó, pero no se abrió el recibo: ${receiptResult.message}`, 'error');
        _cart = {}; _cartPrices = {}; _saleDraftV827 = null; _nvWhOpen=null; renderVender();
      } catch (err) {
        operation.submitting = false; btn.disabled = false; btn.textContent = operation.saved ? 'Abrir recibo guardado' : 'Verificar y reintentar';
        const message = window.messageFromError ? messageFromError(err, 'No se pudo registrar la venta.') : (err.message || 'No se pudo registrar la venta.');
        const errorBox = $('#ckSaleErrorV829', overlay);
        if (errorBox) { errorBox.innerHTML = saleErrorHtmlV829(message, operation); errorBox.classList.remove('hidden'); errorBox.scrollIntoView({block:'nearest', behavior:'smooth'}); }
        showToast(message, 'error');
        console.error('NV_SALE_OPERATION_ERROR', { stage:operation.stage, operationId:operation.id, saved:operation.saved, error:err });
      }
    });
  });
}

function startSaleWithProduct(productId) {
  AppState.currentTab = 'vender';
  if(_nvWhOpen)_saleType='unit';
  _nvWhOpen=null;_saleDraftV827 = null;
  _cart = { [productId]: 1 };
  render();
}

function prepareSaleDraftV827(options = {}) {
  const requested = Array.isArray(options.items) ? options.items : [];
  const nextCart = {};
  requested.forEach(item => {
    const product = (AppState.products || []).find(p => String(p.id) === String(item.productId || '')) ||
      (AppState.products || []).find(p => normalizeSearch(p.name || '') === normalizeSearch(item.productName || ''));
    if (!product) return;
    const qty = Math.max(1, Math.floor(Number(item.quantity || item.qty || 1))); // se vende aunque falte stock: queda por entregar
    nextCart[product.id] = qty;
  });
  if (!Object.keys(nextCart).length) { showToast('No se encontró un producto válido para preparar la venta.', 'error'); return false; }
  _nvWhOpen=null;_cart = nextCart; _cartPrices = {};
  if (['unit','market','representative_transfer','reseller_unit','reseller_wholesale'].includes(String(options.saleType || ''))) _saleType = String(options.saleType);
  requested.forEach(item=>{const product=(AppState.products||[]).find(p=>String(p.id)===String(item.productId||''));if(!product)return;const base=Number(item.unitPrice||0)||Number(window.unitPrice?unitPrice(product):product.price||0);const manual=Number(item.manualPrice||0);if(manual>0&&Math.abs(manual-base)>.009){_cartPrices[product.id]={manualPrice:roundBs(manual),mode:item.adjustmentMode||'final',rawValue:item.adjustmentValue??null,reason:String(item.adjustmentReason||options.note||'Precio preparado por el Asistente IA'),basePrice:base,createdAt:Date.now()};}});
  const client = (AppState.clients || []).find(c => String(c.id) === String(options.clientId || '')) || null;
  if (client) AppState.lastClient = client;
  _saleDraftV827 = { clientId: client?.id || '', paymentMethod: String(options.paymentMethod || ''), note: String(options.note || ''), source: options.source || 'ai' };
  AppState.currentTab = 'vender';
  if (window.render) render(); else renderVender();
  showToast('Venta preparada. Revisa los datos antes de confirmar.');
  setTimeout(() => { if (Object.keys(_cart).length && AppState.currentTab === 'vender') openCheckoutSheet(); }, 180);
  return true;
}

window.nv123PrepareSale=function(q,saleId){
 if(!window.isAdmin?.()||sellerMode()||!/^nv123-[0-9a-f-]{36}$/.test(String(saleId))||!Array.isArray(q?.items)||!q.items.length)return false;
 if(Object.keys(_cart).length&&!confirm('Hay un carrito abierto. ¿Reemplazarlo por el pedido confirmado?'))return false;
 const cart={};for(const i of q.items){const p=AppState.products.find(x=>x.id===i.id);if(!p||!Number.isSafeInteger(i.quantity)||i.quantity<1||unitPrice(p)!==i.unit_price||Number(p.stock)<i.quantity){showToast('Precio, producto o stock cambió. Revisa el pedido antes de vender.','error');return false;}cart[i.id]=i.quantity;}
 _nvWhOpen=null;_cart=cart;_cartPrices={};_saleType='unit';_saleSelectedGroup=null;window._editSaleV11=null;window._ckCarryV11=null;
 _saleDraftV827={source:'commercial',saleId,actor:AppState.session.onlineUserId,name:q.name,phone:q.phone,total:q.total,items:q.items};AppState.currentTab='vender';if(window.render)render();else renderVender();setTimeout(()=>{if(_saleDraftV827?.saleId===saleId&&AppState.currentTab==='vender')openCheckoutSheet();},180);return true;
};
Object.assign(window, {
  renderVender,
  renderCatalogGrid,
  renderCartBar,
  startSaleWithProduct,
  prepareSaleDraftV827,
  openRecentSalesSheetV11,
  openSaleActionsSheetV11,
  openVoidSaleSheetV11,
  openAdjustPaymentSheetV11,
  loadSaleIntoCartV11,
  openBackordersSheetV11,
  backordersStatsV11,
  openSaleReceiptSafeV829,
  applyPercentGroupV7: applyPercentGroup,
  buildSalePriceBreakdownV7,
  openSalePriceEditorV7,
  salePriceBadgeV7,
  salePriceLabelV7,
  openPaymentMethodSelectorV826,
  paymentMethodLabelV826,
  paymentStatusLabelV826,
  paymentChoiceSummaryV826,
  paymentQrSourceV826,
  verifyCloudSaleV829,
  openSaleReceiptSafeV829
});

