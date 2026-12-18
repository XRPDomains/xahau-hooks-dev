import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {discover} from '../scripts/sequence.mjs';

const suite={initial:{a:{},b:{}},cases:[{name:'consume'},{name:'produce'}]};
const options={depth:2,budget:12};
function model(mode){
  return async (_,c,state)=>{
    const first=c.name==='produce',handler=first||mode==='same'?'one':'two';
    const accesses=[],next=structuredClone(state);
    const act=(kind,id='a:key')=>accesses.push({id,handler,kind});
    if(first){
      act('write');
      if(mode!=='revert')next.a.key='01';
    }else{
      if(mode==='overwrite')act('write');
      act('read',mode==='isolated'?'b:key':'a:key');
      if(state.a.key&&mode!=='unused'){act('write','a:out');next.a.out='02';}
    }
    return {runs:[[handler,first&&mode==='revert'?'rollback':'accept','0']],next,accesses};
  };
}
test('reorders consumers after producers and compares against the same prefix',async()=>{
  const plan=await discover(suite,options,model());
  assert.deepEqual(plan.steps,['produce','consume']);
  assert.deepEqual(plan.edges[0].withoutPrevious.changes,{});
  assert.deepEqual(plan.edges[0].withPrevious.changes,{'a:out':'02'});
});
for(const mode of ['same','isolated','overwrite','revert','unused']){
  test('excludes false dependencies from '+mode,async()=>{
    const plan=await discover(suite,options,model(mode));
    assert.equal(plan.result,'NO_SEQUENCE_FOUND');
  });
}
test('bounds search without inventing a sequence',async()=>{
  const plan=await discover(suite,{depth:4,budget:1},model());
  assert.ok(plan.exhausted);
  assert.equal(plan.probes,1);
  assert.deepEqual(plan.steps,[]);
});

const root=fileURLToPath(new URL('../',import.meta.url));
test('workflow builds three real handlers and replays two missing-step controls',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'order flow '));
    t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
    function run(script,...args){
      const r=spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...args],{cwd,encoding:'utf8',timeout:300000});
      assert.equal(r.status,0,r.stderr||String(r.error));
      return JSON.parse(r.stdout);
    }
    run('init-project','--template','workflow','--name','orders','--out','orders');
    const report=run('generate-chain','--project','orders','--out','trial','--sequence');
    assert.equal(report.controls,2);
    const read=f=>JSON.parse(fs.readFileSync(path.join(cwd,'trial',f+'.json')));
    assert.deepEqual(read('chain').cases.map(c=>c.params.action),['04','05','06']);
    assert.deepEqual(read('sequence').edges.map(e=>e.reads[0].writer),['request','approve']);
    for(const i of [1,2]){
      const check=read('control-'+i+'-verification');
      assert.equal(check.result,'PASS');
      assert.equal(check.results.at(-1).runs.at(-1)[1],'rollback');
      assert.deepEqual(check.results.at(-1).changes,{});
    }
  });
