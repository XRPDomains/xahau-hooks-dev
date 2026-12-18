import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {hex,integer} from './lib.mjs';
import {digest} from './handler-inputs.mjs';
import {parseSuite,executeMock,delta,codeOf} from './multi-hook.mjs';
import {createMockRuntime} from '../assets/toolchain/mock-runtime.mjs';

const idOf=x=>hex(x,32,'transaction ID').toString('hex');
function only(obj,keys){
  assert.ok(obj&&typeof obj==='object'&&!Array.isArray(obj),'Expected an object');
  for(const k of Object.keys(obj))assert.ok(keys.includes(k),'Unknown timeline field '+k);
}
function callbackExport(m){
  return WebAssembly.Module.exports(new WebAssembly.Module(m.bytes)).some(e=>e.kind==='function'&&e.name==='cbak');
}

export async function timeline(input,{wasm,build}){
  only(input,['name','hooks','account','peer','initialState','events']);
  const {name,account,peer,initialState,events}=input;
  assert.ok(typeof name==='string'&&name.length);
  assert.ok(Array.isArray(events)&&events.length&&events.length<=128,'Expected 1..128 events');
  const parents=events.filter(e=>e.kind==='parent');
  const cases=parents.map(e=>{
    only(e,['kind','ledger','id','transaction','fixtures']);
    const t=e.transaction;
    assert.ok(['Payment','Invoke'].includes(t.type),'Parent must be Invoke or Payment');
    assert.ok(!t.fixture||['ledgerIndex','txId','generation'].every(k=>!Object.hasOwn(t.fixture,k)),'Parent identity comes from timeline');
    return {...t,fixture:{...t.fixture,txId:idOf(e.id),ledgerIndex:e.ledger,generation:0}};
  });
  let hooks=input.hooks;
  if(wasm){
    assert.ok(!hooks,'Use --build for named hooks');
    hooks=[{name:'main',types:['Invoke','Payment'],namespace:'71'.repeat(32),
      wasm:path.resolve(wasm),sha256:digest(fs.readFileSync(wasm))}];
  }
  const suite=parseSuite({version:1,account,peer,initialState,hooks,cases},'',build,{observe:true,allowSingle:true});
  const modules=suite.modules.map(m=>({name:m.name,sha256:m.sha256,hookHash:m.hookHash,callback:callbackExport(m)}));
  const ids=new Set(),children=new Map(),trace=[];
  let state=suite.initial,ledger=0,index=0;
  function claim(id){
    assert.ok(!ids.has(id),'Reused transaction ID '+id);
    ids.add(id);
  }
  for(const e of events){
    ledger=integer(e.ledger,Math.max(1,ledger),4294967295,'ledger order');
    const id=idOf(e.id),before=state;
    if(e.kind==='parent'){
      claim(id);
      const c=suite.cases[index++];
      assert.ok(c.active.length,'No active parent handlers');
      if(e.fixtures!==undefined){
        only(e.fixtures,c.active.map(m=>m.name));
        for(const f of Object.values(e.fixtures))only(f,['hookParameters','children','preparedHex','emittedId','faults']);
      }
      const r=await executeMock(suite,c,state,{fixtures:e.fixtures});
      state=r.next;
      const emissions=r.emissions.map(item=>{
        const child=idOf(item.id);
        claim(child);
        const row={id:child,handler:item.handler,parent:id,ledger,blobSha256:digest(hex(item.blob))};
        children.set(child,{...row,settled:false});
        return row;
      });
      trace.push({kind:e.kind,id,ledger,runs:r.runs,changes:delta(before,state),partials:r.partials,emissions,discarded:r.discarded});
      continue;
    }
    only(e,['kind','ledger','id','result','type','fields','faults']);
    const repeat=e.kind==='repeat';
    assert.ok(repeat||e.kind==='settle','Expected parent, settle or repeat');
    const child=children.get(id);
    assert.ok(child,'Unknown or discarded child '+id);
    assert.ok(ledger>child.ledger,'A child requires a later ledger');
    assert.equal(child.settled,repeat,'Duplicate settlement or premature repeat');
    const origin=parents.find(p=>idOf(p.id)===child.parent);
    const mod=suite.modules.find(m=>m.name===child.handler);
    const callback=modules.find(m=>m.name===child.handler).callback;
    if(repeat){
      assert.ok(callback&&e.result===undefined&&e.fields===undefined&&e.type===undefined,'Repeat reuses the settled child');
    }else{
      child.result=e.result==='expired'?'expired':hex(e.result,1,'result byte').toString('hex');
      child.type=integer(e.type??0,0,65535,'child transaction type');
      child.fields=e.fields??{};
      child.settled=true;
      child.settledLedger=ledger;
    }
    const expired=child.result==='expired',runs=[],faultsReached=[];
    if(callback){
      const runtime=await createMockRuntime(mod.bytes,{handlerName:mod.name,initialState:state[mod.namespace],timeoutMs:3000});
      try{
        const r=await runtime.run({entry:'cbak',argument:expired?1:0,hookAccount:suite.account,txId:id,
          ledgerIndex:ledger,type:child.type,fields:child.fields,generation:1,faults:e.faults,
          hookParameters:origin.fixtures?.[mod.name]?.hookParameters??
            origin.transaction.fixture?.hookParameters??mod.hookParameters,
          metadata:expired?undefined:{1048579:child.result}});
        assert.ok(['accept','rollback'].includes(r.outcome),r.message||'Callback trapped');
        assert.ok(!r.emitted.length&&!r.discardedEmissions,'Nested callback emissions unsupported');
        for(const [api,fault] of Object.entries(e.faults??{})){
          if((r.calls[api]??0)>=(fault.at??1))faultsReached.push(api);
        }
        runs.push([mod.name,r.outcome,codeOf(r.code)]);
        if(r.outcome==='accept')state={...state,[mod.namespace]:r.state};
      }finally{await runtime.close();}
    }else assert.ok(!e.faults,'Cannot inject callback faults without cbak');
    trace.push({kind:e.kind,id,ledger,parent:child.parent,handler:child.handler,result:child.result,
      callback:callback?'MOCK':'ABSENT',faultsReached,runs,changes:delta(before,state)});
  }
  const pending=[...children.values()].filter(c=>!c.settled).map(c=>c.id);
  return {name,account:suite.account,peer:suite.peer,modules,trace,pending,state};
}
