import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const run=(cwd,script,...args)=>spawnSync(process.execPath,[path.join(root,'scripts',script+'.mjs'),...args],
  {cwd,encoding:'utf8',timeout:90000});
function project(t) {
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'contact project '));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const result=run(base,'init-project','--name','contacts','--out','contact list','--template','contact-book');
  assert.equal(result.status,0,result.stderr);
  return path.join(base,'contact list');
}

test('contact scaffold freezes the wire contract and exact state snapshots',t=>{
  const cwd=project(t);
  const read=file=>JSON.parse(fs.readFileSync(path.join(cwd,file)));
  assert.deepEqual(read('protocol/interface.json'),JSON.parse(fs.readFileSync(path.join(root,'assets/contact-book.interface.json'))));
  const {cases}=read('tests/contacts.json');
  assert.equal(cases.length,16);
  const alice='43544354616c696365'.padEnd(64,'0');
  const previous={[alice]:'01'+'11'.repeat(20)};
  for(const c of cases.slice(0,13)) assert.deepEqual(c.expect.state,previous,c.name);
  const final=cases.at(-1).expect.state;
  assert.equal(final[alice],'01'+'22'.repeat(20));
  assert.equal(final['43544354'+'c3a9'.repeat(14)],'01'+'22'.repeat(20));
  assert.equal(final['4354435461'.padEnd(64,'0')],'01'+'22'.repeat(20));
  assert.equal(Object.keys(final).length,3);
});

test('contact build rejects an incorrect neighbor-state expectation',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const cwd=project(t);
    const verify=out=>run(cwd,'build-hook','--source','hook/src/hook.c','--policy','protocol/policy.json',
      '--cases','tests/contacts.json','--compile-only','--out',out);
    const pass=verify('first');
    assert.equal(pass.status,0,pass.stderr+pass.stdout);
    assert.equal(JSON.parse(pass.stdout).caseCount,16);
    const file=path.join(cwd,'tests/contacts.json');
    const data=JSON.parse(fs.readFileSync(file));
    // Object insertion order has no meaning in a state snapshot.
    data.cases.at(-2).expect.state=Object.fromEntries(Object.entries(data.cases.at(-2).expect.state).reverse());
    delete data.cases.at(-1).expect.state['4354435461'.padEnd(64,'0')];
    fs.writeFileSync(file,JSON.stringify(data));
    const fail=verify('changed');
    assert.equal(fail.status,1);
    assert.deepEqual(JSON.parse(fail.stdout).failedCases,['replace alice only']);
    const report=JSON.parse(fs.readFileSync(path.join(cwd,'changed/mock.json')));
    assert.deepEqual(report.cases.at(-1).mismatches,['state']);
    assert.deepEqual(report.cases.at(-2).mismatches,[]);
});

test('mock-only version change preserves older neighbors until each contact is rewritten',
  {skip:!fs.existsSync(path.join(root,'assets/toolchain/node_modules/hooks-compiler'))},t=>{
    const cwd=project(t);
    const read=file=>JSON.parse(fs.readFileSync(path.join(cwd,file)));
    const build=(out,file)=>{
      const r=run(cwd,'build-hook','--source','hook/src/hook.c','--policy','protocol/policy.json',
        '--cases',file,'--compile-only','--out',out);
      assert.equal(r.status,0,r.stderr+r.stdout);
      return read(out+'/mock.json');
    };
    const before=build('v1','tests/contacts.json');
    const initialState=before.cases.at(-1).result.state;
    const alice='43544354616c696365'.padEnd(64,'0');
    assert.equal(initialState[alice],'01'+'22'.repeat(20));
    // This synthetic writer is confined to the temporary project. No reader or ledger migration.
    const source=path.join(cwd,'hook/src/hook.c');
    const original=fs.readFileSync(source,'utf8');
    assert.ok(original.includes('record[21]={1}'));
    fs.writeFileSync(source,original.replace('record[21]={1}','record[21]={2}'));
    const prior=read('tests/contacts.json').cases;
    const cases=['directed Invoke','failed replacement','create alice'].map(name=>{
      const item=prior.find(c=>c.name===name);
      item.expect.state={...initialState};
      return item;
    });
    cases[2].expect.state[alice]='02'+'11'.repeat(20);
    fs.writeFileSync(path.join(cwd,'tests/upgrade.json'),JSON.stringify({initialState,cases}));
    const after=build('v2','tests/upgrade.json');
    assert.notEqual(after.identity.originalSha256,before.identity.originalSha256);
    assert.deepEqual(after.cases.at(-1).result.state,cases[2].expect.state);
});
