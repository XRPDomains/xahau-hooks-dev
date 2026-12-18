import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {timeline} from '../scripts/async-timeline.mjs';
import {compareReceipts} from '../scripts/async-receipts.mjs';
import {forwardTimeline} from '../assets/examples/deploy/forward-timeline.mjs';
import {digest} from '../scripts/handler-inputs.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>JSON.parse(fs.readFileSync(file));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'async hook '));
const wasm=path.join(dir,'forward/hook.cleaned.wasm');
const skip=!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'));
const evidence=read(path.join(root,'assets/auto-forward-evidence.json'));
function run(script,...args){
  return spawnSync(process.execPath,[path.join(root,script),...args],{encoding:'utf8',cwd:dir,timeout:180000});
}
function compile(file,name){
  const r=run('assets/toolchain/compile.mjs','--source',file,'--out',name);
  assert.equal(r.status,0,r.stderr);
}
before(()=>{if(!skip)compile(path.join(root,'assets/examples/auto-forward.c'),'forward');});
after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const example=()=>forwardTimeline(evidence).scenarios[0];

test('timeline rejects invalid IDs, settlement ordering and callback replay before execution',{skip},async()=>{
  for(const [edit,message] of [
    [e=>e[1].ledger=e[0].ledger,/later ledger/],
    [e=>e[1].id='ff'.repeat(32),/Unknown or discarded/],
    [e=>e[1].kind='repeat',/premature repeat/],
    [e=>e.splice(2,0,e[1]),/Duplicate settlement/],
    [e=>e[2].id=e[0].id,/Reused transaction/],
    [e=>e[1].result='zz',/result byte/]
  ]){
    const s=example();edit(s.events);
    await assert.rejects(timeline(s,{wasm}),message);
  }
});

test('saved receipts match all six ledger events, payment bytes and state snapshots',{skip},async()=>{
  const s=example(),result=await timeline(s,{wasm});
  assert.equal(compareReceipts(s,result,evidence).matched.length,6);
  assert.equal(result.modules[0].sha256,evidence.artifactSha256);
  const records=[evidence.pending.success,evidence.success,evidence.pending.failure,evidence.failed,evidence.pending.retry,evidence.recovered];
  for(const [i,row] of result.trace.entries()){
    assert.deepEqual(Object.values(row.changes),[records[i].hex.toLowerCase()]);
    if(i%2===0){
      const child=evidence.children[i/2],partial=Buffer.from(row.partials[0].partial,'hex');
      assert.equal(String(partial.readBigUInt64BE(4)&0x3fffffffffffffffn),child.amount);
      assert.equal(partial.subarray(14).toString('hex'),s.events[i+1].fields[524291]);
    }
  }
  for(const edit of [c=>c.validated=false,c=>c.amount='7',c=>c.ledgerIndex++,c=>c.emitDetails.EmitParentTxnID='ff'.repeat(32),
    c=>c.hookExecutions[0].HookExecution.Flags=0,c=>c.result='tecDST_TAG_NEEDED']){
    const data=structuredClone(evidence);edit(data.children[0]);
    assert.throws(()=>compareReceipts(s,result,data));
  }
});

test('automatic suite, callback failure, stale delivery, expiry and fixed expectations',{skip},()=>{
  const cli=(...args)=>run('scripts/test-async.mjs','--wasm',wasm,...args);
  const r=cli('--generate','--payment','1000000','--hook-params','savings='+'22'.repeat(20),'--retry-params','op=7265747279','--out','cases');
  assert.equal(r.status,0,r.stderr);
  const suite=read(path.join(dir,'cases/suite.json'));
  const [ok,bad,expired,dup,fault,retry,emit]=suite.expected;
  const status=row=>Object.values(row.changes)[0].slice(2,4);
  assert.equal(status(ok.trace[1]),'02');
  assert.equal(status(bad.trace[1]),'03');
  assert.equal(status(expired.trace[1]),'03');
  assert.deepEqual(dup.trace[2].changes,{});
  assert.deepEqual(fault.trace[1].changes,{});
  assert.equal(fault.trace[1].runs[0][2],'7d5');
  assert.equal(fault.trace[1].result,'00');
  assert.deepEqual(fault.trace[1].faultsReached,['state_set']);
  assert.deepEqual(retry.trace[3].changes,{});
  assert.equal(status(retry.trace[4]),'02');
  assert.equal(emit.trace[0].runs[0][1],'rollback');
  assert.deepEqual(emit.trace[0].emissions,[]);
  assert.equal(cli('--suite','cases/suite.json','--out','fresh').status,0);
  ok.trace[1].runs[0][2]='ff';
  fs.writeFileSync(path.join(dir,'changed.json'),JSON.stringify(suite));
  assert.match(cli('--suite','changed.json','--out','changed').stderr,/mismatch/);
  const pending=example();pending.events.length=1;
  fs.writeFileSync(path.join(dir,'pending.json'),JSON.stringify({version:1,scenarios:[pending]}));
  assert.match(cli('--record','pending.json','--out','pending').stderr,/Unsettled/);
});

