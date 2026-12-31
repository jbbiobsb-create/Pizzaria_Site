// Painel: área institucional (banners, eventos, reservas/TagMe, contatos e leads, gift cards, avaliações)
import { supabase } from './supabase.js';
import { qs, qsa, esc, brl, toast, dataHoraBR, mascaraTelefone } from '../js/util.js';
import { waLink } from './num.js';
import { IMAGENS_SITE } from '../js/conteudo.js';

const TIPOS = { evento: 'Evento', empresa: 'Empresa', giftcard: 'Gift card', trabalhe: 'Trabalhe conosco', contato: 'Contato' };
const STATUS_CT = { novo: 'Novo', em_andamento: 'Em andamento', concluido: 'Concluído', arquivado: 'Arquivado' };
const IMG_OK = /^https:\/\/\S+$|^\/?img\/[\w./-]+$/i;
const LINK_OK = /^https:\/\/\S+$|^\/?[a-z0-9._#?=&/-]*$/i;

// datetime-local <-> ISO
const paraLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const deLocal = (v) => (v ? new Date(v).toISOString() : null);

// ------------------------------------------------------------------ upload de imagem (bucket público "site")
async function enviarImagem(arquivo) {
  if (!arquivo) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type)) throw new Error('Use JPG, PNG ou WebP.');
  if (arquivo.size > 5 * 1024 * 1024) throw new Error('Imagem acima de 5 MB.');
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[arquivo.type];
  const nome = `${Date.now()}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}.${ext}`;
  const { error } = await supabase.storage.from('site').upload(nome, arquivo, { contentType: arquivo.type, cacheControl: '31536000', upsert: false });
  if (error) throw new Error('Falha no envio da imagem: ' + error.message);
  return supabase.storage.from('site').getPublicUrl(nome).data.publicUrl;
}
function ligarUpload(form) {
  const arq = form.querySelector('[data-arquivo]'); const url = form.elements.imagem_url; const prev = form.querySelector('[data-preview]');
  const pintar = () => { prev.innerHTML = IMG_OK.test(url.value.trim()) ? `<img src="${esc(url.value.trim())}" alt="">` : ''; };
  url.addEventListener('input', pintar);
  arq.addEventListener('change', async () => {
    const f = arq.files[0]; if (!f) return;
    arq.disabled = true; prev.textContent = 'Enviando…';
    try { url.value = await enviarImagem(f); pintar(); toast('Imagem enviada'); }
    catch (e) { prev.textContent = ''; toast(e.message, 'erro', 4000); }
    finally { arq.disabled = false; arq.value = ''; }
  });
  form._pintar = pintar;
}

// ------------------------------------------------------------------ aba Site
let configAtual = null;
// sem os dados na tela, salvar gravaria campos vazios por cima do que está no site: os formulários só liberam depois da carga
let siteCarregado = false, cargaSite = 0;
function travarSite(ok, msgErro = '') {
  siteCarregado = ok;
  const btn = qs('[data-form-reservas] [type="submit"]'); if (btn) btn.disabled = !ok;
  const ex = qs('[data-form-exemplos]'); if (ex) ex.mostrar_exemplos.disabled = !ok;
  qs('[data-site-erro]').hidden = !msgErro; qs('[data-site-erro-txt]').textContent = msgErro;
}
qs('[data-site-tentar]')?.addEventListener('click', () => carregarSite());
export async function carregarSite() {
  const n = ++cargaSite; travarSite(false);
  const [{ data: c, error: eC }, { data: lojas, error: eL }] = await Promise.all([
    supabase.from('config').select('institucional').eq('id', 1).single(), supabase.from('lojas').select('slug, nome').order('ordem')]);
  if (n !== cargaSite) return;   // abriram a aba de novo: vale a carga mais recente
  if (eC || eL) { travarSite(false, `Não foi possível carregar os dados do site (${(eC || eL).message}). Salvar fica bloqueado para não apagar o que já está no ar.`); return; }
  configAtual = c?.institucional || {};
  const f = qs('[data-form-reservas]');
  f.link_reservas.value = configAtual.link_reservas || '';
  f.texto_reservas.value = configAtual.texto_reservas || '';
  f.vagas_abertas.checked = configAtual.vagas_abertas !== false;
  f.link_eventos.value = configAtual.link_eventos || '';
  f.link_curso.value = configAtual.link_curso || '';
  f.linktree.value = configAtual.linktree || '';
  const ll = configAtual.lojas || {};
  qs('[data-links-lojas]').innerHTML = (lojas || []).map((l) => {
    const x = ll[l.slug] || {}; const k = esc(l.slug);
    return `<fieldset class="painel" data-loja-links="${k}" style="margin-bottom:10px;padding:12px">
      <legend><b>${esc(l.nome)}</b></legend>
      <div class="linha-campos">
        <div class="campo"><label>Reserva (TagMe)</label><input name="reserva" type="url" value="${esc(x.reserva || '')}" placeholder="https://usetag.me/..."></div>
        <div class="campo"><label>Como chegar (Google Maps)</label><input name="mapa" type="url" value="${esc(x.mapa || '')}" placeholder="https://maps.app.goo.gl/..."></div>
      </div>
      <div class="linha-campos">
        <div class="campo"><label>WhatsApp do delivery</label><input name="whatsapp" inputmode="tel" value="${esc(x.whatsapp || '')}" placeholder="5561999999999"></div>
        <div class="campo"><label>Apelido (opcional)</label><input name="apelido" maxlength="30" value="${esc(x.apelido || '')}" placeholder="Ex.: Sudoeste"></div>
      </div>
    </fieldset>`;
  }).join('') || '<p class="muted small">Nenhuma loja cadastrada.</p>';
  const fx = qs('[data-form-exemplos]'); if (fx) fx.mostrar_exemplos.checked = configAtual.mostrar_exemplos === true;   // o site só mostra exemplos com true (js/hero.js)
  travarSite(true);
  pintarImagens();
  await Promise.all([listarBanners(), listarEventos()]);
}

