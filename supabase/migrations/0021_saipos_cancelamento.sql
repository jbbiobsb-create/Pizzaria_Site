-- 0021: cancelamento na Saipos com registro próprio (não se perde), 921 repetido e item sem código avisam a equipe.
-- Vai junto com as novas saipos-enviar, saipos-webhook e push-enviar: esta migração primeiro, as funções logo depois.
--
-- Como fica o cancelamento feito no site/painel:
--  * O trigger grava saipos_cancel_status = 'pendente' na mesma transação. Se a chamada HTTP se perder, a rotina de
--    1 min percebe e repete (2, 4 e 8 min, 4 tentativas); depois vira 'esgotado' e a equipe é avisada.
--  * saipos_cancel_em = hora da última chamada, e é a mudança dela que dispara a chamada (um lugar só).
--    pendente com saipos_cancel_em nulo = esperando o envio em andamento terminar.
--  * Também vale para pedido em 'erro' que pode ter entrado (houve tentativa de envio) e para pedido cancelado que
--    só depois se descobre estar no PDV (webhook ou sucesso atrasado: saipos_status vira 'enviado').
--  * 'feito' = cancelado no PDV (pela API ou pela loja). Cancelamento vindo do PDV (cancelado_origem = 'saipos') nunca volta.

create or replace function pg_temp.trocar(p_func regprocedure, p_de text, p_para text) returns void language plpgsql as $$
declare d text; n int;
begin
  d := pg_get_functiondef(p_func);
  n := (length(d) - length(replace(d, p_de, ''))) / length(p_de);
  if n <> 1 then raise exception 'Trecho encontrado % vez(es) em %: %', n, p_func, left(p_de, 80); end if;
  execute replace(d, p_de, p_para);
end $$;

select pg_temp.trocar('public.consultar_pedido(uuid)',
  $x$ - 'chave_envio')$x$,
  $x$ - 'chave_envio' - 'saipos_cancel_status' - 'saipos_cancel_em' - 'saipos_921' - 'saipos_sem_codigo')$x$);

alter table public.pedidos add column if not exists saipos_cancel_status text;
alter table public.pedidos add column if not exists saipos_cancel_em timestamptz;
alter table public.pedidos add column if not exists saipos_921 integer not null default 0;
alter table public.pedidos add column if not exists saipos_sem_codigo text;
alter table public.pedidos drop constraint if exists pedidos_saipos_cancel_status_check;
alter table public.pedidos add constraint pedidos_saipos_cancel_status_check
  check (saipos_cancel_status is null or saipos_cancel_status in ('pendente', 'feito', 'esgotado'));
create index if not exists pedidos_saipos_cancel_pendente on public.pedidos (id) where saipos_cancel_status = 'pendente';

comment on column public.pedidos.saipos_cancel_status is
  'null = nada a cancelar na Saipos; pendente = falta cancelar lá; feito = cancelado lá; esgotado = 4 tentativas sem sucesso (equipe avisada)';
comment on column public.pedidos.saipos_cancel_em is 'Última chamada de cancelamento à Saipos (mudar este campo dispara a chamada)';
comment on column public.pedidos.saipos_cancel_tentativas is 'Chamadas de /cancel-order feitas (até 4)';
comment on column public.pedidos.saipos_sem_codigo is 'Itens enviados à Saipos sem codigo_saipos cadastrado (o pedido segue; a equipe é avisada uma vez)';
comment on column public.pedidos.saipos_921 is 'Respostas 921 (ainda processando) seguidas; com 10 a equipe é avisada';

