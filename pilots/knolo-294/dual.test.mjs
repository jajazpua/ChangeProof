// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { legacyReader } from './reader.mjs';
import { replay } from './replay.mjs';

const file = name => fileURLToPath(new URL(name, import.meta.url));
const fixture = (name = 'dual.json') => JSON.parse(readFileSync(file(name), 'utf8'));
const dual = doc => replay(doc, { dualJson: true });
const run = value => {
  try { return legacyReader(value); }
  catch (error) { return error.name; }
};

test('each partial repair fails one reader, the full repair recovers both', () => {
  const doc = fixture();
  const results = dual(doc);
  assert.deepEqual(results.map(row => [row.id, row.key, row.readers]), [
    ['broken', 'cpresult', { structured: 'fail', text: 'fail', equal: true }],
    ['structured-only', 'cpresult', { structured: 'pass', text: 'fail', equal: false }],
    ['text-only', 'cpresult', { structured: 'fail', text: 'pass', equal: false }],
    ['repaired', 'cpstable', { structured: 'pass', text: 'pass', equal: true }]
  ]);
  // Cross-check the schema verdicts against the actual parcel client.
  for (const [i, { afterResult }] of doc.cases.entries()) {
    const clients = [afterResult.structuredContent, JSON.parse(afterResult.content[0].text)];
    const { structured, text } = results[i].readers;
    assert.deepEqual(clients.map(run), [structured, text].map(s => s === 'pass' ? 'PENDING' : 'TypeError'));
  }
  assert.deepEqual(doc, fixture());
  assert.deepEqual(replay(doc).map(r => r.key), ['cpresult', 'cpstable', 'cpresult', 'cpstable']);
});

test('different string values fail parity even when both satisfy the prior schema', () => {
  const doc = fixture();
  doc.cases[3].afterResult.content[0].text = '{"eta":"other"}';
  const row = dual(doc)[3];
  assert.equal(row.key, 'cpresult');
  assert.deepEqual(row.readers, { structured: 'pass', text: 'pass', equal: false });
  assert.ok(!row.detail.includes('other'));
});

test('ignore harmless differences in whitespace and JSON object key order', () => {
  const doc = fixture();
  for (const side of [doc.before, doc.after]) {
    side.tools[0].outputSchema.properties.region = { type: 'string' };
  }
  const result = doc.cases[3].afterResult;
  result.structuredContent.region = 'west';
  result.content[0].text = ' { "region": "west", "eta": "pending" } ';
  assert.equal(dual(doc)[3].key, 'cpstable');
});

test('an inconsistent baseline is inconclusive even if the candidate agrees', () => {
  const doc = fixture();
  doc.cases[3].beforeResult.content[0].text = '{"eta":"dispatched"}';
  assert.throws(() => dual(doc), /baseline already disagrees/);
});

test('arbitrary prose remains supported by default, malformed dual samples stop without exposing text', () => {
  for (const side of ['beforeResult', 'afterResult']) {
    const doc = fixture();
    const r = doc.cases[3][side];
    r.content[0].text = 'not JSON: private-sample';
    assert.equal(replay(doc)[3].key, 'cpstable');
    assert.throws(() => dual(doc), e => /expected JSON/.test(e.message) && !e.message.includes('private-sample'));
    for (const bad of ['{"eta":99}', 'null', '[]', '{}']) {
      r.content[0].text = bad;
      assert.throws(() => dual(doc), /JSON text must satisfy/);
    }
    r.content = [];
    assert.throws(() => dual(doc), /exactly one/);
    r.content = Array(2).fill({ type: 'text', text: '{"eta":"pending"}' });
    assert.throws(() => dual(doc), /exactly one/);
  }
});

test('input-only calls do not imply passing client checks', () => {
  const doc = fixture('example-custom.json');
  assert.deepEqual(dual(doc), replay(doc));
  assert.ok(dual(doc).every(row => !('readers' in row)));
  assert.throws(() => replay(doc, { dualJson: 'false' }), /must be boolean/);
});

test('replay CLI opts in explicitly and refuses ambiguous flags', () => {
  const cli = (...args) => spawnSync(process.execPath, [file('replay.mjs'), file('dual.json'), ...args],
    { encoding: 'utf8', timeout: 15000 });
  const result = cli('--dual-json');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /structured-only\tcpresult.*structured=pass, text=fail, JSON agreement=no/);
  assert.match(result.stdout, /text-only\tcpresult.*structured=fail, text=pass, JSON agreement=no/);
  assert.match(result.stdout, /repaired\tcpstable.*structured=pass, text=pass, JSON agreement=yes/);
  assert.equal(cli('--dual-json', '--dual-json').status, 1);
  assert.equal(cli('--dual').status, 1);
});
