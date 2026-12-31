/* Service worker da Sesconetto's Pizzeria (site estático, sem build).
 *
 * Mude VERSAO a cada publicação: o navegador vê o arquivo diferente, instala o novo SW em
 * segundo plano e a página mostra o toast "Nova versão do site", com o botão Atualizar (js/pwa.js).
 * Nada de skipWaiting automático: a troca acontece quando o cliente toca em "Atualizar".
 *
 * Estratégias:
 *  - Navegação (HTML), CSS, JS e manifest: network-first, cache como reserva; sem rede → /offline.
 *    Conexão travada (sem resposta em ESPERA_REDE ms): usa a cópia salva, se houver, e a rede segue
 *    atualizando o cache em segundo plano.
 *  - Imagens e fontes locais: stale-while-revalidate, no máximo MIDIA_MAX arquivos.
 *  - Chave de cache sempre sem query string (?v=, ?utm=...), para não guardar cópias repetidas.
 *  - Supabase, ViaCEP, Nominatim, Google Maps e /admin: NUNCA passam pelo cache (o SW nem intercepta).
 *  - Pré-cache só do essencial para pedir sem rede (home, delivery, cardápio, produto, sacola, checkout,
 *    pedido, conta, offline e o JS deles). As páginas institucionais entram no cache quando o cliente as visita.
 *  - Navigation preload ligado: a navegação vai à rede enquanto o SW acorda (sem esperar o boot dele).
 */
const VERSAO = '2026-12-31-8';
const CACHE_APP = 'app-' + VERSAO;
const CACHE_MIDIA = 'midia-v2';   // imagens e fontes (sobrevive à troca de versão; 'midia-v1' antigo é apagado)
const MIDIA_MAX = 180;            // limite de arquivos no cache de mídia (os mais antigos saem primeiro)
const ESPERA_REDE = 4000;         // ms sem resposta da rede antes de usar a cópia salva
let redeLentaEm = 0;              // quando a rede travou pela última vez: nos 30 s seguintes, CSS e JS vêm direto do cache
const redeLenta = () => Date.now() - redeLentaEm < 30000;

// Só o essencial para pedir sem rede, pelo caminho limpo (Vercel cleanUrls); localmente o .html é tentado como reserva.
// O resto (reservas, eventos, sobre, blog...) entra no cache na primeira visita (paginaNetworkFirst).
const PAGINAS = ['/', '/delivery', '/cardapio', '/produto', '/carrinho', '/checkout', '/pedido', '/conta', '/offline'];
// JS dessas páginas e o que elas importam (conferido pelos imports de js/pages/*.js)
const ARQUIVOS = [
  '/css/style.css', '/manifest.webmanifest',
  '/js/pre.js', '/js/config.js', '/js/util.js', '/js/icons.js', '/js/supabase.js', '/js/api.js', '/js/cart.js', '/js/cards.js', '/js/repetir.js', '/js/ui.js', '/js/pwa.js', '/js/institucional.js', '/js/conteudo.js', '/js/movimento.js', '/js/hero.js', '/js/fidelidade.js',
  '/js/pages/home.js', '/js/pages/cardapio.js', '/js/pages/produto.js', '/js/pages/carrinho.js', '/js/pages/checkout.js', '/js/pages/pedido.js', '/js/pages/conta.js', '/js/cadastro.js', '/js/pages/offline.js', '/js/pages/marca.js',
];
// /img/logo.jpg: usado na tela /offline; logo-branco-128/192: topo da home (sem eles a imagem fica quebrada sem rede)
const MIDIA_INICIAL = ['/fonts/dmsans.woff2', '/fonts/cormorant-500.woff2', '/img/logo-96.webp', '/img/logo.jpg', '/img/logo-branco-128.webp', '/img/logo-branco-192.webp', '/img/icons/icon-192.png', '/img/icons/badge-96.png', '/img/icons/apple-touch-icon.png', '/img/icons/favicon-32.png'];

// Hosts/caminhos que o SW deixa passar direto (dados, geolocalização, mapa, painel da equipe)
const NAO_INTERCEPTAR = [/supabase\.(co|in)/, /viacep\.com\.br/, /nominatim\.openstreetmap\.org/, /maps\.google/, /google\.com\/maps/, /^\/admin(\/|$)/];

