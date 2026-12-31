// Envia (ou cancela) um pedido do site no PDV Saipos (API de Pedidos).
// Chamada pelo banco (trigger pedidos_saipos_disparar via pg_net) com o header x-internal-key.
// Credenciais no Vault, lidas pela função integracao_segredos() (só service_role).
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

type Segredos = Record<string, string>;
const json = (dados: unknown, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json" } });
const n = (v: unknown) => Math.round(Number(v || 0) * 100) / 100;

// "5130776.3803080" -> item 5130776, complemento 3803080
function partes(codigo: string | null | undefined) {
  if (!codigo) return { item: null, choice: null };
  const [item, choice] = String(codigo).split(".");
  return { item: item || null, choice: choice || null };
}

// Na Saipos cada integração (app + loja) tem o próprio idPartner, e o token vale para aquela loja.
// Com SAIPOS_ID_PARTNER_<SLUG> no Vault (ex.: SAIPOS_ID_PARTNER_ASA_SUL; SAIPOS_SECRET_<SLUG> se a senha também for
// outra) o pedido usa a credencial da própria loja. Sem isso, a global.
type Credencial = { idPartner: string; secret: string; cacheToken: string; codStore: string };
function credencial(p: any, s: Segredos): Credencial {
  const global = { idPartner: s.SAIPOS_ID_PARTNER, secret: s.SAIPOS_SECRET, cacheToken: "saipos" };
  const proprio = p.lojas?.saipos_cod_store as string | null | undefined;
  const sufixo = String(p.lojas?.slug || "").toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  const idProprio = sufixo ? s[`SAIPOS_ID_PARTNER_${sufixo}`] : undefined;
  if (!proprio) {
    // sem COD. LOJA próprio o pedido vai para a loja padrão: o token também tem de ser o dela
    if (idProprio) console.warn(`saipos: SAIPOS_ID_PARTNER_${sufixo} ignorado, falta lojas.saipos_cod_store`);
    return { ...global, codStore: s.SAIPOS_COD_STORE };
  }
  if (!idProprio) {
    if (proprio !== s.SAIPOS_COD_STORE) console.warn(`saipos: loja ${sufixo} com COD. LOJA próprio e idPartner global (falta SAIPOS_ID_PARTNER_${sufixo})`);
    return { ...global, codStore: proprio };
  }
  return {
    idPartner: idProprio, secret: s[`SAIPOS_SECRET_${sufixo}`] || s.SAIPOS_SECRET, codStore: proprio,
    cacheToken: idProprio === s.SAIPOS_ID_PARTNER ? "saipos" : `saipos:${idProprio}`,
  };
}

// Cada login novo invalida o token anterior, então o token fica salvo (um por idPartner) e é reaproveitado.
async function novoToken(s: Segredos, c: Credencial) {
  const r = await fetch(`${s.SAIPOS_BASE_URL}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idPartner: c.idPartner, secret: c.secret }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error(`Falha no login Saipos (${r.status}): ${JSON.stringify(j)}`);
  await db.from("integracao_tokens").upsert({ nome: c.cacheToken, token: j.token, atualizado_em: new Date().toISOString() });
  return j.token as string;
}

// Códigos da tabela "Códigos de erro" da doc (saipos-docs-order-api.readme.io) que mudam o tratamento.
// O formato do corpo de erro não está na doc: procura o código nos campos mais prováveis, no nome técnico
// e, por último, no texto em português da descrição.
const NOMES_ERRO: Record<string, string> = {
  AUTHENTICATION: "901", INVALID_DATA: "902", ORDER_ALREADY_EXISTS: "904", COD_STORE_NOT_FOUND: "906",
  SALE_WITHOU_ORDER_ID: "914",   // (sic) é assim na doc
  SAIPOS_AUTHORIZATION_REQUIRED: "917", INVALID_ORDER: "919", NO_CASHIER_OPEN: "920", ALREADY_PROCESSING: "921",
  VALUE_TOO_LONG: "922", BAD_ADDRESS: "923", BAD_PHONE: "924", SAIPOS_BAD_GATEWAY: "925",
  SAIPOS_INTERNAL_SERVER_ERROR: "925", MORE_THAN_ONE_CASHIER: "926", CITY_NOT_FOUND: "927",
  DISTRICT_INSERT_EXCEED_TIME: "928", STORE_DISTRICT_DIVIDED: "929", PAYMENT_TYPE_NOT_FOUND: "930",
  STORE_PARTNER_SALE_DISABLED: "935", PARTNER_NOT_AUTHORIZED: "936", ORDER_IS_STALE: "937",
  ORDER_NOT_IMPORTED_BY_RESTAURANT: "938", CONTINGENCY: "950",
};
const TEXTOS_ERRO: [RegExp, string][] = [
  [/j[áa] importado/i, "904"], [/n[ãa]o existe pedido com esse identificador/i, "914"], [/sendo processado/i, "921"], [/muito antigo/i, "937"], [/sem caixa aberto/i, "920"],
];
function codigoErro(j: any, bruto: string): string | null {
  const campos = [j?.errorCode, j?.error_code, j?.code, j?.codigo, j?.error?.code, j?.errors?.[0]?.code, j?.data?.code];
  for (const c of campos) if (c != null && /^9\d\d$/.test(String(c).trim())) return String(c).trim();
  for (const [nome, cod] of Object.entries(NOMES_ERRO)) if (new RegExp(`\\b${nome}\\b`).test(bruto)) return cod;
  const m = bruto.match(/"(?:error_?code|code|codigo|errorCode|status_?code)"\s*:\s*"?(9\d\d)\b/i);
  if (m) return m[1];
  for (const [re, cod] of TEXTOS_ERRO) if (re.test(bruto)) return cod;
  return null;
}

// POST na Saipos com o token salvo. Se for recusado por token (401 ou erro 901), lê o token de novo
// (outra chamada pode ter renovado) ou renova UMA vez: a doc avisa que muitos logins bloqueiam o /auth.
// ok = a Saipos aceitou: HTTP 2xx e o corpo não diz status:false.
async function saiposPost(s: Segredos, c: Credencial, caminho: string, corpo: unknown) {
  const { data } = await db.from("integracao_tokens").select("token").eq("nome", c.cacheToken).maybeSingle();
  let renovou = false;
  let t = data?.token as string | undefined;
  if (!t) { t = await novoToken(s, c); renovou = true; }
  for (let tentativa = 1; ; tentativa++) {
    const r = await fetch(`${s.SAIPOS_BASE_URL}${caminho}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: String(t) },
      body: JSON.stringify(corpo),
      // sem resposta em 15 s: conta como erro; o reenvio automático tenta de novo e, se a Saipos
      // já tinha importado, responde 904 e o pedido fica como enviado (não duplica)
      signal: AbortSignal.timeout(15000),
    });
    const bruto = await r.text().catch(() => "");
    let j: any = {};
    try { j = bruto ? JSON.parse(bruto) : {}; } catch { j = {}; }
    if (j === null || typeof j !== "object") j = {};
    const ok = r.ok && j.status !== false;
    const codigo = ok ? null : codigoErro(j, bruto);
    const recusouToken = r.status === 401 || codigo === "901";
    if (!recusouToken || tentativa >= 3) return { r, ok, j, bruto, codigo };
    await new Promise((fim) => setTimeout(fim, 300 + Math.random() * 700));
    const { data: atual } = await db.from("integracao_tokens").select("token").eq("nome", c.cacheToken).maybeSingle();
    if (atual?.token && atual.token !== t) t = atual.token;
    else if (!renovou) { t = await novoToken(s, c); renovou = true; }
    else return { r, ok, j, bruto, codigo };
  }
}

