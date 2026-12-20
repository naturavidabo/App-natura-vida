create table if not exists public.nv12_inbox (
 id uuid primary key default gen_random_uuid(), channel text not null check(channel in ('web','whatsapp')),
 external_id text not null, kind text not null check(kind in ('order','message')),
 data jsonb not null, status text not null default 'pending' check(status in ('pending','reviewed')),
 created_at timestamptz not null default now(), unique(channel,external_id)
);
create table if not exists public.nv12_audit (
 id uuid primary key default gen_random_uuid(), actor uuid not null, request_id uuid not null,
 action text not null, detail jsonb not null, created_at timestamptz not null default now(),unique(actor,request_id)
);
create table if not exists public.nv12_rate (
 bucket text not null, minute timestamptz not null, hits integer not null, primary key(bucket,minute)
);
create table if not exists public.nv12_diagnostics (
 id uuid primary key default gen_random_uuid(), actor uuid not null, kind text not null,
 component text not null, created_at timestamptz not null default now()
);
alter table public.nv12_inbox enable row level security;
alter table public.nv12_audit enable row level security;
alter table public.nv12_rate enable row level security;
alter table public.nv12_diagnostics enable row level security;
revoke all on public.nv12_inbox,public.nv12_audit,public.nv12_rate,public.nv12_diagnostics from public,anon,authenticated;
grant select,insert,update,delete on public.nv12_inbox,public.nv12_audit,public.nv12_rate,public.nv12_diagnostics to service_role;
create or replace function public.nv12_take_quota(p_bucket text,p_limit integer) returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer; begin
 insert into public.nv12_rate as r(bucket,minute,hits) values(p_bucket,date_trunc('minute',now()),1)
 on conflict(bucket,minute) do update set hits=r.hits+1 returning hits into n;
 return n<=p_limit;
end; $$;
revoke all on function public.nv12_take_quota(text,integer) from public,anon,authenticated;
grant execute on function public.nv12_take_quota(text,integer) to service_role;
notify pgrst,'reload schema';