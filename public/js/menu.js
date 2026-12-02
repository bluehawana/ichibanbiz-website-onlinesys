// Read-only menu renderer for /meny — data from /api/menu (falls back to /data/menu.json).
(function () {
  'use strict';

  const JP = {
    forratter: '前菜', 'sushi-combo': '寿司', 'veg-sushi': '野菜寿司', poke: 'ポケ', varmratter: '温料理',
    'egen-kombo': 'コンボ', 'nigiri-combo': '握り', 'nigiri-styckvis': '握り', 'nori-maki': '海苔巻き',
    uramaki: '裏巻き', 'deluxe-roll': '特上', 'dynamite-roll': '揚げ巻き', 'rispapper-roll': '生春巻き',
    sashimi: '刺身', 'hoso-maki': '細巻き', 'barn-sushi': '子供', 'fest-meny': '宴会', dryck: '飲み物', extra: '追加',
  };
  const LIST_STYLE = new Set(['dryck', 'extra', 'nigiri-styckvis', 'egen-kombo']);

  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lf = (obj, name) => (window.I18N ? window.I18N.field(obj, name) : obj[name] || '');
  const TAG_EN = { stark: 'spicy', vegetarisk: 'vegetarian', vegansk: 'vegan', glutenfri: 'gluten-free' };
  const tagLabel = (x) => (window.I18N && window.I18N.lang === 'en' && TAG_EN[x]) || x;
  const tagsHtml = (t) => (t && t.length) ? `<div class="tags">${t.map((x) => `<span class="tag ${esc(x)}">${esc(tagLabel(x))}</span>`).join('')}</div>` : '';

  // photos the owner uploaded carry their own address; the ones that ship with the site are file names
  const imgSrc = (img) => (String(img).startsWith('/') ? img : '/assets/img/menu/' + img);
  // a campaign price shows the regular price crossed out next to it
  const priceHtml = (it) => (it.was ? `<s class="was">${it.was} kr</s> ` : '') + `${it.price} kr`;
  const soldLabel = () => (window.I18N && window.I18N.lang === 'en') ? 'Sold out' : 'Slut';
  function cardHtml(it) {
    // phones get the small copy (480 px), big screens the full photo (900 px)
    const small = String(it.img).startsWith('/') ? null : '/assets/img/menu/s/' + it.img;
    const img = it.img ? `<img class="photo" src="${esc(small || imgSrc(it.img))}"${small ? ` srcset="${esc(small)} 480w, ${esc(imgSrc(it.img))} 900w" sizes="(max-width: 700px) 100vw, 320px"` : ''} alt="${esc(lf(it, 'name'))}" loading="lazy" decoding="async">` : '';
    return `<div class="dish-card ${it.soldOut ? 'soldout' : ''}">${img}<div class="body">
      <div class="row"><h3>${it.star ? '★ ' : ''}${esc(lf(it, 'name'))}${it.soldOut ? ` <span class="soldout-badge">${soldLabel()}</span>` : ''}</h3><span class="price">${priceHtml(it)}</span></div>
      ${it.desc ? `<p class="desc">${esc(lf(it, 'desc'))}</p>` : ''}
      ${tagsHtml(it.tags)}
    </div></div>`;
  }
  function lineHtml(it) {
    return `<div class="menu-line ${it.soldOut ? 'soldout' : ''}"><span class="nm">${esc(lf(it, 'name'))}${it.soldOut ? ` <span class="soldout-badge">${soldLabel()}</span>` : ''}${it.desc ? `<span class="desc">${esc(lf(it, 'desc'))}</span>` : ''}</span><span class="dots"></span><span class="price">${priceHtml(it)}</span></div>`;
  }

  function render(menu) {
    const root = document.getElementById('menu-root');
    const nav = document.getElementById('cat-nav');
    root.innerHTML = menu.categories.map((cat) => {
      const inner = LIST_STYLE.has(cat.id)
        ? `<div class="menu-list">${cat.items.map(lineHtml).join('')}</div>`
        : `<div class="grid-3">${cat.items.map(cardHtml).join('')}</div>`;
      return `<section class="menu-cat" id="${esc(cat.id)}">
        <div class="cat-title"><h2>${esc(lf(cat, 'name'))}</h2><span class="jp">${JP[cat.id] || ''}</span></div>
        ${cat.desc ? `<p class="cat-desc">${esc(lf(cat, 'desc'))}</p>` : ''}
        ${inner}
      </section>`;
    }).join('');
    nav.innerHTML = menu.categories.map((c) => `<a href="#${esc(c.id)}">${esc(lf(c, 'name'))}</a>`).join('');

    // active category highlight while scrolling
    const links = [...nav.querySelectorAll('a')];
    const sections = [...root.querySelectorAll('.menu-cat')];
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          links.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === '#' + e.target.id));
        }
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    sections.forEach((s) => obs.observe(s));
  }

  fetch('/api/menu').then((r) => (r.ok ? r.json() : fetch('/data/menu.json').then((r2) => r2.json())))
    .then((menu) => {
      render(menu);
      if (window.I18N) window.I18N.onChange(() => render(menu));
    })
    .catch(() => { document.getElementById('menu-root').innerHTML = '<p class="muted">Menyn kunde inte laddas just nu — ring oss gärna på <a href="tel:+4631831786">031-83 17 86</a>.</p>'; });
})();
