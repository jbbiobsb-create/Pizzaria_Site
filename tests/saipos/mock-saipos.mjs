// Simulador local da API de Pedidos da Saipos (só dados falsos, só 127.0.0.1).
//
// Origem de cada regra: [DOC arquivo] = doc oficial (saipos-docs-order-api.readme.io); [SUPOSTO] = a doc não diz, conferir na homologação.
// [DOC estrutura-campos-endpoints] campos obrigatórios, tipos, order_id com até 40 caracteres (único limite publicado)
// [DOC criar-pedido] token em Authorization sem prefixo; /order responde 200 {} ou 400; UF e cidade válidas; aritmética dos itens
// [DOC cancel-order] /cancel-order responde 200 {status: true} ou 400
// [DOC consultar-comandas] corpo de erro {type, errorCode numérico, dateTime, errorMessage, guidRequest}; 901 = HTTP 401
//     (descrito para as rotas de comanda; para /order a doc só mostra 400 com {})
// [DOC codigos-de-erro] nomes e textos; 920/926/928/929 têm "tratamento interno": o pedido entra depois
// [DOC introducao] cada loja recebe um idPartner diferente e tem o próprio token
// [DOC formas-de-pagamento] códigos e type; [DOC eventos-pedido] webhook com event, cod_store e order_id
// [DOC consultar-cardapio] codigo_saipos do complemento é PAI.FILHO e é o "código PDV para integração dos itens e opcionais";
//     os exemplos de criar-pedido usam códigos fictícios simples ("1111"). Por isso o simulador aceita os dois formatos.
// [SUPOSTO] login novo derruba o token anterior (não está nas páginas da doc que temos); resposta {token} do /auth;
//     token de uma loja usado em outra = 906; recusar código fora do cardápio, total que não fecha, número vazio;
//     sale_number na resposta (a função lê, a doc não mostra: opção comNumero).
import { createServer } from "node:http";

