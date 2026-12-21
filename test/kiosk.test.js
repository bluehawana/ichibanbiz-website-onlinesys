'use strict';
// Self-service screen: device pass, orders, QR payment on the guest's phone (stand-in Stripe), Swish QR, counter.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const PORT = 4900 + Math.floor(Math.random() * 40);
const STRIPE_PORT = PORT + 50;
const B = `http://localhost:${PORT}`;
const PIN = String(1000 + crypto.randomInt(9000));
let server, tmpData, adm, pass;

// ---- stand-in Stripe: sessions are created unpaid; the test flips them to paid
const sessions = new Map();
const stripe = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const one = req.url.match(/^\/v1\/checkout\/sessions\/(cs_[a-z0-9]+)(\/expire)?$/);
    if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
      const f = new URLSearchParams(body); const id = 'cs_' + crypto.randomBytes(6).toString('hex');
      sessions.set(id, { id, url: 'https://pay.example/' + id, status: 'open', payment_status: 'unpaid', payment_intent: null, metadata: { order_id: f.get('metadata[order_id]') }, success_url: f.get('success_url'), amount: [...f.entries()].filter(([k]) => /unit_amount/.test(k)).map(([, v]) => v), customer_details: null });
      return json(200, sessions.get(id));
    }
    if (one && sessions.has(one[1])) {
      const s = sessions.get(one[1]);
      if (one[2]) s.status = 'expired';
      return json(200, s);
    }
    json(404, { error: { message: 'no such thing' } });
  });
});
const payOnPhone = (sessionId, email) => Object.assign(sessions.get(sessionId), { status: 'complete', payment_status: 'paid', payment_intent: 'pi_' + sessionId.slice(3), customer_details: { email } });

