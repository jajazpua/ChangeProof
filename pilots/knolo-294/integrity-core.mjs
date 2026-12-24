// SPDX-License-Identifier: Apache-2.0
// Search provenance and the exact body returned by a later get are separate checks.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sectionContent } from './excerpts.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const data = join(here, 'evidence');
const image = join(data, 'files.v5');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const pin = read(join(data, 'pin.json'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const cli = (...args) => JSON.parse(execFileSync(process.execPath, [
  join(here, 'node_modules', '@knolo', 'cli', 'bin', 'knolo.mjs'), 'receipt', ...args
], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }));

export const query = 'runtime chain';
const expected = sectionContent('cpknolo');
export const expectedBytes = Buffer.byteLength(expected);

export function checkContent(content) {
  const actualBytes = typeof content === 'string' ? Buffer.byteLength(content) : null;
  // Equal byte lengths alone do not establish equal text.
  if (content !== expected) {
    const error = new Error('The runtime guide differs from the pinned playbook');
    error.code = 'RUNTIME_CONTENT_DIFFERS';
    error.lengths = { expectedBytes, actualBytes };
    throw error;
  }
  return { bytes: actualBytes, sha256: sha(content) };
}

export function verifyBundle(file) {
  const raw = readFileSync(file);
  const { receipt, policy, pack } = JSON.parse(raw.toString('utf8'));
  assert.equal(sha(readFileSync(image)), pin.sha256, 'unexpected V5 bytes');
  assert.deepEqual(pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
  assert.deepEqual(policy, read(join(data, 'policy.json')));
  assert.equal(receipt.imageId, 'files');
  assert.equal(receipt.query, query, 'unexpected runtime query');
  assert.equal(receipt.hitCount, 1);
  assert.equal(receipt.queryResult.hits.length, 1);
  const objectId = receipt.queryResult.hits[0].objectId;
  assert.deepEqual(receipt.returned, [{ objectId, start: 0, end: expectedBytes }]);
  const verify = cli('verify', file, '--pack', image);
  const cite = cli('cite', file, '--pack', image);
  assert.equal(verify.ok, true);
  assert.equal(verify.receiptId, receipt.receiptId);
  assert.equal(verify.integrity, 'record-and-replay');
  assert.equal(verify.principal, 'box:reader');
  assert.equal(verify.decision, 'allow');
  assert.equal(verify.byteSha256, pin.sha256);
  assert.equal(verify.stateRoot, pin.stateRoot);
  assert.equal(cite.bundleSha256, 'sha256-' + sha(raw));
  assert.deepEqual(cite.pack, pack);
  return { raw, proof: { verify, cite }, objectId, resultRoot: receipt.queryResult.resultRoot };
}

export function exportSearch(root, config, hit) {
  const file = join(root, 'runtime.receipt.json');
  assert.match(hit.receiptId, /^qr_[a-z0-9_-]+$/i);
  cli('export', hit.receiptId, '--config', config, '--out', file);
  const result = verifyBundle(file);
  assert.equal(result.proof.verify.receiptId, hit.receiptId);
  assert.equal(result.objectId, hit.objectId);
  assert.equal(result.resultRoot, hit.resultRoot);
  return result;
}
