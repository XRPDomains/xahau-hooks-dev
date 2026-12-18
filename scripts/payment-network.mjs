import assert from 'node:assert/strict';
import {loadModules,blankState,codeOf} from './multi-hook.mjs';
import {createMockRuntime} from '../assets/toolchain/mock-runtime.mjs';
import {hex} from './lib.mjs';

const id=(i,n=32)=>(i+1).toString(16).padStart(n*2,'0');
function only(obj,allowed){
  assert.ok(obj&&typeof obj==='object'&&!Array.isArray(obj),'Expected network object');
  for(const k of Object.keys(obj))assert.ok(allowed.includes(k),'Unknown network field '+k);
}
function parameters(values,ids){
  only(values,Object.keys(values));
  assert.ok(Object.keys(values).length<=16);
  return Object.entries(values).map(([k,v])=>{
    const name=Buffer.from(k);
    assert.ok(name.length&&name.length<=32&&typeof v==='string');
    const value=v.startsWith('$')?ids.get(v.slice(1)):v;
    assert.ok(value&&hex(value).length<=256&&value.length,'Invalid parameter or account alias '+k);
    return {name:name.toString('hex'),value};
  });
}

export function routes(plan){
  only(plan,['version','accounts','payments','expectState']);
  assert.equal(plan.version,1);
  const names=Object.keys(plan.accounts);
  only(plan.accounts,names);
  assert.ok(names.length>=2&&names.length<=8,'Use 2..8 accounts');
  for(const name of names){
    assert.match(name,/^[a-z][a-z0-9_-]{0,31}$/);
    const list=plan.accounts[name];
    assert.ok(Array.isArray(list)&&list.length<=10);
    for(const h of list)only(h,['name','params','namespace']);
  }
  assert.ok(Array.isArray(plan.payments)&&plan.payments.length>=1&&plan.payments.length<=33);
  const rows=[];
  for(const [i,p] of plan.payments.entries()){
    only(p,i?['from','to','amount','parent','via']:['from','to','amount','params']);
    assert.ok(names.includes(p.from)&&names.includes(p.to)&&p.from!==p.to,'Unknown or identical accounts');
    assert.match(p.amount,/^[1-9][0-9]{0,6}$/);
    let generation=0;
    if(i){
      assert.ok(Number.isInteger(p.parent)&&p.parent>=0&&p.parent<i,'Expected an earlier parent index');
      const parent=rows[p.parent];
      assert.ok([parent.from,parent.to].includes(p.from)&&plan.accounts[p.from].some(h=>h.name===p.via),
        'Expected emitter on a parent account');
      generation=parent.generation+1;
      assert.ok(generation<=8,'Maximum emission generation exceeded');
      assert.ok(!rows.some(r=>r.parent===p.parent&&r.from===p.from&&r.to===p.to&&r.amount===p.amount&&r.via===p.via),
        'Indistinguishable sibling payments');
    }
    rows.push({...p,index:i,generation});
  }
  return rows;
}

export function network(plan,build,names,native,addresses){
  const rows=routes(plan);
  const aliases=Object.keys(plan.accounts);
  const ids=new Map(aliases.map((a,i)=>[a,addresses?addresses[a]:id(i,20)]));
  const hooks=names.map((name,i)=>({name,types:['Payment'],namespace:id(i)}));
  const {modules}=loadModules({hooks},null,build,{native,allowSingle:true});
  const accounts=new Map();
  for(const alias of aliases){
    const list=plan.accounts[alias].map(h=>{
      const m=modules.find(m=>m.name===h.name);
      assert.ok(m,'Unknown handler '+h.name);
      const namespace=hex(h.namespace??m.namespace,32).toString('hex');
      const wasm=new WebAssembly.Module(m.bytes);
      return {...m,namespace,hookParameters:parameters(h.params??{},ids),
        callback:WebAssembly.Module.exports(wasm).some(e=>e.name==='cbak'),
        emits:WebAssembly.Module.imports(wasm).some(e=>e.name==='emit')};
    });
    assert.equal(new Set(list.map(m=>m.hookHash)).size,list.length,'Duplicate Hook on one account');
    accounts.set(alias,list);
  }
  rows[0].parameters=parameters(rows[0].params??{},ids);
  const expectState=plan.expectState??[];
  assert.ok(Array.isArray(expectState));
  for(const e of expectState){
    only(e,['account','handler','key','payment','value']);
    assert.ok(accounts.get(e.account)?.some(m=>m.name===e.handler),'Unknown state target');
    assert.ok((e.key===undefined)!==(e.payment===undefined),'Choose key or payment for a state assertion');
    if(e.key!==undefined)hex(e.key,32);
    else assert.ok(Number.isInteger(e.payment)&&rows[e.payment],'Invalid state payment index');
    if(e.value!==null)assert.ok(hex(e.value).length>0);
  }
  return {accounts,rows,ids,names,expectState};
}

