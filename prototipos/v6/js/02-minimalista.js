(function () {
  document.documentElement.classList.add('js');

  // menu do celular
  var btn = document.querySelector('.menu-btn');
  var gaveta = document.getElementById('gaveta');
  function fechar() {
    gaveta.classList.remove('aberta');
    btn.setAttribute('aria-expanded', 'false');
  }
  if (btn && gaveta) {
    btn.addEventListener('click', function () {
      var abrir = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(abrir));
      gaveta.classList.toggle('aberta', abrir);
    });
    gaveta.addEventListener('click', function (e) { if (e.target.closest('a')) fechar(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fechar(); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.topo')) fechar(); });
  }

  // pizzas: a foto do palco acompanha o nome
  var pizzas = document.querySelectorAll('.pizza');
  var fotos = document.querySelectorAll('.palco-foto img');
  function ativar(el) {
    pizzas.forEach(function (p) { p.classList.toggle('ativa', p === el); });
    var k = el.getAttribute('data-foto');
    fotos.forEach(function (f) { f.classList.toggle('vis', f.getAttribute('data-k') === k); });
  }
  pizzas.forEach(function (p) {
    p.addEventListener('mouseenter', function () { ativar(p); });
    p.addEventListener('focus', function () { ativar(p); });
  });

  // unidades: abas
  var abas = Array.prototype.slice.call(document.querySelectorAll('.aba'));
  function abrirAba(aba, foco) {
    abas.forEach(function (a) {
      var sel = a === aba;
      a.setAttribute('aria-selected', String(sel));
      a.tabIndex = sel ? 0 : -1;
      var painel = document.getElementById(a.getAttribute('aria-controls'));
      painel.hidden = !sel;
      if (sel) {
        var fr = painel.querySelector('iframe[data-src]');
        if (fr) { fr.src = fr.getAttribute('data-src'); fr.removeAttribute('data-src'); }
      }
    });
    if (foco) aba.focus();
  }
  if (abas.length) abrirAba(abas[0]);
  abas.forEach(function (a, i) {
    a.addEventListener('click', function () { abrirAba(a); });
    a.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); abrirAba(abas[(i + d + abas.length) % abas.length], true); }
    });
  });
})();
