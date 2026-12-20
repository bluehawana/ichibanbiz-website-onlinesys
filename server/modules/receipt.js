'use strict';
// The customer's receipt as a standalone page: /kvitto?id=<order>&token=<token>[&lang=sv|en]
// Linked from the confirmation email and the order page. "Download" is the browser's own Save as PDF
// (the page is laid out for A4 print), so there is no PDF library to maintain.
// A `lang` in the link also becomes the order's language, so later emails follow the customer's choice.
module.exports = function init(ctx) {
  const { esc, pad3 } = ctx;
  const company = () => ({ name: 'Ichiban Sushi', address: 'Södra Vägen 91, 412 63 Göteborg', phone: '031-83 17 86', email: 'info@ichiban.biz', orgNr: '', vatNr: '', ...Object.fromEntries(Object.entries(ctx.settings.company || {}).filter(([, v]) => v)) });

  function page(o, lang) {
    const en = lang === 'en';
    const c = company();
    const pp = ctx.priceParts(o);
    const dine = o.serviceType === 'dinein';
    const d = new Date(o.createdAt);
    const when = d.toLocaleString(en ? 'en-GB' : 'sv-SE', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const net = pp.subtotal - (pp.discount ? pp.discount.amount : 0) + pp.serviceFee - pp.vat; // tip carries no VAT and is not in the base
    const row = (a, b, cls) => `<tr class="${cls || ''}"><td>${a}</td><td class="r">${b}</td></tr>`;
    const payText = o.refunded ? (en ? 'Refunded' : 'Återbetald')
      : o.paid ? ({ online: en ? 'Paid by card' : 'Betald med kort', swish: en ? 'Paid with Swish' : 'Betald med Swish', giftcard: en ? 'Paid with gift card / bonus' : 'Betald med presentkort / bonus', cash: en ? 'Paid in cash' : 'Betald kontant', card: en ? 'Paid by card' : 'Betald med kort', 'swish-manual': en ? 'Paid with Swish' : 'Betald med Swish' }[o.paymentMethod] || (en ? 'Paid' : 'Betald'))
      : (en ? 'To be paid in the restaurant' : 'Betalas i restaurangen');
    const other = en ? 'sv' : 'en';
    const self = (l, extra) => `/kvitto?id=${encodeURIComponent(o.id)}&token=${encodeURIComponent(o.token)}&lang=${l}${extra || ''}`;
    return `<!doctype html><html lang="${en ? 'en' : 'sv'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${en ? 'Receipt' : 'Kvitto'} #${pad3(o.number)} — ${esc(c.name)}</title>
<style>
  body { font-family: -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color:#1d1a16; background:#f3efe8; margin:0; padding:24px 12px; line-height:1.45; }
  .sheet { background:#fff; max-width:640px; margin:0 auto; padding:36px 40px; border-radius:10px; box-shadow:0 8px 30px -18px rgba(0,0,0,.35); }
  .bar { max-width:640px; margin:0 auto 14px; display:flex; gap:10px; justify-content:space-between; flex-wrap:wrap; }
  .bar a, .bar button { font:inherit; font-size:14px; padding:9px 16px; border-radius:8px; border:1px solid #8a0018; background:#fff; color:#8a0018; text-decoration:none; cursor:pointer; }
  .bar button { background:#8a0018; color:#fff; }
  h1 { font-size:26px; margin:0; } .muted { color:#6d665c; font-size:13px; }
  .top { display:flex; justify-content:space-between; gap:20px; flex-wrap:wrap; border-bottom:2px solid #8a0018; padding-bottom:16px; margin-bottom:18px; }
  table { width:100%; border-collapse:collapse; font-size:14.5px; } td { padding:5px 0; vertical-align:top; } .r { text-align:right; white-space:nowrap; }
  .lines td { border-bottom:1px solid #ece6dc; } .sum td { padding-top:3px; padding-bottom:3px; }
  .total td { font-size:18px; font-weight:700; border-top:2px solid #1d1a16; padding-top:9px; }
  .vat { margin-top:18px; font-size:13px; } .vat th { text-align:left; font-weight:600; color:#6d665c; padding:4px 0; border-bottom:1px solid #ece6dc; } .vat th.r { text-align:right; }
  .foot { margin-top:22px; font-size:12.5px; color:#6d665c; border-top:1px solid #ece6dc; padding-top:12px; }
  @media print { body { background:#fff; padding:0; } .bar { display:none; } .sheet { box-shadow:none; border-radius:0; max-width:none; padding:0; } }
</style></head><body>
<div class="bar"><a href="${self(other)}">${en ? 'Visa på svenska' : 'View in English'}</a><button onclick="window.print()">${en ? 'Download / print (PDF)' : 'Ladda ner / skriv ut (PDF)'}</button></div>
<div class="sheet">
  <div class="top">
    <div><h1>${esc(c.name)}</h1><div class="muted">${esc(c.address)}<br>${esc(c.phone)} · ${esc(c.email)}${c.orgNr ? `<br>${en ? 'Org. no.' : 'Org.nr'} ${esc(c.orgNr)}` : ''}${c.vatNr ? ` · ${en ? 'VAT no.' : 'Momsreg.nr'} ${esc(c.vatNr)}` : ''}</div></div>
    <div style="text-align:right"><div style="font-size:20px;font-weight:700">${en ? 'Receipt' : 'Kvitto'} #${pad3(o.number)}</div><div class="muted">${esc(when)}<br>${en ? 'Ref.' : 'Ref.'} ${esc(o.id.slice(0, 8).toUpperCase())}</div></div>
  </div>
  <p style="margin:0 0 14px"><b>${esc(o.customer.name)}</b><br><span class="muted">${dine ? (en ? `Eat here · ${o.guests} guests · arrival` : `Ät här · ${o.guests} gäster · ankomst`) : (en ? 'Takeaway · pickup' : 'Ta med · avhämtning')} ${esc(o.pickup.date)} ${en ? 'at' : 'kl'} ${esc(o.pickup.time)}</span></p>
  <table class="lines">${o.lines.map((l) => row(`${l.qty} × ${esc(en && l.name_en ? l.name_en : l.name)}${l.option ? ' · ' + esc(l.option) : ''}<br><span class="muted">${l.unitPrice} kr</span>`, `${l.lineTotal} kr`)).join('')}</table>
  <table class="sum" style="margin-top:10px">
    ${pp.discount || pp.serviceFee || pp.tip ? row(en ? 'Subtotal' : 'Delsumma', pp.subtotal + ' kr') : ''}
    ${pp.discount ? row((en ? 'Discount' : 'Rabatt') + ' — ' + esc((en && pp.discount.label_en) || pp.discount.label || ''), '−' + pp.discount.amount + ' kr') : ''}
    ${pp.serviceFee ? row(esc(pp.serviceFeeLabel || (en ? 'Service fee' : 'Serviceavgift')), pp.serviceFee + ' kr') : ''}
    ${pp.tip ? row(en ? 'Tip (no VAT)' : 'Dricks (ingen moms)', pp.tip + ' kr') : ''}
    ${row(en ? 'Total' : 'Summa', o.total + ' kr', 'total')}
    ${pp.giftCard ? row((en ? 'Gift card ' : 'Presentkort ') + esc(pp.giftCard.code), '−' + pp.giftCard.amount + ' kr') : ''}
    ${pp.points ? row(en ? 'Bonus used' : 'Använd bonus', '−' + pp.points.value + ' kr') : ''}
    ${pp.giftCard || pp.points ? row(o.paid ? (en ? 'Charged' : 'Debiterat') : (en ? 'Left to pay' : 'Kvar att betala'), pp.due + ' kr') : ''}
  </table>
  <table class="vat"><tr><th>${en ? 'VAT rate' : 'Momssats'}</th><th class="r">${en ? 'Net' : 'Netto'}</th><th class="r">${en ? 'VAT' : 'Moms'}</th><th class="r">${en ? 'Incl. VAT' : 'Inkl. moms'}</th></tr>
    <tr><td>${pp.vatRate} % <span class="muted">(${dine ? (en ? 'served in the restaurant' : 'servering') : (en ? 'takeaway food' : 'livsmedel, ta med')})</span></td><td class="r">${net} kr</td><td class="r">${pp.vat} kr</td><td class="r">${net + pp.vat} kr</td></tr></table>
  <p style="margin:16px 0 0"><b>${esc(payText)}</b>${o.paymentIntent || o.swishPaymentRef ? ` <span class="muted">· ${esc(o.paymentIntent || o.swishPaymentRef)}</span>` : ''}</p>
  <div class="foot">${en ? 'Thank you for your order — welcome back!' : 'Tack för din beställning — välkommen åter!'} ${en ? 'Order status:' : 'Beställningsstatus:'} <a href="/order?id=${encodeURIComponent(o.id)}&token=${encodeURIComponent(o.token)}" style="color:#8a0018">${en ? 'follow your order' : 'följ din beställning'}</a></div>
</div>${''}
</body></html>`;
  }

  // A receipt is proof of a payment that stands. It exists only for an order that is paid and neither refunded nor
  // cancelled; the state is checked every time the page is opened, so a receipt link from an old mail stops giving
  // a receipt the moment the order is refunded. Otherwise: a notice with no amounts, no VAT, no company numbers,
  // and nothing to print. (A receipt for money that was paid back could be used for expenses or VAT.)
  const receiptState = (o) => (o.refunded ? 'refunded' : o.status === 'cancelled' ? 'cancelled' : !o.paid ? 'unpaid' : 'ok');
  function noReceipt(o, lang, state) {
    const en = lang === 'en';
    const text = {
      refunded: en ? 'This order was refunded. The money has been paid back, so there is no receipt.' : 'Beställningen är återbetald. Pengarna har betalats tillbaka, så det finns inget kvitto.',
      cancelled: en ? 'This order was cancelled. Nothing was charged, so there is no receipt.' : 'Beställningen är avbruten. Inget har debiterats, så det finns inget kvitto.',
      unpaid: en ? 'This order is not paid yet. The receipt is available here as soon as it is paid.' : 'Beställningen är inte betald ännu. Kvittot finns här så snart den är betald.',
    }[state];
    return `<!doctype html><html lang="${en ? 'en' : 'sv'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${en ? 'No receipt' : 'Inget kvitto'} — Ichiban Sushi</title>
<style>body{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:#1d1a16;background:#f3efe8;margin:0;padding:48px 16px;line-height:1.5}.box{background:#fff;max-width:520px;margin:0 auto;padding:32px;border-radius:10px;border-top:5px solid #8a0018}h1{font-size:22px;margin:0 0 10px}a{color:#8a0018}@media print{body{display:none}}</style></head><body>
<div class="box"><h1>${en ? 'No receipt for order' : 'Inget kvitto för beställning'} #${pad3(o.number)}</h1><p>${text}</p>
<p><a href="/order?id=${encodeURIComponent(o.id)}&token=${encodeURIComponent(o.token)}">${en ? 'Order status' : 'Beställningsstatus'}</a> · ${en ? 'Questions? Call' : 'Frågor? Ring'} 031-83 17 86</p></div></body></html>`;
  }

  return {
    receiptState,
    async route(req, res, url, p) {
      if (p !== '/kvitto' || req.method !== 'GET') return false;
      const o = ctx.orders.find((x) => x.id === url.searchParams.get('id'));
      if (!o || !ctx.timingEqual(url.searchParams.get('token') || '', o.token || '-')) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset="utf-8"><title>404</title><p style="font-family:sans-serif;padding:3em">Kvittot hittades inte. / Receipt not found. <a href="/">Ichiban Sushi</a>');
        return true;
      }
      const want = url.searchParams.get('lang');
      if ((want === 'en' || want === 'sv') && (o.lang !== want || o.mailLang !== want)) { o.lang = want; o.mailLang = want; ctx.saveOrders(); } // the customer's choice sticks for later emails
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      const state = receiptState(o);
      if (state !== 'ok') { res.end(noReceipt(o, want === 'en' || want === 'sv' ? want : (o.lang || 'sv'), state)); return true; }
      res.end(page(o, want === 'en' || want === 'sv' ? want : (o.lang || 'sv')));
      return true;
    },
  };
};
