-- NATURA VIDA V11.0.3 — Vender sin stock (queda "por entregar") y editar la MISMA venta.
--  * nv11_apply_sale_stock: descuenta lo que haya y registra en payload.backorders lo que falta.
--  * nv11_reverse_sale_stock: devuelve el stock neto de una venta (suma de todos sus movimientos).
--  * register_sale_atomic: ya no rechaza por falta de stock; guarda backorders / hasBackorder.
--  * void_sale_atomic: devuelve el stock NETO (sirve también para ventas editadas).
--  * edit_sale_atomic: edita la misma venta (mismo id y mismo número de recibo), devuelve y vuelve a
--    descontar stock, recalcula cobro y marca edited/editCount/previousTotal.
-- Las dos funciones nv11_* son internas: no se pueden ejecutar desde la app.

create or replace function public.nv11_apply_sale_stock(p_user uuid, p_role text, p_sale_id text, p_items jsonb, p_meta jsonb)
 returns jsonb language plpgsql security definer set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_pid text; v_qty numeric; v_stock numeric; v_take numeric; v_after numeric;
  v_back jsonb := '{}'::jsonb;
begin
  for v_pid, v_qty in
    select item->>'product_id', sum((item->>'qty')::numeric)
    from jsonb_array_elements(p_items) item group by item->>'product_id'
  loop
    if p_role = 'administrador' then
      select stock into v_stock from public.products where id = v_pid and status = 'active' for update;
      if not found then raise exception 'Producto central no disponible: %', v_pid; end if;
    else
      select stock into v_stock from public.representative_stock where representative_user_id = p_user and product_id = v_pid for update;
      if not found then raise exception 'Producto no disponible en tu inventario: %', v_pid; end if;
    end if;
    v_take := least(v_qty, greatest(v_stock, 0));
    if v_qty > v_take then v_back := v_back || jsonb_build_object(v_pid, v_qty - v_take); end if;
    if v_take > 0 then
      if p_role = 'administrador' then
        update public.products set stock = stock - v_take, updated_at = now() where id = v_pid returning stock into v_after;
        insert into public.stock_movements_v7(product_id, representative_user_id, order_id, movement_type, quantity, central_stock_after, representative_stock_after, created_by, metadata)
        values (v_pid, null, p_sale_id, 'admin_cash_sale', -v_take, v_after, null, p_user, p_meta || jsonb_build_object('backorder', v_qty - v_take));
      else
        update public.representative_stock set stock = stock - v_take, updated_at = now() where representative_user_id = p_user and product_id = v_pid returning stock into v_after;
        insert into public.stock_movements_v7(product_id, representative_user_id, order_id, movement_type, quantity, central_stock_after, representative_stock_after, created_by, metadata)
        values (v_pid, p_user, p_sale_id, 'representative_cash_sale', -v_take, null, v_after, p_user, p_meta || jsonb_build_object('backorder', v_qty - v_take));
      end if;
    end if;
  end loop;
  return v_back;
end;
$function$;

create or replace function public.nv11_reverse_sale_stock(p_user uuid, p_sale_id text, p_reason text, p_kind text)
 returns integer language plpgsql security definer set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_mov record; v_after numeric; v_count integer := 0;
