#!/usr/bin/env python3
"""Builds the printable wall calendar (A4 portrait, one month a page) that is given to customers.

  python3 scripts/make-calendar.py 2027 <photo-dir> <out.html> [--notes] [--onepage]

  --notes    adds a line a month about Japanese food culture (for the "Japan" edition)
  --onepage  the whole year on one A4 page instead of thirteen
<photo-dir> may hold captions.json: {"01": "Fushimi Inari, Kyoto", …} printed on each photo;
its "_pos" entry, {"06": "50% 0%"}, says which part of a photo to keep when it is cropped (CSS background-position).
  "Google Chrome" --headless --no-pdf-header-footer --print-to-pdf=<out.pdf> <out.html>

<photo-dir> holds cover.jpg and 01.jpg … 12.jpg (the restaurant's own photos). Swedish public holidays
(red) and a few well-known days are worked out here, nothing is fetched.
"""
import calendar, datetime as dt, html, sys, pathlib

MONTHS = ['Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni', 'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December']
DAYS = ['Mån', 'Tis', 'Ons', 'Tors', 'Fre', 'Lör', 'Sön']
# one line a month about Japanese food culture: (old Japanese month name, kanji, title, text)
CULTURE = [
    ('Mutsuki', '睦月', 'Oshōgatsu – nyåret', 'Japans största högtid. Familjen samlas kring osechi, nyårsmat i lackade askar, och i Tokyo hålls årets första tonfiskauktion.'),
    ('Kisaragi', '如月', 'Setsubun – ehōmaki', 'I början av februari äter man en hel, oskuren sushirulle under tystnad, vänd mot årets lyckoriktning. Det sägs ge tur hela året.'),
    ('Yayoi', '弥生', 'Hinamatsuri – dockfesten', 'Den 3 mars firas flickornas dag med chirashizushi: sushiris i en skål, toppat med fisk, ägg och grönsaker i vårens färger.'),
    ('Uzuki', '卯月', 'Hanami – körsbärsblom', 'När körsbärsträden blommar äter man under dem. I matlådan ligger ofta inarizushi, ris i söt friterad tofu.'),
    ('Satsuki', '皐月', 'Hatsugatsuo – årets första bonito', 'Vårens första bonito har varit en eftertraktad delikatess sedan Edo-tiden, då nigirisushin föddes som snabbmat i Tokyo.'),
    ('Minazuki', '水無月', 'Sushins dag', 'Den 18 juni firas Internationella sushidagen världen över. Ett bra skäl att prova en bit du aldrig har ätit förut.'),
    ('Fumizuki', '文月', 'Unagi – sommarens ål', 'På årets hetaste dagar äter japanerna grillad ål, unagi, som sedan gammalt sägs ge kraft att orka sommarvärmen.'),
    ('Hazuki', '葉月', 'Obon', 'I mitten av augusti reser man hem till familjen för att hedra förfäderna. På festbordet står ofta stora fat med sushi att dela.'),
    ('Nagatsuki', '長月', 'Tsukimi – månskådning', 'Höstens fullmåne firas med risbollar, och fisken sanma är i säsong. Dess namn skrivs med tecknen för höst, svärd och fisk.'),
    ('Kannazuki', '神無月', 'Shinmai – årets nya ris', 'Nu skördas det nya riset. Riset, shari, är sushins själ: en sushikock sägs öva i åratal bara på det.'),
    ('Shimotsuki', '霜月', 'Sushi no hi', 'Den 1 november är sushins dag i Japan, mitt i skördetiden när det nya riset och höstens fisk är som bäst.'),
    ('Shiwasu', '師走', 'Toshikoshi – årets sista måltid', 'På nyårsafton äter man långa bovetenudlar för ett långt liv. Vintern är också säsong för fet gulstjärt, buri.'),
]


def easter(y):  # Gregorian computus (anonymous algorithm)
    a, b, c = y % 19, y // 100, y % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    return dt.date(y, month, (h + l - 7 * m + 114) % 31 + 1)


def first_weekday(y, m, d, wd):  # first date on or after y-m-d that falls on weekday wd (Mon=0)
    x = dt.date(y, m, d)
    return x + dt.timedelta((wd - x.weekday()) % 7)


def last_sunday(y, m):
    x = dt.date(y, m, calendar.monthrange(y, m)[1])
    return x - dt.timedelta((x.weekday() - 6) % 7)


