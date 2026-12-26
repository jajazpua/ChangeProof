import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cases } from '../cases/plan.mjs';

export const filename = 'ChangeProof_Pickup_Retries.postman_collection.json';
export const target = 'http://127.0.0.1:18765';
export const number = n => String(n).padStart(2,'0');
export const folderName = c => c.id + ' | ' + c.title;
export const requestName = (c,i) => c.id + '.' + number(i+1) + ' ' + c.steps[i].label;
export const names = step => ['status','media','json','headers',...(step.method==='GET'
    ? ['shape','bookings','units','events'] : ['body'])];

// Stringified into ONE collection-level test. A step supplies static expectations,
// independent of all HTTP responses. None of these scripts initiates a request.
function checkResponse() {
  const spec = JSON.parse(pm.variables.get('cpExpected'));
  const test = (id, fn) => pm.test(id, fn);
  const getHeader = name => pm.response.headers.get(name) ?? null;
  test('status', () => pm.expect(pm.response.code).to.equal(spec.code));
  test('media', () => pm.expect(getHeader('Content-Type').split(';')[0].trim().toLowerCase()).to.equal('application/json'));
  let actual;
  test('json', () => { actual = pm.response.json(); pm.expect(actual).to.be.an('object'); });
  test('headers', () => {
    pm.expect(getHeader('X-Replayed'), 'X-Replayed').to.equal(spec.replay === undefined ? null : String(spec.replay));
    pm.expect(getHeader('Retry-After'), 'Retry-After').to.equal(spec.wait ?? null);
  });
  if (pm.request.method === 'GET') {
    test('shape', () => pm.expect(Object.keys(actual).sort()).to.eql(['bookings','events','heldUnits']));
    test('bookings', () => pm.expect(actual.bookings).to.eql(spec.body.bookings));
    test('units', () => pm.expect(actual.heldUnits).to.equal(spec.body.heldUnits));
    test('events', () => pm.expect(actual.events).to.eql(spec.body.events));
  } else {
    test('body', () => pm.expect(actual).to.eql(spec.body));
  }
}

const script = (listen,exec) => ({listen,script:{type:'text/javascript',exec}});
function folder(c) {
  const seen = new Set();
  const items = c.steps.map((s,i) => {
    const run = 'cpRun' + (s.partition ?? 'A');
    const pre = [];
    if (!seen.has(run)) {
      pre.push("pm.variables.set('"+run+"', pm.variables.replaceIn('{{$guid}}'));");
      seen.add(run);
    }
    pre.push("pm.variables.set('cpExpected', "+JSON.stringify(JSON.stringify(s.expect))+");");
    const headers = {
      'Accept':'application/json', 'X-Lab-Run':'{{'+run+'}}', 'X-Lab-Tick':String(s.tick)
    };
    if (s.key) headers['Idempotency-Key'] = s.key;
    if (s.fault) headers['X-Lab-Fault'] = s.fault;
    if (s.input) headers['Content-Type'] = 'application/json';
    const request = {method:s.method, url:target+s.path,
      header:Object.entries(headers).map(([key,value])=>({key,value,type:'text'})),
      description:'Virtual second '+s.tick+'. Expect HTTP '+s.expect.code+'. '+c.goal};
    if (s.input) request.body = {mode:'raw',raw:JSON.stringify(s.input),options:{raw:{language:'json'}}};
    return {name:requestName(c,i),event:[script('prerequest',pre)],request,
      protocolProfileBehavior:{followRedirects:false}};
  });
  return {name:folderName(c),description:c.goal,item:items};
}
export function build() {
  return {
    info:{name:'ChangeProof | Pickup retries 1.0',
      description:'Synthetic local HTTP checks. Run npm run serve from the accompanying kit. Use No environment and Collection Runner in order, without redirects. Run a full folder or the full collection. No keys, accounts or payments are required.',
      schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},
    auth:{type:'noauth'},protocolProfileBehavior:{followRedirects:false},
    event:[script('test',checkResponse.toString().split(/\r?\n/).slice(1,-1))],
    item:cases.map(folder)
  };
}
export const collectionText = () => JSON.stringify(build(),null,2)+'\n';
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  writeFileSync(new URL('../postman/'+filename,import.meta.url),collectionText());
}
