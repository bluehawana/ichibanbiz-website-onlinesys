// Shared site behaviour: mobile nav, today's opening hours highlight, footer year.
(function () {
  'use strict';

  // ---------- mobile navigation: slide-in panel ----------
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.querySelector('.nav');
  if (toggle && nav) {
    const en = () => window.I18N && window.I18N.lang === 'en';
    const mq = window.matchMedia('(max-width: 860px)');
    const scrim = document.createElement('div');
    scrim.className = 'nav-scrim';
    document.body.appendChild(scrim);

    // panel chrome (only visible on phones): title + close button, contact at the bottom
    const head = document.createElement('div');
    head.className = 'nav-head';
    head.innerHTML = '<span class="label">' + (en() ? 'Menu' : 'Meny') + '</span><div class="nav-tools"><button type="button" class="nav-close" aria-label="Stäng meny">&times;</button></div>';
    nav.prepend(head);
    const foot = document.createElement('div');
    foot.className = 'nav-foot';
    foot.innerHTML = 'Södra Vägen 91, Göteborg<br><a href="tel:+4631831786">031-83 17 86</a>';
    nav.append(foot);
    const closeBtn = head.querySelector('.nav-close');
    let lastFocus = null;

    // The header's backdrop-filter makes it the containing block for fixed
    // descendants, which would squash the panel to header height — so on phones
    // the <nav> lives directly in <body>, and goes back into the bar on desktop.
    const slot = document.createComment('nav');
    toggle.after(slot);
    function place() {
      const lang = document.getElementById('lang-toggle'); // created by i18n.js
      if (mq.matches) {
        document.body.appendChild(nav);
        if (lang) head.querySelector('.nav-tools').prepend(lang); // language switch lives in the panel on phones
      } else {
        slot.after(nav);
        if (lang) toggle.before(lang);
      }
    }
    place();
    document.addEventListener('DOMContentLoaded', place); // i18n.js injects the language button on this event, before us

    const focusables = () => Array.from(nav.querySelectorAll('a[href], button')).filter((el) => el.offsetParent !== null);
    function open() {
      lastFocus = document.activeElement;
      nav.classList.add('open'); scrim.classList.add('show'); document.body.classList.add('nav-open');
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', en() ? 'Close menu' : 'Stäng meny');
      setTimeout(() => closeBtn.focus(), 60);
    }
    function close(restore = true) {
      if (!nav.classList.contains('open')) return;
      nav.classList.remove('open'); scrim.classList.remove('show'); document.body.classList.remove('nav-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', en() ? 'Open menu' : 'Öppna meny');
      if (restore && lastFocus && lastFocus.focus) lastFocus.focus();
    }
    toggle.addEventListener('click', () => (nav.classList.contains('open') ? close() : open()));
    closeBtn.addEventListener('click', () => close());
    scrim.addEventListener('click', () => close());
    nav.addEventListener('click', (e) => { if (e.target.closest('a[href]') && mq.matches) close(false); });
    document.addEventListener('keydown', (e) => {
      if (!nav.classList.contains('open')) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') { // keep focus inside the panel
        const f = focusables(); if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    mq.addEventListener('change', () => { close(false); place(); });
  }

  // Opening hours: highlight today's row + show today's hours in the hero.
  // The static rows in the HTML are only a fallback: the real hours are set by the owner in the dashboard
  // and arrive with /api/config (minutes from midnight per weekday, null = closed that weekday).
  const dow = new Date().getDay();
  const todayEl = document.getElementById('today-hours');
  const markToday = () => document.querySelectorAll('#hours-table tr').forEach((tr) => {
    tr.classList.toggle('today', (tr.dataset.days || '').split(',').includes(String(dow)));
  });
  markToday();
  function renderHours(open) {
    if (!Array.isArray(open) || open.length !== 7) return;
    const en = window.I18N && window.I18N.lang === 'en';
    const NAMES = en ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];
    const SHORT = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'];
    const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    const brief = (m) => (m % 60 ? hm(m) : String(m / 60)); // footer style: 11–20, 11:30–20
    const closedWord = en ? 'Closed' : 'Stängt';
    const full = (h) => (h ? hm(h[0]) + '–' + hm(h[1]) : closedWord);
    const short = (h) => (h ? brief(h[0]) + '–' + brief(h[1]) : closedWord);
    // Monday first; consecutive weekdays with the same hours share a row ("Mån–tor")
    const groups = [];
    for (const d of [1, 2, 3, 4, 5, 6, 0]) {
      const g = groups[groups.length - 1];
      if (g && full(open[g.days[0]]) === full(open[d])) g.days.push(d); else groups.push({ days: [d] });
    }
    const label = (g) => (g.days.length === 1 ? NAMES[g.days[0]] : SHORT[g.days[0]] + '–' + SHORT[g.days[g.days.length - 1]].toLowerCase());
    if (todayEl) todayEl.textContent = full(open[dow]);
    document.querySelectorAll('#hours-table').forEach((tb) => {
      tb.innerHTML = groups.map((g) => `<tr data-days="${g.days.join(',')}"><td>${label(g)}</td><td>${full(open[g.days[0]])}</td></tr>`).join('');
    });
    document.querySelectorAll('.foot-hours').forEach((ul) => {
      ul.innerHTML = groups.map((g) => `<li><span>${label(g)}</span><span>${short(open[g.days[0]])}</span></li>`).join('');
    });
    markToday();
  }
  let HOURS_OPEN = null;
  if (window.I18N && window.I18N.onChange) window.I18N.onChange(() => renderHours(HOURS_OPEN));

  const y = document.getElementById('year');
  if (y) y.textContent = String(new Date().getFullYear());

  // Site config: Google review link + closed days (set from the kitchen dashboard)
  const reviewSection = document.getElementById('review-section');
  fetch('/api/config').then((r) => r.json()).then((cfg) => {
    if (reviewSection && cfg.reviewUrl) {
      document.getElementById('review-link').href = cfg.reviewUrl;
      reviewSection.hidden = false;
    }
    if (cfg.hours && cfg.hours.open) { HOURS_OPEN = cfg.hours.open; renderHours(HOURS_OPEN); }
    // web orders are paid online unless the owner allows paying in the restaurant: say so in "how it works"
    const s3t = document.getElementById('step3-title'), s3d = document.getElementById('step3-desc');
    if (s3t && s3d && (cfg.onlinePayment || cfg.swish) && !cfg.payAtRestaurant) {
      s3t.textContent = '3 · Betala & hämta';
      s3d.textContent = 'Betala säkert online när du beställer. Maten är nylagad när du kommer.';
      if (window.I18N) window.I18N.refresh();
    }
    showClosures(cfg.closures || []);
  }).catch(() => {});

  // ---------- closed days: lightbox + "Stängt idag" ----------
  function showClosures(closures) {
    if (!closures.length) return;
    const en = window.I18N && window.I18N.lang === 'en';
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = iso(new Date());
    const soon = iso(new Date(Date.now() + 21 * 86400000)); // announce closures up to three weeks ahead
    const fmt = (s) => new Date(s + 'T12:00').toLocaleDateString(en ? 'en-GB' : 'sv-SE', { weekday: 'long', day: 'numeric', month: 'long' });
    const range = (c) => (c.from === c.to ? fmt(c.from) : `${fmt(c.from)} – ${fmt(c.to)}`);

    const current = closures.find((c) => c.from <= today && today <= c.to);
    if (current && todayEl) todayEl.textContent = en ? 'Closed today' : 'Stängt idag';

    const c = current || closures.find((c) => (c.noticeFrom ? c.noticeFrom <= today : c.from <= soon)); // its own first day of notice, when it has one
    if (!c) return;
    let seen = false;
    try { seen = sessionStorage.getItem('closure-seen-' + c.id) === '1'; } catch {}
    if (seen) return;

    const box = document.createElement('div');
    box.className = 'lightbox';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'lb-title');
    const msg = (en && c.message_en) || c.message || '';
    box.innerHTML = `
      <div class="lightbox-card">
        <button type="button" class="lightbox-close" aria-label="${en ? 'Close' : 'Stäng'}">&times;</button>
        <p class="kicker">${en ? 'Please note' : 'Observera'}</p>
        <h2 id="lb-title">${current ? (en ? 'We are closed today' : 'Vi har stängt idag') : (en ? 'We will be closed' : 'Vi håller stängt')}</h2>
        <p class="when">${range(c)}</p>
        ${msg ? `<p class="msg"></p>` : ''}
        <p class="muted small">${en ? 'No orders or bookings are taken for those days. Welcome back after that!' : 'Inga beställningar eller bokningar tas emot de dagarna. Varmt välkommen därefter!'}</p>
        <button type="button" class="btn btn-primary lightbox-ok">${en ? 'OK, got it' : 'OK, jag förstår'}</button>
      </div>`;
    if (msg) box.querySelector('.msg').textContent = msg;
    document.body.appendChild(box);
    const prev = document.activeElement;
    const close = () => {
      box.remove();
      try { sessionStorage.setItem('closure-seen-' + c.id, '1'); } catch {}
      if (prev && prev.focus) prev.focus();
    };
    box.querySelector('.lightbox-close').addEventListener('click', close);
    box.querySelector('.lightbox-ok').addEventListener('click', close);
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    document.addEventListener('keydown', function onKey(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); } });
    requestAnimationFrame(() => { box.classList.add('show'); box.querySelector('.lightbox-ok').focus(); });
  }
})();