-- ------------------------------------------------------------------ BEFORE: liberação, travas e cancelamento pendente
create or replace function public.tg_pedidos_saipos()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.pagamento_status := case when new.pagamento in ('cartao_entrega','dinheiro') then 'na_entrega' else 'pendente' end;
  end if;
  if new.pagamento_status = 'pago' and new.pago_em is null then new.pago_em := now(); end if;
  if tg_op = 'UPDATE' then
    -- B1: 'erro' nunca cobre um pedido que já está no PDV (resposta atrasada, corrida com o reenvio)
    -- nem um que a equipe lançou à mão. Reenvio pedido de propósito passa por null (abaixo).
    if new.saipos_status = 'erro' and old.saipos_status in ('enviado', 'manual') then
      new.saipos_status := old.saipos_status;
      new.saipos_tentativas := old.saipos_tentativas;
      new.saipos_erro := old.saipos_erro;
    end if;
    -- B3: 'Lancei no PDV' só vale para pedido que não entrou na Saipos (senão o cancelamento automático se perde)
    if new.saipos_status = 'manual' and old.saipos_status = 'enviado' then
      raise exception 'Este pedido já entrou na Saipos (nº %). Não precisa lançar à mão.', coalesce(old.saipos_sale_number, '?');
    end if;
    -- a equipe zerou as tentativas (reenviar): a contagem de 921 recomeça
    if new.saipos_tentativas = 0 and old.saipos_tentativas > 0 then new.saipos_921 := 0; end if;
  end if;
  if new.saipos_status is null and new.pagamento_status in ('pago','na_entrega') and new.status <> 'cancelado' then
    new.saipos_status := 'enviando';
    new.saipos_erro := null;
  end if;

  -- cancelado no site/painel: registra o que falta cancelar na Saipos (cancelamento vindo do PDV não volta)
  if tg_op = 'UPDATE' and new.status = 'cancelado' and new.cancelado_origem is distinct from 'saipos' then
    if (old.status <> 'cancelado' and (new.saipos_status = 'enviado'
          or (new.saipos_status = 'erro' and (new.saipos_tentativas > 0 or new.saipos_921 > 0))))
       -- já estava cancelado e só agora se provou que entrou no PDV (webhook ou sucesso atrasado)
       or (old.status = 'cancelado' and new.saipos_status = 'enviado' and old.saipos_status is distinct from 'enviado'
           and new.saipos_cancel_status is distinct from 'feito') then
      new.saipos_cancel_status := 'pendente';
      new.saipos_cancel_tentativas := 1;
      new.saipos_cancel_em := clock_timestamp();
    elsif old.status <> 'cancelado' and new.saipos_status = 'enviando' then
      -- envio em andamento: cancelar agora chegaria antes do pedido. Espera o resultado.
      new.saipos_cancel_status := 'pendente';
      new.saipos_cancel_tentativas := 0;
      new.saipos_cancel_em := null;
    end if;
  end if;
  return new;
end $$;

-- ------------------------------------------------------------------ AFTER: envio / cancelamento
create or replace function public.tg_pedidos_saipos_disparar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.saipos_status = 'enviando' and (tg_op = 'INSERT' or old.saipos_status is distinct from 'enviando') then
    perform public.saipos_disparar(new.id, 'enviar');
  elsif tg_op = 'UPDATE' and new.saipos_cancel_status = 'pendente'
        and new.saipos_cancel_em is not null and new.saipos_cancel_em is distinct from old.saipos_cancel_em then
    perform public.saipos_disparar(new.id, 'cancelar');
  end if;
  return null;
end $$;

