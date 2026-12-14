// Back-office module tests — run with: node --test test/*.test.js
// Boots the real server on its own port with an isolated data dir.
'use strict';

const { test, before, after } = require('node:test');

// test credentials are generated per run: nothing credential-like is written in the repository
const TEST_PIN = String(1000 + require('node:crypto').randomInt(9000));
const TEST_SECRET = require('node:crypto').randomBytes(12).toString('hex');
const STAFF_CODE = String(1000 + require('node:crypto').randomInt(8000));
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 4200 + Math.floor(Math.random() * 50);
const B = `http://localhost:${PORT}`;
let server, tmpData, cookie = '';
let MENU_ITEMS = []; // [{id, price, options}]

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// "today" as the restaurant sees it (the server pins itself to Europe/Stockholm)
const TODAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());

const api = (p, opts = {}) => fetch(B + p, { ...opts, headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(opts.headers || {}) } });
const get = async (p) => (await api(p)).json();
const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body || {}) });
const del = (p) => api(p, { method: 'DELETE' });

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-office-'));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: TEST_PIN, SECRET: TEST_SECRET, RATE_LIMIT_MAX: '1000', BASE_URL: B,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', ELKS_API_USER: '', ELKS_API_PASSWORD: '', SWISH_PAYEE_ALIAS: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(B + '/api/config'); if (r.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
    if (i === 59) throw new Error('server did not start');
  }
  const login = await fetch(B + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: TEST_PIN }) });
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie').split(';')[0];
  const menu = await (await fetch(B + '/api/menu')).json();
  MENU_ITEMS = menu.categories.flatMap((c) => c.items);
});

after(() => { server.kill(); fs.rmSync(tmpData, { recursive: true, force: true }); });

// ---------------------------------------------------------------- auth
test('every back-office route needs the admin cookie', async () => {
  const id = '11111111-1111-1111-1111-111111111111';
  const routes = [
    ['POST', '/api/admin/orders/manual'], ['POST', `/api/admin/orders/${id}/pay`],
    ['GET', '/api/admin/calendar'], ['GET', '/api/admin/calendar/day?date=' + TODAY],
    ['GET', '/api/admin/stats'], ['GET', '/api/admin/export/orders.csv'], ['GET', '/api/admin/export/items.csv'], ['GET', '/api/admin/export/payroll.csv'],
    ['GET', '/api/admin/staff'], ['POST', '/api/admin/staff'], ['POST', `/api/admin/staff/${id}`], ['DELETE', `/api/admin/staff/${id}`],
    ['POST', '/api/admin/timeclock'], ['GET', '/api/admin/timecards'], ['POST', '/api/admin/timecards'], ['POST', `/api/admin/timecards/${id}`], ['DELETE', `/api/admin/timecards/${id}`],
    ['GET', '/api/admin/payroll'],
    ['GET', '/api/admin/invoices'], ['POST', '/api/admin/invoices'], ['POST', `/api/admin/invoices/${id}`], ['GET', `/api/admin/invoices/${id}/html`],
    ['POST', `/api/admin/invoices/${id}/send`], ['POST', `/api/admin/invoices/${id}/status`],
  ];
  for (const [method, p] of routes) {
    const r = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
    assert.equal(r.status, 401, `${method} ${p}`);
  }
});

// ---------------------------------------------------------------- till + phone orders
let tillOrder, phoneOrder;
test('till sale: priced from the menu, paid, accepted, visible to the kitchen', async () => {
  const [a, b] = MENU_ITEMS;
  const r = await post('/api/admin/orders/manual', { items: [{ id: a.id, qty: 2 }, { id: b.id, qty: 1 }], paymentMethod: 'card', discountKr: 10, tip: 5 });
  assert.equal(r.status, 201);
  tillOrder = (await r.json()).order;
  const subtotal = a.price * 2 + b.price;
  assert.equal(tillOrder.subtotal, subtotal);
  assert.equal(tillOrder.total, subtotal - 10 + 5);
  assert.equal(tillOrder.discount.amount, 10);
  assert.equal(tillOrder.tip, 5);
  assert.equal(tillOrder.paid, true);
  assert.equal(tillOrder.status, 'accepted');
  assert.equal(tillOrder.source, 'pos');
  assert.equal(tillOrder.paymentMethod, 'card');
  assert.equal(tillOrder.customer.name, 'Kassa');
  assert.equal(tillOrder.serviceType, 'pickup');
  assert.equal(tillOrder.vatRate, 6, 'takeaway food: 6 % VAT');
  assert.equal(tillOrder.vat, Math.round((tillOrder.total - 5) * 6 / 106), 'no VAT on the tip');
  const live = await get('/api/admin/orders');
  const seen = live.orders.find((o) => o.id === tillOrder.id);
  assert.ok(seen, 'in the kitchen list');
  assert.equal(seen.total, tillOrder.total);
  assert.equal(seen.lines.length, 2);
});

