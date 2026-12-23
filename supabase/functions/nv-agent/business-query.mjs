import { normalizePresentation } from './commands.mjs';
import { summarizeDeliveryReadiness } from './delivery-readiness.mjs';
// Read-only summaries. Caller owns authentication, RLS/scoping and complete pagination.
// Adapter methods return {rows, checkedAt: ISO timestamp, complete:true} only after
// successful reads. inventory() → {id,name,sku,stock,minStock}, salesToday({from,to})
// → {id,total,status}, wholesalePending() → {id,status}, with canonical statuses below.
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
export function parseBusinessQuery(text) {
  let q=normalize(text).replace(/^[¿¡]+|[?.!]+$/g,'').replace(/^(?:pepe[, ]+|por favor[, ]+)/,'');
  if (!q || q.length>300 || /\b(?:ingresa|ingresar|ingreses|incorpora|incorporar|mete|metele|agrega|agregar|agregues|anade|anadir|suma|sumar|incrementa|incrementar|sube|subele|aumenta|aumentar|modifica|modificar|cambia|cambiar|actualiza|establece|anula|borra|elimina|ajusta|fija|descuenta|registra|registrar|confirma|cancela|ejecuta)\b/.test(q)) return null;
  if(/^(?:que (?:debo|tengo que|me conviene) (?:atender|hacer|revisar) primero(?: hoy)?|que priorizo(?: hoy)?|prioridades (?:del negocio|de hoy)|que es prioritario hoy)$/.test(q))
    return {intent:'business_priorities'};
  if(/^(?:que (?:pedidos (?:mayoristas )?)?(?:puedo|podemos) (?:entregar|completar)(?: hoy)?(?: con (?:mi |el )?(?:stock|inventario)(?: actual)?)?|(?:cuales|cuantos) pedidos (?:mayoristas )?(?:puedo entregar|tienen stock|puedo completar)(?: hoy)?|pedidos (?:mayoristas )?(?:listos para entregar|que puedo entregar))$/.test(q))
    return {intent:'delivery_readiness'};
  const combined=q.match(/^(.+?)\s+y\s+(cuanto (?:me )?(?:falta|queda|hay)(?: por| para)? cobrar|saldo por cobrar|cuentas por cobrar)$/);
  if(combined){
    const sales=parseBusinessQuery(combined[1]);
    if(sales?.intent==='sales_today')return {intent:'sales_and_receivables',period:sales.period||'today',salesText:combined[1],receivablesText:combined[2]};
  }
  // A bounded multi-read is accepted only if every complete clause independently parses.
  const clauses=q.split(/\s*(?:;|\s+y\s+|\s+ademas\s+|\s+tambien\s+)\s*/).filter(Boolean);
  if(clauses.length>=2&&clauses.length<=4){const parsed=clauses.map(c=>parseBusinessQuery(c));if(parsed.every(x=>x&& !['clarify','multi_read','business_overview'].includes(x.intent)))return {intent:'multi_read',clauses};}
  // Explicit synonyms; never discard unknown filters or names.
  if(/^(?:como (?:esta|va|marcha) (?:mi |el )?negocio|dame (?:un |el )?resumen (?:del|de mi) negocio|panorama (?:general|del negocio)|estado (?:general|del negocio))$/.test(q))return {intent:'business_overview'};
  if(/^(?:inventario completo|todo el inventario|muestrame (?:todo )?el inventario|que productos (?:tengo|tenemos) disponibles|como esta (?:mi |el )?inventario)$/.test(q))return {intent:'inventory_overview'};
  if(/^(?:que (?:productos|mercaderia) (?:necesito|debemos|debo|tengo que) reponer|que productos (?:estan por agotarse|faltan)|que necesito reponer)$/.test(q))return {intent:'low_stock'};
  if(/^(?:quienes me deben(?: dinero)?|quien me debe(?: dinero)?|cuanto me deben|cuanto dinero (?:me deben|falta cobrar)|que dinero falta cobrar)$/.test(q))return {intent:'receivables_open'};
  q=q.replace(/^(?:me puedes decir|podrias decirme|quisiera saber|quiero saber|necesito saber|dime|decime) /,'').replace(/^(?:cuanto (?:facturamos|facture|hemos vendido)) /,'cuanto vendimos ');
  const matches=[];
  if (/\b(?:stock bajo|stock critico|productos por agotarse|quedan pocas unidades|alertas de inventario)\b/.test(q)) matches.push({intent:'low_stock'});
  if (/\b(?:ventas?\b|vendi\b|vendimos\b|vendio\b)/.test(q)){
    const periodHits=[['today',/\bhoy\b/],['yesterday',/\bayer\b/],['week',/\besta semana\b/],['month',/\beste mes\b/]].filter(([,pattern])=>pattern.test(q));
    if(periodHits.length>1)return {intent:'clarify',answer:'Indica un solo periodo: hoy, ayer, esta semana o este mes.'};
    if(periodHits.length){
      const exact=/^(?:(?:(?:muestrame|muestra|consulta|dame|revisa) )?(?:(?:las|mis) )?ventas?(?: registradas?)?(?: de)?|cuantas? ventas? (?:se registraron|tengo|hubo|hicimos|hice)|cuanto (?:se vendio|vendimos|vendi))(?: en)? (?:hoy|ayer|esta semana|este mes)$/.test(q);
      if(!exact)return {intent:'clarify',answer:'Puedo consultar el total de ventas registradas de hoy, ayer, esta semana o este mes. Aún no lo filtro por cliente o producto.'};
      matches.push(periodHits[0][0]==='today'?{intent:'sales_today'}:{intent:'sales_today',period:periodHits[0][0]});
    }
  }
  if (/\b(?:pedido[s]? .*?(?:por entregar|pendientes?)|pedidos? por entregar)\b/.test(q)) matches.push({intent:'wholesale_pending'});
  if (/^(?:cobranzas|cuanto (?:me )?(?:falta|queda|hay)(?: por| para)? cobrar|saldo por cobrar|cuentas por cobrar|que ventas (?:siguen |estan )?pendientes de (?:pago|cobro))$/.test(q)) matches.push({intent:'receivables_open'});
  if (matches.length>1) return {intent:'clarify',answer:'Consulta un tema a la vez: stock, ventas de hoy o pedidos mayoristas por entregar.'};
  if (matches.length) return matches[0];
  const city=q.match(/^(?:(?:muestra(?:me)?|busca(?:r|me)?|lista|dame)\s+(?:(?:el|la|los|las|todos|todas)\s+)*)?(?:clientes|clientas)\s+(?:en|de la zona|de la ciudad)\s+(.+)$/)?.[1];
  if(city)return {intent:'client_search',field:'city',query:city};
  const client=q.match(/^(?:(?:muestra(?:me)?|busca(?:r|me)?|lista|dame)\s+(?:(?:el|la|los|las|todos|todas)\s+)*)?(?:cliente[s]?|clienta[s]?)\s+(?:(?:que se llama[n]?|llamad[oa]s?|con nombre|con|por nombre)\s+)?(.+)$/)?.[1];
  if(client&&/^de\s/.test(client))return {intent:'clarify',answer:'¿Buscas un nombre o una ubicación? Por ejemplo: «Clientes con María» o «Clientes en Santa Cruz».'};
  if(client)return {intent:'client_search',field:'name',query:client};
  const bareClient=q.match(/^(?:quiero (?:buscar|encontrar)|busca(?:r|me)?) (?:a )?([a-z][a-z' -]{1,75})$/)?.[1];
  if(bareClient&&!/\b(?:ventas?|pedidos?|stock|inventario|cobrar|cobranzas|pagos?|recibos?|facturas?|productos?)\b/.test(bareClient))return {intent:'client_search',field:'name',query:bareClient};
  if(/^(?:clientes|clientas)$/.test(q))return {intent:'clarify',answer:'Indica un nombre o una ubicación. Por ejemplo: «Clientes con María».'};
  const priceQuery=q.match(/^(?:cuanto cuesta|cuanto vale|(?:dime |consulta |muestra(?:me)? )?precio(?:s)?(?: publico| mayorista| revendedor)? (?:de|del|de la)) (.+)$/)?.[1];
  if(priceQuery)return {intent:'product_price',product:priceQuery};
  const product=q.match(/^(?:(?:cuanto|cuantos|cuantas) (?:stock (?:hay|queda)(?: de)?|me queda(?:n)?|queda(?:n)?)(?: de)?|(?:consulta|ver|muestra)?\s*(?:stock|existencias|inventario)(?: (?:actual )?(?:de|del|de la))?)\s+(.+)$/)?.[1];
  if (product) return {intent:'product_stock',product:product.replace(/^(?:del |de la |de |el |la )/,'')};
  if (/^(?:stock|existencias|inventario)$/.test(q)) return {intent:'clarify',answer:'Escribe el nombre o SKU del producto que quieres consultar, o pide stock bajo.'};
  return null;
}

// Bolivia UTC-04:00. IANA local date controls the day label; boundaries are ISO UTC.
export function boliviaDayBounds(now) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/La_Paz',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const f=k=>Number(parts.find(p=>p.type===k).value);
  const from=Date.UTC(f('year'),f('month')-1,f('day'),4);
  return {from:new Date(from).toISOString(),to:new Date(from+86400000).toISOString()};
}
export function boliviaSalesBounds(now,period='today'){
  const day=boliviaDayBounds(now), dayStart=new Date(day.from);
  if(period==='yesterday')return {from:new Date(+dayStart-86400000).toISOString(),to:day.from};
  if(period==='week'||period==='month'){
    const start=new Date(dayStart);
    if(period==='week')start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
    else start.setUTCDate(1);
    return {from:start.toISOString(),to:new Date(+now+1).toISOString()};
  }
  return day;
}
const none=(intent,answer)=>({intent,answer,source:null,checked_at:null});
const unavailable=intent=>none(intent,'No pude confirmar los datos en Supabase. No puedo decir que el resultado sea cero.');
const amount=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)?Number(v):NaN;
const signedStock=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v)?Number(v):NaN;
const cents=v=>{const n=amount(v), x=Math.round(n*100);return Number.isSafeInteger(x)&&x>=0&&Math.abs(n*100-x)<0.00001?x:NaN;};
const label=s=>typeof s==='string'?s.trim().slice(0,120):'';
// Only pending customer orders with no recorded sale belong to the projection.
function summarizeWholesaleExposure(result,now){
  const checked=Date.parse(result?.checkedAt),rows=result?.rows;
  if(!result?.complete||!Array.isArray(rows)||!Number.isFinite(checked)||checked>+now+60000)return null;
  const seen=new Set(),pending=[];
  for(const row of rows){
    if(typeof row?.id!=='string'||!row.id||seen.has(row.id)||!['pending','delivered','cancelled'].includes(row.status))return null;
    seen.add(row.id);
    if(row.status!=='pending'||row.sale_id!=null)continue;
    if(!Array.isArray(row.lines)||!row.lines.length)return null;
    let total=0;
    for(const line of row.lines){
      const qty=amount(line?.qty),price=cents(line?.price),subtotal=qty*price;
      if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(subtotal)||subtotal<0)return null;
      total+=subtotal;
      if(!Number.isSafeInteger(total))return null;
    }
    pending.push({name:label(row.name)||'Pedido sin nombre',total});
  }
  const total=pending.reduce((sum,row)=>sum+row.total,0);
  if(!Number.isSafeInteger(total))return null;
  return {total,count:pending.length,examples:pending.sort((a,b)=>b.total-a.total).slice(0,5)};
}
export async function answerBusinessQuery(text,adapter,{now=new Date()}={}) {
  const p=parseBusinessQuery(text);
  if (!p) return none('unsupported','Puedo consultar stock por producto, stock bajo, ventas de hoy y pedidos mayoristas por entregar. No preparo cambios en esta consulta.');
  const {intent}=p;
  if (intent==='clarify') return none(intent,p.answer);
  if(intent==='business_overview'||intent==='multi_read'){
    const queries=intent==='multi_read'?p.clauses:['Ventas de hoy','Ventas de este mes','Cuentas por cobrar','Stock bajo','Que pedidos puedo entregar hoy'];
    const sections=await Promise.all(queries.map(q=>answerBusinessQuery(q,adapter,{now})));
    const verified=sections.filter(s=>s.source==='supabase'&&!s.partial).length;
    const observed=sections.filter(s=>s.source==='supabase'&&Number.isFinite(Date.parse(s.checked_at))).length;
    return {intent,answer:sections.map(s=>s.answer).join('\n'),source:verified===sections.length?'supabase':null,checked_at:verified===sections.length?new Date(now).toISOString():null,partial:verified!==sections.length,verifiedParts:observed,completeParts:verified,sections};
  }
  if(intent==='business_priorities'){
    const [delivery,collection,stock]=await Promise.all(['Que pedidos puedo entregar hoy','Cuanto falta por cobrar','Stock bajo'].map(q=>answerBusinessQuery(q,adapter,{now})));
    const confirmed=x=>x?.source==='supabase'&&Number.isFinite(Date.parse(x.checked_at));
    const ship=confirmed(delivery)?delivery.delivery_plan?.counts:null;
    const due=confirmed(collection)&&Number.isFinite(collection.pending_bob)?collection.pending_bob:null;
    const low=confirmed(stock)&&Number.isSafeInteger(stock.count)?stock.count:null;
    const stockUnknown=confirmed(stock)?stock.unverified_count:0;
    if(!ship&&due===null&&low===null)return none(intent,'No pude verificar pedidos, cobranzas ni inventario. No puedo recomendar una prioridad con esos datos.');
    const observations=[];
    if(ship?.short)observations.push(`Revisá primero los ${ship.short} ${ship.short===1?'pedido con faltantes':'pedidos con faltantes'} antes de prometer la entrega.`);
    else if(ship?.ready)observations.push(`Podés revisar los ${ship.ready} ${ship.ready===1?'pedido completo':'pedidos completos'} para coordinar la entrega.`);
    if(due>0)observations.push('Revisá el saldo pendiente de ventas registradas. No incluye cuentas históricas importadas.');
    if(low>0)observations.push('Revisá la reposición de los productos con stock bajo.');
    if(!observations.length)observations.push('No encontré una acción urgente en los datos que pude verificar.');
    if(!ship||ship.unverified||due===null||low===null||stockUnknown)observations.push('Hay datos sin verificar; no los tomé como cero.');
    return {intent,answer:observations.join(' '),source:'supabase',checked_at:new Date(now).toISOString(),partial:!ship||!!ship.unverified||due===null||low===null||!!stockUnknown,
      priorities:{ready:ship?.ready??null,short:ship?.short??null,orders_unverified:ship?.unverified??null,due,low,stock_unverified:stockUnknown}};
  }
  if(intent==='delivery_readiness'){
    let plan=null;
    try{plan=summarizeDeliveryReadiness(await adapter.deliveryReadiness(),now);}catch{}
    if(!plan)return none(intent,'No pude cruzar pedidos con el stock actual. No puedo confirmar qué pedidos se pueden entregar.');
    const c=plan.counts;
    const answer=plan.total?`Pedidos mayoristas: ${c.ready} completos con el stock disponible, ${c.short} con faltantes y ${c.unverified} sin verificar.`:'No hay pedidos mayoristas pendientes sin venta vinculada.';
    return {intent,answer,source:'supabase',checked_at:plan.checked_at,partial:c.unverified>0,delivery_plan:plan};
  }
  if(intent==='sales_and_receivables'){
    const [sales,receivables]=await Promise.all([answerBusinessQuery(p.salesText,adapter,{now}),answerBusinessQuery(p.receivablesText,adapter,{now})]);
    const verified=sales.source==='supabase'&&receivables.source==='supabase';
    return {intent,period:p.period,answer:[sales.answer,receivables.answer].join(' '),source:verified?'supabase':null,checked_at:verified?receivables.checked_at:null,partial:!verified||!!receivables.partial,sales,receivables};
  }
  try {
    const result=intent==='sales_today'?await adapter.salesToday(boliviaSalesBounds(now,p.period)):intent==='wholesale_pending'?await adapter.wholesalePending():intent==='receivables_open'?await adapter.receivables():intent==='client_search'?await adapter.clients({field:p.field}):await adapter.inventory();
    const checkedAt=Date.parse(result?.checkedAt);
    if (!result?.complete||!Array.isArray(result.rows)||!Number.isFinite(checkedAt)||checkedAt>+now+60000) return unavailable(intent);
    const rows=result.rows;
    if (rows.some(r=>!r||typeof r.id!=='string'||!r.id)||new Set(rows.map(r=>r.id)).size!==rows.length) return unavailable(intent);
    const reply=(answer,extra={})=>({intent,answer,source:'supabase',checked_at:new Date(checkedAt).toISOString(),...extra});
    if(intent==='client_search'){
      const searched=normalize(p.query).replace(/[^a-z0-9 ]/g,' ').trim().split(/\s+/).filter(Boolean);
      if(!searched.length||searched.join('').length<2)return none('clarify','Escribe al menos dos letras del nombre o de la localidad.');
      const matching=text=>searched.every(word=>normalize(text).includes(word));
      const directory=new Map(rows.map(r=>[r.id,r])), linkedNames=new Map(), unlinked=new Map();
      for(const sale of p.field==='city'?[]:(result.saleNames||[])){
        const alias=label(sale.name);
        if(!alias||!matching(alias))continue;
        if(sale.clientId){
          const existing=directory.get(sale.clientId);
          if(!existing||normalize(alias)===normalize(existing.name))continue;
          if(!linkedNames.has(existing.id))linkedNames.set(existing.id,new Set());
          linkedNames.get(existing.id).add(alias);
        }else if(!unlinked.has(normalize(alias))){unlinked.set(normalize(alias),alias);}
      }
      const matchText=r=>p.field==='city'?[r.city,r.zone,r.region].join(' '):[r.name,r.business].join(' ');
      const found=rows.filter(r=>label(r.name)&&(matching(matchText(r))||linkedNames.has(r.id))).sort((a,b)=>label(a.name).localeCompare(label(b.name),'es'));
      const matches=found.slice(0,12).map(r=>({id:r.id,name:label(r.name),description:[label(r.business)!==label(r.name)?label(r.business):'',label(r.city)||label(r.region),label(r.zone),...(linkedNames.has(r.id)?['En ventas también figura como '+[...linkedNames.get(r.id)].slice(0,2).join(', ')]:[])].filter(Boolean).join(' · ')}));
      const intro=found.length?`Encontré ${found.length} ${found.length===1?'ficha':'fichas'}.${found.length>12?' Muestro las primeras 12; afina la búsqueda si hace falta.':''} Elegí una ficha.`:'No encontré fichas que coincidan.';
      const notes=found.flatMap(r=>[...(linkedNames.get(r.id)||[])].slice(0,2).map(name=>`«${name}» figura en Ventas y está vinculado a la ficha de ${label(r.name)}.`)).slice(0,4);
      for(const name of [...unlinked.values()].slice(0,4))notes.push(`«${name}» figura en Ventas sin ficha vinculada.`);
      return reply([intro,...notes].join(' '),{count:found.length,client_matches:matches});
    }
    if(intent==='inventory_overview'){
      const valid=rows.filter(r=>label(r.name)&&Number.isFinite(signedStock(r.stock)));
      if(rows.length&&!valid.length)return unavailable(intent);
      const unverified=rows.length-valid.length;
      return reply(`${valid.length} productos con stock disponible verificado. ${valid.slice(0,12).map(r=>label(r.name)+': '+signedStock(r.stock)+' unidades').join('; ')}${valid.length>12?' · Mostrando los primeros 12.':''}${unverified?' · '+unverified+' sin verificar.':''}`,{count:valid.length,unverified_count:unverified,partial:unverified>0});
    }
    if (intent==='product_stock'||intent==='product_price') {
      const query=normalizePresentation(p.product).replace(/^sku\s*:?\s*/,'').replace(/(\d)\s*ml\b/g,'$1 ml').replace(/\bde cien(?: ml)?$/,'de 100 ml');
      const canonical=v=>normalizePresentation(v).replace(/(\d)\s*ml\b/g,'$1 ml');
      const tokens=query.split(' ').filter(t=>!['de','del','la','el','los','las','un','una'].includes(t));
      if(!tokens.some(t=>/[a-z]{3,}/.test(t)))return none('clarify','Decime el nombre del producto, además del tamaño si corresponde.');
      if(rows.some(r=>!label(r.name)))return unavailable(intent);
      const bySku=/^sku\b/i.test(p.product);
      const exact=rows.filter(r=>bySku?canonical(r.sku)===query:canonical(r.name)===query||canonical(r.sku)===query);
      const candidates=exact.length||bySku?exact:rows.filter(r=>tokens.every(t=>canonical(r.name).split(/[^a-z0-9]+/).includes(t)));
      if(candidates.length!==1)return reply(candidates.length?'Encontré varios productos. Elegí el que querés consultar.':'No encontré un producto con ese nombre.',{matches:candidates.slice(0,6).map(r=>({name:label(r.name),sku:label(r.sku)}))});
      const row=candidates[0], qty=signedStock(row.stock);
      if(intent==='product_price'){const prices=[['Público',row.public_price],['Mayorista',row.market_price],['Revendedor',row.reseller_price]].map(([label,value])=>({label,value:cents(value)}));const valid=prices.filter(x=>Number.isSafeInteger(x.value)&&x.value>0);if(!valid.length)return reply('No hay precios confirmados para '+label(row.name)+'.',{prices:[],partial:true});return reply(label(row.name)+': '+valid.map(x=>x.label+' Bs '+(x.value/100).toFixed(2)).join(' · ')+(valid.length<prices.length?' · Hay precios sin confirmar.':''),{prices:valid.map(x=>({label:x.label,bob:x.value/100})),partial:valid.length<prices.length});}
      if (!Number.isFinite(qty)) return reply(`No hay stock confirmado para ${label(row.name)}.`,{stock:null});
      return reply(`${label(row.name)}: ${qty} unidades disponibles.`,{stock:qty});
    }
    if (intent==='low_stock') {
      const valid=rows.filter(r=>label(r.name)&&Number.isFinite(signedStock(r.stock))&&Number.isFinite(amount(r.minStock))&&amount(r.minStock)>=0);
      if (rows.length&&!valid.length) return unavailable(intent);
      const low=valid.filter(r=>signedStock(r.stock)<=amount(r.minStock)).sort((a,b)=>signedStock(a.stock)-signedStock(b.stock)||a.name.localeCompare(b.name));
      const missing=rows.length-valid.length;
      const examples=low.slice(0,5).map(r=>`${label(r.name)}: ${signedStock(r.stock)}`).join('; ');
      return reply(`${low.length} productos con stock bajo${examples?': '+examples:''}.${missing?` Hay ${missing} sin stock o mínimo confirmado.`:''}`,{count:low.length,unverified_count:missing,partial:missing>0});
    }
    if (intent==='receivables_open') {
      const recorded=rows.filter(r=>r.status==='recorded'), paidBySale=new Map(recorded.map(r=>[r.id,0]));
      if(rows.some(r=>!['recorded','voided'].includes(r.status))||!Array.isArray(result.payments))return unavailable(intent);
      const paymentIds=new Set();
      for(const p of result.payments){
        if(!p?.id||paymentIds.has(p.id)||!p.payload||typeof p.payload!=='object'||Array.isArray(p.payload))return unavailable(intent);
        paymentIds.add(p.id);const v=p.payload;
        if(v.deletedAt||['voided','annulled','cancelled'].includes(v.status))continue;
        if(v.allocations!=null&&!Array.isArray(v.allocations))return unavailable(intent);
        const allocations=v.allocations?.length?v.allocations:[v];
        for(const a of allocations){
          if(!a||typeof a!=='object')return unavailable(intent);
          const id=a.operationId||a.saleId;
          if(!id)return unavailable(intent);
          if(!paidBySale.has(id))continue; // Payments against imported accounts do not belong to this summary.
          const value=cents(a.amount), updated=paidBySale.get(id)+value;
          if(!Number.isSafeInteger(updated))return unavailable(intent);
          paidBySale.set(id,updated);
        }
      }
      const pending=[];
      for(const r of recorded){
        const total=cents(r.total);
        const initial=r.paid==null?(r.payment_status==='paid'?total:r.payment_status==='pending'?0:NaN):cents(r.paid);
        const received=initial+paidBySale.get(r.id);
        if(!Number.isSafeInteger(total)||!Number.isSafeInteger(received)||initial>total)return unavailable(intent);
        const paid=Math.min(total,received), balance=total-paid;
        if(balance>0)pending.push({reference:label(r.reference)||'Venta sin número',name:label(r.name),total,paid,balance});
      }
      let sold=0,collected=0,open=0;
      for(const p of pending){sold+=p.total;collected+=p.paid;open+=p.balance;}
      if(![sold,collected,open].every(Number.isSafeInteger))return unavailable(intent);
      const fmt=c=>'Bs '+(c/100).toFixed(2);
      const examples=pending.sort((a,b)=>b.balance-a.balance).slice(0,5).map(p=>(p.name?p.name+' · ':'')+p.reference+': '+fmt(p.balance)).join('; ');
      let orders=null;
      try{orders=summarizeWholesaleExposure(await adapter.wholesaleExposure(),now)}catch{/* Preserve verified receipts when the order read is unavailable. */}
      const debt=`Saldo de ventas ya registradas: ${fmt(open)}${pending.length?' en '+pending.length+' ventas':''}.`;
      const ordersText=orders?`Pedidos mayoristas por entregar y cobrar (todavía sin venta): ${fmt(orders.total)} en ${orders.count} ${orders.count===1?'pedido':'pedidos'}.${orders.examples.length?' '+orders.examples.map(o=>o.name+': '+fmt(o.total)).join('; ')+'.':''}`:'No pude verificar el importe de los pedidos por entregar y cobrar.';
      const answer=[debt,ordersText,examples?'Saldos de ventas: '+examples+'.':'','No incluye cuentas históricas importadas.'].filter(Boolean).join(' ');
      const snapshot=reply(answer,{count:pending.length,sold_bob:sold/100,collected_bob:collected/100,pending_bob:open/100,pending_orders_bob:orders?orders.total/100:null,pending_orders_count:orders?.count??null});
      if(!orders)snapshot.partial=true;
      return snapshot;
    }
    if (intent==='sales_today') {
      // Caller maps valid booked sales to 'recorded' and annulled sales to 'voided'.
      if (rows.some(r=>!['recorded','voided'].includes(r.status))) return unavailable(intent);
      const sales=rows.filter(r=>r.status==='recorded'), saleCents=sales.map(r=>cents(r.total));
      if (saleCents.some(n=>!Number.isSafeInteger(n)||n<0)) return unavailable(intent);
      const sum=saleCents.reduce((a,b)=>a+b,0);
      if (!Number.isSafeInteger(sum)) return unavailable(intent);
      const period=p.period||'today', headline={today:'Hoy',yesterday:'Ayer',week:'Esta semana (desde el lunes)',month:'Este mes'}[period];
      return reply(`${headline} (hora de Bolivia): ${sales.length} ventas registradas por Bs ${(sum/100).toFixed(2)}. No equivale a lo cobrado.`,{count:sales.length,total_bob:sum/100,period});
    }
    if (rows.some(r=>!['pending','delivered','cancelled'].includes(r.status))) return unavailable(intent);
    const pending=rows.filter(r=>r.status==='pending').length;
    return reply(`${pending} pedidos mayoristas por entregar.`,{count:pending});
  } catch {return unavailable(intent);}
}


