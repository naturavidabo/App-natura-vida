-- NATURA VIDA V11.0.0 — Ventas con pago parcial, al fío (crédito) y QR/transferencia.
-- ESTADO: APLICADA en producción el 2026-12-12 con autorización del dueño. Verificada por consulta (ver CHANGELOG).
--
-- Problema verificado en la base real: register_sale_atomic (versión V7) rechaza toda venta que no sea
-- "contado" y "pagada" ("Natura Vida V7 solo admite ventas pagadas al contado"). La app ofrece Efectivo,
-- QR y Crédito, y permite cobrar menos del total, pero al guardar la base lo rechaza (administrador y
-- representantes; los vendedores vinculados usan otra función que no tiene esta restricción).
--
-- Cambios respecto a la versión actual (todo lo demás queda idéntico):
--  1. Acepta cash, qr, credit y bank_transfer.
--  2. El servidor calcula estado y saldo a partir de total y amountPaid (no confía en el cliente).
--  3. El monto cobrado no puede ser negativo ni mayor al total.
--  4. Una venta con saldo exige nombre real de cliente (no "Cliente ocasional").
--  5. QR / transferencia deben cobrarse completos.
-- Reversión: supabase/rollback/register_sale_atomic_v7.sql

create or replace function public.register_sale_atomic(p_sale jsonb, p_items jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_sale_id text;
  v_item jsonb;
  v_product_id text;
  v_qty numeric;
  v_after numeric;
  v_created_at timestamptz := now();
  v_sale public.sales%rowtype;
  v_total numeric;
  v_method text;
  v_paid numeric;
  v_pending numeric;
  v_status text;
  v_client text;
begin
  if v_user_id is null then raise exception 'Usuario no autenticado'; end if;

  select lower(coalesce(role,'')) into v_role
  from public.profiles
  where id=v_user_id and lower(coalesce(status,''))='activo';
  if v_role is null then raise exception 'Cuenta pendiente o bloqueada'; end if;

  v_sale_id:=nullif(trim(p_sale->>'id'),'');
  if v_sale_id is null then raise exception 'Venta sin identificador'; end if;

  -- Idempotencia: una repetición de red no genera una segunda venta ni descuenta stock otra vez.
  select * into v_sale from public.sales where id=v_sale_id;
  if found then return to_jsonb(v_sale); end if;

  if coalesce(p_sale->>'total','') !~ '^[0-9]+([.][0-9]+)?$' then raise exception 'Total de venta inválido'; end if;
  v_total:=(p_sale->>'total')::numeric;
  if v_total<=0 then raise exception 'El total de la venta debe ser mayor a cero'; end if;

  -- Forma de pago, monto cobrado y saldo: calculados en el servidor.
  v_method:=lower(coalesce(nullif(p_sale->>'paymentMethod',''),'cash'));
  if v_method not in ('cash','qr','credit','bank_transfer') then raise exception 'Forma de pago no admitida'; end if;
  if coalesce(p_sale->>'amountPaid','') ~ '^[0-9]+([.][0-9]+)?$' then
    v_paid:=(p_sale->>'amountPaid')::numeric;
  else
    v_paid:=case when v_method='credit' then 0 else v_total end;
  end if;
  if v_paid<0 or v_paid>v_total then raise exception 'El monto cobrado no puede superar el total'; end if;
  v_pending:=round(v_total-v_paid,2);
  v_status:=case when v_pending<=0.009 then 'paid' when v_paid>0 then 'partial' else 'pending' end;
  v_client:=lower(trim(coalesce(p_sale->>'clientName','')));
  if v_pending>0.009 and (v_client='' or v_client='cliente ocasional') then
    raise exception 'Una venta con saldo pendiente requiere el nombre del cliente';
  end if;
  if v_method in ('qr','bank_transfer') and v_pending>0.009 then
    raise exception 'El pago por QR o transferencia debe cobrarse completo';
  end if;

  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then
    raise exception 'La venta no contiene productos';
  end if;

  -- Valida cada entrada antes de tocar inventario.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id:=nullif(trim(v_item->>'product_id'),'');
    if coalesce(v_item->>'qty','') !~ '^[0-9]+$' then raise exception 'Cantidad inválida'; end if;
    v_qty:=(v_item->>'qty')::numeric;
    if v_product_id is null or v_qty<=0 or v_qty<>trunc(v_qty) then raise exception 'Producto o cantidad inválida'; end if;
  end loop;

  -- Bloquea y valida cantidades agrupadas para evitar problemas con productos repetidos.
  for v_product_id, v_qty in
    select item->>'product_id',sum((item->>'qty')::numeric)
    from jsonb_array_elements(p_items) item
    group by item->>'product_id'
  loop
    if v_role='administrador' then
      perform 1 from public.products where id=v_product_id and status='active' for update;
      if not found then raise exception 'Producto central no disponible: %',v_product_id; end if;
      if (select stock from public.products where id=v_product_id)<v_qty then
        raise exception 'Stock central insuficiente para %',(select name from public.products where id=v_product_id);
      end if;
    else
      perform 1 from public.representative_stock
      where representative_user_id=v_user_id and product_id=v_product_id for update;
      if not found then raise exception 'Producto no disponible en tu inventario: %',v_product_id; end if;
      if (select stock from public.representative_stock where representative_user_id=v_user_id and product_id=v_product_id)<v_qty then
        raise exception 'Stock personal insuficiente para %',(select name from public.products where id=v_product_id);
      end if;
    end if;
  end loop;

  for v_product_id, v_qty in
    select item->>'product_id',sum((item->>'qty')::numeric)
    from jsonb_array_elements(p_items) item
    group by item->>'product_id'
  loop
    if v_role='administrador' then
      update public.products set stock=stock-v_qty,updated_at=now()
      where id=v_product_id returning stock into v_after;
      insert into public.stock_movements_v7(
        product_id,representative_user_id,order_id,movement_type,quantity,
        central_stock_after,representative_stock_after,created_by,metadata
      ) values(
        v_product_id,null,v_sale_id,'admin_cash_sale',-v_qty,v_after,null,v_user_id,
        jsonb_build_object('documentNumber',p_sale->>'documentNumber','clientName',p_sale->>'clientName')
      );
    else
      update public.representative_stock set stock=stock-v_qty,updated_at=now()
      where representative_user_id=v_user_id and product_id=v_product_id
      returning stock into v_after;
      insert into public.stock_movements_v7(
        product_id,representative_user_id,order_id,movement_type,quantity,
        central_stock_after,representative_stock_after,created_by,metadata
      ) values(
        v_product_id,v_user_id,v_sale_id,'representative_cash_sale',-v_qty,null,v_after,v_user_id,
        jsonb_build_object('documentNumber',p_sale->>'documentNumber','clientName',p_sale->>'clientName')
      );
    end if;
  end loop;

  if p_sale?'date' and coalesce(p_sale->>'date','')~'^[0-9]+([.][0-9]+)?$' then
    v_created_at:=to_timestamp((p_sale->>'date')::double precision/1000.0);
  end if;

  insert into public.sales(
    id,seller_user_id,seller_name,client_name,client_phone,
    sale_type,total,seller_profit,payload,created_at
  ) values(
    v_sale_id,v_user_id,coalesce(p_sale->>'sellerName',''),
    coalesce(p_sale->>'clientName',''),coalesce(p_sale->>'clientPhone',''),
    coalesce(p_sale->>'type','unit'),v_total,
    case when coalesce(p_sale->>'sellerProfit','')~'^-?[0-9]+([.][0-9]+)?$'
      then (p_sale->>'sellerProfit')::numeric else 0 end,
    p_sale||jsonb_build_object('paymentMethod',v_method,'paymentStatus',v_status,'amountPaid',v_paid,'pendingBalance',v_pending),
    v_created_at
  ) returning * into v_sale;

  insert into public.audit_log(user_id,action,table_name,record_id,details)
  values(v_user_id,case when v_status='paid' then 'sale:create_cash' else 'sale:create_with_balance' end,'sales',v_sale_id,p_sale);

  return to_jsonb(v_sale);
end;
$function$;
