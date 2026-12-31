// Carrega o index.ts REAL das funções (sem alterar nada) no Node: troca o import npm: pelo banco em memória,
// oferece Deno.env/Deno.serve e bloqueia qualquer rede fora de 127.0.0.1.
import { registerHooks } from "node:module";
import { createServer } from "node:http";
import { Banco } from "./stub-supabase.mjs";
import { lerCatalogo, cardapioSaipos } from "./catalogo.mjs";
import { iniciarSaipos } from "./mock-saipos.mjs";

// 15 s viram 0,6 s; SAIPOS_TEMPO_REAL=1 roda com os tempos de verdade
export const ESCALA = process.env.SAIPOS_TEMPO_REAL ? 1 : 0.04;

const stub = new URL("./stub-supabase.mjs", import.meta.url).href;
registerHooks({ resolve: (e, ctx, prox) => (/^npm:@supabase\/supabase-js@/.test(e) ? { url: stub, shortCircuit: true } : prox(e, ctx)) });

const fetchReal = globalThis.fetch;
globalThis.fetch = (u, o) => {
  const h = new URL(typeof u === "string" ? u : u.url ?? u).hostname;
  if (h !== "127.0.0.1") throw new Error("rede bloqueada nos testes: " + h);
  return fetchReal(u, o);
};
export const timeoutsPedidos = [];
const timeoutReal = AbortSignal.timeout.bind(AbortSignal);
AbortSignal.timeout = (ms) => { timeoutsPedidos.push(ms); return timeoutReal(Math.round(ms * ESCALA)); };

let ultimo;
globalThis.Deno = {
  env: { get: (k) => ({ SUPABASE_URL: "http://127.0.0.1:1", SUPABASE_SERVICE_ROLE_KEY: "chave-falsa" })[k] },
  serve: (h) => { ultimo = h; },
};
async function carregar(nome) {
  await import(new URL(`../../supabase/functions/${nome}/index.ts`, import.meta.url).href);
  return ultimo;
}
const enviar = await carregar("saipos-enviar");
const webhook = await carregar("saipos-webhook");

if (!process.env.SAIPOS_LOG) console.info = console.warn = console.error = () => {};

