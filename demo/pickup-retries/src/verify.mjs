// Independent reconciliation of the two Newman exports with the agreed run plan.
import assert from 'node:assert/strict';
import { isDeepStrictEqual as same } from 'node:util';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sax from 'sax';
import { cases, controls } from '../cases/plan.mjs';
import { folderName, names, number, requestName, target } from './collection.mjs';

export const profiles = [{mode:'reference',failures:[]},...controls];
export const selected = p => cases.filter(c => !p.id || p.id === c.id);
const header = (part,name) => part.header.find(h => h.key.toLowerCase()===name.toLowerCase())?.value;
const byName = (name,failed) => ({name,failed});

export function parseJUnit(xml) {
  const parser = sax.parser(true), suites = [];
  let active, check, root = false, requestCount;
  parser.onopentag = ({name,attributes:a}) => {
    if (name === 'testsuites') { assert(!root); root = true; requestCount=+a.tests; }
    else if (name === 'testsuite') {
      assert(root && !active); assert.equal(a.errors,'0');
      active = {name:a.name,tests:+a.tests,failed:+a.failures,checks:[]};
      suites.push(active);
    } else if (name === 'testcase') {
      assert(active && !check); check = byName(a.name,false); active.checks.push(check);
    } else if (name === 'failure') {
      assert(check && !check.failed && a.type==='AssertionFailure'); check.failed = true;
    } else if (['error','skipped','system-err'].includes(name)) {
      throw new Error('Unexpected JUnit element '+name);
    }
  };
  parser.onclosetag = name => {
    if (name === 'testcase') check = undefined;
    if (name === 'testsuite') {
      assert.equal(active.tests,active.checks.length);
      assert.equal(active.failed,active.checks.filter(x=>x.failed).length);
      active = undefined;
    }
  };
  parser.write(xml).close();
  assert(root && suites.length);
  assert.equal(requestCount,suites.length,'JUnit root counts requests');
  return suites;
}

function verifyFault(mode,rows) {
  // The wrong value matters. A different assertion failure in a faulty build
  // must not satisfy the regression control accidentally.
  const read = at => rows[at-1].actual;
  const end = rows.at(-1).actual.body;
  if (mode === 'double-hold') assert.equal(end.heldUnits,4);
  if (mode === 'double-event') assert.deepEqual(end.events,['held:P1','released:P1','released:P1']);
  if (mode === 'lost-binding') {
    const p2 = {id:'P2',slot:'AM',units:2,state:'held'};
    assert.deepEqual(read(3),{code:201,replay:false,body:p2});
    assert.deepEqual(end,{bookings:[{...p2,id:'P1'},p2],heldUnits:4,events:['held:P1','held:P2']});
  }
  if (mode === 'sliding-ttl') assert.deepEqual(read(3),read(2));
}

