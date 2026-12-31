-- 0022: validação do endpoint de push, um aparelho acompanhando vários pedidos e limpeza da pix_expirar.

create or replace function pg_temp.trocar(p_func regprocedure, p_de text, p_para text) returns void language plpgsql as $$
declare d text; n int;
begin
  d := pg_get_functiondef(p_func);
  n := (length(d) - length(replace(d, p_de, ''))) / length(p_de);
  if n <> 1 then raise exception 'Trecho encontrado % vez(es) em %: %', n, p_func, left(p_de, 80); end if;
  execute replace(d, p_de, p_para);
end $$;

-- 1) só https em serviço de push conhecido. Depois do host só pode vir ":443" (opcional) e "/": sem usuário/senha
--    (https://fcm.googleapis.com:443@outro.site/ passava), sem contrabarra, espaço ou caractere de controle.
--    A push-enviar confere de novo com new URL() antes de enviar.
create or replace function public.push_endpoint_valido(p_endpoint text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(length(p_endpoint) <= 2000
     and p_endpoint !~ '[\\[:space:][:cntrl:]]'
     and p_endpoint ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|([a-z0-9-]+\.)+(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com))(:443)?/', false);
$$;
revoke all on function public.push_endpoint_valido(text) from public, anon, authenticated;

do $mig$
declare
  f regprocedure;
  checagem constant text := $x$  if ep is null or length(ep) > 2000 or host is null
     or not (host = 'fcm.googleapis.com' or host = 'web.push.apple.com' or host like '%.push.apple.com'
             or host like '%.push.services.mozilla.com' or host like '%.notify.windows.com')
$x$;
begin
  foreach f in array array['public.push_assinar(uuid, jsonb)', 'public.equipe_push_assinar(jsonb)']::regprocedure[] loop
    perform pg_temp.trocar(f, E'  host := lower(substring(coalesce(ep, '''') from ''^https://([a-z0-9.-]+)(?:[/:?#]|$)''));\n', '');
    perform pg_temp.trocar(f, checagem, E'  if not public.push_endpoint_valido(ep)\n');
    perform pg_temp.trocar(f, ' host text;', '');
  end loop;
end $mig$;

-- 2) um aparelho pode acompanhar mais de um pedido: único por (pedido, aparelho), não mais só por aparelho
create unique index if not exists push_assinaturas_pedido_endpoint_unico on public.push_assinaturas (pedido_id, endpoint);
do $mig$
declare c record;
begin
  -- a restrição antiga (unique em endpoint sozinho), com o nome que tiver
  for c in select conname from pg_constraint
            where conrelid = 'public.push_assinaturas'::regclass and contype = 'u'
              and pg_get_constraintdef(oid) = 'UNIQUE (endpoint)' loop
    execute format('alter table public.push_assinaturas drop constraint %I', c.conname);
  end loop;
end $mig$;
create index if not exists push_assinaturas_endpoint_idx on public.push_assinaturas (endpoint);
drop index if exists public.push_assinaturas_pedido_idx;   -- coberto pelo índice (pedido_id, endpoint)

select pg_temp.trocar('public.push_assinar(uuid, jsonb)',
  $x$on conflict (endpoint) do update set pedido_id = excluded.pedido_id, subscription$x$,
  $x$on conflict (pedido_id, endpoint) do update set subscription$x$);

-- 3) pix_expirar está pausada desde a 0016 e cancelava Pix pago ainda não confirmado: sai de vez
select cron.unschedule(jobid) from cron.job where jobname = 'pix-expirar';
drop function if exists public.pix_expirar();
