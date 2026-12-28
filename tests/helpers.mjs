import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
export const readJson = async (n) => JSON.parse(await fs.readFile(path.join(dataDir, n + '.json'), 'utf8'));
export const loadAll = async () => ({
  rules: await readJson('rules'),
  templates: await readJson('templates'),
  loads: (await readJson('loads')).loads,
  sample: await readJson('create-load-sample'),
  recs: (await readJson('carrier-recommendations')).carriers,
});
