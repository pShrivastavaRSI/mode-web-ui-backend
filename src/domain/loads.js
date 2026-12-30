// Helpers that work on a load object. A "load" is the JSON entity the DAO returns (see dao/contracts.js).

export const clone = (x) => JSON.parse(JSON.stringify(x));

export const roundTo = (x, step) => Math.round(x / step) * step;
export const ceilTo = (x, step) => Math.ceil(x / step) * step;

/** Highest carrier price we would pay: customer rate less the minimum margin. */
export const walkAway = (L) => (Number.isFinite(L?.rate) ? Math.round(L.rate * (1 - L.minMarginPct / 100)) : null);

export const marginPct = (rate, cost) =>
  (Number.isFinite(rate) && rate !== 0 && Number.isFinite(cost) ? ((rate - cost) / rate) * 100 : null);

/** Spot rate proposed from the market rate plus the Sales markup. */
export const spotFromMarket = (L, rules) =>
  (Number.isFinite(L?.marketRate)
    ? roundTo(L.marketRate * (1 + rules.pricing.spotMarkupPct / 100), rules.pricing.roundTo)
    : null);

/** Customer rate needed so that paying `carrierPrice` still leaves the minimum margin. */
export const spotFromCarrier = (carrierPrice, minMarginPct, rules) =>
  ceilTo(carrierPrice / (1 - minMarginPct / 100), rules.pricing.roundTo);

/** Index of the carrier currently holding the load (draft, offer out, or countered). -1 when none. */
export const activeIndex = (L) => L.carriers.findIndex((c) => ['draft', 'out', 'counter'].includes(c.status));

/** Minutes since an ISO timestamp, plus any "fast-forward" minutes used by the mock controls. */
export const elapsedMinutes = (sentAt, skipMinutes, now) =>
  (sentAt ? (now - Date.parse(sentAt)) / 60000 : 0) + (skipMinutes || 0);

export const iso = (ms) => new Date(ms).toISOString();

export function log(L, text) {
  L.history.push(text);
}

/** Replace the last history line if it has the same prefix (keeps repeated edits from flooding the log). */
export function logReplace(L, prefix, text) {
  const n = L.history.length;
  if (n && L.history[n - 1].indexOf(prefix) === 0) L.history[n - 1] = prefix + text;
  else L.history.push(prefix + text);
}

/** Open the next waiting carrier after index i with a draft offer at min(opening offer, walk-away). */
export function nextOffer(L, i) {
  const j = L.carriers.findIndex((c, k) => k > i && c.status === 'waiting');
  if (j < 0) {
    L.exhausted = true;
    return;
  }
  const wa = walkAway(L);
  const open = Number.isFinite(L.openingOffer) ? L.openingOffer : null;
  L.carriers[j].status = 'draft';
  L.carriers[j].price = Math.min(...[open, wa].filter((v) => Number.isFinite(v)));
  if (!Number.isFinite(L.carriers[j].price)) L.carriers[j].price = open ?? wa ?? 0;
}

export const gateIndexOf = (L) => (L.approvals[2] ? 3 : L.approvals[1] ? 2 : L.approvals[0] ? 1 : 0);
