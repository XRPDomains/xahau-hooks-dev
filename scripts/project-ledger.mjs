import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {parseSeeds} from './chain-inputs.mjs';
import {jsonFile,writeJSON} from './lib.mjs';
import {dependencyReport,npmCommand} from './doctor-lib.mjs';
import {loadSuite,mockSuite,delta} from './multi-hook.mjs';
import {nodeBinary,withStandalone} from './standalone.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const deploy='assets/examples/deploy';

export function singleSuite(generated,name){
  const namespace='71'.repeat(32);
  let previous={};
  const hookParameters=generated.cases[0].fixture.hookParameters;
  const cases=generated.cases.map(({name:label,fixture:f,expect})=>{
    assert.deepEqual(f.hookParameters,hookParameters,'Changing installation parameters requires a separate run');
    const type=f.type===0?'Payment':'Invoke';
    const route=!f.fields[524291]?'self':f.fields[524289]===f.hookAccount?'outgoing':'incoming';
    const params=Object.fromEntries(f.parameters.map(p=>[Buffer.from(p.name,'hex').toString('utf8'),p.value]));
    const diff=delta({[namespace]:previous},{[namespace]:expect.state});
    const changes=Object.entries(diff).map(([id,value])=>[name,id.split(':')[1],value]);
    previous=expect.state;
    const amount=type==='Payment'?{amount:(BigInt('0x'+f.fields[393217])-0x4000000000000000n).toString()}:{};
    return {name:label,type,route,params,...amount,expect:{runs:[[name,expect.outcome,expect.code]],changes}};
  });
  return {version:1,hooks:[{name,namespace,...(hookParameters.length?{hookParameters}:{}),types:[...new Set(cases.map(c=>c.type))]}],cases};
}

