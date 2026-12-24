// SPDX-License-Identifier: Apache-2.0
// Test the real CI entry point with isolated synthetic child processes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function sandbox(t) {
  const root = mkdtempSync(join(tmpdir(), 'changeproof CI '));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  copyFileSync(new URL('./ci-checks.mjs', import.meta.url), join(root, 'ci-checks.mjs'));
  return root;
}
function run(root, mode, env = process.env) {
  return spawnSync(process.execPath, [join(root, 'ci-checks.mjs'), mode], {
    cwd: root, env, encoding: 'utf8', shell: false
  });
}
function mockDemo(root, candidate, repair) {
  writeFileSync(join(root, 'demo.mjs'), `
    const stage = process.argv[3];
    const row = stage === 'candidate' ? ${JSON.stringify(candidate)} : ${JSON.stringify(repair)};
    if (row.marker) console.log(row.marker);
    process.exitCode = row.code;
  `, 'utf8');
}
const broken = { marker: 'candidate: FAIL', code: 1 };
const fixed = { marker: 'repair: PASS', code: 0 };

test('candidate 1 and repair 0 with expected markers pass', t => {
  const root = sandbox(t);
  mockDemo(root, broken, fixed);
  const result = run(root, 'gates');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /candidate: confirmed exit 1/);
  assert.match(result.stdout, /repair: confirmed exit 0/);
});
for (const [name, candidate, repair, why] of [
  ['candidate unexpectedly passes', { ...broken, code: 0 }, fixed, /candidate: unexpected exit code/],
  ['candidate runner fails with code 2', { ...broken, code: 2 }, fixed, /candidate: unexpected exit code/],
  ['candidate crashes with code 1 but no marker', { code: 1 }, fixed, /candidate: missing gate marker/],
  ['repair unexpectedly fails', broken, { ...fixed, code: 1 }, /repair: unexpected exit code/],
  ['repair runner fails with code 2', broken, { ...fixed, code: 2 }, /repair: unexpected exit code/],
  ['repair returns 0 without completing the check', broken, { code: 0 }, /repair: missing gate marker/]
]) {
  test(name, t => {
    const root = sandbox(t);
    mockDemo(root, candidate, repair);
    const result = run(root, 'gates');
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, why);
  });
}
test('missing demo cannot pass candidate merely by exiting 1', t => {
  const root = sandbox(t);
  const result = run(root, 'gates');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /candidate: missing gate marker/);
});
test('summary appends UTF-8 with observed values to a path containing spaces', t => {
  const root = sandbox(t);
  mkdirSync(join(root, 'evidence', 'runtime'),{recursive:true});
  copyFileSync(new URL('./evidence/runtime/proof.json', import.meta.url), join(root, 'evidence/runtime/proof.json'));
  copyFileSync(new URL('./evidence/results.json', import.meta.url), join(root, 'evidence/results.json'));
  copyFileSync(new URL('./evidence/pin.json', import.meta.url), join(root, 'evidence/pin.json'));
  const path = join(root, 'step summary.md');
  writeFileSync(path, 'Existing summary\n', 'utf8');
  const result = run(root, 'summary', {
    ...process.env, GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: path, GITHUB_SHA: 'a'.repeat(40),
    GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'test/replay',
    GITHUB_RUN_ID: '2345', GITHUB_RUN_ATTEMPT: '2'
  });
  assert.equal(result.status, 0, result.stderr);
  const text = readFileSync(path, 'utf8');
  assert.ok(text.startsWith('Existing summary\n### ChangeProof • Knolo MCP '));
  assert.ok(text.includes('Runner: ' + process.platform + ' / ' + process.arch + ' / Node ' + process.version));
  assert.ok(text.includes('PENDING → TypeError → PENDING'));
  assert.ok(text.includes('| Finite cases | 267 / 267 |'));
  assert.ok(text.includes('| Fixture receipts | 7 |'));
  assert.ok(text.includes('| Upgrade receipt | qr_3e204796cc5340d9ad3130e6 |'));
  assert.ok(text.includes('https://github.com/test/replay/commit/' + 'a'.repeat(40)));
  assert.ok(text.includes('https://github.com/test/replay/actions/runs/2345/attempts/2'));
  const pin = JSON.parse(readFileSync(join(root, 'evidence/pin.json'), 'utf8'));
  assert.ok(text.includes(pin.sha256) && text.includes(pin.stateRoot));
  for (const { name } of JSON.parse(readFileSync(join(root, 'evidence/results.json'), 'utf8')).comparison.tools) {
    assert.ok(text.includes('| ' + name + ' | 2 / 2 samples passed |'));
  }
});
test('CI summary cannot silently skip a missing destination', t => {
  const root = sandbox(t);
  mkdirSync(join(root, 'evidence', 'runtime'),{recursive:true});
  copyFileSync(new URL('./evidence/runtime/proof.json', import.meta.url), join(root, 'evidence/runtime/proof.json'));
  copyFileSync(new URL('./evidence/results.json', import.meta.url), join(root, 'evidence/results.json'));
  copyFileSync(new URL('./evidence/pin.json', import.meta.url), join(root, 'evidence/pin.json'));
  const env = { ...process.env, GITHUB_ACTIONS: 'true' };
  delete env.GITHUB_STEP_SUMMARY;
  const result = run(root, 'summary', env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /GITHUB_STEP_SUMMARY is missing/);
});

test('the real demo reports an invalid gate request with exit 2', () => {
  const demo = new URL('./demo.mjs', import.meta.url);
  const result = spawnSync(process.execPath, ['demo.mjs', '--gate', 'unknown'], {
    cwd: new URL('./', demo), encoding: 'utf8', shell: false
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /Usage: node demo\.mjs/);
});
