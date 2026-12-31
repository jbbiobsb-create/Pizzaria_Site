// Funções pequenas usadas em todas as páginas

export const brl = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const soDigitos = (s) => String(s || '').replace(/\D/g, '');

// celular nacional (DDD + número): tira o +55 e o 0 do DDD que o autocompletar ou o "colar" trazem
// ("+55 61 99999-9999" virava "(55) 61999-9999", outro número)
export function telefoneNacional(v) {
  let d = soDigitos(v);
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length >= 11 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 11);
}

export function mascaraTelefone(v) {
  const d = telefoneNacional(v);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function mascaraCep(v) {
  const d = soDigitos(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const qs = (sel, el = document) => el.querySelector(sel);
export const qsa = (sel, el = document) => [...el.querySelectorAll(sel)];

export function param(nome) {
  return new URLSearchParams(location.search).get(nome);
}

export function lerLS(chave, padrao = null) {
  try { const v = localStorage.getItem(chave); return v ? JSON.parse(v) : padrao; } catch { return padrao; }
}
export function gravarLS(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch {}
}

export const DIAS = { dom: 'Domingo', seg: 'Segunda', ter: 'Terça', qua: 'Quarta', qui: 'Quinta', sex: 'Sexta', sab: 'Sábado' };
export const DIAS_ORDEM = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

// "18:00 às 23:30, todos os dias" ou lista por dia
// "18:00 às 23:30" → "18h às 23h30" (só texto exibido; a lógica usa sempre "HH:MM"). Igual a horarioCurto de js/institucional.js
export const horarioCurto = (txt) => String(txt || '').replace(/\b(\d{1,2}):00\b/g, '$1h').replace(/\b(\d{1,2}):(\d{2})\b/g, '$1h$2');
export function resumoHorario(horario) {
  if (!horario) return '';
  const vals = DIAS_ORDEM.map((d) => (horario[d] ? horario[d].join(' às ') : 'fechado'));
  if (vals.every((v) => v === vals[0]) && vals[0] !== 'fechado') return horarioCurto(`Todos os dias, das ${horario.seg[0]} às ${horario.seg[1]}`);
  return horarioCurto(DIAS_ORDEM.map((d) => `${DIAS[d].slice(0, 3)}: ${horario[d] ? horario[d].join(' às ') : 'fechado'}`).join(' · '));
}

// ---------- horário de Brasília ----------
// A pizzaria funciona no horário de Brasília: agenda, "aberto agora" e horários dos pedidos usam este fuso,
// não o do celular do cliente (quem está em outro fuso via horários trocados).
export const FUSO = 'America/Sao_Paulo';
let _fmtPartes = null;
// {ano, mes, dia, hora, min, dow (0 = domingo), data: 'AAAA-MM-DD', hhmm: 'HH:MM'} de um instante, em Brasília
export function partesBrasilia(d = new Date()) {
  try {
    _fmtPartes = _fmtPartes || new Intl.DateTimeFormat('en-US', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
    const p = Object.fromEntries(_fmtPartes.formatToParts(d).map((x) => [x.type, x.value]));
    const r = { ano: Number(p.year), mes: Number(p.month), dia: Number(p.day), hora: Number(p.hour) % 24, min: Number(p.minute),
      dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
    r.data = `${r.ano}-${String(r.mes).padStart(2, '0')}-${String(r.dia).padStart(2, '0')}`;
    r.hhmm = `${String(r.hora).padStart(2, '0')}:${String(r.min).padStart(2, '0')}`;
    return r;
  } catch {
    // navegador sem fuso horário no Intl: Brasília é UTC-3 (sem horário de verão desde 2019)
    const b = new Date(d.getTime() - 3 * 3600000);
    const r = { ano: b.getUTCFullYear(), mes: b.getUTCMonth() + 1, dia: b.getUTCDate(), hora: b.getUTCHours(), min: b.getUTCMinutes(), dow: b.getUTCDay() };
    r.data = `${r.ano}-${String(r.mes).padStart(2, '0')}-${String(r.dia).padStart(2, '0')}`;
    r.hhmm = `${String(r.hora).padStart(2, '0')}:${String(r.min).padStart(2, '0')}`;
    return r;
  }
}
// 'AAAA-MM-DDTHH:MM[:SS]' lido como horário de Brasília → Date (instante real)
export function dataDeBrasilia(txt) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(txt || ''));
  if (!m) return new Date(NaN);
  const comoUTC = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const p = partesBrasilia(new Date(comoUTC));
  const desvio = Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.min) - comoUTC; // -3 h
  return new Date(comoUTC - desvio);
}
// dia da semana (0 = domingo) de uma data 'AAAA-MM-DD' (calendário, sem fuso)
export function diaDaSemana(data) {
  const [a, m, d] = String(data).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay();
}
// soma dias a uma data 'AAAA-MM-DD'
export function somarDias(data, n) {
  const [a, m, d] = String(data).split('-').map(Number);
  const x = new Date(Date.UTC(a, m - 1, d + n, 12));
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`;
}

export function dataHoraBR(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function horaBR(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
}

// "Sair" da conta: tira do aparelho nome, celular, e-mail, endereço e o celular do Clube
// (a sacola e o histórico de pedidos com link continuam). Chaves em js/config.js (LS).
export function esquecerDadosDoAparelho(chaves) {
  for (const k of chaves) { try { localStorage.removeItem(k); } catch {} }
}

export const STATUS = {
  recebido:        { rotulo: 'Pedido recebido',        msg: 'Recebemos e já vamos confirmar.', icone: 'recebido' },
  confirmado:      { rotulo: 'Pedido confirmado',      msg: 'A pizzaria confirmou seu pedido.', icone: 'check-circulo' },
  preparando:      { rotulo: 'Em preparo',             msg: 'Estamos abrindo a massa e montando sua pizza.', icone: 'chef' },
  no_forno:        { rotulo: 'No forno',               msg: 'Sua pizza está no forno a lenha!', icone: 'fogo' },
  saiu_entrega:    { rotulo: 'Saiu para entrega',      msg: 'Seu pedido está a caminho.', icone: 'moto' },
  pronto_retirada: { rotulo: 'Pronto para retirada',   msg: 'Pode vir buscar! Está quentinha.', icone: 'pizza' },
  entregue:        { rotulo: 'Bom apetite!',           msg: 'Obrigado por pedir na Sesconetto\'s. Pedir de novo é um toque.', icone: 'brilho' },
  cancelado:       { rotulo: 'Cancelado',              msg: 'Este pedido foi cancelado. Ficou com dúvida? Fale com a gente no WhatsApp.', icone: 'x-circulo' },
};
export const FLUXO_ENTREGA = ['recebido', 'confirmado', 'preparando', 'no_forno', 'saiu_entrega', 'entregue'];
export const FLUXO_RETIRADA = ['recebido', 'confirmado', 'preparando', 'no_forno', 'pronto_retirada', 'entregue'];

export const PAGAMENTOS = {
  // sem chave cadastrada (config.pix_nome vazio; a chave em si não sai no cardapio()), a chave vai pelo WhatsApp: ver descPagamento
  pix: { rotulo: 'Pix', desc: 'A chave chega pelo WhatsApp', descComChave: 'Chave na tela do pedido', icone: 'pix' },
  cartao_entrega: { rotulo: 'Cartão na entrega', desc: 'Débito ou crédito na maquininha', icone: 'cartao' },
  dinheiro: { rotulo: 'Dinheiro', desc: 'Diga se precisa de troco', icone: 'dinheiro' },
};
// a chave Pix aparece na tela do pedido só quando está cadastrada no painel; o cardapio() não expõe a chave,
// então o sinal é tem_chave_pix (se o banco passar a mandar) ou o nome do recebedor (pix_nome)
export const temChavePix = (c) => !!(c && (c.tem_chave_pix ?? c.pix_nome));
export function descPagamento(p, c) {
  const x = PAGAMENTOS[p]; if (!x) return '';
  return p === 'pix' && temChavePix(c) ? x.descComChave : x.desc;
}
// nome para exibir: o cardápio do painel usa travessão entre marca e uva ("Boscato Cave — Merlot"); no site vira vírgula.
// Só exibição: o pedido leva slug e quantidade, o nome não vai para a Saipos.
export const nomeExibir = (n) => String(n || '').replace(/\s*[—–]\s*/g, ', ');
// rótulo do cartão muda com o canal (retirada: "Cartão na loja")
export function rotuloPagamento(p, tipoEntrega) {
  if (p === 'cartao_entrega' && tipoEntrega === 'retirada') return 'Cartão na loja';
  return PAGAMENTOS[p]?.rotulo || p;
}

// número para "tel:": telefone da loja com DDI 55 (config.telefone vem "(61) 9…"); sem ele, cai no WhatsApp (já com 55)
export function telefoneDiscavel(telefone, whatsapp) {
  const d = soDigitos(telefone);
  if (d.length >= 10 && d.length <= 11) return '55' + d;
  if (d.length > 11) return d;
  return soDigitos(whatsapp);
}
export function whatsappLink(numero, msg) {
  return `https://wa.me/${soDigitos(numero)}?text=${encodeURIComponent(msg)}`;
}

// toast(msg, tipo, ms, acao?) — acao = {rotulo, href} vira um link dentro do toast ("Ver sacola");
// acao = {rotulo, onClick, focar?} vira um botão ("Desfazer") e fecha o toast ao tocar. Com focar (ação feita
// pelo teclado), o foco vai para o botão. O toast não some enquanto tem o foco ou o mouse em cima.
// A região #toast existe vazia desde o carregamento (prepararToast, chamado no montarLayout): região "live"
// criada junto com a 1ª mensagem costuma não ser lida pelo leitor de tela.
export function prepararToast() {
  let el = qs('#toast');
  if (el) return el;
  el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  document.body.appendChild(el);
  // escondido, o botão "Desfazer" não pode continuar recebendo Tab (opacity 0 ainda é focável)
  const esconder = () => { el.classList.remove('show'); setTimeout(() => { if (!el.classList.contains('show')) el.replaceChildren(); }, 400); };
  const agendar = () => { clearTimeout(el._t); el._t = setTimeout(esconder, el._ms || 3200); };
  el.addEventListener('mouseenter', () => clearTimeout(el._t));
  el.addEventListener('focusin', () => clearTimeout(el._t));
  el.addEventListener('mouseleave', () => { if (el.classList.contains('show') && !el.contains(document.activeElement)) agendar(); });
  el.addEventListener('focusout', (ev) => { if (el.classList.contains('show') && !el.contains(ev.relatedTarget)) agendar(); });
  el._agendar = agendar;
  return el;
}
export function toast(msg, tipo = 'ok', ms = 3200, acao = null) {
  const el = prepararToast();
  if (acao && acao.href) {
    el.innerHTML = `<span>${esc(msg)}</span><a class="btn btn-sm btn-light" href="${esc(acao.href)}">${esc(acao.rotulo)}</a>`;
    el.className = `toast toast-${tipo} toast-acao show`;
  } else if (acao && typeof acao.onClick === 'function') {
    el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="btn btn-sm btn-light">${esc(acao.rotulo)}</button>`;
    el.className = `toast toast-${tipo} toast-acao show`;
    const b = qs('button', el);
    b.addEventListener('click', () => { clearTimeout(el._t); el.classList.remove('show'); el.replaceChildren(); acao.onClick(); });
    if (acao.focar) setTimeout(() => { try { b.focus({ preventScroll: true }); } catch {} }, 0);
  } else {
    el.textContent = msg;
    el.className = `toast toast-${tipo} show`;
  }
  el._ms = acao ? Math.max(ms, 4500) : ms;
  if (el.contains(document.activeElement) && !(acao && acao.focar)) { clearTimeout(el._t); return; }
  el._agendar();
}

// ---------- instrumentação mínima do funil (sem serviço externo) ----------
// Grava {evento, dados, em, pagina} em localStorage 'ses_eventos' (últimos 200) e no console.debug.
// Eventos usados: ver_cardapio, add_item {origem}, abrir_fechar_pedido, confirmar, pedido_ok, pix_copiado…
export function track(evento, dados = {}) {
  const reg = { evento, dados, em: Date.now(), pagina: location.pathname.split('/').pop() || 'index.html' };
  try {
    const lista = lerLS('ses_eventos', []) || [];
    lista.push(reg);
    gravarLS('ses_eventos', lista.slice(-200));
  } catch {}
  try { console.debug('[ses]', evento, dados); } catch {}
}

// rolagem programática que respeita "reduzir movimento"
export const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const rolarAte = (el, opts = {}) => { try { el?.scrollIntoView({ behavior: RM() ? 'auto' : 'smooth', block: 'start', ...opts }); } catch {} };

// "40 a 60 min" (sem travessão nos textos visíveis)
export const faixaMin = (a, b) => `${a} a ${b} min`;

export function debounce(fn, ms = 300) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