const servidor = createServer(async (req, res) => {
  let corpo = ""; for await (const p of req) corpo += p;
  const r = await webhook(new Request("http://127.0.0.1" + req.url, { method: req.method, headers: { "Content-Type": "application/json" }, body: ["GET", "HEAD"].includes(req.method) ? undefined : corpo }));
  res.writeHead(r.status, { "Content-Type": "application/json" }); res.end(await r.text());
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
servidor.unref();
const urlWebhook = `http://127.0.0.1:${servidor.address().port}/saipos-webhook`;

export const LOJAS = [
  { id: 1, slug: "vicente-pires", nome: "Vicente Pires", saipos_cod_store: "FAKE-VP" },
  { id: 2, slug: "asa-sul", nome: "Asa Sul", saipos_cod_store: "FAKE-AS" },
  { id: 3, slug: "sig", nome: "SIG", saipos_cod_store: "FAKE-SIG" },
];
export const ENDERECO = { cep: "70000-000", rua: "Rua Fictícia", numero: "10", complemento: "", bairro: "Asa Sul", cidade: "Brasília", uf: "DF", referencia: "", lat: -15.8, lng: -47.9 };

// ambiente novo e isolado por teste; `t` é o contexto do node:test
export async function novoAmbiente(t, { mapearCombo = false, porLoja = false, ...opcoes } = {}) {
  const cat = structuredClone(lerCatalogo());
  const cardapio = cardapioSaipos(cat);
  if (mapearCombo) {   // código inventado: hoje o combo não tem código no repositório
    cat.produtos.find((p) => p.slug === "combo-solteirao").codigo_saipos = "99000001";
    cardapio.set("99000001", new Set(["coca-cola-lata", "guarana-lata"].map((s) => cat.produtos.find((p) => p.slug === s).codigo_saipos)));
  }
  const segredos = { SAIPOS_ID_PARTNER: "parceiro-falso", SAIPOS_SECRET: "segredo-falso", SAIPOS_COD_STORE: "FAKE-PADRAO",
    SAIPOS_INTERNAL_KEY: "interna-falsa", SAIPOS_WEBHOOK_KEY: "webhook-falsa" };
  // padrão: um idPartner atende todos os códigos. porLoja: um idPartner por loja (introducao.md), com os segredos opcionais
  // SAIPOS_ID_PARTNER_<SLUG> e SAIPOS_SECRET_<SLUG> (0023). Asa Sul usa a senha global; SIG tem senha própria.
  const parceiros = { "parceiro-falso": { secret: "segredo-falso", lojas: ["FAKE-PADRAO", ...LOJAS.map((l) => l.saipos_cod_store)] } };
  if (porLoja) {
    parceiros["parceiro-falso"].lojas = ["FAKE-PADRAO", LOJAS[0].saipos_cod_store];
    for (const l of LOJAS.slice(1)) {
      const s = l.slug.toUpperCase().replaceAll("-", "_");
      parceiros[`parceiro-${l.slug}`] = { secret: l.slug === "sig" ? "segredo-sig" : "segredo-falso", lojas: [l.saipos_cod_store] };
      segredos[`SAIPOS_ID_PARTNER_${s}`] = `parceiro-${l.slug}`;
      if (l.slug === "sig") segredos.SAIPOS_SECRET_SIG = "segredo-sig";
    }
  }
  const saipos = await iniciarSaipos({ parceiros, cardapio, escala: ESCALA, ...opcoes, webhookUrl: `${urlWebhook}?key=webhook-falsa` });
  t.after(() => saipos.fechar());
  segredos.SAIPOS_BASE_URL = saipos.url;
  const db = new Banco({ segredos, lojas: structuredClone(LOJAS), tamanhos: cat.tamanhos, sabores: cat.sabores, produtos: cat.produtos });
  globalThis.__bancoTeste = db;

  const chamar = async (corpo, chave = "interna-falsa") => {
    const r = await enviar(new Request("http://127.0.0.1/saipos-enviar", { method: "POST", headers: { "x-internal-key": chave }, body: JSON.stringify(corpo) }));
    return { status: r.status, corpo: await r.json() };
  };
  const preco = (slug, tam) => cat.sabores.find((s) => s.slug === slug).sabor_precos.find((p) => p.tamanho_id === cat.tamanhos.find((x) => x.slug === tam).id).preco;

  return {
    db, saipos, chamar, urlWebhook,
    // mesmos formatos de criar_pedido_base (0001): meio a meio cobra o sabor mais caro
    pizza: (tamanho, sabores, quantidade = 1, observacao = null) => {
      const v = Math.max(...sabores.map((s) => preco(s, tamanho)));
      return { tipo: "pizza", nome: `Pizza ${tamanho} — ${sabores.join(" / ")}`, quantidade, preco_unitario: v, subtotal: v * quantidade,
        detalhes: { tamanho, tamanho_nome: tamanho, sabores: sabores.map((slug) => ({ slug, nome: slug })), observacao } };
    },
    produto: (slug, quantidade = 1, escolhas = []) => {
      const p = cat.produtos.find((x) => x.slug === slug);
      return { tipo: "produto", nome: p.nome, quantidade, preco_unitario: p.preco, subtotal: p.preco * quantidade,
        detalhes: { slug, escolhas: escolhas.map((s) => ({ slug: s, nome: s })), observacao: null } };
    },
    criar(itens, extra = {}) {
      const subtotal = Math.round(itens.reduce((s, i) => s + i.subtotal, 0) * 100) / 100;
      const entrega = (extra.tipo_entrega || "retirada") === "entrega";
      const p = { cliente_nome: "Cliente Teste", cliente_telefone: "61900000000", tipo_entrega: "retirada", pagamento: "cartao_entrega", loja_id: 1,
        tempo_min: 30, tempo_max: 60, subtotal, taxa_entrega: entrega ? 9.9 : 0, ...(entrega ? { endereco: { ...ENDERECO } } : {}), ...extra };
      p.total ??= Math.round((p.subtotal - (p.desconto || 0) - (p.cashback_usado || 0) + p.taxa_entrega) * 100) / 100;
      return db.inserirPedido(p, itens);
    },
    // o que o pg_net faria: entrega às funções os disparos feitos pelas triggers
    async rodar() { const r = []; while (db.disparos.length) r.push(await chamar(db.disparos.shift())); return r; },
    async minutos(n) { db.avancarMin(n); db.reprocessar(); return this.rodar(); },
  };
}