// grava só uma chave de config.institucional, relendo o valor atual do banco antes (não apaga o que outra aba salvou)
async function salvarInstitucional(mudar, msg) {
  const { data: c, error: e1 } = await supabase.from('config').select('institucional').eq('id', 1).single();
  if (e1) { toast('Erro: ' + e1.message, 'erro'); return false; }
  const institucional = mudar({ ...(c?.institucional || {}) });
  const { error } = await supabase.from('config').update({ institucional }).eq('id', 1);
  if (error) { toast('Erro: ' + error.message, 'erro'); return false; }
  configAtual = institucional; if (msg) toast(msg); return true;
}
qs('[data-form-exemplos]')?.addEventListener('change', async (ev) => {
  const chk = ev.target; const v = chk.checked;
  // falhou: o botão volta a mostrar o que está valendo no site
  if (!(await salvarInstitucional((x) => ({ ...x, mostrar_exemplos: v }), v ? 'Exemplos ligados' : 'Exemplos desligados'))) chk.checked = !v;
});

// ------------------------------------------------------------------ imagens do site (config.institucional.imagens)
function pintarImagens() {
  const box = qs('[data-imagens-site]'); if (!box) return;
  const atuais = configAtual?.imagens || {};
  box.innerHTML = IMAGENS_SITE.map(([slot, rotulo, padrao]) => {
    const u = atuais[slot]; const trocada = u && IMG_OK.test(u);
    return `<div class="img-slot" data-slot="${esc(slot)}">
      <img src="${esc(trocada ? u : '/' + padrao.replace(/^\//, ''))}" alt="" loading="lazy">
      <div><b>${esc(rotulo)}</b><small class="muted">${trocada ? 'Foto trocada' : 'Foto original'}</small>
        <div class="botoes"><label class="btn btn-sm">Trocar foto<input type="file" accept="image/jpeg,image/png,image/webp" data-trocar hidden></label>
        ${trocada ? '<button type="button" class="btn btn-sm btn-ghost" data-original>Voltar à original</button>' : ''}</div></div>
    </div>`;
  }).join('');
  qsa('[data-trocar]', box).forEach((inp) => inp.addEventListener('change', async () => {
    const slot = inp.closest('[data-slot]').dataset.slot; const f = inp.files[0]; if (!f) return;
    inp.disabled = true; toast('Enviando foto…');
    try {
      const url = await enviarImagem(f);
      if (await salvarInstitucional((x) => ({ ...x, imagens: { ...(x.imagens || {}), [slot]: url } }), 'Foto trocada. Ela aparece no site em instantes.')) pintarImagens();
    } catch (e) { toast(e.message, 'erro', 4000); } finally { inp.disabled = false; inp.value = ''; }
  }));
  qsa('[data-original]', box).forEach((b) => b.addEventListener('click', async () => {
    const slot = b.closest('[data-slot]').dataset.slot;
    if (await salvarInstitucional((x) => { const im = { ...(x.imagens || {}) }; delete im[slot]; return { ...x, imagens: im }; }, 'Foto original de volta')) pintarImagens();
  }));
}

