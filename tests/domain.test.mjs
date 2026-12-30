import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/domain/actions.js';
import { buildJourneyView } from '../src/domain/journeyView.js';
import { validateLoadInput, buildLoadFromInput, normalizeInput } from '../src/domain/loadInput.js';
import { statusRow, statusSummary } from '../src/domain/status.js';
import { walkAway, clone, activeIndex } from '../src/domain/loads.js';
import { deriveHealth } from '../src/domain/health.js';
import { money, pct1 } from '../src/domain/format.js';
import { readJson, loadAll } from './helpers.mjs';

const NOW = Date.parse('2026-12-22T10:00:00Z');
const setup = async (idx = 0) => {
  const d = await loadAll();
  const ctx = { rules: d.rules, templates: d.templates, now: NOW };
  return { d, ctx, L: clone(d.loads[idx]), view: (L, g, now = NOW) => buildJourneyView(L, g, { ...ctx, now }) };
};
const toGate3Confirmed = (L, ctx) => { A.approveGate(L, 0); A.approveGate(L, 1); A.sendCustomerEmail(L, ctx); A.customerConfirms(L); };

test('walk-away is rate less minimum margin', async () => {
  const { L } = await setup();
  assert.equal(walkAway(L), 1121); // 1180 * 0.95
});

test('format helpers show an em dash for null-like numeric values', () => {
  assert.equal(money(null), '—');
  assert.equal(money(undefined), '—');
  assert.equal(pct1(null), '—');
  assert.equal(pct1(Number.NaN), '—');
});

test('walk-away is null when the rate is missing', async () => {
  const { L } = await setup();
  L.rate = null;
  assert.equal(walkAway(L), null);
});

test('contract load, happy path to covered', async () => {
  const { L, ctx, view } = await setup();
  assert.equal(view(L, 0).gate.pathKind, 'happy');
  A.approveGate(L, 0); A.approveGate(L, 1);
  assert.equal(view(L, 2).customer.showEmail, true);
  A.sendCustomerEmail(L, ctx);
  assert.equal(view(L, 2).customer.showWait, true);
  assert.equal(view(L, 2).carrier.isDraft, false);   // no carrier before the customer confirms
  A.customerConfirms(L);
  assert.equal(view(L, 2).carrier.isDraft, true);
  assert.equal(L.carriers[0].price, 1050);
  A.sendOffer(L, ctx);
  assert.equal(view(L, 2).carrier.isOut, true);
  A.carrierReplies(L, 'accept', ctx);
  const v = view(L, 2);
  assert.equal(v.carrier.done, true);
  assert.equal(v.carrier.result.name, 'Blue Ridge Freight');
  assert.equal(statusRow(L, ctx.rules, L.id).where, 'Covered');
});

test('only one carrier is offered at a time and the next opens on decline or silence', async () => {
  const { L, ctx } = await setup();
  toGate3Confirmed(L, ctx);
  A.sendOffer(L, ctx);
  assert.deepEqual(L.carriers.map((c) => c.status), ['out', 'waiting', 'waiting']);
  A.carrierReplies(L, 'decline', ctx);
  assert.deepEqual(L.carriers.map((c) => c.status), ['declined', 'draft', 'waiting']);
  A.sendOffer(L, ctx);
  A.carrierReplies(L, 'silent', ctx);
  assert.deepEqual(L.carriers.map((c) => c.status), ['declined', 'silent', 'draft']);
});

test('freeze timer expires the carrier and opens the next one', async () => {
  const { L, ctx, view } = await setup();
  toGate3Confirmed(L, ctx);
  A.sendOffer(L, ctx);
  assert.equal(A.expireCarrierIfDue(L, { ...ctx, now: NOW + 119 * 60000 }), false);
  assert.match(view(L, 2, NOW + 60 * 60000).carrier.out.clock, /1 h 0 min 00 s/);
  assert.equal(view(L, 2, NOW + 60 * 60000).carrier.out.pct, 50);
  assert.equal(A.expireCarrierIfDue(L, { ...ctx, now: NOW + 121 * 60000 }), true);
  assert.equal(L.carriers[0].status, 'silent');
  assert.equal(L.carriers[1].status, 'draft');
});

test('multiple counter rounds drop the carrier counter and allow our own counter', async () => {
  const { L, ctx, view } = await setup();
  toGate3Confirmed(L, ctx);
  A.sendOffer(L, ctx);
  A.carrierReplies(L, 'counter', ctx);
  assert.equal(L.carriers[0].counterValue, 1100);
  assert.equal(view(L, 2).carrier.isCounterOk, true);   // 1100 <= 1121
  A.setOurCounter(L, 1090);
  A.counterBack(L);
  assert.equal(L.carriers[0].status, 'draft');
  assert.equal(L.carriers[0].price, 1090);
  assert.match(view(L, 2).carrier.draft.text, /thanks for coming back at \$1,100/);
  A.sendOffer(L, ctx);
  A.carrierReplies(L, 'counter', ctx);
  assert.equal(L.carriers[0].counterValue, 1080);       // second round: 20 lower
});

