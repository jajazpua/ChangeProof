// SPDX-License-Identifier: Apache-2.0
'use strict';
const $ = sel => document.querySelector(sel);
const many = sel => [...document.querySelectorAll(sel)];
const data = JSON.parse($('#data').textContent);
const esc = text => String(text).replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const json = v => esc(JSON.stringify(v));
const bytes = s => new TextEncoder().encode(s);
const lengthOf = s => bytes(s).length;
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = array => Array.from(new Uint8Array(array), n => n.toString(16).padStart(2,'0')).join('');
const state = (node,text,ok) => { node.textContent = text; node.className = ok === undefined ? '' : ok ? 'good' : 'bad'; };
const label = key => ({cptoolgone:'Tool removed',cprequired:'New requirement',cpenum:'Format removed',
  cptype:'Type change',cpresult:'Reader failure',cpstable:'Stable',cpinvalid:'Already invalid',
  cpknolo:'Upgrade check',intro:'Introduction'})[key] || 'No answer';
const pin = data.pin;
const bundles = data.bundles;
const runtime = bundles.find(r=>r.id==='runtime');
const tip = data.content;
const cut = tip.lastIndexOf('\n\n');
let delivered = tip;
const full = lengthOf(tip);
const missing = lengthOf(tip.slice(cut));
const format = n => n.toLocaleString('en-US');
function showText(value,check) {
  delivered = value;
  const size = lengthOf(value);
  $('#current').textContent = format(size);
  const delta = full - size;
  state($('#delta'), format(delta), delta === 0);
  $('#gauge').setAttribute('aria-label',format(size)+' of '+format(full)+' UTF-8 bytes delivered');
  $('#gauge').innerHTML = Array.from({length:40}, (_,i) =>
    '<i class="'+(i < Math.round(size / full * 40) ? '' : 'lost')+'"></i>').join('');
  $('#cut').disabled = delta !== 0;
  $('#repair').disabled = delta === 0;
  $('#delivered').textContent = value;
  $('#original').innerHTML = esc(tip.slice(0,cut))+'<mark>'+esc(tip.slice(cut))+'</mark>';
  state($('#contentState'), 'Ready');
  if (check) checkText();
  else if (delta) $('#explain').textContent='Both client copies now lack the last paragraph. The original lookup and receipt are unchanged.';
}
function checkText() {
  const ok = delivered === tip;
  state($('#contentState'), ok ? 'Exact match' : format(full-lengthOf(delivered))+' B missing', ok);
  $('#explain').textContent = ok ? 'The received text matches the complete section, byte for byte.' :
    'The lookup is unchanged. Both replies lost the guidance about UTF-8 offsets. Restore the original paragraph to repair them.';
}
$('#cut').onclick=()=>showText(tip.slice(0,cut),false);
$('#repair').onclick=()=>showText(tip,true);
$('#check').onclick=checkText;
showText(tip,false);
const image = decode(data.v5);
const sha = async value => hex(await crypto.subtle.digest('SHA-256', value));
const canDigest = Boolean(globalThis.crypto?.subtle);
async function checkBundle(row) {
  try {
    const {verify:v,cite:c} = row.proof;
    const {receipt:r,pack:p} = JSON.parse(row.raw);
    const fields = v.ok === true && v.decision==='allow' && v.integrity==='record-and-replay' &&
      r.receiptId===v.receiptId && r.receiptId===row.receiptId && r.query===row.query &&
      [p,r,v,c.pack].every(x => x.stateRoot===pin.stateRoot && x.byteSha256===pin.sha256) &&
      r.hitCount===1 && r.returned.length===1 && r.returned[0].objectId===row.objectId &&
      r.queryResult.hits[0].objectId===row.objectId && c.bundleSha256===row.bundleSha256 &&
      (row.id!=='runtime'||(r.returned[0].start===0&&r.returned[0].end===full));
    if (!fields) return 'failed';
    if (!canDigest) return 'fields';
    const contentOk = row.id!=='runtime'||await sha(bytes(tip))===data.contentSha256;
    const ok = contentOk && await sha(image)===pin.sha256 && 'sha256-'+await sha(bytes(row.raw))===c.bundleSha256;
    return ok ? 'hashed' : 'failed';
  } catch { return 'failed'; }
}
function resultText(r) {
  return r==='hashed' ? 'SHA-256 + fields OK' : r==='fields' ? 'Fields match only' : 'Mismatch';
}
if(!canDigest) $('#scope').textContent='Web Crypto is unavailable here. This page compares receipt fields only. Run npm run verify for full CLI verification.';
$('#verify').onclick=async()=>{
  const status=await checkBundle(runtime);
  state($('#receiptState'),resultText(status),status==='fields'?undefined:status==='hashed');
  $('#explain').textContent = status==='failed' ? 'The saved evidence does not match. Recheck the extracted files with the CLI.' :
    'The saved CLI result verifies the lookup. Select Check actual content to test what reached the client.';
};
function runReader(value) {
  try { return {text:legacyReader(value),ok:true}; } catch(error) { return {text:error.name,ok:false}; }
}
function choose(attr,index) {
  many('[data-'+attr+']').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset[attr]===String(index))));
}
function selectStage(index) {
  choose('stage',index);
  const r=data.dual[index].afterResult;
  const a=r.structuredContent, b=JSON.parse(r.content[0].text);
  const left=runReader(a),right=runReader(b);
  $('#structured').textContent=JSON.stringify(a);
  $('#text').textContent=r.content[0].text;
  state($('#outStructured'),left.text,left.ok);
  state($('#outText'),right.text,right.ok);
  state($('#dualResult'),left.ok&&right.ok?'Both clients read the repaired value.':
    left.ok!==right.ok?'Partial repair. The '+(left.ok?'text JSON':'structured')+' client still fails.':
    'Both replies pass the new schema. Both clients fail.',left.ok&&right.ok);
}
many('[data-stage]').forEach(b=>b.onclick=()=>selectStage(Number(b.dataset.stage)));
selectStage(1);

