// Painel da equipe: pedidos em tempo real, loja, cardápio e cupons
import { supabase } from './supabase.js';
import { qs, qsa, esc, brl, toast, STATUS, PAGAMENTOS, dataHoraBR, horaBR, DIAS, DIAS_ORDEM, mascaraTelefone, FUSO } from '../js/util.js';
import { icone, hidratarIcones } from '../js/icons.js';
import { carregarSite, carregarContatos, carregarAvaliacoes, carregarClientes } from './institucional.js';
import { lerNumero, fmtNumero, waLink } from './num.js';
import { VAPID_PUBLIC_KEY } from '../js/config.js';
import { instalarReserva } from './reserva.js';

hidratarIcones();

const $login = qs('#login'), $app = qs('#app'), $formLogin = qs('[data-login]'), $formCodigo = qs('[data-codigo]');
let pedidos = []; let config = null; let somLigado = localStorage.getItem('adm_som') !== '0'; let vistos = new Set(); let canal = null; let timerPoll = null;
let pedidosCarregados = false; let timerReentrar = null; let filaEntrar = Promise.resolve();   // só a primeira carga é silenciosa; as seguintes avisam pedido novo

// ------------------------------------------------------------------ auth
// (o início da sessão fica no fim do arquivo, depois de todas as declarações)

qs('[data-login]').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target; const erro = qs('[data-erro]', f); erro.hidden = true;
  const { error } = await supabase.auth.signInWithPassword({ email: f.email.value.trim(), password: f.senha.value });
  if (error) { erro.textContent = 'E-mail ou senha incorretos.'; erro.hidden = false; }
});
qsa('[data-sair]').forEach((b) => b.addEventListener('click', () => supabase.auth.signOut({ scope: 'local' })));   // só este aparelho; os outros continuam no painel

// ------------------------------------------------------------------ 2FA (TOTP)
// Quem ativou precisa do código a cada login; o banco (is_equipe) recusa sessão sem ele.
function mostrarLogin(codigo) { $formLogin.hidden = codigo; $formCodigo.hidden = !codigo; if (codigo) $formCodigo.codigo.focus(); }
$formCodigo.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const erro = qs('[data-erro]', $formCodigo); erro.hidden = true;
  const { data: f } = await supabase.auth.mfa.listFactors();
  const fator = f?.totp?.[0];
  const { error } = fator ? await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: $formCodigo.codigo.value.trim() }) : { error: true };
  if (error) { erro.textContent = 'Código inválido. Confira o horário do celular e tente de novo.'; erro.hidden = false; return; }
  $formCodigo.reset();
  entrar((await supabase.auth.getSession()).data.session);
});

const $dlg = qs('[data-dialogo-2fa]'), $form2fa = qs('[data-form-2fa]'); let fatorNovo = null;
qs('[data-2fa]').addEventListener('click', async () => {
  const { data: f } = await supabase.auth.mfa.listFactors();
  for (const x of f?.all || []) if (x.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: x.id });   // sobras de tentativa anterior
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Painel' });
  if (error) { toast('Não foi possível iniciar o 2FA: ' + error.message, 'erro'); return; }
  fatorNovo = data.id;
  qs('[data-qr]', $dlg).src = data.totp.qr_code;
  qs('[data-segredo]', $dlg).textContent = data.totp.secret;
  qs('[data-erro]', $dlg).hidden = true; $form2fa.reset();
  $dlg.showModal();
});
qs('[data-cancelar-2fa]').addEventListener('click', async () => { $dlg.close(); if (fatorNovo) await supabase.auth.mfa.unenroll({ factorId: fatorNovo }); fatorNovo = null; });
$form2fa.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fatorNovo, code: $form2fa.codigo.value.trim() });
  if (error) { const e = qs('[data-erro]', $dlg); e.textContent = 'Código inválido. Tente o próximo que aparecer no app.'; e.hidden = false; return; }
  fatorNovo = null; $dlg.close(); qs('[data-2fa]').hidden = true;
  toast('Verificação em 2 etapas ativada');
});

function sair() { reserva?.sair(); $login.hidden = false; $app.hidden = true; wake?.release?.().catch?.(() => {}); wake = null; mostrarLogin(false); if (canal) { supabase.removeChannel(canal); canal = null; } clearInterval(timerPoll); clearTimeout(timerReentrar); pedidosCarregados = false; vistos = new Set(); }
// painel aberto só com a senha e o 2FA foi ativado em outro aparelho: o banco passa a devolver tudo vazio, sem erro.
// Lista de pedidos ou config vazia: pergunta ao banco se esta sessão ainda vale; se não, entrar() mostra o passo certo.
let conferindoAcesso = null;
function acessoPerdido() {
  conferindoAcesso ??= (async () => {
    const { data: ok, error } = await supabase.rpc('is_equipe');
    if (error || ok === true) return false;   // falha de rede não derruba ninguém
    const { data: { session: s } } = await supabase.auth.getSession(); if (s) entrar(s);
    return true;
  })().finally(() => { conferindoAcesso = null; });
  return conferindoAcesso;
}
function pedirCodigo(aviso) {
  sair(); qsa('dialog[open]').forEach((d) => d.close()); qs('#modal-pedido').classList.remove('aberto');
  pedidos = []; mostrarLogin(true); if (aviso) toast(aviso, 'erro', 8000);
}
// erro de sessão de verdade (token vencido ou inválido) x falha de rede/servidor momentânea
function erroDeSessao(e) { return /^PGRST30[123]$/.test(e?.code || '') || /jwt|token.*(expired|invalid)/i.test(e?.message || ''); }
// entrar() roda no carregamento e a cada evento de sessão; em fila, para duas chamadas não assinarem o canal ao mesmo tempo
function entrar(sessao) { filaEntrar = filaEntrar.then(() => entrarAgora(sessao)).catch((e) => console.error('entrar', e)); return filaEntrar; }
async function entrarAgora(sessao) {
  if (!sessao) return;
  clearTimeout(timerReentrar);
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { pedirCodigo(); return; }
  // só quem está na tabela "equipe" usa o painel (o banco também bloqueia pelas políticas RLS)
  const { data: ok, error: eEq } = await supabase.rpc('is_equipe');
  // recusado com sessão só de senha: a conta tem 2FA que este aparelho ainda não conhece? (listFactors consulta o servidor)
  let eFat = null;
  if (!eEq && ok !== true && aal?.currentLevel !== 'aal2') {
    const r = await supabase.auth.mfa.listFactors(); eFat = r.error;
    if (r.data?.totp?.length) { pedirCodigo('A verificação em 2 etapas foi ativada nesta conta. Digite o código para continuar.'); return; }
  }
  const semSessao = eFat?.name === 'AuthSessionMissingError';   // ativar o 2FA encerra no servidor as sessões só com senha
  if ((eEq && !erroDeSessao(eEq)) || (eFat && !semSessao)) {
    // internet ou servidor fora do ar por um instante: não desconecta ninguém, tenta de novo
    toast('Sem conexão com o servidor. Tentando de novo em 15 s…', 'erro', 5000);
    if ($app.hidden) { $login.hidden = false; mostrarLogin(false); const er = qs('[data-login] [data-erro]'); er.textContent = 'Sem conexão com o servidor. Tentando de novo…'; er.hidden = false; }
    timerReentrar = setTimeout(async () => { const s = (await supabase.auth.getSession()).data.session; if (s) entrar(s); }, 15000);
    return;
  }
  if (eEq || ok !== true) {
    await supabase.auth.signOut({ scope: 'local' });   // só este aparelho; não derruba a equipe nos outros
    const erro = qs('[data-login] [data-erro]'); erro.textContent = eEq || semSessao ? 'Sua sessão foi encerrada. Entre de novo (com o código, se a verificação em 2 etapas foi ativada).' : 'Este usuário não tem acesso ao painel.'; erro.hidden = false;
    return;
  }
  $login.hidden = true; $app.hidden = false; qs('[data-login] [data-erro]').hidden = true;
  qs('[data-usuario]').textContent = sessao.user.email;
  qs('[data-2fa]').hidden = aal?.currentLevel === 'aal2';
  clearInterval(timerPoll); if (canal) { await supabase.removeChannel(canal); canal = null; }   // entrar() roda de novo a cada renovação de sessão
  await carregarConfig();
  await carregarLojasFiltro();
  await carregarPedidos();
  carregarContatos().catch(() => {});
  assinar();
  timerPoll = setInterval(() => { carregarPedidos(); carregarConfig(); }, 30000);
  manterTelaAcesa();
}

// ------------------------------------------------------------------ abas
qsa('[data-aba]').forEach((b) => b.addEventListener('click', () => {
  qsa('[data-aba]').forEach((x) => x.classList.toggle('ativo', x === b));
  qsa('[data-secao]').forEach((s) => (s.hidden = s.dataset.secao !== b.dataset.aba));
  if (b.dataset.aba === 'cardapio') carregarCardapio();
  if (b.dataset.aba === 'cupons') carregarCupons();
  if (b.dataset.aba === 'loja') preencherLoja();
  if (b.dataset.aba === 'fidelidade') preencherFidelidade();
  if (b.dataset.aba === 'site') carregarSite();
  if (b.dataset.aba === 'contatos') carregarContatos();
  if (b.dataset.aba === 'avaliacoes') carregarAvaliacoes();
  if (b.dataset.aba === 'clientes') carregarClientes();
  if (b.dataset.aba === 'saipos') reserva?.abrirAba();
}));
// ------------------------------------------------------------------ som e tela acesa
// O navegador (Safari no iPad sempre, Chrome no tablet até o primeiro toque) só libera áudio depois de um toque na página.
// Por isso: o contexto é destravado no primeiro toque, um aviso grande fica na tela enquanto o som estiver bloqueado,
// e o bipe se repete a cada 8 s enquanto houver pedido novo que ninguém abriu.
let ctxSom = null;
function criarCtxSom() {
  if (ctxSom) return ctxSom;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try { ctxSom = new AC(); ctxSom.addEventListener?.('statechange', atualizarSom); } catch { ctxSom = null; }
  return ctxSom;
}
const somBloqueado = () => somLigado && (!ctxSom || ctxSom.state !== 'running');
function destravarSom() {
  const ctx = criarCtxSom(); if (!ctx) return;
  if (ctx.state === 'running') return;
  ctx.resume().then(atualizarSom, () => {});
  try { const o = ctx.createOscillator(); const g = ctx.createGain(); g.gain.value = 0.0001; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.05); } catch {}
}
['pointerdown', 'touchend', 'keydown'].forEach((t) => document.addEventListener(t, () => { destravarSom(); manterTelaAcesa(); }, { capture: true, passive: true }));
function tocar() {
  if (!somLigado) return;
  const ctx = criarCtxSom(); if (!ctx) return;
  if (ctx.state !== 'running') { ctx.resume().then(atualizarSom, () => {}); atualizarSom(); }
  try {
    const t0 = ctx.currentTime + 0.03;
    [[880, 0], [1175, 0.2], [880, 0.5], [1175, 0.7]].forEach(([f, d]) => {
      const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f;
      o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.5, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.19);
      o.start(t0 + d); o.stop(t0 + d + 0.2);
    });
  } catch {}
}
function atualizarSom() {
  const b = qs('[data-som]'); const bloq = somBloqueado();
  b.classList.toggle('bloqueado', bloq || !somLigado);
  b.innerHTML = !somLigado ? `${icone('sino-off')} <span class="lbl-longo">Som </span>desligado` : bloq ? `${icone('sino-off')} Ativar som` : `${icone('sino')} <span class="lbl-longo">Som </span>ligado`;
  b.title = !somLigado ? 'Toque para ligar o som de pedidos' : bloq ? 'O navegador bloqueou o som: toque para ativar' : 'Toque para desligar o som de pedidos';
  const av = qs('[data-som-aviso]'); if (!av) return;
  av.hidden = !(bloq || !somLigado);
  qs('b', av).textContent = somLigado ? 'Ativar som de pedidos' : 'Som de pedidos desligado';
  qs('[data-som-aviso-txt]').textContent = somLigado ? 'O navegador bloqueou o som. Toque aqui para ouvir quando chegar pedido.' : 'Ninguém vai ouvir quando chegar pedido. Toque aqui para ligar.';
}
function ligarSom() { somLigado = true; localStorage.setItem('adm_som', '1'); destravarSom(); atualizarSom(); setTimeout(tocar, 60); }
qs('[data-som]').addEventListener('click', () => {
  if (!somLigado || somBloqueado()) { ligarSom(); return; }
  somLigado = false; localStorage.setItem('adm_som', '0'); atualizarSom();
});
qs('[data-som-aviso]').addEventListener('click', ligarSom);
criarCtxSom();   // em quiosque ou com o site já liberado, o contexto já nasce "running" e o aviso nem aparece
atualizarSom();
// pedido novo que ninguém abriu: bipe de novo a cada 8 s
setInterval(() => { if (!$app.hidden && pedidosNaoVistos().length) tocar(); atualizarSom(); }, 8000);
// tela acesa com o painel aberto (Wake Lock; o navegador solta quando a aba sai da frente, então pede de novo)
let wake = null;
async function manterTelaAcesa() {
  if (!('wakeLock' in navigator) || $app.hidden || document.visibilityState !== 'visible' || (wake && !wake.released)) return;
  try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch {}
}
// voltou para a aba do painel: busca na hora (com som e aviso se chegou pedido enquanto estava em outra aba)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$app.hidden && pedidosCarregados) { carregarPedidos(); manterTelaAcesa(); } });

