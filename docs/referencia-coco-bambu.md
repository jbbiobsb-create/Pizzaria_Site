# Referência: site da Coco Bambu (observado em 18/12/2026)

Estudo da estrutura do site cocobambu.com para a Sesconetto's montar algo do mesmo porte, com identidade
própria. **Uso interno.** Copiamos a *estrutura e as funcionalidades*, nunca marca, textos, fotos ou arte deles.
Prints em `referencia-coco-bambu/`.

Páginas lidas: `/home`, `/page` (unidades), `/unidades/cb-aguas-claras`, `/eventos`, `/gift-card`,
`/nossahistoria`, `/blog`, um post do blog, `/contactus`, `evento.cocobambu.com/aguas-claras`,
`app.cocobambu.com` (delivery) e `hub.tagme.com.br` (reserva). Desktop 1366px e iPhone 13.

---

## 1. Mapa do site

```
cocobambu.com
├── /home .................. Home
├── /page .................. Unidades (escolher a loja)
│   └── /unidades/<loja> ... Página de cada unidade  ← o "coração" do site
├── Cardápio ............... externo (TagMe Menu / LiveMenu), um por unidade
├── Reservas ............... externo (TagMe), uma por unidade
├── /eventos ............... Eventos (4 tipos) → landing de orçamento por unidade
│   └── evento.cocobambu.com/<loja>  Landing de orçamento (RD Station)
├── /gift-card ............. Vale-presente (compra, empresas, saldo, FAQ)
├── /nossahistoria ......... Quem somos + linha do tempo
├── /blog .................. Blog (receitas, datas comemorativas, SEO)
│   └── /blog/.../<post>
├── /contactus ............. Fale conosco (formulário) + Trabalhe conosco
├── Delivery ............... app próprio (app.cocobambu.com + App Store/Google Play)
├── Trabalhe conosco ....... externo (Gupy) + recrutamentos específicos
└── Legais ................. Privacidade, Termos, Cookies, Remoção de dados (LGPD), Transparência salarial
```

## 2. Identidade visual deles (para entender o "nível", não para copiar)

- **Header fixo preto** (`#0d0805`): logo à esquerda, separador fino e o nome da página atual em dourado
  e caixa alta espaçada ("PÁGINA INICIAL", "GIFT CARD"). À direita só "MENU" + ícone hambúrguer.
- **Menu**: painel flutuante translúcido no canto direito, itens em caixa alta alinhados à direita e,
  embaixo, **os 2 últimos posts do blog** em cards. Não tem menu horizontal, nem no desktop.
- **Paleta**: preto-café, marrom/vinho (`#46190f`, `#630000`), dourado (`#8f6a2a`, `#d2ab67`, `#f0c778`),
  bege (`#e7d2ae`, `#f8f1e5`) e branco. O gift card foge com uma landing laranja forte.
- **Tipografia**: Roboto no corpo, Manrope/Sora no blog. Banners usam serifa fina elegante (na arte).
- **Fotos**: pratos em close, de cima/45°, em panela de cobre; salões com luz quente. Nada de ícone/emoji.
- **Rodapé preto**: logo, 3 colunas de links, selos App Store / Google Play, copyright, legais.
- **Banner de cookies** fixo embaixo ("Somente essenciais" / "Aceito") e **botão redondo de chat** flutuante.

## 3. Página a página

### 3.1 Home (`01-home.jpg`, `02-menu-aberto.jpg`)
1. **Carrossel de banners em tela cheia** (6 slides, setas e bolinhas): campanhas sazonais
   ("Sua confra é a nossa especialidade", Natal, Réveillon), cada slide leva para reserva ou delivery.
2. **Dois cards grandes lado a lado** com foto escura e texto branco:
   - "Faça sua **Reserva**" → botão "FAÇA SUA RESERVA"
   - "Peça pelo nosso **Delivery**" + print do app → botão "FAÇA SEU PEDIDO"
3. **Localizador**: "Encontre o Coco Bambu mais próximo de você", mapa do Brasil ilustrado + `<select>`
   com as 100+ unidades. Escolher leva para `/unidades/<loja>`.
4. **"Nossos DESTAQUES"**: grade 3×2 de fotos de pratos, sem preço nem texto.
5. Rodapé.

Observação: a home é curta e quase só visual. Tudo que é informação mora na página da unidade.

