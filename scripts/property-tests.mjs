import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {jsonFile,writeJSON,integer} from './lib.mjs';
import {digest} from './handler-inputs.mjs';
import {parseSuite,recordCases} from './multi-hook.mjs';
import {network,simulate} from './payment-network.mjs';
import {paymentPartial} from './discover-network.mjs';
import {checkPayments,checkState,mockSteps,synchronousInputs} from './business-invariants.mjs';

// Fixed integer operations keep the input stream stable across platforms.
export function randomStream(seed){
  let x=integer(seed,0,0xffffffff,'seed');
  return n=>{
    x=(Math.imul(1664525,x)+1013904223)>>>0;
    return Math.floor(x*n/4294967296);
  };
}
const inputOf=({expect,...c})=>structuredClone(c);
const label=(i,kind)=>'property '+(i+1)+' / '+kind;
export function sequence(suite,w,seed,count){
  const rand=randomStream(seed),cases=[];
  const samples=suite.cases.filter(c=>!c.fixture&&['Payment','Invoke'].includes(c.type));
  if(!samples.length)return [];
  for(let i=0;i<count;i++){
    let c,kind;
    if(i%6===1){
      c=structuredClone(cases[i-1]);
      kind='repeat';
    }else if(w){
      const data=Buffer.from(Array.from({length:w.bytes},()=>rand(256)));
      const max=w.maxLastByte??255;
      data[data.length-1]=rand(max+1);
      const route=i%6===2?'incoming':i%6===4?'outgoing':'self';
      let value=data.toString('hex');
      if(i%6===3){
        if(max<255)value=value.slice(0,-2)+(max+1+rand(255-max)).toString(16).padStart(2,'0');
        else value+='00';
      }
      kind=i%6===3?'invalid':route;
      c={type:'Invoke',route,params:{[w.parameter]:value}};
    }else{
      c=inputOf(samples[rand(samples.length)]);
      kind='resample';
      const keys=Object.keys(c.params??{});
      if(c.type==='Payment')c.amount=String(1+rand(9999999));
      if(keys.length&&i%3!==2){
        const key=keys[rand(keys.length)],data=Buffer.from(c.params[key],'hex');
        data[rand(data.length)]=rand(256);
        c.params[key]=data.toString('hex');
        kind='parameter';
      }else if(i%3===2){
        c.route=c.route==='incoming'?'outgoing':'incoming';
        kind='alternate route';
      }
    }
    c.name=label(i,kind);
    cases.push(c);
  }
  return cases;
}

// Remove chunks first, then reduce individual input values while keeping the failure signature.
export async function shrink(original,reproduces,budget=32){
  let best=structuredClone(original),attempts=0;
  async function accept(candidate){
    if(!candidate.length||attempts>=budget)return false;
    attempts++;
    if(!await reproduces(candidate))return false;
    best=candidate;
    return true;
  }
  for(let size=Math.ceil(best.length/2);size>=1&&attempts<budget;size=Math.floor(size/2)){
    for(let i=0;i<best.length&&attempts<budget;){
      if(!await accept([...best.slice(0,i),...best.slice(i+size)]))i+=size;
    }
  }
  for(let i=0;i<best.length&&attempts<budget;i++){
    for(const key of Object.keys(best[i].params??{})){
      const value=best[i].params[key];
      const simpler=[null,'00','00'.repeat(value.length/2)];
      for(let n=2;n<value.length&&n<=16;n+=2)simpler.push(value.slice(0,n).padEnd(value.length,'0'));
      for(const v of simpler){
        if(v===value)continue;
        const copy=structuredClone(best);
        if(v===null)delete copy[i].params[key];else copy[i].params[key]=v;
        if(await accept(copy))break;
      }
    }
    if(best[i].amount){
      for(let n=1;n<Number(best[i].amount)&&attempts<budget;n*=2){
        const copy=structuredClone(best);
        copy[i].amount=String(n);
        if(await accept(copy))break;
      }
    }
  }
  return {inputs:best,attempts};
}

