-- 0020: chave de envio (idempotência) no criar_pedido e trava por celular antes do cupom.
-- APLICAR ANTES de publicar o site que manda p->>'chave_envio' (o site antigo, sem a chave, continua funcionando).
--  * chave_envio: UUID gerado no aparelho, o mesmo em todas as re-tentativas do mesmo envio. Se já existe pedido
--    com essa chave e o mesmo celular, devolve aquele pedido (+ "repetido": true) sem criar outro nem gastar
--    limite de pedidos, cupom, tentativa de PIN ou cashback.
--  * sem chave (ou chave que não é UUID): segue a checagem de 2 minutos, agora comparando também os itens.
--  * a trava por celular passa a valer desde antes dos limites e do cupom: dois pedidos ao mesmo tempo
--    não usam duas vezes um cupom de "1 por cliente".

-- troca um trecho exato que aparece UMA vez na função (senão a migração para)
create or replace function pg_temp.trocar(p_func regprocedure, p_de text, p_para text) returns void language plpgsql as $$
declare d text; n int;
begin
  d := pg_get_functiondef(p_func);
  n := (length(d) - length(replace(d, p_de, ''))) / length(p_de);
  if n <> 1 then raise exception 'Trecho encontrado % vez(es) em %: %', n, p_func, left(p_de, 80); end if;
  execute replace(d, p_de, p_para);
end $$;

-- primeiro o acompanhamento público deixa de mostrar o campo; só depois ele passa a existir
select pg_temp.trocar('public.consultar_pedido(uuid)',
  $x$ - 'cancelado_origem')$x$,
  $x$ - 'cancelado_origem' - 'chave_envio')$x$);

alter table public.pedidos add column if not exists chave_envio uuid;
create unique index if not exists pedidos_chave_envio_unica on public.pedidos (chave_envio) where chave_envio is not null;
comment on column public.pedidos.chave_envio is 'Chave de idempotência gerada pelo aparelho do cliente: repetir o envio devolve o mesmo pedido';

-- ------------------------------------------------------------------ criar_pedido
select pg_temp.trocar('public.criar_pedido(jsonb)',
  $x$v_fid jsonb; v_cup jsonb;$x$,
  $x$v_fid jsonb; v_cup jsonb; v_chave uuid; v_rep public.pedidos;$x$);

select pg_temp.trocar('public.criar_pedido(jsonb)',
$x$  if (select count(*) from pedidos where cliente_telefone = telefone and criado_em > now() - interval '15 minutes') >= 3 then$x$,
$x$  -- um pedido por celular de cada vez (a mesma trava da criar_pedido_base), antes dos limites e do cupom
  perform pg_advisory_xact_lock(hashtext('pedido:' || telefone));

  if p->>'chave_envio' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_chave := (p->>'chave_envio')::uuid;
    perform pg_advisory_xact_lock(hashtext('chave_envio'), hashtext(v_chave::text));
    select * into v_rep from pedidos where pedidos.chave_envio = v_chave;
    if v_rep.id is not null then
      if v_rep.cliente_telefone is distinct from telefone then
        raise exception 'Não foi possível enviar o pedido. Atualize a página e tente de novo.';
      end if;
      return public.consultar_pedido(v_rep.id) || jsonb_build_object('repetido', true);
    end if;
  else
    p := p - 'chave_envio';   -- sem chave válida: a criar_pedido_base confere o pedido repetido em 2 minutos
  end if;

  if (select count(*) from pedidos where cliente_telefone = telefone and criado_em > now() - interval '15 minutes') >= 3 then$x$);

select pg_temp.trocar('public.criar_pedido(jsonb)',
  $x$update pedidos set origem_ip = ip, loja_id = v_loja where id$x$,
  $x$update pedidos set origem_ip = ip, loja_id = v_loja, chave_envio = v_chave where id$x$);

-- ------------------------------------------------------------------ criar_pedido_base
-- cp = rótulo do bloco DECLARE (0019): variável só pode ser qualificada por ele, nunca pelo nome da função.
select pg_temp.trocar('public.criar_pedido_base(jsonb)',
$x$  if exists (select 1 from public.pedidos where pedidos.cliente_telefone = telefone and pedidos.subtotal = cp.subtotal
               and status <> 'cancelado' and criado_em > now() - interval '2 minutes') then$x$,
$x$  if p->>'chave_envio' is null and exists (
       select 1 from public.pedidos where pedidos.cliente_telefone = telefone and pedidos.subtotal = cp.subtotal
               and pedidos.status <> 'cancelado' and pedidos.criado_em > now() - interval '2 minutes'
               and (select jsonb_agg(a.x order by a.x::text) from (
                      select jsonb_build_array(pi.nome, pi.detalhes, pi.quantidade) as x
                        from public.pedido_itens pi where pi.pedido_id = pedidos.id) a)
                 = (select jsonb_agg(b.x order by b.x::text) from (
                      select jsonb_build_array(e.i->'nome', e.i->'detalhes', e.i->'quantidade') as x
                        from jsonb_array_elements(cp.itens_calc) e(i)) b)) then$x$);
