// Substituto em memória do @supabase/supabase-js: só o que as funções saipos-* usam.
// Qualquer método, tabela ou coluna que não exista no banco estoura, para o teste pegar erro de digitação.
// As regras copiam a migração 0021 (tg_pedidos_saipos, tg_pedidos_saipos_disparar, tg_pedidos_saipos_alerta e
// saipos_reprocessar) e a 0023 (integracao_segredos). Se elas mudarem, mudar aqui também: não é o SQL real rodando.
const COLUNAS = {
  pedidos: ["id", "numero", "status", "cliente_nome", "cliente_telefone", "cliente_email", "tipo_entrega", "endereco", "agendado_para",
    "observacoes", "pagamento", "troco_para", "cupom_codigo", "subtotal", "desconto", "taxa_entrega", "taxa_a_confirmar", "total",
    "tempo_min", "tempo_max", "criado_em", "atualizado_em", "pagamento_status", "pago_em", "saipos_status", "saipos_sale_number",
    "saipos_enviado_em", "saipos_erro", "saipos_tentativas", "saipos_cancel_tentativas", "cancelado_origem", "saipos_cancel_status", "saipos_cancel_em",
    "saipos_921", "saipos_sem_codigo", "chave_envio", "loja_id", "cashback_usado"],
  pedido_itens: ["id", "pedido_id", "tipo", "nome", "detalhes", "quantidade", "preco_unitario", "subtotal"],
  lojas: ["id", "slug", "nome", "saipos_cod_store"],
  tamanhos: ["id", "slug", "nome", "fatias", "codigo_saipos"],
  sabores: ["id", "slug", "nome", "codigo_saipos"],
  sabor_precos: ["tamanho_id", "preco", "codigo_saipos"],
  produtos: ["slug", "nome", "tipo", "preco", "disponivel", "categoria", "codigo_saipos"],
  integracao_tokens: ["nome", "token", "atualizado_em"],
  saipos_eventos: ["evento", "pedido_id", "payload", "resultado"],
};
const copia = (v) => structuredClone(v);

export class Banco {
  constructor({ segredos, ...tabelas }) {
    this.segredos = segredos;
    this.t = { pedidos: [], pedido_itens: [], integracao_tokens: [], saipos_eventos: [], ...tabelas };
    this.disparos = []; this.alertas = []; this.falhas = []; this.adiantoMs = 0; this.numero = 100;
  }
  agora() { return new Date(Date.now() + this.adiantoMs); }
  avancarMin(min) { this.adiantoMs += min * 60000; }
  // próxima operação que casar devolve erro (ex.: falhar("sabores","select"))
  falhar(tabela, op, vezes = 1) { this.falhas.push({ tabela, op, vezes }); }
  _falha(tabela, op) {
    const f = this.falhas.find((x) => x.tabela === tabela && x.op === op && x.vezes > 0);
    if (f) f.vezes--;
    return f ? { message: "falha simulada do banco", code: "57014" } : null;
  }
  pedido(id) { return this.t.pedidos.find((p) => p.id === id); }

  inserirPedido(p, itens) {
    const novo = Object.fromEntries(COLUNAS.pedidos.map((c) => [c, null]));
    const iso = this.agora().toISOString();
    Object.assign(novo, { id: crypto.randomUUID(), numero: ++this.numero, status: "recebido", desconto: 0, taxa_entrega: 0, taxa_a_confirmar: false,
      cashback_usado: 0, saipos_tentativas: 0, saipos_cancel_tentativas: 0, saipos_921: 0, criado_em: iso, atualizado_em: iso }, p);
    novo.pagamento_status = ["cartao_entrega", "dinheiro"].includes(novo.pagamento) ? "na_entrega" : "pendente";
    this._antes(novo, null);
    this.t.pedidos.push(novo);
    itens.forEach((i, k) => this.t.pedido_itens.push({ id: this.t.pedido_itens.length + 1 + k, pedido_id: novo.id, ...i }));
    this._depois(novo, null);
    return novo.id;
  }
  // now() da transação e clock_timestamp(), que nunca repete
  _relogio() { this.ultimo = Math.max(this.agora().getTime(), (this.ultimo || 0) + 1); return new Date(this.ultimo).toISOString(); }

