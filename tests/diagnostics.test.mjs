import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {diagnoseBuild} from '../scripts/build-diagnostics.mjs';

test('compiler hints preserve location and do not mistake unrelated notes for errors',()=>{
  const rows=diagnoseBuild([
    "C:\\my hooks\\test.c:64:12: error: expected ';' after expression",
    "/src/limit.c:71:13: error: redefinition of 'otxn_drops'",
    '/src/limit.c:61:13: note: previous definition is here',
    "/src/a.c:68:5: error: call to undeclared function 'TRAVCEVAR'",
    "/src/b.c:22:3: error: use of undeclared identifier 'PREPARE_PAYMENT_SIMPLE_SIZE'"
  ].join('\n'),'compile');
  assert.deepEqual(rows.map(r=>r.code),['missing-semicolon','redefinition','undeclared-name','legacy-payment']);
  assert.equal(rows[0].file,'C:\\my hooks\\test.c');
  assert.equal(rows[1].line,71);
  assert.equal(rows[1].column,13);
});

test('guard hints distinguish budget, rejected import and unknown checker failures',()=>{
  const [budget]=diagnoseBuild('execution count: 123735\nGuardCheck Maximum possible instructions exceed 65535','guard');
  assert.equal(budget.limit,65535);assert.equal(budget.observed,123735);
  assert.equal(diagnoseBuild('does not appear in the hook_api function set: "memcpy"','guard')[0].code,'unsupported-import');
  assert.deepEqual(diagnoseBuild('failed to run checker','guard'),[]);
});

const root=fileURLToPath(new URL('../',import.meta.url));
test('owner template is editable, ships a policy and exercises the saved value offline',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner template '));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const run=(file,...args)=>spawnSync(process.execPath,[path.join(root,'scripts',file),...args],{cwd:dir,encoding:'utf8',timeout:120000});
    const init=run('init-project.mjs','--out','owner','--name','owner','--template','owner-setting');
    assert.equal(init.status,0,init.stderr);
    const build=run('build-hook.mjs','--source','owner/hook/src/hook.c','--policy','owner/protocol/policy.json','--compile-only','--out','result');
    assert.equal(build.status,0,build.stderr+build.stdout);
    assert.equal(JSON.parse(build.stdout).structure,'PASS');
    const mock=run('mock-hook.mjs','--wasm',JSON.parse(build.stdout).wasm,'--cases','owner/tests/owner.json','--timeout-ms','5000');
    assert.equal(mock.status,0,mock.stderr+mock.stdout);
    assert.equal(JSON.parse(mock.stdout).cases.length,6);
  });
