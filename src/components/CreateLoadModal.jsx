import { useMemo, useState } from 'react';
import { useApp } from '../hooks/AppContext.jsx';
import { validateLoadInput, normalizeInput } from '../domain/loadInput.js';
import { Checks } from './ui.jsx';

const FIELDS = [
  ['customer_id', 'Customer ID', '62080 is Haleon'],
  ['src', 'Origin (src)', 'CITY|ST, for example PLYMOUTH|MN'],
  ['dest', 'Destination (dest)', 'CITY|ST'],
  ['pickup_time', 'Pickup time', 'UTC, for example 2026-08-21T18:00:00Z'],
   ['delivery_time', 'Delivery time', 'UTC, for example 2026-08-22T18:00:00Z'],
  ['weight', 'Weight (lb)', ''],
  ['price', 'Price ($)', 'What Haleon pays'],
  ['equipment_group', 'Equipment group', 'DRY_VAN, REEFER or FLATBED'],
  ['pickup_facility_id', 'Pickup facility', 'NAME|ZIP'],
  ['delivery_facility_id', 'Delivery facility', 'NAME|ZIP'],
  ['tender_accepted_utc', 'Tender accepted (UTC)', ''],
  ['stop_count', 'Stop count', ''],
  ['load_method', 'Load method', 'TL = truckload'],
  ['as_of_ts', 'As of (UTC)', 'The moment the agent looks at the load'],
  ['mode', 'Mode', 'live or replay'],
];
const toForm = (o) => ({ ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])), rate_type: 'Contract' });

export default function CreateLoadModal({ onClose, onCreated }) {
  const { rules, sample, createLoad } = useApp();
  const [form, setForm] = useState(() => toForm(sample));
  const [json, setJson] = useState(() => JSON.stringify(sample, null, 2));
  const [jsonErr, setJsonErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const check = useMemo(() => validateLoadInput(form, rules), [form, rules]);
  const rows = check.rows.map((r) => ({ kind: r[0], text: r[1], detail: r[2] }));

  const fillFromJson = () => {
    try {
      const o = JSON.parse(json);
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('not an object');
      setForm((f) => ({ ...f, ...toForm(o), rate_type: f.rate_type })); setJsonErr('');
    } catch { setJsonErr('That is not valid JSON. Check commas and quotes.'); }
  };
  const submit = async () => {
    setBusy(true); setErr('');
    try {
      const { rate_type, ...rest } = form;
      const made = await createLoad({ input: normalizeInput(rest), rateType: rate_type });
      onCreated(made);
    } catch (e) { setErr(e.details?.checks ? 'The service rejected the input: ' + e.message : e.message); } finally { setBusy(false); }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Create a load">
      <div className="modal">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="cap">New shipment</div>
            <h2 className="section-title">Create a load</h2>
            <div className="muted section-copy" style={{ maxWidth: 820 }}>Enter the details of a tendered load, or paste them as JSON. The page checks every field, then starts the load at Gate 1 (Order intake). Sample values are filled in.</div>
          </div>
          <button className="btn" onClick={onClose} aria-label="Close">Close ✕</button>
        </div>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <section className="panel" style={{ flex: '2 1 520px' }}>
            <div className="cap" style={{ marginBottom: 10 }}>LOAD INPUT</div>
            <div className="grid2">
              {FIELDS.map(([k, label, hint]) => (
                <label className="lbl" key={k}>{label}
                  <input className="inp" value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} aria-label={label} />
                  {hint && <small>{hint}</small>}
                </label>
              ))}
              <label className="lbl">Rate type
                <select className="inp" value={form.rate_type} onChange={(e) => setForm({ ...form, rate_type: e.target.value })} aria-label="Rate type">
                  <option>Contract</option><option>Spot</option>
                </select>
                <small>Not part of the input payload: chosen here.</small>
              </label>
            </div>
            <div className="row" style={{ marginTop: 16 }}>
              <button className="pri" onClick={submit} disabled={!check.canCreate || busy}>{busy ? 'Creating…' : 'Create load and start Gate 1'}</button>
              <button className="btn" onClick={onClose}>Cancel</button>
              <span className={check.canCreate ? 'muted' : 'c-bad'} style={{ fontWeight: 600 }}>{check.canCreate ? 'All required checks pass.' : 'Fix the items marked ✕ to continue.'}</span>
            </div>
            {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
          </section>
          <div style={{ flex: '1 1 340px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="panel"><div className="cap" style={{ marginBottom: 6 }}>CHECKS ON THE INPUT</div><Checks rows={rows} /></section>
            <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="cap">OR PASTE JSON</div>
              <textarea className="inp mono" style={{ minHeight: 150 }} aria-label="Load JSON" value={json} onChange={(e) => setJson(e.target.value)} />
              <div className="row"><button className="btn" onClick={fillFromJson}>Fill the form from this JSON</button><button className="btn" onClick={() => { setForm(toForm(sample)); setJson(JSON.stringify(sample, null, 2)); setJsonErr(''); }}>Reset to the sample</button></div>
              <div className="c-bad" style={{ fontSize: 13, fontWeight: 700 }}>{jsonErr}</div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
