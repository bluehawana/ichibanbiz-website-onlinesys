#!/usr/bin/env node
/*
 * Ichiban Sushi — self-hosted site + pickup ordering system.
 * Zero npm dependencies: plain Node.js (>=18). Run: node server/server.js
 *
 * Env:
 *   PORT       (default 3000)
 *   ADMIN_PIN  (default 1234 — CHANGE IN PRODUCTION)
 *   SECRET     (cookie signing secret; default derived from ADMIN_PIN)
 *   DATA_DIR   (default ./data)
 */
'use strict';

// All times (opening hours, pickup slots, bookings) are restaurant-local.
// Pin the process to the restaurant's timezone no matter where the server runs
// — a VPS on UTC/EDT must never offer pickup times that are already past in Göteborg.
process.env.TZ = process.env.RESTAURANT_TZ || 'Europe/Stockholm';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');

// minimal .env loader (real environment variables win over the file)
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* no .env file — fine */ }

const PUBLIC_DIR = path.join(ROOT, 'public');
const ADMIN_DIR = path.join(ROOT, 'admin');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = parseInt(process.env.PORT || '3000', 10);
const ADMIN_PIN = process.env.ADMIN_PIN || '1234';
const SECRET = process.env.SECRET || crypto.createHash('sha256').update('ichiban:' + ADMIN_PIN).digest('hex');
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';   // sk_live_... / sk_test_...
// whsec_... — several may be given, comma-separated, so two Stripe destinations that reach this one
// server (demo.bluehawana.com and www.ichiban.biz during the move off Wix) both verify.
const STRIPE_WEBHOOK_SECRETS = (process.env.STRIPE_WEBHOOK_SECRET || '').split(',').map((x) => x.trim()).filter(Boolean);
const ONLINE_PAYMENT = Boolean(STRIPE_SECRET_KEY);

// Swish Handel (merchant payment requests): requires an agreement via the bank
// and a client TLS certificate from getswish.se. SWISH_BASE_URL http://... enables
// a plain-http mock for tests.
const SWISH_PAYEE_ALIAS = process.env.SWISH_PAYEE_ALIAS || '';       // e.g. 1231234567
const SWISH_CERT = process.env.SWISH_CERT || '';                     // path to PEM cert
const SWISH_KEY = process.env.SWISH_KEY || '';                       // path to PEM key
const SWISH_BASE_URL = process.env.SWISH_BASE_URL || 'https://cpc.getswish.net/swish-cpcapi';
const SWISH_ENABLED = Boolean(SWISH_PAYEE_ALIAS && (SWISH_BASE_URL.startsWith('http://') || (SWISH_CERT && SWISH_KEY)));

// ---------------------------------------------------------------- opening hours
// 0=Sunday ... 6=Saturday  [open, close] in minutes from midnight
const HOURS = {
  1: [11 * 60, 20 * 60], // mån
  2: [11 * 60, 20 * 60], // tis
  3: [11 * 60, 20 * 60], // ons
  4: [11 * 60, 20 * 60], // tor
  5: [11 * 60, 21 * 60], // fre
  6: [13 * 60, 21 * 60], // lör
  0: [15 * 60, 21 * 60], // sön
};
// Online ordering window per weekday (pickup / arrival times offered). Defaults are the windows the
// restaurant used on Wix; the dashboard can change them (settings.orderHours), likewise settings.openHours.
const ORDER_HOURS = {
  1: [11 * 60 + 30, 20 * 60 + 30], 2: [11 * 60 + 30, 20 * 60 + 30], 3: [11 * 60 + 30, 20 * 60 + 30], 4: [11 * 60 + 30, 20 * 60 + 30],
  5: [11 * 60 + 30, 21 * 60 + 15], 6: [13 * 60 + 30, 21 * 60 + 15], 0: [15 * 60 + 20, 21 * 60 + 15],
};
function hoursFrom(custom, fallback, dow) {
  const c = custom && custom[dow];
  return Array.isArray(c) && c.length === 2 && c[0] >= 0 && c[1] <= 1440 && c[0] < c[1] ? c : fallback[dow];
}
// weekdays the restaurant is always closed (settings.closedDays, e.g. [1] = every Monday), set from the dashboard
function closedDay(dow) { return Array.isArray(settings.closedDays) && settings.closedDays.includes(dow); }
function openHours(dow) { return hoursFrom(settings.openHours, HOURS, dow); }
function orderHours(dow) { return hoursFrom(settings.orderHours, ORDER_HOURS, dow); }
const SLOT_STEP_MIN = 15;   // table bookings
const PICKUP_STEP_MIN = 30; // pickup times: on the hour and half hour (11:30, 12:00, 12:30 …), easier to pick
const MIN_LEAD_MIN = 40; // minimum preparation time (as on Wix: the kitchen needs 40 minutes)
const MIN_PREP_AFTER_PAY_MIN = 30; // the kitchen always gets 30 minutes from the moment the payment is in
const LAST_PICKUP_BEFORE_CLOSE_MIN = 20; // the last pickup of the day is 20 minutes before closing (closes 20:00 -> 19:40)
// the day's last pickup time: the end of the ordering hours, but never later than 20 minutes before closing
function lastPickupMin(dow) { return Math.min(orderHours(dow)[1], openHours(dow)[1] - LAST_PICKUP_BEFORE_CLOSE_MIN); }

// table bookings: how many guests can sit at once, and how long a table is held
const MAX_CONCURRENT_GUESTS = parseInt(process.env.MAX_CONCURRENT_GUESTS || '40', 10);
const BOOKING_DURATION_MIN = parseInt(process.env.BOOKING_DURATION_MIN || '90', 10);
const GOOGLE_PLACE_ID = process.env.GOOGLE_PLACE_ID || '';
const REVIEW_URL = process.env.REVIEW_URL || ''; // e.g. the official g.page/r/... short link

// ---------------------------------------------------------------- tiny JSON store
fs.mkdirSync(DATA_DIR, { recursive: true });

function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')); }
  catch { return fallback; }
}
function saveJson(file, value) {
  const p = path.join(DATA_DIR, file);
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, p);
}

let orders = loadJson('orders.json', []);
let reservations = loadJson('reservations.json', []);
let closures = loadJson('closures.json', []); // [{ id, from, to, message, message_en, createdAt }] — days the restaurant is closed
let settings = loadJson('settings.json', { orderingPaused: false, pauseMessage: '', pauseMessage_en: '' }); // quick 'pause online orders' switch

// ---------------------------------------------------------------- closures (holidays, private events, ...)
function isoDate(d) { return `${d.getFullYear()}-${fmt2(d.getMonth() + 1)}-${fmt2(d.getDate())}`; }
function closureFor(dateStr) { return closures.find((c) => c.from <= dateStr && dateStr <= c.to) || null; }
function upcomingClosures() {
  const t = isoDate(new Date());
  return closures.filter((c) => c.to >= t).sort((a, b) => a.from.localeCompare(b.from));
}
// noticeFrom (optional): the first day the website announces the closure; without it, three weeks ahead
function publicClosure(c) { return { id: c.id, from: c.from, to: c.to, message: c.message, message_en: c.message_en, ...(c.noticeFrom ? { noticeFrom: c.noticeFrom } : {}) }; }

// 3-digit daily ticket number for the pickup board (101, 102, ...). Resets each
// day — the reset falls in the small hours (server TZ) when the restaurant is
// closed, so no order is ever mid-flight. Numbers recycle day to day, like a
// deli counter; the order's uuid + token stay globally unique.
// Order numbers say which day and which turn: day of the month + the order's turn that day, always four
// digits — 1701 is the first order on the 17th, 1802 the second on the 18th, 0101 the first on the 1st.
// (Past 99 orders in one day the number grows instead of repeating: 170100, 170101 …) The day's last turn is kept in its own
// file, so a number is never handed out twice the same day, even if an order is cleared away.
function nextOrderNumber() {
  const day = isoDate(new Date());
  const dd = parseInt(day.slice(8), 10);
  const kept = loadJson('order-counter.json', {});
  let turn = kept.day === day ? (parseInt(kept.turn, 10) || 0) : 0;
  for (const o of orders) {              // never below what today's orders already hold
    if (isoDate(new Date(o.createdAt)) !== day || !(o.number > 100)) continue;
    const t = o.number > 9999 ? (Math.floor(o.number / 10000) === dd ? o.number % 10000 : 0) : (Math.floor(o.number / 100) === dd ? o.number % 100 : 0);
    if (t > turn) turn = t;
  }
  turn += 1;
  saveJson('order-counter.json', { day, turn });
  return turn <= 99 ? dd * 100 + turn : dd * 10000 + turn;
}

// ---------------------------------------------------------------- menu (source of truth)
// The menu the site shows = menu.json (the starting menu that ships with the code) + what the owner has changed
// in the dashboard (DATA_DIR/menu-edits.json: edited texts/prices/photos, deleted dishes, added dishes and
// categories). The owner's changes live in DATA_DIR, so they survive code deploys.
let BASE_MENU = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'data', 'menu.json'), 'utf8'));
let menuEdits = { items: {}, added: [], cats: [], ...loadJson('menu-edits.json', {}) };
const EDITABLE = ['name', 'name_en', 'desc', 'desc_en', 'price', 'img', 'tags', 'hot'];
let MENU = BASE_MENU;
const ITEM_INDEX = {};
function rebuildMenu() {
  const edits = menuEdits.items || {};
  const cats = BASE_MENU.categories.map((c) => ({ ...c, items: c.items.filter((it) => !(edits[it.id] && edits[it.id].deleted))
    .map((it) => { const e = edits[it.id]; if (!e) return it; const out = { ...it }; for (const k of EDITABLE) if (e[k] !== undefined) out[k] = e[k]; return out; }) }));
  for (const nc of menuEdits.cats || []) if (!cats.some((c) => c.id === nc.id)) cats.push({ id: nc.id, name: nc.name, name_en: nc.name_en || '', items: [] });
  for (const a of menuEdits.added || []) {
    const c = cats.find((x) => x.id === a.cat);
    if (c && !c.items.some((it) => it.id === a.id)) { const { cat, ...item } = a; c.items.push({ ...item, added: true }); }
  }
  MENU = { ...BASE_MENU, categories: cats };
  for (const k of Object.keys(ITEM_INDEX)) delete ITEM_INDEX[k];
  for (const cat of MENU.categories) for (const it of cat.items) ITEM_INDEX[it.id] = it;
}
rebuildMenu();
// operational menu overrides (out-of-stock, price, hidden) — kept in DATA_DIR so staff
// edits survive code deploys (menu.json is the dev-owned canonical menu).
let menuOverrides = loadJson('menu-overrides.json', {}); // { [itemId]: { soldOut?, hidden?, price? } }
const ov = (id) => menuOverrides[id] || {};
function publicMenu() {
  // a campaign price below the regular price is shown with the regular price crossed out ("was")
  return { ...MENU, categories: MENU.categories.filter((c) => c.items.length).map((c) => ({ ...c, items: c.items.filter((it) => !ov(it.id).hidden).map((it) => { const { added, ...pub } = it; const sale = ov(it.id).price; return { ...pub, price: sale != null ? sale : it.price, ...(sale != null && sale < it.price ? { was: it.price } : {}), soldOut: !!ov(it.id).soldOut }; }) })) };
}
function adminMenu() {
  const baseIds = new Set(BASE_MENU.categories.flatMap((c) => c.items.map((it) => it.id)));
  const deleted = BASE_MENU.categories.flatMap((c) => c.items.filter((it) => (menuEdits.items[it.id] || {}).deleted).map((it) => ({ id: it.id, name: it.name, cat: c.name })));
  return { deleted, categories: MENU.categories.map((c) => ({ id: c.id, name: c.name, name_en: c.name_en || '', items: c.items.map((it) => ({ id: it.id, name: it.name, name_en: it.name_en || '', desc: it.desc || '', desc_en: it.desc_en || '', tags: it.tags || [], price: it.price, priceOverride: ov(it.id).price != null ? ov(it.id).price : null, soldOut: !!ov(it.id).soldOut, hidden: !!ov(it.id).hidden, hot: !!it.hot, img: it.img || '', added: !baseIds.has(it.id), edited: Boolean(menuEdits.items[it.id]) })) })) };
}
const saveMenuEdits = () => { saveJson('menu-edits.json', menuEdits); rebuildMenu(); };
const slug = (str) => String(str || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function uniqueId(base, taken) { let id = base || 'ratt'; for (let n = 2; taken(id); n++) id = `${base || 'ratt'}-${n}`; return id; }
const inBaseMenu = (id) => BASE_MENU.categories.some((c) => c.items.some((it) => it.id === id));
// one dish from the dashboard form: new (no id), an added dish, or a dish from the starting menu
function saveDish(b) {
  const clean = (v, max) => String(v || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, max);
  const f = { name: clean(b.name, 80), name_en: clean(b.name_en, 80), desc: clean(b.desc, 300), desc_en: clean(b.desc_en, 300),
    price: parseInt(b.price, 10), hot: !!b.hot, tags: (Array.isArray(b.tags) ? b.tags : []).map((x) => clean(x, 24).toLowerCase()).filter(Boolean).slice(0, 8) };
  if (f.name.length < 2) throw new Error('Ange rättens namn.');
  if (!Number.isFinite(f.price) || f.price < 0 || f.price > 99999) throw new Error('Ange ett pris i hela kronor.');
  if (typeof b.img === 'string' && (b.img === '' || /^\/uploads\/[a-z0-9]+\.(jpg|png|webp)$/.test(b.img) || /^[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(b.img))) f.img = b.img;
  const id = String(b.id || '');
  const added = (menuEdits.added || []).find((a) => a.id === id);
  if (id && !added && !inBaseMenu(id)) throw new Error('Rätten finns inte.');
  if (id && !added) { // a dish from the starting menu
    menuEdits.items[id] = { ...(menuEdits.items[id] || {}), ...f };
    delete menuEdits.items[id].deleted;
    saveMenuEdits();
    return id;
  }
  // which category: an existing one, or a new one typed in the form
  let cat = String(b.cat || '');
  const newName = clean(b.newCat && b.newCat.name, 40);
  if (newName) {
    cat = uniqueId(slug(newName) || 'kategori', (x) => MENU.categories.some((c) => c.id === x));
    menuEdits.cats.push({ id: cat, name: newName, name_en: clean(b.newCat.name_en, 40) });
  } else if (!MENU.categories.some((c) => c.id === cat)) throw new Error('Välj en kategori.');
  if (added) { Object.assign(added, f, { cat }); saveMenuEdits(); return id; }
  const newId = uniqueId(slug(f.name), (x) => Boolean(ITEM_INDEX[x]) || inBaseMenu(x) || menuEdits.added.some((a) => a.id === x));
  menuEdits.added.push({ id: newId, cat, ...f });
  saveMenuEdits();
  return newId;
}
function deleteDish(id) {
  const i = menuEdits.added.findIndex((a) => a.id === id);
  if (i >= 0) menuEdits.added.splice(i, 1);
  else if (inBaseMenu(id)) menuEdits.items[id] = { ...(menuEdits.items[id] || {}), deleted: true };
  else throw new Error('Rätten finns inte.');
  if (menuOverrides[id]) { delete menuOverrides[id]; saveJson('menu-overrides.json', menuOverrides); }
  // a category the owner created disappears with its last dish
  menuEdits.cats = menuEdits.cats.filter((c) => menuEdits.added.some((a) => a.cat === c.id));
  saveMenuEdits();
}
// Photos taken on the phone: the dashboard shrinks them before sending, the server only accepts real images.
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    // past the limit the rest is read and thrown away, so the sender gets a proper answer instead of a cut connection
    let size = 0; let chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) chunks = null; else if (chunks) chunks.push(c); if (size > limit * 20) req.destroy(); });
    req.on('end', () => (chunks ? resolve(Buffer.concat(chunks)) : reject(new Error('too large'))));
    req.on('error', reject);
  });
}
function imageExt(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
fs.watchFile(path.join(PUBLIC_DIR, 'data', 'menu.json'), { interval: 5000 }, () => {
  try {
    BASE_MENU = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'data', 'menu.json'), 'utf8'));
    rebuildMenu();
    console.log('menu.json reloaded');
  } catch (e) { console.error('menu.json reload failed:', e.message); }
});

