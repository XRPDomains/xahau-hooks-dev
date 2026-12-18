import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {checkInstallation} from '../scripts/sethook-lib.mjs';
import {assertProjectExecution} from '../assets/examples/deploy/project-contract.mjs';
import {floatSet,floatInt} from '../assets/toolchain/mock-xfl.mjs';
import {createMockRuntime} from '../assets/toolchain/mock-runtime.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const skip=!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'));
function temporary(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hooks regression '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
const run=(dir,script,...argv)=>spawnSync(process.execPath,[path.join(root,'scripts',script),...argv],
  {cwd:dir,encoding:'utf8',timeout:120000,shell:false});

test('installation requires a single hash matching exact bytes and explicit acceptance',()=>{
  const wasm=fs.readFileSync(path.join(root,'assets/examples/prebuilt/minimal.wasm'));
  const hash=crypto.createHash('sha512').update(wasm).digest('hex').slice(0,64).toUpperCase();
  const inventory=[{Hooks:[{Hook:{HookHash:hash}}]}];
  assert.equal(checkInstallation(inventory,wasm),hash);
  assert.throws(()=>checkInstallation(inventory,wasm.subarray(1)));
  assert.throws(()=>checkInstallation([...inventory,...inventory],wasm));
  const execution={HookAccount:'account',HookHash:hash,HookReturnCode:'0'};
  const receipt={validated:true,meta:{TransactionResult:'tesSUCCESS',HookExecutions:[{HookExecution:execution}]}};
  for(const result of [undefined,0,1,2,'3']){
    execution.HookResult=result;
    assert.throws(()=>assertProjectExecution(receipt,'account',hash));
  }
  execution.HookResult=3;
  assertProjectExecution(receipt,'account',hash);
});

test('mock CLI cannot report PASS for an assertion-free case',t=>{
  const dir=temporary(t);
  fs.writeFileSync(path.join(dir,'cases.json'),JSON.stringify({cases:[{fixture:{}}]}));
  const r=run(dir,'mock-hook.mjs','--wasm',path.join(root,'assets/examples/prebuilt/minimal.wasm'),'--cases','cases.json');
  assert.equal(r.status,1);
  assert.equal(JSON.parse(r.stdout).result,'FAIL');
});

test('pinned HookAPI_test.cpp vectors cover decimal truncation, precision and exponent limits',()=>{
  // xahaud b58cdc9d, test_float_set and test_float_int.
  assert.equal(floatSet(-5,6541432897943971n),6275552114197674403n);
  assert.equal(floatSet(37,-8019384286534438n),2421948784557120294n);
  assert.equal(floatSet(95,1n), (1n<<62n)|(177n<<54n)|1000000000000000n);
  assert.equal(floatSet(-81,1n), (1n<<62n)|(1n<<54n)|1000000000000000n);
  assert.equal(floatSet(-82,1n,false),-10024n);
  const decimal=6090101264186145159n;
  for(let places=0;places<=15;places++)
    assert.equal(floatInt(decimal,places,0),1234567981234567n/(10n**BigInt(15-places)));
  assert.equal(floatSet(-16,12345679812345679n),decimal);
  assert.equal(floatInt(6360317241828374919n,1,0),-3n);
});

test('XFL conversion follows pinned HookAPI integer vectors, sign, ranges and amendment codes',()=>{
  const one=6089866696204910592n;
  assert.equal(floatSet(0,1n),one);
  assert.equal(floatInt(one,0,0),1n);
  assert.equal(floatInt(one,15,0),1000000000000000n);
  assert.equal(floatInt(5729808726015270912n,15,0),0n);
  assert.equal(floatInt(one,16,0),-7n);
  assert.equal(floatInt(floatSet(-2,-123n),1,0),-33n);
  assert.equal(floatInt(floatSet(-2,-123n),1,1),12n);
  assert.equal(floatInt(floatSet(0,10000000000000000n),0,1),-3n);
  assert.equal(floatInt(-1n,0,1),-10024n);
  assert.equal(floatSet(-82,1n),-29n);
  assert.equal(floatSet(96,1n),-28n);
  assert.equal(floatSet(96,1n,false),-10024n);
  assert.equal(floatSet(0,0n),0n);
});

test('batch isolates bad sources, preserves manifest order and exercises quota and owner routing',{skip},async t=>{
  const dir=temporary(t);
  fs.writeFileSync(path.join(dir,'bad.c'),'#error intentional compiler failure\n');
  fs.copyFileSync(path.join(root,'assets/examples/owner-setting.c'),path.join(dir,'owner.c'));
  fs.writeFileSync(path.join(dir,'probe.c'),[
    '#include "hookapi.h"',
    'int64_t hook(uint32_t ctx){',
    ' _g(1,1); uint8_t hash[32], param[8], msg[1]={1};',
    ' if(etxn_reserve(0)!=-4 || etxn_reserve(256)!=-3 || etxn_reserve(1)!=1 || etxn_reserve(1)!=-8)return rollback(0,0,1);',
    ' if(emit(SBUF(hash),SBUF(msg))!=32 || emit(SBUF(hash),SBUF(msg))!=-13)return rollback(0,0,2);',
    ' if(otxn_param(SBUF(param),SBUF(msg))!=-5 || hook_param(SBUF(param),SBUF(msg))!=-5)return rollback(0,0,3);',
    ' return accept(0,0,0); }'
  ].join('\n'));
  fs.writeFileSync(path.join(dir,'order.json'),JSON.stringify(['bad.c','probe.c','owner.c']));
  const r=run(dir,'build-hooks.mjs','--source','.','--manifest','order.json','--out','run','--compile-only');
  assert.equal(r.status,1,r.stderr);
  const {items}=JSON.parse(fs.readFileSync(path.join(dir,'run/batch.json')));
  assert.deepEqual(items.map(i=>[i.source,i.build]),[['bad.c','FAIL'],['probe.c','PASS'],['owner.c','PASS']],r.stderr);
  const runtime=async id=>createMockRuntime(fs.readFileSync(path.join(dir,'run',id,'artifact/hook.cleaned.wasm')),{timeoutMs:5000});
  const probe=await runtime('0002');
  try{
    const params=[{name:'01',value:''}];
    const response=await probe.run({parameters:params,hookParameters:params,emittedId:'AB'.repeat(32)});
    assert.equal(response.outcome,'accept',JSON.stringify(response));
  }finally{await probe.close();}
  const owner=await runtime('0003');
  try{
    const account='11'.repeat(20),fixture={hookAccount:account,fields:{524289:account},parameters:[{name:'73657474696E67',value:'00'.repeat(8)}]};
    const directed=await owner.run({...fixture,fields:{...fixture.fields,524291:'22'.repeat(20)}});
    assert.equal(directed.outcome,'accept');assert.deepEqual(directed.state,{});
    assert.equal((await owner.run({...fixture,faults:{otxn_field:{code:-4}}})).outcome,'rollback');
    assert.equal((await owner.run(fixture)).calls.state_set,1);
  }finally{await owner.close();}
});
