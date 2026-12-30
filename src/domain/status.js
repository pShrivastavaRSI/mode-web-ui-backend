import { money, pct1 } from './format.js';
import { gateIndexOf, marginPct } from './loads.js';

/** One row of the "Loads Status" table. */
export function statusRow(L, rules, selectedId) {
  const gi = gateIndexOf(L);
  const covered = gi === 3;
  const accepted = L.carriers.find((c) => c.status === 'accepted');
  const needsPerson = !L.tnxPosted && (['declined', 'follow_up'].includes(L.customerConfirm.status) || (L.exhausted && !covered));
  const spotLike = L.rateType === 'Spot' || L.convertedToSpot;
  let where; let tone;
  if (covered) { where = 'Covered'; tone = 'good'; }
  else if (L.tnxPosted) { where = 'Posted to TNX'; tone = 'muted'; }
  else if (needsPerson) { where = 'Needs a person'; tone = 'bad'; }
  else { where = `At Gate ${gi + 1}: ${rules.gates[gi]}`; tone = 'info'; }
  return {
    id: L.id, gate: gi, covered, needsPerson, tnxPosted: L.tnxPosted, lane: L.lane,
    rateLabel: L.convertedToSpot ? 'Contract → Spot' : (L.rateType || 'Unknown'), spotLike,
    rate: money(L.rate), where, tone,
    coveredBy: accepted ? `${accepted.name} at ${money(accepted.price)}` : L.tnxPosted ? 'No carrier assigned' : 'Not yet',
    margin: accepted ? pct1(marginPct(L.rate, accepted.price)) : '—',
    openLabel: L.id === selectedId ? 'Continue' : 'Open',
  };
}

export function statusSummary(rows) {
  const n = (f) => rows.filter(f).length;
  return [
    { n: rows.length, label: 'Loads in this sample', tone: 'ink' },
    { n: n((r) => !r.covered && !r.needsPerson && !r.tnxPosted), label: 'Waiting for an approval', tone: 'info' },
    { n: n((r) => r.tnxPosted), label: 'Posted to TNX, no carrier', tone: 'muted' },
    { n: n((r) => r.needsPerson), label: 'Need a person', tone: 'bad' },
    { n: n((r) => r.covered), label: 'Covered', tone: 'good' },
  ];
}
