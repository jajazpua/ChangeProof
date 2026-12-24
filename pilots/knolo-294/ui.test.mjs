// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {Script} from 'node:vm';
import {model, render} from './workbench.mjs';
const m=model();
const source=readFileSync(new URL('./ui/app.js',import.meta.url),'utf8');
function verifier(data,crypto=webcrypto) {
  const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end));
  const code=part('const bytes =','const state =')+part('const pin =','function showText')+
    part('const image =','function resultText')+'\ncheckBundle';
  return new Script(code).runInNewContext({data,crypto,atob,TextEncoder});
}
test('every generated case and its observed classification has a fixture',()=>{
  const seen=new Set();
  m.scenarios.forEach(({number,group,sample,observed,expected},i)=>{
    assert.equal(number,i+1);
    seen.add(group+'|'+sample.id);
    assert.equal(observed.key,expected);
    assert.ok(m.bundles.some(r=>r.key===expected));
  });
  assert.equal(seen.size,267);
  assert.deepEqual(m.search.rows.filter(r=>!r.assisted.correct).map(r=>r.id),['Q05','Q10','Q15','Q30','Q48']);
});
test('data-loss sample removes a whole paragraph and restores every byte',()=>{
  const end=m.content.lastIndexOf('\n\n');
  assert.ok(end>0);
  assert.deepEqual([m.content,m.content.slice(0,end),m.content.slice(end)].map(x=>Buffer.byteLength(x)),[1267,888,379]);
  assert.equal(m.content.slice(0,end)+m.content.slice(end),m.content);
});
test('the same browser verifier checks all eight bundles with and without Web Crypto',async()=>{
  assert.equal(m.bundles.length,8);
  for (const [context,result] of [[webcrypto,'hashed'],[null,'fields']]){
    const verify=verifier(m,context);
    for(const b of m.bundles) assert.equal(await verify(b),result,b.id);
  }
});
test('wrong query, corrupted bytes, image, pin, claim or equal-length content change is rejected',async()=>{
  const row=m.bundles.at(-1);
  const verify=verifier(m);
  for (const change of [{query:'nullable result'},{raw:row.raw+' '},{raw:'{'},{receiptId:'other'},{bundleSha256:'other'}]) {
    assert.equal(await verify({...row,...change}),'failed');
  }
  for (const change of [{v5:m.v5.slice(8)},{pin:{...m.pin,stateRoot:'other'}},{content:'!'+m.content.slice(1)}]) {
    assert.equal(await verifier({...m,...change})(row),'failed');
  }
});
test('both builds contain the full model and executable script without external assets',()=>{
  for(const standalone of [true,false]) {
    const html=render(m,standalone);
    assert.deepEqual(JSON.parse(html.match(/id="data">([^<]+)<\/script>/)[1]),{...m,standalone});
    assert.doesNotMatch(html,/@@[A-Z]+@@|<script[^>]* src=|(?:href|src)="https?:/i);
    if(standalone) assert.doesNotMatch(html.split('<script>')[0],/(?:href|src)="[^#]/);
    new Script(html.match(/<script>([\s\S]+?)<\/script>/)[1]);
  }
});
