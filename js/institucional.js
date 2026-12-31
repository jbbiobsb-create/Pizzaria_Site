// Área institucional: banners rotativos, "tudo da Sesconetto's" (hub), formulários, estrelas e avaliações.
// Usado pela home (js/pages/home.js) e pelas páginas institucionais (js/pages/inst.js).
import { enviarContato } from './api.js';
import { qs, qsa, esc, toast, mascaraTelefone, soDigitos, lerLS, whatsappLink, track, resumoHorario } from './util.js';
import { enderecoLoja, fornoTexto, config } from './ui.js';
import { LS } from './config.js';
import { icone } from './icons.js';
import { AVALIACOES_EXTERNAS, IMPRENSA, dataPost } from './conteudo.js';

// ------------------------------------------------------------------ links seguros
// Conteúdo vem do painel (equipe), mas o front ainda confere: só https:// ou caminho relativo do próprio site.
export function linkSeguro(u) {
  const s = String(u || '').trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  if (/^\/?[a-z0-9._#?=&/-]*$/i.test(s) && !s.startsWith('//')) return s;
  return '';
}
export function externo(u) { return /^https:\/\//i.test(u || ''); }
export function imagemSegura(u) {
  const s = String(u || '').trim();
  return /^https:\/\/[^\s"'<>()]+$/i.test(s) || /^\/?img\/[a-z0-9._/-]+$/i.test(s) ? s : '';
}

// Link de reservas (TagMe ou outro) configurado no painel → Loja → "Site institucional". Sem link: WhatsApp.
export function linkReservas(c) {
  const l = linkSeguro(c?.institucional?.link_reservas);
  if (l && externo(l)) return { href: l, externo: true };
  // sem link geral mas com TagMe por loja: o botão geral leva à escolha da loja
  if (lojasComReserva(c).length) return { href: 'reservas.html#lojas', externo: false, porLoja: true };
  return { href: whatsappLink(c?.whatsapp, `Olá! Quero reservar uma mesa na ${c?.nome || "Sesconetto's"}.`), externo: true, wa: true };
}

// Links de cada loja (painel → Site → "Links por loja"): TagMe, mapa oficial e WhatsApp de delivery.
// Só https é aceito; sem link próprio, cai no mapa pelo endereço e no WhatsApp geral.
export function linksLoja(c, l) {
  const x = c?.institucional?.lojas?.[l?.slug] || {};
  const e = l?.endereco || {};
  const reserva = /^https:\/\//i.test(linkSeguro(x.reserva)) ? linkSeguro(x.reserva) : '';
  const mapa = /^https:\/\//i.test(linkSeguro(x.mapa)) ? linkSeguro(x.mapa)
    : `https://maps.google.com/maps?q=${encodeURIComponent(`${e.rua || ''} ${e.numero || ''} - ${e.bairro || ''}, ${e.cidade || ''} - ${e.uf || ''}`)}`;
  const whatsapp = soDigitos(x.whatsapp).length >= 12 ? soDigitos(x.whatsapp) : soDigitos(c?.whatsapp);
  return { reserva, mapa, whatsapp, apelido: String(x.apelido || '').slice(0, 30) };
}
export function lojasComReserva(c) { return (c?.lojas || []).filter((l) => linksLoja(c, l).reserva); }
export const nomeLoja = (c, l) => { const a = linksLoja(c, l).apelido; return a && a !== l.nome ? `${l.nome} (${a})` : l.nome; };

// página estática de cada casa (/pizzaria-asa-sul etc.); casa nova sem página ainda usa loja?l=
export const CASAS_ESTATICAS = ['vicente-pires', 'asa-sul', 'sig'];
// endereço completo e padronizado (NAP), igual em todas as páginas: "CLS 105 Bloco B, Asa Sul, Brasília - DF, 70344-520"
export function enderecoCompleto(l) {
  const e = l?.endereco || {};
  const linha = [e.rua, e.numero, e.complemento].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
  return [linha, e.bairro, [e.cidade, e.uf].filter(Boolean).join(' - '), e.cep].filter(Boolean).join(', ');
}
// "18:00 às 23:30" → "18h às 23h30", o mesmo formato do resto do site
export const horarioCurto = (txt) => String(txt || '').replace(/\b(\d{1,2}):00\b/g, '$1h').replace(/\b(\d{1,2}):(\d{2})\b/g, '$1h$2');
export const urlCasa = (slug) => CASAS_ESTATICAS.includes(slug) ? `/pizzaria-${slug}` : `/loja?l=${encodeURIComponent(slug)}`;

// cards das lojas: endereço, horário, "Como chegar", WhatsApp e (opcional) "Reservar"
export function lojasHTML(c, { reservar = false } = {}) {
  const lojas = c.lojas || [];
  if (!lojas.length) return '<p class="muted">Não conseguimos carregar as lojas agora.</p>';
  const geral = linkReservas(c);
  return lojas.map((l) => {
    const k = linksLoja(c, l);
    const reserva = k.reserva || (geral.porLoja ? '' : geral.href);
    const wa = whatsappLink(k.whatsapp, `Olá! Vim pelo site e quero falar com a Sesconetto's ${l.nome}.`);
    return `<div class="loja-card">
      <b>${icone('pin')} <a href="${esc(urlCasa(l.slug))}">${esc(nomeLoja(c, l))}</a></b>
      ${fornoTexto(c) ? `<p class="forno-linha${c.aberta ? ' aceso' : ''}" data-forno-pronto="1">${esc(fornoTexto(c))}</p>` : ''}
      <p class="small">${esc(enderecoCompleto(l))}</p>
      <p class="small muted">${esc(horarioCurto(resumoHorario(c.horario)))}</p>
      <div class="acoes">
        ${reservar && reserva ? `<a class="btn btn-sm btn-outline" href="${esc(reserva)}" target="_blank" rel="noopener" data-reservar-loja="${esc(l.nome)}">${icone('calendario')} Reservar mesa</a>` : ''}
        <a class="btn btn-sm btn-outline" href="${esc(k.mapa)}" target="_blank" rel="noopener">${icone('externo')} Como chegar</a>
        <a class="btn btn-sm btn-wa" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="WhatsApp da loja ${esc(l.nome)}">${icone('wa')} WhatsApp</a>
      </div>
      <a class="link-acao" href="${esc(urlCasa(l.slug))}">Ver a casa ${esc(l.nome)}</a>
    </div>`;
  }).join('');
}

// ------------------------------------------------------------------ hub: tudo o que a Sesconetto's oferece
export const OFERTAS = [
  { href: 'delivery.html', ic: 'moto', titulo: 'Delivery e retirada', txt: 'Peça pelo site, sem app.' },
  { href: 'reservas.html', ic: 'mesa', titulo: 'Reservar mesa', txt: 'Garanta seu lugar no salão.' },
  { href: 'eventos.html', ic: 'brinde', titulo: 'Eventos e festas', txt: 'Aniversários, confraternizações e agenda.' },
  { href: 'vivencia.html', ic: 'chef', titulo: 'Vivência', txt: 'Curso de pizza com o chef.' },
  { href: 'giftcard.html', ic: 'presente', titulo: 'Gift card', txt: 'Dê pizza de presente.' },
  { href: 'promocoes.html', ic: 'cupom', titulo: 'Clube e promoções', txt: '3% de cashback em todo pedido pelo site.' },
  { href: 'historia.html', ic: 'info', titulo: 'Nossa história', txt: 'Da cozinha de casa a três casas.' },
  { href: 'blog.html', ic: 'nota', titulo: 'Blog', txt: 'Ocasiões, dicas e histórias da casa.' },
];
// Mostra sempre os 8 (grade 4×2 fecha certinho); a página atual fica marcada em vez de sumir.
export function hubHTML(atual = '') {
  return `<div class="hub">${OFERTAS.map((o) => `
    <a class="hub-item${o.href === atual ? ' atual' : ''}" href="${o.href}"${o.href === atual ? ' aria-current="page"' : ''}><span class="ic">${icone(o.ic)}</span><span><b>${esc(o.titulo)}</b><small>${o.href === atual ? 'Você está aqui' : esc(o.txt)}</small></span>${icone('chevron-dir', 'seta')}</a>`).join('')}</div>`;
}

// ------------------------------------------------------------------ carrossel de banners
// Scroll-snap nativo (arrasta no celular), setas no desktop, bolinhas, autoplay de 6 s que para ao tocar,
// passar o mouse, focar ou com "reduzir movimento". Some se não houver banner.
export function montarCarrossel(raiz, banners) {
  const lista = (banners || []).filter((b) => b && b.titulo);
  if (!raiz) return;
  if (!lista.length) { raiz.hidden = true; return; }
  raiz.hidden = false;
  raiz.innerHTML = `
    <div class="carrossel" role="region" aria-roledescription="carrossel" aria-label="Promoções e novidades">
      <div class="carrossel-trilho" data-trilho tabindex="0">
        ${lista.map((b, i) => {
          const img = imagemSegura(b.imagem_url); const href = linkSeguro(b.link); const ext = externo(href);
          const tag = href ? 'a' : 'div';
          return `<${tag} class="slide${img ? '' : ' sem-foto'}" ${href ? `href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}` : ''} role="group" aria-roledescription="slide" aria-label="${i + 1} de ${lista.length}">
            ${img ? `<img src="${esc(img)}" alt="" loading="${i ? 'lazy' : 'eager'}" decoding="async">` : ''}
            <span class="slide-txt"><b>${esc(b.titulo)}</b>${b.subtitulo ? `<small>${esc(b.subtitulo)}</small>` : ''}${href ? `<span class="slide-cta">${esc(b.cta || 'Saiba mais')} ${icone('seta-dir')}</span>` : ''}</span>
          </${tag}>`;
        }).join('')}
      </div>
      ${lista.length > 1 ? `
      <button type="button" class="carrossel-seta ant" data-ant aria-label="Banner anterior">${icone('seta-esq')}</button>
      <button type="button" class="carrossel-seta prox" data-prox aria-label="Próximo banner">${icone('seta-dir')}</button>
      <div class="carrossel-pontos" role="tablist" aria-label="Escolher banner">${lista.map((_, i) => `<button type="button" role="tab" aria-label="Banner ${i + 1}" data-ponto="${i}"></button>`).join('')}</div>` : ''}
    </div>`;
  if (lista.length < 2) return;
  const trilho = qs('[data-trilho]', raiz); const pontos = qsa('[data-ponto]', raiz);
  const atual = () => Math.round(trilho.scrollLeft / Math.max(1, trilho.clientWidth));
  const ir = (i) => { const n = (i + lista.length) % lista.length; trilho.scrollTo({ left: n * trilho.clientWidth, behavior: 'smooth' }); };
  const pintar = () => { const a = atual(); pontos.forEach((p, i) => p.setAttribute('aria-selected', String(i === a))); };
  trilho.addEventListener('scroll', () => requestAnimationFrame(pintar), { passive: true });
  qs('[data-ant]', raiz).addEventListener('click', () => { parar(); ir(atual() - 1); });
  qs('[data-prox]', raiz).addEventListener('click', () => { parar(); ir(atual() + 1); });
  pontos.forEach((p) => p.addEventListener('click', () => { parar(); ir(Number(p.dataset.ponto)); }));
  trilho.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); parar(); ir(atual() + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); parar(); ir(atual() - 1); } });
  pintar();
  let timer = null;
  const parar = () => { clearInterval(timer); timer = null; };
  const reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!reduzir) {
    timer = setInterval(() => { if (!document.hidden) ir(atual() + 1); }, 6000);
    ['pointerdown', 'mouseenter', 'focusin', 'touchstart'].forEach((ev) => raiz.addEventListener(ev, parar, { once: true, passive: true }));
  }
}

