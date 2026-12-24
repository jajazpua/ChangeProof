// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build, check } from './review-kit.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));

test('an export is repeatable and rejects changes to the manifest or files', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'Knolo review kit '));
  t.after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
  const kit = join(tmp, 'first export');
  const first = build(repo, kit);
  assert.equal(first.receipts, 8);
  assert.deepEqual(build(repo, join(tmp, 'second export')), first);
  assert.deepEqual(check(kit, first.manifestSha256), first);
  assert.throws(() => build(repo, kit), /EEXIST/);
  assert.throws(() => check(kit, '0'.repeat(64)), /Manifest SHA-256 mismatch/);
  const image = join(kit, 'pilots/knolo-294/evidence/files.v5');
  const bytes = readFileSync(image);
  appendFileSync(image, '!');
  assert.throws(() => check(kit), /Changed file: .*files\.v5/);
  writeFileSync(image, bytes);
  const extra = join(kit, 'untracked.txt');
  writeFileSync(extra, 'extra');
  assert.throws(() => check(kit), /File inventory mismatch/);
  rmSync(extra);
  assert.deepEqual(check(kit), first);
  rmSync(join(kit, 'pilots/knolo-294/evidence/pending-eta.receipt.json'));
  assert.throws(() => check(kit), /File inventory mismatch/);
});

test('a refreshed file list cannot mask a swapped runtime proof or broken video path', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'Knolo altered kit '));
  t.after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
  const kit = join(tmp, 'export');
  const initial = build(repo, kit);
  const manifest = join(kit, 'review-manifest.json');
  const data = JSON.parse(readFileSync(manifest, 'utf8'));
  function replace(name, change) {
    const path = 'pilots/knolo-294/' + name;
    const previous = readFileSync(join(kit, path), 'utf8');
    const next = change(previous);
    assert.notEqual(previous, next);
    writeFileSync(join(kit, path), next);
    data.sha256[path] = createHash('sha256').update(next).digest('hex');
    writeFileSync(manifest, JSON.stringify(data, null, 2) + '\n');
    return previous;
  }

  const proof = 'evidence/runtime/proof.json';
  const original = replace(proof, () => JSON.stringify(JSON.parse(
    readFileSync(join(kit, 'pilots/knolo-294/evidence/proofs.json'), 'utf8'))['pending-eta']));
  assert.throws(() => check(kit), /Citation mismatch for runtime/);
  replace(proof, () => original);
  assert.deepEqual(check(kit), initial);
  replace('review.html', source => source.replaceAll('media/parcel-v3.mp4', 'media/absent.mp4'));
  assert.throws(() => check(kit), /absent local target media\/absent.mp4/);
});
