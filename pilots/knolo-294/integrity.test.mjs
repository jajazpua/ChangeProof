// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { excerpt, checkSection, sectionContent } from './excerpts.mjs';
import { checkContent, verifyBundle } from './integrity-core.mjs';
import { verifySaved } from './integrity.mjs';

const evidence = fileURLToPath(new URL('evidence/', import.meta.url));
const runtime = join(evidence, 'runtime');
const content = readFileSync(join(runtime, 'content.txt'), 'utf8');

test('all eight playbook sections resolve to the exact source and last paragraph', () => {
  const lines = readFileSync(new URL('playbook.md', import.meta.url), 'utf8').split('\n');
  const keys = JSON.parse(readFileSync(join(evidence, 'lookups.json'))).map(item => item.key);
  keys.push('cpknolo');
  assert.equal(new Set(keys).size, 8);
  for (const key of keys) {
    const { quote, line, start, end, section } = excerpt(key);
    assert.equal(lines[line - 1], quote);
    assert.equal(section, lines.slice(start - 1, end).join('\n').trimEnd());
    assert.equal(section.split('\n').at(-1), quote);
    checkSection(key, sectionContent(key));
  }
  assert.equal(excerpt('cpknolo').line, 55);
  checkSection('cpknolo', content);
});

test('saved runtime search verifies, cites and matches a complete 1267-byte reply', () => {
  const saved = verifySaved();
  assert.equal(saved.search.proof.verify.ok, true);
  assert.equal(saved.content, content);
  assert.equal(saved.measured.bytes, 1267);
});

test('an intact heading or byte count alone cannot make an incomplete or changed guide pass', () => {
  const short = content.slice(0, content.lastIndexOf('\n\n'));
  assert.match(short, /## cpknolo /);
  assert.equal(Buffer.byteLength(short), 888);
  const sameSize = content.replace('Never', 'Often');
  assert.equal(Buffer.byteLength(sameSize), 1267);
  for (const sample of [short, sameSize, content + '\n', '', undefined]) {
    assert.throws(() => checkContent(sample), { code: 'RUNTIME_CONTENT_DIFFERS' });
  }
});

test('a different valid query cannot replace the runtime chain receipt', () => {
  assert.throws(() => verifyBundle(join(evidence, 'pending-eta.receipt.json')), /unexpected runtime query/);
});

test('reverification detects changes to the proof and content independently', t => {
  const dir = mkdtempSync(join(tmpdir(), 'changeproof runtime '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ['receipt.json', 'proof.json', 'content.txt']) {
    copyFileSync(join(runtime, name), join(dir, name));
  }
  writeFileSync(join(dir, 'content.txt'), content.slice(0, -1));
  assert.throws(() => verifySaved(dir), { code: 'RUNTIME_CONTENT_DIFFERS' });
  writeFileSync(join(dir, 'content.txt'), content);
  const proof = JSON.parse(readFileSync(join(dir, 'proof.json')));
  proof.verify.ok = false;
  writeFileSync(join(dir, 'proof.json'), JSON.stringify(proof));
  assert.throws(() => verifySaved(dir), { code: 'ERR_ASSERTION' });
});
