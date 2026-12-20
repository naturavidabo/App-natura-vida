CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid primary key);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
CREATE TABLE public.business_roles(role_code text primary key);
CREATE TABLE public.stock_points(id text primary key);
CREATE TABLE public.document_sequences(prefix text primary key,next_value bigint not null,updated_at timestamptz not null);
CREATE TABLE public.sales(id text primary key,payload jsonb not null default '{}');
CREATE TABLE public.profiles(
"id" uuid not null,
"email" text not null,
"full_name" text default ''::text not null,
"phone" text default ''::text not null,
"city" text default ''::text not null,
"role" text default 'representante'::text not null,
"status" text default 'pendiente'::text not null,
"last_login_at" timestamp with time zone,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"representative_discount_percent" numeric default 0 not null,
"representative_price_group_id" text,
"avatar_url" text default ''::text not null,
"commercial_role" text default 'commercial_representative'::text not null,
"region_name" text default ''::text not null,
"manager_user_id" uuid,
"supplier_user_id" uuid,
"role_assigned_by" uuid,
"role_assigned_at" timestamp with time zone,
"role_note" text default ''::text not null,
"stock_owner_user_id" uuid,
"stock_point_id" text,
"operation_city" text default ''::text not null,
"seller_can_collect" boolean default false not null
);
CREATE TABLE public.products(
"id" text not null,
"name" text not null,
"category" text default 'General'::text not null,
"sku" text default ''::text not null,
"description" text default ''::text not null,
"cost" numeric default 0 not null,
"market_price" numeric default 0 not null,
"reseller_price" numeric default 0 not null,
"public_price" numeric default 0 not null,
"stock" numeric default 0 not null,
"photo" text,
"photo_url" text,
"status" text default 'active'::text not null,
"payload" jsonb default '{}'::jsonb not null,
"created_by" uuid,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null
);
CREATE TABLE public.purchase_orders(
"id" text not null,
"representative_user_id" uuid not null,
"representative_name" text default ''::text not null,
"status" text default 'submitted'::text not null,
"total" numeric default 0 not null,
"note" text default ''::text not null,
"payload" jsonb default '{}'::jsonb not null,
"created_at" timestamp with time zone default now() not null,
"updated_at" timestamp with time zone default now() not null,
"order_number" text,
"receipt_number" text,
"source" text default 'representative'::text not null,
"payment_status" text default 'pending'::text not null,
"approved_at" timestamp with time zone,
"paid_at" timestamp with time zone,
"cancelled_at" timestamp with time zone,
"updated_by" uuid,
"supplier_user_id" uuid,
"supplier_name" text default ''::text not null,
"region_name" text default ''::text not null,
"regional_manager_user_id" uuid
);
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_pkey" PRIMARY KEY (id);
ALTER TABLE public.products ADD CONSTRAINT "products_pkey" PRIMARY KEY (id);
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_pkey" PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_commercial_role_fkey" FOREIGN KEY (commercial_role) REFERENCES public.business_roles(role_code);
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_email_key" UNIQUE (email);
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_manager_user_id_fkey" FOREIGN KEY (manager_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_role_assigned_by_fkey" FOREIGN KEY (role_assigned_by) REFERENCES auth.users(id);
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_role_check" CHECK ((role = ANY (ARRAY['administrador'::text, 'representante'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_status_check" CHECK ((status = ANY (ARRAY['pendiente'::text, 'activo'::text, 'bloqueado'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_stock_owner_user_id_fkey" FOREIGN KEY (stock_owner_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_stock_point_id_fkey" FOREIGN KEY (stock_point_id) REFERENCES public.stock_points(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_supplier_user_id_fkey" FOREIGN KEY (supplier_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.products ADD CONSTRAINT "products_cost_check" CHECK ((cost >= (0)::numeric));
ALTER TABLE public.products ADD CONSTRAINT "products_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.products ADD CONSTRAINT "products_market_price_check" CHECK ((market_price >= (0)::numeric));
ALTER TABLE public.products ADD CONSTRAINT "products_public_price_check" CHECK ((public_price >= (0)::numeric));
ALTER TABLE public.products ADD CONSTRAINT "products_reseller_price_check" CHECK ((reseller_price >= (0)::numeric));
ALTER TABLE public.products ADD CONSTRAINT "products_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'archived'::text])));
ALTER TABLE public.products ADD CONSTRAINT "products_stock_check" CHECK ((stock >= (0)::numeric));
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_payment_status_check" CHECK ((payment_status = ANY (ARRAY['pending'::text, 'paid'::text])));
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_regional_manager_user_id_fkey" FOREIGN KEY (regional_manager_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_representative_user_id_fkey" FOREIGN KEY (representative_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'completed'::text, 'submitted'::text, 'modified'::text, 'approved_pending_payment'::text, 'paid'::text, 'cancelled'::text])));
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_supplier_user_id_fkey" FOREIGN KEY (supplier_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_total_check" CHECK ((total >= (0)::numeric));
ALTER TABLE public.purchase_orders ADD CONSTRAINT "purchase_orders_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES auth.users(id);
CREATE INDEX idx_purchase_orders_supplier_status ON public.purchase_orders USING btree (supplier_user_id, status, created_at DESC);
CREATE INDEX idx_purchase_orders_region_status ON public.purchase_orders USING btree (region_name, status, created_at DESC);
CREATE UNIQUE INDEX purchase_orders_order_number_v7_idx ON public.purchase_orders USING btree (order_number) WHERE (order_number IS NOT NULL);
CREATE UNIQUE INDEX purchase_orders_receipt_number_v7_idx ON public.purchase_orders USING btree (receipt_number) WHERE (receipt_number IS NOT NULL);
CREATE INDEX purchase_orders_representative_v7_idx ON public.purchase_orders USING btree (representative_user_id, created_at DESC);
CREATE INDEX purchase_orders_regional_manager_user_id_idx ON public.purchase_orders USING btree (regional_manager_user_id);
CREATE INDEX purchase_orders_updated_by_idx ON public.purchase_orders USING btree (updated_by);
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'administrador'
      and status = 'activo'
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_active_user()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'activo'
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_admin_v7(p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select auth.uid() is not null
     and p_user_id = auth.uid()
     and exists (
       select 1
       from public.profiles p
       where p.id = auth.uid()
         and lower(coalesce(p.role,'')) = 'administrador'
         and lower(coalesce(p.status,'')) = 'activo'
     );
$function$;
CREATE OR REPLACE FUNCTION public.nv800_is_central_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(
    select 1 from public.profiles p
    where p.id=auth.uid()
      and lower(coalesce(p.status,'activo'))='activo'
      and (lower(coalesce(p.role,''))='administrador' or p.commercial_role='central_admin')
  );
$function$;
CREATE OR REPLACE FUNCTION public.nv800_can_manage_user(p_target_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.nv800_is_central_admin()
    or exists(
      select 1
      from public.profiles me
      join public.profiles target on target.id=p_target_user_id
      where me.id=auth.uid()
        and me.commercial_role in('regional_admin','regional_advanced')
        and lower(coalesce(me.status,'activo'))='activo'
        and target.manager_user_id=auth.uid()
    );
$function$;
CREATE OR REPLACE FUNCTION public.next_document_number_v7(p_prefix text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_next bigint;
  v_prefix text := upper(trim(coalesce(p_prefix,'NV-DOC')));
begin
  if auth.uid() is null then raise exception 'Sesión no válida'; end if;
  if not exists(select 1 from public.profiles where id=auth.uid() and lower(coalesce(status,''))='activo') then
    raise exception 'La cuenta no está habilitada';
  end if;
  if v_prefix not in ('NV-PED','NV-REP','NV-VTA','NV-COT','NV-DOC') then raise exception 'Prefijo no válido'; end if;

  insert into public.document_sequences(prefix, next_value, updated_at)
  values (v_prefix, 2, now())
  on conflict (prefix) do update
    set next_value = public.document_sequences.next_value + 1,
        updated_at = now()
  returning next_value - 1 into v_next;

  return v_prefix || '-' || lpad(v_next::text, 6, '0');
end;
$function$;
CREATE OR REPLACE FUNCTION public.prepare_representative_order_v7(p_user_id uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_discount numeric := 0;
  v_product_id text;
  v_qty numeric;
  v_product public.products%rowtype;
  v_unit_price numeric;
  v_subtotal numeric;
  v_total numeric := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if p_user_id is null then raise exception 'Representante no válido'; end if;
  if jsonb_typeof(coalesce(p_items,'[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_items,'[]'::jsonb))=0 then
    raise exception 'El pedido no contiene productos';
  end if;

  select greatest(0,least(100,coalesce(representative_discount_percent,0)))
    into v_discount
  from public.profiles
  where id=p_user_id and lower(coalesce(role,''))<>'administrador' and lower(coalesce(status,''))='activo';
  if not found then raise exception 'Representante activo no encontrado'; end if;

  for v_product_id, v_qty in
    select item->>'productId', sum((item->>'qty')::numeric)
    from jsonb_array_elements(p_items) item
    where coalesce(item->>'productId','')<>''
      and coalesce(item->>'qty','') ~ '^[0-9]+$'
    group by item->>'productId'
  loop
    if v_qty <= 0 or v_qty <> trunc(v_qty) then raise exception 'Cantidad inválida'; end if;
    select * into v_product from public.products
      where id=v_product_id and status='active';
    if not found then raise exception 'Producto no disponible: %',v_product_id; end if;
    if v_qty > coalesce(v_product.stock,0) then raise exception 'Stock insuficiente para %',v_product.name; end if;
    if coalesce(v_product.reseller_price,0) <= 0 then raise exception 'Falta configurar precio para representante en %',v_product.name; end if;

    v_unit_price := round(v_product.reseller_price * (1 - v_discount/100), 2);
    v_subtotal := round(v_unit_price * v_qty, 2);
    v_total := v_total + v_subtotal;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'productId',v_product.id,
      'productName',v_product.name,
      'category',coalesce(v_product.category,'General'),
      'qty',v_qty,
      'unitPrice',v_unit_price,
      'subtotal',v_subtotal
    ));
  end loop;

  if jsonb_array_length(v_items)=0 or v_total<=0 then raise exception 'El pedido no contiene cantidades válidas'; end if;
  return jsonb_build_object('items',v_items,'total',round(v_total,2),'discountPercent',round(v_discount,2));
end;
$function$;
CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.nv800_prepare_purchase_order_context()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_profile public.profiles%rowtype;
  v_payload_supplier uuid;
  v_payload_manager uuid;
begin
  if new.representative_user_id is null then
    new.representative_user_id:=auth.uid();
  end if;

  select * into v_profile from public.profiles where id=new.representative_user_id;

  begin
    v_payload_supplier:=nullif(coalesce(new.payload->>'supplierUserId',''),'')::uuid;
  exception when invalid_text_representation then
    v_payload_supplier:=null;
  end;
  begin
    v_payload_manager:=nullif(coalesce(new.payload->>'regionalManagerUserId',''),'')::uuid;
  exception when invalid_text_representation then
    v_payload_manager:=null;
  end;

  new.supplier_user_id:=coalesce(new.supplier_user_id,v_payload_supplier,v_profile.supplier_user_id);
  new.regional_manager_user_id:=coalesce(new.regional_manager_user_id,v_payload_manager,v_profile.manager_user_id);
  new.region_name:=coalesce(nullif(new.region_name,''),nullif(new.payload->>'regionName',''),nullif(v_profile.region_name,''),v_profile.city,'');
  new.supplier_name:=coalesce(
    nullif(new.supplier_name,''),
    nullif(new.payload->>'supplierName',''),
    (select coalesce(nullif(full_name,''),email) from public.profiles where id=new.supplier_user_id),
    'Stock central Natura Vida'
  );
  return new;
end;
$function$;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_nv800_purchase_order_context BEFORE INSERT OR UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION nv800_prepare_purchase_order_context();
CREATE TRIGGER trg_purchase_orders_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
GRANT INSERT ON public.products TO authenticated;
GRANT SELECT ON public.products TO authenticated;
GRANT UPDATE ON public.products TO authenticated;
GRANT DELETE ON public.products TO authenticated;
GRANT TRUNCATE ON public.products TO authenticated;
GRANT REFERENCES ON public.products TO authenticated;
GRANT TRIGGER ON public.products TO authenticated;
GRANT INSERT ON public.profiles TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE ON public.profiles TO authenticated;
GRANT DELETE ON public.profiles TO authenticated;
GRANT TRUNCATE ON public.profiles TO authenticated;
GRANT REFERENCES ON public.profiles TO authenticated;
GRANT TRIGGER ON public.profiles TO authenticated;
GRANT SELECT ON public.purchase_orders TO authenticated;
GRANT TRUNCATE ON public.purchase_orders TO authenticated;
GRANT REFERENCES ON public.purchase_orders TO authenticated;
GRANT TRIGGER ON public.purchase_orders TO authenticated;
CREATE POLICY "products_admin_delete" ON public.products FOR DELETE TO authenticated USING (is_admin());
CREATE POLICY "products_admin_insert" ON public.products FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "products_admin_update" ON public.products FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "products_authenticated_read_v7" ON public.products FOR SELECT TO authenticated USING (((status = 'active'::text) OR is_admin_v7()));
CREATE POLICY "products_read_authenticated" ON public.products FOR SELECT TO authenticated USING (((status = 'active'::text) OR is_admin()));
CREATE POLICY "profiles_admin_update" ON public.profiles FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "profiles_read_own_or_admin" ON public.profiles FOR SELECT TO authenticated USING (((id = auth.uid()) OR is_admin()));
CREATE POLICY "nv800_purchase_orders_supplier_select" ON public.purchase_orders FOR SELECT TO authenticated USING (((supplier_user_id = auth.uid()) OR (regional_manager_user_id = auth.uid()) OR nv800_can_manage_user(representative_user_id)));
CREATE POLICY "orders_delete_admin" ON public.purchase_orders FOR DELETE TO authenticated USING (is_admin());
CREATE POLICY "orders_insert_own" ON public.purchase_orders FOR INSERT TO authenticated WITH CHECK (((representative_user_id = auth.uid()) AND is_active_user()));
CREATE POLICY "orders_read_own_or_admin" ON public.purchase_orders FOR SELECT TO authenticated USING (((representative_user_id = auth.uid()) OR is_admin()));
CREATE POLICY "orders_update_own_or_admin" ON public.purchase_orders FOR UPDATE TO authenticated USING (((representative_user_id = auth.uid()) OR is_admin())) WITH CHECK (((representative_user_id = auth.uid()) OR is_admin()));
CREATE POLICY "purchase_orders_admin_v7" ON public.purchase_orders FOR ALL TO authenticated USING (is_admin_v7()) WITH CHECK (is_admin_v7());
CREATE POLICY "purchase_orders_read_v7" ON public.purchase_orders FOR SELECT TO authenticated USING ((is_admin_v7() OR (representative_user_id = auth.uid())));
CREATE OR REPLACE FUNCTION public.nv131_inventory_balance()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;

