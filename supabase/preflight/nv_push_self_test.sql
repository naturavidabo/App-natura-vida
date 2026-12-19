alter table public.nvpush_devices add column if not exists last_test_at timestamptz;
create or replace function public.nvpush_reserve_test(p_user uuid,p_endpoint text)
returns boolean language sql security definer set search_path='' as $$
with updated as (
  update public.nvpush_devices set last_test_at=now()
  where user_id=p_user and endpoint=p_endpoint and public.nvpush_active_user(p_user)
  and (last_test_at is null or last_test_at<now()-interval '1 minute') returning 1
) select exists(select 1 from updated);
$$;
revoke all on function public.nvpush_reserve_test(uuid,text) from public,anon,authenticated;
grant execute on function public.nvpush_reserve_test(uuid,text) to service_role;