export function verify(profile,code,json,xml) {
  const run = json.run, stats = run.stats, suites = parseJUnit(xml);
  const list = selected(profile);
  const wantCount = list.reduce((n,c)=>n+c.steps.length,0);
  assert(wantCount>0);
  assert.equal(code,profile.mode==='reference'?0:1,'Unexpected Newman exit');
  for (const [name,stat] of Object.entries(stats)) {
    assert.equal(stat.pending,0,name+' pending');
    if (name!=='assertions') assert.equal(stat.failed,0,name+' error');
  }
  assert.equal(stats.iterations.total,1);
  for (const stat of ['requests','testScripts','prerequestScripts']) assert.equal(stats[stat].total,wantCount);
  assert.equal(run.executions.length,wantCount);
  assert.equal(suites.length,wantCount);
  const partitions = new Map(), actualFailures = [], failedTests = [], scenarios = [];
  let index=0, checks=0;
  for (const c of list) {
    const rows = [];
    for (const [i,s] of c.steps.entries()) {
      const e = run.executions[index], suite=suites[index++], label=requestName(c,i);
      assert.equal(e.item.name,label);
      assert.equal(suite.name,folderName(c)+' / '+label);
      assert(!e.requestError && e.response && !e.response.error, label+' no HTTP response');
      const {request:q,response:r} = e;
      assert.equal(q.method,s.method);
      assert.equal(q.url.protocol+'://'+q.url.host.join('.')+':'+q.url.port+'/'+q.url.path.join('/'),target+s.path);
      assert.equal(q.url.query.length,0);
      assert.equal(q.body?.raw,JSON.stringify(s.input));
      assert.equal(header(q,'Idempotency-Key'),s.key??undefined);
      assert.equal(header(q,'X-Lab-Fault'),s.fault);
      assert.equal(header(q,'X-Lab-Tick'),String(s.tick));
      const runId = header(q,'X-Lab-Run'), space = c.id+':'+(s.partition??'A');
      assert.match(runId,/^[a-f0-9-]{36}$/i);
      if (!partitions.has(space)) partitions.set(space,runId);
      assert.equal(partitions.get(space),runId);
      assert.deepEqual(e.assertions.map(a=>a.assertion),names(s),label+' missing or duplicate assertion');
      assert.deepEqual(suite.checks,e.assertions.map(a=>byName(a.assertion,!!a.error)),label+' JUnit mismatch');
      checks+=e.assertions.length;
      const failed=[];
      for (const a of e.assertions) {
        assert.equal(a.skipped,false);
        if (a.error) {
          assert.equal(a.error.name,'AssertionError');
          failed.push(a.assertion);
          failedTests.push([label,a.assertion]);
          actualFailures.push(number(i+1)+' '+a.assertion);
        }
      }
      assert.equal(header(r,'Content-Type').split(';')[0].toLowerCase(),'application/json');
      const flag=header(r,'X-Replayed'), delay=header(r,'Retry-After');
      assert([undefined,'false','true'].includes(flag));
      const actual={code:r.code,body:JSON.parse(Buffer.from(r.stream.data).toString('utf8'))};
      if (flag!==undefined) actual.replay=flag==='true';
      if (delay!==undefined) actual.wait=delay;
      const mismatch=[];
      if (actual.code!==s.expect.code) mismatch.push('status');
      if (actual.replay!==s.expect.replay || actual.wait!==s.expect.wait) mismatch.push('headers');
      if (s.method==='GET') {
        assert.deepEqual(Object.keys(actual.body).sort(),['bookings','events','heldUnits']);
        for (const [key,check] of [['bookings','bookings'],['heldUnits','units'],['events','events']]) {
          if (!same(actual.body[key],s.expect.body[key])) mismatch.push(check);
        }
      } else if (!same(actual.body,s.expect.body)) mismatch.push('body');
      assert.deepEqual(failed,mismatch,label+' raw HTTP contradicts assertions');
      rows.push({label,tick:s.tick,partition:s.partition??'A',method:s.method,path:s.path,
        key:s.key??null,...(s.input?{input:s.input}:{}),...(s.fault?{fault:s.fault}:{}),
        expected:s.expect,actual,assertions:e.assertions.length,failed});
    }
    verifyFault(profile.mode,rows);
    scenarios.push({id:c.id,outcome:rows.some(x=>x.failed.length)?'failed':'passed',rows});
  }
  assert.equal(new Set(partitions.values()).size,partitions.size);
  assert.equal(stats.assertions.total,checks);
  assert.equal(stats.assertions.failed,actualFailures.length);
  assert.equal(run.failures.length,actualFailures.length);
  assert(run.failures.every(f=>f.error.name==='AssertionError'));
  assert.deepEqual(run.failures.map(f=>[f.source.name,f.error.test]),failedTests,'Newman failure list mismatch');
  assert.deepEqual(actualFailures,profile.failures,profile.mode+' unexpected assertion failures');
  return {mode:profile.mode,startedUTC:new Date(run.timings.started).toISOString(),exit:code,
    requests:index,assertions:checks,passed:checks-actualFailures.length,failed:actualFailures.length,
    skipped:0,scenarios};
}

export function readProfile(dir,p) {
  const load = ext => readFileSync(join(dir,p.mode+ext),'utf8');
  const meta=JSON.parse(load('.exit.json'));
  assert.equal(meta.mode,p.mode);
  assert.equal(meta.folder,p.id??'all');
  return verify(p,meta.exit,JSON.parse(load('.json')),load('.xml'));
}
