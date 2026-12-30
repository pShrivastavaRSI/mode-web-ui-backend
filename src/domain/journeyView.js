// Everything the "In-progress load" screen needs, worked out from a load. Pure: no React, no network.
// buildJourneyView(load, gateIndex, { rules, templates, now }) -> plain object.

import { money, pct1, fill, duration } from './format.js';
import { walkAway, activeIndex, elapsedMinutes, marginPct, spotFromCarrier, spotFromMarket } from './loads.js';

const CARRIER_STATUS = {
  waiting: ['Waiting', 'muted'],
  draft: ['Draft ready', 'info'],
  out: ['Offer out', 'info'],
  counter: ['Countered', 'warn'],
  declined: ['Declined', 'bad'],
  silent: ['No reply', 'warn'],
  skipped: ['Skipped', 'muted'],
  accepted: ['Accepted', 'info'],
};
const PATH_LABEL = { happy: 'Happy path', deviation: 'Deviation', exception: 'Exception' };

export function buildJourneyView(L, g, ctx) {
  const { rules, templates, now } = ctx;
  const names = rules.gates;
  const cust = L.customer.name;
  const wa = walkAway(L);
  const rateTypeLabel = L.rateType || 'Unknown';
  const ai = activeIndex(L);
  const a = ai >= 0 ? L.carriers[ai] : null;
  const locked = L.approvals[2];
  const over = Number.isFinite(L.openingOffer) && Number.isFinite(wa) ? L.openingOffer > wa : false;
  const gLocked = g > 0 && !L.approvals[g - 1];
  const anyMissed = L.carriers.some((c) => ['declined', 'silent', 'skipped'].includes(c.status));
  const cc = L.customerConfirm;
  const high = !!(a && a.status === 'counter' && Number.isFinite(wa) && a.counterValue > wa);

  // ---------- what the agent found, path and approver ----------
  let path; let approver; let rows = [];
  if (g === 0) {
    path = L.spotReason ? ['deviation', 'No contract rate: priced as spot'] : ['happy', 'nothing to fix'];
    approver = rules.approvers.intake;
    rows = [
      ['pass', 'Tender has all required fields'],
      ['pass', 'Notice: ' + L.noticeLabel, 'Normal range'],
      ['pass', 'Times are workable', L.distanceNote],
      ['pass', 'Matched to the EDI tender'],
    ];
    if (L.intakeRows) {
      rows = L.intakeRows.map((r) => r.slice());
      rows.push(['info', 'Distance is not in the input', 'Add driving time or route distance when that data source is ready']);
    }
    if (L.spotReason) rows.push(['info', L.spotReason, 'Pricing will treat it as a spot load']);
  } else if (g === 1) {
    if (L.convertedToSpot) { path = ['deviation', 'Rate basis changed from contract to spot']; approver = rules.approvers.pricingConvertedToSpot; }
    else if (L.rateType === 'Spot') { path = ['exception', 'Spot quote needs Sales approval']; approver = rules.approvers.pricingSpot; }
    else if (over) { path = ['exception', 'Opening offer is above the walk-away price']; approver = rules.approvers.pricingOverWalkAway; }
    else { path = ['happy', 'Contract rate, margin within limits']; approver = rules.approvers.pricingContract; }
    if (L.rateType === 'Spot') {
      rows.push(['info', 'No contract rate in use: priced as spot', `Market ${money(L.marketRate)} plus ${rules.pricing.spotMarkupPct}% Sales markup is about ${money(spotFromMarket(L, rules))}`]);
      if (L.convertedToSpot) rows.push(['warn', 'Changed from contract after a carrier counter', `Was ${money(L.previousRate)} plus fuel. ${cust} must agree the new rate before this load continues`]);
      else rows.push(['warn', 'Sales must approve the customer price', 'The agent proposes it; it does not set it']);
    } else {
      rows.push(['pass', `Contract rate found: ${money(L.rate)} plus fuel`, `From the ${cust} rate card`]);
    }
    rows.push(['info', `Walk-away price ${money(wa)}`, `Customer rate less the ${L.minMarginPct}% minimum margin`]);
    if (!Number.isFinite(L.openingOffer)) rows.push(['info', 'Opening offer not available yet (Pricing agent)', 'No carrier offer can be compared until Pricing returns an opening offer']);
    else if (over) rows.push(['flag', `Opening offer ${money(L.openingOffer)} is above the walk-away price`, 'Lower the offer or change the rate']);
    else rows.push(['pass', `Opening offer ${money(L.openingOffer)} is within the walk-away price`, 'Margin ' + pct1(marginPct(L.rate, L.openingOffer))]);
    rows.push(['info', `Nothing is sent to ${cust} yet`, `The email to ${cust} is drafted in Gate 3, after this is approved`]);
  } else {
    if (cc.status === 'declined') path = ['exception', `${cust} did not confirm the load`];
    else if (cc.status === 'follow_up') path = ['exception', `No reply from ${cust}: dispatcher follows up outside the portal`];
    else if (L.exhausted && !a) path = ['exception', 'No carrier left to try'];
    else if (high) path = ['exception', 'Carrier counter above the walk-away price'];
    else if (anyMissed) path = ['deviation', 'An earlier carrier did not take it'];
    else path = ['happy', 'Carrier accepts within the walk-away price'];
    approver = rules.approvers.carrierOffers;
    rows = [
      ['pass', 'Pricing approved', `Customer rate ${money(L.rate)} (${L.convertedToSpot ? 'spot, changed from contract' : rateTypeLabel}), walk-away ${money(wa)}`],
      ['info', 'One offer at a time', `The next carrier opens when this one replies or the freeze of ${L.freezeHours} h ends`],
    ];
    if (anyMissed) {
      rows.push(['warn', 'Earlier carriers did not take the load',
        L.carriers.filter((c) => ['declined', 'silent', 'skipped'].includes(c.status))
          .map((c) => `${c.name} (${c.status === 'declined' ? 'declined' : c.status === 'silent' ? 'no reply' : 'skipped'})`).join(', ')]);
    }
  }
  if (g === 2 && cc.status !== 'confirmed') {
    rows.push(['info',
      cc.status === 'declined' ? `${cust} did not confirm` : cc.status === 'follow_up' ? `No reply from ${cust}` : 'Carrier offers are on hold',
      cc.status === 'waiting' ? `Waiting for ${cust} to confirm the load` : ['declined', 'follow_up'].includes(cc.status) ? 'No carrier was contacted' : `They start after ${cust} confirms`]);
  }

  const gateStatus = L.approvals[g] ? 'Approved' : gLocked ? `Locked: approve ${names[g - 1]} first` : 'Waiting for approval';
  const approveOff = g === 0 ? (L.approvals[0] || locked) : (L.approvals[1] || gLocked || locked);
  const approveLabel = g === 0 ? 'Approve order intake' : L.convertedToSpot ? 'Approve new spot rate' : L.rateType === 'Spot' ? 'Approve spot quote' : 'Approve price';
  const approveNote = L.approvals[g] ? 'Approved. Changing a value reopens this gate and the ones after it.' : gLocked ? 'Go back and approve the earlier gate.' : 'Approving moves you to the next gate.';

  // ---------- gate 3: customer confirmation ----------
  const contact = (rules.customers[String(L.customer.id)] || {}).contact || 'there';
  const dispatcher = rules.dispatcher.name;
  const custVars = { customerContact: contact, loadId: L.id, lane: L.lane, pickup: L.pickup, delivery: L.delivery, rate: money(L.rate), dispatcher };
  const winMin = cc.windowHours * 60;
  const custElapsed = elapsedMinutes(cc.sentAt, cc.skipMinutes, now);
  const custLeft = winMin - custElapsed;
  const custExpired = cc.status === 'waiting' && custLeft <= 0;
  const custWait = {
    expired: custExpired,
    tone: custExpired ? 'bad' : 'grey',
    title: custExpired ? `No reply from ${cust}` : `Waiting for ${cust} to confirm`,
    body: custExpired
      ? `${cust} has not replied within ${cc.windowHours} h. No carrier has been contacted and no price offered. Choose below: send a reminder, wait longer or follow up outside the portal.`
      : `Email sent to ${contact} at ${cust}. We are waiting to hear whether ${cust} wants us to go ahead at ${money(L.rate)}. No carrier is contacted and no price is offered until ${cust} confirms.${cc.reminders ? ` Reminders sent: ${cc.reminders}.` : ''}`,
    clock: custExpired ? 'Reply window ended' : `Time left for ${cust} to reply: ${duration(custLeft)} (window ${cc.windowHours} h)`,
    pct: Math.min(100, Math.max(0, (custElapsed / winMin) * 100)),
  };
  const customer = {
    name: cust,
    showEmail: g === 2 && !gLocked && cc.status === 'not_sent' && !locked,
    showWait: g === 2 && !gLocked && cc.status === 'waiting',
    showFollowUp: g === 2 && !gLocked && cc.status === 'follow_up',
    showDeclined: g === 2 && !gLocked && cc.status === 'declined',
    emailText: cc.emailText || fill(templates.customerConfirmEmail, custVars),
    reminderText: cc.reminderText || fill(templates.customerReminder, custVars),
    followUpNote: cc.followUpNote,
    extendHours: cc.extendHours,
    extendLabel: `Wait ${cc.extendHours} h longer`,
    wait: custWait,
    rateText: money(L.rate),
  };

  // ---------- gate 3: carriers ----------
  const showLadder = g === 2 && !gLocked;
  const live = showLadder && cc.status === 'confirmed';
  const ladder = L.carriers.map((c, i) => {
    const [label, tone] = CARRIER_STATUS[c.status];
    return {
      index: i, n: i + 1, name: c.name, channel: c.channel, contact: c.contact, note: c.note,
      label: c.status === 'counter' ? 'Countered ' + money(c.counterValue) : label, tone,
      canMove: c.status === 'waiting',
      upOff: !(i > 0 && L.carriers[i - 1].status === 'waiting'),
      downOff: !(i < L.carriers.length - 1 && L.carriers[i + 1].status === 'waiting'),
    };
  });
  const ladderNote = (live
    ? `One offer at a time. The next carrier opens when this one replies, or when the freeze period of ${L.freezeHours} h ends.`
    : `These are the carriers the agent recommends for this lane, in order. Reorder them if you prefer. Offers start one at a time, only after ${cust} confirms.`)
    + (L.reordered ? ' The dispatcher changed the recommended order.' : '')
    + (!L.carriers.length ? ' Carrier list comes from the Coverage agent (not connected yet).' : '');

  const tmplFor = (kind) => {
    const t = templates[kind];
    return typeof t === 'string' ? t : t[a.channel === 'Call' ? 'Call' : 'Email'];
  };
  const carrierVars = a ? { contact: a.contact, dispatcher, pickup: L.pickup, lane: L.lane, trailer: L.trailer, price: money(a.price), carrier: a.name, counter: money(a.counterValue) } : {};
  const offerText = a
    ? (a.messageText || fill(tmplFor(a.draftKind === 'revised' ? 'carrierRevised' : a.draftKind === 'counter' ? 'carrierCounter' : 'carrierOffer'), carrierVars))
    : '';
  const offerOver = !!(a && Number.isFinite(wa) && a.price > wa);
  const verb = a ? (a.channel === 'Call' ? 'Call ' + a.name : 'Send email to ' + a.name) : '';
  const draft = a ? {
    title: a.draftKind === 'revised' ? `Next action: revised offer to ${a.name}` : a.draftKind === 'counter' ? `Next action: MODE Global counter offer to ${a.name}` : `Next action: offer to ${a.name}`,
    button: verb + (a.draftKind !== 'offer' ? ' at ' + money(a.price) : ''),
    text: offerText, price: a.price,
    warn: offerOver ? `This price is above the walk-away price ${money(wa)}.` : `Within the walk-away price ${money(wa)}.`,
    warnTone: offerOver ? 'bad' : 'muted',
  } : null;

  const freezeMin = L.freezeHours * 60;
  const carEl = a && a.status === 'out' ? elapsedMinutes(a.offeredAt, a.skipMinutes, now) : 0;
  const carLeft = freezeMin - carEl;
  const rv = a ? (a.revisedPrice || a.price + rules.pricing.revisedOfferStep) : 0;
  const mc = a ? (a.ourCounter || wa || 0) : 0;
  const mcOver = Number.isFinite(wa) && mc > wa;
  const mcMargin = pct1(marginPct(L.rate, mc));
  const out = a ? {
    clock: carLeft <= 0 ? 'Freeze ended: next carrier opening' : `Time left before the next carrier opens: ${duration(carLeft)} (freeze ${L.freezeHours} h)`,
    pct: Math.min(100, Math.max(0, (carEl / freezeMin) * 100)),
    priceText: money(a.price),
    counterText: money(a.counterBase - rules.pricing.counterStepDown * a.rounds),
    revised: {
      value: rv, text: money(rv), tone: Number.isFinite(wa) && rv > wa ? 'bad' : 'muted',
      note: Number.isFinite(wa) && rv > wa
        ? `Above the walk-away price ${money(wa)}: margin would be ${pct1(marginPct(L.rate, rv))}, below the ${L.minMarginPct}% minimum. Needs the pricing lead.`
        : `Replaces the open offer of ${money(a.price)}. Within the walk-away price. Margin ${pct1(marginPct(L.rate, rv))}.`,
    },
  } : null;
  const counter = a ? {
    cvText: money(a.counterValue),
    waText: money(wa),
    replyText: a.replyText || fill(templates.counterAccepted, carrierVars),
    ours: {
      value: mc, text: money(mc), tone: mcOver ? 'bad' : 'muted',
      note: mcOver
        ? `Above the walk-away price ${money(wa)}: margin would be ${mcMargin}, below the ${L.minMarginPct}% minimum. Needs the pricing lead.`
        : a.counterValue && mc >= a.counterValue ? `At or above their counter: ${a.name} should accept. Margin ${mcMargin}.` : `Within the walk-away price. Margin ${mcMargin}.`,
    },
    spot: {
      off: L.rateType === 'Spot',
      text: money(spotFromCarrier(a.counterValue, L.minMarginPct, rules)),
      note: L.rateType === 'Spot'
        ? 'This load is already spot, so the rate cannot be raised this way.'
        : `This reopens Gate 2. ${cust} must approve the new customer rate, and the walk-away price is recalculated.`,
    },
  } : null;

  const accepted = L.carriers.find((c) => c.status === 'accepted');
  const carrier = {
    showLadder, live, ladder, ladderNote,
    lock2: g === 2 && gLocked,
    isDraft: live && !!a && a.status === 'draft',
    isOut: live && !!a && a.status === 'out',
    isCounterOk: live && !!a && a.status === 'counter' && a.counterValue <= wa,
    isCounterHigh: live && high,
    isExhausted: live && !a && L.exhausted && !locked,
    done: g === 2 && locked,
    name: a ? a.name : '',
    draft, out, counter,
    tnx: {
      idle: !L.tnxPosted, posted: L.tnxPosted,
      text: `Posted for wider reach at up to ${money(wa)} (our walk-away). No carrier is assigned and the carrier stays unlocked. Anything that happens on TNX continues outside this flow.`,
    },
    result: accepted ? { name: accepted.name, price: money(accepted.price), margin: pct1(marginPct(L.rate, accepted.price)), rate: money(L.rate) } : null,
  };

  return {
    names, wa, waText: money(wa), over, locked, gLocked,
    gate: { index: g, title: `Gate ${g + 1} | ${names[g]}`, pathKind: path[0], pathLabel: `${PATH_LABEL[path[0]]}: ${path[1]}`, approver, status: gateStatus, checks: rows.map((r) => ({ kind: r[0], text: r[1], detail: r[2] || '' })) },
    approve: { show: g < 2, off: approveOff, label: approveLabel, note: approveNote },
    basis: {
      isContract: L.rateType === 'Contract', isSpot: L.rateType === 'Spot',
      contractOff: !L.contractRate || locked, spotOff: locked,
      note: !L.contractRate ? 'No contract rate on file for this lane' : L.convertedToSpot ? 'Changed from contract after a carrier counter' : '',
    },
    rateTypeLabel,
    marginAtOpening: pct1(marginPct(L.rate, L.openingOffer)),
    customer, carrier,
  };
}
