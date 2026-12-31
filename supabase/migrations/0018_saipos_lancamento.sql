-- 0018: integração Saipos pronta para o lançamento (auditoria 09-saipos, itens B1, B3, I2, I6, I7).
-- Acompanha as novas versões das edge functions saipos-enviar, saipos-webhook e push-enviar
-- (publicar as 3 junto com esta migração; a ordem segura é: migração primeiro, funções depois).
--
-- O que muda:
--  * saipos_status ganha 'manual' (a equipe lançou o pedido no PDV à mão): nada mais é enviado nem re-tentado.
--  * Nunca grava 'erro' por cima de 'enviado' ou de 'manual' (trava no trigger, além da trava na função).
--  * 'enviando' parado há mais de 3 min conta como tentativa (vira 'erro' e entra no ciclo normal de re-tentativa).
--  * Cancelamento que falhou é re-tentado (até 4 tentativas no total), com contador próprio.
--  * Cancelamento que veio do PDV (webhook CANCELLED) é marcado em cancelado_origem = 'saipos'
--    e não dispara um /cancel-order de volta (nem o alarme do painel).
--  * Aviso por push para os aparelhos da equipe quando um pedido esgota as tentativas, quando o
--    cancelamento não chega à Saipos, ou quando um pedido lançado à mão também entrou na Saipos.

-- troca um trecho exato dentro de uma função (falha se o trecho não existir: nada é aplicado pela metade)
create or replace function pg_temp.trocar(p_func regprocedure, p_de text, p_para text) returns void language plpgsql as $$
declare d text;
begin
  d := pg_get_functiondef(p_func);
  if position(p_de in d) = 0 then raise exception 'Trecho não encontrado em %: %', p_func, left(p_de, 80); end if;
  execute replace(d, p_de, p_para);
end $$;

-- ------------------------------------------------------------------ colunas e check
alter table public.pedidos add column if not exists saipos_cancel_tentativas integer not null default 0;
alter table public.pedidos add column if not exists cancelado_origem text;
alter table public.pedidos drop constraint if exists pedidos_cancelado_origem_check;
alter table public.pedidos add constraint pedidos_cancelado_origem_check
  check (cancelado_origem is null or cancelado_origem in ('site', 'painel', 'saipos'));

alter table public.pedidos drop constraint if exists pedidos_saipos_status_check;
alter table public.pedidos add constraint pedidos_saipos_status_check
  check (saipos_status = any (array['enviando', 'enviado', 'erro', 'manual']));

comment on column public.pedidos.saipos_status is
  'null = ainda não liberado (Pix pendente); enviando; enviado (está no PDV); erro (re-tentativa automática até 6); manual (equipe lançou no PDV à mão, nada é enviado)';
comment on column public.pedidos.cancelado_origem is 'De onde veio o cancelamento: saipos = cancelado/rejeitado no PDV (não volta para a Saipos)';
comment on column public.pedidos.saipos_cancel_tentativas is 'Tentativas de /cancel-order que falharam (re-tentado até 4)';

-- o acompanhamento público do pedido não expõe os campos internos novos
do $$ begin
  if position('saipos_cancel_tentativas' in pg_get_functiondef('public.consultar_pedido(uuid)'::regprocedure)) = 0 then
    perform pg_temp.trocar('public.consultar_pedido(uuid)',
      $x$- 'saipos_tentativas')$x$,
      $x$- 'saipos_tentativas' - 'saipos_cancel_tentativas' - 'cancelado_origem')$x$);
  end if;
end $$;

-- ------------------------------------------------------------------ BEFORE: liberação e travas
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
  end if;
  if new.saipos_status is null and new.pagamento_status in ('pago','na_entrega') and new.status <> 'cancelado' then
    new.saipos_status := 'enviando';
    new.saipos_erro := null;
  end if;
  return new;
end $$;

-- ------------------------------------------------------------------ AFTER: envio / cancelamento
create or replace function public.tg_pedidos_saipos_disparar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.saipos_status = 'enviando' and (tg_op = 'INSERT' or old.saipos_status is distinct from 'enviando') then
    perform public.saipos_disparar(new.id, 'enviar');
  elsif tg_op = 'UPDATE' and new.status = 'cancelado' and old.status <> 'cancelado' and new.saipos_status = 'enviado'
        and new.cancelado_origem is distinct from 'saipos' then
    -- I2: cancelado no PDV (webhook) não manda cancelar de volta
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
  --    'manual' e 'enviado' nunca entram aqui.
  for r in select id from pedidos
    where saipos_status = 'erro' and coalesce(saipos_tentativas, 0) < 6
      and status <> 'cancelado' and coalesce(pago_em, criado_em) > now() - interval '6 hours'
      and atualizado_em < now() - make_interval(mins => power(2, greatest(coalesce(saipos_tentativas, 1) - 1, 0))::int)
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

  -- 3) I6: cancelamento que falhou (cancelado no site depois de entrar na Saipos): 2, 4 e 8 min, até 4 no total
  for r in select id from pedidos
    where status = 'cancelado' and saipos_status = 'enviado' and saipos_erro like 'Cancelamento na Saipos falhou%'
      and cancelado_origem is distinct from 'saipos'
      and saipos_cancel_tentativas between 1 and 3
      and atualizado_em > now() - interval '6 hours'
      and atualizado_em < now() - make_interval(mins => power(2, saipos_cancel_tentativas)::int)
    order by atualizado_em limit 20
  loop
    update pedidos set atualizado_em = now() where id = r.id;   -- não dispara de novo enquanto este está em andamento
    perform saipos_disparar(r.id, 'cancelar'); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.saipos_reprocessar() from public, anon, authenticated;

