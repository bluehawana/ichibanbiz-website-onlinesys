// Checkout extras, VAT, hours, receipts, SEO and mail — run with: node --test test/*.test.js
'use strict';
const { test, before, after } = require('node:test');

// test credentials are generated per run: nothing credential-like is written in the repository
const TEST_PIN = String(1000 + require('node:crypto').randomInt(9000));
const TEST_SECRET = require('node:crypto').randomBytes(12).toString('hex');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

const PORT = 4400 + Math.floor(Math.random() * 50);
const SMTP_PORT = PORT + 100;
const B = `http://localhost:${PORT}`;
let server, tmpData, cookie, PICK, ITEMS;
const mails = []; // every message the mock SMTP server accepted

// ---- minimal SMTP sink: accepts everything, records the raw DATA ----
const smtp = net.createServer((sock) => {
  let buf = '', inData = false, data = '';
  sock.write('220 mock ESMTP\r\n');
  sock.on('data', (c) => {
    buf += c.toString('utf8');
    for (;;) {
      if (inData) {
        const end = buf.indexOf('\r\n.\r\n');
        if (end === -1) return;
        data = buf.slice(0, end); buf = buf.slice(end + 5); inData = false; mails.push(data); sock.write('250 queued\r\n');
        continue;
      }
      const nl = buf.indexOf('\r\n');
      if (nl === -1) return;
      const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
      if (/^EHLO/i.test(line)) sock.write('250-mock\r\n250 OK\r\n');
      else if (/^DATA/i.test(line)) { inData = true; sock.write('354 go\r\n'); }
      else if (/^QUIT/i.test(line)) { sock.write('221 bye\r\n'); sock.end(); }
      else sock.write('250 OK\r\n');
    }
  });
  sock.on('error', () => {});
});
const mailBody = (raw) => Buffer.from(raw.split('\r\n\r\n').slice(1).join('').replace(/\s+/g, ''), 'base64').toString('utf8');
const subjectOf = (raw) => { const m = raw.match(/^Subject: (.*)$/m); const s2 = m ? m[1].trim() : ''; const b = s2.match(/^=\?UTF-8\?B\?(.*)\?=$/); return b ? Buffer.from(b[1], 'base64').toString('utf8') : s2; };
async function waitMail(n, ms = 3000) { const t = Date.now(); while (mails.length < n && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 40)); return mails.length >= n; }
// the message that matches, however the deliveries interleave
async function findMail(pred, ms = 3000) { const t = Date.now(); for (;;) { const m = mails.find((raw) => pred(raw, mailBody(raw), subjectOf(raw))); if (m || Date.now() - t > ms) return m || null; await new Promise((r) => setTimeout(r, 40)); } }

const post = (p, body, headers) => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(headers || {}) }, body: JSON.stringify(body) });
const admin = (p, body) => (body === undefined ? fetch(B + p, { headers: { Cookie: cookie } }) : post(p, body, { Cookie: cookie }));
const order = (extra) => post('/api/orders', { name: 'Test Kund', phone: '0701234567', email: 'kund@example.com', pickupDate: PICK.date, pickupTime: PICK.time, items: ITEMS, ...extra });

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-extras-'));
  await new Promise((r) => smtp.listen(SMTP_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: TEST_PIN, SECRET: TEST_SECRET, RATE_LIMIT_MAX: '1000', BASE_URL: B,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', ELKS_API_USER: '', ELKS_API_PASSWORD: '', SWISH_PAYEE_ALIAS: '',
      SMTP_HOST: '127.0.0.1', SMTP_PORT: String(SMTP_PORT), SMTP_INSECURE: '1', SMTP_USER: '', SMTP_PASS: '', MAIL_FROM: '', RECEIPT_FROM: '', NOTIFY_EMAIL: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  const login = await post('/api/admin/login', { pin: TEST_PIN });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const ps = await (await fetch(B + '/api/pickup-slots')).json();
  const day = ps.days[ps.days.length - 1];
  PICK = { date: day.date, time: day.slots[Math.floor(day.slots.length / 3)] };
  const menu = await (await fetch(B + '/api/menu')).json();
  const it = menu.categories.flatMap((c) => c.items).find((x) => x.price === 139 && !x.options);
  ITEMS = [{ id: it.id, qty: 2 }]; // 278 kr
});
after(() => { server.kill(); smtp.close(); fs.rmSync(tmpData, { recursive: true, force: true }); });

