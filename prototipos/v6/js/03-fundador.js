(function () {
  var doc = document.documentElement;
  doc.classList.add('js');

  /* gavetas do menu flutuante: reservar e menu (uma de cada vez) */
  var nav = document.getElementById('nav');
  var pares = [
    [document.getElementById('abreRes'), document.getElementById('gavRes')],
    [document.getElementById('abreMenu'), document.getElementById('gavMenu')]
  ];
  function fecharTodas(exceto) {
    pares.forEach(function (p) {
      if (p[0] === exceto) return;
      p[0].setAttribute('aria-expanded', 'false');
      p[1].hidden = true;
      if (p[0].id === 'abreMenu') p[0].setAttribute('aria-label', 'Abrir menu');
    });
  }
  pares.forEach(function (p) {
    var bt = p[0], gav = p[1];
    bt.addEventListener('click', function (e) {
      e.preventDefault();
      var abrir = bt.getAttribute('aria-expanded') !== 'true';
      fecharTodas(bt);
      bt.setAttribute('aria-expanded', abrir ? 'true' : 'false');
      gav.hidden = !abrir;
      if (bt.id === 'abreMenu') bt.setAttribute('aria-label', abrir ? 'Fechar menu' : 'Abrir menu');
      if (abrir) { var a = gav.querySelector('a'); if (a) a.focus({ preventScroll: true }); }
    });
    gav.addEventListener('click', function (e) {
      if (e.target.closest('a')) fecharTodas(null);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    pares.forEach(function (p) { if (p[0].getAttribute('aria-expanded') === 'true') p[0].focus(); });
    fecharTodas(null);
  });
  document.addEventListener('click', function (e) {
    if (!nav.contains(e.target)) fecharTodas(null);
  });

  /* abas das unidades */
  var abas = Array.prototype.slice.call(document.querySelectorAll('.abas [role="tab"]'));
  function ativar(aba, foco) {
    abas.forEach(function (a) {
      var on = a === aba;
      a.setAttribute('aria-selected', on ? 'true' : 'false');
      a.tabIndex = on ? 0 : -1;
      document.getElementById(a.getAttribute('aria-controls')).hidden = !on;
    });
    if (foco) aba.focus();
  }
  abas.forEach(function (a, i) {
    a.addEventListener('click', function () { ativar(a); });
    a.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      ativar(abas[(i + d + abas.length) % abas.length], true);
    });
  });
  if (abas.length) ativar(abas[0]);

  /* revelação ao rolar */
  var rv = document.querySelectorAll('[data-rv]');
  var reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!('IntersectionObserver' in window) || reduz) {
    rv.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rv.forEach(function (el) { io.observe(el); });
  }

  /* índice de capítulos: marca o capítulo atual */
  var links = document.querySelectorAll('.indice a');
  if (links.length && 'IntersectionObserver' in window) {
    var mapa = {};
    links.forEach(function (l) { mapa[l.getAttribute('href').slice(1)] = l; });
    var io2 = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return;
        links.forEach(function (l) { l.classList.remove('ativo'); l.removeAttribute('aria-current'); });
        var l = mapa[en.target.id];
        if (l) { l.classList.add('ativo'); l.setAttribute('aria-current', 'true'); }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(mapa).forEach(function (id) {
      var s = document.getElementById(id);
      if (s) io2.observe(s);
    });
  }
})();
