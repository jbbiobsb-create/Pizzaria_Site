// Conteúdo fixo do site institucional (estrutura inspirada na Coco Bambu, com a identidade Sesconetto's).
// Fonte: docs/conteudo-site-sesconettos.md (texto da gestão). Nada marcado [CONFIRMAR] lá entra aqui como fato.
// Para editar um texto, mude aqui; para um post novo do blog, acrescente um item em POSTS (o mais novo primeiro).

export const SLOGAN = 'Família servindo amigos. Sabor, tradição e bons encontros.';

// ------------------------------------------------------------------ regra do cashback (texto único do site)
// Mesmo texto na home, em /promocoes, no /delivery e no Clube. Os números vêm de config.fidelidade
// (percentual, resgate mínimo, limite por pedido e validade); sem config, valem os de hoje (3%, R$ 10, 50%, 90 dias).
// A regra completa (com os casos de cancelamento) fica no regulamento, em js/fidelidade.js.
export function regraCashback(F = {}) {
  const pct = Number(F.niveis?.[0]?.pct ?? F.pct ?? 3);
  const min = Number(F.min_resgate ?? 10);
  const max = Number(F.max_pct_pedido ?? 50);
  const dias = Number(F.validade_dias ?? 90);
  const reais = (v) => 'R$ ' + (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ','));
  return `${pct}% do valor dos produtos, sem a taxa de entrega e depois dos descontos, volta para você como crédito quando o pedido é entregue (ou retirado) e pago. `
    + `Com ${reais(min)} de saldo, use o crédito em até ${max}% do valor dos produtos do próximo pedido, com o PIN que você cria na página do pedido. Cada crédito vale ${dias} dias.`;
}

// ------------------------------------------------------------------ nossa história (linha do tempo)
export const LINHA_DO_TEMPO = [
  { quando: 'Na pandemia', titulo: 'Um forninho a lenha em casa',
    texto: 'Para passar o tempo, a família compra um pequeno forno a lenha. As pizzas do João e do filho João Lucas começam a circular em fotos para parentes e amigos.',
    img: 'img/pizza-forno.jpg', alt: 'Fatia de pizza com tomatinhos e mussarela de búfala erguida da travessa, queijo puxando' },
  { quando: 'Depois', titulo: 'As primeiras "pizzadas"',
    texto: 'Quando os encontros voltam a ser possíveis, chegam as noites de forno aceso para os amigos. Os elogios viram convite, e o convite vira negócio.' },
  { quando: 'Fevereiro de 2022', titulo: 'Nasce a Sesconetto\'s em Vicente Pires',
    texto: 'A primeira casa abre num espaço cedido pelos pais da Patrícia: oito lugares, mesas, cadeiras e cristaleira trazidas da casa da família e louças herdadas da avó. Essas peças fazem parte da nossa identidade até hoje.',
    img: 'img/chef.jpg', alt: 'Chef de boina e dólmã da Sesconetto\'s segurando uma pizza na tábua' },
  { quando: 'Os anos seguintes', titulo: 'De 8 para 150 lugares',
    texto: 'A casa de Vicente Pires cresce junto com os clientes e chega a 150 lugares. O cardápio ganha receitas autorais que contam a nossa história, como a San Polo di Piave, em homenagem ao bisavô Giovane.' },
  { quando: '2º semestre de 2025', titulo: 'SIG / Sudoeste',
    texto: 'Abre a segunda casa, no SIG Quadra 8, perto do Sudoeste. É lá que acontece a Vivência Sesconetto\'s, o nosso curso de pizza.' },
  { quando: 'Dezembro de 2025', titulo: 'Asa Sul, na 105 Sul',
    texto: 'A terceira casa chega à CLS 105, no antigo endereço da casa de chá Flor do Abaeté: mais de 100 lugares, salão amplo e bem iluminado e área externa.',
    img: 'img/pizza-calabresa.jpg', alt: 'Pizza com calabresa, cebola roxa e azeitonas pretas em travessa de cobre' },
  { quando: 'Hoje', titulo: 'Três casas, a mesma família',
    texto: 'Ingrediente bom, técnica e acolhimento, do jeito que começou: com a família circulando pelo salão e o forno aceso.' },
];

