-- 0017: itens de banco da auditoria de 30/12.
create or replace function pg_temp.trocar(p_func regprocedure, p_de text, p_para text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_func);
  if position(p_de in d) = 0 then raise exception 'Trecho não encontrado em %: %', p_func, left(p_de, 80); end if;
  execute replace(d, p_de, p_para);
end $$;

-- 2.3 "Fechar loja" também recusa agendamento para hoje; 2.6/4.9 um pedido por celular de cada vez
-- (trava curta) e o mesmo pedido repetido em 2 minutos é recusado (internet caiu e o cliente reenviou)
select pg_temp.trocar('public.criar_pedido_base(jsonb)',
$x$  if agendado is not null and not public.loja_aberta_em(agendado) then
    raise exception 'Escolha um horário dentro do nosso funcionamento.';
  end if;$x$,
$x$  if agendado is not null and not public.loja_aberta_em(agendado) then
    raise exception 'Escolha um horário dentro do nosso funcionamento.';
  end if;
  if agendado is not null and c.forcar_fechada
     and (agendado at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Hoje não estamos recebendo pedidos. Você pode agendar para outro dia.';
  end if;
  perform pg_advisory_xact_lock(hashtext('pedido:' || telefone));$x$);

select pg_temp.trocar('public.criar_pedido_base(jsonb)',
$x$  if subtotal < c.pedido_minimo then$x$,
$x$  if exists (select 1 from public.pedidos where pedidos.cliente_telefone = telefone and pedidos.subtotal = criar_pedido_base.subtotal
               and status <> 'cancelado' and criado_em > now() - interval '2 minutes') then
    raise exception 'Já recebemos esse pedido há instantes. Confira em Meus pedidos antes de enviar de novo.';
  end if;
  if subtotal < c.pedido_minimo then$x$);

-- 2.4 pedido cancelado devolve o uso do cupom
create or replace function public.tg_pedidos_cupom_devolver()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelado' and old.status <> 'cancelado' and old.cupom_codigo is not null then
    update public.cupons set usos = greatest(usos - 1, 0) where codigo = old.cupom_codigo;
  end if;
  return null;
end $$;
drop trigger if exists pedidos_cupom_devolver on public.pedidos;
create trigger pedidos_cupom_devolver after update of status on public.pedidos
  for each row execute function public.tg_pedidos_cupom_devolver();

-- 2.5 a equipe corrige a "taxa a confirmar" pelo painel (recalcula o total)
create or replace function public.equipe_ajustar_taxa(p_pedido uuid, p_taxa numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pd public.pedidos;
begin
  if not public.is_equipe() then raise exception 'Sem permissão.'; end if;
  if p_taxa is null or p_taxa < 0 or p_taxa > 200 then raise exception 'Taxa inválida.'; end if;
  select * into pd from public.pedidos where id = p_pedido for update;
  if pd.id is null then raise exception 'Pedido não encontrado.'; end if;
  if pd.tipo_entrega <> 'entrega' then raise exception 'Pedido de retirada não tem taxa.'; end if;
  if pd.status in ('entregue', 'cancelado') then raise exception 'Pedido já finalizado.'; end if;
  update public.pedidos set taxa_entrega = round(p_taxa, 2), taxa_a_confirmar = false,
    total = subtotal - desconto - coalesce(cashback_usado, 0) + round(p_taxa, 2)
   where id = p_pedido returning * into pd;
  return jsonb_build_object('ok', true, 'taxa_entrega', pd.taxa_entrega, 'total', pd.total);
end $$;
revoke all on function public.equipe_ajustar_taxa(uuid, numeric) from public, anon;
grant execute on function public.equipe_ajustar_taxa(uuid, numeric) to authenticated;

-- 5 cupom percentual acima de 100% e preço de pizza zerado não entram mais
alter table public.cupons drop constraint if exists cupons_percentual_max;
alter table public.cupons add constraint cupons_percentual_max check (tipo <> 'percentual' or valor <= 100) not valid;
alter table public.sabor_precos drop constraint if exists sabor_precos_preco_positivo;
alter table public.sabor_precos add constraint sabor_precos_preco_positivo check (preco > 0) not valid;

-- 5 permissões desnecessárias (o RLS já bloqueava)
revoke all on public.integracao_tokens from authenticated;
revoke all on public.fidelidade_tentativas from authenticated;

-- 5 histórico das rotinas ocupava 22 MB e nunca era limpo
select cron.schedule('cron-historico', '23 5 * * *',
  $c$delete from cron.job_run_details where end_time < now() - interval '7 days'$c$);

-- painel: a equipe zera as tentativas e limpa o erro da Saipos ao reenviar (o RLS segue exigindo equipe)
grant update (saipos_tentativas, saipos_erro) on public.pedidos to authenticated;

-- 3.3 tempo de fermentação ainda não confirmado pela casa: texto sem número de horas
update public.config set sobre_massa = replace(sobre_massa, 'fermentada por 24 horas', 'de fermentação longa')
 where id = 1 and sobre_massa like '%fermentada por 24 horas%';
