-- NATURA VIDA V11.0.2 — Cambiar lo cobrado de una venta ya hecha (marcar saldo / deuda después).
-- adjust_sale_payment_atomic(p_sale_id, p_amount_paid, p_note):
--  * Solo el administrador o quien registró la venta; no sirve en ventas anuladas.
--  * 0 <= cobrado <= total; el saldo y el estado los calcula el servidor.
--  * Si queda saldo, exige nombre real de cliente.
--  * Si la venta ya tiene pagos de cobranza registrados, se rechaza (esos se manejan desde Por cobrar).
--  * Deja registro 'sale:adjust_payment' con el antes y el después.
create or replace function public.adjust_sale_payment_atomic(p_sale_id text, p_amount_paid numeric, p_note text default '')
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_sale public.sales%rowtype;
  v_old_paid numeric;
  v_old_pending numeric;
  v_paid numeric;
  v_pending numeric;
  v_status text;
  v_method text;
  v_client text;
  v_note text := trim(coalesce(p_note, ''));
begin
  if v_user_id is null then raise exception 'Usuario no autenticado'; end if;
  select lower(coalesce(role, '')) into v_role from public.profiles
  where id = v_user_id and lower(coalesce(status, '')) = 'activo';
  if v_role is null then raise exception 'Cuenta pendiente o bloqueada'; end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then raise exception 'Venta no encontrada'; end if;
  if v_role <> 'administrador' and v_sale.seller_user_id is distinct from v_user_id then
    raise exception 'Solo el administrador o quien registró la venta puede cambiar el cobro';
  end if;
  if coalesce(v_sale.payload->>'voided', 'false') = 'true' then raise exception 'La venta está anulada'; end if;

  if exists (
    select 1 from public.app_records r
    where r.store_name = 'receivablePayments'
      and position(p_sale_id in r.payload::text) > 0
      and coalesce(lower(r.payload->>'status'), 'active') not in ('voided', 'void', 'annulled', 'anulado', 'cancelled')
  ) then
    raise exception 'Esta venta ya tiene pagos de cobranza. Registra los nuevos pagos desde Por cobrar';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 or p_amount_paid > v_sale.total then
    raise exception 'El monto cobrado debe estar entre 0 y el total de la venta';
  end if;

  v_old_paid := case when coalesce(v_sale.payload->>'amountPaid', '') ~ '^[0-9]+([.][0-9]+)?$' then (v_sale.payload->>'amountPaid')::numeric else v_sale.total end;
  v_old_pending := round(v_sale.total - v_old_paid, 2);
  v_paid := round(p_amount_paid, 2);
  v_pending := round(v_sale.total - v_paid, 2);
  v_status := case when v_pending <= 0.009 then 'paid' when v_paid > 0 then 'partial' else 'pending' end;
  v_client := lower(trim(coalesce(v_sale.client_name, '')));
  if v_pending > 0.009 and (v_client = '' or v_client = 'cliente ocasional') then
    raise exception 'Para dejar saldo pendiente la venta necesita el nombre real del cliente';
  end if;

  v_method := lower(coalesce(nullif(v_sale.payload->>'paymentMethod', ''), 'cash'));
  if v_pending > 0.009 and v_method in ('qr', 'bank_transfer') then v_method := 'credit'; end if;
  if v_pending > 0.009 and v_paid = 0 then v_method := 'credit'; end if;

  update public.sales
  set payload = payload || jsonb_build_object(
        'paymentMethod', v_method, 'paymentStatus', v_status,
        'amountPaid', v_paid, 'pendingBalance', v_pending,
        'pendingReason', case when v_pending > 0.009 then coalesce(nullif(v_note, ''), 'Saldo pendiente') else '' end,
        'paymentAdjustedAt', (extract(epoch from now()) * 1000)::bigint,
        'paymentAdjustedBy', v_user_id),
      updated_at = now()
  where id = p_sale_id returning * into v_sale;

  insert into public.audit_log(user_id, action, table_name, record_id, details)
  values (v_user_id, 'sale:adjust_payment', 'sales', p_sale_id,
          jsonb_build_object('paidBefore', v_old_paid, 'pendingBefore', v_old_pending, 'paidAfter', v_paid, 'pendingAfter', v_pending, 'note', v_note));
  return to_jsonb(v_sale);
end;
$function$;

revoke all on function public.adjust_sale_payment_atomic(text, numeric, text) from public, anon;
grant execute on function public.adjust_sale_payment_atomic(text, numeric, text) to authenticated;
