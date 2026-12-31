// Painel da equipe: pedidos em tempo real, loja, cardápio e cupons
import { supabase } from './supabase.js';
import { qs, qsa, esc, brl, toast, STATUS, PAGAMENTOS, dataHoraBR, horaBR, whatsappLink, DIAS, DIAS_ORDEM, mascaraTelefone } from '../js/util.js';
import { icone, hidratarIcones } from '../js/icons.js';
import { carregarSite, carregarContatos, carregarAvaliacoes, carregarClientes } from './institucional.js';
import { lerNumero, fmtNumero, waLink } from './num.js';

hidratarIcones();

const $login = qs('#login'), $app = qs('#app'), $formLogin = qs('[data-login]'), $formCodigo = qs('[data-codigo]');
let pedidos = []; let config = null; let somLigado = localStorage.getItem('adm_som') !== '0'; let vistos = new Set(); let canal = null; let timerPoll = null;
let pedidosCarregados = false; let timerReentrar = null; let filaEntrar = Promise.resolve();   // só a primeira carga é silenciosa; as seguintes avisam pedido novo

// ------------------------------------------------------------------ auth
// setTimeout: chamar o supabase dentro do próprio onAuthStateChange pode travar a renovação da sessão
supabase.auth.onAuthStateChange((_e, sessao) => { setTimeout(() => { if (sessao) entrar(sessao); else sair(); }, 0); });
const { data: { session } } = await supabase.auth.getSession();
if (session) entrar(session); else sair();

qs('[data-login]').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target; const erro = qs('[data-erro]', f); erro.hidden = true;
  const { error } = await supabase.auth.signInWithPassword({ email: f.email.value.trim(), password: f.senha.value });
  if (error) { erro.textContent = 'E-mail ou senha incorretos.'; erro.hidden = false; }
});
qsa('[data-sair]').forEach((b) => b.addEventListener('click', () => supabase.auth.signOut()));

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

function sair() { $login.hidden = false; $app.hidden = true; mostrarLogin(false); if (canal) { supabase.removeChannel(canal); canal = null; } clearInterval(timerPoll); clearTimeout(timerReentrar); pedidosCarregados = false; vistos = new Set(); }
// erro de sessão de verdade (token vencido ou inválido) x falha de rede/servidor momentânea
function erroDeSessao(e) { return /^PGRST30[123]$/.test(e?.code || '') || /jwt|token.*(expired|invalid)/i.test(e?.message || ''); }
// entrar() roda no carregamento e a cada evento de sessão; em fila, para duas chamadas não assinarem o canal ao mesmo tempo
function entrar(sessao) { filaEntrar = filaEntrar.then(() => entrarAgora(sessao)).catch((e) => console.error('entrar', e)); return filaEntrar; }
async function entrarAgora(sessao) {
  if (!sessao) return;
  clearTimeout(timerReentrar);
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { $login.hidden = false; $app.hidden = true; mostrarLogin(true); return; }
  // só quem está na tabela "equipe" usa o painel (o banco também bloqueia pelas políticas RLS)
  const { data: ok, error: eEq } = await supabase.rpc('is_equipe');
  if (eEq && !erroDeSessao(eEq)) {
    // internet ou servidor fora do ar por um instante: não desconecta ninguém, tenta de novo
    toast('Sem conexão com o servidor. Tentando de novo em 15 s…', 'erro', 5000);
    if ($app.hidden) { $login.hidden = false; mostrarLogin(false); const er = qs('[data-login] [data-erro]'); er.textContent = 'Sem conexão com o servidor. Tentando de novo…'; er.hidden = false; }
    timerReentrar = setTimeout(async () => { const s = (await supabase.auth.getSession()).data.session; if (s) entrar(s); }, 15000);
    return;
  }
  if (eEq || ok !== true) {
    await supabase.auth.signOut({ scope: 'local' });   // só este aparelho; não derruba a equipe nos outros
    const erro = qs('[data-login] [data-erro]'); erro.textContent = eEq ? 'Sua sessão expirou. Entre de novo.' : 'Este usuário não tem acesso ao painel.'; erro.hidden = false;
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
  timerPoll = setInterval(() => carregarPedidos(), 30000);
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
}));
qs('[data-som]').addEventListener('click', () => { somLigado = !somLigado; localStorage.setItem('adm_som', somLigado ? '1' : '0'); atualizarSom(); if (somLigado) tocar(); });
function atualizarSom() { qs('[data-som]').innerHTML = somLigado ? `${icone('sino')} Som ligado` : `${icone('sino-off')} Som desligado`; }
atualizarSom();
let ctxSom = null;
function tocar() { if (!somLigado) return; try { const ctx = ctxSom || (ctxSom = new (window.AudioContext || window.webkitAudioContext)()); if (ctx.state === 'suspended') ctx.resume(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.connect(g); g.connect(ctx.destination); o.frequency.value = 880; g.gain.value = 0.15; o.start(); o.frequency.setValueAtTime(1175, ctx.currentTime + 0.18); o.stop(ctx.currentTime + 0.4); } catch {} }
// voltou para a aba do painel: busca na hora (com som e aviso se chegou pedido enquanto estava em outra aba)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$app.hidden && pedidosCarregados) carregarPedidos(); });

// ------------------------------------------------------------------ config
async function carregarConfig() {
  const { data, error } = await supabase.from('config').select('*').eq('id', 1).single();
  if (error) { toast('Erro ao carregar config', 'erro'); return; }
  config = data;
  const chk = qs('[data-forcar-fechada]'); chk.checked = !config.forcar_fechada;
  qs('[data-forcar-txt]').textContent = config.forcar_fechada ? 'Loja FECHADA (manual)' : 'Loja aberta (segue horário)';
}
qs('[data-forcar-fechada]').addEventListener('change', async (ev) => {
  const fechar = !ev.target.checked;
  const { error } = await supabase.from('config').update({ forcar_fechada: fechar }).eq('id', 1);
  if (error) toast('Erro ao salvar', 'erro'); else { toast(fechar ? 'Loja fechada para novos pedidos' : 'Loja reaberta'); await carregarConfig(); }
});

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
  for (const d of DIAS_ORDEM) { const a = f.elements['h_' + d + '_ini'].value, b = f.elements['h_' + d + '_fim'].value; if (a && b) horario[d] = [a, b]; }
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

async function carregarPedidos() {
  const desde = new Date(); desde.setHours(0, 0, 0, 0); desde.setDate(desde.getDate() - 1);
  const iso = desde.toISOString();
  // criados desde ontem OU agendados de ontem em diante (o cliente agenda até 7 dias à frente)
  const { data, error } = await supabase.from('pedidos').select('*, pedido_itens(*), lojas(nome, slug)')
    .or(`criado_em.gte."${iso}",agendado_para.gte."${iso}"`).order('criado_em', { ascending: false }).limit(300);
  if (error) { toast('Erro ao carregar pedidos: ' + error.message, 'erro'); return; }
  const novos = data.filter((p) => p.status === 'recebido' && !vistos.has(p.id));
  if (pedidosCarregados && novos.length) { tocar(); toast(`${novos.length} novo(s) pedido(s)!`); }
  data.forEach((p) => vistos.add(p.id)); pedidosCarregados = true;
  pedidos = data; renderKanban();
  qs('[data-ultima]').textContent = new Date().toLocaleTimeString('pt-BR');
}
qs('[data-recarregar]').addEventListener('click', () => carregarPedidos());
qs('[data-agendados]').addEventListener('change', renderKanban);
// lojas no filtro (cada funcionário pode deixar só a loja dele)
async function carregarLojasFiltro() {
  const { data } = await supabase.from('lojas').select('slug, nome').eq('ativo', true).order('ordem');
  const sel = qs('[data-filtro-loja]'); const salvo = localStorage.getItem('ses_admin_loja') || '';
  sel.innerHTML = '<option value="">todas</option>' + (data || []).map((l) => `<option value="${esc(l.slug)}">${esc(l.nome)}</option>`).join('');
  sel.value = salvo;
  sel.onchange = () => { localStorage.setItem('ses_admin_loja', sel.value); renderKanban(); };
}

function assinar() {
  canal = supabase.channel('pedidos-admin').on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => carregarPedidos()).subscribe();
}

