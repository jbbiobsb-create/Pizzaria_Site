// Tela única "Fechar pedido": itens editáveis → como recebe (inline) → quem recebe → como paga → confirmar.
// Substitui carrinho.html + checkout.html. Tudo que é opcional fica recolhido (e-mail, observações, cupom, agendar, troco).
import { montarLayout, montarFooter, config, lojaPorSlug, hidratarIcones, entregaHTML, montarEntrega, sugestoesCompleta, fornoTexto } from '../ui.js';
import { validarCupom, criarPedido, fidelidadeResumo, fidelidadeSaldo, carregarCardapio } from '../api.js';
import * as cart from '../cart.js';
import { ativarAddRapido, atualizarSteppers, nomeCurto, nomeExibir, fotoHTML, sacolaTemAlcool } from '../cards.js';
import { qs, qsa, esc, brl, toast, lerLS, gravarLS, mascaraTelefone, soDigitos, telefoneNacional, debounce, PAGAMENTOS, descPagamento, temChavePix, rotuloPagamento, DIAS, faixaMin, track, rolarAte, whatsappLink, partesBrasilia, dataDeBrasilia, diaDaSemana, somarDias } from '../util.js';
import { LS } from '../config.js';
import { regraCashback } from '../conteudo.js';
import { icone } from '../icons.js';
import { resumoItens, ultimoPedidoLocal, itensDoUltimoPedido, repetirItens, mensagemRepetir } from '../repetir.js';
import { cfgFidelidade, programaAtivo, nivelBase, calcularPrevisto, calcularUso, minResgate, maxPctPedido, validadeDias, ligarCampoPin, abrirRegulamento, abrirEsqueciPin, salvarTelefone } from '../fidelidade.js';

montarLayout({ pagina: 'checkout', subheader: false });
montarFooter();
ativarAddRapido();

const form = qs('#form-checkout');
const sessao = lerLS('ses_checkout', { quando: 'agora', agendado: null, cupom: null });
function salvarSessao() { gravarLS('ses_checkout', sessao); }
let CFG = null; let desconto = 0; let pagamento = null; let total = 0; let enviando = false;
let sub = 0; let taxa = 0; let cupomInfo = null;
let CARDAPIO = null; // cardápio atual (para saber se a sacola tem bebida alcoólica)
const indisponiveis = new Set(); // uids de itens da sacola que esgotaram (conferido com o cardápio atual)

// Clube Sesconetto's (cashback): resumo do celular (sem saldo), saldo (com PIN) e o que o cliente decidiu usar
const fid = { resumo: null, saldo: null, usar: false, valor: 0, pin: '', telefone: '', consultando: false, erro: '' };

// dados lembrados do último pedido: nome, celular, e-mail e pagamento
const cli = lerLS(LS.cliente, {});
if (cli.nome) form.elements.nome.value = cli.nome;
if (cli.telefone) form.elements.telefone.value = mascaraTelefone(cli.telefone);
if (cli.email) { form.elements.email.value = cli.email; qs('[data-email-detalhe]').open = true; }
form.elements.telefone.addEventListener('input', (e) => (e.target.value = mascaraTelefone(e.target.value)));
// nome, celular e e-mail ficam guardados enquanto o cliente digita: voltar ao cardápio no primeiro pedido não apaga
const guardarCliente = () => {
  const f = form.elements; const atual = lerLS(LS.cliente, {}) || {};
  gravarLS(LS.cliente, { ...atual, nome: f.nome.value.trim(), telefone: f.telefone.value, email: f.email.value.trim() || null });
};
['nome', 'telefone', 'email'].forEach((k) => form.elements[k].addEventListener('input', guardarCliente));
// observações: valem só para este pedido, então ficam na sessão do checkout (apagada depois de enviar)
if (sessao.observacoes) { form.elements.observacoes.value = sessao.observacoes; const d = form.elements.observacoes.closest('details'); if (d) d.open = true; }
form.elements.observacoes.addEventListener('input', (e) => { sessao.observacoes = e.target.value; salvarSessao(); });

const vazio = () => !cart.itens().length;
const ajustarBarra = () => document.body.classList.toggle('tem-barra', !vazio() && matchMedia('(max-width: 900px)').matches);
window.addEventListener('resize', ajustarBarra);

track('abrir_fechar_pedido', { itens: cart.quantidadeTotal(), valor: cart.subtotal() });