// ------------------------------------------------------------------ utilidades
// Chave de cache de uma página: sem ".html", sem query/hash ("/index" e "/index.html" viram "/")
function chavePagina(url) {
  let p = url.pathname.replace(/\.html$/, '').replace(/\/index$/, '/');
  if (p !== '/' && p.endsWith('/')) p = p.slice(0, -1);
  return p || '/';
}
// Chave de cache de um arquivo: o caminho, sem query string nem hash
function chaveArquivo(req) {
  const u = new URL(req.url);
  return u.origin + u.pathname;
}
// Espera a rede até ESPERA_REDE ms; passou disso, devolve null (a promessa da rede continua valendo)
function comPrazo(promessa) {
  return new Promise((ok) => {
    const t = setTimeout(() => ok(null), ESPERA_REDE);
    promessa.then((r) => { clearTimeout(t); ok(r); }, () => { clearTimeout(t); ok(null); });
  });
}
// Mantém o cache de mídia com no máximo MIDIA_MAX entradas (as chaves saem em ordem de inserção)
async function aparar(cache) {
  const chaves = await cache.keys();
  if (chaves.length <= MIDIA_MAX) return;
  await Promise.all(chaves.slice(0, chaves.length - MIDIA_MAX).map((k) => cache.delete(k)));
}
// Resposta sem a marca "redirected" (uma navegação não pode receber resposta redirecionada do cache)
async function limpar(res) {
  if (!res.redirected) return res;
  const corpo = await res.blob();
  return new Response(corpo, { status: res.status, statusText: res.statusText, headers: res.headers });
}
async function guardarPagina(cache, chave, res) {
  if (res && res.ok) await cache.put(chave, await limpar(res.clone()));
}
// Busca uma página pelo caminho limpo; sem servidor com cleanUrls (teste local) cai no ".html"
async function buscarPagina(chave) {
  const candidatos = chave === '/' ? ['/', '/index.html'] : [chave, chave + '.html'];
  let ultimo = null;
  for (const c of candidatos) {
    try {
      const r = await fetch(new Request(c, { cache: 'no-cache', redirect: 'follow' }));
      if (r.ok) return r;
      ultimo = r;
    } catch (e) { ultimo = null; }
  }
  return ultimo;
}

// ------------------------------------------------------------------ ciclo de vida
self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const app = await caches.open(CACHE_APP);
    await Promise.all(PAGINAS.map(async (p) => { try { await guardarPagina(app, p, await buscarPagina(p)); } catch {} }));
    await Promise.all(ARQUIVOS.map(async (a) => {
      try { const r = await fetch(new Request(a, { cache: 'no-cache' })); if (r.ok) await app.put(a, r); } catch {}
    }));
    const midia = await caches.open(CACHE_MIDIA);
    await Promise.all(MIDIA_INICIAL.map(async (m) => { try { const r = await fetch(m); if (r.ok) await midia.put(m, r); } catch {} }));
    // sem skipWaiting aqui: a página avisa o cliente e ele decide (mensagem SKIP_WAITING)
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    const chaves = await caches.keys();
    await Promise.all(chaves.filter((k) => (k.startsWith('app-') && k !== CACHE_APP) || (k.startsWith('midia-') && k !== CACHE_MIDIA) || k === 'cdn-v1').map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch {} }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (ev) => {
  const d = ev.data;
  const tipo = typeof d === 'string' ? d : d && d.tipo;
  if (tipo === 'SKIP_WAITING') self.skipWaiting();
  else if (tipo === 'VERSAO') ev.source && ev.source.postMessage({ tipo: 'VERSAO', versao: VERSAO });
});

// ------------------------------------------------------------------ fetch
self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mesmaOrigem = url.origin === self.location.origin;
  const alvo = mesmaOrigem ? url.pathname : url.href;
  if (NAO_INTERCEPTAR.some((r) => r.test(alvo))) return;               // dados/painel: direto na rede

  if (!mesmaOrigem) return;                                            // outros domínios: não intercepta
  if (req.mode === 'navigate') { ev.respondWith(paginaNetworkFirst(ev)); return; }
  if (/\.(css|m?js|webmanifest|json)$/.test(url.pathname)) { ev.respondWith(arquivoNetworkFirst(req)); return; }
  if (/\.(png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf)$/.test(url.pathname)) { ev.respondWith(staleWhileRevalidate(req, CACHE_MIDIA)); }
});

