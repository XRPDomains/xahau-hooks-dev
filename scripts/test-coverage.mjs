import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {instrumentBranches} from './wasm-branches.mjs';
import {createMockRuntime,executionDigest} from '../assets/toolchain/mock-runtime.mjs';
import {jsonFile,writeJSON} from './lib.mjs';
import {digest} from './handler-inputs.mjs';
import {TYPES} from './hookon-lib.mjs';
import {codeOf} from './multi-hook.mjs';

const typeName=id=>Object.keys(TYPES).find(k=>TYPES[k]===id)??String(id);
const empty=()=>({executions:0,types:{},exits:{},entries:{hook:0,cbak:0},accept:0,rollback:0,emit:0,cbak:0});
const increment=(obj,k)=>obj[k]=(obj[k]??0)+1;
function observe(stats,type,callback,outcome,code,emissions){
  stats.executions++;
  stats.entries[callback?'cbak':'hook']++;
  increment(stats.types,type);
  increment(stats.exits,outcome+':'+codeOf(code));
  stats[outcome]++;
  if(callback)stats.cbak++;
  stats.emit+=emissions;
}
export function addLedger(data,handlers){
  const txs=data.scope==='LOCAL_NETWORK'?data.txs:
    [...data.receipts.slice(3).map(x=>x.receipt),...(data.child?[data.child]:[])];
  for(const t of txs){
    if(!t.validated)throw new Error('Unvalidated receipt in coverage evidence');
    for(const {HookExecution:e} of t.meta.HookExecutions??[]){
      const h=handlers.find(item=>item.hookHash===e.HookHash);
      if(!h||![2,3].includes(e.HookResult))throw new Error('Unknown execution in coverage evidence');
      observe(h.ledger,t.TransactionType,!!(e.Flags&2),e.HookResult===3?'accept':'rollback',e.HookReturnCode,e.HookEmitCount);
    }
  }
  return txs.length;
}

function edges(masks){
  return masks.reduce((n,v)=>n+(v&1)+((v>>1)&1),0);
}
const metric=(covered,total)=>({covered,total,percent:total?Math.floor(10000*covered/total)/100:null});
function merge(masks,r){
  for(const [i,n] of r.counters.entries())masks[i]|=n;
}
function goals(hints){
  const map=new Map(),unknown=[];
  for(const {kind,line,expression} of hints.returns){
    const raw=expression.trim().replace(/[uUlL]+$/,'');
    if(!/^(?:-?(?:0|[1-9]\d*)|0x[0-9a-f]+)$/i.test(raw)){unknown.push({kind,line,expression});continue;}
    const code=BigInt.asUintN(64,BigInt(raw)).toString(16);
    const key=kind+':'+code;
    if(!map.has(key))map.set(key,{kind,code,expression,lines:[]});
    map.get(key).lines.push(line);
  }
  return {known:[...map.values()],unknown};
}

