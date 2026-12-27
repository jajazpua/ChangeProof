// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { makeLocalSearch } from './local-policy.mjs';
import { chapters, releases, withServer } from './local-session.mjs';

const [query, version = '0.2.4', ...rest] = process.argv.slice(2);
assert.ok(query?.trim() && Object.hasOwn(releases, version) && !rest.length,
  'Use npm run search:local -- "your question" [0.2.4|0.2.6]');
const localSearch = makeLocalSearch(chapters);
const result = await withServer(version, async search => ({
  version, query, ...await localSearch(query, search)
}));
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
