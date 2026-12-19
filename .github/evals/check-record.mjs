import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prompts} from '../../scripts/eval-contracts.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const read = name => fs.readFileSync(name, 'utf8').replaceAll('\r\n', '\n');
const skill = read('SKILL.md');
const versionLine = /^(metadata:\n  version: ")(\d+\.\d+\.\d+)(")$/m;
const version = skill.match(versionLine)?.[2];
assert.ok(version, 'Missing skill version');
const inputs = {
  skill: hash(skill),
  prompts: hash(JSON.stringify(prompts())),
};
if (process.argv.includes('--inputs')) {
  console.log(JSON.stringify({skillVersion: version, inputs}));
} else {
  const record = JSON.parse(read('.github/evals/record.json'));
  // Reconstruct the original input for a version-only release. Keep the blind run's digest intact.
  const original = skill.replace(versionLine, (_, start, current, end) => start + record.skillVersion + end);
  assert.deepEqual(record.inputs, {...inputs, skill: hash(original)}, 'Stale agent run. Collect fresh blind responses to the current skill and prompts.');
  assert.equal(record.answers, hash(read('.github/evals/codex-answers.json').trim()), 'Agent response changed');
  console.log('Recorded response from '+record.agent+' on '+record.commit);
}