function renderKanban() {
  const hoje = new Date().toDateString();
  const mostrarAg = qs('[data-agendados]').checked;
  for (const [col, sts] of Object.entries(COLUNAS)) {
    const loja = qs('[data-filtro-loja]').value;
    let lista = pedidos.filter((p) => sts.includes(p.status) && (!loja || p.lojas?.slug === loja));
    if (col === 'finalizados') lista = lista.filter((p) => new Date(p.atualizado_em).toDateString() === hoje);
    if (!mostrarAg && col !== 'novos') lista = lista.filter((p) => !p.agendado_para || new Date(p.agendado_para).toDateString() === hoje || col === 'finalizados');
    if (col !== 'finalizados') lista = lista.sort((a, b) => new Date(a.agendado_para || a.criado_em) - new Date(b.agendado_para || b.criado_em));
    const el = qs(`[data-col="${col}"]`);
    qs('[data-cnt]', el).textContent = lista.length || '';
    qs('.cards', el).innerHTML = lista.map(cardPedido).join('') || '<p class="small muted center" style="padding:20px 0">nenhum</p>';
  }
  qs('[data-badge-novos]').textContent = pedidos.filter((p) => p.status === 'recebido').length || '';
  const trav = renderTravados();
  document.title = (trav ? '⚠ ' : pedidos.filter((p) => p.status === 'recebido').length ? '● ' : '') + "Painel — Sesconetto's";
  qsa('[data-abrir]').forEach((c) => c.addEventListener('click', (ev) => { if (ev.target.closest('button')) return; abrirDetalhe(c.dataset.abrir); }));
  qsa('[data-st]').forEach((b) => b.addEventListener('click', () => mudarStatus(b.dataset.id, b.dataset.st)));
}

