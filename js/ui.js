// Componentes compartilhados: header (com a pill de endereço), subheader, tab bar, barra "Fechar pedido", footer,
// bottom sheets (entrega/retirada, upsell) com puxador, arraste para fechar e rodapé fixo.
import { ligarMovimento } from './movimento.js';
import * as cart from './cart.js';
import { carregarCardapio, buscarCep, calcularEntrega } from './api.js';
import { brl, esc, qs, qsa, mascaraCep, resumoHorario, whatsappLink, soDigitos, toast, lerLS, gravarLS, faixaMin, track, partesBrasilia, prepararToast, horarioCurto } from './util.js';
import { LS } from './config.js';
import { icone, hidratarIcones } from './icons.js';
import { iniciarPWA } from './pwa.js';
import { POSTS, dataPost } from './conteudo.js';

// Ícones: ver js/icons.js
export { icone, hidratarIcones };

let CFG = null;
let CFG_PRE = null; // config do cache local: pinta subheader/faixa antes da rede (sem salto de layout)
let PAGINA = '';

export async function config() {
  if (CFG) return CFG;
  const d = await carregarCardapio();
  CFG = d.config; CFG.aberta = d.aberta; CFG.lojas = d.lojas || [];
  return CFG;
}

// loja pelo slug (ou a principal)
export function lojaPorSlug(c, slug) {
  const ls = c?.lojas || [];
  return ls.find((l) => l.slug === slug) || ls.find((l) => l.principal) || ls[0] || null;
}
// endereço completo e padronizado (NAP), igual a enderecoCompleto de js/institucional.js:
// "CLS 105 Bloco B, Asa Sul, Brasília - DF, 70344-520" (sem " - " entre número e complemento)
export function enderecoLoja(l) {
  const e = l?.endereco || {};
  const linha = [e.rua, e.numero, e.complemento].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
  return [linha, e.bairro, [e.cidade, e.uf].filter(Boolean).join(' - '), e.cep].filter(Boolean).join(', ');
}
// página de cada casa (as 3 têm página própria; outra loja cai na página genérica). Igual a urlCasa de js/institucional.js
const CASAS_ESTATICAS = ['vicente-pires', 'asa-sul', 'sig'];
export const urlCasa = (slug) => (CASAS_ESTATICAS.includes(slug) ? `/pizzaria-${slug}` : `/loja?l=${encodeURIComponent(slug)}`);

// ------------------------------------------------------------------
// Layout
// ------------------------------------------------------------------
let COM_SACOLA = true;
// modo 'site' (institucional: home da marca, reservas, eventos…) ou 'delivery' (cardápio → sacola → pedido).
// Os dois caminhos da Sesconetto's, como dois tipos de cliente: quem pede em casa e quem vem ao restaurante.
// Barra principal (igual no site e no delivery, no header e na tabbar do celular): Home, Delivery, Eventos,
// Promoções e Lojas. O resto mora no menu sanduíche. O 4º campo lista as páginas que acendem o item.
export const MENU_SITE = [
  ['index.html', 'inicio', 'Home', ['inicio'], 'casa'],
  ['delivery.html', 'home', 'Delivery', ['home', 'cardapio', 'produto', 'checkout', 'pedido'], 'moto'],
  ['eventos.html', 'eventos', 'Eventos', ['eventos', 'empresas', 'vivencia'], 'brinde'],
  ['promocoes.html', 'promocoes', 'Promoções', ['promocoes', 'giftcard', 'conta'], 'cupom'],
  ['lojas.html', 'lojas', 'Lojas', ['lojas', 'loja', 'reservas'], 'pin'],
];
const ativoNav = (item, pagina) => item[3].includes(pagina);
export function montarLayout({ pagina = '', subheader = true, sacola = true, modo = 'delivery' } = {}) {
  const cache = lerLS(LS.cardapio)?.dados;
  const c = cache?.config || {};
  if (cache?.config && cache.aberta != null) CFG_PRE = { ...cache.config, aberta: cache.aberta, lojas: cache.lojas || [] };
  const nome = c.nome || "Sesconetto's Pizzeria";
  const site = modo === 'site';
  if (site) subheader = false;
  PAGINA = pagina; COM_SACOLA = sacola && !site;
  document.body.classList.add('com-tabbar');
  document.body.classList.toggle('modo-site', site);
  document.body.classList.toggle('tem-sub', !!subheader); // espaço do subheader fixo (o HTML já traz a classe: sem salto)
  document.body.dataset.pagina = pagina;
  const link = (it) => (ativoNav(it, pagina) ? `<a href="${it[0]}" class="ativo" aria-current="page">${it[2]}</a>` : `<a href="${it[0]}">${it[2]}</a>`);
  // no delivery, "Início" volta para a home da marca (index); a home do delivery é "Delivery"
  const nav = MENU_SITE;
  const header = `
  <header class="header${site ? ' header-site' : ''}">
    <div class="container">
      <a href="index.html" class="logo" aria-label="${esc(nome)}, página inicial"><picture><source type="image/webp" srcset="img/logo-escuro-128.webp 128w, img/logo-escuro-192.webp 192w, img/logo-escuro-256.webp 256w" sizes="40px"><img src="img/logo.jpg" alt="" width="40" height="40" decoding="async"></picture><span>${esc(nome)}</span></a>
      <nav class="nav" aria-label="${site ? 'Site' : 'Delivery'}">${nav.map(link).join('')}</nav>
      ${subheader ? `<button type="button" class="pill-end pill-topo" data-abrir-entrega>${icone('pin')}<span data-endereco-txt>Informar endereço</span>${icone('chevron-baixo', 'chevron')}</button>` : ''}
      <div class="header-right">
        ${site ? `<a href="reservas.html" class="btn btn-sm btn-outline btn-reservar" aria-label="Reservar mesa">${icone('mesa')}<span>Reservar</span></a>
        <a href="delivery.html" class="btn btn-sm btn-delivery">${icone('moto')}<span>Pedir pizza</span></a>
        <a href="checkout.html" class="btn-carrinho" aria-label="Sua sacola" data-sacola-site hidden>${icone('sacola')}<span class="badge" data-badge></span></a>
        <button type="button" class="btn-menu-site" data-abrir-menu aria-haspopup="dialog" aria-label="Menu"><span>Menu</span>${icone('menu')}</button>`
        : `<a href="checkout.html" class="btn-carrinho" aria-label="Sua sacola">${icone('sacola')}<span class="txt">Sacola</span><span class="badge" data-badge></span></a>
        <button type="button" class="btn-menu-site" data-abrir-menu aria-haspopup="dialog" aria-label="Menu"><span>Menu</span>${icone('menu')}</button>`}
      </div>
    </div>
  </header>
  ${subheader ? `<div class="subheader"><div class="container">
      <div class="seg" data-seg>
        <button type="button" data-tipo="entrega" aria-pressed="false">Entrega</button>
        <button type="button" data-tipo="retirada" aria-pressed="false"><span class="longo">Retirar na loja</span><span class="curto">Retirada</span></button>
      </div>
      <button type="button" class="pill-end pill-sub" data-abrir-entrega>${icone('pin')}<span data-endereco-txt>Informar endereço</span>${icone('chevron-baixo', 'chevron')}</button>
      <div class="status-loja" data-status-loja role="status"><i aria-hidden="true"></i><span>…</span></div>
  </div></div><div data-faixa-fechada></div>` : ''}`;
  // tabbar do celular: os mesmos 5 itens do header; o menu sanduíche fica no header
  const tabbar = `
  <nav class="tabbar tabbar-site" aria-label="Navegação principal">
    ${MENU_SITE.map((it) => { const on = ativoNav(it, pagina); return `<a href="${it[0]}"${on ? ' class="ativo" aria-current="page"' : ''}>${icone(it[4])}${it[2]}</a>`; }).join('')}
  </nav>`;
  document.body.insertAdjacentHTML('afterbegin', header);
  const skip = qs('.skip-link'); if (skip) document.body.prepend(skip);
  document.body.insertAdjacentHTML('beforeend', tabbar + menuSiteHTML(pagina) + (site ? '' : barraSacolaHTML() + modalEntregaHTML()));
  qsa('[data-abrir-menu]').forEach((b) => b.addEventListener('click', () => { montarPostsMenu(); abrirModal('menu-site'); }));
  prepararToast(); // região "live" do toast já no carregamento (leitor de tela lê a 1ª mensagem)
  if (site) { const s = qs('[data-sacola-site]'); const mostrar = () => { if (s) s.hidden = !cart.itens().length; }; mostrar(); cart.onChange(mostrar); }
  hidratarIcones();
  atualizarBadge();
  atualizarSacola();
  cart.onChange(() => { atualizarBadge(true); atualizarSacola(); });
  window.addEventListener('ses:entrega', atualizarSubheader);
  qsa('[data-abrir-entrega]').forEach((b) => b.addEventListener('click', () => abrirModalEntrega()));
  qsa('[data-seg] button').forEach((b) => b.addEventListener('click', () => abrirModalEntrega(b.dataset.tipo)));
  atualizarSubheader();
  if (cache?.config) aplicarImagens(cache.config);
  config().then((c) => { atualizarSubheader(); pintarForno(c); aplicarImagens(c); }).catch(() => {});
  observarFixos();
  ajustarNav();
  requestAnimationFrame(() => ligarMovimento());
  iniciarPWA(); // service worker, banner "Instalar app" e push (js/pwa.js)
}

