// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { replay } from './replay.mjs';

const source = readFileSync(new URL('./cases.json', import.meta.url), 'utf8');
const fixture = () => JSON.parse(source);
const sample = (doc, id) => doc.cases.find(c => c.id === id);
const keys = doc => Object.fromEntries(replay(doc).map(({ id, key }) => [id, key]));

test('one tool can exhibit three different outcomes; preserve the wire data', () => {
  const doc = fixture();
  assert.deepEqual(keys(doc), {
    'legacy-zone': 'cptoolgone',
    'quote-country': 'cprequired',
    'zpl-label': 'cpenum',
    'tracking-code': 'cptype',
    'pending-eta': 'cpresult',
    'pdf-label': 'cpstable',
    'svg-label': 'cpinvalid'
  });
  assert.deepEqual(doc, fixture());
});

test('restoring the old inputs and returning a string fixes all five witnesses', () => {
  const doc = fixture();
  doc.after = structuredClone(doc.before);
  const eta = sample(doc, 'pending-eta');
  eta.afterResult = structuredClone(eta.beforeResult);
  const found = replay(doc);
  assert.equal(found.filter(x => x.key === 'cpstable').length, 6);
  assert.equal(keys(doc)['svg-label'], 'cpinvalid');
});

test('a missing tool cannot turn an invalid baseline request into a regression', () => {
  const doc = fixture();
  doc.after.tools = doc.after.tools.filter(t => t.name !== 'label');
  const results = keys(doc);
  assert.equal(results['pdf-label'], 'cptoolgone');
  assert.equal(results['svg-label'], 'cpinvalid');
});

test('a widened output schema alone does not indict a compatible sample', () => {
  const doc = fixture();
  const eta = sample(doc, 'pending-eta');
  eta.afterResult = structuredClone(eta.beforeResult);
  assert.equal(keys(doc)['pending-eta'], 'cpstable');
});

test('reject missing, failed or nonconforming responses on either side', () => {
  for (const field of ['beforeResult', 'afterResult']) {
    const doc = fixture();
    const eta = sample(doc, 'pending-eta');
    eta[field].isError = true;
    assert.throws(() => replay(doc), /successful result/);
    eta[field].isError = false;
    eta[field].structuredContent.eta = 7;
    assert.throws(() => replay(doc), /outputSchema/);
    delete eta[field];
    assert.throws(() => replay(doc), /successful result/);
  }
});

test('reject incomplete catalogs, duplicates and malformed requests', () => {
  const doc = fixture();
  doc.after.nextCursor = 'page2';
  assert.throws(() => replay(doc), /complete tools/);
  delete doc.after.nextCursor;
  doc.before.tools.push(doc.before.tools[0]);
  assert.throws(() => replay(doc), /duplicate tool/);
  doc.before.tools.pop();
  doc.cases.push(doc.cases[0]);
  assert.throws(() => replay(doc), /duplicate case/);
  doc.cases.pop();
  doc.cases[0].call.params.arguments = [];
  assert.throws(() => replay(doc), /invalid tools/);
});

test('do not guess at unsupported keywords or compound failures', () => {
  const doc = fixture();
  const quote = doc.after.tools.find(t => t.name === 'quote').inputSchema;
  quote.properties.grams.minimum = 500;
  assert.throws(() => replay(doc), /compound/);
  quote.required = ['grams'];
  assert.throws(() => replay(doc), /unsupported/);
});
