const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
 const {parseCommand,proposal}=await import('../supabase/functions/nv-agent/commands.mjs');
 const core=await import('../supabase/functions/nv-agent/core.mjs');
 const rows=[{id:'a',name:'Aceite de 100 ml',sku:'NV-100',public_price:60,stock:10,status:'active'},{id:'b',name:'Aceite de 100 ml',sku:'NV-B',public_price:70,stock:4,status:'active'},{id:'c',name:'Aceite de 250 ml',sku:'NV-250',public_price:100,stock:5,status:'active'}];
 assert.equal(parseCommand('Cambia el precio público del aceite de 100 ml a Bs 85,50').value,85.5);
 assert.equal(parseCommand('Agrega 12 unidades al stock del aceite de 100 ml').value,12);
 for(const q of ['Agrega -2 unidades al stock del aceite','Agrega 1,5 unidades al stock del aceite','Cambia el precio público del aceite a Bs 0','Cambia el precio público del aceite a Bs 1.999','borra todo'])assert.equal(parseCommand(q),null);
 const c=parseCommand('Agrega 2 unidades al stock del aceite de 100 ml');assert.equal(proposal(c,rows).choices.length,2);assert.equal(proposal(c,rows,'c').draft,undefined);assert.equal(proposal(c,rows,'a').draft.after,12);assert.equal(proposal(parseCommand('Agrega 2 unidades al stock del NV-100'),rows).draft.product_id,'a');assert.equal(proposal(parseCommand('Agrega 2 unidades al stock del aceite 100ml'),rows).draft,undefined);
 // Ejecuta el handler Edge real en VM con adaptador Supabase ficticio. No hay acceso a red externa.
 let handler;const audits=new Map(),moves=[];const env={NV12_ENABLED:'true',NV12_WRITES_ENABLED:'true',NV12_ALLOWED_ORIGINS:'http://localhost'};let rpcCalls=0,external=0;
 const db={auth:{getUser:async token=>({data:{user:token==='bad'?null:{id:token}},error:null})},from(table){let filters={};let start=0,end=199;const q={select(){return q},eq(k,v){filters[k]=v;return q},order(){return q},range(a,b){start=a;end=b;return q},limit(){return q},maybeSingle(){return Promise.resolve({data:table==='profiles'?{id:filters.id,commercial_role:filters.id==='admin'?'central_admin':'field_seller',role:filters.id==='admin'?'administrador':'representante',status:'activo'}:audits.get(filters.actor+':'+filters.request_id)||null,error:null})},then(resolve){return Promise.resolve({data:table==='products'?rows.filter(p=>p.status===filters.status).slice(start,end+1):[],error:null}).then(resolve)}};return q;},async rpc(name,p){if(name==='nv12_take_quota')return {data:true};assert.equal(name,'nv12_apply_command');rpcCalls++;const key=p.p_actor+':'+p.p_request;const prior=audits.get(key);if(prior)return {data:prior.detail};const item=rows.find(x=>x.id===p.p_product);const field=p.p_kind==='price'?'public_price':'stock';if(item[field]!==p.p_expected)return {error:{code:'P0001'}};const result={kind:p.p_kind,product_id:item.id,product_name:item.name,before:p.p_expected,after:p.p_after,request_id:p.p_request,actor:p.p_actor};item[field]=p.p_after;if(p.p_kind==='stock'){result.movement_id=p.p_request;moves.push(result);}audits.set(key,{detail:result});return {data:result}}};
 const src=fs.readFileSync('supabase/functions/nv-agent/index.ts','utf8').replace(/^import .*;\s*$/gm,'');
 vm.runInNewContext(src,{...core,parseCommand,proposal,createClient:()=>db,Deno:{env:{get:k=>env[k]},serve:f=>handler=f},Response,Request,URL,TextDecoder,Uint8Array,crypto,console,AbortSignal,fetch:()=>{external++;throw Error('Forbidden external network')}});
 const call=async(body,token='admin',route='admin')=>{const r=await handler(new Request('http://localhost/functions/v1/nv-agent/'+route,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()}};
 assert.equal((await call({action:'propose_command',question:'Agrega 2 unidades al stock del NV-100'},'seller')).status,403);
 const q=await call({action:'propose_command',question:'Agrega 2 unidades al stock del NV-100'});assert.equal(q.status,200);const d=q.body.draft;assert.equal(rpcCalls,0);
 assert.equal((await call({...d,action:'apply_command',confirmed:false})).status,400);assert.equal(rpcCalls,0);
 assert.equal((await call({...d,action:'apply_command',confirmed:true},'seller')).status,403);assert.equal(rpcCalls,0);
 assert.equal((await call({...d,action:'apply_command',confirmed:true})).body.result.after,12);
 // Respuesta perdida: se vuelve a enviar el mismo UUID, el adaptador devuelve el resultado guardado.
 assert.equal((await call({...d,action:'apply_command',confirmed:true})).body.result.after,12);assert.equal(rows[0].stock,12);assert.equal(moves.length,1);
 assert.equal((await call({action:'command_status',request_id:d.request_id})).body.result.after,12);
 const pd=(await call({action:'propose_command',question:'Cambia el precio público del NV-100 a Bs 77,25'})).body.draft;assert.equal((await call({...pd,action:'apply_command',confirmed:true})).body.result.after,77.25);assert.equal(rows[0].public_price,77.25);
 const stale={...pd,request_id:crypto.randomUUID(),after:88};assert.equal((await call({...stale,action:'apply_command',confirmed:true})).status,409);assert.equal(external,0);
 env.NV12_WRITES_ENABLED='false';assert.equal((await call({...pd,action:'apply_command',confirmed:true})).status,400);
 console.log('Parser + handler real: SKU, ambigüedad, permisos, confirmación, precio, stock, reintento y conflicto (DB ficticia; SQL no ejecutado).');
})().catch(e=>{console.error(e);process.exitCode=1});
