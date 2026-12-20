-- Review/staging candidate only. Requires the representative order schema,
-- official pricing and the available-inventory RPC. No schema changes are applied here.
create or replace function public.nv131_register_representative_order(
 p_request_id uuid,p_representative_id uuid,p_items jsonb,p_note text,p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_id text := 'assistant_' || p_request_id::text;
 v_actor uuid := auth.uid();
 v_existing public.purchase_orders;
 v_rep public.profiles;
 v_prepared jsonb; v_expected jsonb; v_canonical jsonb; v_balances jsonb; v_spec jsonb; v_payload jsonb;
 v_total numeric; v_number text; v_now timestamptz:=now(); v_note text:=btrim(coalesce(p_note,''));
begin
 if not exists(select 1 from public.profiles where id=v_actor and status='activo' and role='administrador' and commercial_role='central_admin') then
  raise exception 'Se requiere administración central' using errcode='42501';
 end if;
 if p_request_id is null or p_representative_id is null or p_confirmed is distinct from true then raise exception 'Confirma el pedido' using errcode='22023'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Productos inválidos' using errcode='22023'; end if;
 if jsonb_array_length(p_items) not between 1 and 50 or char_length(v_note)>240 then raise exception 'Revisa productos y nota' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x where
  length(coalesce(x->>'productId','')) not between 1 and 160
  or coalesce(x->>'qty','') !~ '^[1-9][0-9]{0,4}$'
  or coalesce(x->>'unitPrice','') !~ '^[0-9]{1,9}([.][0-9]{1,2})?$')
  then raise exception 'Productos, cantidades o precios inválidos' using errcode='22023'; end if;
 if (select count(distinct x->>'productId') from jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) then raise exception 'Producto repetido' using errcode='22023'; end if;
 select jsonb_agg(jsonb_build_object('productId',x->>'productId','qty',(x->>'qty')::numeric,'unitPrice',(x->>'unitPrice')::numeric) order by x->>'productId')
 into v_expected from jsonb_array_elements(p_items) x;
 v_spec:=jsonb_build_object('actor',v_actor,'representative',p_representative_id,'items',v_expected,'note',v_note);
 perform pg_advisory_xact_lock(hashtextextended(v_id,0));
 select * into v_existing from public.purchase_orders where id=v_id;
 if found then
  if v_existing.payload->'assistantRequest' is distinct from v_spec then raise exception 'La solicitud ya fue usada con otros datos' using errcode='22023'; end if;
  return jsonb_build_object('id',v_existing.id,'order_number',v_existing.order_number,'total',v_existing.total,'reused',true);
 end if;
 select * into v_rep from public.profiles where id=p_representative_id and status='activo' and role<>'administrador'
  and commercial_role in ('regional_admin','regional_advanced','commercial_representative') for share;
 if not found then raise exception 'Representante activo no encontrado' using errcode='22023'; end if;
 perform p.id from public.products p where p.id in (select x->>'productId' from jsonb_array_elements(v_expected) x) order by p.id for share;
 v_balances:=public.nv131_inventory_balance();
 if exists(select 1 from jsonb_array_elements(v_expected) x where jsonb_typeof(v_balances->(x->>'productId')) is distinct from 'number' or (v_balances->>(x->>'productId'))::numeric < (x->>'qty')::numeric)
  then raise exception 'Cambió el stock disponible. Reabre el borrador.' using errcode='P0001'; end if;
 v_prepared:=public.prepare_representative_order_v7(p_representative_id,v_expected);
 select jsonb_agg(jsonb_build_object('productId',x->>'productId','qty',(x->>'qty')::numeric,'unitPrice',(x->>'unitPrice')::numeric) order by x->>'productId')
 into v_canonical from jsonb_array_elements(v_prepared->'items') x;
 if v_canonical is distinct from v_expected then raise exception 'Cambió un precio. Reabre el borrador.' using errcode='P0001'; end if;
 v_total:=(v_prepared->>'total')::numeric;
 v_number:=public.next_document_number_v7('NV-PED');
 v_payload:=jsonb_build_object('id',v_id,'orderNumber',v_number,'source','admin_direct','assistantRequest',v_spec,
  'representativeId',p_representative_id,'representativeName',coalesce(v_rep.full_name,v_rep.email,''),
  'representativePhone',coalesce(v_rep.phone,''),'representativeCity',coalesce(v_rep.city,''),
  'representativeDiscountPercent',v_prepared->'discountPercent','note',v_note,'items',v_prepared->'items','total',v_total,
  'sellerUserId',v_actor,'status','approved_pending_payment','paymentStatus','pending','createdAt',(extract(epoch from v_now)*1000)::bigint);
 insert into public.purchase_orders(id,order_number,representative_user_id,representative_name,status,payment_status,source,total,note,payload,approved_at,created_at,updated_at,updated_by)
 values(v_id,v_number,p_representative_id,coalesce(v_rep.full_name,v_rep.email,''),'approved_pending_payment','pending','admin_direct',v_total,v_note,v_payload,v_now,v_now,v_now,v_actor);
 return jsonb_build_object('id',v_id,'order_number',v_number,'total',v_total,'reused',false);
end;
$$;
revoke all on function public.nv131_register_representative_order(uuid,uuid,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function public.nv131_register_representative_order(uuid,uuid,jsonb,text,boolean) to authenticated;
