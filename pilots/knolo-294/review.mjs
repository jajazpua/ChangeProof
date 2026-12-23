// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { compare } from './compare.mjs';
import { runMatrix } from './matrix.mjs';
import { runDemo } from './demo.mjs';
import { replay } from './replay.mjs';
import { renderReport } from './report.mjs';

const file = name => new URL(name, import.meta.url);
const read = name => JSON.parse(readFileSync(file(name), 'utf8'));
const proofs = read('evidence/proofs.json');
const receipts = replay(read('cases.json')).map(row => {
  const { receipt } = read('evidence/' + row.id + '.receipt.json');
  const { verify, cite } = proofs[row.id];
  assert.equal(verify.receiptId, receipt.receiptId);
  const { query, receiptId, returned: [{ objectId }] } = receipt;
  return { ...row, query, receiptId, objectId, bundleSha256: cite.bundleSha256 };
});
assert.deepEqual(receipts, read('evidence/lookups.json'));
const matrix = runMatrix(), demo = await runDemo(), comparison = await compare();
assert.deepEqual(demo.map(d => d.consumer), ['PENDING', 'TypeError', 'PENDING']);
const data = { matrix, demo, comparison, receipts };
const html = renderReport(data);
if (process.argv[2] === '--check') {
  assert.deepEqual(data, read('evidence/results.json'), 'results.json needs regeneration');
  assert.equal(readFileSync(file('report.html'), 'utf8') === html, true, 'report.html needs regeneration');
} else {
  writeFileSync(file('evidence/results.json'), JSON.stringify(data, null, 2) + '\n');
  writeFileSync(file('report.html'), html);
}
console.log('Matrix: %d/%d. Parcel reader: %s.', matrix.passed, matrix.total, demo.map(d => d.consumer).join(' / '));
console.log('Knolo MCP %s: %d sampled tools per release. %d lookup records.', comparison.versions.join(' and '),
  comparison.tools.length, receipts.length);
