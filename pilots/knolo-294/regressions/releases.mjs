// SPDX-License-Identifier: Apache-2.0
// Independent black-box observations. See README.md for the three upstream fixes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = fileURLToPath(new URL('.', import.meta.url));
const local = (...parts) => join(here, 'node_modules', ...parts);
const read = file => readFileSync(file, 'utf8');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const parcel = '📦';
// Store UTF-16 units rather than an unpaired surrogate in the evidence file.
const units = text => text.split('').map(unit => unit.charCodeAt(0).toString(16).toUpperCase());
const positions = [198, 199, 200];
const prefix = length => 'parcel route '.padEnd(length, 'x');
const query = 'FROM chunk SEARCH "parcel" LIMIT 3';
const principal = 'mcp:reader';
const policy = {
  version: 1, default: 'deny',
  rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal, kind: 'chunk' }))
};
const image = createKnowledgeImageV5({
  policy,
  objects: positions.map(n => ({
    kind: 'chunk', meta: { source: 'label-' + n },
    bytes: new TextEncoder().encode(prefix(n) + parcel + ' in transit')
  }))
});
const pin = { sha256: digest(image.bytes), stateRoot: image.stateRoot };

function checkPackage(folder, name, version) {
  const pkg = JSON.parse(read(local(folder, 'package.json')));
  assert.deepEqual([pkg.name, pkg.version], [name, version]);
}

function run(root, bin, args, expectedError) {
  const child = spawnSync(process.execPath, [bin, ...args], {
    cwd: root, encoding: 'utf8', timeout: 30000, windowsHide: true, input: ''
  });
  if (child.error) throw child.error;
  assert.equal(child.signal, null);
  assert.equal(child.status, expectedError ? 1 : 0, bin + ' ' + args.join(' ') + '\n' + child.stderr);
  if (expectedError) {
    assert.equal(child.stdout, '');
    assert.equal(child.stderr.trim(), expectedError);
  }
  return { exit: child.status, out: child.stdout, error: child.stderr.trim() };
}

function prepare(root) {
  const mount = {
    id: 'guide', principal, agents: ['desk'], ...pin,
    path: join(root, 'labels.v5'), policyPath: join(root, 'policy.json')
  };
  writeFileSync(mount.path, image.bytes);
  writeFileSync(mount.policyPath, JSON.stringify(policy));
  const config = JSON.stringify({ agentId: 'desk', auditDir: join(root, 'audit'), mounts: [mount] });
  const skill = [
    '---', 'name: parcel-eta', 'description: Check parcel ETAs from the local shipping guide.',
    '---', 'Cite the receipt for every answer. A receipt is an integrity check.', ''
  ];
  for (const variant of ['plain', 'bom']) {
    writeFileSync(join(root, variant + '.json'), (variant === 'bom' ? '\uFEFF' : '') + config);
  }
  for (const ending of ['lf', 'crlf']) {
    mkdirSync(join(root, ending, 'parcel-eta', 'knowledge'), { recursive: true });
    writeFileSync(join(root, ending, 'parcel-eta', 'SKILL.md'), skill.join(ending === 'lf' ? '\n' : '\r\n'));
    writeFileSync(join(root, ending, 'parcel-eta', 'knowledge', 'guide.md'),
      'If the parcel is pending, show a label until its delivery date is known.\n');
  }
}

async function mcp(root, folder, version, config) {
  checkPackage(folder, '@knolo/mcp', version);
  const bin = local(folder, 'bin', 'knolo-mcp.mjs');
  const args = ['--config', join(root, config + '.json')];
  if (version === '0.2.4' && config === 'bom') {
    const { exit, error } = run(root, bin, args, 'knolo-mcp: IMAGE_INVALID: Knolo MCP config is not valid JSON.');
    return { exit, error };
  }
  const client = new Client({ name: 'parcel-desk', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, cwd: root, args: [bin, ...args] }));
    const reply = await client.callTool({ name: 'knolo_status', arguments: {} });
    assert.ok(!reply.isError);
    const body = JSON.parse(reply.content[0].text);
    assert.deepEqual(body, reply.structuredContent);
    assert.equal(body.mounts.length, 1);
    const { imageId, stateRoot } = body.mounts[0];
    assert.equal(imageId, 'guide');
    assert.equal(stateRoot, pin.stateRoot);
    return { method: 'knolo_status', imageId, stateRoot };
  } finally {
    await client.close();
  }
}

