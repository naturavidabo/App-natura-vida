/* NATURA VIDA V7 — recibos virtuales, PDF y compartir con cualquier aplicación. */

(() => {
  async function loadImageV7(src) {
    if (!src) return null;
    const source = String(src);

    const openImage = (url, crossOrigin = false) => new Promise(resolve => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });

    // Los dataURL ya son seguros para el canvas.
    if (source.startsWith('data:image/')) return openImage(source);

    // Convierte la imagen remota a Blob local. Esto evita que el QR desaparezca
    // del recibo por caché o por restricciones CORS del canvas.
    try {
      const response = await fetch(source, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const image = await openImage(objectUrl);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
        if (image) return image;
      }
    } catch (_) {}

    // Compatibilidad para URLs públicas que permiten carga directa.
    return openImage(source, true);
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    let line = '';
    let lines = 0;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        lines += 1;
        line = word;
        if (lines >= maxLines - 1) break;
      } else line = test;
    }
    if (line && lines < maxLines) ctx.fillText(line, x, y);
    return y + lineHeight;
  }

  function documentOwnerProfile(userId, documentData = {}) {
    const exact = userId && window.commercialProfileFor ? commercialProfileFor(userId) : null;
    if (exact) return exact;

    const own = window.myCommercialProfile ? myCommercialProfile() : null;
    if (own && (!userId || own.userId === userId || userId === AppState.session.onlineUserId || userId === AppState.session.userId)) {
      return own;
    }

    return {
      userId: userId || null,
      businessName: documentData.sellerBusinessName || documentData.businessName || '',
      receiptMessage: documentData.sellerReceiptMessage || documentData.receiptMessage || '',
      qrUrl: documentData.sellerQrUrl || documentData.qrUrl || ''
    };
  }

  function documentOwnerName(userId, fallback, documentData = {}) {
    const cp = documentOwnerProfile(userId, documentData);
    return cp.businessName || documentData.sellerBusinessName || fallback || AppState.settings.businessName || 'NATURA VIDA';
  }

  function saleNoteShortagesV131(documentData) {
    const items = documentData.items || [];
    return Object.entries((documentData.backorders && typeof documentData.backorders === 'object') ? documentData.backorders : {})
      .filter(([, qty]) => Number(qty) > 0)
      .map(([pid, qty]) => ({ name: String((items.find(i => String(i.productId) === String(pid)) || {}).productName || 'Producto'), qty: Number(qty) }));
  }

  async function buildV7ReceiptCanvas(documentData, kind = 'sale') {
    const isSaleNote = kind === 'sale-note';
    const unitReceipt = kind === 'sale' && ['unit','reseller_unit'].includes(String(documentData.type || documentData.saleType || documentData.sale_type || ''));
    const items = documentData.items || [];
    const isPendingOrder = kind === 'order' && documentData.paymentStatus !== 'paid' && documentData.status !== 'paid';
    const saleBalance = window.saleBalanceV725 ? saleBalanceV725(documentData) : Number(documentData.pendingBalance || 0);
    const isPartialSale = kind === 'sale' && saleBalance > 0;
    const ownerId = kind === 'order' ? documentData.sellerUserId : documentData.sellerId;

    // Antes de dibujar, vuelve a consultar el perfil si todavía no está en memoria.
    // Así el recibo toma el QR recién guardado incluso en otro dispositivo.
    if (window.fetchCommercialProfilesV7 && (!AppState.commercialProfiles || !AppState.commercialProfiles.length || !commercialProfileFor(ownerId))) {
      await fetchCommercialProfilesV7().catch(() => null);
    }

    const ownerProfile = documentOwnerProfile(ownerId, documentData);
    const ownerName = documentOwnerName(ownerId, documentData.sellerName, documentData);
    const receiptMethod = String(documentData.paymentMethod || (Number(documentData.pendingBalance || 0) > .009 ? 'credit' : 'cash'));
    const receiptMethodLabel = window.paymentMethodLabelV826 ? paymentMethodLabelV826(receiptMethod) : ({cash:'Efectivo',qr:'QR / transferencia',credit:'A crédito'}[receiptMethod] || 'No especificado');
    const logo = await loadImageV7(AppState.settings.logo || 'img/brand/natura-vida-logo.jpeg');
    const width = 720;
    const itemHeight = 42;
    const qrBlock = 105;
    const messageBlock = 72;
    const backorderList = isSaleNote ? saleNoteShortagesV131(documentData) : [];
    const extraBlock = (documentData.edited ? 36 : 0) + (backorderList.length ? 40 + backorderList.length * 24 : 0);
    const height = 420 + items.length * itemHeight + qrBlock + messageBlock + extraBlock;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = unitReceipt ? '#f1f4e7' : '#f7fbf8';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = unitReceipt ? '#fcfdf5' : '#ffffff';
    ctx.beginPath();
    ctx.roundRect(26, 22, width - 52, height - 44, 28);
    ctx.fill();

    const grad = ctx.createLinearGradient(26, 22, width - 26, 170);
    grad.addColorStop(0, unitReceipt ? '#345a37' : '#075b35');
    grad.addColorStop(1, unitReceipt ? '#52764a' : '#18a566');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(26, 22, width - 52, 148, [28, 28, 8, 8]);
    ctx.fill();

    if (logo) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(88, 90, 42, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(logo, 46, 48, 84, 84);
      ctx.restore();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px Inter, Arial';
    ctx.fillText(ownerName, logo ? 150 : 58, 82);
    ctx.font = '500 15px Inter, Arial';
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillText(isSaleNote ? 'Nota de venta · No es recibo' : isPendingOrder ? 'Orden pendiente de pago' : (isPartialSale ? 'Recibo con saldo pendiente' : (kind === 'order' ? 'Comprobante de compra' : (receiptMethod === 'credit' ? 'Comprobante de venta a crédito' : receiptMethod === 'qr' ? 'Recibo de pago QR / transferencia' : 'Recibo de venta al contado'))), logo ? 150 : 58, 108);
    ctx.font = '700 16px JetBrains Mono, monospace';
    ctx.fillText(documentData.receiptNumber || documentData.orderNumber || documentData.documentNumber || 'DOCUMENTO', logo ? 150 : 58, 136);

    if (unitReceipt) {
      ctx.textAlign = 'right';
      ctx.font = '700 15px Inter, Arial';
      ctx.fillText('Venta unitaria', width - 58, 136);
      ctx.textAlign = 'left';
    }

    let y = 208;
    ctx.fillStyle = '#153c2b';
    ctx.font = '700 18px Inter, Arial';
    ctx.fillText(kind === 'order' ? 'Representante' : 'Cliente', 58, y);
    ctx.font = '700 20px Inter, Arial';
    ctx.fillStyle = '#102a20';
    ctx.fillText(documentData.clientName || documentData.representativeName || 'Sin nombre', 58, y + 30);
    ctx.font = '400 15px Inter, Arial';
    ctx.fillStyle = '#60766b';
    const contact = [documentData.clientPhone || documentData.representativePhone, documentData.clientCity || ''].filter(Boolean).join(' · ');
    if (contact) ctx.fillText(contact, 58, y + 54);

    ctx.textAlign = 'right';
    ctx.font = '600 14px Inter, Arial';
    ctx.fillText(new Date(documentData.paidAt || documentData.date || documentData.createdAt || Date.now()).toLocaleString('es-BO'), width - 58, y + 12);
    ctx.fillStyle = '#0a7a45';
    ctx.font = '800 18px Inter, Arial';
    ctx.fillText(isSaleNote ? (backorderList.length ? 'ENTREGA PENDIENTE' : 'NOTA DE VENTA') : isPendingOrder ? 'PENDIENTE DE PAGO' : (isPartialSale ? 'PAGO PARCIAL' : (receiptMethod === 'credit' ? 'VENTA A CRÉDITO' : receiptMethod === 'qr' ? 'PAGO DIGITAL' : 'PAGO AL CONTADO')), width - 58, y + 43);
    ctx.textAlign = 'left';

    y += 95;
    ctx.strokeStyle = '#dce9e1';
    ctx.beginPath(); ctx.moveTo(58, y); ctx.lineTo(width - 58, y); ctx.stroke();
    y += 34;

    ctx.font = '700 14px Inter, Arial';
    ctx.fillStyle = '#315c47';
    ctx.fillText('Producto', 58, y);
    ctx.textAlign = 'center'; ctx.fillText('Cant.', 480, y);
    ctx.textAlign = 'right'; ctx.fillText('Subtotal', width - 58, y);
    ctx.textAlign = 'left';
    y += 26;

    ctx.font = '500 16px Inter, Arial';
    items.forEach(item => {
      ctx.fillStyle = '#173a29';
      const product = String(item.productName || item.name || 'Producto');
      ctx.fillText(product.length > 37 ? product.slice(0, 35) + '…' : product, 58, y);
      ctx.fillStyle = '#60766b';
      ctx.font = '400 12px Inter, Arial';
      ctx.fillText(`${fmtMoney(item.unitPrice || 0)} c/u`, 58, y + 17);
      ctx.font = '600 15px Inter, Arial';
      ctx.textAlign = 'center'; ctx.fillText(String(item.qty || 0), 480, y + 7);
      ctx.textAlign = 'right'; ctx.fillText(fmtMoney(item.subtotal || ((item.qty || 0) * (item.unitPrice || 0))), width - 58, y + 7);
      ctx.textAlign = 'left';
      y += itemHeight;
    });

    if (documentData.edited) {
      ctx.fillStyle = '#8a5a12';
      ctx.font = '700 14px Inter, Arial';
      const before = documentData.previousTotal !== undefined && documentData.previousTotal !== null ? ` · total anterior ${fmtMoney(documentData.previousTotal)}` : '';
      ctx.fillText(`VENTA EDITADA${before}`, 58, y + 6);
      y += 36;
    }
    if (backorderList.length) {
      ctx.fillStyle = '#b3261e';
      ctx.font = '800 14px Inter, Arial';
      ctx.fillText('POR ENTREGAR (sin stock al momento de la venta)', 58, y + 6);
      y += 28;
      ctx.font = '600 14px Inter, Arial';
      backorderList.forEach(b => { ctx.fillText(`${b.qty} × ${b.name.length > 40 ? b.name.slice(0, 38) + '…' : b.name}`, 70, y + 6); y += 24; });
      y += 8;
    }
    y += 8;
    ctx.strokeStyle = '#dce9e1';
    ctx.beginPath(); ctx.moveTo(58, y); ctx.lineTo(width - 58, y); ctx.stroke();
    y += 42;
    ctx.fillStyle = '#60766b';
    ctx.font = '700 17px Inter, Arial';
    ctx.fillText(isSaleNote ? 'TOTAL VENTA' : isPendingOrder ? 'TOTAL A DEPOSITAR' : (isPartialSale ? 'TOTAL VENTA' : 'TOTAL PAGADO'), 58, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#075b35';
    ctx.font = '800 32px Inter, Arial';
    ctx.fillText(fmtMoney(documentData.total || 0), width - 58, y + 4);
    ctx.textAlign = 'left';
    if (isPartialSale) {
      y += 36;
      ctx.fillStyle = '#8a5a12';
      ctx.font = '700 15px Inter, Arial';
      ctx.fillText('Pagado: ' + fmtMoney(window.salePaidTotalV725 ? salePaidTotalV725(documentData) : Number(documentData.amountPaid || 0)), 58, y);
      ctx.textAlign = 'right';
      ctx.fillText('Saldo: ' + fmtMoney(saleBalance), width - 58, y);
      ctx.textAlign = 'left';
    }
    y += 52;

    ctx.fillStyle = '#4f6b5e';
    ctx.font = '600 16px Inter, Arial';
    wrapText(ctx, 'Gracias por su compra.', 58, y + 8, width - 116, 23, 2);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#315c47';
    ctx.font = '700 14px Inter, Arial';
    if (!isSaleNote) ctx.fillText(`Forma de pago: ${receiptMethodLabel}`, width - 58, y + 8);
    ctx.textAlign = 'left';
    y += 50;

    const customReceiptMessage = String(ownerProfile.receiptMessage || '').trim();
    const closingMessage = customReceiptMessage && !/(gracias|preferencia|confiar|consulta|escanea|pago)/i.test(customReceiptMessage)
      ? customReceiptMessage
      : 'Gracias por confiar en Natura Vida Bolivia.';
    ctx.fillStyle = '#60766b';
    ctx.font = '500 15px Inter, Arial';
    ctx.textAlign = 'center';
    wrapText(ctx, closingMessage, width / 2, y, width - 130, 21, 3);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#9aaba2';
    ctx.font = '500 12px Inter, Arial';
    ctx.textAlign = 'center';
    ctx.fillText('Natura Vida Bolivia', width / 2, height - 36);
    ctx.textAlign = 'left';
    return canvas;
  }

  function receiptPdfV131(canvas) {
    const {jsPDF}=window.jspdf;
    const pdf=new jsPDF({unit:'pt',format:[canvas.width,canvas.height]});
    pdf.addImage(canvas.toDataURL('image/jpeg',0.94),'JPEG',0,0,canvas.width,canvas.height);
    return pdf;
  }

  async function downloadCanvasV7(canvas,fileName,type='pdf') {
    if(type==='pdf'){
      try{
        if(!window.jspdf?.jsPDF)await window.ensureJsPdfV9?.();
        receiptPdfV131(canvas).save(`${fileName}.pdf`);
        showToast('PDF descargado.');
      }catch{showToast('No se pudo cargar el generador de PDF. Reintenta con conexión.','error');}
      return;
    }
    canvas.toBlob(blob=>{
      if(!blob)return;
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download=`${fileName}.jpg`;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1500);
    },'image/jpeg',0.94);
  }

  async function shareCanvasV7(canvas,fileName,title,text) {
    // La precarga empieza al abrir el recibo; así el gesto de compartir
    // llega al sistema sin esperar un paso de red.
    if(!window.jspdf?.jsPDF)return downloadCanvasV7(canvas,fileName,'pdf');
    try{
      const file=new File([receiptPdfV131(canvas).output('blob')],`${fileName}.pdf`,{type:'application/pdf'});
      const data={files:[file],title,text};
      if(navigator.share&&(!navigator.canShare||navigator.canShare(data))){
        try{await navigator.share(data);return;}
        catch(error){if(error?.name==='AbortError')return;}
      }
      await downloadCanvasV7(canvas,fileName,'pdf');
    }catch{showToast('No se pudo compartir el PDF. Prueba Descargar PDF.','error');}
  }

  async function openV7ReceiptPreview(data, kind = 'sale') {
    if(!window.jspdf?.jsPDF&&window.ensureJsPdfV9)void window.ensureJsPdfV9().catch(()=>{});
    const canvas = await buildV7ReceiptCanvas(data, kind);
    const isSaleNote = kind === 'sale-note';
    const pending = kind === 'order' && data.paymentStatus !== 'paid' && data.status !== 'paid';
    const title = isSaleNote ? 'Nota de venta' : pending ? 'Orden de pago' : 'Recibo virtual';
    const number = String(data.receiptNumber || data.orderNumber || data.documentNumber || `NV-${Date.now()}`).replace(/[^a-z0-9_-]/gi, '_');
    const fileName = isSaleNote ? `Nota-de-venta-${number}` : number;
    const alternate = isSaleNote ? 'sale' : kind === 'sale' && saleNoteShortagesV131(data).length ? 'sale-note' : '';
    openSheet(`
      <h2>${title} <span class="x" id="closeSheet">✕</span></h2>
      <div class="v7ReceiptPreview"><img id="v7ReceiptImage" alt="${title}"></div>
      <div class="v7DocActions">
        <button class="btn outline block" id="v7DownloadReceipt">Descargar PDF</button>
        <button class="btn block" id="v7ShareReceipt">Compartir PDF</button>
      </div>
      ${alternate ? `<button class="btn outline block" id="v7SwitchDocument">${isSaleNote ? 'Ver recibo' : 'Ver nota de venta'}</button>` : ''}
    `, (overlay, close) => {
      $('#v7ReceiptImage', overlay).src = canvas.toDataURL('image/jpeg', 0.9);
      $('#closeSheet', overlay).addEventListener('click', close);
      $('#v7DownloadReceipt', overlay).addEventListener('click', () => downloadCanvasV7(canvas, fileName, 'pdf'));
      $('#v7ShareReceipt', overlay).addEventListener('click', () =>
        shareCanvasV7(canvas, fileName, isSaleNote ? 'Nota de venta Natura Vida' : pending ? 'Orden de pago Natura Vida' : 'Recibo Natura Vida', `${fileName} · Total ${fmtMoney(data.total || 0)}`));
      $('#v7SwitchDocument', overlay)?.addEventListener('click', () => { close(); void openV7ReceiptPreview(data, alternate); });
    });
  }

  Object.assign(window, {
    buildV7ReceiptCanvas,
    downloadCanvasV7,
    shareCanvasV7,
    openV7ReceiptPreview
  });
})();
