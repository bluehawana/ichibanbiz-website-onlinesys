'use strict';
// App Store / Google Play review login: one address signs in with a fixed code, without any email being sent.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 5400 + Math.floor(Math.random() * 40);
const B = `http://localhost:${PORT}`;
const REVIEW_EMAIL = 'review@example.com', REVIEW_CODE = '418263';
let server, tmpData;
const post = (p, body) => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app' }, body: JSON.stringify(body) });

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-review-'));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: '640218', SECRET: 'r'.repeat(24), RATE_LIMIT_MAX: '1000', BASE_URL: B,
      APP_REVIEW_LOGIN: `Review@Example.com ${REVIEW_CODE}`,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '', GOOGLE_CLIENT_ID: '', FACEBOOK_APP_ID: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
});
after(() => { server.kill(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('the review address gets "code sent" without a mail service; other addresses still need one', async () => {
  assert.equal((await post('/api/account/email/start', { email: REVIEW_EMAIL })).status, 200);
  assert.equal((await post('/api/account/email/start', { email: 'someone@example.com' })).status, 503);
});

test('the review address signs in with its fixed code, more than once', async () => {
  for (let i = 0; i < 2; i++) {
    const r = await post('/api/account/email/verify', { email: REVIEW_EMAIL, code: REVIEW_CODE });
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.ok(d.session, 'the app gets its session');
  }
});

test('the fixed code works only for the review address', async () => {
  assert.equal((await post('/api/account/email/verify', { email: 'someone@example.com', code: REVIEW_CODE })).status, 401);
});

test('ten wrong codes lock the review login, even the right code then fails', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await post('/api/account/email/verify', { email: REVIEW_EMAIL, code: '000000' })).status, 401);
  assert.equal((await post('/api/account/email/verify', { email: REVIEW_EMAIL, code: REVIEW_CODE })).status, 401);
});
