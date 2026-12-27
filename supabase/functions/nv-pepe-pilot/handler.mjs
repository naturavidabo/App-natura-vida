import { pepeAccess } from '../_shared/pepe-access.mjs';
import { boliviaSalesBounds } from '../nv-agent/business-query.mjs';
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
// Own-stock filters never select external catalog rows or central stock.
function ownFilter(question){
 const q=norm(question).replace(/^[¿¡]+|[?.!]+$/g,'').replace(/^(?:pepe[, ]+|por favor[, ]+)/,'').replace(/^¿/,'');
 const m=q.match(/^(?:mi stock de (.+)|cuant[oa]s? (.+?) (?:tengo|me quedan|me quedan disponibles)(?: en mi stock)?|cuantas unidades tengo de (.+))$/);
 const raw=m?.slice(1).find(Boolean);
 if(!raw||raw.length>90||!/^[a-z0-9 .()/-]+$/.test(raw)||/\b(?:no|sin|excepto|menos|y|o|clientes?|ventas?|pedidos?|precio|costo|central|representantes?|otro|otra|ayer|hoy|semana|mes|cambia|agrega|descuenta|transfiere|registra|elimina)\b/.test(raw))return null;
 const wanted=ownTokens(raw);return wanted.length&&wanted.some(t=>/^[a-z]{3,}$/.test(t)&&t!=='ml')?wanted:null;
}
function ownTokens(s){
 return norm(s).replace(/\b(quinientos|mil|doscientos|cien)\s*(?:ml|mililitros?)\b/g,(_,n)=>({quinientos:500,mil:1000,doscientos:200,cien:100}[n])+' ml').replace(/\bmedio litro\b/g,'500 ml').replace(/\b(?:un|uno) litro\b/g,'1000 ml').replace(/(\d+)\s*(?:mililitros?|ml)\b/g,'$1 ml').replace(/\b(\d+)\s*(?:litros?|l)\b/g,(_,n)=>String(Number(n)*1000)+' ml').match(/[a-z0-9]+/g)?.filter(t=>!['de','del','la','el','los','las','unidades','unidad','frasco','frascos'].includes(t)).map(t=>({aceites:'aceite',cremas:'crema',jabones:'jabon',geles:'gel',gotas:'gota'}[t]||t))||[];
}
function ownMatches(name,wanted){if(!wanted)return true;const n=ownTokens(name),pairs=t=>t.map((x,i)=>/^\d+$/.test(x)&&t[i+1]==='ml'?x+' ml':null).filter(Boolean);return wanted.every(t=>n.includes(t))&&pairs(wanted).every(x=>pairs(n).includes(x));}
function parse(question){
 const q=norm(question).replace(/^[¿¡]+|[?.!]+$/g,'').replace(/^(?:pepe[, ]+|por favor[, ]+)/,'').replace(/^¿/,'');
 if(!q||q.length>200)return null;
 if(/^(?:mis existencias|mi stock|mi inventario|cuantas unidades tengo en (?:mi )?(?:stock|inventario)|cuantos productos tengo(?: en stock)?|que productos tengo disponibles)$/.test(q))return 'own_stock';
 if(/^(?:mis ventas de hoy|cuanto vendi hoy|cuantas ventas hice hoy|cuantas ventas tengo hoy|cuanto he vendido hoy|cuanto vendi el dia de hoy)$/.test(q))return 'own_sales_today';
 if(/^(?:mis clientes|cuantos clientes tengo(?: registrados)?|numero de mis clientes|total de mis clientes)$/.test(q))return 'own_client_count';
 return null;
}
async function readBody(req){
 const reader=req.body?.getReader();if(!reader)throw Error('invalid');
 let size=0,raw='';const decoder=new TextDecoder('utf-8',{fatal:true});
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){void reader.cancel().catch(()=>{});throw Error('large');}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}finally{reader.releaseLock();}
}
async function pages(reader,table,columns,order,filter){
 let expected=null;const rows=[];
 for(let from=0;from<5000;from+=200){
  const {data,error,count}=await filter(reader.from(table).select(columns,{count:'exact'})).order(order).range(from,from+199);
  if(error||!Array.isArray(data)||!Number.isSafeInteger(count)||count<0||(expected!==null&&count!==expected))throw Error('read_failed');
  expected=count;rows.push(...data);
  if(rows.length===expected)return rows;
  if(rows.length>expected||data.length!==200)throw Error('read_failed');
 }
 throw Error('read_limit');
}
const quantity=v=>((typeof v==='number'||typeof v==='string'&&/^-?\d+$/.test(v))&&Number.isSafeInteger(Number(v)))?Number(v):null;
const cents=v=>{if(typeof v!=='number'&&!(typeof v==='string'&&/^\d+(?:\.\d{1,2})?$/.test(v)))return null;const n=Number(v),c=Math.round(n*100);return n>=0&&Number.isSafeInteger(c)&&Math.abs(n*100-c)<0.00001?c:null;};
const verifyRows=(rows,key,scope,id)=>{if(new Set(rows.map(r=>r?.[key])).size!==rows.length||rows.some(r=>typeof r?.[key]!=='string'||!r[key]||r[scope]!==id))throw Error('scope');};
const inactive=r=>r.deleted!=null&&r.deleted!==false&&r.deleted!==0&&r.deleted!=='0'&&r.deleted!==''||['archived','deleted'].includes(r.status);
export function createPepePilotHandler({env,createClient,now=()=>new Date()}){
 return async req=>{
  const origin=req.headers.get('Origin')||'', allowed=origin&&String(env('NV_PEPE_PILOT_ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim()).includes(origin);
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
  if(allowed)headers['Access-Control-Allow-Origin']=origin;
  const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
  if(!allowed)return reply(403,{error:'Origen no autorizado.'});
  if(env('NV_PEPE_PILOT_ENABLED')!=='true')return reply(503,{error:'Piloto en pausa.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'}});
  if(req.method!=='POST')return reply(405,{error:'Método no permitido.'});
  const token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  if(!token)return reply(401,{error:'Sesión requerida.'});
  let body;try{body=await readBody(req);}catch(e){return reply(e.message==='large'?413:400,{error:'Consulta inválida.'});}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||typeof body.question!=='string'||body.question.trim().length<2||body.question.length>200)return reply(400,{error:'Consulta inválida.'});
  try{
   const url=env('SUPABASE_URL'),key=env('SUPABASE_ANON_KEY')||env('SUPABASE_PUBLISHABLE_KEY');
   if(!url||!key)return reply(503,{error:'Lector no configurado.'});
   const reader=createClient(url,key,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error}=await reader.auth.getUser(token), actor=data?.user?.id;
   if(error||!actor)return reply(401,{error:'Sesión no válida.'});
   const profile=async()=>{const r=await reader.from('profiles').select('id,role,commercial_role,status').eq('id',actor).maybeSingle();if(r.error)throw Error('profile');return r.data;};
   const policy=pepeAccess(actor,await profile(),env);
   if(!policy.allowed||policy.scope!=='own')return reply(403,{error:'Piloto no habilitado para esta cuenta.'});
   const baseIntent=parse(body.question),stockFilter=baseIntent?null:ownFilter(body.question);
   const intent=baseIntent||(stockFilter?'own_stock':null);
   if(!policy.capabilities.includes(intent))return reply(200,{intent:'unsupported',source:null,answer:'Este piloto consulta tu propio stock, tus ventas de hoy y el total de tus clientes. No ejecuta cambios.'});
   const checkedAt=now();let result;
   if(intent==='own_stock'){
    const stock=await pages(reader,'representative_stock','product_id,representative_user_id,stock','product_id',q=>q.eq('representative_user_id',actor));
    verifyRows(stock,'product_id','representative_user_id',actor);
    // Catalog lookup limited to IDs already verified as belonging to this actor. Never select central stock/cost.
    const byId=new Map();
    for(let i=0;i<stock.length;i+=50){
     const ids=stock.slice(i,i+50).map(r=>r.product_id);
     const {data,error}=await reader.from('products').select('id,name,status').in('id',ids);
     if(error||!Array.isArray(data)||data.some(r=>!ids.includes(r.id)||byId.has(r.id)||typeof r.name!=='string'||!r.name||typeof r.status!=='string'||!r.status))throw Error('catalog');
     for(const row of data)byId.set(row.id,row);
    }
    if(stock.some(r=>!byId.has(r.product_id)||quantity(r.stock)===null||quantity(r.stock)<0))throw Error('stock_unknown');
    const active=stock.filter(r=>byId.get(r.product_id).status==='active');
    const rows=active.filter(r=>ownMatches(byId.get(r.product_id).name,stockFilter)).map(r=>({name:byId.get(r.product_id).name,stock:quantity(r.stock)}));
    const total=rows.reduce((sum,r)=>sum+r.stock,0);
    if(!Number.isSafeInteger(total))throw Error('overflow');
    const available=rows.filter(r=>r.stock>0), omitted=stock.length-active.length;
    result={answer:(stockFilter?'En las presentaciones coincidentes, tienes ':'Tienes ')+total+' unidades registradas en '+available.length+' productos activos con saldo positivo de tu stock propio.'+(omitted?' Se excluyen '+omitted+' registros de productos inactivos.':''),rows:available.slice(0,30),count:available.length,total_units:total};
   }else if(intent==='own_sales_today'){
    const {from,to}=boliviaSalesBounds(checkedAt,'today');
    const rows=await pages(reader,'sales','id,seller_user_id,total,voided:payload->voided,deleted:payload->deletedAt,payment_status:payload->>paymentStatus,created_at','id',q=>q.eq('seller_user_id',actor).gte('created_at',from).lt('created_at',to));
    verifyRows(rows,'id','seller_user_id',actor);
    if(rows.some(r=>!Number.isFinite(Date.parse(r.created_at))||Date.parse(r.created_at)<Date.parse(from)||Date.parse(r.created_at)>=Date.parse(to)))throw Error('date');
    const valid=rows.filter(r=>!inactive(r)&&r.voided!==true&&r.voided!=='true'&&r.payment_status!=='voided');
    const amounts=valid.map(r=>cents(r.total));if(amounts.some(n=>n===null))throw Error('amount');
    const total=amounts.reduce((a,b)=>a+b,0);if(!Number.isSafeInteger(total))throw Error('overflow');
    result={answer:'Hoy registraste '+valid.length+' ventas por Bs '+(total/100).toFixed(2)+'. No representa necesariamente dinero cobrado.',count:valid.length,total_bob:total/100};
   }else{
    const rows=await pages(reader,'clients','id,owner_user_id,deleted:payload->deletedAt,status:payload->>status','id',q=>q.eq('owner_user_id',actor));
    verifyRows(rows,'id','owner_user_id',actor);const count=rows.filter(r=>!inactive(r)).length;
    result={answer:'Tienes '+count+' clientes propios registrados activos.',count};
   }
   // Recheck the live profile after reads; no data if account was revoked mid-request.
   const again=pepeAccess(actor,await profile(),env);
   if(again.scope!=='own'||!again.capabilities.includes(intent))return reply(403,{error:'Acceso revocado.'});
   return reply(200,{...result,intent,source:'supabase',scope:'own',checked_at:checkedAt.toISOString()});
  }catch{return reply(503,{error:'No pude verificar tu información. No se muestran estimaciones.'});}
 };
}
