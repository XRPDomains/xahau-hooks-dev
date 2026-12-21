import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {propose} from '../scripts/compatibility-repair.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const skip=!fs.existsSync(path.join(root,'build/guard/guard_checker'))||
  !fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'));
const diagnostic=(code,line,column,message='')=>({file:'/src/bid.c',stage:'compile',code,line,column,message});
test('proposals use compiler locations and preserve comments, CRLF and computations',()=>{
  const text='  _g(3, 1) // entry\r\nint fee = 3;\r\nint fee = 7;\r\nTRCEVAR(fee);\r\n';
  const plan=propose(text,'bid.c',[diagnostic('missing-semicolon',1,11),
    diagnostic('redefinition',3,5,"redefinition of 'fee'"),
    diagnostic('undeclared-name',4,1,"call to undeclared function 'TRCEVAR'")]);
  assert.equal(plan.text,'  _g(3, 1); // entry\r\nint fee = 3;\r\nfee = 7;\r\nTRACEVAR(fee);\r\n');
  assert.equal(plan.edits.length,3);
});
test('no edits for header errors, control flow, unknown calls, different types, scopes or Guard',()=>{
  const d=diagnostic('missing-semicolon',1,8);
  for(const bad of [{...d,file:'/src/local.h'},{...d,stage:'guard'},{...d,column:2}])
    assert.equal(propose('_g(1,1)','bid.c',[bad]).edits.length,0);
  for(const start of ['int x = 1;\n{','uint64_t x = 0;','int x = 1;\n#if OTHER']){
    const text=start+'\nint x = 2;';
    assert.equal(propose(text,'bid.c',[diagnostic('redefinition',text.split('\n').length,5,"redefinition of 'x'")]).text,text);
  }
  assert.equal(propose('send(1)','bid.c',[diagnostic('missing-semicolon',1,8)]).edits.length,0);
  assert.equal(propose('PREPARE_PAYMENT_SIMPLE_SIZE','bid.c',[diagnostic('legacy-payment',1,1)]).legacy,true);
  assert.equal(propose('// PREPARE_PAYMENT_SIMPLE_SIZE','bid.c',[diagnostic('legacy-payment',1,4)]).legacy,false);
});
function setup(t){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'repair project '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const project=path.join(cwd,'project');
  fs.mkdirSync(project);
  const run=(...args)=>spawnSync(process.execPath,[path.join(root,'scripts/test-project.mjs'),
    '--project',project,'--offline','--repair','--agent-report',...args],{cwd,encoding:'utf8',timeout:480000});
  return {project,cwd,run};
}
test('repair preview is read-only and incompatible modes fail',t=>{
  const {project,cwd,run}=setup(t);
  fs.writeFileSync(path.join(project,'hook.c'),'_g(1,1)');
  assert.match(run('--dry-run').stdout,/retry once/);
  for(const flag of ['--source-only','--compile-only'])assert.equal(run(flag).status,1);
  assert.deepEqual(fs.readdirSync(cwd),['project']);
});
test('a second error fails the single candidate without touching the original',{skip},t=>{
  const {project,run}=setup(t);
  const file=path.join(project,'hook.c');
  const text='#include "hookapi.h"\nint64_t hook(uint32_t n){\n_g(1,1)\nreturn missing_value;\n}\n';
  fs.writeFileSync(file,text);
  const r=run();
  assert.equal(r.status,1,r.stderr);
  const report=JSON.parse(r.stdout);
  assert.equal(report.repair.status,'FAILED_CANDIDATE',r.stderr);
  assert.equal(fs.readFileSync(file,'utf8'),text);
  assert.equal(fs.readFileSync(path.join(report.repair.candidate,'hook.c'),'utf8'),text.replace('1,1)','1,1);'));
});
test('multi-handler repair reruns Guard and project assertions against a separate tree',{skip},t=>{
  const {project,cwd,run}=setup(t);
  const init=spawnSync(process.execPath,[path.join(root,'scripts/init-project.mjs'),'--template','shared-state',
    '--name','demo','--out',path.join(cwd,'template')],{encoding:'utf8'});
  assert.equal(init.status,0,init.stderr);
  fs.cpSync(path.join(cwd,'template'),project,{recursive:true});
  const file=path.join(project,'hook/src/handlers/writer.c');
  const original=fs.readFileSync(file,'utf8');
  const broken=original.replace('_g(1, 1);','_g(1, 1)');
  assert.notEqual(broken,original);
  fs.writeFileSync(file,broken);
  const ledger=process.env.XAHAU_LEDGER_BINARY;
  const r=run(...(ledger?['--ledger','--xahaud',ledger]:[]));
  assert.equal(r.status,0,r.stderr);
  const report=JSON.parse(r.stdout);
  assert.equal(report.guard,'PASS');
  assert.equal(report.cases.passed,4);
  if(ledger)assert.ok(report.cases.ledger>0);
  assert.equal(report.repair.status,'VERIFIED_CANDIDATE');
  assert.equal(report.repair.appliedToProject,false);
  assert.equal(fs.readFileSync(file,'utf8'),broken);
  assert.equal(fs.readFileSync(path.join(report.repair.candidate,'handlers/writer.c'),'utf8'),original);
  const proof=JSON.parse(fs.readFileSync(path.join(report.evidence,'repair.json')));
  assert.equal(proof.entries.flatMap(e=>e.edits).length,1);
  assert.equal(proof.original,'FAILED');
});
