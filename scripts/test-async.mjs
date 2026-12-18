import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {args,main,print,required,jsonFile,writeJSON,hex} from './lib.mjs';
import {parseSeeds} from './chain-inputs.mjs';
import {handlerNames,digest} from './handler-inputs.mjs';
import {compareReceipts} from './async-receipts.mjs';
import {timeline} from './async-timeline.mjs';

function generate(a){
  const id=n=>n.toString(16).padStart(64,'0');
  const params=s=>Object.fromEntries(parseSeeds(s));
  const hookParameters=[...parseSeeds(a['--hook-params'])].map(([key,value])=>({name:Buffer.from(key).toString('hex'),value}));
  const preparedHex=hex(a['--prepared']??'120000').toString('hex');
  const parent=(retry=false)=>({kind:'parent',id:id(retry?3:1),ledger:retry?104:100,transaction:{
    name:retry?'retry':'start',...(retry||!a['--payment']?{type:'Invoke',route:'self'}:
      {type:'Payment',route:'incoming',amount:a['--payment']}),
    params:params(a[retry?'--retry-params':'--params']),
    fixture:{hookParameters,preparedHex,emittedId:id(retry?4:2)}
  }});
  const settle=result=>({kind:'settle',id:id(2),ledger:102,result});
  let hooks,emitter=a['--wasm'];
  if(a['--build']){
    const names=handlerNames(jsonFile(path.join(a['--build'],'handlers.json')).items.map(m=>m.name));
    const name=required(a['--emitter'],'--emitter');
    assert.ok(names.includes(name),'Unknown emitter');
    emitter=path.join(a['--build'],name,'artifact/hook.cleaned.wasm');
    hooks=a['--routing']?jsonFile(a['--routing']).hooks:
      names.map(name=>({name,namespace:'71'.repeat(32),types:['Invoke','Payment']}));
    assert.ok(Array.isArray(hooks),'Missing routing hooks');
  }else assert.ok(!a['--routing']&&!a['--emitter'],'Use --build for named emitters');
  const callback=WebAssembly.Module.exports(new WebAssembly.Module(fs.readFileSync(emitter))).some(e=>e.name==='cbak');
  const scenarios=[];
  const add=(name,...events)=>{
    if(hooks)for(const e of events)if(e.kind==='parent'){
      e.fixtures={[a['--emitter']]:e.transaction.fixture};
      delete e.transaction.fixture;
    }
    scenarios.push({name,...(hooks?{hooks}:{}),events});
  };
  add('success',parent(),settle('00'));
  add('failed child',parent(),settle('8f'));
  add('expiry',parent(),settle('expired'));
  if(callback){
    add('duplicate callback',parent(),settle('00'),{kind:'repeat',ledger:103,id:id(2)});
    add('callback write fault',parent(),{...settle('00'),faults:{state_set:{code:-4}}});
  }
  if(a['--retry-params']){
    const events=[parent(),settle('8f'),parent(true)];
    if(callback)events.push({kind:'repeat',ledger:105,id:id(2)});
    events.push({kind:'settle',ledger:106,id:id(4),result:'00'});
    add('retry',...events);
  }
  const failed=parent();
  failed.transaction.fixture.faults={emit:{code:-4}};
  add('emit fault',failed);
  return {version:1,scenarios};
}

main(async()=>{
  const a=args(process.argv.slice(2),['--wasm','--build','--record','--suite','--payment','--params','--hook-params','--retry-params','--prepared','--routing','--emitter','--receipts','--out'],['--generate','--help']);
  if(a['--help'])return print({usage:'node scripts/test-async.mjs (--wasm FILE | --build DIR) (--generate | --record INPUT | --suite SUITE) --out NEW_DIR [--payment DROPS] [--params key=hex] [--hook-params key=hex] [--retry-params key=hex] [--prepared HEX] [--emitter NAME --routing FILE] [--receipts FILE]'});
  assert.equal([a['--wasm'],a['--build']].filter(Boolean).length,1,'Choose --wasm or --build');
  assert.equal([a['--generate'],a['--record'],a['--suite']].filter(Boolean).length,1,'Choose one mode');
  if(!a['--generate'])for(const flag of ['--routing','--emitter','--params','--hook-params','--retry-params','--prepared','--payment'])
    assert.ok(!a[flag],'Generator option outside --generate');
  const replay=!!a['--suite'];
  const input=a['--generate']?generate(a):jsonFile(a['--suite']??a['--record']);
  assert.equal(input.version,1);
  assert.ok(Array.isArray(input.scenarios)&&input.scenarios.length&&input.scenarios.length<=64);
  assert.equal(new Set(input.scenarios.map(s=>s.name)).size,input.scenarios.length,'Duplicate scenario name');
  assert.deepEqual(Object.keys(input).sort(),replay?['expected','scenarios','version']:['scenarios','version']);
  const out=path.resolve(required(a['--out'],'--out'));
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.mkdirSync(out);
  const save=(name,data)=>writeJSON(path.join(out,name+'.json'),data);
  const report={scope:'OFFLINE_MOCK',nativeSettlement:'NOT_RUN',deployment:'NOT_RUN',scenarios:[]};
  const run=scenario=>timeline(scenario,{wasm:a['--wasm'],build:a['--build']});
  if(a['--generate']&&a['--build']&&!a['--routing'])
    report.warning='Assumed shared namespace and Invoke plus Payment for all modules. Confirm routing.';
  const expected=[];
  const receipts=a['--receipts']?jsonFile(a['--receipts']):undefined;
  if(receipts)assert.equal(input.scenarios.length,1,'Compare one timeline at a time');
  try{
    if(replay)assert.equal(input.expected.length,input.scenarios.length);
    for(const [i,scenario] of input.scenarios.entries()){
      const result=await run(scenario);
      save('trace-'+(i+1),result);
      assert.equal(result.pending.length,0,'Unsettled children in '+result.name);
      if(receipts)report.receipts=compareReceipts(scenario,result,receipts);
      const snapshot=({trace,state,account,peer})=>({trace,state,account,peer});
      const baseline=replay?input.expected[i]:snapshot(result);
      assert.deepEqual(snapshot(replay?result:await run(scenario)),baseline,'Trace or state mismatch in '+result.name);
      expected.push(baseline);
      report.scenarios.push({name:result.name,events:result.trace.length,children:result.trace.filter(t=>t.kind==='settle').length,
        callbacks:result.trace.filter(t=>t.callback==='MOCK').length,
        unexercisedCallbackFaults:result.trace.flatMap((t,j)=>Object.keys(scenario.events[j].faults??{})
          .filter(api=>!t.faultsReached.includes(api)))});
    }
    if(!replay)save('suite',{...input,expected});
    report.result=replay?'PASS':'OBSERVED_BASELINE';
    report.businessRules='REVIEW_REQUIRED';
    report.inputSha256=digest(JSON.stringify(input.scenarios));
    save('report',report);
    print(report);
  }catch(error){
    save('report',{...report,result:'FAIL',error:error.message});
    throw error;
  }
});
