// Integração Saipos de ponta a ponta contra o simulador local. Rodar (Node >= 22.18, sem instalar nada):
//   node --test tests/saipos/saipos.test.mjs
// SAIPOS_TEMPO_REAL=1 usa os 15 s de verdade; SAIPOS_LOG=1 mostra os logs das funções.
// Testes "HOMOLOGAÇÃO" seguem criterios-de-homologacao.md; os pulados dizem por que o site não gera aquele pedido.
// Os testes com todo descrevem o que ainda depende da loja de teste ou do cadastro: falham sem derrubar a suíte;
// quando passarem, tirar o todo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { novoAmbiente, LOJAS, timeoutsPedidos } from "./ambiente.mjs";
import { validarPedido } from "./mock-saipos.mjs";

// código do complemento sem o pai: vale para "FILHO" (hoje) e "PAI.FILHO" (ver teste DOC)
const filho = (c) => c.integration_code.split(".").pop();

// envia e exige que o simulador (validação estrita) tenha aceitado; devolve o corpo recebido
async function enviado(a, id) {
  await a.rodar();
  const p = a.db.pedido(id);
  assert.deepEqual(a.saipos.recusas, []);
  assert.equal(p.saipos_status, "enviado", p.saipos_erro);
  assert.equal(p.saipos_tentativas, 1);
  return a.saipos.pedidos.get(id).pedido;
}

// ---------------------------------------------------------------- itens
test("pizza inteira (2 unidades, com observação)", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"], 2, "sem cebola")]));
  const [i] = c.items;
  assert.deepEqual([i.integration_code, i.quantity, i.unit_price, i.notes], ["5130776", 2, 97.99, "sem cebola"]);
  assert.deepEqual(i.choice_items.map(filho), ["3803081"]);
  assert.equal(c.total_amount, 195.98);
});
test("meio a meio cobra o sabor mais caro e manda os dois complementos", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza", "parma"])]));
  assert.equal(c.items[0].unit_price, 111.99);
  assert.deepEqual(c.items[0].choice_items.map((x) => [filho(x), x.desc_item_choice]), [["3803081", "1/2 veneza"], ["6585331", "1/2 parma"]]);
});
test("pizza bambina usa o código do tamanho", async (t) => {
  const a = await novoAmbiente(t);
  assert.equal((await enviado(a, a.criar([a.pizza("bambina", ["roma"])]))).items[0].integration_code, "40038364");
});
test("calzone individual e família", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("calzone-individual", ["calzone-veneza"]), a.pizza("calzone-familia", ["calzone-parma"])]));
  assert.deepEqual(c.items.map((i) => [i.integration_code, filho(i.choice_items[0])]), [["40045428", "26146342"], ["40045429", "26146365"]]);
});
test("combo com código cadastrado (código inventado)", async (t) => {
  const a = await novoAmbiente(t, { mapearCombo: true });
  const c = await enviado(a, a.criar([a.produto("combo-solteirao", 1, ["coca-cola-lata"])]));
  assert.deepEqual([c.items[0].integration_code, filho(c.items[0].choice_items[0])], ["99000001", "13755235"]);
});
test("vinho (item sem complemento) e bebida com complemento", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.produto("vinho-di-mallo-tannat"), a.produto("bohemia", 3)]));
  assert.deepEqual([c.items[0].integration_code, c.items[0].choice_items], ["19728986", []]);
  assert.deepEqual([c.items[1].integration_code, filho(c.items[1].choice_items[0])], ["40046573", "26146882"]);
});
test("cardápio inteiro disponível é aceito pela Saipos (menos os combos)", async (t) => {
  const a = await novoAmbiente(t);
  const itens = a.db.t.produtos.filter((p) => p.disponivel && p.categoria !== "combos").map((p) => a.produto(p.slug));
  const tams = Object.fromEntries(a.db.t.tamanhos.map((x) => [x.id, x.slug]));
  for (const s of a.db.t.sabores) for (const p of s.sabor_precos) itens.push(a.pizza(tams[p.tamanho_id], [s.slug]));
  assert.ok(itens.length > 300);
  await enviado(a, a.criar(itens));
});

