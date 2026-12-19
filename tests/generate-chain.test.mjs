import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectC,parseSeeds,propose} from '../scripts/chain-inputs.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>JSON.parse(fs.readFileSync(p));
function run(dir,script,...args){
  return spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...args],{cwd:dir,encoding:'utf8',timeout:180000});
}
test('SBUF parameter arrays and numeric transaction type comparisons are hints',()=>{
  const h=inspectC(`uint8_t key[3]={'B','I','D'}; uint8_t amount[8];
    int64_t tx=otxn_type(); if(tx==99) otxn_param(SBUF(amount),SBUF(key));
    if (count==0) return 1; // tx==0
    `,'auction.c');
  assert.deepEqual(h.triggers,['INVOKE']);
  assert.equal(h.parameters[0].name,'BID');
  assert.equal(h.parameters[0].capacity,8);
});
function project(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'generated suite '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const r=run(dir,'init-project','--name','levels','--template','shared-state','--out','levels');
  assert.equal(r.status,0,r.stderr);
  const cwd=path.join(dir,'levels');
  fs.unlinkSync(path.join(cwd,'tests/chain.json')); // Require inference without a prior suite.
  return cwd;
}
test('reads literal parameter buffers, byte selectors and linked names while ignoring comments',()=>{
  const text=[
    '// otxn_param(b,8,"comment",7)',
    '/* otxn_param(x,8,"ignored",7) */',
    '#define LEN 12U',
    'uint8_t buf[LEN]; const uint8_t field[]="level";',
    'if(otxn_param((uint32_t)(buf+0),sizeof(buf),(uint32_t)field,5)!=12) return rollback(0,0,241);',
    'if(otxn_param(marker,1,"proto",5)!=1||marker[0]!=2) accept(0,0,0);',
    'if(operation == 7) otxn_param(dest, length, dynamic, n);',
    'if (buf[11]>9) return rollback(0,0,19);'
  ].join('\n');
  const file=inspectC(text,'handlers/meter.c');
  assert.deepEqual(file.parameters.map(p=>[p.name,p.capacity,p.hint]),[['level',12,undefined],['proto',1,'02']]);
  assert.deepEqual(file.unresolved,[7]);
  assert.deepEqual(file.operations,[7]);
  assert.deepEqual(file.limits,[9]);
  assert.deepEqual(file.returns.map(x=>x.expression),['241','0','19']);
});
test('seeds override inferred values and generated inputs respect limits',()=>{
  const source=inspectC('otxn_param(op,1,"op",2); if(operation==4) accept(0,0,0);','handlers/a.c');
  const hooks=[{name:'a',types:['Invoke','Payment']}];
  const result=propose(hooks,[source],parseSeeds('op=05'),3);
  assert.equal(result.cases[0].params.op,'05');
  assert.equal(result.cases.length,3);
  assert.match(result.warnings.at(-1),/Trimmed/);
  for(const bad of ['x=gg','bad','x=1','x=01,x=02'])assert.throws(()=>parseSeeds(bad));
});
test('raw parameter defaults follow buffer sizes and explicit seeds override them',()=>{
  const file=inspectC('otxn_param(a,3,"label",5); otxn_param(b,7,"tld",3);','handlers/input.c');
  const cases=seeds=>propose([{name:'input',types:['Invoke']}],[file],parseSeeds(seeds),8).cases;
  assert.deepEqual(cases()[0].params,{label:'000001',tld:'00000000000001'});
  assert.equal(cases('label=616263')[0].params.label,'616263');
});
test('Payment-only routes preserve seed parameters and target operation branches',()=>{
  const entry=inspectC('otxn_param(op,1,"op",2); if(operation==4) return accept(0,0,0);','handlers/pay.c');
  const {cases}=propose([{name:'pay',types:['Payment']}],[entry],parseSeeds('memo=ff'),64);
  assert.ok(cases.every(c=>c.type==='Payment'&&c.route==='incoming'&&c.amount==='1000'));
  assert.ok(cases.some(c=>c.params.memo==='ff'&&c.params.op==='04'));
});
test('large parameter sets include later handlers and stay within the per-transaction limit',()=>{
  const sources=['a','b'].map(name=>inspectC(Array.from({length:12},(_,i)=>
    'otxn_param(p,2,"'+name+i+'",2);').join('\n'),'handlers/'+name+'.c'));
  const hooks=['a','b'].map(name=>({name,types:['Invoke']}));
  const {cases}=propose(hooks,sources,new Map(),64);
  assert.ok(cases.every(c=>Object.keys(c.params).length<=16));
  assert.ok(cases.some(c=>c.params.b11==='0001'));
});
test('source-only needs no dependencies, uses manifest order and never fabricates outcomes',t=>{
  const dir=project(t);
  const draft=run(dir,'generate-chain','--out','draft','--source-only');
  assert.equal(draft.status,0,draft.stderr);
  assert.equal(JSON.parse(draft.stdout).execution,'NOT_RUN');
  const c=read(path.join(dir,'draft/candidates.json'));
  assert.deepEqual(c.hooks.map(h=>h.name),['writer','limit']);
  assert.ok(c.cases.some(x=>x.params.setting==='000000000000000a'));
  assert.ok(c.cases.every(x=>!x.expect));
  assert.ok(!fs.existsSync(path.join(dir,'draft/chain.json')));
  assert.notEqual(run(dir,'generate-chain','--out','draft','--source-only').status,0);
  fs.writeFileSync(path.join(dir,'bad.json'),JSON.stringify({hooks:c.hooks.reverse()}));
  assert.match(run(dir,'generate-chain','--out','bad','--routing','bad.json','--source-only').stderr,/Routing order/);
});
test('a frozen generated suite detects a changed limit and refuses stale build inputs',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const dir=project(t);
    const first=run(dir,'generate-chain','--out','old');
    assert.equal(first.status,0,first.stderr);
    const report=JSON.parse(first.stdout);
    assert.equal(report.businessRules,'REVIEW_REQUIRED');
    assert.equal(report.replay,'PASS');
    const suite=read(path.join(dir,'old/chain.json'));
    const last=value=>suite.cases.find(c=>c.params.setting===value)?.expect.runs.at(-1);
    assert.deepEqual(last('0000000000000009'),['limit','accept','0']);
    assert.deepEqual(last('000000000000000a'),['limit','rollback','44e']);
    const src=path.join(dir,'hook/src/handlers/limit.c');
    fs.writeFileSync(src,fs.readFileSync(src,'utf8').replace('record[8]>9','record[8]>8'));
    const stale=run(dir,'generate-chain','--build','old/build','--out','stale');
    assert.match(stale.stderr,/Stale source/);
    assert.ok(!fs.existsSync(path.join(dir,'stale/chain.json')));
    const update=run(dir,'build-handlers','--source','hook/src','--manifest','hook/config/handlers.json',
      '--policies','hook/config/policies','--previous','old/build/handlers.json','--out','changed','--compile-only');
    assert.equal(update.status,0,update.stderr);
    const regression=run(dir,'test-chain','--suite','old/chain.json','--build','changed');
    assert.equal(regression.status,1);
    const failed=JSON.parse(regression.stdout).results.at(-1);
    assert.equal(failed.name,'setting last byte 9');
    assert.deepEqual(failed.runs.at(-1),['limit','rollback','44e']);
});