  // BEFORE: tg_pedidos_saipos (0021) + checks
  _antes(n, o) {
    if (n.pagamento_status === "pago" && n.pago_em == null) n.pago_em = this.agora().toISOString();
    if (o) {
      if (n.saipos_status === "erro" && ["enviado", "manual"].includes(o.saipos_status))
        Object.assign(n, { saipos_status: o.saipos_status, saipos_tentativas: o.saipos_tentativas, saipos_erro: o.saipos_erro });
      if (n.saipos_status === "manual" && o.saipos_status === "enviado") throw new Error("Este pedido já entrou na Saipos");
      if (n.saipos_tentativas === 0 && o.saipos_tentativas > 0) n.saipos_921 = 0;
    }
    if (n.saipos_status == null && ["pago", "na_entrega"].includes(n.pagamento_status) && n.status !== "cancelado")
      Object.assign(n, { saipos_status: "enviando", saipos_erro: null });
    if (o && n.status === "cancelado" && n.cancelado_origem !== "saipos") {
      const agora = o.status !== "cancelado";
      if ((agora && (n.saipos_status === "enviado" || (n.saipos_status === "erro" && (n.saipos_tentativas > 0 || n.saipos_921 > 0))))
          || (!agora && n.saipos_status === "enviado" && o.saipos_status !== "enviado" && n.saipos_cancel_status !== "feito"))
        Object.assign(n, { saipos_cancel_status: "pendente", saipos_cancel_tentativas: 1, saipos_cancel_em: this._relogio() });
      else if (agora && n.saipos_status === "enviando")
        Object.assign(n, { saipos_cancel_status: "pendente", saipos_cancel_tentativas: 0, saipos_cancel_em: null });
    }
    const check = (c, vs) => { if (n[c] != null && !vs.includes(n[c])) throw new Error(`violates check constraint pedidos_${c}_check: ${n[c]}`); };
    check("saipos_status", ["enviando", "enviado", "erro", "manual"]);
    check("saipos_cancel_status", ["pendente", "feito", "esgotado"]);
    check("cancelado_origem", ["site", "painel", "saipos"]);
  }
  // AFTER: tg_pedidos_saipos_disparar e tg_pedidos_saipos_alerta (0021). `mudou` = colunas do SET (after update of ...)
  _depois(n, o, mudou = []) {
    if (n.saipos_status === "enviando" && o?.saipos_status !== "enviando") this.disparos.push({ pedido_id: n.id, acao: "enviar" });
    else if (o && n.saipos_cancel_status === "pendente" && n.saipos_cancel_em != null && n.saipos_cancel_em !== o.saipos_cancel_em)
      this.disparos.push({ pedido_id: n.id, acao: "cancelar" });
    const vigiadas = ["saipos_status", "saipos_tentativas", "saipos_cancel_tentativas", "saipos_cancel_status", "saipos_erro", "saipos_sem_codigo"];
    if (!o || !mudou.some((c) => vigiadas.includes(c))) return;
    if (n.saipos_status === "erro" && n.status !== "cancelado" && (n.saipos_tentativas ?? 0) >= 6 && (o.saipos_tentativas ?? 0) < 6) this.alertas.push("envio_esgotado");
    else if (n.saipos_cancel_status === "esgotado" && o.saipos_cancel_status !== "esgotado") this.alertas.push("cancelamento_esgotado");
    else if (n.saipos_status === "manual" && n.saipos_erro?.startsWith("DUPLICADO") && o.saipos_erro !== n.saipos_erro) this.alertas.push("duplicado");
    if (o.saipos_sem_codigo == null && n.saipos_sem_codigo != null) this.alertas.push("item_sem_codigo");
  }
  atualizarPedido(id, patch) {
    const i = this.t.pedidos.findIndex((p) => p.id === id), o = this.t.pedidos[i];
    const n = { ...o, ...copia(patch), atualizado_em: this.agora().toISOString() };
    this._antes(n, o); this.t.pedidos[i] = n; this._depois(n, o, Object.keys(patch));
  }
  // saipos_reprocessar (0021): três passos em sequência, cada um com o seu "limit 20"
  reprocessar() {
    const agora = this.agora();
    const min = (iso) => (agora - new Date(iso)) / 60000;
    const janela = (p) => min(p.pago_em ?? p.criado_em) < 360;
    const passo = (ordem, filtro) => this.t.pedidos.filter(filtro).sort((a, b) => a[ordem].localeCompare(b[ordem])).slice(0, 20);

    for (const p of passo("criado_em", (p) => p.saipos_status === "erro" && (p.saipos_tentativas ?? 0) < 6 && p.status !== "cancelado" && janela(p)
        && min(p.atualizado_em) > (p.saipos_erro?.includes("(921)") ? 1 : 2 ** Math.max((p.saipos_tentativas ?? 1) - 1, 0))))
      this.atualizarPedido(p.id, { saipos_status: null });

    for (const p of passo("criado_em", (p) => p.saipos_status === "enviando" && min(p.atualizado_em) > 3 && p.status !== "cancelado" && min(p.criado_em) < 2880)) {
      const t = (p.saipos_tentativas ?? 0) + 1, j = janela(p);
      this.atualizarPedido(p.id, { saipos_status: "erro", saipos_tentativas: j ? t : Math.max(t, 6),
        saipos_erro: `Sem resposta do envio à Saipos (tentativa ${t}).${j && t < 6 ? " Nova tentativa automática." : " Lance no PDV."}` });
    }

    for (const p of passo("atualizado_em", (p) => p.saipos_cancel_status === "pendente" && p.status === "cancelado" && p.cancelado_origem !== "saipos"
        && (p.saipos_cancel_em == null ? min(p.atualizado_em) > 3 : min(p.saipos_cancel_em) > (p.saipos_cancel_tentativas >= 4 ? 3 : 2 ** p.saipos_cancel_tentativas)))) {
      const t = p.saipos_cancel_tentativas, fim = t >= 4;
      this.atualizarPedido(p.id, {
        saipos_erro: t > 0 && !p.saipos_erro?.startsWith("Cancelamento na Saipos falhou") ? `Cancelamento na Saipos falhou (tentativa ${t}): sem resposta.` : p.saipos_erro,
        saipos_cancel_status: fim ? "esgotado" : "pendente", saipos_cancel_tentativas: fim ? t : t + 1, saipos_cancel_em: fim ? p.saipos_cancel_em : this._relogio(),
      });
    }
  }
}