### 3.2 Página da unidade (`03-pagina-da-unidade.jpg`, `03b-unidade-topo.jpg`)
É a página mais completa. Para uma pizzaria de uma loja só, **é o modelo da nossa home/“sobre”**.
1. Título "Bem-vindo(a) ao Coco Bambu Águas Claras".
2. **Bloco de 4 ações** (foto do salão + 4 quadrados alternando marrom e bege):
   Faça sua reserva · Cardápio da loja · Faça seu evento aqui · Fale com a loja (WhatsApp).
3. **Texto da casa**: capacidade (560 pessoas, 2 andares) e diferenciais em tópicos:
   Gastronomia · **Happy hour** (todo dia 17h–20h) · **Brinquedoteca** (R$ 25/criança) ·
   **Delivery** (apps + app próprio "em condições mais vantajosas e brinde") · **Eventos** (20 a 300 pessoas).
4. **Horário, telefone, e-mail, CNPJ.**
5. **Galeria** 3×2 de fotos do salão.
6. Redes sociais (Facebook, Instagram).
7. **Prêmios e reconhecimento** (selos: TripAdvisor, Veja Comer & Beber, Encontro).
8. **Trabalhe conosco** (banner + botão "Vagas disponíveis").
9. **Fale conosco**: mapa do Google + formulário (nome, telefone, e-mail, assunto, pergunta, aceite LGPD).

### 3.3 Unidades (`/page`)
Só o mapa do Brasil + `<select>` de unidades. (Não se aplica a nós enquanto tivermos uma loja.)

### 3.4 Cardápio
Não fica no site: `qr.cocobambu.com/todos-cardapios` lista as lojas e cada uma abre um cardápio digital
de terceiro (TagMe Menu). É o mesmo link do QR code da mesa.
**Nós já temos cardápio próprio com pedido online, que é melhor que isso.**

### 3.5 Reservas (`10-reserva-tagme-mobile.jpg`)
Hub da TagMe por unidade: "Bem-vindo ao Coco Bambu Águas Claras — Qual serviço deseja utilizar? Reserva"
→ data, horário, nº de pessoas, nome e celular. Confirmação por WhatsApp/SMS.

### 3.6 Eventos (`05-eventos.jpg`, `07-orcamento-evento-mobile.jpg`)
- `/eventos`: 4 blocos alternando foto/texto — **Corporativos, Confraternizações, Aniversários, Casamentos** —
  cada um com um select "Selecione a unidade".
- A unidade leva a uma **landing de orçamento** (RD Station) com menu próprio
  (Início · Salões e Capacidade · Diferenciais · Depoimentos · Quem Somos · Clientes):
  - Hero "Eventos com a qualidade que você e seus convidados merecem" + 4 argumentos
    (capacidade, estrutura de som/projetor, formatos: coquetel, buffet, à inglesa; climatizado).
  - **Formulário**: data do evento, almoço ou jantar, nº de convidados, nome, e-mail, telefone, captcha
    → "Receber Orçamento".
  - Cardápio e adega, **salões com nome e capacidade** (ex.: "Salão Mucuripe — até 45 pessoas"),
    diferenciais (estacionamento, brinquedoteca, gerador), **depoimentos**, prêmios, logos de clientes empresas.

### 3.7 Gift Card (`04-gift-card.jpg`)
- Hero laranja: "Surpreenda com o Gift Card" + foto do cartão + 3 botões:
  **Compre agora · Compre para empresas · Consulte seu saldo**.
- Vídeo do YouTube.
- "Como funciona" em 2 colunas: *para quem presenteia* (login, escolhe modelo, preenche, paga, vai por e-mail)
  e *para quem é presenteado* (cartão virtual, validade 180 dias, apresenta na loja).
- Localizador de unidades, galeria "Conheça nossas delícias".
- **FAQ em acordeão** (15 perguntas: como usar, valor, validade, parcelamento, cancelamento, transferência…).

### 3.8 Nossa História (`06-nossa-historia.jpg`)
- Hero com foto e "QUEM SOMOS".
- "Somos mais de 100 lojas pelo Brasil": texto de origem (fundadores, ano, cidade), especialidade, ambiente,
  com mosaico de fotos das fachadas. "Visite-nos e encante-se!"
- **Linha do tempo vertical** com cards alternando esquerda/direita: ano, título, texto e fotos.