// Only offline observations. Mutations never change the installation or the submitted transactions.
function* variants(rows,hints){
  const seen=new Set();
  for(const {sample,result} of rows){
    const f=sample.fixture;
    for(const api of ['state_set','state','hook_account','otxn_field','otxn_param','hook_param','otxn_id','etxn_reserve','prepare','emit','meta_slot','slot_subfield','slot']){
      // A second read can reach a different error handler after routing succeeds.
      for(let at=1;at<=Math.min(result.calls[api]??0,api==='otxn_field'?2:1);at++){
        const key=(f.entry??'hook')+api+':'+at;
        if(seen.has(key)||f.faults)continue;
        seen.add(key);
        yield {...sample,fixture:{...f,faults:{[api]:{at,code:-1}}},reason:'mock failure in '+api+' call '+at};
      }
    }
  }
  for(const {sample,result} of rows){
    const f=sample.fixture;
    if(f.faults)continue;
    const entry=f.entry??'hook';
    if(!seen.has('argument'+entry)){
      seen.add('argument'+entry);
      yield {...sample,fixture:{...f,argument:f.argument?0:1},reason:'alternate mock '+entry+' argument'};
    }
    // Preserve record width while exercising first-byte checks on existing state.
    for(const [op,id] of result.accesses){
      const value=sample.initialState?.[id];
      if(op!=='read'||!value||seen.has('record'+entry))continue;
      seen.add('record'+entry);
      const altered=(value.startsWith('00')?'01':'00')+value.slice(2);
      yield {...sample,initialState:{...sample.initialState,[id]:altered},reason:'alternate mock record prefix'};
    }
  }
  for(const {sample,result} of rows){
    const f=sample.fixture;
    if(f.entry==='cbak'||f.faults)continue;
    if(result.calls.otxn_generation&&!seen.has('generation')){
      seen.add('generation');
      yield {...sample,fixture:{...f,generation:2},reason:'mock grandchild generation'};
    }
    if(f.fields?.[524291]&&f.hookAccount&&!seen.has('destination')){
      seen.add('destination');
      const dest=f.fields[524291]===f.hookAccount?(f.hookAccount==='22'.repeat(20)?'33':'22').repeat(20):f.hookAccount;
      yield {...sample,fixture:{...f,fields:{...f.fields,524291:dest}},reason:'alternate mock destination'};
    }
    for(const id of [0,99]){
      if((f.type??99)===id||seen.has('type'+id))continue;
      seen.add('type'+id);
      const fields={...f.fields};
      if(id===0){
        fields[393217]='40000000000003e8';
        fields[524291]=f.hookAccount;
      }else{delete fields[393217];delete fields[524291];}
      yield {...sample,fixture:{...f,type:id,fields},reason:'direct mock '+typeName(id)};
    }
    if(f.fields?.[524289]&&f.hookAccount&&!seen.has('sender')){
      seen.add('sender');
      const sender=f.fields[524289]===f.hookAccount?(f.hookAccount==='22'.repeat(20)?'33':'22').repeat(20):f.hookAccount;
      yield {...sample,fixture:{...f,fields:{...f.fields,524289:sender}},reason:'alternate mock sender'};
    }
    if(f.type===0&&!seen.has('paymentFlags')){
      seen.add('paymentFlags');
      yield {...sample,fixture:{...f,fields:{...f.fields,131074:'00000001'}},reason:'mock payment flag'};
      yield {...sample,fixture:{...f,generation:1},reason:'mock child generation'};
    }
    for(const p of f.parameters??[]){
      const key=Buffer.from(p.name,'hex').toString('utf8');
      const values=['','00','ff'.repeat(p.value.length/2)];
      if(key==='op')for(const op of hints.operations)values.push(op.toString(16).padStart(2,'0'));
      for(const value of values){
        const tag='param'+p.name+'/'+value;
        if(seen.has(tag))continue;
        seen.add(tag);
        const parameters=f.parameters.filter(x=>x!==p);
        if(value)parameters.push({name:p.name,value});
        yield {...sample,fixture:{...f,parameters},reason:'vary parameter '+key};
      }
    }
  }
}

async function measure(handler,module,bytes,samples,out,budget){
  const {sites,probe,tables}=instrumentBranches(bytes);
  handler.excludedTables=tables;
  const masks=sites.map(()=>0),rows=[];
  const runner=await createMockRuntime(probe,{probeKeys:sites.map(s=>s.key),timeoutMs:3000});
  let plain;
  try{
    for(const sample of samples){
      const {fixture,initialState}=sample;
      const result=await runner.run(fixture,initialState);
      if(executionDigest(result)!==sample.digest)throw new Error('Probe differs from original WASM execution');
      merge(masks,result);
      observe(handler.mock,typeName(fixture.type??99),fixture.entry==='cbak',result.outcome,result.code,result.emitted.length);
      rows.push({sample,result});
    }
    const baseline=masks.slice(),exits=new Set(Object.keys(handler.mock.exits));
    handler.baseline=metric(edges(baseline),sites.length*2);
    for(const v of variants(rows,module.hints)){
      if(handler.attempts>=budget)break;
      handler.attempts++;
      const r=await runner.run(v.fixture,v.initialState);
      if(!['accept','rollback'].includes(r.outcome))continue;
      const exit=r.outcome+':'+codeOf(r.code);
      if(exits.has(exit)&&!r.counters.some((n,i)=>n&~masks[i]))continue;
      plain??=await createMockRuntime(bytes,{probeKeys:[],timeoutMs:3000});
      const check=await plain.run(v.fixture,v.initialState);
      if(executionDigest(check)!==executionDigest(r))throw new Error('Added probe differs from original WASM');
      const before=edges(masks);
      merge(masks,r);
      exits.add(exit);
      const file='coverage-cases/'+handler.name+'-'+handler.attempts+'.json';
      const {outcome,code,state,emitted}=r;
      writeJSON(path.join(out,file),{initialState:v.initialState,cases:[{name:v.reason,fixture:v.fixture,expect:{outcome,code,state,emitted}}]});
      handler.added.push({file,reason:v.reason,exit,newEdges:edges(masks)-before});
    }
    handler.extended=metric(edges(masks),sites.length*2);
    handler.branches=sites.map(({key,...s},i)=>({...s,baseline:baseline[i],extended:masks[i]}));
    handler.exits=goals(module.hints);
    for(const row of handler.exits.known){
      const k=row.kind+':'+row.code;
      row.mock=handler.mock.exits[k]??0;
      row.additional=handler.added.filter(a=>a.exit===k).length;
      row.ledger=handler.ledger.exits[k]??0;
    }
  }finally{await runner.close();await plain?.close();}
}