// "Besöker du Liseberg?" on the home page: Göteborg's weather now, from Open-Meteo (free, no key).
// It is only told the restaurant's position, never the visitor's. No answer: the weather line stays hidden.
(function () {
  const box = document.getElementById('visit-weather');
  if (!box) return;
  // "Dagens tips": shown on the first visit of each day; × puts it away until tomorrow, when it comes back with new tips
  const section = box.closest('section');
  const KEY = 'ichiban-visit-closed-on';
  const d0 = new Date();
  const today = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
  let closedOn = '';
  try { closedOn = localStorage.getItem(KEY) || ''; } catch {}
  // one tip a day, in turn: only things that are true of the restaurant and the area (same list as the app)
  const TIPS = [
    ['🌱', 'Vegetariskt, veganskt och glutenfritt är tydligt märkt i menyn.', 'Vegetarian, vegan and gluten-free dishes are clearly marked on the menu.'],
    ['🎠', 'Med barn efter en dag på Liseberg? Vi har barnsushi i menyn.', "With children after a day at Liseberg? We have kids' sushi on the menu."],
    ['🍣', 'Egen kombo: välj själv vilka bitar du vill ha.', 'Build your own combo: choose exactly the pieces you like.'],
    ['🎉', 'Många i sällskapet? Vår festmeny finns i menyn — och är ni fler än 8, ring oss på 031-83 17 86.', 'A big group? Our party platter is on the menu — and for more than 8 guests, call us on 031-83 17 86.'],
    ['🍽️', 'Ät hos oss eller ta med — boka bord direkt på hemsidan.', 'Dine with us or take away — book a table right here on the website.'],
  ];
  const dayOfYear = Math.floor((d0 - new Date(d0.getFullYear(), 0, 0)) / 86400000);
  const tip = TIPS[dayOfYear % TIPS.length];
  const hoursEl = document.getElementById('today-hours');
  function renderDaily() {
    const en = window.I18N && window.I18N.lang === 'en';
    const date = d0.toLocaleDateString(en ? 'en-GB' : 'sv-SE', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
    document.getElementById('visit-kicker').textContent = (en ? "Today's tips · " : 'Dagens tips · ') + date;
    const t = document.querySelector('#visit-tip span:last-child'); t.textContent = en ? tip[2] : tip[1];
    document.querySelector('#visit-tip span:first-child').textContent = tip[0];
    const h = hoursEl && hoursEl.textContent.trim(), li = document.getElementById('visit-hours');
    // today's hours are already in the hero; the card only speaks up on a closed day
    if (h && !/\d/.test(h)) { li.lastElementChild.textContent = en ? 'We are closed today — welcome back tomorrow.' : 'Vi har stängt idag — välkommen tillbaka i morgon.'; li.hidden = false; } else li.hidden = true;
  }
  renderDaily();
  if (window.I18N) window.I18N.onChange(renderDaily);
  if (hoursEl) new MutationObserver(renderDaily).observe(hoursEl, { childList: true, characterData: true, subtree: true });
  // closed: one quiet line in its place brings it back
  const again = document.createElement('div');
  again.className = 'wrap visit-again-wrap';
  again.innerHTML = '<button type="button" class="visit-again">📍 <span>Liseberg-tips</span> ▾</button>';
  section.after(again);
  const setHidden = (h) => { section.hidden = h; again.hidden = !h; };
  setHidden(closedOn === today);
  again.querySelector('button').addEventListener('click', () => { setHidden(false); try { localStorage.removeItem(KEY); } catch {} });
  const close = document.getElementById('visit-close');
  if (close) close.addEventListener('click', () => { setHidden(true); try { localStorage.setItem(KEY, today); } catch {} });
  const labelClose = () => {
    const en = window.I18N && window.I18N.lang === 'en';
    if (close) close.setAttribute('aria-label', en ? 'Hide this card' : 'Dölj kortet');
    again.querySelector('span').textContent = en ? 'Liseberg tips' : 'Liseberg-tips';
  };
  labelClose(); if (window.I18N) window.I18N.onChange(labelClose);
  const URL = 'https://api.open-meteo.com/v1/forecast?latitude=57.698&longitude=11.985&current=temperature_2m,weather_code&hourly=precipitation_probability&forecast_hours=3&timezone=Europe%2FStockholm';
  // WMO weather codes, folded into the few that matter for a walk to dinner
  const sky = (c) => c === 0 ? ['☀️', 'Klart', 'Clear'] : c <= 2 ? ['⛅', 'Lätt molnigt', 'Partly cloudy'] : c <= 48 ? ['☁️', 'Mulet', 'Cloudy']
    : (c <= 67 || (c >= 80 && c <= 82)) ? ['🌧️', 'Regn', 'Rain'] : (c <= 77 || c === 85 || c === 86) ? ['❄️', 'Snö', 'Snow'] : ['⛈️', 'Åska', 'Thunder'];
  // The tip must agree with the sky shown above it: what falls now comes first, then what is on its way in the next
  // hours (snow, not rain, when it is freezing), then the temperature. Returns [Swedish, English].
  function weatherTip(w) {
    const c = w.code, t = w.temp;
    const snowing = (c >= 71 && c <= 77) || c === 85 || c === 86;
    const raining = (c >= 51 && c <= 67) || (c >= 80 && c <= 82);
    if (c >= 95) return ['Åska i luften — beställ i förväg, så står maten klar när du kommer.', 'Thunder about — order ahead and your food is ready when you arrive.'];
    if (snowing) return ['Det snöar — klä dig varmt och gå försiktigt. Vår varma misosoppa väntar.', 'It is snowing — dress warmly and mind the ice. Our hot miso soup is waiting.'];
    if (raining) return ['Det regnar — ta med paraply, eller beställ i förväg och hämta på vägen.', 'It is raining — bring an umbrella, or order ahead and pick up on your way.'];
    if (w.rain >= 50) return t <= 1
      ? ['Snö på väg de närmaste timmarna — klä dig varmt. Våra varmrätter värmer.', 'Snow on the way in the next few hours — dress warmly. Our hot dishes will warm you up.']
      : ['Regn på väg de närmaste timmarna — ta med paraply, eller beställ och hämta på vägen.', 'Rain on the way in the next few hours — bring an umbrella, or order ahead and pick up on your way.'];
    if (t <= 0) return ['Minusgrader men uppehåll — klä dig varmt. Våra varmrätter värmer.', 'Below zero but dry — dress warmly. Our hot dishes will warm you up.'];
    if (t <= 5) return ['Kyligt men uppehåll — våra varmrätter värmer.', 'Chilly but dry — our hot dishes will warm you up.'];
    if (c <= 2 && t >= 20) return ['Sol och värme — en perfekt dag för sushi.', 'Sunny and warm — a perfect day for sushi.'];
    if (c <= 2) return ['Fint väder — en skön promenad hit.', 'Lovely weather — a nice walk here.'];
    return ['Mulet men uppehåll de närmaste timmarna — en fin promenad hit.', 'Cloudy but dry for the next few hours — a nice walk here.'];
  }
  let w = null;
  function render() {
    if (!w) return;
    const en = window.I18N && window.I18N.lang === 'en';
    const [icon, sv, eng] = sky(w.code);
    document.getElementById('visit-icon').textContent = icon;
    document.getElementById('visit-temp').textContent = w.temp + '°';
    document.getElementById('visit-sky').textContent = en ? eng : sv;
    document.getElementById('visit-hint').textContent = (en ? 'Gothenburg now · ' : 'Göteborg just nu · ') + weatherTip(w)[en ? 1 : 0];
    box.hidden = false;
  }
  fetch(URL).then((r) => r.json()).then((d) => {
    if (!d || !d.current || typeof d.current.temperature_2m !== 'number') return;
    const probs = ((d.hourly && d.hourly.precipitation_probability) || []).filter((x) => typeof x === 'number');
    w = { temp: Math.round(d.current.temperature_2m), code: d.current.weather_code == null ? 3 : d.current.weather_code, rain: probs.length ? Math.max(...probs) : 0 };
    render();
  }).catch(() => {});
  if (window.I18N) window.I18N.onChange(render);
})();

// Liseberg today in the same card, one line: hours and season (we are the restaurant next door, not Liseberg).
// From our own server (/api/liseberg reads liseberg.se's public calendar and caches it); the line links to
// Liseberg's calendar. No answer: the row stays hidden.
(function () {
  const box = document.getElementById('visit-lb');
  if (!box) return;
  const SEASON = { jul: ['🎄', 'Jul på Liseberg', 'Christmas at Liseberg'], halloween: ['🎃', 'Halloween på Liseberg', 'Halloween at Liseberg'],
    sommar: ['☀️', 'Sommar på Liseberg', 'Summer at Liseberg'], host: ['🍂', 'Höst på Liseberg', 'Autumn at Liseberg'],
    vinter: ['❄️', 'Vinter på Liseberg', 'Winter at Liseberg'], var: ['🌷', 'Vår på Liseberg', 'Spring at Liseberg'] };
  const hr = (t) => t.replace(/^0?(\d+):00$/, '$1').replace(/^0(\d)/, '$1'); // "15:00" → "15", as Liseberg writes it
  const dayName = (date, en) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(en ? 'en-GB' : 'sv-SE', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''); };
  let lb = null;
  function render() {
    if (!lb) return;
    const en = window.I18N && window.I18N.lang === 'en';
    const season = lb.season && lb.hours ? SEASON[lb.season] : null;
    const openish = lb.hours && (lb.state === 'later' || lb.state === 'open');
    document.getElementById('visit-lb-icon').textContent = season ? season[0] : '🎡';
    const main = document.getElementById('visit-lb-main'), sub = document.getElementById('visit-lb-sub');
    if (openish) {
      main.textContent = 'Liseberg ' + hr(lb.hours.from) + '–' + hr(lb.hours.to);
      sub.textContent = (lb.state === 'open' ? (en ? 'Open now' : 'Öppet nu') : (en ? 'Opens at ' : 'Öppnar kl ') + hr(lb.hours.from)) + (season ? ' · ' + (en ? season[2] : season[1]) : '');
    } else {
      main.textContent = lb.state === 'ended' ? (en ? 'Liseberg has closed for tonight' : 'Liseberg har stängt för i kväll') : (en ? 'Liseberg is closed today' : 'Liseberg har stängt idag');
      sub.textContent = lb.next ? (en ? 'Opens again ' : 'Öppnar igen ') + dayName(lb.next.date, en) + ', ' + (en ? '' : 'kl ') + hr(lb.next.from) + '–' + hr(lb.next.to) : '';
    }
    box.hidden = false;
  }
  fetch('/api/liseberg').then((r) => r.json()).then((d) => { if (d && d.ok) { lb = d; render(); } }).catch(() => {});
  if (window.I18N) window.I18N.onChange(render);
})();

