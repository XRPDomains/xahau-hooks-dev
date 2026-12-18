import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {jsonFile,hex,integer} from './lib.mjs';
import {handlerNames,digest} from './handler-inputs.mjs';
import {typeIds,maskFor} from './hookon-lib.mjs';
import {createMockRuntime} from '../assets/toolchain/mock-runtime.mjs';

function keys(obj,allowed,label){
  assert.ok(obj && typeof obj==='object'&&!Array.isArray(obj),'Expected object: '+label);
  for(const k of Object.keys(obj))assert.ok(allowed.includes(k),'Unknown '+label+' field: '+k);
}
const normalize=(value,len)=>hex(value,len).toString('hex');
export const codeOf=s=>{
  assert.match(s,/^[a-fA-F0-9]{1,16}$/);
  return BigInt('0x'+s).toString(16);
};
export const nsOf=h=>h.namespace.toLowerCase();
export const blankState=modules=>Object.fromEntries(modules.map(m=>[nsOf(m),{}]));
export function delta(before,after){
  const changes={};
  assert.deepEqual(Object.keys(after).sort(),Object.keys(before).sort());
  for(const [ns,old] of Object.entries(before)){
    for(const key of new Set([...Object.keys(old),...Object.keys(after[ns])])){
      if(old[key]!==after[ns][key])changes[ns+':'+key]=after[ns][key]??null;
    }
  }
  return changes;
}

export function loadSuite(file,build,options){
  return parseSuite(jsonFile(file),file,build,options);
}
export function parseSuite(suite,file,build,{native=false,observe=false,allowSingle=false}={}){
  if(observe&&native)throw new Error('Candidate observation is offline only');
  keys(suite,['version','hooks','cases','initialState','account','peer'],'suite');
  assert.equal(suite.version,1);
  const {modules,buildResult}=loadModules(suite,file,build,{native,allowSingle});
  return parseCases(suite,modules,buildResult,native,observe);
}

export function loadModules(suite,file,build,{native,allowSingle}){
  assert.ok(Array.isArray(suite.hooks)&&suite.hooks.length>=(allowSingle?1:2),'Need at least two hooks');
  const names=handlerNames(suite.hooks.map(h=>h.name));
  const standalone=build&&allowSingle&&names.length===1&&!fs.existsSync(path.join(build,'handlers.json'));
  const batch=build&&!standalone?jsonFile(path.join(build,'handlers.json')):null;
  if(standalone){
    const proof=jsonFile(path.join(build,'evidence.json'));
    const check=jsonFile(path.join(build,'inspection.json'));
    assert.ok(proof.build==='PASS'&&proof.structure==='PASS'&&check.structure==='PASS'&&proof.sha256===check.sha256,
      'Single Hook needs a passing artifact policy');
    if(native)assert.ok(proof.guard==='PASS'&&check.guard?.result==='PASS'&&proof.result==='BUILT_AND_GUARD_CHECKED',
      'Single Hook requires checked guard evidence');
  }
  if(batch){
    assert.equal(batch.format,'handlers-v1');
    assert.ok(batch.result==='CHECKED'||(!native&&batch.result==='COMPILED_ONLY'),'Require a successful handler build');
    assert.deepEqual(batch.items.map(i=>i.name),names,'Build order differs from suite');
  }else assert.ok(!native||standalone,'Native runs require --build with checked artifacts');
  const modules=suite.hooks.map((h,i)=>{
    keys(h,['name','types','namespace','wasm','sha256','hookParameters'],'hook');
    const namespace=normalize(h.namespace,32);
    assert.ok(Array.isArray(h.types)&&h.types.length&&h.types.every(t=>typeof t==='string'||Number.isInteger(t)),'Expected transaction types');
    const ids=typeIds(h.types.join(','));
    assert.equal(ids.length,h.types.length);
    const mask=maskFor(ids);
    const item=batch?.items[i];
    const hookParameters=h.hookParameters??[];
    assert.ok(Array.isArray(hookParameters)&&hookParameters.length<=16,'Invalid installation parameters');
    const seenParams=new Set();
    for(const p of hookParameters){
      keys(p,['name','value'],'installation parameter');
      integer(hex(p.name).length,1,32,'installation parameter name');
      integer(hex(p.value).length,1,256,'installation parameter value');
      assert.ok(!seenParams.has(p.name.toLowerCase()),'Repeated installation parameter');
      seenParams.add(p.name.toLowerCase());
    }
    if(item){
      assert.ok(!h.wasm&&item.build==='PASS'&&item.structure==='PASS'&&(!native||item.guard==='PASS'),'Check build evidence for '+h.name);
    }else if(!standalone)assert.ok(h.wasm&&h.sha256,'Provide --build or pinned wasm and sha256');
    const bytes=fs.readFileSync(standalone?path.join(build,'artifact/hook.cleaned.wasm'):item?path.join(build,h.name,'artifact/hook.cleaned.wasm'):path.resolve(path.dirname(file),h.wasm));
    const hash=digest(bytes);
    if(standalone)assert.equal(hash,jsonFile(path.join(build,'inspection.json')).sha256,'Single artifact digest mismatch');
    assert.ok(WebAssembly.validate(bytes),'Invalid WASM: '+h.name);
    if(item){
      assert.equal(hash,item.sha256,h.name+' build digest mismatch');
      if(native){
        const evidence=kind=>jsonFile(path.join(build,h.name,kind+'.json'));
        const guard=evidence('guard'),policy=evidence('policy');
        assert.ok(guard.sha256===hash&&guard.guard.result==='PASS'&&policy.sha256===hash&&policy.structure==='PASS',
          h.name+' artifact, policy or guard evidence mismatch');
      }
    }
    if(h.sha256!==undefined)assert.equal(hash,normalize(h.sha256,32),h.name+' pinned digest mismatch');
    return {name:h.name,namespace,hookParameters,ids:ids.map(x=>x.id),mask,bytes,sha256:hash,
      hookHash:crypto.createHash('sha512').update(bytes).digest('hex').slice(0,64).toUpperCase()};
  });
  return {modules,buildResult:batch?.result??(standalone?jsonFile(path.join(build,'evidence.json')).result:'EXTERNAL_PINNED')};
}

