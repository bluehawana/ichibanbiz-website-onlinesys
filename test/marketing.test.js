// Customers + marketing module: accounts, contact form, newsletter, campaigns, WhatsApp links.
// Boots the real server on its own port with an isolated data dir: node --test test/*.test.js
'use strict';

const { test, before, after } = require('node:test');

// test credentials are generated per run: nothing credential-like is written in the repository
const TEST_PIN = String(1000 + require('node:crypto').randomInt(9000));
const TEST_SECRET = require('node:crypto').randomBytes(12).toString('hex');

// passwords are made up at run time: no credential-looking literals in the repository
const rnd = () => require('node:crypto').randomBytes(9).toString('hex');
const PW1 = rnd(), PW2 = rnd(), PW3 = rnd(), PW4 = rnd(), PW_WRONG = rnd();
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 4300 + Math.floor(Math.random() * 50);
const B = `http://localhost:${PORT}`;
let server, tmpData, adminCookie, PICK;

const readData = (f) => JSON.parse(fs.readFileSync(path.join(tmpData, f), 'utf8'));
const withEmail = (p, body) => (p === '/api/orders' && body && !('email' in body) ? { email: 'gast@example.com', ...body } : body); // web orders need an email
const post = (p, body, cookie) => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(withEmail(p, body)) });
const get = (p, cookie) => fetch(B + p, { headers: cookie ? { Cookie: cookie } : {} });
const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-mkt-'));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: TEST_PIN, SECRET: TEST_SECRET, RATE_LIMIT_MAX: '1000', BASE_URL: B,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '',
      ELKS_API_USER: '', ELKS_API_PASSWORD: '', SWISH_PAYEE_ALIAS: '', WHATSAPP_TOKEN: '', WHATSAPP_PHONE_ID: '', WHATSAPP_TEMPLATE_READY: '', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', FACEBOOK_APP_ID: '', FACEBOOK_APP_SECRET: '' },
    stdio: 'ignore',
  });
  for (let i = 0; ; i++) {
    try { if ((await fetch(B + '/api/config')).ok) break; } catch {}
    if (i > 60) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  adminCookie = cookieOf(await post('/api/admin/login', { pin: TEST_PIN }));
  const ps = await (await fetch(B + '/api/pickup-slots')).json();
  const day = ps.days[ps.days.length - 1];
  PICK = { date: day.date, time: day.slots[Math.floor(day.slots.length / 3)] };
});
after(() => { server.kill(); fs.rmSync(tmpData, { recursive: true, force: true }); });

const ACC = { email: 'Anna.Test@Example.com', password: PW1, name: 'Anna Test', phone: '070-111 22 33', marketing: true };
let session;

test('pages /konto and /kontakt are served', async () => {
  for (const p of ['/konto', '/kontakt']) {
    const r = await fetch(B + p);
    assert.equal(r.status, 200, p);
    assert.match(await r.text(), /<main id="main">/);
  }
});

test('register -> session -> me -> logout', async () => {
  const r = await post('/api/account/register', ACC);
  assert.equal(r.status, 201);
  const setCookie = r.headers.get('set-cookie');
  assert.match(setCookie, /^acct=/); assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Lax/);
  session = cookieOf(r);
  const body = await r.json();
  assert.equal(body.account.email, 'anna.test@example.com'); // lowercased
  assert.equal(body.account.marketing, true);
  assert.ok(!JSON.stringify(body).includes('passHash'));

  const me = await get('/api/account/me', session);
  assert.equal(me.status, 200);
  const data = await me.json();
  assert.equal(data.account.name, 'Anna Test');
  assert.deepEqual(data.orders, []);
  assert.ok(data.points === null || typeof data.points === 'number' || typeof data.points === 'object'); // null without a loyalty service
  for (const secret of ['passHash', 'resetToken', 'verifyToken']) assert.ok(!(secret in data.account), secret);

  assert.equal((await get('/api/account/me')).status, 401);
  const out = await post('/api/account/logout', {}, session);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);

  // the password is stored hashed with a salt, never in clear
  const stored = readData('accounts.json')[0];
  assert.match(stored.passHash, /^[0-9a-f]{32}:[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(stored).includes(ACC.password));
});

test('login: wrong password and unknown email give the same answer', async () => {
  const a = await post('/api/account/login', { email: ACC.email, password: PW_WRONG });
  const b = await post('/api/account/login', { email: 'nobody@example.com', password: PW_WRONG });
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.equal((await a.json()).error, (await b.json()).error);
  const ok = await post('/api/account/login', { email: 'anna.test@example.com', password: ACC.password });
  assert.equal(ok.status, 200);
  session = cookieOf(ok);
});

