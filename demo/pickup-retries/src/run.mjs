import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { startMock } from './fixture.mjs';
import { folderName, filename, collectionText } from './collection.mjs';
import { profiles, readProfile, selected } from './verify.mjs';
import { resultDirectory } from './results.mjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
const cli = require.resolve('newman/bin/newman.js');
const version = require('newman/package.json').version;
assert.equal(version,'6.2.3');
const file = join('postman',filename);
assert.equal(readFileSync(file,'utf8').replaceAll('\r\n','\n'),collectionText(),'Collection has drifted. Review and regenerate with npm run build.');
const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
const env = {...process.env,NO_PROXY:'127.0.0.1,localhost',no_proxy:'127.0.0.1,localhost'};
for (const k of Object.keys(env)) if (/^(?:https?|all)_proxy$/i.test(k)) delete env[k];
const save = (path,d) => writeFileSync(path,JSON.stringify(d,null,2)+'\n');

function child(args,log) {
  return new Promise((resolve,reject)=>{
    let out='';
    const proc = spawn(process.execPath,args,{env,timeout:90000,windowsHide:true});
    proc.stdout.on('data',chunk=>out+=chunk);
    proc.stderr.on('data',chunk=>out+=chunk);
    proc.on('error',reject);
    proc.on('close',(exit,signal)=>{
      writeFileSync(log,out.replaceAll(root,'./').replace(/\(node:\d+\)/g,'(node)'));
      if (signal || exit===null) reject(new Error('Process interrupted: '+signal));
      else resolve({exit,out});
    });
  });
}
const replay = process.argv[2]==='--verify';
if (process.argv.length>2 && !replay) throw new Error('Accepted argument: --verify [directory]');
const dir = replay ? resultDirectory(process.argv[3])
  : resolve('results',new Date().toISOString().replace(/[:.]/g,'-'));
if (!replay) {
  mkdirSync('results',{recursive:true});
  mkdirSync(dir);
  console.log('Local run:',dir);
  const tests = readdirSync('tests').filter(f=>f.endsWith('.test.mjs')).sort().map(f=>join('tests',f));
  const unit = await child(['--test','--test-reporter=tap',...tests],join(dir,'unit.tap'));
  assert.equal(unit.exit,0,'Unit suite failed. See unit.tap');
  save(join(dir,'runtime.json'),{node:process.version,platform:process.platform,arch:process.arch,newman:version,unitExit:unit.exit,collectionSHA256:digest});
}
const runtime = JSON.parse(readFileSync(join(dir,'runtime.json'),'utf8'));
assert.equal(runtime.collectionSHA256,digest);
assert.equal(runtime.newman,version);
assert.equal(runtime.unitExit,0);
const tap = readFileSync(join(dir,'unit.tap'),'utf8');
const count = k=> Number(tap.match(new RegExp('^# '+k+' (\\d+)','m'))?.[1]);
assert.equal(count('tests'),19,'Unit coverage changed');
for (const k of ['fail','skipped','cancelled','todo']) assert.equal(count(k),0,'Unit tests: '+k);
assert.equal(count('pass'),count('tests'));
const summary={runtime,unitTests:count('tests'),runs:[]};
const problems = [];
for (const p of profiles) {
  try {
    if (!replay) {
      const srv=await startMock(p.mode,18765);
      try {
        const prefix=join(dir,p.mode);
        const args=['run',file,'--ignore-redirects','--timeout-request','5000','--timeout-script','5000',
          '--timeout','60000','-r','json,junit','--reporter-json-export',prefix+'.json','--reporter-junit-export',prefix+'.xml'];
        if (p.id) args.push('--folder',folderName(selected(p)[0]));
        const {exit}=await child([cli,...args],prefix+'.log');
        save(prefix+'.exit.json',{mode:p.mode,exit,folder:p.id??'all'});
      } finally { await srv.close(); }
    }
    const result = readProfile(dir,p);
    console.log(p.mode,'Newman exit',result.exit,'|',result.requests,'requests |',result.assertions,'assertions |',result.failed,'failed');
    summary.runs.push(result);
  } catch (error) {
    problems.push(p.mode+': '+error.message);
    console.error(p.mode,error);
  }
}
if (problems.length) {
  if (!replay) save(join(dir,'incomplete.json'),{problems});
  throw new Error('Incomplete or unexpected results. See '+dir);
}
// Keep the release baseline independent of the changeable input plan.
assert.deepEqual(summary.runs.map(r => [r.mode, r.scenarios.length, r.requests, r.assertions, r.failed, r.exit]),[
  ['reference',13,61,374,0,0],
  ['double-hold',1,4,26,1,1],
  ['lost-binding',1,4,26,5,1],
  ['sliding-ttl',1,4,23,3,1],
  ['double-event',1,6,36,1,1]
], 'Newman coverage or failure profile changed');
if (replay) assert.deepEqual(JSON.parse(readFileSync(join(dir,'summary.json'),'utf8')),summary);
else save(join(dir,'summary.json'),summary);
console.log('Evidence reconciled. All '+summary.unitTests+' unit tests passed. The four negative runs retain their failures.');