begin
  for v_mov in
    select product_id, representative_user_id, -sum(quantity) as net
    from public.stock_movements_v7 where order_id = p_sale_id
    group by product_id, representative_user_id
    having -sum(quantity) > 0
  loop
    if v_mov.representative_user_id is null then
      update public.products set stock = stock + v_mov.net, updated_at = now() where id = v_mov.product_id returning stock into v_after;
      if v_after is null then raise exception 'No se encontró el producto % para devolver el stock', v_mov.product_id; end if;
      insert into public.stock_movements_v7(product_id, representative_user_id, order_id, movement_type, quantity, central_stock_after, representative_stock_after, created_by, metadata)
      values (v_mov.product_id, null, p_sale_id, 'admin_sale_' || p_kind, v_mov.net, v_after, null, p_user, jsonb_build_object('reason', p_reason));
    else
      update public.representative_stock set stock = stock + v_mov.net, updated_at = now()
      where representative_user_id = v_mov.representative_user_id and product_id = v_mov.product_id returning stock into v_after;
      if v_after is null then raise exception 'No se encontró el inventario del representante para devolver el stock'; end if;
      insert into public.stock_movements_v7(product_id, representative_user_id, order_id, movement_type, quantity, central_stock_after, representative_stock_after, created_by, metadata)
      values (v_mov.product_id, v_mov.representative_user_id, p_sale_id, 'representative_sale_' || p_kind, v_mov.net, null, v_after, p_user, jsonb_build_object('reason', p_reason));
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

