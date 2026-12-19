import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {paymentHeader,needsPaymentHeader} from '../../scripts/payment-header.mjs';
import {compile,VERSIONS} from 'hooks-compiler';
import {args,required,main,print} from '../../scripts/lib.mjs';
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main(async()=>{
  const a=args(process.argv.slice(2),['--source','--out'],['--help','--legacy-payment','--inline-helpers']);
  if(a['--help'])return print({usage:'node assets/toolchain/compile.mjs --source project/hook/src/hook.c --out /new/output-directory [--legacy-payment] [--inline-helpers]',
    note:'Optional npm toolchain; npm ci required in assets/toolchain. Output directory must not exist. Optional helper inlining uses a temporary compiler copy. No guard checker is run.'});
  const source=path.resolve(required(a['--source'],'--source')),out=path.resolve(required(a['--out'],'--out'));
  const custom=a['--inline-helpers']?await (await import('./inline-helpers.mjs')).inlineCompiler():null;
  try{print(await compileEntry(source,out,a['--legacy-payment'],custom?.compile,process.env.XAHAU_PIPELINE_CACHE,!!custom));}
  finally{custom?.close();}
});
export async function compileEntry(source,out,legacy=false,compiler=compile,slot,inline=false){
  if(fs.existsSync(out))throw new Error('Output directory exists; choose a fresh directory to avoid stale artifacts');
  const own=path.dirname(fileURLToPath(import.meta.url));
  const headers=path.join(own,'node_modules/@xahau/hooks-cli/dist/npm/src/init/c/contracts/include');
  const files={};
  for(const name of fs.readdirSync(headers))if(name.endsWith('.h'))files[name]=fs.readFileSync(path.join(headers,name),'utf8');
  for(const name of fs.readdirSync(path.dirname(source)))if(name.endsWith('.h'))files[name]=fs.readFileSync(path.join(path.dirname(source),name),'utf8');
  const entry=path.basename(source);files[entry]=fs.readFileSync(source,'utf8');
  let compatibility;
  if(legacy && needsPaymentHeader(files[entry])){
    if(fs.existsSync(path.join(path.dirname(source),'macro.h')))throw new Error('Refusing to override project macro.h');
    const {text,...identity}=await paymentHeader();
    files['macro.h']=text;
    compatibility=identity;
  }
  const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
  const inputs=Object.fromEntries(Object.entries(files).sort().map(([name,data])=>[name,sha(data)]));
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.mkdirSync(out); // Keep leaf creation exclusive, including concurrent builds.
  fs.writeFileSync(path.join(out,'build.json'),JSON.stringify({result:'NOT_BUILT',inputs},null,2)+'\n');
  try{
    let cache;
    if(slot&&!legacy){
      const {compilerCache}=await import('../../scripts/compiler-cache.mjs');
      const {fingerprint}=await import('../../scripts/compiler-key.mjs');
      const tool=process.env.XAHAU_BATCH_KEY||fingerprint(inline).compiler;
      cache=compilerCache(path.join(own,'../../build/compile-cache'),slot,{tool,entry,inputs,inline});
    }
    const result=cache?.read()??await compiler({files,entry,opt:'-O2'});
    if(!WebAssembly.validate(result.wasm))throw new Error('Cleaned artifact is invalid WASM');
    if(cache&&cache.status!=='HIT')cache.save(result);
    const {wasm,...metadata}=result;
    const report={...metadata,cache:cache?.status,compatibility,result:'COMPILED_NOT_GUARD_VALIDATED',bytes:wasm.length,sha256:sha(wasm),versions:VERSIONS,inputs,
      lockSha256:sha(fs.readFileSync(path.join(own,'package-lock.json'))),guard:'NOT_RUN',nodeValidation:'NOT_RUN'};
    fs.writeFileSync(path.join(out,'hook.cleaned.wasm'),wasm);
    fs.writeFileSync(path.join(out,'hook.cleaned.wasm.hex'),Buffer.from(wasm).toString('hex').toUpperCase()+'\n');
    fs.writeFileSync(path.join(out,'compiler.log'),result.logs.join('\n')+'\n');
    fs.writeFileSync(path.join(out,'build.json'),JSON.stringify(report,null,2)+'\n');
    return {output:out,compatibility,bytes:wasm.length,sha256:report.sha256,result:report.result};
  }catch(error){fs.writeFileSync(path.join(out,'compiler.log'),String(error.stack ?? error)+'\n');throw error;}
}
