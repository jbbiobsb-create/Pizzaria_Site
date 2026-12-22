-- 0012 — Área institucional (dez/2026)
-- Site no estilo "dois caminhos" (reservas no salão via TagMe + delivery) e tudo o que a Sesconetto's oferece num lugar só:
-- banners rotativos de promoções, eventos, empresas (B2B), gift card, Clube & promoções, trabalhe conosco, sobre/contato e avaliações.
--
-- Segurança (mesmo padrão de 0004/0011):
--  * anon não lê nenhuma tabela nova; o site usa só RPCs security definer com campos em allowlist.
--  * formulários (contato_enviar) com limite por IP, por celular e global; tamanhos limitados; honeypot.
--  * avaliação só com o UUID de um pedido entregue (prova de posse), uma por pedido, publicada só depois de aprovada.
--  * equipe edita pelo painel (RLS (select is_equipe())), com log em auditoria.
--  * imagens dos banners no Storage (bucket público "site"): só a equipe envia/troca/apaga; só imagens até 5 MB.

-- ---------------------------------------------------------------- links e textos do site (vão ao front pelo cardapio(), sem segredo)
alter table public.config add column if not exists institucional jsonb not null default '{}'::jsonb;
-- {link_reservas, texto_reservas, vagas_abertas, email_contato}
update public.config set institucional = jsonb_build_object(
  'link_reservas', '',
  'texto_reservas', 'Reserve sua mesa em uma das nossas lojas. A confirmação chega na hora.',
  'vagas_abertas', true
) where id = 1 and institucional = '{}'::jsonb;

-- ---------------------------------------------------------------- banners rotativos
create table if not exists public.banners (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(titulo) between 1 and 80),
  subtitulo text check (char_length(subtitulo) <= 160),
  imagem_url text check (imagem_url is null or imagem_url ~ '^(https://|/?img/)'),
  link text check (link is null or link ~ '^(https://|/?[a-z0-9._#?=&/-]*$)'),
  cta text check (char_length(cta) <= 30),
  ordem int not null default 0,
  ativo boolean not null default true,
  inicio timestamptz,
  fim timestamptz,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------- agenda de eventos (noite do vinho, aula de pizza…)
