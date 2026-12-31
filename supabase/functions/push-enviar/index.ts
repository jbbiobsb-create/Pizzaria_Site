// Envia Web Push aos aparelhos que acompanham um pedido (tabela push_assinaturas) e, no modo "alerta",
// aos aparelhos da equipe (tabela equipe_push, migração 0018).
// Chamada pelo banco com o header x-internal-key: trigger pedidos_push_disparar → push_disparar ({pedido_id, status})
// e trigger pedidos_saipos_alerta → equipe_alertar ({pedido_id, alerta}).
// Chaves VAPID no Vault (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, formato base64url raw do `web-push`),
// lidas por integracao_segredos() (só service_role) e convertidas para JWK para o @negrel/webpush
// (biblioteca 100% WebCrypto/fetch — sem Node-compat — recomendada para o Supabase Edge Runtime).
import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });

const CONTATO = "mailto:contato@sesconettos.com.br";
const ICON = "/img/icons/icon-192.png";
// badge: PNG monocromático com fundo transparente (o Android só usa o canal alfa). "?v=2" porque a versão
// antiga era opaca e aparecia como um quadrado branco; o parâmetro evita a imagem velha em cache.
const BADGE = "/img/icons/badge-96.png?v=2";

// Textos por status (PT-BR). `p.lojas?.nome` = loja do pedido.
const TEXTOS: Record<string, (p: any) => { title: string; body: string }> = {
  confirmado:      (p) => ({ title: `Pedido #${p.numero} confirmado!`,      body: "Já vamos preparar." }),
  preparando:      (p) => ({ title: `Pedido #${p.numero} em preparo`,       body: "Estamos abrindo a massa e montando sua pizza." }),
  no_forno:        (p) => ({ title: `Pedido #${p.numero} no forno`,         body: "Sua pizza está no forno 🔥" }),
  saiu_entrega:    (p) => ({ title: `Pedido #${p.numero}: saiu para entrega!`, body: "Seu pedido está a caminho." }),
  pronto_retirada: (p) => ({ title: `Pedido #${p.numero} pronto`,           body: `Pronto para retirar na loja ${p.lojas?.nome ?? "Sesconetto's"}.` }),
  entregue:        (p) => ({ title: `Pedido #${p.numero} concluído`,        body: "Bom apetite! Obrigado por pedir na Sesconetto's." }),
  cancelado:       (p) => ({ title: `Pedido #${p.numero} cancelado`,        body: "Fale com a gente pelo WhatsApp se tiver dúvida." }),
};

// Avisos para a equipe (Saipos). Vão para os aparelhos cadastrados no painel.
const curto = (t: unknown, max = 140) => { const s = String(t ?? "").replace(/\s+/g, " ").trim(); return s.length > max ? s.slice(0, max - 1) + "…" : s; };
const ALERTAS: Record<string, (p: any) => { title: string; body: string }> = {
  envio_esgotado: (p) => String(p.saipos_erro ?? "").includes("(921)") ? ({
    title: `Pedido #${p.numero} preso na Saipos`,
    body: 'Confira no PDV se ele entrou. Se não entrou, lance à mão e toque em "Lancei no PDV" no painel.',
  }) : ({
    title: `Pedido #${p.numero} NÃO entrou na Saipos`,
    body: `Lance no PDV agora e toque em "Lancei no PDV" no painel.${p.saipos_erro ? " Motivo: " + curto(p.saipos_erro) : ""}`,
  }),
  cancelamento_esgotado: (p) => ({
    title: `Cancelamento do pedido #${p.numero} não chegou à Saipos`,
    body: p.saipos_status === "enviado"
      ? "Cancele no PDV agora para a cozinha não continuar o preparo."
      : "Confira no PDV se ele entrou. Se entrou, cancele lá para a cozinha não preparar.",
  }),
  item_sem_codigo: (p) => ({
    title: `Pedido #${p.numero}: item sem código da Saipos`,
    body: `Confira no PDV: ${curto(p.saipos_sem_codigo)}. Cadastre o código do item para não repetir.`,
  }),
  duplicado: (p) => ({
    title: `Pedido #${p.numero} entrou duas vezes`,
    body: `Foi lançado à mão e também entrou na Saipos${p.saipos_sale_number ? " (nº " + p.saipos_sale_number + ")" : ""}. Cancele um dos dois no PDV.`,
  }),
};

