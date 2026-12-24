// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { checkSection, excerpt } from './excerpts.mjs';
import { legacyReader } from './reader.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('report.html');

test('offline report embeds the real reader and all local targets exist', () => {
  const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  new Script(script);
  assert.ok(script.includes(legacyReader.toString()));
  assert.match(html, /default-src 'none'/);
  for (const [, path] of html.matchAll(/href="([^"]+)"/g)) {
    if (path.startsWith('#')) assert.ok(html.includes('id="' + path.slice(1) + '"'), path);
    else if (!path.startsWith('https://')) assert.ok(existsSync(new URL(path, import.meta.url)), path);
  }
});

test('report quotes the relevant playbook line for every receipt', () => {
  const { receipts } = JSON.parse(read('evidence/results.json'));
  assert.equal(receipts.length, 7);
  for (const {id, key, objectId} of receipts) {
    const item = html.split('<details id="' + id + '"')[1].split('</details>')[0];
    const { quote, line } = excerpt(key);
    assert.ok(item.includes('line ' + line + '</h3>'));
    assert.ok(item.includes(objectId));
    assert.ok(item.includes('receipt verify evidence/' + id + '.receipt.json'));
    const decoded = item.match(/<blockquote>(.+?)<\/blockquote>/)[1]
      .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>').replaceAll('&amp;', '&');
    assert.equal(decoded, quote);
  }
  assert.throws(() => checkSection('cpresult', '## cpresult • unrelated snippet'), /different content/);
});

test('interactive sample contract stays aligned with the status tool', () => {
  const tool = JSON.parse(read('cases.json')).after.tools.find(t => t.name === 'status');
  assert.deepEqual(tool.outputSchema, {
    type: 'object', required: ['eta'], additionalProperties: false,
    properties: { eta: { type: ['string', 'null'] } }
  });
  assert.equal(legacyReader({eta:'pending'}), 'PENDING');
  assert.throws(() => legacyReader({eta:null}), TypeError);
});
