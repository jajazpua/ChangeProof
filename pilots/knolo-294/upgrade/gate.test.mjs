// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, install, release, select } from './gate.mjs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const oldSlot = 'node_modules/@knolo/mcp';
const newSlot = 'node_modules/knolo-mcp-candidate';
// Freeze just the two published coordinates from the pilot's original lock.
// The project's direct dependency may later catch up with its candidate alias.
// install() still resolves the environment from the live pilot lock.
const lock = {
  lockfileVersion: 3,
  packages: {
    [oldSlot]: {
      version: '0.2.4',
      resolved: 'https://registry.npmjs.org/@knolo/mcp/-/mcp-0.2.4.tgz',
      integrity: 'sha512-TIaNX8tG+zkIOhJ73ZNFxShjaznim8jvxcMS+bW1TTwkoCskp4esGbFg2sUSDchSlBuTUjK0bYEXQ86abQZ4gQ=='
    },
    [newSlot]: {
      name: '@knolo/mcp',
      version: '0.2.6',
      resolved: 'https://registry.npmjs.org/@knolo/mcp/-/mcp-0.2.6.tgz',
      integrity: 'sha512-2p9QZ53mEyjs56LOasthY93dehW+3m2c6zoIOmmiH08Orp5wx7fYKHvPKw5FVMuiseuVBM4Ye9ybOxZZ1jLrgA=='
    }
  }
};
const head = structuredClone(lock);
head.packages[oldSlot] = { ...head.packages[newSlot] };
const cli = fileURLToPath(new URL('main.mjs', import.meta.url));
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'changeproof test '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a real direct release change takes precedence over the bundled example', () => {
  const pair = select(lock, head, true);
  assert.equal(pair.mode, 'lock-change');
  assert.deepEqual(pair.before, release(lock));
  assert.deepEqual(pair.after, release(lock, 'knolo-mcp-candidate'));
  assert.equal(select(lock, lock).mode, 'same-version');
  assert.equal(select(lock, lock, true).mode, 'locked-example');
  assert.deepEqual(Object.keys(pair.after), ['version', 'resolved', 'integrity']);
});

test('reject unexpected registry, version, lock structure or changed artifact at same version', () => {
  for (const fields of [{ resolved: 'file:../other' }, { version: '^0.2.4' }, { integrity: '' },
    { name: 'example' }, { link: true }, { integrity: head.packages[oldSlot].integrity }]) {
    const copy = structuredClone(lock);
    Object.assign(copy.packages[oldSlot], fields);
    assert.throws(() => select(lock, copy));
  }
  assert.throws(() => release({ lockfileVersion: 1 }));
  assert.throws(() => release({ lockfileVersion: 3, packages: {} }));
});

