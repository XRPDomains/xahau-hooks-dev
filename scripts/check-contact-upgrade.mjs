import assert from 'node:assert/strict';
import {args,jsonFile,main,print,required} from './lib.mjs';
import {upgradeInputs} from '../assets/examples/deploy/probe-contact-upgrade.mjs';

main(()=>{
  const a=args(process.argv.slice(2),['--dir','--evidence','--out'],['--help']);
  if(a['--help'])return print({usage:'node scripts/check-contact-upgrade.mjs --dir BUILD_DIR --evidence FILE [--out NEW_FILE]',scope:'Local evidence consistency only. No network or signature validation.'});
  const {minimal,v1,v2,old,current}=upgradeInputs(required(a['--dir'],'--dir'));
  const report=jsonFile(required(a['--evidence'],'--evidence'));
  assert.equal(report.scope,'LOCAL_CONTACT_UPGRADE');
  assert.equal(report.result,'PASS');
  assert.equal(report.networkId,2133900);
  const {snapshots,receipts,account}=report;
  const tx=receipts.map(r=>r.receipt);
  assert.deepEqual(tx.map(r=>r.TransactionType),['Payment','SetHook','Invoke','Invoke','Invoke','SetHook','Invoke','Invoke']);
  const other=tx[0].Account;
  assert.equal(tx[0].Destination,account);
  assert.notEqual(other,account);
  assert.equal(new Set(receipts.map(r=>r.hash)).size,8);
  for(const [i,r] of tx.entries()){
    assert.equal(r.validated,true);
    assert.equal(r.meta.TransactionResult,'tesSUCCESS');
    assert.equal(r.hash,receipts[i].hash);
    assert.equal(r.NetworkID,report.networkId);
    if(i){
      assert.equal(r.Account,account);
      assert.ok(r.ledger_index>tx[i-1].ledger_index);
    }
    if(r.TransactionType==='Invoke'){
      assert.equal(r.Destination,i===6?other:undefined);
      const runs=r.meta.HookExecutions.map(x=>x.HookExecution).filter(x=>x.HookAccount===account);
      assert.deepEqual(runs.map(x=>x.HookHash),[minimal.hash,i<5?v1.hash:v2.hash]);
      for(const x of runs){assert.equal(x.HookResult,3);assert.equal(x.HookReturnCode,'0');}
    }
  }
  const ns='43'.repeat(32);
  assert.deepEqual(tx[1].Hooks.map(h=>h.Hook.CreateCode),[minimal.code,v1.code]);
  assert.deepEqual(tx[1].Hooks.map(h=>h.Hook.HookNamespace),['44'.repeat(32),ns]);
  assert.equal(tx[5].Hooks.length,2);
  assert.deepEqual(tx[5].Hooks[0],{Hook:{}});
  const replacement=tx[5].Hooks[1].Hook;
  assert.equal(replacement.CreateCode,v2.code);
  assert.equal(replacement.Flags,1);
  assert.equal(replacement.HookNamespace,ns);
  assert.deepEqual(snapshots.map(s=>s.stage),['before','installed','directed','updated']);
  const expected={};
  for(const [name,addr] of [['alice',account],['bob',other],['carol',account]])
    expected[old.stateKey('contact',{name})]=old.encodeState('contact',{account:addr});
  const alice=old.stateKey('contact',{name:'alice'});
  const prior=expected[alice];
  for(const [i,s] of snapshots.entries()){
    assert.equal(s.ledger,tx[i+4].ledger_index);
    assert.equal(s.namespace,ns);
    assert.deepEqual(s.hashes,[minimal.hash,i===0?v1.hash:v2.hash]);
    if(i===3)expected[alice]=current.encodeState('contact',{account:other});
    assert.deepEqual(s.records,expected,'Unexpected contact state at '+s.stage);
    for(const [key,value] of Object.entries(expected))
      assert.deepEqual(s.decoded[key],current.decodeState('contact',value));
  }
  const changes=r=>r.meta.AffectedNodes.map(n=>n.ModifiedNode??n.CreatedNode??n.DeletedNode)
    .filter(n=>n?.LedgerEntryType==='HookState');
  assert.equal(changes(tx[5]).length,0);
  assert.equal(changes(tx[6]).length,0);
  const last=changes(tx[7]);
  assert.equal(last.length,1);
  assert.equal(last[0].FinalFields.HookStateKey,alice);
  assert.equal(last[0].PreviousFields.HookStateData,prior);
  assert.equal(last[0].FinalFields.HookStateData,expected[alice]);
  assert.throws(()=>old.decodeState('contact',expected[alice]));
  print({scope:'OFFLINE_CONTACT_REVIEW',result:'PASS',networkId:report.networkId,buildVersion:report.buildVersion,
    checks:'Local file consistency only',ledgers:snapshots.map(s=>s.ledger),transactions:tx.length,
    before:[minimal.hash,v1.hash],after:[minimal.hash,v2.hash],updated:['alice'],unchanged:['bob','carol']},a['--out']);
});
