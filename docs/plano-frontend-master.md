# Plano de design pela skill frontend-master (19/12/2026)

Status: **proposta, aguardando aprovação**. Nenhuma página do site foi alterada por este plano.

Guia: `.claude/skills/frontend-master/SKILL.md`, só o SKILL.md. As pastas `references/`, `tools/uiux/` e `scripts/check.mjs` não vieram e foram ignoradas.

Regra de ouro da skill (o brief manda): continuam valendo as decisões que você já tomou. São elas o estilo Coco Bambu na estrutura, com identidade própria, o header e o rodapé escuros, o logo, Young Serif + Instrument Sans e o vermelho tomate. A skill só governa o que ficou livre.

---

## Passo 1. O assunto

- **O que é:** pizzaria napolitana de família em Brasília, com três casas (Vicente Pires, Asa Sul e SIG) e delivery próprio.
- **Quem usa e quando:** alguém em casa, por volta das 19h, no celular e com fome. Muitas vezes acabou de abrir o iFood e chegou pelo Instagram ou pelo Google. Precisa decidir rápido o que pedir, quanto custa, se entrega no endereço e em quanto tempo. Uma segunda pessoa, menos frequente, está organizando o jantar de um grupo.
- **A ação principal:** **pedir pizza pelo site**, com entrega ou retirada. O pedido entra pelo `criar_pedido` (Supabase) e a função `saipos-enviar` manda para o PDV da Saipos. Reservar, evento e curso são ações secundárias.
- **Material real disponível:**
  - logo;
  - cardápio com fotos, preços e tamanhos (vem do banco, com os códigos da Saipos);
  - endereços, horário (todos os dias, das 18:00 às 23:30), tempos de entrega e retirada e taxa de entrega (vêm do banco);
  - WhatsApp por casa e links da TagMe;
  - 4 fotos de marca: `hero-pizza`, `pizza-forno`, `pizza-calabresa` e `chef`;
  - história, família, Pacote e Vivência, do texto da gestão;
  - 3 matérias de imprensa com link;
  - notas do TripAdvisor citadas no texto da gestão.

## Passo 2. O mundo da pizzaria

**Domínio:** forno a lenha, disco aberto à mão, cornicione com as manchinhas do forno, pá de forno, farinha Caputo, tomate San Marzano, manjericão, bancada de massa, longa fermentação, caixa de pizza, comanda, louça herdada da avó e cristaleira da família.

**Cores do mundo:**

| nome | hex | de onde vem |
|---|---|---|
| carvão | `#171717` | boca do forno, header e rodapé atuais |
| farinha | `#FBF9F6` | bancada enfarinhada, fundo atual |
| tomate | `#C8321F` | San Marzano, acento atual |
| manjericão | `#2F6B3F` | folha de manjericão |
| brasa | `#E07A2E` | lenha acesa |
| cornicione | `#8A5A32` | borda tostada |

**Assinatura proposta: o "forno aceso".** É um indicador ao vivo, ligado ao `status_loja` que já existe, que responde à pergunta de quem está com fome: dá para pedir agora? Com as casas abertas aparece "Forno aceso até 23:30", com um ponto de brasa. Fora do horário, "Forno acende às 18:00 · agende o seu pedido". Ele aparece em 5 lugares:
1. no topo da home, junto do botão;
2. no header do delivery, no lugar do "Fechado" de hoje;
3. em cada casa da lista;
4. na página de cada casa;
5. na sacola, ao lado do horário de entrega.

Só uma pizzaria com forno e horário de funcionamento usaria isso, e o dado já é real.

**Defaults a rejeitar:**
1. **Carrossel de 4 banners na home**, cada um com dois botões. A troca é uma foto, uma frase com categoria e lugar, o forno aceso e um botão: Pedir pizza.
2. **A grade "Tudo da Sesconetto's"** com 8 cards iguais no fim de toda página, mais as faixas de cards idênticos (Experiências, Pedir aqui vale mais). A troca: a navegação fica no Menu, e cada página termina com o próximo passo daquele assunto (em eventos, o orçamento; na casa, "pedir desta casa").
3. **Rótulo em caixa alta espaçada em cima de cada título**, como "PIZZARIA NAPOLITANA · BRASÍLIA", "PACOTE SESCONETTO'S" e "NA PANDEMIA". A troca: o título diz tudo sozinho em caixa de frase. A informação de apoio vai para uma linha comum abaixo do título.

