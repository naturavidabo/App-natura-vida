// Independent of nv-agent, its service key, inventory writes and candidate migrations.
import { answerBusinessQuery, parseBusinessQuery } from './business-query.mjs';
import { readAssistantAdapter } from './reader.mjs';

const allowedIntents=new Set(['client_search','sales_today','receivables_open']);
async function smallBody(request){
 const stream=request.body?.getReader();if(!stream)throw Error('invalid');
 const decoder=new TextDecoder('utf-8',{fatal:true}); let raw='',bytes=0;
 try{
  for(;;){const {done,value}=await stream.read();if(done)break;bytes+=value.byteLength;if(bytes>2048){void stream.cancel().catch(()=>{});throw Error('size');}raw+=decoder.decode(value,{stream:true});}
  return JSON.parse(raw+decoder.decode());
 }finally{stream.releaseLock();}
}
export function createReadAssistantHandler({env,createClient}){
 return async function handle(req){
  const origin=req.headers.get('Origin')||'';
  const permitted=!!origin&&String(env('NV_READ_ALLOWED_ORIGINS')||'').split(',').map(s=>s.trim()).includes(origin);
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};
  if(permitted)headers['Access-Control-Allow-Origin']=origin;
  const json=(status,payload)=>new Response(JSON.stringify(payload),{status,headers});
  if(!permitted)return json(403,{error:'Origen no autorizado.'});
  if(env('NV_READ_ENABLED')!=='true')return json(503,{error:'Consultas en pausa.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'}});
  if(req.method!=='POST')return json(405,{error:'Método no permitido.'});
  const token=req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if(!token)return json(401,{error:'Inicia sesión para consultar.'});
  let body;try{body=await smallBody(req);}catch(e){return json(e.message==='size'?413:400,{error:'Consulta inválida.'});}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||typeof body.question!=='string'||body.question.trim().length<2||body.question.length>300)return json(400,{error:'Envía una pregunta de hasta 300 caracteres.'});
  try{
   const url=env('SUPABASE_URL'),key=env('SUPABASE_ANON_KEY');
   if(!url||!key)return json(503,{error:'Lector no disponible.'});
   const reader=createClient(url,key,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}});
   const {data,error}=await reader.auth.getUser(token);
   if(error||!data?.user?.id)return json(401,{error:'Sesión no válida.'});
   const profile=await reader.from('profiles').select('id,role,commercial_role,status').eq('id',data.user.id).maybeSingle();
   if(profile.error||profile.data?.id!==data.user.id||profile.data.role!=='administrador'||profile.data.commercial_role!=='central_admin'||profile.data.status!=='activo')return json(403,{error:'Consulta disponible para administración central.'});
   const question=body.question.trim();
   const combined=question.match(/^¿?\s*(cu[aá]nto (?:vendimos|vend[ií]|se vendi[oó]) (?:hoy|ayer|esta semana|este mes))\s+y\s+(cu[aá]nto (?:me )?(?:falta|queda|hay)(?: por| para)? cobrar)\??$/i);
   if(combined){
    const adapter=readAssistantAdapter(reader);
    const results=await Promise.allSettled(combined.slice(1).map(q=>answerBusinessQuery(q,adapter)));
    const [sales,receivables]=results.map(x=>x.status==='fulfilled'&&x.value.source==='supabase'?x.value:null);
    return json(200,{intent:'sales_and_receivables',source:sales&&receivables?'supabase':null,
      partial:!sales||!receivables,sales,receivables,answer:[
       sales?.answer||'No pude verificar las ventas del periodo.',
       receivables?.answer||'No pude verificar el saldo de ventas por cobrar.'
      ].join(' ')});
   }
   const parsed=parseBusinessQuery(question);
   if(!parsed||(!allowedIntents.has(parsed.intent)&&parsed.intent!=='clarify'))return json(200,{intent:'unsupported',answer:'Este asistente solo consulta clientes, ventas por periodo y saldos de ventas registradas. No registra operaciones.',source:null,checked_at:null});
   return json(200,await answerBusinessQuery(body.question,readAssistantAdapter(reader)));
  }catch{return json(503,{error:'No pude verificar los datos de Natura.'});}
 };
}