// Nav do header: o que não cabe inteiro sai (fica no Menu), do fim para o começo, sem cortar palavra.
// O item da página atual fica sempre. Roda no load, no resize e quando as fontes terminam de carregar.
function ajustarNav() {
  const nav = qs('.header .nav'); if (!nav) return;
  const caber = () => {
    const itens = qsa('a', nav);
    itens.forEach((a) => a.classList.remove('nav-sem-espaco'));
    const visiveis = () => itens.filter((a) => a.offsetWidth > 0 && !a.classList.contains('nav-sem-espaco'));
    let v = visiveis();
    for (let i = v.length - 1; i >= 0 && nav.scrollWidth > nav.clientWidth + 1; i--) {
      if (v[i].classList.contains('ativo')) continue;
      v[i].classList.add('nav-sem-espaco');
    }
  };
  caber();
  window.addEventListener('resize', caber);
  document.fonts?.ready.then(caber);
}

// Altura REAL das barras fixas (checkout cresce com a linha "falta…") e do banner de instalação → --barra-h / --banner-h
// no body. Toasts, banner e o padding do body usam essas variáveis, então nada fica coberto.
let roFixos = null;
function observarFixos() {
  if (roFixos || !('ResizeObserver' in window)) return;
  const altura = (el) => (el ? Math.ceil(el.getBoundingClientRect().height) : 0);
  const medir = () => {
    const barra = qsa('.barra-fixa').find((el) => altura(el) > 0);
    if (barra) document.body.style.setProperty('--barra-h', altura(barra) + 'px'); else document.body.style.removeProperty('--barra-h');
    const banner = qs('.banner-instalar');
    if (altura(banner) > 0) document.body.style.setProperty('--banner-h', altura(banner) + 'px'); else document.body.style.removeProperty('--banner-h');
  };
  roFixos = new ResizeObserver(medir);
  const ligar = () => qsa('.barra-fixa, .banner-instalar').forEach((el) => roFixos.observe(el));
  ligar(); medir();
  new MutationObserver(() => { ligar(); medir(); }).observe(document.body, { childList: true });
  window.addEventListener('resize', medir);
}

export function montarFooter() {
  config().then((c) => {
    const lojas = (c.lojas || []).map((l) => `<p class="footer-loja"><a href="${esc(urlCasa(l.slug))}"><b>${esc(l.nome)}</b></a><span>${esc(enderecoLoja(l))}</span></p>`).join('');
    const nomes = (c.lojas || []).map((l) => l.nome);
    const inst = c.institucional || {};
    const https = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
    const linktree = https(inst.linktree);
    // WhatsApp de delivery por loja (painel → Site → Links por loja); lojas com o mesmo número ficam juntas
    const porNumero = new Map();
    (c.lojas || []).forEach((l) => {
      const n = soDigitos(inst.lojas?.[l.slug]?.whatsapp);
      if (n.length < 12) return;
      if (!porNumero.has(n)) porNumero.set(n, []);
      porNumero.get(n).push(l.nome);
    });
    const fone = (n) => { const d = n.replace(/^55/, ''); return `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`; };
    const waLojas = [...porNumero].map(([n, ls]) => `<a href="${whatsappLink(n, 'Olá! Vim pelo site e quero pedir na ' + c.nome + ' ' + ls[0] + '.')}" target="_blank" rel="noopener">Delivery ${esc(ls.join(' / '))} · ${esc(fone(n))}</a>`).join('');
    const html = `
    <footer class="footer">
      <div class="container">
        <div>
          <h2 class="footer-titulo">${esc(c.nome)}</h2>
          <p>${esc(c.slogan || '')} · desde ${esc(c.fundacao || 2022)}</p>
          <div style="margin-top:8px">${lojas}</div>
          <p>${esc(resumoHorario(c.horario))}</p>
        </div>
        <div>
          <h2 class="footer-titulo">Delivery</h2>
          <a href="cardapio.html">Pedir pizza</a>
          <a href="cardapio.html">Cardápio</a>
          <a href="cardapio.html#combos">Combos</a>
          <a href="pedido.html">Acompanhar pedido</a>
          <a href="checkout.html">Minha sacola</a>
          <a href="conta.html">Minha conta</a>
        </div>
        <div>
          <h2 class="footer-titulo">A Sesconetto's</h2>
          <a href="historia.html">Nossa história</a>
          <a href="lojas.html">Nossas lojas</a>
          <a href="reservas.html">Reservar mesa</a>
          <a href="eventos.html">Eventos e Pacote para grupos</a>
          <a href="vivencia.html">Vivência: curso de pizza</a>
          <a href="giftcard.html">Gift card</a>
          <a href="empresas.html">Para empresas</a>
          <a href="promocoes.html">Clube e promoções</a>
          <a href="blog.html">Blog</a>
        </div>
        <div>
          <h2 class="footer-titulo">Fale com a gente</h2>
          ${waLojas || `<a href="${whatsappLink(c.whatsapp, 'Olá! Vim pelo site da ' + c.nome + '.')}" target="_blank" rel="noopener">WhatsApp ${esc(c.telefone || '')}</a>`}
          <a href="sobre.html#contato">Contato</a>
          <a href="sobre.html#avaliacoes">Avaliações</a>
          <a href="trabalhe-conosco.html">Trabalhe conosco</a>
          <a href="https://instagram.com/${esc(c.instagram || '')}" target="_blank" rel="noopener">Instagram @${esc(c.instagram || '')}</a>
          ${linktree ? `<a href="${esc(linktree)}" target="_blank" rel="noopener">Todos os nossos links</a>` : ''}
          <a href="admin/index.html" class="muted small so-navegador">Área da equipe</a>
        </div>
        <div class="legal">Entregamos em Brasília a partir da loja mais próxima${nomes.length ? ' (' + esc(nomes.join(', ')) + ')' : ''}, conforme a área de entrega e o horário de funcionamento. Cobramos taxa de entrega calculada pela distância. Nossos produtos contêm glúten e podem conter leite, ovos e traços de castanhas. Imagens ilustrativas. Bebidas alcoólicas: venda proibida para menores de 18 anos.</div>
        <div class="footer-base">
          <span>© ${new Date().getFullYear()} Sesconetto's Pizzeria. Todos os direitos reservados.</span>
          <span><a href="privacidade.html">Política de privacidade</a> · <a href="termos.html">Termos de uso</a> · <a href="cookies.html">Cookies</a> · <a href="excluir-dados.html">Excluir meus dados</a></span>
        </div>
      </div>
    </footer>
    <a class="wa-flutuante" href="${whatsappLink(c.whatsapp, 'Olá! Quero fazer um pedido na ' + c.nome + '.')}" target="_blank" rel="noopener" aria-label="Falar no WhatsApp">${icone('wa')}</a>`;
    document.body.insertAdjacentHTML('beforeend', html);
    avisoCookies();
  }).catch(() => {});
}

let nBadge = -1;
// aviso de cookies no rodapé (como no site da Coco Bambu). O site só usa armazenamento essencial; a escolha fica guardada.
function avisoCookies() {
  // no "Fechar pedido" o aviso cobria o campo do celular: lá ele não aparece (aparece na próxima página)
  if (lerLS('ses_cookies', null) || qs('.aviso-cookies') || PAGINA === 'checkout') return;
  document.body.insertAdjacentHTML('beforeend', `
    <div class="aviso-cookies" role="region" aria-label="Aviso de cookies">
      <p>Usamos só o armazenamento essencial do navegador para guardar sua sacola e deixar o site rápido. <a href="cookies.html">Política de cookies</a></p>
      <button type="button" class="btn btn-sm" data-cookies-ok>Entendi</button>
    </div>`);
  qs('[data-cookies-ok]').addEventListener('click', () => { gravarLS('ses_cookies', { ok: true, em: Date.now() }); qs('.aviso-cookies')?.remove(); });
}

function atualizarBadge(animar = false) {
  const n = cart.quantidadeTotal();
  const cresceu = nBadge >= 0 && n > nBadge; nBadge = n;
  qsa('[data-badge]').forEach((b) => {
    b.textContent = n ? n : '';
    if (animar && cresceu) { b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); }
  });
  // "Pedir agora": com itens vai direto ao checkout (vermelho); vazio leva ao cardápio (neutro)
  qsa('[data-btn-pedir]').forEach((a) => { a.href = n ? 'checkout.html' : 'cardapio.html'; a.classList.toggle('vazio', !n); });
}

// barra "1 item · R$ X · Fechar pedido" acima da tab bar (cardápio, home, conta…)
function barraSacolaHTML() {
  return `
  <div class="barra-fixa barra-sacola so-mobile" data-barra-sacola hidden role="region" aria-label="Resumo da sacola">
    <div class="container">
      <a class="btn-sacola" href="checkout.html" data-fechar-pedido>
        <span class="txt"><span class="n" data-sacola-n>0</span><span data-sacola-rotulo>Fechar pedido</span></span>
        <span class="val" data-sacola-total>R$ 0,00</span>
      </a>
    </div>
  </div>`;
}
const PAGINAS_SEM_SACOLA = ['carrinho', 'checkout'];
export function atualizarSacola() {
  const el = qs('[data-barra-sacola]'); if (!el) return;
  const n = cart.quantidadeTotal();
  const mostrar = COM_SACOLA && n > 0 && !PAGINAS_SEM_SACOLA.includes(PAGINA) && !document.body.classList.contains('tem-barra');
  el.hidden = !mostrar;
  document.body.classList.toggle('tem-sacola', mostrar);
  if (mostrar) {
    qs('[data-sacola-n]', el).textContent = n;
    qs('[data-sacola-total]', el).textContent = brl(cart.subtotal());
    qs('.btn-sacola', el).setAttribute('aria-label', `Fechar pedido: ${n} ${n === 1 ? 'item' : 'itens'}, ${brl(cart.subtotal())}`);
  }
}