// ---------------------------------------------------------------- entrega, retirada, lojas
test("entrega: endereço, coordenadas e taxa", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega" }));
  assert.deepEqual([c.order_method.mode, c.order_method.delivery_fee, c.total_amount], ["DELIVERY", 9.9, 107.89]);
  assert.deepEqual([c.delivery_address.postal_code, c.delivery_address.coordinates], ["70000000", { latitude: -15.8, longitude: -47.9 }]);
});
test("retirada: sem endereço nem taxa", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
  assert.equal(c.order_method.mode, "TAKEOUT");
  assert.ok(!("delivery_address" in c) && !("delivery_fee" in c.order_method));
});
test("agendado: marcado, com a hora de Brasília nas observações", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { agendado_para: "2027-01-02T23:30:00.000Z" }));
  assert.deepEqual([c.order_method.scheduled, c.order_method.delivery_date_time], [true, "2027-01-02T23:30:00.000Z"]);
  assert.match(c.notes, /AGENDADO PARA 02\/01 20:30/);
});
test("endereço sem número: cliente digitou S/N", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega", endereco: { rua: "Quadra Fictícia", numero: "S/N", bairro: "Asa Sul", cidade: "Brasília", uf: "DF", cep: "" } });
  assert.equal((await enviado(a, id)).delivery_address.street_number, "S/N");
});
test("endereço com número vazio (o checkout e o banco barram): 923 esgota e avisa a equipe", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega", endereco: { rua: "Rua Fictícia", numero: null, bairro: "Asa Sul", cidade: "Brasília", uf: "DF" } });
  await a.rodar();
  assert.equal(a.saipos.corpos("/order")[0].delivery_address.street_number, "");
  assert.deepEqual([a.db.pedido(id).saipos_status, a.db.pedido(id).saipos_tentativas, a.db.alertas], ["erro", 6, ["envio_esgotado"]]);
});
for (const l of LOJAS) test(`código da loja ${l.nome}`, async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { loja_id: l.id }));
  assert.equal(c.cod_store, l.saipos_cod_store);
  assert.doesNotMatch(c.notes, /LOJA:/);
});
test("loja sem código próprio cai no padrão e avisa a loja nas observações", async (t) => {
  const a = await novoAmbiente(t);
  a.db.t.lojas[1].saipos_cod_store = null;
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { loja_id: 2 }));
  assert.equal(c.cod_store, "FAKE-PADRAO");
  assert.match(c.notes, /LOJA: ASA SUL/);
});
test("906 (cod_store errado): não insiste e avisa a equipe", async (t) => {
  const a = await novoAmbiente(t);
  a.db.t.lojas[0].saipos_cod_store = "NAO-EXISTE";
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  const [r] = await a.rodar();
  assert.deepEqual([r.status, r.corpo.codigo, a.db.pedido(id).saipos_tentativas], [502, "906", 6]);
  assert.deepEqual(await a.minutos(60), []);
});

// ---------------------------------------------------------------- valores e pagamento
test("cupom", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { desconto: 9.8, cupom_codigo: "TESTE10", tipo_entrega: "entrega" }));
  assert.deepEqual([c.total_discount, c.total_amount], [9.8, 98.09]);
  assert.match(c.notes, /Cupom: TESTE10/);
});
test("cashback, sozinho e somado ao cupom", async (t) => {
  const a = await novoAmbiente(t);
  assert.equal((await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { cashback_usado: 5.35 }))).total_discount, 5.35);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { cashback_usado: 0.1, desconto: 0.2, cupom_codigo: "X" }));
  assert.deepEqual([c.total_discount, c.total_amount], [0.3, 97.69]);
  assert.match(c.notes, /Cashback usado: R\$ 0,10/);
});
test("cartão na entrega", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega" }));
  assert.deepEqual(c.payment_types, [{ code: "CARD", amount: 107.89, change_for: 0, complement: "", type: "OFFLINE" }]);
});
test("Pix: só envia depois de pago, com a hora do pagamento", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])], { pagamento: "pix" });
  assert.deepEqual(a.db.disparos, []);
  assert.equal((await a.chamar({ pedido_id: id })).corpo.nao_enviado, "sem liberação");
  assert.equal(a.saipos.chamadas.length, 0);
  a.db.avancarMin(30);
  a.db.atualizarPedido(id, { pagamento_status: "pago" });
  const c = await enviado(a, id);
  assert.deepEqual(c.payment_types, [{ code: "PARTNER_PAYMENT", amount: 97.99, change_for: 0, complement: "pix", type: "ONLINE" }]);
  assert.equal(c.created_at, a.db.pedido(id).pago_em);
});
test("dinheiro com troco: change_for é o troco a levar, a nota vai nas observações", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { pagamento: "dinheiro", troco_para: 150 }));
  assert.deepEqual([c.payment_types[0].code, c.payment_types[0].change_for], ["DIN", 52.01]);
  assert.match(c.notes, /Troco para R\$ 150,00 \(levar R\$ 52,01 de troco\)/);
});
test("dinheiro sem troco", async (t) => {
  const a = await novoAmbiente(t);
  assert.equal((await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { pagamento: "dinheiro" }))).payment_types[0].change_for, 0);
});

test("número da venda: guarda se vier; sem ele (200 {} como na doc) o pedido também fica enviado", async (t) => {
  for (const comNumero of [true, false]) {
    const a = await novoAmbiente(t, { comNumero });
    const id = a.criar([a.pizza("grande", ["veneza"])]);
    await enviado(a, id);
    assert.equal(a.db.pedido(id).saipos_sale_number, comNumero ? "1001" : null);
  }
});

