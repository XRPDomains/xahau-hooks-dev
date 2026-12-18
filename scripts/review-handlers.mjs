import path from 'node:path';
import {args,main,required,jsonFile,print} from './lib.mjs';
import {handlerNames,hashFile} from './handler-inputs.mjs';

function read(file){
  const batch=jsonFile(file);
  if(batch.format!=='handlers-v1'||batch.mode==='PLAN')throw new Error('Expected a completed handler build');
  handlerNames(batch.items.map(r=>r.name));
  return batch;
}
main(()=>{
  const a=args(process.argv.slice(2),['--batch','--previous','--out'],['--help']);
  if(a['--help'])return print({usage:'node scripts/review-handlers.mjs --batch DIR/handlers.json [--previous OLD/handlers.json] [--out NEW.json]'});
  const file=required(a['--batch'],'--batch'),batch=read(file);
  const baseline=a['--previous']?read(a['--previous']).items:[];
  const findings=new Map(),handlers=[];
  for(const row of batch.items){
    const dir=path.join(path.dirname(file),row.name);
    const prior=baseline.find(r=>r.name===row.name);
    const issues=[...row.errors];
    if(row.build==='PASS'){
      try{
        if(hashFile(path.join(dir,'artifact/hook.cleaned.wasm'))!==row.sha256)issues.push('Artifact hash mismatch');
        const policy=jsonFile(path.join(dir,'policy.json'));
        if(policy.sha256!==row.sha256||policy.structure!=='PASS')issues.push('Policy evidence mismatch');
        if(row.guard==='PASS'){
          const guard=jsonFile(path.join(dir,'guard.json'));
          if(guard.sha256!==row.sha256||guard.guard.result!=='PASS')issues.push('Guard evidence mismatch');
        }
      }catch(e){issues.push(e.message);}
    }
    if(row.findings!==undefined){
      const lint=jsonFile(path.join(dir,'lint.json'));
      if(lint.length!==row.findings)issues.push('Lint count mismatch');
      for(const hint of lint){
        const key=JSON.stringify([hint.file,hint.line,hint.rule,hint.message,row.inputs[hint.file]]);
        if(!findings.has(key))findings.set(key,{...hint,handlers:[]});
        const affected=findings.get(key).handlers;
        if(!affected.includes(row.name))affected.push(row.name);
      }
    }
    handlers.push({name:row.name,action:row.action,reason:row.reason,build:row.build,structure:row.structure,
      guard:row.guard,bytes:row.bytes,sha256:row.sha256,instructionCounts:row.instructionCounts,
      changed:prior&&row.sha256?prior.sha256!==row.sha256:null,issues});
  }
  const blocked=handlers.filter(h=>h.issues.length||h.build!=='PASS'||h.structure!=='PASS'||h.guard!=='PASS').map(h=>h.name);
  const order=handlers.map(h=>h.name),before=baseline.map(h=>h.name);
  const report={scope:'LOCAL_BUILD_REVIEW',result:blocked.length?'BLOCKED':'CHECKED',blocked,
    orderChanged:baseline.length?JSON.stringify(order)!==JSON.stringify(before):null,
    removed:before.filter(n=>!order.includes(n)),handlers,reviewLocations:findings.size,
    findings:[...findings.values()].sort((a,b)=>b.handlers.length-a.handlers.length),deployment:'NOT_RUN'};
  print(report,a['--out']);
  if(blocked.length)process.exitCode=1;
});