// ---------------------------------------------------------------- helpers
function hmac(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('hex');
}
function timingEqual(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
function adminToken() { return 'v1.' + hmac('admin.v1'); }
// The phone apps cannot rely on cookies (React Native's cookie handling is unreliable), so they send the same
// session values in an X-Session header ("adm=...; acct=..."). They are read exactly like cookies.
const isAppClient = (req) => req.headers['x-client'] === 'app';
function parseCookies(req) {
  const out = {};
  [req.headers.cookie || '', req.headers['x-session'] || ''].join(';').split(';').forEach(p => {
    const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
// ---------------------------------------------------------------- staff roles
// One entrance (/personal) for everyone who works here. Each person logs in with their own code and gets a role:
//   kok — the kitchen screen in the staff app: sees the orders, accepts them and marks them ready, nothing else
//   kassa — orders, bookings, the till, sold-out dishes   admin — the daily running of the restaurant
//   owner — everything, including staff, pay, invoices and company details
// The owner's master PIN (ADMIN_PIN) always logs in as owner. The server enforces the role on every request.
const ROLES = ['kok', 'kassa', 'admin', 'owner']; // lowest first: a code opens its own role and the ones below
const ROLE_LABEL = { kok: 'Kök', kassa: 'Kassa', admin: 'Admin', owner: 'Ägare' };
const ALL_TABS = ['home', 'orders', 'bookings', 'hours', 'history', 'menu', 'till', 'calendar', 'reports', 'staff', 'invoices', 'customers', 'inbox', 'campaigns', 'offers', 'settings', 'kiosk'];
const ROLE_TABS = {
  kok: ['kitchen'],
  kassa: ['orders', 'bookings', 'history', 'menu', 'till', 'calendar'],
  admin: ALL_TABS.filter((t) => !['staff', 'invoices', 'settings'].includes(t)),
  owner: ALL_TABS,
};
// what only the owner may do: people, pay, invoices, and taking the customer list out of the system
const OWNER_ONLY = [/^\/api\/admin\/(staff|payroll|timecards|invoices)(\/|$)/, /^\/api\/admin\/export\/payroll/, /^\/api\/admin\/customers\/(import|export\.csv|contact\/)/,
  /^\/api\/admin\/customers\/[^/]+\/reset-password$/, /^\/api\/admin\/subscribers\/export/];
// the till: everything needed to take, make and hand out orders, nothing more
const KASSA_ALLOWED = [
  ['GET', /^\/api\/admin\/(me|orders|orders\/all|reservations|stream|settings|closures|menu|calendar|calendar\/day|whatsapp-link|config|giftcards|loyalty)$/],
  ['POST', /^\/api\/admin\/orders\/manual$/], ['POST', /^\/api\/admin\/orders\/[a-f0-9-]+\/(status|pay)$/],
  ['POST', /^\/api\/admin\/reservations\/[a-f0-9-]+\/status$/], ['POST', /^\/api\/admin\/(menu\/item|timeclock|pause|push-token|push-test)$/],
];
// the kitchen: read the orders, change their status (accepted / ready only, checked in the handler), register for the alarm
const KOK_ALLOWED = [
  ['GET', /^\/api\/admin\/(me|orders|stream)$/],
  ['POST', /^\/api\/admin\/orders\/[a-f0-9-]+\/status$/], ['POST', /^\/api\/admin\/push-(token|test)$/],
];
function roleAllows(role, method, p) {
  if (role === 'owner') return true;
  if (OWNER_ONLY.some((re) => re.test(p))) return false;
  if (role === 'admin') return true;
  return (role === 'kok' ? KOK_ALLOWED : KASSA_ALLOWED).some(([m, re]) => m === method && re.test(p));
}
const pinVersion = () => hmac('pin:' + ADMIN_PIN).slice(0, 12); // changing ADMIN_PIN ends the owner's PIN sessions
const ADMIN_DAYS = 180;
function adminCookie(role, sid, ver) {
  const exp = Date.now() + ADMIN_DAYS * 86400000;
  return `adm=v2.${role}.${sid}.${exp}.${hmac(`adm2.${role}.${sid}.${exp}.${ver}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ADMIN_DAYS * 86400}${BASE_URL.startsWith('https://') ? '; Secure' : ''}`;
}
// who is logged in to the dashboard: { role, sid, name } or null
function adminSession(req) {
  const c = parseCookies(req).adm;
  if (!c) return null;
  if (timingEqual(c, adminToken())) return { role: 'owner', sid: 'pin', name: ROLE_LABEL.owner }; // logged in before there were roles
  const [v, role, sid, expStr, mac] = c.split('.');
  const exp = Number(expStr);
  if (v !== 'v2' || !ROLES.includes(role) || !sid || !mac || !Number.isFinite(exp) || exp < Date.now()) return null;
  let ver, name, mustChange = false;
  if (sid === 'pin') { if (role !== 'owner' && !ROLES.includes(role)) return null; ver = pinVersion(); name = ROLE_LABEL.owner; }
  else {
    const s = services.staffAuth && services.staffAuth.byId(sid);
    if (!s || s.access === 'none' || ROLES.indexOf(role) > ROLES.indexOf(s.access)) return null; // rights taken away: the session ends
    ver = s.sv; name = s.name; mustChange = s.mustChange;
  }
  return timingEqual(mac, hmac(`adm2.${role}.${sid}.${exp}.${ver}`)) ? { role, sid, name, mustChange: Boolean(mustChange) } : null;
}
function isAdmin(req) { return Boolean(adminSession(req)); }
// failed PIN attempts: five wrong in a quarter of an hour locks that address for the rest of it
const loginFails = new Map();
function loginLocked(req) { const f = loginFails.get(clientIp(req)); return Boolean(f && f.n >= 5 && Date.now() - f.t < 15 * 60000); }
function loginFailed(req) {
  const ip = clientIp(req); const f = loginFails.get(ip);
  if (!f || Date.now() - f.t > 15 * 60000) loginFails.set(ip, { n: 1, t: Date.now() }); else f.n++;
}
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJsonBody(req) {
  const raw = await readBody(req);
  try { return JSON.parse(raw || '{}'); } catch { throw new Error('invalid json'); }
}

// very small in-memory rate limiter: max N requests per IP per minute for POSTs
const RATE_MAX = parseInt(process.env.RATE_LIMIT_MAX || '10', 10);
const rl = new Map();
// Behind nginx every connection comes from 127.0.0.1, so the real client IP is the
// first X-Forwarded-For entry — trusted only when the socket really is the local proxy,
// otherwise a client could reset its own bucket by sending the header.
function clientIp(req) {
  const sock = req.socket.remoteAddress || '?';
  const local = sock === '127.0.0.1' || sock === '::1' || sock === '::ffff:127.0.0.1';
  // nginx APPENDS the real address to whatever the client sent, so the trustworthy
  // entry is the last one — never the first, which a client can forge.
  const fwd = local && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
  return fwd || sock;
}
// Each bucket counts on its own: the cart asks for a price on every change ('quote'), and those calls must not
// use up the few attempts a customer has for placing the order itself.
function rateLimited(req, max = 20, bucket = 'post') {
  const key = clientIp(req) + '|' + bucket;
  const now = Date.now();
  const entry = rl.get(key) || { t: now, n: 0 };
  if (now - entry.t > 60000) { entry.t = now; entry.n = 0; }
  entry.n++;
  rl.set(key, entry);
  return entry.n > max;
}

// ---------------------------------------------------------------- pickup slots
function fmt2(n) { return String(n).padStart(2, '0'); }
function slotsForDate(date, now) {
  const dow = date.getDay();
  if (closureFor(isoDate(date)) || closedDay(dow)) return []; // closed that day: no pickup at all
  const open = orderHours(dow)[0], close = lastPickupMin(dow);
  const isToday = date.toDateString() === now.toDateString();
  const earliest = isToday ? (now.getHours() * 60 + now.getMinutes() + MIN_LEAD_MIN) : 0;
  const out = [];
  // first slot = the window's start rounded up to a half hour; the last slot is at or before the day's last pickup time
  for (let m = Math.ceil(open / PICKUP_STEP_MIN) * PICKUP_STEP_MIN; m <= close; m += PICKUP_STEP_MIN) {
    if (m >= earliest) out.push(fmt2(Math.floor(m / 60)) + ':' + fmt2(m % 60));
  }
  // the last pickup time itself is offered too when it is not on a half hour (19:40 after 19:30)
  if (close % PICKUP_STEP_MIN && close > open && close >= earliest) out.push(fmt2(Math.floor(close / 60)) + ':' + fmt2(close % 60));
  return out;
}
function pickupSlots() {
  const now = new Date();
  const days = [];
  for (let d = 0; d < 2; d++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const slots = slotsForDate(date, now);
    if (slots.length) {
      days.push({
        date: `${date.getFullYear()}-${fmt2(date.getMonth() + 1)}-${fmt2(date.getDate())}`,
        label: d === 0 ? 'Idag' : 'Imorgon',
        slots,
      });
    }
  }
  return days;
}
function validPickup(dateStr, timeStr) {
  return pickupSlots().some(d => d.date === dateStr && d.slots.includes(timeStr));
}

// ---------------------------------------------------------------- SSE for admin
const sseClients = new Set();
const displayClients = new Set(); // public order board (/display) — no auth, no personal data
const orderStreams = new Map(); // orderId -> Set(res): the customer's own status page, live
function broadcast(event, data) {
  if (event === 'order' || event === 'reservation') emit('kitchen:' + event, data); // the moment the kitchen alarm rings (push module)
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) { try { res.write(msg); } catch { /* dropped */ } }
  // the public pickup board only needs to know *something* changed, then it re-fetches /api/display
  if (event === 'order' || event === 'order-status') {
    for (const res of displayClients) { try { res.write('event: refresh\ndata: {}\n\n'); } catch { /* dropped */ } }
  }
  // push a live nudge to the customer watching their own order page
  if (data && data.id && orderStreams.has(data.id)) {
    for (const res of orderStreams.get(data.id)) { try { res.write('event: update\ndata: {}\n\n'); } catch { /* dropped */ } }
  }
}
// The board shows numbers + pickup time only — never names, phones or dishes.
function displayBoard() {
  const map = (o) => ({ n: o.number, t: (o.pickup && o.pickup.time) || '', dinein: o.serviceType === 'dinein', u: o.updatedAt || o.createdAt || '' });
  const preparing = orders.filter((o) => o.status === 'new' || o.status === 'accepted').map(map).sort((a, b) => a.n - b.n);
  // ready newest-first, so the one that just became ready is the big "hero" number on the board
  const ready = orders.filter((o) => o.status === 'ready').map(map).sort((a, b) => (a.u < b.u ? 1 : a.u > b.u ? -1 : b.n - a.n));
  return { preparing, ready, updated: Date.now() };
}
setInterval(() => {
  broadcast('ping', { t: Date.now() });
  for (const res of displayClients) { try { res.write(': keepalive\n\n'); } catch { /* dropped */ } }
  for (const set of orderStreams.values()) for (const res of set) { try { res.write(': keepalive\n\n'); } catch { /* dropped */ } }
}, 25000).unref();

// ---------------------------------------------------------------- events for the feature modules (server/modules/*.js)
// order:created (order, req) · order:paid (order) · order:status (order, previousStatus) · order:refunded (order)
// reservation:created (reservation) · stripe:event (event)
const listeners = {};
function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
function emit(ev, ...args) { for (const fn of listeners[ev] || []) { try { const r = fn(...args); if (r && r.catch) r.catch((e) => console.error(`listener ${ev}:`, e.message)); } catch (e) { console.error(`listener ${ev}:`, e.message); } } }
const services = {}; // modules publish helpers for each other here, looked up at call time: services.pricing, services.account, ...

// ---------------------------------------------------------------- stripe (plain REST — no SDK)
const STRIPE_API = new URL(process.env.STRIPE_API_URL || 'https://api.stripe.com'); // another address only in the tests
function stripeRequest(method, apiPath, formParams, extraHeaders) {
  return new Promise((resolve, reject) => {
    const body = formParams ? new URLSearchParams(formParams).toString() : '';
    const req = (STRIPE_API.protocol === 'http:' ? http : https).request({
      hostname: STRIPE_API.hostname, port: STRIPE_API.port || undefined, path: apiPath, method,
      headers: {
        Authorization: 'Bearer ' + STRIPE_SECRET_KEY,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        ...(extraHeaders || {}),
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (res.statusCode >= 400) reject(new Error(json.error ? json.error.message : 'stripe error'));
          else resolve(json);
        } catch { reject(new Error('stripe: bad response')); }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('stripe timeout')); });
    req.end(body);
  });
}

// Where to send the customer back after Stripe. The browser's Origin header is
// the address the customer is actually using (test port today, ichiban.biz after
// cutover) — BASE_URL is only the fallback, so a stale BASE_URL can never strand
// a customer on a 404 page.
function returnOrigin(req) {
  const o = req && req.headers.origin;
  return o && /^https?:\/\/[^/\s]+$/.test(o) ? o : BASE_URL;
}

async function createCheckoutSession(order, origin = BASE_URL, idempotencyKey) {
  const params = {
    mode: 'payment',
    // no payment_method_types: the Stripe dashboard decides (cards, Apple Pay,
    // Google Pay, Klarna, ...) — enable/disable methods there, no code change.
    success_url: `${origin}/order?id=${order.id}&token=${order.token}`,
    cancel_url: idempotencyKey ? `${origin}/order?id=${order.id}&token=${order.token}` : `${origin}/bestall?cancelled=1`,
    'metadata[order_id]': order.id,
    locale: order.lang === 'en' ? 'en' : 'sv',
    expires_at: String(Math.floor(Date.now() / 1000) + 35 * 60), // 35 min (Stripe minimum is 30)
  };
  if (order.customer.email) params.customer_email = order.customer.email; // Stripe emails the receipt
  const itemised = order.lines.reduce((sum, l) => sum + l.lineTotal, 0) === payable(order);
  if (itemised) {
    order.lines.filter((l) => l.lineTotal > 0).forEach((l, i) => { // a drink that comes with the lunch costs nothing and is not charged
      params[`line_items[${i}][quantity]`] = String(l.qty);
      params[`line_items[${i}][price_data][currency]`] = 'sek';
      params[`line_items[${i}][price_data][unit_amount]`] = String(l.unitPrice * 100);
      params[`line_items[${i}][price_data][product_data][name]`] = l.name + (l.option ? ` (${l.option})` : '');
    });
  } else {
    // a discount, fee, tip, gift card or bonus changed the sum: Stripe has no negative lines, so charge one amount
    params['line_items[0][quantity]'] = '1';
    params['line_items[0][price_data][currency]'] = 'sek';
    params['line_items[0][price_data][unit_amount]'] = String(payable(order) * 100);
    params['line_items[0][price_data][product_data][name]'] = `Ichiban Sushi — ${order.lang === 'en' ? 'order' : 'beställning'} #${pad3(order.number)}`;
    params['line_items[0][price_data][product_data][description]'] = order.lines.map((l) => `${l.qty} × ${l.name}`).join(', ').slice(0, 480);
  }
  // idempotency key: a network retry can never create two sessions for one order
  const session = await stripeRequest('POST', '/v1/checkout/sessions', params, { 'Idempotency-Key': idempotencyKey || 'order-' + order.id });
  return session; // session.url is the hosted payment page
}

// Webhook-independent safety net: ask Stripe directly about a pending order.
// Even if the webhook never arrives, a paid order becomes visible to the kitchen.
// an order placed without an email (self-service screen) takes the one the customer typed on the payment page
function adoptPayerEmail(o, session) {
  const email = session && session.customer_details && session.customer_details.email;
  if (o && o.customer && !o.customer.email && email) o.customer.email = sanitizeStr(email, 120);
}
async function reconcileOrder(o) {
  if (!o || o.paid || !o.stripeSessionId) return;
  try {
    const session = await stripeRequest('GET', `/v1/checkout/sessions/${o.stripeSessionId}`);
    if (session.payment_status === 'paid') {
      adoptPayerEmail(o, session);
      markOrderPaid(o.id, session.payment_intent);
    } else if (session.status === 'expired' && o.status === 'pending_payment') {
      o.status = 'cancelled';
      o.updatedAt = new Date().toISOString();
      saveJson('orders.json', orders);
    }
  } catch (e) { console.error('reconcile failed for #' + o.number + ':', e.message); }
}

// Sweep every minute: reconcile pending payments; cancel anything stuck > 45 min.
setInterval(() => {
  if (!ONLINE_PAYMENT && !SWISH_ENABLED) return;
  const now = Date.now();
  for (const o of orders) {
    if (o.status !== 'pending_payment') continue;
    const ageMin = (now - new Date(o.createdAt).getTime()) / 60000;
    if (ageMin > 45) {
      o.status = 'cancelled';
      o.updatedAt = new Date().toISOString();
      saveJson('orders.json', orders);
      cancelLinkedReservation(o);
    } else if (ageMin > (o.swishId ? 0.5 : 2)) {
      if (o.swishId) reconcileSwishOrder(o);
      else reconcileOrder(o);
    }
  }
}, 60000).unref();

function verifyStripeSignature(rawBody, sigHeader) {
  // header: t=timestamp,v1=signature[,v1=...]
  const parts = Object.create(null);
  for (const kv of String(sigHeader || '').split(',')) {
    const [k, v] = kv.split('=');
    if (k === 'v1') (parts.v1 = parts.v1 || []).push(v);
    else parts[k] = v;
  }
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 600) return false; // 10 min tolerance
  return STRIPE_WEBHOOK_SECRETS.some((secret) => {
    const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex');
    return parts.v1.some((sig) => {
      try { return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)); } catch { return false; }
    });
  });
}

