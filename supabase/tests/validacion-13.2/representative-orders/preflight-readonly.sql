-- Solo lectura. Ejecutar en el entorno candidato antes de cambiar la bandera.
-- Un true indica presencia, no sustituye la prueba con dos roles reales de laboratorio.
with relations as (
  select to_regclass('public.purchase_orders') as orders,
         to_regclass('public.profiles') as profiles,
         to_regclass('public.products') as products,
         to_regclass('public.document_sequences') as sequences
), fns as (
  select to_regprocedure('public.nv131_register_representative_order(uuid,uuid,jsonb,text,boolean)') as register,
         to_regprocedure('public.prepare_representative_order_v7(uuid,jsonb)') as pricing,
         to_regprocedure('public.nv131_inventory_balance()') as balance,
         to_regprocedure('public.next_document_number_v7(text)') as numbering
), meta as (
  select r.*,f.*,
         coalesce((select c.relrowsecurity from pg_catalog.pg_class c where c.oid=r.orders),false) orders_rls,
         exists(select 1 from pg_catalog.pg_attribute a where a.attrelid=r.orders and a.attname='representative_user_id' and not a.attisdropped)
         and exists(select 1 from pg_catalog.pg_attribute a where a.attrelid=r.orders and a.attname='payment_status' and not a.attisdropped)
         and exists(select 1 from pg_catalog.pg_attribute a where a.attrelid=r.orders and a.attname='source' and not a.attisdropped)
         and exists(select 1 from pg_catalog.pg_attribute a where a.attrelid=r.orders and a.attname='payload' and not a.attisdropped) order_columns
  from relations r cross join fns f
)
select jsonb_build_object(
  'purchase_orders_present',orders is not null,
  'profiles_present',profiles is not null,
  'products_present',products is not null,
  'document_sequences_present',sequences is not null,
  'required_order_columns',order_columns,
  'order_rls_enabled',orders_rls,
  'authenticated_orders_read',case when orders is null then false else has_table_privilege('authenticated',orders,'SELECT') end,
  'register_present',register is not null,
  'registration_permission',case when register is null then false else has_function_privilege('authenticated',register,'EXECUTE') and not has_function_privilege('anon',register,'EXECUTE') end,
  'canonical_pricing_present',pricing is not null,
  'commitment_adjusted_stock_present',balance is not null,
  'document_numbering_present',numbering is not null,
  'ready_for_role_smoke_test',orders is not null and profiles is not null and products is not null and sequences is not null and order_columns and orders_rls and register is not null and pricing is not null and balance is not null and numbering is not null and has_table_privilege('authenticated',orders,'SELECT') and has_function_privilege('authenticated',register,'EXECUTE') and not has_function_privilege('anon',register,'EXECUTE')
) as representative_order_preflight
from meta;
