-- Sabor com a tag 'so-inteira' não entra em meio a meio (hoje: Ferrara). O site já esconde a opção; aqui é a trava no servidor.
create or replace function public.tg_sabor_so_inteira() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare v_nome text;
begin
  if new.tipo = 'pizza' and jsonb_typeof(new.detalhes->'sabores') = 'array' and jsonb_array_length(new.detalhes->'sabores') > 1 then
    select s.nome into v_nome from sabores s
      where 'so-inteira' = any (s.tags) and s.slug in (select x->>'slug' from jsonb_array_elements(new.detalhes->'sabores') x) limit 1;
    if v_nome is not null then raise exception 'A % só é vendida inteira. Escolha um sabor só.', v_nome; end if;
  end if;
  return new;
end $function$;
revoke all on function public.tg_sabor_so_inteira() from public, anon, authenticated;
drop trigger if exists sabor_so_inteira on public.pedido_itens;
create trigger sabor_so_inteira before insert on public.pedido_itens for each row execute function public.tg_sabor_so_inteira();
