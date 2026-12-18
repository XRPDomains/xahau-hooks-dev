import assert from 'node:assert/strict';
import {decodeAccount} from './account-codec.mjs';
import {hex} from './lib.mjs';
import {codeOf} from './multi-hook.mjs';

const account=s=>decodeAccount(s).toString('hex');
const id=s=>hex(s,32).toString('hex');

// Compare selected normalized receipts. This is offline consistency checking only.
export function compareReceipts(scenario,run,data){
  const hashes=new Set(),matched=[];
  const module=name=>run.modules.find(m=>m.name===name);
  for(const [i,t] of run.trace.entries()){
    assert.notEqual(t.kind,'repeat','Synthetic callbacks cannot be compared to ledger transactions');
    const parent=t.kind==='parent';
    const entries=(parent?data.parents:data.children).filter(row=>id(row.hash)===t.id);
    assert.equal(entries.length,1,'Expected one matching receipt per event');
    const [row]=entries;
    assert.equal(row.validated,true);
    assert.equal(row.ledgerIndex,t.ledger);
    assert.ok(!hashes.has(t.id));
    hashes.add(t.id);
    const executions=(row.hookExecutions??[]).map(x=>x.HookExecution)
      .filter(x=>account(x.HookAccount)===run.account&&Boolean(x.Flags&2)===!parent);
    assert.equal(executions.length,t.runs.length,'Execution count differs');
    for(const [j,[name,outcome,code]] of t.runs.entries()){
      const e=executions[j];
      assert.equal(e.HookHash,module(name).hookHash);
      assert.equal(outcome,'accept','Only accepted executions supported for receipt comparison');
      assert.equal(e.HookResult,3);
      assert.equal(codeOf(e.HookReturnCode),code);
      if(parent)assert.equal(e.HookEmitCount,t.emissions.filter(c=>c.handler===name).length);
    }
    if(parent){
      const tx=scenario.events[i].transaction;
      assert.equal(row.result,'tesSUCCESS');
      assert.equal(account(row.account),tx.route==='incoming'?run.peer:run.account);
      if(tx.route==='self')assert.equal(row.destination,undefined);
      else assert.equal(account(row.destination),tx.route==='incoming'?run.account:run.peer);
      if(tx.type==='Payment')assert.equal(row.amount,tx.amount);
      else assert.equal(row.amount,undefined);
    }else{
      assert.notEqual(t.result,'expired','Expiry requires separate native evidence');
      const details=row.emitDetails;
      const fields=scenario.events[i].fields??{};
      if(fields[524289])assert.equal(account(row.account),fields[524289].toLowerCase());
      if(fields[524291])assert.equal(account(row.destination),fields[524291].toLowerCase());
      if(fields[393217])assert.equal((0x4000000000000000n+BigInt(row.amount)).toString(16),fields[393217].toLowerCase());
      assert.equal(id(details.EmitParentTxnID),t.parent);
      assert.equal(details.EmitHookHash,module(t.handler).hookHash);
      assert.equal(details.EmitGeneration,1);
      assert.equal(account(row.account),run.account);
      if(t.callback==='MOCK')assert.equal(account(details.EmitCallback),run.account);
      else assert.equal(details.EmitCallback,undefined);
      const resultByte=row.result==='tesSUCCESS'?'00':row.result==='tecDST_TAG_NEEDED'?'8f':row.resultByte;
      assert.equal(hex(resultByte,1,'receipt result byte').toString('hex'),t.result);
      assert.equal(t.result==='00',row.result==='tesSUCCESS');
    }
    matched.push(t.id);
  }
  return {scope:'SAVED_RECEIPT_COMPARISON',matched,signatures:'NOT_VERIFIED',state:'NOT_COMPARED'};
}
