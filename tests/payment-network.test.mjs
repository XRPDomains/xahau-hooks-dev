import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {routes,network,simulate} from '../scripts/payment-network.mjs';
import {reviewNetwork} from '../assets/examples/deploy/probe-network.mjs';

const sample=()=>({version:1,accounts:{start:[],router:[{name:'a'}],sink:[]},payments:[
  {from:'start',to:'router',amount:'100'},
  {from:'router',to:'sink',amount:'20',parent:0,via:'a'},
  {from:'router',to:'start',amount:'10',parent:0,via:'a'}
]});

test('network preserves sibling order and rejects ambiguous or cyclic payments',()=>{
  assert.deepEqual(routes(sample()).map(p=>p.generation),[0,1,1]);
  for(const change of [{parent:2},{from:'missing'},{to:'router'},{via:'uninstalled'},{amount:'0'},{to:'sink',amount:'20'},{url:'remote'}]){
    const plan=sample();
    Object.assign(plan.payments[2],change);
    assert.throws(()=>routes(plan));
  }
});

const dir=process.env.XAHAU_NETWORK_REPLAY;
const read=name=>JSON.parse(fs.readFileSync(path.join(dir,'ledger',name+'.json')));
test('replay binds each installation, parent, payment, callback and account state',{skip:!dir},async()=>{
  const input=read('network'),data=read('receipts'),build=path.join(dir,'build');
  const {result}=await reviewNetwork(input,build,data);
  assert.deepEqual([result.accounts,result.installations,result.emissions,result.generations,result.callbacks],[4,2,3,2,3]);
  for(const change of [
    d=>d.receipts[4].receipt.Hooks[0].Hook.HookNamespace='ff'.repeat(32),
    d=>d.txs[3].EmitDetails.EmitParentTxnID=d.txs[0].hash,
    d=>d.txs[1].EmitDetails.EmitGeneration=2,
    d=>d.txs[1].EmitDetails.EmitHookHash='00'.repeat(32),
    d=>d.txs[1].Amount='1',
    d=>d.txs[2].Destination=d.addresses.relay,
    d=>d.txs[3].meta.HookExecutions=[],
    d=>d.txs[1].hash=d.txs[0].hash,
    d=>d.txs.pop(),
    d=>d.state.relay={}
  ]){
    const copy=structuredClone(data);
    change(copy);
    await assert.rejects(reviewNetwork(input,build,copy));
  }
  const plan=input.plan;
  plan.expectState=[{account:'relay',handler:'main',payment:3,value:'01'}];
  await assert.rejects(simulate(network(plan,build,input.names,true)),/Final state mismatch/);
  plan.accounts.relay[0].params.a='$missing';
  assert.throws(()=>network(plan,build,input.names,true),/Invalid parameter/);
});
