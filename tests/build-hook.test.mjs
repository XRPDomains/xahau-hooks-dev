import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (cwd, script, ...args) => spawnSync(process.execPath,[script,...args],
  {cwd,encoding:'utf8',timeout:90000,shell:false});
const install = path.join(root,'scripts/install-skill.mjs');
const build = path.join(root,'scripts/build-hook.mjs');
function project(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'hook project '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('project installs run independently and preserve edits', t=>{
  const cwd = project(t);
  for (const [agent,folder] of [['codex','.agents'],['claude','.claude'],['cursor','.cursor']]) {
    const argv = ['--project','.', '--agent',agent];
    const first = run(cwd,install,...argv);
    assert.equal(first.status,0,first.stderr);
    const target = path.join(cwd,folder,'skills/xahau-hooks-dev');
    const files = fs.readFileSync(path.join(root,'package-files.txt'),'utf8').trim().split(/\r?\n/);
    const copied = fs.readdirSync(target,{recursive:true}).filter(f=>fs.statSync(path.join(target,f)).isFile());
    assert.deepEqual(copied.map(x=>x.split(path.sep).join('/')).sort(),files.sort());
    assert.ok(!files.some(x=>/(^|\/)(\.git|build|node_modules|\.env)(\/|$)/.test(x)));
    const builder = path.join(target,'scripts/build-hook.mjs');
    assert.equal(run(cwd,builder,'--help').status,0);
    fs.writeFileSync(builder,'local edits');
    assert.notEqual(run(cwd,install,...argv).status,0);
    assert.equal(fs.readFileSync(builder,'utf8'),'local edits');
  }
});

test('builder rejects ambiguous input, network flags and stale output',t=>{
  const cwd = project(t);
  const args = ['--example','minimal','--compile-only'];
  for(const tail of [['--source','hook.c'],['--submit'],['--out','.'],['--guard','checker']])
    assert.notEqual(run(cwd,build,...args,...tail).status,0);
  assert.deepEqual(fs.readdirSync(cwd),[]);
});

test('custom build retains lint warnings and never implies guard or policy success',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const cwd = project(t);
    const src = fs.readFileSync(path.join(root,'assets/examples/minimal.c'),'utf8');
    fs.writeFileSync(path.join(cwd,'demo.c'),src.replace('(void)context;', '(void)context; otxn_type();'));
    const r = run(cwd,build,'--source','demo.c','--out','run','--compile-only');
    assert.equal(r.status,0,r.stdout+r.stderr);
    const evidence = JSON.parse(r.stdout);
    assert.equal(evidence.lint,'REVIEW_REQUIRED');
    assert.equal(evidence.structure,'NOT_CONFIGURED');
    assert.equal(evidence.guard,'NOT_RUN');
    assert.equal(evidence.result,'COMPILED_ONLY');
    assert.ok(WebAssembly.validate(fs.readFileSync(evidence.wasm)));
});
