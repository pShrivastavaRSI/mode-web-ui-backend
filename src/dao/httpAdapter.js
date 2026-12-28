// DAO that talks to a REST service. Same methods as the JSON adapter, so no screen has to change.
// Endpoints and shapes are described in contracts.js (ENDPOINTS).

import { DaoError } from './errors.js';
import { ENDPOINTS } from './contracts.js';

/**
 * @param {{ baseUrl: string, getHeaders?: () => Record<string,string> | Promise<Record<string,string>>, fetchImpl?: typeof fetch }} opts
 *   getHeaders: add your auth here, e.g. () => ({ Authorization: 'Bearer ' + token })
 * @returns {import('./contracts.js').LoadDao}
 */
export function createHttpDao({ baseUrl, getHeaders = () => ({}), fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const base = baseUrl.replace(/\/+$/, '');

  async function call(endpoint, { id, body } = {}) {
    const path = endpoint.path.replace('{id}', encodeURIComponent(id ?? ''));
    let res;
    try {
      res = await doFetch(base + path, {
        method: endpoint.method,
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await getHeaders()) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new DaoError(`Could not reach the service: ${e.message}`, 0);
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw new DaoError((data && data.message) || `${endpoint.method} ${path} failed (${res.status})`, res.status, data);
    return data;
  }

  return {
    getRules: () => call(ENDPOINTS.rules),
    getTemplates: () => call(ENDPOINTS.templates),
    getHealth: () => call(ENDPOINTS.health),
    getCreateLoadSample: () => call(ENDPOINTS.createLoadSample),
    listLoads: async () => (await call(ENDPOINTS.listLoads)).loads,
    getLoad: (id) => call(ENDPOINTS.getLoad, { id }),
    createLoad: ({ input, rateType }) => call(ENDPOINTS.createLoad, { body: { input, rateType } }),
    saveLoad: (load) => call(ENDPOINTS.saveLoad, { id: load.id, body: load }),
    resetLoad: (id) => call(ENDPOINTS.resetLoad, { id }),
    deleteLoad: (id) => call(ENDPOINTS.deleteLoad, { id }),
  };
}