export async function coverage({out,modules,report,journal,budget,minimum=null}){
  const handlers=modules.map(m=>{
    const b=fs.readFileSync(m.wasm);
    return {name:m.name,sha256:digest(b),hookHash:createHash('sha512').update(b).digest('hex').slice(0,64).toUpperCase(),
      emits:m.emits,callback:m.callback,mock:empty(),ledger:empty(),attempts:0,added:[]};
  });
  const issues=[],actions=[],ledgerRuns=[];
  fs.mkdirSync(path.join(out,'coverage-cases'));
  for(const [dir,status] of [['',report.ledger],['property-network',report.propertyLedger]]){
    if(status?.finalStateMatches!==true||status.node!=='STOPPED')continue;
    const filename=path.join(out,dir,'ledger/receipts.json');
    ledgerRuns.push({run:dir||'original',transactions:addLedger(jsonFile(filename),handlers)});
  }
  const samples=new Map(handlers.map(h=>[h.name,new Map()]));
  if(fs.statSync(journal).size>=8388608)issues.push('Mock journal reached 8 MiB.');
  for(const line of fs.readFileSync(journal,'utf8').split('\n')){
    if(!line)continue;
    const item=JSON.parse(line);
    const matches=handlers.filter(h=>h.sha256===item.sha256);
    const handler=matches.length===1?matches[0]:matches.find(h=>h.name===item.handlerName);
    if(!handler){issues.push('Unmatched mock artifact '+item.sha256);continue;}
    const group=samples.get(handler.name);
    if(group.size>=512&&!group.has(line)){issues.push(handler.name+' reached 512 unique mock inputs.');continue;}
    group.set(line,item);
  }
  for(const [i,h] of handlers.entries()){
    try{
      const bytes=fs.readFileSync(modules[i].wasm);
      if(h.sha256!==report.modules[i].sha256)throw new Error('Build digest changed');
      await measure(h,modules[i],bytes,[...samples.get(h.name).values()],out,budget);
    }catch(error){
      h.error=error.message;
      issues.push(h.name+' / '+h.error);
    }
    const add=what=>actions.push({handler:h.name,what});
    h.sourceTypes=Object.keys(TYPES).filter(t=>modules[i].hints.triggers.includes(t.toUpperCase()));
    for(const t of h.sourceTypes){
      if(!h.mock.types[t])add('Check the '+t+' source trigger with a routed fixture.');
      else if(report.ledger&&!h.ledger.types[t])add('Review whether '+t+' needs an installed ledger case.');
    }
    if(h.exits?.unknown.length)add('Resolve dynamic return expressions against the contract.');
    if(h.excludedTables)add('Inspect '+h.excludedTables+' unmeasured br_table sites separately.');
    if(!h.mock.executions)add('Provide an input that reaches this handler.');
    if(report.ledger&&!h.ledger.executions)add('Verify the handler on the standalone ledger.');
    if(h.emits&&!h.mock.emit)add('Provide a successful trigger with disposable recipients.');
    if(h.callback&&!h.mock.cbak)add('Settle a child and exercise its callback.');
    if(h.callback&&report.ledger&&!h.ledger.cbak)add('Verify callback execution in a validated receipt.');
    if(h.mock.rollback&&!h.ledger.rollback&&report.ledger)add('Consider an expected rejection in the native suite.');
    for(const r of h.exits?.known??[]){
      if(!r.mock&&!r.additional)add('Review '+r.kind+' code '+r.expression+' at source lines '+r.lines.join(', ')+'.');
    }
    if(h.extended&&h.extended.total>h.extended.covered)add('Inspect the missing branch directions in coverage.json.');
  }
  if(report.businessRules!=='DECLARED_CHECKS_PASS')actions.push({what:'Review the business contract and add independent assertions.'});
  if(!ledgerRuns.length)actions.push({what:'No completed standalone receipt replay was counted.'});
  const aggregate=k=>metric(handlers.reduce((n,h)=>n+(h[k]?.covered??0),0),handlers.reduce((n,h)=>n+(h[k]?.total??0),0));
  const business=[];
  for(const [name,file] of [['mock','invariants-mock.json'],['ledger','invariants-ledger.json'],['variation','property-network/invariants-ledger.json']]){
    if(!fs.existsSync(path.join(out,file)))continue;
    const {checks,policy}=jsonFile(path.join(out,file));
    const rules={};
    for(const c of checks){
      const stat=rules[c.rule]??={passed:0,failed:0};
      stat[c.result==='PASS'?'passed':'failed']++;
    }
    const required=[];
    if(policy?.write)required.push('directed Invoke cannot write','invalid input rolls back','self Invoke stores exact record','rollback preserves state');
    if(policy?.payments){
      const names={maxChildren:'child count',maxDepth:'emission depth',maxBps:'distribution cap',rootBps:'root distribution',requireCallback:'child callback'};
      for(const k of Object.keys(policy.payments))required.push(names[k]);
    }
    const missing=required.filter(k=>!rules[k]?.passed);
    for(const k of missing)actions.push({what:'Exercise '+k+' in '+name+'.'});
    business.push({name,rules,missing});
  }
  const summary={projectCases:report.projectCases??0,generatedCases:report.generatedCases??0,
    contract:report.businessRules??'REVIEW_REQUIRED',baseline:aggregate('baseline'),extended:aggregate('extended'),added:handlers.reduce((n,h)=>n+h.added.length,0),
    mockHandlers:handlers.filter(h=>h.mock.executions).length,ledgerHandlers:handlers.filter(h=>h.ledger.executions).length,
    handlers:handlers.length,issues:[...new Set(issues)],actions:actions.length};
  summary.minimum=minimum;
  summary.gate=minimum===null?'NOT_REQUESTED':!issues.length&&summary.baseline.total&&summary.baseline.percent>=minimum?'PASS':'FAIL';
  summary.quality=report.result==='FAIL'||summary.gate==='FAIL'?'FAILED':issues.length||report.result==='INCOMPLETE'?'INCOMPLETE':actions.length?'REVIEW':'MEASURED';
  writeJSON(path.join(out,'coverage.json'),{version:1,scope:'MOCK_WASM_IF_BR_IF',masks:'0 unseen, 1 true, 2 false, 3 both',
    summary,handlers,ledgerRuns,business,actions});
  const fmt=m=>m.total?m.covered+'/'+m.total+' ('+m.percent+'%)':'n/a';
  const types=values=>Object.entries(values).map(([name,count])=>name+' '+count).join(', ')||'none';
  const lines=['# Hook test coverage','',summary.quality+' · Baseline '+fmt(summary.baseline)+' · With mock probes '+fmt(summary.extended),'',
    'Project cases '+summary.projectCases+' · Generated cases '+summary.generatedCases+' · Contract '+summary.contract,
    '','Baseline threshold '+(minimum===null?'not requested':minimum+'% · '+summary.gate),'',
    '| Handler | Baseline | With probes | Mock inputs | Validated executions | Ledger accept / rollback / emitted / callbacks |',
    '|---|---|---|---:|---:|---|',...handlers.map(h=>'| '+h.name+' | '+(h.error?'unknown':fmt(h.baseline))+' | '+(h.error?'unknown':fmt(h.extended))+' | '+h.mock.executions+' | '+h.ledger.executions+' | '+[h.ledger.accept,h.ledger.rollback,h.ledger.emit,h.ledger.cbak].join(' / ')+' |'),
    '','Each WASM if and br_if has two directions. Tables, select and source lines are excluded. Ledger counts come from validated execution metadata. Additional cases are mock observations for review.','',
    '## Executions by transaction type','',...handlers.map(h=>'- '+h.name+' · mock '+types(h.mock.types)+' · ledger '+types(h.ledger.types)),
    '','## Mock execution outcomes','',...handlers.map(h=>'- '+h.name+' · accept '+h.mock.accept+' · rollback '+h.mock.rollback+' · emitted '+h.mock.emit+' · callbacks '+h.mock.cbak),
    '','## Invariant checks','',...business.flatMap(b=>Object.entries(b.rules).map(([rule,n])=>'- '+b.name+' · '+rule+' · '+n.passed+' passed, '+n.failed+' failed')),
    '','## Additional mock cases','',...handlers.flatMap(h=>h.added.map(a=>'- ['+h.name+' · '+a.reason+']('+a.file+') · '+a.exit+' · '+a.newEdges+' new directions')),
    '','## Follow-up','',...[...summary.issues,...actions.map(a=>[a.handler,a.what].filter(Boolean).join(' — '))].map(s=>'- '+s)];
  fs.writeFileSync(path.join(out,'coverage.md'),lines.join('\n')+'\n');
  return summary;
}
