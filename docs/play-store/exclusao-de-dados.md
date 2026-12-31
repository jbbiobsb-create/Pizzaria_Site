# Exclusão de conta e dados

A Play exige, para app em que se cria conta, um caminho dentro do app **e** um link público. O Clube (celular + PIN) e o
cadastro contam como conta. Regra: https://support.google.com/googleplay/android-developer/answer/13327111

## O que existe agora

- Página pública `/excluir-dados`, com link em Minha conta, no rodapé e na política de privacidade.
- O formulário usa o canal que já existe (`contato_enviar`, tipo `contato`): cai nas mensagens do painel com texto "PRIVACIDADE (LGPD)...", gera protocolo e oferece o WhatsApp.
- "Apagar dados deste aparelho" age na hora: limpa o navegador e cancela o aviso push.
- **A exclusão no banco é manual.** A página diz isso e promete resposta em até 15 dias, como a política.

## O que a equipe tem que fazer a cada pedido (hoje)

O painel **não tem botão** de excluir cliente nem de limpar pedido. Alguém com acesso ao Supabase precisa:

1. Confirmar pelo WhatsApp do próprio celular da conta.
2. Conferir que não há pedido em andamento.
3. Apagar a linha de `clientes` (os movimentos de cashback vão junto, por cascata: `0007_fidelidade.sql`).
4. Nos pedidos finalizados desse celular, limpar nome, e-mail, observações, endereço e IP, como faz `lgpd_limpeza()` (`0011`). Apagar também os `contatos` e as `avaliacoes` da pessoa.
5. Responder ao cliente.

**Se ninguém assumir isso, não publique o app:** a página passaria a prometer o que não acontece.

## Precisa do banco (proposta para quem cuida de `supabase/` e `admin/`)

1. `conta_excluir(p_telefone, p_pin)`: confere com `fidelidade_verificar_pin` (já tem limite de tentativas), recusa com pedido em andamento, faz os passos 3 e 4 numa transação e devolve `{ok}`. Aí a exclusão vira imediata dentro de Minha conta.
2. Versão para a equipe, com `is_equipe()`, e botão na aba Clientes, para quem não tem PIN ou esqueceu.
3. Cuidado com o gatilho `pedidos_saipos`: `lgpd_limpeza()` pula pedido pago que nunca foi à Saipos, porque o update o enviaria. A função nova precisa da mesma proteção.
4. **Cópia no log:** excluir `clientes` logado no painel grava os dados antigos em `auditoria` por até 12 meses (`tg_auditoria`, `0011`). A função deve evitar ou limpar isso.
5. **O celular fica nos pedidos** mesmo depois de 12 meses: `lgpd_limpeza()` não o apaga, e a política não diz isso com clareza. A página nova diz. Decidir: mascarar o celular ou explicar na política.
6. Não há limpeza automática do registro da venda depois do prazo fiscal. Confirmar o prazo com o contador.
7. Confirmar com a Saipos como apagar os dados do cliente do lado deles.
