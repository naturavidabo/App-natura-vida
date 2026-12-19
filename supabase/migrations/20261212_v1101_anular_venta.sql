-- NATURA VIDA V11.0.1 — Anulación de ventas con devolución exacta de stock.
-- Qué hace void_sale_atomic(p_sale_id, p_reason):
--  1. Solo el administrador o quien registró la venta puede anularla; el motivo es obligatorio.
--  2. Devuelve al inventario exactamente lo que descontó la venta, leyendo stock_movements_v7
--     (central si fue venta del administrador, personal si fue de un representante) y deja un movimiento de reversa.
--  3. Bloquea si la venta tiene pagos de cobranza registrados (primero se anulan esos pagos).
--  4. No borra la venta: la marca payload.voided=true (queda para auditoría) y registra 'sale:void' en audit_log.
--  5. Es idempotente: anular dos veces no devuelve stock dos veces.
--  6. Ventas ligadas a un punto de stock (stock_point_id / stock_owner_user_id) no se anulan desde aquí.
-- Ventas históricas sin movimientos de stock se marcan anuladas sin tocar inventario (stockRestored=false).

create or replace function public.void_sale_atomic(p_sale_id text, p_reason text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_sale public.sales%rowtype;
  v_mov record;
  v_after numeric;
  v_restored integer := 0;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if v_user_id is null then raise exception 'Usuario no autenticado'; end if;

  select lower(coalesce(role, '')) into v_role
  from public.profiles
  where id = v_user_id and lower(coalesce(status, '')) = 'activo';
  if v_role is null then raise exception 'Cuenta pendiente o bloqueada'; end if;

  if length(v_reason) < 3 then raise exception 'Escribe el motivo de la anulación'; end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then raise exception 'Venta no encontrada'; end if;

  if v_role <> 'administrador' and v_sale.seller_user_id is distinct from v_user_id then
    raise exception 'Solo el administrador o quien registró la venta puede anularla';
  end if;

  if coalesce(v_sale.payload->>'voided', 'false') = 'true' then
    return to_jsonb(v_sale);
  end if;

  if v_sale.stock_point_id is not null or v_sale.stock_owner_user_id is not null then
    raise exception 'Esta venta descontó de un punto de stock vinculado y todavía no se puede anular desde la app';
  end if;

  if exists (
    select 1 from public.app_records r
    where r.store_name = 'receivablePayments'
      and position(p_sale_id in r.payload::text) > 0
      and coalesce(lower(r.payload->>'status'), 'active') not in ('voided', 'void', 'annulled', 'anulado', 'cancelled')
  ) then
    raise exception 'Esta venta tiene pagos de cobranza registrados. Anula primero esos pagos';
  end if;

  for v_mov in
    select * from public.stock_movements_v7
    where order_id = p_sale_id
      and movement_type in ('admin_cash_sale', 'representative_cash_sale')
      and quantity < 0
  loop
    v_after := null;
    if v_mov.representative_user_id is null then
      update public.products
      set stock = stock - v_mov.quantity, updated_at = now()
      where id = v_mov.product_id
      returning stock into v_after;
      if v_after is null then raise exception 'No se encontró el producto % para devolver el stock', v_mov.product_id; end if;
      insert into public.stock_movements_v7(
        product_id, representative_user_id, order_id, movement_type, quantity,
        central_stock_after, representative_stock_after, created_by, metadata
      ) values (
        v_mov.product_id, null, p_sale_id, 'admin_sale_void', -v_mov.quantity,
        v_after, null, v_user_id, jsonb_build_object('reason', v_reason)
      );
    else
      update public.representative_stock
      set stock = stock - v_mov.quantity, updated_at = now()
      where representative_user_id = v_mov.representative_user_id and product_id = v_mov.product_id
      returning stock into v_after;
      if v_after is null then raise exception 'No se encontró el inventario del representante para devolver el stock'; end if;
      insert into public.stock_movements_v7(
        product_id, representative_user_id, order_id, movement_type, quantity,
        central_stock_after, representative_stock_after, created_by, metadata
      ) values (
        v_mov.product_id, v_mov.representative_user_id, p_sale_id, 'representative_sale_void', -v_mov.quantity,
        null, v_after, v_user_id, jsonb_build_object('reason', v_reason)
      );
    end if;
    v_restored := v_restored + 1;
  end loop;

  update public.sales
  set payload = payload || jsonb_build_object(
        'voided', true,
        'voidedAt', (extract(epoch from now()) * 1000)::bigint,
        'voidedBy', v_user_id,
        'voidReason', v_reason,
        'paymentStatus', 'voided',
        'pendingBalance', 0,
        'stockRestored', v_restored > 0
      ),
      updated_at = now()
  where id = p_sale_id
  returning * into v_sale;

  insert into public.audit_log(user_id, action, table_name, record_id, details)
  values (v_user_id, 'sale:void', 'sales', p_sale_id,
          jsonb_build_object('reason', v_reason, 'total', v_sale.total, 'stockLinesRestored', v_restored));

  return to_jsonb(v_sale);
end;
$function$;

revoke all on function public.void_sale_atomic(text, text) from public, anon;
grant execute on function public.void_sale_atomic(text, text) to authenticated;