// ------------------------------------------------------------------ confirmação com botões grandes (no lugar do confirm() do navegador)
const $cf = qs('[data-confirmar]');
function confirmar(texto, { titulo = 'Confirmar', ok = 'Confirmar', nao = 'Voltar', perigo = false } = {}) {
  return new Promise((resolver) => {
    if (!$cf?.showModal) { resolver(window.confirm(texto)); return; }
    if ($cf.open) $cf.close('nao');
    qs('[data-cf-titulo]', $cf).textContent = titulo; qs('[data-cf-texto]', $cf).textContent = texto;
    qs('[data-cf-sim]', $cf).textContent = ok; qs('[data-cf-nao]', $cf).textContent = nao;
    $cf.classList.toggle('perigo', perigo); $cf.returnValue = '';
    $cf.addEventListener('close', () => resolver($cf.returnValue === 'sim'), { once: true });
    $cf.showModal(); qs('[data-cf-nao]', $cf).focus();
  });
}

// ------------------------------------------------------------------ config
async function carregarConfig() {
  const { data, error } = await supabase.from('config').select('*').eq('id', 1).single();
  if (error) { if (error.code === 'PGRST116' && await acessoPerdido()) return; toast('Erro ao carregar config', 'erro'); return; }
  config = data;
  renderEstadoLoja();
}
let lojasAtivas = [];
const casasTxt = () => (lojasAtivas.length > 1 ? `as ${lojasAtivas.length} casas` : lojasAtivas.length === 1 ? 'a casa' : 'todas as casas');
const casasDe = () => (lojasAtivas.length > 1 ? `das ${lojasAtivas.length} casas` : lojasAtivas.length === 1 ? 'da casa' : 'de todas as casas');
function renderEstadoLoja() {
  const fech = !!config?.forcar_fechada;
  const btn = qs('[data-loja-btn]');
  btn.classList.toggle('fechada', fech);
  qs('[data-forcar-txt]').textContent = fech ? 'LOJA FECHADA' : 'Loja aberta';
  btn.title = fech ? 'Fechada à mão: toque para reabrir' : 'Segue o horário. Toque para fechar o delivery agora';
  const desde = fech ? localStorage.getItem('adm_fechada_em') : null;
  if (!fech) localStorage.removeItem('adm_fechada_em');
  qs('[data-adm-fechada]').hidden = !fech;
  qs('[data-adm-fechada-txt]').textContent = `${casasTxt().replace(/^./, (c) => c.toUpperCase())} ${lojasAtivas.length === 1 ? 'não recebe' : 'não recebem'} pedido imediato pelo site${desde ? ' desde ' + horaBR(desde) : ''}. Fechado à mão no painel.`;
  atualizarTitulo();
}
async function alternarLoja() {
  if (!config) return;
  const fechar = !config.forcar_fechada;
  const nomes = lojasAtivas.map((l) => l.nome).join(', ');
  const ok = await confirmar(fechar
    ? `Isso fecha o delivery ${casasDe()}${nomes ? ' (' + nomes + ')' : ''} ao mesmo tempo. O site para de aceitar pedidos imediatos em todas até alguém tocar em "Reabrir".\n\nOs pedidos que já entraram continuam aqui no painel.`
    : `Reabrir o delivery ${casasDe()}${nomes ? ' (' + nomes + ')' : ''}? O site volta a seguir o horário de funcionamento.`,
  { titulo: fechar ? 'Fechar a loja agora?' : 'Reabrir o delivery?', ok: fechar ? `Fechar ${casasTxt()}` : 'Reabrir', perigo: fechar });
  if (!ok) return;
  const { error } = await supabase.from('config').update({ forcar_fechada: fechar }).eq('id', 1);
  if (error) { toast('Erro ao salvar: ' + error.message, 'erro', 6000); return; }
  if (fechar) localStorage.setItem('adm_fechada_em', new Date().toISOString()); else localStorage.removeItem('adm_fechada_em');
  toast(fechar ? `Loja fechada: ${casasTxt()} sem pedidos imediatos` : 'Delivery reaberto: volta a seguir o horário', fechar ? 'erro' : 'ok', 5000);
  await carregarConfig();
}
qs('[data-loja-btn]').addEventListener('click', alternarLoja);
qs('[data-reabrir]').addEventListener('click', alternarLoja);
// a faixa de "loja fechada" gruda logo abaixo do cabeçalho, qualquer que seja a altura dele
if (window.ResizeObserver) new ResizeObserver(([e]) => document.documentElement.style.setProperty('--topo-h', Math.round(e.target.getBoundingClientRect().height) + 'px')).observe(qs('.topo'));

// lojas: ativa, entrega, retirada e código Saipos
async function carregarLojasAdmin() {
  const { data, error } = await supabase.from('lojas').select('*').order('ordem');
  if (error) { toast('Erro ao carregar lojas', 'erro'); return; }
  qs('[data-lojas-admin]').innerHTML = `<table><thead><tr><th>Loja</th><th>Ativa</th><th>Entrega</th><th>Retirada</th><th>Código Saipos</th><th></th></tr></thead><tbody>${data.map((l) => `<tr data-loja-id="${l.id}">
    <td><b>${esc(l.nome)}</b><br><small class="muted">${esc([l.endereco?.rua, l.endereco?.numero].filter(Boolean).join(', '))}</small></td>
    <td><input type="checkbox" data-campo="ativo" ${l.ativo ? 'checked' : ''}></td>
    <td><input type="checkbox" data-campo="aceita_entrega" ${l.aceita_entrega ? 'checked' : ''}></td>
    <td><input type="checkbox" data-campo="aceita_retirada" ${l.aceita_retirada ? 'checked' : ''}></td>
    <td><input data-campo="saipos_cod_store" value="${esc(l.saipos_cod_store || '')}" placeholder="padrão" style="min-width:220px"></td>
    <td><button class="btn btn-sm" data-salvar-loja>Salvar</button></td></tr>`).join('')}</tbody></table>`;
  qsa('[data-salvar-loja]').forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr'); const v = (c) => qs(`[data-campo="${c}"]`, tr);
    const { error: e } = await supabase.from('lojas').update({
      ativo: v('ativo').checked, aceita_entrega: v('aceita_entrega').checked, aceita_retirada: v('aceita_retirada').checked,
      saipos_cod_store: v('saipos_cod_store').value.trim() || null,
    }).eq('id', Number(tr.dataset.lojaId));
    toast(e ? 'Erro: ' + e.message : 'Loja salva', e ? 'erro' : undefined);
    localStorage.removeItem('ses_cardapio_cache');
  }));
}

function preencherLoja() {
  carregarLojasAdmin();
  const f = qs('[data-form-loja]'); if (!config) return;
  for (const k of ['nome', 'telefone', 'whatsapp', 'instagram', 'tempo_entrega_min', 'tempo_entrega_max', 'tempo_retirada_min', 'tempo_retirada_max', 'chave_pix', 'pix_nome', 'sobre_massa', 'aviso_preparo']) if (f.elements[k]) f.elements[k].value = config[k] ?? '';
  f.elements.raio_entrega_km.value = fmtNumero(config.raio_entrega_km, 1); f.elements.taxa_padrao.value = fmtNumero(config.taxa_padrao); f.elements.pedido_minimo.value = fmtNumero(config.pedido_minimo);
  f.elements.aceita_entrega.checked = !!config.aceita_entrega; f.elements.aceita_retirada.checked = !!config.aceita_retirada;
  for (const p of ['pix', 'cartao_entrega', 'dinheiro']) f.elements['pg_' + p].checked = (config.pagamentos || []).includes(p);
  qs('[data-horarios]').innerHTML = DIAS_ORDEM.map((d) => `<label>${DIAS[d]}<div class="dupla"><input type="time" name="h_${d}_ini" value="${esc(config.horario?.[d]?.[0] || '')}"><input type="time" name="h_${d}_fim" value="${esc(config.horario?.[d]?.[1] || '')}"></div></label>`).join('');
  renderFaixas(config.faixas_taxa || []);
}
// faixas: números vindos do banco são formatados; texto digitado (ao adicionar/remover linha) fica como está
function renderFaixas(lista) {
  const t = (v, casas) => (typeof v === 'number' ? fmtNumero(v, casas) : String(v ?? ''));
  qs('[data-faixas]').innerHTML = lista.map((fx, i) => `<div>até <input type="text" inputmode="decimal" data-fx-km="${i}" value="${esc(t(fx.ate_km, 1))}" style="width:80px"> km → R$ <input type="text" inputmode="decimal" data-fx-taxa="${i}" value="${esc(t(fx.taxa, 2))}" style="width:90px"> <button type="button" class="btn btn-sm btn-ghost" data-fx-rm="${i}" aria-label="Remover faixa">×</button></div>`).join('');
  qsa('[data-fx-rm]').forEach((b) => b.addEventListener('click', () => { const l = faixasDigitadas(); l.splice(Number(b.dataset.fxRm), 1); renderFaixas(l); }));
}
const faixasDigitadas = () => qsa('[data-fx-km]').map((i, n) => ({ ate_km: i.value, taxa: qs(`[data-fx-taxa="${n}"]`).value }));
// para salvar: linha toda vazia é ignorada; linha pela metade ou com número inválido trava o salvamento
function lerFaixas() {
  const out = [];
  for (const fx of faixasDigitadas()) {
    if (!String(fx.ate_km).trim() && !String(fx.taxa).trim()) continue;
    const km = lerNumero(fx.ate_km, 2), taxa = lerNumero(fx.taxa, 2);
    if (!(km > 0)) throw new Error('Faixa de taxa: informe a distância em km (ex.: 3,5).');
    if (!(taxa >= 0)) throw new Error(`Faixa até ${fmtNumero(km, 1)} km: informe a taxa (ex.: 9,90).`);
    out.push({ ate_km: km, taxa });
  }
  return out.sort((a, b) => a.ate_km - b.ate_km);
}
qs('[data-add-faixa]').addEventListener('click', () => renderFaixas([...faixasDigitadas(), { ate_km: '', taxa: '' }]));
qs('[data-form-loja]').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.target;
  // número obrigatório: vazio ou inválido não vira zero (raio zero bloquearia quase toda entrega)
  const num = (nome, rotulo, { casas = 2, vazio, min = 0 } = {}) => {
    const bruto = String(f.elements[nome].value ?? '').trim();
    if (!bruto && vazio !== undefined) return vazio;
    const n = lerNumero(bruto, casas);
    if (!Number.isFinite(n) || n < min) throw new Error(`${rotulo}: ${bruto ? 'número inválido' : 'preencha o campo'}${casas ? ' (ex.: 9,90)' : ''}.`);
    return n;
  };
  let nums;
  try {
    nums = {
      tempo_entrega_min: num('tempo_entrega_min', 'Tempo mínimo de entrega', { casas: 0, min: 1 }), tempo_entrega_max: num('tempo_entrega_max', 'Tempo máximo de entrega', { casas: 0, min: 1 }),
      tempo_retirada_min: num('tempo_retirada_min', 'Tempo mínimo de retirada', { casas: 0, min: 1 }), tempo_retirada_max: num('tempo_retirada_max', 'Tempo máximo de retirada', { casas: 0, min: 1 }),
      raio_entrega_km: num('raio_entrega_km', 'Raio de entrega', { casas: 2, min: 0.1 }), taxa_padrao: num('taxa_padrao', 'Taxa padrão'),
      pedido_minimo: num('pedido_minimo', 'Pedido mínimo', { vazio: 0 }), faixas_taxa: lerFaixas(),
    };
    if (nums.tempo_entrega_min > nums.tempo_entrega_max) throw new Error('Entrega: o tempo mínimo está maior que o máximo.');
    if (nums.tempo_retirada_min > nums.tempo_retirada_max) throw new Error('Retirada: o tempo mínimo está maior que o máximo.');
  } catch (e) { toast(e.message, 'erro', 5000); return; }
  const horario = {};
  for (const d of DIAS_ORDEM) {
    const ini = f.elements['h_' + d + '_ini'], fim = f.elements['h_' + d + '_fim'];
    if (!ini.value !== !fim.value) { toast(`${DIAS[d]}: falta o horário de ${ini.value ? 'fechar' : 'abrir'}. Preencha os dois, ou apague os dois se a loja não abre nesse dia.`, 'erro', 7000); (ini.value ? fim : ini).focus(); return; }
    if (ini.value) horario[d] = [ini.value, fim.value];
  }
  const upd = {
    nome: f.elements.nome.value, telefone: f.elements.telefone.value, whatsapp: f.elements.whatsapp.value.replace(/\D/g, ''), instagram: f.elements.instagram.value.replace('@', ''),
    horario, aceita_entrega: f.elements.aceita_entrega.checked, aceita_retirada: f.elements.aceita_retirada.checked,
    ...nums,
    pagamentos: ['pix', 'cartao_entrega', 'dinheiro'].filter((p) => f.elements['pg_' + p].checked),
    chave_pix: f.elements.chave_pix.value.trim() || null, pix_nome: f.elements.pix_nome.value.trim() || null,
    sobre_massa: f.elements.sobre_massa.value, aviso_preparo: f.elements.aviso_preparo.value, atualizado_em: new Date().toISOString(),
  };
  const { error } = await supabase.from('config').update(upd).eq('id', 1);
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  toast('Configurações salvas'); qs('[data-ok]').hidden = false; setTimeout(() => (qs('[data-ok]').hidden = true), 2500); await carregarConfig();
});

