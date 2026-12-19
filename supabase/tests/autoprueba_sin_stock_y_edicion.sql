-- Exclusivamente en una base local descartable nv12_fixture_*. No ejecutar en producción.
do $$
declare
  v_admin uuid; v_prod text; v_s0 int; v_s numeric; v_res jsonb; v_out text := ''; v_net numeric;
begin
  if not starts_with(current_database(), 'nv12_fixture_') then
    raise exception 'Prueba bloqueada fuera de una base local descartable';
  end if;
  select id into v_admin from public.profiles where lower(role)='administrador' and lower(status)='activo' limit 1;
  select id, stock::int into v_prod, v_s0 from public.products where status='active' and stock>=2 order by stock desc limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_res := public.register_sale_atomic(jsonb_build_object('id','test_e_1','documentNumber','NV-TEST-1','total',100,'paymentMethod','cash','amountPaid',100,'clientName','Prueba Edit','items','[]'::jsonb), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',v_s0+3)));
  select stock into v_s from public.products where id=v_prod;
  v_out := v_out || format('[1] vendido %s con stock %s: stock queda %s, backorders=%s | ', v_s0+3, v_s0, v_s, v_res#>>'{payload,backorders}');
  v_res := public.edit_sale_atomic('test_e_1', jsonb_build_object('total',120,'clientName','Prueba Edit','items','[]'::jsonb), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',v_s0+1)), 'cliente quiere menos');
  select stock into v_s from public.products where id=v_prod;
  v_out := v_out || format('[2] editada: id=%s recibo=%s stock=%s backorders=%s edited=%s | ', v_res->>'id', v_res#>>'{payload,documentNumber}', v_s, v_res#>>'{payload,backorders}', v_res#>>'{payload,edited}');
  v_res := public.edit_sale_atomic('test_e_1', jsonb_build_object('total',30,'clientName','Prueba Edit','items','[]'::jsonb), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',1)), 'ajuste');
  select stock into v_s from public.products where id=v_prod;
  v_out := v_out || format('[3] editada a 1: stock=%s (esperado %s) backorders=%s editCount=%s | ', v_s, v_s0-1, v_res#>>'{payload,backorders}', v_res#>>'{payload,editCount}');
  v_res := public.void_sale_atomic('test_e_1','prueba');
  select stock into v_s from public.products where id=v_prod;
  select -coalesce(sum(quantity),0) into v_net from public.stock_movements_v7 where order_id='test_e_1';
  v_out := v_out || format('[4] anulada tras editar: stock=%s (esperado %s) neto=%s', v_s, v_s0, v_net);
  raise exception 'RESULTADO_PRUEBA(se revierte todo): %', v_out;
end $$;
