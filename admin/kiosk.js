// Dashboard tab "Självbetjäning": switch on the ways to pay on the self-service screen and start it on a device.
(function () {
  'use strict';
  const A = window.IchibanAdmin; if (!A || !A.kit) return;
  const K = A.kit, esc = A.esc;
  const D = {
    tab: { sv: 'Självbetjäning', en: 'Self-service', zh: '自助点餐' },
    h: { sv: 'Självbetjäning på skärm', en: 'Self-service on a screen', zh: '屏幕自助点餐' },
    sub: { sv: 'En iPad eller annan skärm i restaurangen där gästen själv väljer Ta med eller Äta här, lägger sin beställning och betalar. Köket får beställningen direkt — ingen behöver stå i kassan.',
      en: 'An iPad or other screen in the restaurant where guests choose Take away or Eat here, place their order and pay. The kitchen gets the order straight away — nobody has to stand at the till.',
      zh: '餐厅里的 iPad 或其他屏幕：客人自己选择外带或堂食、下单并付款。厨房立即收到订单 — 不需要专人收银。' },
    phone: { sv: 'Betala med mobilen: gästen skannar en QR-kod och betalar med kort, Apple Pay eller Google Pay', en: 'Pay by phone: the guest scans a QR code and pays by card, Apple Pay or Google Pay', zh: '手机支付：客人扫描二维码，用银行卡、Apple Pay 或 Google Pay 付款' },
    phoneOff: { sv: 'Kräver att onlinebetalning (Stripe) är inkopplad.', en: 'Needs online payment (Stripe) to be connected.', zh: '需要先接通在线支付 (Stripe)。' },
    swish: { sv: 'Swish: en QR-kod med beloppet och {p} ({n}) ifyllt', en: 'Swish: a QR code with the amount and {p} ({n}) filled in', zh: 'Swish：二维码已填好金额和收款方 {p} ({n})' },
    swishNote: { sv: 'Swish talar inte om för systemet när pengarna kommit. Beställningen kommer till köket märkt ”kontrollera Swish” — titta i Swish-appen och markera den som betald.',
      en: 'Swish does not tell the system when the money has arrived. The order reaches the kitchen marked "check Swish" — look in the Swish app and mark it as paid.',
      zh: 'Swish 不会通知系统钱是否到账。订单到厨房时标有“检查 Swish”— 请在 Swish 应用中确认后标记为已付款。' },
    swishOff: { sv: 'Fyll först i företagets Swish-nummer under Inställningar → Företag.', en: 'First enter the company Swish number under Settings → Company.', zh: '请先在 设置 → 公司 中填写公司的 Swish 号码。' },
    counter: { sv: 'Betala i kassan: gästen får ett nummer och betalar hos personalen', en: 'Pay at the counter: the guest gets a number and pays the staff', zh: '柜台付款：客人拿到号码后向店员付款' },
    start: { sv: 'Starta på den här skärmen', en: 'Start on this screen', zh: '在此屏幕上启动' },
    start2: { sv: 'Tryck igen: skärmen loggas ut ur översikten', en: 'Tap again: this screen is logged out of the dashboard', zh: '再按一次：此屏幕将退出管理后台' },
    startHelp: { sv: 'Gör det här på surfplattan som gästerna ska använda. Den loggas ut ur översikten och visar bara beställningsskärmen. Lägg gärna till sidan på hemskärmen och slå på Guidad åtkomst (iPad) så att gästen inte kan lämna den.',
      en: 'Do this on the tablet the guests will use. It is logged out of the dashboard and shows only the ordering screen. Add the page to the home screen and switch on Guided Access (iPad) so guests cannot leave it.',
      zh: '请在客人使用的平板上操作。该设备会退出管理后台，只显示点餐界面。建议把页面添加到主屏幕，并开启“引导式访问”(iPad)，防止客人离开页面。' },
    stop: { sv: 'Stäng av alla skärmar', en: 'Switch off all screens', zh: '关闭所有屏幕' },
    stop2: { sv: 'Tryck igen: alla startade skärmar slutar ta emot beställningar', en: 'Tap again: every started screen stops taking orders', zh: '再按一次：所有已启动的屏幕将停止接单' },
    stopped: { sv: 'Alla skärmar är avstängda. Starta dem igen härifrån.', en: 'All screens are switched off. Start them again from here.', zh: '所有屏幕已关闭。可在此重新启动。' },
    saved: { sv: 'Sparat', en: 'Saved', zh: '已保存' },
  };
  const t = (k, vars) => String(A.tr(D[k]) || k).replace(/\{(\w+)\}/g, (_, v) => (vars && vars[v] != null ? vars[v] : ''));
  const call = async (path, body) => {
    const r = await fetch(path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'error');
    return d;
  };
  function twoTap(btn, armedText, fn) {
    if (btn.dataset.armed) { btn.dataset.armed = ''; return fn(); }
    const was = btn.textContent; btn.dataset.armed = '1'; btn.textContent = armedText;
    setTimeout(() => { if (btn.dataset.armed) { btn.dataset.armed = ''; btn.textContent = was; } }, 4000);
  }

  async function render(host) {
    host.innerHTML = '<div class="k-wrap"><div class="card"><p class="k-muted">…</p></div></div>';
    let c; try { c = await call('/api/admin/kiosk'); } catch (e) { return; }
    const hasSwish = String(c.swishNumber || '').length >= 8;
    host.innerHTML = `<div class="k-wrap">
      <div class="card"><div class="k-h">${t('h')}</div><p class="k-sub">${t('sub')}</p>
        <div class="k-form" id="ks-form">
          <label class="k-check"><input type="checkbox" name="payOnPhone" ${c.payOnPhone ? 'checked' : ''} ${c.onlinePayment ? '' : 'disabled'}> <span>${t('phone')}</span></label>
          ${c.onlinePayment ? '' : `<p class="k-sub" style="margin:-0.3rem 0 0 1.8rem">${t('phoneOff')}</p>`}
          <label class="k-check"><input type="checkbox" name="paySwish" ${c.paySwish && hasSwish ? 'checked' : ''} ${hasSwish ? '' : 'disabled'}> <span>${esc(t('swish', { p: c.payee, n: c.swishNumber || '—' }))}</span></label>
          <p class="k-sub" style="margin:-0.3rem 0 0 1.8rem">${hasSwish ? t('swishNote') : t('swishOff')}</p>
          <label class="k-check"><input type="checkbox" name="payAtCounter" ${c.payAtCounter ? 'checked' : ''}> <span>${t('counter')}</span></label>
        </div><p class="k-msg" id="ks-msg"></p></div>
      <div class="card"><p class="k-sub">${t('startHelp')}</p>
        <div style="display:flex;gap:0.6rem;flex-wrap:wrap"><button type="button" class="k-btn" id="ks-start">${t('start')}</button><button type="button" class="k-btn ghost" id="ks-stop">${t('stop')}</button></div></div></div>`;
    const msg = host.querySelector('#ks-msg');
    host.querySelector('#ks-form').addEventListener('change', async () => {
      try { await call('/api/admin/kiosk', K.values(host.querySelector('#ks-form'))); K.msg(msg, t('saved'), true); } catch (e) { K.msg(msg, e.message); }
    });
    const start = host.querySelector('#ks-start'), stop = host.querySelector('#ks-stop');
    start.addEventListener('click', () => twoTap(start, t('start2'), async () => {
      try { const r = await call('/api/admin/kiosk/start', {}); location.href = r.url; } catch (e) { K.msg(msg, e.message); }
    }));
    stop.addEventListener('click', () => twoTap(stop, t('stop2'), async () => {
      try { await call('/api/admin/kiosk', { stopAll: true }); K.msg(msg, t('stopped'), true); stop.textContent = t('stop'); } catch (e) { K.msg(msg, e.message); }
    }));
  }
  A.registerTab({ id: 'kiosk', label: D.tab, render });
})();