// ---------------------------------------------------------------- VAT
test('VAT: takeaway 6 %, eat-in 12 %, same price', async () => {
  const q1 = await (await post('/api/quote', { items: ITEMS, serviceType: 'pickup' })).json();
  const q2 = await (await post('/api/quote', { items: ITEMS, serviceType: 'dinein' })).json();
  assert.equal(q1.total, 278); assert.equal(q2.total, 278);
  assert.equal(q1.vatRate, 6); assert.equal(q1.vat, Math.round(278 * 6 / 106));
  assert.equal(q2.vatRate, 12); assert.equal(q2.vat, Math.round(278 * 12 / 112));
  const o = await (await order({})).json();
  const got = await (await fetch(`${B}/api/orders/${o.id}?token=${o.token}`)).json();
  assert.equal(got.vatRate, 6); assert.equal(got.vat, 16);
});

test('VAT: the owner can override the rates, and reset them', async () => {
  assert.equal((await admin('/api/admin/config', { vat: { pickup: 12, dinein: 12 } })).status, 200);
  assert.equal((await (await post('/api/quote', { items: ITEMS, serviceType: 'pickup' })).json()).vatRate, 12);
  await admin('/api/admin/config', { vat: null });
  assert.equal((await (await post('/api/quote', { items: ITEMS, serviceType: 'pickup' })).json()).vatRate, 6);
});

