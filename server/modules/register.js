'use strict';
// The cash register core (kassaregister), written against SKVFS 2021:17 (requirements on cash registers; chapter
// references below are to it) and SKVFS 2021:18 (their use). NOT YET DECLARED OR IN USE: nothing in the server calls
// this until the register is manufacturer-declared (SKV 1509), connected to a certified control system and notified
// to Skatteverket. Still missing: the XML export of the journal, printed layouts, the adapter for the control system.
//
// What it does:
//   - a journal (journalminne, 4 kap. 10 §): one file, one line per event, append-only. Every line carries the hash of
//     the line before it, so a changed, removed or inserted line is found when the file is read (6 kap. 1 §: no user
//     can delete, change or add to registrations already made). The register's state is rebuilt from the journal at
//     start, so there is no second file that could disagree with it. A journal that fails the check locks the register.
//   - receipts (kassakvitto, 7 kap. 1 §) with numbers from one unbroken ascending series per registration unit, return
//     receipts (returkvitto), at most one copy per receipt (6 kap. 3 §), training receipts in their own series
//     (4 kap. 11 §). Corrections are made with a return receipt, never by changing a receipt (2021:18 4 kap. 4 §).
//   - nothing is registered unless the control system answers that it may be (4 kap. 9 §). What is sent to it and what
//     comes back is in the journal.
//   - X and Z day reports (7 kap. 2–3 §§) and the three grand totals (2 kap. 4–6 §§).
// All amounts are integers in öre. VAT is taken out of the amount including VAT, per rate.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PROGRAM = { name: 'Ichiban Kassa SE', version: '0.1.0', manufacturer: 'Hong Yan AB' }; // 4 kap. 3–4, 6 §§: the model name contains "SE"; the version changes with every change to this file
const GENESIS = '0'.repeat(64);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const vatOf = (inclVat, rate) => Math.round(inclVat * rate / (100 + rate));
const isOre = (n) => Number.isInteger(n) && n >= 0;

class RegisterError extends Error { constructor(code, message) { super(message); this.code = code; } }

// The control system the register asks before every receipt. `sign` resolves to { ok, code, serial, status }.
// This one refuses everything: a register that has no certified control system connected registers nothing.
const noControl = { name: 'none', serial: '', async sign() { return { ok: false, status: 'NO_CONTROL_SYSTEM' }; } };

function emptyDay() {
  return { sales: 0, vat: {}, items: 0, receipts: 0, drawerOpenings: 0, copies: { count: 0, amount: 0 }, training: { count: 0, amount: 0 },
    payments: {}, returns: { count: 0, amount: 0 }, discounts: { count: 0, amount: 0 }, reductions: { count: 0, amount: 0 },
    unfinished: { count: 0, amount: 0 }, float: 0 };
}

