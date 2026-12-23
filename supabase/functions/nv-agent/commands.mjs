// Interpretación determinista: no servicios de IA, no coincidencias aproximadas automáticas.
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ').replace(/(\d)\s*ml\b/g,'$1 ml');
const spokenMl = {sesenta:60,cien:100,ciento:100,doscientos:200,trescientos:300,cuatrocientos:400,quinientos:500,seiscientos:600,setecientos:700,ochocientos:800,novecientos:900,mil:1000};
export function normalizePresentation(value){
 return norm(value).replace(/\b(\d+|sesenta|cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos|mil)\s*(?:ml|mililitros?)\b/g,(_,amount)=>(spokenMl[amount]??amount)+' ml');
}
const additive='(?:ingresa|ingresar|ingresale|incorpora|incorporar|mete|metele|agrega|agregar|agregale|anade|anadir|anadele|aumenta|aumentar|aumentale|incrementa|incrementar|incrementale|suma|sumar|sumale|sube|subir|subele)';
const singles=['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince','dieciseis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidos','veintitres','veinticuatro','veinticinco','veintiseis','veintisiete','veintiocho','veintinueve'];
const tens=['treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'];
const quant='(?:[0-9]+|'+singles.join('|')+'|un|una|veintiun|veintiuna|cien|(?:'+tens.join('|')+')(?: y (?:'+singles.slice(1,10).join('|')+'|un|una))?)';
const unitWord='(?:unidad(?:es)?|frasco(?:s)?)';
const deltaPrefix=new RegExp('^'+additive+' ('+quant+')(?:(?: '+unitWord+'))? (?:(?:al|en el) stock (?:del|de la|de)|al|a la|a) (.+)$');
const deltaOf=new RegExp('^'+additive+' ('+quant+') '+unitWord+' (?:de|del|de la) (.+)$');
const deltaSuffix=new RegExp('^'+additive+' (?:el )?stock (?:del|de la|de) (.+?) (?:en|por) ('+quant+') '+unitWord+'$');
const adjustment=new RegExp('^(?:(?:deja|dejalo|dejala|fija|fijalo|pon|ponlo|ponle|ajusta|ajustalo)\\b|'+additive+' (?:el )?stock (?:del|de la|de) .+ a ('+quant+')(?: unidad(?:es)?)?$)');
const beginsAdditive=new RegExp('^'+additive+'\\b');
const bareQuantity=new RegExp('^'+additive+' '+quant+'(?: '+unitWord+')?$');
const cleanInstruction=text=>norm(text).replace(/^(?:(?:pepe|por favor|a ver|bueno)[,;:]\s*|por favor\s+|pepe\s+){1,3}/,'').replace(/^[¿¡]+\s*/,'').replace(/,? por favor[.!]?$/,'').replace(/[.!]$/,'').replace(new RegExp('^('+additive+') (?:a(?:l)? inventario|en (?:el )?inventario),?\\s+'),'$1 ');
function quantityValue(raw){
 if(/^\d+$/.test(raw))return Number(raw);
 if(['un','una'].includes(raw))return 1;
 if(['veintiun','veintiuna'].includes(raw))return 21;
 if(raw==='cien')return 100;
 const low=singles.indexOf(raw);
 if(low!==-1)return low;
 const [dec,unit]=raw.split(' y ');
 const tensIndex=tens.indexOf(dec);
 return tensIndex<0?NaN:(tensIndex+3)*10+(unit?quantityValue(unit):0);
}
function validProductWording(name){
 name=normalizePresentation(name);
 if(/^sku\s*:?\s+[a-z0-9._/-]+$/.test(name)||/^sku\s*:[a-z0-9._/-]+$/.test(name))return true;
 if(!name||name.length>144||!/^[a-z0-9][a-z0-9 .%/_-]*$/.test(name))return false;
 if(/\b(?:no|pero|salvo|menos|ademas|precio|stock|existencias|bolivianos|bs|unidad(?:es)?|y|o)\b/.test(name))return false;
 if(/^(?:venta|pedido|recibo|factura|saldo|cliente|cobro|descuento|tarea)(?:\b|$)/.test(name))return false;
 // A second standalone number is not a second quantity. Known presentation units and exact SKU punctuation are allowed.
 const unclassified=name.replace(/\b\d+(?:\.\d+)?\s*(?:ml|mililitros?|kg|kilogramos?|g|gramos?|l|litros?|oz)\b/g,'')
  .replace(/\b[a-z][a-z0-9]*(?:[-_][a-z0-9]+)+\b/g,'')
  .replace(/\b[a-z]+\d+[a-z0-9]*\b/g,'')
  .replace(new RegExp('\\bde '+quant+'(?: (?:mililitros?|ml|gramos?|g|litros?|l))?$'),'');
 return !/\b\d+\b/.test(unclassified);
}
export function parseCommand(text){
 if(typeof text!=='string'||text.length>500)return null;
 let q=cleanInstruction(text).replace(/^(?:quiero que|necesito que|podrias|puedes|por favor puedes) /,'').replace(/^(?:ingreses|agregues|anadas|sumes|incrementes) /,'agrega ').replace(/^(?:cambies|modifiques|actualices) /,'cambia ');
 if(/\b(?:no|pero|salvo|en vez de|ademas|luego|despues)\b/.test(q))return null;
 // An inventory price transition explicitly supplies the old and new price.
 const transition=q.match(/^(?:cambia|cambiar|modifica|modificar|actualiza|actualizar|fija|establece|pon|ajusta|baja|bajar|reduce|sube|subir) (?:el )?(?:precio publico (?:en (?:el )?inventario )?|precio en (?:el )?inventario |precio del inventario )(?:del|de la|de) (.+?) de (?:bs\.?\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s*(?:bs\.?|bolivianos))? a (?:bs\.?\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s*(?:bs\.?|bolivianos))?$/);
 if(transition){
  const [,query,oldValue,newValue]=transition;
  if(!validProductWording(query))return null;
  const expectedBefore=Number(oldValue.replace(',','.')),value=Number(newValue.replace(',','.'));
  return expectedBefore>0&&expectedBefore<=1000000&&value>0&&value<=1000000?{kind:'price',query,value,expectedBefore}:null;
 }
 let m=q.match(/^(?:cambia|cambiar|modifica|actualiza|fija|establece|pon)\s+(?:el\s+)?precio\s+publico\s+(?:del|de la|de)\s+(.+?)\s+(?:a|en)\s+(?:bs\.?\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s*(?:bs\.?|bolivianos))?$/);
 if(m){const value=Number(m[2].replace(',','.'));return value>0&&value<=1000000?{kind:'price',query:m[1],value}:null;}
 m=q.match(new RegExp('^'+additive+' ('+quant+') '+unitWord+' (?:de|del|de la) (.+?) (?:al|en el) inventario$'))||q.match(new RegExp('^'+additive+' ('+quant+') '+unitWord+' (?:de|del|de la) (.+?) (?:al|en el) stock$'))||q.match(deltaPrefix)||q.match(deltaOf);
 if(!m){const implicit=q.match(new RegExp('^(?:ingresa|ingresar|agrega|agregar|incorpora|incorporar|mete) ('+quant+') ([a-z].{2,143})$'));if(implicit&&!/^(?:ml|mililitros?|l|litros?|g|gramos?|kg|kilogramos?|stock|inventario|unidades|frascos)(?:\b|$)/.test(implicit[2])){implicit[2]=implicit[2].replace(/^(aceites|cremas|jabones)\b/,v=>({aceites:'aceite',cremas:'crema',jabones:'jabon'})[v]);m=implicit;}}
 const suffix=m?null:q.match(deltaSuffix);
 if(suffix)m=[suffix[0],suffix[2],suffix[1]];
 if(m){const value=quantityValue(m[1]);return validProductWording(m[2])&&Number.isSafeInteger(value)&&value>0&&value<=1000000?{kind:'stock',query:m[2],value}:null;}
 return null;
}
export function commandGuidance(text){
 const q=cleanInstruction(text);
 if(/\bno\b/.test(q))return 'No preparé ningún cambio. Escribe una orden afirmativa si quieres continuar.';
 if(adjustment.test(q))return '¿Quieres sumar unidades o fijar una cantidad total? No preparé ningún cambio. Desde aquí puedes sumar; para fijar el total usa Inventario → Editar producto → Stock actual.';
 if(bareQuantity.test(q))return '¿A qué producto quieres sumar esas unidades Escribe el nombre o SKU junto con la cantidad.';
 if(new RegExp('^'+additive+' (?:al|a|a la)\\b').test(q))return '¿Cuántas unidades quieres sumar? No usaré la presentación como cantidad.';
 if(beginsAdditive.test(q))return 'Indica una sola cantidad de unidades y el nombre o SKU de un solo producto. La presentación (como 100 ml) no es una cantidad para sumar.';
 return 'Escribe un cambio de precio público en Bs o un ingreso de unidades al stock, con nombre exacto o SKU.';
}
export function proposal(command,rows,selectedId=null){
 if(!command)return {question:'Escribe un cambio de precio público en Bs o un ingreso de unidades al stock, con nombre exacto o SKU.'};
 const query=normalizePresentation(command.query).replace(/^sku\s*[: ]\s*/,'');
 const exact=rows.filter(p=>normalizePresentation(p.name)===query||(p.sku&&norm(p.sku)===query));
 // Sugerencias sólo para que el administrador elija; jamás se aplican automáticamente.
 const suggested=query.replace(new RegExp('\\bde ('+quant+')(?: (?:mililitros?|ml))?$'),'de $1')
  .replace(new RegExp('\\bde ('+quant+')$'),(_,q)=>'de '+quantityValue(q));
 const tokens=suggested.split(' ').filter(t=>!['de','del','la','el'].includes(t));
 const candidates=exact.length?exact:rows.filter(p=>tokens.every(t=>/^\d+$/.test(t)?normalizePresentation(p.name).split(/[^a-z0-9]+/).includes(t):normalizePresentation(p.name+' '+(p.sku||'')).split(/[^a-z0-9]+/).includes(t)));
 const p=selectedId?candidates.find(x=>x.id===selectedId):exact.length===1?exact[0]:null;
 if(!p)return {question:candidates.length?'Confirma cuál producto exacto deseas modificar.':'No encontré un producto exacto. Escribe su nombre o SKU.',choices:candidates.slice(0,30).map(x=>({id:x.id,name:x.name,sku:x.sku||''}))};
 const current=command.kind==='price'?p.public_price:p.stock;
 if(current==null||typeof current==='string'&&!current.trim())return {question:'No hay un valor confirmado para este producto. Revisa el inventario; no se preparó ningún cambio.'};
 const before=Number(current),after=command.kind==='price'?command.value:before+command.value;
 if(command.kind==='price'&&command.expectedBefore!==undefined&&Math.round(before*100)!==Math.round(command.expectedBefore*100))return {question:'El precio público actual es Bs '+before.toFixed(2)+' y no coincide con los Bs '+command.expectedBefore.toFixed(2)+' indicados. Revisa el producto y el tipo de precio.'};
 if(!Number.isFinite(before)||before<0||!Number.isFinite(after)||after>1000000000||(command.kind==='stock'&&(!Number.isSafeInteger(before)||!Number.isSafeInteger(after))))return {question:'El valor actual no es válido para esta operación. Revisa el inventario.'};
 return {draft:{kind:command.kind,product_id:p.id,product_name:p.name,sku:p.sku||'',before,after,delta:command.kind==='stock'?command.value:null,request_id:crypto.randomUUID()}};
}