export const FAMILIA = [
  { nome: 'João Sesconetto', papel: 'Chef-pizzaiolo e sócio-fundador. Circula pelo salão e cria as receitas da casa.' },
  { nome: 'Patrícia (Paty)', papel: 'Supervisiona a casa e cuida da decoração e da trilha sonora.' },
  { nome: 'João Lucas', papel: 'Aprendiz de pizzaiolo e ajudante da cozinha. Criou a pizza Luca.' },
  { nome: 'Maria Clara', papel: 'Responsável pelo marketing.' },
];

export const NOSSA_PIZZA = [
  ['trigo', 'Fermentação longa', 'A massa descansa bastante antes de ir ao forno.'],
  ['folha', 'Massa bem hidratada', 'Massa leve e aerada, de bordas altas e miolo macio, que não pesa.'],
  ['pizza', 'Farinha italiana e San Marzano', 'Farinha de trigo italiana e tomate pelado San Marzano, de baixa acidez.'],
  ['fogo', 'Forno a lenha', 'Borda alta, macia por dentro, com as manchinhas do forno.'],
  ['estrela', 'Pizzas salgadas, doces e calzones', 'Receitas autorais criadas pelo chef, com toque brasileiro.'],
];

// ------------------------------------------------------------------ eventos (estilo "4 tipos" da Coco Bambu)
export const PACOTE = {
  titulo: 'Pacote Sesconetto\'s',
  sub: 'Para aniversários, confraternizações e encontros de 15 pessoas ou mais. Todos os dias da semana.',
  preco: 'R$ 120 por pessoa',
  obs: 'bebidas à parte',
  inclui: ['Drink de boas-vindas', 'Crostini de entrada', 'Rodadas de pizzas servidas ao centro (3 pizzas para cada 4 pessoas)', 'Tiramisù de sobremesa'],
  regras: [['relogio', 'Entrada às 18h30 ou às 21h30'], ['cupom', 'Sinal de 50% para confirmar a reserva'], ['usuario', '15 a 30 pessoas no SIG e na 105 Sul · 15 a 40 em Vicente Pires']],
};
export const TIPOS_EVENTO = [
  { id: 'aniversarios', titulo: 'Aniversários', img: 'img/pizza-calabresa.jpg',
    texto: 'Mesa reservada para o aniversariante e os convidados, pizza saindo do forno ao centro e um tiramisù para fechar. O Pacote Sesconetto\'s resolve tudo com valor por pessoa.' },
  { id: 'confraternizacoes', titulo: 'Confraternizações', img: 'img/pizza-forno.jpg',
    texto: 'Fim de ano, turma da faculdade, amigos de sempre: a gente cuida do forno e você cuida da conversa. Entrada em dois horários para caber na sua agenda.' },
  { id: 'empresas', titulo: 'Eventos corporativos', img: 'img/hero-pizza.jpg',
    texto: 'Confraternização da equipe, fim de projeto ou um jantar com clientes. Para pedidos da empresa e vale-pizza, veja também a página Para empresas.', link: ['empresas.html', 'Para empresas'] },
  { id: 'datas', titulo: 'Datas especiais', img: 'img/chef.jpg',
    texto: 'Dia dos Namorados, Dia das Mães, aniversário de casamento: abrimos reservas antecipadas por casa. Fique de olho no nosso Instagram.' },
];

// ------------------------------------------------------------------ Vivência Sesconetto's (curso)
export const VIVENCIA = {
  titulo: 'Vivência Sesconetto\'s',
  sub: 'Dois dias de aula prática com o chef, da massa à mesa, na nossa casa do SIG.',
  dias: [
    { titulo: 'Dia 1: a massa', itens: ['Farinhas e hidratação', 'A receita da napoletana contemporânea da casa', 'Sova e dobras', 'Longa fermentação'] },
    { titulo: 'Dia 2: o forno', itens: ['Como acender o forno a lenha', 'Controle de temperatura', 'Abrir a massa à mão', 'Fornear e servir'] },
  ],
  pontos: [['usuario', 'Turma pequena', 'Poucas vagas, para o chef acompanhar cada aluno de perto.'], ['chef', 'Com o João', 'Quem ensina é quem faz a pizza da casa todos os dias.'], ['pin', 'No SIG', 'Na cozinha de uma pizzaria de verdade.']],
  faq: [
    ['Preciso ter experiência com pizza?', 'Não. A Vivência é para todos os níveis, do iniciante ao entusiasta.'],
    ['Por que são dois dias?', 'A massa preparada no primeiro dia fermenta até o segundo. É no segundo dia que ela vai para o forno.'],
    ['Quando é a próxima turma e quanto custa?', 'Datas e valores de cada turma ficam na página de inscrição. Toque em "Quero participar" para ver.'],
  ],
};

