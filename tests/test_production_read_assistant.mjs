import assert from 'node:assert/strict';
import {createReadAssistantHandler} from '../supabase/functions/nv-read-assistant/handler.mjs';
const origin='https://preview.invalid', tables={
 clients:[{id:'1',name:'María Uno',city:'La Paz'},{id:'2',name:'Maria Dos',city:'Santa Cruz'}],
 sales:[{id:'3',total:'100.00',paid:25,payment_status:'partial',number:'NV-003'}],
 app_records:[{id:'4',payload:{saleId:'3',amount:15}}],
};
const settings={NV_READ_ENABLED:'true',NV_READ_ALLOWED_ORIGINS:origin,SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'public-only'};
let role='central_admin',status='activo',tokenValid=true,reads=[],keys=[];
const handler=createReadAssistantHandler({env:k=>{keys.push(k);return settings[k];},createClient:(url,key,opts)=>{
 assert.equal(key,'public-only');assert.equal(opts.global.headers.Authorization,'Bearer test');
 return {auth:{getUser:async()=>tokenValid?{data:{user:{id:'test'}}}:{error:true}},from(table){
  reads.push(table);
  const q={select(){return q},eq(){return q},order(){return q},gte(){return q},lt(){return q},maybeSingle(){return Promise.resolve({data:{id:'test',role:'administrador',commercial_role:role,status}});},range(){return Promise.resolve({data:tables[table],count:tables[table].length});}};
  return q;
 }};
}});
async function send(question,{body,from=origin,method='POST',auth=true}={}){
 const headers={Origin:from};if(auth)headers.Authorization='Bearer test';
 const response=await handler(new Request('https://fixture.invalid/nv-read-assistant',{method,headers,...(method==='POST'?{body:JSON.stringify(body||{question})}:{})}));
 return {code:response.status,headers:response.headers,body:response.status===204?null:await response.json()};
}
assert.equal((await send(null,{method:'OPTIONS'})).code,204);
assert.equal((await send('Clientes',{from:'https://else.invalid'})).code,403);
assert.equal((await send('Clientes',{auth:false})).code,401);
assert.equal((await send(null,{method:'GET'})).code,405);
assert.equal((await send(null,{body:{action:'apply',confirmed:true}})).code,400);
assert.equal((await send('x'.repeat(3000))).code,413);
assert.equal(reads.length,0);
tokenValid=false;assert.equal((await send('Clientes con María')).code,401);tokenValid=true;
status='bloqueado';assert.equal((await send('Clientes con María')).code,403);status='activo';
role='field_seller';assert.equal((await send('Clientes con María')).code,403);role='central_admin';
assert.ok(reads.every(t=>t==='profiles'));
const clients=await send('Clientes con María');
assert.equal(clients.body.count,2);assert.equal(clients.body.source,'supabase');assert.equal(clients.headers.get('cache-control'),'no-store');
assert.equal((await send('Cuánto falta cobrar')).body.pending_bob,60);
assert.equal((await send('Ventas de hoy')).body.total_bob,100);
reads=[];
assert.equal((await send('Agrega tres al stock')).body.intent,'unsupported');
assert.equal((await send('Pedidos pendientes')).body.intent,'unsupported');
assert.equal((await send('Stock bajo')).body.intent,'unsupported');
assert.ok(reads.every(t=>t==='profiles'));
settings.NV_READ_ENABLED='false';assert.equal((await send('Clientes con María')).code,503);
assert.ok(!keys.some(k=>/SERVICE|GEMINI|SECRET/.test(k)));
console.log('Candidata: JWT, origen, perfil activo, solo SELECT, límites, permisos y apagado.');
