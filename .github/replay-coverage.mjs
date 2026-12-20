import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Fixed counts belong to these examples only. Check the saved cases against unmodified WASM.
for(const [folder,total] of [['evidence',32],['owner-evidence',18],['relay-evidence',34]]){
  const dir=path.join(process.env.RUNNER_TEMP,folder);
  const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file)));
  const {modules}=read('report.json');
  const {summary,handlers}=read('coverage.json');
  assert.deepEqual(summary.issues,[]);
  assert.equal(summary.extended.total,total,folder);
  assert.equal(summary.extended.covered,total,folder);
  let replayed=0;
  for(const handler of handlers){
    const mod=modules.find(m=>m.name===handler.name);
    assert.equal(mod.sha256,handler.sha256);
    for(const {file} of handler.added){
      execFileSync(process.execPath,['scripts/mock-hook.mjs','--wasm',mod.wasm,'--cases',path.join(dir,file)],
        {stdio:['ignore','ignore','inherit']});
      replayed++;
    }
  }
  console.log(folder, 'baseline',summary.baseline.covered,'extended',total,'replayed',replayed);
}