// ---------------------------------------------------------------- token
test("um login só para vários pedidos", async (t) => {
  const a = await novoAmbiente(t);
  for (let i = 0; i < 3; i++) await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
  assert.equal(a.saipos.logins, 1);
});
test("token invalidado por outro login: renova uma vez e o pedido entra", async (t) => {
  const a = await novoAmbiente(t);
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
  await fetch(a.saipos.url + "/auth", { method: "POST", body: JSON.stringify({ idPartner: "parceiro-falso", secret: "segredo-falso" }) });
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
  assert.equal(a.saipos.logins, 3);
});
test("901 repetido não vira enxurrada de logins", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { codigo: 901 }, { codigo: 901 }, { codigo: 901 }, { codigo: 901 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  assert.equal(a.db.pedido(id).saipos_status, "erro");
  assert.equal(a.saipos.logins, 1);
});
test("credencial errada: erro com motivo, sem mandar pedido", async (t) => {
  const a = await novoAmbiente(t);
  a.db.segredos.SAIPOS_SECRET = "errado";
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  assert.match(a.db.pedido(id).saipos_erro, /Falha no login Saipos \(401\)/);
  assert.equal(a.saipos.corpos("/order").length, 0);
});

// ---------------------------------------------------------------- erros e novas tentativas
test("503 duas vezes: tenta de novo em 1 e 2 min e entra uma vez só", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { http: 503, corpo: "<h1>503</h1>" }, { http: 503 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  assert.match(a.db.pedido(id).saipos_erro, /Saipos 503/);
  assert.deepEqual(await a.minutos(0.5), []);
  await a.minutos(1); await a.minutos(1.5);
  assert.equal(a.db.pedido(id).saipos_tentativas, 2);
  await a.minutos(1);
  assert.deepEqual([a.db.pedido(id).saipos_status, a.db.pedido(id).saipos_tentativas, a.saipos.pedidos.size], ["enviado", 3, 1]);
});
test("Saipos fora do ar: para em 6 tentativas e avisa a equipe uma vez", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", ...Array(20).fill({ http: 503 }));
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  for (let i = 0; i < 12; i++) await a.minutos(20);
  assert.equal(a.saipos.corpos("/order").length, 6);
  assert.deepEqual([a.db.pedido(id).saipos_tentativas, a.db.alertas], [6, ["envio_esgotado"]]);
});
test("902: definitivo, sem repetir", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { codigo: 902 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar(); await a.minutos(60);
  assert.equal(a.saipos.corpos("/order").length, 1);
  assert.match(a.db.pedido(id).saipos_erro, /902.*lance no PDV/);
  assert.deepEqual(a.db.alertas, ["envio_esgotado"]);
});
test("937 (pedido antigo): definitivo, com instrução para lançar à mão", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { codigo: 937 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  assert.equal(a.db.pedido(id).saipos_tentativas, 6);
  assert.match(a.db.pedido(id).saipos_erro, /Lancei no PDV/);
});
for (const [cod, acao] of [[920, "abrir o caixa"], [926, "escolher o caixa"]]) test(`${cod}: fica como enviado com aviso, e o CONFIRMED limpa o aviso`, async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { codigo: cod });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar(); await a.minutos(60);
  assert.equal(a.db.pedido(id).saipos_status, "enviado");
  assert.match(a.db.pedido(id).saipos_erro, new RegExp(acao));
  assert.equal(a.saipos.corpos("/order").length, 1);
  await a.saipos.evento("CONFIRMED", id);
  assert.deepEqual([a.db.pedido(id).status, a.db.pedido(id).saipos_erro], ["confirmado", null]);
});
test("tempo esgotado (>15 s) com o pedido importado, depois 904: enviado, sem duplicar", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 25 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  assert.equal(a.db.pedido(id).saipos_status, "erro");
  assert.match(a.db.pedido(id).saipos_erro, /não respondeu em 15 s/);
  assert.ok(timeoutsPedidos.every((ms) => ms === 15000));
  await a.minutos(2);
  assert.equal(a.db.pedido(id).saipos_status, "enviado");
  assert.match(a.db.pedido(id).saipos_erro, /904/);
  assert.equal(a.saipos.pedidos.size, 1);
});
test("921 enquanto processa: não conta tentativa e confirma com 904 depois", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 40, quando: "antes" });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  await a.minutos(2);
  assert.match(a.db.pedido(id).saipos_erro, /921/);
  assert.equal(a.db.pedido(id).saipos_tentativas, 1);
  await new Promise((ok) => { const i = setInterval(() => a.saipos.pedidos.size && (clearInterval(i), ok()), 10); });
  await a.minutos(2);
  assert.equal(a.db.pedido(id).saipos_status, "enviado");
});
test("resposta lenta, mas dentro dos 15 s, é aceita", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 7 });
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
});
test("dois envios ao mesmo tempo: um pedido só no PDV", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 5, quando: "antes" });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  const d = a.db.disparos.pop();
  await Promise.all([a.chamar(d), a.chamar(d)]);
  await a.minutos(2);
  assert.deepEqual([a.db.pedido(id).saipos_status, a.saipos.pedidos.size], ["enviado", 1]);
});
for (const [nome, formato] of Object.entries({
  "error.code": (c) => ({ error: { code: c } }),
  "nome técnico": () => ({ message: "ORDER_ALREADY_EXISTS" }),
  "texto em português": () => ({ message: "Pedido já importado" }),
})) test(`904 reconhecido em outro formato de erro: ${nome}`, async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { codigo: 904, formato });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  assert.equal(a.db.pedido(id).saipos_status, "enviado", a.db.pedido(id).saipos_erro);
});
test("já enviado, lançado à mão ou chave errada: nada vai para a Saipos", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  assert.equal((await a.chamar({ pedido_id: id }, "errada")).status, 401);
  assert.equal(a.saipos.chamadas.length, 0);
  await enviado(a, id);
  assert.equal((await a.chamar({ pedido_id: id })).corpo.ja_enviado, true);
  const id2 = a.criar([a.pizza("grande", ["veneza"])]);
  a.db.atualizarPedido(id2, { saipos_status: "manual" });
  assert.equal((await a.chamar({ pedido_id: id2 })).corpo.nao_enviado, "manual");
  assert.equal(a.saipos.corpos("/order").length, 1);
});

