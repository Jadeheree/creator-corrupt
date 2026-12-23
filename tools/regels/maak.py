# Maakt voorwaarden.pdf en spelregels.pdf en zet dezelfde tekst op aanmelden.html en regels.html.
# Gebruik (vanuit de map van de site): python3 tools/regels/maak.py   (nodig: node met playwright, en pdfinfo)
import os, sys, re, base64, subprocess, datetime
HIER = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.dirname(os.path.dirname(HIER))
sys.path.insert(0, HIER)
from inhoud import VERSIE, DOCS
V = datetime.date.today().strftime('%Y%m%d')
logo = base64.b64encode(open(os.path.join(SITE, 'img/logo.png'), 'rb').read()).decode()

def secties_pdf(d):
    h = ''
    for i, (t, soort, items) in enumerate(d['secties'], 1):
        h += f'<section><h2><span>{i}</span>{t}</h2>'
        if soort == 'table': h += '<table>' + ''.join(f'<tr><td>{a}</td><td>{b}</td></tr>' for a, b in items) + '</table>'
        elif soort == 'ol': h += '<ol>' + ''.join(f'<li><span class="nr">{n:02d}</span><span>{x}</span></li>' for n, x in enumerate(items, 1)) + '</ol>'
        else: h += '<ul>' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>'
        h += '</section>'
    return h

def secties_web(d, ind):
    h = f'{ind}<p class="intro">{d["intro"]}</p>\n'
    for i, (t, soort, items) in enumerate(d['secties'], 1):
        h += f'{ind}<h4><span>{i}</span>{t}</h4>\n'
        if soort == 'table': h += f'{ind}<table class="aan-limieten">\n' + ''.join(f'{ind}  <tr><td>{a}</td><td>{b}</td></tr>\n' for a, b in items) + f'{ind}</table>\n'
        else:
            tag = 'ol' if soort == 'ol' else 'ul'
            h += f'{ind}<{tag}>\n' + ''.join(f'{ind}  <li>{x}</li>\n' for x in items) + f'{ind}</{tag}>\n'
    h += f'{ind}<p class="aan-regels-akkoord">{d["akkoord"]}</p>\n'
    h += f'{ind}<p class="aan-regels-eind">Einde van {d["titel"].lower()} &middot; versie {VERSIE}</p>\n'
    return h

CSS = '''@page{size:A4;margin:16mm 0 14mm}@page:first{margin-top:0}
*{box-sizing:border-box}body{margin:0;font:400 10.2pt/1.5 Inter,sans-serif;color:#2b2438;-webkit-print-color-adjust:exact;print-color-adjust:exact}
header{background:#130d1f;padding:34px 48px 30px;display:flex;justify-content:space-between;align-items:center;border-bottom:9px solid #5b2aa6}
header img{width:230px}header .t{text-align:right}header h1{margin:0;color:#fff;font:800 25pt/1.05 Inter,sans-serif}
header p{margin:10px 0 0;color:#c7a6ff;font-size:10pt}
main{padding:26px 48px 30px}.intro{margin:0 0 6px;color:#4a4158}
section{margin-top:16px}
h2{margin:0 0 6px;display:flex;align-items:center;gap:8px;font:800 14.5pt Inter,sans-serif;color:#2a1252;break-after:avoid;border-left:6px solid #8b4dff;padding-left:12px}
h2 span{color:#8b4dff}ul,ol{list-style:none;margin:0;padding:0}
li{padding:6px 0 6px 26px;border-bottom:1px solid #dcd6e6;position:relative;break-inside:avoid}
ul li::before{content:"";position:absolute;left:4px;top:12px;width:8px;height:8px;background:#8b4dff}
ol li{display:flex;gap:16px;padding-left:4px}ol .nr{flex:none;width:22px;font-weight:800;color:#8b4dff}
b{color:#2a1252}table{width:100%;border-collapse:collapse}td{padding:6px 2px;border-bottom:1px solid #dcd6e6}td:last-child{text-align:right;font-weight:700;color:#2a1252}
.akkoord{margin-top:22px;padding:16px 20px;background:#f1edfb;border-left:6px solid #8b4dff;break-inside:avoid}
.voet{margin-top:16px;font-size:8.5pt;color:#8a8199}'''

