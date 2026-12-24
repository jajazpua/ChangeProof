// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { makeRanker, summarize } from './rank.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const cases = read('queries.json');
const report = read('results.json');
const chapters = [
  { key: 'a', text: 'apricot melon pear' },
  { key: 'b', text: 'apricot plum pear' },
  { key: 'c', text: 'melon orange' }
];
const rank = makeRanker(chapters);

test('only retrieved sections are eligible and the original order is preserved on ties', () => {
  const hits = Object.freeze(['b', 'a']);
  assert.deepEqual(rank('apricot pear', hits).hits, ['b', 'a']);
  assert.equal(rank('apricot pear', hits).reason, 'ambiguous');
  assert.equal(rank('apricot pear', hits).top, null);
  assert.equal(rank('apricot melon pear', hits).top, 'a');
  assert.equal(rank('orange melon', hits).top, null);
  assert.equal(rank('orange melon', ['c']).top, 'c');
});

test('no candidate or one distinct signal produces no answer', () => {
  assert.equal(rank('apricot pear', []).reason, 'no-hits');
  assert.equal(rank('orange orange ORANGES', ['c']).reason, 'weak');
  assert.equal(rank('orange orange ORANGES', ['c']).top, null);
  assert.equal(rank('The ORANGE and melons', ['c']).top, 'c');
});

test('an exact 20% margin is sufficient while a smaller margin triggers abstention', () => {
  const policy = makeRanker([
    { key: 'a', text: 'oneword twoword threeword fourword fiveword' },
    { key: 'b', text: 'oneword twoword threeword fourword' },
    { key: 'c', text: 'fiveword' }
  ]);
  const result = policy('oneword twoword threeword fourword fiveword', ['a','b']);
  assert.deepEqual([result.score, result.second, result.top], [10,8,'a']);
  const close = makeRanker([
    { key: 'a', text: 'birch cedar ash alder pine spruce' },
    { key: 'b', text: 'birch cedar ash alder pine' },
    { key: 'c', text: 'spruce' }
  ])('birch cedar ash alder pine spruce', ['a','b']);
  assert.deepEqual([close.score, close.second, close.top], [12,10,null]);
});

test('fixture balance and untouched raw ordering survive the saved report', () => {
  assert.equal(new Set(cases.map(x => x.query)).size, 50);
  assert.equal(cases.length, report.rows.length);
  for (const key of [...Object.keys(report.objectIds), null]) {
    assert.equal(cases.filter(c => c.expected === key).length,
      key === 'intro' ? 0 : key === null ? 10 : 5);
  }
  assert.deepEqual(report.pin, read('../evidence/pin.json'));
  for (const lookup of read('../evidence/lookups.json')) {
    assert.equal(report.objectIds[lookup.key], lookup.objectId);
  }
  report.rows.forEach(({ id, query, expected, raw, assisted }, index) => {
    assert.deepEqual({ id, query, expected }, cases[index]);
    assert.equal(raw.top, raw.hits[0] ?? null);
    assert.ok(raw.hits.every(key => Object.hasOwn(report.objectIds, key)));
    assert.deepEqual([...raw.hits].sort(), [...assisted.hits].sort());
    assert.equal(assisted.top, assisted.reason === 'selected' ? assisted.hits[0] : null);
    for (const result of [raw, assisted]) assert.equal(result.correct, result.top === expected);
  });
});

test('positive matches and off-topic refusals are counted separately, including new misses', () => {
  assert.deepEqual(summarize(report.rows, 'raw'), report.summary.raw);
  assert.deepEqual(summarize(report.rows, 'assisted'), report.summary.assisted);
  assert.equal(report.rows.filter(r => r.raw.hits.includes(r.expected)).length, 39);
  assert.deepEqual(report.rows.filter(r => !r.assisted.correct).map(r => r.id), ['Q05','Q10','Q15','Q30','Q48']);
  assert.deepEqual(report.rows.filter(r => r.raw.correct && !r.assisted.correct).map(r => r.id), ['Q05']);
  assert.equal(report.rows.filter(r => !r.raw.correct && r.assisted.correct).length, 8);
});