test('register: duplicate email, short password and bad email are refused', async () => {
  const dup = await post('/api/account/register', { ...ACC, email: 'ANNA.test@example.com' });
  assert.equal(dup.status, 400);
  assert.ok(!dup.headers.get('set-cookie'));
  assert.equal(readData('accounts.json').length, 1);
  assert.equal((await post('/api/account/register', { ...ACC, email: 'b@example.com', password: 'x'.repeat(4) })).status, 400);
  assert.equal((await post('/api/account/register', { ...ACC, email: 'not-an-email' })).status, 400);
});

test('a tampered or forged session cookie is rejected', async () => {
  const [id, exp, mac] = session.replace('acct=', '').split('.');
  const flipped = mac.slice(0, -1) + (mac.endsWith('0') ? '1' : '0');
  assert.equal((await get('/api/account/me', `acct=${id}.${exp}.${flipped}`)).status, 401);
  assert.equal((await get('/api/account/me', `acct=${id}.${Number(exp) + 1000}.${mac}`)).status, 401); // expiry is signed
  assert.equal((await get('/api/account/me', `acct=${id}.${exp}`)).status, 401);
  assert.equal((await get('/api/account/me', session)).status, 200);
});

test('update profile; password change needs the current one and signs other sessions out', async () => {
  const up = await post('/api/account/update', { name: 'Anna Andersson', phone: '0702223344' }, session);
  assert.equal(up.status, 200);
  assert.equal((await up.json()).account.name, 'Anna Andersson');
  assert.equal((await post('/api/account/update', { name: 'X' }, session)).status, 400);
  assert.equal((await post('/api/account/update', { newPassword: PW2, currentPassword: PW_WRONG }, session)).status, 403);
  const old = session;
  const ch = await post('/api/account/update', { newPassword: PW2, currentPassword: ACC.password }, session);
  assert.equal(ch.status, 200);
  session = cookieOf(ch);
  assert.equal((await get('/api/account/me', old)).status, 401);
  assert.equal((await get('/api/account/me', session)).status, 200);
  assert.equal((await post('/api/account/login', { email: ACC.email, password: ACC.password })).status, 401);
  assert.equal((await post('/api/account/login', { email: ACC.email, password: PW2 })).status, 200);
  assert.equal((await post('/api/account/update', { name: 'Hacker' })).status, 401);
});

test('forgot always answers ok; reset works once with the token and proves the mailbox', async () => {
  const unknown = await post('/api/account/forgot', { email: 'nobody@example.com' });
  const known = await post('/api/account/forgot', { email: ACC.email });
  assert.equal(unknown.status, 200); assert.equal(known.status, 200);
  assert.deepEqual(await unknown.json(), await known.json());
  const token = readData('accounts.json')[0].resetToken;
  assert.match(token, /^[0-9a-f]{48}$/);
  assert.equal((await post('/api/account/reset', { token: 'f'.repeat(48), password: PW3 })).status, 400);
  assert.equal((await post('/api/account/reset', { token, password: 'x'.repeat(4) })).status, 400);
  const r = await post('/api/account/reset', { token, password: PW3 });
  assert.equal(r.status, 200);
  const old = session; session = cookieOf(r);
  assert.equal((await r.json()).account.emailVerified, true);
  assert.equal((await get('/api/account/me', old)).status, 401);
  assert.equal((await post('/api/account/reset', { token, password: PW4 })).status, 400); // single use
  assert.ok(!('resetToken' in readData('accounts.json')[0]));
});

test('orders: only the account\'s own orders show up — never somebody else\'s by phone number', async () => {
  const order = (body) => post('/api/orders', { pickupDate: PICK.date, pickupTime: PICK.time, items: [{ id: 'edamame', qty: 2 }], ...body });
  // a guest order with the account's (verified) email, and one from a stranger sharing only the phone number
  const mine = await order({ name: 'Anna Andersson', phone: '0709998877', email: 'anna.test@example.com' });
  assert.equal(mine.status, 201);
  const other = await order({ name: 'Någon Annan', phone: '0702223344', email: 'annan@example.com' });
  assert.equal(other.status, 201);
  const me = await (await get('/api/account/me', session)).json();
  assert.equal(me.orders.length, 1);
  assert.equal(me.orders[0].lines[0].id, 'edamame');
  assert.ok(me.orders[0].id && me.orders[0].token);
  const page = await fetch(`${B}/api/orders/${me.orders[0].id}?token=${me.orders[0].token}`);
  assert.equal(page.status, 200);
});

