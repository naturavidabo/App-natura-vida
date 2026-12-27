import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {answerBusinessQuery,parseBusinessQuery} from '../supabase/functions/nv-agent/business-query.mjs';
import {commandGuidance,parseCommand,proposal} from '../supabase/functions/nv-agent/commands.mjs';
import * as core from '../supabase/functions/nv-agent/core.mjs';
import * as natural from '../supabase/functions/nv-agent/natural-read.mjs';
let handler, calls=[], writeCount=0, scopedCount=0, badRead=false, geminiCalls=0, geminiQuota=true;
const env={SUPABASE_URL:'https://test.invalid',SUPABASE_ANON_KEY:'test-public',SUPABASE_SERVICE_ROLE_KEY:'test-service',NV12_ENABLED:'true',NV12_ALLOWED_ORIGINS:'https://preview.invalid',NV12_WRITES_ENABLED:'true'};
const tables={
 products:[{id:'p100',name:'Aceite de coco 100 ml',sku:'PRUEBA-100',stock:0,status:'active'}],
 sales:[{id:'s1',total:'52.50',voided:false,payment_status:'paid'},{id:'s2',total:'130',voided:true},{id:'s3',total:'900',deleted:1234}],
 nvwh_orders:[{id:'o1',status:'pending'},{id:'o2',status:'pending'}],
 app_records:[{threshold:'5'}],
};
function readonly(table) {
 calls.push(table);let from=0,to=199;
 const q={select(){return q},eq(){return q},gte(){return q},lt(){return q},order(){return q},limit(){return q},range(a,b){from=a;to=b;return q;},maybeSingle(){return Promise.resolve({data:tables[table][0],error:null});},then(resolve){const all=tables[table];return Promise.resolve({data:all.slice(from,to+1),count:badRead?null:all.length,error:null}).then(resolve);}};
 return q;
}
function createClient(_url,key,opts) {
 if(key==='test-public'){
  scopedCount++;
  assert.equal(opts.global.headers.Authorization,'Bearer 12345678-1234-4123-8123-123456789abc');
  return {from:readonly,rpc:async name=>{assert.equal(name,'nv131_inventory_balance');return {data:{p100:-4}};}};
 }
 assert.equal(key,'test-service');
 return {auth:{getUser:async token=>({data:{user:token==='bad'?null:{id:token}}})},from(table){assert.equal(table,'profiles');const q={select(){return q},eq(_k,id){q.id=id;return q;},maybeSingle(){return Promise.resolve({data:{id:q.id,commercial_role:q.id==='12345678-1234-4123-8123-123456789abc'?'central_admin':'field_seller',role:q.id==='12345678-1234-4123-8123-123456789abc'?'administrador':'representante',status:'activo'}});}};return q;},rpc(name){if(name==='nv1322_take_gemini_quota')return Promise.resolve({data:geminiQuota});if(name!=='nv12_take_quota')writeCount++;return Promise.resolve({data:true});}};
}
const file=fs.readFileSync(new URL('../supabase/functions/nv-agent/index.ts',import.meta.url),'utf8').replace(/^import .*;\s*$/gm,'');
vm.runInNewContext(file,{...core,...natural,parseCommand,proposal,commandGuidance,answerBusinessQuery,parseBusinessQuery,createClient,Response,Request,URL,TextDecoder,Uint8Array,TextEncoder,crypto,console,fetch:async(url,opts)=>{geminiCalls++;assert.equal(JSON.parse(opts.body).contents[0].parts[0].text,'como esta la facturacion de la empresa hoy');return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"intent":"today"}'}]}}]})};},Deno:{env:{get:key=>env[key]},serve:f=>{handler=f;}}});
const ask=async(question,{actor='12345678-1234-4123-8123-123456789abc',origin='https://preview.invalid',allow_gemini=false}={})=>{
 const r=await handler(new Request('https://test.invalid/functions/v1/nv-agent/admin',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+actor},body:JSON.stringify({action:'business_query',question,allow_gemini})}));
 return {s:r.status,data:await r.json()};
};
assert.equal((await ask('Stock de PRUEBA-100',{actor:'seller'})).s,403);
assert.equal((await ask('Stock de PRUEBA-100',{origin:'https://other.invalid'})).s,403);
assert.equal(scopedCount,0);
const product=await ask('Stock de PRUEBA-100');
assert.equal(product.data.stock,-4);assert.equal(product.data.source,'supabase');assert.match(product.data.checked_at,/Z$/);
assert.equal((await ask('¿Cuánto vendimos hoy?')).data.total_bob,52.5);
assert.equal((await ask('Pepe, ¿cuánto hemos vendido hoy?')).data.total_bob,52.5);
const multiple=await ask('Pepe, ¿cuánto hemos vendido hoy?; qué productos tienen poco stock');assert.equal(multiple.data.intent,'multi_read');assert.equal(multiple.data.sections[0].total_bob,52.5);assert.equal(multiple.data.sections[1].count,1);
assert.equal((await ask('¿Cuántos pedidos por entregar hay?')).data.count,2);
assert.equal((await ask('Stock bajo')).data.count,1);
badRead=true;
assert.equal((await ask('Stock de PRUEBA-100')).data.source,null);
const before=calls.length;
assert.equal((await ask('Aumenta 30 frascos de 100 ml')).data.intent,'unsupported');
assert.equal(calls.length,before);assert.equal(writeCount,0);
console.log('Consultas Edge: sesión y origen, lector con JWT y RLS, lectura confirmada, fallo sin cero ficticio y ninguna escritura.');