// ------------------------------------------------------------------ pedidos
const COLUNAS = { novos: ['recebido'], andamento: ['confirmado', 'preparando', 'no_forno'], saida: ['saiu_entrega', 'pronto_retirada'], finalizados: ['entregue', 'cancelado'] };
const PROXIMO = { recebido: 'confirmado', confirmado: 'preparando', preparando: 'no_forno', no_forno: null, saiu_entrega: 'entregue', pronto_retirada: 'entregue' };
// nomes para a equipe (STATUS[x].rotulo é o texto para o cliente, ex.: "Bom apetite!")
const NOME = { recebido: 'Novo', confirmado: 'Confirmado', preparando: 'Em preparo', no_forno: 'No forno', saiu_entrega: 'Saiu para entrega', pronto_retirada: 'Pronto para retirada', entregue: 'Entregue', cancelado: 'Cancelado' };
// o botão diz o que acontece ao tocar
const ACAO = { confirmado: 'Confirmar pedido', preparando: 'Começar preparo', no_forno: 'Pôr no forno', saiu_entrega: 'Saiu para entrega', pronto_retirada: 'Pronto para retirada', entregue: 'Marcar entregue' };
const acaoRotulo = (p, s) => (s === 'entregue' && p.tipo_entrega !== 'entrega' ? 'Cliente retirou' : ACAO[s] || NOME[s]);
const fluxoDe = (p) => (p.tipo_entrega === 'entrega' ? ['recebido', 'confirmado', 'preparando', 'no_forno', 'saiu_entrega', 'entregue'] : ['recebido', 'confirmado', 'preparando', 'no_forno', 'pronto_retirada', 'entregue']);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// pedido novo "visto" = alguém abriu o detalhe ou mexeu nele; enquanto não, o bipe se repete
const vistosEquipe = new Set(JSON.parse(localStorage.getItem('adm_vistos') || '[]'));
function marcarVisto(id) { if (!id || vistosEquipe.has(id)) return; vistosEquipe.add(id); localStorage.setItem('adm_vistos', JSON.stringify([...vistosEquipe].slice(-300))); }
const daLojaFiltro = (p) => { const l = qs('[data-filtro-loja]').value; return !l || p.lojas?.slug === l; };
function pedidosNaoVistos() { return pedidos.filter((p) => p.status === 'recebido' && !vistosEquipe.has(p.id) && daLojaFiltro(p)); }

// dia do agendamento em relação a hoje (fuso de Brasília)
const diaChave = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: FUSO });
function diaRelativo(iso) {
  const hoje = diaChave(Date.now()); const alvo = diaChave(iso);
  const dif = Math.round((new Date(alvo + 'T12:00:00Z') - new Date(hoje + 'T12:00:00Z')) / 86400000);
  const hora = horaBR(iso);
  if (dif === 0) return { txt: `hoje ${hora}`, dif };
  if (dif === 1) return { txt: `amanhã ${hora}`, dif };
  if (dif === -1) return { txt: `ontem ${hora}`, dif };
  const dia = new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '').replace(',', '');
  return { txt: `${dia} ${hora}`, dif };
}
const agendadoOutroDia = (p) => !!p.agendado_para && diaRelativo(p.agendado_para).dif > 0;
function tagAgendado(p) {
  if (!p.agendado_para) return '';
  const r = diaRelativo(p.agendado_para);
  return `<span class="tag-ag ${r.dif === 0 ? 'hoje' : ''}">${icone('calendario')} AGENDADO · ${esc(r.txt)}</span>`;
}

async function carregarPedidos() {
  const desde = new Date(); desde.setHours(0, 0, 0, 0); desde.setDate(desde.getDate() - 1);
  const iso = desde.toISOString();
  // criados desde ontem OU agendados de ontem em diante (o cliente agenda até 7 dias à frente)
  const { data, error } = await supabase.from('pedidos').select('*, pedido_itens(*), lojas(nome, slug)')
    .or(`criado_em.gte."${iso}",agendado_para.gte."${iso}"`).order('criado_em', { ascending: false }).limit(300);
  if (error) { toast('Erro ao carregar pedidos: ' + error.message, 'erro'); return; }
  if (!data.length && await acessoPerdido()) return;
  await conferirCancelNoPdv(data);
  const novos = data.filter((p) => p.status === 'recebido' && !vistos.has(p.id));
  if (pedidosCarregados && novos.length) { tocar(); toast(novos.length === 1 ? `Pedido novo: #${novos[0].numero}` : `${novos.length} pedidos novos`); }
  data.forEach((p) => vistos.add(p.id)); pedidosCarregados = true;
  pedidos = data; renderKanban();
  reserva?.atualizar();   // aba Saipos: semáforo, lista para lançar no PDV e modo contingência
  qs('[data-ultima]').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
qs('[data-recarregar]').addEventListener('click', () => { carregarConfig(); carregarPedidos(); });
// lojas no filtro (cada funcionário pode deixar só a loja dele)
async function carregarLojasFiltro() {
  const { data } = await supabase.from('lojas').select('slug, nome').eq('ativo', true).order('ordem');
  lojasAtivas = data || []; renderEstadoLoja();
  const sel = qs('[data-filtro-loja]'); const salvo = localStorage.getItem('ses_admin_loja') || '';
  sel.innerHTML = '<option value="">todas</option>' + lojasAtivas.map((l) => `<option value="${esc(l.slug)}">${esc(l.nome)}</option>`).join('');
  sel.value = salvo;
  sel.onchange = () => { localStorage.setItem('ses_admin_loja', sel.value); renderKanban(); };
}

function assinar() {
  canal = supabase.channel('pedidos-admin').on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => carregarPedidos()).subscribe();
}

function atualizarTitulo() {
  const fech = config?.forcar_fechada; const trav = qs('[data-travados]') && !qs('[data-travados]').hidden; const nov = pedidos.filter((p) => p.status === 'recebido').length;
  document.title = (fech ? 'FECHADA · ' : '') + (trav ? '⚠ ' : nov ? `(${nov}) ` : '') + "Painel · Sesconetto's";
}
function renderKanban() {
  const hoje = diaChave(Date.now());
  for (const [col, sts] of Object.entries(COLUNAS)) {
    let lista = pedidos.filter((p) => sts.includes(p.status) && daLojaFiltro(p));
    if (col === 'finalizados') lista = lista.filter((p) => diaChave(p.atualizado_em) === hoje);
    // agendado para outro dia e já aceito: vai para a faixa "Agendados" (não some, e não fica misturado com o preparo de hoje)
    if (col === 'andamento' || col === 'saida') lista = lista.filter((p) => !agendadoOutroDia(p));
    if (col !== 'finalizados') lista = lista.sort((a, b) => new Date(a.agendado_para || a.criado_em) - new Date(b.agendado_para || b.criado_em));
    const el = qs(`[data-col="${col}"]`);
    qs('[data-cnt]', el).textContent = lista.length || '';
    qs('.cards', el).innerHTML = lista.map(cardPedido).join('') || '<p class="small muted center" style="padding:20px 0">nenhum</p>';
  }
  const ags = pedidos.filter((p) => daLojaFiltro(p) && agendadoOutroDia(p) && !['recebido', 'entregue', 'cancelado'].includes(p.status))
    .sort((a, b) => new Date(a.agendado_para) - new Date(b.agendado_para));
  const fx = qs('[data-agendados-faixa]'); fx.hidden = !ags.length;
  fx.innerHTML = ags.length ? `<b>${icone('calendario')} ${plural(ags.length, 'pedido agendado para outro dia', 'pedidos agendados para outros dias')} · já aceitos, não prepare antes do dia</b><div class="cards">${ags.map(cardPedido).join('')}</div>` : '';
  qs('[data-badge-novos]').textContent = pedidos.filter((p) => p.status === 'recebido').length || '';
  renderTravados();
  atualizarTitulo();
}

