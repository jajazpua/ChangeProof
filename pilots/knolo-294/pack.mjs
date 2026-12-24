// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { replay } from './replay.mjs';
import { finishGuide, guideArgs, receiptName } from './custom.mjs';
import { checkSection } from './excerpts.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const shipped = join(here, 'evidence');
const queries = {
  cptoolgone: 'removed tool', cprequired: 'new required argument',
  cpenum: 'narrowed enum', cptype: 'identifier type',
  cpresult: 'nullable result', cpstable: 'surviving call', cpinvalid: 'invalid baseline'
};
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const bin = name => join(here, 'node_modules', '@knolo', name, 'bin',
  name === 'cli' ? 'knolo.mjs' : 'knolo-' + name + '.mjs');
const cli = (...args) => JSON.parse(execFileSync(process.execPath, [bin('cli'), ...args],
  { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }));

// Only one explicitly copied public document enters the image. All private roots are empty.
function build(root) {
  const notes = join(root, 'notes'), output = join(root, 'box'), config = join(root, 'box.json');
  mkdirSync(notes);
  copyFileSync(join(here, 'playbook.md'), join(notes, 'playbook.md'));
  save(config, {
    grokHome: root, output, agentId: 'changeproof', agents: ['changeproof'],
    autoRebuild: false,
    scopes: { files: { roots: [notes] }, skills: { roots: [] },
      memory: { roots: [] }, transcripts: { roots: [] } }
  });
  execFileSync(process.execPath, [bin('box'), 'build', '--config', config],
    { cwd: root, timeout: 30000 });
  const pins = json(join(output, 'pins.json'));
  assert.deepEqual(Object.keys(pins.scopes), ['files']);
  assert.deepEqual(pins.skipped, []);
  const { sha256, stateRoot } = pins.scopes.files;
  save(join(output, 'pin.json'), { sha256, stateRoot });
  return output;
}

function checkImage(dir) {
  const image = join(dir, 'files.v5'), pin = json(join(dir, 'pin.json'));
  const info = cli('verify', image);
  assert.equal(info.verified, true);
  assert.deepEqual(pin, { sha256: hash(image), stateRoot: info.stateRoot });
  return pin;
}

// A valid receipt for a different search would not substantiate this lookup.
function checkReceipt(dir, bundle, query, objectId) {
  const pin = json(join(dir, 'pin.json'));
  const run = action => cli('receipt', action, bundle, '--pack', join(dir, 'files.v5'));
  const verify = run('verify'), cite = run('cite');
  assert.equal(verify.ok, true);
  assert.equal(verify.decision, 'allow');
  assert.equal(verify.integrity, 'record-and-replay');
  assert.equal(verify.byteSha256, pin.sha256);
  assert.equal(verify.stateRoot, pin.stateRoot);
  assert.equal(cite.bundleSha256, 'sha256-' + hash(bundle));
  assert.deepEqual(cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
  const { receipt } = json(bundle);
  assert.equal(receipt.query, query, 'unexpected receipt query');
  assert.equal(receipt.hitCount, 1);
  assert.equal(receipt.returned.length, 1);
  assert.equal(receipt.returned[0].objectId, receipt.queryResult.hits[0].objectId);
  if (objectId) assert.equal(receipt.returned[0].objectId, objectId);
  return { verify, cite };
}

function checkShipped(observations) {
  checkImage(shipped);
  const outputs = json(join(shipped, 'proofs.json'));
  assert.equal(observations.length, 7);
  assert.equal(new Set(observations.map(row => row.key)).size, 7);
  assert.deepEqual(Object.keys(outputs), observations.map(row => row.id));
  for (const { id, key } of observations) {
    const bundle = join(shipped, id + '.receipt.json');
    const proof = checkReceipt(shipped, bundle, queries[key]);
    assert.deepEqual(proof, outputs[id]);
    console.log(id.padEnd(17) + ' verify OK  cite OK  ' + proof.verify.receiptId);
  }
  assert.deepEqual(outputs['pending-eta'], json(join(shipped, 'output.json')));
  console.log(observations.length + '/7 fixture receipts verified and cited against the pinned image.');
  return outputs['pending-eta'];
}

async function runSession(root, dir, observations, mode, guide = {}) {
  const config = join(root, 'mcp.json'), auditDir = join(root, 'audit');
  mkdirSync(auditDir);
  const pin = checkImage(dir);
  save(config, { agentId: 'changeproof', auditDir, mounts: [{
    id: 'files', path: join(dir, 'files.v5'), ...pin, policyPath: join(dir, 'policy.json'),
    agents: ['changeproof'], principal: 'box:reader'
  }] });
  const client = new Client({ name: 'changeproof', version: '1.0.0' });
  const call = async (name, args) => {
    const response = await client.callTool({ name, arguments: args });
    assert.ok(!response.isError, JSON.stringify(response.content));
    return response.structuredContent;
  };
  const found = new Set(), proofs = {}, rows = [];
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [bin('mcp'), '--config', config], cwd: root
    }));
    for (const { id, key, tool, detail, readers } of observations) {
      // Search for a playbook example, never send the caller's arguments to MCP.
      const query = queries[key];
      const { hits, receipts } = await call('knolo_search', { query, imageIds: ['files'] });
      assert.equal(hits.length, 1, query);
      const { imageId, stateRoot, objectId, receiptId } = hits[0];
      assert.equal(stateRoot, pin.stateRoot);
      assert.equal(receipts[0].receiptId, receiptId);
      const page = await call('knolo_get', { imageId, stateRoot, objectId });
      assert.equal(page.objectId, objectId);
      assert.equal(page.stateRoot, stateRoot);
      const { content } = page;
      assert.ok(content.includes('\n## ' + key + ' '), 'wrong guidance for ' + key);
      checkSection(key, content);
      console.log(id + ' | ' + detail + ' | guide: ' + query);
      if (mode === 'guide') {
        if (guide.action) {
          // The same diagnosis may occur many times in a user snapshot. Keep
          // separate receipts and compare saved evidence against a fresh lookup.
          const exporting = guide.action === '--out';
          const bundle = join(exporting ? root : guide.folder, receiptName(rows.length));
          if (exporting) cli('receipt', 'export', receiptId, '--config', config, '--out', bundle);
          const proof = checkReceipt(dir, bundle, query, objectId);
          const { receipt } = json(bundle);
          if (exporting) assert.equal(receipt.receiptId, receiptId);
          assert.equal(proof.verify.receiptId, receipt.receiptId);
          assert.equal(receipt.queryResult.resultRoot, hits[0].resultRoot);
          rows.push({ id, key, tool, detail, query, objectId, content, proof, ...(readers ? { readers } : {}) });
        } else {
          console.log(content + '\n');
        }
        continue;
      }
      assert.ok(!found.has(objectId), 'two findings retrieved the same section');
      found.add(objectId);
      const bundle = join(root, key + '.receipt.json');
      cli('receipt', 'export', receiptId, '--config', config, '--out', bundle);
      const proof = checkReceipt(dir, bundle, query, objectId);
      const name = id + '.receipt.json';
      if (mode === 'build') {
        copyFileSync(bundle, join(dir, name));
        proofs[id] = proof;
        rows.push({ id, key, tool, detail, query, objectId, receiptId,
          bundleSha256: proof.cite.bundleSha256 });
      } else {
        const saved = json(join(shipped, name));
        assert.equal(saved.receipt.returned[0].objectId, objectId);
        assert.equal(saved.receipt.queryResult.resultRoot, hits[0].resultRoot);
      }
    }
    if (guide.action) finishGuide(guide, root, pin, rows);
    if (mode !== 'guide') {
      assert.equal(found.size, Object.keys(queries).length);
      if (mode === 'build') {
        save(join(dir, 'proofs.json'), proofs);
        save(join(dir, 'output.json'), proofs['pending-eta']);
        save(join(dir, 'lookups.json'), rows);
      }
      console.log(found.size + ' distinct sections retrieved, receipts exported, verified and cited.');
    }
  } finally {
    await client.close();
  }
}

