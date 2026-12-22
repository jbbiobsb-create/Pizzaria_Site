// Banner rotativo da home e cards de promoção.
// - O 1º slide (a casa, com "Pedir pizza") vem no HTML: é o LCP e aparece antes de qualquer JS.
// - Os outros slides entram depois, com imagem lazy, e só giram sozinhos quando a pessoa não pediu menos movimento.
// - Pausa: hover, foco dentro do banner, aba escondida e o botão de pausa (WCAG 2.2.2).
import { qs, qsa, esc } from './util.js';
import { icone } from './icons.js';
import { linkSeguro, imagemSegura, externo } from './institucional.js';
import { BANNERS_EXEMPLO, PROMOS_EXEMPLO } from './conteudo.js';

const TEMPO = 4000;
const reduzido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// banners do painel (ativos e no período: o site_conteudo já filtra); sem nenhum, os exemplos (se ligados no painel)
export function bannersParaMostrar(site, c) {
  const reais = (site?.banners || []).filter((b) => b && b.titulo);
  if (reais.length) return reais;
  return c?.institucional?.mostrar_exemplos === false ? [] : BANNERS_EXEMPLO;
}
export function promosParaMostrar(site, c) {
  const reais = (site?.banners || []).filter((b) => b && b.titulo).map((b) => ({ titulo: b.titulo, texto: b.subtitulo, img: b.imagem_url, link: b.link, cta: b.cta, dia: b.tag || '' }));
  if (reais.length) return reais;
  return c?.institucional?.mostrar_exemplos === false ? [] : PROMOS_EXEMPLO;
}

function slideHTML(b, i, n) {
  const img = imagemSegura(b.imagem_url); const href = linkSeguro(b.link); const ext = externo(href);
  return `<div class="hslide hero-promo" role="group" aria-roledescription="slide" aria-label="${i + 1} de ${n}: ${esc(b.titulo)}">
    <div class="container hero-promo-grade">
      <div class="hero-promo-txt">
        ${b.tag ? `<span class="hero-promo-tag">${esc(b.tag)}</span>` : ''}
        <h2>${esc(b.titulo)}</h2>
        ${b.subtitulo ? `<p>${esc(b.subtitulo)}</p>` : ''}
        ${href ? `<a class="btn btn-lg" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''} tabindex="-1">${esc(b.cta || 'Saiba mais')}</a>` : ''}
      </div>
      ${img ? `<div class="hero-promo-foto"><img src="${esc(img)}" alt="" loading="lazy" decoding="async" width="600" height="600"></div>` : ''}
    </div>
  </div>`;
}