function download(name,payload) {
  const url=URL.createObjectURL(new Blob([payload],{type:name.endsWith('.json')?'application/json':'application/octet-stream'}));
  const a=document.createElement('a');
  a.href=url; a.download=name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const assets={matrix:['scenarios.json',data.scenarios],search:['search-results.json',data.search],
  releases:['release-evidence.json',data.releases],pin:['pin.json',pin],image:['files.v5',image],
  proofs:['proofs-all.json',Object.fromEntries(bundles.map(r=>[r.id,r.proof]))]};
many('[data-download]').forEach(b=>b.onclick=()=>{
  const [name,value]=assets[b.dataset.download];
  download(name,value===image?value:JSON.stringify(value,null,2)+'\n');
});
function receiptHtml(r,i) {
  const commands=['verify','cite'].map(verb=>'node node_modules/@knolo/cli/bin/knolo.mjs receipt '+verb+' '+r.file+' --pack evidence/files.v5').join('\n');
  const where='playbook.md · lines '+r.start+'–'+r.line;
  const source=data.standalone?where:'<a href="playbook.html#'+r.key+'">'+where+'</a>';
  return `<details id="proof-${r.id}"><summary><span class="num">${i===7?'08':'0'+(i+1)}</span>
  <b>${esc(r.query)}<small>${r.id==='runtime'?'Upgrade · runtime chain':'Fixture · '+esc(r.id)}</small></b><span id="tag-${r.id}" class="tag">Saved CLI · allow</span></summary>
  <div class="inside"><p>${source}</p><blockquote>${esc(r.quote)}</blockquote>
  <p class="facts">Recorded CLI · ${r.proof.verify.decision} · ${r.proof.verify.integrity}<br>
  Receipt ID <code>${r.receiptId}</code><br>Object ID <code>${r.objectId}</code><br>Bundle <code>${r.bundleSha256}</code></p>
  <p class="hint">Run in <code>pilots/knolo-294</code> after installing the extracted source with <code>npm ci --ignore-scripts</code>.</p><pre>${esc(commands)}</pre>
  <div class="links"><button data-copy>Copy commands</button><button data-receipt="${i}">Receipt ↓</button>
  <button data-cite="${i}">CLI output ↓</button><a href="#proof-${r.id}">Direct link</a></div></div></details>`;
}
$('#proofs').innerHTML=bundles.map(receiptHtml).join('');
many('[data-copy]').forEach(b=>b.onclick=async()=>{
  const pre=b.closest('.inside').querySelector('pre');
  try { await navigator.clipboard.writeText(pre.textContent); b.textContent='Copied'; }
  catch {
    const r=document.createRange(); r.selectNodeContents(pre);
    getSelection().removeAllRanges();getSelection().addRange(r);b.textContent='Selected · copy manually';
  }
});
many('[data-receipt]').forEach(b=>b.onclick=()=>{
  const r=bundles[b.dataset.receipt];download(r.file.split('/').pop(),r.raw);
});
many('[data-cite]').forEach(b=>b.onclick=()=>{
  const r=bundles[b.dataset.cite];download(r.id+'.proof.json',JSON.stringify(r.proof,null,2)+'\n');
});
$('#verifyAll').onclick=async()=>{
  let passed=0;
  for (const row of bundles) {
    const s=await checkBundle(row);
    const tag=$('#tag-'+row.id);
    tag.textContent=resultText(s);
    tag.className='tag '+(s==='fields'?'':s==='hashed'?'good':'bad');
    if (s!=='failed')passed++;
  }
  state($('#allState'),passed+'/8 '+(canDigest?'bundle hashes and fields match':'field checks passed · hashes unavailable'),passed===8&&!canDigest?undefined:passed===8);
};
$('#wrong').onclick=async()=>{
  const wrong=bundles.find(r=>r.id==='pdf-label'),expected=bundles.find(r=>r.id==='pending-eta');
  const own=await checkBundle(wrong);
  const refuses=own!=='failed'&&JSON.parse(wrong.raw).receipt.query!==expected.query;
  state($('#wrongState'),refuses?'Rejected for this case. '+resultText(own)+' for “'+wrong.query+'”, but the expected query is “'+expected.query+'”.':'The control did not complete. Recheck the saved evidence.',refuses);
};
$('#pinText').textContent=JSON.stringify(pin,null,2);
function proofHash(){
  const r=bundles.find(r=>location.hash==='#proof-'+r.id);
  if (r) { const row=$('#proof-'+r.id);row.open=true;row.scrollIntoView({block:'start'}); }
}
window.addEventListener('hashchange',proofHash);
document.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="#proof-"]');
  if(link&&link.hash===location.hash) proofHash();
});