// ---------------------------------------------------------------- confirmation email + receipt
test('every order with an email gets a confirmation from info@ichiban.biz with a receipt link and a language switch', async () => {
  const o = await (await order({ lang: 'sv' })).json();
  const raw = await findMail((r, html) => html.includes(o.id));
  assert.ok(raw, 'confirmation was sent');
  assert.match(subjectOf(raw), /^Orderbekräftelse #\d{4,6} — Ichiban Sushi$/);
  assert.match(raw, /From: Ichiban Sushi <info@ichiban\.biz>/);
  assert.match(raw, /To: kund@example\.com/);
  const html = mailBody(raw);
  assert.ok(html.includes(`/kvitto?id=${o.id}&token=${o.token}&lang=sv`), 'receipt link');
  assert.ok(html.includes('View this in English') && html.includes(`&lang=en`), 'language switch');
  assert.ok(html.includes('Varav moms (6 %)'), 'VAT rate of a takeaway order');
  assert.ok(html.includes('Din lyckokaka'), 'a fortune cookie line');
});

test('English customers get the English confirmation', async () => {
  // the mail's language follows the phone number: English only for a number from outside the Nordic countries
  const o = await (await order({ lang: 'en', email: 'guest@example.com', phone: '+44 7700 900123' })).json();
  const raw = await findMail((r, h) => h.includes(o.id));
  assert.ok(raw);
  assert.match(subjectOf(raw), /^Order confirmation #\d{4,6} — Ichiban Sushi$/);
  assert.match(raw, /To: guest@example\.com/);
  const html = mailBody(raw);
  assert.ok(html.includes('Thank you for your order') && html.includes('Visa på svenska'));
  assert.ok(!html.includes('Receipt (PDF)') && html.includes('Not paid yet'), 'no receipt button while the order is unpaid');
});

test('receipt page: both languages, VAT breakdown, token required, language choice sticks', async () => {
  const o = await (await order({ serviceType: 'dinein', guests: 2, lang: 'sv' })).json();
  assert.equal((await fetch(`${B}/kvitto?id=${o.id}&token=wrong`)).status, 404);
  const sv = await (await fetch(`${B}/kvitto?id=${o.id}&token=${o.token}`)).text();
  // not paid yet: no receipt, nothing to print, no amounts or company numbers
  assert.ok(sv.includes('Inget kvitto') && sv.includes('inte betald') && !sv.includes('Kvitto #') && !sv.includes('Org.nr') && !sv.includes('window.print') && !sv.includes('Momssats'));
  assert.equal((await admin(`/api/admin/orders/${o.id}/pay`, { method: 'cash' })).status, 200);
  const paid = await (await fetch(`${B}/kvitto?id=${o.id}&token=${o.token}`)).text();
  assert.ok(paid.includes('Kvitto #') && paid.includes('12 %') && paid.includes('servering'));
  const en = await (await fetch(`${B}/kvitto?id=${o.id}&token=${o.token}&lang=en`)).text();
  assert.ok(en.includes('Receipt #') && en.includes('served in the restaurant') && en.includes('Download / print (PDF)'));
  // cancelled afterwards: the same link stops giving a receipt
  const o2 = await (await order({ lang: 'sv' })).json();
  await admin(`/api/admin/orders/${o2.id}/pay`, { method: 'cash' });
  assert.ok((await (await fetch(`${B}/kvitto?id=${o2.id}&token=${o2.token}`)).text()).includes('Kvitto #'));
  await admin(`/api/admin/orders/${o2.id}/status`, { status: 'cancelled' });
  const gone = await (await fetch(`${B}/kvitto?id=${o2.id}&token=${o2.token}`)).text();
  assert.ok(gone.includes('Inget kvitto') && gone.includes('avbruten') && !gone.includes('Kvitto #') && !gone.includes('window.print') && !gone.includes(' kr'));
  // the "ready" email now goes out in English
  await admin(`/api/admin/orders/${o.id}/status`, { status: 'accepted' });
  await admin(`/api/admin/orders/${o.id}/status`, { status: 'ready' });
  const ready = await findMail((r, h, subj) => /is ready/.test(subj) && h.includes(o.id));
  assert.ok(ready, 'the ready email follows the language the customer picked on the receipt page');
});

test('mail test button reports success through SMTP', async () => {
  const cfg = await (await admin('/api/admin/config')).json();
  assert.equal(cfg.mail.configured, true); assert.equal(cfg.mail.transport, 'smtp');
  const before = mails.length;
  const r = await admin('/api/admin/mail-test', { to: 'owner@example.com' });
  assert.equal(r.status, 200);
  assert.ok(await waitMail(before + 1));
});

// ---------------------------------------------------------------- discount codes + automatic discounts
test('sign in with email: a one-time code is mailed, works once, and the address becomes the account', async () => {
  const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];
  const me = (c) => fetch(B + '/api/account/me', { headers: { Cookie: c } });
  const pr = await (await fetch(B + '/api/account/providers')).json();
  assert.equal(pr.email, true); assert.equal(pr.password, false, 'no password form once codes can be mailed');
  assert.equal((await post('/api/account/email/start', { email: 'inte en adress' })).status, 400);

  const email = 'Kod.Kund@Example.com';
  assert.equal((await post('/api/account/email/start', { email })).status, 200);
  const raw = await findMail((r, html, subj) => /är din kod hos Ichiban Sushi/.test(subj) && /kod\.kund@example\.com/i.test(r));
  assert.ok(raw, 'the code is mailed');
  const code = subjectOf(raw).slice(0, 6);
  assert.match(code, /^\d{6}$/); assert.ok(mailBody(raw).includes(code));

  // a wrong code does not sign in; the right one does, once
  const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0');
  assert.equal((await post('/api/account/email/verify', { email, code: wrong })).status, 401);
  const good = await post('/api/account/email/verify', { email, code });
  assert.equal(good.status, 200);
  const session = cookieOf(good);
  const acc = (await good.json()).account;
  assert.equal(acc.email, 'kod.kund@example.com'); assert.equal(acc.name, 'Kod Kund'); assert.equal(acc.emailVerified, true); assert.equal(acc.hasPassword, false);
  assert.equal((await me(session)).status, 200);
  assert.equal((await post('/api/account/email/verify', { email, code })).status, 401, 'a used code is dead');
  // the account has no mobile number yet: the page asks for one; a blank or too-short number is refused
  assert.equal(acc.phone, '');
  const upd = (body) => fetch(B + '/api/account/update', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: session }, body: JSON.stringify(body) });
  assert.equal((await upd({ phone: '' })).status, 400);
  assert.equal((await upd({ phone: '12345' })).status, 400);
  const withPhone = await upd({ name: 'Kod Kundsson', phone: '070-555 12 34' });
  assert.equal(withPhone.status, 200);
  assert.equal((await withPhone.json()).account.phone, '070-555 12 34');

  // next time: a new code, the same account
  assert.equal((await post('/api/account/email/start', { email: 'kod.kund@example.com' })).status, 200);
  const again = await findMail((r, html, subj) => /är din kod/.test(subj) && /kod\.kund@example\.com/i.test(r) && subjectOf(r).slice(0, 6) !== code);
  const good2 = await post('/api/account/email/verify', { email: 'KOD.kund@example.com', code: subjectOf(again).slice(0, 6) });
  assert.equal((await good2.json()).account.id, acc.id);

  // asking twice in a row sends one mail, not two
  const before = mails.filter((r) => /dubbel@example\.com/.test(r)).length;
  await post('/api/account/email/start', { email: 'dubbel@example.com' });
  await post('/api/account/email/start', { email: 'dubbel@example.com' });
  await findMail((r) => /dubbel@example\.com/.test(r));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(mails.filter((r) => /dubbel@example\.com/.test(r)).length, before + 1);

  // five wrong guesses kill a code, so six digits cannot be tried through
  const other = 'gissa@example.com';
  await post('/api/account/email/start', { email: other });
  const raw2 = await findMail((r, html, subj) => /är din kod/.test(subj) && /gissa@example\.com/.test(r));
  const code2 = subjectOf(raw2).slice(0, 6);
  const bad2 = String((Number(code2) + 7) % 1000000).padStart(6, '0');
  for (let i = 0; i < 5; i++) assert.equal((await post('/api/account/email/verify', { email: other, code: bad2 })).status, 401);
  assert.equal((await post('/api/account/email/verify', { email: other, code: code2 })).status, 401, 'even the right code is refused after five misses');
  assert.equal((await post('/api/account/email/verify', { email: 'ingen@example.com', code: '123456' })).status, 401);

  // English customers get the English mail
  await post('/api/account/email/start', { email: 'eng@example.com', lang: 'en' });
  assert.ok(await findMail((r, html, subj) => /is your Ichiban Sushi code/.test(subj)));
});

