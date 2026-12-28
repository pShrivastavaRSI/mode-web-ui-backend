import { useApp } from '../hooks/AppContext.jsx';
import { statusRow, statusSummary } from '../domain/status.js';
import { Pill } from './ui.jsx';

export default function LoadsStatus({ selectedId, onOpen }) {
  const { loads, rules } = useApp();
  const rows = loads.map((l) => statusRow(l, rules, selectedId));
  return (
    <div className="page">
      <div className="section-head">
        <div>
          <div className="cap">Overview</div>
          <div className="section-title">Loads status</div>
        </div>
        <div className="muted section-copy">Open any shipment to continue its workflow without changing the underlying state, approvals, or calculations.</div>
      </div>
      <div className="cards">
        {statusSummary(rows).map((m) => (
          <div className="card" key={m.label}><div className={`n c-${m.tone}`}>{m.n}</div><div className="muted" style={{ fontWeight: 600 }}>{m.label}</div></div>
        ))}
      </div>
      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl head"><div>LOAD</div><div>LANE</div><div>RATE TYPE</div><div>CUSTOMER RATE</div><div>WHERE IT IS NOW</div><div>COVERED BY</div><div>MARGIN</div><div /></div>
        {rows.map((r) => (
          <div className="tbl" key={r.id} data-testid={`status-row-${r.id}`}>
            <div style={{ fontWeight: 800 }}>{r.id}</div>
            <div>{r.lane}</div>
            <div><Pill tone={r.spotLike ? 'warn' : 'info'}>{r.rateLabel}</Pill></div>
            <div>{r.rate}</div>
            <div><Pill tone={r.tone}>{r.where}</Pill></div>
            <div>{r.coveredBy}</div>
            <div>{r.margin}</div>
            <div><button className="btn" onClick={() => onOpen(r.id)}>{r.openLabel}</button></div>
          </div>
        ))}
      </section>
      <div className="muted">Sample loads. Open a load to go through its three approval gates. Status here updates as you approve.</div>
    </div>
  );
}