// ---------------------------------------------------------------- swish (payment requests — no card details, ever)
const swishUrl = new URL(SWISH_BASE_URL);
function swishRequest(method, apiPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const opts = {
      hostname: swishUrl.hostname,
      port: swishUrl.port || (swishUrl.protocol === 'https:' ? 443 : 80),
      path: swishUrl.pathname.replace(/\/$/, '') + apiPath,
      method,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    };
    if (swishUrl.protocol === 'https:') {
      try {
        opts.cert = fs.readFileSync(SWISH_CERT);
        opts.key = fs.readFileSync(SWISH_KEY);
      } catch (e) { return reject(new Error('swish cert: ' + e.message)); }
    }
    const mod = swishUrl.protocol === 'https:' ? https : http;
    const req = mod.request(opts, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        if (res.statusCode >= 400) return reject(new Error(`swish ${res.statusCode}: ${d.slice(0, 200)}`));
        resolve({ status: res.statusCode, headers: res.headers, body: d ? JSON.parse(d) : null });
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('swish timeout')));
    req.end(data);
  });
}

// 070-123 45 67 -> 46701234567 (Swish payerAlias format)
function swishAlias(phone) {
  let p = String(phone || '').replace(/\D/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('0')) p = '46' + p.slice(1);
  return /^46\d{8,10}$/.test(p) ? p : null;
}

// Two Swish flows, both approved by the customer with BankID inside the Swish app:
//   same phone (inApp): no payer number is sent; Swish answers with a token and the site opens the Swish app
//     directly with the amount filled in (swish://paymentrequest?token=...), then returns to the order page.
//   other device: the request is pushed to the mobile number the customer typed, and they open Swish themselves.
async function createSwishPayment(order, inApp) {
  const payerAlias = inApp ? null : swishAlias(order.customer.phone);
  if (!inApp && !payerAlias) throw new Error('Ange ett svenskt mobilnummer för Swish.');
  const uuid = crypto.randomUUID().replace(/-/g, '').toUpperCase();
  const r = await swishRequest('PUT', `/api/v2/paymentrequests/${uuid}`, {
    payeePaymentReference: String(order.number).padStart(6, '0'),
    callbackUrl: `${BASE_URL}/api/swish/callback`,
    ...(payerAlias ? { payerAlias } : {}),
    payeeAlias: SWISH_PAYEE_ALIAS,
    amount: String(payable(order)),
    currency: 'SEK',
    message: `Ichiban Sushi order ${pad3(order.number)}`, // Swish allows only letters, digits and !?(),.-:; here: no #
  });
  const token = inApp ? String((r.headers && r.headers.paymentrequesttoken) || '') : '';
  if (inApp && !token) throw new Error('swish: no payment request token in the answer');
  order.swishToken = token; // only needed until the customer has been sent to the app
  return uuid;
}

// safety net (mirrors the Stripe reconciliation): ask Swish directly
async function reconcileSwishOrder(o) {
  if (!o || o.status !== 'pending_payment' || !o.swishId) return;
  try {
    const { body } = await swishRequest('GET', `/api/v1/paymentrequests/${o.swishId}`);
    if (body && body.status === 'PAID') markOrderPaid(o.id, null, body.paymentReference);
    else if (body && ['DECLINED', 'ERROR', 'CANCELLED'].includes(body.status)) {
      o.status = 'cancelled';
      o.updatedAt = new Date().toISOString();
      saveJson('orders.json', orders);
      cancelLinkedReservation(o);
    }
  } catch (e) { console.error('swish reconcile failed for #' + o.number + ':', e.message); }
}

// ---------------------------------------------------------------- orders
function sanitizeStr(s, max = 200) { return String(s || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, max); }
// zero-pad the daily ticket number to 3 digits for anything a customer sees (001..999)
function pad3(n) { return String(n).padStart(4, '0'); } // the name is old: order numbers are four digits (day + turn), e.g. 0101
// order activity log — a Wix-style timeline of what happened and when
function logEvent(o, ev) { (o.events = o.events || []).push({ ev, t: new Date().toISOString() }); }

// Turn [{ id, qty, option }] into priced order lines. staff = true lets the till sell a dish marked sold out online.
function buildLines(items, staff) {
  const lines = [];
  let subtotal = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') throw new Error('Okänd rätt i varukorgen.');
    const it = ITEM_INDEX[String(raw.id)];
    const o = ov(String(raw.id));
    const qty = Math.max(1, Math.min(50, parseInt(raw.qty, 10) || 0));
    if (!it || o.hidden || !qty) throw new Error('Okänd rätt i varukorgen.');
    if (o.soldOut && !staff) throw new Error(`${it.name} är tyvärr slut just nu — ta bort den och försök igen.`);
    const price = o.price != null ? o.price : it.price;
    let option = null;
    if (it.options && raw.option && it.options.choices.includes(String(raw.option))) option = String(raw.option);
    lines.push({ id: it.id, name: it.name, name_en: it.name_en || '', hot: !!it.hot, qty, unitPrice: price, option, lineTotal: price * qty }); // name_en + hot: kitchen reads it in English and sees which lines go to the hot kitchen
    subtotal += price * qty;
  }
  return { lines, subtotal };
}
// what is still to be charged for an order (older orders have no `due`: the whole total)
function payable(o) { return o.due != null ? o.due : o.total; }

function payAtRestaurantAllowed() { return !!settings.payAtRestaurant || !(ONLINE_PAYMENT || SWISH_ENABLED); }

// People the restaurant does not take online orders from: DATA_DIR/blocklist.json, [{ name, email, phone, note }].
// The file is read at every order, so a change takes effect at once. A match on the e-mail, the phone number
// (its last nine digits) or the full name is enough. The list holds personal data and is never in the repository.
function blockedCustomer(body) {
  const list = loadJson('blocklist.json', []);
  if (!Array.isArray(list) || !list.length) return null;
  const norm = (v) => String(v || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9@.]+/g, ' ').trim();
  const tel = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-9) : ''; };
  const name = norm(body && body.name), email = norm(body && body.email), phone = tel(body && body.phone);
  return list.find((b) => b && ((b.email && norm(b.email) === email) || (tel(b.phone) && tel(b.phone) === phone) || (b.name && norm(b.name) === name))) || null;
}

function createOrder(body, req) {
  const name = sanitizeStr(body.name, 80);
  const phone = sanitizeStr(body.phone, 30).replace(/[^\d+\s()-]/g, '');
  const email = sanitizeStr(body.email, 120);
  const note = sanitizeStr(body.note, 500);
  const pickupDate = sanitizeStr(body.pickupDate, 10);
  const pickupTime = sanitizeStr(body.pickupTime, 5);
  const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
  // dine-in order-ahead: the guest orders + pays before arriving; a table is reserved
  const dineIn = body.serviceType === 'dinein';
  const guests = dineIn ? Math.max(1, Math.min(20, parseInt(body.guests, 10) || 0)) : 0;

  if (name.length < 2) throw new Error('Ange ditt namn.');
  if (phone.replace(/\D/g, '').length < 7) throw new Error('Ange ett giltigt telefonnummer.');
  // the confirmation and the receipt go to this address, so a web order is not taken without one
  if (!/^[^@\s<>"',;]+@[^@\s<>"',;]+\.[^@\s<>"',;]{2,}$/.test(email)) throw new Error('Ange en giltig e-postadress — orderbekräftelsen skickas dit.');
  if (!items.length) throw new Error('Varukorgen är tom.');
  if (!validPickup(pickupDate, pickupTime)) throw new Error(dineIn ? 'Ogiltig ankomsttid — välj en ny tid.' : 'Ogiltig avhämtningstid — välj en ny tid.');
  if (dineIn) {
    if (!guests) throw new Error('Ange antal gäster.');
    const slots = bookingSlots(pickupDate, guests);
    const slot = slots && slots.find((s) => s.time === pickupTime);
    if (!slot || !slot.available) throw new Error('Tiden är tyvärr fullbokad — välj en annan ankomsttid.');
  }

  const { lines, subtotal } = buildLines(items);
  // discounts, service fee, tip, gift card, bonus: the pricing module decides, and refuses a bad code with a message
  const account = services.account ? services.account.fromRequest(req) : null;
  const pr = services.pricing
    ? services.pricing.quote({ subtotal, lines, coupon: body.coupon, tip: body.tip, giftCard: body.giftCard, usePoints: body.usePoints, serviceType: dineIn ? 'dinein' : 'pickup', pickupDate, pickupTime, phone, account })
    : { subtotal, total: subtotal, due: subtotal };
  const total = pr.total;
  const covered = pr.due === 0 && total > 0; // a gift card / bonus pays for all of it: nothing left to charge

  // Online orders are paid on the website. "Pay in the restaurant" is only offered when the owner has switched it
  // on in the dashboard (settings.payAtRestaurant) or when no online payment method is configured at all.
  const wantsSwish = !covered && SWISH_ENABLED && body.paymentMethod === 'swish';
  const wantsOnline = !covered && !wantsSwish && ONLINE_PAYMENT && (body.paymentMethod === 'online' || !payAtRestaurantAllowed());
  const id = crypto.randomUUID();
  const order = {
    id,
    number: nextOrderNumber(),
    token: crypto.randomBytes(12).toString('hex'), // lets the customer poll their own order status
    createdAt: new Date().toISOString(),
    // pending_payment -> (webhook) -> new -> accepted -> ready -> done | cancelled
    status: (wantsOnline || wantsSwish) ? 'pending_payment' : 'new',
    paid: covered,
    paymentMethod: covered ? 'giftcard' : wantsSwish ? 'swish' : wantsOnline ? 'online' : 'pickup',
    source: 'online',
    ...(account ? { accountId: account.id } : {}),
    serviceType: dineIn ? 'dinein' : 'pickup',
    vatRate: vatRateFor({ serviceType: dineIn ? 'dinein' : 'pickup' }), // percent, fixed at the time of sale
    guests,
    ...(/^ExponentPushToken\[[\w-]{10,64}\]$/.test(String(body.pushToken || '')) ? { pushToken: String(body.pushToken) } : {}), // the customer app: "your order is ready" 
    lang: body.lang === 'en' ? 'en' : 'sv',
    customer: { name, phone, email },
    note,
    pickup: { date: pickupDate, time: pickupTime },
    lines,
    // subtotal = the dishes; total = what the order costs after discount, fee and tip; due = what is still to be paid
    // once a gift card or bonus has been taken off (equal to total when neither is used)
    subtotal: pr.subtotal,
    ...(pr.discount ? { discount: pr.discount } : {}),
    ...(pr.serviceFee ? { serviceFee: pr.serviceFee, serviceFeeLabel: pr.serviceFeeLabel || '' } : {}),
    ...(pr.tip ? { tip: pr.tip } : {}),
    total,
    ...(pr.giftCard ? { giftCard: pr.giftCard } : {}),
    ...(pr.points ? { points: pr.points } : {}),
    due: pr.due,
    events: [{ ev: (wantsOnline || wantsSwish) ? 'awaiting_payment' : 'created', t: new Date().toISOString() }],
  };
  orders.push(order);
  saveJson('orders.json', orders);
  if (services.pricing) { services.pricing.commit(order); saveJson('orders.json', orders); } // take the gift card / bonus / coupon use
  if (body.newsletter && email && services.newsletter) { try { services.newsletter.subscribe(email, name, order.lang, 'checkout'); } catch (e) { console.error('newsletter:', e.message); } }
  if (dineIn) {
    // reserve the table immediately (counts toward capacity; no separate alarm —
    // the linked order is the thing the kitchen accepts)
    const r = {
      id: crypto.randomUUID(),
      token: crypto.randomBytes(12).toString('hex'),
      createdAt: order.createdAt,
      status: 'confirmed',
      linkedOrderId: order.id,
      lang: order.lang,
      name, phone, email, guests,
      date: pickupDate, time: pickupTime,
      note: `🍽 Förbeställd mat — order #${pad3(order.number)}`,
    };
    reservations.push(r);
    saveJson('reservations.json', reservations);
    order.reservationId = r.id;
    saveJson('orders.json', orders);
  }
  if (!wantsOnline && !wantsSwish) {
    // pay at the restaurant: the kitchen hears about it immediately
    broadcast('order', publicAdminOrder(order));
    if (dineIn) broadcast('reservation-status', { id: order.reservationId, status: 'confirmed' });
    sendReceipt(order); // confirmation with receipt link (email/sms if configured)
    notifyStaffOrder(order); // alert the company inbox
  }
  console.log(`ORDER #${order.number} (${order.serviceType}/${order.paymentMethod}) ${name} ${phone} — ${order.total} kr @ ${pickupDate} ${pickupTime}${dineIn ? ` · ${guests} gäster` : ''}`);
  emit('order:created', order, req);
  return order;
}

// a cancelled dine-in order releases its table
function cancelLinkedReservation(order) {
  if (!order.reservationId) return;
  const r = reservations.find((x) => x.id === order.reservationId);
  if (r && r.status !== 'cancelled') {
    r.status = 'cancelled';
    saveJson('reservations.json', reservations);
    broadcast('reservation-status', { id: r.id, status: 'cancelled' });
  }
}