// ---------------------------------------------------------------
// 1. Itens (editáveis) + sacola vazia
// ---------------------------------------------------------------
function renderItens() {
  const el = qs('[data-itens]');
  const itens = cart.itens();
  const v = !itens.length;
  ['[data-painel-entrega]', '[data-painel-cliente]', '[data-painel-pagamento]', '[data-painel-opcionais]', '[data-painel-resumo]', '[data-barra-confirmar]'].forEach((s) => (qs(s).hidden = v));
  qs('[data-limpar]').hidden = v; qs('[data-mais-itens]').hidden = v;
  qs('.titulo-pagina').hidden = v;
  if (v) qs('[data-completa]').hidden = true;
  ajustarBarra();
  if (v) {
    const u = ultimoPedidoLocal();
    const fechada = CFG && !CFG.aberta;
    el.innerHTML = `<div class="vazio"><div class="ic">${icone('sacola')}</div><h2>Ainda sem pizza por aqui.</h2>
      <p class="muted">${fechada ? `${esc(fornoTexto(CFG))}. Monte o pedido e agende que a gente assa na hora.` : `A entrega leva de ${CFG ? esc(faixaMin(CFG.tempo_entrega_min, CFG.tempo_entrega_max)) : '40 a 60 min'}.`}</p>
      <div class="acoes"><a class="btn btn-lg" href="cardapio.html#mais-pedidas">${fechada ? 'Ver cardápio e agendar' : 'Ver as mais pedidas'}</a>${u ? `<button type="button" class="btn btn-outline btn-lg" data-repetir>${icone('repetir')} Repetir o pedido #${esc(u.numero)}${u.total ? ` · ${brl(u.total)}` : ''}</button>` : ''}</div></div>`;
    qs('[data-repetir]', el)?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      try { const uu = await itensDoUltimoPedido(); const r = await repetirItens(uu?.itens || []); const m = mensagemRepetir(r); toast(m.msg, m.tipo, 3500); }
      catch { toast('Não deu para repetir agora. Tente pelo cardápio.', 'erro'); }
      finally { b.disabled = false; }
    });
    return;
  }
  // a lista é redesenhada a cada mudança: guarda qual botão tinha o foco (teclado/leitor de tela) e devolve
  // depois, em vez de deixar o foco cair no <body>
  const ativo = document.activeElement;
  const foco = el.contains(ativo) && ativo?.dataset ? (ativo.dataset.q ? { uid: ativo.dataset.q, d: ativo.dataset.d } : ativo.dataset.rm ? { uid: ativo.dataset.rm, rm: true } : null) : null;
  el.innerHTML = itens.map((i) => {
    const nome = nomeExibir(i.nome);
    const rotulo = i.tipo === 'pizza' && i.descricao ? `${nome}, ${nomeExibir(i.descricao)}` : nome; // leitor de tela: qual pizza
    const um = Number(i.quantidade) <= 1;
    return `
    <div class="item-carrinho" data-uid="${esc(i.uid)}">
      ${i.imagem ? fotoHTML(i.imagem, { w: 56, cls: '' }) : `<div class="ph">${icone(i.tipo === 'pizza' ? 'pizza' : 'bebida')}</div>`}
      <div>
        <b>${esc(nome)}</b>
        ${i.descricao ? `<small>${esc(nomeExibir(i.descricao))}</small>` : ''}
        ${i.observacao ? `<small>Obs.: ${esc(i.observacao)}</small>` : ''}
        ${indisponiveis.has(i.uid) ? `<small class="erro-msg" style="display:block;color:var(--erro);font-weight:600">Esgotado agora. Remova este item para continuar.</small>` : ''}
        <div class="qtd qtd-sm"><button type="button" data-q="${esc(i.uid)}" data-d="-1" aria-label="${um ? `Remover ${esc(rotulo)}` : `Diminuir quantidade de ${esc(rotulo)}`}">${icone(um ? 'lixeira' : 'menos')}</button><span aria-live="polite">${esc(i.quantidade)}</span><button type="button" data-q="${esc(i.uid)}" data-d="1" aria-label="Aumentar quantidade de ${esc(rotulo)}">${icone('mais')}</button></div>
      </div>
      <div class="acoes"><span class="p">${brl(i.preco * i.quantidade)}</span><button type="button" class="remover" data-rm="${esc(i.uid)}" aria-label="Remover ${esc(rotulo)}">${icone('lixeira')}</button></div>
    </div>`;
  }).join('');
  qsa('[data-q]', el).forEach((b) => b.addEventListener('click', (ev) => {
    const it = cart.itens().find((x) => x.uid === b.dataset.q);
    // "−" com 1 unidade é o mesmo que a lixeira: sai com "Desfazer" (antes sumia sem aviso)
    if (Number(b.dataset.d) < 0 && it && Number(it.quantidade) <= 1) { removerItem(b.dataset.q, ev); return; }
    cart.alterarQtd(b.dataset.q, Number(b.dataset.d));
  }));
  qsa('[data-rm]', el).forEach((b) => b.addEventListener('click', (ev) => removerItem(b.dataset.rm, ev)));
  if (foco) {
    const linha = qs(`[data-uid="${CSS.escape(foco.uid)}"]`, el);
    const alvo = linha && (foco.rm ? qs('[data-rm]', linha) : qs(`[data-d="${foco.d}"]`, linha));
    alvo?.focus({ preventScroll: true });
  }
}
// remover (lixeira ou "−" com 1 unidade): saída curta, toast com "Desfazer". Pelo teclado (ev.detail === 0), o
// foco vai para o "Desfazer" e o toast espera enquanto ele tem o foco; o foco seguinte é o "remover" do próximo item.
function removerItem(uid, ev) {
  const antes = cart.itens(); const el = qs('[data-itens]');
  const linha = qs(`[data-uid="${CSS.escape(uid)}"]`, el);
  const teclado = ev && ev.detail === 0;
  const prox = linha?.nextElementSibling?.dataset?.uid || linha?.previousElementSibling?.dataset?.uid || null;
  const nome = nomeExibir(antes.find((i) => i.uid === uid)?.nome || 'Item');
  if (linha && !matchMedia('(prefers-reduced-motion: reduce)').matches) { linha.style.transition = 'opacity 160ms, transform 160ms'; linha.style.opacity = '0'; linha.style.transform = 'translateX(-12px)'; }
  setTimeout(() => {
    cart.remover(uid);
    const focoDepois = () => {
      const p = prox && qs(`[data-uid="${CSS.escape(prox)}"] [data-rm]`);
      (p || qs('[data-titulo-itens]:not([hidden])') || qs('.vazio h2') || qs('#conteudo'))?.focus({ preventScroll: true });
    };
    toast(`Saiu da sacola: ${nome}`, 'ok', 5000, { rotulo: 'Desfazer', focar: teclado, onClick: () => { cart.devolver(antes, [uid]); if (teclado) setTimeout(() => qs(`[data-uid="${CSS.escape(uid)}"] [data-rm]`)?.focus({ preventScroll: true }), 30); } });
    if (!teclado) focoDepois();
  }, linha ? 150 : 0);
}
qs('[data-limpar]').addEventListener('click', (ev) => {
  const antes = cart.itens(); if (!antes.length) return;
  const teclado = ev.detail === 0;
  cart.limpar();
  toast('Sacola esvaziada', 'ok', 6000, { rotulo: 'Desfazer', focar: teclado, onClick: () => { cart.devolver(antes, antes.map((i) => i.uid)); if (teclado) setTimeout(() => qs('[data-titulo-itens]')?.focus({ preventScroll: true }), 30); } });
});

// ---------------------------------------------------------------
// 2. Como recebe (componente inline) + quando (agora / agendar)
// ---------------------------------------------------------------
qs('[data-entrega-inline]').innerHTML = entregaHTML('ck');
const entrega = montarEntrega(qs('[data-entrega-inline] [data-entrega]'), { noFoco: true, aoSalvar: () => { renderQuando(); renderTotais(); } });

const chaves = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
// Agenda no horário de Brasília (o celular pode estar em outro fuso). sessao.agendado = 'AAAA-MM-DDTHH:MM:00' de Brasília.
// "Fechar loja" no painel (config.forcar_fechada): hoje não aparece; o servidor também recusa.
const fechadaHoje = () => !!CFG?.forcar_fechada;
let agendaMontada = false; let avisoHorario = '';
const fmtAgendado = (a) => (a ? `${a.slice(8, 10)}/${a.slice(5, 7)} às ${a.slice(11, 16)}` : '');
// Horários de um dia do calendário, com a mesma conta do servidor (loja_aberta_em): a faixa do próprio dia vale das
// "ini" às "fim"; quando fecha depois da meia-noite (fim < ini), vale das "ini" às 23:59 e das 00:00 às "fim".
// A madrugada só aparece se a loja abriu na véspera e ainda está aberta nessa hora (o servidor aceitaria 00:30 de
// terça olhando só a terça, mesmo com a segunda fechada).
const emMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
function slotsDoDia(data) {
  const faixaDe = (d) => { const f = CFG.horario?.[chaves[diaDaSemana(d)]]; return f ? f.map(emMin) : null; };
  const faixa = faixaDe(data); if (!faixa) return [];
  const [ini, fim] = faixa; const viraONoite = fim < ini;
  const mins = [];
  const vespera = somarDias(data, -1); const fv = faixaDe(vespera);
  const vesperaFechada = fechadaHoje() && vespera === partesBrasilia().data; // "Fechar loja" vale até o fim da noite
  if (viraONoite && fv && fv[1] < fv[0] && !vesperaFechada) for (let m = 0; m <= Math.min(fim, fv[1]); m += 15) mins.push(m);
  // primeiro horário da noite: abertura + tempo de preparo
  for (let m = ini + 30; m <= (viraONoite ? 1439 : Math.min(fim, 1439)); m += 15) mins.push(m);
  const minAntec = Date.now() + 40 * 60000;
  return mins.map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
    .filter((hhmm) => dataDeBrasilia(`${data}T${hhmm}`).getTime() > minAntec);
}
// o horário escolhido ainda vale? (antecedência, dia de hoje com a loja fechada, horário de funcionamento)
function agendadoValido(a = sessao.agendado) {
  if (!a || !CFG) return false;
  const data = a.slice(0, 10);
  if (fechadaHoje() && data === partesBrasilia().data) return false;
  return slotsDoDia(data).includes(a.slice(11, 16));
}
function montarAgenda() {
  const dia = qs('[data-ag-dia]'); const hora = qs('[data-ag-hora]');
  if (!agendaMontada) {
    agendaMontada = true;
    dia.addEventListener('change', () => renderHoras(false));
    hora.addEventListener('change', () => { sessao.agendado = hora.value ? `${dia.value}T${hora.value}:00` : null; avisoHorario = ''; salvarSessao(); renderQuando(); });
  }
  // reconstrói sempre (a loja pode ter sido fechada no painel; o dia pode ter virado)
  const desejado = sessao.agendado;
  dia.innerHTML = '';
  const hoje = partesBrasilia().data;
  for (let i = 0; i < 7; i++) {
    const data = somarDias(hoje, i);
    const k = chaves[diaDaSemana(data)];
    if (!CFG.horario?.[k]) continue;
    if (i === 0 && fechadaHoje()) continue;
    if (!slotsDoDia(data).length) continue;
    const opt = document.createElement('option');
    opt.value = data;
    opt.textContent = (i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : DIAS[k]) + ` (${data.slice(8, 10)}/${data.slice(5, 7)})`;
    dia.appendChild(opt);
  }
  if (desejado && [...dia.options].some((o) => o.value === desejado.slice(0, 10))) dia.value = desejado.slice(0, 10);
  renderHoras(true);
  function renderHoras(restaurar) {
    hora.innerHTML = '';
    const lista = dia.value ? slotsDoDia(dia.value) : [];
    lista.forEach((hhmm) => { const o = document.createElement('option'); o.value = hhmm; o.textContent = hhmm < '06:00' ? `${hhmm} (madrugada)` : hhmm; hora.appendChild(o); });
    const antes = restaurar ? desejado : null;
    const quer = sessao.agendado && sessao.agendado.slice(0, 10) === dia.value ? sessao.agendado.slice(11, 16) : null;
    if (!lista.length) {
      const o = document.createElement('option'); o.value = ''; o.textContent = dia.options.length ? 'Sem horários neste dia' : 'Sem horários disponíveis'; hora.appendChild(o);
      if (antes) avisoHorario = `O horário que você tinha escolhido (${fmtAgendado(antes)}) não está mais disponível. Escolha outro.`;
      sessao.agendado = null;
    } else if (quer && lista.includes(quer)) {
      hora.value = quer; sessao.agendado = `${dia.value}T${quer}:00`;
    } else {
      hora.value = lista[0];
      sessao.agendado = `${dia.value}T${lista[0]}:00`;
      // nunca troca o horário escolhido em silêncio (antes: voltava do cardápio e o 1º horário livre entrava no lugar)
      if (antes && antes !== sessao.agendado) {
        avisoHorario = `O horário que você tinha escolhido (${fmtAgendado(antes)}) não está mais disponível. Marcamos ${fmtAgendado(sessao.agendado)}: confira ou escolha outro.`;
        toast(avisoHorario, 'erro', 7000);
      }
    }
    salvarSessao(); renderQuando();
  }
}
const detAgendar = qs('[data-agendar-detalhe]');
detAgendar.addEventListener('toggle', () => {
  if (detAgendar.open) { sessao.quando = 'agendar'; if (CFG) montarAgenda(); }
  else if (CFG?.aberta) { sessao.quando = 'agora'; sessao.agendado = null; avisoHorario = ''; }
  salvarSessao(); renderQuando();
});
qs('[data-agendar-cancelar]').addEventListener('click', () => { if (!CFG?.aberta) return; detAgendar.open = false; });

