// Back-office screens: Kassa (till + phone orders), Kalender, Rapporter, Personal, Fakturor.
// Registered through window.IchibanAdmin; data from server/modules/backoffice.js.
(function () {
  'use strict';
  const A = window.IchibanAdmin; if (!A || !A.kit) return;
  const K = A.kit, esc = A.esc, pad3 = A.pad3;

  // ---------------------------------------------------------------- words (sv / en / zh)
  const W = {
    sv: {
      search: 'Sök rätt…', cart: 'Varukorg', empty: 'Tryck på en rätt för att lägga till.', subtotal: 'Delsumma', discount: 'Rabatt (kr)', tip: 'Dricks (kr)', total: 'Att betala',
      modeTill: 'Kassa', modePhone: 'Telefonorder', name: 'Namn', phone: 'Telefon', time: 'Tid', date: 'Datum', note: 'Meddelande till köket', takeaway: 'Ta med', eatHere: 'Ät här', guests: 'Gäster',
      cash: 'Kontant', card: 'Kort', swish: 'Swish', payLater: 'Betalas senare', save: 'Spara', savePhone: 'Lägg telefonorder', clear: 'Töm', print: 'Skriv ut kvitto', done: 'Order #{n} sparad — {sum}',
      tillNote: 'Kassan registrerar försäljning för köket och rapporterna. Den är inte ett certifierat kassaregister med kontrollenhet — kort- och kontantköp ska fortfarande slås in i restaurangens certifierade kassa (Zettle).',
      unpaid: 'Obetalda ordrar', markPaid: 'Ta betalt', option: 'Välj', soldOut: 'slut', receipt: 'KVITTO', paid: 'BETALD', notPaid: 'EJ BETALD',
      mon: 'Mån', tue: 'Tis', wed: 'Ons', thu: 'Tors', fri: 'Fre', sat: 'Lör', sun: 'Sön', closed: 'Stängt', orders: 'Ordrar', bookings: 'Bokningar', noOrders: 'Inga ordrar den dagen.', noBookings: 'Inga bokningar den dagen.', guestsN: '{n} gäster', pickDay: 'Tryck på en dag för att se detaljer.',
      today: 'Idag', yesterday: 'Igår', d7: '7 dagar', thisMonth: 'Denna månad', lastMonth: 'Förra månaden', custom: 'Eget', from: 'Från', to: 'Till', show: 'Visa',
      revenue: 'Försäljning', count: 'Antal ordrar', average: 'Snittorder', vat: 'varav moms', vatSplit: 'Moms per momssats', vatGross: 'Försäljning inkl. moms', vatNet: 'Netto', vatAmt: 'Moms', vatHelp: 'Avhämtning 6 %, ät här 12 %. Dricks är inte momsbelagd och ingår inte här.', tips: 'Dricks', discounts: 'Rabatter', refunds: 'Återbetalt', cancelled: 'Avbrutna',
      online: 'Betalt online', atRest: 'I restaurangen', byPay: 'Per betalsätt', byService: 'Typ', byDay: 'Per dag', byHour: 'Per timme', top: 'Mest sålda rätter', csvOrders: 'Ordrar (CSV)', csvItems: 'Rätter (CSV)', dayReport: 'Skriv ut dagsrapport', noData: 'Ingen försäljning i perioden.',
      'pm.cash': 'Kontant', 'pm.card': 'Kort (terminal)', 'pm.swish-manual': 'Swish (i kassan)', 'pm.pickup': 'Ej betald', 'pm.online': 'Kort online', 'pm.swish': 'Swish online', 'sv.pickup': 'Ta med', 'sv.dinein': 'Ät här',
      segClock: 'Stämpla', segCards: 'Tidkort', segStaff: 'Personal', segPay: 'Löneunderlag', clockHint: 'Slå din personliga kod för att stämpla in eller ut.', in: 'In', out: 'Ut', clockedIn: 'Inne nu', nobodyIn: 'Ingen är instämplad.', since: 'sedan {t}',
      msgIn: '{n} stämplade IN', msgOut: '{n} stämplade UT', break: 'Rast (min)', hours: 'Timmar', who: 'Vem', add: 'Lägg till', edit: 'Ändra', del: 'Ta bort', cancel: 'Avbryt', ongoing: 'pågår', noCards: 'Inga tidkort i perioden.', addCard: 'Lägg till pass manuellt',
      access: 'Inloggning i översikten', accNone: 'Ingen — bara stämpelklocka', accKok: 'Kök — bara köksskärmen i appen', accKassa: 'Kassa', accAdmin: 'Admin', accOwner: 'Ägare', accHelp: 'Med Kassa, Admin eller Ägare loggar personen in på /personal med sin egen kod, som då måste ha 6 siffror.', role: 'Roll', rate: 'Timlön (kr)', code: 'Kod (4–6 siffror)', codeKeep: 'lämna tom för att behålla', active: 'Aktiv', inactive: 'Inaktiv', newStaff: 'Ny medarbetare', noStaff: 'Ingen personal upplagd ännu.', confirmDel: 'Ta bort? Personer med registrerade timmar inaktiveras i stället.',
      shifts: 'Pass', gross: 'Brutto', sum: 'Summa', payNote: 'Underlag till bokföringen/lönekontoret: arbetade timmar × timlön. Ingen skatt, semesterersättning, OB eller arbetsgivaravgift är beräknad.', openShifts: '{n} pågående pass är inte medräknade.', csvPay: 'Löneunderlag (CSV)', noPay: 'Inga avslutade pass i perioden.',
      newInv: 'Ny faktura', invoices: 'Fakturor', noInv: 'Inga fakturor ännu.', draft: 'Utkast', sent: 'Skickad', paidSt: 'Betald', void: 'Makulerad', customer: 'Kund', orgNr: 'Org.nr', address: 'Adress', email: 'E-post', reference: 'Er referens', invDate: 'Fakturadatum', dueDate: 'Förfallodatum',
      desc: 'Beskrivning', qty: 'Antal', unit: 'À-pris inkl. moms', vatRate: 'Moms', addLine: '+ Rad', invNote: 'Meddelande på fakturan', saveDraft: 'Spara utkast', open: 'Öppna / skriv ut', send: 'Mejla till kund', markSent: 'Markera skickad', markPaidInv: 'Markera betald', voidInv: 'Makulera', back: '← Tillbaka',
      confirmVoid: 'Makulera fakturan? Numret behålls och kan inte återanvändas.', confirmSend: 'Mejla fakturan till {e}? Den får ett nummer och kan sedan inte ändras.', sentOk: 'Fakturan mejlades.', noMail: 'E-post är inte inställd på servern — öppna fakturan och skicka den som PDF.',
      sellerMissing: 'Företagsuppgifter (org.nr, momsreg.nr, bankgiro) saknas — fyll i dem under Inställningar innan första fakturan skickas.', dueLbl: 'förfaller {d}', nr: 'Nr', locked: 'Fakturan är numrerad och låst. Makulera den och skapa en ny om något är fel.',
    },
    en: {
      search: 'Search dish…', cart: 'Cart', empty: 'Tap a dish to add it.', subtotal: 'Subtotal', discount: 'Discount (kr)', tip: 'Tip (kr)', total: 'To pay',
      modeTill: 'Till', modePhone: 'Phone order', name: 'Name', phone: 'Phone', time: 'Time', date: 'Date', note: 'Note to the kitchen', takeaway: 'Take away', eatHere: 'Eat here', guests: 'Guests',
      cash: 'Cash', card: 'Card', swish: 'Swish', payLater: 'Pay later', save: 'Save', savePhone: 'Place phone order', clear: 'Clear', print: 'Print receipt', done: 'Order #{n} saved — {sum}',
      tillNote: 'The till records sales for the kitchen and the reports. It is not a certified Swedish cash register with a control unit — card and cash sales must still be rung up in the restaurant\'s certified register (Zettle).',
      unpaid: 'Unpaid orders', markPaid: 'Take payment', option: 'Choose', soldOut: 'sold out', receipt: 'RECEIPT', paid: 'PAID', notPaid: 'NOT PAID',
      mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun', closed: 'Closed', orders: 'Orders', bookings: 'Bookings', noOrders: 'No orders that day.', noBookings: 'No bookings that day.', guestsN: '{n} guests', pickDay: 'Tap a day to see the details.',
      today: 'Today', yesterday: 'Yesterday', d7: '7 days', thisMonth: 'This month', lastMonth: 'Last month', custom: 'Custom', from: 'From', to: 'To', show: 'Show',
      revenue: 'Sales', count: 'Orders', average: 'Average order', vat: 'incl. VAT', vatSplit: 'VAT by rate', vatGross: 'Sales incl. VAT', vatNet: 'Net', vatAmt: 'VAT', vatHelp: 'Take-away 6%, eat-in 12%. Tips carry no VAT and are not included here.', tips: 'Tips', discounts: 'Discounts', refunds: 'Refunded', cancelled: 'Cancelled',
      online: 'Paid online', atRest: 'In the restaurant', byPay: 'By payment method', byService: 'Type', byDay: 'By day', byHour: 'By hour', top: 'Best-selling dishes', csvOrders: 'Orders (CSV)', csvItems: 'Dishes (CSV)', dayReport: 'Print day report', noData: 'No sales in this period.',
      'pm.cash': 'Cash', 'pm.card': 'Card (terminal)', 'pm.swish-manual': 'Swish (at the till)', 'pm.pickup': 'Not paid', 'pm.online': 'Card online', 'pm.swish': 'Swish online', 'sv.pickup': 'Take away', 'sv.dinein': 'Eat here',
      segClock: 'Clock in/out', segCards: 'Timecards', segStaff: 'Staff', segPay: 'Pay summary', clockHint: 'Enter your personal code to clock in or out.', in: 'In', out: 'Out', clockedIn: 'In now', nobodyIn: 'Nobody is clocked in.', since: 'since {t}',
      msgIn: '{n} clocked IN', msgOut: '{n} clocked OUT', break: 'Break (min)', hours: 'Hours', who: 'Who', add: 'Add', edit: 'Edit', del: 'Remove', cancel: 'Cancel', ongoing: 'ongoing', noCards: 'No timecards in this period.', addCard: 'Add a shift by hand',
      access: 'Dashboard login', accNone: 'None — time clock only', accKok: 'Kitchen — only the kitchen screen in the app', accKassa: 'Till', accAdmin: 'Admin', accOwner: 'Owner', accHelp: 'With Till, Admin or Owner the person logs in at /personal with their own code, which must then have 6 digits.', role: 'Role', rate: 'Hourly rate (kr)', code: 'Code (4–6 digits)', codeKeep: 'leave empty to keep', active: 'Active', inactive: 'Inactive', newStaff: 'New staff member', noStaff: 'No staff added yet.', confirmDel: 'Remove? People with recorded hours are deactivated instead.',
      shifts: 'Shifts', gross: 'Gross', sum: 'Total', payNote: 'A summary for the accountant: hours worked × hourly rate. No tax, holiday pay, unsocial-hours pay or employer fees are calculated.', openShifts: '{n} ongoing shifts are not included.', csvPay: 'Pay summary (CSV)', noPay: 'No finished shifts in this period.',
      newInv: 'New invoice', invoices: 'Invoices', noInv: 'No invoices yet.', draft: 'Draft', sent: 'Sent', paidSt: 'Paid', void: 'Void', customer: 'Customer', orgNr: 'Company no.', address: 'Address', email: 'Email', reference: 'Their reference', invDate: 'Invoice date', dueDate: 'Due date',
      desc: 'Description', qty: 'Qty', unit: 'Unit price incl. VAT', vatRate: 'VAT', addLine: '+ Line', invNote: 'Message on the invoice', saveDraft: 'Save draft', open: 'Open / print', send: 'Email to customer', markSent: 'Mark as sent', markPaidInv: 'Mark as paid', voidInv: 'Void', back: '← Back',
      confirmVoid: 'Void this invoice? The number is kept and can never be reused.', confirmSend: 'Email the invoice to {e}? It gets a number and can no longer be changed.', sentOk: 'Invoice emailed.', noMail: 'Email is not set up on the server — open the invoice and send it as a PDF.',
      sellerMissing: 'Company details (company no., VAT no., bankgiro) are missing — fill them in under Settings before sending the first invoice.', dueLbl: 'due {d}', nr: 'No.', locked: 'This invoice is numbered and locked. Void it and create a new one if something is wrong.',
    },
    zh: {
      search: '搜索菜品…', cart: '购物车', empty: '点击菜品添加。', subtotal: '小计', discount: '折扣 (kr)', tip: '小费 (kr)', total: '应付',
      modeTill: '收银', modePhone: '电话订单', name: '姓名', phone: '电话', time: '时间', date: '日期', note: '给厨房的备注', takeaway: '外带', eatHere: '堂食', guests: '人数',
      cash: '现金', card: '刷卡', swish: 'Swish', payLater: '稍后付款', save: '保存', savePhone: '提交电话订单', clear: '清空', print: '打印小票', done: '订单 #{n} 已保存 — {sum}',
      tillNote: '此收银功能为厨房和报表记录销售，但不是带控制单元的瑞典认证收银机 — 刷卡和现金交易仍须在餐厅的认证收银机 (Zettle) 上登记。',
      unpaid: '未付款订单', markPaid: '收款', option: '选择', soldOut: '售罄', receipt: '小票', paid: '已付款', notPaid: '未付款',
      mon: '一', tue: '二', wed: '三', thu: '四', fri: '五', sat: '六', sun: '日', closed: '停业', orders: '订单', bookings: '预订', noOrders: '当天没有订单。', noBookings: '当天没有预订。', guestsN: '{n} 人', pickDay: '点击日期查看详情。',
      today: '今天', yesterday: '昨天', d7: '7 天', thisMonth: '本月', lastMonth: '上月', custom: '自定义', from: '开始', to: '结束', show: '查看',
      revenue: '销售额', count: '订单数', average: '平均订单', vat: '含增值税', vatSplit: '按税率分列增值税', vatGross: '含税销售额', vatNet: '净额', vatAmt: '增值税', vatHelp: '外带 6%，堂食 12%。小费不计增值税，不包含在内。', tips: '小费', discounts: '折扣', refunds: '已退款', cancelled: '已取消',
      online: '在线支付', atRest: '到店支付', byPay: '按付款方式', byService: '类型', byDay: '按天', byHour: '按小时', top: '最畅销菜品', csvOrders: '订单 (CSV)', csvItems: '菜品 (CSV)', dayReport: '打印日报表', noData: '该时段没有销售。',
      'pm.cash': '现金', 'pm.card': '刷卡 (终端)', 'pm.swish-manual': 'Swish (收银台)', 'pm.pickup': '未付款', 'pm.online': '在线刷卡', 'pm.swish': '在线 Swish', 'sv.pickup': '外带', 'sv.dinein': '堂食',
      segClock: '打卡', segCards: '工时卡', segStaff: '员工', segPay: '工资汇总', clockHint: '输入个人代码打卡上班或下班。', in: '上班', out: '下班', clockedIn: '当前在岗', nobodyIn: '目前无人打卡。', since: '自 {t}',
      msgIn: '{n} 已打卡上班', msgOut: '{n} 已打卡下班', break: '休息 (分钟)', hours: '小时', who: '员工', add: '添加', edit: '修改', del: '删除', cancel: '取消', ongoing: '进行中', noCards: '该时段没有工时卡。', addCard: '手动添加班次',
      access: '后台登录', accNone: '无 — 仅打卡', accKok: '厨房 — 只能用 App 里的厨房屏幕', accKassa: '收银', accAdmin: '管理', accOwner: '老板', accHelp: '设为收银、管理或老板后，此人可在 /personal 用自己的密码登录，密码须为 6 位数字。', role: '职位', rate: '时薪 (kr)', code: '代码 (4–6 位数字)', codeKeep: '留空则保持不变', active: '在职', inactive: '停用', newStaff: '新员工', noStaff: '还没有添加员工。', confirmDel: '删除？有工时记录的员工将改为停用。',
      shifts: '班次', gross: '税前', sum: '合计', payNote: '给会计的汇总：工作小时 × 时薪。未计算税款、假期工资、加班补贴或雇主费用。', openShifts: '{n} 个进行中的班次未计入。', csvPay: '工资汇总 (CSV)', noPay: '该时段没有已结束的班次。',
      newInv: '新发票', invoices: '发票', noInv: '还没有发票。', draft: '草稿', sent: '已发送', paidSt: '已付款', void: '已作废', customer: '客户', orgNr: '公司注册号', address: '地址', email: '邮箱', reference: '对方联系人', invDate: '发票日期', dueDate: '到期日',
      desc: '说明', qty: '数量', unit: '含税单价', vatRate: '增值税', addLine: '+ 行', invNote: '发票备注', saveDraft: '保存草稿', open: '打开 / 打印', send: '邮件发给客户', markSent: '标记为已发送', markPaidInv: '标记为已付款', voidInv: '作废', back: '← 返回',
      confirmVoid: '作废此发票？编号保留且不能再使用。', confirmSend: '将发票发送到 {e}？发票将获得编号且不能再修改。', sentOk: '发票已发送。', noMail: '服务器未设置邮件 — 请打开发票并以 PDF 发送。',
      sellerMissing: '缺少公司信息（注册号、增值税号、bankgiro）— 发送第一张发票前请在设置中填写。', dueLbl: '{d} 到期', nr: '编号', locked: '此发票已编号并锁定。如有错误请作废后重新创建。',
    },
  };
  const t = (k, vars) => String((W[A.lang] && W[A.lang][k]) || W.sv[k] || k).replace(/\{(\w+)\}/g, (_, v) => (vars && vars[v] !== undefined ? vars[v] : ''));
  const dish = (it) => (A.lang !== 'sv' && it.name_en ? it.name_en : it.name);
  const hm = (iso) => new Date(iso).toLocaleTimeString(A.locale, { hour: '2-digit', minute: '2-digit' });
  const hrs = (min) => (Math.round(min / 6) / 10).toLocaleString('sv-SE');
  const num = (v) => parseFloat(String(v).replace(',', '.')) || 0;
  const shift = (dateStr, days) => { const d = new Date(dateStr + 'T12:00'); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const localInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  const css = document.createElement('style');
  css.textContent = `
  .o-till { display:grid; grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr); gap:0.9rem; align-items:start; }
  @media (max-width:720px){ .o-till { grid-template-columns:1fr; } }
  main:has(.o-wide) { max-width:1100px; }
  .o-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(128px,1fr)); gap:0.45rem; }
  .o-item { min-height:64px; text-align:left; padding:0.55rem 0.65rem; border-radius:10px; border:1px solid var(--line); background:var(--card); color:var(--ink); font:inherit; font-size:0.92rem; line-height:1.25; display:flex; flex-direction:column; justify-content:space-between; gap:0.25rem; cursor:pointer; }
  .o-item b { font-weight:600; } .o-item span { color:var(--gold); font-weight:700; font-size:0.88rem; } .o-item.sold { opacity:0.55; }
  .o-item:active { border-color:var(--aka); }
  .o-cat { margin:0.9rem 0 0.4rem; font-size:0.78rem; text-transform:uppercase; letter-spacing:0.14em; color:var(--faint); }
  .o-cart { position:sticky; top:5.2rem; }
  .o-line { display:grid; grid-template-columns:1fr auto auto; gap:0.5rem; align-items:center; padding:0.35rem 0; border-bottom:1px dashed var(--line); }
  .o-line small { color:var(--dim); display:block; }
  .o-qty { display:flex; align-items:center; gap:0.3rem; } .o-qty button { width:40px; height:40px; border-radius:9px; border:1px solid var(--line); background:var(--bg); color:var(--ink); font-size:1.2rem; font-weight:700; }
  .o-tot { display:flex; justify-content:space-between; padding:0.25rem 0; color:var(--dim); } .o-tot.big { color:var(--ink); font-size:1.35rem; font-weight:800; border-top:1px solid var(--line); margin-top:0.3rem; padding-top:0.55rem; }
  .o-pay { display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; margin-top:0.7rem; } .o-pay button { min-height:54px; font-size:1.02rem; }
  .o-note { color:var(--faint); font-size:0.8rem; line-height:1.4; margin-top:0.8rem; }
  .o-cal { display:grid; grid-template-columns:repeat(7,1fr); gap:0.3rem; }
  .o-cal .hd { text-align:center; color:var(--faint); font-size:0.75rem; text-transform:uppercase; letter-spacing:0.1em; padding:0.2rem 0; }
  .o-day { min-height:74px; border-radius:10px; border:1px solid var(--line); background:var(--card); color:var(--ink); font:inherit; text-align:left; padding:0.35rem 0.45rem; display:flex; flex-direction:column; gap:0.1rem; cursor:pointer; }
  .o-day .n { font-weight:700; } .o-day .v { font-size:0.74rem; color:var(--dim); line-height:1.25; } .o-day .v b { color:var(--gold); }
  .o-day.today { border-color:var(--gold); } .o-day.sel { border-color:var(--aka); box-shadow:0 0 0 1px var(--aka); } .o-day.closed { background:repeating-linear-gradient(135deg,var(--card),var(--card) 6px,rgba(169,26,62,.18) 6px,rgba(169,26,62,.18) 12px); }
  .o-day.blank { visibility:hidden; }
  .o-nav { display:flex; align-items:center; justify-content:space-between; gap:0.6rem; margin-bottom:0.7rem; } .o-nav b { font-size:1.15rem; text-transform:capitalize; }
  .o-rowbtn { display:flex; align-items:center; gap:0.7rem; width:100%; text-align:left; padding:0.6rem 0.2rem; border:0; border-bottom:1px solid var(--line); background:none; color:var(--ink); font:inherit; cursor:pointer; min-height:44px; }
  .o-rowbtn .grow { flex:1; min-width:0; } .o-rowbtn small { color:var(--dim); }
  .o-pad { display:grid; grid-template-columns:repeat(3,1fr); gap:0.5rem; max-width:300px; margin:0.8rem auto 0; }
  .o-pad button { height:62px; border-radius:12px; border:1px solid var(--line); background:var(--bg); color:var(--ink); font:inherit; font-size:1.5rem; font-weight:700; }
  .o-pad button.go { background:var(--aka); border-color:var(--aka); color:#fff; font-size:1.05rem; }
  .o-code { text-align:center; font-size:2rem; letter-spacing:0.5em; min-height:2.6rem; font-weight:700; }
  .o-lines input, .o-lines select { min-width:0; }
  .o-lrow { display:grid; grid-template-columns:minmax(0,3fr) 4.5rem 6.5rem 5rem 2.6rem; gap:0.4rem; margin-bottom:0.4rem; }
  @media (max-width:560px){ .o-lrow { grid-template-columns:1fr 1fr 1fr 2.6rem; } .o-lrow input:first-child { grid-column:1/-1; } }
  .o-flex { display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center; }
  .o-spread { display:flex; justify-content:space-between; align-items:center; gap:0.6rem; flex-wrap:wrap; }
  `;
  document.head.appendChild(css);

  const pmLabel = (m) => t('pm.' + m) !== 'pm.' + m ? t('pm.' + m) : m;
  // a module tab keeps its own element; re-render in place when the language changes
  const guard = (el, token) => el.isConnected && el.dataset.screen === token;

  // ================================================================ 1. Kassa
  const till = { menu: null, cart: [], q: '', mode: 'till', svc: 'pickup', last: null, msg: '', unpaid: [] };
  const cartKey = (l) => l.id + '::' + (l.option || '');
  function tillItems() { return till.menu ? till.menu.categories.flatMap((c) => c.items) : []; }
  function tillFind(id) { return tillItems().find((i) => i.id === id); }
  function tillSubtotal() { return till.cart.reduce((s, l) => { const it = tillFind(l.id); return s + (it ? it.price * l.qty : 0); }, 0); }
  function receiptHtml(o) {
    const lines = o.lines.map((l) => `<div class="t-line"><span>${l.qty} x ${esc(l.name)}${l.option ? ' / ' + esc(l.option) : ''}</span><span>${l.lineTotal} kr</span></div>`).join('');
    const rate = o.vatRate != null ? o.vatRate : (o.serviceType === 'dinein' ? 12 : 6);
    const vat = o.vat != null ? o.vat : Math.round((o.total - (o.tip || 0)) * rate / (100 + rate));
    // a receipt only for an order that is paid and stands; otherwise an order slip that says it is no receipt, without VAT
    const valid = o.paid && !o.refunded && o.status !== 'cancelled';
    return `<div class="ticket">
      <div style="text-align:center;font-weight:bold;font-size:14pt">ICHIBAN SUSHI</div>
      <div class="t-sub">Sodra Vagen 91, Goteborg<br>${esc(new Date(o.createdAt).toLocaleString('sv-SE'))}</div>
      <div class="t-num">#${pad3(o.number)}</div>
      ${valid ? '' : `<div style="text-align:center;font-weight:bold;border:2px solid #000;padding:1mm;margin:1mm 0">${o.refunded ? 'ATERBETALD' : o.status === 'cancelled' ? 'AVBRUTEN' : 'EJ BETALD'} - EJ KVITTO</div>`}
      <hr>${lines}<hr>
      ${o.discount ? `<div class="t-line"><span>${esc(o.discount.label)}</span><span>-${o.discount.amount} kr</span></div>` : ''}
      ${o.tip ? `<div class="t-line"><span>Dricks</span><span>${o.tip} kr</span></div>` : ''}
      <div class="t-line" style="font-weight:bold"><span>Summa</span><span>${o.total} kr</span></div>
      ${valid ? `<div class="t-line"><span>varav moms ${rate}%</span><span>${vat} kr</span></div>` : ''}
      <div class="t-line"><span>${valid ? 'BETALD' : o.refunded ? 'ATERBETALD' : o.status === 'cancelled' ? 'AVBRUTEN' : 'EJ BETALD'}</span><span>${esc(W.sv['pm.' + o.paymentMethod] || o.paymentMethod)}</span></div>
      ${o.customer && o.customer.name && o.customer.name !== 'Kassa' ? `<div class="t-cust">${esc(o.customer.name)}${o.customer.phone ? ' - ' + esc(o.customer.phone) : ''}</div>` : ''}
      <div class="t-sub" style="margin-top:3mm">Tack och valkommen ater!</div>
    </div>`;
  }
  function renderTill(el) {
    el.dataset.screen = 'till';
    const phone = till.mode === 'phone';
    el.innerHTML = `<div class="o-wide"></div>
      <div id="o-mode"></div>
      <div class="o-till">
        <div>
          <div class="k-form"><input id="o-q" placeholder="${esc(t('search'))}" value="${esc(till.q)}" autocomplete="off"></div>
          <div id="o-menu"><p class="k-muted" style="padding:1rem 0">…</p></div>
        </div>
        <div class="card o-cart">
          <div class="k-h">${t('cart')}</div>
          <div id="o-lines"></div>
          <div id="o-sum"></div>
          <div class="k-form" style="margin-top:0.7rem">
            <div class="k-row"><label>${t('discount')}<input id="o-disc" type="number" min="0" inputmode="numeric" value=""></label><label>${t('tip')}<input id="o-tip" type="number" min="0" inputmode="numeric" value=""></label></div>
            <div class="k-seg" id="o-svc"></div>
            <div class="k-row" id="o-guests-row" ${till.svc === 'dinein' ? '' : 'hidden'}><label>${t('guests')}<input id="o-guests" type="number" min="1" max="40" value="2"></label></div>
            ${phone ? `<div class="k-row"><label>${t('name')}<input id="o-name" maxlength="80"></label><label>${t('phone')}<input id="o-phone" type="tel" maxlength="30"></label></div>
            <div class="k-row"><label>${t('date')}<input id="o-date" type="date" value="${K.today()}"></label><label>${t('time')}<input id="o-time" type="time" step="300"></label></div>` : ''}
            <label>${t('note')}<input id="o-note" maxlength="300"></label>
          </div>
          <div class="o-pay">
            ${phone ? `<button class="k-btn" data-pay="pickup" style="grid-column:1/-1">${t('savePhone')}</button>`
              : `<button class="k-btn ok" data-pay="cash">${t('cash')}</button><button class="k-btn" data-pay="card">${t('card')}</button><button class="k-btn gold" data-pay="swish-manual">${t('swish')}</button><button class="k-btn ghost" data-pay="pickup">${t('payLater')}</button>`}
          </div>
          <div class="o-flex" style="margin-top:0.6rem"><button class="k-btn ghost sm" id="o-clear" style="min-height:40px">${t('clear')}</button>${till.last ? `<button class="k-btn ghost sm" id="o-print" style="min-height:40px">🖨 ${t('print')} #${pad3(till.last.number)}</button>` : ''}</div>
          <p class="k-msg" id="o-msg"></p>
          <p class="o-note">${t('tillNote')}</p>
        </div>
      </div>
      <div id="o-unpaid"></div>`;
    K.seg(el.querySelector('#o-mode'), [{ id: 'till', label: t('modeTill') }, { id: 'phone', label: t('modePhone') }], till.mode, (m) => { till.mode = m; renderTill(el); });
    const svcItems = [{ id: 'pickup', label: '📦 ' + t('takeaway') }, { id: 'dinein', label: '🍽 ' + t('eatHere') }];
    const pickSvc = (s) => { till.svc = s; K.seg(el.querySelector('#o-svc'), svcItems, s, pickSvc); el.querySelector('#o-guests-row').hidden = s !== 'dinein'; };
    K.seg(el.querySelector('#o-svc'), svcItems, till.svc, pickSvc);
    if (till.msg) { K.msg(el.querySelector('#o-msg'), till.msg, true); till.msg = ''; }

    const paintMenu = () => {
      const host = el.querySelector('#o-menu'); if (!host || !till.menu) return;
      const q = till.q.trim().toLowerCase();
      host.innerHTML = till.menu.categories.map((c) => {
        const items = c.items.filter((it) => !q || it.name.toLowerCase().includes(q) || (it.name_en || '').toLowerCase().includes(q));
        return items.length ? `<div class="o-cat">${esc(A.lang !== 'sv' && c.name_en ? c.name_en : c.name)}</div><div class="o-grid">` + items.map((it) => `<button type="button" class="o-item ${it.soldOut ? 'sold' : ''}" data-add="${esc(it.id)}"><b>${it.hot ? '🔥 ' : ''}${esc(dish(it))}</b><span>${it.price} kr${it.soldOut ? ' · ' + t('soldOut') : ''}</span></button>`).join('') + '</div>' : '';
      }).join('') || `<p class="k-muted" style="padding:1rem 0">—</p>`;
    };
    const paintCart = () => {
      const lines = el.querySelector('#o-lines'); if (!lines) return;
      lines.innerHTML = till.cart.length ? till.cart.map((l) => {
        const it = tillFind(l.id); if (!it) return '';
        const opt = it.options ? `<select data-opt="${esc(cartKey(l))}" style="margin-top:0.25rem;padding:0.3rem;border-radius:7px;background:var(--bg);color:var(--ink);border:1px solid var(--line);font:inherit;font-size:0.85rem;max-width:100%">${it.options.choices.map((c) => `<option ${c === l.option ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : '';
        return `<div class="o-line"><div><b>${esc(dish(it))}</b><small>${it.price} kr</small>${opt}</div>
          <div class="o-qty"><button type="button" data-dec="${esc(cartKey(l))}">−</button><b>${l.qty}</b><button type="button" data-inc="${esc(cartKey(l))}">+</button></div>
          <b>${it.price * l.qty} kr</b></div>`;
      }).join('') : `<p class="k-muted" style="padding:0.6rem 0">${t('empty')}</p>`;
      const sub = tillSubtotal();
      const disc = Math.min(sub, Math.max(0, parseInt(el.querySelector('#o-disc').value, 10) || 0));
      const tip = Math.max(0, parseInt(el.querySelector('#o-tip').value, 10) || 0);
      el.querySelector('#o-sum').innerHTML = `<div class="o-tot"><span>${t('subtotal')}</span><span>${sub} kr</span></div>
        ${disc ? `<div class="o-tot"><span>${t('discount')}</span><span>−${disc} kr</span></div>` : ''}${tip ? `<div class="o-tot"><span>${t('tip')}</span><span>${tip} kr</span></div>` : ''}
        <div class="o-tot big"><span>${t('total')}</span><span>${sub - disc + tip} kr</span></div>`;
    };
    const paintUnpaid = () => {
      const host = el.querySelector('#o-unpaid'); if (!host) return;
      host.innerHTML = till.unpaid.length ? `<div class="card"><div class="k-h">${t('unpaid')}</div>` + till.unpaid.map((o) => `<div class="o-spread" style="padding:0.45rem 0;border-bottom:1px solid var(--line)">
          <span><b>#${pad3(o.number)}</b> ${esc(o.customer.name)} · ${esc(o.pickup.time)} · <b>${o.total} kr</b></span>
          <span class="o-flex"><button class="k-btn ok sm" style="min-height:40px" data-settle="${esc(o.id)}" data-m="cash">${t('cash')}</button><button class="k-btn sm" style="min-height:40px" data-settle="${esc(o.id)}" data-m="card">${t('card')}</button><button class="k-btn gold sm" style="min-height:40px" data-settle="${esc(o.id)}" data-m="swish-manual">${t('swish')}</button></span></div>`).join('') + '</div>' : '';
    };
    const loadUnpaid = async () => {
      try { const d = await A.api('/api/admin/orders'); till.unpaid = d.orders.filter((o) => !o.paid && !['cancelled', 'done'].includes(o.status)); } catch { till.unpaid = []; }
      if (guard(el, 'till')) paintUnpaid();
    };

    el.querySelector('#o-q').addEventListener('input', (e) => { till.q = e.target.value; paintMenu(); });
    ['#o-disc', '#o-tip'].forEach((s) => el.querySelector(s).addEventListener('input', paintCart));
    el.querySelector('#o-clear').addEventListener('click', () => { till.cart = []; paintCart(); });
    const pb = el.querySelector('#o-print'); if (pb) pb.addEventListener('click', () => A.printHtml(receiptHtml(till.last)));
    el.onclick = async (e) => {
      const add = e.target.closest('[data-add]');
      if (add) {
        const it = tillFind(add.dataset.add); if (!it) return;
        const option = it.options ? it.options.choices[0] : null;
        const line = till.cart.find((l) => l.id === it.id && (l.option || null) === option);
        if (line) line.qty = Math.min(99, line.qty + 1); else till.cart.push({ id: it.id, qty: 1, option });
        return paintCart();
      }
      const inc = e.target.closest('[data-inc]'), decb = e.target.closest('[data-dec]');
      if (inc || decb) {
        const key = (inc || decb).dataset[inc ? 'inc' : 'dec'];
        const i = till.cart.findIndex((l) => cartKey(l) === key); if (i < 0) return;
        if (inc) till.cart[i].qty = Math.min(99, till.cart[i].qty + 1); else if (--till.cart[i].qty <= 0) till.cart.splice(i, 1);
        return paintCart();
      }
      const settle = e.target.closest('[data-settle]');
      if (settle) {
        settle.disabled = true;
        try { await A.post(`/api/admin/orders/${settle.dataset.settle}/pay`, { method: settle.dataset.m }); await loadUnpaid(); } catch (er) { K.msg(el.querySelector('#o-msg'), er.message); settle.disabled = false; }
        return;
      }
      const pay = e.target.closest('[data-pay]');
      if (pay) {
        const msg = el.querySelector('#o-msg'); K.msg(msg, '');
        if (!till.cart.length) return K.msg(msg, t('empty'));
        const val = (id) => { const f = el.querySelector(id); return f ? f.value : ''; };
        const body = { source: phone ? 'manual' : 'pos', items: till.cart, paymentMethod: pay.dataset.pay, discountKr: val('#o-disc'), tip: val('#o-tip'), note: val('#o-note'), serviceType: till.svc, guests: val('#o-guests'), name: val('#o-name'), phone: val('#o-phone') };
        if (phone && (val('#o-date') || val('#o-time'))) body.pickup = { date: val('#o-date'), time: val('#o-time') };
        el.querySelectorAll('[data-pay]').forEach((b) => (b.disabled = true));
        try {
          const d = await A.post('/api/admin/orders/manual', body);
          till.last = d.order; till.cart = []; till.msg = t('done', { n: pad3(d.order.number), sum: K.kr(d.order.total) });
          renderTill(el);
          if (!phone) A.printHtml(receiptHtml(d.order));
        } catch (er) { K.msg(msg, er.message); el.querySelectorAll('[data-pay]').forEach((b) => (b.disabled = false)); }
      }
    };
    el.onchange = (e) => {
      const sel = e.target.closest('select[data-opt]'); if (!sel) return;
      const line = till.cart.find((l) => cartKey(l) === sel.dataset.opt); if (!line) return;
      const twin = till.cart.find((l) => l !== line && l.id === line.id && l.option === sel.value);
      if (twin) { twin.qty = Math.min(99, twin.qty + line.qty); till.cart.splice(till.cart.indexOf(line), 1); } else line.option = sel.value;
      paintCart();
    };
    paintCart();
    if (till.menu) paintMenu();
    fetch('/api/menu').then((r) => r.json()).then((m) => { till.menu = m; if (guard(el, 'till')) { paintMenu(); paintCart(); } }).catch(() => {});
    loadUnpaid();
  }

  // ================================================================ 2. Kalender
  const cal = { month: K.today().slice(0, 7), day: null };
  function renderCalendar(el) {
    el.dataset.screen = 'calendar'; el.onclick = null; el.onchange = null;
    const [y, m] = cal.month.split('-').map(Number);
    const title = new Date(y, m - 1, 1).toLocaleDateString(A.locale, { month: 'long', year: 'numeric' });
    el.innerHTML = `<div class="card"><div class="o-nav"><button class="k-btn ghost" id="c-prev" style="min-width:48px">‹</button><b>${esc(title)}</b><button class="k-btn ghost" id="c-next" style="min-width:48px">›</button></div>
      <div class="o-cal" id="c-grid">${['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => `<div class="hd">${t(d)}</div>`).join('')}</div></div>
      <div id="c-day"><p class="empty">${t('pickDay')}</p></div>`;
    const move = (n) => { const d = new Date(y, m - 1 + n, 1); cal.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; cal.day = null; renderCalendar(el); };
    el.querySelector('#c-prev').addEventListener('click', () => move(-1));
    el.querySelector('#c-next').addEventListener('click', () => move(1));
    const showDay = async (date) => {
      cal.day = date;
      el.querySelectorAll('.o-day').forEach((b) => b.classList.toggle('sel', b.dataset.day === date));
      const host = el.querySelector('#c-day');
      let d; try { d = await A.api('/api/admin/calendar/day?date=' + date); } catch { return; }
      if (!guard(el, 'calendar') || cal.day !== date) return;
      const stLbl = (o) => (o.refunded ? 'refunded' : o.status);
      host.innerHTML = `<div class="card"><div class="o-spread"><div class="k-h" style="margin:0">${esc(new Date(date + 'T12:00').toLocaleDateString(A.locale, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>${d.closed ? `<span class="k-pill bad">${t('closed')}</span>` : ''}</div>
        ${d.closureMessage ? `<p class="k-sub">${esc(d.closureMessage)}</p>` : ''}
        <div class="o-cat">${t('orders')} (${d.orders.length})</div>
        ${d.orders.length ? d.orders.map((o) => `<button class="o-rowbtn" data-order="${esc(o.id)}"><b>${esc(o.pickup.time)}</b><span class="grow"><b>#${pad3(o.number)}</b> ${esc(o.customer.name)}<br><small>${o.lines.reduce((s, l) => s + l.qty, 0)} st · ${t('sv.' + o.serviceType)} · ${o.paid ? t('paid') : t('notPaid')}</small></span><b>${o.total} kr</b><span class="st ${esc(o.status)}">${esc(stLbl(o))}</span></button>`).join('') : `<p class="k-muted">${t('noOrders')}</p>`}
        <div class="o-cat">${t('bookings')} (${d.bookings.length})</div>
        ${d.bookings.length ? d.bookings.map((b) => `<div class="o-rowbtn" style="cursor:default"><b>${esc(b.time)}</b><span class="grow">${esc(b.name)} · <a href="tel:${esc(b.phone)}" style="color:var(--ink)">${esc(b.phone)}</a>${b.note ? `<br><small>${esc(b.note)}</small>` : ''}</span><span>${t('guestsN', { n: b.guests })}</span><span class="k-pill ${b.status === 'confirmed' ? 'ok' : b.status === 'cancelled' ? 'bad' : 'warn'}">${esc(b.status)}</span></div>`).join('') : `<p class="k-muted">${t('noBookings')}</p>`}</div>`;
      host.querySelectorAll('[data-order]').forEach((b) => b.addEventListener('click', () => { const o = d.orders.find((x) => x.id === b.dataset.order); if (o) A.openOrder(o); }));
    };
    A.api('/api/admin/calendar?month=' + cal.month).then((data) => {
      if (!guard(el, 'calendar') || data.month !== cal.month) return;
      const grid = el.querySelector('#c-grid');
      const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
      const today = K.today();
      grid.insertAdjacentHTML('beforeend', '<div class="o-day blank"></div>'.repeat(lead) + data.days.map((d) => `<button type="button" class="o-day ${d.date === today ? 'today' : ''} ${d.closed ? 'closed' : ''}" data-day="${d.date}">
        <span class="n">${Number(d.date.slice(8))}</span>
        <span class="v">${d.orders ? `${d.orders} · <b>${d.revenue.toLocaleString('sv-SE')}</b>` : ''}${d.bookings ? `${d.orders ? '<br>' : ''}🍽 ${d.bookings} (${d.guests})` : ''}${d.closed && !d.orders && !d.bookings ? t('closed') : ''}</span></button>`).join(''));
      grid.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => showDay(b.dataset.day)));
      if (cal.day) showDay(cal.day); else if (today.startsWith(cal.month)) showDay(today);
    }).catch(() => {});
  }

  // ================================================================ 3. Rapporter
  const rep = { preset: 'today', from: K.today(), to: K.today(), data: null };
  function presetRange(id) {
    const today = K.today();
    if (id === 'yesterday') return [shift(today, -1), shift(today, -1)];
    if (id === 'd7') return [shift(today, -6), today];
    if (id === 'thisMonth') return [today.slice(0, 8) + '01', today];
    if (id === 'lastMonth') { const d = new Date(today.slice(0, 8) + '01T12:00'); d.setDate(0); const end = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return [end.slice(0, 8) + '01', end]; }
    return [today, today];
  }
  function dayReportHtml(s) {
    const row = (a, b) => `<div class="t-line"><span>${esc(a)}</span><span>${esc(b)}</span></div>`;
    return `<div class="ticket"><div style="text-align:center;font-weight:bold;font-size:14pt">ICHIBAN SUSHI</div>
      <div class="t-sub">DAGSRAPPORT<br>${esc(s.from)}${s.to !== s.from ? ' – ' + esc(s.to) : ''}</div><hr>
      ${row('Antal ordrar', s.orders)}${row('Forsaljning', s.revenue + ' kr')}${row('Snittorder', s.average + ' kr')}<hr>
      ${s.vatByRate.map((v) => row(`Moms ${v.rate}% - forsaljning`, v.gross + ' kr') + row('  netto', v.net + ' kr') + row('  moms', v.vat + ' kr')).join('')}
      ${row('Netto totalt', s.net + ' kr')}${row('Moms totalt', s.vat + ' kr')}<hr>
      ${s.byPayment.map((p) => row(`${W.sv['pm.' + p.key] || p.key} (${p.count})`, p.revenue + ' kr')).join('')}<hr>
      ${row('Dricks', s.tips + ' kr')}${row('Rabatter', s.discounts + ' kr')}${row(`Aterbetalt (${s.refunds.count})`, s.refunds.amount + ' kr')}${row('Avbrutna', s.cancelled)}
      <div class="t-sub" style="margin-top:3mm">Utskriven ${esc(new Date().toLocaleString('sv-SE'))}<br>Underlag - ej kassaregisterrapport</div></div>`;
  }
  function renderReports(el) {
    el.dataset.screen = 'reports'; el.onclick = null; el.onchange = null;
    el.innerHTML = `<div class="card"><div id="r-seg"></div>
        <div class="k-form" id="r-custom" style="margin-top:0.6rem" ${rep.preset === 'custom' ? '' : 'hidden'}><div class="k-row"><label>${t('from')}<input type="date" id="r-from" value="${rep.from}"></label><label>${t('to')}<input type="date" id="r-to" value="${rep.to}"></label><button class="k-btn" id="r-go" style="min-height:44px">${t('show')}</button></div></div>
      </div><div id="r-body"><p class="empty">…</p></div>`;
    const presets = ['today', 'yesterday', 'd7', 'thisMonth', 'lastMonth', 'custom'].map((id) => ({ id, label: t(id) }));
    const load = async () => {
      let s; try { s = await A.api(`/api/admin/stats?from=${rep.from}&to=${rep.to}`); } catch { return; }
      if (!guard(el, 'reports')) return;
      rep.data = s; rep.from = s.from; rep.to = s.to;
      const body = el.querySelector('#r-body');
      const q = `from=${s.from}&to=${s.to}`;
      const tile = (label, val, sub) => `<div class="k-stat"><b>${val}</b><span>${esc(label)}${sub ? ' · ' + esc(sub) : ''}</span></div>`;
      const dayLbl = (d) => new Date(d + 'T12:00').toLocaleDateString(A.locale, { weekday: 'short', day: 'numeric', month: 'short' });
      body.innerHTML = `<div class="k-wrap">
        <div class="k-stats">${tile(t('revenue'), K.kr(s.revenue))}${tile(t('count'), s.orders)}${tile(t('average'), K.kr(s.average))}${tile(t('vat'), K.kr(s.vat))}
          ${tile(t('online'), K.kr(s.paidOnline.revenue), String(s.paidOnline.count))}${tile(t('atRest'), K.kr(s.atRestaurant.revenue), String(s.atRestaurant.count))}
          ${tile(t('tips'), K.kr(s.tips))}${tile(t('discounts'), K.kr(s.discounts))}${tile(t('refunds'), K.kr(s.refunds.amount), String(s.refunds.count))}${tile(t('cancelled'), s.cancelled)}</div>
        ${s.orders ? `
        <div class="card k-scroll"><div class="k-h">${t('vatSplit')}</div><table class="k-table"><thead><tr><th>${t('vatRate')}</th><th class="num">${t('count')}</th><th class="num">${t('vatGross')}</th><th class="num">${t('vatNet')}</th><th class="num">${t('vatAmt')}</th></tr></thead><tbody>
          ${s.vatByRate.map((v) => `<tr><td><b>${v.rate} %</b></td><td class="num">${v.orders}</td><td class="num">${K.kr(v.gross)}</td><td class="num">${K.kr(v.net)}</td><td class="num"><b>${K.kr(v.vat)}</b></td></tr>`).join('')}
          <tr><td><b>${t('sum')}</b></td><td class="num">${s.orders}</td><td class="num">${K.kr(s.revenue - s.tips)}</td><td class="num">${K.kr(s.net)}</td><td class="num"><b>${K.kr(s.vat)}</b></td></tr></tbody></table>
          <p class="o-note">${t('vatHelp')}</p></div>
        <div class="card"><div class="k-h">${t('byPay')}</div>${K.bars(s.byPayment.map((p) => ({ label: pmLabel(p.key), value: p.revenue, text: `${p.count} · ${K.kr(p.revenue)}` })))}
          <div class="k-h" style="margin-top:1rem">${t('byService')}</div>${K.bars(s.byService.map((p) => ({ label: t('sv.' + p.key), value: p.revenue, text: `${p.count} · ${K.kr(p.revenue)}` })))}</div>
        ${s.byDay.length > 1 ? `<div class="card"><div class="k-h">${t('byDay')}</div>${K.bars(s.byDay.map((d) => ({ label: dayLbl(d.key), value: d.revenue, text: `${d.count} · ${K.kr(d.revenue)}` })))}</div>` : ''}
        <div class="card"><div class="k-h">${t('byHour')}</div>${K.bars(s.byHour.map((h) => ({ label: String(h.key).padStart(2, '0') + ':00', value: h.revenue, text: `${h.count} · ${K.kr(h.revenue)}` })))}</div>
        <div class="card"><div class="k-h">${t('top')}</div>${K.bars(s.topItems.map((i) => ({ label: i.name, value: i.qty, text: `${i.qty} st · ${K.kr(i.revenue)}` })))}</div>` : `<p class="empty">${t('noData')}</p>`}
        <div class="o-flex"><a class="k-btn ghost" href="/api/admin/export/orders.csv?${q}" download>⬇ ${t('csvOrders')}</a><a class="k-btn ghost" href="/api/admin/export/items.csv?${q}" download>⬇ ${t('csvItems')}</a><button class="k-btn ghost" id="r-print">🖨 ${t('dayReport')}</button></div>
      </div>`;
      body.querySelectorAll('a.k-btn').forEach((a) => { a.style.textDecoration = 'none'; a.style.display = 'inline-block'; });
      body.querySelector('#r-print').addEventListener('click', () => A.printHtml(dayReportHtml(s)));
    };
    const pick = (id) => {
      rep.preset = id;
      K.seg(el.querySelector('#r-seg'), presets, id, pick);
      el.querySelector('#r-custom').hidden = id !== 'custom';
      if (id !== 'custom') { [rep.from, rep.to] = presetRange(id); load(); }
    };
    K.seg(el.querySelector('#r-seg'), presets, rep.preset, pick);
    el.querySelector('#r-go').addEventListener('click', () => { rep.from = el.querySelector('#r-from').value || rep.from; rep.to = el.querySelector('#r-to').value || rep.to; load(); });
    if (rep.preset !== 'custom') [rep.from, rep.to] = presetRange(rep.preset);
    load();
  }

  // ================================================================ 4. Personal
  const st = { view: 'clock', code: '', msg: '', msgOk: true, from: K.today().slice(0, 8) + '01', to: K.today(), editCard: null, editStaff: null };
  function renderStaff(el) {
    el.dataset.screen = 'staff'; el.onclick = null; el.onchange = null;
    el.innerHTML = '<div id="s-seg"></div><div id="s-body" class="k-wrap"></div>';
    K.seg(el.querySelector('#s-seg'), ['clock', 'cards', 'staff', 'pay'].map((id) => ({ id, label: t('seg' + id[0].toUpperCase() + id.slice(1)) })), st.view, (v) => { st.view = v; st.editCard = null; st.editStaff = null; renderStaff(el); });
    const body = el.querySelector('#s-body');
    const alive = () => guard(el, 'staff');
    const period = (onGo) => `<div class="card"><div class="k-form"><div class="k-row"><label>${t('from')}<input type="date" id="s-from" value="${st.from}"></label><label>${t('to')}<input type="date" id="s-to" value="${st.to}"></label><button class="k-btn" id="s-go" style="min-height:44px">${t('show')}</button></div></div></div>`;
    const bindPeriod = () => body.querySelector('#s-go').addEventListener('click', () => { st.from = body.querySelector('#s-from').value || st.from; st.to = body.querySelector('#s-to').value || st.to; renderStaff(el); });

    if (st.view === 'clock') {
      const paint = (data) => {
        body.innerHTML = `<div class="card" style="text-align:center"><p class="k-sub">${t('clockHint')}</p><div class="o-code" id="s-code">${'•'.repeat(st.code.length)}</div>
            <div class="o-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('')}<button type="button" data-k="del">⌫</button><button type="button" data-k="0">0</button><button type="button" class="go" data-k="go">${t('in')}/${t('out')}</button></div>
            <p class="k-msg ${st.msg ? (st.msgOk ? 'ok' : 'err') : ''}" style="margin-top:0.8rem;font-size:1.1rem;font-weight:700">${esc(st.msg)}</p></div>
          <div class="card"><div class="k-h">${t('clockedIn')}</div>${data && data.clockedIn.length ? data.clockedIn.map((c) => `<div class="o-spread" style="padding:0.35rem 0"><b>${esc(c.name)}</b><span class="k-muted">${t('since', { t: hm(c.in) })}</span></div>`).join('') : `<p class="k-muted">${t('nobodyIn')}</p>`}</div>`;
        body.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', async () => {
          const k = b.dataset.k;
          if (k === 'del') st.code = st.code.slice(0, -1);
          else if (k !== 'go') { if (st.code.length < 6) st.code += k; }
          else {
            if (st.code.length < 4) return;
            try { const r = await A.post('/api/admin/timeclock', { code: st.code }); st.msg = t(r.action === 'in' ? 'msgIn' : 'msgOut', { n: r.staff.name }) + ' · ' + hm(r.action === 'in' ? r.card.in : r.card.out); st.msgOk = true; }
            catch (er) { st.msg = er.message; st.msgOk = false; }
            st.code = '';
            const fresh = await A.api('/api/admin/staff').catch(() => null);
            if (alive() && st.view === 'clock') paint(fresh);
            return;
          }
          const c = body.querySelector('#s-code'); if (c) c.textContent = '•'.repeat(st.code.length);
        }));
      };
      paint(null);
      A.api('/api/admin/staff').then((d) => { if (alive() && st.view === 'clock') paint(d); }).catch(() => {});
      return;
    }

    if (st.view === 'cards') {
      body.innerHTML = period() + '<div id="s-list"><p class="empty">…</p></div>';
      bindPeriod();
      Promise.all([A.api(`/api/admin/timecards?from=${st.from}&to=${st.to}`), A.api('/api/admin/staff')]).then(([d, s]) => {
        if (!alive() || st.view !== 'cards') return;
        const host = body.querySelector('#s-list');
        const form = (c) => `<div class="card"><div class="k-h">${c.id ? t('edit') : t('addCard')}</div><div class="k-form" id="s-cform">
            <div class="k-row"><label>${t('who')}<select name="staffId">${s.staff.filter((x) => x.active || x.id === c.staffId).map((x) => `<option value="${esc(x.id)}" ${x.id === c.staffId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label>${t('break')}<input name="breakMin" type="number" min="0" value="${c.breakMin || 0}"></label></div>
            <div class="k-row"><label>${t('in')}<input name="in" type="datetime-local" value="${c.in ? localInput(c.in) : ''}"></label><label>${t('out')}<input name="out" type="datetime-local" value="${c.out ? localInput(c.out) : ''}"></label></div>
            <label>${t('note')}<input name="note" maxlength="200" value="${esc(c.note || '')}"></label>
            <div class="o-flex"><button class="k-btn" id="s-csave">${t('save')}</button><button class="k-btn ghost" id="s-ccancel">${t('cancel')}</button>${c.id ? `<button class="k-btn ghost" id="s-cdel" style="margin-left:auto">${t('del')}</button>` : ''}</div><p class="k-msg" id="s-cmsg"></p></div></div>`;
        host.innerHTML = (st.editCard ? form(st.editCard) : `<button class="k-btn ghost" id="s-cnew" style="min-height:44px" ${s.staff.some((x) => x.active) ? '' : 'disabled'}>+ ${t('addCard')}</button>`)
          + `<div class="card k-scroll" style="margin-top:0.9rem">${d.timecards.length ? `<table class="k-table"><thead><tr><th>${t('who')}</th><th>${t('date')}</th><th>${t('in')}</th><th>${t('out')}</th><th class="num">${t('break')}</th><th class="num">${t('hours')}</th><th></th></tr></thead><tbody>`
            + d.timecards.map((c) => `<tr><td><b>${esc(c.name)}</b>${c.note ? `<br><small class="k-muted">${esc(c.note)}</small>` : ''}</td><td>${esc(K.date(c.in))}</td><td>${hm(c.in)}</td><td>${c.out ? hm(c.out) : `<span class="k-pill warn">${t('ongoing')}</span>`}</td><td class="num">${c.breakMin || 0}</td><td class="num">${c.out ? hrs(c.minutes) : '—'}</td><td class="k-right"><button class="k-btn ghost sm" style="min-height:40px" data-edit="${esc(c.id)}">${t('edit')}</button></td></tr>`).join('')
            + '</tbody></table>' : `<p class="k-muted">${t('noCards')}</p>`}</div>`;
        const newBtn = host.querySelector('#s-cnew'); if (newBtn) newBtn.addEventListener('click', () => { st.editCard = { staffId: '', in: new Date().toISOString(), out: null, breakMin: 0 }; renderStaff(el); });
        host.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { st.editCard = d.timecards.find((c) => c.id === b.dataset.edit); renderStaff(el); }));
        if (st.editCard) {
          const c = st.editCard;
          host.querySelector('#s-ccancel').addEventListener('click', () => { st.editCard = null; renderStaff(el); });
          host.querySelector('#s-csave').addEventListener('click', async () => {
            const v = K.values(host.querySelector('#s-cform'));
            const payload = { staffId: v.staffId, breakMin: v.breakMin, note: v.note, in: v.in ? new Date(v.in).toISOString() : '', out: v.out ? new Date(v.out).toISOString() : null };
            try { await A.post(c.id ? `/api/admin/timecards/${c.id}` : '/api/admin/timecards', payload); st.editCard = null; renderStaff(el); } catch (er) { K.msg(host.querySelector('#s-cmsg'), er.message); }
          });
          const delBtn = host.querySelector('#s-cdel'); if (delBtn) delBtn.addEventListener('click', async () => { try { await A.del(`/api/admin/timecards/${c.id}`); st.editCard = null; renderStaff(el); } catch (er) { K.msg(host.querySelector('#s-cmsg'), er.message); } });
        }
      }).catch(() => {});
      return;
    }

    if (st.view === 'staff') {
      body.innerHTML = '<p class="empty">…</p>';
      A.api('/api/admin/staff').then((d) => {
        if (!alive() || st.view !== 'staff') return;
        const e = st.editStaff;
        const form = e ? `<div class="card"><div class="k-h">${e.id ? esc(e.name) : t('newStaff')}</div><div class="k-form" id="s-sform">
            <div class="k-row"><label>${t('name')}<input name="name" maxlength="60" value="${esc(e.name || '')}"></label><label>${t('role')}<input name="role" maxlength="40" value="${esc(e.role || '')}"></label></div>
            <div class="k-row"><label>${t('rate')}<input name="hourlyRate" type="number" min="0" step="1" value="${e.hourlyRate || ''}"></label><label>${t('code')}<input name="code" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="${e.id && e.hasCode ? esc(t('codeKeep')) : ''}"></label></div>
            <div class="k-row"><label>${t('access')}<select name="access">${['none', 'kok', 'kassa', 'admin', 'owner'].map((a) => `<option value="${a}" ${(e.access || 'none') === a ? 'selected' : ''}>${t('acc' + a[0].toUpperCase() + a.slice(1))}</option>`).join('')}</select></label></div>
            <p class="k-sub" style="margin:-0.2rem 0 0">${t('accHelp')}</p>
            ${e.id ? `<label class="k-check"><input type="checkbox" name="active" ${e.active ? 'checked' : ''}> ${t('active')}</label>` : ''}
            <div class="o-flex"><button class="k-btn" id="s-ssave">${t('save')}</button><button class="k-btn ghost" id="s-scancel">${t('cancel')}</button>${e.id ? `<button class="k-btn ghost" id="s-sdel" style="margin-left:auto">${t('del')}</button>` : ''}</div><p class="k-msg" id="s-smsg"></p></div></div>`
          : `<button class="k-btn ghost" id="s-snew" style="min-height:44px">+ ${t('newStaff')}</button>`;
        body.innerHTML = form + `<div class="card k-scroll">${d.staff.length ? `<table class="k-table"><thead><tr><th>${t('name')}</th><th>${t('role')}</th><th class="num">${t('rate')}</th><th></th><th></th></tr></thead><tbody>`
          + d.staff.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.role)}${s.access && s.access !== 'none' ? ` <span class="k-pill warn">${t('acc' + s.access[0].toUpperCase() + s.access.slice(1))}</span>` : ''}</td><td class="num">${s.hourlyRate ? K.kr(s.hourlyRate) : '—'}</td><td><span class="k-pill ${s.active ? 'ok' : ''}">${s.active ? t('active') : t('inactive')}</span></td><td class="k-right"><button class="k-btn ghost sm" style="min-height:40px" data-edit="${esc(s.id)}">${t('edit')}</button></td></tr>`).join('')
          + '</tbody></table>' : `<p class="k-muted">${t('noStaff')}</p>`}</div>`;
        const nb = body.querySelector('#s-snew'); if (nb) nb.addEventListener('click', () => { st.editStaff = { name: '', role: '', hourlyRate: '', active: true }; renderStaff(el); });
        body.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { st.editStaff = d.staff.find((s) => s.id === b.dataset.edit); renderStaff(el); }));
        if (e) {
          body.querySelector('#s-scancel').addEventListener('click', () => { st.editStaff = null; renderStaff(el); });
          body.querySelector('#s-ssave').addEventListener('click', async () => {
            const v = K.values(body.querySelector('#s-sform'));
            try { await A.post(e.id ? `/api/admin/staff/${e.id}` : '/api/admin/staff', v); st.editStaff = null; renderStaff(el); } catch (er) { K.msg(body.querySelector('#s-smsg'), er.message); }
          });
          const db = body.querySelector('#s-sdel'); if (db) db.addEventListener('click', async () => { if (!confirm(t('confirmDel'))) return; try { await A.del(`/api/admin/staff/${e.id}`); st.editStaff = null; renderStaff(el); } catch (er) { K.msg(body.querySelector('#s-smsg'), er.message); } });
        }
      }).catch(() => {});
      return;
    }

    // pay summary
    body.innerHTML = period() + '<div id="s-pay"><p class="empty">…</p></div>';
    bindPeriod();
    A.api(`/api/admin/payroll?from=${st.from}&to=${st.to}`).then((p) => {
      if (!alive() || st.view !== 'pay') return;
      body.querySelector('#s-pay').innerHTML = `<div class="card k-scroll">${p.rows.length ? `<table class="k-table"><thead><tr><th>${t('name')}</th><th class="num">${t('shifts')}</th><th class="num">${t('hours')}</th><th class="num">${t('rate')}</th><th class="num">${t('gross')}</th></tr></thead><tbody>`
        + p.rows.map((r) => `<tr><td><b>${esc(r.name)}</b>${r.role ? `<br><small class="k-muted">${esc(r.role)}</small>` : ''}</td><td class="num">${r.shifts}</td><td class="num">${r.hours.toLocaleString('sv-SE')}</td><td class="num">${K.kr(r.rate)}</td><td class="num"><b>${K.kr(r.gross)}</b></td></tr>`).join('')
        + `<tr><td><b>${t('sum')}</b></td><td></td><td class="num"><b>${p.totalHours.toLocaleString('sv-SE')}</b></td><td></td><td class="num"><b>${K.kr(p.totalGross)}</b></td></tr></tbody></table>` : `<p class="k-muted">${t('noPay')}</p>`}
        ${p.openShifts ? `<p class="k-sub" style="margin-top:0.6rem">${t('openShifts', { n: p.openShifts })}</p>` : ''}
        <p class="o-note">${t('payNote')}</p></div>
        <div class="o-flex" style="margin-top:0.9rem"><a class="k-btn ghost" style="text-decoration:none" href="/api/admin/export/payroll.csv?from=${p.from}&to=${p.to}" download>⬇ ${t('csvPay')}</a></div>`;
    }).catch(() => {});
  }

  // ================================================================ 5. Fakturor
  const inv = { edit: null, msg: '', msgOk: true };
  const stPill = (s) => `<span class="k-pill ${s === 'paid' ? 'ok' : s === 'sent' ? 'warn' : s === 'void' ? 'bad' : ''}">${t({ draft: 'draft', sent: 'sent', paid: 'paidSt', void: 'void' }[s] || s)}</span>`;
  const money2 = (n) => (Math.round(n * 100) / 100).toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' kr';
  function renderInvoices(el) {
    el.dataset.screen = 'invoices'; el.onclick = null; el.onchange = null;
    el.innerHTML = '<p class="empty">…</p>';
    A.api('/api/admin/invoices').then((d) => {
      if (!guard(el, 'invoices')) return;
      const flash = inv.msg ? `<p class="k-msg ${inv.msgOk ? 'ok' : 'err'}">${esc(inv.msg)}</p>` : ''; inv.msg = '';
      if (inv.edit) {
        const fresh = inv.edit.id ? d.invoices.find((x) => x.id === inv.edit.id) : null;
        return renderInvoiceEditor(el, fresh || inv.edit, d, flash);
      }
      const sellerOk = d.seller.orgNr && (d.seller.bankgiro || d.seller.swish || d.seller.iban);
      el.innerHTML = `<div class="o-spread"><div class="k-h" style="margin:0">${t('invoices')}</div><button class="k-btn" id="i-new" style="min-height:44px">+ ${t('newInv')}</button></div>${flash}
        ${sellerOk ? '' : `<div class="note">${t('sellerMissing')}</div>`}
        <div class="card">${d.invoices.length ? d.invoices.map((i) => `<button class="o-rowbtn" data-inv="${esc(i.id)}"><b style="min-width:3.4em">${i.number || '—'}</b><span class="grow"><b>${esc(i.customer.name)}</b><br><small>${esc(i.date)} · ${t('dueLbl', { d: i.dueDate })}</small></span><b>${money2(i.totals.gross)}</b>${stPill(i.status)}</button>`).join('') : `<p class="k-muted">${t('noInv')}</p>`}</div>`;
      el.querySelector('#i-new').addEventListener('click', () => { inv.edit = { status: 'draft', date: K.today(), dueDate: shift(K.today(), 30), customer: { name: '', orgNr: '', address: '', email: '', reference: '' }, lines: [{ description: '', qty: 1, unitPrice: '', vatRate: 12 }], note: '' }; renderInvoices(el); });
      el.querySelectorAll('[data-inv]').forEach((b) => b.addEventListener('click', () => { inv.edit = d.invoices.find((x) => x.id === b.dataset.inv); renderInvoices(el); }));
    }).catch(() => {});
  }
  function renderInvoiceEditor(el, i, d, flash) {
    const draft = i.status === 'draft';
    const dis = draft ? '' : 'disabled';
    const c = i.customer || {};
    const lineRow = (l) => `<div class="o-lrow"><input data-l="description" placeholder="${esc(t('desc'))}" maxlength="200" value="${esc(l.description || '')}" ${dis}><input data-l="qty" type="number" min="0" step="any" aria-label="${esc(t('qty'))}" value="${l.qty != null ? l.qty : 1}" ${dis}><input data-l="unitPrice" type="number" min="0" step="any" placeholder="${esc(t('unit'))}" value="${l.unitPrice != null ? l.unitPrice : ''}" ${dis}><select data-l="vatRate" ${dis}>${[6, 12, 25].map((r) => `<option value="${r}" ${(Number(l.vatRate) || 12) === r ? 'selected' : ''}>${r} %</option>`).join('')}</select>${draft ? '<button type="button" class="k-btn ghost sm" data-rm style="min-height:40px">✕</button>' : '<span></span>'}</div>`;
    el.innerHTML = `<div class="o-spread"><button class="k-btn ghost" id="i-back" style="min-height:44px">${t('back')}</button><span>${i.number ? `<b>${t('nr')} ${i.number}</b> ` : ''}${stPill(i.status)}</span></div>${flash}
      ${draft ? '' : `<div class="note">${t('locked')}</div>`}
      <div class="card"><div class="k-form" id="i-form">
        <div class="k-h">${t('customer')}</div>
        <div class="k-row"><label>${t('name')}<input name="c_name" maxlength="120" value="${esc(c.name || '')}" ${dis}></label><label>${t('orgNr')}<input name="c_orgNr" maxlength="40" value="${esc(c.orgNr || '')}" ${dis}></label></div>
        <label>${t('address')}<textarea name="c_address" maxlength="300" style="min-height:4rem" ${dis}>${esc(c.address || '')}</textarea></label>
        <div class="k-row"><label>${t('email')}<input name="c_email" type="email" maxlength="120" value="${esc(c.email || '')}" ${dis}></label><label>${t('reference')}<input name="c_reference" maxlength="120" value="${esc(c.reference || '')}" ${dis}></label></div>
        <div class="k-row"><label>${t('invDate')}<input name="date" type="date" value="${esc(i.date || '')}" ${dis}></label><label>${t('dueDate')}<input name="dueDate" type="date" value="${esc(i.dueDate || '')}" ${dis}></label></div>
        <div class="k-h" style="margin-top:0.4rem">${t('desc')} · ${t('qty')} · ${t('unit')} · ${t('vatRate')}</div>
        <div class="o-lines" id="i-lines">${(i.lines || []).map(lineRow).join('')}</div>
        ${draft ? `<div><button type="button" class="k-btn ghost sm" id="i-add" style="min-height:40px">${t('addLine')}</button></div>` : ''}
        <label>${t('invNote')}<input name="note" maxlength="500" value="${esc(i.note || '')}" ${dis}></label>
        <div id="i-tot"></div>
        <div class="o-flex">
          ${draft ? `<button class="k-btn" id="i-save">${t('saveDraft')}</button>` : ''}
          ${i.id ? `<button class="k-btn ghost" id="i-open">🖨 ${t('open')}</button>` : ''}
          ${i.id && i.status !== 'void' ? `<button class="k-btn ghost" id="i-send">✉ ${t('send')}</button>` : ''}
          ${i.id && draft ? `<button class="k-btn ghost" data-st="sent">${t('markSent')}</button>` : ''}
          ${i.id && (draft || i.status === 'sent') ? `<button class="k-btn ok" data-st="paid">${t('markPaidInv')}</button>` : ''}
          ${i.id && i.status === 'paid' ? `<button class="k-btn ghost" data-st="sent">${t('markSent')}</button>` : ''}
          ${i.id && i.number && i.status !== 'void' ? `<button class="k-btn ghost" data-st="void" style="margin-left:auto">${t('voidInv')}</button>` : ''}
          ${i.id && draft ? `<button class="k-btn ghost" id="i-del" style="margin-left:auto">${t('del')}</button>` : ''}
        </div>
        <p class="k-msg" id="i-msg"></p>
      </div></div>`;
    const form = el.querySelector('#i-form'), msg = el.querySelector('#i-msg');
    const collect = () => {
      const v = K.values(form);
      return { date: v.date, dueDate: v.dueDate, note: v.note, customer: { name: v.c_name, orgNr: v.c_orgNr, address: v.c_address, email: v.c_email, reference: v.c_reference },
        lines: [...el.querySelectorAll('#i-lines .o-lrow')].map((r) => { const o = {}; r.querySelectorAll('[data-l]').forEach((f) => { o[f.dataset.l] = f.value; }); return o; }) };
    };
    const paintTot = () => {
      const lines = collect().lines; let gross = 0, vat = 0;
      for (const l of lines) { const g = num(l.qty) * num(l.unitPrice); const r = [6, 12, 25].includes(parseInt(l.vatRate, 10)) ? parseInt(l.vatRate, 10) : 12; gross += g; vat += g * r / (100 + r); }
      el.querySelector('#i-tot').innerHTML = `<div class="o-tot"><span>${t('vatRate')}</span><span>${money2(vat)}</span></div><div class="o-tot big"><span>${t('total')}</span><span>${money2(gross)}</span></div>`;
    };
    paintTot();
    form.addEventListener('input', paintTot);
    const back = () => { inv.edit = null; renderInvoices(el); };
    const saveDraft = async () => {
      const d2 = await A.post(i.id ? `/api/admin/invoices/${i.id}` : '/api/admin/invoices', collect());
      inv.edit = d2.invoice; return d2.invoice;
    };
    el.querySelector('#i-back').addEventListener('click', back);
    const addBtn = el.querySelector('#i-add'); if (addBtn) addBtn.addEventListener('click', () => { el.querySelector('#i-lines').insertAdjacentHTML('beforeend', lineRow({ qty: 1, vatRate: 12 })); });
    el.querySelector('#i-lines').addEventListener('click', (e) => { const rm = e.target.closest('[data-rm]'); if (rm) { rm.closest('.o-lrow').remove(); paintTot(); } });
    const saveBtn = el.querySelector('#i-save'); if (saveBtn) saveBtn.addEventListener('click', async () => { try { await saveDraft(); inv.msg = '✓'; inv.msgOk = true; renderInvoices(el); } catch (er) { K.msg(msg, er.message); } });
    const openBtn = el.querySelector('#i-open'); if (openBtn) openBtn.addEventListener('click', async () => { try { if (draft) await saveDraft(); window.open(`/api/admin/invoices/${i.id}/html`, '_blank'); } catch (er) { K.msg(msg, er.message); } });
    const delBtn = el.querySelector('#i-del'); if (delBtn) delBtn.addEventListener('click', async () => { try { await A.del(`/api/admin/invoices/${i.id}`); back(); } catch (er) { K.msg(msg, er.message); } });
    const sendBtn = el.querySelector('#i-send'); if (sendBtn) sendBtn.addEventListener('click', async () => {
      if (!d.mailConfigured) return K.msg(msg, t('noMail'));
      try {
        const cur = draft ? await saveDraft() : i;
        if (!cur.customer.email) return K.msg(msg, 'E-post?');
        if (!confirm(t('confirmSend', { e: cur.customer.email }))) return renderInvoices(el);
        const r = await A.post(`/api/admin/invoices/${cur.id}/send`); inv.edit = r.invoice; inv.msg = t('sentOk'); inv.msgOk = true; renderInvoices(el);
      } catch (er) { inv.msg = er.message; inv.msgOk = false; renderInvoices(el); }
    });
    el.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', async () => {
      const next = b.dataset.st;
      if (next === 'void' && !confirm(t('confirmVoid'))) return;
      try { const cur = draft ? await saveDraft() : i; const r = await A.post(`/api/admin/invoices/${cur.id}/status`, { status: next }); inv.edit = r.invoice; renderInvoices(el); } catch (er) { K.msg(msg, er.message); }
    }));
  }

  // ================================================================ 0. Översikt: how everything is going right now
  const HW = {
    sv: { tab: 'Översikt', now: 'Just nu', waiting: 'Väntar på att accepteras', cooking: 'Lagas', ready: 'Klara att hämta', waitedMin: 'äldsta har väntat {n} min', today: 'Idag', sales: 'Försäljning', orders: 'Ordrar', avg: 'Snittorder',
      vsY: 'igår {v}', vsW: 'samma dag förra veckan {v}', online: 'Betalt online', atRest: 'I restaurangen', refunds: 'Återbetalt', cancelled: 'Avbrutna', week: 'Senaste 7 dagarna', top: 'Mest sålt idag', none: 'Inget sålt ännu idag.',
      bookings: 'Bokningar idag', guests: 'gäster', toConfirm: '{n} bokning(ar) väntar på svar', noBookings: 'Inga bokningar idag.', inbox: 'Olästa meddelanden', status: 'Läge',
      open: 'Onlinebeställning är öppen', paused: 'Onlinebeställning är PAUSAD', closed: 'Stängt idag', mailOk: 'Mejl fungerar, ordrar skickas till {e}', mailOff: 'Mejl är inte inkopplat', payOk: 'Kortbetalning online är på', payOff: 'Kortbetalning online är AV',
      src: 'Varifrån ordrarna kom', 'src.online': 'Hemsidan / appen', 'src.kiosk': 'Självbetjäning', 'src.pos': 'Kassan', 'src.manual': 'Telefon', see: 'Visa', updated: 'Uppdaterad {t}' },
    en: { tab: 'Overview', now: 'Right now', waiting: 'Waiting to be accepted', cooking: 'Being made', ready: 'Ready for pickup', waitedMin: 'oldest has waited {n} min', today: 'Today', sales: 'Sales', orders: 'Orders', avg: 'Average order',
      vsY: 'yesterday {v}', vsW: 'same day last week {v}', online: 'Paid online', atRest: 'In the restaurant', refunds: 'Refunded', cancelled: 'Cancelled', week: 'Last 7 days', top: 'Best sellers today', none: 'Nothing sold yet today.',
      bookings: 'Bookings today', guests: 'guests', toConfirm: '{n} booking(s) waiting for an answer', noBookings: 'No bookings today.', inbox: 'Unread messages', status: 'Status',
      open: 'Online ordering is open', paused: 'Online ordering is PAUSED', closed: 'Closed today', mailOk: 'Email works, orders go to {e}', mailOff: 'Email is not connected', payOk: 'Online card payment is on', payOff: 'Online card payment is OFF',
      src: 'Where the orders came from', 'src.online': 'Website / app', 'src.kiosk': 'Self-service', 'src.pos': 'Till', 'src.manual': 'Phone', see: 'Show', updated: 'Updated {t}' },
    zh: { tab: '总览', now: '现在', waiting: '等待接单', cooking: '制作中', ready: '可以取餐', waitedMin: '最早的已等 {n} 分钟', today: '今天', sales: '营业额', orders: '订单', avg: '平均每单',
      vsY: '昨天 {v}', vsW: '上周同一天 {v}', online: '网上已付', atRest: '店内', refunds: '已退款', cancelled: '已取消', week: '最近7天', top: '今天卖得最多', none: '今天还没有卖出。',
      bookings: '今天订位', guests: '位客人', toConfirm: '{n} 个订位等待回复', noBookings: '今天没有订位。', inbox: '未读消息', status: '状态',
      open: '网上点餐已开放', paused: '网上点餐已暂停', closed: '今天休息', mailOk: '邮件正常，订单发到 {e}', mailOff: '邮件未接通', payOk: '网上刷卡已开', payOff: '网上刷卡已关',
      src: '订单来源', 'src.online': '网站 / 手机App', 'src.kiosk': '自助点餐', 'src.pos': '收银台', 'src.manual': '电话', see: '查看', updated: '更新于 {t}' },
  };
  const h = (k, v) => { let x = (HW[A.lang] || HW.sv)[k] || HW.sv[k] || k; for (const n in (v || {})) x = x.replace('{' + n + '}', v[n]); return x; };
  let homeTimer = null;
  function renderHome(el) {
    el.dataset.screen = 'home'; el.onchange = null;
    el.innerHTML = '<p class="empty">…</p>';
    const load = async () => {
      let d, unread = 0;
      try { d = await A.api('/api/admin/overview'); } catch { return; }
      try { const r = await fetch('/api/admin/messages'); if (r.ok) unread = (await r.json()).unread || 0; } catch { /* no inbox for this role */ }
      if (!guard(el, 'home')) { clearInterval(homeTimer); homeTimer = null; return; }
      const big = (label, val, sub, go, alert) => `<div class="k-stat"${go ? ` data-go="${go}" style="cursor:pointer${alert ? ';border-color:#c0392b;border-width:2px' : ''}"` : ''}><b>${val}</b><span>${esc(label)}</span>${sub ? `<span style="display:block">${esc(sub)}</span>` : ''}</div>`;
      const dayLbl = (x) => new Date(x + 'T12:00').toLocaleDateString(A.locale, { weekday: 'short', day: 'numeric', month: 'short' });
      const T = d.today, L = d.live, B = d.bookings, O = d.ordering, S = d.system;
      const dot = (ok, text) => `<div style="margin:0.25rem 0">${ok ? '🟢' : '🔴'} ${esc(text)}</div>`;
      el.innerHTML = `<div class="k-wrap">
        <div class="card"><div class="k-h">${h('now')}</div><div class="k-stats">
          ${big(h('waiting'), L.waiting, L.waiting ? h('waitedMin', { n: L.oldestWaitingMin }) : '', 'orders', L.waiting > 0)}${big(h('cooking'), L.cooking, '', 'orders')}${big(h('ready'), L.ready, '', 'orders')}
          ${big(h('bookings'), B.count, B.count ? `${B.guests} ${h('guests')}` : '', 'bookings')}${big(h('inbox'), unread, '', 'inbox', unread > 0)}</div>
          ${B.toConfirm ? `<p class="o-note" data-go="bookings" style="cursor:pointer">⚠ ${esc(h('toConfirm', { n: B.toConfirm }))}</p>` : ''}</div>
        <div class="card"><div class="k-h">${h('today')} · ${esc(dayLbl(T.date))}</div><div class="k-stats">
          ${big(h('sales'), K.kr(T.revenue), `${h('vsY', { v: K.kr(d.yesterday.revenue) })} · ${h('vsW', { v: K.kr(d.lastWeek.revenue) })}`, 'reports')}
          ${big(h('orders'), T.orders, `${h('vsY', { v: d.yesterday.orders })} · ${h('vsW', { v: d.lastWeek.orders })}`, 'reports')}${big(h('avg'), K.kr(T.average))}
          ${big(h('online'), K.kr(T.paidOnline.revenue), String(T.paidOnline.count))}${big(h('atRest'), K.kr(T.atRestaurant.revenue), String(T.atRestaurant.count))}
          ${T.refunds.count ? big(h('refunds'), K.kr(T.refunds.amount), String(T.refunds.count)) : ''}${T.cancelled ? big(h('cancelled'), T.cancelled) : ''}</div></div>
        <div class="card"><div class="k-h">${h('week')}</div>${K.bars(d.week.map((x) => ({ label: dayLbl(x.date), value: x.revenue, text: `${x.orders} · ${K.kr(x.revenue)}` })))}</div>
        <div class="card"><div class="k-h">${h('top')}</div>${T.topItems.length ? K.bars(T.topItems.map((i) => ({ label: i.name, value: i.qty, text: `${i.qty} st · ${K.kr(i.revenue)}` }))) : `<p class="empty">${h('none')}</p>`}
          ${T.bySource.length ? `<div class="k-h" style="margin-top:1rem">${h('src')}</div>${K.bars(T.bySource.map((x) => ({ label: h('src.' + x.key), value: x.revenue, text: `${x.count} · ${K.kr(x.revenue)}` })))}` : ''}</div>
        <div class="card"><div class="k-h">${h('bookings')}</div>${B.next.length ? `<table class="k-table"><tbody>${B.next.map((r) => `<tr><td><b>${esc(r.time)}</b></td><td>${esc(r.name || '')}</td><td class="num">${r.guests} ${h('guests')}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">${h('noBookings')}</p>`}</div>
        <div class="card"><div class="k-h">${h('status')}</div>
          ${O.closedToday ? dot(false, h('closed') + (O.closureMessage ? ' · ' + O.closureMessage : '')) : dot(!O.paused, O.paused ? h('paused') : h('open'))}
          ${dot(S.onlinePayment, S.onlinePayment ? h('payOk') : h('payOff'))}${dot(S.mail && S.ownerInbox, S.mail && S.ownerInbox ? h('mailOk', { e: S.ownerInbox }) : h('mailOff'))}
          <p class="o-note">${esc(h('updated', { t: new Date().toLocaleTimeString(A.locale, { hour: '2-digit', minute: '2-digit' }) }))}</p></div>
      </div>`;
    };
    el.onclick = (e) => { const g = e.target.closest('[data-go]'); if (g) { const b = document.getElementById('tab-' + g.dataset.go); if (b && !b.hidden) b.click(); } };
    load();
    clearInterval(homeTimer); homeTimer = setInterval(load, 20000);
  }

  // ---------------------------------------------------------------- tabs
  A.registerTab({ id: 'home', first: true, label: { sv: HW.sv.tab, en: HW.en.tab, zh: HW.zh.tab }, render: renderHome });
  A.registerTab({ id: 'till', label: { sv: 'Kassa', en: 'Till', zh: '收银' }, render: renderTill });
  A.registerTab({ id: 'calendar', label: { sv: 'Kalender', en: 'Calendar', zh: '日历' }, render: renderCalendar });
  A.registerTab({ id: 'reports', label: { sv: 'Rapporter', en: 'Reports', zh: '报表' }, render: renderReports });
  A.registerTab({ id: 'staff', label: { sv: 'Personal', en: 'Staff', zh: '员工' }, render: renderStaff });
  A.registerTab({ id: 'invoices', label: { sv: 'Fakturor', en: 'Invoices', zh: '发票' }, render: renderInvoices });
})();
