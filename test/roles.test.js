'use strict';
// One staff entrance, three roles. The server — not the page — decides what each role may do.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 5200 + Math.floor(Math.random() * 40);
const B = `http://localhost:${PORT}`;
const OWNER_PIN = '908172';
let server, tmpData, owner;
const CODES = { kassa: '314159', admin: '271828', clockOnly: '4321' };
const ids = {};

const req = (p, { method = 'GET', body, cookie } = {}) => fetch(B + p, { method, redirect: 'manual', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
const login = async (pin, role) => { const r = await req('/api/admin/login', { method: 'POST', body: { pin, ...(role ? { role } : {}) } }); return { r, cookie: (r.headers.get('set-cookie') || '').split(';')[0], data: await r.json() }; };

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-roles-'));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: OWNER_PIN, SECRET: 'r'.repeat(24), RATE_LIMIT_MAX: '1000', BASE_URL: B,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '', GOOGLE_CLIENT_ID: '', FACEBOOK_APP_ID: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  owner = (await login(OWNER_PIN)).cookie;
});
after(() => { server.kill(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('the staff page is served, hidden from search engines, and easy names lead to it', async () => {
  const page = await req('/personal');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /data-role="kassa"[\s\S]*data-role="admin"[\s\S]*data-role="owner"/);
  for (const p of ['/login', '/staff', '/kassa']) assert.equal((await req(p)).headers.get('location'), '/personal');
  assert.match(await (await req('/robots.txt')).text(), /Disallow: \/personal/);
});

test('the owner gives staff a role; a dashboard role needs a six-digit code', async () => {
  const mk = (body) => req('/api/admin/staff', { method: 'POST', body, cookie: owner });
  assert.equal((await mk({ name: 'Kort Kod', code: '1234', access: 'kassa' })).status, 400, 'four digits do not open the dashboard');
  assert.equal((await mk({ name: 'Utan Kod', access: 'admin' })).status, 400);
  ids.kassa = (await (await mk({ name: 'Kim Kassa', code: CODES.kassa, access: 'kassa', mustChange: false })).json()).staff.id;
  ids.admin = (await (await mk({ name: 'Ada Admin', code: CODES.admin, access: 'admin', mustChange: false })).json()).staff.id;
  ids.clock = (await (await mk({ name: 'Bo Diskare', code: CODES.clockOnly })).json()).staff.id;
  const list = (await (await req('/api/admin/staff', { cookie: owner })).json()).staff;
  assert.deepEqual(list.map((s) => s.access).sort(), ['admin', 'kassa', 'none']);
  assert.ok(!JSON.stringify(list).includes(CODES.kassa), 'codes are never sent back');
});

test('each code logs in as its own role, never above it; a clock-only code does not log in', async () => {
  const k = await login(CODES.kassa);
  assert.equal(k.r.status, 200); assert.equal(k.data.role, 'kassa'); assert.equal(k.data.name, 'Kim Kassa');
  assert.deepEqual(k.data.tabs, ['orders', 'bookings', 'history', 'menu', 'till', 'calendar']);
  assert.match(k.r.headers.get('set-cookie'), /HttpOnly/);
  assert.equal((await login(CODES.kassa, 'admin')).r.status, 403, 'the till code does not open Admin');
  assert.equal((await login(CODES.admin, 'owner')).r.status, 403);
  const down = await login(OWNER_PIN, 'kassa'); // the owner may run the till
  assert.equal(down.data.role, 'kassa');
  assert.equal((await (await req('/api/admin/me', { cookie: down.cookie })).json()).role, 'kassa');
  assert.equal((await login(CODES.clockOnly)).r.status, 401);
  const me = await (await req('/api/admin/me', { cookie: owner })).json();
  assert.equal(me.role, 'owner'); assert.ok(me.tabs.includes('staff') && me.tabs.includes('settings')); assert.equal(me.tabs[0], 'home', 'owner and admin start on the overview');
});

test('the till can take, make and hand out orders, and nothing else', async () => {
  const c = (await login(CODES.kassa)).cookie;
  const ok = async (p, o = {}) => (await req(p, { ...o, cookie: c })).status;
  for (const p of ['/api/admin/orders', '/api/admin/reservations', '/api/admin/menu', '/api/admin/settings', '/api/admin/orders/all']) assert.equal(await ok(p), 200, p);
  const o = await req('/api/admin/orders/manual', { method: 'POST', cookie: c, body: { items: [{ id: 'edamame', qty: 1 }], paymentMethod: 'cash' } });
  assert.equal(o.status, 201);
  const order = (await o.json()).order;
  assert.equal(await ok(`/api/admin/orders/${order.id}/status`, { method: 'POST', body: { status: 'ready' } }), 200);
  assert.equal(await ok('/api/admin/menu/item', { method: 'POST', body: { id: 'edamame', soldOut: true } }), 200);
  // refused: refunds, menu changes, staff and pay, invoices, reports, settings, customers
  for (const [p, m, body] of [[`/api/admin/orders/${order.id}/refund`, 'POST', {}], ['/api/admin/menu/dish', 'POST', { name: 'X', price: 1, cat: 'forratter' }],
    ['/api/admin/staff', 'GET'], ['/api/admin/payroll', 'GET'], ['/api/admin/invoices', 'GET'], ['/api/admin/stats', 'GET'], ['/api/admin/config', 'POST', { tips: { enabled: true } }],
    ['/api/admin/customers', 'GET'], ['/api/admin/coupons', 'GET'], ['/api/admin/kiosk', 'GET']]) {
    const r = await req(p, { method: m, body, cookie: c });
    assert.equal(r.status, 403, `${m} ${p}`);
    assert.match((await r.json()).error, /Kassa/);
  }
});

test('the kitchen sees the orders, accepts and marks ready, and nothing else', async () => {
  const mk = await req('/api/admin/staff', { method: 'POST', cookie: owner, body: { name: 'Kai Kock', code: '161803', access: 'kok', mustChange: false } });
  assert.equal(mk.status, 201);
  const l = await login('161803');
  assert.equal(l.data.role, 'kok'); assert.deepEqual(l.data.tabs, ['kitchen']);
  assert.equal((await login('161803', 'kassa')).r.status, 403, 'the kitchen code does not open the till');
  assert.equal((await login(CODES.kassa, 'kok')).data.role, 'kok', 'the till may open the kitchen screen');
  const c = l.cookie;
  const o = await (await req('/api/admin/orders/manual', { method: 'POST', cookie: owner, body: { items: [{ id: 'edamame', qty: 1 }], paymentMethod: 'cash' } })).json();
  const set = async (status) => (await req(`/api/admin/orders/${o.order.id}/status`, { method: 'POST', cookie: c, body: { status } })).status;
  assert.equal((await req('/api/admin/orders', { cookie: c })).status, 200);
  assert.equal(await set('accepted'), 200); assert.equal(await set('ready'), 200);
  assert.equal(await set('cancelled'), 403, 'the kitchen cannot cancel'); assert.equal(await set('done'), 403);
  for (const [p, m, body] of [['/api/admin/reservations', 'GET'], ['/api/admin/orders/all', 'GET'], ['/api/admin/settings', 'GET'], ['/api/admin/staff', 'GET'], ['/api/admin/customers', 'GET'],
    [`/api/admin/orders/${o.order.id}/refund`, 'POST', {}], ['/api/admin/orders/manual', 'POST', { items: [] }], ['/api/admin/menu/item', 'POST', { id: 'edamame', soldOut: true }], ['/api/admin/pause', 'POST', {}]]) {
    assert.equal((await req(p, { method: m, body, cookie: c })).status, 403, `${m} ${p}`);
  }
});

test('admin runs the restaurant but not people, pay, invoices, company details or the customer list export', async () => {
  const c = (await login(CODES.admin)).cookie;
  const st = async (p, o = {}) => (await req(p, { ...o, cookie: c })).status;
  for (const p of ['/api/admin/stats', '/api/admin/customers', '/api/admin/coupons', '/api/admin/kiosk', '/api/admin/config']) assert.equal(await st(p), 200, p);
  assert.equal(await st('/api/admin/config', { method: 'POST', body: { tips: { enabled: false, presets: [5, 10] } } }), 200);
  assert.equal(await st('/api/admin/menu/dish', { method: 'POST', body: { cat: 'forratter', name: 'Admins rätt', price: 50 } }), 200);
  for (const [p, m, body] of [['/api/admin/staff', 'GET'], ['/api/admin/payroll', 'GET'], ['/api/admin/invoices', 'GET'], ['/api/admin/timecards', 'GET'],
    ['/api/admin/customers/export.csv', 'GET'], ['/api/admin/customers/import', 'POST', { rows: [] }], ['/api/admin/config', 'POST', { company: { name: 'Annat AB' } }]]) {
    assert.equal(await st(p, { method: m, body }), 403, `${m} ${p}`);
  }
  const own = await req('/api/admin/config', { method: 'POST', cookie: owner, body: { company: { name: 'Hong Yan AB' } } });
  assert.equal(own.status, 200, 'the owner may');
});

test('taking away a role, changing the code or stopping a person ends their open sessions at once', async () => {
  const c = (await login(CODES.admin)).cookie;
  assert.equal((await req('/api/admin/me', { cookie: c })).status, 200);
  await req(`/api/admin/staff/${ids.admin}`, { method: 'POST', cookie: owner, body: { access: 'kassa' } });
  assert.equal((await req('/api/admin/me', { cookie: c })).status, 401, 'the admin session is gone');
  const k = (await login(CODES.admin)).cookie;
  assert.equal((await (await req('/api/admin/me', { cookie: k })).json()).role, 'kassa');
  await req(`/api/admin/staff/${ids.admin}`, { method: 'POST', cookie: owner, body: { active: false } });
  assert.equal((await req('/api/admin/me', { cookie: k })).status, 401);
  assert.equal((await login(CODES.admin)).r.status, 401);
  // a forged cookie that claims to be the owner is worthless
  assert.equal((await req('/api/admin/me', { cookie: `adm=v2.owner.${ids.kassa}.${Date.now() + 1e9}.${'0'.repeat(64)}` })).status, 401);
});

test('a starting code from the owner must be replaced at the first login, and nothing opens before that', async () => {
  const START = '552288';
  const made = await (await req('/api/admin/staff', { method: 'POST', cookie: owner, body: { name: 'Nya Nora', code: START, access: 'admin' } })).json();
  assert.equal(made.staff.mustChange, true);
  const first = await login(START, 'admin');
  assert.equal(first.r.status, 200); assert.equal(first.data.mustChange, true);
  const c = first.cookie;
  assert.equal((await (await req('/api/admin/me', { cookie: c })).json()).mustChange, true);
  const blocked = await req('/api/admin/orders', { cookie: c });
  assert.equal(blocked.status, 403); assert.equal((await blocked.json()).mustChange, true);
  const change = (code) => req('/api/admin/change-code', { method: 'POST', cookie: c, body: { code } });
  assert.equal((await change(START)).status, 400, 'not the code she was given');
  assert.equal((await change('111111')).status, 400, 'not an easy one');
  assert.equal((await change('123456')).status, 400);
  assert.equal((await change(CODES.kassa)).status, 400, "not someone else's");
  assert.equal((await change(OWNER_PIN)).status, 400, "not the owner's master PIN");
  assert.equal((await change('12345')).status, 400);
  const ok = await change('739204');
  assert.equal(ok.status, 200);
  const fresh = (ok.headers.get('set-cookie') || '').split(';')[0];
  assert.equal((await req('/api/admin/orders', { cookie: c })).status, 401, 'the session with the starting code has ended');
  assert.equal((await req('/api/admin/orders', { cookie: fresh })).status, 200, 'the new session works at once');
  assert.equal((await (await req('/api/admin/me', { cookie: fresh })).json()).mustChange, false);
  assert.equal((await login(START)).r.status, 401, 'the starting code no longer works');
  assert.equal((await login('739204')).data.role, 'admin');
  // the owner's master PIN session has no own code to change
  assert.equal((await req('/api/admin/change-code', { method: 'POST', cookie: owner, body: { code: '846203' } })).status, 400);
});

test('the time clock on the staff page works with the code alone and opens nothing else', async () => {
  const a = await (await req('/api/staff/timeclock', { method: 'POST', body: { code: CODES.clockOnly } })).json();
  assert.equal(a.action, 'in'); assert.equal(a.staff.name, 'Bo Diskare');
  const b = await (await req('/api/staff/timeclock', { method: 'POST', body: { code: CODES.clockOnly } })).json();
  assert.equal(b.action, 'out');
  assert.equal((await req('/api/staff/timeclock', { method: 'POST', body: { code: '0000' } })).status, 404);
  assert.equal((await req('/api/staff/timeclock', { method: 'POST', body: { code: CODES.clockOnly } })).headers.get('set-cookie'), null);
});

test('five wrong codes lock that address out of logging in for a while', async () => {
  // earlier tests already used up some attempts from this address: the lock comes at the fifth failure in total
  const seen = [];
  for (let i = 0; i < 6; i++) seen.push((await login('000000')).r.status);
  assert.ok(seen.every((x) => x === 401 || x === 429), seen.join());
  assert.equal(seen.at(-1), 429);
  assert.ok(seen.filter((x) => x === 401).length <= 5);
  assert.equal((await login(OWNER_PIN)).r.status, 429, 'even the right code waits');
});