Teste sem o nome: "forno aceso até 23:30", "Pedir pizza", "Bambina 4 fatias, Grande 8 fatias", "Retirar no SIG". Dá para adivinhar o que é.

## Passo 3. Plano de tokens

### Cor (60/30/10)

| token | hex | função |
|---|---|---|
| `--farinha` (hoje `--papel`) | `#FBF9F6` | fundo, cerca de 60% |
| `--mozzarella` (hoje `--branco`) | `#FFFFFF` | superfície de card, sheet e campo |
| `--carvao` (hoje `--forno`) | `#171717` | header, rodapé e hero com foto, cerca de 30% junto com as fotos |
| `--tinta` / `--tinta-2` | `#1A1A1A` / `#5F5B57` | texto principal e secundário |
| `--tomate` | `#C8321F` | **só a ação principal** e o preço em destaque, cerca de 10% |
| `--manjericao` | `#2F6B3F` | semântica de aberto e sucesso, junto com o ponto de brasa do forno aceso |

Saem: `--dourado #D9B26F`, `--bege #EFE3CF` e o marrom `#3A1E14` dos blocos da casa. Hoje são três acentos competindo com o tomate (vício "vários acentos").

### Tipo
- **Young Serif 400**, só para títulos (h1 e h2). **Instrument Sans 400/500/600** para todo o resto. São duas famílias com papéis fixos, e o 700 sai.
- Escala 1.25 a partir de 16: 13 · 16 · 20 · 25 · 31 · 39 px. O corpo sobe de 15 para **16 px**, e nada fica abaixo de 13 px (hoje há 6 regras com 11 px).
- Preços com `tabular-nums`. Títulos com `text-wrap: balance`.

### Layout
Conceito: **"Do forno para a mesa"**. Cada tela abre com uma foto real e uma ação. O conteúdo é alinhado à esquerda em container único de 1200 px (12 colunas no desktop, 1 no celular, gutter de 16 a 24 px). Profundidade numa estratégia só: borda fina, com sombra apenas no que é fixo (barra da sacola, sheet).

```
HOME (390)                         HOME (1366)
┌────────────────────┐            ┌──────────────────────────────────────────┐
│ header carvão  ☰   │            │ logo  Restaurantes Cardápio Eventos  [Pedir pizza] Menu │
├────────────────────┤            ├──────────────────────────────────────────┤
│ FOTO pizza          │            │ FOTO pizza (7 col)      │ Pizzaria napolitana│
│ Pizzaria napolitana │            │                          │ em Brasília        │
│ em Brasília         │            │                          │ ● Forno aceso 23:30│
│ ● Forno aceso 23:30 │            │                          │ [Pedir pizza]      │
│ [  Pedir pizza   ]  │            │                          │ Reservar mesa (link)│
│ Reservar mesa (link)│            ├──────────────────────────────────────────┤
├────────────────────┤            │ Mais pedidas: 4 pizzas reais com preço e foto     │
│ Mais pedidas (foto, │            ├──────────────────────────────────────────┤
│ nome, preço)        │            │ Nossas casas: lista com forno aceso, endereço,    │
├────────────────────┤            │ "Pedir desta casa" / "Como chegar"               │
│ Nossas casas        │            ├──────────────────────────────────────────┤
├────────────────────┤            │ A massa (texto + foto chef, assimétrico 5/7)     │
│ A massa / história  │            ├──────────────────────────────────────────┤
├────────────────────┤            │ Grupos: Pacote R$ 120/pessoa → orçamento          │
│ Pacote para grupos  │            ├──────────────────────────────────────────┤
├────────────────────┤            │ Imprensa (3 matérias com link) │ rodapé carvão   │
│ rodapé carvão       │            └──────────────────────────────────────────┘
└────────────────────┘
tabbar: Início · Cardápio · [Sacola] · Pedido · Menu

DELIVERY / CARDÁPIO                CASA (loja.html?l=)
┌────────────────────┐            ┌────────────────────┐
│ header + endereço   │            │ FOTO da fachada*    │
│ ● Forno aceso 23:30 │            │ Sesconetto's SIG    │
│ Entrega 40 a 60 min   │            │ ● Forno aceso 23:30 │
│ chips de categoria  │            │ [Pedir desta casa]  │
│ lista de pizzas     │            │ Reservar · WhatsApp │
│ (foto, nome, preço) │            │ endereço, horário   │
│ barra: [Ver sacola] │            │ mapa  · Pacote      │
└────────────────────┘            └────────────────────┘
* depende da foto da fachada (ver material a pedir)
```