test('discount code: percent off, min order, max uses, released when the order is cancelled', async () => {
  assert.equal((await post('/api/admin/coupons', { code: 'x', type: 'percent', value: 10 })).status, 401);
  const c = await admin('/api/admin/coupons', { code: 'lunch-10', type: 'percent', value: 10, maxUses: 1 });
  assert.equal(c.status, 200);
  const q = await (await post('/api/quote', { items: ITEMS, coupon: 'LUNCH10' })).json();
  assert.equal(q.discount.amount, 28); assert.equal(q.total, 250); assert.equal(q.due, 250);
  assert.equal((await post('/api/quote', { items: ITEMS, coupon: 'NOPE' })).status, 400);
  const o = await (await order({ coupon: 'lunch10' })).json();
  assert.equal(o.total, 250);
  assert.equal((await order({ coupon: 'LUNCH10' })).status, 400, 'used up');
  await admin(`/api/admin/orders/${o.id}/status`, { status: 'cancelled' });
  assert.equal((await post('/api/quote', { items: ITEMS, coupon: 'LUNCH10' })).status, 200, 'available again after the cancellation');
  await admin('/api/admin/coupons', { code: 'BIG', type: 'fixed', value: 50, minOrder: 1000 });
  assert.equal((await post('/api/quote', { items: ITEMS, coupon: 'BIG' })).status, 400);
});