// O banco já valida o endpoint ao cadastrar (push_endpoint_valido, 0022). Aqui confere de novo com o mesmo
// parser do fetch: https, sem usuário/senha, porta padrão e só serviços de push conhecidos.
function endpointValido(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 2000 || /[\\\s]/.test(endpoint)) return false;
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  return u.protocol === "https:" && !u.username && !u.password && u.port === "" &&
    (u.hostname === "fcm.googleapis.com" || /\.(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname));
}

// A biblioteca chama fetch() sem limite de tempo e não aceita opções. Só para os serviços de push,
// põe 10 s de limite (vale também para ler o corpo) e não segue redirecionamento.
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (input: string | URL | Request, init?: RequestInit) =>
  endpointValido(input)
    ? fetchOriginal(input, { ...init, redirect: "error", signal: AbortSignal.timeout(10000) })
    : fetchOriginal(input, init);

// lê no máximo `max` bytes do corpo (resposta de erro de terceiro) e descarta o resto
async function lerAte(r: Response, max = 1024): Promise<string> {
  const leitor = r.body?.getReader();
  if (!leitor) return "";
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < max) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(value.subarray(0, max - total));
      total += Math.min(value.length, max - total);
    }
  } finally { leitor.cancel().catch(() => {}); }
  const tudo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) { tudo.set(p, pos); pos += p.length; }
  return new TextDecoder().decode(tudo);
}

