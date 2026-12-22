(function () {
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Menu do celular: abre um cartão abaixo da pílula, sem mudar o layout
  var topo = document.getElementById('topo');
  var btMenu = topo && topo.querySelector('.menu-bt');
  function fechar() {
    topo.classList.remove('aberto');
    btMenu.setAttribute('aria-expanded', 'false');
    btMenu.setAttribute('aria-label', 'Abrir menu');
  }
  if (btMenu) {
    btMenu.addEventListener('click', function () {
      var aberto = topo.classList.toggle('aberto');
      btMenu.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      btMenu.setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu');
    });
    topo.querySelectorAll('.gaveta a').forEach(function (a) { a.addEventListener('click', fechar); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && topo.classList.contains('aberto')) { fechar(); btMenu.focus(); } });
    document.addEventListener('click', function (e) { if (topo.classList.contains('aberto') && !topo.contains(e.target)) fechar(); });
  }

  // Entrada ao rolar
  var els = document.querySelectorAll('[data-rv]');
  if (reduz || !('IntersectionObserver' in window)) {
    els.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach(function (el) { io.observe(el); });
  }

  // Prato gira com a rolagem + barra fixa do celular
  var prato = document.getElementById('pratoImg');
  var fixa = document.getElementById('fixa');
  var hero = document.querySelector('.hero');
  var pend = false;
  function quadro() {
    pend = false;
    var y = window.scrollY;
    if (prato && !reduz && y < 1400) prato.style.transform = 'rotate(' + (y * 0.08).toFixed(2) + 'deg)';
    if (fixa && hero) fixa.classList.toggle('ver', y > hero.offsetHeight * 0.6);
  }
  window.addEventListener('scroll', function () { if (!pend) { pend = true; requestAnimationFrame(quadro); } }, { passive: true });
  quadro();

  // Trilho de pizzas: setas
  var trilho = document.getElementById('trilho');
  document.querySelectorAll('.setas button').forEach(function (b) {
    b.addEventListener('click', function () {
      trilho.scrollBy({ left: Number(b.dataset.dir) * 316, behavior: reduz ? 'auto' : 'smooth' });
    });
  });

  // Abas das unidades
  var lista = document.querySelector('.abas');
  if (lista) {
    lista.hidden = false;
    var abas = Array.prototype.slice.call(lista.querySelectorAll('[role="tab"]'));
    function ativar(aba, foco) {
      abas.forEach(function (t) {
        var sel = t === aba;
        t.setAttribute('aria-selected', sel ? 'true' : 'false');
        t.tabIndex = sel ? 0 : -1;
        var p = document.getElementById(t.getAttribute('aria-controls'));
        p.hidden = !sel;
        if (sel) {
          var f = p.querySelector('iframe[data-src]');
          if (f && !f.getAttribute('src')) f.setAttribute('src', f.dataset.src);
        }
      });
      if (foco) aba.focus();
    }
    abas.forEach(function (t, i) {
      t.addEventListener('click', function () { ativar(t); });
      t.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight') n = abas[(i + 1) % abas.length];
        if (e.key === 'ArrowLeft') n = abas[(i - 1 + abas.length) % abas.length];
        if (e.key === 'Home') n = abas[0];
        if (e.key === 'End') n = abas[abas.length - 1];
        if (n) { e.preventDefault(); ativar(n, true); }
      });
    });
    ativar(abas[0]);
  } else {
    document.querySelectorAll('iframe[data-src]').forEach(function (f) { if (!f.getAttribute('src')) f.setAttribute('src', f.dataset.src); });
  }
})();