qs('[data-form-reservas]')?.addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.target; if (!siteCarregado) return;
  const link = f.link_reservas.value.trim();
  const ok = (u) => !u || /^https:\/\/[^\s"'<>]+$/i.test(u);
  const gerais = { link_reservas: link, link_eventos: f.link_eventos.value.trim(), link_curso: f.link_curso.value.trim(), linktree: f.linktree.value.trim() };
  if (!Object.values(gerais).every(ok)) { toast('Os links precisam começar com https://', 'erro'); return; }
  const lojas = {};
  for (const fs of qsa('[data-loja-links]', f)) {
    const v = (n) => fs.querySelector(`[name="${n}"]`).value.trim();
    const item = { reserva: v('reserva'), mapa: v('mapa'), whatsapp: v('whatsapp').replace(/\D/g, ''), apelido: v('apelido').slice(0, 30) };
    if (!ok(item.reserva) || !ok(item.mapa)) { toast(`Links da loja ${fs.querySelector('legend').textContent} precisam começar com https://`, 'erro'); return; }
    if (item.whatsapp && !/^55\d{10,11}$/.test(item.whatsapp)) { toast(`WhatsApp da loja ${fs.querySelector('legend').textContent}: use 55 + DDD + número`, 'erro'); return; }
    lojas[fs.dataset.lojaLinks] = item;
  }
  // relê o banco antes de gravar e muda só os campos deste formulário: fotos, exemplos e lojas
  // que não aparecem aqui (salvos em outra aba ou aparelho) continuam como estão
  const texto_reservas = f.texto_reservas.value.trim().slice(0, 300), vagas_abertas = f.vagas_abertas.checked;
  const btn = qs('[type="submit"]', f); if (btn) btn.disabled = true;
  try {
    await salvarInstitucional((x) => ({ ...x, ...gerais, lojas: { ...(x.lojas || {}), ...lojas }, texto_reservas, vagas_abertas }), 'Links e reservas salvos');
  } finally { if (btn) btn.disabled = !siteCarregado; }
});

// banners
async function listarBanners() {
  const { data, error } = await supabase.from('banners').select('*').order('ordem').order('id', { ascending: false });
  if (error) { toast('Erro ao carregar banners', 'erro'); return; }
  const agora = Date.now();
  qs('[data-banners-lista]').innerHTML = (data || []).length ? `<table><thead><tr><th>Ativo</th><th>Imagem</th><th>Banner</th><th>Período</th><th>Ordem</th><th></th></tr></thead><tbody>${data.map((b) => {
    const fora = (b.inicio && new Date(b.inicio) > agora) || (b.fim && new Date(b.fim) < agora);
    return `<tr data-id="${esc(b.id)}">
      <td><input type="checkbox" data-ativo ${b.ativo ? 'checked' : ''}></td>
      <td>${b.imagem_url ? `<img class="mini" src="${esc(b.imagem_url)}" alt="">` : '<span class="muted small">sem foto</span>'}</td>
      <td><b>${esc(b.titulo)}</b>${b.subtitulo ? `<br><small class="muted">${esc(b.subtitulo)}</small>` : ''}${b.link ? `<br><small>→ ${esc(b.link)}</small>` : ''}</td>
      <td><small>${b.inicio ? dataHoraBR(b.inicio) : 'já'} até ${b.fim ? dataHoraBR(b.fim) : 'sem fim'}</small>${fora ? '<br><span class="tag alerta">fora do período</span>' : ''}</td>
      <td><input type="number" data-ordem value="${esc(b.ordem)}" style="width:64px"></td>
      <td><button class="btn btn-ghost" data-editar>editar</button><button class="btn btn-ghost" data-excluir>excluir</button></td></tr>`;
  }).join('')}</tbody></table>` : '<p class="muted" style="padding:14px">Nenhum banner ainda. Sem banner ativo, o carrossel some do site.</p>';
  const lista = qs('[data-banners-lista]');
  qsa('[data-ativo]', lista).forEach((c) => c.addEventListener('change', () => atualizar('banners', c, { ativo: c.checked })));
  qsa('[data-ordem]', lista).forEach((c) => c.addEventListener('change', () => atualizar('banners', c, { ordem: Number(c.value) || 0 })));
  qsa('[data-excluir]', lista).forEach((b) => b.addEventListener('click', () => excluir('banners', b, listarBanners)));
  qsa('[data-editar]', lista).forEach((b) => b.addEventListener('click', () => editar(qs('[data-form-banner]'), data.find((x) => x.id === Number(b.closest('tr').dataset.id)))));
}
const formBanner = qs('[data-form-banner]');
if (formBanner) {
  ligarUpload(formBanner);
  formBanner.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const f = ev.target;
    const reg = {
      titulo: f.titulo.value.trim(), subtitulo: f.subtitulo.value.trim() || null, imagem_url: f.imagem_url.value.trim() || null,
      link: f.link.value.trim() || null, cta: f.cta.value.trim() || null, ordem: Number(f.ordem.value) || 0,
      inicio: deLocal(f.inicio.value), fim: deLocal(f.fim.value), ativo: f.ativo.checked,
    };
    if (!reg.titulo) { toast('Informe o título', 'erro'); return; }
    if (reg.imagem_url && !IMG_OK.test(reg.imagem_url)) { toast('Imagem: envie um arquivo ou use um link https://', 'erro'); return; }
    if (reg.link && !LINK_OK.test(reg.link)) { toast('Link: use uma página do site (ex.: cardapio.html) ou https://', 'erro'); return; }
    if (reg.inicio && reg.fim && reg.fim <= reg.inicio) { toast('O fim precisa ser depois do início', 'erro'); return; }
    await salvar('banners', f, reg, listarBanners);
  });
}

