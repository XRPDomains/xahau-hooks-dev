import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {prepare} from '../scripts/prerequisites.mjs';

const options={target:'issue',depth:3,budget:64};
const suite={initial:{a:{},b:{}},cases:['issue','reserve','approve'].map(name=>({name}))};
function simulate(mode){
  return async (_,c,state)=>{
    const handler=c.name,accesses=[],next=structuredClone(state);
    let ok=true;
    if(handler==='issue'){
      for(const key of ['reserve','approve']){
        const missing=!state.a[key];
        accesses.push({handler,kind:'read',id:'a:'+key,missing});
        if(missing&&mode!=='optional'){ok=false;break;}
      }
    }else{
      const ns=mode==='split'&&handler==='approve'?'b':'a';
      accesses.push({handler,kind:'write',id:ns+':'+handler});
      if(mode==='reject'&&handler==='approve')ok=false;
      else next[ns][handler]='01';
    }
    return {runs:[[handler,ok?'accept':'rollback','0']],accesses,next};
  };
}
test('two independent setup writes satisfy one consumer in a different manifest position',async()=>{
  const plan=await prepare(suite,options,simulate());
  assert.deepEqual(plan.steps,['reserve','approve','issue']);
  assert.deepEqual(plan.edges.map(e=>[e.from,e.to]),[[1,3],[2,3]]);
  assert.equal(plan.missingReads.length,2);
  assert.equal(plan.controls.length,2);
  assert.deepEqual(suite.initial,{a:{},b:{}});
});
for(const mode of ['split','reject','optional']){
  test('does not manufacture prerequisites for '+mode,async()=>{
    const p=await prepare(suite,options,simulate(mode));
    assert.equal(p.result,'NO_SETUP_FOUND');
    assert.deepEqual(p.indices,[]);
  });
}
test('budget, depth and target are enforced',async()=>{
  for(const change of [{budget:1},{depth:2},{target:'approve'}]){
    const p=await prepare(suite,{...options,...change},simulate());
    assert.equal(p.result,'NO_SETUP_FOUND');
    if(change.budget)assert.ok(p.exhausted);
  }
});
const root=fileURLToPath(new URL('../',import.meta.url));
test('pickup builds its own data, checks both omissions and changes only the final sender',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'pickup tests '));
    t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
    function run(script,...args){
      const r=spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...args],{cwd,encoding:'utf8',timeout:300000});
      assert.equal(r.status,0,r.stderr||String(r.error));
      return JSON.parse(r.stdout);
    }
    run('init-project','--template','pickup','--name','orders','--out','orders');
    const report=run('generate-chain','--project','orders','--out','trial','--prepare','--target','collect');
    const read=name=>JSON.parse(fs.readFileSync(path.join(cwd,'trial',name+'.json')));
    assert.equal(report.controls,2);
    assert.deepEqual(report.roles.routes,['self','self','incoming']);
    assert.equal(read('setup').cases[1].params.recipient,report.roles.peer);
    assert.deepEqual(read('prepared-state').initialState,read('goal').initialState);
    assert.deepEqual(read('alternate-peer').initialState,read('goal').initialState);
    assert.deepEqual(read('goal').cases[0].params,read('alternate-peer').cases[0].params);
    for(const [name,code] of [['without-step-1',3004],['without-step-2',3005],['alternate-peer',3007]]){
      const last=read(name+'-verification').results.at(-1);
      assert.deepEqual(last.runs.at(-1),['collect','rollback',code.toString(16)]);
      assert.deepEqual(last.changes,{});
    }
    assert.equal(read('goal-verification').result,'PASS');
    assert.equal(report.phases.callbacks.status,'NOT_RUN');
  });
