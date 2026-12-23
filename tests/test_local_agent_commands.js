const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
 const {commandGuidance,parseCommand,proposal}=await import('../supabase/functions/nv-agent/commands.mjs');
 const core=await import('../supabase/functions/nv-agent/core.mjs');
 const rows=[{id:'a',name:'Aceite de 100 ml',sku:'NV-100',public_price:60,stock:10,status:'active'},{id:'b',name:'Aceite de 100 ml',sku:'NV-B',public_price:70,stock:4,status:'active'},{id:'c',name:'Aceite de 250 ml',sku:'NV-250',public_price:100,stock:5,status:'active'}];
 assert.equal(parseCommand('Cambia el precio público del aceite de 100 ml a Bs 85,50').value,85.5);
 assert.equal(parseCommand('Agrega 12 unidades al stock del aceite de 100 ml').value,12);
 for(const q of ['Agrega -2 unidades al stock del aceite','Agrega 1,5 unidades al stock del aceite','Cambia el precio público del aceite a Bs 0','Cambia el precio público del aceite a Bs 1.999','borra todo'])assert.equal(parseCommand(q),null);
 const c=parseCommand('Agrega 2 unidades al stock del aceite de 100 ml');assert.equal(proposal(c,rows).choices.length,2);assert.equal(proposal(c,rows,'c').draft,undefined);assert.equal(proposal(c,rows,'a').draft.after,12);assert.equal(proposal(parseCommand('Agrega 2 unidades al stock del NV-100'),rows).draft.product_id,'a');assert.equal(proposal(parseCommand('Agrega 2 unidades al stock del aceite 100ml'),rows).draft,undefined);
 const spoken=parseCommand('Súbele cinco al aceite de cien');
 assert.deepEqual(spoken,{kind:'stock',query:'aceite de cien',value:5});
 const aliases=proposal(spoken,[...rows,{id:'xl',name:'Aceite de 1000 ml',sku:'NV-1000',stock:8}]);
 assert.deepEqual(aliases.choices.map(x=>x.id),['a','b']);
 assert.equal(proposal(spoken,rows,'c').draft,undefined);
 assert.equal(proposal(spoken,rows,'a').draft.after,15);
 for(const [question,qty] of [['Súbele 5 al aceite de 100 ml',5],['Por favor, añade treinta y cinco unidades a la presentación de 100 ml.',35],['Súmale veintiún unidades al SKU: NV-100',21],['Aumenta el stock del aceite de 100 ml en cinco unidades',5],['Agrega una unidad de aceite de 100 ml',1]])
   assert.equal(parseCommand(question)?.value,qty,question);
 for(const q of ['Agrega cinco unidades','Súbele al aceite de cien','Déjalo en treinta','Fija el stock del aceite en 30','Sube el stock del aceite a treinta','No agregues cinco unidades al aceite de 100 ml','No, agrega cinco unidades al aceite de 100 ml','Súbele cinco al aceite de 100 ml y diez más','Súbele cinco al aceite o al jabón','Súbele cinco al aceite de 100 ml a 30','Sube 15 al precio del aceite','Súbele 5 al saldo de Julia','Agrega cinco a la venta','Súbele 2,5 unidades al aceite','Agrega 100 ml al aceite'])
   assert.equal(parseCommand(q),null,q);
 assert.match(commandGuidance('Agrega cinco unidades'),/a qué producto/i);
 assert.match(commandGuidance('Súbele al aceite de cien'),/cuántas unidades/i);
 assert.match(commandGuidance('Déjalo en treinta'),/sumar unidades o fijar/i);
 const ui=fs.readFileSync('js/agent-center.js','utf8');
 const browser=vm.runInNewContext(ui.slice(ui.indexOf(' const instructionText='),ui.indexOf(' async function syncResult'))+';({inventoryCommandIntent,localInstructionNotice})');
 for(const q of ['Súbele cinco al aceite de cien','Agrega cinco unidades','Déjalo en treinta','Súbele al aceite de cien','Cambia el precio público del aceite a Bs 60'])assert.equal(browser.inventoryCommandIntent(q),true,q);
 assert.equal(browser.inventoryCommandIntent('¿Cuánto stock tengo en Natura?'),false);
 const naturalPrice='Cambia el precio en el inventario del aceite de 500 ML de frasco de vidrio de 130 a 120 bolivianos';
 const catalog500=[{id:'pet',name:'Aceite de Coco (500 ml / Frasco PET)',public_price:115},{id:'glass',name:'Aceite de Coco (500 ml / Frasco VIDRIO)',public_price:130}];
 for(const phrase of [naturalPrice,'Pepe, '+naturalPrice,'Baja el precio público del aceite de 500 ml frasco vidrio de Bs 130 a Bs 120']){
  assert.equal(browser.inventoryCommandIntent(phrase),true,phrase);const c=parseCommand(phrase);assert.equal(c?.kind,'price',phrase);assert.equal(c.expectedBefore,130);assert.equal(c.value,120);
  const choice=proposal(c,catalog500);assert.equal(choice.draft,undefined);assert.deepEqual(choice.choices.map(x=>x.id),['glass']);assert.equal(proposal(c,catalog500,'pet').draft,undefined);
  const verified=proposal(c,catalog500,'glass');assert.equal(verified.draft.before,130);assert.equal(verified.draft.after,120);
  assert.equal(proposal(c,catalog500.map(p=>({...p,public_price:125})),'glass').draft,undefined);
 }
 assert.equal(parseCommand('No '+naturalPrice),null);assert.equal(parseCommand(naturalPrice+' y cambia el stock'),null);
 assert.equal(parseCommand('Cambia el precio del aceite de 500 ml de 130 a 120 bolivianos'),null);
 assert.equal(browser.inventoryCommandIntent('Cambia el precio de la venta de Juan'),false);
 assert.equal(browser.localInstructionNotice('Súbele cinco al aceite de cien'),'');
 assert.match(browser.localInstructionNotice('Déjalo en treinta'),/no se modificó/i);
 assert.match(browser.localInstructionNotice('Agrega cinco unidades'),/a qué producto/i);
 assert.match(browser.localInstructionNotice('Súbele al aceite de cien'),/cuántas unidades/i);
 // Ejecuta el handler Edge real en VM con adaptador Supabase ficticio. No hay acceso a red externa.
 let handler;const audits=new Map(),moves=[];const env={SUPABASE_SERVICE_ROLE_KEY:'mock-service-secret-at-least-16',NV12_ENABLED:'true',NV12_WRITES_ENABLED:'true',NV12_ALLOWED_ORIGINS:'http://localhost'};let rpcCalls=0,external=0,committed=3,locked=false;
 const db={auth:{getUser:async token=>({data:{user:token==='bad'?null:{id:token}},error:null})},from(table){let filters={};let start=0,end=199;const q={select(){return q},eq(k,v){filters[k]=v;return q},order(){return q},range(a,b){start=a;end=b;return q},limit(){return q},maybeSingle(){return Promise.resolve({data:table==='profiles'?{id:filters.id,commercial_role:filters.id==='admin'?'central_admin':'field_seller',role:filters.id==='admin'?'administrador':'representante',status:'activo'}:audits.get(filters.actor+':'+filters.request_id)||null,error:null})},then(resolve){return Promise.resolve({data:table==='products'?rows.filter(p=>p.status===filters.status).slice(start,end+1):[],error:null}).then(resolve)}};return q;},async rpc(name,p){if(name==='nv12_take_quota')return {data:true};if(name==='nv131_stock_balance')return {data:{physical:rows.find(x=>x.id===p.p_product)?.stock,committed,valid:true}};const stock=name==='nv131_apply_stock_balance';assert.ok(stock||name==='nv12_apply_command');rpcCalls++;if(stock){p={...p,p_kind:'stock',p_expected:p.p_before};} const key=p.p_actor+':'+p.p_request;const prior=audits.get(key);if(prior){const x=prior.detail;return x.product_id===p.p_product&&x.kind===p.p_kind&&x.before===p.p_expected&&x.after===p.p_after&&(!stock||x.committed===p.p_committed)?{data:x}:{error:{code:"P0001"}};}if(stock&&locked)return {error:{code:"55P03"}};if(stock&&p.p_committed!==committed)return {error:{code:"P0001"}};const item=rows.find(x=>x.id===p.p_product);const field=p.p_kind==='price'?'public_price':'stock';if(item[field]!==p.p_expected)return {error:{code:'P0001'}};const result={kind:p.p_kind,product_id:item.id,product_name:item.name,before:p.p_expected,after:p.p_after,request_id:p.p_request,actor:p.p_actor};item[field]=p.p_after;if(p.p_kind==='stock'){result.movement_id=p.p_request;result.committed=committed;result.available_before=p.p_expected-committed;result.available_after=p.p_after-committed;moves.push(result);}audits.set(key,{detail:result});return {data:result}}};
 const src=fs.readFileSync('supabase/functions/nv-agent/index.ts','utf8').replace(/^import .*;\s*$/gm,'');
 vm.runInNewContext(src,{...core,commandGuidance,parseCommand,proposal,createClient:()=>db,Deno:{env:{get:k=>env[k]},serve:f=>handler=f},Response,Request,URL,TextDecoder,TextEncoder,Uint8Array,crypto,console,AbortSignal,fetch:()=>{external++;throw Error('Forbidden external network')}});
 const call=async(body,token='admin',route='admin')=>{const r=await handler(new Request('http://localhost/functions/v1/nv-agent/'+route,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()}};
 assert.equal((await call({action:'propose_command',question:'Agrega 2 unidades al stock del NV-100'},'seller')).status,403);
 const clarify=await call({action:'propose_command',question:'Déjalo en treinta'});
 assert.match(clarify.body.question,/sumar unidades o fijar/i);assert.equal(clarify.body.draft,undefined);
 const askProduct=await call({action:'propose_command',question:'Agrega cinco unidades'});
 assert.match(askProduct.body.question,/a qué producto/i);assert.equal(askProduct.body.draft,undefined);
 const suggest=await call({action:'propose_command',question:'Súbele cinco al aceite de cien'});
 assert.equal(suggest.body.draft,undefined);
 const draftNatural=await call({action:'propose_command',question:'Súbele cinco al aceite de cien',selected_id:'a'});
 assert.equal(draftNatural.body.draft.after,15);assert.equal(draftNatural.body.can_apply,true);assert.equal(rpcCalls,0);
 const q=await call({action:'propose_command',question:'Agrega 2 unidades al stock del NV-100'});assert.equal(q.status,200);const d=q.body.draft;assert.equal(d.committed,3);assert.equal(d.available_before,7);assert.equal(d.available_after,9);assert.equal(rpcCalls,0);
 assert.equal((await call({...d,action:'apply_command',confirmed:false})).status,400);assert.equal(rpcCalls,0);
 assert.equal((await call({...d,action:'apply_command',confirmed:true},'seller')).status,403);assert.equal(rpcCalls,0);
 assert.equal((await call({...d,action:'apply_command',confirmed:true})).body.result.after,12);
 // Respuesta perdida: se vuelve a enviar el mismo UUID, el adaptador devuelve el resultado guardado.
 assert.equal((await call({...d,action:'apply_command',confirmed:true})).body.result.after,12);assert.equal(rows[0].stock,12);assert.equal(moves.length,1);
 assert.equal((await call({action:'command_status',request_id:d.request_id})).body.result.after,12);
 const mismatch=await call({...d,after:13,delta:3,action:'apply_command',confirmed:true});assert.equal(mismatch.status,409);assert.equal(moves.length,1);const fresh=(await call({action:'propose_command',question:'Agrega 2 unidades al stock del NV-100'})).body.draft;committed=4;assert.equal((await call({...fresh,action:'apply_command',confirmed:true})).status,409);assert.equal(rows[0].stock,12);committed=3;locked=true;const lockedResult=await call({...fresh,action:"apply_command",confirmed:true});assert.equal(lockedResult.status,409);assert.equal(rows[0].stock,12);locked=false;
 const pd=(await call({action:'propose_command',question:'Cambia el precio público del NV-100 a Bs 77,25'})).body.draft;assert.equal((await call({...pd,action:'apply_command',confirmed:true})).body.result.after,77.25);assert.equal(rows[0].public_price,77.25);
 const stale={...pd,request_id:crypto.randomUUID(),after:88};assert.equal((await call({...stale,action:'apply_command',confirmed:true})).status,409);assert.equal(external,0);
 env.NV12_WRITES_ENABLED='false';const paused=await call({action:'propose_command',question:'Súbele cinco al NV-100'});assert.equal(paused.body.can_apply,false);
 const notApplied=await call({...paused.body.draft,action:'apply_command',confirmed:true});assert.equal(notApplied.status,400);assert.equal(notApplied.body.code,'WRITES_DISABLED');assert.equal(rows[0].stock,12);
 console.log('Parser + handler real: SKU, ambigüedad, permisos, confirmación, precio, stock, reintento y conflicto (DB ficticia; SQL no ejecutado).');
})().catch(e=>{console.error(e);process.exitCode=1});

