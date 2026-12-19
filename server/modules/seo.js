'use strict';
// Search engines and link previews: robots.txt, sitemap.xml, canonical + Open Graph + structured data on every
// public page, redirects from the addresses the old Wix site used, and the shared links to the newer pages
// (contact, gift cards, account) so they are added in one place instead of in every HTML file.
module.exports = function init(ctx) {
  const { esc } = ctx;
  const BASE = ctx.BASE_URL;
  // indexable pages: path -> change frequency / priority
  const PAGES = { '/': ['weekly', '1.0'], '/meny': ['weekly', '0.9'], '/bestall': ['weekly', '0.9'], '/boka': ['monthly', '0.8'], '/om': ['monthly', '0.6'], '/kontakt': ['monthly', '0.6'], '/app': ['monthly', '0.6'], '/presentkort': ['monthly', '0.5'], '/integritet': ['yearly', '0.2'] };
  const NOINDEX = ['/order', '/display', '/konto', '/kvitto'];

  // ---- English pages with their own addresses. The same HTML files, sent already translated with the dictionary the
  // browser's SV/EN button uses (public/js/i18n.js), so search engines can index English as well as Swedish.
  let DICT = { STRINGS: {}, PROSE: {}, EN_PATHS: {} };
  try {
    const box = { window: {}, document: { addEventListener() {}, readyState: 'loading' }, localStorage: { getItem: () => null, setItem() {} }, location: { pathname: '/', search: '', hash: '' } };
    require('vm').runInNewContext(ctx.fs.readFileSync(ctx.path.join(ctx.PUBLIC_DIR, 'js', 'i18n.js'), 'utf8'), box);
    if (box.window.I18N && box.window.I18N._dict) DICT = box.window.I18N._dict;
  } catch (e) { console.error('seo: english dictionary not loaded:', e.message); }
  const EN = DICT.EN_PATHS;                                                   // '/meny' -> '/en/menu'
  const SV = Object.fromEntries(Object.entries(EN).map(([sv, en]) => [en, sv])); // '/en/menu' -> '/meny'
  const EN_META = {
    '/': ['Ichiban Sushi Gothenburg — sushi near Liseberg, poké bowls & bibimbap', 'Ichiban Sushi on Södra Vägen 91 in Gothenburg, a short walk from Liseberg and Korsvägen. Fresh sushi, poké bowls, bibimbap and dumplings — eat in or order pickup online.'],
    '/meny': ['Menu — sushi, poké bowls & hot dishes | Ichiban Sushi Gothenburg', 'The full menu at Ichiban Sushi in Gothenburg: sushi combos, poké bowls, uramaki, deluxe rolls, sashimi, hot dishes and more. Vegetarian and gluten-free options.'],
    '/bestall': ['Order sushi online — pickup in Gothenburg | Ichiban Sushi', 'Order sushi, poké bowls and hot dishes online from Ichiban Sushi on Södra Vägen 91 in Gothenburg. Choose a time, pay by card and collect your food freshly made — or pre-order and eat in.'],
    '/boka': ['Book a table — sushi restaurant near Liseberg | Ichiban Sushi Gothenburg', 'Book a table online at Ichiban Sushi on Södra Vägen 91 in Gothenburg, close to Liseberg and the Swedish Exhibition Centre. Choose day, time and number of guests — the restaurant confirms your table shortly.'],
    '/om': ['About us — Ichiban Sushi Gothenburg', 'Ichiban Sushi has been run by the couple Hongzhi and Yan since 2017 — one of the five best sushi restaurants in Gothenburg according to our guests.'],
    '/kontakt': ['Contact — Ichiban Sushi Gothenburg', 'Contact Ichiban Sushi on Södra Vägen 91 in Gothenburg, between Korsvägen and Mölndalsvägen near Liseberg: send a message, call +46 31 83 17 86 or find us with map and opening hours.'],
    '/app': ['The app — Ichiban Sushi Gothenburg', 'Get the Ichiban Sushi app for iPhone and Android: order ahead, see your orders and your bonus. Free in the App Store and on Google Play.'],
    '/presentkort': ['Gift cards — Ichiban Sushi Gothenburg', 'Give sushi as a gift: buy a digital gift card from Ichiban Sushi in Gothenburg. The code arrives by email right away and works on the website and in the restaurant.'],
  };
  const unent = (t) => t.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const reent = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function toEnglish(html, page) {
    const { STRINGS, PROSE } = DICT, meta = EN_META[page];
    html = html.replace(/<html lang="sv"/, '<html lang="en"');
    if (meta) html = html.replace(/<title>[^<]*<\/title>/, `<title>${reent(meta[0])}</title>`).replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(meta[1])}">`);
    // long paragraphs carry data-i18n="key"
    html = html.replace(/<(\w+)([^>]*\sdata-i18n="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, attrs, key) => (PROSE[key] ? `<${tag}${attrs}>${PROSE[key]}</${tag}>` : m));
    // everything else: text between tags, matched as a whole against the dictionary (never inside script or style)
    html = html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>)/).map((part, i) => (i % 2 ? part : part
      .replace(/>([^<>]+)</g, (m, text) => { const key = unent(text).trim(); return key && STRINGS[key] ? '>' + text.replace(text.trim(), reent(STRINGS[key])) + '<' : m; })
      .replace(/(placeholder|aria-label|alt|title)="([^"]+)"/g, (m, a, v) => (STRINGS[unent(v)] ? `${a}="${esc(STRINGS[unent(v)])}"` : m))
      // links stay inside the English pages where an English page exists
      .replace(/href="(\/[a-z]*)([#?][^"]*)?"/g, (m, path, rest) => (EN[path] ? `href="${EN[path]}${rest || ''}"` : m)))).join('');
    return html;
  }
  let lang = 'sv'; // set to 'en' while an English page is being put together (the filters below run synchronously)
  // Wix page addresses -> ours. 301 so search results and old links keep working after the move.
  const REDIRECTS = { '/menu': '/meny', '/bokning': '/boka', '/tamed': '/bestall', '/tracker-page': '/bestall', '/eathere': '/bestall', '/experiences': '/', '/about': '/om', '/home': '/', '/contact': '/kontakt', '/book-online': '/boka', '/order-online': '/bestall', '/online-ordering': '/bestall', '/reservations': '/boka', '/book': '/boka', '/booking': '/boka', '/book-a-table': '/boka', '/privacy-policy': '/integritet' };
  const OG_IMAGE = '/assets/img/site/share.jpg'; // 1200×630, the picture shown when a link is shared
  const PHOTOS = [OG_IMAGE, '/assets/img/site/inside.jpg', '/assets/img/site/logo-192.png?v=2'];

  const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function restaurantLd() {
    const hours = [];
    for (let d = 0; d < 7; d++) if (!ctx.closedDay(d)) { const [a, b] = ctx.openHours(d); hours.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS[d], opens: hm(a), closes: hm(b) }); }
    return {
      '@context': 'https://schema.org', '@type': 'Restaurant', '@id': BASE + '/#restaurant', name: 'Ichiban Sushi', url: BASE + '/',
      image: PHOTOS.map((x) => BASE + x), telephone: '+46 31 83 17 86', email: 'info@ichiban.biz', priceRange: '$$',
      servesCuisine: ['Sushi', 'Japanese', 'Poké', 'Korean'],
      address: { '@type': 'PostalAddress', streetAddress: 'Södra Vägen 91', postalCode: '412 63', addressLocality: 'Göteborg', addressCountry: 'SE' },
      geo: { '@type': 'GeoCoordinates', latitude: 57.6920914, longitude: 11.9912608 },
      openingHoursSpecification: hours, hasMenu: BASE + '/meny', acceptsReservations: BASE + '/boka',
      potentialAction: [
        { '@type': 'OrderAction', target: { '@type': 'EntryPoint', urlTemplate: BASE + '/bestall', inLanguage: ['sv', 'en'], actionPlatform: ['http://schema.org/DesktopWebPlatform', 'http://schema.org/MobileWebPlatform'] }, deliveryMethod: ['http://purl.org/goodrelations/v1#DeliveryModePickUp'] },
        { '@type': 'ReserveAction', target: { '@type': 'EntryPoint', urlTemplate: BASE + '/boka', inLanguage: ['sv', 'en'] }, result: { '@type': 'FoodEstablishmentReservation', name: 'Boka bord' } },
      ],
    };
  }
  function menuLd(l) {
    const menu = ctx.publicMenu(), f = (o, k) => (l === 'en' && o[k + '_en']) || o[k];
    return {
      '@context': 'https://schema.org', '@type': 'Menu', name: l === 'en' ? 'Menu — Ichiban Sushi' : 'Meny — Ichiban Sushi', url: BASE + (l === 'en' ? EN['/meny'] : '/meny'), inLanguage: l === 'en' ? 'en' : 'sv',
      hasMenuSection: menu.categories.map((c) => ({ '@type': 'MenuSection', name: f(c, 'name'),
        hasMenuItem: c.items.map((it) => ({ '@type': 'MenuItem', name: f(it, 'name'), ...(f(it, 'desc') ? { description: f(it, 'desc') } : {}), ...(it.img ? { image: BASE + (String(it.img).startsWith('/') ? it.img : '/assets/img/menu/' + it.img) } : {}),
          offers: { '@type': 'Offer', price: String(it.price), priceCurrency: 'SEK', availability: it.soldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock' } })) })),
    };
  }
  const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

  // serveStatic hands us the path it resolved, e.g. "/index.html" or "/meny.html"
  ctx.htmlFilters.push((html, filePath) => {
    if (!/<header class="site-head"|<footer class="site-foot"/.test(html)) return html; // not a public site page (admin, display board)
    const page = filePath.replace(/index\.html$/, '').replace(/\.html$/, '') || '/';
    const en = lang === 'en' && EN[page] && EN_META[page];
    const title = en ? esc(en[0]) : (html.match(/<title>([^<]*)<\/title>/) || [])[1] || 'Ichiban Sushi';
    const desc = en ? esc(en[1]) : (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
    const url = BASE + (en ? EN[page] : page === '/' ? '/' : page);
    const head = [];
    // the two language versions of a page point at each other
    if (EN[page] && !NOINDEX.includes(page)) head.push(`<link rel="alternate" hreflang="sv" href="${esc(BASE + (page === '/' ? '/' : page))}">`, `<link rel="alternate" hreflang="en" href="${esc(BASE + EN[page])}">`, `<link rel="alternate" hreflang="x-default" href="${esc(BASE + (page === '/' ? '/' : page))}">`);
    if (NOINDEX.includes(page)) head.push('<meta name="robots" content="noindex">');
    else {
      if (!/rel="canonical"/.test(html)) head.push(`<link rel="canonical" href="${esc(url)}">`);
      if (!/property="og:title"/.test(html)) head.push(
        '<meta property="og:type" content="restaurant">', '<meta property="og:site_name" content="Ichiban Sushi">', `<meta property="og:locale" content="${en ? 'en_GB' : 'sv_SE'}">`, `<meta property="og:locale:alternate" content="${en ? 'sv_SE' : 'en_GB'}">`,
        `<meta property="og:url" content="${esc(url)}">`, `<meta property="og:title" content="${title}">`, ...(desc ? [`<meta property="og:description" content="${desc}">`] : []),
        `<meta property="og:image" content="${esc(BASE + OG_IMAGE)}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', '<meta name="twitter:card" content="summary_large_image">');
      if (!/ld\+json/.test(html)) { if (page === '/' || page === '/om' || page === '/kontakt' || page === '/boka' || page === '/bestall') head.push(ld(restaurantLd())); if (page === '/meny') head.push(ld(restaurantLd()), ld(menuLd(en ? 'en' : 'sv'))); }
    }
    if (head.length) html = html.replace('</head>', head.join('\n') + '\n</head>');
    // shared links to the newer pages
    if (!/href="\/kontakt"/.test(html.split('<main')[0])) html = html.replace(/(<a href="\/om"[^>]*>Om oss<\/a>)/, `$1\n      <a href="/kontakt"${page === '/kontakt' ? ' aria-current="page"' : ''}>Kontakt</a>`);
    // the page about the app sits between "Om oss" and "Kontakt" on every page
    if (!/href="\/app"/.test(html.split('<main')[0])) html = html.replace(/(<a href="\/om"[^>]*>Om oss<\/a>)/, `$1\n      <a href="/app"${page === '/app' ? ' aria-current="page"' : ''}>Appen</a>`);
    // seasonal: the Christmas gift (printable calendar) at the far right of the menu, until the end of January
    if (Date.now() < Date.parse('2027-02-01') && !/href="\/kalender"/.test(html.split('<main')[0])) html = html.replace(/(<a class="cta" href="\/bestall"[^>]*>[^<]*<\/a>)/, `$1\n      <a href="/kalender"${page === '/kalender' ? ' aria-current="page"' : ''}>🎁 Julklapp</a>`);
    if (!/href="\/presentkort"/.test(html)) html = html.replace(/<a href="\/integritet">Integritetspolicy<\/a>/, '<a href="/presentkort">Presentkort</a> · <a href="/konto">Mitt konto</a> · <a href="/kontakt">Kontakt</a> · <a href="/integritet">Integritetspolicy</a>');
    return html;
  });

  return {
    async route(req, res, url, p) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return false;
      if (p === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /order\nDisallow: /kvitto\nDisallow: /konto\nDisallow: /display\nDisallow: /kiosk\nDisallow: /auto\nDisallow: /personal\nDisallow: /p/\n\nSitemap: ${BASE}/sitemap.xml\n`);
        return true;
      }
      if (p === '/sitemap.xml') {
        const day = ctx.isoDate(new Date());
        const urls = Object.entries(PAGES).filter(([path]) => path === '/' || ctx.fs.existsSync(ctx.path.join(ctx.PUBLIC_DIR, path.slice(1) + '.html')))
          .flatMap(([path, [freq, pri]]) => [path === '/' ? '/' : path, ...(EN[path] ? [EN[path]] : [])].map((loc) => `  <url><loc>${BASE}${loc}</loc><lastmod>${day}</lastmod><changefreq>${freq}</changefreq><priority>${pri}</priority></url>`));
        res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
        return true;
      }
      const key = p.length > 1 ? p.replace(/\/$/, '').toLowerCase() : p;
      // an English page: the Swedish file, through the same filters, then translated
      if (SV[key]) {
        if (p !== key) { res.writeHead(301, { Location: key }); res.end(); return true; } // /en/ -> /en
        const page = SV[key], file = page === '/' ? '/index.html' : page + '.html';
        let html;
        try { html = ctx.fs.readFileSync(ctx.path.join(ctx.PUBLIC_DIR, file.slice(1)), 'utf8'); } catch { return false; }
        lang = 'en';
        try { for (const f of ctx.htmlFilters) { try { html = f(html, file) || html; } catch (e) { console.error('html filter:', e.message); } } } finally { lang = 'sv'; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Language': 'en' });
        res.end(req.method === 'HEAD' ? undefined : toEnglish(html, page));
        return true;
      }
      if (REDIRECTS[key]) { res.writeHead(301, { Location: REDIRECTS[key] + (url.search && REDIRECTS[key] !== '/' ? '' : ''), 'Cache-Control': 'public, max-age=86400' }); res.end(); return true; }
      // Wix served the menu as /meny?menu=<name>; ours is one page
      if (p === '/meny' && url.searchParams.has('menu')) { res.writeHead(301, { Location: '/meny' }); res.end(); return true; }
      return false;
    },
  };
};
