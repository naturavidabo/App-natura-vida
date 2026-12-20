-- Read-only snapshot for the private Natura candidate. Does not change stock or orders.
create or replace function public.nv131_delivery_readiness_snapshot()
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 pending jsonb;
 all_balances jsonb;
 catalog jsonb;
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and status='activo' and role='administrador' and commercial_role='central_admin') then
   raise exception 'Solo administración central' using errcode='42501';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'created_at',o.created_at,'lines',o.lines) order by o.created_at,o.id),'[]'::jsonb)
 into pending
 from (select id,name,created_at,lines from public.nvwh_orders where status='pending' and sale_id is null order by created_at,id limit 301) o;
 if jsonb_array_length(pending)>300 then
   return jsonb_build_object('complete',false);
 end if;
 if jsonb_array_length(pending)=0 then
   return jsonb_build_object('complete',true,'orders',pending,'products','{}'::jsonb,'checkedAt',statement_timestamp());
 end if;
 all_balances:=public.nv131_inventory_balance();
 with wanted as (
   select distinct line->>'id' as id
   from jsonb_array_elements(pending) o
   cross join lateral jsonb_array_elements(case when jsonb_typeof(o->'lines')='array' then o->'lines' else '[]'::jsonb end) line
 )
 select coalesce(jsonb_object_agg(p.id,jsonb_build_object('name',p.name,'available',all_balances->p.id)),'{}'::jsonb)
 into catalog from wanted join public.products p on p.id=wanted.id where p.status='active';
 return jsonb_build_object('complete',true,'orders',pending,'products',catalog,'checkedAt',statement_timestamp());
end;
$$;
revoke all on function public.nv131_delivery_readiness_snapshot() from public,anon,authenticated;
grant execute on function public.nv131_delivery_readiness_snapshot() to authenticated;
