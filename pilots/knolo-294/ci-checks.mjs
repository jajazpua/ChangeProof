// SPDX-License-Identifier: Apache-2.0
// Shell-independent checks for all GitHub Actions runner platforms.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function gates() {
  const demo = fileURLToPath(new URL('./demo.mjs', import.meta.url));
  for (const [stage, expected, marker] of [
    ['candidate', 1, 'candidate: FAIL'],
    ['repair', 0, 'repair: PASS']
  ]) {
    const result = spawnSync(process.execPath, [demo, '--gate', stage], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: false
    });
    // Preserve diagnostics before failing the CI guard.
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    assert.ifError(result.error);
    assert.equal(result.signal, null, stage + ': child terminated by signal');
    assert.equal(result.status, expected, stage + ': unexpected exit code');
    assert.ok(result.stdout.split(/\r?\n/).includes(marker), stage + ': missing gate marker');
    console.log(stage + ': confirmed exit ' + result.status);
  }
}

function summary() {
  const { matrix, demo, comparison, receipts } = JSON.parse(
    readFileSync(new URL('./evidence/results.json', import.meta.url), 'utf8')
  );
  const runtime = JSON.parse(readFileSync(new URL('./evidence/runtime/proof.json', import.meta.url),'utf8'));
  assert.equal(runtime.verify.ok,true);
  assert.ok(!receipts.some(r=>r.receiptId===runtime.verify.receiptId));
  const lines = [
    '### ChangeProof • Knolo MCP ' + comparison.versions.join(' vs '),
    '',
    'Runner: ' + process.platform + ' / ' + process.arch + ' / Node ' + process.version,
    '',
    '| Check | Observed |',
    '| --- | --- |',
    '| Parcel client | ' + demo.map(d => d.consumer).join(' → ') + ' |',
    '| Finite cases | ' + matrix.passed + ' / ' + matrix.total + ' |',
    '| Fixture receipts | ' + receipts.length + ' |',
    '| Upgrade receipt | ' + runtime.verify.receiptId + ' |'
  ];
  for (const tool of comparison.tools) {
    lines.push('| ' + tool.name + ' | ' + tool.passed.filter(Boolean).length +
      ' / ' + tool.passed.length + ' samples passed |');
  }
  if (process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_SHA) {
    const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT } = process.env;
    const repo = GITHUB_SERVER_URL + '/' + GITHUB_REPOSITORY;
    const run = repo + '/actions/runs/' + GITHUB_RUN_ID + '/attempts/' + GITHUB_RUN_ATTEMPT;
    const pin = JSON.parse(readFileSync(new URL('./evidence/pin.json', import.meta.url), 'utf8'));
    lines.push('', '[Commit ' + GITHUB_SHA.slice(0, 8) + '](' + repo + '/commit/' + GITHUB_SHA + ')' +
      ' · [Run ' + GITHUB_RUN_ID + ', attempt ' + GITHUB_RUN_ATTEMPT + '](' + run + ')',
      '', 'Image SHA-256 `' + pin.sha256 + '`', '', 'State root `' + pin.stateRoot + '`');
  }
  const markdown = lines.join('\n') + '\n';
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown, 'utf8');
  } else {
    assert.notEqual(process.env.GITHUB_ACTIONS, 'true', 'GITHUB_STEP_SUMMARY is missing');
    process.stdout.write(markdown);
  }
}

const [mode, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0, 'Usage: node ci-checks.mjs gates|summary');
switch (mode) {
  case 'gates': gates(); break;
  case 'summary': summary(); break;
  default: throw new Error('Usage: node ci-checks.mjs gates|summary');
}
