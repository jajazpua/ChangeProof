// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { constants, copyFileSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

// User input cannot choose file names. Resolve the parent first to catch aliases
// of the checked-in evidence folder, including symlinks and directory junctions.
export function guideArgs(args, shipped) {
  const options = [...args];
  const dualJson = options.includes('--dual-json');
  if (dualJson) options.splice(options.indexOf('--dual-json'), 1);
  const [input, action, dest] = options;
  assert.ok(input && !input.startsWith('--') && (options.length === 1 ||
    (options.length === 3 && ['--out', '--check'].includes(action) && dest && !dest.startsWith('--'))),
    'Use guide my-cases.json [--dual-json] [--out new-folder | --check saved-folder]');
  if (!action) return { input, dualJson };
  const path = resolve(dest);
  const folder = join(realpathSync(dirname(path)), basename(path));
  if (action === '--out') {
    const protectedPath = realpathSync(shipped).toLowerCase();
    assert.ok(folder.toLowerCase() !== protectedPath &&
      !folder.toLowerCase().startsWith(protectedPath + sep), 'Cannot write into shipped evidence');
    assert.ok(!lstatSync(folder, { throwIfNoEntry: false }), 'Output folder already exists');
  }
  return { input, action, folder, dualJson };
}

export const receiptName = i => 'lookup-' + String(i + 1).padStart(4, '0') + '.receipt.json';
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function readerSummary({ structured, text, equal }) {
  const status = value => value === 'pass' ? 'Pass' : 'Fail';
  return `<ul>
    <li>Structured client <strong>${status(structured)}</strong></li>
    <li>Text JSON client <strong>${status(text)}</strong></li>
    <li>Decoded JSON <strong>${equal ? 'Matches' : 'Differs'}</strong></li>
  </ul>`;
}

function render({ pin, cases, dualJson }) {
  const states = { cpstable: 'Still accepted', cpinvalid: 'Already invalid' };
  const rows = cases.map(({ id, key, tool, detail, query, objectId, content, proof, readers }, i) => `
<section>
  <p class="state ${states[key] ? 'control' : ''}">${i + 1} / ${states[key] || 'Regression'}</p>
  <h2>${escape(id)}</h2>
  <p><code>${escape(tool)}</code> · ${readers ? 'Two JSON clients' : escape(detail)}</p>${readers ? readerSummary(readers) : ''}
  <details open>
    <summary>Knolo lookup for “${escape(query)}”</summary>
    <pre>${escape(content)}</pre>
    <p>Object <code>${escape(objectId)}</code></p>
    <a href="${receiptName(i)}">Verified receipt ${escape(proof.verify.receiptId)}</a>
  </details>
</section>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ChangeProof Replay · Local review</title>
<style>
body{background:#f8f8f3;color:#102c30;font:17px/1.55 system-ui,sans-serif;margin:3rem auto;
max-width:48rem;padding:0 5%;overflow-wrap:anywhere}
section{border-top:1px solid #a6c3bd;margin-top:2em;padding-top:1em}
h1,h2{font:normal 2.2em/1.12 Georgia,serif;margin:.3em 0}
h2{font-size:1.7em}
a,summary,.control{color:#006854}summary{cursor:pointer;font-weight:600}
.state{font-weight:700;color:#ad3721}.state.control{color:#006854}
pre{white-space:pre-wrap;font:inherit;border-left:3px solid #006854;padding-left:1em}
code{font-size:.9em}a{text-underline-offset:.2em}
</style></head><body>
<header>ChangeProof Replay ${dualJson ? 'v3.1 · Dual JSON' : 'v3'}</header><main>
<h1>Local compatibility review</h1>${dualJson ? `
<p>Each client checks the original output schema. The two decoded JSON values must also agree. Input-only rows have no response checks.</p>` : ''}
<p>Replay checked ${cases.length} calls against your snapshots. The receipts verify which playbook sections Knolo returned. Each section uses a parcel example to illustrate the finding.</p>
<a href="review.json">Review data and CLI output</a>
${rows}
</main><footer><p>V5 image SHA-256 <code>${escape(pin.sha256)}</code></p>
<p>State root <code>${escape(pin.stateRoot)}</code></p></footer></body></html>
`;
}

// Assemble everything before creating any output. Exclusive writes also prevent
// accidental replacement if the destination appears while Knolo is running.
export function finishGuide({ action, folder, dualJson }, root, pin, cases) {
  // Preserve the byte format of v3 reviews when no reader mode was requested.
  const data = dualJson ? { version: 2, dualJson: true, pin, cases } : { version: 1, pin, cases };
  const files = {
    'review.json': JSON.stringify(data, null, 2) + '\n',
    'report.html': render(data)
  };
  if (action === '--out') {
    mkdirSync(folder, { mode: 0o700 });
    for (let i = 0; i < cases.length; i++) {
      const name = receiptName(i);
      copyFileSync(join(root, name), join(folder, name), constants.COPYFILE_EXCL);
    }
    for (const [name, body] of Object.entries(files)) {
      writeFileSync(join(folder, name), body, { flag: 'wx', mode: 0o600 });
    }
  } else {
    for (const [name, body] of Object.entries(files)) {
      assert.ok(readFileSync(join(folder, name), 'utf8') === body, name + ' differs from the verified replay');
    }
  }
  console.log(cases.length + ' receipts verified and cited. Local report in ' + join(folder, 'report.html'));
}
