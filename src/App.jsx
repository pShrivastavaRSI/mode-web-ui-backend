import { useState } from 'react';
import { useApp } from './hooks/AppContext.jsx';
import LoadsStatus from './components/LoadsStatus.jsx';
import Journey from './components/Journey.jsx';
import Health from './components/Health.jsx';
import CreateLoadModal from './components/CreateLoadModal.jsx';
import { Pill } from './components/ui.jsx';

export default function App() {
  const { boot, loads, saveError, deleteLoad } = useApp();
  const [view, setView] = useState('loads');
  const [tab, setTab] = useState('status');
  const [sel, setSel] = useState('');
  const [gate, setGate] = useState(0);
  const [modal, setModal] = useState(false);

  if (boot.status === 'loading') return <div className="page muted">Loading…</div>;
  if (boot.status === 'error') return <div className="page"><div className="err">Could not load the data: {boot.error}</div><div className="muted">Check VITE_DATA_SOURCE and VITE_API_BASE_URL in .env.local.</div></div>;
  const selectedId = sel || loads[0]?.id || '';
  const open = (id) => { setSel(id); setGate(0); setTab('live'); };
  const startOver = async (id) => {
    await deleteLoad(id);
    setSel('');
    setGate(0);
    setView('loads');
    setTab('status');
    setModal(true);
  };

  return (
    <div className="app">
      <header className="hdr">
        <div className="hdr-brand">
          <div className="brand-mark">MODE</div>
          <div className="brand-copy">
            <div className="brand-title">Agentic Freight</div>
            <div className="sub">Changing an earlier approval reopens the later ones.</div>
          </div>
        </div>
        <div className="hdr-tools">
          <div className="switch" role="group" aria-label="Switch view">
            <button className={`vw ${view === 'loads' ? 'on' : ''}`} aria-pressed={view === 'loads'} onClick={() => setView('loads')}>Loads</button>
            <button className={`vw ${view === 'health' ? 'on' : ''}`} aria-pressed={view === 'health'} onClick={() => setView('health')}>Health</button>
          </div>
          <div className="hdr-meta">
            <span>Phase 1</span>
            <span className="hdr-meta-divider" />
            <span>Sample data</span>
          </div>
        </div>
        <button className="newbtn newbtn-top" onClick={() => setModal(true)}>+ Create load</button>
      </header>
      {saveError && <div className="err" style={{ margin: '8px 24px 0' }}>{saveError}</div>}

      {view === 'loads' && (
        <>
          <div className="tabs" role="tablist" aria-label="Loads views">
            <button role="tab" className={`tab ${tab === 'status' ? 'on' : ''}`} aria-selected={tab === 'status'} onClick={() => setTab('status')}>Loads Status <Pill tone="info">{loads.length}</Pill></button>
            <button role="tab" className={`tab ${tab === 'live' ? 'on' : ''}`} aria-selected={tab === 'live'} onClick={() => setTab('live')}><span className="livedot" />In-progress load <span className="pill t-ink">{selectedId}</span></button>
          </div>
          {tab === 'status' ? <LoadsStatus selectedId={selectedId} onOpen={open} /> : <Journey selectedId={selectedId} gate={gate} onSelect={setSel} onGate={setGate} onStartOver={startOver} />}
        </>
      )}
      {view === 'health' && <Health />}
      {modal && <CreateLoadModal onClose={() => setModal(false)} onCreated={(l) => { setModal(false); setView('loads'); open(l.id); }} />}
    </div>
  );
}
