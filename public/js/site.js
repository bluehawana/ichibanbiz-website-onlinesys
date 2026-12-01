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

    const c = current || closures.find((c) => c.from <= soon);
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
  // closed by the visitor: the whole section goes, so the favourites move up; it comes back after 30 days
  const KEY = 'ichiban-visit-hidden', section = box.closest('section');
  let hiddenAt = 0;
  try { hiddenAt = Number(localStorage.getItem(KEY)) || 0; } catch {}
  if (hiddenAt && Date.now() - hiddenAt < 30 * 86400000) { section.hidden = true; return; }
  const close = document.getElementById('visit-close');
  if (close) close.addEventListener('click', () => { section.hidden = true; try { localStorage.setItem(KEY, String(Date.now())); } catch {} });
  const labelClose = () => { if (close) close.setAttribute('aria-label', window.I18N && window.I18N.lang === 'en' ? 'Hide this card' : 'Dölj kortet'); };
  labelClose(); if (window.I18N) window.I18N.onChange(labelClose);
  const URL = 'https://api.open-meteo.com/v1/forecast?latitude=57.698&longitude=11.985&current=temperature_2m,weather_code&hourly=precipitation_probability&forecast_hours=3&timezone=Europe%2FStockholm';
  // WMO weather codes, folded into the few that matter for a walk to dinner
  const sky = (c) => c === 0 ? ['☀️', 'Klart', 'Clear'] : c <= 2 ? ['⛅', 'Lätt molnigt', 'Partly cloudy'] : c <= 48 ? ['☁️', 'Mulet', 'Cloudy']
    : (c <= 67 || (c >= 80 && c <= 82)) ? ['🌧️', 'Regn', 'Rain'] : (c <= 77 || c === 85 || c === 86) ? ['❄️', 'Snö', 'Snow'] : ['⛈️', 'Åska', 'Thunder'];
  let w = null;
  function render() {
    if (!w) return;
    const en = window.I18N && window.I18N.lang === 'en';
    const [icon, sv, eng] = sky(w.code);
    document.getElementById('visit-icon').textContent = icon;
    document.getElementById('visit-temp').textContent = w.temp + '°';
    document.getElementById('visit-sky').textContent = en ? eng : sv;
    document.getElementById('visit-hint').textContent = (en ? 'Gothenburg now · ' : 'Göteborg just nu · ')
      + (w.rain >= 50 ? (en ? 'Rain on the way — bring an umbrella.' : 'Regn på väg — ta med paraply.') : (en ? 'Dry for the next few hours.' : 'Uppehåll de närmaste timmarna.'));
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