// Liseberg Oceana, the water park beside Liseberg: "opens 23 January 2027" until then, "open today 14–21" from that day.
// The hours are the regular ones Liseberg announced (press release 9 Dec 2026); the link goes to Liseberg for the rest.
(function () {
  const main = document.getElementById('visit-oceana-main'), sub = document.getElementById('visit-oceana-sub');
  if (!main || !sub) return;
  const OPENS = '2027-01-23', HOURS = [['9', '21'], ['14', '21'], ['14', '21'], ['14', '21'], ['14', '21'], ['14', '22'], ['9', '22']]; // Sunday first
  const draw = () => {
    const en = window.I18N && window.I18N.lang === 'en', now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const week = en ? 'Mon–Thu 14–21 · Fri 14–22 · Sat 9–22 · Sun 9–21' : 'mån–tors 14–21 · fre 14–22 · lör 9–22 · sön 9–21';
    if (today < OPENS) {
      main.textContent = en ? 'Liseberg Oceana opens 23 January 2027' : 'Liseberg Oceana öppnar 23 januari 2027';
      sub.textContent = (en ? 'The new water park: ' : 'Nya vattenvärlden: ') + week;
    } else {
      const [a, b] = HOURS[now.getDay()];
      main.textContent = en ? `Liseberg Oceana · open today ${a}–${b}` : `Liseberg Oceana · öppet idag ${a}–${b}`;
      sub.textContent = (en ? 'The water park, regular hours: ' : 'Vattenvärlden, ordinarie tider: ') + week;
    }
  };
  draw(); if (window.I18N) window.I18N.onChange(draw);
})();

// Welcome greeting (new website + the app): floats over the start page until the guest closes it with ×, Esc, a click
// beside it or by going to a store. After that it never comes back in this browser; the app links stay in the footer.
(function () {
  const pop = document.getElementById('welcome-pop');
  if (!pop) return;
  const KEY = 'ichiban-welcome-closed';
  let closed = false;
  try { closed = Boolean(localStorage.getItem(KEY)); } catch {}
  if (closed) return;
  const close = () => { pop.hidden = true; document.removeEventListener('keydown', onKey); try { localStorage.setItem(KEY, new Date().toISOString()); } catch {} };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const btn = document.getElementById('welcome-close');
  btn.addEventListener('click', close);
  pop.addEventListener('click', (e) => { if (e.target === pop || e.target.closest('.store-btn')) close(); });
  document.addEventListener('keydown', onKey);
  const label = () => btn.setAttribute('aria-label', window.I18N && window.I18N.lang === 'en' ? 'Close' : 'Stäng');
  label(); if (window.I18N) window.I18N.onChange(label);
  pop.hidden = false;
  btn.focus({ preventScroll: true });
})();