function cardPedido(p) {
  const prox = proximoStatus(p);
  const pixPendente = p.pagamento === 'pix' && p.pagamento_status === 'pendente' && p.status !== 'cancelado';
  const itens = (p.pedido_itens || []).map((i) => `${Number(i.quantidade) || 0}× ${i.nome}`).join(' · ');
  const naoVisto = p.status === 'recebido' && !vistosEquipe.has(p.id);
  return `<div class="pedido-card ${p.status === 'recebido' ? 'novo' : ''} ${naoVisto ? 'nao-visto' : ''} ${p.agendado_para ? 'agendado' : ''}" data-abrir="${esc(p.id)}">
    <div class="cab"><span>#${esc(p.numero)} ${esc(p.cliente_nome)}</span><small>${horaBR(p.criado_em)}</small></div>
    ${p.agendado_para ? `<div class="ag-linha">${tagAgendado(p)}</div>` : ''}
    <div class="itens">${esc(itens)}</div>
    <div class="meta"><span><b>${esc(NOME[p.status] || p.status)}</b></span><span>${p.tipo_entrega === 'entrega' ? icone('moto') + ' Entrega' : icone('loja') + ' Retirada'}</span><span>${esc(PAGAMENTOS[p.pagamento]?.rotulo.split(' ')[0] || p.pagamento)}</span><span><b>${brl(p.total)}</b></span></div>
    ${p.lojas ? `<div class="small muted">${icone('loja')} Loja ${esc(p.lojas.nome)}</div>` : ''}
    ${etiquetasIntegracao(p)}${etiquetaCashback(p)}
    ${cancelFalhou(p) ? `<p class="aviso aviso-ic" style="margin-top:6px;border-color:var(--erro)">${icone('alerta')}<span><b>Cancelamento NÃO chegou à Saipos.</b> Cancele no PDV.</span></p>` : ''}
    ${duplicado(p) ? `<p class="aviso aviso-ic aviso-dup" style="margin-top:6px">${icone('alerta')}<span><b>EM DOBRO NA SAIPOS.</b> Cancele um dos dois no PDV.</span></p>` : ''}
    ${taxaAjustavel(p) ? `<p class="small" style="margin-top:6px;color:var(--erro)">${icone('alerta')} Taxa a confirmar (${brl(p.taxa_entrega)})</p>` : ''}
    ${pixPendente && p.status === 'recebido' ? '<p class="small muted" style="margin-top:6px">Aguardando o Pix. Confirme o pagamento antes de aceitar.</p>' : ''}
    <div class="acoes">
      ${pixPendente ? `<button class="btn ${p.status === 'recebido' ? 'btn-acao' : 'btn-outline'}" data-pago="${esc(p.id)}">${icone('check')} Pix recebido</button>` : ''}
      ${taxaAjustavel(p) ? `<button class="btn btn-outline" data-ajustar-taxa="${esc(p.id)}">Ajustar taxa</button>` : ''}
      ${prox && !(pixPendente && p.status === 'recebido') ? `<button class="btn btn-acao" data-st="${prox}" data-id="${esc(p.id)}">${icone(STATUS[prox].icone)} ${esc(acaoRotulo(p, prox))}</button>` : ''}
    </div></div>`;
}
// ---- pedidos travados (o banco já tenta reenviar sozinho; aqui a equipe vê o que continua parado)
const minDesde = (t) => (Date.now() - new Date(t).getTime()) / 60000;
// cancelamento que veio do próprio PDV (webhook CANCELLED gravado em saipos_eventos): não é alarme
const cancelNoPdv = new Set();
async function conferirCancelNoPdv(lista) {
  const ids = lista.filter((p) => p.status === 'cancelado' && p.saipos_status === 'enviado' && /^Cancelamento/i.test(p.saipos_erro || '') && p.cancelado_origem === undefined && !cancelNoPdv.has(p.id)).map((p) => p.id);   // sem a coluna nova (antes da 0018): confere no histórico do webhook
  if (!ids.length) return;
  const { data, error } = await supabase.from('saipos_eventos').select('pedido_id').in('pedido_id', ids).eq('evento', 'CANCELLED');
  if (error) return;   // sem conseguir conferir, o alarme continua (melhor avisar a mais)
  (data || []).forEach((e) => cancelNoPdv.add(e.pedido_id));
}
// cancelado no site depois de entrar na Saipos, e a Saipos recusou o cancelamento (saipos-enviar grava o motivo em saipos_erro)
// 0018: só "Cancelamento…" em saipos_erro é falha; cancelado_origem='saipos' (veio do PDV) nunca é alarme.
// Avisos como "Já estava na Saipos (904)" ou "Na Saipos, aguardando…" num pedido 'enviado' não são erro.
const cancelFalhou = (p) => p.status === 'cancelado' && p.saipos_status === 'enviado' && /^Cancelamento/i.test(p.saipos_erro || '') && p.cancelado_origem !== 'saipos' && !cancelNoPdv.has(p.id);
const duplicado = (p) => /^DUPLICADO/i.test(p.saipos_erro || '');
const taxaAjustavel = (p) => !!p.taxa_a_confirmar && p.tipo_entrega === 'entrega' && !['entregue', 'cancelado'].includes(p.status);
// erro de cadastro (código do item, produto) não se resolve tentando de novo
const erroDeCadastro = (p) => /c[oó]dig|cadastr|integration|n[aã]o (encontrad|mapead)|produto|item/i.test(p.saipos_erro || '');
// pode marcar "lancei no PDV": erro, ou parado em "enviando" há mais de 3 min
const podeLancarManual = (p) => p.status !== 'cancelado' && ['pago', 'na_entrega'].includes(p.pagamento_status) && (p.saipos_status === 'erro' || (p.saipos_status === 'enviando' && minDesde(p.atualizado_em || p.criado_em) > 3));
const cancelVistos = new Set(JSON.parse(localStorage.getItem('adm_cancel_pdv_ok') || '[]'));
function motivoTravado(p) {
  if (duplicado(p) && !cancelVistos.has(p.id + ':dup')) return { msg: p.saipos_erro, acao: 'dup', forte: true };
  if (cancelFalhou(p) && !cancelVistos.has(p.id)) return { msg: `Cancelado no site, mas o cancelamento NÃO chegou à Saipos (${p.saipos_erro}). Cancele no PDV para a cozinha não continuar o preparo.`, acao: 'cancel_pdv' };
  if (p.status === 'cancelado' && p.saipos_status === 'manual' && !cancelVistos.has(p.id)) return { msg: 'Cancelado no site. Este pedido foi lançado à mão no PDV: cancele lá também.', acao: 'cancel_pdv' };
  if (['cancelado', 'entregue'].includes(p.status)) return null;
  if (p.agendado_para && new Date(p.agendado_para) - Date.now() > 60 * 60000) return null; // agendado para daqui a mais de 1 h
  if (p.pagamento_status === 'pendente' && p.pagamento === 'pix' && minDesde(p.criado_em) >= 10)
    return { msg: `Pix sem confirmação há ${Math.round(minDesde(p.criado_em))} min. Enquanto isso o pedido não vai para a Saipos.`, acao: 'pago' };
  if (['pago', 'na_entrega'].includes(p.pagamento_status) && !['enviado', 'manual'].includes(p.saipos_status)) {
    const desde = p.pago_em || p.criado_em;
    const tent = Number(p.saipos_tentativas) || 0;
    // o banco tenta sozinho até 6 vezes; só depois disso a equipe é mandada lançar no PDV
    if (p.saipos_status === 'erro' && tent >= 6) return { msg: `Não entrou na Saipos depois de ${tent} tentativas${p.saipos_erro ? ': ' + p.saipos_erro : ''}. Lance no PDV e toque em "Lancei no PDV".`, acao: 'reenviar' };
    if (p.saipos_status === 'erro' && erroDeCadastro(p)) return { msg: `A Saipos recusou${p.saipos_erro ? ': ' + p.saipos_erro : ''}. Corrija o cadastro do item; o sistema tenta de novo sozinho (${tent} de 6).`, acao: 'reenviar' };
    if (p.saipos_status === 'erro' && tent >= 3) return { msg: `Ainda não entrou na Saipos (${tent} de 6 tentativas${p.saipos_erro ? ': ' + p.saipos_erro : ''}). O sistema está tentando de novo.`, acao: 'reenviar' };
    if (minDesde(desde) >= 3) return { msg: `Ainda não entrou na Saipos (${Math.round(minDesde(desde))} min). O sistema está tentando de novo; se já lançou no PDV, toque em "Lancei no PDV".`, acao: 'reenviar' };
  }
  if (p.saipos_status === 'enviado' && p.status === 'recebido' && p.saipos_enviado_em && minDesde(p.saipos_enviado_em) >= 8)
    return { msg: `Está na Saipos há ${Math.round(minDesde(p.saipos_enviado_em))} min e a loja ainda não aceitou no PDV.` };
  return null;
}
const btnReenviar = (p, cls = 'btn btn-sm') => (reenviando.has(p.id)
  ? `<button class="${cls}" data-reenviar="${esc(p.id)}" disabled aria-busy="true">Reenviando…</button>`
  : `<button class="${cls}" data-reenviar="${esc(p.id)}">${icone('seta-dir')} Reenviar à Saipos</button>`);
const btnManual = (p, cls = 'btn btn-sm btn-outline') => `<button class="${cls}" data-manual="${esc(p.id)}">${icone('check')} Lancei no PDV</button>`;
const travadosAvisados = new Set();
function renderTravados() {
  const lista = pedidos.map((p) => ({ p, m: motivoTravado(p) })).filter((x) => x.m && daLojaFiltro(x.p)).sort((a, b) => (b.m.forte ? 1 : 0) - (a.m.forte ? 1 : 0));
  const box = qs('[data-travados]');
  box.hidden = !lista.length;
  box.innerHTML = lista.length ? `<b>${icone('alerta')} ${plural(lista.length, 'pedido travado', 'pedidos travados')}</b>` + lista.map(({ p, m }) => `
    <div class="travado${m.forte ? ' forte' : ''}"><span><b>#${esc(p.numero)}</b> ${esc(p.cliente_nome || '')}${p.lojas ? ' · ' + esc(p.lojas.nome) : ''} · ${esc(m.msg)}</span>
      <span class="acoes">${m.acao === 'dup' ? `<button class="btn btn-sm btn-outline" data-dup-ok="${esc(p.id)}">Já cancelei um dos dois</button>` : m.acao === 'reenviar' ? `${podeLancarManual(p) ? btnManual(p) : ''}${erroDeCadastro(p) ? '' : btnReenviar(p)}` : m.acao === 'pago' ? `<button class="btn btn-sm btn-outline" data-pago="${esc(p.id)}">Pix recebido</button>` : m.acao === 'cancel_pdv' ? `<button class="btn btn-sm btn-outline" data-cancel-pdv="${esc(p.id)}">Já cancelei no PDV</button>` : ''}<button class="btn btn-sm btn-ghost" data-abrir-travado="${esc(p.id)}">Ver</button></span></div>`).join('') : '';
  const novos = lista.filter(({ p, m }) => !travadosAvisados.has(p.id + (m.forte ? ':dup' : '')));
  if (novos.some(({ m }) => m.forte)) { novos.forEach(({ p, m }) => travadosAvisados.add(p.id + (m.forte ? ':dup' : ''))); tocar(); setTimeout(tocar, 1300); toast('PEDIDO EM DOBRO NA SAIPOS: cancele um dos dois no PDV', 'erro', 12000); return lista.length; }
  if (novos.length) { novos.forEach(({ p, m }) => travadosAvisados.add(p.id + (m.forte ? ':dup' : ''))); tocar(); toast(`Atenção: ${plural(novos.length, 'pedido travado', 'pedidos travados')}`, 'erro'); }
  return lista.length;
}
// a cada minuto reavalia o tempo parado mesmo sem mudança no banco
setInterval(() => { if (pedidos.length) { renderTravados(); atualizarTitulo(); } }, 60000);