// A customer may pick a time and then take a while to pay (the payment page stays open 35 minutes). If that leaves
// the kitchen less than MIN_PREP_AFTER_PAY_MIN, the pickup time moves to the next slot that does; the confirmation
// and the kitchen both show the new time. Only for orders placed online for today, never for the till or the kiosk.
function ensurePrepTime(o, now) {
  if (o.source !== 'online' || !o.pickup || !/^\d\d:\d\d$/.test(o.pickup.time || '') || o.pickup.date !== isoDate(now)) return false;
  const chosen = Number(o.pickup.time.slice(0, 2)) * 60 + Number(o.pickup.time.slice(3));
  const earliest = now.getHours() * 60 + now.getMinutes() + MIN_PREP_AFTER_PAY_MIN;
  if (chosen >= earliest) return false;
  let m = Math.ceil(earliest / PICKUP_STEP_MIN) * PICKUP_STEP_MIN;
  const last = lastPickupMin(now.getDay());
  if (m > last) { if (earliest > last) return false; m = last; } // never past the last pickup time of the day
  o.pickup = { ...o.pickup, time: fmt2(Math.floor(m / 60)) + ':' + fmt2(m % 60), movedFrom: o.pickup.time };
  return true;
}

function markOrderPaid(orderId, paymentIntent, swishRef) {
  const o = orders.find((x) => x.id === orderId);
  if (!o || o.paid) return;
  o.paid = true;
  if (paymentIntent) o.paymentIntent = paymentIntent; // needed for refunds (stripe)
  if (swishRef) o.swishPaymentRef = swishRef;         // needed for refunds (swish)
  if (o.status === 'pending_payment') o.status = 'new';
  ensurePrepTime(o, new Date());
  logEvent(o, 'paid');
  o.updatedAt = new Date().toISOString();
  saveJson('orders.json', orders);
  broadcast('order', publicAdminOrder(o)); // now the kitchen alarm rings
  sendReceipt(o);
  notifyStaffOrder(o); // alert the company inbox once payment is in
  console.log(`PAID   #${o.number} — ${o.total} kr (${swishRef ? 'Swish' : 'Stripe'})`);
  emit('order:paid', o);
}

function publicAdminOrder(o) {
  return { id: o.id, number: o.number, createdAt: o.createdAt, updatedAt: o.updatedAt || o.createdAt, status: o.status, paid: o.paid, refunded: !!o.refunded, canRefund: !!(o.paid && (o.paymentIntent || o.swishPaymentRef) && !o.refunded), paymentMethod: o.paymentMethod, paymentRef: o.paymentIntent || o.swishPaymentRef || '', serviceType: o.serviceType || 'pickup', guests: o.guests || 0, lang: o.lang || 'sv', customer: o.customer, note: o.note, pickup: o.pickup, lines: o.lines, total: o.total, events: o.events || [], ...priceParts(o), source: o.source || 'online', counterPaid: !!o.counterPaid };
}
function publicCustomerOrder(o) {
  return { number: o.number, status: o.status, paid: o.paid, refunded: !!o.refunded, paymentMethod: o.paymentMethod, serviceType: o.serviceType || 'pickup', guests: o.guests || 0, pickup: o.pickup, lines: o.lines, total: o.total, createdAt: o.createdAt, ...priceParts(o) };
}
// the money breakdown shown on receipts, the customer's page and the kitchen detail view
function priceParts(o) {
  const subtotal = o.subtotal != null ? o.subtotal : o.total;
  const vatBase = o.total - (o.tip || 0); // a tip carries no VAT
  return { subtotal, discount: o.discount || null, serviceFee: o.serviceFee || 0, serviceFeeLabel: o.serviceFeeLabel || '', tip: o.tip || 0,
    giftCard: o.giftCard ? { code: maskCode(o.giftCard.code), amount: o.giftCard.amount } : null, points: o.points || null,
    due: payable(o), vatRate: vatRateFor(o), vat: vatIn(vatBase, vatRateFor(o)) };
}
function maskCode(c) { const t = String(c || ''); return t.length > 4 ? '••••' + t.slice(-4) : t; }

// ---------------------------------------------------------------- receipts (email/SMS — both optional)
// Email via Resend (resend.com, RESEND_API_KEY + RECEIPT_FROM), SMS via 46elks
// (46elks.com, ELKS_API_USER + ELKS_API_PASSWORD). Without keys: silently skipped —
// Stripe's own receipt still covers online payments.
const mailer = require('./lib/mail')(process.env);
const sendMail = mailer.sendMail; // Resend or SMTP, whichever is configured; resolves false when neither is
const ELKS_USER = process.env.ELKS_API_USER || '';
const ELKS_PASS = process.env.ELKS_API_PASSWORD || '';
const SMS_ON_READY = process.env.SMS_ON_READY === '1'; // text the customer when food is ready
// VAT is included in every price; only the split differs. Sweden: food taken away is 6 % from 1 April 2026
// to 31 December 2027 (12 % before and, as the law stands, after); food served in the restaurant is 12 %.
// The dashboard can override both (settings.vat = { pickup, dinein }) if the rules change again.
function vatRateFor(o) {
  if (o && Number.isFinite(o.vatRate)) return o.vatRate; // stored on the order when it was placed
  const dinein = o && o.serviceType === 'dinein';
  const custom = settings.vat && settings.vat[dinein ? 'dinein' : 'pickup'];
  if (Number.isFinite(custom) && custom >= 0 && custom <= 30) return custom;
  if (dinein) return 12;
  const day = isoDate(o && o.createdAt ? new Date(o.createdAt) : new Date());
  return day >= '2026-04-01' && day <= '2027-12-31' ? 6 : 12;
}
// VAT contained in an amount that already includes it
function vatIn(amount, ratePercent) { return Math.round(amount * ratePercent / (100 + ratePercent)); }

function httpsJson(hostname, apiPath, headers, body) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname, path: apiPath, method: 'POST', headers }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => (res.statusCode < 400 ? resolve(d) : reject(new Error(`${hostname} ${res.statusCode}: ${d.slice(0, 200)}`))));
    });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error(hostname + ' timeout')));
    req.end(body);
  });
}

