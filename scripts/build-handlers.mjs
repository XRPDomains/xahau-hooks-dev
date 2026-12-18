import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {args,main,required,print,jsonFile,writeJSON} from './lib.mjs';
import {digest,hashFile,handlerNames,handlerInputs} from './handler-inputs.mjs';
import {dependencyReport} from './doctor-lib.mjs';
import {lintSource} from './source-lint.mjs';
import {diagnoseBuild} from './build-diagnostics.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const tools=path.join(root,'assets/toolchain');
function fingerprint(inline){
  if(!dependencyReport(root,'assets/toolchain').every(d=>d.available))
    throw new Error('Install the pinned compiler first. See references/multi-handler.md');
  const sdk=path.join(tools,'node_modules/@xahau/hooks-cli/dist/npm/src/init/c/contracts/include');
  const headers=fs.readdirSync(sdk).filter(x=>x.endsWith('.h')).sort();
  const files=['compile.mjs','package-lock.json','node_modules/hooks-compiler/dist/core.js',
    'node_modules/hooks-compiler/dist/hook-cleaner.wasm','../../scripts/handler-inputs.mjs',
    '../../scripts/build-handlers.mjs',...(inline?['inline-helpers.mjs']:[])];
  const runtime=path.join(tools,'node_modules/@live-codes/clang-wasm/assets');
  for(const item of fs.readdirSync(runtime,{recursive:true}).sort()){
    const file=path.join(runtime,item);
    if(fs.statSync(file).isFile())files.push(path.relative(tools,file));
  }
  files.push('node_modules/binaryen/index.js','node_modules/hooks-compiler/dist/index.node.js');
  const hashes=[...files.map(f=>hashFile(path.join(tools,f))),...headers.map(h=>[h,hashFile(path.join(sdk,h))])];
  return {sdk:new Set(headers),compiler:digest(JSON.stringify([process.version,inline,hashes]))};
}
function previous(file){
  if(!file)return new Map();
  const batch=jsonFile(file);
  if(batch.format!=='handlers-v1')throw new Error('Expected a handlers-v1 report');
  handlerNames(batch.items.map(r=>r.name));
  return new Map(batch.items.map(r=>[r.name,{...r,dir:path.join(path.dirname(file),r.name,'artifact')}]));
}
function reuseReason(old,inputs,compiler){
  if(!old)return 'NEW';
  if(old.build!=='PASS')return 'PRIOR_BUILD_FAILED';
  if(old.compiler!==compiler)return 'COMPILER_CHANGED';
  const changed=[...new Set([...Object.keys(old.inputs),...Object.keys(inputs)])].filter(k=>old.inputs[k]!==inputs[k]);
  if(changed.length)return 'INPUT_CHANGED '+changed.join(', ');
  try{
    if(hashFile(path.join(old.dir,'hook.cleaned.wasm'))!==old.sha256||
       jsonFile(path.join(old.dir,'build.json')).sha256!==old.sha256)return 'ARTIFACT_CHANGED';
  }catch{return 'ARTIFACT_MISSING';}
  return 'UNCHANGED';
}
function inspect(wasm,dir,kind,flags){
  const out=path.join(dir,kind+'.json');
  const proc=spawnSync(process.execPath,[path.join(root,'scripts/inspect-artifact.mjs'),'--wasm',wasm,'--out',out,...flags],
    {encoding:'utf8',timeout:45000,windowsHide:true,shell:false});
  if(proc.error||!fs.existsSync(out))throw new Error(proc.error?.message||proc.stderr||kind+' failed');
  const report=jsonFile(out);
  if(report.sha256!==hashFile(wasm))throw new Error('Inspection digest mismatch');
  return report;
}
main(async()=>{
  const a=args(process.argv.slice(2),['--source','--manifest','--policies','--out','--previous','--wsl','--guard'],
    ['--plan','--compile-only','--inline-helpers','--help']);
  if(a['--help'])return print({usage:'node scripts/build-handlers.mjs --source hook/src --manifest hook/config/handlers.json --policies DIR --out NEW_DIR [--previous FILE] [--inline-helpers] [--plan | --compile-only | --wsl Ubuntu] [--guard FILE]'});
  const base=fs.realpathSync(required(a['--source'],'--source'));
  const names=handlerNames(jsonFile(required(a['--manifest'],'--manifest')));
  const policies=path.resolve(required(a['--policies'],'--policies'));
  const out=path.resolve(required(a['--out'],'--out'));
  const old=previous(a['--previous']);
  const plan=!!a['--plan'],only=!!a['--compile-only'],inline=!!a['--inline-helpers'],wsl=a['--wsl'];
  if(only&&(plan||wsl||a['--guard']))throw new Error('Use --compile-only without plan or guard flags');
  const {sdk,compiler}=fingerprint(inline);
  const checker=path.resolve(a['--guard']??path.join(root,'build/guard/guard_checker'));
  if(!only&&!plan){
    if(!!wsl!==(process.platform==='win32'))throw new Error('Use --wsl DISTRO with Windows Node only');
    if(!a['--guard']){
      const proof=jsonFile(path.join(path.dirname(checker),'provenance.json'));
      if(proof.sha256!==hashFile(checker)||proof.wsl!==wsl||proof.revision!==jsonFile(path.join(tools,'guard-sources.json')).revision)
        throw new Error('Checker differs from the pinned toolchain');
    }
  }
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.mkdirSync(out);
  const items=[];
  for(const name of names){
    const dir=path.join(out,name),policy=path.join(policies,name+'.json'),prior=old.get(name);
    const row={name,compiler,action:'STOPPED',build:'NOT_RUN',structure:'NOT_RUN',guard:'NOT_RUN',errors:[]};
    items.push(row);
    fs.mkdirSync(dir);
    const artifact=path.join(dir,'artifact'),wasm=path.join(artifact,'hook.cleaned.wasm');
    let stage='inputs';
    try{
      const {files,inputs}=handlerInputs(base,name,sdk);
      row.inputs=inputs;
      row.reason=reuseReason(prior,inputs,compiler);
      const reuse=row.reason==='UNCHANGED';
      row.action=reuse?'REUSE':'COMPILE';
      try{
        row.policySha256=hashFile(policy);
        row.policyChanged=prior?.policySha256!==row.policySha256;
      }catch{row.errors.push('Missing policy: '+policy);}
      if(!plan){
        const src=path.join(dir,'src');
        fs.mkdirSync(src);
        const lint=[];
        for(const [file,data] of files){
          fs.writeFileSync(path.join(src,file),data,{flag:'wx'});
          lint.push(...lintSource(data.toString('utf8'),file==='handler.c'?'handlers/'+name+'.c':file));
        }
        row.findings=lint.length;
        writeJSON(path.join(dir,'lint.json'),lint);
        stage='build';
        if(reuse){
          fs.mkdirSync(artifact);
          for(const file of ['build.json','hook.cleaned.wasm'])
            fs.copyFileSync(path.join(prior.dir,file),path.join(artifact,file));
          fs.writeFileSync(wasm+'.hex',fs.readFileSync(wasm).toString('hex').toUpperCase()+'\n');
          row.sha256=prior.sha256;
        }else{
          // Each compiler gets a fresh virtual filesystem, including after a failed build.
          const result=spawnSync(process.execPath,[path.join(tools,'compile.mjs'),'--source',path.join(src,'handler.c'),
            '--out',artifact,...(inline?['--inline-helpers']:[])],{encoding:'utf8',windowsHide:true,timeout:180000,shell:false});
          if(result.error||result.status!==0)throw new Error(result.error?.message||result.stderr||'Compilation failed');
          row.sha256=jsonFile(path.join(artifact,'build.json')).sha256;
        }
        if(hashFile(wasm)!==row.sha256)throw new Error('Final artifact changed');
        row.bytes=fs.statSync(wasm).size;
        row.build='PASS';
        try{
          const result=inspect(wasm,dir,'policy',['--policy',policy]);
          if(row.policySha256!==hashFile(policy))throw new Error('Policy changed during inspection');
          row.structure=result.structure;
          row.errors.push(...(result.failures??[]));
        }catch(e){row.structure='FAIL';row.errors.push(e.message);}
        if(!only){
          stage='guard';
          const result=inspect(wasm,dir,'guard',['--guard',checker,...(wsl?['--wsl',wsl]:[])]);
          row.guard=result.guard.result;
          row.instructionCounts=[...result.guard.log.matchAll(/execution count:\s*(\d+)/gi)].map(m=>Number(m[1]));
          if(row.guard!=='PASS'){
            row.diagnostics=diagnoseBuild(result.guard.log,'guard');
            row.errors.push('Guard failed. See guard.json');
          }
        }
        stage='verify';
        if(hashFile(wasm)!==row.sha256)throw new Error('Artifact changed during inspection');
      }
    }catch(e){
      if(stage==='guard')row.guard='FAIL';
      if(stage==='build')row.build='FAIL';
      row.errors.push(stage+': '+e.message.slice(0,400));
      const log=path.join(artifact,'compiler.log');
      if(fs.existsSync(log))row.diagnostics=diagnoseBuild(fs.readFileSync(log,'utf8'),'compile');
    }
    if(row.errors.length)process.exitCode=1;
    writeJSON(path.join(dir,'evidence.json'),row);
    process.stderr.write([name,row.action,row.reason,row.structure,row.guard,...row.errors].join(' ')+'\n');
  }
  const failed=items.filter(r=>r.errors.length).map(r=>({name:r.name,errors:r.errors}));
  const summary={format:'handlers-v1',inline,mode:plan?'PLAN':only?'COMPILE_ONLY':'BUILD',
    result:failed.length?'FAILED':plan?'PLANNED':only?'COMPILED_ONLY':'CHECKED',
    compile:items.filter(r=>r.action==='COMPILE').map(r=>r.name),
    reuse:items.filter(r=>r.action==='REUSE').map(r=>r.name),
    review:items.filter(r=>r.findings).map(r=>({name:r.name,findings:r.findings})),
    removed:[...old.keys()].filter(n=>!names.includes(n)),failed,deployment:'NOT_RUN'};
  writeJSON(path.join(out,'handlers.json'),{...summary,items});
  print({...summary,out});
});
