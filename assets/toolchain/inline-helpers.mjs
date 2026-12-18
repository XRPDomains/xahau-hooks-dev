import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';

// Opt-in compatibility with the XahauName helper-inlining step, in a private copy.
export async function inlineCompiler(){
  const own=path.dirname(fileURLToPath(import.meta.url));
  const dist=path.join(own,'node_modules/hooks-compiler/dist');
  const original=fs.readFileSync(path.join(dist,'core.js'),'utf8');
  const needle='        m.optimize();';
  if(crypto.createHash('sha256').update(original).digest('hex')!=='0b8f60ea09ad3bd54d22b2fe40efb8bfb0ce506537232827e5145b0d037bc87b' ||
     original.split(needle).length!==2)throw new Error('Helper inlining requires the reviewed hooks-compiler 0.2.0 implementation');
  const tmp=fs.mkdtempSync(path.join(own,'.inline-'));
  const close=()=>fs.rmSync(tmp,{recursive:true,force:true});
  try{
    for(const name of ['index.node.js','wasi.js','hook-cleaner.wasm','dynamic-import.js'])
      fs.copyFileSync(path.join(dist,name),path.join(tmp,name));
    fs.writeFileSync(path.join(tmp,'core.js'),original.replace(needle,[
      'binaryen.setAlwaysInlineMaxSize(1000000);',
      'binaryen.setOneCallerInlineMaxSize(1000000);',
      'binaryen.setAllowInliningFunctionsWithLoops(true);',
      'm.optimize();',
      'm.runPasses(["inlining-optimizing","remove-unused-module-elements"]);',
      'if(!m.validate()) throw new Error("Invalid inlined module");'
    ].join('\n')));
    const {compile}=await import(pathToFileURL(path.join(tmp,'index.node.js')).href);
    return {compile,close};
  }catch(error){close();throw error;}
}