// eventos
async function listarEventos() {
  const { data, error } = await supabase.from('eventos').select('*').order('data_evento', { ascending: false, nullsFirst: true });
  if (error) { toast('Erro ao carregar eventos', 'erro'); return; }
  const lista = qs('[data-eventos-lista]');
  lista.innerHTML = (data || []).length ? `<table><thead><tr><th>Ativo</th><th>Evento</th><th>Data</th><th>Local</th><th></th></tr></thead><tbody>${data.map((e) => `<tr data-id="${esc(e.id)}">
      <td><input type="checkbox" data-ativo ${e.ativo ? 'checked' : ''}></td>
      <td><b>${esc(e.titulo)}</b>${e.descricao ? `<br><small class="muted">${esc(e.descricao.slice(0, 120))}</small>` : ''}</td>
      <td><small>${e.data_evento ? dataHoraBR(e.data_evento) : '—'}</small>${e.data_evento && new Date(e.data_evento) < Date.now() ? '<br><span class="tag">já passou</span>' : ''}</td>
      <td><small>${esc(e.local || '')}</small></td>
      <td><button class="btn btn-ghost" data-editar>editar</button><button class="btn btn-ghost" data-excluir>excluir</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="padding:14px">Nenhum evento. A agenda só aparece no site quando há evento ativo e futuro.</p>';
  qsa('[data-ativo]', lista).forEach((c) => c.addEventListener('change', () => atualizar('eventos', c, { ativo: c.checked })));
  qsa('[data-excluir]', lista).forEach((b) => b.addEventListener('click', () => excluir('eventos', b, listarEventos)));
  qsa('[data-editar]', lista).forEach((b) => b.addEventListener('click', () => editar(qs('[data-form-evento]'), data.find((x) => x.id === Number(b.closest('tr').dataset.id)))));
}
const formEvento = qs('[data-form-evento]');
if (formEvento) {
  ligarUpload(formEvento);
  formEvento.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const f = ev.target;
    const reg = {
      titulo: f.titulo.value.trim(), descricao: f.descricao.value.trim() || null, data_evento: deLocal(f.data_evento.value),
      local: f.local.value.trim() || null, imagem_url: f.imagem_url.value.trim() || null, link: f.link.value.trim() || null,
      ordem: Number(f.ordem.value) || 0, ativo: f.ativo.checked,
    };
    if (!reg.titulo) { toast('Informe o título', 'erro'); return; }
    if (reg.imagem_url && !IMG_OK.test(reg.imagem_url)) { toast('Imagem: envie um arquivo ou use um link https://', 'erro'); return; }
    if (reg.link && !LINK_OK.test(reg.link)) { toast('Link: use uma página do site ou https://', 'erro'); return; }
    await salvar('eventos', f, reg, listarEventos);
  });
}

