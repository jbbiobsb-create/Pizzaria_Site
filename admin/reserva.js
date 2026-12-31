// Central de contingência Saipos (aba "Saipos" do painel).
// Os pedidos do site vão sozinhos para o PDV Saipos (edge function saipos-enviar). Quando um pedido não chega
// ou não se sabe se chegou, esta aba mostra a saúde da integração, a lista "Para lançar no PDV" com a comanda
// completa (copiar, imprimir, lancei no PDV, reenviar) e o modo contingência deste aparelho (imprime cada pedido que não entrou).
// Não grava nada novo no banco: usa as mesmas ações do painel (saipos_status='manual' e o reenvio que já existiam).
import { qs, qsa, esc, brl, toast, horaBR, dataHoraBR, mascaraTelefone, FUSO, rotuloPagamento, nomeExibir, soDigitos } from '../js/util.js';
import { icone } from '../js/icons.js';
import { fmtNumero, waLink } from './num.js';

const LS_CONT = 'adm_contingencia';          // {desde: iso, ignorar: [ids]} enquanto o modo contingência está ligado neste aparelho
const LS_IMPRESSOS = 'adm_cont_impressos';   // pedidos que este aparelho já imprimiu (não imprime sozinho de novo ao recarregar)
const SS_FILA = 'adm_cont_fila';             // fila de impressão desta aba (sessionStorage): continua de onde parou ao recarregar
const LS_PAPEL = 'adm_cont_papel';           // '80' (bobina) ou 'a4'
const lerJSON = (k, padrao, onde = localStorage) => { try { return JSON.parse(onde.getItem(k)) ?? padrao; } catch { return padrao; } };

const EVENTO_NOME = { CONFIRMED: 'Aceito no PDV', READY_TO_DELIVER: 'Pronto no PDV', DISPATCHED: 'Saiu no PDV', CONCLUDED: 'Concluído no PDV', CANCELLED: 'Cancelado no PDV' };
const FORMAS = [['pix', 'Pix'], ['cartao_entrega', 'Cartão'], ['dinheiro', 'Dinheiro']];

