(function () {
  'use strict';

  // Menu do celular
  var botao = document.querySelector('.abre-menu');
  var gaveta = document.getElementById('gaveta');
  function fecha() {
    gaveta.classList.remove('aberta');
    botao.setAttribute('aria-expanded', 'false');
    botao.setAttribute('aria-label', 'Abrir menu');
  }
  if (botao && gaveta) {
    botao.addEventListener('click', function () {
      var abrir = !gaveta.classList.contains('aberta');
      gaveta.classList.toggle('aberta', abrir);
      botao.setAttribute('aria-expanded', String(abrir));
      botao.setAttribute('aria-label', abrir ? 'Fechar menu' : 'Abrir menu');
    });
    gaveta.addEventListener('click', function (e) { if (e.target.closest('a')) fecha(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecha(); });
    window.addEventListener('resize', function () { if (window.innerWidth >= 980) fecha(); });
  }

  // Vitrine de pizzas: tocar na lista troca a foto grande
  var foto = document.getElementById('foto-vitrine');
  var legenda = document.getElementById('leg-vitrine');
  var pratos = document.querySelectorAll('.prato');
  pratos.forEach(function (p) {
    p.addEventListener('click', function () {
      pratos.forEach(function (o) { o.setAttribute('aria-pressed', String(o === p)); });
      var src = '/img/cardapio/' + p.dataset.foto + '-600.webp';
      if (foto.getAttribute('src') === src) return;
      foto.classList.add('troca');
      var nova = new Image();
      nova.onload = nova.onerror = function () {
        foto.src = src;
        foto.alt = 'Pizza ' + p.dataset.nome;
        legenda.innerHTML = '';
        legenda.appendChild(document.createTextNode(p.dataset.nome));
        var s = document.createElement('small');
        s.textContent = p.dataset.precos;
        legenda.appendChild(s);
        requestAnimationFrame(function () { foto.classList.remove('troca'); });
      };
      nova.src = src;
      if (window.innerWidth < 900) {
        var topo = foto.closest('.vitrine').getBoundingClientRect().top;
        if (topo < 0) foto.closest('.vitrine').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // Unidades: trocar o mapa
  var mapa = document.getElementById('mapa');
  var rotulo = document.getElementById('rotulo-mapa');
  var casas = document.querySelectorAll('.casa-card');
  casas.forEach(function (c) {
    var b = c.querySelector('.ver-mapa');
    if (!b) return;
    b.addEventListener('click', function () {
      casas.forEach(function (o) { o.removeAttribute('data-ativa'); });
      c.setAttribute('data-ativa', '');
      mapa.src = 'https://www.google.com/maps?q=' + c.dataset.lat + ',' + c.dataset.lng + '&output=embed';
      mapa.title = 'Mapa da unidade ' + c.dataset.nome;
      rotulo.textContent = c.dataset.nome;
      if (window.innerWidth < 900) mapa.closest('.janela-mapa').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Barra de pedido no celular: aparece depois da abertura
  var barra = document.getElementById('barra-pedido');
  var abertura = document.querySelector('.abertura');
  var rodape = document.querySelector('.rodape');
  if (barra && 'IntersectionObserver' in window) {
    var passouAbertura = false, noRodape = false;
    function atualiza() { barra.classList.toggle('visivel', passouAbertura && !noRodape); }
    new IntersectionObserver(function (e) { passouAbertura = !e[0].isIntersecting; atualiza(); }).observe(abertura);
    new IntersectionObserver(function (e) { noRodape = e[0].isIntersecting; atualiza(); }).observe(rodape);
  }
})();
