// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { runMatrix } from './matrix.mjs';
import { replay } from './replay.mjs';
import { excerpt, sectionContent } from './excerpts.mjs';
import { legacyReader } from './reader.mjs';
const file = p => new URL(p,import.meta.url);
const read = p => readFileSync(file(p),'utf8');
const json = p => JSON.parse(read(p));
const hash = s => createHash('sha256').update(s).digest('hex');
const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const logo = '<svg width="33" height="33" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#102c30"/><path d="M7 10h9l4 4M7 21h7l11-11" fill="none" stroke="#b7fadd" stroke-width="3.3" stroke-linejoin="round"/><circle cx="24" cy="21" r="2.1" fill="#ffaf86"/></svg>';
const theme=read('ui/theme.css');
const header=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; media-src 'self' file:; base-uri 'none'">
<style>${theme} #source section:target{background:#e4f3e9;padding:22px 15px} #source p{margin-top:16px} #source section{padding:24px 0} #source small{margin:13px 0 6px;color:var(--muted)}</style>`;
const top=`</head><body id="top"><header><a href="index.html" class="brand">${logo}<strong>ChangeProof</strong><span>Replay 3.1</span></a><a href="index.html" class="outline">← Lab</a></header>`;
function playbook() {
  const lines=read('playbook.md').split('\n');
  const parts=lines.map((line,i)=>{
    const n=i+1;
    if (!line) return '';
    if (line.startsWith('# ')) return '<section id="intro"><div class="kicker">Source · playbook.md</div><h2>'+esc(line.slice(2))+'</h2>';
    if (line.startsWith('## ')) {
      const key=line.split(' ')[1];
      const x=excerpt(key);
      return `</section><section id="${key}"><small>playbook.md · lines ${x.start}–${x.line}</small><h3>${esc(line.slice(3))}</h3>`;
    }
    return `<p id="L${n}"><small>Line ${n}</small>${esc(line)}</p>`;
  }).join('\n');
  return header+'<title>Playbook · ChangeProof Replay</title>'+top+'<main id="source">'+parts+
    '</section><div class="links"><a href="playbook.md">Raw playbook</a><a href="index.html#receipts">Receipts</a></div></main></body></html>\n';
}
export function model() {
  const results=json('evidence/results.json'), pin=json('evidence/pin.json');
  const image=readFileSync(file('evidence/files.v5'));
  assert.equal(hash(image),pin.sha256);
  const scenarios=[];
  assert.deepEqual(runMatrix(scenarios),results.matrix);
  assert.equal(scenarios.length,267);
  const dual=json('dual.json');
  const report=replay(dual,{dualJson:true});
  assert.deepEqual(report.map(r=>[r.readers.structured,r.readers.text]),[['fail','fail'],['pass','fail'],['fail','pass'],['pass','pass']]);
  const proofs=json('evidence/proofs.json'),runtimeProof=json('evidence/runtime/proof.json');
  const content=read('evidence/runtime/content.txt');
  assert.equal(content,sectionContent('cpknolo'));
  const search=json('search/results.json');
  assert.deepEqual(search.pin,pin);
  const list=[...results.receipts,{id:'runtime',key:'cpknolo',query:'runtime chain',objectId:search.objectIds.cpknolo,
    receiptId:runtimeProof.verify.receiptId,bundleSha256:runtimeProof.cite.bundleSha256}];
  const bundles=list.map(row=>{
    const proof=row.id==='runtime'?runtimeProof:proofs[row.id];
    const path=row.id==='runtime'?'evidence/runtime/receipt.json':'evidence/'+row.id+'.receipt.json';
    const raw=read(path),{receipt}=JSON.parse(raw);
    assert.equal(proof.verify.ok,true);
    assert.equal(proof.verify.decision,'allow');
    assert.equal(proof.verify.receiptId,receipt.receiptId);
    assert.equal(row.receiptId,receipt.receiptId);
    assert.equal(row.objectId,receipt.returned[0].objectId);
    assert.equal(row.query,receipt.query);
    assert.equal(row.bundleSha256,'sha256-'+hash(raw));
    assert.equal(row.bundleSha256,proof.cite.bundleSha256);
    const {start,line,quote}=excerpt(row.key);
    return {...row,start,line,quote,proof,raw,file:path};
  });
  assert.equal(new Set(bundles.map(r=>r.objectId)).size,8);
  return {pin,content,contentSha256:hash(content),scenarios,dual:dual.cases,bundles,search,v5:image.toString('base64'),releases:json('regressions/evidence.json')};
}
export function render(data,standalone=false) {
  const links={
    STYLE:theme,LOGO:logo,LOGIC:legacyReader.toString()+'\n'+read('ui/app.js'),
    REPORT:standalone?'':'<a href="report.html#sandbox">Try your own JSON →</a><a href="report.html#cases">Fixture report</a>',
    HISTORICAL:standalone?'':'<a href="report.html#history">Historical case #255</a><a href="regressions/README.md">Method and credits</a>',
    SOURCES:standalone?'':'<a href="review.html">Review guide &amp; video</a><a href="README.md">README</a><a href="LICENSE">License</a>',
    DATA:JSON.stringify({...data,standalone}).replaceAll('<','\\u003c')
  };
  return read('ui/index.html').replace(/@@([A-Z]+)@@/g,(_,k)=>{assert.ok(k in links,k);return links[k];});
}
function guide(){
 return header+'<title>Judge’s guide · ChangeProof Replay 3.1</title>'+top+`<main>
 <section style="border:none"><div class="kicker">Knolo #294 · Lane 3</div>
 <h1>Review Replay <em>3.1</em></h1><p>The receipt verifies a lookup. A second check catches a missing paragraph in the client’s copy. Reproduce both outcomes locally.</p>
 <div class="actions"><a href="index.html" class="outline">Try the experiment →</a><a href="report.html" class="outline">Parcel demo</a>
 <a href="index.html#versions">Exit 0 with damaged text ↘</a></div></section>
 <section id="versions"><div class="kicker">Independent release comparison</div><h2>Same exit code, different text.</h2>
 <p>The V5 query returned exit 0 in CLI 6.2.11, 6.2.12 and 6.2.13. A parcel symbol at the snippet boundary failed a UTF-8 round trip on 6.2.11. The next two releases kept a valid prefix. The loss of 379 bytes in the main lab is a separate simulation.</p>
 <div class="links"><a href="index.html#versions">Compare all three releases</a><a href="regressions/evidence.json">Measured values</a><a href="regressions/README.md">Reproduce and see upstream credits</a></div></section>
 <section><div class="kicker">Original walkthrough · 60 seconds</div><h2>Why the parcel client fails</h2>
 <p>The video shows the v3 parcel demo. Its nine CI passes apply to the earlier v3 build only.</p>
 <video controls playsinline preload="metadata" src="media/parcel-v3.mp4"><track kind="captions" label="English" srclang="en" src="media/captions.vtt" default></video>
 <details><summary>Read the v3 transcript</summary><p>${esc(read('media/captions.vtt').split('\n').filter(t=>t&&t!=='WEBVTT'&&!t.includes('-->')).join(' '))}</p></details>
 <div class="links"><a href="media/parcel-v3.mp4" download>Video ↓</a><a href="media/captions.vtt">English captions</a><a href="report.html#history">Revisit 22/28 → 28/28 bytes</a></div></section>
 <section><h2>Verify the evidence</h2><p>Run these commands in the pilot folder on Node.js 20+ after extracting the source. The first command needs registry access or a populated npm cache.</p>
 <pre class="commands">npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm test
npm run test:upgrade</pre>
 <div class="links"><a href="index.html#receipts">7 fixtures + upgrade receipt</a><a href="evidence/pin.json">Pin</a>
 <a href="evidence/files.v5" download>V5 image</a><a href="search/README.md">Retrieval evaluation</a>
 <a href="CUSTOM.md">Bring a snapshot</a><a href="upgrade/README.md">GitHub Action</a><a href="LICENSE">Apache-2.0</a></div></section>
 </main></body></html>\n`;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
 const m=model();
 if(process.argv[2]==='--standalone'){
   assert.ok(process.argv[3]);writeFileSync(process.argv[3],render(m,true));
 }else{
   assert.ok(!process.argv[2]||process.argv[2]==='--check');
   for(const [path,value] of Object.entries({'index.html':render(m),'review.html':guide(),'playbook.html':playbook(),'scenarios.json':JSON.stringify(m.scenarios,null,2)+'\n'})){
     if(process.argv[2]==='--check')assert.ok(read(path)===value,path+' differs from its source');
     else writeFileSync(file(path),value);
   }
   console.log('Replay 3.1 · 267 scenarios · 4 client pairs · 8 receipts · 50 retrieval trials');
 }
}

