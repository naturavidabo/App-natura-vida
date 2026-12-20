-- Additive setup. The approved environment URL is set separately before enabling dispatch.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create schema if not exists nvpush_private;
revoke all on schema nvpush_private from public, anon, authenticated;
create table if not exists nvpush_private.settings (
  singleton boolean primary key default true check (singleton),
  dispatch_url text,
  app_origin text,
  public_key text
);
insert into nvpush_private.settings(singleton) values(true) on conflict do nothing;
select vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'nvpush_dispatch')
where not exists(select 1 from vault.secrets where name='nvpush_dispatch');
create table if not exists public.nvpush_devices (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists nvpush_devices_user on public.nvpush_devices(user_id);
create table if not exists public.nvpush_outbox (
  id bigint generated always as identity primary key,
  message_id text not null,
  endpoint text not null references public.nvpush_devices(endpoint) on delete cascade,
  recipient uuid not null,
  attempts int not null default 0,
  retry_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(message_id,endpoint)
);
create index if not exists nvpush_due on public.nvpush_outbox(retry_at) where sent_at is null;
alter table public.nvpush_devices enable row level security;
alter table public.nvpush_outbox enable row level security;
revoke all on public.nvpush_devices, public.nvpush_outbox from public, anon, authenticated;
grant select, insert, update, delete on public.nvpush_devices, public.nvpush_outbox to service_role;

create or replace function public.nvpush_active_user(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$select exists(select 1 from public.profiles p where p.id=p_user and lower(coalesce(p.status,'')) in ('activo','active','approved'));$$;

create or replace function public.nvpush_config(p_public text default null,p_private text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cfg nvpush_private.settings; v_private text;
begin
  select * into cfg from nvpush_private.settings where singleton for update;
  if cfg.public_key is null and p_public is not null and p_private is not null then
    perform vault.create_secret(p_private,'nvpush_vapid_private');
    update nvpush_private.settings set public_key=p_public where singleton returning * into cfg;
  end if;
  select decrypted_secret into v_private from vault.decrypted_secrets where name='nvpush_vapid_private';
  return jsonb_build_object('publicKey',cfg.public_key,'privateKey',v_private,'origin',cfg.app_origin);
end $$;

create or replace function public.nvpush_check_dispatch(p_secret text) returns boolean
language sql stable security definer set search_path='' as $$
select coalesce(length(p_secret)>50 and p_secret=(select decrypted_secret from vault.decrypted_secrets where name='nvpush_dispatch'),false);
$$;

create or replace function public.nvpush_claim(p_message text default null)
returns table(id bigint, endpoint text, subscription jsonb, attempts int)
language sql security definer set search_path='' as $$
  with due as (
    select q.id from public.nvpush_outbox q
    join public.nvpush_devices d on d.endpoint=q.endpoint and d.user_id=q.recipient
    join public.messages m on m.id=q.message_id and m.status='unread'
    where q.sent_at is null and q.retry_at<=now() and q.attempts<5
      and q.created_at>now()-interval '12 hours'
      and (p_message is null or q.message_id=p_message)
      and public.nvpush_active_user(q.recipient)
    order by q.retry_at, q.id limit 20 for update of q skip locked
  ), claim as (
    update public.nvpush_outbox q set attempts=q.attempts+1,retry_at=now()+interval '1 minute'
    from due where q.id=due.id returning q.id,q.endpoint,q.recipient,q.attempts
  ) select c.id,c.endpoint,d.subscription,c.attempts from claim c join public.nvpush_devices d on c.endpoint=d.endpoint and c.recipient=d.user_id;
$$;

create or replace function nvpush_private.kick(p_message text default null) returns void
language plpgsql security definer set search_path='' as $$
declare destination text; secret text;
begin
  select dispatch_url into destination from nvpush_private.settings where singleton;
  if destination is null then return; end if;
  if not exists(
    select 1 from public.nvpush_outbox q join public.messages m on q.message_id=m.id and m.status='unread'
    where q.sent_at is null and q.retry_at<=now() and q.attempts<5 and q.created_at>now()-interval '12 hours'
      and (p_message is null or q.message_id=p_message)
  ) then return;end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='nvpush_dispatch';
  if secret is null then return;end if;
  perform net.http_post(url:=destination,headers:=jsonb_build_object('Content-Type','application/json','x-nv-dispatch',secret),
    body:=jsonb_build_object('action','dispatch','messageId',p_message),timeout_milliseconds:=20000);
end $$;

create or replace function nvpush_private.on_message() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status<>'unread' then return new;end if;
  insert into public.nvpush_outbox(message_id,endpoint,recipient)
  select new.id,d.endpoint,d.user_id
  from public.nvpush_devices d join public.profiles p on p.id=d.user_id
  where d.user_id is distinct from new.sender_user_id and public.nvpush_active_user(d.user_id)
  and (d.user_id=new.recipient_user_id
       or (new.recipient_user_id is null and lower(new.recipient_role)='administrador'
           and (p.commercial_role='central_admin' or ((p.commercial_role is null or p.commercial_role='') and lower(coalesce(p.role,'')) in ('admin','administrador')))))
  on conflict do nothing;
  begin perform nvpush_private.kick(new.id); exception when others then null; end;
  return new;
end $$;

revoke all on function public.nvpush_active_user(uuid),public.nvpush_config(text,text),public.nvpush_check_dispatch(text),public.nvpush_claim(text) from public,anon,authenticated;
grant execute on function public.nvpush_active_user(uuid),public.nvpush_config(text,text),public.nvpush_check_dispatch(text),public.nvpush_claim(text) to service_role;
revoke all on function nvpush_private.kick(text),nvpush_private.on_message() from public,anon,authenticated;
create trigger nvpush_message_created after insert on public.messages for each row execute function nvpush_private.on_message();
select cron.schedule('nvpush-retry','* * * * *','select nvpush_private.kick()');
select cron.schedule('nvpush-cleanup','21 3 * * *','delete from public.nvpush_outbox where created_at < now() - interval ''14 days''');
