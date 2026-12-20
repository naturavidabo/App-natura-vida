-- CANDIDATA: sólo staging, después de v12_agent_schema.sql y RPC de ventas V11.
begin;
create table if not exists public.nv123_orders (
 inbox_id uuid primary key references public.nv12_inbox(id),
 state text not null check(state in ('quoted','confirmed','cancelled','sold')),
 quote jsonb not null, revision integer not null default 1,
 actor uuid not null, sale_id text unique, updated_at timestamptz not null default now()
);
alter table public.nv123_orders enable row level security;
revoke all on public.nv123_orders from public,anon,authenticated;
grant select,insert,update on public.nv123_orders to service_role;
create or replace function public.nv123_transition(p_actor uuid,p_id uuid,p_action text,p_revision integer,p_quote jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare src public.nv12_inbox%rowtype; ord public.nv123_orders%rowtype; item jsonb; prod record; total numeric:=0; expected jsonb; next_state text;
begin
 perform 1 from public.profiles where id=p_actor and commercial_role='central_admin' and role='administrador' and status='activo' for share;
 if not found then raise exception 'Not authorized'; end if;
 select * into src from public.nv12_inbox where id=p_id for update;
 if not found then raise exception 'Request unavailable'; end if;
 select * into ord from public.nv123_orders where inbox_id=p_id for update;
 if coalesce(ord.revision,0)<>p_revision then raise exception 'Revision changed'; end if;
 if p_action='quote' then
  if ord.state is not null and ord.state<>'quoted' then raise exception 'Invalid state'; end if;
  if p_quote is null or jsonb_typeof(p_quote->'items') is distinct from 'array' or jsonb_array_length(p_quote->'items') not between 1 and 20 then raise exception 'Invalid quote'; end if;
  if src.channel='web' then
   if p_quote->>'name' is distinct from src.data->>'name' or p_quote->>'phone' is distinct from src.data->>'phone' then raise exception 'Customer mismatch'; end if;
   select jsonb_agg(jsonb_build_object('id',x->>'id','quantity',x->'quantity') order by x->>'id') into expected from jsonb_array_elements(src.data->'items') x;
   if expected is distinct from (select jsonb_agg(jsonb_build_object('id',x->>'id','quantity',x->'quantity') order by x->>'id') from jsonb_array_elements(p_quote->'items') x) then raise exception 'Items mismatch'; end if;
  elsif src.channel='whatsapp' then
   if p_quote->>'phone' is distinct from src.data->>'from' then raise exception 'Customer mismatch'; end if;
  else raise exception 'Invalid channel'; end if;
  next_state:='quoted';
 elsif p_action='confirm' then
  if ord.state is distinct from 'quoted' then raise exception 'Invalid state'; end if;
  p_quote:=ord.quote; next_state:='confirmed';
 elsif p_action='cancel' then
  if ord.state is null or ord.state not in ('quoted','confirmed') then raise exception 'Invalid state'; end if;
  p_quote:=ord.quote; next_state:='cancelled';
 else raise exception 'Invalid action'; end if;
 if p_action<>'cancel' then
  if (select count(distinct x->>'id') from jsonb_array_elements(p_quote->'items') x)<>jsonb_array_length(p_quote->'items') then raise exception 'Duplicate products'; end if;
  for item in select value from jsonb_array_elements(p_quote->'items') order by value->>'id' loop
   if coalesce(item->>'quantity','') !~ '^[0-9]+$' or (item->>'quantity')::numeric not between 1 and 100 then raise exception 'Invalid quantity'; end if;
   select id,public_price,stock into prod from public.products where id=item->>'id' and status='active' for share;
   if not found or prod.public_price is null or prod.stock is null or prod.public_price<=0 or prod.stock<(item->>'quantity')::numeric or round(prod.public_price,2) is distinct from (item->>'unit_price')::numeric then raise exception 'Price or stock changed'; end if;
   total:=total+round(prod.public_price,2)*(item->>'quantity')::numeric;
  end loop;
  if total is distinct from (p_quote->>'total')::numeric then raise exception 'Invalid total'; end if;
 end if;
 insert into public.nv123_orders(inbox_id,state,quote,revision,actor) values(p_id,next_state,p_quote,p_revision+1,p_actor)
 on conflict(inbox_id) do update set state=excluded.state,quote=excluded.quote,revision=excluded.revision,actor=excluded.actor,updated_at=now() returning * into ord;
 update public.nv12_inbox set status='reviewed' where id=p_id;
 insert into public.nv12_audit(actor,request_id,action,detail) values(p_actor,gen_random_uuid(),'commercial_'||p_action,jsonb_build_object('inbox_id',p_id,'revision',ord.revision,'state',ord.state,'total',ord.quote->'total'));
 return to_jsonb(ord);
end; $$;
revoke all on function public.nv123_transition(uuid,uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.nv123_transition(uuid,uuid,text,integer,jsonb) to service_role;
-- La venta existente y el enlace se confirman en la MISMA transacción. Una venta común no cambia.
-- El trigger es invoker: register_sale_atomic ya corre con sus privilegios existentes.
create or replace function public.nv123_link_sale() returns trigger language plpgsql security invoker set search_path='' as $$
declare ord public.nv123_orders%rowtype; expected jsonb; actual jsonb; pid uuid;
begin
 if new.id not like 'nv123-%' then return new; end if;
 if new.id !~ '^nv123-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid commercial ID'; end if;
 pid:=substring(new.id from 7)::uuid;
 if auth.uid() is distinct from new.seller_user_id or not exists(select 1 from public.profiles where id=new.seller_user_id and commercial_role='central_admin' and role='administrador' and status='activo') then raise exception 'Not authorized'; end if;
 select * into ord from public.nv123_orders where inbox_id=pid for update;
 if not found or ord.state<>'confirmed' then raise exception 'Order not confirmed'; end if;
 if new.total is distinct from (ord.quote->>'total')::numeric or regexp_replace(coalesce(new.client_phone,''),'[^0-9]','','g') is distinct from regexp_replace(ord.quote->>'phone','[^0-9]','','g') or lower(trim(new.client_name)) is distinct from lower(trim(ord.quote->>'name')) or new.sale_type<>'unit' or coalesce(new.payload->>'hasBackorder','false')<>'false' then raise exception 'Sale differs from quote or stock unavailable'; end if;
 select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'quantity')::numeric,'price',(x->>'unit_price')::numeric) order by x->>'id') into expected from jsonb_array_elements(ord.quote->'items') x;
 select jsonb_agg(jsonb_build_object('id',x->>'productId','qty',(x->>'qty')::numeric,'price',(x->>'unitPrice')::numeric) order by x->>'productId') into actual from jsonb_array_elements(new.payload->'items') x;
 if actual is distinct from expected then raise exception 'Items differ from quote'; end if;
 -- Verificar que el movimiento central de la RPC realmente descontó las cantidades.
 select jsonb_agg(jsonb_build_object('id',product_id,'qty',qty) order by product_id) into actual from (select product_id,-sum(quantity) qty from public.stock_movements_v7 where order_id=new.id and representative_user_id is null group by product_id) m;
 select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'quantity')::numeric) order by x->>'id') into expected from jsonb_array_elements(ord.quote->'items') x;
 if actual is distinct from expected then raise exception 'Stock movement mismatch'; end if;
 update public.nv123_orders set state='sold',sale_id=new.id,revision=revision+1,actor=new.seller_user_id,updated_at=now() where inbox_id=pid;
 insert into public.nv12_audit(actor,request_id,action,detail) values(new.seller_user_id,gen_random_uuid(),'commercial_sold',jsonb_build_object('inbox_id',pid,'sale_id',new.id));
 return new;
end; $$;
revoke all on function public.nv123_link_sale() from public,anon,authenticated;
drop trigger if exists nv123_link_sale on public.sales;
create trigger nv123_link_sale after insert on public.sales for each row execute function public.nv123_link_sale();
commit;
