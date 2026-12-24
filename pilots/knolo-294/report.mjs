// SPDX-License-Identifier: Apache-2.0
// Render a portable snapshot. Opening the HTML never starts a server or runs a tool.
import { readFileSync, writeFileSync } from 'node:fs';
import { excerpt } from './excerpts.mjs';
import { labCode, labStyle, sandbox, historicalTable } from './lab.mjs';
import { pathToFileURL } from 'node:url';

const local = path => new URL(path, import.meta.url);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const esc = value => String(value).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const code = v => '<code>' + esc(v) + '</code>';
const json = v => code(JSON.stringify(v));
const pad = i => String(i).padStart(2, '0');
const stages = { before: 'Before', candidate: 'Breaking change', repair: 'Repair' };
const guidance = {
  cptoolgone: ['Tool removed', 'The old name no longer resolves.',
    'Keep a forwarding alias while callers migrate. Check both names with the same permissions.'],
  cprequired: ['Required field', 'The caller sends a weight without a country.',
    'Preserve the old quote path or version the tool. Guessing a country could change the price.'],
  cpenum: ['Format removed', 'The label printer still needs ZPL.',
    'Keep ZPL until the printer migrates. A PDF is a different format even if its request passes.'],
  cptype: ['Type change', 'The tracking code begins with two zeros.',
    'Keep identifiers as strings. Converting “0012” to 12 could point to a different parcel.'],
  cpresult: ['Reader failure', 'Both sides accept the request. Only the new schema allows a null ETA.',
    'Keep the old “pending” string while clients migrate. Test both pending and scheduled parcels.'],
  cpstable: ['Still valid', 'The PDF request passes both input schemas.',
    'Keep this control alongside the ZPL case. Input validation says nothing about the rendered label.'],
  cpinvalid: ['Already invalid', 'The old catalog already rejected SVG.',
    'Exclude this call from the regression count. Check the origin of the sample before using it.']
};
const status = key => key === 'cpstable' ? 'ok' : key === 'cpinvalid' ? 'muted' : 'bad';

function demoPanel(demo, call) {
  const picks = demo.map(d => `<input type="radio" name="version" id="${d.stage}"
    aria-controls="trace-${d.stage}"${d.stage === 'candidate' ? ' checked' : ''}>
    <label for="${d.stage}">${stages[d.stage]}</label>`).join('');
  const panels = demo.map(d => `<div class="trace" id="trace-${d.stage}">
    <div><small>01 &nbsp;Request</small>${code(call.name + '(' + JSON.stringify(call.arguments) + ')')}
      <b>${d.inputValid ? 'Accepted' : 'Rejected'}</b></div>
    <div><small>02 &nbsp;Reply</small>${json({ eta: d.eta })}
      <b>${d.providerValid ? 'Schema valid' : 'Invalid'}</b></div>
    <div><small>03 &nbsp;Client</small>${code('eta.toUpperCase()')}
      <b class="client-output ${d.compatible ? '' : 'error'}">${esc(d.consumer)}</b></div>
    <p>${({
      before: 'The client reads a string and displays the parcel’s status.',
      candidate: 'The server allows null. The same client still calls a string method.',
      repair: 'Returning the original string lets the same client work again.'
    })[d.stage]}</p></div>`).join('');
  return `<fieldset class="console screen"><legend class="sr">Select a recorded server version</legend>
    <div class="trace-heading"><strong>Parcel status</strong><span>Recorded MCP trace</span></div>
    ${picks}${panels}</fieldset>
    <table class="print"><caption>Observed client behavior for ${code(call.name + '(' + JSON.stringify(call.arguments) + ')')}</caption>
      <thead><tr><th>Server</th><th>Input</th><th>Reply</th><th>Own schema</th><th>eta.toUpperCase()</th></tr></thead>
      <tbody>${demo.map(d => `<tr><th>${stages[d.stage]}</th><td>${d.inputValid ? 'Valid' : 'Invalid'}</td>
        <td>${json({ eta: d.eta })}</td><td>${d.providerValid ? 'Valid' : 'Invalid'}</td>
        <td class="client-output ${d.compatible ? 'ok' : 'bad'}">${esc(d.consumer)}</td></tr>`).join('')}</tbody></table>`;
}