test('manual order rejects unknown items, empty carts and clamps the discount', async () => {
  assert.equal((await post('/api/admin/orders/manual', { items: [{ id: 'no-such-dish', qty: 1 }], paymentMethod: 'cash' })).status, 400);
  assert.equal((await post('/api/admin/orders/manual', { items: [], paymentMethod: 'cash' })).status, 400);
  const it = MENU_ITEMS[0];
  const o = (await (await post('/api/admin/orders/manual', { items: [{ id: it.id, qty: 1 }], paymentMethod: 'cash', discountKr: 999999 })).json()).order;
  assert.equal(o.total, 0, 'discount can never exceed the subtotal');
  // take it out of the reports again
  assert.equal((await post(`/api/admin/orders/${o.id}/status`, { status: 'cancelled' })).status, 200);
});

test('phone order is unpaid and new; paying at the counter marks it paid', async () => {
  const it = MENU_ITEMS.find((x) => x.options) || MENU_ITEMS[2];
  const option = it.options ? it.options.choices[0] : undefined;
  const r = await post('/api/admin/orders/manual', { source: 'manual', items: [{ id: it.id, qty: 1, option }], name: 'Anna Telefon', phone: '070-111 22 33', paymentMethod: 'pickup', pickup: { date: TODAY, time: '18:30' }, note: 'utan wasabi', serviceType: 'dinein', guests: 3 });
  assert.equal(r.status, 201);
  phoneOrder = (await r.json()).order;
  assert.equal(phoneOrder.status, 'new');
  assert.equal(phoneOrder.paid, false);
  assert.equal(phoneOrder.source, 'manual');
  assert.equal(phoneOrder.serviceType, 'dinein'); assert.equal(phoneOrder.guests, 3);
  assert.equal(phoneOrder.vatRate, 12, 'eating in: 12 % VAT');
  assert.equal(phoneOrder.pickup.time, '18:30');
  assert.equal(phoneOrder.customer.name, 'Anna Telefon');
  if (option) assert.equal(phoneOrder.lines[0].option, option);

  assert.equal((await post(`/api/admin/orders/${phoneOrder.id}/pay`, { method: 'bitcoin' })).status, 400);
  const paid = await post(`/api/admin/orders/${phoneOrder.id}/pay`, { method: 'cash' });
  assert.equal(paid.status, 200);
  const o = (await paid.json()).order;
  assert.equal(o.paid, true);
  assert.equal(o.paymentMethod, 'cash');
  assert.ok(o.events.some((e) => e.ev === 'paid'));
  assert.equal((await post(`/api/admin/orders/${phoneOrder.id}/pay`, { method: 'cash' })).status, 400, 'cannot pay twice');
  assert.equal((await post('/api/admin/orders/11111111-1111-1111-1111-111111111111/pay', { method: 'cash' })).status, 404);
});

// ---------------------------------------------------------------- calendar
test('calendar counts orders and bookings per day', async () => {
  const cal = await get('/api/admin/calendar?month=' + TODAY.slice(0, 7));
  assert.equal(cal.month, TODAY.slice(0, 7));
  assert.ok(cal.days.length >= 28);
  const day = cal.days.find((d) => d.date === TODAY);
  assert.equal(day.orders, 2, 'till sale + phone order (the cancelled one is left out)');
  assert.equal(day.revenue, tillOrder.total + phoneOrder.total);
  const detail = await get('/api/admin/calendar/day?date=' + TODAY);
  assert.equal(detail.orders.length, 3, 'the day list shows the cancelled order too');
  assert.ok(detail.orders.some((o) => o.id === phoneOrder.id));
  assert.ok(Array.isArray(detail.bookings));
  assert.equal((await api('/api/admin/calendar/day?date=nope')).status, 400);
});

