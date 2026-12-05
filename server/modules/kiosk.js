'use strict';
// Self-service ordering on a screen in the restaurant (/auto, also reachable as /kiosk): the guest picks "take away" or "eat here",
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
//
// Card on the reader (payOnReader): the screen runs inside the Android app "Ichiban Auto" (ichiban-apps/apps/auto),
// which holds Zettle's payment SDK and a paired Zettle reader. The page asks the app to charge the amount; the app
// answers with Zettle's result and the page reports it here. The server takes the tablet's word for the payment
// (the request needs the screen pass and the order's token) and keeps Zettle's reference on the order. Refunds of
// such payments are made in Zettle, not from the dashboard.
//
// Human cashier or auto cashier: a started screen has two faces, and one button (dashboard, staff app, or the
// staff corner on the screen itself) switches between them. settings.kiosk.auto = false (human cashier, the
// default): the screen shows the tip of the day and the menu, and guests order at the counter. auto = true: the
// first question is "take away or eat here?" and the guest orders and pays alone. A guest who was in the middle
// of an order when staff switch back gets AUTO_GRACE_MIN minutes to finish it.
//
// Lunch: settings.lunch = { enabled, days[], from, to (minutes from midnight), drinks[] | null, prices{ id: kr } }.
// Inside the window a dish with a lunch price costs that price on the screen and comes with one drink from the
// list at 0 kr (its own order line, so the kitchen ticket and the receipt show it). Outside it, the menu's own
// prices apply. The window is judged when the order is placed, by the server's clock.
module.exports = function init(ctx) {
  const { crypto, sendJson, readJsonBody, sanitizeStr, isAdmin, timingEqual, BASE_URL } = ctx;
  const SECURE = BASE_URL.startsWith('https://') ? '; Secure' : '';
  const PASS_DAYS = 400;
  const AUTO_GRACE_MIN = 10;
  const conf = () => ({ payOnPhone: true, paySwish: false, payAtCounter: false, payOnReader: true, passVersion: 1, auto: false, autoAt: 0, ...(ctx.settings.kiosk || {}) });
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
  // ---- lunch
  const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const hhmm = (min) => ctx.fmt2(Math.floor(min / 60)) + ':' + ctx.fmt2(min % 60);
  // The lunch prices as they stand in the restaurant's cash register (Zettle, read 2026-12-05): the start, until the owner
  // changes them in the dashboard. Dishes whose lunch price is the menu price (the nigiri combos) are not listed.
  const REGISTER_LUNCH = {
    'sushi-8': 99, 'sushi-10': 115, 'sushi-12': 135, 'sushi-15': 165, 'veg-sushi-8': 99, 'veg-sushi-10': 115, 'veg-sushi-12': 135,
    'lax-poke': 139, 'veg-poke': 135, 'prawn-poke': 135, 'kyckling-poke': 145, 'krispig-ebi-poke': 155,
    yakitori: 125, yakiniku: 129, 'kyckling-dumplings': 129, 'veg-dumplings': 129, bibimbap: 135, 'veg-bibimbap': 135,
    'kombo-yakiniku-yakitori': 135, 'kombo-yakiniku-sushi': 135, 'kombo-yakitori-sushi': 135, 'kombo-dumplings-sushi': 135,
    'kombo-dumplings-yakiniku': 135, 'kombo-dumplings-yakitori': 135, 'kombo-veg-dumplings-sushi': 135,
    'california-roll': 115, 'vegetarisk-roll': 115, laxmaki: 115, 'new-york-roll': 119, 'boston-roll': 119, 'classic-laxmaki': 119,
  };
  const REGISTER_DRINK = 12; // "Lunch läsk" in the register: a drink with a lunch dish costs 12 kr (0 = included)
  const lunchConf = () => { const l = { enabled: true, days: [1, 2, 3, 4, 5], from: 11 * 60 + 30, to: 14 * 60, drinks: null, prices: REGISTER_LUNCH, drinkPrice: REGISTER_DRINK, ...(ctx.settings.lunch || {}) }; return { ...l, days: [...l.days], prices: { ...(l.prices || {}) } }; }; // copies: a refused change leaves the settings as they were
  const sellable = (id) => Boolean(ctx.ITEM_INDEX[id]) && !ctx.ov(id).hidden;
  // the drinks a lunch comes with: the owner's list, or every drink at 20 kr or less until they have chosen
  function lunchDrinks() {
    const l = lunchConf();
    if (Array.isArray(l.drinks)) return l.drinks.filter(sellable);
    const cat = ctx.MENU.categories.find((c) => c.id === 'dryck');
    return cat ? cat.items.filter((it) => it.price <= 20 && sellable(it.id)).map((it) => it.id) : [];
  }
  function lunchActive(now = new Date()) {
    const l = lunchConf(); const min = now.getHours() * 60 + now.getMinutes();
    return Boolean(l.enabled) && l.days.includes(now.getDay()) && min >= l.from && min < l.to && Object.keys(l.prices).some(sellable);
  }
  const currentPrice = (it) => (ctx.ov(it.id).price != null ? ctx.ov(it.id).price : it.price);
  const lunchPriceOf = (it) => { const lp = lunchConf().prices[it.id]; return Number.isFinite(lp) ? Math.min(lp, currentPrice(it)) : null; };
  const publicLunch = () => { const l = lunchConf(); const active = lunchActive(); return { active, from: hhmm(l.from), to: hhmm(l.to), drinkPrice: l.drinkPrice, drinks: active ? lunchDrinks().filter((id) => !ctx.ov(id).soldOut) : [] }; };
  // the menu as this screen sells it right now: lunch prices inside the lunch window, the regular price crossed out
  function kioskMenu() {
    const m = ctx.publicMenu(); const lunch = publicLunch();
    if (!lunch.active) return { ...m, lunch };
    return { ...m, lunch, categories: m.categories.map((c) => ({ ...c, items: c.items.map((it) => {
      const lp = lunchPriceOf(it); if (lp == null) return it;
      const regular = ctx.ITEM_INDEX[it.id].price;
      const { was, ...rest } = it;
      return { ...rest, price: lp, ...(lp < regular ? { was: regular } : {}), lunch: true };
    }) })) };
  }
  // priced order lines for this screen; inside the lunch window lunch dishes get their price and their drink
  function kioskLines(items) {
    const built = ctx.buildLines(items);
    if (!lunchActive()) return built;
    const drinks = lunchDrinks(); const lines = []; let subtotal = 0; const dp = lunchConf().drinkPrice;
    built.lines.forEach((line, i) => {
      const lp = lunchPriceOf(ctx.ITEM_INDEX[line.id]);
      const l = lp == null ? line : { ...line, unitPrice: lp, lineTotal: lp * line.qty, lunch: true };
      lines.push(l); subtotal += l.lineTotal;
      const d = l.lunch ? ctx.ITEM_INDEX[String(items[i].drink || '')] : null;
      if (d && drinks.includes(d.id) && !ctx.ov(d.id).soldOut) {
        const price = Math.min(dp, currentPrice(d)); // the lunch drink: its lunch price, or included
        lines.push({ id: d.id, name: `${d.name} (${price ? 'lunchdryck' : 'ingår i lunchen'})`, name_en: `${d.name_en || d.name} (${price ? 'lunch drink' : 'included with lunch'})`, hot: false, qty: l.qty, unitPrice: price, option: null, lineTotal: price * l.qty, lunchDrink: true });
        subtotal += price * l.qty;
      }
    });
    return { lines, subtotal };
  }

  // ---- human cashier or auto cashier
  const takingOrders = () => { const c = conf(); return Boolean(c.auto) || Date.now() - (c.autoAt || 0) < AUTO_GRACE_MIN * 60000; };
  function setAuto(auto, who) {
    if (Boolean(conf().auto) === Boolean(auto)) return;
    save({ auto: Boolean(auto), autoAt: Date.now() });
    console.log(`KIOSK ${auto ? 'auto cashier' : 'human cashier'} (${who})`);
  }
  const modeInfo = () => { const c = conf(); const p = publicConf(); return { auto: Boolean(c.auto), since: c.autoAt || 0, canPay: p.payOnPhone || p.paySwish || p.payAtCounter || p.payOnReader, paused: p.paused }; };
  function staffCode(code) {
    const pin = String(code || '');
    if (!pin) return null;
    if (timingEqual(pin, ctx.env.ADMIN_PIN || '1234')) return 'owner PIN';
    const s = ctx.services.staffAuth && ctx.services.staffAuth.byCode(pin);
    return s && ['admin', 'owner'].includes(s.access) ? s.name : null; // the switch is the admin's and the owner's
  }
  const lunchAdmin = () => { const l = lunchConf(); return { enabled: Boolean(l.enabled), days: l.days, from: hhmm(l.from), to: hhmm(l.to), drinkPrice: l.drinkPrice, drinks: lunchDrinks(), drinksChosen: Array.isArray(l.drinks), prices: l.prices, active: lunchActive() }; };
  const adminConf = (req) => ({ ...conf(), onlinePayment: ctx.ONLINE_PAYMENT, swishNumber: swishNumber(), payee: payeeName(), thisScreen: hasPass(req), lunch: lunchAdmin() });

  const publicConf = () => { const c = conf(); return { auto: Boolean(c.auto), lunch: publicLunch(), payOnReader: Boolean(c.payOnReader), payOnPhone: Boolean(c.payOnPhone && ctx.ONLINE_PAYMENT), paySwish: Boolean(c.paySwish && swishNumber().length >= 8), payee: payeeName(), payAtCounter: Boolean(c.payAtCounter), paused: Boolean(ctx.settings.orderingPaused), pauseMessage: ctx.settings.pauseMessage || '' }; };
  const bad = (res, msg, code = 400) => { sendJson(res, code, { error: msg }); return true; };
  const orderPage = (o) => `${BASE_URL}/order?id=${o.id}&token=${o.token}`;

  function createKioskOrder(body, req) {
    const c = publicConf();
    const pay = ['counter', 'swish', 'reader'].includes(body.pay) ? body.pay : 'phone';
    if (pay === 'reader' && !c.payOnReader) throw new Error('Kortbetalning på skärmen är inte påslagen.');
    if (pay === 'phone' && !c.payOnPhone) throw new Error('Betalning med mobilen är inte påslagen.');
    if (pay === 'swish' && !c.paySwish) throw new Error('Swish är inte påslaget.');
    if (pay === 'counter' && !c.payAtCounter) throw new Error('Betalning i kassan är inte påslagen.');
    const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
    if (!items.length) throw new Error('Varukorgen är tom.');
    const { lines, subtotal } = kioskLines(items); // sold-out dishes are refused, as on the website
    if (subtotal <= 0) throw new Error('Varukorgen är tom.');
    // the screen says what it showed the guest; if lunch began or ended meanwhile, they see the new prices first
    if (body.expect != null && Number(body.expect) !== subtotal) { const e = new Error('Priserna har ändrats — titta igenom beställningen igen.'); e.code = 409; throw e; }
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
      ...(pay === 'reader' ? { kioskReader: true } : {}),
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

    // ---- the screen itself: /auto (and /kiosk, its first address) is the same page
    if (p === '/auto' && M === 'GET') { ctx.serveStatic(res, ctx.PUBLIC_DIR, '/kiosk', null); return true; }
    if (p === '/api/kiosk/config' && M === 'GET') {
      if (!hasPass(req)) return bad(res, 'Skärmen är inte startad som självbetjäning.', 401);
      return sendJson(res, 200, publicConf()), true;
    }
    if (p === '/api/kiosk/orders' && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'Skärmen är inte startad som självbetjäning.', 401);
      if (ctx.settings.orderingPaused) return bad(res, ctx.settings.pauseMessage || 'Vi tar inte emot beställningar just nu.', 503);
      if (!takingOrders()) return bad(res, 'Beställ i kassan — självbetjäningen är avstängd just nu.', 403);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      try {
        const o = createKioskOrder(body, req);
        // Swish: the pre-filled code. sw = receiver, amt = amount, msg = shown to the receiver; all locked unless "edit" is given
        const swishUrl = o.kioskSwish ? `https://app.swish.nu/1/p/sw/?sw=${swishNumber()}&amt=${o.total}.0&msg=${encodeURIComponent('Order ' + ctx.pad3(o.number))}` : null;
        return sendJson(res, 201, { id: o.id, token: o.token, number: o.number, total: o.total, vatRate: o.vatRate, swishUrl, payee: payeeName(),
          payUrl: !o.kioskSwish && !o.kioskReader && o.status === 'pending_payment' ? `${BASE_URL}/p/${o.payCode}` : null }), true;
      } catch (e) { return bad(res, e.message, e.code || 400); }
    }
    if (p === '/api/kiosk/menu' && M === 'GET') {
      if (!hasPass(req)) return bad(res, 'Skärmen är inte startad som självbetjäning.', 401);
      return sendJson(res, 200, kioskMenu()), true;
    }
    // the staff corner on the screen itself: a staff code switches between human cashier and auto cashier
    if (p === '/api/kiosk/mode' && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'Skärmen är inte startad som självbetjäning.', 401);
      if (ctx.rateLimited(req, 8, 'kioskmode')) return bad(res, 'För många försök — vänta en minut.', 429);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      const who = staffCode(body.code);
      if (!who) return bad(res, 'Fel kod.', 401);
      setAuto(body.auto === true, who + ', on the screen');
      return sendJson(res, 200, publicConf()), true;
    }
    // the same code opens the app's own settings (Zettle login, pairing the reader): the page asks first, the app obeys the page
    if (p === '/api/kiosk/staff' && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'unauthorized', 401);
      if (ctx.rateLimited(req, 8, 'kioskmode')) return bad(res, 'För många försök — vänta en minut.', 429);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      return staffCode(body.code) ? (sendJson(res, 200, { ok: true }), true) : bad(res, 'Fel kod.', 401);
    }
    // the tablet's app is opened to run the auto cashier, nothing else: a started screen opening in the app switches it on
    if (p === '/api/kiosk/open' && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'Skärmen är inte startad som självbetjäning.', 401);
      setAuto(true, 'the app on the screen opened');
      return sendJson(res, 200, publicConf()), true;
    }
    // a screen that is not started yet: an admin's or the owner's code starts it right here, with the auto cashier on
    if (p === '/api/kiosk/start' && M === 'POST') {
      if (ctx.rateLimited(req, 8, 'kioskmode') || ctx.loginLocked(req)) return bad(res, 'För många försök — vänta en kvart.', 429);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      const who = staffCode(body.code);
      if (!who) { ctx.loginFailed(req); return bad(res, 'Fel kod.', 401); }
      console.log(`KIOSK screen started with a code (${who})`);
      setAuto(true, who + ', starting the screen'); // whoever starts a screen this way wants the guests to order on it
      res.setHeader('Set-Cookie', passCookie());
      return sendJson(res, 200, { ok: true }), true;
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
    // Card on the reader: the app reports what Zettle answered. Paid: the order goes to the kitchen.
    const mReader = p.match(/^\/api\/kiosk\/orders\/([a-f0-9-]+)\/reader-paid$/);
    if (mReader && M === 'POST') {
      if (!hasPass(req)) return bad(res, 'unauthorized', 401);
      let body; try { body = await readJsonBody(req); } catch { return bad(res, 'Ogiltig förfrågan.'); }
      const o = ctx.orders.find((x) => x.id === mReader[1]);
      if (!o || !o.kioskReader || !timingEqual(String(body.token || ''), o.token)) return bad(res, 'not found', 404);
      if (o.paid) return sendJson(res, 200, { ok: true, status: o.status, paid: true, number: o.number }), true;
      if (o.status !== 'pending_payment') return bad(res, 'Beställningen är avbruten — fråga personalen.', 409); // charged after the screen gave up: staff refund it in Zettle
      if (Number(body.amount) !== ctx.payable(o) * 100) return bad(res, 'Beloppet stämmer inte med beställningen — fråga personalen.', 409);
      o.paymentMethod = 'card'; o.paidAt = new Date().toISOString();
      o.zettle = { reference: sanitizeStr(body.reference, 80), transactionId: sanitizeStr(body.transactionId, 80), referenceNumber: sanitizeStr(body.referenceNumber, 40), cardType: sanitizeStr(body.cardType, 30), maskedPan: sanitizeStr(body.maskedPan, 30) };
      o.note = [o.note, `Kort i läsaren (Zettle${o.zettle.referenceNumber ? ' ' + o.zettle.referenceNumber : ''})`].filter(Boolean).join(' · ');
      ctx.markOrderPaid(o.id);
      return sendJson(res, 200, { ok: true, status: o.status, paid: true, number: o.number }), true;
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
    if (p === '/api/admin/kiosk' || p === '/api/admin/kiosk/start' || p === '/api/admin/kiosk/mode' || p === '/api/admin/kiosk/lunch') {
      if (!isAdmin(req)) return bad(res, 'unauthorized', 401);
      // the one button: admin and owner (the server's role check already keeps the till role out of /api/admin/kiosk*)
      if (p === '/api/admin/kiosk/mode' && M === 'GET') return sendJson(res, 200, modeInfo()), true;
      if (p === '/api/admin/kiosk/mode' && M === 'POST') {
        const b = await readJsonBody(req);
        const who = ctx.adminSession(req);
        setAuto(b.auto === true, who ? who.name : 'staff');
        return sendJson(res, 200, modeInfo()), true;
      }
      if (p === '/api/admin/kiosk/lunch' && M === 'POST') {
        const b = await readJsonBody(req); const l = lunchConf();
        const mins = (v) => { const m = HHMM.exec(String(v || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
        if ('enabled' in b) l.enabled = !!b.enabled;
        if (Array.isArray(b.days)) l.days = [...new Set(b.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
        const from = 'from' in b ? mins(b.from) : l.from, to = 'to' in b ? mins(b.to) : l.to;
        if (from == null || to == null || to <= from) return bad(res, 'Ange lunchtiden som t.ex. 11:30–14:00.');
        l.from = from; l.to = to;
        if ('drinkPrice' in b) { const n = parseInt(b.drinkPrice, 10); if (!Number.isFinite(n) || n < 0 || n > 999) return bad(res, 'Ange dryckens lunchpris i hela kronor (0 = ingår).'); l.drinkPrice = n; }
        if (Array.isArray(b.drinks)) l.drinks = [...new Set(b.drinks.map(String))].filter((id) => ctx.ITEM_INDEX[id]).slice(0, 60);
        if (b.prices && typeof b.prices === 'object') { // { dishId: kr } — empty or null takes the lunch price away
          for (const [id, v] of Object.entries(b.prices).slice(0, 400)) {
            const n = parseInt(v, 10);
            if (v === null || v === '') delete l.prices[id];
            else if (!ctx.ITEM_INDEX[id] || !Number.isFinite(n) || n < 1 || n > 99999) return bad(res, 'Ange lunchpriset i hela kronor.');
            else l.prices[id] = n;
          }
        }
        ctx.settings.lunch = { enabled: l.enabled, days: l.days, from: l.from, to: l.to, drinks: l.drinks, prices: l.prices, drinkPrice: l.drinkPrice };
        ctx.saveSettings();
        return sendJson(res, 200, adminConf(req)), true;
      }
      if (p === '/api/admin/kiosk' && M === 'GET') return sendJson(res, 200, adminConf(req)), true;
      if (p === '/api/admin/kiosk' && M === 'POST') {
        const b = await readJsonBody(req); const patch = {};
        if ('payOnPhone' in b) patch.payOnPhone = !!b.payOnPhone;
        if ('payAtCounter' in b) patch.payAtCounter = !!b.payAtCounter;
        if ('paySwish' in b) patch.paySwish = !!b.paySwish;
        if ('payOnReader' in b) patch.payOnReader = !!b.payOnReader;
        if (b.stopAll === true) patch.passVersion = conf().passVersion + 1; // every started screen stops taking orders
        save(patch);
        if ('auto' in b) setAuto(b.auto === true, 'dashboard');
        return sendJson(res, 200, adminConf(req)), true;
      }
      if (p === '/api/admin/kiosk/start' && M === 'POST') {
        // this device becomes a kiosk and leaves the dashboard
        res.setHeader('Set-Cookie', [passCookie(), 'adm=; Path=/; Max-Age=0']);
        return sendJson(res, 200, { ok: true, url: '/auto' }), true;
      }
    }
    return false;
  }
  return { route };
};
