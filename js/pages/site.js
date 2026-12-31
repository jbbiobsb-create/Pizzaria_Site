// Páginas do site institucional no estilo Coco Bambu: Nossa história, Blog (lista e post), Vivência (curso),
// página de cada casa (/pizzaria-<casa>, gerada por docs/casas.py; loja?l= só para casa sem página) e páginas legais. A página diz quem é em <body data-site="…">.
import { montarLayout, montarFooter, config, enderecoLoja, pintarForno, fornoTexto, aplicarImagens } from '../ui.js';
import { qs, qsa, esc, resumoHorario, whatsappLink, track } from '../util.js';
import { icone, hidratarIcones } from '../icons.js';
import { linksLoja, linkReservas, linkSeguro, externo, hubHTML, cardPostHTML, imprensaHTML, urlCasa, enderecoCompleto, horarioCurto } from '../institucional.js';
import { LINHA_DO_TEMPO, FAMILIA, NOSSA_PIZZA, POSTS, VIVENCIA, CASAS, PACOTE, SLOGAN, dataPost } from '../conteudo.js';

const PAGINA = document.body.dataset.site;
montarLayout({ pagina: PAGINA, modo: 'site' });
montarFooter();

const R = { historia, blog, post, vivencia, loja, lojas };
(R[PAGINA] || (() => {}))();
const hub = qs('[data-hub]'); if (hub) hub.innerHTML = hubHTML();
hidratarIcones();

// ------------------------------------------------------------------ partes comuns
// ------------------------------------------------------------------ nossa história
function historia() {
  qs('[data-slogan]').textContent = SLOGAN;
  qs('[data-pizza]').innerHTML = NOSSA_PIZZA.map(([ic, t, d]) => `<li><span class="ic">${icone(ic)}</span><div><b>${esc(t)}</b><br><span class="muted">${esc(d)}</span></div></li>`).join('');
  qs('[data-timeline]').innerHTML = LINHA_DO_TEMPO.map((m, i) => `
    <li class="marco${i % 2 ? ' dir' : ''}">
      <span class="marco-quando">${esc(m.quando)}</span>
      <div class="marco-card">
        <h3>${esc(m.titulo)}</h3>
        <p>${esc(m.texto)}</p>
        ${m.img ? `<img src="${esc(m.img)}" alt="${esc(m.alt || '')}" loading="lazy" decoding="async">` : ''}
      </div>
    </li>`).join('');
  qs('[data-familia]').innerHTML = FAMILIA.map((f) => `<div class="familia-card"><span class="familia-ini" aria-hidden="true">${esc(f.nome[0])}</span><b>${esc(f.nome)}</b><small>${esc(f.papel)}</small></div>`).join('');
  qs('[data-imprensa]').innerHTML = imprensaHTML();
}

// ------------------------------------------------------------------ blog
function blog() {
  const [destaque, ...resto] = POSTS;
  qs('[data-destaque]').innerHTML = `<a class="post-destaque" href="post.html?p=${esc(destaque.slug)}">
      <img src="${esc(destaque.img)}" alt="" decoding="async">
      <span class="post-destaque-txt"><span class="post-tag">Novidade</span><b>${esc(destaque.titulo)}</b><small>${esc(destaque.resumo)}</small><time datetime="${esc(destaque.data)}">${esc(dataPost(destaque.data))}</time></span>
    </a>`;
  qs('[data-posts]').innerHTML = resto.map(cardPostHTML).join('');
}

