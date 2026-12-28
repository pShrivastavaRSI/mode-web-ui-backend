import { pct1 } from './format.js';

/** Turn the raw Health payload into the figures the screen shows. */
export function deriveHealth(h) {
  const lh = h.loadHealth;
  const contractLoads = h.routes.reduce((s, r) => s + (r.loads * r.contractPct) / 100, 0);
  const spotLoads = Math.round(lh.loads - contractLoads);
  const marginPct = ((lh.revenue - lh.carrierCost) / lh.revenue) * 100;
  const d = h.decisions;
  const pctOf = (n) => Math.round((n / d.total) * 100) + '%';
  const maxReason = Math.max(...h.changeReasons.map((r) => r.pct));
  return {
    illustrative: h.illustrative,
    periodLabel: h.periodLabel,
    customerName: h.customerName,
    tiles: [
      { v: String(lh.loads), l: 'Loads processed', s: `${h.periodLabel}, ${h.customerName}` },
      { v: Math.round((contractLoads / lh.loads) * 100) + '%', l: 'At contract rate', s: `${spotLoads} spot loads` },
      { v: '$' + lh.revenue.toLocaleString('en-US'), l: 'Customer revenue', s: 'Sample' },
      { v: '$' + lh.carrierCost.toLocaleString('en-US'), l: 'Carrier cost', s: 'Including extras' },
      { v: pct1(marginPct), l: 'Margin', s: `Above the ${lh.minMarginPct}% minimum` },
    ],
    marginPct,
    service: h.service.map((s) => ({
      v: pct1(s.valuePct), l: s.label, s: `Target ${s.targetPct}%: ${s.valuePct >= s.targetPct ? 'met' : 'below target'}`,
      tone: s.valuePct >= s.targetPct ? 'good' : 'bad',
    })),
    routes: h.routes.map((r) => ({
      route: r.route, loads: r.loads, contract: r.contractPct + '%', spot: 100 - r.contractPct + '%',
      cost: '$' + r.avgCarrierCost.toLocaleString('en-US'), margin: pct1(r.marginPct),
      below: r.marginPct < marginPct,
    })),
    decisions: [
      { v: pctOf(d.approvedAsDrafted), l: 'Approved as drafted', s: `${d.approvedAsDrafted} of ${d.total} decisions`, tone: 'info' },
      { v: pctOf(d.approvedAfterEdit), l: 'Approved after a person edited it', s: `${d.approvedAfterEdit} of ${d.total} decisions`, tone: 'warn' },
      { v: pctOf(d.rejected), l: 'Rejected or sent back', s: `${d.rejected} of ${d.total} decisions`, tone: 'bad' },
    ],
    paths: h.paths.map((p) => ({ name: p.gate, a: p.happyPct, b: p.deviationPct, c: p.exceptionPct, alt: `${p.happyPct}% / ${p.deviationPct}% / ${p.exceptionPct}%` })),
    reasons: h.changeReasons.map((r) => ({ label: r.label, width: Math.round((r.pct / maxReason) * 100), v: r.pct + '%' })),
  };
}
