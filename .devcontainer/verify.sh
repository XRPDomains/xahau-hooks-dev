#!/usr/bin/env bash
set -euo pipefail
# Use a clean installation to exclude host caches and optional dependencies.
work=$(mktemp -d)
echo "Temporary test workspace: $work"
node scripts/install-skill.mjs --agent antigravity --project "$work"
cd "$work/.agents/skills/xahau-hooks-dev"
node scripts/doctor.mjs --out "$work/host.json" > /dev/null
node -e "const h=require(process.argv[1]).checks.ledgerHost; console.log(h); if(h.status!=='HOST_TOOLS_OBSERVED')process.exit(1)" "$work/host.json"
node scripts/test-project.mjs --new owner-setting --project "$work/demo" --ledger --agent-report > "$work/online.json"
node scripts/test-project.mjs --project "$work/demo" --ledger --offline --agent-report > "$work/offline.json"
node --input-type=module - "$work" <<'JS'
import fs from 'node:fs';
import assert from 'node:assert/strict';
for (const mode of ['online','offline']) {
  const result=JSON.parse(fs.readFileSync(process.argv[2]+'/'+mode+'.json','utf8'));
  assert.equal(result.result,'PASS');
  assert.equal(result.guard,'PASS');
  assert.equal(result.node,'STOPPED');
  assert.equal(result.cases.passed,6);
  assert.equal(result.cases.failed,0);
  assert.ok(result.cases.ledger>0);
  console.log(mode,result.cases);
}
JS