// helpers de CRUD
function editar(form, reg) {
  if (!reg) return;
  form.dataset.editando = reg.id;
  for (const el of form.elements) {
    if (!el.name || !(el.name in reg)) continue;
    if (el.type === 'checkbox') el.checked = !!reg[el.name];
    else if (el.type === 'datetime-local') el.value = paraLocal(reg[el.name]);
    else el.value = reg[el.name] ?? '';
  }
  form._pintar?.();
  qs('[type="submit"]', form).textContent = 'Salvar alterações';
  qs('[data-cancelar]', form).hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function limpar(form) {
  form.reset(); delete form.dataset.editando; form._pintar?.();
  qs('[type="submit"]', form).textContent = form.dataset.rotulo;
  qs('[data-cancelar]', form).hidden = true;
}
qsa('[data-form-banner], [data-form-evento]').forEach((f) => {
  f.dataset.rotulo = qs('[type="submit"]', f).textContent;
  qs('[data-cancelar]', f).addEventListener('click', () => limpar(f));
});
async function salvar(tabela, form, reg, recarregar) {
  const id = Number(form.dataset.editando || 0);
  const { error } = id ? await supabase.from(tabela).update(reg).eq('id', id) : await supabase.from(tabela).insert(reg);
  if (error) { toast('Erro: ' + error.message, 'erro', 5000); return; }
  toast(id ? 'Alterações salvas' : 'Criado'); limpar(form); recarregar();
}
async function atualizar(tabela, el, campos) {
  const { error } = await supabase.from(tabela).update(campos).eq('id', Number(el.closest('tr').dataset.id));
  if (error) { if (el.type === 'checkbox') el.checked = !el.checked; toast('Erro: ' + error.message, 'erro', 6000); return; }
  // liga/desliga (ativo): avisa o que mudou e deixa desfazer, para um toque de raspão não tirar nada do site
  if (el.type === 'checkbox' && 'ativo' in campos) {
    toast(campos.ativo ? 'Ativado: aparece no site' : 'Desativado: saiu do site', 'ok', 6000, { rotulo: 'Desfazer', onClick: () => { el.checked = !el.checked; el.dispatchEvent(new Event('change')); } });
    return;
  }
  toast('Atualizado');
}
async function excluir(tabela, el, recarregar) {
  if (!confirm('Excluir de vez?')) return;
  const { error } = await supabase.from(tabela).delete().eq('id', Number(el.closest('tr').dataset.id));
  if (error) toast('Erro: ' + error.message, 'erro'); else recarregar();
}

// ------------------------------------------------------------------ aba Contatos (leads + gift cards)
let contatos = []; let giftcards = [];
export async function carregarContatos() {
  const [c, g] = await Promise.all([
    supabase.from('contatos').select('*').order('criado_em', { ascending: false }).limit(300),
    supabase.from('giftcards').select('*').order('criado_em', { ascending: false }).limit(200),
  ]);
  if (c.error || g.error) { toast('Erro ao carregar contatos', 'erro'); return; }
  contatos = c.data || []; giftcards = g.data || [];
  renderContatos(); renderGiftcards();
  const novos = contatos.filter((x) => x.status === 'novo').length;
  const badge = qs('[data-badge-contatos]'); if (badge) badge.textContent = novos || '';
}
qs('[data-filtro-tipo]')?.addEventListener('change', renderContatos);
qs('[data-filtro-status]')?.addEventListener('change', renderContatos);

function dadosHTML(d) {
  const ent = Object.entries(d || {}); if (!ent.length) return '';
  return `<dl class="dados">${ent.map(([k, v]) => {
    const val = String(v); const link = /^https:\/\/\S+$/i.test(val);
    return `<div><dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${link ? `<a href="${esc(val)}" target="_blank" rel="noopener noreferrer">${esc(val)}</a>` : esc(val)}</dd></div>`;
  }).join('')}</dl>`;
}
function renderContatos() {
  const tipo = qs('[data-filtro-tipo]').value; const st = qs('[data-filtro-status]').value;
  const lista = contatos.filter((c) => (!tipo || c.tipo === tipo) && (st === 'todos' || (st === 'abertos' ? ['novo', 'em_andamento'].includes(c.status) : c.status === st)));
  const el = qs('[data-contatos-lista]');
  el.innerHTML = lista.length ? lista.map((c) => `
    <article class="lead ${c.status === 'novo' ? 'novo' : ''}" data-id="${esc(c.id)}">
      <header><span class="tag">${esc(TIPOS[c.tipo] || c.tipo)}</span><b>${esc(c.nome)}</b><small class="muted">#${esc(c.id)} · ${dataHoraBR(c.criado_em)}</small></header>
      <p class="small"><a href="${esc(waLink(c.telefone, `Olá, ${String(c.nome || '').split(' ')[0]}! Aqui é da Sesconetto's, sobre o seu contato pelo site (protocolo ${c.id}).`))}" target="_blank" rel="noopener">${esc(mascaraTelefone(c.telefone))}</a>${c.email ? ` · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</p>
      ${c.mensagem ? `<p class="msg">${esc(c.mensagem)}</p>` : ''}
      ${dadosHTML(c.dados)}
      <div class="lead-acoes">
        <select data-status>${Object.entries(STATUS_CT).map(([k, v]) => `<option value="${k}" ${k === c.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <input data-notas placeholder="Notas da equipe" value="${esc(c.notas || '')}" maxlength="1000">
        <button class="btn btn-ghost" data-excluir-ct>excluir</button>
      </div>
    </article>`).join('') : '<p class="muted" style="padding:14px">Nada por aqui com esse filtro.</p>';
  qsa('[data-status]', el).forEach((s) => s.addEventListener('change', () => atualizarContato(s, { status: s.value })));
  qsa('[data-notas]', el).forEach((i) => i.addEventListener('change', () => atualizarContato(i, { notas: i.value.trim() || null })));
  qsa('[data-excluir-ct]', el).forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Excluir este contato? (LGPD: use quando a pessoa pedir)')) return;
    const id = Number(b.closest('[data-id]').dataset.id);
    const { error } = await supabase.from('contatos').delete().eq('id', id);
    if (error) toast('Erro: ' + error.message, 'erro'); else carregarContatos();
  }));
}
async function atualizarContato(el, campos) {
  const id = Number(el.closest('[data-id]').dataset.id);
  const { error } = await supabase.from('contatos').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', id);
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  const c = contatos.find((x) => x.id === id); Object.assign(c, campos); toast('Salvo');
  if ('status' in campos) { el.closest('.lead').classList.toggle('novo', campos.status === 'novo'); const novos = contatos.filter((x) => x.status === 'novo').length; const b = qs('[data-badge-contatos]'); if (b) b.textContent = novos || ''; }
}

