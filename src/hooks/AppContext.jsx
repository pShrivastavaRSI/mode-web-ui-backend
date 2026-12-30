// The one place React talks to the DAO. Components call `act(loadId, fn)` or read `loads`, never the network.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createDao } from '../dao/index.js';
import { clone } from '../domain/loads.js';
import { expireCarrierIfDue } from '../domain/actions.js';
import { useNow } from './useNow.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children, dao: injected }) {
  const dao = useMemo(() => injected || createDao(), [injected]);
  const [boot, setBoot] = useState({ status: 'loading', error: '' });
  const [data, setData] = useState({ rules: null, templates: null, sample: null });
  const [loads, setLoads] = useState([]);
  const [saveError, setSaveError] = useState('');
  const latest = useRef([]);
  const pendingByLoad = useRef(new Map());
  const now = useNow(1000);
  const nowRef = useRef(now);
  nowRef.current = now;

  const commit = useCallback((list) => { latest.current = list; setLoads(list); }, []);
  const queueForLoad = useCallback((id, work) => {
    const prev = pendingByLoad.current.get(id) || Promise.resolve();
    const next = prev.catch(() => {}).then(work);
    pendingByLoad.current.set(id, next);
    next.finally(() => {
      if (pendingByLoad.current.get(id) === next) pendingByLoad.current.delete(id);
    });
    return next;
  }, []);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [rules, templates, sample, list] = await Promise.all([dao.getRules(), dao.getTemplates(), dao.getCreateLoadSample(), dao.listLoads()]);
        if (dead) return;
        setData({ rules, templates, sample });
        commit(list);
        setBoot({ status: 'ready', error: '' });
      } catch (e) {
        if (!dead) setBoot({ status: 'error', error: e.message || String(e) });
      }
    })();
    return () => { dead = true; };
  }, [dao, commit]);

  const ctx = useCallback(() => ({ rules: data.rules, now: nowRef.current }), [data.rules]);

  /** Apply a domain action to one load, show the result at once, then save it through the DAO. */
  const act = useCallback((id, fn) => {
    const cur = latest.current.find((l) => l.id === id);
    if (!cur) return;
    const next = clone(cur);
    fn(next, ctx());
    commit(latest.current.map((l) => (l.id === id ? next : l)));
    queueForLoad(id, () => dao.saveLoad(next)).then(() => setSaveError(''), (e) => setSaveError(`Could not save load ${id}: ${e.message}`));
  }, [dao, ctx, commit, queueForLoad]);

  const resetLoad = useCallback(async (id) => {
    const fresh = await queueForLoad(id, () => dao.resetLoad(id));
    commit(latest.current.map((l) => (l.id === id ? fresh : l)));
    setSaveError('');
  }, [commit, queueForLoad]);

  const deleteLoad = useCallback(async (id) => {
    await queueForLoad(id, () => dao.deleteLoad(id));
    commit(latest.current.filter((l) => l.id !== id));
    setSaveError('');
  }, [commit, dao, queueForLoad]);

  const createLoad = useCallback(async (request) => {
    const made = await dao.createLoad(request);
    commit([made, ...latest.current]);
    return made;
  }, [dao, commit]);

  // Freeze timers: when a carrier's freeze period ends, the next carrier opens.
  useEffect(() => {
    if (boot.status !== 'ready') return;
    for (const l of latest.current) {
      if (!l.carriers.some((c) => c.status === 'out')) continue;
      const probe = clone(l);
      if (expireCarrierIfDue(probe, { rules: data.rules, now })) {
        commit(latest.current.map((x) => (x.id === l.id ? probe : x)));
        dao.saveLoad(probe).catch((e) => setSaveError(`Could not save load ${l.id}: ${e.message}`));
      }
    }
  }, [now, boot.status, data.rules, dao, commit]);

  const value = { dao, boot, ...data, loads, now, act, resetLoad, deleteLoad, createLoad, saveError, getHealth: () => dao.getHealth() };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
