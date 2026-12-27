// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const root = fileURLToPath(new URL('../', import.meta.url));
const path = file => join(root, file);
const text = name => readFileSync(path(name), 'utf8');
const read = name => JSON.parse(text(name));
const sha256 = name => createHash('sha256').update(readFileSync(path(name))).digest('hex');

export const pin = read('evidence/pin.json');
const lock = read('package-lock.json');
const rootPattern = /^sha256-[a-f0-9]{64}$/;
export const releases = { '0.2.4': '@knolo/mcp', '0.2.6': 'knolo-mcp-candidate' };

export const dependencies = Object.fromEntries([
  ['@knolo/core', '6.2.4'], ['@knolo/tools', '0.2.2'],
  ['@modelcontextprotocol/client', '2.6.0'], ['@modelcontextprotocol/server', '2.6.0']
].map(([name, version]) => {
  assert.equal(read('node_modules/' + name + '/package.json').version, version);
  return [name, version];
}));

export function readPlaybook(playbook) {
  const lines = playbook.split('\n');
  const starts = lines.flatMap((line, i) => line.startsWith('#') ? [i] : []);
  const chapters = starts.map((start, i) => {
    const end = starts[i + 1] ?? lines.length;
    const body = lines.slice(start, end).join('\n').trim();
    const key = i === 0 ? 'intro' : body.match(/^## (cp[a-z]+) • /)[1];
    return { key, text: body, content: 'source: notes/playbook.md\nlocator: lines ' +
      (start + 1) + '-' + end + '\n\n' + body };
  });
  assert.equal(chapters.length, 9);
  return chapters;
}

export const chapters = readPlaybook(text('playbook.md'));

export async function withServer(version, use) {
  assert.ok(Object.hasOwn(releases, version), "Use MCP 0.2.4 or 0.2.6");
  assert.equal(sha256("evidence/files.v5"), pin.sha256);
  assert.equal(sha256("playbook.md"), "b3296dc61a97e39a87e915978b4be7309cbcd4ef1aa389a8b9b7f3e802a1b41d");
  const slot = 'node_modules/' + releases[version];
  assert.equal(read(slot + '/package.json').version, version);
  assert.equal(lock.packages[slot].version, version);
  for (const name of Object.keys(dependencies)) {
    assert.throws(() => accessSync(path(slot + '/node_modules/' + name), constants.F_OK),
      { code: 'ENOENT' });
  }
  const session = mkdtempSync(join(tmpdir(), 'changeproof-search-compare-'));
  const client = new Client({ name: 'changeproof', version: '3.1.0' });
  const objects = new Map();
  const call = async (name, args) => {
    const reply = await client.callTool({ name, arguments: args });
    assert.ok(!reply.isError, name + ' failed: ' + JSON.stringify(reply.content));
    assert.equal(reply.content[0].type, 'text');
    assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
    return reply.structuredContent;
  };
  async function search(query) {
    const { hits, receipts } = await call('knolo_search', {
      query, imageIds: ['files']
    });
    assert.equal(receipts.length, 1);
    const [receipt] = receipts;
    assert.equal(receipt.stateRoot, pin.stateRoot);
    assert.equal(receipt.imageId, 'files');
    assert.match(receipt.receiptId, /^qr_/);
    assert.match(receipt.resultRoot, rootPattern);
    assert.match(receipt.planRoot, rootPattern);
    const keys = [];
    for (const hit of hits) {
      const { objectId, imageId, stateRoot } = hit;
      assert.equal(imageId, 'files');
      assert.equal(stateRoot, pin.stateRoot);
      for (const field of ['receiptId', 'resultRoot', 'planRoot']) {
        assert.equal(hit[field], receipt[field]);
      }
      if (!objects.has(objectId)) {
        const page = await call('knolo_get', { objectId, imageId, stateRoot });
        assert.equal(page.objectId, objectId);
        assert.equal(page.stateRoot, stateRoot);
        assert.equal(page.start, 0);
        assert.equal(page.end, Buffer.byteLength(page.content));
        const chapter = chapters.find(chapter => chapter.content === page.content);
        assert.ok(chapter, 'Unrecognized or incomplete playbook text');
        objects.set(objectId, chapter.key);
      }
      keys.push(objects.get(objectId));
    }
    assert.equal(new Set(keys).size, keys.length);
    return {
      raw: { top: keys[0] ?? null, hits: keys, match: receipt.match, resultRoot: receipt.resultRoot },
      planRoot: receipt.planRoot
    };
  }
  try {
    const config = join(session, 'mcp.json');
    writeFileSync(config, JSON.stringify({
      agentId: 'changeproof', auditDir: join(session, 'audit'),
      mounts: [{ id: 'files', path: path('evidence/files.v5'), ...pin,
        policyPath: path('evidence/policy.json'), agents: ['changeproof'], principal: 'box:reader' }]
    }));
    await client.connect(new StdioClientTransport({
      command: process.execPath, cwd: session, stderr: 'inherit',
      args: [path(slot + '/bin/knolo-mcp.mjs'), '--config', config]
    }));
    assert.equal(client.getServerVersion().version, version);
    const { results } = await call('knolo_verify', { imageId: 'files' });
    assert.equal(results.length, 1);
    assert.equal(results[0].valid, true);
    assert.equal(results[0].stateRoot, pin.stateRoot);
    assert.equal(results[0].byteSha256, pin.sha256);
    const data = await use(search);
    const objectIds = Object.fromEntries([...objects].map(([id, key]) => [key, id]));
    assert.equal(Object.keys(objectIds).length, objects.size);
    return { ...data, objectIds };
  } finally {
    try { await client.close(); }
    finally { rmSync(session, { recursive: true, force: true }); }
  }
}
