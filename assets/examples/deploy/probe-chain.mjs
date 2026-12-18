import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {maskFor,typeIds} from '../../../scripts/hookon-lib.mjs';
import {jsonFile} from '../../../scripts/lib.mjs';

// Only called after the local runner has confirmed dedicated network + ledger_accept.
export async function probeChain({client,root,owner,submit,receipts,info,dir}){
  const entries=jsonFile(path.join(dir,'batch.json')).items;
  const hashes=[],hooks=[];
  const account=owner.classicAddress;
  const cases=[[0,'minimal.c','Invoke'],[1,'owner-setting.c','Invoke'],[5,'uritoken-issuer.c','URITokenMint']];
  for(const [i,name,trigger] of cases){
    const row=entries[i];
    const activation=maskFor(typeIds(trigger));
    assert.equal(row.source,name);
    assert.equal(row.guard,'PASS');
    assert.equal(row.id,String(i+1).padStart(4,'0'));
    const wasm=fs.readFileSync(path.join(dir,row.id,'artifact/hook.cleaned.wasm'));
    assert.equal(crypto.createHash('sha256').update(wasm).digest('hex'),row.sha256);
    hashes.push(crypto.createHash('sha512').update(wasm).digest('hex').slice(0,64).toUpperCase());
    hooks.push({Hook:{CreateCode:wasm.toString('hex').toUpperCase(),HookOn:activation,
      HookNamespace:String(i+1).padStart(2,'0').repeat(32),HookApiVersion:0}});
  }
  await submit(root,{TransactionType:'Payment',Destination:account,Amount:'1000000000'});
  await submit(owner,{TransactionType:'SetHook',Hooks:hooks});
  const inventory=(await client.request({command:'account_objects',account,type:'hook',ledger_index:'validated'})).result;
  assert.equal(inventory.marker,undefined);
  const installed=inventory.account_objects.flatMap(o=>o.Hooks??[]).map(h=>h.Hook?.HookHash).filter(Boolean);
  assert.deepEqual(installed,hashes);
  const invoke=async(value,destination)=>{
    const receipt=await submit(owner,{TransactionType:'Invoke',...(destination?{Destination:destination}:{}),
      HookParameters:[{HookParameter:{HookParameterName:'73657474696E67',HookParameterValue:value}}]});
    const executions=receipt.meta.HookExecutions.map(r=>r.HookExecution).filter(e=>e.HookAccount===account);
    assert.deepEqual(executions.map(e=>e.HookHash),hashes.slice(0,2));
    for(const e of executions){assert.equal(e.HookResult,3);assert.equal(e.HookReturnCode,'0');}
    // On 2026.10.13 the execution counter can be zero for a newly created HookState.
    const changes=receipt.meta.AffectedNodes.map(n=>n.CreatedNode??n.ModifiedNode??n.DeletedNode)
      .filter(n=>n?.LedgerEntryType==='HookState');
    assert.equal(changes.length,destination?0:1);
    if(!destination)assert.equal(changes[0].NewFields.HookStateData,'01000000000000002A');
    const state=(await client.request({command:'account_namespace',account,namespace_id:hooks[1].Hook.HookNamespace,
      ledger_index:'validated'})).result;
    assert.equal(state.marker,undefined);
    assert.ok(state.ledger_index>=receipt.ledger_index);
    assert.equal(state.namespace_entries.find(e=>e.HookStateKey==='00'.repeat(31)+'01')?.HookStateData,'01000000000000002A');
  };
  await invoke('000000000000002A');
  await invoke('000000000000002B',root.classicAddress);
  const uriLengths=[8,192,193,200];
  for(const size of uriLengths){
    const URI=Buffer.from('ipfs://'+'x'.repeat(size-7)).toString('hex').toUpperCase();
    const mint=await submit(owner,{TransactionType:'URITokenMint',URI,Flags:0});
    const hooks=mint.meta.HookExecutions.map(r=>r.HookExecution).filter(e=>e.HookAccount===account);
    assert.deepEqual(hooks.map(e=>e.HookHash),[hashes[2]]);
    assert.equal(hooks[0].HookResult,3);
    assert.equal(hooks[0].HookReturnCode,'0');
    const token=mint.meta.AffectedNodes.map(n=>n.CreatedNode).find(n=>n?.LedgerEntryType==='URIToken');
    assert.equal(token?.NewFields.URI,URI);
    assert.equal(token.NewFields.Owner,account);
  }
  return {uriLengths,scope:'LOCAL_STANDALONE_CHAIN',networkId:info.network_id,buildVersion:info.build_version,
    result:'PASS',hashes,account,receipts,selfWrite:'42',afterDirectedInvoke:'42'};
}
