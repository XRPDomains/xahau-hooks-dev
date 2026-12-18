import test from 'node:test';
import assert from 'node:assert/strict';
import {checkBalance,checkPayments,checkState,validateRules,writeCases,inferWrite,verifyBusiness} from '../scripts/business-invariants.mjs';

const report=()=>({checks:[],observations:[]});
const key='03'.repeat(32),namespace='f0'.repeat(32);
const write={handler:'config',parameter:'level',bytes:2,maxLastByte:9,key,prefix:'04'};

test('business contracts reject typos, mixed modes and invalid limits',()=>{
  validateRules({version:1,write});
  for(const w of [{bytes:0},{prefix:'aa'.repeat(256)},{maxLastByte:256},{parameter:''},{key:'aa'},{other:true}])
    assert.throws(()=>validateRules({version:1,write:{...write,...w}}));
  for(const payments of [{},{cap:10},{maxBps:10001},{rootBps:0.5},{requireCallback:false}])
    assert.throws(()=>validateRules({version:1,payments}));
  assert.throws(()=>validateRules({version:1,write,payments:{maxDepth:1}}));
});

test('boundary and route probes cover both sides of a final byte limit',()=>{
  const cases=writeCases(write);
  assert.deepEqual(cases.filter(c=>c.route!=='self').map(c=>c.route),['incoming','outgoing']);
  for(const value of [undefined,'01','010101','0000','0008','0009','000a'])
    assert.ok(cases.some(c=>c.params.level===value));
  assert.ok(writeCases({...write,bytes:1}).every(c=>c.params.level!==''));
  const sample={...cases[0],expect:{changes:[['config',key,'040000']]}};
  const modules=[{hints:{parameters:[{name:'level',capacity:2}],limits:[9]}}];
  assert.deepEqual(inferWrite({cases:[sample]},modules),write);
  assert.equal(inferWrite({cases:[{...sample,route:'incoming'}]},modules),undefined);
});

test('an accepted write must satisfy the contract even if mock and ledger agree',()=>{
  const suite={hooks:[{name:'config',namespace}],cases:[
    {name:'owner',type:'Invoke',route:'self',params:{level:'0003'}},
    {name:'peer',type:'Invoke',route:'incoming',params:{level:'0007'}},
    {name:'limit',type:'Invoke',route:'self',params:{level:'000a'}}]};
  const state={[namespace]:{[key]:'040003'}};
  const rows=[{state},{state},{state,rejected:true}];
  checkState(report(),suite,rows,write);
  assert.throws(()=>checkState(report(),suite,rows,{...write,prefix:'05'}),/exact record/);
  const changed={[namespace]:{[key]:'040004'}};
  assert.throws(()=>checkState(report(),suite,[rows[0],{state:changed},rows[2]],write),/directed/);
  assert.throws(()=>checkState(report(),suite,[rows[0],rows[1],{state:changed,rejected:true}],write),/rollback preserves/);
  assert.throws(()=>checkState(report(),suite,[rows[0],rows[1],{state}],write),/invalid input/);
});

test('payment ratios use floor rounding and add siblings per parent',()=>{
  const rows=[{amount:'101',depth:0},{parent:0,amount:'3',callbacks:1,depth:1},{parent:0,amount:'2',callbacks:1,depth:1}];
  checkPayments(report(),rows,{rootBps:500,maxBps:500,maxChildren:2,maxDepth:1,requireCallback:true});
  for(const rule of [{maxDepth:0},{maxChildren:1},{maxBps:490},{rootBps:600}])
    assert.throws(()=>checkPayments(report(),rows,rule));
  assert.throws(()=>checkPayments(report(),[{...rows[0],emitted:1},...rows.slice(1)]),/emissions accounted/);
  rows[1].callbacks=0;
  assert.throws(()=>checkPayments(report(),rows,{requireCallback:true}),/callback/);
});

test('validated native balances reconcile by account including fees on rejection',()=>{
  const root=(Account,change)=>({ModifiedNode:{LedgerEntryType:'AccountRoot',
    PreviousFields:{Balance:'90071992547409930'},FinalFields:{Account,Balance:String(90071992547409930n+BigInt(change))}}});
  const t={TransactionType:'Payment',validated:true,Account:'payer',Destination:'sink',Amount:'50',Fee:'2',
    hash:'sample',meta:{TransactionResult:'tesSUCCESS',AffectedNodes:[root('payer',-52),root('sink',50)]}};
  checkBalance(report(),t);
  for(const change of [{Fee:'3'},{Amount:'51'},{Destination:'other'},{validated:false}])
    assert.throws(()=>checkBalance(report(),{...t,...change}));
  t.meta.TransactionResult='tecHOOK_REJECTED';
  assert.throws(()=>checkBalance(report(),t),/balance/);
  t.meta.AffectedNodes=[root('payer',-2)];
  checkBalance(report(),t);
});

test('saved standalone transactions pass independent accounting',{skip:!process.env.XAHAU_LEDGER_REPLAY},()=>{
  const r=report();
  verifyBusiness(process.env.XAHAU_LEDGER_REPLAY,r);
  assert.ok(r.transactions>0&&r.checks.some(c=>c.rule==='rollback preserves state'));
});