// horário de hoje [abre, fecha] (chaves dom..sab)
const CHAVES_DIA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
// "hoje" é o dia em Brasília, não o do celular
export function horarioHoje(c) {
  const k = CHAVES_DIA[partesBrasilia().dow];
  return c?.horario?.[k] || null;
}
// minutos até fechar (null se fechado/sem horário), no relógio de Brasília
function minutosParaFechar(c) {
  const h = horarioHoje(c); if (!h) return null;
  const [hf, mf] = h[1].split(':').map(Number);
  const b = partesBrasilia();
  return hf * 60 + mf - (b.hora * 60 + b.min);
}
// próxima abertura ("18:00" de hoje ou do próximo dia com horário). Depois do fechamento de hoje, é a de amanhã
// (ou do próximo dia aberto): antes devolvia a de hoje e o texto dizia "Abrimos às 18:00" às 23:50.
function jaFechouHoje(c) {
  const h = horarioHoje(c); if (!h) return true;
  return minutosParaFechar(c) < 0 && partesBrasilia().hora >= Number(h[0].slice(0, 2));
}
function proximoDiaAberto(c) {
  const dow = partesBrasilia().dow;
  for (let i = 1; i <= 7; i++) { const h = c?.horario?.[CHAVES_DIA[(dow + i) % 7]]; if (h) return { dias: i, h }; }
  return null;
}
function proximaAberturaHHMM(c) {
  const h = horarioHoje(c);
  if (h && !jaFechouHoje(c)) return h[0];
  return proximoDiaAberto(c)?.h[0] || h?.[0] || '18:00';
}
// texto exibido: "18h" / "18h30" (só exibição; nenhum cálculo usa este retorno)
export function proximaAbertura(c) { return horarioCurto(proximaAberturaHHMM(c)); }
// "hoje às 18:00", "amanhã às 18:00" ou "sábado às 18:00": para frases do tipo "Abrimos ..." / "Agende para ..."
const NOMES_DIA = { dom: 'domingo', seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sab: 'sábado' };
export function quandoAbre(c) {
  const h = horarioHoje(c);
  if (h && !jaFechouHoje(c)) return `hoje às ${horarioCurto(h[0])}`;
  const p = proximoDiaAberto(c); if (!p) return `às ${proximaAbertura(c)}`;
  const k = CHAVES_DIA[(partesBrasilia().dow + p.dias) % 7];
  return `${p.dias === 1 ? 'amanhã' : NOMES_DIA[k]} às ${horarioCurto(p.h[0])}`;
}

// Assinatura "forno aceso" (docs/plano-frontend-master.md): o estado real da casa, pelo config.aberta e pelo horário.
// Aberto: "Forno aceso até 23:30". Fechado: "Forno acende às 18:00" (ou "amanhã às", se o horário de hoje já passou).
export function fornoTexto(c) {
  if (!c) return '';
  const hoje = horarioHoje(c);
  if (c.aberta) return hoje ? `Forno aceso até ${horarioCurto(hoje[1])}` : 'Forno aceso';
  // loja fechada pelo painel ("Fechar loja"): a chave é manual e pode ficar ligada depois da meia-noite,
  // então o texto não diz "hoje"
  if (c.forcar_fechada) return 'Pedidos pausados agora. Agende para outro dia';
  const q = quandoAbre(c);
  return `Forno acende ${q.startsWith('hoje ') ? q.slice(5) : q}`;
}
// preenche todo [data-forno] da página (texto + classe .aceso para o ponto de brasa)
export function pintarForno(c) {
  const t = fornoTexto(c); if (!t) return;
  qsa('[data-forno]').forEach((el) => { el.textContent = t; el.classList.toggle('aceso', !!c.aberta); el.dataset.fornoPronto = '1'; });
}
// "Vicente Pires, Asa Sul e SIG"
export function listaNatural(nomes) {
  const n = (nomes || []).filter(Boolean);
  return n.length < 2 ? (n[0] || '') : `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}`;
}

// Fotos trocadas pelo painel (config.institucional.imagens = { slot: url }). Cada elemento com data-img-slot
// recebe a nova foto; num <picture>, as <source> saem para o navegador usar a foto nova. Só aceita https:// ou img/.
export function aplicarImagens(c, raiz = document) {
  const mapa = c?.institucional?.imagens; if (!mapa || typeof mapa !== 'object') return;
  qsa('[data-img-slot]', raiz).forEach((el) => {
    const u = String(mapa[el.dataset.imgSlot] || '').trim();
    if (!(/^https:\/\/[^\s"'<>()]+$/i.test(u) || /^\/?img\/[a-z0-9._/-]+$/i.test(u))) return;
    const img = el.tagName === 'IMG' ? el : el.querySelector('img'); if (!img || img.getAttribute('src') === u) return;
    const pic = img.closest('picture'); if (pic) pic.querySelectorAll('source').forEach((x) => x.remove());
    img.removeAttribute('srcset'); img.src = u;
  });
}

export function atualizarSubheader() {
  const e = cart.entrega();
  qsa('[data-seg] button').forEach((b) => { const on = !!e && b.dataset.tipo === e.tipo; b.classList.toggle('ativo', on); b.setAttribute('aria-pressed', String(on)); });
  qsa('[data-endereco-txt]').forEach((txt) => {
    // o pill é um status (não uma pergunta): endereço + taxa, ou loja de retirada
    if (!e) txt.textContent = 'Informar endereço';
    else if (e.tipo === 'retirada') txt.textContent = `Buscar em ${e.loja_nome || lojaPorSlug(CFG, e.loja)?.nome || 'loja'} · sem taxa`;
    else txt.textContent = `${e.endereco.rua}, ${e.endereco.numero}${e.taxa != null ? ` · ${brl(e.taxa)}` : ''}`;
  });
  const st = qs('[data-status-loja]');
  const C = CFG || CFG_PRE;
  if (st && C) {
    const hoje = horarioHoje(C);
    pintarForno(C);
    st.classList.toggle('aberta', !!C.aberta);
    st.classList.toggle('fechada', !C.aberta);
    st.querySelector('span').textContent = fornoTexto(C);
    st.title = C.aberta ? 'Aberto agora' : 'Fechado agora';
    const faixa = qs('[data-faixa-fechada]');
    if (faixa) {
      const min = C.aberta ? minutosParaFechar(C) : null;
      // uma linha só (a faixa é fixa, 40px): o detalhe está no hero e no ticket da home
      if (!C.aberta) faixa.innerHTML = `<div class="faixa-fechada"><div class="container">${icone('relogio')}<span>${esc(fornoTexto(C))}</span><a href="cardapio.html">Agendar pedido</a></div></div>`;
      // urgência só quando é real: menos de 60 min para fechar
      else if (min != null && min > 0 && min < 60 && hoje) faixa.innerHTML = `<div class="faixa-fechada faixa-fechando"><div class="container">${icone('relogio')}<span>Forno aceso até ${esc(horarioCurto(hoje[1]))}. Pedidos até ${esc(horarioCurto(horaMenos(hoje[1], 30)))}</span><a href="cardapio.html">Pedir agora</a></div></div>`;
      else faixa.innerHTML = '';
      // o CSS reserva a altura da faixa (--faixa-h) por esta classe; js/pre.js já a marca antes do 1º paint quando há cache
      document.documentElement.classList.toggle('tem-faixa', !!faixa.firstChild);
    }
  }
}
function horaMenos(hhmm, min) {
  const [h, m] = hhmm.split(':').map(Number); const t = h * 60 + m - min;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

// ------------------------------------------------------------------
// Modal genérico (bottom sheet no mobile, central no desktop)
// ------------------------------------------------------------------
let ultimoFoco = null;
// Botão/gesto Voltar do Android fecha o sheet em vez de sair da página (CloseWatcher, Chrome 126+). Sem suporte: como antes.
const vigias = new Map();
function vigiarVoltar(id) {
  if (vigias.has(id) || !('CloseWatcher' in window)) return;
  try { const v = new CloseWatcher(); v.onclose = () => { vigias.delete(id); fecharModal(id); }; vigias.set(id, v); } catch {}
}
// tudo fora do sheet fica inerte (leitor de tela e Tab não saem do diálogo); desfeito ao fechar o último sheet
function inerteFundo(ligar) {
  qsa('body > :not(.modal-bg):not(#toast):not(.toast):not(script)').forEach((el) => {
    if (ligar) { if (!el.inert) { el.inert = true; el.dataset.inerte = '1'; } }
    else if (el.dataset.inerte) { el.inert = false; delete el.dataset.inerte; }
  });
}
const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
export function abrirModal(id) {
  const m = qs('#' + id); if (!m) return;
  ultimoFoco = document.activeElement;
  m.classList.add('aberto');
  document.body.style.overflow = 'hidden';
  document.body.classList.add('modal-aberto');
  vigiarVoltar(id);
  inerteFundo(true);
  const corpo = qs('.modal-corpo', m); if (corpo) corpo.scrollTop = 0;
  const sheet = qs('.modal', m); if (sheet) sheet.style.transform = '';
  // foco inicial: título do sheet (leitores de tela anunciam) sem abrir teclado. Com "Reduzir movimento" a
  // visibilidade do sheet muda no fim da transição e o focus() imediato falhava: tenta de novo no próximo
  // quadro e depois da transição
  const h = qs('h2', m);
  if (h) {
    h.tabIndex = -1;
    const focar = () => { if (m.classList.contains('aberto') && !m.contains(document.activeElement)) { try { h.focus({ preventScroll: true }); } catch {} } };
    focar(); requestAnimationFrame(focar); setTimeout(focar, 120); setTimeout(focar, 420);
  }
}
export function fecharModal(id) {
  const m = qs('#' + id); if (!m) return;
  m.classList.remove('aberto');
  vigias.get(id)?.destroy(); vigias.delete(id);
  m.style.removeProperty('--teclado');
  if (!qs('.modal-bg.aberto')) { document.body.style.overflow = ''; document.body.classList.remove('modal-aberto'); inerteFundo(false); }
  if (ultimoFoco && typeof ultimoFoco.focus === 'function') { try { ultimoFoco.focus({ preventScroll: true }); } catch {} }
  ultimoFoco = null;
}
// Tab preso dentro do sheet aberto (o fundo já é inert; isto evita o foco ir para a barra do navegador)
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Tab') return;
  const m = qs('.modal-bg.aberto'); if (!m) return;
  const f = qsa(FOCAVEIS, m).filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!f.length) { ev.preventDefault(); return; }
  const primeiro = f[0], ultimo = f[f.length - 1];
  if (ev.shiftKey && (document.activeElement === primeiro || !m.contains(document.activeElement))) { ev.preventDefault(); ultimo.focus(); }
  else if (!ev.shiftKey && document.activeElement === ultimo) { ev.preventDefault(); primeiro.focus(); }
});
// teclado aberto (iOS não encolhe o viewport): o sheet sobe o equivalente ao teclado para o rodapé continuar visível
if (window.visualViewport) {
  const ajustar = () => {
    const m = qs('.modal-bg.aberto'); if (!m) return;
    const vv = window.visualViewport;
    const dif = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    if (dif > 60) m.style.setProperty('--teclado', dif + 'px'); else m.style.removeProperty('--teclado');
  };
  window.visualViewport.addEventListener('resize', ajustar);
  window.visualViewport.addEventListener('scroll', ajustar);
}
document.addEventListener('click', (ev) => {
  const bg = ev.target.closest('.modal-bg');
  if (ev.target.closest('[data-fechar]') || (bg && ev.target === bg)) { fecharModal(bg.id); }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  const aberto = qs('.modal-bg.aberto'); if (aberto) { ev.preventDefault(); fecharModal(aberto.id); }
});

// Foco do teclado nunca fica escondido atrás das barras fixas (WCAG 2.4.11): cabeçalho/subheader/faixa no topo,
// tabbar, barra de confirmar e aviso de cookies embaixo. Complementa o scroll-padding do CSS (que não cobre tudo:
// barras de altura variável e o aviso de cookies).
function areaLivre() {
  let topo = 0; let base = innerHeight;
  qsa('.header, .subheader, .faixa-fechada').forEach((el) => {
    const cs = getComputedStyle(el); if (!['fixed', 'sticky'].includes(cs.position) || cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect(); if (r.height && r.top <= 1 && r.bottom > topo && r.bottom < innerHeight / 2) topo = r.bottom;
  });
  qsa('.tabbar, .barra-fixa, .aviso-cookies, .banner-instalar').forEach((el) => {
    if (el.hidden) return; const cs = getComputedStyle(el); if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect(); if (r.height && r.top > innerHeight / 2 && r.top < base) base = r.top;
  });
  return { topo, base };
}
let tFocoVisivel = 0;
function garantirFocoVisivel(el) {
  if (!el.isConnected || document.activeElement !== el) return;
  const r = el.getBoundingClientRect(); const { topo, base } = areaLivre(); const folga = 12;
  if (r.height > base - topo) return;
  if (r.bottom > base - folga) window.scrollBy({ top: r.bottom - base + folga, behavior: 'instant' });
  else if (r.top < topo + folga) window.scrollBy({ top: r.top - topo - folga, behavior: 'instant' });
}
document.addEventListener('focusin', (ev) => {
  const el = ev.target;
  if (!(el instanceof HTMLElement) || el === document.body || el.closest('.modal-bg, .header, .subheader, .tabbar, .barra-fixa, .aviso-cookies, .banner-instalar, #toast')) return;
  try { if (!el.matches(':focus-visible')) return; } catch {}
  // a rolagem do próprio navegador ao focar pode ser suave (html { scroll-behavior: smooth }): confere quando ela termina
  clearTimeout(tFocoVisivel);
  let feito = false; const y0 = window.scrollY;
  const conferir = () => { if (feito) return; feito = true; window.removeEventListener('scrollend', conferir); clearTimeout(tFocoVisivel); garantirFocoVisivel(el); };
  window.addEventListener('scrollend', conferir, { once: true });
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!feito && Math.abs(window.scrollY - y0) < 1) { tFocoVisivel = setTimeout(conferir, 60); } }));
  tFocoVisivel = setTimeout(conferir, 450);
});

