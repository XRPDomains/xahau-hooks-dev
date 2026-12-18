import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {instrumentBranches} from '../scripts/wasm-branches.mjs';
import {coverage,addLedger} from '../scripts/test-coverage.mjs';
import {analyzeModule} from '../scripts/project-cases.mjs';
import {hashFile} from '../scripts/handler-inputs.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
function temp(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'hook coverage '));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  return folder;
}
function moduleBytes(ops){
  const body=[0,...ops,11];
  return Buffer.from([0,97,115,109,1,0,0,0,1,6,1,96,1,127,1,127,3,2,1,0,
    7,7,1,3,114,117,110,0,0,10,body.length+2,1,body.length,...body]);
}

test('conditional counters preserve both truth values, negative operands and original bytes',()=>{
  for(const [op,ops] of [['if',[32,0,4,127,65,4,5,65,13,11]],
    ['br_if',[2,64,32,0,13,0,65,4,15,11,65,13]]]){
    const wasm=moduleBytes(ops),before=Buffer.from(wasm);
    const {probe,sites}=instrumentBranches(wasm);
    assert.deepEqual(wasm,before);
    assert.deepEqual(sites.map(s=>s.op),[op]);
    const original=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
    const measured=new WebAssembly.Instance(new WebAssembly.Module(probe)).exports;
    assert.equal(measured.run(0),original.run(0));
    assert.equal(measured[sites[0].key].value,2);
    assert.equal(measured.run(-3),original.run(-3));
    assert.equal(measured[sites[0].key].value,3);
  }
  assert.equal(instrumentBranches(moduleBytes([32,0])).sites.length,0);
  assert.throws(()=>instrumentBranches(Buffer.from('bad')));
});

test('validated receipt counts separate callback and direct executions',()=>{
  const stats={executions:0,entries:{hook:0,cbak:0},types:{},exits:{},accept:0,rollback:0,emit:0,cbak:0};
  const rows=[{hookHash:'AB',ledger:stats}];
  const event={HookHash:'AB',HookReturnCode:'0',HookResult:3,Flags:2,HookEmitCount:0};
  const data={scope:'LOCAL_NETWORK',txs:[{validated:true,TransactionType:'Payment',meta:{HookExecutions:[{HookExecution:event}]}}]};
  assert.equal(addLedger(data,rows),1);
  assert.deepEqual([stats.types.Payment,stats.cbak,stats.accept],[1,1,1]);
  data.txs[0].validated=false;
  assert.throws(()=>addLedger(data,rows),/Unvalidated/);
});

const dir=process.env.XAHAU_LEDGER_REPLAY;
test('stateful coverage, gate isolation and generated mock replay on checked WASM',{skip:!dir},async t=>{
  const folder=temp(t),journal=path.join(folder,'coverage-inputs.jsonl');
  fs.writeFileSync(journal,'');
  const wasm=path.join(dir,'build/artifact/hook.cleaned.wasm');
  const mod=analyzeModule('main',path.join(root,'assets/examples/owner-setting.c'),wasm);
  const sha256=hashFile(wasm);
  function replay(file,record){
    const p=spawnSync(process.execPath,[path.join(root,'scripts/mock-hook.mjs'),'--wasm',wasm,'--cases',file],
      {encoding:'utf8',env:{...process.env,XAHAU_TEST_CAPTURE:record?journal:''}});
    assert.equal(p.status,0,p.stderr||p.stdout);
  }
  replay(path.join(root,'assets/owner-setting.mock.json'),true);
  const result=await coverage({out:folder,journal,report:{modules:[{sha256}]},modules:[mod],budget:16,minimum:90});
  assert.deepEqual(result.issues,[]);
  assert.equal(result.gate,'FAIL');
  assert.ok(result.baseline.percent<90&&result.extended.percent>=90);
  const report=JSON.parse(fs.readFileSync(path.join(folder,'coverage.json')));
  assert.equal(report.handlers[0].branches.length*2,result.baseline.total);
  for(const saved of report.handlers[0].added)replay(path.join(folder,saved.file),false);
  assert.equal(hashFile(wasm),sha256);
});

test('unsupported coverage never reports full coverage or satisfies a threshold',async t=>{
  const folder=temp(t),journal=path.join(folder,'coverage-inputs.jsonl');
  fs.writeFileSync(journal,'');
  const wasm=path.join(folder,'input');
  fs.writeFileSync(wasm,'bad');
  const result=await coverage({out:folder,journal,report:{modules:[{sha256:hashFile(wasm)}]},
    modules:[{name:'demo',wasm,hints:{triggers:[]}}],budget:0,minimum:1});
  assert.equal(result.gate,'FAIL');
  assert.equal(result.baseline.percent,null);
  assert.equal(result.issues.length,1);
});
