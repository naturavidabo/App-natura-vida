-- CANDIDATA: sólo staging compatible con V11.0.3; comparar definición real antes de aplicar.
-- No aplicar sobre producción.
begin;
create or replace function public.register_sale_atomic(p_sale jsonb, p_items jsonb)
 returns jsonb language plpgsql security definer set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text; v_sale_id text; v_item jsonb; v_product_id text; v_qty numeric;
  v_created_at timestamptz := now();
  v_sale public.sales%rowtype;
  v_total numeric; v_method text; v_paid numeric; v_pending numeric; v_status text; v_client text;
  v_back jsonb;
begin
  if v_user_id is null then raise exception 'Usuario no autenticado'; end if;
  select lower(coalesce(role,'')) into v_role from public.profiles where id=v_user_id and lower(coalesce(status,''))='activo' for share;
  if v_role is null then raise exception 'Cuenta pendiente o bloqueada'; end if;
  v_sale_id := nullif(trim(p_sale->>'id'),'');
  if v_sale_id is null then raise exception 'Venta sin identificador'; end if;
  -- Serialize retries before stock changes; never disclose another seller's record.
  perform pg_advisory_xact_lock(hashtextextended('nv_sale:'||v_sale_id,0));
  select * into v_sale from public.sales where id=v_sale_id;
  if found then
    if v_sale.seller_user_id is distinct from v_user_id then raise exception 'Venta no disponible'; end if;
    return to_jsonb(v_sale);
  end if;
  if coalesce(p_sale->>'total','') !~ '^[0-9]+([.][0-9]+)?$' then raise exception 'Total de venta inválido'; end if;
  v_total := (p_sale->>'total')::numeric;
  if v_total <= 0 then raise exception 'El total de la venta debe ser mayor a cero'; end if;

  v_method := lower(coalesce(nullif(p_sale->>'paymentMethod',''),'cash'));
  if v_method not in ('cash','qr','credit','bank_transfer') then raise exception 'Forma de pago no admitida'; end if;
  if coalesce(p_sale->>'amountPaid','') ~ '^[0-9]+([.][0-9]+)?$' then v_paid := (p_sale->>'amountPaid')::numeric;
  elsif p_sale ? 'amountPaid' then raise exception 'Importe cobrado inválido';
  else v_paid := case when v_method='credit' then 0 else v_total end; end if;
  if v_paid < 0 or v_paid > v_total then raise exception 'El monto cobrado no puede superar el total'; end if;
  v_pending := round(v_total - v_paid, 2);
  v_status := case when v_pending<=0.009 then 'paid' when v_paid>0 then 'partial' else 'pending' end;
  v_client := lower(trim(coalesce(p_sale->>'clientName','')));
  if v_pending>0.009 and (v_client='' or v_client='cliente ocasional') then raise exception 'Una venta con saldo pendiente requiere el nombre del cliente'; end if;
  if v_method in ('qr','bank_transfer') and v_pending>0.009 then raise exception 'El pago por QR o transferencia debe cobrarse completo'; end if;

  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'La venta no contiene productos'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := nullif(trim(v_item->>'product_id'),'');
    if coalesce(v_item->>'qty','') !~ '^[0-9]+$' then raise exception 'Cantidad inválida'; end if;
    v_qty := (v_item->>'qty')::numeric;
    if v_product_id is null or v_qty<=0 or v_qty<>trunc(v_qty) then raise exception 'Producto o cantidad inválida'; end if;
  end loop;

  -- Descuenta lo que haya; lo que falte queda registrado como "por entregar" (no se rechaza la venta).
  v_back := public.nv11_apply_sale_stock(v_user_id, v_role, v_sale_id, p_items,
    jsonb_build_object('documentNumber', p_sale->>'documentNumber', 'clientName', p_sale->>'clientName'));

  if p_sale ? 'date' and coalesce(p_sale->>'date','') ~ '^[0-9]+([.][0-9]+)?$' then
    v_created_at := to_timestamp((p_sale->>'date')::double precision/1000.0);
  end if;

  insert into public.sales(id, seller_user_id, seller_name, client_name, client_phone, sale_type, total, seller_profit, payload, created_at)
  values (v_sale_id, v_user_id, coalesce(p_sale->>'sellerName',''), coalesce(p_sale->>'clientName',''), coalesce(p_sale->>'clientPhone',''),
    coalesce(p_sale->>'type','unit'), v_total,
    case when coalesce(p_sale->>'sellerProfit','') ~ '^-?[0-9]+([.][0-9]+)?$' then (p_sale->>'sellerProfit')::numeric else 0 end,
    p_sale || jsonb_build_object('paymentMethod',v_method,'paymentStatus',v_status,'amountPaid',v_paid,'pendingBalance',v_pending,
                                 'backorders',v_back,'hasBackorder',(v_back <> '{}'::jsonb)),
    v_created_at)
  returning * into v_sale;

  insert into public.audit_log(user_id, action, table_name, record_id, details)
  values (v_user_id, case when v_status='paid' then 'sale:create_cash' else 'sale:create_with_balance' end, 'sales', v_sale_id, p_sale);
  return to_jsonb(v_sale);
end;
$function$;
revoke execute on function public.register_sale_atomic(jsonb,jsonb) from public,anon;
grant execute on function public.register_sale_atomic(jsonb,jsonb) to authenticated;
-- Índices para bandeja, radar y trazabilidad (sólo tras medir en staging).
create index if not exists nv131_inbox_pending_idx on public.nv12_inbox(channel,status,created_at desc);
create index if not exists nv131_diagnostics_date_idx on public.nv12_diagnostics(created_at desc);
create index if not exists nv131_audit_date_idx on public.nv12_audit(created_at desc);
commit;
