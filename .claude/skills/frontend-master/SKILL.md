---
name: frontend-master
description: Skill única de front-end e design de sites. Use sempre que for criar, redesenhar, ajustar, revisar ou auditar qualquer interface web, em qualquer stack (HTML/CSS, Tailwind, React, Next.js, Vue, Svelte, Astro, shadcn/ui). Cobre landing pages, sites institucionais, páginas de campanha, e-commerce, dashboards, painéis admin e SaaS. Define direção visual própria para cada cliente, tipografia, cor, layout, hierarquia, estados, movimento, copy, acessibilidade (WCAG 2.2), performance (Core Web Vitals e React/Next.js) e prontidão para mídia paga (UTM, GTM, dataLayer). Também use quando o usuário disser que a página parece genérica, "cara de template" ou "feita por IA", ou pedir uma revisão de UI antes de publicar.
---

# Frontend Master

Uma skill que junta e reconcilia as melhores práticas de: frontend-design (Anthropic), taste-skill (Leonxlnx), interface-design (Dammyjay93), ui-ux-pro-max (nextlevelbuilder), Web Interface Guidelines e React Best Practices (Vercel), web-artifacts-builder e webapp-testing (Anthropic). Créditos e licenças em `LICENSES.md`.

O objetivo é um só: entregar a interface que um bom estúdio entregaria para ESTE cliente. Clara sobre o que vende, feita para o assunto dela, acessível, rápida e sem os vícios que denunciam página gerada por IA.

## 0. Roteamento: o que ler antes de começar

Identifique o tipo de trabalho e leia a referência correspondente inteira antes de escrever código.

| Trabalho | Leia |
|---|---|
| Landing page, site institucional, página de campanha, e-commerce, site de negócio local | `references/sites-e-landing.md` + `references/copy.md` |
| Dashboard, painel admin, SaaS, ferramenta, tela de configurações, tabelas e dados | `references/interface-de-produto.md` |
| Qualquer coisa com animação, hover, transição | `references/movimento.md` |
| Revisão, auditoria, "revisa minha UI", checagem antes de publicar | `references/auditoria.md` |
| Código React ou Next.js (escrever ou revisar) | `references/react-performance.md` e o arquivo da regra em `references/react-rules/` |
| Página que vai receber tráfego pago | `references/midia-e-tracking.md` |
| Precisa de paleta, par de fontes ou estilo por tipo de produto | ferramenta de busca em `tools/uiux/` (seção 7) |

As regras deste arquivo valem para todos os tipos. As referências detalham.

## 1. Regra de ouro: o brief manda

Se o cliente definiu marca, cores, fontes, estilo ou estrutura, siga exatamente, mesmo que contrarie alguma regra daqui. As regras desta skill governam só o que o brief deixou livre. Se o projeto já tem design system, componentes ou tokens, use o que existe antes de criar qualquer coisa nova.

## 2. Processo obrigatório

### Passo 1. Entender o assunto

Antes de qualquer decisão visual, escreva em poucas linhas:

- **O que é vendido ou feito**, em palavras simples (categoria primeiro: "clínica odontológica", "app de folha de pagamento").
- **Quem usa e em que situação.** Não "usuários". A pessoa real: onde ela está, o que fez 5 minutos antes, o que precisa resolver.
- **A ação principal**: a transação (Agendar consulta, Comprar, Começar teste grátis, Pedir orçamento). Uma por tela.
- **Material real disponível**: logo, fotos, telas do produto, preços, endereço, horários, depoimentos reais.

Se o brief não deixa claro o assunto, proponha um e confirme com uma pergunta curta. Se dá para assumir com responsabilidade, declare a suposição e siga.

### Passo 2. Explorar o mundo do produto

Produza os quatro itens antes de propor direção:

- **Domínio**: 5 ou mais conceitos, materiais e vocabulário do mundo do cliente. Território, não funcionalidades.
- **Cores do mundo**: 5 ou mais cores que existem naturalmente nesse universo (se o produto fosse um lugar físico, o que você veria?).
- **Assinatura**: um elemento visual, estrutural ou de interação que só faria sentido para ESTE produto.
- **Defaults a rejeitar**: 3 escolhas óbvias para esse tipo de página, com a alternativa de cada uma.

Teste: leia a proposta sem o nome do produto. Dá para adivinhar para que serve? Se não, explore mais.

