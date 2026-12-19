import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {answerBusinessQuery,parseBusinessQuery} from '../supabase/functions/nv-agent/business-query.mjs';
import {commandGuidance,parseCommand,proposal} from '../supabase/functions/nv-agent/commands.mjs';
import * as core from '../supabase/functions/nv-agent/core.mjs';
let handler, calls=[], writeCount=0, scopedCount=0, badRead=false;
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
  assert.equal(opts.global.headers.Authorization,'Bearer admin');
  return {from:readonly,rpc:async name=>{assert.equal(name,'nv131_inventory_balance');return {data:{p100:-4}};}};
 }
 assert.equal(key,'test-service');
 return {auth:{getUser:async token=>({data:{user:token==='bad'?null:{id:token}}})},from(table){assert.equal(table,'profiles');const q={select(){return q},eq(_k,id){q.id=id;return q;},maybeSingle(){return Promise.resolve({data:{id:q.id,commercial_role:q.id==='admin'?'central_admin':'field_seller',role:q.id==='admin'?'administrador':'representante',status:'activo'}});}};return q;},rpc(name){if(name!=='nv12_take_quota')writeCount++;return Promise.resolve({data:true});}};
}
const file=fs.readFileSync(new URL('../supabase/functions/nv-agent/index.ts',import.meta.url),'utf8').replace(/^import .*;\s*$/gm,'');
vm.runInNewContext(file,{...core,parseCommand,proposal,commandGuidance,answerBusinessQuery,parseBusinessQuery,createClient,Response,Request,URL,TextDecoder,Uint8Array,TextEncoder,crypto,console,Deno:{env:{get:key=>env[key]},serve:f=>{handler=f;}}});
const ask=async(question,{actor='admin',origin='https://preview.invalid'}={})=>{
 const r=await handler(new Request('https://test.invalid/functions/v1/nv-agent/admin',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+actor},body:JSON.stringify({action:'business_query',question})}));
 return {s:r.status,data:await r.json()};
};
assert.equal((await ask('Stock de PRUEBA-100',{actor:'seller'})).s,403);
assert.equal((await ask('Stock de PRUEBA-100',{origin:'https://other.invalid'})).s,403);
assert.equal(scopedCount,0);
const product=await ask('Stock de PRUEBA-100');
assert.equal(product.data.stock,-4);assert.equal(product.data.source,'supabase');assert.match(product.data.checked_at,/Z$/);
assert.equal((await ask('¿Cuánto vendimos hoy?')).data.total_bob,52.5);
assert.equal((await ask('¿Cuántos pedidos por entregar hay?')).data.count,2);
assert.equal((await ask('Stock bajo')).data.count,1);
badRead=true;
assert.equal((await ask('Stock de PRUEBA-100')).data.source,null);
const before=calls.length;
assert.equal((await ask('Aumenta 30 frascos de 100 ml')).data.intent,'unsupported');
assert.equal(calls.length,before);assert.equal(writeCount,0);
console.log('Consultas Edge: sesión y origen, lector con JWT y RLS, lectura confirmada, fallo sin cero ficticio y ninguna escritura.');