function parseCases(suite,modules,buildResult,native,observe){
  const initial=blankState(modules);
  if(suite.initialState!==undefined)assert.ok(suite.initialState&&typeof suite.initialState==='object'&&!Array.isArray(suite.initialState),'Invalid initialState');
  if(native){
    assert.ok(!suite.initialState&&!suite.account&&!suite.peer,'Fresh native accounts only');
    assert.equal(new Set(modules.map(m=>m.hookHash)).size,modules.length,'Native traces require distinct Hook hashes');
  }
  for(const [ns,records] of Object.entries(suite.initialState??{})){
    assert.ok(records&&typeof records==='object'&&!Array.isArray(records),'Invalid initial records');
    const target=initial[normalize(ns,32)];
    assert.ok(target,'Unknown initial namespace');
    for(const [k,v] of Object.entries(records)){
      const key=normalize(k,32);
      assert.ok(!Object.hasOwn(target,key),'Duplicate initial key');
      integer(hex(v).length,1,256,'initial value bytes');
      target[key]=normalize(v);
    }
  }
  const account=normalize(suite.account??'11'.repeat(20),20),peer=normalize(suite.peer??'22'.repeat(20),20);
  assert.notEqual(account,peer);
  assert.ok(Array.isArray(suite.cases)&&suite.cases.length>0,'Expected test cases');
  const seen=new Set();
  const cases=suite.cases.map(c=>{
    keys(c,['name','type','route','params','expect','amount','fixture'],'case');
    assert.ok(typeof c.name==='string'&&c.name.trim()&&!seen.has(c.name),'Missing or duplicate case name');
    seen.add(c.name);
    const ids=typeIds(String(c.type));
    assert.equal(ids.length,1);
    const type=ids[0].id;
    assert.ok(['self','incoming','outgoing'].includes(c.route),'Invalid route');
    if(native)assert.ok(!c.fixture&&['Invoke','Payment'].includes(c.type),'Native supports Invoke and Payment without fixture overrides');
    if(type===0){
      assert.notEqual(c.route,'self');
      assert.match(c.amount,/^[1-9][0-9]{0,6}$/);
    }else assert.equal(c.amount,undefined);
    if(c.fixture!==undefined)keys(c.fixture,['fields','faults','ledgerIndex','txId','accountFlags','hookParameters','generation','preparedHex','children','emittedId','metadata','fix20261005'],'fixture');
    if(c.params!==undefined)assert.ok(c.params&&typeof c.params==='object'&&!Array.isArray(c.params),'Expected parameter object');
    const params=[];
    for(const [key,value] of Object.entries(c.params??{})){
      const name=Buffer.from(key);
      integer(name.length,1,32,'parameter name size');
      const data=hex(value);
      integer(data.length,1,256,'parameter size');
      params.push({name:name.toString('hex'),value:data.toString('hex')});
    }
    integer(params.length,0,16,'parameter count');
    const active=modules.filter(m=>m.ids.includes(type));
    if(observe){
      assert.ok(!Object.hasOwn(c,'expect'),'Candidate already has expectations');
      return {...c,active,typeId:type,params};
    }
    keys(c.expect,['runs','changes'],'expect');
    assert.ok(Array.isArray(c.expect.runs)&&Array.isArray(c.expect.changes),'Require runs and changes arrays');
    let rejected=false;
    const runs=c.expect.runs.map((r,i)=>{
      assert.ok(Array.isArray(r)&&r.length===3&&!rejected&&active[i]&&active[i].name===r[0],c.name+' invalid execution order');
      assert.ok(['accept','rollback'].includes(r[1]));
      rejected=r[1]==='rollback';
      return [r[0],r[1],codeOf(r[2])];
    });
    assert.ok(rejected||runs.length===active.length,c.name+' missing active handlers');
    assert.ok(!rejected||!c.expect.changes.length,'Rollback cannot commit state');
    const changes={};
    for(const entry of c.expect.changes){
      assert.ok(Array.isArray(entry)&&entry.length===3);
      const [name,k,v]=entry,m=modules.find(h=>h.name===name);
      assert.ok(m,'Unknown namespace reference '+name);
      const key=m.namespace+':'+normalize(k,32);
      assert.ok(!Object.hasOwn(changes,key),'Duplicate state expectation');
      if(v!==null)integer(hex(v).length,1,256,'state value bytes');
      changes[key]=v===null?null:normalize(v);
    }
    return {...c,active,typeId:type,params,rejected,expected:{runs,changes}};
  });
  return {modules,cases,initial,account,peer,suiteSha256:digest(JSON.stringify(suite)),buildResult};
}

