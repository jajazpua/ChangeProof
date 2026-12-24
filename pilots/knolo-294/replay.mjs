// SPDX-License-Identifier: Apache-2.0
// Trusted synthetic snapshots only. No tool is executed during replay.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import Ajv2020 from 'ajv/dist/2020.js';

const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const named = x => typeof x === 'string' && x.trim().length > 0;
const reasons = new Map([['required', 'cprequired'], ['enum', 'cpenum'], ['type', 'cptype']]);
const check = (ok, message) => { if (!ok) throw new Error(message); };

function catalog(snapshot, side, ajv) {
  check(Array.isArray(snapshot?.tools) && !('nextCursor' in snapshot),
    side + ': need a complete tools/list result');
  const compiled = new Map();
  for (const tool of snapshot.tools) {
    check(named(tool?.name) && !compiled.has(tool.name), side + ': missing or duplicate tool name');
    const compile = schema => {
      check(schema?.type === 'object', side + ': expected object schema for ' + tool.name);
      const validate = ajv.compile(schema);
      check(!validate.$async, side + ': async schemas unsupported');
      return validate;
    };
    compiled.set(tool.name, {
      input: compile(tool.inputSchema),
      output: 'outputSchema' in tool ? compile(tool.outputSchema) : null
    });
  }
  return compiled;
}

function observed(result, validate, label) {
  const textOnly = Array.isArray(result?.content) &&
    result.content.every(c => c?.type === 'text' && typeof c.text === 'string');
  check(validate && textOnly && (result.isError === undefined || result.isError === false) &&
    object(result.structuredContent) && validate(result.structuredContent),
    label + ': need a successful result valid under its own outputSchema');
  return result.structuredContent;
}

// Opt-in contract for hosts that publish the same JSON object in two forms.
// Only parse this specific wire convention. Ordinary MCP prose remains valid.
function textObject(result, validate, label) {
  check(result.content.length === 1, label + ': need exactly one JSON text block');
  let value;
  try {
    value = JSON.parse(result.content[0].text);
  } catch {
    // Avoid leaking a fragment of the supplied text through a parser diagnostic.
    throw new Error(label + ': expected JSON in the text block');
  }
  check(object(value) && validate(value), label + ': JSON text must satisfy its own outputSchema');
  return value;
}

function compareReaders(item, prior, next) {
  const { id, beforeResult, afterResult } = item;
  const baseline = textObject(beforeResult, prior.output, id + ' before');
  check(isDeepStrictEqual(beforeResult.structuredContent, baseline),
    id + ': baseline already disagrees across JSON channels');
  const current = textObject(afterResult, next.output, id + ' after');
  const accepts = value => prior.output(value) ? 'pass' : 'fail';
  const structured = accepts(afterResult.structuredContent);
  const text = accepts(current);
  const equal = isDeepStrictEqual(afterResult.structuredContent, current);
  const ok = structured === 'pass' && text === 'pass' && equal;
  return {
    key: ok ? 'cpstable' : 'cpresult',
    detail: 'prior schema • structured=' + structured + ', text=' + text +
      ', JSON agreement=' + (equal ? 'yes' : 'no'),
    readers: { structured, text, equal }
  };
}

function explain(error) {
  return (error.instancePath || '/') + ' ' + error.message;
}

export function replay(document, { dualJson = false } = {}) {
  check(typeof dualJson === 'boolean', 'dualJson must be boolean');
  check(Array.isArray(document?.cases) && document.cases.length, 'need a nonempty cases array');
  // Schemas may reuse $id across releases. Do not register them globally.
  const ajv = new Ajv2020({ strict: true, ownProperties: true, allErrors: true, addUsedSchema: false });
  const before = catalog(document.before, 'before', ajv);
  const after = catalog(document.after, 'after', ajv);
  const seen = new Set();
  return document.cases.map(item => {
    check(named(item?.id) && !seen.has(item.id), 'missing or duplicate case id');
    const { id, call } = item;
    seen.add(id);
    check(Object.keys(item).every(k => ['id', 'call', 'beforeResult', 'afterResult'].includes(k)),
      id + ': unexpected case field');
    check(call?.jsonrpc === '2.0' && call.method === 'tools/call' &&
      (typeof call.id === 'string' || Number.isSafeInteger(call.id)) &&
      named(call.params?.name) && object(call.params.arguments), id + ': invalid tools/call');
    const { name: tool, arguments: args } = call.params;
    const prior = before.get(tool);
    const next = after.get(tool);
    const finding = (key, detail) => ({ id, key, tool, detail });
    const results = 'beforeResult' in item || 'afterResult' in item;
    const accepted = prior?.input(args);
    const survives = accepted && next?.input(args);
    check(!results || survives, id + ': results require two accepted calls');
    if (!prior) return finding('cpinvalid', 'tool absent from baseline');
    if (!accepted) return finding('cpinvalid', 'baseline rejected ' + explain(prior.input.errors[0]));
    if (!next) return finding('cptoolgone', 'tool absent from candidate');
    if (!survives) {
      const [failure, ...others] = next.input.errors;
      check(!others.length && reasons.has(failure.keyword), id + ': unsupported or compound input failure');
      return finding(reasons.get(failure.keyword), 'candidate rejected ' + explain(failure));
    }
    if (!results) return finding('cpstable', 'both accept arguments; no result sampled');

    // A candidate-conforming result can still break a consumer using the prior schema.
    observed(item.beforeResult, prior.output, id + ' before');
    const value = observed(item.afterResult, next.output, id + ' after');
    if (dualJson) return { id, tool, ...compareReaders(item, prior, next) };
    return prior.output(value)
      ? finding('cpstable', 'prior consumer accepts sampled candidate output')
      : finding('cpresult', 'prior consumer rejected ' + explain(prior.output.errors[0]));
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const dualJson = args.includes('--dual-json');
  if (dualJson) args.splice(args.indexOf('--dual-json'), 1);
  check(args.length <= 1 && !args[0]?.startsWith('--'), 'Use replay [snapshot.json] [--dual-json]');
  const source = args[0] ?? new URL('./cases.json', import.meta.url);
  for (const { id, key, tool, detail } of replay(JSON.parse(readFileSync(source, 'utf8')), { dualJson })) {
    console.log([id, key, tool, detail].join('\t'));
  }
}
