// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { makeLocalSearch } from './local-policy.mjs';
import { readPlaybook } from './local-session.mjs';

const playbook = readFileSync(new URL('../playbook.md', import.meta.url), 'utf8');
const searchLocally = makeLocalSearch(readPlaybook(playbook));

async function run(query, ...answers) {
  const queries = [];
  const returned = [];
  const selection = await searchLocally(query, async actual => {
    queries.push(actual);
    assert.ok(queries.length <= answers.length, 'unexpected extra search');
    const hits = answers[queries.length - 1];
    returned.push(...hits);
    return { raw: { top: hits[0] ?? null, hits, match: hits.length ? 'partial' : 'none' } };
  });
  if (queries.length) assert.equal(queries[0], query, 'changes the original query');
  assert.ok(selection.top === null || returned.includes(selection.top), 'selects an unfetched chapter');
  return { selection, queries };
}

test('detects omitted and newly enforced request fields among verified candidates', async () => {
  for (const [query, hits] of [
    [
      'An older request has no postal region field, and the updated validator rejects it. What evidence identifies the input change?',
      ['cptype', 'cpresult', 'cpstable', 'intro', 'cpinvalid', 'cprequired', 'cpknolo', 'cptoolgone']
    ],
    [
      'A previously omittable field is now enforced. Which three request variants should I use to verify a repair?',
      ['cprequired', 'cptoolgone', 'cpstable', 'intro', 'cpknolo', 'cpresult', 'cpinvalid', 'cptype']
    ]
  ]) {
    const { selection, queries } = await run(query, hits);
    assert.equal(selection.top, 'cprequired');
    assert.equal(queries.length, 1, 'retries despite an eligible original hit');
  }
});

test('uses one focused search when the opaque identifier chapter is missing', async () => {
  const query = 'A customer lookup uses "0007" on the wire. Can a migration blindly parse digit strings before dispatch?';
  const { selection, queries } = await run(query, ['cpknolo'], ['cptype']);
  assert.equal(selection.top, 'cptype');
  assert.equal(queries.length, 2);
  assert.notEqual(queries[1], query);
  assert.match(queries[1], /(?:identifier|leading zeros)/i);
});

test('keeps an absent chapter ineligible when the one focused search fails', async () => {
  const query = 'A customer lookup uses "0007" on the wire. Can a migration blindly parse digit strings before dispatch?';
  const { selection, queries } = await run(query, ['cpknolo'], []);
  assert.notEqual(selection.top, 'cptype');
  assert.equal(queries.length, 2);
});

test('finds the passing call for limits of input validation', async () => {
  const query = 'A control request passes the input schema check. Which claims about that request would still need a separate check?';
  const hits = ['intro', 'cpenum', 'cpinvalid', 'cpstable', 'cpresult', 'cprequired', 'cptype', 'cpknolo'];
  const { selection, queries } = await run(query, hits);
  assert.equal(selection.top, 'cpstable');
  assert.equal(queries.length, 1);
});

test('declines a real tracking lookup even when its number matches the playbook', async () => {
  const query = 'Which public URL do I call to track shipment 0012 from my order?';
  const { selection, queries } = await run(query, ['cptype', 'cpenum', 'cptoolgone', 'cpstable', 'intro']);
  assert.equal(selection.top, null);
  assert.ok(queries.length <= 1, 'expands a real-world tracking request');
});

test('preserves reply compatibility, identifier migration, and invalid baseline intent', async () => {
  for (const [query, hits, expected] of [
    [
      'Will shipping status returned as null break an old API reader?',
      ['cpresult', 'cptype'], 'cpresult'
    ],
    [
      'Can a client turn a padded tracking identifier into an integer after changing the input schema?',
      ['cptype', 'cpresult'], 'cptype'
    ],
    [
      'The original catalog rejected this control. Should it count as a release bug?',
      ['cpinvalid', 'cpstable'], 'cpinvalid'
    ]
  ]) {
    const { selection } = await run(query, hits);
    assert.equal(selection.top, expected);
  }
});

test('keeps a missing output property outside the required-input rule', async () => {
  const query = 'The candidate reply omits a nullable output property. Which schema should I validate first?';
  const { selection } = await run(query, ['cpresult', 'cprequired']);
  assert.notEqual(selection.top, 'cprequired');
});
