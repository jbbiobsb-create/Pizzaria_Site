-- 0019 (já aplicada em produção em 31/12/2026): a checagem de pedido duplicado da 0017 usava
-- criar_pedido_base.subtotal, mas subtotal é variável do DECLARE, não parâmetro: todo pedido válido
-- falhava com "missing FROM-clause entry". Rotula o bloco externo (<<cp>>) e usa cp.subtotal.
do $mig$
declare d text; novo text;
begin
  d := pg_get_functiondef('public.criar_pedido_base(jsonb)'::regprocedure);
  if position('cp.subtotal' in d) > 0 then return; end if;   -- já corrigida
  novo := replace(d, E'AS $function$\ndeclare\n', E'AS $function$\n<<cp>>\ndeclare\n');
  if novo = d then raise exception 'Trecho declare não encontrado.'; end if;
  d := novo;
  novo := replace(d, 'pedidos.subtotal = criar_pedido_base.subtotal', 'pedidos.subtotal = cp.subtotal');
  if novo = d then raise exception 'Trecho subtotal não encontrado.'; end if;
  execute novo;
end $mig$;
