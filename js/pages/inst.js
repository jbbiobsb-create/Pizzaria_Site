// Páginas institucionais (reservas, eventos, empresas, gift card, clube e promoções, trabalhe conosco, sobre).
// A página diz quem é em <body data-inst="…">; o conteúdo fixo já vem no HTML, aqui entram dados e formulários.
import { montarLayout, montarFooter, config, enderecoLoja } from '../ui.js';
import { siteConteudo } from '../api.js';
import { promosParaMostrar, promosHTML } from '../hero.js';
import { qs, qsa, esc, brl, toast, resumoHorario, whatsappLink, lerLS, gravarLS, dataHoraBR, track } from '../util.js';
import { icone, hidratarIcones } from '../icons.js';
import {
  hubHTML, horarioCurto, montarCarrossel, linkReservas, linksLoja, lojasComReserva, nomeLoja, linkSeguro, externo, imagemSegura, avaliacoesHTML, imprensaHTML,
  ligarFormulario, sucesso, camposContatoHTML, rodapeFormHTML, opcoesLojas, lojasHTML,
} from '../institucional.js';
import { regraCashback } from '../conteudo.js';
import { cfgFidelidade, programaAtivo, nivelBase, nivelTopo, abrirRegulamento, telefoneSalvo } from '../fidelidade.js';
// preposição certa para cada casa: "na Asa Sul", "no SIG", "em Vicente Pires"
const prepLoja = (n) => (/^asa/i.test(n) ? 'na ' : /^sig/i.test(n) ? 'no ' : 'em ') + n;

const PAGINA = document.body.dataset.inst;
const HREF = { reservas: 'reservas.html', eventos: 'eventos.html', empresas: 'empresas.html', giftcard: 'giftcard.html', promocoes: 'promocoes.html', trabalhe: 'trabalhe-conosco.html', sobre: 'sobre.html' };
montarLayout({ pagina: PAGINA, modo: 'site' });
montarFooter();
hidratarIcones();
const hub = qs('[data-hub]'); if (hub) hub.innerHTML = hubHTML(HREF[PAGINA]);

let C = {}; let SITE = {};
(async () => {
  try { C = await config(); } catch { C = {}; }
  try { SITE = await siteConteudo(); } catch { SITE = {}; }
  ({ reservas, eventos, empresas, giftcard, promocoes, trabalhe, sobre }[PAGINA] || (() => {}))();
  hidratarIcones();
})();

// ------------------------------------------------------------------ partes comuns
// ------------------------------------------------------------------ reservas
function reservas() {
  const r = linkReservas(C);
  const inst = C.institucional || {};
  if (inst.texto_reservas) qs('[data-texto-reservas]').textContent = inst.texto_reservas;
  const btn = qs('[data-reservar]'); btn.href = r.href;
  const porLoja = lojasComReserva(C);
  if (porLoja.length) {
    // uma TagMe por loja: o botão único vira um por loja
    btn.hidden = true;
    const box = qs('[data-reserva-lojas]'); box.hidden = false;
    box.innerHTML = porLoja.map((l) => `<a class="btn btn-lg btn-block" href="${esc(linksLoja(C, l).reserva)}" target="_blank" rel="noopener" data-reservar-loja="${esc(l.nome)}">${icone('calendario')} Reservar ${esc(prepLoja(nomeLoja(C, l)))}</a>`).join('');
  } else if (r.wa) { btn.innerHTML = `${icone('wa')} Reservar pelo WhatsApp`; btn.classList.add('btn-wa'); qs('[data-reservar-nota]').textContent = 'Você fala direto com a loja, que confirma a sua mesa.'; }
  qs('[data-lojas]').innerHTML = lojasHTML(C, { reservar: true });
  qsa('[data-reservar], [data-reservar-loja]').forEach((a) => a.addEventListener('click', () => track('reservar', { loja: a.dataset.reservarLoja || '', canal: r.wa ? 'whatsapp' : 'tagme' })));
}