function renderQuando() {
  if (!CFG) return;
  const e = cart.entrega();
  const txt = qs('[data-quando-txt]'); const resumo = qs('[data-quando]');
  const tempo = e?.tipo === 'retirada' ? faixaMin(CFG.tempo_retirada_min, CFG.tempo_retirada_max) : faixaMin(CFG.tempo_entrega_min, CFG.tempo_entrega_max);
  // o horário agendado é a hora em que o pedido chega (entrega) ou fica pronto (retirada): é o que vai para a cozinha
  qs('[data-agendar-titulo]').textContent = e?.tipo === 'retirada' ? 'Para quando? Escolha a hora em que você quer buscar (horário de Brasília).' : 'Para quando? Escolha a hora em que o pedido deve chegar (horário de Brasília).';
  const verboAg = e?.tipo === 'retirada' ? 'Pronto para buscar' : 'Chega';
  const aviso = avisoHorario ? `<br><span style="color:var(--erro);font-weight:600">${esc(avisoHorario)}</span>` : '';
  if (!CFG.aberta) {
    // loja fechada: agendamento inline obrigatório (sem beco)
    if (sessao.quando !== 'agendar') { sessao.quando = 'agendar'; salvarSessao(); }
    if (!detAgendar.open) detAgendar.open = true; // o evento "toggle" monta a agenda
    qs('[data-agendar-cancelar]').hidden = true;
    txt.innerHTML = fechadaHoje()
      ? `${icone('relogio')} <b>Pausamos os pedidos para agora.</b> Agende para outro dia e a gente assa na hora.${aviso}`
      : `${icone('relogio')} <b>Estamos fechados agora. ${esc(fornoTexto(CFG))}.</b> Escolha o horário e a gente assa na hora.${aviso}`;
  } else {
    qs('[data-agendar-cancelar]').hidden = false;
    txt.innerHTML = (sessao.quando === 'agendar' && sessao.agendado
      ? `${icone('calendario')} <b>${verboAg} ${esc(fmtAgendado(sessao.agendado))}</b>`
      : `${icone('relogio')} <b>O mais rápido possível</b> · ${e?.tipo === 'retirada' ? 'sai do forno' : 'chega'} em ${esc(tempo)}`) + aviso;
  }
  resumo.innerHTML = sessao.quando === 'agendar' && sessao.agendado ? `${icone('calendario')} Agendado: ${verboAg.toLowerCase()} ${esc(fmtAgendado(sessao.agendado))}` : `${icone('relogio')} ${e?.tipo === 'retirada' ? 'Sai do forno' : 'Chega'} em ${esc(tempo)} depois de confirmar`;
  atualizarBarra();
}

// ---------------------------------------------------------------
// 3. Pagamento (3 opções grandes; a última escolha vem pré-marcada)
// ---------------------------------------------------------------
function renderPagamentos() {
  const lista = qs('[data-pagamentos]');
  const e = cart.entrega();
  lista.setAttribute('role', 'radiogroup'); lista.setAttribute('aria-label', 'Como você paga');
  lista.innerHTML = (CFG.pagamentos || []).map((p) => PAGAMENTOS[p] ? `<button type="button" role="radio" aria-checked="${pagamento === p}" class="opcao ${pagamento === p ? 'ativo' : ''}" data-pg="${p}"><b>${icone(PAGAMENTOS[p].icone)} ${esc(rotuloPagamento(p, e?.tipo))}</b><small>${esc(descPagamento(p, CFG))}</small></button>` : '').join('');
  qsa('[data-pg]', lista).forEach((b) => b.addEventListener('click', () => escolherPagamento(b.dataset.pg)));
}
function escolherPagamento(p) {
  pagamento = p;
  qsa('[data-pg]').forEach((x) => { const on = x.dataset.pg === p; x.classList.toggle('ativo', on); x.setAttribute('aria-checked', String(on)); });
  qs('[data-troco]').hidden = p !== 'dinheiro';
  const avisoPix = qs('[data-aviso-pix]'); avisoPix.hidden = p !== 'pix';
  // config.chave_pix vazia: a chave vai pelo WhatsApp logo depois de confirmar; cadastrada, aparece na tela do pedido
  avisoPix.textContent = temChavePix(CFG)
    ? `Pix: a chave${CFG.pix_nome ? ` (${CFG.pix_nome})` : ''} aparece na tela do pedido assim que você confirmar. Pague e mande o comprovante no WhatsApp. Assim que o pagamento cair, o pedido vai para o forno.`
    : 'Pix: logo depois de confirmar, mandamos a chave pelo WhatsApp. Assim que o pagamento cair, o pedido vai para o forno.';
  track('pagamento_escolhido', { pagamento: p });
  atualizarBarra();
}

