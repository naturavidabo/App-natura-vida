-- Aplicar después de nvwh_wholesale.sql. Los pedidos existentes conservan client_id nulo.
begin;
alter table public.nvwh_orders add column client_id text references public.clients(id) on delete set null;
create function public.nvwh_prepare_order_linked(p_id uuid,p_revision integer,p_name text,p_phone text,p_lines jsonb,p_client_id text)
returns public.nvwh_orders language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.nvwh_orders%rowtype; v jsonb; ids integer;
begin
  if u is null or not exists(select from public.profiles p where p.id=u and p.role='administrador' and p.commercial_role='central_admin' and p.status='activo') then raise exception 'Pedido mayorista no autorizado'; end if;
  if p_id is null or p_revision is null or p_revision<0 or char_length(btrim(coalesce(p_name,''))) not between 1 and 120
    or char_length(coalesce(p_phone,''))>40
    or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Revisa cliente, teléfono y productos del pedido'; end if;
  if p_client_id is not null and not exists(select from public.clients c where c.id=p_client_id and c.owner_user_id=u) then
    raise exception 'Selecciona un cliente de tu cuenta';
  end if;
  for v in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(v) is distinct from 'object'
      or coalesce(v->>'id','')='' or char_length(v->>'id')>144
      or coalesce(v->>'qty','') !~ '^[0-9]{1,6}$' or (v->>'qty')::integer<1
      or coalesce(v->>'price','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' or (v->>'price')::numeric<=0
      or not exists(select from public.products p where p.id=v->>'id' and p.status='active')
    then raise exception 'Producto, cantidad o precio no válido'; end if;
  end loop;
  select count(distinct x->>'id') into ids from jsonb_array_elements(p_lines) x;
  if ids<>jsonb_array_length(p_lines) then raise exception 'Productos duplicados'; end if;
  select * into o from public.nvwh_orders where id=p_id and owner_id=u for update;
  if not found then
    if p_revision<>0 then raise exception 'El pedido no existe en esta cuenta'; end if;
    insert into public.nvwh_orders(id,owner_id,name,phone,lines,client_id)
    values(p_id,u,btrim(p_name),btrim(coalesce(p_phone,'')),p_lines,p_client_id) returning * into o;
  else
    if o.status<>'pending' then raise exception 'El pedido ya está cerrado'; end if;
    if o.name=btrim(p_name) and o.phone=btrim(coalesce(p_phone,'')) and o.lines=p_lines and o.client_id is not distinct from p_client_id and p_revision in (o.revision,o.revision-1)
    then return o; end if;
    if o.revision<>p_revision then raise exception 'El pedido cambió en otro dispositivo. Vuelve a abrirlo'; end if;
    update public.nvwh_orders set name=btrim(p_name),phone=btrim(coalesce(p_phone,'')),lines=p_lines,client_id=p_client_id,revision=revision+1,updated_at=now() where id=p_id and owner_id=u returning * into o;
  end if;
  return o;
end; $$;
revoke all on function public.nvwh_prepare_order_linked(uuid,integer,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.nvwh_prepare_order_linked(uuid,integer,text,text,jsonb,text) to authenticated;

create or replace function public.nvwh_guard_completed_sale()
returns trigger language plpgsql security definer set search_path='' as $$
declare o public.nvwh_orders%rowtype; expected jsonb; actual jsonb; expected_total numeric; oid uuid; rev text;
begin
  if new.id not like 'nvwh-%' and not coalesce(new.payload?'wholesaleOrderId',false) then return new; end if;
  if auth.uid() is distinct from new.seller_user_id or not exists(select from public.profiles p where p.id=auth.uid() and p.role='administrador' and p.commercial_role='central_admin' and p.status='activo') then raise exception 'Entrega mayorista no autorizada'; end if;
  if new.id !~ '^nvwh-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Identificador de pedido inválido'; end if;
  oid:=substring(new.id from 6)::uuid;
  select * into o from public.nvwh_orders where id=oid and owner_id=new.seller_user_id for update;
  rev:=new.payload->>'wholesaleRevision';
  if not found or o.status<>'pending' or new.payload->>'wholesaleOrderId' is distinct from oid::text or rev is distinct from o.revision::text
    or new.payload->>'wholesaleDelivered' is distinct from 'true' then raise exception 'Guarda el pedido vigente y confirma que se entregó'; end if;
  if new.sale_type is distinct from 'market' or coalesce(new.payload->>'hasBackorder','false')<>'false' then raise exception 'No alcanza el stock para entregar todo lo marcado'; end if;
  if new.payload->>'paymentStatus' is distinct from 'paid' or lower(btrim(coalesce(new.client_name,''))) is distinct from lower(o.name)
    or right(regexp_replace(coalesce(new.client_phone,''),'[^0-9]','','g'),8) is distinct from right(regexp_replace(o.phone,'[^0-9]','','g'),8)
    or (o.client_id is not null and new.payload->>'clientId' is distinct from o.client_id)
  then raise exception 'Revisa el cliente y el pago completo del pedido'; end if;
  select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'qty')::numeric,'price',(x->>'price')::numeric) order by x->>'id'),sum((x->>'qty')::numeric*(x->>'price')::numeric)
    into expected,expected_total from jsonb_array_elements(o.lines) x;
  if jsonb_typeof(new.payload->'items') is distinct from 'array' then raise exception 'Productos de entrega inválidos'; end if;
  select jsonb_agg(jsonb_build_object('id',x->>'productId','qty',(x->>'qty')::numeric,'price',(x->>'unitPrice')::numeric) order by x->>'productId')
    into actual from jsonb_array_elements(new.payload->'items') x;
  if actual is distinct from expected or new.total is distinct from expected_total then raise exception 'Guarda los cambios de cantidades y precios antes de entregar'; end if;
  select jsonb_agg(jsonb_build_object('id',product_id,'qty',qty) order by product_id) into actual
    from (select product_id,-sum(quantity) qty from public.stock_movements_v7 where order_id=new.id and representative_user_id is null group by product_id) m;
  select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'qty')::numeric) order by x->>'id') into expected from jsonb_array_elements(o.lines) x;
  if actual is distinct from expected then raise exception 'No se pudo verificar el descuento de stock de la entrega'; end if;
  update public.nvwh_orders set status='delivered',sale_id=new.id,revision=revision+1,updated_at=now() where id=oid and owner_id=new.seller_user_id;
  return new;
end; $$;
create function public.nvwh_preserve_paid_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.id like 'nvwh-%' and exists(
    select from public.nvwh_orders o where o.sale_id=old.id and o.status='delivered'
  ) then raise exception 'El pedido ya fue entregado y pagado. Su recibo no se puede modificar ni anular.'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end; $$;
revoke all on function public.nvwh_preserve_paid_receipt() from public,anon,authenticated;
create trigger nvwh_preserve_paid_receipt before update or delete on public.sales
  for each row execute function public.nvwh_preserve_paid_receipt();
notify pgrst, 'reload schema';
commit;