function listing(rows,match,rowHtml,nodes) {
  const [list,pager,count,search,first,second,reset]=nodes.map(n=>$('#'+n));
  let p=0;
  const size=8;
  const filtered=()=>rows.filter(r=>match(r,search.value.trim().toLowerCase(),first.value,second.value));
  function render(){
    const batch=filtered(),pages=Math.ceil(batch.length/size);
    const start=p*size;
    count.textContent=batch.length+' of '+rows.length;
    list.innerHTML=batch.length?batch.slice(start,start+size).map(rowHtml).join(''):'<p class="hint">No matching rows. Try a different filter or reset.</p>';
    pager.hidden=pages<2;
    pager.innerHTML=`<button ${p===0?'disabled':''}>← Previous</button><span>${p+1} of ${pages}</span><button ${p+1>=pages?'disabled':''}>Next →</button>`;
    Array.from(pager.children).forEach((child,i)=>{
      if(i!==1)child.onclick=()=>{p+=i-1;render();count.scrollIntoView({block:'start'});list.querySelector('summary')?.focus({preventScroll:true});};
    });
  }
  const start=()=>{p=0;render();};
  search.oninput=start;
  first.onchange=second.onchange=start;
  reset.onclick=()=>{search.value=first.value=second.value='';start();};
  render();
}
const kind = row=>({cpstable:'stable',cpinvalid:'invalid'})[row.expected]||'break';
const tag = type=>({break:'bad',stable:'good',invalid:''})[type];
function input(row) {
  const c=row.sample;
  return c.beforeResult ? 'ETA '+[c.beforeResult,c.afterResult].map(r=>JSON.stringify(r.structuredContent.eta)??'missing').join(' → ') : JSON.stringify(c.call.params.arguments);
}
function caseRow(row) {
  const {number,group,sample,before,after,expected,observed}=row;
  const ref=bundles.find(r=>r.key===expected);
  const show=(schema,reply)=>esc(JSON.stringify(schema&&(schema.outputSchema||schema.inputSchema),null,2)??'Tool removed')+(reply?'\nReply '+json(reply.structuredContent):'');
  return `<details><summary><span class="num">${String(number).padStart(3,'0')}</span><b>${esc(group)}<small>${esc(input(row))}</small></b>
    <span class="tag ${tag(kind(row))}">${label(expected)}</span></summary><div class="inside">
    <p>Call <code>${json(sample.call.params)}</code></p><div class="columns"><div><h3>Original</h3><pre>${show(before,sample.beforeResult)}</pre></div>
    <div><h3>Candidate</h3><pre>${after?show(after,sample.afterResult):'Tool removed'}</pre></div></div>
    <p>Expected <code>${expected}</code> · Observed <code>${observed.key}</code> · ${expected===observed.key?'Match':'Mismatch'}</p>
    <p>${esc(observed.detail)}</p><p><a href="#proof-${ref.id}">Related fixture · ${ref.id}</a></p></div></details>`;
}
listing(data.scenarios,(r,q,g,t)=>(!g||g===r.group)&&(!t||t===kind(r))&&
  [r.number,String(r.number).padStart(3,'0'),r.group,r.expected,label(r.expected),r.observed.detail,r.sample.id,input(r),JSON.stringify(r.sample.call.params.arguments)].join(' ').toLowerCase().includes(q),
  caseRow,['cases','casePages','caseCount','findCase','domain','outcome','resetCase']);
