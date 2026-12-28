import test from 'node:test';
import assert from 'node:assert/strict';
import { createJsonDao } from '../src/dao/jsonAdapter.js';
import { createHttpDao } from '../src/dao/httpAdapter.js';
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
