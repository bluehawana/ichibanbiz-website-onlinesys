// /kiosk — self-service ordering on a screen in the restaurant.
// start (take away | eat here) -> menu + cart -> how to pay -> QR code on the guest's phone, or the counter -> waiting number
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad3 = (n) => String(n).padStart(3, '0');
  const imgSrc = (img) => (String(img).startsWith('/') ? img : '/assets/img/menu/s/' + img); // s/ = the small copy (480 px) for lists

  const T = {
    sv: { 'start.h': 'Välkommen! Hur vill du ha maten?', take: 'Ta med', 'take.sub': 'Vi packar maten åt dig', eat: 'Äta här', 'eat.sub': 'Vi serverar i restaurangen',
      restart: 'Börja om', cart: 'Din beställning', total: 'Att betala', pay: 'Betala', empty: 'Tryck på en rätt för att lägga till den.', vat: 'varav moms {r} % {v} kr',
      'pay.h': 'Hur vill du betala?', 'pay.phone': '📱 Kort, Apple Pay eller Google Pay', 'pay.swish': 'Swish', 'pay.counter': 'Betala i kassan', back: 'Tillbaka', name: 'Ditt namn (valfritt)',
      'qr.h': 'Skanna och betala', 'qr.p': 'Öppna kameran på din mobil, rikta den mot koden och betala med kort, Apple Pay eller Google Pay.', cancel: 'Avbryt', left: 'Koden gäller i {t}',
      'sw.h': 'Swisha {a} kr till {p}', 'sw.p': 'Öppna Swish på din mobil och tryck på Skanna. Belopp, mottagare och ordernummer är redan ifyllda.', swished: 'Jag har betalat', 'done.swish': 'Tack!', 'done.p.swish': 'Det här är ditt nummer. Ha din Swish-bekräftelse redo om personalen ber om den.',
      'done.paid': 'Tack — betalningen är klar!', 'done.counter': 'Tack! Betala i kassan', 'done.p.paid': 'Det här är ditt nummer. Vi ropar upp det när maten är klar.',
      'done.p.counter': 'Säg ditt nummer i kassan och betala där. Maten lagas när du har betalat.', print: '🖨 Skriv ut nummerlapp', 'done.new': 'Ny beställning', sold: 'Slut',
      'idle.h': 'Är du kvar?', 'idle.stay': 'Ja, fortsätt', 'idle.c': 'Beställningen rensas om {s} s', 'off.h': 'Skärmen är inte startad', 'off.p': 'Logga in i personalens översikt och välj Självbetjäning → Starta på den här skärmen.',
      'paused.h': 'Vi tar inte emot beställningar just nu', 'nopay.h': 'Självbetjäningen har inget betalsätt påslaget', err: 'Något gick fel — försök igen eller fråga personalen.', timeout: 'Tiden gick ut. Beställningen är avbruten.',
      mode: { pickup: 'Ta med', dinein: 'Äta här' }, slip: { take: 'TA MED', eat: 'ÄTA HÄR', paid: 'BETALD', swish: 'SWISH — VISA BEKRÄFTELSEN', unpaid: 'BETALAS I KASSAN', total: 'Summa' } },
    en: { 'start.h': 'Welcome! How would you like your food?', take: 'Take away', 'take.sub': 'We pack it for you', eat: 'Eat here', 'eat.sub': 'We serve you in the restaurant',
      restart: 'Start over', cart: 'Your order', total: 'To pay', pay: 'Pay', empty: 'Tap a dish to add it.', vat: 'incl. VAT {r} % {v} kr',
      'pay.h': 'How would you like to pay?', 'pay.phone': '📱 Card, Apple Pay or Google Pay', 'pay.swish': 'Swish', 'pay.counter': 'Pay at the counter', back: 'Back', name: 'Your name (optional)',
      'qr.h': 'Scan and pay', 'qr.p': 'Open the camera on your phone, point it at the code and pay by card, Apple Pay or Google Pay.', cancel: 'Cancel', left: 'The code is valid for {t}',
      'sw.h': 'Swish {a} kr to {p}', 'sw.p': 'Open Swish on your phone and tap Scan. The amount, the receiver and the order number are already filled in.', swished: 'I have paid', 'done.swish': 'Thank you!', 'done.p.swish': 'This is your number. Keep your Swish confirmation ready in case the staff ask for it.',
      'done.paid': 'Thank you — payment received!', 'done.counter': 'Thank you! Pay at the counter', 'done.p.paid': 'This is your number. We call it when your food is ready.',
      'done.p.counter': 'Say your number at the counter and pay there. Your food is made once you have paid.', print: '🖨 Print number slip', 'done.new': 'New order', sold: 'Sold out',
      'idle.h': 'Still there?', 'idle.stay': 'Yes, continue', 'idle.c': 'The order is cleared in {s} s', 'off.h': 'This screen has not been started', 'off.p': 'Log in to the staff dashboard and choose Self-service → Start on this screen.',
      'paused.h': 'We are not taking orders right now', 'nopay.h': 'Self-service has no payment method switched on', err: 'Something went wrong — try again or ask the staff.', timeout: 'Time ran out. The order was cancelled.',
      mode: { pickup: 'Take away', dinein: 'Eat here' }, slip: { take: 'TAKE AWAY', eat: 'EAT HERE', paid: 'PAID', swish: 'SWISH — SHOW YOUR CONFIRMATION', unpaid: 'PAY AT THE COUNTER', total: 'Total' } },
  };
  let lang = 'sv';
  const t = (k, vars) => String(T[lang][k] != null ? T[lang][k] : T.sv[k] != null ? T.sv[k] : k).replace(/\{(\w+)\}/g, (_, v) => (vars && vars[v] != null ? vars[v] : ''));
  const lf = (o, f) => (lang === 'en' && o[f + '_en']) || o[f] || '';

  const VAT = { pickup: 6, dinein: 12 };
  const PAY_SECONDS = 5 * 60, IDLE_SECONDS = 90, IDLE_GRACE = 20, DONE_SECONDS = 25;
  let conf = null, menu = [], ITEM = {}, mode = 'pickup', cat = null, cart = [], order = null, poll = null, tick = null, doneTimer = null;

  const api = async (path, body) => {
    const r = await fetch(path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || t('err')); e.status = r.status; throw e; }
    return d;
  };
  function show(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id)); }
  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('[data-lang]').forEach((b) => { b.textContent = lang === 'sv' ? 'English' : 'Svenska'; });
    $('name').placeholder = t('name');
    $('mode').textContent = T[lang].mode[mode];
    if ($('s-menu').classList.contains('on')) { renderCats(); renderGrid(); renderCart(); }
  }
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => { lang = lang === 'sv' ? 'en' : 'sv'; applyTexts(); }));

  // ---------- start
  function notice(h, p) { $('halves').hidden = true; $('notice').hidden = false; $('notice-h').textContent = h; $('notice-p').textContent = p || ''; }
  async function boot() {
    applyTexts();
    try { conf = await api('/api/kiosk/config'); } catch (e) { conf = null; notice(t('off.h'), t('off.p')); return; }
    if (conf.paused) return notice(t('paused.h'), conf.pauseMessage);
    if (!conf.payOnPhone && !conf.paySwish && !conf.payAtCounter) return notice(t('nopay.h'));
    $('halves').hidden = false; $('notice').hidden = true;
    const m = await api('/api/menu');
    menu = m.categories.filter((c) => c.items.length); ITEM = {};
    menu.forEach((c) => c.items.forEach((it) => { ITEM[it.id] = it; }));
    cart = cart.filter((l) => ITEM[l.id] && !ITEM[l.id].soldOut);
  }
  function reset() {
    stopWaiting(); clearTimeout(doneTimer);
    cart = []; order = null; cat = null; $('name').value = ''; $('pay-err').textContent = '';
    $('opt').classList.remove('on'); $('idle').classList.remove('on');
    show('s-start'); boot();
  }
  document.querySelectorAll('.half').forEach((b) => b.addEventListener('click', () => {
    if (!conf) return;
    mode = b.dataset.mode; cat = menu[0] ? menu[0].id : null;
    $('mode').textContent = T[lang].mode[mode];
    renderCats(); renderGrid(); renderCart(); show('s-menu');
  }));
  $('restart').addEventListener('click', reset);

  // ---------- menu
  const qtyOf = (id) => cart.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0);
  function renderCats() {
    $('cats').innerHTML = menu.map((c) => `<button data-cat="${esc(c.id)}" class="${c.id === cat ? 'on' : ''}">${esc(lf(c, 'name'))}</button>`).join('');
  }
  $('cats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat; renderCats(); renderGrid(); $('grid').scrollTop = 0; });
  function renderGrid() {
    const c = menu.find((x) => x.id === cat); if (!c) { $('grid').innerHTML = ''; return; }
    $('grid').innerHTML = c.items.map((it) => {
      const q = qtyOf(it.id);
      return `<button class="dish ${it.soldOut ? 'out' : ''}" data-id="${esc(it.id)}" ${it.soldOut ? 'disabled' : ''}>
        ${it.img ? `<img src="${esc(imgSrc(it.img))}" alt="" loading="lazy">` : '<span class="noimg">一番</span>'}
        ${it.soldOut ? `<span class="outb">${t('sold')}</span>` : q ? `<span class="q">${q}</span>` : ''}
        <span class="b"><span class="n">${esc(lf(it, 'name'))}</span>${lf(it, 'desc') ? `<span class="d">${esc(lf(it, 'desc'))}</span>` : ''}
        <span class="p">${it.was ? `<s>${it.was} kr</s>` : ''}${it.price} kr</span></span></button>`;
    }).join('');
  }
  function add(id, option) {
    const l = cart.find((x) => x.id === id && (x.option || null) === (option || null));
    if (l) l.qty = Math.min(20, l.qty + 1); else cart.push({ id, qty: 1, option: option || null });
    renderGrid(); renderCart();
  }
  $('grid').addEventListener('click', (e) => {
    const b = e.target.closest('.dish'); if (!b || b.disabled) return;
    const it = ITEM[b.dataset.id]; if (!it) return;
    if (it.options && it.options.choices && it.options.choices.length) { // e.g. which filling: ask first
      $('opt-h').textContent = lf(it, 'name') + ' — ' + lf(it.options, 'label');
      $('opt-list').innerHTML = it.options.choices.map((c, i) => `<button class="big light" data-opt="${i}">${esc(c)}</button>`).join('');
      $('opt-list').onclick = (ev) => { const o = ev.target.closest('[data-opt]'); if (!o) return; $('opt').classList.remove('on'); add(it.id, it.options.choices[Number(o.dataset.opt)]); };
      $('opt').classList.add('on');
      return;
    }
    add(it.id);
  });
  $('opt-x').addEventListener('click', () => $('opt').classList.remove('on'));

  const total = () => cart.reduce((s, l) => s + (ITEM[l.id] ? ITEM[l.id].price * l.qty : 0), 0);
  const vatOf = (sum) => Math.round(sum - sum / (1 + VAT[mode] / 100));
  function renderCart() {
    $('lines').innerHTML = cart.length ? cart.map((l, i) => {
      const it = ITEM[l.id];
      return `<div class="line"><span><span class="nm">${esc(lf(it, 'name'))}</span>${l.option ? `<br><span class="opt">${esc(l.option)}</span>` : ''}</span><span class="sum">${it.price * l.qty} kr</span>
        <span class="step"><button data-dec="${i}" aria-label="−">−</button><b>${l.qty}</b><button data-inc="${i}" aria-label="+">+</button></span><span></span></div>`;
    }).join('') : `<p class="empty">${t('empty')}</p>`;
    const sum = total();
    $('total').textContent = sum + ' kr';
    $('vat').textContent = sum ? t('vat', { r: VAT[mode], v: vatOf(sum) }) : '';
    $('to-pay').disabled = !sum;
  }
  $('lines').addEventListener('click', (e) => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    if (inc) cart[Number(inc.dataset.inc)].qty = Math.min(20, cart[Number(inc.dataset.inc)].qty + 1);
    else if (dec) { const l = cart[Number(dec.dataset.dec)]; l.qty--; if (l.qty <= 0) cart.splice(Number(dec.dataset.dec), 1); }
    else return;
    renderGrid(); renderCart();
  });

  // ---------- pay
  $('to-pay').addEventListener('click', () => {
    $('pay-amount').textContent = total() + ' kr';
    $('pay-phone').hidden = !conf.payOnPhone; $('pay-swish').hidden = !conf.paySwish; $('pay-counter').hidden = !conf.payAtCounter;
    $('pay-err').textContent = '';
    show('s-pay');
  });
  $('pay-back').addEventListener('click', () => show('s-menu'));
  async function place(pay) {
    $('pay-err').textContent = '';
    [$('pay-phone'), $('pay-swish'), $('pay-counter')].forEach((b) => { b.disabled = true; });
    try {
      order = await api('/api/kiosk/orders', { serviceType: mode, items: cart, name: $('name').value, pay, lang });
      order.pay = pay; order.lines = cart.map((l) => ({ name: lf(ITEM[l.id], 'name'), option: l.option, qty: l.qty, sum: ITEM[l.id].price * l.qty }));
      if (pay === 'phone') waitForPayment(); else if (pay === 'swish') waitForSwish(); else done('counter');
    } catch (e) {
      $('pay-err').textContent = e.message;
      if (e.status === 400) { await boot(); renderGrid(); renderCart(); } // a dish may have sold out meanwhile
    } finally { [$('pay-phone'), $('pay-swish'), $('pay-counter')].forEach((b) => { b.disabled = false; }); }
  }
  $('pay-phone').addEventListener('click', () => place('phone'));
  $('pay-swish').addEventListener('click', () => place('swish'));
  $('pay-counter').addEventListener('click', () => place('counter'));

  // ---------- QR: wait for the payment made on the guest's phone
  function stopWaiting() { clearInterval(poll); clearInterval(tick); poll = tick = null; }
  function countdown() {
    let left = PAY_SECONDS;
    const paint = () => { $('qr-count').textContent = t('left', { t: Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') }); };
    paint();
    tick = setInterval(() => { left--; paint(); if (left <= 0) cancelOrder(true); }, 1000);
  }
  // Swish: a code with the receiver, the exact amount and the order number filled in. Swish does not report such a
  // payment to us, so the guest confirms on the screen and the staff check it in their Swish app.
  function waitForSwish() {
    $('qr-h').textContent = t('sw.h', { a: order.total, p: order.payee }); $('qr-p').textContent = t('sw.p');
    $('qr').innerHTML = window.QR.svg(order.swishUrl, { size: 420, margin: 3 });
    $('qr-amount').textContent = order.total + ' kr';
    $('qr-swished').hidden = false;
    show('s-qr'); countdown();
  }
  $('qr-swished').addEventListener('click', async () => {
    if (!order) return;
    $('qr-swished').disabled = true;
    try { await api(`/api/kiosk/orders/${order.id}/swished`, { token: order.token }); stopWaiting(); done('swish'); }
    catch (e) { $('qr-count').textContent = e.message; }
    $('qr-swished').disabled = false;
  });
  function waitForPayment() {
    $('qr-h').textContent = t('qr.h'); $('qr-p').textContent = t('qr.p'); $('qr-swished').hidden = true;
    $('qr').innerHTML = window.QR.svg(order.payUrl, { size: 420, margin: 3 });
    $('qr-amount').textContent = order.total + ' kr';
    show('s-qr'); countdown();
    poll = setInterval(async () => {
      if (!order) return;
      try {
        const s = await api(`/api/orders/${order.id}?token=${order.token}`);
        if (s.paid) { stopWaiting(); done('paid'); }
        else if (s.status === 'cancelled') { stopWaiting(); reset(); }
      } catch (e) { /* network hiccup: keep waiting */ }
    }, 2500);
  }
  async function cancelOrder(timedOut) {
    stopWaiting();
    const o = order; if (!o) return reset();
    try {
      const r = await api(`/api/kiosk/orders/${o.id}/cancel`, { token: o.token });
      if (r.paid) return done('paid'); // paid in the last second
    } catch (e) { /* the server cancels unpaid orders by itself later */ }
    if (timedOut) { show('s-pay'); $('pay-amount').textContent = total() + ' kr'; $('pay-err').textContent = t('timeout'); order = null; } else { order = null; show('s-menu'); }
  }
  $('qr-cancel').addEventListener('click', () => cancelOrder(false));

  // ---------- done
  function done(how) { // 'paid' (on the phone) | 'swish' (guest says so) | 'counter'
    const paid = how === 'paid';
    $('done-h').textContent = t('done.' + how);
    $('done-num').textContent = pad3(order.number);
    $('done-p').textContent = t('done.p.' + how);
    const S = T[lang].slip, when = new Date().toLocaleString(lang === 'en' ? 'en-GB' : 'sv-SE', { dateStyle: 'short', timeStyle: 'short' });
    $('slip').innerHTML = `<div>Ichiban Sushi</div><div>${mode === 'dinein' ? S.eat : S.take}</div><div class="n">${pad3(order.number)}</div><div>${esc(when)}</div>
      <table>${order.lines.map((l) => `<tr><td>${l.qty} × ${esc(l.name)}${l.option ? ' (' + esc(l.option) + ')' : ''}</td><td>${l.sum} kr</td></tr>`).join('')}
      <tr class="t"><td>${S.total}</td><td>${order.total} kr</td></tr></table><div style="margin-top:3mm;font-weight:700">${paid ? S.paid : how === 'swish' ? S.swish : S.unpaid}</div>`;
    cart = [];
    show('s-done');
    clearTimeout(doneTimer); doneTimer = setTimeout(reset, DONE_SECONDS * 1000);
  }
  $('print').addEventListener('click', () => { clearTimeout(doneTimer); window.print(); doneTimer = setTimeout(reset, DONE_SECONDS * 1000); });
  $('done-new').addEventListener('click', reset);

  // ---------- nobody there: clear the screen for the next guest
  let idleAt = Date.now(), idleTick = null;
  const touch = () => { idleAt = Date.now(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, touch, { passive: true }));
  setInterval(() => {
    const busy = $('s-menu').classList.contains('on') || $('s-pay').classList.contains('on');
    if (!busy || $('idle').classList.contains('on')) return;
    if (Date.now() - idleAt < IDLE_SECONDS * 1000) return;
    let s = IDLE_GRACE; $('idle-c').textContent = t('idle.c', { s }); $('idle').classList.add('on');
    idleTick = setInterval(() => { s--; $('idle-c').textContent = t('idle.c', { s }); if (s <= 0) { clearInterval(idleTick); reset(); } }, 1000);
  }, 1000);
  $('idle-stay').addEventListener('click', () => { clearInterval(idleTick); $('idle').classList.remove('on'); touch(); });
  $('idle-go').addEventListener('click', () => { clearInterval(idleTick); reset(); });
  // the start screen refreshes itself now and then: menu changes, sold-out dishes, a pause
  setInterval(() => { if ($('s-start').classList.contains('on')) boot(); }, 60000);

  boot();
})();
