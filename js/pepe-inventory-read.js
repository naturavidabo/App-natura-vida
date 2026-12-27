/* Read-only natural inventory queries; central stock net of commitments. */
(function(root){
 'use strict';
 const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
 const stop=new Set(['de','del','la','el','las','los','un','una','unos','unas','en','tipo','unidad','unidades','frasco','frascos','producto','productos']);
 const singular=t=>({aceites:'aceite',cremas:'crema',jabones:'jabon',champues:'champu',shampoos:'shampoo',geles:'gel',balsamos:'balsamo',serums:'serum',esencias:'esencia',lociones:'locion',extractos:'extracto',gotas:'gota',mieles:'miel',mililitros:'ml',mililitro:'ml'}[t]||t);
 const tokens=s=>normalize(s).replace(/(\d)\s*(?:mililitros?|ml)\b/g,'$1 ml').match(/[a-z0-9]+/g)?.filter(t=>!stop.has(t)).map(singular)||[];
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
  const volume=normalize(raw).match(/\b(\d+)\s*(?:ml|mililitros?)\b/);
  return {raw,wanted,volume:volume?.[1]||null};
 }
 function summarize(query,products,balances){
  if(!Array.isArray(products)||!balances||typeof balances!=='object'||Array.isArray(balances)||products.length!==Object.keys(balances).length||new Set(products.map(p=>p?.id)).size!==products.length||products.some(p=>typeof p?.id!=='string'||!p.id||typeof p.name!=='string'||!p.name.trim()||!Object.hasOwn(balances,p.id)))throw Error('Inventario incompleto');
  const matches=products.filter(p=>{const name=tokens(p.name);return query.wanted.every(t=>name.includes(t))&&(!query.volume||[...normalize(p.name).matchAll(/\b(\d+)\s*(?:ml|mililitros?)\b/g)].some(m=>m[1]===query.volume));});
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
  return tokens(normalize(s).replace(/\b(\d+(?:[.,]\d+)?)\s*(?:litros?|l)\b/g,(_,n)=>String(Number(n.replace(',','.'))*1000)+' ml').replace(/\b(\d+(?:[.,]\d+)?)\s*(?:kilogramos?|kg)\b/g,(_,n)=>String(Number(n.replace(',','.'))*1000)+' g').replace(/\b(\d+)\s*(?:gramos?|g)\b/g,'$1 g'));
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
   ['commitments',/^(?:stock comprometido|unidades comprometidas|reservas de inventario)(?: (?:de|del|de la) (.+))?$/]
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
  if(!rows.length&&query.filter)return {answer:'No encontré presentaciones activas que coincidan con «'+query.filter+'».',partial:false};
  const response=(answer,partial=false)=>({answer,partial});
  const lines=(list,format)=>list.slice(0,20).map(format).join('; ')+(list.length>20?'; se muestran 20 de '+list.length+'.':'');
  if(metric==='commitments')return response('El saldo disponible descuenta compromisos de ventas pendientes. Aún no puedo confirmar la cantidad comprometida por separado sin una lectura atómica del saldo y los compromisos.',true);
  if(metric==='catalog')return response('El catálogo activo tiene '+rows.length+' presentaciones distintas.');
  if(metric==='regional'){
   const idSet=new Set(rows.map(r=>r.id)),valid=extras.regional;if(!Array.isArray(valid)||new Set(valid.map(r=>r.representative_user_id+'|'+r.product_id)).size!==valid.length||valid.some(r=>typeof r.representative_user_id!=='string'||typeof r.product_id!=='string'||units(r.stock)===null||units(r.stock)<0))throw Error('Stock regional incompleto');
   const scoped=valid.filter(r=>idSet.has(r.product_id));return response('Los registros de stock de representantes suman '+safeSum(scoped.map(r=>units(r.stock)))+' unidades de presentaciones activas. Es stock regional registrado, no saldo disponible central.',false);
  }
  if(metric==='movements'){
   if(!Array.isArray(extras.movements)||new Set(extras.movements.map(r=>r.id)).size!==extras.movements.length||extras.movements.some(r=>!r.id||typeof r.product_id!=='string'||typeof r.movement_type!=='string'||units(r.quantity)===null||!Number.isFinite(Date.parse(r.created_at))))throw Error('Historial incompleto');
   const byId=new Map(rows.map(r=>[r.id,r.name]));return response(extras.movements.length?'Últimos '+extras.movements.length+' registros del historial de movimientos (no incluye otras bitácoras): '+lines(extras.movements,r=>new Date(r.created_at).toLocaleDateString('es-BO',{timeZone:'America/La_Paz'})+' · '+(byId.get(r.product_id)||r.product_id)+' · '+r.movement_type+' · '+r.quantity+' u.'):'No encontré registros en este historial para las presentaciones activas seleccionadas.');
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
  if(metric==='regional')extras.regional=await all('representative_stock','representative_user_id,product_id,stock',q=>q.order('representative_user_id'),'product_id');
  if(metric==='movements'){
   const ids=selectRows(query,products).map(p=>p.id);if(ids.length>150)throw Error('Selecciona una presentación');
   if(!ids.length)extras.movements=[];else{const r=await sb.from('stock_movements_v7').select('id,product_id,movement_type,quantity,created_at').in('product_id',ids).order('created_at',{ascending:false}).order('id').limit(20);if(r.error||!Array.isArray(r.data)||r.data.some(x=>!ids.includes(x.product_id)))throw Error('Historial no verificado');extras.movements=r.data;}
  }
  const result=summarizeExtended(query,products,balance.data,extras);await check();
  return {...result,intent:'inventory_'+metric,source:'supabase',checked_at:new Date().toISOString()};
 }
 const api={parse,summarize,read,parseExtended,summarizeExtended,readExtended};if(typeof module==='object'&&module.exports)module.exports=api;else root.NVPepeInventoryRead=api;
})(typeof window!=='undefined'?window:globalThis);
