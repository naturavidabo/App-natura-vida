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
 for(const name of ['schema.sql','payment.sql','live-cancel-fixture.sql'])await db.exec(fs.readFileSync(new URL('../representative-receipt/'+name,import.meta.url),'utf8'));
 const actor=async id=>{await db.exec('reset role; set role authenticated');await q("select set_config('request.claim.sub',$1,false)",[id]);};
 const inspect=async()=>db.exec('reset role');
 await db.exec(fs.readFileSync(new URL('candidate.sql',import.meta.url),'utf8'));
 await q("update public.purchase_orders set paid_at=clock_timestamp(),receipt_number='LEGACY' where id='old'");
 const cancel=(id='new')=>q('select public.nv_rep_cancel_refunded_v1($1) as result',[id]);
 const refund=(id='new',amount=40,receipt='NV-REP-TEST',external='test-settled-1')=>q(
  "insert into nv_refund_private.refund_evidence (order_id,payment_receipt,authoritative_source,external_ref,currency,amount,settled_at) values($1,$2,'fixture',$3,'BOB',$4,clock_timestamp())",[id,receipt,external,amount]);
 const stock=async (central,own)=>{await inspect();await eq("select stock from public.products where id='p'",'stock',central);await eq("select stock from public.representative_stock where product_id='p'",'stock',own)};
 await actor(admin);await q("select public.admin_confirm_order_payment_v7('new')");
 await assert.rejects(cancel(),/No hay un reembolso/);await assert.rejects(cancel('old'),/Sin reserva/);
 await assert.rejects(refund(),/permission denied/);
 await actor(rep);await assert.rejects(cancel(),/administración central/);
 await assert.rejects(refund(),/permission denied/);await stock('6','2');
 await assert.rejects(refund('new',20),/reembolso total/);
 await assert.rejects(refund('new',40,'comprobante equivocado'),/reembolso total/);
 await refund();
 await actor(admin);await assert.rejects(q("select public.nv_rep_dispatch('new')"),/No despaches/);
 const first=(await cancel())[0].result,repeat=(await cancel())[0].result;
 assert.deepEqual(first,{status:'cancelled',refundStatus:'verified',alreadyReleased:false});
 assert.deepEqual(repeat,{status:'cancelled',refundStatus:'verified',alreadyReleased:true});
 await stock('10','2');
 await eq("select count(*)::int n from public.stock_movements_v7 where movement_type='verified_refund_released_central'",'n',1);
 await eq("select count(*)::int n from nv_refund_private.reserve_releases",'n',1);
 await eq("select receipt_number from public.purchase_orders where id='new'",'receipt_number','NV-REP-TEST');
 await eq("select payment_status from public.purchase_orders where id='new'",'payment_status','paid');
 await eq("select state from public.nv_rep_receipts where order_id='new'",'state','cancelled');
 await q("insert into public.purchase_orders(id,representative_user_id,status,payment_status,payload,total) values ('other-new',$1,'approved_pending_payment','pending','{\"items\":[{\"productId\":\"p\",\"qty\":2,\"unitPrice\":10}]}',20)",[rep]);
 await actor(admin);await q("select public.admin_confirm_order_payment_v7('other-new')");
 await inspect();await assert.rejects(refund('other-new',20),/duplicate key/);
 await actor(admin);await q("select public.nv_rep_dispatch('other-new')");
 await inspect();await assert.rejects(refund('other-new',20,'NV-REP-TEST','test-settled-2'),/Sin reserva/);
 await actor(admin);await assert.rejects(cancel('other-new'),/Sin reserva/);await stock('8','2');
 console.log('PASS: 10→6 pagando; 6 sin evidencia; 6→10 con devolución totalmente conciliada; reintento en 10. Sin cambiar stock del representante. Roles, reembolso parcial/ajeno/duplicado y despacho rechazados. Recibo conservado.');
}finally{await db.close()}
