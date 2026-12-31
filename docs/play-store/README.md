# App na Play Store: o que falta e como publicar

O app Android (pasta `android/`, feita à parte) é uma casca que abre este site em tela cheia (Trusted Web Activity).
Mudou o site, mudou o app: só mudança na casca (ícone, nome, permissão) pede envio novo na loja.

- [`ficha.md`](ficha.md): textos, categoria, classificação e imagens
- [`seguranca-dos-dados.md`](seguranca-dos-dados.md): respostas do formulário "Segurança dos dados"
- [`exclusao-de-dados.md`](exclusao-de-dados.md): fluxo de exclusão e o que falta no banco
- [`assetlinks.MODELO.json`](assetlinks.MODELO.json): **modelo**, não publicar como está
- `imagens/`: 6 capturas 1080x1920 e o gráfico de destaque 1024x500

## Regra combinada com a casca

O endereço inicial do app tem que ser **`/delivery?source=twa`**. É essa marca que esconde o convite "Instalar app" e a
"Área da equipe" quando o Chrome abre com barra de endereço (`noApp()` em `js/pwa.js`). `source=pwa` é o site instalado pelo navegador.

## Assetlinks (tira a barra de endereço do app)

1. Defina o **domínio final** antes. O endereço atual (`pizzaria-site-git-claude-...vercel.app`) é o de uma branch: some se a branch for apagada, e trocar de domínio depois pede versão nova do app.
2. Play Console > seu app > Integridade do app > Assinatura de apps: copie a impressão SHA-256 da **chave de assinatura do app** (a do Google). Para testar com APK próprio, some também a da chave de upload.
3. Copie o modelo para `.well-known/assetlinks.json` na raiz do site, troque os dois campos e publique.
4. Confira: `curl -i https://SEU-DOMINIO/.well-known/assetlinks.json` tem que dar **200**, `content-type: application/json`, sem redirecionamento e sem tela de login do Vercel.

O `vercel.json` não atrapalha: nenhum redirect pega esse caminho, `cleanUrls` só mexe em `.html` e o `.vercelignore` não exclui a pasta.
Isso foi conferido num servidor local que imita essas regras; no Vercel de verdade só dá para conferir depois de publicar.

## Testar num Android de verdade (não dá para provar no computador)

- [ ] Voltar com um painel aberto (menu, endereço, regulamento) fecha o painel e não sai da página. Depende do CloseWatcher (Chrome 126+); sem ele, o Voltar sai da página como antes.
- [ ] Voltar na primeira tela fecha o app.
- [ ] "Me avisa quando sair" pede a permissão e o aviso abre o pedido **dentro do app**.
- [ ] WhatsApp, Instagram, mapa e reservas abrem por cima e o Voltar traz de volta ao app.
- [ ] No "Fechar pedido", os links Termos e Privacidade abrem em outra aba: ver se o app continua com a sacola.
- [ ] Barra de status escura (`#171717`) sobre o topo claro do site.