// ------------------------------------------------------------------ estrelas
export function estrelasHTML(nota, tamanho = '') {
  const n = Math.round(Number(nota) || 0);
  return `<span class="estrelas ${tamanho}" role="img" aria-label="${n} de 5 estrelas">${[1, 2, 3, 4, 5].map((i) => `<span class="${i <= n ? 'cheia' : ''}">${icone('estrela')}</span>`).join('')}</span>`;
}

// Campo de nota (rádios de verdade: teclado e leitor de tela funcionam sem JS especial)
export function campoEstrelasHTML(nome = 'nota') {
  return `<fieldset class="campo-estrelas"><legend>Sua nota</legend><div class="estrelas-input">
    ${[5, 4, 3, 2, 1].map((i) => `<input type="radio" id="${nome}-${i}" name="${nome}" value="${i}"><label for="${nome}-${i}" title="${i} estrela${i > 1 ? 's' : ''}"><span class="sr">${i} estrela${i > 1 ? 's' : ''}</span>${icone('estrela')}</label>`).join('')}
  </div></fieldset>`;
}

export function avaliacoesHTML(av, { limite = 6 } = {}) {
  const lista = (av?.lista || []).slice(0, limite);
  if (!av?.total) return '';
  return `
    <div class="avaliacoes-resumo">${estrelasHTML(av.media, 'grande')}<b>${esc(String(av.media).replace('.', ','))}</b><span class="muted">de 5 · ${esc(av.total)} ${av.total > 1 ? 'avaliações' : 'avaliação'} de clientes</span></div>
    ${lista.length ? `<div class="avaliacoes-lista">${lista.map((a) => `
      <figure class="avaliacao">
        ${estrelasHTML(a.nota)}
        <blockquote>${esc(a.comentario)}</blockquote>
        <figcaption><b>${esc(a.nome)}</b>${a.loja ? `, loja ${esc(a.loja)}` : ''}</figcaption>
        ${a.resposta ? `<p class="resposta"><b>Resposta da Sesconetto's:</b> ${esc(a.resposta)}</p>` : ''}
      </figure>`).join('')}</div>` : ''}`;
}

// ------------------------------------------------------------------ formulários
// Campos com name="d_xxx" vão para "dados.xxx" (o servidor só guarda as chaves permitidas de cada tipo).
// name="site" é o honeypot (escondido; robô preenche, gente não).
export function ligarFormulario(form, tipo, { aoEnviar, validar } = {}) {
  if (!form) return;
  const cli = lerLS(LS.cliente, {});
  const tel = form.elements.telefone; const nome = form.elements.nome; const email = form.elements.email;
  if (nome && !nome.value && cli.nome) nome.value = cli.nome;
  if (tel && !tel.value && cli.telefone) tel.value = mascaraTelefone(cli.telefone);
  if (email && !email.value && cli.email) email.value = cli.email;
  tel?.addEventListener('input', () => (tel.value = mascaraTelefone(tel.value)));
  const erro = qs('[data-erro]', form); const btn = qs('[type="submit"]', form); const rotulo = btn?.innerHTML;

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (erro) erro.hidden = true;
    const f = form.elements;
    const falhas = [];
    if ((f.nome?.value || '').trim().length < 2) falhas.push('Informe seu nome.');
    if (soDigitos(f.telefone?.value).length < 10) falhas.push('Informe um celular com DDD.');
    if (f.email?.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.value.trim())) falhas.push('Confira o e-mail.');
    const extra = validar?.(form); if (extra) falhas.push(extra);
    if (falhas.length) { mostrarErro(falhas.join(' ')); return; }

    const dados = {};
    for (const el of form.elements) if (el.name?.startsWith('d_') && el.value && (el.type !== 'radio' || el.checked)) dados[el.name.slice(2)] = el.value.trim();
    const payload = { tipo, nome: f.nome.value.trim(), telefone: f.telefone.value, email: f.email?.value.trim() || null, mensagem: f.mensagem?.value.trim() || null, dados, site: f.site?.value || '' };
    if (btn) { btn.disabled = true; btn.textContent = 'Enviando…'; }
    const texto = textoWhats(form, tipo, payload); const pai = form.parentNode;
    try {
      const r = await enviarContato(payload);
      if (!r.ok) { mostrarErro(r.erro || 'Não foi possível enviar agora.'); await oferecerWhats(form, pai, payload, texto, null, true); return; }
      track('contato_enviado', { tipo });
      aoEnviar ? aoEnviar(r, payload) : sucesso(form, r);
      await oferecerWhats(form, pai, payload, texto, r?.protocolo);
    } catch { mostrarErro('Sem conexão agora. Você pode mandar direto pelo WhatsApp.'); await oferecerWhats(form, pai, payload, texto, null, true); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = rotulo; } }
  });

  function mostrarErro(m) {
    if (!erro) { toast(m, 'erro', 4000); return; }
    erro.innerHTML = `${icone('alerta')} <span>${esc(m)}</span>`; erro.hidden = false;
    erro.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

// ---- o formulário também vai para o WhatsApp da casa (a equipe recebe na hora; o registro fica no painel)
const TITULO_WHATS = { evento: 'Pedido de orçamento de evento', empresa: 'Pedido de proposta para empresa', giftcard: 'Pedido de vale-presente', trabalhe: 'Quero trabalhar na Sesconetto\'s', contato: 'Mensagem pelo site' };
function textoWhats(form, tipo, p) {
  const linhas = [`*${TITULO_WHATS[tipo] || 'Contato pelo site'}*`, `Nome: ${p.nome}`, `Celular: ${p.telefone}`];
  if (p.email) linhas.push(`E-mail: ${p.email}`);
  for (const el of form.elements) {
    if (!el.name?.startsWith('d_') || !el.value || (el.type === 'radio' && !el.checked)) continue;
    const rot = (form.querySelector(`label[for="${el.id}"]`)?.textContent || el.name.slice(2)).replace(/\*|opcional/g, '').trim();
    let v = el.tagName === 'SELECT' ? el.options[el.selectedIndex]?.text : el.value.trim();
    if (el.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) v = v.split('-').reverse().join('/');
    if (el.type === 'radio') { const r = form.querySelector(`label[for="${el.id}"]`) || el.closest('label'); v = (r?.textContent || v).trim(); }
    linhas.push(`${rot}: ${v}`);
  }
  if (p.mensagem) linhas.push('', p.mensagem);
  return linhas.join('\n');
}
async function oferecerWhats(form, pai, p, texto, protocolo, falhou = false) {
  let numero = '';
  try {
    const c = await config();
    const nomeLoja = p.dados?.loja; const l = nomeLoja && (c.lojas || []).find((x) => x.nome === nomeLoja);
    numero = soDigitos(l && c.institucional?.lojas?.[l.slug]?.whatsapp) || soDigitos(c.whatsapp);
  } catch {}
  if (numero.length < 12) return;
  const link = whatsappLink(numero, texto + (protocolo ? `\n\nProtocolo nº ${protocolo}` : ''));
  const caixa = document.createElement('p');
  caixa.className = 'marca-acoes enviar-whats';
  caixa.innerHTML = `<a class="btn btn-lg btn-block" href="${esc(link)}" target="_blank" rel="noopener">${icone('wa')} ${falhou ? 'Enviar pelo WhatsApp' : 'Enviar também no WhatsApp'}</a>`;
  pai?.querySelectorAll('.enviar-whats').forEach((x) => x.remove());
  const alvo = (form.isConnected ? form : pai?.querySelector('.enviado')) || null;
  if (alvo) alvo.after(caixa); else pai?.append(caixa);
  track('contato_whatsapp', { auto: !falhou });
  // abre o WhatsApp já com a mensagem pronta; se o navegador bloquear, o botão fica na tela
  if (!falhou) { const w = window.open(link, '_blank', 'noopener'); void w; }
}

export function sucesso(form, r, texto = 'Recebemos sua mensagem. A equipe responde pelo WhatsApp.') {
  const caixa = document.createElement('div');
  caixa.className = 'aviso ok aviso-ic enviado';
  caixa.setAttribute('role', 'status');
  caixa.innerHTML = `${icone('check-circulo')}<div><b>Enviado!</b> ${esc(texto)}${r?.protocolo ? `<br><small>Protocolo nº ${esc(r.protocolo)}</small>` : ''}</div>`;
  form.replaceWith(caixa);
  caixa.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Campos comuns (nome, celular, e-mail) + honeypot
export function camposContatoHTML({ email = true, emailObrigatorio = false } = {}) {
  return `
    <div class="campo"><label for="f-nome">Nome *</label><input id="f-nome" name="nome" autocomplete="name" maxlength="80" required></div>
    <div class="linha-campos">
      <div class="campo"><label for="f-tel">Celular (WhatsApp) *</label><input id="f-tel" name="telefone" inputmode="tel" autocomplete="tel" placeholder="(61) 99999-9999" required></div>
      ${email ? `<div class="campo"><label for="f-email">E-mail${emailObrigatorio ? ' *' : ' <span class="muted">opcional</span>'}</label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="120"${emailObrigatorio ? ' required' : ''}></div>` : ''}
    </div>
    <div class="hp" aria-hidden="true"><label>Deixe em branco<input name="site" tabindex="-1" autocomplete="off"></label></div>`;
}

export function rodapeFormHTML(rotulo = 'Enviar') {
  return `<div class="aviso erro aviso-ic" data-erro hidden role="alert"></div>
    <button class="btn btn-lg btn-block" type="submit">${rotulo}</button>
    <p class="small muted reasseguro" style="margin-top:8px">Usamos seus dados só para responder este contato (LGPD). <a href="privacidade.html">Política de privacidade</a></p>`;
}

// <select> de lojas
export function opcoesLojas(c, nomeCampo = 'd_loja', rotulo = 'Loja', qualquer = 'Qualquer uma') {
  const lojas = c?.lojas || [];
  if (!lojas.length) return '';
  return `<div class="campo"><label for="f-${nomeCampo}">${rotulo}</label><select id="f-${nomeCampo}" name="${nomeCampo}"><option value="">${qualquer}</option>${lojas.map((l) => `<option>${esc(l.nome)}</option>`).join('')}</select></div>`;
}

// ------------------------------------------------------------------ blog e imprensa (home, história, post)
export function cardPostHTML(p) {
  return `<a class="post-card" href="post.html?p=${esc(p.slug)}">
    <img src="${esc(p.img)}" alt="" loading="lazy" decoding="async">
    <span class="post-card-txt"><span class="post-tag">${esc(p.tag)}</span><b>${esc(p.titulo)}</b><small>${esc(p.resumo)}</small><time datetime="${esc(p.data)}">${esc(dataPost(p.data))}</time></span>
  </a>`;
}
export function imprensaHTML() {
  return `${AVALIACOES_EXTERNAS.length ? `<div class="prova">
    ${AVALIACOES_EXTERNAS.map((a) => `<div class="prova-nota"><b>${esc(a.nota)}</b><span>${icone('estrela')} ${esc(a.fonte)}</span><small>${esc(a.casa)}: ${esc(a.detalhe)}</small></div>`).join('')}
  </div>` : ''}
  <ul class="imprensa">${IMPRENSA.map((m) => `<li><a href="${esc(m.url)}" target="_blank" rel="noopener"><small>${esc(m.veiculo.replace(/ · /g, ', '))}, ${esc(m.data)}</small><b>${esc(m.titulo)}</b>${icone('externo', 'seta')}</a></li>`).join('')}</ul>`;
}

