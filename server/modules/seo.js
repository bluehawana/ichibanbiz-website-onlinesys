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
  // Wix page addresses -> ours. 301 so search results and old links keep working after the move.
  const REDIRECTS = { '/menu': '/meny', '/bokning': '/boka', '/tamed': '/bestall', '/tracker-page': '/bestall', '/eathere': '/bestall', '/experiences': '/', '/about': '/om', '/home': '/', '/contact': '/kontakt', '/book-online': '/boka', '/order-online': '/bestall', '/online-ordering': '/bestall', '/reservations': '/boka', '/book': '/boka', '/booking': '/boka', '/book-a-table': '/boka', '/privacy-policy': '/integritet' };
  const OG_IMAGE = '/assets/img/site/share.jpg'; // 1200×630, the picture shown when a link is shared
  const PHOTOS = [OG_IMAGE, '/assets/img/site/inside.jpg', '/assets/img/site/logo-192.png'];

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
  function menuLd() {
    const menu = ctx.publicMenu();
    return {
      '@context': 'https://schema.org', '@type': 'Menu', name: 'Meny — Ichiban Sushi', url: BASE + '/meny', inLanguage: 'sv',
      hasMenuSection: menu.categories.map((c) => ({ '@type': 'MenuSection', name: c.name,
        hasMenuItem: c.items.map((it) => ({ '@type': 'MenuItem', name: it.name, ...(it.desc ? { description: it.desc } : {}), ...(it.img ? { image: BASE + (String(it.img).startsWith('/') ? it.img : '/assets/img/menu/' + it.img) } : {}),
          offers: { '@type': 'Offer', price: String(it.price), priceCurrency: 'SEK', availability: it.soldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock' } })) })),
    };
  }
  const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

  // serveStatic hands us the path it resolved, e.g. "/index.html" or "/meny.html"
  ctx.htmlFilters.push((html, filePath) => {
    if (!/<header class="site-head"|<footer class="site-foot"/.test(html)) return html; // not a public site page (admin, display board)
    const page = filePath.replace(/index\.html$/, '').replace(/\.html$/, '') || '/';
    const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || 'Ichiban Sushi';
    const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
    const url = BASE + (page === '/' ? '/' : page);
    const head = [];
    if (NOINDEX.includes(page)) head.push('<meta name="robots" content="noindex">');
    else {
      if (!/rel="canonical"/.test(html)) head.push(`<link rel="canonical" href="${esc(url)}">`);
      if (!/property="og:title"/.test(html)) head.push(
        '<meta property="og:type" content="restaurant">', '<meta property="og:site_name" content="Ichiban Sushi">', '<meta property="og:locale" content="sv_SE">', '<meta property="og:locale:alternate" content="en_GB">',
        `<meta property="og:url" content="${esc(url)}">`, `<meta property="og:title" content="${title}">`, ...(desc ? [`<meta property="og:description" content="${desc}">`] : []),
        `<meta property="og:image" content="${esc(BASE + OG_IMAGE)}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', '<meta name="twitter:card" content="summary_large_image">');
      if (!/ld\+json/.test(html)) { if (page === '/' || page === '/om' || page === '/kontakt' || page === '/boka' || page === '/bestall') head.push(ld(restaurantLd())); if (page === '/meny') head.push(ld(restaurantLd()), ld(menuLd())); }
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
          .map(([path, [freq, pri]]) => `  <url><loc>${BASE}${path === '/' ? '/' : path}</loc><lastmod>${day}</lastmod><changefreq>${freq}</changefreq><priority>${pri}</priority></url>`);
        res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
        return true;
      }
      const key = p.length > 1 ? p.replace(/\/$/, '').toLowerCase() : p;
      if (REDIRECTS[key]) { res.writeHead(301, { Location: REDIRECTS[key] + (url.search && REDIRECTS[key] !== '/' ? '' : ''), 'Cache-Control': 'public, max-age=86400' }); res.end(); return true; }
      // Wix served the menu as /meny?menu=<name>; ours is one page
      if (p === '/meny' && url.searchParams.has('menu')) { res.writeHead(301, { Location: '/meny' }); res.end(); return true; }
      return false;
    },
  };
};
