// The only place that reads environment settings. Copy .env.example to .env.local to change them.
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

export const config = {
  /** 'json' = read /public/data files. 'http' = call the REST service at apiBaseUrl. */
  dataSource: env.VITE_DATA_SOURCE || 'json',
  apiBaseUrl: env.VITE_API_BASE_URL || 'http://localhost:8787',
  /** Pretend the network is slow (JSON mode only). Handy for checking loading states. */
  simulatedLatencyMs: Number(env.VITE_SIMULATED_LATENCY_MS || 0),
  baseUrl: env.BASE_URL || '/',
};