// ---------------------------------------------------------------
// 4. Totais, cupom, pendências e barra fixa
// ---------------------------------------------------------------
// cupomAbaixoMinimo: o cupom fica guardado e volta sozinho quando a sacola alcança o mínimo (antes era apagado)
let cupomAbaixoMinimo = false; let cupomConferindo = false; let seqCupom = 0;
async function aplicarCupom(codigo) {
  const msg = qs('[data-cupom-msg]');
  sessao.cupom = codigo || null; salvarSessao();
  const minha = ++seqCupom;
  desconto = 0; cupomInfo = null; cupomAbaixoMinimo = false; msg.textContent = '';
  cupomConferindo = !!sessao.cupom; recalcular();
  if (sessao.cupom) {
    try {
      const r = await validarCupom(sessao.cupom, cart.subtotal());
      if (minha !== seqCupom) return; // a sacola mudou de novo: vale a conferência mais nova
      if (r.ok) { desconto = Number(r.desconto); cupomInfo = r; msg.innerHTML = `${icone('check')} ${esc(r.codigo)}: ${esc(r.descricao || 'desconto aplicado')} · você economiza <b>${brl(desconto)}</b>`; msg.style.color = 'var(--verde-ok)'; }
      else if (/m[ií]nimo/i.test(r.motivo || '')) {
        cupomAbaixoMinimo = true;
        msg.textContent = `${r.motivo}. Adicione itens e o desconto entra sozinho.`; msg.style.color = 'var(--erro)';
      }
      else { msg.textContent = /expir|venc/i.test(r.motivo || '') ? 'Esse cupom venceu.' : (r.motivo && !/não encontrado/i.test(r.motivo) ? `${r.motivo} O pedido segue sem desconto.` : 'Esse cupom não vale hoje. O pedido segue sem desconto.'); msg.style.color = 'var(--erro)'; sessao.cupom = null; salvarSessao(); }
    } catch { if (minha !== seqCupom) return; msg.textContent = 'Não deu para conferir o cupom agora. Ele é conferido de novo ao confirmar.'; msg.style.color = 'var(--erro)'; }
  }
  if (minha !== seqCupom) return;
  cupomConferindo = false;
  recalcular();
  if (fid.saldo) renderCashback();
}
// a sacola mudou: o desconto do cupom depende do subtotal, então é conferido de novo
const reconferirCupom = debounce(() => { if (sessao.cupom) aplicarCupom(sessao.cupom); }, 350);
qs('[data-cupom-btn]').addEventListener('click', () => aplicarCupom(qs('[data-cupom-input]').value.trim().toUpperCase()));
qs('[data-cupom-input]').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); qs('[data-cupom-btn]').click(); } });
if (sessao.cupom) { qs('[data-cupom-input]').value = sessao.cupom; qs('[data-cupom-detalhe]').open = true; }

function renderTotais() {
  const e = cart.entrega();
  sub = cart.subtotal();
  taxa = e?.tipo === 'entrega' ? Number(e.taxa || 0) : 0;
  qs('[data-subtotal]').textContent = brl(sub);
  // retirada não tem entrega: a linha diz "Retirada na loja: sem taxa" (antes: "Taxa de entrega: grátis")
  qs('[data-taxa-rotulo]').textContent = e?.tipo === 'retirada' ? 'Retirada na loja' : 'Taxa de entrega';
  qs('[data-taxa]').textContent = !e ? 'a calcular' : e.tipo === 'retirada' ? 'sem taxa' : taxa === 0 ? 'grátis' : brl(taxa) + (e.a_confirmar ? '*' : '');
  const min = Number(CFG?.pedido_minimo || 0);
  qs('[data-aviso-minimo]').textContent = min && sub < min ? `Pedido mínimo para entrega: ${brl(min)}. Faltam ${brl(min - sub)}, uma bebida resolve.` : (e?.a_confirmar ? '* Taxa estimada; a pizzaria confirma pelo WhatsApp.' : '');
  if (CFG) renderPagamentos();
  recalcular();
}

// totais (subtotal − cupom − cashback usado + taxa) e a linha "não perca R$ X de volta"
function recalcular() {
  const F0 = cfgFidelidade(CFG);
  const descontoAplicado = Math.min(desconto, sub);
  // cashback acompanha a sacola e o cupom (antes ficava o valor do momento do PIN)
  if (fid.usar && fid.saldo) fid.valor = calcularUso(F0, fid.saldo.saldo, sub - descontoAplicado).valor;
  const usado = fid.usar && fid.saldo ? fid.valor : 0;
  // linha do desconto: atualizada aqui, que roda depois do cupom (antes só renderTotais mexia nela e ela ficava escondida)
  qs('[data-linha-desconto]').hidden = !(descontoAplicado > 0);
  qs('[data-cupom-nome]').textContent = cupomInfo?.codigo || sessao.cupom || '';
  qs('[data-desconto]').textContent = '− ' + brl(descontoAplicado);
  total = Math.max(0, sub - descontoAplicado - usado + taxa);
  qs('[data-total]').textContent = brl(total);
  const lc = qs('[data-linha-cashback]'); lc.hidden = !(usado > 0);
  qs('[data-cashback-usado]').textContent = '− ' + brl(usado);
  const lg = qs('[data-linha-ganho]');
  const F = cfgFidelidade(CFG);
  if (programaAtivo(CFG)) {
    const pct = fid.resumo?.pct ?? nivelBase(F).pct;
    const ganho = calcularPrevisto(F, pct, sub - desconto - usado);
    lg.hidden = !(ganho > 0);
    lg.innerHTML = `${icone('presente')} <span>Não perca <b>${brl(ganho)} de volta</b> neste pedido: entra no seu celular quando a pizza chegar.</span>`;
  } else lg.hidden = true;
  atualizarBarra();
}

// o que ainda falta para poder confirmar (primeira pendência, na ordem da tela)
function pendencia() {
  const f = form.elements; const e = cart.entrega();
  if (vazio()) return 'Sua sacola está vazia';
  if (!e) return qs('#form-checkout [data-tipo-entrega] .ativo')?.dataset.tipo === 'retirada' ? 'Escolha a loja' : 'Falta o endereço';
  if (e.tipo === 'entrega' && !e.endereco) return 'Falta o endereço';
  if (e.tipo === 'retirada' && !e.loja) return 'Escolha a loja';
  if (entrega.pendente()) return 'Toque em "Ver taxa e continuar" para confirmar o endereço';
  if (cart.itens().some((i) => indisponiveis.has(i.uid))) return 'Remova o item esgotado';
  if (CFG && !CFG.aberta && !sessao.agendado) return 'Escolha o horário';
  if (sessao.quando === 'agendar' && !sessao.agendado) return 'Escolha o dia e a hora';
  if (cupomConferindo) return 'Conferindo o cupom…';
  const min = Number(CFG?.pedido_minimo || 0);
  if (min && sub < min) return `Pedido mínimo: ${brl(min)}`;
  if (f.nome.value.trim().length < 2) return 'Falta seu nome';
  if (telefoneNacional(f.telefone.value).length < 10) return 'Falta o celular';
  if (!pagamento) return 'Escolha como paga';
  if (temAlcool() && !f.maior18.checked) return 'Confirme que tem 18 anos ou mais';
  if (pagamento === 'dinheiro' && lerTroco().erro) return 'Confira o troco';
  if (fid.usar && !fid.saldo) return 'Confirme o PIN do cashback (ou desligue "usar cashback")';
  return '';
}
// Os botões de confirmar ficam sempre ativos (botão desativado não recebe foco e some para quem usa teclado);
// o toque com pendência cai na validação do envio, que diz o que falta e põe o foco no campo.
const ACEITE = 'Ao confirmar, você aceita os <a href="termos.html" target="_blank" rel="noopener" style="text-decoration:underline">Termos de uso</a> e a <a href="privacidade.html" target="_blank" rel="noopener" style="text-decoration:underline">Política de privacidade</a>.';
function atualizarBarra() {
  const p = pendencia();
  const b = qs('[data-confirmar-barra]'); const falta = qs('[data-falta]'); const desk = qs('[data-falta-desk]');
  [b, qs('[data-confirmar]')].forEach((x) => { x.disabled = enviando; if (p) x.setAttribute('aria-disabled', 'true'); else x.removeAttribute('aria-disabled'); });
  const txt = p || '';
  if (falta.dataset.txt !== txt) { falta.dataset.txt = txt; if (p) falta.textContent = p; else falta.innerHTML = ACEITE; }
  falta.classList.toggle('pronto', !p);
  if (desk && desk.textContent !== txt) { desk.textContent = txt; desk.style.color = p ? 'var(--erro)' : ''; }
  qs('[data-total-barra]').textContent = brl(total);
  const idade = qs('[data-painel-idade]'); if (idade) idade.hidden = vazio() || !temAlcool();
}
// sacola com vinho, cerveja ou drink com álcool (pela categoria do cardápio): pede "Tenho 18 anos ou mais"
function temAlcool() { return sacolaTemAlcool(cart.itens(), CARDAPIO); }
// troco: aceita "100", "R$ 100", "100,00", "1.000" e "50,50". Texto que não vira número é erro no campo
function lerTroco() {
  const bruto = String(form.elements.troco_para.value || '').trim();
  if (!bruto) return { valor: null };
  let t = bruto.replace(/[^\d,.]/g, '');
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');        // 1.000,50
  else if (/\.\d{1,2}$/.test(t) && !/\.\d{3}$/.test(t)) t = t.replace(/,/g, ''); // 100.50
  else t = t.replace(/[.,]/g, '');                                             // 1.000 ou 1,000
  const v = Number(t);
  if (!t || !isFinite(v) || v <= 0) return { valor: null, erro: 'Escreva o valor em números, ex.: 100' };
  if (v < total) return { valor: v, erro: `O troco precisa ser para um valor maior que o total (${brl(total)}).` };
  return { valor: Math.round(v * 100) / 100 };
}
form.elements.troco_para.addEventListener('input', () => { qs('[data-troco-erro]').hidden = true; form.elements.troco_para.removeAttribute('aria-invalid'); });
form.addEventListener('input', atualizarBarra);
form.addEventListener('change', atualizarBarra);
qs('[data-confirmar-barra]').addEventListener('click', () => form.requestSubmit());

