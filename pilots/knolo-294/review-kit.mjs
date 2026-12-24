// SPDX-License-Identifier: Apache-2.0
// Build from Git objects. Check an extracted kit with Node alone.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pilot = 'pilots/knolo-294';
const inputs = ['.gitattributes', '.github/workflows/knolo-replay.yml',
  '.github/workflows/knolo-upgrade.yml', pilot];
const manifest = 'review-manifest.json';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const readJSON = file => JSON.parse(readFileSync(file, 'utf8'));

function quickStart(commit) {
  return [
    '# ChangeProof Replay 3.1 · Knolo #294',
    '',
    'Source commit ' + commit,
    '',
    '1. Before installing packages, run `node pilots/knolo-294/review-kit.mjs check` here with Node 20+.',
    '   Supply the SHA-256 from the GitHub Actions summary as the last argument to check the manifest too.',
    '2. Open [the offline lab](pilots/knolo-294/index.html). Select **Simulate data loss**, then **Verify receipt**.',
    '   Select **Check actual content** to find the missing 379 bytes. **Apply repair** restores all 1,267 bytes.',
    '   This is a simulation. Both recorded servers returned the full text.',
    '3. Compare [the runtime proof](pilots/knolo-294/evidence/runtime/proof.json) with [the seven original proofs](pilots/knolo-294/evidence/proofs.json).',
    '   The kit checks saved evidence. For a fresh CLI check, follow [the local instructions](pilots/knolo-294/README.md#run-locally) and run `npm run verify`.',
    '',
    '[Review guide and v3 video](pilots/knolo-294/review.html) · [Parcel client](pilots/knolo-294/report.html)',
    '',
    '[Apache-2.0](pilots/knolo-294/LICENSE) · [Image pin](pilots/knolo-294/evidence/pin.json)',
    ''
  ].join('\n');
}

function inventory(root, dir = '') {
  const files = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...inventory(root, path));
    else {
      assert.ok(entry.isFile(), 'Unexpected file type: ' + path);
      if (path !== manifest) files.push(path);
    }
  }
  return files.sort();
}

function checkLinks(root, files) {
  const names = new Set(files);
  for (const path of files.filter(name => /\.(md|html)$/.test(name))) {
    const source = readFileSync(join(root, path), 'utf8');
    // Inspect literal targets only. The browser tests exercise generated controls.
    const links = path.endsWith('.md') ? source.matchAll(/\]\(([^)]+)\)/g)
      : source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').matchAll(/\b(?:src|href)="([^"]+)"/gi);
    for (const [, link] of links) {
      if (link.startsWith('https://') || link.startsWith('#')) continue;
      const target = posix.join(posix.dirname(path), link.split('#')[0]);
      assert.ok(names.has(target), path + ': absent local target ' + link);
    }
  }
}

