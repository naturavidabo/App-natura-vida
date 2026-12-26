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
 const api={parse,summarize,read};if(typeof module==='object'&&module.exports)module.exports=api;else root.NVPepeInventoryRead=api;
})(typeof window!=='undefined'?window:globalThis);
