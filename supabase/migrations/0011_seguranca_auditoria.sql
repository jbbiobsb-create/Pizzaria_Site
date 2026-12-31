-- 0011 — Auditoria de segurança (dez/2026)
-- 1. privilégios mínimos  2. pedidos: equipe só muda status/pagamento  3. RLS com (select is_equipe())
-- 4. 2FA obrigatório para quem ativou  5. cupom: sem corrida no uso_max, sem força bruta, prévia volta a funcionar
-- 6. log de auditoria do painel  7. limpeza LGPD diária

-- ---------------------------------------------------------------- 1. privilégios mínimos
-- O site público só usa RPC (funções security definer). Tabelas: anon só lê o catálogo.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.categorias, public.tamanhos, public.sabores, public.sabor_precos, public.produtos to anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
-- funções de trigger não são API (o disparo do trigger não depende de EXECUTE)
revoke execute on function public.tg_pedidos_saipos(), public.tg_pedidos_saipos_disparar(), public.tg_pedidos_status()
  from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. pedidos
-- Pedido nasce só por criar_pedido. No painel a equipe muda status, pagamento e reenvio à Saipos; valores ficam travados.
revoke insert, update, delete on public.pedidos, public.pedido_itens from authenticated;
grant update (status, pagamento_status, saipos_status) on public.pedidos to authenticated;