function cli(root, folder, version) {
  checkPackage(folder, '@knolo/cli', version);
  const bin = local(folder, 'bin', 'knolo.mjs');
  const invoke = (args, err) => run(root, bin, args, err);
  const old = version === '6.2.11';
  const mount = {};
  for (const variant of ['plain', 'bom']) {
    const name = variant + '.json';
    const file = join(root, name);
    const original = read(file);
    const failure = old && variant === 'bom';
    const { exit, out, error } = invoke(['mount', 'list', '--config', name],
      failure && 'knolo: knolo-mcp.json is invalid JSON. Nothing was written.');
    assert.equal(read(file), original);
    if (failure) mount[variant] = { exit, error };
    else {
      const result = JSON.parse(out);
      assert.equal(result.ok, true);
      assert.equal(result.action, 'list');
      assert.equal(result.mounts.length, 1);
      const { id, sha256, stateRoot } = result.mounts[0];
      assert.deepEqual({ id, sha256, stateRoot }, { id: 'guide', ...pin });
      mount[variant] = { exit, id };
    }
  }
  const skill = {};
  for (const ending of ['lf', 'crlf']) {
    const path = join(ending, 'parcel-eta');
    const original = read(join(root, path, 'SKILL.md'));
    const failure = old && ending === 'crlf';
    const { exit, out, error } = invoke(['skill', 'check', path, '--query', 'parcel', '--json'],
      failure && 'knolo: SKILL_FRONTMATTER: SKILL.md must start with a frontmatter block.');
    assert.equal(read(join(root, path, 'SKILL.md')), original);
    if (failure) skill[ending] = { exit, error };
    else {
      const { ok, name, hits, receiptId } = JSON.parse(out);
      assert.deepEqual([ok, name, hits], [true, 'parcel-eta', 1]);
      assert.match(receiptId, /^sr_/);
      skill[ending] = { exit, name, hits };
    }
  }
  const args = ['query', query, '--pack', 'labels.v5'];
  const json = invoke([...args, '--json']);
  const terminal = invoke(args);
  const { stateRoot, resultRoot, hits } = JSON.parse(json.out);
  assert.equal(stateRoot, pin.stateRoot);
  assert.match(resultRoot, /^sha256-[a-f0-9]{64}$/);
  assert.equal(hits.length, 3);
  const lines = terminal.out.split(/\r?\n/).filter(line => line.startsWith('   snippet: '));
  assert.equal(lines.length, 3);
  const labels = positions.map(n => {
    const index = hits.findIndex(h => h.source === 'label-' + n);
    assert.ok(index >= 0);
    const { snippet } = hits[index];
    const displayed = lines[index].slice('   snippet: '.length);
    const correct = prefix(n) + (n === 198 ? parcel : '');
    const split = old && n === 199;
    assert.equal(snippet, correct + (split ? '\uD83D' : ''));
    assert.equal(displayed, correct + (split ? '\uFFFD' : ''));
    // A round trip through the bytes a UTF-8 consumer actually receives.
    const preserved = Buffer.from(snippet).toString('utf8') === snippet;
    assert.equal(preserved, !split);
    return {
      prefixUnits: n, jsonUnits: snippet.length, utf8RoundTrip: preserved,
      jsonTailUnits: units(snippet.slice(n)), terminalTailUnits: units(displayed.slice(n))
    };
  });
  return {
    mount, skill,
    query: { jsonExit: json.exit, terminalExit: terminal.exit, resultRoot, labels }
  };
}

const report = { core: '6.2.4', tools: '0.2.2', pin, mcp: {}, cli: {} };
checkPackage('@knolo/core', '@knolo/core', report.core);
checkPackage('@knolo/tools', '@knolo/tools', report.tools);
const root = mkdtempSync(join(tmpdir(), 'changeproof releases '));
try {
  prepare(root);
  for (const [folder, version] of [['@knolo/mcp', '0.2.4'], ['mcp-after', '0.2.6']]) {
    report.mcp[version] = {};
    for (const config of ['plain', 'bom']) report.mcp[version][config] = await mcp(root, folder, version, config);
  }
  for (const [folder, version] of [['cli-before', '6.2.11'], ['cli-middle', '6.2.12'], ['cli-after', '6.2.13']]) {
    report.cli[version] = cli(root, folder, version);
  }
  assert.equal(new Set(Object.values(report.cli).map(x => x.query.resultRoot)).size, 1);
  assert.equal(digest(readFileSync(join(root, 'labels.v5'))), pin.sha256);
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 4 });
}
assert.deepEqual(report, JSON.parse(read(join(here, 'evidence.json'))));
console.log(JSON.stringify(report, null, 2));
