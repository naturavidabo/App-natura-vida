-- CANDIDATA: ejecutar solamente en entorno aislado; no es una migración aplicada.
begin;
create table if not exists public.nv12_inbox (
 id uuid primary key default gen_random_uuid(), channel text not null check(channel in ('web','whatsapp')),
 external_id text not null, kind text not null check(kind in ('order','message')),
 data jsonb not null, status text not null default 'pending' check(status in ('pending','reviewed')),
 created_at timestamptz not null default now(), unique(channel,external_id)
);
create table if not exists public.nv12_audit (
 id uuid primary key default gen_random_uuid(), actor uuid not null, request_id uuid not null,
 action text not null, detail jsonb not null, created_at timestamptz not null default now(),unique(actor,request_id)
);
create table if not exists public.nv12_rate (
 bucket text not null, minute timestamptz not null, hits integer not null, primary key(bucket,minute)
);
create table if not exists public.nv12_diagnostics (
 id uuid primary key default gen_random_uuid(), actor uuid not null, kind text not null,
 component text not null, created_at timestamptz not null default now()
);
alter table public.nv12_inbox enable row level security;
alter table public.nv12_audit enable row level security;
alter table public.nv12_rate enable row level security;
alter table public.nv12_diagnostics enable row level security;
revoke all on public.nv12_inbox,public.nv12_audit,public.nv12_rate,public.nv12_diagnostics from public,anon,authenticated;
grant select,insert,update,delete on public.nv12_inbox,public.nv12_audit,public.nv12_rate,public.nv12_diagnostics to service_role;
create or replace function public.nv12_take_quota(p_bucket text,p_limit integer) returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer; begin
 insert into public.nv12_rate as r(bucket,minute,hits) values(p_bucket,date_trunc('minute',now()),1)
 on conflict(bucket,minute) do update set hits=r.hits+1 returning hits into n;
 return n<=p_limit;
end; $$;
create or replace function public.nv12_set_price(p_actor uuid,p_request uuid,p_product text,p_expected numeric,p_price numeric) returns jsonb language plpgsql security invoker set search_path='' as $$
declare oldprice numeric; result jsonb; begin
 if not exists(select 1 from public.profiles where id=p_actor and commercial_role='central_admin' and role='administrador' and status='activo') then raise exception 'Not authorized'; end if;
 if p_price is null or p_price<=0 or p_price>1000000 or round(p_price,2)<>p_price then raise exception 'Invalid price'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||':'||p_request::text,0));
 select detail into result from public.nv12_audit where actor=p_actor and request_id=p_request;
 if found then
  if result->>'product_id' is distinct from p_product or (result->>'new_price')::numeric is distinct from p_price or (result->>'old_price')::numeric is distinct from p_expected then raise exception 'Request ID conflict'; end if;
  return result;
 end if;
 select public_price into oldprice from public.products where id=p_product and status='active' for update;
 if not found or oldprice is distinct from p_expected then raise exception 'Price changed or product unavailable'; end if;
 update public.products set public_price=p_price,payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object('publicPrice',p_price,'unitPriceFixed',p_price),updated_at=now() where id=p_product;
 result:=jsonb_build_object('product_id',p_product,'old_price',oldprice,'new_price',p_price);
 insert into public.nv12_audit(actor,request_id,action,detail) values(p_actor,p_request,'set_public_price',result);
 return result;
end; $$;
revoke all on function public.nv12_take_quota(text,integer),public.nv12_set_price(uuid,uuid,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.nv12_take_quota(text,integer),public.nv12_set_price(uuid,uuid,text,numeric,numeric) to service_role;
-- V12.0.1: operación conjunta, idempotente y con trazabilidad en el inventario existente.
create or replace function public.nv12_apply_command(p_actor uuid,p_request uuid,p_product text,p_kind text,p_expected numeric,p_after numeric)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item record; previous numeric; result jsonb; prior_action text; movement_id text;
begin
 if p_actor is null or p_request is null or p_product is null or p_kind is null or p_kind not in ('price','stock') or p_expected is null or p_after is null then raise exception 'Invalid command'; end if;
 -- Bloquea el perfil durante la operación para impedir cambios concurrentes del rol.
 perform 1 from public.profiles where id=p_actor and commercial_role='central_admin' and role='administrador' and status='activo' for share;
 if not found then raise exception 'Not authorized'; end if;
 if p_expected::text in ('NaN','Infinity','-Infinity') or p_after::text in ('NaN','Infinity','-Infinity') or p_expected<0 or p_after<=0 then raise exception 'Invalid value'; end if;
 if p_kind='price' and (p_after>1000000 or round(p_after,2)<>p_after) then raise exception 'Invalid price'; end if;
 if p_kind='stock' and (p_expected<>trunc(p_expected) or p_after<>trunc(p_after) or p_after-p_expected<=0 or p_after-p_expected>1000000 or p_after>1000000000) then raise exception 'Invalid quantity'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||':'||p_request::text,0));
 select a.detail,a.action into result,prior_action from public.nv12_audit a where actor=p_actor and request_id=p_request;
 if found then
   if prior_action is distinct from (case when p_kind='price' then 'set_public_price' else 'add_stock' end) or result->>'product_id' is distinct from p_product or (result->>'before')::numeric is distinct from p_expected or (result->>'after')::numeric is distinct from p_after then raise exception 'Request ID conflict'; end if;
   return result;
 end if;
 select id,name,public_price,stock into item from public.products where id=p_product and status='active' for update;
 if not found then raise exception 'Product unavailable'; end if;
 previous:=case when p_kind='price' then item.public_price else item.stock end;
 if previous is distinct from p_expected then raise exception 'Value changed'; end if;
 if p_kind='price' then
   update public.products set public_price=p_after,payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object('publicPrice',p_after,'unitPriceFixed',p_after),updated_at=now() where id=p_product;
 else
   movement_id:='nv12-'||p_request::text;
   update public.products set stock=p_after,payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object('stock',p_after,'adminStock',p_after),updated_at=now() where id=p_product;
   insert into public.app_records(store_name,record_id,owner_user_id,visibility,payload)
    values('inventoryMovements',movement_id,p_actor,'private',jsonb_build_object('id',movement_id,'productId',p_product,'productName',item.name,'type','adjustment','qty',p_after-previous,'stockAfter',p_after,'reason','Ingreso por asistente Natura Vida','date',floor(extract(epoch from clock_timestamp())*1000),'syncStatus','cloud','actor',p_actor,'requestId',p_request));
 end if;
 result:=jsonb_build_object('kind',p_kind,'product_id',p_product,'product_name',item.name,'before',previous,'after',p_after,'old_price',case when p_kind='price' then previous end,'new_price',case when p_kind='price' then p_after end,'delta',case when p_kind='stock' then p_after-previous end,'movement_id',movement_id,'actor',p_actor,'request_id',p_request);
 insert into public.nv12_audit(actor,request_id,action,detail) values(p_actor,p_request,case when p_kind='price' then 'set_public_price' else 'add_stock' end,result);
 return result;
end; $$;
revoke all on function public.nv12_apply_command(uuid,uuid,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.nv12_apply_command(uuid,uuid,text,text,numeric,numeric) to service_role;
-- Ruta anterior sigue disponible en el código a través del mismo flujo nuevo; se retira su RPC directa.
revoke all on function public.nv12_set_price(uuid,uuid,text,numeric,numeric) from service_role;
commit;
