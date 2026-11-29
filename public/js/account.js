// /konto — customer account: log in, sign up, password reset, profile, order history, reorder.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isEn = () => window.I18N && window.I18N.lang === 'en';

  // Page texts. Swedish is what the HTML ships with; these are the English counterparts plus the
  // strings the script itself produces.
  const T = {
    sv: {
      kicker: 'Mitt konto', h1: 'Ditt konto hos Ichiban', lead: 'Spara dina uppgifter, se tidigare beställningar och beställ favoriterna igen med ett tryck.',
      'tab.login': 'Logga in', 'tab.register': 'Skapa konto', email: 'E-post', password: 'Lösenord', 'password.new': 'Lösenord (minst 8 tecken)',
      name: 'Namn', phone: 'Mobilnummer', 'btn.login': 'Logga in', 'btn.register': 'Skapa konto', 'forgot.link': 'Glömt lösenordet?',
      marketing: 'Ja tack, skicka nyheter och erbjudanden via e-post. Du kan avsluta när du vill.',
      'register.note': 'Vi sparar bara det som behövs för dina beställningar. Läs mer i vår <a href="/integritet">integritetspolicy</a>.',
      'forgot.intro': 'Skriv din e-postadress så skickar vi en länk där du väljer ett nytt lösenord.', 'btn.forgot': 'Skicka länk', 'back.login': 'Tillbaka till inloggning',
      'reset.intro': 'Välj ett nytt lösenord för ditt konto.', 'btn.reset': 'Spara nytt lösenord',
      'points.h': 'Dina poäng', 'points.unit': 'poäng', 'points.note': 'Du samlar poäng på dina beställningar och kan använda dem i kassan.',
      'orders.h': 'Dina beställningar', 'profile.h': 'Dina uppgifter', 'btn.save': 'Spara', 'pw.h': 'Byt lösenord', 'pw.current': 'Nuvarande lösenord', 'btn.pw': 'Byt lösenord',
      'btn.logout': 'Logga ut', 'del.h': 'Radera kontot',
      'del.note': 'Kontot och dina sparade uppgifter tas bort direkt. Kvitton för genomförda köp sparas så länge bokföringslagen kräver.',
      'del.pass': 'Bekräfta med ditt lösenord', 'btn.delete': 'Radera mitt konto',
      hello: 'Hej {name}!', 'orders.none': 'Du har inga beställningar ännu. <a href="/bestall">Beställ något gott</a> — de dyker upp här.',
      'orders.guest': 'Beställningar du gör när du är inloggad visas här.',
      reorder: 'Beställ igen', view: 'Visa', pickup: 'Avhämtning', dinein: 'Ät här',
      'st.pending_payment': 'Väntar på betalning', 'st.new': 'Mottagen', 'st.accepted': 'Tillagas', 'st.ready': 'Klar', 'st.done': 'Uthämtad', 'st.cancelled': 'Avbruten', 'st.refunded': 'Återbetald',
      saved: 'Sparat.', 'pw.saved': 'Lösenordet är bytt.', 'forgot.sent': 'Om adressen har ett konto hos oss har vi skickat en länk dit. Den gäller i en timme.',
      'forgot.nomail': 'Vi kan inte skicka mejl just nu. Ring oss på 031-83 17 86 så hjälper vi dig att återställa lösenordet.',
      'verify.ok': 'Tack — din e-postadress är bekräftad.', 'verify.bad': 'Bekräftelselänken gäller inte längre.',
      'del.confirm': 'Radera kontot för gott? Det går inte att ångra.', err: 'Något gick fel — försök igen.', 'err.pw': 'Lösenordet måste vara minst 8 tecken.',
      'social.google': 'Fortsätt med Google', 'social.facebook': 'Fortsätt med Facebook',
      'social.note': 'Inget lösenord att komma ihåg. Telefonnummer fyller du i när du beställer.',
      'complete.h': 'Nästan klart!', 'complete.p': 'Lägg till ditt mobilnummer så att vi kan nå dig om din beställning eller bokning. Det fylls i automatiskt nästa gång du beställer.', 'complete.btn': 'Spara och fortsätt', 'err.phone': 'Ange ditt mobilnummer.',
      'mail.or': 'eller med e-post', 'mail.send': 'Skicka inloggningskod', 'mail.code': 'Kod (6 siffror)', 'mail.login': 'Logga in', 'mail.again': 'Skicka en ny kod', 'mail.other': 'Annan adress',
      'mail.sent': 'Vi har skickat en kod till {e}. Den gäller i 10 minuter — titta även i skräpposten.', 'mail.resent': 'En ny kod är på väg.',
      'login.failed': 'Inloggningen gick inte igenom — försök igen.', 'login.cancelled': 'Inloggningen avbröts.',
    },
    en: {
      kicker: 'My account', h1: 'Your Ichiban account', lead: 'Save your details, see earlier orders and reorder your favourites in one tap.',
      'tab.login': 'Log in', 'tab.register': 'Create account', email: 'Email', password: 'Password', 'password.new': 'Password (at least 8 characters)',
      name: 'Name', phone: 'Mobile number', 'btn.login': 'Log in', 'btn.register': 'Create account', 'forgot.link': 'Forgot your password?',
      marketing: 'Yes please, send me news and offers by email. You can unsubscribe at any time.',
      'register.note': 'We only store what is needed for your orders. Read more in our <a href="/integritet">privacy policy</a>.',
      'forgot.intro': 'Enter your email address and we will send a link where you choose a new password.', 'btn.forgot': 'Send link', 'back.login': 'Back to log in',
      'reset.intro': 'Choose a new password for your account.', 'btn.reset': 'Save new password',
      'points.h': 'Your points', 'points.unit': 'points', 'points.note': 'You collect points on your orders and can use them at checkout.',
      'orders.h': 'Your orders', 'profile.h': 'Your details', 'btn.save': 'Save', 'pw.h': 'Change password', 'pw.current': 'Current password', 'btn.pw': 'Change password',
      'btn.logout': 'Log out', 'del.h': 'Delete account',
      'del.note': 'The account and your saved details are removed immediately. Receipts for completed purchases are kept for as long as bookkeeping law requires.',
      'del.pass': 'Confirm with your password', 'btn.delete': 'Delete my account',
      hello: 'Hi {name}!', 'orders.none': 'You have no orders yet. <a href="/bestall">Order something tasty</a> — it will show up here.',
      'orders.guest': 'Orders you place while logged in are shown here.',
      reorder: 'Order again', view: 'View', pickup: 'Pickup', dinein: 'Eat here',
      'st.pending_payment': 'Awaiting payment', 'st.new': 'Received', 'st.accepted': 'Being prepared', 'st.ready': 'Ready', 'st.done': 'Picked up', 'st.cancelled': 'Cancelled', 'st.refunded': 'Refunded',
      saved: 'Saved.', 'pw.saved': 'Your password has been changed.', 'forgot.sent': 'If the address has an account with us, we have sent a link there. It works for one hour.',
      'forgot.nomail': 'We cannot send email right now. Call us on 031-83 17 86 and we will help you reset the password.',
      'verify.ok': 'Thank you — your email address is confirmed.', 'verify.bad': 'The confirmation link is no longer valid.',
      'del.confirm': 'Delete the account for good? This cannot be undone.', err: 'Something went wrong — please try again.', 'err.pw': 'The password must be at least 8 characters.',
      'social.google': 'Continue with Google', 'social.facebook': 'Continue with Facebook',
      'social.note': 'No password to remember. You enter your phone number when you order.',
      'complete.h': 'Almost done!', 'complete.p': 'Add your mobile number so we can reach you about your order or booking. It is filled in for you next time you order.', 'complete.btn': 'Save and continue', 'err.phone': 'Please enter your mobile number.',
      'mail.or': 'or with email', 'mail.send': 'Send sign-in code', 'mail.code': 'Code (6 digits)', 'mail.login': 'Sign in', 'mail.again': 'Send a new code', 'mail.other': 'Another address',
      'mail.sent': 'We have sent a code to {e}. It is valid for 10 minutes — check your spam folder too.', 'mail.resent': 'A new code is on its way.',
      'login.failed': 'The sign-in did not go through — please try again.', 'login.cancelled': 'The sign-in was cancelled.',
    },
  };
  // the server answers in Swedish; show the English wording when the page is in English
  const SERVER_EN = {
    'Fel e-post eller lösenord.': 'Wrong email or password.',
    'Det gick inte att skapa kontot — kontrollera uppgifterna. Har du redan ett konto? Logga in eller återställ lösenordet.': 'The account could not be created — please check your details. Already have an account? Log in or reset the password.',
    'Ange ditt namn.': 'Please enter your name.', 'Ange en giltig e-postadress.': 'Please enter a valid email address.',
    'Lösenordet måste vara minst 8 tecken.': 'The password must be at least 8 characters.', 'Ange ett giltigt telefonnummer.': 'Please enter a valid phone number.',
    'Nuvarande lösenord stämmer inte.': 'The current password is not correct.', 'Lösenordet stämmer inte.': 'The password is not correct.',
    'Länken gäller inte längre — be om en ny.': 'The link is no longer valid — please request a new one.',
    'Koden stämmer inte eller har gått ut — be om en ny.': 'The code is wrong or has expired — please request a new one.', 'Mejlet kunde inte skickas — försök igen om en stund.': 'The email could not be sent — please try again in a moment.', 'För många försök — vänta en stund.': 'Too many attempts — please wait a moment.',
  };
  const t = (k, vars) => String((T[isEn() ? 'en' : 'sv'][k]) || T.sv[k] || k).replace(/\{(\w+)\}/g, (_, v) => (vars && vars[v] != null ? vars[v] : ''));
  const srv = (msg) => (isEn() && SERVER_EN[msg]) || msg || t('err');

  let me = null;           // { account, orders, points }
  let mode = 'login';      // login | register | forgot | reset
  const params = new URLSearchParams(location.search);
  const resetToken = params.get('reset') || '';
  const verifyToken = params.get('verify') || '';
  if (resetToken) mode = 'reset';

  function applyTexts() {
    document.querySelectorAll('[data-t]').forEach((el) => { el.innerHTML = t(el.dataset.t); });
    if (me) { $('lead').textContent = t('hello', { name: me.account.name }); renderOrders(); }
  }
  function show(el, text, on = true) { el.textContent = text || ''; el.classList.toggle('show', Boolean(on && text)); }
  function clearMsgs() { document.querySelectorAll('.form-error, .form-ok').forEach((e) => e.classList.remove('show')); }

  async function call(path, body) {
    const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(srv(data.error)); e.status = res.status; throw e; }
    return data;
  }

  // ---------- signed out
  function setMode(m) {
    mode = m; clearMsgs();
    ['login', 'register', 'forgot', 'reset'].forEach((x) => { $('f-' + x).hidden = x !== m; });
    $('auth-tabs').hidden = m === 'reset';
    document.querySelectorAll('#auth-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.mode === (m === 'forgot' ? 'login' : m)));
  }
  document.querySelectorAll('#auth-tabs button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('to-forgot').addEventListener('click', () => { $('g-email').value = $('l-email').value; setMode('forgot'); });
  $('back-login').addEventListener('click', () => setMode('login'));

  function guard(form, errEl, fn) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); clearMsgs();
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try { await fn(); } catch (err) { show(errEl, err.message); } finally { btn.disabled = false; }
    });
  }
  guard($('f-login'), $('auth-err'), async () => {
    me = await call('/api/account/login', { email: $('l-email').value, password: $('l-pass').value });
    $('l-pass').value = ''; render();
  });
  guard($('f-register'), $('auth-err'), async () => {
    if ($('r-pass').value.length < 8) throw new Error(t('err.pw'));
    me = await call('/api/account/register', { name: $('r-name').value, email: $('r-email').value, phone: $('r-phone').value, password: $('r-pass').value,
      marketing: $('r-marketing').checked, lang: isEn() ? 'en' : 'sv' });
    $('r-pass').value = ''; render();
  });
  guard($('f-forgot'), $('auth-err'), async () => {
    const r = await call('/api/account/forgot', { email: $('g-email').value });
    show($('auth-ok'), r.mail ? t('forgot.sent') : t('forgot.nomail'));
  });
  guard($('f-reset'), $('auth-err'), async () => {
    if ($('n-pass').value.length < 8) throw new Error(t('err.pw'));
    me = await call('/api/account/reset', { token: resetToken, password: $('n-pass').value });
    history.replaceState(null, '', location.pathname);
    render();
  });

  // ---------- sign in with a one-time code by email
  let codeEmail = '';
  // back to the order page after signing in from there, once the mobile number is in place
  const afterLogin = () => { if (params.get('next') === 'bestall' && me && me.account.phone) { location.href = '/bestall'; return; } render(); };
  async function sendCode() { await call('/api/account/email/start', { email: codeEmail, lang: isEn() ? 'en' : 'sv' }); }
  guard($('f-mail'), $('social-err'), async () => {
    codeEmail = $('m-email').value.trim();
    await sendCode();
    $('f-mail').hidden = true; $('f-code').hidden = false; $('mail-or').hidden = true;
    $('code-sent').textContent = t('mail.sent', { e: codeEmail });
    $('m-code').value = ''; $('m-code').focus();
  });
  guard($('f-code'), $('social-err'), async () => {
    me = await call('/api/account/email/verify', { email: codeEmail, code: $('m-code').value, lang: isEn() ? 'en' : 'sv' });
    $('m-code').value = ''; $('f-code').hidden = true; $('f-mail').hidden = false; $('mail-or').hidden = false;
    afterLogin();
  });
  $('m-code').addEventListener('input', () => { if ($('m-code').value.replace(/\D/g, '').length === 6) $('f-code').requestSubmit(); }); // the sixth digit signs in
  $('code-again').addEventListener('click', async () => { clearMsgs(); try { await sendCode(); $('code-sent').textContent = t('mail.resent'); } catch (e) { show($('social-err'), e.message); } });
  $('code-back').addEventListener('click', () => { clearMsgs(); $('f-code').hidden = true; $('f-mail').hidden = false; $('mail-or').hidden = false; $('m-email').focus(); });

  // ---------- signed in
  function statusOf(o) { return o.refunded ? 'refunded' : o.status; }
  function renderOrders() {
    const box = $('orders');
    if (!me.orders.length) { box.innerHTML = `<p class="muted">${t('orders.none')}</p>`; return; }
    box.innerHTML = me.orders.map((o, i) => {
      const st = statusOf(o);
      const live = ['new', 'accepted', 'ready', 'pending_payment'].includes(st);
      const when = new Date(o.createdAt).toLocaleDateString(isEn() ? 'en-GB' : 'sv-SE', { day: 'numeric', month: 'short', year: 'numeric' });
      const lines = o.lines.map((l) => `${l.qty} × ${esc(isEn() && l.name_en ? l.name_en : l.name)}${l.option ? ' (' + esc(l.option) + ')' : ''}`).join(', ');
      return `<div class="ord">
        <div class="top"><span><span class="num">#${String(o.number).padStart(3, '0')}</span> · <span class="muted">${esc(when)} · ${o.serviceType === 'dinein' ? t('dinein') : t('pickup')}</span></span>
          <span><b>${Number(o.total)} kr</b> <span class="st ${live ? 'live' : ''}">${t('st.' + st)}</span></span></div>
        <p class="lines">${lines}</p>
        <div class="act"><button type="button" class="btn btn-primary" data-reorder="${i}">${t('reorder')}</button>
          <a class="btn btn-ghost" href="/order?id=${encodeURIComponent(o.id)}&token=${encodeURIComponent(o.token)}">${t('view')}</a></div>
      </div>`;
    }).join('');
  }
  $('orders').addEventListener('click', (e) => {
    const b = e.target.closest('[data-reorder]'); if (!b) return;
    const o = me.orders[Number(b.dataset.reorder)]; if (!o) return;
    // the ordering page reads this cart; dishes that have left the menu are dropped there
    const cart = o.lines.map((l) => ({ id: l.id, qty: l.qty, option: l.option || null }));
    try { localStorage.setItem('ichiban-cart', JSON.stringify(cart)); } catch (er) {}
    location.href = '/bestall';
  });

  guard($('f-complete'), $('c-err'), async () => {
    if ($('c-phone').value.replace(/\D/g, '').length < 7) throw new Error(t('err.phone'));
    me = await call('/api/account/update', { name: $('c-name').value, phone: $('c-phone').value, marketing: $('c-marketing').checked });
    if (!me.account.phone) throw new Error(t('err.phone'));
    $('c-phone').value = '';
    afterLogin();
  });
  guard($('f-profile'), $('p-err'), async () => {
    me = await call('/api/account/update', { name: $('p-name').value, phone: $('p-phone').value, marketing: $('p-marketing').checked });
    render(); show($('p-ok'), t('saved'));
  });
  guard($('f-pass'), $('w-err'), async () => {
    if ($('w-new').value.length < 8) throw new Error(t('err.pw'));
    me = await call('/api/account/update', { currentPassword: $('w-cur').value, newPassword: $('w-new').value });
    $('w-cur').value = ''; $('w-new').value = '';
    show($('w-ok'), t('pw.saved'));
  });
  guard($('f-delete'), $('d-err'), async () => {
    if (!window.confirm(t('del.confirm'))) return;
    await call('/api/account/delete', me.account.hasPassword ? { password: $('d-pass').value } : { confirm: true });
    me = null; $('d-pass').value = ''; render();
  });
  $('logout').addEventListener('click', async () => { try { await call('/api/account/logout', {}); } catch (er) {} me = null; render(); });

  function render() {
    $('auth').hidden = Boolean(me);
    $('account').hidden = !me;
    if (!me) { $('lead').textContent = t('lead'); setMode(mode === 'reset' && !resetToken ? 'login' : mode); return; }
    // signed in through Google/Facebook: there is no password to change or to confirm with
    $('pw-panel').hidden = !me.account.hasPassword; $('d-pass-field').hidden = !me.account.hasPassword; $('d-pass').required = !!me.account.hasPassword;
    const a = me.account;
    $('lead').textContent = t('hello', { name: a.name });
    // no mobile number yet (first sign-in with email, Google or Facebook): ask for it before showing the account
    const incomplete = !a.phone;
    $('complete-panel').hidden = !incomplete; $('account-main').hidden = incomplete; $('delete-panel').hidden = incomplete;
    if (incomplete) { $('c-name').value = a.name || ''; $('c-marketing').checked = !!a.marketing; if (!$('c-phone').value) setTimeout(() => $('c-phone').focus(), 50); }
    $('p-name').value = a.name || ''; $('p-email').value = a.email || ''; $('p-phone').value = a.phone || ''; $('p-marketing').checked = !!a.marketing;
    $('points-panel').hidden = me.points == null;
    if (me.points != null) $('points-n').textContent = typeof me.points === 'object' ? (me.points.points != null ? me.points.points : 0) : me.points;
    renderOrders();
  }

  // ---------- boot
  if (window.I18N) window.I18N.onChange(applyTexts);
  applyTexts();
  (async () => {
    if (verifyToken) {
      const note = $('verified-note');
      let good = true;
      try { await call('/api/account/verify', { token: verifyToken }); } catch (er) { good = false; }
      history.replaceState(null, '', location.pathname);
      note.textContent = t(good ? 'verify.ok' : 'verify.bad'); note.hidden = false;
    }
    // Google / Facebook buttons replace our own log-in form as soon as one of them is switched on
    try {
      const pr = await call('/api/account/providers');
      $('s-google').hidden = !pr.google; $('s-facebook').hidden = !pr.facebook;
      $('mail-login').hidden = !pr.email; $('mail-or').hidden = !(pr.google || pr.facebook);
      $('social').hidden = !(pr.google || pr.facebook || pr.email);
      $('pw-auth').hidden = !pr.password && !resetToken;
    } catch (er) { /* keep the form */ }
    const loginResult = params.get('login');
    if (loginResult === 'failed' || loginResult === 'cancelled') { history.replaceState(null, '', location.pathname); show($('social-err'), t('login.' + loginResult)); }
    try { me = resetToken ? null : await call('/api/account/me'); } catch (er) { me = null; }
    render();
  })();
})();
