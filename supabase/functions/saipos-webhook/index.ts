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

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: true });
  const { data: s } = await db.rpc("integracao_segredos");
  const key = new URL(req.url).searchParams.get("key");
  if (!s?.SAIPOS_WEBHOOK_KEY || !(await chaveConfere(key, s.SAIPOS_WEBHOOK_KEY))) return json({ erro: "não autorizado" }, 401);

  const payload = await req.json().catch(() => null);
  const { data: lojas } = await db.from("lojas").select("saipos_cod_store");
  const codigos = new Set([s.SAIPOS_COD_STORE, ...(lojas || []).map((l) => l.saipos_cod_store)].filter(Boolean));
  if (!payload || !codigos.has(String(payload.cod_store || ""))) {
    await db.from("saipos_eventos").insert({ evento: String(payload?.event || ""), payload, resultado: "recusado: cod_store diferente" });
    return json({ erro: "loja inválida" }, 403);
  }
  const evento = String(payload?.event || "").toUpperCase();
  const orderId = String(payload?.order_id || "");
  const pedidoId = UUID.test(orderId) ? orderId : null;
  let resultado = "ignorado";

  if (pedidoId) {
    const { data: p } = await db.from("pedidos")
      .select("id, status, tipo_entrega, saipos_status, saipos_erro, saipos_sale_number, lojas(saipos_cod_store)")
      .eq("id", pedidoId).maybeSingle();
    if (!p) resultado = "pedido não encontrado";
    else if (String(payload.cod_store) !== String((p as any).lojas?.saipos_cod_store || s.SAIPOS_COD_STORE)
             && String(payload.cod_store) !== String(s.SAIPOS_COD_STORE)) {
      // o evento tem de vir da loja Saipos deste pedido
      resultado = "recusado: cod_store não é o do pedido";
    } else {
      const alvo = novoStatus(evento, p);
      const patch: Record<string, unknown> = {};
      const notas: string[] = [];
      // qualquer evento prova que o pedido está no PDV
      if (alvo !== undefined) {
        if (p.saipos_status === "enviando" || p.saipos_status === "erro") {
          patch.saipos_status = "enviado"; patch.saipos_erro = null; notas.push("saipos -> enviado");
        } else if (p.saipos_status === "manual" && !String(p.saipos_erro || "").startsWith("DUPLICADO")) {
          // lançado à mão e também entrou pela integração: pedido em dobro (o banco avisa a equipe)
          patch.saipos_erro = "DUPLICADO: este pedido foi lançado à mão e também entrou na Saipos. Cancele um dos dois no PDV.";
          notas.push("duplicado");
        } else if (evento === "CONFIRMED" && String(p.saipos_erro || "").startsWith("Na Saipos, aguardando")) {
          patch.saipos_erro = null;   // a loja abriu o caixa / escolheu o bairro e aceitou
        }
      }
      if (alvo === undefined) resultado = "evento desconhecido";
      else if (alvo === null) resultado = "sem mudança de status (entrega aguarda o DISPATCHED)";
      else if (p.status === "cancelado" || p.status === alvo) resultado = "sem mudança";
      else if (alvo !== "cancelado" && ORDEM.indexOf(alvo) < ORDEM.indexOf(p.status)) resultado = `mantido em ${p.status}`;
      else {
        patch.status = alvo;
        if (alvo === "cancelado") {
          // cancelado/rejeitado no PDV: marca a origem para o banco não mandar cancelar de volta
          // e limpa o erro para o painel não tocar o alarme "o cancelamento não chegou à Saipos"
          patch.cancelado_origem = "saipos";
          if (!String(patch.saipos_erro ?? "").startsWith("DUPLICADO")) patch.saipos_erro = null;
        }
        resultado = `${p.status} -> ${alvo}`;
      }
      if (Object.keys(patch).length) {
        const { error } = await db.from("pedidos").update(patch).eq("id", p.id);
        if (error) resultado = `erro: ${error.message}`;
        else if (notas.length) resultado += ` (${notas.join(", ")})`;
      }
    }
  } else resultado = "order_id fora do site";

  await db.from("saipos_eventos").insert({ evento, pedido_id: pedidoId, payload, resultado });
  return json({ ok: true, resultado });
});
