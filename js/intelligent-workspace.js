/* V12.2 — consultas deterministas de inventario, seguimiento y configuración. Sin escrituras ni modelos externos. */
(function(root){
 const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ').replace(/(\d)\s*ml\b/g,'$1 ml');
 const valid=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x));
 function summarize(rows,threshold=5){
  const products=Array.isArray(rows)?rows:[];const limit=valid(threshold)&&Number(threshold)>=0?Number(threshold):5;
  const issues=products.filter(p=>!valid(p.stock)||Number(p.stock)<0||!valid(p.public_price)||Number(p.public_price)<=0);
  const low=products.filter(p=>valid(p.stock)&&Number(p.stock)>=0&&Number(p.stock)<=limit).sort((a,b)=>Number(a.stock)-Number(b.stock)||String(a.name).localeCompare(String(b.name)));
  return {total:products.length,low,issues,limit};
 }
 function query(text,rows){
  const q=norm(text).replace(/[?¿.!]/g,'').trim();
  const m=q.match(/^(?:consulta |dime |cual es (?:el )?|cuanto (?:es el |hay de )?)?(precio(?: publico)?|stock|existencias|disponibilidad)\s+(?:del |de la |de )?(.+)$/);
  if(!m)return {message:'Consulta por ejemplo: «Stock del aceite de 100 ml» o «Precio público de NV-100».'};
  const term=m[2].replace(/^sku\s*[: ]\s*/,'');const exact=rows.filter(p=>norm(p.name)===term||(p.sku&&norm(p.sku)===term));
  const candidates=exact.length?exact:rows.filter(p=>term.split(' ').filter(t=>!['de','del','la','el'].includes(t)).every(t=>norm(p.name+' '+(p.sku||'')).includes(t)));
  return {kind:m[1].startsWith('precio')?'price':'stock',matches:candidates.slice(0,30),exact:exact.length===1, message:candidates.length?(exact.length===1?'Coincidencia exacta.':'Selecciona un producto para consultar.'):'Sin coincidencias. Prueba con el nombre exacto o SKU.'};
 }
 const api={summarize,query};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NV122Workspace=api;
})(typeof window!=='undefined'?window:globalThis);
