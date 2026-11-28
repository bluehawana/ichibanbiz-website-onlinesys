// /presentkort: buy a gift card (Stripe checkout), show the code after payment, check a balance.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const en = () => window.I18N && window.I18N.lang === 'en';
  const q = new URLSearchParams(location.search);
  let amount = 300;

  // amount buttons
  $('gc-amounts').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    amount = Number(b.dataset.a); $('gc-custom').value = '';
    $('gc-amounts').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
  }));
  $('gc-custom').addEventListener('input', (e) => {
    const n = parseInt(e.target.value, 10);
    if (n > 0) { amount = n; $('gc-amounts').querySelectorAll('button').forEach((x) => x.classList.remove('active')); }
  });

  function notice(text) { const n = $('gc-notice'); n.textContent = text; n.hidden = !text; }

  // back from Stripe: show the code as soon as the payment is confirmed
  async function showPurchased(id, token, tries) {
    try {
      const r = await fetch(`/api/giftcards/status?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`);
      const d = await r.json();
      if (r.ok && d.status === 'active') {
        $('gc-form').hidden = true; $('gc-done').hidden = false; notice('');
        $('gc-code').textContent = d.code;
        $('gc-done-info').textContent = en() ? `${d.amount} kr · valid until ${d.expiresAt}. The code has also been sent by email.` : `${d.amount} kr · giltigt till ${d.expiresAt}. Koden har också skickats med e-post.`;
        return;
      }
      if (r.ok && tries > 0) { notice(en() ? 'Confirming your payment …' : 'Bekräftar betalningen …'); return setTimeout(() => showPurchased(id, token, tries - 1), 2500); }
    } catch { /* fall through */ }
    notice(en() ? 'We could not confirm the payment yet. If you were charged, the code arrives by email shortly.' : 'Vi kunde inte bekräfta betalningen ännu. Om beloppet har dragits kommer koden med e-post inom kort.');
  }

  fetch('/api/config').then((r) => r.json()).then((cfg) => {
    const online = cfg.extras && cfg.extras.giftCards && cfg.extras.giftCards.buyOnline;
    if (q.get('id') && q.get('token')) { showPurchased(q.get('id'), q.get('token'), 12); history.replaceState(null, '', location.pathname); return; }
    $('gc-form').hidden = !online; $('gc-instore').hidden = !!online;
    if (q.get('cancelled')) { notice(en() ? 'Payment cancelled. Nothing has been charged.' : 'Betalningen avbröts. Inget har dragits.'); history.replaceState(null, '', location.pathname); }
  }).catch(() => { $('gc-instore').hidden = false; });

  $('gc-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('gc-error'); err.classList.remove('show');
    const btn = $('gc-submit'); btn.disabled = true;
    try {
      const res = await fetch('/api/giftcards/buy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        amount, buyerName: $('gc-buyer').value, buyerEmail: $('gc-email').value, recipientName: $('gc-rname').value, recipientEmail: $('gc-remail').value,
        message: $('gc-msg').value, lang: en() ? 'en' : 'sv' }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Något gick fel — försök igen.');
      location.href = data.payUrl;
    } catch (ex) { err.textContent = ex.message; err.classList.add('show'); btn.disabled = false; }
  });

  $('bal-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('bal-out'); out.textContent = '…';
    try {
      const res = await fetch('/api/giftcards/balance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('bal-code').value }) });
      const d = await res.json();
      out.textContent = res.ok ? (en() ? `Balance: ${d.balance} kr` : `Saldo: ${d.balance} kr`) + (d.expiresAt ? (en() ? ` · valid until ${d.expiresAt}` : ` · giltigt till ${d.expiresAt}`) : '') : (d.error || '—');
    } catch { out.textContent = '—'; }
  });
})();