async function montarItens(itens: any[]) {
  const tamanhos = new Set<string>(), sabores = new Set<string>(), produtos = new Set<string>();
  for (const i of itens) {
    if (i.tipo === "pizza") {
      tamanhos.add(i.detalhes.tamanho);
      (i.detalhes.sabores || []).forEach((s: any) => sabores.add(s.slug));
    } else {
      produtos.add(i.detalhes.slug);
      (i.detalhes.escolhas || []).forEach((e: any) => produtos.add(e.slug));
    }
  }
  const [{ data: tams, error: eT }, { data: sabs, error: eS }, { data: prods, error: eP }] = await Promise.all([
    db.from("tamanhos").select("id, slug, codigo_saipos").in("slug", [...tamanhos]),
    db.from("sabores").select("id, slug, codigo_saipos, sabor_precos(tamanho_id, codigo_saipos)").in("slug", [...sabores]),
    db.from("produtos").select("slug, codigo_saipos").in("slug", [...produtos]),
  ]);
  // sem o cardápio não dá para saber os códigos: não manda nada. Vira erro comum e o reprocessar tenta de novo
  const erroLeitura = eT || eS || eP;
  if (erroLeitura) {
    console.error("saipos-enviar cardápio", erroLeitura.message);
    throw new Error("Falha ao ler o cardápio no banco, nada foi enviado à Saipos. Nova tentativa automática.");
  }
  const tamPorSlug = Object.fromEntries((tams || []).map((t) => [t.slug, t]));
  const sabPorSlug = Object.fromEntries((sabs || []).map((s) => [s.slug, s]));
  const prodPorSlug = Object.fromEntries((prods || []).map((p) => [p.slug, p]));

  // itens e opções sem codigo_saipos: seguem com o nosso slug, mas são listados para conferência
  const faltando = new Set<string>();
  const lista = itens.map((i) => {
    const d = i.detalhes || {};
    if (i.tipo === "pizza") {
      const tam = tamPorSlug[d.tamanho];
      const fracao = (d.sabores || []).length > 1 ? `1/${d.sabores.length} ` : "";
      let itemCod: string | null = null;
      const choice_items = (d.sabores || []).map((s: any) => {
        const sab = sabPorSlug[s.slug];
        const cod = sab?.sabor_precos?.find((p: any) => p.tamanho_id === tam?.id)?.codigo_saipos || sab?.codigo_saipos;
        const p = partes(cod);
        itemCod ??= p.item;
        if (!p.choice) faltando.add(s.nome);
        return { integration_code: p.choice || s.slug, desc_item_choice: fracao + s.nome, aditional_price: 0, quantity: 1, notes: "" };
      });
      if (!itemCod && !tam?.codigo_saipos) faltando.add(d.tamanho_nome || d.tamanho);
      return {
        integration_code: itemCod || tam?.codigo_saipos || d.tamanho,
        desc_item: i.nome,
        quantity: i.quantidade,
        unit_price: n(i.preco_unitario),
        notes: d.observacao || "",
        choice_items,
      };
    }
    const p = partes(prodPorSlug[d.slug]?.codigo_saipos);
    if (!p.item) faltando.add(i.nome);
    for (const e of d.escolhas || []) if (!prodPorSlug[e.slug]?.codigo_saipos) faltando.add(e.nome);
    const choice_items = [
      ...(p.choice ? [{ integration_code: p.choice, desc_item_choice: i.nome, aditional_price: 0, quantity: 1, notes: "" }] : []),
      ...(d.escolhas || []).map((e: any) => ({
        integration_code: prodPorSlug[e.slug]?.codigo_saipos || e.slug,
        desc_item_choice: e.nome, aditional_price: 0, quantity: 1, notes: "",
      })),
    ];
    return {
      integration_code: p.item || d.slug,
      desc_item: i.nome,
      quantity: i.quantidade,
      unit_price: n(i.preco_unitario),
      notes: d.observacao || "",
      choice_items,
    };
  });
  const nomes = [...faltando];
  const semCodigo = nomes.length ? (nomes.slice(0, 5).join(", ") + (nomes.length > 5 ? ` e mais ${nomes.length - 5}` : "")) : null;
  return { itens: lista, semCodigo };
}