test('automatic discount applies by service type, and the larger discount wins over a code', async () => {
  const d = await (await admin('/api/admin/discounts', { name: 'Ät här-rabatt', name_en: 'Eat here offer', type: 'percent', value: 20, serviceType: 'dinein' })).json();
  const pick = await (await post('/api/quote', { items: ITEMS, serviceType: 'pickup' })).json();
  assert.equal(pick.discount, null);
  const dine = await (await post('/api/quote', { items: ITEMS, serviceType: 'dinein' })).json();
  assert.equal(dine.discount.amount, 56); assert.equal(dine.discount.label_en, 'Eat here offer');
  await admin('/api/admin/coupons', { code: 'FIVE', type: 'fixed', value: 5 });
  const both = await (await post('/api/quote', { items: ITEMS, serviceType: 'dinein', coupon: 'FIVE' })).json();
  assert.equal(both.discount.amount, 56, 'never stacked: the better one');
  await fetch(`${B}/api/admin/discounts/${d.discount.id}`, { method: 'DELETE', headers: { Cookie: cookie } });
});

// ---------------------------------------------------------------- tips + service fee
test('tips and service fee are off by default and add up when switched on; a tip carries no VAT', async () => {
  let q = await (await post('/api/quote', { items: ITEMS, tip: 20 })).json();
  assert.equal(q.tip, 0); assert.equal(q.serviceFee, 0);
  await admin('/api/admin/config', { tips: { enabled: true, presets: [5, 10] }, serviceFee: { enabled: true, type: 'fixed', value: 5, label: 'Förpackning', label_en: 'Packaging' } });
  const cfg = await (await fetch(B + '/api/config')).json();
  assert.deepEqual(cfg.extras.tips, { enabled: true, presets: [5, 10] });
  q = await (await post('/api/quote', { items: ITEMS, tip: 20 })).json();
  assert.equal(q.total, 278 + 5 + 20); assert.equal(q.serviceFeeLabel, 'Förpackning');
  assert.equal(q.vat, Math.round((278 + 5) * 6 / 106));
  const o = await (await order({ tip: 20 })).json();
  assert.equal(o.total, 303);
  await admin('/api/admin/config', { tips: { enabled: false }, serviceFee: { enabled: false } });
});