-- ------------------------------------------------------------------ re-tentativas (rotina de 1 min)
create or replace function public.saipos_reprocessar()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  -- 1) envio com erro: 1, 2, 4, 8 e 16 min (até 6 tentativas) nas 6 h depois do pagamento/criação.
  --    921 (a Saipos ainda está processando): sempre 1 min. 'manual' e 'enviado' nunca entram aqui.
  for r in select id from pedidos
    where saipos_status = 'erro' and coalesce(saipos_tentativas, 0) < 6
      and status <> 'cancelado' and coalesce(pago_em, criado_em) > now() - interval '6 hours'
      and atualizado_em < now() - make_interval(mins => case when saipos_erro like '%(921)%' then 1
            else power(2, greatest(coalesce(saipos_tentativas, 1) - 1, 0))::int end)
    order by criado_em limit 20
  loop
    update pedidos set saipos_status = null where id = r.id and saipos_status = 'erro'; n := n + 1;
  end loop;

  -- 2) 'enviando' parado há 3 min (a função caiu antes de gravar o resultado): conta 1 tentativa e vira 'erro'.
  --    Fora da janela de 6 h vai direto para esgotado (aviso para a equipe lançar no PDV).
  for r in select id, saipos_tentativas, coalesce(pago_em, criado_em) > now() - interval '6 hours' as na_janela from pedidos
    where saipos_status = 'enviando' and atualizado_em < now() - interval '3 minutes'
      and status <> 'cancelado' and criado_em > now() - interval '2 days'
    order by criado_em limit 20
  loop
    update pedidos set
      saipos_status = 'erro',
      saipos_tentativas = case when r.na_janela then coalesce(saipos_tentativas, 0) + 1 else greatest(coalesce(saipos_tentativas, 0) + 1, 6) end,
      saipos_erro = 'Sem resposta do envio à Saipos (tentativa ' || (coalesce(saipos_tentativas, 0) + 1) || ').'
        || case when r.na_janela and coalesce(saipos_tentativas, 0) + 1 < 6 then ' Nova tentativa automática.' else ' Lance no PDV.' end
     where id = r.id and saipos_status = 'enviando';
    n := n + 1;
  end loop;

  -- 3) cancelamento pendente: a chamada falhou ou se perdeu (2, 4 e 8 min, 4 no total), ou estava esperando
  --    um envio que não deu resposta (3 min). Mudar saipos_cancel_em faz o trigger chamar de novo.
  for r in select id, saipos_cancel_tentativas as t from pedidos
    where saipos_cancel_status = 'pendente' and status = 'cancelado' and cancelado_origem is distinct from 'saipos'
      and case when saipos_cancel_em is null then atualizado_em < now() - interval '3 minutes'
               when saipos_cancel_tentativas >= 4 then saipos_cancel_em < now() - interval '3 minutes'
               else saipos_cancel_em < now() - make_interval(mins => power(2, saipos_cancel_tentativas)::int) end
    order by atualizado_em limit 20
  loop
    update pedidos set
      -- sem motivo gravado pela função = a chamada se perdeu
      saipos_erro = case when r.t > 0 and saipos_erro like 'Cancelamento na Saipos falhou%' then saipos_erro
                         when r.t > 0 then 'Cancelamento na Saipos falhou (tentativa ' || r.t || '): sem resposta.'
                         else saipos_erro end,
      saipos_cancel_status = case when r.t >= 4 then 'esgotado' else 'pendente' end,
      saipos_cancel_tentativas = case when r.t >= 4 then r.t else r.t + 1 end,
      saipos_cancel_em = case when r.t >= 4 then saipos_cancel_em else clock_timestamp() end
     where id = r.id and saipos_cancel_status = 'pendente';
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.saipos_reprocessar() from public, anon, authenticated;

-- ------------------------------------------------------------------ avisos para a equipe
create or replace function public.tg_pedidos_saipos_alerta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- envio esgotado (6 tentativas, erro definitivo como 937/906/902, 921 repetido, ou sem resposta fora da janela)
  if new.saipos_status = 'erro' and new.status <> 'cancelado'
     and coalesce(new.saipos_tentativas, 0) >= 6 and coalesce(old.saipos_tentativas, 0) < 6 then
    perform public.equipe_alertar(new.id, 'envio_esgotado');
  -- cancelamento feito no site que não chegou à Saipos depois de todas as tentativas
  elsif new.saipos_cancel_status = 'esgotado' and old.saipos_cancel_status is distinct from 'esgotado' then
    perform public.equipe_alertar(new.id, 'cancelamento_esgotado');
  -- lançado à mão e também entrou na Saipos: pedido em dobro na cozinha
  elsif new.saipos_status = 'manual' and new.saipos_erro like 'DUPLICADO%'
     and old.saipos_erro is distinct from new.saipos_erro then
    perform public.equipe_alertar(new.id, 'duplicado');
  end if;
  -- item sem código da Saipos: o pedido foi do mesmo jeito, mas alguém precisa conferir no PDV e cadastrar o código
  if old.saipos_sem_codigo is null and new.saipos_sem_codigo is not null then
    perform public.equipe_alertar(new.id, 'item_sem_codigo');
  end if;
  return null;
end $$;
revoke all on function public.tg_pedidos_saipos_alerta() from public, anon, authenticated;

drop trigger if exists pedidos_saipos_alerta on public.pedidos;
create trigger pedidos_saipos_alerta
  after update of saipos_status, saipos_tentativas, saipos_cancel_tentativas, saipos_cancel_status, saipos_erro, saipos_sem_codigo on public.pedidos
  for each row execute function public.tg_pedidos_saipos_alerta();

-- cancelamentos que já estavam falhando no esquema antigo seguem no novo (sem disparar agora: a rotina pega em 3 min)
update public.pedidos set saipos_cancel_status = 'pendente'
 where status = 'cancelado' and saipos_status = 'enviado' and saipos_erro like 'Cancelamento na Saipos falhou%'
   and cancelado_origem is distinct from 'saipos' and saipos_cancel_tentativas between 1 and 3
   and atualizado_em > now() - interval '6 hours';
