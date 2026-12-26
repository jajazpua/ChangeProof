import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cases, controls } from '../cases/plan.mjs';
import { build, collectionText, filename, target } from '../src/collection.mjs';

test('Identifiers, request labels, and complete scenario inputs are unique',()=>{
  const unique = a=>assert.equal(new Set(a).size,a.length);
  unique(cases.map(c=>c.id));
  unique(cases.map(c=>c.title));
  unique(cases.map(c=>JSON.stringify(c.steps.map(({label,expect,...request})=>request))));
  unique(build().item.flatMap(c=>c.item.map(s=>s.name)));
  unique(controls.map(o=>o.mode));
  for (const ctrl of controls) {
    assert(cases.some(c=>c.id===ctrl.id));
    assert(ctrl.failures.length>0);
    unique(ctrl.failures);
  }
});

test('Every scenario ends with an audit and every expected balance agrees with active bookings',()=>{
  for(const c of cases){
    assert.equal(c.steps.at(-1).method,'GET');
    const ticks=new Map();
    for(const step of c.steps) {
      const space=step.partition??'A';
      assert(step.tick >= (ticks.get(space)??0));
      ticks.set(space,step.tick);
      if (step.method!=='GET') continue;
      const {heldUnits,bookings,events}=step.expect.body;
      assert.equal(heldUnits,bookings.reduce((n,b)=>b.state==='held'?n+b.units:n,0));
      assert.equal(new Set(events).size,events.length);
      assert.equal(new Set(bookings.map(b=>b.id)).size,bookings.length);
      assert.deepEqual([...events].sort(),bookings.flatMap(b=>['held:'+b.id,...(b.state==='released'?['released:'+b.id]:[])]).sort());
    }
  }
});

test('Only three local route templates and no scripted network calls or redirects',()=>{
  const col=build(),routes=new Set();
  assert.equal(col.auth.type,'noauth');
  assert.equal(col.protocolProfileBehavior.followRedirects,false);
  for(const item of col.item.flatMap(f=>f.item)) {
    const url = new URL(item.request.url);
    assert.equal(url.origin,target);
    assert.equal(item.protocolProfileBehavior.followRedirects,false);
    routes.add(item.request.method+' '+url.pathname.replace(/P\d+/,'{id}'));
  }
  assert.deepEqual([...routes].sort(),['GET /v1/audit','POST /v1/pickups','POST /v1/pickups/{id}/release']);
  assert.doesNotMatch(collectionText(),/pm\.sendRequest|pm\.execution|postman\.setNextRequest|pm\.environment/);
});

test('The delivered collection matches the plan and generator',()=>{
  assert.equal(readFileSync(new URL('../postman/'+filename,import.meta.url),'utf8').replaceAll('\r\n','\n'),collectionText());
});
