import * as A from '../domain/actions.js';
import { Field, Bar, Mock } from './ui.jsx';

/** Gate 3, first half: ask the customer to confirm before any carrier hears about the load. */
export default function CustomerPanel({ L, v, run }) {
  const c = v.customer;
  const n = c.name;
  const w = c.wait;
  if (c.showEmail) {
    return (
      <div className="box">
        <div style={{ fontWeight: 800 }}>Next action: Send email to {n}</div>
        <div className="muted">Asks {n} whether they want us to go ahead at {c.rateText}. No carrier is contacted and no price is offered until {n} confirms. You can edit the text.</div>
        <Field area rows={5} aria={`Email to ${n}`} value={c.emailText} onCommit={(t) => run((X) => A.setCustomerText(X, 'emailText', t))} />
        <div><button className="pri" onClick={() => run((X, ctx) => A.sendCustomerEmail(X, ctx))}>Send email to {n}</button></div>
      </div>
    );
  }
  if (c.showWait) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className={`box ${w.expired ? 'bad' : 'grey'}`}>
          <div style={{ fontWeight: 800 }} className={w.expired ? 'c-bad' : ''}>{w.title}</div>
          <div>{w.body}</div>
          <div className={`clock ${w.expired ? 'c-bad' : ''}`}>{w.clock}</div>
          <Bar pct={w.pct} label={w.clock} />
        </div>
        <div className="box grey" style={{ borderWidth: 1, borderColor: 'var(--line)' }}>
          <div style={{ fontWeight: 800 }}>If {n} is slow to reply</div>
          <div className="muted">You can act before the reply window ends or after it. You can edit the reminder.</div>
          <Field area rows={3} aria={`Reminder to ${n}`} value={c.reminderText} onCommit={(t) => run((X) => A.setCustomerText(X, 'reminderText', t))} />
          <div><button className="pri" onClick={() => run((X, ctx) => A.sendReminder(X, ctx))}>Send reminder to {n}</button></div>
          <div className="row" style={{ alignItems: 'flex-end', borderTop: '1px dashed var(--line)', paddingTop: 12 }}>
            <div style={{ width: 190 }}><Field label="Wait longer (hours)" type="number" value={c.extendHours} onCommit={(h) => run((X) => A.setExtendHours(X, h))} /></div>
            <button className="btn" onClick={() => run(A.extendWait)}>{c.extendLabel}</button>
            <button className="btn" onClick={() => run(A.startFollowUp)}>Follow up outside the portal</button>
          </div>
        </div>
        <Mock title={`MOCK CONTROLS: PRETEND ${n.toUpperCase()} REPLIED`}>
          <button className="btn" onClick={() => run(A.customerConfirms)}>{n} confirms: go ahead</button>
          <button className="btn" onClick={() => run(A.customerDeclines)}>{n} says no or withdraws the load</button>
          <button className="btn" onClick={() => run((X, ctx) => A.mockFastForwardCustomer(X, ctx))}>Fast-forward 30 min</button>
          <button className="btn" onClick={() => run(A.mockEndCustomerWindow)}>No reply: window ends</button>
        </Mock>
      </div>
    );
  }
  if (c.showFollowUp) {
    return (
      <div className="box bad">
        <div style={{ fontWeight: 800 }} className="c-bad">Following up with {n} outside the portal</div>
        <div style={{ fontSize: 14 }}>The portal does not place the call. The dispatcher phones or messages {n} separately, then records the result here. No carrier has been contacted and no price offered.</div>
        <Field area rows={3} label={`Note for the history (what ${n} said, who you spoke to)`} value={c.followUpNote} onCommit={(t) => run((X) => A.setCustomerText(X, 'followUpNote', t))} />
        <div className="cap">RECORD WHAT {n.toUpperCase()} SAID</div>
        <div className="row">
          <button className="pri" onClick={() => run((X, ctx) => A.recordFollowUp(X, 'yes', ctx))}>Yes: {n} confirmed, go ahead</button>
          <button className="btn" onClick={() => run((X, ctx) => A.recordFollowUp(X, 'no', ctx))}>No: {n} declined or withdrew the load</button>
          <button className="btn" onClick={() => run((X, ctx) => A.recordFollowUp(X, 'still', ctx))}>Still confirming: {n} will get back to us</button>
        </div>
      </div>
    );
  }
  if (c.showDeclined) {
    return (
      <div className="box bad">
        <div style={{ fontWeight: 800 }} className="c-bad">{n} did not confirm the load</div>
        <div style={{ fontSize: 14 }}>Exception: no carrier was contacted. The dispatcher follows up with {n}. Use Reset to replay this load.</div>
      </div>
    );
  }
  return null;
}
