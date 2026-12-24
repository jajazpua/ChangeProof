// SPDX-License-Identifier: Apache-2.0
// A fixed evaluation for this V5 image. All inputs are public and synthetic.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { makeRanker, summarize } from './rank.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const path = file => join(root, file);
const text = name => readFileSync(path(name), 'utf8');
const read = name => JSON.parse(text(name));
const hash = name => createHash('sha256').update(readFileSync(path(name))).digest('hex');
const pin = read('evidence/pin.json');
const evaluation = read('search/queries.json');
const labelsSha256 = hash('search/queries.json');
const rankingSha256 = hash('search/rank.mjs');
const mode = process.argv.slice(2);
assert.ok(mode.length === 1 && ['--check', '--write'].includes(mode[0]),
  'Use node search/run.mjs --check or --write');
assert.equal(labelsSha256, 'ccf82697dd5b90a882d4fe99af23df7b2fa777948f499361caf8f2efa1cfb6a4');
assert.equal(pin.sha256, 'a0e2d7bc65657a59d650022cc9c7b999826d7bd8a089171e6f0696428b1882df');
assert.equal(hash('evidence/files.v5'), pin.sha256);
assert.equal(hash('playbook.md'), 'b3296dc61a97e39a87e915978b4be7309cbcd4ef1aa389a8b9b7f3e802a1b41d');
const versions = { mcp: '0.2.4', core: '6.2.4', tools: '0.2.2' };
for (const [name, version] of Object.entries(versions)) {
  assert.equal(read('node_modules/@knolo/' + name + '/package.json').version, version);
}

// Resolve every actual MCP object to the exact text, including its source locator.
const lines = text('playbook.md').split('\n');
const starts = lines.flatMap((line, i) => line.startsWith('#') ? [i] : []);
const chapters = starts.map((start, i) => {
  const end = starts[i + 1] ?? lines.length;
  const body = lines.slice(start, end).join('\n').trim();
  const key = i === 0 ? 'intro' : body.match(/^## (cp[a-z]+) • /)[1];
  return { key, text: body, content: 'source: notes/playbook.md\nlocator: lines ' +
    (start + 1) + '-' + end + '\n\n' + body };
});
assert.equal(chapters.length, 9);
assert.equal(new Set(evaluation.map(q => q.query.toLowerCase().trim())).size, 50);
assert.equal(evaluation.length, 50);
assert.equal(evaluation.filter(q => q.expected === null).length, 10);
for (const { key } of chapters.slice(1)) assert.equal(evaluation.filter(q => q.expected === key).length, 5);
const rank = makeRanker(chapters);
const session = mkdtempSync(join(tmpdir(), 'changeproof-search-'));
const client = new Client({ name: 'changeproof', version: '3.1.0' });
const objects = new Map();
const call = async (name, args) => {
  const reply = await client.callTool({ name, arguments: args });
  assert.ok(!reply.isError, name + ' failed');
  assert.equal(reply.content[0].type, 'text');
  assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
  return reply.structuredContent;
};

async function chapterFor(hit, receipt) {
  const { objectId, imageId, stateRoot } = hit;
  assert.equal(imageId, 'files');
  assert.equal(stateRoot, pin.stateRoot);
  assert.equal(hit.receiptId, receipt.receiptId);
  assert.equal(hit.resultRoot, receipt.resultRoot);
  assert.equal(hit.planRoot, receipt.planRoot);
  if (!objects.has(objectId)) {
    const page = await call('knolo_get', { objectId, imageId, stateRoot });
    assert.equal(page.objectId, objectId);
    assert.equal(page.stateRoot, stateRoot);
    assert.equal(page.start, 0);
    assert.equal(page.end, Buffer.byteLength(page.content));
    const chapter = chapters.find(c => c.content === page.content);
    assert.ok(chapter, 'Unrecognized or incomplete playbook text');
    objects.set(objectId, chapter.key);
  }
  return objects.get(objectId);
}

async function run() {
  const config = join(session, 'mcp.json');
  writeFileSync(config, JSON.stringify({
    agentId: 'changeproof', auditDir: join(session, 'audit'),
    mounts: [{ id: 'files', path: path('evidence/files.v5'), ...pin,
      policyPath: path('evidence/policy.json'), agents: ['changeproof'], principal: 'box:reader' }]
  }));
  await client.connect(new StdioClientTransport({
    command: process.execPath, cwd: session,
    args: [path('node_modules/@knolo/mcp/bin/knolo-mcp.mjs'), '--config', config]
  }));
  const { results } = await call('knolo_verify', { imageId: 'files' });
  assert.equal(results[0].valid, true);
  assert.equal(results[0].stateRoot, pin.stateRoot);
  assert.equal(results[0].byteSha256, pin.sha256);
  const rows = [];
  for (const { id, query, expected } of evaluation) {
    assert.equal(id, 'Q' + String(rows.length + 1).padStart(2, '0'));
    const { hits, receipts } = await call('knolo_search', { query, imageIds: ['files'] });
    assert.equal(receipts.length, 1);
    const [receipt] = receipts;
    assert.equal(receipt.stateRoot, pin.stateRoot);
    assert.equal(receipt.imageId, 'files');
    assert.match(receipt.receiptId, /^qr_/);
    assert.match(receipt.resultRoot, /^sha256-[a-f0-9]{64}$/);
    const keys = [];
    for (const hit of hits) keys.push(await chapterFor(hit, receipt));
    assert.equal(new Set(keys).size, keys.length);
    const raw = { top: keys[0] ?? null, hits: keys, match: receipt.match, resultRoot: receipt.resultRoot };
    const assisted = rank(query, keys);
    rows.push({ id, query, expected, raw: { ...raw, correct: raw.top === expected },
      assisted: { ...assisted, correct: assisted.top === expected } });
  }
  const summary = { raw: summarize(rows, 'raw'), assisted: summarize(rows, 'assisted') };
  const objectIds = Object.fromEntries([...objects].map(([id, key]) => [key, id]));
  assert.equal(Object.keys(objectIds).length, objects.size);
  return { version: 1, pin, versions, labelsSha256, rankingSha256, objectIds, summary, rows };
}

let data;
try {
  data = await run();
} finally {
  try { await client.close(); }
  finally { rmSync(session, { recursive: true, force: true }); }
}
const snapshot = 'search/results.json';
if (mode[0] === '--check') {
  const saved = read(snapshot);
  assert.deepEqual(data.summary, saved.summary, 'Search summary changed');
  data.rows.forEach((row, i) => assert.deepEqual(row, saved.rows[i], 'Search changed at ' + row.id));
  assert.deepEqual(data, saved, 'Search metadata or row count changed');
} else {
  // An explicit regeneration goes to stdout. Never replace the reference on a failed run.
  process.stdout.write(JSON.stringify(data, null, 2) + '\n');
}
for (const [name, scores] of Object.entries(data.summary)) {
  console.error(name + ' | ' + scores.top1 + '/40 first hits correct | ' + scores.abstained +
    '/10 off-topic queries declined | ' + scores.correct + '/50 combined');
}
