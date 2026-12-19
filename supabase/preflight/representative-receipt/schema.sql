-- Candidate only. Do not install in production or in the reduced preview schema.
create table public.nv_rep_receipts (
  order_id text primary key references public.purchase_orders(id),
  representative_user_id uuid not null references public.profiles(id),
  expected jsonb not null,
  state text not null default 'reserved' check (state in ('reserved','dispatched','received','difference')),
  dispatched_at timestamptz, dispatched_by uuid,
  received_at timestamptz, received jsonb, note text not null default ''
);
create table public.nv_rep_stock_reports (
  id uuid primary key,
  representative_user_id uuid not null references public.profiles(id),
  product_id text not null references public.products(id),
  expected numeric not null,
  counted numeric not null check (counted between 0 and 1000000 and counted=trunc(counted)),
  note text not null check (length(note) between 1 and 500),
  state text not null default 'pending' check (state in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz, reviewed_by uuid
);
alter table public.nv_rep_receipts enable row level security;
alter table public.nv_rep_stock_reports enable row level security;
revoke all on public.nv_rep_receipts, public.nv_rep_stock_reports from public, anon, authenticated;
grant select on public.nv_rep_receipts, public.nv_rep_stock_reports to authenticated;

create function public.nv_rep_active_for_receipt() returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from public.profiles
    where id=auth.uid() and status='activo' and role='representante'
      and commercial_role in ('regional_admin','regional_advanced','commercial_representative'));
$$;
revoke all on function public.nv_rep_active_for_receipt() from public, anon;
grant execute on function public.nv_rep_active_for_receipt() to authenticated;

create policy nv_rep_receipts_read on public.nv_rep_receipts for select to authenticated
using ((representative_user_id=(select auth.uid()) and (select public.nv_rep_active_for_receipt()))
or (select public.is_admin_v7()));
create policy nv_rep_stock_reports_read on public.nv_rep_stock_reports for select to authenticated
using ((representative_user_id=(select auth.uid()) and (select public.nv_rep_active_for_receipt()))
or (select public.is_admin_v7()));

create function public.nv_rep_dispatch(p_order_id text) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_state text;
begin
  if not public.is_admin_v7() then raise exception 'Solo el administrador despacha'; end if;
  perform 1 from public.purchase_orders where id=p_order_id and payment_status='paid' and status='paid' for update;
  if not found then raise exception 'El pedido no está pagado'; end if;
  select state into v_state from public.nv_rep_receipts where order_id=p_order_id for update;
  if not found then raise exception 'El pedido no está en el flujo nuevo de recepción'; end if;
  if v_state<>'reserved' then return v_state; end if;
  update public.nv_rep_receipts set state='dispatched',dispatched_by=auth.uid(),dispatched_at=now() where order_id=p_order_id;
  return 'dispatched';
end $$;

create function public.nv_rep_receive(p_order_id text,p_received jsonb,p_note text default '') returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.nv_rep_receipts; k text; v_expected numeric; v_qty numeric;
        v_cost numeric; v_stock numeric; v_difference boolean:=false; v_note text:=trim(coalesce(p_note,''));
begin
  if not public.nv_rep_active_for_receipt() then raise exception 'Representante activo requerido'; end if;
  perform 1 from public.purchase_orders where id=p_order_id and representative_user_id=auth.uid() and payment_status='paid' and status='paid' for update;
  if not found then raise exception 'No hay recepción pendiente para ese pedido'; end if;
  select * into r from public.nv_rep_receipts where order_id=p_order_id and representative_user_id=auth.uid() for update;
  if not found then raise exception 'No hay recepción pendiente para ese pedido'; end if;
  if r.state in ('received','difference') then
    if r.received=p_received and r.note=v_note then return r.state; end if;
    raise exception 'La recepción ya fue registrada';
  end if;
  if r.state<>'dispatched' then raise exception 'Primero se confirma el despacho'; end if;
  if jsonb_typeof(p_received) is distinct from 'object' or length(v_note)>500 then raise exception 'Recepción inválida'; end if;
  if exists(select 1 from jsonb_object_keys(p_received) a where not r.expected ? a)
     or exists(select 1 from jsonb_object_keys(r.expected) a where not p_received ? a) then
    raise exception 'Confirma las cantidades de todos los productos del pedido';
  end if;
  for k in select jsonb_object_keys(r.expected) order by 1 loop
    if jsonb_typeof(p_received->k) is distinct from 'number' then raise exception 'Cantidad inválida'; end if;
    v_qty:=(p_received->>k)::numeric; v_expected:=(r.expected->k->>'quantity')::numeric;
    if v_qty<0 or v_qty<>trunc(v_qty) or v_qty>v_expected then raise exception 'Cantidad recibida fuera del pedido'; end if;
    v_difference:=v_difference or v_qty<v_expected;
  end loop;
  if v_difference and v_note='' then raise exception 'Explica qué no llegó o llegó dañado'; end if;
  for k in select jsonb_object_keys(r.expected) order by 1 loop
    v_qty:=(p_received->>k)::numeric;
    if v_qty=0 then continue; end if;
    v_cost:=(r.expected->k->>'unit_cost')::numeric;
    insert into public.representative_stock as s(representative_user_id,product_id,stock,acquisition_cost,updated_at)
      values(auth.uid(),k,v_qty,round(v_cost,2),now())
      on conflict(representative_user_id,product_id) do update set
      acquisition_cost=round((s.stock*s.acquisition_cost+excluded.stock*v_cost)/(s.stock+excluded.stock),2),
      stock=s.stock+excluded.stock,updated_at=now() returning stock into v_stock;
    insert into public.stock_movements_v7(product_id,representative_user_id,order_id,movement_type,quantity,representative_stock_after,created_by)
      values(k,auth.uid(),p_order_id,'representative_receipt',v_qty,v_stock,auth.uid());
  end loop;
  v_note:=trim(v_note);
  update public.nv_rep_receipts set state=case when v_difference then 'difference' else 'received' end,
    received=p_received,received_at=now(),note=v_note where order_id=p_order_id returning state into r.state;
  return r.state;