// company inbox that gets an alert on every new order/booking (like Wix's staff email)
const NOTIFY_EMAIL = process.env.NOTIFY_EMAIL || '';
const esc2 = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function notifyEmail() { return (settings.notifyEmail || NOTIFY_EMAIL || '').trim(); } // company inbox: dashboard setting, else env
function staffEmail(subject, html) {
  if (!mailer.configured || !notifyEmail()) return; // needs a mail transport + a company inbox
  sendMail({ to: notifyEmail(), subject, html });
}
function notifyStaffOrder(o) {
  const rows = o.lines.map((l) => `<tr><td style="padding:4px 0">${l.hot ? '🔥 ' : ''}${l.qty} × ${esc2(l.name)}${l.option ? ' · ' + esc2(l.option) : ''}</td><td align="right">${l.lineTotal} kr</td></tr>`).join('');
  const type = o.serviceType === 'dinein' ? `Ät här · ${o.guests} gäster · ankomst ${esc2(o.pickup.time)}` : `Avhämtning ${esc2(o.pickup.time)}`;
  staffEmail(`Ny beställning #${pad3(o.number)} — ${o.total} kr`, `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;color:#222">
    <h2 style="margin:0 0 4px">Ny beställning #${pad3(o.number)}</h2>
    <p style="margin:0 0 12px;color:#666">${type} · ${o.paid ? 'BETALD ONLINE' : 'Betalas vid avhämtning'}</p>
    <table width="100%" style="border-top:1px solid #ddd;border-bottom:1px solid #ddd;font-size:14px;margin-bottom:10px">${rows}
      <tr><td style="padding-top:6px;font-weight:bold">Summa</td><td align="right" style="padding-top:6px;font-weight:bold">${o.total} kr</td></tr></table>
    <p style="font-size:14px">${esc2(o.customer.name)} · ${esc2(o.customer.phone)}${o.note ? `<br>✎ ${esc2(o.note)}` : ''}</p>
    <p><a href="${BASE_URL}/admin" style="background:#8a0018;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block">Öppna köksskärmen</a></p></div>`);
}
function notifyStaffBooking(r) {
  staffEmail(`Ny bokning — ${r.guests} personer ${esc2(r.date)} ${esc2(r.time)}`, `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;color:#222">
    <h2 style="margin:0 0 4px">Ny bordsbokning</h2>
    <p style="font-size:15px;margin:0 0 10px">${esc2(r.name)} har bokat ett bord.</p>
    <table style="font-size:14px">
      <tr><td style="padding:2px 14px 2px 0;color:#666">Antal personer</td><td>${r.guests}</td></tr>
      <tr><td style="padding:2px 14px 2px 0;color:#666">Datum</td><td>${esc2(r.date)}</td></tr>
      <tr><td style="padding:2px 14px 2px 0;color:#666">Tid</td><td>${esc2(r.time)}</td></tr>
      <tr><td style="padding:2px 14px 2px 0;color:#666">Telefon</td><td>${esc2(r.phone)}</td></tr>
      ${r.email ? `<tr><td style="padding:2px 14px 2px 0;color:#666">E-post</td><td>${esc2(r.email)}</td></tr>` : ''}
      ${r.note ? `<tr><td style="padding:2px 14px 2px 0;color:#666">Meddelande</td><td>${esc2(r.note)}</td></tr>` : ''}</table>
    <p style="margin-top:12px"><a href="${BASE_URL}/admin" style="background:#8a0018;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block">Öppna köksskärmen</a></p></div>`);
}
// discount / fee / tip / gift card / bonus rows for the emails (nothing when the order has none)
function extraRows(o, en) {
  const pp = priceParts(o); const r = [];
  const row = (label, amount) => `<tr><td>${esc2(label)}</td><td align="right">${amount} kr</td></tr>`;
  if (pp.discount || pp.serviceFee || pp.tip) r.push(row(en ? 'Subtotal' : 'Delsumma', pp.subtotal));
  if (pp.discount) r.push(row((en ? 'Discount' : 'Rabatt') + ' — ' + ((en && pp.discount.label_en) || pp.discount.label || ''), '−' + pp.discount.amount));
  if (pp.serviceFee) r.push(row(pp.serviceFeeLabel || (en ? 'Service fee' : 'Serviceavgift'), pp.serviceFee));
  if (pp.tip) r.push(row(en ? 'Tip' : 'Dricks', pp.tip));
  if (pp.giftCard) r.push(row((en ? 'Gift card ' : 'Presentkort ') + pp.giftCard.code, '−' + pp.giftCard.amount));
  if (pp.points) r.push(row(en ? 'Bonus used' : 'Använd bonus', '−' + pp.points.value));
  if (pp.giftCard || pp.points) r.push(row(en ? 'Left to pay' : 'Kvar att betala', pp.due));
  return r.join('');
}
// the customer's printable receipt page (server/modules/receipt.js); `lang` also switches the order's language
function receiptUrl(o, lang) { return `${BASE_URL}/kvitto?id=${o.id}&token=${o.token}${lang ? '&lang=' + lang : ''}`; }
// The language of the mails to a guest (owner's rule, 21 Dec 2026): Swedish, since nearly all guests are Swedish.
// English only when the phone number is written with a country code from outside the Nordic countries. A number
// without a country code (07…) is a Swedish one. The other language is always one link away in the mail.
const NORDIC_CODES = ['46', '45', '47', '358', '354', '298', '299'];
function mailLang(o) {
  if (o.mailLang === 'en' || o.mailLang === 'sv') return o.mailLang; // the guest chose a language on the receipt page: that wins
  const raw = String((o.customer && o.customer.phone) || '').replace(/[\s()-]/g, '');
  const intl = raw.startsWith('+') ? raw.slice(1) : raw.startsWith('00') ? raw.slice(2) : null;
  if (!intl) return 'sv';
  return NORDIC_CODES.some((c) => intl.startsWith(c)) ? 'sv' : 'en';
}
// A fortune cookie in the confirmation mail (owner, 21 Dec 2026: guests like a lucky word, it costs nothing, and
// times are hard — they should feel that we care). Old proverbs, Japanese sayings and lines of our own. Kind and
// encouraging only: no promises about money, health or love that someone could take seriously.
// Drawn at random like cards from a shuffled deck, so no line comes back before all the others have been out, and
// a guest never gets one they have had before while there are new ones left.
const FORTUNES = [
  ['Något gott är på väg till dig — och det är inte bara sushin.', 'Something good is on its way to you — and not only the sushi.'],
  ['Den som delar sin sista bit får alltid en vän.', 'Whoever shares the last piece always gains a friend.'],
  ['Ett leende i dag kommer tillbaka i morgon.', 'A smile today comes back tomorrow.'],
  ['Lyckan gillar den som tar sig tid att äta gott.', 'Luck likes those who take time to eat well.'],
  ['En liten paus kan bli dagens bästa beslut.', 'A short break may be the best decision of the day.'],
  ['Snart får du ett glatt besked.', 'Good news will reach you soon.'],
  ['Det du har väntat på är närmare än du tror.', 'What you have been waiting for is closer than you think.'],
  ['God mat, gott sällskap — resten löser sig.', 'Good food, good company — the rest works itself out.'],
  ['I dag är en bra dag att ringa någon du tycker om.', 'Today is a good day to call someone you like.'],
  ['Tålamod är som ris: det blir bäst när det får ta sin tid.', 'Patience is like rice: best when it gets the time it needs.'],
  ['Din vänlighet märks mer än du tror.', 'Your kindness is noticed more than you think.'],
  ['Ett nytt äventyr börjar med lite nyfikenhet.', 'A new adventure starts with a little curiosity.'],
  ['Lycka är när sojan räcker till sista biten.', 'Happiness is when the soy sauce lasts to the final piece.'],
  ['Den här veckan har en trevlig överraskning åt dig.', 'This week has a pleasant surprise for you.'],
  ['Små steg räknas också — fortsätt.', 'Small steps count too — keep going.'],
  ['Någon tänker på dig just nu och ler.', 'Someone is thinking of you right now, and smiling.'],
  // old Swedish sayings
  ['Efter regn kommer solsken.', 'After rain comes sunshine.'],
  ['Delad glädje är dubbel glädje.', 'Shared joy is double joy.'],
  ['Den som väntar på något gott väntar aldrig för länge.', 'Whoever waits for something good never waits too long.'],
  ['Finns det hjärterum, så finns det stjärterum.', 'Where there is room in the heart, there is room at the table.'],
  ['Små smulor är också bröd.', 'Small crumbs are bread too.'],
  ['Trägen vinner.', 'Those who keep at it win in the end.'],
  ['Bättre sent än aldrig — det gäller drömmar också.', 'Better late than never — that goes for dreams too.'],
  ['Morgonstund har guld i mun. Kvällsstund har sushi.', 'The morning has gold in its mouth. The evening has sushi.'],
  ['Ingen ko på isen — du har mer tid än du tror.', 'No cow on the ice, as we say in Sweden: you have more time than you think.'],
  ['Lagom är bäst, men i dag får du gärna ta lite extra.', 'Just enough is best — but today you may take a little extra.'],
  // Japanese sayings
  ['Fall sju gånger, res dig åtta. (七転び八起き)', 'Fall seven times, stand up eight. (七転び八起き)'],
  ['Varje möte händer bara en gång — ta vara på det. (一期一会)', 'Every meeting happens only once — treasure it. (一期一会)'],
  ['Även damm blir ett berg när det samlas. (塵も積もれば山となる)', 'Even dust becomes a mountain when it gathers. (塵も積もれば山となる)'],
  ['Lyckan kommer till den som skrattar. (笑う門には福来る)', 'Good fortune comes to the home where people laugh. (笑う門には福来る)'],
  ['Efter regnet blir marken fastare. (雨降って地固まる)', 'After the rain, the ground is firmer. (雨降って地固まる)'],
  ['Tio människor, tio färger — var din egen. (十人十色)', 'Ten people, ten colours — be your own. (十人十色)'],
  // for hard times
  ['Tunga tider går över. Det du har lärt dig stannar kvar.', 'Hard times pass. What you learned from them stays.'],
  ['Du gör bättre ifrån dig än du tror.', 'You are doing better than you think.'],
  ['Det är okej att vila. Världen väntar på dig.', 'It is fine to rest. The world will wait for you.'],
  ['En dörr som stängs gör plats för en som öppnas.', 'A door that closes makes room for one that opens.'],
  ['Ditt nästa "ja" är på väg — ge inte upp.', 'Your next "yes" is on its way — do not give up.'],
  ['Den som orkar lite varje dag kommer långt.', 'A little every day takes you far.'],
  ['Du behöver inte bära allt själv i dag.', 'You do not have to carry everything alone today.'],
  ['Även den längsta vintern slutar med vår.', 'Even the longest winter ends in spring.'],
  ['Det du gör spelar roll för någon, också när ingen säger det.', 'What you do matters to someone, even when nobody says so.'],
  ['I dag har du förtjänat något gott. Varsågod.', 'Today you have earned something good. Here you are.'],
  ['Ta en bit i taget. Det gäller både sushi och livet.', 'One piece at a time. That goes for sushi and for life.'],
  ['Mätt mage, lättare hjärta.', 'A full stomach, a lighter heart.'],
  ['Modet växer av att användas.', 'Courage grows when it is used.'],
  ['Någon är glad att du finns — vi också.', 'Someone is glad you exist — so are we.'],
  ['Var lika snäll mot dig själv som du är mot andra.', 'Be as kind to yourself as you are to others.'],
  ['Det bästa samtalet i veckan har du kvar.', 'The best conversation of your week is still ahead.'],
  ['Hos oss är du alltid välkommen, hur dagen än har varit.', 'With us you are always welcome, whatever the day has been like.'],
  ['Det ordnar sig. Det brukar göra det.', 'It will work out. It usually does.'],
];
// Lines for a season or one day of the year. from/to are month-day, both included; a range may pass New Year.
// On a special day the guest gets that day's line; in a season, about six times in ten a line of the season.
const FORTUNE_SEASONS = [
  // jul and nyår (owner, 21 Dec 2026): not only a greeting — something to take along
  { from: '12-01', to: '12-26', lines: [ // jul
    ['Julen frågar inte vad du har hunnit med i år. Den ber dig bara sätta dig ner en stund.', 'Christmas does not ask what you got done this year. It only asks you to sit down for a while.'],
    ['Det viktigaste på julbordet är vilka som sitter runt det.', 'The most important thing on the Christmas table is who sits around it.'],
    ['Ljusen i fönstret är till för dem som går förbi. Tänd ett för någon i år.', 'The candles in the window are for those who walk past. Light one for somebody this year.'],
    ['Året var tungt för många. Att du tog dig igenom det är värt att fira.', 'This year was heavy for many. That you made it through is worth celebrating.'],
    ['En julklapp behöver inte kosta något: ring, skriv, eller säg det du menar.', 'A Christmas present need not cost anything: call, write, or say what you mean.'],
    ['Snart vänder mörkret, och sedan blir varje dag lite ljusare. Så är det med svåra tider också.', 'Soon the darkness turns, and then every day gets a little lighter. Hard times work the same way.'],
    ['Ingen ska behöva känna sig ensam i jul. Hos oss finns alltid en plats.', 'Nobody should have to feel alone this Christmas. With us there is always a seat.']] },
  { from: '12-27', to: '01-06', lines: [ // nyår
    ['Du behöver inte bli en ny människa i år. Den du är räcker långt.', 'You do not have to become a new person this year. The one you are goes a long way.'],
    ['Ta med dig det som gjorde dig glad i år. Lämna resten.', 'Take with you what made you happy this year. Leave the rest.'],
    ['Ett år är 365 chanser att börja om. Du behöver bara en.', 'A year is 365 chances to start again. You only need one.'],
    ['Lova mindre, gör lite varje dag. Det är så ett år blir bra.', 'Promise less, do a little every day. That is how a year turns out well.'],
    ['Tacka året som gick för det du lärde dig — också det som var svårt.', 'Thank the past year for what it taught you — the hard parts too.'],
    ['Det bästa kapitlet är inte skrivet än.', 'The best chapter is not written yet.']] },
  { from: '01-07', to: '03-19', lines: [ // vinter
    ['Dagarna blir längre nu, en minut i taget.', 'The days are getting longer now, one minute at a time.'],
    ['Även januari tar slut. Vi lovar.', 'Even January ends. We promise.'],
    ['Det som fryser i dag tinar till våren.', 'What is frozen today thaws by spring.']] },
  { from: '03-20', to: '05-31', lines: [ // vår
    ['Våren kommer alltid, även när den dröjer.', 'Spring always comes, even when it takes its time.'],
    ['Ljuset är tillbaka — och du med det.', 'The light is back — and so are you.'],
    ['Allt som blommar behövde först en vinter.', 'Everything that blooms needed a winter first.'],
    ['Årets första lunch i solen smakar bäst.', 'The first lunch in the sun tastes best of all.']] },
  { from: '06-15', to: '06-27', lines: [ // midsommar
    ['Glad midsommar! Sju sorters blommor under kudden — och sushi innan dess.', 'Happy Midsummer! Seven kinds of flowers under your pillow — and sushi before that.'],
    ['Årets ljusaste natt är din.', 'The brightest night of the year is yours.'],
    ['Må jordgubbarna vara söta och regnet hålla sig borta.', 'May the strawberries be sweet and the rain stay away.'],
    ['I år dansar små grodorna för dig.', 'This year the little frogs dance for you.']] },
  { from: '06-28', to: '08-31', lines: [ // sommar, semester
    ['Semester är när klockan slutar bestämma.', 'Holiday is when the clock stops deciding.'],
    ['Sommaren är kort — ät ute när du kan.', 'Summer is short — eat outside when you can.'],
    ['Ett dopp, en glass, en sushi. Mer behövs inte.', 'A swim, an ice cream, a sushi. Nothing more is needed.'],
    ['Må hängmattan vara ledig och telefonen tyst.', 'May the hammock be free and the phone silent.'],
    ['Ljusa kvällar är till för långa samtal.', 'Light evenings are made for long talks.']] },
  { from: '09-01', to: '10-31', lines: [ // höst
    ['Hösten är naturens sätt att säga: ta det lugnt.', "Autumn is nature's way of saying: take it easy."],
    ['Tänd ett ljus. Mysigt räknas som en plan.', 'Light a candle. Cosy counts as a plan.'],
    ['Ny termin, nya chanser.', 'New term, new chances.'],
    ['Löven faller. Du står kvar.', 'The leaves fall. You stand firm.']] },
  { from: '11-01', to: '11-30', lines: [ // november
    ['November är mörk, så vi lyser lite extra för dig.', 'November is dark, so we shine a little extra for you.'],
    ['Det är i mörkret man ser ljusen bäst.', 'It is in the dark that the lights show best.'],
    ['Varm soppa, varmt hjärta.', 'Warm soup, warm heart.']] },
];
const FORTUNE_DAYS = {
  '01-01': [['Första dagen på året. Inget är för sent, och inget behöver bli klart i dag.', 'The first day of the year. Nothing is too late, and nothing has to be finished today.']],
  '02-14': [['Glad alla hjärtans dag! Kärlek är att dela sin sista bit.', "Happy Valentine's Day! Love is sharing your last piece."]],
  '04-30': [['Glad Valborg! Nu sjunger vi in våren.', 'Happy Walpurgis! Now we sing spring in.']],
  '06-06': [['Glad nationaldag! I dag firar vi allt som är bra här.', 'Happy National Day! Today we celebrate what is good here.']],
  '06-18': [['I dag är det internationella sushidagen — du firar helt rätt.', 'Today is International Sushi Day — you are celebrating it exactly right.']],
  '10-04': [['Kanelbullens dag! Sushi först, bulle sen.', 'Cinnamon Bun Day! Sushi first, bun after.']],
  '12-13': [['Lucia bär ljuset in när natten är som längst. Var det ljuset för någon i dag.', 'Lucia carries the light in when the night is longest. Be that light for someone today.']],
  '12-31': [['I kväll räknar vi inte vad som blev gjort, utan vilka vi fick göra det med.', 'Tonight we do not count what got done, but who we got to do it with.']],
};
function seasonalFortunes(md) {
  const inRange = (x) => (x.from <= x.to ? md >= x.from && md <= x.to : md >= x.from || md <= x.to);
  return { day: FORTUNE_DAYS[md] || [], season: FORTUNE_SEASONS.filter(inRange).flatMap((x) => x.lines) };
}
function drawFortune(o) {
  const tel = (x) => String((x && x.customer && x.customer.phone) || '').replace(/\D/g, '').slice(-9);
  const mine = tel(o);
  const had = new Set(mine ? orders.filter((x) => x !== o && x.fortune && x.fortune.sv && tel(x) === mine).map((x) => x.fortune.sv) : []);
  const any = (list) => { const fresh = list.filter((l) => !had.has(l[0])); return fresh.length ? fresh[crypto.randomInt(fresh.length)] : null; };
  // the day the food is eaten decides the season; without one, today in Sweden
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(o.pickup && o.pickup.date)) ? o.pickup.date : new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
  const s = seasonalFortunes(iso.slice(5));
  const special = any(s.day) || (crypto.randomInt(10) < 6 ? any(s.season) : null);
  if (special) return special;
  // otherwise the next card of the shuffled deck that this guest has not had
  const ok = (i) => Number.isInteger(i) && !!FORTUNES[i];
  const st = loadJson('fortunes.json', { deck: [] });
  let deck = (Array.isArray(st.deck) ? st.deck : []).filter(ok);
  if (!deck.length) { // a new round: every line once, in a fresh random order
    deck = FORTUNES.map((_, i) => i);
    for (let i = deck.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  }
  let k = deck.findIndex((i) => !had.has(FORTUNES[i][0])); if (k < 0) k = 0;
  const pick = deck.splice(k, 1)[0];
  saveJson('fortunes.json', { deck });
  return FORTUNES[pick];
}
// the order keeps its own line (both languages), so it stays the same in every later mail whatever is added here
function fortuneFor(o, en) {
  if (Number.isInteger(o.fortune) && FORTUNES[o.fortune]) o.fortune = { sv: FORTUNES[o.fortune][0], en: FORTUNES[o.fortune][1] };
  if (!(o.fortune && o.fortune.sv)) { const l = drawFortune(o); o.fortune = { sv: l[0], en: l[1] }; }
  return en ? (o.fortune.en || o.fortune.sv) : o.fortune.sv;
}
function receiptHtml(o) {
  // The order confirmation. A quiet letter: off-white paper, one column, thin lines, small spaced labels, the
  // restaurant's red only as an accent; a warm greeting and a thank-you, in the guest's language. Tables and inline
  // styles only, so every mail program shows it the same.
  const en = mailLang(o) === 'en';
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pp = priceParts(o), vat = pp.vat;
  const F = "font-family:'Helvetica Neue',Helvetica,Arial,sans-serif";
  const INK = '#2b2925', DIM = '#8c867b', LINE = '#e6e1d6', RED = '#8a0018';
  const label = (t) => `<div style="${F};font-size:10px;letter-spacing:2px;text-transform:uppercase;color:${DIM};padding-bottom:5px">${t}</div>`;
  const first = esc(String(o.customer.name || '').trim().split(/\s+/)[0] || '');
  const dinein = o.serviceType === 'dinein';
  const paidOk = o.paid && !o.refunded && o.status !== 'cancelled';
  const rows = o.lines.map((l) => `<tr>
      <td style="${F};font-size:15px;color:${INK};padding:11px 0;border-bottom:1px solid ${LINE}"><span style="color:${DIM}">${l.qty} ×</span>&nbsp; ${esc(l.name)}${l.option ? `<br><span style="font-size:12px;color:${DIM}">${esc(l.option)}</span>` : ''}</td>
      <td align="right" valign="top" style="${F};font-size:15px;color:${INK};padding:11px 0;border-bottom:1px solid ${LINE};white-space:nowrap">${l.lineTotal} kr</td></tr>`).join('');
  const extras = extraRows(o, en).replace(/<td>/g, `<td style="${F};font-size:13px;color:${DIM};padding:3px 0">`).replace(/<td align="right">/g, `<td align="right" style="${F};font-size:13px;color:${DIM};padding:3px 0">`);
  return `<div style="background:#f6f3ec;padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid ${LINE}"><tr><td style="padding:40px 34px 34px">
    <div style="text-align:center"><img src="${BASE_URL}/assets/img/site/logo-192.png" alt="Ichiban Sushi" width="56" height="56" style="display:inline-block;border:0"></div>
    <div style="${F};text-align:center;font-size:11px;letter-spacing:4px;color:${DIM};padding:14px 0 30px">ICHIBAN SUSHI &nbsp;·&nbsp; 一番</div>

    <div style="${F};font-size:25px;line-height:33px;font-weight:300;color:${INK}">${en ? 'Thank you for your order' : 'Tack för din beställning'}${first ? ', ' + first : ''} 🍣</div>
    <div style="${F};font-size:15px;line-height:24px;color:#5d584f;padding:12px 0 28px">${dinein
      ? (en ? 'Your table is reserved, and the food is served shortly after you arrive. We look forward to seeing you.' : 'Ert bord är reserverat, och maten serveras strax efter att ni kommit. Vi ser fram emot att ses.')
      : (en ? 'We have your order and will prepare it with care, fresh for the time you chose.' : 'Vi har tagit emot din beställning och lagar den med omsorg, färsk till den tid du valt.')}</div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${INK};border-bottom:1px solid ${LINE}"><tr>
      <td valign="top" style="padding:16px 0;width:34%">${label(en ? 'Order' : 'Beställning')}<div style="${F};font-size:20px;color:${INK}">#${pad3(o.number)}</div></td>
      <td valign="top" style="padding:16px 0;width:33%">${label(dinein ? (en ? `Table for ${o.guests}` : `Bord för ${o.guests}`) : (en ? 'Pickup' : 'Avhämtning'))}<div style="${F};font-size:20px;color:${INK}">${en ? 'at' : 'kl'} ${esc(o.pickup.time)}</div><div style="${F};font-size:12px;color:${DIM};padding-top:2px">${esc(o.pickup.date)}</div></td>
      <td valign="top" style="padding:16px 0;width:33%">${label(en ? 'Where' : 'Var')}<div style="${F};font-size:14px;line-height:20px;color:${INK}">Södra Vägen 91<br>Göteborg</div></td>
    </tr></table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px">${rows}</table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">
      ${extras}
      <tr><td style="${F};font-size:13px;color:${DIM};padding:3px 0">${en ? `VAT (${vatRateFor(o)}%) included` : `Varav moms (${vatRateFor(o)} %)`}</td><td align="right" style="${F};font-size:13px;color:${DIM};padding:3px 0">${vat} kr</td></tr>
      <tr><td style="${F};font-size:18px;color:${INK};padding-top:12px">${en ? 'Total' : 'Summa'}</td><td align="right" style="${F};font-size:18px;color:${INK};padding-top:12px">${o.total} kr</td></tr>
      <tr><td colspan="2" style="${F};font-size:12px;color:${DIM};padding-top:4px">${o.paid ? (en ? 'Paid online. Thank you!' : 'Betald online. Tack!') : (en ? 'Payment at pickup (card/Swish).' : 'Betalas vid avhämtning (kort/Swish).')}</td></tr>
    </table>

    <!-- the receipt is what many guests open this mail for -->
    <div style="text-align:center;padding:30px 0 8px">${paidOk
      ? `<a href="${receiptUrl(o, mailLang(o))}" style="${F};display:inline-block;border:1px solid ${INK};color:${INK};text-decoration:none;font-size:13px;letter-spacing:1.5px;padding:13px 30px">${en ? 'Receipt (PDF) →' : 'Kvitto (PDF) →'}</a>`
      : `<span style="${F};font-size:13px;color:${DIM}">${en ? `Not paid yet: the <a href="${receiptUrl(o, mailLang(o))}" style="color:${RED}">receipt</a> is available once the order is paid.` : `Inte betald ännu: <a href="${receiptUrl(o, mailLang(o))}" style="color:${RED}">kvittot</a> finns när beställningen är betald.`}</span>`}
      <div style="${F};font-size:13px;padding-top:14px"><a href="${BASE_URL}/order?id=${o.id}&token=${o.token}" style="color:${RED};text-decoration:none">${en ? 'Follow your order live →' : 'Följ din beställning live →'}</a></div>
    </div>

    <div style="background:#f6f3ec;margin-top:26px;padding:20px 22px;text-align:center">
      <div style="${F};font-size:10px;letter-spacing:2px;text-transform:uppercase;color:${DIM};padding-bottom:8px">${en ? 'Your fortune cookie' : 'Din lyckokaka'} 🥠</div>
      <div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:16px;line-height:25px;color:${INK}">”${esc(fortuneFor(o, en))}”</div>
    </div>

    <div style="border-top:1px solid ${LINE};margin-top:26px;padding-top:24px;text-align:center">
      <div style="${F};font-size:16px;line-height:25px;color:${INK}">${en ? 'Made with care, every piece.<br>See you soon! ❤️' : 'Gjord med omsorg, varje bit.<br>Varmt välkommen — vi ses snart! ❤️'}</div>
      <div style="${F};font-size:12px;letter-spacing:2px;color:${DIM};padding-top:8px">ありがとうございます 🙏</div>
    </div>
  </td></tr></table>
  <div style="${F};max-width:520px;margin:0 auto;text-align:center;font-size:12px;line-height:19px;color:${DIM};padding:18px 10px 0">
    ${en ? 'Questions about your order? Reply to this email or call 031-83 17 86.' : 'Frågor om din beställning? Svara på det här mejlet eller ring 031-83 17 86.'}<br>
    Ichiban Sushi · Södra Vägen 91, 412 63 Göteborg<br>
    ${en ? `Föredrar du svenska? <a href="${receiptUrl(o, 'sv')}" style="color:${DIM}">Visa på svenska</a>` : `Prefer English? <a href="${receiptUrl(o, 'en')}" style="color:${DIM}">View this in English</a>`}
  </div></div>`;
}