const brl = (v: number) => "R$ " + n(v).toFixed(2).replace(".", ",");

function pagamento(p: any) {
  const total = n(p.total);
  if (p.pagamento === "dinheiro") {
    // Doc (Formas de pagamento): change_for é "quanto de troco precisa ser enviado com o motoboy",
    // ou seja o valor do troco a devolver (nota do cliente menos o total), não a nota. A nota vai nas observações.
    const troco = p.troco_para != null && n(p.troco_para) > total ? n(n(p.troco_para) - total) : 0;
    return [{ code: "DIN", amount: total, change_for: troco, complement: "", type: "OFFLINE" }];
  }
  // O site não pergunta crédito/débito nem bandeira: vai como cartão genérico (no PDV aparece "Débito (Visa)"
  // por padrão) e as observações avisam para conferir na maquininha. Com essa informação no checkout dá para
  // mandar CRE/DEB com complement da bandeira, como pede a homologação.
  if (p.pagamento === "cartao_entrega") return [{ code: "CARD", amount: total, change_for: 0, complement: "", type: "OFFLINE" }];
  // pix (e futuros pagamentos online) já pagos no site
  return [{ code: "PARTNER_PAYMENT", amount: total, change_for: 0, complement: p.pagamento === "pix" ? "pix" : "", type: "ONLINE" }];
}