revoke all on function public.nv11_apply_sale_stock(uuid, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.nv11_reverse_sale_stock(uuid, text, text, text) from public, anon, authenticated;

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
  select lower(coalesce(role,'')) into v_role from public.profiles where id=v_user_id and lower(coalesce(status,''))='activo';
  if v_role is null then raise exception 'Cuenta pendiente o bloqueada'; end if;
  v_sale_id := nullif(trim(p_sale->>'id'),'');
  if v_sale_id is null then raise exception 'Venta sin identificador'; end if;
  select * into v_sale from public.sales where id=v_sale_id;
  if found then return to_jsonb(v_sale); end if;
  if coalesce(p_sale->>'total','') !~ '^[0-9]+([.][0-9]+)?$' then raise exception 'Total de venta inválido'; end if;
  v_total := (p_sale->>'total')::numeric;
  if v_total <= 0 then raise exception 'El total de la venta debe ser mayor a cero'; end if;

  v_method := lower(coalesce(nullif(p_sale->>'paymentMethod',''),'cash'));
  if v_method not in ('cash','qr','credit','bank_transfer') then raise exception 'Forma de pago no admitida'; end if;
  if coalesce(p_sale->>'amountPaid','') ~ '^[0-9]+([.][0-9]+)?$' then v_paid := (p_sale->>'amountPaid')::numeric;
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

create or replace function public.void_sale_atomic(p_sale_id text, p_reason text)
 returns jsonb language plpgsql security definer set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid(); v_role text; v_sale public.sales%rowtype;
  v_restored integer := 0; v_reason text := trim(coalesce(p_reason, ''));
begin
  if v_user_id is null then raise exception 'Usuario no autenticado'; end if;
  select lower(coalesce(role,'')) into v_role from public.profiles where id=v_user_id and lower(coalesce(status,''))='activo';
  if v_role is null then raise exception 'Cuenta pendiente o bloqueada'; end if;
  if length(v_reason) < 3 then raise exception 'Escribe el motivo de la anulación'; end if;
  select * into v_sale from public.sales where id=p_sale_id for update;
  if not found then raise exception 'Venta no encontrada'; end if;
  if v_role <> 'administrador' and v_sale.seller_user_id is distinct from v_user_id then raise exception 'Solo el administrador o quien registró la venta puede anularla'; end if;
  if coalesce(v_sale.payload->>'voided','false')='true' then return to_jsonb(v_sale); end if;
  if v_sale.stock_point_id is not null or v_sale.stock_owner_user_id is not null then raise exception 'Esta venta descontó de un punto de stock vinculado y todavía no se puede anular desde la app'; end if;
  if exists (select 1 from public.app_records r where r.store_name='receivablePayments' and position(p_sale_id in r.payload::text)>0
             and coalesce(lower(r.payload->>'status'),'active') not in ('voided','void','annulled','anulado','cancelled')) then
    raise exception 'Esta venta tiene pagos de cobranza registrados. Anula primero esos pagos';
  end if;
  v_restored := public.nv11_reverse_sale_stock(v_user_id, p_sale_id, v_reason, 'void');
  update public.sales set payload = payload || jsonb_build_object('voided',true,'voidedAt',(extract(epoch from now())*1000)::bigint,
      'voidedBy',v_user_id,'voidReason',v_reason,'paymentStatus','voided','pendingBalance',0,'stockRestored',v_restored>0,
      'backorders','{}'::jsonb,'hasBackorder',false), updated_at=now()
  where id=p_sale_id returning * into v_sale;
  insert into public.audit_log(user_id, action, table_name, record_id, details)
  values (v_user_id,'sale:void','sales',p_sale_id,jsonb_build_object('reason',v_reason,'total',v_sale.total,'stockLinesRestored',v_restored));
  return to_jsonb(v_sale);
end;
$function$;

create or replace function public.edit_sale_atomic(p_sale_id text, p_sale jsonb, p_items jsonb, p_reason text, p_mark_edited boolean default true)
 returns jsonb language plpgsql security definer set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid(); v_role text; v_sale public.sales%rowtype;
  v_seller_role text; v_reason text := trim(coalesce(p_reason,''));
  v_item jsonb; v_pid text; v_qty numeric;
  v_total numeric; v_prev_paid numeric; v_paid numeric; v_pay_sum numeric; v_pending numeric; v_eff_pending numeric;
  v_status text; v_method text; v_client_name text; v_back jsonb; v_payload jsonb;
begin
  if v_user_id is null then raise exception 'Usuario no autenticado'; end if;
  select lower(coalesce(role,'')) into v_role from public.profiles where id=v_user_id and lower(coalesce(status,''))='activo';
  if v_role is null then raise exception 'Cuenta pendiente o bloqueada'; end if;
  select * into v_sale from public.sales where id=p_sale_id for update;
  if not found then raise exception 'Venta no encontrada'; end if;
  if v_role <> 'administrador' and v_sale.seller_user_id is distinct from v_user_id then raise exception 'Solo el administrador o quien registró la venta puede editarla'; end if;
  if coalesce(v_sale.payload->>'voided','false')='true' then raise exception 'La venta está anulada'; end if;
  if v_sale.stock_point_id is not null or v_sale.stock_owner_user_id is not null then raise exception 'Esta venta usa un punto de stock vinculado y todavía no se puede editar desde la app'; end if;

  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'La venta no contiene productos'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_pid := nullif(trim(v_item->>'product_id'),'');
    if coalesce(v_item->>'qty','') !~ '^[0-9]+$' then raise exception 'Cantidad inválida'; end if;
    v_qty := (v_item->>'qty')::numeric;
    if v_pid is null or v_qty<=0 or v_qty<>trunc(v_qty) then raise exception 'Producto o cantidad inválida'; end if;
  end loop;

  if coalesce(p_sale->>'total','') !~ '^[0-9]+([.][0-9]+)?$' then raise exception 'Total de venta inválido'; end if;
  v_total := (p_sale->>'total')::numeric;
  if v_total <= 0 then raise exception 'El total de la venta debe ser mayor a cero'; end if;

  v_prev_paid := case when coalesce(v_sale.payload->>'amountPaid','') ~ '^[0-9]+([.][0-9]+)?$' then (v_sale.payload->>'amountPaid')::numeric else v_sale.total end;
  v_paid := case when coalesce(p_sale->>'amountPaid','') ~ '^[0-9]+([.][0-9]+)?$' then (p_sale->>'amountPaid')::numeric else v_prev_paid end;
  v_paid := least(v_paid, v_total);
  select coalesce(sum(case when coalesce(r.payload->>'amount','') ~ '^[0-9]+([.][0-9]+)?$' then (r.payload->>'amount')::numeric else 0 end),0) into v_pay_sum
  from public.app_records r where r.store_name='receivablePayments' and r.payload->>'saleId'=p_sale_id
    and coalesce(lower(r.payload->>'status'),'active') not in ('voided','void','annulled','anulado','cancelled');
  if v_paid + v_pay_sum > v_total + 0.009 then
    raise exception 'El nuevo total es menor a lo ya cobrado (Bs %). Ajusta o anula primero los pagos', round(v_paid + v_pay_sum, 2);
  end if;
  v_pending := round(v_total - v_paid, 2);
  v_eff_pending := round(v_total - v_paid - v_pay_sum, 2);
  v_status := case when v_eff_pending<=0.009 then 'paid' when (v_paid+v_pay_sum)>0 then 'partial' else 'pending' end;
  v_client_name := coalesce(nullif(trim(p_sale->>'clientName'),''), v_sale.client_name);
  if v_eff_pending>0.009 and (lower(trim(coalesce(v_client_name,'')))='' or lower(trim(v_client_name))='cliente ocasional') then
    raise exception 'Para dejar saldo pendiente la venta necesita el nombre real del cliente';
  end if;
  v_method := lower(coalesce(nullif(p_sale->>'paymentMethod',''), nullif(v_sale.payload->>'paymentMethod',''), 'cash'));
  if v_method not in ('cash','qr','credit','bank_transfer') then v_method := 'cash'; end if;
  if v_eff_pending>0.009 and v_method in ('qr','bank_transfer') then v_method := 'credit'; end if;

  select lower(coalesce(role,'')) into v_seller_role from public.profiles where id=v_sale.seller_user_id;
  perform public.nv11_reverse_sale_stock(v_user_id, p_sale_id, coalesce(nullif(v_reason,''),'Edición de venta'), 'edit');
  v_back := public.nv11_apply_sale_stock(v_sale.seller_user_id, coalesce(v_seller_role,'administrador'), p_sale_id, p_items,
    jsonb_build_object('documentNumber', v_sale.payload->>'documentNumber', 'clientName', v_client_name, 'edited', true));

  v_payload := v_sale.payload || (p_sale - 'id' - 'documentNumber' - 'receiptNumber' - 'date' - 'syncStatus')
    || jsonb_build_object('paymentMethod',v_method,'paymentStatus',v_status,'amountPaid',v_paid,'pendingBalance',v_pending,
                          'backorders',v_back,'hasBackorder',(v_back <> '{}'::jsonb));
  if p_mark_edited then
    v_payload := v_payload || jsonb_build_object('edited',true,
      'editCount', coalesce(nullif(v_sale.payload->>'editCount','')::int,0)+1,
      'editedAt',(extract(epoch from now())*1000)::bigint,'editedBy',v_user_id,
      'editReason',coalesce(nullif(v_reason,''),'Edición de venta'),'previousTotal',v_sale.total,
      'previousItems',coalesce((select jsonb_agg(jsonb_build_object('productName',i->>'productName','qty',i->'qty'))
                                from jsonb_array_elements(coalesce(v_sale.payload->'items','[]'::jsonb)) i),'[]'::jsonb));
  end if;

  update public.sales set client_name=v_client_name, client_phone=coalesce(nullif(p_sale->>'clientPhone',''), v_sale.client_phone),
    sale_type=coalesce(nullif(p_sale->>'type',''), v_sale.sale_type), total=v_total,
    seller_profit=case when coalesce(p_sale->>'sellerProfit','') ~ '^-?[0-9]+([.][0-9]+)?$' then (p_sale->>'sellerProfit')::numeric else v_sale.seller_profit end,
    payload=v_payload, updated_at=now()
  where id=p_sale_id returning * into v_sale;

  insert into public.audit_log(user_id, action, table_name, record_id, details)
  values (v_user_id, case when p_mark_edited then 'sale:edit' else 'sale:refresh_stock' end, 'sales', p_sale_id,
          jsonb_build_object('reason',v_reason,'newTotal',v_total,'previousTotal',(v_payload->>'previousTotal'),'backorders',v_back));
  return to_jsonb(v_sale);
end;
$function$;

revoke all on function public.edit_sale_atomic(text, jsonb, jsonb, text, boolean) from public, anon;
grant execute on function public.edit_sale_atomic(text, jsonb, jsonb, text, boolean) to authenticated;
