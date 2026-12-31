// Acesso ao Supabase (catálogo, entrega, pedidos)
import { supabase } from './supabase.js';
import { LS } from './config.js';
import { lerLS, gravarLS, soDigitos } from './util.js';

let _cardapio = null; let _emVoo = null;

// Cardápio inteiro em uma chamada. Cache curto na sessão para navegação rápida; uma só requisição em voo
// (home/cardápio/checkout chamam carregarCardapio várias vezes no mesmo carregamento).
export function carregarCardapio(forcar = false) {
  if (_cardapio && !forcar) return Promise.resolve(_cardapio);
  const cache = lerLS(LS.cardapio);
  if (cache && !forcar && Date.now() - cache.em < 2 * 60 * 1000) { _cardapio = cache.dados; return Promise.resolve(_cardapio); }
  if (_emVoo && !forcar) return _emVoo;
  _emVoo = supabase.rpc('cardapio').then(({ data, error }) => {
    _emVoo = null;
    if (error) throw error;
    _cardapio = indexar(data);
    gravarLS(LS.cardapio, { em: Date.now(), dados: _cardapio });
    return _cardapio;
  }, (e) => { _emVoo = null; throw e; });
  return _emVoo;
}

function indexar(d) {
  // sabor tirado do cardápio pela casa (tag no painel): some do site, em vez de aparecer como esgotado
  d.sabores = d.sabores.filter((x) => !(x.tags || []).includes('fora-do-cardapio'));
  d.produtos = d.produtos.filter((x) => !(x.tags || []).includes('fora-do-cardapio'));
  d.saboresPorSlug = Object.fromEntries(d.sabores.map((s) => [s.slug, s]));
  d.produtosPorSlug = Object.fromEntries(d.produtos.map((p) => [p.slug, p]));
  d.tamanhosPorSlug = Object.fromEntries(d.tamanhos.map((t) => [t.slug, t]));
  d.categoriasPorSlug = Object.fromEntries(d.categorias.map((c) => [c.slug, c]));
  // menor preço de cada sabor ("a partir de")
  for (const s of d.sabores) {
    const precos = Object.values(s.precos || {}).map(Number);
    s.precoMin = precos.length ? Math.min(...precos) : null;
  }
  return d;
}

export async function statusLoja() {
  const { data, error } = await supabase.rpc('status_loja');
  if (error) throw error;
  return data;
}

export async function calcularEntrega(lat, lng) {
  const { data, error } = await supabase.rpc('calcular_entrega', { p_lat: lat, p_lng: lng });
  if (error) throw error;
  return data;
}

export async function validarCupom(codigo, subtotal) {
  const { data, error } = await supabase.rpc('validar_cupom', { p_codigo: codigo, p_subtotal: subtotal });
  if (error) throw error;
  return data;
}

export async function criarPedido(payload) {
  const { data, error } = await supabase.rpc('criar_pedido', { p: payload });
  if (error) throw erroCliente(error);
  // PIN errado / saldo: o servidor devolve {ok:false, erro} sem lançar (para o contador de tentativas persistir)
  if (data && (data.ok === false || data.erro)) {
    const e = new Error(data.erro || data.motivo || 'Não foi possível concluir o pedido.');
    e.pin = data.pin || null; e.cashback = true;
    throw e;
  }
  return data;
}

export async function consultarPedido(id) {
  const { data, error } = await supabase.rpc('consultar_pedido', { p_id: id });
  if (error) throw error;
  return data;
}

export async function pedidosPorTelefone(telefone) {
  const { data, error } = await supabase.rpc('pedidos_por_telefone', { p_telefone: soDigitos(telefone) });
  if (error) throw error;
  return data || [];
}

// Erro de RPC → erro com mensagem que o cliente pode ler. Só o "raise exception" das nossas funções (código P0001)
// traz texto escrito para o cliente; o resto (SQL, permissão, tipo, limite do servidor) é técnico: vai para o
// console e a tela mostra um texto geral.
// e.rede = sem resposta confiável (conexão caiu ou 5xx): não dá para saber se a ação foi feita.
function erroCliente(error) {
  const rede = error.code === 'rede' || Number(error.status) >= 500;
  const nosso = error.code === 'P0001' && error.message;
  if (!nosso) console.error('RPC:', error.code || '', error.status || '', error.message);
  const e = new Error(nosso ? error.message : rede ? 'Sem conexão agora. Tente de novo.' : 'Algo deu errado do nosso lado. Tente de novo em instantes ou fale com a gente no WhatsApp.');
  e.rede = rede && !nosso; e.tecnico = !nosso;
  return e;
}

// ---------- serviços externos (CEP e geocodificação) ----------
export async function buscarCep(cep) {
  const d = soDigitos(cep);
  if (d.length !== 8) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    const j = await r.json();
    if (j.erro) return null;
    return { cep: d, rua: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '', uf: j.uf || '' };
  } catch { return null; }
}