// situação do pagamento e do envio ao PDV Saipos
function etiquetasIntegracao(p) {
  const pg = { pendente: ['aguardando pagamento', 'alerta'], pago: ['pago', 'ok'], na_entrega: ['cobrar na entrega', ''], estornado: ['estornado', 'alerta'] }[p.pagamento_status] || [p.pagamento_status, ''];
  const sp = { enviando: ['Saipos: enviando…', ''], enviado: [`Saipos ✓${p.saipos_sale_number ? ' nº ' + p.saipos_sale_number : ''}`, 'ok'], erro: ['Saipos: erro', 'alerta'], manual: ['Saipos: lançado à mão', 'ok'] }[p.saipos_status];
  const pdv = p.status === 'cancelado' && cancelNoPdv.has(p.id) ? '<span class="tag">cancelado no PDV</span>' : '';
  return `<div class="etiquetas"><span class="tag ${pg[1]}">${esc(pg[0])}</span>${sp ? `<span class="tag ${sp[1]}">${esc(sp[0])}</span>` : ''}${pdv}</div>`;
}
// cashback usado no pedido (o total já vem líquido) · etiqueta no card
function etiquetaCashback(p) {
  return Number(p.cashback_usado) > 0 ? `<div class="etiquetas"><span class="tag ok">cashback − ${brl(p.cashback_usado)}</span></div>` : '';
}
const reabrirSeAberto = (id) => { if (qs('#modal-pedido').classList.contains('aberto') && qs('#modal-pedido').dataset.id === id) abrirDetalhe(id); };
async function confirmarPagamento(id) {
  const p = pedidos.find((x) => x.id === id); marcarVisto(id);
  if (!await confirmar(`O Pix${p ? ` de ${brl(p.total)} do pedido #${p.numero} (${p.cliente_nome})` : ' deste pedido'} caiu na conta? Ele será enviado ao PDV Saipos.`, { titulo: 'Confirmar Pix recebido', ok: 'Sim, o Pix caiu' })) return;
  const { error } = await supabase.from('pedidos').update({ pagamento_status: 'pago' }).eq('id', id);
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  toast('Pagamento confirmado. Enviando à Saipos');
  await carregarPedidos(); reabrirSeAberto(id);
}
const reenviando = new Set();
// o reenvio não pegou nenhuma linha: diz por quê (a lista é recarregada em seguida por reenviarSaipos)
async function avisarNaoReenviado(id) {
  const { data: p } = await supabase.from('pedidos').select('numero, saipos_status, saipos_sale_number').eq('id', id).maybeSingle();
  const n = p ? `Pedido #${p.numero}` : 'Este pedido';
  toast(p?.saipos_status === 'manual' ? `${n} já foi lançado à mão no PDV: não foi reenviado, para não entrar em dobro.`
    : p?.saipos_status === 'enviado' ? `${n} já entrou na Saipos${p.saipos_sale_number ? ' (nº ' + p.saipos_sale_number + ')' : ''}: não foi reenviado.`
      : p?.saipos_status === 'enviando' ? `${n} já está sendo enviado à Saipos. Confira em 1 minuto.`
        : `${n} mudou em outro aparelho e não foi reenviado. Confira a situação dele na lista atualizada.`, 'erro', 8000);
}
async function reenviarSaipos(id) {
  if (reenviando.has(id)) return; reenviando.add(id);
  // retorno na hora: o botão vira "Reenviando…" e fica travado até a resposta da Saipos
  qsa(`[data-reenviar="${CSS.escape(id)}"]`).forEach((b) => { b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = 'Reenviando…'; });
  toast('Reenviando à Saipos… a resposta aparece em até 30 s.', 'ok', 5000);
  try {
    // passa por 'erro' antes: preso em 'enviando', só voltar a null não dispararia o envio de novo
    // só mexe em pedido que ainda não entrou: a tela pode estar velha e outro aparelho já ter lançado à mão ('manual')
    const soltar = (campos) => supabase.from('pedidos').update(campos).eq('id', id).or('saipos_status.is.null,saipos_status.in.(erro,enviando)').select('id');
    let { data: d1, error: e1 } = await soltar({ saipos_status: 'erro', saipos_tentativas: 0 });
    // sem permissão para zerar as tentativas: ao menos tira de "enviando"
    if (e1 && e1.code === '42501') ({ data: d1, error: e1 } = await soltar({ saipos_status: 'erro' }));
    if (e1) { toast('Não foi possível reenviar: ' + e1.message, 'erro', 6000); return; }
    if (!d1?.length) { await avisarNaoReenviado(id); return; }
    const { data: d2, error } = await supabase.from('pedidos').update({ saipos_status: null }).eq('id', id).eq('saipos_status', 'erro').select('id');
    if (error) { toast('Não foi possível reenviar: ' + error.message, 'erro', 6000); return; }
    if (!d2?.length) { await avisarNaoReenviado(id); return; }   // mudou entre um passo e outro (entrou na Saipos ou lançaram à mão)
    // espera a resposta real da Saipos (até ~30 s) e mostra o que aconteceu
    let p = null;
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const { data } = await supabase.from('pedidos').select('saipos_status, saipos_erro, saipos_sale_number').eq('id', id).maybeSingle();
      p = data; if (p && p.saipos_status !== 'enviando' && p.saipos_status !== null) break;
    }
    if (p?.saipos_status === 'enviado') toast(`Pedido entrou na Saipos${p.saipos_sale_number ? ' (nº ' + p.saipos_sale_number + ')' : ''}`, 'ok', 5000);
    else if (p?.saipos_status === 'erro') toast('A Saipos recusou de novo' + (p.saipos_erro ? ': ' + p.saipos_erro : '') + (erroDeCadastro(p) ? '. Corrija o cadastro do item ou lance no PDV.' : '. O sistema tenta de novo sozinho; se você lançar no PDV, toque em "Lancei no PDV".'), 'erro', 9000);
    else toast('A Saipos ainda não respondeu. Confira em 1 minuto; se continuar parado, lance no PDV.', 'erro', 8000);
  } finally { reenviando.delete(id); await carregarPedidos(); reabrirSeAberto(id); }
}
// lançado à mão no PDV: grava saipos_status='manual' e o reenvio automático (que só olha 'erro'/'enviando') para
async function lancadoManual(id) {
  const p = pedidos.find((x) => x.id === id); if (!p) return;
  if (!await confirmar(`Você já lançou o pedido #${p.numero} (${p.cliente_nome}, ${brl(p.total)}) no PDV da Saipos?\n\nO site para de tentar enviar este pedido, para ele não entrar em dobro na cozinha.`, { titulo: 'Lancei no PDV', ok: 'Sim, já lancei' })) return;
  const { error } = await supabase.from('pedidos').update({ saipos_status: 'manual' }).eq('id', id);
  if (error) {
    const semMigracao = error.code === '23514' || /check constraint|saipos_status_check/i.test(error.message || '');
    // o banco recusa quando o pedido já entrou na Saipos ("Este pedido já entrou na Saipos (nº …). Não precisa lançar à mão.")
    toast(semMigracao ? 'O banco ainda não aceita "lançado à mão" (falta a atualização do banco). Avise o responsável; até lá, não reenvie este pedido.' : String(error.message || 'Erro ao salvar').replace(/^.*?exception:\s*/i, ''), 'erro', 9000);
    await carregarPedidos(); reabrirSeAberto(id);
    return;
  }
  toast(`Pedido #${p.numero}: lançado à mão no PDV. O site não tenta mais enviar.`, 'ok', 5000);
  await carregarPedidos(); reabrirSeAberto(id);
}
// a equipe corrige a "taxa a confirmar" (função equipe_ajustar_taxa no banco recalcula o total)
async function ajustarTaxa(id) {
  const p = pedidos.find((x) => x.id === id); if (!p) return;
  const txt = prompt(`Pedido #${p.numero}: taxa de entrega correta (R$)`, fmtNumero(p.taxa_entrega)); if (txt === null) return;
  const taxa = lerNumero(txt, 2);
  if (!Number.isFinite(taxa) || taxa < 0 || taxa > 200) { toast('Taxa inválida. Use por exemplo 12,90.', 'erro', 5000); return; }
  if (!await confirmar(`Mudar a taxa do pedido #${p.numero} para ${brl(taxa)}? O total é recalculado.${p.saipos_status === 'enviado' ? '\n\nO pedido já está na Saipos: corrija o valor também no PDV.' : ''}`, { titulo: 'Ajustar taxa', ok: 'Mudar taxa' })) return;
  const { data, error } = await supabase.rpc('equipe_ajustar_taxa', { p_pedido: id, p_taxa: taxa });
  if (error) {
    const semFuncao = error.code === 'PGRST202' || /could not find the function|does not exist/i.test(error.message || '');
    toast(semFuncao ? 'Ajustar taxa ainda não está disponível: a função equipe_ajustar_taxa não existe no banco.' : 'Erro ao ajustar taxa: ' + String(error.message || '').replace(/^.*?exception:\s*/i, ''), 'erro', 8000);
    return;
  }
  toast(`Taxa ajustada para ${brl(data?.taxa_entrega ?? taxa)}${data?.total != null ? ' · total ' + brl(data.total) : ''}`, 'ok', 5000);
  await carregarPedidos(); reabrirSeAberto(id);
}
async function jaCancelouNoPdv(id) {
  const p = pedidos.find((x) => x.id === id);
  if (!await confirmar(`O pedido #${p?.numero ?? ''} já foi cancelado no PDV da Saipos? O aviso some da faixa, mas continua no detalhe do pedido.`, { titulo: 'Já cancelei no PDV', ok: 'Sim, já cancelei' })) return;
  cancelVistos.add(id); localStorage.setItem('adm_cancel_pdv_ok', JSON.stringify([...cancelVistos].slice(-200))); renderTravados(); atualizarTitulo();
}
async function dupResolvido(id) {
  const p = pedidos.find((x) => x.id === id);
  if (!await confirmar(`O pedido #${p?.numero ?? ''} ficou só uma vez no PDV (você cancelou o lançamento em dobro)?`, { titulo: 'Pedido em dobro resolvido', ok: 'Sim, resolvido' })) return;
  cancelVistos.add(id + ':dup'); localStorage.setItem('adm_cancel_pdv_ok', JSON.stringify([...cancelVistos].slice(-200))); renderTravados(); atualizarTitulo();
}
// cliques dos pedidos (cards, faixa de travados e detalhe) num lugar só: sobrevive a cada nova renderização
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-pago],[data-reenviar],[data-ajustar-taxa],[data-manual],[data-cancel-pdv],[data-dup-ok],[data-st],[data-abrir-travado]');
  if (b) {
    ev.stopPropagation(); if (b.disabled) return;
    const d = b.dataset;
    if (d.pago) confirmarPagamento(d.pago); else if (d.ajustarTaxa) ajustarTaxa(d.ajustarTaxa); else if (d.reenviar) reenviarSaipos(d.reenviar);
    else if (d.manual) lancadoManual(d.manual); else if (d.cancelPdv) jaCancelouNoPdv(d.cancelPdv); else if (d.dupOk) dupResolvido(d.dupOk); else if (d.abrirTravado) abrirDetalhe(d.abrirTravado);
    else if (d.st) mudarStatus(d.id, d.st);
    return;
  }
  const c = ev.target.closest('[data-abrir]'); if (c && !ev.target.closest('a,button,input,select')) abrirDetalhe(c.dataset.abrir);
}, true);

function proximoStatus(p) {
  if (p.status === 'no_forno') return p.tipo_entrega === 'entrega' ? 'saiu_entrega' : 'pronto_retirada';
  return PROXIMO[p.status] ?? null;
}
async function mudarStatus(id, status) {
  const p = pedidos.find((x) => x.id === id); if (!p) return;
  marcarVisto(id);
  if (status === 'cancelado') {
    if (['entregue', 'cancelado'].includes(p.status)) return;
    const extras = [
      p.saipos_status === 'enviado' ? 'Ele já está na Saipos: o site pede o cancelamento lá também. Confira no PDV.' : '',
      p.saipos_status === 'manual' ? 'Ele foi lançado à mão no PDV: cancele lá também.' : '',
      p.pagamento_status === 'pago' ? `O Pix de ${brl(p.total)} já foi pago: faça a devolução ao cliente.` : '',
      'O cliente recebe o aviso de cancelamento.',
    ].filter(Boolean).join('\n');
    if (!await confirmar(`Cancelar o pedido #${p.numero} de ${p.cliente_nome} (${brl(p.total)})?\n\n${extras}`, { titulo: `Cancelar o pedido #${p.numero}?`, ok: 'Cancelar pedido', nao: 'Não cancelar', perigo: true })) return;
  } else if (status !== proximoStatus(p)) {
    // pular etapa ou voltar: pede confirmação (cada mudança avisa o cliente; "entregue" credita cashback)
    const fl = fluxoDe(p); const de = fl.indexOf(p.status), para = fl.indexOf(status);
    if (status === p.status) return;
    const voltar = para < de;
    const txt = voltar
      ? `Voltar o pedido #${p.numero} de "${NOME[p.status]}" para "${NOME[status]}"? O cliente recebe aviso.`
      : `Pular etapas do pedido #${p.numero}: de "${NOME[p.status]}" direto para "${NOME[status]}"? O cliente recebe aviso.${status === 'entregue' ? '\n\nAo marcar entregue, o cashback do cliente é creditado.' : ''}`;
    if (!await confirmar(txt, { titulo: voltar ? 'Voltar etapa?' : 'Pular etapas?', ok: voltar ? 'Voltar etapa' : `Marcar "${NOME[status]}"` })) return;
  }
  const { error } = await supabase.from('pedidos').update({ status }).eq('id', id);
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  toast(`#${p.numero} agora: ${NOME[status]}`);
  const estavaNaSaipos = p.saipos_status === 'enviado';
  await carregarPedidos(); reabrirSeAberto(id);
  // cancelou um pedido que já estava na Saipos: confere se o cancelamento chegou lá
  if (status === 'cancelado' && estavaNaSaipos) {
    setTimeout(async () => {
      await carregarPedidos(); const q = pedidos.find((x) => x.id === id);
      if (q && cancelFalhou(q)) { tocar(); toast(`Pedido #${q.numero}: o cancelamento NÃO chegou à Saipos. Cancele no PDV.`, 'erro', 10000); }
      reabrirSeAberto(id);
    }, 8000);
  }
}

