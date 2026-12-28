// A tiny stand-in for the real service. It serves the same JSON files over HTTP using the endpoints in
// src/dao/contracts.js, so you can try VITE_DATA_SOURCE=http before the real API exists.
//   npm run mock-api            (listens on http://localhost:8787)

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJsonDao } from '../src/dao/jsonAdapter.js';
import { DaoError } from '../src/dao/errors.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function startMockApi({ port = 8787, dataDir = path.join(here, '..', 'public', 'data') } = {}) {
  const dao = createJsonDao({ readJson: async (n) => JSON.parse(await fs.readFile(path.join(dataDir, n + '.json'), 'utf8')) });
  const send = (res, status, body) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s ? JSON.parse(s) : null)); });

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return send(res, 204);
    const url = new URL(req.url, 'http://x');
    const p = url.pathname.replace(/\/+$/, '');
    try {
      let m;
      if (req.method === 'GET' && p === '/rules') return send(res, 200, await dao.getRules());
      if (req.method === 'GET' && p === '/templates') return send(res, 200, await dao.getTemplates());
      if (req.method === 'GET' && p === '/health') return send(res, 200, await dao.getHealth());
      if (req.method === 'GET' && p === '/create-load-sample') return send(res, 200, await dao.getCreateLoadSample());
      if (req.method === 'GET' && p === '/loads') return send(res, 200, { loads: await dao.listLoads() });
      if (req.method === 'POST' && p === '/loads') return send(res, 201, await dao.createLoad(await readBody(req)));
      if ((m = p.match(/^\/loads\/([^/]+)$/))) {
        if (req.method === 'GET') return send(res, 200, await dao.getLoad(decodeURIComponent(m[1])));
        if (req.method === 'PUT') return send(res, 200, await dao.saveLoad(await readBody(req)));
        if (req.method === 'DELETE') { await dao.deleteLoad(decodeURIComponent(m[1])); return send(res, 204); }
      }
      if (req.method === 'POST' && (m = p.match(/^\/loads\/([^/]+)\/reset$/))) return send(res, 200, await dao.resetLoad(decodeURIComponent(m[1])));
      return send(res, 404, { message: 'Not found' });
    } catch (e) {
      if (e instanceof DaoError) return send(res, e.status || 500, { message: e.message, ...(e.details || {}) });
      return send(res, 500, { message: String(e.message || e) });
    }
  });
  return new Promise((ok) => server.listen(port, () => ok(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787);
  startMockApi({ port }).then(() => console.log(`Mock API on http://localhost:${port}`));
}
