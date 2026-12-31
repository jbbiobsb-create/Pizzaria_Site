-- Relação final aprovada em 31/12/2026 (planilha "Relação Final do que Subiu"). Vem depois de cardapio_2026-12-31.sql.
-- A planilha escreve "San Polo di Piavi"; aqui fica "Piave", a cidade italiana que dá nome à pizza (js/conteudo.js).
do $c$ begin
  update public.sabores s set nome = v.nome from (values
    ('sardegna','Sardenha (Atum)'),
    ('pisa','Pisa (Peperone)'),
    ('bari','Bari (Quatro Formaggi)'),
    ('bergamo','Bergamo (Zucchini)'),
    ('milao','Milão (Cogumelo com Presunto)'),
    ('ferrara','Ferrara (Marguerita Especial com Burrata)')
  ) v(slug,nome) where s.slug = v.slug;
  update public.sabores s set descricao = 'Massa napoletana de longa fermentação, ' || v.d from (values
    ('bolonha','pomodoro pelati italiano, mozzarella, calabresa gourmet, presunto, tomate, cebola, pimentão verde, ovo cozido, azeitona preta e orégano.'),
    ('modena','pomodoro pelati italiano, mozzarella e bacon fatiado; finalizada com aceto balsâmico de Modena e queijo grana padano.'),
    ('parma','pomodoro pelati italiano, parmesão, mozzarella de búfala fresca, tomate seco e palmito; finalizada com folhas de rúcula, presunto de Parma fresco e queijo grana padano.'),
    ('caprese','pomodoro pelati italiano, mozzarella; finalizada com manjericão basílico, tomate caqui em fatia, mozzarella de búfala fresca em fatias e pesto de azeitona preta.'),
    ('siena','cream cheese, geleia de frutas vermelhas (amora e framboesa), uma generosa camada de creme de pistache e pistaches naturais salteados.')
  ) v(slug,d) where s.slug = v.slug;
  update public.produtos p set nome = coalesce(v.nome, p.nome), descricao = v.d from (values
    ('salada-caprese',null,'Quatro torres de mozzarella de búfala fresca, tomate caqui, manjericão basílico, pesto de azeitona preta e grana padano.'),
    ('focaccia-marguerita',null,'Massa napoletana de focaccia, pomodoro pelati italiano, tomate cereja, parmesão, mozzarella de búfala e pesto de manjericão.'),
    ('focaccia-calabria',null,'Massa napoletana de focaccia, mozzarella, creme de leite, calabresa e pesto de manjericão.'),
    ('focaccia-san-polo','Focaccia San Polo di Piave','Massa napoletana de focaccia, pomodoro pelati italiano, parmesão, mozzarella de búfala, salame italiano e manjericão basílico.'),
    ('tiramisu',null,'Creme com mascarpone italiano, biscoito champanhe embebido em café especial e Amarula, finalizado com cacau em pó.'),
    ('gelato-stracciatella',null,'Gelato italiano com cobertura à escolha: pistache in natura, doce de leite argentino, crema de goiabada cascão ou geleia de frutas vermelhas.'),
    ('gelato-doce-de-leite',null,'Gelato italiano com cobertura à escolha: pistache in natura, doce de leite argentino, crema de goiabada cascão ou geleia de frutas vermelhas.'),
    ('gelato-pistache',null,'Gelato italiano com cobertura à escolha: pistache in natura, doce de leite argentino, crema de goiabada cascão ou geleia de frutas vermelhas.')
  ) v(slug,nome,d) where p.slug = v.slug;
  -- calzones: todos retirados (ficam no banco, dá para voltar)
  update public.sabores set disponivel = false, tags = array_append(array_remove(tags,'fora-do-cardapio'),'fora-do-cardapio') where tipo = 'calzone';
  update public.categorias set ativo = false where slug = 'calzones';
  -- Ferrara: só inteira
  update public.sabores set tags = array_append(array_remove(tags,'so-inteira'),'so-inteira') where slug = 'ferrara';
  -- Heineken: agora cadastrada nas três lojas
  update public.produtos set disponivel = true where slug = 'heineken-600';
  -- Limonada com Frutas é a mesma Limonada Monin com o nome usado em outras lojas
  update public.produtos set disponivel = false, tags = array_append(array_remove(tags,'fora-do-cardapio'),'fora-do-cardapio') where slug = 'limonada-com-frutas';
  -- Michelob Ultra: falta o código da Saipos
  insert into public.produtos (slug, categoria_id, tipo, nome, descricao, preco, tags, disponivel, ordem)
  select 'michelob-ultra', p.categoria_id, p.tipo, 'Michelob Ultra Long Neck', p.descricao, 16, '{}', true, 47 from public.produtos p
  where p.slug = 'stella-artois' and not exists (select 1 from public.produtos where slug = 'michelob-ultra');
end $c$;
