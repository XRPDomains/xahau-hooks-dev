import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {args,main,print,required,jsonFile,writeJSON} from './lib.mjs';
import {lintSource} from './source-lint.mjs';
import {diagnoseBuild} from './build-diagnostics.mjs';
import {guardResult} from './guard.mjs';
import {wslPath} from './wsl-path.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function scan(dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0).flatMap(e=>{
    if(e.name.startsWith('.')||['node_modules','build','dist','coverage'].includes(e.name))return [];
    const file=path.join(dir,e.name);
    if(e.isDirectory())return scan(file);
    return e.isFile() && e.name.endsWith('.c') ? [file] : [];
  });
}

main(async()=>{
  const a=args(process.argv.slice(2),['--source','--out','--manifest','--guard','--wsl'],['--all','--compile-only','--help','--legacy-payment']);
  if(a['--help'])return print({usage:'node scripts/build-hooks.mjs --source DIR (--all | --manifest ORDERED_LIST.json) --out NEW_DIR [--legacy-payment] [--guard CHECKER] [--wsl DISTRO] [--compile-only]'});
  if(!!a['--all']===!!a['--manifest'])throw new Error('Choose --all or --manifest');
  const base=fs.realpathSync(required(a['--source'],'--source'));
  const out=path.resolve(required(a['--out'],'--out'));
  const names=a['--all']?scan(base).map(f=>path.relative(base,f)):jsonFile(a['--manifest']);
  if(!Array.isArray(names)||!names.length)throw new Error('Expected a nonempty list of C files');
  const entries=names.map(name=>{
    if(typeof name!=='string'||!name.endsWith('.c')||path.isAbsolute(name))throw new Error('Expected relative C entry');
    const file=fs.realpathSync(path.join(base,name));
    if(!file.startsWith(base+path.sep)||!fs.statSync(file).isFile())throw new Error('Entry outside source directory');
    return file;
  });
  if(new Set(entries).size!==entries.length)throw new Error('Duplicate entry');
  const only=a['--compile-only'],wsl=a['--wsl'];
  if(only&&(wsl||a['--guard']))throw new Error('Remove checker flags for --compile-only');
  if(!only && !!wsl!==(process.platform==='win32'))throw new Error('Specify --wsl DISTRO only on Windows');
  const checker=path.resolve(a['--guard']??path.join(root,'build/guard/guard_checker'));
  const checkerHash=only?null:hash(checker);
  if(!only&&!a['--guard']){
    const proof=jsonFile(path.join(path.dirname(checker),'provenance.json'));
    if(proof.sha256!==checkerHash||proof.revision!==jsonFile(path.join(root,'assets/toolchain/guard-sources.json')).revision||proof.wsl!==wsl)
      throw new Error('Checker mismatch. Run build-hook.mjs with --setup');
  }
  const {compileEntry}=await import('../assets/toolchain/compile.mjs');
  fs.mkdirSync(path.dirname(out),{recursive:true});fs.mkdirSync(out);
  const items=[];
  for(const file of entries){
    const id=String(items.length+1).padStart(4,'0'),dir=path.join(out,id);
    fs.mkdirSync(dir);
    const row={id,source:path.relative(base,file).split(path.sep).join('/'),build:'NOT_RUN',guard:'NOT_RUN'};
    items.push(row);
    try{
      const text=fs.readFileSync(file,'utf8');
      row.sourceSha256=hash(file);
      const findings=lintSource(text,file);
      row.findings=findings.length;
      writeJSON(path.join(dir,'lint.json'),findings);
      const artifact=await compileEntry(file,path.join(dir,'artifact'),a['--legacy-payment']);
      const wasm=path.join(dir,'artifact/hook.cleaned.wasm');
      if(artifact.sha256!==hash(wasm))throw new Error('Artifact digest mismatch');
      Object.assign(row,{build:'PASS',compatibility:artifact.compatibility,bytes:artifact.bytes,sha256:artifact.sha256,
        imports:WebAssembly.Module.imports(new WebAssembly.Module(fs.readFileSync(wasm))).map(i=>i.name)});
      if(!only){
        const result=spawnSync(wsl?'wsl':checker,wsl?['-d',wsl,'--',wslPath(checker),wslPath(wasm)]:[wasm],
          {encoding:'utf8',timeout:30000,shell:false,windowsHide:true});
        const proof=guardResult(result,checker);
        writeJSON(path.join(dir,'guard.json'),proof);
        row.guard=proof.result;
        row.instructionCounts=[...proof.log.matchAll(/execution count:\s*(\d+)/gi)].map(m=>Number(m[1]));
        if(row.guard!=='PASS'){
          row.diagnostics=diagnoseBuild(proof.log,'guard');
          process.exitCode=1;
        }
      }
    }catch(error){
      if(row.build!=='PASS')row.build='FAIL';else row.guard='FAIL';
      row.error=error.message.slice(0,600);
      const log=path.join(dir,'artifact/compiler.log');
      if(fs.existsSync(log))row.diagnostics=diagnoseBuild(fs.readFileSync(log,'utf8'),'compile');
      process.exitCode=1;
    }
    writeJSON(path.join(dir,'evidence.json'),row);
    process.stderr.write(id+' '+row.source+' '+row.build+' '+row.guard+'\n');
  }
  const summary={total:items.length,compiled:items.filter(r=>r.build==='PASS').length,
    guarded:items.filter(r=>r.guard==='PASS').length,review:items.filter(r=>r.findings).length,
    checkerHash,structure:'NOT_CONFIGURED',deployment:'NOT_RUN'};
  writeJSON(path.join(out,'batch.json'),{...summary,items});
  print({...summary,out});
});
