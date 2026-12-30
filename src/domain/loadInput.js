// Checking a "create load" input and turning it into a load. Pure functions: easy to reuse on a server.

import { place, whenUtc, money } from './format.js';

const num = (x) => {
  const s = String(x ?? '').trim();
  const v = Number(s);
  return s !== '' && isFinite(v) ? v : NaN;
};
const isIso = (iso) => !isNaN(new Date(iso)) && /^\d{4}-\d{2}-\d{2}T/.test(String(iso));

/**
 * Check an input payload (values may be strings from a form or typed values from an API).
 * Returns { rows: [[kind, text, detail], ...], canCreate }.  kind = pass | info | warn | flag. "flag" blocks creation.
 */
export function validateLoadInput(f, rules) {
  const out = [];
  const add = (k, t, d = '') => out.push([k, t, d]);

  const cid = String(f.customer_id ?? '').trim();
  const customer = rules.customers[cid];
  if (customer) add('pass', `Customer ${cid} is ${customer.name}`, `Known ${customer.name} customer ID`);
  else add('flag', `Customer ${cid || '(empty)'} is not a known customer ID`, 'This prototype handles Haleon loads only');

  const pl = /^[^|]+\|[A-Za-z]{2}$/;
  if (pl.test(String(f.src ?? '')) && pl.test(String(f.dest ?? ''))) add('pass', `Lane: ${place(f.src)} to ${place(f.dest)}`, 'Origin and destination are CITY|ST');
  else add('flag', 'Origin or destination is not in the form CITY|ST', 'Example: PLYMOUTH|MN');

  const pw = num(f.weight);
  const pr = num(f.price);
  const max = rules.limits.dryVanMaxWeightLb;
  if (!(pw > 0)) add('flag', 'Weight must be a number above 0', 'Pounds');
  else if (pw > max) add('warn', `Weight ${pw.toLocaleString('en-US')} lb is above a normal dry van limit of ${max.toLocaleString('en-US')} lb`, 'Check equipment');
  else add('pass', `Weight ${pw.toLocaleString('en-US')} lb is within a dry van load`, `Limit used here: ${max.toLocaleString('en-US')} lb (from the rules)`);
  if (!(pr > 0)) add('flag', 'Price must be a number above 0', 'Customer rate in dollars');
  else add('pass', `Customer rate ${money(pr)}`, 'Taken as what the customer pays, before extras');

  const eq = String(f.equipment_group ?? '').trim().toUpperCase();
  const eqList = Object.keys(rules.equipment);
  if (eqList.includes(eq)) add('pass', `Equipment: ${eq}`);
  else add('warn', `Equipment ${eq || '(empty)'} is not one of ${eqList.join(', ')}`, 'It will be shown as typed');

  const zip = /\|\s*\d{5}$/;
  if (zip.test(String(f.pickup_facility_id ?? '')) && zip.test(String(f.delivery_facility_id ?? ''))) add('pass', 'Both facilities have a name and ZIP');
  else add('warn', 'A facility is not in the form NAME|ZIP', 'Facility rules are looked up by this key');

  const sc = num(f.stop_count);
  const minStops = rules.limits.minStopCount;
  if (!(sc >= minStops) || sc !== Math.floor(sc)) add('flag', `Stop count must be a whole number of ${minStops} or more`);
  else if (sc === minStops) add('pass', 'Two stops: one pickup, one delivery');
  else add('warn', `${sc} stops: more than one pickup or delivery`, 'Multi-stop loads are a deviation');

  const lm = String(f.load_method ?? '').trim().toUpperCase();
  if (rules.loadMethods.includes(lm)) add('pass', 'Truckload (TL)');
  else add('warn', `Load method ${f.load_method || '(empty)'} is not ${rules.loadMethods.join(' / ')}`, 'MODE asked to focus on truckload');

  if (!(isIso(f.pickup_time) && isIso(f.delivery_time) && isIso(f.tender_accepted_utc) && isIso(f.as_of_ts))) {
    add('flag', 'A date is not a valid timestamp', 'Use the form 2026-08-21T18:00:00Z');
  } else {
    const hrs = (new Date(f.pickup_time) - new Date(f.tender_accepted_utc)) / 3600000;
    if (hrs <= 0) add('flag', 'Pickup is before the tender was accepted');
    else add('pass', `Notice: ${Math.round(hrs)} hours`, `Pickup ${whenUtc(f.pickup_time)}, tender accepted ${whenUtc(f.tender_accepted_utc)}`);
    const trip = (new Date(f.delivery_time) - new Date(f.pickup_time)) / 3600000;
    if (trip <= 0) add('flag', 'Delivery is not after pickup');
    else add('pass', `Delivery ${whenUtc(f.delivery_time)}`, `About ${Math.round(trip)} hours after pickup`);
    const lag = (new Date(f.as_of_ts) - new Date(f.tender_accepted_utc)) / 1000;
    if (lag < 0) add('warn', 'as_of_ts is before the tender was accepted', 'The agent would see a future event');
    else add('info', `Tender was accepted ${Math.round(lag)} s before this record`, 'It is already accepted when the load is created: confirm with MODE who accepts it');
  }

  const md = String(f.mode ?? '').trim().toLowerCase();
  if (md === 'live') add('info', 'Mode: live', 'Phase 1 is read-only: nothing is sent to the customer or a carrier');
  else if (md === 'replay') add('pass', 'Mode: replay', 'History only');
  else add('flag', `Mode must be ${rules.modes.join(' or ')}`);

  return { rows: out, canCreate: out.every((r) => r[0] !== 'flag') };
}