badRead=false;
env.NV1322_GEMINI_ENABLED='true';env.NV_PEPE_GEMINI_OWNER_ID='12345678-1234-4123-8123-123456789abc';env.GEMINI_API_KEY='fixture-not-a-key';env.GEMINI_MODEL='gemini-3.1-flash-lite';
const freeForm='como esta la facturacion de la empresa hoy';
assert.equal((await ask(freeForm)).data.intent,'unsupported');assert.equal(geminiCalls,0);
delete env.NV_PEPE_GEMINI_OWNER_ID;assert.equal((await ask(freeForm,{allow_gemini:true})).data.intent,'unsupported');assert.equal(geminiCalls,0);env.NV_PEPE_GEMINI_OWNER_ID='12345678-1234-4123-8123-123456789abc';
const hybrid=await ask(freeForm,{allow_gemini:true});assert.equal(hybrid.data.interpreter,'gemini');assert.equal(hybrid.data.total_bob,52.5);assert.equal(geminiCalls,1);
assert.equal((await ask('facturacion de Juan Perez hoy',{allow_gemini:true})).data.interpreter,'local');assert.equal(geminiCalls,1);
const probe=async(actor='12345678-1234-4123-8123-123456789abc',allow_gemini=true)=>{const r=await handler(new Request('https://test.invalid/functions/v1/nv-agent/admin',{method:'POST',headers:{Origin:'https://preview.invalid',Authorization:'Bearer '+actor},body:JSON.stringify({action:'agent_probe',allow_gemini})}));return {s:r.status,data:await r.json()};};
assert.equal((await probe('seller')).s,403);
assert.equal((await probe('12345678-1234-4123-8123-123456789abc',false)).data.gemini,'not_authorized');
assert.equal(geminiCalls,1);
assert.equal((await probe()).data.gemini,'verified');assert.equal(geminiCalls,2);
geminiQuota=false;assert.equal((await probe()).data.gemini,'quota_or_unavailable');assert.equal(geminiCalls,2);assert.equal((await ask(freeForm,{allow_gemini:true})).data.intent,'unsupported');assert.equal(geminiCalls,2);assert.equal(writeCount,0);
delete env.NV12_ENABLED;delete env.NV12_ALLOWED_ORIGINS;assert.equal((await ask('Ventas de hoy',{origin:'https://naturavidabo.github.io'})).s,200);assert.equal((await ask('Ventas de hoy',{origin:'https://other.invalid'})).s,403);env.NV12_ENABLED='false';assert.equal((await ask('Ventas de hoy',{origin:'https://naturavidabo.github.io'})).s,503);
console.log('Gemini Edge simulado: opción explícita, cuota, privacidad, fallback y origen oficial; ninguna operación comercial.');
