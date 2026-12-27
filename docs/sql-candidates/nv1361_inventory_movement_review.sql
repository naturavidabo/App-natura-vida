-- REVIEW CANDIDATE ONLY. Not in migrations, not installed or deployed.
-- Requires isolated Postgres/Supabase integration tests (see closure checklist).
-- Service-only writer; an Edge route must validate actor JWT, require explicit confirmation
-- and bind/sign every field including reason and destination before invoking this RPC.
CREATE OR REPLACE FUNCTION public.nv1361_apply_inventory_movement(
 p_actor uuid, p_request uuid, p_product text, p_kind text,
 p_before numeric, p_after numeric, p_committed numeric, p_reason text,
 p_point text DEFAULT NULL, p_point_before numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
 v_product record; v_point record; v_balance jsonb; v_previous jsonb; v_action text;
 v_intent jsonb; v_result jsonb; v_delta numeric; v_point_balance numeric;
 v_movement text; v_reason text;
BEGIN
 IF p_actor IS NULL OR p_request IS NULL OR p_product IS NULL OR length(p_product)>160
    OR p_kind IS NULL OR p_kind NOT IN ('withdraw','set','transfer')
    OR p_before IS NULL OR p_after IS NULL OR p_committed IS NULL
    OR p_before::text IN ('NaN','Infinity','-Infinity')
    OR p_after::text IN ('NaN','Infinity','-Infinity')
    OR p_committed::text IN ('NaN','Infinity','-Infinity')
    OR p_before<>trunc(p_before) OR p_after<>trunc(p_after) OR p_committed<>trunc(p_committed)
    OR p_before<0 OR p_after<0 OR p_committed<0
    OR p_before>1000000000 OR p_after>1000000000 OR p_committed>1000000000
    OR p_before=p_after OR abs(p_after-p_before)>1000000
    OR p_kind IN ('withdraw','transfer') AND p_after>=p_before
    OR p_after<p_committed
 THEN RAISE EXCEPTION 'Invalid movement'; END IF;
 v_reason:=trim(coalesce(p_reason,''));
 IF length(v_reason)<3 OR length(v_reason)>500 THEN RAISE EXCEPTION 'Reason required'; END IF;
 IF p_kind='transfer' THEN
   IF p_point IS NULL OR length(p_point)>160 OR p_point_before IS NULL
      OR p_point_before::text IN ('NaN','Infinity','-Infinity')
      OR p_point_before<>trunc(p_point_before) OR p_point_before<0
      OR p_point_before+(p_before-p_after)>1000000000
   THEN RAISE EXCEPTION 'Invalid destination'; END IF;
 ELSIF p_point IS NOT NULL OR p_point_before IS NOT NULL THEN
   RAISE EXCEPTION 'Unexpected destination';
 END IF;

 PERFORM 1 FROM public.profiles WHERE id=p_actor AND role='administrador'
 AND commercial_role='central_admin' AND status='activo' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Not authorized'; END IF;
 v_intent:=jsonb_build_object('product',p_product,'kind',p_kind,'before',p_before,'after',p_after,
     'committed',p_committed,'reason',v_reason,'point',p_point,'point_before',p_point_before);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text||':'||p_request::text,0));
 SELECT a.detail,a.action INTO v_previous,v_action FROM public.nv12_audit a
 WHERE a.actor=p_actor AND a.request_id=p_request;
 IF FOUND THEN
   IF v_action IS DISTINCT FROM 'inventory_movement_v1361'
      OR v_previous->'intent' IS DISTINCT FROM v_intent THEN RAISE EXCEPTION 'Request ID conflict'; END IF;
   RETURN v_previous;
 END IF;

 -- Same sales serialization discipline as nv131_apply_stock_balance. No waiting for sales:
 -- conflict means caller must re-read, and the whole transaction rolls back.
 LOCK TABLE public.sales IN SHARE MODE NOWAIT;
 IF p_kind='transfer' THEN
   SELECT id,owner_user_id INTO v_point FROM public.stock_points
   WHERE id=p_point AND owner_user_id=p_actor AND status='active' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Destination not authorized'; END IF;
 END IF;
 SELECT id,name,stock INTO v_product FROM public.products WHERE id=p_product AND status='active' FOR UPDATE;
 IF NOT FOUND OR v_product.stock IS DISTINCT FROM p_before THEN RAISE EXCEPTION 'Stock changed'; END IF;
 v_balance:=public.nv131_stock_balance(p_product);
 IF v_balance IS NULL OR v_balance->>'valid' IS DISTINCT FROM 'true'
 OR (v_balance->>'physical')::numeric IS DISTINCT FROM p_before
 OR (v_balance->>'committed')::numeric IS DISTINCT FROM p_committed
 THEN RAISE EXCEPTION 'Balance changed'; END IF;

 IF p_kind='transfer' THEN
   INSERT INTO public.stock_point_balances(point_id,product_id,quantity)
     VALUES(p_point,p_product,0) ON CONFLICT(point_id,product_id) DO NOTHING;
   SELECT quantity INTO v_point_balance FROM public.stock_point_balances
     WHERE point_id=p_point AND product_id=p_product FOR UPDATE;
   IF v_point_balance IS DISTINCT FROM p_point_before THEN RAISE EXCEPTION 'Destination changed'; END IF;
 END IF;
 v_delta:=p_after-p_before;
 UPDATE public.products SET stock=p_after,
   payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object('stock',p_after,'adminStock',p_after),
   updated_at=now() WHERE id=p_product;
 IF p_kind='transfer' THEN
   UPDATE public.stock_point_balances SET quantity=quantity-v_delta,updated_at=now()
     WHERE point_id=p_point AND product_id=p_product RETURNING quantity INTO v_point_balance;
   INSERT INTO public.stock_point_movements(point_id,owner_user_id,product_id,movement_type,quantity,balance_after,note,created_by)
     VALUES(p_point,p_actor,p_product,'transfer_in',-v_delta,v_point_balance,v_reason,p_actor);
 END IF;
 -- Two related ledgers for a transfer are not two disposals. Central delta is signed.
 v_movement:='nv1361-'||p_request::text;
 INSERT INTO public.app_records(store_name,record_id,owner_user_id,visibility,payload)
   VALUES('inventoryMovements',v_movement,p_actor,'private',jsonb_build_object(
     'id',v_movement,'productId',p_product,'productName',v_product.name,
     'type','adjustment','qty',v_delta,'stockAfter',p_after,'reason',v_reason,
     'date',floor(extract(epoch from clock_timestamp())*1000),'syncStatus','cloud',
     'actor',p_actor,'requestId',p_request,'operation',p_kind,'pointId',p_point));
 v_result:=jsonb_build_object('intent',v_intent,'request_id',p_request,'actor',p_actor,
   'product_id',p_product,'product_name',v_product.name,'kind',p_kind,'before',p_before,
   'after',p_after,'committed',p_committed,'available_after',p_after-p_committed,
   'delta',v_delta,'movement_id',v_movement,'point_id',p_point,'point_after',v_point_balance);
 INSERT INTO public.nv12_audit(actor,request_id,action,detail)
   VALUES(p_actor,p_request,'inventory_movement_v1361',v_result);
 RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.nv1361_apply_inventory_movement(uuid,uuid,text,text,numeric,numeric,numeric,text,text,numeric)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nv1361_apply_inventory_movement(uuid,uuid,text,text,numeric,numeric,numeric,text,text,numeric) TO service_role;
-- No notify or install command: reviewed and tested migration must be generated separately.
