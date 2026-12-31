(function () {
  var d = document.documentElement;
  d.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Entrada suave ao rolar
  var rises = document.querySelectorAll('.rise');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rises.forEach(function (el) { io.observe(el); });
  } else {
    rises.forEach(function (el) { el.classList.add('in'); });
  }

  // Abas das unidades (sem JS, as três aparecem empilhadas)
  var tablist = document.querySelector('.unit-tabs');
  if (tablist) {
    var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
    var select = function (tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) tab.focus();
    };
    tablist.classList.add('ready');
    select(tabs[0], false);
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t, false); });
      t.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === 'Home') n = tabs[0];
        if (e.key === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });
  }

  // Barra de pedido no celular: aparece depois da abertura, some na ação final
  var dock = document.getElementById('dock');
  var hero = document.querySelector('.hero .cta-row');
  var fin = document.querySelector('.final');
  if (dock && hero && 'IntersectionObserver' in window) {
    var heroOut = false, finIn = false;
    var link = dock.querySelector('a');
    var upd = function () {
      var show = heroOut && !finIn;
      dock.classList.toggle('off', !show);
      document.body.classList.toggle('dock-on', show);
      dock.setAttribute('aria-hidden', show ? 'false' : 'true');
      link.tabIndex = show ? 0 : -1;
    };
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { heroOut = !e.isIntersecting && e.boundingClientRect.top < 0; }); upd();
    }).observe(hero);
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { finIn = e.isIntersecting; }); upd();
    }, { threshold: 0.15 }).observe(fin);
  }
})();
