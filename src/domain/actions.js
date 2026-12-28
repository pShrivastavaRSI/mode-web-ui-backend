// Every change a dispatcher can make, as a function that edits a COPY of a load.
// ctx = { rules, now }  (now is milliseconds). Nothing here touches the network or React.

import { money } from './format.js';
import {
  walkAway, activeIndex, nextOffer, log, logReplace, iso, spotFromMarket, spotFromCarrier,
} from './loads.js';

const reopenFrom = (X, from) => {
  for (let i = from; i < 3; i++) X.approvals[i] = false;
};
const cust = (X) => X.customer.name;

// ---------- Gates 1 and 2 ----------

export function approveGate(X, gate) {
  if (gate === 0) {
    X.approvals[0] = true;
    logReplace(X, 'Gate 1 | ', 'Order intake approved');
  } else {
    X.approvals[1] = true;
    X.banner = '';
    logReplace(X, 'Gate 2 | ', `Pricing approved: customer rate ${money(X.rate)}, walk-away ${money(walkAway(X))}`);
  }
}

/** Edit a plain value. `from` is the first gate that must be approved again. */
export function editField(X, field, value, from, label, shown) {
  X[field] = value;
  if (from <= 1 && X.customerConfirm.status === 'waiting') X.customerConfirm.status = 'not_sent';
  reopenFrom(X, from);
  logReplace(X, `Edit | ${label}: `, shown);
}

export function pickContract(X) {
  if (!X.contractRate) return;
  X.rateType = 'Contract';
  X.rate = X.contractRate;
  X.convertedToSpot = false;
  if (X.customerConfirm.status === 'waiting') X.customerConfirm.status = 'not_sent';
  X.approvals[1] = false;
  X.approvals[2] = false;
  X.banner = '';
  logReplace(X, 'Edit | Rate basis: ', 'back to contract ' + money(X.contractRate));
}

export function pickSpot(X, ctx) {
  if (X.rateType === 'Spot') return;
  X.previousRate = X.rate;
  X.rateType = 'Spot';
  X.rate = spotFromMarket(X, ctx.rules);
  if (X.customerConfirm.status === 'waiting') X.customerConfirm.status = 'not_sent';
  X.approvals[1] = false;
  X.approvals[2] = false;
  logReplace(X, 'Edit | Rate basis: ', 'switched to spot at ' + money(X.rate));
}

// ---------- Gate 3: the customer (Haleon) ----------

export function setCustomerText(X, field, text) {
  X.customerConfirm[field] = text; // 'emailText' | 'reminderText' | 'followUpNote'
}

export function sendCustomerEmail(X, ctx) {
  const c = X.customerConfirm;
  c.status = 'waiting';
  c.sentAt = iso(ctx.now);
  c.skipMinutes = 0;
  log(X, `Gate 3 | Email sent to ${cust(X)}. Waiting for ${cust(X)} to confirm before any carrier is offered`);
}

const startOffers = (X) => {
  if (activeIndex(X) < 0 && !X.approvals[2]) nextOffer(X, -1);
};

export function customerConfirms(X) {
  X.customerConfirm.status = 'confirmed';
  startOffers(X);
  log(X, `Gate 3 | ${cust(X)} confirmed: carrier offers can start`);
}

export function customerDeclines(X) {
  X.customerConfirm.status = 'declined';
  log(X, `Gate 3 | ${cust(X)} did not confirm. No carrier contacted`);
}

export function sendReminder(X, ctx) {
  const c = X.customerConfirm;
  c.sentAt = iso(ctx.now);
  c.skipMinutes = 0;
  c.reminders += 1;
  c.reminderText = '';
  log(X, `Gate 3 | Reminder ${c.reminders} sent to ${cust(X)}. Reply window restarts`);
}

export function setExtendHours(X, hours) {
  X.customerConfirm.extendHours = hours;
}

export function extendWait(X) {
  const c = X.customerConfirm;
  c.windowHours += c.extendHours;
  log(X, `Gate 3 | Waiting longer for ${cust(X)}: window now ${c.windowHours} h`);
}

export function startFollowUp(X) {
  X.customerConfirm.status = 'follow_up';
  X.customerConfirm.followUpNote = '';
  log(X, `Gate 3 | Dispatcher follows up with ${cust(X)} outside the portal. No carrier contacted`);
}

/** Record what the customer said after the dispatcher followed up outside the portal. */
export function recordFollowUp(X, outcome, ctx) {
  const c = X.customerConfirm;
  const note = c.followUpNote ? ` (${c.followUpNote})` : '';
  if (outcome === 'yes') {
    c.status = 'confirmed';
    startOffers(X);
    log(X, `Gate 3 | Follow-up outside the portal: ${cust(X)} confirmed${note}. Carrier offers start`);
  } else if (outcome === 'no') {
    c.status = 'declined';
    log(X, `Gate 3 | Follow-up outside the portal: ${cust(X)} declined or withdrew the load${note}`);
  } else {
    c.status = 'waiting';
    c.sentAt = iso(ctx.now);
    c.skipMinutes = 0;
    log(X, `Gate 3 | Follow-up outside the portal: ${cust(X)} is still confirming${note}. Reply window restarts`);
  }
  c.followUpNote = '';
}

// Mock controls: only for demos; a real service would not have these.
export function mockFastForwardCustomer(X, ctx) {
  X.customerConfirm.skipMinutes += ctx.rules.timers.fastForwardMinutes;
}
export function mockEndCustomerWindow(X) {
  const c = X.customerConfirm;
  c.skipMinutes = Math.max(c.skipMinutes, c.windowHours * 60);
  log(X, `Gate 3 | ${cust(X)} reply window ended with no reply`);
}