// "01/01 20:30" no horário de Brasília
function dataHoraBR(iso: string) {
  const f = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(iso));
  const v = (t: string) => f.find((x) => x.type === t)?.value || "";
  return `${v("day")}/${v("month")} ${v("hour")}:${v("minute")}`;
}

// comparação da x-internal-key em tempo constante (SHA-256 dos dois lados, igualdade byte a byte)
async function chaveConfere(recebida: string | null, esperada: string): Promise<boolean> {
  if (!recebida || !esperada) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(recebida)), crypto.subtle.digest("SHA-256", enc.encode(esperada))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function montarPedido(p: any, cred: Credencial) {
  const { itens, semCodigo } = await montarItens(p.pedido_itens || []);
  const e = p.endereco || {};
  const entrega = p.tipo_entrega === "entrega";
  // Pix pago depois: a hora do pagamento é quando o pedido passa a valer (evita o 937 "pedido antigo")
  const inicio = p.pagamento === "pix" && p.pago_em ? p.pago_em : p.criado_em;
  const previsao = p.agendado_para || new Date(new Date(inicio).getTime() + (p.tempo_max || 60) * 60000).toISOString();
  const total = n(p.total);
  const notas = [
    // critério de homologação: data e hora do agendamento nas observações
    p.agendado_para ? `AGENDADO PARA ${dataHoraBR(p.agendado_para)}` : null,
    // o PDV não reconhece esses itens pelo código: quem recebe precisa conferir pelo nome
    semCodigo ? `ITEM SEM CÓDIGO SAIPOS: ${semCodigo}` : null,
    // sem código próprio na Saipos, o pedido cai no PDV padrão: avisa qual loja atende
    p.lojas?.nome && !p.lojas?.saipos_cod_store ? `LOJA: ${p.lojas.nome.toUpperCase()}` : null,
    p.observacoes,
    p.pagamento === "dinheiro" && p.troco_para != null && n(p.troco_para) > total
      ? `Troco para ${brl(p.troco_para)} (levar ${brl(n(p.troco_para) - total)} de troco)` : null,
    p.pagamento === "cartao_entrega" ? "Cartão na entrega: crédito ou débito, conferir na maquininha" : null,
    p.taxa_a_confirmar ? "ATENÇÃO: taxa de entrega a confirmar (endereço aproximado)." : null,
    p.cupom_codigo ? `Cupom: ${p.cupom_codigo}` : null,
    n(p.cashback_usado) > 0 ? `Cashback usado: ${brl(p.cashback_usado)}` : null,
  ].filter(Boolean).join(" | ");
  const pedido: Record<string, unknown> = {
    order_id: p.id,
    display_id: String(p.numero),
    cod_store: cred.codStore,
    created_at: new Date(inicio).toISOString(),
    notes: notas,
    total_increase: 0,
    // itens − desconto − cashback + taxa = total (o cashback do Clube entra como desconto no PDV)
    total_discount: n(n(p.desconto) + n(p.cashback_usado)),
    total_amount: total,
    customer: {
      id: p.cliente_telefone,
      name: p.cliente_nome,
      phone: p.cliente_telefone,
      ...(p.cliente_email ? { email: p.cliente_email } : {}),
    },
    order_method: {
      mode: entrega ? "DELIVERY" : "TAKEOUT",
      ...(entrega ? { delivery_by: "RESTAURANT", delivery_fee: n(p.taxa_entrega) } : {}),
      scheduled: !!p.agendado_para,
      delivery_date_time: new Date(previsao).toISOString(),
    },
    items: itens,
    payment_types: pagamento(p),
  };
  if (entrega) {
    pedido.delivery_address = {
      country: "BR",
      state: e.uf || "",
      city: e.cidade || "",
      district: e.bairro || "",
      street_name: e.rua || "",
      street_number: String(e.numero || ""),
      postal_code: String(e.cep || "").replace(/\D/g, ""),
      reference: e.referencia || "",
      complement: e.complemento || "",
      ...(e.lat && e.lng ? { coordinates: { latitude: Number(e.lat), longitude: Number(e.lng) } } : {}),
    };
  }
  return { pedido, semCodigo };
}