os.makedirs(os.path.join(HIER, 'build'), exist_ok=True)
for d in DOCS:
    k1, k2 = d['kop']
    open(os.path.join(HIER, 'build', d['id'] + '.html'), 'w').write(f'''<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><title>Creator Corrupt - {d["titel"]}</title><style>{CSS}</style></head><body>
<header><img src="data:image/png;base64,{logo}" alt="Creator Corrupt"><div class="t"><h1>{k1}{"<br>" + k2 if k2 else ""}</h1><p>Minecraft Java Edition · versie {VERSIE}</p></div></header>
<main><p class="intro">{d["intro"]}</p>{secties_pdf(d)}<div class="akkoord">{d["akkoord"]}</div><p class="voet">Creator Corrupt · {d["titel"]} · versie {VERSIE}</p></main></body></html>''')
subprocess.run(['node', os.path.join(HIER, 'pdf.js'), SITE] + [d['id'] for d in DOCS], check=True)
pag = {d['id']: int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', os.path.join(SITE, d['id'] + '.pdf')], capture_output=True, text=True).stdout).group(1)) for d in DOCS}

def vervang(pad, naam, nieuw):
    s = open(pad, encoding='utf-8').read()
    b, e = f'<!-- {naam}:BEGIN -->', f'<!-- {naam}:END -->'
    i, j = s.index(b), s.index(e)
    s = s[:i] + b + '\n' + nieuw + s[j:]
    open(pad, 'w', encoding='utf-8').write(s)

# aanmelden.html: per document een leesvak met eigen vinkje
blok = '''        <div class="aan-let-op" role="note">
          <strong>Echt, echt, echt belangrijk: lees dit helemaal!</strong>
          <p>Deze regels komen later terug, dus zorg dat je ze goed kent. Lees beide documenten tot het einde. Daarna kun je per document akkoord geven.</p>
        </div>
'''
for n, d in enumerate(DOCS, 1):
    pdf = f'{d["id"]}.pdf?v={V}'
    blok += f'''        <section class="aan-regels-wrap" data-doc="{d["id"]}" aria-labelledby="regels-t-{d["id"]}">
          <div class="aan-regels-head">
            <h4 id="regels-t-{d["id"]}"><span class="aan-doc-nr">{n}</span>{d["titel"]}</h4>
            <span class="aan-doc-links"><a href="{pdf}" target="_blank" rel="noopener">Bekijken</a><a href="{pdf}" download="Creator Corrupt - {d["titel"]}.pdf">Download</a></span>
          </div>
          <ol class="regel-status" aria-label="Status {d["titel"].lower()}">
            <li data-s="lezen">Lezen</li>
            <li data-s="gelezen">Gelezen</li>
            <li data-s="akkoord">Akkoord</li>
          </ol>
          <div class="aan-regels" tabindex="0" aria-label="{d["titel"]}, scrollbaar">
{secties_web(d, "            ")}          </div>
          <p class="aan-small regels-hint">Scroll tot het einde. Daarna kun je akkoord geven.</p>
          <label class="check aan-akkoord"><input type="checkbox" name="{d["id"]}" value="akkoord" required disabled><span>{d["vinkje"]}</span></label>
        </section>
'''
vervang(os.path.join(SITE, 'aanmelden.html'), 'REGELS', blok + '        ')

# regels.html: download, openen en meteen lezen op de pagina
blok = ''
for d in DOCS:
    pdf = f'{d["id"]}.pdf?v={V}'
    blok += f'''    <article class="regels-doc" id="{d["id"]}">
      <div class="download">
        <div class="pdf-icon" aria-hidden="true">PDF</div>
        <div class="download-info">
          <strong>{d["titel"]}</strong>
          <span>PDF &middot; {pag[d["id"]]} pagina{"'s" if pag[d["id"]] != 1 else ""} &middot; versie {VERSIE}</span>
        </div>
        <div class="download-knoppen">
          <a class="btn btn-ghost" href="{pdf}" target="_blank" rel="noopener">Openen</a>
          <a class="btn" href="{pdf}" download="Creator Corrupt - {d["titel"]}.pdf">Download</a>
        </div>
      </div>
      <details class="regels-lees">
        <summary>Lees {d["titel"].lower()} hier, zonder te downloaden</summary>
        <div class="aan-regels regels-lees-tekst">
{secties_web(d, "          ")}        </div>
      </details>
    </article>
'''
vervang(os.path.join(SITE, 'regels.html'), 'REGELS', blok + '    ')
print('klaar', pag)
