-- Candidate for an isolated clone. No changes to the existing sale RPCs.
begin;
create function public.nv131_preserve_channel_sale() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.id like 'nv123-%' and exists(
  select from public.nv123_orders o where o.sale_id=old.id and o.state='sold'
 ) then
  raise exception 'La venta vinculada al pedido de canal no se puede modificar ni anular sin un flujo de reversión';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.nv131_preserve_channel_sale() from public,anon,authenticated;
create trigger nv131_preserve_channel_sale before update or delete on public.sales
 for each row execute function public.nv131_preserve_channel_sale();
commit;