function caseRow(r, index, calls) {
  const [title, description, action] = guidance[r.key];
  const item = calls.get(r.id);
  const badge = status(r.key);
  const bundle = 'evidence/' + encodeURIComponent(r.id) + '.receipt.json';
  const section = excerpt(r.key);
  const summary = read(local('evidence/proofs.json'))[r.id].verify;
  return `<details id="${esc(r.id)}" data-group="${badge === 'bad' ? 'break' : 'control'}">
    <summary><span class="num">${pad(index + 1)}</span><strong>${esc(r.id)}</strong>
      <span class="tool">${esc(r.tool)}</span><span class="tag ${badge}">${title}</span></summary>
    <div class="case-body">
      <div><h3>Observed call</h3>${json(item.call.params.arguments)}
        ${item.afterResult ? '<div>Reply &nbsp;' + json(item.afterResult.structuredContent) + '</div>' : ''}
        <p class="finding">${esc(r.detail)}</p></div>
      <div><h3>Diagnosis</h3><p>${description}</p><p>${action}</p></div>
      <div class="receipt"><h3>Knolo lookup</h3><strong>“${esc(r.query)}”</strong>
        <a href="${bundle}">Open receipt</a>
        <span>Receipt ID</span>${code(r.receiptId)}<span>Object ID</span>${code(r.objectId)}
        <span>Bundle SHA-256</span>${code(r.bundleSha256)}</div>
      <div class="source">
        <h3>Knolo excerpt · <a href="playbook.html#${r.key}">playbook.md</a> · line ${section.line}</h3>
        <blockquote>${esc(section.quote)}</blockquote>
        <p><a href="${bundle}" download>Download this receipt</a> and verify it in the pilot directory after installation.</p>
        <pre>node node_modules/@knolo/cli/bin/knolo.mjs receipt verify ${bundle} --pack evidence/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite ${bundle} --pack evidence/files.v5</pre>
        <p>Recorded CLI result · ${summary.ok ? "Verified" : "Failed"} · ${esc(summary.decision)} · ${esc(summary.integrity)}</p>
        <button type="button" class="copy">Copy both commands</button> <a href="#${esc(r.id)}">Direct link</a>
      </div>
    </div></details>`;
}

function casesTable(receipts, calls) {
  const breaks = receipts.filter(r => status(r.key) === 'bad').length;
  const counts = { all: receipts.length, break: breaks, control: receipts.length - breaks };
  const labels = { all: 'All', break: 'Breaks', control: 'Controls' };
  const filters = Object.entries(counts).map(([key, n]) =>
    `<button data-filter="${key}" aria-pressed="${key === 'all'}">${labels[key]} ${n}</button>`).join('');
  return `<div class="screen">
    <div class="filters js" role="group" aria-label="Filter replay cases">${filters}
      <button id="expand">Expand all</button></div>
    <div id="list">${receipts.map((r, i) => caseRow(r, i, calls)).join('')}</div></div>
    <table class="print cases"><thead><tr><th>Case &amp; lookup</th><th>What happened</th><th>Next step</th></tr></thead>
      <tbody>${receipts.map(r => `<tr><th>${esc(r.id)}<br><small>${esc(r.query)}</small></th>
        <td><b class="${status(r.key)}">${guidance[r.key][0]}</b><br>${esc(r.detail)}</td>
        <td>${guidance[r.key][2]}</td></tr>`).join('')}</tbody></table>`;
}

