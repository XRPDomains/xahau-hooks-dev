import assert from 'node:assert/strict';
import {args,main,required,jsonFile,print} from './lib.mjs';
import {probeNames,verifyRoutes,namespace} from '../assets/examples/deploy/probe-names.mjs';

// Replay expected requests using saved validated results only. No wallets, RPC or submission.
main(async()=>{
  const a=args(process.argv.slice(2),['--names-dir','--fixture-dir','--evidence','--out'],['--help']);
  if(a['--help'])return print({usage:'node scripts/check-names-chain.mjs --names-dir DIR --fixture-dir DIR --evidence FILE [--out NEW_FILE]'});
  const report=jsonFile(required(a['--evidence'],'--evidence'));
  assert.equal(report.scope,'LOCAL_NAMES_CHAIN');
  assert.equal(report.result,'PASS');
  assert.equal(report.namespace,namespace);
  assert.equal(report.networkId,2133900);
  assert.equal(report.receipts.length,17);
  assert.equal(new Set(report.receipts.map(r=>r.hash)).size,17);
  verifyRoutes(report);
  const {receipts,account,sender}=report;
  let cursor=0,ledger=0;
  const submit=async(wallet,transaction,expected='tesSUCCESS')=>{
    const {hash,receipt:r}=receipts[cursor++];
    assert.equal(hash,r.hash);
    assert.equal(r.validated,true);
    assert.equal(r.NetworkID,report.networkId);
    assert.equal(r.Account,wallet.classicAddress);
    assert.equal(r.meta.TransactionResult,expected);
    assert.ok(r.ledger_index>ledger);
    ledger=r.ledger_index;
    for(const [field,value] of Object.entries(transaction))
      assert.deepEqual(r[field],value,'Transaction '+cursor+' '+field);
    return r;
  };
  const client={request:async req=>{
    assert.equal(req.account,account);
    assert.equal(req.ledger_index,'validated');
    if(req.command==='account_objects'){
      const hook=receipts[6].receipt.meta.AffectedNodes.map(n=>n.ModifiedNode).find(n=>n?.LedgerEntryType==='Hook');
      assert.equal(hook.FinalFields.Account,account);
      return {result:{account_objects:[hook.FinalFields]}};
    }
    assert.equal(req.command,'account_namespace');
    assert.equal(req.namespace_id,namespace);
    const records=cursor<=8?report.initial:report.steps[cursor-9].records;
    return {result:{ledger_index:ledger,namespace_entries:Object.entries(records).map(([HookStateKey,HookStateData])=>({HookStateKey,HookStateData}))}};
  }};
  const reproduced=await probeNames({client,submit,receipts,root:{classicAddress:'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh'},
    owner:{classicAddress:account},user:{classicAddress:sender},
    info:{network_id:report.networkId,build_version:report.buildVersion},
    dir:required(a['--names-dir'],'--names-dir'),fixture:required(a['--fixture-dir'],'--fixture-dir')});
  assert.equal(cursor,receipts.length);
  assert.deepEqual(reproduced.modules,report.modules);
  const payment=receipts[7].receipt.meta.HookExecutions.map(h=>report.modules.find(m=>m.hash===h.HookExecution.HookHash).name);
  print({scope:'OFFLINE_NAMES_CHAIN_REVIEW',result:'PASS',network:report.networkId,build:report.buildVersion,
    note:'Checks local artifacts and receipt consistency. No signature or network authentication.',
    transactions:cursor,account,namespace,modules:report.modules,payment,
    invokes:report.steps.map(({records,...step})=>step)},a['--out']);
});
