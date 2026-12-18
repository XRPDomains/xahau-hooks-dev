import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {nodeBinary,withStandalone} from '../scripts/standalone.mjs';
import {singleSuite} from '../scripts/project-ledger.mjs';
import {loadSuite} from '../scripts/multi-hook.mjs';
import {reviewSuite} from '../assets/examples/deploy/probe-suite.mjs';

const script=fileURLToPath(new URL('../scripts/test-project.mjs',import.meta.url));
const read=p=>JSON.parse(fs.readFileSync(p));
function work(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ledger project '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('ledger invocation rejects compile-only mode and unsupported endpoint flags before setup',t=>{
  const cwd=work(t);
  for(const options of [['--ledger','--compile-only'],['--ledger','--endpoint','ws://localhost'],['--xahaud','bad']]){
    const r=spawnSync(process.execPath,[script,...options],{cwd,encoding:'utf8'});
    assert.equal(r.status,1);
    assert.deepEqual(fs.readdirSync(cwd),[]);
  }
});

test('invalid binary and occupied port fail closed without launching the probe',async t=>{
  const file=path.join(work(t),'xahaud');
  fs.writeFileSync(file,'wrong');
  await assert.rejects(nodeBinary(file,true),/unverified/);
  const server=net.createServer();
  await new Promise((ok,no)=>server.once('error',no).listen(18275,'127.0.0.1',ok));
  t.after(()=>server.close());
  let ran=false;
  await assert.rejects(withStandalone(file,'Ubuntu',{},()=>{ran=true;}),/unavailable/);
  assert.equal(ran,false);
  assert.ok(server.listening);
});

test('single-module conversion preserves payment, installation parameters and deletions',()=>{
  const key='00'.repeat(32);
  const hookParameters=[{name:'01',value:'02'}];
  const fixture={type:0,hookAccount:'11'.repeat(20),hookParameters,parameters:[{name:'61',value:'ff'}],
    fields:{524289:'22'.repeat(20),524291:'11'.repeat(20),393217:'40000000000003e8'}};
  const cases=[{[key]:'03'},{[key]:'03'},{}].map((state,i)=>({name:'call '+i,fixture,
    expect:{outcome:i===1?'rollback':'accept',code:'0',state}}));
  const s=singleSuite({cases},'main');
  assert.deepEqual(s.hooks[0].hookParameters,hookParameters);
  assert.equal(s.cases[0].amount,'1000');
  assert.equal(s.cases[0].route,'incoming');
  assert.deepEqual(s.cases[0].params,{a:'ff'});
  assert.deepEqual(s.cases.map(c=>c.expect.changes),[[['main',key,'03']],[],[['main',key,null]]]);
});

test('offline standalone receipts bind installation, ordered execution and state',
  {skip:!process.env.XAHAU_LEDGER_REPLAY},()=>{
    const dir=process.env.XAHAU_LEDGER_REPLAY;
    const suite=loadSuite(path.join(dir,'ledger/suite.json'),path.join(dir,'build'),{native:true,allowSingle:true});
    const data=read(path.join(dir,'ledger/receipts.json'));
    assert.equal(reviewSuite(suite,data).result,'PASS');
    const changed=structuredClone(data);
    changed.receipts[2].receipt.Hooks[0].Hook.CreateCode='00';
    assert.throws(()=>reviewSuite(suite,changed));
    data.snapshots[0].state[suite.modules[0].namespace]['ff'.repeat(32)]='00';
    assert.equal(reviewSuite(suite,data).result,'FAIL');
  });

test('owned standalone stops after a failed job',
  {skip:!process.env.XAHAU_LEDGER_BINARY},async()=>{
    const file=await nodeBinary(process.env.XAHAU_LEDGER_BINARY,true);
    const status={};
    await assert.rejects(withStandalone(file,process.env.XAHAU_LEDGER_WSL??'Ubuntu',status,()=>{
      assert.equal(status.node,'RUNNING');
      throw new Error('injected job failure');
    }),/injected job failure/);
    assert.equal(status.node,'STOPPED');
  });