// Bind declared emissions to mock child IDs in emit order. Replay with ledger IDs and execution order after settlement.
export async function simulate(net,receipts,explore,reversePeers=false){
  assert.ok(!explore||!receipts,'Discovery cannot modify a receipt replay');
  const {accounts,ids,rows,names}=net;
  const state=Object.fromEntries([...accounts].map(([a,list])=>[a,blankState(list)]));
  const hash=i=>receipts?receipts[i].hash.toLowerCase():id(i);
  const order=receipts?[...rows].sort((a,b)=>{
    const x=receipts[a.index],y=receipts[b.index];
    return x.ledger_index-y.ledger_index||x.meta.TransactionIndex-y.meta.TransactionIndex;
  }):[...rows].sort((a,b)=>a.generation-b.generation||(reversePeers?b.index-a.index:a.index-b.index));
  const trace=[],seen=new Set();
  for(const p of order){
    const runs=[];
    const calls=[];
    for(const alias of [p.from,p.to])for(const m of accounts.get(alias)){
      if(alias===p.from&&p.via===m.name)continue;
      calls.push({alias,m,callback:false});
    }
    if(p.index){
      const m=accounts.get(p.from).find(m=>m.name===p.via);
      if(m.callback)calls.push({alias:p.from,m,callback:true});
    }
    for(const {alias,m,callback} of calls){
      const children=rows.filter(x=>x.parent===p.index&&x.from===alias&&x.via===m.name);
      const runner=await createMockRuntime(m.bytes,{handlerName:m.name,initialState:state[alias][m.namespace],timeoutMs:3000});
      try{
        const r=await runner.run({entry:callback?'cbak':'hook',argument:0,hookAccount:ids.get(alias),
          type:0,txId:hash(p.index),generation:p.generation,ledgerIndex:receipts?.[p.index].ledger_index??10+p.generation,
          fields:{524289:ids.get(p.from),524291:ids.get(p.to),393217:(0x4000000000000000n+BigInt(p.amount)).toString(16)},
          parameters:p.parameters??[],hookParameters:m.hookParameters,metadata:callback?{1048579:'00'}:undefined,
          preparedHex:'00',children:children.map(x=>({id:hash(x.index)})),
          ...(explore?{discoverPayments:true,children:Array.from({length:32},(_,i)=>({id:hash(children[i]?.index??rows.length+i)}))}:{})});
        if(explore&&explore({alias,m,p,r,ids,children,callback}))return null;
        assert.equal(r.outcome,'accept',alias+'/'+m.name+' '+r.outcome+' '+(r.message||r.code));
        assert.equal(r.emitted.length,children.length,'Unexpected emission count for '+alias+'/'+m.name);
        for(const [j,child] of children.entries()){
          const partial=r.partials[j];
          if(partial&&/^12000061[0-9a-f]{16}8314[0-9a-f]{40}$/.test(partial)){
            assert.equal(partial.slice(28),ids.get(child.to),'Wrong emitted destination');
            assert.equal((BigInt('0x'+partial.slice(8,24))&0x3fffffffffffffffn).toString(),child.amount,'Wrong emitted amount');
          }
        }
        runs.push({alias,name:m.name,callback,code:codeOf(r.code),emissions:r.emitted.length});
        state[alias][m.namespace]=r.state;
        seen.add(alias+'/'+m.name);
      }finally{await runner.close();}
    }
    assert.equal(runs.reduce((n,r)=>n+r.emissions,0),rows.filter(x=>x.parent===p.index).length,'Unreached emitter');
    trace.push({index:p.index,runs});
  }
  for(const [alias,list] of accounts)for(const m of list)assert.ok(seen.has(alias+'/'+m.name),'Unreached installation '+alias+'/'+m.name);
  if(!explore)for(const name of names)assert.ok(trace.some(t=>t.runs.some(r=>r.name===name)),'Unreached handler '+name);
  for(const e of net.expectState){
    const {namespace}=accounts.get(e.account).find(m=>m.name===e.handler);
    const key=e.key?.toLowerCase()??hash(e.payment);
    assert.equal(state[e.account][namespace][key]??null,e.value?.toLowerCase()??null,'Final state mismatch for '+e.account+'/'+e.handler);
  }
  return {trace,state};
}
