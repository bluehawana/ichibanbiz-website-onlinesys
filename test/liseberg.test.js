'use strict';
// Liseberg today for the visitors' card: hours, season, rides running, shows. A stand-in plays liseberg.se.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const PORT = 5800 + Math.floor(Math.random() * 40); // its own range: other tests use 5000–5539
const LB_PORT = PORT + 100;
const B = `http://localhost:${PORT}`;
let server, tmpData, calls = 0;
const lb = http.createServer((req, res) => {
  calls++;
  const u = new URL(req.url, 'http://x');
  let body;
  if (/\/calendar\/\d{4}-\d{2}-\d{2}\/details$/.test(u.pathname)) body = {
    bookableEvents: [
      { tag: 'PARK', tagline: 'Lisebergsparken', heading: 'Öppet kl 0–24', description: 'Jul i Lisebergsparken' },
      { tag: 'EVENT', tagline: 'Rondo', time: 'kl 23:59', heading: 'Grease The Musical', additionalLink: { url: 'https://www.liseberg.se/grease' } },
      { tag: 'EVENT', tagline: 'Teatern', time: 'kl 0', heading: 'Already started', buttonLink: { url: 'javascript:alert(1)' } },
    ],
    additionalEvents: [{ tag: 'PARK', events: [{ time: 'kl 23:59', heading: 'Dansa runt granen' }, { time: 'kl 0', heading: 'Morgonshow' }] }],
  };
  else if (u.pathname.endsWith('/calendar')) body = { days: [] };
  else if (u.pathname.endsWith('/attractions')) body = [
    { name: 'Balder', locationId: 1, infoFields: [{ icon: 'clock_four', text: 'Idag: 15:00 - 21:00' }] },
    { name: 'Isbanan', locationId: 1, infoFields: [{ icon: 'clock_four', text: 'Idag: 15:00 - 21:00' }] },
    { name: 'Loke', locationId: 1, infoFields: [{ icon: 'clock_four', text: 'Stängd idag' }] },
    { name: 'Abyss', locationId: 3, infoFields: [] }, // the water park: not counted
  ];
  res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body || {}));
});

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-lb-'));
  await new Promise((r) => lb.listen(LB_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: '640218', SECRET: 'l'.repeat(24), RATE_LIMIT_MAX: '1000', BASE_URL: B, LISEBERG_URL: `http://localhost:${LB_PORT}`,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '', GOOGLE_CLIENT_ID: '', FACEBOOK_APP_ID: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
});
after(() => { server.kill(); lb.close(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test("Liseberg today: open, the season, the rides running, tonight's shows, safe links only", async () => {
  const d = await (await fetch(B + '/api/liseberg')).json();
  assert.equal(d.ok, true);
  assert.equal(d.state, 'open');
  assert.deepEqual(d.hours, { from: '00:00', to: '24:00' });
  assert.equal(d.season, 'jul');
  assert.equal(d.markets, true);
  assert.deepEqual(d.rides, { open: 2, total: 3, iceRink: true });
  assert.equal(d.showsLeft, 1); // the 00:00 show has started
  assert.equal(d.events.length, 1);
  assert.deepEqual(d.events[0], { venue: 'Rondo', time: '23:59', title: 'Grease The Musical', url: 'https://www.liseberg.se/grease' });
});

test('the answer is cached: many guests, one visit to liseberg.se', async () => {
  const before = calls;
  for (let i = 0; i < 5; i++) await fetch(B + '/api/liseberg');
  assert.equal(calls, before);
});
