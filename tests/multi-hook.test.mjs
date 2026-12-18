import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadSuite,mockSuite,delta} from '../scripts/multi-hook.mjs';
import {digest} from '../scripts/handler-inputs.mjs';
import {reviewSuite} from '../assets/examples/deploy/probe-suite.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>JSON.parse(fs.readFileSync(file));
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'multi hook '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function run(dir,script,...argv){
  return spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...argv],
    {cwd:dir,encoding:'utf8',timeout:180000});
}
test('exact namespace changes include deletions and exclude untouched keys',()=>{
  const prior={a:{k:'01',u:'03'},b:{k:'02'}};
  assert.deepEqual(delta(prior,{a:{u:'03'},b:{k:'04'}}),{'a:k':null,'b:k':'04'});
});
test('shared-state includes a runnable independent suite and strict schema checks',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},async t=>{
    const dir=temp(t);
    const init=run(dir,'init-project','--name','levels','--template','shared-state','--out','project');
    assert.equal(init.status,0,init.stderr);
    const cwd=path.join(dir,'project'),build=path.join(cwd,'build');
    const compiled=run(cwd,'build-handlers','--compile-only','--source','hook/src','--policies','hook/config/policies',
      '--manifest','hook/config/handlers.json','--out',build);
    assert.equal(compiled.status,0,compiled.stderr);
    const file=path.join(cwd,'tests/chain.json'),suite=read(file);
    const load=(edit,external=false)=>{
      const data=structuredClone(suite);
      edit(data);
      fs.writeFileSync(file,JSON.stringify(data));
      return loadSuite(file,external?undefined:build);
    };
    const loaded=load(()=>{});
    assert.throws(()=>loadSuite(file,build,{native:true}),/successful handler build/);
    const result=await mockSuite(loaded);
    assert.equal(result.result,'PASS');
    assert.equal(result.results.length,4);
    assert.deepEqual(result.results[1].changes,{});
    assert.equal(result.results[1].runs[1][2],'44e');
    const wrong=await mockSuite(load(s=>s.cases[1].expect.runs[1][2]='44f'));
    assert.equal(wrong.result,'FAIL');
    assert.deepEqual(wrong.results[1].mismatches,['runs']);
    assert.equal(wrong.notRun.length,2);
    const split=await mockSuite(load(s=>{
      s.hooks[1].namespace='72'.repeat(32);
      s.cases=s.cases.slice(0,1);
      s.cases[0].expect={runs:[['writer','accept','0'],['limit','rollback','44d']],changes:[]};
    }));
    assert.equal(split.result,'PASS');
    assert.ok(Object.values(split.state).every(s=>!Object.keys(s).length));
    for(const bad of [
      s=>s.hooks.reverse(),s=>s.hooks[0].types=['SetHook'],s=>s.hooks[0].namespace='01',
      s=>s.cases[0].expect.runs.pop(),s=>s.cases[0].expect.runs.reverse(),
      s=>s.cases[1].expect.changes=s.cases[0].expect.changes,
      s=>s.cases[0].params.setting='zz',s=>s.cases[0].unexpected=true,
      s=>s.cases[0].expect.runs[0][2]='-1',s=>s.cases[0].name=s.cases[1].name
    ])assert.throws(()=>load(bad));
    function external(s){
      for(const h of s.hooks){
        h.wasm='../build/'+h.name+'/artifact/hook.cleaned.wasm';
        h.sha256=digest(fs.readFileSync(path.resolve(path.dirname(file),h.wasm)));
      }
    }
    assert.equal((await mockSuite(load(external,true))).result,'PASS');
    assert.throws(()=>load(s=>{external(s);s.hooks[0].sha256='00'.repeat(32);},true),/digest/);
  });

test('saved standalone suites match the mock and reject changed observations',
  {skip:!process.env.XAHAU_MULTI_REPLAY},async t=>{
    const rows=read(process.env.XAHAU_MULTI_REPLAY);
    assert.ok(rows.length);
    for(const {file,build,receipts} of rows){
      const suite=loadSuite(file,build,{native:true});
      const snapshot=read(receipts);
      const replay=reviewSuite(suite,snapshot);
      assert.equal(replay.result,'PASS');
      const checked=run(temp(t),'test-chain','--suite',file,'--build',build,'--replay',receipts,'--compare');
      assert.equal(checked.status,0,checked.stderr+checked.stdout);
      assert.equal(JSON.parse(checked.stdout).finalStateMatches,true);
      for(const edit of [
        d=>d.receipts[2].receipt.Hooks.reverse(),
        d=>d.receipts[3].receipt.meta.HookExecutions.reverse(),
        d=>d.receipts[3].receipt.validated=false,
        d=>d.snapshots[0].ledger++,
        d=>d.receipts.pop()
      ]){
        const copy=structuredClone(snapshot);edit(copy);
        assert.throws(()=>reviewSuite(suite,copy));
      }
      snapshot.snapshots[0].state[suite.modules[0].namespace]['ff'.repeat(32)]='aa';
      assert.equal(reviewSuite(suite,snapshot).result,'FAIL');
    }
  });
