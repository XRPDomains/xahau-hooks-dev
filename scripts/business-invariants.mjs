import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import {integer,hex,jsonFile,writeJSON} from './lib.mjs';
import {parseSuite,recordCases,blankState,delta} from './multi-hook.mjs';
import {singleSuite} from './project-ledger.mjs';

function only(o,keys){
  assert.ok(o&&typeof o==='object'&&!Array.isArray(o),'Expected invariant object');
  for(const k of Object.keys(o))assert.ok(keys.includes(k),'Unknown invariant field '+k);
}

export function validateRules(rules){
  only(rules,['version','write','payments']);
  assert.equal(rules.version,1);
  assert.equal(Object.keys(rules).length,2,'Choose one write or payments contract');
  if(Object.hasOwn(rules,'write')){
    const w=rules.write;
    only(w,['handler','key','parameter','bytes','prefix','maxLastByte']);
    assert.match(w.handler,/^[a-zA-Z0-9_-]+$/);
    hex(w.key,32);
    assert.ok(typeof w.parameter==='string'&&Buffer.byteLength(w.parameter)>=1&&Buffer.byteLength(w.parameter)<=32);
    integer(w.bytes,1,255,'parameter width');
    assert.ok(hex(w.prefix??'').length+w.bytes<=256);
    if(w.maxLastByte!==undefined)integer(w.maxLastByte,0,255,'maximum final byte');
  }else{
    const p=rules.payments;
    only(p,['maxChildren','maxDepth','maxBps','rootBps','requireCallback']);
    assert.ok(Object.keys(p).length,'Empty payment rules');
    for(const [k,max] of Object.entries({maxChildren:32,maxDepth:8,maxBps:10000,rootBps:10000}))
      if(p[k]!==undefined)integer(p[k],0,max,k);
    if(p.requireCallback!==undefined)assert.equal(p.requireCallback,true);
  }
  return rules;
}

function check(report,rule,subject,ok,detail={}){
  const row={rule,subject,...detail,result:ok?'PASS':'FAIL'};
  report.checks.push(row);
  if(!ok)throw new Error(rule+' failed at '+subject+' '+JSON.stringify(detail));
}

export function writeCases(w){
  const out=[],width=w.bytes,max=w.maxLastByte??255;
  const add=(label,value,route='self')=>out.push({name:'invariant / '+label,type:'Invoke',route,
    params:value===undefined?{}:{[w.parameter]:value}});
  const value=n=>'00'.repeat(width-1)+n.toString(16).padStart(2,'0');
  add('minimum',value(0));
  add('incoming peer',value(max||0),'incoming');
  add('outgoing directed',value(max||0),'outgoing');
  if(max>1)add('below maximum',value(max-1));
  add('maximum',value(max));
  if(max<255)add('above maximum',value(max+1));
  add('missing',undefined);
  if(width>1)add('short','01'.repeat(width-1));
  add('long','01'.repeat(width+1));
  add('repeat maximum',value(max));
  add('restore minimum',value(0));
  return out;
}

// Derive expectations from a project contract, independently of recorded WASM output.
export function checkState(report,suite,steps,w){
  assert.equal(steps.length,suite.cases.length);
  const ns=w&&suite.hooks.find(h=>h.name===w.handler)?.namespace.toLowerCase();
  if(w)assert.ok(ns,'Unknown write handler '+w.handler);
  let prior=blankState(suite.hooks);
  for(const [i,c] of suite.cases.entries()){
    const {state,rejected}=steps[i];
    const changes=delta(prior,state);
    if(rejected)check(report,'rollback preserves state',c.name,!Object.keys(changes).length);
    if(w&&c.type==='Invoke'){
      const key=w.key.toLowerCase(),input=c.params?.[w.parameter];
      if(c.route!=='self'){
        check(report,'directed Invoke cannot write',c.name,!Object.keys(changes).length,{route:c.route});
      }else{
        const valid=input?.length===w.bytes*2&&parseInt(input.slice(-2),16)<=(w.maxLastByte??255);
        if(!valid)check(report,'invalid input rolls back',c.name,rejected);
        else{
          const expected=((w.prefix??'')+input).toLowerCase();
          const actual=state[ns]?.[key]??null;
          check(report,'self Invoke stores exact record',c.name,!rejected&&actual===expected&&
            Object.keys(changes).every(k=>k===ns+':'+key),{expected,actual});
        }
      }
    }
    report.observations.push({name:c.name,route:c.route,outcome:rejected?'rollback':'accept',keysChanged:Object.keys(changes).length});
    prior=state;
  }
}