-- ------------------------------------------------------------------ push para a equipe
create table if not exists public.equipe_push (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  criado_em timestamptz not null default now(),
  ultimo_envio timestamptz,
  ultimo_erro text
);
alter table public.equipe_push enable row level security;
revoke all on public.equipe_push from anon, authenticated;
grant select on public.equipe_push to authenticated;
drop policy if exists "equipe_push: equipe" on public.equipe_push;
create policy "equipe_push: equipe" on public.equipe_push for select to authenticated using ((select public.is_equipe()));

-- o painel chama depois de pushManager.subscribe (mesma chave VAPID do site)
create or replace function public.equipe_push_assinar(p_subscription jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ep text := p_subscription->>'endpoint'; host text; n int;
begin
  if not public.is_equipe() then raise exception 'Sem permissão.'; end if;
  if jsonb_typeof(p_subscription) <> 'object' or length(p_subscription::text) >= 4096 then
    return jsonb_build_object('ok', false, 'motivo', 'Assinatura inválida.');
  end if;
  host := lower(substring(coalesce(ep, '') from '^https://([a-z0-9.-]+)(?:[/:?#]|$)'));
  if ep is null or length(ep) > 2000 or host is null
     or not (host = 'fcm.googleapis.com' or host = 'web.push.apple.com' or host like '%.push.apple.com'
             or host like '%.push.services.mozilla.com' or host like '%.notify.windows.com')
     or coalesce(p_subscription->'keys'->>'p256dh', '') = '' or coalesce(p_subscription->'keys'->>'auth', '') = '' then
    return jsonb_build_object('ok', false, 'motivo', 'Assinatura inválida.');
  end if;
  select count(*) into n from public.equipe_push where user_id = auth.uid() and endpoint <> ep;
  if n >= 10 then return jsonb_build_object('ok', false, 'motivo', 'Limite de aparelhos para este usuário.'); end if;
  insert into public.equipe_push (user_id, endpoint, subscription) values (auth.uid(), ep, p_subscription)
    on conflict (endpoint) do update set user_id = excluded.user_id, subscription = excluded.subscription, criado_em = now(), ultimo_erro = null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.equipe_push_cancelar(p_endpoint text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_equipe() then raise exception 'Sem permissão.'; end if;
  delete from public.equipe_push where endpoint = p_endpoint;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.equipe_push_assinar(jsonb) from public, anon;
revoke all on function public.equipe_push_cancelar(text) from public, anon;
grant execute on function public.equipe_push_assinar(jsonb) to authenticated;
grant execute on function public.equipe_push_cancelar(text) to authenticated;

-- chama a push-enviar no modo "alerta" (só se houver aparelho da equipe cadastrado)
create or replace function public.equipe_alertar(p_pedido uuid, p_alerta text)
returns void language plpgsql security definer set search_path = public as $$
declare url text; chave text;
begin
  if not exists (select 1 from public.equipe_push) then return; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'SUPABASE_FUNCTIONS_URL';
  select decrypted_secret into chave from vault.decrypted_secrets where name = 'SAIPOS_INTERNAL_KEY';
  if url is null or chave is null then return; end if;
  perform net.http_post(
    url := url || '/push-enviar',
    body := jsonb_build_object('pedido_id', p_pedido, 'alerta', p_alerta),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-key', chave),
    timeout_milliseconds := 15000);
exception when others then
  raise warning 'equipe_alertar: %', sqlerrm;
end $$;
revoke all on function public.equipe_alertar(uuid, text) from public, anon, authenticated;

create or replace function public.tg_pedidos_saipos_alerta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- envio esgotado (6 tentativas, erro definitivo como 937/906/902, ou sem resposta fora da janela)
  if new.saipos_status = 'erro' and new.status <> 'cancelado'
     and coalesce(new.saipos_tentativas, 0) >= 6 and coalesce(old.saipos_tentativas, 0) < 6 then
    perform public.equipe_alertar(new.id, 'envio_esgotado');
  -- cancelamento feito no site que não chegou à Saipos depois de todas as tentativas
  elsif new.status = 'cancelado' and new.saipos_status = 'enviado'
     and new.saipos_cancel_tentativas >= 4 and coalesce(old.saipos_cancel_tentativas, 0) < 4 then
    perform public.equipe_alertar(new.id, 'cancelamento_esgotado');
  -- lançado à mão e também entrou na Saipos: pedido em dobro na cozinha
  elsif new.saipos_status = 'manual' and new.saipos_erro like 'DUPLICADO%'
     and old.saipos_erro is distinct from new.saipos_erro then
    perform public.equipe_alertar(new.id, 'duplicado');
  end if;
  return null;
end $$;
revoke all on function public.tg_pedidos_saipos_alerta() from public, anon, authenticated;

drop trigger if exists pedidos_saipos_alerta on public.pedidos;
create trigger pedidos_saipos_alerta
  after update of saipos_status, saipos_tentativas, saipos_cancel_tentativas, saipos_erro on public.pedidos
  for each row execute function public.tg_pedidos_saipos_alerta();
