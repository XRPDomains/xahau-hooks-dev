import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {sequence,shrink,explore,randomStream} from '../scripts/property-tests.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const temp=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'property suite '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
};

test('seeded sequences repeat inputs, vary accounts and preserve the original fixtures',()=>{
  const suite={cases:[{type:'Invoke',route:'self',params:{tag:'ff00'}}]};
  const w={bytes:4,parameter:'size',maxLastByte:8};
  const cases=sequence(suite,w,0,64);
  assert.deepEqual(cases,sequence(suite,w,0,64));
  assert.notDeepEqual(cases,sequence(suite,w,1,64));
  assert.deepEqual(cases[0].params,cases[1].params);
  assert.ok(parseInt(cases[3].params.size.slice(-2),16)>8);
  assert.deepEqual(new Set(cases.map(c=>c.route)),new Set(['self','incoming','outgoing']));
  const other=sequence(suite,null,42,18);
  assert.equal(suite.cases[0].params.tag,'ff00');
  assert.ok(other.some(c=>c.params.tag!=='ff00'));
  assert.throws(()=>randomStream(-1));
});

test('shrinking keeps the required predecessor and respects the replay budget',async()=>{
  const chain=['a','setup','b','c','apply','d'].map(name=>({name,params:{value:'aabbccdd'}}));
  const same=async list=>list.some(c=>c.name==='setup')&&list.some(c=>c.name==='apply'&&c.params.value?.startsWith('aa'));
  const r=await shrink(chain,same);
  assert.deepEqual(r.inputs.map(c=>c.name),['setup','apply']);
  assert.equal(r.inputs[1].params.value,'aa000000');
  assert.equal(chain.length,6);
  assert.equal((await shrink(chain,same,2)).attempts,2);
});

test('payment exploration reverses sibling settlement without changing parent links',
  {skip:!process.env.XAHAU_NETWORK_REPLAY},async t=>{
    const dir=process.env.XAHAU_NETWORK_REPLAY,out=temp(t);
    fs.copyFileSync(path.join(dir,'ledger/network.json'),path.join(out,'network.json'));
    const report={};
    await explore({project:out,out,build:path.join(dir,'build'),seed:42,runs:2,native:true,report});
    assert.deepEqual(report.trials.map(r=>r.order),[[0,2,1,3],[0,1,2,3]]);
    assert.equal(report.selected,report.trials[1].amount);
    assert.equal(report.cases,2);
  });

test('distribution counterexamples shrink the root amount and preserve the failing rule',
  {skip:!process.env.XAHAU_NETWORK_REPLAY},async t=>{
    const dir=process.env.XAHAU_NETWORK_REPLAY,out=temp(t);
    fs.copyFileSync(path.join(dir,'ledger/network.json'),path.join(out,'network.json'));
    const report={};
    await assert.rejects(explore({project:out,out,build:path.join(dir,'build'),seed:1,runs:1,
      rules:{payments:{maxBps:2}},report}),/distribution cap/);
    const sample=JSON.parse(fs.readFileSync(report.failure.file));
    assert.equal(sample.inputs[0].amount,'1');
    assert.equal(sample.rule,'distribution cap');
  });

test('a changed record is reduced, remembered across seeds and rechecked after repair',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const project=path.join(temp(t),'example');
    const call=(script,args)=>spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...args],
      {encoding:'utf8',timeout:240000});
    assert.equal(call('init-project',['--name','example','--template','owner-setting','--out',project]).status,0);
    const file=path.join(project,'hook/src/hook.c'),source=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,source.replace('uint8_t key[32]','if(record[1]==64)record[0]=2;\n    uint8_t key[32]'));
    function run(seed,code){
      const p=call('test-project',['--project',project,'--compile-only','--offline','--seed',seed,'--runs','4']);
      assert.equal(p.status,code,p.stderr);
      return JSON.parse(p.stdout);
    }
    const initial=run('42',1);
    assert.equal(initial.properties.failure.reduced,1);
    assert.ok(fs.existsSync(initial.properties.failure.file));
    const second=run('53',1);
    assert.equal(second.properties.regressions,1);
    assert.equal(second.properties.failure.rule,initial.properties.failure.rule);
    fs.writeFileSync(file,source);
    const fixed=run('53',0);
    assert.equal(fixed.properties.regressions,1);
    assert.equal(fixed.properties.result,'PASS');
  });
