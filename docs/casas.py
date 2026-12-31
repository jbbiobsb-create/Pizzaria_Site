#!/usr/bin/env python3
"""Gera as páginas estáticas das casas (pizzaria-vicente-pires.html, pizzaria-asa-sul.html, pizzaria-sig.html).

Cada casa tem uma página com título, descrição, endereço, telefone, horário e dados para o Google (JSON-LD)
já no HTML, para aparecer na busca local ("pizzaria asa sul") e na prévia do WhatsApp sem depender de JS.
O js/pages/site.js completa a página com os dados do banco (status do forno, links da TagMe, mapa).
O endereço antigo loja?l=<casa> redireciona com 301 para estas páginas (vercel.json).

Os dados abaixo são os da tabela lojas e do config (Painel). Se mudar endereço, telefone ou horário no painel,
mude aqui também e rode, na raiz do repositório:  python3 docs/casas.py && python3 docs/dominio.py
"""
import json, pathlib, html, sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / 'docs'))
from dominio import DOMINIO as D  # um domínio só, definido em docs/dominio.py
HORARIO_TXT = 'Todos os dias, das 18h às 23h30'
HORARIO_LD = [{'@type': 'OpeningHoursSpecification',
               'dayOfWeek': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
               'opens': '18:00', 'closes': '23:30'}]

CASAS = [
    dict(slug='vicente-pires', nome='Vicente Pires', titulo="Sesconetto's Vicente Pires",
         title="Pizzaria em Vicente Pires | Sesconetto's Pizza Napolitana",
         desc="Sesconetto's Vicente Pires: pizzaria napolitana com forno a lenha na Rua 12, Chácara 152/1. Delivery, retirada e reserva de mesa, das 18h às 23h30.",
         rua='Rua 12, Chácara 152/1, Loja 1', bairro='Vicente Pires', cep='72007-655',
         lat=-15.7944944064822, lng=-48.0394023669569, tel='(61) 98220-5432', wa='5561982205432',
         reserva='https://usetag.me/sesconettospizzeria', mapa='https://g.co/kgs/gmQiNoH', desde='Fevereiro de 2022',
         img='/img/pizza-forno.jpg', img_w=452, img_h=678,
         alt='Fatia de pizza com tomatinhos e mussarela de búfala erguida da travessa, queijo puxando',
         texto='A primeira casa, onde tudo começou com oito lugares e móveis da família, e que cresceu junto com os clientes.',
         dif=[('casa', "A primeira Sesconetto's"), ('moto', 'Delivery e retirada'), ('brinde', 'Pacote para grupos de 15 a 40 pessoas')]),
    dict(slug='asa-sul', nome='Asa Sul', titulo="Sesconetto's Asa Sul",
         title="Pizzaria na Asa Sul (CLS 105) | Sesconetto's",
         desc="Sesconetto's Asa Sul: pizzaria napolitana com forno a lenha na CLS 105 Bloco B, 105 Sul. Delivery, retirada e reserva de mesa, das 18h às 23h30.",
         rua='CLS 105 Bloco B, Loja 34', bairro='Asa Sul', cep='70344-520',
         lat=-15.8113569, lng=-47.8975066, tel='(61) 98206-0532', wa='5561983099551',
         reserva='https://usetag.me/sesconettosnapoletana', mapa='https://maps.app.goo.gl/PcRrPHm9K6wYgx8Z6', desde='Dezembro de 2025',
         img='/img/fotos/fachada-sesconettos-105-sul-asa-sul-1600.webp', img_w=1600, img_h=1067,
         alt="Fachada amarela da Sesconetto's na 105 Sul, Asa Sul, com letreiro, arco de tijolos e flores",
         texto='A nossa casa mais nova fica na CLS 105 Bloco B, na Asa Sul. Salão amplo e bem iluminado, com área externa.',
         dif=[('folha', 'Área externa'), ('moto', 'Delivery e retirada'), ('brinde', 'Pacote para grupos de 15 a 30 pessoas')]),
    dict(slug='sig', nome='SIG', titulo="Sesconetto's SIG",
         title="Pizzaria no SIG, perto do Sudoeste | Sesconetto's",
         desc="Sesconetto's SIG: pizzaria napolitana com forno a lenha no SIG Quadra 8, perto do Sudoeste. Delivery, retirada e reserva de mesa, das 18h às 23h30.",
         rua='SIG Quadra 8, Lotes 2265/2275', bairro='Zona Industrial', cep='70610-480',
         lat=-15.7953, lng=-47.9167, tel='(61) 98309-9151', wa='5561983099551',
         reserva='https://usetag.me/sesconettosig', mapa='https://g.co/kgs/EPrA1ew', desde='2º semestre de 2025',
         img='/img/chef.jpg', img_w=1058, img_h=887,
         alt="Chef de boina e dólmã da Sesconetto's segurando uma pizza na tábua",
         texto="No SIG Quadra 8, perto do Sudoeste. É a casa da Vivência Sesconetto's, o curso em que o chef ensina a massa e o forno.",
         dif=[('chef', "Sede da Vivência Sesconetto's"), ('moto', 'Delivery e retirada'), ('brinde', 'Pacote para grupos de 15 a 30 pessoas')]),
]


