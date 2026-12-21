import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {firstInstall} from '../scripts/sethook-lib.mjs';
import {reviewDiff} from '../scripts/repair-review.mjs';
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
const copyHook=`#include "hookapi.h"
int64_t hook(uint32_t reserved){
    _g(1,1);
    uint8_t owner[20];
    uint8_t recipient[20];
    hook_account(SBUF(owner));
    for (int k = 0; GUARD(60000), k < 20; ++k) {
        recipient[k] = owner[k];
    }
    return accept(SBUF(recipient),0);
}
`;
test('Guard only expands a bounded simple copy on a matching failure',()=>{
  const failure={stage:'guard',code:'unsupported-import',message:'unsupported memcpy'};
  const plan=(text,d=failure)=>propose(text,'example.c',[d]);
  assert.equal(plan(copyHook).guardRepair.bytes,20);
  for(const text of [copyHook.replace('recipient[20]','recipient[19]'),copyHook.replace('k < 20','k < n'),
    copyHook.replace('owner[k]','owner[k+1]'),copyHook.replace('60000','10'),
    copyHook.replace('recipient[k]','log(); recipient[k]')])assert.equal(plan(text).edits.length,0);
  for(const d of [{...failure,message:'memmove'},{...failure,stage:'compile'},
    {stage:'guard',code:'instruction-budget',observed:10,limit:65535}])assert.equal(plan(copyHook,d).edits.length,0);
});
test('a non-emitting project preserves its account bytes after Guard repair',{skip},async t=>{
  const {project,run}=setup(t);
  fs.writeFileSync(path.join(project,'hook.c'),copyHook);
  const r=run();
  assert.equal(r.status,0,r.stderr);
  const report=JSON.parse(r.stdout);
  assert.equal(report.repair.status,'VERIFIED_CANDIDATE');
  assert.equal(report.repair.label,'generated repair — review the diff');
  assert.match(fs.readFileSync(report.repair.diff,'utf8'),/fixed-byte-copy[\s\S]*\+.*volatile/);
  const [entry]=JSON.parse(fs.readFileSync(path.join(report.evidence,'repair.json'))).entries;
  assert.equal(entry.guardRepair.rule,'fixed-byte-copy');
  assert.ok(entry.originalCounts[0]>65535&&entry.guardRepair.verifiedCounts[0]<65535);
  const {createMockRuntime}=await import('../assets/toolchain/mock-runtime.mjs');
  const runWasm=async folder=>{
    const runtime=await createMockRuntime(fs.readFileSync(path.join(report.evidence,folder,'artifact/hook.cleaned.wasm')));
    try{
      const result=await runtime.run({type:99,hookAccount:'41'.repeat(20)});
      assert.equal(result.outcome,'accept');
      assert.equal(result.message,'A'.repeat(20));
      return result.state;
    }finally{await runtime.close();}
  };
  assert.deepEqual(await runWasm('build'),await runWasm('repair/build'));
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
test('a candidate cannot become an unsigned install by re-inspection',t=>{
  const {cwd}=setup(t);
  const dir=path.join(cwd,'repair','build','artifact');
  fs.mkdirSync(dir,{recursive:true});
  const diff=path.join(cwd,'repair','review.diff');
  const text=reviewDiff({entries:[],legacyHandlers:['main'],paymentHeader:{url:'example',sha256:'abc'}});
  assert.match(text,/dependency: macro.h[\s\S]*SHA-256 abc/);
  fs.writeFileSync(diff,text);
  const wasm=path.join(dir,'hook.cleaned.wasm');
  fs.copyFileSync(path.join(root,'assets/examples/prebuilt/owner-setting.wasm'),wasm);
  const cli=(script,...args)=>spawnSync(process.execPath,[path.join(root,'scripts',script),'--wasm',wasm,...args],{encoding:'utf8'});
  const evidence=JSON.parse(cli('inspect-artifact.mjs').stdout);
  assert.equal(evidence.repair.deployable,false);
  assert.throws(()=>firstInstall({wasm:fs.readFileSync(wasm),evidence:{...evidence,structure:'PASS',guard:{result:'PASS'}}}),/generated repair — review the diff/);
  const out=path.join(cwd,'unsigned.json');
  const result=cli('prepare-sethook.mjs','--out',out);
  assert.equal(result.status,1);
  assert.match(result.stderr,/review the diff/);
  assert.ok(!fs.existsSync(out));
});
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
  assert.equal(report.repair.label,'generated repair — review the diff');
  assert.ok(fs.existsSync(report.repair.diff));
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
  assert.equal(report.repair.deployable,false);
  const saved=JSON.parse(fs.readFileSync(path.join(report.evidence,'agent-summary.json')));
  assert.deepEqual(saved.repair,report.repair);
  assert.equal(saved.repair.label,'generated repair — review the diff');
  assert.match(fs.readFileSync(saved.repair.diff,'utf8'),/-\s*_g\(1, 1\)\s*\n\+\s*_g\(1, 1\);/);
  const full=JSON.parse(fs.readFileSync(path.join(report.evidence,'report.json')));
  assert.ok(full.modules.every(m=>m.repair.diff===saved.repair.diff));
  const inspection=JSON.parse(fs.readFileSync(path.join(report.evidence,'repair/build/writer/policy.json')));
  assert.equal(inspection.repair.deployable,false);
  assert.equal(fs.readFileSync(file,'utf8'),broken);
  assert.equal(fs.readFileSync(path.join(report.repair.candidate,'handlers/writer.c'),'utf8'),original);
  const proof=JSON.parse(fs.readFileSync(path.join(report.evidence,'repair.json')));
  assert.equal(proof.entries.flatMap(e=>e.edits).length,1);
  assert.equal(proof.original,'FAILED');
});