create table if not exists public.eventos (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(titulo) between 1 and 80),
  descricao text check (char_length(descricao) <= 600),
  data_evento timestamptz,
  local text check (char_length(local) <= 80),
  imagem_url text check (imagem_url is null or imagem_url ~ '^(https://|/?img/)'),
  link text check (link is null or link ~ '^(https://|/?[a-z0-9._#?=&/-]*$)'),
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------- contatos que chegam pelo site (eventos, empresas, gift card, currículos, fale conosco)
create table if not exists public.contatos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('evento','empresa','giftcard','trabalhe','contato')),
  nome text not null check (char_length(nome) between 2 and 80),
  telefone text not null check (telefone ~ '^[0-9]{10,13}$'),
  email text check (email is null or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  mensagem text check (char_length(mensagem) <= 1500),
  dados jsonb not null default '{}'::jsonb check (pg_column_size(dados) < 4096),
  status text not null default 'novo' check (status in ('novo','em_andamento','concluido','arquivado')),
  notas text check (char_length(notas) <= 1500),
  origem_ip text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists contatos_status_idx on public.contatos (status, criado_em desc);
create index if not exists contatos_ip_idx on public.contatos (origem_ip, criado_em desc);
create index if not exists contatos_tel_idx on public.contatos (telefone, criado_em desc);

-- ---------------------------------------------------------------- gift cards (vale-presente)
-- Pedido pelo site → equipe confirma o pagamento → "Ativar" gera um código que vale como cupom de R$ X (1 uso, 12 meses).
create table if not exists public.giftcards (
  id bigint generated always as identity primary key,
  contato_id bigint references public.contatos(id) on delete set null,
  valor numeric(10,2) not null check (valor between 30 and 2000),
  quantidade int not null default 1 check (quantidade between 1 and 200),
  comprador_nome text not null,
  comprador_telefone text not null,
  destinatario_nome text check (char_length(destinatario_nome) <= 80),
  mensagem text check (char_length(mensagem) <= 300),
  status text not null default 'pendente' check (status in ('pendente','ativo','cancelado')),
  codigos text[] not null default '{}',
  ativado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists giftcards_status_idx on public.giftcards (status, criado_em desc);
create index if not exists giftcards_contato_idx on public.giftcards (contato_id);

-- ---------------------------------------------------------------- avaliações dos pedidos
create table if not exists public.avaliacoes (
  id bigint generated always as identity primary key,
  pedido_id uuid not null unique references public.pedidos(id) on delete cascade,
  nota int not null check (nota between 1 and 5),
  comentario text check (char_length(comentario) <= 500),
  nome text not null,                 -- primeiro nome + inicial (nunca o nome completo)
  loja text,
  aprovado boolean not null default false,
  resposta text check (char_length(resposta) <= 500),
  criado_em timestamptz not null default now()
);
create index if not exists avaliacoes_aprovado_idx on public.avaliacoes (aprovado, criado_em desc) where aprovado;

-- ---------------------------------------------------------------- cupons que aparecem em "Clube & promoções"
alter table public.cupons add column if not exists publico boolean not null default false;

-- ---------------------------------------------------------------- RLS e privilégios
alter table public.banners enable row level security;
alter table public.eventos enable row level security;
alter table public.contatos enable row level security;
alter table public.giftcards enable row level security;
alter table public.avaliacoes enable row level security;
revoke all on public.banners, public.eventos, public.contatos, public.giftcards, public.avaliacoes from anon;
revoke all on public.banners, public.eventos, public.contatos, public.giftcards, public.avaliacoes from authenticated;

grant select, insert, update, delete on public.banners, public.eventos to authenticated;
grant select on public.contatos, public.giftcards, public.avaliacoes to authenticated;
grant update (status, notas, atualizado_em) on public.contatos to authenticated;
grant update (aprovado, resposta) on public.avaliacoes to authenticated;
grant delete on public.avaliacoes, public.contatos to authenticated;
-- gift card muda de status só pelas funções giftcard_ativar / giftcard_cancelar

do $$ declare t text; begin
  foreach t in array array['banners','eventos','contatos','giftcards','avaliacoes'] loop
    execute format('drop policy if exists %I on public.%I', t || ': equipe', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_equipe())) with check ((select public.is_equipe()))', t || ': equipe', t);
    execute format('drop trigger if exists auditoria on public.%I', t);
    execute format('create trigger auditoria after insert or update or delete on public.%I for each row execute function public.tg_auditoria()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- conteúdo público do site (uma chamada)
create or replace function public.site_conteudo() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'banners', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'titulo', b.titulo, 'subtitulo', b.subtitulo,
        'imagem_url', b.imagem_url, 'link', b.link, 'cta', b.cta) order by b.ordem, b.id), '[]')
      from public.banners b where b.ativo and (b.inicio is null or b.inicio <= now()) and (b.fim is null or b.fim > now())),
    'eventos', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'descricao', e.descricao,
        'data_evento', e.data_evento, 'local', e.local, 'imagem_url', e.imagem_url, 'link', e.link) order by e.data_evento nulls last, e.ordem), '[]')
      from public.eventos e where e.ativo and (e.data_evento is null or e.data_evento > now() - interval '6 hours')),
    'cupons', (select coalesce(jsonb_agg(jsonb_build_object('codigo', c.codigo, 'descricao', c.descricao, 'tipo', c.tipo,
        'valor', c.valor, 'minimo', c.minimo, 'validade', c.validade) order by c.id desc), '[]')
      from public.cupons c where c.ativo and c.publico and (c.validade is null or c.validade > now())
        and (c.uso_max is null or c.usos < c.uso_max)),
    'avaliacoes', jsonb_build_object(
      'media', (select round(avg(nota)::numeric, 1) from public.avaliacoes where aprovado),
      'total', (select count(*) from public.avaliacoes where aprovado),
      'lista', (select coalesce(jsonb_agg(jsonb_build_object('nota', a.nota, 'comentario', a.comentario, 'nome', a.nome,
          'loja', a.loja, 'resposta', a.resposta, 'em', a.criado_em) order by a.criado_em desc), '[]')
        from (select * from public.avaliacoes where aprovado and comentario is not null order by criado_em desc limit 12) a))
  );
