(function () {
  'use strict';
  document.documentElement.classList.add('js');
  var calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // topo e barra do celular
  var topo = document.getElementById('topo');
  var barra = document.getElementById('barra');
  var abertura = document.querySelector('.abertura');
  var rodape = document.querySelector('.rodape');
  function aoRolar() {
    var y = window.scrollY;
    topo.classList.toggle('solido', y > abertura.offsetHeight - 90);
    var passou = y > abertura.offsetHeight * 0.7;
    var noFim = rodape.getBoundingClientRect().top < window.innerHeight;
    barra.classList.toggle('visivel', passou && !noFim);
  }
  window.addEventListener('scroll', aoRolar, { passive: true });
  window.addEventListener('resize', aoRolar);
  aoRolar();

  // aberto agora? (horário de Brasília, 18h às 23h30)
  try {
    var partes = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    var h = 0, m = 0;
    partes.forEach(function (p) { if (p.type === 'hour') h = +p.value; if (p.type === 'minute') m = +p.value; });
    var min = h * 60 + m;
    var aberto = min >= 18 * 60 && min < 23 * 60 + 30;
    var selo = document.getElementById('selo');
    if (selo) {
      selo.classList.toggle('fechado', !aberto);
      selo.querySelector('span').textContent = aberto ? 'Aberto agora, até as 23h30' : 'Abre hoje às 18h';
    }
    document.querySelectorAll('[data-abre]').forEach(function (el) { el.textContent = aberto ? 'Aberto agora' : 'Abre às 18h'; });
  } catch (e) {}

  // gaveta
  var gaveta = document.getElementById('gaveta');
  var abrir = document.querySelector('.abrir');
  var fechar = gaveta.querySelector('.fechar');
  function abrirG() {
    gaveta.hidden = false;
    requestAnimationFrame(function () { gaveta.classList.add('aberta'); setTimeout(function () { fechar.focus(); }, 60); });
    abrir.setAttribute('aria-expanded', 'true');
    document.body.classList.add('travado');
    var m = document.getElementById('conteudo'); if (m) m.inert = true;
  }
  function fecharG(volta) {
    gaveta.classList.remove('aberta');
    abrir.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('travado');
    var m = document.getElementById('conteudo'); if (m) m.inert = false;
    setTimeout(function () { if (!gaveta.classList.contains('aberta')) gaveta.hidden = true; }, 320);
    if (volta) abrir.focus();
  }
  abrir.addEventListener('click', abrirG);
  fechar.addEventListener('click', function () { fecharG(true); });
  gaveta.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { fecharG(false); }); });
  document.addEventListener('keydown', function (e) {
    if (!gaveta.classList.contains('aberta')) return;
    if (e.key === 'Escape') fecharG(true);
    if (e.key === 'Tab') {
      var f = gaveta.querySelectorAll('a,button'), p = f[0], u = f[f.length - 1];
      if (e.shiftKey && document.activeElement === p) { e.preventDefault(); u.focus(); }
      else if (!e.shiftKey && document.activeElement === u) { e.preventDefault(); p.focus(); }
    }
  });
  window.addEventListener('pageshow', function () { if (gaveta.classList.contains('aberta')) fecharG(false); });

  // mapas nos cartões das unidades, carregados quando chegam perto da tela
  function poeMapa(box) {
    if (box.querySelector('iframe')) return;
    var f = document.createElement('iframe');
    f.src = 'https://www.google.com/maps?q=' + box.getAttribute('data-q') + '&z=15&output=embed';
    f.title = 'Mapa da unidade';
    f.loading = 'lazy';
    f.referrerPolicy = 'no-referrer-when-downgrade';
    box.insertBefore(f, box.firstChild);
    var pino = box.querySelector('.pino'); if (pino) pino.remove();
  }
  var mapas = document.querySelectorAll('.unidade-mapa');
  if ('IntersectionObserver' in window) {
    var om = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { poeMapa(e.target); om.unobserve(e.target); } });
    }, { rootMargin: '300px' });
    mapas.forEach(function (m) { om.observe(m); });
  } else mapas.forEach(poeMapa);

  // filtro das perguntas
  var chips = document.querySelectorAll('.chips button');
  var perguntas = document.querySelectorAll('.faq details');
  chips.forEach(function (b) {
    b.addEventListener('click', function () {
      var f = b.getAttribute('data-f');
      chips.forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      perguntas.forEach(function (d) { d.hidden = !(f === 'todas' || d.getAttribute('data-c') === f); });
    });
  });

  // entrada suave
  var itens = document.querySelectorAll('[data-rv]');
  if (calmo || !('IntersectionObserver' in window)) itens.forEach(function (el) { el.classList.add('in'); });
  else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -6% 0px' });
    itens.forEach(function (el) { io.observe(el); });
  }
})();

// PWA: mesmo service worker do resto do site
if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {}); });

// vídeo do forno na abertura: só depois que a página carregou, sem economia de dados e sem movimento reduzido
(function () {
  var v = document.querySelector('.abertura-video');
  if (!v) return;
  var c = navigator.connection || {};
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || c.saveData || /2g/.test(c.effectiveType || '')) return;
  window.addEventListener('load', function () {
    if (!window.matchMedia('(max-width: 640px)').matches) return; // no computador fica a foto do forno
    v.src = v.getAttribute('data-src-v');
    v.addEventListener('playing', function () { v.classList.add('pronto'); }, { once: true });
    var p = v.play(); if (p && p.catch) p.catch(function () {});
  });
})();