const req = (p, opts = {}) => fetch(B + p, { redirect: 'manual', ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.cookie ? { Cookie: opts.cookie } : {}) } });
const post = (p, body, cookie) => req(p, { method: 'POST', body: JSON.stringify(body), cookie });
const setCookies = (res) => (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || '']);
const kitchen = async () => (await (await req('/api/admin/orders', { cookie: adm })).json()).orders;
const order = (body) => post('/api/kiosk/orders', { serviceType: 'pickup', items: [{ id: 'edamame', qty: 2 }], pay: 'phone', ...body }, pass);

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-kiosk-'));
  await new Promise((r) => stripe.listen(STRIPE_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: PIN, SECRET: 'k'.repeat(24), RATE_LIMIT_MAX: '1000', BASE_URL: B,
      STRIPE_SECRET_KEY: 'sk_test_standin', STRIPE_API_URL: `http://localhost:${STRIPE_PORT}`, STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '',
      NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '', GOOGLE_CLIENT_ID: '', FACEBOOK_APP_ID: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  adm = setCookies(await post('/api/admin/login', { pin: PIN }))[0].split(';')[0];
});
after(() => { server.kill(); stripe.close(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('a screen takes no orders until staff start it; starting it logs that device out of the dashboard', async () => {
  assert.equal((await req('/kiosk')).status, 200);
  assert.match(await (await req('/robots.txt')).text(), /Disallow: \/kiosk/);
  assert.equal((await req('/api/kiosk/config')).status, 401);
  assert.equal((await post('/api/kiosk/orders', { items: [{ id: 'edamame', qty: 1 }] })).status, 401);
  assert.equal((await post('/api/admin/kiosk/start', {})).status, 401);
  const start = await post('/api/admin/kiosk/start', {}, adm);
  assert.equal(start.status, 200);
  const set = setCookies(start);
  pass = set.find((c) => c.startsWith('kiosk=')).split(';')[0];
  assert.match(set.find((c) => c.startsWith('kiosk=')), /HttpOnly/);
  assert.ok(set.some((c) => /^adm=;/.test(c) && /Max-Age=0/.test(c)), 'the dashboard login is removed on that device');
  const conf = await (await req('/api/kiosk/config', { cookie: pass })).json();
  assert.equal(conf.payOnPhone, true); assert.equal(conf.payAtCounter, false); assert.equal(conf.paySwish, false);
  // a started screen begins with a human cashier: it shows the menu and takes no orders
  assert.equal(conf.auto, false);
  assert.equal((await req('/auto')).status, 200, 'the screen also answers at /auto');
  assert.equal((await (await req('/api/kiosk/menu', { cookie: pass })).json()).categories.length > 0, true);
  assert.equal((await req('/api/kiosk/menu')).status, 401);
  assert.equal((await order({})).status, 403);
  // one button in the dashboard starts the auto cashier
  assert.equal((await post('/api/admin/kiosk/mode', { auto: true })).status, 401);
  const mode = await (await post('/api/admin/kiosk/mode', { auto: true }, adm)).json();
  assert.equal(mode.auto, true); assert.equal(mode.canPay, true);
  assert.equal((await (await req('/api/kiosk/config', { cookie: pass })).json()).auto, true);
  assert.equal((await req('/api/kiosk/config', { cookie: 'kiosk=' + (Date.now() + 1e9) + '.' + 'a'.repeat(64) })).status, 401);
});

test('pay on the phone: the QR link leads to the payment page, the kitchen gets the order when it is paid', async () => {
  const r = await order({ serviceType: 'dinein', name: 'Bord vid fönstret' });
  assert.equal(r.status, 201);
  const o = await r.json();
  assert.match(o.payUrl, new RegExp('^' + B + '/p/[a-f0-9]{12}$'));
  assert.equal(o.vatRate, 12, 'eat here is 12 % VAT');
  assert.ok(!(await kitchen()).some((k) => k.number === o.number), 'unpaid: the kitchen does not see it yet');
  assert.equal((await (await req(`/api/orders/${o.id}?token=${o.token}`)).json()).status, 'pending_payment');

  // the guest scans the code
  const scan = await req(new URL(o.payUrl).pathname);
  assert.equal(scan.status, 302);
  const sessionId = scan.headers.get('location').split('/').pop();
  const s = sessions.get(sessionId);
  assert.equal(s.metadata.order_id, o.id); assert.deepEqual(s.amount, [String(o.total * 100 / 2)]); // 2 × edamame, unit price in öre
  assert.match(s.success_url, /\/order\?id=/);

  // ... and pays; the screen's next status check sees it
  payOnPhone(sessionId, 'gast@example.com');
  const st = await (await req(`/api/orders/${o.id}?token=${o.token}`)).json();
  assert.equal(st.paid, true); assert.equal(st.status, 'new');
  const k = (await kitchen()).find((x) => x.number === o.number);
  assert.ok(k, 'paid: now it is in the kitchen'); assert.equal(k.paid, true); assert.equal(k.serviceType, 'dinein');
  const full = (await (await req('/api/admin/orders/all?limit=50', { cookie: adm })).json()).orders.find((x) => x.number === o.number);
  assert.equal(full.customer.email, 'gast@example.com', 'the email typed on the payment page is kept for the receipt');
  // a second scan of a paid order shows the order page, not a new payment
  assert.match((await req(new URL(o.payUrl).pathname)).headers.get('location'), /\/order\?id=/);
});

test('cancel on the screen: the order is cancelled and its payment page closed; a paid order is never cancelled', async () => {
  const o = await (await order({})).json();
  assert.equal(o.vatRate, 6, 'take away is 6 % VAT');
  const sessionId = (await req(new URL(o.payUrl).pathname)).headers.get('location').split('/').pop();
  assert.equal((await post(`/api/kiosk/orders/${o.id}/cancel`, { token: 'wrong' }, pass)).status, 404);
  const c = await (await post(`/api/kiosk/orders/${o.id}/cancel`, { token: o.token }, pass)).json();
  assert.equal(c.status, 'cancelled');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(sessions.get(sessionId).status, 'expired');
  const gone = (await kitchen()).find((k) => k.number === o.number);
  assert.ok(!gone || gone.status === 'cancelled', 'never an open order in the kitchen');

  const o2 = await (await order({})).json();
  const s2 = (await req(new URL(o2.payUrl).pathname)).headers.get('location').split('/').pop();
  payOnPhone(s2, 'sen@example.com'); // the guest pays just as the screen times out
  const c2 = await (await post(`/api/kiosk/orders/${o2.id}/cancel`, { token: o2.token }, pass)).json();
  assert.equal(c2.paid, true); assert.equal(c2.status, 'new');
});

test('pay at the counter is only offered when the owner switched it on; the order goes to the kitchen unpaid', async () => {
  assert.equal((await order({ pay: 'counter' })).status, 400);
  assert.equal((await post('/api/admin/kiosk', { payAtCounter: true }, adm)).status, 200);
  const o = await (await order({ pay: 'counter' })).json();
  assert.equal(o.payUrl, null);
  const k = (await kitchen()).find((x) => x.number === o.number);
  assert.equal(k.status, 'new'); assert.equal(k.paid, false);
  // staff take the money at the till
  assert.equal((await post(`/api/admin/orders/${o.id}/pay`, { method: 'card' }, adm)).status, 200);
});

test('Swish: a code with the company number, the exact amount and the order number; staff confirm the payment', async () => {
  assert.equal((await post('/api/admin/kiosk', { paySwish: true }, adm)).status, 200);
  assert.equal((await (await req('/api/kiosk/config', { cookie: pass })).json()).paySwish, false, 'no Swish number yet');
  assert.equal((await post('/api/admin/config', { company: { name: 'Hong Yan AB', swish: '123 327 86 11' } }, adm)).status, 200);
  const conf = await (await req('/api/kiosk/config', { cookie: pass })).json();
  assert.equal(conf.paySwish, true); assert.equal(conf.payee, 'Hong Yan AB');

  const o = await (await order({ pay: 'swish', items: [{ id: 'edamame', qty: 3 }] })).json();
  const u = new URL(o.swishUrl);
  assert.equal(u.origin + u.pathname, 'https://app.swish.nu/1/p/sw/');
  assert.equal(u.searchParams.get('sw'), '1233278611');
  assert.equal(u.searchParams.get('amt'), o.total + '.0');
  assert.equal(u.searchParams.get('msg'), 'Order ' + String(o.number).padStart(3, '0'));
  assert.equal(u.searchParams.get('edit'), null, 'amount and message are locked');
  assert.equal(o.payUrl, null); assert.equal(o.payee, 'Hong Yan AB');
  assert.ok(!(await kitchen()).some((k) => k.number === o.number), 'not in the kitchen before the guest confirms');

  assert.equal((await post(`/api/kiosk/orders/${o.id}/swished`, { token: 'wrong' }, pass)).status, 404);
  assert.equal((await post(`/api/kiosk/orders/${o.id}/swished`, { token: o.token }, pass)).status, 200);
  const k = (await kitchen()).find((x) => x.number === o.number);
  assert.equal(k.paid, false); assert.match(k.note, /SWISH .* kontrollera/);
  assert.equal((await post(`/api/admin/orders/${o.id}/pay`, { method: 'swish-manual' }, adm)).status, 200);
  assert.equal((await kitchen()).find((x) => x.number === o.number).paid, true);
});

test('the staff corner on the screen: an admin or owner code switches between human cashier and auto cashier', async () => {
  assert.equal((await post('/api/kiosk/mode', { code: PIN, auto: false })).status, 401, 'not without the screen pass');
  assert.equal((await post('/api/kiosk/mode', { code: '0000000', auto: false }, pass)).status, 401);
  assert.equal((await (await req('/api/kiosk/config', { cookie: pass })).json()).auto, true, 'a wrong code changes nothing');
  const off = await (await post('/api/kiosk/mode', { code: PIN, auto: false }, pass)).json();
  assert.equal(off.auto, false);
  assert.equal((await order({})).status, 201, 'a guest in the middle of an order may still finish it');
  assert.equal((await (await req('/api/admin/kiosk/mode', { cookie: adm })).json()).auto, false, 'the dashboard and the staff app see the same switch');
  assert.equal((await (await post('/api/kiosk/mode', { code: PIN, auto: true }, pass)).json()).auto, true);
});

test('a screen can be started on the screen itself with an admin or owner code', async () => {
  await post('/api/admin/kiosk/mode', { auto: false }, adm);
  const wrong = await post('/api/kiosk/start', { code: '0000000' });
  assert.equal(wrong.status, 401);
  assert.ok(!setCookies(wrong).some((c) => c.startsWith('kiosk=')), 'a wrong code gives no pass');
  const ok = await post('/api/kiosk/start', { code: PIN });
  assert.equal(ok.status, 200);
  const fresh = setCookies(ok).find((c) => c.startsWith('kiosk=')).split(';')[0];
  assert.equal((await (await req('/api/kiosk/config', { cookie: fresh })).json()).auto, true, 'and the auto cashier is on: the first screen asks eat here or take away');
});

test('the app on the tablet opens to run the auto cashier: a started screen switches it on', async () => {
  await post('/api/admin/kiosk/mode', { auto: false }, adm);
  assert.equal((await post('/api/kiosk/open', {})).status, 401, 'not without the screen pass');
  assert.equal((await (await req('/api/admin/kiosk/mode', { cookie: adm })).json()).auto, false);
  assert.equal((await (await post('/api/kiosk/open', {}, pass)).json()).auto, true);
});

test('lunch: inside the window lunch dishes cost the lunch price and come with one drink; outside it the menu prices apply', async () => {
  // the menu price from the website, which never shows lunch prices: the auto cashier's own menu already does when the test runs at lunchtime
  const menu0 = await (await req('/api/menu')).json();
  const regular = menu0.categories.flatMap((c) => c.items).find((i) => i.id === 'yakitori').price;
  // the lunch prices start as they stand in the cash register; this test begins from none, with the drink included
  const start = (await (await req('/api/admin/kiosk', { cookie: adm })).json()).lunch;
  assert.equal(start.prices.yakitori, 125); assert.equal(start.prices['sushi-10'], 115); assert.equal(start.drinkPrice, 12);
  assert.ok(start.freeDrinks.includes('loka-citron') && !start.freeDrinks.includes('coca-cola') && start.drinks.includes('fanta') && !start.drinks.includes('lattol'), 'Loka and Nygårda are included, Coca-Cola and Fanta cost extra');
  const none = await (await post('/api/admin/kiosk/lunch', { drinkPrice: 0, prices: Object.fromEntries(Object.keys(start.prices).map((id) => [id, null])) }, adm)).json();
  assert.deepEqual(none.lunch.prices, {}); assert.equal(none.lunch.active, false, 'no lunch prices: nothing happens');
  // every day, all day, so the test does not depend on the clock
  const allDay = { enabled: true, redDays: true, days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', to: '23:59', prices: { yakitori: regular - 30 }, drinks: ['loka-citron', 'coca-cola'] };
  assert.equal((await post('/api/admin/kiosk/lunch', allDay)).status, 401);
  assert.equal((await post('/api/admin/kiosk/lunch', { from: '14:00', to: '11:30' }, adm)).status, 400);
  assert.equal((await post('/api/admin/kiosk/lunch', { prices: { 'no-such-dish': 50 } }, adm)).status, 400);
  const saved = await (await post('/api/admin/kiosk/lunch', allDay, adm)).json();
  assert.deepEqual(saved.lunch.prices, { yakitori: regular - 30 }); assert.equal(saved.lunch.active, true);

  const menu = await (await req('/api/kiosk/menu', { cookie: pass })).json();
  const dish = menu.categories.flatMap((c) => c.items).find((i) => i.id === 'yakitori');
  assert.equal(dish.price, regular - 30); assert.equal(dish.was, regular); assert.equal(dish.lunch, true);
  assert.deepEqual(menu.lunch.drinks, ['loka-citron', 'coca-cola']);
  const web = await (await req('/api/menu')).json();
  assert.equal(web.categories.flatMap((c) => c.items).find((i) => i.id === 'yakitori').price, regular, 'the website and the app keep the menu price');

  const items = [{ id: 'yakitori', qty: 2, drink: 'coca-cola' }, { id: 'edamame', qty: 1, drink: 'coca-cola' }, { id: 'yakitori', qty: 1, drink: 'redbull' }];
  const edamame = web.categories.flatMap((c) => c.items).find((i) => i.id === 'edamame').price;
  assert.equal((await order({ pay: 'counter', items, expect: 3 * regular + edamame })).status, 409, 'the screen showed other prices: the guest looks again');
  const o = await (await order({ pay: 'counter', items, expect: 3 * (regular - 30) + edamame })).json();
  assert.equal(o.total, 3 * (regular - 30) + edamame);
  const k = (await kitchen()).find((x) => x.number === o.number);
  assert.deepEqual(k.lines.map((l) => [l.id, l.qty, l.lineTotal]), [['yakitori', 2, 2 * (regular - 30)], ['coca-cola', 2, 0], ['edamame', 1, edamame], ['yakitori', 1, regular - 30]],
    'one drink per lunch dish, none with other dishes, and only drinks from the list');
  assert.match(k.lines[1].name, /ingår i lunchen/);

  // paid on the phone: the free drink is not a line at the payment page
  const o2 = await (await order({ items: [{ id: 'yakitori', qty: 1, drink: 'loka-citron' }] })).json();
  const sessionId = (await req(new URL(o2.payUrl).pathname)).headers.get('location').split('/').pop();
  assert.deepEqual(sessions.get(sessionId).amount, [String((regular - 30) * 100)]);

  // the register's way: Loka comes with the lunch, Coca-Cola costs 12 kr
  assert.equal((await post('/api/admin/kiosk/lunch', { drinkPrice: 12 }, adm)).status, 200);
  assert.deepEqual((await (await req('/api/kiosk/menu', { cookie: pass })).json()).lunch.drinkPrices, { 'loka-citron': 0, 'coca-cola': 12 });
  assert.equal((await (await order({ pay: 'counter', items: [{ id: 'yakitori', qty: 1, drink: 'loka-citron' }], expect: regular - 30 })).json()).total, regular - 30);
  const o3 = await (await order({ pay: 'counter', items: [{ id: 'yakitori', qty: 2, drink: 'coca-cola' }], expect: 2 * (regular - 30 + 12) })).json();
  assert.equal(o3.total, 2 * (regular - 30 + 12));
  const k3 = (await kitchen()).find((x) => x.number === o3.number);
  assert.deepEqual(k3.lines.map((l) => [l.id, l.qty, l.lineTotal]), [['yakitori', 2, 2 * (regular - 30)], ['coca-cola', 2, 24]]);
  assert.match(k3.lines[1].name, /lunchdryck/);

  // the register's lunch dishes the menu does not have: first on the screen at lunch, never on the website, gone after lunch
  const lm = await (await req('/api/kiosk/menu', { cookie: pass })).json();
  assert.deepEqual(lm.categories.map((c) => c.id), ['sushi-combo', 'veg-sushi', 'varmratter', 'nigiri-combo', 'nigiri-styckvis', 'lunch-byten', 'dryck', 'extra'], 'at lunch the screen shows the lunch menu and nothing else');
  assert.deepEqual(lm.categories[0].items.map((i) => [i.id, i.price]), [['lunch-sushi-6', 89], ['lunch-sushi-14', 155]]);
  assert.deepEqual(lm.categories[2].items.map((i) => i.id), ['yakitori'], 'only the dishes with a lunch price');
  assert.ok(!web.categories.some((c) => c.id.startsWith('lunch')));
  const o4 = await (await order({ pay: 'counter', items: [{ id: 'lunch-sushi-14', qty: 1, drink: 'coca-cola' }, { id: 'byte-rullar-fisk', qty: 2, drink: 'coca-cola' }], expect: 155 + 12 + 10 })).json();
  assert.equal(o4.total, 177, 'the dish, its lunch drink, two swaps; a swap takes no drink');
  assert.equal((await post('/api/orders', { items: [{ id: 'lunch-sushi-14', qty: 1 }] })).status, 400, 'not on the website');

  // lunch is over
  assert.equal((await post('/api/admin/kiosk/lunch', { days: [] }, adm)).status, 200);
  const after = await (await order({ pay: 'counter', items: [{ id: 'yakitori', qty: 1, drink: 'coca-cola' }] })).json();
  assert.equal(after.total, regular);
  assert.equal((await kitchen()).find((x) => x.number === after.number).lines.length, 1);
  assert.equal((await order({ pay: 'counter', items: [{ id: 'lunch-sushi-14', qty: 1 }] })).status, 400, 'a lunch dish is not sold after lunch');
  assert.deepEqual((await (await req('/api/kiosk/menu', { cookie: pass })).json()).categories.map((c) => c.id), web.categories.map((c) => c.id), 'after lunch: the website\'s menu');
  // taking a lunch price away
  assert.deepEqual((await (await post('/api/admin/kiosk/lunch', { prices: { yakitori: null } }, adm)).json()).lunch.prices, {});
});

test('card on the reader: offered when switched on; the order reaches the kitchen when the app reports Zettle\'s payment', async () => {
  assert.equal((await (await req('/api/kiosk/config', { cookie: pass })).json()).payOnReader, false, 'off unless the owner switches it on: guests pay on their own phone with the QR code');
  assert.equal((await post('/api/admin/kiosk', { payOnReader: false }, adm)).status, 200);
  assert.equal((await order({ pay: 'reader' })).status, 400);
  assert.equal((await post('/api/admin/kiosk', { payOnReader: true }, adm)).status, 200);
  assert.equal((await (await req('/api/kiosk/config', { cookie: pass })).json()).payOnReader, true);
  const o = await (await order({ pay: 'reader' })).json();
  assert.equal(o.payUrl, null);
  assert.ok(!(await kitchen()).some((k) => k.number === o.number), 'unpaid: not in the kitchen');
  const paid = { token: o.token, amount: o.total * 100, reference: 'ref-1', transactionId: 'tx-1', referenceNumber: 'ABC123', cardType: 'VISA', maskedPan: '**** 1234' };
  assert.equal((await post(`/api/kiosk/orders/${o.id}/reader-paid`, paid)).status, 401, 'only from the started screen');
  assert.equal((await post(`/api/kiosk/orders/${o.id}/reader-paid`, { ...paid, token: 'wrong' }, pass)).status, 404);
  assert.equal((await post(`/api/kiosk/orders/${o.id}/reader-paid`, { ...paid, amount: 100 }, pass)).status, 409, 'another amount than the order');
  assert.equal((await post(`/api/kiosk/orders/${o.id}/reader-paid`, paid, pass)).status, 200);
  assert.equal((await post(`/api/kiosk/orders/${o.id}/reader-paid`, paid, pass)).status, 200, 'reporting twice does no harm');
  const k = (await kitchen()).find((x) => x.number === o.number);
  assert.equal(k.paid, true); assert.equal(k.status, 'new'); assert.equal(k.paymentMethod, 'card'); assert.match(k.note, /Zettle ABC123/);
  // an order of another kind cannot be marked paid this way, and a cancelled one stays cancelled
  const phone = await (await order({})).json();
  assert.equal((await post(`/api/kiosk/orders/${phone.id}/reader-paid`, { ...paid, token: phone.token }, pass)).status, 404);
  const gone = await (await order({ pay: 'reader' })).json();
  await post(`/api/kiosk/orders/${gone.id}/cancel`, { token: gone.token }, pass);
  assert.equal((await post(`/api/kiosk/orders/${gone.id}/reader-paid`, { ...paid, token: gone.token, amount: gone.total * 100 }, pass)).status, 409);
});

test('sold-out dishes, an empty cart and a paused restaurant are refused; "switch off all screens" ends every pass', async () => {
  assert.equal((await order({ items: [] })).status, 400);
  await post('/api/admin/menu/item', { id: 'edamame', soldOut: true }, adm);
  assert.equal((await order({})).status, 400);
  await post('/api/admin/menu/item', { id: 'edamame', soldOut: false }, adm);
  await post('/api/admin/pause', { paused: true, message: 'Stängt för dagen' }, adm);
  assert.equal((await order({})).status, 503);
  await post('/api/admin/pause', { paused: false }, adm);
  assert.equal((await order({})).status, 201);
  assert.equal((await post('/api/admin/kiosk', { stopAll: true }, adm)).status, 200);
  assert.equal((await req('/api/kiosk/config', { cookie: pass })).status, 401);
  assert.equal((await order({})).status, 401);
});

test("the morning check's own order goes through Stripe and leaves nothing behind", async () => {
  const key = crypto.createHmac('sha256', 'k'.repeat(24)).update('morning-check').digest('hex');
  const call = (k) => fetch(B + '/api/health/order-test', { method: 'POST', headers: k ? { 'X-Health-Check': k } : {} });
  assert.equal((await call()).status, 404, 'nobody else can call it');
  assert.equal((await call('x'.repeat(64))).status, 404);
  const read = (f) => { try { return fs.readFileSync(path.join(tmpData, f), 'utf8'); } catch { return ''; } };
  const before = { orders: JSON.parse(read('orders.json') || '[]').length, counter: read('order-counter.json'), kitchen: (await kitchen()).length, sessions: sessions.size };
  const r = await (await call(key)).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.total > 0 && r.dish && r.pickup);
  assert.equal(sessions.size, before.sessions + 1, 'a real payment page was asked for');
  assert.equal([...sessions.values()].pop().status, 'expired', 'and closed again');
  assert.equal(JSON.parse(read('orders.json') || '[]').length, before.orders, 'the order is gone');
  assert.equal(read('order-counter.json'), before.counter, 'no order number was used up');
  assert.equal((await kitchen()).length, before.kitchen, 'the kitchen never saw it');
  // while ordering is paused the check does not try
  await post('/api/admin/pause', { paused: true }, adm);
  assert.match((await (await call(key)).json()).skipped, /paused/);
  await post('/api/admin/pause', { paused: false }, adm);
});
