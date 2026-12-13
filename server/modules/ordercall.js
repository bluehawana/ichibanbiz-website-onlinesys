'use strict';
// A phone call to the restaurant for every new order, so nobody has to watch a screen.
// The call plays a recorded message (Chinese, then Swedish): "there is a new order, accept it on the tablet".
// Through 46elks (https://46elks.com/docs/make-call), the same account as the text messages.
//   ELKS_API_USER, ELKS_API_PASSWORD   the 46elks account
//   ORDER_CALL_TO                      the phone that rings, e.g. +4631831786 (empty = no calls)
//   ORDER_CALL_FROM                    the caller: a 46elks number, or the number the account was opened with
//   ORDER_SMS_TO                       a mobile that gets a text if the order is still not accepted (empty = no text)
// The tablet's own alarm comes first. If the order is still not accepted after one minute, the phone rings once.
// If it is still not accepted two minutes after that, one text message goes to ORDER_SMS_TO. No second call.
// Orders the staff typed in themselves do not ring. ELKS_API_URL exists only so the tests can point at a stand-in.
module.exports = function init(ctx) {
  const { https, http, env, BASE_URL } = ctx;
  const USER = env.ELKS_API_USER || '', PASS = env.ELKS_API_PASSWORD || '';
  const e164 = (n) => String(n || '').replace(/[^\d+]/g, '').replace(/^00/, '+').replace(/^0/, '+46');
  const TO = e164(env.ORDER_CALL_TO), FROM = e164(env.ORDER_CALL_FROM), SMS_TO = e164(env.ORDER_SMS_TO);
  const API = new URL(env.ELKS_API_URL || 'https://api.46elks.com/a1/calls');
  const DELAY_MS = parseInt(env.ORDER_CALL_DELAY_MS || '60000', 10);
  const AGAIN_MS = parseInt(env.ORDER_CALL_AGAIN_MS || '120000', 10);
  const MIN_GAP_MS = parseInt(env.ORDER_CALL_GAP_MS || '45000', 10); // the phone is still ringing from the last one
  const on = Boolean(USER && PASS && TO && FROM);
  let last = 0;

  function call(o, why) {
    if (Date.now() - last < MIN_GAP_MS) return;
    last = Date.now();
    const body = new URLSearchParams({ from: FROM, to: TO, timeout: '30', voice_start: JSON.stringify({ play: `${BASE_URL}/assets/audio/order-call.wav` }) }).toString();
    const mod = API.protocol === 'http:' ? http : https;
    const req = mod.request({ hostname: API.hostname, port: API.port || undefined, path: API.pathname, method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(USER + ':' + PASS).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => (res.statusCode < 300 ? console.log(`CALL  #${ctx.pad3(o.number)} -> ${TO} (${why})`) : console.error(`call failed: ${res.statusCode} ${d.slice(0, 200)}`)));
    });
    req.on('error', (e) => console.error('call failed:', e.message));
    req.setTimeout(10000, () => req.destroy(new Error('call timeout')));
    req.end(body);
  }

  if (on) {
    ctx.on('kitchen:order', (o) => {
      if (!o || !o.number || o.source === 'manual' || o.source === 'pos') return; // typed in by the staff themselves
      const waiting = () => { const now = ctx.orders.find((x) => x.id === o.id); return now && now.status === 'new' ? now : null; };
      const later = (ms, fn) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); };
      later(DELAY_MS, () => {
        if (!waiting()) return; // accepted on the tablet in time: no call, no cost
        call(o, 'not accepted yet');
        later(AGAIN_MS, () => {
          const now = waiting();
          if (!now || !SMS_TO) return;
          ctx.sendSms(SMS_TO, `新订单 #${ctx.pad3(now.number)} 还没接单，请在平板上接单。Ny order #${ctx.pad3(now.number)} väntar, acceptera på surfplattan.`);
          console.log(`SMS   #${ctx.pad3(now.number)} still not accepted -> ${SMS_TO}`);
        });
      });
    });
  }
  return { orderCall: { on, to: on ? TO : '', sms: on ? SMS_TO : '' } };
};
