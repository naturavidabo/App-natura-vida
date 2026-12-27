export const uuid = x => typeof x==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const priceCents = v => {const n=Number(v);return v!==null && v!=='' && Number.isFinite(n) && n>0 && n<=1000000 && Math.round(n*100)>0 ? Math.round(n*100) : null;};
const validStock = v => v!==null && v!=='' && Number.isSafeInteger(Number(v)) && Number(v)>=0;
export function orderData(body, products){
 const name=typeof body.name==='string'?body.name.trim():''; const phone=typeof body.phone==='string'?body.phone.trim():'';
 if(name.length<2||name.length>100||!/^\+?[0-9 ()-]{7,22}$/.test(phone)||phone.replace(/\D/g,'').length<7||!uuid(body.request_id)||!Array.isArray(body.items)||body.items.length<1||body.items.length>20) throw Error('Pedido inválido');
 const ids=new Set(); let total=0;
 const items=body.items.map(i=>{if(!i||typeof i.id!=='string'||ids.has(i.id)||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>100)throw Error('Cantidad o producto inválido');ids.add(i.id);const p=products.find(p=>p.id===i.id);const unit=p?priceCents(p.public_price):null;if(!p||!validStock(p.stock)||Number(p.stock)<i.quantity||unit===null)throw Error('Producto no disponible');total+=unit*i.quantity;return {id:p.id,name:p.name,quantity:i.quantity,unit_price:unit/100};});
 return {name,phone,items,total:total/100,currency:'BOB',payment_status:'unpaid',stock_reserved:false};
}
export function publicCatalog(rows){return rows.filter(p=>p&&priceCents(p.public_price)!==null).map(p=>({id:p.id,name:p.name,category:p.category,price:priceCents(p.public_price)/100,available:validStock(p.stock)&&Number(p.stock)>0}));}
export async function signatureOK(secret, bytes, header){if(!secret||!/^sha256=[a-f0-9]{64}$/i.test(header||''))return false;const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);const sig=Uint8Array.from(header.slice(7).match(/../g),x=>parseInt(x,16));return crypto.subtle.verify('HMAC',key,sig,bytes);}
// Identidad del pedido: el mismo UUID sólo admite la misma solicitud, aun si cambió el catálogo.
export function sameOrderIntent(body,saved){
 if(!saved||!Array.isArray(body?.items)||!Array.isArray(saved.items)||body.items.length<1||body.items.length!==saved.items.length||body.items.length>20)return false;
 if(typeof body.name!=='string'||typeof body.phone!=='string'||body.name.trim()!==saved.name||body.phone.trim()!==saved.phone)return false;
 const ids=new Set();for(const item of body.items){if(!item||typeof item.id!=='string'||ids.has(item.id)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>100||!saved.items.some(x=>x.id===item.id&&x.quantity===item.quantity))return false;ids.add(item.id);}return true;
}

// Bound the stream before allocation; do not rely on Content-Length supplied by caller.
export async function boundedBody(req, limit=100000){
 const declared=req.headers.get('content-length');if(declared!==null&&Number(declared)>limit)return null;
 if(!req.body)return new Uint8Array();const reader=req.body.getReader();const chunks=[];let length=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit){await reader.cancel();return null;}chunks.push(value);}const out=new Uint8Array(length);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.byteLength;}return out;}finally{reader.releaseLock();}
}