function invoke(dir, path) {
  const lockPath = join(dir, 'baseline lock.json');
  writeFileSync(lockPath, JSON.stringify(lock));
  const env = { ...process.env, GITHUB_OUTPUT: join(dir, 'outputs'), GITHUB_STEP_SUMMARY: join(dir, 'summary') };
  const proc = spawnSync(process.execPath, [cli, lockPath, path], { env, cwd: dir, encoding: 'utf8', timeout: 180000 });
  const report = read(join(dir, 'knolo-upgrade.json'));
  assert.equal(proc.status, report.exitCode, proc.stderr);
  assert.ok(readFileSync(env.GITHUB_OUTPUT, 'utf8').includes('status=' + report.status + '\n'));
  assert.ok(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8').includes('Exit code: ' + proc.status));
  return report;
}

test('invalid lock returns 2 and machine-readable feedback', t => {
  const dir = temp(t);
  const report = invoke(dir, join(dir, 'absent.json'));
  assert.equal(report.exitCode, 2);
  assert.equal(report.status, 'error');
  assert.equal(report.phase, 'lock');
});

test('a direct npm lock change runs eight real calls and publishes JSON, summary and outputs', t => {
  const dir = temp(t);
  const path = join(dir, 'proposed lock.json');
  writeFileSync(path, JSON.stringify(head));
  const report = invoke(dir, path);
  assert.equal(report.exitCode, 0);
  assert.equal(report.mode, 'lock-change');
  assert.deepEqual(report.versions, [release(lock).version, release(head).version]);
  assert.deepEqual(report.tools.map(tool => tool.name), ['knolo_status', 'knolo_search', 'knolo_get', 'knolo_verify']);
  for (const tool of report.tools) assert.deepEqual(tool.passed, [true, true]);
  assert.equal(report.runtime.length, 2);
  for (const check of report.runtime) {
    assert.equal(check.bytes, 1267);
    assert.equal(check.exactContent, true);
    assert.equal(check.receiptVerified, true);
  }
  assert.equal(report.runtime[0].sha256, report.runtime[1].sha256);
});

test('a deliberately inconsistent stdio reply is a regression, a failed startup is an error, restoring the package passes', async t => {
  const root = temp(t);
  const pair = select(lock, head);
  const folders = install(root, pair);
  const entry = join(folders[1], 'bin', 'knolo-mcp.mjs');
  const original = readFileSync(entry);
  // Only this test's disposable copy is replaced. No change to npm cache or evidence.
  writeFileSync(entry, `
    import { McpServer } from '@modelcontextprotocol/server';
    import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
    const server = new McpServer({ name: 'synthetic-control', version: '1.0.0' });
    server.registerTool('knolo_status', { description: 'test only' }, async () => ({
      content: [{ type: 'text', text: '{}' }], structuredContent: { mounts: [] }
    }));
    await server.connect(new StdioServerTransport());
  `);
  const bad = await check(root, folders, pair);
  assert.deepEqual([bad.status, bad.exitCode, bad.side, bad.phase, bad.tool],
    ['regression', 1, 'candidate', 'reply', 'knolo_status']);
  writeFileSync(entry, 'process.exit(1);');
  const startup = await check(root, folders, pair);
  assert.deepEqual([startup.status, startup.exitCode], ['error', 2]);
  const brokenBaseline = await check(root, folders.slice().reverse(), pair);
  assert.deepEqual([brokenBaseline.status, brokenBaseline.exitCode, brokenBaseline.side], ['error', 2, 'baseline']);
  writeFileSync(entry, original);
  const repaired = await check(root, folders, pair);
  assert.deepEqual([repaired.status, repaired.exitCode], ['pass', 0]);
  console.log('Synthetic reply 1, startup 2, baseline error 2, restored real server 0');
});

test('matching text and structured replies can both lose a paragraph after a verified search', async t => {
  const root = temp(t);
  const pair = select(lock, head);
  const folders = install(root, pair);
  // Use the same isolated SDK instance as the gate. Models and servers stay untouched.
  const fixture = join(root, 'client.mjs');
  writeFileSync(fixture, "export { Client } from '@modelcontextprotocol/client';\n");
  const { Client } = await import(pathToFileURL(fixture).href);
  const call = Client.prototype.callTool;
  let reads = 0;
  const spy = t.mock.method(Client.prototype, 'callTool', async function (params, ...rest) {
    const reply = await call.call(this, params, ...rest);
    if (params.name !== 'knolo_get' || ++reads !== 2) return reply;
    const body = reply.structuredContent.content;
    const content = body.slice(0, body.lastIndexOf('\n\n'));
    assert.match(content, /## cpknolo /);
    const shortened = { ...reply.structuredContent, content };
    return { ...reply, structuredContent: shortened, content: [{ type: 'text', text: JSON.stringify(shortened) }] };
  });
  const result = await check(root, folders, pair);
  spy.mock.restore();
  assert.equal(reads, 2);
  assert.deepEqual([result.status, result.exitCode, result.side, result.phase, result.tool],
    ['regression', 1, 'candidate', 'reply', 'knolo_get']);
  assert.deepEqual(result.runtime,
    { expectedBytes: 1267, actualBytes: 888, exactContent: false, receiptVerified: true });
  console.log('Simulated loss after a verified lookup: 888/1267 bytes, both channels equal, exit 1');
});
