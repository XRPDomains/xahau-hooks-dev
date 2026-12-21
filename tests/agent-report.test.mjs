import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {hashFile} from '../scripts/handler-inputs.mjs';
import {agentSummary,previewHost} from '../scripts/agent-report.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=f=>JSON.parse(fs.readFileSync(f));
test('preview warns without starting WSL or requiring native tools for source review',()=>{
  const host={platform:'win32',arch:'x64',has:()=>false};
  const ledger={'--ledger':true};
  assert.match(previewHost(ledger,host)[0],/wsl.exe missing.*g\+\+ and python3.*Ubuntu/);
  assert.match(previewHost({...ledger,'--wsl':'Dev'},{...host,has:()=>true})[0],/unverified.*Dev/);
  assert.match(previewHost(ledger,{...host,platform:'linux'})[0],/g\+\+, python3/);
  assert.deepEqual(previewHost(ledger,{...host,platform:'linux',has:()=>true}),[]);
  for(const flag of ['--source-only','--compile-only'])assert.deepEqual(previewHost({[flag]:true},host),[]);
});

function setup(t){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'sandbox hook '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const run=(script,...args)=>spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...args],{cwd,encoding:'utf8',timeout:120000});
  function agent(exit,...args){
    const p=run('test-project','--agent-report',...args);
    assert.equal(p.status,exit,p.stderr+p.stdout);
    const r=JSON.parse(p.stdout);
    assert.equal(r.schema,'hook-agent-v1');
    assert.equal(r.exit,exit);
    return r;
  }
  return {cwd,run,agent};
}

test('preview never creates a starter or evidence and reports offline blockers',t=>{
  const {agent,cwd}=setup(t);
  const flags=['--new','shared-state','--project','start','--ledger','--dry-run'];
  const r=agent(0,...flags);
  assert.equal(r.result,'DRY_RUN');
  assert.equal(r.node,'NOT_RUN');
  assert.equal(r.evidence,null);
  assert.ok(Array.isArray(r.plan.warnings));
  if(process.platform==='win32'&&process.arch==='x64')assert.match(r.plan.warnings[0],/WSL.*python3/);
  assert.ok(r.plan.evidence.includes('test-'));
  const b=agent(1,...flags,'--offline','--xahaud','missing-binary');
  assert.deepEqual(b.plan.downloads,[]);
  assert.ok(b.plan.blocked.some(x=>x.includes('xahaud')));
  assert.equal(agent(1,'--project','missing').result,'FAIL');
  assert.deepEqual(fs.readdirSync(cwd),[]);
});
test('source review reads handlers without creating evidence or building',t=>{
  const {agent,cwd,run}=setup(t);
  assert.equal(run('init-project','--template','shared-state','--out','project','--name','demo').status,0);
  const before=fs.readdirSync(cwd,{recursive:true});
  const r=agent(0,'--project','project','--source-only');
  assert.equal(r.source.sources.length,2);
  assert.equal(r.result,'SOURCE_ONLY');
  assert.equal(r.guard,'NOT_RUN');
  agent(1,'--source-only','--ledger');
  assert.deepEqual(fs.readdirSync(cwd,{recursive:true}),before);
});
test('agent summary separates project cases and generated inputs',()=>{
  const r=agentSummary({projectCases:5,failedProjectCases:2,generatedCases:12,stages:[],result:'FAIL'},1);
  assert.deepEqual(r.cases,{passed:3,failed:2,generated:12,ledger:0});
  assert.equal(agentSummary({stages:[{status:'FAIL',file:'invalid.json'}]},1).cases.passed,null);
});
test('agent output matches evidence on blocked builds',t=>{
  const {agent,cwd}=setup(t);
  const r=agent(1,'--offline');
  assert.equal(r.failedStage,'discovery');
  assert.match(read(path.join(r.evidence,'report.json')).stages[0].error,/Expected hook/);
  assert.ok(r.nextAction);
  assert.deepEqual(read(path.join(r.evidence,'agent-summary.json')),r);
  assert.equal(read(path.join(r.evidence,'report.json')).project,cwd);
});
test('prebuilt owner-setting supports inspection, mock and unsigned preparation without npm',t=>{
  const {run,cwd}=setup(t);
  const dir=path.join(root,'assets/examples/prebuilt');
  const p=read(path.join(dir,'owner-setting.provenance.json'));
  const wasm=path.join(dir,p.artifact.file),inspection=path.join(dir,p.inspection.file);
  assert.equal(hashFile(wasm),p.artifact.sha256);
  assert.equal(hashFile(inspection),p.inspection.sha256);
  assert.equal(hashFile(path.join(root,p.source.path)),p.source.sha256);
  assert.equal(hashFile(path.join(root,'assets/toolchain/package-lock.json')),p.build.lockSha256);
  const info=run('inspect-artifact','--wasm',wasm,'--policy',path.join(root,'assets/owner-setting-artifact-policy.json'));
  assert.equal(info.status,0,info.stderr);
  assert.equal(JSON.parse(info.stdout).guard,'NOT_RUN');
  const mock=run('mock-hook','--wasm',wasm,'--cases',path.join(root,'assets/owner-setting.mock.json'),'--timeout-ms','3000');
  assert.equal(mock.status,0,mock.stderr);
  assert.equal(JSON.parse(mock.stdout).cases.length,6);
  const tx=run('prepare-sethook','--wasm',wasm,'--evidence',inspection,'--account','rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh','--namespace','AB'.repeat(32),'--types','Invoke','--network-id','21338','--out','unsigned.json');
  assert.equal(tx.status,0,tx.stderr);
  const payload=read(path.join(cwd,'unsigned.json'));
  assert.equal(payload.Hooks[0].Hook.CreateCode,fs.readFileSync(wasm).toString('hex').toUpperCase());
  assert.equal(payload.TxnSignature,undefined);
});