// ---------------------------------------------------------------
// "Completa com": bebida mais pedida, doce, molho (1 toque cada, sem sheet)
// ---------------------------------------------------------------
let completaMontada = false;
async function renderCompleta() {
  if (completaMontada || vazio()) return;
  completaMontada = true;
  try {
    const lista = await sugestoesCompleta(cart.itens());
    const el = qs('[data-completa]');
    if (!lista.length) { el.hidden = true; return; }
    qs('[data-completa-lista]').innerHTML = lista.map((p) => `
      <div class="completa-item">
        ${p.imagem_url ? fotoHTML(p.imagem_url, { w: 48, cls: '' }) : `<div class="ph">${icone(p.categoria === 'sobremesas' ? 'sobremesa' : p.categoria === 'molhos' ? 'molho' : 'bebida')}</div>`}
        <div class="txt"><b>${esc(nomeCurto(p.nome))}</b><span class="p">${brl(p.preco)}</span></div>
        <span data-rapido="${esc(p.slug)}"><button type="button" class="add" data-add-rapido="${esc(p.slug)}" aria-label="Adicionar ${esc(p.nome)}">${icone('mais')}</button></span>
      </div>`).join('');
    el.hidden = false;
    atualizarSteppers(el);
  } catch { completaMontada = false; }
}

// ---------------------------------------------------------------
// Bloco "Cashback" (aparece quando o celular está completo)
// ---------------------------------------------------------------
const consultarResumo = debounce(async () => {
  if (!programaAtivo(CFG)) return;
  const tel = soDigitos(form.elements.telefone.value);
  if (tel.length < 10) { fid.resumo = null; fid.telefone = ''; limparSaldo(); renderCashback(); return; }
  if (tel === fid.telefone && fid.resumo) return;
  fid.telefone = tel; limparSaldo(); fid.consultando = true; renderCashback();
  try { fid.resumo = await fidelidadeResumo(tel); }
  catch { fid.resumo = null; }
  finally { fid.consultando = false; if (fid.telefone === tel) { renderCashback(); recalcular(); } }
}, 450);
form.elements.telefone.addEventListener('input', consultarResumo);
form.elements.telefone.addEventListener('blur', consultarResumo);

function limparSaldo() { fid.saldo = null; fid.usar = false; fid.valor = 0; fid.pin = ''; fid.erro = ''; }

function renderCashback() {
  const painel = qs('[data-painel-cashback]'); const el = qs('[data-cashback]');
  const F = cfgFidelidade(CFG);
  if (vazio() || !programaAtivo(CFG) || (!fid.resumo && !fid.consultando)) { painel.hidden = true; return; }
  painel.hidden = false;
  if (fid.consultando && !fid.resumo) { el.innerHTML = `<div class="skeleton" style="min-height:72px"></div>`; return; }
  const r = fid.resumo;
  if (r.ativo === false) { painel.hidden = true; return; }
  const pct = r.pct ?? nivelBase(F).pct; const nivel = r.nivel || nivelBase(F).nome;
  const base = sub - desconto;
  // mesma regra (texto) do resto do site: regraCashback de js/conteudo.js
  const rodape = `<div class="rodape">${esc(regraCashback(F))} <button type="button" data-regulamento>Regulamento</button></div>`;

  if (!r.tem_pin) {
    const ganho = calcularPrevisto(F, pct, base);
    el.innerHTML = `<div class="cb-bloco">
      <div class="linha">${icone('presente')}<span><b>Não perca ${brl(ganho)} de volta neste pedido</b> (${esc(pct)}%${nivel && nivel !== 'Cashback' ? ' · nível ' + esc(nivel) : ''}): entra no seu celular quando a pizza chegar.${r.tem_conta ? ' Você já tem saldo acumulando: crie seu PIN na página do pedido para ver e usar.' : ' Sem cadastro: o cashback fica guardado no seu celular.'}</span></div>
      ${rodape}</div>`;
  } else {
    const uso = fid.saldo ? calcularUso(F, fid.saldo.saldo, base) : null;
    el.innerHTML = `<div class="cb-bloco">
      <div class="linha">${icone('moeda')}<span><b>Você tem cashback neste celular.</b> Quer usar neste pedido? Dá para pagar até ${esc(maxPctPedido(F))}% dos produtos (mínimo ${brl(minResgate(F))} de saldo).</span></div>
      <label class="switch-linha"><span>Usar meu cashback</span><span class="switch"><input type="checkbox" data-cb-usar ${fid.usar ? 'checked' : ''}><i></i></span></label>
      <div data-cb-pin ${fid.usar ? '' : 'hidden'}>
        ${fid.saldo ? `
          <div class="usar-ok"><span>Saldo <b>${brl(fid.saldo.saldo)}</b></span><span>${uso.valor > 0 ? `você usa <b>${brl(uso.valor)}</b>` : uso.abaixoMinimo ? `faltam ${brl(uso.faltam)} para usar` : 'nada a usar'}</span></div>
          ${uso.valor > 0 && uso.valor < Number(fid.saldo.saldo) ? `<div class="rodape">${uso.valor >= uso.teto - 0.001 ? `Máximo de ${esc(maxPctPedido(F))}% dos produtos por pedido; o resto continua no seu saldo.` : ''}</div>` : ''}
          ${uso.abaixoMinimo ? `<div class="rodape">Saldo abaixo do mínimo de ${brl(minResgate(F))}. Continue pedindo: este pedido rende mais cashback.</div>` : ''}`
        : `
          <div class="pin-linha">
            <div class="campo"><label for="ck-pin">PIN do Clube (4 dígitos)</label><input id="ck-pin" name="pin_cashback" class="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="one-time-code" placeholder="••••" value="${esc(fid.pin)}"></div>
            <button type="button" class="btn" data-cb-confirmar>Confirmar</button>
          </div>
          <div class="aviso erro" role="alert" data-cb-erro ${fid.erro ? '' : 'hidden'}>${esc(fid.erro)}</div>
          <div class="rodape"><button type="button" data-esqueci>Esqueci meu PIN</button></div>`}
      </div>
      ${rodape}</div>`;
    const chk = qs('[data-cb-usar]', el);
    chk.addEventListener('change', () => {
      fid.usar = chk.checked; fid.erro = '';
      if (!fid.usar) { fid.valor = 0; }
      else if (fid.saldo) { fid.valor = calcularUso(F, fid.saldo.saldo, base).valor; }
      renderCashback(); recalcular();
      if (fid.usar && !fid.saldo) setTimeout(() => qs('#ck-pin')?.focus({ preventScroll: true }), 50);
    });
    const pin = qs('#ck-pin', el);
    if (pin) {
      ligarCampoPin(pin);
      pin.addEventListener('input', () => { fid.pin = pin.value; });
      pin.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); qs('[data-cb-confirmar]', el)?.click(); } });
      qs('[data-cb-confirmar]', el).addEventListener('click', confirmarPin);
      qs('[data-esqueci]', el).addEventListener('click', () => abrirEsqueciPin(F, CFG.whatsapp, fid.telefone));
    }
  }
  qs('[data-regulamento]', el)?.addEventListener('click', () => abrirRegulamento(F));
  hidratarIcones(painel);
}