export async function projectLedger({project,out,build,modules,flags,wsl,invoke,status,afterShutdown=false}){
  const folder=path.join(out,'ledger');
  fs.mkdirSync(folder);
  const file=name=>path.join(folder,name);
  const suiteFile=file('suite.json'),receipts=file('receipts.json');
  const existing=path.join(project,'tests/chain.json');
  const explicit=path.join(project,'tests/ledger.json');
  let suite,plan;
  const emitters=modules.filter(m=>m.emits);
  const networkFile=path.join(out,'network.json');
  const multiAccount=fs.existsSync(networkFile);
  if(multiAccount){
    const origin=jsonFile(networkFile).origin;
    status.source=origin==='PROPERTY'?'property-network/network.json':origin==='DISCOVERED'?'network.candidate.json':'tests/network.json';
    fs.copyFileSync(networkFile,file('network.json'));
  }else if(emitters.length){
    assert.ok(!fs.existsSync(explicit),'Explicit synchronous ledger cases cannot settle emissions');
    assert.ok(emitters.length===1&&fs.existsSync(path.join(out,'async/suite.json')),
      'Native emission requires the generated single-emitter timeline. Custom timelines remain offline.');
    status.source='async/suite.json';
    const input=jsonFile(path.join(out,status.source));
    const scenario=input.scenarios[0],trace=input.expected[0].trace;
    const emitter=emitters[0].name;
    const first=scenario.events[0],{fixture,...transaction}=first.transaction;
    const params=(first.fixtures?.[emitter]??fixture).hookParameters;
    const explicitParams=parseSeeds(flags['--hook-params']);
    const bindPeer=params.filter(p=>!explicitParams.has(Buffer.from(p.name,'hex').toString('utf8'))).map(p=>p.name);
    plan={scenario,emitter,bindPeer};
    writeJSON(file('event.json'),plan);
    const hooks=scenario.hooks??[{name:emitter,types:['Invoke','Payment'],namespace:'71'.repeat(32)}];
    const changes=Object.entries(trace[0].changes).map(([id,value])=>{
      const [ns,key]=id.split(':');
      return [hooks.find(h=>h.namespace.toLowerCase()===ns).name,key,value];
    });
    suite={version:1,hooks,cases:[{...transaction,expect:{runs:trace[0].runs,changes}}]};
    assert.equal(trace[0].emissions.length,1);
    assert.equal(trace[1].result,'00');
  }else if(fs.existsSync(explicit)){
    status.source='tests/ledger.json';
    suite=jsonFile(explicit);
  }else if(modules.length===1){
    status.source='generated.json';
    suite=singleSuite(jsonFile(path.join(out,status.source)),modules[0].name);
  }else{
    status.source=fs.existsSync(existing)?'tests/chain.json':'generation/chain.json';
    suite=jsonFile(fs.existsSync(existing)?existing:path.join(out,status.source));
  }
  if(!multiAccount){
    for(const name of ['invariant-suite.json','property-suite.json'])
      if(!plan&&fs.existsSync(path.join(out,name)))suite=jsonFile(path.join(out,name));
    writeJSON(suiteFile,suite);
    const checked=loadSuite(suiteFile,build,{native:true,allowSingle:true});
    assert.deepEqual(checked.modules.map(m=>m.name),modules.map(m=>m.name),'Ledger suite differs from project handlers');
    assert.ok(checked.cases.length<=100,'Use a native suite with 1..100 cases');
    assert.ok(checked.modules.every(m=>checked.cases.some(c=>c.expected.runs.some(r=>r[0]===m.name))),
      'Each installed handler needs a reachable case');
    if(!plan){
      const mock=await mockSuite(checked);
      writeJSON(file('mock.json'),mock);
      assert.equal(mock.result,'PASS','Native suite failed mock preflight');
    }
  }
  const ready=()=>dependencyReport(root,deploy).every(d=>d.available);
  if(!ready()){
    if(flags['--offline'])throw new Error('Missing ledger dependencies. Run once without --offline.');
    const npm=npmCommand();
    if(!npm)throw new Error('Install npm to prepare the ledger client');
    invoke(npm.command,[...npm.argv.slice(0,-1),'ci','--ignore-scripts','--no-audit','--no-fund','--prefix',path.join(root,deploy)],file('setup.log'));
    assert.ok(ready(),'Missing ledger client');
  }
  const binary=await nodeBinary(flags['--xahaud'],flags['--offline']);
  process.stderr.write('[ledger] starting disposable standalone node\n');
  try{
    await withStandalone(binary,wsl,status,key=>{
      invoke(process.execPath,[path.join(root,deploy,'probe-auto-forward-local.mjs'),'--node-key',key,
        ...(multiAccount?['--network',file('network.json')]:['--suite',suiteFile]),'--build',build,'--out',receipts,...(plan?['--event',file('event.json')]:[])],file('submit.log'));
    },afterShutdown);
  }finally{
    if(fs.existsSync(receipts)){
      const data=jsonFile(receipts);
      status.transactions=data.receipts.length;
      const install=data.receipts.find(r=>r.receipt?.TransactionType==='SetHook');
      if(install?.receipt?.TransactionType==='SetHook'&&install.receipt.validated&&install.receipt.meta.TransactionResult==='tesSUCCESS')
        status.installHash=install.hash;
    }
  }
  const evidence=file('comparison.json');
  if(multiAccount){
    const {reviewNetwork}=await import('../assets/examples/deploy/probe-network.mjs');
    const {result,replay}=await reviewNetwork(jsonFile(file('network.json')),build,jsonFile(receipts));
    writeJSON(evidence,{...result,replay});
    Object.assign(status,result);
    return;
  }
  if(plan){
    const data=jsonFile(receipts);
    assert.ok(data.result?.result==='PASS'&&data.result.finalStateMatches&&status.installHash);
    writeJSON(evidence,data.result);
    Object.assign(status,data.result,{transactions:data.receipts.length+1});
    return;
  }
  invoke(process.execPath,[path.join(root,'scripts/test-chain.mjs'),'--suite',suiteFile,'--build',build,
    '--replay',receipts,'--compare','--out',evidence],file('compare.log'));
  const review=jsonFile(evidence);
  assert.ok(review.result==='PASS'&&review.finalStateMatches&&status.installHash,'Incomplete standalone evidence');
  Object.assign(status,{account:review.account,cases:review.results.length,finalStateMatches:true,
    rollbacks:review.results.filter(r=>r.runs.at(-1)?.[1]==='rollback').length});
}
