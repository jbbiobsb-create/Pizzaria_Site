/* Versão 07 · Jantar. Sem dependências (CSP script-src 'self'). */
(function () {
  var d = document, root = d.documentElement;
  root.classList.add('js');
  var reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function pronto(fn) { if (d.readyState !== 'loading') fn(); else d.addEventListener('DOMContentLoaded', fn); }

  pronto(function () {
    /* entradas ao rolar */
    var alvos = d.querySelectorAll('[data-rv], #relogio');
    if ('IntersectionObserver' in window && !reduz) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      alvos.forEach(function (el) { io.observe(el); });
    } else { alvos.forEach(function (el) { el.classList.add('in'); }); }

    /* nav e barra do celular */
    var nav = d.getElementById('nav'), barra = d.getElementById('barra'), hero = d.getElementById('topo');
    function rolar() {
      var y = window.scrollY;
      nav.classList.toggle('rolou', y > 40);
      var fimHero = hero.offsetHeight * 0.7;
      var rod = d.querySelector('.rodape').getBoundingClientRect().top;
      barra.classList.toggle('vis', y > fimHero && rod > window.innerHeight * 0.6 && !painel.classList.contains('aberto'));
    }

    /* painel do menu no celular: fecha ao tocar em qualquer link (inclusive Delivery) */
    var bt = d.querySelector('.menu-bt'), painel = d.getElementById('painel');
    function abrir(sim) {
      painel.classList.toggle('aberto', sim);
      bt.setAttribute('aria-expanded', sim ? 'true' : 'false');
      bt.setAttribute('aria-label', sim ? 'Fechar menu' : 'Abrir menu');
      d.body.style.overflow = sim ? 'hidden' : '';
      if (sim) { var p = painel.querySelector('a'); if (p) p.focus(); }
      rolar();
    }
    bt.addEventListener('click', function () { abrir(!painel.classList.contains('aberto')); });
    painel.addEventListener('click', function (e) { if (e.target.closest('a')) abrir(false); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && painel.classList.contains('aberto')) { abrir(false); bt.focus(); } });
    window.addEventListener('resize', function () { if (window.innerWidth >= 960 && painel.classList.contains('aberto')) abrir(false); });
    window.addEventListener('pageshow', function () { abrir(false); });
    window.addEventListener('scroll', rolar, { passive: true });
    rolar();

    /* unidades: abas com teclado e mapa carregado só quando a aba abre */
    var tabs = [].slice.call(d.querySelectorAll('.seletor [role=tab]'));
    function carregaMapa(painelCasa) {
      var f = painelCasa.querySelector('iframe[data-src]');
      if (f) { f.src = f.getAttribute('data-src'); f.removeAttribute('data-src'); }
    }
    function ativa(tab, foco) {
      tabs.forEach(function (t) {
        var sel = t === tab, p = d.getElementById(t.getAttribute('aria-controls'));
        t.setAttribute('aria-selected', sel ? 'true' : 'false');
        t.tabIndex = sel ? 0 : -1;
        p.hidden = !sel;
        if (sel) carregaMapa(p);
      });
      if (foco) tab.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { ativa(t); });
      t.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === 'Home') n = tabs[0];
        if (e.key === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); ativa(n, true); }
      });
    });
    var secCasas = d.getElementById('unidades');
    if ('IntersectionObserver' in window) {
      var io2 = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { carregaMapa(d.querySelector('.casa:not([hidden])')); io2.disconnect(); }
      }, { rootMargin: '400px 0px' });
      io2.observe(secCasas);
    } else { carregaMapa(d.querySelector('.casa:not([hidden])')); }

    /* aberto agora? horário de Brasília (UTC-3), 18h às 23h30 */
    var agora = new Date(), min = ((agora.getUTCHours() + 21) % 24) * 60 + agora.getUTCMinutes();
    var aberto = min >= 18 * 60 && min < 23 * 60 + 30;
    d.querySelectorAll('[data-aberto]').forEach(function (el) {
      el.classList.toggle('fechado', !aberto);
      el.querySelector('span').textContent = aberto ? 'Aberto agora, até 23h30' : 'Abre hoje às 18h';
    });

    /* carta: a foto acompanha o prato em foco (computador) */
    var foto = d.getElementById('menuFoto'), leg = d.getElementById('menuLeg'), pratos = d.querySelectorAll('.prato'), atual = 'ferrara', tm;
    function mostra(li) {
      var s = li.getAttribute('data-foto');
      pratos.forEach(function (p) { p.classList.toggle('ativo', p === li); });
      if (s === atual) return; atual = s;
      foto.classList.add('troca'); clearTimeout(tm);
      tm = setTimeout(function () {
        foto.src = '/img/cardapio/' + s + '-600.webp';
        leg.textContent = li.getAttribute('data-nome');
        foto.onload = function () { foto.classList.remove('troca'); };
      }, reduz ? 0 : 220);
    }
    pratos.forEach(function (li) {
      li.addEventListener('mouseenter', function () { if (window.innerWidth >= 960) mostra(li); });
    });
    if ('IntersectionObserver' in window) {
      var io3 = new IntersectionObserver(function (es) {
        if (window.innerWidth < 960) return;
        es.forEach(function (e) { if (e.isIntersecting) mostra(e.target); });
      }, { rootMargin: '-45% 0px -45% 0px' });
      pratos.forEach(function (li) { io3.observe(li); });
    }
  });
})();
