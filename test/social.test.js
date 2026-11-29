'use strict';
// Sign in with Google / Facebook, against a stand-in provider: the customer never gets a password of ours.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const PORT = 4700 + Math.floor(Math.random() * 50);
const IDP_PORT = PORT + 400; // 5100–5149: clear of every other test file's ports (they run in parallel)
const B = `http://localhost:${PORT}`;
const IDP = `http://localhost:${IDP_PORT}`;
const TEST_PIN = String(1000 + crypto.randomInt(9000));
const OLD_PW = 'gammalt-losenord-1';
let server, tmpData, adminCookie;

// ---- stand-in identity provider: a code maps to a profile; the token endpoint checks what a real one checks
const profiles = new Map(); // code -> profile JSON
// a stand-in for Apple's signing key: Apple's public keys are served by the stand-in provider below
const APPLE_KEY = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const APPLE_JWK = { ...APPLE_KEY.publicKey.export({ format: 'jwk' }), kid: 'test-kid', alg: 'RS256', use: 'sig' };
function appleToken(claims, { key = APPLE_KEY.privateKey, kid = 'test-kid' } = {}) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = enc({ alg: 'RS256', kid }) + '.' + enc({ iss: 'https://appleid.apple.com', aud: 'biz.ichiban.app', exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), ...claims });
  return body + '.' + crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url');
}
const seen = { tokenCalls: [] };
const idp = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const u = new URL(req.url, IDP);
    const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method === 'POST' && u.pathname.endsWith('/token')) {
      const f = new URLSearchParams(body); seen.tokenCalls.push(Object.fromEntries(f));
      if (f.get('client_secret') !== 'shh-' + u.pathname.split('/')[1] || !profiles.has(f.get('code')) || f.get('grant_type') !== 'authorization_code') return json(400, { error: 'invalid_grant' });
      return json(200, { access_token: 'at-' + f.get('code'), token_type: 'Bearer' });
    }
    if (req.method === 'GET' && u.pathname === '/apple/keys') return json(200, { keys: [APPLE_JWK] });
    if (req.method === 'GET' && u.pathname.endsWith('/profile')) {
      const code = String(req.headers.authorization || '').replace('Bearer at-', '');
      return profiles.has(code) ? json(200, profiles.get(code)) : json(401, { error: 'bad token' });
    }
    json(404, {});
  });
});

const get = (p, cookie) => fetch(B + p, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });
const post = (p, body, cookie) => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
const cookies = (res) => (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || '']).map((c) => c.split(';')[0]);
const pick = (res, name) => cookies(res).find((c) => c.startsWith(name + '=')) || '';

// the whole round trip a browser makes: start -> (provider) -> callback
async function signIn(provider, profile, opts = {}) {
  const start = await get(`/api/account/oauth/${provider}${opts.next ? '?next=' + opts.next : ''}`);
  assert.equal(start.status, 302);
  const to = new URL(start.headers.get('location'));
  const state = to.searchParams.get('state');
  const code = 'code-' + crypto.randomBytes(6).toString('hex');
  profiles.set(code, profile);
  const back = await get(`/api/account/oauth/${provider}/callback?code=${code}&state=${opts.state || state}`, opts.noCookie ? '' : pick(start, 'oauth'));
  return { start, to, back, session: pick(back, 'acct') };
}

