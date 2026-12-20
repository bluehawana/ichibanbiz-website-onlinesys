// Ordering app for /bestall: menu with qty controls, cart (localStorage), pickup slots, checkout.
(function () {
  'use strict';

  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kr = (n) => `${n} kr`;
  const imgSrc = (img) => (String(img).startsWith('/') ? img : '/assets/img/menu/s/' + img); // s/ = the small copy (480 px) for lists // uploaded photos carry their own address
  const lf = (obj, name) => (window.I18N ? window.I18N.field(obj, name) : obj[name] || '');
  const tt = (sv) => (window.I18N ? window.I18N.t(sv) : sv);

  let CONFIG = { onlinePayment: false };
  let MENU = null;
  let ITEM = {};              // id -> item
  let cart = [];              // [{id, qty, option}]
  let slots = { days: [] };
  let selDay = null, selTime = null;
  let serviceType = 'pickup'; // 'pickup' | 'dinein' (order-ahead to the table)
  let EXTRAS = null;          // checkout extras switched on in the dashboard (tips, fee, bonus, suggestions)
  let ACCOUNT = null;         // logged-in customer, if any
  let tipChoice = { pct: 0, kr: 0 }; // a percentage preset or a custom amount
  let codes = { coupon: '', giftCard: '' };
  let QUOTE = null;           // last price breakdown from the server

  // ---------- cart persistence ----------
  try { cart = JSON.parse(localStorage.getItem('ichiban-cart') || '[]'); } catch { cart = []; }
  const persist = () => { try { localStorage.setItem('ichiban-cart', JSON.stringify(cart)); } catch {} };

  // Back from Stripe without paying (cancel button or browser back): say so, keep
  // the cart, offer a way out. Nothing has been charged at this point.
  if (new URLSearchParams(location.search).get('cancelled')) {
    const en = window.I18N && window.I18N.lang === 'en';
    const box = document.getElementById('pay-cancelled');
    if (box) {
      box.innerHTML = en
        ? '<b>Payment cancelled.</b> Nothing has been charged. Your dishes are still in the cart — try again whenever you like, or <a href="/">go back to the start page</a>.'
        : '<b>Betalningen avbröts.</b> Inget har dragits. Dina rätter finns kvar i varukorgen — försök igen när du vill, eller <a href="/">gå till startsidan</a>.';
      box.hidden = false;
    }
    history.replaceState(null, '', location.pathname); // a reload shouldn't repeat the notice
  }

  const keyOf = (id, option) => id + (option ? '::' + option : '');
  function addToCart(id, option) {
    const k = keyOf(id, option);
    const line = cart.find((l) => keyOf(l.id, l.option) === k);
    if (ITEM[id] && ITEM[id].soldOut) return; // can't add a sold-out dish
    if (line) line.qty = Math.min(50, line.qty + 1);
    else cart.push({ id, qty: 1, option: option || null });
    persist(); renderCart(); syncQtyBadges();
  }
  function removeFromCart(id, option, all) {
    const k = keyOf(id, option);
    const i = cart.findIndex((l) => keyOf(l.id, l.option) === k);
    if (i === -1) return;
    if (all || cart[i].qty <= 1) cart.splice(i, 1);
    else cart[i].qty--;
    persist(); renderCart(); syncQtyBadges();
  }
  const cartTotal = () => cart.reduce((s, l) => s + (ITEM[l.id] ? ITEM[l.id].price * l.qty : 0), 0);
  const cartCount = () => cart.reduce((s, l) => s + l.qty, 0);
  const qtyForItem = (id) => cart.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0);

  // ---------- menu render ----------
  function itemRow(it) {
    const img = it.img
      ? `<img src="${esc(imgSrc(it.img))}" alt="" loading="lazy">`
      : '<div class="noimg">一番</div>';
    const opts = it.options
      ? `<select class="opt-select" data-id="${esc(it.id)}" aria-label="${esc(lf(it.options, 'label'))}">${it.options.choices.map((c) => `<option>${esc(c)}</option>`).join('')}</select>`
      : '';
    return `<div class="order-item ${it.soldOut ? 'soldout' : ''}" data-id="${esc(it.id)}">
      ${img}
      <div>
        <h4>${it.star ? '★ ' : ''}${esc(lf(it, 'name'))}</h4>
        ${it.desc ? `<p class="desc">${esc(lf(it, 'desc'))}</p>` : ''}
        <p class="pr">${it.was ? `<s class="was">${kr(it.was)}</s> ` : ''}${kr(it.price)}</p>
        ${it.soldOut ? '' : opts}
      </div>
      ${it.soldOut
        ? `<span class="soldout-badge">${tt('Slut')}</span>`
        : `<div class="qty-wrap">
        <button class="qty-btn minus" aria-label="Ta bort en ${esc(it.name)}" hidden>−</button>
        <span class="n" hidden>0</span>
        <button class="qty-btn plus" aria-label="Lägg till ${esc(it.name)}">+</button>
      </div>`}
    </div>`;
  }

  let menuClickBound = false;
  function renderMenu() {
    const root = document.getElementById('order-menu');
    root.innerHTML = MENU.categories.map((cat) => `
      <section class="menu-cat" id="${esc(cat.id)}">
        <div class="cat-title"><h2 style="font-size:1.5rem">${esc(lf(cat, 'name'))}</h2></div>
        ${cat.desc ? `<p class="cat-desc">${esc(lf(cat, 'desc'))}</p>` : ''}
        ${cat.items.map(itemRow).join('')}
      </section>`).join('');
    document.getElementById('cat-nav').innerHTML =
      MENU.categories.map((c) => `<a href="#${esc(c.id)}">${esc(lf(c, 'name'))}</a>`).join('');

    if (menuClickBound) { syncQtyBadges(); return; }
    menuClickBound = true;
    root.addEventListener('click', (e) => {
      const row = e.target.closest('.order-item');
      if (!row) return;
      const id = row.dataset.id;
      const optSel = row.querySelector('.opt-select');
      const option = optSel ? optSel.value : null;
      if (e.target.closest('.plus')) addToCart(id, option);
      if (e.target.closest('.minus')) removeFromCart(id, option, false);
    });
    syncQtyBadges();
  }

  function syncQtyBadges() {
    document.querySelectorAll('.order-item').forEach((row) => {
      const q = qtyForItem(row.dataset.id);
      row.querySelector('.n').textContent = q;
      row.querySelector('.n').hidden = q === 0;
      row.querySelector('.minus').hidden = q === 0;
    });
  }

  // ---------- cart render ----------
  function renderCart() {
    const lines = document.getElementById('cart-lines');
    const total = cartTotal();
    lines.innerHTML = cart.map((l) => {
      const it = ITEM[l.id]; if (!it) return '';
      return `<div class="cart-line">
        <span class="q">${l.qty} ×</span>
        <span>${esc(lf(it, 'name'))}${l.option ? `<span class="opt">${esc(l.option)}</span>` : ''}</span>
        <span style="white-space:nowrap">${kr(it.price * l.qty)} <button class="rm" data-id="${esc(l.id)}" data-opt="${esc(l.option || '')}" aria-label="Ta bort">✕</button></span>
      </div>`;
    }).join('');
    document.getElementById('cart-empty').style.display = cart.length ? 'none' : 'block';
    document.getElementById('cart-total-row').hidden = !cart.length;
    document.getElementById('cart-total').textContent = kr(total);
    renderSuggestions();
    requestQuote();
    document.getElementById('cart-count').textContent = cart.length ? `· ${cartCount()} st` : '';
    document.getElementById('checkout').hidden = !cart.length;

    const bar = document.getElementById('cartbar');
    bar.classList.toggle('has-items', cart.length > 0);
    document.getElementById('cartbar-label').textContent = `Varukorg · ${cartCount()} st`;
    document.getElementById('cartbar-total').textContent = kr(total);

    lines.querySelectorAll('.rm').forEach((b) => b.addEventListener('click', () => removeFromCart(b.dataset.id, b.dataset.opt || null, true)));
  }

  // ---------- extras: suggestions, tip, codes, bonus, live price ----------
  const en = () => window.I18N && window.I18N.lang === 'en';
  function tipAmount() { return tipChoice.kr || Math.round(cartTotal() * tipChoice.pct / 100); }
  function renderSuggestions() {
    const box = document.getElementById('xsell');
    const ids = (EXTRAS && EXTRAS.crossSell || []).filter((id) => ITEM[id] && !ITEM[id].soldOut && !ITEM[id].options && !cart.some((l) => l.id === id)).slice(0, 4);
    if (!cart.length || !ids.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<h4>${en() ? 'Add to your order' : 'Lägg till något?'}</h4><div class="xs-list">${ids.map((id) => `<button type="button" data-xs="${esc(id)}"><b>+ ${esc(lf(ITEM[id], 'name'))}</b><span>${kr(ITEM[id].price)}</span></button>`).join('')}</div>`;
    box.querySelectorAll('[data-xs]').forEach((b) => b.addEventListener('click', () => addToCart(b.dataset.xs, null)));
  }
  function renderTips() {
    const t = EXTRAS && EXTRAS.tips;
    document.getElementById('tip-field').hidden = !(t && t.enabled);
    if (!t || !t.enabled) return;
    const row = document.getElementById('tip-row');
    row.innerHTML = `<button type="button" data-pct="0" class="${!tipChoice.pct && !tipChoice.kr ? 'active' : ''}">${en() ? 'No tip' : 'Ingen'}</button>`
      + (t.amounts && t.amounts.length
        ? t.amounts.map((a) => `<button type="button" data-pct="0" data-kr="${a}" class="${tipChoice.kr === a ? 'active' : ''}">${a} kr</button>`).join('')
        : t.presets.map((p) => `<button type="button" data-pct="${p}" class="${tipChoice.pct === p ? 'active' : ''}">${p} %</button>`).join(''))
      + `<input id="tip-custom" type="number" min="0" max="5000" inputmode="numeric" placeholder="${en() ? 'Other, kr' : 'Annat, kr'}" value="${tipChoice.kr && !(t.amounts || []).includes(tipChoice.kr) ? tipChoice.kr : ''}">`;
    row.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { tipChoice = { pct: Number(b.dataset.pct), kr: Number(b.dataset.kr) || 0 }; renderTips(); requestQuote(); }));
    document.getElementById('tip-custom').addEventListener('change', (e) => { tipChoice = { pct: 0, kr: Math.max(0, Math.min(5000, parseInt(e.target.value, 10) || 0)) }; renderTips(); requestQuote(); });
  }
  function renderSummary() {
    const box = document.getElementById('sum-rows');
    const q = QUOTE;
    const note = document.getElementById('vat-note');
    if (!q || !cart.length) { box.innerHTML = ''; note.hidden = true; document.getElementById('cart-total-label').textContent = tt('Summa'); return; }
    const rows = [];
    const row = (label, amount, cls) => `<div class="${cls || ''}"><span>${esc(label)}</span><span>${amount}</span></div>`;
    const changed = q.discount || q.serviceFee || q.tip || q.giftCard || q.points;
    if (changed) rows.push(row(en() ? 'Subtotal' : 'Delsumma', kr(q.subtotal)));
    if (q.discount) rows.push(row((en() ? 'Discount' : 'Rabatt') + ' — ' + ((en() && q.discount.label_en) || q.discount.label), '−' + kr(q.discount.amount), 'minus'));
    if (q.serviceFee) rows.push(row((en() && q.serviceFeeLabel_en) || q.serviceFeeLabel, kr(q.serviceFee)));
    if (q.tip) rows.push(row(en() ? 'Tip' : 'Dricks', kr(q.tip)));
    if (q.giftCard) rows.push(row(en() ? 'Gift card' : 'Presentkort', '−' + kr(q.giftCard.amount), 'minus'));
    if (q.points) rows.push(row(en() ? 'Bonus' : 'Bonus', '−' + kr(q.points.value), 'minus'));
    box.innerHTML = rows.join('');
    document.getElementById('cart-total-label').textContent = (q.giftCard || q.points) ? (en() ? 'To pay' : 'Att betala') : tt('Summa');
    document.getElementById('cart-total').textContent = kr(q.due);
    document.getElementById('cartbar-total').textContent = kr(q.due);
    note.hidden = false;
    note.textContent = en() ? `Includes ${q.vatRate}% VAT (${kr(q.vat)})` : `Varav moms ${q.vatRate} % (${kr(q.vat)})`;
    // nothing left to charge: the payment choice is irrelevant
    const anyOnline = CONFIG.onlinePayment || CONFIG.swish;
    document.getElementById('pay-field').hidden = !anyOnline || q.due === 0;
    // bonus: only for logged-in customers with something to spend
    const bf = document.getElementById('bonus-field');
    const bal = q.bonusBalance || 0;
    bf.hidden = !(EXTRAS && EXTRAS.loyalty && ACCOUNT && bal > 0);
    if (!bf.hidden) document.getElementById('bonus-label').textContent = en() ? `Use my bonus (${kr(bal)} available)` : `Använd min bonus (${kr(bal)} tillgängligt)`;
  }
  let quoteTimer = null, quoteSeq = 0;
  function requestQuote(showErrors) {
    clearTimeout(quoteTimer);
    if (!cart.length) { QUOTE = null; renderSummary(); return; }
    quoteTimer = setTimeout(async () => {
      const seq = ++quoteSeq;
      const msg = document.getElementById('code-msg');
      try {
        const res = await fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          items: cart, coupon: codes.coupon, giftCard: codes.giftCard, tip: tipAmount(), usePoints: document.getElementById('f-bonus').checked,
          serviceType, pickupDate: selDay, pickupTime: selTime, phone: document.getElementById('f-phone').value }) });
        const data = await res.json();
        if (seq !== quoteSeq) return; // a newer request is on its way
        if (!res.ok) {
          // a code that does not work is dropped so the rest of the price stays right
          if (codes.coupon || codes.giftCard) { msg.textContent = data.error || ''; msg.style.color = '#ff8f8f'; codes = { coupon: '', giftCard: '' }; return requestQuote(); }
          QUOTE = null; renderSummary(); return;
        }
        QUOTE = data;
        if (showErrors) { msg.style.color = ''; msg.textContent = (data.discount && codes.coupon) || data.giftCard ? (en() ? 'Applied ✓' : 'Tillagt ✓') : (codes.coupon ? (en() ? 'A better offer is already applied.' : 'Ett bättre erbjudande gäller redan.') : ''); }
        renderSummary();
      } catch { /* offline: the order request will report it */ }
    }, 180);
  }
  document.getElementById('code-apply').addEventListener('click', () => {
    codes = { coupon: document.getElementById('f-coupon').value.trim(), giftCard: document.getElementById('f-giftcard').value.trim() };
    document.getElementById('code-msg').textContent = '';
    requestQuote(true);
  });
  document.getElementById('f-bonus').addEventListener('change', () => requestQuote());

  // ---------- pickup slots ----------
  function renderSlotDays() {
    const daysEl = document.getElementById('slot-days');
    daysEl.innerHTML = slots.days.map((d) => `<button type="button" data-date="${esc(d.date)}" class="${d.date === selDay ? 'active' : ''}">${esc(tt(d.label))}</button>`).join('');
    daysEl.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { selDay = b.dataset.date; selTime = null; renderSlotDays(); renderSlotGrid(); }));
    renderSlotGrid();
  }
  function renderSlotGrid() {
    const day = slots.days.find((d) => d.date === selDay);
    const grid = document.getElementById('slot-grid');
    if (!day) { grid.innerHTML = '<p class="muted">Inga tider tillgängliga just nu.</p>'; return; }
    if (!day.slots.length) { grid.innerHTML = `<p class="muted" style="grid-column:1/-1">${tt('Inga lediga tider den dagen — välj ett annat datum.')}</p>`; return; }
    grid.innerHTML = day.slots.map((s) => {
      const t = typeof s === 'string' ? s : s.time;
      const avail = typeof s === 'string' ? true : s.available;
      return `<button type="button" data-t="${esc(t)}" class="${t === selTime ? 'active' : ''} ${avail ? '' : 'unavail'}" ${avail ? '' : 'disabled'}>${esc(t)}</button>`;
    }).join('');
    grid.querySelectorAll('button:not(.unavail)').forEach((b) => b.addEventListener('click', () => { selTime = b.dataset.t; renderSlotGrid(); requestQuote(); })); // time-limited offers depend on the slot
  }
  async function loadSlots() {
    // pickup: plain lead-time slots. dine-in: table-capacity-aware slots per day.
    const days = (await (await fetch('/api/pickup-slots')).json()).days;
    if (serviceType === 'dinein') {
      const guests = document.getElementById('f-guests').value;
      for (const d of days) {
        try {
          const cap = await (await fetch(`/api/booking-slots?date=${d.date}&guests=${encodeURIComponent(guests)}`)).json();
          const capMap = new Map(cap.slots.map((s) => [s.time, s.available]));
          // only times that exist in both grids; carry availability from the capacity check
          d.slots = d.slots.filter((t) => capMap.has(t)).map((t) => ({ time: t, available: capMap.get(t) }));
        } catch { d.slots = d.slots.map((t) => ({ time: t, available: true })); }
      }
    }
    slots = { days };
    if (!selDay || !days.some((d) => d.date === selDay)) selDay = days.length ? days[0].date : null;
    renderSlotDays();
  }

  // service type toggle
  document.querySelectorAll('#svc-toggle button').forEach((b) => b.addEventListener('click', () => {
    serviceType = b.dataset.svc;
    document.querySelectorAll('#svc-toggle button').forEach((x) => x.classList.toggle('active', x === b));
    document.getElementById('guests-field').hidden = serviceType !== 'dinein';
    document.getElementById('dinein-note').hidden = serviceType !== 'dinein';
    document.getElementById('slot-label').textContent = serviceType === 'dinein' ? tt('Ankomsttid') : tt('Avhämtningstid');
    selTime = null;
    loadSlots();
    requestQuote(); // VAT and offers depend on take-away vs eat-here
  }));
  document.getElementById('f-guests').addEventListener('change', () => { selTime = null; loadSlots(); });

  // ---------- checkout ----------
  function showError(msg) {
    const el = document.getElementById('form-error');
    el.textContent = msg; el.classList.add('show');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  document.getElementById('checkout').addEventListener('submit', async (e) => {
    e.preventDefault();
    document.getElementById('form-error').classList.remove('show');
    if (!cart.length) return showError('Varukorgen är tom.');
    if (!selDay || !selTime) return showError('Välj en avhämtningstid.');
    const btn = document.getElementById('submit-btn');
    btn.disabled = true; btn.textContent = 'Skickar …';
    try {
      const payRadio = document.querySelector('input[name="paymethod"]:checked');
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: document.getElementById('f-name').value,
          phone: document.getElementById('f-phone').value,
          email: document.getElementById('f-email').value,
          note: document.getElementById('f-note').value,
          pickupDate: selDay,
          pickupTime: selTime,
          items: cart,
          serviceType,
          guests: serviceType === 'dinein' ? document.getElementById('f-guests').value : undefined,
          paymentMethod: (CONFIG.onlinePayment || CONFIG.swish) && payRadio ? payRadio.value : 'pickup',
          coupon: codes.coupon, giftCard: codes.giftCard, tip: tipAmount(),
          usePoints: document.getElementById('f-bonus').checked,
          newsletter: document.getElementById('f-news').checked,
          // on a phone the Swish app is opened directly with the amount; elsewhere the request is pushed to the number
          swishFlow: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'app' : 'push',
          lang: window.I18N ? window.I18N.lang : 'sv',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Något gick fel — försök igen.');
      // Keep the cart until the payment is actually done: if the customer backs out of
      // Stripe (or just wanted to look), /bestall still has their dishes. The
      // confirmation page clears it.
      if (!data.payUrl) { cart = []; persist(); }
      const orderPage = `/order?id=${encodeURIComponent(data.id)}&token=${encodeURIComponent(data.token)}`;
      if (data.swishToken) {
        // open the Swish app with the amount filled in (the customer approves with BankID); Swish sends them back
        // to the order page, and if the app is not installed the page is shown anyway a moment later
        const back = location.origin + orderPage;
        setTimeout(() => { location.href = orderPage; }, 1500);
        location.href = `swish://paymentrequest?token=${encodeURIComponent(data.swishToken)}&callbackurl=${encodeURIComponent(back)}`;
        return;
      }
      // online payment: hand over to Stripe's hosted checkout; otherwise straight to confirmation
      location.href = data.payUrl || orderPage;
    } catch (err) {
      showError(err.message);
      btn.disabled = false; btn.textContent = 'Skicka beställning';
      loadSlots(); // times may have expired while typing
    }
  });

  // mobile cart sheet
  const bar = document.getElementById('cartbar');
  const cartEl = document.getElementById('cart');
  // keep the sticky cart reachable: when it is taller than the window, let it scroll with the page
  // until its bottom is in view (negative sticky top), instead of hiding the bottom off-screen
  const placeCart = () => {
    const room = window.innerHeight - cartEl.offsetHeight - 16;
    cartEl.style.setProperty('--cart-top', Math.min(120, room) + 'px');
  };
  if ('ResizeObserver' in window) new ResizeObserver(placeCart).observe(cartEl);
  window.addEventListener('resize', placeCart);
  placeCart();
  function toggleSheet() {
    const open = cartEl.classList.toggle('sheet-open');
    let scrim = document.querySelector('.sheet-scrim');
    if (open && !scrim) {
      scrim = document.createElement('div');
      scrim.className = 'sheet-scrim';
      scrim.addEventListener('click', toggleSheet);
      document.body.appendChild(scrim);
    } else if (!open && scrim) scrim.remove();
  }
  bar.addEventListener('click', toggleSheet);
  bar.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') toggleSheet(); });

  // ---------- boot ----------
  fetch('/api/config').then((r) => r.json()).then((cfg) => {
    CONFIG = cfg;
    EXTRAS = cfg.extras || null;
    renderTips(); renderSuggestions(); requestQuote();
    if (cfg.orderingPaused) {
      const en = window.I18N && window.I18N.lang === 'en';
      const msg = (en && cfg.pauseMessage_en) || cfg.pauseMessage || (en ? 'We are not taking online orders right now — please call us on 031-83 17 86.' : 'Vi tar inte emot beställningar online just nu — ring oss gärna på 031-83 17 86.');
      const box = document.getElementById('order-paused');
      if (box) { box.textContent = msg; box.hidden = false; }
      const co = document.getElementById('checkout'); if (co) co.hidden = true; // hide the cart/checkout form
    }
    const anyOnline = cfg.onlinePayment || cfg.swish;
    document.getElementById('pay-field').hidden = !anyOnline;
    // web orders are paid on the website unless the owner allows paying in the restaurant
    const atRestaurant = document.querySelector('input[name="paymethod"][value="pickup"]');
    if (atRestaurant) atRestaurant.closest('label').hidden = !cfg.payAtRestaurant;
    if (anyOnline && !cfg.payAtRestaurant) {
      const e2 = window.I18N && window.I18N.lang === 'en';
      const lead = document.querySelector('[data-i18n="order.lead"]'); const note = document.querySelector('[data-i18n="order.paynote"]');
      if (lead) { lead.removeAttribute('data-i18n'); const ways = cfg.swish ? (e2 ? 'card, Apple Pay, Google Pay or Swish' : 'kort, Apple Pay, Google Pay eller Swish') : (e2 ? 'card, Apple Pay or Google Pay' : 'kort, Apple Pay eller Google Pay'); // name Swish only when it is switched on
        lead.textContent = e2 ? `Add dishes, choose a pickup time and pay securely online by ${ways}. Earliest pickup 40 minutes after ordering.` : `Lägg till rätter, välj avhämtningstid och betala säkert online med ${ways}. Tidigast avhämtning 40 minuter efter beställning.`; }
      if (note) { note.removeAttribute('data-i18n'); note.textContent = e2 ? 'You get an order confirmation and receipt by email. Show your order number when you pick up.' : 'Du får orderbekräftelse och kvitto via e-post. Visa beställningsnumret när du hämtar.'; }
      const btn = document.getElementById('submit-btn'); if (btn) btn.textContent = e2 ? 'Go to payment' : 'Gå till betalning';
    }
    document.getElementById('pay-online').hidden = !cfg.onlinePayment;
    document.getElementById('pay-swish').hidden = !cfg.swish;
    // preselect the most local option: Swish first, then card, then in-restaurant
    const prefer = cfg.swish ? 'swish' : cfg.onlinePayment ? 'online' : 'pickup';
    const radio = document.querySelector(`input[name="paymethod"][value="${prefer}"]`);
    if (radio) radio.checked = true;
  }).catch(() => {});

  fetch('/api/menu').then((r) => r.json()).then((menu) => {
    MENU = menu;
    for (const c of menu.categories) for (const it of c.items) ITEM[it.id] = it;
    renderMenu(); renderCart();
    if (window.I18N) window.I18N.onChange(() => { renderMenu(); renderCart(); renderSlotDays(); renderTips(); renderSummary(); });
    return loadSlots();
  }).catch(() => {
    document.getElementById('order-menu').innerHTML =
      '<p class="muted">Beställningen är inte tillgänglig just nu — ring oss på <a href="tel:+4631831786">031-83 17 86</a> så hjälper vi dig direkt.</p>';
  });
  setInterval(loadSlots, 5 * 60 * 1000); // keep slot list fresh

  // logged-in customers: fill in their details and offer their bonus (the endpoint is absent or 401 for guests)
  fetch('/api/account/me').then((r) => (r.ok ? r.json() : null)).then((me) => {
    const a = me && (me.account || me.profile || me);
    if (!a || !a.id) {
      // not signed in: offer Google / Facebook sign-in (optional; guests order just the same)
      fetch('/api/account/providers').then((r) => (r.ok ? r.json() : null)).then((pr) => {
        if (!pr || !(pr.google || pr.facebook || pr.email)) return;
        const el = (id) => document.getElementById(id);
        if (window.I18N && window.I18N.lang === 'en') el('signin-text').textContent = 'Ordered before? Sign in and your details are filled in:';
        el('signin-google').hidden = !pr.google; el('signin-facebook').hidden = !pr.facebook; el('signin-sep').hidden = !(pr.google && pr.facebook);
        el('signin-email').hidden = !pr.email; el('signin-sep2').hidden = !(pr.email && (pr.google || pr.facebook));
        if (window.I18N && window.I18N.lang === 'en') el('signin-email').textContent = 'Email';
        el('signin-hint').hidden = false;
      }).catch(() => {});
      return;
    }
    ACCOUNT = a;
    const set = (id, v) => { const el = document.getElementById(id); if (el && !el.value && v) el.value = v; };
    set('f-name', a.name); set('f-phone', a.phone); set('f-email', a.email);
    requestQuote();
  }).catch(() => {});
})();
