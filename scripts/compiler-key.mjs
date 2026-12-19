import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {digest,hashFile} from './handler-inputs.mjs';
import {dependencyReport} from './doctor-lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const tools=path.join(root,'assets/toolchain');
export function fingerprint(inline){
  if(!dependencyReport(root,'assets/toolchain').every(d=>d.available))
    throw new Error('Install the pinned compiler first. See references/multi-handler.md');
  const sdk=path.join(tools,'node_modules/@xahau/hooks-cli/dist/npm/src/init/c/contracts/include');
  const headers=fs.readdirSync(sdk).filter(x=>x.endsWith('.h')).sort();
  const files=['compile.mjs','../../scripts/compiler-key.mjs','package-lock.json','node_modules/hooks-compiler/dist/core.js',
    'node_modules/hooks-compiler/dist/hook-cleaner.wasm','../../scripts/handler-inputs.mjs',
    '../../scripts/build-handlers.mjs',...(inline?['inline-helpers.mjs']:[])];
  const runtime=path.join(tools,'node_modules/@live-codes/clang-wasm/assets');
  for(const item of fs.readdirSync(runtime,{recursive:true}).sort()){
    const file=path.join(runtime,item);
    if(fs.statSync(file).isFile())files.push(path.relative(tools,file));
  }
  files.push('node_modules/binaryen/index.js','node_modules/hooks-compiler/dist/index.node.js');
  const hashes=[...files.map(f=>hashFile(path.join(tools,f))),...headers.map(h=>[h,hashFile(path.join(sdk,h))])];
  return {sdk:new Set(headers),compiler:digest(JSON.stringify([process.version,process.platform,process.arch,inline,hashes]))};
}
