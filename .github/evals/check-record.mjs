import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prompts,evaluate} from '../../scripts/eval-contracts.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const read = name => fs.readFileSync(name, 'utf8').replaceAll('\r\n', '\n');
const skill = read('SKILL.md');
const versionLine = /^(metadata:\n  version: ")(\d+\.\d+\.\d+)(")$/m;
const version = skill.match(versionLine)?.[2];
assert.ok(version, 'Missing skill version');
const inputs = {
  skill: hash(skill),
  prompts: hash(JSON.stringify(prompts(true))),
};
if (process.argv.includes('--inputs')) {
  console.log(JSON.stringify({skillVersion: version, inputs}));
} else {
  for(const id of ['codex','claude-code','cursor','antigravity','grok']){
    const metadata='.github/evals/'+(id==='codex'?'record':id+'-record')+'.json';
    const answers='.github/evals/'+id+'-answers.json';
    if(id!=='codex'&&!fs.existsSync(metadata)&&!fs.existsSync(answers))continue;
    checkRecord(id,JSON.parse(read(metadata)),read(answers).trim());
  }
}

function checkRecord(id,record,answers){
  if(record.skillVersion!==version)
    console.warn('::warning::'+id+' replay uses a different skill version. Collect a fresh blind run for this release.');
  // Reconstruct the original input for a version-only release. Keep the blind run's digest intact.
  const original = skill.replace(versionLine, (_, start, current, end) => start + record.skillVersion + end);
  assert.deepEqual(record.inputs, {...inputs, skill: hash(original)}, 'Stale agent run. Collect fresh blind responses to the current skill and prompts.');
  assert.equal(record.answers, hash(answers), 'Agent response changed');
  const score=evaluate(JSON.parse(answers),true);
  console.log(id,record.skillVersion,record.skillBlob??record.commit,score.results);
  assert.equal(score.result,'PASS',id+' contract regression');
}
