set local lock_timeout='3s';
create schema if not exists nv1321_private;
revoke all on schema nv1321_private from public,anon,authenticated,service_role;
create table nv1321_private.rollback_sale_functions(signature text primary key, definition text not null, definition_hash text not null, saved_at timestamptz not null default now());
revoke all on nv1321_private.rollback_sale_functions from public,anon,authenticated,service_role;
do $patch$
declare d text; n text; sig text; old_fragment text; new_fragment text;
begin
 sig:='public.register_sale_atomic(jsonb,jsonb)';
 d:=pg_get_functiondef(to_regprocedure(sig));
 if d is null or md5(d)<>'a61ef9dc73e4e959d10e9de1d817bcb8' then raise exception 'register_sale_atomic changed after review'; end if;
 insert into nv1321_private.rollback_sale_functions(signature,definition,definition_hash) values(sig,d,md5(d));
 old_fragment:='select * into v_sale from public.sales where id=v_sale_id;
  if found then return to_jsonb(v_sale); end if;';
 new_fragment:='perform pg_advisory_xact_lock(hashtextextended(''nv1321-sale:''||v_sale_id,0));
  select * into v_sale from public.sales where id=v_sale_id;
  if found then
    if v_sale.seller_user_id is distinct from v_user_id then raise exception ''Venta no autorizada'' using errcode=''42501''; end if;
    return to_jsonb(v_sale);
  end if;';
 if position(old_fragment in d)=0 then raise exception 'register fragment not found';end if;
 n:=replace(d,old_fragment,new_fragment); execute n;
 sig:='public.nv801_register_linked_sale_atomic(jsonb,jsonb)';
 d:=pg_get_functiondef(to_regprocedure(sig));
 if d is null or md5(d)<>'1908b0b3aaf5374014415184b5717255' then raise exception 'linked sale changed after review'; end if;
 insert into nv1321_private.rollback_sale_functions(signature,definition,definition_hash) values(sig,d,md5(d));
 d:=replace(d,E'\r\n',E'\n');
 old_fragment:='if exists(select 1 from public.sales where id=v_sale_id) then
    return (select to_jsonb(s) from public.sales s where s.id=v_sale_id);
  end if;';
 new_fragment:='perform pg_advisory_xact_lock(hashtextextended(''nv1321-sale:''||v_sale_id,0));
  if exists(select 1 from public.sales where id=v_sale_id) then
    if not exists(select 1 from public.sales where id=v_sale_id and seller_user_id=auth.uid()) then raise exception ''Venta no autorizada'' using errcode=''42501''; end if;
    return (select to_jsonb(s) from public.sales s where s.id=v_sale_id and s.seller_user_id=auth.uid());
  end if;';
 if position(old_fragment in d)=0 then raise exception 'linked fragment not found';end if;
 n:=replace(d,old_fragment,new_fragment); execute n;
end $patch$;
revoke all on function public.register_sale_atomic(jsonb,jsonb),public.nv801_register_linked_sale_atomic(jsonb,jsonb) from public,anon;
grant execute on function public.register_sale_atomic(jsonb,jsonb),public.nv801_register_linked_sale_atomic(jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';