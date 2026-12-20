-- Test plan executable in a NEW disposable PostgreSQL DB nv12_fixture_* ONLY.
-- Requires psql and superuser in a disposable cluster. No production or existing Supabase.
\set ON_ERROR_STOP on
\ir v1201_fixture_commands.sql
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table public.sales(id text primary key,seller_user_id uuid,seller_name text,client_name text,client_phone text,sale_type text,total numeric,seller_profit numeric,payload jsonb,created_at timestamptz,updated_at timestamptz default now());
create table public.representative_stock(representative_user_id uuid,product_id text,stock numeric,updated_at timestamptz,primary key(representative_user_id,product_id));
create table public.stock_movements_v7(product_id text,representative_user_id uuid,order_id text,movement_type text,quantity numeric,central_stock_after numeric,representative_stock_after numeric,created_by uuid,metadata jsonb);
create table public.audit_log(user_id uuid,action text,table_name text,record_id text,details jsonb);
\ir ../migrations/20261215_v1103_vender_sin_stock_y_editar_venta.sql
\ir ../preflight/v131_stability.sql
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
select public.register_sale_atomic('{"id":"fixture-sale","total":60,"amountPaid":30,"clientName":"Cliente ficticio"}','[{"product_id":"oil","qty":2}]');
select public.register_sale_atomic('{"id":"fixture-sale","total":60,"amountPaid":30,"clientName":"Cliente ficticio"}','[{"product_id":"oil","qty":2}]');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$ begin
 begin
  perform public.register_sale_atomic('{"id":"fixture-sale"}','[]');
  raise exception 'Foreign record returned' using errcode='XX000';
 exception when raise_exception then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ begin
 begin
  perform public.register_sale_atomic('{"id":"fixture-bad","total":60,"amountPaid":"invalid"}','[{"product_id":"oil","qty":1}]');
  raise exception 'Invalid payment accepted' using errcode='XX000';
 exception when raise_exception then null; end;
end $$;
reset role;
do $$ begin
 if (select stock from public.products where id='oil')<>13 or (select count(*) from public.sales)<>1 or (select count(*) from public.stock_movements_v7)<>1 or (select count(*) from public.audit_log)<>1 then raise exception 'Duplicate or inconsistent sale'; end if;
 if (select payload->>'amountPaid' from public.sales where id='fixture-sale')::numeric<>30 then raise exception 'Partial payment changed'; end if;
 if has_function_privilege('anon','public.register_sale_atomic(jsonb,jsonb)','execute') then raise exception 'Anonymous sale RPC exposed'; end if;
end $$;
\echo 'Sale fixture complete. Destroy test database. Concurrency and production schema parity still need separate tests.'