// ------------------------------------------------------------------ prova social e imprensa
// Notas de sites externos só entram com fonte, link e mês da consulta confirmados pela gestão.
// Formato: { casa: 'Asa Sul', nota: '4,9', fonte: 'TripAdvisor', detalhe: '…' }
export const AVALIACOES_EXTERNAS = [];
export const IMPRENSA = [
  { veiculo: 'Correio Braziliense', titulo: 'Pizza em família: o sucesso da Sesconetto\'s no DF', data: 'jun. 2025', url: 'https://www.correiobraziliense.com.br/revista-do-correio/2025/06/7158982-pizza-em-familia-o-sucesso-da-pizzaria-sesconnettos-no-df.html' },
  { veiculo: 'Jornal de Brasília · Comer Rezando', titulo: 'Sesconetto\'s chega à Asa Sul com pizza de qualidade e clima aconchegante', data: 'jan. 2026', url: 'https://jornaldebrasilia.com.br/blogs-e-colunas/comer-rezando/sesconettos-pizzeria-chega-a-asa-sul-com-pizza-de-qualidade-e-clima-aconchegante/' },
  { veiculo: 'Correio Braziliense · Liana Sabo', titulo: 'Depois do sucesso em Vicente Pires, unidades no Sudoeste e na Asa Sul', data: 'fev. 2026', url: 'https://blogs.correiobraziliense.com.br/lianasabo/depois-do-sucesso-em-vicente-pires-sesconettos-pizzaria-ganha-unidades-no-sudoeste-e-na-asa-sul/' },
];

// ------------------------------------------------------------------ cada casa (página da unidade, como /unidades/… da Coco Bambu)
export const CASAS = {
  'asa-sul': {
    fone: '(61) 98206-0532', titulo: 'Sesconetto\'s Asa Sul', desde: 'Dezembro de 2025', img: 'img/fotos/fachada-sesconettos-105-sul-asa-sul-1600.webp',
    alt: 'Fachada amarela da Sesconetto\'s na 105 Sul, Asa Sul, com letreiro, arco de tijolos e flores',
    texto: 'A nossa casa mais nova fica na CLS 105 Bloco B, na Asa Sul. Salão amplo e bem iluminado, com área externa.',
    diferenciais: [['folha', 'Área externa'], ['moto', 'Delivery e retirada'], ['brinde', 'Pacote para grupos de 15 a 30 pessoas']],
  },
  sig: {
    fone: '(61) 98309-9151', titulo: 'Sesconetto\'s SIG', desde: '2º semestre de 2025', img: 'img/chef.jpg',
    alt: 'Chef de boina e dólmã da Sesconetto\'s segurando uma pizza na tábua',
    texto: 'No SIG Quadra 8, perto do Sudoeste. É a casa da Vivência Sesconetto\'s, o curso em que o chef ensina a massa e o forno.',
    diferenciais: [['chef', 'Sede da Vivência Sesconetto\'s'], ['moto', 'Delivery e retirada'], ['brinde', 'Pacote para grupos de 15 a 30 pessoas']],
  },
  'vicente-pires': {
    fone: '(61) 98220-5432', titulo: 'Sesconetto\'s Vicente Pires', desde: 'Fevereiro de 2022', img: 'img/pizza-forno.jpg',
    alt: 'Fatia de pizza com tomatinhos e mussarela de búfala erguida da travessa, queijo puxando',
    texto: 'A primeira casa, onde tudo começou com oito lugares e móveis da família, e que cresceu junto com os clientes.',
    diferenciais: [['casa', 'A primeira Sesconetto\'s'], ['moto', 'Delivery e retirada'], ['brinde', 'Pacote para grupos de 15 a 40 pessoas']],
  },
};

