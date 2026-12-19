import fs from 'node:fs';
import {finishRun,diagnosticExcerpt} from './run-feedback.mjs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {args,integer,jsonFile,main,print,writeJSON} from './lib.mjs';
import {agentSummary,discover as discoverProject,preview} from './agent-report.mjs';
import {hashFile} from './handler-inputs.mjs';
import {dependencyReport,npmCommand} from './doctor-lib.mjs';
import {analyzeModule,installationSeeds,seedsFor,singleCases} from './project-cases.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const exists=fs.existsSync;
const read=p=>exists(p)?jsonFile(p):null;
const option=(k,v)=>v?[k,v]:[];
function invoke(command,argv,log){
  const p=spawnSync(command,argv,{cwd:root,shell:false,windowsHide:true,encoding:'utf8',timeout:600000,maxBuffer:32*1024*1024});
  const details=[p.error?.message,p.stderr,p.stdout].filter(Boolean).join('\n');
  if(log)fs.writeFileSync(log,details);
  if(p.error||p.status!==0)throw new Error(diagnosticExcerpt([p.error?.message,p.stdout,p.stderr].filter(Boolean).join('\n'))||'Command failed');
}
const node=(name,argv,log)=>invoke(process.execPath,[path.join(root,'scripts',name+'.mjs'),...argv],log);
async function execute(){
  const started=performance.now();
  delete process.env.XAHAU_BATCH_KEY;
  delete process.env.XAHAU_PIPELINE_CACHE;
  const options=args(process.argv.slice(2),['--project','--out','--new','--wsl','--params','--hook-params','--retry-params','--target','--max-cases','--budget','--depth','--payment','--xahaud','--seed','--runs','--coverage-budget','--min-branch-coverage'],
    ['--discover-network','--ledger','--offline','--compile-only','--inline-helpers','--no-cache','--summary','--agent-report','--source-only','--dry-run','--help']);
  if(options['--help'])return print({usage:'node scripts/test-project.mjs [--project DIR] [--new TEMPLATE] [--out NEW_DIR] [--discover-network] [--ledger [--xahaud FILE]] [--offline] [--no-cache] [--summary | --agent-report] [--dry-run] [--source-only] [--compile-only] [--wsl DISTRO] [--inline-helpers] [--target NAME] [--params key=hex] [--hook-params key=hex] [--coverage-budget N] [--min-branch-coverage PERCENT] [--seed UINT32] [--runs 0..64] [--payment DROPS] [--retry-params key=hex] [--max-cases N] [--depth N] [--budget N]',
    setup:'Installs missing pinned tools in the skill directory. Only --ledger starts a disposable local node, signs and submits to it.'});
  if(options['--agent-report']&&options['--summary'])throw new Error('Choose --summary or --agent-report');
  if(options['--source-only']){
    const bad=Object.keys(options).find(k=>!['--project','--source-only','--dry-run','--offline','--agent-report'].includes(k));
    if(bad)throw new Error('Cannot combine --source-only with '+bad);
  }
  if(options['--ledger']&&options['--compile-only'])throw new Error('Ledger deployment requires guard. Remove --compile-only.');
  if(options['--xahaud']&&!options['--ledger'])throw new Error('Use --xahaud only with --ledger');
  const coverageBudget=integer(Number(options['--coverage-budget']??16),0,64,'coverage budget');
  const minimum=options['--min-branch-coverage']===undefined?null:integer(Number(options['--min-branch-coverage']),0,100,'minimum branch coverage');
  const seed=integer(Number(options['--seed']??42),0,4294967295,'property seed');
  const runs=options['--runs']===undefined?undefined:integer(Number(options['--runs']),0,64,'property runs');
  const limit=integer(Number(options['--max-cases']??32),1,100,'max cases');
  const project=path.resolve(options['--project']??'.');
  const slug=path.basename(project).toLowerCase().replace(/[^a-z0-9-]+/g,'-').slice(0,63);
  if(options['--new']&&exists(project))throw new Error('Project already exists. Omit --new to test it or choose a fresh --project directory.');
  if(!options['--new']&&!exists(project))throw new Error('Project directory missing. Check --project or use --new shared-state to create a starter.');
  if(options['--dry-run']||options['--source-only']){
    const result=preview(root,project,options);
    const exit=result.result==='BLOCKED'?1:0;
    process.exitCode=exit;
    return print(options['--agent-report']?agentSummary(result,exit):result);
  }
  if(options['--new'])node('init-project',['--name',/^[a-z]/.test(slug)?slug:'my-hook','--template',options['--new'],'--out',project]);
  if(!fs.statSync(project).isDirectory())throw new Error('Expected project directory');
  const local=(...p)=>path.join(project,...p);
  const base=local('hook','build');
  const out=options['--out']?path.resolve(options['--out']):path.join(base,'test-'+randomUUID());
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.mkdirSync(out);
  const dest=(...p)=>path.join(out,...p);
  const journal=dest('coverage-inputs.jsonl');
  let measured;
  const report={project,out,scope:'LOCAL',deployment:'NOT_RUN',nativeSettlement:'NOT_RUN',
    stages:[],warnings:[],projectCases:0,failedProjectCases:0,generatedCases:0,guard:'NOT_RUN',businessRules:'REVIEW_REQUIRED'};
  let last=started;
  const stage=(name,status,detail={})=>{
    const now=performance.now();
    report.stages.push({name,status,...detail,elapsedMs:Math.round(now-last)});
    last=now;
  };
  let current='discovery',failed=false,partial=false;
  const run=(label,script,argv)=>{
    current=label;
    process.stderr.write('[hook] '+label+'\n');
    node(script,argv,dest(label+'.log'));
  };
  async function check(name,work,file){
    current=name;
    try{await work();}
    catch(error){
      failed=true;
      const details=read(dest(name+'.json'));
      const rows=details?.cases??details?.results??[];
      const failures=rows.filter(c=>c.assertions==='FAIL'||c.result==='FAIL'||c.result?.outcome==='trap');
      if(file){
        report.projectCases+=rows.length;
        report.failedProjectCases+=failures.length;
      }
      const message=failures.length?failures.map(c=>c.name+' ['+(c.mismatches??[]).join(', ')+']').join(', '):error.message;
      stage(name,'FAIL',{file,error:message,log:name+'.log',counted:failures.length>0});
    }
  }
  function discoverSources(){
    const layout=discoverProject(project);
    const {names,multi,batch,source}=layout;
    report.kind=multi?'MULTI':'SINGLE';
    report.handlers=names;
    if(options['--target']&&!names.includes(options['--target']))throw new Error('Target must be a manifest handler');
    if(options['--inline-helpers']&&!batch)throw new Error('Inlining requires a handler manifest');
    stage('discovery','PASS',{sources:names.map(source)});
    return layout;
  }
  function prepareCompiler(){
    current='compiler';
    const compilerReady=()=>dependencyReport(root,'assets/toolchain').every(d=>d.available);
    if(!compilerReady()){
      if(options['--offline'])throw new Error('Compiler missing. Run once without --offline.');
      const npm=npmCommand();
      if(!npm)throw new Error('Install Node and npm first');
      process.stderr.write('[hook] installing pinned compiler\n');
      invoke(npm.command,[...npm.argv.slice(0,-1),'ci','--ignore-scripts','--no-audit','--no-fund','--prefix',path.join(root,'assets/toolchain')],dest('compiler.log'));
      if(!compilerReady())throw new Error('Compiler dependencies unavailable after setup');
    }
    stage('compiler','PASS');
  }
  // A missing guard permits mock diagnostics but blocks ledger execution.
  function prepareGuard(){
    current='guard-setup';
    const guardDir=path.join(root,'build/guard'),proof=path.join(guardDir,'provenance.json'),checker=path.join(guardDir,'guard_checker');
    let skip=!!options['--compile-only'];
    const windows=process.platform==='win32';
    if(!windows&&options['--wsl'])throw new Error('--wsl requires Windows Node');
    const wsl=windows?['--wsl',options['--wsl']??read(proof)?.wsl??'Ubuntu']:[];
    if(!skip&&(!exists(checker)||!exists(proof))){
      try{
        if(options['--offline'])throw new Error('Checker missing. Run once without --offline.');
        run('guard-setup','setup-guard',['--out',guardDir,...wsl]);
        stage('guard-setup','PASS');
      }catch(error){
        skip=true;failed=true;
        stage('guard-setup','FAIL',{error:error.message});
        report.warnings.push('Tests continue without guard. Check g++ and, on Windows, the WSL distribution.');
      }
    }
    return {skip,wsl};
  }
  async function buildHooks({manifest,batch,names,multi,src,single,source},{skip,wsl}){
    current='build';
    const build=dest('build'),projectPolicy=local('protocol/policy.json');
    const configured=!batch&&fs.lstatSync(projectPolicy,{throwIfNoEntry:false});
    if(configured&&!exists(projectPolicy))throw new Error('Cannot read protocol/policy.json');
    const {explore,hasRegressions}=await import('./property-tests.mjs');
    const properties=!!options['--ledger']||runs!==undefined||options['--seed']!==undefined||hasRegressions(project);
    const fallback=!batch&&!configured&&properties;
    const policy=fallback?path.join(root,'assets/local-test-policy.json'):projectPolicy;
    if(fallback){
      report.artifactPolicy='LOCAL_TEST_DEFAULT';
      report.warnings.push('No protocol/policy.json. Applying the bundled local test policy. Review imports and exports before release.');
    }
    const flags=skip?['--compile-only']:wsl;
    const buildArgs=batch?['--source',src,'--manifest',manifest,'--policies',local('hook/config/policies'),
      ...(options['--inline-helpers']?['--inline-helpers']:[])]:['--source',single,...(exists(policy)?['--policy',policy]:[])];
    if(!options['--no-cache'])process.env.XAHAU_PIPELINE_CACHE=JSON.stringify([fs.realpathSync(project),batch?'handlers':single]);
    try{run('build',batch?'build-handlers':'build-hook',[...buildArgs,'--out',build,...flags]);}
    finally{
      delete process.env.XAHAU_PIPELINE_CACHE;
      const evidence=read(path.join(build,batch?'handlers.json':'evidence.json'));
      if(evidence){
        report.artifacts=(batch?evidence.items:[{...evidence,name:'main'}]).map(({name,build,structure,guard,errors,findings,bytes})=>({name,build,structure,guard,errors,findings,bytes}));
        for(const row of report.artifacts){
          const record=read(path.join(build,batch?row.name:'','artifact/build.json'));
          row.cache=record?.cache??(options['--no-cache']?'DISABLED':'NOT_RUN');
        }
        for(const row of report.artifacts)if(row.findings)report.warnings.push(row.name+' has '+row.findings+' lint findings to review.');
        if(!skip){
          if(report.artifacts.every(item=>item.guard==='PASS'))report.guard='PASS';
          else if(report.artifacts.some(item=>item.guard==='FAIL'))report.guard='FAIL';
        }
      }
    }
    stage('build','PASS',{guard:report.guard});
    if(!batch&&!exists(policy))report.warnings.push('No protocol/policy.json. Project import/export policy was not checked.');
    const modules=names.map(name=>analyzeModule(name,source(name),path.join(build,batch?name:'','artifact/hook.cleaned.wasm')));
    const emitters=modules.filter(m=>m.emits);
    if(options['--target']&&(!multi||emitters.length||!modules.some(m=>m.imports.includes('state'))||!modules.some(m=>m.imports.includes('state_set')))){
      partial=true;
      report.warnings.push('Target preparation requires synchronous handlers with state reads and writes.');
    }
    report.modules=modules.map(m=>({name:m.name,wasm:m.wasm,sha256:hashFile(m.wasm),emit:m.emits,cbak:m.callback}));
    return {modules,build,emitters,properties,explore};
  }
  async function runMockTests({names,multi},{modules,build,emitters,properties}){
    current='mock';
    const wasm=modules[0].wasm,asyncBuild=multi?['--build',build]:['--wasm',wasm];
    const tests=local('tests'),files=exists(tests)?fs.readdirSync(tests).filter(f=>f.endsWith('.json')).sort():[];
    const networkFile=files.includes('network.json');
    let asyncSupplied=false,routing,context;
    if(multi&&exists(path.join(tests,'context.json')))context=path.join(tests,'context.json');
    if(multi&&exists(path.join(tests,'routing.json')))routing=path.join(tests,'routing.json');
    const reached=new Set();
    function observe(runs){for(const [name] of runs)reached.add(name);}
    function asyncStats(folder,origin){
      const r=jsonFile(path.join(folder,'report.json'));
      for(const [i,s] of r.scenarios.entries()){
        for(const t of jsonFile(path.join(folder,'trace-'+(i+1)+'.json')).trace)observe(t.runs);
        if(s.unexercisedCallbackFaults.length)report.warnings.push('Callback fault not reached in '+s.name);
      }
      report[origin]+=r.scenarios.length;
      return {scenarios:r.scenarios.length,children:r.scenarios.reduce((n,s)=>n+s.children,0),callbacks:r.scenarios.reduce((n,s)=>n+s.callbacks,0)};
    }
    for(const [i,file] of files.entries()){
      const label='project-'+(i+1),input=path.join(tests,file),folder=dest(label);
      await check(label,async()=>{
        const data=jsonFile(input);
        if(file==='network.json'){
          if(['--payment','--params','--hook-params','--retry-params','--target'].some(k=>options[k]!==undefined))
            throw new Error('Set routes and parameters in tests/network.json instead of passing generator overrides');
          if(files.includes('ledger.json'))throw new Error('Select either network.json or ledger.json');
          const {network,simulate}=await import('./payment-network.mjs');
          const result=await simulate(network(data,build,names,!!options['--ledger']));
          writeJSON(dest('network.json'),{plan:data,names,...result});
          for(const t of result.trace)for(const r of t.runs)reached.add(r.name);
          report.projectCases+=result.trace.length;
          stage(label,'PASS',{file,cases:result.trace.length});
        }else if(file==='ledger.json'){
          stage(label,'CONFIG',{file});
        }else if(multi&&(file==='context.json'||file==='routing.json')){
          if(file==='routing.json'&&!Array.isArray(data?.hooks))throw new Error('Expected hooks array for routing');
          stage(label,'CONFIG',{file});
        }else if(Array.isArray(data?.scenarios)){
          asyncSupplied=true;
          const frozen=Object.hasOwn(data,'expected');
          run(label,'test-async',[...asyncBuild,frozen?'--suite':'--record',input,'--out',folder]);
          stage(label,frozen?'PASS':'OBSERVED',{file,...asyncStats(folder,frozen?'projectCases':'generatedCases')});
        }else if(Array.isArray(data?.cases)&&data.hooks){
          if(!multi)throw new Error('Chain suite requires multiple handlers');
          if(!routing||file==='chain.json'&&path.basename(routing)!=='routing.json')routing=input;
          if(!context&&file==='chain.json'&&(data.initialState||data.account||data.peer))context=input;
          run(label,'test-chain',['--suite',input,'--build',build,'--out',folder+'.json']);
          const r=jsonFile(folder+'.json');
          for(const c of r.results)observe(c.runs);
          report.projectCases+=r.results.length;
          stage(label,'PASS',{file,cases:r.results.length});
        }else if(Array.isArray(data?.cases)&&!multi){
          run(label,'mock-hook',['--wasm',wasm,'--cases',input,'--out',folder+'.json','--timeout-ms','3000']);
          reached.add(names[0]);
          report.projectCases+=data.cases.length;
          stage(label,'PASS',{file,cases:data.cases.length});
        }else if(['chain.json','async.json','mock.json','async-input.json'].includes(file)||file.endsWith('.mock.json'))
          throw new Error('Unrecognized test format in '+file);
        else stage(label,'SKIPPED',{file,reason:'Unrecognized JSON format'});
      },file);
    }
    current='invariants-mock';
    const ruleFile=local('protocol','invariants.json');
    const rules=exists(ruleFile)?jsonFile(ruleFile):undefined;
    let supplementalTimeline=false;
    const explicit=options['--discover-network'];
    const auto=(properties||!!rules?.payments)&&emitters.some(m=>m.hints.triggers.includes('PAYMENT')||
      (!m.hints.triggers.length&&m.imports.includes('prepare')))&&
      !asyncSupplied&&!routing&&!context&&!files.includes('ledger.json')&&!options['--retry-params'];
    const discover=!networkFile&&(explicit||auto);
    if(explicit&&(networkFile||files.includes('ledger.json')||routing||context||asyncSupplied||options['--retry-params']||options['--target']))
      throw new Error('Discovery needs a project without declared network, ledger, routing, context or async fixtures and without retry or target options.');
    if(discover&&!failed)await check('network-discovery',async()=>{
      const {discoverNetwork}=await import('./discover-network.mjs');
      const log={};
      try{
        // Speculative search attempts do not count toward the baseline.
        delete process.env.XAHAU_TEST_CAPTURE;
        let result;
        try{result=await discoverNetwork(modules,build,options,log);}
        finally{process.env.XAHAU_TEST_CAPTURE=journal;}
        const {network,simulate}=await import('./payment-network.mjs');
        await simulate(network(result.plan,build,names,!!options['--ledger']));
        supplementalTimeline=!explicit&&!multi&&result.trace.length===2&&modules[0].callback&&
          modules[0].installation.parameters.some(p=>p.capacity===20)&&!result.plan.payments[0].params;
        writeJSON(dest('network.json'),result);
        writeJSON(dest('network.candidate.json'),result.plan);
        for(const t of result.trace)for(const r of t.runs)reached.add(r.name);
        report.generatedCases+=result.trace.length;
        report.warnings.push('Discovered payment routes and amounts are observations. Review network.candidate.json before adopting it as tests/network.json.');
        stage('network-discovery','OBSERVED',{cases:result.trace.length,attempts:log.attempts,accounts:log.accounts});
      }finally{writeJSON(dest('network-discovery.json'),log);}
    });
    if(networkFile||(discover&&!supplementalTimeline)){
      stage('generation','SKIPPED',{reason:networkFile?'Using project payment network with WASM replay.':'Network discovery selected.'});
    }else if(emitters.length){
      if(!asyncSupplied)await check('async',()=>{
        if(emitters.length>1)throw new Error('Provide tests/async-input.json with per-handler child IDs for multiple emitters.');
        const m=emitters[0],installation=installationSeeds(m,options['--hook-params']);
        const {cases}=seedsFor(m,options['--params'],limit);
        const payment=options['--payment']??(m.hints.triggers.includes('PAYMENT')?'1000000':undefined);
        const seed=payment?options['--params']:Object.entries(cases[0]?.params??{}).map(([k,v])=>k+'='+v).join(',');
        const folder=dest('async');
        run('async','test-async',[...asyncBuild,'--generate',...(multi?['--emitter',m.name,...option('--routing',routing)]:[]),
          ...option('--params',seed),...option('--hook-params',installation),...option('--payment',payment),
          ...option('--retry-params',options['--retry-params']),'--out',folder]);
        stage('async','OBSERVED',asyncStats(folder,'generatedCases'));
      });
      stage('generation','SKIPPED',{reason:'Emissions require timeline fixtures. Synchronous project suites still run.'});
    }else{
      if(!asyncSupplied)stage('async','NOT_APPLICABLE',{reason:'No emit import'});
      if(multi&&options['--hook-params'])report.warnings.push('Synchronous multi-Hook generation uses transaction parameters. Supply hookParameters in project fixtures for installation values.');
      if(!multi)await check('generation',async()=>{
        const m=modules[0],generated=await singleCases(m,options['--params'],limit,installationSeeds(m,options['--hook-params']));
        const input=dest('generated.json');
        writeJSON(input,{cases:generated.cases});
        run('generation','mock-hook',['--wasm',wasm,'--cases',input,'--out',dest('verification.json'),'--timeout-ms','3000']);
        report.warnings.push(...generated.warnings);
        report.generatedCases+=generated.cases.length;
        reached.add(m.name);
        stage('generation','OBSERVED',{cases:generated.cases.length});
      });
      else{
        const common=['--project',project,'--build',build,'--max-cases',String(limit),...option('--routing',routing),...option('--params',options['--params'])];
        const dependent=modules.some(m=>m.imports.includes('state'))&&modules.some(m=>m.imports.includes('state_set'));
        for(const name of ['generation','prepare','sequence']){
          const search=name!=='generation';
          if(search&&!dependent){
            stage(name,'NOT_APPLICABLE',{reason:'No local state producer and reader pair'});
            continue;
          }
          await check(name,()=>{
            const folder=dest(name);
            const searchArgs=search?['--'+name,...option('--context',context),...option('--depth',options['--depth']),...option('--budget',options['--budget']),
              ...(name==='prepare'?option('--target',options['--target']):[])]:[];
            try{run(name,'generate-chain',[...common,...searchArgs,'--out',folder]);}
            catch(error){
              const r=read(path.join(folder,'report.json'));
              if(!['NO_SETUP_FOUND','NO_SEQUENCE_FOUND'].includes(r?.result))throw error;
              stage(name,r.result,{discovery:r.discovery});
              if(r.discovery.exhausted||name==='prepare'&&options['--target'])partial=true;
              return;
            }
            const r=jsonFile(path.join(folder,'report.json'));
            for(const c of r.coverage)if(c.executions)reached.add(c.name);
            report.generatedCases+=r.cases;
            report.warnings.push(...r.warnings);
            stage(name,'OBSERVED',{cases:r.cases,controls:r.controls??0,coverage:r.coverage,discovery:r.discovery});
          });
        }
      }
    }
    report.unreached=names.filter(n=>!reached.has(n));
    if(report.unreached.length||!report.generatedCases&&!report.projectCases)partial=true;
    if(report.unreached.length)report.warnings.push('No completed test reached '+report.unreached.join(', '));
    if(!multi)stage('dependencies','NOT_APPLICABLE',{reason:'Single module'});
    return rules;
  }
  async function invariants(phase,rules,work){
    const evidence={phase,policy:rules??null,checks:[],observations:[],result:'FAIL'};
    current='invariants-'+phase;
    try{
      await work(evidence);
      evidence.result=evidence.checks.length?'PASS':'OBSERVED';
    }catch(error){
      evidence.error=error.message;
      throw error;
    }finally{
      const file=current+'.json';
      writeJSON(dest(file),evidence);
      report.invariants??={};
      report.invariants[phase]={file,result:evidence.result,checks:evidence.checks.length,generated:evidence.generated??0};
      if(evidence.result!=='FAIL')stage(current,evidence.result,{checks:evidence.checks.length,cases:evidence.generated});
      if(evidence.candidate)report.warnings.push('Review '+evidence.candidate+' against the contract. Inferred rules are not enforced.');
      if(evidence.generated)report.generatedCases+=evidence.generated;
      if(rules!==undefined)report.businessRules=evidence.result==='PASS'?
        (phase==='mock'&&options['--ledger']?'MOCK_ONLY':'DECLARED_CHECKS_PASS'):evidence.result;
    }
  }
  async function runProperties({build,modules,properties,explore},rules){
    if(!failed&&!partial&&(properties||rules!==undefined)){
      const {prepareBusiness}=await import('./business-invariants.mjs');
      await invariants('mock',rules,e=>prepareBusiness({project,out,build,modules,rules,report:e}));
    }
    if(properties&&!failed&&!partial){
      current='properties';
      const p=report.properties={result:'FAIL',seed};
      try{
        await explore({project,out,build,modules,rules,seed,runs,native:!!options['--ledger'],report:p});
        p.result=p.cases||p.regressions?(p.checks?'PASS':'OBSERVED'):'SKIPPED';
        report.generatedCases+=p.cases??0;
        if(p.requested>p.cases)report.warnings.push('Explored '+p.cases+' of '+p.requested+' requested inputs. See properties.json for coverage limits.');
        stage(current,p.result,{cases:p.cases,checks:p.checks,reason:p.reason});
      }catch(error){
        p.error=error.message;
        if(p.failure)report.businessRules='FAIL';
        throw error;
      }finally{writeJSON(dest('properties.json'),p);}
    }
  }
  async function runLedger({modules,build},wsl,rules){
    current='ledger';
    report.ledger={node:'NOT_STARTED',networkId:2133900};
    if(failed||partial||report.guard!=='PASS'||report.artifacts.some(r=>r.structure!=='PASS')){
      stage('ledger','BLOCKED',{reason:'Resolve build, policy, guard and test failures before deployment.'});
      failed=true;
    }else{
      try{
        const {projectLedger}=await import('./project-ledger.mjs');
        await projectLedger({project,out,build,modules,flags:options,wsl:wsl[1],invoke,status:report.ledger});
        if(report.ledger.child||report.ledger.emissions)report.nativeSettlement='PASS';
        stage('ledger','PASS',{cases:report.ledger.cases});
        const {verifyBusiness}=await import('./business-invariants.mjs');
        await invariants('ledger',rules,e=>verifyBusiness(out,e,rules));
        if(report.properties?.selected){
          current='property-ledger';
          const folder=dest('property-network');
          const status=report.propertyLedger={node:'NOT_STARTED',networkId:2133900};
          await projectLedger({project,out:folder,build,modules,flags:options,wsl:wsl[1],invoke,status,
            afterShutdown:report.ledger.node==='STOPPED'});
          const evidence={checks:[],observations:[]};
          try{verifyBusiness(folder,evidence,rules);evidence.result='PASS';}
          catch(error){
            evidence.result='FAIL';
            evidence.error=error.message;
            if(rules)report.businessRules='FAIL';
            throw error;
          }finally{writeJSON(path.join(folder,'invariants-ledger.json'),evidence);}
          stage(current,'PASS',{cases:status.cases,checks:evidence.checks.length});
        }
      }finally{
        if(report.ledger.installHash)report.deployment='LOCAL_STANDALONE';
      }
    }
  }
  try{
    const layout=discoverSources();
    prepareCompiler();
    const guard=prepareGuard();
    const built=await buildHooks(layout,guard);
    measured=built.modules;
    // Only mock executions enter the coverage journal. Never replay ledger traffic as a mock baseline.
    fs.writeFileSync(journal,'',{flag:'wx'});
    process.env.XAHAU_TEST_CAPTURE=journal;
    const rules=await runMockTests(layout,built);
    await runProperties(built,rules);
    delete process.env.XAHAU_TEST_CAPTURE;
    if(options['--ledger'])await runLedger(built,guard.wsl,rules);
  }catch(error){
    failed=true;
    stage(current,'FAIL',{error:error.message});
  }
  if(options['--ledger']&&!report.ledger)stage('ledger','BLOCKED',{reason:'Local checks did not complete.'});
  report.warnings=[...new Set(report.warnings)];
  report.result=failed?'FAIL':partial?'INCOMPLETE':options['--compile-only']?'COMPILED_AND_TESTED':'PASS';
  if(!report.projectCases&&report.generatedCases)report.warnings.push('No project assertions were run. Review generated expectations before using them for regression tests.');
  delete process.env.XAHAU_TEST_CAPTURE;
  if(measured&&exists(journal)){
    try{
      const {coverage}=await import('./test-coverage.mjs');
      const c=report.coverage=await coverage({out,modules:measured,report,journal,budget:coverageBudget,minimum});
      stage('coverage',c.quality,{cases:c.added});
      if(c.gate==='FAIL'){
        failed=true;
        report.result='FAIL';
        report.warnings.push('Baseline conditional coverage is unavailable or below '+minimum+'%.');
      }
    }catch(error){
      stage('coverage','INCOMPLETE',{error:error.message});
      report.warnings.push('Coverage unavailable. '+error.message);
      if(minimum!==null){failed=true;report.result='FAIL';}
    }finally{fs.rmSync(journal,{force:true});}
  }
  finishRun(report,Math.round(performance.now()-started));
  const compact=agentSummary(report,failed||partial?1:0);
  writeJSON(dest('report.json'),report);
  writeJSON(dest('agent-summary.json'),compact);
  const lines=[report.result+'  '+project,'Guard  '+report.guard,'Project cases  '+report.projectCases+'  Failed cases  '+report.failedProjectCases,'Generated cases  '+report.generatedCases,
    ...report.stages.map(s=>s.name+'  '+s.status+'  '+[s.file,s.reason,s.error,s.checks&&s.checks+' checks',s.cases&&s.cases+(s.cases===1?' case':' cases'),s.controls&&s.controls+' controls',s.scenarios&&s.scenarios+' scenarios',s.callbacks&&s.callbacks+' callbacks'].filter(Boolean).join('  ')),...report.warnings,'Evidence  '+out];
  if(report.coverage){
    const c=report.coverage,ratio=m=>m.total?m.covered+'/'+m.total:'n/a';
    lines.push('Mock WASM branch directions  '+ratio(c.baseline)+'  With extra cases  '+ratio(c.extended)+'  Ledger handlers  '+c.ledgerHandlers+'/'+c.handlers+'  See coverage.md');
  }
  if(report.properties)lines.push('Property seed  '+seed+'  Regression replays  '+(report.properties.regressions??0));
  if(report.propertyLedger)lines.push('Additional network node  '+report.propertyLedger.node);
  if(report.invariants)lines.push('Business rules  '+report.businessRules);
  if(report.ledger)lines.push('Isolated node  '+report.ledger.node+'  Deployment  '+report.deployment);
  if(report.ledger?.scope==='LOCAL_NETWORK')lines.push('Accounts  '+report.ledger.accounts+'  Installations  '+report.ledger.installations+'  Emissions  '+report.ledger.emissions+'  Generations  '+report.ledger.generations+'  Callbacks  '+report.ledger.callbacks);
  lines.push(...report.nextSteps.map(step=>'Next  '+step),report.performance.summary);
  fs.writeFileSync(dest('summary.txt'),lines.join('\n')+'\n');
  process.stderr.write(lines.join('\n')+'\n');
  if(!options['--summary'])print(options['--agent-report']?compact:report);
  if(failed||partial)process.exitCode=1;
}
main(async()=>{
  try{await execute();}
  catch(error){
    if(!process.argv.slice(2).includes('--agent-report'))throw error;
    process.exitCode=1;
    print(agentSummary({result:'FAIL',error:error.message},1));
  }
});
