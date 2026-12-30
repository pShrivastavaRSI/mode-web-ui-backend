// DAO that reads the JSON files in /public/data. Changes are kept in memory only (a page refresh starts over).
// It also acts as a tiny "fake service": it validates and builds new loads with the same domain code a server would use.

import { validateLoadInput, buildLoadFromInput } from '../domain/loadInput.js';
import { clone } from '../domain/loads.js';
import { DaoError } from './errors.js';

/**
 * @param {{ readJson: (name: string) => Promise<any>, latencyMs?: number, readRecommendations?: (input: any) => Promise<any>, storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, storageKey?: string }} opts
 *   readJson('rules') returns the parsed contents of rules.json, and so on.
 * @returns {import('./contracts.js').LoadDao}
 */
export function createJsonDao({ readJson, latencyMs = 0, readRecommendations, storage, storageKey = '' }) {
  const cache = {};
  const read = async (name) => {
    if (!(name in cache)) cache[name] = await readJson(name);
    return clone(cache[name]);
  };
  const pause = () => (latencyMs ? new Promise((r) => setTimeout(r, latencyMs)) : Promise.resolve());
  const loadSnapshot = () => {
    if (!storage || !storageKey) return null;
    try {
      const raw = storage.getItem(storageKey);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return {
        loads: new Map((data.loads || []).map((l) => [String(l.id), l])),
        originals: new Map((data.originals || []).map((l) => [String(l.id), l])),
        nextId: Number(data.nextId || 1),
      };
    } catch {
      return null;
    }
  };
  const saveSnapshot = (s) => {
    if (!storage || !storageKey) return;
    try {
      storage.setItem(storageKey, JSON.stringify({
        nextId: s.nextId,
        loads: [...s.loads.values()],
        originals: [...s.originals.values()],
      }));
    } catch {
      // Ignore storage quota or privacy-mode failures and keep the app usable.
    }
  };

  let store = null;
  const ensureStore = async () => {
    if (store) return store;
    const seed = await read('loads');
    const persisted = loadSnapshot();
    let loads = new Map(seed.loads.map((l) => [String(l.id), l]));
    let originals = new Map(seed.loads.map((l) => [String(l.id), clone(l)]));
    if (persisted) {
      const extraLoads = [...persisted.loads.entries()].filter(([id]) => !loads.has(id));
      const extraOriginals = [...persisted.originals.entries()].filter(([id]) => !originals.has(id));
      if (extraLoads.length) loads = new Map([...extraLoads, ...loads.entries()]);
      if (extraOriginals.length) originals = new Map([...extraOriginals, ...originals.entries()]);
      for (const [id, load] of persisted.loads) loads.set(id, load);
      for (const [id, original] of persisted.originals) originals.set(id, original);
    }
    store = {
      loads,
      originals,
      nextId: Math.max(seed.nextLoadId, persisted?.nextId || 1),
    };
    saveSnapshot(store);
    return store;
  };
  const need = (s, id) => {
    const l = s.loads.get(String(id));
    if (!l) throw new DaoError(`Load ${id} not found`, 404);
    return l;
  };

  return {
    async getRules() { await pause(); return read('rules'); },
    async getTemplates() { await pause(); return read('templates'); },
    async getHealth() { await pause(); return read('health'); },
    async getCreateLoadSample() { await pause(); return read('create-load-sample'); },

    async listLoads() {
      await pause();
      const s = await ensureStore();
      return clone([...s.loads.values()]);
    },
    async getLoad(id) {
      await pause();
      return clone(need(await ensureStore(), id));
    },
    async createLoad({ input, rateType }) {
      await pause();
      const s = await ensureStore();
      const rules = await read('rules');
      const checks = validateLoadInput(input, rules);
      if (!checks.canCreate) throw new DaoError('The load input did not pass the checks', 422, { checks: checks.rows });
      const recs = ((readRecommendations ? await readRecommendations(input) : await read('carrier-recommendations')).carriers) || [];
      const id = String(s.nextId++);
      const load = buildLoadFromInput(input, { id, rateType, rules, recommendations: recs });
      s.loads = new Map([[id, load], ...s.loads.entries()]);
      s.originals = new Map([[id, clone(load)], ...s.originals.entries()]);
      saveSnapshot(s);
      return clone(load);
    },
    async saveLoad(load) {
      await pause();
      const s = await ensureStore();
      need(s, load.id);
      s.loads.set(load.id, clone(load));
      saveSnapshot(s);
      return clone(load);
    },
    async resetLoad(id) {
      await pause();
      const s = await ensureStore();
      need(s, id);
      s.loads.set(String(id), clone(s.originals.get(String(id))));
      saveSnapshot(s);
      return clone(s.loads.get(String(id)));
    },
    async deleteLoad(id) {
      await pause();
      const s = await ensureStore();
      need(s, id);
      s.loads.delete(String(id));
      s.originals.delete(String(id));
      saveSnapshot(s);
    },
  };
}
