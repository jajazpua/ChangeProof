// SPDX-License-Identifier: Apache-2.0
// Reuse the reader in the browser without sending requests or running a server.
import { legacyReader } from './reader.mjs';

export function historicalTable({ before, after }) {
  const result = x => `<td class="${x.exactObject ? 'ok' : 'bad'}">${x.returnedBytes} / ${x.sourceBytes} bytes</td>`;
  return `<section id="history">
  <div class="eyebrow">Historical replay &nbsp; / &nbsp; Knolo #255</div>
  <h2>Two pages lost six bytes.</h2>
  <div class="history-grid"><div>
    <p>A client reads two pages. Both report the correct byte offsets. Both JSON representations agree.
    The decoder still drops a three-byte character (U+FEFF) at the start of each page.</p>
    <p class="note">We ran the same MCP 0.2.4 server twice on a separate test image.
    Only the second run used <a href="https://github.com/HiveForensics-AI/knolo-core/pull/255">hamedv94’s fix</a>
    on a temporary copy of @knolo/tools 0.2.2.</p>
    </div><div><table><thead><tr><th>Input</th><th>Original</th><th>With fix</th></tr></thead>
    <tbody><tr><th>Parcel</th>${result(before.parcel)}${result(after.parcel)}</tr>
    <tr><th>Control</th>${result(before.letter)}${result(after.letter)}</tr></tbody></table>
    <nav class="sources screen"><a href="historical.json" download>Download results</a>
    <a href="historical.md">Reproduce the test</a></nav>
  </div></div></section>`;
}

export const sandbox = `<section class="screen" id="sandbox">
  <div class="eyebrow">Local browser test</div>
  <h2>Try your own reply</h2>
  <p>Paste a sanitized parcel reply or open a JSON file. The new response schema accepts a single
  <code>eta</code> field containing a string or null. Your input stays in this tab.</p>
  <form id="sample">
    <label for="reply">Reply JSON</label>
    <textarea id="reply" spellcheck="false" maxlength="8192" rows="2" autocomplete="off">{"eta":null}</textarea>
    <div class="actions"><button class="primary">Run old client</button>
    <button type="button" id="restore">Use pending</button>
    <label class="choose">Open JSON<input id="localfile" class="sr" type="file" accept=".json,application/json"></label>
    </div><output id="out" for="reply" aria-live="polite"></output>
  </form>
  <p class="note">This checks one parcel reply in JavaScript. For your own MCP tools, use the
  <a href="CUSTOM.md">local CLI</a> to compare two catalogs, save a report and verify each Knolo lookup.</p>
</section>`;

function runInPage() {
  const $ = s => document.querySelector(s);
  const out = $('#out');
  const field = $('#reply');
  const msg = (message, ok = false) => {
    out.textContent = message;
    out.className = ok ? 'ok' : 'bad';
  };
  function run() {
    let obj;
    try { obj = JSON.parse(field.value); }
    catch { return msg('Invalid JSON. Use double quotes around field names.'); }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
        Object.keys(obj).length !== 1 || !Object.hasOwn(obj, 'eta') ||
        !(typeof obj.eta === 'string' || obj.eta === null)) {
      return msg('Schema rejected the reply. Use only eta with a string or null.');
    }
    try {
      const value = legacyReader(obj);
      msg('Schema valid. The client returned ' + JSON.stringify(value) + '.', true);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      msg('Schema valid. The client threw a TypeError because eta is null.');
    }
  }
  $('#sample').addEventListener('submit', e => { e.preventDefault(); run(); });
  field.addEventListener('input', () => { out.textContent = ''; });
  $('#restore').addEventListener('click', () => { field.value = '{"eta":"pending"}'; run(); });
  $('#localfile').addEventListener('change', async e => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    if (file.size > 8192) return msg('Choose a JSON reply of 8 KB or less.');
    try { field.value = await file.text(); run(); }
    catch { msg('Could not open this file. Paste a JSON reply instead.'); }
  });
  const toggle = $('#apply');
  const update = () => {
    const id = $('.console input:checked').id;
    toggle.textContent = id === 'candidate' ? 'Apply repair' : 'Try breaking change';
    const eta = id === 'candidate' ? null : 'pending';
    let value;
    try { value = legacyReader({ eta }); }
    catch (err) { value = err.name; }
    const result = $('#trace-' + id + ' .client-output');
    result.textContent = value;
    $('#announce').textContent = 'Client output ' + value;
  };
  $('.console').addEventListener('change', update);
  toggle.addEventListener('click', () => {
    const next = $('#candidate').checked ? $('#repair') : $('#candidate');
    next.checked = true;
    update();
  });
  $('#advice').addEventListener('click', () => {
    $('[data-filter="all"]').click();
    const target = $('#pending-eta');
    target.open = true;
    if (location.hash !== '#pending-eta') {
      try { history.replaceState(null, '', '#pending-eta'); }
      catch { /* Sandboxed document. The row still opens. */ }
    }
    target.querySelector('summary').focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  });
  update();
}