def days(y):
    e = easter(y)
    D = dt.timedelta
    red = {  # helgdagar
        dt.date(y, 1, 1): 'Nyårsdagen', dt.date(y, 1, 6): 'Trettondedag jul',
        e - D(2): 'Långfredagen', e: 'Påskdagen', e + D(1): 'Annandag påsk',
        dt.date(y, 5, 1): 'Första maj', e + D(39): 'Kristi himmelsfärdsdag', e + D(49): 'Pingstdagen',
        dt.date(y, 6, 6): 'Sveriges nationaldag', first_weekday(y, 6, 20, 5): 'Midsommardagen',
        first_weekday(y, 10, 31, 5): 'Alla helgons dag',
        dt.date(y, 12, 25): 'Juldagen', dt.date(y, 12, 26): 'Annandag jul',
    }
    eve = {  # helgdagsaftnar: not public holidays by law, but treated as such
        e - D(1): 'Påskafton', first_weekday(y, 6, 19, 4): 'Midsommarafton',
        dt.date(y, 12, 24): 'Julafton', dt.date(y, 12, 31): 'Nyårsafton',
    }
    other = {
        dt.date(y, 2, 14): 'Alla hjärtans dag', e - D(47): 'Fettisdagen', dt.date(y, 4, 30): 'Valborg',
        last_sunday(y, 5): 'Mors dag', dt.date(y, 6, 18): 'Sushins dag', dt.date(y, 10, 4): 'Kanelbullens dag', dt.date(y, 11, 1): 'Sushi no hi (Japan)',
        first_weekday(y, 11, 8, 6): 'Fars dag', dt.date(y, 12, 13): 'Lucia',
    }
    return red, eve, other


CSS = """
@page { size: A4 portrait; margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0 }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact }
body { font-family: "Avenir Next", "Helvetica Neue", Arial, sans-serif; color: #26211a }
.page { width: 210mm; height: 297mm; page-break-after: always; position: relative; overflow: hidden; background: #fffdf8 }
.photo { width: 210mm; height: 138mm; position: relative; background-size: cover; background-position: center }
.head { display: flex; align-items: baseline; justify-content: space-between; padding: 8mm 14mm 3mm }
.head h1 { font-family: Georgia, "Times New Roman", serif; font-size: 30pt; font-weight: normal; color: #8a0018 }
.head .yr { font-size: 15pt; color: #9a9184; letter-spacing: .12em }
table { width: 182mm; margin: 0 14mm; border-collapse: collapse; table-layout: fixed }
th { font-size: 8pt; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #9a9184; padding: 0 0 2mm; text-align: left }
th.wk, td.wk { width: 9mm; color: #b9b1a4; font-size: 7.5pt; text-align: left; border: 0; vertical-align: top; padding-top: 2mm }
td { height: 19.4mm; border-top: .25mm solid #e3dccf; vertical-align: top; padding: 1.6mm 1mm 0 }
td .n { font-size: 15pt; line-height: 1 }
td .t { font-size: 6.6pt; line-height: 1.15; margin-top: 1mm; color: #6e665b }
td.red .n, td.red .t, th.sun { color: #c0001f }
td.out .n { color: #d8d1c5 }
.notes .photo { height: 118mm }
.notes td { height: 17.6mm }
.cap { position: absolute; right: 0; bottom: 0; background: rgba(0,0,0,.55); color: #fff; font-size: 8pt; letter-spacing: .06em; padding: 1.6mm 4mm }
.one .photo { height: 70mm }
.one .head { padding: 6mm 12mm 2mm }
.one .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4.5mm 8mm; padding: 0 12mm }
.one h3 { font-family: Georgia, serif; font-size: 11pt; font-weight: normal; color: #8a0018; margin-bottom: .8mm }
.one table { width: 100%; margin: 0 }
.one th { font-size: 5.6pt; padding: 0 0 .6mm; text-align: center; letter-spacing: 0 }
.one td { height: 4.9mm; border: 0; padding: 0; text-align: center; vertical-align: middle; font-size: 8pt }
.one td.red { color: #c0001f; font-weight: 600 }
.one .hol { position: absolute; left: 12mm; right: 12mm; bottom: 13mm; font-size: 6.6pt; line-height: 1.5; color: #6e665b; border-top: .25mm solid #e3dccf; padding-top: 2.5mm }
.one .hol b { color: #c0001f; font-weight: 600 }
.note { position: absolute; left: 14mm; right: 14mm; bottom: 15mm; display: flex; gap: 6mm; align-items: center; border-top: .25mm solid #e3dccf; padding-top: 4mm }
.note .kanji { font-family: "Hiragino Mincho ProN", "Yu Mincho", serif; font-size: 27pt; color: #8a0018; line-height: 1; white-space: nowrap }
.note .jp { font-size: 7pt; letter-spacing: .14em; text-transform: uppercase; color: #9a9184; margin-top: 1.5mm; text-align: center }
.note h2 { font-family: Georgia, serif; font-size: 12pt; font-weight: normal; color: #8a0018; margin-bottom: 1mm }
.note p { font-size: 9pt; line-height: 1.4; color: #5d554b }
.foot { position: absolute; left: 14mm; right: 14mm; bottom: 7mm; display: flex; justify-content: space-between; font-size: 8pt; color: #9a9184 }
.foot b { color: #8a0018; font-weight: 600 }
.cover .photo { height: 297mm }
.cover .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.05) 35%, rgba(0,0,0,.72) 100%) }
.cover .txt { position: absolute; left: 16mm; right: 16mm; bottom: 20mm; color: #fff }
.cover .big { font-family: Georgia, serif; font-size: 96pt; line-height: 1 }
.cover .wish { font-family: Georgia, serif; font-size: 25pt; margin-top: 4mm }
.cover .sub { font-size: 11pt; margin-top: 5mm; opacity: .9; letter-spacing: .04em }
"""