function renderGiftcards() {
  const el = qs('[data-giftcards-lista]');
  el.innerHTML = giftcards.length ? `<table><thead><tr><th>Pedido</th><th>Comprador</th><th>Cartões</th><th>Status</th><th>Códigos</th><th></th></tr></thead><tbody>${giftcards.map((g) => `<tr data-id="${esc(g.id)}">
    <td><small>#${esc(g.id)} · ${dataHoraBR(g.criado_em)}</small>${g.destinatario_nome ? `<br><small>Para: ${esc(g.destinatario_nome)}</small>` : ''}</td>
    <td>${esc(g.comprador_nome || '')}<br><small>${esc(mascaraTelefone(g.comprador_telefone || ''))}</small></td>
    <td><b>${esc(Number(g.quantidade) || 0)} × ${brl(g.valor)}</b><br><small>total ${brl(g.valor * g.quantidade)}</small></td>
    <td><span class="tag ${g.status === 'ativo' ? 'ok' : g.status === 'cancelado' ? 'alerta' : ''}">${esc(g.status)}</span>${g.ativado_em ? `<br><small>${dataHoraBR(g.ativado_em)}</small>` : ''}</td>
    <td>${(g.codigos || []).map((c) => `<code>${esc(c)}</code>`).join(' ') || '—'}</td>
    <td class="acoes-gift">
      ${g.status === 'pendente' ? '<button class="btn btn-sm" data-ativar>Pix recebido: ativar</button>' : ''}
      ${g.status === 'ativo' ? '<button class="btn btn-sm btn-outline" data-enviar>Enviar códigos</button>' : ''}
      ${g.status !== 'cancelado' ? '<button class="btn btn-ghost" data-cancelar-gift>cancelar</button>' : ''}
    </td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="padding:14px">Nenhum pedido de gift card ainda.</p>';
  qsa('[data-ativar]', el).forEach((b) => b.addEventListener('click', async () => {
    const g = giftcards.find((x) => x.id === Number(b.closest('tr').dataset.id));
    if (!confirm(`Confirma que o Pix de ${brl(g.valor * g.quantidade)} caiu? Isso gera ${g.quantidade} código(s) válidos por 12 meses.`)) return;
    b.disabled = true;
    const { data, error } = await supabase.rpc('giftcard_ativar', { p_id: g.id });
    if (error || !data?.ok) { toast('Erro: ' + (error?.message || data?.erro || 'falha'), 'erro', 5000); b.disabled = false; return; }
    toast('Gift card ativado'); await carregarContatos();
    enviarCodigos(giftcards.find((x) => x.id === g.id));
  }));
  qsa('[data-enviar]', el).forEach((b) => b.addEventListener('click', () => enviarCodigos(giftcards.find((x) => x.id === Number(b.closest('tr').dataset.id)))));
  qsa('[data-cancelar-gift]', el).forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Cancelar? Códigos ainda não usados deixam de valer.')) return;
    const { data, error } = await supabase.rpc('giftcard_cancelar', { p_id: Number(b.closest('tr').dataset.id) });
    if (error || data?.ok === false) toast('Erro: ' + (error?.message || data?.erro), 'erro'); else { toast('Gift card cancelado'); carregarContatos(); }
  }));
}
function enviarCodigos(g) {
  if (!g?.codigos?.length) return;
  const validade = new Date(Date.now() + 365 * 864e5).toLocaleDateString('pt-BR');
  const txt = `Olá, ${(g.comprador_nome || '').split(' ')[0]}! Pagamento confirmado. Seu${g.codigos.length > 1 ? 's' : ''} gift card${g.codigos.length > 1 ? 's' : ''} Sesconetto's de ${brl(g.valor)}:\n\n${g.codigos.join('\n')}\n\nÉ só digitar o código no campo "cupom" ao fechar o pedido em ${location.host}. Vale para um pedido até ${validade}.${g.destinatario_nome ? `\nPara: ${g.destinatario_nome}` : ''}${g.mensagem ? `\nMensagem: ${g.mensagem}` : ''}`;
  window.open(waLink(g.comprador_telefone, txt), '_blank', 'noopener');
}

