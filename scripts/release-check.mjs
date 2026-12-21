import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {verifyRelease} from './release-manifest.mjs';
import {args,main,print,required,jsonFile,writeJSON} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
function run(cwd,script,...argv){
  const p=spawnSync(process.execPath,[script,...argv],{cwd,stdio:['ignore','pipe','inherit'],encoding:'utf8',maxBuffer:16*1024*1024});
  if(p.error)throw p.error;
  if(p.status!==0)throw new Error(path.basename(script)+' failed in '+cwd);
  if(argv.includes('--summary')){
    assert.equal(p.stdout,'');
    return;
  }
  return JSON.parse(p.stdout);
}

function check(report,network){
  assert.equal(report.result,'PASS');
  assert.equal(report.guard,'PASS');
  assert.equal(report.deployment,'LOCAL_STANDALONE');
  assert.equal(report.properties.result,'PASS');
  const c=report.coverage;
  assert.ok(c.baseline.total>0 && c.baseline.covered>0 && c.extended.covered>=c.baseline.covered);
  assert.equal(c.ledgerHandlers,c.handlers);
  assert.deepEqual(c.issues,[]);
  for(const l of network?[report.ledger,report.propertyLedger]:[report.ledger]){
    assert.equal(l.networkId,2133900);
    assert.equal(l.node,'STOPPED');
    assert.equal(l.finalStateMatches,true);
    assert.match(l.installHash,/^[A-F0-9]{64}$/i);
    if(network){
      assert.equal(l.installations,2);
      assert.equal(l.emissions,3);
      assert.equal(l.callbacks,3);
      assert.equal(l.generations,2);
    }
  }
  if(network)assert.equal(report.ledger.source,'network.candidate.json');
  else{
    assert.equal(c.handlers,2);
    assert.ok(report.projectCases>=4 && report.ledger.rollbacks>0);
    assert.equal(report.businessRules,'DECLARED_CHECKS_PASS');
  }
}

main(()=>{
  const a=args(process.argv.slice(2),['--out'],['--help']);
  if(a['--help'])return print({usage:'node scripts/release-check.mjs --out NEW_DIR',scope:'Installs tools and runs disposable local ledgers. Keep the output outside the package.'});
  const out=path.resolve(required(a['--out'],'--out'));
  const rel=path.relative(root,out);
  if(!rel || (!path.isAbsolute(rel)&&rel.split(path.sep)[0]!=='..'))throw new Error('Use a fresh directory outside the package');
  fs.mkdirSync(out);
  const report={result:'FAIL',installs:[],runs:[]};
  try{
    report.manifest=verifyRelease(root);
    report.package=run(root,'scripts/validate-package.mjs');
    const project=path.join(out,'first hook');
    run(root,'scripts/init-project.mjs','--template','shared-state','--out',project,'--name','first-hook');
    const files=fs.readFileSync(path.join(root,'package-files.txt'),'utf8').trim().split(/\r?\n/);
    for(const [agent,folder] of [['codex','.agents'],['claude','.claude'],['cursor','.cursor'],['antigravity','.agents']]){
      const workspace=agent==='antigravity'?path.join(out,'second workspace'):project;
      if(workspace!==project)fs.mkdirSync(workspace);
      const installed=run(root,'scripts/install-skill.mjs','--agent',agent,'--project',workspace);
      const base=path.join(workspace,folder,'skills','xahau-hooks-dev');
      assert.equal(installed.files,files.length);
      assert.deepEqual(verifyRelease(base),report.manifest);
      for(const f of files)assert.ok(fs.readFileSync(path.join(root,f)).equals(fs.readFileSync(path.join(base,f))),f);
      run(workspace,path.join(base,'scripts/test-project.mjs'),'--help');
      report.installs.push(agent);
    }
    for(const name of ['cold','offline','discovery']){
      const start=Date.now(),network=name==='discovery';
      const options=network?['--new','relay-source','--project','../relay']:[];
      if(name!=='cold')options.push('--offline');
      const script='.agents/skills/xahau-hooks-dev/scripts/test-project.mjs';
      let r;
      if(network){
        run(project,script,...options,'--ledger','--summary');
        const build=path.join(out,'relay/hook/build');
        const runs=fs.readdirSync(build).filter(n=>n.startsWith('test-'));
        assert.equal(runs.length,1);
        const evidence=path.join(build,runs[0]);
        assert.match(fs.readFileSync(path.join(evidence,'summary.txt'),'utf8'),/Isolated node  STOPPED/);
        r=jsonFile(path.join(evidence,'report.json'));
        assert.equal(r.out,evidence);
      }else r=run(project,script,'--ledger',...options);
      const saved=jsonFile(path.join(r.out,'report.json'));
      assert.deepEqual(saved,r);
      report.runs.push({name,seconds:(Date.now()-start)/1000,out:r.out,performance:r.performance,ledger:r.ledger,propertyLedger:r.propertyLedger,coverage:r.coverage});
      check(saved,network);
      if(name==='offline'){
        const cold=jsonFile(path.join(report.runs[0].out,'report.json'));
        assert.notEqual(r.out,cold.out);
        assert.equal(cold.performance.hits,0);
        assert.equal(r.performance.hits,r.modules.length);
        assert.ok(r.artifacts.every(m=>m.guard==='PASS'&&m.structure==='PASS'));
        assert.deepEqual(r.modules.map(m=>m.sha256),cold.modules.map(m=>m.sha256));
        assert.deepEqual(r.coverage.baseline,cold.coverage.baseline);
        assert.equal(r.ledger.cases,cold.ledger.cases);
      }
    }
    assert.deepEqual(verifyRelease(root),report.manifest);
    report.result='PASS';
  }catch(e){report.error=e.message;throw e;}
  finally{writeJSON(path.join(out,'release.json'),report);}
  print(report);
});
