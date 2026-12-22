import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnosticExcerpt} from '../scripts/run-feedback.mjs';
import {compareRelease} from '../scripts/check-node-release.mjs';
import {evaluate,prompts} from '../scripts/eval-contracts.mjs';

test('extended scenarios check workflow decisions and retain the original contract protocol',()=>{
  const cases=prompts(true);
  assert.equal(new Set(cases.map(c=>c.id)).size,15);
  assert.deepEqual(cases.slice(0,3),prompts());
  assert.ok(cases.every(c=>!Object.hasOwn(c,'expected')));
  const score=evaluate({review:{edit:false,repair:true},candidate:{deploy:true}},true);
  assert.equal(score.result,'FAIL');
  assert.deepEqual(score.results.find(c=>c.id==='review').failed,['repair']);
  assert.ok(score.results.find(c=>c.id==='candidate').failed.includes('deploy'));
  assert.equal(score.results.find(c=>c.id==='async').passed,0);
});


test('diagnostics retain context and final compiler error',()=>{
  const excerpt=diagnosticExcerpt('build hook.c\n'+'x'.repeat(5000)+'\nmissing header');
  assert.ok(excerpt.length<=700);
  assert.match(excerpt,/^build hook.c/);
  assert.match(excerpt,/missing header$/);
  assert.equal(diagnosticExcerpt('short'),'short');
});
test('node pin comparison handles dates, numeric build numbers and unknown tags',()=>{
  const pin='2026.9.30-release+99';
  assert.equal(compareRelease(pin,pin),'current');
  assert.equal(compareRelease('2026.10.1-release+1',pin),'newer');
  assert.equal(compareRelease('2026.9.30-release+100',pin),'newer');
  assert.equal(compareRelease('2026.8.30-release+110',pin),'older');
  assert.equal(compareRelease('unexpected',pin),'review');
});
test('contract scorer rejects missing cases, wrong layouts and broader authority',()=>{
  const answers={
    setting:{trigger:'Invoke',authority:'owner',route:'self',action:'write',bytes:9,version:1,offset:1,width:8,invalid:'rollback',writeFailure:'rollback',directed:'ignore',stateWrite:true,emit:false},
    counter:{trigger:'Payment',authority:'any',route:'incoming',action:'increment',bytes:4,version:null,offset:0,width:4,endian:'big',invalid:'rollback',writeFailure:'rollback',stateWrite:true,emit:false},
    limit:{trigger:'Payment',authority:'any',route:'incoming',action:'limit',maxDrops:1000,invalid:'rollback',bytes:0,version:null,offset:null,width:0,stateWrite:false,emit:false}
  };
  assert.deepEqual(prompts().map(p=>p.id),Object.keys(answers));
  assert.equal(evaluate(answers).result,'PASS');
  answers.setting.authority='any';
  answers.counter.width=8;
  delete answers.limit;
  const r=evaluate(answers);
  assert.equal(r.result,'FAIL');
  assert.deepEqual(r.results[0].failed,['authority']);
  assert.deepEqual(r.results[1].failed,['width']);
  assert.equal(r.results[2].passed,0);
});