// ------------------------------------------------------------------ aba Avaliações
const estrelas = (n) => Math.min(5, Math.max(0, Math.round(Number(n)) || 0));
export async function carregarAvaliacoes() {
  const filtro = qs('[data-filtro-av]').value;
  let q = supabase.from('avaliacoes').select('*').order('criado_em', { ascending: false }).limit(300);
  if (filtro === 'pendentes') q = q.eq('aprovado', false); else if (filtro === 'aprovadas') q = q.eq('aprovado', true);
  const { data, error } = await q;
  if (error) { toast('Erro ao carregar avaliações', 'erro'); return; }
  const todas = data || [];
  const media = todas.length ? (todas.reduce((s, a) => s + a.nota, 0) / todas.length).toFixed(1).replace('.', ',') : '—';
  qs('[data-av-resumo]').textContent = `${todas.length} avaliação(ões) neste filtro · média ${media}`;
  const el = qs('[data-avaliacoes-lista]');
  el.innerHTML = todas.length ? todas.map((a) => `
    <article class="lead ${a.aprovado ? '' : 'novo'}" data-id="${esc(a.id)}">
      <header><span class="nota">${'★'.repeat(estrelas(a.nota))}<span class="muted">${'★'.repeat(5 - estrelas(a.nota))}</span></span><b>${esc(a.nome || 'Cliente')}</b><small class="muted">${a.loja ? 'loja ' + esc(a.loja) + ' · ' : ''}${dataHoraBR(a.criado_em)}</small></header>
      ${a.comentario ? `<p class="msg">${esc(a.comentario)}</p>` : '<p class="small muted">Sem comentário (só a nota entra na média do site).</p>'}
      <div class="lead-acoes">
        <label class="check"><input type="checkbox" data-aprovar ${a.aprovado ? 'checked' : ''}> Mostrar no site</label>
        <input data-resposta placeholder="Resposta pública da Sesconetto's (opcional)" value="${esc(a.resposta || '')}" maxlength="500">
        <button class="btn btn-ghost" data-excluir-av>excluir</button>
      </div>
    </article>`).join('') : '<p class="muted" style="padding:14px">Nenhuma avaliação neste filtro.</p>';
  qsa('[data-aprovar]', el).forEach((c) => c.addEventListener('change', () => atualizarAv(c, { aprovado: c.checked })));
  qsa('[data-resposta]', el).forEach((i) => i.addEventListener('change', () => atualizarAv(i, { resposta: i.value.trim() || null })));
  qsa('[data-excluir-av]', el).forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Excluir esta avaliação?')) return;
    const { error } = await supabase.from('avaliacoes').delete().eq('id', Number(b.closest('[data-id]').dataset.id));
    if (error) toast('Erro: ' + error.message, 'erro'); else carregarAvaliacoes();
  }));
}
qs('[data-filtro-av]')?.addEventListener('change', carregarAvaliacoes);
async function atualizarAv(el, campos) {
  const { error } = await supabase.from('avaliacoes').update(campos).eq('id', Number(el.closest('[data-id]').dataset.id));
  if (error) { toast('Erro: ' + error.message, 'erro'); return; }
  if ('aprovado' in campos) el.closest('.lead').classList.toggle('novo', !campos.aprovado);
  toast('Salvo');
}