### Passo 3. Plano de design (antes do código)

Monte um plano compacto de tokens:

- **Cor**: 4 a 6 valores hex com nome e função (fundo, superfície, texto, texto secundário, acento, semânticas). Proporção aproximada 60/30/10: fundo neutro dominante, tom secundário, cerca de 10% de acento.
- **Tipo**: uma família, ou duas claramente distintas (display + texto) com papéis fixos. Nunca três.
- **Layout**: conceito em uma frase e um wireframe ASCII por seção ou tela. Alinhamento definido (padrão: alinhado à esquerda).
- **Princípios**: 2 ou 3 frases do que torna esta página única.

Depois revise o plano contra a lista de vícios da seção 3. Se alguma parte é o que você faria para qualquer página parecida, troque, e diga o que trocou e por quê. Só então escreva código.

Para interfaces de produto, antes de cada componente declare: intenção, ponto focal, paleta, profundidade, superfícies, tipografia e espaçamento, cada um com o PORQUÊ. Se não souber explicar o porquê, você está no default.

### Passo 4. Construir

- Use o que existe: HTML nativo primeiro (`<button>`, `<a>`, `<dialog>`, `<details>`, inputs com `type` certo); para controles complexos (select, combobox, dialog, popover, tabs, date picker) use um primitivo acessível já confiável (Radix, React Aria, Headless UI, shadcn/ui). Implementar do zero só em último caso, e aí com teclado, foco, ARIA e clique fora completos.
- Tokens semânticos, nunca valores soltos (`bg-card text-muted-foreground`, não `bg-white text-gray-500`). Estilo repetido duas vezes vira componente.
- Cuidado com especificidade de CSS: classes de seção e de componente que se anulam (padding e margin entre seções) são o bug mais comum.
- Escreva com conteúdo real do cliente. Sem lorem ipsum, sem colchetes, sem "seu texto aqui", sem link para `#`.

### Passo 5. Verificar com os olhos

Interface não trivial exige verificação visual. Rode `node scripts/check.mjs <arquivo-ou-url>` (seção 8): tira screenshots em 1440, 1024, 768 e 390 de largura e aponta problemas objetivos. Abra as imagens e confira: hierarquia, sobreposição, corte, espaço morto, texto ilegível, imagem que não carregou, rolagem lateral. Corrija e verifique de novo antes de entregar.

### Passo 6. Autocrítica final

- **Teste da troca**: trocando sua fonte pela de sempre e seu layout por um template padrão, algo muda? Onde não mudaria, você usou default.
- **Teste do olhar desfocado**: apertando os olhos, a hierarquia continua clara e nada grita?
- **Teste da assinatura**: aponte 5 lugares concretos onde a assinatura aparece.
- **Teste dos tokens**: lendo os nomes das variáveis CSS, dá para saber de que produto são?
- **Conselho de Chanel**: antes de sair, tire um acessório. Gaste a ousadia em um lugar só e deixe o resto quieto.

## 3. Vícios que denunciam página feita por IA

Todos são legítimos quando o brief pede. Fora isso, são defaults, não escolhas:

