import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const dir=path.resolve(process.argv[2]);
const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file)));
const [original,legacy,adapted]=['default','raw','complete'].map(name=>read(name+'/batch.json'));
const ledger=read('ledger.json'),scenarios=read('cases.json'),probes=read('checks.json');
const snapshot=JSON.parse(fs.readFileSync(new URL('./outcomes.json',import.meta.url)));
const counts=run=>[run.total,run.compiled,run.guarded];
assert.deepEqual(counts(original),[110,92,90]);
assert.deepEqual(counts(legacy),[110,105,103]);
assert.deepEqual(counts(adapted),[110,110,110]);
assert.equal(original.checkerHash,adapted.checkerHash);
assert.equal(legacy.checkerHash,adapted.checkerHash);
assert.equal(ledger.node,'STOPPED');
assert.equal(ledger.passed,110);
assert.equal(probes.loaded,110);
assert.equal(probes.scenarios,11);
assert.equal(scenarios.length,20);
assert.equal(new Set(ledger.rows.map(r=>r.source)).size,110);
const rows=adapted.items.map((item,i)=>{
  const a=original.items[i],b=legacy.items[i],r=ledger.rows[i];
  assert.equal(a.source,item.source);
  assert.equal(b.source,item.source);
  assert.equal(r.source,item.source);
  assert.equal(r.sha256,item.sha256);
  assert.equal(a.sourceSha256,b.sourceSha256);
  const patched=item.sourceSha256!==a.sourceSha256;
  assert.equal(patched,b.guard!=='PASS',item.source);
  if(!patched)assert.equal(item.sha256,b.sha256,item.source);
  if(a.build==='PASS')assert.equal(a.sha256,b.sha256,item.source);
  assert.equal(item.guard,'PASS');
  assert.equal(r.result,'PASS');
  assert.deepEqual([r.ledger.outcome,r.ledger.code,r.ledger.emissions],snapshot[item.source],item.source);
  return {source:item.source,original:[a.build,a.guard],legacyPayment:[b.build,b.guard],
    patched,usesLegacyHeader:!!item.compatibility,guard:item.guard,wasm:item.sha256,lintFindings:item.findings,
    transaction:r.transaction,outcome:r.ledger.outcome};
});
const children=ledger.rows.flatMap(r=>[...(r.children??[]),...(r.mints??[])]);
assert.equal(children.length,13);
assert.equal(new Set(children.map(c=>c.hash)).size,13);
assert.ok(children.every(c=>c.result==='tesSUCCESS'));
const candidates=read('automatic.json'),guardLedger=read('guard-ledger.json');
const combined=original.items.map(item=>item.guard==='PASS'?item:candidates.find(c=>c.source===item.source));
assert.equal(new Set(combined.map(r=>r.source)).size,110);
assert.ok(combined.every(r=>r.build==='PASS'&&r.guard==='PASS'));
assert.equal(read('automatic/batch.json').checkerHash,original.checkerHash);
assert.equal(guardLedger.passed,2);
assert.equal(guardLedger.node,'STOPPED');
assert.equal(read('guard-cases.json').length,8);
const mints=guardLedger.rows.flatMap(r=>r.mints);
assert.equal(mints.length,6);
assert.ok(mints.every(m=>m.result==='tesSUCCESS'));
const summary={automatic:{unchanged:110-candidates.length,repaired:candidates.length,guarded:combined.length,
  guardProjects:read('guard-projects.json'),guardCases:8,guardLedger:guardLedger.passed,settledMints:mints.length},
  revision:fs.readFileSync(path.join(dir,'revision.txt'),'utf8').trim(),
  node:ledger.version,extraFeatures:ledger.extraFeatures,checker:adapted.checkerHash,
  original:counts(original),legacyPayment:counts(legacy),adapted:counts(adapted),
  patched:rows.filter(r=>r.patched).length,mockLoaded:probes.loaded,
  targetedMockChecks:scenarios.length+probes.scenarios,verifiedExecutions:ledger.passed,
  accepted:rows.filter(r=>r.outcome==='accept').length,rollbacks:rows.filter(r=>r.outcome==='rollback').length,
  settledChildren:children.length,lintReview:adapted.review};
fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify({summary,rows},null,2)+'\n');
console.log(summary);
