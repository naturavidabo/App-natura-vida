-- Candidate only: install after schema.sql in an isolated production-schema clone.
create or replace function public.admin_confirm_order_payment_v7(p_order_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $body$

declare
  v_order public.purchase_orders;
  v_item jsonb;
  v_product_id text;
  v_qty integer;
  v_unit_price numeric;
  v_central_after numeric;
  v_receipt text;
  v_payload jsonb;
begin
  if not public.is_admin_v7() then raise exception 'Solo el administrador puede confirmar pagos'; end if;
  select * into v_order from public.purchase_orders where id=p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_order.payment_status='paid' or v_order.status='paid' then return to_jsonb(v_order)||jsonb_build_object('payload',v_order.payload); end if;
  if v_order.status<>'approved_pending_payment' then raise exception 'Primero debes aprobar el pedido'; end if;
  if jsonb_array_length(coalesce(v_order.payload->'items','[]'::jsonb))=0 then raise exception 'El pedido no contiene productos'; end if;

  -- Bloquea y valida el total por producto antes de aplicar cambios.
  for v_product_id, v_qty in
    select item->>'productId', sum((item->>'qty')::numeric)
    from jsonb_array_elements(v_order.payload->'items') item
    group by item->>'productId'
    order by item->>'productId'
  loop
    if v_product_id is null or v_qty<=0 or v_qty<>trunc(v_qty) then raise exception 'Producto o cantidad inválida'; end if;
    perform 1 from public.products where id=v_product_id for update;
    if not found then raise exception 'Producto no encontrado: %',v_product_id; end if;
    if (select stock from public.products where id=v_product_id)<v_qty then
      raise exception 'Stock insuficiente para %',(select name from public.products where id=v_product_id);
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(v_order.payload->'items') loop
    v_product_id:=v_item->>'productId';
    v_qty:=(v_item->>'qty')::integer;
    v_unit_price:=coalesce((v_item->>'unitPrice')::numeric,0);

    update public.products
    set stock=stock-v_qty,updated_at=now()
    where id=v_product_id
    returning stock into v_central_after;

    insert into public.stock_movements_v7(
      product_id,representative_user_id,order_id,movement_type,quantity,
      central_stock_after,representative_stock_after,created_by,metadata
    ) values(v_product_id,v_order.representative_user_id,v_order.id,'payment_reserved_central',
      v_qty,v_central_after,null,auth.uid(),jsonb_build_object('unitPrice',v_unit_price));
  end loop;
  insert into public.nv_rep_receipts(order_id, representative_user_id, expected)
  select v_order.id,v_order.representative_user_id,jsonb_object_agg(product_id,
    jsonb_build_object('quantity',quantity,'unit_cost',value_total/quantity))
  from (select item->>'productId' product_id,sum((item->>'qty')::numeric) quantity,
        sum((item->>'qty')::numeric*coalesce((item->>'unitPrice')::numeric,0)) value_total
        from jsonb_array_elements(v_order.payload->'items') item group by 1) x;

  v_receipt:=public.next_document_number_v7('NV-REP');
  v_payload:=coalesce(v_order.payload,'{}'::jsonb)||jsonb_build_object('status','paid','paymentStatus','paid','receiptNumber',v_receipt,'sellerUserId',auth.uid(),'paidAt',(extract(epoch from now())*1000)::bigint);
  update public.purchase_orders set status='paid',payment_status='paid',receipt_number=v_receipt,paid_at=now(),updated_at=now(),updated_by=auth.uid(),payload=v_payload where id=p_order_id returning * into v_order;
  perform public.notify_user_v7(v_order.representative_user_id,'Representante','payment_confirmed','Pago confirmado '||v_receipt,
    'Pago confirmado. El stock propio se acreditará cuando confirmes lo recibido.',jsonb_build_object('orderId',v_order.id,'orderNumber',v_order.order_number,'receiptNumber',v_receipt,'total',v_order.total));
  return to_jsonb(v_order)||jsonb_build_object('payload',v_order.payload);
end;

$body$;
