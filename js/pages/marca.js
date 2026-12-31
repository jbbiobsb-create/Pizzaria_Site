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

  // aberto agora? Mesmo status do resto do site (config().aberta, do cardápio no banco): respeita
  // "Fechar loja" do painel e o horário cadastrado. Sem resposta do banco, fica o texto fixo do HTML.
  // fechada pelo painel dentro do horário: não promete "acende às 18:00", que já passou
  function dentroDoHorario(h) {
    if (!h) return false;
    var d = new Date(); var agora = d.getHours() * 60 + d.getMinutes();
    var ab = h[0].split(':'), fe = h[1].split(':');
    return agora >= +ab[0] * 60 + +ab[1] && agora < +fe[0] * 60 + +fe[1];
  }
  import('/js/ui.js').then(function (ui) {
    return ui.config().then(function (c) {
      var aberto = !!c.aberta;
      var hoje = ui.horarioHoje(c);
      var selo = document.getElementById('selo');
      if (selo) {
        selo.classList.remove('neutro');
        selo.classList.toggle('fechado', !aberto);
        selo.querySelector('span').textContent = aberto
          ? (hoje ? 'Aberto agora, até as ' + hoje[1] : 'Aberto agora')
          : (dentroDoHorario(hoje) ? 'Fechado agora' : 'Fechado agora. ' + ui.fornoTexto(c));
      }
      document.querySelectorAll('[data-abre]').forEach(function (el) {
        el.textContent = aberto ? 'Aberto agora' : 'Fechado agora';
        el.hidden = false;
      });
    });
  }).catch(function () {});

  // destaques do cardápio: confere no banco ao carregar. Sabor indisponível (ou fora do cardápio) some,
  // os preços vêm do banco e ficam no máximo 6 cards. Sem resposta do banco, ficam os 6 do HTML.
  var grade = document.querySelector('[data-destaques]');
  if (grade) import('/js/api.js').then(function (api) {
    return api.carregarCardapio().then(function (d) {
      var porSlug = (d && d.saboresPorSlug) || {};
      var brl = function (v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); };
      var mostrados = 0;
      grade.querySelectorAll('[data-sabor]').forEach(function (card) {
        var s = porSlug[card.getAttribute('data-sabor')];
        var ok = !!(s && s.disponivel && s.precos && s.precos.grande);
        if (ok && mostrados < 6) {
          mostrados++;
          card.hidden = false;
          var pr = card.querySelector('[data-preco]');
          if (pr) {
            pr.textContent = brl(s.precos.grande);
            if (s.precos.bambina) { var sm = document.createElement('small'); sm.textContent = 'Bambina ' + brl(s.precos.bambina); pr.appendChild(sm); }
          }
        } else card.hidden = true;
      });
      if (!mostrados) { var sec = grade.closest('section'); if (sec) sec.hidden = true; }
    });
  }).catch(function () {});

  // regra do cashback com os números do banco (config.fidelidade): o texto do HTML é o mesmo, com os valores de hoje
  import('/js/conteudo.js').then(function (m) {
    return import('/js/ui.js').then(function (ui) { return ui.config(); }).then(function (c) {
      var F = c && c.fidelidade;
      if (!F || F.ativo === false) { var s = document.querySelector('.cashback'); if (s) s.hidden = true; return; }
      var t = m.regraCashback(F);
      document.querySelectorAll('[data-regra-cashback]').forEach(function (el) { el.textContent = t; });
    });
  }).catch(function () {});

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
    // o pino fica até o mapa carregar: se o Google demorar ou falhar, o cartão não fica vazio
    f.addEventListener('load', function () { var pino = box.querySelector('.pino'); if (pino) pino.remove(); }, { once: true });
    box.insertBefore(f, box.firstChild);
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

// PWA: o js/pwa.js registra o service worker (depois do load, em ocioso), como no resto do site
import('/js/pwa.js').then(function (m) { m.iniciarPWA(); }).catch(function () {});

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
