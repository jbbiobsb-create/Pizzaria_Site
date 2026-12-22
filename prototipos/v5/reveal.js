// Revela os blocos ao entrar na tela e liga o filtro do cardápio. Sem scroll listener.
document.documentElement.classList.add('js');
const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
const els = document.querySelectorAll('[data-rv]');
if (reduz || !('IntersectionObserver' in window)) {
  els.forEach((e) => e.classList.add('in'));
} else {
  const io = new IntersectionObserver((ents) => {
    ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  els.forEach((e) => io.observe(e));
}
const nav = document.querySelector('.ilha');
const btn = document.querySelector('.ilha .sand');
btn?.addEventListener('click', () => {
  const aberto = nav.classList.toggle('aberto');
  btn.setAttribute('aria-expanded', String(aberto));
  document.body.style.overflow = aberto ? 'hidden' : '';
});
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  const f = b.dataset.f;
  document.querySelectorAll('.prato').forEach((p) => { p.hidden = f !== 'todas' && p.dataset.t !== f; });
}));
