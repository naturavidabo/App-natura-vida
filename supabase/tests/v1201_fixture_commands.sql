-- NO ejecutar en Supabase real. Sólo psql en base NUEVA y DESECHABLE cuyo nombre comience nv12_fixture_.
-- Ejemplo (fuera de producción): createdb nv12_fixture_local; psql -d nv12_fixture_local -f supabase/tests/v1201_fixture_commands.sql
\set ON_ERROR_STOP on
select current_database() like 'nv12_fixture_%' and not exists(select 1 from information_schema.tables where table_schema='public' and table_name in ('profiles','products','app_records')) as allowed \gset
\if :allowed
\else
  \echo 'ABORTADO: sólo una base ficticia nueva nv12_fixture_*'
  \quit
\endif
-- Roles de prueba en el clúster descartable. No usar clúster compartido.
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create table public.profiles(id uuid primary key,commercial_role text,role text,status text);
create table public.products(id text primary key,name text,public_price numeric,stock numeric,status text,payload jsonb,updated_at timestamptz);
create table public.app_records(store_name text,record_id text,owner_user_id uuid,visibility text,payload jsonb,primary key(store_name,record_id,owner_user_id));
grant select,update on public.profiles,public.products to service_role;
grant insert,select on public.app_records to service_role;
\ir ../preflight/v12_agent_schema.sql
insert into public.profiles values('00000000-0000-4000-8000-000000000001','central_admin','administrador','activo'),('00000000-0000-4000-8000-000000000002','field_seller','representante','activo');
insert into public.products values('oil','Aceite de 100 ml',60,10,'active','{}',now());
set role service_role;
select public.nv12_apply_command('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010','oil','stock',10,15);
select public.nv12_apply_command('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010','oil','stock',10,15);
select public.nv12_apply_command('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','oil','price',60,75.50);
do $$ begin
 begin
  perform public.nv12_apply_command('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','oil','stock',15,20);
  raise exception 'Unexpected success' using errcode='XX000';
 exception when raise_exception then null; end;
 begin
  perform public.nv12_apply_command('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000013','oil','stock',10,20);
  raise exception 'Unexpected success' using errcode='XX000';
 exception when raise_exception then null; end;
end $$;
reset role;
-- Fuerza error en movimiento después de update: debe revertir stock y auditoría.
insert into public.app_records values('inventoryMovements','nv12-00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000001','private','{}');
set role service_role;
do $$ begin
 begin
  perform public.nv12_apply_command('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000014','oil','stock',15,20);
  raise exception 'Unexpected success' using errcode='XX000';
 exception when unique_violation then null; end;
end $$;
reset role;
do $$ begin
 if (select stock from public.products where id='oil')<>15 or (select public_price from public.products where id='oil')<>75.50 or (select count(*) from public.nv12_audit)<>2 or (select count(*) from public.app_records where payload->>'requestId'='00000000-0000-4000-8000-000000000010')<>1 then raise exception 'Inconsistent stock/price/audit'; end if;
 if has_function_privilege('anon','public.nv12_apply_command(uuid,uuid,text,text,numeric,numeric)','execute') or has_function_privilege('authenticated','public.nv12_apply_command(uuid,uuid,text,text,numeric,numeric)','execute') then raise exception 'Direct RPC exposed'; end if;
end $$;
\echo 'SQL fixture assertions completed; discard database.'
