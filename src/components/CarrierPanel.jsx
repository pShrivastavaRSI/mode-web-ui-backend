import * as A from '../domain/actions.js';
import { Pill, Field, Bar, Mock } from './ui.jsx';

/** Gate 3, second half: offer the load to one carrier at a time. */
export default function CarrierPanel({ L, v, run, onGate }) {
  const k = v.carrier;
  if (!k.showLadder) return null;
  const name = k.name;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="note">{k.ladderNote}</div>
      <div>
        <div className="cap">RECOMMENDED CARRIER ORDER (AGENT'S SUGGESTION)</div>
        <div className="carrier-list">
          {k.ladder.map((c) => (
            <div className="carrier-row" key={c.name}>
              <div className="carrier-main">
                <div className="carrier-title">
                  <b>{c.n}. {c.name}</b>
                  <span className="carrier-meta">{c.channel} to {c.contact}</span>
                </div>
                <div className="carrier-note">{c.note}</div>
              </div>
              <div className="carrier-actions">
                <Pill tone={c.tone}>{c.label}</Pill>
                {c.canMove && (<>
                  <button className="btn carrier-move-btn" aria-label={`Move ${c.name} up`} disabled={c.upOff} onClick={() => run((X) => A.moveCarrier(X, c.index, -1))}>↑</button>
                  <button className="btn carrier-move-btn" aria-label={`Move ${c.name} down`} disabled={c.downOff} onClick={() => run((X) => A.moveCarrier(X, c.index, 1))}>↓</button>
                </>)}
              </div>
            </div>
          ))}
        </div>
        <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>Reasons are sample text. Use the arrows to change the order. Carriers already contacted stay where they are.</div>
      </div>

      {k.isDraft && (
        <div className="box">
          <div style={{ fontWeight: 800 }}>{k.draft.title}</div>
          <div className="muted">You can edit the message before sending.</div>
          <Field area rows={4} aria="Message to the carrier" value={k.draft.text} onCommit={(t) => run((X) => A.setOfferText(X, t))} />
          <div style={{ maxWidth: 220 }}><Field label="Offer price ($)" type="number" value={k.draft.price} onCommit={(p) => run((X) => A.setOfferPrice(X, p))} /></div>
          <div className={`muted ${k.draft.warnTone === 'bad' ? 'c-bad' : ''}`}>{k.draft.warn}</div>
          <div><button className="pri" onClick={() => run((X, ctx) => A.sendOffer(X, ctx))}>{k.draft.button}</button></div>
        </div>
      )}

      {k.isOut && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="box grey">
            <div style={{ fontWeight: 800 }}>Waiting for {name}</div>
            <div>Offer out at {k.out.priceText}. Nobody else is contacted while this offer is open.</div>
            <div className="clock">{k.out.clock}</div>
            <Bar pct={k.out.pct} label={k.out.clock} />
            <div style={{ maxWidth: 220 }}><Field label="Freeze period (hours)" type="number" value={L.freezeHours} onCommit={(h) => run((X) => A.setFreezeHours(X, h))} /></div>
            <div className="row" style={{ alignItems: 'flex-end', borderTop: '1px dashed var(--line)', paddingTop: 12 }}>
              <div style={{ width: 260 }}><Field label={`Revised offer to ${name} ($)`} type="number" value={k.out.revised.value} onCommit={(p) => run((X) => A.setRevisedPrice(X, p))} /></div>
              <button className="btn" onClick={() => run((X, ctx) => A.reviseOffer(X, ctx))}>Draft revised offer at {k.out.revised.text}</button>
            </div>
            <div className={`muted ${k.out.revised.tone === 'bad' ? 'c-bad' : ''}`}>{k.out.revised.note}</div>
          </div>
          <Mock title="MOCK CONTROLS: PRETEND THE CARRIER REPLIED">
            <button className="btn" onClick={() => run((X, c) => A.carrierReplies(X, 'accept', c))}>Accepts</button>
            <button className="btn" onClick={() => run((X, c) => A.carrierReplies(X, 'decline', c))}>Declines</button>
            <button className="btn" onClick={() => run((X, c) => A.carrierReplies(X, 'counter', c))}>Counters {k.out.counterText}</button>
            <button className="btn" onClick={() => run((X, c) => A.mockFastForwardCarrier(X, c))}>Fast-forward 30 min</button>
            <button className="btn" onClick={() => run((X, c) => A.carrierReplies(X, 'silent', c))}>No reply: freeze ends</button>
          </Mock>
        </div>
      )}

      {(k.isCounterOk || k.isCounterHigh) && <CounterBox L={L} v={v} run={run} onGate={onGate} />}

      {k.isExhausted && (
        <div className="box bad">
          <div style={{ fontWeight: 800 }} className="c-bad">Every carrier on the list has been tried</div>
          <div style={{ fontSize: 14 }}>Exception: the dispatcher decides whether to widen the list, call regulars or hand the load off.</div>
          {k.tnx.idle && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="muted">TNX is a load board. Posting shows the load to a much wider group of carriers. The flow for this load ends here and the carrier stays unassigned. Phase 1 shows the post as a draft only.</div>
              <div><button className="pri" onClick={() => run(A.postToTnx)}>Post load to TNX</button></div>
            </div>
          )}
        </div>
      )}
      {k.tnx.posted && (
        <div className="box" style={{ background: '#fff' }}>
          <div style={{ fontWeight: 800 }} className="c-info">Posted to TNX</div><div style={{ fontSize: 14 }}>{k.tnx.text}</div>
        </div>
      )}

      {k.done && k.result && (
        <div style={{ background: '#e3f0f7', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontWeight: 800 }} className="c-info">Covered by {k.result.name} at {k.result.price}</div>
          <div style={{ fontSize: 14 }}>Margin {k.result.margin} on a customer rate of {k.result.rate}. Booking and driver details come next (outside this prototype). Use Reset to replay this load.</div>
        </div>
      )}
    </div>
  );
}

