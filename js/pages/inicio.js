// Home da marca (index.html): os dois caminhos da Sesconetto's (delivery e restaurante), restaurantes,
// vitrine do forno, experiências, vantagens, avaliações e história. O delivery tem a própria home: delivery.html.
import { montarLayout, montarFooter, config } from '../ui.js';
import { siteConteudo, carregarCardapio } from '../api.js';
import { qs, qsa, esc, brl, faixaMin, resumoHorario, track } from '../util.js';
import { hidratarIcones } from '../icons.js';
import { fotoHTML, nomeCurto, descricaoCurta, tamanhosDoSabor } from '../cards.js';
import { montarCarrossel, avaliacoesHTML, linkReservas, lojasHTML, cardPostHTML, imprensaHTML } from '../institucional.js';
import { POSTS } from '../conteudo.js';
import { cfgFidelidade, programaAtivo, nivelBase, nivelTopo } from '../fidelidade.js';

montarLayout({ pagina: 'inicio', modo: 'site' });
montarFooter();
hidratarIcones();

heroBanners();
qs('[data-home-blog]').innerHTML = POSTS.slice(0, 3).map(cardPostHTML).join('');
qs('[data-home-imprensa]').innerHTML = imprensaHTML();
hidratarIcones();

// banners em tela cheia: arrasta no celular, setas e bolinhas; troca sozinho a cada 7 s até a pessoa mexer
function heroBanners() {
  const raiz = qs('[data-hero-banners]'); const trilho = qs('[data-hero-trilho]', raiz);
  const pontos = qsa('[data-hero-ponto]', raiz); const n = pontos.length;
  const atual = () => Math.round(trilho.scrollLeft / Math.max(1, trilho.clientWidth));
  const ir = (i) => trilho.scrollTo({ left: ((i + n) % n) * trilho.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const pintar = () => { const a = atual(); pontos.forEach((p, i) => p.setAttribute('aria-selected', String(i === a))); };
  let timer = null; const parar = () => { clearInterval(timer); timer = null; };
  trilho.addEventListener('scroll', () => requestAnimationFrame(pintar), { passive: true });
  qs('[data-hero-ant]', raiz).addEventListener('click', () => { parar(); ir(atual() - 1); });
  qs('[data-hero-prox]', raiz).addEventListener('click', () => { parar(); ir(atual() + 1); });
  pontos.forEach((p, i) => p.addEventListener('click', () => { parar(); ir(i); }));
  trilho.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); parar(); ir(atual() + (e.key === 'ArrowRight' ? 1 : -1)); } });
  pintar();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    timer = setInterval(() => { if (!document.hidden) ir(atual() + 1); }, 7000);
    ['pointerdown', 'focusin', 'touchstart', 'wheel'].forEach((ev) => raiz.addEventListener(ev, parar, { once: true, passive: true }));
  }
}

qsa('a[href="delivery.html"]').forEach((a) => a.addEventListener('click', () => track('home_caminho', { caminho: 'delivery' })));
qsa('[data-reservar-hero], [data-reservar-caminho]').forEach((a) => a.addEventListener('click', () => track('home_caminho', { caminho: 'reservas' })));

(async () => {
  let c = {};
  try { c = await config(); } catch { /* sem config: a página fixa continua útil */ }
  if (c.lojas?.length) {
    qs('[data-lojas-linha]').textContent = c.lojas.map((l) => l.nome).join(' · ');
    qs('[data-lojas]').innerHTML = lojasHTML(c, { reservar: true });
    const sel = qs('[data-escolher-casa]');
    sel.insertAdjacentHTML('beforeend', c.lojas.map((l) => `<option value="${esc(l.slug)}">${esc(l.nome)}</option>`).join(''));
    sel.addEventListener('change', () => { if (sel.value) { track('home_casa', { loja: sel.value }); location.href = `loja.html?l=${encodeURIComponent(sel.value)}`; } });
    qsa('[data-reservar-loja]').forEach((a) => a.addEventListener('click', () => track('reservar', { loja: a.dataset.reservarLoja, origem: 'home' })));
  } else qs('[data-lojas]').innerHTML = '<p class="muted">Não conseguimos carregar os restaurantes agora.</p>';
  if (c.horario) qs('[data-horario-linha]').textContent = resumoHorario(c.horario);
  if (c.sobre_massa) qs('[data-sobre-massa]').textContent = c.sobre_massa;
  if (c.tempo_entrega_min) qs('[data-delivery-info]').textContent = `Entrega em ${faixaMin(c.tempo_entrega_min, c.tempo_entrega_max)} ou retirada na loja. Peça pelo site, sem cadastro, e acompanhe em tempo real.`;
  if (c.instagram) { const a = qs('[data-link-insta]'); a.href = `https://instagram.com/${encodeURIComponent(c.instagram)}`; a.textContent = '@' + c.instagram; }
  // TagMe configurada: os botões "Reservar" da home já levam direto para a reserva
  const r = linkReservas(c);
  if (!r.wa && r.externo) qsa('[data-reservar-hero], [data-reservar-caminho]').forEach((a) => { a.href = r.href; a.target = '_blank'; a.rel = 'noopener'; });
  if (programaAtivo(c)) { const F = cfgFidelidade(c); qs('[data-clube-pct]').textContent = `${nivelBase(F).pct}% a ${nivelTopo(F).pct}% de cashback em todo pedido`; }
})();

// vitrine: até 4 pizzas "mais pedidas" com foto, levando ao configurador do delivery
(async () => {
  const el = qs('[data-vitrine]');
  try {
    const d = await carregarCardapio();
    const lista = d.sabores.filter((s) => s.disponivel && s.imagem_url && s.tipo !== 'calzone');
    const top = [...lista.filter((s) => s.tags?.includes('mais-pedida')), ...lista.filter((s) => !s.tags?.includes('mais-pedida'))].slice(0, 4);
    if (!top.length) { el.closest('.secao').hidden = true; return; }
    el.innerHTML = top.map((s) => {
      const precos = tamanhosDoSabor(s).map(([, v]) => Number(v));
      return `<a class="vitrine-item" href="produto.html?sabor=${esc(s.slug)}">
        ${fotoHTML(s.imagem_url, { w: 240, cls: 'vitrine-foto' })}
        <b>${esc(nomeCurto(s.nome))}</b>
        <small>${esc(descricaoCurta(s.descricao))}</small>
        ${precos.length ? `<span class="vitrine-preco">a partir de ${brl(Math.min(...precos))}</span>` : ''}
      </a>`;
    }).join('');
  } catch { el.closest('.secao').hidden = true; }
})();

// banners do painel + avaliações aprovadas
(async () => {
  try {
    const site = await siteConteudo();
    montarCarrossel(qs('[data-banners]'), site.banners);
    qs('.secao-banners').hidden = qs('[data-banners]').hidden;
    const av = site.avaliacoes;
    if (av?.total && av.lista?.length) {
      qs('[data-home-avaliacoes] [data-avaliacoes]').innerHTML = avaliacoesHTML(av, { limite: 3 });
      qs('[data-home-avaliacoes]').hidden = false;
      hidratarIcones();
    }
  } catch { /* opcional */ }
})();
