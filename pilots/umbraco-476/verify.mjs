import assert from 'node:assert/strict';
import {checkFiles, json, replay} from './replay.mjs';

try {
  const args = process.argv.slice(2);
  assert.ok(!args.length || (args.length === 1 && args[0] === '--json'), 'Usage: node verify.mjs [--json]');
  checkFiles();
  const result = replay();
  const {node: recordedVersion, recordedOn, ...recorded} = json('results/local.json');
  assert.deepEqual(result, recorded, 'fresh observations differ from archived local run');
  if (args.length) {
    console.log(JSON.stringify({node: process.version, ...result}, null, 2));
  } else {
    console.log('Umbraco #476 | offline parser replay | Node ' + process.version);
    console.log('Case              Before    After     Warnings before -> after');
    for (const row of result.rows) {
      const label = r => (r.pass ? 'PASS' : 'FAIL').padEnd(10);
      console.log(row.id.padEnd(18) + label(row.before) + label(row.after) +
        row.before.warnings + ' -> ' + row.after.warnings);
    }
    const s = result.summary;
    console.log(s.beforePassed + '/' + s.total + ' -> ' + s.afterPassed + '/' + s.total +
      ' | changed returns: ' + s.changedReturns.length);
    console.log('Only {} lost a warning. Baseline failure expected. Historical comparison reproduced.');
    console.log('Matches local record ' + recordedOn + ' (' + recordedVersion + ').');
  }
} catch (error) {
  console.error('Verification failed:', error.message);
  process.exitCode = 1;
}
