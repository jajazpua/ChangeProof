// SPDX-License-Identifier: Apache-2.0
// Reproduce the standalone runtime receipt without changing any saved evidence.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { probe } from './compare.mjs';
import { checkContent, verifyBundle } from './integrity-core.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const saved = join(here, 'evidence', 'runtime');

export function verifySaved(dir = saved) {
  const search = verifyBundle(join(dir, 'receipt.json'));
  assert.deepEqual(search.proof, JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8')));
  const bytes = readFileSync(join(dir, 'content.txt'));
  const content = bytes.toString('utf8');
  assert.ok(bytes.equals(Buffer.from(content)), 'invalid UTF-8');
  return { search, content, measured: checkContent(content) };
}

function writeNew(dir, runtime) {
  mkdirSync(dir); // Never replace an existing receipt or directory.
  writeFileSync(join(dir, 'receipt.json'), runtime.search.raw, { flag: 'wx' });
  writeFileSync(join(dir, 'proof.json'), JSON.stringify(runtime.search.proof, null, 2) + '\n', { flag: 'wx' });
  writeFileSync(join(dir, 'content.txt'), runtime.content, { flag: 'wx' });
}

async function main(args) {
  const create = args[0] === '--out' && args.length === 2;
  if (!create && !(args.length === 1 && args[0] === '--check')) {
    throw Error('Usage: node integrity.mjs --check | --out NEW_DIRECTORY');
  }
  const folder = create ? resolve(args[1]) : saved;
  const run = await probe(join(here, 'node_modules/@knolo/mcp'));
  if (create) writeNew(folder, run.runtime);
  const evidence = verifySaved(folder);
  // Receipt IDs, timestamps and durations can vary across local runs.
  for (const key of ['objectId', 'resultRoot']) {
    assert.equal(evidence.search[key], run.runtime.search[key], key + ' changed');
  }
  assert.equal(evidence.content, run.runtime.content);
  console.log('runtime chain | saved and fresh receipt verify + cite OK | knolo_get ' +
    evidence.measured.bytes + ' UTF-8 bytes match the complete source section');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main(process.argv.slice(2));
}
