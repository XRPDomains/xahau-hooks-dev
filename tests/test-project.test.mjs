import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const skip=!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'));
const read=p=>JSON.parse(fs.readFileSync(p));
function setup(t){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hook pipeline '));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const project=path.join(cwd,'my project');
  const run=(...args)=>spawnSync(process.execPath,[path.join(root,'scripts/test-project.mjs'),
    '--offline','--compile-only','--project',project,...args],{cwd,encoding:'utf8',timeout:480000});
  return {project,run};
}
function result(r){
  assert.equal(r.status,0,r.stderr||String(r.error));
  const data=JSON.parse(r.stdout);
  assert.equal(data.result,'COMPILED_AND_TESTED');
  assert.equal(data.guard,'NOT_RUN');
  assert.equal(data.deployment,'NOT_RUN');
  assert.deepEqual(read(path.join(data.out,'report.json')),data);
  return data;
}
test('source-only properties use a fixed policy and preserve stricter project limits',{skip},t=>{
  const {project,run}=setup(t);
  fs.mkdirSync(project);
  fs.copyFileSync(path.join(root,'assets/examples/owner-setting.c'),path.join(project,'hook.c'));
  const a=result(run('--runs','2'));
  assert.equal(a.artifactPolicy,'LOCAL_TEST_DEFAULT');
  assert.equal(a.artifacts[0].structure,'PASS');
  assert.equal(a.properties.result,'PASS');
  const policy=path.join(project,'protocol/policy.json');
  assert.ok(!fs.existsSync(policy));
  fs.mkdirSync(path.dirname(policy));
  fs.copyFileSync(path.join(root,'assets/minimal-artifact-policy.json'),policy);
  const b=run('--runs','2');
  assert.equal(b.status,1);
  assert.equal(JSON.parse(b.stdout).artifactPolicy,undefined);
  assert.equal(JSON.parse(b.stdout).artifacts[0].structure,'FAIL');
});
test('unknown source layout and existing output fail without overwrites',t=>{
  const {project,run}=setup(t);
  fs.mkdirSync(project);
  const r=run('--out','first');
  assert.equal(r.status,1);
  assert.match(r.stderr,/Expected hook/);
  const report=JSON.parse(r.stdout);
  assert.equal(report.stages[0].status,'FAIL');
  assert.equal(run('--out','first').status,1);
  assert.deepEqual(read(path.join(report.out,'report.json')),report);
});
test('one command runs existing assertions and cannot hide failed cases with generated observations',{skip},t=>{
  const {project,run}=setup(t);
  const a=result(run('--new','owner-setting'));
  assert.equal(a.kind,'SINGLE');
  assert.ok(a.projectCases>0&&a.generatedCases>0);
  const file=path.join(project,'tests/owner.json'),suite=read(file);
  suite.cases[0].expect.outcome='unexpected';
  fs.writeFileSync(file,JSON.stringify(suite));
  const r=run();
  assert.equal(r.status,1);
  const b=JSON.parse(r.stdout);
  assert.notEqual(b.out,a.out);
  assert.equal(b.result,'FAIL');
  assert.equal(b.failedProjectCases,1);
  assert.equal(b.projectCases,a.projectCases);
  assert.match(r.stderr,/owner.json.*outcome/);
  assert.ok(b.generatedCases>0);
  assert.equal(read(file).cases[0].expect.outcome,'unexpected');
});
test('independent contract mismatch stops the pipeline before a ledger starts',{skip},t=>{
  const {project,run}=setup(t);
  const a=result(run('--new','owner-setting'));
  assert.equal(a.businessRules,'DECLARED_CHECKS_PASS');
  assert.ok(a.invariants.mock.generated>=8);
  const file=path.join(project,'protocol/invariants.json');
  const wrong=read(file);
  wrong.write.prefix='02';
  fs.writeFileSync(file,JSON.stringify(wrong));
  const r=run();
  assert.equal(r.status,1);
  const report=JSON.parse(r.stdout);
  assert.equal(report.deployment,'NOT_RUN');
  assert.equal(report.businessRules,'FAIL');
  assert.match(read(path.join(report.out,'invariants-mock.json')).error,/exact record/);
});

test('ordered manifest routes to generation and setup and preserves missing search evidence',{skip},t=>{
  const {run}=setup(t);
  const a=result(run('--new','pickup','--target','collect','--max-cases','8'));
  assert.equal(a.kind,'MULTI');
  assert.deepEqual(a.unreached,[]);
  assert.equal(a.stages.find(s=>s.name==='prepare').controls,2);
  assert.equal(a.stages.find(s=>s.name==='sequence').status,'NO_SEQUENCE_FOUND');
  assert.equal(a.stages.find(s=>s.name==='async').status,'NOT_APPLICABLE');
});
test('source-only discovery writes a reviewable plan in evidence and preserves project tests',{skip},t=>{
  const {project,run}=setup(t);
  const data=result(run('--new','relay-source','--discover-network'));
  const fixture=path.join(project,'tests/network.json');
  assert.ok(!fs.existsSync(fixture));
  assert.equal(data.projectCases,0);
  assert.equal(data.generatedCases,4);
  const candidate=fs.readFileSync(path.join(data.out,'network.candidate.json'),'utf8');
  fs.writeFileSync(fixture,candidate);
  const again=result(run());
  assert.equal(again.projectCases,4);
  assert.equal(again.generatedCases,0);
  assert.equal(fs.readFileSync(fixture,'utf8'),candidate);
  assert.ok(!fs.existsSync(path.join(again.out,'network.candidate.json')));
});

test('compiled emit import and callback export select asynchronous generation',{skip},t=>{
  const {run}=setup(t);
  const a=result(run('--new','auto-forward'));
  assert.ok(a.modules[0].emit&&a.modules[0].cbak);
  assert.equal(a.generatedCases,6);
  assert.ok(a.stages.find(s=>s.name==='async').callbacks>0);
  assert.equal(a.nativeSettlement,'NOT_RUN');
});
