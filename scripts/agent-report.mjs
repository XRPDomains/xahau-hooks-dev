import fs from 'node:fs';
import path from 'node:path';
import {jsonFile} from './lib.mjs';
import {handlerNames} from './handler-inputs.mjs';
import {dependencyReport} from './doctor-lib.mjs';
import {pin} from './standalone.mjs';
import {lintSource} from './source-lint.mjs';

const exists=fs.existsSync;
export function discover(project){
  const local=(...p)=>path.join(project,...p);
  const manifest=local('hook/config/handlers.json'),batch=exists(manifest);
  const names=batch?handlerNames(jsonFile(manifest)):['main'];
  const multi=names.length>1;
  const src=local('hook/src');
  let single=[local('hook/src/hook.c'),local('src/hook.c'),local('hook.c')].find(exists);
  if(!batch&&!single){
    const entries=[src,local('src'),project].filter(exists).flatMap(p=>fs.readdirSync(p,{withFileTypes:true})
      .filter(e=>e.isFile()&&e.name.endsWith('.c')).map(e=>path.join(p,e.name)));
    if(entries.length===1)single=entries[0];
    else if(entries.length>1)throw new Error('Multiple C files. Provide hook.c or an ordered handler manifest.');
  }
  const source=name=>batch?path.join(src,'handlers',name+'.c'):single;
  if(!batch&&!single)throw new Error('Expected hook/src/hook.c, src/hook.c, hook.c or hook/config/handlers.json');
  for(const name of names)if(!exists(source(name)))throw new Error('Missing handler '+name);
  return {manifest,batch,names,multi,src,single,source};
}

export function agentSummary(r,exit){
  const failed=r.stages?.find(s=>s.status==='FAIL');
  const uncounted=r.stages?.some(s=>s.status==='FAIL'&&s.file&&!s.counted);
  const next=r.nextSteps?.[0]??r.error??failed?.error??r.warnings?.[0]??
    (r.coverage?.quality==='REVIEW'?'Review missing paths in coverage.md.':null);
  return {schema:'hook-agent-v1',exit,result:r.result,guard:r.guard??'NOT_RUN',
    node:r.ledger?.node??'NOT_RUN',additionalNode:r.propertyLedger?.node??'NOT_RUN',
    cases:{passed:uncounted?null:(r.projectCases??0)-(r.failedProjectCases??0),
      failed:uncounted?null:r.failedProjectCases??0,generated:r.generatedCases??0,
      ledger:r.ledger?.cases??0},
    ...(r.repair?{repair:{status:r.repair.status,appliedToProject:false,candidate:r.repair.candidate,
      label:r.repair.label,diff:r.repair.diff,deployable:false}}:{}),
    quality:r.coverage?.quality??'NOT_RUN',failedStage:failed?.name??null,
    nextAction:next,evidence:r.out??null,plan:r.plan??null,source:r.source??null};
}

// A preview only reads local files. Starting WSL to probe a distro belongs in doctor.
function onPath(tool){
  return (process.env.PATH??'').split(path.delimiter).filter(Boolean).some(dir=>{
    try{
      const file=path.join(dir,tool);
      fs.accessSync(file,fs.constants.X_OK);
      return fs.statSync(file).isFile();
    }catch{return false;}
  });
}

export function previewHost(a,{platform=process.platform,arch=process.arch,has=onPath,root}={}){
  if(a['--source-only']||a['--compile-only'])return [];
  const tools=a['--ledger']?['g++','python3']:['g++'];
  if(arch!=='x64'||!['linux','win32'].includes(platform))
    return ['Use Linux x86_64 or Windows x64 with Ubuntu WSL for the supported full setup.'];
  if(platform==='win32'){
    const proof=root&&path.join(root,'build/guard/provenance.json');
    const distro=a['--wsl']??(proof&&exists(proof)?jsonFile(proof)?.wsl:null)??'Ubuntu';
    const label=/^[a-zA-Z0-9_][a-zA-Z0-9_. -]*$/.test(distro)?JSON.stringify(distro):'DISTRO';
    const status=has('wsl.exe')?'WSL tools unverified':'wsl.exe missing from PATH';
    return [status+'. Check '+tools.join(' and ')+' in WSL before setup. Run node scripts/doctor.mjs --wsl '+label+' for the selected distribution.'];
  }
  const missing=tools.filter(tool=>!has(tool));
  return missing.length?['Missing from PATH: '+missing.join(', ')+'. Check Linux prerequisites with node scripts/doctor.mjs.']:[];
}

