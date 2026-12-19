-- Solo para la copia de pruebas: producción ya tiene public.messages.
create table public.messages (
  "id" text not null,
  "type" text default 'general'::text not null,
  "title" text default 'Mensaje'::text not null,
  "body" text default ''::text not null,
  "sender_user_id" uuid not null,
  "sender_name" text default ''::text not null,
  "sender_role" text default ''::text not null,
  "recipient_role" text default 'Administrador'::text not null,
  "recipient_user_id" uuid,
  "status" text default 'unread'::text not null,
  "payload" jsonb default '{}'::jsonb not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  PRIMARY KEY (id),
  FOREIGN KEY (recipient_user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CHECK ((status = ANY (ARRAY['unread'::text, 'read'::text, 'archived'::text])))
);
alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated, public;
grant select, insert, update on public.messages to authenticated;
create policy messages_visible on public.messages for select to authenticated using (sender_user_id=auth.uid() OR recipient_user_id=auth.uid() OR (recipient_user_id is null AND lower(recipient_role)='administrador' AND public.is_admin()));
create policy messages_sender on public.messages for insert to authenticated with check (sender_user_id=auth.uid() AND public.is_active_user() AND (recipient_user_id is not null OR lower(recipient_role)='administrador'));
create policy messages_update on public.messages for update to authenticated using (sender_user_id=auth.uid() OR recipient_user_id=auth.uid() OR (recipient_user_id is null AND lower(recipient_role)='administrador' AND public.is_admin())) with check (sender_user_id=auth.uid() OR recipient_user_id=auth.uid() OR (recipient_user_id is null AND lower(recipient_role)='administrador' AND public.is_admin()));
create trigger trg_messages_updated_at before update on public.messages for each row execute function public.touch_updated_at();
alter publication supabase_realtime add table public.messages;
notify pgrst, 'reload schema';