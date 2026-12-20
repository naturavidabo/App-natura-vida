import assert from 'node:assert/strict';
import fs from 'node:fs';
import {summarizeDeliveryReadiness as plan} from './delivery-readiness.mjs';
const {PGlite}=await import(process.env.NV_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const admin='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
await db.exec(`
 create role anon; create role authenticated; create schema auth;
 grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
 create table public.profiles(id uuid,status text,role text,commercial_role text);
 create table public.products(id text,name text,status text,stock numeric);
 create table public.nvwh_orders(id text,name text,status text,sale_id text,created_at timestamptz,lines jsonb);
 create table public.inventory_moves(id text);
 grant select on public.profiles,public.products,public.nvwh_orders to authenticated;
 alter table public.nvwh_orders enable row level security;
 create policy local_test_admin on public.nvwh_orders for select to authenticated using (exists(select 1 from public.profiles where id=auth.uid() and commercial_role='central_admin'));
 create function public.nv131_inventory_balance() returns jsonb language sql stable set search_path='' as $$select jsonb_object_agg(id,stock) from public.products$$;
 insert into public.profiles values ('${admin}','activo','administrador','central_admin'),('${other}','activo','representante','commercial_representative');
 insert into public.products values ('p','Aceite 100 ml','active',5),('q','Aceite 200 ml','active',4),('z','Sin saldo','active',null);
 insert into public.nvwh_orders values
 ('first','Pepe','pending',null,'2026-12-19T10:00Z','[{"id":"p","qty":2},{"id":"p","qty":2}]'),
 ('second','María','pending',null,'2026-12-19T10:10Z','[{"id":"p","qty":2},{"id":"q","qty":4}]'),
 ('third','Otro','pending',null,'2026-12-19T10:11Z','[{"id":"q","qty":4}]'),
 ('fourth','Sin confirmar','pending',null,'2026-12-19T10:12Z','[{"id":"z","qty":1}]'),
 ('paid','Ya vinculada','pending','sale','2026-12-19T09:00Z','[{"id":"p","qty":900}]'),
 ('done','Entregado','delivered',null,'2026-12-19T10:00Z','[{"id":"p","qty":900}]');
`);
await db.exec(fs.readFileSync(new URL('../../../supabase/tests/validacion-13.2/delivery-readiness/snapshot.sql',import.meta.url),'utf8'));
const from=async(id)=>{
 await db.exec('reset role; set role authenticated');
 await db.query("select set_config('request.uid',$1,false)",[id]);
 return (await db.query('select public.nv131_delivery_readiness_snapshot() as s')).rows[0].s;
};
const snapshot=await from(admin);
assert.equal(snapshot.orders.length,4);
const result=plan(snapshot);
assert.deepEqual(result.counts,{ready:2,short:1,unverified:1});
assert.deepEqual(result.orders.map(o=>o.state),['ready','short','ready','unverified']);
assert.deepEqual(result.orders[1].shortages,[{name:'Aceite 100 ml',units:1}]);
assert.equal(plan({...snapshot,complete:false}),null);
assert.equal(plan({...snapshot,orders:[snapshot.orders[0],snapshot.orders[0]]}),null);
assert.equal(plan({...snapshot,checkedAt:'2001-01-01Z'}),null);
await assert.rejects(from(other),/administración central/);
await db.exec('reset role');
assert.deepEqual((await db.query('select count(*)::int as n from public.inventory_moves')).rows,[{n:0}]);
assert.equal((await db.query("select stock from public.products where id='p'")).rows[0].stock,'5');
await db.close();
console.log('PostgreSQL aislado: roles, pendientes sin venta, FIFO, competencia, faltantes, stock desconocido y cero movimientos.');
