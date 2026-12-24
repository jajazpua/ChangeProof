// SPDX-License-Identifier: Apache-2.0
// Finite domains, exhaustive within each group. Expected outcomes use plain
// membership and JS predicates, independent of Ajv and the replay diagnostics.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { replay } from './replay.mjs';

const counts = () => ({
  cptoolgone: 0, cprequired: 0, cpenum: 0, cptype: 0,
  cpresult: 0, cpstable: 0, cpinvalid: 0
});
const field = (name, schema, required = true) => ({
  type: 'object', properties: { [name]: schema },
  required: required ? [name] : [], additionalProperties: false
});
const result = value => ({
  content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value
});

// Batch schema pairs in a catalog so each schema compiles only once per group.
function group(name, generate, records) {
  const document = { before: { tools: [] }, after: { tools: [] }, cases: [] };
  const expected = new Map();
  function pair(before, after) {
    const tool = 'sample_' + document.before.tools.length;
    document.before.tools.push({ name: tool, ...before });
    if (after) document.after.tools.push({ name: tool, ...after });
    return (args, key, results = {}) => {
      const id = tool + '_' + document.cases.length;
      const call = { jsonrpc: '2.0', id, method: 'tools/call', params: { name: tool, arguments: args } };
      document.cases.push({ id, call, ...results });
      expected.set(id, key);
    };
  }
  generate(pair);
  const summary = { name, total: expected.size, passed: 0, counts: counts() };
  for (const observed of replay(document)) {
    const { id, key, tool } = observed;
    assert.equal(key, expected.get(id), name + ' / ' + id);
    if (records) {
      const sample = document.cases.find(row => row.id === id);
      const find = side => document[side].tools.find(t => t.name === tool) ?? null;
      records.push({ number: records.length + 1, group: name, sample,
        before: find('before'), after: find('after'), expected: expected.get(id), observed });
    }
    expected.delete(id);
    summary.counts[key]++;
    summary.passed++;
  }
  assert.equal(expected.size, 0, name + ': missing observations');
  return summary;
}

// All seven nonempty format sets, seven possible successors plus tool removal.
function formats(pair) {
  const values = ['pdf', 'zpl', 'svg'];
  const sets = Array.from({ length: 7 }, (_, i) => values.filter((_, j) => (i + 1) & (1 << j)));
  const tool = set => ({ inputSchema: field('format', { type: 'string', enum: set }) });
  for (const old of sets) for (const next of [...sets, null]) {
    const check = pair(tool(old), next && tool(next));
    for (const format of values) {
      if (!old.includes(format)) check({ format }, 'cpinvalid');
      else if (!next) check({ format }, 'cptoolgone');
      else check({ format }, next.includes(format) ? 'cpstable' : 'cpenum');
    }
  }
}

function identifiers(pair) {
  const types = ['string', 'integer', 'null'];
  const tool = type => ({ inputSchema: field('code', { type }) });
  for (const old of types) for (const next of types) {
    const check = pair(tool(old), tool(next));
    for (const code of ['0012', 12, null]) {
      const actual = code === null ? 'null' : Number.isInteger(code) ? 'integer' : 'string';
      if (actual !== old) check({ code }, 'cpinvalid');
      else check({ code }, actual === next ? 'cpstable' : 'cptype');
    }
  }
}

function requirements(pair) {
  const tool = required => ({ inputSchema: field('country', { type: 'string' }, required) });
  for (const old of [true, false]) for (const next of [true, false]) {
    const check = pair(tool(old), tool(next));
    check({ country: 'US' }, 'cpstable');
    check({}, old ? 'cpinvalid' : next ? 'cprequired' : 'cpstable');
  }
}

// Cross every producer-valid old sample with every producer-valid new sample.
// Missing and null are separate states. Only the OLD consumer decides acceptance.
function outputs(pair) {
  const profiles = [];
  for (const required of [true, false]) for (const nullable of [true, false]) {
    const inputSchema = field('id', { type: 'string' });
    const outputSchema = field('eta', { type: nullable ? ['string', 'null'] : 'string' }, required);
    const accepts = value => 'eta' in value ? value.eta !== null || nullable : !required;
    const samples = [{ eta: 'pending' }, { eta: null }, {}].filter(accepts);
    profiles.push({ tool: { inputSchema, outputSchema }, samples, accepts });
  }
  for (const old of profiles) for (const next of profiles) {
    const check = pair(old.tool, next.tool);
    for (const prior of old.samples) for (const candidate of next.samples) {
      check({ id: 'parcel-5' }, old.accepts(candidate) ? 'cpstable' : 'cpresult', {
        beforeResult: result(prior), afterResult: result(candidate)
      });
    }
  }
}

export function runMatrix(records) {
  const groups = [
    group('Format sets', formats, records), group('Identifier types', identifiers, records),
    group('Required fields', requirements, records), group('Result shapes', outputs, records)
  ];
  assert.deepEqual(groups.map(g => g.total), [168, 27, 8, 64]);
  const summary = { total: 0, passed: 0, counts: counts(), groups };
  for (const g of groups) {
    summary.total += g.total;
    summary.passed += g.passed;
    for (const key of Object.keys(g.counts)) summary.counts[key] += g.counts[key];
  }
  assert.ok(Object.values(summary.counts).every(n => n > 0), 'uncovered decision');
  return summary;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const summary = runMatrix();
  if (process.argv[2] === '--json') console.log(JSON.stringify(summary, null, 2));
  else {
    console.table(summary.groups.map(({ name, total, passed, counts }) => ({ name, total, passed, ...counts })));
    console.log(summary.passed + '/' + summary.total + ' outcomes matched the finite-domain oracle.');
  }
}
