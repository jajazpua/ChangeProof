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

async function inspectLab(frame) {
  const doc=frame.contentDocument;
  const find=s=>doc.querySelector(s), list=s=>[...doc.querySelectorAll(s)], get=s=>find(s).textContent;
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const fits=()=>check(doc.documentElement.scrollWidth<=frame.clientWidth+1,'horizontal overflow '+doc.documentElement.scrollWidth);
  fits();
  find('#cut').click();
  check(get('#current')==='888'&&get('#delta')==='379','truncation');
  await find('#verify').onclick();
  find('#check').click();
  check(get('#receiptState').match(/^SHA-256|^Fields match/)&&get('#contentState')==='379 B missing','receipt vs content '+get('#receiptState'));
  find('#diff').open=true;
  check(get('#delivered')+get('#original mark')===get('#original'),'diff');
  fits();
  find('#repair').click();
  check(get('#delta')==='0'&&get('#delivered')===get('#original')&&get('#contentState')==='Exact match','restore');
  for (let i=0;i<4;i++){
    find('[data-stage="'+i+'"]').click();
    check(get('#outStructured')===(i%2?'PENDING':'TypeError')&&get('#outText')===(i>1?'PENDING':'TypeError'),'client '+i);
  }
  await find('#verifyAll').onclick();
  check(get('#allState').startsWith('8/8 '),'batch '+get('#allState'));
  await find('#wrong').onclick();
  check(get('#wrongState').startsWith('Rejected for this case'),'mismatch');
  check(list('[data-receipt]').length===8&&list('[data-cite]').length===8,'download targets');
  for(const el of list('details')) el.open=true;
  fits();
  const counts=[[267,67,108,92],[168,48,48,72],[27,6,3,18],[8,1,5,2],[64,12,52,0]];
  for(let g=0;g<5;g++)for(let t=0;t<4;t++){
    find('#domain').selectedIndex=g;find('#outcome').selectedIndex=t;find('#domain').onchange();
    check(parseInt(get('#caseCount'))===counts[g][t],'matrix '+g+' '+t+' '+get('#caseCount'));
  }
  find('#resetCase').click();
  find('#findCase').value='cpstable';find('#findCase').oninput();
  check(get('#caseCount')==='108 of 267','case search');
  find('#resetCase').click();
  for(const [v,n] of [['raw',12],['assisted',5],['both',4]]){
    find('#miss').value=v;find('#miss').onchange();
    check(parseInt(get('#queryCount'))===n,'misses '+v+' '+get('#queryCount'));
  }
  find('#resetQuery').click();
  find('#kind').value='out';find('#kind').onchange();
  check(get('#queryCount')==='10 of 50','unrelated');
  find('#resetQuery').click();
  find('#findQuery').value='Q48';find('#findQuery').oninput();
  check(get('#queryCount')==='1 of 50','search Q48');
  find('#resetQuery').click();
  for(const [id,btn,total] of [['cases','casePages',267],['questions','queryPages',50]]){
    const found=new Set();
    for(let n=0;n<Math.ceil(total/8);n++){
      for(const entry of list('#'+id+' details')){entry.open=true;found.add(entry.querySelector('.num').textContent);}
      for(const a of list('#'+id+' a[href^="#"]'))check(find(a.hash),'anchor '+a.hash);
      fits();
      const next=find('#'+btn+' button:last-child');
      if(!next.disabled)next.click();
    }
    check(found.size===total,'pagination '+id);
  }
  for(const name of ['mount','skill','query']){
    find('[data-release="'+name+'"]').click();
    check(list('#releases article').length===3&&list('#releases .bad').length===1&&list('#releases .good').length===2&&!get('#releases').includes('undefined'),'releases '+name);
    const exits=list('#releases code').map(x=>x.textContent).join(',');
    check(exits===(name==='query'?'exit 0,exit 0,exit 0':'exit 1,exit 0,exit 0'),'exit codes '+name);
    check(find('#releases article:first-child .bad'),'old version '+name);
    fits();
  }
  for(const a of list('a[href^="#"]'))check(find(a.hash),'anchor '+a.hash);
  find('#resetCase').click();find('#resetQuery').click();
  return get('#allState');
}

const pageData = ['report.html','index.html'].map(name=>readFileSync(new URL(name,import.meta.url),'utf8'));
const html = `<!doctype html><meta charset="utf-8"><title>Browser checks</title>
<body><h1>Replay browser checks</h1><pre id="log"></pre>
<script>
const inspect = ${inspect.toString()};
const inspectLab = ${inspectLab.toString()};
const pages = ${JSON.stringify(pageData).replaceAll('<','\\u003c')};
const log = document.getElementById('log');
for (const [w,h] of [[390,844],[1440,900]]) {
  let passed=0;
  for (let i=0;i<pages.length;i++) {
    const frame = document.createElement('iframe');
    frame.width=w;
    frame.height=h;
    frame.onload=async()=>{
      try{
        if(i===0) inspect(frame);
        else await inspectLab(frame);
        log.textContent+=w+' '+(i?'lab':'report')+' passed\\n';
        if(++passed===2) document.body.setAttribute('data-ok-'+w,'yes');
      }catch(e){log.textContent+=w+' failed '+e.message+'\\n';}
    };
    frame.srcdoc=pages[i];
    document.body.append(frame);
  }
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
      '--user-data-dir=' + join(root, 'profile'), '--virtual-time-budget=12000',
      '--dump-dom', pathToFileURL(page).href
    ], { timeout: 60000, maxBuffer: 12000000, encoding: 'utf8' });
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
