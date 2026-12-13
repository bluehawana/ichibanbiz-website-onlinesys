'use strict';
// The cash register core (server/modules/register.js) against SKVFS 2021:17 — run with: node --test test/*.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRegister, noControl, vatOf } = require('../server/modules/register');

const company = () => ({ name: 'Ichiban Sushi', orgNr: '556000-0000', address: 'Södra Vägen 91, 412 63 Göteborg' });
function control() { // a stand-in for the certified control system: says yes and gives a code, until told otherwise
  const c = { name: 'test', serial: 'TESTCS0001', up: true, seen: [], async sign(d) { c.seen.push(d); if (!c.up) throw new Error('unreachable'); return { ok: true, code: 'CODE' + d.number, serial: c.serial }; } };
  return c;
}
function make(extra = {}) {
  const dir = extra.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-register-'));
  const c = extra.control || control();
  let clock = new Date('2027-01-04T11:30:00+01:00');
  const reg = createRegister({ dir, designation: extra.designation || 'AUTO1', company, control: c, now: () => (clock = new Date(clock.getTime() + 1000)) });
  return { reg, dir, c, file: path.join(dir, `register-${extra.designation || 'AUTO1'}.journal`) };
}
const LUNCH = { lines: [{ name: '8 bitar sushi', qty: 1, total: 9900, vatRate: 12 }, { name: 'Coca-Cola', qty: 2, total: 5000, vatRate: 12 }], payments: [{ method: 'card', amount: 14900 }], ref: 'order-1' };
const TAKEAWAY = { lines: [{ name: 'Bibimbap', qty: 1, total: 12900, vatRate: 6 }], payments: [{ method: 'card', amount: 12900 }] };

test('a receipt has every field the rules ask for, and numbers rise without gaps', async () => {
  const { reg, c } = make();
  const a = await reg.sale(LUNCH), b = await reg.sale(TAKEAWAY);
  assert.deepEqual([a.number, b.number], [1, 2]);
  assert.equal(a.company, 'Ichiban Sushi'); assert.equal(a.orgNr, '5560000000'); assert.equal(a.address, 'Södra Vägen 91, 412 63 Göteborg');
  assert.equal(a.designation, 'AUTO1'); assert.ok(a.time);
  assert.equal(a.total, 14900);
  assert.deepEqual(a.vat, { 12: { incl: 14900, vat: vatOf(14900, 12) } }); assert.equal(a.vat[12].vat, 1596);
  assert.deepEqual(b.vat, { 6: { incl: 12900, vat: 730 } });
  assert.deepEqual(a.payments, [{ method: 'card', amount: 14900 }]);
  assert.equal(a.control.code, 'CODE1'); assert.equal(a.control.serial, 'TESTCS0001');
  assert.deepEqual(c.seen[0], { kind: 'normal', time: a.time, orgNr: '5560000000', designation: 'AUTO1', number: 1, sales: 14900, returns: 0, vat: a.vat });
});

test('nothing is registered when the control system says no, is unreachable, or is not connected', async () => {
  const { reg, c } = make();
  await reg.sale(LUNCH);
  c.up = false;
  await assert.rejects(reg.sale(TAKEAWAY), { code: 'CONTROL' });
  assert.equal(reg.status().lastReceipt, 1, 'no number was used');
  c.up = true;
  assert.equal((await reg.sale(TAKEAWAY)).number, 2, 'the series has no gap');
  assert.ok(reg.journal().some((e) => e.type === 'control-refused'), 'the refusal is in the journal');
  const bare = make({ control: noControl });
  await assert.rejects(bare.reg.sale(LUNCH), { code: 'CONTROL' });
});