### 3.9 Blog (`09-blog-post-mobile.jpg`)
- Capa: "Receitas, Gastronomia e Dicas", busca, post em destaque + lista com tag "NOVIDADE", título, resumo e data.
- **Pauta 100% SEO de datas e ocasiões**, sempre puxando para a casa: ceia de Natal, réveillon,
  restaurante para aniversário, amigo secreto, confraternização da empresa, aniversário de casamento.
- Post: H1, resumo, "Resumo do cardápio" em tópicos, H2/H3 com **pratos reais do cardápio** e foto,
  dicas (harmonização, mesa posta), CTA final para reservar/pedir, "Confira outros artigos".
- Ritmo: ~1 post por semana. Link para o canal do YouTube.

### 3.10 Contato (`/contactus`)
"Fale conosco — dúvidas, críticas ou sugestões": nome, telefone, e-mail, assunto, unidade, mensagem.
Aviso "para reservas, acesse a página da unidade". Bloco "Trabalhe conosco" com botão.

### 3.11 Delivery (app próprio) (`08-app-delivery-mobile.jpg`)
PWA em app.cocobambu.com e apps nas lojas: "Entrar ou cadastrar", atalhos **Vouchers · Cardápio ·
Gift Card · Reserva · Eventos**, "Restaurantes perto de você" (geolocalização ou ponto de referência),
tab bar **Início · Vouchers · Pedidos · Perfil**. Argumento de venda: pedir pelo app é mais vantajoso
que pelo iFood e vem **brinde** (Cocada ao Forno).

### 3.12 Institucional / legal (rodapé)
Trabalhe conosco (Gupy), Política de privacidade, Termos de uso, Política de cookies, **Remoção de dados (LGPD)**,
Transparência salarial (obrigação de empresa grande; não se aplica a nós).

## 4. O que eles fazem, resumido em funcionalidades

| # | Funcionalidade | Coco Bambu | Sesconetto's hoje |
|---|---|---|---|
| 1 | Banners rotativos de campanha | ✅ carrossel 6 slides | ❌ hero fixo |
| 2 | Cards grandes "Reserva" e "Delivery" | ✅ | 🟡 botões "Entrega / Retirar" |
| 3 | Pedido online próprio | ✅ app + PWA | ✅ site com Supabase (melhor que o deles no site) |
| 4 | Cardápio online | 🟡 externo (TagMe) | ✅ próprio |
| 5 | Reserva de mesa | ✅ TagMe | ❌ |
| 6 | Página de eventos + orçamento | ✅ 4 tipos + landing + formulário | ❌ |
| 7 | Gift card / vale-presente | ✅ compra, empresas, saldo, FAQ | ❌ |
| 8 | Nossa história + linha do tempo | ✅ | 🟡 1 bloco "Nossa massa, nossa história" |
| 9 | Blog com SEO de datas | ✅ semanal | ❌ |
| 10 | Destaques com fotos de pratos | ✅ só fotos | ✅ "Mais pedidas" com preço |
| 11 | Galeria do salão / ambiente | ✅ | ❌ |
| 12 | Diferenciais da casa (happy hour, kids…) | ✅ | 🟡 3 pontos sobre a massa |
| 13 | Prêmios / avaliações | ✅ selos | ❌ |
| 14 | Depoimentos de clientes | ✅ (na landing de eventos) | ❌ |
| 15 | Fale conosco (formulário) | ✅ | 🟡 só WhatsApp |
| 16 | Trabalhe conosco | ✅ | ❌ |
| 17 | Mapa + horário + telefone | ✅ | ✅ |
| 18 | Vouchers / fidelidade | ✅ no app | 🟡 cupons no checkout |
| 19 | Instalar como app (PWA) | ✅ | ❌ |
| 20 | Banner de cookies + políticas LGPD | ✅ | 🟡 (ver sessão de segurança) |
| 21 | Rodapé completo | ✅ | ❌ (sem rodapé na home) |
| 22 | Menu com nome da página e posts do blog | ✅ | 🟡 header simples |
| 23 | Botão de chat flutuante | ✅ | ❌ (dá para ser WhatsApp) |

## 5. Plano para a Sesconetto's (mesma estrutura, nossa cara)