function evaluate(work){
  const evidence={checks:[],observations:[]};
  try{work(evidence);}
  catch(error){
    const failure=evidence.checks.at(-1);
    if(failure?.result!=='FAIL')throw error;
    return {failure};
  }
  return {checks:evidence.checks.length};
}

async function syncRun(ctx,inputs){
  const raw={...ctx.suite,cases:inputs};
  const parsed=parseSuite(raw,ctx.out,ctx.build,{observe:true,allowSingle:true});
  const cases=await recordCases(parsed,inputs);
  const suite={...raw,cases};
  const steps=mockSteps(suite);
  const verdict=evaluate(e=>checkState(e,suite,steps,ctx.rules?.write));
  if(!verdict.failure&&ctx.rules?.write){
    for(let i=1;i<cases.length;i++){
      const {name,...a}=inputs[i],{name:previous,...b}=inputs[i-1];
      if(a.type==='Invoke'&&a.route==='self'&&isDeepStrictEqual(a,b)){
        verdict.checks++;
        if(!isDeepStrictEqual(steps[i],steps[i-1])){
          return {failure:{rule:'repeat preserves the declared record and outcome',subject:name}};
        }
      }
    }
  }
  return {...verdict,cases};
}

async function treeRun(ctx,[input]){
  const plan=structuredClone(ctx.tree.plan);
  // Frozen state expectations belong to the original amount. Keep topology and installation fixed.
  delete plan.expectState;
  plan.payments[0].amount=input.amount;
  const load=()=>network(plan,ctx.build,ctx.tree.names,ctx.native);
  const net=load();
  await simulate(net,undefined,({children,r,ids})=>{
    assert.equal(children.length,r.emitted.length,'Changed payment topology');
    for(const [i,child] of children.entries()){
      const blob=r.emitted[i].blob;
      assert.ok(r.partials.includes(blob),'Unsupported emission encoding');
      const payment=paymentPartial(blob,ids);
      assert.equal(payment.to,child.to,'Changed recipient');
      child.amount=plan.payments[child.index].amount=payment.amount;
    }
  },input.reverse);
  const fixed=load();
  const result=await simulate(fixed,undefined,undefined,input.reverse);
  const rows=fixed.rows.map(p=>{
    const runs=result.trace.find(t=>t.index===p.index).runs;
    return {...p,depth:p.generation,callbacks:runs.filter(r=>r.callback).length,
      emitted:runs.reduce((n,r)=>n+r.emissions,0)};
  });
  const verdict=evaluate(e=>checkPayments(e,rows,ctx.rules?.payments));
  return {...verdict,order:result.trace.map(t=>t.index),plan};
}

function regressionFiles(project){
  return ['tests/regressions','hook/build/regressions'].flatMap(dir=>{
    const folder=path.join(project,dir);
    if(!fs.existsSync(folder))return [];
    return fs.readdirSync(folder).filter(n=>/^property-[a-f0-9]{16}\.json$/.test(n)).sort().map(n=>path.join(folder,n));
  });
}
export function hasRegressions(project){return regressionFiles(project).length>0;}

async function runChecked(ctx,inputs){
  const run=ctx.tree?treeRun:syncRun;
  const result=await run(ctx,inputs);
  if(!result.failure)return result;
  const {rule,subject}=result.failure;
  const index=inputs.findIndex(c=>c.name===subject);
  const prefix=index<0?inputs:inputs.slice(0,index+1);
  const same=async list=>{
    try{
      const r=await run(ctx,list);
      return r.failure?.rule===rule&&r.failure.subject===subject;
    }catch{return false;}
  };
  assert.ok(await same(prefix),'Failure did not reproduce on a fresh mock');
  const reduced=await shrink(prefix,same);
  const sample={version:1,kind:ctx.kind,contract:ctx.contract,rule,inputs:reduced.inputs};
  const name='property-'+digest(JSON.stringify(sample)).slice(0,16)+'.json';
  const folder=path.join(ctx.project,'hook/build/regressions');
  fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,name);
  if(!fs.existsSync(file))writeJSON(file,sample);
  writeJSON(path.join(ctx.out,'counterexample.json'),sample);
  ctx.report.failure={...result.failure,original:inputs.length,reduced:reduced.inputs.length,attempts:reduced.attempts,file};
  throw new Error(rule+' failed at '+subject+'. See counterexample.json');
}