async function confirmarPin() {
  const F = cfgFidelidade(CFG);
  const erro = qs('[data-cb-erro]'); const btn = qs('[data-cb-confirmar]');
  if (!/^\d{4}$/.test(fid.pin)) { fid.erro = 'O PIN tem 4 dígitos.'; erro.textContent = fid.erro; erro.hidden = false; return; }
  btn.disabled = true; btn.textContent = 'Conferindo…';
  try {
    const r = await fidelidadeSaldo(fid.telefone, fid.pin);
    if (!r.ok) {
      fid.erro = r.motivo || 'PIN incorreto.'; fid.pin = '';
      renderCashback(); qs('#ck-pin')?.focus({ preventScroll: true });
      return;
    }
    fid.saldo = r; fid.erro = '';
    const uso = calcularUso(F, r.saldo, sub - desconto);
    fid.valor = uso.valor;
    salvarTelefone(fid.telefone);
    renderCashback(); recalcular();
    if (uso.valor > 0) toast(`Cashback aplicado: − ${brl(uso.valor)}`);
  } catch (e) {
    fid.erro = e.message || 'Não foi possível consultar agora.'; renderCashback();
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Confirmar'; } }
}

// ---------------------------------------------------------------
// Confirmar
// ---------------------------------------------------------------
// Pedido duplicado: cada envio leva uma chave (p.chave_envio) guardada no aparelho (ses_envio). Se a internet cai ou a
// resposta demora, o mesmo pedido vai de novo com a MESMA chave: se ele já tinha chegado, o servidor devolve o pedido
// que existe ({repetido: true}) em vez de criar outro. Conteúdo diferente ou pedido concluído = chave nova.
const ENVIO = 'ses_envio';
const LIMITE_ENVIO_MS = 30000;
const VALIDADE_CHAVE_MS = 60 * 60000; // depois disso, o mesmo pedido é um pedido novo
const caixaErro = () => qs('[data-painel-resumo] [data-erro]'); // a do resumo (a 1ª [data-erro] da página é a do endereço, escondida)
// UUID v4 (crypto.randomUUID falta em navegador antigo)
function novaChave() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
}
// o que faz o pedido ser "o mesmo" (sem nome, e-mail e PIN; coordenadas ficam fora porque podem ser recalculadas)
function assinaturaEnvio(pl) {
  const d = pl.endereco || {};
  return JSON.stringify([telefoneNacional(pl.cliente.telefone), pl.tipo_entrega, pl.loja,
    [d.cep, d.rua, d.numero, d.complemento, d.bairro, d.cidade, d.referencia, d.loja_escolhida].map((x) => x || ''),
    pl.itens, pl.agendado_para, pl.observacoes, pl.pagamento, pl.troco_para, pl.cupom, pl.usar_cashback]);
}
function chaveDoEnvio(pl) {
  const assin = assinaturaEnvio(pl); const ant = lerLS(ENVIO, null);
  const idade = Date.now() - Number(ant?.em);
  if (ant?.chave && ant.assin === assin && idade >= 0 && idade < VALIDADE_CHAVE_MS) return ant.chave;
  const chave = novaChave();
  gravarLS(ENVIO, { chave, em: Date.now(), assin });
  return chave;
}
const ehRede = (e) => !!(e?.tempo || e?.rede);
function comLimite(prom, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { const e = new Error('tempo esgotado'); e.tempo = true; rej(e); }, ms);
    prom.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });
}
function mostrarErro(html, { tipo = 'erro', toastTxt = '' } = {}) {
  const erro = caixaErro();
  erro.className = `aviso ${tipo === 'ok' ? 'ok' : 'erro'}`;
  erro.innerHTML = html; erro.hidden = false;
  rolarAte(erro, { block: 'center' });
  // o botão que tinha o foco foi travado no envio: o foco vai para a mensagem (lida pelo leitor de tela)
  erro.tabIndex = -1; try { erro.focus({ preventScroll: true }); } catch {}
  if (toastTxt) toast(toastTxt, tipo === 'ok' ? 'ok' : 'erro', 7000);
}
const linkWhats = (msg) => (CFG?.whatsapp ? ` <a href="${whatsappLink(CFG.whatsapp, msg)}" target="_blank" rel="noopener" style="font-weight:700;text-decoration:underline">Falar no WhatsApp</a>` : '');
const btnsConfirmar = () => [qs('[data-confirmar]'), qs('[data-confirmar-barra]')];
function travarBotoes(txt) { btnsConfirmar().forEach((b) => { b.disabled = true; b.textContent = txt; }); }
function liberarBotoes() { enviando = false; btnsConfirmar().forEach((b) => { b.textContent = 'Confirmar pedido'; }); atualizarBarra(); }

