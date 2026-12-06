// /auto (also /kiosk) — the screen in front of the counter. It has two faces, switched by staff with one button:
// human cashier: tip of the day and the menu to look at; guests order at the counter
// auto cashier:  start (take away | eat here) -> menu + cart -> how to pay -> QR code on the guest's phone, or the counter -> waiting number
// Inside the lunch window the server sends lunch prices, and a lunch dish asks which drink the guest wants with it.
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
      'idle.h': 'Är du kvar?', 'idle.stay': 'Ja, fortsätt', 'idle.c': 'Beställningen rensas om {s} s', 'off.h': 'Skärmen är inte startad', 'off.p': 'Tryck på knappen och skriv din kod (admin eller ägare).',
      'paused.h': 'Vi tar inte emot beställningar just nu', 'nopay.h': 'Självbetjäningen har inget betalsätt påslaget', err: 'Något gick fel — försök igen eller fråga personalen.', timeout: 'Tiden gick ut. Beställningen är avbruten.',
      'pay.reader': '💳 Betala med kort — blippa på kortläsaren', 'rd.h': 'Betala med kort', 'rd.p': 'Följ anvisningarna på skärmen och håll kortet mot kortläsaren.', 'rd.fail': 'Betalningen gick inte igenom. Försök igen eller välj ett annat sätt.',
      'rd.lost': 'Kortet är draget men beställningen kunde inte registreras. Visa det här för personalen.', 'off.start': 'Starta den här skärmen', 'code.start': 'Starta', 'code.setup': 'Kortläsare och Zettle',
      'browse.h': 'Välkommen! Beställ och betala i kassan', 'tip.k': 'Dagens tips', staff: 'Personal', 'code.auto': 'Starta autokassan', 'code.human': 'Byt till personal i kassan', 'code.p': 'Skriv din kod',
      lunch: 'Lunch till {t} — lunchpris, en dryck ingår', 'lunch.p': 'Lunch till {t} — lunchpris, en dryck ingår (läsk +{p} kr)', 'drink.h': 'välj dryck', 'drink.p': 'välj dryck', incl: 'ingår', nodrink: 'Ingen dryck', 'lunch.k': 'Lunchmeny', 'lunch.s': 'gäller till {t} · en dryck ingår', 'lunch.sp': 'gäller till {t} · en dryck ingår (läsk +{p} kr)', 'lunch.tag': 'Lunch · dryck ingår', changed: 'Priserna har ändrats — titta igenom beställningen igen.',
      mode: { pickup: 'Ta med', dinein: 'Äta här' }, slip: { take: 'TA MED', eat: 'ÄTA HÄR', paid: 'BETALD', swish: 'SWISH — VISA BEKRÄFTELSEN', unpaid: 'BETALAS I KASSAN', total: 'Summa', vat: 'Varav moms' } },
    en: { 'start.h': 'Welcome! How would you like your food?', take: 'Take away', 'take.sub': 'We pack it for you', eat: 'Eat here', 'eat.sub': 'We serve you in the restaurant',
      restart: 'Start over', cart: 'Your order', total: 'To pay', pay: 'Pay', empty: 'Tap a dish to add it.', vat: 'incl. VAT {r} % {v} kr',
      'pay.h': 'How would you like to pay?', 'pay.phone': '📱 Card, Apple Pay or Google Pay', 'pay.swish': 'Swish', 'pay.counter': 'Pay at the counter', back: 'Back', name: 'Your name (optional)',
      'qr.h': 'Scan and pay', 'qr.p': 'Open the camera on your phone, point it at the code and pay by card, Apple Pay or Google Pay.', cancel: 'Cancel', left: 'The code is valid for {t}',
      'sw.h': 'Swish {a} kr to {p}', 'sw.p': 'Open Swish on your phone and tap Scan. The amount, the receiver and the order number are already filled in.', swished: 'I have paid', 'done.swish': 'Thank you!', 'done.p.swish': 'This is your number. Keep your Swish confirmation ready in case the staff ask for it.',
      'done.paid': 'Thank you — payment received!', 'done.counter': 'Thank you! Pay at the counter', 'done.p.paid': 'This is your number. We call it when your food is ready.',
      'done.p.counter': 'Say your number at the counter and pay there. Your food is made once you have paid.', print: '🖨 Print number slip', 'done.new': 'New order', sold: 'Sold out',
      'idle.h': 'Still there?', 'idle.stay': 'Yes, continue', 'idle.c': 'The order is cleared in {s} s', 'off.h': 'This screen has not been started', 'off.p': 'Tap the button and enter your code (admin or owner).',
      'paused.h': 'We are not taking orders right now', 'nopay.h': 'Self-service has no payment method switched on', err: 'Something went wrong — try again or ask the staff.', timeout: 'Time ran out. The order was cancelled.',
      'pay.reader': '💳 Pay by card — tap on the card reader', 'rd.h': 'Pay by card', 'rd.p': 'Follow the instructions on the screen and hold your card to the card reader.', 'rd.fail': 'The payment did not go through. Try again or choose another way.',
      'rd.lost': 'Your card was charged but the order could not be registered. Please show this to the staff.', 'off.start': 'Start this screen', 'code.start': 'Start', 'code.setup': 'Card reader and Zettle',
      'browse.h': 'Welcome! Order and pay at the counter', 'tip.k': "Today's tip", staff: 'Staff', 'code.auto': 'Start the auto cashier', 'code.human': 'Switch to staff at the counter', 'code.p': 'Enter your code',
      lunch: 'Lunch until {t} — lunch price, one drink included', 'lunch.p': 'Lunch until {t} — lunch price, one drink included (soft drink +{p} kr)', 'drink.h': 'choose a drink', 'drink.p': 'choose a drink', incl: 'included', nodrink: 'No drink', 'lunch.k': 'Lunch menu', 'lunch.s': 'until {t} · one drink included', 'lunch.sp': 'until {t} · one drink included (soft drink +{p} kr)', 'lunch.tag': 'Lunch · drink included', changed: 'The prices have changed — please look through your order again.',
      mode: { pickup: 'Take away', dinein: 'Eat here' }, slip: { take: 'TAKE AWAY', eat: 'EAT HERE', paid: 'PAID', swish: 'SWISH — SHOW YOUR CONFIRMATION', unpaid: 'PAY AT THE COUNTER', total: 'Total', vat: 'Of which VAT' } },
  };
  let lang = 'sv';
  const t = (k, vars) => String(T[lang][k] != null ? T[lang][k] : T.sv[k] != null ? T.sv[k] : k).replace(/\{(\w+)\}/g, (_, v) => (vars && vars[v] != null ? vars[v] : ''));
  const lf = (o, f) => (lang === 'en' && o[f + '_en']) || o[f] || '';

  const VAT = { pickup: 6, dinein: 12 };
  const PAY_SECONDS = 5 * 60, IDLE_SECONDS = 90, IDLE_GRACE = 20, DONE_SECONDS = 25;
  let conf = null, menu = [], ITEM = {}, mode = 'pickup', cat = null, cart = [], order = null, poll = null, tick = null, doneTimer = null;
  let lunch = { active: false, drinks: [] }, bcat = null;
  // one tip a day, in turn (the same list as the website and the app, without the ones about the website itself)
  const TIPS = [
    ['🌱', 'Vegetariskt, veganskt och glutenfritt är tydligt märkt i menyn.', 'Vegetarian, vegan and gluten-free dishes are clearly marked on the menu.'],
    ['🎠', 'Med barn efter en dag på Liseberg? Vi har barnsushi i menyn.', "With children after a day at Liseberg? We have kids' sushi on the menu."],
    ['🍣', 'Egen kombo: välj själv vilka bitar du vill ha.', 'Build your own combo: choose exactly the pieces you like.'],
    ['🎉', 'Många i sällskapet? Vår festmeny finns i menyn.', 'A big group? Our party platter is on the menu.'],
  ];

  // Inside the Android app "Ichiban Auto" the page can ask the app to charge a card on the Zettle reader.
  // The app sets window.IchibanApp = { reader: true } before the page loads and answers through window.ichibanReaderResult.
  const toApp = (msg) => { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg)); };
  const appReader = () => Boolean(window.ReactNativeWebView && window.IchibanApp && window.IchibanApp.reader);
  const canPayNow = () => conf.payOnPhone || conf.paySwish || conf.payAtCounter || (conf.payOnReader && appReader());

  const api = async (path, body) => {
    const r = await fetch(path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || t('err')); e.status = r.status; throw e; }
    return d;
  };
  const isOn = (id) => $(id).classList.contains('on');
  const resting = () => isOn('s-start') || isOn('s-browse'); // nobody is in the middle of an order
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
    $('staff').hidden = !(conf && resting());
  }
  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('[data-lang]').forEach((b) => { b.textContent = lang === 'sv' ? 'English' : 'Svenska'; });
    $('name').placeholder = t('name');
    $('mode').textContent = T[lang].mode[mode];
    if ($('s-menu').classList.contains('on')) { renderCats(); renderGrid(); renderCart(); }
    if (isOn('s-browse')) renderBrowse();
    paintLunch();
  }
  // lunch time is said loudly: a badge on the start screen and a bar above the dishes
  function paintLunch() {
    const on = Boolean(lunch.active);
    $('lunchline').hidden = !on; $('lunchbar').hidden = !on;
    if (!on) return;
    const sub = t(lunch.drinkPrice ? 'lunch.sp' : 'lunch.s', { t: lunch.to || '', p: lunch.drinkPrice });
    $('lunchline').innerHTML = `<b>🍱 ${esc(t('lunch.k'))}</b><span>${esc(sub)}</span>`;
    $('lunchbar').textContent = '🍱 ' + t('lunch.k') + ' — ' + sub;
  }
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => { lang = lang === 'sv' ? 'en' : 'sv'; applyTexts(); }));

  // ---------- start
  function notice(h, p, login) { $('halves').hidden = true; $('notice').hidden = false; $('notice-h').textContent = h; $('notice-p').textContent = p || ''; $('notice-start').hidden = !login; }
  async function boot() {
    applyTexts();
    try { conf = await api('/api/kiosk/config'); } catch (e) {
      if (conf && e.status !== 401) return; // the network blinked: stay as we are, the next refresh tries again
      conf = null; show('s-start'); notice(t('off.h'), t('off.p'), true); return; // not started, or staff switched off all screens
    }
    try {
      const m = await api('/api/kiosk/menu');
      menu = m.categories.filter((c) => c.items.length); ITEM = {};
      menu.forEach((c) => c.items.forEach((it) => { ITEM[it.id] = it; }));
      lunch = m.lunch || { active: false, drinks: [] };
      cart = cart.filter((l) => ITEM[l.id] && !ITEM[l.id].soldOut);
      cart.forEach((l) => { if (l.drink && !(ITEM[l.id].lunch && lunch.drinks.includes(l.drink))) l.drink = null; }); // lunch is over: no drink with it
    } catch (e) { /* no network just now: the next refresh tries again */ }
    paintLunch();
    if (!resting()) return; // a guest is ordering: they finish on the screen they are on
    if (!conf.auto) { show('s-browse'); renderBrowse(); return; }
    show('s-start');
    if (conf.paused) return notice(t('paused.h'), conf.pauseMessage);
    if (!canPayNow()) return notice(t('nopay.h'));
    $('halves').hidden = false; $('notice').hidden = true;
  }
  function reset() {
    stopWaiting(); clearTimeout(doneTimer);
    cart = []; order = null; cat = null; $('name').value = ''; $('pay-err').textContent = '';
    $('opt').classList.remove('on'); $('idle').classList.remove('on');
    show(conf && !conf.auto ? 's-browse' : 's-start'); boot();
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
  // one dish card; on the human-cashier screen it is only to look at (tag = div)
  function dishHtml(it, tag) {
    const q = tag === 'button' ? qtyOf(it.id) : 0;
    return `<${tag} class="dish ${it.soldOut ? 'out' : ''}" data-id="${esc(it.id)}" ${it.soldOut && tag === 'button' ? 'disabled' : ''}>
        ${it.img ? `<img src="${esc(imgSrc(it.img))}" alt="" loading="lazy">` : '<span class="noimg">一番</span>'}
        ${it.soldOut ? `<span class="outb">${t('sold')}</span>` : q ? `<span class="q">${q}</span>` : ''}
        <span class="b">${it.lunch && lunch.active ? `<span class="lt">${esc(t('lunch.tag'))}</span>` : ''}<span class="n">${esc(lf(it, 'name'))}</span>${lf(it, 'desc') ? `<span class="d">${esc(lf(it, 'desc'))}</span>` : ''}
        <span class="p">${it.was ? `<s>${it.was} kr</s>` : ''}${it.price} kr</span></span></${tag}>`;
  }
  function renderGrid() {
    const c = menu.find((x) => x.id === cat); if (!c) { $('grid').innerHTML = ''; return; }
    $('grid').innerHTML = c.items.map((it) => dishHtml(it, 'button')).join('');
  }
  // ---------- human cashier: tip of the day and the menu, nothing to tap but the categories
  function renderBrowse() {
    const d = new Date(), tip = TIPS[Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000) % TIPS.length];
    $('tip-k').textContent = tip[0] + ' ' + t('tip.k'); $('tip').textContent = (lang === 'en' ? tip[2] : tip[1]) + (lunch.active ? ' · ' + t('lunch', { t: lunch.to }) : '');
    if (!menu.some((c) => c.id === bcat)) bcat = menu[0] ? menu[0].id : null;
    $('bcats').innerHTML = menu.map((c) => `<button data-cat="${esc(c.id)}" class="${c.id === bcat ? 'on' : ''}">${esc(lf(c, 'name'))}</button>`).join('');
    const c = menu.find((x) => x.id === bcat);
    $('bgrid').innerHTML = c ? c.items.map((it) => dishHtml(it, 'div')).join('') : '';
  }
  $('bcats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; bcat = b.dataset.cat; renderBrowse(); $('bgrid').scrollTop = 0; });

  function add(id, option, drink) {
    const l = cart.find((x) => x.id === id && (x.option || null) === (option || null) && (x.drink || null) === (drink || null));
    if (l) l.qty = Math.min(20, l.qty + 1); else cart.push({ id, qty: 1, option: option || null, drink: drink || null });
    renderGrid(); renderCart();
  }
  // a sheet of choices; cb gets the index of the one tapped
  function pick(title, choices, cb) {
    $('opt-h').textContent = title;
    $('opt-list').classList.toggle('many', choices.length > 6);
    $('opt-list').innerHTML = choices.map((c, i) => `<button class="big light" data-opt="${i}">${esc(c)}</button>`).join('');
    $('opt-list').onclick = (ev) => { const o = ev.target.closest('[data-opt]'); if (!o) return; $('opt').classList.remove('on'); cb(Number(o.dataset.opt)); };
    $('opt').classList.add('on');
  }
  $('grid').addEventListener('click', (e) => {
    const b = e.target.closest('.dish'); if (!b || b.disabled) return;
    const it = ITEM[b.dataset.id]; if (!it) return;
    // a lunch dish comes with one drink: ask which
    const withDrink = (option) => {
      const ds = it.lunch ? (lunch.drinks || []).filter((id) => ITEM[id] && !ITEM[id].soldOut) : [];
      if (!ds.length) return add(it.id, option);
      pick(lf(it, 'name') + ' — ' + t(lunch.drinkPrice ? 'drink.p' : 'drink.h', { p: lunch.drinkPrice }), ds.map((id) => lf(ITEM[id], 'name') + ' — ' + ((lunch.drinkPrices || {})[id] ? '+' + lunch.drinkPrices[id] + ' kr' : t('incl'))).concat(t('nodrink')), (i) => add(it.id, option, ds[i] || null));
    };
    if (it.options && it.options.choices && it.options.choices.length) return pick(lf(it, 'name') + ' — ' + lf(it.options, 'label'), it.options.choices, (i) => withDrink(it.options.choices[i])); // e.g. which filling: ask first
    withDrink(null);
  });
  $('opt-x').addEventListener('click', () => $('opt').classList.remove('on'));

  // a drink with a lunch dish: included (Loka, Nygårda) or the lunch drink price (Coca-Cola, Fanta) — the server says which
  const drinkKr = (l) => (l.drink && ITEM[l.drink] && lunch.drinkPrices ? lunch.drinkPrices[l.drink] || 0 : 0);
  const total = () => cart.reduce((s, l) => s + (ITEM[l.id] ? (ITEM[l.id].price + drinkKr(l)) * l.qty : 0), 0);
  const vatOf = (sum) => Math.round(sum - sum / (1 + VAT[mode] / 100));
  function renderCart() {
    $('lines').innerHTML = cart.length ? cart.map((l, i) => {
      const it = ITEM[l.id];
      return `<div class="line"><span><span class="nm">${esc(lf(it, 'name'))}</span>${l.option ? `<br><span class="opt">${esc(l.option)}</span>` : ''}${l.drink && ITEM[l.drink] ? `<br><span class="free">+ ${esc(lf(ITEM[l.drink], 'name'))} (${drinkKr(l) ? drinkKr(l) + ' kr' : t('incl')})</span>` : ''}</span><span class="sum">${(it.price + drinkKr(l)) * l.qty} kr</span>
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

  // the order as a receipt: take away or eat here, every line, the sum and the VAT in it
  const linesOf = () => cart.map((l) => ({ name: lf(ITEM[l.id], 'name'), option: l.option, drink: l.drink && ITEM[l.drink] ? lf(ITEM[l.drink], 'name') + ' (' + (drinkKr(l) ? '+' + drinkKr(l) + ' kr' : t('incl')) + ')' : '', qty: l.qty, sum: (ITEM[l.id].price + drinkKr(l)) * l.qty }));
  function receipt(lines, sum, rate, status) {
    const S = T[lang].slip;
    return `<div class="k">${mode === 'dinein' ? S.eat : S.take}</div>
      <table>${lines.map((l) => `<tr><td>${l.qty} × ${esc(l.name)}${l.option ? ' (' + esc(l.option) + ')' : ''}${l.drink ? '<br>+ ' + esc(l.drink) : ''}</td><td>${l.sum} kr</td></tr>`).join('')}
      <tr class="t"><td>${S.total}</td><td>${sum} kr</td></tr><tr class="v"><td>${S.vat} ${rate} %</td><td>${(sum * rate / (100 + rate)).toFixed(2).replace('.', ',')} kr</td></tr></table>${status ? `<div class="st">${status}</div>` : ''}`;
  }
  // ---------- pay
  $('to-pay').addEventListener('click', () => {
    $('pay-amount').textContent = total() + ' kr'; $('pay-rcpt').innerHTML = receipt(linesOf(), total(), VAT[mode]);
    readerDown = false; payChoices();
    $('pay-err').textContent = '';
    show('s-pay');
  });
  // with a card reader at the screen there is one way to pay: the card. The other ways only show if the reader let the guest down.
  let readerDown = false;
  function payChoices() {
    const reader = conf.payOnReader && appReader(), only = reader && !readerDown;
    $('pay-reader').hidden = !reader; $('pay-phone').hidden = only || !conf.payOnPhone; $('pay-swish').hidden = only || !conf.paySwish; $('pay-counter').hidden = only || !conf.payAtCounter;
  }
  $('pay-back').addEventListener('click', () => show('s-menu'));
  async function place(pay) {
    $('pay-err').textContent = '';
    [$('pay-reader'), $('pay-phone'), $('pay-swish'), $('pay-counter')].forEach((b) => { b.disabled = true; });
    try {
      order = await api('/api/kiosk/orders', { serviceType: mode, items: cart, name: $('name').value, pay, lang, expect: total() });
      order.pay = pay; order.lines = linesOf();
      if (pay === 'phone') waitForPayment(); else if (pay === 'swish') waitForSwish(); else if (pay === 'reader') chargeOnReader(); else done('counter');
    } catch (e) {
      $('pay-err').textContent = e.message;
      if (e.status === 403) return reset(); // staff are back at the counter
      if (e.status === 400 || e.status === 409) { await boot(); renderGrid(); renderCart(); $('pay-rcpt').innerHTML = receipt(linesOf(), total(), VAT[mode]); } // a dish may have sold out meanwhile, or lunch began or ended
      if (e.status === 409) $('pay-err').textContent = t('changed');
    } finally { [$('pay-reader'), $('pay-phone'), $('pay-swish'), $('pay-counter')].forEach((b) => { b.disabled = false; }); }
  }
  $('pay-reader').addEventListener('click', () => place('reader'));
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
    $('qr').hidden = false; $('qr-cancel').hidden = false;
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
    $('qr').hidden = false; $('qr-cancel').hidden = false;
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
  // ---------- card on the Zettle reader: the app shows Zettle's own payment screen on top of this page and answers when it is over
  let readerTimer = null, lost = false;
  function chargeOnReader() {
    $('qr-h').textContent = t('rd.h'); $('qr-p').textContent = t('rd.p'); $('qr-count').textContent = '';
    $('qr').hidden = true; $('qr-swished').hidden = true; $('qr-cancel').hidden = true;
    $('qr-amount').textContent = order.total + ' kr';
    show('s-qr');
    toApp({ type: 'charge', id: order.id, amount: order.total * 100 }); // amount in öre
    clearTimeout(readerTimer); readerTimer = setTimeout(() => readerFailed(), 8 * 60000); // the app never answered
  }
  async function readerFailed() {
    clearTimeout(readerTimer);
    const o = order; order = null;
    if (o) { try { await api(`/api/kiosk/orders/${o.id}/cancel`, { token: o.token }); } catch (e) { /* the server cancels unpaid orders by itself later */ } }
    readerDown = true; payChoices();
    $('pay-amount').textContent = total() + ' kr'; show('s-pay'); $('pay-err').textContent = t('rd.fail');
  }
  window.ichibanReaderResult = async (r) => {
    if (!order || !r || r.id !== order.id) return;
    clearTimeout(readerTimer);
    if (r.status !== 'completed') return readerFailed();
    // the card is charged: tell the server, and keep trying if the network blinks — this order is never cancelled from here
    for (let i = 0; i < 6; i++) {
      try { await api(`/api/kiosk/orders/${order.id}/reader-paid`, { token: order.token, amount: r.amount, reference: r.reference, transactionId: r.transactionId, referenceNumber: r.referenceNumber, cardType: r.cardType, maskedPan: r.maskedPan }); return done('paid'); }
      catch (e) { if (e.status === 409 || e.status === 404) break; await new Promise((res) => setTimeout(res, 2500)); }
    }
    lost = true; $('qr-h').textContent = pad3(order.number); $('qr-p').textContent = t('rd.lost'); $('qr-cancel').hidden = false;
  };

  async function cancelOrder(timedOut) {
    stopWaiting();
    const o = order; if (!o) return reset();
    try {
      const r = await api(`/api/kiosk/orders/${o.id}/cancel`, { token: o.token });
      if (r.paid) return done('paid'); // paid in the last second
    } catch (e) { /* the server cancels unpaid orders by itself later */ }
    if (timedOut) { show('s-pay'); $('pay-amount').textContent = total() + ' kr'; $('pay-err').textContent = t('timeout'); order = null; } else { order = null; show('s-menu'); }
  }
  $('qr-cancel').addEventListener('click', () => { if (lost) { lost = false; order = null; return reset(); } cancelOrder(false); }); // a charged order is never cancelled from the screen

  // ---------- done
  function done(how) { // 'paid' (on the phone) | 'swish' (guest says so) | 'counter'
    const paid = how === 'paid';
    $('done-h').textContent = t('done.' + how);
    $('done-num').textContent = pad3(order.number);
    $('done-p').textContent = t('done.p.' + how);
    const S = T[lang].slip, when = new Date().toLocaleString(lang === 'en' ? 'en-GB' : 'sv-SE', { dateStyle: 'short', timeStyle: 'short' });
    $('slip').innerHTML = `<div>Ichiban Sushi</div><div>${mode === 'dinein' ? S.eat : S.take}</div><div class="n">${pad3(order.number)}</div><div>${esc(when)}</div>
      <table>${order.lines.map((l) => `<tr><td>${l.qty} × ${esc(l.name)}${l.option ? ' (' + esc(l.option) + ')' : ''}${l.drink ? '<br>+ ' + esc(l.drink) : ''}</td><td>${l.sum} kr</td></tr>`).join('')}
      <tr class="t"><td>${S.total}</td><td>${order.total} kr</td></tr>${order.vatRate ? `<tr><td>${S.vat} ${order.vatRate} %</td><td>${(order.total * order.vatRate / (100 + order.vatRate)).toFixed(2).replace('.', ',')} kr</td></tr>` : ''}</table><div style="margin-top:3mm;font-weight:700">${paid ? S.paid : how === 'swish' ? S.swish : S.unpaid}</div>`;
    $('done-rcpt').innerHTML = receipt(order.lines, order.total, order.vatRate || VAT[mode], paid ? S.paid : how === 'swish' ? S.swish : S.unpaid);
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
  // the resting screens refresh themselves now and then: menu changes, sold-out dishes, a pause ...
  setInterval(() => { if (resting()) boot(); }, 60000);
  // ... and look every few seconds for the switch between human cashier and auto cashier, and for lunch beginning or ending
  setInterval(async () => {
    if (!conf || !resting() || $('code').classList.contains('on')) return;
    try { const c = await api('/api/kiosk/config'); if (c.auto !== conf.auto || c.lunch.active !== lunch.active || c.paused !== conf.paused) boot(); } catch (e) { /* next time */ }
  }, 5000);

  // ---------- the staff corner: a staff code switches this screen between human cashier and auto cashier
  let code = '';
  const paintCode = () => { $('code-dots').textContent = '•'.repeat(code.length); };
  $('code-keys').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => (k ? `<button data-k="${k}">${k}</button>` : '<span></span>')).join('');
  $('staff').addEventListener('click', () => {
    if (!conf) return;
    code = ''; paintCode(); $('code-err').textContent = '';
    $('code-setup').hidden = !window.ReactNativeWebView;
    $('code-h').textContent = t('code.p'); $('code-ok').textContent = t(conf.auto ? 'code.human' : 'code.auto');
    $('code').classList.add('on');
  });
  $('code-keys').addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    code = b.dataset.k === '⌫' ? code.slice(0, -1) : (code + b.dataset.k).slice(0, 12);
    paintCode();
  });
  $('code-x').addEventListener('click', () => $('code').classList.remove('on'));
  // in the app: the same code opens the app's own settings (Zettle login, pairing the card reader)
  $('code-setup').addEventListener('click', async () => {
    if (!code) return;
    try { await api('/api/kiosk/staff', { code }); $('code').classList.remove('on'); toApp({ type: 'setup' }); }
    catch (e) { $('code-err').textContent = e.message; code = ''; paintCode(); }
  });
  // a screen that is not started: the same keypad starts it
  $('notice-start').addEventListener('click', () => {
    code = ''; paintCode(); $('code-err').textContent = '';
    $('code-setup').hidden = true;
    $('code-h').textContent = t('code.p'); $('code-ok').textContent = t('code.start');
    $('code').classList.add('on');
  });
  $('code-ok').addEventListener('click', async () => {
    if (!code) return;
    if (!conf) {
      try { await api('/api/kiosk/start', { code }); $('code').classList.remove('on'); boot(); }
      catch (e) { $('code-err').textContent = e.message; code = ''; paintCode(); }
      return;
    }
    try { conf = await api('/api/kiosk/mode', { code, auto: !conf.auto }); $('code').classList.remove('on'); boot(); }
    catch (e) { $('code-err').textContent = e.message; code = ''; paintCode(); }
  });

  // in the tablet's app the screen is there to run the auto cashier: opening the app switches it on (staff can still switch back)
  (async () => {
    if (window.ReactNativeWebView) { try { await api('/api/kiosk/open', {}); } catch (e) { /* not started yet, or no network: boot() says so */ } }
    boot();
  })();
})();
