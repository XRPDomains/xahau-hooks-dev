import {nodeBinary,withStandalone} from '../scripts/standalone.mjs';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const dir=process.env.RUNNER_TEMP;
const handlers=path.join(dir,'checked'),fixture=path.join(dir,'fixture'),evidence=path.join(dir,'receipts.json');

// Require exact per-handler interfaces, independently of the compiled output.
const policies=path.join(dir,'policies');
fs.mkdirSync(policies);
const interfaces=JSON.parse(fs.readFileSync(new URL('./fixture-interfaces.json',import.meta.url)));
for(const [name,spec] of Object.entries(interfaces)){
  const imports=spec.imports.split(' ').map(api=>'env.'+api+':function');
  const exports=spec.exports.split(' ').map(api=>api+':function');
  fs.writeFileSync(path.join(policies,name+'.json'),JSON.stringify({
    maxBytes:65535,allowedImports:imports,requiredImports:imports,
    allowedExports:exports,requiredExports:exports
  }));
}
function build(script,args){
  execFileSync(process.execPath,['scripts/'+script+'.mjs',...args],{stdio:['ignore','ignore','inherit']});
}
build('build-handlers',['--source',process.env.XAHAU_NAMES_SOURCE,
  '--manifest',path.join(dir,'example/hook/config/handlers.json'),'--policies',policies,
  '--inline-helpers','--out',handlers]);
build('build-hook',['--source','assets/name-chain-fixture.c','--policy','assets/name-chain-policy.json','--out',fixture]);

// Record fresh receipts on a new node. Keep the journal and keys off uploaded artifacts.
await withStandalone(await nodeBinary(null,true),null,{},key=>{
  execFileSync(process.execPath,['assets/examples/deploy/probe-auto-forward-local.mjs','--node-key',key,
    '--names-dir',handlers,'--fixture-dir',fixture,'--out',evidence],{stdio:['ignore','ignore','inherit']});
});
fs.writeFileSync(process.env.XAHAU_NAMES_REPLAY,JSON.stringify({handlers,fixture,evidence}));