// arrastar o sheet para baixo fecha (só quando o corpo está no topo); limiares: 100 px ou > 0,5 px/ms
function habilitarArraste(bg) {
  const sheet = qs('.modal', bg); const alca = qs('.modal-cabeca', bg); if (!sheet || !alca) return;
  let y0 = 0, t0 = 0, dy = 0, ativo = false;
  alca.addEventListener('pointerdown', (e) => {
    if (matchMedia('(min-width: 640px)').matches || e.target.closest('button')) return;
    ativo = true; y0 = e.clientY; t0 = performance.now(); dy = 0;
    sheet.classList.add('arrastando'); bg.classList.add('arrastando');
    try { alca.setPointerCapture(e.pointerId); } catch {}
  });
  alca.addEventListener('pointermove', (e) => {
    if (!ativo) return; dy = e.clientY - y0;
    // para cima: atrito (resiste em vez de parede); para baixo: 1:1 e o fundo clareia junto
    const vis = dy < 0 ? -Math.pow(-dy, .65) : dy;
    sheet.style.transform = `translateY(${vis}px)`;
    bg.style.opacity = dy > 0 ? String(Math.max(.25, 1 - dy / Math.max(240, sheet.offsetHeight))) : '';
  });
  const soltar = () => {
    if (!ativo) return; ativo = false;
    const v = dy / Math.max(1, performance.now() - t0);
    // tirar "arrastando" e a transformação inline no mesmo tick: a transição parte de onde o dedo soltou (sem piscar)
    sheet.classList.remove('arrastando'); bg.classList.remove('arrastando');
    sheet.style.transform = ''; bg.style.opacity = '';
    if (dy > 100 || v > 0.4) fecharModal(bg.id);
    dy = 0;
  };
  alca.addEventListener('pointerup', soltar);
  alca.addEventListener('pointercancel', soltar);
}
// estrutura padrão de um sheet: cabeça (puxador, fechar, título), corpo rolável e rodapé fixo
function sheetHTML(id, { titulo, sub = '', corpo, rodape = '' }) {
  return `
  <div class="modal-bg" id="${id}" role="dialog" aria-modal="true" aria-labelledby="${id}-titulo">
    <div class="modal sheet">
      <div class="modal-cabeca">
        <div class="alca" aria-hidden="true"></div>
        <button type="button" class="fechar" data-fechar aria-label="Fechar">${icone('x')}</button>
        <h2 id="${id}-titulo">${titulo}</h2>
        ${sub ? `<p class="muted small">${sub}</p>` : ''}
      </div>
      <div class="modal-corpo">${corpo}</div>
      ${rodape ? `<div class="modal-rodape">${rodape}</div>` : ''}
    </div>
  </div>`;
}

// menu completo do site (aba "Menu" no celular)
function menuSiteHTML(pagina) {
  const grupos = [
    ['Peça ou venha', [['delivery.html', 'moto', 'Delivery e retirada'], ['cardapio.html', 'pizza', 'Cardápio'], ['reservas.html', 'mesa', 'Reservar mesa'], ['lojas.html', 'pin', 'Nossas lojas']]],
    ['Experiências', [['eventos.html#casamentos', 'brinde', 'Casamentos'], ['eventos.html', 'usuario', 'Eventos e Pacote para grupos'], ['vivencia.html', 'chef', 'Vivência: curso de pizza'], ['giftcard.html', 'presente', 'Gift card'], ['empresas.html', 'predio', 'Para empresas']]],
    ['Vantagens', [['promocoes.html', 'cupom', 'Clube e promoções'], ['conta.html', 'moeda', 'Meu cashback'], ['pedido.html', 'relogio', 'Acompanhar pedido']]],
    ["Sesconetto's", [['historia.html', 'info', 'Nossa história'], ['blog.html', 'nota', 'Blog'], ['sobre.html', 'telefone', 'Contato e avaliações'], ['trabalhe-conosco.html', 'maleta', 'Trabalhe conosco']]],
  ];
  const corpo = grupos.map(([t, itens]) => `<p class="menu-grupo">${t}</p><div class="menu-lista">${itens.map(([h, ic, rot]) =>
    `<a href="${h}"${h.startsWith(pagina + '.') ? ' aria-current="page"' : ''}>${icone(ic)}<span>${rot}</span>${icone('chevron-dir', 'seta')}</a>`).join('')}</div>`).join('');
  // as fotos dos posts só entram quando o menu abre (montarPostsMenu): o sheet fechado fica fora da tela, mas
  // dentro da distância de pré-carga do lazy, e baixava ~245 KB em toda página
  return sheetHTML('menu-site', { titulo: 'Menu', corpo: `<nav class="menu-site" aria-label="Menu do site">${corpo}<p class="menu-grupo">Confira nossos posts mais recentes</p><div class="menu-posts" data-menu-posts></div></nav>` });
}
// fotos -800 (o card mostra ~170 px); a -1600 do blog é para a página do post
const fotoMenu = (u) => String(u || '').replace(/-(1600|1920)\.webp$/, '-800.webp');
function montarPostsMenu() {
  const el = qs('[data-menu-posts]'); if (!el || el.dataset.ok) return;
  el.dataset.ok = '1';
  el.innerHTML = POSTS.slice(0, 2).map((p) => `<a class="menu-post" href="post.html?p=${esc(p.slug)}"><img src="${esc(fotoMenu(p.img))}" alt="" width="800" height="500" loading="lazy" decoding="async"><span><b>${esc(p.titulo)}</b><small>${esc(dataPost(p.data))}</small></span></a>`).join('');
}

// cria (uma vez) um sheet dinâmico com a estrutura padrão e devolve o elemento.
// Usado por js/fidelidade.js (regulamento, esqueci o PIN, trocar PIN). Abrir com abrirModal(id).
export function criarSheet(id, opts) {
  let el = qs('#' + id);
  if (el) return el;
  document.body.insertAdjacentHTML('beforeend', sheetHTML(id, opts));
  el = qs('#' + id);
  habilitarArraste(el);
  return el;
}