def one_page(y, photo, red, eve, cap):
    cal = calendar.Calendar(firstweekday=0)
    blocks = []
    for m in range(1, 13):
        rows = ''
        for week in cal.monthdatescalendar(y, m):
            rows += '<tr>' + ''.join('<td></td>' if d.month != m else f'<td class="{"red" if d in red or d in eve or d.weekday() == 6 else ""}">{d.day}</td>' for d in week) + '</tr>'
        head = '<tr>' + ''.join(f'<th class="{"sun" if i == 6 else ""}">{d[0]}</th>' for i, d in enumerate(DAYS)) + '</tr>'
        blocks.append(f'<div><h3>{MONTHS[m - 1]}</h3><table>{head}{rows}</table></div>')
    hol = ' · '.join(f'<b>{d.day}/{d.month}</b> {html.escape(n)}' for d, n in sorted({**eve, **red}.items()))
    return f'''<section class="page one"><div class="photo" style="background-image:url('{photo}')">{cap}</div>
<div class="head"><h1>Ichiban Sushi</h1><div class="yr">{y}</div></div>
<div class="grid">{''.join(blocks)}</div>
<div class="hol">{hol}</div>
<div class="foot"><span><b>Ichiban Sushi</b> · Södra Vägen 91, Göteborg · 031-83 17 86</span><span>www.ichiban.biz</span></div></section>'''


def month_page(y, m, photo, red, eve, other, notes=False, cap='', pos='center'):
    cal = calendar.Calendar(firstweekday=0)
    rows = []
    for week in cal.monthdatescalendar(y, m):
        cells = [f'<td class="wk">v.{week[0].isocalendar()[1]}</td>']
        for d in week:
            cls, label = [], ''
            if d.month != m:
                cells.append(f'<td class="out"><div class="n">{d.day}</div></td>')
                continue
            if d in red or d.weekday() == 6: cls.append('red')
            label = red.get(d) or eve.get(d) or other.get(d) or ''
            if d in eve: cls.append('red')
            cells.append(f'<td class="{" ".join(cls)}"><div class="n">{d.day}</div>' + (f'<div class="t">{html.escape(label)}</div>' if label else '') + '</td>')
        rows.append('<tr>' + ''.join(cells) + '</tr>')
    head = '<tr><th class="wk"></th>' + ''.join(f'<th class="{"sun" if i == 6 else ""}">{d}</th>' for i, d in enumerate(DAYS)) + '</tr>'
    note = f'''<div class="note"><div><div class="kanji">{CULTURE[m - 1][1]}</div><div class="jp">{CULTURE[m - 1][0]}</div></div><div><h2>{html.escape(CULTURE[m - 1][2])}</h2><p>{html.escape(CULTURE[m - 1][3])}</p></div></div>''' if notes else ''
    return f'''<section class="page{" notes" if notes else ""}"><div class="photo" style="background-image:url('{photo}');background-position:{pos}">{cap}</div>
<div class="head"><h1>{MONTHS[m - 1]}</h1><div class="yr">{y}</div></div>
<table>{head}{''.join(rows)}</table>
{note}
<div class="foot"><span><b>Ichiban Sushi</b> · Södra Vägen 91, Göteborg · 031-83 17 86</span><span>www.ichiban.biz</span></div></section>'''


def main():
    import json
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    notes, onepage = '--notes' in sys.argv, '--onepage' in sys.argv
    y, photos, out = int(args[0]), pathlib.Path(args[1]).resolve(), pathlib.Path(args[2])
    red, eve, other = days(y)
    if not notes: other.pop(dt.date(y, 11, 1), None)
    uri = lambda name: (photos / name).as_uri()
    caps = json.loads((photos / 'captions.json').read_text(encoding='utf-8')) if (photos / 'captions.json').exists() else {}
    cap = lambda k: f'<div class="cap">{html.escape(caps[k])}</div>' if caps.get(k) else ''
    if onepage:
        pages = [one_page(y, uri('cover.jpg' if not caps else '12.jpg'), red, eve, cap('12') if caps else '')]
    else:
        pages = [f'''<section class="page cover"><div class="photo" style="background-image:url('{uri('cover.jpg')}')"></div><div class="shade"></div>
<div class="txt"><div class="big">{y}</div><div class="wish">Gott Nytt År önskar Ichiban Sushi</div>
<div class="sub">Södra Vägen 91, Göteborg · www.ichiban.biz</div></div></section>''']
        pages += [month_page(y, m, uri(f'{m:02d}.jpg'), red, eve, other, notes, cap(f'{m:02d}'), (caps.get('_pos') or {}).get(f'{m:02d}', 'center')) for m in range(1, 13)]
    out.write_text(f'<!doctype html><html lang="sv"><meta charset="utf-8"><title>Ichiban Sushi — kalender {y}</title><style>{CSS}</style>{"".join(pages)}</html>', encoding='utf-8')


if __name__ == '__main__':
    main()
