-- Isolated fixture: this mirrors the live cancellation function observed read-only.
create function public.cancel_purchase_order_v7(p_order_id text) returns jsonb language plpgsql
security definer set search_path=public,pg_temp as $body$

declare v_row public.purchase_orders; v_payload jsonb;
begin
  select * into v_row from public.purchase_orders where id=p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if not public.is_admin_v7() and v_row.representative_user_id<>auth.uid() then raise exception 'No puedes cancelar este pedido'; end if;
  if v_row.payment_status='paid' then raise exception 'Después del pago se requiere un proceso de ajuste, no cancelación directa'; end if;
  if v_row.status in ('cancelled','rejected') then return to_jsonb(v_row)||jsonb_build_object('payload',v_row.payload); end if;
  v_payload:=coalesce(v_row.payload,'{}'::jsonb)||jsonb_build_object('status','cancelled','paymentStatus','pending','cancelledAt',(extract(epoch from now())*1000)::bigint);
  update public.purchase_orders set status='cancelled',cancelled_at=now(),updated_at=now(),updated_by=auth.uid(),payload=v_payload where id=p_order_id returning * into v_row;
  if public.is_admin_v7() then
    perform public.notify_user_v7(v_row.representative_user_id,'Representante','purchase_order_cancelled','Pedido cancelado','El administrador canceló la operación antes del pago.',jsonb_build_object('orderId',v_row.id));
  else
    perform public.notify_user_v7(null,'Administrador','purchase_order_cancelled','Pedido cancelado por representante',coalesce(v_row.representative_name,'Representante')||' canceló '||coalesce(v_row.order_number,''),jsonb_build_object('orderId',v_row.id));
  end if;
  return to_jsonb(v_row)||jsonb_build_object('payload',v_row.payload);
end;

$body$;