// ------------------------------------------------------------------
// Entrega / retirada: UM componente, usado inline na tela "Fechar pedido" e dentro do sheet
// (pill do subheader, "trocar"). Estado: cart.entrega(); último endereço lembrado em LS.enderecoLembrado.
// ------------------------------------------------------------------
function enderecoLembrado() { return lerLS(LS.enderecoLembrado, null); }
function resumoEndereco(end) { return `${end.rua}, ${end.numero}${end.complemento ? ' - ' + end.complemento : ''}`; }
// distância aproximada em km (só para sugerir a loja de retirada)
function dist(l, e) { const r = Math.PI / 180, x = (e.lng - l.lng) * r * Math.cos(((e.lat + l.lat) / 2) * r), y = (e.lat - l.lat) * r; return Math.hypot(x, y) * 6371; }
// loja sugerida para retirada: a já escolhida, senão a mais perto do endereço lembrado, senão a principal
export function lojaSugerida(c, atual) {
  const lojas = (c?.lojas || []).filter((l) => l.aceita_retirada);
  let slug = atual?.tipo === 'retirada' ? atual.loja : null;
  const end = atual?.endereco || enderecoLembrado();
  if (!slug && end?.lat) slug = [...lojas].sort((a, b) => dist(a, end) - dist(b, end))[0]?.slug;
  return lojaPorSlug({ lojas }, slug);
}

// ------------------------------------------------------------------
// Achar o endereço no mapa (Nominatim/OpenStreetMap), antes de cair no centro do bairro.
// O DF escreve endereço por sigla de quadra ("SQS 308 Bloco C", "CLS 105 Bloco B", "QI 9 Conjunto 18"), que o
// mapa não acha com número e bloco. Ordem: endereço completo; rua do CEP (ViaCEP); a quadra sozinha (com a
// quadra residencial vizinha para os comércios CLS/CLN); o CEP. Só no fim, o centro do bairro (aprox: true).
// Resultado de quadra só vale se o mapa devolver a MESMA quadra (o mapa responde "CLS 404/405" para "CLS 105").
// Uma busca por segundo, como pede o Nominatim.
// ------------------------------------------------------------------
const DF_VIEWBOX = '-48.30,-15.48,-47.30,-16.06';
const SIGLAS_QUADRA = 'SQSW|SQNW|SQS|SQN|SCLSW|SCLNW|SCLS|SCLN|CLSW|CLNW|CLS|CLN|SCRS|SCRN|CRS|CRN|EQS|EQN|SHCGS|SHCGN|SHIS|SHIN|SMPW|SMDB|SHCES|QRSW|QMSW|CCSW|QNM|QNN|QNL|QND|QNA|QNB|QNC|QNE|QNF|QNG|QNH|QNJ|QNO|QNP|QNQ|QNR|QSA|QSB|QSC|QSD|QSE|QSF|QE|QI|QL|QS|QN|QR|QC|QD|AE';
const RX_QUADRA = new RegExp(`\\b(${SIGLAS_QUADRA})\\s*[-.]?\\s*(\\d{1,4})\\b`, 'i');
// comércio local ou entrequadra → superquadra residencial de mesmo número (fica do lado)
const VIZINHA = { CLS: 'SQS', SCLS: 'SQS', CLN: 'SQN', SCLN: 'SQN', CLSW: 'SQSW', SCLSW: 'SQSW', CLNW: 'SQNW', SCLNW: 'SQNW', EQS: 'SQS', EQN: 'SQN' };
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let ultimaBuscaMapa = 0;
async function buscarMapa(q, df) {
  const falta = 1050 - (Date.now() - ultimaBuscaMapa); if (falta > 0) await esperar(falta);
  ultimaBuscaMapa = Date.now();
  const u = new URL('https://nominatim.openstreetmap.org/search');
  u.searchParams.set('format', 'json'); u.searchParams.set('limit', '3'); u.searchParams.set('countrycodes', 'br'); u.searchParams.set('q', q);
  if (df) { u.searchParams.set('viewbox', DF_VIEWBOX); u.searchParams.set('bounded', '1'); }
  const ctl = 'AbortController' in window ? new AbortController() : null; const t = ctl ? setTimeout(() => ctl.abort(), 7000) : 0;
  try {
    const r = await fetch(u.toString(), { headers: { 'Accept-Language': 'pt-BR' }, signal: ctl?.signal });
    const j = await r.json();
    return Array.isArray(j) ? j : [];
  } catch { return []; } finally { clearTimeout(t); }
}
async function localizarEndereco(end) {
  const df = /^DF$/i.test(String(end.uf || 'DF').trim());
  const cidade = end.cidade || 'Brasília'; const uf = end.uf || 'DF';
  const ruas = [end.rua];
  // rua oficial do CEP (o cliente pode ter escrito diferente, ou o CEP diz a quadra certa)
  if (soDigitos(end.cep).length === 8) {
    try { const v = await buscarCep(end.cep); if (v?.rua && semAcento(v.rua) !== semAcento(end.rua)) ruas.push(v.rua); } catch {}
  }
  const tentativas = []; // [consulta, validar(resultado) | null]
  const juntar = (...p) => p.filter(Boolean).join(', ');
  // endereço com sigla de quadra: até a busca completa precisa devolver a mesma quadra
  const conferirQuadra = (rua) => {
    const m = RX_QUADRA.exec(rua || ''); if (!m) return null;
    const alvo = `${m[1].toUpperCase()}\\s*${Number(m[2])}`;
    return (x) => new RegExp(`\\b${alvo}\\b(?!\\s*/)`).test(semAcento(x.display_name));
  };
  tentativas.push([juntar(end.rua, end.numero, end.bairro, cidade, uf, 'Brasil'), conferirQuadra(end.rua)]);
  const comBairro = []; const semBairro = [];
  for (const rua of ruas) {
    const m = RX_QUADRA.exec(rua || '');
    if (!m) continue;
    const sigla = m[1].toUpperCase(); const num = String(Number(m[2]));
    const quadras = [`${sigla} ${num}`]; if (VIZINHA[sigla]) quadras.push(`${VIZINHA[sigla]} ${num}`);
    for (const qd of quadras) {
      const alvo = semAcento(qd);
      const confere = (x) => new RegExp(`\\b${alvo.replace(' ', '\\s*')}\\b(?!\\s*/)`).test(semAcento(x.display_name));
      if (end.bairro) comBairro.push([juntar(qd, end.bairro, cidade, uf), confere]);
      semBairro.push([juntar(qd, cidade, uf), confere]);
    }
  }
  tentativas.push(...comBairro, ...semBairro);
  if (ruas[1]) tentativas.push([juntar(ruas[1], end.numero, cidade, uf, 'Brasil'), conferirQuadra(ruas[1])]);
  tentativas.push([juntar(end.rua, end.bairro, cidade, uf, 'Brasil'), conferirQuadra(end.rua)]);
  if (soDigitos(end.cep).length === 8) {
    const cep = soDigitos(end.cep); const cepFmt = `${cep.slice(0, 5)}-${cep.slice(5)}`;
    tentativas.push([`${cepFmt}, Brasil`, (x) => soDigitos(x.display_name).includes(cep)]);
  }
  const vistos = new Set(); let feitas = 0;
  for (const [q, valida] of tentativas) {
    const k = semAcento(q) + (valida ? '|v' : ''); if (vistos.has(k)) continue; vistos.add(k);
    if (++feitas > 7) break; // ~7 s no máximo antes do centro do bairro
    const lista = await buscarMapa(q, df);
    const r = valida ? lista.find(valida) : lista[0];
    if (r) return { lat: Number(r.lat), lng: Number(r.lon), aprox: false, fonte: q };
  }
  // último recurso: centro do bairro (marcado como aproximado: não serve para taxa nem para "fora da área")
  if (end.bairro) {
    const lista = await buscarMapa(juntar(end.bairro, cidade, uf, 'Brasil'), df);
    if (lista[0]) return { lat: Number(lista[0].lat), lng: Number(lista[0].lon), aprox: true };
  }
  return null;
}