// Códigos que a doc marca como "tratamento interno": a Saipos segura o pedido e importa sozinha
// quando a loja abre o caixa, escolhe o caixa ou escolhe o bairro. Não reenviar (daria 904 ou duplicado).
const PENDENTE_NA_LOJA: Record<string, string> = {
  "920": "abrir o caixa", "926": "escolher o caixa", "928": "escolher o bairro", "929": "escolher o bairro",
};
// Erros que não se resolvem tentando de novo: vai direto para esgotado e a equipe é avisada.
const DEFINITIVOS = new Set(["902", "906", "917", "919", "922", "923", "924", "927", "930", "935", "936", "937"]);
const MAX_TENTATIVAS = 6;

const MAX_CANCELAMENTOS = 4;
// respostas 921 seguidas (1 por minuto) antes de avisar a equipe
const MAX_921 = 10;

// O banco (0021) marca o pedido como saipos_cancel_status = 'pendente', conta as tentativas e repete.
// Aqui só se chama a Saipos e se grava o resultado, sempre condicionado a 'pendente': se o webhook
// confirmar o cancelamento nesse meio tempo ('feito'), a resposta atrasada não estraga nada.
async function cancelar(p: any, s: Segredos) {
  const gravar = (patch: Record<string, unknown>) =>
    db.from("pedidos").update(patch).eq("id", p.id).eq("saipos_cancel_status", "pendente");
  const tentativa = p.saipos_cancel_tentativas || 1;
  const cred = credencial(p, s);
  try {
    const { r, ok, j, bruto, codigo } = await saiposPost(s, cred, "/cancel-order", { order_id: p.id, cod_store: cred.codStore });
    if (!ok) {
      const jaCancelado = /j[áa] (foi |est[áa] |se encontra )?cancelad/i.test(bruto);
      // envio que ficou sem resposta e a Saipos diz que não tem o pedido: confere mais uma vez (pode ainda
      // estar entrando) e encerra. Se um evento provar depois que ele entrou, o banco volta a cancelar.
      const naoExiste = codigo === "914" || codigo === "938";
      if (naoExiste && p.saipos_status !== "enviado" && tentativa >= 2) {
        const { error } = await gravar({ saipos_cancel_status: null, saipos_erro: "Pedido cancelado. A Saipos confirmou que ele não entrou no PDV." })
          .in("saipos_status", ["erro", "enviando"]);
        if (error) console.error("saipos-cancelar gravar", p.id, error.message);
        return json({ ok: true, nao_estava_na_saipos: true });
      }
      if (!jaCancelado) throw new Error(`Saipos ${r.status}${codigo ? ` (${codigo})` : ""}: ${j.errorMessage || j.message || bruto.slice(0, 300) || "sem corpo"}`);
    }
    // cancelou, então estava lá: 'enviado' + 'feito'
    const { error } = await gravar({ saipos_cancel_status: "feito", saipos_erro: null, ...(p.saipos_status !== "manual" ? { saipos_status: "enviado" } : {}) });
    if (error) console.error("saipos-cancelar gravar", p.id, error.message);   // segue pendente: a rotina repete
    return json({ ok: true, cancelado: true });
  } catch (err) {
    const msg = `Cancelamento na Saipos falhou (tentativa ${tentativa}): ${String((err as Error)?.message || err)}`.slice(0, 1000);
    console.error("saipos-cancelar", p.id, msg);
    // o reprocessar tenta de novo em 2, 4 e 8 min; depois disso a equipe recebe o aviso
    await gravar({ saipos_erro: msg, ...(tentativa >= MAX_CANCELAMENTOS ? { saipos_cancel_status: "esgotado" } : {}) });
    return json({ ok: false, erro: msg }, 502);
  }
}

// grava o resultado do envio sem nunca cobrir 'enviado' nem 'manual' (só sai de 'enviando' ou 'erro')
async function gravarFalha(id: string, patch: Record<string, unknown>) {
  await db.from("pedidos").update(patch).eq("id", id).in("saipos_status", ["enviando", "erro"]);
}