function split(counts) {
  const stable = counts.cpstable || 0, invalid = counts.cpinvalid || 0;
  return [Object.values(counts).reduce((a, n) => a + n, 0) - stable - invalid, stable, invalid];
}

function matrixTable(matrix) {
  function row(group) {
    const series = split(group.counts);
    const bar = series.map((n, i) => `<i class="bar b${i}" style="flex:${Number(n)}"></i>`).join('');
    return `<tr><th>${esc(group.name)}<div class="bars" aria-hidden="true">${bar}</div></th>
      ${series.map(n => `<td>${esc(n)}</td>`).join('')}<td><strong>${esc(group.passed)}</strong> / ${esc(group.total)}</td></tr>`;
  }
  return `<table class="matrix"><thead><tr><th>Variations</th><th><i class="b0"></i>Break</th>
    <th><i class="b1"></i>Stable</th><th><i class="b2"></i>Invalid</th><th>Matched</th></tr></thead>
    <tbody>${matrix.groups.map(row).join('')}</tbody>
    <tfoot>${row({ ...matrix, name: 'Total' })}</tfoot></table>`;
}

function compareTable({ versions, tools, catalogUnchanged }) {
  const checked = {
    knolo_status: 'Mount ID and state root',
    knolo_search: 'One hit and a receipt ID',
    knolo_get: 'Object ID and section',
    knolo_verify: 'Root and image digest'
  };
  const output = tools.every(t => t.declaresOutput.every(v => !v))
    ? 'None of the sampled tools declares an output schema.'
    : 'See the results file for declared output schemas.';
  const results = tools.map(t => `<tr><th>${code(t.name)}<small>${checked[t.name] || ''}</small></th>
    ${t.passed.map(pass => `<td><b class="${pass ? 'ok' : 'bad'}">${pass ? 'Pass' : 'Fail'}</b></td>`).join('')}
    <td>${t.inputUnchanged ? 'Same' : 'Changed'}</td></tr>`).join('');
  return `<table class="versions"><thead><tr><th>Tool and sample</th>${versions.map(v => `<th>v${esc(v)}</th>`).join('')}
    <th>Input schema</th></tr></thead><tbody>${results}</tbody></table>
    <p class="note">The compared catalogs ${catalogUnchanged ? 'match' : 'differ'}. ${output}
    The checks also compare parsed text with structured content on each call.</p>`;
}

function provenance(pin) {
  return `<div class="proof"><div><h3>Image SHA-256</h3>${code(pin.sha256)}
    <h3>State root</h3>${code(pin.stateRoot)}</div>
    <div><h3>Reproduce from the project directory</h3>
    <pre>npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify</pre>
    <p class="note">Use Node.js 20+ and npm. Installation requires registry access or a populated cache.</p></div></div>
    <nav class="sources" aria-label="Evidence files">
    <a href="evidence/results.json" download>Download results</a><a href="cases.json">Fixtures</a>
    <a href="playbook.md">Playbook</a><a href="evidence/files.v5" download>V5 image</a>
    <a href="evidence/pin.json">Image pin</a><a href="evidence/proofs.json">CLI proofs</a><a href="README.md">Runbook</a></nav>`;
}

const interaction = `
const rows = [...document.querySelectorAll('#list details')];
const filters = [...document.querySelectorAll('[data-filter]')];
const expander = document.querySelector('#expand');
function sync() {
  expander.textContent = rows.every(r => r.hidden || r.open) ? 'Collapse all' : 'Expand all';
}
filters.forEach(button => button.addEventListener('click', () => {
  const group = button.dataset.filter;
  filters.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  rows.forEach(r => { r.hidden = group !== 'all' && r.dataset.group !== group; });
  sync();
}));
expander.addEventListener('click', () => {
  const expand = rows.some(r => !r.hidden && !r.open);
  rows.forEach(r => { if (!r.hidden) r.open = expand; });
  sync();
});
rows.forEach(r => r.addEventListener('toggle', sync));
document.querySelector('#print').addEventListener('click', () => window.print());
function reveal() {
  const el = rows.find(r => '#' + r.id === location.hash);
  if (!el) return;
  if (el.hidden) filters[0].click();
  el.open = true;
  sync();
  el.scrollIntoView({block:'start'});
}
window.addEventListener('hashchange', reveal);
reveal();
for (const button of document.querySelectorAll('.copy')) button.addEventListener('click', async () => {
  const node=button.parentElement.querySelector('pre');
  try {
    await navigator.clipboard.writeText(node.innerText);
    button.textContent='Copied';
  } catch {
    const range=document.createRange();
    range.selectNodeContents(node);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    button.textContent='Selected · copy manually';
  }
});
document.body.classList.add('ready');
`;