export function checkStep(c,runs,prior,state){
  const actual={runs,changes:delta(prior,state)};
  const mismatches=['runs','changes'].filter(k=>!isDeepStrictEqual(actual[k],c.expected[k]));
  return {name:c.name,result:mismatches.length?'FAIL':'PASS',mismatches,...actual,
    ...(mismatches.length?{expected:c.expected}:{})};
}

export async function executeMock(suite,c,state,asyncOptions){
    const emissions=[],partials=[];
    let discarded=0;
    const accesses=[];
    const pending=structuredClone(state),runs=[];
    const fields={...c.fixture?.fields,524289:c.route==='incoming'?suite.peer:suite.account};
    delete fields[524291];
    if(c.route!=='self')fields[524291]=c.route==='incoming'?suite.account:suite.peer;
    if(c.typeId===0)fields[393217]=(0x4000000000000000n+BigInt(c.amount)).toString(16);
    for(const mod of c.active){
      const runner=await createMockRuntime(mod.bytes,{handlerName:mod.name,initialState:pending[mod.namespace],timeoutMs:3000});
      try{
        const r=await runner.run({hookParameters:mod.hookParameters,...c.fixture,...asyncOptions?.fixtures?.[mod.name],type:c.typeId,hookAccount:suite.account,fields,parameters:c.params});
        if(!['accept','rollback'].includes(r.outcome))throw new Error(c.name+' / '+mod.name+': '+(r.message??'trap'));
        if(!asyncOptions&&(r.emitted.length||r.discardedEmissions))throw new Error(c.name+': emission settlement unsupported');
        for(const e of r.emitted)emissions.push({...e,handler:mod.name});
        if(asyncOptions)for(const partial of r.partials)partials.push({handler:mod.name,partial});
        discarded+=r.discardedEmissions;
        for(const [kind,key,missing] of r.accesses)accesses.push({kind,handler:mod.name,id:mod.namespace+':'+key,...(missing?{missing}: {})});
        runs.push([mod.name,r.outcome,codeOf(r.code)]);
        if(r.outcome==='rollback')break;
        pending[mod.namespace]=r.state;
      }finally{await runner.close();}
    }
    const next=runs.at(-1)?.[1]==='rollback'?state:pending;
    if(!asyncOptions)return {runs,next,accesses};
    const rejected=runs.at(-1)?.[1]==='rollback';
    return {runs,next,partials,emissions:rejected?[]:emissions,discarded:discarded+(rejected?emissions.length:0)};
}

export async function recordCases(suite,inputs){
  const cases=[];
  let state=structuredClone(suite.initial);
  for(const [i,c] of suite.cases.entries()){
    const {runs,next}=await executeMock(suite,c,state);
    const changes=Object.entries(delta(state,next)).map(([id,value])=>{
      const [ns,key]=id.split(':');
      return [suite.modules.find(m=>m.namespace===ns).name,key,value];
    });
    cases.push({...inputs[i],expect:{runs,changes}});
    state=next;
  }
  return cases;
}

export async function mockSuite(suite){
  let state=structuredClone(suite.initial);
  const results=[];
  for(const c of suite.cases){
    const {runs,next}=await executeMock(suite,c,state);
    const step=checkStep(c,runs,state,next);
    results.push(step);
    if(step.result!=='PASS')break;
    state=next;
  }
  return {scope:'MOCK_ONLY',result:results.every(s=>s.result==='PASS')?'PASS':'FAIL',suiteSha256:suite.suiteSha256,
    buildResult:suite.buildResult,modules:suite.modules.map(({name,sha256,namespace})=>({name,sha256,namespace})),
    results,notRun:suite.cases.slice(results.length).map(c=>c.name),state,nodeValidation:'NOT_RUN',deployment:'NOT_RUN'};
}