**Paletas**
- Fundo creme quente (perto de #F4F1EA) + serifa de alto contraste + acento terracota (perto de #D97757).
- Fundo quase preto com um único acento verde-ácido ou vermelhão.
- Violeta, lavanda ou gradiente roxo como acento, fundo ou efeito.
- Gradientes como decoração. Cor deve significar algo (status, ação, identidade).
- Vários acentos competindo. Um acento bem usado vence cinco.

**Estrutura**
- Kit SaaS: conteúdo picado em cards idênticos, o mesmo border-radius em tudo, a mesma sombra cinza `rgba(0,0,0,.1)` embaixo de cada um.
- Tudo centralizado. Hero de "número grande + rótulo pequeno + estatísticas + gradiente" por reflexo.
- Marcadores numerados (01 / 02 / 03) em conteúdo que não é sequência.
- Layout de jornal com filetes finos, radius zero e colunas densas sem motivo.
- Mesmo tamanho de card, mesmo gap e mesma densidade em todo lugar (layout monótono).

**Tipografia e texto**
- Destacar uma única palavra do título em itálico, negrito ou outra cor.
- Rótulo em CAIXA ALTA espaçada em cima de todo título ("eyebrow").
- Metadados com ponto do meio ("A · B · C"), travessão espaçado, "→" colado em todo botão.
- Fonte monoespaçada para rótulos pequenos sem motivo.
- Inter, Roboto, Open Sans, Lato, Montserrat, Poppins, Space Grotesk ou Plus Jakarta Sans como escolha de display por reflexo. (Em interface de produto que já usa uma delas, mantenha.)

**Movimento**
- Fade-and-slide-up em cada seção ao rolar. Hover em cada card que não é clicável. Efeitos espalhados em vez de um momento orquestrado.

## 4. Fundamentos (valem para tudo)

### Tipografia
- Escolha deliberada, ligada ao assunto. Carregue de Google Fonts ou self-host com `font-display: swap`; no máximo 4 arquivos de fonte; pré-carregue só os críticos.
- Escala por razão, não por feeling: cerca de 1.2 para UI densa, 1.25 para a maioria das interfaces, 1.333 para páginas expressivas. Arredonde para pixels inteiros.
- Hierarquia com três alavancas juntas: tamanho, peso e cor/opacidade. Peso e cor fazem mais que tamanho.
- Corpo: 16px no mínimo (no celular evita zoom automático do iOS), entrelinha 1.5 a 1.7. Serifa pede um pouco mais de entrelinha.
- Linha de texto entre 45 e 75 caracteres (alvo cerca de 65). No celular, 35 a 60.
- Títulos grandes com tracking levemente negativo; `text-wrap: balance` em títulos, `text-wrap: pretty` em parágrafos.
- Pesos: 400 a 500 no texto, 500 a 600 para ênfase em UI. Evite 800 e 900 salvo direção explícita. Nada abaixo de 12px (13px é o piso confortável).
- Números que mudam (preços, contadores, tabelas, timers): `font-variant-numeric: tabular-nums`.
- Caixa de frase (sentence case) em títulos e botões, que é a norma em português. Nada de Title Case nem CAIXA ALTA em rótulos.
- Use `…` e não `...`; aspas curvas “ ”; espaço inseparável entre número e unidade (`10&nbsp;MB`, `R$&nbsp;49,90`).

### Cor
- Toda cor vem de um conjunto pequeno de primitivos: fundo, superfície, texto (4 níveis: primário, secundário, terciário, desabilitado), borda, marca, semânticas (sucesso, alerta, erro).
- Contraste: texto normal 4,5:1; texto grande (24px ou 18,66px bold) e elementos não textuais (ícones com significado, bordas de controle, anel de foco) 3:1.
- Cor nunca é o único indicador (erro tem ícone ou texto também).
- Modo escuro não é inversão: superfícies sobem poucos pontos de luminosidade por nível, semânticas levemente dessaturadas, sombras fracas (use borda), e `color-scheme: dark` no `<html>`. Teste o contraste dos dois temas separadamente.
- `<meta name="theme-color">` combinando com o fundo.

### Layout e espaço
- Base de espaçamento de 4 ou 8px, só múltiplos. Escalas por contexto: micro (ícone), componente, seção, área.
- Densidade é decisão: escolha os valores (ex.: painel apertado 12 a 16px; página de marca arejada 24px ou mais) e mantenha.
- Ritmo desigual de propósito: agrupe o que é relacionado, dê ar de verdade entre grupos.
- Uma largura de container para header, seções e footer (ex.: `width: min(100% - 2*var(--gutter), 1280px)`), bordas esquerda e direita iguais da página inteira. Grid de 12 colunas no desktop, 1 coluna no celular (gutter 16 a 24px).
- Todo bloco começa numa coluna e termina numa coluna. Nada vazando para um só lado, nada escalonado sem motivo, zero rolagem horizontal em qualquer largura.
- Breakpoints sistemáticos: 390, 768, 1024, 1440. Mobile-first. `min-h-dvh`/`svh` em vez de `100vh` no celular.
- Escala de z-index definida (0, 10, 20, 40, 100, 1000).
- Raio em escala (pequeno para inputs e botões, médio para cards, grande para modais). Raio aninhado: externo = interno + padding.
- Profundidade: escolha UMA estratégia e mantenha (só bordas, sombras sutis, sombras em camadas ou troca de tom de superfície).

### Hierarquia
- Uma tela, um ponto focal. Nomeie o elemento principal antes de construir e faça ele vencer por tamanho, contraste, posição ou espaço ao redor.
- Um CTA primário por tela; ações secundárias visivelmente subordinadas.
- Estrutura (bordas, numeração, divisores, rótulos) carrega informação, não decora. Prefira espaço e mudança de tom antes de linhas.

### Estados (não são opcionais)
- Todo elemento interativo: padrão, hover, ativo/pressionado, foco visível, desabilitado.
- Todo dado: carregando (skeleton para mais de 1s), vazio (com convite à ação), erro (com causa e como resolver).
- Foco: `:focus-visible` com anel de 2px no acento e offset; nunca `outline: none` sem substituto. Elementos fixos (header, banner) não podem cobrir o elemento focado.
- Alvos de toque: 44×44px recomendados (mínimo WCAG 2.2 AA na web: 24×24px). Amplie com pseudo-elemento se o visual for menor; 8px entre alvos.

### Imagens e ícones
- Fotografia real do cliente sempre que existir. Banco de imagem nunca é apresentado como se fosse o produto, a equipe ou o local do cliente.
- Toda `<img>` com `width` e `height` (ou `aspect-ratio`), `alt` descritivo (ou `alt=""` se decorativa), AVIF/WebP via `srcset` até 2x a largura exibida, `loading="lazy"` abaixo da dobra, imagem do hero com `fetchpriority="high"` e sem lazy.
- Ícones SVG de uma família só (Lucide, Phosphor, Heroicons), um traço só, tamanhos em token. Nunca emoji como ícone estrutural. Logos reais de terceiros nas cores e proporções oficiais, nunca redesenhados.
- Ícone decorativo ao lado de texto: `aria-hidden="true"`. Botão só com ícone: `aria-label`.

## 5. Copy (resumo; detalhes em `references/copy.md`)

- O título principal diz a categoria e, para marca desconhecida, para quem ou onde. Em 2 a 8 palavras. Nunca enigma, slogan ou clima.
- A primeira tela tem um fato concreto: número, preço, prazo, local ou data.
- Botões: verbo + o que a pessoa recebe ("Agendar avaliação", "Ver planos", "Baixar o guia"). Proibido: "Saiba mais", "Clique aqui", "Descubra", "Explore", "Enviar" genérico.
- A ação mantém o mesmo nome no fluxo inteiro (botão "Publicar" gera aviso "Publicado").
- Erro diz o que aconteceu e como resolver, sem pedir desculpa e sem ser vago. Estado vazio é convite à ação.
- Nada inventado: sem depoimentos, avaliações, números de clientes, logos de clientes, prêmios ou estatísticas que o brief não forneceu. Sem prova real, use fatos simples ou nada.
- Proibido o "ad-speak": revolucionário, inovador, de ponta, solução completa, potencialize, alavanque, eleve, transforme, sem complicação, próximo nível, "onde X encontra Y". Sem exclamação, sem pergunta como título de seção.
- Nunca use o caractere travessão (U+2014) em textos de interface. Use vírgula, dois-pontos, ponto ou parênteses.

## 6. Acessibilidade e performance (mínimos inegociáveis)

- HTML semântico antes de ARIA. Títulos em ordem (h1 a h6 sem pular), um h1 por página, link "pular para o conteúdo".
- Formulários: `<label>` visível em todo campo (placeholder não é label), `autocomplete` e `name` corretos, `type`/`inputmode` certos, nunca bloquear colar, erro ao lado do campo ligado por `aria-describedby`, foco no primeiro erro (ou no resumo de erros) ao enviar, `aria-live="polite"` em mensagens assíncronas.
- `prefers-reduced-motion` respeitado sempre. Zoom nunca desabilitado (`user-scalable=no` é proibido).
- Core Web Vitals no limite "bom": LCP até 2,5s, INP até 200ms, CLS até 0,1. Reserve espaço para imagens, fontes e conteúdo assíncrono.
- Orçamento de página de marketing: imagens somadas abaixo de cerca de 1,2 MB, maior imagem abaixo de cerca de 350 KB, JS abaixo de cerca de 450 KB, no máximo 2 famílias de fonte. (Limites de referência da taste-skill; ajuste ao projeto.)
- Scripts de terceiros (pixels, chat, analytics) com `async`/`defer` ou depois da hidratação. Ver `references/midia-e-tracking.md`.
- Formatos locais com `Intl`: `new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'})` e `Intl.DateTimeFormat('pt-BR')`. Nunca formato de data ou moeda fixo no código.

## 7. Ferramenta de busca de design (opcional)

`tools/uiux/` traz a base pesquisável da ui-ux-pro-max (MIT): estilos, paletas por tipo de produto, pares de fontes, regras de UX, presets de animação GSAP, tipos de gráfico e guias por stack. Requer Python 3, sem dependências externas.

```bash
python3 <skill>/tools/uiux/scripts/search.py "<tipo de produto> <setor> <palavras-chave>" --design-system -p "Nome do projeto"
python3 <skill>/tools/uiux/scripts/search.py "<2 a 5 termos>" --domain <product|style|color|typography|google-fonts|ux|landing|icons|gsap|chart|react|web>
python3 <skill>/tools/uiux/scripts/search.py "<termos>" --stack <react|nextjs|vue|svelte|astro|html-tailwind|shadcn|...>
```

Opções úteis de `--design-system`: `--variance 1-10` (centrado a ousado), `--motion 1-10`, `--density 1-10`, `--persist --output-dir <raiz-do-projeto>` (salva `design-system/<projeto>/MASTER.md`; nunca use `--force` sem autorização).

Use a busca como ponto de partida, nunca como verdade: o resultado ainda passa pelo Passo 2 e pela lista de vícios. Busca sem resultado: tente uma vez com termos mais estreitos; se falhar de novo, diga que não houve correspondência e use os fundamentos desta skill.

## 8. Verificação automática

`scripts/check.mjs` usa Playwright (Node) para abrir a página, tirar screenshots e reportar problemas objetivos:

```bash
node <skill>/scripts/check.mjs index.html --out shots
node <skill>/scripts/check.mjs http://localhost:3000 --widths 1440,1024,768,390 --out shots
```

Ele aponta: rolagem horizontal, imagens sem dimensão ou sem `alt`, botões e links sem nome acessível, alvos de toque pequenos no celular, campos sem label, texto abaixo de 12px, `outline: none` sem substituto, `user-scalable=no`, ordem de títulos quebrada, links para `#`, `transition: all`, erros de console e requisições quebradas. O script não substitui olhar as imagens.

Se o navegador não estiver disponível no ambiente, diga isso no relatório em vez de afirmar que a página foi verificada.

## 9. Entrega

Ao terminar, relate em poucas linhas:
- Direção escolhida (paleta, fontes, assinatura) e os defaults rejeitados.
- O que foi verificado (larguras, resultado do `check.mjs`) e o que não foi possível verificar.
- Tudo que foi assumido (preços, horários, textos) e o material que o cliente precisa enviar (fotos, logos, depoimentos reais).

Em projetos contínuos, ofereça salvar as decisões em `.design/system.md` (direção, tokens, escala tipográfica, estratégia de profundidade, base de espaçamento, padrões de componentes com medidas). Se esse arquivo existir, leia antes de qualquer trabalho e respeite.

## 10. Conflitos entre as skills de origem (e como foram resolvidos)

| Tema | Divergência | Regra adotada |
|---|---|---|
| Caixa dos títulos | Vercel pede Title Case; Anthropic e taste pedem caixa de frase | Caixa de frase (norma do português) |
| Hover | Anthropic critica hover em todo card; taste exige hover | Hover só no que é clicável. Card sem link não reage |
| Animação de entrada | ui-ux-pro-max e interface-design sugerem stagger; Anthropic e taste proíbem reveal no scroll | Nada anima por rolagem em páginas de marketing. Stagger de 30 a 50ms só para itens que aparecem em resposta a uma ação |
| Fontes proibidas | taste bane Inter e afins; outras são neutras | Evitar como display por reflexo; manter se o projeto ou a marca já usa |
| Uma seção por tela | taste exige 100svh exato por seção | Diretriz para landing pages (uma ideia por tela, sem vizinho aparecendo), não altura forçada que quebre conteúdo |
| Peso máximo | taste proíbe 700; interface-design usa 600 | 400 a 600 como padrão; 700 ou mais só com direção explícita |
| Curva de animação | cada skill sugere uma | `cubic-bezier(.2,.8,.2,1)` para UI; ver `references/movimento.md` |
