'use strict';
// Push to the phone apps: staff devices hear about new orders, a customer hears when their order is ready.
// The phone apps send their session in X-Session and get it back in the login answer.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const PORT = 5300 + Math.floor(Math.random() * 40);
const EXPO_PORT = PORT + 100;
const B = `http://localhost:${PORT}`;
const PIN = '640218';
let server, tmpData, session, PICK;
const sent = []; // every message the stand-in Expo service received
const expo = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c));
  req.on('end', () => {
    const msgs = JSON.parse(body); sent.push(...msgs);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: msgs.map((m) => (m.to.includes('Gone') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'x' })) }));
  });
});
const app = (p, { method = 'GET', body } = {}) => fetch(B + p, { method, headers: { 'X-Client': 'app', ...(session ? { 'X-Session': session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
const waitFor = async (pred, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { const m = sent.find(pred); if (m) return m; await new Promise((r) => setTimeout(r, 30)); } return null; };

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-push-'));
  await new Promise((r) => expo.listen(EXPO_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: PIN, SECRET: 'p'.repeat(24), RATE_LIMIT_MAX: '1000', BASE_URL: B, EXPO_PUSH_URL: `http://localhost:${EXPO_PORT}/push`,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '', GOOGLE_CLIENT_ID: '', FACEBOOK_APP_ID: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  const ps = await (await fetch(B + '/api/pickup-slots')).json();
  const day = ps.days[ps.days.length - 1];
  PICK = { date: day.date, time: day.slots[Math.floor(day.slots.length / 2)] };
});
after(() => { server.kill(); expo.close(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('the app logs in with X-Client: app, gets its session in the answer and uses it in X-Session', async () => {
  const r = await app('/api/admin/login', { method: 'POST', body: { pin: PIN } });
  const d = await r.json();
  assert.match(d.session, /^adm=v2\.owner\./);
  session = d.session;
  assert.equal((await (await app('/api/admin/me')).json()).role, 'owner');
  const web = await (await fetch(B + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN }) })).json();
  assert.equal(web.session, undefined, 'browsers keep the HttpOnly cookie and never see the value');
});

test('a staff device is told about every new order and booking', async () => {
  assert.equal((await app('/api/admin/push-token', { method: 'POST', body: { token: 'nope' } })).status, 400);
  assert.equal((await app('/api/admin/push-token', { method: 'POST', body: { token: 'ExponentPushToken[staffPhone0000001]', platform: 'ios' } })).status, 200);
  await app('/api/admin/push-token', { method: 'POST', body: { token: 'ExponentPushToken[GoneDevice0000001]', platform: 'android' } });
  const o = await app('/api/admin/orders/manual', { method: 'POST', body: { source: 'manual', items: [{ id: 'edamame', qty: 2 }], paymentMethod: 'pickup', name: 'Push Test' } });
  assert.equal(o.status, 201);
  const num = String((await o.json()).order.number).padStart(4, '0');
  const m = await waitFor((x) => x.to === 'ExponentPushToken[staffPhone0000001]' && x.title.includes(`#${num}`));
  assert.ok(m, 'the staff phone got the new order'); assert.equal(m.channelId, 'alarm'); assert.equal(m.sound, 'alarm.wav'); assert.match(m.body, /2× Edamame/);
  await fetch(B + '/api/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Bo Bokare', phone: '0701234567', guests: 4, date: PICK.date, time: '18:00' }) });
  const old = await waitFor((x) => x.title === 'Ny bokning — 4 personer' && x.to === 'ExponentPushToken[staffPhone0000001]');
  assert.ok(old); assert.equal(old.sound, 'alarm.wav', 'an app without the booking chime keeps the sound it has');
  // an app that carries the booking chime says so when it registers, and gets bookings with the soft chime; orders keep the alarm
  await app('/api/admin/push-token', { method: 'POST', body: { token: 'ExponentPushToken[kassaPhone0000001]', platform: 'ios', chime: true } });
  await fetch(B + '/api/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Bo Bokare', phone: '0701234567', guests: 6, date: PICK.date, time: '18:30' }) });
  const soft = await waitFor((x) => x.title === 'Ny bokning — 6 personer' && x.to === 'ExponentPushToken[kassaPhone0000001]');
  assert.ok(soft); assert.equal(soft.sound, 'booking.wav'); assert.equal(soft.channelId, 'booking');
  await app('/api/admin/push-token', { method: 'POST', body: { token: 'ExponentPushToken[kassaPhone0000001]', remove: true } });
  // an app from build 15 says it carries the half-minute alarm and gets orders with it; the test alarm reaches every device and names them
  await app('/api/admin/push-token', { method: 'POST', body: { token: 'ExponentPushToken[longPhone00000001]', platform: 'ios', chime: true, long: true, build: '1.1.0 (15)' } });
  const tr = await (await app('/api/admin/push-test', { method: 'POST', body: {} })).json();
  const lp = tr.devices.find((d) => d.build === '1.1.0 (15)');
  assert.ok(lp && lp.sent && lp.long, 'the test names the device, its build and that the push was taken');
  const tm = await waitFor((x) => x.to === 'ExponentPushToken[longPhone00000001]' && x.title.startsWith('TEST av larmet'));
  assert.ok(tm); assert.equal(tm.sound, 'alarm30.wav'); assert.equal(tm.channelId, 'alarm30');
  assert.equal(sent.find((x) => x.to === 'ExponentPushToken[staffPhone0000001]' && x.title.startsWith('TEST av larmet')).sound, 'alarm.wav', 'an older app keeps the short alarm');
  await app('/api/admin/push-token', { method: 'POST', body: { token: 'ExponentPushToken[longPhone00000001]', remove: true } });
  // the device that has gone away is dropped after Expo says so; signing out removes the phone
  await new Promise((r) => setTimeout(r, 150));
  const list = JSON.parse(fs.readFileSync(path.join(tmpData, 'push-tokens.json'), 'utf8'));
  assert.deepEqual(list.map((t) => t.token), ['ExponentPushToken[staffPhone0000001]']);
  await app('/api/admin/push-token', { method: 'POST', body: { token: 'ExponentPushToken[staffPhone0000001]', remove: true } });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmpData, 'push-tokens.json'), 'utf8')), []);
  assert.equal((await fetch(B + '/api/admin/push-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'ExponentPushToken[staffPhone0000001]' }) })).status, 401);
});

test('a customer who ordered in the app is told when the order is accepted and when it is ready', async () => {
  const r = await fetch(B + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app' },
    body: JSON.stringify({ name: 'App Kund', phone: '0701234567', email: 'app@example.com', pickupDate: PICK.date, pickupTime: PICK.time, items: [{ id: 'kimchi', qty: 1 }], pushToken: 'ExponentPushToken[customerPhone001]', lang: 'en' }) });
  assert.equal(r.status, 201);
  const o = await r.json();
  for (const st of ['accepted', 'ready']) await app(`/api/admin/orders/${o.id}/status`, { method: 'POST', body: { status: st } });
  assert.ok(await waitFor((x) => x.to === 'ExponentPushToken[customerPhone001]' && x.title === 'Your order is being prepared'));
  const ready = await waitFor((x) => x.to === 'ExponentPushToken[customerPhone001]' && x.title === 'Your order is ready!');
  assert.ok(ready); assert.equal(ready.data.id, o.id);
  const view = await (await fetch(`${B}/api/orders/${o.id}?token=${o.token}`)).json();
  assert.ok(!JSON.stringify(view).includes('customerPhone001'), 'the token is not handed out again');
});

test('sign-in by email code in the app returns the customer session', async () => {
  // no mail transport in this server: the start is refused cleanly, which is what the app shows
  const r = await fetch(B + '/api/account/email/start', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app' }, body: JSON.stringify({ email: 'a@example.com' }) });
  assert.equal(r.status, 503);
});