// ---------------------------------------------------------------- overview
test('overview: today, the last seven days, what is waiting right now, and the state of ordering', async () => {
  const o = await get('/api/admin/overview');
  assert.equal(o.today.date, TODAY);
  assert.equal(o.today.orders, 2); assert.equal(o.today.revenue, tillOrder.total + phoneOrder.total);
  assert.equal(o.week.length, 7); assert.equal(o.week[6].date, TODAY); assert.equal(o.week[6].revenue, o.today.revenue);
  assert.equal(o.yesterday.orders, 0); assert.equal(o.lastWeek.orders, 0);
  assert.equal(typeof o.live.waiting, 'number'); assert.equal(o.live.waiting + o.live.cooking + o.live.ready >= 1, true);
  assert.equal(o.ordering.paused, false); assert.equal(o.ordering.closedToday, false);
  assert.ok(o.today.topItems.length >= 1 && o.today.topItems.length <= 5);
  assert.equal(typeof o.bookings.count, 'number');
});

// ---------------------------------------------------------------- reports
test('stats: revenue, VAT, top items; cancelled orders excluded', async () => {
  const s = await get(`/api/admin/stats?from=${TODAY}&to=${TODAY}`);
  const revenue = tillOrder.total + phoneOrder.total;
  assert.equal(s.orders, 2);
  assert.equal(s.revenue, revenue);
  assert.equal(s.average, Math.round(revenue / 2));
  assert.equal(s.cancelled, 1);
  assert.equal(s.tips, 5);
  assert.equal(s.discounts, 10);
  // VAT per rate: the takeaway till sale at 6 %, the eat-in phone order at 12 %; never on the tip
  const v6 = s.vatByRate.find((v) => v.rate === 6), v12 = s.vatByRate.find((v) => v.rate === 12);
  assert.equal(s.vatByRate.length, 2);
  assert.equal(v6.orders, 1); assert.equal(v6.gross, tillOrder.total - 5);
  assert.equal(v6.vat, Math.round((tillOrder.total - 5) * 6 / 106)); assert.equal(v6.net, v6.gross - v6.vat);
  assert.equal(v12.orders, 1); assert.equal(v12.gross, phoneOrder.total);
  assert.equal(v12.vat, Math.round(phoneOrder.total * 12 / 112)); assert.equal(v12.net, v12.gross - v12.vat);
  assert.equal(s.vat, v6.vat + v12.vat);
  assert.equal(s.net + s.vat + s.tips, revenue, 'net + VAT + tips add up to the sales');
  assert.deepEqual(s.byService.map((x) => x.key).sort(), ['dinein', 'pickup']);
  assert.equal(s.atRestaurant.count, 2);
  assert.equal(s.paidOnline.count, 0);
  assert.deepEqual(s.byPayment.map((x) => x.key).sort(), ['card', 'cash']);
  assert.equal(s.byDay.length, 1);
  assert.equal(s.byDay[0].revenue, revenue);
  const top = s.topItems.find((i) => i.id === MENU_ITEMS[0].id);
  assert.equal(top.qty, 2, 'cancelled order does not count toward item sales');
  assert.equal(s.byHour.reduce((n, h) => n + h.count, 0), 2);
  const empty = await get('/api/admin/stats?from=2001-01-01&to=2001-01-31');
  assert.equal(empty.orders, 0); assert.equal(empty.revenue, 0); assert.equal(empty.average, 0);
});

