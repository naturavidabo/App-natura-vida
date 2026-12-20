set local lock_timeout='3s';
create or replace function public.nv123_link_sale() returns trigger language plpgsql security invoker set search_path='' as $$
declare ord public.nv123_orders%rowtype; expected jsonb; actual jsonb; pid uuid;
begin
 if new.id not like 'nv123-%' then return new; end if;
 if new.id !~ '^nv123-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid commercial ID'; end if;
 pid:=substring(new.id from 7)::uuid;
 if auth.uid() is distinct from new.seller_user_id or not exists(select 1 from public.profiles where id=new.seller_user_id and commercial_role='central_admin' and role='administrador' and status='activo') then raise exception 'Not authorized'; end if;
 select * into ord from public.nv123_orders where inbox_id=pid for update;
 if not found or ord.state<>'confirmed' then raise exception 'Order not confirmed'; end if;
 if new.total is distinct from (ord.quote->>'total')::numeric or regexp_replace(coalesce(new.client_phone,''),'[^0-9]','','g') is distinct from regexp_replace(ord.quote->>'phone','[^0-9]','','g') or lower(trim(new.client_name)) is distinct from lower(trim(ord.quote->>'name')) or new.sale_type is distinct from 'unit' or coalesce(new.payload->>'hasBackorder','false')<>'false' then raise exception 'Sale differs from quote or stock unavailable'; end if;
 select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'quantity')::numeric,'price',(x->>'unit_price')::numeric) order by x->>'id') into expected from jsonb_array_elements(ord.quote->'items') x;
 select jsonb_agg(jsonb_build_object('id',x->>'productId','qty',(x->>'qty')::numeric,'price',(x->>'unitPrice')::numeric) order by x->>'productId') into actual from jsonb_array_elements(new.payload->'items') x;
 if actual is distinct from expected then raise exception 'Items differ from quote'; end if;
 select jsonb_agg(jsonb_build_object('id',product_id,'qty',qty) order by product_id) into actual from (select product_id,-sum(quantity) qty from public.stock_movements_v7 where order_id=new.id and representative_user_id is null group by product_id) m;
 select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'quantity')::numeric) order by x->>'id') into expected from jsonb_array_elements(ord.quote->'items') x;
 if actual is distinct from expected then raise exception 'Stock movement mismatch'; end if;
 update public.nv123_orders set state='sold',sale_id=new.id,revision=revision+1,actor=new.seller_user_id,updated_at=now() where inbox_id=pid;
 insert into public.nv12_audit(actor,request_id,action,detail) values(new.seller_user_id,gen_random_uuid(),'commercial_sold',jsonb_build_object('inbox_id',pid,'sale_id',new.id));
 return new;
end; $$;
revoke all on function public.nv123_link_sale() from public,anon,authenticated;
create trigger nv123_link_sale after insert on public.sales for each row execute function public.nv123_link_sale();
create function public.nvwh_guard_completed_sale()
returns trigger language plpgsql security definer set search_path='' as $$
declare o public.nvwh_orders%rowtype; expected jsonb; actual jsonb; expected_total numeric; oid uuid; rev text;
begin
 if new.id not like 'nvwh-%' and not coalesce(new.payload?'wholesaleOrderId',false) then return new; end if;
 if auth.uid() is distinct from new.seller_user_id or not exists(select from public.profiles p where p.id=auth.uid() and p.role='administrador' and p.commercial_role='central_admin' and p.status='activo') then raise exception 'Entrega mayorista no autorizada'; end if;
 if new.id !~ '^nvwh-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Identificador de pedido inválido'; end if;
 oid:=substring(new.id from 6)::uuid;
 select * into o from public.nvwh_orders where id=oid and owner_id=new.seller_user_id for update;
 rev:=new.payload->>'wholesaleRevision';
 if not found or o.status<>'pending' or new.payload->>'wholesaleOrderId' is distinct from oid::text or rev is distinct from o.revision::text or new.payload->>'wholesaleDelivered' is distinct from 'true' then raise exception 'Guarda el pedido vigente y confirma que se entregó'; end if;
 if new.sale_type is distinct from 'market' or coalesce(new.payload->>'hasBackorder','false')<>'false' then raise exception 'No alcanza el stock para entregar todo lo marcado'; end if;
 if new.payload->>'paymentStatus' is distinct from 'paid' or lower(btrim(coalesce(new.client_name,''))) is distinct from lower(o.name)
 or right(regexp_replace(coalesce(new.client_phone,''),'[^0-9]','','g'),8) is distinct from right(regexp_replace(o.phone,'[^0-9]','','g'),8)
 or (o.client_id is not null and new.payload->>'clientId' is distinct from o.client_id)
 then raise exception 'Revisa el cliente y el pago completo del pedido'; end if;
 select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'qty')::numeric,'price',(x->>'price')::numeric) order by x->>'id'),sum((x->>'qty')::numeric*(x->>'price')::numeric) into expected,expected_total from jsonb_array_elements(o.lines) x;
 if jsonb_typeof(new.payload->'items') is distinct from 'array' then raise exception 'Productos de entrega inválidos'; end if;
 select jsonb_agg(jsonb_build_object('id',x->>'productId','qty',(x->>'qty')::numeric,'price',(x->>'unitPrice')::numeric) order by x->>'productId') into actual from jsonb_array_elements(new.payload->'items') x;
 if actual is distinct from expected or new.total is distinct from expected_total then raise exception 'Guarda los cambios de cantidades y precios antes de entregar'; end if;
 select jsonb_agg(jsonb_build_object('id',product_id,'qty',qty) order by product_id) into actual from (select product_id,-sum(quantity) qty from public.stock_movements_v7 where order_id=new.id and representative_user_id is null group by product_id) m;
 select jsonb_agg(jsonb_build_object('id',x->>'id','qty',(x->>'qty')::numeric) order by x->>'id') into expected from jsonb_array_elements(o.lines) x;
 if actual is distinct from expected then raise exception 'No se pudo verificar el descuento de stock de la entrega'; end if;
 update public.nvwh_orders set status='delivered',sale_id=new.id,revision=revision+1,updated_at=now() where id=oid and owner_id=new.seller_user_id;
 return new;