// A presentation identifies the item; it is not the number of items to add.
const spoken=require('node:assert/strict');
import('../supabase/functions/nv-agent/commands.mjs').then(({parseCommand,proposal})=>{
 const command=parseCommand('Aumentar treinta frascos de 100 ml');
 spoken.deepEqual(command,{kind:'stock',query:'100 ml',value:30});
 const rows=[{id:'100',name:'Aceite de coco 100 ml · Prueba',sku:'PRUEBA-100',stock:'0.00'},
 {id:'1000',name:'Aceite de coco 1000 ml · Prueba',sku:'PRUEBA-1000',stock:42}];
 spoken.deepEqual(proposal(command,rows).choices.map(x=>x.id),['100']);
 spoken.equal(proposal(command,rows,'100').draft.after,30);
 const dictated=parseCommand('Aumentar treinta frascos de cien mililitros');
 spoken.deepEqual(proposal(dictated,rows).choices.map(x=>x.id),['100']);
 spoken.equal(proposal(dictated,rows,'100').draft.after,30);
 const fromUser=parseCommand('Aumenta a inventario, quince unidades de aceite de cien mililitros');
 spoken.equal(proposal(fromUser,rows,'100').draft.after,15);
 for(const absent of [null,undefined,'',' '])spoken.equal(proposal(command,[{...rows[0],stock:absent}],'100').draft,undefined);
 console.log('Stock: frase de frascos, presentación exacta y rechazo de un stock ausente.');
}).catch(e=>{console.error(e);process.exitCode=1;});
