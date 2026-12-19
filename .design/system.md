# Design system · Sesconetto's Pizzeria

Decisões tomadas com a skill frontend-master (`.claude/skills/frontend-master/SKILL.md`). Leia este arquivo antes de qualquer mudança visual e respeite o que está aqui. O `DESIGN.md` da raiz guarda o histórico e os detalhes de cada componente. Onde os dois divergirem, vale este arquivo.

Plano e diagnóstico completos: `docs/plano-frontend-master.md`.

## 1. Direção

- **Assunto:** pizzaria napolitana de família em Brasília, com três casas (Vicente Pires, Asa Sul e SIG) e delivery próprio.
- **Ação principal:** pedir pizza pelo site, sem iFood. O pedido cai no SAIPOS.
- **Conceito:** "do forno para a mesa". Cada tela abre com uma foto real e uma ação.
- **Estilo:** o do Coco Bambu, pedido pelo dono. Header, rodapé e hero com foto em carvão; o corpo da página é claro.
- **Assinatura:** o **forno aceso**. É a única ousadia do site; o resto fica sóbrio.

### Regras que não se negociam
1. **Uma ação principal por tela.** Em vermelho tomate só fica o botão principal. O resto vira botão de contorno (`btn-outline`) ou link sublinhado.
2. **Só conteúdo real:**
   - cardápio, preços, endereços, horários e fotos vêm do painel ou do `docs/conteudo-site-sesconettos.md`;
   - item marcado [CONFIRMAR] não vai para o site como fato;
   - nada de depoimento, nota ou número inventado.
3. **Nada de travessão (— ou –) no texto do site.** Use vírgula, dois-pontos ou ponto. Nomes do cardápio com travessão passam por `nomeExibir()` em `js/cards.js`, que só muda a exibição.
4. **Não mexer na integração do pedido:**
   - `js/api.js` e `js/cart.js`;
   - o montador do payload em `js/pages/checkout.js` e os itens em `js/pages/produto.js`;
   - `supabase/` e os slugs e códigos SAIPOS.

   Depois de qualquer mudança no fluxo de compra, compare o payload de `criar_pedido` com o de antes.

### Vícios proibidos (seção 3 da skill)
- carrossel na home;
- grade de cards iguais no fim da página, como o antigo "Tudo da Sesconetto's". O fim de cada página é o próximo passo daquele assunto;
- rótulo em caixa alta espaçada em cima de título;
- " · " como separador em texto de vitrine. Em dado transacional e compacto pode: número do pedido, status, links do rodapé;
- seta "→" em link;
- título em forma de pergunta;
- exclamação;
- link genérico ("Ver mais", "Ver tudo"). O link diz para onde vai: "Ver o cardápio completo", "Ler as avaliações";
- promessa sem fonte, como prazo de resposta, "confirmação na hora" ou "serve 2 a 3";
- animação decorativa e reveal no scroll.

## 2. Assinatura: forno aceso

- **Aberto:** "Forno aceso até 23:30", com ponto de brasa `#E07A2E` e um halo parado.
- **Fechado:**
  - "Forno acende às 18:00", com ponto cinza;
  - "Forno acende amanhã às 18:00" se o horário do dia já passou.
- **Fonte do dado:** `config.aberta` e `config.horario` (`fornoTexto(c)` em `js/ui.js`). `pintarForno(c)` preenche todo `[data-forno]` da página.
- **Marcação:** `<p class="forno-linha" data-forno></p>`. Fica invisível até ser preenchida (`data-forno-pronto`), para nunca mostrar um horário falso.
- **Onde aparece:**
  1. hero da home;
  2. status do header do delivery e faixa de fechado;
  3. cada casa em `lojasHTML`;
  4. página da casa;
  5. checkout, no bloco "quando".
- **O que não fazer:**
  - não anime o ponto (a ideia de chamas foi descartada no plano);
  - não repita a mensagem mais de duas vezes na mesma tela.

## 3. Tokens (em `:root` de `css/style.css`)

### Cor (60/30/10)
| token | hex | uso |
|---|---|---|
| `--papel` | `#FBF9F6` | fundo, cerca de 60% |
| `--branco` | `#FFFFFF` | card, sheet, campo |
| `--papel-2` | `#F3EFE8` | superfície rebaixada |
| `--forno` | `#171717` | header, rodapé, hero com foto (cerca de 30% somado às fotos) |
| `--tinta` / `--tinta-2` | `#1A1A1A` / `#5F5B57` | texto principal e secundário |
| `--tomate` / `--tomate-2` | `#C8321F` / `#A8281A` | só a ação principal, o preço em destaque e links de texto (`--tomate-2`), cerca de 10% |
| `--manjericao` | `#2F7A46` | semântica de sucesso |
| `--brasa` | `#E07A2E` | só o ponto do forno aceso |
| `--linha` / `--linha-2` | `#E8E3DC` / `#D6CFC6` | bordas |

- **Fora do sistema:** dourado, bege e o marrom `#3A1E14`. `--dourado` e `--bege` existem só como alias neutro para o admin e estilos antigos. Não use em tela nova.
- **Contraste mínimo:** 4,5:1 no texto e 3:1 em ícone, borda de campo e foco.