// ------------------------------------------------------------------ blog (pautas de ocasião, como o blog da Coco Bambu)
export const POSTS = [
  {
    slug: 'confraternizacao-de-fim-de-ano-com-pizza', data: '2026-12-18', tag: 'Eventos',
    titulo: 'Confraternização de fim de ano com pizza: como funciona o Pacote Sesconetto\'s',
    resumo: 'Drink de boas-vindas, crostini, rodadas de pizza ao centro e tiramisù, com valor fechado por pessoa. Veja como reservar a festa da turma ou da equipe.',
    img: 'img/fotos/amigos-a-mesa-com-panuozzo-e-drinks-1600.webp',
    corpo: [
      ['p', 'Dezembro chega e, com ele, a pergunta de todo grupo: onde vai ser a confra? Se a resposta é pizza, a gente já deixou tudo pronto para você só reunir o pessoal.'],
      ['h2', 'O que está incluído'],
      ['ul', ['Drink de boas-vindas', 'Crostini de entrada', 'Rodadas de pizzas servidas ao centro, na conta de 3 pizzas para cada 4 pessoas', 'Tiramisù de sobremesa']],
      ['p', 'O valor é de R$ 120 por pessoa, com as bebidas à parte. Assim fica fácil dividir a conta e ninguém precisa ficar escolhendo sabor: as pizzas vão chegando à mesa.'],
      ['h2', 'Para quantas pessoas'],
      ['p', 'O pacote é para grupos de 15 pessoas ou mais. No SIG e na 105 Sul cabem de 15 a 30 pessoas; em Vicente Pires, de 15 a 40.'],
      ['h2', 'Horários e reserva'],
      ['p', 'A entrada é às 18h30 ou às 21h30, todos os dias da semana. Para garantir a data, pedimos um sinal de 50% no ato da reserva. Em dezembro as datas acabam rápido: quanto antes, melhor.'],
    ],
    cta: ['eventos.html#pacote', 'Ver o Pacote Sesconetto\'s'],
  },
  {
    slug: 'napoletana-contemporanea', data: '2026-12-11', tag: 'Nossa pizza',
    titulo: 'Napoletana contemporânea: o que é e por que a nossa massa é diferente',
    resumo: 'Fermentação longa, massa bem hidratada, farinha italiana e tomate San Marzano. O que cada detalhe muda na pizza que chega à sua mesa.',
    img: 'img/fotos/pizzaiolo-abrindo-massa-napoletana-1600.webp',
    corpo: [
      ['p', 'A pizza napoletana nasceu em Nápoles e tem regras bem conhecidas. A napoletana contemporânea parte dessa tradição, mas com liberdade para criar sabores autorais. É o que a gente faz: técnica italiana com toque brasileiro.'],
      ['h2', 'O tempo é o ingrediente principal'],
      ['p', 'A nossa massa passa por uma fermentação longa. Nesse descanso, a massa ganha sabor e fica mais leve, o que faz a diferença no fim da noite: ela não pesa no estômago.'],
      ['h2', 'Massa bem hidratada'],
      ['p', 'Mais água na massa significa um miolo macio e bordas altas e aeradas, aquelas cheias de bolhas que saem do forno com as manchinhas escuras.'],
      ['h2', 'Ingredientes que fazem a base'],
      ['ul', ['Farinha de trigo italiana', 'Tomate pelado San Marzano, de baixa acidez', 'Azeite extravirgem e queijos selecionados, como a burrata de búfala', 'Vegetais frescos: a rúcula é higienizada no próprio dia']],
      ['h2', 'E o forno'],
      ['p', 'Tudo isso termina no forno a lenha, que assa rápido e em temperatura alta. É o que deixa a borda crocante por fora e macia por dentro.'],
    ],
    cta: ['cardapio.html', 'Ver o cardápio'],
  },
  {
    slug: 'san-polo-di-piave', data: '2026-12-04', tag: 'Nossa história',
    titulo: 'San Polo di Piave: a pizza que homenageia o bisavô Giovane',
    resumo: 'O nome da pizza é o nome da cidade italiana, perto de Treviso, de onde veio o bisavô da família. Uma receita que conta de onde a Sesconetto\'s vem.',
    img: 'img/chef.jpg',
    corpo: [
      ['p', 'Sesconetto é o sobrenome da família, e o cardápio conta a nossa história. A San Polo di Piave é o melhor exemplo disso.'],
      ['h2', 'De onde vem o nome'],
      ['p', 'San Polo di Piave é a cidade italiana, perto de Treviso, de onde veio o bisavô Giovane. Quando o João criou a receita, quis que ela levasse o nome desse lugar, como uma forma de agradecer a quem trouxe a família para o Brasil.'],
      ['h2', 'Uma das autorais da casa'],
      ['p', 'Ela está entre as pizzas autorais, ao lado de receitas como a Treviso Brie. A San Polo di Piave também virou focaccia de entrada.'],
      ['p', 'Da próxima vez que pedir, você já sabe: está comendo um pedaço da história da família.'],
    ],
    cta: ['historia.html', 'Conhecer a nossa história'],
  },
  {
    slug: 'pizza-luca', data: '2026-11-27', tag: 'Nossa pizza',
    titulo: 'Luca: a pizza doce criada pelo João Lucas',
    resumo: 'Marshmallow, chocolate e uva, inspirada nas noites frias em família com marshmallow na fogueira. A história de uma doce que nasceu em casa.',
    img: 'img/fotos/pizza-doce-de-uva-com-brownie-1280.webp',
    corpo: [
      ['p', 'Nem toda receita da Sesconetto\'s sai da cabeça do chef. A Luca foi criada pelo João Lucas, filho do João e aprendiz de pizzaiolo.'],
      ['h2', 'Inspirada numa lembrança'],
      ['p', 'A ideia veio das noites frias em família, com marshmallow tostando na fogueira. O João Lucas levou essa lembrança para a massa: marshmallow, chocolate e uva.'],
      ['h2', 'Para fechar a noite'],
      ['p', 'Ela faz parte das nossas pizzas doces, que mudam ao longo do ano. Veja no cardápio quais estão disponíveis hoje e peça uma para a mesa dividir depois das salgadas.'],
    ],
    cta: ['cardapio.html', 'Ver as pizzas doces'],
  },
];