$$;
revoke all on function public.site_conteudo() from public;
grant execute on function public.site_conteudo() to anon, authenticated;

-- ---------------------------------------------------------------- formulários do site
-- p: {tipo, nome, telefone, email?, mensagem?, dados?{...}, site?(honeypot: tem que vir vazio)}
-- Campos de "dados" em allowlist por tipo; cada valor vira texto curto. Limites: 4/h por IP, 3/h por celular, 300/dia no total.
create or replace function public.contato_enviar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ip text := public.ip_requisicao();
  v_tipo text := p->>'tipo';
  v_nome text := left(trim(coalesce(p->>'nome', '')), 80);
  v_tel text := public.so_digitos(p->>'telefone');
  v_email text := nullif(lower(left(trim(coalesce(p->>'email', '')), 120)), '');
  v_msg text := nullif(left(trim(coalesce(p->>'mensagem', '')), 1500), '');
  v_permitidos text[];
  v_dados jsonb := '{}'::jsonb;
  k text; v text;
  v_id bigint; v_valor numeric; v_qtd int;
begin
  if coalesce(p->>'site', '') <> '' then return jsonb_build_object('ok', true); end if;   -- robô preencheu o campo escondido
  if v_tipo is null or v_tipo not in ('evento','empresa','giftcard','trabalhe','contato') then return jsonb_build_object('ok', false, 'erro', 'Formulário inválido.'); end if;
  if char_length(v_nome) < 2 then return jsonb_build_object('ok', false, 'erro', 'Informe seu nome.'); end if;
  if length(v_tel) < 10 or length(v_tel) > 13 then return jsonb_build_object('ok', false, 'erro', 'Informe um celular válido com DDD.'); end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'erro', 'E-mail inválido.'); end if;

  if (v_ip is not null and (select count(*) from public.contatos where origem_ip = v_ip and criado_em > now() - interval '1 hour') >= 4)
     or (select count(*) from public.contatos where telefone = v_tel and criado_em > now() - interval '1 hour') >= 3
     or (select count(*) from public.contatos where criado_em > now() - interval '1 day') >= 300 then
    return jsonb_build_object('ok', false, 'erro', 'Recebemos muitos envios agora. Tente de novo mais tarde ou fale pelo WhatsApp.');
  end if;

  v_permitidos := case v_tipo
    when 'evento'   then array['tipo_evento','data','pessoas','loja','periodo']
    when 'empresa'  then array['empresa','cnpj','cargo','interesse','pessoas','frequencia']
    when 'giftcard' then array['valor','quantidade','destinatario','mensagem_cartao','entrega']
    when 'trabalhe' then array['vaga','loja','disponibilidade','experiencia','link_curriculo','idade']
    else array['assunto','loja'] end;
  if jsonb_typeof(coalesce(p->'dados', '{}'::jsonb)) = 'object' then
    for k, v in select key, left(trim(value #>> '{}'), 300) from jsonb_each(p->'dados') loop
      if k = any (v_permitidos) and v is not null and v <> '' then v_dados := v_dados || jsonb_build_object(k, v); end if;
    end loop;
  end if;
  if v_dados ? 'link_curriculo' and (v_dados->>'link_curriculo') !~ '^https://' then v_dados := v_dados - 'link_curriculo'; end if;

  if v_tipo = 'giftcard' then
    v_valor := nullif(left(regexp_replace(coalesce(v_dados->>'valor', ''), '[^0-9]', '', 'g'), 6), '')::numeric;
    v_qtd := coalesce(nullif(left(regexp_replace(coalesce(v_dados->>'quantidade', '1'), '[^0-9]', '', 'g'), 4), '')::int, 1);
    if v_valor is null or v_valor < 30 or v_valor > 2000 then return jsonb_build_object('ok', false, 'erro', 'Escolha um valor entre R$ 30 e R$ 2.000.'); end if;
    if v_qtd < 1 or v_qtd > 200 then return jsonb_build_object('ok', false, 'erro', 'Quantidade entre 1 e 200 cartões.'); end if;
  end if;

  insert into public.contatos (tipo, nome, telefone, email, mensagem, dados, origem_ip)
  values (v_tipo, v_nome, v_tel, v_email, v_msg, v_dados, v_ip)
  returning id into v_id;

  if v_tipo = 'giftcard' then
    insert into public.giftcards (contato_id, valor, quantidade, comprador_nome, comprador_telefone, destinatario_nome, mensagem)
    values (v_id, v_valor, v_qtd, v_nome, v_tel, nullif(left(v_dados->>'destinatario', 80), ''), nullif(left(v_dados->>'mensagem_cartao', 300), ''));
  end if;

  return jsonb_build_object('ok', true, 'protocolo', v_id);
end $$;
revoke all on function public.contato_enviar(jsonb) from public;
grant execute on function public.contato_enviar(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------- avaliar um pedido (prova de posse = UUID do pedido)
create or replace function public.avaliar_pedido(p_pedido uuid, p_nota int, p_comentario text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pd public.pedidos; v_nome text; v_loja text;
begin
  select * into pd from public.pedidos where id = p_pedido;
  if pd.id is null then return jsonb_build_object('ok', false, 'erro', 'Pedido não encontrado.'); end if;
  if pd.status <> 'entregue' then return jsonb_build_object('ok', false, 'erro', 'Você avalia depois que o pedido for entregue.'); end if;
  if pd.atualizado_em < now() - interval '30 days' then return jsonb_build_object('ok', false, 'erro', 'O prazo para avaliar este pedido acabou.'); end if;
  if p_nota is null or p_nota < 1 or p_nota > 5 then return jsonb_build_object('ok', false, 'erro', 'Escolha de 1 a 5 estrelas.'); end if;
  if exists (select 1 from public.avaliacoes where pedido_id = pd.id) then return jsonb_build_object('ok', false, 'erro', 'Este pedido já foi avaliado. Obrigado!'); end if;
  v_nome := split_part(trim(pd.cliente_nome), ' ', 1);
  if split_part(trim(pd.cliente_nome), ' ', 2) <> '' then v_nome := v_nome || ' ' || left(split_part(trim(pd.cliente_nome), ' ', 2), 1) || '.'; end if;
  v_loja := (select l.nome from public.lojas l where l.id = pd.loja_id);
  insert into public.avaliacoes (pedido_id, nota, comentario, nome, loja)
  values (pd.id, p_nota, nullif(left(trim(coalesce(p_comentario, '')), 500), ''), left(v_nome, 40), v_loja);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.avaliar_pedido(uuid, int, text) from public;
grant execute on function public.avaliar_pedido(uuid, int, text) to anon, authenticated;

-- já avaliou? (para a página do pedido não mostrar o formulário de novo)
create or replace function public.avaliacao_do_pedido(p_pedido uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when a.id is null then null else jsonb_build_object('nota', a.nota, 'comentario', a.comentario) end
  from (select 1) x left join public.avaliacoes a on a.pedido_id = p_pedido;
$$;
revoke all on function public.avaliacao_do_pedido(uuid) from public;
grant execute on function public.avaliacao_do_pedido(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- gift card: ativar / cancelar (equipe)
-- Ativar gera N códigos GIFT-XXXXXXXX (aleatórios, gen_random_bytes) e cria um cupom de valor fixo para cada um:
-- 1 uso, sem limite por cliente, válido por 12 meses. O cupom segue todas as regras antifraude do checkout.
create or replace function public.giftcard_ativar(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare g public.giftcards; v_cod text; v_cods text[] := '{}'; i int;
begin
  if not public.is_equipe() then raise exception 'Sem permissão.'; end if;
  select * into g from public.giftcards where id = p_id for update;
  if g.id is null then raise exception 'Gift card não encontrado.'; end if;
  if g.status <> 'pendente' then raise exception 'Este gift card já foi %.', case g.status when 'ativo' then 'ativado' else 'cancelado' end; end if;
  for i in 1..g.quantidade loop
    loop
      v_cod := 'GIFT-' || upper(translate(encode(gen_random_bytes(6), 'base64'), '+/=0O1Il', 'XYZ2Q3JL'));
      exit when not exists (select 1 from public.cupons where codigo = v_cod);
    end loop;
    insert into public.cupons (codigo, descricao, tipo, valor, minimo, uso_max, uso_por_cliente, validade, ativo, publico)
    values (v_cod, 'Gift card Sesconetto''s de R$ ' || to_char(g.valor, 'FM999G990D00'), 'valor', g.valor, 0, 1, null,
            now() + interval '12 months', true, false);
    v_cods := v_cods || v_cod;
  end loop;
  update public.giftcards set status = 'ativo', codigos = v_cods, ativado_em = now() where id = g.id;
  update public.contatos set status = 'concluido', atualizado_em = now() where id = g.contato_id and status <> 'arquivado';
  return jsonb_build_object('ok', true, 'codigos', to_jsonb(v_cods));
end $$;
revoke all on function public.giftcard_ativar(bigint) from public, anon;
grant execute on function public.giftcard_ativar(bigint) to authenticated;

create or replace function public.giftcard_cancelar(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g public.giftcards;
begin
  if not public.is_equipe() then raise exception 'Sem permissão.'; end if;
  select * into g from public.giftcards where id = p_id for update;
  if g.id is null then raise exception 'Gift card não encontrado.'; end if;
  if g.status = 'cancelado' then return jsonb_build_object('ok', true); end if;
  update public.cupons set ativo = false where codigo = any (g.codigos) and usos = 0;   -- código já usado fica como está
  update public.giftcards set status = 'cancelado' where id = g.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.giftcard_cancelar(bigint) from public, anon;
grant execute on function public.giftcard_cancelar(bigint) to authenticated;

-- ---------------------------------------------------------------- LGPD: contatos antigos perdem os dados pessoais
create or replace function public.lgpd_limpeza_contatos() returns void
language sql security definer set search_path = public as $$
  update public.contatos set nome = 'removido', telefone = '0000000000', email = null, mensagem = null, dados = '{}'::jsonb, origem_ip = null
  where criado_em < now() - interval '12 months' and nome <> 'removido';
  update public.contatos set origem_ip = null where criado_em < now() - interval '30 days' and origem_ip is not null;
$$;
revoke all on function public.lgpd_limpeza_contatos() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'lgpd-contatos';
    perform cron.schedule('lgpd-contatos', '17 4 * * *', 'select public.lgpd_limpeza_contatos()');
  end if;
end $$;

-- ---------------------------------------------------------------- Storage: imagens do site (banners, eventos)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site', 'site', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "site: equipe envia" on storage.objects;
drop policy if exists "site: equipe troca" on storage.objects;
drop policy if exists "site: equipe apaga" on storage.objects;
create policy "site: equipe envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'site' and (select public.is_equipe()));
create policy "site: equipe troca" on storage.objects for update to authenticated
  using (bucket_id = 'site' and (select public.is_equipe())) with check (bucket_id = 'site' and (select public.is_equipe()));
create policy "site: equipe apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'site' and (select public.is_equipe()));
-- leitura: bucket público serve as imagens pela URL pública; sem política de select, ninguém lista os arquivos pela API.