const style = `
:root{
  --paper:#f8f8f3;--ink:#102c30;--gray:#526566;--line:#d2dad5;--bad:#b43524;
  --ok:#006854;--mono:ui-monospace,"SFMono-Regular",Consolas,"Liberation Mono",monospace;
  --serif:Georgia,"Times New Roman",serif
}
*{box-sizing:border-box}
body{background:var(--paper);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;margin:0}
a{color:var(--ok);text-underline-offset:4px}
a:hover{text-decoration-thickness:2px}
code,pre,.eyebrow,.num,.tool,.trace small,.trace-heading span{font-family:var(--mono)}
code,pre{overflow-wrap:anywhere;font-size:.9em}
pre{white-space:pre-wrap;margin:0}
button,label,summary{cursor:pointer;touch-action:manipulation}
button{background:none;color:var(--ink);font:inherit;font-weight:600;border:none;border-radius:7px;padding:9px 13px}
button:hover,summary:hover{background:#e7ede8}
:focus-visible{outline:3px solid #2475ba;outline-offset:3px}
.sr,.console input{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
[hidden],.js,.print{display:none}
.ready .js{display:flex}
main,header,footer{width:min(1120px,91%);margin:auto}
header,footer,nav,.brand,.trace-heading{display:flex;align-items:center}
header,footer{justify-content:space-between;gap:18px}
header{height:81px;border-bottom:1px solid var(--line)}
.brand{font-size:20px;letter-spacing:-.8px;gap:10px}
.brand span{font-weight:400;color:var(--gray);border-left:1px solid var(--line);padding-left:11px}
nav{gap:24px;font-size:14px;font-weight:550}
nav a{text-decoration:none;color:var(--ink)}
nav a:hover{text-decoration:underline}
#print{align-items:center;gap:8px;border:1px solid #a4b4ae}
.hero{display:grid;grid-template-columns:41% 55%;gap:4%;align-items:center;padding:54px 0}
h1,h2,h3,p,fieldset{margin:0}
h1,h2{font-family:var(--serif);font-weight:400;letter-spacing:-.045em;line-height:1.04;text-wrap:balance}
h1{font-size:clamp(44px,5.2vw,72px);margin:17px 0 20px}
em{color:var(--bad)}
h2{font-size:clamp(32px,3.3vw,48px);margin:10px 0 15px}
h3,.eyebrow,.trace-heading span,.trace small,.receipt span{font-size:12px;text-transform:uppercase;letter-spacing:.085em;font-weight:600}
h3,.receipt span{color:var(--gray);margin-bottom:8px}
.eyebrow{color:var(--ok)}
p{color:var(--gray);max-width:74ch;text-wrap:pretty}
.intro p{font-size:18px;max-width:38ch}
.console{background:var(--ink);color:#fff;border:0;border-radius:16px;padding:26px;min-width:0;
  display:grid;grid-template-columns:1fr 1.55fr 1fr;gap:5px;position:relative}
.trace-heading,.trace{grid-column:1/-1}
.trace-heading{justify-content:space-between;margin-bottom:15px}
.trace-heading strong{font-size:21px;letter-spacing:-.5px}
.trace-heading span,.trace small{color:#acd1c8}
.console label{border-radius:7px;background:#254348;text-align:center;font-weight:600;padding:11px 0;font-size:14px}
.console label:hover{background:#34585b}
.console input:checked+label{background:#bcf8d3;color:var(--ink)}
.console #candidate:checked+label{background:#ffd5bf}
.console input:focus-visible+label{outline:3px solid white;outline-offset:2px}
.trace{display:none;margin-top:10px}
#before:checked~#trace-before,#candidate:checked~#trace-candidate,#repair:checked~#trace-repair{display:block}
.trace>div{display:grid;grid-template-columns:24% 1fr auto;align-items:center;gap:5px;border-bottom:1px solid #3f5a5d;padding:15px 0}
.trace b{font-size:13px;color:#a6f5c9}
.trace b.error{color:#ffb18d}
.trace p{color:#d2e5e2;padding-top:16px;font-size:15px;min-height:62px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);border-block:1px solid var(--line);padding:22px 0}
.stats a{display:flex;align-items:center;justify-content:center;gap:14px;text-decoration:none;color:var(--ink)}
.stats a+a{border-left:1px solid var(--line)}
.stats a:hover span{text-decoration:underline}
.stats b{font:42px/1 var(--serif);letter-spacing:-.04em}
.stats span{font-size:15px}
.bad{color:var(--bad)}.ok{color:var(--ok)}.muted{color:var(--gray)}
section:not(.hero){padding:44px 0}
.filters{gap:4px;font-size:14px;margin:23px 0 12px}
.filters [aria-pressed=true]{color:#fff;background:var(--ink)}
#expand{margin-left:auto}
#list{border-top:1px solid var(--ink);margin-top:12px}
details{border-bottom:1px solid var(--line)}
details[open]{background:white}
summary{display:grid;grid-template-columns:40px 1fr 24% auto 26px;align-items:center;gap:12px;padding:15px;list-style:none}
summary::-webkit-details-marker{display:none}
summary::after{content:'+';font-size:24px;line-height:1;text-align:right}
details[open] summary::after{content:'−'}
.num,.tool{color:var(--gray);font-size:14px}
.tag{font-size:13px;font-weight:650;padding:4px 10px;border-radius:6px;background:#e5eaea}
.tag.bad{background:#ffe6da}.tag.ok{background:#d0f3e1}
.case-body{display:grid;grid-template-columns:25% 37% 30%;gap:4%;padding:13px 24px 26px;font-size:15px}
.case-body p{margin-top:6px;color:var(--ink)}
.finding{font-family:var(--mono);font-size:13px;overflow-wrap:anywhere}
.receipt{display:flex;flex-direction:column;align-items:flex-start}
.receipt span{font-size:10px;margin:12px 0 3px}
.receipt a{font-size:14px}
.receipt code{font-size:12px;max-width:100%;user-select:all}
.analysis{display:grid;grid-template-columns:49% 46%;gap:5%;border-top:1px solid var(--line)}
.analysis p{min-height:3em}
table{border-collapse:collapse;width:100%;font-size:14px;margin-top:22px;text-align:left;font-variant-numeric:tabular-nums}
th,td{padding:13px 0;border-bottom:1px solid var(--line);vertical-align:middle}
td,th:not(:first-child){text-align:right}
thead th{color:var(--gray);font-size:13px;font-weight:600}
tfoot th,tfoot td{border-bottom:none}
.matrix th:first-child{width:37%}
.bars{display:flex;gap:0;height:7px;margin-top:7px;border-radius:2px;overflow:hidden}
.matrix thead i{display:inline-block;width:9px;height:9px;margin-right:5px;border-radius:2px}
.b0{background:#ce5740}.b1{background:#00735f}.b2{background:#84949a}
.versions small{font-weight:400;display:block;font-size:12px;color:var(--gray)}
.note{font-size:14px;margin-top:14px}
#proof{border-top:1px solid var(--line)}
.proof{background:#e8ede7;border-radius:12px;padding:24px;margin:22px 0;display:grid;grid-template-columns:47% 47%;gap:6%}
.proof code,.proof pre{font-size:14px;user-select:all}
.proof code+h3{margin-top:18px}
.sources{flex-wrap:wrap;gap:12px 23px}
.sources a{color:var(--ok);text-decoration:underline}
footer{font-size:13px;color:var(--gray);border-top:1px solid var(--line);padding:22px 0 34px}
@media screen and (max-width:1030px){
  .hero{grid-template-columns:37% 60%;gap:3%}
  .console{padding:19px}
  .trace code{font-size:13px}
  .trace small{font-size:11px}
  .analysis{grid-template-columns:1fr;gap:0}
  .analysis section+section{border-top:1px solid var(--line)}
  .analysis p{min-height:auto}
  .matrix th:first-child{width:36%}
}
@media screen and (max-width:850px){
  main,header,footer{max-width:690px}
  header{height:68px}
  header nav a{display:none}
  .hero{display:block;padding:32px 0}
  h1{font-size:clamp(40px,7.8vw,58px);margin:12px 0}
  .intro p{max-width:none;font-size:16px}
  .console{margin-top:23px}
  .trace p{min-height:0}
  .stats{padding:16px 0}
  .stats a{flex-direction:column;gap:6px}
  .stats b{font-size:32px}
  .stats span{font-size:14px;text-align:center}
  section:not(.hero){padding:32px 0}
  .case-body,.proof{grid-template-columns:1fr;gap:20px}
  .case-body .receipt{display:block}
  .receipt a{margin-left:10px}
  .receipt span{display:block}
  .proof{padding:18px}
}
@media screen and (max-width:560px){
  header{gap:0}
  .brand{font-size:17px;gap:7px}
  .brand span{padding-left:7px}
  #print{font-size:13px;padding:8px}
  #print svg{display:none}
  .hero{padding:25px 0}
  .eyebrow{font-size:11px}
  .console{padding:16px;grid-template-columns:1fr 1.7fr 1fr}
  .trace p{min-height:58px}
  .console label{font-size:13px}
  .trace-heading{margin-bottom:9px}
  .trace-heading strong{font-size:18px}
  .trace-heading span{font-size:10px}
  .trace{margin-top:3px}
  .trace>div{grid-template-columns:1fr auto;padding:11px 0;gap:3px}
  .trace code{grid-row:2;grid-column:1/-1;font-size:14px}
  .trace p{font-size:14px}
  .stats span{font-size:12px;max-width:88px}
  .stats b{font-size:clamp(23px,7.4vw,30px)}
  .filters{font-size:13px;gap:0;flex-wrap:wrap}
  .filters button{padding:10px 7px}
  summary{padding:12px 3px;grid-template-columns:1fr auto 20px;gap:3px 8px}
  summary strong{font-size:15px}
  .num{display:none}
  .tool{grid-row:2;grid-column:1;font-size:12px}
  summary::after,.tag{grid-row:1/3}
  summary::after{grid-column:3}
  .tag{grid-column:2;padding:4px 6px;font-size:12px}
  .case-body{padding:14px}
  table,thead th,.versions small{font-size:12px}
  table code{font-size:12px}
  .matrix th:first-child{width:30%}
  .versions th:first-child{width:38%}
  .versions th:last-child{width:20%}
  .matrix thead i{display:block;margin:0 0 6px auto}
  th,td{padding:10px 0}
  .proof code,.proof pre{font-size:12px}
  .note{font-size:13px}
  footer{display:grid;gap:8px}
}
@media screen and (max-width:360px){
  .filters{font-size:12px}
  .filters button{padding-inline:5px}
  .brand{font-size:16px}
  .console label{font-size:12px}
  .versions th:first-child{width:36%}
  .versions th:last-child{width:19%}
}
@page{margin:14mm}
@media print{
  body{background:white;font-size:10pt;line-height:1.35;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  .screen,header nav,.sources,.js,.ready .js,.stats{display:none}
  table.print{display:table}
  main,header,footer{width:100%}
  header{height:36px}
  .brand{font-size:15px}
  .brand svg{height:23px;width:23px}
  .hero,.analysis{display:block}
  .hero,section:not(.hero){padding:15px 0}
  h1{font-size:28pt;margin:8px 0}
  h2{font-size:20pt;margin:5px 0}
  h1,h2{text-wrap:initial}
  .intro p,p{font-size:10pt;max-width:none;min-height:0!important}
  h3,.eyebrow{font-size:8pt}
  .analysis{break-before:page;border:0}
  .analysis section+section,#cases{border-top:1px solid var(--line)}
  caption{text-align:left;font-weight:600;padding-bottom:3px}
  table{font-size:9pt;margin-top:12px}
  table small,.versions small,thead th{font-size:8pt}
  th,td{padding:6px 0}
  .versions small{display:inline;margin-left:6px}
  .intro p,p{text-wrap:initial}
  .analysis section,#proof{padding-block:10px!important}
  tr{break-inside:avoid}
  .print th,.print td{text-align:left;padding:6px 7px 6px 0}
  .cases th:first-child{width:21%}
  .cases :is(td,th):nth-child(2){width:35%}
  .cases small{color:var(--gray);font-weight:400}
  .bars{height:5px;margin-top:3px;width:76%}
  .note{font-size:9pt;margin-top:9px}
  .proof{margin:12px 0 0;padding:12px;gap:3%;grid-template-columns:50% 47%}
  .proof code,.proof pre,.proof .note{font-size:8pt}
  .proof h3{margin:0 0 4px}
  .proof code+h3{margin-top:9px}
  footer{font-size:8pt;padding:10px 0}
  a{color:inherit;text-decoration:none}
}
`;

