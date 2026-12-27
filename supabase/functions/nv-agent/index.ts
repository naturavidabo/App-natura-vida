import { inventoryDetailIds, getInventoryDetail } from './inventory-detail.mjs';
import { createClient } from 'npm:@supabase/supabase-js@2.111.0';
import { commandGuidance, parseCommand, proposal } from './commands.mjs';
import { answerBusinessQuery, parseBusinessQuery } from './business-query.mjs';
import { naturalRead, compatiblePeriod, safeGeminiQuota } from './natural-read.mjs';
import { uuid, orderData, publicCatalog, signatureOK, sameOrderIntent, boundedBody, signApproval, verifyApproval, privateIntentInput, interpretGeminiRead, geminiOwnerAllowed } from './core.mjs';
const env=(k)=>Deno.env.get(k)||'';
const enabled=(k)=>env(k)==='true';
// Administrator routes may start without optional channel secrets. Explicit false pauses them.
const adminEnabled=()=>!env('NV12_ENABLED')||enabled('NV12_ENABLED');
const writesEnabled=()=>!env('NV12_WRITES_ENABLED')||enabled('NV12_WRITES_ENABLED');
// Deployment-only pilot in the isolated project. Never used for the production bundle.
const testSkus=new Set(['PRUEBA-100','PRUEBA-200']);
const catalogFields='id,name,category,public_price,stock';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
function output(status,data,origin=''){return new Response(JSON.stringify(data),{status,headers:{...headers,...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});}
function db(){return createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});}
async function checked(p){const {data,error}=await p;if(error)throw Error('DB_ERROR');return data;}
async function admin(req,sb){const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)return null;const {data,error}=await sb.auth.getUser(token);if(error||!data.user)return null;const profile=await checked(sb.from('profiles').select('id,commercial_role,role,status').eq('id',data.user.id).maybeSingle());return profile?.id===data.user.id&&profile.commercial_role==='central_admin'&&profile.role==='administrador'&&profile.status==='activo'?profile.id:null;}
async function catalog(sb){return await checked(sb.from('products').select(catalogFields).eq('status','active').order('name').limit(200));}
async function quota(sb,bucket,limit){return await checked(sb.rpc('nv12_take_quota',{p_bucket:bucket,p_limit:limit}));}
// El catálogo público se responde localmente: no envía consultas a proveedores externos.
async function ask(question,rows){const q=String(question).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const matches=publicCatalog(rows).filter(p=>p.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/\s+/).some(t=>t.length>3&&q.includes(t)));return (matches.length?matches:publicCatalog(rows)).slice(0,10).map(p=>`${p.name}: Bs ${p.price.toFixed(2)} · ${p.available?'Disponible':'Consultar disponibilidad'}`).join('\n')||'No hay productos disponibles para consultar.';}
async function countRows(query){const {count,error}=await query;if(error||!Number.isSafeInteger(count))throw Error('DB_ERROR');return count;}
async function commandCatalog(sb){let rows=[];for(let start=0;start<10000;start+=200){const page=await checked(sb.from('products').select('id,name,sku,category,public_price,stock').eq('status','active').order('id').range(start,start+199));rows.push(...page);if(page.length<200)return rows;}throw Error('CATALOG_TOO_LARGE');}
const authenticatedReader=req=>{
 const token=req.headers.get('authorization');
 if(!token||!env('SUPABASE_ANON_KEY'))throw Error('READER_NOT_CONFIGURED');
 return createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{
  global:{headers:{Authorization:token}},auth:{persistSession:false,autoRefreshToken:false}
 });
};
async function allBusinessRows(readPage){
 const rows=[];let expected=null;
 for(let from=0;from<5000;from+=200){
  const {data,error,count}=await readPage(from,from+199);
  if(error||!Array.isArray(data)||!Number.isSafeInteger(count)||count<0)throw Error('INCOMPLETE_READER');
  if(expected!==null&&count!==expected)throw Error('UNSTABLE_READER');
  expected=count;rows.push(...data);
  if(rows.length>expected)throw Error('UNSTABLE_READER');
  if(rows.length===expected)return rows;
  if(data.length!==200)throw Error('INCOMPLETE_READER');
 }
 throw Error('BUSINESS_READ_LIMIT');
}
function businessAdapter(reader,intent){
 const snapshot=rows=>({rows,complete:true,checkedAt:new Date().toISOString()});
 return {
  async inventory(){
   const config=['low_stock','business_priorities','business_overview','multi_read'].includes(intent)?checked(reader.from('app_records')
    .select('threshold:payload->value->lowStockThreshold').eq('store_name','settings').eq('record_id','main').eq('visibility','shared').order('updated_at',{ascending:false}).limit(1).maybeSingle()):Promise.resolve(null);
   const [products,settings,balances]=await Promise.all([
     allBusinessRows((a,b)=>reader.from('products').select('id,name,sku,public_price,market_price,reseller_price',{count:'exact'}).eq('status','active').order('id').range(a,b)),
     config,checked(reader.rpc('nv131_inventory_balance'))
   ]);
   if(!balances||typeof balances!=='object'||Array.isArray(balances)||products.length!==Object.keys(balances).length||products.some(p=>!Object.hasOwn(balances,p.id)))throw Error('UNSTABLE_INVENTORY');
   const raw=settings?.threshold;
   const minStock=raw!=null&&String(raw).trim()!==''&&Number.isFinite(Number(raw))&&Number(raw)>=0?Number(raw):5;
   return snapshot(products.map(p=>({...p,stock:balances[p.id],minStock})));
  },
  async clients({field}={}){
   const [rows,sales]=await Promise.all([
    allBusinessRows((a,b)=>reader.from('clients').select('id,name,business:payload->>businessName,city:payload->>city,zone:payload->>zone,region:payload->>regionName,deleted:payload->deletedAt,status:payload->>status',{count:'exact'}).order('id').range(a,b)),
    field==='city'?Promise.resolve([]):allBusinessRows((a,b)=>reader.from('sales').select('id,name:client_name,client_id:payload->>clientId,legacy_client_id:payload->>client_id,voided:payload->voided,deleted:payload->deletedAt,payment_status:payload->>paymentStatus',{count:'exact'}).order('id').range(a,b))
   ]);
   return {...snapshot(rows.filter(r=>!r.deleted&&!['archived','deleted'].includes(r.status))),saleNames:sales.filter(s=>!s.deleted&&s.voided!==true&&s.voided!=='true'&&s.payment_status!=='voided').map(s=>({name:s.name,clientId:s.client_id||s.legacy_client_id||null}))};
  },
  async receivables(){
   const [sales,payments]=await Promise.all([
    allBusinessRows((a,b)=>reader.from('sales').select('id,total,name:client_name,voided:payload->voided,deleted:payload->deletedAt,payment_status:payload->>paymentStatus,paid:payload->amountPaid,legacy_paid:payload->paidAmount,legacy_total_paid:payload->totalPaid,number:payload->>documentNumber,receipt:payload->>receiptNumber',{count:'exact'}).order('id').range(a,b)),
    allBusinessRows((a,b)=>reader.from('app_records').select('id:record_id,payload',{count:'exact'}).eq('store_name','receivablePayments').order('record_id').range(a,b))
   ]);
   return {...snapshot(sales.map(s=>({id:s.id,total:s.total,name:s.name,paid:s.paid??s.legacy_paid??s.legacy_total_paid,payment_status:s.payment_status,reference:s.number||s.receipt,status:s.deleted||s.voided===true||s.voided==='true'||s.payment_status==='voided'?'voided':'recorded'}))),payments};
  },
  async salesToday({from,to}){
   const rows=await allBusinessRows((a,b)=>reader.from('sales')
     .select('id,total,voided:payload->voided,deleted:payload->deletedAt,payment_status:payload->>paymentStatus',{count:'exact'})
     .gte('created_at',from).lt('created_at',to).order('id').range(a,b));
   return snapshot(rows.map(p=>({id:p.id,total:p.total,status:(p.deleted!=null&&p.deleted!==false&&p.deleted!==0&&p.deleted!=='0'&&p.deleted!=='')||p.voided===true||p.voided==='true'||p.payment_status==='voided'?'voided':'recorded'})));
  },
  async deliveryReadiness(){
   return await checked(reader.rpc('nv131_delivery_readiness_snapshot'));
  },
  async wholesaleExposure(){
   const rows=await allBusinessRows((a,b)=>reader.from('nvwh_orders').select('id,name,status,sale_id,lines',{count:'exact'}).eq('status','pending').is('sale_id',null).order('id').range(a,b));
   return snapshot(rows);
  },
  async wholesalePending(){
   const rows=await allBusinessRows((a,b)=>reader.from('nvwh_orders').select('id,status',{count:'exact'}).eq('status','pending').order('id').range(a,b));
   return snapshot(rows);
  }
 };
}
Deno.serve(async req=>{
 const url=new URL(req.url), route=url.pathname.split('/').filter(Boolean).at(-1), requestOrigin=req.headers.get('origin')||'';
 const pilot=false;
 const allowed=(env('NV12_ALLOWED_ORIGINS')||'https://naturavidabo.github.io').split(',').map(s=>s.trim()).filter(Boolean), origin=pilot||allowed.includes(requestOrigin)?requestOrigin:'';
 const reply=(s,d)=>output(s,d,origin);
 try{
 if(requestOrigin&&!origin)return reply(403,{error:'Origen no autorizado'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Vary':'Origin'}});
 if(!pilot&&(!adminEnabled()||(!['admin','diagnostics'].includes(route)&&!enabled('NV12_ENABLED'))))return reply(503,{error:'Integración no habilitada'});
 if(route==='whatsapp'&&req.method==='GET'){if(!enabled('NV12_WHATSAPP_ENABLED'))return reply(503,{error:'WhatsApp no habilitado'});const t=env('META_VERIFY_TOKEN');return t&&url.searchParams.get('hub.mode')==='subscribe'&&url.searchParams.get('hub.verify_token')===t?new Response(url.searchParams.get('hub.challenge')||''):reply(403,{error:'Verificación rechazada'});}
 const sb=db();
 if(route==='catalog'&&req.method==='GET'){if(!enabled('NV12_PUBLIC_ENABLED'))return reply(503,{error:'Tienda no habilitada'});if(!await quota(sb,'catalog',120))return reply(429,{error:'Intenta más tarde'});return reply(200,{products:publicCatalog(await catalog(sb))});}
 if(req.method!=='POST')return reply(405,{error:'Método no permitido'});
 const bytes=await boundedBody(req);if(bytes===null)return reply(413,{error:'Solicitud demasiado grande'});
 if(route==='whatsapp'&&!await signatureOK(env('META_APP_SECRET'),bytes,req.headers.get('x-hub-signature-256')))return reply(403,{error:'Firma inválida'});
 let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply(400,{error:'JSON inválido'});}if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,{error:'Solicitud inválida'});
 if(route==='whatsapp'){
  if(!enabled('NV12_WHATSAPP_ENABLED')||!env('META_PHONE_NUMBER_ID'))return reply(503,{error:'WhatsApp no habilitado'});
  for(const e of body.entry||[])for(const c of e.changes||[]){const v=c.value;if(String(v?.metadata?.phone_number_id)!==env('META_PHONE_NUMBER_ID'))continue;for(const m of v.messages||[]){if(typeof m.id!=='string'||typeof m.from!=='string')continue;await checked(sb.from('nv12_inbox').upsert({channel:'whatsapp',external_id:m.id,kind:'message',data:{from:m.from,text:String(m.text?.body||'[mensaje no textual]').slice(0,2000),timestamp:m.timestamp}},{onConflict:'channel,external_id',ignoreDuplicates:true}));}}
  return reply(200,{ok:true});
 }
 if(route==='order-status'){
  if(!enabled('NV12_PUBLIC_ENABLED')||!enabled('NV123_COMMERCIAL_ENABLED'))return reply(503,{error:'Seguimiento no habilitado'});
  if(!uuid(body.request_id)||typeof body.phone!=='string'||!/^\+?[0-9 ()-]{7,22}$/.test(body.phone)||body.phone.replace(/\D/g,'').length<7)return reply(400,{error:'Referencia o teléfono inválido'});
  if(!await quota(sb,'public:order-status',30))return reply(429,{error:'Intenta más tarde'});
  const source=await checked(sb.from('nv12_inbox').select('id,data').eq('channel','web').eq('external_id',body.request_id).maybeSingle());
  if(!source||String(source.data.phone).replace(/\D/g,'')!==body.phone.replace(/\D/g,''))return reply(404,{error:'Solicitud no encontrada'});
  const ord=await checked(sb.from('nv123_orders').select('state,quote,sale_id,updated_at').eq('inbox_id',source.id).maybeSingle());
  if(ord?.state==='sold'){const sale=await checked(sb.from('sales').select('total,payload,updated_at').eq('id',ord.sale_id).maybeSingle());if(!sale)throw Error('DB_ERROR');return reply(200,{state:sale.payload?.voided===true?'voided':'sold',total:sale.total,updated_at:sale.updated_at||ord.updated_at});}
  return reply(200,{state:ord?.state||'pending',total:ord?ord.quote.total:source.data.total,updated_at:ord?.updated_at||null});
 }
 if(route==='order'||route==='chat'){
  if(!enabled('NV12_PUBLIC_ENABLED'))return reply(503,{error:'Tienda no habilitada'});
  if(!await quota(sb,'public:'+route,route==='chat'?5:30))return reply(429,{error:'Intenta más tarde'});
  if(route==='order'){
   if(!uuid(body.request_id))return reply(400,{error:'Identificador de pedido inválido'});
   const existing=await checked(sb.from('nv12_inbox').select('data,status').eq('channel','web').eq('external_id',body.request_id).maybeSingle());
   if(existing)return sameOrderIntent(body,existing.data)?reply(200,{received:true,request_id:body.request_id,status:existing.status,duplicate:true}):reply(409,{error:'La solicitud no coincide con el identificador. No generes otro pedido hasta verificar.'});
  }
  const rows=route==='order'?await commandCatalog(sb):await catalog(sb);
  if(route==='chat'){if(!enabled('NV12_PUBLIC_AI_ENABLED')||typeof body.question!=='string'||body.question.length>500||!body.question.trim())return reply(400,{error:'Consulta no disponible'});return reply(200,{answer:await ask(body.question,rows)});}
  let data;try{data=orderData(body,rows);}catch(e){return reply(400,{error:e.message});}
  // No reserva ni decrementa stock. No registra venta ni cobro.
  const result=await checked(sb.from('nv12_inbox').upsert({channel:'web',external_id:body.request_id,kind:'order',data},{onConflict:'channel,external_id',ignoreDuplicates:true}).select('id'));
  if(!result.length){const existing=await checked(sb.from('nv12_inbox').select('data,status').eq('channel','web').eq('external_id',body.request_id).maybeSingle());if(!existing||!sameOrderIntent(body,existing.data))return reply(409,{error:'Solicitud no coincidente; verifica antes de repetir.'});return reply(200,{received:true,request_id:body.request_id,status:existing.status,duplicate:true});}
  return reply(200,{received:true,request_id:body.request_id,status:'pending',duplicate:false});
 }
 const actor=await admin(req,sb);if(!actor)return reply(403,{error:'Administrador central requerido'});
 const ownerGemini=geminiOwnerAllowed(actor,env('NV_PEPE_GEMINI_OWNER_ID'));
 if(!await quota(sb,'admin:'+actor,60))return reply(429,{error:'Intenta más tarde'});
 if(route==='admin'){
  if(body.action==='commercial_list'||body.action==='commercial_preview'||body.action==='commercial_transition'||body.action==='commercial_prepare'){
   if(!enabled('NV123_COMMERCIAL_ENABLED'))return reply(503,{error:'Flujo comercial no habilitado'});
   if(body.action==='commercial_list'){
    const page=Number.isSafeInteger(body.page)&&body.page>=0&&body.page<=100?body.page:0;
    const [sources,products]=await Promise.all([checked(sb.from('nv12_inbox').select('id,channel,kind,data,status,created_at').order('created_at',{ascending:false}).order('id').range(page*30,page*30+29)),commandCatalog(sb)]);
    const orders=sources.length?await checked(sb.from('nv123_orders').select('*').in('inbox_id',sources.map(x=>x.id))):[];
    return reply(200,{sources,orders,products,page});
   }
   if(!uuid(body.id))return reply(400,{error:'Solicitud inválida'});
   const source=await checked(sb.from('nv12_inbox').select('id,channel,kind,data').eq('id',body.id).maybeSingle());
   if(!source)return reply(404,{error:'Solicitud no encontrada'});
   const ord=await checked(sb.from('nv123_orders').select('*').eq('inbox_id',body.id).maybeSingle());
   if(body.action==='commercial_prepare'){
    if(!enabled('NV12_WRITES_ENABLED')||ord?.state!=='confirmed')return reply(409,{error:'Confirma el pedido primero o consulta si ya se vendió'});
    return reply(200,{order:ord,sale_id:'nv123-'+source.id});
   }
   let quote=null;
   if(body.action==='commercial_preview'||body.transition==='quote'){
    if(ord&&ord.state!=='quoted')return reply(409,{error:'El pedido ya no admite cotización'});
    const raw=source.channel==='web'?source.data:{name:body.name,phone:source.data.from,items:body.items};
    try{quote=orderData({name:raw.name,phone:raw.phone,items:raw.items.map(i=>({id:i.id,quantity:i.quantity})),request_id:source.id},await commandCatalog(sb));}catch(e){return reply(400,{error:'Producto, cantidad, precio, stock o datos de cliente inválidos'});}
    if(body.action==='commercial_preview')return reply(200,{quote,revision:ord?.revision||0});
    // La confirmación del administrador debe coincidir con la cotización que vio.
    if(JSON.stringify(quote)!==JSON.stringify(body.quote))return reply(409,{error:'La cotización cambió. Revisa los valores nuevamente'});
   }
   if(body.action!=='commercial_transition'||!enabled('NV12_WRITES_ENABLED')||body.confirmed!==true||!['quote','confirm','cancel'].includes(body.transition)||!Number.isSafeInteger(body.revision)||body.revision<0)return reply(400,{error:'Operación comercial no autorizada'});
   const {data,error}=await sb.rpc('nv123_transition',{p_actor:actor,p_id:body.id,p_action:body.transition,p_revision:body.revision,p_quote:quote});
   if(error){if(['P0001','55P03'].includes(error.code))return reply(409,{error:'El estado, precio o stock cambió. Actualiza antes de repetir.'});throw Error('DB_ERROR');}
   return reply(200,{order:data});
  }
  if(body.action==='agent_health'){return reply(200,{local:true,approval:(env('NV1322_APPROVAL_SECRET')||env('SUPABASE_SERVICE_ROLE_KEY')).length>=16,gemini_configured:ownerGemini&&enabled('NV1322_GEMINI_ENABLED')&&Boolean(env('GEMINI_API_KEY'))&&/^gemini-[a-z0-9.-]{1,60}$/.test(env('GEMINI_MODEL')),gemini_scope:'generic_read_intent_only',writes:writesEnabled()});}
  // Explicit, administrator-only diagnostic. Synthetic text, no customer records.
  if(body.action==='agent_probe'){
   const configured=ownerGemini&&enabled('NV1322_GEMINI_ENABLED')&&Boolean(env('GEMINI_API_KEY'))&&/^gemini-[a-z0-9.-]{1,60}$/.test(env('GEMINI_MODEL'));
   const result=(state)=>reply(200,{gemini:state,checked_at:new Date().toISOString(),scope:'synthetic_read_intent'});
   if(!ownerGemini)return result('not_authorized');
   if(!configured)return result('not_configured');
   if(body.allow_gemini!==true)return result('not_authorized');
   if(!await safeGeminiQuota(()=>checked(sb.rpc('nv1322_take_gemini_quota',{p_actor:actor}))))return result('quota_or_unavailable');
   const canonical=await interpretGeminiRead('como esta la facturacion de la empresa hoy',{key:env('GEMINI_API_KEY'),model:env('GEMINI_MODEL'),fetcher:fetch});
   return result(canonical==='Ventas de hoy'?'verified':canonical?'unexpected_intent':'not_verified');
  }
  // Existing service-only RPC is exposed solely through the authenticated central route.
  if(body.action==='inventory_stock_detail'){
   const ids=inventoryDetailIds(body);if(!ids)return reply(400,{error:'Selecciona entre 1 y 20 presentaciones.'});
   try{return reply(200,await getInventoryDetail(ids,id=>checked(sb.rpc('nv131_stock_balance',{p_product:id})),async()=>await admin(req,sb)===actor));}
   catch(e){if(e.message==='ACCESS_REVOKED')return reply(403,{error:'Acceso revocado'});throw e;}
  }
  if(body.action==='business_query'){
   if(typeof body.question!=='string'||body.question.trim().length<2||body.question.length>300)
     return reply(400,{error:'Escribe una consulta de hasta 300 caracteres.'});
   let question=body.question, parsed=parseBusinessQuery(question), interpreted=false;
   const localCanonical=naturalRead(question);
   // Normalize independent clauses only when every clause remains a recognized read.
   const pieces=question.split(/\s*(?:;|\s+y\s+|\s+ademas\s+|\s+tambien\s+)\s*/i);
   const normalizedPieces=pieces.length>=2&&pieces.length<=4?pieces.map(x=>naturalRead(x)||x.trim()):[];
   if(!parsed&&normalizedPieces.length&&normalizedPieces.every(x=>{const p=parseBusinessQuery(x);return p&&!['clarify','multi_read','business_overview'].includes(p.intent);})){
    const combined=normalizedPieces.join('; '), candidate=parseBusinessQuery(combined);
    if(candidate?.intent==='multi_read'){question=combined;parsed=candidate;}
   }
   if(localCanonical){question=localCanonical;parsed=parseBusinessQuery(question);}
   if(!parsed&&ownerGemini&&enabled('NV1322_GEMINI_ENABLED')&&body.allow_gemini===true&&env('GEMINI_API_KEY')&&env('GEMINI_MODEL')&&privateIntentInput(question)&&await safeGeminiQuota(()=>checked(sb.rpc('nv1322_take_gemini_quota',{p_actor:actor})))){
    const canonical=await interpretGeminiRead(question,{key:env('GEMINI_API_KEY'),model:env('GEMINI_MODEL'),fetcher:fetch});
    if(canonical&&compatiblePeriod(question,canonical)){question=canonical;parsed=parseBusinessQuery(question);interpreted=Boolean(parsed);}
   }
   const adapter=parsed&&parsed.intent!=='clarify'?businessAdapter(authenticatedReader(req),parsed.intent):{};
   const result=await answerBusinessQuery(question,adapter);
   return reply(200,{...result,interpreter:interpreted?'gemini':'local',...(interpreted?{interpreted_query:question}:{})});
  }
  if(body.action==='workspace'){
   const since=new Date(Date.now()-86400000).toISOString();
   const [products,web,whatsapp,errors,operations]=await Promise.all([commandCatalog(sb),countRows(sb.from('nv12_inbox').select('id',{count:'exact',head:true}).eq('status','pending').eq('channel','web')),countRows(sb.from('nv12_inbox').select('id',{count:'exact',head:true}).eq('status','pending').eq('channel','whatsapp')),countRows(sb.from('nv12_diagnostics').select('id',{count:'exact',head:true}).gte('created_at',since)),countRows(sb.from('nv12_audit').select('request_id',{count:'exact',head:true}).gte('created_at',since))]);
   return reply(200,{source:'supabase',checked_at:new Date().toISOString(),products,counts:{web,whatsapp,errors,operations},configuration:{writes:writesEnabled(),web:enabled('NV12_PUBLIC_ENABLED'),web_chat:enabled('NV12_PUBLIC_ENABLED')&&enabled('NV12_PUBLIC_AI_ENABLED'),whatsapp:enabled('NV12_WHATSAPP_ENABLED'),meta_credentials_present:['META_PHONE_NUMBER_ID','META_APP_SECRET','META_VERIFY_TOKEN','META_ACCESS_TOKEN','META_GRAPH_VERSION'].every(k=>Boolean(env(k))),external_ai:ownerGemini&&enabled('NV1322_GEMINI_ENABLED')&&env('GEMINI_API_KEY')&&env('GEMINI_MODEL')?'configured_not_verified':'paused',pepe:'not_verified'}});
  }
  if(body.action==='overview'){const [products,inbox,diagnostics,audit]=await Promise.all([catalog(sb),checked(sb.from('nv12_inbox').select('id,channel,kind,status,data,created_at').order('created_at',{ascending:false}).limit(30)),checked(sb.from('nv12_diagnostics').select('kind,component,created_at').order('created_at',{ascending:false}).limit(50)),checked(sb.from('nv12_audit').select('actor,action,detail,created_at').order('created_at',{ascending:false}).limit(20))]);return reply(200,{products,inbox,diagnostics,audit});}
  if(body.action==='propose_command'||body.action==='propose_price'){
   const cmd=parseCommand(body.question);
   if(!cmd)return reply(200,{question:commandGuidance(body.question)});
   const p=proposal(cmd,await commandCatalog(sb),typeof body.selected_id==='string'?body.selected_id:null);
   if(cmd.kind==='stock'&&p.draft){
    const result=await checked(sb.rpc('nv131_stock_balance',{p_product:p.draft.product_id}));
    const physical=Number(result?.physical),committed=Number(result?.committed);
    if(result?.valid!==true||result.physical==null||result.committed==null||!Number.isSafeInteger(physical)||!Number.isSafeInteger(committed)||committed<0||committed>1000000000||physical!==p.draft.before)
     return reply(200,{question:'No pude verificar el saldo actual y sus faltantes. No se modificó nada. Vuelve a preparar la orden.'});
    Object.assign(p.draft,{committed,available_before:physical-committed,available_after:p.draft.after-committed});
   }
   if(p.draft)Object.assign(p.draft,await signApproval(env('NV1322_APPROVAL_SECRET')||env('SUPABASE_SERVICE_ROLE_KEY'),actor,p.draft));
   return reply(200,{...p,can_apply:writesEnabled()||(pilot&&p.draft?.kind==='stock'&&testSkus.has(p.draft.sku))});
  }
  if(body.action==='apply_command'||body.action==='set_public_price'){
   const kind=body.action==='set_public_price'?'price':body.kind;
   const before=body.action==='set_public_price'?body.expected_price:body.before;
   const after=body.action==='set_public_price'?body.new_price:body.after;

   if(body.confirmed!==true||!uuid(body.request_id)||typeof body.product_id!=='string'||!['price','stock'].includes(kind)||typeof before!=='number'||typeof after!=='number'||!Number.isFinite(before)||!Number.isFinite(after)||before<0||after<=0)return reply(400,{error:'Operación no habilitada o inválida'});
   if(kind==='stock'&&(!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||!Number.isSafeInteger(body.delta)||body.delta<=0||after-before!==body.delta))return reply(400,{error:'Ingreso de stock inválido'});
   if(!writesEnabled()){
     if(!pilot||kind!=='stock')return reply(400,{code:'WRITES_DISABLED',error:'Los cambios por asistente están en pausa.'});
     const product=await checked(sb.from('products').select('sku').eq('id',body.product_id).eq('status','active').maybeSingle());
     if(!testSkus.has(product?.sku))return reply(403,{code:'WRITES_DISABLED',error:'Solo se puede ajustar stock de los dos productos de prueba.'});
   }
   if(kind==='stock'&&(!Number.isSafeInteger(body.committed)||body.committed<0||body.committed>1000000000))return reply(409,{error:'Vuelve a preparar la orden para verificar el saldo actual.'});
   if(!await verifyApproval(env('NV1322_APPROVAL_SECRET')||env('SUPABASE_SERVICE_ROLE_KEY'),actor,{...body,kind,before,after}))return reply(409,{code:'APPROVAL_INVALID',error:'La aprobación no coincide o venció. Consulta el estado y prepara una orden nueva.'});
   const {data,error}=kind==='stock'
    ?await sb.rpc('nv131_apply_stock_balance',{p_actor:actor,p_request:body.request_id,p_product:body.product_id,p_before:before,p_after:after,p_committed:body.committed})
    :await sb.rpc('nv12_apply_command',{p_actor:actor,p_request:body.request_id,p_product:body.product_id,p_kind:kind,p_expected:before,p_after:after});
   if(error){if(['P0001','55P03','40001','40P01'].includes(error.code))return reply(409,{error:'El valor cambió, el producto no está disponible o la solicitud no coincide. Consulta el estado antes de generar otra orden.'});throw Error('DB_ERROR');}
   return reply(200,{result:data});
  }
  if(body.action==='command_status'&&uuid(body.request_id)){
   const row=await checked(sb.from('nv12_audit').select('detail,action').eq('actor',actor).eq('request_id',body.request_id).maybeSingle());return reply(200,{result:row?.detail||null});
  }
  if(body.action==='review_inbox'&&enabled('NV12_WRITES_ENABLED')&&uuid(body.id)){const rows=await checked(sb.from('nv12_inbox').update({status:'reviewed'}).eq('id',body.id).eq('status','pending').select('id'));return reply(200,{reviewed:rows.length===1});}
  if(body.action==='reply_whatsapp'&&enabled('NV12_WRITES_ENABLED')&&enabled('NV12_WHATSAPP_ENABLED')&&uuid(body.id)&&typeof body.text==='string'&&body.text.trim()&&body.text.length<=1000){const msg=await checked(sb.from('nv12_inbox').select('data,created_at').eq('id',body.id).eq('channel','whatsapp').maybeSingle());const ts=Number(msg?.data?.timestamp)*1000;if(!msg||!Number.isFinite(ts)||ts>Date.now()||Date.now()-ts>=86400000||!env('META_ACCESS_TOKEN')||!/^v\d+\.\d+$/.test(env('META_GRAPH_VERSION'))||!/^\d+$/.test(env('META_PHONE_NUMBER_ID')))return reply(400,{error:'Fuera de ventana de respuesta o configuración incompleta'});const r=await fetch('https://graph.facebook.com/'+env('META_GRAPH_VERSION')+'/'+env('META_PHONE_NUMBER_ID')+'/messages',{method:'POST',headers:{Authorization:'Bearer '+env('META_ACCESS_TOKEN'),'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:msg.data.from,type:'text',text:{body:body.text}}),signal:AbortSignal.timeout(10000)});return reply(r.ok?200:502,{sent:r.ok});}
  return reply(400,{error:'Acción no permitida'});
 }
 if(route==='diagnostics'){if(!['js_error','unhandled_rejection'].includes(body.kind)||!['app','sales','products','clients','unknown'].includes(body.component))return reply(400,{error:'Evento inválido'});await checked(sb.from('nv12_diagnostics').insert({actor,kind:body.kind,component:body.component}));return reply(200,{ok:true});}
 return reply(404,{error:'Ruta no encontrada'});
 }catch(e){console.error('nv-agent:',e.message==='AI_NOT_CONFIGURED'?'AI_NOT_CONFIGURED':'operation_failed');return reply(503,{error:'Operación no disponible; comprueba configuración o vuelve a consultar'});}
});

