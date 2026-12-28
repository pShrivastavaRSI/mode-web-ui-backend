import { config } from '../config.js';
import { createJsonDao } from './jsonAdapter.js';
import { createHttpDao } from './httpAdapter.js';
import { DaoError } from './errors.js';

/** Pick the adapter from config. This is the one switch between "JSON files" and "real API". */
export function createDao(cfg = config) {
  if (cfg.dataSource === 'http') {
    return createHttpDao({
      baseUrl: cfg.apiBaseUrl,
      // Add authentication here when the service needs it, e.g. getHeaders: () => ({ Authorization: 'Bearer ' + token })
    });
  }
  const dataBase = cfg.baseUrl.replace(/\/?$/, '/') + 'data/';
  return createJsonDao({
    latencyMs: cfg.simulatedLatencyMs,
    readJson: async (name) => {
      const res = await fetch(`${dataBase}${name}.json`);
      if (!res.ok) throw new DaoError(`Could not read ${name}.json (${res.status})`, res.status);
      return res.json();
    },
  });
}

export { DaoError };