export function checkPayments(report,rows,rule){
  assert.ok(rows.length);
  for(const [i,r] of rows.entries()){
    const children=rows.filter(t=>t.parent===i);
    const sum=children.reduce((v,c)=>v+BigInt(c.amount),0n);
    const subject='payment '+i;
    report.observations.push({payment:i,amount:r.amount,children:children.length,distributed:String(sum)});
    if(r.emitted!==undefined)check(report,'all emissions accounted for',subject,children.length===r.emitted,
      {reported:r.emitted,settled:children.length});
    if(!rule)continue;
    if(rule.maxChildren!==undefined)check(report,'child count',subject,children.length<=rule.maxChildren,{actual:children.length,max:rule.maxChildren});
    if(rule.maxDepth!==undefined)check(report,'emission depth',subject,r.depth<=rule.maxDepth,{actual:r.depth,max:rule.maxDepth});
    if(rule.maxBps!==undefined)check(report,'distribution cap',subject,sum*10000n<=BigInt(r.amount)*BigInt(rule.maxBps),
      {distributed:String(sum),received:r.amount,maxBps:rule.maxBps});
    if(i===0&&rule.rootBps!==undefined){
      const expected=BigInt(r.amount)*BigInt(rule.rootBps)/10000n;
      check(report,'root distribution',subject,sum===expected,{actual:String(sum),expected:String(expected)});
    }
    if(i&&rule.requireCallback)check(report,'child callback',subject,r.callbacks===1,{count:r.callbacks});
  }
  if(rule?.requireCallback)check(report,'callback coverage','payment tree',rows.length>1);
}

// AccountRoot metadata contains balances in drops. Fees are charged even on tecHOOK_REJECTED.
export function checkBalance(report,t){
  assert.ok(t.validated&&['tesSUCCESS','tecHOOK_REJECTED'].includes(t.meta.TransactionResult));
  assert.ok(['Invoke','Payment'].includes(t.TransactionType));
  assert.match(t.Fee,/^[0-9]+$/);
  const fee=BigInt(t.Fee),paid=t.TransactionType==='Payment'&&t.meta.TransactionResult==='tesSUCCESS';
  if(paid)assert.match(t.Amount,/^[1-9][0-9]*$/);
  const amount=paid?BigInt(t.Amount):0n;
  const expected=new Map([[t.Account,-fee-amount]]);
  if(paid){
    assert.ok(t.Destination&&t.Destination!==t.Account);
    expected.set(t.Destination,amount);
  }
  const actual=new Map();
  for(const node of t.meta.AffectedNodes){
    const n=node.ModifiedNode??node.CreatedNode??node.DeletedNode;
    if(n?.LedgerEntryType!=='AccountRoot')continue;
    assert.ok(node.ModifiedNode,'Expected already funded test accounts');
    if(n.PreviousFields?.Balance===undefined)continue;
    const account=n.FinalFields.Account;
    assert.ok(!actual.has(account),'Duplicate balance change');
    const change=BigInt(n.FinalFields.Balance)-BigInt(n.PreviousFields.Balance);
    if(change)actual.set(account,change);
  }
  if(!amount&&!fee)expected.clear();
  const show=m=>Object.fromEntries([...m].map(([a,n])=>[a,String(n)]));
  check(report,'native balance and fee',t.hash,isDeepStrictEqual(expected,actual),
    {fee:t.Fee,expected:show(expected),actual:show(actual)});
}

export function mockSteps(suite){
  const state=blankState(suite.hooks);
  return suite.cases.map(c=>{
    for(const [name,key,v] of c.expect.changes){
      const ns=suite.hooks.find(h=>h.name===name).namespace.toLowerCase();
      if(v===null)delete state[ns][key.toLowerCase()];
      else state[ns][key.toLowerCase()]=v.toLowerCase();
    }
    return {state:structuredClone(state),rejected:c.expect.runs.at(-1)?.[1]==='rollback'};
  });
}

// A matched byte layout suggests useful probes. Only a project rule can require that layout.
export function inferWrite(suite,modules){
  for(const c of suite.cases){
    if(c.type!=='Invoke'||c.route!=='self'||c.expect.changes.length!==1||Object.keys(c.params??{}).length!==1)continue;
    const [handler,key,value]=c.expect.changes[0];
    const [[parameter,input]]=Object.entries(c.params);
    if(!value||!input||!value.toLowerCase().endsWith(input.toLowerCase())||input.length>510)continue;
    if(!modules.some(m=>m.hints.parameters.some(p=>p.name===parameter&&p.capacity===input.length/2)))continue;
    const limits=[...new Set(modules.flatMap(m=>m.hints.limits))];
    const write={handler,key,parameter,bytes:input.length/2,prefix:value.slice(0,-input.length)};
    if(limits.length===1)write.maxLastByte=limits[0];
    return write;
  }
}

export function synchronousInputs(project,out,modules){
  const explicit=path.join(project,'tests/ledger.json'),chain=path.join(project,'tests/chain.json');
  return fs.existsSync(explicit)?jsonFile(explicit):modules.length===1?
    singleSuite(jsonFile(path.join(out,'generated.json')),modules[0].name):
    jsonFile(fs.existsSync(chain)?chain:path.join(out,'generation/chain.json'));
}

