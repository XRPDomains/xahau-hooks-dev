import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyzeModule} from '../scripts/project-cases.mjs';
import {discoverNetwork,paymentPartial} from '../scripts/discover-network.mjs';
import {network,simulate} from '../scripts/payment-network.mjs';

test('discovery decodes only bounded positive native amounts sent to known aliases',()=>{
  const account='ab'.repeat(20),ids=new Map([['recipient',account]]);
  const blob='1200006140000000000000648314'+account;
  assert.deepEqual(paymentPartial(blob,ids),{to:'recipient',amount:'100'});
  for(const bad of [blob+'00',blob.slice(0,-2),blob.replace('6140','6180'),blob.replace('6483','0083'),blob.replace('6483','64aa')])
    assert.throws(()=>paymentPartial(bad,ids));
  assert.throws(()=>paymentPartial(blob,new Map()),/outside/);
});

const dir=process.env.XAHAU_NETWORK_REPLAY;
test('dynamic parameter reads produce portable sibling and descendant cases without a plan',{skip:!dir},async()=>{
  const build=path.join(dir,'build');
  const wasm=path.join(build,'artifact/hook.cleaned.wasm');
  const m=analyzeModule('main',fileURLToPath(new URL('../assets/examples/relay.c',import.meta.url)),wasm);
  const log={};
  const found=await discoverNetwork([m],build,{'--ledger':true,'--payment':'725000'},log);
  assert.equal(log.status,'OBSERVED');
  assert.equal(found.origin,'DISCOVERED');
  assert.deepEqual(found.plan.payments.map(p=>p.amount),['725000','100','50','25']);
  assert.deepEqual(found.plan.payments.slice(1,3).map(p=>p.parent),[0,0]);
  assert.ok([1,2].includes(found.plan.payments[3].parent));
  assert.equal(found.plan.expectState.length,3);
  assert.deepEqual(Object.keys(found.plan.accounts.entry[0].params),['a','b']);
  const aliases=Object.keys(found.plan.accounts);
  const ids=Object.fromEntries(aliases.map((k,i)=>[k,(i+10).toString(16).repeat(40)]));
  const replay=await simulate(network(found.plan,build,['main'],true,ids));
  assert.deepEqual(replay.trace,found.trace);
  const shallow=await discoverNetwork([m],build,{'--depth':'1'});
  assert.equal(shallow.plan.payments.length,3);
  await assert.rejects(discoverNetwork([m],build,{'--budget':'1'}),/No complete payment network/);
  await assert.rejects(discoverNetwork([m],build,{'--hook-params':'a='+'ab'.repeat(20)}),/outside disposable/);
});

test('discovery prioritizes distinct emitters and replays the approved candidate',{skip:!process.env.XAHAU_DISCOVERY_BATCH},async()=>{
  const build=process.env.XAHAU_DISCOVERY_BATCH;
  const names=JSON.parse(fs.readFileSync(path.join(build,'handlers.json'))).items.map(i=>i.name);
  const modules=names.map((name,i)=>analyzeModule(name,fileURLToPath(new URL('../assets/examples/'+['relay','auto-forward'][i]+'.c',import.meta.url)),path.join(build,name,'artifact/hook.cleaned.wasm')));
  const log={};
  const result=await discoverNetwork(modules,build,{'--ledger':true},log);
  assert.deepEqual(log.activeEmitters,[names[1],names[0]]);
  assert.equal(result.plan.payments[2].parent,1);
  assert.deepEqual((await simulate(network(result.plan,build,names,true))).trace,result.trace);
});