function cardPedido(p) {
  const prox = proximoStatus(p);
  const itens = (p.pedido_itens || []).map((i) => `${Number(i.quantidade) || 0}× ${i.nome}`).join(' · ');
  const ag = p.agendado_para ? `<span>${icone('calendario')} ${dataHoraBR(p.agendado_para)}</span>` : '';
  return `<div class="pedido-card ${p.status === 'recebido' ? 'novo' : ''} ${p.agendado_para ? 'agendado' : ''}" data-abrir="${esc(p.id)}">
    <div class="cab"><span>#${esc(p.numero)} ${esc(p.cliente_nome)}</span><small>${horaBR(p.criado_em)}</small></div>
    <div class="itens">${esc(itens)}</div>
    <div class="meta"><span>${p.tipo_entrega === 'entrega' ? icone('moto') + ' Entrega' : icone('loja') + ' Retirada'}</span><span>${esc(PAGAMENTOS[p.pagamento]?.rotulo.split(' ')[0] || p.pagamento)}</span><span><b>${brl(p.total)}</b></span>${ag}</div>
    ${p.lojas ? `<div class="small muted">${icone('loja')} Loja ${esc(p.lojas.nome)}</div>` : ''}
    ${etiquetasIntegracao(p)}${etiquetaCashback(p)}
    ${cancelFalhou(p) ? `<p class="aviso aviso-ic" style="margin-top:6px;border-color:var(--erro)">${icone('alerta')}<span><b>Cancelamento NÃO chegou à Saipos.</b> Cancele no PDV.</span></p>` : ''}
    ${taxaAjustavel(p) ? `<p class="small" style="margin-top:6px;color:var(--erro)">${icone('alerta')} Taxa a confirmar (${brl(p.taxa_entrega)})</p>` : ''}
    <div class="acoes">
      ${p.pagamento_status === 'pendente' && p.status !== 'cancelado' ? `<button class="btn btn-outline" data-pago="${esc(p.id)}">${icone('check')} Pix recebido</button>` : ''}
      ${taxaAjustavel(p) ? `<button class="btn btn-outline" data-ajustar-taxa="${esc(p.id)}">Ajustar taxa</button>` : ''}
      ${prox ? `<button class="btn" data-st="${prox}" data-id="${esc(p.id)}">${icone(STATUS[prox].icone)} ${STATUS[prox].rotulo}</button>` : ''}
      ${['entregue', 'cancelado'].includes(p.status) ? '' : `<button class="btn btn-ghost" data-st="cancelado" data-id="${esc(p.id)}">Cancelar</button>`}
    </div></div>`;
}
// ---- pedidos travados (o banco já tenta reenviar sozinho; aqui a equipe vê o que continua parado)
const minDesde = (t) => (Date.now() - new Date(t).getTime()) / 60000;
// cancelado no site depois de entrar na Saipos, e a Saipos recusou o cancelamento (saipos-enviar grava o motivo em saipos_erro)
const cancelFalhou = (p) => p.status === 'cancelado' && p.saipos_status === 'enviado' && !!p.saipos_erro;
const taxaAjustavel = (p) => !!p.taxa_a_confirmar && p.tipo_entrega === 'entrega' && !['entregue', 'cancelado'].includes(p.status);
const cancelVistos = new Set(JSON.parse(localStorage.getItem('adm_cancel_pdv_ok') || '[]'));
function motivoTravado(p) {
  if (cancelFalhou(p) && !cancelVistos.has(p.id)) return { msg: `Cancelado no site, mas o cancelamento NÃO chegou à Saipos (${p.saipos_erro}). Cancele no PDV para a cozinha não continuar o preparo.`, acao: 'cancel_pdv' };
  if (['cancelado', 'entregue'].includes(p.status)) return null;
  if (p.agendado_para && new Date(p.agendado_para) - Date.now() > 60 * 60000) return null; // agendado para daqui a mais de 1 h
  if (p.pagamento_status === 'pendente' && p.pagamento === 'pix' && minDesde(p.criado_em) >= 10)
    return { msg: `Pix sem confirmação há ${Math.round(minDesde(p.criado_em))} min. Enquanto isso o pedido não vai para a Saipos.`, acao: 'pago' };
  if (['pago', 'na_entrega'].includes(p.pagamento_status) && p.saipos_status !== 'enviado') {
    const desde = p.pago_em || p.criado_em;
    if (p.saipos_status === 'erro' && (p.saipos_tentativas || 0) >= 3) return { msg: `Não entrou na Saipos depois de 3 tentativas${p.saipos_erro ? ': ' + p.saipos_erro : ''}. Lance no PDV ou reenvie.`, acao: 'reenviar' };
    if (minDesde(desde) >= 3) return { msg: `Ainda não entrou na Saipos (${Math.round(minDesde(desde))} min). O sistema está tentando de novo.`, acao: 'reenviar' };
  }
  if (p.saipos_status === 'enviado' && p.status === 'recebido' && p.saipos_enviado_em && minDesde(p.saipos_enviado_em) >= 8)
    return { msg: `Está na Saipos há ${Math.round(minDesde(p.saipos_enviado_em))} min e a loja ainda não aceitou no PDV.` };
  return null;
}
const travadosAvisados = new Set();
function renderTravados() {
  const loja = qs('[data-filtro-loja]').value;
  const lista = pedidos.map((p) => ({ p, m: motivoTravado(p) })).filter((x) => x.m && (!loja || x.p.lojas?.slug === loja));
  const box = qs('[data-travados]');
  box.hidden = !lista.length;
  box.innerHTML = lista.length ? `<b>${icone('alerta')} ${lista.length === 1 ? '1 pedido travado' : lista.length + ' pedidos travados'}</b>` + lista.map(({ p, m }) => `
    <div class="travado"><span><b>#${esc(p.numero)}</b> ${esc(p.cliente_nome || '')}${p.lojas ? ' · ' + esc(p.lojas.nome) : ''} · ${esc(m.msg)}</span>
      <span class="acoes">${m.acao === 'reenviar' ? `<button class="btn btn-sm" data-reenviar="${esc(p.id)}">Reenviar à Saipos</button>` : m.acao === 'pago' ? `<button class="btn btn-sm btn-outline" data-pago="${esc(p.id)}">Pix recebido</button>` : m.acao === 'cancel_pdv' ? `<button class="btn btn-sm btn-outline" data-cancel-pdv="${esc(p.id)}">Já cancelei no PDV</button>` : ''}<button class="btn btn-sm btn-ghost" data-abrir-travado="${esc(p.id)}">Ver</button></span></div>`).join('') : '';
  qsa('[data-abrir-travado]', box).forEach((b) => b.addEventListener('click', () => abrirDetalhe(b.dataset.abrirTravado)));
  qsa('[data-cancel-pdv]', box).forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Confirma que o pedido já foi cancelado no PDV da Saipos? O aviso continua no detalhe do pedido.')) return;
    cancelVistos.add(b.dataset.cancelPdv); localStorage.setItem('adm_cancel_pdv_ok', JSON.stringify([...cancelVistos].slice(-200))); renderTravados();
  }));
  const novos = lista.filter(({ p }) => !travadosAvisados.has(p.id));
  if (novos.length) { novos.forEach(({ p }) => travadosAvisados.add(p.id)); tocar(); toast(`Atenção: ${novos.length} pedido(s) travado(s)`, 'erro'); }
  return lista.length;
}
// a cada minuto reavalia o tempo parado mesmo sem mudança no banco
setInterval(() => { if (pedidos.length) renderTravados(); }, 60000);

