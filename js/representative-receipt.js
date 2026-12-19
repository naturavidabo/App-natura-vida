/* Opt-in candidate. Only enable with the isolated receipt schema and verified accounts. */
(() => {
  'use strict';
  const enabled = () => window.NATURA_ONLINE_CONFIG?.representativeReceiptsEnabled === true;
  const actor = () => AppState.session?.onlineUserId;
  const admin = () => !!actor() && window.isAdmin?.() === true;
  const rep = () => !!actor() && ['regional_admin','regional_advanced','commercial_representative'].includes(AppState.session?.commercialRole);
  const text = value => escapeHtml(String(value ?? ''));
  const closeHeader = title => `<h2>${title}<button type="button" class="x" data-r-close aria-label="Cerrar">×</button></h2>`;
  const labels={reserved:'Pendiente de despacho',dispatched:'Enviado',received:'Recibido',difference:'Recibido con diferencia'};
  const toast = message => window.showToast?.(message,'error');
  const sb = () => window.getSupabaseClient?.();
  function same(id, role) { return enabled() && actor()===id && role(); }
  async function invoke(name,args) {
    const service=sb();
    if(!service) throw Error('No hay conexión. No se confirmó ningún cambio.');
    const {data,error}=await service.rpc(name,args);
    if(error) throw Error(error.message || 'No se pudo confirmar. Volvé a revisar antes de reintentar.');
    return data;
  }
  function bindAction(overlay, selector, id, role, task, done) {
    const button=overlay.querySelector(selector);
    const status=overlay.querySelector('[data-r-status]');
    button.onclick=async()=>{
      if(button.disabled || !same(id,role))return;
      button.disabled=true; status.textContent='Verificando…';
      try{
        const result=await task();
        if(same(id,role)&&overlay.isConnected)done(result);
      }catch(err){
        if(same(id,role)&&overlay.isConnected){status.textContent=err.message;button.disabled=false;}
      }
    };
  }
  function dispatch(order, refresh) {
    const id=actor();
    if(!same(id,admin))return;
    openSheet(`${closeHeader('Confirmar despacho')}<p>Pedido ${text(order.orderNumber || order.id)} · ${text(order.representativeName || 'Representante')}</p><p>Confirmá solo si la mercadería ya salió. Todavía no se acredita al representante.</p><p role="status" data-r-status></p><button class="btn block" data-r-save>Marcar enviado</button>`,(overlay,close)=>{
      overlay.querySelector('[data-r-close]').onclick=close;
      bindAction(overlay,'[data-r-save]',id,admin,()=>invoke('nv_rep_dispatch',{p_order_id:order.id}),()=>{close();refresh();});
    });
  }
  function receive(order, receipt, refresh) {
    const id=actor();
    if(!same(id,rep))return;
    const lines=Object.entries(receipt.expected||{});
    if(!lines.length||lines.some(([,v])=>!Number.isSafeInteger(Number(v.quantity))||Number(v.quantity)<1))return toast('No se pudo verificar el contenido del envío.');
    const findName=key=>(order.items||[]).find(x=>x.productId===key)?.productName||key;
    openSheet(`${closeHeader('Confirmar recepción')}<p>Pedido ${text(order.orderNumber || order.id)}. Anotá solo lo recibido en buen estado.</p>${lines.map(([key,v],i)=>`<div class="field"><label for="nvReceived${i}">${text(findName(key))} · enviados ${Number(v.quantity)}</label><input id="nvReceived${i}" type="number" inputmode="numeric" min="0" max="${Number(v.quantity)}" step="1" placeholder="Cantidad recibida"></div>`).join('')}<div class="field"><label for="nvReceiptNote">Motivo si faltan unidades</label><textarea id="nvReceiptNote" maxlength="500"></textarea></div><p role="status" data-r-status></p><button class="btn block" data-r-save>Confirmar lo recibido</button>`,(overlay,close)=>{
      overlay.querySelector('[data-r-close]').onclick=close;
      bindAction(overlay,'[data-r-save]',id,rep,()=>{
        const amounts=lines.map(([key,v],i)=>{
          const str=overlay.querySelector('#nvReceived'+i).value.trim();
          if(!/^\d+$/.test(str)||Number(str)>Number(v.quantity))throw Error('Indica una cantidad válida para cada producto.');
          return [key,Number(str)];
        });
        const note=overlay.querySelector('#nvReceiptNote').value.trim();
        if(amounts.some(([,amount],i)=>amount<Number(lines[i][1].quantity))&&!note)throw Error('Explicá la diferencia antes de confirmar.');
        return invoke('nv_rep_receive',{p_order_id:order.id,p_received:Object.fromEntries(amounts),p_note:note});
      }, state=>{close();window.showToast?.(state==='difference'?'Recepción guardada con diferencia.':'Recepción confirmada.');refresh();});
    });
  }
  function review(report, refresh) {
    const id=actor();if(!same(id,admin))return;
    const name=(AppState.products||[]).find(p=>p.id===report.product_id)?.name||report.product_id;
    openSheet(`${closeHeader('Revisar diferencia de stock')}<p>${text(name)} · Actual al reportar: ${text(report.expected)} · Conteo: ${text(report.counted)}</p><p>${text(report.note)}</p><p role="status" data-r-status></p><div class="v7OrderActions"><button class="btn" data-r-approve>Aprobar ajuste</button><button class="btn outline" data-r-reject>Rechazar reporte</button></div>`,(overlay,close)=>{
      overlay.querySelector('[data-r-close]').onclick=close;
      let choice=null;
      const send=approve=>{
        if(choice!==null&&choice!==approve)throw Error('Primero verificá si la decisión anterior se registró.');
        choice=approve;
        return invoke('nv_rep_review_stock',{p_id:report.id,p_approve:approve});
      };
      const done=()=>{close();refresh();};
      bindAction(overlay,'[data-r-approve]',id,admin,()=>send(true),done);
      bindAction(overlay,'[data-r-reject]',id,admin,()=>send(false),done);
    });
  }
  function reportStock(product) {
    const id=actor();
    if(!same(id,rep)||!product?.id)return;
    const request=crypto.randomUUID();
    openSheet(`${closeHeader('Reportar diferencia')}<p>${text(product.name)}. El stock no cambia hasta que administración apruebe el reporte.</p><div class="field"><label for="nvCounted">Unidades que contaste</label><input id="nvCounted" type="number" inputmode="numeric" min="0" max="1000000" step="1"></div><div class="field"><label for="nvStockNote">Motivo</label><textarea id="nvStockNote" maxlength="500"></textarea></div><p role="status" data-r-status></p><button class="btn block" data-r-save>Enviar a revisión</button>`,(overlay,close)=>{
      overlay.querySelector('[data-r-close]').onclick=close;
      let previous;
      bindAction(overlay,'[data-r-save]',id,rep,()=>{
        const value=overlay.querySelector('#nvCounted').value.trim(), note=overlay.querySelector('#nvStockNote').value.trim();
        if(!/^\d+$/.test(value)||Number(value)>1000000||!note)throw Error('Necesito el conteo y el motivo.');
        const args={p_id:request,p_product:product.id,p_counted:Number(value),p_note:note};
        if(previous&&previous!==JSON.stringify(args))throw Error('El envío anterior puede haberse registrado. Reintentá con los mismos datos.');
        previous=JSON.stringify(args);return invoke('nv_rep_report_stock',args);
      },()=>{close();window.showToast?.('Reporte enviado. El stock no cambió.');});
    });
  }
  async function mount(root, orders, mode, refresh) {
    const role=mode==='admin'?admin:rep, id=actor();
    if(!same(id,role)||!root?.isConnected)return;
    const client=sb(), byId=new Map(orders.map(o=>[o.id,o]));
    if(!client)return;
    const reports=mode==='admin'?client.from('nv_rep_stock_reports').select('id,representative_user_id,product_id,expected,counted,note').eq('state','pending').order('created_at').limit(50):Promise.resolve({data:[]});
    const ids=[...byId.keys()].slice(0,500);
    const receipts=ids.length?client.from('nv_rep_receipts').select('order_id,representative_user_id,state,expected,received,note').in('order_id',ids):Promise.resolve({data:[]});
    try{
      const [r,d]=await Promise.all([receipts,reports]);
      if(!same(id,role)||!root.isConnected)return;
      if(r.error||d.error)throw Error();
      const rows=new Map((r.data||[]).map(x=>[x.order_id,x]));
      for(const slot of root.querySelectorAll('[data-nv-receipt-slot]')){
        const key=slot.dataset.nvReceiptSlot, row=rows.get(key), order=byId.get(key);
        if(!row||!labels[row.state]||!order)continue;
        slot.innerHTML=`<p class="v7OrderNote">${labels[row.state]}${row.note?' · '+text(row.note):''}</p>`;
        const action=mode==='admin'&&row.state==='reserved'?['Marcar despacho',()=>dispatch(order,refresh)]:
          mode==='rep'&&row.state==='dispatched'?['Confirmar recepción',()=>receive(order,row,refresh)]:null;
        if(action){const b=document.createElement('button');b.className='btn sm outline';b.type='button';b.textContent=action[0];b.onclick=action[1];slot.append(b);}
      }
      const box=root.querySelector('[data-nv-stock-reports]');
      if(box){
        const data=d.data||[];
        box.innerHTML=`<h3>Diferencias de stock</h3>${data.map(x=>{
          const name=(AppState.products||[]).find(p=>p.id===x.product_id)?.name||x.product_id;
          const representative=window.profileNameV800?.(x.representative_user_id)||'Representante';
          return `<div class="v7OrderNote"><b>${text(name)}</b> · ${text(representative)}<p>${text(x.note)}</p><button type="button" class="btn sm outline" data-nv-review="${text(x.id)}">Revisar diferencia</button></div>`;
        }).join('')||'<p>No hay diferencias de conteo pendientes.</p>'}`;
        box.querySelectorAll('[data-nv-review]').forEach(b=>b.onclick=()=>{const row=data.find(x=>x.id===b.dataset.nvReview);if(row)review(row,refresh);});
      }
    }catch(_){
      if(!same(id,role)||!root.isConnected)return;
      const p=document.createElement('p');p.setAttribute('role','status');p.textContent='No se pudo verificar recepción y diferencias. Recargá esta bandeja antes de registrar algo.';root.prepend(p);
    }
  }
  window.nvRepReceiptCandidateV131={mount,reportStock};
})();