export function preview(root,project,a){
  const sourceOnly=a['--source-only'],ledger=a['--ledger'];
  const starter=a['--new'];
  if(starter){
    if(!fs.statSync(path.dirname(project)).isDirectory())throw new Error('Expected project parent directory');
    if(!['minimal','owner-setting','contact-book','auto-forward','relay','relay-source','multi-handler','shared-state','workflow','pickup'].includes(starter))
      throw new Error('Unknown starter. See scripts/init-project.mjs --help');
  }
  const layout=starter?null:discover(project);
  if(layout&&a['--target']&&!layout.names.includes(a['--target']))throw new Error('Target must be a manifest handler');
  if(layout&&a['--inline-helpers']&&!layout.batch)throw new Error('Inlining requires a handler manifest');
  const sources=layout?.names.map(layout.source)??[];
  if(sourceOnly&&!a['--dry-run']){
    const findings=sources.flatMap(file=>lintSource(fs.readFileSync(file,'utf8'),file));
    return {result:'SOURCE_ONLY',source:{sources,findings},nextSteps:[findings.length?
      'Review lint findings before building.':'Source review only. Build and run tests when tools are available.']};
  }
  const evidence=sourceOnly?null:a['--out']?path.resolve(a['--out']):path.join(project,'hook/build/test-<uuid>');
  if(a['--out']&&exists(evidence))throw new Error('Output directory already exists');
  const downloads=[],blocked=[],steps=[];
  function need(label,available,canFetch=true){
    if(!available)(a['--offline']||!canFetch?blocked:downloads).push(label);
  }
  if(starter)steps.push('Create '+starter);
  steps.push('Discover sources','Lint C');
  if(!sourceOnly){
    const ready=dir=>dependencyReport(root,dir).every(d=>d.available);
    need('Locked compiler and SDK dependencies',ready('assets/toolchain'));
    steps.push('Build or reuse WASM and check configured policies');
    if(!a['--compile-only']){
      need('Pinned guard sources for local build',['guard_checker','provenance.json'].every(f=>exists(path.join(root,'build/guard',f))));
      steps.push('Run guard');
    }
    if(a['--repair'])steps.push('On recognized compiler errors retry once on a copy with Guard. '+(a['--offline']?'Use cached headers only.':'May fetch verified legacy macro.h.'));
    steps.push('Run applicable project and generated mock tests');
    if(ledger){
      need('Locked ledger client dependencies',ready('assets/examples/deploy'));
      const file=a['--xahaud']?path.resolve(a['--xahaud']):path.join(root,'build/standalone',pin.version,'xahaud');
      need('Linux xahaud '+pin.version+' (~'+Math.round(pin.bytes/1e6)+' MB)',exists(file),!a['--xahaud']);
      steps.push('Explore scenarios and check invariants','Verify node, install, sign and submit on disposable loopback ledger(s), check receipts and stop');
    }
    steps.push('Measure mock coverage and write evidence');
  }
  const warnings=previewHost(a,{root});
  return {result:blocked.length?'BLOCKED':'DRY_RUN',plan:{project,sources,steps,downloads,blocked,warnings,evidence},
    nextSteps:[blocked.length?'Provide missing local tools or allow setup.':warnings[0]??'Preview only. Remove --dry-run to execute.']};
}