// taxa ajustada depois do pedido: a nota que o cliente informou pode não cobrir mais o total
function linhaTroco(p) {
  const nota = Number(p.troco_para), total = Number(p.total); if (!nota) return '';
  if (nota < total) return `<p class="aviso erro aviso-ic destaque-print" style="margin-top:4px">${icone('alerta')}<span><b>Troco a combinar:</b> o cliente disse que paga com ${brl(nota)}, mas o total é ${brl(total)}. Confirme com ele.</span></p>`;
  return `<p class="destaque-print" style="margin-top:4px"><b>TROCO para ${brl(nota)}</b> (${nota > total ? 'levar ' + brl(nota - total) : 'sem troco'})</p>`;
}
function abrirDetalhe(id) {
  const p = pedidos.find((x) => x.id === id); if (!p) return;
  marcarVisto(id);
  const e = p.endereco || {};
  const wa = waLink(p.cliente_telefone, `Olá ${p.cliente_nome}! Aqui é da Sesconetto's. Sobre seu pedido #${p.numero}: `);
  const fluxo = fluxoDe(p); const iAtual = fluxo.indexOf(p.status);
  const prox = proximoStatus(p);
  const pixPendente = p.pagamento === 'pix' && p.pagamento_status === 'pendente' && p.status !== 'cancelado';
  const finalizado = ['entregue', 'cancelado'].includes(p.status);
  const outras = fluxo.filter((s) => s !== p.status && s !== prox);
  const comanda = [
    p.agendado_para ? `<p class="destaque-print">${tagAgendado(p)}</p>` : '',
  ].join('');
  qs('[data-detalhe]').innerHTML = `<div class="detalhe">
    <h2><span class="comanda-num">#${esc(p.numero)}</span> <span class="tag">${esc(NOME[p.status] || p.status)}</span></h2>
    <p class="small muted">${dataHoraBR(p.criado_em)} · ${p.tipo_entrega === 'entrega' ? 'Entrega' : 'Retirada'}${p.lojas ? ` · <b>Loja ${esc(p.lojas.nome)}</b>` : ''}</p>
    ${comanda}
    ${p.status === 'cancelado'
      ? `<p class="aviso aviso-ic" style="margin:10px 0">${icone('alerta')}<span>Pedido cancelado: não pode ser reaberto. Se o cliente ainda quiser, faça um novo pedido.</span></p>`
      : `<ol class="etapas" aria-label="Etapas do pedido">${fluxo.map((s, i) => `<li class="${i < iAtual ? 'feita' : i === iAtual ? 'atual' : ''}"${i === iAtual ? ' aria-current="step"' : ''}>${esc(NOME[s])}</li>`).join('')}</ol>
        ${p.status === 'entregue' ? '' : `<div class="proximo">${pixPendente && p.status === 'recebido'
          ? `<button class="btn btn-lg" data-pago="${esc(p.id)}">${icone('check')} Pix recebido</button><span class="small muted">Confirme o Pix antes de aceitar o pedido.</span>`
          : prox ? `<button class="btn btn-lg" data-st="${prox}" data-id="${esc(p.id)}">${icone(STATUS[prox].icone)} ${esc(acaoRotulo(p, prox))}</button>` : ''}</div>
        ${outras.length ? `<details class="outras"><summary>Corrigir etapa (pular ou voltar)</summary><div class="status-btns">${outras.map((s) => `<button class="btn btn-sm btn-outline" data-st="${s}" data-id="${esc(p.id)}">${esc(NOME[s])}</button>`).join('')}</div></details>` : ''}`}`}
    ${cancelFalhou(p) ? `<p class="aviso aviso-ic" style="margin:10px 0;border-color:var(--erro)">${icone('alerta')}<span><b>O cancelamento NÃO chegou à Saipos.</b> Cancele este pedido no PDV agora, senão a cozinha pode continuar o preparo. Motivo: ${esc(p.saipos_erro)}</span></p>` : ''}
    <div class="grid">
      <div class="bloco"><b>Cliente</b><br>${esc(p.cliente_nome)}<br>${esc(mascaraTelefone(p.cliente_telefone))}<br><a class="btn btn-sm btn-wa no-print" style="margin-top:6px" target="_blank" rel="noopener noreferrer" href="${esc(wa)}">WhatsApp</a></div>
      <div class="bloco"><b>${p.tipo_entrega === 'entrega' ? 'Endereço' : 'Retirada na loja'}</b><br>${p.tipo_entrega === 'entrega' ? `${esc(e.rua)}, ${esc(e.numero)}${e.complemento ? ' - ' + esc(e.complemento) : ''}<br>${esc(e.bairro)}, ${esc(e.cidade)}/${esc(e.uf)}${e.referencia ? '<br>Ref.: ' + esc(e.referencia) : ''}${Number.isFinite(Number(e.distancia_km)) && Number(e.distancia_km) > 0 ? `<br><small>${esc(fmtNumero(Number(e.distancia_km), 1))} km${e.aprox ? ' (aprox.)' : ''}</small>` : ''}` : 'Cliente vem buscar'}</div>
    </div>
    <table><tbody>${(p.pedido_itens || []).map((i) => `<tr><td><b>${Number(i.quantidade) || 0}×</b></td><td>${esc(i.nome)}${i.detalhes?.escolhas?.length ? '<br><small>' + i.detalhes.escolhas.map((x) => esc(x.nome)).join(', ') + '</small>' : ''}${i.detalhes?.observacao ? `<br><small><b>${icone('alerta')} OBS: ${esc(i.detalhes.observacao)}</b></small>` : ''}</td><td style="text-align:right">${brl(i.subtotal)}</td></tr>`).join('')}</tbody></table>
    <div class="totais"><div><span>Subtotal</span><span>${brl(p.subtotal)}</span></div>${Number(p.desconto) ? `<div class="desconto"><span>Desconto ${esc(p.cupom_codigo || '')}</span><span>− ${brl(p.desconto)}</span></div>` : ''}${Number(p.cashback_usado) ? `<div class="desconto"><span>Cashback usado</span><span>− ${brl(p.cashback_usado)}</span></div>` : ''}<div><span>Taxa${p.taxa_a_confirmar ? ' (a confirmar!)' : ''}${taxaAjustavel(p) ? ` <button class="btn btn-sm btn-outline no-print" data-ajustar-taxa="${esc(p.id)}">Ajustar taxa</button>` : ''}</span><span>${brl(p.taxa_entrega)}</span></div><div class="total"><span>Total</span><span>${brl(p.total)}</span></div></div>
    ${p.fidelidade_pct ? `<p class="small muted no-print" style="margin-top:4px">Clube: nível ${esc(p.fidelidade_nivel || '')} (${esc(Number(p.fidelidade_pct))}%) · ${p.cashback_ganho != null ? `cashback creditado ${brl(p.cashback_ganho)}` : `cashback previsto ${brl(Math.floor(Math.max(p.subtotal - p.desconto - (p.cashback_usado || 0), 0) * p.fidelidade_pct) / 100)} (ao entregar)`}</p>` : ''}
    <p style="margin-top:8px"><b>Pagamento:</b> ${esc(PAGAMENTOS[p.pagamento]?.rotulo || p.pagamento)}${p.pagamento_status === 'pago' ? ' (pago)' : ''}</p>
    ${linhaTroco(p)}
    ${etiquetasIntegracao(p)}
    ${duplicado(p) ? `<p class="aviso aviso-ic aviso-dup" style="margin-top:8px">${icone('alerta')}<span><b>${esc(p.saipos_erro)}</b></span></p>`
      : p.saipos_erro && !cancelFalhou(p) && p.saipos_status === 'erro' ? `<p class="aviso aviso-ic no-print" style="margin-top:8px">${icone('alerta')}<span>${esc(p.saipos_erro)}${erroDeCadastro(p) ? ' · Corrija o cadastro do item.' : ''}${(Number(p.saipos_tentativas) || 0) >= 6 ? ' · Lance no PDV.' : ''}</span></p>`
      : p.saipos_erro && !cancelFalhou(p) ? `<p class="small muted no-print" style="margin-top:6px">Saipos: ${esc(p.saipos_erro)}</p>` : ''}
    <div class="acoes no-print" style="margin-top:8px">
      ${pixPendente && p.status !== 'recebido' ? `<button class="btn btn-sm" data-pago="${esc(p.id)}">${icone('check')} Pix recebido</button>` : ''}
      ${['erro', 'enviando'].includes(p.saipos_status) && ['pago', 'na_entrega'].includes(p.pagamento_status) && p.status !== 'cancelado' ? btnReenviar(p, 'btn btn-sm btn-outline') : ''}
      ${podeLancarManual(p) ? btnManual(p) : ''}
    </div>
    ${p.observacoes ? `<p class="aviso aviso-ic" style="margin-top:8px">${icone('nota')}<span><b>OBS:</b> ${esc(p.observacoes)}</span></p>` : ''}
    <p class="small muted historico" style="margin-top:10px">${(p.status_historico || []).map((h) => `${esc(NOME[h.status] || h.status)} ${horaBR(h.em)}`).join(' → ')}</p>
    <div class="acoes no-print"><button class="btn btn-outline" data-imprimir>${icone('impressora')} Imprimir comanda</button><button class="btn btn-outline" data-comanda-pdv="${esc(p.id)}">${icone('nota')} Comanda para o PDV</button></div>
    ${finalizado ? '' : `<div class="zona-cancelar no-print"><small>Cancelar avisa o cliente e não pode ser desfeito.</small><button class="btn btn-sm btn-cancelar" data-st="cancelado" data-id="${esc(p.id)}">${icone('x')} Cancelar pedido</button></div>`}
  </div>`;
  const m = qs('#modal-pedido'); m.dataset.id = id; m.classList.add('aberto');
  renderKanban();   // o card deixa de piscar: alguém já viu
}
document.addEventListener('click', (ev) => { if (ev.target.matches('[data-fechar]') || ev.target.classList.contains('modal-bg')) qs('#modal-pedido').classList.remove('aberto'); });
document.addEventListener('click', (ev) => { if (ev.target.closest('[data-imprimir]')) window.print(); });

// ------------------------------------------------------------------ cardápio
// códigos Saipos de preços apagados: apagar e recolocar o preço de um tamanho não pode perder o código (Bambina viraria Grande)
const COD_APAGADOS = 'adm_cod_saipos_precos';
const codApagados = () => { try { return JSON.parse(localStorage.getItem(COD_APAGADOS) || '{}'); } catch { return {}; } };
function guardarCodApagado(chave, cod) { const m = codApagados(); if (cod) m[chave] = cod; else delete m[chave]; localStorage.setItem(COD_APAGADOS, JSON.stringify(m)); }
// disponível / esgotado: botão grande (44 px) que grava na hora, com "Desfazer" no aviso
const btnDisp = (on) => `<button type="button" class="disp-btn" data-disp aria-pressed="${on ? 'true' : 'false'}">${on ? 'Disponível' : 'Esgotado'}</button>`;
function ligarDisp(raiz, tabela, chave) {
  const gravar = async (b, on) => {
    const tr = b.closest('tr'); const nome = qs('b', tr)?.textContent || '';
    b.disabled = true;
    const { error } = await supabase.from(tabela).update({ disponivel: on }).eq('id', Number(tr.dataset[chave]));
    b.disabled = false;
    if (error) { toast('Erro: ' + erroTxt(error), 'erro', 6000); return; }
    b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.textContent = on ? 'Disponível' : 'Esgotado';
    localStorage.removeItem('ses_cardapio_cache');
    toast(on ? `${nome}: disponível de novo` : `${nome}: esgotado, saiu do site`, on ? 'ok' : 'erro', 6000, { rotulo: 'Desfazer', onClick: () => gravar(b, !on) });
  };
  qsa('[data-disp]', raiz).forEach((b) => b.addEventListener('click', () => gravar(b, b.getAttribute('aria-pressed') !== 'true')));
}
let precosAtuais = {};   // "sabor-tamanho" -> { preco, codigo_saipos }
const erroTxt = (e) => String(e?.message || e || 'falha desconhecida');