// ---------------------------------------------------------------- cancelamento
test("cancelado no site depois de enviado: cancela na Saipos com a loja certa", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])], { loja_id: 3 });
  await enviado(a, id);
  a.db.atualizarPedido(id, { status: "cancelado" });
  const [r] = await a.rodar();
  assert.equal(r.corpo.cancelado, true);
  assert.deepEqual(a.saipos.corpos("/cancel-order"), [{ order_id: id, cod_store: "FAKE-SIG" }]);
  assert.equal(a.saipos.pedidos.get(id).situacao, "cancelado");
});
test("cancelamento falha e é repetido; esgotado, avisa a equipe", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]), id2 = a.criar([a.pizza("grande", ["roma"])]);
  await a.rodar();
  a.saipos.proxima("/cancel-order", { http: 503 });
  a.db.atualizarPedido(id, { status: "cancelado" }); await a.rodar();
  assert.match(a.db.pedido(id).saipos_erro, /^Cancelamento na Saipos falhou \(tentativa 1\)/);
  await a.minutos(3);
  assert.equal(a.saipos.pedidos.get(id).situacao, "cancelado");
  assert.equal(a.db.pedido(id).saipos_erro, null);
  a.saipos.proxima("/cancel-order", ...Array(9).fill({ http: 503 }));
  a.db.atualizarPedido(id2, { status: "cancelado" }); await a.rodar();
  for (let i = 0; i < 6; i++) await a.minutos(10);
  assert.deepEqual([a.db.pedido(id2).saipos_cancel_tentativas, a.db.alertas], [4, ["cancelamento_esgotado"]]);
});
test("cancelado antes do envio: nem vai para a Saipos", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  a.db.atualizarPedido(id, { status: "cancelado" });
  await a.rodar();
  assert.equal(a.saipos.chamadas.length, 0);
});
test("cancelado durante o envio: entra e é cancelado em seguida", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 5 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  const envio = a.rodar();
  while (!a.saipos.pedidos.size) await new Promise((ok) => setTimeout(ok, 5));
  a.db.atualizarPedido(id, { status: "cancelado" });
  await envio;
  assert.equal(a.saipos.pedidos.get(id).situacao, "cancelado");
});

// ---------------------------------------------------------------- webhook
test("webhook: entrega completa, repetidos e fora de ordem não voltam o status", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega" });
  await enviado(a, id);
  const st = async (e) => { await a.saipos.evento(e, id); return a.db.pedido(id).status; };
  assert.deepEqual([await st("CONFIRMED"), await st("READY_TO_DELIVER"), await st("DISPATCHED"), await st("CONFIRMED"), await st("CONCLUDED"), await st("CONCLUDED")],
    ["confirmado", "confirmado", "saiu_entrega", "saiu_entrega", "entregue", "entregue"]);
  assert.equal(a.db.t.saipos_eventos.length, 6);
});
test("webhook: retirada fica pronta com READY_TO_DELIVER", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await enviado(a, id);
  await a.saipos.evento("CONFIRMED", id); await a.saipos.evento("READY_TO_DELIVER", id);
  assert.equal(a.db.pedido(id).status, "pronto_retirada");
});
test("webhook: cancelado no PDV não gera cancelamento de volta", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await enviado(a, id);
  await a.saipos.evento("CANCELLED", id);
  assert.deepEqual([a.db.pedido(id).status, a.db.pedido(id).cancelado_origem, a.db.disparos], ["cancelado", "saipos", []]);
});
test("webhook: cancelado depois de finalizado (CONCLUDED -> CANCELLED existe na doc)", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await enviado(a, id);
  await a.saipos.evento("CONCLUDED", id); await a.saipos.evento("CANCELLED", id);
  assert.equal(a.db.pedido(id).status, "cancelado");
});
test("webhook: evento chega depois de tempo esgotado e prova que o pedido entrou", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 25 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  await a.saipos.evento("CONFIRMED", id);
  assert.deepEqual([a.db.pedido(id).saipos_status, a.db.pedido(id).status], ["enviado", "confirmado"]);
  assert.deepEqual(await a.minutos(10), []);
});
test("webhook: chave errada, loja desconhecida, loja de outro pedido, evento e pedido desconhecidos", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await enviado(a, id);
  assert.equal((await fetch(a.urlWebhook + "?key=errada", { method: "POST", body: "{}" })).status, 401);
  assert.equal((await a.saipos.evento("CONFIRMED", id, { cod_store: "OUTRA" })).status, 403);
  assert.match((await a.saipos.evento("CONFIRMED", id, { cod_store: "FAKE-AS" })).corpo.resultado, /^recusado/);
  assert.equal((await a.saipos.evento("INVENTADO", id, { forcar: true })).corpo.resultado, "evento desconhecido");
  assert.equal((await a.saipos.evento("CONFIRMED", crypto.randomUUID(), { cod_store: "FAKE-VP" })).corpo.resultado, "pedido não encontrado");
  assert.equal(a.db.pedido(id).status, "recebido");
});