function sendReceipt(o) {
  if (mailer.configured && o.customer.email) {
    const en = mailLang(o) === 'en';
    sendMail({ to: o.customer.email,
      subject: en ? `Order confirmation #${pad3(o.number)} — Ichiban Sushi` : `Orderbekräftelse #${pad3(o.number)} — Ichiban Sushi`,
      html: receiptHtml(o) }).then((ok) => { if (ok) { o.confirmationSentAt = new Date().toISOString(); saveJson('orders.json', orders); } });
  }
}

function sendSms(to, text) {
  if (!ELKS_USER || !ELKS_PASS) return;
  const msisdn = to.replace(/[^\d+]/g, '').replace(/^0/, '+46');
  const body = new URLSearchParams({ from: 'Ichiban', to: msisdn, message: text }).toString();
  const api = new URL(process.env.ELKS_SMS_URL || 'https://api.46elks.com/a1/sms'); // ELKS_SMS_URL: only for the tests
  const req = (api.protocol === 'http:' ? http : https).request({ hostname: api.hostname, port: api.port || undefined, path: api.pathname, method: 'POST', headers: {
    Authorization: 'Basic ' + Buffer.from(ELKS_USER + ':' + ELKS_PASS).toString('base64'),
    'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
    let d = ''; res.on('data', (c) => (d += c));
    res.on('end', () => (res.statusCode < 300 ? console.log('SMS sent to ' + msisdn) : console.error(`sms failed: ${res.statusCode} ${d.slice(0, 200)}`)));
  });
  req.on('error', (e) => console.error('sms failed:', e.message));
  req.setTimeout(10000, () => req.destroy(new Error('sms timeout')));
  req.end(body);
}

// how many guests are already seated in the window overlapping [startMin, startMin+duration)
function bookedGuestsAt(date, startMin) {
  let sum = 0;
  for (const r of reservations) {
    if (r.date !== date || r.status === 'cancelled') continue;
    const [h, m] = r.time.split(':').map(Number);
    const rStart = h * 60 + m;
    if (rStart < startMin + BOOKING_DURATION_MIN && startMin < rStart + BOOKING_DURATION_MIN) sum += r.guests;
  }
  return sum;
}

// Wix-style availability: every 15-min slot for a date, marked available or not
function bookingSlots(dateStr, guests) {
  const d = new Date(dateStr + 'T12:00');
  if (isNaN(d)) return null;
  if (closureFor(dateStr) || closedDay(d.getDay())) return []; // closed: nothing bookable
  const [open, close] = openHours(d.getDay());
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const earliest = isToday ? now.getHours() * 60 + now.getMinutes() + MIN_LEAD_MIN : 0;
  const out = [];
  for (let m = open; m <= close - 45; m += SLOT_STEP_MIN) {
    const past = m < earliest;
    const full = bookedGuestsAt(dateStr, m) + guests > MAX_CONCURRENT_GUESTS;
    out.push({ time: fmt2(Math.floor(m / 60)) + ':' + fmt2(m % 60), available: !past && !full });
  }
  return out;
}

function createReservation(body) {
  const name = sanitizeStr(body.name, 80);
  const phone = sanitizeStr(body.phone, 30).replace(/[^\d+\s()-]/g, '');
  const email = sanitizeStr(body.email, 120);
  const guests = Math.max(1, Math.min(20, parseInt(body.guests, 10) || 0));
  const date = sanitizeStr(body.date, 10);
  const time = sanitizeStr(body.time, 5);
  const note = sanitizeStr(body.note, 300);
  if (name.length < 2) throw new Error('Ange ditt namn.');
  if (phone.replace(/\D/g, '').length < 7) throw new Error('Ange ett giltigt telefonnummer.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error('Ogiltigt datum eller tid.');
  const d = new Date(date + 'T' + time);
  if (isNaN(d) || d < new Date()) throw new Error('Tiden har redan passerat.');
  if (closureFor(date) || closedDay(d.getDay())) throw new Error('Vi håller stängt den dagen.');
  const [open, close] = openHours(d.getDay());
  const [th, tm] = time.split(':').map(Number);
  const mins = th * 60 + tm;
  if (mins < open || mins > close - 45) throw new Error('Utanför våra öppettider.');
  if (bookedGuestsAt(date, mins) + guests > MAX_CONCURRENT_GUESTS) {
    throw new Error('Tiden är tyvärr fullbokad — välj en annan tid.');
  }

  const r = {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(12).toString('hex'), // lets the guest follow their booking status
    createdAt: new Date().toISOString(),
    status: 'new', // new -> confirmed | cancelled
    lang: body.lang === 'en' ? 'en' : 'sv',
    name, phone, email, guests, date, time, note,
  };
  reservations.push(r);
  saveJson('reservations.json', reservations);
  broadcast('reservation', r);
  notifyStaffBooking(r); // alert the company inbox
  console.log(`RESERVATION ${name} ${guests}p @ ${date} ${time}`);
  emit('reservation:created', r);
  return r;
}

// notify the guest when the restaurant confirms or declines
function notifyReservation(r) {
  const en = r.lang === 'en';
  const confirmed = r.status === 'confirmed';
  const smsText = confirmed
    ? (en ? `Ichiban Sushi: your table for ${r.guests} on ${r.date} at ${r.time} is confirmed. Welcome!`
          : `Ichiban Sushi: ert bord för ${r.guests} pers ${r.date} kl ${r.time} är bekräftat. Välkomna!`)
    : (en ? `Ichiban Sushi: we could not confirm your booking ${r.date} ${r.time}. Please call 031-83 17 86.`
          : `Ichiban Sushi: vi kunde tyvärr inte bekräfta er bokning ${r.date} kl ${r.time}. Ring oss gärna på 031-83 17 86.`);
  sendSms(r.phone, smsText);
  if (mailer.configured && r.email) {
    const subject = confirmed
      ? (en ? 'Table confirmed — Ichiban Sushi' : 'Bordsbokning bekräftad — Ichiban Sushi')
      : (en ? 'About your booking — Ichiban Sushi' : 'Om din bokning — Ichiban Sushi');
    sendMail({ to: r.email, subject, html: `<div style="font-family:Georgia,serif;max-width:480px;margin:0 auto;color:#26211a">
        <div style="text-align:center;padding:6px 0 14px"><img src="${BASE_URL}/assets/img/site/logo-192.png" alt="Ichiban Sushi" width="84" height="84" style="display:inline-block"></div>
        <div style="background:#8a0018;color:#fff;border-radius:10px;padding:18px 22px">
          <div style="font-size:22px;font-weight:bold">Ichiban Sushi</div>
          <div style="opacity:.85;font-size:13px">Södra Vägen 91, 412 63 Göteborg · 031-83 17 86</div>
        </div>
        <div style="padding:20px 6px"><p style="font-size:16px">${smsText.replace('Ichiban Sushi: ', '')}</p></div>
      </div>` });
  }
}

// ---------------------------------------------------------------- static files
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};
const htmlFilters = []; // modules may rewrite public HTML on the way out (SEO tags, shared navigation, ...)
function serveStatic(res, baseDir, urlPath, fallback) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  if (!path.extname(p)) p += '.html';
  const file = path.normalize(path.join(baseDir, p));
  if (!file.startsWith(baseDir)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) {
      if (fallback) return serveStatic(res, baseDir, fallback, null);
      // a dish photo's small copy (assets/img/menu/s/, for lists) that has not been made yet: the full photo instead
      if (/^\/assets\/img\/menu\/s\/[\w.-]+$/.test(p)) return serveStatic(res, baseDir, p.replace('/menu/s/', '/menu/'), null);
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<!doctype html><meta charset="utf-8"><title>404</title><p style="font-family:sans-serif;padding:3em">Sidan finns inte. <a href="/">Till startsidan</a>');
    }
    const ext = path.extname(file);
    if (ext === '.html' && htmlFilters.length) {
      let html = data.toString('utf8');
      for (const f of htmlFilters) { try { html = f(html, p) || html; } catch (e) { console.error('html filter:', e.message); } }
      data = Buffer.from(html, 'utf8');
    }
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    if (/\/assets\//.test(p) || ext === '.woff2') headers['Cache-Control'] = 'public, max-age=604800';
    else headers['Cache-Control'] = 'no-cache';
    // public pictures may be read by pages elsewhere (used to copy dish photos into Google's menu editor)
    if (/^\/assets\/img\//.test(p)) headers['Access-Control-Allow-Origin'] = '*';
    res.writeHead(200, headers);
    res.end(data);
  });
}

// ---------------------------------------------------------------- feature modules
// Every file in server/modules exports init(ctx) -> { route?(req, res, url, pathname) -> true when it answered }.
// Modules own their data files and routes; the core above stays the ordering/booking engine.
const ctx = {
  fs, path, crypto, http, https, env: process.env, ROOT, DATA_DIR, PUBLIC_DIR, ADMIN_DIR, BASE_URL,
  loadJson, saveJson, sendJson, readBody, readJsonBody, sanitizeStr, parseCookies, isAdmin, adminSession, isAppClient, rateLimited, loginLocked, loginFailed, RATE_MAX, clientIp, hmac, timingEqual,
  pad3, fmt2, isoDate, esc: esc2, logEvent, broadcast, on, emit, services, htmlFilters, serveStatic, MIME,
  sendMail, mailer, notifyEmail, sendSms, smsConfigured: Boolean(ELKS_USER && ELKS_PASS), stripeRequest, returnOrigin,
  ONLINE_PAYMENT, SWISH_ENABLED, vatRateFor, vatIn, MIN_LEAD_MIN, SLOT_STEP_MIN, PICKUP_STEP_MIN,
  get orders() { return orders; }, get reservations() { return reservations; }, get settings() { return settings; }, get closures() { return closures; },
  saveOrders() { saveJson('orders.json', orders); }, saveReservations() { saveJson('reservations.json', reservations); }, saveSettings() { saveJson('settings.json', settings); },
  get MENU() { return MENU; }, ITEM_INDEX, ov, publicMenu, publicAdminOrder, publicCustomerOrder, nextOrderNumber, markOrderPaid, cancelLinkedReservation,
  openHours, orderHours, closedDay, closureFor, pickupSlots, bookingSlots, buildLines, payable, priceParts, HOURS, ORDER_HOURS, receiptHtml, receiptUrl,
  createCheckoutSession, reconcileOrder,
};
const modules = [];
const MODULE_DIR = path.join(__dirname, 'modules');
if (fs.existsSync(MODULE_DIR)) {
  for (const f of fs.readdirSync(MODULE_DIR).filter((x) => x.endsWith('.js')).sort()) {
    const m = require(path.join(MODULE_DIR, f))(ctx);
    if (m) modules.push(m);
  }
}