test('contact form: stored, honeypot dropped, inbox needs the admin login', async () => {
  const good = await post('/api/contact', { name: 'Kalle Kund', email: 'kalle@example.com', phone: '0701234567', subject: 'Catering', message: 'Hej!\nKan ni leverera 40 bitar på fredag?' });
  assert.equal(good.status, 201);
  const bot = await post('/api/contact', { name: 'Bot', email: 'bot@example.com', message: 'Buy cheap pills now', website: 'http://spam.example' });
  assert.equal(bot.status, 201);
  assert.equal((await post('/api/contact', { name: 'K', email: 'kalle@example.com', message: 'Hej hej hej' })).status, 400);
  assert.equal((await post('/api/contact', { name: 'Kalle', email: 'kalle@', message: 'Hej hej hej' })).status, 400);
  assert.equal((await post('/api/contact', { name: 'Kalle', email: 'kalle@example.com', message: '' })).status, 400);

  assert.equal((await get('/api/admin/messages')).status, 401);
  const inbox = await (await get('/api/admin/messages', adminCookie)).json();
  assert.equal(inbox.messages.length, 1);
  assert.equal(inbox.unread, 1);
  assert.equal(inbox.messages[0].subject, 'Catering');
  assert.match(inbox.messages[0].message, /Hej!\nKan ni/); // line breaks survive
  const id = inbox.messages[0].id;
  assert.equal((await post(`/api/admin/messages/${id}`, { status: 'read' }, adminCookie)).status, 200);
  assert.equal((await (await get('/api/admin/messages', adminCookie)).json()).unread, 0);
  assert.equal((await post(`/api/admin/messages/${id}`, { status: 'read' })).status, 401);
  assert.equal((await fetch(`${B}/api/admin/messages/${id}`, { method: 'DELETE', headers: { Cookie: adminCookie } })).status, 200);
  assert.equal((await (await get('/api/admin/messages', adminCookie)).json()).messages.length, 0);
});

test('newsletter: subscribe is idempotent; the emailed link unsubscribes only on confirm', async () => {
  // the account opted in at registration
  assert.ok(readData('subscribers.json').some((s) => s.email === 'anna.test@example.com' && s.source === 'account'));
  for (let i = 0; i < 2; i++) assert.equal((await post('/api/newsletter/subscribe', { email: 'Nyhet@Example.com', lang: 'en' })).status, 201);
  assert.equal((await post('/api/newsletter/subscribe', { email: 'nope' })).status, 400);
  let subs = readData('subscribers.json');
  assert.equal(subs.filter((s) => s.email === 'nyhet@example.com').length, 1);
  const token = subs.find((s) => s.email === 'nyhet@example.com').token;

  const list = await (await get('/api/admin/subscribers', adminCookie)).json();
  assert.equal(list.active, 2);
  assert.ok(!JSON.stringify(list).includes(token)); // tokens never leave the server
  assert.equal((await get('/api/admin/subscribers')).status, 401);

  const page = await fetch(`${B}/unsubscribe?t=${token}`);
  assert.equal(page.status, 200);
  assert.ok(!readData('subscribers.json').find((s) => s.token === token).unsubscribedAt, 'opening the link alone must not unsubscribe');
  const done = await fetch(`${B}/unsubscribe`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 't=' + token });
  assert.equal(done.status, 200);
  assert.ok(readData('subscribers.json').find((s) => s.token === token).unsubscribedAt);
  assert.equal((await fetch(`${B}/unsubscribe?t=${'0'.repeat(36)}`)).status, 404);
  assert.equal((await (await get('/api/admin/subscribers', adminCookie)).json()).active, 1);

  // subscribing again re-activates the same record
  await post('/api/newsletter/subscribe', { email: 'nyhet@example.com' });
  subs = readData('subscribers.json');
  assert.equal(subs.filter((s) => s.email === 'nyhet@example.com').length, 1);
  assert.ok(!subs.find((s) => s.email === 'nyhet@example.com').unsubscribedAt);

  const csv = await get('/api/admin/subscribers/export.csv', adminCookie);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(await csv.text(), /nyhet@example\.com/);
  assert.equal((await get('/api/admin/subscribers/export.csv')).status, 401);

  // the account's own switch follows
  await post('/api/account/update', { marketing: false }, session);
  assert.ok(readData('subscribers.json').find((s) => s.email === 'anna.test@example.com').unsubscribedAt);
});

