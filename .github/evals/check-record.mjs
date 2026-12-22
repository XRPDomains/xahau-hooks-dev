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
  const required={codex:'Codex',antigravity:'Antigravity','claude-code':'Claude Code'};
  const rows=['| Agent | Scenarios passed | Required fields correct |','|---|---:|---:|'];
  const readme=read('README.md').split('<!-- agent-results-start -->')[1]?.split('<!-- agent-results-end -->')[0];
  for(const id of [...Object.keys(required),'cursor','grok']){
    const metadata='.github/evals/'+(id==='codex'?'record':id+'-record')+'.json';
    const answers='.github/evals/'+id+'-answers.json';
    if(!required[id]&&!fs.existsSync(metadata)&&!fs.existsSync(answers))continue;
    const record=JSON.parse(read(metadata));
    const name=required[id]??id;
    if(required[id])assert.equal(record.agent.split(' (')[0],name,'Wrong agent record for '+id);
    const results=checkRecord(id,record,read(answers).trim());
    const sum=field=>results.reduce((n,r)=>n+r[field],0);
    const row='| '+name+' | '+results.filter(r=>!r.failed.length).length+'/'+results.length+' | '+sum('passed')+'/'+sum('total')+' |';
    if(required[id])assert.ok(readme?.includes(row),'Update README score for '+name);
    rows.push(row);
  }
  const table=rows.join('\n')+'\n';
  console.log(table);
  if(process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Recorded agent decisions\n\n'+table);
}

function checkRecord(id,record,answers){
  if(record.skillVersion!==version)
    console.warn('::warning::'+id+' replay uses a different skill version. Collect a fresh blind run for this release.');
  // Reconstruct the original input for a version-only release. Keep the blind run's digest intact.
  const original = skill.replace(versionLine, (_, start, current, end) => start + record.skillVersion + end);
  assert.deepEqual(record.inputs, {...inputs, skill: hash(original)}, 'Stale agent run. Collect fresh blind responses to the current skill and prompts.');
  assert.equal(record.answers, hash(answers), 'Agent response changed');
  const raw=JSON.parse(answers);
  assert.deepEqual(Object.keys(raw).sort(),prompts(true).map(p=>p.id).sort(),id+' scenario IDs changed');
  const score=evaluate(raw,true);
  console.log(id,record.skillVersion,record.skillBlob??record.commit,score.results);
  assert.equal(score.result,'PASS',id+' contract regression');
  return score.results;
}