// sucesso: vale sobre qualquer estado, menos 'manual' (a equipe já lançou à mão: isso é pedido em dobro)
async function gravarSucesso(p: any, patch: Record<string, unknown>, saleNumber: string | null) {
  const { data } = await db.from("pedidos").update(patch).eq("id", p.id).neq("saipos_status", "manual").select("id");
  if (data?.length) return true;
  const { data: agora } = await db.from("pedidos").select("saipos_status").eq("id", p.id).maybeSingle();
  if (agora?.saipos_status === "manual") {
    await db.from("pedidos").update({
      saipos_sale_number: saleNumber,
      saipos_erro: `DUPLICADO: este pedido foi lançado à mão e também entrou na Saipos${saleNumber ? ` (nº ${saleNumber})` : ""}. Cancele um dos dois no PDV.`,
    }).eq("id", p.id).eq("saipos_status", "manual");
  }
  return false;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ erro: "método" }, 405);
  const { data: s, error: errS } = await db.rpc("integracao_segredos");
  if (errS || !s) return json({ erro: "segredos" }, 500);
  if (!s.SAIPOS_INTERNAL_KEY || !(await chaveConfere(req.headers.get("x-internal-key"), s.SAIPOS_INTERNAL_KEY))) return json({ erro: "não autorizado" }, 401);

  const { pedido_id, acao = "enviar" } = await req.json().catch(() => ({}));
  if (!pedido_id) return json({ erro: "pedido_id" }, 400);
  const { data: p, error } = await db.from("pedidos").select("*, pedido_itens(*), lojas(nome, slug, saipos_cod_store)").eq("id", pedido_id).maybeSingle();
  if (error) {
    // falha de leitura: nada foi enviado e o pedido segue 'enviando' (ou o cancelamento 'pendente'); a rotina de 1 min repete
    console.error("saipos-enviar ler pedido", pedido_id, error.message);
    return json({ erro: "Falha ao ler o pedido no banco." }, 503);
  }
  if (!p) return json({ erro: "pedido não encontrado" }, 404);
  if (acao === "cancelar") {
    // cancelado no próprio PDV (webhook), já cancelado lá ou nunca entrou na Saipos: nada a cancelar
    if (p.status !== "cancelado" || p.cancelado_origem === "saipos" || p.saipos_cancel_status !== "pendente") return json({ ok: true, nada_a_cancelar: true });
    return cancelar(p, s);
  }
  // só envia o que está liberado para envio. 'enviado' (já está no PDV), 'manual' (a equipe lançou à mão)
  // e 'erro' (o reprocessar devolve para 'enviando' na hora certa) não saem daqui.
  if (p.saipos_status === "enviado") return json({ ok: true, ja_enviado: true });
  if (p.saipos_status !== "enviando") return json({ ok: true, nao_enviado: p.saipos_status ?? "sem liberação" });
  // cancelado antes de ir para o PDV: não envia
  if (p.status === "cancelado") {
    if ((p.saipos_tentativas || 0) > 0 || (p.saipos_921 || 0) > 0) {
      // um envio anterior pode ter entrado: o cancelamento continua pendente e a rotina o manda em 3 min
      await gravarFalha(p.id, { saipos_status: "erro", saipos_erro: "Pedido cancelado antes do reenvio. Um envio anterior pode ter entrado: o cancelamento vai para a Saipos." });
    } else {
      await gravarFalha(p.id, { saipos_cancel_status: null, saipos_erro: "Pedido cancelado antes do envio à Saipos (não foi enviado)." });
    }
    return json({ ok: true, nao_enviado: "cancelado" });
  }

  const tentativas = (p.saipos_tentativas || 0) + 1;
  let corpo: unknown = null;
  try {
    const cred = credencial(p, s);
    const { pedido, semCodigo } = await montarPedido(p, cred);
    corpo = pedido;
    if (semCodigo && !p.saipos_sem_codigo) {
      // grava uma vez por pedido (o banco avisa a equipe); não mexe no status nem no erro do envio
      const { error: errC } = await db.from("pedidos").update({ saipos_sem_codigo: semCodigo }).eq("id", p.id).is("saipos_sem_codigo", null);
      if (errC) console.error("saipos-enviar sem código", p.id, errC.message);
    }
    const { r, ok, j, bruto, codigo } = await saiposPost(s, cred, "/order", corpo);
    const agoraIso = new Date().toISOString();

    // 921: a Saipos ainda está processando este order_id. Não é falha: não conta tentativa,
    // fica em 'erro' só para o reprocessar consultar de novo em 1 min (se já entrou, vem 904 = sucesso).
    // Com MAX_921 respostas dessas o pedido está preso: vai para esgotado e o banco avisa a equipe.
    if (!ok && codigo === "921") {
      const vezes = (p.saipos_921 || 0) + 1;
      const preso = vezes >= MAX_921;
      console.info("saipos-enviar 921", p.numero, vezes);
      await gravarFalha(p.id, {
        saipos_status: "erro", saipos_921: vezes,
        saipos_erro: preso
          ? `A Saipos respondeu ${vezes} vezes que ainda está processando este pedido (921). Confira no PDV se ele entrou; se não entrou, lance à mão.`
          : "A Saipos ainda está processando este pedido (921). Nova verificação automática em 1 min.",
        ...(preso ? { saipos_tentativas: Math.max(p.saipos_tentativas || 0, MAX_TENTATIVAS) } : {}),
      });
      return json({ ok: true, em_processamento: true });
    }

    let aviso: string | null = null;
    if (!ok && codigo === "904") aviso = "Já estava na Saipos (904): o envio anterior tinha entrado.";
    else if (!ok && codigo && PENDENTE_NA_LOJA[codigo]) aviso = `Na Saipos, aguardando a loja ${PENDENTE_NA_LOJA[codigo]} no PDV (${codigo}).`;
    else if (!ok) {
      const det = j.errorMessage || j.message || bruto.slice(0, 300) || "sem corpo";
      const e = new Error(`Saipos ${r.status}${codigo ? ` (${codigo})` : ""}: ${det}`) as Error & { codigo?: string | null };
      e.codigo = codigo;
      throw e;
    }

    const sale = j.sale_number != null ? String(j.sale_number) : null;
    const patch: Record<string, unknown> = {
      saipos_status: "enviado",
      saipos_enviado_em: agoraIso,
      saipos_erro: aviso,
      saipos_tentativas: tentativas,
      saipos_921: 0,
    };
    if (sale) patch.saipos_sale_number = sale;   // no 904 não vem número: mantém o que já houver
    const gravou = await gravarSucesso(p, patch, sale);
    // rastro do envio (sem dados pessoais): pedido, valor e desconto enviados ao PDV
    const c = corpo as Record<string, unknown>;
    console.info("saipos-enviar ok", JSON.stringify({ pedido: p.numero, codigo, sale_number: sale, total_amount: c.total_amount, total_discount: c.total_discount, gravou }));
    if (!gravou) return json({ ok: true, duplicado_manual: true }, 200);
    // cancelado enquanto o envio estava em andamento: ao gravar 'enviado' o próprio banco dispara o cancelamento (0021)
    return json({ ok: true, saipos: j, codigo });
  } catch (err) {
    const codigo = (err as { codigo?: string | null })?.codigo ?? null;
    let msg = String((err as Error)?.message || err);
    if ((err as Error)?.name === "TimeoutError") msg = "A Saipos não respondeu em 15 s. Nova tentativa automática (se tiver entrado, a Saipos avisa e o pedido fica como enviado).";
    let tent = tentativas;
    if (codigo === "937") {
      msg = "A Saipos recusou por ser um pedido antigo (937). Lance no PDV à mão e marque \"Lancei no PDV\" no painel.";
      tent = Math.max(tentativas, MAX_TENTATIVAS);
    } else if (codigo && DEFINITIVOS.has(codigo)) {
      msg = `${msg} | Erro que não se resolve tentando de novo: lance no PDV.`;
      tent = Math.max(tentativas, MAX_TENTATIVAS);
    }
    msg = msg.slice(0, 1000);
    // no log de erro o pedido vai sem cliente/endereço (dados pessoais ficam só no banco)
    const semPessoais = corpo ? { ...(corpo as Record<string, unknown>), customer: "[omitido]", delivery_address: "[omitido]", notes: "[omitido]" } : null;
    console.error("saipos-enviar", p.id, codigo, msg, JSON.stringify(semPessoais));
    // nunca cobre 'enviado' (outro envio já entrou) nem 'manual' (a equipe lançou à mão)
    await gravarFalha(p.id, { saipos_status: "erro", saipos_erro: msg, saipos_tentativas: tent });
    return json({ ok: false, erro: msg, codigo }, 502);
  }
});
