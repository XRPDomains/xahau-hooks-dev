import {isDeepStrictEqual} from 'node:util';
import assert from 'node:assert/strict';
import path from 'node:path';
import {loadSuite,recordCases,mockSuite,executeMock,delta} from './multi-hook.mjs';
import {fingerprint} from './sequence.mjs';

const observation=step=>({runs:step.runs,changes:step.changes});
const accepted=step=>step.runs.at(-1)?.[1]==='accept';

// Track the last committed writer, ignoring reads shadowed by a same-transaction write.
function dependencies(path){
  const writers=new Map(),edges=[];
  for(const [i,step] of path.entries()){
    const local=new Set();
    for(const {id,kind,handler} of step.accesses){
      if(kind!=='read'){
        local.add(id);
        if(Object.hasOwn(step.changes,id))writers.set(id,{from:i+1,writer:handler});
      }else if(!local.has(id)&&writers.has(id)){
        edges.push({...writers.get(id),to:i+1,reader:handler,id});
      }
    }
  }
  return edges;
}

export async function prepare(suite,{depth,budget,target},execute=executeMock){
  const cache=new Map(),missing=new Map(),blocked=new Set();
  const queue=[{state:suite.initial,path:[]}],seen=new Set([fingerprint(suite.initial)]);
  let exhausted=false;
  async function probe(state,index){
    const key=index+'|'+fingerprint(state);
    if(cache.has(key))return cache.get(key);
    if(cache.size>=budget){exhausted=true;return;}
    const result=await execute(suite,suite.cases[index],structuredClone(state));
    const step={...result,index,changes:delta(state,result.next)};
    cache.set(key,step);
    for(const a of result.accesses)if(a.missing){
      const id=a.handler+'/'+a.id;
      if(!missing.has(id))missing.set(id,{handler:a.handler,id:a.id,candidate:suite.cases[index].name,
        outcome:result.runs.at(-1)?.[1]});
    }
    if(!accepted(step)&&result.accesses.some(a=>a.kind==='read'))blocked.add(index);
    return step;
  }
  function report(path=[],edges=[],controls=[]){
    return {result:path.length?'FOUND':'NO_SETUP_FOUND',target:target??'AUTO',depth,budget,exhausted,
      probes:cache.size,states:seen.size,missingReads:[...missing.values()],edges,controls,
      indices:path.map(s=>s.index),steps:path.map(s=>suite.cases[s.index].name)};
  }
  // Omit each setup transaction independently and re-execute the whole remaining suffix.
  async function check(path){
    const goal=path.at(-1),edges=dependencies(path);
    if(!edges.some(e=>e.to===path.length&&(!target||e.reader===target)))return;
    if(!edges.some(e=>e.reader!==e.writer))return;
    const controls=[];
    for(let i=0;i<path.length-1;i++){
      let state=i?path[i-1].next:suite.initial,last;
      for(const s of path.slice(i+1)){
        last=await probe(state,s.index);
        if(!last)return;
        state=last.next;
      }
      if(isDeepStrictEqual(observation(last),observation(goal)))return;
      controls.push({omitted:i+1,goal:observation(last)});
    }
    return report(path,edges,controls);
  }
  const all=[...suite.cases.keys()];

  for(const {state,path} of queue){
    const order=[...new Set([...blocked,...all])];
    for(const index of order){
      const step=await probe(state,index);
      if(!step)return report();
      if(!accepted(step))continue;
      const branch=[...path,step];
      if(path.length){
        const plan=await check(branch);
        if(plan)return plan;
        if(exhausted)return report();
      }
      if(branch.length>=depth||!Object.keys(step.changes).length)continue;
      const key=fingerprint(step.next);
      if(seen.has(key))continue;
      seen.add(key);
      queue.push({state:step.next,path:branch});
    }
  }
  return report();
}

export async function verifySetup({suite,checked,build,out,save,plan,verification}){
  async function variant(name,keep,peer=checked.peer,initialState){
    const model={...checked,peer,initial:initialState??checked.initial,cases:checked.cases.filter(keep)};
    const inputs=suite.cases.filter(keep).map(({expect,...input})=>input);
    const cases=await recordCases(model,inputs);
    const file=name+'.json';
    save(file,{...suite,peer,cases,...(initialState?{initialState}:{})});
    const replay=await mockSuite(loadSuite(path.join(out,file),build));
    assert.equal(replay.result,'PASS','Setup variant did not reproduce');
    save(name+'-verification.json',replay);
    return replay;
  }
  const prefix=await variant('setup',(_,i)=>i<suite.cases.length-1);
  assert.deepEqual(prefix.results,verification.results.slice(0,-1));
  save('prepared-state.json',{account:checked.account,peer:checked.peer,initialState:prefix.state});
  for(const {omitted,goal} of plan.controls){
    const replay=await variant('without-step-'+omitted,(_,i)=>i!==omitted-1);
    const {runs,changes}=replay.results.at(-1);
    assert.deepEqual({runs,changes},goal);
    const last=verification.results.at(-1);
    assert.notDeepEqual({runs:last.runs,changes:last.changes},goal);
  }
  const goal=await variant('goal',(_,i)=>i===suite.cases.length-1,checked.peer,prefix.state);
  assert.deepEqual(goal.results[0],verification.results.at(-1));
  const roles={account:checked.account,peer:checked.peer,routes:suite.cases.map(c=>c.route)};
  if(roles.routes.at(-1)==='incoming'){
    const peer=['33','44','55'].map(v=>v.repeat(20)).find(id=>![checked.peer,checked.account].includes(id));
    const alternate=await variant('alternate-peer',(_,i)=>i===suite.cases.length-1,peer,prefix.state);
    const {runs,changes}=alternate.results.at(-1);
    roles.alternate={peer,goalRuns:runs,goalChanges:changes};
  }
  return {controls:plan.controls.length,roles};
}