function negativeChecks(root, dir) {
  const wrongCase = join(root, 'cpstable.receipt.json');
  assert.throws(() => checkReceipt(dir, wrongCase, queries.cpresult), /unexpected receipt query/);
  const damaged = readFileSync(join(dir, 'files.v5'));
  damaged[damaged.length - 1] ^= 1;
  const path = join(root, 'damaged.v5');
  writeFileSync(path, damaged);
  assert.throws(() => cli('receipt', 'verify', join(root, 'cpresult.receipt.json'), '--pack', path),
    error => error.status > 0 && /pack byte digest mismatch/i.test(error.stderr));
  console.log('Rejected a valid receipt for the wrong case and a changed image.');
}

async function main(mode, root) {
  assert.ok(['verify', 'build', 'test', 'guide'].includes(mode));

  const guide = mode === 'guide' && process.argv.length > 3 ? guideArgs(process.argv.slice(3), shipped) : {};
  const input = guide.input ? resolve(guide.input) : join(here, 'cases.json');
  const observations = replay(json(input), { dualJson: guide.dualJson });
  if (mode !== 'guide') {
    for (const row of observations) assert.match(row.id, /^[a-z0-9-]+$/);
  }
  if (mode === 'verify') return console.log(JSON.stringify(checkShipped(observations), null, 2));
  if (mode === 'guide') return runSession(root, shipped, observations, mode, guide);
  const dir = build(root);
  if (mode === 'test') {
    checkShipped(observations);
    for (const file of ['files.v5', 'pin.json', 'policy.json']) {
      assert.equal(hash(join(dir, file)), hash(join(shipped, file)), file + ' differs on rebuild');
    }
    console.log('Rebuilt image, pins and policy match the published bytes.');
  }
  await runSession(root, dir, observations, mode);
  negativeChecks(root, dir);
  if (mode === 'build') {
    const dest = mkdtempSync(join(here, 'build', 'run-'));
    for (const file of ['files.v5', 'pin.json', 'policy.json', 'proofs.json', 'lookups.json',
      'output.json', ...observations.map(row => row.id + '.receipt.json')]) {
      copyFileSync(join(dir, file), join(dest, file));
    }
    console.log('Fresh evidence in ' + dest);
  }
}

const mode = process.argv[2];
if (mode === 'build') mkdirSync(join(here, 'build'), { recursive: true });
const root = mkdtempSync(join(tmpdir(), 'changeproof-'));
try { await main(mode, root); }
finally { rmSync(root, { recursive: true, force: true }); }
