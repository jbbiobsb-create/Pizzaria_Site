# 08 · Pop italiano (DESIGN.md)

Direção: **"Estate italiana"**. Verão na costa italiana: limão de Amalfi, mar de Positano, tomate, pistache e gelato de morango, com acabamento premium (cantos generosos, sombras quentes e macias, tipografia com personalidade). Colorido por **superfícies em tons pastel** e um só vermelho de ação, nunca blocos chapados com borda preta.

Base: skill `web-design-system` (UXKIN pede login e não foi usado; a direção NÃO se baseia em exemplos reais consultados, e sim no projeto, no brief e nas regras da skill) + cores da marca (tomate #C8321F, manjericão #2F6B3F, creme) mantidas como âncora.

## Cor
| token | hex | papel |
|---|---|---|
| `--creme` | #FFF7EA | fundo da página (papel de sorveteria, quente) |
| `--creme-2` | #FCEBD3 | superfícies rebaixadas, trilhos de abas |
| `--branco` | #FFFFFF | cartões que flutuam, menu, prato |
| `--tinta` | #2A1810 | texto principal (15:1 sobre creme) |
| `--tinta-2` | #6B4E3D | texto secundário (7:1 sobre creme) |
| `--pomodoro` | #C8321F | **primária**: botão "Pedir delivery", links, destaques do título. Texto branco 5,1:1 |
| `--pomodoro-2` | #A82614 | hover/pressionado da primária |
| `--limone` | #FFD447 | **acento**: vitrine do hero, selos. Só fundo, nunca texto |
| `--limone-t` | #FFF0B3 | fundo de cartão amarelo |
| `--pistacchio-t` | #DCEFC8 | fundo de cartão verde; texto `--basilico` #2F6B3F |
| `--rosa-t` | #FFDCE1 | fundo de cartão rosa; detalhe `--rosa` #EE7F96 |
| `--cielo-t` | #D5E8F8 | fundo de cartão azul claro |
| `--mare` | #1C4A82 | painel de eventos (texto branco 8,9:1), unidade 105 Sul |

Regra: cada seção tem **um** fundo pastel dominante; o vermelho só aparece em ação e em palavras de destaque. Unidades têm cor própria: SIG = pomodoro, 105 Sul = mare, Vicente Pires = basilico.

## Tipografia
- Display: **Fraunces** variável (OFL), com eixos `SOFT 100` e `WONK 1`: serifa gordinha e simpática, peso 700 a 900. Itálico para palavras de destaque.
- Texto: **Instrument Sans** variável (já no site), 16 a 18 px, 400/500/600.
- Script: **Parisienne** (do logo) só no slogan "Família servindo amigos".
- Escala: 13 / 15 / 17 / 20 / 28 / 40 / 56 / clamp(48→104) px. Linhas 1.0 a 1.1 em títulos, 1.6 em texto, 60 a 70 caracteres.

## Espaço
Base 8: 8, 12, 16, 24, 32, 48, 64, 96, 128. Seção: clamp(88px, 11vw, 144px). Largura máx. 1240 px, margens clamp(18px, 4vw, 40px).

## Forma e profundidade
- Raios: 12 (chips pequenos), 20 (cartão interno), 28 (cartão), 40 (painel/vitrine), 999 (pílulas, pratos).
- Sombra macia quente (única família): `0 1px 2px rgba(120,50,20,.06), 0 18px 40px -16px rgba(120,50,20,.24)`; elevada: `0 30px 60px -20px rgba(120,50,20,.32)`.
- Sem bordas pretas. Separação por cor de fundo e sombra; quando precisa de linha, `rgba(42,24,16,.08)`.

## Componentes
- Botões pílula 52 px: primária pomodoro com texto branco; secundária branca com sombra; quieta (link sublinhado ondulado). Hover levanta 2 px, foco com anel 3 px `--mare` + 2 px creme.
- Menu: pílula flutuante translúcida (creme 78% + blur) com logo, links, "Pedir delivery". No celular abre um cartão arredondado abaixo da pílula (não troca de página nem quebra o layout).
- Barra inferior fixa no celular: "Pedir delivery" + "Reservar".
- Selos-adesivo: pílulas brancas levemente giradas com sombra, sobre a vitrine.
- Cartões de pizza: fundo pastel alternado, prato circular branco saindo do topo, preços em pílulas.
- Abas de unidade: trilho creme-2 com pílula branca ativa.
- Espaço de foto ausente: listras diagonais pastel + etiqueta "[FOTO] ...".

## Imagem e ícones
Fotos recortadas em círculo (prato) ou em arco (janela italiana). Ícones SVG de traço 1.75 px, cantos redondos, cor da tinta. Motivo gráfico: toldo listrado com bordas em vieira (topo da vitrine e do rodapé).

## Movimento
Entrada suave ao rolar (sobe 24 px + opacidade), prato do hero gira devagar com a rolagem, adesivos flutuam. Tudo desligado em `prefers-reduced-motion`.
