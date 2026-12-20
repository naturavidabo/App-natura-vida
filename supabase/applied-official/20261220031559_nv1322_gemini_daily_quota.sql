create or replace function public.nv1322_take_gemini_quota(p_actor uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare day_start timestamptz:=date_trunc('day',now(),'UTC'); global_hits integer; actor_hits integer;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='administrador' and commercial_role='central_admin' and status='activo') then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended('nv1322-gemini-daily:'||day_start::text,0));
 select hits into global_hits from public.nv12_rate where bucket='nv1322:gemini:global' and minute=day_start;
 select hits into actor_hits from public.nv12_rate where bucket='nv1322:gemini:'||p_actor::text and minute=day_start;
 if coalesce(global_hits,0)>=10 or coalesce(actor_hits,0)>=5 then return false; end if;
 insert into public.nv12_rate as r(bucket,minute,hits) values('nv1322:gemini:global',day_start,1),('nv1322:gemini:'||p_actor::text,day_start,1)
 on conflict(bucket,minute) do update set hits=r.hits+1;
 return true;
end $$;
revoke all on function public.nv1322_take_gemini_quota(uuid) from public,anon,authenticated;
grant execute on function public.nv1322_take_gemini_quota(uuid) to service_role;
notify pgrst,'reload schema';