async function carregarCardapio() {
  const res = await Promise.all([
    supabase.from('tamanhos').select('*').order('ordem'), supabase.from('sabores').select('*').order('ordem'),
    supabase.from('sabor_precos').select('*'), supabase.from('produtos').select('*').order('ordem')]);
  const falha = res.find((r) => r.error);
  if (falha) { toast('Erro ao carregar o cardápio: ' + erroTxt(falha.error), 'erro', 6000); return; }
  const [{ data: tamanhos }, { data: sabores }, { data: precos }, { data: produtos }] = res;
  precosAtuais = {}; (precos || []).forEach((p) => (precosAtuais[`${p.sabor_id}-${p.tamanho_id}`] = { preco: p.preco, codigo_saipos: p.codigo_saipos || null }));
  qs('[data-sabores]').innerHTML = `<table><thead><tr><th>Situação</th><th>Sabor</th>${tamanhos.map((t) => `<th>${esc(t.nome)}</th>`).join('')}<th></th></tr></thead><tbody>${sabores.map((s) => `<tr data-sabor="${esc(s.id)}">
    <td data-rotulo="Situação">${btnDisp(s.disponivel)}</td>
    <td class="c-nome"><b>${esc(s.nome)}</b><br><small class="muted">${esc(s.tipo)}${s.tags?.length ? ' · ' + esc(s.tags.join(', ')) : ''}${s.codigo_saipos ? ' · Saipos ' + esc(s.codigo_saipos) : ''}</small><br><textarea data-desc rows="2" style="width:100%;min-width:240px;font-size:.8rem;margin-top:4px;border:1px solid var(--linha);border-radius:6px;padding:4px 6px">${esc(s.descricao || '')}</textarea></td>
    ${tamanhos.map((t) => { const pr = precosAtuais[`${s.id}-${t.id}`]; return `<td data-rotulo="${esc(t.nome)}">${(t.grupo === 'calzone') === (s.tipo === 'calzone') ? `<input type="text" inputmode="decimal" data-tam="${esc(t.id)}" data-tam-nome="${esc(t.nome)}" value="${esc(pr ? fmtNumero(pr.preco) : '')}" placeholder="—" style="width:84px"${pr?.codigo_saipos ? ` title="Código Saipos ${esc(pr.codigo_saipos)}"` : ''}>` : '<span class="muted">—</span>'}</td>`; }).join('')}
    <td class="c-salvar"><button class="btn" data-salvar-sabor>Salvar</button></td></tr>`).join('')}</tbody></table>`;
  qsa('[data-salvar-sabor]').forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr'); const id = Number(tr.dataset.sabor);
    // valida tudo antes de gravar qualquer coisa
    const mudancas = [];
    for (const inp of qsa('[data-tam]', tr)) {
      const tid = Number(inp.dataset.tam); const chave = `${id}-${tid}`; const atual = precosAtuais[chave]; const bruto = inp.value.trim();
      if (!bruto) { if (atual) mudancas.push({ tipo: 'apagar', tid, chave, atual, nome: inp.dataset.tamNome }); continue; }
      const preco = lerNumero(bruto, 2);
      if (!(preco > 0)) { toast(`${inp.dataset.tamNome}: preço inválido "${bruto}". Use por exemplo 45,90.`, 'erro', 6000); inp.focus(); return; }
      if (!atual || Number(atual.preco) !== preco) mudancas.push({ tipo: 'gravar', tid, chave, atual, preco, nome: inp.dataset.tamNome });
    }
    const apagarComCod = mudancas.filter((m) => m.tipo === 'apagar' && m.atual.codigo_saipos);
    if (apagarComCod.length && !await confirmar(`Tirar o preço de ${apagarComCod.map((m) => m.nome).join(', ')}? Esse tamanho deixa de ser vendido neste sabor. O código Saipos fica guardado neste aparelho para quando o preço voltar.`, { titulo: 'Tirar preço?', ok: 'Tirar preço' })) return;
    b.disabled = true;
    try {
      // não manda "disponivel": quem esgotou o sabor em outro aparelho não pode ser desfeito por um Salvar de preço
      const { error } = await supabase.from('sabores').update({ descricao: qs('[data-desc]', tr).value.trim() }).eq('id', id);
      if (error) { toast('Erro ao salvar o sabor: ' + erroTxt(error), 'erro', 6000); return; }
      const erros = []; const semCodigo = [];
      for (const m of mudancas) {
        if (m.tipo === 'apagar') {
          const { error: e } = await supabase.from('sabor_precos').delete().match({ sabor_id: id, tamanho_id: m.tid });
          if (e) { erros.push(`${m.nome}: ${erroTxt(e)}`); continue; }
          if (m.atual.codigo_saipos) guardarCodApagado(m.chave, m.atual.codigo_saipos);
          delete precosAtuais[m.chave];
        } else {
          const cod = m.atual?.codigo_saipos || codApagados()[m.chave] || null;
          const linha = { sabor_id: id, tamanho_id: m.tid, preco: m.preco }; if (cod) linha.codigo_saipos = cod;
          const { error: e } = await supabase.from('sabor_precos').upsert(linha);
          if (e) { erros.push(`${m.nome}: ${erroTxt(e)}`); continue; }
          if (cod) guardarCodApagado(m.chave, null); else semCodigo.push(m.nome);
          precosAtuais[m.chave] = { preco: m.preco, codigo_saipos: cod };
        }
      }
      if (erros.length) { toast('Sabor salvo, mas alguns preços falharam: ' + erros.join(' · '), 'erro', 8000); return; }
      localStorage.removeItem('ses_cardapio_cache');
      toast(semCodigo.length ? `Sabor salvo. Atenção: ${semCodigo.join(', ')} sem código Saipos; cadastre o código para não ir errado ao PDV.` : 'Sabor salvo', semCodigo.length ? 'erro' : 'ok', semCodigo.length ? 8000 : 2500);
    } finally { b.disabled = false; }
  }));
  ligarDisp(qs('[data-sabores]'), 'sabores', 'sabor');
  qs('[data-produtos]').innerHTML = `<table><thead><tr><th>Situação</th><th>Produto</th><th>Preço</th><th></th></tr></thead><tbody>${produtos.map((p) => `<tr data-produto="${esc(p.id)}">
    <td data-rotulo="Situação">${btnDisp(p.disponivel)}</td><td class="c-nome"><b>${esc(p.nome)}</b><br><small class="muted">${esc(p.tipo)}${p.codigo_saipos ? ' · Saipos ' + esc(p.codigo_saipos) : ''}</small><br><textarea data-desc rows="2" style="width:100%;min-width:240px;font-size:.8rem;margin-top:4px;border:1px solid var(--linha);border-radius:6px;padding:4px 6px">${esc(p.descricao || '')}</textarea></td>
    <td data-rotulo="Preço"><input type="text" inputmode="decimal" data-preco value="${esc(fmtNumero(p.preco))}" required style="width:90px"></td><td class="c-salvar"><button class="btn" data-salvar-produto>Salvar</button></td></tr>`).join('')}</tbody></table>`;
  qsa('[data-salvar-produto]').forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr'); const inp = qs('[data-preco]', tr); const bruto = inp.value.trim();
    const preco = lerNumero(bruto, 2);
    // preço vazio ou inválido não salva (antes virava R$ 0,00)
    if (!(preco > 0)) { toast(bruto ? `Preço inválido "${bruto}". Use por exemplo 45,90.` : 'Informe o preço do produto.', 'erro', 6000); inp.focus(); return; }
    b.disabled = true;
    const { error } = await supabase.from('produtos').update({ preco, descricao: qs('[data-desc]', tr).value.trim() }).eq('id', Number(tr.dataset.produto));
    b.disabled = false;
    if (error) { toast('Erro ao salvar o produto: ' + erroTxt(error), 'erro', 6000); return; }
    inp.value = fmtNumero(preco); localStorage.removeItem('ses_cardapio_cache'); toast('Produto salvo', 'ok');
  }));
  ligarDisp(qs('[data-produtos]'), 'produtos', 'produto');
}

// ------------------------------------------------------------------ cupons
async function carregarCupons() {
  const { data, error } = await supabase.from('cupons').select('*').order('id', { ascending: false });
  if (error) { toast('Erro ao carregar cupons: ' + error.message, 'erro', 6000); return; }
  qs('[data-cupons]').innerHTML = `<table><thead><tr><th>Ativo</th><th>No site</th><th>Código</th><th>Desconto</th><th>Mínimo</th><th>Usos</th><th>Validade</th><th></th></tr></thead><tbody>${(data || []).map((c) => `<tr data-cupom="${esc(c.id)}">
    <td><input type="checkbox" data-ativo ${c.ativo ? 'checked' : ''}></td><td><input type="checkbox" data-publico ${c.publico ? 'checked' : ''} title="Aparece em Clube e promoções"></td><td><b>${esc(c.codigo)}</b><br><small class="muted">${esc(c.descricao || '')}</small></td>
    <td>${c.tipo === 'percentual' ? esc(fmtNumero(c.valor).replace(/,00$/, '')) + '%' : brl(c.valor)}</td><td>${brl(c.minimo)}</td><td>${esc(Number(c.usos) || 0)}${c.uso_max ? '/' + esc(Number(c.uso_max)) : ''}</td><td>${c.validade ? new Date(c.validade).toLocaleDateString('pt-BR') : '—'}</td>
    <td><button class="btn btn-ghost" data-excluir>excluir</button></td></tr>`).join('')}</tbody></table>`;
  qsa('[data-cupons] [data-ativo]').forEach((c) => c.addEventListener('change', async () => {
    const { error } = await supabase.from('cupons').update({ ativo: c.checked }).eq('id', Number(c.closest('tr').dataset.cupom));
    if (error) { c.checked = !c.checked; toast('Erro ao atualizar o cupom: ' + error.message, 'erro', 6000); return; }
    toast(c.checked ? 'Cupom ativado' : 'Cupom desativado', 'ok', 6000, { rotulo: 'Desfazer', onClick: () => { c.checked = !c.checked; c.dispatchEvent(new Event('change')); } });
  }));
  qsa('[data-cupons] [data-publico]').forEach((c) => c.addEventListener('change', async () => {
    const { error } = await supabase.from('cupons').update({ publico: c.checked }).eq('id', Number(c.closest('tr').dataset.cupom));
    if (error) { c.checked = !c.checked; toast('Erro: ' + error.message, 'erro', 6000); return; }
    toast(c.checked ? 'Cupom aparece no site' : 'Cupom saiu do site');
  }));
  qsa('[data-cupons] [data-excluir]').forEach((b) => b.addEventListener('click', async () => {
    if (!await confirmar(`Excluir o cupom ${b.closest('tr').querySelector('b')?.textContent || ''}? Quem tem o código não consegue mais usar.`, { titulo: 'Excluir cupom?', ok: 'Excluir', perigo: true })) return;
    const { error } = await supabase.from('cupons').delete().eq('id', Number(b.closest('tr').dataset.cupom));
    if (error) { toast('Erro ao excluir: ' + error.message, 'erro', 6000); return; }
    carregarCupons();
  }));
}
qs('[data-form-cupom]').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.target;
  const valor = lerNumero(f.valor.value, 2); const minimo = f.minimo.value.trim() ? lerNumero(f.minimo.value, 2) : 0;
  if (!(valor > 0)) { toast('Valor do desconto inválido. Use por exemplo 10 ou 15,50.', 'erro', 6000); return; }
  if (f.tipo.value === 'percentual' && valor > 100) { toast('Desconto percentual vai até 100%.', 'erro', 6000); return; }
  if (!(minimo >= 0)) { toast('Pedido mínimo inválido. Use por exemplo 50,00.', 'erro', 6000); return; }
  const { error } = await supabase.from('cupons').insert({ codigo: f.codigo.value.trim().toUpperCase(), tipo: f.tipo.value, valor, minimo, uso_max: f.uso_max.value ? Number(f.uso_max.value) : null, validade: f.validade.value ? new Date(f.validade.value + 'T23:59:59').toISOString() : null, descricao: f.descricao.value.trim() || null, publico: f.publico.checked, ativo: true });
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  f.reset(); toast('Cupom criado'); carregarCupons();
});