// situação do pagamento e do envio ao PDV Saipos
function etiquetasIntegracao(p) {
  const pg = { pendente: ['aguardando pagamento', 'alerta'], pago: ['pago', 'ok'], na_entrega: ['cobrar na entrega', ''], estornado: ['estornado', 'alerta'] }[p.pagamento_status] || [p.pagamento_status, ''];
  const sp = { enviando: ['Saipos: enviando…', ''], enviado: [`Saipos ✓${p.saipos_sale_number ? ' nº ' + p.saipos_sale_number : ''}`, 'ok'], erro: ['Saipos: erro', 'alerta'] }[p.saipos_status];
  return `<div class="etiquetas"><span class="tag ${pg[1]}">${esc(pg[0])}</span>${sp ? `<span class="tag ${sp[1]}">${esc(sp[0])}</span>` : ''}</div>`;
}
// cashback usado no pedido (o total já vem líquido) — etiqueta no card
function etiquetaCashback(p) {
  return Number(p.cashback_usado) > 0 ? `<div class="etiquetas"><span class="tag ok">cashback − ${brl(p.cashback_usado)}</span></div>` : '';
}
async function confirmarPagamento(id) {
  if (!confirm('Confirma que o Pix deste pedido caiu na conta? Ele será enviado ao PDV Saipos.')) return;
  const { error } = await supabase.from('pedidos').update({ pagamento_status: 'pago' }).eq('id', id);
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  toast('Pagamento confirmado — enviando à Saipos');
  await carregarPedidos();
  if (qs('#modal-pedido').classList.contains('aberto')) abrirDetalhe(id);
}
const reenviando = new Set();
async function reenviarSaipos(id) {
  if (reenviando.has(id)) return; reenviando.add(id);
  try {
    // passa por 'erro' antes: preso em 'enviando', só voltar a null não dispararia o envio de novo
    let { error: e1 } = await supabase.from('pedidos').update({ saipos_status: 'erro', saipos_tentativas: 0 }).eq('id', id);
    // sem permissão para zerar as tentativas: ao menos tira de "enviando"
    if (e1 && e1.code === '42501') ({ error: e1 } = await supabase.from('pedidos').update({ saipos_status: 'erro' }).eq('id', id));
    if (e1) { toast('Não foi possível reenviar: ' + e1.message, 'erro', 6000); return; }
    const { error } = await supabase.from('pedidos').update({ saipos_status: null }).eq('id', id);
    if (error) { toast('Não foi possível reenviar: ' + error.message, 'erro', 6000); return; }
    toast('Reenviando à Saipos…');
    // espera a resposta real da Saipos (até ~30 s) e mostra o que aconteceu
    let p = null;
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const { data } = await supabase.from('pedidos').select('saipos_status, saipos_erro, saipos_sale_number').eq('id', id).maybeSingle();
      p = data; if (p && p.saipos_status !== 'enviando' && p.saipos_status !== null) break;
    }
    await carregarPedidos(); if (qs('#modal-pedido').classList.contains('aberto')) abrirDetalhe(id);
    if (p?.saipos_status === 'enviado') toast(`Pedido entrou na Saipos${p.saipos_sale_number ? ' (nº ' + p.saipos_sale_number + ')' : ''}`, 'ok', 5000);
    else if (p?.saipos_status === 'erro') toast('A Saipos recusou de novo' + (p.saipos_erro ? ': ' + p.saipos_erro : '') + '. Lance no PDV.', 'erro', 8000);
    else toast('A Saipos ainda não respondeu. Confira em 1 minuto; se continuar parado, lance no PDV.', 'erro', 8000);
  } finally { reenviando.delete(id); }
}
// a equipe corrige a "taxa a confirmar" (função equipe_ajustar_taxa no banco recalcula o total)
async function ajustarTaxa(id) {
  const p = pedidos.find((x) => x.id === id); if (!p) return;
  const txt = prompt(`Pedido #${p.numero}: taxa de entrega correta (R$)`, fmtNumero(p.taxa_entrega)); if (txt === null) return;
  const taxa = lerNumero(txt, 2);
  if (!Number.isFinite(taxa) || taxa < 0 || taxa > 200) { toast('Taxa inválida. Use por exemplo 12,90.', 'erro', 5000); return; }
  if (!confirm(`Mudar a taxa do pedido #${p.numero} para ${brl(taxa)}? O total é recalculado.${p.saipos_status === 'enviado' ? '\n\nO pedido já está na Saipos: corrija o valor também no PDV.' : ''}`)) return;
  const { data, error } = await supabase.rpc('equipe_ajustar_taxa', { p_pedido: id, p_taxa: taxa });
  if (error) {
    const semFuncao = error.code === 'PGRST202' || /could not find the function|does not exist/i.test(error.message || '');
    toast(semFuncao ? 'Ajustar taxa ainda não está disponível: a função equipe_ajustar_taxa não existe no banco.' : 'Erro ao ajustar taxa: ' + String(error.message || '').replace(/^.*?exception:\s*/i, ''), 'erro', 8000);
    return;
  }
  toast(`Taxa ajustada para ${brl(data?.taxa_entrega ?? taxa)}${data?.total != null ? ' · total ' + brl(data.total) : ''}`, 'ok', 5000);
  await carregarPedidos(); if (qs('#modal-pedido').classList.contains('aberto')) abrirDetalhe(id);
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-pago],[data-reenviar],[data-ajustar-taxa]'); if (!b) return;
  ev.stopPropagation();
  if (b.dataset.pago) confirmarPagamento(b.dataset.pago); else if (b.dataset.ajustarTaxa) ajustarTaxa(b.dataset.ajustarTaxa); else reenviarSaipos(b.dataset.reenviar);
}, true);

