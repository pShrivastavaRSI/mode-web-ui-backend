import { config } from '../config.js';
import { createJsonDao } from './jsonAdapter.js';
import { createHttpDao } from './httpAdapter.js';
import { DaoError } from './errors.js';

async function getJson(baseUrl, path, params) {
  const base = (baseUrl ?? '').replace(/\/+$/, '');
  const query = new URLSearchParams(
    Object.entries(params || {}).filter(([, value]) => value !== '' && value !== null && value !== undefined),
  ).toString();
  const url = `${base}${path}${query ? `?${query}` : ''}`;
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (e) {
    throw new DaoError(`Could not reach the API: ${e.message}`, 0);
  }
  if (!res.ok) throw new DaoError(`GET ${path} failed (${res.status})`, res.status);
  return res.json();
}

/** Pick the adapter from config. This is the one switch between "JSON files" and "real API". */
export function createDao(cfg = config) {
  const browserStorage = typeof window !== 'undefined' ? window.localStorage : undefined;
  if (cfg.dataSource === 'http') {
    return createHttpDao({
      baseUrl: cfg.apiBaseUrl,
      // Add authentication here when the service needs it, e.g. getHeaders: () => ({ Authorization: 'Bearer ' + token })
    });
  }
  const dataBase = cfg.baseUrl.replace(/\/?$/, '/') + 'data/';
  const readStaticJson = async (name) => {
    const res = await fetch(`${dataBase}${name}.json`);
    if (!res.ok) throw new DaoError(`Could not read ${name}.json (${res.status})`, res.status);
    return res.json();
  };
  if (cfg.dataSource === 'hybrid') {
    return createJsonDao({
      latencyMs: cfg.simulatedLatencyMs,
      readJson: async (name) => {
        if (name === 'loads') {
          const body = await getJson(cfg.apiBaseUrl, '/loads', { limit: cfg.apiLoadsLimit });
          return { nextLoadId: 90000001, loads: body.loads ?? [] };
        }
        if (name === 'create-load-sample') return getJson(cfg.apiBaseUrl, '/create-load-sample');
        if (name === 'carrier-recommendations') return getJson(cfg.apiBaseUrl, '/carrier-recommendations');
        if (name === 'health') return getJson(cfg.apiBaseUrl, '/health');
        return readStaticJson(name);
      },
      readRecommendations: (input) =>
        getJson(cfg.apiBaseUrl, '/carrier-recommendations', {
          src: input?.src,
          dest: input?.dest,
          customer_id: input?.customer_id,
        }),
      storage: browserStorage,
      storageKey: 'mode-load-journey:hybrid-loads:v1',
    });
  }
  return createJsonDao({
    latencyMs: cfg.simulatedLatencyMs,
    readJson: readStaticJson,
  });
}

export { DaoError };