// ---------- Gate 3: carriers ----------

const active = (X) => X.carriers[activeIndex(X)];

export function setOfferText(X, text) {
  active(X).messageText = text;
}
export function setOfferPrice(X, price) {
  const c = active(X);
  c.price = price;
  c.messageText = '';
}
export function sendOffer(X, ctx) {
  const c = active(X);
  c.status = 'out';
  c.offeredAt = iso(ctx.now);
  c.skipMinutes = 0;
  log(X, `Gate 3 | Offer to ${c.name} approved at ${money(c.price)} (draft). Freeze ${X.freezeHours} h starts`);
}
export function setFreezeHours(X, hours) {
  X.freezeHours = hours;
}

/** Mock controls: pretend the carrier answered. kind = accept | decline | counter | silent */
export function carrierReplies(X, kind, ctx) {
  const i = activeIndex(X);
  const c = X.carriers[i];
  if (kind === 'accept') {
    c.status = 'accepted';
    X.approvals[2] = true;
    log(X, `Gate 3 | ${c.name} accepted at ${money(c.price)}`);
  } else if (kind === 'decline') {
    c.status = 'declined';
    log(X, `Gate 3 | ${c.name} declined`);
    nextOffer(X, i);
  } else if (kind === 'silent') {
    c.status = 'silent';
    log(X, `Gate 3 | No reply from ${c.name}: freeze ended after ${X.freezeHours} h`);
    nextOffer(X, i);
  } else {
    c.counterValue = c.counterBase - ctx.rules.pricing.counterStepDown * c.rounds;
    c.rounds += 1;
    c.status = 'counter';
    c.ourCounter = 0;
    c.replyText = '';
    log(X, `Gate 3 | ${c.name} countered at ${money(c.counterValue)}`);
  }
}

export function mockFastForwardCarrier(X, ctx) {
  const c = active(X);
  if (c) c.skipMinutes += ctx.rules.timers.fastForwardMinutes;
}

/** Called every second by the screen: if the freeze period has run out, treat the carrier as silent. */
export function expireCarrierIfDue(X, ctx) {
  const i = activeIndex(X);
  const c = X.carriers[i];
  if (!c || c.status !== 'out') return false;
  const el = ((ctx.now - Date.parse(c.offeredAt)) / 60000) + (c.skipMinutes || 0);
  if (el < X.freezeHours * 60) return false;
  carrierReplies(X, 'silent', ctx);
  return true;
}

export function setRevisedPrice(X, price) {
  active(X).revisedPrice = price;
}
export function reviseOffer(X, ctx) {
  const c = active(X);
  const p = c.revisedPrice || c.price + ctx.rules.pricing.revisedOfferStep;
  c.status = 'draft';
  c.draftKind = 'revised';
  c.price = p;
  c.revisedPrice = 0;
  c.messageText = '';
  log(X, `Gate 3 | Revised offer to ${c.name} drafted at ${money(p)} (replaces the open offer)`);
}

export function setOurCounter(X, price) {
  active(X).ourCounter = price;
}
export function counterBack(X) {
  const c = active(X);
  c.status = 'draft';
  c.messageText = '';
  c.draftKind = 'counter';
  c.price = c.ourCounter || walkAway(X);
  log(X, `Gate 3 | MODE Global counter offer to ${c.name} drafted at ${money(c.price)}`);
}
export function setReplyText(X, text) {
  active(X).replyText = text;
}
export function acceptCounter(X) {
  const c = active(X);
  c.status = 'accepted';
  c.price = c.counterValue;
  X.approvals[2] = true;
  log(X, `Gate 3 | Counter accepted: ${c.name} at ${money(c.counterValue)}`);
}
export function skipCarrier(X) {
  const i = activeIndex(X);
  X.carriers[i].status = 'skipped';
  log(X, `Gate 3 | ${X.carriers[i].name} skipped`);
  nextOffer(X, i);
}

/** A carrier countered above the walk-away price: ask the customer for a spot rate. Sends the load back to Gate 2. */
export function askForSpot(X, ctx) {
  const c = active(X);
  X.previousRate = X.rate;
  X.rateType = 'Spot';
  X.convertedToSpot = true;
  X.customerConfirm.status = 'not_sent';
  X.rate = spotFromCarrier(c.counterValue, X.minMarginPct, ctx.rules);
  X.approvals[1] = false;
  X.approvals[2] = false;
  X.banner = 'Rate basis changed from contract to spot. The carrier offer is on hold until Pricing is approved again.';
  log(X, `Gate 3 | Spot rate of ${money(X.rate)} requested after ${c.name} countered ${money(c.counterValue)}. Back to Gate 2`);
}

export function postToTnx(X) {
  X.tnxPosted = true;
  log(X, 'Gate 3 | Load posted to TNX for wider reach. No carrier assigned (draft only in Phase 1)');
}

/** Swap two neighbouring carriers that have not been contacted yet. */
export function moveCarrier(X, i, d) {
  const x = X.carriers[i];
  const y = X.carriers[i + d];
  if (!y || x.status !== 'waiting' || y.status !== 'waiting') return;
  X.carriers[i] = y;
  X.carriers[i + d] = x;
  X.reordered = true;
  log(X, `Gate 3 | Order changed: ${x.name} moved ${d < 0 ? 'up' : 'down'}`);
}