test('revised offer replaces the open offer', async () => {
  const { L, ctx, view } = await setup();
  toGate3Confirmed(L, ctx);
  A.sendOffer(L, ctx);
  A.setRevisedPrice(L, 1100);
  A.reviseOffer(L, ctx);
  const v = view(L, 2);
  assert.equal(L.carriers[0].price, 1100);
  assert.match(v.carrier.draft.title, /revised offer/);
  assert.match(v.carrier.draft.button, /^Send email to Blue Ridge Freight at \$1,100$/);
});

test('contract load turns into spot after a high counter (load 7731480)', async () => {
  const { L, ctx, view } = await setup(2);
  toGate3Confirmed(L, ctx);
  assert.equal(L.carriers[0].channel, 'Call');
  A.sendOffer(L, ctx);
  A.carrierReplies(L, 'counter', ctx);
  assert.equal(L.carriers[0].counterValue, 1500);
  assert.equal(walkAway(L), 1482);
  assert.equal(view(L, 2).carrier.isCounterHigh, true);
  assert.equal(view(L, 2).carrier.counter.spot.text, '$1,580');
  A.askForSpot(L, ctx);
  assert.equal(L.rate, 1580); assert.equal(L.rateType, 'Spot'); assert.equal(L.convertedToSpot, true);
  assert.deepEqual(L.approvals, [true, false, false]);
  assert.equal(L.customerConfirm.status, 'not_sent');
  const v1 = view(L, 1);
  assert.equal(v1.gate.pathKind, 'deviation');
  assert.equal(v1.gate.approver, 'Sales and Haleon');
  assert.equal(statusRow(L, ctx.rules, L.id).rateLabel, 'Contract → Spot');
});

test('editing an earlier gate reopens the later ones and re-asks the customer', async () => {
  const { L, ctx } = await setup();
  A.approveGate(L, 0); A.approveGate(L, 1); A.sendCustomerEmail(L, ctx);
  A.editField(L, 'rate', 1200, 1, 'Customer rate', '1200');
  assert.deepEqual(L.approvals, [true, false, false]);
  assert.equal(L.customerConfirm.status, 'not_sent');
});

test('spot load: sales approval path and switch back to contract is blocked without a contract rate', async () => {
  const { L, ctx, view } = await setup(1);
  assert.equal(view(L, 0).gate.pathKind, 'deviation');
  assert.equal(view(L, 1).gate.pathKind, 'exception');
  assert.equal(view(L, 1).gate.approver, 'Sales');
  assert.equal(view(L, 1).basis.contractOff, true);
  A.pickContract(L);
  assert.equal(L.rateType, 'Spot');
});

test('customer reply window: reminder, extend, expiry, follow-up outcomes', async () => {
  const { L, ctx, view } = await setup();
  A.approveGate(L, 0); A.approveGate(L, 1); A.sendCustomerEmail(L, ctx);
  assert.match(view(L, 2).customer.wait.clock, /2 h 0 min 00 s \(window 2 h\)/);
  A.mockFastForwardCustomer(L, ctx); A.mockFastForwardCustomer(L, ctx);
  assert.equal(view(L, 2).customer.wait.pct, 50);
  A.mockEndCustomerWindow(L);
  assert.equal(view(L, 2).customer.wait.expired, true);
  assert.equal(view(L, 2).customer.wait.title, 'No reply from Haleon');
  A.sendReminder(L, ctx);
  assert.equal(view(L, 2).customer.wait.expired, false);
  assert.equal(L.customerConfirm.reminders, 1);
  A.extendWait(L);
  assert.equal(L.customerConfirm.windowHours, 3);
  A.startFollowUp(L);
  assert.equal(view(L, 2).customer.showFollowUp, true);
  assert.equal(view(L, 2).gate.pathKind, 'exception');
  A.recordFollowUp(L, 'maybe', ctx);                    // still confirming
  assert.equal(L.customerConfirm.status, 'waiting');
  A.startFollowUp(L); A.recordFollowUp(L, 'no', ctx);
  assert.equal(view(L, 2).customer.showDeclined, true);
  assert.equal(L.carriers.every((c) => c.status === 'waiting'), true);   // nobody was contacted
  A.startFollowUp(L); A.recordFollowUp(L, 'yes', ctx);
  assert.equal(L.carriers[0].status, 'draft');
});

test('exhausting the list allows posting to TNX with no carrier assigned', async () => {
  const { L, ctx, view } = await setup();
  toGate3Confirmed(L, ctx);
  for (let i = 0; i < 3; i++) { A.sendOffer(L, ctx); A.carrierReplies(L, 'decline', ctx); }
  assert.equal(view(L, 2).carrier.isExhausted, true);
  assert.equal(statusRow(L, ctx.rules, L.id).where, 'Needs a person');
  A.postToTnx(L);
  const r = statusRow(L, ctx.rules, L.id);
  assert.equal(r.where, 'Posted to TNX');
  assert.equal(r.coveredBy, 'No carrier assigned');
  assert.equal(L.approvals[2], false);
});

