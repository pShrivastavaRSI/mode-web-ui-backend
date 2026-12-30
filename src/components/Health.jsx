import { useEffect, useState } from 'react';
import { useApp } from '../hooks/AppContext.jsx';
import { deriveHealth } from '../domain/health.js';
import { Pill } from './ui.jsx';

const Tile = ({ t }) => (
  <div className="card"><div className={`n c-${t.tone || 'ink'}`}>{t.v}</div><div style={{ fontWeight: 700 }}>{t.l}</div><div className="muted">{t.s}</div></div>
);

export default function Health() {
  const { getHealth } = useApp();
  const [h, setH] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { getHealth().then((raw) => setH(deriveHealth(raw)), (e) => setErr(e.message)); }, []); // eslint-disable-line
  if (err) return <div className="page"><div className="err">Could not load Health: {err}</div></div>;
  if (!h) return <div className="page muted">Loading health…</div>;
  return (
    <div className="page">
      <div className="section-head">
        <div>
          <div className="section-title" style={{ fontSize: 30 }}>Freight health report</div>
          <div className="row" style={{ marginTop: 8 }}>
            <Pill tone="info">{h.customerName}</Pill>
          </div>
        </div>
        <div className="muted">{h.illustrative ? 'Four sample weeks' : `Live data from Databricks (${h.periodLabel})`}</div>
      </div>
      <div className="note">
        {h.illustrative
          ? 'Illustrative data. These figures are simulated for the Phase 1 replay. Only drafts are created. Nothing is sent to Haleon or a carrier.'
          : `Live data from Databricks (${h.periodLabel}).`}
      </div>
      <h3 className="subsection-title">Load health</h3>
      <div className="cards">{h.tiles.map((t) => <Tile key={t.l} t={t} />)}</div>
      <div className="cards">{h.service.map((t) => <Tile key={t.l} t={t} />)}</div>
      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="cap" style={{ padding: '12px 16px 4px' }}>BREAKDOWN BY ROUTE</div>
        <div className="tbl head health"><div>ROUTE</div><div>LOADS</div><div>% CONTRACT</div><div>% SPOT</div><div>AVG CARRIER COST</div><div>MARGIN</div></div>
        {h.routes.map((r) => (
          <div className="tbl health" key={r.route} style={{ background: r.below ? '#fbe3ee55' : undefined }}>
            <div style={{ fontWeight: 800 }}>{r.route}</div><div>{r.loads}</div><div>{r.contract}</div><div>{r.spot}</div><div>{r.cost}</div>
            <div className={r.below ? 'c-bad' : 'c-good'} style={{ fontWeight: 800 }}>{r.margin}</div>
          </div>
        ))}
        <div className="muted" style={{ padding: '8px 16px 12px' }}>Rows in pink: margin below the overall average.</div>
      </section>
      <h3 className="subsection-title">Agent health</h3>
      {h.decisions.length ? <div className="cards">{h.decisions.map((t) => <Tile key={t.l} t={t} />)}</div> : <div className="muted">{h.agentNote || 'No agent decisions recorded yet'}</div>}
      <div className="row" style={{ alignItems: 'stretch' }}>
        <section className="panel" style={{ flex: '1 1 440px' }}>
          <div className="cap" style={{ marginBottom: 8 }}>HOW EACH GATE WENT (PATH SPLIT)</div>
          <div className="row" style={{ fontSize: 12.5 }}>
            {[['#1f6f9a', 'Happy path'], ['#e3a008', 'Deviation'], ['#b00e66', 'Exception']].map(([c, n]) => <span key={n}><i style={{ display: 'inline-block', width: 10, height: 10, background: c, borderRadius: 2 }} /> {n}</span>)}
          </div>
          {h.paths.length ? h.paths.map((g) => (
            <div className="row" key={g.name} style={{ flexWrap: 'nowrap', margin: '8px 0' }}>
              <div style={{ flex: '0 0 120px', fontWeight: 700 }}>{g.name}</div>
              <div style={{ flex: 1, display: 'flex', height: 22, borderRadius: 6, overflow: 'hidden' }} role="img" aria-label={g.alt}>
                <span style={{ width: `${g.a}%`, background: '#1f6f9a' }} /><span style={{ width: `${g.b}%`, background: '#e3a008' }} /><span style={{ width: `${g.c}%`, background: '#b00e66' }} />
              </div>
              <div className="muted" style={{ flex: '0 0 130px', fontSize: 12.5 }}>{g.alt}</div>
            </div>
          )) : <div className="muted" style={{ marginTop: 8 }}>{h.agentNote || 'No agent decisions recorded yet'}</div>}
        </section>
        <section className="panel" style={{ flex: '1 1 380px' }}>
          <div className="cap" style={{ marginBottom: 8 }}>WHY PEOPLE CHANGED OR STOPPED AN AGENT</div>
          {h.reasons.length ? h.reasons.map((r) => (
            <div className="row" key={r.label} style={{ flexWrap: 'nowrap', margin: '7px 0' }}>
              <div style={{ flex: '0 0 190px', fontSize: 13.5 }}>{r.label}</div>
              <div style={{ flex: 1, background: '#eceee3', height: 14, borderRadius: 7, overflow: 'hidden' }}><div style={{ height: '100%', width: `${r.width}%`, background: '#1f6f9a' }} /></div>
              <div className="muted" style={{ flex: '0 0 40px', fontSize: 12.5 }}>{r.v}</div>
            </div>
          )) : <div className="muted">{h.agentNote || 'No agent decisions recorded yet'}</div>}
          <div className="muted" style={{ marginTop: 6 }}>{h.reasons.length ? 'Each reason points to a business rule to tune next.' : ''}</div>
        </section>
      </div>
    </div>
  );
}