async function paginaNetworkFirst(ev) {
  const req = ev.request;
  const cache = await caches.open(CACHE_APP);
  const chave = chavePagina(new URL(req.url));
  // navigation preload: a requisição já saiu enquanto o SW acordava; sem ela (navegador antigo), fetch normal
  const rede = Promise.resolve(ev.preloadResponse).catch(() => null).then((pre) => pre || fetch(req)).then((res) => {
    if (res.ok) guardarPagina(cache, chave, res.clone()).catch(() => {});
    return res;
  });
  rede.catch(() => {});
  // resposta rápida da rede: usa ela; travou ou caiu: cópia salva, se houver
  const rapida = await comPrazo(rede);
  if (rapida) return rapida;
  redeLentaEm = Date.now();
  const hit = await cache.match(chave);
  if (hit) return hit;
  try { return await rede; } catch {
    return (await cache.match('/offline')) || new Response('<h1>Sem internet</h1>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

async function arquivoNetworkFirst(req) {
  const cache = await caches.open(CACHE_APP);
  const chave = chaveArquivo(req);
  const rede = fetch(new Request(req, { cache: 'no-cache' })).then((res) => {
    if (res.ok) cache.put(chave, res.clone()).catch(() => {});
    return res;
  });
  rede.catch(() => {});
  if (redeLenta()) { const hit = await cache.match(chave, { ignoreSearch: true }); if (hit) return hit; }
  const rapida = await comPrazo(rede);
  if (rapida) return rapida;
  redeLentaEm = Date.now();
  const hit = await cache.match(chave, { ignoreSearch: true });
  if (hit) return hit;
  return rede;
}

async function staleWhileRevalidate(req, nome) {
  const cache = await caches.open(nome);
  const chave = chaveArquivo(req);
  const hit = await cache.match(chave, { ignoreSearch: true });
  const rede = fetch(req).then((res) => {
    if (res && res.ok) cache.put(chave, res.clone()).then(() => aparar(cache)).catch(() => {});
    return res;
  }).catch(() => hit || Response.error());
  return hit || rede;
}

// ------------------------------------------------------------------ Web Push
self.addEventListener('push', (ev) => {
  let d = {};
  try { d = ev.data ? ev.data.json() : {}; } catch { d = { body: ev.data ? ev.data.text() : '' }; }
  if (!d || typeof d !== 'object') d = {};
  const url = (d.data && d.data.url) || d.url || '/pedido';
  const tag = d.tag || (d.pedido ? 'pedido-' + d.pedido : 'pedido-' + (url.match(/id=([\w-]+)/) || [])[1] || 'sesconettos');
  const opcoes = {
    body: d.body || 'Seu pedido tem novidade. Toque para acompanhar.',
    icon: d.icon || '/img/icons/icon-192.png',
    badge: d.badge || '/img/icons/badge-96.png',
    tag, renotify: true, lang: 'pt-BR', vibrate: [80, 40, 80],
    data: { url },
  };
  ev.waitUntil(self.registration.showNotification(d.title || "Sesconetto's Pizzeria", opcoes));
});

self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  // só abre URLs do próprio site (um payload malicioso não leva o cliente para outro domínio)
  let url = new URL((ev.notification.data && ev.notification.data.url) || '/pedido', self.location.origin);
  if (url.origin !== self.location.origin) url = new URL('/pedido', self.location.origin);
  url.pathname = url.pathname.replace(/\.html$/, '');   // /pedido.html?id= vira /pedido?id= (evita o 308 do Vercel e acha a aba aberta)
  url = url.href;
  const semHtml = (u) => { try { const x = new URL(u); x.pathname = x.pathname.replace(/\.html$/, ''); x.hash = ''; return x.href; } catch { return u; } };
  ev.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // só reaproveita a aba que já está no endereço da notificação ou no acompanhamento de pedido.
    // Qualquer outra (checkout, cardápio, sacola) fica como está e a notificação abre uma aba nova.
    const caminho = (w) => { try { return new URL(w.url).pathname; } catch { return ''; } };
    const mesma = janelas.find((w) => semHtml(w.url) === url) || janelas.find((w) => /^\/pedido(\.html)?$/.test(caminho(w)));
    if (mesma) {
      try { await mesma.focus(); } catch {}
      if (semHtml(mesma.url) !== url && 'navigate' in mesma) { try { await mesma.navigate(url); } catch {} }
      return;
    }
    await self.clients.openWindow(url);
  })());
});

// O navegador trocou o endpoint: reassina e pede às páginas abertas que reenviem ao servidor
self.addEventListener('pushsubscriptionchange', (ev) => {
  ev.waitUntil((async () => {
    try {
      const opts = (ev.oldSubscription && ev.oldSubscription.options) || (ev.newSubscription && ev.newSubscription.options);
      const nova = ev.newSubscription || (opts ? await self.registration.pushManager.subscribe(opts) : null);
      if (!nova) return;
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      janelas.forEach((w) => w.postMessage({ tipo: 'PUSH_RENOVAR', subscription: nova.toJSON(), endpointAntigo: ev.oldSubscription && ev.oldSubscription.endpoint }));
    } catch {}
  })());
});