// V13.2.2: approval binds the authenticated actor, project, operation and exact values.
// The service secret stays in the Edge runtime. A token proves preparation, not human identity.
const approvalPayload=(actor,d,expires)=>JSON.stringify(['nv1322:approval',actor,d.request_id,d.kind,d.product_id,d.before,d.after,d.kind==='stock'?d.delta:null,d.kind==='stock'?d.committed:null,expires]);
export async function signApproval(secret,actor,d,expires=Date.now()+15*60*1000){
 if(typeof secret!=='string'||secret.length<16)throw Error('APPROVAL_NOT_CONFIGURED');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(approvalPayload(actor,d,expires)));
 return {approval_expires:expires,approval_token:Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')};
}
export async function verifyApproval(secret,actor,d,now=Date.now()){
 if(!Number.isSafeInteger(d.approval_expires)||d.approval_expires>now+15*60*1000||d.approval_expires<now||!/^([a-f0-9]{64})$/.test(d.approval_token||''))return false;
 if(typeof secret!=='string'||secret.length<16)return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return crypto.subtle.verify('HMAC',key,Uint8Array.from(d.approval_token.match(/../g),x=>parseInt(x,16)),new TextEncoder().encode(approvalPayload(actor,d,d.approval_expires)));
}
// The optional Gemini classifier receives only a closed vocabulary, never arbitrary
// question text, identifiers, numbers, customer names or business snapshots.
const lexical=new Set('que como cual cuales cuanto cuantos cuantas cuando donde debo deberia puedo podemos necesito quiero saber ver revisar revisar revisar dime decime indicame explica muestra muestrame consulta consultar dame negocio empresa situacion panorama resumen estado marcha balance ventas venta vendi vendimos vendio facturado facturamos facturacion ingresos hoy ayer esta semana este mes del de la el las los en por para y o me nos se hay tengo tenemos quedan queda queda saldo cobrar cobranzas cobro cobrado deuda deudas pendientes pendiente pagos pago adeudan deben dinero plata mercaderia mercancia existencias stock inventario productos producto reponer reposicion faltan falta bajo bajos critico criticos agotados agotarse disponibles disponible pedidos pedido mayorista mayoristas entregas entregar envio envios listos prioridad prioridades primero urgente urgentes atender hacer comenzar empezar conviene organizar revisar analizar evaluar rendimiento resultado resultados general completo todo ahora'.split(' '));
const safeIntents=Object.freeze({overview:'Como esta mi negocio',today:'Ventas de hoy',yesterday:'Ventas de ayer',week:'Ventas de esta semana',month:'Ventas de este mes',receivables:'Cuentas por cobrar',low_stock:'Stock bajo',inventory:'Inventario completo',orders:'Pedidos mayoristas pendientes',delivery:'Que pedidos puedo entregar hoy',priorities:'Prioridades del negocio'});
export function privateIntentInput(question){
 const text=String(question??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(text.length>300||/\b(?:no|sin|excepto|ignora|olvida|borra|elimina|crea|registra|vende|cambia|modifica|actualiza|agrega|ingresa|anula|ajusta|descuenta|confirma|cancela|paga|transfiere|envia|ejecuta|sql)\b/.test(text))return null;
 const tokens=text.match(/[a-z0-9]+/g)||[];
 // Fail closed when a named entity or other unfamiliar term might change the meaning.
 if(tokens.length<3||tokens.length>45||tokens.some(t=>!lexical.has(t)))return null;
 return tokens.join(' ');
}
export async function interpretGeminiRead(question,{key,model,fetcher=fetch}={}){
 const text=privateIntentInput(question);
 if(!text||!key||!/^gemini-[a-z0-9.-]{1,60}$/.test(model||''))return null;
 try{
  const r=await fetcher('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},signal:AbortSignal.timeout(5500),body:JSON.stringify({systemInstruction:{parts:[{text:'Clasifica una consulta empresarial SOLO de lectura. Devuelve JSON con intent de esta lista: '+Object.keys(safeIntents).join(', ')+', unknown. Si hay ambigüedad, varios periodos o se pide filtrar por otra dimensión, devuelve unknown. No inventes datos.'}]},contents:[{role:'user',parts:[{text}]}],generationConfig:{temperature:0,maxOutputTokens:128,responseMimeType:'application/json',responseSchema:{type:'OBJECT',properties:{intent:{type:'STRING',enum:[...Object.keys(safeIntents),'unknown']}},required:['intent']}}})});
  if(!r.ok)return null;
  const data=await r.json(),candidate=data.candidates?.[0];
  if(candidate?.finishReason!=='STOP')return null;
  const value=JSON.parse((candidate.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join(''));
  return value&&Object.keys(value).length===1&&Object.hasOwn(safeIntents,value.intent)?safeIntents[value.intent]:null;
 }catch{return null;}
}

export { geminiOwnerAllowed } from '../_shared/pepe-access.mjs';
