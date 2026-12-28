// Offline comparison of two pinned upstream parser functions. Node v24.24.0.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { isDeepStrictEqual as same } from 'node:util';
import { Script } from 'node:vm';

const read = name => readFileSync(new URL(name, import.meta.url));
export const json = name => JSON.parse(read(name).toString('utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const gitBlob = bytes => createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');

export function checkFiles() {
  const manifest = json('SHA256SUMS.json');
  assert.equal(manifest.algorithm, 'SHA-256');
  const required = ['.gitattributes', 'README.md', 'cases.json', 'sources.json',
    'historical/issuecomment-8137805536.json', 'upstream/before.ts.txt', 'upstream/after.ts.txt',
    'upstream/NOTICE.txt', 'replay.mjs', 'verify.mjs', 'test.mjs', 'results/local.json'];
  assert.deepEqual(Object.keys(manifest.files).sort(), required.sort(), 'manifest file list');
  for (const [name, expected] of Object.entries(manifest.files)) {
    assert.equal(sha256(read(name)), expected, 'SHA-256 mismatch in ' + name);
  }
}

export function compileParser(pin, bytes) {
  assert.equal(sha256(bytes), pin.sha256, 'helper SHA-256');
  assert.equal(gitBlob(bytes), pin.helperBlob, 'upstream Git blob');
  const [first, last] = pin.parserLinesInclusive;
  const lines = bytes.toString('utf8').split('\n').slice(first - 1, last);
  assert.equal(lines[0], 'export function parsePublishWithDescendantsStatus(');
  assert.equal(lines.at(-1), '}');
  const parser = stripTypeScriptTypes(lines.join('\n').slice('export '.length), { mode: 'strip' });
  // No helper imports, CMS calls, filesystem, or network APIs in the evaluated script.
  // vm is used for clean per-input state, not as a trust boundary for unknown code.
  const script = new Script([
    '"use strict";',
    'let count = 0;',
    'const console = Object.freeze({ warn() { count++; } });',
    parser,
    'const returned = parsePublishWithDescendantsStatus(JSON.parse(payload));',
    '({ returned, warnings: count });',
  ].join('\n'), { filename: pin.file });
  return input => structuredClone(script.runInNewContext({payload: JSON.stringify(input)}, {
    timeout: 1000, contextCodeGeneration: {strings: false, wasm: false}
  }));
}

export function validateCases(cases) {
  assert.equal(cases.length, 12, 'fixture count');
  assert.equal(new Set(cases.map(x => x.id)).size, 12, 'duplicate case id');
  for (const [i, row] of cases.entries()) {
    assert.ok(Object.hasOwn(row, 'input') && row.id && [0, 1].includes(row.warn), 'invalid fixture');
    assert.ok(!cases.slice(0, i).some(x => same(row.input, x.input)), 'duplicate input at ' + row.id);
  }
}

export function compare(cases, before, after) {
  validateCases(cases);
  const rows = cases.map(({id, input, expected, warn}) => {
    function observe(parse) {
      const {returned, warnings} = parse(input);
      return {returned, warnings, pass: same(returned, expected) && warnings === warn};
    }
    return {id, before: observe(before), after: observe(after)};
  });
  const summary = {
    total: rows.length,
    beforePassed: rows.filter(r => r.before.pass).length,
    afterPassed: rows.filter(r => r.after.pass).length,
    beforeFailures: rows.filter(r => !r.before.pass).map(r => r.id),
    afterFailures: rows.filter(r => !r.after.pass).map(r => r.id),
    changedReturns: rows.filter(r => !same(r.before.returned, r.after.returned)).map(r => r.id),
    changedWarningCounts: rows.flatMap((r, i) => r.before.warnings === r.after.warnings ? [] :
      [{input: cases[i].input, before: r.before.warnings, after: r.after.warnings}]),
  };
  return {summary, rows};
}

export function checkHistory(report, history) {
  const s = report.summary;
  for (const k of ['total', 'beforePassed', 'afterPassed', 'changedWarningCounts']) {
    assert.deepEqual(s[k], history[k], 'published comparison mismatch for ' + k);
  }
  assert.equal(s.changedReturns.length, history.changedReturns, 'unexpected return-value difference');
  assert.deepEqual(s.beforeFailures, ['empty-object']);
  assert.deepEqual(s.afterFailures, []);
}

export function replay() {
  const sources = json('sources.json');
  const history = json(sources.published);
  assert.equal(sha256(history.body), history.bodySha256, 'comment body');
  assert.equal(sources.before.helperBlob, sources.prBase.helperBlob, 'PR base identity');
  const load = pin => compileParser(pin, read(pin.file));
  const observed = compare(json('cases.json'), load(sources.before), load(sources.after));
  checkHistory(observed, history);
  return {
    scope: 'Local parser-only replay on 12 synthetic inputs reconstructed from published categories',
    beforeCommit: sources.before.commit,
    afterCommit: sources.after.commit,
    ...observed,
  };
}
