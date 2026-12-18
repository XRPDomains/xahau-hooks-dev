import assert from 'node:assert/strict';
import fs from 'node:fs';
import {blankState,checkStep,codeOf} from '../../../scripts/multi-hook.mjs';
import {maskFor} from '../../../scripts/hookon-lib.mjs';
import {hex} from '../../../scripts/lib.mjs';

export function install(suite){
  return {TransactionType:'SetHook',Hooks:suite.modules.map(m=>({Hook:{
    CreateCode:m.bytes.toString('hex').toUpperCase(),HookNamespace:m.namespace.toUpperCase(),
    HookOn:m.mask,HookApiVersion:0,HookCanEmit:maskFor([]),
    ...(m.hookParameters?.length?{HookParameters:m.hookParameters.map(p=>({HookParameter:{
      HookParameterName:p.name.toUpperCase(),HookParameterValue:p.value.toUpperCase()
    }}))}:{})
  }}))};
}
export function transaction(c,account,peer){
  const tx={TransactionType:c.type};
  if(c.route!=='self')tx.Destination=c.route==='incoming'?account:peer;
  if(c.amount)tx.Amount=c.amount;
  if(c.params.length)tx.HookParameters=c.params.map(p=>({HookParameter:{
    HookParameterName:p.name.toUpperCase(),HookParameterValue:p.value.toUpperCase()
  }}));
  return tx;
}
function validate(r,account,expected,tx){
  assert.equal(r.validated,true);
  assert.equal(r.NetworkID,2133900);
  assert.equal(r.Account,account);
  assert.equal(r.meta.TransactionResult,expected);
  for(const key of ['TransactionType','Destination','Amount','HookParameters','Hooks'])
    assert.deepEqual(r[key],tx[key],'Receipt differs at '+key);
}
function verifyStep(suite,c,r,prior,current,account,peer){
  validate(r,c.route==='incoming'?peer:account,c.rejected?'tecHOOK_REJECTED':'tesSUCCESS',transaction(c,account,peer));
  const runs=(r.meta.HookExecutions??[]).map(({HookExecution:e},i)=>{
    assert.equal(e.HookAccount,account);
    assert.equal(e.HookExecutionIndex,i);
    assert.ok(e.HookResult===2||e.HookResult===3,'Unexpected HookResult');
    assert.equal(e.HookEmitCount,0,'Emission settlement unsupported');
    const m=suite.modules.find(m=>m.hookHash===e.HookHash);
    assert.ok(m,'Unknown execution hash');
    return [m.name,e.HookResult===2?'rollback':'accept',codeOf(e.HookReturnCode)];
  });
  if(c.rejected)assert.ok(!r.meta.AffectedNodes.some(n=>(n.CreatedNode??n.ModifiedNode??n.DeletedNode)?.LedgerEntryType==='HookState'));
  for(const entries of Object.values(current)){
    assert.ok(entries&&typeof entries==='object'&&!Array.isArray(entries));
    for(const [k,v] of Object.entries(entries)){hex(k,32);hex(v);}
  }
  return {...checkStep(c,runs,prior,current),hash:r.hash,ledger:r.ledger_index};
}

export function reviewSuite(suite,data){
  assert.equal(data.scope,'LOCAL_SUITE');
  assert.equal(data.suiteSha256,suite.suiteSha256);
  const {account,peer,receipts,snapshots}=data;
  assert.notEqual(account,peer);
  assert.equal(receipts.length,suite.cases.length+3);
  assert.equal(snapshots.length,suite.cases.length);
  const tx=receipts.map(({hash,receipt:r},i)=>{
    assert.match(hash,/^[0-9A-F]{64}$/);
    assert.equal(r.hash,hash);
    if(i)assert.ok(r.ledger_index>receipts[i-1].receipt.ledger_index);
    return r;
  });
  assert.equal(new Set(tx.map(r=>r.hash)).size,tx.length);
  for(const [i,Destination] of [account,peer].entries())
    validate(tx[i],'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh','tesSUCCESS',{TransactionType:'Payment',Destination,Amount:'10000000000'});
  validate(tx[2],account,'tesSUCCESS',install(suite));
  const created=tx[2].meta.AffectedNodes.map(n=>n.CreatedNode).find(n=>n?.LedgerEntryType==='Hook');
  assert.equal(created.NewFields.Account,account);
  assert.deepEqual(created.NewFields.Hooks.map(h=>h.Hook.HookHash),suite.modules.map(m=>m.hookHash));
  let state=blankState(suite.modules);
  const results=suite.cases.map((c,i)=>{
    const snap=snapshots[i],r=tx[i+3];
    assert.equal(snap.ledger,r.ledger_index);
    const result=verifyStep(suite,c,r,state,snap.state,account,peer);
    state=snap.state;
    return result;
  });
  return {scope:'OFFLINE_SUITE_REVIEW',result:results.every(r=>r.result==='PASS')?'PASS':'FAIL',
    suiteSha256:suite.suiteSha256,account,peer,results,state,networkAuthentication:'NOT_RUN'};
}

// Only invoked inside the existing network-checked, disposable standalone runner.
export async function probeSuite({suite,client,root,owner,user,submit,receipts,out}){
  const account=owner.classicAddress,peer=user.classicAddress;
  for(const Destination of [account,peer])
    await submit(root,{TransactionType:'Payment',Destination,Amount:'10000000000'});
  await submit(owner,install(suite));
  const inventory=(await client.request({command:'account_objects',account,type:'hook',ledger_index:'validated'})).result;
  assert.equal(inventory.marker,undefined);
  assert.deepEqual(inventory.account_objects.flatMap(o=>o.Hooks??[]).map(h=>h.Hook.HookHash),suite.modules.map(m=>m.hookHash));
  let state=blankState(suite.modules);
  const snapshots=[];
  const data={scope:'LOCAL_SUITE',suiteSha256:suite.suiteSha256,account,peer,receipts,snapshots};
  for(const c of suite.cases){
    const r=await submit(c.route==='incoming'?user:owner,transaction(c,account,peer),c.rejected?'tecHOOK_REJECTED':'tesSUCCESS');
    const next=await namespaceState(client,suite,account,r.ledger_index);
    snapshots.push({ledger:r.ledger_index,state:next});
    fs.writeFileSync(out,JSON.stringify({...data,scope:'LOCAL_SUITE_IN_PROGRESS'},null,2)+'\n');
    const check=verifyStep(suite,c,r,state,next,account,peer);
    if(check.result!=='PASS')throw new Error(c.name+' mismatch: '+JSON.stringify(check));
    state=next;
  }
  const result=reviewSuite(suite,data);
  assert.equal(result.result,'PASS');
  fs.writeFileSync(out,JSON.stringify(data,null,2)+'\n');
  return {scope:data.scope,result:'PASS',account,cases:suite.cases.length,out};
}

export async function namespaceState(client,suite,account,ledger){
    const next=blankState(suite.modules);
    for(const ns of Object.keys(next)){
      let result;
      try{
        result=(await client.request({command:'account_namespace',account,namespace_id:ns.toUpperCase(),ledger_index:ledger})).result;
      }catch(e){
        // An installed read-only handler can have no namespace directory yet.
        if(e.data?.error==='namespaceNotFound')continue;
        throw e;
      }
      assert.equal(result.marker,undefined,'Incomplete namespace read');
      assert.equal(result.ledger_index,ledger);
      for(const e of result.namespace_entries)next[ns][e.HookStateKey.toLowerCase()]=e.HookStateData.toLowerCase();
    }
    return next;
}
