-- Read-only inventory summary. Central admins only; no sale or client details return.
create or replace function public.nv131_inventory_balance()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare owner uuid:=auth.uid(); summary jsonb;
begin
 if owner is null or not exists(select 1 from public.profiles where id=owner and role='administrador' and commercial_role='central_admin' and status='activo') then
   raise exception 'Not authorized' using errcode='42501';
 end if;
 with confirmed as (
   select line.key as product_id,
     sum(case when jsonb_typeof(line.value) in ('number','string') and (line.value #>> '{}') ~ '^[0-9]+([.]0+)?$'
              then (line.value #>> '{}')::numeric end) as committed,
     bool_and(jsonb_typeof(line.value) in ('number','string') and (line.value #>> '{}') ~ '^[0-9]+([.]0+)?$') as valid
   from public.sales s cross join lateral jsonb_each(case when jsonb_typeof(s.payload->'backorders')='object' then s.payload->'backorders' else '{}'::jsonb end) line
   where s.payload->>'hasBackorder'='true'
     and coalesce(s.payload->>'voided','false')<>'true'
     and coalesce(s.payload->>'paymentStatus','')<>'voided'
   group by line.key
 )
 select coalesce(jsonb_object_agg(p.id,case when p.stock is null or (c.product_id is not null and c.valid is distinct from true) then null else p.stock-coalesce(c.committed,0) end),'{}'::jsonb)
 into summary from public.products p left join confirmed c on c.product_id=p.id where p.status='active';
 return summary;
end $$;
revoke all on function public.nv131_inventory_balance() from public,anon,authenticated;
grant execute on function public.nv131_inventory_balance() to authenticated;
