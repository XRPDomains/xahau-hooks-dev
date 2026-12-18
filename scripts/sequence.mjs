import {isDeepStrictEqual} from 'node:util';
import {executeMock,delta} from './multi-hook.mjs';

export const fingerprint=state=>JSON.stringify(Object.entries(state).sort().map(([ns,records])=>[ns,Object.entries(records).sort()]));

function links(producer,consumer){
  const writers=new Map(),overwritten=new Set(),found=new Map();
  for(const {id,handler,kind} of producer.accesses)
    if(kind!=='read'&&Object.hasOwn(producer.changes,id))writers.set(id,handler);
  for(const {id,handler,kind} of consumer.accesses){
    if(kind!=='read'){overwritten.add(id);continue;}
    const writer=writers.get(id);
    if(writer&&writer!==handler&&!overwritten.has(id))
      found.set(id+'/'+handler,{id,writer,reader:handler});
  }
  return [...found.values()];
}

// Each branch starts from an immutable snapshot. The control omits just the last producer.
export async function discover(suite,{depth,budget},execute=executeMock){
  const cache=new Map();
  let best=[],evidence=[],exhausted=false;
  async function evaluate(state,index){
    const key=index+'|'+fingerprint(state);
    if(!cache.has(key)){
      if(cache.size>=budget){exhausted=true;return;}
      const result=await execute(suite,suite.cases[index],structuredClone(state));
      cache.set(key,{...result,index,before:state,changes:delta(state,result.next)});
    }
    return cache.get(key);
  }
  const summary=r=>({runs:r.runs,changes:r.changes});
  async function search(state,path,edges,visited){
    for(const i of suite.cases.keys()){
      const step=await evaluate(state,i);
      if(!step)return;
      if(step.runs.at(-1)?.[1]!=='accept')continue;
      const parent=path.at(-1);
      let nextEdges=edges;
      if(parent){
        const reads=links(parent,step);
        if(!reads.length)continue;
        const control=await evaluate(parent.before,i);
        if(!control)return;
        if(isDeepStrictEqual(summary(step),summary(control)))continue;
        nextEdges=[...edges,{from:path.length,to:path.length+1,reads,
          withoutPrevious:summary(control),withPrevious:summary(step)}];
      }
      const nextPath=[...path,step];
      if(nextPath.length>best.length&&parent){
        best=nextPath.map(s=>s.index);
        evidence=nextEdges;
        if(best.length===depth)return;
      }
      const id=fingerprint(step.next);
      if(!visited.has(id)&&Object.keys(step.changes).length)
        await search(step.next,nextPath,nextEdges,new Set([...visited,id]));
      if(exhausted||best.length===depth)return;
    }
  }
  await search(suite.initial,[],[],new Set([fingerprint(suite.initial)]));
  return {result:best.length?'FOUND':'NO_SEQUENCE_FOUND',depth,budget,probes:cache.size,exhausted,
    indices:best,steps:best.map(i=>suite.cases[i].name),edges:evidence};
}
