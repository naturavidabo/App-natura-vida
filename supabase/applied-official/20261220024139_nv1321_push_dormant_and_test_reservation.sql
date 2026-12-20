set local lock_timeout='3s';
create schema if not exists nvpush_private;
revoke all on schema nvpush_private from public,anon,authenticated;
create table nvpush_private.settings(singleton boolean primary key default true check(singleton),dispatch_url text,app_origin text,public_key text);
insert into nvpush_private.settings(singleton) values(true);
revoke all on nvpush_private.settings from public,anon,authenticated;
create table public.nvpush_devices(endpoint text primary key,user_id uuid not null references auth.users(id) on delete cascade,subscription jsonb not null,updated_at timestamptz not null default now());
create index nvpush_devices_user on public.nvpush_devices(user_id);
create table public.nvpush_outbox(id bigint generated always as identity primary key,message_id text not null,endpoint text not null references public.nvpush_devices(endpoint) on delete cascade,recipient uuid not null,attempts int not null default 0,retry_at timestamptz not null default now(),sent_at timestamptz,created_at timestamptz not null default now(),unique(message_id,endpoint));
create index nvpush_due on public.nvpush_outbox(retry_at) where sent_at is null;
alter table public.nvpush_devices enable row level security;
alter table public.nvpush_outbox enable row level security;
revoke all on public.nvpush_devices,public.nvpush_outbox from public,anon,authenticated;
grant select,insert,update,delete on public.nvpush_devices,public.nvpush_outbox to service_role;
create table nvpush_private.test_reservations(user_id uuid primary key references auth.users(id) on delete cascade,last_test timestamptz not null);
revoke all on nvpush_private.test_reservations from public,anon,authenticated;
create or replace function public.nvpush_active_user(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.profiles p where p.id=p_user and lower(coalesce(p.status,'')) in ('activo','active','approved'));
$$;
create or replace function public.nvpush_config(p_public text default null,p_private text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg nvpush_private.settings; v_private text;
begin
 select * into cfg from nvpush_private.settings where singleton for update;
 if cfg.app_origin is not null and cfg.public_key is null and p_public is not null and p_private is not null then
  if p_public !~ '^[A-Za-z0-9_-]{87}$' or p_private !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'Invalid key'; end if;
  perform vault.create_secret(p_private,'nvpush_vapid_private');
  update nvpush_private.settings set public_key=p_public where singleton returning * into cfg;
 end if;
 if cfg.public_key is not null then select decrypted_secret into v_private from vault.decrypted_secrets where name='nvpush_vapid_private'; end if;
 return jsonb_build_object('publicKey',cfg.public_key,'privateKey',v_private,'origin',cfg.app_origin);
end $$;
create or replace function public.nvpush_check_dispatch(p_secret text) returns boolean language sql stable security definer set search_path='' as $$
select coalesce(length(p_secret)>50 and exists(select from nvpush_private.settings where singleton and dispatch_url is not null) and p_secret=(select decrypted_secret from vault.decrypted_secrets where name='nvpush_dispatch'),false);
$$;
create or replace function public.nvpush_claim(p_message text default null)
returns table(id bigint,endpoint text,subscription jsonb,attempts int) language sql security definer set search_path='' as $$
 with due as (
 select q.id from public.nvpush_outbox q
 join public.nvpush_devices d on d.endpoint=q.endpoint and d.user_id=q.recipient
 join public.messages m on m.id=q.message_id and m.status='unread'
 join public.profiles p on p.id=q.recipient
 where exists(select from nvpush_private.settings where singleton and dispatch_url is not null)
 and q.sent_at is null and q.retry_at<=now() and q.attempts<5 and q.created_at>now()-interval '12 hours'
 and (p_message is null or q.message_id=p_message) and public.nvpush_active_user(q.recipient)
 and q.recipient is distinct from m.sender_user_id
 and (m.recipient_user_id=q.recipient or (m.recipient_user_id is null and lower(m.recipient_role)='administrador' and (p.commercial_role='central_admin' or ((p.commercial_role is null or p.commercial_role='') and lower(coalesce(p.role,'')) in ('admin','administrador')))))
 order by q.retry_at,q.id limit 20 for update of q skip locked
 ), claim as (update public.nvpush_outbox q set attempts=q.attempts+1,retry_at=now()+interval '1 minute' from due where q.id=due.id returning q.id,q.endpoint,q.recipient,q.attempts)
 select c.id,c.endpoint,d.subscription,c.attempts from claim c join public.nvpush_devices d on c.endpoint=d.endpoint and c.recipient=d.user_id;
$$;
create or replace function public.nvpush_reserve_test(p_user uuid,p_endpoint text) returns boolean language plpgsql security definer set search_path='' as $$
declare reserved uuid;
begin
 if not exists(select from nvpush_private.settings where singleton and app_origin is not null) or p_user is null or not public.nvpush_active_user(p_user) or not exists(select from public.nvpush_devices where user_id=p_user and endpoint=p_endpoint) then return false; end if;
 insert into nvpush_private.test_reservations as r(user_id,last_test) values(p_user,clock_timestamp())
 on conflict(user_id) do update set last_test=excluded.last_test where r.last_test<excluded.last_test-interval '60 seconds' returning user_id into reserved;
 return reserved is not null;
end $$;
revoke all on function public.nvpush_active_user(uuid),public.nvpush_config(text,text),public.nvpush_check_dispatch(text),public.nvpush_claim(text),public.nvpush_reserve_test(uuid,text) from public,anon,authenticated;
grant execute on function public.nvpush_active_user(uuid),public.nvpush_config(text,text),public.nvpush_check_dispatch(text),public.nvpush_claim(text),public.nvpush_reserve_test(uuid,text) to service_role;
notify pgrst,'reload schema';