let seqEntrega = 0;
export function entregaHTML(idp = 'ent') {
  return `
  <div class="entrega" data-entrega>
    <div class="escolha-entrega" data-tipo-entrega role="radiogroup" aria-label="Como você recebe">
      <button type="button" role="radio" aria-checked="false" data-tipo="entrega"><div class="ic">${icone('moto')}</div><div><b>Entrega</b><small data-sub-entrega>chega em 40 a 60 min</small></div></button>
      <button type="button" role="radio" aria-checked="false" data-tipo="retirada"><div class="ic">${icone('loja')}</div><div><b>Retirar na loja</b><small data-sub-retirada>pronta em 30 a 50 min · sem taxa</small></div></button>
    </div>
    <div data-bloco-entrega hidden>
      <div class="endereco-lembrado" data-endereco-lembrado hidden></div>
      <div class="form-entrega" data-form-entrega hidden>
        <p class="small muted" style="margin:10px 0 8px">Onde entregamos?</p>
        <div class="campo"><label for="${idp}-cep">CEP <span class="muted">opcional, preenche rua e bairro</span></label><input id="${idp}-cep" name="cep" inputmode="numeric" placeholder="70000-000" autocomplete="postal-code"></div>
        <div class="campo"><label for="${idp}-rua">Rua ou quadra</label><input id="${idp}-rua" name="rua" placeholder="Rua, quadra, chácara" autocomplete="address-line1"><span class="erro-msg" data-erro-campo="rua" hidden>Falta a rua ou quadra</span></div>
        <div class="linha-campos">
          <div class="campo"><label for="${idp}-numero">Número</label><input id="${idp}-numero" name="numero" placeholder="Ex.: 12" autocomplete="off"><span class="erro-msg" data-erro-campo="numero" hidden>Falta o número</span></div>
          <div class="campo"><label for="${idp}-compl">Complemento</label><input id="${idp}-compl" name="complemento" placeholder="Apto, bloco, casa" autocomplete="address-line2"></div>
        </div>
        <div class="campo"><label for="${idp}-bairro">Bairro</label><input id="${idp}-bairro" name="bairro" placeholder="Bairro" autocomplete="address-level3"><span class="erro-msg" data-erro-campo="bairro" hidden>Falta o bairro</span></div>
        <details class="detalhe" data-ref>
          <summary>${icone('mais')} Ponto de referência</summary>
          <div class="campo"><label for="${idp}-ref">Ponto de referência</label><input id="${idp}-ref" name="referencia" placeholder="Ex.: portão verde, ao lado da padaria" autocomplete="off"></div>
        </details>
        <details class="detalhe" data-cidade>
          <summary>${icone('mais')} Não é em Brasília/DF?</summary>
          <div class="linha-campos cidade-uf">
            <div class="campo"><label for="${idp}-cidade">Cidade</label><input id="${idp}-cidade" name="cidade" value="Brasília" autocomplete="address-level2"></div>
            <div class="campo"><label for="${idp}-uf">UF</label><input id="${idp}-uf" name="uf" value="DF" maxlength="2" autocomplete="address-level1"></div>
          </div>
        </details>
        <div class="aviso erro" data-erro role="alert" hidden></div>
        <div class="acoes-entrega"><button type="button" class="btn btn-block" data-salvar>Ver taxa e continuar</button></div>
      </div>
      <div class="resumo-entrega" data-resumo role="status" hidden></div>
    </div>
    <div data-bloco-retirada hidden>
      <p class="small muted" style="margin:10px 0 8px">Em qual loja você busca?</p>
      <div class="lojas-retirada" data-lojas-retirada role="radiogroup" aria-label="Loja para retirada"></div>
      <div class="resumo-entrega" data-resumo-retirada role="status" hidden></div>
    </div>
  </div>`;
}