export const labCode = legacyReader.toString() + '\n(' + runInPage.toString() + ')();';
export const labStyle = `
:root{--paper:#f7faf8;--ink:#102e31;--line:#ccdcd6}
.brand span{font-size:16px;letter-spacing:-.4px}
.console{box-shadow:0 14px 32px #14393314}
.hero .actions{margin-top:24px}
.actions{flex-wrap:wrap;gap:9px;align-items:center;display:flex}
.actions button,.choose{padding:12px 17px;font-size:1rem;font-weight:600;border-radius:8px}
.choose{position:relative}
.choose:focus-within{outline:3px solid #2475ba}
button.primary{background:#006854;color:#fff}
button.primary:hover{background:#004f41}
.actions button:not(.primary),.choose{border:1px solid #a2bcb4}
.choose:hover{background:#e7ede8}
#history,#sandbox{border-top:1px solid var(--line)}
.history-grid{display:grid;grid-template-columns:49% 46%;gap:5%}
.history-grid table{margin:0 0 18px;font-size:1rem}
.history-grid td{font-weight:650}
.history-grid th{padding-top:2px}
.history-grid tbody th{padding:13px 0}
#sandbox form{max-width:780px;display:grid;gap:10px;margin-top:22px}
#sandbox label{font-weight:600}
textarea{width:100%;font:1rem/1.4 var(--mono);color:var(--ink);border:1px solid #a2bcb4;
border-radius:8px;background:#fff;padding:15px;resize:vertical}
output{font-weight:600;overflow-wrap:anywhere}
.case-body>div,.analysis section,.history-grid>div{min-width:0}
.case-body .source{grid-column:1/-1;border-top:1px solid var(--line);padding-top:16px}
.source blockquote{margin:10px 0 15px;line-height:1.55;font-size:1rem;overflow-wrap:anywhere}
.case-body{row-gap:16px}
.source pre{background:#eef5f1;padding:14px;border-radius:8px;user-select:all}
.tag,.trace b,.receipt a{font-size:14px}
.receipt span{font-size:12px}
.case-body,.trace p{font-size:16px}
#list details{scroll-margin-top:15px}
@media screen and (max-width:1030px){
  .history-grid{grid-template-columns:1fr;gap:18px}
  .hero .actions{gap:8px}
  .actions button,.choose{font-size:14px;padding:11px 12px}
}
@media screen and (max-width:560px){
  .history-grid table{font-size:14px}
  .history-grid th{font-size:13px}
  .brand span{font-size:14px}
  .console{padding:14px}
  .console label,.tag{font-size:13px}
  .trace-heading span{font-size:11px}
  .case-body .receipt span{font-size:12px}
  .actions{gap:6px}
  .actions button,.choose{padding:10px 9px}
  .proof>div,.case-body>*{min-width:0}
}
@media print{.actions,#history .screen{display:none}.history-grid{display:block}.history-grid table{font-size:9pt}}
`;
