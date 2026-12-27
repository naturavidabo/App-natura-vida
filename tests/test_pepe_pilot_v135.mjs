import assert from 'node:assert/strict';
import {pepeAccess,geminiOwnerAllowed} from '../supabase/functions/_shared/pepe-access.mjs';
import {createPepePilotHandler} from '../supabase/functions/nv-pepe-pilot/handler.mjs';
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',C='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const env={SUPABASE_URL:'https://test.invalid',SUPABASE_ANON_KEY:'public-fixture',NV_PEPE_PILOT_ENABLED:'true',NV_PEPE_PILOT_USER_IDS:A,NV_PEPE_PILOT_ALLOWED_ORIGINS:'https://preview.invalid',NV_PEPE_GEMINI_OWNER_ID:C};
const lookup=k=>env[k]||'';
const profile={id:A,role:'representante',commercial_role:'regional_advanced',status:'activo'};
assert.equal(pepeAccess(A,profile,lookup).scope,'own');
assert.equal(pepeAccess(B,{...profile,id:B},lookup).allowed,false);
assert.equal(pepeAccess(A,{...profile,status:'pendiente'},lookup).allowed,false);
assert.equal(pepeAccess(A,{...profile,commercial_role:'commercial_representative'},lookup).allowed,false);
assert.equal(pepeAccess(A,{...profile,role:'administrador'},lookup).allowed,false);
assert.equal(pepeAccess(A,{...profile,id:B},lookup).allowed,false);
assert.equal(pepeAccess(A,profile,lookup).gemini,false);
assert.equal(geminiOwnerAllowed(C,C),true);assert.equal(geminiOwnerAllowed(A,C),false);assert.equal(geminiOwnerAllowed(C,''),false);
assert.equal(pepeAccess(C,{id:C,commercial_role:'central_admin',role:'administrador',status:'activo'},lookup).gemini,true);
let role='regional_advanced',status='activo',foreignLeak=false,failCount=false,revoked=false,profileReads=0,queries=[];
const now=()=>new Date('2026-12-26T15:00:00Z');
const data={
 representative_stock:[{product_id:'p1',representative_user_id:A,stock:4},{product_id:'p2',representative_user_id:A,stock:3},{product_id:'p3',representative_user_id:B,stock:999}],
 products:[{id:'p1',name:'Aceite 500 ml',status:'active',stock:1000000},{id:'p2',name:'Crema',status:'active'},{id:'p3',name:'Nunca mostrar',status:'active'}],
 sales:[{id:'s1',seller_user_id:A,total:'25.50',created_at:'2026-12-26T12:00:00Z'},{id:'s2',seller_user_id:A,total:400,voided:true,created_at:'2026-12-26T13:00:00Z'},{id:'s3',seller_user_id:B,total:999999,created_at:'2026-12-26T13:00:00Z'},{id:'s4',seller_user_id:A,total:99,created_at:'2026-12-25T11:00:00Z'}],
 clients:[{id:'c1',owner_user_id:A},{id:'c2',owner_user_id:A,status:'deleted'},{id:'c3',owner_user_id:B}]
};
function createClient(url,key,opts){
 assert.equal(key,'public-fixture');const token=opts.global.headers.Authorization.slice(7);
 return {auth:{getUser:async()=>({data:{user:token==='bad'?null:{id:token}}})},from(table){
  let filters=[],cols='';
  const q={select(c){cols=c;return q},eq(k,v){filters.push(r=>r[k]===v);return q},gte(k,v){filters.push(r=>r[k]>=v);return q},lt(k,v){filters.push(r=>r[k]<v);return q},in(k,v){filters.push(r=>v.includes(r[k]));return q},order(){return q},maybeSingle(){profileReads++;return Promise.resolve({data:{id:token,role:role==='central_admin'?'administrador':'representante',commercial_role:role,status:revoked&&profileReads%2===0?'bloqueado':status}})},range(a,b){const all=rows();return Promise.resolve({data:all.slice(a,b+1),count:failCount?null:all.length});},then(resolve){return Promise.resolve({data:rows()}).then(resolve)}};
  function rows(){queries.push({table,cols});if(table==='products')assert.equal(cols,'id,name,status');return data[table].filter(r=>foreignLeak&&table==='representative_stock'||filters.every(f=>f(r)));}
  return q;
 }};
}
const handler=createPepePilotHandler({env:lookup,createClient,now});
async function ask(body,{actor=A,origin='https://preview.invalid',method='POST'}={}){
 const req=new Request('https://test.invalid',{method,headers:{Origin:origin,Authorization:'Bearer '+actor},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 const r=await handler(req);return {status:r.status,data:await r.json()};
}
assert.equal((await ask({question:'Mi stock'},{actor:B})).status,403);
assert.equal((await ask({question:'Mi stock'},{actor:'bad'})).status,401);
assert.equal((await ask({question:'Mi stock'},{origin:'https://evil.invalid'})).status,403);
assert.equal((await ask({question:'Mi stock',owner:B})).status,400);
assert.equal((await ask({question:'Mi stock',allow_gemini:true})).status,400);
assert.equal((await ask({question:'Mi stock'},{method:'GET'})).status,405);
let r=await ask({question:'Mi stock'});assert.equal(r.status,200);assert.equal(r.data.total_units,7);assert.doesNotMatch(JSON.stringify(r.data),/999|Nunca mostrar|1000000/);
r=await ask({question:'Cuántos aceites de 500 ml tengo'});assert.equal(r.data.total_units,4);assert.doesNotMatch(JSON.stringify(r.data),/Nunca mostrar|1000000|Crema/);
r=await ask({question:'Cuántos aceites de quinientos mililitros tengo'});assert.equal(r.data.total_units,4);
r=await ask({question:'Mi stock de aceite 1 litro'});assert.equal(r.data.total_units,0);
r=await ask({question:'Mi stock de otro representante'});assert.equal(r.data.intent,'unsupported');
r=await ask({question:'Cuánto vendí hoy'});assert.equal(r.data.total_bob,25.5);assert.equal(r.data.count,1);
r=await ask({question:'Cuántos clientes tengo'});assert.equal(r.data.count,1);
let n=queries.length;r=await ask({question:'Cambia stock en 10'});assert.equal(r.data.intent,'unsupported');assert.equal(queries.length,n);
foreignLeak=true;assert.equal((await ask({question:'Mi stock'})).status,503);foreignLeak=false;
failCount=true;assert.equal((await ask({question:'Mi stock'})).status,503);failCount=false;
role='central_admin';assert.equal((await ask({question:'Mi stock'})).status,403);role='regional_advanced';
status='bloqueado';assert.equal((await ask({question:'Mi stock'})).status,403);status='activo';
revoked=true;profileReads=0;assert.equal((await ask({question:'Mi stock'})).status,403);revoked=false;
env.NV_PEPE_PILOT_ENABLED='false';assert.equal((await ask({question:'Mi stock'})).status,503);
console.log('Pepe V13.5: autorización por identidad y rol, consultas propias, rechazo de fuga, revocación, datos incompletos, Gemini reservado y piloto apagado.');