-- ---------------------------------------------------------------- 4. 2FA
-- Quem tem fator TOTP verificado só passa como equipe com sessão aal2 (código do app autenticador).
-- Quem ainda não ativou continua entrando só com senha: ativar no painel não tranca ninguém de fora.
create or replace function public.is_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.equipe where user_id = (select auth.uid()))
     and (coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified'));
$$;

-- ---------------------------------------------------------------- 3. RLS: is_equipe() uma vez por consulta, não por linha
do $$ declare r record; begin
  for r in select tablename, policyname, cmd from pg_policies where schemaname = 'public' and qual = 'is_equipe()' loop
    if r.cmd = 'SELECT' then
      execute format('alter policy %I on public.%I using ((select public.is_equipe()))', r.policyname, r.tablename);
    else
      execute format('alter policy %I on public.%I using ((select public.is_equipe())) with check ((select public.is_equipe()))', r.policyname, r.tablename);
    end if;
  end loop;
end $$;
alter policy "equipe: ver a si mesmo" on public.equipe
  using (user_id = (select auth.uid()) or (select public.is_equipe()));

-- ---------------------------------------------------------------- 5. cupons
create table if not exists public.cupom_tentativas (
  id bigint generated always as identity primary key,
  ip text,
  em timestamptz not null default now()
);
create index if not exists cupom_tentativas_ip_em_idx on public.cupom_tentativas (ip, em);
alter table public.cupom_tentativas enable row level security;
revoke all on public.cupom_tentativas from anon, authenticated;

-- security definer: era invoker, e o anon não lê cupons (RLS), então a prévia do checkout dizia sempre "não encontrado".
-- Código errado conta tentativa por IP: 10 em 15 min bloqueia.
create or replace function public.validar_cupom(p_codigo text, p_subtotal numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cp public.cupons; d numeric; v_ip text := public.ip_requisicao();
begin
  if v_ip is not null and (select count(*) from public.cupom_tentativas where ip = v_ip and em > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'motivo', 'Muitas tentativas de cupom. Aguarde 15 minutos.');
  end if;
  select * into cp from public.cupons where upper(codigo) = upper(trim(coalesce(p_codigo, ''))) and ativo;
  if cp.id is null then
    insert into public.cupom_tentativas (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'motivo', 'Cupom não encontrado.');
  end if;
  if cp.validade is not null and cp.validade < now() then return jsonb_build_object('ok', false, 'motivo', 'Cupom vencido.'); end if;
  if cp.uso_max is not null and cp.usos >= cp.uso_max then return jsonb_build_object('ok', false, 'motivo', 'Cupom esgotado.'); end if;
  if p_subtotal < cp.minimo then return jsonb_build_object('ok', false, 'motivo', 'Pedido mínimo para este cupom: R$ ' || to_char(cp.minimo, 'FM999G990D00')); end if;
  d := case when cp.tipo = 'percentual' then round(p_subtotal * cp.valor / 100, 2) else cp.valor end;
  d := least(d, p_subtotal);
  return jsonb_build_object('ok', true, 'codigo', cp.codigo, 'desconto', d, 'descricao', cp.descricao);
end $$;
grant execute on function public.validar_cupom(text, numeric) to anon, authenticated;

-- Trechos de criar_pedido / criar_pedido_base trocados no lugar (as funções inteiras estão no banco; ver 0004/0007/0009).
do $$
declare def text; novo text;
begin
  -- base: o uso do cupom só conta se ainda houver vaga (o UPDATE trava a linha; dois pedidos juntos não passam do uso_max)
  def := pg_get_functiondef('public.criar_pedido_base(jsonb)'::regprocedure);
  novo := replace(def,
    'update public.cupons set usos = usos + 1 where codigo = cupom_codigo;',
    'update public.cupons set usos = usos + 1 where codigo = cupom_codigo and (uso_max is null or usos < uso_max);
    if not found then raise exception ''Cupom esgotado.''; end if;');
  if novo = def then raise exception 'criar_pedido_base: trecho do cupom não encontrado'; end if;
  execute novo;

  -- wrapper: cupom inválido volta {ok:false} SEM exceção, para a tentativa gravada valer (exceção desfaria o INSERT)
  def := pg_get_functiondef('public.criar_pedido(jsonb)'::regprocedure);
  novo := replace(def, 'v_fid jsonb;', 'v_fid jsonb; v_cup jsonb;');
  novo := replace(novo,
    E'cupom := nullif(trim(coalesce(p->>''cupom'', '''')), '''');\n  if cupom is not null then\n',
    E'cupom := nullif(trim(coalesce(p->>''cupom'', '''')), '''');\n  if cupom is not null then\n'
    || E'    v_cup := public.validar_cupom(cupom, 1e9);   -- só existência/validade/limite; o desconto real sai da base\n'
    || E'    if not (v_cup->>''ok'')::boolean then return jsonb_build_object(''ok'', false, ''erro'', v_cup->>''motivo''); end if;\n');
  if novo = def or position('v_cup := public.validar_cupom' in novo) = 0 then
    raise exception 'criar_pedido: trecho do cupom não encontrado';
  end if;
  execute novo;
end $$;

-- ---------------------------------------------------------------- 6. auditoria do painel
create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  usuario uuid,
  tabela text not null,
  operacao text not null,
  registro text,
  antes jsonb,
  depois jsonb
);
create index if not exists auditoria_em_idx on public.auditoria (em desc);
alter table public.auditoria enable row level security;
revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;
drop policy if exists "auditoria: equipe le" on public.auditoria;
create policy "auditoria: equipe le" on public.auditoria for select to authenticated using ((select public.is_equipe()));

-- Grava só o que gente logada mudou (pedidos do site e webhooks ficam de fora) e só os campos que mudaram.
create or replace function public.tg_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; reg text; k text;
begin
  if auth.uid() is null then return null; end if;
  o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  reg := coalesce(n->>'id', o->>'id', n->>'telefone', o->>'telefone', (n->>'sabor_id') || '/' || (n->>'tamanho_id'), (o->>'sabor_id') || '/' || (o->>'tamanho_id'));
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(o) loop
      if o->k is not distinct from n->k then o := o - k; n := n - k; end if;
    end loop;
    if n - 'atualizado_em' = '{}'::jsonb then return null; end if;
  end if;
  insert into public.auditoria (usuario, tabela, operacao, registro, antes, depois)
  values (auth.uid(), tg_table_name, tg_op, reg, o - 'pin_hash', n - 'pin_hash');   -- hash de PIN nunca vai para o log
  return null;
end $$;
revoke execute on function public.tg_auditoria() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['config','cupons','lojas','produtos','sabores','sabor_precos','tamanhos','categorias',
                           'equipe','clientes','credores','pagamentos_credores','fidelidade_movimentos'] loop
    execute format('drop trigger if exists auditoria on public.%I', t);
    execute format('create trigger auditoria after insert or update or delete on public.%I for each row execute function public.tg_auditoria()', t);
  end loop;
end $$;
drop trigger if exists auditoria on public.pedidos;
create trigger auditoria after update on public.pedidos for each row execute function public.tg_auditoria();

-- ---------------------------------------------------------------- 7. LGPD
-- Pedidos com mais de 12 meses perdem nome, e-mail, endereço (fica bairro/cidade) e observações; IP some após 30 dias.
-- Fora: pedido pago e nunca enviado à Saipos, porque o trigger pedidos_saipos o mandaria agora (shortcut: anonimizar à mão se aparecer).
create or replace function public.lgpd_limpeza() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.pedidos
     set cliente_nome = 'Cliente', cliente_email = null, observacoes = null, origem_ip = null,
         endereco = case when endereco is null then null else jsonb_build_object('bairro', endereco->'bairro', 'cidade', endereco->'cidade', 'uf', endereco->'uf') end
   where criado_em < now() - interval '12 months' and cliente_nome <> 'Cliente'
     and not (saipos_status is null and pagamento_status in ('pago','na_entrega') and status <> 'cancelado');
  update public.pedidos set origem_ip = null where origem_ip is not null and criado_em < now() - interval '30 days';
  delete from public.cupom_tentativas where em < now() - interval '1 day';
  delete from public.fidelidade_tentativas where em < now() - interval '1 day';
  delete from public.saipos_eventos where recebido_em < now() - interval '90 days';
  delete from public.auditoria where em < now() - interval '12 months';
end $$;
revoke execute on function public.lgpd_limpeza() from public, anon, authenticated;
select cron.schedule('lgpd-limpeza', '17 6 * * *', 'select public.lgpd_limpeza()');   -- 03:17 em Brasília

-- ---------------------------------------------------------------- 8. busca por celular
-- Quem digita um celular qualquer vê só número, status e hora; total e itens ficam no link do pedido.
create or replace function public.pedidos_por_telefone(p_telefone text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'numero', pd.numero, 'status', pd.status, 'tipo_entrega', pd.tipo_entrega, 'criado_em', pd.criado_em)
    order by pd.criado_em desc), '[]')
  from (select * from public.pedidos where cliente_telefone = so_digitos(p_telefone) and criado_em > now() - interval '2 days' order by criado_em desc limit 5) pd;
$$;