let concluido = false; let envioNoAr = null; // {assin}: envio que ainda não respondeu
function concluir(pedido, payload, e, itens) {
  if (concluido) return; concluido = true;
  localStorage.removeItem(ENVIO);
  track('pedido_ok', { numero: pedido.numero, total: Number(pedido.total ?? total), recuperado: !!pedido.repetido });
  gravarLS(LS.cliente, { nome: payload.cliente.nome, telefone: payload.cliente.telefone, email: payload.cliente.email, pagamento });
  // guarda os itens para o "Pedir de novo" (formato da sacola; revalidado contra o cardápio ao repetir)
  gravarLS(LS.ultimoPedido, {
    id: pedido.id, numero: pedido.numero, em: Date.now(), total: Number(pedido.total ?? total), itens, resumo: resumoItens(itens),
    tipo_entrega: e.tipo, endereco_txt: e.tipo === 'entrega' ? `${e.endereco.rua}, ${e.endereco.numero}` : (e.loja_nome || lojaPorSlug(CFG, e.loja)?.nome || ''), pagamento,
  });
  cart.limpar();
  localStorage.removeItem('ses_checkout');
  location.href = `pedido.html?id=${encodeURIComponent(pedido.id)}&novo=1${pedido.repetido ? '&recuperado=1' : ''}`;
}
form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (enviando || concluido) return;
  const erro = caixaErro(); erro.hidden = true; erro.className = 'aviso erro';
  const f = form.elements; const e = cart.entrega();
  const falhas = []; const invalidos = [];
  ['nome', 'telefone', 'maior18'].forEach((k) => { f[k].removeAttribute('aria-invalid'); f[k].removeAttribute('aria-describedby'); });
  f.troco_para.removeAttribute('aria-invalid'); f.troco_para.setAttribute('aria-describedby', 'ck-troco-ajuda'); qs('[data-troco-erro]').hidden = true;
  if (vazio()) falhas.push('Sua sacola está vazia.');
  if (!e) falhas.push('Escolha entrega ou retirada.');
  if (entrega.pendente()) falhas.push('Você mudou o endereço. Toque em "Ver taxa e continuar" para conferir a taxa antes de confirmar.');
  if (cart.itens().some((i) => indisponiveis.has(i.uid))) falhas.push('Um item da sacola esgotou. Remova para continuar.');
  if (CFG && !CFG.aberta && !sessao.agendado) falhas.push(fechadaHoje() ? 'Pausamos os pedidos para agora. Agende para outro dia.' : `Estamos fechados agora. ${fornoTexto(CFG)}: escolha o horário e a gente assa na hora.`);
  // o horário pode ter passado enquanto a página ficou aberta (ou a loja foi fechada hoje no painel)
  if (CFG && sessao.quando === 'agendar' && sessao.agendado && !agendadoValido()) { montarAgenda(); falhas.push('O horário agendado não está mais disponível. Confira o novo horário.'); }
  if (f.nome.value.trim().length < 2) { falhas.push('Falta seu nome. Como devemos te chamar?'); invalidos.push(f.nome); }
  if (telefoneNacional(f.telefone.value).length < 10) { falhas.push('Confere o celular? Precisa do DDD, ex.: (61) 99999-9999.'); invalidos.push(f.telefone); }
  if (!pagamento) falhas.push('Escolha como você paga.');
  if (pagamento === 'dinheiro') {
    const tr = lerTroco();
    if (tr.erro) { falhas.push(tr.erro); const m = qs('[data-troco-erro]'); m.textContent = tr.erro; m.hidden = false; f.troco_para.setAttribute('aria-invalid', 'true'); f.troco_para.setAttribute('aria-describedby', 'ck-troco-erro ck-troco-ajuda'); invalidos.push(f.troco_para); }
  }
  if (temAlcool() && !f.maior18.checked) { falhas.push('Na sacola tem bebida alcoólica: confirme que você tem 18 anos ou mais.'); invalidos.push(f.maior18); }
  if (fid.usar && !fid.saldo) falhas.push('Confirme o PIN do cashback ou desligue "Usar meu cashback".');
  if (cupomConferindo) falhas.push('Espere um instante: estamos conferindo o cupom.');
  // o que a barra mostra como pendência e não tem mensagem acima (endereço sem conferir, pedido mínimo…)
  const pend = pendencia();
  if (pend && !falhas.length) falhas.push(pend + '.');
  if (falhas.length) {
    erro.id = erro.id || 'ck-erro'; erro.innerHTML = falhas.map(esc).join('<br>'); erro.hidden = false;
    invalidos.forEach((c) => { c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', erro.id); });
    if (invalidos[0]) { rolarAte(invalidos[0], { block: 'center' }); invalidos[0].focus({ preventScroll: true }); }
    else {
      // sem campo para focar: endereço/loja → o bloco "Como você recebe"; o resto → a mensagem
      const alvoEnt = (!e || /endere|loja|taxa/i.test(falhas[0])) ? qs('[data-entrega-inline] [data-form-entrega]:not([hidden]) input[name="rua"]') || qs('[data-entrega-inline] [data-tipo-entrega] .ativo, [data-entrega-inline] [data-tipo-entrega] button') : null;
      rolarAte(alvoEnt || erro, { block: 'center' });
      if (alvoEnt) alvoEnt.focus({ preventScroll: true }); else { erro.tabIndex = -1; erro.focus({ preventScroll: true }); }
    }
    toast(falhas[0], 'erro', 6000); return;
  }

  const usarCashback = !!(fid.usar && fid.saldo && fid.valor > 0);
  const payload = {
    cliente: { nome: f.nome.value.trim(), telefone: mascaraTelefone(f.telefone.value), email: f.email.value.trim() || null },
    tipo_entrega: e.tipo,
    endereco: e.tipo === 'entrega' ? e.endereco : null,
    loja: e.tipo === 'retirada' ? e.loja : null,  // na entrega o servidor escolhe a loja mais próxima
    // horário escolhido é de Brasília, qualquer que seja o fuso do celular
    agendado_para: sessao.quando === 'agendar' && sessao.agendado ? dataDeBrasilia(sessao.agendado).toISOString() : null,
    observacoes: f.observacoes.value.trim() || null,
    pagamento,
    troco_para: pagamento === 'dinheiro' ? lerTroco().valor : null,
    // cupom abaixo do mínimo fica guardado na tela, mas não vai (o servidor recusaria o pedido inteiro)
    cupom: sessao.cupom && !cupomAbaixoMinimo ? sessao.cupom : null,
    itens: cart.paraPedido(),
    // Clube: o servidor valida o PIN, calcula o teto e debita; o valor exato volta em cashback_usado
    usar_cashback: usarCashback,
    pin: usarCashback ? fid.pin : null,
  };
  const assin = assinaturaEnvio(payload);
  // o envio anterior, com outro conteúdo, ainda pode responder: mandar este agora viraria dois pedidos
  if (envioNoAr && envioNoAr.assin !== assin) { toast('Ainda esperando a resposta do envio anterior. Aguarde alguns segundos.', 'erro', 6000); return; }
  payload.chave_envio = chaveDoEnvio(payload);
  enviando = true; atualizarBarra();
  travarBotoes('Enviando pedido…');
  track('confirmar', { tipo: e.tipo, pagamento, itens: payload.itens.length, total, agendado: !!payload.agendado_para, tentativa: payload.chave_envio });
  const itens = cart.itens();
  const enviar = () => {
    const envio = criarPedido(payload); const noAr = { assin }; envioNoAr = noAr;
    const soltar = () => { if (envioNoAr === noAr) envioNoAr = null; };
    envio.then(soltar, soltar); setTimeout(soltar, 90000); // conexão presa: libera depois de 90 s
    // resposta atrasada (depois do limite): se o pedido foi criado, segue para a página dele
    return comLimite(envio, LIMITE_ENVIO_MS).catch((err) => { if (err.tempo) envio.then((p) => { if (vale(p)) concluir(p, payload, e, itens); }).catch(() => {}); throw err; });
  };
  // a chave pode devolver um pedido que já terminou (a loja cancelou, ou já foi entregue): esse não é o pedido de agora
  const vale = (p) => p?.id && !(p.repetido && ['cancelado', 'entregue'].includes(p.status));
  try {
    let pedido;
    try { pedido = await enviar(); } catch (err) {
      if (!ehRede(err)) throw err;
      // sem resposta: manda o mesmo pedido mais uma vez, com a mesma chave
      travarBotoes('Conferindo se o pedido chegou…');
      await new Promise((r) => setTimeout(r, 2500));
      if (concluido) return;
      pedido = await enviar();
    }
    if (vale(pedido)) { concluir(pedido, payload, e, itens); return; }
    if (concluido) return;
    localStorage.removeItem(ENVIO); liberarBotoes();
    mostrarErro(pedido?.id
      ? `<b>O pedido #${esc(pedido.numero)}, igual a este, já foi ${pedido.status === 'cancelado' ? 'cancelado' : 'entregue'}.</b> Para fazer um pedido novo, toque em "Confirmar pedido" de novo.`
      : `<b>Não recebemos a confirmação do pedido.</b> Confira em <a href="pedido.html" style="font-weight:700;text-decoration:underline">Acompanhar pedido</a> antes de enviar de novo.${linkWhats('Olá! Fiz um pedido pelo site e não apareceu a confirmação. Pode conferir se chegou?')}`);
  } catch (err) {
    if (concluido) return;
    const m = err.message || '';
    liberarBotoes(); // ses_envio fica: o próximo toque, com o mesmo pedido, usa a mesma chave
    if (ehRede(err)) {
      mostrarErro(`<b>${err.tempo ? 'A resposta está demorando' : 'A conexão caiu'} e não sabemos se o pedido chegou.</b> Quando a internet voltar, toque em "Confirmar pedido" de novo sem mudar nada: se ele já chegou, abrimos o mesmo pedido, sem duplicar.${linkWhats('Olá! Tentei fazer um pedido pelo site e a internet caiu. Pode conferir se chegou?')}`, { toastTxt: 'Não sabemos se o pedido chegou. Toque em "Confirmar pedido" de novo quando a internet voltar.' });
      return;
    }
    // PIN/saldo do Clube: mensagem no bloco do cashback
    if ((err.pin || /cashback|\bPIN\b/i.test(m)) && fid.usar) {
      fid.saldo = null; fid.valor = 0; fid.pin = ''; fid.erro = m;
      renderCashback(); recalcular();
      rolarAte(qs('[data-painel-cashback]'), { block: 'center' });
      toast(m, 'erro', 6000);
      return;
    }
    // cupom recusado pelo servidor: mensagem no campo do cupom (antes caía no cashback e apagava o PIN)
    if (/cupom/i.test(m)) {
      const msg = qs('[data-cupom-msg]');
      sessao.cupom = null; salvarSessao(); desconto = 0; cupomInfo = null; cupomAbaixoMinimo = false;
      qs('[data-cupom-detalhe]').open = true;
      msg.textContent = `${m} Tire o cupom ou troque por outro e confirme de novo.`; msg.style.color = 'var(--erro)';
      recalcular();
      mostrarErro(`${esc(m)} O pedido pode seguir sem o cupom: é só confirmar de novo.`, { toastTxt: m });
      return;
    }
    let txt;
    if (/já recebemos esse pedido/i.test(m)) {
      mostrarErro(`<b>Esse pedido já chegou até nós há instantes.</b> Não precisa enviar de novo. Confira em <a href="pedido.html" style="font-weight:700;text-decoration:underline">Acompanhar pedido</a>.${linkWhats('Olá! Acabei de fazer um pedido pelo site, pode confirmar se chegou?')}`, { toastTxt: 'Esse pedido já chegou. Não precisa enviar de novo.' });
      return;
    }
    if (err.tecnico) txt = m;
    else if (/aguardando pagamento/i.test(m)) txt = `Você já tem um pedido com Pix aguardando pagamento. Pague esse pedido (${temChavePix(CFG) ? 'a chave está na página dele' : 'a chave vai pelo WhatsApp'}) ou fale com a gente no WhatsApp para liberar um pedido novo.`;
    else if (/muitos pedidos|15 min/i.test(m)) txt = 'Já recebemos vários pedidos deste celular há pouco. Aguarde alguns minutos ou fale com a gente no WhatsApp.';
    else if (/não estamos recebendo/i.test(m)) { txt = 'Pausamos os pedidos para agora. Agende para outro dia.'; if (CFG) { CFG.forcar_fechada = true; CFG.aberta = false; montarAgenda(); } }
    else if (/fechad/i.test(m)) { txt = `Estamos fechados agora. ${fornoTexto(CFG)}: agende e a gente assa na hora.`; if (CFG) { CFG.aberta = false; renderQuando(); } }
    else if (/hor[aá]rio|agendamento|anteced/i.test(m)) { txt = `${m} Escolha outro horário.`; if (CFG && sessao.quando === 'agendar') montarAgenda(); }
    else if (/indispon[ií]vel|esgot/i.test(m)) { txt = `${m} Atualizamos a sacola: remova o item esgotado e confirme de novo.`; conferirSacola(true); }
    else txt = m || 'Não deu para enviar o pedido agora. Tente de novo em alguns segundos. Se continuar, mande pelo WhatsApp que a gente anota.';
    mostrarErro(esc(txt) + linkWhats('Olá! Estou tentando fazer um pedido pelo site.'), { toastTxt: txt });
  }
});

