import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.NV_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const admin='00000000-0000-4000-8000-000000000001',rep='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003',blocked='00000000-0000-4000-8000-000000000004',request='00000000-0000-4000-8000-000000000005',fresh='00000000-0000-4000-8000-000000000006';
const q=async(sql,args=[])=> (await db.query(sql,args)).rows;
await db.exec(fs.readFileSync(new URL('../../../supabase/tests/validacion-13.2/representative-orders/fixture-schema.sql',import.meta.url),'utf8'));
const preflight=fs.readFileSync(new URL('../../../supabase/tests/validacion-13.2/representative-orders/preflight-readonly.sql',import.meta.url),'utf8');
assert.equal((await q(preflight))[0].representative_order_preflight.ready_for_role_smoke_test,false);
await db.exec(fs.readFileSync(new URL('../../../supabase/tests/validacion-13.2/representative-orders/register.sql',import.meta.url),'utf8'));
const parityPreflight=(await q(preflight))[0].representative_order_preflight;
assert.equal(parityPreflight.ready_for_role_smoke_test,true);
assert.equal(parityPreflight.registration_permission,true);
await db.exec(`
 insert into business_roles values ('central_admin'),('commercial_representative');
 insert into auth.users values ('${admin}'),('${rep}'),('${other}'),('${blocked}');
 insert into profiles(id,email,full_name,status,role,commercial_role,representative_discount_percent,city,supplier_user_id) values
 ('${admin}','admin@fixture.invalid','Admin','activo','administrador','central_admin',0,'Santa Cruz',null),
 ('${rep}','rep@fixture.invalid','Representante LP','activo','representante','commercial_representative',10,'La Paz','${admin}'),
 ('${other}','other@fixture.invalid','Otro representante','activo','representante','commercial_representative',0,'Cochabamba','${admin}'),
 ('${blocked}','blocked@fixture.invalid','Representante bloqueado','bloqueado','representante','commercial_representative',0,'Oruro','${admin}');
 insert into products(id,name,stock,reseller_price) values ('p','Aceite',12,60);
 insert into sales(id,payload) values ('legacy','{"hasBackorder":true,"backorders":{"p":4}}');
`);
const auth=async who=>{await db.exec('reset role; set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[who]);};
const register=async(who,{id=request,target=rep,qty=2,price=54,note='Lunes',yes=true}={})=>{
 await auth(who);
 return (await q('select nv131_register_representative_order($1,$2,$3::jsonb,$4,$5) r',[id,target,JSON.stringify([{productId:'p',qty,unitPrice:price}]),note,yes]))[0].r;
};
if(process.argv.includes('--bridge')){
 const {createInterface}=await import('node:readline');
 const actors={admin,rep,other,blocked};
 console.log(JSON.stringify({ready:true,admin,rep}));
 for await(const line of createInterface({input:process.stdin})){
  try{
   const {action,payload,actor='admin'}=JSON.parse(line);
   if(!Object.hasOwn(actors,actor))throw Error('Actor fuera de prueba');
   let data=null;
   await auth(actors[actor]);
   if(action==='list'){
     data=await q('select id,full_name,city,role,status,commercial_role,representative_discount_percent from profiles where status=$1 and role=$2 order by full_name',['activo','representante']);
   }else if(action==='balance'){
     data=(await q('select nv131_inventory_balance() as data'))[0].data;
   }else if(action==='register'){
     data=(await q('select nv131_register_representative_order($1,$2,$3::jsonb,$4,$5) as data',[payload.p_request_id,payload.p_representative_id,JSON.stringify(payload.p_items),payload.p_note,payload.p_confirmed]))[0].data;
   }else if(action==='orders'){
     data=(await q("select payload from purchase_orders order by order_number")).map(r=>r.payload);
   }else if(action==='snapshot'&&actor==='admin'){
     await db.exec('reset role');
     data=(await q("select p.stock, (select count(*)::int from purchase_orders) as n,(select count(*)::int from purchase_orders where paid_at is not null or receipt_number is not null or payment_status='paid') as paid from products p where id='p'"))[0];
   }else throw Error('Operación fuera de prueba');
   console.log(JSON.stringify({data,error:null}));
  }catch(e){console.log(JSON.stringify({data:null,error:{code:e.code,message:e.message}}));}
 }
 await db.close();
 process.exit(0);
}
await assert.rejects(register(rep),/administración central/);
await assert.rejects(register(admin,{target:blocked}),/activo no encontrado/);
await assert.rejects(register(admin,{yes:false}),/Confirma/);
await assert.rejects(register(admin,{qty:9}),/stock disponible/);
await assert.rejects(register(admin,{price:60}),/Cambió un precio/);
const saved=await register(admin);
assert.deepEqual(saved,{id:'assistant_'+request,total:108,order_number:'NV-PED-000001',reused:false});
assert.equal((await register(admin)).reused,true);
await assert.rejects(register(admin,{note:'No es el mismo'}),/otros datos/);
const read="select order_number,status,payment_status,paid_at,note,supplier_user_id,region_name,receipt_number from purchase_orders";
await auth(rep);
const expected={order_number:'NV-PED-000001',status:'approved_pending_payment',payment_status:'pending',paid_at:null,note:'Lunes',supplier_user_id:admin,region_name:'La Paz',receipt_number:null};
assert.deepEqual(await q(read),[expected]);
await auth(other);assert.deepEqual(await q(read),[]);
await auth(admin);assert.deepEqual(await q(read),[expected]);
await db.exec('reset role');
await q("update products set reseller_price=70 where id='p'");
await assert.rejects(register(admin,{id:fresh}),/Cambió un precio/);
await db.exec('reset role');
assert.deepEqual(await q("select p.stock,(select count(*)::int from purchase_orders) as orders,(select next_value from document_sequences where prefix='NV-PED') as seq from products p where id='p'"),[{stock:'12',orders:1,seq:2}]);
await db.close();
console.log('Paridad: esquema, restricciones, RLS, trigger de contexto, descuento y numeración del origen. Una orden, sin cobro, recibo, nuevo compromiso ni cambio de stock.');
