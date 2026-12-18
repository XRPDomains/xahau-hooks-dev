import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {jsonFile} from '../../../scripts/lib.mjs';
import {createInterface} from '../../../scripts/interface-codec.mjs';
import {maskFor,typeIds} from '../../../scripts/hookon-lib.mjs';

export function upgradeInputs(dir){
  const load=name=>{
    const report=jsonFile(path.join(dir,name,'evidence.json'));
    assert.equal(report.result,'BUILT_AND_GUARD_CHECKED');
    assert.equal(report.guard,'PASS');
    assert.equal(report.structure,'PASS');
    if(name!=='minimal'){
      assert.equal(report.mock,'PASS');
      assert.equal(report.caseCount,16);
    }
    const wasm=fs.readFileSync(path.join(dir,name,'artifact/hook.cleaned.wasm'));
    assert.equal(crypto.createHash('sha256').update(wasm).digest('hex'),report.sha256);
    return {code:wasm.toString('hex').toUpperCase(),
      hash:crypto.createHash('sha512').update(wasm).digest('hex').slice(0,64).toUpperCase()};
  };
  const [minimal,v1,v2]=['minimal','v1','v2'].map(load);
  assert.equal(new Set([minimal.hash,v1.hash,v2.hash]).size,3);
  const old=createInterface(jsonFile(path.join(dir,'v1.json')));
  const current=createInterface(jsonFile(path.join(dir,'v2.json')));
  return {minimal,v1,v2,old,current};
}

export async function probeContactUpgrade({client,root,owner,submit,receipts,info,dir}){
  const {minimal,v1,v2,old,current}=upgradeInputs(dir);
  const account=owner.classicAddress,other=root.classicAddress;
  const ns='43'.repeat(32),neighbor='44'.repeat(32);
  const entry=(module,namespace,flags=0)=>({Hook:{CreateCode:module.code,HookNamespace:namespace,
    HookOn:maskFor(typeIds('Invoke')),HookApiVersion:0,...(flags?{Flags:flags}:{})}});
  const snapshots=[];
  const expected={};
  async function snapshot(stage,module,receipt){
    const objects=(await client.request({command:'account_objects',type:'hook',account,ledger_index:'validated'})).result;
    assert.equal(objects.marker,undefined);
    const hashes=objects.account_objects.flatMap(o=>o.Hooks??[]).map(h=>h.Hook?.HookHash).filter(Boolean);
    assert.deepEqual(hashes,[minimal.hash,module.hash]);
    const state=(await client.request({command:'account_namespace',account,namespace_id:ns,ledger_index:'validated'})).result;
    assert.equal(state.marker,undefined);
    assert.ok(state.ledger_index>=receipt.ledger_index);
    const records=Object.fromEntries(state.namespace_entries.map(e=>[e.HookStateKey,e.HookStateData]));
    assert.deepEqual(records,expected);
    const decoded=Object.fromEntries(Object.entries(records).map(([key,hex])=>[key,current.decodeState('contact',hex)]));
    snapshots.push({stage,hashes,namespace:ns,ledger:state.ledger_index,records,decoded});
  }
  async function write(name,addr,module,writer,directed=false){
    const receipt=await submit(owner,{TransactionType:'Invoke',...(directed?{Destination:other}:{}),
      HookParameters:writer.encodeParameters('set',{name,addr})});
    const executions=receipt.meta.HookExecutions.map(x=>x.HookExecution).filter(e=>e.HookAccount===account);
    assert.deepEqual(executions.map(e=>e.HookHash),[minimal.hash,module.hash]);
    for(const e of executions){assert.equal(e.HookResult,3);assert.equal(e.HookReturnCode,'0');}
    if(!directed)expected[writer.stateKey('contact',{name})]=writer.encodeState('contact',{account:addr});
    return receipt;
  }
  await submit(root,{TransactionType:'Payment',Destination:account,Amount:'1000000000'});
  await submit(owner,{TransactionType:'SetHook',Hooks:[entry(minimal,neighbor),entry(v1,ns)]});
  await write('alice',account,v1,old);
  await write('bob',other,v1,old);
  await snapshot('before',v1,await write('carol',account,v1,old));
  assert.equal(Object.keys(expected).length,3);
  const changed=await submit(owner,{TransactionType:'SetHook',Hooks:[{Hook:{}},entry(v2,ns,1)]});
  await snapshot('installed',v2,changed);
  await snapshot('directed',v2,await write('alice',other,v2,current,true));
  await snapshot('updated',v2,await write('alice',other,v2,current));
  const key=current.stateKey('contact',{name:'alice'});
  assert.deepEqual(current.decodeState('contact',expected[key]),{version:2,account:other});
  assert.throws(()=>old.decodeState('contact',expected[key]));
  assert.deepEqual(Object.keys(expected).filter(k=>expected[k]!==snapshots[0].records[k]),[key]);
  return {scope:'LOCAL_CONTACT_UPGRADE',result:'PASS',account,networkId:info.network_id,
    buildVersion:info.build_version,snapshots,receipts};
}
