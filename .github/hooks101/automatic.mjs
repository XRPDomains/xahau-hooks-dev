import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {propose} from '../../scripts/compatibility-repair.mjs';
import {digest} from '../../scripts/handler-inputs.mjs';

const out=process.argv[2];
const read=file=>JSON.parse(fs.readFileSync(path.join(out,file)));
const copy=path.join(out,'candidates');
const entries=[];
fs.cpSync(fs.realpathSync(path.join(out,'original')),copy,{recursive:true,errorOnExist:true,force:false});
for(const row of read('default/batch.json').items){
  if(row.guard==='PASS')continue;
  const file=path.join(copy,row.source);
  const text=fs.readFileSync(file,'utf8');
  assert.equal(digest(text),row.sourceSha256);
  const plan=propose(text,path.basename(file),row.diagnostics);
  assert.ok(plan.edits.length||plan.legacy,row.source);
  fs.writeFileSync(file,plan.text);
  entries.push({source:row.source,guardRepair:plan.guardRepair,originalCounts:row.instructionCounts,edits:plan.edits,legacy:plan.legacy,sha256:digest(plan.text)});
}
assert.equal(entries.length,20);
assert.equal(entries.filter(e=>e.legacy).length,14);
assert.equal(entries.filter(e=>e.edits.length).length,7);
assert.deepEqual(entries.filter(e=>e.guardRepair).map(e=>e.guardRepair.trigger).sort(),['instruction-budget','unsupported-import']);
const manifest=path.join(out,'targets.json');
fs.writeFileSync(manifest,JSON.stringify(entries.map(e=>e.source)));
const run=spawnSync(process.execPath,['scripts/build-hooks.mjs','--source',copy,'--manifest',manifest,
  '--legacy-payment','--out',path.join(out,'automatic')],{stdio:'inherit'});
const rows=read('automatic/batch.json').items;
assert.equal(rows.length,entries.length);
for(const [i,row] of rows.entries()){
  const entry=entries[i];
  assert.equal(row.source,entry.source);
  assert.equal(row.sourceSha256,entry.sha256);
  assert.equal(Boolean(row.compatibility),entry.legacy);
  assert.equal(row.build,'PASS');
  assert.equal(row.guard,'PASS');
  Object.assign(entry,{wasm:row.sha256,verifiedCounts:row.instructionCounts,build:row.build,guard:row.guard});
}
fs.writeFileSync(path.join(out,'automatic.json'),JSON.stringify(entries,null,2)+'\n');
console.log('Automatic candidates',rows.filter(r=>r.build==='PASS').length,'built,',
  rows.filter(r=>r.guard==='PASS').length,'Guard PASS');
assert.equal(run.status,0);
