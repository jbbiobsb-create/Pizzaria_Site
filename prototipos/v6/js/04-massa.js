(function () {
  'use strict';
  var reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* menu do celular: a gaveta fica fora da barra, sem herdar transform */
  var bt = document.querySelector('.btmenu');
  var gav = document.getElementById('gaveta');
  function fecha() { gav.classList.remove('aberta'); bt.setAttribute('aria-expanded', 'false'); bt.setAttribute('aria-label', 'Abrir menu'); document.body.style.overflow = ''; }
  if (bt && gav) {
    bt.addEventListener('click', function () {
      var abrir = !gav.classList.contains('aberta');
      if (!abrir) { fecha(); return; }
      gav.classList.add('aberta'); bt.setAttribute('aria-expanded', 'true'); bt.setAttribute('aria-label', 'Fechar menu');
      document.body.style.overflow = 'hidden';
    });
    gav.addEventListener('click', function (e) { if (e.target.closest('a')) fecha(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && gav.classList.contains('aberta')) { fecha(); bt.focus(); } });
    window.addEventListener('resize', function () { if (window.innerWidth >= 980) fecha(); });
  }

  /* abas das unidades */
  var abas = Array.prototype.slice.call(document.querySelectorAll('.abas [role="tab"]'));
  function ativa(tab, foco) {
    abas.forEach(function (t) {
      var sel = t === tab;
      t.setAttribute('aria-selected', sel ? 'true' : 'false');
      t.tabIndex = sel ? 0 : -1;
      var p = document.getElementById(t.getAttribute('aria-controls'));
      p.hidden = !sel;
      if (sel) { var f = p.querySelector('iframe[data-src]'); if (f) { f.src = f.getAttribute('data-src'); f.removeAttribute('data-src'); } }
    });
    if (foco) tab.focus();
  }
  abas.forEach(function (t, i) {
    t.addEventListener('click', function () { ativa(t); });
    t.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); ativa(abas[(i + d + abas.length) % abas.length], true); }
    });
  });

  /* a massa cresce ao rolar: o único movimento da página */
  var bola = document.getElementById('bola');
  var rot = document.getElementById('rotulo');
  var lista = document.querySelector('.etapas');
  var etapas = Array.prototype.slice.call(document.querySelectorAll('.etapa'));
  if (!bola || !lista) return;
  var atual = -1;
  function quadro() {
    var r = lista.getBoundingClientRect();
    var vh = window.innerHeight;
    var prog = Math.min(1, Math.max(0, (vh * 0.5 - r.top) / r.height));
    var meio = vh * 0.55, idx = 0;
    etapas.forEach(function (el, i) { if (el.getBoundingClientRect().top < meio) idx = i; });
    /* cresce até o fim da fermentação (etapa 2) e depois só um pouco */
    var cresce = Math.min(1, prog / 0.33);
    bola.style.setProperty('--p', reduz ? 1 : cresce.toFixed(3));
    bola.style.setProperty('--m', idx >= 3 ? 1 : 0);
    bola.style.setProperty('--a', idx >= 2 ? 1 : 0);
    bola.classList.toggle('aberta', idx >= 2);
    bola.style.setProperty('--t', idx >= 4 ? 1 : 0);
    if (idx !== atual) {
      atual = idx;
      etapas.forEach(function (el, i) { el.classList.toggle('ativa', i === idx); });
      rot.textContent = etapas[idx].getAttribute('data-rotulo');
    }
  }
  var pend = false;
  window.addEventListener('scroll', function () { if (!pend) { pend = true; requestAnimationFrame(function () { pend = false; quadro(); }); } }, { passive: true });
  window.addEventListener('resize', quadro);
  quadro();
})();
