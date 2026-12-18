import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {decodeAccount} from '../../../scripts/account-codec.mjs';
import {blankState,codeOf,delta} from '../../../scripts/multi-hook.mjs';
import {timeline} from '../../../scripts/async-timeline.mjs';
import {install,transaction,namespaceState} from './probe-suite.mjs';

const accountId=s=>decodeAccount(s).toString('hex');
function executions(suite,r,account,callback){
  return (r.meta.HookExecutions??[]).map(x=>x.HookExecution)
    .filter(e=>e.HookAccount===account&&!!(e.Flags&2)===callback)
    .map(e=>{
      const mod=suite.modules.find(m=>m.hookHash===e.HookHash);
      assert.ok(mod&&e.HookResult===3,'Unexpected execution');
      return [mod.name,'accept',codeOf(e.HookReturnCode)];
    });
}

export async function probeEmission({suite,client,root,owner,user,submit,receipts,out,plan,build}){
  const account=owner.classicAddress,peer=user.classicAddress;
  const {scenario,emitter}=plan;
  const [start,end]=scenario.events;
  const fixture=start.fixtures?.[emitter]??start.transaction.fixture;
  const index=suite.modules.findIndex(m=>m.name===emitter);
  assert.ok(index>=0&&suite.cases.length===1);
  const installation=install(suite),hook=installation.Hooks[index].Hook;
  delete hook.HookCanEmit;
  if(fixture.hookParameters?.length){
    hook.HookParameters=fixture.hookParameters.map(p=>{
      if(plan.bindPeer.includes(p.name))p.value=accountId(peer);
      return {HookParameter:{HookParameterName:p.name.toUpperCase(),HookParameterValue:p.value.toUpperCase()}};
    });
  }
  for(const Destination of [account,peer])
    await submit(root,{TransactionType:'Payment',Destination,Amount:'10000000000'});
  const set=await submit(owner,installation);
  const created=set.meta.AffectedNodes.map(n=>n.CreatedNode).find(n=>n?.LedgerEntryType==='Hook');
  assert.deepEqual(created.NewFields.Hooks.map(h=>h.Hook.HookHash),suite.modules.map(m=>m.hookHash));
  const c=suite.cases[0];
  const parent=await submit(c.route==='incoming'?user:owner,transaction(c,account,peer));
  const pending=await namespaceState(client,suite,account,parent.ledger_index);
  const emitted=parent.meta.HookExecutions.map(x=>x.HookExecution).filter(e=>e.HookEmitCount);
  assert.equal(emitted.length,1);
  assert.equal(emitted[0].HookHash,suite.modules[index].hookHash);
  assert.equal(emitted[0].HookEmitCount,1);
  let child;
  for(let i=0;i<8&&!child;i++){
    await client.request({command:'ledger_accept'});
    const ledger=(await client.request({command:'ledger',ledger_index:'validated',transactions:true})).result.ledger;
    for(const hash of ledger.transactions){
      const row=(await client.request({command:'tx',transaction:hash,binary:false})).result;
      if(row.EmitDetails?.EmitParentTxnID===parent.hash){
        assert.ok(!child,'Unexpected second child');
        child=row;
      }
    }
  }
  assert.ok(child,'No matching child within eight ledgers');
  const settled=await namespaceState(client,suite,account,child.ledger_index);
  const data={scope:'LOCAL_EMISSION',account,peer,receipts,child,pending,settled};
  fs.writeFileSync(out,JSON.stringify(data,null,2)+'\n');
  assert.equal(child.validated,true);
  assert.equal(child.Account,account);
  assert.equal(child.EmitDetails.EmitHookHash,suite.modules[index].hookHash);
  assert.equal(child.EmitDetails.EmitGeneration,1);
  assert.equal(child.meta.TransactionResult,'tesSUCCESS');
  assert.equal(child.TransactionType,'Payment');
  assert.match(child.Amount,/^[1-9][0-9]*$/);
  assert.ok(child.ledger_index>parent.ledger_index);
  scenario.account=accountId(account);
  scenario.peer=accountId(peer);
  start.id=parent.hash;
  start.ledger=parent.ledger_index;
  end.id=fixture.emittedId=child.hash;
  end.ledger=child.ledger_index;
  end.fields={524289:scenario.account,524291:accountId(child.Destination),
    393217:(0x4000000000000000n+BigInt(child.Amount)).toString(16)};
  const actual=await timeline(scenario,scenario.hooks?{build}:{wasm:path.join(build,fs.existsSync(path.join(build,'handlers.json'))?emitter:'','artifact/hook.cleaned.wasm')});
  const [initial,final]=actual.trace;
  assert.deepEqual(initial.runs,executions(suite,parent,account,false));
  assert.deepEqual(final.runs,executions(suite,child,account,true));
  assert.deepEqual(initial.changes,delta(blankState(suite.modules),pending));
  assert.deepEqual(final.changes,delta(pending,settled));
  assert.deepEqual(actual.state,settled);
  if(initial.partials.length===1&&/^12000061[0-9a-f]{16}8314[0-9a-f]{40}$/.test(initial.partials[0].partial)){
    const bytes=Buffer.from(initial.partials[0].partial,'hex');
    assert.equal(String(bytes.readBigUInt64BE(4)&0x3fffffffffffffffn),child.Amount);
    assert.equal(bytes.subarray(14).toString('hex'),end.fields[524291]);
  }
  const result={scope:data.scope,account,parent:parent.hash,child:child.hash,callbacks:final.runs.length,
    parentLedger:start.ledger,childLedger:end.ledger,cases:1,finalStateMatches:true,result:'PASS'};
  fs.writeFileSync(out,JSON.stringify({...data,scenario,actual,result},null,2)+'\n');
  return result;
}