def endereco(c):
    return f"{c['rua']}, {c['bairro']}, Brasília - DF, {c['cep']}"


def mime(img):
    return 'image/webp' if img.endswith('.webp') else 'image/jpeg'


def ld(c):
    url = f"{D}/pizzaria-{c['slug']}"
    return {
        '@context': 'https://schema.org', '@type': 'Restaurant', '@id': url + '#loja',
        'name': f"Sesconetto's Pizzeria {c['nome']}", 'url': url,
        'parentOrganization': {'@id': D + '/#org'},
        'image': D + c['img'], 'telephone': '+55 ' + c['tel'].replace('(', '').replace(')', ''),
        'address': {'@type': 'PostalAddress', 'streetAddress': c['rua'] + (', ' + c['bairro'] if c['slug'] == 'vicente-pires' else ''),
                    'addressLocality': 'Brasília', 'addressRegion': 'DF', 'postalCode': c['cep'], 'addressCountry': 'BR'},
        'geo': {'@type': 'GeoCoordinates', 'latitude': c['lat'], 'longitude': c['lng']},
        'openingHoursSpecification': HORARIO_LD,
        'servesCuisine': ['Pizza', 'Pizza napolitana'], 'priceRange': '$$',
        'hasMenu': D + '/cardapio', 'acceptsReservations': c['reserva'],
    }


def breadcrumb(c):
    return {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Início', 'item': D + '/'},
        {'@type': 'ListItem', 'position': 2, 'name': 'Nossas lojas', 'item': D + '/lojas'},
        {'@type': 'ListItem', 'position': 3, 'name': c['nome'], 'item': f"{D}/pizzaria-{c['slug']}"}]}


E = lambda s: html.escape(s, quote=False).replace('"', '&quot;')


