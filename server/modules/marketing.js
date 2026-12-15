'use strict';
// Customers and marketing: accounts (/konto), contact form (/kontakt), newsletter + email campaigns,
// WhatsApp order updates. Data lives in DATA_DIR: accounts.json, messages.json, subscribers.json, campaigns.json.
//
// Publishes for the other modules:
//   ctx.services.account    = { fromRequest(req) -> account | null, publicProfile(account) }
//   ctx.services.newsletter = { subscribe(email, name, lang, source) }
//   ctx.services.whatsapp   = { link(order, kind) -> https://wa.me/... | null }

module.exports = function init(ctx) {
  const { crypto, https, sendJson, readJsonBody, sanitizeStr, loadJson, saveJson, isAdmin, timingEqual, BASE_URL } = ctx;
  const esc = ctx.esc;

  let accounts = loadJson('accounts.json', []);
  let messages = loadJson('messages.json', []);
  let subscribers = loadJson('subscribers.json', []);
  let campaigns = loadJson('campaigns.json', []);
  let contacts = loadJson('contacts.json', []); // customers brought in from another system (a CSV export), before they have ordered here
  const saveAccounts = () => saveJson('accounts.json', accounts);
  const saveMessages = () => saveJson('messages.json', messages);
  const saveSubscribers = () => saveJson('subscribers.json', subscribers);
  const saveCampaigns = () => saveJson('campaigns.json', campaigns);
  const saveContacts = () => saveJson('contacts.json', contacts);

  // ---------------------------------------------------------------- small helpers
  const SESSION_DAYS = 60;
  const SECURE = BASE_URL.startsWith('https://') ? '; Secure' : '';
  const ADDRESS = 'Ichiban Sushi · Södra Vägen 91, 412 63 Göteborg · 031-83 17 86';
  const GENERIC_LOGIN = 'Fel e-post eller lösenord.';
  const GENERIC_REGISTER = 'Det gick inte att skapa kontot — kontrollera uppgifterna. Har du redan ett konto? Logga in eller återställ lösenordet.';

  const normEmail = (s) => sanitizeStr(s, 120).toLowerCase();
  const emailOk = (s) => /^[^@\s<>"',;]+@[^@\s<>"',;]+\.[^@\s<>"',;]{2,}$/.test(s);
  const digits = (s) => String(s || '').replace(/\D/g, '');
  // the last 9 digits identify a Swedish mobile whether it was typed as 070..., +4670... or 004670...
  const phoneKey = (s) => { const d = digits(s); return d.length >= 7 ? d.slice(-9) : ''; };
  const cleanPhone = (s) => sanitizeStr(s, 30).replace(/[^\d+\s()-]/g, '');
  // like sanitizeStr but keeps line breaks (messages, campaign bodies)
  const text = (s, max) => String(s || '').replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  const nowIso = () => new Date().toISOString();
  const bad = (res, msg, code = 400) => { sendJson(res, code, { error: msg }); return true; };
  const ok = (res, obj = { ok: true }, code = 200) => { sendJson(res, code, obj); return true; };
  async function body(req, res) {
    try { return await readJsonBody(req); } catch { bad(res, 'Ogiltig förfrågan.'); return null; }
  }
  const limited = (req, res) => (ctx.rateLimited(req, ctx.RATE_MAX) ? bad(res, 'För många försök — vänta en stund.', 429) : false);

  // ---------------------------------------------------------------- passwords + sessions
  function hashPassword(pw) {
    const salt = crypto.randomBytes(16).toString('hex');
    return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex');
  }
  function checkPassword(pw, stored) {
    const [salt, hash] = String(stored || '').split(':');
    if (!salt || !hash) return false;
    return timingEqual(crypto.scryptSync(String(pw), salt, 32).toString('hex'), hash);
  }
  const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString('hex')); // keeps login timing equal for unknown emails
  const passwordOk = (pw) => typeof pw === 'string' && pw.length >= 8 && pw.length <= 200;

  // acct=<id>.<expiry>.<hmac>; the account's session version is part of the signature, so a password
  // change or a deleted account ends every session that was open.
  const sign = (a, exp) => ctx.hmac(`acct.${a.id}.${exp}.${a.sv || 0}`);
  function sessionCookie(a) {
    const exp = Date.now() + SESSION_DAYS * 86400000;
    return `acct=${a.id}.${exp}.${sign(a, exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${SECURE}`;
  }
  const clearCookie = `acct=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE}`;
  function fromRequest(req) {
    if (!req || !req.headers) return null;
    const raw = ctx.parseCookies(req).acct;
    if (!raw) return null;
    const parts = raw.split('.');
    if (parts.length !== 3) return null;
    const [id, expStr, mac] = parts;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Date.now()) return null;
    const a = accounts.find((x) => x.id === id);
    if (!a || !timingEqual(mac, sign(a, exp))) return null;
    return a;
  }
  const publicProfile = (a) => ({ id: a.id, email: a.email, name: a.name, phone: a.phone });
  ctx.services.account = { fromRequest, publicProfile };

  // ---------------------------------------------------------------- sign in with Google / Facebook
  // Customers do not create a password with us: they sign in with an account they already have. Each provider is
  // on once its two values are in the environment (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET, FACEBOOK_APP_ID +
  // FACEBOOK_APP_SECRET); the provider must list  <BASE_URL>/api/account/oauth/<provider>/callback  as a redirect
  // address. The *_URL values exist only so the tests can point at a stand-in.
  const E = ctx.env || {};
  const OAUTH = {
    google: { id: E.GOOGLE_CLIENT_ID || '', secret: E.GOOGLE_CLIENT_SECRET || '', scope: 'openid email profile',
      auth: E.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth', token: E.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
      profile: E.GOOGLE_USERINFO_URL || 'https://openidconnect.googleapis.com/v1/userinfo',
      read: (j) => ({ sub: j.sub, email: j.email, verified: j.email_verified === true || j.email_verified === 'true', name: j.name }) },
    facebook: { id: E.FACEBOOK_APP_ID || '', secret: E.FACEBOOK_APP_SECRET || '', scope: 'email,public_profile',
      auth: E.FACEBOOK_AUTH_URL || 'https://www.facebook.com/dialog/oauth', token: E.FACEBOOK_TOKEN_URL || 'https://graph.facebook.com/oauth/access_token',
      profile: E.FACEBOOK_PROFILE_URL || 'https://graph.facebook.com/me?fields=id,name,email',
      read: (j) => ({ sub: j.id, email: j.email, verified: Boolean(j.email), name: j.name }) }, // Facebook only hands out confirmed addresses
  };
  const oauthOn = (name) => Boolean(OAUTH[name] && OAUTH[name].id && OAUTH[name].secret);
  const socialLogin = () => oauthOn('google') || oauthOn('facebook');
  // sign in with a one-time code by email: on whenever the site can send email
  const emailLogin = () => Boolean(ctx.mailer && ctx.mailer.configured);
  const loginCodes = new Map(); // email -> { mac, exp, tries, sentAt }; kept in memory only, a restart just means "ask for a new code"
  const CODE_MINUTES = 10, CODE_TRIES = 5, CODE_RESEND_MS = 30000;
  // App Store / Google Play review: the reviewer cannot read our email, so one address may sign in with a fixed
  // code. APP_REVIEW_LOGIN="address 123456", set on the demo server only; unset, nothing changes.
  const REVIEW = (() => {
    const [mail, code] = String(process.env.APP_REVIEW_LOGIN || '').trim().split(/\s+/);
    const email = normEmail(mail || '');
    return emailOk(email) && /^\d{6}$/.test(code || '') ? { email, code, misses: 0, lockedUntil: 0 } : null;
  })();
  const isReview = (email) => Boolean(REVIEW && email === REVIEW.email);
  setInterval(() => { const now = Date.now(); for (const [k, v] of loginCodes) if (v.exp < now) loginCodes.delete(k); }, 60000).unref();
  const OAUTH_NEXT = { konto: '/konto', bestall: '/bestall', app: 'ichibansushi://auth' }; // where to land afterwards: never a caller-supplied address
  // The phone app signs in with Google/Facebook in a browser sheet that cannot hand it a cookie. The browser comes
  // back to ichibansushi://auth?ticket=…: a one-time ticket, good for two minutes, that the app swaps for its session.
  const appTickets = new Map(); // ticket -> { id, exp }
  const APP_TICKET_MS = 120000;
  // Sign in with Apple (the native sheet on iPhone): the app sends Apple's signed identity token; we check it
  // against Apple's public keys. The nonce in it is one we handed out, so a token cannot be replayed.
  const APPLE = { iss: 'https://appleid.apple.com', keysUrl: E.APPLE_KEYS_URL || 'https://appleid.apple.com/auth/keys',
    audiences: String(E.APPLE_AUDIENCES || 'biz.ichiban.app').split(/[\s,]+/).filter(Boolean) };
  let appleKeys = { at: 0, keys: [] };
  const usedNonces = new Map(); // nonce -> expiry
  setInterval(() => { const now = Date.now(); for (const [k, v] of appTickets) if (v.exp < now) appTickets.delete(k); for (const [k, v] of usedNonces) if (v < now) usedNonces.delete(k); }, 60000).unref();
  const b64url = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  async function appleKey(kid) {
    if (Date.now() - appleKeys.at > 3600000 || !appleKeys.keys.some((k) => k.kid === kid)) {
      const j = await oauthFetch('GET', APPLE.keysUrl);
      appleKeys = { at: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] };
    }
    const jwk = appleKeys.keys.find((k) => k.kid === kid);
    if (!jwk) throw new Error('apple: unknown key');
    return crypto.createPublicKey({ key: jwk, format: 'jwk' });
  }
  async function verifyAppleToken(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) throw new Error('apple: not a token');
    const head = JSON.parse(b64url(parts[0]).toString('utf8'));
    const claims = JSON.parse(b64url(parts[1]).toString('utf8'));
    if (head.alg !== 'RS256') throw new Error('apple: wrong algorithm');
    const okSig = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), await appleKey(head.kid), b64url(parts[2]));
    if (!okSig) throw new Error('apple: bad signature');
    if (claims.iss !== APPLE.iss) throw new Error('apple: wrong issuer');
    if (!APPLE.audiences.includes(claims.aud)) throw new Error('apple: wrong audience');
    if (!(Number(claims.exp) * 1000 > Date.now())) throw new Error('apple: expired');
    return claims;
  }
  const appleNonce = () => { const exp = Date.now() + 600000; const r = crypto.randomBytes(16).toString('hex'); return `${exp}.${r}.${ctx.hmac(`apple.${exp}.${r}`)}`; };
  function appleNonceOk(n) {
    const [exp, r, mac] = String(n || '').split('.');
    if (!exp || !r || !mac || Number(exp) < Date.now() || usedNonces.has(n)) return false;
    if (!timingEqual(mac, ctx.hmac(`apple.${exp}.${r}`))) return false;
    usedNonces.set(n, Number(exp));
    return true;
  }
  const oauthCookie = (value, maxAge) => `oauth=${value}; Path=/api/account/oauth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${SECURE}`;
  const redirectUri = (name) => `${BASE_URL}/api/account/oauth/${name}/callback`;
  function redirect(res, to, cookies) {
    res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', ...(cookies ? { 'Set-Cookie': cookies } : {}) });
    res.end();
    return true;
  }
  function oauthFetch(method, urlStr, opts = {}) {
    return new Promise((resolve, reject) => {
      const u = new URL(urlStr);
      const data = opts.form ? new URLSearchParams(opts.form).toString() : '';
      const mod = u.protocol === 'http:' ? ctx.http : https;
      const req = mod.request({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, method,
        headers: { Accept: 'application/json', ...(opts.form ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(opts.bearer ? { Authorization: 'Bearer ' + opts.bearer } : {}) } }, (r) => {
        let d = ''; r.on('data', (c) => { d += c; if (d.length > 100000) req.destroy(new Error('oauth: answer too large')); });
        r.on('end', () => { let j = null; try { j = JSON.parse(d); } catch { /* not JSON */ } if (r.statusCode >= 400 || !j) return reject(new Error('oauth ' + r.statusCode)); resolve(j); });
      });
      req.on('error', reject);
      req.setTimeout(10000, () => req.destroy(new Error('oauth timeout')));
      req.end(data);
    });
  }
  // The account that belongs to a provider profile: the one already linked to it, else the one with the same
  // (provider-confirmed) email, else a new one. Phone number and email for an order are asked for at checkout.
  function oauthAccount(name, prof) {
    const subject = String(prof.sub || '');
    if (!subject) throw new Error('oauth: no subject');
    const email = prof.verified && emailOk(normEmail(prof.email)) ? normEmail(prof.email) : '';
    let a = accounts.find((x) => x.oauth && x.oauth[name] === subject);
    if (!a && email) {
      a = accounts.find((x) => x.email === email);
      // an older password account whose address was never confirmed could have been set up by someone else:
      // the provider has now proven who owns the mailbox, so that password and its sessions end here
      if (a && !a.emailVerified) { a.passHash = ''; a.sv = (a.sv || 0) + 1; }
    }
    if (a) {
      a.oauth = { ...(a.oauth || {}), [name]: subject };
      if (email && a.email === email) a.emailVerified = true;
    } else {
      a = { id: crypto.randomUUID(), email, name: sanitizeStr(prof.name, 80) || 'Gäst', phone: '', passHash: '', createdAt: nowIso(), marketing: false, sv: 0,
        emailVerified: Boolean(email), lang: 'sv', oauth: { [name]: subject } };
      accounts.push(a);
    }
    saveAccounts();
    return a;
  }

  // Which orders belong to an account: the ones placed while logged in, plus — only once the mailbox is
  // proven (a link we emailed was used) — earlier guest orders with the same email. Never by phone or by
  // an unverified email: anyone can type someone else's number or address into a sign-up form.
  function ordersFor(a) {
    return ctx.orders
      .filter((o) => o.status !== 'pending_payment' && (o.accountId === a.id || (a.emailVerified && o.customer && normEmail(o.customer.email) === a.email)))
      .slice().reverse()
      .map((o) => ({ ...ctx.publicCustomerOrder(o), id: o.id, token: o.token }));
  }
  function mePayload(a) {
    const pricing = ctx.services.pricing;
    let points = null;
    try { points = pricing && pricing.loyaltyBalance ? pricing.loyaltyBalance(a.phone) : null; } catch { points = null; }
    return { account: { ...publicProfile(a), marketing: !!a.marketing, emailVerified: !!a.emailVerified, createdAt: a.createdAt, hasPassword: Boolean(a.passHash), providers: Object.keys(a.oauth || {}) }, orders: ordersFor(a), points: points === undefined ? null : points };
  }

  // ---------------------------------------------------------------- newsletter
  function subscribe(email, name, lang, source) {
    email = normEmail(email);
    if (!emailOk(email)) return null;
    let s = subscribers.find((x) => x.email === email);
    if (s) {
      if (s.unsubscribedAt) { delete s.unsubscribedAt; s.resubscribedAt = nowIso(); saveSubscribers(); }
      return s;
    }
    s = { id: crypto.randomUUID(), email, name: sanitizeStr(name, 80), lang: lang === 'en' ? 'en' : 'sv',
      source: ['checkout', 'account', 'footer', 'admin'].includes(source) ? source : 'footer', createdAt: nowIso(), token: crypto.randomBytes(18).toString('hex') };
    subscribers.push(s);
    saveSubscribers();
    return s;
  }
  function unsubscribeEmail(email) {
    const s = subscribers.find((x) => x.email === normEmail(email));
    if (s && !s.unsubscribedAt) { s.unsubscribedAt = nowIso(); saveSubscribers(); }
  }
  ctx.services.newsletter = { subscribe };
  const activeSubscribers = () => subscribers.filter((s) => !s.unsubscribedAt);
  const publicSubscriber = (s) => ({ id: s.id, email: s.email, name: s.name, lang: s.lang, source: s.source, createdAt: s.createdAt, unsubscribedAt: s.unsubscribedAt || null });

  // ---------------------------------------------------------------- email layout (same look as the receipts)
  function layout(inner, footer) {
    return `<div style="font-family:Georgia,serif;max-width:520px;margin:0 auto;color:#26211a">
    <div style="text-align:center;padding:6px 0 14px"><img src="${BASE_URL}/assets/img/site/logo-192.png" alt="Ichiban Sushi" width="84" height="84" style="display:inline-block"></div>
    <div style="background:#8a0018;color:#fff;border-radius:10px;padding:18px 22px">
      <div style="font-size:22px;font-weight:bold">Ichiban Sushi</div>
      <div style="opacity:.85;font-size:13px">Södra Vägen 91, 412 63 Göteborg · 031-83 17 86</div>
    </div>
    <div style="padding:20px 6px;font-size:16px;line-height:1.55">${inner}</div>
    <div style="border-top:1px solid #ddd;padding:12px 6px;font-size:12px;color:#888;line-height:1.5">${footer || esc(ADDRESS)}</div>
  </div>`;
  }
  // staff write plain text: blank line = new paragraph, URLs become links, everything else is escaped
  function bodyToHtml(plain) {
    return text(plain, 8000).split(/\n{2,}/).map((para) => {
      const html = esc(para).replace(/\n/g, '<br>').replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:#8a0018">${u}</a>`);
      return `<p style="margin:0 0 14px">${html}</p>`;
    }).join('');
  }
  function campaignHtml(subject, plain, sub, letter) {
    const en = sub && sub.lang === 'en';
    const link = sub && sub.token ? `${BASE_URL}/unsubscribe?t=${sub.token}` : `${BASE_URL}/unsubscribe`;
    const footer = `${esc(ADDRESS)}<br>${en
      ? `You receive this because you subscribed to news from Ichiban Sushi. <a href="${link}" style="color:#888">Unsubscribe</a>`
      : `Du får det här mejlet eftersom du prenumererar på nyheter från Ichiban Sushi. <a href="${link}" style="color:#888">Avsluta prenumerationen</a>`}`;
    // A designed letter: the mail IS the letter, as one picture from our own site, with the text as its description
    // (shown where pictures are switched off, read aloud by screen readers) and the links as real buttons under it.
    if (letter) {
      const urls = [...new Set(text(plain, 8000).match(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g) || [])].slice(0, 3);
      const label = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      return `<div style="max-width:620px;margin:0 auto;font-family:Georgia,serif;color:#26211a;background:#f6f2ea">
      <a href="${BASE_URL}/"><img src="${BASE_URL}${letter}" alt="${esc(text(plain, 8000))}" width="620" style="display:block;width:100%;max-width:620px;height:auto;border:0;font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#26211a"></a>
      <div style="text-align:center;padding:18px 10px 8px">${urls.map((u) => `<a href="${u}" style="display:inline-block;margin:0 5px 10px;padding:11px 20px;border-radius:24px;background:#8a0018;color:#fff;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-size:14px;letter-spacing:.04em">${esc(label(u))}</a>`).join('')}</div>
      <div style="padding:10px 16px 18px;font-size:12px;color:#888;line-height:1.5;text-align:center">${footer}</div>
    </div>`;
    }
    return layout(`<h2 style="margin:0 0 14px;font-size:21px">${esc(subject)}</h2>${bodyToHtml(plain)}`, footer);
  }
  const letterOk = (v) => (typeof v === 'string' && /^\/assets\/img\/mail\/[\w.-]+\.(jpg|png)$/.test(v) ? v : '');
  const MAIL_OFF = 'E-post är inte inställd på servern ännu — lägg in SMTP- eller Resend-uppgifter först.';
  const CAMPAIGN_DELAY_MS = Math.max(0, parseInt(ctx.env.CAMPAIGN_DELAY_MS || '400', 10) || 0);
  let sending = false;
  async function runCampaign(c, plain) {
    sending = true;
    try {
      for (const s of activeSubscribers()) {
        const sent = await ctx.sendMail({ to: s.email, subject: c.subject, html: campaignHtml(c.subject, plain, s, c.letter) });
        if (sent) c.sent++; else c.failed++;
        saveCampaigns();
        if (CAMPAIGN_DELAY_MS) await new Promise((r) => setTimeout(r, CAMPAIGN_DELAY_MS));
      }
      c.sentAt = nowIso();
      c.status = 'done';
      saveCampaigns();
      console.log(`CAMPAIGN "${c.subject}" — ${c.sent} sent, ${c.failed} failed`);
    } finally { sending = false; }
  }

  // ---------------------------------------------------------------- WhatsApp
  // 070-123 45 67 -> 46701234567; numbers typed with a country code (+47..., 0047...) are kept as they are
  function msisdn(phone) {
    const raw = String(phone || '').trim();
    let d = digits(raw);
    if (raw.startsWith('+')) { /* already international */ }
    else if (d.startsWith('00')) d = d.slice(2);
    else if (d.startsWith('0')) d = '46' + d.slice(1);
    return /^\d{8,15}$/.test(d) ? d : null;
  }
  function whatsappText(o, kind) {
    const en = o.lang === 'en';
    const n = ctx.pad3(o.number);
    const t = (o.pickup && o.pickup.time) || '';
    if (kind === 'accepted') {
      return en ? `Hi ${o.customer.name}! Ichiban Sushi here — we have received your order #${n} and are preparing it${t ? ` for ${t}` : ''}.`
        : `Hej ${o.customer.name}! Ichiban Sushi här — vi har tagit emot din beställning #${n} och lagar den${t ? ` till kl ${t}` : ''}.`;
    }
    if (o.serviceType === 'dinein') {
      return en ? `Hi ${o.customer.name}! Ichiban Sushi here — your table and order #${n} are ready. Welcome!`
        : `Hej ${o.customer.name}! Ichiban Sushi här — ert bord och beställning #${n} är redo. Välkomna!`;
    }
    return en ? `Hi ${o.customer.name}! Ichiban Sushi here — your order #${n} is ready for pickup at Södra Vägen 91. Welcome!`
      : `Hej ${o.customer.name}! Ichiban Sushi här — din beställning #${n} är klar att hämtas på Södra Vägen 91. Välkommen!`;
  }
  function whatsappLink(o, kind) {
    const to = o && o.customer && msisdn(o.customer.phone);
    return to ? `https://wa.me/${to}?text=${encodeURIComponent(whatsappText(o, kind === 'accepted' ? 'accepted' : 'ready'))}` : null;
  }
  ctx.services.whatsapp = { link: whatsappLink };

  // Automatic "your order is ready" message through the WhatsApp Cloud API. Needs a Meta business account,
  // a registered sender number (WHATSAPP_PHONE_ID), a permanent token (WHATSAPP_TOKEN) and an APPROVED
  // message template whose body has exactly one variable, the order number (WHATSAPP_TEMPLATE_READY; the
  // template must exist in Swedish "sv" and English "en"). Business-initiated WhatsApp messages are only
  // delivered through approved templates. NOT exercised against the live API — treat the first real order
  // as the test and watch the server log.
  const WA = { token: ctx.env.WHATSAPP_TOKEN || '', phoneId: ctx.env.WHATSAPP_PHONE_ID || '', template: ctx.env.WHATSAPP_TEMPLATE_READY || '' };
  const WA_AUTO = Boolean(WA.token && WA.phoneId && WA.template);
  function whatsappSendReady(o) {
    const to = msisdn(o.customer && o.customer.phone);
    if (!to) return;
    const payload = JSON.stringify({
      messaging_product: 'whatsapp', to, type: 'template',
      template: { name: WA.template, language: { code: o.lang === 'en' ? 'en' : 'sv' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: ctx.pad3(o.number) }] }] },
    });
    const req = https.request({ hostname: 'graph.facebook.com', path: `/v20.0/${encodeURIComponent(WA.phoneId)}/messages`, method: 'POST',
      headers: { Authorization: 'Bearer ' + WA.token, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => (res.statusCode < 400 ? console.log(`WHATSAPP ready sent for #${o.number}`) : console.error(`whatsapp ${res.statusCode}: ${d.slice(0, 200)}`)));
    });
    req.on('error', (e) => console.error('whatsapp failed:', e.message));
    req.setTimeout(10000, () => req.destroy(new Error('whatsapp timeout')));
    req.end(payload);
  }
  if (WA_AUTO) ctx.on('order:status', (o) => { if (o.status === 'ready') whatsappSendReady(o); });

  // ---------------------------------------------------------------- customers (accounts + guests from orders)
  function customerList(q) {
    const map = new Map(); // key -> row
    for (const a of accounts) {
      map.set('a:' + a.id, { id: a.id, hasAccount: true, hasPassword: Boolean(a.passHash), name: a.name, phone: a.phone, email: a.email, marketing: !!a.marketing, createdAt: a.createdAt, orders: 0, spent: 0, lastOrder: null });
    }
    const byPhone = new Map(); const byEmail = new Map();
    for (const a of accounts) { if (phoneKey(a.phone)) byPhone.set(phoneKey(a.phone), 'a:' + a.id); if (a.email) byEmail.set(a.email, 'a:' + a.id); }
    // imported contacts: one row each unless the person already has an account; their later orders land on the same row
    const subscribed = new Set(subscribers.filter((x) => !x.unsubscribedAt).map((x) => x.email));
    for (const c of contacts) {
      const pk = phoneKey(c.phone);
      if ((pk && byPhone.has(pk)) || (c.email && byEmail.has(c.email))) continue;
      const key = 'c:' + c.id;
      map.set(key, { id: key, hasAccount: false, imported: true, source: c.source || '', name: c.name, phone: c.phone, email: c.email, marketing: Boolean(c.email && subscribed.has(c.email)), createdAt: c.createdAt, orders: 0, spent: 0, lastOrder: null });
      if (pk) byPhone.set(pk, key);
      if (c.email) byEmail.set(c.email, key);
    }
    for (const o of ctx.orders) {
      if (o.status === 'pending_payment' || !o.customer) continue;
      const pk = phoneKey(o.customer.phone);
      const em = normEmail(o.customer.email);
      let key = (o.accountId && map.has('a:' + o.accountId) && 'a:' + o.accountId) || (pk && byPhone.get(pk)) || (em && byEmail.get(em));
      if (!key) {
        if (!pk) continue; // counter sales without a phone number are not customers
        key = 'g:' + pk;
        if (!map.has(key)) map.set(key, { id: key, hasAccount: false, name: o.customer.name, phone: o.customer.phone, email: o.customer.email || '', marketing: false, createdAt: o.createdAt, orders: 0, spent: 0, lastOrder: null });
        byPhone.set(pk, key);
      }
      const row = map.get(key);
      row.orders++;
      if (o.status !== 'cancelled' && !o.refunded) row.spent += Number(o.total) || 0;
      if (!row.lastOrder || o.createdAt >= row.lastOrder) { row.lastOrder = o.createdAt; if (!row.hasAccount && !row.imported) row.name = o.customer.name; }
      if (!row.hasAccount && !row.email && o.customer.email) row.email = o.customer.email;
    }
    let list = [...map.values()];
    if (q) list = list.filter((c) => (c.name || '').toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q) || digits(c.phone).includes(digits(q) || '\u0000'));
    return list.sort((a, b) => String(b.lastOrder || b.createdAt).localeCompare(String(a.lastOrder || a.createdAt)));
  }

  // Bring in customers from another system. Rows are { name, email, phone, subscribed }; a row needs an email or a
  // phone number. Someone already in the list (same email, or same mobile number) is completed, not duplicated.
  // Only rows marked as newsletter subscribers in the old system are put on our newsletter list.
  function importContacts(rows, source) {
    const out = { added: 0, updated: 0, skipped: 0 };
    const src = sanitizeStr(source, 20) || 'import';
    for (const r of (Array.isArray(rows) ? rows : []).slice(0, 500)) {
      if (!r || typeof r !== 'object') { out.skipped++; continue; }
      const name = sanitizeStr(r.name, 80);
      const email = emailOk(normEmail(r.email)) ? normEmail(r.email) : '';
      const phone = digits(r.phone).length >= 7 ? cleanPhone(r.phone) : '';
      if (!email && !phone) { out.skipped++; continue; }
      const pk = phoneKey(phone);
      const old = contacts.find((c) => (email && c.email === email) || (pk && phoneKey(c.phone) === pk));
      if (old) {
        let changed = false;
        if (!old.name && name) { old.name = name; changed = true; }
        if (!old.email && email) { old.email = email; changed = true; }
        if (!old.phone && phone) { old.phone = phone; changed = true; }
        if (changed) out.updated++; else out.skipped++;
      } else {
        contacts.push({ id: crypto.randomUUID(), name, email, phone, source: src, createdAt: nowIso() });
        out.added++;
      }
      if (r.subscribed === true && email) subscribe(email, name, 'sv', 'admin');
    }
    saveContacts();
    return { ...out, total: contacts.length };
  }

  const csvCell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  function unsubscribePage(state, token) {
    const en = false;
    const inner = state === 'done'
      ? '<h1>Prenumerationen är avslutad</h1><p>Du får inga fler nyhetsmejl från oss. <span lang="en">You have been unsubscribed.</span></p><p><a href="/">Till startsidan</a></p>'
      : state === 'confirm'
        ? `<h1>Avsluta prenumerationen?</h1><p>Vill du sluta få nyhetsmejl från Ichiban Sushi? <span lang="en">Stop receiving news emails from Ichiban Sushi?</span></p>
           <form method="post" action="/unsubscribe"><input type="hidden" name="t" value="${esc(token)}"><button type="submit">Ja, avsluta · Unsubscribe</button></form>`
        : '<h1>Länken gäller inte längre</h1><p>Vi hittade ingen prenumeration för den här länken. <span lang="en">This unsubscribe link is not valid.</span></p><p><a href="/">Till startsidan</a></p>';
    return `<!doctype html><html lang="${en ? 'en' : 'sv'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Nyhetsbrev — Ichiban Sushi</title>
<style>body{margin:0;background:#141110;color:#f3ede3;font-family:system-ui,sans-serif;line-height:1.55;display:grid;place-items:center;min-height:100vh;padding:1.5rem}main{max-width:30rem;text-align:center}h1{font-size:1.5rem}a{color:#e5c4ac}span[lang]{display:block;color:#948a7b;margin-top:.4rem}button{margin-top:1rem;padding:.85rem 1.6rem;border:0;border-radius:999px;background:#8a0018;color:#fff;font:inherit;font-weight:700;cursor:pointer}</style></head><body><main>${inner}</main></body></html>`;
  }
  function sendHtml(res, code, html) { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(html); return true; }

  // ---------------------------------------------------------------- routes
  async function route(req, res, url, p) {
    const M = req.method;

    // ---------- sign in with Google / Facebook
    if (p === '/api/account/providers' && M === 'GET') {
      // email = sign in with a one-time code sent to the address; password = our own older log-in form, shown only when nothing else is on
      return ok(res, { google: oauthOn('google'), facebook: oauthOn('facebook'), apple: APPLE.audiences.length > 0, email: emailLogin(), password: !socialLogin() && !emailLogin() });
    }

    // ---------- sign in with email: a one-time code, no password. The address is the account.
    if (p === '/api/account/email/start' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      if (isReview(normEmail(b.email))) return ok(res, { ok: true }); // the reviewer already has the code: no email
      if (!emailLogin()) return bad(res, MAIL_OFF, 503);
      const email = normEmail(b.email);
      if (!emailOk(email)) return bad(res, 'Ange en giltig e-postadress.');
      const prev = loginCodes.get(email);
      if (prev && Date.now() - prev.sentAt < CODE_RESEND_MS) return ok(res, { ok: true }); // one code per half minute per address
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      loginCodes.set(email, { mac: ctx.hmac(`code.${email}.${code}`), exp: Date.now() + CODE_MINUTES * 60000, tries: 0, sentAt: Date.now() });
      const en = b.lang === 'en';
      const sent = await ctx.sendMail({ to: email, subject: en ? `${code} is your Ichiban Sushi code` : `${code} är din kod hos Ichiban Sushi`,
        html: layout(en
          ? `<p>Your code to sign in:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:10px 0">${code}</p><p>It works once and for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email: nobody can sign in without the code.</p>`
          : `<p>Din kod för att logga in:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:10px 0">${code}</p><p>Den gäller en gång och i ${CODE_MINUTES} minuter. Har du inte bett om den kan du bortse från mejlet: ingen kan logga in utan koden.</p>`) });
      if (!sent) { loginCodes.delete(email); return bad(res, 'Mejlet kunde inte skickas — försök igen om en stund.', 502); }
      return ok(res, { ok: true });
    }
    if (p === '/api/account/email/verify' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      const email = normEmail(b.email);
      const code = String(b.code || '').replace(/\D/g, '');
      const rec = loginCodes.get(email);
      const WRONG = 'Koden stämmer inte eller har gått ut — be om en ny.';
      if (isReview(email)) {
        // a fixed code can be guessed from many addresses at once: after 10 wrong tries it stops working for an hour
        if (REVIEW.lockedUntil > Date.now()) return bad(res, WRONG, 401);
        if (!timingEqual(code, REVIEW.code)) {
          if (++REVIEW.misses >= 10) { REVIEW.misses = 0; REVIEW.lockedUntil = Date.now() + 3600000; }
          return bad(res, WRONG, 401);
        }
        REVIEW.misses = 0;
      } else {
        if (!rec || rec.exp < Date.now()) { loginCodes.delete(email); return bad(res, WRONG, 401); }
        if (++rec.tries > CODE_TRIES) { loginCodes.delete(email); return bad(res, WRONG, 401); } // too many guesses: that code is dead
        if (code.length !== 6 || !timingEqual(rec.mac, ctx.hmac(`code.${email}.${code}`))) return bad(res, WRONG, 401);
        loginCodes.delete(email); // works once
      }
      let a = accounts.find((x) => x.email === email);
      if (a) {
        // the mailbox is now proven: an older password that was set without proof ends here, as with Google/Facebook
        if (!a.emailVerified) { a.passHash = ''; a.sv = (a.sv || 0) + 1; }
        a.emailVerified = true;
      } else {
        const guess = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim();
        a = { id: crypto.randomUUID(), email, name: sanitizeStr(guess.replace(/\b\p{L}/gu, (c) => c.toUpperCase()), 80) || 'Gäst', phone: '', passHash: '', createdAt: nowIso(), marketing: false, sv: 0,
          emailVerified: true, lang: b.lang === 'en' ? 'en' : 'sv' };
        accounts.push(a);
      }
      saveAccounts();
      const cookie = sessionCookie(a);
      res.setHeader('Set-Cookie', cookie);
      return ok(res, { ...mePayload(a), ...(ctx.isAppClient && ctx.isAppClient(req) ? { session: cookie.split(';')[0] } : {}) }); // the app keeps the session itself
    }
    // ---------- the phone app: swap a sign-in ticket for the session; Sign in with Apple
    if (p === '/api/account/app-ticket' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      const t = appTickets.get(String(b.ticket || ''));
      appTickets.delete(String(b.ticket || '')); // works once
      const a = t && t.exp > Date.now() ? accounts.find((x) => x.id === t.id) : null;
      if (!a) return bad(res, 'Inloggningen gick ut — försök igen.', 401);
      const cookie = sessionCookie(a);
      return ok(res, { ...mePayload(a), session: cookie.split(';')[0] });
    }
    if (p === '/api/account/apple/nonce' && M === 'GET') return ok(res, { nonce: appleNonce() });
    if (p === '/api/account/apple' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      let claims;
      try { claims = await verifyAppleToken(b.identityToken); } catch (e) { console.error('Apple sign-in refused:', e.message); return bad(res, 'Inloggningen med Apple gick inte igenom — försök igen.', 401); }
      if (!claims.nonce || claims.nonce !== String(b.nonce || '') || !appleNonceOk(claims.nonce)) return bad(res, 'Inloggningen med Apple gick inte igenom — försök igen.', 401);
      // Apple gives the name only the very first time, and only to the app: it comes in the request, not the token
      const name = sanitizeStr([b.givenName, b.familyName].filter(Boolean).join(' '), 80);
      const a = oauthAccount('apple', { sub: claims.sub, email: claims.email, verified: claims.email_verified === true || claims.email_verified === 'true', name });
      if (b.lang === 'en' && !a.lang) a.lang = 'en';
      const cookie = sessionCookie(a);
      return ok(res, { ...mePayload(a), session: cookie.split(';')[0] });
    }

    const mOauth = p.match(/^\/api\/account\/oauth\/(google|facebook)(\/callback)?$/);
    if (mOauth && M === 'GET') {
      const name = mOauth[1]; const P = OAUTH[name];
      if (!oauthOn(name)) return bad(res, 'not found', 404);
      if (!mOauth[2]) { // step 1: send the customer to the provider
        const next = OAUTH_NEXT[url.searchParams.get('next')] ? url.searchParams.get('next') : 'konto';
        const state = crypto.randomBytes(18).toString('hex');
        const q = new URLSearchParams({ client_id: P.id, redirect_uri: redirectUri(name), response_type: 'code', scope: P.scope, state });
        return redirect(res, P.auth + (P.auth.includes('?') ? '&' : '?') + q.toString(), oauthCookie(`${name}.${state}.${next}.${ctx.hmac(`oauth.${name}.${state}.${next}`)}`, 600));
      }
      // step 2: the provider sends the customer back with a one-time code
      const [cName, cState, cNext, cMac] = String(ctx.parseCookies(req).oauth || '').split('.');
      const fail = (why) => redirect(res, (cNext === 'app' ? 'ichibansushi://auth' : '/konto') + '?login=' + why, oauthCookie('', 0));
      const stateOk = cName === name && cState && cMac && OAUTH_NEXT[cNext] && timingEqual(cMac, ctx.hmac(`oauth.${name}.${cState}.${cNext}`))
        && timingEqual(String(url.searchParams.get('state') || ''), cState);
      if (!stateOk) return fail('failed');
      const code = url.searchParams.get('code');
      if (!code) return fail('cancelled'); // the customer pressed cancel at the provider
      try {
        const tok = await oauthFetch('POST', P.token, { form: { code, client_id: P.id, client_secret: P.secret, redirect_uri: redirectUri(name), grant_type: 'authorization_code' } });
        if (!tok.access_token) throw new Error('oauth: no access token');
        const a = oauthAccount(name, P.read(await oauthFetch('GET', P.profile, { bearer: tok.access_token })));
        if (cNext === 'app') { // to the app: a ticket, never the session itself in an address
          const ticket = crypto.randomBytes(24).toString('hex');
          appTickets.set(ticket, { id: a.id, exp: Date.now() + APP_TICKET_MS });
          return redirect(res, `${OAUTH_NEXT.app}?ticket=${ticket}`, oauthCookie('', 0));
        }
        return redirect(res, OAUTH_NEXT[cNext], [oauthCookie('', 0), sessionCookie(a)]);
      } catch (e) {
        console.error(`${name} sign-in failed:`, e.message);
        return fail('failed');
      }
    }

    // ---------- accounts
    if (p === '/api/account/register' && M === 'POST') {
      if (limited(req, res)) return true;
      if (socialLogin()) return bad(res, 'Logga in med Google eller Facebook.', 403); // no passwords of our own once a provider is on
      const b = await body(req, res); if (!b) return true;
      const email = normEmail(b.email);
      const name = sanitizeStr(b.name, 80);
      const phone = cleanPhone(b.phone);
      if (name.length < 2) return bad(res, 'Ange ditt namn.');
      if (!emailOk(email)) return bad(res, 'Ange en giltig e-postadress.');
      if (!passwordOk(b.password)) return bad(res, 'Lösenordet måste vara minst 8 tecken.');
      if (phone && digits(phone).length < 7) return bad(res, 'Ange ett giltigt telefonnummer.');
      if (accounts.some((a) => a.email === email)) return bad(res, GENERIC_REGISTER);
      const a = { id: crypto.randomUUID(), email, name, phone, passHash: hashPassword(b.password), createdAt: nowIso(), marketing: !!b.marketing, sv: 0, emailVerified: false,
        lang: b.lang === 'en' ? 'en' : 'sv' };
      if (ctx.mailer.configured) {
        a.verifyToken = crypto.randomBytes(24).toString('hex');
        const en = a.lang === 'en';
        ctx.sendMail({ to: email, subject: en ? 'Confirm your email — Ichiban Sushi' : 'Bekräfta din e-post — Ichiban Sushi',
          html: layout(en
            ? `<p>Welcome, ${esc(name)}!</p><p><a href="${BASE_URL}/konto?verify=${a.verifyToken}" style="color:#8a0018">Confirm your email address</a> to see earlier orders placed with it in your account.</p>`
            : `<p>Välkommen, ${esc(name)}!</p><p><a href="${BASE_URL}/konto?verify=${a.verifyToken}" style="color:#8a0018">Bekräfta din e-postadress</a> så visas även tidigare beställningar med samma adress i ditt konto.</p>`) });
      }
      accounts.push(a);
      saveAccounts();
      if (a.marketing) subscribe(email, name, a.lang, 'account');
      res.setHeader('Set-Cookie', sessionCookie(a));
      return ok(res, mePayload(a), 201);
    }
    if (p === '/api/account/login' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      const a = accounts.find((x) => x.email === normEmail(b.email));
      const pw = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
      const good = checkPassword(pw, a ? a.passHash : DUMMY_HASH) && Boolean(a);
      if (!good) return bad(res, GENERIC_LOGIN, 401);
      res.setHeader('Set-Cookie', sessionCookie(a));
      return ok(res, mePayload(a));
    }
    if (p === '/api/account/logout' && M === 'POST') {
      res.setHeader('Set-Cookie', clearCookie);
      return ok(res);
    }
    if (p === '/api/account/me' && M === 'GET') {
      const a = fromRequest(req);
      if (!a) return bad(res, 'Inte inloggad.', 401);
      return ok(res, mePayload(a));
    }
    if (p === '/api/account/update' && M === 'POST') {
      const a = fromRequest(req);
      if (!a) return bad(res, 'Inte inloggad.', 401);
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      if ('name' in b) { const name = sanitizeStr(b.name, 80); if (name.length < 2) return bad(res, 'Ange ditt namn.'); a.name = name; }
      if ('phone' in b) { const phone = cleanPhone(b.phone); if (digits(phone).length < 7 || digits(phone).length > 15) return bad(res, 'Ange ett giltigt telefonnummer.'); a.phone = phone; } // required: we need to reach the customer
      if (b.newPassword) {
        if (!a.passHash) return bad(res, 'Kontot har inget lösenord — du loggar in med Google eller Facebook.');
        if (!checkPassword(typeof b.currentPassword === 'string' ? b.currentPassword.slice(0, 200) : '', a.passHash)) return bad(res, 'Nuvarande lösenord stämmer inte.', 403);
        if (!passwordOk(b.newPassword)) return bad(res, 'Lösenordet måste vara minst 8 tecken.');
        a.passHash = hashPassword(b.newPassword);
        a.sv = (a.sv || 0) + 1; // other devices are signed out
        res.setHeader('Set-Cookie', sessionCookie(a));
      }
      if ('marketing' in b) {
        a.marketing = !!b.marketing;
        if (a.marketing) subscribe(a.email, a.name, a.lang, 'account'); else unsubscribeEmail(a.email);
      }
      saveAccounts();
      return ok(res, mePayload(a));
    }
    if (p === '/api/account/delete' && M === 'POST') {
      const a = fromRequest(req);
      if (!a) return bad(res, 'Inte inloggad.', 401);
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      // with a password: confirm with it; signed in through Google/Facebook: the page asks "are you sure" and says so
      if (a.passHash ? !checkPassword(typeof b.password === 'string' ? b.password.slice(0, 200) : '', a.passHash) : b.confirm !== true) return bad(res, a.passHash ? 'Lösenordet stämmer inte.' : 'Bekräfta att kontot ska raderas.', 403);
      accounts = accounts.filter((x) => x.id !== a.id);
      saveAccounts();
      // the subscriber record goes entirely; orders stay (bookkeeping) but lose the link to the account
      const before = subscribers.length;
      subscribers = subscribers.filter((s) => s.email !== a.email);
      if (subscribers.length !== before) saveSubscribers();
      let touched = false;
      for (const o of ctx.orders) if (o.accountId === a.id) { delete o.accountId; touched = true; }
      if (touched) ctx.saveOrders();
      res.setHeader('Set-Cookie', clearCookie);
      return ok(res);
    }
    if (p === '/api/account/forgot' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      const a = accounts.find((x) => x.email === normEmail(b.email));
      if (a) {
        a.resetToken = crypto.randomBytes(24).toString('hex');
        a.resetExpires = Date.now() + 3600000;
        saveAccounts();
        const en = a.lang === 'en';
        ctx.sendMail({ to: a.email, subject: en ? 'Reset your password — Ichiban Sushi' : 'Återställ ditt lösenord — Ichiban Sushi',
          html: layout(en
            ? `<p>Hi ${esc(a.name)},</p><p><a href="${BASE_URL}/konto?reset=${a.resetToken}" style="color:#8a0018">Choose a new password</a>. The link works for one hour. If you did not ask for this you can ignore this email.</p>`
            : `<p>Hej ${esc(a.name)},</p><p><a href="${BASE_URL}/konto?reset=${a.resetToken}" style="color:#8a0018">Välj ett nytt lösenord</a>. Länken gäller i en timme. Om du inte bad om detta kan du bortse från mejlet.</p>`) });
      }
      return ok(res, { ok: true, mail: ctx.mailer.configured }); // same answer whether or not the address has an account
    }
    if (p === '/api/account/reset' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      const token = sanitizeStr(b.token, 80);
      const a = token.length >= 32 ? accounts.find((x) => x.resetToken && timingEqual(x.resetToken, token)) : null;
      if (!a || !a.resetExpires || a.resetExpires < Date.now()) return bad(res, 'Länken gäller inte längre — be om en ny.');
      if (!passwordOk(b.password)) return bad(res, 'Lösenordet måste vara minst 8 tecken.');
      a.passHash = hashPassword(b.password);
      a.sv = (a.sv || 0) + 1;
      a.emailVerified = true; // the link only ever went to this mailbox
      delete a.resetToken; delete a.resetExpires; delete a.tempPassword;
      saveAccounts();
      res.setHeader('Set-Cookie', sessionCookie(a));
      return ok(res, mePayload(a));
    }
    if (p === '/api/account/verify' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      const token = sanitizeStr(b.token, 80);
      const a = token.length >= 32 ? accounts.find((x) => x.verifyToken && timingEqual(x.verifyToken, token)) : null;
      if (!a) return bad(res, 'Länken gäller inte längre.');
      a.emailVerified = true; delete a.verifyToken;
      saveAccounts();
      return ok(res);
    }

    // ---------- contact form
    if (p === '/api/contact' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      if (b.website) return ok(res, { ok: true }, 201); // honeypot: a field people never see; bots fill it
      const name = sanitizeStr(b.name, 80);
      const email = normEmail(b.email);
      const phone = cleanPhone(b.phone);
      const subject = sanitizeStr(b.subject, 120);
      const message = text(b.message, 3000);
      if (name.length < 2) return bad(res, 'Ange ditt namn.');
      if (!emailOk(email)) return bad(res, 'Ange en giltig e-postadress.');
      if (message.length < 5) return bad(res, 'Skriv ett meddelande.');
      const m = { id: crypto.randomUUID(), createdAt: nowIso(), status: 'new', lang: b.lang === 'en' ? 'en' : 'sv', name, email, phone, subject, message };
      messages.push(m);
      saveMessages();
      if (ctx.mailer.configured && ctx.notifyEmail()) {
        ctx.sendMail({ to: ctx.notifyEmail(), replyTo: `${name.replace(/[<>"]/g, '')} <${email}>`, subject: `Meddelande från hemsidan — ${subject || name}`,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;color:#222">
            <h2 style="margin:0 0 6px">Nytt meddelande från kontaktformuläret</h2>
            <p style="margin:0 0 12px;color:#666">${esc(name)} · <a href="mailto:${esc(email)}">${esc(email)}</a>${phone ? ' · ' + esc(phone) : ''}</p>
            ${subject ? `<p style="font-weight:bold">${esc(subject)}</p>` : ''}
            <p style="white-space:pre-wrap;font-size:15px">${esc(message)}</p>
            <p style="color:#888;font-size:13px">Svara på det här mejlet för att svara kunden.</p></div>` });
      }
      ctx.broadcast('message', { id: m.id });
      return ok(res, { ok: true }, 201);
    }

    // ---------- newsletter
    if (p === '/api/newsletter/subscribe' && M === 'POST') {
      if (limited(req, res)) return true;
      const b = await body(req, res); if (!b) return true;
      if (b.website) return ok(res, { ok: true }, 201);
      if (!emailOk(normEmail(b.email))) return bad(res, 'Ange en giltig e-postadress.');
      subscribe(b.email, b.name, b.lang, 'footer');
      return ok(res, { ok: true }, 201);
    }
    // The emailed link opens a confirmation page; only the button (POST) unsubscribes — mail scanners that
    // pre-open links must not unsubscribe people.
    if (p === '/unsubscribe' && M === 'GET') {
      const token = sanitizeStr(url.searchParams.get('t'), 80);
      const s = token.length >= 20 ? subscribers.find((x) => timingEqual(x.token, token)) : null;
      if (!s) return sendHtml(res, 404, unsubscribePage('unknown'));
      return sendHtml(res, 200, unsubscribePage(s.unsubscribedAt ? 'done' : 'confirm', token));
    }
    if (p === '/unsubscribe' && M === 'POST') {
      let token = '';
      try { token = sanitizeStr(new URLSearchParams(await ctx.readBody(req, 2048)).get('t'), 80); } catch { /* too large */ }
      const s = token.length >= 20 ? subscribers.find((x) => timingEqual(x.token, token)) : null;
      if (!s) return sendHtml(res, 404, unsubscribePage('unknown'));
      if (!s.unsubscribedAt) { s.unsubscribedAt = nowIso(); saveSubscribers(); }
      const a = accounts.find((x) => x.email === s.email);
      if (a && a.marketing) { a.marketing = false; saveAccounts(); }
      return sendHtml(res, 200, unsubscribePage('done'));
    }

    // ---------- admin
    if (!p.startsWith('/api/admin/')) return false;
    const mine = p === '/api/admin/customers' || p.startsWith('/api/admin/customers/') || p === '/api/admin/messages' || p.startsWith('/api/admin/messages/')
      || p === '/api/admin/subscribers' || p.startsWith('/api/admin/subscribers/')
      || p === '/api/admin/campaigns' || p.startsWith('/api/admin/campaigns/') || p === '/api/admin/whatsapp-link';
    if (!mine) return false;
    if (!isAdmin(req)) return bad(res, 'unauthorized', 401);

    if (p === '/api/admin/customers' && M === 'GET') {
      const q = sanitizeStr(url.searchParams.get('q'), 60).toLowerCase();
      const list = customerList(q);
      return ok(res, { total: list.length, customers: list.slice(0, 300) });
    }
    if (p === '/api/admin/customers/import' && M === 'POST') {
      const b = await body(req, res); if (!b) return true;
      return ok(res, importContacts(b.rows, b.source));
    }
    if (p === '/api/admin/customers/export.csv' && M === 'GET') {
      const rows = [['Namn', 'Telefon', 'E-post', 'Typ', 'Nyhetsbrev', 'Ordrar', 'Köpt för (kr)', 'Senaste order', 'Kund sedan']]
        .concat(customerList('').map((c) => [c.name, c.phone, c.email, c.hasAccount ? 'Konto' : c.imported ? 'Importerad' : 'Gäst', c.marketing ? 'Ja' : 'Nej', c.orders, c.spent, (c.lastOrder || '').slice(0, 10), (c.createdAt || '').slice(0, 10)]));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="kunder.csv"', 'Cache-Control': 'no-store' });
      res.end('\ufeff' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n');
      return true;
    }
    const mContact = p.match(/^\/api\/admin\/customers\/contact\/([a-f0-9-]+)$/);
    if (mContact && M === 'DELETE') { // erase an imported contact (their newsletter record goes with it)
      const c = contacts.find((x) => x.id === mContact[1]);
      if (!c) return bad(res, 'not found', 404);
      contacts = contacts.filter((x) => x !== c); saveContacts();
      if (c.email && !accounts.some((a) => a.email === c.email)) { const n = subscribers.length; subscribers = subscribers.filter((x) => x.email !== c.email); if (subscribers.length !== n) saveSubscribers(); }
      return ok(res);
    }
    const mReset = p.match(/^\/api\/admin\/customers\/([a-f0-9-]+)\/reset-password$/);
    if (mReset && M === 'POST') {
      const a = accounts.find((x) => x.id === mReset[1]);
      if (!a) return bad(res, 'Kunden har inget konto.', 404);
      const temp = crypto.randomBytes(9).toString('base64').replace(/[+/=]/g, 'x').slice(0, 10);
      a.passHash = hashPassword(temp);
      a.sv = (a.sv || 0) + 1;
      delete a.resetToken; delete a.resetExpires;
      saveAccounts();
      return ok(res, { ok: true, email: a.email, tempPassword: temp }); // shown once to staff, never stored in clear
    }

    if (p === '/api/admin/messages' && M === 'GET') {
      const list = messages.slice().reverse();
      return ok(res, { unread: messages.filter((m) => m.status === 'new').length, messages: list.slice(0, 300) });
    }
    const mMsg = p.match(/^\/api\/admin\/messages\/([a-f0-9-]+)$/);
    if (mMsg && M === 'POST') {
      const b = await body(req, res); if (!b) return true;
      const m = messages.find((x) => x.id === mMsg[1]);
      if (!m || !['new', 'read', 'archived'].includes(b.status)) return bad(res, 'bad request');
      m.status = b.status;
      saveMessages();
      return ok(res);
    }
    if (mMsg && M === 'DELETE') {
      const before = messages.length;
      messages = messages.filter((x) => x.id !== mMsg[1]);
      if (messages.length === before) return bad(res, 'not found', 404);
      saveMessages();
      return ok(res);
    }

    if (p === '/api/admin/subscribers' && M === 'GET') {
      return ok(res, { active: activeSubscribers().length, total: subscribers.length, subscribers: subscribers.slice().reverse().map(publicSubscriber) });
    }
    if (p === '/api/admin/subscribers' && M === 'POST') {
      const b = await body(req, res); if (!b) return true;
      if (!emailOk(normEmail(b.email))) return bad(res, 'Ange en giltig e-postadress.');
      const s = subscribe(b.email, b.name, b.lang, 'admin');
      return ok(res, { subscriber: publicSubscriber(s) }, 201);
    }
    const mSub = p.match(/^\/api\/admin\/subscribers\/([a-f0-9-]+)$/);
    if (mSub && M === 'DELETE') {
      const s = subscribers.find((x) => x.id === mSub[1]);
      if (!s) return bad(res, 'not found', 404);
      subscribers = subscribers.filter((x) => x !== s);
      saveSubscribers();
      const a = accounts.find((x) => x.email === s.email);
      if (a && a.marketing) { a.marketing = false; saveAccounts(); }
      return ok(res);
    }
    if (p === '/api/admin/subscribers/export.csv' && M === 'GET') {
      const rows = [['email', 'name', 'language', 'source', 'subscribed', 'unsubscribed']]
        .concat(subscribers.map((s) => [s.email, s.name, s.lang, s.source, s.createdAt, s.unsubscribedAt || '']));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="subscribers.csv"', 'Cache-Control': 'no-store' });
      res.end('﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n');
      return true;
    }

    if (p === '/api/admin/campaigns' && M === 'GET') {
      return ok(res, { mailConfigured: ctx.mailer.configured, sending, subscribers: activeSubscribers().length,
        campaigns: campaigns.slice().reverse().slice(0, 50).map((c) => ({ id: c.id, subject: c.subject, createdAt: c.createdAt, sentAt: c.sentAt || null, status: c.status, recipients: c.recipients, sent: c.sent, failed: c.failed })) });
    }
    if (p === '/api/admin/campaigns/preview' && M === 'POST') {
      const b = await body(req, res); if (!b) return true;
      return ok(res, { html: campaignHtml(sanitizeStr(b.subject, 150) || '…', b.body, null, letterOk(b.letter)) });
    }
    if ((p === '/api/admin/campaigns/test' || p === '/api/admin/campaigns/send') && M === 'POST') {
      const b = await body(req, res); if (!b) return true;
      const subject = sanitizeStr(b.subject, 150);
      const plain = text(b.body, 8000);
      if (subject.length < 3) return bad(res, 'Skriv en ämnesrad.');
      if (plain.length < 10) return bad(res, 'Skriv ett meddelande.');
      if (!ctx.mailer.configured) return bad(res, MAIL_OFF);
      if (p.endsWith('/test')) {
        const to = normEmail(b.to) || ctx.notifyEmail();
        if (!emailOk(normEmail(to))) return bad(res, 'Ange en e-postadress att testa till.');
        const sent = await ctx.sendMail({ to, subject: '[TEST] ' + subject, html: campaignHtml(subject, plain, null, letterOk(b.letter)) });
        return sent ? ok(res, { ok: true, to }) : bad(res, 'Mejlet kunde inte skickas: ' + (ctx.sendMail.lastError || 'okänt fel'), 502);
      }
      if (sending) return bad(res, 'Ett utskick pågår redan — vänta tills det är klart.', 409);
      const n = activeSubscribers().length;
      if (!n) return bad(res, 'Det finns inga prenumeranter ännu.');
      const c = { id: crypto.randomUUID(), subject, body: plain, ...(letterOk(b.letter) ? { letter: letterOk(b.letter) } : {}), html: campaignHtml(subject, plain, null, letterOk(b.letter)), createdAt: nowIso(), sentAt: null, status: 'sending', recipients: n, sent: 0, failed: 0 };
      campaigns.push(c);
      saveCampaigns();
      runCampaign(c, plain).catch((e) => { console.error('campaign failed:', e.message); c.status = 'failed'; saveCampaigns(); });
      return ok(res, { ok: true, id: c.id, recipients: n }, 202);
    }

    if (p === '/api/admin/whatsapp-link' && M === 'GET') {
      const o = ctx.orders.find((x) => x.id === url.searchParams.get('orderId'));
      if (!o) return bad(res, 'not found', 404);
      const kind = url.searchParams.get('kind') === 'accepted' ? 'accepted' : 'ready';
      const link = whatsappLink(o, kind);
      if (!link) return bad(res, 'Kunden har inget giltigt mobilnummer.');
      return ok(res, { link, text: whatsappText(o, kind), auto: WA_AUTO });
    }

    return bad(res, 'not found', 404);
  }

  return { route };
};
