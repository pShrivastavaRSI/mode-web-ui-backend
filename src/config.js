// The only place that reads environment settings. Copy .env.example to .env.local to change them.
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

export const config = {
  /** 'json' = static files, 'hybrid' = live reads + local in-memory saves, 'http' = full REST service. */
  dataSource: env.VITE_DATA_SOURCE || 'json',
  apiBaseUrl: env.VITE_API_BASE_URL ?? 'http://localhost:8787',
  apiLoadsLimit: Number(env.VITE_API_LOADS_LIMIT || 100),
  /** Pretend the network is slow (JSON mode only). Handy for checking loading states. */
  simulatedLatencyMs: Number(env.VITE_SIMULATED_LATENCY_MS || 0),
  baseUrl: env.BASE_URL || '/',
};