export const dataPost = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

// ------------------------------------------------------------------ EXEMPLOS
// Os banners e promoções fictícios saíram antes do lançamento oficial: promoção só entra no site cadastrada no painel.
export const BANNERS_EXEMPLO = [];
export const PROMOS_EXEMPLO = [];

// ------------------------------------------------------------------ fotos trocáveis pelo painel (Painel → Site → Imagens do site)
// Cada foto do site com data-img-slot="..." pode ser trocada sem mexer no código. Vazio no painel = a foto original.
export const IMAGENS_SITE = [
  ['hero-home', 'Home: foto do 1º banner', 'img/hero-pizza.jpg'],
  ['home-familia', 'Home: foto da família / chef', 'img/chef.jpg'],
  ['eventos-casamento', 'Eventos: foto de casamentos', 'img/fotos/violinista-tocando-no-salao-1280.webp'],
  ['eventos-grandes', 'Eventos: foto dos grandes eventos (80+ pessoas)', 'img/fotos/salao-externo-toldo-listrado-sesconettos-1280.webp'],
  ['casa-vicente-pires', 'Loja Vicente Pires', 'img/pizza-forno.jpg'],
  ['casa-asa-sul', 'Loja Asa Sul', 'img/fotos/fachada-sesconettos-105-sul-asa-sul-1600.webp'],
  ['casa-sig', 'Loja SIG', 'img/chef.jpg'],
  ['topo-eventos', 'Topo da página Eventos', 'img/fotos/pizza-servida-na-tabua-sesconettos-1600.webp'],
  ['topo-promocoes', 'Topo da página Promoções', 'img/fotos/pizza-com-reducao-de-balsamico-vinho-1600.webp'],
  ['topo-reservas', 'Topo da página Reservas', 'img/fotos/mesa-com-vinho-e-pizza-sesconettos-1600.webp'],
  ['topo-giftcard', 'Topo da página Gift card', 'img/fotos/cannoli-tiramisu-e-cafe-1600.webp'],
  ['topo-empresas', 'Topo da página Para empresas', 'img/fotos/pizza-de-parma-com-vinho-mesa-xadrez-1600.webp'],
  ['topo-vivencia', 'Topo da página Vivência', 'img/fotos/pizzaiolo-abrindo-massa-napoletana-1600.webp'],
  ['topo-historia', 'Topo da página Nossa história', 'img/fotos/equipe-em-frente-a-fachada-sesconettos-1600.webp'],
  ['topo-sobre', 'Topo da página Contato', 'img/fotos/fachada-sesconettos-a-noite-1600.webp'],
  ['topo-blog', 'Topo da página Blog', 'img/fotos/pizza-marinara-com-aliche-1600.webp'],
  ['topo-trabalhe-conosco', 'Topo da página Trabalhe conosco', 'img/fotos/equipe-sesconettos-jardim-1600.webp'],
];
