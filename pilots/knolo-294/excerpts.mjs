// SPDX-License-Identifier: Apache-2.0
// The portable report quotes the same bytes fetched by knolo_get in the live test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lines = readFileSync(new URL('./playbook.md', import.meta.url), 'utf8').split('\n');

export function excerpt(key) {
  const start = lines.findIndex(line => line.startsWith('## ' + key + ' '));
  assert.ok(start >= 0, 'No playbook entry for ' + key);
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  const limit = end < 0 ? lines.length : end;
  const section = lines.slice(start, limit).join('\n').trimEnd();
  const quote = lines[start + 4];
  assert.ok(quote && section.endsWith(quote));
  return { start: start + 1, end: limit, section, quote, line: start + 5 };
}

export function checkSection(key, content) {
  const { start, end, section } = excerpt(key);
  assert.equal(content, 'source: notes/playbook.md\nlocator: lines ' + start + '-' + end + '\n\n' + section,
    'Knolo returned different content or source lines for ' + key);
}
