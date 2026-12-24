// SPDX-License-Identifier: Apache-2.0
// Compare published stdio servers with the same image and the same client.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { replay } from './replay.mjs';
import { checkContent, exportSearch, expectedBytes, query } from './integrity-core.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const evidence = join(here, 'evidence');
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const pin = json(join(evidence, 'pin.json'));

export async function probe(folder, frozen, progress = () => {}) {
  const root = mkdtempSync(join(tmpdir(), 'knolo-probe-'));
  const client = new Client({ name: 'changeproof', version: '3.1.0' });
  const cases = [];
  try {
    const path = join(root, 'mcp.json');
    const mount = {
      id: 'files', ...pin, path: join(evidence, 'files.v5'),
      policyPath: join(evidence, 'policy.json'), agents: ['changeproof'], principal: 'box:reader'
    };
    writeFileSync(path, JSON.stringify({
      agentId: 'changeproof', auditDir: join(root, 'audit'), mounts: [mount]
    }));
    const pkg = json(join(folder, 'package.json'));
    assert.equal(pkg.name, '@knolo/mcp');
    await client.connect(new StdioClientTransport({
      command: process.execPath, cwd: root, args: [join(folder, 'bin/knolo-mcp.mjs'), '--config', path]
    }));
    const catalog = await client.listTools();
    const call = async (name, args) => {
      progress('input', name);
      const params = { name, arguments: args };
      if (frozen) assert.deepEqual(params, frozen[cases.length].call.params, 'caller inputs drifted');
      const call = { jsonrpc: '2.0', method: 'tools/call', id: cases.length + 1, params };
      progress('call', name);
      const result = await client.callTool(params);
      progress('reply', name);
      assert.ok(!result.isError, name + ' failed on ' + pkg.version);
      assert.equal(result.content[0].type, 'text');
      const value = JSON.parse(result.content[0].text);
      assert.deepEqual(value, result.structuredContent, name + ': text and typed readers disagree');
      cases.push({ id: name, call });
      return value;
    };

    const { mounts } = await call('knolo_status', {});
    assert.equal(mounts[0].stateRoot, pin.stateRoot);
    assert.equal(mounts[0].imageId, mount.id);
    const { hits, receipts } = await call('knolo_search', {
      query, imageIds: [mounts[0].imageId]
    });
    assert.equal(hits.length, 1);
    const { imageId, objectId, stateRoot, receiptId } = hits[0];
    assert.equal(stateRoot, pin.stateRoot);
    assert.equal(imageId, mount.id);
    assert.match(receiptId, /^qr_/);
    assert.equal(receiptId, receipts[0].receiptId);
    assert.equal(hits[0].start, 0);
    assert.equal(hits[0].end, expectedBytes);
    assert.equal(receipts[0].resultRoot, hits[0].resultRoot);
    checkContent(hits[0].excerpt);
    // Export while the server's private audit directory still exists.
    progress('receipt', 'knolo_search');
    const search = exportSearch(root, path, hits[0]);
    const result = await call('knolo_get', { imageId, objectId, stateRoot });
    assert.equal(result.objectId, objectId);
    assert.equal(result.stateRoot, stateRoot);
    assert.equal(result.imageId, imageId);
    const measured = checkContent(result.content);
    assert.equal(result.start, 0);
    assert.equal(result.end, measured.bytes);
    const { results } = await call('knolo_verify', { imageId });
    assert.equal(results[0].valid, true);
    assert.equal(results[0].stateRoot, pin.stateRoot);
    assert.equal(results[0].byteSha256, pin.sha256);
    progress('finish', 'knolo_verify');
    const runtime = { search, content: result.content, measured };
    return { version: pkg.version, catalog, cases, runtime };
  } finally {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  }
}

export async function compare() {
  const first = await probe(join(here, 'node_modules/@knolo/mcp'));
  const second = await probe(join(here, 'node_modules/knolo-mcp-candidate'), first.cases);
  return compareSamples(first, second);
}

export function compareSamples(first, second) {
  const catalogs = [first.catalog, second.catalog];
  const findings = replay({ before: first.catalog, after: second.catalog, cases: first.cases });
  const tools = findings.map(({ tool: name, key }) => {
    assert.equal(key, 'cpstable', name + ' rejected a previously valid input');
    const versions = catalogs.map(c => c.tools.find(t => t.name === name));
    return {
      name, passed: [true, true], inputUnchanged: isDeepStrictEqual(...versions.map(t => t.inputSchema)),
      declaresOutput: versions.map(t => Object.hasOwn(t, 'outputSchema'))
    };
  });
  return {
    versions: [first.version, second.version], tools,
    catalogUnchanged: isDeepStrictEqual(...catalogs)
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(await compare(), null, 2));
}
