import {prepare,verifySetup} from './prerequisites.mjs';
import {discover} from './sequence.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {args,required,integer,hex,jsonFile,main,print,writeJSON} from './lib.mjs';
import {handlerNames,handlerInputs} from './handler-inputs.mjs';
import {inspectC,parseSeeds,propose} from './chain-inputs.mjs';
import {loadSuite,recordCases,mockSuite} from './multi-hook.mjs';
import {typeIds,maskFor} from './hookon-lib.mjs';

const scripts=path.dirname(fileURLToPath(import.meta.url));
const sdk=new Set(['error.h','extern.h','hookapi.h','ls_flags.h','macro.h','sfcodes.h','tts.h','tx_flags.h']);
main(async()=>{
  const a=args(process.argv.slice(2),['--project','--source','--manifest','--policies','--build','--routing','--params','--out','--max-cases','--depth','--budget','--context','--target'],
    ['--source-only','--inline-helpers','--sequence','--prepare','--help']);
  if(a['--help'])return print({usage:'node scripts/generate-chain.mjs --project DIR --out NEW_DIR [--build DIR | --source-only] [--routing FILE] [--params key=hex,key2=hex] [--max-cases 64] [--source DIR --manifest FILE --policies DIR] [--inline-helpers] [--sequence | --prepare [--target HANDLER]] [--depth 3] [--budget 64] [--context FILE]',
    scope:'Offline. Default compiles into a fresh directory. Recorded outcomes require review before use as a regression baseline.'});
  const setup=a['--prepare'],target=a['--target'];
  if(setup&&a['--sequence'])throw new Error('Choose --prepare or --sequence');
  if(target&&!setup)throw new Error('Use --target with --prepare');
  const sequence=a['--sequence']||setup;
  if(sequence&&a['--source-only'])throw new Error('Sequence discovery requires execution');
  if(!sequence&&['--depth','--budget','--context','--target'].some(k=>a[k]!==undefined))throw new Error('Use --prepare or --sequence for discovery options');
  const depth=integer(Number(a['--depth']??3),2,8,'depth');
  const budget=integer(Number(a['--budget']??64),1,512,'budget');
  const context={};
  if(a['--context']){
    const data=jsonFile(a['--context']);
    for(const k of ['initialState','account','peer'])if(Object.hasOwn(data,k))context[k]=data[k];
    if(!context.initialState&&data.scope==='MOCK_ONLY'&&data.result==='PASS'&&data.state)context.initialState=data.state;
    assert.ok(Object.keys(context).length,'Expected initialState, account or peer');
  }
  const project=path.resolve(a['--project']??'.');
  const source=fs.realpathSync(a['--source']??path.join(project,'hook/src'));
  const manifest=a['--manifest']??path.join(project,'hook/config/handlers.json');
  const policies=a['--policies']??path.join(project,'hook/config/policies');
  const out=path.resolve(required(a['--out'],'--out'));
  const max=integer(Number(a['--max-cases']??64),1,100,'max cases');
  const seeds=parseSeeds(a['--params']);
  if(a['--source-only']&&a['--build'])throw new Error('Choose source-only or a build');
  if(a['--inline-helpers']&&(a['--source-only']||a['--build']))throw new Error('Use --inline-helpers only for automatic compilation');
  const names=handlerNames(jsonFile(manifest));
  assert.ok(names.length>=2,'Expected at least two manifest entries');
  if(target&&!names.includes(target))throw new Error('Unknown target handler '+target);
  const routes=a['--routing']?jsonFile(a['--routing']).hooks:null;
  if(a['--routing'])assert.deepEqual(routes?.map(h=>h.name),names,'Routing order differs from manifest');
  const warnings=[],files=new Map(),handlers=[];
  const hooks=names.map((name,i)=>{
    const snapshot=handlerInputs(source,name,sdk);
    for(const [file,bytes] of snapshot.files){
      const key=file==='handler.c'?'handlers/'+name+'.c':file;
      if(!files.has(key))files.set(key,inspectC(bytes.toString('utf8'),key));
    }
    const entry=files.get('handlers/'+name+'.c');
    const triggers=entry.triggers;
    const types=routes?routes[i].types:['Invoke','Payment'].filter(t=>triggers.includes(t.toUpperCase()));
    if(!routes&&!types.length)types.push('Invoke');
    assert.ok(Array.isArray(types)&&types.length,'Missing types: '+name);
    const ids=typeIds(types.join(','));
    assert.equal(ids.length,types.length);
    maskFor(ids);
    const namespace=routes?hex(routes[i].namespace,32).toString('hex'):'71'.repeat(32);
    handlers.push({name,inputs:snapshot.inputs});
    return {name,types,namespace};
  });
  if(!routes)warnings.push('Assumed one shared namespace 71 repeated 32 times. Types are lexical hints from each entry with Invoke as fallback. Confirm installation settings.');
  const sources=[...files.values()];
  if(sources.some(s=>s.unresolved.length))warnings.push('Some parameter names are dynamic. Review unresolved line numbers and supply --params where appropriate.');
  if(sources.some(s=>s.emits||s.callback))warnings.push('Emissions and callback settlement are outside this runner.');
  if(setup){
    context.account??='11'.repeat(20);
    context.peer??='22'.repeat(20);
    warnings.push('Offline identities only. Unseeded 20-byte parameters may use the peer ID. Review account roles.');
  }
  const proposed=propose(hooks,sources,seeds,max,sequence,setup?context.peer:undefined);
  warnings.push(...proposed.warnings);
  assert.ok(proposed.cases.length,'No active Invoke or Payment cases. Supply supported routing.');
  const candidates={version:1,hooks,...context,cases:proposed.cases};
  fs.mkdirSync(path.dirname(out),{recursive:true});
  if(fs.existsSync(out))throw new Error('Output exists. Choose a fresh --out directory.');
  fs.mkdirSync(out);
  const save=(file,data)=>writeJSON(path.join(out,file),data);
  save('candidates.json',candidates);
  save('analysis.json',{handlers,sources,routing:routes?'PROVIDED':'ASSUMED',warnings});
  const summary={out,candidates:candidates.cases.length,warnings,scope:'OFFLINE',businessRules:'REVIEW_REQUIRED',deployment:'NOT_RUN'};
  if(setup)summary.phases={
    synchronous:'MOCK_ONLY',
    emissions:{status:'NOT_RUN',sourceHints:sources.filter(s=>s.emits).map(s=>s.file)},
    callbacks:{status:'NOT_RUN',sourceHints:sources.filter(s=>s.callback).map(s=>s.file)}
  };
  if(a['--source-only'])return print({...summary,result:'INPUTS_ONLY',execution:'NOT_RUN'});
  const build=path.resolve(a['--build']??path.join(out,'build'));
  if(!a['--build']){
    const r=spawnSync(process.execPath,[path.join(scripts,'build-handlers.mjs'),'--source',source,'--manifest',manifest,
      '--policies',policies,'--compile-only','--out',build,...(a['--inline-helpers']?['--inline-helpers']:[])],
      {encoding:'utf8',shell:false,windowsHide:true});
    if(r.error||r.status!==0)throw new Error('Build failed. Kept candidates and build logs in '+out+'. '+(r.error?.message??r.stderr).slice(0,900));
  }
  const batch=jsonFile(path.join(build,'handlers.json'));
  assert.deepEqual(batch.items.map(m=>m.name),names,'Manifest and build order differ');
  for(const [i,row] of batch.items.entries())
    assert.deepEqual(row.inputs,handlers[i].inputs,'Stale source or headers for '+row.name+'. Rebuild before recording and choose a fresh --out directory.');
  let prepared=loadSuite(path.join(out,'candidates.json'),build,{observe:true});
  let cases,sequencePlan,setupPlan;
  try{
    let inputs=candidates.cases;
    if(sequence){
      const plan=setup?await prepare(prepared,{depth,budget,target}):await discover(prepared,{depth,budget});
      if(setup)setupPlan=plan;
      else sequencePlan=plan;
      save(setup?'prerequisites.json':'sequence.json',plan);
      summary.discovery={result:plan.result,steps:plan.steps,probes:plan.probes,exhausted:plan.exhausted};
      if(!plan.indices.length){
        save('report.json',{...summary,result:plan.result});
        process.exitCode=1;
        return print({...summary,result:plan.result});
      }
      inputs=plan.indices.map((idx,i)=>({...inputs[idx],name:(i+1)+' '+inputs[idx].name}));
      prepared={...prepared,cases:plan.indices.map(idx=>prepared.cases[idx])};
      if(!setup&&inputs.length<depth)warnings.push('Shorter than requested depth. Review sequence.json and search budget.');
    }
    cases=await recordCases(prepared,inputs);
  }catch(error){
    save('report.json',{...summary,result:'INCOMPLETE',error:error.message});
    throw new Error(error.message+'. Review candidates and unsupported paths in '+out+' before retrying in a new directory.');
  }
  const suite={version:1,hooks,...context,cases};
  const draft=path.join(out,'recorded.json');
  save('recorded.json',suite);
  const checked=loadSuite(draft,build);
  const verification=await mockSuite(checked);
  save('verification.json',verification);
  assert.equal(verification.result,'PASS','Recorded run did not reproduce');
  if(setupPlan)Object.assign(summary,await verifySetup({suite,checked,build,out,save,plan:setupPlan,verification}));
  if(sequencePlan){
    for(const edge of sequencePlan.edges){
      const last=cases[edge.to-1],control=edge.withoutPrevious;
      assert.deepEqual(verification.results[edge.to-1].changes,edge.withPrevious.changes);
      assert.deepEqual(verification.results[edge.to-1].runs,edge.withPrevious.runs);
      const changes=Object.entries(control.changes).map(([id,value])=>{
        const [ns,key]=id.split(':');
        return [checked.modules.find(m=>m.namespace===ns).name,key,value];
      });
      const file='without-step-'+edge.from+'.json';
      save(file,{...suite,cases:[...cases.slice(0,edge.from-1),{...last,expect:{runs:control.runs,changes}}]});
      const replay=await mockSuite(loadSuite(path.join(out,file),build));
      assert.equal(replay.result,'PASS','Control did not reproduce');
      save('control-'+edge.from+'-verification.json',replay);
    }
    summary.controls=sequencePlan.edges.length;
  }
  const reached=new Set(cases.flatMap(c=>c.expect.runs.map(r=>r[0])));
  const untested=names.filter(n=>!reached.has(n));
  if(untested.length)warnings.push('Handlers never reached: '+untested.join(', '));
  const writes=cases.filter(c=>c.expect.changes.length).length;
  const rollbacks=cases.filter(c=>c.expect.runs.at(-1)?.[1]==='rollback').length;
  if(!writes)warnings.push('No committed state changes observed. Review parameters, routing and initial state.');
  if(!rollbacks&&!setupPlan?.controls.some(c=>c.goal.runs.at(-1)?.[1]==='rollback')&&!sequencePlan?.edges.some(e=>e.withoutPrevious.runs.at(-1)?.[1]==='rollback'))warnings.push('No rollback observed. Add negative contract cases.');
  const coverage=names.map(name=>{
    const runs=cases.flatMap(c=>c.expect.runs.filter(r=>r[0]===name));
    return {name,executions:runs.length,accepts:runs.filter(r=>r[1]==='accept').length,
      rollbackCodes:[...new Set(runs.filter(r=>r[1]==='rollback').map(r=>r[2]))]};
  });
  const report={...summary,coverage,result:'OBSERVED_BASELINE',build,buildResult:batch.result,untested,writes,rollbacks,
    cases:cases.length,suite:path.join(out,'chain.json'),replay:verification.result};
  save('report.json',report);
  fs.copyFileSync(draft,report.suite,fs.constants.COPYFILE_EXCL);
  print(report);
});
