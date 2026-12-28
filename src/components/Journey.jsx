import { useApp } from '../hooks/AppContext.jsx';
import { buildJourneyView } from '../domain/journeyView.js';
import { statusRow } from '../domain/status.js';
import * as A from '../domain/actions.js';
import { Pill, Field, Checks } from './ui.jsx';
import CustomerPanel from './CustomerPanel.jsx';
import CarrierPanel from './CarrierPanel.jsx';

export default function Journey({ selectedId, gate, onSelect, onGate, onStartOver }) {
  const { loads, rules, templates, now, act, resetLoad } = useApp();
  const L = loads.find((l) => l.id === selectedId) || loads[0];
  if (!L) return <div className="page muted">No loads yet. Use “+ Create load”.</div>;
  const g = gate;
  const v = buildJourneyView(L, g, { rules, templates, now });
  const run = (fn) => act(L.id, fn);
  const edit = (field, from, label, fmt = (x) => String(x)) => (val) => run((X) => A.editField(X, field, val, from, label, fmt(val)));
  const stepState = (i) => (L.approvals[i] ? 'done' : i === g ? 'on' : '');
  const canStartOver = !!L.input;
  const routeParts = L.lane.split('→').map((x) => x.trim());

  return (
    <div className="journey">
      <nav className="nav" aria-label="Loads">
        <div className="nav-head">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="panel-title" style={{ fontSize: 16 }}>Loads status</div>
            <Pill tone="muted">{loads.length}</Pill>
          </div>
        </div>
        <div className="nav-head" style={{ borderTop: '1px solid #edf2f7' }}>
          <div className="cap">Load queue</div>
        </div>
        {loads.map((l) => {
          const r = statusRow(l, rules, selectedId);
          return (
            <button key={l.id} className={`load-nav-card ${l.id === L.id ? 'on' : ''}`} onClick={() => { onSelect(l.id); onGate(Math.min(r.gate, 2)); }}>
              <div className="load-nav-top">
                <div className="load-nav-id">#{l.id}</div>
                <Pill tone={r.spotLike ? 'warn' : 'info'}>{r.rateLabel}</Pill>
              </div>
              <div className="load-nav-lane">{l.lane}</div>
              <div className="load-nav-foot">
                <span className="muted">{r.where}</span>
                <span className="load-nav-status">{rules.gates[Math.min(r.gate, 2)]}</span>
              </div>
            </button>
          );
        })}
        <div className="nav-footer">
          <div className="panel-title" style={{ fontSize: 15 }}>Drafts only</div>
          <div className="muted">Phase 1 uses sample data. Nothing is sent to Haleon or a carrier.</div>
        </div>
      </nav>

      <main className="main">
        <section className="route-panel">
          <div className="route-breadcrumb">In-progress load <span>›</span> #{L.id}</div>
          <div className="route-layout">
            <div className="route-line">
              <h1 className="route-heading">{routeParts[0] || L.lane}</h1>
              <span className="route-sep">→</span>
              <h1 className="route-heading">{routeParts[1] || ''}</h1>
              <Pill tone={L.rateType === 'Spot' ? 'warn' : 'info'}>{L.rateType}</Pill>
            </div>
            <div className="route-side">
              <div className="route-time">
                <div className="cap">Pickup</div>
                <div className="route-time-value">{L.pickup}</div>
              </div>
              <div className="route-time">
                <div className="cap">Delivery</div>
                <div className="route-time-value">{L.delivery}</div>
              </div>
            </div>
          </div>
        </section>

        <div className="row stepper">
          {rules.gates.map((name, i) => (
            <button key={name} className={`step ${stepState(i)} ${i === g ? 'on' : ''}`} onClick={() => onGate(i)} aria-current={i === g ? 'step' : undefined}>
              <span className="dot">{L.approvals[i] ? '✓' : i + 1}</span>
              <div>
                <div className="step-title">{name}</div>
                <div className="muted step-note">{L.approvals[i] ? 'Approved' : i > 0 && !L.approvals[i - 1] ? 'Locked' : 'Waiting for approval'}</div>
              </div>
            </button>
          ))}
        </div>

        {L.banner && <div className="banner">{L.banner}</div>}

        <div className="workflow-grid">
          <div className="workflow-primary">
            <section className="panel journey-panel">
              <div className="journey-hero">
                <div className="panel-title">{v.gate.title}</div>
                <div className="row gate-meta-inline">
                  <span className="muted">Approver</span>
                  <b>{v.gate.approver}</b>
                </div>
              </div>
              <div className={`pill p-${v.gate.pathKind}`} style={{ alignSelf: 'flex-start' }}>{v.gate.pathLabel}</div>
              <div className="journey-section">
                <div className="cap">Agent findings</div>
                <Checks rows={v.gate.checks} />
              </div>
            </section>

            <section className="panel">
              <div className="cap" style={{ marginBottom: 10 }}>Load history</div>
              {L.history.length === 0 && <div className="muted">Nothing has happened yet.</div>}
              <div className="history-list">
                {L.history.slice(-7).reverse().map((t, i) => <div key={i} className="history-item">{t}</div>)}
              </div>
            </section>
          </div>

          <div className="workflow-secondary">
            {g < 2 && (
              <section className="panel aside-panel">
                <div className="panel-title">{g === 0 ? 'Appointments' : 'Pricing details'}</div>

                {g === 0 && (
                  <>
                    <div className="aside-note">Adjust pickup and delivery</div>
                    <div className="stack">
                      <Field label="Pickup" value={L.pickup} disabled={v.locked} onCommit={edit('pickup', 0, 'Pickup')} />
                      <Field label="Delivery" value={L.delivery} disabled={v.locked} onCommit={edit('delivery', 0, 'Delivery')} />
                    </div>
                  </>
                )}

                {g === 1 && (
                  <>
                    <div className="toggle-row">
                      <button className={`btn toggle-btn ${v.basis.isContract ? 'on' : ''}`} disabled={v.basis.contractOff} onClick={() => run(A.pickContract)}>Contract</button>
                      <button className={`btn toggle-btn ${v.basis.isSpot ? 'on' : ''}`} disabled={v.basis.spotOff} onClick={() => run((X, c) => A.pickSpot(X, c))}>Spot</button>
                    </div>
                    {v.basis.note && <div className="muted">{v.basis.note}</div>}
                    <Field label="Customer rate" type="number" value={L.rate} disabled={v.locked} onCommit={edit('rate', 1, 'Customer rate', (x) => '$' + x)} />
                    <div className="grid2">
                      <Field label="Minimum margin" type="number" value={L.minMarginPct} disabled={v.locked} onCommit={edit('minMarginPct', 1, 'Minimum margin', (x) => x + '%')} />
                      <Field label="Opening carrier offer" type="number" value={L.openingOffer} disabled={v.locked} onCommit={edit('openingOffer', 1, 'Opening offer', (x) => '$' + x)} />
                    </div>
                    <div className="metric-strip">
                      <div className="metric-cell">
                        <div className="cap">Walk-away price</div>
                        <div className="metric-value">{v.waText}</div>
                      </div>
                      <div className="metric-cell">
                        <div className="cap">Opening margin</div>
                        <div className="metric-value c-good">{v.marginAtOpening}</div>
                      </div>
                    </div>
                  </>
                )}

                {v.approve.show && (
                  <div className="stack">
                    <button className="pri" disabled={v.approve.off} onClick={() => { run((X) => A.approveGate(X, g)); onGate(g + 1); }}>{v.approve.label}</button>
                    <span className="muted">{v.approve.note}</span>
                  </div>
                )}
              </section>
            )}

            {g === 2 && v.carrier.lock2 && (
              <section className="panel aside-panel">
                <div className="panel-title">Offer status</div>
                <div className="offer-lock">
                  <div className="offer-lock-icon">🔒</div>
                  <div className="panel-title">Pricing approval required</div>
                  <div className="muted">No carrier offer can start until Pricing has been approved.</div>
                </div>
                <div className="note">
                  <div className="panel-title">Happy path</div>
                  <div className="body-copy">Carrier accepts within the walk-away price.</div>
                </div>
                <button className="pri" onClick={() => onGate(1)}>Go to Pricing</button>
                <span className="muted">Gate 2 is waiting for approval.</span>
              </section>
            )}

            {g === 2 && !v.carrier.lock2 && (
              <div className="stack">
                <CustomerPanel L={L} v={v} run={run} onGate={onGate} />
                <CarrierPanel L={L} v={v} run={run} onGate={onGate} />
              </div>
            )}
          </div>
        </div>

        <div className="row journey-footer">
          <button className="btn" disabled={g === 0} onClick={() => onGate(g - 1)}>← Back</button>
          <button className="btn" disabled={g === 2 || !L.approvals[g]} onClick={() => onGate(g + 1)}>Next →</button>
          <div className="muted footer-note">Changing an earlier gate reopens the later ones.</div>
          <button
            className="btn"
            style={{ marginLeft: 'auto' }}
            onClick={async () => {
              if (canStartOver) await onStartOver(L.id);
              else { await resetLoad(L.id); onGate(0); }
            }}
          >
            {canStartOver ? 'Start over' : 'Reset this load'}
          </button>
        </div>
      </main>
    </div>
  );
}
