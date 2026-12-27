// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { makeLocalSearch } from './local-policy.mjs';
import { chapters, dependencies, pin, releases, withServer } from './local-session.mjs';
import { expandQuery, makeExperimentalRanker } from './previous-policy.mjs';
import { makeRanker, summarize } from './rank.mjs';

const read = file => readFileSync(new URL(file, import.meta.url));
const json = file => JSON.parse(read(file));
const sha256 = file => createHash('sha256').update(read(file)).digest('hex');
const [mode] = process.argv.slice(2);
assert.ok(process.argv.length === 3 && ['--development', '--evaluate', '--check'].includes(mode),
  'Use node search/evaluate-local.mjs --evaluate or --check');

const historical = json('results.json');
const sets = { historical: json('queries.json'), development: json('regression-24.json') };
const hashes = {
  historicalLabels: sha256('queries.json'),
  historicalResults: sha256('results.json'),
  historicalPolicy: sha256('rank.mjs'),
  developmentLabels: sha256('regression-24.json'),
  previousPolicy: sha256('previous-policy.mjs'),
  localPolicy: sha256('local-policy.mjs'),
  searchSession: sha256('local-session.mjs'),
  evaluation: sha256('evaluate-local.mjs')
};
assert.equal(hashes.historicalLabels, 'ccf82697dd5b90a882d4fe99af23df7b2fa777948f499361caf8f2efa1cfb6a4');
assert.equal(hashes.historicalResults, 'b4445268b62585f5f11e72103d3a875bf60cc55e444effec053904ca9f80f261');
assert.equal(hashes.historicalPolicy, '14fc279a27aa07a252e230281a4f1163e0c4fe56493292ed452a540b87cb61b4');
assert.equal(hashes.developmentLabels, 'd3f35841d3e557263c12cabc9b429890f93c8e801158e77d5c520090ca9db314');
assert.equal(hashes.previousPolicy, 'fb3549a8de57faf75d70901fdd65a31fb26ad78d01a2dfe6b365839c6dd62160');
if (mode !== '--development') {
  hashes.independentLabels = sha256('holdout-fresh.json');
  assert.equal(hashes.independentLabels, '45b3448a44ac641c87eca8915f010b7977fa61a1be5fb4c13ffd01916c66e610');
  sets.independent = json('holdout-fresh.json');
}
assert.deepEqual(pin, historical.pin);
const allQuestions = Object.values(sets).flat();
const normalize = query => query.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
assert.equal(new Set(allQuestions.map(row => normalize(row.query))).size, allQuestions.length);
for (const [scope, prefix, perChapter, negatives] of [
  ['historical', 'Q', 5, 10], ['development', 'H', 2, 8], ['independent', 'F', 3, 16]
]) {
  const questions = sets[scope];
  if (!questions) continue;
  assert.equal(questions.length, 8 * perChapter + negatives);
  assert.equal(questions.filter(row => row.expected === null).length, negatives);
  for (const { key } of chapters.slice(1)) {
    assert.equal(questions.filter(row => row.expected === key).length, perChapter);
  }
  questions.forEach(({ id }, index) => assert.equal(id, prefix + String(index + 1).padStart(2, '0')));
}

const rank = makeRanker(chapters);
const previousPolicy = makeExperimentalRanker(chapters, rank);
const localSearch = makeLocalSearch(chapters);
const policies = ['raw', 'assisted', 'previous', 'local'];

function changes(rows, before, after) {
  return {
    improved: rows.filter(row => !row[before].correct && row[after].correct).map(row => row.id),
    regressed: rows.filter(row => row[before].correct && !row[after].correct).map(row => row.id)
  };
}

async function assess(questions, search) {
  const rows = [];
  for (const { id, query, expected } of questions) {
    const initial = await search(query);
    const cached = new Map([[query, initial]]);
    const retrieval = async words => {
      if (!cached.has(words)) cached.set(words, await search(words));
      return cached.get(words);
    };
    const expansion = expandQuery(query);
    const previousExtra = expansion ? { query: expansion, ...await retrieval(expansion) } : null;
    const keys = initial.raw.hits;
    const oldKeys = [...new Set([...keys, ...(previousExtra?.raw.hits ?? [])])];
    const previous = previousPolicy(query, oldKeys, keys);
    const next = await localSearch(query, retrieval);
    const { initial: _, ...local } = next;
    assert.ok(local.top === null || local.hits.includes(local.top), 'Unverified local hit');
    assert.ok(local.hits.every(key => keys.includes(key) || local.followUp?.raw.hits.includes(key)));
    const assisted = rank(query, keys);
    const score = value => ({ ...value, correct: value.top === expected });
    rows.push({ id, query, expected, planRoot: initial.planRoot, raw: score(initial.raw),
      assisted: score(assisted), previous: score({ ...previous, followUp: previousExtra }),
      local: score(local) });
  }
  return {
    rows,
    scores: Object.fromEntries(policies.map(policy => [policy, summarize(rows, policy)])),
    localVsPrevious: changes(rows, 'previous', 'local'),
    followUps: Object.fromEntries(['previous', 'local'].map(policy =>
      [policy, rows.filter(row => row[policy].followUp).map(row => row.id)]))
  };
}

const results = {};
for (const version of Object.keys(releases)) {
  results[version] = await withServer(version, async search => {
    const output = {};
    for (const [scope, questions] of Object.entries(sets)) output[scope] = await assess(questions, search);
    return output;
  });
}
for (const version of Object.keys(results)) {
  const result = results[version];
  assert.deepEqual(result.historical.rows.map(({ id, query, expected, raw, assisted }) =>
    ({ id, query, expected, raw, assisted })), historical.rows);
  assert.deepEqual(result.historical.scores.assisted, historical.summary.assisted);
  assert.equal(result.development.scores.previous.correct, 19);
  assert.deepEqual(result.development.rows.filter(row => !row.previous.correct).map(row => row.id),
    ['H03', 'H04', 'H07', 'H12', 'H20']);
  assert.deepEqual(result.development.localVsPrevious.regressed, []);
  assert.deepEqual(result.development.localVsPrevious.improved, ['H03', 'H04', 'H07', 'H12', 'H20']);
}
const acrossReleases = {};
for (const scope of Object.keys(sets)) {
  const before = results['0.2.4'][scope].rows;
  const after = results['0.2.6'][scope].rows;
  acrossReleases[scope] = before.filter((row, index) =>
    JSON.stringify(row) !== JSON.stringify(after[index])).map(row => row.id);
}
const output = {
  historicalCommit: '2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0',
  hashes, pin, dependencies, acrossReleases, results
};
if (mode === '--check') {
  assert.deepEqual(output, json('evaluation-results.json'), 'Local search evaluation changed');
  console.log('Local search evaluation matches the saved results.');
} else {
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
}
