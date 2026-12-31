#!/usr/bin/env python3
"""Domínio do site nas prévias de link (og:url, og:image, twitter:image), no canonical,
nos dados para o Google (JSON-LD), no sitemap.xml e no robots.txt.

Robôs de WhatsApp, Facebook e Google só aceitam endereços completos nessas tags, e não rodam JS,
por isso o domínio fica escrito no HTML. Para trocar de domínio:

  1. Mude DOMINIO abaixo (sem barra no fim).
  2. Rode na raiz do repositório:  python3 docs/dominio.py
  3. Confira com git diff e publique.

O script pode ser rodado de novo quantas vezes quiser: ele troca qualquer domínio anterior pelo atual.
"""
import pathlib, re, datetime

# Domínio provisório (preview do Vercel). Trocar pelo domínio final quando ele existir.
DOMINIO = 'https://pizzaria-site-git-claude-blissful-brown-1fzt9s-sesconetto.vercel.app'

RAIZ = pathlib.Path(__file__).resolve().parent.parent

# domínios usados antes (além de qualquer *.vercel.app): links do próprio site com eles são trocados pelo DOMINIO
DOMINIOS_ANTIGOS = []

# páginas públicas que entram no sitemap (sem admin, checkout, carrinho, pedido, conta, offline, 404)
# as páginas das casas são geradas por docs/casas.py; o antigo loja?l= redireciona para elas (vercel.json)
PAGINAS = ['/', '/delivery', '/cardapio', '/sobre', '/historia', '/lojas',
           '/pizzaria-vicente-pires', '/pizzaria-asa-sul', '/pizzaria-sig', '/eventos', '/empresas',
           '/giftcard', '/promocoes', '/reservas', '/vivencia', '/trabalhe-conosco', '/blog',
           '/privacidade', '/excluir-dados', '/termos', '/cookies']
# páginas que mudam pelo endereço (?p= / ?l=): sem og:url nem canonical fixos, para cada post ou loja
# não virar "a mesma página" ao ser compartilhado ou indexado
DINAMICAS = {'post.html', 'loja.html'}
SEM_CANONICAL = DINAMICAS | {'404.html', 'offline.html', 'carrinho.html', 'checkout.html', 'pedido.html',
                             'conta.html', 'produto.html'}

ABS = re.compile(r'^https?://[^/"]+')


def do_site(url):
    """Endereço relativo ou do próprio site (domínio atual, antigo ou preview da Vercel)? Links de terceiros
    (TagMe, Instagram, Linktree, Google Maps, schema.org…) ficam como estão."""
    if url.startswith('/'):
        return True
    m = re.match(r'^https?://([^/"]+)', url)
    if not m:
        return False
    host = m.group(1).lower()
    atual = re.sub(r'^https?://', '', DOMINIO).lower()
    return host == atual or host.endswith('.vercel.app') or host in [re.sub(r'^https?://', '', d).lower() for d in DOMINIOS_ANTIGOS]


def absoluto(caminho):
    caminho = ABS.sub('', caminho) or '/'
    return DOMINIO + caminho


def tag_meta(html, prop):
    return re.sub(r'(<meta (?:property|name)="%s" content=")([^"]*)(")' % re.escape(prop),
                  lambda m: m.group(1) + absoluto(m.group(2)) + m.group(3), html)


def ld_json(html):
    def bloco(m):
        corpo = re.sub(r'"((?:https?://[^/"]+)?/[^"]*)"', lambda s: '"' + absoluto(s.group(1)) + '"'
                       if do_site(s.group(1)) else s.group(0), m.group(2))
        return m.group(1) + corpo + m.group(3)
    return re.sub(r'(<script type="application/ld\+json">)(.*?)(</script>)', bloco, html, flags=re.S)


def pagina(arq):
    html = arq.read_text(encoding='utf-8')
    antes = html
    if arq.name in DINAMICAS:
        html = re.sub(r'\n[ \t]*<meta property="og:url" content="[^"]*">', '', html)
    for p in ('og:url', 'og:image', 'twitter:image'):
        html = tag_meta(html, p)
    html = re.sub(r'(<link rel="canonical" href=")([^"]*)(")', lambda m: m.group(1) + absoluto(m.group(2)) + m.group(3), html)
    # canonical que faltava: igual ao og:url da página
    if arq.name not in SEM_CANONICAL and 'rel="canonical"' not in html:
        m = re.search(r'([ \t]*)<meta property="og:url" content="([^"]*)">', html)
        if m:
            html = html.replace(m.group(0), m.group(0) + '\n' + m.group(1) + '<link rel="canonical" href="%s">' % m.group(2), 1)
    html = ld_json(html)
    if html != antes:
        arq.write_text(html, encoding='utf-8')
        print('atualizado', arq.name)


def sitemap():
    conteudo = (RAIZ / 'js' / 'conteudo.js').read_text(encoding='utf-8')
    posts = re.findall(r"slug: '([a-z0-9-]+)', data: '(\d{4}-\d{2}-\d{2})'", conteudo)
    hoje = datetime.date.today().isoformat()
    urls = [(p, hoje) for p in PAGINAS]
    urls += [('/post?p=' + s, d) for s, d in posts]
    linhas = ['<?xml version="1.0" encoding="UTF-8"?>',
              '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u, d in urls:
        linhas.append('  <url><loc>%s</loc><lastmod>%s</lastmod></url>' % (absoluto(u).replace('&', '&amp;'), d))
    linhas.append('</urlset>')
    (RAIZ / 'sitemap.xml').write_text('\n'.join(linhas) + '\n', encoding='utf-8')
    print('sitemap.xml:', len(urls), 'endereços')


def robots():
    arq = RAIZ / 'robots.txt'
    linhas = [l for l in arq.read_text(encoding='utf-8').splitlines() if l.strip() and not l.startswith('Sitemap:')]
    linhas.append('Sitemap: ' + DOMINIO + '/sitemap.xml')
    arq.write_text('\n'.join(linhas) + '\n', encoding='utf-8')


if __name__ == '__main__':
    for arq in sorted(RAIZ.glob('*.html')):
        pagina(arq)
    sitemap()
    robots()