test('campaigns: preview escapes staff input; sending is refused while email is not configured', async () => {
  const pre = await post('/api/admin/campaigns/preview', { subject: 'Ny meny <b>', body: 'Hej!\n\nSe https://ichiban.biz/meny nu.\n<script>alert(1)</script>' }, adminCookie);
  assert.equal(pre.status, 200);
  const html = (await pre.json()).html;
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<a href="https:\/\/ichiban\.biz\/meny"/);
  assert.match(html, /unsubscribe/);
  assert.match(html, /Södra Vägen 91/);
  assert.equal((await post('/api/admin/campaigns/preview', { subject: 'x', body: 'y' })).status, 401);

  const send = await post('/api/admin/campaigns/send', { subject: 'Ny meny i december', body: 'Hej! Nu finns vinterns nya rätter på menyn.' }, adminCookie);
  assert.equal(send.status, 400);
  assert.match((await send.json()).error, /E-post/);
  const tst = await post('/api/admin/campaigns/test', { subject: 'Ny meny i december', body: 'Hej! Nu finns vinterns nya rätter på menyn.', to: 'x@example.com' }, adminCookie);
  assert.equal(tst.status, 400);
  const hist = await (await get('/api/admin/campaigns', adminCookie)).json();
  assert.equal(hist.mailConfigured, false);
  assert.deepEqual(hist.campaigns, []);
});

test('customers list: accounts and guests, guest orders grouped by phone number', async () => {
  const order = (body) => post('/api/orders', { pickupDate: PICK.date, pickupTime: PICK.time, items: [{ id: 'kimchi', qty: 1 }], ...body });
  assert.equal((await order({ name: 'Gäst Gustav', phone: '073-555 66 77', email: 'gustav@example.com' })).status, 201);
  assert.equal((await order({ name: 'Gustav G', phone: '+46735556677', email: 'gustav@example.com' })).status, 201);
  assert.equal((await get('/api/admin/customers')).status, 401);
  const all = await (await get('/api/admin/customers', adminCookie)).json();
  const gustav = all.customers.filter((c) => c.phone.replace(/\D/g, '').endsWith('735556677'));
  assert.equal(gustav.length, 1, 'two spellings of one number are one customer');
  assert.equal(gustav[0].orders, 2);
  assert.equal(gustav[0].spent, 98);
  assert.equal(gustav[0].hasAccount, false);
  assert.equal(gustav[0].email, 'gustav@example.com');
  const anna = all.customers.find((c) => c.email === 'anna.test@example.com');
  assert.equal(anna.hasAccount, true);
  assert.ok(!JSON.stringify(all).includes('passHash'));
  const found = await (await get('/api/admin/customers?q=gustav', adminCookie)).json();
  assert.equal(found.customers.length, 1);

  // staff can hand out a temporary password when email is not available
  const reset = await post(`/api/admin/customers/${anna.id}/reset-password`, {}, adminCookie);
  assert.equal(reset.status, 200);
  const { tempPassword } = await reset.json();
  assert.ok(tempPassword.length >= 8);
  assert.equal((await get('/api/account/me', session)).status, 401); // old sessions end
  const login = await post('/api/account/login', { email: ACC.email, password: tempPassword });
  assert.equal(login.status, 200);
  session = cookieOf(login);
  assert.equal((await post(`/api/admin/customers/${gustav[0].id}/reset-password`, {}, adminCookie)).status, 404);
});

