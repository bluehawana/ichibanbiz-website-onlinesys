'use strict';
// Checkout extras: discount codes, automatic discounts, service fee, tips, gift cards and bonus credit,
// plus the dashboard settings they are switched on from (hours, company details, email test).
//
// Money is whole kronor everywhere. One order gets at most one discount (the larger of the code and the best
// automatic one). Order of the sum: dishes - discount + service fee + tip = total; gift card and bonus are ways
// of PAYING the total, so they come off afterwards and leave `due`.
//
// Data files: coupons.json, discounts.json, giftcards.json, loyalty.json. Settings live in settings.json:
//   tips { enabled, presets[] }   serviceFee { enabled, type 'fixed'|'percent', value, label, label_en }
//   loyalty { enabled, percent, minRedeem }   crossSell { enabled, itemIds[] }
//   openHours / orderHours { 0..6: [fromMin, toMin] }   company { ... }   notifyEmail   invoiceStart

module.exports = function init(ctx) {
  const { crypto, loadJson, saveJson, sendJson, readJsonBody, sanitizeStr, isAdmin, rateLimited, RATE_MAX, pad3, esc } = ctx;

  let coupons = loadJson('coupons.json', []);
  let discounts = loadJson('discounts.json', []);
  let giftcards = loadJson('giftcards.json', []);
  let loyalty = loadJson('loyalty.json', {}); // { [phone digits]: { balance, history: [{ t, delta, orderId, reason }] } }

  const S = () => ctx.settings;
  const int = (v, min, max, dflt = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt; };
  const digits = (phone) => { let d = String(phone || '').replace(/\D/g, ''); if (d.startsWith('0046')) d = d.slice(4); else if (d.startsWith('46') && d.length > 9) d = d.slice(2); return d.replace(/^0/, ''); };
  const today = () => ctx.isoDate(new Date());
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);

  // ------------------------------------------------------------------ settings with defaults
  // presets are percentages; amounts are fixed sums in kr (e.g. 8, 18, 28). When amounts are set, the checkout shows
  // them instead of the percentages. Apps built before amounts existed only know percentages, so they are told
  // "no tips" (see publicConfig) and never show 8 % where 8 kr was meant.
  const tips = () => ({ enabled: false, presets: [5, 10, 15], amounts: [], ...(S().tips || {}) });
  const fee = () => ({ enabled: false, type: 'fixed', value: 0, label: 'Serviceavgift', label_en: 'Service fee', ...(S().serviceFee || {}) });
  const loy = () => ({ enabled: false, percent: 5, minRedeem: 10, ...(S().loyalty || {}) });
  const cross = () => ({ enabled: true, itemIds: [], ...(S().crossSell || {}) });

  // ------------------------------------------------------------------ discounts
  function amountOf(rule, subtotal) {
    const raw = rule.type === 'percent' ? Math.round(subtotal * rule.value / 100) : rule.value;
    return Math.max(0, Math.min(subtotal, raw));
  }
  function inDateRange(rule, date) { return (!rule.validFrom || rule.validFrom <= date) && (!rule.validTo || date <= rule.validTo); }

  function bestAutomatic({ subtotal, serviceType, pickupDate, pickupTime }) {
    const date = DATE.test(pickupDate || '') ? pickupDate : today();
    const dow = new Date(date + 'T12:00').getDay();
    let best = null;
    for (const d of discounts) {
      if (!d.active || !inDateRange(d, date)) continue;
      if (d.minOrder && subtotal < d.minOrder) continue;
      if (d.serviceType && d.serviceType !== serviceType) continue;
      if (Array.isArray(d.days) && d.days.length && !d.days.includes(dow)) continue;
      if (d.timeFrom && d.timeTo && HHMM.test(pickupTime || '') && (pickupTime < d.timeFrom || pickupTime > d.timeTo)) continue;
      const amount = amountOf(d, subtotal);
      if (amount > 0 && (!best || amount > best.amount)) best = { kind: 'auto', id: d.id, label: d.name, label_en: d.name_en || d.name, amount };
    }
    return best;
  }

  function couponFor(code, subtotal, phone) {
    const c = coupons.find((x) => x.code === code);
    const bad = (sv) => { throw new Error(sv); };
    if (!c || !c.active) bad('Rabattkoden är inte giltig.');
    if (!inDateRange(c, today())) bad('Rabattkoden gäller inte just nu.');
    if (c.maxUses && (c.uses || 0) >= c.maxUses) bad('Rabattkoden är förbrukad.');
    if (c.minOrder && subtotal < c.minOrder) bad(`Rabattkoden gäller vid köp för minst ${c.minOrder} kr.`);
    if (c.oncePerCustomer && digits(phone) && (c.usedBy || []).includes(digits(phone))) bad('Du har redan använt den här rabattkoden.');
    return { kind: 'coupon', id: c.id, code: c.code, label: c.code, label_en: c.code, amount: amountOf(c, subtotal) };
  }

  // ------------------------------------------------------------------ gift cards
  function newCardCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
    let code;
    do { code = 'ICHI' + Array.from(crypto.randomBytes(8), (b) => A[b % A.length]).join(''); } while (giftcards.some((g) => g.code === code));
    return code;
  }
  const prettyCode = (c) => String(c).replace(/^(.{4})(.{4})(.{4})$/, '$1-$2-$3');
  function usableCard(code) {
    const g = giftcards.find((x) => x.code === code);
    if (!g || g.status !== 'active') throw new Error('Presentkortet är inte giltigt.');
    if (g.expiresAt && g.expiresAt < today()) throw new Error('Presentkortet har gått ut.');
    if (g.balance <= 0) throw new Error('Presentkortet har inget saldo kvar.');
    return g;
  }
  function saveCards() { saveJson('giftcards.json', giftcards); }
  const publicCard = (g) => ({ id: g.id, code: prettyCode(g.code), initial: g.initial, balance: g.balance, status: g.status, createdAt: g.createdAt, expiresAt: g.expiresAt || '', source: g.source, buyer: g.buyer || null, recipient: g.recipient || null, message: g.message || '', note: g.note || '', history: (g.history || []).slice(-30) });

  // ------------------------------------------------------------------ bonus credit (per phone number, in kronor)
  // null = the bonus programme is switched off (the account page then hides the panel)
  function loyaltyBalance(phone) { if (!loy().enabled) return null; const d = digits(phone); return d && loyalty[d] ? loyalty[d].balance : 0; }
  function loyaltyMove(phone, delta, orderId, reason) {
    const d = digits(phone); if (!d || !delta) return;
    const rec = loyalty[d] || (loyalty[d] = { balance: 0, history: [] });
    rec.balance = Math.max(0, rec.balance + delta);
    rec.history.push({ t: new Date().toISOString(), delta, orderId: orderId || '', reason: reason || '' });
    if (rec.history.length > 200) rec.history = rec.history.slice(-200);
    saveJson('loyalty.json', loyalty);
  }

  // ------------------------------------------------------------------ the quote (used by POST /api/quote and by createOrder)
  // Throws an Error with a customer-readable Swedish message when a code or card cannot be used.
  function quote({ subtotal, coupon, tip, giftCard, usePoints, serviceType, pickupDate, pickupTime, phone, account }) {
    let discount = bestAutomatic({ subtotal, serviceType, pickupDate, pickupTime });
    const code = normCode(coupon);
    if (code) {
      const c = couponFor(code, subtotal, phone);
      if (!discount || c.amount >= discount.amount) discount = c; // never stacked: the customer gets the better one
    }
    const afterDiscount = subtotal - (discount ? discount.amount : 0);

    const f = fee();
    const serviceFee = f.enabled && f.value > 0 && subtotal > 0 ? (f.type === 'percent' ? Math.round(afterDiscount * f.value / 100) : f.value) : 0;
    const tipKr = tips().enabled ? int(tip, 0, 5000) : 0;
    const total = afterDiscount + serviceFee + tipKr;

    let card = null;
    const cardCode = normCode(giftCard);
    if (cardCode) { const g = usableCard(cardCode); card = { code: g.code, amount: Math.min(g.balance, total) }; }

    // bonus can only be spent by the logged-in owner of the phone number, never by someone who merely knows the number
    let points = null;
    const l = loy();
    if (usePoints && l.enabled && account && account.phone) {
      const bal = loyaltyBalance(account.phone) || 0;
      const value = Math.min(bal, total - (card ? card.amount : 0));
      if (value >= Math.max(1, l.minRedeem) || (value > 0 && value === total - (card ? card.amount : 0))) points = { used: value, value, phone: digits(account.phone) };
    }
    const due = total - (card ? card.amount : 0) - (points ? points.value : 0);
    return {
      subtotal, discount: discount && discount.amount > 0 ? discount : null,
      serviceFee, serviceFeeLabel: serviceFee ? f.label : '', serviceFeeLabel_en: serviceFee ? f.label_en : '',
      tip: tipKr, total, giftCard: card, points, due,
      vatRate: ctx.vatRateFor({ serviceType }), vat: ctx.vatIn(total - tipKr, ctx.vatRateFor({ serviceType })),
    };
  }

  // take what the quote promised, once the order exists
  function commit(order) {
    if (order.pricingCommitted) return;
    if (order.giftCard) {
      const g = giftcards.find((x) => x.code === order.giftCard.code);
      if (g) { g.balance -= order.giftCard.amount; (g.history = g.history || []).push({ t: new Date().toISOString(), delta: -order.giftCard.amount, orderId: order.id, note: `Order #${pad3(order.number)}` }); saveCards(); }
    }
    if (order.points) loyaltyMove(order.points.phone, -order.points.value, order.id, 'redeemed');
    if (order.discount && order.discount.kind === 'coupon') {
      const c = coupons.find((x) => x.id === order.discount.id);
      if (c) { c.uses = (c.uses || 0) + 1; const d = digits(order.customer && order.customer.phone); if (c.oncePerCustomer && d) (c.usedBy = c.usedBy || []).push(d); saveJson('coupons.json', coupons); }
    }
    order.pricingCommitted = true;
  }
  // give it back when the order is cancelled, refunded or its payment never happened
  function release(order) {
    if (!order.pricingCommitted || order.pricingReleased) return false;
    if (order.giftCard) {
      const g = giftcards.find((x) => x.code === order.giftCard.code);
      if (g) { g.balance += order.giftCard.amount; (g.history = g.history || []).push({ t: new Date().toISOString(), delta: order.giftCard.amount, orderId: order.id, note: `Order #${pad3(order.number)} avbruten` }); saveCards(); }
    }
    if (order.points) loyaltyMove(order.points.phone, order.points.value, order.id, 'returned');
    if (order.discount && order.discount.kind === 'coupon') {
      const c = coupons.find((x) => x.id === order.discount.id);
      if (c) { c.uses = Math.max(0, (c.uses || 0) - 1); const d = digits(order.customer && order.customer.phone); if (c.usedBy && d) { const i = c.usedBy.indexOf(d); if (i >= 0) c.usedBy.splice(i, 1); } saveJson('coupons.json', coupons); }
    }
    if (order.bonusEarned) { loyaltyMove(order.customer && order.customer.phone, -order.bonusEarned, order.id, 'earn reversed'); order.bonusEarned = 0; }
    order.pricingReleased = true;
    return true;
  }
  // bonus is earned on what the customer actually paid for food, when the order is handed over
  function earn(order) {
    const l = loy();
    if (!l.enabled || order.bonusEarned || order.status !== 'done' || !order.paid && order.paymentMethod !== 'pickup') return;
    const base = (order.total || 0) - (order.tip || 0) - (order.points ? order.points.value : 0);
    const kr = Math.floor(base * l.percent / 100);
    if (kr > 0 && digits(order.customer && order.customer.phone)) { loyaltyMove(order.customer.phone, kr, order.id, 'earned'); order.bonusEarned = kr; ctx.saveOrders(); }
  }
  ctx.on('order:status', (o) => { if (o.status === 'done') earn(o); if (o.status === 'cancelled' && release(o)) ctx.saveOrders(); });
  ctx.on('order:refunded', (o) => { if (release(o)) ctx.saveOrders(); });
  // Orders are cancelled from several places (payment timeout, expired checkout, declined Swish). One sweep catches all.
  setInterval(() => {
    let changed = false;
    for (const o of ctx.orders) if (o.status === 'cancelled' && o.pricingCommitted && !o.pricingReleased && release(o)) changed = true;
    if (changed) ctx.saveOrders();
  }, 20000).unref();

  // ------------------------------------------------------------------ cross-sell
  function suggestions() {
    const c = cross();
    if (!c.enabled) return [];
    if (c.itemIds.length) return c.itemIds.filter((id) => ctx.ITEM_INDEX[id]);
    // nothing chosen in the dashboard: drinks and sides, cheapest first
    const out = [];
    for (const cat of ctx.MENU.categories) if (['dryck', 'extra', 'forratter'].includes(cat.id)) for (const it of cat.items) out.push(it);
    return out.sort((a, b) => a.price - b.price).map((it) => it.id);
  }

  function publicConfig(req) {
    const t = tips(), f = fee(), l = loy();
    const amounts = Array.isArray(t.amounts) ? t.amounts : [];
    const oldApp = !!(req && ctx.isAppClient && ctx.isAppClient(req) && !/\btip-kr\b/.test(String(req.headers['x-app-caps'] || '')));
    return {
      tips: { enabled: !!t.enabled && !(amounts.length && oldApp), presets: t.presets, ...(amounts.length ? { amounts } : {}) },
      serviceFee: f.enabled && f.value > 0 ? { type: f.type, value: f.value, label: f.label, label_en: f.label_en } : null,
      loyalty: l.enabled ? { percent: l.percent, minRedeem: l.minRedeem } : null,
      giftCards: { redeem: true, buyOnline: ctx.ONLINE_PAYMENT },
      crossSell: suggestions().slice(0, 12),
      hasAutoDiscount: discounts.some((d) => d.active),
    };
  }

  ctx.services.pricing = { quote, commit, release, loyaltyBalance, publicConfig, digits };

  // ------------------------------------------------------------------ gift card sale over Stripe
  async function activateCard(g, paymentIntent) {
    if (g.status !== 'pending') return;
    g.status = 'active'; g.paymentIntent = paymentIntent || '';
    (g.history = g.history || []).push({ t: new Date().toISOString(), delta: g.initial, note: 'Köpt online' });
    saveCards();
    const en = g.lang === 'en';
    const html = cardEmail(g, en);
    const to = [g.recipient && g.recipient.email, g.buyer && g.buyer.email].filter(Boolean);
    if (to.length) ctx.sendMail({ to: [...new Set(to)], subject: en ? 'Your Ichiban Sushi gift card' : 'Ditt presentkort hos Ichiban Sushi', html });
    console.log(`GIFT CARD sold ${g.initial} kr (${g.id})`);
  }
  function cardEmail(g, en) {
    return `<div style="font-family:Georgia,serif;max-width:480px;margin:0 auto;color:#26211a">
      <div style="background:#8a0018;color:#fff;border-radius:10px;padding:18px 22px"><div style="font-size:22px;font-weight:bold">Ichiban Sushi</div>
      <div style="opacity:.85;font-size:13px">Södra Vägen 91, 412 63 Göteborg · 031-83 17 86</div></div>
      <div style="padding:20px 6px">
        <p style="font-size:17px">${en ? 'Gift card' : 'Presentkort'} — <b>${g.initial} kr</b></p>
        ${g.recipient && g.recipient.name ? `<p>${en ? 'To' : 'Till'}: ${esc(g.recipient.name)}</p>` : ''}
        ${g.buyer && g.buyer.name ? `<p>${en ? 'From' : 'Från'}: ${esc(g.buyer.name)}</p>` : ''}
        ${g.message ? `<p style="font-style:italic">“${esc(g.message)}”</p>` : ''}
        <p style="font-size:24px;letter-spacing:2px;font-family:monospace;background:#f4efe6;border-radius:8px;padding:14px;text-align:center">${prettyCode(g.code)}</p>
        <p style="font-size:14px">${en ? 'Enter the code at checkout on' : 'Ange koden i kassan på'} <a href="${ctx.BASE_URL}/bestall" style="color:#8a0018">${ctx.BASE_URL.replace(/^https?:\/\//, '')}/bestall</a>${en ? ', or show it in the restaurant.' : ', eller visa den i restaurangen.'}
        ${g.expiresAt ? (en ? ` Valid until ${g.expiresAt}.` : ` Giltigt till ${g.expiresAt}.`) : ''}</p>
      </div></div>`;
  }
  ctx.on('stripe:event', (event) => {
    if (event.type !== 'checkout.session.completed') return;
    const obj = event.data && event.data.object;
    const id = obj && obj.metadata && obj.metadata.gift_card_id;
    const g = id && giftcards.find((x) => x.id === id);
    if (g) return activateCard(g, obj.payment_intent);
  });

  // ------------------------------------------------------------------ validation of dashboard input
  function cleanHours(v) {
    const out = {};
    for (let d = 0; d < 7; d++) {
      const pair = v && v[d];
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const a = int(pair[0], 0, 1440, -1), b = int(pair[1], 0, 1440, -1);
      if (a >= 0 && b > a) out[d] = [a, b];
    }
    return out;
  }
  function ruleFrom(body, old) {
    const r = { ...(old || {}) };
    r.type = body.type === 'percent' ? 'percent' : 'fixed';
    r.value = int(body.value, 0, r.type === 'percent' ? 100 : 100000);
    r.minOrder = int(body.minOrder, 0, 100000);
    r.validFrom = DATE.test(body.validFrom || '') ? body.validFrom : '';
    r.validTo = DATE.test(body.validTo || '') ? body.validTo : '';
    r.active = body.active !== false;
    return r;
  }

  // ------------------------------------------------------------------ routes
  async function route(req, res, url, p) {
    // ---- public: price a cart before ordering
    if (p === '/api/quote' && req.method === 'POST') {
      if (rateLimited(req, 120, 'quote')) return sendJson(res, 429, { error: 'För många försök — vänta en stund.' }), true;
      const body = await readJsonBody(req);
      try {
        const { subtotal } = ctx.buildLines(Array.isArray(body.items) ? body.items.slice(0, 60) : []);
        const account = ctx.services.account ? ctx.services.account.fromRequest(req) : null;
        const q = quote({ subtotal, coupon: body.coupon, tip: body.tip, giftCard: body.giftCard, usePoints: body.usePoints, serviceType: body.serviceType === 'dinein' ? 'dinein' : 'pickup', pickupDate: sanitizeStr(body.pickupDate, 10), pickupTime: sanitizeStr(body.pickupTime, 5), phone: sanitizeStr(body.phone, 30), account });
        return sendJson(res, 200, { ...q, giftCard: q.giftCard ? { amount: q.giftCard.amount } : null, points: q.points ? { value: q.points.value } : null,
          bonusBalance: account && account.phone ? loyaltyBalance(account.phone) : null }), true;
      } catch (e) { return sendJson(res, 400, { error: e.message }), true; }
    }
    // ---- public: gift card balance, purchase, purchase status
    if (p === '/api/giftcards/balance' && req.method === 'POST') {
      if (rateLimited(req, RATE_MAX)) return sendJson(res, 429, { error: 'För många försök — vänta en stund.' }), true;
      const body = await readJsonBody(req);
      const g = giftcards.find((x) => x.code === normCode(body.code) && x.status === 'active');
      if (!g) return sendJson(res, 404, { error: 'Presentkortet hittades inte.' }), true;
      return sendJson(res, 200, { balance: g.balance, expiresAt: g.expiresAt || '' }), true;
    }
    if (p === '/api/giftcards/buy' && req.method === 'POST') {
      if (rateLimited(req, RATE_MAX)) return sendJson(res, 429, { error: 'För många försök — vänta en stund.' }), true;
      if (!ctx.ONLINE_PAYMENT) return sendJson(res, 503, { error: 'Presentkort säljs just nu bara i restaurangen.' }), true;
      const body = await readJsonBody(req);
      const amount = int(body.amount, 0, 100000);
      const buyerEmail = sanitizeStr(body.buyerEmail, 120);
      if (amount < 100 || amount > 5000) return sendJson(res, 400, { error: 'Välj ett belopp mellan 100 och 5 000 kr.' }), true;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(buyerEmail)) return sendJson(res, 400, { error: 'Ange en giltig e-postadress.' }), true;
      const exp = new Date(); exp.setFullYear(exp.getFullYear() + 2);
      const g = { id: crypto.randomUUID(), token: crypto.randomBytes(12).toString('hex'), code: newCardCode(), initial: amount, balance: amount, status: 'pending', source: 'online',
        createdAt: new Date().toISOString(), expiresAt: ctx.isoDate(exp), lang: body.lang === 'en' ? 'en' : 'sv',
        buyer: { name: sanitizeStr(body.buyerName, 80), email: buyerEmail }, recipient: { name: sanitizeStr(body.recipientName, 80), email: sanitizeStr(body.recipientEmail, 120) }, message: sanitizeStr(body.message, 300), history: [] };
      const origin = ctx.returnOrigin(req);
      try {
        const session = await ctx.stripeRequest('POST', '/v1/checkout/sessions', {
          mode: 'payment', success_url: `${origin}/presentkort?id=${g.id}&token=${g.token}`, cancel_url: `${origin}/presentkort?cancelled=1`,
          'metadata[gift_card_id]': g.id, locale: g.lang === 'en' ? 'en' : 'sv', customer_email: buyerEmail,
          'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'sek', 'line_items[0][price_data][unit_amount]': String(amount * 100),
          'line_items[0][price_data][product_data][name]': g.lang === 'en' ? `Ichiban Sushi gift card ${amount} kr` : `Presentkort Ichiban Sushi ${amount} kr`,
        }, { 'Idempotency-Key': 'giftcard-' + g.id });
        g.stripeSessionId = session.id;
        giftcards.push(g); saveCards();
        return sendJson(res, 201, { payUrl: session.url }), true;
      } catch (e) { console.error('gift card checkout failed:', e.message); return sendJson(res, 502, { error: 'Betalningen kunde inte startas — försök igen om en stund.' }), true; }
    }
    if (p === '/api/giftcards/status' && req.method === 'GET') {
      const g = giftcards.find((x) => x.id === url.searchParams.get('id'));
      if (!g || !ctx.timingEqual(url.searchParams.get('token') || '', g.token || '-')) return sendJson(res, 404, { error: 'not found' }), true;
      if (g.status === 'pending' && g.stripeSessionId) { // the webhook may be late: ask Stripe directly
        try { const s = await ctx.stripeRequest('GET', `/v1/checkout/sessions/${g.stripeSessionId}`); if (s.payment_status === 'paid') await activateCard(g, s.payment_intent); } catch { /* next poll */ }
      }
      return sendJson(res, 200, g.status === 'active' ? { status: 'active', code: prettyCode(g.code), amount: g.initial, expiresAt: g.expiresAt } : { status: g.status }), true;
    }

    if (!p.startsWith('/api/admin/')) return false;
    const mine = /^\/api\/admin\/(config|mail-test|coupons|discounts|giftcards|loyalty)(\/|$)/.test(p);
    if (!mine) return false;
    if (!isAdmin(req)) return sendJson(res, 401, { error: 'unauthorized' }), true;

    // ---- settings
    if (p === '/api/admin/config' && req.method === 'GET') {
      return sendJson(res, 200, {
        tips: tips(), serviceFee: fee(), loyalty: loy(), crossSell: cross(),
        openHours: [0, 1, 2, 3, 4, 5, 6].map(ctx.openHours), orderHours: [0, 1, 2, 3, 4, 5, 6].map(ctx.orderHours),
        company: S().company || {}, notifyEmail: ctx.notifyEmail(), invoiceStart: S().invoiceStart || 1001,
        closedDays: Array.isArray(S().closedDays) ? S().closedDays : [],
        payAtRestaurant: !!S().payAtRestaurant,
        vat: { pickup: ctx.vatRateFor({ serviceType: 'pickup' }), dinein: ctx.vatRateFor({ serviceType: 'dinein' }), custom: !!S().vat },
        mail: { configured: ctx.mailer.configured, transport: ctx.mailer.transport, from: ctx.mailer.from },
        sms: ctx.smsConfigured, stripe: ctx.ONLINE_PAYMENT, swish: ctx.SWISH_ENABLED, baseUrl: ctx.BASE_URL,
      }), true;
    }
    if (p === '/api/admin/config' && req.method === 'POST') {
      const b = await readJsonBody(req); const s = S();
      // company details, VAT, invoice numbering, the staff mailbox and pay-in-restaurant are the owner's call
      const who = ctx.adminSession ? ctx.adminSession(req) : null;
      if (who && who.role !== 'owner' && ['company', 'vat', 'invoiceStart', 'notifyEmail', 'payAtRestaurant'].some((k) => k in b)) return sendJson(res, 403, { error: 'Bara ägaren kan ändra företagsuppgifter, moms och betalsätt.' }), true;
      if (b.tips) s.tips = { enabled: !!b.tips.enabled, presets: (Array.isArray(b.tips.presets) ? b.tips.presets : [5, 10, 15]).map((x) => int(x, 1, 50)).filter(Boolean).slice(0, 4),
        amounts: (Array.isArray(b.tips.amounts) ? b.tips.amounts : []).map((x) => int(x, 1, 500)).filter(Boolean).slice(0, 4) };
      if (b.serviceFee) s.serviceFee = { enabled: !!b.serviceFee.enabled, type: b.serviceFee.type === 'percent' ? 'percent' : 'fixed', value: int(b.serviceFee.value, 0, b.serviceFee.type === 'percent' ? 30 : 500), label: sanitizeStr(b.serviceFee.label, 40) || 'Serviceavgift', label_en: sanitizeStr(b.serviceFee.label_en, 40) || 'Service fee' };
      if (b.loyalty) s.loyalty = { enabled: !!b.loyalty.enabled, percent: int(b.loyalty.percent, 1, 30, 5), minRedeem: int(b.loyalty.minRedeem, 1, 1000, 10) };
      if (b.crossSell) s.crossSell = { enabled: !!b.crossSell.enabled, itemIds: (Array.isArray(b.crossSell.itemIds) ? b.crossSell.itemIds : []).map(String).filter((id) => ctx.ITEM_INDEX[id]).slice(0, 12) };
      if (b.openHours) s.openHours = cleanHours(b.openHours);
      if (b.orderHours) s.orderHours = cleanHours(b.orderHours);
      if (Array.isArray(b.closedDays)) s.closedDays = [...new Set(b.closedDays.map((x) => int(x, 0, 6, -1)).filter((x) => x >= 0))];
      if (b.company) { const c = b.company; s.company = { name: sanitizeStr(c.name, 80), orgNr: sanitizeStr(c.orgNr, 20), vatNr: sanitizeStr(c.vatNr, 20), address: sanitizeStr(c.address, 160), phone: sanitizeStr(c.phone, 30), email: sanitizeStr(c.email, 120), bankgiro: sanitizeStr(c.bankgiro, 20), swish: sanitizeStr(c.swish, 20), iban: sanitizeStr(c.iban, 40), fskatt: !!c.fskatt }; }
      if (b.vat === null) delete s.vat; // back to the statutory rates
      else if (b.vat) s.vat = { pickup: int(b.vat.pickup, 0, 30, 6), dinein: int(b.vat.dinein, 0, 30, 12) };
      if ('payAtRestaurant' in b) s.payAtRestaurant = !!b.payAtRestaurant;
      if ('notifyEmail' in b) s.notifyEmail = sanitizeStr(b.notifyEmail, 200);
      if ('invoiceStart' in b) s.invoiceStart = int(b.invoiceStart, 1, 99999999, 1001);
      ctx.saveSettings();
      return sendJson(res, 200, { ok: true }), true;
    }
    if (p === '/api/admin/mail-test' && req.method === 'POST') {
      const b = await readJsonBody(req);
      if (!ctx.mailer.configured) return sendJson(res, 400, { error: 'E-post är inte inställt på servern ännu (SMTP_HOST/SMTP_USER/SMTP_PASS eller RESEND_API_KEY i .env).' }), true;
      const to = sanitizeStr(b.to, 120) || ctx.notifyEmail();
      const ok = await ctx.sendMail({ to, subject: 'Test — Ichiban Sushi', html: '<p>Det här är ett testmeddelande från Ichibans beställningssystem. E-posten fungerar.</p>' });
      return sendJson(res, ok ? 200 : 502, ok ? { ok: true, to } : { error: 'Kunde inte skicka: ' + (ctx.sendMail.lastError || 'okänt fel') }), true;
    }

    // ---- discount codes
    if (p === '/api/admin/coupons' && req.method === 'GET') return sendJson(res, 200, { coupons }), true;
    if (p === '/api/admin/coupons' && req.method === 'POST') {
      const b = await readJsonBody(req);
      const code = normCode(b.code);
      if (code.length < 3) return sendJson(res, 400, { error: 'Koden måste ha minst 3 tecken (A–Z, 0–9).' }), true;
      const old = b.id ? coupons.find((c) => c.id === b.id) : null;
      if (coupons.some((c) => c.code === code && c !== old)) return sendJson(res, 400, { error: 'Koden finns redan.' }), true;
      const r = ruleFrom(b, old);
      if (!r.value) return sendJson(res, 400, { error: 'Ange rabattens storlek.' }), true;
      Object.assign(r, { id: old ? old.id : crypto.randomUUID(), code, maxUses: int(b.maxUses, 0, 1000000), oncePerCustomer: !!b.oncePerCustomer, note: sanitizeStr(b.note, 120), uses: old ? old.uses || 0 : 0, createdAt: old ? old.createdAt : new Date().toISOString() });
      if (old) coupons[coupons.indexOf(old)] = r; else coupons.push(r);
      saveJson('coupons.json', coupons);
      return sendJson(res, 200, { coupon: r }), true;
    }
    const mC = p.match(/^\/api\/admin\/coupons\/([\w-]+)$/);
    if (mC && req.method === 'DELETE') { coupons = coupons.filter((c) => c.id !== mC[1]); saveJson('coupons.json', coupons); return sendJson(res, 200, { ok: true }), true; }

    // ---- automatic discounts
    if (p === '/api/admin/discounts' && req.method === 'GET') return sendJson(res, 200, { discounts }), true;
    if (p === '/api/admin/discounts' && req.method === 'POST') {
      const b = await readJsonBody(req);
      const name = sanitizeStr(b.name, 60);
      if (name.length < 2) return sendJson(res, 400, { error: 'Ge erbjudandet ett namn (visas för kunden).' }), true;
      const old = b.id ? discounts.find((d) => d.id === b.id) : null;
      const r = ruleFrom(b, old);
      if (!r.value) return sendJson(res, 400, { error: 'Ange rabattens storlek.' }), true;
      Object.assign(r, { id: old ? old.id : crypto.randomUUID(), name, name_en: sanitizeStr(b.name_en, 60),
        days: (Array.isArray(b.days) ? b.days : []).map((x) => int(x, 0, 6, -1)).filter((x) => x >= 0),
        timeFrom: HHMM.test(b.timeFrom || '') ? b.timeFrom : '', timeTo: HHMM.test(b.timeTo || '') ? b.timeTo : '',
        serviceType: ['pickup', 'dinein'].includes(b.serviceType) ? b.serviceType : '', createdAt: old ? old.createdAt : new Date().toISOString() });
      if (old) discounts[discounts.indexOf(old)] = r; else discounts.push(r);
      saveJson('discounts.json', discounts);
      return sendJson(res, 200, { discount: r }), true;
    }
    const mD = p.match(/^\/api\/admin\/discounts\/([\w-]+)$/);
    if (mD && req.method === 'DELETE') { discounts = discounts.filter((d) => d.id !== mD[1]); saveJson('discounts.json', discounts); return sendJson(res, 200, { ok: true }), true; }

    // ---- gift cards
    if (p === '/api/admin/giftcards' && req.method === 'GET') {
      const list = giftcards.filter((g) => g.status !== 'pending').slice().reverse().map(publicCard);
      return sendJson(res, 200, { giftcards: list, outstanding: giftcards.filter((g) => g.status === 'active').reduce((s2, g) => s2 + g.balance, 0) }), true;
    }
    if (p === '/api/admin/giftcards' && req.method === 'POST') { // sold or given away in the restaurant
      const b = await readJsonBody(req);
      const amount = int(b.amount, 0, 100000);
      if (amount < 1) return sendJson(res, 400, { error: 'Ange ett belopp.' }), true;
      const exp = new Date(); exp.setFullYear(exp.getFullYear() + 2);
      const g = { id: crypto.randomUUID(), code: newCardCode(), initial: amount, balance: amount, status: 'active', source: 'admin', createdAt: new Date().toISOString(),
        expiresAt: DATE.test(b.expiresAt || '') ? b.expiresAt : ctx.isoDate(exp), lang: 'sv', recipient: { name: sanitizeStr(b.recipientName, 80), email: sanitizeStr(b.recipientEmail, 120) }, buyer: null,
        message: sanitizeStr(b.message, 300), note: sanitizeStr(b.note, 120), history: [{ t: new Date().toISOString(), delta: amount, note: 'Utfärdat i restaurangen' }] };
      giftcards.push(g); saveCards();
      let mailed = false;
      if (b.sendEmail && g.recipient.email) mailed = await ctx.sendMail({ to: g.recipient.email, subject: 'Ditt presentkort hos Ichiban Sushi', html: cardEmail(g, false) });
      return sendJson(res, 201, { giftcard: publicCard(g), mailed }), true;
    }
    const mG = p.match(/^\/api\/admin\/giftcards\/([\w-]+)$/);
    if (mG && req.method === 'POST') {
      const g = giftcards.find((x) => x.id === mG[1]);
      if (!g) return sendJson(res, 404, { error: 'not found' }), true;
      const b = await readJsonBody(req);
      if (b.action === 'void') { g.status = 'void'; (g.history = g.history || []).push({ t: new Date().toISOString(), delta: 0, note: 'Spärrat' }); }
      else if (b.action === 'adjust') { // e.g. used at the counter for a purchase that never went through the site
        const delta = int(b.delta, -100000, 100000);
        if (!delta || g.balance + delta < 0) return sendJson(res, 400, { error: 'Ogiltigt belopp.' }), true;
        g.balance += delta; (g.history = g.history || []).push({ t: new Date().toISOString(), delta, note: sanitizeStr(b.note, 120) || 'Justering i restaurangen' });
      } else return sendJson(res, 400, { error: 'bad action' }), true;
      saveCards();
      return sendJson(res, 200, { giftcard: publicCard(g) }), true;
    }

    // ---- bonus balances
    if (p === '/api/admin/loyalty' && req.method === 'GET') {
      const q = digits(url.searchParams.get('q'));
      const rows = Object.entries(loyalty).filter(([ph]) => !q || ph.includes(q)).map(([ph, r]) => ({ phone: '0' + ph, balance: r.balance, history: r.history.slice(-10) })).sort((a, b) => b.balance - a.balance).slice(0, 100);
      return sendJson(res, 200, { members: rows, total: Object.values(loyalty).reduce((s2, r) => s2 + r.balance, 0) }), true;
    }
    if (p === '/api/admin/loyalty' && req.method === 'POST') {
      const b = await readJsonBody(req);
      const d = digits(b.phone); const delta = int(b.delta, -100000, 100000);
      if (d.length < 7 || !delta) return sendJson(res, 400, { error: 'Ange telefonnummer och belopp.' }), true;
      loyaltyMove(d, delta, '', sanitizeStr(b.note, 120) || 'manual');
      return sendJson(res, 200, { phone: '0' + d, balance: loyalty[d].balance }), true;
    }
    return false;
  }

  return { route };
};
