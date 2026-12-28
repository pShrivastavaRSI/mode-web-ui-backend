import { useEffect, useState } from 'react';

export const Pill = ({ tone = 'muted', children, className = '' }) => <span className={`pill t-${tone} ${className}`}>{children}</span>;

/** A text box that keeps what you type and saves when you leave it (like the prototype's onChange). */
export function Field({ label, value, onCommit, type = 'text', disabled, hint, area, rows = 3, aria }) {
  const [v, setV] = useState(String(value ?? ''));
  useEffect(() => setV(String(value ?? '')), [value]);
  const commit = () => { if (v !== String(value ?? '')) onCommit(type === 'number' ? Number(v) : v); };
  const el = area
    ? <textarea className="inp" rows={rows} value={v} aria-label={aria || label} disabled={disabled} onChange={(e) => setV(e.target.value)} onBlur={commit} />
    : <input className="inp" type={type} value={v} aria-label={aria || label} disabled={disabled} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
  if (!label) return el;
  return <label className="lbl">{label}{el}{hint && <small>{hint}</small>}</label>;
}

const MARK = { pass: ['✓', 'good'], flag: ['✕', 'bad'], warn: ['!', 'warn'], info: ['i', 'info'] };
export function Checks({ rows }) {
  return rows.map((c, i) => {
    const [ic, tone] = MARK[c.kind] || MARK.info;
    return (
      <div className={`check check-${c.kind || 'info'}`} key={i}>
        <b className={`check-icon c-${tone}`}>{ic}</b>
        <div><div>{c.text}</div><div className="d">{c.detail}</div></div>
      </div>
    );
  });
}

export const Bar = ({ pct, label }) => <div className="bar" role="img" aria-label={label}><div style={{ width: `${pct}%` }} /></div>;

/** Clearly labelled controls that pretend a reply arrived. Not part of the real product. */
export const Mock = ({ title, children }) => (
  <div className="mock"><div className="cap mock-cap">{title}</div><div className="row">{children}</div></div>
);
