import test from 'node:test';
import assert from 'node:assert/strict';
import { createJsonDao } from '../src/dao/jsonAdapter.js';
import { createHttpDao } from '../src/dao/httpAdapter.js';
import { createDao } from '../src/dao/index.js';
import { DaoError } from '../src/dao/errors.js';
import { startMockApi } from '../scripts/mock-api.mjs';
import * as A from '../src/domain/actions.js';
import { readJson } from './helpers.mjs';

// The same checks run against both adapters: that is what "swap in the real API" means.
async function contract(dao) {
  const rules = await dao.getRules();
  assert.equal(rules.customers['62080'].name, 'Haleon');
  assert.ok((await dao.getTemplates()).carrierOffer.Email);
  assert.equal((await dao.getHealth()).loadHealth.loads, 320);
  const sample = await dao.getCreateLoadSample();
  assert.equal(sample.customer_id, 62080);
  assert.equal(sample.delivery_time, '2026-08-22T18:00:00Z');

  const loads = await dao.listLoads();
  assert.deepEqual(loads.map((l) => l.id), ['7731402', '7731455', '7731480']);

  // change a load and save it
  const L = await dao.getLoad('7731402');
  A.approveGate(L, 0);
  await dao.saveLoad(L);
  assert.deepEqual((await dao.getLoad('7731402')).approvals, [true, false, false]);
  assert.deepEqual((await dao.resetLoad('7731402')).approvals, [false, false, false]);

  // create
  const created = await dao.createLoad({ input: sample, rateType: 'Contract' });
  assert.equal(created.lane, 'Plymouth MN → Vonore TN');
  assert.equal(created.delivery, 'Sat 22 Aug 18:00 UTC');
  assert.equal(created.carriers.length, 3);
  assert.equal((await dao.listLoads()).length, 4);
  A.approveGate(created, 0);
  await dao.saveLoad(created);
  assert.equal((await dao.resetLoad(created.id)).approvals[0], false);
  await dao.deleteLoad(created.id);
  assert.equal((await dao.listLoads()).length, 3);
  await assert.rejects(() => dao.getLoad(created.id), (e) => e instanceof DaoError && e.status === 404);

  // errors come back as DaoError
  await assert.rejects(() => dao.createLoad({ input: { ...sample, customer_id: 1 }, rateType: 'Contract' }), (e) => e instanceof DaoError && e.status === 422 && Array.isArray(e.details.checks));
  await assert.rejects(() => dao.getLoad('nope'), (e) => e instanceof DaoError && e.status === 404);
}

test('JSON adapter satisfies the DAO contract', async () => {
  await contract(createJsonDao({ readJson }));
});

test('HTTP adapter satisfies the same contract (against the mock API)', async () => {
  const server = await startMockApi({ port: 0 });
  try {
    await contract(createHttpDao({ baseUrl: `http://localhost:${server.address().port}` }));
  } finally {
    server.close();
  }
});

test('HTTP adapter reports an unreachable service as a DaoError', async () => {
  const dao = createHttpDao({ baseUrl: 'http://localhost:1' });
  await assert.rejects(() => dao.getRules(), (e) => e instanceof DaoError && e.status === 0);
});

test('HTTP adapter sends auth headers when given', async () => {
  let seen;
  const dao = createHttpDao({ baseUrl: 'http://x', getHeaders: () => ({ Authorization: 'Bearer abc' }), fetchImpl: async (url, init) => { seen = init.headers; return { ok: true, status: 200, text: async () => '{"loads":[]}' }; } });
  await dao.listLoads();
  assert.equal(seen.Authorization, 'Bearer abc');
});

