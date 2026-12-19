import assert from 'node:assert/strict';
import {jsonFile} from './lib.mjs';
import {pin} from './standalone.mjs';

const run=jsonFile(process.argv[2]);
assert.equal(process.platform,'linux');
assert.equal(run.result,'PASS');
assert.equal(run.guard,'PASS');
assert.equal(run.deployment,'LOCAL_STANDALONE');
assert.equal(run.ledger.node,'STOPPED');
assert.equal(run.ledger.networkId,2133900);
assert.equal(run.ledger.version,pin.version);
assert.equal(run.ledger.sha256,pin.sha256);
assert.equal(run.ledger.finalStateMatches,true);
assert.equal(run.businessRules,'DECLARED_CHECKS_PASS');
assert.equal(run.coverage.ledgerHandlers,2);
assert.ok(run.ledger.cases>run.ledger.rollbacks && run.ledger.rollbacks>0);
assert.ok(run.invariants.ledger.checks>0);
console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,
  version:run.ledger.version,cases:run.ledger.cases,checks:run.invariants.ledger.checks}));
