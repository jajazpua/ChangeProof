// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { guideArgs, receiptName } from './custom.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const evidence = join(here, 'evidence');
const read = file => readFileSync(file, 'utf8');

test('guide rejects existing folders, evidence paths and ambiguous options', () => {
  const parse = (...args) => guideArgs(['sample.json', ...args], evidence);
  assert.throws(() => parse('--out', here), /already exists/);
  assert.throws(() => parse('--out', join(evidence, 'private')), /shipped evidence/);
  assert.throws(() => parse('--out'), /Use guide/);
  assert.throws(() => parse('--out', 'here', '--check', 'there'), /Use guide/);
  assert.throws(() => guideArgs(['--out', 'here'], evidence), /Use guide/);
});

test('local review handles repeated categories, controls and literal IDs without exposing arguments', t => {
  const root = mkdtempSync(join(tmpdir(), 'review test '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = join(root, 'calls.json'), folder = join(root, 'private report');
  const fixture = JSON.parse(read(join(here, 'example-custom.json')));
  const privateValue = 'never-export-this-argument';
  fixture.cases[0].call.params.arguments.memo = privateValue;
  fixture.cases[0].id = '../escape';
  fixture.cases[1].id = '<script>alert(1)</script>';
  writeFileSync(input, JSON.stringify(fixture));

  const run = (action, expected) => {
    const proc = spawnSync(process.execPath, [join(here, 'pack.mjs'), 'guide', input, action, folder],
      { cwd: root, encoding: 'utf8', timeout: 120000 });
    assert.ifError(proc.error);
    assert.equal(proc.status, expected ? 1 : 0, proc.stderr);
    if (expected) assert.match(proc.stderr, expected);
    assert.ok(!proc.stdout.includes(privateValue));
  };

  run('--out');
  assert.ok(!existsSync(join(root, 'escape.receipt.json')));
  const files = readdirSync(folder);
  assert.deepEqual(files.sort(), ['report.html', 'review.json', ...fixture.cases.map((_, i) => receiptName(i))].sort());
  for (const file of files) assert.ok(!read(join(folder, file)).includes(privateValue));
  const html = read(join(folder, 'report.html'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
  const { cases } = JSON.parse(read(join(folder, 'review.json')));
  assert.deepEqual(cases.map(r => r.key), ['cpenum', 'cpenum', 'cpstable', 'cpinvalid']);
  assert.equal(cases[0].objectId, cases[1].objectId);
  for (const [i, row] of cases.entries()) {
    const { receipt } = JSON.parse(read(join(folder, receiptName(i))));
    assert.equal(receipt.query, row.query);
    assert.equal(receipt.returned[0].objectId, row.objectId);
    assert.equal(receipt.receiptId, row.proof.verify.receiptId);
    assert.ok(row.content.includes('source: notes/playbook.md'));
    assert.ok(row.content.includes('## ' + row.key + ' '));
    assert.ok(html.includes(row.objectId) && html.includes(receiptName(i)));
  }
  run('--check');
  run('--out', /already exists/);
  assert.equal(read(join(folder, 'report.html')), html);
  copyFileSync(join(folder, receiptName(2)), join(folder, receiptName(0)));
  run('--check', /unexpected receipt query/);
});

test('explicit dual mode survives receipt export and recheck with per-reader results', t => {
  const root = mkdtempSync(join(tmpdir(), 'dual review '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = join(root, 'calls.json'), folder = join(root, 'dual report');
  const fixture = JSON.parse(read(join(here, 'dual.json')));
  const privateValue = 'never-export-this-response';
  fixture.cases[1].afterResult.structuredContent.eta = privateValue;
  writeFileSync(input, JSON.stringify(fixture));
  assert.throws(() => guideArgs([input, '--dual-json', '--dual-json'], evidence), /Use guide/);
  const run = (action, expected) => {
    const proc = spawnSync(process.execPath,
      [join(here, 'pack.mjs'), 'guide', input, '--dual-json', action, folder],
      { cwd: root, encoding: 'utf8', timeout: 120000 });
    assert.ifError(proc.error);
    assert.equal(proc.status, expected ? 1 : 0, proc.stderr);
    if (expected) assert.match(proc.stderr, expected);
    assert.ok(!proc.stdout.includes(privateValue));
  };
  run('--out');
  for (const f of readdirSync(folder)) assert.ok(!read(join(folder, f)).includes(privateValue));
  const html = read(join(folder, 'report.html'));
  const data = JSON.parse(read(join(folder, 'review.json')));
  assert.equal(data.dualJson, true);
  assert.deepEqual(data.cases.map(r => r.key), ['cpresult', 'cpresult', 'cpresult', 'cpstable']);
  assert.deepEqual(data.cases[1].readers, { structured: 'pass', text: 'fail', equal: false });
  assert.match(html, /Structured client <strong>Pass<\/strong>[\s\S]*?Text JSON client <strong>Fail<\/strong>/);
  assert.match(html, /Decoded JSON <strong>Differs<\/strong>/);
  run('--check');
  // Same diagnosis class and Knolo lookup, opposite individual reader outcomes.
  fixture.cases[1].afterResult = fixture.cases[2].afterResult;
  writeFileSync(input, JSON.stringify(fixture));
  run('--check', /review.json differs/);
  assert.equal(read(join(folder, 'report.html')), html);
});