### Tipo
- **Young Serif 400** só em h1 e h2. Não use 700 nem itálico falso.
- **Instrument Sans 400, 500 e 600** para todo o resto.
- **Peso máximo: 600.** O 700 saiu do CSS.
- **Escala alvo:** 13 · 16 · 20 · 25 · 31 · 39, e 56 no hero desktop.
  - Corpo de texto: 16 px, `line-height` 1.55.
  - Piso: 13 px. Nada fica abaixo.
  - Hero: h1 de 39 px no celular e 56 px a partir de 768.
  - Página da casa: h1 de 31 px.
  - Próximo passo: h2 de 25 px, e 31 px a partir de 768.
- **Números:** `font-variant-numeric: tabular-nums` no body (preços e horários alinham).
- **Quebra de linha:** h1 e h2 com `text-wrap: balance`; `p` com `text-wrap: pretty`.
- **Caixa:** de frase em tudo, inclusive botões e títulos.

### Espaço e layout
- **Base de 4 px:** `--e-1` 4 · `--e-2` 8 · `--e-3` 12 · `--e-4` 16 · `--e-5` 20 · `--e-6` 24 · `--e-7` 32 · `--e-8` 40 · `--e-9` 64.
- **Container:** `min(1120px, 100% - 2 × 16px)`. Conteúdo alinhado à esquerda.
- **Seção:** `.secao`, com 32 px verticais.
- **Breakpoints em uso:** 640 · 761/768 · 900 · 1180.
- **Divisões assimétricas no desktop:** 7/5 (página da casa) e 5/7 (bloco da massa).

### Raio, profundidade e movimento
- **Raio:** `--r-md` 12 px em botão e campo; `--r-lg` 16 px em card, foto e mapa; pílula só em chip e tag.
- **Profundidade, uma estratégia só:**
  - borda fina (`--linha`);
  - sombra (`--sombra-2`) apenas no que é fixo ou flutua: barra da sacola, sheet e toast.
- **Movimento:**
  - 120 ms (`--dur-1`) em hover e press; 200 a 320 ms em sheet;
  - curva `cubic-bezier(.2,.8,.2,1)` (`--ease-out`);
  - nada anima por rolagem;
  - respeite `prefers-reduced-motion`.

## 4. Componentes (medidas)

### Botões
| componente | medida | regra |
|---|---|---|
| `.btn` | altura mínima 44, padding 0 20, texto de 15 px em peso 600 | tomate, a ação principal |
| `.btn-lg` | altura mínima 52, padding 0 24, texto de 16 px | CTA da tela; largura mínima de 200 a 220 no hero, na casa e no próximo passo |
| `.btn-sm` | altura mínima 40, texto de 14 px | ação de card |
| `.btn-outline` / `.btn-light` | fundo branco, borda `--linha-2` | ação secundária |

### Links
- `.link-claro`: link sobre foto escura. Branco, sublinhado com offset de 4 px e altura mínima de 44.
- `.casa-outras-acoes a`: links de apoio da casa (Reservar mesa, WhatsApp da casa, Como chegar). Peso 600, sublinhado `--linha-2` e altura mínima de 44.

### Hero da home (`.hero-casa`)
- Foto com degradê para baixo (de 0,05 a 0,94 de carvão), com altura `min(86svh, 700px)`.
- Conteúdo, nesta ordem:
  1. h1;
  2. subtítulo de 16 px (20 px a partir de 768);
  3. forno aceso;
  4. o botão "Pedir pizza" e o link "Reservar mesa";
  5. uma linha de fato com o tempo de entrega, em 13 px.

### Página da casa (`.casa-topo`)
- Foto de 240 px de altura no celular. No desktop, divisão 7/5 com foto de 380 px.
- Ao lado da foto, nesta ordem:
  1. forno aceso;
  2. endereço;
  3. o botão "Pedir pizza";
  4. os links de apoio.

### Fim de página (`.proximo-passo`)
- Borda no topo, depois h2, uma linha `muted` e um botão.
- Em página com formulário, esse botão vai em contorno, para não competir com o envio.

### Outros
- **Card da casa (`.loja-card`):**
  - nome com link para a casa;
  - forno aceso em 13 px;
  - endereço e horário;
  - botões em contorno (Reservar mesa, Como chegar, WhatsApp);
  - no fim, o link "Ver a casa {nome}".
- **Ícones:** SVG de traço (`js/icons.js`) em 16 · 20 · 24 · 32 px. Nada de emoji como ícone.
- **Alvos de toque:** 44 × 44 no mínimo. Foco visível em tomate (`--foco`).

## 5. Texto

- **Português do Brasil, frases curtas, caixa de frase.**
- O botão diz o que acontece: "Pedir pizza", "Reservar mesa", "Pedir orçamento do grupo".
- **Endereço:** rua, número, complemento e bairro separados por vírgula (`enderecoLoja`).
- **Tamanhos reais (seed):**
  - Bambina: 4 fatias, 1 sabor;
  - Média: 6 fatias, até 2 sabores;
  - Grande: 8 fatias, até 2 sabores.

## 6. Verificação antes de publicar

1. **Larguras:** 390, 768, 1024 e 1440, sem rolagem lateral.
2. **Console:** sem erro e sem HTTP 4xx ou 5xx.
3. **Texto renderizado:**
   - sem `—`, `–`, `→`;
   - sem caixa alta espaçada;
   - sem exclamação, salvo nome de produto, como "H2OH!".
4. **Pedido:** payload de `criar_pedido` idêntico ao de referência (ignorando `agendado_para`).
5. **Cache:** subir `VERSAO` em `sw.js` a cada mudança de arquivo estático.
