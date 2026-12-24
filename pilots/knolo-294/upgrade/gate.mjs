// SPDX-License-Identifier: Apache-2.0
// Only the two npm release coordinates come from the caller's lockfiles.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const pilot = fileURLToPath(new URL('../', import.meta.url));
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const server = '@knolo/mcp';
const candidate = 'knolo-mcp-candidate';
const aliases = ['knolo-mcp-baseline', candidate];
const moduleName = name => 'node_modules/' + name;
const stages = new Set(['input', 'reply']);

export function release(lock, key = server) {
  if (![2, 3].includes(lock?.lockfileVersion)) throw Error('Use an npm v2 or v3 package lock');
  const item = lock.packages?.[moduleName(key)];
  const { version, resolved, integrity } = item ?? {};
  if (!item || item.link || (item.name ?? key) !== server ||
      !/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version) || typeof version !== 'string' ||
      resolved !== 'https://registry.npmjs.org/@knolo/mcp/-/mcp-' + version + '.tgz' ||
      typeof integrity !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) {
    throw Error('Expected a locked public @knolo/mcp release with npm integrity');
  }
  return { version, resolved, integrity };
}

export function select(base, head, allowExample = false) {
  const before = release(base);
  const after = release(head);
  if (before.version === after.version && before.integrity !== after.integrity) {
    throw Error('Same version has different integrity');
  }
  if (allowExample && before.version === after.version) {
    return { mode: 'locked-example', before, after: release(head, candidate) };
  }
  return { mode: before.version === after.version ? 'same-version' : 'lock-change', before, after };
}

// Build an isolated install with the runner's dependency graph, not the PR's.
export function install(root, pair) {
  const lock = read(join(pilot, 'package-lock.json'));
  const pkg = read(join(pilot, 'package.json'));
  const model = lock.packages[moduleName(server)];
  const targets = [pair.before, pair.after];
  for (const [i, name] of aliases.entries()) {
    const version = 'npm:' + server + '@' + targets[i].version;
    pkg.dependencies[name] = version;
    lock.packages[''].dependencies[name] = version;
    lock.packages[moduleName(name)] = { ...model, name: server, ...targets[i] };
  }
  writeFileSync(join(root, 'package.json'), JSON.stringify(pkg));
  writeFileSync(join(root, 'package-lock.json'), JSON.stringify(lock));
  const windows = process.platform === 'win32';
  const result = spawnSync(windows ? 'npm.cmd' : 'npm',
    ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--registry=https://registry.npmjs.org/'],
    { cwd: root, shell: windows, encoding: 'utf8', timeout: 120000 });
  if (result.status !== 0) {
    const code = result.stderr?.match(/npm (?:error|ERR!) code ([A-Z0-9_]+)/)?.[1];
    throw Error('Isolated npm ci failed' + (code ? ' (' + code + ')' : ''));
  }
  const folders = aliases.map(name => join(root, moduleName(name)));
  for (const [i, folder] of folders.entries()) {
    const installed = read(join(folder, 'package.json'));
    if (installed.name !== server || installed.version !== targets[i].version ||
        !isDeepStrictEqual(installed.dependencies, model.dependencies) ||
        installed.optionalDependencies || installed.peerDependencies) {
      throw Error('Release or dependency requirements differ from the pinned runner. Review the lock first');
    }
  }
  mkdirSync(join(root, 'evidence'));
  for (const name of [
    'compare.mjs', 'replay.mjs', 'integrity-core.mjs', 'excerpts.mjs', 'playbook.md',
    'evidence/files.v5', 'evidence/pin.json', 'evidence/policy.json'
  ]) {
    copyFileSync(join(pilot, name), join(root, name));
  }
  return folders;
}

const finish = (report, status, exitCode, detail) => ({ ...report, status, exitCode, detail });
const error = (report, detail) => finish(report, 'error', 2, detail);

export async function check(root, folders, pair) {
  const { probe, compareSamples } = await import(pathToFileURL(join(root, 'compare.mjs')));
  const report = { ...pair, pin: read(join(root, 'evidence/pin.json')) };
  let first;
  let phase = 'initialize';
  let tool;
  const progress = (stage, name) => { phase = stage; tool = name; };
  try {
    first = await probe(folders[0], undefined, progress);
  } catch {
    return error({ ...report, side: 'baseline', phase, tool }, 'Baseline did not complete all four calls');
  }
  phase = 'initialize';
  tool = undefined;
  let second;
  try {
    second = await probe(folders[1], first.cases, progress);
  } catch (cause) {
    const at = { ...report, side: 'candidate', phase, tool };
    if (phase === 'reply' && cause.code === 'RUNTIME_CONTENT_DIFFERS') {
      const runtime = { ...cause.lengths, exactContent: false, receiptVerified: tool === 'knolo_get' };
      return finish({ ...at, runtime }, 'regression', 1,
        'Candidate content differed from the complete runtime guide');
    }
    if (stages.has(phase) && ['AssertionError', 'TypeError', 'SyntaxError'].includes(cause.name)) {
      return finish(at, 'regression', 1, phase === 'input'
        ? 'Candidate changed the next request built from previous replies'
        : 'Candidate reply failed the frozen reader or the text/structured comparison');
    }
    return error(at, 'Candidate setup, transport or execution failed');
  }
  try {
    const comparison = compareSamples(first, second);
    const runtime = [first, second].map(({ runtime: { measured, search } }) => ({
      ...measured, exactContent: true, receiptVerified: search.proof.verify.ok,
      objectId: search.objectId, resultRoot: search.resultRoot
    }));
    return finish({ ...report, ...comparison, runtime }, 'pass', 0,
      'Both releases passed four sampled calls each with verified receipts and complete guide text');
  } catch (cause) {
    if (cause.name === 'AssertionError' && /rejected a previously valid input/.test(cause.message)) {
      return finish({ ...report, phase: 'catalog' }, 'regression', 1, 'Candidate catalog rejected a frozen input');
    }
    return error({ ...report, phase: 'catalog' }, 'Could not compare catalogs');
  }
}

export async function run(before, after, allowExample) {
  let root, pair;
  try {
    pair = select(read(before), read(after), allowExample);
    root = mkdtempSync(join(tmpdir(), 'changeproof-upgrade-'));
    const folders = install(root, pair);
    return await check(root, folders, pair);
  } catch (cause) {
    // Keep CI summaries and outputs independent of untrusted input text.
    const known = /^(Use an npm|Expected a locked|Same version|Isolated npm|Release or dependency)/;
    return error({ ...pair, phase: pair ? 'install' : 'lock' },
      known.test(cause.message) ? cause.message : 'Could not read lock or prepare isolated replay');
  } finally {
    if (root) rmSync(root, { force: true, recursive: true });
  }
}
