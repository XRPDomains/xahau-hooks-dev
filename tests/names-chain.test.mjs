import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {names,loadNames,verifyRoutes} from '../assets/examples/deploy/probe-names.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const run=(file,...args)=>spawnSync(process.execPath,[path.join(root,file),...args],{encoding:'utf8',timeout:30000});

test('chain input requires exactly the expected ordered handlers and completed checks',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'names-chain-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const save=(result,order)=>fs.writeFileSync(path.join(dir,'handlers.json'),JSON.stringify({result,items:order.map(name=>({name}))}));
  save('PLANNED',names);
  assert.throws(()=>loadNames(dir,dir),/CHECKED/);
  save('CHECKED',names.slice().reverse());
  assert.throws(()=>loadNames(dir,dir),assert.AssertionError);
  save('CHECKED',names.slice(1));
  assert.throws(()=>loadNames(dir,dir),assert.AssertionError);
});
test('offline route checker requires complete scenarios and exact activation',()=>{
  const modules=names.map(name=>({name,invoke:true}));
  assert.throws(()=>verifyRoutes({modules,steps:[]}),assert.AssertionError);
  const steps=['other-version','set-address','set-text','clear-text','profile','owner-mismatch','invalid-op','invalid-profile','after-rollback'].map(name=>({name}));
  assert.throws(()=>verifyRoutes({modules,steps}),assert.AssertionError);
});
test('offline native replay checks exact receipts and rejects altered snapshots, order and rollback codes',
  {skip:!process.env.XAHAU_NAMES_REPLAY},t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chain replay '));
    t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
    const {evidence,handlers,fixture}=JSON.parse(fs.readFileSync(process.env.XAHAU_NAMES_REPLAY));
    const file=path.join(dir,'copy.json');
    function check(edit){
      const data=JSON.parse(fs.readFileSync(evidence));
      edit(data);
      fs.writeFileSync(file,JSON.stringify(data));
      return run('scripts/check-names-chain.mjs','--names-dir',handlers,'--fixture-dir',fixture,'--evidence',file);
    }
    const pass=check(()=>{});
    assert.equal(pass.status,0,pass.stderr);
    assert.equal(JSON.parse(pass.stdout).transactions,17);
    for(const mutate of [
      d=>{d.steps[5].records['00'.repeat(32)]='FF';},
      d=>d.receipts[9].receipt.meta.HookExecutions.reverse(),
      d=>{d.receipts[13].receipt.meta.HookExecutions[1].HookExecution.HookReturnCode='4';},
      d=>{d.receipts[6].receipt.Hooks[1].Hook.HookNamespace='00'.repeat(32);},
      d=>{d.receipts[16].receipt.validated=false;},
      d=>{d.receipts[7].receipt.meta.HookExecutions.pop();}
    ])assert.equal(check(mutate).status,1);
});