// ---------------------------------------------------------------- o simulador recusa o que deve
test("simulador: recusa corpo errado", async (t) => {
  const a = await novoAmbiente(t);
  const bom = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega" }));
  const cardapio = new Map([["5130776", new Set(["3803081"])]]);
  const cod = (muda) => { const p = structuredClone(bom); muda(p); return validarPedido(p, { lojas: ["FAKE-VP"], cardapio })?.codigo ?? null; };
  assert.equal(cod(() => {}), null);
  assert.equal(cod((p) => delete p.customer.name), 902);
  assert.equal(cod((p) => (p.total_amount = "107.89")), 902);
  assert.equal(cod((p) => (p.items[0].unit_price = 97.991)), 902);
  assert.equal(cod((p) => (p.total_amount = 107.88)), 919);
  assert.equal(cod((p) => (p.payment_types[0].amount = 1)), 919);
  assert.equal(cod((p) => (p.items[0].integration_code = "grande")), 919);
  assert.equal(cod((p) => (p.items[0].choice_items[0].integration_code = "1")), 919);
  assert.equal(cod((p) => (p.cod_store = "X")), 906);
  assert.equal(cod((p) => (p.payment_types[0].code = "XYZ")), 930);
  assert.equal(cod((p) => (p.customer.phone = "")), 924);
  assert.equal(cod((p) => (p.order_id = "x".repeat(41))), 922);
  assert.equal(cod((p) => (p.delivery_address.city = "Cidade Inexistente")), 927);
  assert.equal(cod((p) => delete p.delivery_address.street_number), 902);
  assert.equal(cod((p) => (p.items[0].choice_items[0].integration_code = "5130776.3803081")), null);
  assert.equal(cod((p) => (p.items[0].choice_items[0].integration_code = "999.3803081")), 919);
});

// ---------------------------------------------------------------- homologação (criterios-de-homologacao.md)
for (const [modulo, tipo_entrega] of [["Delivery", "entrega"], ["Takeout", "retirada"]]) {
  const H = (nome, extra, confere, opc) => test(`HOMOLOGAÇÃO ${modulo}: ${nome}`, async (t) => {
    const a = await novoAmbiente(t);
    await confere(await enviado(a, a.criar([a.pizza("grande", ["veneza"], 1, opc?.nota ?? null)], { tipo_entrega, ...extra })), a);
  });
  H("agendado, com data e hora nas observações", { agendado_para: "2027-01-02T23:30:00.000Z" }, (c) => {
    assert.equal(c.order_method.scheduled, true); assert.match(c.notes, /02\/01 20:30/);
  });
  H("código PDV correto de produto e complemento", {}, (c) => assert.deepEqual([c.items[0].integration_code, filho(c.items[0].choice_items[0])], ["5130776", "3803081"]));
  H("pagamento offline", {}, (c) => assert.equal(c.payment_types[0].type, "OFFLINE"));
  H("dinheiro com o valor do troco (change_for: 5)", { pagamento: "dinheiro", troco_para: tipo_entrega === "entrega" ? 112.89 : 102.99 }, (c) =>
    assert.deepEqual([c.payment_types[0].code, c.payment_types[0].change_for], ["DIN", 5]));
  H("observação do item", {}, (c) => assert.equal(c.items[0].notes, "sem cebola"), { nota: "sem cebola" });
  H("observação do pedido", { observacoes: "entregar na rua 43" }, (c) => assert.match(c.notes, /entregar na rua 43/));
  H("desconto (total_discount: 10)", { desconto: 10 }, (c) => assert.equal(c.total_discount, 10));
  test(`HOMOLOGAÇÃO ${modulo}: pagamento online e Pix feito no parceiro`, async (t) => {
    const a = await novoAmbiente(t);
    const id = a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega, pagamento: "pix" });
    a.db.atualizarPedido(id, { pagamento_status: "pago" });
    const [pg] = (await enviado(a, id)).payment_types;
    // o critério escreve PIX, formas-de-pagamento.md escreve pix e diz que diferencia maiúsculas: vale o cadastro padrão da loja, pix
    assert.deepEqual([pg.code, pg.complement, pg.type], ["PARTNER_PAYMENT", "pix", "ONLINE"]);
  });
  test(`HOMOLOGAÇÃO ${modulo}: mesmo order_id duas vezes`, async (t) => {
    const a = await novoAmbiente(t);
    const id = a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega });
    await enviado(a, id);
    a.db.atualizarPedido(id, { saipos_status: null });   // reenvio forçado
    const [r] = await a.rodar();
    assert.deepEqual([r.corpo.codigo, a.db.pedido(id).saipos_status, a.saipos.pedidos.size], ["904", "enviado", 1]);
  });
  test(`HOMOLOGAÇÃO ${modulo}: dois pedidos com o mesmo ID de cliente`, async (t) => {
    const a = await novoAmbiente(t);
    const c1 = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega })), c2 = await enviado(a, a.criar([a.pizza("grande", ["roma"])], { tipo_entrega }));
    assert.equal(c1.customer.id, c2.customer.id); assert.notEqual(c1.order_id, c2.order_id);
  });
  const nao = {
    "consumidor não identificado (customer.id: -1)": "o site exige nome e celular",
    "mais de uma forma de pagamento": "o checkout só aceita uma",
    "cartão com bandeira (CRE / VISA)": "o checkout não pergunta tipo nem bandeira; vai CARD sem complemento",
    "acréscimo (total_increase: 10)": "o site não cobra acréscimo; a função manda sempre 0",
  };
  if (modulo === "Delivery") Object.assign(nao, {
    "entrega pelo parceiro, com taxa (delivery_by: PARTNER)": "a entrega é sempre da loja",
    "cancelado, saiu para entrega e entregue pelo parceiro (/update-order-status)": "só vale para delivery_by PARTNER",
    "sem o telefone do cliente": "o site exige celular (e a tabela de campos da doc também)",
  });
  for (const [n, skip] of Object.entries(nao)) test(`HOMOLOGAÇÃO ${modulo}: ${n}`, { skip }, () => {});
}
test("HOMOLOGAÇÃO Delivery: entrega pela loja sem taxa (delivery_fee: 0)", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega", taxa_entrega: 0, total: 97.99 }));
  assert.deepEqual([c.order_method.delivery_by, c.order_method.delivery_fee], ["RESTAURANT", 0]);
});
test("HOMOLOGAÇÃO Delivery: caracteres especiais na cidade", async (t) => {
  const a = await novoAmbiente(t);
  const endereco = { rua: "Rua Fictícia", numero: "1", bairro: "Centro", cidade: "São João d'Aliança", uf: "GO", cep: "73760-000" };
  assert.equal((await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega", endereco }))).delivery_address.city, "São João d'Aliança");
});

// ---------------------------------------------------------------- divergências e lacunas da doc
const DOC = (nome, fn) => test(`DOC: ${nome}`, { todo: "confirmar na loja de teste e ajustar a função" }, fn);

DOC("complemento vai com o codigo_saipos inteiro, PAI.FILHO (consultar-cardapio.md)", async (t) => {
  const a = await novoAmbiente(t);
  const c = await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
  assert.equal(c.items[0].choice_items[0].integration_code, "5130776.3803081");
});
DOC("CEP é obrigatório na doc e opcional no site: pedido sem CEP não pode ir com postal_code vazio", async (t) => {
  const a = await novoAmbiente(t, { cepObrigatorio: true });
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { tipo_entrega: "entrega", endereco: { rua: "Rua Fictícia", numero: "1", bairro: "Asa Sul", cidade: "Brasília", uf: "DF" } }));
});

