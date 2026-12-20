import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createInterface} from 'node:readline';
const { PGlite } = await import(process.env.NV_PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const rep='00000000-0000-0000-0000-000000000001',admin='00000000-0000-0000-0000-000000000002',other='00000000-0000-0000-0000-000000000003',rid='00000000-0000-0000-0000-000000000010',oldRid='00000000-0000-0000-0000-000000000011';
const q=async (sql,args)=> (await db.query(sql,args)).rows;
const eq=async(sql,col,value,args)=>assert.equal((await q(sql,args))[0]?.[col],value);
try {
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth; create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;
 create table public.profiles(id uuid primary key,status text,role text,commercial_role text);
 create function public.is_admin_v7() returns boolean language sql security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and status='activo' and role='administrador')$$;
 create table public.products(id text primary key,name text,status text,stock numeric,updated_at timestamptz);
 create table public.purchase_orders(id text primary key,representative_user_id uuid not null, status text,payment_status text,receipt_number text,order_number text,payload jsonb,paid_at timestamptz,updated_at timestamptz,updated_by uuid,total numeric,representative_name text,cancelled_at timestamptz);
 create table public.representative_stock(representative_user_id uuid,product_id text,stock numeric not null check(stock>=0),acquisition_cost numeric not null,updated_at timestamptz,primary key(representative_user_id,product_id));
 create table public.representative_stock_movements(movement_id uuid primary key,representative_user_id uuid,product_id text,delta numeric,created_by uuid);
 create table public.stock_movements_v7(product_id text,representative_user_id uuid,order_id text,movement_type text,quantity numeric,central_stock_after numeric,representative_stock_after numeric,created_by uuid,metadata jsonb);
 create function public.adjust_representative_stock(uuid,text,numeric) returns numeric language sql as $$select 0::numeric$$;
 create function public.next_document_number_v7(text) returns text language sql as $$select 'NV-REP-TEST'::text$$;
 create function public.notify_user_v7(uuid,text,text,text,text,jsonb) returns void language plpgsql as $$begin return; end$$;
 grant all on public.representative_stock,public.representative_stock_movements to authenticated;
 insert into public.profiles values ('${rep}','activo','representante','commercial_representative'),('${admin}','activo','administrador','central_admin'),('${other}','activo','representante','commercial_representative');
 insert into public.products values ('p','Aceite','active',10,now());
 insert into public.representative_stock values ('${rep}','p',2,5,now());
 insert into public.purchase_orders(id,representative_user_id,status,payment_status,order_number,payload,total) values
 ('new','${rep}','approved_pending_payment','pending','001','{"items":[{"productId":"p","qty":2,"unitPrice":9},{"productId":"p","qty":2,"unitPrice":11}]}',40),
 ('old','${rep}','paid','paid','000','{"items":[{"productId":"p","qty":4,"unitPrice":10}]}',40),
 ('unpaid-cancel','${rep}','approved_pending_payment','pending','002','{"items":[{"productId":"p","qty":2,"unitPrice":10}]}',20);
 `);
 for(const name of ['schema.sql','payment.sql','live-cancel-fixture.sql'])await db.exec(fs.readFileSync(new URL(name,import.meta.url),'utf8'));
 const actor=async id=>{await db.exec('reset role; set role authenticated');await q("select set_config('request.claim.sub',$1,false)",[id]);};
 const inspect=async()=>db.exec('reset role');
 if(process.argv.includes('--bridge')){
   const actors={admin,rep,other};
   const fun={
     nv_rep_dispatch:['p_order_id'],
     nv_rep_receive:['p_order_id','p_received','p_note'],
     nv_rep_report_stock:['p_id','p_product','p_counted','p_note'],
     nv_rep_review_stock:['p_id','p_approve'],
     admin_confirm_order_payment_v7:['p_order_id'],
     cancel_purchase_order_v7:['p_order_id']
   };
   console.log(JSON.stringify({ready:true}));
   for await(const line of createInterface({input:process.stdin})){
     try{
       const {kind,user,name,args={}}=JSON.parse(line);
       if(!Object.hasOwn(actors,user))throw Error('Test role unrecognized');
       await actor(actors[user]);
       let data;
       if(kind==='rpc'&&Object.hasOwn(fun,name)){
         const keys=fun[name];
         data=(await q('select public.'+name+'('+keys.map((k,i)=>'$'+(i+1)+(k==='p_received'?'::jsonb':'')).join(',')+') as result',keys.map(k=>k==='p_received'?JSON.stringify(args[k]):args[k])))[0].result;
       }else if(kind==='select'&&name==='nv_rep_receipts'){
         data=await q('select order_id,representative_user_id,state,expected,received,note from public.nv_rep_receipts where order_id=any($1::text[])',[args.ids]);
       }else if(kind==='select'&&name==='nv_rep_stock_reports'){
         data=await q("select id,representative_user_id,product_id,expected,counted,note from public.nv_rep_stock_reports where state='pending' order by created_at limit 50");
       }else if(kind==='snapshot'&&user==='admin'){
         await inspect();
         data=(await q("select (select stock from products where id='p') as central, (select stock from representative_stock where product_id='p') as own, (select count(*)::int from stock_movements_v7 where movement_type='representative_receipt') as receipts, (select count(*)::int from representative_stock_movements) as adjustments"))[0];
       }else throw Error('Test operation outside fixture');
       console.log(JSON.stringify({data,error:null}));
     }catch(error){console.log(JSON.stringify({data:null,error:{message:error.message}}));}
   }
 }else{
 await actor(admin);
 await eq("select (public.cancel_purchase_order_v7('unpaid-cancel'))->>'status' as result",'result','cancelled');
 await inspect();
 await eq("select stock from public.products where id='p'",'stock','10');
 await actor(admin);
 await q("select public.admin_confirm_order_payment_v7('new')");
 await q("select public.admin_confirm_order_payment_v7('new')");
 await assert.rejects(q("select public.cancel_purchase_order_v7('new')"),/proceso de ajuste/);
 await inspect();
 await eq("select stock from public.products where id='p'",'stock','6');
 await eq("select stock from public.representative_stock where product_id='p'",'stock','2');
 await actor(rep);
 await assert.rejects(q("select public.nv_rep_receive('new','{\"p\":3}','faltó una unidad')"),/despacho/);
 await actor(admin);
 await assert.rejects(q("select public.nv_rep_dispatch('old')"),/flujo nuevo/);
 await eq("select public.nv_rep_dispatch('new') as state",'state','dispatched');
 await actor(other);
 await eq("select count(*)::int as n from public.nv_rep_receipts",'n',0);
 await assert.rejects(q("select public.nv_rep_receive('new','{\"p\":3}','faltó una unidad')"),/pendiente/);
 await actor(rep);
 await eq("select count(*)::int as n from public.nv_rep_receipts",'n',1);
 await assert.rejects(q("select public.nv_rep_receive('new','{\"p\":5}','')"),/fuera/);
 await assert.rejects(q("select public.nv_rep_receive('new','{\"p\":3}','')"),/Explica/);
 await eq("select public.nv_rep_receive('new','{\"p\":3}','faltó una unidad') as state",'state','difference');
 await eq("select public.nv_rep_receive('new','{\"p\":3}','faltó una unidad') as state",'state','difference');
 await assert.rejects(q("select public.nv_rep_receive('new','{\"p\":4}','')"),/ya fue registrada/);
 await inspect();
 await eq("select stock from public.representative_stock where product_id='p'",'stock','5');
 await eq("select acquisition_cost from public.representative_stock where product_id='p'",'acquisition_cost','8.00');
 await eq("select count(*)::int as n from public.stock_movements_v7 where movement_type='representative_receipt'",'n',1);
 await actor(rep);
 await eq("select public.nv_rep_report_stock($1,'p',4,'Conteo nuevo') as state",'state','pending',[rid]);
 await eq("select public.nv_rep_report_stock($1,'p',6,'Conteo previo') as state",'state','pending',[oldRid]);
 await assert.rejects(q("select public.nv_rep_review_stock($1,true)",[rid]),/Solo el administrador/);
 await inspect();
 await eq("select stock from public.representative_stock where product_id='p'",'stock','5');
 await actor(admin);
 await eq("select public.nv_rep_review_stock($1,true) as state",'state','approved',[rid]);
 await eq("select public.nv_rep_review_stock($1,true) as state",'state','approved',[rid]);
 await assert.rejects(q("select public.nv_rep_review_stock($1,true)",[oldRid]),/stock cambió/);
 await inspect();
 await eq("select stock from public.representative_stock where product_id='p'",'stock','4');
 await eq("select count(*)::int as n from public.representative_stock_movements",'n',1);
 await eq("select has_function_privilege('authenticated','public.adjust_representative_stock(uuid,text,numeric)','execute') as allowed",'allowed',false);
 console.log('Postgres aislado: pago solo reserva, bloquea recepciones prematuras y ajenas, pedido antiguo excluido; parcial y repetición acreditan 3 una vez; reporte no escribe hasta aprobar; aprobación idempotente y conteo obsoleto rechazado.');
 }
} finally { await db.close(); }