### Princípios
1. Toda tela responde "dá para pedir agora?": forno aceso ou apagado, horário e o botão Pedir pizza.
2. A foto real carrega o apetite, e a interface fica quieta: um acento, sem rótulos decorativos e sem cards iguais em série.
3. A ousadia vai num lugar só, o forno aceso. O resto fica sóbrio (conselho de Chanel).

### Revisão do próprio plano contra a seção 3
- Pensei em "um selo de forno animado com chamas". **Troquei** por um ponto de brasa parado com texto, porque animação decorativa é default e atrapalha quem tem pressa.
- Pensei em manter o dourado só nos títulos do hero. **Troquei** por branco puro: dourado sobre escuro é o par "luxo" de todo restaurante e criava um segundo acento.
- O header escuro com acento vermelho chega perto do vício "fundo quase preto + vermelhão". **Mantive porque você pediu o estilo Coco Bambu.** A diferença fica no carvão restrito a header, rodapé e hero com foto, com o corpo claro.

---

## Seção 3. O site atual contra a lista de vícios

| vício | onde está hoje (medido) | o que muda |
|---|---|---|
| Vários acentos competindo | tomate + dourado `#D9B26F` + bege `#EFE3CF` + marrom `#3A1E14` | só tomate; manjericão como semântica |
| Fundo quase preto + vermelhão | header e rodapé `#171717` com botão `#C8321F` | mantém pelo brief, restrito a header, rodapé e hero |
| Eyebrow em caixa alta | 5 na home, mais Pacote, Vivência, linha do tempo, imprensa, menu ("PEÇA OU VENHA"), "MENU", "DELIVERY", "PÁGINA INICIAL" | todos saem ou viram texto comum em caixa de frase |
| Ponto do meio em metadados | 36 linhas com " · " (endereços, horários, "cashback · cupons · gift card", "Fechado agora · abre às 18:00") | vírgula, quebra de linha ou dois-pontos |
| "→" colado em botão | "Montar meu evento →" e outros com `seta-dir` | sem seta; o verbo basta |
| Kit SaaS: cards idênticos | grade de 8 cards em todas as páginas institucionais, Experiências (4), "Pedir aqui vale mais" (3), benefícios (4) | some a grade; conteúdo em blocos de formatos diferentes |
| Layout monótono | mesmo raio, gap e densidade em toda seção | ritmo desigual: lista de casas densa, massa e história arejadas |
| Hero com dois CTAs e carrossel | 4 slides, cada um com 2 botões; autoplay de 7 s | uma foto, um botão; carrossel sai |
| Pergunta como título | "Como vai ser hoje?", "Grupo grande ou comemoração?", "Prefere em casa?", "Já sabe a data?" | títulos afirmativos ("Entrega ou retirada", "Grupos de 15 pessoas ou mais") |
| Exclamação | "Vale a pena esperar!" (delivery) | ponto final |
| Título-slogan sem categoria | delivery: "O forno acende às 18:00. Agende a sua pizza."; home tem 11 palavras | "Pizzaria napolitana em Brasília" / "Delivery de pizza napolitana" |
| Botões genéricos | "Ver mais", "Ver tudo", "Ver todos", "Conhecer a casa" | verbo + o que recebe: "Ver o cardápio completo", "Ver a casa do SIG" |
| Peso 700 | 33 regras | 600 no máximo |
| Texto pequeno | 6 regras com 11 px; corpo 15 px | piso de 13 px, corpo de 16 px |
| Números sem tabular | só 1 regra com `tabular-nums` | todo preço e total |
| Travessão | **nenhum no texto do site público** (medido nas 20 páginas renderizadas); 1 no código (o total vazio do gift card mostra "R$" seguido de travessão); vários no painel interno (`admin/`) | trocar o do gift card e, se quiser, os do painel |