const TEXTOS = {
  900: "Erro interno, comunique o time técnico.", 901: "Token inválido ou expirado.", 902: "Erro na validação dos dados enviados.",
  904: "Pedido com o order_id informado já importado.", 906: "Loja não encontrada.", 914: "Não existe pedido com esse identificador.",
  917: "A integração está com o token inválido.", 919: "Pedido inválido.", 920: "A loja está sem caixa aberto.",
  921: "O pedido já está sendo processado no momento.", 922: "Valor informado em campo maior que o esperado.", 923: "Estrutura de endereço inválida.",
  924: "É obrigatória a inserção do telefone do cliente.", 925: "Ocorreu um problema em nossa infraestrutura; tente novamente mais tarde.",
  926: "Existe mais de um caixa aberto; selecione um caixa para importar o pedido.", 927: "A cidade não foi encontrada.",
  928: "O bairro não foi encontrado. Selecione no sistema o bairro para importar o pedido.",
  929: "Bairro com subdivisões. Selecione no sistema o bairro para importar o pedido.", 930: "Forma de pagamento não encontrada.",
  937: "O pedido é muito antigo e não pode ser importado.",
};
const HTTP = { 900: 500, 901: 401 };
const SEGURADOS = new Set([920, 926, 928, 929]);
const EVENTOS = ["CONFIRMED", "READY_TO_DELIVER", "DISPATCHED", "CONCLUDED", "CANCELLED"];
const PAGAMENTOS = ["PARTNER_PAYMENT", "DIN", "CARD", "DEB", "CRE", "VALE", "OTHER"];
const CIDADES = ["Brasília", "São João d'Aliança"];   // amostra: a doc só diz que a cidade tem de existir (927)
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const cent = (v) => Math.round(v * 100);
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Validação estrita. Devolve null ou {codigo, msg}.
export function validarPedido(p, { lojas, cardapio, cepObrigatorio = false, codigoLivre = false }) {
  const e = [];
  const texto = (o, k, onde, vazio = false) => { if (typeof o?.[k] !== "string" || (!vazio && !o[k].trim())) e.push(`${onde}${k}: texto obrigatório`); };
  const opcional = (o, k, onde) => { if (o?.[k] !== undefined) texto(o, k, onde, true); };
  const num = (o, k, onde) => {
    const v = o?.[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) e.push(`${onde}${k}: número >= 0 obrigatório`);
    else if (Math.abs(v * 100 - Math.round(v * 100)) > 1e-6) e.push(`${onde}${k}: mais de 2 casas decimais`);
  };
  const data = (o, k, onde) => { if (typeof o?.[k] !== "string" || !ISO.test(o[k]) || Number.isNaN(Date.parse(o[k]))) e.push(`${onde}${k}: data ISO UTC obrigatória`); };
  const so = (o, onde, chaves) => { for (const k of Object.keys(o || {})) if (!chaves.includes(k)) e.push(`${onde}${k}: campo desconhecido`); };
  if (!p || typeof p !== "object" || Array.isArray(p)) return { codigo: 902, msg: "corpo inválido" };

  so(p, "", ["order_id", "display_id", "cod_store", "created_at", "notes", "total_increase", "total_discount", "total_amount", "otherFees",
    "customer", "order_method", "delivery_address", "items", "payment_types"]);
  for (const k of ["order_id", "display_id", "cod_store"]) texto(p, k, "");
  opcional(p, "notes", ""); data(p, "created_at", "");
  num(p, "total_discount", "");
  for (const k of ["total_increase", "total_amount"]) if (p[k] !== undefined) num(p, k, "");
  so(p.customer, "customer.", ["id", "name", "phone", "email", "document_number", "localizer"]);
  for (const k of ["id", "name"]) texto(p.customer, k, "customer.");
  texto(p.customer, "phone", "customer.", true); opcional(p.customer, "email", "customer.");
  const om = p.order_method, entrega = om?.mode === "DELIVERY";
  so(om, "order_method.", ["mode", "delivery_by", "delivery_fee", "scheduled", "delivery_date_time", "pickupCode"]);
  if (!["DELIVERY", "TAKEOUT"].includes(om?.mode)) e.push("order_method.mode: DELIVERY ou TAKEOUT");
  if (typeof om?.scheduled !== "boolean") e.push("order_method.scheduled: booleano obrigatório");
  if (!entrega || om.delivery_date_time !== undefined) data(om, "delivery_date_time", "order_method.");
  if (entrega) {
    num(om, "delivery_fee", "order_method.");
    if (!["RESTAURANT", "PARTNER"].includes(om.delivery_by)) e.push("order_method.delivery_by inválido");
    if (!p.delivery_address) e.push("delivery_address: obrigatório em DELIVERY");
    for (const k of ["country", "state", "city", "district", "street_name", "street_number", "postal_code"]) texto(p.delivery_address, k, "delivery_address.", true);
    for (const k of ["reference", "complement"]) opcional(p.delivery_address, k, "delivery_address.");
  }
  if (!Array.isArray(p.items) || !p.items.length) e.push("items: lista obrigatória");
  if (!Array.isArray(p.payment_types) || !p.payment_types.length) e.push("payment_types: lista obrigatória");
  for (const [i, it] of (p.items || []).entries()) {
    const o = `items[${i}].`;
    so(it, o, ["integration_code", "desc_item", "quantity", "unit_price", "notes", "choice_items", "id_store_waiter"]);
    texto(it, "integration_code", o); texto(it, "desc_item", o); opcional(it, "notes", o); num(it, "unit_price", o);
    if (!Number.isInteger(it.quantity) || it.quantity < 1) e.push(`${o}quantity: inteiro >= 1`);
    if (it.choice_items === undefined) continue;
    if (!Array.isArray(it.choice_items)) { e.push(`${o}choice_items: lista obrigatória`); continue; }
    for (const [k, c] of it.choice_items.entries()) {
      const oc = `${o}choice_items[${k}].`;
      so(c, oc, ["integration_code", "desc_item_choice", "aditional_price", "quantity", "notes"]);
      texto(c, "integration_code", oc); texto(c, "desc_item_choice", oc); opcional(c, "notes", oc); num(c, "aditional_price", oc);
      if (!Number.isInteger(c.quantity) || c.quantity < 1) e.push(`${oc}quantity: inteiro >= 1`);
    }
  }
  for (const [i, pg] of (p.payment_types || []).entries()) {
    const o = `payment_types[${i}].`;
    so(pg, o, ["code", "amount", "change_for", "complement", "type"]);
    texto(pg, "code", o); opcional(pg, "complement", o); num(pg, "amount", o); num(pg, "change_for", o);
  }
  if (e.length) return { codigo: 902, msg: e.join("; ") };
  if (p.order_id.length > 40) return { codigo: 922, msg: "order_id com mais de 40 caracteres" };

  if (!lojas.includes(p.cod_store)) return { codigo: 906, msg: `cod_store ${p.cod_store} não encontrado` };
  if (!p.customer.phone.trim()) return { codigo: 924 };
  if (entrega) {
    const a = p.delivery_address;
    const falta = ["country", "state", "city", "district", "street_name", "street_number"].filter((k) => !a[k].trim());
    if (falta.length) return { codigo: 923, msg: `endereço sem ${falta.join(", ")}` };
    if (cepObrigatorio && !a.postal_code) return { codigo: 923, msg: "endereço sem postal_code" };
    if (!/^[A-Z]{2}$/.test(a.state)) return { codigo: 923, msg: "UF inválida" };
    if (!CIDADES.includes(a.city)) return { codigo: 927 };
    if (a.postal_code && !/^\d{8}$/.test(a.postal_code)) return { codigo: 923, msg: "CEP inválido" };
    const c = a.coordinates;
    if (c && (typeof c.latitude !== "number" || typeof c.longitude !== "number")) return { codigo: 923, msg: "coordenadas inválidas" };
  }
  for (const pg of p.payment_types) {
    if (!PAGAMENTOS.includes(pg.code)) return { codigo: 930, msg: `pagamento ${pg.code} não encontrado` };
    if (pg.type !== undefined && !["ONLINE", "OFFLINE"].includes(pg.type)) return { codigo: 902, msg: "type inválido" };
    if (pg.change_for && pg.code !== "DIN") return { codigo: 902, msg: "troco só em dinheiro" };
  }
  const itens = p.items.map((it) => ({ ...it, choice_items: it.choice_items || [] }));
  if (!codigoLivre) for (const it of itens) {
    const comps = cardapio.get(it.integration_code);
    if (!comps) return { codigo: 919, msg: `item ${it.integration_code} (${it.desc_item}) não está no cardápio` };
    if (comps.size && !it.choice_items.length) return { codigo: 919, msg: `item ${it.integration_code} exige complemento` };
    for (const c of it.choice_items)
      if (!comps.has(c.integration_code) && !(c.integration_code.startsWith(it.integration_code + ".") && comps.has(c.integration_code.split(".")[1]))) return { codigo: 919, msg: `complemento ${c.integration_code} não existe no item ${it.integration_code}` };
  }
  const soma = itens.reduce((s, it) => s + it.quantity * (cent(it.unit_price) + it.choice_items.reduce((x, c) => x + c.quantity * cent(c.aditional_price), 0)), 0);
  if (p.total_amount === undefined) return null;
  const esperado = soma - cent(p.total_discount) + cent(p.total_increase || 0) + (entrega ? cent(om.delivery_fee) : 0);
  if (esperado !== cent(p.total_amount)) return { codigo: 919, msg: `total não fecha: calculado ${esperado / 100}, recebido ${p.total_amount}` };
  const pago = p.payment_types.reduce((s, x) => s + cent(x.amount), 0);
  if (pago !== cent(p.total_amount)) return { codigo: 919, msg: `pagamentos somam ${pago / 100}, total ${p.total_amount}` };
  return null;
}