test('Hybrid mode reads loads from /loads with the configured limit', async () => {
  const seen = [];
  const loads = [{ id: '16802749', lane: 'Florence NJ → York PA', carriers: [], customerConfirm: { status: 'not_sent' }, approvals: [false, false, false] }];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(url);
    if (url === 'http://api.example/loads?limit=100') return { ok: true, status: 200, json: async () => ({ loads }) };
    throw new Error(`unexpected fetch: ${url}`);
  };
  try {
    const dao = createDao({ dataSource: 'hybrid', apiBaseUrl: 'http://api.example', apiLoadsLimit: 100, simulatedLatencyMs: 0, baseUrl: '/' });
    assert.deepEqual(await dao.listLoads(), loads);
    assert.deepEqual(seen, ['http://api.example/loads?limit=100']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Hybrid mode keeps rules and templates on static JSON files', async () => {
  const seen = [];
  const rules = await readJson('rules');
  const templates = await readJson('templates');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(url);
    if (url === '/data/rules.json') return { ok: true, status: 200, json: async () => rules };
    if (url === '/data/templates.json') return { ok: true, status: 200, json: async () => templates };
    throw new Error(`unexpected fetch: ${url}`);
  };
  try {
    const dao = createDao({ dataSource: 'hybrid', apiBaseUrl: '', apiLoadsLimit: 100, simulatedLatencyMs: 0, baseUrl: '/' });
    assert.equal((await dao.getRules()).customers['62080'].name, 'Haleon');
    assert.ok((await dao.getTemplates()).carrierOffer.Email);
    assert.deepEqual(seen, ['/data/rules.json', '/data/templates.json']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Hybrid mode createLoad requests lane-specific carrier recommendations and saveLoad stays local', async () => {
  const seen = [];
  const rules = await readJson('rules');
  const templates = await readJson('templates');
  const sample = await readJson('create-load-sample');
  const loads = await readJson('loads');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(url);
    if (url === '/data/rules.json') return { ok: true, status: 200, json: async () => rules };
    if (url === '/data/templates.json') return { ok: true, status: 200, json: async () => templates };
    if (url === 'http://api.example/loads?limit=100') return { ok: true, status: 200, json: async () => ({ loads: loads.loads }) };
    if (url === 'http://api.example/create-load-sample') return { ok: true, status: 200, json: async () => sample };
    if (url === 'http://api.example/carrier-recommendations?src=PLYMOUTH%7CMN&dest=VONORE%7CTN&customer_id=62080') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          carriers: [
            { name: 'Blue Ridge Freight', channel: 'Email', contact: 'Dispatch', counterFactor: null, note: 'No counter yet' },
          ],
        }),
      };
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  try {
    const dao = createDao({ dataSource: 'hybrid', apiBaseUrl: 'http://api.example', apiLoadsLimit: 100, simulatedLatencyMs: 0, baseUrl: '/' });
    const created = await dao.createLoad({ input: sample, rateType: 'Contract' });
    assert.equal(created.carriers.length, 1);
    assert.equal(created.carriers[0].counterBase, 0);
    const beforeSave = seen.length;
    created.approvals[0] = true;
    await dao.saveLoad(created);
    assert.equal(seen.length, beforeSave);
    assert.ok(seen.includes('http://api.example/carrier-recommendations?src=PLYMOUTH%7CMN&dest=VONORE%7CTN&customer_id=62080'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('JSON adapter can restore locally saved loads from storage', async () => {
  const bag = new Map();
  const storage = {
    getItem: (key) => (bag.has(key) ? bag.get(key) : null),
    setItem: (key, value) => { bag.set(key, value); },
    removeItem: (key) => { bag.delete(key); },
  };
  const sample = await readJson('create-load-sample');

  const first = createJsonDao({
    readJson,
    storage,
    storageKey: 'dao-test',
    readRecommendations: async () => ({
      carriers: [{ name: 'Blue Ridge Freight', channel: 'Email', contact: 'Dispatch', counterFactor: null, note: 'No counter yet' }],
    }),
  });
  const created = await first.createLoad({ input: sample, rateType: 'Contract' });
  A.approveGate(created, 0);
  await first.saveLoad(created);

  const second = createJsonDao({ readJson, storage, storageKey: 'dao-test' });
  const loads = await second.listLoads();
  assert.equal(loads[0].id, created.id);
  assert.deepEqual((await second.getLoad(created.id)).approvals, [true, false, false]);
});
