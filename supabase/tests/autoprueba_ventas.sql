-- Exclusivamente en una base local descartable nv12_fixture_*. No ejecutar en producción.
do $$
declare
  v_admin uuid; v_prod text; v_s0 numeric; v_s1 numeric; v_s2 numeric; v_s3 numeric;
  v_res jsonb; v_out text := ''; v_movs int;
begin
  if not starts_with(current_database(), 'nv12_fixture_') then
    raise exception 'Prueba bloqueada fuera de una base local descartable';
  end if;
  select id into v_admin from public.profiles where lower(role)='administrador' and lower(status)='activo' limit 1;
  select id, stock into v_prod, v_s0 from public.products where status='active' and stock>=3 order by stock desc limit 1;
  if v_admin is null or v_prod is null then raise exception 'SIN_DATOS_PARA_PROBAR'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  v_res := public.register_sale_atomic(jsonb_build_object('id','test_void_1','total',10,'paymentMethod','cash','amountPaid',4,'clientName','Prueba Anulacion'), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',2)));
  select stock into v_s1 from public.products where id=v_prod;
  v_out := v_out || format('[1] venta parcial: estado=%s pendiente=%s stock %s->%s | ', v_res#>>'{payload,paymentStatus}', v_res#>>'{payload,pendingBalance}', v_s0, v_s1);

  begin perform public.register_sale_atomic(jsonb_build_object('id','test_void_2','total',10,'paymentMethod','credit','amountPaid',0,'clientName','Cliente ocasional'), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',1))); v_out := v_out || '[2a] FALLO | ';
  exception when others then v_out := v_out || '[2a] rechazo crédito sin cliente real OK | '; end;
  begin perform public.register_sale_atomic(jsonb_build_object('id','test_void_3','total',10,'paymentMethod','cash','amountPaid',99,'clientName','X Y'), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',1))); v_out := v_out || '[2b] FALLO | ';
  exception when others then v_out := v_out || '[2b] rechazo cobro mayor al total OK | '; end;
  begin perform public.register_sale_atomic(jsonb_build_object('id','test_void_4','total',10,'paymentMethod','qr','amountPaid',3,'clientName','X Y'), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',1))); v_out := v_out || '[2c] FALLO | ';
  exception when others then v_out := v_out || '[2c] rechazo QR parcial OK | '; end;

  v_res := public.register_sale_atomic(jsonb_build_object('id','test_void_5','total',20,'paymentMethod','credit','amountPaid',0,'clientName','Prueba Fio'), jsonb_build_array(jsonb_build_object('product_id',v_prod,'qty',1)));
  v_out := v_out || format('[3] al fío: estado=%s pendiente=%s | ', v_res#>>'{payload,paymentStatus}', v_res#>>'{payload,pendingBalance}');

  begin perform public.void_sale_atomic('test_void_1','x'); v_out := v_out || '[4a] FALLO | ';
  exception when others then v_out := v_out || '[4a] exige motivo OK | '; end;
  v_res := public.void_sale_atomic('test_void_1','prueba automatica');
  select stock into v_s2 from public.products where id=v_prod;
  v_out := v_out || format('[4b] anulada: voided=%s stockRestaurado=%s | ', v_res#>>'{payload,voided}', v_res#>>'{payload,stockRestored}');
  v_res := public.void_sale_atomic('test_void_1','prueba automatica');
  select stock into v_s3 from public.products where id=v_prod;
  select count(*) into v_movs from public.stock_movements_v7 where order_id='test_void_1' and movement_type='admin_sale_void';
  v_out := v_out || format('[4c] segunda anulación: stock estable=%s reversas=%s', (v_s3 = v_s2), v_movs);
  raise exception 'RESULTADO_PRUEBA(se revierte todo): %', v_out;
end $$;
