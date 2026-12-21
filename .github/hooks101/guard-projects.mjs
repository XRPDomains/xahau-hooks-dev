import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {propose} from '../../scripts/compatibility-repair.mjs';

const root=process.argv[2];
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file)));
const plans=read('automatic.json').filter(e=>e.guardRepair);
assert.equal(plans.length,2);
const reports=[];
for(const [i,plan] of plans.entries()){
  const project=path.join(root,'project-'+i);
  const out=project+'-results';
  fs.mkdirSync(path.join(project,'protocol'),{recursive:true});
  fs.mkdirSync(path.join(project,'tests'));
  const text=fs.readFileSync(path.join(root,'original',plan.source),'utf8');
  const file=path.join(project,'hook.c');
  fs.writeFileSync(file,text);

  // Explicit application capabilities. Neither the local default nor this policy allows memcpy.
  const policy=JSON.parse(fs.readFileSync('assets/local-test-policy.json'));
  policy.allowedImports.push('env.etxn_details:function','env.etxn_fee_base:function','env.ledger_seq:function');
  fs.writeFileSync(path.join(project,'protocol/policy.json'),JSON.stringify(policy));
  const event={kind:'parent',id:'01'.repeat(32),ledger:100,transaction:{
    name:'unconfigured',type:'Payment',route:'incoming',amount:'1',params:{},fixture:{}}};
  const input={version:1,scenarios:[{name:'before setup',events:[event]}]};
  fs.writeFileSync(path.join(project,'tests/async-input.json'),JSON.stringify(input));
  const r=spawnSync(process.execPath,['scripts/test-project.mjs','--project',project,'--repair',
    '--offline','--agent-report','--out',out],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  const report=JSON.parse(r.stdout);
  assert.equal(report.repair.status,'VERIFIED_CANDIDATE');
  assert.equal(report.guard,'PASS');
  assert.equal(fs.readFileSync(file,'utf8'),text);
  const record=JSON.parse(fs.readFileSync(path.join(out,'repair.json'))).entries[0];
  assert.equal(record.candidateSha256,plan.sha256);
  assert.equal(record.guardRepair.wasmSha256,plan.wasm);
  assert.ok(record.guardRepair.verifiedCounts.every(n=>n>0&&n<=65535));
  reports.push(record.guardRepair);

  // Vary all project identifiers and suffix data independently of the pinned example.
  const renamed=text.replace(/\b(?:prefix_buffer|prefix_key|prefix_len|full_uri|uri_pos|txn|URI_OUT|URI_TO_BUF|BYTES_LEN|PREPARE_REMIT_TXN|final_uri_len)\b/g,s=>'other_'+s)
    .replace("'.', 'j', 's', 'o', 'n'","'.', 'd', 'a', 't', 'a'");
  const next=source=>propose(source,'different.c',record.diagnostics);
  assert.ok(next(renamed).guardRepair);
  assert.equal(next(renamed.replace('[1000]','[300]')).edits.length,0);
  assert.equal(next(renamed.replace('0x75U','0x76U')).edits.length,0);
  assert.equal(next(renamed.replace('other_uri_pos = 0','other_uri_pos = 1')).edits.length,0);
}
fs.writeFileSync(path.join(root,'guard-projects.json'),JSON.stringify(reports,null,2)+'\n');