// ---------------------------------------------------------------
// Sacola x cardápio atual: preço novo e item esgotado aparecem antes de confirmar (antes só no envio)
// ---------------------------------------------------------------
function precoAtual(D, i) {
  if (i.tipo === 'pizza') {
    if (!D.tamanhosPorSlug?.[i.tamanho]) return null;
    const ps = (i.sabores || []).map((sl) => { const sb = D.saboresPorSlug[sl]; const v = Number(sb?.precos?.[i.tamanho] || 0); return sb && sb.disponivel && v > 0 ? v : null; });
    if (!ps.length || ps.some((x) => x == null)) return null;
    return Math.max(...ps);
  }
  const p = D.produtosPorSlug[i.slug];
  if (!p || !p.disponivel) return null;
  if ((i.escolhas || []).some((sl) => !D.produtosPorSlug[sl]?.disponivel)) return null;
  return Number(p.preco);
}
async function conferirSacola(forcar = false) {
  let D;
  try { D = await carregarCardapio(forcar); } catch { return; }
  CARDAPIO = D;
  if (CFG && D) { CFG.aberta = D.aberta; CFG.forcar_fechada = !!D.config?.forcar_fechada; }
  const lista = cart.itens(); let mudou = false; const novosPrecos = []; let limitou = false;
  indisponiveis.clear();
  for (const i of lista) {
    const pr = precoAtual(D, i);
    if (pr == null) { indisponiveis.add(i.uid); continue; }
    if (Math.abs(pr - Number(i.preco)) > 0.004) { i.preco = pr; mudou = true; novosPrecos.push(nomeExibir(i.nome)); }
    if (i.quantidade > cart.MAX_QTD) { i.quantidade = cart.MAX_QTD; mudou = true; limitou = true; }
  }
  if (mudou) cart.restaurar(lista); else tudo();
  if (CFG && sessao.quando === 'agendar') montarAgenda();
  if (indisponiveis.size) toast('Um item da sacola esgotou. Remova para continuar.', 'erro', 6000);
  else if (novosPrecos.length) toast(`Preço atualizado: ${novosPrecos.slice(0, 2).join(', ')}${novosPrecos.length > 2 ? ' e outros' : ''}. Confira o total.`, 'ok', 6000);
  else if (limitou) toast(`Máximo de ${cart.MAX_QTD} unidades por item. Ajustamos a sacola.`, 'erro', 6000);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && CFG && !vazio() && !enviando) conferirSacola(true); });

// ---------------------------------------------------------------
// início
// ---------------------------------------------------------------
function tudo() { renderItens(); renderQuando(); renderTotais(); renderCashback(); renderCompleta(); }
let subAntes = cart.subtotal();
cart.onChange(() => {
  // sacola mudou: confere o cupom de novo (o desconto depende do subtotal) e esconde item que saiu
  const agora = cart.subtotal();
  if (agora !== subAntes && sessao.cupom) { cupomConferindo = true; reconferirCupom(); }
  subAntes = agora;
  tudo();
});
window.addEventListener('ses:entrega', () => { renderQuando(); renderTotais(); });
tudo();
carregarCardapio().then((d) => { CARDAPIO = d; atualizarBarra(); }).catch(() => {});
config().then((c) => {
  CFG = c;
  if (!c.aberta && sessao.quando !== 'agendar') { sessao.quando = 'agendar'; salvarSessao(); }
  if (sessao.quando === 'agendar') { detAgendar.open = true; montarAgenda(); }
  renderPagamentos();
  if (cli.pagamento && (c.pagamentos || []).includes(cli.pagamento)) escolherPagamento(cli.pagamento);
  if (sessao.cupom) aplicarCupom(sessao.cupom);
  tudo();
  consultarResumo(); // celular já salvo: consulta o Clube de cara
  if (!vazio()) conferirSacola(true); // cardápio atual (sem cache): preço, esgotado e "loja fechada" de agora
}).catch(() => tudo());