// ---------------------------------------------------------------- gift cards
test('gift card: issue, pay part and all of an order, balance returns on cancellation, void', async () => {
  const issued = await (await admin('/api/admin/giftcards', { amount: 400, recipientName: 'Anna' })).json();
  const code = issued.giftcard.code; // ICHI-XXXX-XXXX
  assert.match(code, /^ICHI-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal((await (await post('/api/giftcards/balance', { code })).json()).balance, 400);
  const q = await (await post('/api/quote', { items: ITEMS, giftCard: code })).json();
  assert.equal(q.giftCard.amount, 278); assert.equal(q.due, 0);
  const o1 = await (await order({ giftCard: code })).json();          // fully covered: 278 of 400
  const got = await (await fetch(`${B}/api/orders/${o1.id}?token=${o1.token}`)).json();
  assert.equal(got.paid, true); assert.equal(got.paymentMethod, 'giftcard'); assert.equal(got.due, 0);
  assert.ok(!JSON.stringify(got).includes(code.replace(/-/g, '')), 'the full code is never echoed back');
  assert.equal((await (await post('/api/giftcards/balance', { code })).json()).balance, 122);
  const o2 = await (await order({ giftCard: code })).json();          // 122 from the card, 156 left to pay
  const got2 = await (await fetch(`${B}/api/orders/${o2.id}?token=${o2.token}`)).json();
  assert.equal(got2.giftCard.amount, 122); assert.equal(got2.due, 156); assert.equal(got2.paid, false);
  assert.equal((await order({ giftCard: code })).status, 400, 'empty card is refused');
  await admin(`/api/admin/orders/${o2.id}/status`, { status: 'cancelled' });
  assert.equal((await (await post('/api/giftcards/balance', { code })).json()).balance, 122, 'money back on the card');
  await admin(`/api/admin/giftcards/${issued.giftcard.id}`, { action: 'void' });
  assert.equal((await post('/api/giftcards/balance', { code })).status, 404);
  assert.equal((await post('/api/giftcards/buy', { amount: 300, buyerEmail: 'a@b.se' })).status, 503, 'no online sale without Stripe');
});

// ---------------------------------------------------------------- bonus
test('bonus: earned when the order is handed over, spendable only by the logged-in owner of the number', async () => {
  await admin('/api/admin/config', { loyalty: { enabled: true, percent: 10, minRedeem: 10 } });
  const o = await (await order({ phone: '070-555 11 22', email: 'bonus@example.com' })).json();
  for (const s of ['accepted', 'ready', 'done']) await admin(`/api/admin/orders/${o.id}/status`, { status: s });
  let m = await (await admin('/api/admin/loyalty?q=0705551122')).json();
  assert.equal(m.members[0].balance, 27, '10 % of 278');
  // a guest who only knows the phone number cannot spend it
  const guest = await (await post('/api/quote', { items: ITEMS, usePoints: true, phone: '0705551122' })).json();
  assert.equal(guest.points, null); assert.equal(guest.due, 278);
  // the account holder can
  const reg = await post('/api/account/register', { email: 'bonus@example.com', password: require('node:crypto').randomBytes(9).toString('hex'), name: 'Bonus Kund', phone: '0705551122' });
  const acct = (reg.headers.get('set-cookie') || '').split(';')[0];
  if (reg.ok && acct) {
    const mine = await (await post('/api/quote', { items: ITEMS, usePoints: true }, { Cookie: acct })).json();
    assert.equal(mine.points.value, 27); assert.equal(mine.due, 251); assert.equal(mine.bonusBalance, 27);
  }
  await admin('/api/admin/loyalty', { phone: '0705551122', delta: -7, note: 'test' });
  m = await (await admin('/api/admin/loyalty?q=0705551122')).json();
  assert.equal(m.members[0].balance, 20);
  await admin('/api/admin/config', { loyalty: { enabled: false } });
});

// ---------------------------------------------------------------- hours
test('opening hours: the owner changes weekday hours and closes a weekday; site, slots and bookings follow', async () => {
  const cfg0 = await (await fetch(B + '/api/config')).json();
  assert.deepEqual(cfg0.hours.order[1], [690, 1230], 'Monday ordering window 11:30–20:30 (the Wix hours)');
  assert.deepEqual(cfg0.hours.open[1], [660, 1200]);
  const d = new Date(PICK.date + 'T12:00'); const dow = d.getDay();
  // shorten that weekday's ordering window to 12:00–13:00
  const orderHours = {}; const openHours = {};
  for (let i = 0; i < 7; i++) { orderHours[i] = cfg0.hours.order[i]; openHours[i] = cfg0.hours.open[i]; }
  orderHours[dow] = [720, 780];
  assert.equal((await admin('/api/admin/config', { orderHours, openHours, closedDays: [] })).status, 200);
  let ps = await (await fetch(B + '/api/pickup-slots')).json();
  const day = ps.days.find((x) => x.date === PICK.date);
  if (day) assert.ok(day.slots.every((s) => s >= '12:00' && s <= '13:00'), 'only slots inside the new window');
  // close that weekday altogether
  await admin('/api/admin/config', { closedDays: [dow] });
  const cfg1 = await (await fetch(B + '/api/config')).json();
  assert.equal(cfg1.hours.open[dow], null); assert.equal(cfg1.hours.order[dow], null);
  ps = await (await fetch(B + '/api/pickup-slots')).json();
  assert.ok(!ps.days.some((x) => x.date === PICK.date), 'no pickup on a closed weekday');
  const bs = await (await fetch(`${B}/api/booking-slots?date=${PICK.date}&guests=2`)).json();
  assert.equal(bs.slots.length, 0);
  assert.equal((await post('/api/reservations', { name: 'Stängd Dag', phone: '0701112233', guests: 2, date: PICK.date, time: '18:00' })).status, 400);
  await admin('/api/admin/config', { orderHours: cfg0.hours.order, openHours: cfg0.hours.open, closedDays: [] });
});

// ---------------------------------------------------------------- SEO
test('English pages have their own addresses, arrive translated and are tied to the Swedish ones', async () => {
  const r = await fetch(B + '/en/menu');
  assert.strictEqual(r.status, 200);
  const en = await r.text();
  assert.match(en, /<html lang="en"/);
  assert.match(en, /<title>Menu — /);
  assert.match(en, /rel="canonical" href="[^"]*\/en\/menu"/);
  assert.match(en, /hreflang="sv" href="[^"]*\/meny"/);
  assert.match(en, /href="\/en\/order"/, 'links stay inside the English pages');
  assert.doesNotMatch(en, />Beställ online</, 'the navigation is translated');
  const sv = await (await fetch(B + '/meny')).text();
  assert.match(sv, /<html lang="sv"/);
  assert.match(sv, /hreflang="en" href="[^"]*\/en\/menu"/);
  assert.match(sv, /href="\/bestall"/);
  const home = await (await fetch(B + '/en')).text();
  assert.match(home, /The best sushi near Liseberg/);
  assert.match(await (await fetch(B + '/sitemap.xml')).text(), /\/en\/book<\/loc>/);
  assert.strictEqual((await fetch(B + '/en/nothing')).status, 404);
});

test('robots, sitemap, structured data, canonical, old Wix addresses redirect', async () => {
  const robots = await (await fetch(B + '/robots.txt')).text();
  assert.ok(robots.includes('Disallow: /admin') && robots.includes(`Sitemap: ${B}/sitemap.xml`));
  const sm = await (await fetch(B + '/sitemap.xml')).text();
  for (const p of ['/', '/meny', '/bestall', '/boka', '/om', '/kontakt', '/presentkort']) assert.ok(sm.includes(`<loc>${B}${p}</loc>`), p);
  assert.ok(!sm.includes('/konto<') && !/(?<!\/en)\/order</.test(sm)) // the customer's own order page; /en/order is the English ordering page;
  const home = await (await fetch(B + '/')).text();
  assert.ok(home.includes(`<link rel="canonical" href="${B}/">`) && home.includes('property="og:title"'));
  const ld = JSON.parse(home.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(ld['@type'], 'Restaurant'); assert.equal(ld.openingHoursSpecification.length, 7); assert.equal(ld.address.postalCode, '412 63');
  const meny = await (await fetch(B + '/meny')).text();
  assert.ok(/"@type":"Menu"/.test(meny) && /"MenuItem"/.test(meny));
  assert.ok((await (await fetch(B + '/konto')).text()).includes('<meta name="robots" content="noindex">'));
  assert.ok(home.includes('href="/kontakt"') && home.includes('href="/presentkort"'), 'shared links injected');
  for (const [from, to] of [['/menu', '/meny'], ['/bokning', '/boka'], ['/tamed', '/bestall'], ['/eathere', '/bestall'], ['/about', '/om'], ['/meny?menu=meny', '/meny']]) {
    const r = await fetch(B + from, { redirect: 'manual' });
    assert.equal(r.status, 301, from); assert.equal(r.headers.get('location'), to);
  }
  assert.equal((await fetch(B + '/presentkort')).status, 200);
});

// ---------------------------------------------------------------- pay on the website
test('web orders are paid online when a payment method exists; without one, pay-in-restaurant stays available', async () => {
  const cfg = await (await fetch(B + '/api/config')).json();
  assert.equal(cfg.onlinePayment, false); assert.equal(cfg.payAtRestaurant, true, 'nothing to pay with online in this test server');
  const o = await (await order({})).json();
  assert.equal((await post(`/api/orders/${o.id}/pay?token=${o.token}`, {})).status, 503);
  assert.equal((await post(`/api/orders/${o.id}/pay?token=nope`, {})).status, 404);
});

test('a customer on the block list cannot order online, by e-mail, phone or name; everyone else can', async () => {
  fs.writeFileSync(path.join(tmpData, 'blocklist.json'), JSON.stringify([{ name: 'Spärrad Kund', email: 'sparrad@example.com', phone: '070-999 88 77' }]));
  assert.equal((await order({ email: 'Sparrad@Example.com' })).status, 403);
  assert.equal((await order({ phone: '+46 70 999 88 77' })).status, 403);
  assert.equal((await order({ name: 'sparrad  KUND' })).status, 403);
  const ok = await order({});
  assert.ok(ok.status === 201 || ok.status === 200, 'other customers order as usual');
  fs.rmSync(path.join(tmpData, 'blocklist.json'));
});

test('a campaign can go out as a designed letter: the picture is the mail, the text its description, the links buttons', async () => {
  const body = 'Hej!\n\nVi har en ny hemsida.\nhttps://www.ichiban.biz\n\nKalendern:\nhttps://www.ichiban.biz/kalender';
  const d = await (await admin('/api/admin/campaigns/preview', { subject: 'God Jul', body, letter: '/assets/img/mail/julbrev-2026-b.jpg' })).json();
  assert.match(d.html, /<img src="[^"]+\/assets\/img\/mail\/julbrev-2026-b\.jpg" alt="Hej!/);
  assert.match(d.html, /href="https:\/\/www\.ichiban\.biz\/kalender"[^>]*>ichiban\.biz\/kalender</);
  assert.match(d.html, /unsubscribe/);
  const plain = await (await admin('/api/admin/campaigns/preview', { subject: 'God Jul', body, letter: 'https://evil.example/x.jpg' })).json();
  assert.ok(!plain.html.includes('evil.example'), 'only a picture from our own mail folder is accepted');
  assert.equal((await fetch(B + '/assets/img/mail/julbrev-2026-b.jpg')).status, 200);
});

test('fixed tip amounts in kr: the website gets them, an app that only knows percentages is told "no tips"', async () => {
  await admin('/api/admin/config', { tips: { enabled: true, presets: [5, 10, 15], amounts: [8, 18, 28] } });
  const web = await (await fetch(B + '/api/config')).json();
  assert.deepEqual(web.extras.tips, { enabled: true, presets: [5, 10, 15], amounts: [8, 18, 28] });
  const oldApp = await (await fetch(B + '/api/config', { headers: { 'X-Client': 'app' } })).json();
  assert.equal(oldApp.extras.tips.enabled, false);
  const newApp = await (await fetch(B + '/api/config', { headers: { 'X-Client': 'app', 'X-App-Caps': 'tip-kr' } })).json();
  assert.equal(newApp.extras.tips.enabled, true);
  const q = await (await post('/api/quote', { items: ITEMS, tip: 18 })).json();
  assert.equal(q.tip, 18);
  await admin('/api/admin/config', { tips: { enabled: false } });
});

test('mail language: Swedish for Swedish and Nordic numbers even when the site was in English', async () => {
  for (const phone of ['0701234567', '+46 70 123 45 67', '0047 912 34 567']) {
    const o = await (await order({ lang: 'en', email: 'nordic@example.com', phone })).json();
    const raw = await findMail((r, h) => h.includes(o.id));
    assert.match(subjectOf(raw), /^Orderbekräftelse #/, phone);
    assert.ok(mailBody(raw).includes('Tack för din beställning') && mailBody(raw).includes('View this in English'), phone);
  }
});

test('fortune cookie: drawn at random, and the same guest does not get the same line twice', async () => {
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const o = await (await order({ lang: 'sv', email: 'kaka@example.com', phone: '0709998877' })).json();
    const raw = await findMail((r, h) => h.includes(o.id));
    const m = mailBody(raw).match(/”([^”]+)”/);
    assert.ok(m, 'the mail carries a fortune line');
    seen.push(m[1]);
  }
  assert.equal(new Set(seen).size, seen.length, 'six orders, six different lines');
  // a special day gets its own line: an order to be eaten on Lucia
  const src = fs.readFileSync(path.join(__dirname, '..', 'server', 'server.js'), 'utf8');
  assert.ok(src.includes("'12-13'") && src.includes('Lucia bär ljuset'), 'Lucia has a line');
});