end; $$;
revoke all on function public.nvwh_guard_completed_sale() from public,anon,authenticated;
create trigger nvwh_guard_completed_sale after insert on public.sales for each row execute function public.nvwh_guard_completed_sale();
create function public.nvwh_preserve_paid_receipt() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.id like 'nvwh-%' and exists(select from public.nvwh_orders o where o.sale_id=old.id and o.status='delivered') then raise exception 'El pedido ya fue entregado y pagado. Su recibo no se puede modificar ni anular.'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end; $$;
revoke all on function public.nvwh_preserve_paid_receipt() from public,anon,authenticated;
create trigger nvwh_preserve_paid_receipt before update or delete on public.sales for each row execute function public.nvwh_preserve_paid_receipt();
create function public.nv131_preserve_channel_sale() returns trigger language plpgsql security definer set search_path='' as $$
declare financial_keys text[]:=array['paymentMethod','paymentStatus','amountPaid','pendingBalance','pendingReason','paymentAdjustedAt','paymentAdjustedBy']; paid numeric; pending numeric;
begin
 if old.id like 'nv123-%' and exists(select from public.nv123_orders o where o.sale_id=old.id and o.state='sold') then
  if tg_op='DELETE' then raise exception 'La venta de canal requiere un flujo de reversión'; end if;
  if (to_jsonb(new)-array['payload','updated_at']) is distinct from (to_jsonb(old)-array['payload','updated_at']) or (new.payload-financial_keys) is distinct from (old.payload-financial_keys) then raise exception 'La venta de canal requiere un flujo de reversión'; end if;
  if new.payload is distinct from old.payload then
   if auth.uid() is null or not exists(select from public.profiles p where p.id=auth.uid() and p.role='administrador' and p.commercial_role='central_admin' and p.status='activo') or auth.uid() is distinct from old.seller_user_id then raise exception 'Cobro no autorizado'; end if;
   if coalesce(new.payload->>'amountPaid','') !~ '^[0-9]{1,14}([.][0-9]{1,2})?$' or coalesce(new.payload->>'pendingBalance','') !~ '^[0-9]{1,14}([.][0-9]{1,2})?$' then raise exception 'Importes inválidos'; end if;
   paid:=(new.payload->>'amountPaid')::numeric; pending:=(new.payload->>'pendingBalance')::numeric;
   if paid>old.total or pending is distinct from round(old.total-paid,2) or new.payload->>'paymentStatus' is distinct from (case when pending<=0.009 then 'paid' when paid>0 then 'partial' else 'pending' end) or coalesce(new.payload->>'paymentMethod','') not in ('cash','qr','credit','bank_transfer') or (new.payload->>'paymentMethod' in ('qr','bank_transfer') and pending>0.009) then raise exception 'Cobro inconsistente'; end if;
  end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
revoke all on function public.nv131_preserve_channel_sale() from public,anon,authenticated;
create trigger nv131_preserve_channel_sale before update or delete on public.sales for each row execute function public.nv131_preserve_channel_sale();
notify pgrst,'reload schema';