end $$;

create function public.nv_rep_report_stock(p_id uuid,p_product text,p_counted numeric,p_note text) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.nv_rep_stock_reports; v_now numeric; v_note text:=trim(coalesce(p_note,''));
begin
  if not public.nv_rep_active_for_receipt() then raise exception 'Representante activo requerido'; end if;
  if p_id is null or p_counted is null or p_counted<0 or p_counted>1000000 or p_counted<>trunc(p_counted)
    or length(v_note) not between 1 and 500 then raise exception 'Indica el conteo real y el motivo'; end if;
  if not exists(select 1 from public.products where id=p_product and status='active') then raise exception 'Producto no disponible'; end if;
  select stock into v_now from public.representative_stock where representative_user_id=auth.uid() and product_id=p_product;
  insert into public.nv_rep_stock_reports(id,representative_user_id,product_id,expected,counted,note)
    values(p_id,auth.uid(),p_product,coalesce(v_now,0),p_counted,v_note) on conflict(id) do nothing;
  select * into r from public.nv_rep_stock_reports where id=p_id and representative_user_id=auth.uid();
  if not found or r.product_id<>p_product or r.counted<>p_counted or r.note<>v_note then raise exception 'Solicitud no coincide'; end if;
  return r.state;
end $$;

create function public.nv_rep_review_stock(p_id uuid,p_approve boolean) returns text
language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.nv_rep_stock_reports; v_current numeric; v_delta numeric;
begin
  if not public.is_admin_v7() or p_approve is null then raise exception 'Solo el administrador revisa diferencias'; end if;
  select * into r from public.nv_rep_stock_reports where id=p_id for update;
  if not found then raise exception 'Reporte no encontrado'; end if;
  if r.state<>'pending' then return r.state; end if;
  if p_approve then
    insert into public.representative_stock(representative_user_id,product_id,stock,acquisition_cost,updated_at)
      values(r.representative_user_id,r.product_id,0,0,now()) on conflict do nothing;
    select stock into v_current from public.representative_stock
      where representative_user_id=r.representative_user_id and product_id=r.product_id for update;
    if v_current<>r.expected then raise exception 'El stock cambió; solicita otro conteo antes de aprobar'; end if;
    v_delta:=r.counted-v_current;
    if v_delta<>0 then
      update public.representative_stock set stock=r.counted,updated_at=now()
        where representative_user_id=r.representative_user_id and product_id=r.product_id;
      insert into public.representative_stock_movements(movement_id,representative_user_id,product_id,delta,created_by)
        values(r.id,r.representative_user_id,r.product_id,v_delta,auth.uid());
    end if;
  end if;
  update public.nv_rep_stock_reports set state=case when p_approve then 'approved' else 'rejected' end,
    reviewed_by=auth.uid(),reviewed_at=now() where id=p_id returning state into r.state;
  return r.state;
end $$;

revoke all on function public.nv_rep_dispatch(text),public.nv_rep_receive(text,jsonb,text),
 public.nv_rep_report_stock(uuid,text,numeric,text),public.nv_rep_review_stock(uuid,boolean) from public,anon;
grant execute on function public.nv_rep_dispatch(text),public.nv_rep_receive(text,jsonb,text),
 public.nv_rep_report_stock(uuid,text,numeric,text),public.nv_rep_review_stock(uuid,boolean) to authenticated;
revoke execute on function public.adjust_representative_stock(uuid,text,numeric) from public,anon,authenticated;
revoke insert,update,delete,truncate on public.representative_stock,public.representative_stock_movements from public,anon,authenticated;
