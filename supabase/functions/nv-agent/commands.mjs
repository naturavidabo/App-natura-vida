// Interpretación determinista: no servicios de IA, no coincidencias aproximadas automáticas.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ').replace(/(\d)\s*ml\b/g,'$1 ml');
export function parseCommand(text){
 if(typeof text!=='string'||text.length>500)return null;
 const q=norm(text).replace(/[.!]$/,'');
 let m=q.match(/^(?:cambia|cambiar|modifica|actualiza)\s+el\s+precio\s+publico\s+(?:del|de la|de)\s+(.+?)\s+a\s+(?:bs\.?\s*)?(\d+(?:[.,]\d{1,2})?)$/);
 if(m){const value=Number(m[2].replace(',','.'));return value>0&&value<=1000000?{kind:'price',query:m[1],value}:null;}
 m=q.match(/^(?:agrega|agregar|anade|aumenta|incrementa)\s+(\d+)\s+unidades?\s+(?:al|en el)\s+stock\s+(?:del|de la|de)\s+(.+)$/);
 if(m){const value=Number(m[1]);return Number.isSafeInteger(value)&&value>0&&value<=1000000?{kind:'stock',query:m[2],value}:null;}
 return null;
}
export function proposal(command,rows,selectedId=null){
 if(!command)return {question:'Escribe un cambio de precio público en Bs o un ingreso de unidades al stock, con nombre exacto o SKU.'};
 const query=norm(command.query).replace(/^sku\s*[: ]\s*/,'');
 const exact=rows.filter(p=>norm(p.name)===query||(p.sku&&norm(p.sku)===query));
 // Sugerencias sólo para que el administrador elija; jamás se aplican automáticamente.
 const tokens=query.split(' ').filter(t=>!['de','del','la','el'].includes(t));
 const candidates=exact.length?exact:rows.filter(p=>tokens.every(t=>norm(p.name+' '+(p.sku||'')).includes(t)));
 const p=selectedId?candidates.find(x=>x.id===selectedId):exact.length===1?exact[0]:null;
 if(!p)return {question:candidates.length?'Confirma cuál producto exacto deseas modificar.':'No encontré un producto exacto. Escribe su nombre o SKU.',choices:candidates.slice(0,30).map(x=>({id:x.id,name:x.name,sku:x.sku||''}))};
 const before=Number(command.kind==='price'?p.public_price:p.stock),after=command.kind==='price'?command.value:before+command.value;
 if(!Number.isFinite(before)||before<0||!Number.isFinite(after)||after>1000000000||(command.kind==='stock'&&(!Number.isSafeInteger(before)||!Number.isSafeInteger(after))))return {question:'El valor actual no es válido para esta operación. Revisa el inventario.'};
 return {draft:{kind:command.kind,product_id:p.id,product_name:p.name,sku:p.sku||'',before,after,delta:command.kind==='stock'?command.value:null,request_id:crypto.randomUUID()}};
}