test("combo disponível no cardápio do repositório tem código Saipos", { todo: "cadastrar o código do combo-solteirao" }, async (t) => {
  const a = await novoAmbiente(t);
  await enviado(a, a.criar([a.produto("combo-solteirao", 1, ["coca-cola-lata"])]));
});

// ---------------------------------------------------------------- credencial por loja (0023)
test("cada loja usa o próprio idPartner, senha e token, no envio e no cancelamento", async (t) => {
  const a = await novoAmbiente(t, { porLoja: true });
  const ids = [];
  for (const loja_id of [1, 2, 1, 2, 3]) { const id = a.criar([a.pizza("grande", ["veneza"])], { loja_id }); ids.push(id); await enviado(a, id); }
  assert.deepEqual(a.saipos.corpos("/auth").map((c) => [c.idPartner, c.secret]),
    [["parceiro-falso", "segredo-falso"], ["parceiro-asa-sul", "segredo-falso"], ["parceiro-sig", "segredo-sig"]], "um login por loja");
  assert.equal(new Set(a.db.t.integracao_tokens.map((x) => x.token)).size, 3);
  a.db.atualizarPedido(ids[1], { status: "cancelado" }); await a.rodar();
  assert.equal(a.saipos.pedidos.get(ids[1]).situacao, "cancelado");
  assert.equal(a.saipos.logins, 3);
});
test("token vencido de uma loja não mexe no token das outras", async (t) => {
  const a = await novoAmbiente(t, { porLoja: true });
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { loja_id: 2 }));
  a.saipos.tokens.delete("parceiro-asa-sul");
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { loja_id: 2 }));
  await enviado(a, a.criar([a.pizza("grande", ["veneza"])]));
  assert.deepEqual(a.saipos.corpos("/auth").map((c) => c.idPartner), ["parceiro-falso", "parceiro-asa-sul", "parceiro-asa-sul"]);
});
test("loja com idPartner próprio mas sem COD. LOJA usa a loja e a credencial padrão", async (t) => {
  const a = await novoAmbiente(t, { porLoja: true });
  a.db.t.lojas[1].saipos_cod_store = null;
  assert.equal((await enviado(a, a.criar([a.pizza("grande", ["veneza"])], { loja_id: 2 }))).cod_store, "FAKE-PADRAO");
  assert.deepEqual(a.saipos.corpos("/auth").map((c) => c.idPartner), ["parceiro-falso"]);
});

