(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // topo fica sólido depois da abertura
  var topo = document.getElementById('topo');
  var barra = document.getElementById('barra');
  var abertura = document.querySelector('.abertura');
  var rodape = document.querySelector('.rodape');
  function aoRolar() {
    var y = window.scrollY;
    topo.classList.toggle('solido', y > 40);
    var passou = y > abertura.offsetHeight * 0.8;
    var noFim = rodape.getBoundingClientRect().top < window.innerHeight - 40;
    barra.classList.toggle('visivel', passou && !noFim);
  }
  window.addEventListener('scroll', aoRolar, { passive: true });
  aoRolar();

  // fotos da abertura
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var pontos = Array.prototype.slice.call(document.querySelectorAll('.pontos button'));
  var atual = 0, timer = null;
  function mostrar(i) {
    slides[atual].classList.remove('ativo');
    pontos[atual] && pontos[atual].setAttribute('aria-current', 'false');
    atual = (i + slides.length) % slides.length;
    var img = slides[atual].querySelector('img');
    if (img.loading === 'lazy') img.loading = 'eager';
    slides[atual].classList.add('ativo');
    pontos[atual] && pontos[atual].setAttribute('aria-current', 'true');
  }
  function iniciar() {
    if (calmo) return;
    clearInterval(timer);
    timer = setInterval(function () { mostrar(atual + 1); }, 6000);
  }
  pontos.forEach(function (b, i) { b.addEventListener('click', function () { mostrar(i); iniciar(); }); });
  // pré-carrega as próximas fotos depois que a página abre
  window.addEventListener('load', function () { slides.forEach(function (s) { s.querySelector('img').loading = 'eager'; }); });
  iniciar();
  document.addEventListener('visibilitychange', function () { if (document.hidden) clearInterval(timer); else iniciar(); });

  // gaveta do celular
  var gaveta = document.getElementById('gaveta');
  var abrir = document.querySelector('.abrir-menu');
  var fechar = gaveta.querySelector('.fechar');
  function abrirG() {
    gaveta.hidden = false;
    requestAnimationFrame(function () { gaveta.classList.add('aberta'); });
    abrir.setAttribute('aria-expanded', 'true');
    document.body.classList.add('travado');
    fechar.focus();
  }
  function fecharG(volta) {
    gaveta.classList.remove('aberta');
    abrir.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('travado');
    setTimeout(function () { if (!gaveta.classList.contains('aberta')) gaveta.hidden = true; }, 360);
    if (volta) abrir.focus();
  }
  abrir.addEventListener('click', abrirG);
  fechar.addEventListener('click', function () { fecharG(true); });
  gaveta.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { fecharG(false); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && gaveta.classList.contains('aberta')) fecharG(true);
    if (e.key === 'Tab' && gaveta.classList.contains('aberta')) {
      var f = gaveta.querySelectorAll('a,button');
      var p = f[0], u = f[f.length - 1];
      if (e.shiftKey && document.activeElement === p) { e.preventDefault(); u.focus(); }
      else if (!e.shiftKey && document.activeElement === u) { e.preventDefault(); p.focus(); }
    }
  });
  window.addEventListener('pageshow', function () { if (gaveta.classList.contains('aberta')) fecharG(false); });

  // cardápio: tocar troca a foto
  var fotos = document.querySelectorAll('.carta-foto img[data-foto]');
  document.querySelectorAll('.lista button').forEach(function (b) {
    function ativar() {
      document.querySelectorAll('.lista button').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      if (fotos.length) fotos.forEach(function (f) { f.classList.toggle('ativa', f.getAttribute('data-foto') === b.getAttribute('data-p')); });
    }
    b.addEventListener('click', ativar);
    b.addEventListener('mouseenter', function () { if (window.matchMedia('(hover: hover)').matches) ativar(); });
  });

  // mapa das casas
  var casas = [
    { nome: 'SIG', q: '-15.7953,-47.9167' },
    { nome: '105 Sul', q: '-15.8113569,-47.8975066' },
    { nome: 'Vicente Pires', q: '-15.7944944,-48.0394024' }
  ];
  var frame = document.getElementById('mapa-frame');
  var rot = document.getElementById('mapa-rot');
  function carregarMapa() { if (!frame.src) frame.src = frame.getAttribute('data-src'); }
  if ('IntersectionObserver' in window) {
    var om = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { carregarMapa(); om.disconnect(); } }, { rootMargin: '400px' });
    om.observe(frame);
  } else carregarMapa();
  document.querySelectorAll('[data-mapa]').forEach(function (b) {
    b.addEventListener('click', function () {
      var c = casas[+b.getAttribute('data-mapa')];
      document.querySelectorAll('[data-mapa]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      frame.src = 'https://www.google.com/maps?q=' + c.q + '&z=15&output=embed';
      frame.title = 'Mapa da unidade ' + c.nome;
      rot.textContent = c.nome;
      var r = frame.getBoundingClientRect();
      if (r.top > window.innerHeight || r.bottom < 0) frame.parentNode.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth', block: 'center' });
    });
  });

  // entrada suave ao rolar
  var itens = document.querySelectorAll('[data-rv]');
  if (calmo || !('IntersectionObserver' in window)) {
    itens.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    itens.forEach(function (el) { io.observe(el); });
  }

  // foto da faixa desliza levemente
  var par = document.querySelector('[data-parallax]');
  if (par && !calmo) {
    var tick = false;
    window.addEventListener('scroll', function () {
      if (tick) return; tick = true;
      requestAnimationFrame(function () {
        var r = par.parentNode.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) {
          var p = (r.top + r.height) / (window.innerHeight + r.height) - 0.5;
          par.style.transform = 'translate3d(0,' + (p * 14) + '%,0)';
        }
        tick = false;
      });
    }, { passive: true });
  }
})();
