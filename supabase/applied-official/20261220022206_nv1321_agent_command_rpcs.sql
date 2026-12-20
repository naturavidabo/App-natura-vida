create or replace function public.nv12_apply_command(p_actor uuid,p_request uuid,p_product text,p_kind text,p_expected numeric,p_after numeric)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item record; previous numeric; result jsonb; prior_action text; movement_id text;
begin
 if p_actor is null or p_request is null or p_product is null or p_kind is null or p_kind not in ('price','stock') or p_expected is null or p_after is null then raise exception 'Invalid command'; end if;
 perform 1 from public.profiles where id=p_actor and commercial_role='central_admin' and role='administrador' and status='activo' for share;
 if not found then raise exception 'Not authorized'; end if;
 if p_expected::text in ('NaN','Infinity','-Infinity') or p_after::text in ('NaN','Infinity','-Infinity') or p_expected<0 or p_after<=0 then raise exception 'Invalid value'; end if;
 if p_kind='price' and (p_after>1000000 or round(p_after,2)<>p_after) then raise exception 'Invalid price'; end if;
 if p_kind='stock' and (p_expected<>trunc(p_expected) or p_after<>trunc(p_after) or p_after-p_expected<=0 or p_after-p_expected>1000000 or p_after>1000000000) then raise exception 'Invalid quantity'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||':'||p_request::text,0));
 select a.detail,a.action into result,prior_action from public.nv12_audit a where actor=p_actor and request_id=p_request;
 if found then
   if prior_action is distinct from (case when p_kind='price' then 'set_public_price' else 'add_stock' end) or result->>'product_id' is distinct from p_product or (result->>'before')::numeric is distinct from p_expected or (result->>'after')::numeric is distinct from p_after then raise exception 'Request ID conflict'; end if;
   return result;
 end if;
 select id,name,public_price,stock into item from public.products where id=p_product and status='active' for update;
 if not found then raise exception 'Product unavailable'; end if;
 previous:=case when p_kind='price' then item.public_price else item.stock end;
 if previous is distinct from p_expected then raise exception 'Value changed'; end if;
 if p_kind='price' then
   update public.products set public_price=p_after,payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object('publicPrice',p_after,'unitPriceFixed',p_after),updated_at=now() where id=p_product;
 else
   movement_id:='nv12-'||p_request::text;
   update public.products set stock=p_after,payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object('stock',p_after,'adminStock',p_after),updated_at=now() where id=p_product;
   insert into public.app_records(store_name,record_id,owner_user_id,visibility,payload)
    values('inventoryMovements',movement_id,p_actor,'private',jsonb_build_object('id',movement_id,'productId',p_product,'productName',item.name,'type','adjustment','qty',p_after-previous,'stockAfter',p_after,'reason','Ingreso por asistente Natura Vida','date',floor(extract(epoch from clock_timestamp())*1000),'syncStatus','cloud','actor',p_actor,'requestId',p_request));
 end if;
 result:=jsonb_build_object('kind',p_kind,'product_id',p_product,'product_name',item.name,'before',previous,'after',p_after,'old_price',case when p_kind='price' then previous end,'new_price',case when p_kind='price' then p_after end,'delta',case when p_kind='stock' then p_after-previous end,'movement_id',movement_id,'actor',p_actor,'request_id',p_request);
 insert into public.nv12_audit(actor,request_id,action,detail) values(p_actor,p_request,case when p_kind='price' then 'set_public_price' else 'add_stock' end,result);
 return result;
end; $$;
revoke all on function public.nv12_apply_command(uuid,uuid,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.nv12_apply_command(uuid,uuid,text,text,numeric,numeric) to service_role;
create or replace function public.nv131_stock_balance(p_product text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('physical',p.stock,'committed',coalesce(sum(
   case when jsonb_typeof(s.payload->'backorders'->p.id) in ('number','string')
         and (s.payload->'backorders'->>p.id) ~ '^[0-9]+([.]0+)?$'
        then (s.payload->'backorders'->>p.id)::numeric end),0),
 'valid',count(s.id) = count(case when jsonb_typeof(s.payload->'backorders'->p.id) in ('number','string')
         and (s.payload->'backorders'->>p.id) ~ '^[0-9]+([.]0+)?$' then 1 end))
 from public.products p left join public.sales s
   on (s.payload->'backorders') ? p.id
   and s.payload->>'hasBackorder'='true'
   and coalesce(s.payload->>'voided','false')<>'true'
   and coalesce(s.payload->>'paymentStatus','')<>'voided'
 where p.id=p_product and p.status='active'
 group by p.id,p.stock
$$;
revoke all on function public.nv131_stock_balance(text) from public,anon,authenticated;
grant execute on function public.nv131_stock_balance(text) to service_role;
create or replace function public.nv131_apply_stock_balance(p_actor uuid,p_request uuid,p_product text,p_before numeric,p_after numeric,p_committed numeric)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare balance jsonb; saved jsonb; result jsonb;
begin
 if p_actor is null or p_request is null or p_product is null or p_committed is null or p_committed < 0 or p_committed > 1000000000 or p_committed<>trunc(p_committed) then raise exception 'Invalid balance'; end if;
 perform 1 from public.profiles where id=p_actor and commercial_role='central_admin' and role='administrador' and status='activo' for share;
 if not found then raise exception 'Not authorized'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||':'||p_request::text,0));
 select a.detail into saved from public.nv12_audit a where a.actor=p_actor and a.request_id=p_request;
 if found then
   if (saved->>'committed')::numeric is distinct from p_committed then raise exception 'Request ID conflict'; end if;
   return public.nv12_apply_command(p_actor,p_request,p_product,'stock',p_before,p_after);
 end if;
 lock table public.sales in share mode nowait;
 balance:=public.nv131_stock_balance(p_product);
 if balance is null or balance->>'valid'<>'true' or (balance->>'physical')::numeric is distinct from p_before or (balance->>'committed')::numeric is distinct from p_committed then raise exception 'Balance changed'; end if;
 result:=public.nv12_apply_command(p_actor,p_request,p_product,'stock',p_before,p_after)||
   jsonb_build_object('committed',p_committed,'available_before',p_before-p_committed,'available_after',p_after-p_committed);
 update public.nv12_audit a set detail=result where a.actor=p_actor and a.request_id=p_request;
 return result;
end $$;
revoke all on function public.nv131_apply_stock_balance(uuid,uuid,text,numeric,numeric,numeric) from public,anon,authenticated;
grant execute on function public.nv131_apply_stock_balance(uuid,uuid,text,numeric,numeric,numeric) to service_role;
notify pgrst,'reload schema';