def pagina(c):
    url = f"{D}/pizzaria-{c['slug']}"
    outras = [o for o in CASAS if o['slug'] != c['slug']]
    dif = ''.join(f'<li><span class="ic" data-icone="{ic}"></span><div><b>{E(t)}</b></div></li>' for ic, t in c['dif'])
    outras_html = ''.join(
        f'<a class="outra-casa" href="/pizzaria-{o["slug"]}"><span class="ic-w" data-icone="pin"></span><span><b>{E(o["titulo"])}</b><small>{E(endereco(o))}</small></span><span class="ic-w seta" data-icone="chevron-dir"></span></a>'
        for o in outras)
    mapa_embed = f"https://maps.google.com/maps?q={c['lat']},{c['lng']}&z=16&output=embed"
    return f'''<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content">
  <title>{E(c['title'])}</title>
  <meta name="description" content="{E(c['desc'])}">
  <meta property="og:type" content="restaurant">
  <meta property="og:site_name" content="Sesconetto's Pizzeria">
  <meta property="og:locale" content="pt_BR">
  <meta property="og:title" content="{E(c['title'])}">
  <meta property="og:description" content="{E(c['desc'])}">
  <meta property="og:url" content="{url}">
  <link rel="canonical" href="{url}">
  <meta property="og:image" content="{D}{c['img']}">
  <meta property="og:image:type" content="{mime(c['img'])}">
  <meta property="og:image:width" content="{c['img_w']}">
  <meta property="og:image:height" content="{c['img_h']}">
  <meta property="og:image:alt" content="{E(c['alt'])}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{E(c['title'])}">
  <meta name="twitter:description" content="{E(c['desc'])}">
  <meta name="twitter:image" content="{D}{c['img']}">
  <meta name="twitter:image:alt" content="{E(c['alt'])}">
  <meta name="theme-color" content="#171717">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" type="image/png" sizes="32x32" href="/img/icons/favicon-32.png">
  <link rel="icon" type="image/png" sizes="48x48" href="/img/icons/favicon-48.png">
  <link rel="apple-touch-icon" href="/img/icons/apple-touch-icon.png">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="Sesconetto's">
  <link rel="preconnect" href="https://jifjovojwmlnsgoqdloh.supabase.co" crossorigin>
  <link rel="preload" href="/fonts/dmsans.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/cormorant-500.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/css/style.css">
  <link rel="modulepreload" href="/js/ui.js">
  <link rel="modulepreload" href="/js/api.js">
  <link rel="modulepreload" href="/js/supabase.js">
  <link rel="modulepreload" href="/js/util.js">
  <link rel="modulepreload" href="/js/icons.js">
  <link rel="modulepreload" href="/js/cart.js">
  <link rel="modulepreload" href="/js/config.js">
  <link rel="modulepreload" href="/js/pwa.js">
  <link rel="modulepreload" href="/js/institucional.js">
  <link rel="modulepreload" href="/js/conteudo.js">
  <script type="application/ld+json">
{json.dumps(ld(c), ensure_ascii=False, indent=1)}
</script>
  <script type="application/ld+json">
{json.dumps(breadcrumb(c), ensure_ascii=False, indent=1)}
</script>
</head>
<body class="modo-site" data-site="loja" data-loja-slug="{c['slug']}">
  <a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
  <main id="conteudo" tabindex="-1">
    <section class="secao loja-topo">
      <div class="container inst-container">
        <p class="muted small"><a href="/">Início</a> · <a href="/lojas">Nossas lojas</a> · {E(c['nome'])}</p>
        <h1 class="loja-titulo" data-loja-titulo>{E(c['titulo'])}</h1>
        <div data-loja>
          <div class="casa-topo">
            <img class="casa-foto" data-img-slot="casa-{c['slug']}" src="{c['img']}" alt="{E(c['alt'])}" width="{c['img_w']}" height="{c['img_h']}" decoding="async" fetchpriority="high">
            <div class="casa-principal">
              <p class="casa-endereco">{E(endereco(c))}</p>
              <a class="btn btn-lg" href="/cardapio">Pedir pizza</a>
              <p class="casa-outras-acoes">
                <a href="{c['reserva']}" target="_blank" rel="noopener">Reservar mesa</a>
                <a href="https://wa.me/{c['wa']}" target="_blank" rel="noopener">WhatsApp da casa</a>
                <a href="{c['mapa']}" target="_blank" rel="noopener">Como chegar</a>
              </p>
            </div>
          </div>
          <div class="dois-col casa-info">
            <div>
              <h2>A casa</h2>
              <p>{E(c['texto'])}</p>
              <ul class="pontos">{dif}</ul>
              <dl class="casa-dados">
                <dt>Endereço</dt><dd>{E(endereco(c))}</dd>
                <dt>Telefone</dt><dd><a href="tel:+55{''.join(filter(str.isdigit, c['tel']))}">{E(c['tel'])}</a></dd>
                <dt>WhatsApp</dt><dd><a href="https://wa.me/{c['wa']}">({c['wa'][2:4]}) {c['wa'][4:9]}-{c['wa'][9:]}</a> (delivery)</dd>
                <dt>Horário</dt><dd>{HORARIO_TXT}</dd>
                <dt>Desde</dt><dd>{E(c['desde'])}</dd>
                <dt>Pagamento</dt><dd>Cartão de crédito, débito e Pix</dd>
              </dl>
            </div>
            <iframe class="casa-mapa" src="{mapa_embed}" title="Mapa da {E(c['titulo'])}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
          </div>
        </div>
      </div>
    </section>
    <section class="secao secao-clara">
      <div class="container inst-container">
        <div class="secao-titulo"><h2>Outras casas</h2></div>
        <div class="outras-casas" data-outras>{outras_html}</div>
      </div>
    </section>
  </main>
  <script type="module" src="/js/pages/site.js"></script>
</body>
</html>
'''


if __name__ == '__main__':
    for c in CASAS:
        arq = RAIZ / f"pizzaria-{c['slug']}.html"
        arq.write_text(pagina(c), encoding='utf-8')
        print('gerado', arq.name)
