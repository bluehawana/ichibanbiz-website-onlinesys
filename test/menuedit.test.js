'use strict';
// The owner edits the whole menu from the dashboard: add, change, campaign price, photo, delete, restore.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 4800 + Math.floor(Math.random() * 50);
const B = `http://localhost:${PORT}`;
const PIN = String(1000 + crypto.randomInt(9000));
let server, tmpData, cookie, PICK;
const env = () => ({ ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: PIN, SECRET: 's'.repeat(24), RATE_LIMIT_MAX: '1000', BASE_URL: B,
  STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '', GOOGLE_CLIENT_ID: '', FACEBOOK_APP_ID: '' });
async function boot() {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], { env: env(), stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  cookie = (await fetch(B + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: PIN }) })).headers.get('set-cookie').split(';')[0];
}
const admin = (p, body) => fetch(B + p, body === undefined ? { headers: { Cookie: cookie } } : { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
const menu = async () => (await (await fetch(B + '/api/menu')).json()).categories;
const find = async (id) => (await menu()).flatMap((c) => c.items.map((it) => ({ ...it, cat: c.id }))).find((it) => it.id === id);
const order = (id) => fetch(B + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Meny Test', phone: '0701234567', email: 'kund@example.com', pickupDate: PICK.date, pickupTime: PICK.time, items: [{ id, qty: 2 }] }) });
// the smallest files that are really a JPEG / PNG
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), Buffer.alloc(40), Buffer.from([0xff, 0xd9])]);
const photo = (buf, c = cookie) => fetch(B + '/api/admin/menu/photo', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', ...(c ? { Cookie: c } : {}) }, body: buf });

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-menu-'));
  await boot();
  const ps = await (await fetch(B + '/api/pickup-slots')).json();
  const day = ps.days[ps.days.length - 1];
  PICK = { date: day.date, time: day.slots[Math.floor(day.slots.length / 2)] };
});
after(() => { server.kill(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('menu editing needs the admin login', async () => {
  for (const p of ['/api/admin/menu/dish', '/api/admin/menu/delete', '/api/admin/menu/restore']) {
    assert.equal((await fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  }
  assert.equal((await photo(JPEG, '')).status, 401);
});

test('add a dish: it shows on the site, can be ordered at its price, and gets a clean id', async () => {
  const r = await admin('/api/admin/menu/dish', { cat: 'forratter', name: 'Räkchips Ö', name_en: 'Prawn crackers', desc: 'Krispiga', desc_en: 'Crispy', price: 35, tags: ['Stark', '<b>'], hot: true });
  assert.equal(r.status, 200);
  const { id } = await r.json();
  assert.equal(id, 'rakchips-o');
  const it = await find(id);
  assert.equal(it.cat, 'forratter'); assert.equal(it.price, 35); assert.equal(it.name_en, 'Prawn crackers'); assert.equal(it.hot, true);
  assert.deepEqual(it.tags, ['stark', '<b>']); // stored as text; pages escape it
  assert.equal(it.added, undefined, 'internal flags stay out of the public menu');
  const o = await order(id);
  assert.equal(o.status, 201); assert.equal((await o.json()).total, 70);
  // the same name again gets its own id; bad input is refused
  assert.equal((await (await admin('/api/admin/menu/dish', { cat: 'forratter', name: 'Räkchips Ö', price: 35 })).json()).id, 'rakchips-o-2');
  assert.equal((await admin('/api/admin/menu/dish', { cat: 'forratter', name: 'X', price: 35 })).status, 400);
  assert.equal((await admin('/api/admin/menu/dish', { cat: 'forratter', name: 'Utan pris', price: 'abc' })).status, 400);
  assert.equal((await admin('/api/admin/menu/dish', { cat: 'finns-inte', name: 'Fel kategori', price: 10 })).status, 400);
});

test('a new category appears with its first dish and goes away with its last', async () => {
  const { id } = await (await admin('/api/admin/menu/dish', { newCat: { name: 'Säsongens' }, name: 'Julsushi', price: 149 })).json();
  let cats = await menu();
  assert.equal(cats.at(-1).name, 'Säsongens'); assert.equal(cats.at(-1).items[0].id, id);
  assert.equal((await admin('/api/admin/menu/delete', { id })).status, 200);
  cats = await menu();
  assert.ok(!cats.some((c) => c.name === 'Säsongens'));
  assert.equal((await order(id)).status, 400, 'a deleted dish cannot be ordered');
});

test('change a dish from the starting menu; a campaign price shows the regular price crossed out', async () => {
  const before = await find('edamame');
  const r = await admin('/api/admin/menu/dish', { id: 'edamame', name: 'Edamame med havssalt', name_en: before.name_en || '', desc: 'Ny text', price: before.price + 10, salePrice: before.price - 10, tags: before.tags });
  assert.equal(r.status, 200);
  let it = await find('edamame');
  assert.equal(it.name, 'Edamame med havssalt'); assert.equal(it.desc, 'Ny text');
  assert.equal(it.price, before.price - 10); assert.equal(it.was, before.price + 10);
  assert.equal((await (await order('edamame')).json()).total, 2 * (before.price - 10));
  // campaign over: empty campaign price, regular price stays
  await admin('/api/admin/menu/dish', { id: 'edamame', name: 'Edamame med havssalt', price: before.price + 10, salePrice: '' });
  it = await find('edamame');
  assert.equal(it.price, before.price + 10); assert.equal(it.was, undefined);
  // back to the original
  assert.equal((await admin('/api/admin/menu/restore', { id: 'edamame', all: true })).status, 200);
  it = await find('edamame');
  assert.equal(it.name, before.name); assert.equal(it.price, before.price);
});

test('delete a dish from the starting menu, see it in the deleted list, put it back', async () => {
  assert.equal((await admin('/api/admin/menu/delete', { id: 'kimchi' })).status, 200);
  assert.equal(await find('kimchi'), undefined);
  assert.equal((await order('kimchi')).status, 400);
  const adm = await (await admin('/api/admin/menu')).json();
  assert.ok(adm.deleted.some((d) => d.id === 'kimchi'));
  assert.equal((await admin('/api/admin/menu/restore', { id: 'kimchi' })).status, 200);
  assert.ok(await find('kimchi'));
  assert.equal((await admin('/api/admin/menu/delete', { id: 'finns-inte' })).status, 400);
});

test('photo: only real images are taken, the file is served, and the dish points at it', async () => {
  assert.equal((await photo(Buffer.from('<script>alert(1)</script>'))).status, 400);
  assert.equal((await photo(Buffer.alloc(1024 * 1024, 0xff))).status, 413);
  const up = await photo(JPEG);
  assert.equal(up.status, 201);
  const { img } = await up.json();
  assert.match(img, /^\/uploads\/[a-z0-9]+\.jpg$/);
  const served = await fetch(B + img);
  assert.equal(served.status, 200); assert.equal(served.headers.get('content-type'), 'image/jpeg');
  assert.ok(Buffer.from(await served.arrayBuffer()).equals(JPEG));
  assert.equal((await fetch(B + '/uploads/..%2Fsettings.json')).status, 404);
  assert.equal((await fetch(B + '/uploads/nope.jpg')).status, 404);
  const { id } = await (await admin('/api/admin/menu/dish', { cat: 'forratter', name: 'Med foto', price: 20, img })).json();
  assert.equal((await find(id)).img, img);
  // an address that is not one of ours is ignored
  await admin('/api/admin/menu/dish', { id, cat: 'forratter', name: 'Med foto', price: 20, img: 'https://evil.example/x.jpg' });
  assert.equal((await find(id)).img, img);
});

test('the owner\'s menu changes survive a restart', async () => {
  const { id } = await (await admin('/api/admin/menu/dish', { cat: 'forratter', name: 'Kvar efter omstart', price: 42 })).json();
  server.kill(); await new Promise((r) => setTimeout(r, 300));
  await boot();
  assert.equal((await find(id)).price, 42);
});