function CounterBox({ L, v, run, onGate }) {
  const k = v.carrier, c = k.counter, name = k.name, ok = k.isCounterOk;
  const ours = (
    <>
      <div className="row" style={{ alignItems: 'flex-end', ...(ok ? { borderTop: '1px dashed var(--line)', paddingTop: 12 } : {}) }}>
        <div style={{ width: 250 }}><Field label={ok ? "Or MODE Global's counter offer ($)" : "MODE Global's counter offer ($)"} type="number" value={c.ours.value} onCommit={(p) => run((X) => A.setOurCounter(X, p))} /></div>
        <button className="btn" onClick={() => run(A.counterBack)}>Draft counter at {c.ours.text}</button>
      </div>
      <div className={`muted ${c.ours.tone === 'bad' ? 'c-bad' : ''}`}>{c.ours.note}</div>
    </>
  );
  if (ok) {
    return (
      <div className="box">
        <div style={{ fontWeight: 800 }}>{name} countered at {c.cvText}, within the walk-away price {c.waText}</div>
        <Field area rows={4} aria="Message accepting the counter" value={c.replyText} onCommit={(t) => run((X) => A.setReplyText(X, t))} />
        <div><button className="pri" onClick={() => run(A.acceptCounter)}>Accept at {c.cvText}</button></div>
        {ours}
      </div>
    );
  }
  return (
    <div className="box bad">
      <div style={{ fontWeight: 800 }} className="c-bad">{name} countered at {c.cvText}, above the walk-away price {c.waText}</div>
      <div style={{ fontSize: 14 }}>The dispatcher decides. Choose one:</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
        {ours}
        <button className="btn" disabled={c.spot.off} onClick={() => { run((X, ctx) => A.askForSpot(X, ctx)); onGate(1); }}>Ask {L.customer.name} for a spot rate of about {c.spot.text}</button>
        <button className="btn" onClick={() => run(A.skipCarrier)}>Skip {name} and offer to the next carrier</button>
      </div>
      <div className="muted" style={{ fontSize: 13 }}>{c.spot.note}</div>
    </div>
  );
}
