// Dashboard screens: "Erbjudanden" (discount codes, automatic discounts, gift cards, bonus) and "Inställningar"
// (hours, VAT, tips, service fee, bonus, suggestions, email, company details). Server side: server/modules/pricing.js
(function () {
  'use strict';
  const A = window.IchibanAdmin; if (!A || !A.kit) return;
  const K = A.kit, esc = A.esc;

  const T = {
    sv: {
      weekly: 'Ordinarie öppettider', weeklyHelp: 'Gäller varje vecka. Ändringar syns direkt på hemsidan, i bokningen och i beställningen. Enstaka stängda dagar lägger du in nedan.', whOpen: 'Öppet (bordsbokning)', whOrder: 'Onlinebeställning', whBad: 'starttiden måste vara före sluttiden', payAtRest: 'Tillåt "Betala i restaurangen" för onlinebeställningar', payAtRestHelp: 'Avstängt = beställningar på hemsidan betalas alltid online (kort, Apple Pay, Google Pay, Swish).',
      offers: 'Erbjudanden', settings: 'Inställningar', save: 'Spara', saved: 'Sparat ✓', add: 'Lägg till', remove: 'Ta bort', active: 'Aktiv', yes: 'Ja', no: 'Nej',
      codes: 'Rabattkoder', auto: 'Automatiska rabatter', cards: 'Presentkort', bonus: 'Bonus',
      code: 'Kod', type: 'Typ', percent: 'Procent', fixed: 'Kronor', value: 'Värde', minOrder: 'Minsta köp (kr)', from: 'Gäller från', to: 'Gäller till', maxUses: 'Max antal användningar (0 = obegränsat)', once: 'En gång per kund', note: 'Anteckning', used: 'Använd',
      codesHelp: 'Kunden skriver koden i kassan. En order får en rabatt: den största av koden och ett automatiskt erbjudande.',
      name: 'Namn (visas för kunden)', nameEn: 'Namn på engelska', days: 'Veckodagar (inga valda = alla)', timeFrom: 'Från kl', timeTo: 'Till kl', svc: 'Gäller', svcAll: 'Ta med och ät här', svcPickup: 'Bara ta med', svcDine: 'Bara ät här',
      autoHelp: 'Dras automatiskt när villkoren stämmer, t.ex. 10 % på lunch måndag–fredag 11–14.',
      amount: 'Belopp (kr)', recipient: 'Mottagarens namn', recipientEmail: 'Mottagarens e-post', message: 'Hälsning', expires: 'Giltigt till', issue: 'Utfärda presentkort', sendMail: 'Skicka koden med e-post',
      cardsHelp: 'Utfärda ett kort som sålts i restaurangen. Kunden anger koden i kassan på hemsidan, eller ni drar av beloppet här när kortet används i restaurangen.',
      outstanding: 'Utestående saldo', balance: 'Saldo', voidCard: 'Spärra', useHere: 'Dra av i restaurangen', howMuch: 'Belopp att dra av (kr)', issued: 'Utfärdat', status: 'Status',
      bonusHelp: 'Kunder samlar bonus i kronor på sitt telefonnummer och kan använda den när de är inloggade på hemsidan.', phone: 'Telefon', adjust: 'Justera', delta: 'Belopp (+/− kr)', search: 'Sök telefonnummer…', totalBonus: 'Total bonus hos kunder', bonusOff: 'Bonus är avstängt. Slå på under Inställningar.',
      hours: 'Öppettider', openHours: 'Restaurangens öppettider (bordsbokning)', orderHours: 'Tider för onlinebeställning (avhämtning / ankomst)', closed: 'Stängt',
      vat: 'Moms', vatHelp: 'Priserna är desamma; bara momsdelen skiljer. Lagstadgat just nu: ta med {p} %, ät här {d} %.', vatPickup: 'Ta med (%)', vatDine: 'Ät här (%)', vatCustom: 'Använd egna momssatser', vatReset: 'Återgå till lagstadgade satser',
      tips: 'Dricks', tipsOn: 'Låt kunden lägga till dricks i kassan', presets: 'Förval i procent (kommaseparerade)',
      fee: 'Serviceavgift', feeOn: 'Lägg på en serviceavgift', feeLabel: 'Benämning', feeLabelEn: 'Benämning på engelska',
      loyalty: 'Bonusprogram', loyaltyOn: 'Kunder samlar bonus på sina köp', loyPercent: 'Bonus i procent av köpet', loyMin: 'Minsta belopp att använda (kr)',
      xsell: 'Förslag i varukorgen', xsellOn: 'Visa förslag ("Lägg till något?")', xsellHelp: 'Välj upp till 12 rätter. Inga valda = dryck, tillbehör och förrätter automatiskt.',
      mail: 'E-post', mailOk: 'E-post fungerar via {t}. Avsändare: {f}', mailOff: 'E-post är inte inställt på servern. Kvitton och personalavisering skickas inte förrän SMTP eller Resend lagts in i serverns .env-fil.', notify: 'Personalens e-post för nya beställningar och bokningar', testMail: 'Skicka testmejl', testSent: 'Testmejl skickat till {to}',
      company: 'Företagsuppgifter (fakturor och kvitton)', cName: 'Företagsnamn', orgNr: 'Organisationsnummer', vatNr: 'Momsregistreringsnummer', address: 'Adress', email: 'E-post', bankgiro: 'Bankgiro', swish: 'Swish-nummer', iban: 'IBAN', fskatt: 'Godkänd för F-skatt', invoiceStart: 'Första fakturanummer',
      pay: 'Betalning online', payInfo: 'Kort (Stripe): {s} · Swish: {w} · SMS: {m}', on: 'på', off: 'av',
    },
    en: {
      weekly: 'Regular opening hours', weeklyHelp: 'Applies every week. Changes show at once on the website, in bookings and in ordering. Add single closed days below.', whOpen: 'Open (table booking)', whOrder: 'Online ordering', whBad: 'the start time must be before the end time', payAtRest: 'Allow "Pay in the restaurant" for online orders', payAtRestHelp: 'Off = orders on the website are always paid online (card, Apple Pay, Google Pay, Swish).',
      offers: 'Offers', settings: 'Settings', save: 'Save', saved: 'Saved ✓', add: 'Add', remove: 'Remove', active: 'Active', yes: 'Yes', no: 'No',
      codes: 'Discount codes', auto: 'Automatic discounts', cards: 'Gift cards', bonus: 'Bonus',
      code: 'Code', type: 'Type', percent: 'Percent', fixed: 'Kronor', value: 'Value', minOrder: 'Minimum order (kr)', from: 'Valid from', to: 'Valid to', maxUses: 'Max uses (0 = unlimited)', once: 'Once per customer', note: 'Note', used: 'Used',
      codesHelp: 'The customer types the code at checkout. An order gets one discount: the larger of the code and an automatic offer.',
      name: 'Name (shown to the customer)', nameEn: 'Name in English', days: 'Weekdays (none selected = all)', timeFrom: 'From', timeTo: 'To', svc: 'Applies to', svcAll: 'Takeaway and eat here', svcPickup: 'Takeaway only', svcDine: 'Eat here only',
      autoHelp: 'Applied automatically when the conditions match, e.g. 10% off lunch Monday–Friday 11–14.',
      amount: 'Amount (kr)', recipient: 'Recipient name', recipientEmail: 'Recipient email', message: 'Greeting', expires: 'Valid until', issue: 'Issue gift card', sendMail: 'Email the code',
      cardsHelp: 'Issue a card sold in the restaurant. The customer enters the code at checkout on the website, or you deduct the amount here when it is used in the restaurant.',
      outstanding: 'Outstanding balance', balance: 'Balance', voidCard: 'Block', useHere: 'Deduct in restaurant', howMuch: 'Amount to deduct (kr)', issued: 'Issued', status: 'Status',
      bonusHelp: 'Customers collect bonus in kronor on their phone number and can spend it when logged in on the website.', phone: 'Phone', adjust: 'Adjust', delta: 'Amount (+/− kr)', search: 'Search phone number…', totalBonus: 'Total bonus held by customers', bonusOff: 'Bonus is switched off. Turn it on under Settings.',
      hours: 'Opening hours', openHours: 'Restaurant opening hours (table booking)', orderHours: 'Online ordering hours (pickup / arrival)', closed: 'Closed',
      vat: 'VAT', vatHelp: 'Prices stay the same; only the VAT share differs. Statutory now: takeaway {p}%, eat here {d}%.', vatPickup: 'Takeaway (%)', vatDine: 'Eat here (%)', vatCustom: 'Use custom VAT rates', vatReset: 'Back to statutory rates',
      tips: 'Tips', tipsOn: 'Let customers add a tip at checkout', presets: 'Presets in percent (comma separated)',
      fee: 'Service fee', feeOn: 'Add a service fee', feeLabel: 'Label', feeLabelEn: 'Label in English',
      loyalty: 'Bonus programme', loyaltyOn: 'Customers collect bonus on purchases', loyPercent: 'Bonus as percent of the purchase', loyMin: 'Minimum amount to redeem (kr)',
      xsell: 'Cart suggestions', xsellOn: 'Show suggestions ("Add to your order")', xsellHelp: 'Pick up to 12 dishes. None selected = drinks, sides and starters automatically.',
      mail: 'Email', mailOk: 'Email works via {t}. Sender: {f}', mailOff: 'Email is not set up on the server. Receipts and staff alerts are not sent until SMTP or Resend is added to the server .env file.', notify: 'Staff email for new orders and bookings', testMail: 'Send test email', testSent: 'Test email sent to {to}',
      company: 'Company details (invoices and receipts)', cName: 'Company name', orgNr: 'Organisation number', vatNr: 'VAT number', address: 'Address', email: 'Email', bankgiro: 'Bankgiro', swish: 'Swish number', iban: 'IBAN', fskatt: 'Approved for F-tax', invoiceStart: 'First invoice number',
      pay: 'Online payment', payInfo: 'Card (Stripe): {s} · Swish: {w} · SMS: {m}', on: 'on', off: 'off',
    },
    zh: {
      weekly: '常规营业时间', weeklyHelp: '每周适用。修改后网站、订位和点餐立即生效。个别休息日请在下方添加。', whOpen: '营业（订位）', whOrder: '在线点餐', whBad: '开始时间必须早于结束时间', payAtRest: '允许在线订单“到店付款”', payAtRestHelp: '关闭 = 网站订单必须在线支付（银行卡、Apple Pay、Google Pay、Swish）。',
      offers: '优惠', settings: '设置', save: '保存', saved: '已保存 ✓', add: '添加', remove: '删除', active: '启用', yes: '是', no: '否',
      codes: '折扣码', auto: '自动折扣', cards: '礼品卡', bonus: '积分',
      code: '代码', type: '类型', percent: '百分比', fixed: '克朗', value: '数值', minOrder: '最低消费 (kr)', from: '开始日期', to: '结束日期', maxUses: '最多使用次数 (0 = 不限)', once: '每位顾客一次', note: '备注', used: '已用',
      codesHelp: '顾客在结账时输入代码。每个订单只享受一个折扣：折扣码和自动优惠中较大的一个。',
      name: '名称（顾客可见）', nameEn: '英文名称', days: '星期（不选 = 每天）', timeFrom: '开始时间', timeTo: '结束时间', svc: '适用于', svcAll: '外带和堂食', svcPickup: '仅外带', svcDine: '仅堂食',
      autoHelp: '符合条件时自动减免，例如周一至周五 11–14 点午餐九折。',
      amount: '金额 (kr)', recipient: '收卡人姓名', recipientEmail: '收卡人邮箱', message: '祝福语', expires: '有效期至', issue: '发行礼品卡', sendMail: '通过邮件发送代码',
      cardsHelp: '为店内售出的礼品卡发行代码。顾客在网站结账时输入代码；在店内使用时，在这里扣除金额。',
      outstanding: '未使用余额', balance: '余额', voidCard: '作废', useHere: '店内扣款', howMuch: '扣除金额 (kr)', issued: '发行', status: '状态',
      bonusHelp: '顾客按手机号累积积分（克朗），登录网站后可以使用。', phone: '电话', adjust: '调整', delta: '金额 (+/− kr)', search: '搜索手机号…', totalBonus: '顾客积分总额', bonusOff: '积分功能未开启，请在“设置”中开启。',
      hours: '营业时间', openHours: '餐厅营业时间（订位）', orderHours: '在线点餐时间（取餐 / 到店）', closed: '休息',
      vat: '增值税', vatHelp: '价格不变，只是其中的税额不同。目前法定税率：外带 {p}%，堂食 {d}%。', vatPickup: '外带 (%)', vatDine: '堂食 (%)', vatCustom: '使用自定义税率', vatReset: '恢复法定税率',
      tips: '小费', tipsOn: '允许顾客在结账时加小费', presets: '预设百分比（逗号分隔）',
      fee: '服务费', feeOn: '加收服务费', feeLabel: '名称', feeLabelEn: '英文名称',
      loyalty: '积分计划', loyaltyOn: '顾客消费累积积分', loyPercent: '积分占消费的百分比', loyMin: '最低使用金额 (kr)',
      xsell: '购物车推荐', xsellOn: '显示推荐（“再加点什么？”）', xsellHelp: '最多选 12 个菜品。不选 = 自动推荐饮料、配菜和前菜。',
      mail: '邮件', mailOk: '邮件通过 {t} 正常工作。发件人：{f}', mailOff: '服务器尚未设置邮件。在服务器 .env 文件中加入 SMTP 或 Resend 之前，不会发送收据和员工通知。', notify: '接收新订单和订位通知的员工邮箱', testMail: '发送测试邮件', testSent: '测试邮件已发送至 {to}',
      company: '公司信息（发票和收据）', cName: '公司名称', orgNr: '组织机构代码', vatNr: '增值税号', address: '地址', email: '邮箱', bankgiro: 'Bankgiro', swish: 'Swish 号码', iban: 'IBAN', fskatt: '已获 F-skatt 认证', invoiceStart: '起始发票号',
      pay: '在线支付', payInfo: '银行卡 (Stripe)：{s} · Swish：{w} · 短信：{m}', on: '开', off: '关',
    },
  };
  const t = (k, v) => String((T[A.lang] && T[A.lang][k]) || T.sv[k] || k).replace(/\{(\w+)\}/g, (_, x) => (v && v[x] !== undefined ? v[x] : ''));
  const DAYS = { sv: ['Sön', 'Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], zh: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] };
  const dayName = (d) => (DAYS[A.lang] || DAYS.sv)[d];
  const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const mins = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const ruleText = (r) => (r.type === 'percent' ? r.value + ' %' : K.kr(r.value)) + (r.minOrder ? ` · ≥ ${K.kr(r.minOrder)}` : '') + (r.validFrom || r.validTo ? ` · ${r.validFrom || '…'} – ${r.validTo || '…'}` : '');
  const flash = (el, text, ok) => { K.msg(el, text, ok); if (ok) setTimeout(() => K.msg(el, ''), 2500); };

  // =================================================================== OFFERS
  let offersSec = 'codes';
  function renderOffers(el) {
    el.innerHTML = '<div id="of-seg"></div><div id="of-body" class="k-wrap"></div>';
    K.seg(el.querySelector('#of-seg'), [{ id: 'codes', label: t('codes') }, { id: 'auto', label: t('auto') }, { id: 'cards', label: t('cards') }, { id: 'bonus', label: t('bonus') }], offersSec, (id) => { offersSec = id; renderOffers(el); });
    const body = el.querySelector('#of-body');
    ({ codes: secCodes, auto: secAuto, cards: secCards, bonus: secBonus })[offersSec](body).catch((e) => { body.innerHTML = `<p class="k-msg err">${esc(e.message)}</p>`; });
  }
  const ruleFields = () => `
      <label>${t('type')}<select name="type"><option value="percent">${t('percent')}</option><option value="fixed">${t('fixed')}</option></select></label>
      <label>${t('value')}<input name="value" type="number" min="1" required></label>
      <label>${t('minOrder')}<input name="minOrder" type="number" min="0" value="0"></label>
      <label>${t('from')}<input name="validFrom" type="date"></label>
      <label>${t('to')}<input name="validTo" type="date"></label>`;

  async function secCodes(body) {
    const { coupons } = await A.send('GET', '/api/admin/coupons');
    body.innerHTML = K.card(`<div class="k-h">${t('codes')}</div><p class="k-sub">${t('codesHelp')}</p>
      <form class="k-form" id="c-form"><div class="k-row"><label>${t('code')}<input name="code" required maxlength="24" style="text-transform:uppercase" placeholder="LUNCH10"></label>${ruleFields()}</div>
        <div class="k-row"><label>${t('maxUses')}<input name="maxUses" type="number" min="0" value="0"></label><label>${t('note')}<input name="note" maxlength="120"></label>
        <label class="k-check"><input type="checkbox" name="oncePerCustomer">${t('once')}</label></div>
        <div><button class="k-btn">${t('add')}</button> <span class="k-msg" id="c-msg"></span></div></form>`)
      + K.card(`<div class="k-scroll"><table class="k-table"><tr><th>${t('code')}</th><th>${t('value')}</th><th class="num">${t('used')}</th><th>${t('active')}</th><th></th></tr>
        ${coupons.map((c) => `<tr><td><b>${esc(c.code)}</b>${c.note ? `<br><span class="k-muted">${esc(c.note)}</span>` : ''}</td><td>${esc(ruleText(c))}${c.oncePerCustomer ? ' · 1×' : ''}</td><td class="num">${c.uses || 0}${c.maxUses ? ' / ' + c.maxUses : ''}</td>
          <td><button class="k-btn sm ${c.active ? 'ok' : 'ghost'}" data-tog="${esc(c.id)}">${c.active ? t('yes') : t('no')}</button></td><td class="k-right"><button class="k-btn sm ghost" data-del="${esc(c.id)}">${t('remove')}</button></td></tr>`).join('') || `<tr><td colspan="5" class="k-muted">—</td></tr>`}
      </table></div>`);
    body.querySelector('#c-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await A.post('/api/admin/coupons', K.values(e.target)); secCodes(body); } catch (err) { K.msg(body.querySelector('#c-msg'), err.message); }
    });
    body.querySelectorAll('[data-tog]').forEach((b) => b.addEventListener('click', async () => { const c = coupons.find((x) => x.id === b.dataset.tog); await A.post('/api/admin/coupons', { ...c, active: !c.active }); secCodes(body); }));
    body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { await A.del('/api/admin/coupons/' + b.dataset.del); secCodes(body); }));
  }

  async function secAuto(body) {
    const { discounts } = await A.send('GET', '/api/admin/discounts');
    body.innerHTML = K.card(`<div class="k-h">${t('auto')}</div><p class="k-sub">${t('autoHelp')}</p>
      <form class="k-form" id="d-form"><div class="k-row"><label>${t('name')}<input name="name" required maxlength="60" placeholder="Lunchrabatt"></label><label>${t('nameEn')}<input name="name_en" maxlength="60" placeholder="Lunch offer"></label></div>
        <div class="k-row">${ruleFields()}</div>
        <div class="k-row"><label>${t('timeFrom')}<input name="timeFrom" type="time"></label><label>${t('timeTo')}<input name="timeTo" type="time"></label>
          <label>${t('svc')}<select name="serviceType"><option value="">${t('svcAll')}</option><option value="pickup">${t('svcPickup')}</option><option value="dinein">${t('svcDine')}</option></select></label></div>
        <div><span class="k-sub">${t('days')}</span><div class="k-seg" id="d-days">${WEEK.map((d) => `<button type="button" data-day="${d}">${dayName(d)}</button>`).join('')}</div></div>
        <div><button class="k-btn">${t('add')}</button> <span class="k-msg" id="d-msg"></span></div></form>`)
      + K.card(`<div class="k-scroll"><table class="k-table"><tr><th>${t('name')}</th><th>${t('value')}</th><th>${t('days')}</th><th>${t('active')}</th><th></th></tr>
        ${discounts.map((d) => `<tr><td><b>${esc(d.name)}</b></td><td>${esc(ruleText(d))}${d.serviceType ? ' · ' + (d.serviceType === 'pickup' ? t('svcPickup') : t('svcDine')) : ''}</td>
          <td>${(d.days && d.days.length ? d.days.map(dayName).join(' ') : '—')}${d.timeFrom && d.timeTo ? ` · ${d.timeFrom}–${d.timeTo}` : ''}</td>
          <td><button class="k-btn sm ${d.active ? 'ok' : 'ghost'}" data-tog="${esc(d.id)}">${d.active ? t('yes') : t('no')}</button></td><td class="k-right"><button class="k-btn sm ghost" data-del="${esc(d.id)}">${t('remove')}</button></td></tr>`).join('') || `<tr><td colspan="5" class="k-muted">—</td></tr>`}
      </table></div>`);
    body.querySelectorAll('#d-days button').forEach((b) => b.addEventListener('click', () => b.classList.toggle('active')));
    body.querySelector('#d-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = K.values(e.target); v.days = [...body.querySelectorAll('#d-days button.active')].map((b) => Number(b.dataset.day));
      try { await A.post('/api/admin/discounts', v); secAuto(body); } catch (err) { K.msg(body.querySelector('#d-msg'), err.message); }
    });
    body.querySelectorAll('[data-tog]').forEach((b) => b.addEventListener('click', async () => { const d = discounts.find((x) => x.id === b.dataset.tog); await A.post('/api/admin/discounts', { ...d, active: !d.active }); secAuto(body); }));
    body.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { await A.del('/api/admin/discounts/' + b.dataset.del); secAuto(body); }));
  }

  async function secCards(body) {
    const data = await A.send('GET', '/api/admin/giftcards');
    const pill = (g) => (g.status === 'void' ? `<span class="k-pill bad">${t('voidCard')}</span>` : g.balance > 0 ? `<span class="k-pill ok">${t('active')}</span>` : `<span class="k-pill">0</span>`);
    body.innerHTML = K.card(`<div class="k-h">${t('cards')}</div><p class="k-sub">${t('cardsHelp')}</p>
      <form class="k-form" id="g-form"><div class="k-row"><label>${t('amount')}<input name="amount" type="number" min="1" required></label><label>${t('recipient')}<input name="recipientName" maxlength="80"></label>
        <label>${t('recipientEmail')}<input name="recipientEmail" type="email" maxlength="120"></label><label>${t('expires')}<input name="expiresAt" type="date"></label></div>
        <div class="k-row"><label>${t('message')}<input name="message" maxlength="300"></label><label>${t('note')}<input name="note" maxlength="120"></label><label class="k-check"><input type="checkbox" name="sendEmail">${t('sendMail')}</label></div>
        <div><button class="k-btn">${t('issue')}</button> <span class="k-msg" id="g-msg"></span></div></form>`)
      + `<div class="k-stats"><div class="k-stat"><b>${K.kr(data.outstanding)}</b><span>${t('outstanding')}</span></div><div class="k-stat"><b>${data.giftcards.length}</b><span>${t('cards')}</span></div></div>`
      + K.card(`<div class="k-scroll"><table class="k-table"><tr><th>${t('code')}</th><th class="num">${t('balance')}</th><th>${t('expires')}</th><th>${t('status')}</th><th></th></tr>
        ${data.giftcards.map((g) => `<tr><td><b style="font-family:monospace">${esc(g.code)}</b><br><span class="k-muted">${K.date(g.createdAt)}${g.recipient && g.recipient.name ? ' · ' + esc(g.recipient.name) : ''}${g.note ? ' · ' + esc(g.note) : ''}</span></td>
          <td class="num">${K.kr(g.balance)}<br><span class="k-muted">/ ${K.kr(g.initial)}</span></td><td>${esc(g.expiresAt)}</td><td>${pill(g)}</td>
          <td class="k-right">${g.status === 'active' && g.balance > 0 ? `<button class="k-btn sm gold" data-use="${esc(g.id)}">${t('useHere')}</button> <button class="k-btn sm ghost" data-void="${esc(g.id)}">${t('voidCard')}</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="k-muted">—</td></tr>`}
      </table></div>`);
    body.querySelector('#g-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { const r = await A.post('/api/admin/giftcards', K.values(e.target)); await secCards(body); flash(body.querySelector('#g-msg'), r.giftcard.code, true); } catch (err) { K.msg(body.querySelector('#g-msg'), err.message); }
    });
    body.querySelectorAll('[data-void]').forEach((b) => b.addEventListener('click', async () => {
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = t('voidCard') + '?'; setTimeout(() => { b.dataset.armed = ''; b.textContent = t('voidCard'); }, 3500); return; }
      await A.post('/api/admin/giftcards/' + b.dataset.void, { action: 'void' }); secCards(body);
    }));
    body.querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => {
      const td = b.closest('td');
      td.innerHTML = `<input type="number" min="1" placeholder="${esc(t('howMuch'))}" style="width:9rem;padding:0.4rem;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink)"> <button class="k-btn sm gold">OK</button>`;
      td.querySelector('button').addEventListener('click', async () => {
        const n = parseInt(td.querySelector('input').value, 10);
        if (!(n > 0)) return;
        try { await A.post('/api/admin/giftcards/' + b.dataset.use, { action: 'adjust', delta: -n, note: 'Använt i restaurangen' }); } catch (err) { /* shown by reload */ }
        secCards(body);
      });
    }));
  }

  async function secBonus(body, q) {
    const data = await A.send('GET', '/api/admin/loyalty?q=' + encodeURIComponent(q || ''));
    const cfg = await A.send('GET', '/api/admin/config');
    body.innerHTML = K.card(`<div class="k-h">${t('bonus')}</div><p class="k-sub">${t('bonusHelp')}${cfg.loyalty.enabled ? '' : ' <b>' + t('bonusOff') + '</b>'}</p>
      <form class="k-form" id="b-form"><div class="k-row"><label>${t('phone')}<input name="phone" required maxlength="20" placeholder="07x-xxx xx xx"></label><label>${t('delta')}<input name="delta" type="number" required></label><label>${t('note')}<input name="note" maxlength="120"></label></div>
      <div><button class="k-btn">${t('adjust')}</button> <span class="k-msg" id="b-msg"></span></div></form>`)
      + `<div class="k-stats"><div class="k-stat"><b>${K.kr(data.total)}</b><span>${t('totalBonus')}</span></div></div>`
      + K.card(`<div class="k-form"><input id="b-q" placeholder="${esc(t('search'))}" value="${esc(q || '')}"></div><div class="k-scroll"><table class="k-table" style="margin-top:0.6rem"><tr><th>${t('phone')}</th><th class="num">${t('balance')}</th></tr>
        ${data.members.map((m) => `<tr><td>${esc(m.phone)}</td><td class="num">${K.kr(m.balance)}</td></tr>`).join('') || `<tr><td colspan="2" class="k-muted">—</td></tr>`}</table></div>`);
    body.querySelector('#b-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await A.post('/api/admin/loyalty', K.values(e.target)); secBonus(body, q); } catch (err) { K.msg(body.querySelector('#b-msg'), err.message); }
    });
    let deb; body.querySelector('#b-q').addEventListener('input', (e) => { clearTimeout(deb); const v = e.target.value; deb = setTimeout(() => secBonus(body, v).then(() => { const i = body.querySelector('#b-q'); i.focus(); i.setSelectionRange(v.length, v.length); }), 300); });
  }

  // =================================================================== WEEKLY HOURS (shown inside the Öppettider tab)
  // The owner sets, per weekday: closed or not, opening hours (table bookings) and online-ordering hours.
  async function renderWeeklyHours(host) {
    let c;
    try { c = await A.send('GET', '/api/admin/config'); } catch (e) { return; }
    const closed = new Set(c.closedDays || []);
    const val = (key, d, i) => hhmm(c[key][d][i] === 1440 ? 1439 : c[key][d][i]);
    host.innerHTML = K.card(`<form class="k-form" id="wh-form"><div class="k-h">${t('weekly')}</div><p class="k-sub">${t('weeklyHelp')}</p>
      <div class="k-scroll"><table class="k-table wh"><tr><th></th><th>${t('closed')}</th><th>${t('whOpen')}</th><th>${t('whOrder')}</th></tr>
      ${WEEK.map((d) => `<tr data-d="${d}"><td><b>${dayName(d)}</b></td><td><input type="checkbox" data-closed ${closed.has(d) ? 'checked' : ''} style="width:1.4rem;height:1.4rem"></td>
        <td><input type="time" data-h="openHours" data-i="0" value="${val('openHours', d, 0)}"> – <input type="time" data-h="openHours" data-i="1" value="${val('openHours', d, 1)}"></td>
        <td><input type="time" data-h="orderHours" data-i="0" value="${val('orderHours', d, 0)}"> – <input type="time" data-h="orderHours" data-i="1" value="${val('orderHours', d, 1)}"></td></tr>`).join('')}
      </table></div><div><button class="k-btn">${t('save')}</button> <span class="k-msg"></span></div></form>`);
    const form = host.querySelector('#wh-form');
    const sync = () => form.querySelectorAll('tr[data-d]').forEach((tr) => { const off = tr.querySelector('[data-closed]').checked; tr.querySelectorAll('input[type=time]').forEach((i) => { i.disabled = off; }); tr.style.opacity = off ? 0.55 : 1; });
    form.addEventListener('change', sync); sync();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = form.querySelector('.k-msg');
      const patch = { openHours: {}, orderHours: {}, closedDays: [] };
      for (const tr of form.querySelectorAll('tr[data-d]')) {
        const d = Number(tr.dataset.d);
        if (tr.querySelector('[data-closed]').checked) patch.closedDays.push(d);
        for (const key of ['openHours', 'orderHours']) {
          const a = mins(tr.querySelector(`[data-h="${key}"][data-i="0"]`).value), b = mins(tr.querySelector(`[data-h="${key}"][data-i="1"]`).value);
          if (a == null || b == null || a >= b) return K.msg(msg, dayName(d) + ': ' + t('whBad'));
          patch[key][d] = [a, b];
        }
      }
      try { await A.post('/api/admin/config', patch); flash(msg, t('saved'), true); } catch (err) { K.msg(msg, err.message); }
    });
  }
  A.renderWeeklyHours = renderWeeklyHours;
  const whCss = document.createElement('style');
  whCss.textContent = '.k-table.wh input[type=time]{font:inherit;padding:0.45rem 0.4rem;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);width:6.4rem !important;min-width:0}.k-table.wh td{white-space:nowrap;padding:0.4rem 0.35rem}.k-table.wh{min-width:30rem}';
  document.head.appendChild(whCss);

  // =================================================================== SETTINGS
  async function renderSettings(el) {
    el.innerHTML = '<p class="muted-center">…</p>';
    let c, menu;
    try { [c, menu] = await Promise.all([A.send('GET', '/api/admin/config'), A.send('GET', '/api/admin/menu')]); } catch (e) { el.innerHTML = `<p class="k-msg err">${esc(e.message)}</p>`; return; }
    const co = c.company || {};
    const items = menu.categories.flatMap((cat) => cat.items.map((it) => ({ id: it.id, name: it.name, cat: cat.name })));
    const section = (id, title, inner) => K.card(`<form class="k-form" data-sec="${id}"><div class="k-h">${title}</div>${inner}<div><button class="k-btn">${t('save')}</button> <span class="k-msg"></span></div></form>`);

    el.innerHTML = '<div class="k-wrap">'
      + section('vat', t('vat'), `<p class="k-sub">${t('vatHelp', { p: c.vat.pickup, d: c.vat.dinein })}</p>
          <label class="k-check"><input type="checkbox" name="custom" ${c.vat.custom ? 'checked' : ''}>${t('vatCustom')}</label>
          <div class="k-row"><label>${t('vatPickup')}<input name="pickup" type="number" min="0" max="30" value="${c.vat.pickup}"></label><label>${t('vatDine')}<input name="dinein" type="number" min="0" max="30" value="${c.vat.dinein}"></label></div>`)
      + section('tips', t('tips'), `<label class="k-check"><input type="checkbox" name="enabled" ${c.tips.enabled ? 'checked' : ''}>${t('tipsOn')}</label><label>${t('presets')}<input name="presets" value="${esc(c.tips.presets.join(', '))}"></label>`)
      + section('serviceFee', t('fee'), `<label class="k-check"><input type="checkbox" name="enabled" ${c.serviceFee.enabled ? 'checked' : ''}>${t('feeOn')}</label>
          <div class="k-row"><label>${t('type')}<select name="type"><option value="fixed" ${c.serviceFee.type === 'fixed' ? 'selected' : ''}>${t('fixed')}</option><option value="percent" ${c.serviceFee.type === 'percent' ? 'selected' : ''}>${t('percent')}</option></select></label>
          <label>${t('value')}<input name="value" type="number" min="0" value="${c.serviceFee.value}"></label><label>${t('feeLabel')}<input name="label" maxlength="40" value="${esc(c.serviceFee.label)}"></label><label>${t('feeLabelEn')}<input name="label_en" maxlength="40" value="${esc(c.serviceFee.label_en)}"></label></div>`)
      + section('loyalty', t('loyalty'), `<label class="k-check"><input type="checkbox" name="enabled" ${c.loyalty.enabled ? 'checked' : ''}>${t('loyaltyOn')}</label>
          <div class="k-row"><label>${t('loyPercent')}<input name="percent" type="number" min="1" max="30" value="${c.loyalty.percent}"></label><label>${t('loyMin')}<input name="minRedeem" type="number" min="1" value="${c.loyalty.minRedeem}"></label></div>`)
      + section('crossSell', t('xsell'), `<label class="k-check"><input type="checkbox" name="enabled" ${c.crossSell.enabled ? 'checked' : ''}>${t('xsellOn')}</label><p class="k-sub">${t('xsellHelp')}</p>
          <select id="xs-pick" multiple size="8">${items.map((it) => `<option value="${esc(it.id)}" ${c.crossSell.itemIds.includes(it.id) ? 'selected' : ''}>${esc(it.cat)} — ${esc(it.name)}</option>`).join('')}</select>`)
      + section('mail', t('mail'), `<p class="k-sub">${c.mail.configured ? '✓ ' + esc(t('mailOk', { t: c.mail.transport, f: c.mail.from })) : '⚠ ' + esc(t('mailOff'))}</p>
          <label>${t('notify')}<input name="notifyEmail" maxlength="200" value="${esc(c.notifyEmail)}" placeholder="info@ichiban.biz"></label>
          <div><button type="button" class="k-btn ghost" id="mail-test" ${c.mail.configured ? '' : 'disabled'}>${t('testMail')}</button></div>
`)
      + section('payment', t('pay'), `<p class="k-sub">${esc(t('payInfo', { s: c.stripe ? t('on') : t('off'), w: c.swish ? t('on') : t('off'), m: c.sms ? t('on') : t('off') }))}</p>
          <label class="k-check"><input type="checkbox" name="payAtRestaurant" ${c.payAtRestaurant ? 'checked' : ''}>${t('payAtRest')}</label><p class="k-sub">${t('payAtRestHelp')}</p>`)
      + section('company', t('company'), `<div class="k-row"><label>${t('cName')}<input name="name" maxlength="80" value="${esc(co.name || '')}"></label><label>${t('orgNr')}<input name="orgNr" maxlength="20" value="${esc(co.orgNr || '')}"></label><label>${t('vatNr')}<input name="vatNr" maxlength="20" value="${esc(co.vatNr || '')}" placeholder="SE5566778899 01"></label></div>
          <label>${t('address')}<input name="address" maxlength="160" value="${esc(co.address || '')}" placeholder="Södra Vägen 91, 412 63 Göteborg"></label>
          <div class="k-row"><label>${t('phone')}<input name="phone" maxlength="30" value="${esc(co.phone || '')}"></label><label>${t('email')}<input name="email" maxlength="120" value="${esc(co.email || '')}"></label><label>${t('bankgiro')}<input name="bankgiro" maxlength="20" value="${esc(co.bankgiro || '')}"></label>
          <label>${t('swish')}<input name="swish" maxlength="20" value="${esc(co.swish || '')}"></label><label>${t('iban')}<input name="iban" maxlength="40" value="${esc(co.iban || '')}"></label><label>${t('invoiceStart')}<input name="invoiceStart" type="number" min="1" value="${c.invoiceStart}"></label></div>
          <label class="k-check"><input type="checkbox" name="fskatt" ${co.fskatt ? 'checked' : ''}>${t('fskatt')}</label>`)
      + '</div>';

    el.querySelectorAll('form[data-sec]').forEach((form) => form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const sec = form.dataset.sec, v = K.values(form), msg = form.querySelector('.k-msg');
      let patch;
      if (sec === 'vat') patch = { vat: v.custom ? { pickup: v.pickup, dinein: v.dinein } : null };
      else if (sec === 'tips') patch = { tips: { enabled: v.enabled, presets: String(v.presets).split(/[,\s]+/).filter(Boolean) } };
      else if (sec === 'crossSell') patch = { crossSell: { enabled: v.enabled, itemIds: [...form.querySelector('#xs-pick').selectedOptions].map((o) => o.value) } };
      else if (sec === 'mail') patch = { notifyEmail: v.notifyEmail };
      else if (sec === 'payment') patch = { payAtRestaurant: v.payAtRestaurant };
      else if (sec === 'company') patch = { company: v, invoiceStart: v.invoiceStart };
      else patch = { [sec]: v };
      try { await A.post('/api/admin/config', patch); flash(msg, t('saved'), true); if (sec === 'vat') renderSettings(el); } catch (err) { K.msg(msg, err.message); }
    }));
    const mt = el.querySelector('#mail-test');
    if (mt) mt.addEventListener('click', async () => {
      const msg = mt.closest('form').querySelector('.k-msg');
      mt.disabled = true;
      try { const r = await A.post('/api/admin/mail-test', { to: mt.closest('form').querySelector('[name=notifyEmail]').value }); flash(msg, t('testSent', { to: r.to }), true); } catch (err) { K.msg(msg, err.message); }
      mt.disabled = false;
    });
  }

  A.registerTab({ id: 'offers', label: { sv: T.sv.offers, en: T.en.offers, zh: T.zh.offers }, render: renderOffers });
  A.registerTab({ id: 'settings', label: { sv: T.sv.settings, en: T.en.settings, zh: T.zh.settings }, render: renderSettings });
})();
