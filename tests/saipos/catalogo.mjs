// Lê supabase/seed.sql + supabase/seed_saipos.sql e devolve as tabelas do cardápio como ficam depois das duas cargas.
// Assim os testes usam os códigos Saipos de verdade do repositório, sem consultar banco nenhum.
import { readFileSync } from "node:fs";

const raiz = new URL("../../", import.meta.url);
const ler = (c) => readFileSync(new URL(c, raiz), "utf8");
const S = "'((?:[^']|'')*)'";          // texto SQL
const limpa = (t) => t.replaceAll("''", "'");

export function lerCatalogo() {
  const s1 = ler("supabase/seed.sql"), s2 = ler("supabase/seed_saipos.sql");

  const tamanhos = [
    { id: 1, slug: "bambina", nome: "Bambina", fatias: 4, codigo_saipos: null },
    { id: 2, slug: "grande", nome: "Grande", fatias: 8, codigo_saipos: null },
    { id: 3, slug: "calzone-individual", nome: "Individual", fatias: 1, codigo_saipos: null },
    { id: 4, slug: "calzone-familia", nome: "Família", fatias: 1, codigo_saipos: null },
  ];
  for (const t of tamanhos) {
    const m = s2.match(new RegExp(`codigo_saipos='(\\d+)', grupo='pizza' where slug='${t.slug}'`))
      || s2.match(new RegExp(`\\('${t.slug}','[^']*',\\d+,\\d+,\\d+,'calzone','(\\d+)'\\)`));
    t.codigo_saipos = m?.[1] ?? null;
  }

  // produtos: a carga 1 cria, a carga 2 cria/atualiza com o código
  const produtos = new Map();
  for (const m of s1.matchAll(new RegExp(`insert into public\\.produtos [^\\n]*?select ${S},c\\.id,${S},${S},${S},([\\d.]+),[^\\n]*?,(true|false),\\d+ from public\\.categorias c where c\\.slug=${S}`, "g")))
    produtos.set(m[1], { slug: m[1], tipo: m[2], nome: limpa(m[3]), preco: Number(m[5]), disponivel: m[6] === "true", categoria: m[7], codigo_saipos: null });
  for (const m of s2.matchAll(new RegExp(`\\(${S},'(bebidas|cervejas|vinhos|drinks|entradas|sanduiches|sobremesas|molhos|combos)',${S},${S},([\\d.]+),'([\\d.]+)',`, "g")))
    produtos.set(m[1], { slug: m[1], tipo: "simples", nome: limpa(m[3]), preco: Number(m[5]), disponivel: true, categoria: m[2], codigo_saipos: m[6] });
  for (const m of s2.matchAll(/update public\.produtos set disponivel=false where slug in \(([^)]*)\)/g))
    for (const x of m[1].matchAll(/'([^']+)'/g)) if (produtos.has(x[1])) produtos.get(x[1]).disponivel = false;

  const sabores = new Map();
  const tamId = Object.fromEntries(tamanhos.map((t) => [t.slug, t.id]));
  for (const m of s2.matchAll(/\('([a-z0-9-]+)','(grande|bambina|calzone-individual|calzone-familia)',([\d.]+),'([\d.]+)'\)/g)) {
    if (!sabores.has(m[1])) sabores.set(m[1], { id: sabores.size + 1, slug: m[1], nome: m[1], codigo_saipos: null, sabor_precos: [] });
    const s = sabores.get(m[1]);
    s.sabor_precos.push({ tamanho_id: tamId[m[2]], preco: Number(m[3]), codigo_saipos: m[4] });
    if (m[2] === "grande") s.codigo_saipos = m[4];
  }
  return { tamanhos, sabores: [...sabores.values()], produtos: [...produtos.values()] };
}

// Cardápio como a Saipos o conhece: código do item -> conjunto de códigos de complemento aceitos nele.
export function cardapioSaipos({ sabores, produtos }) {
  const itens = new Map();
  const por = (cod) => {
    if (!cod) return;
    const [item, comp] = cod.split(".");
    if (!itens.has(item)) itens.set(item, new Set());
    if (comp) itens.get(item).add(comp);
  };
  for (const s of sabores) for (const p of s.sabor_precos) por(p.codigo_saipos);
  for (const p of produtos) por(p.codigo_saipos);
  return itens;
}