// opções: parceiros: { idPartner: { secret, lojas: [cod_store] } }, comNumero (sale_number na resposta), cepObrigatorio, codigoLivre (não confere cardápio),
//         cardapio: Map(item -> Set(complementos)), webhookUrl, escala (1 = tempo real)
export async function iniciarSaipos({ parceiros, cardapio, comNumero = false, cepObrigatorio = false, codigoLivre = false, webhookUrl = null, escala = 1, porta = 0 }) {
  const m = {
    tokens: new Map(), logins: 0, recusas: [], chamadas: [], pedidos: new Map(), processando: new Set(), webhookUrl, venda: 1000,
    fila: [],
    // roteiro da próxima chamada em `caminho`:
    //   {codigo}                 responde o erro 9xx (920/926/928/929 seguram o pedido, como na doc)
    //   {http, corpo}            resposta crua (ex.: 503 com HTML)
    //   {atrasoS, quando}        demora; quando = "depois" (importa e atrasa a resposta) ou "antes" (fica processando: 921)
    //   {formato}                outro corpo de erro: função (codigo) => objeto ou texto
    proxima(caminho, ...r) { for (const x of r) m.fila.push({ caminho, ...x }); },
    corpos: (caminho) => m.chamadas.filter((c) => c.caminho === caminho).map((c) => c.corpo),
    async evento(event, order_id, extra = {}) {
      if (!EVENTOS.includes(event) && !extra.forcar) throw new Error("evento desconhecido: " + event);
      const { forcar: _, ...resto } = extra;
      const r = await fetch(m.webhookUrl, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event, order_id, cod_store: m.pedidos.get(order_id)?.pedido.cod_store, ...resto }),
      });
      return { status: r.status, corpo: await r.json() };
    },
    fechar: () => new Promise((ok) => { srv.closeAllConnections(); srv.close(ok); }),
  };

  const tratar = async (caminho, corpo, auth, ordem) => {
    const erro = (codigo, msg = TEXTOS[codigo]) => {
      const c = ordem?.formato ? ordem.formato(codigo)
        : { type: "order", errorCode: codigo, dateTime: new Date().toISOString(), errorMessage: msg, guidRequest: crypto.randomUUID() };
      return [ordem?.http || HTTP[codigo] || 400, c];
    };
    if (ordem?.http && !ordem.codigo) return [ordem.http, ordem.corpo ?? ""];

    if (caminho === "/auth") {
      m.logins++;
      const id = corpo?.idPartner;
      if (!parceiros[id] || corpo.secret !== parceiros[id].secret) return erro(901, "credenciais inválidas");
      m.tokens.set(id, `tok-falso-${id}-${m.logins}`);
      return [200, { token: m.tokens.get(id) }];
    }
    if (caminho !== "/order" && caminho !== "/cancel-order") return [404, { errorMessage: "rota" }];
    const dono = [...m.tokens].find(([, tk]) => tk === auth)?.[0];
    if (!dono || ordem?.codigo === 901) return erro(901);
    const { lojas } = parceiros[dono];

    if (caminho === "/cancel-order") {
      if (ordem?.codigo) return erro(ordem.codigo);
      const reg = m.pedidos.get(corpo?.order_id);
      if (!lojas.includes(corpo?.cod_store)) return erro(906);
      if (!reg || reg.pedido.cod_store !== corpo.cod_store) return erro(914);
      reg.situacao = "cancelado";
      return [200, { status: true }];
    }

    const invalido = validarPedido(corpo, { lojas, cardapio, cepObrigatorio, codigoLivre });
    if (invalido) { m.recusas.push(invalido); return erro(invalido.codigo, invalido.msg); }
    if (m.processando.has(corpo.order_id)) return erro(921);
    if (m.pedidos.has(corpo.order_id)) return erro(904);
    if (ordem?.codigo && !SEGURADOS.has(ordem.codigo)) return erro(ordem.codigo);
    if (ordem?.atrasoS && ordem.quando === "antes") {
      m.processando.add(corpo.order_id); await dormir(ordem.atrasoS * 1000 * escala); m.processando.delete(corpo.order_id);
    }
    const reg = { pedido: corpo, sale_number: ++m.venda, situacao: ordem?.codigo ? "segurado" : "importado" };
    m.pedidos.set(corpo.order_id, reg);
    return ordem?.codigo ? erro(ordem.codigo) : [200, comNumero ? { sale_number: reg.sale_number } : {}];
  };

  const srv = createServer(async (req, res) => {
    let bruto = ""; for await (const p of req) bruto += p;
    let corpo; try { corpo = JSON.parse(bruto); } catch { corpo = undefined; }
    const caminho = req.url;
    m.chamadas.push({ caminho, corpo, auth: req.headers.authorization });
    const i = m.fila.findIndex((x) => x.caminho === caminho);
    const ordem = i >= 0 ? m.fila.splice(i, 1)[0] : null;
    let [status, saida] = req.method === "POST" ? await tratar(caminho, corpo, req.headers.authorization, ordem) : [405, {}];
    if (ordem?.atrasoS && ordem.quando !== "antes") await dormir(ordem.atrasoS * 1000 * escala);
    const cru = typeof saida === "string";
    res.writeHead(status, { "Content-Type": cru ? "text/html" : "application/json" });
    res.end(cru ? saida : JSON.stringify(saida));
  });
  await new Promise((ok) => srv.listen(porta, "127.0.0.1", ok));
  m.url = `http://127.0.0.1:${srv.address().port}`;
  return m;
}
