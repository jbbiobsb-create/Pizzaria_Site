// Carrinho no localStorage. Preço é só para exibir: o servidor recalcula tudo ao criar o pedido.
import { LS } from './config.js';
import { lerLS, gravarLS, toast } from './util.js';

// o servidor aceita no máximo 20 unidades por item (o que passa disso ele corta sem avisar)
export const MAX_QTD = 20;
const avisarLimite = () => toast(`Máximo de ${MAX_QTD} unidades por item. Para mais, fale com a gente no WhatsApp.`, 'erro', 4500);

const EVT = 'ses:carrinho';

export function itens() { return lerLS(LS.carrinho, []); }

function salvar(lista) {
  gravarLS(LS.carrinho, lista);
  window.dispatchEvent(new CustomEvent(EVT));
}

export function onChange(fn) { window.addEventListener(EVT, fn); window.addEventListener('storage', fn); }

// item: {uid, tipo:'pizza'|'produto', nome, descricao, imagem, preco, quantidade, tamanho?, sabores?[slug], slug?, escolhas?[slug], observacao?}
// devolve quantas unidades entraram de fato (0 se o item já estava no limite)
export function adicionar(item) {
  const lista = itens();
  const chave = assinatura(item);
  const igual = lista.find((i) => assinatura(i) === chave);
  const pedida = Math.max(1, Number(item.quantidade) || 1);
  const antes = igual ? Number(igual.quantidade) || 0 : 0;
  const depois = Math.min(MAX_QTD, antes + pedida);
  if (depois - antes < pedida) avisarLimite();
  if (depois === antes) return 0;
  if (igual) { igual.quantidade = depois; }
  else { lista.push({ ...item, uid: Math.random().toString(36).slice(2, 10), quantidade: depois }); }
  salvar(lista);
  return depois - antes;
}

function assinatura(i) {
  return JSON.stringify([i.tipo, i.tamanho, i.sabores, i.slug, i.escolhas, i.observacao || '']);
}

export function alterarQtd(uid, delta) {
  const lista = itens();
  const it = lista.find((i) => i.uid === uid);
  if (!it) return;
  if (delta > 0 && it.quantidade >= MAX_QTD) { avisarLimite(); return; }
  it.quantidade = Math.max(0, Math.min(MAX_QTD, it.quantidade + delta));
  salvar(lista.filter((i) => i.quantidade > 0));
}

export function remover(uid) { salvar(itens().filter((i) => i.uid !== uid)); }
export function limpar() { salvar([]); }
// grava a lista inteira (preço e limite conferidos com o cardápio atual)
export function restaurar(lista) { salvar(Array.isArray(lista) ? lista : []); }
// "Desfazer": devolve só o que saiu, sem mexer no que mudou depois. antes = lista de antes de remover;
// uids = o que foi removido. Volta para perto da posição antiga; se o mesmo item já voltou à sacola, soma.
export function devolver(antes, uids) {
  const lista = itens(); let cortou = false;
  antes.forEach((it, pos) => {
    if (!uids.includes(it.uid) || lista.some((i) => i.uid === it.uid)) return;
    const igual = lista.find((i) => assinatura(i) === assinatura(it));
    if (igual) {
      const n = igual.quantidade + it.quantidade;
      if (n > MAX_QTD) cortou = true;
      igual.quantidade = Math.min(MAX_QTD, n);
      return;
    }
    // entra logo depois do vizinho de cima que ainda está na sacola
    let onde = 0;
    for (let k = pos - 1; k >= 0; k--) { const j = lista.findIndex((i) => i.uid === antes[k].uid); if (j >= 0) { onde = j + 1; break; } }
    lista.splice(onde, 0, it);
  });
  salvar(lista);
  if (cortou) avisarLimite();
}

export function quantidadeTotal() { return itens().reduce((n, i) => n + i.quantidade, 0); }
export function subtotal() { return itens().reduce((n, i) => n + i.preco * i.quantidade, 0); }

// formato que a função criar_pedido espera
export function paraPedido() {
  return itens().map((i) => i.tipo === 'pizza'
    ? { tipo: 'pizza', tamanho: i.tamanho, sabores: i.sabores, quantidade: Math.min(MAX_QTD, i.quantidade), observacao: i.observacao || null }
    : { tipo: 'produto', slug: i.slug, escolhas: i.escolhas || [], quantidade: Math.min(MAX_QTD, i.quantidade), observacao: i.observacao || null });
}

// ---------- entrega / retirada escolhida ----------
export function entrega() { return lerLS(LS.entrega, null); }
export function salvarEntrega(e) { gravarLS(LS.entrega, e); window.dispatchEvent(new CustomEvent('ses:entrega')); }
export function limparEntrega() { localStorage.removeItem(LS.entrega); window.dispatchEvent(new CustomEvent('ses:entrega')); }