// monta o componente dentro de `raiz` (que já contém entregaHTML()). opts: {tipo, aoSalvar(e), noSheet}
export function montarEntrega(raiz, opts = {}) {
  // "Entrega" já vem aberta (é o canal mais comum): o cliente só toca em "Retirar na loja" se quiser
  const S = { tipo: opts.tipo || cart.entrega()?.tipo || 'entrega', calculando: false, ultimaChave: '', seq: 0, fecharForm: false };
  const $ = (sel) => qs(sel, raiz);
  const form = $('[data-form-entrega]');
  const idp = (qs('[name="cep"]', form)?.id || 'ent-cep').replace(/-cep$/, '');
  // não é um <form> (pode estar dentro do #form-checkout): campos acessados por name
  const campo = (k) => qs(`[name="${k}"]`, form);
  form.elements = new Proxy({}, { get: (_, k) => campo(k) });
  const chips = qsa('[data-tipo-entrega] button', raiz);
  const salvo = () => cart.entrega();

  // ---- estado visual ----
  function pintar() {
    const e = salvo();
    chips.forEach((b) => { const on = b.dataset.tipo === S.tipo; b.classList.toggle('ativo', on); b.setAttribute('aria-checked', String(on)); });
    $('[data-bloco-entrega]').hidden = S.tipo !== 'entrega';
    $('[data-bloco-retirada]').hidden = S.tipo !== 'retirada';
    if (S.tipo === 'entrega') pintarEntrega(e);
    if (S.tipo === 'retirada') pintarRetirada(e);
  }
  function pintarEntrega(e) {
    const lembrado = $('[data-endereco-lembrado]'); const resumo = $('[data-resumo]');
    const emUso = e?.tipo === 'entrega' && e.endereco;
    const lemb = !emUso ? enderecoLembrado() : null;
    // a taxa saiu sozinha enquanto o cliente ainda digita (complemento, referência): o formulário NÃO fecha no meio
    // da digitação (o teclado fechava e as letras se perdiam). O resumo aparece junto e o formulário fecha quando
    // o foco sai dele ou no "Ver taxa e continuar".
    const digitando = emUso && !form.hidden && !S.fecharForm && form.contains(document.activeElement) && chaveDe(e.endereco) === chaveForm();
    S.fecharForm = false;
    if (digitando) {
      lembrado.hidden = true; resumo.hidden = false;
      resumo.innerHTML = `<span class="taxa-linha">Taxa <b>${brl(e.taxa)}</b>${e.a_confirmar ? ' <span class="muted">(a confirmar pela pizzaria)</span>' : e.distancia_km ? ` · ${esc(Number(e.distancia_km).toFixed(2).replace('.', ','))} km` : ''}${e.loja_nome ? ` · sai da loja ${esc(e.loja_nome)}` : ''}</span>`;
    } else if (emUso) {
      // já escolhido: resumo com taxa e "trocar" (0 toques)
      const tinhaFoco = !form.hidden && form.contains(document.activeElement);
      form.hidden = true; lembrado.hidden = true; resumo.hidden = false;
      resumo.innerHTML = `<b>${esc(resumoEndereco(e.endereco))}</b> · ${esc(e.endereco.bairro || '')}<br><span class="taxa-linha">Taxa <b>${brl(e.taxa)}</b>${e.a_confirmar ? ' <span class="muted">(a confirmar pela pizzaria)</span>' : e.distancia_km ? ` · ${esc(Number(e.distancia_km).toFixed(2).replace('.', ','))} km` : ''}${e.loja_nome ? ` · sai da loja ${esc(e.loja_nome)}` : ''}${CFG ? ` · chega em ${esc(faixaMin(CFG.tempo_entrega_min, CFG.tempo_entrega_max))} depois de confirmar` : ''}</span> <button type="button" class="btn btn-ghost btn-sm" data-trocar-endereco>${icone('lapis')} trocar</button>`;
      qs('[data-trocar-endereco]', resumo).addEventListener('click', () => { abrirForm(e.endereco); });
      // o botão que tinha o foco sumiu com o formulário: o foco vai para o "trocar" do resumo (não cai no <body>)
      if (tinhaFoco) qs('[data-trocar-endereco]', resumo)?.focus({ preventScroll: true });
    } else if (lemb && lemb.rua) {
      // endereço lembrado do último pedido: "Usar este" em 1 toque
      form.hidden = true; resumo.hidden = true; lembrado.hidden = false;
      lembrado.innerHTML = `<div><b>${esc(resumoEndereco(lemb))}</b><small>${esc(lemb.bairro || '')}${lemb.taxa != null ? ` · taxa ${brl(lemb.taxa)}` : ''}${lemb.loja_nome ? ` · sai da loja ${esc(lemb.loja_nome)}` : ''}</small></div><div class="acoes"><button type="button" class="btn btn-sm" data-usar-endereco>Usar este</button><button type="button" class="btn btn-sm btn-ghost" data-outro-endereco>Outro endereço</button></div>`;
      qs('[data-usar-endereco]', lembrado).addEventListener('click', () => usarLembrado(lemb));
      qs('[data-outro-endereco]', lembrado).addEventListener('click', () => abrirForm(null));
    } else abrirForm(null);
  }
  function abrirForm(end) {
    form.hidden = false; $('[data-endereco-lembrado]').hidden = true; $('[data-resumo]').hidden = true;
    $('[data-erro]').hidden = true; qsa('[data-erro-campo]', form).forEach((x) => (x.hidden = true));
    const base = end || enderecoLembrado() || {};
    for (const k of ['cep', 'rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'referencia']) if (form.elements[k]) form.elements[k].value = base[k] ?? (k === 'cidade' ? 'Brasília' : k === 'uf' ? 'DF' : '');
    if (base.referencia) $('[data-ref]').open = true;
    if (base.cidade && base.cidade !== 'Brasília') $('[data-cidade]').open = true;
    S.ultimaChave = end ? chaveForm() : '';
    if (!opts.noFoco) setTimeout(() => { try { form.elements.rua.focus({ preventScroll: true }); } catch {} }, 30);
  }
  async function usarLembrado(lemb) {
    S.tipo = 'entrega'; const minha = ++S.seq;
    cart.salvarEntrega({ tipo: 'entrega', endereco: lemb, taxa: Number(lemb.taxa || 0), a_confirmar: !!lemb.a_confirmar, distancia_km: lemb.distancia_km, loja: lemb.loja, loja_nome: lemb.loja_nome });
    pintar(); opts.aoSalvar?.(cart.entrega());
    // recalcula a taxa em segundo plano (pode ter mudado desde o último pedido)
    if (lemb.lat && lemb.lng) {
      try {
        const calc = await calcularEntrega(lemb.lat, lemb.lng);
        // só atualiza se o cliente não trocou nada enquanto isso (ex.: tocou em "Retirar na loja": antes a
        // retirada era regravada com a loja e a taxa da entrega e o pedido saía como entrega)
        const agora = cart.entrega();
        if (calc?.ok && minha === S.seq && agora?.tipo === 'entrega' && chaveDe(agora.endereco) === chaveDe(lemb)) {
          cart.salvarEntrega({ ...agora, taxa: Number(calc.taxa), distancia_km: calc.distancia_km, loja: calc.loja?.slug, loja_nome: calc.loja?.nome }); pintar();
        }
      } catch {}
    }
  }
  function pintarRetirada(e) {
    const lista = $('[data-lojas-retirada]'); const resumo = $('[data-resumo-retirada]');
    config().then((c) => {
      const lojas = (c.lojas || []).filter((l) => l.aceita_retirada);
      const atual = e?.tipo === 'retirada' ? lojaPorSlug({ lojas }, e.loja) : lojaSugerida(c, e);
      // a loja marcada na lista é sempre a salva: retirada gravada sem loja (versão antiga do site) ou com
      // loja que não aceita mais retirada mostrava a principal marcada, mas o checkout pedia "Escolha a loja"
      if (atual && S.tipo === 'retirada' && e?.tipo === 'retirada' && e.loja !== atual.slug) cart.salvarEntrega({ ...e, taxa: 0, loja: atual.slug, loja_nome: atual.nome });
      const perto = !!(e?.endereco?.lat || enderecoLembrado()?.lat);
      lista.innerHTML = lojas.map((l) => `<button type="button" role="radio" aria-checked="${l.slug === atual?.slug}" class="opcao ${l.slug === atual?.slug ? 'ativo' : ''}" data-loja="${esc(l.slug)}"><b>${icone('loja')} ${esc(l.nome)}</b><small>${esc(enderecoLoja(l))}${l.slug === atual?.slug && perto ? ' · a mais perto de você' : l.principal && l.slug === atual?.slug ? ' · loja principal' : ''}</small></button>`).join('');
      qsa('[data-loja]', lista).forEach((b) => b.addEventListener('click', () => escolherLoja(lojaPorSlug({ lojas }, b.dataset.loja))));
      resumo.hidden = false;
      resumo.innerHTML = `Fica pronta em <b>${esc(faixaMin(c.tempo_retirada_min, c.tempo_retirada_max))}</b> · sem taxa<br><span class="muted">${esc(resumoHorario(c.horario))}</span>`;
    });
  }
  function escolherLoja(l) {
    if (!l) return;
    S.seq++; // invalida um cálculo de taxa em andamento
    cart.salvarEntrega({ tipo: 'retirada', taxa: 0, loja: l.slug, loja_nome: l.nome });
    qsa('[data-loja]', raiz).forEach((b) => { const on = b.dataset.loja === l.slug; b.classList.toggle('ativo', on); b.setAttribute('aria-checked', String(on)); });
    track('endereco_ok', { tipo: 'retirada', loja: l.slug });
    opts.aoSalvar?.(cart.entrega());
  }

  // ---- chips ----
  chips.forEach((b) => b.addEventListener('click', async () => {
    S.tipo = b.dataset.tipo; S.seq++; // um cálculo de taxa em andamento não grava mais nada
    if (S.tipo === 'retirada') {
      // 1 toque: a loja sugerida já fica escolhida (dá para trocar na lista)
      const c = await config(); const l = lojaSugerida(c, salvo());
      if (l && salvo()?.tipo !== 'retirada') cart.salvarEntrega({ tipo: 'retirada', taxa: 0, loja: l.slug, loja_nome: l.nome });
      pintar(); if (l) { track('endereco_ok', { tipo: 'retirada', loja: l.slug, sugerida: true }); opts.aoSalvar?.(cart.entrega()); }
      return;
    }
    // entrega: se o que está salvo é retirada, volta para o endereço lembrado (ou o formulário)
    if (salvo()?.tipo === 'retirada') cart.limparEntrega();
    pintar();
  }));

  // ---- formulário ----
  const cep = form.elements.cep;
  cep.addEventListener('input', async () => {
    cep.value = mascaraCep(cep.value);
    if (cep.value.length === 9) {
      const d = await buscarCep(cep.value);
      if (d) { if (d.rua) form.elements.rua.value = d.rua; if (d.bairro) form.elements.bairro.value = d.bairro; if (d.cidade) form.elements.cidade.value = d.cidade; if (d.uf) form.elements.uf.value = d.uf; form.elements.numero.focus(); }
    }
  });
  const CHAVE = ['rua', 'numero', 'bairro', 'cidade', 'uf', 'cep'];
  const chaveForm = () => CHAVE.map((k) => (form.elements[k].value.trim() || (k === 'cidade' ? 'Brasília' : ''))).join('|');
  const chaveDe = (end) => CHAVE.map((k) => (String(end?.[k] ?? '').trim() || (k === 'cidade' ? 'Brasília' : ''))).join('|');
  function validar(mostrar = true) {
    const end = Object.fromEntries(['cep', 'rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'referencia'].map((k) => [k, form.elements[k].value.trim()]));
    let ok = true;
    for (const k of ['rua', 'numero', 'bairro']) {
      const falta = !end[k]; const el = qs(`[data-erro-campo="${k}"]`, form);
      if (el && mostrar) {
        el.hidden = !falta; if (!el.id) el.id = `${idp}-erro-${k}`;
        const inp = form.elements[k]; if (falta) { inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', el.id); } else { inp.removeAttribute('aria-invalid'); inp.removeAttribute('aria-describedby'); }
      }
      if (falta) ok = false;
    }
    if (!end.cidade) { end.cidade = 'Brasília'; }
    return ok ? end : null;
  }
  // complemento e referência não mudam a taxa, mas o cliente pode continuar digitando enquanto ela é calculada:
  // o que vai salvo é o que está no formulário na hora de salvar (antes: o que havia quando o cálculo começou)
  const comExtrasAtuais = (end) => ({ ...end, complemento: form.elements.complemento.value.trim(), referencia: form.elements.referencia.value.trim() });
  // endereço que o mapa não acha com precisão (chácaras, quadras do Plano Piloto): o cliente diz qual casa fica
  // mais perto, o pedido vai para ela com a taxa padrão "a confirmar". Sem nova chamada à rede no toque
  // (no 4G lento a chamada perdia a corrida para o recálculo automático e o toque não fazia nada).
  function oferecerCasaMaisPerto(c, msg, perto) {
    const erro = $('[data-erro]');
    const lojas = (c.lojas || []).filter((l) => l.aceita_entrega !== false);
    // a casa mais perto da posição aproximada (centro do bairro/quadra) vem primeiro
    const ordem = perto ? [...lojas].sort((x, y) => (x.lat != null && y.lat != null ? dist(x, perto) - dist(y, perto) : 0)) : lojas;
    erro.innerHTML = `${msg}<span class="lojas-perto">${ordem.map((l, i) => `<button type="button" class="btn btn-sm btn-outline" data-loja-perto="${esc(l.slug)}">${esc(l.nome)}${perto && i === 0 ? ' <span class="muted">(mais perto)</span>' : ''}</button>`).join('')}</span>`;
    erro.hidden = false;
    qsa('[data-loja-perto]', erro).forEach((b) => b.addEventListener('click', () => {
      const l = lojas.find((x) => x.slug === b.dataset.lojaPerto); if (!l) return;
      // usa o que está no formulário AGORA (o cliente pode ter corrigido o número depois do aviso)
      const atual = validar(true); if (!atual) { qs('[aria-invalid="true"]', form)?.focus(); return; }
      // o recálculo automático (que roda ao sair do campo) não pode passar por cima desta escolha
      cancelarAuto(); S.seq++; S.ultimaChave = chaveForm();
      atual.loja_escolhida = l.slug;
      const e = { tipo: 'entrega', endereco: atual, taxa: Number(c.taxa_padrao ?? 0), a_confirmar: true, distancia_km: null, loja: l.slug, loja_nome: l.nome };
      cart.salvarEntrega(e); erro.hidden = true;
      gravarLS(LS.enderecoLembrado, { ...atual, taxa: e.taxa, a_confirmar: true, loja: l.slug, loja_nome: l.nome });
      track('endereco_ok', { tipo: 'entrega', sem_mapa: true, loja: l.slug });
      S.fecharForm = true; pintar(); opts.aoSalvar?.(e);
    }));
    if (cart.entrega()?.tipo === 'entrega') { cart.limparEntrega(); opts.aoSalvar?.(null); }
  }
  async function calcular(end, foco = true) {
    if (S.calculando) return; S.calculando = true;
    const minha = ++S.seq;
    // o cliente pode tocar em "Retirar na loja" (ou mudar o endereço) enquanto a taxa é calculada: aí este
    // cálculo não vale mais e não pode gravar uma entrega por cima da escolha nova
    const valeAinda = () => minha === S.seq && S.tipo === 'entrega' && chaveForm() === chaveDe(end);
    const erro = $('[data-erro]'); const btn = $('[data-salvar]');
    erro.hidden = true; btn.disabled = true; btn.textContent = 'Calculando a taxa…';
    try {
      const geo = await localizarEndereco(end);
      if (!valeAinda()) return;
      const c = await config();
      if (!geo || geo.aprox) {
        // sem o ponto exato não dá para calcular a taxa nem dizer "fora da área": o centro do bairro pode
        // ficar a 5 km do endereço (Asa Sul) ou fora do raio (Lago Norte) com o endereço dentro
        const msg = geo
          ? 'Não achamos o número exato no mapa (acontece nas quadras e chácaras). Escolha a casa mais perto de você; a equipe confirma a taxa pelo WhatsApp:'
          : 'Não achamos esse endereço no mapa. Confira rua, número e bairro ou escolha a casa mais perto de você (a equipe confirma a taxa pelo WhatsApp):';
        oferecerCasaMaisPerto(c, msg, geo);
        return;
      }
      end.lat = geo.lat; end.lng = geo.lng; end.aprox = false;
      const calc = await calcularEntrega(geo.lat, geo.lng); if (!valeAinda()) return;
      if (!calc.ok && calc.motivo === 'sem_loja') { erro.textContent = 'Hoje nenhuma loja está entregando. Dá para retirar na loja ou falar com a gente no WhatsApp.'; erro.hidden = false; return; }
      if (!calc.ok) {
        // o endereço salvo antes não vale mais: o cliente trocou por um fora da área
        if (cart.entrega()?.tipo === 'entrega') { cart.limparEntrega(); opts.aoSalvar?.(null); }
        const l = lojaSugerida(c, { endereco: end }); // a casa mais perto deste endereço (não a do último pedido)
        if (!valeAinda()) return;
        erro.innerHTML = `Esse endereço fica a <b>${esc(Number(calc.distancia_km).toFixed(2).replace('.', ','))} km</b> da loja mais perto, entregamos até ${calc.raio_km} km. Dá para <b>retirar na loja${l ? ' ' + esc(l.nome) : ''}</b> ou combinar pelo WhatsApp.`;
        erro.hidden = false; return;
      }
      const final = comExtrasAtuais(end);
      final.distancia_km = calc.distancia_km;
      const e = { tipo: 'entrega', endereco: final, taxa: Number(calc.taxa), a_confirmar: !!calc.a_confirmar, distancia_km: calc.distancia_km, loja: calc.loja?.slug, loja_nome: calc.loja?.nome };
      cart.salvarEntrega(e);
      gravarLS(LS.enderecoLembrado, { ...final, taxa: e.taxa, a_confirmar: e.a_confirmar, distancia_km: e.distancia_km, loja: e.loja, loja_nome: e.loja_nome });
      S.ultimaChave = chaveForm();
      track('endereco_ok', { tipo: 'entrega', taxa: e.taxa, km: e.distancia_km });
      pintar();
      opts.aoSalvar?.(e);
    } catch (err) {
      erro.textContent = 'Não conseguimos calcular a taxa agora. Tente de novo em instantes, o pedido continua salvo.'; erro.hidden = false;
    } finally { S.calculando = false; btn.disabled = false; btn.textContent = 'Ver taxa e continuar'; if (!erro.hidden && foco) erro.scrollIntoView({ block: 'nearest' }); }
  }
  const enviar = () => { const end = validar(true); if (!end) { qs('[aria-invalid="true"]', form)?.focus(); return; } S.fecharForm = true; cancelarAuto(); calcular(end); };
  ['rua', 'numero', 'bairro'].forEach((k) => form.elements[k].addEventListener('input', () => { if (form.elements[k].value.trim()) { form.elements[k].removeAttribute('aria-invalid'); const el = qs(`[data-erro-campo="${k}"]`, form); if (el) el.hidden = true; } }));
  $('[data-salvar]').addEventListener('click', enviar);
  form.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); enviar(); } });
  // taxa calculada sozinha quando rua, número e bairro estão preenchidos (sem toque extra). Timer próprio (não o
  // debounce do util) para poder ser cancelado pelo toque na casa mais perto e pelo "Ver taxa e continuar"
  let tAuto = 0;
  const cancelarAuto = () => clearTimeout(tAuto);
  const auto = () => {
    clearTimeout(tAuto);
    tAuto = setTimeout(() => { S.fecharForm = false; if (form.hidden || S.tipo !== 'entrega') return; const end = validar(false); if (!end) return; const k = chaveForm(); if (k === S.ultimaChave) return; S.ultimaChave = k; calcular(end, false); }, 700);
  };
  // no "change" (ao sair do campo), nunca no meio da digitação: o número não fica pela metade. Vale para
  // qualquer campo do endereço, para que corrigir só o número também recalcule (antes saía o endereço antigo)
  CHAVE.forEach((k) => form.elements[k].addEventListener('change', auto));
  // complemento e ponto de referência não mudam a taxa: entram direto no endereço já escolhido, sem recálculo
  ['complemento', 'referencia'].forEach((k) => form.elements[k].addEventListener('input', () => {
    const e = cart.entrega();
    if (S.tipo !== 'entrega' || e?.tipo !== 'entrega' || !e.endereco || chaveDe(e.endereco) !== chaveForm()) return;
    const v = form.elements[k].value.trim();
    if ((e.endereco[k] || '') === v) return;
    const endereco = { ...e.endereco, [k]: v };
    cart.salvarEntrega({ ...e, endereco });
    const lemb = enderecoLembrado(); if (lemb && chaveDe(lemb) === chaveDe(endereco)) gravarLS(LS.enderecoLembrado, { ...lemb, [k]: v });
  }));
  // o formulário ficou aberto porque o cliente digitava quando a taxa saiu: fecha quando o foco sai dele
  form.addEventListener('focusout', (ev) => {
    if (form.contains(ev.relatedTarget)) return;
    setTimeout(() => {
      if (form.hidden || form.contains(document.activeElement) || S.calculando) return;
      const e = cart.entrega();
      if (S.tipo === 'entrega' && e?.tipo === 'entrega' && e.endereco && chaveDe(e.endereco) === chaveForm()) pintar();
    }, 200);
  });

  config().then((c) => {
    $('[data-sub-entrega]').textContent = `chega em ${faixaMin(c.tempo_entrega_min, c.tempo_entrega_max)}${c.raio_entrega_km ? ` · até ${Number(c.raio_entrega_km)} km das lojas` : ''}`;
    $('[data-sub-retirada]').textContent = `pronta em ${faixaMin(c.tempo_retirada_min, c.tempo_retirada_max)} · sem taxa`;
    chips[0].disabled = c.aceita_entrega === false; chips[1].disabled = c.aceita_retirada === false;
    if (c.aceita_entrega === false && S.tipo === 'entrega' && !cart.entrega()) S.tipo = 'retirada';
    pintar();
  }).catch(pintar);
  pintar();
  // formulário aberto com endereço diferente do escolhido (ex.: trocou o número e não tocou em "Ver taxa e continuar")
  function pendente() {
    if (S.tipo !== 'entrega' || form.hidden || $('[data-bloco-entrega]').hidden) return false;
    if (S.calculando) return true;
    const e = cart.entrega();
    if (e?.tipo !== 'entrega' || !e.endereco) return false; // sem endereço: o checkout já pede "Falta o endereço"
    return chaveDe(e.endereco) !== chaveForm();
  }
  return { pintar, pendente, calcularAgora: enviar, setTipo(t) { S.tipo = t; S.seq++; pintar(); } };
}

// ---- sheet (host do componente): pill do subheader, "trocar", páginas fora do fechamento ----
function modalEntregaHTML() {
  return sheetHTML('modal-entrega', {
    titulo: 'Como você recebe?',
    corpo: entregaHTML('sh'),
    rodape: `<a class="link-secundario" href="cardapio.html" data-fechar data-ver-cardapio>Ver o cardápio primeiro</a>`,
  });
}
let compSheet = null;
export function abrirModalEntrega(tipo) {
  const m = qs('#modal-entrega'); if (!m) return;
  if (!compSheet) compSheet = montarEntrega(qs('[data-entrega]', m), { noFoco: true, aoSalvar: () => { toast(cart.entrega()?.tipo === 'retirada' ? `Retirada na loja ${cart.entrega().loja_nome}` : 'Endereço salvo'); fecharModal('modal-entrega'); } });
  compSheet.setTipo(tipo || cart.entrega()?.tipo || 'entrega');
  const ver = qs('[data-ver-cardapio]', m); if (ver) ver.hidden = PAGINA === 'cardapio' || PAGINA === 'checkout';
  abrirModal('modal-entrega');
}
function ligarSheets() {
  const m = qs('#modal-entrega'); if (!m || m._ligado) return; m._ligado = true;
  habilitarArraste(m);
}
document.addEventListener('DOMContentLoaded', ligarSheets);
setTimeout(ligarSheets, 0);

// garante que há entrega escolhida antes de seguir; retorna true se ok
export function exigirEntrega() {
  if (cart.entrega()) return true;
  abrirModalEntrega();
  return false;
}

// ------------------------------------------------------------------
// "Completa com": 3 sugestões (bebida mais pedida, doce, molho) com "+" de 1 toque. Sem sheet.
// ------------------------------------------------------------------
export async function sugestoesCompleta(itens) {
  const d = await carregarCardapio();
  const na = new Set(itens.map((i) => i.slug).filter(Boolean));
  const temDoce = itens.some((i) => i.tipo === 'pizza' && (i.sabores || []).some((s) => d.saboresPorSlug[s]?.tipo === 'doce')) || itens.some((i) => d.produtosPorSlug[i.slug]?.categoria === 'sobremesas');
  const disp = (p) => p.disponivel && !na.has(p.slug) && !(Array.isArray(p.passos) && p.passos.length);
  const bebida = d.produtos.filter((p) => p.categoria === 'bebidas' && disp(p)).sort((a, b) => (b.tags?.includes('mais-pedida') ? 1 : 0) - (a.tags?.includes('mais-pedida') ? 1 : 0) || a.ordem - b.ordem)[0];
  const doce = temDoce ? null : d.produtos.filter((p) => p.categoria === 'sobremesas' && disp(p)).sort((a, b) => (b.tags?.includes('mais-pedida') ? 1 : 0) - (a.tags?.includes('mais-pedida') ? 1 : 0) || a.ordem - b.ordem)[0];
  const molho = d.produtos.filter((p) => p.categoria === 'molhos' && disp(p)).sort((a, b) => (b.tags?.includes('mais-pedida') ? 1 : 0) - (a.tags?.includes('mais-pedida') ? 1 : 0) || a.ordem - b.ordem)[0];
  return [bebida, doce, molho].filter(Boolean).slice(0, 3);
}

export function tagHTML(t) {
  const nomes = { 'mais-pedida': 'Mais pedida', novidade: 'Novidade', vegetariana: 'Vegetariana', vegana: 'Vegana', esgotado: 'Esgotado' };
  return `<span class="tag ${esc(t)}">${nomes[t] || esc(t)}</span>`;
}

// skeleton com a forma dos cards (usado enquanto o cardápio carrega)
// pizza = true: geometria do card de sabor (chips de tamanho embaixo), para o conteúdo real não empurrar a página
export function skeletonCards(n = 6, pizza = false) {
  const chips = pizza ? '<div class="c"><span class="skeleton"></span><span class="skeleton"></span></div>' : '';
  return Array.from({ length: n }, () => `<div class="skeleton-card${pizza ? ' skeleton-card--pizza' : ''}" aria-hidden="true"><div class="l"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span>${pizza ? '' : '<span class="skeleton"></span>'}</div><div class="f skeleton"></div>${chips}</div>`).join('');
}
