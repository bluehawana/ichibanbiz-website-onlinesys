// Customers, inbox and email campaigns for the kitchen dashboard. Registers three tabs through window.IchibanAdmin.
(function () {
  'use strict';
  const A = window.IchibanAdmin; if (!A || !A.kit) return;
  const K = A.kit, esc = A.esc;

  const D = {
    'tab.customers': { sv: 'Kunder', en: 'Customers', zh: '顾客' },
    'tab.inbox': { sv: 'Inkorg', en: 'Inbox', zh: '收件箱' },
    'tab.campaigns': { sv: 'Utskick', en: 'Campaigns', zh: '邮件营销' },
    search: { sv: 'Sök namn, telefon, e-post…', en: 'Search name, phone, email…', zh: '搜索姓名、电话、邮箱…' },
    'c.title': { sv: 'Kunder', en: 'Customers', zh: '顾客' },
    'c.sub': { sv: 'Konton och gäster som har beställt. Gäster grupperas på mobilnummer.', en: 'Accounts and guests who have ordered. Guests are grouped by mobile number.', zh: '注册账户和下过单的客人。客人按手机号归并。' },
    'c.name': { sv: 'Kund', en: 'Customer', zh: '顾客' }, 'c.orders': { sv: 'Ordrar', en: 'Orders', zh: '订单' },
    'c.spent': { sv: 'Köpt för', en: 'Spent', zh: '消费' }, 'c.last': { sv: 'Senast', en: 'Last order', zh: '最近' },
    'c.account': { sv: 'Konto', en: 'Account', zh: '账户' }, 'c.guest': { sv: 'Gäst', en: 'Guest', zh: '客人' },
    'c.news': { sv: 'Nyhetsbrev', en: 'Newsletter', zh: '订阅' },
    'c.none': { sv: 'Inga kunder hittades.', en: 'No customers found.', zh: '未找到顾客。' },
    'c.reset': { sv: 'Nytt lösenord', en: 'New password', zh: '重置密码' },
    'c.reset2': { sv: 'Tryck igen för att byta', en: 'Tap again to reset', zh: '再按一次确认' },
    'c.temp': { sv: 'Tillfälligt lösenord för {e}: {p} — visas bara nu. Be kunden byta det under Mitt konto.', en: 'Temporary password for {e}: {p} — shown only now. Ask the customer to change it under My account.', zh: '{e} 的临时密码：{p} — 仅显示这一次。请顾客登录后修改。' },
    'c.count': { sv: '{n} kunder', en: '{n} customers', zh: '{n} 位顾客' },
    'c.imported': { sv: 'Importerad', en: 'Imported', zh: '导入' },
    'c.import': { sv: 'Importera kunder (CSV)', en: 'Import customers (CSV)', zh: '导入顾客 (CSV)' },
    'c.export': { sv: 'Ladda ner alla (CSV)', en: 'Download all (CSV)', zh: '下载全部 (CSV)' },
    'c.importHelp': { sv: 'Exportera kontakterna från det gamla systemet (t.ex. Wix: Kontakter → Exportera) och välj filen här. Samma person läggs aldrig in två gånger. Bara de som var prenumeranter där läggs på nyhetsbrevet.',
      en: 'Export the contacts from the old system (e.g. Wix: Contacts → Export) and pick the file here. The same person is never added twice. Only those who were subscribers there are put on the newsletter.',
      zh: '从旧系统导出联系人（例如 Wix：联系人 → 导出），然后在此选择文件。同一个人不会重复添加。只有在旧系统中已订阅的人才会加入邮件列表。' },
    'c.importDone': { sv: 'Klart: {a} nya, {u} kompletterade, {s} hoppades över (fanns redan eller saknade både e-post och telefon).', en: 'Done: {a} new, {u} completed, {s} skipped (already there, or neither email nor phone).', zh: '完成：新增 {a}，补全 {u}，跳过 {s}（已存在，或既无邮箱也无电话）。' },
    'c.importBad': { sv: 'Hittade inga kolumner för e-post eller telefon i filen.', en: 'Found no email or phone columns in the file.', zh: '文件中没有找到邮箱或电话列。' },
    'c.del': { sv: 'Ta bort', en: 'Remove', zh: '删除' }, 'c.del2': { sv: 'Tryck igen för att ta bort', en: 'Tap again to remove', zh: '再按一次确认' },
    'i.title': { sv: 'Meddelanden från hemsidan', en: 'Messages from the website', zh: '网站留言' },
    'i.none': { sv: 'Inga meddelanden.', en: 'No messages.', zh: '没有留言。' },
    'i.new': { sv: 'Nytt', en: 'New', zh: '新' }, 'i.read': { sv: 'Läst', en: 'Read', zh: '已读' }, 'i.archived': { sv: 'Arkiverat', en: 'Archived', zh: '已归档' },
    'i.markRead': { sv: 'Markera läst', en: 'Mark read', zh: '标为已读' }, 'i.archive': { sv: 'Arkivera', en: 'Archive', zh: '归档' },
    'i.reply': { sv: 'Svara', en: 'Reply', zh: '回复' }, 'i.delete': { sv: 'Radera', en: 'Delete', zh: '删除' }, 'i.delete2': { sv: 'Tryck igen: radera', en: 'Tap again: delete', zh: '再按一次删除' },
    'i.showArchived': { sv: 'Visa arkiverade', en: 'Show archived', zh: '显示已归档' }, 'i.inbox': { sv: 'Inkorg', en: 'Inbox', zh: '收件箱' },
    'm.title': { sv: 'Nyhetsbrev', en: 'Newsletter', zh: '邮件营销' },
    'm.subs': { sv: 'prenumeranter', en: 'subscribers', zh: '位订阅者' },
    'm.off': { sv: 'E-post är inte inställd på servern ännu. Du kan samla prenumeranter och skriva utkast, men inget kan skickas förrän SMTP- eller Resend-uppgifter finns.', en: 'Email is not set up on the server yet. You can collect subscribers and write drafts, but nothing can be sent until SMTP or Resend details are in place.', zh: '服务器尚未配置邮件。可以收集订阅者和写草稿，但在配置 SMTP 或 Resend 之前无法发送。' },
    'm.compose': { sv: 'Nytt utskick', en: 'New campaign', zh: '新邮件' },
    'm.subject': { sv: 'Ämnesrad', en: 'Subject line', zh: '主题' },
    'm.body': { sv: 'Meddelande (vanlig text; tom rad = nytt stycke, länkar blir klickbara)', en: 'Message (plain text; blank line = new paragraph, links become clickable)', zh: '正文（纯文本；空行分段，链接可点击）' },
    'm.preview': { sv: 'Förhandsgranska', en: 'Preview', zh: '预览' },
    'm.testTo': { sv: 'Testadress', en: 'Test address', zh: '测试邮箱' }, 'm.test': { sv: 'Skicka test', en: 'Send test', zh: '发送测试' },
    'm.send': { sv: 'Skicka till alla ({n})', en: 'Send to everyone ({n})', zh: '发送给所有人（{n}）' },
    'm.send2': { sv: 'Tryck igen: skicka till {n} personer', en: 'Tap again: send to {n} people', zh: '再按一次：发送给 {n} 人' },
    'm.started': { sv: 'Utskicket har startat — {n} mottagare.', en: 'The campaign has started — {n} recipients.', zh: '已开始发送 — {n} 位收件人。' },
    'm.testSent': { sv: 'Test skickat till {e}.', en: 'Test sent to {e}.', zh: '测试已发送到 {e}。' },
    'm.history': { sv: 'Tidigare utskick', en: 'Sent campaigns', zh: '历史记录' }, 'm.noHistory': { sv: 'Inga utskick ännu.', en: 'No campaigns yet.', zh: '还没有发送记录。' },
    'm.sending': { sv: 'Skickar', en: 'Sending', zh: '发送中' }, 'm.done': { sv: 'Skickat', en: 'Sent', zh: '已发送' }, 'm.failed': { sv: 'misslyckade', en: 'failed', zh: '失败' },
    'm.list': { sv: 'Prenumeranter', en: 'Subscribers', zh: '订阅者' }, 'm.add': { sv: 'Lägg till', en: 'Add', zh: '添加' }, 'm.export': { sv: 'Exportera CSV', en: 'Export CSV', zh: '导出 CSV' },
    'm.email': { sv: 'E-post', en: 'Email', zh: '邮箱' }, 'm.name': { sv: 'Namn (valfritt)', en: 'Name (optional)', zh: '姓名（可选）' },
    'm.source': { sv: 'Källa', en: 'Source', zh: '来源' }, 'm.since': { sv: 'Sedan', en: 'Since', zh: '时间' }, 'm.remove': { sv: 'Ta bort', en: 'Remove', zh: '移除' },
    'm.unsub': { sv: 'Avslutad', en: 'Unsubscribed', zh: '已退订' }, 'm.noSubs': { sv: 'Inga prenumeranter ännu.', en: 'No subscribers yet.', zh: '还没有订阅者。' },
    'm.consent': { sv: 'Lägg bara till personer som har bett om nyhetsbrevet.', en: 'Only add people who have asked for the newsletter.', zh: '只添加明确同意接收邮件的人。' },
    'wa.ready': { sv: 'WhatsApp: maten är klar', en: 'WhatsApp: food is ready', zh: 'WhatsApp：餐已做好' },
  };
  const t = (k, vars) => String(A.tr(D[k]) || k).replace(/\{(\w+)\}/g, (_, v) => (vars && vars[v] != null ? vars[v] : ''));

  // two-tap confirm on a button: first tap arms it for 4 s, second tap runs fn
  function twoTap(btn, armedText, fn) {
    if (btn.dataset.armed) { btn.dataset.armed = ''; fn(); return; }
    const orig = btn.textContent;
    btn.dataset.armed = '1'; btn.textContent = armedText; btn.classList.add('gold');
    setTimeout(() => { if (btn.dataset.armed) { btn.dataset.armed = ''; btn.textContent = orig; btn.classList.remove('gold'); } }, 4000);
  }

  // ---------------------------------------------------------------- WhatsApp helper for order cards
  // IchibanAdmin.whatsappLink(order, 'ready' | 'accepted') -> https://wa.me/... or null (no usable mobile number)
  function msisdn(phone) {
    const raw = String(phone || '').trim();
    let d = raw.replace(/\D/g, '');
    if (!raw.startsWith('+')) { if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '46' + d.slice(1); }
    return /^\d{8,15}$/.test(d) ? d : null;
  }
  A.whatsappLink = function (o, kind) {
    const to = o && o.customer && msisdn(o.customer.phone); if (!to) return null;
    const en = o.lang === 'en', n = A.pad3(o.number), time = (o.pickup && o.pickup.time) || '';
    let text;
    if (kind === 'accepted') text = en ? `Hi ${o.customer.name}! Ichiban Sushi here — we have received your order #${n} and are preparing it${time ? ` for ${time}` : ''}.` : `Hej ${o.customer.name}! Ichiban Sushi här — vi har tagit emot din beställning #${n} och lagar den${time ? ` till kl ${time}` : ''}.`;
    else if (o.serviceType === 'dinein') text = en ? `Hi ${o.customer.name}! Ichiban Sushi here — your table and order #${n} are ready. Welcome!` : `Hej ${o.customer.name}! Ichiban Sushi här — ert bord och beställning #${n} är redo. Välkomna!`;
    else text = en ? `Hi ${o.customer.name}! Ichiban Sushi here — your order #${n} is ready for pickup at Södra Vägen 91. Welcome!` : `Hej ${o.customer.name}! Ichiban Sushi här — din beställning #${n} är klar att hämtas på Södra Vägen 91. Välkommen!`;
    return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
  };
  A.whatsappLabel = () => t('wa.ready');

  // ---------------------------------------------------------------- customers
  let custQ = '';
  function renderCustomers(host) {
    host.innerHTML = `<div class="k-wrap">
      <div class="card"><div class="k-h">${t('c.title')}</div><p class="k-sub">${t('c.sub')}</p>
        <div class="k-form"><input id="mk-cq" placeholder="${esc(t('search'))}" value="${esc(custQ)}"></div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.7rem"><button type="button" class="k-btn ghost sm" id="mk-import">${t('c.import')}</button>
          <a class="k-btn ghost sm" href="/api/admin/customers/export.csv" style="text-decoration:none">${t('c.export')}</a><input type="file" id="mk-import-file" accept=".csv,text/csv" hidden></div>
        <p class="k-sub" style="margin-top:0.6rem;margin-bottom:0">${t('c.importHelp')}</p>
        <p class="k-msg" id="mk-cmsg"></p></div>
      <div class="card"><div class="k-sub" id="mk-ccount"></div><div class="k-scroll" id="mk-clist"><p class="k-muted">…</p></div></div></div>`;
    const input = host.querySelector('#mk-cq');
    let deb; input.addEventListener('input', () => { custQ = input.value; clearTimeout(deb); deb = setTimeout(load, 250); });
    async function load() {
      let data; try { data = await A.send('GET', '/api/admin/customers?q=' + encodeURIComponent(custQ)); } catch (e) { return; }
      const box = host.querySelector('#mk-clist'); if (!box) return;
      host.querySelector('#mk-ccount').textContent = t('c.count', { n: data.total });
      if (!data.customers.length) { box.innerHTML = `<p class="k-muted">${t('c.none')}</p>`; return; }
      box.innerHTML = `<table class="k-table"><thead><tr><th>${t('c.name')}</th><th class="num">${t('c.orders')}</th><th class="num">${t('c.spent')}</th><th>${t('c.last')}</th><th></th></tr></thead><tbody>` +
        data.customers.map((c) => `<tr>
          <td><b>${esc(c.name || '—')}</b> <span class="k-pill ${c.hasAccount ? 'ok' : ''}">${c.hasAccount ? t('c.account') : c.imported ? t('c.imported') : t('c.guest')}</span>${c.marketing ? ` <span class="k-pill warn">${t('c.news')}</span>` : ''}<br>
            <span class="k-muted">${c.phone ? `<a href="tel:${esc(c.phone)}" style="color:inherit">${esc(c.phone)}</a>` : ''}${c.phone && c.email ? ' · ' : ''}${c.email ? `<a href="mailto:${esc(c.email)}" style="color:inherit">${esc(c.email)}</a>` : ''}</span></td>
          <td class="num">${c.orders}</td><td class="num">${K.kr(c.spent)}</td><td>${c.lastOrder ? esc(K.date(c.lastOrder)) : '—'}</td>
          <td class="k-right">${c.hasAccount && c.hasPassword !== false ? `<button class="k-btn ghost sm" data-reset="${esc(c.id)}">${t('c.reset')}</button>` : ''}${c.imported ? `<button class="k-btn ghost sm" data-del="${esc(c.id.slice(2))}">${t('c.del')}</button>` : ''}</td></tr>`).join('') + '</tbody></table>';
    }
    // ---- import a contact export (CSV) from the old system
    function parseCsv(text) {
      text = text.replace(/^\ufeff/, '');
      const first = text.split(/\r?\n/)[0] || '';
      const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
      const rows = []; let row = [], cell = '', q = false;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
        else if (ch === '"') q = true;
        else if (ch === sep) { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
        else cell += ch;
      }
      row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
      return rows;
    }
    function contactsFromCsv(text) {
      const rows = parseCsv(text); if (rows.length < 2) return null;
      const head = rows[0].map((h) => h.trim().toLowerCase());
      const col = (...res) => { for (const re of res) { const i = head.findIndex((h) => re.test(h)); if (i >= 0) return i; } return -1; };
      const iEmail = col(/^e-?mail( 1)?$/, /^e-?post/, /e-?mail|e-?post/);
      const iPhone = col(/^(phone|telefon|mobil)( 1)?$/, /phone|telefon|mobil/);
      const iFirst = col(/^(first ?name|förnamn)$/), iLast = col(/^(last ?name|efternamn)$/), iName = col(/^(name|namn|full ?name|kund)$/);
      const iSub = col(/email subscriber status/, /subscri|prenumer/);
      if (iEmail < 0 && iPhone < 0) return null;
      const get = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
      return rows.slice(1).map((r) => ({ name: (get(r, iName) || [get(r, iFirst), get(r, iLast)].filter(Boolean).join(' ')).trim(), email: get(r, iEmail), phone: get(r, iPhone).replace(/^'+/, ''),
        subscribed: /^(subscribed|yes|ja|true|1)$/i.test(get(r, iSub)) }));
    }
    const file = host.querySelector('#mk-import-file');
    host.querySelector('#mk-import').addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      const msgEl = host.querySelector('#mk-cmsg');
      try {
        const rows = contactsFromCsv(await f.text());
        if (!rows) { K.msg(msgEl, t('c.importBad')); return; }
        const sum = { a: 0, u: 0, s: 0 };
        for (let i = 0; i < rows.length; i += 150) { // small batches: each request stays small
          const r = await A.post('/api/admin/customers/import', { rows: rows.slice(i, i + 150), source: /wix/i.test(f.name) ? 'wix' : 'import' });
          sum.a += r.added; sum.u += r.updated; sum.s += r.skipped;
        }
        K.msg(msgEl, t('c.importDone', sum), true);
      } catch (err) { K.msg(msgEl, err.message); }
      file.value = ''; load();
    });
    host.querySelector('#mk-clist').addEventListener('click', (e) => {
      const d = e.target.closest('[data-del]');
      if (d) return twoTap(d, t('c.del2'), async () => { try { await A.send('DELETE', '/api/admin/customers/contact/' + d.dataset.del); } catch (err) { K.msg(host.querySelector('#mk-cmsg'), err.message); } load(); });
      const b = e.target.closest('[data-reset]'); if (!b) return;
      twoTap(b, t('c.reset2'), async () => {
        try { const r = await A.post(`/api/admin/customers/${b.dataset.reset}/reset-password`); K.msg(host.querySelector('#mk-cmsg'), t('c.temp', { e: r.email, p: r.tempPassword }), true); host.querySelector('#mk-cmsg').scrollIntoView({ block: 'center' }); }
        catch (err) { K.msg(host.querySelector('#mk-cmsg'), err.message); }
        load();
      });
    });
    load();
  }

  // ---------------------------------------------------------------- inbox
  let showArchived = false;
  async function refreshBadge() {
    try { const r = await fetch('/api/admin/messages'); if (!r.ok) return; const d = await r.json(); A.setBadge('inbox', d.unread); } catch (e) { /* offline */ }
  }
  function renderInbox(host) {
    host.innerHTML = `<div class="k-wrap"><div class="card"><div class="k-h">${t('i.title')}</div><div id="mk-iseg"></div></div><div id="mk-ilist" class="k-wrap"><p class="k-muted">…</p></div></div>`;
    K.seg(host.querySelector('#mk-iseg'), [{ id: 'inbox', label: t('i.inbox') }, { id: 'archived', label: t('i.showArchived') }], showArchived ? 'archived' : 'inbox', (id) => { showArchived = id === 'archived'; renderInbox(host); });
    const box = host.querySelector('#mk-ilist');
    async function load() {
      let data; try { data = await A.send('GET', '/api/admin/messages'); } catch (e) { return; }
      A.setBadge('inbox', data.unread);
      const list = data.messages.filter((m) => (showArchived ? m.status === 'archived' : m.status !== 'archived'));
      if (!list.length) { box.innerHTML = `<p class="empty">${t('i.none')}</p>`; return; }
      box.innerHTML = list.map((m) => {
        const mailto = `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent('Re: ' + (m.subject || 'Ichiban Sushi'))}`;
        return `<div class="card ${m.status === 'new' ? 'new' : ''}" data-mid="${esc(m.id)}">
          <div class="row"><span style="font-weight:700;font-size:1.05rem">${esc(m.subject || m.name)}</span><span class="k-pill ${m.status === 'new' ? 'warn' : ''}">${t('i.' + (m.status === 'new' ? 'new' : m.status))}</span></div>
          <p class="meta">${esc(m.name)} · <a href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.phone ? ` · <a href="tel:${esc(m.phone)}">${esc(m.phone)}</a>` : ''} · ${esc(K.dateTime(m.createdAt))}</p>
          <p style="white-space:pre-wrap;margin:0.7rem 0">${esc(m.message)}</p>
          <div class="actions"><a class="k-btn sm" href="${mailto}" style="text-decoration:none">${t('i.reply')}</a>
            ${m.status === 'new' ? `<button class="k-btn ghost sm" data-st="read">${t('i.markRead')}</button>` : ''}
            ${m.status !== 'archived' ? `<button class="k-btn ghost sm" data-st="archived">${t('i.archive')}</button>` : ''}
            <button class="k-btn ghost sm" data-del="1">${t('i.delete')}</button></div></div>`;
      }).join('');
    }
    box.addEventListener('click', async (e) => {
      const card = e.target.closest('[data-mid]'); if (!card) return;
      const st = e.target.closest('[data-st]'), del = e.target.closest('[data-del]');
      try {
        if (st) { await A.post('/api/admin/messages/' + card.dataset.mid, { status: st.dataset.st }); load(); }
        else if (del) twoTap(del, t('i.delete2'), async () => { try { await A.del('/api/admin/messages/' + card.dataset.mid); } catch (er) { /* reload shows the truth */ } load(); });
      } catch (err) { /* list reloads on next open */ }
    });
    load();
  }

  // ---------------------------------------------------------------- campaigns
  const draft = { subject: '', body: '', to: '' };
  function renderCampaigns(host) {
    host.innerHTML = `<div class="k-wrap">
      <div class="card"><div class="k-h">${t('m.title')}</div>
        <div class="k-stats"><div class="k-stat"><b id="mk-n">…</b><span>${t('m.subs')}</span></div></div>
        <p class="k-sub" id="mk-off" style="margin-top:0.8rem;color:var(--gold)" hidden>${t('m.off')}</p></div>
      <div class="card"><div class="k-h">${t('m.compose')}</div>
        <div class="k-form">
          <label>${t('m.subject')}<input id="mk-subject" maxlength="150" value="${esc(draft.subject)}"></label>
          <label>${t('m.body')}<textarea id="mk-body" maxlength="8000" style="min-height:11rem">${esc(draft.body)}</textarea></label>
          <div class="k-row"><button class="k-btn ghost" id="mk-preview" type="button">${t('m.preview')}</button>
            <label>${t('m.testTo')}<input id="mk-to" type="email" value="${esc(draft.to)}" placeholder="info@ichiban.biz"></label>
            <button class="k-btn ghost" id="mk-test" type="button">${t('m.test')}</button></div>
          <button class="k-btn" id="mk-send" type="button">…</button>
          <p class="k-msg" id="mk-msg"></p>
          <iframe id="mk-frame" title="preview" sandbox="" hidden style="width:100%;height:520px;border:1px solid var(--line);border-radius:10px;background:#fff"></iframe>
        </div></div>
      <div class="card"><div class="k-h">${t('m.history')}</div><div class="k-scroll" id="mk-hist"><p class="k-muted">…</p></div></div>
      <div class="card"><div class="row" style="align-items:center"><div class="k-h" style="margin:0">${t('m.list')}</div><a class="k-btn ghost sm" href="/api/admin/subscribers/export.csv" style="text-decoration:none">${t('m.export')}</a></div>
        <p class="k-sub" style="margin-top:0.6rem">${t('m.consent')}</p>
        <div class="k-form"><div class="k-row"><label>${t('m.email')}<input id="mk-add-email" type="email"></label><label>${t('m.name')}<input id="mk-add-name" maxlength="80"></label><button class="k-btn ghost" id="mk-add" type="button">${t('m.add')}</button></div><p class="k-msg" id="mk-addmsg"></p></div>
        <div class="k-scroll" id="mk-subs" style="margin-top:0.6rem"><p class="k-muted">…</p></div></div></div>`;
    const $ = (id) => host.querySelector('#' + id);
    const msg = (text, ok) => K.msg($('mk-msg'), text, ok);
    const keep = () => { draft.subject = $('mk-subject').value; draft.body = $('mk-body').value; draft.to = $('mk-to').value; };
    ['mk-subject', 'mk-body', 'mk-to'].forEach((id) => $(id).addEventListener('input', keep));
    let nSubs = 0, timer = null;

    async function loadCampaigns() {
      let d; try { d = await A.send('GET', '/api/admin/campaigns'); } catch (e) { return; }
      if (!host.isConnected) return;
      nSubs = d.subscribers;
      $('mk-n').textContent = d.subscribers;
      $('mk-off').hidden = d.mailConfigured;
      $('mk-send').textContent = t('m.send', { n: nSubs });
      $('mk-send').disabled = !d.mailConfigured || d.sending || !nSubs; $('mk-test').disabled = !d.mailConfigured;
      $('mk-hist').innerHTML = d.campaigns.length ? `<table class="k-table"><tbody>` + d.campaigns.map((c) => `<tr><td><b>${esc(c.subject)}</b><br><span class="k-muted">${esc(K.dateTime(c.createdAt))}</span></td>
        <td class="num">${c.sent}/${c.recipients}${c.failed ? ` · ${c.failed} ${t('m.failed')}` : ''}</td>
        <td class="k-right"><span class="k-pill ${c.status === 'done' ? 'ok' : c.status === 'sending' ? 'warn' : 'bad'}">${c.status === 'sending' ? t('m.sending') : c.status === 'done' ? t('m.done') : esc(c.status || '')}</span></td></tr>`).join('') + '</tbody></table>'
        : `<p class="k-muted">${t('m.noHistory')}</p>`;
      clearTimeout(timer);
      if (d.sending) timer = setTimeout(loadCampaigns, 3000); // follow progress while a send is running
    }
    async function loadSubs() {
      let d; try { d = await A.send('GET', '/api/admin/subscribers'); } catch (e) { return; }
      if (!host.isConnected) return;
      $('mk-subs').innerHTML = d.subscribers.length ? `<table class="k-table"><thead><tr><th>${t('m.email')}</th><th>${t('m.source')}</th><th>${t('m.since')}</th><th></th></tr></thead><tbody>` + d.subscribers.map((s) => `<tr>
        <td>${esc(s.email)}${s.name ? `<br><span class="k-muted">${esc(s.name)}</span>` : ''}${s.unsubscribedAt ? ` <span class="k-pill bad">${t('m.unsub')}</span>` : ''}</td>
        <td>${esc(s.source)}</td><td>${esc(K.date(s.createdAt))}</td><td class="k-right"><button class="k-btn ghost sm" data-rm="${esc(s.id)}">${t('m.remove')}</button></td></tr>`).join('') + '</tbody></table>'
        : `<p class="k-muted">${t('m.noSubs')}</p>`;
    }
    $('mk-preview').addEventListener('click', async () => {
      try { const r = await A.post('/api/admin/campaigns/preview', { subject: $('mk-subject').value, body: $('mk-body').value }); const f = $('mk-frame'); f.hidden = false; f.srcdoc = r.html; msg(''); }
      catch (e) { msg(e.message); }
    });
    $('mk-test').addEventListener('click', async () => {
      try { const r = await A.post('/api/admin/campaigns/test', { subject: $('mk-subject').value, body: $('mk-body').value, to: $('mk-to').value }); msg(t('m.testSent', { e: r.to }), true); }
      catch (e) { msg(e.message); }
    });
    $('mk-send').addEventListener('click', () => twoTap($('mk-send'), t('m.send2', { n: nSubs }), async () => {
      try { const r = await A.post('/api/admin/campaigns/send', { subject: $('mk-subject').value, body: $('mk-body').value }); msg(t('m.started', { n: r.recipients }), true); draft.subject = ''; draft.body = ''; }
      catch (e) { msg(e.message); }
      loadCampaigns();
    }));
    $('mk-add').addEventListener('click', async () => {
      try { await A.post('/api/admin/subscribers', { email: $('mk-add-email').value, name: $('mk-add-name').value }); $('mk-add-email').value = ''; $('mk-add-name').value = ''; K.msg($('mk-addmsg'), ''); loadSubs(); loadCampaigns(); }
      catch (e) { K.msg($('mk-addmsg'), e.message); }
    });
    $('mk-subs').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-rm]'); if (!b) return;
      try { await A.del('/api/admin/subscribers/' + b.dataset.rm); } catch (err) { /* reload below shows the truth */ }
      loadSubs(); loadCampaigns();
    });
    loadCampaigns(); loadSubs();
  }

  A.registerTab({ id: 'customers', label: D['tab.customers'], render: renderCustomers });
  A.registerTab({ id: 'inbox', label: D['tab.inbox'], render: renderInbox });
  A.registerTab({ id: 'campaigns', label: D['tab.campaigns'], render: renderCampaigns });

  refreshBadge();
  setInterval(refreshBadge, 60000);
})();