test('two emitters settle in reverse order and late rollback discards all effects',{skip},async()=>{
  const source=path.join(dir,'second.c');
  fs.writeFileSync(source,`#include "hookapi.h"
int64_t hook(uint32_t ctx){
  _g(1,1);
  uint8_t blob[3]={0x12,0,0}, id[32];
  if(etxn_reserve(1)!=1 || emit((uint32_t)id,32,(uint32_t)blob,3)!=32)
    return rollback(0,0,9);
  return accept(0,0,0);
}`);
  compile(source,'second');
  const hooks=['forward','second'].map((name,i)=>({name,namespace:(i?'bb':'aa').repeat(32),types:['Payment']}));
  const items=hooks.map(({name})=>{
    const bytes=fs.readFileSync(path.join(dir,name,'hook.cleaned.wasm'));
    fs.mkdirSync(path.join(dir,name,'artifact'));
    fs.writeFileSync(path.join(dir,name,'artifact/hook.cleaned.wasm'),bytes);
    return {name,sha256:digest(bytes),build:'PASS',structure:'PASS'};
  });
  fs.writeFileSync(path.join(dir,'handlers.json'),JSON.stringify({format:'handlers-v1',result:'COMPILED_ONLY',items}));
  fs.writeFileSync(path.join(dir,'routing.json'),JSON.stringify({hooks:[hooks[0],{...hooks[1],types:['Invoke']}]}));
  const generated=run('scripts/test-async.mjs','--build',dir,'--routing','routing.json','--generate','--emitter','forward',
    '--payment','1000000','--hook-params','savings='+'22'.repeat(20),'--out','generated');
  assert.equal(generated.status,0,generated.stderr);
  assert.equal(read(path.join(dir,'generated/trace-1.json')).trace[1].handler,'forward');
  const s=example(),[parent,child]=s.events;
  s.hooks=hooks;
  const id='bb'.repeat(32);
  parent.fixtures={second:{emittedId:id}};
  s.events=[parent,{kind:'settle',ledger:64,id,result:'00'},{...child,ledger:65}];
  const r=await timeline(s,{build:dir});
  assert.equal(r.trace[0].emissions.length,2);
  assert.equal(r.trace[1].callback,'ABSENT');
  assert.equal(r.trace[2].runs[0][0],'forward');
  parent.fixtures.second.faults={emit:{code:-4}};
  await assert.rejects(timeline(s,{build:dir}),/discarded/);
  s.events=[parent];
  const rejected=await timeline(s,{build:dir});
  assert.equal(rejected.trace[0].discarded,1);
  assert.deepEqual(rejected.trace[0].changes,{});
  assert.deepEqual(rejected.pending,[]);
  fs.appendFileSync(source,'\nint64_t cbak(uint32_t reason){_g(2,1);return rollback(0,0,42);}\n');
  compile(source,'refusing');
  const single=example();
  single.events.length=2;
  const refused=await timeline(single,{wasm:path.join(dir,'refusing/hook.cleaned.wasm')});
  assert.deepEqual(refused.trace[1].runs,[['main','rollback','2a']]);
  assert.equal(refused.trace[1].result,'00');
  assert.deepEqual(refused.pending,[]);
});
