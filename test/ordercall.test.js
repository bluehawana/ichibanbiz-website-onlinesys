'use strict';
// The phone call for a new order: an order from a guest rings the restaurant's phone once through 46elks,
// and a text goes to the cashier's mobile if nobody accepts it;
// an order the staff typed in does not, and without a number nothing is called.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const PORT = 5400 + Math.floor(Math.random() * 40);
const ELKS_PORT = PORT + 100;
const B = `http://localhost:${PORT}`;
const PIN = '640218';
let server, tmpData, PICK;
const calls = [], texts = [];
const elks = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c));
  req.on('end', () => {
    (req.url.endsWith('/sms') ? texts : calls).push({ auth: req.headers.authorization, ...Object.fromEntries(new URLSearchParams(body)) });
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id: 'c1', state: 'ongoing' }));
  });
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const order = (name) => fetch(B + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name, phone: '0701234567', email: 'a@example.com', pickupDate: PICK.date, pickupTime: PICK.time, items: [{ id: 'edamame', qty: 1 }] }) });

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-call-'));
  await new Promise((r) => elks.listen(ELKS_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: PIN, SECRET: 'c'.repeat(24), RATE_LIMIT_MAX: '1000', BASE_URL: B,
      ELKS_API_URL: `http://localhost:${ELKS_PORT}/a1/calls`, ELKS_SMS_URL: `http://localhost:${ELKS_PORT}/a1/sms`, ORDER_SMS_TO: '072-000 00 00', ELKS_API_USER: 'u1', ELKS_API_PASSWORD: 'p1', ORDER_CALL_TO: '031-83 17 86', ORDER_CALL_FROM: '+46700000000',
      ORDER_CALL_DELAY_MS: '300', ORDER_CALL_AGAIN_MS: '400', ORDER_CALL_GAP_MS: '100',
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '', GOOGLE_CLIENT_ID: '', FACEBOOK_APP_ID: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await wait(100); }
  const ps = await (await fetch(B + '/api/pickup-slots')).json();
  const day = ps.days[ps.days.length - 1];
  PICK = { date: day.date, time: day.slots[Math.floor(day.slots.length / 2)] };
});
after(() => { server.kill(); elks.close(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('a guest order rings the restaurant once; still not accepted: one text to the mobile, no second call', async () => {
  const r = await order('Ring Test');
  assert.equal(r.status, 201);
  await wait(150);
  assert.equal(calls.length, 0, 'the tablet alarm gets the first minute');
  await wait(300);
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c.to, '+4631831786'); assert.equal(c.from, '+46700000000');
  assert.equal(c.auth, 'Basic ' + Buffer.from('u1:p1').toString('base64'));
  assert.deepEqual(JSON.parse(c.voice_start), { play: `${B}/assets/audio/order-call.wav` });
  const audio = await fetch(JSON.parse(c.voice_start).play);
  assert.equal(audio.status, 200, 'the message 46elks will fetch is really there');
  assert.equal(texts.length, 0);
  await wait(500);
  assert.equal(calls.length, 1, 'no second call');
  assert.equal(texts.length, 1);
  assert.equal(texts[0].to, '+46720000000'); assert.match(texts[0].message, /#\d{3}/);
  await wait(500);
  assert.equal(texts.length, 1, 'and only one text');
});

test('an order the staff typed in themselves does not ring', async () => {
  const login = await (await fetch(B + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app' }, body: JSON.stringify({ pin: PIN }) })).json();
  const before = calls.length;
  const o = await fetch(B + '/api/admin/orders/manual', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app', 'X-Session': login.session }, body: JSON.stringify({ source: 'manual', items: [{ id: 'edamame', qty: 1 }], paymentMethod: 'pickup', name: 'Staff' }) });
  assert.equal(o.status, 201);
  const t0 = texts.length;
  await wait(700);
  assert.equal(calls.length, before); assert.equal(texts.length, t0);
});

test('an order accepted on the tablet in time costs no call and no text', async () => {
  const login = await (await fetch(B + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app' }, body: JSON.stringify({ pin: PIN }) })).json();
  const c0 = calls.length, t0 = texts.length;
  const o = await (await order('Quick Accept')).json();
  const a = await fetch(`${B}/api/admin/orders/${o.id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app', 'X-Session': login.session }, body: JSON.stringify({ status: 'accepted' }) });
  assert.equal(a.status, 200);
  await wait(900);
  assert.equal(calls.length, c0); assert.equal(texts.length, t0);
});
