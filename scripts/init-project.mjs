import fs from 'node:fs';
import {contactCases} from './contact-cases.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {args, main, print, required} from './lib.mjs';
main(() => {
  const a=args(process.argv.slice(2),['--out','--name','--template'],['--help']);
  if(a['--help'])return print({usage:'node init-project.mjs --out /new/project/path --name my-hook [--template minimal|owner-setting|contact-book|auto-forward|relay|relay-source|multi-handler|shared-state|workflow|pickup]',
    note:'Creates a new source layout only; no toolchain installation, git initialization, network access or deployment. Refuses an existing destination. Parent directory must exist.'});
  const out=path.resolve(required(a['--out'],'--out'));
  const name=required(a['--name'],'--name');
  if(!/^[a-z][a-z0-9-]{0,62}$/.test(name))throw new Error('Use a lowercase project name, 1..63 characters');
  if(fs.existsSync(out))throw new Error('Destination already exists; no files changed');
  if(!fs.statSync(path.dirname(out)).isDirectory())throw new Error('Parent must be an existing directory');
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  // Read bundled assets before creating anything, so a broken package fails cleanly.
  const contract=fs.readFileSync(path.join(root,'assets/project-contract.md'),'utf8');
  const sourceOnly=a['--template']==='relay-source';
  const template=sourceOnly?'relay':a['--template']??'minimal';
  if(!['minimal','owner-setting','contact-book','auto-forward','relay','multi-handler','shared-state','workflow','pickup'].includes(template))throw new Error('Expected minimal, owner-setting, contact-book, auto-forward, relay, relay-source, multi-handler, shared-state, workflow or pickup template');
  const examples=['shared-state','workflow','pickup'].includes(template)?[]:template==='multi-handler'?['minimal','owner-setting','contact-book']:[template];
  const files={
    'README.md':`# ${name}\n\nXahau Hook project scaffold. No production build or deployment has been performed.\n\n1. Complete protocol/contract.md.\n2. Select and pin headers, compiler, optimizer, cleaner and guard checker.\n3. Replace the teaching hook with the reviewed operations and tests.\n4. Verify the cleaned artifact and target network before any authorized deployment.\n\nSee docs/architecture/README.md and docs/review/README.md.\n`,
    '.gitignore':'hook/build/\nnode_modules/\n.env\n.env.*\n*.seed\n*.pem\n',
    'protocol/contract.md':contract,

    'hook/toolchain/README.md':'# Toolchain\n\nRecord immutable image/repository identities, headers, versions, commands, expected imports/exports and validator limits here. No compiler or checker is installed by this scaffold.\n',
    'tests/README.md':'# Verification\n\nOrganize native helper tests, production-WASM probes, node tests and live evidence separately. Begin with invariants from protocol/contract.md. Record NOT_RUN stages explicitly.\n',
    'scripts/README.md':'# Project operations\n\nAdd reviewed build and direct RPC scripts here. Keep signer configuration external. Require explicit target network and account for writes.\n',
    'deployments/README.md':'# Public deployments\n\nStore network-specific artifact identity, installed HookHashes/configuration, transaction hashes and verification evidence. Do not store seeds or infer a deployment from a local build.\n',
    'docs/architecture/README.md':'# Architecture\n\nDocument execution routing, operation authority, state lifecycle, key/layout versions and recovery invariants. Use protocol/contract.md as the application contract.\n',
    'docs/review/README.md':'# Review evidence\n\nKeep actionable findings, reproductions, fixes, regression results and unresolved production gates here. Separate static, mocked and native evidence.\n'
  };
  for(const example of examples){
    const source=fs.readFileSync(path.join(root,'assets/examples',example+'.c'),'utf8');
    const policy=fs.readFileSync(path.join(root,'assets',(example==='relay'?'auto-forward':example)+'-artifact-policy.json'),'utf8');
    if(template==='multi-handler'){
      const header=example==='minimal'?'common.h':'owner.h';
      files['hook/src/handlers/'+example+'.c']=source.replace('"hookapi.h"','"'+header+'"').replace('0, 0, 1007)','0, 0, ROUTING_ERROR)');
      files['hook/config/policies/'+example+'.json']=policy;
    }else{
      files['hook/src/hook.c']=source;
      files['protocol/policy.json']=policy;
    }
  }
  if(template==='relay'){
    const policy=JSON.parse(files['protocol/policy.json']);
    policy.allowedImports=policy.requiredImports=policy.requiredImports.filter(i=>
      !/^env\.(otxn_param|meta_slot|slot_subfield|slot):/.test(i));
    files['protocol/policy.json']=JSON.stringify(policy,null,2)+'\n';
    const network={version:1,accounts:{
      payer:[],splitter:[{name:'main',params:{a:'$relay',b:'$recipient'}}],
      relay:[{name:'main',params:{a:'$recipient'}}],recipient:[]
    },payments:[
      {from:'payer',to:'splitter',amount:'1000000'},
      {parent:0,via:'main',from:'splitter',to:'relay',amount:'100'},
      {parent:0,via:'main',from:'splitter',to:'recipient',amount:'50'},
      {parent:1,via:'main',from:'relay',to:'recipient',amount:'25'}
    ]};
    network.expectState=network.payments.slice(1).map((p,i)=>({account:p.from,handler:p.via,payment:i+1,value:'02'}));
    files['README.md']+='\nRun `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --ledger` with the skill installed. The two routing accounts mark each child ID as pending (01) and settled (02). This fixed-payment exercise is for a disposable node only.\n';
    if(!sourceOnly)files['tests/network.json']=JSON.stringify(network,null,2)+'\n';
  }
  if(template==='pickup'){
    const names=['stock','assign','collect'];
    files['hook/config/handlers.json']=JSON.stringify(names)+'\n';
    for(const [i,name] of names.entries()){
      const policy=JSON.parse(fs.readFileSync(path.join(root,'assets/setting-limit-policy.json'),'utf8'));
      policy.allowedImports.push('env.otxn_param:function','env.state_set:function');
      if(i!==2)policy.allowedImports=policy.allowedImports.filter(x=>x!=='env.state:function');
      policy.requiredImports=[...policy.allowedImports];
      files['hook/config/policies/'+name+'.json']=JSON.stringify(policy,null,2)+'\n';
      const body=[
        ['uint8_t count[1]={1};','if(state_set((uint32_t)count,1,(uint32_t)stock,32)!=1) return rollback(0,0,3001);'],
        ['if(otxn_param((uint32_t)owner,20,(uint32_t)"recipient",9)!=20) return rollback(0,0,3002);',
         'if(state_set((uint32_t)owner,20,(uint32_t)permit,32)!=20) return rollback(0,0,3003);'],
        ['uint8_t count[1], sender[20];',
         'if(state((uint32_t)count,1,(uint32_t)stock,32)!=1 || count[0]!=1) return rollback(0,0,3004);',
         'if(state((uint32_t)owner,20,(uint32_t)permit,32)!=20) return rollback(0,0,3005);',
         'if(otxn_field((uint32_t)sender,20,sfAccount)!=20) return rollback(0,0,3006);',
         'for(uint32_t j=0; _g(2,21), j<20; ++j) if(sender[j]!=owner[j]) return rollback(0,0,3007);',
         'count[0]=0;',
         'if(state_set((uint32_t)count,1,(uint32_t)stock,32)!=1) return rollback(0,0,3008);']
      ][i];
      files['hook/src/handlers/'+name+'.c']=[
        '#include "hookapi.h"',
        '/* Offline exercise for one pickup. */',
        'int64_t hook(uint32_t ctx)',
        '{',
        '    _g(1,1);',
        '    if(ctx || otxn_type()!=ttINVOKE) return accept(0,0,0);',
        '    uint8_t dest[20], action[1], stock[32]={1}, permit[32]={2}, owner[20];',
        '    if(otxn_param((uint32_t)action,1,(uint32_t)"task",4)!=1 || action[0]!='+(i+1)+') return accept(0,0,0);',
        '    if(otxn_field((uint32_t)dest,20,sfDestination)!='+(i===2?'20':'DOESNT_EXIST')+') return rollback(0,0,3000);',
        ...body.map(line=>'    '+line),
        '    return accept(0,0,0);',
        '}',''
      ].join('\n');
    }
    files['README.md']+='\nAfter compiler setup run `node .agents/skills/xahau-hooks-dev/scripts/generate-chain.mjs --project . --prepare --target collect --out hook/build/trial`. Inspect prerequisites.json, each omitted step and the alternate peer.\n';
  }
  if(template==='workflow'){
    const names=['request','approve','dispatch'];
    files['hook/config/handlers.json']=JSON.stringify(names)+'\n';
    const policy=JSON.parse(fs.readFileSync(path.join(root,'assets/setting-limit-policy.json'),'utf8'));
    policy.allowedImports.push('env.otxn_param:function','env.state_set:function');
    policy.requiredImports=[...policy.allowedImports];
    for(const [i,name] of names.entries()){
      files['hook/config/policies/'+name+'.json']=JSON.stringify(policy,null,2)+'\n';
      files['hook/src/handlers/'+name+'.c']=[
        '#include "hookapi.h"',
        '/* Local exercise. One order per account. */',
        'int64_t hook(uint32_t ctx)',
        '{',
        '    _g(1,1);',
        '    if (ctx || otxn_type()!=ttINVOKE) return accept(0,0,0);',
        '    uint8_t dest[20], action[1], key[32]={1}, phase[1];',
        '    if (otxn_field((uint32_t)dest,20,sfDestination)!=DOESNT_EXIST) return accept(0,0,0);',
        '    if (otxn_param((uint32_t)action,1,(uint32_t)"action",6)!=1 || action[0]!='+(i+4)+') return accept(0,0,0);',
        '    int64_t size=state((uint32_t)phase,1,(uint32_t)key,32);',
        '    if ('+(i?'size!=1 || phase[0]!='+i:'size!=DOESNT_EXIST')+') return rollback(0,0,'+(2001+i)+');',
        '    phase[0]='+(i+1)+';',
        '    if (state_set((uint32_t)phase,1,(uint32_t)key,32)!=1) return rollback(0,0,2004);',
        '    return accept(0,0,0);',
        '}',''
      ].join('\n');
    }
    files['README.md']+='\nAfter compiler setup run `node .agents/skills/xahau-hooks-dev/scripts/generate-chain.mjs --project . --sequence --out hook/build/trial`. Review sequence.json and the controls before accepting chain.json.\n';
  }
  if(template==='shared-state'){
    const asset=file=>fs.readFileSync(path.join(root,'assets',file),'utf8');
    files['hook/config/handlers.json']='["writer","limit"]\n';
    files['hook/src/handlers/writer.c']=asset('examples/owner-setting.c');
    files['hook/config/policies/writer.json']=asset('owner-setting-artifact-policy.json');
    files['hook/src/handlers/limit.c']=asset('setting-limit.c');
    files['hook/config/policies/limit.json']=asset('setting-limit-policy.json');
    files['tests/chain.json']=asset('setting-limit-suite.json');
    files['README.md']+='\nWriter stores eight bytes. Limit reads the same key and rejects levels above nine in the last byte. Keep both handlers in the same namespace and in manifest order.\n';
  }
  if(template==='multi-handler'){
    files['tests/chain.json']=fs.readFileSync(path.join(root,'assets/multi-hook-suite.json'),'utf8');
    files['hook/config/handlers.json']=JSON.stringify(examples,null,2)+'\n';
    files['hook/src/common.h']='#include "hookapi.h"\n';
    files['hook/src/owner.h']='#include "common.h"\n#define ROUTING_ERROR 1007\n';
    files['README.md']+=[
      '', '## Three independent build targets', '',
      'The manifest gives build order only. These examples have different parameter contracts. Do not install them together as an Invoke chain without designing routing first.',
      'After installing the skill and setting up its compiler and checker, run this command from the project root. Remove --wsl Ubuntu with Linux Node. Use the installed agent directory in place of .agents when needed.',
      '', '```sh',
      'node .agents/skills/xahau-hooks-dev/scripts/build-handlers.mjs --source hook/src --manifest hook/config/handlers.json --policies hook/config/policies --wsl Ubuntu --out hook/build/first',
      '```', '',
      'For a repeat add --previous hook/build/first/handlers.json and change --out to a new directory. Add --plan to preview. Editing owner.h affects the two stateful writers. Editing common.h affects all three.', ''
    ].join('\n');
  }
  if(['owner-setting','shared-state'].includes(template)){
    const shared=template==='shared-state';
    const write={handler:shared?'writer':'main',key:'00'.repeat(31)+'01',parameter:'setting',bytes:8,prefix:'01',
      ...(shared?{maxLastByte:9}:{})};
    files['protocol/invariants.json']=JSON.stringify({version:1,write},null,2)+'\n';
  }
  if(template==='relay'&&!sourceOnly){
    const payments={maxChildren:2,maxDepth:2,maxBps:10000,requireCallback:true};
    files['protocol/invariants.json']=JSON.stringify({version:1,payments},null,2)+'\n';
  }
  if(template==='owner-setting'){
    files['protocol/contract.md'] = [
      '# Owner setting example', '',
      'Route Invoke. Only a sender equal to the Hook account with Destination absent may write. Directed Invoke passes through unchanged.',
      'Parameter setting uses seven ASCII name bytes and exactly eight opaque value bytes. Store version 01 followed by the value at the 32-byte key ending in 01 with all preceding bytes zero.',
      'Success returns 0. Roll back on account read failure (1001), sender mismatch (1002), invalid length (1003), failed write (1004) or unexpected Destination read error (1007).',
      'Before changing the layout, select a namespace and check existing records and migration requirements. The template below contains open decisions.', '', contract
    ].join('\n');
    files['tests/owner.json']=fs.readFileSync(path.join(root,'assets/owner-setting.mock.json'),'utf8');
    files['README.md']+='\nOwner self-Invoke writes exactly eight bytes under setting.\n';
  }
  if(template==='contact-book'){
    const schema=fs.readFileSync(path.join(root,'assets/contact-book.interface.json'),'utf8');
    files['protocol/interface.json']=schema;
    files['tests/contacts.json']=JSON.stringify(contactCases(JSON.parse(schema)),null,2)+'\n';
    files['protocol/contract.md']=[
      '# Contact book', '',
      'Only the owner can set a contact through Invoke without Destination. Directed Invoke and other transaction types pass through unchanged.',
      'Send op 01, name (1 to 28 nonzero bytes) and addr (20 raw bytes). The client encodes UTF-8. C checks byte length and NUL only.',
      'Use CTCT followed by name and right zero padding to 32 bytes. Store version 01 then addr. Replacement preserves all other keys.',
      'Rollback codes cover account read (1001), wrong sender (1002), operation (1003), name (1004), address (1005), write (1006) and routing read (1007).',
      'Review protocol/interface.json and tests/contacts.json alongside every C change. Treat the generated expectations as a baseline for review.', '',contract
    ].join('\n');
  }
  if(template==='owner-setting'||template==='contact-book'){
    const cases=template==='contact-book'?'contacts':'owner';
    const build='node .agents/skills/xahau-hooks-dev/scripts/build-hook.mjs --source hook/src/hook.c --policy protocol/policy.json --cases tests/'+cases+'.json';
    files['README.md']+=[
      '', '## First local build', '',
      'After installing the skill in this project, run one command from the project root. For Claude Code replace .agents with .claude. For Cursor use .cursor.',
      '', 'Windows Node with Ubuntu WSL', '', '```sh', build+' --setup --wsl Ubuntu --out hook/build/first', '```',
      '', 'Linux or Node inside WSL', '', '```sh', build+' --setup --out hook/build/first', '```',
      '', 'First setup downloads dependencies and builds the checker. For a repeat omit --setup and choose a fresh output directory. Inspect evidence.json and mock.json there.', ''
    ].join('\n');
  }
  if(files['tests/chain.json']){
    files['README.md']+=[
      '', '## Local multi-Hook test', '',
      'After installing the skill and setting up its compiler and checker, use these commands from the project root. Omit --wsl Ubuntu with Linux Node. Use new output paths on each run.',
      '', '```sh',
      'node .agents/skills/xahau-hooks-dev/scripts/build-handlers.mjs --source hook/src --manifest hook/config/handlers.json --policies hook/config/policies --wsl Ubuntu --out hook/build/suite',
      'node .agents/skills/xahau-hooks-dev/scripts/test-chain.mjs --suite tests/chain.json --build hook/build/suite --out hook/build/mock.json',
      '```', '',
      'The offline runner checks execution order, return codes and exact state changes. For isolated node checks see references/multi-hook-testing.md in the installed skill.', '',
      '## Generate more regression cases', '',
      'Use the previous build and copy only the routing from the example. This command keeps the handwritten suite intact.', '',
      '```sh',
      'node .agents/skills/xahau-hooks-dev/scripts/generate-chain.mjs --project . --routing tests/chain.json --build hook/build/suite --out hook/build/generated',
      '```', '',
      'Inspect report.json and compare chain.json with the intended contract. Keep the reviewed expectations fixed when testing a later build.', ''
    ].join('\n');
  }
  files['README.md']+='\n## Build and test in one command\n\nFrom the project root with the skill installed locally, run `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --project .`. First use installs missing compiler and guard tools. Check summary.txt and report.json in the displayed run directory. No wallet or submission is involved.\n';
  fs.mkdirSync(out);
  for(const [relative,content] of Object.entries(files)){
    const destination=path.join(out,relative);fs.mkdirSync(path.dirname(destination),{recursive:true});
    fs.writeFileSync(destination,content,{flag:'wx'});
  }
  print({directory:out,template,files:Object.keys(files).length,result:'SOURCE_SCAFFOLD_CREATED',build:'NOT_RUN',deployment:'NOT_RUN'});
});