function post() {
  const slug = new URLSearchParams(location.search).get('p');
  const p = POSTS.find((x) => x.slug === slug);
  const el = qs('[data-post]');
  if (!p) {
    let m = qs('meta[name="robots"]'); if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.appendChild(m); }
    m.content = 'noindex, follow';
    el.innerHTML = '<h1>Post não encontrado</h1><p class="muted">Ele pode ter mudado de endereço.</p><p><a class="btn" href="blog.html">Ir para o blog</a></p>'; return;
  }
  document.title = `${p.titulo} · Blog da Sesconetto's`;
  qs('meta[name="description"]')?.setAttribute('content', p.resumo);
  const url = location.origin + '/post?p=' + encodeURIComponent(p.slug);
  const can = document.createElement('link'); can.rel = 'canonical'; can.href = url; document.head.appendChild(can);
  qs('meta[property="og:title"]')?.setAttribute('content', p.titulo);
  qs('meta[property="og:description"]')?.setAttribute('content', p.resumo);
  qs('meta[name="twitter:title"]')?.setAttribute('content', p.titulo);
  qs('meta[name="twitter:description"]')?.setAttribute('content', p.resumo);
  const bloco = ([tipo, v]) => tipo === 'ul' ? `<ul>${v.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : `<${tipo}>${esc(v)}</${tipo}>`;
  el.innerHTML = `
    <p class="post-meta"><a href="blog.html">Blog</a> · <span class="post-tag">${esc(p.tag)}</span> · <time datetime="${esc(p.data)}">${esc(dataPost(p.data))}</time></p>
    <h1>${esc(p.titulo)}</h1>
    <p class="post-resumo">${esc(p.resumo)}</p>
    <img class="post-capa" src="${esc(p.img)}" alt="" decoding="async">
    <div class="post-corpo">${p.corpo.map(bloco).join('')}</div>
    <div class="post-cta"><a class="btn btn-lg" href="${esc(p.cta[0])}">${esc(p.cta[1])} ${icone('seta-dir')}</a><a class="btn btn-lg btn-outline" href="reservas.html">${icone('mesa')} Reservar mesa</a></div>`;
  qs('[data-outros]').innerHTML = POSTS.filter((x) => x.slug !== p.slug).slice(0, 3).map(cardPostHTML).join('');
}

// ------------------------------------------------------------------ Vivência (curso)
async function vivencia() {
  qs('[data-viv-dias]').innerHTML = VIVENCIA.dias.map((d, i) => `<div class="viv-dia"><span class="viv-num">${i + 1}</span><h3>${esc(d.titulo)}</h3><ul>${d.itens.map((x) => `<li>${icone('check')} ${esc(x)}</li>`).join('')}</ul></div>`).join('');
  qs('[data-viv-pontos]').innerHTML = VIVENCIA.pontos.map(([ic, t, d]) => `<li><span class="ic">${icone(ic)}</span><div><b>${esc(t)}</b><br><span class="muted">${esc(d)}</span></div></li>`).join('');
  qs('[data-viv-faq]').innerHTML = VIVENCIA.faq.map(([q, r]) => `<details class="faq"><summary>${esc(q)}${icone('chevron-baixo', 'seta')}</summary><p>${esc(r)}</p></details>`).join('');
  let c = {}; try { c = await config(); } catch {}
  const link = linkSeguro(c.institucional?.link_curso);
  const wa = whatsappLink(c.institucional?.lojas?.sig?.whatsapp || c.whatsapp, 'Olá! Quero saber da próxima turma da Vivência Sesconetto\'s.');
  document.querySelectorAll('[data-viv-inscricao]').forEach((a) => {
    if (externo(link)) { a.href = link; } else { a.href = wa; a.innerHTML = `${icone('wa')} Quero participar`; }
    a.target = '_blank'; a.rel = 'noopener';
    a.addEventListener('click', () => track('vivencia_inscricao', { canal: externo(link) ? 'pagina' : 'whatsapp' }));
  });
}

// ------------------------------------------------------------------ página da casa
// /pizzaria-asa-sul etc. (HTML estático com título, endereço e JSON-LD, <body data-loja-slug>) ou loja?l=slug
// (casa nova ainda sem página). Slug desconhecido: "Casa não encontrada" e noindex, nunca outra casa no lugar.
async function loja() {
  const slug = document.body.dataset.lojaSlug || new URLSearchParams(location.search).get('l') || '';
  let c = {}; try { c = await config(); } catch {}
  const box = qs('[data-loja]');
  if (!c.lojas) { if (!document.body.dataset.lojaSlug) box.innerHTML = '<p class="muted">Não conseguimos carregar esta casa agora. Tente de novo em instantes.</p>'; return; }
  const l = c.lojas.find((x) => x.slug === slug);
  if (!l) {
    let m = qs('meta[name="robots"]'); if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.appendChild(m); }
    m.content = 'noindex, follow';
    document.title = "Casa não encontrada · Sesconetto's Pizzeria";
    qs('[data-loja-titulo]').textContent = 'Casa não encontrada';
    box.innerHTML = '<p class="muted">Esse endereço não corresponde a nenhuma das nossas casas. Escolha uma delas abaixo.</p>';
    qs('[data-outras]').innerHTML = c.lojas.map((x) => outraCasaHTML(x)).join('');
    const t = qs('[data-outras]')?.closest('section')?.querySelector('h2'); if (t) t.textContent = 'Nossas casas';
    return;
  }
  const info = CASAS[l.slug] || { titulo: `Sesconetto's ${l.nome}`, texto: '', diferenciais: [], img: 'img/pizza-forno.jpg' };
  const k = linksLoja(c, l);
  const reserva = k.reserva || linkReservas(c).href;
  const wa = whatsappLink(k.whatsapp, `Olá! Vim pelo site e quero falar com a Sesconetto's ${l.nome}.`);
  const e0 = l.endereco || {};
  // casa sem página estática: título, descrição, canonical e JSON-LD pelo JS (a página estática já tem tudo no HTML)
  if (!document.body.dataset.lojaSlug) {
    document.title = `Pizzaria ${l.nome} | Sesconetto's Pizza Napolitana`;
    qs('meta[name="description"]')?.setAttribute('content', `Sesconetto's ${l.nome}: pizzaria napolitana com forno a lenha, ${enderecoCompleto(l)}. Delivery, retirada e reserva de mesa.`);
    const can = document.createElement('link'); can.rel = 'canonical'; can.href = location.origin + urlCasa(l.slug); document.head.appendChild(can);
    const ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Restaurant', '@id': location.origin + urlCasa(l.slug) + '#loja', name: `Sesconetto's Pizzeria ${l.nome}`,
      url: location.origin + urlCasa(l.slug), parentOrganization: { '@id': location.origin + '/#org' }, image: new URL(info.img, location.href).href,
      servesCuisine: ['Pizza', 'Pizza napolitana'], priceRange: '$$', hasMenu: location.origin + '/cardapio',
      address: { '@type': 'PostalAddress', streetAddress: [e0.rua, e0.numero, e0.complemento].filter(Boolean).join(', '), addressLocality: e0.cidade || 'Brasília', addressRegion: e0.uf || 'DF', ...(e0.cep ? { postalCode: e0.cep } : {}), addressCountry: 'BR' },
      ...(l.lat && l.lng ? { geo: { '@type': 'GeoCoordinates', latitude: l.lat, longitude: l.lng } } : {}),
      ...(info.fone || k.whatsapp ? { telephone: info.fone ? '+55 ' + info.fone.replace(/[()]/g, '') : '+' + String(k.whatsapp).replace(/\D/g, '') } : {}),
      ...(externo(reserva) ? { acceptsReservations: reserva } : { acceptsReservations: true }),
    });
    document.head.appendChild(ld);
  }
  qs('[data-loja-titulo]').textContent = info.titulo;
  const e = l.endereco || {};
  const mapaEmbed = (l.lat && l.lng) ? `https://maps.google.com/maps?q=${l.lat},${l.lng}&z=16&output=embed`
    : `https://maps.google.com/maps?q=${encodeURIComponent(`${e.rua || ''} ${e.numero || ''} - ${e.bairro || ''}, ${e.cidade || ''}`)}&z=16&output=embed`;
  box.innerHTML = `
    <div class="casa-topo">
      <img class="casa-foto" data-img-slot="casa-${esc(l.slug)}" src="${esc(info.img)}" alt="${esc(info.alt || info.titulo)}" decoding="async" fetchpriority="high">
      <div class="casa-principal">
        <p class="forno-linha" data-forno></p>
        <p class="casa-endereco">${esc(enderecoCompleto(l))}</p>
        <a class="btn btn-lg" href="/cardapio" data-casa="cardapio">Pedir pizza</a>
        <p class="casa-outras-acoes">
          <a href="${esc(reserva)}" ${externo(reserva) ? 'target="_blank" rel="noopener"' : ''} data-casa="reserva">Reservar mesa</a>
          <a href="${esc(wa)}" target="_blank" rel="noopener" data-casa="whatsapp">WhatsApp da casa</a>
          <a href="${esc(k.mapa)}" target="_blank" rel="noopener" data-casa="mapa">Como chegar</a>
        </p>
      </div>
    </div>
    <div class="dois-col casa-info">
      <div>
        <h2>A casa</h2>
        ${info.texto ? `<p>${esc(info.texto)}</p>` : ''}
        ${info.diferenciais.length ? `<ul class="pontos">${info.diferenciais.map(([ic, t]) => `<li><span class="ic">${icone(ic)}</span><div><b>${esc(t)}</b></div></li>`).join('')}</ul>` : ''}
        <dl class="casa-dados">
          <dt>Endereço</dt><dd>${esc(enderecoCompleto(l))}</dd>
          ${info.fone ? `<dt>Telefone</dt><dd><a href="tel:+55${info.fone.replace(/\D/g, '')}">${esc(info.fone)}</a></dd>` : ''}
          ${k.whatsapp ? `<dt>WhatsApp</dt><dd><a href="${esc(wa)}" target="_blank" rel="noopener">${esc(foneBR(k.whatsapp))}</a> (delivery)</dd>` : ''}
          <dt>Horário</dt><dd>${esc(horarioCurto(resumoHorario(c.horario)))}</dd>
          ${info.desde ? `<dt>Desde</dt><dd>${esc(info.desde)}</dd>` : ''}
          <dt>Pagamento</dt><dd>Cartão de crédito, débito e Pix</dd>
        </dl>
      </div>
      <iframe class="casa-mapa" src="${esc(mapaEmbed)}" title="Mapa da ${esc(info.titulo)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
    </div>
    <div class="faixa-pacote">
      <div><b>${esc(PACOTE.titulo)}: ${esc(PACOTE.preco)}</b><small>${esc(PACOTE.obs[0].toUpperCase() + PACOTE.obs.slice(1))}. Drink, crostini, rodadas de pizza e tiramisù.</small></div>
      <a class="btn btn-light" href="/eventos#orcamento">Pedir orçamento do grupo</a>
    </div>`;
  pintarForno(c); aplicarImagens(c);
  box.querySelectorAll('[data-casa]').forEach((a) => a.addEventListener('click', () => track('casa_acao', { loja: l.slug, acao: a.dataset.casa })));
  // outras casas
  qs('[data-outras]').innerHTML = (c.lojas || []).filter((x) => x.slug !== l.slug).map((x) => outraCasaHTML(x)).join('');
}
function outraCasaHTML(x) {
  return `<a class="outra-casa" href="${esc(urlCasa(x.slug))}">${icone('pin')}<span><b>${esc(CASAS[x.slug]?.titulo || `Sesconetto's ${x.nome}`)}</b><small>${esc(enderecoCompleto(x))}</small></span>${icone('chevron-dir', 'seta')}</a>`;
}
// 5561983099551 → (61) 98309-9551
function foneBR(n) {
  const d = String(n || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d;
}

// ------------------------------------------------------------------ lojas (lojas.html): as três casas com foto
async function lojas() {
  const box = qs('[data-lojas-fotos]');
  let c = {}; try { c = await config(); } catch {}
  const ls = c.lojas || [];
  if (!ls.length) { box.innerHTML = '<p class="muted">Não conseguimos carregar as lojas agora. Tente de novo em instantes.</p>'; return; }
  const geral = linkReservas(c);
  box.innerHTML = ls.map((l) => {
    const info = CASAS[l.slug] || { titulo: `Sesconetto's ${l.nome}`, img: 'img/pizza-forno.jpg', diferenciais: [] };
    const k = linksLoja(c, l);
    const reserva = k.reserva || geral.href;
    return `<article class="loja-foto">
      <a class="loja-foto-img" href="${esc(urlCasa(l.slug))}" data-img-slot="casa-${esc(l.slug)}"><img src="${esc(info.img)}" alt="${esc(info.alt || `Sesconetto's ${l.nome}`)}" loading="lazy" decoding="async" width="640" height="420"></a>
      <div class="loja-foto-txt">
        <h2><a href="${esc(urlCasa(l.slug))}">${esc(info.titulo)}</a></h2>
        ${fornoTexto(c) ? `<p class="forno-linha${c.aberta ? ' aceso' : ''}" data-forno-pronto="1">${esc(fornoTexto(c))}</p>` : ''}
        <p>${esc(enderecoCompleto(l))}</p>
        <p class="muted small">${esc(horarioCurto(resumoHorario(c.horario)))}</p>
        <p class="casa-outras-acoes">
          <a href="${esc(urlCasa(l.slug))}">Ver a loja</a>
          <a href="${esc(reserva)}" ${externo(reserva) ? 'target="_blank" rel="noopener"' : ''} data-reservar-loja="${esc(l.nome)}">Reservar mesa</a>
          <a href="${esc(k.mapa)}" target="_blank" rel="noopener">Como chegar</a>
        </p>
      </div>
    </article>`;
  }).join('');
  pintarForno(c); aplicarImagens(c);
  qsa('[data-reservar-loja]', box).forEach((a) => a.addEventListener('click', () => track('reservar', { loja: a.dataset.reservarLoja, origem: 'lojas' })));
}