function createRegister({ dir, designation, company, control = noControl, now = () => new Date() }) {
  // 4 kap. 6 §: letters, digits, space and hyphen only; at most 17 characters with a control system
  if (!/^[A-Za-z0-9]([A-Za-z0-9 -]{0,15}[A-Za-z0-9])?$/.test(designation || '') || /  /.test(designation)) throw new RegisterError('BAD_DESIGNATION', 'kassabeteckning: a–z, 0–9, space, hyphen; at most 17 characters');
  const file = path.join(dir, `register-${designation.replace(/ /g, '_')}.journal`);
  const st = { n: 0, hash: GENESIS, receiptNo: 0, trainingNo: 0, zNo: 0, grand: { sales: 0, returns: 0 }, day: emptyDay(), receipts: new Map(), copied: new Set(), training: false, locked: null };

  // ---- the journal
  function apply(e) { // how one journal line changes the state; used both when it is written and when the file is replayed
    const d = e.data;
    if (e.type === 'receipt') {
      st.receiptNo = d.number;
      st.receipts.set(d.number, d);
      st.day.receipts += 1;
      for (const [rate, v] of Object.entries(d.vat)) st.day.vat[rate] = (st.day.vat[rate] || 0) + (d.kind === 'return' ? -v.vat : v.vat);
      for (const p of d.payments) st.day.payments[p.method] = (st.day.payments[p.method] || 0) + (d.kind === 'return' ? -p.amount : p.amount);
      if (d.kind === 'return') { st.grand.returns += d.total; st.day.returns.count += 1; st.day.returns.amount += d.total; } else {
        st.grand.sales += d.total; st.day.sales += d.total; st.day.items += sum(d.lines, (l) => l.qty);
        if (d.discount) { st.day.discounts.count += 1; st.day.discounts.amount += d.discount; }
      }
    } else if (e.type === 'training-receipt') { st.trainingNo = d.number; st.day.training.count += 1; st.day.training.amount += d.total; }
    else if (e.type === 'copy') { st.copied.add(d.number); st.day.copies.count += 1; st.day.copies.amount += d.total; }
    else if (e.type === 'z-report') { st.zNo = d.number; st.day = emptyDay(); st.day.float = d.float; }
    else if (e.type === 'float') st.day.float = d.amount;
    else if (e.type === 'training-mode') st.training = d.on;
    else if (e.type === 'unfinished') { st.day.unfinished.count += 1; st.day.unfinished.amount += d.amount; }
  }
  function write(type, data) {
    const body = { n: st.n + 1, t: now().toISOString(), type, unit: designation, data };
    const hash = sha(st.hash + JSON.stringify(body));
    const fd = fs.openSync(file, 'a');
    try { fs.writeSync(fd, JSON.stringify({ ...body, prev: st.hash, hash }) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    st.n = body.n; st.hash = hash;
    apply(body);
    return body;
  }
  function entries() { return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; }
  (function replay() {
    let lines;
    try { lines = entries(); } catch (e) { st.locked = 'the journal cannot be read: ' + e.message; return; }
    for (const e of lines) {
      const { prev, hash, ...body } = e;
      if (body.n !== st.n + 1 || prev !== st.hash || hash !== sha(prev + JSON.stringify(body))) { st.locked = `the journal is broken at line ${st.n + 1}`; return; }
      st.n = body.n; st.hash = hash;
      apply(body);
    }
  })();
  const usable = () => { if (st.locked) throw new RegisterError('LOCKED', 'The register is locked: ' + st.locked); };

  // one thing at a time: numbers are given in the order receipts are made, with no gaps
  let queue = Promise.resolve();
  const inTurn = (fn) => { const r = queue.then(fn); queue = r.catch(() => {}); return r; };

  function head() { // 7 kap. 1 § a, b, c, e, l
    const c = company();
    if (!c.name || !/^\d{6}-?\d{4}$/.test(c.orgNr || '') || !c.address) throw new RegisterError('NO_COMPANY', 'Company name, organisation number and address are needed on every receipt.');
    return { company: c.name, orgNr: c.orgNr.replace('-', ''), address: c.address, time: now().toISOString(), designation, program: `${PROGRAM.name} ${PROGRAM.version}` };
  }
  function checkLines(lines) {
    if (!Array.isArray(lines) || !lines.length) throw new RegisterError('BAD_RECEIPT', 'A receipt needs at least one line.');
    return lines.map((l) => {
      if (!l.name || !Number.isInteger(l.qty) || l.qty <= 0 || !isOre(l.total) || ![0, 6, 12, 25].includes(l.vatRate)) throw new RegisterError('BAD_RECEIPT', 'Each line needs a name, a quantity, an amount in öre and a VAT rate.');
      return { name: String(l.name), qty: l.qty, total: l.total, vatRate: l.vatRate };
    });
  }
  function vatSplit(lines) { // 7 kap. 1 § i–j: VAT per rate, taken out of the sum of that rate's lines
    const out = {};
    for (const l of lines) (out[l.vatRate] = out[l.vatRate] || { incl: 0, vat: 0 }).incl += l.total;
    for (const rate of Object.keys(out)) out[rate].vat = vatOf(out[rate].incl, Number(rate));
    return out;
  }
  function checkPayments(payments, total) {
    if (!Array.isArray(payments) || !payments.length || payments.some((p) => !p.method || !isOre(p.amount)) || sum(payments, (p) => p.amount) !== total) throw new RegisterError('BAD_RECEIPT', 'The payments must add up to the total.');
    return payments.map((p) => ({ method: String(p.method), amount: p.amount }));
  }
  async function ask(kind, r) { // 4 kap. 9 §: what is sent and what comes back is kept; nothing is registered without a yes
    const sent = { kind, time: r.time, orgNr: r.orgNr, designation, number: r.number, sales: kind === 'return' ? 0 : r.total, returns: kind === 'return' ? r.total : 0, vat: r.vat };
    let got;
    try { got = await control.sign(sent); } catch (e) { got = { ok: false, status: 'NO_CONTACT', error: String(e.message || e) }; }
    if (!got || !got.ok) {
      write('control-refused', { sent, status: (got && got.status) || 'NO_ANSWER' });
      throw new RegisterError('CONTROL', 'The control system did not allow the registration; nothing was registered.');
    }
    return { sent, code: got.code || '', serial: got.serial || control.serial || '', status: got.status || 'OK' };
  }

  // ---- receipts
  const sale = (input) => inTurn(async () => {
    usable();
    const lines = checkLines(input.lines);
    const total = sum(lines, (l) => l.total);
    const payments = checkPayments(input.payments, total);
    const base = { ...head(), lines, total, vat: vatSplit(lines), payments, ref: input.ref || null, electronic: !!input.electronic, ...(isOre(input.discount) && input.discount ? { discount: input.discount } : {}) };
    if (st.training) { // 5 kap. 5 §: marked "övning"; own number series; never sent as a sale
      const r = { ...base, kind: 'training', number: st.trainingNo + 1, mark: 'ÖVNING' };
      write('training-receipt', r);
      return r;
    }
    const r = { ...base, kind: 'sale', number: st.receiptNo + 1 };
    r.control = await ask('normal', r);
    write('receipt', r);
    return r;
  });
  // a return receipt for all of an earlier receipt, or for some of its lines; it says which receipt it concerns
  const refund = (input) => inTurn(async () => {
    usable();
    if (st.training) throw new RegisterError('TRAINING', 'No returns in training mode.');
    const orig = st.receipts.get(input.number);
    if (!orig || orig.kind !== 'sale') throw new RegisterError('NO_RECEIPT', 'No such sale receipt.');
    const lines = checkLines(input.lines || orig.lines);
    const total = sum(lines, (l) => l.total);
    const already = sum([...st.receipts.values()].filter((x) => x.kind === 'return' && x.returns === orig.number), (x) => x.total);
    if (already + total > orig.total) throw new RegisterError('BAD_RECEIPT', 'More would be returned than was sold on that receipt.');
    const payments = checkPayments(input.payments || (lines === orig.lines || !input.lines ? orig.payments : []), total);
    const r = { ...head(), kind: 'return', number: st.receiptNo + 1, returns: orig.number, reason: String(input.reason || ''), lines, total, vat: vatSplit(lines), payments, ref: orig.ref, electronic: !!input.electronic };
    r.control = await ask('return', r);
    write('receipt', r);
    return r;
  });
  const copy = (number) => inTurn(async () => { // 6 kap. 3 §: one copy, marked "kopia"
    usable();
    const orig = st.receipts.get(number);
    if (!orig) throw new RegisterError('NO_RECEIPT', 'No such receipt.');
    if (st.copied.has(number)) throw new RegisterError('COPIED', 'A copy of this receipt has already been made.');
    write('copy', { number, total: orig.total, time: now().toISOString() });
    return { ...orig, mark: 'KOPIA', copyTime: now().toISOString() };
  });

  // ---- reports (7 kap. 2–3 §§)
  function report(label) {
    const c = company();
    return { label, company: c.name, orgNr: (c.orgNr || '').replace('-', ''), time: now().toISOString(), designation, ...JSON.parse(JSON.stringify(st.day)),
      grand: { sales: st.grand.sales, returns: st.grand.returns, net: st.grand.sales - st.grand.returns } };
  }
  const xReport = () => inTurn(async () => { usable(); const r = report('X-dagrapport'); write('x-report', r); return r; });
  const zReport = () => inTurn(async () => { usable(); const r = { ...report('Z-dagrapport'), number: st.zNo + 1 }; write('z-report', r); return r; });

  return {
    program: PROGRAM, designation, sale, refund, copy, xReport, zReport,
    // other running use that the journal must show (2021:16): start and stop, staff in and out, price changes, clock changes…
    log: (type, data) => inTurn(async () => { usable(); return write(String(type), data || {}); }),
    setTraining: (on) => inTurn(async () => { usable(); write('training-mode', { on: !!on }); return st.training; }),
    setFloat: (amount) => inTurn(async () => { usable(); if (!isOre(amount)) throw new RegisterError('BAD_RECEIPT', 'öre'); write('float', { amount }); }),
    unfinished: (amount) => inTurn(async () => { usable(); write('unfinished', { amount }); }),
    receipt: (number) => st.receipts.get(number) || null,
    journal: (from, to) => entries().filter((e) => (!from || e.t >= from) && (!to || e.t <= to)),
    status: () => ({ locked: st.locked, entries: st.n, lastReceipt: st.receiptNo, lastZ: st.zNo, training: st.training, control: control.name, grand: { ...st.grand, net: st.grand.sales - st.grand.returns } }),
  };
}

module.exports = { createRegister, RegisterError, noControl, PROGRAM, vatOf };
