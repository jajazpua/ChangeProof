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
  // Use the last nonempty line, even when a section has three paragraphs.
  const last = start + section.split('\n').length - 1;
  const quote = lines[last].trimEnd();
  assert.ok(last > start && quote && section.endsWith(quote));
  return { start: start + 1, end: limit, section, quote, line: last + 1 };
}

export function sectionContent(key) {
  const { start, end, section } = excerpt(key);
  return 'source: notes/playbook.md\nlocator: lines ' + start + '-' + end + '\n\n' + section;
}

export function checkSection(key, content) {
  assert.equal(content, sectionContent(key),
    'Knolo returned different content or source lines for ' + key);
}