// ---------------------------------------------------------------- cancelamento depois de tempo esgotado (0021)
test("tempo esgotado com pedido importado e cancelado antes da nova tentativa: cancela no PDV", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 25 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  a.db.atualizarPedido(id, { status: "cancelado" }); await a.rodar();
  const p = a.db.pedido(id);
  assert.deepEqual([a.saipos.pedidos.get(id).situacao, p.saipos_cancel_status, p.saipos_status], ["cancelado", "feito", "enviado"]);
  for (let i = 0; i < 5; i++) assert.deepEqual(await a.minutos(10), []);
});
test("cancelado com o envio ainda em andamento, que termina em tempo esgotado: a rotina cancela", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 25 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  const envio = a.rodar();
  while (!a.saipos.pedidos.size) await new Promise((ok) => setTimeout(ok, 5));
  a.db.atualizarPedido(id, { status: "cancelado" });
  await envio;
  assert.equal(a.saipos.corpos("/cancel-order").length, 0);
  await a.minutos(4);
  assert.equal(a.saipos.pedidos.get(id).situacao, "cancelado");
});
test("tempo esgotado sem importar e cancelado: a Saipos diz duas vezes que não existe e encerra, sem alarme", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { http: 503 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  a.db.atualizarPedido(id, { status: "cancelado" }); await a.rodar();
  assert.equal(a.db.pedido(id).saipos_cancel_status, "pendente");
  await a.minutos(3);
  assert.equal(a.db.pedido(id).saipos_cancel_status, null);
  for (let i = 0; i < 5; i++) await a.minutos(10);
  assert.deepEqual([a.saipos.corpos("/cancel-order").length, a.db.alertas], [2, []]);
});
test("cancelado, e só depois o webhook prova que o pedido entrou: cancela no PDV", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 25 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  a.saipos.proxima("/cancel-order", { codigo: 914 }, { codigo: 914 });   // ainda não achou o pedido
  a.db.atualizarPedido(id, { status: "cancelado" }); await a.rodar(); await a.minutos(3);
  assert.equal(a.db.pedido(id).saipos_cancel_status, null);
  await a.saipos.evento("CONFIRMED", id); await a.rodar();
  assert.deepEqual([a.saipos.pedidos.get(id).situacao, a.db.pedido(id).status], ["cancelado", "cancelado"]);
});

// ---------------------------------------------------------------- lançado à mão
test("lançado à mão e também importado: avisa DUPLICADO; CANCELLED da cópia limpa o aviso e o pedido segue", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", { atrasoS: 25 });
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  a.db.atualizarPedido(id, { saipos_status: "manual" });
  await a.saipos.evento("CONFIRMED", id);
  assert.match(a.db.pedido(id).saipos_erro, /^DUPLICADO/);
  assert.deepEqual(a.db.alertas, ["duplicado"]);
  await a.saipos.evento("CANCELLED", id); await a.rodar();
  const p = a.db.pedido(id);
  assert.deepEqual([p.status, p.saipos_status, p.saipos_erro, p.saipos_cancel_status, p.cancelado_origem], ["confirmado", "manual", null, "feito", null]);
  assert.equal(a.saipos.corpos("/cancel-order").length, 0);
  assert.deepEqual(a.db.alertas, ["duplicado"]);
});

// ---------------------------------------------------------------- falha do banco
for (const tabela of ["tamanhos", "sabores", "produtos"]) test(`falha ao ler ${tabela}: nada vai para a Saipos e a nova tentativa entra`, async (t) => {
  const a = await novoAmbiente(t);
  a.db.falhar(tabela, "select");
  const id = a.criar([a.pizza("grande", ["veneza"]), a.produto("vinho-di-mallo-tannat")]);
  const [r] = await a.rodar();
  assert.deepEqual([r.status, a.saipos.chamadas.length], [502, 0]);
  const p = a.db.pedido(id);
  assert.deepEqual([p.saipos_status, p.saipos_tentativas, p.saipos_sem_codigo, a.db.alertas], ["erro", 1, null, []]);
  await a.minutos(2);
  assert.equal(a.db.pedido(id).saipos_status, "enviado");
});
test("falha ao ler o pedido: 503, nada vai para a Saipos e a rotina repete", async (t) => {
  const a = await novoAmbiente(t);
  a.db.falhar("pedidos", "select");
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  const [r] = await a.rodar();
  assert.deepEqual([r.status, a.saipos.chamadas.length, a.db.pedido(id).saipos_status], [503, 0, "enviando"]);
  await a.minutos(4); await a.minutos(2);
  assert.equal(a.db.pedido(id).saipos_status, "enviado");
  assert.equal((await a.chamar({ pedido_id: crypto.randomUUID() })).status, 404);
});
test("falha ao ler o pedido no cancelamento: continua pendente e a rotina cancela", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await enviado(a, id);
  a.db.atualizarPedido(id, { status: "cancelado" });
  a.db.falhar("pedidos", "select");
  assert.equal((await a.rodar())[0].status, 503);
  await a.minutos(3);
  assert.deepEqual([a.saipos.pedidos.get(id).situacao, a.db.pedido(id).saipos_cancel_status], ["cancelado", "feito"]);
});
for (const [tabela, op] of [["pedidos", "update"], ["pedidos", "select"], ["lojas", "select"], ["rpc", "integracao_segredos"]])
  test(`webhook: 503 quando o banco falha (${tabela} ${op}), e o mesmo evento reenviado vale`, async (t) => {
    const a = await novoAmbiente(t);
    const id = a.criar([a.pizza("grande", ["veneza"])]);
    await enviado(a, id);
    a.db.falhar(tabela, op);
    assert.equal((await a.saipos.evento("CANCELLED", id)).status, 503);
    assert.equal(a.db.pedido(id).status, "recebido");
    assert.equal((await a.saipos.evento("CANCELLED", id)).status, 200);
    assert.equal(a.db.pedido(id).status, "cancelado");
  });
