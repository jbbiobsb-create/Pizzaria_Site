# Formulário "Segurança dos dados" (Play Console)

Respostas tiradas do código, não da intenção. Quem envia o formulário responde por ele: o dono deve ler antes.

## Perguntas gerais

| Pergunta | Resposta | Base |
|---|---|---|
| O app coleta ou compartilha dados? | Sim | abaixo |
| Tudo é criptografado em trânsito? | Sim | só HTTPS (`js/config.js`), HSTS no `vercel.json` |
| Dá para pedir a exclusão? | Sim, `https://SEU-DOMINIO/excluir-dados` | `excluir-dados.html`; exclusão manual, ver `exclusao-de-dados.md` |
| Como se cria conta? | Outro: celular + PIN | `0009_correcoes_qa.sql` (`fidelidade_criar_pin`) |
| Anúncios ou análise de terceiros? | Não | nenhum SDK; `track()` em `js/util.js` grava só no aparelho |

## Dados coletados

| Tipo na Play | O quê | Obrigatório? | Finalidade | Onde no código |
|---|---|---|---|---|
| Nome | nome | Sim, para pedir | Funcionalidade, conta | `js/pages/checkout.js` (payload `cliente`), `js/cadastro.js` |
| Telefone | celular | Sim, para pedir | Funcionalidade, conta, prevenção de fraude | idem |
| E-mail | e-mail | Opcional | Funcionalidade; marketing só com a opção marcada | idem |
| Endereço | endereço, com a coordenada dele | Só na entrega | Funcionalidade | `js/ui.js` (`localizarEndereco`), `0001_schema.sql` (`pedidos.endereco`) |
| Outras informações | aniversário, bairro | Opcional | Marketing, conta | `js/cadastro.js`, `0013_cadastro_cliente.sql` |
| Histórico de compras | pedidos e cashback | Sim, ao pedir | Funcionalidade, conta | `0001_schema.sql`, `0007_fidelidade.sql` |
| Outro conteúdo do usuário | observações, avaliações, mensagens dos formulários | Opcional | Funcionalidade, suporte | `js/api.js` (`avaliarPedido`, `enviarContato`) |
| IDs do dispositivo ou outros | endereço técnico do aviso push | Opcional | Comunicação do pedido | `js/pwa.js`, `0008_push.sql` |

O **IP** é guardado por até 30 dias em pedidos e formulários, contra fraude (`0004`, `0011`, `0012`). A Play não tem um tipo "IP": ele está coberto pela finalidade "prevenção de fraude".
Falta conferir: o IP do **cadastro** (`clientes.cadastro_ip`, `0013`) não entra em nenhuma limpeza, e a política fala em 30 dias só para pedidos e formulários. Ver com quem cuida do banco.

## Não coletamos

- Localização do aparelho: o código não chama o GPS. O endereço é digitado.
- Número de cartão ou dado bancário: só a forma de pagamento escolhida.
- Contatos, fotos, microfone, arquivos, agenda, SMS, saúde, lista de apps.
- Relatório de falhas ou análise de uso.

## Compartilhamento

Prestadores que tratam dados em nome da casa não contam como "compartilhar" para a Play: **Saipos** (caixa), **Supabase** (banco), **Vercel** (hospedagem) e o serviço de push do navegador.
Confirme que há contrato ou termos de tratamento com cada um.

Para não errar, marque **Endereço como compartilhado (Funcionalidade do app)**: o CEP vai ao **ViaCEP** (`js/api.js`) e o endereço ao **Nominatim/OpenStreetMap** (`js/ui.js`, `js/api.js`), serviços públicos sem contrato com a casa.
Os mapas do Google nas páginas das casas recebem os dados técnicos do acesso, como diz a política.

Se a casca Android somar algum SDK (Firebase, por exemplo), refaça este formulário.