test('a receipt that does not add up, or has no company number behind it, is refused', async () => {
  const { reg } = make();
  await assert.rejects(reg.sale({ ...LUNCH, payments: [{ method: 'card', amount: 14800 }] }), { code: 'BAD_RECEIPT' });
  await assert.rejects(reg.sale({ lines: [], payments: [] }), { code: 'BAD_RECEIPT' });
  await assert.rejects(reg.sale({ lines: [{ name: 'X', qty: 1, total: 100, vatRate: 7 }], payments: [{ method: 'card', amount: 100 }] }), { code: 'BAD_RECEIPT' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-register-'));
  const noOrg = createRegister({ dir, designation: 'AUTO1', company: () => ({ name: 'Ichiban', orgNr: '', address: 'x' }), control: control() });
  await assert.rejects(noOrg.sale(LUNCH), { code: 'NO_COMPANY' });
  assert.throws(() => createRegister({ dir, designation: 'kassa_1!', company, control: control() }), { code: 'BAD_DESIGNATION' });
  assert.throws(() => createRegister({ dir, designation: 'A'.repeat(18), company, control: control() }), { code: 'BAD_DESIGNATION' });
});

test('a mistake is put right with a return receipt that names the sale; never more than was sold', async () => {
  const { reg, c } = make();
  const a = await reg.sale(LUNCH);
  const part = await reg.refund({ number: a.number, lines: [{ name: 'Coca-Cola', qty: 1, total: 2500, vatRate: 12 }], payments: [{ method: 'card', amount: 2500 }], reason: 'slut' });
  assert.equal(part.kind, 'return'); assert.equal(part.number, 2); assert.equal(part.returns, 1);
  assert.equal(c.seen[1].returns, 2500); assert.equal(c.seen[1].sales, 0);
  await assert.rejects(reg.refund({ number: a.number }), { code: 'BAD_RECEIPT' }, 'the whole receipt can no longer be returned');
  await assert.rejects(reg.refund({ number: 99 }), { code: 'NO_RECEIPT' });
  await assert.rejects(reg.refund({ number: part.number }), { code: 'NO_RECEIPT' }, 'a return cannot be returned');
  const b = await reg.sale(TAKEAWAY);
  const whole = await reg.refund({ number: b.number });
  assert.equal(whole.total, 12900); assert.deepEqual(whole.payments, b.payments);
  assert.deepEqual(reg.status().grand, { sales: 27800, returns: 15400, net: 12400 }, 'grand total sales is never reduced by returns');
});

test('one copy per receipt, marked KOPIA', async () => {
  const { reg } = make();
  const a = await reg.sale(LUNCH);
  const k = await reg.copy(a.number);
  assert.equal(k.mark, 'KOPIA'); assert.equal(k.number, a.number);
  await assert.rejects(reg.copy(a.number), { code: 'COPIED' });
  await assert.rejects(reg.copy(42), { code: 'NO_RECEIPT' });
});

test('training receipts are marked, have their own numbers, are not sales and are counted in the report', async () => {
  const { reg, c } = make();
  await reg.sale(LUNCH);
  await reg.setTraining(true);
  const t = await reg.sale(TAKEAWAY);
  assert.equal(t.kind, 'training'); assert.equal(t.mark, 'ÖVNING'); assert.equal(t.number, 1); assert.equal(t.control, undefined);
  assert.equal(c.seen.length, 1, 'nothing was sent to the control system as a sale');
  await assert.rejects(reg.refund({ number: 1 }), { code: 'TRAINING' });
  await reg.setTraining(false);
  assert.equal((await reg.sale(TAKEAWAY)).number, 2);
  const x = await reg.xReport();
  assert.deepEqual(x.training, { count: 1, amount: 12900 });
  assert.equal(x.sales, 27800);
});

test('X report shows the day so far; Z report closes the day with its own number; grand totals go on', async () => {
  const { reg } = make();
  const a = await reg.sale({ ...LUNCH, discount: 1000 });
  await reg.sale({ ...TAKEAWAY, payments: [{ method: 'swish', amount: 12900 }] });
  await reg.refund({ number: a.number, lines: [{ name: 'Coca-Cola', qty: 1, total: 2500, vatRate: 12 }], payments: [{ method: 'card', amount: 2500 }] });
  await reg.copy(a.number);
  await reg.unfinished(4500);
  const x = await reg.xReport();
  assert.equal(x.label, 'X-dagrapport'); assert.equal(x.designation, 'AUTO1'); assert.equal(x.orgNr, '5560000000');
  assert.equal(x.sales, 27800); assert.equal(x.receipts, 3); assert.equal(x.items, 4);
  assert.deepEqual(x.vat, { 12: 1596 - vatOf(2500, 12), 6: 730 });
  assert.deepEqual(x.payments, { card: 12400, swish: 12900 });
  assert.deepEqual(x.returns, { count: 1, amount: 2500 });
  assert.deepEqual(x.copies, { count: 1, amount: 14900 });
  assert.deepEqual(x.discounts, { count: 1, amount: 1000 });
  assert.deepEqual(x.unfinished, { count: 1, amount: 4500 });
  assert.deepEqual(x.grand, { sales: 27800, returns: 2500, net: 25300 });
  const z1 = await reg.zReport();
  assert.equal(z1.label, 'Z-dagrapport'); assert.equal(z1.number, 1); assert.equal(z1.sales, 27800);
  await reg.sale(TAKEAWAY);
  const z2 = await reg.zReport();
  assert.equal(z2.number, 2); assert.equal(z2.sales, 12900, 'the day starts from zero');
  assert.deepEqual(z2.grand, { sales: 40700, returns: 2500, net: 38200 }, 'the grand totals never start over');
});

test('the journal survives a restart, and a changed, removed or added line locks the register', async () => {
  const one = make();
  await one.reg.sale(LUNCH); await one.reg.sale(TAKEAWAY); await one.reg.zReport(); await one.reg.log('login', { who: 'Yan' });
  const again = make({ dir: one.dir });
  assert.deepEqual(again.reg.status(), { ...one.reg.status(), control: 'test' });
  assert.equal((await again.reg.sale(TAKEAWAY)).number, 3, 'numbers go on where they stopped');
  assert.equal(again.reg.receipt(1).total, 14900);
  assert.equal(again.reg.journal().length, 5);
  const lines = fs.readFileSync(one.file, 'utf8').split('\n').filter(Boolean);
  const tamper = async (changed) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ichiban-register-'));
    fs.writeFileSync(path.join(dir, 'register-AUTO1.journal'), changed.join('\n') + '\n');
    const t = make({ dir });
    assert.match(t.reg.status().locked || '', /broken/);
    await assert.rejects(t.reg.sale(LUNCH), { code: 'LOCKED' });
    await assert.rejects(t.reg.zReport(), { code: 'LOCKED' });
  };
  await tamper(lines.map((l, i) => (i === 0 ? l.replace('"total":14900', '"total":4900') : l))); // a sale made smaller
  await tamper(lines.filter((_, i) => i !== 1)); // a sale removed
  await tamper([...lines.slice(0, 2), lines[1], ...lines.slice(2)]); // a line added
});

test('receipts asked for at the same moment still get numbers in order, one each', async () => {
  const { reg } = make();
  const rs = await Promise.all(Array.from({ length: 25 }, () => reg.sale(TAKEAWAY)));
  assert.deepEqual(rs.map((r) => r.number), Array.from({ length: 25 }, (_, i) => i + 1));
});
