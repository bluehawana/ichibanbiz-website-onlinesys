'use strict';
// Push notifications to the phone apps through Expo's push service (https://docs.expo.dev/push-notifications/).
//   staff app:    registers its Expo push token after logging in; gets a push when a new order or booking reaches
//                 the kitchen (the same moment the dashboard alarm rings).
//   customer app: sends its token with the order; gets a push when the order is accepted and when it is ready.
// Tokens live in DATA_DIR/push-tokens.json. EXPO_PUSH_URL exists only so the tests can point at a stand-in.
module.exports = function init(ctx) {
  const { https, http, sendJson, readJsonBody, loadJson, saveJson, env } = ctx;
  const PUSH_URL = new URL(env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send');
  const TOKEN_RE = /^ExponentPushToken\[[\w-]{10,64}\]$/;
  let tokens = loadJson('push-tokens.json', []); // [{ token, sid, role, name, platform, updatedAt }]
  const save = () => saveJson('push-tokens.json', tokens);
  const pad3 = ctx.pad3;

  function send(messages) {
    if (!messages.length) return;
    const body = JSON.stringify(messages);
    const mod = PUSH_URL.protocol === 'http:' ? http : https;
    const req = mod.request({ hostname: PUSH_URL.hostname, port: PUSH_URL.port || undefined, path: PUSH_URL.pathname, method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => {
        // Expo answers one ticket per message; a device that uninstalled the app is dropped from the list
        try {
          const tickets = (JSON.parse(d).data || []);
          let dropped = 0;
          tickets.forEach((t, i) => {
            if (t && t.status === 'error' && t.details && t.details.error === 'DeviceNotRegistered') {
              const before = tokens.length; tokens = tokens.filter((x) => x.token !== messages[i].to); dropped += before - tokens.length;
            }
          });
          if (dropped) save();
        } catch { /* not JSON: nothing to clean up */ }
      });
    });
    req.on('error', (e) => console.error('push failed:', e.message));
    req.setTimeout(10000, () => req.destroy(new Error('push timeout')));
    req.end(body);
  }
  // the staff app carries its own loud alarm (alarm.wav, Android channel "alarm"); an older app that lacks it plays the phone's own sound
  const staffMessage = (title, body, data) => tokens.map((t) => ({ to: t.token, title, body, data, sound: 'alarm.wav', priority: 'high', channelId: 'alarm', interruptionLevel: 'time-sensitive' }));

  // ---- staff: a new order or booking in the kitchen
  ctx.on('kitchen:order', (o) => {
    if (!o || !o.number) return;
    const lines = (o.lines || []).map((l) => `${l.qty}× ${l.name}`).join(', ').slice(0, 120);
    send(staffMessage(`Ny beställning #${pad3(o.number)} — ${o.total} kr`, `${o.serviceType === 'dinein' ? 'Äta här' : 'Avhämtning'} ${o.pickup ? o.pickup.time : ''} · ${lines}`, { type: 'order', id: o.id }));
    remind(o);
  });
  // An order nobody has accepted keeps buzzing the staff phones: one more push every REPEAT_MS until it is accepted
  // (or cancelled), at most REPEAT_MAX times. Quiet outside working hours: an order placed at night for tomorrow
  // starts reminding an hour before the kitchen opens. Not for orders the staff typed in themselves.
  const REPEAT_MS = parseInt(env.PUSH_REPEAT_MS || '120000', 10), REPEAT_MAX = parseInt(env.PUSH_REPEAT_MAX || '30', 10);
  function workingNow() {
    const now = new Date(), h = ctx.orderHours(now.getDay());
    if (!h || ctx.closureFor(ctx.isoDate(now)) || ctx.closedDay(now.getDay())) return false;
    const m = now.getHours() * 60 + now.getMinutes();
    return m >= h[0] - 60 && m <= h[1] + 30;
  }
  function remind(o) {
    if (!REPEAT_MS || o.source === 'manual' || o.source === 'pos') return;
    let sent = 0; const started = Date.now();
    const tick = () => {
      const now = ctx.orders.find((x) => x.id === o.id);
      if (!now || now.status !== 'new' || sent >= REPEAT_MAX || Date.now() - started > 36 * 3600000) return;
      if (workingNow()) {
        sent++;
        const mins = Math.round((Date.now() - started) / 60000);
        send(staffMessage(`⏰ #${pad3(now.number)} väntar på att accepteras`, `新订单还没接单 · Order ${now.pickup ? now.pickup.time : ''} · väntat ${mins} min`, { type: 'order', id: now.id, reminder: sent }));
        console.log(`PUSH  #${pad3(now.number)} reminder ${sent} (not accepted after ${mins} min)`);
      }
      const t = setTimeout(tick, REPEAT_MS); if (t.unref) t.unref();
    };
    const t = setTimeout(tick, REPEAT_MS); if (t.unref) t.unref();
  }
  ctx.on('kitchen:reservation', (r) => {
    if (!r || !r.date) return;
    // a booking has its own soft chime (booking.wav, Android channel "booking") on the apps that carry it; an older app keeps the order alarm
    send(staffMessage(`Ny bokning — ${r.guests} personer`, `${r.date} kl ${r.time} · ${r.name || ''}`, { type: 'reservation', id: r.id })
      .map((m, i) => (tokens[i].chime ? { ...m, sound: 'booking.wav', channelId: 'booking', interruptionLevel: 'active' } : m)));
  });
  // ---- customer: their own order moves on
  ctx.on('order:status', (o) => {
    if (!o || !o.pushToken) return;
    const en = o.lang === 'en';
    const text = {
      accepted: en ? ['Your order is being prepared', `Order #${pad3(o.number)} — pickup ${o.pickup.time}`] : ['Din beställning lagas nu', `Order #${pad3(o.number)} — hämtas ${o.pickup.time}`],
      ready: en ? ['Your order is ready!', `Order #${pad3(o.number)} is waiting for you.`] : ['Din beställning är klar!', `Order #${pad3(o.number)} väntar på dig.`],
    }[o.status];
    if (text) send([{ to: o.pushToken, title: text[0], body: text[1], data: { type: 'my-order', id: o.id }, sound: 'default', priority: 'high', channelId: 'orders' }]);
  });

  async function route(req, res, url, p) {
    // the staff app's device: registered and removed by the logged-in person (the central gate has checked the login)
    if (p === '/api/admin/push-token' && req.method === 'POST') {
      const who = ctx.adminSession(req);
      if (!who) return sendJson(res, 401, { error: 'unauthorized' }), true;
      let b; try { b = await readJsonBody(req); } catch { return sendJson(res, 400, { error: 'Ogiltig förfrågan.' }), true; }
      const token = String(b.token || '');
      if (!TOKEN_RE.test(token)) return sendJson(res, 400, { error: 'Ogiltig push-token.' }), true;
      tokens = tokens.filter((t) => t.token !== token);
      if (b.remove !== true) tokens.push({ token, sid: who.sid, role: who.role, name: who.name, platform: b.platform === 'ios' ? 'ios' : b.platform === 'android' ? 'android' : '', chime: b.chime === true, updatedAt: new Date().toISOString() });
      tokens = tokens.slice(-200);
      save();
      return sendJson(res, 200, { ok: true, devices: tokens.length }), true;
    }
    return false;
  }
  return { route };
};
