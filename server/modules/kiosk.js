'use strict';
// Self-service ordering on a screen in the restaurant (/kiosk): the guest picks "take away" or "eat here",
// fills a cart and pays on their own phone by scanning a QR code (Stripe: card, Apple Pay, Google Pay, and
// Swish when it is active there) — or, if the owner allows it, at the counter. No cashier is needed to take
// the order or the payment; the kitchen gets the order the moment it is paid.
//
// A screen becomes a kiosk when staff start it from the dashboard: that puts a kiosk pass on the device and
// logs the dashboard out on it, so a guest cannot wander into the dashboard. Without the pass /kiosk takes no
// orders. Settings live in settings.kiosk = { payOnPhone, paySwish, payAtCounter, passVersion }.
//
// Swish on the kiosk is the pre-filled QR code from Swish's own specification (app.swish.nu/1/p/sw/): the guest
// scans it in the Swish app and finds the company's Swish number, the exact amount and the order number already
// filled in and locked. It needs no agreement beyond the company's Swish number (Settings → Company), but Swish
// does not tell us when such a payment arrives: the order reaches the kitchen marked "check the Swish payment"
// and staff tick it as paid when they see it in their Swish app.
module.exports = function init(ctx) {
  const { crypto, sendJson, readJsonBody, sanitizeStr, isAdmin, timingEqual, BASE_URL } = ctx;
  const SECURE = BASE_URL.startsWith('https://') ? '; Secure' : '';
  const PASS_DAYS = 400;
  const conf = () => ({ payOnPhone: true, paySwish: false, payAtCounter: false, passVersion: 1, ...(ctx.settings.kiosk || {}) });
  const swishNumber = () => String((ctx.settings.company || {}).swish || '').replace(/\D/g, '');
  const payeeName = () => (ctx.settings.company || {}).name || 'Ichiban Sushi';
  const save = (patch) => { ctx.settings.kiosk = { ...conf(), ...patch }; ctx.saveSettings(); };

  const sign = (exp) => ctx.hmac(`kiosk.${exp}.${conf().passVersion}`);
  function passCookie() { const exp = Date.now() + PASS_DAYS * 86400000; return `kiosk=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${PASS_DAYS * 86400}${SECURE}`; }
  function hasPass(req) {
    const [expStr, mac] = String(ctx.parseCookies(req).kiosk || '').split('.');
    const exp = Number(expStr);
    return Boolean(mac) && Number.isFinite(exp) && exp > Date.now() && timingEqual(mac, sign(exp));
  }
  const publicConf = () => { const c = conf(); return { payOnPhone: Boolean(c.payOnPhone && ctx.ONLINE_PAYMENT), paySwish: Boolean(c.paySwish && swishNumber().length >= 8), payee: payeeName(), payAtCounter: Boolean(c.payAtCounter), paused: Boolean(ctx.settings.orderingPaused), pauseMessage: ctx.settings.pauseMessage || '' }; };
  const bad = (res, msg, code = 400) => { sendJson(res, code, { error: msg }); return true; };
  const orderPage = (o) => `${BASE_URL}/order?id=${o.id}&token=${o.token}`;

  function createKioskOrder(body, req) {
    const c = publicConf();
    const pay = ['counter', 'swish'].includes(body.pay) ? body.pay : 'phone';
    if (pay === 'phone' && !c.payOnPhone) throw new Error('Betalning med mobilen är inte påslagen.');
    if (pay === 'swish' && !c.paySwish) throw new Error('Swish är inte påslaget.');
    if (pay === 'counter' && !c.payAtCounter) throw new Error('Betalning i kassan är inte påslagen.');
    const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
    if (!items.length) throw new Error('Varukorgen är tom.');
    const { lines, subtotal } = ctx.buildLines(items); // sold-out dishes are refused, as on the website
    if (subtotal <= 0) throw new Error('Varukorgen är tom.');
    const now = new Date();
    const dineIn = body.serviceType === 'dinein';
    const order = {
      id: crypto.randomUUID(),
      number: ctx.nextOrderNumber(),
      token: crypto.randomBytes(12).toString('hex'),
      payCode: crypto.randomBytes(6).toString('hex'), // the short address behind the QR code
      createdAt: now.toISOString(),
      status: pay === 'counter' ? 'new' : 'pending_payment', // phone and Swish orders reach the kitchen later: when paid / when the guest says they have paid
      paid: false,
      paymentMethod: pay === 'phone' ? 'online' : 'pickup',
      ...(pay === 'swish' ? { kioskSwish: true } : {}),
      source: 'kiosk',
      serviceType: dineIn ? 'dinein' : 'pickup',
      guests: 0,
      lang: body.lang === 'en' ? 'en' : 'sv',
      customer: { name: sanitizeStr(body.name, 40) || (dineIn ? 'Äter här' : 'Tar med'), phone: '', email: '' },
      note: '',
      pickup: { date: ctx.isoDate(now), time: ctx.fmt2(now.getHours()) + ':' + ctx.fmt2(now.getMinutes()) },
      lines,
      vatRate: ctx.vatRateFor({ serviceType: dineIn ? 'dinein' : 'pickup' }),
      subtotal, total: subtotal, due: subtotal,
      events: [],
    };
    ctx.logEvent(order, 'created');
    if (pay !== 'counter') ctx.logEvent(order, 'awaiting_payment');
    ctx.orders.push(order);
    ctx.saveOrders();
    if (pay === 'counter') ctx.broadcast('order', ctx.publicAdminOrder(order));
    ctx.emit('order:created', order, req);
    console.log(`ORDER #${order.number} (kiosk/${pay}) ${order.serviceType} — ${order.total} kr`);
    return order;
  }

  async function route(req, res, url, p) {
    const M = req.method;

    // ---- the QR code leads here: straight on to the payment page for that order
    const mPay = p.match(/^\/p\/([a-f0-9]{12})$/);
    if (mPay && M === 'GET') {
      const o = ctx.orders.find((x) => x.payCode && timingEqual(x.payCode, mPay[1]));
      const go = (to) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); return true; };
      if (!o) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ichiban</title><p style="font-family:sans-serif;padding:2em">Länken gäller inte längre. · This link is no longer valid.'); return true; }
      if (o.paid || o.status !== 'pending_payment' || !ctx.ONLINE_PAYMENT) return go(orderPage(o));
      try {
        const session = await ctx.createCheckoutSession(o, BASE_URL, `kiosk-${o.id}-${Date.now()}`);
        o.stripeSessionId = session.id;
        ctx.saveOrders();
        return go(session.url);
      } catch (e) {
        console.error('kiosk payment link failed:', e.message);
        return go(orderPage(o));
      }
    }

    // ---- the screen itself
    if (p === '/api/kiosk/config' && M === 'GET') {
      if (!hasPass(req)) return bad(res, 'Skärmen är inte startad som självbetjäning.', 401);
      return sendJson(res, 200, publicConf()), true;
    }
    if (p === '/api/kiosk/orders' && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'Skärmen är inte startad som självbetjäning.', 401);
      if (ctx.settings.orderingPaused) return bad(res, ctx.settings.pauseMessage || 'Vi tar inte emot beställningar just nu.', 503);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      try {
        const o = createKioskOrder(body, req);
        // Swish: the pre-filled code. sw = receiver, amt = amount, msg = shown to the receiver; all locked unless "edit" is given
        const swishUrl = o.kioskSwish ? `https://app.swish.nu/1/p/sw/?sw=${swishNumber()}&amt=${o.total}.0&msg=${encodeURIComponent('Order ' + ctx.pad3(o.number))}` : null;
        return sendJson(res, 201, { id: o.id, token: o.token, number: o.number, total: o.total, vatRate: o.vatRate, swishUrl, payee: payeeName(),
          payUrl: !o.kioskSwish && o.status === 'pending_payment' ? `${BASE_URL}/p/${o.payCode}` : null }), true;
      } catch (e) { return bad(res, e.message); }
    }
    // Swish: the guest says they have paid. The order goes to the kitchen, unpaid until staff have seen the payment.
    const mSwished = p.match(/^\/api\/kiosk\/orders\/([a-f0-9-]+)\/swished$/);
    if (mSwished && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'unauthorized', 401);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      const o = ctx.orders.find((x) => x.id === mSwished[1]);
      if (!o || !o.kioskSwish || !timingEqual(String(body.token || ''), o.token)) return bad(res, 'not found', 404);
      if (o.status === 'pending_payment') {
        o.status = 'new'; o.updatedAt = new Date().toISOString();
        o.note = `SWISH ${o.total} kr — kontrollera i Swish-appen (meddelande: Order ${ctx.pad3(o.number)}) och markera som betald.`;
        ctx.saveOrders();
        ctx.broadcast('order', ctx.publicAdminOrder(o));
      }
      return sendJson(res, 200, { ok: true, status: o.status, number: o.number }), true;
    }
    const mCancel = p.match(/^\/api\/kiosk\/orders\/([a-f0-9-]+)\/cancel$/);
    if (mCancel && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'unauthorized', 401);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      const o = ctx.orders.find((x) => x.id === mCancel[1]);
      if (!o || o.source !== 'kiosk' || !timingEqual(String(body.token || ''), o.token)) return bad(res, 'not found', 404);
      if (o.stripeSessionId) await ctx.reconcileOrder(o); // paid in the very last second? then it stays
      if (o.paid || o.status !== 'pending_payment') return sendJson(res, 200, { ok: true, status: o.status, paid: o.paid }), true;
      o.status = 'cancelled'; o.updatedAt = new Date().toISOString();
      ctx.logEvent(o, 'cancelled');
      ctx.saveOrders();
      if (o.stripeSessionId) ctx.stripeRequest('POST', `/v1/checkout/sessions/${o.stripeSessionId}/expire`, {}).catch(() => {}); // the QR code stops working
      return sendJson(res, 200, { ok: true, status: 'cancelled', paid: false }), true;
    }

    // ---- dashboard
    if (p === '/api/admin/kiosk' || p === '/api/admin/kiosk/start') {
      if (!isAdmin(req)) return bad(res, 'unauthorized', 401);
      if (p === '/api/admin/kiosk' && M === 'GET') return sendJson(res, 200, { ...conf(), onlinePayment: ctx.ONLINE_PAYMENT, swishNumber: swishNumber(), payee: payeeName(), thisScreen: hasPass(req) }), true;
      if (p === '/api/admin/kiosk' && M === 'POST') {
        const b = await readJsonBody(req); const patch = {};
        if ('payOnPhone' in b) patch.payOnPhone = !!b.payOnPhone;
        if ('payAtCounter' in b) patch.payAtCounter = !!b.payAtCounter;
        if ('paySwish' in b) patch.paySwish = !!b.paySwish;
        if (b.stopAll === true) patch.passVersion = conf().passVersion + 1; // every started screen stops taking orders
        save(patch);
        return sendJson(res, 200, { ...conf(), onlinePayment: ctx.ONLINE_PAYMENT, swishNumber: swishNumber(), payee: payeeName(), thisScreen: hasPass(req) }), true;
      }
      if (p === '/api/admin/kiosk/start' && M === 'POST') {
        // this device becomes a kiosk and leaves the dashboard
        res.setHeader('Set-Cookie', [passCookie(), 'adm=; Path=/; Max-Age=0']);
        return sendJson(res, 200, { ok: true, url: '/kiosk' }), true;
      }
    }
    return false;
  }
  return { route };
};
