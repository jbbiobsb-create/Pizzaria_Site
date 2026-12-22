# DESIGN.md · Versão 07 "Jantar" (Sesconetto's Pizzeria)

Direção: uma noite na pizzaria. Salão com luz baixa, a boca do forno como única luz forte,
elegância de restaurante. Escuro quente (café e vinho), nunca preto chapado; a luz vem da brasa.
Feito com a skill web-design-system. O UXKIN (biblioteca de sites reais) pede login e não estava
conectado: esta direção NÃO foi comparada com sites reais; vem do brief, da marca e das regras da skill.

Motivo do fio condutor: a página segue o relógio da casa (18h às 23h30). Cada seção é um momento
da noite. Motivo de forma: o arco da boca do forno (retratos, fotos de fachada, mapa).

## Cor (tokens em :root, os nomes são usados no código)
| token | valor | papel |
|---|---|---|
| --noite | #15100E | fundo da página (café quase preto, quente) |
| --noite-2 | #1D1613 | fundo de seção alternada |
| --vela | #241B17 | superfície de cartão |
| --vela-2 | #2E231E | cartão elevado, hover |
| --linha | rgba(242,233,220,.10) | bordas finas e divisórias |
| --creme | #F2E9DC | texto principal (15.7:1 no fundo) |
| --creme-2 | #B8AA98 | texto secundário (8.3:1) |
| --creme-3 | #8E8072 | legendas pequenas (4.9:1) |
| --brasa | #E8A35E | PRIMÁRIA: botão Reservar, links, números de hora (texto escuro em cima 8.6:1) |
| --brasa-forte | #F3B877 | hover da primária |
| --tomate | #EE6A4F | ACENTO único: marcas [CONFIRMAR], pontinhos, detalhes (6.1:1) |
| --vinho | #3A1A14 | fundo do convite de eventos |
| --manjericao | #8FB38E | sucesso / "aberto agora" |
Brilho do forno: gradientes radiais de --brasa com 12 a 30% de opacidade, só como luz, nunca como fundo de texto.
Sem modo claro: a versão é escura por proposta.

## Tipografia
- Display: Bodoni Moda (variável, opsz e itálico), /prototipos/v6/fonts/07-bodoni*.woff2. Títulos, nomes de pizza, horas.
- Texto: Jost (variável 300 a 700), /prototipos/v6/fonts/07-jost.woff2. Corpo, botões, rótulos.
- Assinatura: Parisienne (do logo), só em "Família servindo amigos".
- Escala (px, celular / computador): eyebrow 12/13 caixa alta +.18em · corpo 17/18 lh 1.6 · lead 19/22 lh 1.5 ·
  h3 26/32 lh 1.15 · h2 40/72 lh 1.02 · display 54/128 lh .92. Pesos: Jost 400, 500, 600; Bodoni 400 e 500 itálico.
- Linhas de texto até 62ch.

## Espaço
Escala base 8: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 160. Seções: 96 px no celular, 160 px no computador.
Largura de conteúdo 1240 px; texto corrido 620 px. Margem lateral clamp(20px, 5vw, 56px).

## Forma e profundidade
Raios: 12 (campos), 24 (cartões), 999 (pílulas), arco = border-radius 999px 999px 24px 24px (motivo do forno).
Sombras: --sombra-1 0 1px 0 rgba(255,255,255,.04) inset, 0 24px 48px -24px rgba(0,0,0,.6);
--sombra-brasa 0 20px 60px -20px rgba(232,163,94,.45) só no botão primário.

## Componentes
- Botão primário: pílula --brasa, texto #1A120D, 52 px de altura, ícone em círculo aninhado; hover --brasa-forte e sobe 1px; foco anel 2px --creme com 3px de folga.
- Secundário: pílula vazada, borda --linha forte, texto --creme. Discreto: link sublinhado --brasa.
- Navegação: pílula flutuante translúcida (blur 16px, fundo rgba(21,16,14,.62)), logo à esquerda, Reservar à direita; no celular abre painel em tela cheia e fecha ao tocar em qualquer link.
- Cartões: --vela, raio 24, borda --linha, sem sombras pesadas.
- Cardápio: lista de restaurante com pontilhado até o preço (Grande / Bambina); no computador a foto acompanha o item em foco.
- Unidades: seletor em pílulas + mapa em arco com filtro noturno.
- Rodapé: grande "Até as 23h30", contatos e unidades.

## Imagem e ícones
Fotos escurecidas com vinheta e luz quente de um lado. Espaços de foto faltante: arco em --vela com brilho de brasa e
legenda "[FOTO] ..." em itálico. Ícones: traço 1.6 px, SVG inline, linhas arredondadas. Sem emoji.
Movimento: entradas suaves ao rolar (opacidade e 24px), brasa do hero respira devagar; tudo desligado com prefers-reduced-motion.
