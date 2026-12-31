# Sesconetto's: auditoria UX/UI (18/12/2026)

Escopo: 20 páginas (home, delivery, cardápio, produto, sacola, pedido, conta, reservas, eventos, empresas, gift card, clube, trabalhe conosco, contato, história, blog, post, vivência, casa, privacidade), no iPhone 13 (390×664) e no desktop (1366×900).

Como foi feito: scripts de medição da skill de auditoria UX/UI rodaram em cada página. Eles medem contraste WCAG, área de toque, nomes acessíveis, cabeçalhos, formulários, SEO, Hick/Fitts, Gestalt e microcopy. Depois vieram a leitura de todo o texto visível, procurando contradições, e a revisão das telas por screenshot. Os padrões do projeto (DESIGN.md e o estudo da gestão em `docs/estudo-coco-bambu-gestao.md`) valem acima das referências gerais.

## O que já estava bom (medido)
- Contraste: 176 textos medidos na home, nenhuma falha. As únicas falhas do site inteiro estavam no eyebrow do Pacote (4,21:1, corrigido) e nos sabores desabilitados do produto.
- Estrutura: um h1 por página, landmarks completos, skip link, nenhuma imagem sem alt e nenhuma rolagem horizontal em 40 combinações de página e tela.
- Formulários: todos os campos com label, autocomplete correto e fonte de 16px (o iPhone não dá zoom ao focar).
- Hick: a home tem 12 alvos na primeira tela (índice 3,7), dentro do ideal de 8 a 15.
- Fitts: "Pedir delivery" e "Reservar mesa" ficam a alcance fácil do polegar.
- Sem tarefas longas (>50ms) e com skeleton no carregamento.

## Corrigido nesta passada
| # | Tipo | Onde | O que era | O que ficou |
|---|---|---|---|---|
| 1 | Crítico (conteúdo) | Eventos | "no almoço ou no jantar" e campo "Período: Almoço", mas as casas abrem só às 18:00 | Entrada às 18h30 ou às 21h30, iguais ao Pacote |
| 2 | Crítico (conteúdo) | Empresas | "Almoço de reunião" | "Reunião, plantão ou treinamento à noite" |
| 3 | Maior | Gift card | Página dizia R$ 30, a descrição do Google dizia R$ 50 | R$ 30 nos dois (o formulário aceita a partir de R$ 30) |
| 4 | Maior | Reservas | Mesma frase duas vezes; "Reservar em Asa Sul", "em SIG" | Textos diferentes; "na Asa Sul", "no SIG" |
| 5 | Maior | Contato | "As primeiras avaliações aparecem aqui…", uma seção vazia com 4,9 no TripAdvisor disponível | Mostra TripAdvisor e imprensa até chegarem avaliações do site |
| 6 | Maior | Tabbar do site | "Delivery" sempre vermelho: no Reservar, duas abas pareciam selecionadas | Só a aba atual fica vermelha |
| 7 | Maior | Site institucional | Banner "Adicione à tela de início" cobria o conteúdo e cortava o título | Só aparece no delivery, com o título inteiro |
| 8 | Maior (visual) | Eventos, Contato, Gift card, Empresas, Clube, Blog | Topo claro com ícone, fora do padrão das outras páginas | Topo com foto escura, igual a Reservas, Vivência e História |
| 9 | Maior | Produto | Sabores apagados sem explicação (Verona, Bacalhau) | Etiqueta "não tem neste tamanho" |
| 10 | A11y 1.4.3 | Eventos | Eyebrow vermelho sobre bege a 4,21:1 | tomate-2, acima de 4,5:1 |
| 11 | A11y 4.1.2 / 2.5.3 | Home | Nome acessível do seletor de casa: "Escolha a casa Selecione a casa desejada Vicente Pires Asa Sul SIG" | "Escolha a casa" |
| 12 | A11y 1.3.1 | Produto | h1 pulava direto para h3 | h2, mesmo visual |
| 13 | A11y 1.3.1 | Sacola | Página sem h1 | "Seu pedido" é o h1 |
| 14 | Mobile nativo | Todas | theme-color branco com header escuro (barra do celular destoava) | #171717 nas páginas e no manifest |

## Depende de vocês
- **24 h × 48 h:** home, delivery e contato mostram "fermentada por 24 horas" (vem do painel, campo "Sobre a massa") ao lado de "até 48 horas", que é o texto da gestão. Basta corrigir o campo no painel.
- **Texto da página de Reservas:** a frase de cima também vem do painel ("Reserve sua mesa em uma das nossas lojas…").
- Fotos do salão e das fachadas: o estudo da gestão coloca a foto da fachada como item 1 da página da casa, e hoje só existem fotos de pizza e do chef.

## Notas (sem correção agora)
- Os links do rodapé (Privacidade, Termos, Cookies) têm 15px de altura. São links de texto, então ficam dentro da exceção do WCAG 2.5.8.
- O nome do produto no card tem 20px de altura, mas o card inteiro é clicável (`.card-link::after`), então a área de toque real é o card.
- O formulário de evento em duas etapas e a medição de cliques por casa, sugeridos no estudo, ficaram para uma segunda fase.