/** Form strings -> typed payload (what the API receives). */
export function normalizeInput(form) {
  const n = (x) => (isFinite(Number(x)) && String(x).trim() !== '' ? Number(x) : x);
  return {
    ...form,
    customer_id: n(form.customer_id),
    weight: n(form.weight),
    price: n(form.price),
    stop_count: n(form.stop_count),
  };
}

/**
 * Build a new load from a validated input.
 * recommendations = [{ name, channel, contact, counterFactor, note }] (the Coverage agent's suggestion).
 */
export function buildLoadFromInput(input, { id, rateType, rules, recommendations }) {
  const price = Math.round(Number(input.price));
  const spot = rateType === 'Spot';
  const eq = String(input.equipment_group).trim().toUpperCase();
  const hrs = Math.round((new Date(input.pickup_time) - new Date(input.tender_accepted_utc)) / 3600000);
  const p = rules.pricing;
  const step = p.roundTo;
  const checks = validateLoadInput(input, rules);
  const customer = rules.customers[String(input.customer_id).trim()];
  const pu = String(input.pickup_facility_id).split('|');
  const de = String(input.delivery_facility_id).split('|');

  const L = {
    id,
    customer: { id: Number(input.customer_id), name: customer ? customer.name : 'Customer' },
    lane: `${place(input.src)} → ${place(input.dest)}`,
    pickup: whenUtc(input.pickup_time),
    delivery: whenUtc(input.delivery_time),
    trailer: rules.equipment[eq] || eq,
    distanceNote: 'Distance and driving time are not in the input',
    noticeLabel: `${hrs} hours`,
    rateType: spot ? 'Spot' : 'Contract',
    contractRate: spot ? 0 : price,
    rate: price,
    marketRate: Math.round((price * p.marketRateFactor) / step) * step,
    openingOffer: Math.round((price * p.openingOfferFactor) / step) * step,
    minMarginPct: p.defaultMinMarginPct,
    convertedToSpot: false,
    previousRate: 0,
    banner: '',
    spotReason: spot ? 'No contract rate on file for this lane' : '',
    approvals: [false, false, false],
    customerConfirm: {
      status: 'not_sent', sentAt: null, windowHours: rules.timers.customerReplyWindowHours,
      extendHours: rules.timers.extendWaitHours, reminders: 0, skipMinutes: 0,
      emailText: '', reminderText: '', followUpNote: '',
    },
    freezeHours: rules.timers.carrierFreezeHours,
    exhausted: false,
    reordered: false,
    tnxPosted: false,
    carriers: recommendations.map((r) => ({
      name: r.name, channel: r.channel, contact: r.contact,
      counterBase: Number.isFinite(r.counterFactor) ? Math.round((price * r.counterFactor) / step) * step : 0,
      note: r.note, status: 'waiting', price: 0, counterValue: 0, rounds: 0, draftKind: 'offer', messageText: '',
      replyText: '', ourCounter: 0, revisedPrice: 0, offeredAt: null, skipMinutes: 0,
    })),
    history: [],
    input: { ...input },
    intakeRows: checks.rows
      .filter((r) => r[0] !== 'flag')
      .concat([[
        'info',
        `Pickup: ${pu[0].trim()} (${pu[1]})`,
        `Delivery: ${de[0].trim()} (${de[1]}). Facility rules and appointments are looked up by these keys`,
      ]]),
  };
  L.history.push(`Create | Load ${id} created from the input: customer ${input.customer_id} (${L.customer.name}), ${input.mode} mode`);
  return L;
}