// ------------------------------------------------------------------ fidelidade (Clube Sesconetto's)
const FID_PADRAO = { ativo: true, validade_dias: 90, min_resgate: 10, max_pct_pedido: 50, niveis: [{ nome: 'Bronze', min_pedidos_90d: 0, pct: 5 }, { nome: 'Prata', min_pedidos_90d: 3, pct: 7 }, { nome: 'Ouro', min_pedidos_90d: 6, pct: 10 }] };
function preencherFidelidade() {
  if (!config) return;
  const fid = { ...FID_PADRAO, ...(config.fidelidade || {}) };
  const f = qs('[data-form-fidelidade]');
  f.elements.ativo.checked = !!fid.ativo;
  f.elements.validade_dias.value = fid.validade_dias; f.elements.min_resgate.value = fmtNumero(fid.min_resgate); f.elements.max_pct_pedido.value = fid.max_pct_pedido;
  qs('[data-niveis]').innerHTML = (fid.niveis || []).map((n, i) => `<div class="linha-campos tres" data-nivel="${i}">
    <div class="campo"><label>Nome</label><input data-n-nome value="${esc(n.nome)}"></div>
    <div class="campo"><label>A partir de (pedidos em 90 dias)</label><input data-n-min type="number" min="0" value="${esc(n.min_pedidos_90d)}"></div>
    <div class="campo"><label>Cashback (%)</label><input data-n-pct type="number" step="0.5" min="0" max="100" value="${esc(n.pct)}"></div></div>`).join('');
  qs('[data-cliente-fid]').innerHTML = '';
}
qs('[data-form-fidelidade]').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.target;
  const niveis = qsa('[data-nivel]').map((d) => ({ nome: qs('[data-n-nome]', d).value.trim(), min_pedidos_90d: Number(qs('[data-n-min]', d).value), pct: Number(qs('[data-n-pct]', d).value) }))
    .filter((n) => n.nome).sort((a, b) => a.min_pedidos_90d - b.min_pedidos_90d);
  if (!niveis.length || niveis[0].min_pedidos_90d !== 0) { toast('O primeiro nível precisa começar em 0 pedidos', 'erro'); return; }
  const minResgate = lerNumero(f.elements.min_resgate.value, 2);
  if (!(minResgate >= 0)) { toast('Mínimo para usar: número inválido (ex.: 9,90).', 'erro', 5000); f.elements.min_resgate.focus(); return; }
  const fidelidade = { ...(config.fidelidade || {}), ativo: f.elements.ativo.checked, validade_dias: Number(f.elements.validade_dias.value), min_resgate: minResgate, max_pct_pedido: Number(f.elements.max_pct_pedido.value), niveis };
  const { error } = await supabase.from('config').update({ fidelidade, atualizado_em: new Date().toISOString() }).eq('id', 1);
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  toast('Fidelidade salva'); qs('[data-ok-fid]').hidden = false; setTimeout(() => (qs('[data-ok-fid]').hidden = true), 2500);
  localStorage.removeItem('ses_cardapio_cache'); await carregarConfig();
});

const TIPO_MOV = { credito: 'Cashback ganho', debito: 'Usado em pedido', estorno_credito: 'Estorno (pedido cancelado)', estorno_debito: 'Devolução (pedido cancelado)', expirado: 'Vencido', ajuste: 'Ajuste da equipe' };
let clienteFid = null;
async function buscarClienteFid(telefone) {
  const { data, error } = await supabase.rpc('fidelidade_cliente', { p_telefone: telefone });
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  clienteFid = data; renderClienteFid();
}
function renderClienteFid() {
  const c = clienteFid; if (!c) return;
  const bloq = c.pin_bloqueado_ate ? ` · <b style="color:var(--erro)">bloqueado até ${horaBR(c.pin_bloqueado_ate)}</b>` : '';
  qs('[data-cliente-fid]').innerHTML = `<div class="detalhe">
    <h3>${esc(c.nome || 'Sem nome')} · ${mascaraTelefone(c.telefone)}</h3>
    <div class="grid">
      <div class="bloco"><b>Saldo</b><br><span style="font-size:1.4rem">${brl(c.saldo)}</span>${Number(c.debito_pendente) ? `<br><small class="muted">débito pendente ${brl(c.debito_pendente)} (abatido no próximo crédito)</small>` : ''}</div>
      <div class="bloco"><b>Nível</b><br>${esc(c.nivel || '—')} (${esc(Number(c.pct))}%) · ${esc(Number(c.pedidos_90d) || 0)} pedido(s) em 90 dias${c.proximo ? `<br><small class="muted">faltam ${esc(Number(c.proximo.faltam))} para ${esc(c.proximo.nome)} (${esc(Number(c.proximo.pct))}%)</small>` : ''}</div>
      <div class="bloco"><b>PIN</b><br>${c.tem_pin ? `criado em ${dataHoraBR(c.pin_criado_em)}${bloq}` : 'ainda não criou'}${c.tem_pin ? `<br><button class="btn btn-sm btn-outline" data-reset-pin style="margin-top:6px">Resetar PIN</button>` : ''}</div>
    </div>
    <form data-form-ajuste class="linha-campos tres" style="margin:10px 0">
      <div class="campo"><label>Ajustar saldo (R$, negativo debita)</label><input name="valor" type="text" required placeholder="ex.: 5,00 ou -5,00"></div>
      <div class="campo"><label>Motivo (obrigatório · <b>o cliente vê este texto</b> no extrato)</label><input name="motivo" required maxlength="120" placeholder="ex.: cortesia pelo atraso"></div>
      <div class="campo" style="align-self:flex-end"><button class="btn btn-sm" type="submit">Ajustar</button></div>
    </form>
    <p class="small muted" style="margin:-4px 0 10px">${icone('alerta')} A descrição do ajuste aparece para o cliente em "Minha conta": escreva como se fosse para ele.</p>
    <table><thead><tr><th>Quando</th><th>Tipo</th><th>Valor</th><th>Restante</th><th>Vence</th><th>Descrição</th></tr></thead><tbody>${(c.movimentos || []).map((m) => `<tr>
      <td>${dataHoraBR(m.criado_em)}</td><td>${esc(TIPO_MOV[m.tipo] || m.tipo)}${m.pedido_numero ? ` #${esc(m.pedido_numero)}` : ''}</td>
      <td style="color:${Number(m.valor) < 0 ? 'var(--erro)' : 'var(--verde-ok)'}">${Number(m.valor) < 0 ? '−' : '+'} ${brl(Math.abs(m.valor))}</td>
      <td>${Number(m.restante) > 0 ? brl(m.restante) : '—'}</td><td>${m.expira_em && Number(m.restante) > 0 ? new Date(m.expira_em).toLocaleDateString('pt-BR') : '—'}</td><td class="small">${esc(m.descricao || '')}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">sem movimentos</td></tr>'}</tbody></table>
  </div>`;
  qs('[data-form-ajuste]').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const f = ev.target; const valor = lerNumero(f.valor.value, 2);
    const motivo = f.motivo.value.trim();
    if (!Number.isFinite(valor) || !valor) { toast('Valor inválido. Use por exemplo 5,00 ou -5,00.', 'erro', 5000); return; }
    if (!await confirmar(`${valor > 0 ? 'Creditar' : 'Debitar'} ${brl(Math.abs(valor))} para ${mascaraTelefone(c.telefone)}?\n\nO cliente vai ver no extrato: "${motivo}"`, { titulo: 'Ajustar saldo', ok: valor > 0 ? 'Creditar' : 'Debitar' })) return;
    const { data, error } = await supabase.rpc('fidelidade_ajustar', { p_telefone: c.telefone, p_valor: valor, p_descricao: f.motivo.value.trim() });
    if (error) { toast('Erro: ' + error.message.replace(/^.*?exception:\s*/i, ''), 'erro'); return; }
    toast(`Saldo ajustado: ${brl(data.saldo)}`); buscarClienteFid(c.telefone);
  });
  qs('[data-reset-pin]')?.addEventListener('click', async () => {
    if (!await confirmar('Apagar o PIN deste cliente? Ele vai criar um novo pelo link de um pedido recente.', { titulo: 'Resetar PIN', ok: 'Apagar PIN' })) return;
    const { error } = await supabase.from('clientes').update({ pin_hash: null, pin_tentativas: 0, pin_bloqueado_ate: null, atualizado_em: new Date().toISOString() }).eq('telefone', c.telefone);
    if (error) { toast('Erro: ' + error.message, 'erro'); return; }
    toast('PIN resetado'); buscarClienteFid(c.telefone);
  });
}
qs('[data-form-busca-cliente]').addEventListener('submit', (ev) => { ev.preventDefault(); buscarClienteFid(ev.target.telefone.value.replace(/\D/g, '')); });

// ------------------------------------------------------------------ alertas no aparelho (Web Push da equipe, migração 0018)
// Pedido que esgotou as tentativas, cancelamento que não chegou e pedido em dobro chegam como notificação,
// mesmo com o painel fechado. Cada aparelho assina uma vez (botão no menu Conta).
const $pushBtn = qs('[data-push-equipe]');
const b64ParaBytes = (b64) => { const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const pushSuportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function regSW() { const r = await navigator.serviceWorker.register('/sw.js', { scope: '/' }); return navigator.serviceWorker.ready.then(() => r); }
async function assinaturaAtual() { if (!pushSuportado()) return null; const r = await navigator.serviceWorker.getRegistration('/'); return r ? r.pushManager.getSubscription() : null; }
const erroRpc = (e) => String(e?.message || e || '').replace(/^.*?exception:\s*/i, '');
async function pintarPush() {
  if (!$pushBtn) return;
  if (!pushSuportado()) { $pushBtn.hidden = false; $pushBtn.disabled = true; $pushBtn.textContent = 'Alertas: este navegador não suporta (no iPhone, instale o app)'; return; }
  const sub = await assinaturaAtual().catch(() => null);
  const ligado = !!sub && localStorage.getItem('adm_push_ok') === sub.endpoint;
  $pushBtn.hidden = false; $pushBtn.disabled = false; $pushBtn.dataset.ligado = ligado ? '1' : '';
  $pushBtn.textContent = ligado ? 'Desligar alertas neste aparelho' : 'Receber alertas neste aparelho';
}
async function assinarPushEquipe() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Sem permissão de notificação. Libere nas configurações do navegador.', 'erro', 7000); return; }
  const reg = await regSW();
  const chave = b64ParaBytes(VAPID_PUBLIC_KEY);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  const { error } = await supabase.rpc('equipe_push_assinar', { p_subscription: sub.toJSON() });
  if (error) {
    const semFuncao = error.code === 'PGRST202' || /could not find the function/i.test(error.message || '');
    toast(semFuncao ? 'Alertas ainda não disponíveis: falta a atualização do banco (0018).' : 'Não foi possível ligar os alertas: ' + erroRpc(error), 'erro', 8000); return;
  }
  localStorage.setItem('adm_push_ok', sub.endpoint);
  toast('Alertas ligados neste aparelho', 'ok', 5000);
}
async function cancelarPushEquipe() {
  const sub = await assinaturaAtual(); if (!sub) { localStorage.removeItem('adm_push_ok'); return; }
  const { error } = await supabase.rpc('equipe_push_cancelar', { p_endpoint: sub.endpoint });
  if (error) { toast('Não foi possível desligar: ' + erroRpc(error), 'erro', 7000); return; }
  localStorage.removeItem('adm_push_ok');
  // a assinatura do navegador pode servir também aos avisos de cliente neste aparelho: só sai do servidor da equipe
  toast('Alertas desligados neste aparelho', 'ok', 4000);
}
$pushBtn?.addEventListener('click', async () => {
  $pushBtn.disabled = true;
  try { if ($pushBtn.dataset.ligado) await cancelarPushEquipe(); else await assinarPushEquipe(); }
  catch (e) { toast('Não foi possível mudar os alertas: ' + erroRpc(e), 'erro', 7000); }
  finally { pintarPush(); }
});
// o navegador trocou o endpoint (aviso do sw.js): reenvia a nova assinatura
navigator.serviceWorker?.addEventListener('message', async (ev) => {
  if (ev.data?.tipo !== 'PUSH_RENOVAR' || !localStorage.getItem('adm_push_ok') || !ev.data.subscription) return;
  const { error } = await supabase.rpc('equipe_push_assinar', { p_subscription: ev.data.subscription });
  if (!error) localStorage.setItem('adm_push_ok', ev.data.subscription.endpoint);
});
pintarPush();

// ------------------------------------------------------------------ central de contingência Saipos (admin/reserva.js)
// reaproveita as regras e as ações daqui (reenviar, "Lancei no PDV", confirmação, som); não grava nada novo no banco
let reserva = null;
try {
  reserva = instalarReserva({ supabase, pedidos: () => pedidos, tocar, confirmar, marcarVisto, daLojaFiltro, cancelFalhou, duplicado, erroDeCadastro, minDesde, btnReenviar, cancelVistos });
} catch (e) { console.error('central Saipos', e); }

// ------------------------------------------------------------------ início
// setTimeout: chamar o supabase dentro do próprio onAuthStateChange pode travar a renovação da sessão
supabase.auth.onAuthStateChange((_e, sessao) => { setTimeout(() => { if (sessao) entrar(sessao); else sair(); }, 0); });
const { data: { session } } = await supabase.auth.getSession();
if (session) entrar(session); else sair();
