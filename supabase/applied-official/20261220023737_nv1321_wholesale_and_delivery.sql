set local lock_timeout='3s';
create table public.nvwh_orders (
 id uuid primary key,owner_id uuid not null references auth.users(id),
 name text not null check(char_length(name) between 1 and 120),
 phone text not null check(char_length(phone)<=40),lines jsonb not null,
 status text not null default 'pending' check(status in ('pending','delivered','cancelled')),
 revision integer not null default 1,sale_id text unique references public.sales(id),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 client_id text references public.clients(id) on delete set null
);
alter table public.nvwh_orders enable row level security;
revoke all on public.nvwh_orders from public,anon,authenticated;
grant select on public.nvwh_orders to authenticated;
create policy nvwh_read_own on public.nvwh_orders for select to authenticated
 using(owner_id=(select auth.uid()) and exists(select from public.profiles p where p.id=(select auth.uid()) and p.role='administrador' and p.commercial_role='central_admin' and p.status='activo'));
create index nvwh_owner_status_updated on public.nvwh_orders(owner_id,status,updated_at desc);
create function public.nvwh_prepare_order_linked(p_id uuid,p_revision integer,p_name text,p_phone text,p_lines jsonb,p_client_id text)
returns public.nvwh_orders language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.nvwh_orders%rowtype; v jsonb; ids integer;
begin
 perform 1 from public.profiles p where p.id=u and p.role='administrador' and p.commercial_role='central_admin' and p.status='activo' for share;
 if not found then raise exception 'Pedido mayorista no autorizado'; end if;
 if p_id is null or p_revision is null or p_revision<0 or char_length(btrim(coalesce(p_name,''))) not between 1 and 120
 or char_length(coalesce(p_phone,''))>40 or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Revisa cliente, teléfono y productos del pedido'; end if;
 if p_client_id is not null and not exists(select from public.clients c where c.id=p_client_id and c.owner_user_id=u) then raise exception 'Selecciona un cliente de tu cuenta'; end if;
 for v in select value from jsonb_array_elements(p_lines) loop
 if jsonb_typeof(v) is distinct from 'object' or coalesce(v->>'id','')='' or char_length(v->>'id')>144
 or coalesce(v->>'qty','') !~ '^[0-9]{1,6}$' or (v->>'qty')::integer<1
 or coalesce(v->>'price','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' or (v->>'price')::numeric<=0
 or not exists(select from public.products p where p.id=v->>'id' and p.status='active')
 then raise exception 'Producto, cantidad o precio no válido'; end if;
 end loop;
 select count(distinct x->>'id') into ids from jsonb_array_elements(p_lines) x;
 if ids<>jsonb_array_length(p_lines) then raise exception 'Productos duplicados'; end if;
 perform pg_advisory_xact_lock(hashtextextended('nvwh:'||p_id::text,0));
 select * into o from public.nvwh_orders where id=p_id and owner_id=u for update;
 if not found then
 if p_revision<>0 then raise exception 'El pedido no existe en esta cuenta'; end if;
 insert into public.nvwh_orders(id,owner_id,name,phone,lines,client_id) values(p_id,u,btrim(p_name),btrim(coalesce(p_phone,'')),p_lines,p_client_id) returning * into o;
 else
 if o.status<>'pending' then raise exception 'El pedido ya está cerrado'; end if;
 if o.name=btrim(p_name) and o.phone=btrim(coalesce(p_phone,'')) and o.lines=p_lines and o.client_id is not distinct from p_client_id and p_revision in (o.revision,o.revision-1) then return o; end if;
 if o.revision<>p_revision then raise exception 'El pedido cambió en otro dispositivo. Vuelve a abrirlo'; end if;
 update public.nvwh_orders set name=btrim(p_name),phone=btrim(coalesce(p_phone,'')),lines=p_lines,client_id=p_client_id,revision=revision+1,updated_at=now() where id=p_id and owner_id=u returning * into o;
 end if;
 return o;
end; $$;
revoke all on function public.nvwh_prepare_order_linked(uuid,integer,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.nvwh_prepare_order_linked(uuid,integer,text,text,jsonb,text) to authenticated;
create function public.nvwh_prepare_order(p_id uuid,p_revision integer,p_name text,p_phone text,p_lines jsonb)
returns public.nvwh_orders language sql security invoker set search_path='' as $$
select public.nvwh_prepare_order_linked(p_id,p_revision,p_name,p_phone,p_lines,null);
$$;
revoke all on function public.nvwh_prepare_order(uuid,integer,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.nvwh_prepare_order(uuid,integer,text,text,jsonb) to authenticated;
create function public.nvwh_cancel_order(p_id uuid,p_revision integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.nvwh_orders%rowtype;
begin
 perform 1 from public.profiles p where p.id=u and p.role='administrador' and p.commercial_role='central_admin' and p.status='activo' for share;
 if not found then raise exception 'Pedido mayorista no autorizado'; end if;
 select * into o from public.nvwh_orders where id=p_id and owner_id=u for update;
 if not found then raise exception 'No se encontró el pedido'; end if;
 if o.status='cancelled' then return true; end if;
 if o.status<>'pending' or o.revision is distinct from p_revision then raise exception 'El pedido cambió o ya fue entregado'; end if;
 update public.nvwh_orders set status='cancelled',revision=revision+1,updated_at=now() where id=p_id and owner_id=u;
 return true;
end; $$;
revoke all on function public.nvwh_cancel_order(uuid,integer) from public,anon,authenticated;
grant execute on function public.nvwh_cancel_order(uuid,integer) to authenticated;
create or replace function public.nv131_delivery_readiness_snapshot()
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare pending jsonb; all_balances jsonb; catalog jsonb;
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and status='activo' and role='administrador' and commercial_role='central_admin') then raise exception 'Solo administración central' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'created_at',o.created_at,'lines',o.lines) order by o.created_at,o.id),'[]'::jsonb)
 into pending from (select id,name,created_at,lines from public.nvwh_orders where owner_id=auth.uid() and status='pending' and sale_id is null order by created_at,id limit 301) o;
 if jsonb_array_length(pending)>300 then return jsonb_build_object('complete',false); end if;
 if jsonb_array_length(pending)=0 then return jsonb_build_object('complete',true,'orders',pending,'products','{}'::jsonb,'checkedAt',statement_timestamp()); end if;
 all_balances:=public.nv131_inventory_balance();
 with wanted as (select distinct line->>'id' as id from jsonb_array_elements(pending) o cross join lateral jsonb_array_elements(case when jsonb_typeof(o->'lines')='array' then o->'lines' else '[]'::jsonb end) line)
 select coalesce(jsonb_object_agg(p.id,jsonb_build_object('name',p.name,'available',all_balances->p.id)),'{}'::jsonb) into catalog from wanted join public.products p on p.id=wanted.id where p.status='active';
 return jsonb_build_object('complete',true,'orders',pending,'products',catalog,'checkedAt',statement_timestamp());
end; $$;
revoke all on function public.nv131_delivery_readiness_snapshot() from public,anon,authenticated;
grant execute on function public.nv131_delivery_readiness_snapshot() to authenticated;
notify pgrst,'reload schema';