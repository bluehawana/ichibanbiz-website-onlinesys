'use strict';
// The cart asks for a price on every change. Those calls have their own limit and must never use up the few
// attempts a customer gets for placing an order (they once shared one counter: ten cart changes blocked checkout).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 4600 + Math.floor(Math.random() * 50);
const B = `http://localhost:${PORT}`;
const LIMIT = 5;
let server, tmpData, ITEM;
const post = (p, body) => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-rl-'));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: '4711', SECRET: 'x'.repeat(24), RATE_LIMIT_MAX: String(LIMIT), BASE_URL: B,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  const menu = await (await fetch(B + '/api/menu')).json();
  ITEM = menu.categories[0].items[0].id;
});
after(() => { server.kill(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('price quotes do not use up the attempts for placing an order', async () => {
  for (let i = 0; i < LIMIT * 3; i++) {
    const q = await post('/api/quote', { items: [{ id: ITEM, qty: i + 1 }], serviceType: 'pickup' });
    assert.equal(q.status, 200, `quote ${i + 1} must not be rate limited`);
  }
  // an order with an empty cart is refused for what it is (400), not as "too many attempts" (429)
  const o = await post('/api/orders', { name: 'Test Kund', phone: '0701234567', items: [] });
  assert.equal(o.status, 400);
});

test('order attempts themselves are still limited', async () => {
  let last = 0;
  for (let i = 0; i < LIMIT + 2; i++) last = (await post('/api/orders', { name: 'Test Kund', phone: '0701234567', items: [] })).status;
  assert.equal(last, 429);
});
