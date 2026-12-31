// Movimento do site, leve e sem biblioteca:
// - [data-contar]: números que contam de 0 até o valor quando aparecem na tela (o HTML já traz o valor final,
//   então sem JS, para robôs de busca e para quem pediu menos movimento, o número certo aparece parado).
// - .revelar: blocos que sobem e aparecem ao entrar na tela. Só ganham o estado "escondido" depois que o JS
//   confirma que vai animar (classe html.anima), então nada some se o script falhar. O hero nunca anima (LCP).
const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function contar(el) {
  const alvo = Number(el.dataset.contar); if (!Number.isFinite(alvo)) return;
  const pre = el.dataset.prefixo || ''; const suf = el.dataset.sufixo || '';
  const casas = (String(el.dataset.contar).split(/[.,]/)[1] || '').length;
  const fmt = (v) => pre + v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: !('ano' in el.dataset) }) + suf;
  const ini = Number(el.dataset.inicio || 0); const dur = 1400; const t0 = performance.now();
  const passo = (t) => {
    const p = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(ini + (alvo - ini) * e);
    if (p < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

export function ligarMovimento(raiz = document) {
  if (reduzido || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('anima');
  const io = new IntersectionObserver((entradas) => {
    entradas.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target; io.unobserve(el);
      if (el.hasAttribute('data-contar')) contar(el); else el.classList.add('visivel');
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.15 });
  raiz.querySelectorAll('[data-contar], .revelar').forEach((el) => {
    // o que já está na primeira dobra aparece direto, sem esperar (evita "piscar" na abertura)
    if (el.classList.contains('revelar') && el.getBoundingClientRect().top < innerHeight * 0.9) { el.classList.add('visivel'); return; }
    io.observe(el);
  });
}
