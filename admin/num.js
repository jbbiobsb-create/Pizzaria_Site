// Painel: números digitados pela equipe e links de WhatsApp.
// Não depende do idioma do navegador (input type=number em Chrome inglês lê "45,90" de outro jeito).
import { soDigitos, whatsappLink } from '../js/util.js';

// "45,90", "45.90", "1.234,56", "1,234.56", "R$ 9,90" -> número. Vazio ou inválido -> NaN.
// casas = máximo de casas decimais aceitas (ex.: "1.500" com casas=2 é recusado em vez de virar 1,5 ou 1500).
export function lerNumero(v, casas = 2) {
  let s = String(v ?? '').trim().replace(/^R\$/i, '').replace(/\s/g, '');
  const neg = s.startsWith('-'); if (neg) s = s.slice(1);
  if (!/^(\d[\d.,]*|[.,]\d+)$/.test(s)) return NaN;
  const temV = s.includes(','), temP = s.includes('.');
  let dec = null;
  if (temV && temP) dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
  else if (temV || temP) { const c = temV ? ',' : '.'; if (s.split(c).length === 2) dec = c; }   // um separador só: decimal; repetido: milhar
  const mil = dec === ',' ? '.' : dec === '.' ? ',' : (temV ? ',' : '.');
  const i = dec ? s.lastIndexOf(dec) : s.length;
  const int = s.slice(0, i) || '0'; const fr = dec ? s.slice(i + 1) : '';
  if (dec && int.includes(dec)) return NaN;
  if (!/^\d*$/.test(fr) || fr.length > casas) return NaN;
  const grupos = int.split(mil);
  if (grupos.length > 1 && (!/^\d{1,3}$/.test(grupos[0]) || grupos.slice(1).some((g) => !/^\d{3}$/.test(g)))) return NaN;
  const n = Number(grupos.join('') + '.' + (fr || '0'));
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

// número -> texto para o campo ("45,9" vira "45,90"); vazio fica vazio
export function fmtNumero(n, casas = 2) {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '';
  return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: false });
}

// WhatsApp de celular brasileiro: o banco guarda DDD + número; o wa.me precisa do 55 na frente
export function waLink(numero, msg = '') {
  let d = soDigitos(numero);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return whatsappLink(d, msg);
}
