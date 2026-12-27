/* Read-only natural inventory queries; central stock net of commitments. */
(function(root){
 'use strict';
 const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
 const stop=new Set(['de','del','la','el','las','los','un','una','unos','unas','en','tipo','unidad','unidades','frasco','frascos','producto','productos']);
 const singular=t=>({aceites:'aceite',cremas:'crema',jabones:'jabon',champues:'champu',shampoos:'shampoo',geles:'gel',balsamos:'balsamo',serums:'serum',esencias:'esencia',lociones:'locion',extractos:'extracto',gotas:'gota',mieles:'miel',mililitros:'ml',mililitro:'ml'}[t]||t);
 const spoken={sesenta:60,cien:100,ciento:100,doscientos:200,trescientos:300,cuatrocientos:400,quinientos:500,seiscientos:600,setecientos:700,ochocientos:800,novecientos:900,mil:1000};
 const canonicalMeasure=s=>normalize(s).replace(/\b(sesenta|cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos|mil)\s*(?:ml|mililitros?)\b/g,(_,n)=>spoken[n]+' ml').replace(/\bmedio litro\b/g,'500 ml').replace(/\b(?:un|uno) litro\b/g,'1000 ml');
 const tokens=s=>canonicalMeasure(s).replace(/(\d)\s*(?:mililitros?|ml)\b/g,'$1 ml').match(/[a-z0-9]+/g)?.filter(t=>!stop.has(t)).map(singular)||[];
 function parse(text){
  let q=normalize(text).replace(/^[¿¡]+|[?!.,]+$/g,'').replace(/^(?:(?:pepe|por favor|a ver|bueno)[, ]+)+/,'').replace(/^[¿¡]+/,'').replace(/[, ]+por favor$/,'').trim();
  if(q.length>300||/[;:]/.test(q)||/\b(?:no|sin|y|o|excepto|menos|mayoristas?|pedidos?|ventas?|clientes?|vendidos?|vendimos|vendido|vendieron|entregar|cobrar|precio|costo|cuesta|vale|agrega|ingresa|suma|cambia|modifica|descuenta|registra|elimina|reserva|compra|comprar|vende|vender|faltan|bajo|critico|agotados?|ayer|semana|mes)\b/.test(q))return null;
  const m=q.match(/^(?:cuant[oa]s?\s+(.+?)\s+(?:tenemos|tengo|hay|nos quedan|me quedan|quedan|quedan disponibles)(?:\s+(?:disponibles?|en stock|en inventario|hoy|actualmente))*|(?:cuant[oa]s?\s+)?(?:stock|existencias|inventario)\s+(?:actual\s+)?(?:de |del |de la )?(.+)|cuant[oa]s?\s+(?:me quedan?|nos quedan?|quedan?|hay)\s+(?:de )?(.+)|cuant[oa]s?\s+(.+?)\s+(?:disponibles?|en stock|en inventario)|(?:dime|decime|muestra(?:me)?|dame)\s+(?:el )?stock\s+(?:de |del |de la )?(.+))$/);
  if(!m)return null;
  const raw=m.slice(1).find(Boolean)?.trim(), wanted=tokens(raw);
  // Preserve explicit SKU/native exact search on the existing server route.
  if(!raw||/^sku\b/.test(raw)||!wanted.some(t=>/^[a-z]{3,}$/.test(t)&&t!=='ml')||/\b(?:litros?|gramos?|kg|mg|g|l)\b/.test(raw))return null;
  // An explicit noun/size count or a known plural is interpreted as an aggregate;
  // a normal exact "stock de X" still goes through the established SKU route.
  if(!/\b(?:stock|existencias|inventario|ml|mililitros?|aceites?|cremas?|jabones?|jabon|champues?|shampoos?|geles?|balsamos?|serums?|esencias?|lociones?|extractos?|gotas?|miel(?:es)?)\b/.test(q))return null;
  if(!/^cuant/.test(q)&&!(/\b(?:aceites|cremas|jabones|champues|shampoos|geles|balsamos|serums|esencias|lociones|extractos|gotas)\b/.test(raw)))return null;
  const volume=canonicalMeasure(raw).match(/\b(\d+)\s*(?:ml|mililitros?)\b/);
  return {raw,wanted,volume:volume?.[1]||null};
 }
 function summarize(query,products,balances){
  if(!Array.isArray(products)||!balances||typeof balances!=='object'||Array.isArray(balances)||products.length!==Object.keys(balances).length||new Set(products.map(p=>p?.id)).size!==products.length||products.some(p=>typeof p?.id!=='string'||!p.id||typeof p.name!=='string'||!p.name.trim()||!Object.hasOwn(balances,p.id)))throw Error('Inventario incompleto');
  const matches=products.filter(p=>{const name=tokens(p.name);return query.wanted.every(t=>name.includes(t))&&(!query.volume||[...canonicalMeasure(p.name).matchAll(/\b(\d+)\s*(?:ml|mililitros?)\b/g)].some(m=>m[1]===query.volume));});
  const rows=matches.map(p=>{const v=balances[p.id];return {name:p.name,stock:typeof v==='number'&&Number.isSafeInteger(v)?v:typeof v==='string'&&/^-?\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null};});
  const unknown=rows.filter(r=>r.stock===null).length, total=rows.reduce((n,r)=>n+Math.max(0,r.stock??0),0);
  if(!Number.isSafeInteger(total))throw Error('Saldo inválido');
  const shortages=rows.filter(r=>r.stock<0).length;
  const answer=!rows.length?'No encontré productos que coincidan con «'+query.raw+'» en el catálogo activo.':(unknown===rows.length?'No hay saldo confirmado para las presentaciones de ':unknown?'Saldo confirmado parcial: ':'Tenemos ')+(unknown===rows.length?'':total+' unidades disponibles de ')+query.raw+' ('+rows.length+' '+(rows.length===1?'presentación':'presentaciones')+'). '+(unknown?unknown+' sin saldo confirmado. ':'')+(shortages?shortages+' con faltantes; no se restan de otras presentaciones. ':'')+rows.slice(0,20).map(r=>r.name+': '+(r.stock===null?'sin verificar':Math.max(0,r.stock)+' disponibles'+(r.stock<0?' (faltan '+(-r.stock)+')':''))).join('; ')+(rows.length>20?'; se muestran 20 de '+rows.length+'.':'');
  return {intent:'product_group_stock',answer,source:'supabase',checked_at:new Date().toISOString(),partial:unknown>0,count:rows.length,stock:unknown?null:total};
 }
 async function read(query,sb,valid){
  if(!valid()||!sb?.auth?.getSession||!sb?.rpc)throw Error('Sesión no autorizada');
  const auth=await sb.auth.getSession();if(auth.error||!auth.data?.session?.user?.id||!valid(auth.data.session.user.id))throw Error('Sesión no autorizada');
  const rows=[];let expected=null;
  const all=async()=>{for(let from=0;from<5000;from+=200){
   const r=await sb.from('products').select('id,name',{count:'exact'}).eq('status','active').order('id').range(from,from+199);
   if(r.error||!Array.isArray(r.data)||!Number.isSafeInteger(r.count)||r.count<0||(expected!==null&&expected!==r.count))throw Error('Catálogo incompleto');
   expected=r.count;rows.push(...r.data);
   if(rows.length===expected)return;
   if(rows.length>expected||r.data.length!==200)throw Error('Catálogo incompleto');
  }throw Error('Catálogo demasiado grande');};
  const [balance]=await Promise.all([sb.rpc('nv131_inventory_balance'),all()]);
  if(balance.error||!valid())throw Error('Saldo no verificado');
  return summarize(query,rows,balance.data);
 }
 // V13.6: explicit read capabilities. No new mutation, no inference from cached data.
 const safeFilter=s=>typeof s==='string'&&s.length<=100&&/^[a-z0-9 .,/()%-]+$/.test(s)&&!/[;,]/.test(s)&&!/\b(?:y|o|sin|excepto|menos|ayer|hoy|semana|mes|representantes?|clientes?|pedidos?|ventas?|cambia|cambiar|modifica|modificar|elimina|eliminar|agrega|agregar|registra|registrar|ajusta|ajustar|descuenta|descontar|transfiere|transferir|vende|vender|compra|comprar|no|precio|costo|margen|stock|inventario|disponibles?)\b/.test(s);
 function inventoryTokens(s){
  return tokens(canonicalMeasure(s).replace(/\b(\d+(?:[.,]\d+)?)\s*(?:litros?|l)\b/g,(_,n)=>String(Number(n.replace(',','.'))*1000)+' ml').replace(/\b(\d+(?:[.,]\d+)?)\s*(?:kilogramos?|kg)\b/g,(_,n)=>String(Number(n.replace(',','.'))*1000)+' g').replace(/\b(\d+)\s*(?:gramos?|g)\b/g,'$1 g'));
 }
 function parseInventoryOperation(text){
  const q=normalize(text).replace(/^[¿¡]+|[?.!]+$/g,'').replace(/^(?:pepe[, ]+|por favor[, ]+)/,'').replace(/[, ]+por favor$/,'');
  if(/\bprecio\b/.test(q)&&! /\b(?:transfiere|traslada|retira|descuenta|quita|saca)\b/.test(q))return null;
  let m=q.match(/^(?:retira|descuenta|quita|saca) (\d+) unidades (?:del stock (?:de|del|de la)|de) (.+)$/);
  if(m&&safeFilter(m[2])&&Number.isSafeInteger(Number(m[1]))&&Number(m[1])>0&&Number(m[1])<=1000000)return {metric:'adjust_preview',filter:m[2],operation:'subtract',quantity:Number(m[1])};
  m=q.match(/^(?:ajusta|fija|deja) (?:el )?stock (?:de|del|de la) (.+?) (?:a|en) (\d+)(?: unidades)?$/);
  if(m&&safeFilter(m[1])&&Number.isSafeInteger(Number(m[2]))&&Number(m[2])<=1000000000)return {metric:'adjust_preview',filter:m[1],operation:'set',quantity:Number(m[2])};
  m=q.match(/^(?:transfiere|traslada|mueve) (\d+) unidades (?:de|del|de la) (.+?) (?:del|desde el) stock central (?:al punto|al almacen) (.+)$/);
  if(m&&safeFilter(m[2])&&safeFilter(m[3])&&Number.isSafeInteger(Number(m[1]))&&Number(m[1])>0&&Number(m[1])<=1000000)return {metric:'transfer_preview',filter:m[2],quantity:Number(m[1]),target:m[3]};
  if(/^(?:no )?(?:transfiere|transferir|traslada|trasladar|mueve|mover|retira|retirar|descuenta|descontar|quita|quitar|saca|sacar|ajusta|ajustar|fija|fijar|deja)\b/.test(q)&&/\b(?:stock|inventario|unidades|almacen|punto|representante)\b/.test(q))return {metric:'operation_guidance'};
  return null;
 }
 function parseExtended(text){
  let q=normalize(text).replace(/^[¿¡]+|[?!.,]+$/g,'').replace(/^(?:(?:pepe|por favor|a ver|bueno|ya)[, ]+)+/,'').replace(/^[¿¡]+/,'').replace(/^(?:me puedes decir|podrias decirme|quiero saber|quisiera saber|dime|decime|muestrame|muestra|dame)\s+/,'').replace(/[, ]+por favor$/,'').trim();
  if(q==='que productos no tienen stock')return {metric:'out',filter:null};
  if(!q||q.length>250||/\b(?:cambia|cambiar|modifica|modificar|elimina|eliminar|agrega|agregar|registra|registrar|ajusta|ajustar|descuenta|descontar|transfiere|transferir|vende|vender|compra|comprar|no|sin|excepto)\b/.test(q))return null;
  const rules=[
   ['catalog',/^(?:catalogo(?: activo)?|cuantos productos (?:distintos |activos )?(?:hay|tenemos|tengo)|cuantas presentaciones (?:hay|tenemos|tengo))$/],
   ['physical',/^(?:cuantas unidades (?:fisicas |registradas )?(?:tenemos|tengo|hay) en (?:el )?stock fisico|stock fisico|existencias fisicas|stock registrado)(?: (?:de|del|de la) (.+))?$/],
   ['available',/^(?:cuantas unidades (?:disponibles )?(?:tenemos|tengo|hay) en (?:el )?(?:stock|inventario)|stock disponible|existencias disponibles|saldo disponible)(?: (?:de|del|de la) (.+))?$/],
   ['available',/^cuant[oa]s? (.+?) (?:hay|tenemos|tengo|quedan|me quedan|nos quedan) (?:disponibles?|en stock)$/],
   ['out',/^(?:que productos (?:estan agotados|no tienen stock)|productos agotados|stock agotado)$/],
   ['negative',/^(?:que productos tienen stock negativo|stock negativo|faltantes de inventario)$/],
   ['low',/^(?:que productos (?:tienen stock bajo|tienen stock critico|estan por agotarse|debo reponer|debemos reponer)|stock bajo|stock critico|productos por reponer)$/],
   ['cost',/^(?:costo(?: unitario)?|cuanto cuesta producir|costo de adquisicion) (?:de|del|de la) (.+)$/],
   ['public_price',/^(?:precio publico|precio de venta al publico) (?:de|del|de la) (.+)$/],
   ['market_price',/^(?:precio de mercado) (?:de|del|de la) (.+)$/],
   ['reseller_price',/^(?:precio (?:de )?revendedor) (?:de|del|de la) (.+)$/],
   ['margin',/^(?:margen(?: bruto)?|rentabilidad bruta|utilidad bruta unitaria) (?:de|del|de la) (.+)$/],
   ['valuation',/^(?:valor (?:del|de mi) inventario|cuanto vale (?:el|mi) inventario|valor (?:del|de mi) stock)(?: (?:de|del|de la) (.+))?$/],
   ['regional',/^(?:stock (?:de|en) representantes|stock asignado a representantes|cuantas unidades (?:tienen|hay en) los representantes)(?: (?:de|del|de la) (.+))?$/],
   ['movements',/^(?:ultimos movimientos (?:de inventario|de stock)|historial reciente (?:de inventario|de stock))(?: (?:de|del|de la) (.+))?$/],
   ['commitments',/^(?:stock comprometido|unidades comprometidas|reservas de inventario|saldo completo|detalle (?:del|de) stock)(?: (?:de|del|de la) (.+))?$/],
   ['commitments',/^cuantas unidades (?:de (.+?) )?(?:estan|tenemos) comprometidas$/],
   ['lots',/^(?:lotes (?:de produccion|producidos)|historial de lotes)(?: (?:de|del|de la) (.+))?$/],
   ['points',/^(?:stock (?:en|por) puntos de almacenamiento|inventario (?:en|por) puntos de stock|puntos de almacenamiento)(?: (?:de|del|de la) (.+))?$/],
   ['materials',/^(?:materias primas|stock de materias primas|inventario de insumos)(?: (?:de|del|de la) (.+))?$/],
   ['replenish',/^(?:reposicion segun demanda|que debo reponer segun las ventas|plan de reposicion|calcula la reposicion)(?: (?:de|del|de la) (.+))?$/]
  ];
  for(const [metric,re] of rules){const m=q.match(re);if(!m)continue;const filter=m[1]?.trim()||null;if(filter&&!safeFilter(filter))return null;if(metric==='available'&&filter&&!inventoryTokens(filter).some(t=>/^[a-z]{3,}$/.test(t)&&t!=='ml'))return null;return {metric,filter};}
  return null;
 }
 const numeric=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v)?Number(v):null;
 const units=v=>{const n=numeric(v);return n!==null&&Number.isSafeInteger(n)?n:null;};
 const moneyCents=v=>{const n=numeric(v),c=Math.round(n*100);return n!==null&&n>=0&&Number.isSafeInteger(c)&&Math.abs(n*100-c)<0.00001?c:null;};
 const moneyText=v=>'Bs '+(v/100).toFixed(2);
 function matchExtended(filter,p){
  if(!filter)return true;
  if(/^sku\s+/.test(filter))return normalize(p.sku)===filter.slice(4);
  const wanted=inventoryTokens(filter),name=inventoryTokens(p.name),category=inventoryTokens(p.category);
  const pairs=t=>t.map((x,i)=>/^\d+$/.test(x)&&['ml','g'].includes(t[i+1])?x+' '+t[i+1]:null).filter(Boolean);
  return wanted.length>0&&wanted.every(t=>name.includes(t)||category.includes(t))&&wanted.filter(t=>/^\d+$/.test(t)||['ml','g'].includes(t)).every(t=>name.includes(t))&&pairs(wanted).every(x=>pairs(name).includes(x));
 }
 function selectRows(query,products){
  if(!Array.isArray(products)||new Set(products.map(p=>p?.id)).size!==products.length||products.some(p=>typeof p?.id!=='string'||!p.id||typeof p.name!=='string'||!p.name.trim()))throw Error('Catálogo incompleto');
  return products.filter(p=>matchExtended(query.filter,p));
 }
 const safeSum=values=>{const total=values.reduce((n,v)=>n+v,0);if(!Number.isSafeInteger(total))throw Error('Total inválido');return total;};
 function summarizeExtended(query,products,balances,extras={}){
  const rows=selectRows(query,products),metric=query.metric;
  if(metric!=='materials'&&!rows.length&&query.filter)return {answer:'No encontré presentaciones activas que coincidan con «'+query.filter+'».',partial:false};
  const response=(answer,partial=false)=>({answer,partial});
  const lines=(list,format)=>list.slice(0,20).map(format).join('; ')+(list.length>20?'; se muestran 20 de '+list.length+'.':'');
  if(['commitments','adjust_preview','transfer_preview'].includes(metric)){
   // A previous balance read cannot be subtracted from a newer physical quantity.
   if(!extras.detail)return response('Aún no puedo confirmar los compromisos por separado sin una lectura atómica por producto.',true);
   const d=extras.detail,ids=new Set(rows.map(p=>p.id));
   if(d.source!=='supabase'||d.scope!=='central'||d.snapshot!=='per_product'||!Number.isFinite(Date.parse(d.checked_at))||!Array.isArray(d.rows)||d.rows.length!==ids.size||new Set(d.rows.map(r=>r.id)).size!==ids.size||d.rows.some(r=>!ids.has(r.id)||typeof r.verified!=='boolean'))throw Error('Detalle incompleto');
   const byId=new Map(rows.map(p=>[p.id,p.name])),known=d.rows.filter(r=>r.verified);
   if(known.some(r=>units(r.physical)===null||units(r.committed)===null||r.committed<0||units(r.available)===null||Number(r.physical)-Number(r.committed)!==Number(r.available)||!Number.isFinite(Date.parse(r.checked_at))))throw Error('Saldo inconsistente');
   const missing=d.rows.length-known.length;
   if(metric!=='commitments'){
    if(rows.length!==1||known.length!==1)return response('Necesito una sola presentación verificada (nombre exacto o SKU). No se preparó ni guardó un cambio.',true);
    const p=rows[0],k=known[0];
    // Preview only. Never call the existing additive writer for a negative or absolute change.
    const remaining=metric==='transfer_preview'||query.operation==='subtract'?Number(k.physical)-query.quantity:query.quantity;
    if(!Number.isSafeInteger(remaining)||remaining<0||remaining>1000000000||remaining<Number(k.committed))return response('No es viable con el saldo verificado: '+p.name+' · registrado '+k.physical+', comprometido '+k.committed+'. El movimiento dejaría compromisos sin cubrir. No se guardó nada.');
    if(metric==='transfer_preview'){
     if(!Array.isArray(extras.points))throw Error('Destino no verificado');
     const targets=extras.points.filter(x=>normalize(x.name)===query.target&&x.status==='active'&&typeof extras.centralActor==='string'&&x.owner_user_id===extras.centralActor);
     if(targets.length!==1)return response('No encontré un único punto activo de tu titularidad central con ese nombre. Verifica el destino. No se movió stock.',true);
     return response('Vista previa de transferencia: '+p.name+' · '+query.quantity+' u. del stock central hacia '+targets[0].name+'. Saldo central registrado resultante '+remaining+' u.; comprometido '+k.committed+' u. No se ejecutó: revisa el movimiento en el módulo de puntos de stock.');
    }
    return response('Vista previa de ajuste: '+p.name+' · registrado '+k.physical+' → '+remaining+' u.; comprometido '+k.committed+' u.; disponible resultante '+(remaining-Number(k.committed))+' u. No se ejecutó. Revisa el ajuste en Inventario; el escritor actual de Pepe solo permite ingresos positivos.');
   }
   if(!known.length&&missing)return response('No pude comprobar compromisos de las presentaciones seleccionadas.',true);
   return response((missing?'Verificación parcial: ':'')+'Compromisos registrados de ventas pendientes: '+safeSum(known.map(r=>Number(r.committed)))+' u. '+lines(known,r=>byId.get(r.id)+': registrado '+r.physical+', comprometido '+r.committed+', saldo '+r.available+' u.')+(missing?' · '+missing+' sin verificar.':'')+(known.length>1?' Cada presentación usa su propia lectura consistente; no es un cierre simultáneo.':''),missing>0);
  }
  if(metric==='materials'){
   const materials=selectRows(query,extras.materials);
   if(materials.some(x=>typeof x.unit!=='string'||!x.unit.trim()||x.active!==true))throw Error('Materias primas incompletas');
   const unknown=materials.filter(x=>numeric(x.stock)===null||numeric(x.min_stock)===null).length;
   return response(materials.length?'Materias primas activas (unidades no se suman entre insumos): '+lines(materials,x=>x.name+': '+(numeric(x.stock)===null?'sin verificar':x.stock+' '+x.unit)+(numeric(x.stock)!==null&&numeric(x.min_stock)!==null&&Number(x.stock)<=Number(x.min_stock)?' · bajo mínimo':'')+(numeric(x.min_stock)===null?' · mínimo sin verificar':'')):'No encontré materias primas activas para esta consulta.',unknown>0);
  }
  if(metric==='lots'){
   const lots=extras.lots,ids=new Set(rows.map(p=>p.id)),name=new Map(rows.map(p=>[p.id,p.name]));
   if(!Array.isArray(lots)||new Set(lots.map(r=>r.id)).size!==lots.length||lots.some(r=>!ids.has(r.product_id)||typeof r.id!=='string'||typeof r.lot_code!=='string'||!r.lot_code||numeric(r.output_qty)===null||Number(r.output_qty)<0||typeof r.output_unit!=='string'||!r.output_unit||!Number.isFinite(Date.parse(r.created_at))))throw Error('Lotes incompletos');
   return response(lots.length?'Últimos '+lots.length+' lotes de producción registrados: '+lines(lots,r=>r.lot_code+' · '+name.get(r.product_id)+' · producido '+r.output_qty+' '+r.output_unit)+' . La cantidad producida no es cantidad restante por lote.':'No encontré lotes registrados para estas presentaciones.');
  }
  if(metric==='points'){
   const points=extras.points,stocks=extras.pointStock,ids=new Set(rows.map(p=>p.id));
   if(!Array.isArray(points)||new Set(points.map(r=>r.id)).size!==points.length||points.some(r=>typeof r.id!=='string'||typeof r.name!=='string'||!r.name||typeof r.status!=='string')||!Array.isArray(stocks)||new Set(stocks.map(r=>r.point_id+'|'+r.product_id)).size!==stocks.length||stocks.some(r=>typeof r.point_id!=='string'||typeof r.product_id!=='string'))throw Error('Puntos incompletos');
   const map=new Map(points.map(r=>[r.id,r])), names=new Map(rows.map(r=>[r.id,r.name]));
   const selected=stocks.filter(r=>ids.has(r.product_id));
   if(selected.some(r=>!map.has(r.point_id)||units(r.quantity)===null||units(r.quantity)<0))throw Error('Saldo de punto no verificado');
   const pointRows=selected.map(r=>({name:map.get(r.point_id).name,status:map.get(r.point_id).status,product:names.get(r.product_id),quantity:units(r.quantity)}));
   return response('Puntos visibles para administración: '+points.length+'. '+(pointRows.length?lines(pointRows,r=>r.name+' ('+r.status+') · '+r.product+': '+r.quantity+' u.'):'Sin registros de saldo para las presentaciones seleccionadas.')+' No se suma al stock central ni regional para evitar duplicidades.');
  }
  if(metric==='replenish'){
   const sales=extras.sales;if(!Array.isArray(sales)||new Set(sales.map(r=>r.id)).size!==sales.length)throw Error('Ventas incompletas');
   const sold=new Map(),matched=new Set(rows.map(p=>p.id));let omitted=0,valid=0;
   for(const r of sales){
    const dead=r.deleted!=null&&r.deleted!==false&&r.deleted!==0&&r.deleted!=='0'&&r.deleted!==''||r.voided===true||r.voided==='true'||r.payment_status==='voided';
    if(dead||r.sale_type==='representative_transfer')continue;
    if(!['unit','market','wholesale','reseller_unit','reseller_wholesale'].includes(r.sale_type)||!Array.isArray(r.items)||!r.items.length||r.items.some(x=>typeof x?.productId!=='string'||!x.productId||units(x.qty)===null||Number(x.qty)<=0)){omitted++;continue;}
    valid++;for(const item of r.items)if(matched.has(item.productId))sold.set(item.productId,safeSum([sold.get(item.productId)||0,Number(item.qty)]));
   }
   if(!valid)return response('No hay ventas verificables del periodo para estimar demanda. No recomendaré cantidades.',true);
   const known=rows.filter(p=>units(balances[p.id])!==null&&sold.has(p.id)),unknown=rows.filter(p=>units(balances[p.id])===null).length;
   const rec=known.map(p=>({name:p.name,sold:sold.get(p.id),available:units(balances[p.id]),suggestion:Math.max(0,safeSum([sold.get(p.id),-units(balances[p.id])]))})).sort((a,b)=>b.suggestion-a.suggestion);
   return response('Referencia de demanda registrada en los últimos 30 días: '+(rec.length?lines(rec,r=>r.name+': ventas '+r.sold+' u., saldo central '+r.available+' u., reposición orientativa '+r.suggestion+' u.'):'No hay ventas identificadas para estas presentaciones.')+'. No es una orden: compara ventas comerciales de toda la empresa con saldo central; no descuenta producción planificada, no representa demanda exclusivamente central.'+(omitted?' '+omitted+' ventas sin detalle válido omitidas.':'')+(unknown?' '+unknown+' productos sin saldo confirmado.':''),omitted>0||unknown>0);
  }
  if(metric==='catalog')return response('El catálogo activo tiene '+rows.length+' presentaciones distintas.');
  if(metric==='regional'){
   const idSet=new Set(rows.map(r=>r.id)),valid=extras.regional;if(!Array.isArray(valid)||new Set(valid.map(r=>r.representative_user_id+'|'+r.product_id)).size!==valid.length||valid.some(r=>typeof r.representative_user_id!=='string'||typeof r.product_id!=='string'||units(r.stock)===null||units(r.stock)<0))throw Error('Stock regional incompleto');
   const scoped=valid.filter(r=>idSet.has(r.product_id));return response('Los registros de stock de representantes suman '+safeSum(scoped.map(r=>units(r.stock)))+' unidades de presentaciones activas. Es stock regional registrado, no saldo disponible central.',false);
  }
  if(metric==='movements'){
   if(!Array.isArray(extras.movements)||new Set(extras.movements.map(r=>r.id)).size!==extras.movements.length||extras.movements.some(r=>!r.id||typeof r.product_id!=='string'||typeof r.movement_type!=='string'||units(r.quantity)===null||!Number.isFinite(Date.parse(r.created_at))))throw Error('Historial incompleto');
   const byId=new Map(rows.map(r=>[r.id,r.name]));
   const fmt=r=>new Date(r.created_at).toLocaleDateString('es-BO',{timeZone:'America/La_Paz'})+' · '+(byId.get(r.product_id)||r.product_id)+' · '+r.movement_type+' · '+r.quantity+' u.';
   const base=extras.movements.length?'Historial v7: '+lines(extras.movements,fmt)+'.':'Historial v7: sin registros visibles.';
   const logs=extras.centralMovements||[];
   if(!Array.isArray(logs)||new Set(logs.map(r=>r.id)).size!==logs.length||logs.some(r=>!r.id||!byId.has(r.product_id)||typeof r.movement_type!=='string'||units(r.quantity)===null||!Number.isFinite(Date.parse(r.created_at))))throw Error('Bitácora central incompleta');
   return response(base+' Bitácora central visible de inventario: '+(logs.length?lines(logs,fmt)+'.':'sin registros visibles.')+' Se muestran fuentes separadas; pueden representar operaciones relacionadas y no se suman.');
  }
  if(['available','low','out','negative'].includes(metric)){
   if(!balances||typeof balances!=='object'||Array.isArray(balances)||Object.keys(balances).length!==products.length||products.some(p=>!Object.hasOwn(balances,p.id)))throw Error('Saldo incompleto');
   const stocks=rows.map(p=>({name:p.name,stock:units(balances[p.id])})),unknown=stocks.filter(r=>r.stock===null).length,known=stocks.filter(r=>r.stock!==null);
   if(unknown&&known.length===0)return response('No pude confirmar el saldo de ninguna presentación seleccionada.',true);
   let selected=known;const threshold=extras.threshold;
   if(metric==='low'){if(!Number.isFinite(threshold)||threshold<0)throw Error('Umbral no verificado');selected=known.filter(r=>r.stock<=threshold);}
   if(metric==='out')selected=known.filter(r=>r.stock===0);
   if(metric==='negative')selected=known.filter(r=>r.stock<0);
   const prefix=metric==='available'?'Saldo central disponible: '+safeSum(known.map(r=>Math.max(0,r.stock)))+' unidades (no se compensan faltantes entre productos).':selected.length+' presentaciones '+({low:'con saldo bajo (umbral: '+threshold+' u.)',out:'con saldo cero',negative:'con faltantes'})[metric]+'.';
   return response((unknown?'Verificación parcial: ':'')+prefix+' '+(unknown?unknown+' sin saldo confirmado. ':'')+lines(selected,r=>r.name+': '+r.stock+' u.'),unknown>0);
  }
  if(metric==='physical'){
   const known=rows.filter(p=>units(p.stock)!==null),missing=rows.length-known.length;
   if(missing&&known.length===0)return response('No pude confirmar el stock registrado de ninguna presentación seleccionada.',true);
   return response((missing?'Verificación parcial: ':'')+'Stock central registrado (antes de compromisos): '+safeSum(known.map(p=>units(p.stock)))+' unidades netas. '+(missing?missing+' sin dato. ':'')+lines(known,p=>p.name+': '+units(p.stock)+' u.')+' No sustituye un conteo físico.',missing>0);
  }
  if(metric==='valuation'){
   const known=rows.filter(p=>units(p.stock)!==null&&units(p.stock)>=0&&moneyCents(p.cost)!==null),missing=rows.length-known.length;
   if(missing&&known.length===0)return response('No hay valor al costo confirmado para las presentaciones seleccionadas.',true);
   return response((missing?'Valor parcial: ':'Valor al costo registrado: ')+moneyText(safeSum(known.map(p=>units(p.stock)*moneyCents(p.cost))))+' de stock central registrado. '+(missing?missing+' presentaciones omitidas por stock negativo o dato faltante. ':'')+' No es utilidad ni valor de venta.',missing>0);
  }
  const fields=metric==='margin'?['public_price','cost']:[metric];
  const known=rows.filter(p=>fields.every(f=>moneyCents(p[f])!==null)&&(metric!=='margin'||moneyCents(p.public_price)>0)),missing=rows.length-known.length;
  return response((missing?'Consulta parcial: ':'')+(metric==='margin'?'Margen bruto unitario estimado al precio público (sin otros gastos): ':({cost:'Costo unitario registrado: ',public_price:'Precio público registrado: ',market_price:'Precio de mercado registrado: ',reseller_price:'Precio revendedor registrado: '})[metric])+lines(known,p=>{if(metric==='margin'){const price=moneyCents(p.public_price),cost=moneyCents(p.cost);return p.name+': '+moneyText(price-cost)+' ('+((price-cost)/price*100).toFixed(1)+'%)';}return p.name+': '+moneyText(moneyCents(p[metric]));})+(missing?' · '+missing+' sin dato confirmado.':''),missing>0);
 }
 async function readExtended(query,sb,valid){
  if(!valid()||!sb?.auth?.getSession||!sb?.rpc)throw Error('Sesión no autorizada');
  const auth=await sb.auth.getSession(),owner=auth.data?.session?.user?.id;if(auth.error||!owner||!valid(owner))throw Error('Sesión no autorizada');
  const check=async()=>{const r=await sb.from('profiles').select('id,role,commercial_role,status').eq('id',owner).maybeSingle();if(r.error||r.data?.id!==owner||r.data.role!=='administrador'||r.data.commercial_role!=='central_admin'||r.data.status!=='activo'||!valid(owner))throw Error('Sesión no autorizada');};
  await check();
  async function all(table,columns,filter,order){
   const rows=[];let count=null;for(let from=0;from<5000;from+=200){const r=await filter(sb.from(table).select(columns,{count:'exact'})).order(order).range(from,from+199);if(r.error||!Array.isArray(r.data)||!Number.isSafeInteger(r.count)||r.count<0||(count!==null&&count!==r.count))throw Error('Lectura incompleta');count=r.count;rows.push(...r.data);if(rows.length===count)return rows;if(rows.length>count||r.data.length!==200)throw Error('Lectura incompleta');}throw Error('Lectura demasiado grande');
  }
  const metric=query.metric, balance=await sb.rpc('nv131_inventory_balance');if(balance.error||!balance.data||typeof balance.data!=='object'||Array.isArray(balance.data))throw Error('Saldo no verificado');
  // RPC already enforces central admin. Product data is read under the same user's RLS.
  const fields=['id','name','category','sku'];if(['physical','valuation'].includes(metric))fields.push('stock');if(['cost','valuation','margin'].includes(metric))fields.push('cost');if(['public_price','margin'].includes(metric))fields.push('public_price');if(['market_price','reseller_price'].includes(metric))fields.push(metric);
  const products=await all('products',fields.join(','),q=>q.eq('status','active'),'id');
  if(Object.keys(balance.data).length!==products.length||products.some(p=>!Object.hasOwn(balance.data,p.id)))throw Error('Catálogo incompleto');
  const extras={};
  if(metric==='low'){const r=await sb.from('app_records').select('threshold:payload->value->lowStockThreshold').eq('store_name','settings').eq('record_id','main').eq('visibility','shared').order('updated_at',{ascending:false}).limit(1).maybeSingle();if(r.error)throw Error('Umbral no verificado');const raw=numeric(r.data?.threshold);if(raw!==null&&raw<0)throw Error('Umbral inválido');extras.threshold=raw??5;}
  if(['commitments','adjust_preview','transfer_preview'].includes(metric)){
   const ids=selectRows(query,products).map(p=>p.id);
   if(metric!=='commitments'&&ids.length!==1){await check();return {intent:'inventory_preview',answer:'Indica una sola presentación exacta o SKU. No se preparó ni guardó un cambio.',partial:true,source:'supabase',checked_at:new Date().toISOString()};}
   if(ids.length>20){await check();return {intent:'inventory_commitments',answer:'Selecciona un producto o grupo de hasta 20 presentaciones para verificar compromisos. No se estimó el total.',partial:true,source:'supabase',checked_at:new Date().toISOString()};}
   if(ids.length){if(typeof root.nv136AskStockDetail!=='function')throw Error('Lector de compromisos no disponible');extras.detail=await root.nv136AskStockDetail(ids);}
   else extras.detail={source:'supabase',scope:'central',snapshot:'per_product',checked_at:new Date().toISOString(),rows:[]};
  }
  if(metric==='materials')extras.materials=await all('raw_materials','id,name,category,unit,stock,min_stock,active',q=>q.eq('active',true),'id');
  if(metric==='transfer_preview'){extras.centralActor=owner;extras.points=await all('stock_points','id,name,status,owner_user_id',q=>q.eq('owner_user_id',owner),'id');}
  if(metric==='points'){
   extras.points=await all('stock_points','id,name,status',q=>q,'id');
   extras.pointStock=await all('stock_point_balances','point_id,product_id,quantity',q=>q.order('point_id'),'product_id');
  }
  if(metric==='lots'){
   const ids=selectRows(query,products).map(p=>p.id);if(ids.length>150)throw Error('Selecciona una presentación');
   if(!ids.length)extras.lots=[];else{const r=await sb.from('production_batches').select('id,lot_code,product_id,output_qty,output_unit,created_at').in('product_id',ids).order('created_at',{ascending:false}).order('id').limit(20);if(r.error||!Array.isArray(r.data)||r.data.some(x=>!ids.includes(x.product_id)))throw Error('Lotes no verificados');extras.lots=r.data;}
  }
  if(metric==='replenish'){
   const end=new Date(),start=new Date(+end-30*86400000);
   extras.sales=await all('sales','id,sale_type,created_at,items:payload->items,deleted:payload->deletedAt,voided:payload->voided,payment_status:payload->>paymentStatus',q=>q.gte('created_at',start.toISOString()).lt('created_at',end.toISOString()),'id');
   if(extras.sales.some(r=>!Number.isFinite(Date.parse(r.created_at))||Date.parse(r.created_at)<+start||Date.parse(r.created_at)>=+end))throw Error('Periodo incompleto');
  }
  if(metric==='regional')extras.regional=await all('representative_stock','representative_user_id,product_id,stock',q=>q.order('representative_user_id'),'product_id');
  if(metric==='movements'){
   const ids=selectRows(query,products).map(p=>p.id);if(ids.length>150)throw Error('Selecciona una presentación');
   if(!ids.length)extras.movements=[];else{const r=await sb.from('stock_movements_v7').select('id,product_id,movement_type,quantity,created_at').in('product_id',ids).order('created_at',{ascending:false}).order('id').limit(20);if(r.error||!Array.isArray(r.data)||r.data.some(x=>!ids.includes(x.product_id)))throw Error('Historial no verificado');extras.movements=r.data;}
   if(!ids.length)extras.centralMovements=[];else{
    const history=await all('app_records','id:record_id,product_id:payload->>productId,movement_type:payload->>type,quantity:payload->qty,event_date:payload->date',q=>q.eq('store_name','inventoryMovements').in('payload->>productId',ids),'record_id');
    extras.centralMovements=history.map(r=>{const n=numeric(r.event_date);let date;if(n!==null&&n>=0&&n<=8640000000000000)date=new Date(n);else if(typeof r.event_date==='string')date=new Date(r.event_date);if(!date||!Number.isFinite(+date))throw Error('Fecha de movimiento inválida');return {...r,created_at:date.toISOString()};}).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,20);
   }
  }
  const result=summarizeExtended(query,products,balance.data,extras);await check();
  return {...result,intent:'inventory_'+metric,source:'supabase',checked_at:new Date().toISOString()};
 }
 const contextMetrics=new Set(['available','physical','commitments','cost','public_price','market_price','reseller_price','margin','valuation','regional','lots','points','replenish']);
 function makeContext(query,scope,at=Date.now()){
  const metric=query.metric||'available',filter=query.filter||query.raw;
  if(!scope||!contextMetrics.has(metric)||!safeFilter(filter))return null;
  return {scope,at,metric,filter};
 }
 function inventoryFollowup(text,history,scope,now=Date.now()){
  const q=normalize(text).replace(/^[¿¡]+|[?.!]+$/g,'').replace(/^y\s+/,'');
  const aliases={'el precio':'public_price','precio publico':'public_price','el precio publico':'public_price','el costo':'cost','el margen':'margin','la utilidad bruta':'margin','el stock fisico':'physical','cuanto tenemos disponible':'available','cuanto queda disponible':'available','cuanto esta comprometido':'commitments','el stock comprometido':'commitments','en representantes':'regional','los lotes':'lots'};
  const metric=Object.hasOwn(aliases,q)?aliases[q]:null;if(!metric||!/^\s*[¿¡]*y\b/i.test(text))return null;
  const last=Array.isArray(history)?history.at(-1):null,ctx=last?.role==='assistant'&&last.response?.engine==='supabase'?last.response.nv136InventoryContext:null;
  if(!ctx||ctx.scope!==scope||!scope||!contextMetrics.has(ctx.metric)||!safeFilter(ctx.filter)||!Number.isFinite(ctx.at)||now-ctx.at<0||now-ctx.at>300000)return {clarify:true};
  return {metric,filter:ctx.filter};
 }
 const api={parse,summarize,read,parseExtended,summarizeExtended,readExtended,makeContext,inventoryFollowup,parseInventoryOperation};if(typeof module==='object'&&module.exports)module.exports=api;else root.NVPepeInventoryRead=api;
})(typeof window!=='undefined'?window:globalThis);