export async function prepareBusiness({project,out,build,modules,rules,report}){
  const file=name=>path.join(out,name);
  if(rules!==undefined)validateRules(rules);
  if(fs.existsSync(file('network.json'))){
    assert.ok(!rules?.write,'Write contract needs synchronous Invoke cases');
    const {plan,trace}=jsonFile(file('network.json'));
    const rows=[];
    for(const [i,p] of plan.payments.entries()){
      const {runs}=trace.find(t=>t.index===i);
      rows.push({...p,depth:i?rows[p.parent].depth+1:0,emitted:runs.reduce((n,r)=>n+r.emissions,0),
        callbacks:runs.filter(r=>r.callback).length});
    }
    checkPayments(report,rows,rules?.payments);
    if(!rules){
      const root=BigInt(rows[0].amount);
      const distributed=rows.filter(p=>p.parent===0).reduce((n,p)=>n+BigInt(p.amount),0n);
      if(distributed>0n&&distributed<=root&&distributed*10000n%root===0n){
        report.candidate='invariants.candidate.json';
        writeJSON(file(report.candidate),{version:1,payments:{rootBps:Number(distributed*10000n/root)}});
      }
    }
    return;
  }
  assert.ok(!rules?.payments,'Payment contract requires a payment network. Use --discover-network or tests/network.json.');
  if(modules.some(m=>m.emits)){
    assert.ok(!rules,'Write contract needs synchronous Invoke cases');
    return;
  }
  const explicit=path.join(project,'tests/ledger.json');
  const suite=synchronousInputs(project,out,modules);
  const inferred=!rules&&!fs.existsSync(explicit)?inferWrite(suite,modules):undefined;
  const w=rules?.write??inferred;
  const inputs=w?writeCases(w):[];
  if(inferred&&(suite.cases.length+inputs.length>100||inputs.some(i=>suite.cases.some(c=>c.name===i.name)))){
    report.observations.push({skipped:'No room for extra probes or overlapping test names'});
    return;
  }
  if(inputs.length){
    assert.ok(suite.cases.length+inputs.length<=100,'Invariant probes exceed the 100 case limit');
    const original=suite.cases.map(({expect,...c})=>c);
    const all=[...original,...inputs];
    const probe=parseSuite({...suite,cases:all},file('invariant-suite.json'),build,{observe:true,allowSingle:true});
    assert.ok(probe.modules.some(m=>m.name===w.handler&&m.ids.includes(99)),'Write handler must be configured for Invoke');
    const recorded=await recordCases(probe,all);
    const actual={...suite,cases:recorded};
    const steps=mockSteps(actual);
    checkState(report,actual,steps,rules?.write);
    if(inferred){
      const candidate={version:1,write:inferred};
      try{
        validateRules(candidate);
        checkState({checks:[],observations:[]},actual,steps,inferred);
        report.candidate='invariants.candidate.json';
      }catch(error){
        report.rejectedHypothesis=error.message;
      }
      if(report.candidate)writeJSON(file(report.candidate),candidate);
    }
    suite.cases.push(...recorded.slice(original.length));
    report.generated=inputs.length;
    writeJSON(file('invariant-suite.json'),suite);
  }
}

export function verifyBusiness(out,report,rules){
  const read=name=>jsonFile(path.join(out,'ledger',name+'.json'));
  const data=read('receipts');
  if(rules?.payments)assert.equal(data.scope,'LOCAL_NETWORK');
  if(rules?.write)assert.equal(data.scope,'LOCAL_SUITE');
  let txs;
  if(data.scope==='LOCAL_NETWORK'){
    txs=data.txs;
    const rows=txs.map((t,i)=>({amount:t.Amount,depth:t.EmitDetails?.EmitGeneration??0,
      parent:i?txs.findIndex(x=>x.hash===t.EmitDetails.EmitParentTxnID):undefined,
      emitted:(t.meta.HookExecutions??[]).reduce((n,x)=>n+x.HookExecution.HookEmitCount,0),
      callbacks:(t.meta.HookExecutions??[]).filter(x=>x.HookExecution.Flags&2).length}));
    checkPayments(report,rows,rules?.payments);
  }else if(data.scope==='LOCAL_SUITE'){
    txs=data.receipts.slice(3).map(r=>r.receipt);
    checkState(report,read('suite'),data.snapshots.map((s,i)=>({state:s.state,
      rejected:txs[i].meta.TransactionResult==='tecHOOK_REJECTED'})),rules?.write);
  }else{
    assert.equal(data.scope,'LOCAL_EMISSION');
    txs=[data.receipts.at(-1).receipt,data.child];
  }
  assert.ok(txs.length);
  for(const t of txs)checkBalance(report,t);
  report.transactions=txs.length;
}
