// SPDX-License-Identifier: Apache-2.0
import { appendFileSync, writeFileSync } from 'node:fs';
import { run } from './gate.mjs';

const args = process.argv.slice(2);
const [before, after] = args;
const analysis = await run(before, after, args[2] === 'true');
const report = { schema: 'changeproof-knolo-upgrade-v1', ...analysis };
const file = 'knolo-upgrade.json';
const baseline = report.before?.version ?? 'unavailable';
const candidate = report.after?.version ?? 'unavailable';
const location = [report.phase, report.tool].filter(Boolean).join(' / ');
const verdict = 'Knolo ' + baseline + ' → ' + candidate + ' · ' + report.status;
const summary = [
  '## ' + verdict,
  '',
  report.detail + (location ? ' (' + location + ')' : '') + '.',
  '',
  'Mode: ' + (report.mode ?? 'unavailable') + '. Exit code: ' + report.exitCode + '.',
  '',
  ...(report.tools ? [
    '| MCP tool | Baseline | Candidate | Input schema |',
    '| --- | --- | --- | --- |',
    ...report.tools.map(t => '| ' + t.name + ' | pass | pass | ' + (t.inputUnchanged ? 'unchanged' : 'changed') + ' |'),
    '',
    'The probe checks these four calls on one pinned image. Other inputs or clients may behave differently.'
  ] : [])
].join('\n') + '\n';

try {
  writeFileSync(file, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  if (process.env.GITHUB_OUTPUT) {
    const outputs = { baseline, candidate, status: report.status, 'exit-code': report.exitCode, report: file };
    for (const [key, value] of Object.entries(outputs)) appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + value + '\n');
  }
  console.log(summary.trim());
  process.exitCode = report.exitCode;
} catch {
  console.error('Cannot write a fresh knolo-upgrade.json, step summary or outputs');
  process.exitCode = 2;
}
