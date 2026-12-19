import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {compilerCache} from '../scripts/compiler-cache.mjs';
import {finishRun} from '../scripts/run-feedback.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
function folder(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hook cache '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('cache checks identities, isolates slots, repairs damage and tolerates unavailable storage',t=>{
  const dir=folder(t);
  const slot=(key='v1')=>compilerCache(dir,'one',key);
  const wasm=Buffer.from('0061736d01000000','hex');
  const a=slot();
  assert.equal(a.read(),undefined);
  a.save({wasm,logs:[]});
  assert.deepEqual(slot().read().wasm,wasm);
  assert.equal(slot('v2').read(),undefined);
  assert.equal(compilerCache(dir,'two','v1').read(),undefined);
  const file=path.join(dir,fs.readdirSync(dir)[0]);
  const damaged=JSON.parse(fs.readFileSync(file));
  damaged.payload.bytes='AA==';
  fs.writeFileSync(file,JSON.stringify(damaged));
  assert.equal(a.read(),undefined);
  assert.equal(a.status,'INVALID');
  a.save({wasm,logs:[]});
  assert.deepEqual(slot().read().wasm,wasm);
  const b=compilerCache(file,'blocked','v1');
  b.save({wasm,logs:[]});
  assert.equal(b.status,'UNCACHED');
});
test('timing and recovery advice identify failing stages',()=>{
  const r={stages:[{name:'compiler',status:'PASS',elapsedMs:2},{name:'ledger',status:'FAIL',error:'port in use',elapsedMs:30}]};
  finishRun(r,32);
  assert.equal(r.performance.slowest,'ledger');
  assert.match(r.nextSteps[0],/18274/);
  assert.equal(r.performance.hits,0);
});
test('single-source reuse checks current policy and invalidates headers and source',{skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
  const cwd=folder(t);
  const run=(...args)=>spawnSync(process.execPath,[path.join(root,'scripts/test-project.mjs'),'--offline','--compile-only','--coverage-budget','0',...args],{cwd,encoding:'utf8',timeout:180000});
  const source=path.join(cwd,'hook.c');
  fs.copyFileSync(path.join(root,'assets/examples/minimal.c'),source);
  function check(expected,...args){
    const p=run(...args);
    assert.equal(p.status,0,p.stderr);
    const report=JSON.parse(p.stdout);
    assert.equal(report.artifacts[0].cache,expected);
    assert.ok(report.performance.totalMs>0);
    return report;
  }
  const first=check('MISS'),again=check('HIT');
  assert.equal(first.modules[0].sha256,again.modules[0].sha256);
  assert.notEqual(first.out,again.out);
  fs.writeFileSync(path.join(cwd,'extra.h'),'// new header');
  check('CHANGED');
  fs.appendFileSync(source,'\n// changed\n');
  check('CHANGED');
  check('DISABLED','--no-cache');
  fs.mkdirSync(path.join(cwd,'protocol'));
  fs.writeFileSync(path.join(cwd,'protocol/policy.json'),JSON.stringify({maxBytes:1,allowedImports:[],allowedExports:[],requiredImports:[],requiredExports:[]}));
  const bad=run('--summary');
  assert.equal(bad.status,1);
  assert.equal(bad.stdout,'');
  assert.match(bad.stderr,/WASM cache hits  1\/1/);
  assert.match(bad.stderr,/Next  .*build.log/);
});
