'use strict';
// Back office: till + phone orders, calendar, reports + CSV, staff timecards + pay summary, invoices.
// Data files (in DATA_DIR): staff.json, timecards.json, invoices.json. Everything here is PIN-protected.
module.exports = function init(ctx) {
  const { crypto, sendJson, readJsonBody, sanitizeStr, isAdmin, loadJson, saveJson, pad3, fmt2, isoDate, esc } = ctx;

  let staff = loadJson('staff.json', []);
  let timecards = loadJson('timecards.json', []);
  let invoices = loadJson('invoices.json', []);

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^\d{2}:\d{2}$/;
  const localDate = (iso) => isoDate(new Date(iso)); // restaurant-local calendar day of a timestamp
  const round2 = (n) => Math.round(n * 100) / 100;
  const int = (v, min, max, dflt = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt; };
  function range(url) {
    const today = isoDate(new Date());
    let from = sanitizeStr(url.searchParams.get('from'), 10), to = sanitizeStr(url.searchParams.get('to'), 10);
    if (!DATE_RE.test(from)) from = today;
    if (!DATE_RE.test(to)) to = from > today ? from : today;
    if (to < from) [from, to] = [to, from];
    return { from, to };
  }
  function csv(rows) {
    const cell = (v) => { const s = v == null ? '' : String(v); return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
  }
  function sendCsv(res, filename, rows) {
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' });
    res.end(csv(rows));
  }
  const dec = (n) => String(round2(n)).replace('.', ','); // Swedish decimal comma for spreadsheets

  // ================================================================ 1. manual orders + till
  const PAY_NOW = ['cash', 'card', 'swish-manual'];
  // VAT percent of an order: stored on it at the time of sale; the core decides for older orders
  // (takeaway food 6 % from 1 Apr 2026 to 31 Dec 2027, eat-in 12 %). Prices always include VAT.
  const rateOf = (o) => (o.vatRate != null ? o.vatRate : ctx.vatRateFor ? ctx.vatRateFor(o) : (o.serviceType === 'dinein' ? 12 : 6));
  // VAT inside an order: on everything but the tip, at the order's own rate
  function vatOf(o) { const r = rateOf(o); const base = o.total - (o.tip || 0); return { rate: r, base, vat: ctx.vatIn ? ctx.vatIn(base, r) : Math.round(base * r / (100 + r)) }; }
  function vatSplit(list) {
    const m = new Map();
    for (const o of list) { const v = vatOf(o); const g = m.get(v.rate) || { rate: v.rate, orders: 0, gross: 0, vat: 0 }; g.orders++; g.gross += v.base; g.vat += v.vat; m.set(v.rate, g); }
    return [...m.values()].sort((a, b) => a.rate - b.rate).map((g) => ({ ...g, net: g.gross - g.vat }));
  }
  function createManualOrder(body, req) {
    const items = Array.isArray(body.items) ? body.items.slice(0, 80) : [];
    if (!items.length) throw new Error('Varukorgen är tom.');
    if (items.some((x) => !x || typeof x !== 'object')) throw new Error('Okänd rätt i varukorgen.');
    const { lines, subtotal } = ctx.buildLines(items, true); // staff = true: selling a "sold out" dish is their call
    const source = body.source === 'manual' ? 'manual' : 'pos';
    const method = [...PAY_NOW, 'pickup'].includes(body.paymentMethod) ? body.paymentMethod : 'pickup';
    const paidNow = PAY_NOW.includes(method);
    const discountKr = int(body.discountKr, 0, subtotal, 0);
    const tip = int(body.tip, 0, 10000, 0);
    const total = subtotal - discountKr + tip;
    const now = new Date();
    const pk = body.pickup || {};
    const date = DATE_RE.test(String(pk.date || '')) ? String(pk.date) : isoDate(now);
    const time = TIME_RE.test(String(pk.time || '')) ? String(pk.time) : fmt2(now.getHours()) + ':' + fmt2(now.getMinutes());
    const dineIn = body.serviceType === 'dinein';
    const order = {
      id: crypto.randomUUID(),
      number: ctx.nextOrderNumber(),
      token: crypto.randomBytes(12).toString('hex'),
      createdAt: now.toISOString(),
      status: source === 'pos' ? 'accepted' : 'new',
      paid: paidNow,
      paymentMethod: method,
      serviceType: dineIn ? 'dinein' : 'pickup',
      guests: dineIn ? int(body.guests, 1, 40, 1) : 0,
      lang: 'sv',
      customer: { name: sanitizeStr(body.name, 80) || 'Kassa', phone: sanitizeStr(body.phone, 30).replace(/[^\d+\s()-]/g, ''), email: sanitizeStr(body.email, 120) },
      note: sanitizeStr(body.note, 500),
      pickup: { date, time },
      lines,
      source,
      vatRate: rateOf({ serviceType: dineIn ? 'dinein' : 'pickup', createdAt: now.toISOString() }), // percent, fixed at the time of sale
      subtotal,
      tip,
      total,
      due: total,
      events: [],
    };
    if (discountKr) order.discount = { label: sanitizeStr(body.discountLabel, 60) || 'Rabatt', amount: discountKr };
    if (paidNow) order.paidAt = order.createdAt;
    ctx.logEvent(order, 'created');
    if (paidNow) ctx.logEvent(order, 'paid');
    if (source === 'pos') ctx.logEvent(order, 'accepted');
    ctx.orders.push(order);
    ctx.saveOrders();
    ctx.broadcast('order', ctx.publicAdminOrder(order));
    ctx.emit('order:created', order, req);
    console.log(`ORDER #${order.number} (${source}/${method}) ${order.customer.name} — ${total} kr`);
    return order;
  }
  // the core's admin order shape (it carries the price parts and VAT) plus when it was paid
  const fullOrder = (o) => ({ ...ctx.publicAdminOrder(o), paidAt: o.paidAt || null });

  // ================================================================ 2 + 3. calendar and reports
  const counted = (o) => o.status !== 'pending_payment';
  const earns = (o) => counted(o) && o.status !== 'cancelled' && !o.refunded;

  function calendar(month) {
    const [y, m] = month.split('-').map(Number);
    const days = {};
    const n = new Date(y, m, 0).getDate();
    for (let d = 1; d <= n; d++) {
      const key = `${y}-${fmt2(m)}-${fmt2(d)}`;
      days[key] = { date: key, orders: 0, revenue: 0, bookings: 0, guests: 0, closed: Boolean(ctx.closureFor(key)) };
    }
    for (const o of ctx.orders) { // by the day the food is for
      const day = days[o.pickup && o.pickup.date];
      if (!day || !earns(o)) continue;
      day.orders++; day.revenue += o.total;
    }
    for (const r of ctx.reservations) {
      const day = days[r.date];
      if (!day || r.status === 'cancelled') continue;
      day.bookings++; day.guests += r.guests || 0;
    }
    return { month, days: Object.values(days) };
  }

  function stats(from, to) {
    const inRange = ctx.orders.filter((o) => counted(o) && localDate(o.createdAt) >= from && localDate(o.createdAt) <= to);
    const good = inRange.filter(earns);
    const sum = (list, f) => list.reduce((s, o) => s + (f(o) || 0), 0);
    const revenue = sum(good, (o) => o.total);
    const tips = sum(good, (o) => o.tip);
    const group = (keyOf) => { const m = new Map(); for (const o of good) { const k = keyOf(o); const g = m.get(k) || { key: k, count: 0, revenue: 0 }; g.count++; g.revenue += o.total; m.set(k, g); } return [...m.values()]; };
    const itemMap = new Map();
    for (const o of good) for (const l of o.lines) { const g = itemMap.get(l.id) || { id: l.id, name: l.name, qty: 0, revenue: 0 }; g.qty += l.qty; g.revenue += l.lineTotal; itemMap.set(l.id, g); }
    const items = [...itemMap.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
    const online = good.filter((o) => o.paid && (o.paymentMethod === 'online' || o.paymentMethod === 'swish'));
    const refunded = inRange.filter((o) => o.refunded);
    const vatByRate = vatSplit(good); // a tip is not a sale of food: no VAT on it
    return {
      from, to,
      revenue, orders: good.length, average: good.length ? Math.round(revenue / good.length) : 0,
      paidOnline: { count: online.length, revenue: sum(online, (o) => o.total) },
      atRestaurant: { count: good.length - online.length, revenue: revenue - sum(online, (o) => o.total) },
      byPayment: group((o) => o.paymentMethod || 'pickup').sort((a, b) => b.revenue - a.revenue),
      byService: group((o) => o.serviceType || 'pickup'),
      bySource: group((o) => o.source || 'online'),
      byDay: group((o) => localDate(o.createdAt)).sort((a, b) => a.key.localeCompare(b.key)),
      byHour: group((o) => new Date(o.createdAt).getHours()).sort((a, b) => a.key - b.key),
      topItems: items.slice(0, 15), allItems: items,
      tips, discounts: sum(good, (o) => o.discount && o.discount.amount), serviceFees: sum(good, (o) => o.serviceFee),
      refunds: { count: refunded.length, amount: sum(refunded, (o) => o.total) },
      cancelled: inRange.filter((o) => o.status === 'cancelled' && !o.refunded).length,
      vatByRate, vat: vatByRate.reduce((s, r) => s + r.vat, 0), net: vatByRate.reduce((s, r) => s + r.net, 0),
    };
  }

  // ================================================================ 4. staff, timecards, pay summary
  const codeHash = (code) => ctx.hmac('staffcode:' + code);
  const publicStaff = (s) => ({ id: s.id, name: s.name, role: s.role || '', hourlyRate: s.hourlyRate || 0, active: s.active !== false, hasCode: Boolean(s.code), access: s.access || 'none', mustChange: Boolean(s.mustChange) });
  // Staff log in to the dashboard with their own code. access = none (time clock only) | kok (kitchen screen in the app) | kassa | admin | owner.
  const ACCESS = ['none', 'kok', 'kassa', 'admin', 'owner'];
  const findByCode = (code) => (/^\d{4,8}$/.test(String(code)) ? staff.find((x) => x.active !== false && x.code && ctx.timingEqual(x.code, codeHash(String(code)))) : null) || null;
  ctx.services.staffAuth = {
    byCode: (code) => { const s = findByCode(code); return s ? { id: s.id, name: s.name, access: s.access || 'none', sv: s.sv || 0, mustChange: Boolean(s.mustChange) } : null; },
    byId: (id) => { const s = staff.find((x) => x.id === id && x.active !== false); return s ? { id: s.id, name: s.name, access: s.access || 'none', sv: s.sv || 0, mustChange: Boolean(s.mustChange) } : null; },
    // the person chooses their own code (first login, or any time): six digits, not the one they were given,
    // not anyone else's. Returns the new session version, or throws with a message for the person.
    setOwnCode(id, code, forbidden) {
      const s = staff.find((x) => x.id === id && x.active !== false);
      if (!s) throw new Error('Okänd personal.');
      code = String(code || '');
      if (!/^\d{6}$/.test(code)) throw new Error('Koden ska vara 6 siffror.');
      if (/^(\d)\1{5}$/.test(code) || '0123456789'.includes(code) || '9876543210'.includes(code)) throw new Error('Välj en kod som är svårare att gissa.');
      const h = codeHash(code);
      if (s.code && ctx.timingEqual(s.code, h)) throw new Error('Välj en annan kod än den du fick.');
      if ((forbidden || []).includes(code) || staff.some((x) => x.id !== s.id && x.code === h)) throw new Error('Den koden går inte att använda — välj en annan.');
      s.code = h; s.codeLen = 6; s.mustChange = false; s.sv = (s.sv || 0) + 1;
      saveJson('staff.json', staff);
      return s.sv;
    },
  };
  const openCard = (staffId) => timecards.find((c) => c.staffId === staffId && !c.out);
  function cardMinutes(c) { return c.out ? Math.max(0, Math.round((new Date(c.out) - new Date(c.in)) / 60000) - (c.breakMin || 0)) : 0; }
  function publicCard(c) { const s = staff.find((x) => x.id === c.staffId); return { ...c, name: s ? s.name : '?', minutes: cardMinutes(c) }; }
  function staffFields(body, s) {
    if ('name' in body) { const name = sanitizeStr(body.name, 60); if (name.length < 2) throw new Error('Ange namn.'); s.name = name; }
    if ('role' in body) s.role = sanitizeStr(body.role, 40);
    if ('hourlyRate' in body) s.hourlyRate = Math.max(0, Math.min(5000, round2(parseFloat(String(body.hourlyRate).replace(',', '.')) || 0)));
    const before = `${s.access || 'none'}|${s.code || ''}|${s.active !== false}`;
    if ('active' in body) s.active = !!body.active;
    if ('access' in body) { if (!ACCESS.includes(body.access)) throw new Error('Okänd behörighet.'); s.access = body.access; }
    if ('code' in body && body.code !== '') {
      const code = String(body.code);
      if (!/^\d{4,6}$/.test(code)) throw new Error('Koden ska vara 4–6 siffror.');
      const h = codeHash(code);
      if (staff.some((x) => x.id !== s.id && x.code === h)) throw new Error('Koden används redan av någon annan.');
      s.code = h; s.codeLen = code.length;
      if ((s.access || body.access || 'none') !== 'none') s.mustChange = body.mustChange !== false; // the person picks their own at first login
    }
    // a code that opens the dashboard must be six digits: four can be guessed
    if ((s.access || 'none') !== 'none') {
      if (!s.code) throw new Error('Den här behörigheten kräver en egen kod på 6 siffror.');
      if ((s.codeLen || 0) < 6) throw new Error('Den här behörigheten kräver en kod på 6 siffror — ange en ny kod.');
    }
    // new rights, a new code or a stop: every open dashboard session of this person ends
    if (`${s.access || 'none'}|${s.code || ''}|${s.active !== false}` !== before) s.sv = (s.sv || 0) + 1;
  }
  function isoOrNull(v) { if (!v) return null; const d = new Date(v); return isNaN(d) ? undefined : d.toISOString(); }
  function cardFields(body, c) {
    if ('staffId' in body) { if (!staff.some((s) => s.id === body.staffId)) throw new Error('Okänd personal.'); c.staffId = body.staffId; }
    if ('in' in body) { const v = isoOrNull(body.in); if (!v) throw new Error('Ogiltig starttid.'); c.in = v; }
    if ('out' in body) { const v = isoOrNull(body.out); if (v === undefined) throw new Error('Ogiltig sluttid.'); c.out = v; }
    if ('breakMin' in body) c.breakMin = int(body.breakMin, 0, 600, 0);
    if ('note' in body) c.note = sanitizeStr(body.note, 200);
    if (!c.staffId || !c.in) throw new Error('Personal och starttid krävs.');
    if (c.out && new Date(c.out) <= new Date(c.in)) throw new Error('Sluttiden måste vara efter starttiden.');
    if (c.out && new Date(c.out) - new Date(c.in) > 24 * 3600 * 1000) throw new Error('Ett pass kan vara högst 24 timmar.');
  }
  function payroll(from, to) {
    const rows = new Map();
    let openShifts = 0;
    for (const c of timecards) {
      const d = localDate(c.in);
      if (d < from || d > to) continue;
      if (!c.out) { openShifts++; continue; }
      const s = staff.find((x) => x.id === c.staffId);
      const r = rows.get(c.staffId) || { staffId: c.staffId, name: s ? s.name : '?', role: s ? s.role || '' : '', rate: s ? s.hourlyRate || 0 : 0, shifts: 0, minutes: 0, breakMin: 0 };
      r.shifts++; r.minutes += cardMinutes(c); r.breakMin += c.breakMin || 0;
      rows.set(c.staffId, r);
    }
    const list = [...rows.values()].map((r) => ({ ...r, hours: round2(r.minutes / 60), gross: round2(r.minutes / 60 * r.rate) })).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    return { from, to, rows: list, totalHours: round2(list.reduce((s, r) => s + r.hours, 0)), totalGross: round2(list.reduce((s, r) => s + r.gross, 0)), openShifts };
  }

  // ================================================================ 5. invoices
  const SELLER_DEFAULT = { name: 'Ichiban Sushi', orgNr: '', vatNr: '', address: 'Södra Vägen 91, 412 63 Göteborg', phone: '031-83 17 86', email: '', bankgiro: '', swish: '', iban: '', fskatt: false };
  const seller = () => { const c = ctx.settings.company || {}; const out = { ...SELLER_DEFAULT }; for (const k of Object.keys(out)) if (c[k] != null && c[k] !== '') out[k] = c[k]; return out; };
  function invoiceTotals(inv) {
    const byRate = new Map();
    let gross = 0;
    for (const l of inv.lines) {
      const g = round2(l.qty * l.unitPrice);
      gross += g;
      const r = byRate.get(l.vatRate) || { rate: l.vatRate, gross: 0 };
      r.gross += g; byRate.set(l.vatRate, r);
    }
    const vat = [...byRate.values()].sort((a, b) => a.rate - b.rate).map((r) => { const g = round2(r.gross); const v = round2(g * r.rate / (100 + r.rate)); return { rate: r.rate, gross: g, vat: v, net: round2(g - v) }; });
    return { gross: round2(gross), vat, vatTotal: round2(vat.reduce((s, r) => s + r.vat, 0)), net: round2(vat.reduce((s, r) => s + r.net, 0)) };
  }
  const publicInvoice = (inv) => ({ ...inv, totals: invoiceTotals(inv) });
  function addDays(dateStr, n) { const d = new Date(dateStr + 'T12:00'); d.setDate(d.getDate() + n); return isoDate(d); }
  function invoiceFields(body, inv) {
    if ('date' in body) { if (!DATE_RE.test(String(body.date))) throw new Error('Ogiltigt fakturadatum.'); inv.date = String(body.date); }
    if ('dueDate' in body && body.dueDate) { if (!DATE_RE.test(String(body.dueDate))) throw new Error('Ogiltigt förfallodatum.'); inv.dueDate = String(body.dueDate); }
    if (body.customer) {
      const c = body.customer;
      inv.customer = { name: sanitizeStr(c.name, 120), orgNr: sanitizeStr(c.orgNr, 40), address: String(c.address || '').replace(/[\x00-\x09\x0b-\x1f]/g, ' ').trim().slice(0, 300), email: sanitizeStr(c.email, 120), reference: sanitizeStr(c.reference, 120) };
    }
    if (Array.isArray(body.lines)) {
      inv.lines = body.lines.slice(0, 100).map((l) => ({
        description: sanitizeStr(l.description, 200),
        qty: Math.max(0, Math.min(100000, round2(parseFloat(String(l.qty).replace(',', '.')) || 0))),
        unitPrice: Math.max(0, Math.min(10000000, round2(parseFloat(String(l.unitPrice).replace(',', '.')) || 0))),
        vatRate: [6, 12, 25].includes(parseInt(l.vatRate, 10)) ? parseInt(l.vatRate, 10) : 12,
      })).filter((l) => l.description && l.qty > 0);
    }
    if ('note' in body) inv.note = sanitizeStr(body.note, 500);
    if (!inv.customer || inv.customer.name.length < 2) throw new Error('Ange kundens namn.');
    if (!inv.lines || !inv.lines.length) throw new Error('Lägg till minst en rad.');
    if (inv.dueDate < inv.date) throw new Error('Förfallodatum ligger före fakturadatum.');
  }
  // numbers are handed out once, in order, when an invoice leaves draft — and never reused
  function assignNumber(inv) {
    if (inv.number) return;
    const start = parseInt(ctx.settings.invoiceStart, 10) || 1001;
    inv.number = Math.max(start - 1, ...invoices.map((x) => x.number || 0)) + 1;
    inv.sentAt = new Date().toISOString();
  }
  const money = (n) => round2(n).toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' kr';
  function invoiceHtml(inv) {
    const s = seller(); const t = invoiceTotals(inv); const c = inv.customer;
    const nl = (v) => esc(v).replace(/\n/g, '<br>');
    const rows = inv.lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="r">${String(l.qty).replace('.', ',')}</td><td class="r">${money(l.unitPrice)}</td><td class="r">${l.vatRate} %</td><td class="r">${money(l.qty * l.unitPrice)}</td></tr>`).join('');
    const vatRows = t.vat.map((v) => `<tr><td>Moms ${v.rate} % (på ${money(v.net)})</td><td class="r">${money(v.vat)}</td></tr>`).join('');
    const pay = [s.bankgiro && `Bankgiro: <b>${esc(s.bankgiro)}</b>`, s.swish && `Swish: <b>${esc(s.swish)}</b>`, s.iban && `IBAN: <b>${esc(s.iban)}</b>`].filter(Boolean).join(' &nbsp;·&nbsp; ');
    const title = inv.number ? `Faktura ${inv.number}` : 'Faktura (utkast)';
    return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${esc(title)} — ${esc(s.name)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; } body { font-family: Helvetica, Arial, sans-serif; color: #1c1a17; font-size: 11pt; line-height: 1.45; max-width: 180mm; margin: 0 auto; padding: 10mm 0; }
  h1 { font-size: 24pt; margin: 0; letter-spacing: 0.02em; } .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #8a0018; padding-bottom: 6mm; margin-bottom: 8mm; }
  .seller { font-size: 16pt; font-weight: bold; color: #8a0018; } .muted { color: #6b655c; font-size: 9.5pt; }
  .cols { display: flex; justify-content: space-between; gap: 10mm; margin-bottom: 8mm; } .cols > div { flex: 1; }
  .lbl { text-transform: uppercase; letter-spacing: 0.1em; font-size: 8pt; color: #6b655c; margin-bottom: 1mm; }
  table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.08em; color: #6b655c; border-bottom: 1px solid #1c1a17; padding: 2mm 1.5mm; }
  td { padding: 2.2mm 1.5mm; border-bottom: 1px solid #ddd6cc; vertical-align: top; } .r { text-align: right; white-space: nowrap; }
  .sum { width: 82mm; margin: 6mm 0 0 auto; } .sum td { border: 0; padding: 1mm 1.5mm; } .sum .tot td { font-size: 14pt; font-weight: bold; border-top: 2px solid #1c1a17; padding-top: 2.5mm; }
  .pay { margin-top: 10mm; padding: 4mm 5mm; background: #f6f1ea; border-radius: 2mm; } .foot { margin-top: 12mm; border-top: 1px solid #ddd6cc; padding-top: 3mm; font-size: 9pt; color: #6b655c; }
  .stamp { display: inline-block; border: 2px solid; padding: 1mm 4mm; font-weight: bold; letter-spacing: 0.1em; transform: rotate(-4deg); margin-top: 2mm; }
  @media print { body { padding: 0; } .noprint { display: none; } }
</style></head><body>
<p class="noprint" style="text-align:right"><button onclick="window.print()" style="padding:8px 16px;font-size:11pt">Skriv ut / spara som PDF</button></p>
<div class="head"><div><div class="seller">${esc(s.name)}</div><div class="muted">${nl(s.address)}${s.phone ? '<br>' + esc(s.phone) : ''}${s.email ? ' · ' + esc(s.email) : ''}</div></div>
  <div style="text-align:right"><h1>Faktura</h1><div>${inv.number ? 'Nr <b>' + inv.number + '</b>' : '<b>UTKAST</b>'}</div>
  ${inv.status === 'paid' ? '<div class="stamp" style="color:#2f7d43">BETALD</div>' : inv.status === 'void' ? '<div class="stamp" style="color:#8a0018">MAKULERAD</div>' : ''}</div></div>
<div class="cols">
  <div><div class="lbl">Faktureras till</div><b>${esc(c.name)}</b><br>${c.orgNr ? 'Org.nr ' + esc(c.orgNr) + '<br>' : ''}${nl(c.address)}${c.email ? '<br>' + esc(c.email) : ''}</div>
  <div><div class="lbl">Uppgifter</div>Fakturadatum: <b>${esc(inv.date)}</b><br>Förfallodatum: <b>${esc(inv.dueDate)}</b>${c.reference ? '<br>Er referens: ' + esc(c.reference) : ''}${inv.number ? '<br>Ange vid betalning: <b>' + inv.number + '</b>' : ''}</div>
</div>
<table><thead><tr><th>Beskrivning</th><th class="r">Antal</th><th class="r">À-pris</th><th class="r">Moms</th><th class="r">Belopp</th></tr></thead><tbody>${rows}</tbody></table>
<table class="sum"><tr><td>Netto (exkl. moms)</td><td class="r">${money(t.net)}</td></tr>${vatRows}<tr class="tot"><td>Att betala</td><td class="r">${money(t.gross)}</td></tr></table>
<p class="muted" style="text-align:right">Priserna är angivna inklusive moms.</p>
${inv.note ? `<p>${nl(inv.note)}</p>` : ''}
<div class="pay"><div class="lbl">Betalning</div>${pay || 'Betalningsuppgifter saknas — lägg in bankgiro/Swish under Inställningar.'}<br>Betalningsvillkor: senast ${esc(inv.dueDate)}. Vid försenad betalning debiteras dröjsmålsränta enligt räntelagen.</div>
<div class="foot">${esc(s.name)}${s.orgNr ? ' · Org.nr ' + esc(s.orgNr) : ''}${s.vatNr ? ' · Momsreg.nr ' + esc(s.vatNr) : ''}${s.fskatt ? ' · Godkänd för F-skatt' : ''}</div>
</body></html>`;
  }

  // ================================================================ routes
  function clock(s) {
    const now = new Date().toISOString();
    let card = openCard(s.id); let action;
    if (card) { card.out = now; action = 'out'; }
    else { card = { id: crypto.randomUUID(), staffId: s.id, in: now, out: null, breakMin: 0, note: '' }; timecards.push(card); action = 'in'; }
    saveJson('timecards.json', timecards);
    return { action, staff: { id: s.id, name: s.name }, card: { in: card.in, out: card.out, minutes: cardMinutes(card) } };
  }
  async function route(req, res, url, p) {
    // the time clock on the staff page (/personal) needs no dashboard login, only the person's own code
    if (p === '/api/staff/timeclock' && req.method === 'POST') {
      if (ctx.rateLimited(req, 8, 'clock')) { sendJson(res, 429, { error: 'För många försök — vänta en minut.' }); return true; }
      let body; try { body = await readJsonBody(req); } catch { sendJson(res, 400, { error: 'Ogiltig förfrågan.' }); return true; }
      const s = findByCode(body.code);
      if (!s) { sendJson(res, 404, { error: 'Okänd kod.' }); return true; }
      sendJson(res, 200, clock(s)); return true;
    }
    if (!p.startsWith('/api/admin/')) return false;
    const GET = req.method === 'GET', POST = req.method === 'POST', DELETE = req.method === 'DELETE';
    const mine = p === '/api/admin/orders/manual' || /^\/api\/admin\/orders\/[a-f0-9-]+\/pay$/.test(p)
      || /^\/api\/admin\/(calendar|stats|overview|export|staff|timeclock|timecards|payroll|invoices)(\/|$)/.test(p);
    if (!mine) return false;
    if (!isAdmin(req)) { sendJson(res, 401, { error: 'unauthorized' }); return true; }
    const bad = (msg, code = 400) => { sendJson(res, code, { error: msg }); return true; };
    const ok = (obj, code = 200) => { sendJson(res, code, obj); return true; };
    let m;

    // ---- till + phone orders
    if (p === '/api/admin/orders/manual' && POST) {
      const body = await readJsonBody(req);
      try { return ok({ order: fullOrder(createManualOrder(body, req)) }, 201); } catch (e) { return bad(e.message); }
    }
    if ((m = p.match(/^\/api\/admin\/orders\/([a-f0-9-]+)\/pay$/)) && POST) {
      const body = await readJsonBody(req);
      const o = ctx.orders.find((x) => x.id === m[1]);
      if (!o) return bad('not found', 404);
      if (!PAY_NOW.includes(body.method)) return bad('Välj betalsätt: kontant, kort eller Swish.');
      if (o.paid) return bad('Ordern är redan betald.');
      if (o.status === 'cancelled' || o.status === 'pending_payment') return bad('Ordern kan inte betalas i det här läget.');
      o.paid = true; o.paidAt = new Date().toISOString(); o.paymentMethod = body.method; o.counterPaid = true;
      ctx.logEvent(o, 'paid'); o.updatedAt = o.paidAt;
      ctx.saveOrders();
      ctx.broadcast('order-status', { id: o.id, status: o.status });
      return ok({ order: fullOrder(o) });
    }

    // ---- calendar
    if (p === '/api/admin/calendar' && GET) {
      let month = sanitizeStr(url.searchParams.get('month'), 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) month = isoDate(new Date()).slice(0, 7);
      return ok(calendar(month));
    }
    if (p === '/api/admin/calendar/day' && GET) {
      const date = sanitizeStr(url.searchParams.get('date'), 10);
      if (!DATE_RE.test(date)) return bad('bad date');
      const orders = ctx.orders.filter((o) => counted(o) && o.pickup && o.pickup.date === date).sort((a, b) => a.pickup.time.localeCompare(b.pickup.time)).map(fullOrder);
      const bookings = ctx.reservations.filter((r) => r.date === date).sort((a, b) => a.time.localeCompare(b.time))
        .map((r) => ({ id: r.id, name: r.name, phone: r.phone, guests: r.guests, time: r.time, status: r.status, note: r.note || '' }));
      const c = ctx.closureFor(date);
      return ok({ date, orders, bookings, closed: Boolean(c), closureMessage: c ? c.message || '' : '' });
    }

    // ---- overview: how the restaurant is doing right now, on one screen (the first thing admin and owner see)
    if (p === '/api/admin/overview' && GET) {
      const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return isoDate(d); };
      const today = day(0);
      const brief = (d) => { const x = stats(d, d); return { date: d, revenue: x.revenue, orders: x.orders, average: x.average }; };
      const t = stats(today, today);
      const week = []; for (let i = 6; i >= 0; i--) week.push(brief(day(i)));
      const open = ctx.orders.filter((o) => counted(o) && ['new', 'accepted', 'ready'].includes(o.status));
      const bookings = ctx.reservations.filter((r) => r.date === today && r.status !== 'cancelled').sort((a, b) => a.time.localeCompare(b.time));
      const closure = ctx.closureFor(today);
      return ok({
        today: { date: today, revenue: t.revenue, orders: t.orders, average: t.average, refunds: t.refunds, cancelled: t.cancelled,
          paidOnline: t.paidOnline, atRestaurant: t.atRestaurant, bySource: t.bySource, byService: t.byService, topItems: t.topItems.slice(0, 5) },
        yesterday: brief(day(1)), lastWeek: brief(day(7)), week,
        live: { waiting: open.filter((o) => o.status === 'new').length, cooking: open.filter((o) => o.status === 'accepted').length, ready: open.filter((o) => o.status === 'ready').length,
          oldestWaitingMin: open.filter((o) => o.status === 'new').reduce((m, o) => Math.max(m, Math.round((Date.now() - new Date(o.updatedAt || o.createdAt)) / 60000)), 0) },
        bookings: { count: bookings.length, guests: bookings.reduce((n, r) => n + (r.guests || 0), 0), toConfirm: ctx.reservations.filter((r) => r.status === 'new' && r.date >= today).length,
          next: bookings.slice(0, 6).map((r) => ({ time: r.time, guests: r.guests, name: r.name, status: r.status })) },
        ordering: { paused: Boolean(ctx.settings.orderingPaused), closedToday: Boolean(closure), closureMessage: closure ? closure.message || '' : '' },
        system: { mail: Boolean(ctx.mailer.configured), ownerInbox: ctx.notifyEmail(), onlinePayment: Boolean(ctx.ONLINE_PAYMENT) },
      });
    }

    // ---- reports
    if (p === '/api/admin/stats' && GET) { const { from, to } = range(url); const s = stats(from, to); delete s.allItems; return ok(s); }
    if (p === '/api/admin/export/orders.csv' && GET) {
      const { from, to } = range(url);
      const rows = [['Datum', 'Tid', 'Nr', 'Status', 'Kanal', 'Typ', 'Kund', 'Telefon', 'Rader', 'Delsumma', 'Rabatt', 'Serviceavgift', 'Dricks', 'Totalt', 'Momssats %', 'Varav moms', 'Betald', 'Betalsätt', 'Återbetald', 'Hämtas']];
      for (const o of ctx.orders) {
        const d = localDate(o.createdAt);
        if (!counted(o) || d < from || d > to) continue;
        const t = new Date(o.createdAt);
        rows.push([d, fmt2(t.getHours()) + ':' + fmt2(t.getMinutes()), pad3(o.number), o.status, o.source || 'online', o.serviceType || 'pickup', o.customer.name, o.customer.phone,
          o.lines.map((l) => `${l.qty}x ${l.name}${l.option ? ' (' + l.option + ')' : ''}`).join(', '),
          o.subtotal != null ? o.subtotal : o.total, o.discount ? o.discount.amount : 0, o.serviceFee || 0, o.tip || 0, o.total,
          rateOf(o), vatOf(o).vat, o.paid ? 'ja' : 'nej', o.paymentMethod, o.refunded ? 'ja' : 'nej', `${o.pickup.date} ${o.pickup.time}`]);
      }
      sendCsv(res, `ichiban-ordrar-${from}_${to}.csv`, rows); return true;
    }
    if (p === '/api/admin/export/items.csv' && GET) {
      const { from, to } = range(url);
      sendCsv(res, `ichiban-ratter-${from}_${to}.csv`, [['Rätt', 'Antal', 'Försäljning (kr)'], ...stats(from, to).allItems.map((i) => [i.name, i.qty, i.revenue])]); return true;
    }
    if (p === '/api/admin/export/payroll.csv' && GET) {
      const { from, to } = range(url); const pr = payroll(from, to);
      sendCsv(res, `ichiban-lonunderlag-${from}_${to}.csv`, [['Namn', 'Roll', 'Pass', 'Timmar', 'Rast (min)', 'Timlön', 'Brutto (kr)'],
        ...pr.rows.map((r) => [r.name, r.role, r.shifts, dec(r.hours), r.breakMin, dec(r.rate), dec(r.gross)]), ['Summa', '', '', dec(pr.totalHours), '', '', dec(pr.totalGross)]]); return true;
    }

    // ---- staff
    if (p === '/api/admin/staff' && GET) return ok({ staff: staff.map(publicStaff), clockedIn: timecards.filter((c) => !c.out).map(publicCard) });
    if (p === '/api/admin/staff' && POST) {
      const body = await readJsonBody(req);
      const s = { id: crypto.randomUUID(), name: '', role: '', hourlyRate: 0, code: '', active: true, createdAt: new Date().toISOString() };
      try { staffFields({ name: '', ...body }, s); } catch (e) { return bad(e.message); }
      staff.push(s); saveJson('staff.json', staff);
      return ok({ staff: publicStaff(s) }, 201);
    }
    if ((m = p.match(/^\/api\/admin\/staff\/([a-f0-9-]+)$/))) {
      const s = staff.find((x) => x.id === m[1]);
      if (!s) return bad('not found', 404);
      if (POST) {
        const body = await readJsonBody(req);
        const copy = { ...s };
        try { staffFields(body, copy); } catch (e) { return bad(e.message); }
        Object.assign(s, copy); saveJson('staff.json', staff);
        return ok({ staff: publicStaff(s) });
      }
      if (DELETE) { // people with recorded hours are kept (inactive) so old pay summaries still add up
        if (timecards.some((c) => c.staffId === s.id)) { s.active = false; s.code = ''; s.access = 'none'; s.sv = (s.sv || 0) + 1; } else staff = staff.filter((x) => x.id !== s.id);
        saveJson('staff.json', staff);
        return ok({ ok: true, deactivated: staff.includes(s) });
      }
    }
    if (p === '/api/admin/timeclock' && POST) {
      const body = await readJsonBody(req);
      const s = findByCode(body.code);
      if (!s) return bad('Okänd kod.', 404);
      const r = clock(s);
      return ok({ ...r, card: publicCard(openCard(s.id) || timecards.filter((c) => c.staffId === s.id).pop()) });
    }
    if (p === '/api/admin/timecards' && GET) {
      const { from, to } = range(url);
      const list = timecards.filter((c) => { const d = localDate(c.in); return d >= from && d <= to; }).sort((a, b) => b.in.localeCompare(a.in)).map(publicCard);
      return ok({ from, to, timecards: list });
    }
    if (p === '/api/admin/timecards' && POST) {
      const body = await readJsonBody(req);
      const c = { id: crypto.randomUUID(), staffId: '', in: '', out: null, breakMin: 0, note: '', editedBy: 'admin' };
      try { cardFields(body, c); } catch (e) { return bad(e.message); }
      timecards.push(c); saveJson('timecards.json', timecards);
      return ok({ timecard: publicCard(c) }, 201);
    }
    if ((m = p.match(/^\/api\/admin\/timecards\/([a-f0-9-]+)$/))) {
      const c = timecards.find((x) => x.id === m[1]);
      if (!c) return bad('not found', 404);
      if (POST) {
        const body = await readJsonBody(req);
        const copy = { ...c };
        try { cardFields(body, copy); } catch (e) { return bad(e.message); }
        Object.assign(c, copy, { editedBy: 'admin', editedAt: new Date().toISOString() }); saveJson('timecards.json', timecards);
        return ok({ timecard: publicCard(c) });
      }
      if (DELETE) { timecards = timecards.filter((x) => x.id !== c.id); saveJson('timecards.json', timecards); return ok({ ok: true }); }
    }
    if (p === '/api/admin/payroll' && GET) { const { from, to } = range(url); return ok(payroll(from, to)); }

    // ---- invoices
    if (p === '/api/admin/invoices' && GET) return ok({ invoices: invoices.slice().reverse().map(publicInvoice), seller: seller(), mailConfigured: Boolean(ctx.mailer && ctx.mailer.configured) });
    if (p === '/api/admin/invoices' && POST) {
      const body = await readJsonBody(req);
      const today = isoDate(new Date());
      const inv = { id: crypto.randomUUID(), number: null, date: today, dueDate: '', customer: null, lines: [], note: '', status: 'draft', createdAt: new Date().toISOString(), sentAt: null, paidAt: null, orderId: null };
      const src = { ...body };
      if (body.orderId) { // start from an existing order: its lines become invoice rows
        const o = ctx.orders.find((x) => x.id === body.orderId);
        if (!o) return bad('Ordern finns inte.', 404);
        inv.orderId = o.id;
        if (!Array.isArray(src.lines) || !src.lines.length) {
          src.lines = o.lines.map((l) => ({ description: l.name + (l.option ? ` (${l.option})` : ''), qty: l.qty, unitPrice: l.unitPrice, vatRate: rateOf(o) })); // same rate as the sale itself
          if (o.discount && o.discount.amount) src.note = (src.note ? src.note + ' ' : '') + `Rabatt ${o.discount.amount} kr avdragen på order #${pad3(o.number)}.`;
        }
        if (!src.customer) src.customer = { name: o.customer.name, email: o.customer.email, reference: `Order #${pad3(o.number)} ${o.pickup.date}` };
      }
      try {
        if (!src.dueDate) inv.dueDate = addDays(DATE_RE.test(String(src.date || '')) ? src.date : today, 30);
        invoiceFields(src, inv);
      } catch (e) { return bad(e.message); }
      invoices.push(inv); saveJson('invoices.json', invoices);
      return ok({ invoice: publicInvoice(inv) }, 201);
    }
    if ((m = p.match(/^\/api\/admin\/invoices\/([a-f0-9-]+)(\/(html|send|status))?$/))) {
      const inv = invoices.find((x) => x.id === m[1]);
      if (!inv) return bad('not found', 404);
      const action = m[3];
      if (!action && GET) return ok({ invoice: publicInvoice(inv) });
      if (!action && POST) {
        if (inv.status !== 'draft') return bad('Bara utkast kan ändras. Makulera fakturan och skapa en ny om något är fel.');
        const body = await readJsonBody(req);
        const copy = JSON.parse(JSON.stringify(inv));
        try { invoiceFields(body, copy); } catch (e) { return bad(e.message); }
        Object.assign(inv, copy); saveJson('invoices.json', invoices);
        return ok({ invoice: publicInvoice(inv) });
      }
      if (!action && DELETE) {
        if (inv.number) return bad('En numrerad faktura kan inte tas bort — makulera den i stället.');
        invoices = invoices.filter((x) => x.id !== inv.id); saveJson('invoices.json', invoices);
        return ok({ ok: true });
      }
      if (action === 'html' && GET) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(invoiceHtml(inv)); return true; }
      if (action === 'status' && POST) {
        const body = await readJsonBody(req);
        const next = body.status;
        if (!['sent', 'paid', 'void'].includes(next)) return bad('bad status');
        if (inv.status === 'void') return bad('Fakturan är makulerad.');
        if (next === 'void' && !inv.number) return bad('Ett utkast har inget nummer — ta bort det i stället.');
        if (next === 'sent' || next === 'paid') assignNumber(inv);
        inv.status = next;
        inv.paidAt = next === 'paid' ? new Date().toISOString() : null;
        if (next === 'void') inv.voidedAt = new Date().toISOString();
        saveJson('invoices.json', invoices);
        return ok({ invoice: publicInvoice(inv) });
      }
      if (action === 'send' && POST) {
        if (inv.status === 'void') return bad('Fakturan är makulerad.');
        if (!inv.customer.email) return bad('Kunden saknar e-postadress.');
        if (!ctx.mailer || !ctx.mailer.configured) return bad('E-post är inte konfigurerad på servern (RESEND_API_KEY eller SMTP_*). Öppna den utskrivbara fakturan och skicka den som PDF i stället.');
        const hadNumber = Boolean(inv.number);
        assignNumber(inv); // the customer must receive the final number, so it is fixed before sending
        const sent = await ctx.sendMail({ to: inv.customer.email, subject: `Faktura ${inv.number} från ${seller().name}`, html: invoiceHtml(inv).replace(/<p class="noprint"[\s\S]*?<\/p>/, ''), replyTo: seller().email || undefined });
        if (inv.status === 'draft') inv.status = 'sent';
        saveJson('invoices.json', invoices); // the number stays taken even if the mail failed: the series must not have holes
        if (!sent) return bad(`Fakturan fick nummer ${inv.number}${hadNumber ? '' : ' (nytt)'} men mejlet gick inte iväg: ${ctx.sendMail.lastError || 'okänt fel'}.`, 502);
        inv.emailedAt = new Date().toISOString(); saveJson('invoices.json', invoices);
        return ok({ invoice: publicInvoice(inv) });
      }
    }
    return bad('not found', 404);
  }

  return { route };
};