export async function geocodificar(end) {
  const partes = [end.rua, end.numero, end.bairro, end.cidade, end.uf, 'Brasil'].filter(Boolean).join(', ');
  const tentativas = [partes, [end.rua, end.bairro, end.cidade, end.uf, 'Brasil'].filter(Boolean).join(', ')];
  if (end.cep) tentativas.push(`${soDigitos(end.cep)}, Brasil`);
  // último recurso: centro do bairro (marcado como aproximado)
  const aprox = [end.bairro, end.cidade, end.uf, 'Brasil'].filter(Boolean).join(', ');
  for (const q of [...tentativas, aprox]) {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`,
        { headers: { 'Accept-Language': 'pt-BR' } });
      const j = await r.json();
      if (j && j[0]) return { lat: Number(j[0].lat), lng: Number(j[0].lon), aprox: q === aprox };
    } catch {}
  }
  return null;
}

// ---------- Web Push (aviso de status do pedido; ver js/pwa.js) ----------
// A prova de posse é o UUID do pedido (só quem fez o pedido tem o link). Limite de 3 assinaturas por pedido.
// O servidor pode recusar sem exceção ({ok:false, motivo}: pedido finalizado, limite de aparelhos, endpoint inválido) — vira erro aqui.
export async function assinarPush(pedidoId, subscription) {
  const { data, error } = await supabase.rpc('push_assinar', { p_pedido: pedidoId, p_subscription: subscription });
  if (error) throw erroCliente(error);
  if (!data || data.ok === false) {
    const e = new Error(data?.motivo || 'Não foi possível ligar os avisos.');
    e.motivo = data?.motivo || null; e.recusado = true;
    throw e;
  }
  return data;
}

export async function cancelarPush(endpoint) {
  const { error } = await supabase.rpc('push_cancelar', { p_endpoint: endpoint });
  if (error) throw erroCliente(error);
  return true;
}

// ---------- Clube Sesconetto's (fidelidade / cashback; ver js/fidelidade.js) ----------
// Sem PIN: só o que o checkout precisa (tem_conta, tem_pin, nível, %) — nunca o saldo.
export async function fidelidadeResumo(telefone) {
  const { data, error } = await supabase.rpc('fidelidade_resumo', { p_telefone: soDigitos(telefone) });
  if (error) throw erroCliente(error);
  return data || { ativo: false };
}

// Com PIN: saldo, nível, próximo vencimento e movimentos. Erros de PIN vêm como {ok:false, motivo, bloqueado?}.
export async function fidelidadeSaldo(telefone, pin) {
  const { data, error } = await supabase.rpc('fidelidade_saldo', { p_telefone: soDigitos(telefone), p_pin: String(pin || '') });
  if (error) throw erroCliente(error);
  return data || { ok: false, motivo: 'Não foi possível consultar agora.' };
}

// Cria o PIN provando posse do link do pedido (UUID). Só funciona se o celular ainda não tem PIN.
export async function fidelidadeCriarPin(pedidoId, pin) {
  const { data, error } = await supabase.rpc('fidelidade_criar_pin', { p_pedido: pedidoId, p_pin: String(pin || '') });
  if (error) throw erroCliente(error);
  return data || { ok: false, motivo: 'Não foi possível criar o PIN agora.' };
}

export async function fidelidadeTrocarPin(telefone, pinAtual, pinNovo) {
  const { data, error } = await supabase.rpc('fidelidade_trocar_pin', { p_telefone: soDigitos(telefone), p_pin_atual: String(pinAtual || ''), p_pin_novo: String(pinNovo || '') });
  if (error) throw erroCliente(error);
  return data || { ok: false, motivo: 'Não foi possível trocar o PIN agora.' };
}

// ---------- Área institucional (migração 0012) ----------
// Banners, agenda de eventos, cupons públicos e avaliações aprovadas em uma chamada (cache de 2 min na sessão).
let _site = null;
export async function siteConteudo() {
  if (_site && Date.now() - _site.em < 2 * 60 * 1000) return _site.dados;
  const { data, error } = await supabase.rpc('site_conteudo');
  if (error) throw erroCliente(error);
  _site = { em: Date.now(), dados: data || {} };
  return _site.dados;
}

// Formulários (eventos, empresas, gift card, trabalhe conosco, fale conosco). Recusa vem como {ok:false, erro}.
export async function enviarContato(payload) {
  const { data, error } = await supabase.rpc('contato_enviar', { p: payload });
  if (error) throw erroCliente(error);
  return data || { ok: false, erro: 'Não foi possível enviar agora.' };
}

export async function avaliarPedido(pedidoId, nota, comentario) {
  const { data, error } = await supabase.rpc('avaliar_pedido', { p_pedido: pedidoId, p_nota: nota, p_comentario: comentario || '' });
  if (error) throw erroCliente(error);
  return data || { ok: false, erro: 'Não foi possível enviar agora.' };
}

export async function avaliacaoDoPedido(pedidoId) {
  const { data, error } = await supabase.rpc('avaliacao_do_pedido', { p_pedido: pedidoId });
  if (error) throw erroCliente(error);
  return data;
}