before(async () => {
  tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-social-'));
  // an older password account whose email was never confirmed (it could have been created by anybody)
  const salt = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(tmpData, 'accounts.json'), JSON.stringify([{ id: crypto.randomUUID(), email: 'vera@example.com', name: 'Någon Annan', phone: '',
    passHash: salt + ':' + crypto.scryptSync(OLD_PW, salt, 32).toString('hex'), createdAt: new Date().toISOString(), marketing: false, sv: 0, emailVerified: false, lang: 'sv' }]));
  await new Promise((r) => idp.listen(IDP_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: tmpData, ADMIN_PIN: TEST_PIN, SECRET: crypto.randomBytes(12).toString('hex'), RATE_LIMIT_MAX: '1000', BASE_URL: B,
      STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', RESEND_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NOTIFY_EMAIL: '', SWISH_PAYEE_ALIAS: '',
      GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'shh-google', GOOGLE_AUTH_URL: IDP + '/google/auth', GOOGLE_TOKEN_URL: IDP + '/google/token', GOOGLE_USERINFO_URL: IDP + '/google/profile',
      FACEBOOK_APP_ID: 'fid', FACEBOOK_APP_SECRET: 'shh-facebook', FACEBOOK_AUTH_URL: IDP + '/facebook/auth', FACEBOOK_TOKEN_URL: IDP + '/facebook/token', FACEBOOK_PROFILE_URL: IDP + '/facebook/profile', APPLE_KEYS_URL: IDP + '/apple/keys' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  adminCookie = pick(await post('/api/admin/login', { pin: TEST_PIN }), 'admin') || cookies(await post('/api/admin/login', { pin: TEST_PIN }))[0];
});
after(() => { server.kill(); idp.close(); fs.rmSync(tmpData, { recursive: true, force: true }); });

test('with a provider switched on there is no sign-up form of our own', async () => {
  assert.deepEqual(await (await get('/api/account/providers')).json(), { google: true, facebook: true, apple: true, email: false, password: false });
  const r = await post('/api/account/register', { name: 'Ny Kund', email: 'ny@example.com', password: 'ett-langt-losenord' });
  assert.equal(r.status, 403);
  const page = await (await get('/konto')).text();
  assert.match(page, /id="s-google"/); assert.match(page, /id="s-facebook"/);
});

test('Google: start sends the customer to the provider, the callback signs them in', async () => {
  const { to, back, session, start } = await signIn('google', { sub: 'g-1001', email: 'Anna@Example.com', email_verified: true, name: 'Anna Andersson' });
  assert.equal(to.origin + to.pathname, IDP + '/google/auth');
  assert.equal(to.searchParams.get('client_id'), 'gid');
  assert.equal(to.searchParams.get('redirect_uri'), B + '/api/account/oauth/google/callback');
  assert.equal(to.searchParams.get('response_type'), 'code');
  assert.match(start.headers.get('set-cookie'), /HttpOnly/);
  assert.equal(back.status, 302); assert.equal(back.headers.get('location'), '/konto');
  assert.equal(seen.tokenCalls.at(-1).redirect_uri, B + '/api/account/oauth/google/callback');
  const me = await (await get('/api/account/me', session)).json();
  assert.equal(me.account.email, 'anna@example.com'); assert.equal(me.account.name, 'Anna Andersson');
  assert.equal(me.account.hasPassword, false); assert.deepEqual(me.account.providers, ['google']); assert.equal(me.account.emailVerified, true);
  assert.ok(!JSON.stringify(me).includes('g-1001'), 'the provider id stays on the server');

  // the same person again is the same account; ?next=bestall lands on the order page
  const again = await signIn('google', { sub: 'g-1001', email: 'anna@example.com', email_verified: true, name: 'Anna A' }, { next: 'bestall' });
  assert.equal(again.back.headers.get('location'), '/bestall');
  const me2 = await (await get('/api/account/me', again.session)).json();
  assert.equal(me2.account.id, me.account.id);
});

test('a callback without the matching state, or without our cookie, signs nobody in', async () => {
  const wrong = await signIn('google', { sub: 'g-2', email: 'b@example.com', email_verified: true, name: 'B' }, { state: 'f'.repeat(36) });
  assert.equal(wrong.back.headers.get('location'), '/konto?login=failed'); assert.equal(wrong.session, '');
  const noCookie = await signIn('google', { sub: 'g-3', email: 'c@example.com', email_verified: true, name: 'C' }, { noCookie: true });
  assert.equal(noCookie.back.headers.get('location'), '/konto?login=failed'); assert.equal(noCookie.session, '');
  // the customer pressed cancel at the provider: state is right, there is no code
  const start = await get('/api/account/oauth/facebook');
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const cancelled = await get(`/api/account/oauth/facebook/callback?error=access_denied&state=${state}`, pick(start, 'oauth'));
  assert.equal(cancelled.headers.get('location'), '/konto?login=cancelled');
  // a code the provider does not know
  const start2 = await get('/api/account/oauth/google');
  const state2 = new URL(start2.headers.get('location')).searchParams.get('state');
  const forged = await get(`/api/account/oauth/google/callback?code=made-up&state=${state2}`, pick(start2, 'oauth'));
  assert.equal(forged.headers.get('location'), '/konto?login=failed'); assert.equal(pick(forged, 'acct'), '');
  // ?next= is a fixed list, never an address
  const odd = await get('/api/account/oauth/google?next=https://evil.example');
  assert.ok(!decodeURIComponent(pick(odd, 'oauth')).includes('evil'));
});

test('Facebook without an email still gives an account; it is deleted with a plain confirmation', async () => {
  const { back, session } = await signIn('facebook', { id: 'fb-77', name: 'Fredrik F' });
  assert.equal(back.headers.get('location'), '/konto');
  const me = await (await get('/api/account/me', session)).json();
  assert.equal(me.account.email, ''); assert.equal(me.account.name, 'Fredrik F'); assert.deepEqual(me.account.providers, ['facebook']);
  assert.equal((await post('/api/account/update', { phone: '0701234567' }, session)).status, 200);
  assert.equal((await post('/api/account/update', { currentPassword: '', newPassword: 'nytt-losenord-9' }, session)).status, 400);
  assert.equal((await post('/api/account/delete', {}, session)).status, 403);
  assert.equal((await post('/api/account/delete', { confirm: true }, session)).status, 200);
  assert.equal((await get('/api/account/me', session)).status, 401);
});

test('an unconfirmed password account with the same email is taken over by the proven owner, and its password ends', async () => {
  assert.equal((await post('/api/account/login', { email: 'vera@example.com', password: OLD_PW })).status, 200);
  const { session } = await signIn('google', { sub: 'g-vera', email: 'vera@example.com', email_verified: true, name: 'Vera V' });
  const me = await (await get('/api/account/me', session)).json();
  assert.equal(me.account.email, 'vera@example.com'); assert.equal(me.account.hasPassword, false); assert.equal(me.account.emailVerified, true);
  assert.equal((await post('/api/account/login', { email: 'vera@example.com', password: OLD_PW })).status, 401);
});

test('an email the provider has not confirmed is not used to find an account', async () => {
  const { session } = await signIn('google', { sub: 'g-fake', email: 'anna@example.com', email_verified: false, name: 'Inte Anna' });
  const me = await (await get('/api/account/me', session)).json();
  assert.equal(me.account.email, ''); assert.equal(me.account.name, 'Inte Anna');
});

test('a provider that is not switched on answers 404', async () => {
  assert.equal((await get('/api/account/oauth/twitter')).status, 404);
});

// ---- the phone app
const appPost = (p, body) => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client': 'app' }, body: JSON.stringify(body) });

test('the app: Google comes back to ichibansushi://auth with a one-time ticket, swapped for the session', async () => {
  const { back } = await signIn('google', { sub: 'g-app-1', email: 'appkund@example.com', email_verified: true, name: 'App Kund' }, { next: 'app' });
  assert.equal(back.status, 302);
  const to = new URL(back.headers.get('location'));
  assert.equal(to.protocol + '//' + to.host + to.pathname, 'ichibansushi://auth');
  assert.equal(pick(back, 'acct'), '', 'no session cookie in the browser sheet');
  const ticket = to.searchParams.get('ticket');
  assert.ok(ticket && ticket.length >= 32);
  const r = await appPost('/api/account/app-ticket', { ticket });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.ok(d.session.startsWith('acct='));
  assert.equal(d.account.email, 'appkund@example.com');
  assert.equal((await appPost('/api/account/app-ticket', { ticket })).status, 401, 'a ticket works once');
});

test('the app: a cancelled sign-in comes back to the app, not to the website', async () => {
  const start = await get('/api/account/oauth/facebook?next=app');
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const back = await get(`/api/account/oauth/facebook/callback?state=${state}`, pick(start, 'oauth'));
  assert.equal(back.headers.get('location'), 'ichibansushi://auth?login=cancelled');
});

test('Sign in with Apple: a valid token with our nonce signs in; the same nonce cannot be used twice', async () => {
  const { nonce } = await (await get('/api/account/apple/nonce')).json();
  const identityToken = appleToken({ sub: 'apple-001', email: 'x1@privaterelay.appleid.com', email_verified: 'true', nonce });
  const r = await appPost('/api/account/apple', { identityToken, nonce, givenName: 'Anna', familyName: 'Berg' });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.ok(d.session.startsWith('acct='));
  assert.equal(d.account.name, 'Anna Berg');
  assert.equal((await appPost('/api/account/apple', { identityToken, nonce })).status, 401, 'replay refused');
  // next time Apple sends no name: same account
  const n2 = (await (await get('/api/account/apple/nonce')).json()).nonce;
  const d2 = await (await appPost('/api/account/apple', { identityToken: appleToken({ sub: 'apple-001', nonce: n2 }), nonce: n2 })).json();
  assert.equal(d2.account.name, 'Anna Berg');
});

test('Sign in with Apple refuses a forged, foreign or nonce-less token', async () => {
  const fresh = async () => (await (await get('/api/account/apple/nonce')).json()).nonce;
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  let n = await fresh();
  assert.equal((await appPost('/api/account/apple', { identityToken: appleToken({ sub: 'evil', nonce: n }, { key: other }), nonce: n })).status, 401, 'wrong key');
  n = await fresh();
  assert.equal((await appPost('/api/account/apple', { identityToken: appleToken({ sub: 'evil', nonce: n, aud: 'com.other.app' }), nonce: n })).status, 401, 'other app');
  n = await fresh();
  assert.equal((await appPost('/api/account/apple', { identityToken: appleToken({ sub: 'evil', nonce: n, exp: 1 }), nonce: n })).status, 401, 'expired');
  assert.equal((await appPost('/api/account/apple', { identityToken: appleToken({ sub: 'evil', nonce: 'made-up' }), nonce: 'made-up' })).status, 401, 'nonce not ours');
});
