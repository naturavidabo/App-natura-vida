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
