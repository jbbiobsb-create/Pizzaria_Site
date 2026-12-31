// Home da marca (index.html), pela skill frontend-master: uma ação principal (Pedir pizza), o forno aceso,
// as mais pedidas, as casas, a massa e a família, o Pacote para grupos, avaliações reais e imprensa.
import { montarLayout, montarFooter, config, pintarForno, listaNatural } from '../ui.js';
import { siteConteudo, carregarCardapio } from '../api.js';
import { qs, qsa, esc, brl, faixaMin, resumoHorario, track } from '../util.js';
import { hidratarIcones } from '../icons.js';
import { fotoHTML, nomeCurto, descricaoCurta, tamanhosDoSabor } from '../cards.js';
import { avaliacoesHTML, linkReservas, lojasHTML, imprensaHTML, horarioCurto } from '../institucional.js';
import { montarHero, bannersParaMostrar, promosParaMostrar, promosHTML } from '../hero.js';
import { cfgFidelidade, programaAtivo, nivelBase, nivelTopo } from '../fidelidade.js';

montarLayout({ pagina: 'inicio', modo: 'site' });
montarFooter();
hidratarIcones();

qs('[data-home-imprensa]').innerHTML = imprensaHTML();
hidratarIcones();

qs('[data-pedir-hero]').addEventListener('click', () => track('home_caminho', { caminho: 'pedir' }));
qsa('[data-reservar-hero]').forEach((a) => a.addEventListener('click', () => track('home_caminho', { caminho: 'reservas' })));

(async () => {
  let c = {};
  try { c = await config(); } catch { /* sem config: a página fixa continua útil */ }
  if (c.lojas?.length) {
    qs('[data-lojas-linha]').textContent = listaNatural(c.lojas.map((l) => l.nome));
    qs('[data-lojas]').innerHTML = lojasHTML(c, { reservar: true });
    qsa('[data-reservar-loja]').forEach((a) => a.addEventListener('click', () => track('reservar', { loja: a.dataset.reservarLoja, origem: 'home' })));
  } else qs('[data-lojas]').innerHTML = '<p class="muted">Não conseguimos carregar os restaurantes agora.</p>';
  if (c.horario) qs('[data-horario-linha]').textContent = horarioCurto(resumoHorario(c.horario));
  if (c.sobre_massa) qs('[data-sobre-massa]').textContent = c.sobre_massa;
  if (c.tempo_entrega_min) qs('[data-delivery-info]').textContent = `Entrega em ${faixaMin(c.tempo_entrega_min, c.tempo_entrega_max)} ou retirada na loja, sem cadastro.`;
  pintarForno(c);
  // TagMe configurada: os botões "Reservar" da home já levam direto para a reserva
  const r = linkReservas(c);
  if (!r.wa && r.externo) qsa('[data-reservar-hero]').forEach((a) => { a.href = r.href; a.target = '_blank'; a.rel = 'noopener'; });
  if (programaAtivo(c)) { const F = cfgFidelidade(c); qs('[data-clube-pct]').textContent = (nivelBase(F).pct === nivelTopo(F).pct ? `${nivelBase(F).pct}%` : `${nivelBase(F).pct}% a ${nivelTopo(F).pct}%`) + ' de cashback em todo pedido'; }
})();

// vitrine: até 4 pizzas "mais pedidas" com foto, levando ao configurador do delivery
(async () => {
  const el = qs('[data-vitrine]');
  try {
    const d = await carregarCardapio();
    const lista = d.sabores.filter((s) => s.disponivel && s.imagem_url && s.tipo !== 'calzone');
    const top = [...lista.filter((s) => s.tags?.includes('mais-pedida')), ...lista.filter((s) => !s.tags?.includes('mais-pedida'))].slice(0, 4);
    if (!top.length) { el.closest('.secao').hidden = true; return; }
    el.innerHTML = top.map((s) => {
      const precos = tamanhosDoSabor(s).map(([, v]) => Number(v));
      return `<a class="vitrine-item" href="produto.html?sabor=${esc(s.slug)}">
        ${fotoHTML(s.imagem_url, { w: 240, cls: 'vitrine-foto' })}
        <b>${esc(nomeCurto(s.nome))}</b>
        <small>${esc(descricaoCurta(s.descricao))}</small>
        ${precos.length ? `<span class="vitrine-preco">a partir de ${brl(Math.min(...precos))}</span>` : ''}
      </a>`;
    }).join('');
  } catch { el.closest('.secao').hidden = true; }
})();

// banner rotativo + promoções da semana (painel ou exemplos) + avaliações aprovadas
(async () => {
  let site = {}; let c = {};
  try { [site, c] = await Promise.all([siteConteudo().catch(() => ({})), config().catch(() => ({}))]); } catch { /* opcional */ }
  montarHero(qs('[data-hero]'), bannersParaMostrar(site, c));
  const promos = promosParaMostrar(site, c);
  if (promos.length) { qs('[data-promos-home]').innerHTML = promosHTML(promos, { limite: 3 }); qs('[data-secao-promos]').hidden = false; }
  const av = site.avaliacoes;
  if (av?.total && av.lista?.length) {
    qs('[data-home-avaliacoes] [data-avaliacoes]').innerHTML = avaliacoesHTML(av, { limite: 3 });
    qs('[data-home-avaliacoes]').hidden = false;
    hidratarIcones();
  }
})();
