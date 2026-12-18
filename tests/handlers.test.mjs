import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {handlerNames,handlerInputs} from '../scripts/handler-inputs.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
function run(cwd,script,...args){
  return spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...args],
    {cwd,encoding:'utf8',timeout:180000,shell:false});
}
function project(t){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'hook group '));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const r=run(base,'init-project','--name','multi','--out','sample','--template','multi-handler');
  assert.equal(r.status,0,r.stderr);
  return fs.realpathSync(path.join(base,'sample'));
}
test('manifest excludes unlisted sources and rejects duplicate or unsafe names',()=>{
  for(const bad of [[],['../x'],['admin.c'],['a','A'],['a/b'],[null]])assert.throws(()=>handlerNames(bad));
  assert.deepEqual(handlerNames(['issuance','set-address','admin']),['issuance','set-address','admin']);
});
test('literal dependency walk handles conditional and transitive headers without looping',t=>{
  const src=path.join(project(t),'hook/src'),sdk=new Set(['hookapi.h']);
  const get=name=>Object.keys(handlerInputs(src,name,sdk).inputs);
  assert.deepEqual(get('minimal'),['handlers/minimal.c','common.h']);
  assert.deepEqual(get('contact-book'),['handlers/contact-book.c','owner.h','common.h']);
  fs.appendFileSync(path.join(src,'common.h'),'#ifdef EXTRA\n#include "owner.h"\n#endif\n');
  assert.deepEqual(get('minimal'),['handlers/minimal.c','common.h','owner.h']);
  fs.appendFileSync(path.join(src,'owner.h'),'#include VAR_HEADER\n');
  assert.throws(()=>get('minimal'),/computed/);
  fs.writeFileSync(path.join(src,'owner.h'),'#include "absent.h"\n');
  assert.throws(()=>get('minimal'),/Missing shared header/);
});
test('incremental builds recheck policy, isolate failures and refuse damaged cache bytes',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const cwd=project(t);
    const file=p=>path.join(cwd,p);
    const read=p=>JSON.parse(fs.readFileSync(file(p)));
    const build=(out,...args)=>run(cwd,'build-handlers','--source','hook/src','--manifest','hook/config/handlers.json',
      '--policies','hook/config/policies','--out',out,...args);
    fs.writeFileSync(file('hook/src/handlers/other.c'),'invalid');
    const first=build('first','--compile-only');
    assert.equal(first.status,0,first.stderr);
    const previous=['--previous','first/handlers.json'];
    const all=read('first/handlers.json');
    assert.equal(all.result,'COMPILED_ONLY');
    assert.deepEqual(all.compile,['minimal','owner-setting','contact-book']);
    assert.ok(all.items.every(i=>i.guard==='NOT_RUN'&&i.structure==='PASS'));
    const p='hook/config/policies/owner-setting.json';
    fs.writeFileSync(file(p),JSON.stringify({...read(p),maxBytes:1}));
    const again=build('again','--compile-only',...previous);
    assert.equal(again.status,1);
    const repeat=read('again/handlers.json');
    assert.deepEqual(repeat.reuse,all.compile);
    assert.deepEqual(repeat.failed.map(i=>i.name),['owner-setting']);
    assert.equal(repeat.items[2].structure,'PASS');
    assert.equal(repeat.items[1].policyChanged,true);
    fs.appendFileSync(file('hook/src/owner.h'),'// changed');
    assert.equal(build('headers','--plan',...previous).status,0);
    assert.deepEqual(read('headers/handlers.json').compile,['owner-setting','contact-book']);
    fs.appendFileSync(file('first/minimal/artifact/hook.cleaned.wasm'),'bad');
    assert.equal(build('damaged','--plan',...previous).status,0);
    assert.equal(read('damaged/handlers.json').items[0].reason,'ARTIFACT_CHANGED');
    assert.notEqual(build('first','--plan').status,0);
});

test('review groups identical header hints and reports a missing artifact or guard',t=>{
  const cwd=project(t);
  const save=(p,obj)=>fs.writeFileSync(path.join(cwd,p),JSON.stringify(obj));
  const items=['a','b'].map(name=>{
    fs.mkdirSync(path.join(cwd,name));
    save(name+'/lint.json',[{file:'common.h',line:7,rule:'check',message:'review'}]);
    return {name,build:'PASS',guard:'NOT_RUN',structure:'PASS',errors:[],findings:1,inputs:{'common.h':'same'}};
  });
  save('handlers.json',{format:'handlers-v1',mode:'COMPILE_ONLY',items});
  const r=run(cwd,'review-handlers','--batch','handlers.json');
  assert.equal(r.status,1);
  const result=JSON.parse(r.stdout);
  assert.equal(result.reviewLocations,1);
  assert.deepEqual(result.blocked,['a','b']);
  assert.deepEqual(result.findings[0].handlers,['a','b']);
  assert.ok(result.handlers.every(h=>h.issues.length));
});
