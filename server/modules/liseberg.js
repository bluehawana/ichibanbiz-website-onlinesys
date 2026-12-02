'use strict';
// Liseberg today, for the visitors' card ("Dagens tips") on the website and in the app: is the park open and when,
// the evening's shows (eat with us before the show), and the next open day when it is closed.
// Read from liseberg.se's public calendar at most every 30 minutes and cached here, so the guests' phones never
// call Liseberg. Liseberg writes its texts in Swedish only, so we read the hours and times out of them and the
// website and the app write their own line in Swedish or English. If Liseberg cannot be reached or changes its
// format, the answer is { ok: false } and the card simply leaves the Liseberg row out.
module.exports = function init(ctx) {
  const { sendJson } = ctx;
  const BASE = process.env.LISEBERG_URL || 'https://www.liseberg.se';
  const FRESH_MS = 30 * 60000, STALE_MS = 6 * 3600000, RETRY_MS = 5 * 60000;
  let cache = null;      // { date, at, data } — the last good answer
  let failedAt = 0;      // the last failed fetch: wait a little before asking again
  let inflight = null;   // one fetch at a time, however many guests open the card

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // the server runs on Stockholm time
  const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
  const clock = (h, m) => `${pad(Number(h))}:${m || '00'}`;
  const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const link = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null);
  // "Öppet kl 15–22", "Öppet 11.00 – 23.00" → { from: "15:00", to: "22:00" }; "Parken stängd" → null
  function hoursOf(text) {
    const m = /(\d{1,2})(?:[.:](\d{2}))?\s*[–-]\s*(\d{1,2})(?:[.:](\d{2}))?/.exec(text || '');
    return m && Number(m[1]) < 24 && Number(m[3]) <= 24 ? { from: clock(m[1], m[2]), to: clock(m[3], m[4]) } : null;
  }
  // Liseberg's seasons: the whole park in summer, a part of it (and the Christmas markets) at Christmas, and so on
  const SEASONS = [['jul', /\bjul/i], ['halloween', /halloween/i], ['sommar', /sommar/i], ['host', /höst/i], ['vinter', /vinter/i], ['var', /\bvår/i]];
  const seasonOf = (text) => { const hit = SEASONS.find(([, re]) => re.test(text || '')); return hit ? hit[0] : null; };
  // "kl 19:30" → "19:30"
  const timeOf = (text) => { const m = /(\d{1,2})(?:[.:](\d{2}))?/.exec(text || ''); return m && Number(m[1]) < 24 ? clock(m[1], m[2]) : null; };

  async function get(pathAndQuery) {
    const r = await fetch(BASE + pathAndQuery, { headers: { Accept: 'application/json', 'User-Agent': 'IchibanSushi/1.0 (restaurant next to Liseberg)' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`liseberg ${r.status}`);
    return r.json();
  }
  async function day(date) {
    const d = await get(`/api/liseberg/calendar/${date}/details?locale=sv-SE`);
    const list = Array.isArray(d && d.bookableEvents) ? d.bookableEvents : [];
    const park = list.find((e) => e && e.tag === 'PARK');
    // the park's own programme today (shows, sing-alongs, light walks …), for "N shows tonight"
    const groups = Array.isArray(d && d.additionalEvents) ? d.additionalEvents : [];
    const shows = groups.filter((g) => g && g.tag === 'PARK').flatMap((g) => (Array.isArray(g.events) ? g.events : [])).map((e) => timeOf(e && e.time)).filter(Boolean);
    return {
      hours: park ? hoursOf(park.heading) : null,
      season: seasonOf(park && park.description), // "Jul i Lisebergsparken" → 'jul'
      shows,
      events: list.filter((e) => e && e.tag === 'EVENT').map((e) => ({
        venue: str(e.tagline, 40), time: timeOf(e.time), title: str(e.heading, 90),
        url: link(e.additionalLink && e.additionalLink.url) || link(e.buttonLink && e.buttonLink.url),
      })).filter((e) => e.title).slice(0, 4),
    };
  }
  // which rides are running today: Liseberg lists every ride with "Idag: 15:00 - 21:00" or "Stängd idag".
  // Only the park itself (location 1) and Tomtebyn (5); Oceana, the water park (3), opens in 2027.
  async function rides() {
    const list = await get('/api/liseberg/attractions');
    if (!Array.isArray(list)) return null;
    const park = list.filter((a) => a && (a.locationId === 1 || a.locationId === 5));
    const today = (a) => { const f = (Array.isArray(a.infoFields) ? a.infoFields : []).find((x) => x && x.icon === 'clock_four'); return f && /^Idag/i.test(f.text || ''); };
    const open = park.filter(today);
    return { open: open.length, total: park.length, iceRink: open.some((a) => /isbanan/i.test(a.name || '')) };
  }
  async function build(today) {
    const t = await day(today);
    const r = await rides().catch(() => null); // the rides are a bonus: the hours still show without them
    // the next day the park is open, for "closed today" and for after closing time
    let next = null;
    const cal = await get(`/api/liseberg/calendar?fromDate=${addDays(today, 1)}&toDate=${addDays(today, 60)}&locale=sv-SE`);
    const nd = (Array.isArray(cal && cal.days) ? cal.days : []).find((x) => x && Array.isArray(x.tags) && x.tags.includes('PARK') && /^\d{4}-\d{2}-\d{2}$/.test(x.date));
    if (nd) { const n = await day(nd.date); if (n.hours) next = { date: nd.date, ...n.hours }; }
    return { date: today, hours: t.hours, season: t.season, shows: t.shows, events: t.events, rides: r, next };
  }

  // the cached facts plus what they mean right now: open / opens later / closed for tonight / closed today
  function answer(c) {
    const now = new Date(); const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const h = c.hours;
    const state = !h ? 'closed' : hm < h.from ? 'later' : hm < h.to ? 'open' : 'ended';
    return {
      ok: true, date: c.date, state, hours: h, season: h ? c.season : null,
      rides: h && state !== 'ended' && c.rides && c.rides.open ? c.rides : null,
      showsLeft: h && state !== 'ended' ? c.shows.filter((t) => t > hm).length : 0,
      markets: !!h && state !== 'ended' && c.season === 'jul',
      events: c.events.filter((e) => !e.time || e.time > hm), // shows that have not started yet
      next: state === 'closed' || state === 'ended' ? c.next : null,
      source: 'https://www.liseberg.se/kalender/',
    };
  }

  async function current() {
    const today = ymd(new Date());
    const have = cache && cache.date === today ? cache : null;
    if (have && Date.now() - have.at < FRESH_MS) return answer(have.data);
    if (Date.now() - failedAt > RETRY_MS) {
      if (!inflight) inflight = build(today).then((data) => { cache = { date: today, at: Date.now(), data }; }, (e) => { failedAt = Date.now(); console.error('liseberg:', e.message); }).finally(() => { inflight = null; });
      await inflight;
    }
    const c = cache && cache.date === today && Date.now() - cache.at < STALE_MS ? cache : null;
    return c ? answer(c.data) : { ok: false };
  }

  async function route(req, res, url, p) {
    if (p !== '/api/liseberg' || req.method !== 'GET') return false;
    return sendJson(res, 200, await current()), true;
  }
  return { route };
};