function proximoStatus(p) {
  if (p.status === 'no_forno') return p.tipo_entrega === 'entrega' ? 'saiu_entrega' : 'pronto_retirada';
  return PROXIMO[p.status] ?? null;
}
async function mudarStatus(id, status) {
  if (status === 'cancelado' && !confirm('Cancelar este pedido?')) return;
  const { error } = await supabase.from('pedidos').update({ status }).eq('id', id);
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  toast(`Pedido → ${STATUS[status].rotulo}`);
  await carregarPedidos();
  if (qs('#modal-pedido').classList.contains('aberto')) abrirDetalhe(id);
  // cancelou um pedido que já estava na Saipos: confere se o cancelamento chegou lá
  if (status === 'cancelado' && pedidos.find((x) => x.id === id)?.saipos_status === 'enviado') {
    setTimeout(async () => {
      await carregarPedidos(); const p = pedidos.find((x) => x.id === id);
      if (p && cancelFalhou(p)) { tocar(); toast(`Pedido #${p.numero}: o cancelamento NÃO chegou à Saipos. Cancele no PDV.`, 'erro', 10000); }
      if (qs('#modal-pedido').classList.contains('aberto')) abrirDetalhe(id);
    }, 8000);
  }
}

function abrirDetalhe(id) {
  const p = pedidos.find((x) => x.id === id); if (!p) return;
  const e = p.endereco || {};
  const wa = waLink(p.cliente_telefone, `Olá ${p.cliente_nome}! Aqui é da Sesconetto's. Sobre seu pedido #${p.numero}: `);
  const fluxo = p.tipo_entrega === 'entrega' ? ['recebido', 'confirmado', 'preparando', 'no_forno', 'saiu_entrega', 'entregue'] : ['recebido', 'confirmado', 'preparando', 'no_forno', 'pronto_retirada', 'entregue'];
  qs('[data-detalhe]').innerHTML = `<div class="detalhe">
    <h2>Pedido #${esc(p.numero)} <span class="tag">${esc(STATUS[p.status]?.rotulo)}</span></h2>
    <p class="small muted">${dataHoraBR(p.criado_em)} · ${p.tipo_entrega === 'entrega' ? 'Entrega' : 'Retirada'}${p.lojas ? ` · <b>Loja ${esc(p.lojas.nome)}</b>` : ''}${p.agendado_para ? ` · <b>agendado para ${dataHoraBR(p.agendado_para)}</b>` : ''}</p>
    ${p.status === 'cancelado'
      ? `<p class="aviso aviso-ic" style="margin:10px 0">${icone('alerta')}<span>Pedido cancelado: não pode ser reaberto. Se o cliente ainda quiser, faça um novo pedido.</span></p>`
      : `<div class="status-btns" style="margin:10px 0">${fluxo.map((s) => `<button class="btn btn-sm ${p.status === s ? '' : 'btn-outline'}" data-st="${s}" data-id="${esc(p.id)}">${icone(STATUS[s].icone)} ${STATUS[s].rotulo}</button>`).join('')}<button class="btn btn-sm btn-ghost" data-st="cancelado" data-id="${esc(p.id)}">${icone('x')} Cancelar</button></div>`}
    ${cancelFalhou(p) ? `<p class="aviso aviso-ic" style="margin:10px 0;border-color:var(--erro)">${icone('alerta')}<span><b>O cancelamento NÃO chegou à Saipos.</b> Cancele este pedido no PDV agora, senão a cozinha pode continuar o preparo. Motivo: ${esc(p.saipos_erro)}</span></p>` : ''}
    <div class="grid">
      <div class="bloco"><b>Cliente</b><br>${esc(p.cliente_nome)}<br>${esc(mascaraTelefone(p.cliente_telefone))}<br><a class="btn btn-sm btn-wa no-print" style="margin-top:6px" target="_blank" rel="noopener noreferrer" href="${esc(wa)}">WhatsApp</a></div>
      <div class="bloco"><b>${p.tipo_entrega === 'entrega' ? 'Endereço' : 'Retirada na loja'}</b><br>${p.tipo_entrega === 'entrega' ? `${esc(e.rua)}, ${esc(e.numero)}${e.complemento ? ' - ' + esc(e.complemento) : ''}<br>${esc(e.bairro)}, ${esc(e.cidade)}/${esc(e.uf)}${e.referencia ? '<br>Ref.: ' + esc(e.referencia) : ''}${Number.isFinite(Number(e.distancia_km)) && Number(e.distancia_km) > 0 ? `<br><small>${esc(fmtNumero(Number(e.distancia_km), 1))} km${e.aprox ? ' (aprox.)' : ''}</small>` : ''}` : 'Cliente vem buscar'}</div>
    </div>
    <table><tbody>${(p.pedido_itens || []).map((i) => `<tr><td><b>${Number(i.quantidade) || 0}×</b></td><td>${esc(i.nome)}${i.detalhes?.escolhas?.length ? '<br><small>' + i.detalhes.escolhas.map((x) => esc(x.nome)).join(', ') + '</small>' : ''}${i.detalhes?.observacao ? `<br><small>${icone('alerta')} ${esc(i.detalhes.observacao)}</small>` : ''}</td><td style="text-align:right">${brl(i.subtotal)}</td></tr>`).join('')}</tbody></table>
    <div class="totais"><div><span>Subtotal</span><span>${brl(p.subtotal)}</span></div>${Number(p.desconto) ? `<div class="desconto"><span>Desconto ${esc(p.cupom_codigo || '')}</span><span>− ${brl(p.desconto)}</span></div>` : ''}${Number(p.cashback_usado) ? `<div class="desconto"><span>Cashback usado</span><span>− ${brl(p.cashback_usado)}</span></div>` : ''}<div><span>Taxa${p.taxa_a_confirmar ? ' (a confirmar!)' : ''}${taxaAjustavel(p) ? ` <button class="btn btn-sm btn-outline no-print" data-ajustar-taxa="${esc(p.id)}">Ajustar taxa</button>` : ''}</span><span>${brl(p.taxa_entrega)}</span></div><div class="total"><span>Total</span><span>${brl(p.total)}</span></div></div>
    ${p.fidelidade_pct ? `<p class="small muted" style="margin-top:4px">Clube: nível ${esc(p.fidelidade_nivel || '')} (${esc(Number(p.fidelidade_pct))}%) · ${p.cashback_ganho != null ? `cashback creditado ${brl(p.cashback_ganho)}` : `cashback previsto ${brl(Math.floor(Math.max(p.subtotal - p.desconto - (p.cashback_usado || 0), 0) * p.fidelidade_pct) / 100)} (ao entregar)`}</p>` : ''}
    <p style="margin-top:8px"><b>Pagamento:</b> ${esc(PAGAMENTOS[p.pagamento]?.rotulo || p.pagamento)}${p.troco_para ? ` · troco para ${brl(p.troco_para)} (levar ${brl(p.troco_para - p.total)})` : ''}</p>
    ${etiquetasIntegracao(p)}
    ${p.saipos_erro && !cancelFalhou(p) ? `<p class="aviso aviso-ic" style="margin-top:8px">${icone('alerta')}<span>${esc(p.saipos_erro)}</span></p>` : ''}
    <div class="acoes no-print" style="margin-top:8px">
      ${p.pagamento_status === 'pendente' && p.status !== 'cancelado' ? `<button class="btn btn-sm" data-pago="${esc(p.id)}">${icone('check')} Pix recebido</button>` : ''}
      ${['erro', 'enviando'].includes(p.saipos_status) && ['pago', 'na_entrega'].includes(p.pagamento_status) && p.status !== 'cancelado' ? `<button class="btn btn-sm btn-outline" data-reenviar="${esc(p.id)}">${icone('seta-dir')} Reenviar à Saipos</button>` : ''}
    </div>
    ${p.observacoes ? `<p class="aviso aviso-ic" style="margin-top:8px">${icone('nota')}<span>${esc(p.observacoes)}</span></p>` : ''}
    <p class="small muted" style="margin-top:10px">${(p.status_historico || []).map((h) => `${esc(STATUS[h.status]?.rotulo || h.status)} ${horaBR(h.em)}`).join(' → ')}</p>
    <div class="acoes no-print"><button class="btn btn-outline" data-imprimir>${icone('impressora')} Imprimir</button></div>
  </div>`;
  qsa('#modal-pedido [data-st]').forEach((b) => b.addEventListener('click', () => mudarStatus(b.dataset.id, b.dataset.st)));
  qs('#modal-pedido').classList.add('aberto');
}
document.addEventListener('click', (ev) => { if (ev.target.matches('[data-fechar]') || ev.target.classList.contains('modal-bg')) qs('#modal-pedido').classList.remove('aberto'); });
document.addEventListener('click', (ev) => { if (ev.target.closest('[data-imprimir]')) window.print(); });

