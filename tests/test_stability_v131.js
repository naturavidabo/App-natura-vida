const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
const core=await import('../supabase/functions/nv-agent/core.mjs');
const body={name:'Cliente ficticio',phone:'70000000',request_id:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',items:[{id:'p',quantity:1}]};
for(const p of [{stock:null,public_price:60},{stock:'NaN',public_price:60},{stock:Infinity,public_price:60},{stock:10,public_price:Infinity},{stock:10,public_price:0.001}])assert.throws(()=>core.orderData(body,[{id:'p',name:'Aceite',...p}]));
assert.throws(()=>core.orderData({...body,phone:'-------'},[{id:'p',name:'Aceite',stock:10,public_price:60}]));
assert.equal(core.publicCatalog([{id:'p',stock:'NaN',public_price:10}])[0].available,false);
assert.equal(core.publicCatalog([{id:'p',stock:10,public_price:Infinity}]).length,0);
assert.equal((await core.boundedBody(new Request('https://fixture.test',{method:'POST',body:'abc'}),3)).length,3);
assert.equal(await core.boundedBody(new Request('https://fixture.test',{method:'POST',body:'abcd'}),3),null);
assert.equal(await core.boundedBody(new Request('https://fixture.test',{method:'POST',headers:{'content-length':'999'},body:'abc'}),3),null);
let handler;const ctx=vm.createContext({URL,Request,Response,self:{location:new URL('https://fixture.test/app/service-worker.js'),addEventListener:(n,f)=>{if(n==='fetch')handler=f}},fetch:async req=>new Response('network:'+req.url),caches:{open:async()=>{throw Error('No cache expected')}}});vm.runInContext(fs.readFileSync('service-worker.js','utf8'),ctx);
function evaluate(name,url,auth=false){ctx.u=new URL(url);ctx.req={url,headers:new Headers(auth?{authorization:'Bearer fake'}:{})};return vm.runInContext(name,ctx);}
assert(evaluate('adminNavigation(u)','https://fixture.test/app/'));assert(!evaluate('adminNavigation(u)','https://fixture.test/app/tienda/'));assert(!evaluate('knownAppAsset(u)','https://fixture.test/app/tienda/store.js'));
assert(evaluate('publicImage(req)','https://fixture.test/app/img/a.png'));assert(!evaluate('publicImage(req)','https://fixture.test/app/img/a.png?token=secret'));assert(!evaluate('publicImage(req)','https://test.supabase.co/storage/v1/object/sign/private/a.png?token=x'));assert(!evaluate('publicImage(req)','https://test.supabase.co/storage/v1/object/public/product-images/a.png',true));
let res;handler({request:{method:'GET',mode:'navigate',destination:'document',url:'https://fixture.test/app/tienda/',headers:new Headers()},respondWith:p=>res=p});assert.equal(await (await res).text(),'network:https://fixture.test/app/tienda/');
const sql=fs.readFileSync('supabase/preflight/v131_stability.sql','utf8');assert(sql.includes('v_sale.seller_user_id is distinct from v_user_id'));assert(sql.indexOf('pg_advisory_xact_lock')<sql.indexOf('select * into v_sale'));assert(sql.includes("elsif p_sale ? 'amountPaid' then raise exception"));
// Exercise actual edge handler in a mock role mismatch, oversize and write flag test.
const cmd=await import('../supabase/functions/nv-agent/commands.mjs');let edge,write=0,profile={commercial_role:'central_admin',role:'representante',status:'activo',id:'u'};const env={NV12_ENABLED:'true'};const db={auth:{getUser:async()=>({data:{user:{id:'u'}}})},from(){const q={select(){return q},eq(){return q},maybeSingle:async()=>({data:profile}),update(){write++;return q}};return q;},rpc:async()=>({data:true})};
vm.runInNewContext(fs.readFileSync('supabase/functions/nv-agent/index.ts','utf8').replace(/^import .*;\s*$/gm,''),{...core,...cmd,Deno:{env:{get:k=>env[k]},serve:f=>edge=f},createClient:()=>db,URL,Request,Response,Uint8Array,TextDecoder,AbortSignal,crypto,console});
const call=(body)=>edge(new Request('https://fixture.test/admin',{method:'POST',headers:{authorization:'Bearer fictitious'},body:JSON.stringify(body)}));
assert.equal((await call({action:'review_inbox',id:body.request_id})).status,403);profile.role='administrador';assert.equal((await call({action:'review_inbox',id:body.request_id})).status,400);assert.equal(write,0);assert.equal((await call({oversized:'x'.repeat(100001)})).status,413);
const sync=fs.readFileSync('js/supabase-sync.js','utf8');const src=sync.slice(sync.indexOf('async function insertCloudSale(sale)'),sync.indexOf('\nconst CLOUD_GENERIC_STORES'));
let row={id:'fixture',seller_user_id:'other'},net=false;const state={session:{onlineUserId:'owner'}};
const insert=new Function('AppState','requireClient','findCloudSaleById','navigator','messageFromError','setTimeout',src+'\nreturn insertCloudSale;')(state,async()=>({rpc:async()=>net?{error:{message:'timeout'}}:{data:row}}),async()=>({ok:true,sale:row}),{onLine:true},e=>String(e?.message||e),f=>f());
assert.equal((await insert({id:'fixture',items:[]})).ok,false);net=true;assert.equal((await insert({id:'fixture',items:[]})).ok,false);row.seller_user_id='owner';assert.equal((await insert({id:'fixture',items:[]})).recovered,true);
console.log('V13.1: validación numérica, límite de cuerpo, rol doble, bloqueo escrituras, ruta tienda, caché privada; SQL revisado estáticamente.');
})().catch(e=>{console.error(e);process.exitCode=1});