export function check(root, expectedDigest) {
  const file = join(root, manifest);
  const actualDigest = digest(readFileSync(file));
  if (expectedDigest !== undefined) assert.equal(actualDigest, expectedDigest, 'Manifest SHA-256 mismatch');
  const data = readJSON(file);
  assert.equal(data.format, 'changeproof-review-kit-v1');
  assert.match(data.commit, /^[a-f0-9]{40}$/);
  const files = inventory(root);
  assert.deepEqual(files, Object.keys(data.sha256).sort(), 'File inventory mismatch');
  const critical = ['review-kit.mjs', 'package-lock.json', 'regressions/package-lock.json',
    'index.html', 'review.html', 'report.html', 'media/parcel-v3.mp4', 'media/captions.vtt',
    'scenarios.json', 'search/results.json', 'evidence/runtime/content.txt', 'evidence/runtime/receipt.json'];
  for (const required of [...inputs.slice(0, -1), ...critical.map(name => pilot + '/' + name), 'START_HERE.md']) {
    assert.ok(files.includes(required), 'Required file missing: ' + required);
  }
  for (const name of files) {
    assert.equal(digest(readFileSync(join(root, name))), data.sha256[name], 'Changed file: ' + name);
  }
  assert.equal(readFileSync(join(root, 'START_HERE.md'), 'utf8'), quickStart(data.commit),
    'Source commit or review instructions differ');
  const pin = readJSON(join(root, pilot, 'evidence/pin.json'));
  assert.deepEqual(data.pin, pin);
  assert.equal(pin.sha256, data.sha256[pilot + '/evidence/files.v5'], 'V5 image digest mismatch');
  const proofs = readJSON(join(root, pilot, 'evidence/proofs.json'));
  const receipts = files.filter(name => name.endsWith('.receipt.json'));
  assert.equal(receipts.length, 7);
  assert.equal(Object.keys(proofs).length, receipts.length);
  const lookups = readJSON(join(root, pilot, 'evidence/lookups.json'));
  assert.equal(lookups.length, 7);
  const ids = new Set();
  const runtime = readJSON(join(root, pilot, 'evidence/runtime/proof.json'));
  const checks = lookups.map(({id, query}) => [id + '.receipt.json', query, proofs[id]]);
  checks.push(['runtime/receipt.json', 'runtime chain', runtime]);
  for (const [name, query, proof] of checks) {
    const path = pilot + '/evidence/' + name;
    assert.ok(files.includes(path), 'Missing receipt: ' + name);
    const bundle = readJSON(join(root, path));
    assert.equal(bundle.receipt.query, query, 'Unexpected query for ' + name);
    assert.equal(proof.cite.bundleSha256, 'sha256-' + data.sha256[path], 'Citation mismatch for ' + name);
    assert.deepEqual(proof.cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
    assert.deepEqual(bundle.pack, proof.cite.pack);
    assert.equal(proof.verify.ok, true);
    assert.equal(proof.verify.byteSha256, pin.sha256);
    assert.equal(proof.verify.stateRoot, pin.stateRoot);
    assert.equal(proof.verify.receiptId, bundle.receipt.receiptId);
    ids.add(proof.verify.receiptId);
  }
  assert.equal(ids.size, 8);
  checkLinks(root, files);
  return { commit: data.commit, files: files.length, receipts: ids.size, manifestSha256: actualDigest };
}

export function build(repo, dest) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, maxBuffer: 16 * 1024 * 1024 });
  const commit = git('rev-parse', 'HEAD').toString().trim();
  if (process.env.GITHUB_SHA) assert.equal(commit, process.env.GITHUB_SHA, 'Checkout differs from CI SHA');
  const entries = git('ls-tree', '-rz', commit, '--', ...inputs).toString().split('\0').filter(Boolean);
  mkdirSync(dest);
  const sha256 = {};
  for (const entry of entries) {
    const match = /^100(?:644|755) blob ([0-9a-f]{40})\t([a-zA-Z0-9_.\/-]+)$/.exec(entry);
    assert.ok(match, 'Expected an ordinary source file: ' + entry);
    const [, blob, path] = match;
    assert.ok(!path.split('/').some(s => ['.', '..', 'node_modules', 'my-review', 'build'].includes(s)), path);
    const bytes = git('cat-file', 'blob', blob);
    const target = join(dest, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes, { flag: 'wx' });
    sha256[path] = digest(bytes);
  }
  const start = quickStart(commit);
  writeFileSync(join(dest, 'START_HERE.md'), start, { flag: 'wx' });
  sha256['START_HERE.md'] = digest(start);
  const pin = readJSON(join(dest, pilot, 'evidence/pin.json'));
  const data = { format: 'changeproof-review-kit-v1', commit, pin, sha256 };
  writeFileSync(join(dest, manifest), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  return check(dest);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const [mode, arg, ...extra] = process.argv.slice(2);
  assert.ok(!extra.length && (mode === 'check' || (mode === 'build' && arg)),
    'Usage: node review-kit.mjs build NEW_DIRECTORY | check [MANIFEST_SHA256]');
  const result = mode === 'build' ? build(root, resolve(arg)) : check(root, arg);
  console.log(JSON.stringify(result, null, 2));
  if (mode === 'build' && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      '### Review kit · ' + result.commit.slice(0, 8),
      '',
      'Checked ' + result.files + ' files against `review-manifest.json`.',
      'Matched ' + result.receipts + ' saved receipt bundles to their citations and the image pin.',
      'After extraction, open `START_HERE.md` or `pilots/knolo-294/index.html`.',
      '',
      'Verify the clean directory before npm installation with Node 20+.',
      '',
      '`node pilots/knolo-294/review-kit.mjs check ' + result.manifestSha256 + '`',
      ''
    ].join('\n'));
  }
}
