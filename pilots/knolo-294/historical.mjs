// SPDX-License-Identifier: Apache-2.0
// Independent replay of hamedv94's Knolo fix #255. See historical.md for pins and NOTICE.
// Only the second, temporary tools copy changes. Never modify the installed package.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = fileURLToPath(new URL('.', import.meta.url));
const installed = join(here, 'node_modules', '@knolo');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => readFileSync(path, 'utf8');
const oldLine = "const decoder = new TextDecoder('utf-8', { fatal: true });";
const newLine = "const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });";
const toolsPath = join('tools', 'dist', 'index.js');
const source = read(join(installed, toolsPath));
assert.equal(sha256(source), '0741107d79897ba47021f228aa11333016fc0ce5dbcdc8121de904327619bef5');
assert.equal(source.split(oldLine).length, 2);
for (const [name, version] of [['tools', '0.2.2'], ['mcp', '0.2.4'], ['core', '6.2.4']]) {
  assert.equal(JSON.parse(read(join(installed, name, 'package.json'))).version, version);
}

// Both objects split at byte 17. The second U+FEFF is inside the object.
const cases = [
  { query: 'parcel', pages: ['\uFEFFParcel café: ', '\uFEFF30 days.'] },
  { query: 'letter', pages: ['My letter café: ', '30 days.'] }
];
const pageSize = Buffer.byteLength(cases[0].pages[0]);
const policy = {
  version: 1, default: 'deny',
  rules: ['query', 'read'].map(action => ({
    effect: 'allow', action, principal: 'mcp:reader', kind: 'chunk'
  }))
};
const image = createKnowledgeImageV5({
  policy,
  objects: cases.map(({ pages }) => ({
    kind: 'chunk', bytes: new TextEncoder().encode(pages.join('')), meta: { namespace: 'demo' }
  }))
});
const pin = { sha256: sha256(image.bytes), stateRoot: image.stateRoot };

async function run(root, patched) {
  const modules = join(root, 'node_modules', '@knolo');
  if (patched) {
    for (const pkg of ['mcp', 'tools']) {
      cpSync(join(installed, pkg), join(modules, pkg), { recursive: true });
    }
    writeFileSync(join(modules, toolsPath), source.replace(oldLine, newLine));
  }
  const config = join(root, 'config.json');
  writeFileSync(config, JSON.stringify({
    agentId: 'demo', maxExcerptBytes: pageSize,
    auditDir: join(root, patched ? 'after' : 'before'),
    mounts: [{
      id: 'fixture', ...pin, agents: ['demo'], principal: 'mcp:reader',
      path: join(root, 'fixture.v5'), policyPath: join(root, 'policy.json')
    }]
  }));
  const cli = join(patched ? modules : installed, 'mcp', 'bin', 'knolo-mcp.mjs');
  const client = new Client({ name: 'changeproof-255', version: '3.0.0' });
  async function call(name, args) {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, name + ' failed: ' + JSON.stringify(r.content));
    assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent);
    return r.structuredContent;
  }
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [cli, '--config', config], cwd: root
    }));
    const result = {};
    for (const { query, pages } of cases) {
      const bytes = Buffer.from(pages.join(''));
      assert.equal(Buffer.byteLength(pages[0]), pageSize);
      const { hits } = await call('knolo_search', { query, imageIds: ['fixture'] });
      assert.equal(hits.length, 1);
      const [hit] = hits;
      const { imageId, objectId, stateRoot, end } = hit;
      assert.equal(imageId, 'fixture');
      assert.equal(stateRoot, pin.stateRoot);
      const next = await call('knolo_get', { imageId, objectId, stateRoot, start: end });
      assert.equal(next.objectId, objectId);
      assert.equal(next.stateRoot, stateRoot);
      assert.deepEqual([hit.start, hit.end, next.start, next.end], [0, pageSize, pageSize, bytes.length]);
      const returned = [hit.excerpt, next.content];
      const matches = returned.map((text, i) => Buffer.from(text).equals(Buffer.from(pages[i])));
      const expectedLoss = query === 'parcel' && !patched;
      assert.deepEqual(returned, expectedLoss ? pages.map(s => s.slice(1)) : pages);
      assert.deepEqual(matches, [!expectedLoss, !expectedLoss]);
      const joined = Buffer.from(returned.join(''));
      assert.equal(joined.equals(bytes), !expectedLoss);
      result[query] = {
        offsets: [0, hit.end, next.end], sourceBytes: bytes.length,
        returnedBytes: joined.length, exactPages: matches, exactObject: joined.equals(bytes)
      };
    }
    return result;
  } finally {
    await client.close();
  }
}

// A private sibling allows stock JS module lookup on Windows, Linux and macOS.
const root = mkdtempSync(join(here, '.case255-'));
try {
  writeFileSync(join(root, 'fixture.v5'), image.bytes);
  writeFileSync(join(root, 'policy.json'), JSON.stringify(policy));
  const before = await run(root, false);
  const after = await run(root, true);
  assert.deepEqual(before.letter, after.letter);
  assert.equal(sha256(read(join(installed, toolsPath))), sha256(source));
  const measured = { pin, before, after };
  console.log(JSON.stringify(measured, null, 2));
  assert.deepEqual(measured, JSON.parse(read(join(here, 'historical.json'))));
} finally {
  rmSync(root, { force: true, recursive: true, maxRetries: 3 });
}
