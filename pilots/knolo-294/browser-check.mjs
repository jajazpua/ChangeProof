// SPDX-License-Identifier: Apache-2.0
// No web server, testing library or network dependency. Chrome is preinstalled
// on GitHub's Ubuntu runner. The isolated frames load the actual offline report.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function inspect(frame) {
  const doc = frame.contentDocument;
  const $ = selector => doc.querySelector(selector);
  const require = (condition, name) => { if (!condition) throw Error(name); };
  const fits = () => require(doc.documentElement.scrollWidth <= frame.clientWidth + 1, 'horizontal overflow');
  const check = (stage, expected) => {
    require($('#' + stage).checked, stage + ' selection');
    require($('#trace-' + stage).offsetHeight > 0, stage + ' hidden');
    require($('#trace-' + stage + ' .client-output').textContent === expected, stage + ' value');
    fits();
  };
  check('candidate', 'TypeError');
  $('#apply').click();
  check('repair', 'PENDING');
  $('#before').click();
  check('before', 'PENDING');
  $('#apply').click();
  check('candidate', 'TypeError');
  $('[data-filter="control"]').click();
  require(doc.querySelectorAll('#list details:not([hidden])').length === 2, 'control count');
  $('#advice').click();
  const item = $('#pending-eta');
  require(item.open && !item.hidden && item.querySelector('blockquote').textContent.includes('Never invent'), 'guidance');
  require(item.querySelector('[download]').getAttribute('href') === 'evidence/pending-eta.receipt.json', 'receipt');
  fits();
  $('#expand').click();
  require(doc.querySelectorAll('#list details[open]').length === 7, 'expand all');
  fits();
  $('#expand').click();
  require(!$('#list details[open]'), 'collapse all');
  $('#sample button').click();
  require($('#out').textContent.includes('TypeError'), 'null');
  $('#restore').click();
  require($('#out').textContent.includes('PENDING'), 'repair');
  for (const [value, expected] of [['{', 'Invalid JSON'], ['{"eta":3}', 'rejected'],
    ['{"eta":"ready"}', 'READY'], ['{"eta":"<i>"}', '<I>']]) {
    $('#reply').value = value;
    $('#sample button').click();
    require($('#out').textContent.includes(expected) && !$('#out i'), 'JSON test ' + value);
  }
  fits();
}

const report = readFileSync(new URL('report.html', import.meta.url), 'utf8');
const html = `<!doctype html><meta charset="utf-8"><title>Browser checks</title>
<body><h1>Replay browser checks</h1><pre id="log"></pre>
<script>
const inspect = ${inspect.toString()};
const log = document.getElementById('log');
for (const [w,h] of [[390,844],[1440,900]]) {
  const frame = document.createElement('iframe');
  frame.width = w;
  frame.height = h;
  frame.onload = () => {
    try {
      inspect(frame);
      log.textContent += w + ' passed\\n';
      document.body.setAttribute('data-ok-' + w, 'yes');
    } catch(e) { log.textContent += w + ' failed ' + e.message + '\\n'; }
  };
  frame.srcdoc = ${JSON.stringify(report).replaceAll('<', '\\u003c')};
  document.body.append(frame);
}
</script>`;

if (process.argv[2] === '--write' && process.argv[3]) {
  writeFileSync(process.argv[3], html);
} else {
  const root = mkdtempSync(join(tmpdir(), 'replay-browser-'));
  try {
    const page = join(root, 'test.html');
    writeFileSync(page, html);
    const proc = spawnSync(process.env.CHROME_BIN || 'google-chrome', [
      '--headless', '--disable-background-networking', '--no-first-run',
      '--user-data-dir=' + join(root, 'profile'), '--virtual-time-budget=3000',
      '--dump-dom', pathToFileURL(page).href
    ], { timeout: 60000, maxBuffer: 4000000, encoding: 'utf8' });
    assert.ifError(proc.error);
    assert.equal(proc.status, 0, proc.stderr);
    const summary = proc.stdout.match(/<pre id="log">([^<]*)</)?.[1] || 'Missing browser report';
    console.log(summary);
    const body = proc.stdout.match(/<body[^>]*>/)?.[0] || '';
    for (const width of [390, 1440]) assert.ok(body.includes('data-ok-' + width + '="yes"'), summary);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  }
}
