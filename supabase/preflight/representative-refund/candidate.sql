-- Candidate for an isolated clone only. The evidence importer is not connected.
-- Keep paid history; separately record settled refund and release audit.
begin;
alter table public.nv_rep_receipts drop constraint nv_rep_receipts_state_check;
alter table public.nv_rep_receipts add constraint nv_rep_receipts_state_check
 check (state in ('reserved','dispatched','received','difference','cancelled'));
create schema if not exists nv_refund_private;
revoke all on schema nv_refund_private from public, anon, authenticated;
create table nv_refund_private.refund_evidence (
 order_id text primary key references public.purchase_orders(id),
 payment_receipt text not null check (length(trim(payment_receipt))>0),
 authoritative_source text not null check (authoritative_source ~ '^[a-z0-9_-]{1,50}$'),
 external_ref text not null check (external_ref=trim(external_ref) and length(external_ref) between 1 and 180),
 currency text not null check (currency='BOB'),
 amount numeric not null check (amount>0 and amount=round(amount,2)),
 settled_at timestamptz not null,
 ingested_at timestamptz not null default clock_timestamp(),
 unique(authoritative_source,external_ref)
);
create table nv_refund_private.reserve_releases (
 order_id text primary key references nv_refund_private.refund_evidence(order_id),
 released_by uuid not null references public.profiles(id),
 released_at timestamptz not null,
 quantities jsonb not null
);
alter table nv_refund_private.refund_evidence enable row level security;
alter table nv_refund_private.reserve_releases enable row level security;
revoke all on all tables in schema nv_refund_private from public, anon, authenticated;
-- Importer, when independently integrated, may insert authenticated settled
-- evidence only. No app role can seed proof, edit it, or move money.
create function nv_refund_private.refund_precheck() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.purchase_orders; r public.nv_rep_receipts;
begin
 select * into o from public.purchase_orders where id=new.order_id for update;
 if not found or o.status is distinct from 'paid' or o.payment_status is distinct from 'paid'
  or o.paid_at is null or o.receipt_number is distinct from new.payment_receipt
  or o.total is distinct from new.amount or new.settled_at < o.paid_at or new.settled_at > clock_timestamp()
 then raise exception 'La prueba no corresponde al reembolso total de ese pago'; end if;
 select * into r from public.nv_rep_receipts where order_id=o.id for update;
 if not found or r.state is distinct from 'reserved' or r.dispatched_at is not null or r.received_at is not null
 or r.representative_user_id is distinct from o.representative_user_id
 then raise exception 'Sin reserva vigente anterior al despacho'; end if;
 return new;
end $$;
revoke all on function nv_refund_private.refund_precheck() from public,anon,authenticated;
create trigger verified_refund_precheck before insert on nv_refund_private.refund_evidence
 for each row execute function nv_refund_private.refund_precheck();
create function nv_refund_private.prevent_dispatch_after_refund() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.state='dispatched' and old.state is distinct from new.state
 and exists(select 1 from nv_refund_private.refund_evidence e where e.order_id=new.order_id)
 then raise exception 'No despaches un pedido con reembolso confirmado'; end if;
 return new;
end $$;
revoke all on function nv_refund_private.prevent_dispatch_after_refund() from public,anon,authenticated;
create trigger no_dispatch_after_refund before update of state on public.nv_rep_receipts
 for each row execute function nv_refund_private.prevent_dispatch_after_refund();
create function public.nv_rep_cancel_refunded_v1(p_order_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.purchase_orders; r public.nv_rep_receipts; e nv_refund_private.refund_evidence;
 moves jsonb; expected_qty jsonb; k text; restored numeric; ts timestamptz;
begin
 if auth.uid() is null or not exists(select 1 from public.profiles p
 where p.id=auth.uid() and p.status='activo' and p.role='administrador' and p.commercial_role='central_admin')
 then raise exception 'Solo administración central puede liberar una reserva'; end if;
 select * into o from public.purchase_orders where id=p_order_id for update;
 if not found then raise exception 'Pedido no encontrado'; end if;
 if o.status='cancelled' and exists(select 1 from nv_refund_private.reserve_releases l where l.order_id=o.id)
 then return jsonb_build_object('status','cancelled','refundStatus','verified','alreadyReleased',true); end if;
 if o.status is distinct from 'paid' or o.payment_status is distinct from 'paid' or o.paid_at is null
 then raise exception 'El pedido no tiene un pago activo'; end if;
 select * into r from public.nv_rep_receipts where order_id=o.id for update;
 if not found or r.state is distinct from 'reserved' or r.dispatched_at is not null or r.received_at is not null
  or r.representative_user_id is distinct from o.representative_user_id
 then raise exception 'Sin reserva vigente anterior al despacho'; end if;
 select * into e from nv_refund_private.refund_evidence where order_id=o.id;
 if not found or e.payment_receipt is distinct from o.receipt_number or e.amount is distinct from o.total
  or e.settled_at < o.paid_at
 then raise exception 'No hay un reembolso total verificado para este pago'; end if;
 select jsonb_object_agg(m.product_id,m.qty) into moves from
  (select product_id,sum(quantity) qty from public.stock_movements_v7
   where order_id=o.id and representative_user_id=o.representative_user_id
   and movement_type='payment_reserved_central' group by product_id) m;
 select jsonb_object_agg(x.key,x.value->'quantity') into expected_qty from jsonb_each(r.expected) x;
 if moves is null or moves is distinct from expected_qty or exists(
  select 1 from jsonb_each_text(moves) x where x.value::numeric <= 0 or x.value::numeric <> trunc(x.value::numeric))
 then raise exception 'La reserva no coincide con los movimientos registrados'; end if;
 ts:=clock_timestamp();
 insert into nv_refund_private.reserve_releases(order_id,released_by,released_at,quantities)
 values(o.id,auth.uid(),ts,moves);
 for k in select jsonb_object_keys(moves) order by 1 loop
  update public.products set stock=stock+(moves->>k)::numeric,updated_at=ts where id=k returning stock into restored;
  if not found or restored is null then raise exception 'No se pudo restaurar el producto reservado'; end if;
  insert into public.stock_movements_v7(product_id,representative_user_id,order_id,movement_type,quantity,central_stock_after,created_by,metadata)
  values(k,o.representative_user_id,o.id,'verified_refund_released_central',(moves->>k)::numeric,restored,auth.uid(),jsonb_build_object('verification','settled'));
 end loop;
 update public.nv_rep_receipts set state='cancelled' where order_id=o.id;
 update public.purchase_orders set status='cancelled',cancelled_at=ts,updated_at=ts,updated_by=auth.uid(),
 payload=coalesce(payload,'{}')||jsonb_build_object('status','cancelled','refundStatus','verified','reserveReleasedAt',ts)
 where id=o.id;
 return jsonb_build_object('status','cancelled','refundStatus','verified','alreadyReleased',false);
end $$;
revoke all on function public.nv_rep_cancel_refunded_v1(text) from public,anon,authenticated;
grant execute on function public.nv_rep_cancel_refunded_v1(text) to authenticated;
commit;