export function renderReport({ demo, matrix, receipts, comparison }) {
  const calls = new Map(read(local('cases.json')).cases.map(item => [item.id, item]));
  const pin = read(local('evidence/pin.json'));
  const breaks = receipts.filter(r => status(r.key) === 'bad').length;
  if (demo.map(d => d.stage).join() !== Object.keys(stages).join() ||
      new Set(receipts.map(r => r.id)).size !== calls.size || receipts.length !== calls.size ||
      !receipts.every(r => calls.has(r.id) && Object.hasOwn(guidance, r.key))) {
    throw new Error('Report needs all three stages and one lookup per fixture');
  }
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
<title>ChangeProof Replay v3.1 · Knolo Lab</title>
<style>${style}
${labStyle}
[hidden]{display:none!important}
.proof>*,.case-body>*,.receipt,.source{min-width:0}
.proof code,.receipt code,.source pre{word-break:break-word;overflow-wrap:anywhere}
.copy{font-size:14px;min-height:44px;margin:6px 8px 0 0;border:1px solid var(--line)}
@media screen and (max-width:850px){.receipt code{display:block}.proof,.case-body,.analysis{grid-template-columns:minmax(0,1fr)}}
@media screen and (max-width:370px){.brand span{font-size:14px}.receipt a{display:block;margin-left:0}.filters button{padding-inline:5px}}
</style></head>
<body>
<header><div class="brand">
  <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="9" fill="#102c30"/>
    <path d="M7 10h9l4 4M7 21h7l11-11" fill="none" stroke="#b7fadd" stroke-width="3.3" stroke-linejoin="round"/>
    <circle cx="24" cy="21" r="2.1" fill="#ffaf86"/>
  </svg><b>ChangeProof</b><span>Replay v3.1</span></div>
  <nav aria-label="Report"><a href="#cases">Cases</a><a href="#history">Knolo #255</a>
    <a href="#sandbox">Try JSON</a><a href="#proof">Evidence</a>
    <button id="print" class="js"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" fill="none" stroke-width="1.6"><path d="M5 7V2h10v5M5 15H2V7h16v8h-3M5 11h10v7H5z"/></svg>Print</button>
  </nav>
</header>
<main>
  <section class="hero"><div class="intro">
    <div class="eyebrow">Knolo Lab &nbsp; / &nbsp; MCP compatibility</div>
    <h1>A valid reply can <em>break a client.</em></h1>
    <p>A parcel server replaces “pending” with null. Its own checks pass. The old client crashes.</p>
    <div class="actions js"><button class="primary" id="apply">Apply repair</button><button id="advice">See Knolo guidance</button></div>
    <span class="sr" id="announce" aria-live="polite"></span>
    <p class="screen note"><a href="index.html">← Replay v3.1 experiments</a></p>
    <p class="screen note" style="font-size:14px">The client runs in your browser on replies from three recorded local tests.</p>
  </div>${demoPanel(demo, calls.get('pending-eta').call.params)}</section>
  <div class="stats">
    <a href="#cases"><b class="bad">${breaks}</b><span>breaks in ${receipts.length} cases</span></a>
    <a href="#matrix"><b>${esc(matrix.passed)}/${esc(matrix.total)}</b><span>predictions matched</span></a>
    <a href="#proof"><b class="ok">${receipts.length}</b><span>playbook receipts</span></a>
  </div>
  ${historicalTable(read(local("historical.json")))}
  <section id="cases"><div class="eyebrow">Synthetic fixtures</div>
    <h2>Which callers break?</h2>
    <p>Replay the old calls against both catalogs. Count a regression only when a previously valid call fails or the old reader rejects a new reply.
    <span class="screen">Open a row for the diagnosis and the corresponding Knolo search.</span></p>
    ${casesTable(receipts, calls)}
  </section>
  <div class="analysis">
    <section id="matrix"><div class="eyebrow">Generated cases</div>
      <h2>Check the classifier</h2>
      <p>Separate rules predict the outcome of each combination. A match means the classifier got the expected answer, even for a break.</p>
      ${matrixTable(matrix)}
      <p class="note">Each bar shows the mix within one row. Invalid calls already failed the original schema.</p><p class="screen note"><a href="index.html#matrix">Browse all 267 scenarios</a></p>
    </section>
    <section id="versions"><div class="eyebrow">Released packages</div>
      <h2>Compare Knolo versions</h2>
      <p>Run the same sampled calls against two published versions of <code>@knolo/mcp</code> locally. These checks are separate from the parcel demo.</p>
      ${compareTable(comparison)}
    </section>
  </div>
  ${sandbox}
  <section id="proof"><div class="eyebrow">Reproducibility</div>
    <h2>What the receipts prove</h2>
    <p>Each receipt ties a playbook query and its authorized result to this image. The replay tests establish the compatibility findings for the supplied samples. A receipt alone cannot establish how a service behaves.</p>
    ${provenance(pin)}
    <p class="screen note">The downloadable report works offline. All seven fixture receipts refer to the original playbook image. <a href="index.html#receipts">Inspect the separate upgrade receipt</a>. The historical test uses a separate temporary image.</p>
  </section>
</main>
<footer><span>ChangeProof &nbsp; / &nbsp; Knolo Open-Source Challenge &nbsp;·&nbsp; Lane 3</span>
  <span>Apache-2.0 &nbsp;·&nbsp; Issue #294</span></footer>
<script>${interaction}
${labCode}</script>
</body></html>\n`;
}

export function writeReport(data, filename = local('report.html')) {
  writeFileSync(filename, renderReport(data), 'utf8');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeReport(read(process.argv[2] ?? local('evidence/results.json')), process.argv[3]);
}