function coluna(tabela, c) { if (!COLUNAS[tabela]?.includes(c)) throw new Error(`coluna inexistente: ${tabela}.${c}`); }
const separar = (s) => s.split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);

function projetar(b, tabela, linha, sel) {
  const r = {};
  for (const c of separar(sel)) {
    const rel = c.match(/^(\w+)\((.*)\)$/);
    if (c === "*") Object.assign(r, copia(linha));
    else if (!rel) { coluna(tabela, c); r[c] = copia(linha[c] ?? null); }
    else if (tabela === "pedidos" && rel[1] === "pedido_itens") r.pedido_itens = b.t.pedido_itens.filter((i) => i.pedido_id === linha.id).map((i) => projetar(b, "pedido_itens", i, rel[2]));
    else if (tabela === "pedidos" && rel[1] === "lojas") { const l = b.t.lojas.find((x) => x.id === linha.loja_id); r.lojas = l ? projetar(b, "lojas", l, rel[2]) : null; }
    else if (tabela === "sabores" && rel[1] === "sabor_precos") r.sabor_precos = linha.sabor_precos.map((x) => projetar(b, "sabor_precos", x, rel[2]));
    else throw new Error(`relação não suportada: ${tabela}.${rel[1]}`);
  }
  return r;
}

class Consulta {
  constructor(b, tabela) { if (!b.t[tabela]) throw new Error("tabela inexistente: " + tabela); Object.assign(this, { b, tabela, op: "select", filtros: [], sel: null, um: null }); }
  select(s = "*") { this.sel = s; return this; }
  update(p) { Object.keys(p).forEach((c) => coluna(this.tabela, c)); this.op = "update"; this.dados = p; return this; }
  insert(p) { Object.keys(p).forEach((c) => coluna(this.tabela, c)); this.op = "insert"; this.dados = p; return this; }
  upsert(p) { Object.keys(p).forEach((c) => coluna(this.tabela, c)); this.op = "upsert"; this.dados = p; return this; }
  _f(c, fn) { coluna(this.tabela, c); this.filtros.push((l) => fn(l[c])); return this; }
  eq(c, v) { return this._f(c, (x) => x != null && x === v); }
  neq(c, v) { return this._f(c, (x) => x != null && x !== v); }   // como no SQL: null não passa no <>
  is(c, v) { if (v !== null) throw new Error("relação não suportada: is " + v); return this._f(c, (x) => x == null); }
  in(c, vs) { return this._f(c, (x) => vs.includes(x)); }
  single() { this.um = "single"; return this; }
  maybeSingle() { this.um = "maybe"; return this; }
  then(ok, ruim) { return new Promise((r) => setImmediate(r)).then(() => this._rodar()).then(ok, ruim); }
  _rodar() {
    const { b, tabela } = this;
    const falha = b._falha(tabela, this.op);
    if (falha) return { data: null, error: falha };
    try {
      if (this.op === "insert") { b.t[tabela].push(copia(this.dados)); return { data: null, error: null }; }
      if (this.op === "upsert") {
        b.t[tabela] = b.t[tabela].filter((l) => l.nome !== this.dados.nome).concat(copia(this.dados)); return { data: null, error: null };
      }
      let ls = b.t[tabela].filter((l) => this.filtros.every((f) => f(l)));
      if (this.op === "update") {
        if (tabela !== "pedidos") throw new Error("update só em pedidos");
        const ids = ls.map((l) => l.id); ids.forEach((id) => b.atualizarPedido(id, this.dados)); ls = ids.map((id) => b.pedido(id));
      }
      const data = this.sel === null ? null : ls.map((l) => projetar(b, tabela, l, this.sel));
      if (!this.um) return { data, error: null };
      if (data.length === 1 || (this.um === "maybe" && !data.length)) return { data: data[0] ?? null, error: null };
      return { data: null, error: { code: "PGRST116", message: "esperava 1 linha, veio " + data.length } };
    } catch (e) {
      if (/^(coluna|tabela|relação)/.test(e.message)) throw e;
      return { data: null, error: { message: e.message } };
    }
  }
}

// chamado pelas funções no lugar de createClient(); o banco em uso é trocado a cada teste
export function createClient() {
  const b = () => globalThis.__bancoTeste;
  return {
    from: (t) => new Consulta(b(), t),
    rpc: async (nome) => {
      if (nome !== "integracao_segredos") throw new Error("rpc inexistente: " + nome);
      const error = b()._falha("rpc", nome);
      // 0002 (SAIPOS_*) + 0023 (SAIPOS_ID_PARTNER_<SLUG>, SAIPOS_SECRET_<SLUG>)
      return error ? { data: null, error } : { data: Object.fromEntries(Object.entries(b().segredos).filter(([k]) => k.startsWith("SAIPOS_"))), error: null };
    },
  };
}
