(function () {
  var d = document, root = d.documentElement;
  var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');

  /* escolha da unidade no cartão de reserva */
  var link = d.querySelector('[data-reserva-link]');
  var txt = d.querySelector('[data-reserva-txt]');
  var prep = { 'SIG': 'no', '105 Sul': 'na', 'Vicente Pires': 'em' };
  d.querySelectorAll('[data-reserva] input[name="casa"]').forEach(function (r) {
    r.addEventListener('change', function () {
      if (!r.checked || !link) return;
      link.href = r.dataset.url;
      txt.textContent = 'Reservar ' + prep[r.dataset.nome] + ' ' + r.dataset.nome;
    });
  });

  /* abas das unidades */
  var abas = d.querySelector('[data-abas]');
  if (abas) {
    var tabs = [].slice.call(abas.querySelectorAll('[role="tab"]'));
    var mostra = function (t, foco) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', on ? 'true' : 'false');
        x.tabIndex = on ? 0 : -1;
        d.getElementById(x.getAttribute('aria-controls')).hidden = !on;
      });
      if (foco) t.focus();
    };
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { mostra(t); });
      t.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === 'Home') n = tabs[0];
        if (e.key === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); mostra(n, true); }
      });
    });
    mostra(tabs[0]);
  }

  /* menu do celular (gaveta) */
  var gav = d.getElementById('gaveta');
  var abre = d.querySelector('[data-abre-menu]');
  var ultimo = null;
  function fecha() {
    if (gav.hidden) return;
    gav.classList.remove('vis');
    abre.setAttribute('aria-expanded', 'false');
    d.body.style.overflow = '';
    setTimeout(function () { gav.hidden = true; gav.classList.remove('on'); }, reduz ? 0 : 300);
    if (ultimo) ultimo.focus({ preventScroll: true });
  }
  if (gav && abre) {
    abre.addEventListener('click', function () {
      ultimo = abre;
      gav.hidden = false; gav.classList.add('on');
      abre.setAttribute('aria-expanded', 'true');
      d.body.style.overflow = 'hidden';
      requestAnimationFrame(function () { requestAnimationFrame(function () { gav.classList.add('vis'); }); });
      var f = gav.querySelector('.fechar'); if (f) f.focus();
    });
    gav.querySelectorAll('[data-fecha]').forEach(function (el) {
      el.addEventListener('click', function () { ultimo = null; fecha(); });
    });
    /* links externos ou de outra página (ex.: delivery) seguem normalmente; só destrava a rolagem */
    gav.querySelectorAll('.links a:not([data-fecha])').forEach(function (el) {
      el.addEventListener('click', function () { d.body.style.overflow = ''; });
    });
    d.addEventListener('keydown', function (e) {
      if (gav.hidden) return;
      if (e.key === 'Escape') fecha();
      if (e.key === 'Tab') {
        var f = gav.querySelectorAll('a,button');
        var a = f[0], z = f[f.length - 1];
        if (e.shiftKey && d.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && d.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    });
    window.addEventListener('pageshow', function () { d.body.style.overflow = ''; gav.hidden = true; gav.classList.remove('on', 'vis'); });
  }

  /* barra fixa do celular: some quando o cartão de reserva ou o fecho estão na tela */
  var barra = d.querySelector('[data-barra]');
  if (barra && 'IntersectionObserver' in window) {
    var vis = new Set();
    var io2 = new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.isIntersecting ? vis.add(e.target) : vis.delete(e.target); });
      barra.classList.toggle('fora', vis.size > 0);
    }, { threshold: 0.15 });
    ['#reservar', '.fecho', 'footer'].forEach(function (s) { var el = d.querySelector(s); if (el) io2.observe(el); });
  }

  /* entrada suave ao rolar */
  var rv = d.querySelectorAll('.rv');
  if (reduz || !('IntersectionObserver' in window)) {
    rv.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rv.forEach(function (el) { io.observe(el); });
  }
})();