test('reordering the recommended carriers only moves carriers not yet contacted', async () => {
  const { L, ctx } = await setup();
  A.moveCarrier(L, 0, 1);
  assert.deepEqual(L.carriers.map((c) => c.name), ['Piedmont Carriers', 'Blue Ridge Freight', 'Atlantic Haul']);
  assert.equal(L.reordered, true);
  toGate3Confirmed(L, ctx); A.sendOffer(L, ctx);
  A.moveCarrier(L, 0, 1);                                 // first carrier is out: blocked
  assert.equal(L.carriers[0].name, 'Piedmont Carriers');
});

test('create load: the example payload passes and builds load 1', async () => {
  const { d, ctx, view } = await setup();
  const chk = validateLoadInput(d.sample, d.rules);
  assert.equal(chk.canCreate, true);
  assert.ok(chk.rows.some((r) => r[1] === 'Customer 62080 is Haleon'));
  assert.ok(chk.rows.some((r) => r[1] === 'Notice: 48 hours'));
  const L = buildLoadFromInput(d.sample, { id: '7731501', rateType: 'Contract', rules: d.rules, recommendations: d.recs });
  assert.equal(L.lane, 'Plymouth MN → Vonore TN');
  assert.equal(L.rate, 2495); assert.equal(L.openingOffer, 2220); assert.equal(L.trailer, "53' dry van");
  assert.equal(L.pickup, 'Fri 21 Aug 18:00 UTC');
  assert.equal(L.delivery, 'Sat 22 Aug 18:00 UTC');
  assert.equal(L.carriers[0].counterBase, 2200);
  const v = view(L, 0);
  assert.ok(v.gate.checks.some((c) => c.text.startsWith('Pickup: AMERILAB TECHNOLOGIES INC (55447)')));
  assert.ok(v.gate.checks.some((c) => c.text.startsWith('Delivery Sat 22 Aug 18:00 UTC')));
  assert.ok(v.gate.checks.some((c) => c.text.startsWith('Distance is not in the input')));
});

test('create load: bad input is blocked, odd input only warns', async () => {
  const { d } = await setup();
  assert.equal(validateLoadInput({ ...d.sample, customer_id: 999 }, d.rules).canCreate, false);
  assert.equal(validateLoadInput({ ...d.sample, src: 'PLYMOUTH' }, d.rules).canCreate, false);
  assert.equal(validateLoadInput({ ...d.sample, pickup_time: '2026-08-10T00:00:00Z' }, d.rules).canCreate, false);
  assert.equal(validateLoadInput({ ...d.sample, delivery_time: '2026-08-20T00:00:00Z' }, d.rules).canCreate, false);
  assert.equal(validateLoadInput({ ...d.sample, mode: 'test' }, d.rules).canCreate, false);
  const w = validateLoadInput({ ...d.sample, stop_count: 3, weight: 50000, load_method: 'LTL' }, d.rules);
  assert.equal(w.canCreate, true);
  assert.equal(w.rows.filter((r) => r[0] === 'warn').length, 3);
  // form strings behave like typed values
  assert.equal(validateLoadInput(Object.fromEntries(Object.entries(d.sample).map(([k, v]) => [k, String(v)])), d.rules).canCreate, true);
  assert.equal(normalizeInput({ ...d.sample, price: '2495' }).price, 2495);
});

test('status summary counts loads', async () => {
  const { d, ctx } = await setup();
  const rows = d.loads.map((l) => statusRow(clone(l), ctx.rules, d.loads[0].id));
  assert.deepEqual(statusSummary(rows).map((s) => s.n), [3, 3, 0, 0, 0]);
  assert.equal(rows[0].openLabel, 'Continue');
});

test('health figures match the sample screen', async () => {
  const h = deriveHealth(await readJson('health'));
  assert.deepEqual(h.tiles.map((t) => t.v), ['320', '83%', '$412,800', '$372,800', '9.7%']);
  assert.equal(h.tiles[1].s, '55 spot loads');
  assert.deepEqual(h.decisions.map((x) => x.v), ['68%', '24%', '8%']);
  assert.deepEqual(h.routes.map((r) => r.below), [false, true, true, false, true]);
  assert.equal(h.service[0].tone, 'bad');
});

test('health handles live empty agent sections and null service percentages', async () => {
  const raw = await readJson('health');
  raw.decisions = null;
  raw.paths = [];
  raw.changeReasons = [];
  raw.agentNote = 'No agent decisions recorded yet';
  raw.service[0].valuePct = null;
  raw.service[0].note = 'No data from source yet';
  const h = deriveHealth(raw);
  assert.deepEqual(h.decisions, []);
  assert.deepEqual(h.paths, []);
  assert.deepEqual(h.reasons, []);
  assert.equal(h.service[0].v, '—');
  assert.equal(h.service[0].tone, 'muted');
  assert.equal(h.service[0].s, 'No data from source yet');
  assert.equal(h.agentNote, 'No agent decisions recorded yet');
});