// ------------------------------------------------------------------ eventos
function eventos() {
  const tagme = linkSeguro(C.institucional?.link_eventos);
  if (externo(tagme)) {
    qs('[data-evento-tagme]').hidden = false;
    const a = qs('[data-link-eventos]'); a.href = tagme;
    a.addEventListener('click', () => track('reservar_evento', { canal: 'tagme' }));
  }
  const lista = SITE.eventos || [];
  if (lista.length) {
    qs('[data-agenda-wrap]').hidden = false;
    qs('[data-agenda]').innerHTML = lista.map((e) => {
      const img = imagemSegura(e.imagem_url); const href = linkSeguro(e.link);
      return `<article class="evento-card">
        ${img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async">` : `<div class="evento-ph">${icone('brinde')}</div>`}
        <div class="corpo">
          ${e.data_evento ? `<span class="evento-data">${icone('calendario')} ${esc(dataLonga(e.data_evento))}</span>` : ''}
          <h3>${esc(e.titulo)}</h3>
          ${e.local ? `<p class="small muted">${icone('pin')} ${esc(e.local)}</p>` : ''}
          ${e.descricao ? `<p class="small">${esc(e.descricao)}</p>` : ''}
          ${href ? `<a class="btn btn-sm" href="${esc(href)}"${externo(href) ? ' target="_blank" rel="noopener"' : ''}>Quero ir</a>` : ''}
        </div>
      </article>`;
    }).join('');
  }
  const form = qs('[data-form="evento"]');
  form.innerHTML = camposContatoHTML() + `
    <div class="linha-campos">
      <div class="campo"><label for="f-tipo">Tipo de evento</label><select id="f-tipo" name="d_tipo_evento"><optgroup label="Grandes eventos (80 pessoas ou mais, das 10h às 18h)"><option>Grande evento: casamento</option><option>Grande evento: corporativo</option></optgroup><optgroup label="Casamento"><option>Casamento: mini wedding</option><option>Casamento: recepção depois do civil</option><option>Noivado</option><option>Pré-wedding</option></optgroup><optgroup label="Outros eventos"><option selected>Aniversário</option><option>Confraternização</option><option>Evento da empresa</option><option>Reunião de amigos ou família</option><option>Outro</option></optgroup></select></div>
      <div class="campo"><label for="f-data">Data desejada</label><input id="f-data" name="d_data" type="date" min="${hojeISO()}"></div>
    </div>
    <div class="linha-campos">
      <div class="campo"><label for="f-pessoas">Pessoas (aprox.)</label><input id="f-pessoas" name="d_pessoas" type="number" inputmode="numeric" min="2" max="500" placeholder="Ex.: 25" aria-describedby="f-pessoas-aviso"><span class="small muted" id="f-pessoas-aviso" data-faixa-aviso aria-live="polite"></span></div>
      <div class="campo"><label for="f-periodo">Horário</label><select id="f-periodo" name="d_periodo"><option value="">Tanto faz</option><option>Entrada às 18h30</option><option>Entrada às 21h30</option></select></div>
    </div>
    ${opcoesLojas(C)}
    <div class="campo"><label for="f-msg">Conte um pouco <span class="muted">opcional</span></label><textarea id="f-msg" name="mensagem" class="obs" maxlength="1500" placeholder="Ex.: queremos rodízio de pizzas e um bolo no final"></textarea></div>
    ${rodapeFormHTML('Pedir orçamento')}`;
  ligarFormulario(form, 'evento', {
    validar: (f) => {
      const grande = /^Grande evento/.test(f.elements.d_tipo_evento.value);
      const data = f.elements.d_data.value; const n = Number(f.elements.d_pessoas.value || 0);
      if (data && data < hojeISO()) return 'Escolha uma data a partir de hoje.';
      if (grande && !data) return 'Informe a data desejada do evento.';
      if (grande && n < 80) return 'Grandes eventos são a partir de 80 pessoas. Para menos, escolha outro tipo de evento.';
      return '';
    },
    aoEnviar: (r) => sucesso(form, r, 'Recebemos seu pedido de orçamento. A equipe chama você no WhatsApp.') });
  // escolha rápida e "Quero casar aqui": já marcam o tipo de evento no formulário (também por ?tipo=casamento)
  const tipo = qs('#f-tipo');
  const marcar = (v) => { if ([...tipo.options].some((o) => o.value === v)) tipo.value = v; };
  qsa('[data-tipo-evento]').forEach((a) => a.addEventListener('click', () => { marcar(a.dataset.tipoEvento); track('evento_tipo', { tipo: a.dataset.tipoEvento }); }));
  if (/casamento/i.test(new URLSearchParams(location.search).get('tipo') || '') || location.hash === '#casamentos') marcar('Casamento: mini wedding');
  // grande evento (80+): horário especial das 10h às 18h; os outros seguem as entradas da noite
  const periodo = qs('#f-periodo'); const pessoas = qs('#f-pessoas');
  const NOITE = '<option value="">Tanto faz</option><option>Entrada às 18h30</option><option>Entrada às 21h30</option>';
  const DIA = '<option value="">Tanto faz</option><option>Início às 10h</option><option>Início às 12h</option><option>Início às 14h</option>';
  const ajustar = () => {
    const grande = /^Grande evento/.test(tipo.value);
    const v = periodo.value; periodo.innerHTML = grande ? DIA : NOITE; if ([...periodo.options].some((o) => o.value === v)) periodo.value = v;
    pessoas.min = grande ? '80' : '2'; pessoas.placeholder = grande ? 'Ex.: 120' : 'Ex.: 25';
  };
  // 41 a 79 pessoas: acima do Pacote (até 30 ou 40, conforme a loja) e abaixo dos grandes eventos (80+).
  // Não há regra própria: vale o pedido de orçamento comum, e a equipe responde para o grupo.
  const aviso = qs('[data-faixa-aviso]');
  const avisar = () => {
    const n = Number(pessoas.value || 0); const grande = /^Grande evento/.test(tipo.value);
    aviso.textContent = grande && n > 0 && n < 80 ? 'Grandes eventos são a partir de 80 pessoas. Para menos, escolha outro tipo de evento: o orçamento segue por este formulário.'
      : !grande && n > 40 && n < 80 ? 'Para mais de 40 e menos de 80 pessoas, envie este pedido de orçamento normalmente: a equipe responde com o que cabe na loja escolhida.'
        : !grande && n >= 80 ? 'Com 80 pessoas ou mais, escolha "Grande evento" no tipo de evento.' : '';
  };
  pessoas.addEventListener('input', avisar); tipo.addEventListener('change', avisar);
  tipo.addEventListener('change', ajustar); qsa('[data-tipo-evento]').forEach((a) => a.addEventListener('click', () => setTimeout(ajustar)));
  ajustar();
}

// ------------------------------------------------------------------ empresas
function empresas() {
  const form = qs('[data-form="empresa"]');
  form.innerHTML = `
    <div class="linha-campos">
      <div class="campo"><label for="f-empresa">Empresa *</label><input id="f-empresa" name="d_empresa" maxlength="120" autocomplete="organization" required></div>
      <div class="campo"><label for="f-cnpj">CNPJ <span class="muted">opcional</span></label><input id="f-cnpj" name="d_cnpj" inputmode="numeric" maxlength="18" placeholder="00.000.000/0000-00"></div>
    </div>` + camposContatoHTML({ emailObrigatorio: true }) + `
    <div class="linha-campos">
      <div class="campo"><label for="f-cargo">Cargo <span class="muted">opcional</span></label><input id="f-cargo" name="d_cargo" maxlength="80" autocomplete="organization-title"></div>
      <div class="campo"><label for="f-int">Interesse</label><select id="f-int" name="d_interesse"><option>Pedidos para reuniões ou equipe</option><option>Gift cards para funcionários ou clientes</option><option>Confraternização</option><option>Pedidos recorrentes</option><option>Outro</option></select></div>
    </div>
    <div class="linha-campos">
      <div class="campo"><label for="f-pessoas">Pessoas atendidas (aprox.)</label><input id="f-pessoas" name="d_pessoas" type="number" inputmode="numeric" min="1" max="5000"></div>
      <div class="campo"><label for="f-freq">Frequência</label><select id="f-freq" name="d_frequencia"><option value="">Uma vez</option><option>Toda semana</option><option>Todo mês</option><option>Datas especiais</option></select></div>
    </div>
    <div class="campo"><label for="f-msg">Mensagem <span class="muted">opcional</span></label><textarea id="f-msg" name="mensagem" class="obs" maxlength="1500"></textarea></div>
    ${rodapeFormHTML('Enviar para o atendimento corporativo')}`;
  ligarFormulario(form, 'empresa', {
    validar: (f) => (!f.elements.d_empresa.value.trim() ? 'Informe o nome da empresa.' : !f.elements.email.value.trim() ? 'Informe um e-mail para enviarmos a proposta.' : ''),
    aoEnviar: (r) => sucesso(form, r, 'Recebemos o contato da sua empresa. A proposta chega por e-mail ou WhatsApp.'),
  });
}

// ------------------------------------------------------------------ gift card
function giftcard() {
  const form = qs('[data-form="giftcard"]');
  const valores = [50, 100, 150, 200];
  form.innerHTML = `
    <fieldset class="campo"><legend>Valor de cada cartão</legend>
      <div class="chips-valor">${valores.map((v, i) => `<label class="chip-valor"><input type="radio" name="valor_rapido" value="${v}"${i === 1 ? ' checked' : ''}><span>R$ ${v}</span></label>`).join('')}
        <label class="chip-valor"><input type="radio" name="valor_rapido" value="outro"><span>Outro</span></label></div>
      <div class="campo" data-outro-valor hidden style="margin-top:8px"><label for="f-valor">Valor (R$ 30 a R$ 2.000)</label><input id="f-valor" type="number" inputmode="numeric" min="30" max="2000" step="10"></div>
      <input type="hidden" name="d_valor" value="100">
    </fieldset>
    <div class="linha-campos">
      <div class="campo"><label for="f-qtd">Quantidade de cartões</label><input id="f-qtd" name="d_quantidade" type="number" inputmode="numeric" min="1" max="200" value="1"></div>
      <div class="campo"><label for="f-para">Para quem? <span class="muted">opcional</span></label><input id="f-para" name="d_destinatario" maxlength="80" placeholder="Nome de quem vai ganhar"></div>
    </div>
    <div class="campo"><label for="f-cartao">Mensagem no cartão <span class="muted">opcional</span></label><textarea id="f-cartao" name="d_mensagem_cartao" class="obs" maxlength="300" placeholder="Ex.: Feliz aniversário! Essa pizza é por minha conta."></textarea></div>
    <h3>Seus dados</h3>` + camposContatoHTML() + `
    <div class="campo"><label for="f-entrega">Como quer receber o código?</label><select id="f-entrega" name="d_entrega"><option>WhatsApp</option><option>E-mail</option></select></div>
    <p class="total-gift" data-total-gift></p>
    ${rodapeFormHTML('Pedir gift card')}`;
  const hidden = form.elements.d_valor; const outro = qs('[data-outro-valor]', form); const inpOutro = qs('#f-valor', form);
  const pintar = () => {
    const sel = form.querySelector('[name="valor_rapido"]:checked')?.value;
    outro.hidden = sel !== 'outro';
    const v = sel === 'outro' ? Math.round(Number(inpOutro.value || 0)) : Number(sel);
    hidden.value = v ? String(v) : '';
    const q = Math.max(1, Math.min(200, Number(form.elements.d_quantidade.value || 1)));
    qs('[data-gift-valor]').textContent = v ? brl(v) : 'R$ 0,00';
    qs('[data-gift-para]').textContent = form.elements.d_destinatario.value.trim() ? 'Para ' + form.elements.d_destinatario.value.trim() : 'Para você';
    qs('[data-total-gift]', form).innerHTML = v ? `Total: <b>${brl(v * q)}</b>${q > 1 ? ` (${q} × ${brl(v)})` : ''} · pago por Pix depois da confirmação` : '';
  };
  form.addEventListener('input', pintar); form.addEventListener('change', pintar); pintar();
  // recebendo por e-mail, o e-mail deixa de ser opcional
  const selEntrega = form.elements.d_entrega; const inpEmail = form.elements.email; const rotEmail = qs('label[for="f-email"]', form);
  const pedirEmail = () => { const sim = selEntrega.value === 'E-mail'; inpEmail.required = sim; rotEmail.innerHTML = sim ? 'E-mail *' : 'E-mail <span class="muted">opcional</span>'; };
  selEntrega.addEventListener('change', pedirEmail); pedirEmail();
  ligarFormulario(form, 'giftcard', {
    validar: (f) => { const v = Number(f.elements.d_valor.value); const q = Number(f.elements.d_quantidade.value || 1); if (!v || v < 30 || v > 2000) return 'Escolha um valor entre R$ 30 e R$ 2.000.'; if (q < 1 || q > 200) return 'Quantidade entre 1 e 200.';
      if (f.elements.d_entrega.value === 'E-mail') { const e = f.elements.email.value.trim(); if (!e) return 'Informe o e-mail para receber o código do gift card.'; }
      return ''; },
    aoEnviar: (r, p) => {
      const v = Number(p.dados.valor); const q = Number(p.dados.quantidade || 1);
      const wa = whatsappLink(C.whatsapp, `Olá! Pedi ${q > 1 ? q + ' gift cards' : 'um gift card'} de ${brl(v)} pelo site (protocolo ${r.protocolo}). Pode me mandar o Pix?`);
      sucesso(form, r, `Pedido de gift card recebido: ${q > 1 ? q + ' × ' : ''}${brl(v)}. A equipe envia o Pix pelo WhatsApp e, depois do pagamento, o código.`);
      const caixa = qs('.enviado'); caixa?.insertAdjacentHTML('beforeend', `<a class="btn btn-wa btn-block" style="margin-top:12px" href="${esc(wa)}" target="_blank" rel="noopener">${icone('wa')} Agilizar pelo WhatsApp</a>`);
    },
  });
}

// ------------------------------------------------------------------ clube e promoções
function promocoes() {
  const promos = promosParaMostrar(SITE, C);
  if (promos.length) qs('[data-promos]').innerHTML = promosHTML(promos); else qs('[data-secao-promos]').hidden = true;
  const cupons = SITE.cupons || [];
  const el = qs('[data-cupons]'); el.id = 'cupons-topo';
  if (!cupons.length) el.closest('.secao').hidden = true;   // sem cupom real: a seção some (a campanha é o cashback)
  el.innerHTML = cupons.length ? cupons.map((c) => `
    <div class="cupom-card">
      <div class="cupom-valor">${c.tipo === 'percentual' ? `${esc(Number(c.valor))}%` : `<span><span class="rs">R$</span>${esc(Number(c.valor) % 1 ? Number(c.valor).toFixed(2).replace('.', ',') : Number(c.valor))}</span>`}<small>off</small></div>
      <div class="cupom-info">
        <b>${esc(c.descricao || 'Desconto no pedido')}</b>
        <small>${Number(c.minimo) > 0 ? `Pedido mínimo ${esc(brl(c.minimo))}` : 'Sem pedido mínimo'}${c.validade ? ` · até ${esc(new Date(c.validade).toLocaleDateString('pt-BR'))}` : ''}</small>
        <code>${esc(c.codigo)}</code>
      </div>
      <div class="cupom-acoes">
        <button type="button" class="btn btn-sm" data-usar="${esc(c.codigo)}">Usar no pedido</button>
        <button type="button" class="btn btn-sm btn-ghost" data-copiar="${esc(c.codigo)}">Copiar</button>
      </div>
    </div>`).join('') : `<div class="painel vazio-curto"><p><b>Sem cupom aberto hoje.</b></p><p class="small muted">Siga o <a class="link-acao" href="https://instagram.com/${esc(C.instagram || '')}" target="_blank" rel="noopener">Instagram @${esc(C.instagram || '')}</a> para saber dos próximos. O cashback do Clube vale em todo pedido.</p></div>`;
  qsa('[data-usar]', el).forEach((b) => b.addEventListener('click', () => {
    const s = lerLS('ses_checkout', { quando: 'agora', agendado: null, cupom: null });
    s.cupom = b.dataset.usar; gravarLS('ses_checkout', s);
    track('cupom_escolhido', { codigo: b.dataset.usar });
    toast(`Cupom ${b.dataset.usar} guardado: ele entra sozinho ao fechar o pedido.`);
    setTimeout(() => (location.href = 'cardapio.html'), 900);
  }));
  qsa('[data-copiar]', el).forEach((b) => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copiar); toast('Código copiado'); } catch { toast('Selecione e copie o código', 'erro'); } }));

  const wrap = qs('[data-clube-wrap]');
  if (programaAtivo(C)) {
    const F = cfgFidelidade(C); const b = nivelBase(F); const t = nivelTopo(F);
    qsa('[data-regra-cashback]').forEach((el) => { el.textContent = regraCashback(F); });
    wrap.innerHTML = `<div class="clube-banner">
      <div class="ic">${icone('presente')}</div>
      <div style="min-width:0"><b>Clube Sesconetto's: <em>${b.pct === t.pct ? esc(b.pct) + '%' : esc(b.pct) + '% a ' + esc(t.pct) + '%'} de cashback</em></b><small>${esc(regraCashback(F))}${b.pct === t.pct ? '' : ' Quanto mais você pede, maior o nível.'}</small></div>
      <div class="acoes"><button type="button" class="btn btn-sm btn-light" data-regras>Como funciona</button><a class="btn btn-sm btn-ghost" href="conta.html">${icone('moeda')} ${telefoneSalvo() ? 'Ver meu saldo' : 'Minha conta'}</a></div>
    </div>`;
    qs('[data-regras]', wrap).addEventListener('click', () => abrirRegulamento(F));
  } else wrap.closest('.secao').hidden = true;
}

// ------------------------------------------------------------------ trabalhe conosco
function trabalhe() {
  const aberto = C.institucional?.vagas_abertas !== false;
  const aviso = qs('[data-vagas-aviso]');
  aviso.hidden = false;
  aviso.innerHTML = aberto ? `${icone('check-circulo')}<span>Estamos recebendo currículos. Respondemos quem tiver o perfil da vaga.</span>` : `${icone('info')}<span>No momento não há vagas abertas, mas guardamos seu contato para as próximas.</span>`;
  const form = qs('[data-form="trabalhe"]');
  form.innerHTML = camposContatoHTML() + `
    <div class="linha-campos">
      <div class="campo"><label for="f-vaga">Vaga de interesse</label><select id="f-vaga" name="d_vaga"><option>Pizzaiolo(a)</option><option>Auxiliar de cozinha</option><option>Atendimento e salão</option><option>Caixa</option><option>Entregador(a)</option><option>Outra</option></select></div>
      ${opcoesLojas(C, 'd_loja', 'Loja preferida', 'Qualquer uma') || '<div></div>'}
    </div>
    <div class="campo"><label for="f-disp">Disponibilidade</label><select id="f-disp" name="d_disponibilidade"><option>Noite (18h às 0h)</option><option>Fins de semana</option><option>Integral</option><option>Freelancer / extra</option></select></div>
    <div class="campo"><label for="f-exp">Sua experiência <span class="muted">opcional</span></label><textarea id="f-exp" name="d_experiencia" class="obs" maxlength="300" placeholder="Onde trabalhou, quanto tempo, o que fazia"></textarea></div>
    <div class="campo"><label for="f-cv">Link do currículo ou LinkedIn <span class="muted">opcional</span></label><input id="f-cv" name="d_link_curriculo" type="url" inputmode="url" maxlength="300" placeholder="https://"><span class="small muted">Google Drive, Dropbox ou LinkedIn, começando com https://</span></div>
    <div class="campo"><label for="f-msg">Algo mais? <span class="muted">opcional</span></label><textarea id="f-msg" name="mensagem" class="obs" maxlength="1500"></textarea></div>
    ${rodapeFormHTML('Enviar meu contato')}`;
  ligarFormulario(form, 'trabalhe', {
    validar: (f) => { const l = f.elements.d_link_curriculo.value.trim(); return l && !/^https:\/\/\S+$/i.test(l) ? 'O link do currículo precisa começar com https://' : ''; },
    aoEnviar: (r) => sucesso(form, r, 'Recebemos seu contato. Se o seu perfil combinar com uma vaga, a equipe chama você no WhatsApp.'),
  });
}

// ------------------------------------------------------------------ sobre e contato
function sobre() {
  if (C.sobre_massa) qs('[data-sobre-massa]').textContent = C.sobre_massa;
  qs('[data-lojas]').innerHTML = lojasHTML(C);
  const av = SITE.avaliacoes;
  // sem avaliações do site ainda: mostra as notas públicas (TripAdvisor) e a imprensa no lugar do estado vazio
  qs('[data-avaliacoes]').innerHTML = av?.total ? avaliacoesHTML(av, { limite: 12 }) : imprensaHTML();
  hidratarIcones(qs('[data-avaliacoes]'));
  const wa = whatsappLink(C.whatsapp, `Olá! Vim pelo site da ${C.nome || "Sesconetto's"}.`);
  qs('[data-contatos-rapidos]').innerHTML = `
    <a class="btn btn-wa btn-block" href="${esc(wa)}" target="_blank" rel="noopener">${icone('wa')} WhatsApp ${esc(C.telefone || '')}</a>
    ${C.instagram ? `<a class="btn btn-outline btn-block" href="https://instagram.com/${esc(C.instagram)}" target="_blank" rel="noopener">${icone('instagram')} @${esc(C.instagram)}</a>` : ''}
    <p class="small muted" style="margin-top:8px">${esc(horarioCurto(resumoHorario(C.horario)))}</p>`;
  const form = qs('[data-form="contato"]');
  form.innerHTML = camposContatoHTML() + `
    <div class="campo"><label for="f-assunto">Assunto</label><select id="f-assunto" name="d_assunto"><option>Dúvida</option><option>Elogio</option><option>Sugestão</option><option>Reclamação</option><option>Parceria ou imprensa</option><option>Outro</option></select></div>
    ${opcoesLojas(C, 'd_loja', 'Sobre qual loja?', 'Nenhuma em especial')}
    <div class="campo"><label for="f-msg">Mensagem *</label><textarea id="f-msg" name="mensagem" class="obs" maxlength="1500" required></textarea></div>
    ${rodapeFormHTML('Enviar mensagem')}`;
  ligarFormulario(form, 'contato', { validar: (f) => (f.elements.mensagem.value.trim().length < 5 ? 'Escreva sua mensagem.' : '') });
  if (location.hash === '#avaliacoes' || location.hash === '#contato') setTimeout(() => qs(location.hash)?.scrollIntoView(), 50);
}

// ------------------------------------------------------------------ util
function hojeISO() { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
function dataLonga(iso) {
  try {
    const d = new Date(iso);
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\.,/g, ',').replace(/\.$/, '');
    return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  } catch { return dataHoraBR(iso); }
}