test("webhook: falha só no histórico não derruba o evento", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await enviado(a, id);
  a.db.falhar("saipos_eventos", "insert");
  assert.equal((await a.saipos.evento("CONFIRMED", id)).status, 200);
  assert.equal(a.db.pedido(id).status, "confirmado");
});

// ---------------------------------------------------------------- HTTP 200 com status:false
// defensivo: a doc de /order só mostra 200 {} e 400
test("200 com status:false não vira 'enviado': segue o código do corpo", async (t) => {
  for (const [errorCode, status, tent] of [[902, "erro", 6], [undefined, "erro", 1], [904, "enviado", 1], [921, "erro", 0]]) {
    const a = await novoAmbiente(t);
    a.saipos.proxima("/order", { http: 200, corpo: { status: false, errorCode, errorMessage: "recusado" } });
    const id = a.criar([a.pizza("grande", ["veneza"])]);
    await a.rodar();
    assert.deepEqual([a.db.pedido(id).saipos_status, a.db.pedido(id).saipos_tentativas], [status, tent], `código ${errorCode}`);
  }
});
test("cancelamento com 200 status:false não conta como cancelado", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await enviado(a, id);
  a.saipos.proxima("/cancel-order", { http: 200, corpo: { status: false } });
  a.db.atualizarPedido(id, { status: "cancelado" }); await a.rodar();
  assert.equal(a.db.pedido(id).saipos_cancel_status, "pendente");
  await a.minutos(3);
  assert.equal(a.db.pedido(id).saipos_cancel_status, "feito");
});

// ---------------------------------------------------------------- 921 repetido
test("dez 921 seguidos: um por minuto, depois para e avisa a equipe uma vez; reenviar recomeça a conta", async (t) => {
  const a = await novoAmbiente(t);
  a.saipos.proxima("/order", ...Array(10).fill({ codigo: 921 }));
  const id = a.criar([a.pizza("grande", ["veneza"])]);
  await a.rodar();
  for (let i = 0; i < 8; i++) await a.minutos(1.1);
  assert.deepEqual([a.db.pedido(id).saipos_921, a.db.pedido(id).saipos_tentativas, a.db.alertas], [9, 0, []]);
  await a.minutos(1.1);
  assert.deepEqual([a.db.pedido(id).saipos_921, a.db.pedido(id).saipos_tentativas, a.db.alertas], [10, 6, ["envio_esgotado"]]);
  for (let i = 0; i < 5; i++) assert.deepEqual(await a.minutos(10), []);
  // botão "reenviar" do painel
  a.db.atualizarPedido(id, { saipos_status: "erro", saipos_tentativas: 0 });
  assert.equal(a.db.pedido(id).saipos_921, 0);
  a.db.atualizarPedido(id, { saipos_status: null }); await a.rodar();
  assert.equal(a.db.pedido(id).saipos_status, "enviado");
});

// ---------------------------------------------------------------- item sem código
test("item sem código: vai com o slug, avisa nas observações e avisa a equipe uma vez", async (t) => {
  const a = await novoAmbiente(t, { codigoLivre: true });
  a.saipos.proxima("/order", { http: 503 });
  const id = a.criar([a.produto("combo-solteirao", 1, ["coca-cola-lata"]), a.pizza("grande", ["veneza"])]);
  await a.rodar(); await a.minutos(2);
  const c = a.saipos.pedidos.get(id).pedido;
  assert.deepEqual(c.items.map((i) => i.integration_code), ["combo-solteirao", "5130776"]);
  assert.match(c.notes, /ITEM SEM CÓDIGO SAIPOS: Combo Solteirão/);
  assert.deepEqual([a.db.pedido(id).saipos_status, a.db.pedido(id).saipos_sem_codigo, a.db.alertas], ["enviado", "Combo Solteirão", ["item_sem_codigo"]]);
});
test("item sem código recusado pela Saipos (919): definitivo, com os dois avisos", async (t) => {
  const a = await novoAmbiente(t);
  const id = a.criar([a.produto("combo-solteirao", 1, ["coca-cola-lata"])]);
  await a.rodar();
  assert.deepEqual([a.db.pedido(id).saipos_status, a.db.pedido(id).saipos_tentativas, a.db.alertas], ["erro", 6, ["item_sem_codigo", "envio_esgotado"]]);
});