export function montarHero(raiz, banners) {
  if (!raiz || !banners?.length) return;
  const trilho = qs('[data-hero-trilho]', raiz);
  const total = banners.length + 1;
  qs('.hslide', trilho).setAttribute('aria-label', `1 de ${total}: Sesconetto's`);
  trilho.insertAdjacentHTML('beforeend', banners.map((b, i) => slideHTML(b, i + 1, total)).join(''));
  const slides = qsa('.hslide', trilho);
  const ctl = qs('[data-hero-controles]', raiz);
  ctl.innerHTML = `
    <button type="button" class="hero-seta" data-ant aria-label="Banner anterior">${icone('chevron-esq')}</button>
    <div class="hero-pontos" role="group" aria-label="Escolher banner">${slides.map((_, i) => `<button type="button" data-ponto="${i}" aria-label="Banner ${i + 1}"><i></i></button>`).join('')}</div>
    <button type="button" class="hero-seta" data-prox aria-label="Próximo banner">${icone('chevron-dir')}</button>
    <button type="button" class="hero-pausa" data-pausa aria-label="Pausar banners" aria-pressed="false">${icone('pausa')}</button>`;
  ctl.hidden = false;
  const pontos = qsa('[data-ponto]', ctl);
  const atual = () => Math.round(trilho.scrollLeft / Math.max(1, trilho.clientWidth));
  let ultimo = -1;
  const pintar = () => {
    const a = atual(); if (a === ultimo) return; ultimo = a;
    pontos.forEach((p, i) => { p.classList.toggle('ativo', i === a); p.setAttribute('aria-current', i === a ? 'true' : 'false'); });
    // só o slide visível é alcançável pelo Tab (os outros ficam fora da ordem de foco)
    slides.forEach((s, i) => { s.toggleAttribute('inert', i !== a); qsa('a', s).forEach((x) => x.tabIndex = i === a ? 0 : -1); });
  };
  const ir = (i) => trilho.scrollTo({ left: ((i + slides.length) % slides.length) * trilho.clientWidth, behavior: reduzido() ? 'auto' : 'smooth' });
  trilho.addEventListener('scroll', () => requestAnimationFrame(pintar), { passive: true });
  pintar();

  let timer = null; let pausadoPeloUsuario = reduzido(); let segurando = false;
  const btnPausa = qs('[data-pausa]', ctl);
  const marcarPausa = () => {
    btnPausa.setAttribute('aria-pressed', String(pausadoPeloUsuario));
    btnPausa.setAttribute('aria-label', pausadoPeloUsuario ? 'Continuar banners' : 'Pausar banners');
    btnPausa.innerHTML = icone(pausadoPeloUsuario ? 'play' : 'pausa');
    raiz.classList.toggle('pausado', pausadoPeloUsuario || segurando);
  };
  const parar = () => { clearInterval(timer); timer = null; };
  const girar = () => { parar(); marcarPausa(); if (pausadoPeloUsuario || segurando || document.hidden) return; timer = setInterval(() => ir(atual() + 1), TEMPO); };
  qs('[data-ant]', ctl).addEventListener('click', () => { ir(atual() - 1); girar(); });
  qs('[data-prox]', ctl).addEventListener('click', () => { ir(atual() + 1); girar(); });
  pontos.forEach((p) => p.addEventListener('click', () => { ir(Number(p.dataset.ponto)); girar(); }));
  btnPausa.addEventListener('click', () => { pausadoPeloUsuario = !pausadoPeloUsuario; girar(); });
  const segurar = (v) => () => { segurando = v; girar(); };
  raiz.addEventListener('pointerenter', segurar(true)); raiz.addEventListener('pointerleave', segurar(false));
  raiz.addEventListener('focusin', segurar(true)); raiz.addEventListener('focusout', (e) => { if (!raiz.contains(e.relatedTarget)) segurar(false)(); });
  trilho.addEventListener('touchstart', segurar(true), { passive: true }); trilho.addEventListener('touchend', () => setTimeout(segurar(false), 4000), { passive: true });
  document.addEventListener('visibilitychange', girar);
  window.addEventListener('resize', () => ir(atual()));
  girar();
}

// cards de promoção (home e promocoes.html)
export function promosHTML(lista, { limite = 99 } = {}) {
  return lista.slice(0, limite).map((p) => {
    const href = linkSeguro(p.link) || 'cardapio.html'; const img = imagemSegura(p.img);
    return `<a class="promo-card" href="${esc(href)}"${externo(href) ? ' target="_blank" rel="noopener"' : ''}>
      ${img ? `<span class="promo-foto"><img src="${esc(img)}" alt="" loading="lazy" decoding="async" width="480" height="480"></span>` : ''}
      ${p.destaque ? `<span class="promo-selo">${esc(p.destaque)}</span>` : ''}
      <span class="promo-txt">
        ${p.dia ? `<small>${esc(p.dia)}</small>` : ''}
        <b>${esc(p.titulo)}</b>
        ${p.texto ? `<span>${esc(p.texto)}</span>` : ''}
        <span class="promo-cta">${esc(p.cta || 'Pedir')}</span>
      </span>
    </a>`;
  }).join('');
}
