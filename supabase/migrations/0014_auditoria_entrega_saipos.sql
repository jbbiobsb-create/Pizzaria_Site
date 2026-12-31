-- 0014: correções da auditoria (entrega sem coordenada, agendamento fora do horário,
-- reenvio à Saipos espaçado, Pix não pago expira, PIN de cashback protegido).
-- As funções grandes (criar_pedido, criar_pedido_base, fidelidade_criar_pin) são ajustadas
-- por substituição de um trecho exato na definição atual: se o trecho não existir, a migração para.

-- 1. horário de funcionamento num instante qualquer (para pedidos agendados).
--    Não olha forcar_fechada: fechar a loja agora não deve recusar um agendamento para outro dia.
create or replace function public.loja_aberta_em(p_quando timestamptz)
returns boolean language plpgsql stable set search_path = public as $$
declare c public.config; dia text; faixa jsonb; hora time; ini time; fim time;
begin
  select * into c from public.config where id = 1;
  if c is null then return false; end if;
  dia := (array['dom','seg','ter','qua','qui','sex','sab'])[extract(dow from (p_quando at time zone 'America/Sao_Paulo'))::int + 1];
  faixa := c.horario -> dia;
  if faixa is null then return false; end if;
  hora := (p_quando at time zone 'America/Sao_Paulo')::time;
  ini := (faixa->>0)::time; fim := (faixa->>1)::time;
  if fim < ini then return hora >= ini or hora <= fim; end if;
  return hora >= ini and hora <= fim;
end $$;
revoke all on function public.loja_aberta_em(timestamptz) from public, anon, authenticated;

-- utilitário da migração: troca um trecho exato numa função e recria
create or replace function pg_temp.trocar(p_func regprocedure, p_de text, p_para text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_func);
  if position(p_de in d) = 0 then raise exception 'Trecho não encontrado em %: %', p_func, left(p_de, 80); end if;
  execute replace(d, p_de, p_para);
end $$;

-- 2. agendamento só dentro do horário de funcionamento
select pg_temp.trocar('public.criar_pedido_base(jsonb)',
$x$    raise exception 'O agendamento precisa ser com pelo menos 30 minutos de antecedência.';
  end if;$x$,
$x$    raise exception 'O agendamento precisa ser com pelo menos 30 minutos de antecedência.';
  end if;
  if agendado is not null and not public.loja_aberta_em(agendado) then
    raise exception 'Escolha um horário dentro do nosso funcionamento.';
  end if;$x$);

-- 3. entrega sem coordenada (endereço que o mapa não achou): vai para a loja que o cliente escolheu
--    como a mais perto (endereco.loja_escolhida), e não mais sempre para a principal. A taxa segue "a confirmar".
select pg_temp.trocar('public.criar_pedido(jsonb)',
$x$    v_loja := coalesce(v_loja, (select id from lojas where principal));$x$,
$x$    v_loja := coalesce(v_loja,
      (select id from lojas where ativo and aceita_entrega and slug = nullif(p->'endereco'->>'loja_escolhida', '')),
      (select id from lojas where principal));$x$);

-- 4. PIN do cashback: celular que já tem saldo de antes deste pedido só cria o PIN pelo atendimento
--    (antes, bastava ter outro pedido entregue, o que deixava tomar o saldo de outra pessoa)
select pg_temp.trocar('public.fidelidade_criar_pin(uuid, text)',
$x$  if saldo_previo > 0 and outros_entregues = 0 then$x$,
$x$  if saldo_previo > 0 then$x$);

-- 5. reenvio automático à Saipos com espera crescente (1, 2, 4, 8, 16 min: cerca de meia hora de tentativas,
--    em vez de 3 tentativas em 2 minutos) e janela contada do pagamento, não da criação
create or replace function public.saipos_reprocessar()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from pedidos
    where saipos_status = 'erro' and coalesce(saipos_tentativas, 0) < 6
      and status <> 'cancelado' and coalesce(pago_em, criado_em) > now() - interval '6 hours'
      and atualizado_em < now() - make_interval(mins => power(2, greatest(coalesce(saipos_tentativas, 1) - 1, 0))::int)
  loop
    update pedidos set saipos_status = null where id = r.id; n := n + 1;
  end loop;
  for r in select id from pedidos
    where saipos_status = 'enviando' and atualizado_em < now() - interval '3 minutes'
      and status <> 'cancelado' and coalesce(pago_em, criado_em) > now() - interval '6 hours'
  loop
    update pedidos set atualizado_em = now() where id = r.id;
    perform saipos_disparar(r.id); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.saipos_reprocessar() from public, anon, authenticated;

-- 6. Pix que não foi pago em 2 horas é cancelado sozinho (o cashback usado volta pelo trigger de fidelidade).
--    Só pedidos a partir de hoje: os antigos a equipe resolve no painel.
create or replace function public.pix_expirar()
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update pedidos set status = 'cancelado'
   where pagamento = 'pix' and pagamento_status = 'pendente' and status = 'recebido'
     and criado_em >= '2026-12-31 00:00:00-03' and criado_em < now() - interval '2 hours';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.pix_expirar() from public, anon, authenticated;
select cron.schedule('pix-expirar', '*/10 * * * *', 'select public.pix_expirar()');
