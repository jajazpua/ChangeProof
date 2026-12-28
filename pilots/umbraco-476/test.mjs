// Harness controls only. These do not increase the published denominator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkFiles, checkHistory, compare, compileParser, json, replay, validateCases } from './replay.mjs';

const sources = json('sources.json');
const history = json(sources.published);
const bytes = pin => readFileSync(new URL(pin.file, import.meta.url));
const before = compileParser(sources.before, bytes(sources.before));
const after = compileParser(sources.after, bytes(sources.after));
const cases = json('cases.json');

test('the complete offline replay matches the stored per-case observations', () => {
  checkFiles();
  const {node, recordedOn, ...record} = json('results/local.json');
  assert.deepEqual(replay(), record);
});

test('the fixed parser must not replace the historical baseline', () => {
  assert.throws(() => checkHistory(compare(cases, after, after), history), /beforePassed/);
});

test('using the old parser twice fails the post-fix check', () => {
  assert.throws(() => checkHistory(compare(cases, before, before), history), /afterPassed/);
});

test('dropping the array warning is detected', () => {
  const quietArray = input => Array.isArray(input) && input.length === 0
    ? {...after(input), warnings: 0} : after(input);
  const report = compare(cases, before, quietArray);
  assert.deepEqual(report.summary.afterFailures, ['empty-array']);
  assert.throws(() => checkHistory(report, history), /afterPassed/);
});

test('a changed task ID fails even with the right status and warning count', () => {
  const wrongId = input => {
    const value = after(input);
    if (!value.returned.complete) value.returned.taskId = 'other-job';
    return value;
  };
  const report = compare(cases, before, wrongId);
  assert.deepEqual(report.summary.changedReturns, ['in-progress']);
  assert.deepEqual(report.summary.afterFailures, ['in-progress']);
  assert.throws(() => checkHistory(report, history), /afterPassed/);
});

test('an unrelated baseline failure cannot mask a clean empty object at 11/12', () => {
  const wrongFailure = input => input === '' ? {...after(input), warnings: 1} : after(input);
  const report = compare(cases, wrongFailure, after);
  assert.equal(report.summary.beforePassed, 11);
  assert.equal(report.summary.afterPassed, 12);
  assert.throws(() => checkHistory(report, history), /changedWarningCounts/);
});

test('wrong source, modified bytes or a wrong blob ID fail before evaluation', () => {
  assert.throws(() => compileParser(sources.after, bytes(sources.before)), /SHA-256/);
  const changed = Buffer.concat([bytes(sources.before), Buffer.from('\n')]);
  assert.throws(() => compileParser(sources.before, changed), /SHA-256/);
  assert.throws(() => compileParser({...sources.after, helperBlob: 'other'}, bytes(sources.after)), /Git blob/);
});

test('the set cannot shrink or double count an ID or input', () => {
  const copy = structuredClone(cases);
  assert.throws(() => validateCases(copy.slice(1)), /fixture count/);
  copy[0].id = copy[1].id;
  assert.throws(() => validateCases(copy), /duplicate case id/);
  copy[0].id = 'different-id';
  copy[0].input = copy[1].input;
  assert.throws(() => validateCases(copy), /duplicate input/);
});