// ------------------------------------------------------------------ cardápio
// códigos Saipos de preços apagados: apagar e recolocar o preço de um tamanho não pode perder o código (Bambina viraria Grande)
const COD_APAGADOS = 'adm_cod_saipos_precos';
const codApagados = () => { try { return JSON.parse(localStorage.getItem(COD_APAGADOS) || '{}'); } catch { return {}; } };
function guardarCodApagado(chave, cod) { const m = codApagados(); if (cod) m[chave] = cod; else delete m[chave]; localStorage.setItem(COD_APAGADOS, JSON.stringify(m)); }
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
  qs('[data-sabores]').innerHTML = `<table><thead><tr><th>Disp.</th><th>Sabor</th>${tamanhos.map((t) => `<th>${esc(t.nome)}</th>`).join('')}<th></th></tr></thead><tbody>${sabores.map((s) => `<tr data-sabor="${esc(s.id)}">
    <td><input type="checkbox" data-disp ${s.disponivel ? 'checked' : ''}></td>
    <td><b>${esc(s.nome)}</b><br><small class="muted">${esc(s.tipo)}${s.tags?.length ? ' · ' + esc(s.tags.join(', ')) : ''}${s.codigo_saipos ? ' · Saipos ' + esc(s.codigo_saipos) : ''}</small><br><textarea data-desc rows="2" style="width:100%;min-width:240px;font-size:.8rem;margin-top:4px;border:1px solid var(--linha);border-radius:6px;padding:4px 6px">${esc(s.descricao || '')}</textarea></td>
    ${tamanhos.map((t) => { const pr = precosAtuais[`${s.id}-${t.id}`]; return `<td>${(t.grupo === 'calzone') === (s.tipo === 'calzone') ? `<input type="text" inputmode="decimal" data-tam="${esc(t.id)}" data-tam-nome="${esc(t.nome)}" value="${esc(pr ? fmtNumero(pr.preco) : '')}" placeholder="—" style="width:84px"${pr?.codigo_saipos ? ` title="Código Saipos ${esc(pr.codigo_saipos)}"` : ''}>` : '<span class="muted">—</span>'}</td>`; }).join('')}
    <td><button class="btn" data-salvar-sabor>Salvar</button></td></tr>`).join('')}</tbody></table>`;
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
    if (apagarComCod.length && !confirm(`Tirar o preço de ${apagarComCod.map((m) => m.nome).join(', ')}? Esse tamanho deixa de ser vendido neste sabor. O código Saipos fica guardado neste aparelho para quando o preço voltar.`)) return;
    b.disabled = true;
    try {
      const { error } = await supabase.from('sabores').update({ disponivel: qs('[data-disp]', tr).checked, descricao: qs('[data-desc]', tr).value.trim() }).eq('id', id);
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
  qsa('[data-sabores] [data-disp]').forEach((c) => c.addEventListener('change', async () => {
    const tr = c.closest('tr'); const { error } = await supabase.from('sabores').update({ disponivel: c.checked }).eq('id', Number(tr.dataset.sabor));
    if (error) { c.checked = !c.checked; toast('Erro: ' + erroTxt(error), 'erro', 6000); return; }
    toast(c.checked ? 'Disponível' : 'Esgotado', 'ok');
  }));
  qs('[data-produtos]').innerHTML = `<table><thead><tr><th>Disp.</th><th>Produto</th><th>Preço</th><th></th></tr></thead><tbody>${produtos.map((p) => `<tr data-produto="${esc(p.id)}">
    <td><input type="checkbox" data-disp ${p.disponivel ? 'checked' : ''}></td><td><b>${esc(p.nome)}</b><br><small class="muted">${esc(p.tipo)}${p.codigo_saipos ? ' · Saipos ' + esc(p.codigo_saipos) : ''}</small><br><textarea data-desc rows="2" style="width:100%;min-width:240px;font-size:.8rem;margin-top:4px;border:1px solid var(--linha);border-radius:6px;padding:4px 6px">${esc(p.descricao || '')}</textarea></td>
    <td><input type="text" inputmode="decimal" data-preco value="${esc(fmtNumero(p.preco))}" required style="width:90px"></td><td><button class="btn" data-salvar-produto>Salvar</button></td></tr>`).join('')}</tbody></table>`;
  qsa('[data-salvar-produto]').forEach((b) => b.addEventListener('click', async () => {
    const tr = b.closest('tr'); const inp = qs('[data-preco]', tr); const bruto = inp.value.trim();
    const preco = lerNumero(bruto, 2);
    // preço vazio ou inválido não salva (antes virava R$ 0,00)
    if (!(preco > 0)) { toast(bruto ? `Preço inválido "${bruto}". Use por exemplo 45,90.` : 'Informe o preço do produto.', 'erro', 6000); inp.focus(); return; }
    b.disabled = true;
    const { error } = await supabase.from('produtos').update({ disponivel: qs('[data-disp]', tr).checked, preco, descricao: qs('[data-desc]', tr).value.trim() }).eq('id', Number(tr.dataset.produto));
    b.disabled = false;
    if (error) { toast('Erro ao salvar o produto: ' + erroTxt(error), 'erro', 6000); return; }
    inp.value = fmtNumero(preco); localStorage.removeItem('ses_cardapio_cache'); toast('Produto salvo', 'ok');
  }));
  qsa('[data-produtos] [data-disp]').forEach((c) => c.addEventListener('change', async () => {
    const tr = c.closest('tr'); const { error } = await supabase.from('produtos').update({ disponivel: c.checked }).eq('id', Number(tr.dataset.produto));
    if (error) { c.checked = !c.checked; toast('Erro: ' + erroTxt(error), 'erro', 6000); return; }
    toast(c.checked ? 'Disponível' : 'Esgotado', 'ok');
  }));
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
    toast(c.checked ? 'Cupom ativado' : 'Cupom desativado');
  }));
  qsa('[data-cupons] [data-publico]').forEach((c) => c.addEventListener('change', async () => {
    const { error } = await supabase.from('cupons').update({ publico: c.checked }).eq('id', Number(c.closest('tr').dataset.cupom));
    if (error) { c.checked = !c.checked; toast('Erro: ' + error.message, 'erro', 6000); return; }
    toast(c.checked ? 'Cupom aparece no site' : 'Cupom saiu do site');
  }));
  qsa('[data-cupons] [data-excluir]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Excluir cupom?')) return;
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
  f.elements.validade_dias.value = fid.validade_dias; f.elements.min_resgate.value = fid.min_resgate; f.elements.max_pct_pedido.value = fid.max_pct_pedido;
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
  const fidelidade = { ...(config.fidelidade || {}), ativo: f.elements.ativo.checked, validade_dias: Number(f.elements.validade_dias.value), min_resgate: Number(f.elements.min_resgate.value), max_pct_pedido: Number(f.elements.max_pct_pedido.value), niveis };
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
    <p class="small muted" style="margin:-4px 0 10px">${icone('alerta')} A descrição do ajuste aparece para o cliente em "Minha conta" — escreva como se fosse para ele.</p>
    <table><thead><tr><th>Quando</th><th>Tipo</th><th>Valor</th><th>Restante</th><th>Vence</th><th>Descrição</th></tr></thead><tbody>${(c.movimentos || []).map((m) => `<tr>
      <td>${dataHoraBR(m.criado_em)}</td><td>${esc(TIPO_MOV[m.tipo] || m.tipo)}${m.pedido_numero ? ` #${esc(m.pedido_numero)}` : ''}</td>
      <td style="color:${Number(m.valor) < 0 ? 'var(--erro)' : 'var(--verde-ok)'}">${Number(m.valor) < 0 ? '−' : '+'} ${brl(Math.abs(m.valor))}</td>
      <td>${Number(m.restante) > 0 ? brl(m.restante) : '—'}</td><td>${m.expira_em && Number(m.restante) > 0 ? new Date(m.expira_em).toLocaleDateString('pt-BR') : '—'}</td><td class="small">${esc(m.descricao || '')}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">sem movimentos</td></tr>'}</tbody></table>
  </div>`;
  qs('[data-form-ajuste]').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const f = ev.target; const valor = lerNumero(f.valor.value, 2);
    const motivo = f.motivo.value.trim();
    if (!Number.isFinite(valor) || !valor) { toast('Valor inválido. Use por exemplo 5,00 ou -5,00.', 'erro', 5000); return; }
    if (!confirm(`${valor > 0 ? 'Creditar' : 'Debitar'} ${brl(Math.abs(valor))} para ${mascaraTelefone(c.telefone)}?\n\nO cliente vai ver no extrato: "${motivo}"`)) return;
    const { data, error } = await supabase.rpc('fidelidade_ajustar', { p_telefone: c.telefone, p_valor: valor, p_descricao: f.motivo.value.trim() });
    if (error) { toast('Erro: ' + error.message.replace(/^.*?exception:\s*/i, ''), 'erro'); return; }
    toast(`Saldo ajustado: ${brl(data.saldo)}`); buscarClienteFid(c.telefone);
  });
  qs('[data-reset-pin]')?.addEventListener('click', async () => {
    if (!confirm('Apagar o PIN deste cliente? Ele vai criar um novo pelo link de um pedido recente.')) return;
    const { error } = await supabase.from('clientes').update({ pin_hash: null, pin_tentativas: 0, pin_bloqueado_ate: null, atualizado_em: new Date().toISOString() }).eq('telefone', c.telefone);
    if (error) { toast('Erro: ' + error.message, 'erro'); return; }
    toast('PIN resetado'); buscarClienteFid(c.telefone);
  });
}
qs('[data-form-busca-cliente]').addEventListener('submit', (ev) => { ev.preventDefault(); buscarClienteFid(ev.target.telefone.value.replace(/\D/g, '')); });
