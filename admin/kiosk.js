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
    reader: { sv: 'Kort i kortläsaren vid skärmen (kräver appen Ichiban Auto på surfplattan, inloggad i Zettle med en parad kortläsare)', en: 'Card on the reader at the screen (needs the Ichiban Auto app on the tablet, logged in to Zettle with a paired card reader)', zh: '在屏幕旁的读卡器刷卡（平板需安装 Ichiban Auto 应用，登录 Zettle 并配对读卡器）' },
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
    modeHuman: { sv: '🧑‍🍳 Personal i kassan', en: '🧑‍🍳 Staff at the counter', zh: '🧑‍🍳 人工收银' },
    modeAuto: { sv: '🤖 Autokassa — gästerna beställer och betalar själva', en: '🤖 Auto cashier — guests order and pay by themselves', zh: '🤖 自助收银 — 客人自己点餐付款' },
    modeHumanSub: { sv: 'Skärmen visar dagens tips och menyn. Gästerna beställer i kassan.', en: 'The screen shows the tip of the day and the menu. Guests order at the counter.', zh: '屏幕显示今日提示和菜单。客人在柜台点餐。' },
    modeAutoSub: { sv: 'Skärmen frågar först ”Ta med eller äta här?”. Beställningen kommer till köket när den är betald.', en: 'The screen first asks "Take away or eat here?". The order reaches the kitchen once it is paid.', zh: '屏幕先问“外带还是堂食？”。付款后订单进入厨房。' },
    toAuto: { sv: 'Starta autokassan', en: 'Start the auto cashier', zh: '启动自助收银' },
    toHuman: { sv: 'Tillbaka till personal i kassan', en: 'Back to staff at the counter', zh: '切换回人工收银' },
    noPay: { sv: 'Inget betalsätt är påslaget nedan — slå på minst ett först.', en: 'No way to pay is switched on below — switch on at least one first.', zh: '下面没有开启任何付款方式 — 请先开启至少一种。' },
    lunchH: { sv: 'Lunch på skärmen', en: 'Lunch on the screen', zh: '屏幕上的午餐价' },
    lunchSub: { sv: 'Under lunchtiden säljer skärmen rätterna nedan till lunchpris, och gästen väljer en dryck som ingår. Övrig tid gäller menyns vanliga priser. Hemsidan och appen påverkas inte.',
      en: 'During lunch the screen sells the dishes below at the lunch price, and the guest chooses one included drink. At other times the regular menu prices apply. The website and the app are not affected.',
      zh: '午餐时段，屏幕按下面的午餐价出售菜品，客人可选一杯附送的饮料。其他时间按菜单原价。网站和手机应用不受影响。' },
    lunchOn: { sv: 'Lunchpriser på skärmen', en: 'Lunch prices on the screen', zh: '在屏幕上使用午餐价' },
    lunchNow: { sv: 'Lunchpriserna gäller just nu.', en: 'Lunch prices apply right now.', zh: '现在正在使用午餐价。' },
    lunchNone: { sv: 'Inga lunchpriser är ifyllda ännu — fyll i dem nedan, annars händer inget.', en: 'No lunch prices are filled in yet — fill them in below, otherwise nothing happens.', zh: '还没有填写午餐价 — 请在下面填写，否则不会生效。' },
    from: { sv: 'Från', en: 'From', zh: '从' }, to: { sv: 'Till', en: 'To', zh: '到' },
    days: { sv: ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], zh: ['日', '一', '二', '三', '四', '五', '六'] },
    drinksH: { sv: 'Drycker till lunchen (gästen väljer en)', en: 'Drinks with lunch (the guest chooses one)', zh: '午餐饮料（客人选一杯）' },
    drinkKr: { sv: 'Övriga drycker till lunchen, pris i kr', en: 'Other drinks with lunch, price in kr', zh: '其他午餐饮料的价格（克朗）' },
    freeH: { sv: 'Av dem ingår gratis', en: 'Of these, included free', zh: '其中免费附送的' },
    pricesH: { sv: 'Lunchpris per rätt (kr) — lämna tomt för rätter som inte är lunch', en: 'Lunch price per dish (kr) — leave empty for dishes that are not lunch', zh: '每道菜的午餐价（克朗）— 非午餐菜品请留空' },
    regular: { sv: 'ord.', en: 'reg.', zh: '原价' },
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
    let c, menu; try { c = await call('/api/admin/kiosk'); menu = await call('/api/admin/menu'); } catch (e) { return; }
    const hasSwish = String(c.swishNumber || '').length >= 8;
    const canPay = (c.payOnPhone && c.onlinePayment) || (c.paySwish && hasSwish) || c.payAtCounter || c.payOnReader;
    const L = c.lunch, dayNames = A.tr(D.days);
    const drinkCat = menu.categories.find((x) => x.id === 'dryck');
    const hasPrices = Object.keys(L.prices).length > 0;
    host.innerHTML = `<div class="k-wrap">
      <div class="card" style="border:2px solid ${c.auto ? 'var(--ok)' : 'var(--line)'}"><div class="k-h">${t(c.auto ? 'modeAuto' : 'modeHuman')}</div><p class="k-sub">${t(c.auto ? 'modeAutoSub' : 'modeHumanSub')}</p>
        <button type="button" class="k-btn${c.auto ? ' ghost' : ''}" id="ks-mode" style="font-size:1.1rem;padding:0.9rem 1.4rem">${t(c.auto ? 'toHuman' : 'toAuto')}</button>
        <p class="k-msg${!c.auto && !canPay ? ' err' : ''}" id="ks-mode-msg">${!c.auto && !canPay ? t('noPay') : ''}</p></div>
      <div class="card"><div class="k-h">${t('h')}</div><p class="k-sub">${t('sub')}</p>
        <div class="k-form" id="ks-form">
          <label class="k-check"><input type="checkbox" name="payOnReader" ${c.payOnReader ? 'checked' : ''}> <span>${t('reader')}</span></label>
          <label class="k-check"><input type="checkbox" name="payOnPhone" ${c.payOnPhone ? 'checked' : ''} ${c.onlinePayment ? '' : 'disabled'}> <span>${t('phone')}</span></label>
          ${c.onlinePayment ? '' : `<p class="k-sub" style="margin:-0.3rem 0 0 1.8rem">${t('phoneOff')}</p>`}
          <label class="k-check"><input type="checkbox" name="paySwish" ${c.paySwish && hasSwish ? 'checked' : ''} ${hasSwish ? '' : 'disabled'}> <span>${esc(t('swish', { p: c.payee, n: c.swishNumber || '—' }))}</span></label>
          <p class="k-sub" style="margin:-0.3rem 0 0 1.8rem">${hasSwish ? t('swishNote') : t('swishOff')}</p>
          <label class="k-check"><input type="checkbox" name="payAtCounter" ${c.payAtCounter ? 'checked' : ''}> <span>${t('counter')}</span></label>
        </div><p class="k-msg" id="ks-msg"></p></div>
      <div class="card"><p class="k-sub">${t('startHelp')}</p>
        <div style="display:flex;gap:0.6rem;flex-wrap:wrap"><button type="button" class="k-btn" id="ks-start">${t('start')}</button><button type="button" class="k-btn ghost" id="ks-stop">${t('stop')}</button></div></div>
      <div class="card"><div class="k-h">${t('lunchH')}</div><p class="k-sub">${t('lunchSub')}</p>
        <div class="k-form" id="kl-form">
          <label class="k-check"><input type="checkbox" id="kl-on" ${L.enabled ? 'checked' : ''}> <span>${t('lunchOn')}</span></label>
          <div class="k-row"><label>${t('from')}<input type="time" id="kl-from" value="${esc(L.from)}"></label><label>${t('to')}<input type="time" id="kl-to" value="${esc(L.to)}"></label></div>
          <div style="display:flex;gap:0.9rem;flex-wrap:wrap">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="k-check"><input type="checkbox" data-day="${d}" ${L.days.includes(d) ? 'checked' : ''}> <span>${esc(dayNames[d])}</span></label>`).join('')}</div>
          <label style="display:flex;align-items:center;gap:0.6rem;margin-top:0.6rem"><span>${t('drinkKr')}</span><input type="number" inputmode="numeric" min="0" max="999" id="kl-drink" value="${esc(String(L.drinkPrice))}" style="width:6rem"></label>
          <p class="k-sub" style="margin:0.6rem 0 0.2rem"><b>${t('drinksH')}</b></p>
          <div style="display:flex;gap:0.3rem 1.1rem;flex-wrap:wrap">${(drinkCat ? drinkCat.items : []).map((it) => `<label class="k-check"><input type="checkbox" data-drink="${esc(it.id)}" ${L.drinks.includes(it.id) ? 'checked' : ''}> <span>${esc(it.name)}</span></label>`).join('')}</div>
          <p class="k-sub" style="margin:0.6rem 0 0.2rem"><b>${t('freeH')}</b></p>
          <div style="display:flex;gap:0.3rem 1.1rem;flex-wrap:wrap">${(drinkCat ? drinkCat.items : []).filter((it) => L.drinks.includes(it.id)).map((it) => `<label class="k-check"><input type="checkbox" data-free="${esc(it.id)}" ${L.freeDrinks.includes(it.id) ? 'checked' : ''}> <span>${esc(it.name)}</span></label>`).join('')}</div>
          <p class="k-sub" style="margin:0.8rem 0 0.2rem"><b>${t('pricesH')}</b></p>
          ${menu.categories.filter((cat) => cat.id !== 'dryck' && cat.items.length).map((cat) => `<details ${cat.items.some((it) => L.prices[it.id] != null) ? 'open' : ''}><summary style="cursor:pointer;padding:0.35rem 0;font-weight:700">${esc(cat.name)}</summary>
            ${cat.items.map((it) => `<label style="display:flex;align-items:center;gap:0.6rem;padding:0.2rem 0"><span style="flex:1">${esc(it.name)} <span class="k-muted">(${t('regular')} ${it.price} kr)</span></span><input type="number" inputmode="numeric" min="1" max="99999" data-lunch="${esc(it.id)}" value="${L.prices[it.id] != null ? L.prices[it.id] : ''}" style="width:6rem"></label>`).join('')}</details>`).join('')}
        </div><p class="k-msg${L.active ? ' ok' : hasPrices ? '' : ' err'}" id="kl-msg">${L.active ? t('lunchNow') : hasPrices ? '' : t('lunchNone')}</p></div></div>`;
    const msg = host.querySelector('#ks-msg');
    host.querySelector('#ks-mode').addEventListener('click', async () => {
      try { await call('/api/admin/kiosk/mode', { auto: !c.auto }); render(host); } catch (e) { K.msg(host.querySelector('#ks-mode-msg'), e.message); }
    });
    const lf = host.querySelector('#kl-form'), lmsg = host.querySelector('#kl-msg');
    lf.addEventListener('change', async (e) => {
      const body = {};
      if (e.target.dataset.lunch) body.prices = { [e.target.dataset.lunch]: e.target.value.trim() === '' ? null : e.target.value };
      else if (e.target.dataset.free) body.freeDrinks = [...lf.querySelectorAll('[data-free]')].filter((x) => x.checked).map((x) => x.dataset.free);
      else if (e.target.id === 'kl-drink') body.drinkPrice = e.target.value.trim() === '' ? 0 : e.target.value;
      else if (e.target.dataset.drink) body.drinks = [...lf.querySelectorAll('[data-drink]')].filter((x) => x.checked).map((x) => x.dataset.drink);
      else Object.assign(body, { enabled: lf.querySelector('#kl-on').checked, from: lf.querySelector('#kl-from').value, to: lf.querySelector('#kl-to').value, days: [...lf.querySelectorAll('[data-day]')].filter((x) => x.checked).map((x) => Number(x.dataset.day)) });
      try { await call('/api/admin/kiosk/lunch', body); K.msg(lmsg, t('saved'), true); } catch (err) { K.msg(lmsg, err.message); }
    });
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