// base64url (raw) → bytes
function b64urlParaBytes(s: string): Uint8Array {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function bytesParaB64url(b: Uint8Array): string {
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Chaves VAPID do `web-push` (pública 65 bytes 0x04||X||Y, privada 32 bytes) → JWK {kty:EC, crv:P-256, x, y, d}
function vapidParaJwk(pub: string, priv: string): webpush.ExportedVapidKeys {
  const p = b64urlParaBytes(pub.trim());
  const d = b64urlParaBytes(priv.trim());
  if (p.length !== 65 || p[0] !== 0x04) throw new Error(`VAPID_PUBLIC_KEY inválida (${p.length} bytes)`);
  if (d.length !== 32) throw new Error(`VAPID_PRIVATE_KEY inválida (${d.length} bytes)`);
  const x = bytesParaB64url(p.slice(1, 33)), y = bytesParaB64url(p.slice(33, 65));
  return {
    publicKey: { kty: "EC", crv: "P-256", x, y },
    privateKey: { kty: "EC", crv: "P-256", x, y, d: bytesParaB64url(d) },
  };
}

// comparação em tempo constante: SHA-256 dos dois lados e igualdade byte a byte (sem short-circuit)
async function chaveConfere(recebida: string | null, esperada: string): Promise<boolean> {
  if (!recebida || !esperada) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(recebida)),
    crypto.subtle.digest("SHA-256", enc.encode(esperada)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

let appServer: webpush.ApplicationServer | null = null;
async function servidor(pub: string, priv: string) {
  if (appServer) return appServer;
  const vapidKeys = await webpush.importVapidKeys(vapidParaJwk(pub, priv), { extractable: false });
  appServer = await webpush.ApplicationServer.new({ contactInformation: CONTATO, vapidKeys });
  return appServer;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ erro: "método" }, 405);
  const { data: s, error: errS } = await db.rpc("integracao_segredos");
  if (errS || !s) return json({ erro: "segredos" }, 500);
  if (!s.SAIPOS_INTERNAL_KEY || !(await chaveConfere(req.headers.get("x-internal-key"), s.SAIPOS_INTERNAL_KEY))) return json({ erro: "não autorizado" }, 401);
  if (!s.VAPID_PUBLIC_KEY || !s.VAPID_PRIVATE_KEY) return json({ erro: "VAPID não configurado" }, 500);

  const { pedido_id, status, alerta } = await req.json().catch(() => ({}));
  const modoEquipe = typeof alerta === "string" && !!ALERTAS[alerta];
  if (!pedido_id || (!modoEquipe && !TEXTOS[status])) return json({ erro: "payload" }, 400);
  const { data: p } = await db.from("pedidos")
    .select("id, numero, status, tipo_entrega, saipos_status, saipos_erro, saipos_sale_number, saipos_sem_codigo, lojas(nome)").eq("id", pedido_id).single();
  if (!p) return json({ erro: "pedido" }, 404);
  const tabela = modoEquipe ? "equipe_push" : "push_assinaturas";
  const { data: subs } = modoEquipe
    ? await db.from("equipe_push").select("id, endpoint, subscription")
    : await db.from("push_assinaturas").select("id, endpoint, subscription").eq("pedido_id", pedido_id);
  if (!subs?.length) return json({ ok: true, enviados: 0 });

  let app: webpush.ApplicationServer;
  try { app = await servidor(s.VAPID_PUBLIC_KEY, s.VAPID_PRIVATE_KEY); }
  catch (err) { console.error("push-enviar vapid", String(err)); return json({ erro: "VAPID: " + String((err as Error)?.message || err) }, 500); }

  const t = modoEquipe ? ALERTAS[alerta](p) : TEXTOS[status](p);
  // URL sem .html: o Vercel responde 308 para /pedido.html e o clique não acharia a aba já aberta
  const payload = JSON.stringify(modoEquipe
    ? { title: t.title, body: t.body, icon: ICON, badge: BADGE, tag: `equipe-${p.id}-${alerta}`, renotify: true, lang: "pt-BR",
        data: { url: "/admin", pedido: p.id, alerta } }
    : { title: t.title, body: t.body, icon: ICON, badge: BADGE, tag: `pedido-${p.id}`, renotify: true, lang: "pt-BR",
        data: { url: `/pedido?id=${p.id}`, pedido: p.id, status } });
  const urgencia = modoEquipe || ["saiu_entrega", "pronto_retirada", "cancelado"].includes(status) ? webpush.Urgency.High : webpush.Urgency.Normal;
  // Topic: um aviso ainda não entregue é trocado pelo mais novo do MESMO pedido (nunca pelo de outro).
  // Limite do padrão: 32 caracteres. A letra separa equipe e cliente, que podem ser o mesmo aparelho.
  const topico = (modoEquipe ? "e" : "p") + String(p.id).replace(/-/g, "").slice(0, 31);
  let enviados = 0, removidos = 0, erros = 0;
  await Promise.all(subs.map(async (a) => {
    if (!endpointValido((a.subscription as { endpoint?: unknown } | null)?.endpoint)) {
      await db.from(tabela).delete().eq("id", a.id); removidos++;
      return;
    }
    try {
      const sub = a.subscription as webpush.PushSubscription;
      await app.subscribe(sub).pushTextMessage(payload, { ttl: modoEquipe ? 1800 : 3600, urgency: urgencia, topic: topico });
      await db.from(tabela).update({ ultimo_envio: new Date().toISOString(), ultimo_erro: null }).eq("id", a.id);
      enviados++;
    } catch (err) {
      const code = err instanceof webpush.PushMessageError ? err.response.status : undefined;
      if (code === 404 || code === 410) {
        // assinatura expirada/cancelada no navegador: some de todos os pedidos que este aparelho acompanha
        await db.from(tabela).delete().eq("endpoint", a.endpoint); removidos++;
      } else {
        const corpo = err instanceof webpush.PushMessageError ? await lerAte(err.response).catch(() => "") : "";
        const msg = `${code ?? ""} ${String((err as Error)?.message || err)} ${corpo}`.trim().slice(0, 500);
        // detalhe do erro fica só na tabela (ultimo_erro); o log tem apenas contagens
        await db.from(tabela).update({ ultimo_erro: msg }).eq("id", a.id); erros++;
      }
    }
  }));
  // último aviso do pedido: solta as assinaturas deste pedido (o aparelho segue nos outros que acompanha)
  if (!modoEquipe && (status === "entregue" || status === "cancelado")) await db.from("push_assinaturas").delete().eq("pedido_id", pedido_id);
  console.info("push-enviar", JSON.stringify({ modo: modoEquipe ? "equipe" : "cliente", status: status ?? null, alerta: alerta ?? null, assinaturas: subs.length, enviados, removidos, erros }));
  return json({ ok: true, enviados, removidos, erros });
});