async function replay(ctx){
  const seen=new Set();
  for(const file of regressionFiles(ctx.project)){
    const data=jsonFile(file);
    if(seen.has(path.basename(file)))continue;
    seen.add(path.basename(file));
    assert.ok(data.version===1&&data.kind===ctx.kind&&data.contract===ctx.contract,'Regression contract or routing changed. Review '+file);
    assert.ok(Array.isArray(data.inputs)&&data.inputs.length>=1&&data.inputs.length<=(ctx.tree?1:100));
    ctx.report.regressions++;
    const replayed=await runChecked(ctx,data.inputs);
    ctx.report.checks+=replayed.checks;
  }
}

export async function explore(ctx){
  const {project,out,modules,report,rules,seed}=ctx;
  const file=n=>path.join(out,n);
  ctx.tree=fs.existsSync(file('network.json'))?jsonFile(file('network.json')):null;
  if(!ctx.tree&&modules.some(m=>m.emits)){
    assert.ok(!hasRegressions(project),'Saved regression requires a compatible suite');
    report.reason='Custom timelines use their own fixtures';
    return;
  }
  if(!ctx.tree)ctx.suite=fs.existsSync(file('invariant-suite.json'))?jsonFile(file('invariant-suite.json')):synchronousInputs(project,out,modules);
  ctx.kind=ctx.tree?'network':'sequence';
  const configuration=ctx.tree?{accounts:ctx.tree.plan.accounts,
    routes:ctx.tree.plan.payments.map(({amount,...route})=>route)}:ctx.suite.hooks;
  ctx.contract=digest(JSON.stringify({rules,configuration}));
  const runs=ctx.runs??(ctx.tree?4:12);
  Object.assign(report,{kind:ctx.kind,seed,requested:runs,regressions:0,cases:0,checks:0});
  await replay(ctx);
  if(!runs)return;
  if(ctx.tree){
    const rand=randomStream(seed),root=Number(ctx.tree.plan.payments[0].amount);
    report.trials=[];
    let selected,fallback;
    for(let i=0;i<runs;i++){
      const proposed=i===1?root-1:i===2?root+1:Math.ceil(root/2)+rand(root);
      const amount=Math.min(9999999,Math.max(1,proposed));
      const input={amount:String(amount===root?(root===9999999?root-1:root+1):amount),reverse:i%2===0};
      let trial;
      try{trial=await runChecked(ctx,[input]);}
      catch(error){
        if(report.failure||!error.message.includes('Changed payment topology'))throw error;
        report.trials.push({...input,skipped:error.message});
        continue;
      }
      report.cases++;
      report.checks+=trial.checks;
      report.trials.push({...input,order:trial.order});
      if(!selected&&!input.reverse)selected=trial.plan;
      fallback??=trial.plan;
    }
    selected??=fallback;
    if(selected&&ctx.native){
      const folder=file('property-network');
      fs.mkdirSync(folder);
      writeJSON(path.join(folder,'network.json'),{names:ctx.tree.names,plan:selected,origin:'PROPERTY'});
      report.selected=selected.payments[0].amount;
    }
    if(!report.cases)report.reason='No supported variant retained the topology';
    return;
  }
  const original=ctx.suite.cases;
  const extra=sequence(ctx.suite,rules?.write,seed,Math.min(100-original.length,runs));
  if(!extra.length){report.reason='No supported inputs or suite already at capacity';return;}
  if(extra.length<runs)report.reason='Bounded by the 100 case suite limit';
  const inputs=[...original.map(inputOf),...extra];
  const trial=await runChecked(ctx,inputs);
  report.cases=extra.length;
  report.checks+=trial.checks;
  report.inputs=extra;
  const cases=[...original,...trial.cases.slice(original.length)];
  writeJSON(file('property-suite.json'),{...ctx.suite,cases});
}
