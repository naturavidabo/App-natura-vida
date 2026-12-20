-- Read and revalidate outstanding quantities without changing their fulfillment.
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
 -- Do not wait behind a sale/fulfillment; ask the admin to check again.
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