test('import customers from another system: no duplicates, newsletter only for those who subscribed there', async () => {
  const imp = (rows) => post('/api/admin/customers/import', { rows, source: 'wix' }, adminCookie);
  assert.equal((await post('/api/admin/customers/import', { rows: [] })).status, 401);
  const r1 = await (await imp([
    { name: 'Wilma Wix', email: 'Wilma@Example.com', phone: '070-111 22 33', subscribed: true },
    { name: 'Olle Utan', email: '', phone: '0702223344', subscribed: false },
    { name: 'Bara Mejl', email: 'bara@example.com', phone: '' },
    { name: 'Ingenting', email: 'inte-en-adress', phone: '12' },
    { name: 'Wilma igen', email: 'wilma@example.com', phone: '' },
  ])).json();
  assert.deepEqual({ a: r1.added, u: r1.updated, s: r1.skipped }, { a: 3, u: 0, s: 2 });
  // the same file again adds nobody; a known person with a new detail is completed
  const r2 = await (await imp([{ name: 'Wilma Wix', email: 'wilma@example.com', phone: '0701112233' }, { name: 'Bara Mejl', email: 'bara@example.com', phone: '0703334455' }])).json();
  assert.deepEqual({ a: r2.added, u: r2.updated, s: r2.skipped }, { a: 0, u: 1, s: 1 });

  let all = (await (await get('/api/admin/customers', adminCookie)).json()).customers;
  const wilma = all.find((c) => c.email === 'wilma@example.com');
  assert.equal(wilma.imported, true); assert.equal(wilma.hasAccount, false); assert.equal(wilma.marketing, true); assert.equal(wilma.orders, 0);
  assert.equal(all.find((c) => c.email === 'bara@example.com').marketing, false, 'not a subscriber there, not one here');
  assert.equal(all.find((c) => c.email === 'bara@example.com').phone, '0703334455');
  const subs = await (await get('/api/admin/subscribers', adminCookie)).json();
  assert.ok(subs.subscribers.some((x) => x.email === 'wilma@example.com')); assert.ok(!subs.subscribers.some((x) => x.email === 'bara@example.com'));

  // an order from an imported customer lands on the same row, with the imported name kept
  const o = await post('/api/orders', { name: 'Wilma W', phone: '+46 70 111 22 33', email: 'annan@example.com', pickupDate: PICK.date, pickupTime: PICK.time, items: [{ id: 'kimchi', qty: 1 }] });
  assert.equal(o.status, 201);
  all = (await (await get('/api/admin/customers', adminCookie)).json()).customers;
  const rows = all.filter((c) => c.phone.replace(/\D/g, '').endsWith('701112233'));
  assert.equal(rows.length, 1); assert.equal(rows[0].orders, 1); assert.equal(rows[0].name, 'Wilma Wix');

  const csv = await get('/api/admin/customers/export.csv', adminCookie);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  const text = await csv.text();
  assert.match(text, /Wilma Wix;070-111 22 33;wilma@example.com;Importerad;Ja;1;/);
  assert.equal((await get('/api/admin/customers/export.csv')).status, 401);

  // erasing an imported contact takes the newsletter record with it
  const del = await fetch(B + '/api/admin/customers/contact/' + wilma.id.slice(2), { method: 'DELETE', headers: { Cookie: adminCookie } });
  assert.equal(del.status, 200);
  const subs2 = await (await get('/api/admin/subscribers', adminCookie)).json();
  assert.ok(!subs2.subscribers.some((x) => x.email === 'wilma@example.com'));
});

test('whatsapp link: Swedish mobile becomes 46…, message carries the order number', async () => {
  const r = await post('/api/orders', { name: 'Wanda W', phone: '070-123 45 67', pickupDate: PICK.date, pickupTime: PICK.time, items: [{ id: 'edamame', qty: 1 }], lang: 'en' });
  const { id, number } = await r.json();
  assert.equal((await get(`/api/admin/whatsapp-link?orderId=${id}`)).status, 401);
  const res = await (await get(`/api/admin/whatsapp-link?orderId=${id}&kind=ready`, adminCookie)).json();
  assert.match(res.link, /^https:\/\/wa\.me\/46701234567\?text=/);
  const text = decodeURIComponent(res.link.split('text=')[1]);
  assert.match(text, new RegExp('#' + String(number).padStart(3, '0')));
  assert.match(text, /ready for pickup/); // the order was placed in English
  assert.equal(res.auto, false);
  const acc = await (await get(`/api/admin/whatsapp-link?orderId=${id}&kind=accepted`, adminCookie)).json();
  assert.match(decodeURIComponent(acc.link), /received your order/);
  assert.equal((await get('/api/admin/whatsapp-link?orderId=nope', adminCookie)).status, 404);
});

test('delete account: needs the password, removes the account and its newsletter record', async () => {
  assert.equal((await post('/api/account/delete', { password: 'fel' }, session)).status, 403);
  const me = await (await get('/api/account/me', session)).json();
  await post('/api/account/update', { marketing: true }, session);
  const current = (await post('/api/admin/customers/' + me.account.id + '/reset-password', {}, adminCookie));
  const { tempPassword } = await current.json();
  const login = await post('/api/account/login', { email: ACC.email, password: tempPassword });
  session = cookieOf(login);
  const del = await post('/api/account/delete', { password: tempPassword }, session);
  assert.equal(del.status, 200);
  assert.equal((await get('/api/account/me', session)).status, 401);
  assert.equal(readData('accounts.json').length, 0);
  assert.ok(!readData('subscribers.json').some((s) => s.email === 'anna.test@example.com'));
  assert.equal((await post('/api/account/login', { email: ACC.email, password: tempPassword })).status, 401);
});