// ---------------------------------------------------------------- router
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  try {
    // every dashboard request is checked against the logged-in person's role before anything else answers it
    if (p.startsWith('/api/admin/') && p !== '/api/admin/login' && p !== '/api/admin/logout') {
      const who = adminSession(req);
      if (!who) return sendJson(res, 401, { error: 'unauthorized' });
      if (p === '/api/admin/me' && req.method === 'GET') return sendJson(res, 200, { role: who.role, roleLabel: ROLE_LABEL[who.role], name: who.name, tabs: ROLE_TABS[who.role], mustChange: who.mustChange, ownCode: who.sid !== 'pin' });
      // choose your own code: the only thing a person with a starting code can do until they have done it
      if (p === '/api/admin/change-code' && req.method === 'POST') {
        if (who.sid === 'pin') return sendJson(res, 400, { error: 'Ägarens huvudkod ändras i serverns inställningar (ADMIN_PIN).' });
        if (rateLimited(req, 10, 'code')) return sendJson(res, 429, { error: 'För många försök — vänta en stund.' });
        const body = await readJsonBody(req);
        try {
          const ver = services.staffAuth.setOwnCode(who.sid, body.code, [ADMIN_PIN]);
          const cookie = adminCookie(who.role, who.sid, ver);
          res.setHeader('Set-Cookie', cookie); // the old session ended with the old code; this is the new one
          console.log(`CODE changed by ${who.name}`);
          return sendJson(res, 200, { ok: true, ...(isAppClient(req) ? { session: cookie.split(';')[0] } : {}) });
        } catch (e) { return sendJson(res, 400, { error: e.message }); }
      }
      if (who.mustChange) return sendJson(res, 403, { error: 'Välj din egen kod först.', mustChange: true });
      if (!roleAllows(who.role, req.method, p)) return sendJson(res, 403, { error: `Din roll (${ROLE_LABEL[who.role]}) har inte behörighet för det här.` });
    }
    for (const m of modules) if (m.route && await m.route(req, res, url, p)) return;

    // ---------- public API
    if (p === '/api/menu' && req.method === 'GET') return sendJson(res, 200, publicMenu());
    if (p === '/api/config' && req.method === 'GET') {
      return sendJson(res, 200, {
        onlinePayment: ONLINE_PAYMENT,
        swish: SWISH_ENABLED,
        currency: 'SEK',
        reviewUrl: REVIEW_URL || (GOOGLE_PLACE_ID ? `https://search.google.com/local/writereview?placeid=` : null),
        closures: upcomingClosures().map(publicClosure), // current + future closed periods, for the site's notice
        orderingPaused: !!settings.orderingPaused, pauseMessage: settings.pauseMessage || '', pauseMessage_en: settings.pauseMessage_en || '',
        payAtRestaurant: payAtRestaurantAllowed(),
        hours: { open: [0, 1, 2, 3, 4, 5, 6].map((d) => (closedDay(d) ? null : openHours(d))), order: [0, 1, 2, 3, 4, 5, 6].map((d) => (closedDay(d) ? null : orderHours(d))) }, // index 0 = Sunday, minutes from midnight, null = closed that weekday
        extras: services.pricing ? services.pricing.publicConfig(req) : null,
      });
    }

    if (p === '/api/booking-slots' && req.method === 'GET') {
      const date = sanitizeStr(url.searchParams.get('date'), 10);
      const guests = Math.max(1, Math.min(20, parseInt(url.searchParams.get('guests'), 10) || 2));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return sendJson(res, 400, { error: 'bad date' });
      const slots = bookingSlots(date, guests);
      if (!slots) return sendJson(res, 400, { error: 'bad date' });
      // the admin's one switch pauses online orders and table bookings alike
      if (settings.orderingPaused) return sendJson(res, 200, { date, guests, slots: [], closed: false, paused: true, message: settings.pauseMessage || '', message_en: settings.pauseMessage_en || '' });
      return sendJson(res, 200, { date, guests, slots, closed: Boolean(closureFor(date)) });
    }
    // The phone apps report an error they caught themselves (what went wrong, which build), so a crash on a guest's
    // phone can be read here instead of from the phone. No personal data: only the error text and the app's version.
    if (p === '/api/app-error' && req.method === 'POST') {
      if (rateLimited(req, 6, 'app-error')) return sendJson(res, 429, { error: 'too many' });
      const b = await readJsonBody(req).catch(() => ({}));
      const line = JSON.stringify({ at: new Date().toISOString(), app: sanitizeStr(b.app, 40), build: sanitizeStr(b.build, 20), platform: sanitizeStr(b.platform, 40),
        where: sanitizeStr(b.where, 60), message: sanitizeStr(b.message, 600), stack: sanitizeStr(b.stack, 3000), ua: sanitizeStr(req.headers['user-agent'], 120) }) + '\n';
      const file = path.join(DATA_DIR, 'app-errors.log');
      try { if (!fs.existsSync(file) || fs.statSync(file).size < 1024 * 1024) fs.appendFileSync(file, line); } catch {}
      console.log('APP-ERROR', line.slice(0, 400).trim());
      return sendJson(res, 200, { ok: true });
    }
    // The Christmas gift (the 2027 calendars on /kalender): how many times they have been downloaded. The page tells us
    // on each click; only a count per file is kept, nothing about who.
    if (p === '/api/kalender/downloads' && (req.method === 'GET' || req.method === 'POST')) {
      const d = loadJson('kalender-downloads.json', { total: 0, files: {} });
      if (req.method === 'POST') {
        if (rateLimited(req, 12, 'kalender')) return sendJson(res, 200, { total: d.total });
        const b = await readJsonBody(req).catch(() => ({}));
        const file = String(b.file || '').replace(/[?#].*$/, '').split('/').pop();
        if (!/^ichiban-kalender-2027-[a-z-]+\.pdf$/.test(file)) return sendJson(res, 400, { error: 'unknown file' });
        d.total = (d.total || 0) + 1; d.files = d.files || {}; d.files[file] = (d.files[file] || 0) + 1;
        saveJson('kalender-downloads.json', d);
      }
      return sendJson(res, 200, { total: d.total || 0 });
    }
    if (p === '/api/pickup-slots' && req.method === 'GET') return sendJson(res, 200, { days: pickupSlots(), minLeadMin: MIN_LEAD_MIN });

    // public order board for the in-restaurant TV — numbers only, no personal data, no login
    if (p === '/api/display' && req.method === 'GET') return sendJson(res, 200, displayBoard());
    if (p === '/api/display/stream' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      res.write('event: refresh\ndata: {}\n\n');
      displayClients.add(res);
      req.on('close', () => displayClients.delete(res));
      return;
    }

    // The morning check's own order (scripts/healthcheck.sh). It goes the way a guest's order goes — dishes, prices,
    // pickup time, the order record, Stripe's payment page — and is taken away again before this request answers:
    // no order number is used up, the kitchen never hears of it, nothing is mailed. Only the server's own check can
    // call it (a key derived from SECRET); to everybody else the address does not exist.
    if (p === '/api/health/order-test' && req.method === 'POST') {
      const key = crypto.createHmac('sha256', SECRET).update('morning-check').digest('hex');
      const got = String(req.headers['x-health-check'] || '');
      if (got.length !== key.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key))) return sendJson(res, 404, { error: 'Not found' });
      if (settings.orderingPaused) return sendJson(res, 200, { ok: false, skipped: 'online ordering is paused' });
      // without card payment an order goes straight to the kitchen: never make a test order then
      if (!ONLINE_PAYMENT) return sendJson(res, 200, { ok: false, skipped: 'card payment is off' });
      const day = pickupSlots()[0];
      if (!day) return sendJson(res, 200, { ok: false, skipped: 'no pickup time today or tomorrow (closed)' });
      const dish = Object.values(ITEM_INDEX).filter((it) => { const o = ov(String(it.id)); return !o.hidden && !o.soldOut && (o.price != null ? o.price : it.price) >= 3; })
        .sort((a, b) => a.price - b.price)[0];
      if (!dish) return sendJson(res, 200, { ok: false, error: 'no dish on the menu can be ordered' });
      const counterBefore = loadJson('order-counter.json', {});
      let order = null; const out = { ok: false, dish: dish.name, pickup: `${day.date} ${day.slots[0]}` };
      try {
        order = createOrder({ name: 'Morgonkoll (test)', phone: '031831786', email: 'morgonkoll@ichiban.biz', note: 'TEST - automatic morning check, not a real order',
          pickupDate: day.date, pickupTime: day.slots[0], items: [{ id: dish.id, qty: 1 }], serviceType: 'pickup', paymentMethod: 'online', lang: 'sv' }, { headers: {}, socket: req.socket });
        out.total = order.total;
        if (order.status !== 'pending_payment') throw new Error('the order did not wait for payment (status ' + order.status + ')');
        const session = await createCheckoutSession(order, BASE_URL);
        if (!/^https:\/\//.test(session.url || '')) throw new Error('Stripe gave no payment page');
        out.ok = true;
        try { await stripeRequest('POST', `/v1/checkout/sessions/${session.id}/expire`, {}); } catch (e) { out.note = 'the test payment page was left to expire by itself: ' + e.message; }
      } catch (e) { out.error = e.message; }
      if (order) { // take it away again, whatever happened
        const i = orders.indexOf(order); if (i >= 0) orders.splice(i, 1);
        saveJson('orders.json', orders);
        saveJson('order-counter.json', counterBefore);
      }
      console.log('HEALTH order test: ' + (out.ok ? 'ok' : 'FAILED ' + (out.error || '')));
      return sendJson(res, 200, out);
    }
    if (p === '/api/orders' && req.method === 'POST') {
      if (rateLimited(req, RATE_MAX)) return sendJson(res, 429, { error: 'För många försök — vänta en stund.' });
      if (settings.orderingPaused) return sendJson(res, 503, { error: settings.pauseMessage || 'Vi tar tyvärr inte emot beställningar just nu — ring oss på 031-83 17 86.' });
      const body = await readJsonBody(req);
      if (blockedCustomer(body)) {
        console.log('ORDER refused: the customer is on the block list');
        return sendJson(res, 403, { error: 'Vi kan tyvärr inte ta emot den här beställningen online.' });
      }
      try {
        const order = createOrder(body, req);
        let payUrl = null;
        if (order.paymentMethod === 'swish') {
          try {
            try { order.swishId = await createSwishPayment(order, body.swishFlow === 'app'); }
            catch (e) { if (body.swishFlow !== 'app') throw e; order.swishId = await createSwishPayment(order, false); } // app hand-over refused: push to the phone number instead
            saveJson('orders.json', orders);
          } catch (e) {
            console.error('swish payment request failed:', e.message);
            if (/mobilnummer/.test(e.message)) {
              // bad payer number: let the customer fix it instead of silently falling back
              order.status = 'cancelled';
              cancelLinkedReservation(order);
              saveJson('orders.json', orders);
              return sendJson(res, 400, { error: e.message });
            }
            order.paymentMethod = 'pickup';
            order.status = 'new';
            saveJson('orders.json', orders);
            broadcast('order', publicAdminOrder(order));
          }
        }
        if (order.paymentMethod === 'online') {
          try {
            const session = await createCheckoutSession(order, returnOrigin(req));
            order.stripeSessionId = session.id;
            saveJson('orders.json', orders);
            payUrl = session.url;
          } catch (e) {
            // Stripe unavailable: fall back to pay-at-pickup instead of losing the order
            console.error('stripe checkout failed:', e.message);
            order.paymentMethod = 'pickup';
            order.status = 'new';
            saveJson('orders.json', orders);
            broadcast('order', publicAdminOrder(order));
          }
        }
        return sendJson(res, 201, { id: order.id, token: order.token, number: order.number, total: order.total, pickup: order.pickup, payUrl, swishPending: order.paymentMethod === 'swish' && order.status === 'pending_payment', swishToken: (order.paymentMethod === 'swish' && order.swishToken) || '' });
      } catch (e) {
        // why a guest's order was turned away: the message only (dish name, time, code rule), never who it was
        console.log('ORDER refused: ' + e.message + (isAppClient(req) ? ' [app]' : ''));
        return sendJson(res, 400, { error: e.message });
      }
    }

    // Swish callback: we only use it as a wake-up signal, then verify with Swish directly
    if (p === '/api/swish/callback' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const o = orders.find((x) => x.swishId && body && body.id && x.swishId === body.id);
        if (o) await reconcileSwishOrder(o);
      } catch { /* malformed callback — reconciliation sweep covers it */ }
      return sendJson(res, 200, { received: true });
    }

    // Stripe webhook: raw body needed for signature verification
    if (p === '/api/stripe/webhook' && req.method === 'POST') {
      const raw = await readBody(req, 512 * 1024);
      if (!STRIPE_WEBHOOK_SECRETS.length || !verifyStripeSignature(raw, req.headers['stripe-signature'])) {
        return sendJson(res, 400, { error: 'bad signature' });
      }
      let event;
      try { event = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'bad json' }); }
      emit('stripe:event', event);
      if (event.type === 'checkout.session.completed') {
        const obj = event.data && event.data.object;
        const orderId = obj && obj.metadata && obj.metadata.order_id;
        if (orderId) { adoptPayerEmail(orders.find((x) => x.id === orderId), obj); markOrderPaid(orderId, obj.payment_intent); }
      }
      if (event.type === 'checkout.session.expired') {
        const orderId = event.data && event.data.object && event.data.object.metadata && event.data.object.metadata.order_id;
        const o = orders.find((x) => x.id === orderId);
        if (o && o.status === 'pending_payment' && (!o.stripeSessionId || o.stripeSessionId === event.data.object.id)) {
          o.status = 'cancelled';
          saveJson('orders.json', orders);
          cancelLinkedReservation(o);
        }
      }
      return sendJson(res, 200, { received: true });
    }

    // live status stream for the customer's own order page (token-authenticated)
    const mOrderStream = p.match(/^\/api\/orders\/([a-f0-9-]+)\/stream$/);
    if (mOrderStream && req.method === 'GET') {
      const o = orders.find(x => x.id === mOrderStream[1]);
      if (!o || url.searchParams.get('token') !== o.token) return sendJson(res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 4000\n\n');
      if (!orderStreams.has(o.id)) orderStreams.set(o.id, new Set());
      orderStreams.get(o.id).add(res);
      req.on('close', () => { const set = orderStreams.get(o.id); if (set) { set.delete(res); if (!set.size) orderStreams.delete(o.id); } });
      return;
    }
    const mPay = p.match(/^\/api\/orders\/([a-f0-9-]+)\/pay$/);
    if (mPay && req.method === 'POST') {
      if (rateLimited(req, RATE_MAX)) return sendJson(res, 429, { error: 'För många försök — vänta en stund.' });
      const o = orders.find(x => x.id === mPay[1]);
      if (!o || !timingEqual(url.searchParams.get('token') || '', o.token)) return sendJson(res, 404, { error: 'not found' });
      if (!ONLINE_PAYMENT) return sendJson(res, 503, { error: 'Onlinebetalning är inte tillgänglig just nu.' });
      if (o.paid || o.refunded || o.status === 'cancelled' || payable(o) <= 0) return sendJson(res, 400, { error: 'Beställningen behöver inte betalas.' });
      try {
        const session = await createCheckoutSession(o, returnOrigin(req), 'pay-' + o.id + '-' + Date.now());
        o.stripeSessionId = session.id; o.paymentMethod = 'online';
        saveJson('orders.json', orders);
        return sendJson(res, 200, { payUrl: session.url });
      } catch (e) { console.error('late payment checkout failed:', e.message); return sendJson(res, 502, { error: 'Betalningen kunde inte startas — försök igen om en stund.' }); }
    }
    const mOrder = p.match(/^\/api\/orders\/([a-f0-9-]+)$/);
    if (mOrder && req.method === 'GET') {
      const o = orders.find(x => x.id === mOrder[1]);
      if (!o || !timingEqual(url.searchParams.get('token') || '', o.token)) return sendJson(res, 404, { error: 'not found' });
      // confirm payment even if the callback/webhook is late or missing
      if (o.status === 'pending_payment') await (o.swishId ? reconcileSwishOrder(o) : reconcileOrder(o));
      else if (!o.paid && o.stripeSessionId && ONLINE_PAYMENT) await reconcileOrder(o); // paid afterwards from the order page
      return sendJson(res, 200, { ...publicCustomerOrder(o), canPayOnline: ONLINE_PAYMENT && !o.paid && !o.refunded && o.status !== 'cancelled' && o.status !== 'pending_payment' && payable(o) > 0 });
    }

    if (p === '/api/reservations' && req.method === 'POST') {
      if (rateLimited(req, RATE_MAX)) return sendJson(res, 429, { error: 'För många försök — vänta en stund.' });
      if (settings.orderingPaused) return sendJson(res, 503, { error: settings.pauseMessage || 'Vi tar tyvärr inte emot bokningar online just nu — ring oss gärna.' });
      const body = await readJsonBody(req);
      try {
        const r = createReservation(body);
        return sendJson(res, 201, { id: r.id, token: r.token, date: r.date, time: r.time, guests: r.guests });
      } catch (e) { return sendJson(res, 400, { error: e.message }); }
    }

    // guest-facing booking status (polled by the confirmation view)
    const mResv = p.match(/^\/api\/reservations\/([a-f0-9-]+)$/);
    if (mResv && req.method === 'GET') {
      const r = reservations.find(x => x.id === mResv[1]);
      if (!r || !timingEqual(url.searchParams.get('token') || '', r.token || '')) return sendJson(res, 404, { error: 'not found' });
      return sendJson(res, 200, { status: r.status, guests: r.guests, date: r.date, time: r.time });
    }

    // ---------- admin auth
    if (p === '/api/admin/login' && req.method === 'POST') {
      if (rateLimited(req, RATE_MAX) || loginLocked(req)) return sendJson(res, 429, { error: 'För många försök — vänta en kvart.' });
      const body = await readJsonBody(req);
      const pin = String(body.pin || '');
      let who = null;
      if (pin && timingEqual(pin, ADMIN_PIN)) who = { role: 'owner', sid: 'pin', ver: pinVersion(), name: ROLE_LABEL.owner };
      else if (services.staffAuth) {
        const s = services.staffAuth.byCode(pin);
        if (s && ROLES.includes(s.access)) who = { role: s.access, sid: s.id, ver: s.sv, name: s.name, mustChange: s.mustChange };
      }
      if (!who) { loginFailed(req); return sendJson(res, 401, { error: 'Fel PIN-kod.' }); }
      // the tile chosen on /personal: anyone may open a view below their own role (the owner can run the till), never above
      let role = who.role;
      if (ROLES.includes(body.role)) {
        if (ROLES.indexOf(body.role) > ROLES.indexOf(who.role)) return sendJson(res, 403, { error: `Den koden ger inte behörighet som ${ROLE_LABEL[body.role]}.` });
        role = body.role;
      }
      const cookie = adminCookie(role, who.sid, who.ver);
      res.setHeader('Set-Cookie', cookie);
      console.log(`LOGIN ${role} ${who.sid === 'pin' ? '(owner PIN)' : who.name}${isAppClient(req) ? ' (app)' : ''}`);
      return sendJson(res, 200, { ok: true, role, name: who.name, tabs: ROLE_TABS[role], mustChange: Boolean(who.mustChange), ...(isAppClient(req) ? { session: cookie.split(';')[0] } : {}) });
    }
    if (p === '/api/admin/logout' && req.method === 'POST') {
      res.setHeader('Set-Cookie', 'adm=; Path=/; Max-Age=0');
      return sendJson(res, 200, { ok: true });
    }

    // ---------- admin API (PIN-protected)
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'unauthorized' });

      // ---- menu editing: out-of-stock, price, hide (persisted in menu-overrides.json)
      if (p === '/api/admin/menu' && req.method === 'GET') return sendJson(res, 200, adminMenu());
      if (p === '/api/admin/menu/item' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = String(body.id || '');
        if (!ITEM_INDEX[id]) return sendJson(res, 400, { error: 'unknown item' });
        if ('soldOut' in body) console.log(`MENU  ${id} ${body.soldOut ? 'sold out' : 'back in stock'} (${(adminSession(req) || {}).name || 'staff'})`);
        const o = { ...(menuOverrides[id] || {}) };
        if ('soldOut' in body) o.soldOut = !!body.soldOut;
        if ('hidden' in body) o.hidden = !!body.hidden;
        if ('price' in body) {
          if (body.price === null || body.price === '') delete o.price;
          else { const pr = parseInt(body.price, 10); if (Number.isFinite(pr) && pr >= 0 && pr < 100000) o.price = pr; }
        }
        if (!o.soldOut) delete o.soldOut;
        if (!o.hidden) delete o.hidden;
        if (Object.keys(o).length) menuOverrides[id] = o; else delete menuOverrides[id];
        saveJson('menu-overrides.json', menuOverrides);
        return sendJson(res, 200, { ok: true });
      }
      // ---- full menu editing from the dashboard: add, change, delete, restore, photo
      if (p === '/api/admin/menu/dish' && req.method === 'POST') {
        const body = await readJsonBody(req);
        try {
          const id = saveDish(body);
          if ('salePrice' in body) { // campaign price: empty = none
            const o = { ...(menuOverrides[id] || {}) };
            const sp = parseInt(body.salePrice, 10);
            if (body.salePrice === null || body.salePrice === '' || !Number.isFinite(sp)) delete o.price; else if (sp >= 0 && sp < 100000) o.price = sp;
            if (Object.keys(o).length) menuOverrides[id] = o; else delete menuOverrides[id];
            saveJson('menu-overrides.json', menuOverrides);
          }
          return sendJson(res, 200, { ok: true, id });
        } catch (e) { return sendJson(res, 400, { error: e.message }); }
      }
      if (p === '/api/admin/menu/delete' && req.method === 'POST') {
        const body = await readJsonBody(req);
        try { deleteDish(String(body.id || '')); return sendJson(res, 200, { ok: true }); } catch (e) { return sendJson(res, 400, { error: e.message }); }
      }
      if (p === '/api/admin/menu/restore' && req.method === 'POST') {
        const body = await readJsonBody(req); const id = String(body.id || '');
        if (!menuEdits.items[id]) return sendJson(res, 400, { error: 'Rätten finns inte.' });
        if (body.all) delete menuEdits.items[id]; else delete menuEdits.items[id].deleted; // all = back to the starting menu's text, price and photo
        saveMenuEdits();
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/admin/menu/photo' && req.method === 'POST') {
        let buf;
        try { buf = await readRaw(req, 950 * 1024); } catch { return sendJson(res, 413, { error: 'Bilden är för stor.' }); }
        const ext = imageExt(buf);
        if (!ext) return sendJson(res, 400, { error: 'Filen är ingen bild (JPEG, PNG eller WebP).' });
        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
        const name = crypto.randomBytes(9).toString('hex') + '.' + ext; // a new name every time: browsers keep images for a week
        fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
        return sendJson(res, 201, { img: '/uploads/' + name });
      }
      // ---- pause switch: temporarily stop taking online orders
      if (p === '/api/admin/settings' && req.method === 'GET') return sendJson(res, 200, settings);
      if (p === '/api/admin/pause' && req.method === 'POST') {
        const body = await readJsonBody(req);
        settings.orderingPaused = !!body.paused;
        settings.pauseMessage = sanitizeStr(body.message, 200);
        settings.pauseMessage_en = sanitizeStr(body.message_en, 200);
        saveJson('settings.json', settings);
        return sendJson(res, 200, settings);
      }
      // ---- closures: days the restaurant is closed (set from the dashboard)
      if (p === '/api/admin/closures' && req.method === 'GET') return sendJson(res, 200, { closures: upcomingClosures() });
      if (p === '/api/admin/closures' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const from = sanitizeStr(body.from, 10);
        const to = sanitizeStr(body.to, 10) || from;
        const dre = /^\d{4}-\d{2}-\d{2}$/;
        if (!dre.test(from) || !dre.test(to) || isNaN(new Date(from + 'T12:00')) || isNaN(new Date(to + 'T12:00'))) return sendJson(res, 400, { error: 'Ogiltigt datum.' });
        if (to < from) return sendJson(res, 400, { error: 'Slutdatum ligger före startdatum.' });
        if ((new Date(to + 'T12:00') - new Date(from + 'T12:00')) / 86400000 > 90) return sendJson(res, 400, { error: 'Max 90 dagar i taget.' });
        if (to < isoDate(new Date())) return sendJson(res, 400, { error: 'Datumet har redan passerat.' });
        const c = {
          id: crypto.randomUUID(), from, to,
          message: sanitizeStr(body.message, 200), message_en: sanitizeStr(body.message_en, 200),
          createdAt: new Date().toISOString(),
        };
        closures.push(c);
        saveJson('closures.json', closures);
        return sendJson(res, 201, { closure: c });
      }
      const closureDel = p.match(/^\/api\/admin\/closures\/([\w-]+)$/);
      if (closureDel && req.method === 'DELETE') {
        const before = closures.length;
        closures = closures.filter((c) => c.id !== closureDel[1]);
        if (closures.length === before) return sendJson(res, 404, { error: 'not found' });
        saveJson('closures.json', closures);
        return sendJson(res, 200, { ok: true });
      }

      if (p === '/api/admin/orders' && req.method === 'GET') {
        // the working view: everything from the last week, so an order that was handed over a few days ago is
        // still there when the owner looks for it (older ones are in the history). Finished orders are capped
        // so a busy week at the till does not make the list heavy; open orders are never cut.
        const since = new Date(); since.setDate(since.getDate() - 7);
        const FINISHED_MAX = 150;
        let finished = 0;
        // pending_payment = abandoned/unfinished Stripe checkouts — kitchen never sees those
        const recent = orders
          .filter(o => new Date(o.createdAt) > since && o.status !== 'pending_payment')
          .map(publicAdminOrder).reverse()
          .filter(o => !['done', 'cancelled'].includes(o.status) || ++finished <= FINISHED_MAX);
        return sendJson(res, 200, { orders: recent });
      }
      // full order history with search + filter + paging (back-office view)
      if (p === '/api/admin/orders/all' && req.method === 'GET') {
        const q = sanitizeStr(url.searchParams.get('q'), 60).toLowerCase();
        const status = sanitizeStr(url.searchParams.get('status'), 20);
        const limit = Math.max(1, Math.min(100, parseInt(url.searchParams.get('limit'), 10) || 40));
        const offset = Math.max(0, parseInt(url.searchParams.get('offset'), 10) || 0);
        let list = orders.filter(o => o.status !== 'pending_payment');
        if (status) list = list.filter(o => (status === 'paid' ? o.paid : o.status === status));
        if (q) list = list.filter(o => {
          const c = o.customer || {};
          return pad3(o.number).includes(q) || String(o.number).includes(q)
            || (c.name || '').toLowerCase().includes(q) || (c.phone || '').includes(q) || (c.email || '').toLowerCase().includes(q);
        });
        list = list.slice().reverse(); // newest first
        return sendJson(res, 200, { total: list.length, orders: list.slice(offset, offset + limit).map(publicAdminOrder) });
      }
      const mStatus = p.match(/^\/api\/admin\/orders\/([a-f0-9-]+)\/status$/);
      if (mStatus && req.method === 'POST') {
        const body = await readJsonBody(req);
        const o = orders.find(x => x.id === mStatus[1]);
        const allowed = ['new', 'accepted', 'ready', 'done', 'cancelled'];
        if (!o || !allowed.includes(body.status)) return sendJson(res, 400, { error: 'bad request' });
        if ((adminSession(req) || {}).role === 'kok' && !['accepted', 'ready'].includes(body.status)) return sendJson(res, 403, { error: 'Köket kan bara acceptera och klarmarkera beställningar.' });
        const prevStatus = o.status;
        o.status = body.status;
        logEvent(o, body.status);
        o.updatedAt = new Date().toISOString();
        saveJson('orders.json', orders);
        broadcast('order-status', { id: o.id, status: o.status });
        if (o.status === 'cancelled') cancelLinkedReservation(o);
        if (prevStatus !== o.status) emit('order:status', o, prevStatus);
        if (body.status === 'ready' && prevStatus !== 'ready' && mailer.configured && o.customer && o.customer.email) {
          const en = mailLang(o) === 'en'; const dine = o.serviceType === 'dinein';
          sendMail({ to: o.customer.email,
            subject: en ? `Your order #${pad3(o.number)} is ready — Ichiban Sushi` : `Din beställning #${pad3(o.number)} är klar — Ichiban Sushi`,
            html: `<div style="font-family:Georgia,serif;max-width:480px;margin:0 auto;color:#26211a"><div style="background:#8a0018;color:#fff;border-radius:10px;padding:18px 22px"><div style="font-size:22px;font-weight:bold">Ichiban Sushi</div><div style="opacity:.85;font-size:13px">Södra Vägen 91, 412 63 Göteborg · 031-83 17 86</div></div>
              <div style="padding:20px 6px"><p style="font-size:18px"><b>#${pad3(o.number)}</b> — ${dine ? (en ? 'your food is ready and will be served at your table.' : 'maten är klar och serveras vid ert bord.') : (en ? 'your food is ready for pickup. Welcome!' : 'maten är klar att hämtas. Välkommen!')}</p>
              <p style="font-size:13px;color:#666"><a href="${receiptUrl(o, mailLang(o))}" style="color:#8a0018">${en ? 'Receipt' : 'Kvitto'}</a></p></div></div>` });
        }
        if (body.status === 'ready' && SMS_ON_READY) {
          sendSms(o.customer.phone, o.lang === 'en'
            ? `Ichiban Sushi: your order #${pad3(o.number)} is ready for pickup!`
            : `Ichiban Sushi: din beställning #${pad3(o.number)} är klar att hämtas!`);
        }
        return sendJson(res, 200, { ok: true });
      }

      // refund a paid online order (full refund via Stripe)
      const mRefund = p.match(/^\/api\/admin\/orders\/([a-f0-9-]+)\/refund$/);
      if (mRefund && req.method === 'POST') {
        const o = orders.find(x => x.id === mRefund[1]);
        if (!o) return sendJson(res, 404, { error: 'not found' });
        if (!o.paid || (!o.paymentIntent && !o.swishPaymentRef)) return sendJson(res, 400, { error: 'Ordern är inte betald online — inget att återbetala.' });
        if (o.refunded) return sendJson(res, 400, { error: 'Redan återbetald.' });
        try {
          let refund;
          if (o.swishPaymentRef) {
            const uuid = crypto.randomUUID().replace(/-/g, '').toUpperCase();
            await swishRequest('PUT', `/api/v2/refunds/${uuid}`, {
              originalPaymentReference: o.swishPaymentRef,
              callbackUrl: `${BASE_URL}/api/swish/callback`,
              payerAlias: SWISH_PAYEE_ALIAS,
              amount: String(payable(o)),
              currency: 'SEK',
              message: `Återbetalning order ${pad3(o.number)}`, // no # (not an allowed character in Swish messages)
            });
            refund = { id: uuid };
          } else {
            refund = await stripeRequest('POST', '/v1/refunds', { payment_intent: o.paymentIntent }, { 'Idempotency-Key': 'refund-' + o.id });
          }
          o.refunded = true;
          o.refundId = refund.id;
          o.status = 'cancelled';
          o.updatedAt = new Date().toISOString();
          saveJson('orders.json', orders);
          broadcast('order-status', { id: o.id, status: o.status });
          cancelLinkedReservation(o);
          logEvent(o, 'refunded'); saveJson('orders.json', orders);
          broadcast('order-status', { id: o.id, status: o.status }); // updates the kitchen list and the customer page
          console.log(`REFUND #${o.number} — ${o.total} kr (${refund.id})`);
          emit('order:refunded', o);
          return sendJson(res, 200, { ok: true, refundId: refund.id });
        } catch (e) {
          console.error('refund failed:', e.message);
          return sendJson(res, 502, { error: 'Stripe: ' + e.message });
        }
      }
      if (p === '/api/admin/reservations' && req.method === 'GET') {
        const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 1);
        const recent = reservations.filter(r => new Date(r.date + 'T23:59') > cutoff).reverse();
        return sendJson(res, 200, { reservations: recent });
      }
      const mRes = p.match(/^\/api\/admin\/reservations\/([a-f0-9-]+)\/status$/);
      if (mRes && req.method === 'POST') {
        const body = await readJsonBody(req);
        const r = reservations.find(x => x.id === mRes[1]);
        if (!r || !['new', 'confirmed', 'cancelled'].includes(body.status)) return sendJson(res, 400, { error: 'bad request' });
        const prev = r.status;
        r.status = body.status;
        saveJson('reservations.json', reservations);
        broadcast('reservation-status', { id: r.id, status: r.status });
        if (prev === 'new' && (r.status === 'confirmed' || r.status === 'cancelled')) notifyReservation(r);
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/admin/stream' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write('retry: 3000\n\n');
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }
      return sendJson(res, 404, { error: 'not found' });
    }

    // ---------- the staff entrance has a few easy names
    if (['/login', '/staff', '/personal/', '/kassa'].includes(p)) { res.writeHead(302, { Location: '/personal', 'Cache-Control': 'no-store' }); return res.end(); }

    // ---------- admin static (login page is public; the data behind it is not)
    if (p === '/admin' || p.startsWith('/admin/')) {
      return serveStatic(res, ADMIN_DIR, p.replace(/^\/admin\/?/, '/') || '/', '/index.html');
    }

    // ---------- photos the owner uploaded (DATA_DIR/uploads); the name is random and never reused
    if (p.startsWith('/uploads/')) {
      const name = p.slice('/uploads/'.length);
      if (!/^[a-z0-9]+\.(jpg|png|webp)$/.test(name)) { res.writeHead(404); return res.end('not found'); }
      return fs.readFile(path.join(UPLOAD_DIR, name), (err, data) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(name)], 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' });
        res.end(data);
      });
    }

    // ---------- public static
    return serveStatic(res, PUBLIC_DIR, p, null);
  } catch (e) {
    console.error(e);
    return sendJson(res, 500, { error: 'internal error' });
  }
});

server.listen(PORT, () => {
  console.log(`Ichiban server igång: http://localhost:${PORT}  (admin: /admin, PIN: ${ADMIN_PIN === '1234' ? '1234 — ÄNDRA MED ADMIN_PIN!' : 'satt via env'})`);
});