export function instalarReserva(ctx) {
  const { supabase, minDesde, cancelFalhou, duplicado, erroDeCadastro } = ctx;
  const todos = () => ctx.pedidos() || [];
  const $sec = qs('[data-secao="saipos"]');
  const $dlg = qs('[data-dlg-comanda]');
  const $print = qs('#comanda-print');
  const $faixa = qs('[data-faixa-cont]');
  let cont = lerJSON(LS_CONT, null);
  const impressos = new Set(lerJSON(LS_IMPRESSOS, []));
  let papel = localStorage.getItem(LS_PAPEL) === 'a4' ? 'a4' : '80';
  let eventos = null, eventosErro = null, eventosEm = 0;
  // fila: [{ id, tipo }] · 'auto' (modo contingência), 'todos' (imprimir pendentes) ou 'um' (botão Imprimir)
  const fila = []; let atual = null; let filaRestaurada = false; let ultimaImpressao = null;
  const falhou = new Set();   // o navegador não deixou imprimir: não insiste sozinho, só pelo botão
  let abertos = [];   // ids na janela "pedido novo" (modo contingência), o primeiro é o que está à vista
  let corAnterior = null;

  // ---------------------------------------------------------------- classificação
  const liberado = (p) => ['pago', 'na_entrega'].includes(p.pagamento_status) && p.status !== 'cancelado';
  const tent = (p) => Number(p.saipos_tentativas) || 0;
  const esgotado = (p) => p.saipos_status === 'erro' && tent(p) >= 6;
  const enviandoParado = (p) => p.saipos_status === 'enviando' && minDesde(p.atualizado_em || p.criado_em) > 3;
  // não garantido na Saipos: erro (inclui esgotado) ou "enviando" parado há mais de 3 min
  const paraLancar = (p) => liberado(p) && p.status !== 'entregue' && (p.saipos_status === 'erro' || enviandoParado(p));
  const podeMarcarManual = (p) => liberado(p) && (p.saipos_status === 'erro' || enviandoParado(p));
  // impressão automática: só o que falhou ou nem saiu do site. 'enviando' ainda pode entrar sozinho (parado há 3 min, o banco passa para 'erro')
  const faltaLancar = (p) => liberado(p) && p.status !== 'entregue' && (!p.saipos_status || p.saipos_status === 'erro');
  const dupAberto = (p) => duplicado(p) && !ctx.cancelVistos.has(p.id + ':dup');
  const cancelAberto = (p) => cancelFalhou(p) && !ctx.cancelVistos.has(p.id);
  const daLoja = (p) => ctx.daLojaFiltro(p);
  const porChegada = (a, b) => new Date(a.criado_em) - new Date(b.criado_em);
  const ha = (iso) => { const m = Math.max(0, Math.round(minDesde(iso))); return m < 1 ? 'agora há pouco' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`; };

  function saude() {
    const lista = todos();
    const enviados = lista.filter((p) => p.saipos_status === 'enviado' && p.saipos_enviado_em);
    const ultimo = enviados.sort((a, b) => new Date(b.saipos_enviado_em) - new Date(a.saipos_enviado_em))[0] || null;
    const pend = lista.filter(paraLancar).sort(porChegada);
    const r = {
      ultimo, pend,
      enviando: lista.filter((p) => liberado(p) && p.saipos_status === 'enviando'),
      erro: lista.filter((p) => liberado(p) && p.status !== 'entregue' && p.saipos_status === 'erro' && !esgotado(p)),
      esgotados: lista.filter((p) => liberado(p) && p.status !== 'entregue' && esgotado(p)),
      manual: lista.filter((p) => p.saipos_status === 'manual' && minDesde(p.criado_em) <= 12 * 60),
      dup: lista.filter(dupAberto),
      cancel: lista.filter(cancelAberto),
    };
    const maisAntigo = pend[0] ? new Date(pend[0].pago_em || pend[0].criado_em) : null;
    const semReceber = !!pend.length && (!ultimo || new Date(ultimo.saipos_enviado_em) < maisAntigo);
    const velho = pend.some((p) => minDesde(p.pago_em || p.criado_em) >= 10);
    if (r.esgotados.length || velho || (pend.length >= 2 && semReceber)) {
      r.cor = 'vermelho'; r.titulo = 'Saipos sem receber: use a contingência';
      r.texto = `${plural(pend.length, 'pedido não está garantido', 'pedidos não estão garantidos')} na Saipos. Lance no PDV pela lista abaixo e toque em "Lancei no PDV" em cada um.`;
    } else if (pend.length || r.erro.length) {
      r.cor = 'amarelo'; r.titulo = 'Saipos instável: o sistema está tentando de novo';
      r.texto = `${plural(pend.length, 'pedido ainda não entrou', 'pedidos ainda não entraram')}. O banco tenta de novo sozinho (até 6 vezes). Se a cozinha não pode esperar, lance no PDV.`;
    } else {
      r.cor = 'verde'; r.titulo = 'Saipos recebendo normalmente';
      r.texto = r.enviando.length ? `${plural(r.enviando.length, 'pedido sendo enviado', 'pedidos sendo enviados')} agora.` : 'Nenhum pedido esperando para entrar no PDV.';
    }
    const lojasAfetadas = [...new Set(pend.map((p) => p.lojas?.nome).filter(Boolean))];
    if (lojasAfetadas.length && r.cor !== 'verde') r.texto += ` Lojas: ${lojasAfetadas.join(', ')}.`;
    return r;
  }
  // regiões aria-live: só troca o conteúdo quando muda (senão o leitor de tela repete tudo a cada 30 s)
  const trocar = (el, html) => { if (el && el._html !== html) { el._html = html; el.innerHTML = html; } };
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  // ---------------------------------------------------------------- dados da comanda
  function agendadoTxt(iso) {
    const d = new Date(iso);
    const chave = (x) => new Date(x).toLocaleDateString('en-CA', { timeZone: FUSO });
    const dif = Math.round((new Date(chave(d) + 'T12:00:00Z') - new Date(chave(Date.now()) + 'T12:00:00Z')) / 86400000);
    const rel = dif === 0 ? 'hoje' : dif === 1 ? 'amanhã' : dif === -1 ? 'ontem' : '';
    const dia = d.toLocaleDateString('pt-BR', { timeZone: FUSO, weekday: 'long', day: '2-digit', month: '2-digit' });
    return `${rel ? rel + ', ' : ''}${dia} às ${horaBR(iso)}`;
  }
  function itemInfo(i) {
    const d = i.detalhes || {};
    const nome = (x) => (typeof x === 'string' ? x : x?.nome || x?.slug || '');
    const sabores = (d.sabores || []).map(nome).filter(Boolean);
    const pizza = i.tipo === 'pizza' || !!d.tamanho || sabores.length > 0;
    // "Pizza Grande (8 fatias) — A / B": o tamanho fica no título e os sabores vão numa linha própria
    let titulo = String(i.nome || '');
    if (pizza && sabores.length) titulo = titulo.split(/\s+[—–]\s+/)[0] || `Pizza ${d.tamanho_nome || ''}`.trim();
    const qtd = Number(i.quantidade) || 1;
    const unit = Number(i.preco_unitario ?? (Number(i.subtotal) / qtd));
    return {
      qtd, titulo: nomeExibir(titulo), sabores,
      saboresTxt: sabores.length > 1 ? `${sabores.length === 2 ? 'MEIO A MEIO' : sabores.length + ' SABORES'}: ${sabores.map((s) => `1/${sabores.length} ${nomeExibir(s)}`).join(' + ')}` : sabores.length ? `Sabor: ${nomeExibir(sabores[0])}` : '',
      escolhas: (d.escolhas || []).map(nome).filter(Boolean).map(nomeExibir),
      obs: d.observacao || '', unit: Number.isFinite(unit) ? unit : 0, sub: Number(i.subtotal ?? unit * qtd) || 0,
    };
  }
  function enderecoInfo(p) {
    const e = p.endereco || {};
    const l1 = [e.rua, e.numero].filter(Boolean).join(', ');
    const l2 = [e.bairro, [e.cidade, e.uf].filter(Boolean).join('/')].filter(Boolean).join(', ');
    const lat = Number(e.lat), lng = Number(e.lng);
    const q = Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? `${lat},${lng}` : [l1, e.bairro, e.cidade, e.uf, e.cep].filter(Boolean).join(', ');
    return {
      l1, compl: e.complemento || '', l2, cep: e.cep || '', ref: e.referencia || '',
      dist: Number(e.distancia_km) > 0 ? `${fmtNumero(Number(e.distancia_km), 1)} km${e.aprox ? ' (aproximado)' : ''}` : '',
      mapa: q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : '',
    };
  }
  function pagamentoInfo(p) {
    const forma = rotuloPagamento(p.pagamento, p.tipo_entrega);
    let st;
    if (p.pagamento_status === 'estornado') st = 'ESTORNADO';
    else if (p.pagamento === 'pix') st = p.pagamento_status === 'pago' ? 'Pix PAGO (já confirmado)' : 'Pix PENDENTE: não prepare antes de confirmar';
    else st = p.tipo_entrega === 'entrega' ? 'Cobrar na entrega' : 'Cobrar na retirada';
    let troco = '';
    if (p.pagamento === 'dinheiro') {
      const nota = Number(p.troco_para), total = Number(p.total);
      troco = nota > total ? `Troco para ${brl(nota)} (nota do cliente): levar ${brl(nota - total)} de troco` : nota > 0 && nota < total ? `ATENÇÃO, troco a combinar: o cliente disse que paga com ${brl(nota)}, mas o total é ${brl(total)}` : nota > 0 ? `Cliente paga ${brl(nota)}: sem troco` : 'Sem troco (valor exato)';
    }
    return { forma, st, troco, pendente: p.pagamento === 'pix' && p.pagamento_status === 'pendente' };
  }
  function saiposInfo(p) {
    const s = p.saipos_status;
    if (s === 'enviado') return { cls: 'ok', txt: `JÁ ESTÁ NA SAIPOS${p.saipos_sale_number ? ' (nº ' + p.saipos_sale_number + ')' : ''}: não lance de novo` };
    if (s === 'manual') return { cls: 'ok', txt: 'Lançado à mão no PDV' };
    if (s === 'erro' && esgotado(p)) return { cls: 'erro', txt: `NÃO ENTROU NA SAIPOS (${tent(p)} tentativas)${p.saipos_erro ? ': ' + p.saipos_erro : ''}` };
    if (s === 'erro') return { cls: 'erro', txt: `Saipos recusou (${tent(p)} de 6)${p.saipos_erro ? ': ' + p.saipos_erro : ''}${erroDeCadastro(p) ? ' · erro de cadastro: tentar de novo não resolve' : ''}` };
    if (s === 'enviando') return { cls: enviandoParado(p) ? 'erro' : 'alerta', txt: enviandoParado(p) ? `Sem resposta da Saipos ${ha(p.atualizado_em || p.criado_em)}: confira no PDV antes de lançar` : 'Enviando à Saipos agora: confira no PDV antes de lançar' };
    if (!s && p.pagamento === 'pix' && p.pagamento_status === 'pendente') return { cls: 'alerta', txt: 'Ainda não foi à Saipos: aguardando o Pix' };
    return { cls: '', txt: 'Ainda não foi à Saipos' };
  }

  // texto limpo para colar no PDV ou mandar no WhatsApp (sem HTML, sem travessão)
  function comandaTexto(p) {
    const e = enderecoInfo(p), pg = pagamentoInfo(p), L = [];
    L.push(`PEDIDO #${p.numero}${p.lojas?.nome ? ' · Loja ' + p.lojas.nome : ''}`);
    L.push(`${p.tipo_entrega === 'entrega' ? 'ENTREGA' : 'RETIRADA NA LOJA'} · chegou ${dataHoraBR(p.criado_em)}`);
    if (p.agendado_para) L.push(`AGENDADO: ${agendadoTxt(p.agendado_para)}`);
    L.push('', `Cliente: ${p.cliente_nome || ''}`, `Telefone: ${mascaraTelefone(p.cliente_telefone)}`);
    if (p.tipo_entrega === 'entrega') {
      L.push(`Endereço: ${e.l1}${e.compl ? ', ' + e.compl : ''}`);
      if (e.l2 || e.cep) L.push(`${e.l2}${e.cep ? ' · CEP ' + e.cep : ''}`);
      if (e.ref) L.push(`Referência: ${e.ref}`);
      if (e.dist) L.push(`Distância: ${e.dist}`);
      if (e.mapa) L.push(`Mapa: ${e.mapa}`);
    }
    L.push('', 'ITENS');
    for (const i of (p.pedido_itens || []).map(itemInfo)) {
      L.push(`${i.qtd}x ${i.titulo}  ${brl(i.sub)}${i.qtd > 1 ? ` (${brl(i.unit)} cada)` : ''}`);
      if (i.saboresTxt) L.push(`   ${i.saboresTxt}`);
      if (i.escolhas.length) L.push(`   Escolhas: ${i.escolhas.join(', ')}`);
      if (i.obs) L.push(`   OBS: ${i.obs}`);
    }
    L.push('', `Subtotal: ${brl(p.subtotal)}`);
    if (Number(p.desconto)) L.push(`Desconto${p.cupom_codigo ? ' (cupom ' + p.cupom_codigo + ')' : ''}: -${brl(p.desconto)}`);
    if (Number(p.cashback_usado)) L.push(`Cashback usado: -${brl(p.cashback_usado)}`);
    if (p.tipo_entrega === 'entrega' || Number(p.taxa_entrega)) L.push(`Taxa de entrega: ${brl(p.taxa_entrega)}${p.taxa_a_confirmar ? ' (a confirmar)' : ''}`);
    L.push(`TOTAL: ${brl(p.total)}`, '', `Pagamento: ${pg.forma} · ${pg.st}`);
    if (pg.troco) L.push(pg.troco);
    if (p.observacoes) L.push('', `OBS DO PEDIDO: ${p.observacoes}`);
    return L.join('\n').replace(/[—–]/g, '-').replace(/\u00a0/g, ' ');
  }

  // comanda em HTML: na tela (com links e botões) ou para imprimir (só o essencial, preto no branco)
  function comandaHTML(p, { impressao = false } = {}) {
    const e = enderecoInfo(p), pg = pagamentoInfo(p), sp = saiposInfo(p);
    const itens = (p.pedido_itens || []).map(itemInfo);
    const wa = waLink(p.cliente_telefone, `Olá ${p.cliente_nome || ''}! Aqui é da Sesconetto's. Sobre seu pedido #${p.numero}: `);
    const tel = soDigitos(p.cliente_telefone);
    return `<article class="comanda${impressao ? ' comanda-print' : ''}" data-comanda="${esc(p.id)}" aria-labelledby="cmd-t-${esc(p.id)}">
      <header class="cmd-cab">
        <h3 id="cmd-t-${esc(p.id)}" class="cmd-num">#${esc(p.numero)}</h3>
        <div class="cmd-cab-info"><b>${p.lojas?.nome ? 'Loja ' + esc(p.lojas.nome) : 'Loja não informada'}</b>
          <span>${p.tipo_entrega === 'entrega' ? 'ENTREGA' : 'RETIRADA NA LOJA'} · chegou ${esc(dataHoraBR(p.criado_em))}${impressao ? '' : ` (${esc(ha(p.criado_em))})`}</span></div>
      </header>
      <p class="cmd-saipos ${sp.cls}">${impressao ? '' : icone(sp.cls === 'ok' ? 'check-circulo' : 'alerta')}<span>${esc(sp.txt)}</span></p>
      ${p.agendado_para ? `<p class="cmd-destaque">${impressao ? '' : icone('calendario')}<span>AGENDADO: ${esc(agendadoTxt(p.agendado_para))}</span></p>` : ''}
      ${p.status === 'cancelado' ? '<p class="cmd-destaque">PEDIDO CANCELADO: não preparar</p>' : ''}
      <div class="cmd-grade">
        <div class="cmd-bloco"><span class="cmd-rot">Cliente</span><b>${esc(p.cliente_nome || '')}</b>
          <span>${impressao || !tel ? esc(mascaraTelefone(p.cliente_telefone)) : `<a href="tel:+55${esc(tel)}">${esc(mascaraTelefone(p.cliente_telefone))}</a>`}</span>
          ${impressao ? '' : `<a class="btn btn-sm btn-wa" target="_blank" rel="noopener noreferrer" href="${esc(wa)}">${icone('wa')} WhatsApp</a>`}</div>
        <div class="cmd-bloco"><span class="cmd-rot">${p.tipo_entrega === 'entrega' ? 'Endereço de entrega' : 'Retirada'}</span>
          ${p.tipo_entrega === 'entrega' ? `<b>${esc(e.l1)}</b>${e.compl ? `<span>Complemento: ${esc(e.compl)}</span>` : ''}<span>${esc(e.l2)}${e.cep ? ' · CEP ' + esc(e.cep) : ''}</span>${e.ref ? `<span><b>Referência:</b> ${esc(e.ref)}</span>` : ''}${e.dist ? `<span class="cmd-sec">${esc(e.dist)}</span>` : ''}
            ${!impressao && e.mapa ? `<a class="btn btn-sm btn-outline" target="_blank" rel="noopener noreferrer" href="${esc(e.mapa)}">${icone('pin')} Abrir no Google Maps</a>` : ''}`
            : `<b>Cliente vem buscar${p.lojas?.nome ? ' na loja ' + esc(p.lojas.nome) : ''}</b>`}</div>
      </div>
      <table class="cmd-itens"><caption class="sr-only">Itens do pedido #${esc(p.numero)}</caption>
        <thead><tr><th scope="col">Qtd</th><th scope="col">Item</th><th scope="col" class="num">Valor</th></tr></thead>
        <tbody>${itens.map((i) => `<tr><td class="cmd-qtd">${esc(i.qtd)}x</td><td><b>${esc(i.titulo)}</b>${i.saboresTxt ? `<span class="cmd-sabores">${esc(i.saboresTxt)}</span>` : ''}${i.escolhas.length ? `<span>Escolhas: ${esc(i.escolhas.join(', '))}</span>` : ''}${i.obs ? `<span class="cmd-obs">OBS: ${esc(i.obs)}</span>` : ''}</td><td class="num">${brl(i.sub)}${i.qtd > 1 ? `<small>${brl(i.unit)} cada</small>` : ''}</td></tr>`).join('') || '<tr><td colspan="3">sem itens</td></tr>'}</tbody>
      </table>
      <dl class="cmd-totais">
        <div><dt>Subtotal</dt><dd>${brl(p.subtotal)}</dd></div>
        ${Number(p.desconto) ? `<div><dt>Desconto${p.cupom_codigo ? ' (cupom ' + esc(p.cupom_codigo) + ')' : ''}</dt><dd>-${brl(p.desconto)}</dd></div>` : ''}
        ${Number(p.cashback_usado) ? `<div><dt>Cashback usado</dt><dd>-${brl(p.cashback_usado)}</dd></div>` : ''}
        ${p.tipo_entrega === 'entrega' || Number(p.taxa_entrega) ? `<div><dt>Taxa de entrega${p.taxa_a_confirmar ? ' (a confirmar)' : ''}</dt><dd>${brl(p.taxa_entrega)}</dd></div>` : ''}
        <div class="cmd-total"><dt>TOTAL</dt><dd>${brl(p.total)}</dd></div>
      </dl>
      <div class="cmd-pag${pg.pendente ? ' pendente' : ''}"><span class="cmd-rot">Pagamento</span><b>${esc(pg.forma)}</b><span>${esc(pg.st)}</span>${pg.troco ? `<b class="cmd-troco">${esc(pg.troco)}</b>` : ''}</div>
      ${p.observacoes ? `<p class="cmd-destaque">OBS DO PEDIDO: ${esc(p.observacoes)}</p>` : ''}
      ${impressao ? `<p class="cmd-rodape">Comanda de contingência · impressa ${esc(dataHoraBR(new Date().toISOString()))}</p>` : acoesHTML(p)}
    </article>`;
  }
  function acoesHTML(p) {
    const manual = podeMarcarManual(p);
    const reenviar = liberado(p) && ['erro', 'enviando'].includes(p.saipos_status) && !erroDeCadastro(p);
    return `<div class="cmd-acoes">
      <button type="button" class="btn btn-sm btn-outline" data-cmd-copiar="${esc(p.id)}">${icone('nota')} Copiar texto</button>
      <button type="button" class="btn btn-sm btn-outline" data-cmd-imprimir="${esc(p.id)}">${icone('impressora')} Imprimir</button>
      ${reenviar ? ctx.btnReenviar(p, 'btn btn-sm btn-outline') : ''}
      ${manual ? `<button type="button" class="btn btn-sm cmd-lancei" data-manual="${esc(p.id)}">${icone('check')} Lancei no PDV</button>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- aba
  function renderSemaforo(r) {
    const box = qs('[data-semaforo]', $sec);
    const ultimo = r.ultimo ? `Último pedido que entrou na Saipos: <b>#${esc(r.ultimo.numero)}</b>${r.ultimo.lojas?.nome ? ' (' + esc(r.ultimo.lojas.nome) + ')' : ''} às ${esc(horaBR(r.ultimo.saipos_enviado_em))}, ${esc(ha(r.ultimo.saipos_enviado_em))}.` : 'Nenhum pedido entrou na Saipos desde ontem.';
    box.className = `semaforo ${r.cor}`;
    trocar(box, `<span class="luzes" aria-hidden="true"><i class="l-vermelho"></i><i class="l-amarelo"></i><i class="l-verde"></i></span>
      <div><b class="sem-titulo">${esc(r.titulo)}</b><p>${esc(r.texto)}</p><p class="small">${ultimo}</p></div>`);
  }
  function renderNumeros(r) {
    const n = (v, rot, cls = '', dica = '') => `<li class="${v ? cls : ''}"><b>${v}</b><span>${rot}</span>${dica ? `<small>${dica}</small>` : ''}</li>`;
    qs('[data-cont-numeros]', $sec).innerHTML = `<ul class="cont-numeros" aria-label="Situação dos pedidos na Saipos">
      ${n(r.enviando.length, 'enviando', 'alerta', r.enviando.filter(enviandoParado).length ? `${r.enviando.filter(enviandoParado).length} parado(s) há mais de 3 min` : '')}
      ${n(r.erro.length, 'com erro, tentando de novo', 'alerta')}
      ${n(r.esgotados.length, 'esgotados (6 tentativas)', 'erro')}
      ${n(r.manual.length, 'lançados à mão (12 h)')}
      ${n(r.dup.length, 'em dobro na Saipos', 'erro')}
      ${n(r.cancel.length, 'cancelamentos que não chegaram', 'erro')}
    </ul>
    ${r.dup.length || r.cancel.length ? `<div class="cont-avisos">${[...r.dup.map((p) => `<p class="aviso erro aviso-ic">${icone('alerta')}<span><b>#${esc(p.numero)} em dobro na Saipos.</b> ${esc(p.saipos_erro || '')}</span><button type="button" class="btn btn-sm btn-outline" data-dup-ok="${esc(p.id)}">Já cancelei um dos dois</button></p>`),
      ...r.cancel.map((p) => `<p class="aviso erro aviso-ic">${icone('alerta')}<span><b>#${esc(p.numero)} cancelado no site, mas o cancelamento não chegou à Saipos.</b> Cancele no PDV.</span><button type="button" class="btn btn-sm btn-outline" data-cancel-pdv="${esc(p.id)}">Já cancelei no PDV</button></p>`)].join('')}</div>` : ''}`;
  }
  function renderLista(r) {
    const lista = r.pend.filter(daLoja);
    const fora = r.pend.length - lista.length;
    qs('[data-cont-qtd]', $sec).textContent = lista.length ? `(${lista.length})` : '';
    qs('[data-cont-imprimir-todos]', $sec).hidden = !lista.length;
    const alvo = qs('[data-cont-lista]', $sec);
    const foco = document.activeElement && alvo.contains(document.activeElement) ? seletorFoco(document.activeElement) : null;
    alvo.innerHTML = lista.length ? lista.map((p) => comandaHTML(p)).join('')
      : `<p class="cont-vazio">${icone('check-circulo')}<span>Nenhum pedido para lançar à mão${qs('[data-filtro-loja]')?.value ? ' nesta loja' : ''}. Todos os pedidos pagos estão na Saipos ou já foram lançados.</span></p>`;
    if (fora) alvo.insertAdjacentHTML('beforeend', `<p class="small muted">${plural(fora, 'pedido de outra loja não aparece', 'pedidos de outras lojas não aparecem')} por causa do filtro de loja.</p>`);
    restaurarFoco(alvo, foco);
  }
  function renderHistorico() {
    const lista = todos().filter((p) => ['manual', 'enviado'].includes(p.saipos_status) && minDesde(p.criado_em) <= 12 * 60 && daLoja(p)).sort(porChegada);
    const validos = lista.filter((p) => p.status !== 'cancelado');
    const soma = (arr) => arr.reduce((s, p) => s + (Number(p.total) || 0), 0);
    const linhas = FORMAS.map(([k, rot]) => {
      const f = validos.filter((p) => p.pagamento === k);
      return { rot, saipos: soma(f.filter((p) => p.saipos_status === 'enviado')), manual: soma(f.filter((p) => p.saipos_status === 'manual')), total: soma(f), n: f.length };
    });
    qs('[data-cont-hist-resumo]', $sec).textContent = `${plural(validos.length, 'pedido', 'pedidos')} · ${brl(soma(validos))}`;
    qs('[data-cont-hist-corpo]', $sec).innerHTML = `
      <div class="tabela"><table class="cont-soma"><caption class="sr-only">Soma por forma de pagamento</caption><thead><tr><th scope="col">Forma</th><th scope="col">Pedidos</th><th scope="col" class="num">Entraram na Saipos</th><th scope="col" class="num">Lançados à mão</th><th scope="col" class="num">Total</th></tr></thead>
      <tbody>${linhas.map((l) => `<tr><th scope="row">${esc(l.rot)}</th><td>${l.n}</td><td class="num">${brl(l.saipos)}</td><td class="num">${brl(l.manual)}</td><td class="num"><b>${brl(l.total)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${validos.length}</td><td class="num">${brl(soma(validos.filter((p) => p.saipos_status === 'enviado')))}</td><td class="num">${brl(soma(validos.filter((p) => p.saipos_status === 'manual')))}</td><td class="num"><b>${brl(soma(validos))}</b></td></tr></tfoot></table></div>
      <p class="small muted">Pedidos cancelados ficam fora da soma. Pix: confira também o extrato do banco.</p>
      <div class="tabela" style="margin-top:10px"><table><caption class="sr-only">Pedidos das últimas 12 horas</caption><thead><tr><th scope="col">Pedido</th><th scope="col">Hora</th><th scope="col">Loja</th><th scope="col">Cliente</th><th scope="col">Pagamento</th><th scope="col" class="num">Total</th><th scope="col">PDV</th></tr></thead>
      <tbody>${lista.map((p) => `<tr${p.status === 'cancelado' ? ' class="cancelado"' : ''}><td><b>#${esc(p.numero)}</b></td><td>${esc(horaBR(p.criado_em))}</td><td>${esc(p.lojas?.nome || '')}</td><td>${esc(p.cliente_nome || '')}</td><td>${esc(rotuloPagamento(p.pagamento, p.tipo_entrega))}${p.pagamento === 'pix' ? (p.pagamento_status === 'pago' ? ' (pago)' : ' (pendente)') : ''}</td><td class="num">${brl(p.total)}</td><td>${p.status === 'cancelado' ? '<span class="tag">cancelado</span>' : p.saipos_status === 'manual' ? '<span class="tag manual">à mão</span>' : `<span class="tag ok">Saipos${p.saipos_sale_number ? ' nº ' + esc(p.saipos_sale_number) : ''}</span>`}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhum pedido nas últimas 12 horas.</td></tr>'}</tbody></table></div>`;
  }
  function renderEventos() {
    const box = qs('[data-cont-eventos]', $sec);
    if (eventosErro) { box.innerHTML = `<p class="small muted">Não foi possível ler os avisos da Saipos: ${esc(eventosErro)}</p>`; return; }
    if (!eventos) { box.innerHTML = '<p class="small muted">Carregando…</p>'; return; }
    const num = (id) => todos().find((p) => p.id === id)?.numero;
    qs('[data-cont-ev-ultimo]', $sec).textContent = eventos[0] ? `último ${ha(eventos[0].recebido_em)}` : 'nenhum';
    box.innerHTML = eventos.length ? `<ol class="cont-eventos">${eventos.map((e) => {
      const ruim = /^(recusado|erro|pedido não encontrado)/i.test(e.resultado || '');
      return `<li class="${ruim ? 'ruim' : ''}"><time datetime="${esc(e.recebido_em)}">${esc(dataHoraBR(e.recebido_em))}</time><b>${esc(EVENTO_NOME[e.evento] || e.evento || 'evento sem nome')}</b><span>${e.pedido_id ? (num(e.pedido_id) ? '#' + esc(num(e.pedido_id)) : 'pedido ' + esc(String(e.pedido_id).slice(0, 8))) : 'sem pedido do site'}</span><span class="muted">${esc(e.resultado || '')}</span></li>`;
    }).join('')}</ol>` : '<p class="small muted">Nenhum aviso recebido da Saipos nos últimos 90 dias. Os avisos chegam quando a loja aceita, despacha ou cancela no PDV.</p>';
  }
  async function carregarEventos(forcar = false) {
    if (!forcar && Date.now() - eventosEm < 20000) return;
    eventosEm = Date.now();
    const { data, error } = await supabase.from('saipos_eventos').select('id, recebido_em, evento, pedido_id, resultado').order('recebido_em', { ascending: false }).limit(15);
    eventosErro = error ? error.message : null; if (!error) eventos = data || [];
    renderEventos();
  }
  function renderModo() {
    const b = qs('[data-cont-alternar]', $sec);
    b.setAttribute('aria-pressed', cont ? 'true' : 'false');
    b.innerHTML = cont ? `${icone('pausa')} Desligar modo contingência` : `${icone('impressora')} Ligar modo contingência`;
    b.classList.toggle('ligado', !!cont);
    trocar(qs('[data-cont-modo-txt]', $sec), cont
      ? `<b>Ligado neste aparelho desde ${esc(horaBR(cont.desde))}.</b> Cada pedido${qs('[data-filtro-loja]')?.value ? ' desta loja' : ''} que não entrar na Saipos toca, abre e imprime sozinho, um por vez.${ultimaImpressao ? ` Última comanda enviada à impressora: #${esc(ultimaImpressao)}.` : ''}`
      : 'Desligado. Ligue quando a Saipos estiver fora: cada pedido que não entrar na Saipos toca, abre a comanda e imprime sozinho.');
    qsa('[name="cont-papel"]', $sec).forEach((r) => (r.checked = r.value === papel));
    $faixa.hidden = !cont;
    if (cont) qs('[data-faixa-cont-txt]', $faixa).textContent = `Modo deste aparelho, ligado às ${horaBR(cont.desde)}.${fila.length || atual ? ` Imprimindo: ${fila.length + (atual ? 1 : 0)} na fila.` : ''}`;
    document.body.classList.toggle('em-contingencia', !!cont);
  }
  function renderAba() {
    if (!$sec) return;
    const r = saude();
    renderSemaforo(r); renderNumeros(r); renderLista(r); renderHistorico(); renderModo();
    if (eventos || eventosErro) renderEventos();
    const loja = qs('[data-cont-loja]', $sec); const orig = qs('[data-filtro-loja]');
    if (orig && loja && loja.options.length !== orig.options.length) loja.innerHTML = orig.innerHTML;
    if (orig && loja) loja.value = orig.value;
  }
  function badge() {
    const r = saude();
    const n = r.pend.filter(daLoja).length + r.dup.filter(daLoja).length + r.cancel.filter(daLoja).length;
    const b = qs('[data-badge-saipos]'); if (b) b.textContent = n || '';
    const aba = qs('[data-aba="saipos"]');
    if (aba) { aba.dataset.sem = r.cor; aba.setAttribute('aria-label', `Saipos: ${r.titulo}${n ? `, ${plural(n, 'pedido precisa', 'pedidos precisam')} de ação` : ''}`); }
    // mudou para vermelho: avisa uma vez (som e mensagem), qualquer que seja a aba aberta
    if (r.cor === 'vermelho' && corAnterior && corAnterior !== 'vermelho') { ctx.tocar(); toast('Saipos sem receber pedidos: abra a aba Saipos e lance no PDV', 'erro', 9000); }
    corAnterior = r.cor;
    return r;
  }

  // ---------------------------------------------------------------- foco: a lista é refeita a cada mudança no banco
  function seletorFoco(el) {
    for (const a of ['data-cmd-copiar', 'data-cmd-imprimir', 'data-reenviar', 'data-manual']) if (el.hasAttribute(a)) return `[${a}="${CSS.escape(el.getAttribute(a))}"]`;
    const c = el.closest('[data-comanda]'); return c ? `[data-comanda="${CSS.escape(c.dataset.comanda)}"]` : null;
  }
  function restaurarFoco(raiz, sel) {
    if (!sel) return;
    const el = qs(sel, raiz);
    if (el) { if (el.matches('article')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
    else qs('[data-cont-titulo-lista]', $sec)?.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- copiar e imprimir
  async function copiar(p) {
    const txt = comandaTexto(p);
    let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; } catch {
      const t = document.createElement('textarea'); t.value = txt; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch {} t.remove();
    }
    toast(ok ? `Pedido #${p.numero} copiado. Cole no PDV ou no WhatsApp.` : 'Não foi possível copiar. Selecione o texto da comanda e copie à mão.', ok ? 'ok' : 'erro', 4000);
  }
  function estiloPagina() {
    let s = qs('#estilo-pagina-comanda');
    if (!s) { s = document.createElement('style'); s.id = 'estilo-pagina-comanda'; document.head.appendChild(s); }
    s.textContent = papel === 'a4' ? '@media print { @page { size: A4 portrait; margin: 12mm; } }' : '@media print { @page { margin: 3mm; } }';
  }
  function imprimirAgora(p) {
    return new Promise((fim) => {
      $print.innerHTML = comandaHTML(p, { impressao: true });
      $print.dataset.papel = papel;
      estiloPagina();
      document.body.classList.add('print-reserva');
      let feito = false, ok = true;
      const acabar = () => { if (feito) return; feito = true; window.removeEventListener('afterprint', acabar); document.body.classList.remove('print-reserva'); fim(ok); };
      window.addEventListener('afterprint', acabar);
      // print() é síncrono no Chrome e no Safari de mesa; no iPad volta antes de imprimir (o afterprint chega depois)
      try { window.print(); } catch { ok = false; acabar(); return; /* a comanda continua na tela */ }
      setTimeout(acabar, 2500);
    });
  }
  const salvarFila = () => sessionStorage.setItem(SS_FILA, JSON.stringify(atual ? [atual, ...fila] : fila));
  function enfileirar(id, tipo) {
    if (atual?.id === id) return;
    const ja = fila.find((x) => x.id === id);
    if (ja) { if (tipo === 'um') ja.tipo = tipo; } else fila.push({ id, tipo });
    salvarFila(); renderModo(); processarFila();
  }
  // recarregou a página no meio da fila: continua com o que faltava
  function restaurarFila() {
    if (filaRestaurada) return; filaRestaurada = true;
    for (const x of lerJSON(SS_FILA, [], sessionStorage)) if (x?.id && (x.tipo !== 'auto' || cont)) enfileirar(x.id, x.tipo);
  }
  // na vez dele o pedido pode já ter entrado na Saipos, sido lançado ou impresso em outra aba deste aparelho
  function aindaImprime(p, tipo) {
    if (!p) return false;
    if (tipo === 'um') return true;
    if (tipo === 'todos') return paraLancar(p);
    lerJSON(LS_IMPRESSOS, []).forEach((id) => impressos.add(id));
    return !!cont && faltaLancar(p) && !impressos.has(p.id);
  }
  // uma aba por vez: duas abas do painel no mesmo aparelho não imprimem o mesmo pedido
  const umaAbaPorVez = (fn) => (navigator.locks ? navigator.locks.request('adm-cont-imprimir', fn) : fn());
  async function processarFila() {
    if (atual || !fila.length) return;
    atual = fila.shift(); renderModo();
    const { id, tipo } = atual;
    try {
      await umaAbaPorVez(async () => {
        const p = todos().find((x) => x.id === id); if (!aindaImprime(p, tipo)) return;
        if (await imprimirAgora(p)) {
          marcarImpresso(id); falhou.delete(id); ultimaImpressao = p.numero;   // só depois de imprimir
          if (tipo !== 'um') toast(`Comanda do pedido #${p.numero} enviada à impressora. Confira se saiu e lance no PDV.`, 'ok', 6000);
        } else { falhou.add(id); toast(`Não foi possível imprimir o pedido #${p.numero}. Abra a comanda e toque em Imprimir.`, 'erro', 9000); }
      });
    } finally { atual = null; salvarFila(); renderModo(); setTimeout(processarFila, 300); }
  }

  // ---------------------------------------------------------------- janela do pedido novo (modo contingência)
  function renderDialogo() {
    const id = abertos[0]; const p = todos().find((x) => x.id === id);
    if (!p) { abertos.shift(); if (abertos.length) renderDialogo(); else if ($dlg.open) $dlg.close(); return; }
    const foco = document.activeElement && $dlg.contains(document.activeElement) ? seletorFoco(document.activeElement) : null;
    qs('[data-dlg-comanda-corpo]', $dlg).innerHTML = `
      <div class="dlg-cmd-topo"><h2 id="dlg-comanda-t" tabindex="-1">${cont && faltaLancar(p) ? 'Pedido novo: lance no PDV' : 'Comanda para o PDV'}</h2>
        <button type="button" class="btn btn-sm btn-ghost" data-dlg-fechar aria-label="Fechar">${icone('x')}</button></div>
      ${abertos.length > 1 ? `<p class="small muted">Mais ${plural(abertos.length - 1, 'pedido esperando', 'pedidos esperando')} nesta janela.</p>` : ''}
      ${comandaHTML(p)}
      <div class="dlg-botoes">${abertos.length > 1 ? `<button type="button" class="btn btn-lg" data-dlg-proximo>Próximo pedido (${abertos.length - 1})</button>` : ''}<button type="button" class="btn btn-lg btn-outline" data-dlg-fechar>Fechar</button></div>`;
    if (foco) restaurarFoco($dlg, foco);
  }
  function abrirComanda(id, { auto = false } = {}) {
    if (auto) { if (!abertos.includes(id)) abertos.push(id); } else abertos = [id, ...abertos.filter((x) => x !== id)];
    renderDialogo();
    if (!$dlg.open) { $dlg.showModal(); qs('#dlg-comanda-t', $dlg)?.focus(); }
  }
  function fecharAtual() {
    const id = abertos.shift(); if (id) ctx.marcarVisto(id);
    if (abertos.length) { renderDialogo(); qs('#dlg-comanda-t', $dlg)?.focus(); } else $dlg.close();
  }
  $dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); fecharAtual(); });

  // ---------------------------------------------------------------- modo contingência
  function marcarImpresso(id) {
    lerJSON(LS_IMPRESSOS, []).forEach((x) => impressos.add(x)); impressos.delete(id); impressos.add(id);   // junta com o que outra aba marcou
    localStorage.setItem(LS_IMPRESSOS, JSON.stringify([...impressos].slice(-300)));
  }
  // pedido "novo" para o modo: falhou depois que o modo foi ligado e ainda não foi impresso nem está na fila.
  // Roda a cada carga de pedidos, então também refaz a fila quando a página é aberta de novo.
  function conferirNovos() {
    if (!cont) return;
    const ignorar = new Set(cont.ignorar || []); const naFila = new Set([atual?.id, ...fila.map((x) => x.id)]);
    lerJSON(LS_IMPRESSOS, []).forEach((id) => impressos.add(id));
    const novos = todos().filter((p) => faltaLancar(p) && daLoja(p) && !ignorar.has(p.id) && !impressos.has(p.id) && !falhou.has(p.id) && !naFila.has(p.id)).sort(porChegada);
    if (!novos.length) return;
    toast(novos.length === 1 ? `Contingência: pedido #${novos[0].numero} não entrou na Saipos. Imprimindo a comanda…` : `Contingência: ${novos.length} pedidos não entraram na Saipos. Imprimindo as comandas…`, 'erro', 7000);
    novos.forEach((p) => { enfileirar(p.id, 'auto'); abrirComanda(p.id, { auto: true }); });
    ctx.tocar();
  }
  async function alternarModo() {
    if (cont) {
      if (!await ctx.confirmar('Desligar o modo contingência neste aparelho? Os pedidos novos deixam de ser impressos sozinhos.', { titulo: 'Desligar contingência', ok: 'Desligar' })) return;
      cont = null; localStorage.removeItem(LS_CONT); fila.length = 0; salvarFila(); renderAba(); toast('Modo contingência desligado neste aparelho', 'ok', 4000); return;
    }
    const loja = qs('[data-filtro-loja]'); const nomeLoja = loja?.value ? loja.selectedOptions[0]?.textContent : '';
    if (!await ctx.confirmar(`Cada pedido${nomeLoja ? ' da loja ' + nomeLoja : ' de todas as lojas'} que não entrar na Saipos vai tocar, abrir a comanda e imprimir sozinho, um por vez. Lance cada um no PDV e toque em "Lancei no PDV".\n\nO modo vale só para este aparelho: ligue no aparelho que fica perto da impressora.${nomeLoja ? '' : '\n\nDica: escolha a loja no filtro para imprimir só os pedidos dela.'}`, { titulo: 'Ligar modo contingência', ok: 'Ligar neste aparelho' })) return;
    // "novo" = o que falhar daqui em diante. Guarda quem já estava parado em vez de comparar horas (o relógio do aparelho pode estar errado)
    cont = { desde: new Date().toISOString(), ignorar: todos().filter(faltaLancar).map((p) => p.id) }; localStorage.setItem(LS_CONT, JSON.stringify(cont));
    const pend = saude().pend.filter(daLoja).filter((p) => !impressos.has(p.id));
    renderAba();
    toast('Modo contingência ligado neste aparelho', 'erro', 5000);
    if (pend.length && await ctx.confirmar(`${plural(pend.length, 'pedido ainda não está garantido', 'pedidos ainda não estão garantidos')} na Saipos. Imprimir as comandas agora?`, { titulo: 'Imprimir os pendentes', ok: 'Imprimir agora', nao: 'Agora não' })) imprimirPendentes(pend);
  }
  function imprimirPendentes(lista = saude().pend.filter(daLoja)) {
    // pediram para imprimir: deixam de ser ignorados (se a aba fechar no meio, o modo contingência retoma os que faltaram)
    if (cont) { const ids = new Set(lista.map((p) => p.id)); cont.ignorar = (cont.ignorar || []).filter((id) => !ids.has(id)); localStorage.setItem(LS_CONT, JSON.stringify(cont)); }
    lista.forEach((p) => enfileirar(p.id, 'todos'));
    toast(`${plural(lista.length, 'comanda na fila', 'comandas na fila')} de impressão`, 'ok', 4000);
  }

  // ---------------------------------------------------------------- eventos
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-cmd-copiar],[data-cmd-imprimir],[data-comanda-pdv],[data-dlg-fechar],[data-dlg-proximo],[data-cont-alternar],[data-cont-imprimir-todos],[data-cont-desligar],[data-cont-ir]');
    if (!b) return;
    const d = b.dataset; const p = (id) => todos().find((x) => x.id === id);
    if (d.cmdCopiar && p(d.cmdCopiar)) copiar(p(d.cmdCopiar));
    else if (d.cmdImprimir && p(d.cmdImprimir)) enfileirar(d.cmdImprimir, 'um');
    else if (d.comandaPdv) { qs('#modal-pedido')?.classList.remove('aberto'); abrirComanda(d.comandaPdv); }
    else if ('dlgFechar' in d || 'dlgProximo' in d) fecharAtual();
    else if ('contAlternar' in d || 'contDesligar' in d) alternarModo();
    else if ('contImprimirTodos' in d) imprimirPendentes();
    else if ('contIr' in d) qs('[data-aba="saipos"]')?.click();
  });
  $sec?.addEventListener('change', (ev) => {
    if (ev.target.name === 'cont-papel') { papel = ev.target.value === 'a4' ? 'a4' : '80'; localStorage.setItem(LS_PAPEL, papel); toast(papel === 'a4' ? 'Comandas em folha A4' : 'Comandas em bobina de 80 mm', 'ok', 2500); }
    if (ev.target.matches('[data-cont-loja]')) { const o = qs('[data-filtro-loja]'); o.value = ev.target.value; o.dispatchEvent(new Event('change')); renderAba(); }
  });
  qs('[data-cont-eventos-box]', $sec)?.addEventListener('toggle', (ev) => { if (ev.target.open) carregarEventos(true); });
  // o tempo parado muda sem mudança no banco
  setInterval(() => { if (!todos().length) return; badge(); if (!$sec.hidden) renderAba(); }, 30000);

  return {
    // chamado a cada carga de pedidos (tempo real, a cada 30 s e no Recarregar)
    atualizar() {
      badge();
      if (!$sec.hidden) { renderAba(); carregarEventos(); }
      if ($dlg.open) renderDialogo();
      renderModo();
      restaurarFila(); conferirNovos();
    },
    abrirAba() { renderAba(); carregarEventos(true); },
    sair() { if ($dlg.open) $dlg.close(); abertos = []; fila.length = 0; filaRestaurada = false; $faixa.hidden = true; },
    // usado pelos testes e por quem quiser imprimir de fora da aba
    _comandaTexto: comandaTexto,
  };
}