O que já está de acordo e fica: uma família de ícones SVG, todas as imagens com alt, h1 único, foco visível, campos com label e 16 px, nenhum `user-scalable=no` e `prefers-reduced-motion` respeitado.

---

## Conteúdo: o que é real e o que precisa de confirmação

Fica, porque é real:
- cardápio, preços e tamanhos, que vêm do banco;
- endereços, horário, tempos e taxa de entrega;
- WhatsApp por casa e links da TagMe;
- matérias de imprensa com link;
- texto da história, da família, do Pacote e da Vivência (da gestão).

Está no site sem fonte confirmada, e o plano tira ou pede confirmação:
- "Respondemos em até 1 dia útil" (eventos e empresas);
- "Confirmação na hora" (reservas);
- "Pagamento: cartão de crédito, débito e Pix" (página da casa);
- "Estacionamento na rua" (Vicente Pires);
- notas 4,9 e 4,7 do TripAdvisor: estão no texto da gestão, mas convém confirmar se continuam assim hoje;
- "Mais de 30 sabores" (história).

## Material a pedir para o cliente

1. Foto da fachada de cada casa (3).
2. Fotos do salão de cada casa (3 a 6 por casa), para a página da casa e de eventos.
3. Foto da equipe ou da família no salão, com autorização.
4. Fotos da Vivência (alunos no forno), com autorização.
5. Avaliações reais com autorização de uso, para substituir as notas do TripAdvisor ou somar a elas.
6. Confirmação das 6 frases acima.
7. O texto certo da massa (24 h ou até 48 h), corrigido no painel.
8. Formas de pagamento aceitas no delivery e no salão.
9. Preço e datas da Vivência.

## Integração Saipos: o que não será tocado

- `js/api.js` (`criar_pedido`, `calcular_entrega`, `validar_cupom`), a estrutura da sacola (`js/cart.js`) e o montador do payload em `js/pages/checkout.js` e `js/pages/produto.js`;
- slugs e códigos de produto, tamanhos e opções;
- `supabase/functions/saipos-enviar`, `saipos-webhook` e as migrações.

As mudanças são de HTML, CSS e texto. Depois de cada etapa, a verificação monta um pedido de teste até a tela de revisão e confere que o payload enviado ao `criar_pedido` é idêntico ao de antes. O pedido não é finalizado, para nada cair de verdade no PDV.

## Ordem de execução proposta (depois do seu ok)

1. Tokens: tirar dourado, bege e marrom; corpo de 16 px; peso máximo 600; piso de 13 px; `tabular-nums`.
2. Home: hero único com Pedir pizza e forno aceso; remover o carrossel e as grades de cards; títulos sem pergunta.
3. Assinatura "forno aceso" nos 5 lugares.
4. Limpeza de eyebrows, pontos do meio, setas e botões genéricos no site todo.
5. Páginas institucionais sem a grade de 8 cards, cada uma com o seu próximo passo.
6. Remoção ou marcação das frases sem fonte.
7. Verificação em 390, 768, 1024 e 1440 com screenshots, e conferência do payload da Saipos.


## Status da execução (19/12/2026)

Aplicado: tokens (sem dourado, bege e marrom; corpo 16 px; peso máximo 600; piso de 13 px; tabular-nums), home de uma ação (hero único com Pedir pizza), forno aceso nos 5 lugares (home, header do delivery, cada casa, página da casa, checkout), página da casa com um botão principal, a grade "Tudo da Sesconetto's" trocada pelo próximo passo de cada página, caixa alta, setas, " · " de vitrine, títulos em pergunta e promessas sem fonte retirados. Nomes do cardápio com travessão aparecem com vírgula, só na exibição.

Conferido: payload do criar_pedido idêntico ao de antes (retirada, Pix, Grande Napolitana); 20 páginas sem erro de console, sem HTTP 4xx/5xx e sem rolagem lateral em 1366 e iPhone 13; capturas em 390, 768, 1024 e 1440 da home; texto renderizado sem travessão.