// ------------------------------------------------------------------ clientes cadastrados (RLS: só equipe com 2FA)
let clientes = [];
export async function carregarClientes() {
  const { data, error } = await supabase.from('clientes')
    .select('telefone, nome, email, nascimento, bairro, aceita_ofertas, cadastrado_em')
    .not('cadastrado_em', 'is', null).order('cadastrado_em', { ascending: false }).limit(2000);
  if (error) { toast('Erro ao carregar clientes', 'erro'); return; }
  clientes = data || []; renderClientes();
}
function clientesFiltrados() {
  const q = (qs('[data-busca-cliente]')?.value || '').trim().toLowerCase(); const so = qs('[data-so-ofertas]')?.checked;
  return clientes.filter((c) => (!so || c.aceita_ofertas) && (!q || [c.nome, c.telefone, c.bairro, c.email].some((v) => String(v || '').toLowerCase().includes(q))));
}
function renderClientes() {
  const lista = clientesFiltrados(); const el = qs('[data-clientes-lista]'); if (!el) return;
  qs('[data-total-clientes]').textContent = `${lista.length} de ${clientes.length} cliente(s)`;
  el.innerHTML = lista.length ? `<table><thead><tr><th>Nome</th><th>Celular</th><th>E-mail</th><th>Aniversário</th><th>Bairro</th><th>Promoções</th><th>Cadastro</th></tr></thead><tbody>${lista.map((c) => `<tr>
    <td>${esc(c.nome || '')}</td><td><a href="${esc(waLink(c.telefone))}" target="_blank" rel="noopener noreferrer">${esc(mascaraTelefone(c.telefone))}</a></td>
    <td>${esc(c.email || '')}</td><td>${c.nascimento ? esc(c.nascimento.split('-').reverse().slice(0, 2).join('/')) : ''}</td>
    <td>${esc(c.bairro || '')}</td><td>${c.aceita_ofertas ? 'Sim' : 'Não'}</td><td>${esc(dataHoraBR(c.cadastrado_em))}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted small">Nenhum cliente cadastrado ainda. O formulário fica em Minha conta (conta.html#cadastro).</p>';
}
qs('[data-busca-cliente]')?.addEventListener('input', renderClientes);
qs('[data-so-ofertas]')?.addEventListener('change', renderClientes);
qs('[data-exportar-clientes]')?.addEventListener('click', () => {
  // CSV seguro: aspas escapadas e fórmula neutralizada (=, +, -, @ no início viram texto no Excel)
  const cel = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const linhas = [['nome', 'celular', 'email', 'nascimento', 'bairro', 'aceita_promocoes', 'cadastrado_em'],
    ...clientesFiltrados().map((c) => [c.nome, c.telefone, c.email, c.nascimento, c.bairro, c.aceita_ofertas ? 'sim' : 'nao', c.cadastrado_em])];
  const blob = new Blob(['\ufeff' + linhas.map((l) => l.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'clientes-sesconettos.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
