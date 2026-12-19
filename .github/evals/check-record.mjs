import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prompts} from '../../scripts/eval-contracts.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const read = name => fs.readFileSync(name, 'utf8').replaceAll('\r\n', '\n');
const inputs = {
  skill: hash(read('SKILL.md')),
  prompts: hash(JSON.stringify(prompts())),
};
if (process.argv.includes('--inputs')) {
  console.log(JSON.stringify(inputs));
} else {
  const record = JSON.parse(read('.github/evals/record.json'));
  assert.deepEqual(record.inputs, inputs, 'Stale agent run. Collect fresh blind responses to the current skill and prompts.');
  assert.equal(record.answers, hash(read('.github/evals/codex-answers.json').trim()), 'Agent response changed');
  console.log('Recorded response from '+record.agent+' on '+record.commit);
}
