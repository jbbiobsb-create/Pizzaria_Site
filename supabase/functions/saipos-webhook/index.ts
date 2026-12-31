// Recebe os avisos da Saipos (CONFIRMED, READY_TO_DELIVER, DISPATCHED, CONCLUDED, CANCELLED) e atualiza o status do pedido.
// URL cadastrada no Saipos Developer: .../functions/v1/saipos-webhook?key=<SAIPOS_WEBHOOK_KEY>
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const json = (dados: unknown, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json" } });

// ordem do fluxo: nunca voltar o status para trás
const ORDEM = ["recebido", "confirmado", "preparando", "no_forno", "saiu_entrega", "pronto_retirada", "entregue"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// undefined = evento desconhecido; null = evento conhecido que não muda o status deste tipo de pedido
function novoStatus(evento: string, pedido: { status: string; tipo_entrega: string }): string | null | undefined {
  const entrega = pedido.tipo_entrega === "entrega";
  switch (evento) {
    case "CONFIRMED": return "confirmado";
    // "Pedido aguardando entrega": no balcão é o "pronto para retirar"; na entrega espera o DISPATCHED
    case "READY_TO_DELIVER": return entrega ? null : "pronto_retirada";
    case "DISPATCHED": return entrega ? "saiu_entrega" : "pronto_retirada";
    case "CONCLUDED": return "entregue";
    case "CANCELLED": return "cancelado";
    default: return undefined;
  }
}

// comparação em tempo constante (mesma das outras funções)
async function chaveConfere(recebida: string | null, esperada: string): Promise<boolean> {
  if (!recebida || !esperada) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(recebida)), crypto.subtle.digest("SHA-256", enc.encode(esperada))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// Falha nossa (banco fora do ar, gravação recusada): 5xx para o evento constar como não entregue e poder ser reenviado.
// O detalhe fica só no log.
function falha(onde: string, detalhe: unknown) {
  console.error("saipos-webhook", onde, String(detalhe ?? ""));
  return json({ erro: "Erro temporário. Envie de novo." }, 503);
}

async function registrar(linha: Record<string, unknown>) {
  const { error } = await db.from("saipos_eventos").insert(linha);
  if (error) console.error("saipos-webhook histórico", error.message);   // só histórico: não derruba o evento
}

// o que muda no pedido com este evento
function decidir(evento: string, p: any): { patch: Record<string, unknown>; resultado: string } {
  const alvo = novoStatus(evento, p);
  const patch: Record<string, unknown> = {};
  const notas: string[] = [];
  const erro = String(p.saipos_erro || "");
  if (alvo === undefined) return { patch, resultado: "evento desconhecido" };

  if (evento === "CANCELLED") {
    // cancelado no PDV: não há mais o que cancelar lá (o banco não manda /cancel-order de volta)
    if (p.saipos_cancel_status !== "feito") patch.saipos_cancel_status = "feito";
    if (p.saipos_status === "manual") {
      // R1: a equipe lançou este pedido à mão e cancelou a cópia da integração. O pedido do cliente segue.
      if (erro.startsWith("DUPLICADO")) patch.saipos_erro = null;
      return { patch, resultado: "cópia da integração cancelada (pedido lançado à mão segue)" };
    }
  }

  // qualquer evento prova que o pedido está no PDV. Se ele já estava cancelado no site, a mudança para
  // 'enviado' faz o banco mandar o cancelamento para a Saipos (0021).
  if (p.saipos_status === "enviando" || p.saipos_status === "erro") {
    patch.saipos_status = "enviado"; patch.saipos_erro = null; notas.push("saipos -> enviado");
    if (p.status === "cancelado" && evento !== "CANCELLED") notas.push("cancelado no site: cancelando na Saipos");
  } else if (p.saipos_status === "manual" && !erro.startsWith("DUPLICADO") && p.saipos_cancel_status !== "feito") {
    // lançado à mão e também entrou pela integração: pedido em dobro (o banco avisa a equipe)
    patch.saipos_erro = "DUPLICADO: este pedido foi lançado à mão e também entrou na Saipos. Cancele um dos dois no PDV.";
    notas.push("duplicado");
  } else if (evento === "CONFIRMED" && erro.startsWith("Na Saipos, aguardando")) {
    patch.saipos_erro = null;   // a loja abriu o caixa / escolheu o bairro e aceitou
  }

  let resultado: string;
  if (alvo === null) resultado = "sem mudança de status (entrega aguarda o DISPATCHED)";
  else if (p.status === "cancelado" || p.status === alvo) {
    resultado = "sem mudança";
    // confirmado o cancelamento: apaga o aviso "o cancelamento não chegou à Saipos"
    if (evento === "CANCELLED" && erro.startsWith("Cancelamento")) patch.saipos_erro = null;
  } else if (alvo !== "cancelado" && ORDEM.indexOf(alvo) < ORDEM.indexOf(p.status)) resultado = `mantido em ${p.status}`;
  else {
    patch.status = alvo;
    if (alvo === "cancelado") {
      // cancelado/rejeitado no PDV: marca a origem para o banco não mandar cancelar de volta
      patch.cancelado_origem = "saipos";
      patch.saipos_erro = null;
    }
    resultado = `${p.status} -> ${alvo}`;
  }
  if (notas.length) resultado += ` (${notas.join(", ")})`;
  return { patch, resultado };
}

async function receber(req: Request): Promise<Response> {
  const { data: s, error: errS } = await db.rpc("integracao_segredos");
  if (errS || !s) return falha("segredos", errS?.message);
  const key = new URL(req.url).searchParams.get("key");
  if (!s.SAIPOS_WEBHOOK_KEY || !(await chaveConfere(key, s.SAIPOS_WEBHOOK_KEY))) return json({ erro: "não autorizado" }, 401);

  const payload = await req.json().catch(() => null);
  const { data: lojas, error: errL } = await db.from("lojas").select("saipos_cod_store");
  if (errL) return falha("lojas", errL.message);
  const codigos = new Set([s.SAIPOS_COD_STORE, ...(lojas || []).map((l) => l.saipos_cod_store)].filter(Boolean));
  if (!payload || !codigos.has(String(payload.cod_store || ""))) {
    await registrar({ evento: String(payload?.event || ""), payload, resultado: "recusado: cod_store diferente" });
    return json({ erro: "loja inválida" }, 403);
  }
  const evento = String(payload?.event || "").toUpperCase();
  const orderId = String(payload?.order_id || "");
  const pedidoId = UUID.test(orderId) ? orderId : null;
  if (!pedidoId) {
    await registrar({ evento, pedido_id: null, payload, resultado: "order_id fora do site" });
    return json({ ok: true, resultado: "order_id fora do site" });
  }

  let resultado = "";
  // grava só se o pedido não mudou desde a leitura (o cliente ou o painel podem mexer no mesmo segundo);
  // se mudou, lê e decide de novo
  for (let vez = 1; !resultado; vez++) {
    const { data: p, error } = await db.from("pedidos")
      .select("id, status, tipo_entrega, saipos_status, saipos_erro, saipos_sale_number, saipos_cancel_status, lojas(saipos_cod_store)")
      .eq("id", pedidoId).maybeSingle();
    if (error) return falha("ler pedido", error.message);
    if (!p) { resultado = "pedido não encontrado"; break; }
    if (String(payload.cod_store) !== String((p as any).lojas?.saipos_cod_store || s.SAIPOS_COD_STORE)
        && String(payload.cod_store) !== String(s.SAIPOS_COD_STORE)) {
      // o evento tem de vir da loja Saipos deste pedido
      resultado = "recusado: cod_store não é o do pedido"; break;
    }
    const d = decidir(evento, p);
    if (!Object.keys(d.patch).length) { resultado = d.resultado; break; }
    const q = db.from("pedidos").update(d.patch).eq("id", p.id).eq("status", p.status);
    const { data: gravou, error: errU } = await (p.saipos_status === null
      ? q.is("saipos_status", null) : q.eq("saipos_status", p.saipos_status)).select("id");
    if (!errU && gravou?.length) { resultado = d.resultado; break; }
    if (errU || vez >= 3) {
      await registrar({ evento, pedido_id: pedidoId, payload, resultado: `erro ao gravar: ${errU?.message ?? "pedido mudando ao mesmo tempo"}`.slice(0, 500) });
      return falha("gravar pedido", errU?.message ?? "corrida");
    }
  }

  await registrar({ evento, pedido_id: pedidoId, payload, resultado });
  return json({ ok: true, resultado });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: true });
  try { return await receber(req); } catch (err) { return falha("exceção", err); }
});
