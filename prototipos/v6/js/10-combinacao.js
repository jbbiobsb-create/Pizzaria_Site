(function () {
  'use strict';
  var d = document;
  var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* abas acessíveis genéricas: setas, Home e End */
  function abas(lista, aoMudar) {
    var tabs = [].slice.call(lista.querySelectorAll('[role="tab"]'));
    function mostra(t, foco) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', on ? 'true' : 'false');
        x.tabIndex = on ? 0 : -1;
        d.getElementById(x.getAttribute('aria-controls')).hidden = !on;
      });
      if (foco) t.focus();
      if (aoMudar) aoMudar(t);
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { mostra(t); });
      t.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === 'Home') n = tabs[0];
        if (e.key === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); mostra(n, true); }
      });
    });
    return mostra;
  }

  /* ===== menu do celular: gaveta fora do cabeçalho ===== */
  var botao = d.querySelector('.abre-menu');
  var gaveta = d.getElementById('gaveta');
  var veu = d.getElementById('veu');
  var timer = null;
  function fecha(devolveFoco) {
    if (!gaveta || gaveta.hidden) return;
    gaveta.classList.remove('vis');
    botao.setAttribute('aria-expanded', 'false');
    botao.setAttribute('aria-label', 'Abrir menu');
    veu.hidden = true;
    clearTimeout(timer);
    timer = setTimeout(function () { gaveta.hidden = true; }, reduz ? 0 : 260);
    if (devolveFoco) botao.focus();
  }
  function abre() {
    clearTimeout(timer);
    gaveta.hidden = false;
    veu.hidden = false;
    botao.setAttribute('aria-expanded', 'true');
    botao.setAttribute('aria-label', 'Fechar menu');
    requestAnimationFrame(function () { requestAnimationFrame(function () { gaveta.classList.add('vis'); }); });
    var primeiro = gaveta.querySelector('a');
    if (primeiro) primeiro.focus({ preventScroll: true });
  }
  if (botao && gaveta) {
    botao.addEventListener('click', function () { gaveta.hidden ? abre() : fecha(); });
    /* qualquer link fecha, inclusive Delivery e Cardápio, que saem da página */
    gaveta.addEventListener('click', function (e) { if (e.target.closest('a')) fecha(); });
    veu.addEventListener('click', function () { fecha(); });
    d.addEventListener('keydown', function (e) {
      if (gaveta.hidden) return;
      if (e.key === 'Escape') { fecha(true); return; }
      if (e.key === 'Tab') {
        var f = [botao].concat([].slice.call(gaveta.querySelectorAll('a')));
        var a = f[0], z = f[f.length - 1];
        if (e.shiftKey && d.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && d.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    });
    window.addEventListener('resize', function () { if (window.innerWidth >= 1040) fecha(); });
    window.addEventListener('pageshow', function () { gaveta.hidden = true; gaveta.classList.remove('vis'); veu.hidden = true; botao.setAttribute('aria-expanded', 'false'); });
  }

  /* ===== cartão de ação: delivery ou reserva ===== */
  var listaAcao = d.querySelector('.abas-acao');
  var mostraAcao = null;
  if (listaAcao) {
    mostraAcao = abas(listaAcao, function (t) {
      listaAcao.setAttribute('data-ativa', t.id === 'aba-reserva' ? 'reserva' : 'delivery');
    });
  }
  /* links "Reservar" de fora (gaveta, barra, rodapé) abrem a aba de reserva */
  d.querySelectorAll('[data-abre-aba="reserva"]').forEach(function (a) {
    a.addEventListener('click', function () {
      var t = d.getElementById('aba-reserva');
      if (t && mostraAcao) mostraAcao(t);
    });
  });

  /* seletor de unidade: muda o texto e o link do botão */
  var linkRes = d.getElementById('link-reserva');
  d.querySelectorAll('[data-reserva] input[name="casa"]').forEach(function (r) {
    r.addEventListener('change', function () {
      if (!r.checked || !linkRes) return;
      linkRes.href = r.dataset.url;
      linkRes.textContent = r.dataset.rotulo;
    });
  });

  /* ===== a massa: cresce, abre, recebe molho e doura ao rolar ===== */
  var estufa = d.getElementById('estufa');
  var bola = d.getElementById('bola');
  var rotulo = d.getElementById('rotulo-massa');
  var etapas = [].slice.call(d.querySelectorAll('.etapa'));
  if (estufa && bola && etapas.length) {
    var atual = -1;
    var quadro = function () {
      var vh = window.innerHeight;
      var linha = vh * 0.6, idx = 0;
      etapas.forEach(function (el, i) { if (el.getBoundingClientRect().top < linha) idx = i; });
      /* na primeira etapa a bola cresce aos poucos (fermentando) */
      var r0 = etapas[0].getBoundingClientRect();
      var p = Math.min(1, Math.max(0, (vh * 0.9 - r0.top) / (r0.height + vh * 0.3)));
      bola.style.setProperty('--p', reduz ? '1' : p.toFixed(3));
      if (idx !== atual) {
        atual = idx;
        estufa.classList.toggle('f1', idx >= 1);
        estufa.classList.toggle('f2', idx >= 2);
        estufa.classList.toggle('f3', idx >= 3);
        etapas.forEach(function (el, i) { el.classList.toggle('ativa', i === idx); });
        rotulo.textContent = etapas[idx].getAttribute('data-rotulo');
      }
    };
    var pend = false;
    window.addEventListener('scroll', function () {
      if (pend) return;
      pend = true;
      requestAnimationFrame(function () { pend = false; quadro(); });
    }, { passive: true });
    window.addEventListener('resize', quadro);
    quadro();
  }

  /* ===== pizzas: tocar ou focar troca a foto grande ===== */
  var foto = d.getElementById('foto-vitrine');
  var legenda = d.getElementById('leg-vitrine');
  var pratos = [].slice.call(d.querySelectorAll('.prato'));
  function escolhe(p, rolar) {
    pratos.forEach(function (o) { o.setAttribute('aria-pressed', String(o === p)); });
    var src = '/img/cardapio/' + p.dataset.foto + '-600.webp';
    if (foto.getAttribute('src') !== src) {
      foto.classList.add('troca');
      var nova = new Image();
      nova.onload = nova.onerror = function () {
        foto.src = src;
        foto.alt = 'Pizza ' + p.dataset.nome;
        legenda.textContent = p.dataset.nome;
        var s = d.createElement('small');
        s.textContent = p.dataset.precos;
        legenda.appendChild(s);
        requestAnimationFrame(function () { foto.classList.remove('troca'); });
      };
      nova.src = src;
    }
    if (rolar && window.innerWidth < 960) {
      var v = foto.closest('.vitrine');
      if (v.getBoundingClientRect().top < 0) v.scrollIntoView({ behavior: reduz ? 'auto' : 'smooth', block: 'start' });
    }
  }
  if (foto && legenda) {
    pratos.forEach(function (p) {
      p.addEventListener('click', function () { escolhe(p, true); });
      p.addEventListener('focus', function () { if (p.matches(':focus-visible')) escolhe(p, false); });
    });
  }

  /* ===== unidades: abas e mapa sob demanda ===== */
  var listaUn = d.querySelector('.abas-un');
  var secUn = d.getElementById('unidades');
  var perto = false;
  function carregaMapa(painel) {
    var f = painel && painel.querySelector('iframe[data-src]');
    if (!f) return;
    f.addEventListener('load', function () { f.classList.add('ok'); }, { once: true });
    f.src = f.getAttribute('data-src');
    f.removeAttribute('data-src');
  }
  function painelAtivo() {
    var t = listaUn.querySelector('[aria-selected="true"]');
    return d.getElementById(t.getAttribute('aria-controls'));
  }
  if (listaUn) {
    abas(listaUn, function () { if (perto) carregaMapa(painelAtivo()); });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { perto = true; carregaMapa(painelAtivo()); io.disconnect(); }
      }, { rootMargin: '300px 0px' });
      io.observe(secUn);
    } else { perto = true; carregaMapa(painelAtivo()); }
  }

  /* ===== barra fixa do celular: depois da abertura, some no rodapé ===== */
  var barra = d.getElementById('barra');
  var abertura = d.querySelector('.abertura');
  var rodape = d.querySelector('.rodape');
  if (barra && abertura && rodape && 'IntersectionObserver' in window) {
    var passou = false, noRodape = false;
    var atualiza = function () { barra.classList.toggle('visivel', passou && !noRodape); };
    new IntersectionObserver(function (e) { passou = !e[0].isIntersecting; atualiza(); }).observe(abertura);
    new IntersectionObserver(function (e) { noRodape = e[0].isIntersecting; atualiza(); }).observe(rodape);
  }
})();