test('CSV exports: BOM, semicolons, one row per order', async () => {
  const r = await api(`/api/admin/export/orders.csv?from=${TODAY}&to=${TODAY}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/csv/);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="ichiban-ordrar-/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM so Excel reads å ä ö');
  const lines = buf.toString('utf8').slice(1).trim().split('\r\n');
  assert.equal(lines.length, 4, 'header + 3 orders (cancelled included, marked as such)');
  const header = lines[0].split(';');
  assert.equal(header[0], 'Datum'); assert.ok(header.includes('Totalt')); assert.ok(header.includes('Betalsätt'));
  const col = (row, name) => row.split(';')[header.indexOf(name)];
  const phoneRow = lines.find((l) => l.includes('Anna Telefon'));
  assert.equal(col(phoneRow, 'Totalt'), String(phoneOrder.total));
  assert.equal(col(phoneRow, 'Momssats %'), '12');
  assert.equal(col(phoneRow, 'Varav moms'), String(Math.round(phoneOrder.total * 12 / 112)));
  const tillRow = lines.find((l) => l.split(';')[header.indexOf('Nr')] === String(tillOrder.number).padStart(3, '0'));
  assert.equal(col(tillRow, 'Momssats %'), '6');
  assert.equal(col(tillRow, 'Varav moms'), String(Math.round((tillOrder.total - 5) * 6 / 106)));
  const items = await (await api(`/api/admin/export/items.csv?from=${TODAY}&to=${TODAY}`)).text();
  assert.ok(items.includes(MENU_ITEMS[0].name));
});

// ---------------------------------------------------------------- staff + timecards
let kim;
test('staff: create, unique codes, clock in and out', async () => {
  const r = await post('/api/admin/staff', { name: 'Kim Kock', role: 'Kök', hourlyRate: 160, code: STAFF_CODE });
  assert.equal(r.status, 201);
  kim = (await r.json()).staff;
  assert.equal(kim.hasCode, true);
  assert.equal(kim.code, undefined, 'the code never leaves the server');
  assert.equal((await post('/api/admin/staff', { name: 'Dubbel', code: STAFF_CODE })).status, 400, 'duplicate code');
  assert.equal((await post('/api/admin/staff', { name: 'Kort', code: '12' })).status, 400, 'code too short');
  assert.equal((await post('/api/admin/staff', { name: 'X' })).status, 400, 'name too short');

  assert.equal((await post('/api/admin/timeclock', { code: String(Number(STAFF_CODE) + 1).padStart(4, '0').slice(-4) })).status, 404);
  const cin = await (await post('/api/admin/timeclock', { code: STAFF_CODE })).json();
  assert.equal(cin.action, 'in'); assert.equal(cin.staff.name, 'Kim Kock');
  let list = await get('/api/admin/staff');
  assert.equal(list.clockedIn.length, 1);
  const cout = await (await post('/api/admin/timeclock', { code: STAFF_CODE })).json();
  assert.equal(cout.action, 'out'); assert.ok(cout.card.out);
  list = await get('/api/admin/staff');
  assert.equal(list.clockedIn.length, 0);
  // that seconds-long shift is not what we want to pay for: remove it
  assert.equal((await del(`/api/admin/timecards/${cout.card.id}`)).status, 200);
});

test('pay summary: hours minus break times the hourly rate', async () => {
  const day = new Date(Date.now() - 2 * 24 * 3600 * 1000);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10, 0);
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 18, 30);
  const r = await post('/api/admin/timecards', { staffId: kim.id, in: start.toISOString(), out: end.toISOString(), breakMin: 30, note: 'lunchpass' });
  assert.equal(r.status, 201);
  const card = (await r.json()).timecard;
  assert.equal(card.minutes, 480);
  assert.equal((await post('/api/admin/timecards', { staffId: kim.id, in: end.toISOString(), out: start.toISOString() })).status, 400, 'out before in');
  assert.equal((await post('/api/admin/timecards', { staffId: 'nobody', in: start.toISOString() })).status, 400);

  const from = iso(new Date(Date.now() - 7 * 24 * 3600 * 1000));
  const pr = await get(`/api/admin/payroll?from=${from}&to=${TODAY}`);
  const row = pr.rows.find((x) => x.staffId === kim.id);
  assert.equal(row.hours, 8); assert.equal(row.shifts, 1); assert.equal(row.gross, 8 * 160);
  assert.equal(pr.totalGross, 1280);

  // editing the break changes the pay
  assert.equal((await post(`/api/admin/timecards/${card.id}`, { breakMin: 60 })).status, 200);
  const pr2 = await get(`/api/admin/payroll?from=${from}&to=${TODAY}`);
  assert.equal(pr2.rows[0].hours, 7.5); assert.equal(pr2.rows[0].gross, 1200);
  const csv = await (await api(`/api/admin/export/payroll.csv?from=${from}&to=${TODAY}`)).text();
  assert.ok(csv.includes('Kim Kock;Kök;1;7,5;60;160;1200'));
  const cards = await get(`/api/admin/timecards?from=${from}&to=${TODAY}`);
  assert.equal(cards.timecards.length, 1); assert.equal(cards.timecards[0].name, 'Kim Kock');

  // someone with recorded hours is deactivated, not erased
  const gone = await (await del(`/api/admin/staff/${kim.id}`)).json();
  assert.equal(gone.deactivated, true);
  assert.equal((await post('/api/admin/timeclock', { code: STAFF_CODE })).status, 404, 'inactive staff cannot clock in');
  const pr3 = await get(`/api/admin/payroll?from=${from}&to=${TODAY}`);
  assert.equal(pr3.rows[0].name, 'Kim Kock');
});

// ---------------------------------------------------------------- invoices
const CUSTOMER = { name: 'Göteborgs Kontor AB', orgNr: '556000-0000', address: 'Avenyn 1\n411 36 Göteborg', email: 'ekonomi@example.com', reference: 'Lisa' };
test('invoices: totals, VAT breakdown, sequential gap-free numbers, void keeps its number', async () => {
  assert.equal((await post('/api/admin/invoices', { customer: CUSTOMER, lines: [] })).status, 400, 'needs a line');
  assert.equal((await post('/api/admin/invoices', { customer: { name: '' }, lines: [{ description: 'x', qty: 1, unitPrice: 1 }] })).status, 400, 'needs a customer');

  const mk = async (lines) => (await (await post('/api/admin/invoices', { customer: CUSTOMER, lines })).json()).invoice;
  const a = await mk([{ description: 'Festmeny 85 bitar', qty: 2, unitPrice: 1100 }, { description: 'Leverans', qty: 1, unitPrice: 250, vatRate: 25 }, { description: 'Sushi för avhämtning', qty: 1, unitPrice: 530, vatRate: 6 }]);
  assert.equal(a.status, 'draft'); assert.equal(a.number, null, 'a draft has no number yet');
  assert.equal(a.totals.gross, 2980);
  assert.deepEqual(a.totals.vat.map((v) => v.rate), [6, 12, 25], 'one breakdown row per rate, lowest first');
  assert.equal(a.lines[0].vatRate, 12, 'no rate given: 12 %');
  const v6 = a.totals.vat.find((v) => v.rate === 6);
  assert.equal(v6.gross, 530); assert.equal(v6.vat, 30); assert.equal(v6.net, 500);
  const v12 = a.totals.vat.find((v) => v.rate === 12), v25 = a.totals.vat.find((v) => v.rate === 25);
  assert.equal(v12.gross, 2200); assert.equal(v12.vat, 235.71); assert.equal(v12.net, 1964.29);
  assert.equal(v25.gross, 250); assert.equal(v25.vat, 50); assert.equal(v25.net, 200);
  assert.equal(a.totals.vatTotal, 315.71);
  assert.equal(a.totals.net, 2664.29);
  const odd = await mk([{ description: 'Okänd sats', qty: 1, unitPrice: 10, vatRate: 99 }]);
  assert.equal(odd.lines[0].vatRate, 12, 'an unknown rate falls back to 12 %');
  assert.equal((await del(`/api/admin/invoices/${odd.id}`)).status, 200);
  const due = new Date(a.date + 'T12:00'); due.setDate(due.getDate() + 30);
  assert.equal(a.dueDate, iso(due), 'due 30 days after the invoice date');

  const b = await mk([{ description: 'Catering lunch', qty: 10, unitPrice: 139 }]);
  const c = await mk([{ description: 'Catering middag', qty: 4, unitPrice: 169 }]);
  const draftToDelete = await mk([{ description: 'Fel', qty: 1, unitPrice: 1 }]);

  // drafts can be edited and deleted without touching the number series
  const edited = await (await post(`/api/admin/invoices/${b.id}`, { lines: [{ description: 'Catering lunch', qty: 12, unitPrice: 139 }] })).json();
  assert.equal(edited.invoice.totals.gross, 1668);
  assert.equal((await del(`/api/admin/invoices/${draftToDelete.id}`)).status, 200);
  assert.equal((await post(`/api/admin/invoices/${a.id}/status`, { status: 'void' })).status, 400, 'a draft is deleted, not voided');

  // numbers are assigned in the order invoices leave draft: b, then a, then c
  const setStatus = async (inv, status) => (await (await post(`/api/admin/invoices/${inv.id}/status`, { status })).json()).invoice;
  const b1 = await setStatus(b, 'sent');
  const a1 = await setStatus(a, 'sent');
  assert.equal(b1.number, 1001); assert.equal(a1.number, 1002);
  assert.equal((await post(`/api/admin/invoices/${a.id}`, { note: 'ändring' })).status, 400, 'a sent invoice is locked');
  assert.equal((await del(`/api/admin/invoices/${a.id}`)).status, 400, 'a numbered invoice cannot be deleted');

  const voided = await setStatus(a, 'void');
  assert.equal(voided.status, 'void'); assert.equal(voided.number, 1002, 'void keeps the number');
  assert.equal((await post(`/api/admin/invoices/${a.id}/status`, { status: 'sent' })).status, 400, 'void is final');

  const c1 = await setStatus(c, 'paid'); // paying a draft numbers it too
  assert.equal(c1.number, 1003, 'the voided number is never reused');
  assert.equal(c1.status, 'paid'); assert.ok(c1.paidAt);
  const b2 = await setStatus(b, 'paid');
  assert.equal(b2.number, 1001, 'number does not change when paid');

  const list = await get('/api/admin/invoices');
  const numbers = list.invoices.map((i) => i.number).filter(Boolean).sort();
  assert.deepEqual(numbers, [1001, 1002, 1003]);
  assert.equal(list.seller.name, 'Ichiban Sushi');
  assert.equal(list.mailConfigured, false);

  const html = await (await api(`/api/admin/invoices/${b.id}/html`)).text();
  assert.match(html, /Faktura/); assert.ok(html.includes('1001')); assert.ok(html.includes('Göteborgs Kontor AB'));
  assert.ok(html.includes('BETALD')); assert.ok(html.includes('Moms 12 %'));
  const htmlA = await (await api(`/api/admin/invoices/${a.id}/html`)).text();
  for (const r of [6, 12, 25]) assert.ok(htmlA.includes(`Moms ${r} %`), `printable invoice shows the ${r} % row`);
  assert.ok(htmlA.includes('MAKULERAD'));
  assert.ok(html.includes('1 668,00 kr') || html.includes('1 668,00 kr') || html.includes('1668,00 kr'));

  const send = await post(`/api/admin/invoices/${b.id}/send`);
  assert.equal(send.status, 400);
  assert.match((await send.json()).error, /E-post är inte konfigurerad/);
});

test('invoice from an existing order copies its lines', async () => {
  const r = await post('/api/admin/invoices', { orderId: tillOrder.id, customer: CUSTOMER });
  assert.equal(r.status, 201);
  const inv = (await r.json()).invoice;
  assert.equal(inv.orderId, tillOrder.id);
  assert.equal(inv.lines.length, tillOrder.lines.length);
  assert.equal(inv.totals.gross, tillOrder.subtotal);
  assert.ok(inv.lines.every((l) => l.vatRate === 6), 'lines take the VAT rate of the (takeaway) order');
  assert.deepEqual(inv.totals.vat.map((v) => v.rate), [6]);
  assert.equal((await post('/api/admin/invoices', { orderId: '11111111-1111-1111-1111-111111111111', customer: CUSTOMER })).status, 404);
});
