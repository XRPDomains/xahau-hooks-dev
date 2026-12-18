import fs from 'node:fs';
import {createMockRuntime} from '../assets/toolchain/mock-runtime.mjs';
import {inspectC,parseSeeds,propose} from './chain-inputs.mjs';

export function analyzeModule(name,source,wasm){
  const text=fs.readFileSync(source,'utf8');
  const hints=inspectC(text,'handlers/'+name+'.c');
  const module=new WebAssembly.Module(fs.readFileSync(wasm));
  const imports=WebAssembly.Module.imports(module).map(i=>i.name);
  const installation=inspectC(text.replace(/\botxn_param\b/g,'other').replace(/\bhook_param\b/g,'otxn_param'),'installation');
  return {name,wasm,hints,installation,imports,emits:imports.includes('emit'),
    callback:WebAssembly.Module.exports(module).some(e=>e.name==='cbak')};
}

export function seedsFor(module,params,limit){
  const types=['Invoke','Payment'].filter(t=>module.hints.triggers.includes(t.toUpperCase()));
  if(!types.length)types.push('Invoke');
  return propose([{name:module.name,types}],[module.hints],parseSeeds(params),limit,true);
}

// Installation parameters are distinct from transaction parameters.
export function installationSeeds(module,provided){
  const seeds=parseSeeds(provided);
  for(const p of module.installation.parameters){
    if(!seeds.has(p.name)&&p.capacity===20&&seeds.size<16)seeds.set(p.name,'33'.repeat(20));
  }
  return [...seeds].map(([k,v])=>k+'='+v).join(',');
}

export async function singleCases(module,params,limit,installation){
  const account='11'.repeat(20),peer='22'.repeat(20);
  const encode=map=>[...map].map(([k,value])=>({name:Buffer.from(k).toString('hex'),value}));
  const hookParameters=encode(parseSeeds(installation||undefined));
  const {cases:inputs,warnings}=seedsFor(module,params,limit);
  const runner=await createMockRuntime(fs.readFileSync(module.wasm),{timeoutMs:3000});
  const cases=[];
  try{
    for(const [i,c] of inputs.entries()){
      const fields={524289:c.route==='incoming'?peer:account};
      if(c.route!=='self')fields[524291]=c.route==='incoming'?account:peer;
      if(c.type==='Payment')fields[393217]=(0x4000000000000000n+BigInt(c.amount)).toString(16);
      const fixture={type:c.type==='Payment'?0:99,hookAccount:account,fields,hookParameters,
        parameters:encode(Object.entries(c.params)),txId:(i+1).toString(16).padStart(64,'0'),ledgerIndex:100+i};
      const r=await runner.run(fixture);
      if(r.outcome==='trap'||r.emitted.length)throw new Error(c.name+' requires a custom fixture. '+(r.message??''));
      cases.push({name:c.name,fixture,expect:{outcome:r.outcome,code:r.code,state:r.state}});
    }
  }finally{await runner.close();}
  if(!cases.some(c=>c.expect.outcome==='accept'))warnings.push('All generated inputs rolled back. Review --params and fixtures.');
  return {cases,warnings};
}
