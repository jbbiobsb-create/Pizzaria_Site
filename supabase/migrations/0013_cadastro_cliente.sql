-- 0013 — Cadastro de cliente pelo site (dez/2026). Aditiva: não mexe em criar_pedido, Saipos, PIN nem saldo.
-- O cadastro só completa dados (nome, e-mail, aniversário, bairro, aceite de ofertas). Nunca cria nem troca PIN.
-- Resposta sempre igual ("ok") para não revelar se um celular já existe (sem enumeração).

alter table public.clientes
  add column if not exists email text,
  add column if not exists nascimento date,
  add column if not exists bairro text,
  add column if not exists aceita_ofertas boolean not null default false,
  add column if not exists cadastrado_em timestamptz,
  add column if not exists cadastro_ip text;

create index if not exists clientes_cadastro_ip_idx on public.clientes (cadastro_ip, cadastrado_em) where cadastro_ip is not null;

create or replace function public.cliente_cadastrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ip text := public.ip_requisicao();
  v_nome text := left(regexp_replace(trim(coalesce(p->>'nome', '')), '\s+', ' ', 'g'), 80);
  v_tel text := public.so_digitos(p->>'telefone');
  v_email text := nullif(lower(left(trim(coalesce(p->>'email', '')), 120)), '');
  v_bairro text := nullif(left(trim(coalesce(p->>'bairro', '')), 60), '');
  v_nasc date;
  v_ofertas boolean := coalesce((p->>'aceita_ofertas') = 'true', false);
  cl public.clientes;
begin
  if jsonb_typeof(p) is distinct from 'object' then return jsonb_build_object('ok', false, 'erro', 'Cadastro inválido.'); end if;
  if coalesce(p->>'site', '') <> '' then return jsonb_build_object('ok', true); end if;   -- robô preencheu o campo escondido
  if coalesce(p->>'aceite', '') <> 'true' then return jsonb_build_object('ok', false, 'erro', 'Aceite a política de privacidade para continuar.'); end if;
  if char_length(v_nome) < 2 or v_nome ~ '[<>{}]' then return jsonb_build_object('ok', false, 'erro', 'Informe seu nome.'); end if;
  if length(v_tel) not between 10 and 11 then return jsonb_build_object('ok', false, 'erro', 'Informe um celular válido com DDD.'); end if;
  if v_email is not null and v_email !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then return jsonb_build_object('ok', false, 'erro', 'E-mail inválido.'); end if;
  if v_bairro ~ '[<>{}]' then v_bairro := null; end if;
  if coalesce(p->>'nascimento', '') <> '' then
    begin v_nasc := (p->>'nascimento')::date; exception when others then v_nasc := null; end;
    if v_nasc is null or v_nasc < date '1900-01-01' or v_nasc > (current_date - interval '12 years') then
      return jsonb_build_object('ok', false, 'erro', 'Data de nascimento inválida.');
    end if;
  end if;

  -- limite: 5 cadastros por IP por hora e 500 por dia no total
  if (v_ip is not null and (select count(*) from public.clientes where cadastro_ip = v_ip and cadastrado_em > now() - interval '1 hour') >= 5)
     or (select count(*) from public.clientes where cadastrado_em > now() - interval '1 day') >= 500 then
    return jsonb_build_object('ok', false, 'erro', 'Recebemos muitos cadastros agora. Tente de novo mais tarde.');
  end if;

  insert into public.clientes (telefone, nome) values (v_tel, v_nome) on conflict (telefone) do nothing;
  select * into cl from public.clientes where telefone = v_tel for update;
  -- já cadastrado pelo site: não sobrescreve (quem souber só o celular não troca os dados de outra pessoa)
  if cl.cadastrado_em is null then
    update public.clientes set
      nome = coalesce(nullif(nome, ''), v_nome), email = coalesce(email, v_email), nascimento = coalesce(nascimento, v_nasc),
      bairro = coalesce(bairro, v_bairro), aceita_ofertas = v_ofertas, cadastrado_em = now(), cadastro_ip = v_ip, atualizado_em = now()
    where telefone = v_tel;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.cliente_cadastrar(jsonb) from public;
grant execute on function public.cliente_cadastrar(jsonb) to anon, authenticated;
