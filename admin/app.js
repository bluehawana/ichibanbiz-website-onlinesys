// Ichiban Kök — kitchen dashboard.
// New orders arrive over SSE and ring a repeating alarm until every one is accepted.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad3 = (n) => { const s = String(n); return s.length >= 3 ? s : ('000' + s).slice(-3); }; // 3-digit ticket

  // ---------------- languages: staff pick SV / EN / 中文 (remembered on this device) ----------------
  const L = {
    sv: {
      title: 'Ichiban Kök', 'login.hint': 'Ange PIN-kod för att se beställningar', 'login.btn': 'Logga in', 'login.err': 'Fel PIN-kod.',
      'tab.orders': 'Beställningar', 'col.new': 'Nya', 'col.accepted': 'Tillagas', 'col.ready': 'Klara att hämta', 'col.done': 'Utlämnade', 'col.none': 'Inga just nu', 'tab.bookings': 'Bokningar', 'tab.hours': 'Öppettider', conn: 'Anslutning',
      'empty.orders': 'Inga beställningar ännu idag.', 'empty.bookings': 'Inga bokningar.',
      'st.new': 'NY', 'st.accepted': 'Accepterad', 'st.ready': 'Klar', 'st.done': 'Uthämtad', 'st.cancelled': 'Avbruten', 'st.refunded': 'Återbetald',
      'bst.new': 'NY', 'bst.confirmed': 'Bekräftad', 'bst.cancelled': 'Avvisad',
      'btn.accept': '✓ Acceptera', 'btn.decline': 'Avvisa', 'btn.ready': '🍣 Maten är klar', 'btn.cancel': 'Avbryt', 'btn.done': '✓ Uthämtad', 'btn.confirm': '✓ Bekräfta',
      'btn.refund': '↩ Återbetala', 'btn.refund2': 'Tryck igen: återbetala hela beloppet',
      'card.dinein': '🍽 ÄT HÄR · {n} gäster · ankomst {t}', 'card.pickup': '📦 Hämtas {t}', 'card.table': 'Bord reserverat automatiskt — duka och servera vid ankomst',
      'card.received': 'inkom {t}', 'card.paid': '✓ BETALD ONLINE', 'card.unpaid': 'Betalas vid avhämtning',
      'bk.guests': '{n} gäster', 'bk.at': '{d} kl {t}',
      'ntf.order': 'Ny beställning #{n}', 'ntf.orderBody': '{l} rader · {sum} kr · hämtas {t}', 'ntf.booking': 'Ny bordsbokning', 'ntf.bookingBody': '{n} gäster · {d} kl {t}',
      'doc.order': '🔔 NY BESTÄLLNING — Ichiban Kök', 'doc.booking': '🔔 NY BOKNING — Ichiban Kök', 'doc.idle': 'Ichiban Kök — beställningar',
      'hot.kitchen': 'Varmkök',
      'btn.print': '🖨 Skriv ut', 'auto.print': 'Autoutskrift', 'card.pickupWord': 'Hämtas',
      'pause.title': 'Onlinebeställningar och bordsbokning', 'tab.menu': 'Meny', 'menu.search': 'Sök rätt…', 'menu.inStock': 'I lager', 'menu.soldOut': 'Slut', 'menu.show': 'Visa', 'menu.hide': 'Dölj', 'pause.on': 'Tar emot beställningar och bokningar', 'pause.off': 'Stängt online — inga beställningar eller bokningar', 'pause.btnPause': 'Stäng online nu', 'pause.btnResume': 'Öppna igen', 'pause.msg': 'Meddelande till kunderna (valfritt)', 'pause.ph': 't.ex. Vi har mycket att göra — öppnar för beställningar igen snart!',
      'tab.history': 'Historik', 'hist.search': 'Sök nummer, namn, telefon…', 'hist.all': 'Alla', 'hist.none': 'Inga ordrar hittades.',
      'd.placed': 'Lagd', 'd.items': 'Varor', 'd.payment': 'Betalning', 'd.subtotal': 'Delsumma', 'd.vat': 'varav moms ({r} %)', 'd.discount': 'Rabatt', 'd.fee': 'Serviceavgift', 'd.tip': 'Dricks', 'd.gift': 'Presentkort', 'd.bonus': 'Använd bonus', 'd.due': 'Kvar att betala', 'pm.giftcard': 'Presentkort / bonus', 'pm.cash': 'Kontant', 'pm.card': 'Kort (terminal)', 'pm.swish-manual': 'Swish i kassan', 'src.pos': 'Kassa', 'src.manual': 'Telefonorder', 'btn.wa': 'WhatsApp', 'd.total': 'Totalt', 'd.paidAmt': 'Betalt belopp', 'd.paidWith': 'Betalt med', 'd.ref': 'Betalnings-ID', 'd.unpaidNote': 'Betalas vid avhämtning', 'd.contact': 'Kontakt', 'd.delivery': 'Leverans', 'd.address': 'Adress', 'd.activity': 'Orderhändelser', 'd.guests': 'gäster', 'd.eathere': 'Ät här', 'd.pickup': 'Avhämtning',
      'pm.online': 'Kort · Apple Pay · Google Pay', 'pm.swish': 'Swish', 'pm.pickup': 'I restaurangen',
      'ev.created': 'Order mottagen', 'ev.awaiting_payment': 'Väntar på betalning', 'ev.paid': 'Betald', 'ev.new': 'Betald', 'ev.accepted': 'Accepterad', 'ev.ready': 'Klar för avhämtning', 'ev.done': 'Uthämtad', 'ev.cancelled': 'Avbruten', 'ev.refunded': 'Återbetald',
      'sound.btn': '🔔 Aktivera larmljud', 'sound.p': 'Tryck en gång så att surfplattan/telefonen får spela larm när nya beställningar kommer in. Lägg gärna till sidan på hemskärmen.',
      'h.title': 'Stäng restaurangen', 'h.desc': 'En dag eller en period. Inga beställningar eller bokningar tas emot de dagarna, och kunderna får ett meddelande på hemsidan.',
      'h.from': 'Från', 'h.to': 'Till', 'h.msg': 'Meddelande till kunderna (svenska)', 'h.msgEn': 'Message in English (optional)',
      'h.ph': 't.ex. Semesterstängt – vi ses igen den 12 augusti!', 'h.phEn': 'e.g. Closed for holidays – back on 12 August!',
      'h.quick': 'Snabbval, helgdagar', 'h.add': 'Lägg till stängning', 'h.planned': 'Planerade stängningar', 'h.none': 'Inga planerade stängningar. Ordinarie öppettider gäller.',
      'h.closed': 'Stängt {r}', 'h.remove': 'Ta bort', 'h.confirm': 'Ta bort stängningen och öppna som vanligt?', 'err': 'Något gick fel.',
    },
    en: {
      title: 'Ichiban Kitchen', 'login.hint': 'Enter the PIN to see orders', 'login.btn': 'Log in', 'login.err': 'Wrong PIN.',
      'tab.orders': 'Orders', 'col.new': 'New', 'col.accepted': 'In progress', 'col.ready': 'Ready for pickup', 'col.done': 'Handed over', 'col.none': 'None right now', 'tab.bookings': 'Bookings', 'tab.hours': 'Opening hours', conn: 'Connection',
      'empty.orders': 'No orders yet today.', 'empty.bookings': 'No bookings.',
      'st.new': 'NEW', 'st.accepted': 'Accepted', 'st.ready': 'Ready', 'st.done': 'Picked up', 'st.cancelled': 'Cancelled', 'st.refunded': 'Refunded',
      'bst.new': 'NEW', 'bst.confirmed': 'Confirmed', 'bst.cancelled': 'Declined',
      'btn.accept': '✓ Accept', 'btn.decline': 'Decline', 'btn.ready': '🍣 Food is ready', 'btn.cancel': 'Cancel', 'btn.done': '✓ Picked up', 'btn.confirm': '✓ Confirm',
      'btn.refund': '↩ Refund', 'btn.refund2': 'Tap again: refund the full amount',
      'card.dinein': '🍽 DINE IN · {n} guests · arrives {t}', 'card.pickup': '📦 Pickup {t}', 'card.table': 'Table reserved automatically — set it and serve on arrival',
      'card.received': 'received {t}', 'card.paid': '✓ PAID ONLINE', 'card.unpaid': 'Pays at pickup',
      'bk.guests': '{n} guests', 'bk.at': '{d} at {t}',
      'ntf.order': 'New order #{n}', 'ntf.orderBody': '{l} lines · {sum} kr · pickup {t}', 'ntf.booking': 'New table booking', 'ntf.bookingBody': '{n} guests · {d} at {t}',
      'doc.order': '🔔 NEW ORDER — Ichiban Kitchen', 'doc.booking': '🔔 NEW BOOKING — Ichiban Kitchen', 'doc.idle': 'Ichiban Kitchen — orders',
      'hot.kitchen': 'Hot kitchen',
      'btn.print': '🖨 Print', 'auto.print': 'Auto-print', 'card.pickupWord': 'Pickup',
      'pause.title': 'Online orders and table bookings', 'tab.menu': 'Menu', 'menu.search': 'Search dish…', 'menu.inStock': 'In stock', 'menu.soldOut': 'Sold out', 'menu.show': 'Show', 'menu.hide': 'Hide', 'pause.on': 'Accepting orders and bookings', 'pause.off': 'Closed online — no orders or bookings', 'pause.btnPause': 'Close online now', 'pause.btnResume': 'Open again', 'pause.msg': 'Message to customers (optional)', 'pause.ph': 'e.g. We are very busy — back to taking orders soon!',
      'tab.history': 'History', 'hist.search': 'Search number, name, phone…', 'hist.all': 'All', 'hist.none': 'No orders found.',
      'd.placed': 'Placed', 'd.items': 'Items', 'd.payment': 'Payment', 'd.subtotal': 'Subtotal', 'd.vat': 'incl. VAT ({r}%)', 'd.discount': 'Discount', 'd.fee': 'Service fee', 'd.tip': 'Tip', 'd.gift': 'Gift card', 'd.bonus': 'Bonus used', 'd.due': 'Left to pay', 'pm.giftcard': 'Gift card / bonus', 'pm.cash': 'Cash', 'pm.card': 'Card (terminal)', 'pm.swish-manual': 'Swish at the counter', 'src.pos': 'Till', 'src.manual': 'Phone order', 'btn.wa': 'WhatsApp', 'd.total': 'Total', 'd.paidAmt': 'Amount paid', 'd.paidWith': 'Paid with', 'd.ref': 'Payment ID', 'd.unpaidNote': 'Pays at pickup', 'd.contact': 'Contact', 'd.delivery': 'Delivery', 'd.address': 'Address', 'd.activity': 'Order activity', 'd.guests': 'guests', 'd.eathere': 'Eat here', 'd.pickup': 'Pickup',
      'pm.online': 'Card · Apple Pay · Google Pay', 'pm.swish': 'Swish', 'pm.pickup': 'In the restaurant',
      'ev.created': 'Order received', 'ev.awaiting_payment': 'Awaiting payment', 'ev.paid': 'Paid', 'ev.new': 'Paid', 'ev.accepted': 'Accepted', 'ev.ready': 'Ready for pickup', 'ev.done': 'Picked up', 'ev.cancelled': 'Cancelled', 'ev.refunded': 'Refunded',
      'sound.btn': '🔔 Enable alarm sound', 'sound.p': 'Tap once so this tablet/phone is allowed to play the alarm when new orders come in. Add the page to the home screen.',
      'h.title': 'Close the restaurant', 'h.desc': 'One day or a period. No orders or bookings are taken on those days, and customers see a notice on the website.',
      'h.from': 'From', 'h.to': 'To', 'h.msg': 'Message to customers (Swedish)', 'h.msgEn': 'Message in English (optional)',
      'h.ph': 'e.g. Semesterstängt – vi ses igen den 12 augusti!', 'h.phEn': 'e.g. Closed for holidays – back on 12 August!',
      'h.quick': 'Quick picks, holidays', 'h.add': 'Add closure', 'h.planned': 'Planned closures', 'h.none': 'No planned closures. Regular hours apply.',
      'h.closed': 'Closed {r}', 'h.remove': 'Remove', 'h.confirm': 'Remove this closure and open as usual?', 'err': 'Something went wrong.',
    },
    zh: {
      title: 'Ichiban 厨房', 'login.hint': '输入 PIN 码查看订单', 'login.btn': '登录', 'login.err': 'PIN 码错误。',
      'tab.orders': '订单', 'col.new': '新订单', 'col.accepted': '制作中', 'col.ready': '待取餐', 'col.done': '已取餐', 'col.none': '暂无', 'tab.bookings': '预订', 'tab.hours': '营业时间', conn: '连接',
      'empty.orders': '今天还没有订单。', 'empty.bookings': '没有预订。',
      'st.new': '新', 'st.accepted': '已接单', 'st.ready': '已做好', 'st.done': '已取餐', 'st.cancelled': '已取消', 'st.refunded': '已退款',
      'bst.new': '新', 'bst.confirmed': '已确认', 'bst.cancelled': '已拒绝',
      'btn.accept': '✓ 接单', 'btn.decline': '拒绝', 'btn.ready': '🍣 餐已做好', 'btn.cancel': '取消', 'btn.done': '✓ 已取餐', 'btn.confirm': '✓ 确认',
      'btn.refund': '↩ 退款', 'btn.refund2': '再按一次：全额退款',
      'card.dinein': '🍽 堂食 · {n} 人 · 到店 {t}', 'card.pickup': '📦 取餐 {t}', 'card.table': '已自动预留餐桌 — 客人到店后布置并上菜',
      'card.received': '下单 {t}', 'card.paid': '✓ 已在线支付', 'card.unpaid': '取餐时付款',
      'bk.guests': '{n} 人', 'bk.at': '{d} {t}',
      'ntf.order': '新订单 #{n}', 'ntf.orderBody': '{l} 项 · {sum} kr · 取餐 {t}', 'ntf.booking': '新预订', 'ntf.bookingBody': '{n} 人 · {d} {t}',
      'doc.order': '🔔 新订单 — Ichiban 厨房', 'doc.booking': '🔔 新预订 — Ichiban 厨房', 'doc.idle': 'Ichiban 厨房 — 订单',
      'hot.kitchen': '热厨',
      'btn.print': '🖨 打印', 'auto.print': '自动打印', 'card.pickupWord': '取餐',
      'pause.title': '在线订单和订位', 'tab.menu': '菜单', 'menu.search': '搜索菜品…', 'menu.inStock': '有货', 'menu.soldOut': '售罄', 'menu.show': '显示', 'menu.hide': '隐藏', 'pause.on': '正在接单和订位', 'pause.off': '已关闭 — 不接在线订单和订位', 'pause.btnPause': '立即关闭在线', 'pause.btnResume': '重新开放', 'pause.msg': '给顾客的信息（可选）', 'pause.ph': '例如：我们很忙 — 稍后恢复接单！',
      'tab.history': '历史', 'hist.search': '搜索编号、姓名、电话…', 'hist.all': '全部', 'hist.none': '未找到订单。',
      'd.placed': '下单', 'd.items': '商品', 'd.payment': '付款', 'd.subtotal': '小计', 'd.vat': '含增值税 ({r}%)', 'd.discount': '折扣', 'd.fee': '服务费', 'd.tip': '小费', 'd.gift': '礼品卡', 'd.bonus': '已用积分', 'd.due': '待付', 'pm.giftcard': '礼品卡 / 积分', 'pm.cash': '现金', 'pm.card': '刷卡 (POS机)', 'pm.swish-manual': '柜台 Swish', 'src.pos': '收银', 'src.manual': '电话订单', 'btn.wa': 'WhatsApp', 'd.total': '合计', 'd.paidAmt': '已付金额', 'd.paidWith': '付款方式', 'd.ref': '付款编号', 'd.unpaidNote': '取餐时付款', 'd.contact': '联系', 'd.delivery': '取餐方式', 'd.address': '地址', 'd.activity': '订单记录', 'd.guests': '人', 'd.eathere': '堂食', 'd.pickup': '取餐',
      'pm.online': '银行卡 · Apple Pay · Google Pay', 'pm.swish': 'Swish', 'pm.pickup': '在餐厅',
      'ev.created': '已收到订单', 'ev.awaiting_payment': '等待付款', 'ev.paid': '已付款', 'ev.new': '已付款', 'ev.accepted': '已接单', 'ev.ready': '可取餐', 'ev.done': '已取餐', 'ev.cancelled': '已取消', 'ev.refunded': '已退款',
      'sound.btn': '🔔 开启提示音', 'sound.p': '点击一次，新订单到达时平板/手机才能播放提示音。建议把此页面添加到主屏幕。',
      'h.title': '关闭餐厅', 'h.desc': '一天或一段时间。这些日子不接受订单和预订，顾客会在网站上看到通知。',
      'h.from': '开始', 'h.to': '结束', 'h.msg': '给顾客的信息（瑞典语）', 'h.msgEn': '英文信息（可选）',
      'h.ph': '例如 Semesterstängt – vi ses igen den 12 augusti!', 'h.phEn': '例如 Closed for holidays – back on 12 August!',
      'h.quick': '快速选择节假日', 'h.add': '添加停业', 'h.planned': '计划停业', 'h.none': '没有计划停业。按正常营业时间。',
      'h.closed': '停业 {r}', 'h.remove': '删除', 'h.confirm': '删除此停业并正常营业？', 'err': '出错了。',
    },
  };
  const LOCALE = { sv: 'sv-SE', en: 'en-GB', zh: 'zh-CN' };
  let lang = 'sv';
  try { lang = L[localStorage.getItem('ichiban-admin-lang')] ? localStorage.getItem('ichiban-admin-lang') : 'sv'; } catch {}
  const t = (k, vars) => String((L[lang] && L[lang][k]) || L.sv[k] || k).replace(/\{(\w+)\}/g, (_, v) => (vars && vars[v] !== undefined ? vars[v] : ''));
  const dish = (l) => (lang !== 'sv' && l.name_en ? l.name_en : l.name); // kitchen reads dishes in English when not in Swedish
  function applyStatic() {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    const conn = $('conn'); if (conn) conn.title = t('conn');
    document.querySelectorAll('.langs').forEach((box) => {
      box.innerHTML = ['sv', 'en', 'zh'].map((l) => `<button type="button" data-lang="${l}" class="${l === lang ? 'active' : ''}">${{ sv: 'SV', en: 'EN', zh: '中文' }[l]}</button>`).join('')
        + `<button type="button" id="autoprint-btn" class="${autoPrint ? 'active' : ''}" title="${t('auto.print')}">${t('auto.print')}</button>`;
    });
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('#autoprint-btn')) { autoPrint = !autoPrint; try { localStorage.setItem('ichiban-autoprint', autoPrint ? '1' : '0'); } catch (er) {} applyStatic(); return; }
    const b = e.target.closest('.langs button[data-lang]');
    if (!b) return;
    lang = b.dataset.lang;
    try { localStorage.setItem('ichiban-admin-lang', lang); } catch {}
    applyStatic();
    langSubs.forEach((fn) => { try { fn(lang); } catch (er) {} });
    if (!$('app').hidden) { if (extraTabs[tab]) extraTabs[tab].render($('list')); else render(); syncAlarm(); }
  });

  const extraTabs = {}; // id -> { id, label, render } registered by admin/*.js modules
  const langSubs = [];
  let ordersList = [];
  let bookings = [];
  let tab = 'orders';
  let es = null;
  let imgById = {}, allOrders = [], detailOrder = null, histQ = '', histSt = '';
  let pauseState = { orderingPaused: false, pauseMessage: '', pauseMessage_en: '' };
  let menuData = null, menuQ = '';
  const imgSrc = (img) => (String(img).startsWith('/') ? img : '/assets/img/menu/' + img); // uploaded photos carry their own address
  let autoPrint = false; try { autoPrint = localStorage.getItem('ichiban-autoprint') === '1'; } catch (e) {}

  // ---------------- kitchen ticket printing (Bluetooth Star printer via the tablet) ----------------
  function buildTicket(o) {
    const dinein = o.serviceType === 'dinein';
    const lines = o.lines.map((l) => `<div class="t-line ${l.hot ? 't-hot' : ''}"><span>${l.hot ? '* ' : ''}${l.qty} x ${esc(dish(l))}${l.option ? ' / ' + esc(l.option) : ''}</span><span>${l.lineTotal} kr</span></div>`).join('');
    return `<div class="ticket">
      <div style="text-align:center;font-weight:bold;font-size:14pt">ICHIBAN SUSHI</div>
      <div class="t-num">#${pad3(o.number)}</div>
      <div class="t-sub">${dinein ? `AT HAR - ${o.guests} gaster - ${esc(o.pickup.time)}` : `${t('card.pickupWord')} ${esc(o.pickup.time)}`}</div>
      <hr>${lines}<hr>
      ${o.discount ? `<div class="t-line"><span>Rabatt ${esc(o.discount.label || '')}</span><span>-${o.discount.amount} kr</span></div>` : ''}
      ${o.serviceFee ? `<div class="t-line"><span>${esc(o.serviceFeeLabel || 'Serviceavgift')}</span><span>${o.serviceFee} kr</span></div>` : ''}
      ${o.tip ? `<div class="t-line"><span>Dricks</span><span>${o.tip} kr</span></div>` : ''}
      <div class="t-line" style="font-weight:bold"><span>Summa</span><span>${o.total} kr</span></div>
      ${o.vat != null ? `<div class="t-line" style="font-size:10pt"><span>varav moms ${o.vatRate} %</span><span>${o.vat} kr</span></div>` : ''}
      ${o.giftCard ? `<div class="t-line"><span>Presentkort</span><span>-${o.giftCard.amount} kr</span></div>` : ''}
      ${o.points ? `<div class="t-line"><span>Bonus</span><span>-${o.points.value} kr</span></div>` : ''}
      ${(o.giftCard || o.points) && !o.paid ? `<div class="t-line" style="font-weight:bold"><span>Att betala</span><span>${o.due} kr</span></div>` : ''}
      <div class="t-line"><span>${o.paid ? 'BETALD' : 'Betalas vid hamtning'}</span><span></span></div>
      ${o.note ? `<div class="t-note">! ${esc(o.note)}</div>` : ''}
      <div class="t-cust">${esc(o.customer.name)} - ${esc(o.customer.phone)}</div>
    </div>`;
  }
  function printOrder(o) {
    const area = $('print-area'); if (!area) return;
    area.innerHTML = buildTicket(o);
    window.print();
  }

  // ---------------- alarm (WebAudio — no sound file needed) ----------------
  let audioCtx = null;
  let alarmTimer = null;

  function ensureAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return false; }
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    // the loud order alarm is a sound file; the first tap on the page is what lets the browser play it later
    if (!siren) { siren = new Audio('/assets/audio/alarm.wav?v=4'); siren.loop = true; siren.volume = 1; siren.play().then(() => { if (!sirenOn) siren.pause(); }).catch(() => {}); }
    return audioCtx.state === 'running' || audioCtx.state === 'suspended';
  }
  // A new order: the same loud alarm as in the staff app, again and again until the order is accepted.
  let siren = null, sirenOn = false;
  function setSiren(on) {
    sirenOn = on;
    if (!siren) return;
    if (on) { if (siren.paused) { siren.currentTime = 0; siren.play().catch(() => {}); } } else if (!siren.paused) siren.pause();
  }
  // orders ring a bright two-tone chime; table bookings a lower three-note "beep beep beep"
  function beepBurst() {
    if (!audioCtx || audioCtx.state !== 'running') return;
    const t0 = audioCtx.currentTime;
    const newOrders = ordersList.some((o) => o.status === 'new');
    if (newOrders && siren) return; // the siren is ringing for the order
    const tones = newOrders ? [880, 1320] : [523, 659, 784];
    for (let i = 0; i < 3; i++) {
      const t = t0 + i * 0.45;
      tones.forEach((f, j) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'square'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + j * 0.14);
        g.gain.exponentialRampToValueAtTime(0.6, t + j * 0.14 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + j * 0.14 + 0.13);
        o.connect(g).connect(audioCtx.destination);
        o.start(t + j * 0.14); o.stop(t + j * 0.14 + 0.16);
      });
    }
    if (navigator.vibrate) navigator.vibrate([300, 120, 300]);
  }
  function hasUnacked() {
    return ordersList.some((o) => o.status === 'new') || bookings.some((b) => b.status === 'new');
  }
  function syncAlarm() {
    if (hasUnacked()) {
      if (!alarmTimer) { beepBurst(); alarmTimer = setInterval(beepBurst, 2500); }
    } else if (alarmTimer) { clearInterval(alarmTimer); alarmTimer = null; }
    const newOrders = ordersList.some((o) => o.status === 'new');
    const newBookings = bookings.some((b) => b.status === 'new');
    setSiren(newOrders && hasUnacked());
    document.title = newOrders ? t('doc.order') : newBookings ? t('doc.booking') : t('doc.idle');
  }
  function notify(title, body) {
    if (Notification.permission === 'granted') {
      try { new Notification(title, { body, tag: 'ichiban-order', renotify: true }); } catch {}
    }
  }

  // ---------------- rendering ----------------
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString(LOCALE[lang], { hour: '2-digit', minute: '2-digit' });

  // WhatsApp: opens the app with a ready-written message to the customer (helper comes from marketing.js)
  function waBtn(o) {
    const A = window.IchibanAdmin;
    if (!A || !A.whatsappLink || !['accepted', 'ready'].includes(o.status) || !o.customer || !o.customer.phone) return '';
    const href = A.whatsappLink(o, o.status === 'ready' ? 'ready' : 'accepted');
    return href ? `<a class="b-print b-wa" href="${esc(href)}" target="_blank" rel="noopener">${t('btn.wa')}</a>` : '';
  }
  function orderCard(o) {
    const st = o.refunded ? t('st.refunded') : (L.sv['st.' + o.status] ? t('st.' + o.status) : o.status);
    // paid online orders get a refund button (tap twice to confirm)
    const refundBtn = o.canRefund ? `<button class="b-cancel b-refund" data-refund="${esc(o.id)}">${t('btn.refund')}</button>` : '';
    const actions = ({
      new: `<button class="b-accept" data-a="accepted">${t('btn.accept')}</button><button class="b-cancel" data-a="cancelled">${t('btn.decline')}</button>`,
      accepted: `<button class="b-ready" data-a="ready">${t('btn.ready')}</button><button class="b-cancel" data-a="cancelled">${t('btn.cancel')}</button>`,
      ready: `<button class="b-done" data-a="done">${t('btn.done')}</button>`,
      done: '', cancelled: '',
    }[o.status] || '') + refundBtn + `<button class="b-print" data-print="${esc(o.id)}">${t('btn.print')}</button>` + waBtn(o);
    const dinein = o.serviceType === 'dinein';
    return `<div class="card ${o.status === 'new' ? 'new' : ''}" data-id="${esc(o.id)}" data-kind="order">
      <div class="row">
        <span class="num">#${pad3(o.number)}</span>
        <span class="pickup">${esc(dinein ? t('card.dinein', { n: o.guests, t: o.pickup.time }) : t('card.pickup', { t: o.pickup.time }))}</span>
        <span class="st ${esc(o.status)}">${st}</span>
      </div>
      ${dinein ? `<p class="meta" style="color:var(--gold);font-weight:600">${t('card.table')}</p>` : ''}
      <p class="meta">${esc(o.customer.name)} · <a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a> · ${t('card.received', { t: fmtTime(o.createdAt) })}</p>
      ${(() => { const h = o.lines.filter((l) => l.hot); return h.length ? `<div class="hot-banner">🔥 ${t('hot.kitchen')}: ${h.map((l) => `${l.qty}× ${esc(dish(l))}`).join(', ')}</div>` : ''; })()}
      <div class="lines">
        ${o.lines.map((l) => `<div class="${l.hot ? 'line-hot' : ''}"><span>${l.hot ? '🔥 ' : ''}<span class="q">${l.qty} ×</span> ${esc(dish(l))}${l.option ? ' · ' + esc(l.option) : ''}</span><span>${l.lineTotal} kr</span></div>`).join('')}
      </div>
      ${o.note ? `<div class="note">✎ ${esc(o.note)}</div>` : ''}
      <div class="total"><span>${o.paid ? `<span class="paid">${o.paymentMethod === 'online' || o.paymentMethod === 'swish' ? t('card.paid') : '✓ ' + payLabel(o)}</span>` : `<span class="unpaid">${t('card.unpaid')}${o.due != null && o.due !== o.total ? ` · ${o.due} kr` : ''}</span>`}${o.source && o.source !== 'online' && L.sv['src.' + o.source] ? ` <span class="meta">· ${t('src.' + o.source)}</span>` : ''}</span><span>${o.total} kr</span></div>
      <div class="actions">${actions}</div>
    </div>`;
  }

  function bookingCard(b) {
    const st = L.sv['bst.' + b.status] ? t('bst.' + b.status) : b.status;
    const actions = b.status === 'new'
      ? `<button class="b-accept" data-a="confirmed">${t('btn.confirm')}</button><button class="b-cancel" data-a="cancelled">${t('btn.decline')}</button>`
      : '';
    return `<div class="card ${b.status === 'new' ? 'new' : ''}" data-id="${esc(b.id)}" data-kind="booking">
      <div class="row">
        <span class="num">${esc(t('bk.guests', { n: b.guests }))}</span>
        <span class="pickup">${esc(t('bk.at', { d: b.date, t: b.time }))}</span>
        <span class="st ${b.status === 'new' ? 'new' : b.status === 'confirmed' ? 'ready' : ''}">${st}</span>
      </div>
      <p class="meta">${esc(b.name)} · <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a> · ${t('card.received', { t: fmtTime(b.createdAt) })}</p>
      ${b.note ? `<div class="note">✎ ${esc(b.note)}</div>` : ''}
      <div class="actions">${actions}</div>
    </div>`;
  }

  function render() {
    if (extraTabs[tab]) return; // module tabs draw themselves when opened; live events must not reset their forms
    if (tab === 'hours') { renderHours(); return; }
    if (tab === 'history') { if (!$('h-q')) renderHistory(); return; }
    if (tab === 'menu') { if (!$('m-q')) renderMenuTab(); return; }
    const list = $('list');
    list.classList.remove('board');
    if (tab === 'orders') {
      // a board like the one in Wix: what has come in, what is being made, what waits for the customer, what is handed over
      const cols = [
        ['new', ordersList.filter((o) => o.status === 'new')],
        ['accepted', ordersList.filter((o) => o.status === 'accepted')],
        ['ready', ordersList.filter((o) => o.status === 'ready')],
        ['done', ordersList.filter((o) => ['done', 'cancelled'].includes(o.status)).slice(0, 10)],
      ];
      // the three working columns: the earliest pickup on top, so the next thing to do is always first
      const due = (o) => ((o.pickup && o.pickup.date) || '') + ' ' + ((o.pickup && o.pickup.time) || '');
      for (const c of cols.slice(0, 3)) c[1].sort((x, y) => due(x).localeCompare(due(y)));
      const known = cols.reduce((n, c) => n + c[1].length, 0);
      const other = ordersList.filter((o) => !['new', 'accepted', 'ready', 'done', 'cancelled'].includes(o.status));
      cols[0][1] = cols[0][1].concat(other); // e.g. waiting for payment: shown first, never hidden
      list.classList.add('board');
      list.innerHTML = (known || other.length)
        ? cols.map(([k, rows]) => `<section class="col col-${k}${rows.length ? '' : ' none'}"><h2>${t('col.' + k)}<span>${rows.length}</span></h2>${rows.length ? rows.map(orderCard).join('') : `<p class="empty">${t('col.none')}</p>`}</section>`).join('')
        : `<p class="empty">${t('empty.orders')}</p>`;
    } else {
      list.innerHTML = bookings.length ? bookings.map(bookingCard).join('') : `<p class="empty">${t('empty.bookings')}</p>`;
    }
    const nOrders = ordersList.filter((o) => o.status === 'new').length;
    const nBook = bookings.filter((b) => b.status === 'new').length;
    $('badge-orders').textContent = nOrders; $('badge-orders').hidden = !nOrders;
    $('badge-bookings').textContent = nBook; $('badge-bookings').hidden = !nBook;
    syncAlarm();
  }

  // ---------------- data ----------------
  async function api(path, opts) {
    const res = await fetch(path, opts);
    if (res.status === 401) { showLogin(); throw new Error('unauthorized'); }
    return res.json();
  }
  async function loadAll() {
    const [o, b, c, s] = await Promise.all([api('/api/admin/orders'), api('/api/admin/reservations'), api('/api/admin/closures'), api('/api/admin/settings')]);
    ordersList = o.orders; bookings = b.reservations; closures = c.closures || []; pauseState = s || pauseState;
    render();
  }

  // ---------------- opening hours: closed days ----------------
  let closures = [];
  const fmtDay = (iso) => new Date(iso + 'T12:00').toLocaleDateString(LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'short' });
  // The next occurrence of the Swedish holidays a restaurant usually closes for: one tap fills in the dates and a
  // ready message in Swedish and English, which the admin can still change before adding.
  function holidayPicks() {
    const p2 = (n) => String(n).padStart(2, '0');
    const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const easter = (y) => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451); return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1); };
    const midsummerEve = (y) => { const d = new Date(y, 5, 19); return add(d, (5 - d.getDay() + 7) % 7); };
    const day = (d) => `${d.getDate()}/${d.getMonth() + 1}`;
    const span = (a, b) => (iso(a) === iso(b) ? day(a) : `${day(a)}–${day(b)}`);
    const defs = [
      ['Jul', 'i jul', 'for Christmas', (y) => [new Date(y, 11, 24), new Date(y, 11, 25)]],
      ['Nyårsafton', 'på nyårsafton', "on New Year's Eve", (y) => [new Date(y, 11, 31), new Date(y, 11, 31)]],
      ['Nyårsdagen', 'på nyårsdagen', "on New Year's Day", (y) => [new Date(y, 0, 1), new Date(y, 0, 1)]],
      ['Påsk', 'i påsk', 'for Easter', (y) => [add(easter(y), -2), add(easter(y), 1)]],
      ['Första maj', 'första maj', 'on 1 May', (y) => [new Date(y, 4, 1), new Date(y, 4, 1)]],
      ['Nationaldagen', 'på nationaldagen', 'on the National Day', (y) => [new Date(y, 5, 6), new Date(y, 5, 6)]],
      ['Midsommar', 'i midsommar', 'for Midsummer', (y) => [midsummerEve(y), add(midsummerEve(y), 1)]],
    ];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return defs.map(([name, sv, en, f]) => {
      let [a, b] = f(today.getFullYear());
      if (b < today) [a, b] = f(today.getFullYear() + 1);
      const back = add(b, 1);
      return { label: `${name} ${span(a, b)}`, from: iso(a), to: iso(b), start: a,
        sv: `Vi har stängt ${sv}, ${span(a, b)}. Välkommen åter från den ${day(back)}!`,
        en: `We are closed ${en}, ${span(a, b)}. Welcome back from ${day(back)}!` };
    }).sort((x, y) => x.start - y.start);
  }
  function closureRange(c) { return c.from === c.to ? fmtDay(c.from) : `${fmtDay(c.from)} – ${fmtDay(c.to)}`; }
  function renderHours() {
    const today = new Date().toISOString().slice(0, 10);
    const listHtml = closures.length
      ? closures.map((c) => `<div class="card closure"><div><div class="when">${esc(t('h.closed', { r: closureRange(c) }))}</div>${c.message ? `<div class="msg">${esc(c.message)}</div>` : ''}</div><button class="del" data-del="${esc(c.id)}">${t('h.remove')}</button></div>`).join('')
      : `<p class="empty">${t('h.none')}</p>`;
    const paused = pauseState.orderingPaused;
    list.innerHTML = `
      <div id="weekly-hours"></div>
      <div class="card">
        <div class="row" style="align-items:center;gap:1rem">
          <div><div class="num" style="font-size:1.1rem">${t('pause.title')}</div>
            <div class="meta" style="margin-top:0.2rem">${paused ? '⏸ ' + t('pause.off') : '🟢 ' + t('pause.on')}</div></div>
          <button id="pause-btn" style="min-width:150px;padding:0.75rem 1.1rem;border-radius:11px;font-weight:700;border:none;font:inherit;font-size:1rem;background:${paused ? 'var(--ok)' : 'var(--aka)'};color:#fff">${paused ? t('pause.btnResume') : t('pause.btnPause')}</button>
        </div>
        <label class="hours-form" id="pause-msg-wrap" style="margin-top:0.8rem;${paused ? '' : 'display:none'}">${t('pause.msg')}<input id="pause-msg" maxlength="200" placeholder="${esc(t('pause.ph'))}" value="${esc(pauseState.pauseMessage || '')}"></label>
      </div>
      <div class="card">
        <div class="num" style="font-size:1.15rem;margin-bottom:0.6rem">${t('h.title')}</div>
        <p class="meta" style="margin-bottom:0.8rem">${t('h.desc')}</p>
        <div class="meta" style="margin-bottom:0.4rem">${t('h.quick')}</div>
        <div id="cl-quick" style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.9rem">${holidayPicks().map((h, i) => `<button type="button" data-pick="${i}" style="padding:0.45rem 0.75rem;border-radius:999px;border:1px solid var(--line, #ccc);background:transparent;color:inherit;font:inherit;font-size:0.9rem">${esc(h.label)}</button>`).join('')}</div>
        <form class="hours-form" id="closure-form">
          <div class="two">
            <label>${t('h.from')}<input type="date" id="cl-from" min="${today}" required></label>
            <label>${t('h.to')}<input type="date" id="cl-to" min="${today}"></label>
          </div>
          <label>${t('h.msg')}<input id="cl-msg" maxlength="200" placeholder="${esc(t('h.ph'))}"></label>
          <label>${t('h.msgEn')}<input id="cl-msg-en" maxlength="200" placeholder="${esc(t('h.phEn'))}"></label>
          <button type="submit">${t('h.add')}</button>
          <p class="err" id="cl-err"></p>
        </form>
      </div>
      <div class="num" style="font-size:1rem;margin-top:0.4rem">${t('h.planned')}</div>
      ${listHtml}`;
    if (window.IchibanAdmin && window.IchibanAdmin.renderWeeklyHours) window.IchibanAdmin.renderWeeklyHours($('weekly-hours')); // weekday hours + closed weekdays (settings.js)
    list.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      const h = holidayPicks()[Number(b.dataset.pick)];
      $('cl-from').value = h.from; $('cl-to').value = h.to; $('cl-msg').value = h.sv; $('cl-msg-en').value = h.en;
      $('cl-msg').focus();
    }));
    $('closure-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('cl-err').textContent = '';
      const body = { from: $('cl-from').value, to: $('cl-to').value || $('cl-from').value, message: $('cl-msg').value, message_en: $('cl-msg-en').value };
      const res = await fetch('/api/admin/closures', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { $('cl-err').textContent = data.error || t('err'); return; }
      closures = (await api('/api/admin/closures')).closures;
      renderHours();
    });
    list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm(t('h.confirm'))) return;
      await fetch(`/api/admin/closures/${b.dataset.del}`, { method: 'DELETE' });
      closures = (await api('/api/admin/closures')).closures;
      renderHours();
    }));
    $('pause-btn').addEventListener('click', async () => {
      const nextPaused = !pauseState.orderingPaused;
      const msg = $('pause-msg') ? $('pause-msg').value : '';
      const res = await fetch('/api/admin/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: nextPaused, message: msg }) });
      pauseState = await res.json();
      renderHours();
    });
  }
  function connectSSE() {
    if (es) es.close();
    es = new EventSource('/api/admin/stream');
    es.onopen = () => $('conn').classList.add('on');
    es.onerror = () => $('conn').classList.remove('on');
    es.addEventListener('order', (e) => {
      const o = JSON.parse(e.data);
      ordersList.unshift(o);
      if (autoPrint) setTimeout(() => printOrder(o), 400); // new order -> print ticket
      notify(t('ntf.order', { n: pad3(o.number) }), t('ntf.orderBody', { l: o.lines.length, sum: o.total, t: o.pickup.time }));
      render();
    });
    es.addEventListener('order-status', () => loadAll().catch(() => {}));
    es.addEventListener('reservation', (e) => {
      const b = JSON.parse(e.data);
      bookings.unshift(b);
      notify(t('ntf.booking'), t('ntf.bookingBody', { n: b.guests, d: b.date, t: b.time }));
      render();
    });
    es.addEventListener('reservation-status', () => loadAll().catch(() => {}));
  }

  // ---------------- shared status/refund actions (live list + detail modal) ----------------
  async function onActionClick(e, after) {
    const refundBtn = e.target.closest('button[data-refund]');
    if (refundBtn) {
      if (!refundBtn.dataset.armed) { // two taps to refund — no blocking confirm()
        refundBtn.dataset.armed = '1'; refundBtn.textContent = t('btn.refund2');
        refundBtn.style.color = '#fff'; refundBtn.style.background = 'var(--aka)';
        setTimeout(() => { refundBtn.dataset.armed = ''; refundBtn.textContent = t('btn.refund'); refundBtn.style.color = ''; refundBtn.style.background = ''; }, 4000);
        return;
      }
      refundBtn.disabled = true;
      try { await api(`/api/admin/orders/${refundBtn.dataset.refund}/refund`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); await loadAll(); if (after) await after(); } catch { refundBtn.disabled = false; }
      return;
    }
    const btn = e.target.closest('button[data-a]');
    if (!btn) return;
    const host = btn.closest('.card') || btn.closest('#detail-body');
    const id = btn.dataset.id || (host && host.dataset.id);
    const kind = (btn.dataset.kind || (host && host.dataset.kind)) === 'reservation' ? 'reservations' : 'orders';
    btn.disabled = true;
    try { await api(`/api/admin/${kind}/${id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: btn.dataset.a }) }); await loadAll(); if (after) await after(); } catch { btn.disabled = false; }
  }
  $('list').addEventListener('click', async (e) => {
    const pb = e.target.closest('button[data-print]');
    if (pb) { const o = ordersList.find((x) => x.id === pb.dataset.print) || allOrders.find((x) => x.id === pb.dataset.print); if (o) printOrder(o); return; }
    if (e.target.closest('button')) { await onActionClick(e); return; }
    if (e.target.closest('a, input, select, textarea, label, form')) return;
    const card = e.target.closest('.card[data-kind="order"]');
    if (card) { const o = ordersList.find((x) => x.id === card.dataset.id) || allOrders.find((x) => x.id === card.dataset.id); if (o) openDetail(o); }
  });
  $('detail-body').addEventListener('click', (e) => { const pb = e.target.closest('button[data-print]'); if (pb && detailOrder) { printOrder(detailOrder); return; } onActionClick(e, refreshDetail); });
  $('detail-close').addEventListener('click', closeDetail);
  $('detail').addEventListener('click', (e) => { if (e.target === $('detail')) closeDetail(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('detail').hidden) closeDetail(); });

  // ---------------- order detail (Wix-style) ----------------
  const dt = (iso) => new Date(iso).toLocaleString(LOCALE[lang], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function payLabel(o) { return L.sv['pm.' + o.paymentMethod] ? t('pm.' + o.paymentMethod) : t('pm.pickup'); }
  // discount / fee / tip / gift card / bonus rows — only what the order has
  function extraPayRows(o) {
    const r = [];
    const row = (label, amount) => `<div class="pay-row"><span>${esc(label)}</span><span>${amount} kr</span></div>`;
    if (o.discount) r.push(row(t('d.discount') + ' — ' + ((lang !== 'sv' && o.discount.label_en) || o.discount.label || ''), '−' + o.discount.amount));
    if (o.serviceFee) r.push(row(o.serviceFeeLabel || t('d.fee'), o.serviceFee));
    if (o.tip) r.push(row(t('d.tip'), o.tip));
    return r.join('');
  }
  function paidWithRows(o) {
    const r = [];
    const row = (label, amount) => `<div class="pay-row"><span>${esc(label)}</span><span>${amount} kr</span></div>`;
    if (o.giftCard) r.push(row(t('d.gift') + ' ' + o.giftCard.code, '−' + o.giftCard.amount));
    if (o.points) r.push(row(t('d.bonus'), '−' + o.points.value));
    if (o.giftCard || o.points) r.push(row(t('d.due'), o.due));
    return r.join('');
  }
  function actionBtns(o) {
    const b = [];
    if (o.status === 'new') b.push(`<button class="b-accept" data-a="accepted" data-id="${o.id}" data-kind="order">${t('btn.accept')}</button>`, `<button class="b-cancel" data-a="cancelled" data-id="${o.id}" data-kind="order">${t('btn.decline')}</button>`);
    else if (o.status === 'accepted') b.push(`<button class="b-ready" data-a="ready" data-id="${o.id}" data-kind="order">${t('btn.ready')}</button>`, `<button class="b-cancel" data-a="cancelled" data-id="${o.id}" data-kind="order">${t('btn.cancel')}</button>`);
    else if (o.status === 'ready') b.push(`<button class="b-done" data-a="done" data-id="${o.id}" data-kind="order">${t('btn.done')}</button>`);
    if (o.canRefund) b.push(`<button class="b-cancel b-refund" data-refund="${o.id}">${t('btn.refund')}</button>`);
    b.push(`<button class="b-print" data-print="${o.id}">${t('btn.print')}</button>`);
    return b.join('');
  }
  function detailHtml(o) {
    const dinein = o.serviceType === 'dinein';
    const st = o.refunded ? t('st.refunded') : (L.sv['st.' + o.status] ? t('st.' + o.status) : o.status);
    const vat = o.vat != null ? o.vat : Math.round(o.total - o.total / 1.12);
    const items = o.lines.map((l) => `<div class="d-item ${l.hot ? 'hot' : ''}">${imgById[l.id] ? `<img src="${imgSrc(imgById[l.id])}" alt="" loading="lazy">` : ''}<span class="di-q">${l.qty} ×</span><span class="di-name">${l.hot ? '🔥 ' : ''}${esc(dish(l))}${l.option ? ' · ' + esc(l.option) : ''}</span><span class="di-tot">${l.lineTotal} kr</span></div>`).join('');
    const timeline = (o.events || []).map((e) => `<li><span class="tl-ev">${t('ev.' + e.ev) !== 'ev.' + e.ev ? t('ev.' + e.ev) : e.ev}</span><span class="tl-t">${dt(e.t)}</span></li>`).join('');
    const payLine = o.refunded ? `<div class="pay-row total"><span class="pay-unpaid">${t('st.refunded')}</span><span>${o.total} kr</span></div>`
      : o.paid ? `<div class="pay-row total"><span class="pay-paid">✓ ${t('d.paidAmt')}</span><span>${o.total} kr</span></div>`
      : `<div class="pay-row total"><span class="pay-unpaid">${t('d.unpaidNote')}</span><span>${o.total} kr</span></div>`;
    return `
      <div class="d-head"><span class="num">#${pad3(o.number)}</span>
        <span class="st ${o.status}">${st}</span>
        ${o.paid ? `<span class="paid">${t('card.paid')}</span>` : ''}</div>
      <p class="d-placed">${t('d.placed')}: ${dt(o.createdAt)}</p>
      <div class="d-grid">
        <div>
          <div class="d-sec"><h4>${t('d.items')}</h4>${items}</div>
          <div class="d-sec"><h4>${t('d.payment')}</h4>
            <div class="pay-row"><span>${t('d.subtotal')}</span><span>${o.subtotal != null ? o.subtotal : o.total} kr</span></div>
            ${extraPayRows(o)}
            <div class="pay-row"><span>${t('d.vat', { r: o.vatRate != null ? o.vatRate : 12 })}</span><span>${vat} kr</span></div>
            ${payLine}
            ${paidWithRows(o)}
            <div class="pay-row"><span>${t('d.paidWith')}</span><span>${payLabel(o)}</span></div>
            ${o.paymentRef ? `<div class="pay-ref">${t('d.ref')}: ${esc(o.paymentRef)}</div>` : ''}
          </div>
          <div class="d-sec"><h4>${t('d.activity')}</h4><ul class="timeline">${timeline}</ul></div>
        </div>
        <div>
          <div class="d-sec"><h4>${t('d.contact')}</h4>
            <div class="info-row">${esc(o.customer.name)}</div>
            <div class="info-row"><a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></div>
            ${o.customer.email ? `<div class="info-row"><a href="mailto:${esc(o.customer.email)}">${esc(o.customer.email)}</a></div>` : ''}
          </div>
          <div class="d-sec"><h4>${t('d.delivery')}</h4>
            <div class="info-row">${dinein ? `${t('d.eathere')} · ${o.guests} ${t('d.guests')}` : t('d.pickup')}</div>
            <div class="info-row">${esc(o.pickup.date)} · ${esc(o.pickup.time)}</div>
            ${!dinein ? `<div class="info-row"><span class="lbl">${t('d.address')}:</span> Södra Vägen 91, Göteborg</div>` : ''}
          </div>
        </div>
      </div>
      <div class="d-actions">${actionBtns(o)}</div>`;
  }
  function openDetail(o) { detailOrder = o; $('detail-body').innerHTML = detailHtml(o); $('detail').hidden = false; }
  function closeDetail() { $('detail').hidden = true; detailOrder = null; }
  async function refreshDetail() {
    if (!detailOrder) return;
    const data = await api(`/api/admin/orders/all?q=${detailOrder.number}&limit=10`).catch(() => null);
    const fresh = data && data.orders.find((x) => x.id === detailOrder.id);
    if (fresh) openDetail(fresh); else closeDetail();
  }

  // ---------------- menu: everything the owner changes from the phone ----------------
  // list: sold out / hide with one tap; tap a dish to edit it (texts, prices, photo); add and delete dishes
  Object.assign(L.sv, { 'm.add': '+ Ny rätt', 'm.edit': 'Ändra rätt', 'm.new': 'Ny rätt', 'm.name': 'Namn (svenska)', 'm.nameEn': 'Namn (engelska)', 'm.desc': 'Beskrivning (svenska)', 'm.descEn': 'Beskrivning (engelska)',
    'm.cat': 'Kategori', 'm.newCat': '+ Ny kategori…', 'm.catName': 'Kategorins namn', 'm.price': 'Pris (kr)', 'm.sale': 'Kampanjpris (kr) — lämna tomt om ingen kampanj', 'm.tags': 'Märkning', 'm.hot': 'Varmkök (stekt/grillat)',
    'm.photo': 'Byt foto', 'm.photoAdd': 'Lägg till foto', 'm.photoDel': 'Ta bort foto', 'm.save': 'Spara', 'm.cancel': 'Avbryt', 'm.delete': 'Ta bort rätten', 'm.delete2': 'Tryck igen för att ta bort', 'm.reset': 'Återställ originalet',
    'm.deleted': 'Borttagna rätter', 'm.restore': 'Lägg tillbaka', 'm.saved': 'Sparat', 'm.uploading': 'Laddar upp fotot…', 'm.saleTag': 'Kampanj', 'm.tap': 'Tryck på en rätt för att ändra namn, pris, foto eller kampanjpris.',
    'tag.vegetarisk': 'Vegetarisk', 'tag.vegansk': 'Vegansk', 'tag.stark': 'Stark', 'tag.glutenfri': 'Glutenfri' });
  Object.assign(L.en, { 'm.add': '+ New dish', 'm.edit': 'Edit dish', 'm.new': 'New dish', 'm.name': 'Name (Swedish)', 'm.nameEn': 'Name (English)', 'm.desc': 'Description (Swedish)', 'm.descEn': 'Description (English)',
    'm.cat': 'Category', 'm.newCat': '+ New category…', 'm.catName': 'Category name', 'm.price': 'Price (kr)', 'm.sale': 'Campaign price (kr) — leave empty for none', 'm.tags': 'Labels', 'm.hot': 'Hot kitchen (fried/grilled)',
    'm.photo': 'Change photo', 'm.photoAdd': 'Add photo', 'm.photoDel': 'Remove photo', 'm.save': 'Save', 'm.cancel': 'Cancel', 'm.delete': 'Delete dish', 'm.delete2': 'Tap again to delete', 'm.reset': 'Restore the original',
    'm.deleted': 'Deleted dishes', 'm.restore': 'Put back', 'm.saved': 'Saved', 'm.uploading': 'Uploading photo…', 'm.saleTag': 'Campaign', 'm.tap': 'Tap a dish to change its name, price, photo or campaign price.',
    'tag.vegetarisk': 'Vegetarian', 'tag.vegansk': 'Vegan', 'tag.stark': 'Spicy', 'tag.glutenfri': 'Gluten-free' });
  Object.assign(L.zh, { 'm.add': '+ 新菜品', 'm.edit': '修改菜品', 'm.new': '新菜品', 'm.name': '名称（瑞典语）', 'm.nameEn': '名称（英语）', 'm.desc': '描述（瑞典语）', 'm.descEn': '描述（英语）',
    'm.cat': '分类', 'm.newCat': '+ 新分类…', 'm.catName': '分类名称', 'm.price': '价格 (kr)', 'm.sale': '促销价 (kr) — 不做促销请留空', 'm.tags': '标签', 'm.hot': '热厨（煎炸/烧烤）',
    'm.photo': '更换照片', 'm.photoAdd': '添加照片', 'm.photoDel': '删除照片', 'm.save': '保存', 'm.cancel': '取消', 'm.delete': '删除菜品', 'm.delete2': '再按一次确认删除', 'm.reset': '恢复原始内容',
    'm.deleted': '已删除的菜品', 'm.restore': '恢复', 'm.saved': '已保存', 'm.uploading': '正在上传照片…', 'm.saleTag': '促销', 'm.tap': '点击菜品可修改名称、价格、照片或促销价。',
    'tag.vegetarisk': '素食', 'tag.vegansk': '纯素', 'tag.stark': '辣', 'tag.glutenfri': '无麸质' });
  const MENU_TAGS = ['vegetarisk', 'vegansk', 'stark', 'glutenfri'];
  const menuCss = document.createElement('style');
  menuCss.textContent = `
  .mrow .mmain { flex:1; min-width:0; display:flex; align-items:center; gap:0.7rem; background:none; border:none; color:inherit; font:inherit; text-align:left; padding:0; cursor:pointer; }
  .mrow .mmain .mname { overflow:hidden; text-overflow:ellipsis; }
  .mrow .mp { white-space:nowrap; font-variant-numeric:tabular-nums; } .mrow .mp s { color:var(--faint); font-size:0.85em; margin-right:0.3rem; }
  .mrow .mp .sale { color:var(--gold); font-weight:700; }
  .mrow .noimg { width:40px; height:40px; border-radius:7px; background:var(--bg); border:1px dashed var(--line); flex:none; }
  .m-top { display:flex; gap:0.6rem; align-items:center; padding:1rem 1rem 0; max-width:760px; margin:0 auto; box-sizing:border-box; width:100%; } .m-top input { flex:1; min-width:0; width:0; }
  .m-hint, .m-deleted, .mlist { box-sizing:border-box; width:100%; }
  @media (max-width:560px) { .mrow { flex-wrap:wrap; } .mrow .mmain { flex:1 1 100%; } .mrow .mtog { flex:1; } }
  .m-top .k-btn, .m-add { padding:0.7rem 1rem; border-radius:11px; border:none; background:var(--aka); color:#fff; font:inherit; font-weight:700; white-space:nowrap; }
  .m-hint { max-width:760px; margin:0.6rem auto 0; padding:0 1rem; color:var(--faint); font-size:0.88rem; }
  .m-sheet { position:fixed; inset:0; z-index:60; background:rgba(0,0,0,0.6); display:flex; align-items:flex-end; justify-content:center; }
  .m-sheet .box { background:var(--card); width:100%; max-width:560px; max-height:94vh; overflow:auto; border-radius:16px 16px 0 0; padding:1rem 1rem 1.4rem; -webkit-overflow-scrolling:touch; }
  @media (min-width:640px) { .m-sheet { align-items:center; } .m-sheet .box { border-radius:16px; } }
  .m-sheet h2 { font-size:1.15rem; margin-bottom:0.8rem; }
  .m-sheet label { display:grid; gap:0.25rem; font-size:0.88rem; color:var(--dim); margin-bottom:0.7rem; }
  .m-sheet input[type=text], .m-sheet input[type=number], .m-sheet select, .m-sheet textarea { font:inherit; font-size:16px; padding:0.65rem 0.75rem; border-radius:10px; border:1px solid var(--line); background:var(--bg); color:var(--ink); width:100%; }
  .m-sheet textarea { min-height:4.2rem; resize:vertical; }
  .m-two { display:grid; grid-template-columns:1fr 1fr; gap:0.7rem; }
  .m-photo { display:flex; gap:0.8rem; align-items:center; margin-bottom:0.9rem; }
  .m-photo img, .m-photo .ph { width:96px; height:96px; border-radius:12px; object-fit:cover; background:var(--bg); border:1px solid var(--line); flex:none; }
  .m-photo .btns { display:grid; gap:0.45rem; }
  .m-btn { padding:0.6rem 0.9rem; border-radius:10px; border:1px solid var(--line); background:none; color:var(--ink); font:inherit; font-weight:600; }
  .m-btn.primary { background:var(--aka); border-color:var(--aka); color:#fff; } .m-btn.danger { color:#ff8f8f; border-color:#ff8f8f; } .m-btn.danger.armed { background:#b3261e; color:#fff; border-color:#b3261e; }
  .m-chips { display:flex; flex-wrap:wrap; gap:0.45rem; margin-bottom:0.8rem; }
  .m-chips label { display:flex; align-items:center; gap:0.4rem; margin:0; padding:0.45rem 0.7rem; border:1px solid var(--line); border-radius:99px; color:var(--ink); font-size:0.92rem; }
  .m-actions { display:flex; gap:0.6rem; flex-wrap:wrap; margin-top:0.6rem; } .m-actions .grow { flex:1; }
  .m-msg { min-height:1.3em; font-size:0.9rem; color:#ff8f8f; margin-top:0.5rem; } .m-msg.ok { color:var(--ok); }
  .m-deleted { max-width:760px; margin:1.4rem auto 2rem; padding:0 1rem; } .m-deleted .mrow { opacity:0.75; }`;
  document.head.appendChild(menuCss);

  async function saveItem(id, patch) { await api('/api/admin/menu/item', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...patch }) }); }
  const postJson = async (path, body) => { const r = await api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (r && r.error) throw new Error(r.error); return r; };
  const menuItems = () => (menuData ? menuData.categories.flatMap((c) => c.items.map((it) => ({ ...it, cat: c.id }))) : []);
  function mrow(it) {
    const sale = it.priceOverride != null && it.priceOverride !== it.price;
    const price = sale ? `${it.priceOverride < it.price ? `<s>${it.price}</s>` : ''}<span class="${it.priceOverride < it.price ? 'sale' : ''}">${it.priceOverride} kr</span>` : `${it.price} kr`;
    return `<div class="mrow ${it.soldOut ? 'is-sold' : ''} ${it.hidden ? 'is-hidden' : ''}" data-id="${esc(it.id)}">
      <button type="button" class="mmain" data-act="edit">${it.img ? `<img src="${esc(imgSrc(it.img))}" alt="" loading="lazy">` : '<span class="noimg"></span>'}
        <span class="mname">${it.hot ? '🔥 ' : ''}${esc(it.name)}</span><span class="mp">${price}</span></button>
      <button class="mtog sold ${it.soldOut ? 'on' : ''}" data-act="sold">${it.soldOut ? t('menu.soldOut') : t('menu.inStock')}</button>
      <button class="mtog hide ${it.hidden ? 'on' : ''}" data-act="hide">${it.hidden ? t('menu.show') : t('menu.hide')}</button>
    </div>`;
  }
  function paintMenu() {
    const res = $('m-results'); if (!res || !menuData) return;
    const q = menuQ.toLowerCase();
    res.className = 'mlist';
    res.innerHTML = menuData.categories.map((c) => {
      const items = c.items.filter((it) => !q || it.name.toLowerCase().includes(q) || (it.name_en || '').toLowerCase().includes(q));
      return items.length ? `<h3>${esc(c.name)}</h3>` + items.map(mrow).join('') : '';
    }).join('');
    const del = $('m-deleted');
    if (del) del.innerHTML = (menuData.deleted || []).length ? `<h3 class="k-muted" style="font-size:0.95rem;margin-bottom:0.5rem">${t('m.deleted')}</h3>` + menuData.deleted.map((d) =>
      `<div class="mrow" data-id="${esc(d.id)}"><span class="mname" style="flex:1">${esc(d.name)} <span class="mkr">· ${esc(d.cat)}</span></span><button class="mtog" data-act="restore">${t('m.restore')}</button></div>`).join('') : '';
  }
  async function reloadMenu() { menuData = await api('/api/admin/menu'); paintMenu(); }
  function renderMenuTab() {
    list.innerHTML = `<div class="m-top"><input id="m-q" class="search-input" placeholder="${t('menu.search')}" value="${esc(menuQ)}" style="font:inherit;font-size:16px;padding:0.7rem 0.8rem;border-radius:11px;border:1px solid var(--line);background:var(--card);color:var(--ink)"><button type="button" class="m-add" id="m-add">${t('m.add')}</button></div>
      <p class="m-hint">${t('m.tap')}</p><div id="m-results" class="mlist muted-center">…</div><div id="m-deleted" class="m-deleted"></div>`;
    $('m-q').addEventListener('input', (e) => { menuQ = e.target.value; paintMenu(); });
    $('m-add').addEventListener('click', () => openDish(null));
    reloadMenu();
    if (!menuHandlersBound) { menuHandlersBound = true; $('list').addEventListener('click', onMenuClick); }
  }
  let menuHandlersBound = false;
  async function onMenuClick(e) {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const row = btn.closest('.mrow'); if (!row) return; const id = row.dataset.id;
    if (me && me.role === 'kassa' && (btn.dataset.act === 'edit' || btn.dataset.act === 'restore')) return; // the till marks dishes sold out; changing them is for Admin
    if (btn.dataset.act === 'restore') { await postJson('/api/admin/menu/restore', { id }); return reloadMenu(); }
    const it = menuItems().find((x) => x.id === id); if (!it) return;
    if (btn.dataset.act === 'edit') return openDish(it);
    if (btn.dataset.act === 'sold') await saveItem(id, { soldOut: !it.soldOut });
    else if (btn.dataset.act === 'hide') await saveItem(id, { hidden: !it.hidden });
    reloadMenu();
  }

  // a phone photo is several megabytes: shrink it in the browser to at most 1200 px before sending
  async function shrinkPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => reject(new Error(t('err'))); im.src = url; });
      const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * scale); cv.height = Math.round(img.naturalHeight * scale);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      for (const q of [0.85, 0.72, 0.6, 0.45]) {
        const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
        if (blob && blob.size < 900 * 1024) return blob;
      }
      throw new Error(t('err'));
    } finally { URL.revokeObjectURL(url); }
  }

  function openDish(it) {
    const isNew = !it;
    const d = it || { name: '', name_en: '', desc: '', desc_en: '', price: '', priceOverride: null, tags: [], hot: false, img: '', cat: (menuData.categories[0] || {}).id };
    let img = d.img || '';
    const sheet = document.createElement('div'); sheet.className = 'm-sheet';
    const sale = d.priceOverride != null && d.priceOverride !== d.price ? d.priceOverride : '';
    sheet.innerHTML = `<form class="box" novalidate>
      <h2>${isNew ? t('m.new') : t('m.edit')}</h2>
      <div class="m-photo"><span id="md-ph"></span><div class="btns"><button type="button" class="m-btn" id="md-pick"></button><button type="button" class="m-btn" id="md-nophoto">${t('m.photoDel')}</button>
        <input type="file" id="md-file" accept="image/*" hidden></div></div>
      <label>${t('m.name')}<input type="text" id="md-name" maxlength="80" value="${esc(d.name)}" required></label>
      <label>${t('m.nameEn')}<input type="text" id="md-name-en" maxlength="80" value="${esc(d.name_en)}"></label>
      <label>${t('m.desc')}<textarea id="md-desc" maxlength="300">${esc(d.desc)}</textarea></label>
      <label>${t('m.descEn')}<textarea id="md-desc-en" maxlength="300">${esc(d.desc_en)}</textarea></label>
      ${isNew || d.added ? `<label>${t('m.cat')}<select id="md-cat">${menuData.categories.map((c) => `<option value="${esc(c.id)}" ${c.id === d.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__new">${t('m.newCat')}</option></select></label>
      <label id="md-newcat-wrap" hidden>${t('m.catName')}<input type="text" id="md-newcat" maxlength="40"></label>` : ''}
      <div class="m-two"><label>${t('m.price')}<input type="number" id="md-price" min="0" max="99999" inputmode="numeric" value="${esc(d.price)}" required></label>
        <label>${t('m.sale')}<input type="number" id="md-sale" min="0" max="99999" inputmode="numeric" value="${esc(sale)}"></label></div>
      <div class="m-chips">${MENU_TAGS.map((x) => `<label><input type="checkbox" data-tag="${x}" ${(d.tags || []).includes(x) ? 'checked' : ''}> ${t('tag.' + x)}</label>`).join('')}
        <label><input type="checkbox" id="md-hot" ${d.hot ? 'checked' : ''}> 🔥 ${t('m.hot')}</label></div>
      <div class="m-msg" id="md-msg" role="alert"></div>
      <div class="m-actions"><button type="submit" class="m-btn primary grow">${t('m.save')}</button><button type="button" class="m-btn" id="md-cancel">${t('m.cancel')}</button></div>
      ${isNew ? '' : `<div class="m-actions"><button type="button" class="m-btn danger" id="md-del">${t('m.delete')}</button>${d.edited && !d.added ? `<button type="button" class="m-btn" id="md-reset">${t('m.reset')}</button>` : ''}</div>`}
    </form>`;
    document.body.appendChild(sheet);
    const q = (id) => sheet.querySelector('#' + id);
    const msg = (text, ok) => { q('md-msg').textContent = text || ''; q('md-msg').classList.toggle('ok', !!ok); };
    const paintPhoto = () => { q('md-ph').innerHTML = img ? `<img src="${esc(imgSrc(img))}" alt="">` : '<span class="ph" style="display:block"></span>'; q('md-pick').textContent = img ? t('m.photo') : t('m.photoAdd'); q('md-nophoto').hidden = !img; };
    paintPhoto();
    const close = () => sheet.remove();
    sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
    q('md-cancel').addEventListener('click', close);
    q('md-pick').addEventListener('click', () => q('md-file').click());
    q('md-nophoto').addEventListener('click', () => { img = ''; paintPhoto(); });
    q('md-file').addEventListener('change', async () => {
      const file = q('md-file').files[0]; if (!file) return;
      msg(t('m.uploading'), true);
      try {
        const blob = await shrinkPhoto(file);
        const r = await fetch('/api/admin/menu/photo', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob, credentials: 'same-origin' });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || t('err'));
        img = data.img; paintPhoto(); msg('');
      } catch (er) { msg(er.message || t('err')); }
      q('md-file').value = '';
    });
    const catSel = q('md-cat');
    if (catSel) catSel.addEventListener('change', () => { q('md-newcat-wrap').hidden = catSel.value !== '__new'; if (catSel.value === '__new') q('md-newcat').focus(); });
    sheet.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault(); msg('');
      const body = { name: q('md-name').value, name_en: q('md-name-en').value, desc: q('md-desc').value, desc_en: q('md-desc-en').value, price: q('md-price').value, salePrice: q('md-sale').value,
        hot: q('md-hot').checked, img, tags: [...sheet.querySelectorAll('[data-tag]')].filter((c) => c.checked).map((c) => c.dataset.tag) };
      if (!isNew) body.id = d.id;
      if (catSel) { if (catSel.value === '__new') body.newCat = { name: q('md-newcat').value }; else body.cat = catSel.value; }
      const btn = sheet.querySelector('button[type=submit]'); btn.disabled = true;
      try { await postJson('/api/admin/menu/dish', body); close(); reloadMenu(); } catch (er) { msg(er.message || t('err')); btn.disabled = false; }
    });
    const del = q('md-del');
    if (del) del.addEventListener('click', async () => {
      if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = t('m.delete2'); setTimeout(() => { del.classList.remove('armed'); del.textContent = t('m.delete'); }, 4000); return; }
      try { await postJson('/api/admin/menu/delete', { id: d.id }); close(); reloadMenu(); } catch (er) { msg(er.message || t('err')); }
    });
    const reset = q('md-reset');
    if (reset) reset.addEventListener('click', async () => { try { await postJson('/api/admin/menu/restore', { id: d.id, all: true }); close(); reloadMenu(); } catch (er) { msg(er.message || t('err')); } });
  }

  // ---------------- order history (search + filter) ----------------
  function histRow(o) {
    const st = o.refunded ? t('st.refunded') : (L.sv['st.' + o.status] ? t('st.' + o.status) : o.status);
    const cls = o.status === 'new' ? 'new' : o.status === 'ready' ? 'ready' : o.status === 'accepted' ? 'accepted' : '';
    return `<div class="hrow" data-id="${o.id}"><span class="hnum">#${pad3(o.number)}</span><span class="hmeta"><span class="hname">${esc(o.customer.name)}</span><br><span class="hsub">${dt(o.createdAt)} · ${o.serviceType === 'dinein' ? t('d.eathere') : t('d.pickup')}${o.paid ? ' · ' + t('d.paidAmt').toLowerCase() : ''}</span></span><span class="htot">${o.total} kr</span><span class="st ${cls}">${st}</span></div>`;
  }
  async function loadHistory() {
    const res = $('h-results'); if (!res) return;
    let data; try { data = await api(`/api/admin/orders/all?q=${encodeURIComponent(histQ)}&status=${encodeURIComponent(histSt)}&limit=60`); } catch { return; }
    allOrders = data.orders;
    res.className = '';
    res.innerHTML = allOrders.length ? '<div class="hlist">' + allOrders.map(histRow).join('') + '</div>' : `<p class="muted-center">${t('hist.none')}</p>`;
    res.querySelectorAll('.hrow').forEach((r) => r.addEventListener('click', () => { const o = allOrders.find((x) => x.id === r.dataset.id); if (o) openDetail(o); }));
  }
  function renderHistory() {
    list.innerHTML = `<div class="search-bar">
        <input id="h-q" placeholder="${t('hist.search')}" value="${esc(histQ)}">
        <select id="h-st">
          <option value="">${t('hist.all')}</option>
          <option value="new">${t('st.new')}</option><option value="accepted">${t('st.accepted')}</option>
          <option value="ready">${t('st.ready')}</option><option value="done">${t('st.done')}</option>
          <option value="cancelled">${t('st.cancelled')}</option>
        </select>
      </div>
      <div id="h-results" class="muted-center">…</div>`;
    const q = $('h-q'), sel = $('h-st'); sel.value = histSt;
    let deb; q.addEventListener('input', () => { histQ = q.value; clearTimeout(deb); deb = setTimeout(loadHistory, 250); });
    sel.addEventListener('change', () => { histSt = sel.value; loadHistory(); });
    loadHistory();
  }

  // tabs
  const TABS = ['orders', 'bookings', 'hours', 'history', 'menu'];
  function selectTab(id) {
    tab = id;
    TABS.forEach((x) => $('tab-' + x).classList.toggle('active', x === id));
    if (extraTabs[id]) { $('list').innerHTML = ''; extraTabs[id].render($('list')); } else render();
  }
  TABS.forEach((id) => $('tab-' + id).addEventListener('click', () => { picked = true; selectTab(id); }));

  // ---------------- module tabs (admin/*.js files register their own screens) ----------------
  // IchibanAdmin.registerTab({ id, label: { sv, en, zh }, render(container) })
  function labelOf(def) { return (def.label && (def.label[lang] || def.label.sv)) || def.id; }
  function registerTab(def) {
    if (!def || !def.id || extraTabs[def.id] || TABS.includes(def.id)) return;
    extraTabs[def.id] = def;
    const b = document.createElement('button');
    b.id = 'tab-' + def.id;
    b.innerHTML = `<span data-tablabel="${esc(def.id)}">${esc(labelOf(def))}</span><span class="badge" id="badge-${esc(def.id)}" hidden></span>`;
    const bar = document.querySelector('.tabs');
    if (def.first) { bar.insertBefore(b, bar.firstChild); TABS.unshift(def.id); } else { bar.appendChild(b); TABS.push(def.id); }
    b.addEventListener('click', () => { picked = true; selectTab(def.id); });
    if (me) { b.hidden = !(me.tabs || []).includes(def.id); startTab(); }
    arrangeNav();
  }
  // The menu in groups, in one fixed order whatever order the screens were registered in.
  // A group's heading shows only on a wide screen (the left column) and only when the person has a section in it.
  const NAV = [
    { ids: ['home'] },
    { label: { sv: 'Försäljning', en: 'Sales', zh: '销售' }, ids: ['orders', 'history', 'till', 'invoices', 'reports'] },
    { label: { sv: 'Bord', en: 'Tables', zh: '订位' }, ids: ['bookings', 'calendar'] },
    { label: { sv: 'Meny', en: 'Menu', zh: '菜单' }, ids: ['menu', 'offers'] },
    { label: { sv: 'Kunder', en: 'Customers', zh: '顾客' }, ids: ['customers', 'inbox', 'campaigns'] },
    { label: { sv: 'Restaurangen', en: 'The restaurant', zh: '餐厅' }, ids: ['hours', 'staff', 'kiosk', 'settings'] },
  ];
  function arrangeNav() {
    const bar = document.querySelector('.tabs'); if (!bar) return;
    bar.querySelectorAll('.navgroup').forEach((x) => x.remove());
    const placed = new Set();
    for (const g of NAV) {
      const btns = g.ids.map((id) => $('tab-' + id)).filter(Boolean);
      if (!btns.length) continue;
      if (g.label) { const hd = document.createElement('div'); hd.className = 'navgroup'; hd.textContent = g.label[lang] || g.label.sv; hd.hidden = btns.every((b) => b.hidden); bar.appendChild(hd); }
      btns.forEach((b) => { bar.appendChild(b); placed.add(b); });
    }
    [...bar.querySelectorAll('button')].filter((b) => !placed.has(b)).forEach((b) => bar.appendChild(b)); // a screen this list does not know yet
    const hdr = document.querySelector('#app > header'); if (hdr) document.documentElement.style.setProperty('--hh', hdr.offsetHeight + 'px');
  }
  langSubs.push(arrangeNav);
  window.addEventListener('resize', arrangeNav);
  // admin and owner land on the overview; whoever has picked a tab themselves stays where they are
  let picked = false;
  function startTab() { if (!picked && me && (me.tabs || []).includes('home') && extraTabs.home && tab !== 'home') selectTab('home'); }
  langSubs.push(() => document.querySelectorAll('[data-tablabel]').forEach((el) => { const d = extraTabs[el.dataset.tablabel]; if (d) el.textContent = labelOf(d); }));
  function printHtml(html) { const area = $('print-area'); if (!area) return; area.innerHTML = html; window.print(); }
  function setBadge(id, n) { const el = $('badge-' + id); if (el) { el.textContent = n; el.hidden = !n; } }
  window.IchibanAdmin = {
    registerTab, selectTab, api, esc, pad3, printHtml, printOrder, setBadge, openOrder: (o) => openDetail(o), reload: () => loadAll(),
    get lang() { return lang; }, get locale() { return LOCALE[lang]; }, get currentTab() { return tab; }, get role() { return me ? me.role : null; },
    onLang: (fn) => langSubs.push(fn),
    tr: (o) => (o && (o[lang] || o.sv)) || '', // pick a string from { sv, en, zh }
    // JSON helpers that surface the server's error text: post('/api/admin/x', body) -> data, throws Error(message)
    async send(method, path, body) {
      const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (res.status === 401) { showLogin(); throw new Error('unauthorized'); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('err'));
      return data;
    },
    post(path, body) { return this.send('POST', path, body || {}); },
    del(path) { return this.send('DELETE', path); },
  };

  // clock
  setInterval(() => { $('clock').textContent = new Date().toLocaleTimeString(LOCALE[lang], { hour: '2-digit', minute: '2-digit' }); }, 1000);

  // ---------------- login ----------------
  function showLogin() { $('login').hidden = false; $('app').hidden = true; }
  // who is logged in decides which tabs exist on this screen; the server refuses the rest anyway
  let me = null;
  async function loadMe() {
    try { const r = await fetch('/api/admin/me'); me = r.ok ? await r.json() : null; } catch (e) { me = null; }
    if (!me) return;
    if (me.mustChange) { location.href = '/personal'; return; } // a starting code is replaced on the staff page first
    document.body.classList.remove('role-kassa', 'role-admin', 'role-owner'); document.body.classList.add('role-' + me.role);
    const allowed = new Set(me.tabs || []);
    TABS.forEach((id) => { const b = $('tab-' + id); if (b) b.hidden = !allowed.has(id); });
    $('whoami').hidden = false;
    $('whoami-text').innerHTML = `<b>${esc(me.name)}</b> · ${esc(roleLabel(me.role))}` + (me.ownCode ? ` · <a href="/personal?code=1" style="color:inherit">${esc({ sv: 'Byt kod', en: 'Change code', zh: '修改密码' }[lang] || 'Byt kod')}</a>` : '');
    if (!allowed.has(tab)) selectTab(TABS.find((id) => allowed.has(id)) || 'orders');
    startTab(); arrangeNav();
  }
  const roleLabel = (r) => ({ sv: { kok: 'Kök', kassa: 'Kassa', admin: 'Admin', owner: 'Ägare' }, en: { kok: 'Kitchen', kassa: 'Till', admin: 'Admin', owner: 'Owner' }, zh: { kok: '厨房', kassa: '收银', admin: '管理', owner: '老板' } }[lang] || {})[r] || r;
  $('logout-btn').addEventListener('click', async () => { await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {}); location.href = '/personal'; });
  langSubs.push(() => { if (me) $('whoami-text').innerHTML = `<b>${esc(me.name)}</b> · ${esc(roleLabel(me.role))}`; });
  async function showApp() {
    $('login').hidden = true; $('app').hidden = false;
    await loadMe();
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    $('soundgate').classList.add('show'); // one tap to unlock audio on mobile
    await loadAll();
    connectSSE();
  }
  $('soundgate-btn').addEventListener('click', () => {
    ensureAudio();
    $('soundgate').classList.remove('show');
    syncAlarm();
  });
  $('login-btn').addEventListener('click', doLogin);
  $('pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
  async function doLogin() {
    $('login-err').textContent = '';
    const res = await fetch('/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: $('pin').value }),
    });
    if (res.ok) showApp();
    else $('login-err').textContent = (await res.json()).error || t('login.err');
  }

  // load menu images once for the order-detail thumbnails
  fetch('/api/menu').then((r) => r.json()).then((m) => { m.categories.forEach((c) => c.items.forEach((it) => { if (it.img) imgById[it.id] = it.img; })); }).catch(() => {});

  // boot: apply the remembered language, then probe an admin endpoint to see if the cookie is still valid
  applyStatic();
  fetch('/api/admin/me').then((r) => (r.ok ? showApp() : showLogin())).catch(showLogin);
})();