const trials=data.search.rows;
const methods=['raw','assisted'];
$('#quality').innerHTML=methods.map((key,i)=>{
  const s=data.search.summary[key];
  return `<article><small>${i?'Local ranking':'Knolo first hit'}</small><strong>${s.correct} / ${s.total}</strong>
  <p>${s.top1}/${s.positive} correct sections · ${s.abstained}/${s.negative} correct refusals</p></article>`;
}).join('');
const gained=trials.filter(r=>!r.raw.correct&&r.assisted.correct).length;
const lost=trials.filter(r=>r.raw.correct&&!r.assisted.correct).length;
$('#method').textContent='Local ranking weights uncommon words and declines weak or ambiguous hits. It corrects '+gained+' misses and loses '+lost+' previously correct answer. This is one labelled set on one playbook. Performance on new questions may differ.';
function queryRow(row){
  const {id,query,expected,raw,assisted:a}=row;
  const note=a.correct?(raw.correct?'Both correct':'Recovered'):(raw.correct?'Local miss':'Both missed');
  const ref=bundles.find(r=>r.key===expected);
  return `<details><summary><span class="num">${id}</span><b>${esc(query)}<small>Expected · ${label(expected)}</small></b>
    <span class="tag ${a.correct?'good':'bad'}">${note}</span></summary>
    <div class="inside"><p>First Knolo hit · <b>${label(raw.top)}</b><br>Local ranking · <b>${label(a.top)}</b> · ${esc(a.reason)}</p>
    <p>Matching words · ${esc(a.matched.join(', ')||'none')}<br>Highest local scores · ${a.score} and ${a.second}</p>
    <p>Knolo order · <code>${esc(raw.hits.join(' → ')||'No hits')}</code><br>Local order · <code>${esc(a.hits.join(' → ')||'No hits')}</code></p>
    <p>Search result root <code>${raw.resultRoot}</code></p>
    ${ref?'<p><a href="#proof-'+ref.id+'">Read the expected section’s fixture</a></p>':''}</div></details>`;
}
listing(trials,(r,q,g,t)=>(!g||(g==='out')===(r.expected===null))&&
  (!t||(t==='both'?!r.raw.correct&&!r.assisted.correct:t==='change'?r.raw.top!==r.assisted.top:!r[t].correct))&&
  [r.id,r.query,r.expected,label(r.expected),r.raw.top,r.assisted.top,r.assisted.reason].join(' ').toLowerCase().includes(q),
  queryRow,['questions','queryPages','queryCount','findQuery','kind','miss','resetQuery']);
function release(key) {
  choose('release',key);
  $('#releases').innerHTML=Object.entries(data.releases.cli).map(([v,trial])=>{
    const item=key==='mount'?trial.mount.bom:key==='skill'?trial.skill.crlf:trial.query;
    const valid=key==='query'?item.labels.find(t=>t.prefixUnits===199).utf8RoundTrip:item.exit===0;
    const title=key==='query'?(valid?'Intact text':'Broken text'):key==='skill'?(valid?'One hit':'Rejected'):(valid?'Image listed':'Invalid JSON');
    return `<article><small>CLI ${v}</small><strong class="${valid?'good':'bad'}">${title}</strong><code>exit ${key==='query'?item.jsonExit:item.exit}</code></article>`;
  }).join('');
  $('#releaseText').textContent=({
    query:'The 200-unit cutoff splits a parcel emoji after a prefix of 199 UTF-16 units. Newer releases preserve a valid prefix. Exit codes alone miss the difference.',
    mount:'With the same byte order mark, MCP 0.2.4 also failed at startup while 0.2.6 returned the correct mount. Plain UTF-8 passed throughout.',
    skill:'The CRLF skill kept its frontmatter. The LF control succeeded in every release.'
  })[key];
}
many('[data-release]').forEach(b=>b.onclick=()=>release(b.dataset.release));
release('query');
proofHash();