Mantemos nossa identidade: grafite forno, creme da massa, vermelho tomate, amarelo queijo, verde manjericão,
Playfair + Inter, clima de pizzaria napolitana de família. Onde eles usam dourado/luxo, a gente usa
**forno a lenha, farinha, toalha xadrez e mão na massa**.

### Mapa proposto
```
/                    Home (nova estrutura, abaixo)
/cardapio            (já existe) cardápio + pedido
/reservas            Reserva de mesa (formulário próprio no Supabase, ou link TagMe se já usarem)
/eventos             Aniversários, confraternização, corporativo, rodízio/festa em casa → orçamento
/vale-presente       Vale-pizza: comprar, presentear, consultar saldo, FAQ
/nossa-historia      Quem somos + linha do tempo (2022 → hoje)
/blog                Blog + posts (/blog/<slug>)
/contato             Fale conosco + trabalhe conosco
/privacidade, /termos, /cookies   Legais (LGPD)
/pedido              (já existe) acompanhar pedido
/admin               (já existe) + abas: reservas, orçamentos de evento, vale-presente, blog, banners
```

### Home nova (ordem)
1. Header escuro fixo com logo + nome da página + menu (desktop: links visíveis; mobile: hambúrguer
   com os 2 últimos posts, igual eles).
2. **Carrossel de banners** gerenciado pelo painel (campanha do mês, combo, rodízio, Natal…).
3. **3 cards grandes**: Peça delivery · Retire na loja · Reserve sua mesa.
4. Atalhos do cardápio (já existem).
5. **Nossos destaques** (fotos grandes, as mais pedidas, com botão de pedir; mantemos o preço, que vende).
6. **A casa**: foto do salão + diferenciais (forno a lenha, massa 24h, ambiente família, espaço kids se houver,
   happy hour/rodízio se houver) + galeria do salão.
7. **Eventos** (faixa com CTA "Peça um orçamento").
8. **Vale-presente** (faixa com CTA).
9. **Avaliações** (nota do Google/iFood + 3 depoimentos reais).
10. **Do blog** (3 últimos posts).
11. Onde estamos: mapa, horário, telefone, WhatsApp (já existe).
12. **Rodapé completo** + banner de cookies + **botão flutuante do WhatsApp**.

### Funcionalidades novas e como fazer
| Item | Como | Precisa de vocês |
|---|---|---|
| Carrossel de banners | tabela `banners` no Supabase + aba no painel | artes dos banners |
| Reserva de mesa | formulário (data, hora, pessoas, nome, celular, obs.) → tabela `reservas` → aparece no painel e avisa no WhatsApp; ou link TagMe | vocês aceitam reserva? quantas mesas/horários? |
| Eventos + orçamento | página com tipos de evento + formulário (data, almoço/jantar, convidados, contato) → tabela `orcamentos` | tipos de evento, capacidade, se fazem pizza em casa/festa |
| Vale-presente | compra com Pix, código único, saldo consultável, uso no checkout como cupom | valores, validade, se querem vender |
| Nossa história | página estática com linha do tempo | fotos e marcos (abertura 2022, etc.) |
| Blog | tabela `posts` + editor simples no painel + páginas com SEO (title, description, Open Graph) | aprovar pautas; eu posso escrever os primeiros |
| Contato / trabalhe conosco | formulário → tabela `mensagens` | e-mail/WhatsApp que recebe |
| Avaliações / prêmios | bloco estático com nota e depoimentos | prints ou link do Google |
| PWA (instalar como app) | manifest + service worker | ícone |
| Cookies + políticas | banner + 3 páginas | CNPJ e razão social |

### Pautas de blog para começar (no estilo deles, com a nossa cara)
- Pizza na ceia de Natal e no réveillon: como montar uma noite de pizza com a família
- Onde comemorar aniversário em Vicente Pires
- Confraternização da empresa com pizza: quantas pizzas por pessoa?
- O que é pizza napolitana de verdade (massa 24h, forno a lenha, San Marzano)
- Qual vinho combina com cada pizza
- Meio a meio: as melhores combinações do nosso cardápio

### Ordem sugerida
1. Estrutura base: header, menu, rodapé, cookies, WhatsApp flutuante em todas as páginas.
2. Home nova + carrossel.
3. Nossa história, contato, legais.
4. Eventos com orçamento + reservas (geram cliente direto).
5. Blog (3 primeiros posts).
6. Vale-presente.
7. PWA.
