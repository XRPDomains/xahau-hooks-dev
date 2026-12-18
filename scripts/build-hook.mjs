import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {args, main, required, print, jsonFile} from './lib.mjs';
import {dependencyReport, npmCommand} from './doctor-lib.mjs';
import {diagnoseBuild} from './build-diagnostics.mjs';
import {lintSource} from './source-lint.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toolchain = path.join(root,'assets/toolchain');
const examples = ['minimal','owner-setting','contact-book','auto-forward','issued-token-issuer','uritoken-issuer'];
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

main(() => {
  const a = args(process.argv.slice(2), ['--source','--example','--out','--policy','--cases','--guard','--wsl'], ['--help','--setup','--compile-only','--legacy-payment']);
  if (a['--help']) return print({usage:'node scripts/build-hook.mjs (--example NAME | --source FILE.c) [--out NEW_DIR] [--setup] [--legacy-payment] [--policy FILE] [--cases FILE] [--guard CHECKER] [--wsl DISTRO] [--compile-only]', examples});
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Node 20+ required');
  const sample = a['--example'];
  if (!!sample === !!a['--source'] || (sample && !examples.includes(sample))) throw new Error('Select one --source or --example: '+examples.join(', '));
  const source = sample ? path.join(root,'assets/examples',sample+'.c') : path.resolve(a['--source']);
  const policy = a['--policy'] ? path.resolve(a['--policy']) : sample && path.join(root,'assets',sample+'-artifact-policy.json');
  if (!source.endsWith('.c') || !fs.statSync(source).isFile()) throw new Error('Expected a C source file');
  if (policy) jsonFile(policy);
  const compileOnly = a['--compile-only'];
  const windows = process.platform === 'win32';
  if (compileOnly && (a['--guard'] || a['--wsl'])) throw new Error('Remove guard options for --compile-only');
  if (!windows && a['--wsl']) throw new Error('--wsl is for Windows Node only');
  if (windows && !compileOnly) required(a['--wsl'],'--wsl DISTRO on Windows, or use --compile-only');
  const wsl = a['--wsl'] ? ['--wsl',a['--wsl']] : [];
  const guard = a['--guard'] ? path.resolve(a['--guard']) : path.join(root,'build/guard/guard_checker');
  const out = path.resolve(a['--out'] ?? path.join('build',path.basename(source,'.c')+'-'+crypto.randomUUID()));
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.mkdirSync(out);
  const report = {source,out,policy:policy??null,lint:'NOT_RUN',build:'NOT_RUN',structure:'NOT_CONFIGURED',
    guard:'NOT_RUN',mock:'NOT_RUN',nodeValidation:'NOT_RUN',deployment:'NOT_RUN'};
  let stage = 'lint';
  const run = (name,command,argv,allowed=[0]) => {
    stage = name;
    // Keep stdout exclusively for the final machine-readable report.
    if (a['--setup'] && process.stderr.isTTY) process.stderr.write('[xahau] '+name+'...\n');
    const r = spawnSync(command,argv,{cwd:root,encoding:'utf8',shell:false,windowsHide:true,timeout:180000,maxBuffer:8*1024*1024});
    const log = path.join(out,name+'.log');
    fs.writeFileSync(log,(r.stdout??'')+(r.stderr??'')+(r.error?.message??''));
    if (r.error || !allowed.includes(r.status)) throw new Error(name+' failed; see '+log);
  };
  const node = (name,script,argv,allowed) => run(name,process.execPath,[path.join(root,script),...argv],allowed);
  try {
    const findings = lintSource(fs.readFileSync(source,'utf8'),source);
    printFile('lint.json',findings);
    report.lint = findings.length ? 'REVIEW_REQUIRED' : 'NO_FINDINGS';
    report.findings = findings.length;
    stage = 'compiler-setup';
    if (a['--setup']) {
      const npm = npmCommand();
      if (!npm) throw new Error('npm missing; see references/environment-setup.md');
      run(stage,npm.command,[...npm.argv.slice(0,-1),'ci','--ignore-scripts','--no-audit','--no-fund','--prefix',toolchain]);
    }
    if (!dependencyReport(root,'assets/toolchain').every(d=>d.available)) throw new Error('Compiler dependencies missing or outdated. Run with --setup');
    const dir = path.join(out,'artifact');
    node('build','assets/toolchain/compile.mjs',['--source',source,'--out',dir,...(a['--legacy-payment']?['--legacy-payment']:[])]);
    const wasm = path.join(dir,'hook.cleaned.wasm');
    const build = jsonFile(path.join(dir,'build.json'));
    if (sha(wasm)!==build.sha256) throw new Error('Compiled bytes differ from build record');
    Object.assign(report,{build:'PASS',compatibility:build.compatibility,wasm,bytes:build.bytes,sha256:build.sha256});
    if (!compileOnly) {
      stage = 'guard-setup';
      if (!a['--guard'] && a['--setup'])
        node(stage,'scripts/setup-guard.mjs',['--out',path.dirname(guard),...wsl]);
      if (!fs.existsSync(guard)) throw new Error('Missing checker. Use --setup or --guard FILE');
      if (!a['--guard']) {
        const proof = jsonFile(path.join(path.dirname(guard),'provenance.json'));
        const pin = jsonFile(path.join(toolchain,'guard-sources.json'));
        if (proof.sha256!==sha(guard) || proof.revision!==pin.revision || proof.wsl!==a['--wsl'])
          throw new Error('Checker differs from recorded toolchain. Rebuild with --setup');
        report.guardRevision = proof.revision;
      }
    }
    const inspection = path.join(out,'inspection.json');
    node('inspect','scripts/inspect-artifact.mjs',['--wasm',wasm,'--out',inspection,
      ...(policy?['--policy',policy]:[]),...(compileOnly?[]:['--guard',guard,...wsl])],[0,1,2]);
    const checked = jsonFile(inspection);
    if(checked.guard?.result==='FAIL')report.diagnostics=diagnoseBuild(checked.guard.log,'guard');
    report.structure = checked.structure;
    report.guard = checked.guard?.result ?? 'NOT_RUN';
    if (checked.guard?.log) {
      report.instructionCounts = [...checked.guard.log.matchAll(/execution count:\s*(\d+)/gi)].map(m=>Number(m[1]));
    }
    if (checked.sha256!==build.sha256 || sha(wasm)!==build.sha256 ||
        (policy && checked.structure!=='PASS') || (!compileOnly && report.guard!=='PASS'))
      throw new Error('Artifact verification failed. Inspect '+inspection);
    if (a['--cases']) {
      stage = 'mock';
      const cases = path.resolve(a['--cases']);
      const resultFile = path.join(out,'mock.json');
      report.casesSha256 = sha(cases);
      node('mock','scripts/mock-hook.mjs',['--wasm',wasm,'--cases',cases,'--out',resultFile],[0,1]);
      if (!fs.existsSync(resultFile)) throw new Error('Mock failed. See mock.log');
      const result = jsonFile(resultFile);
      report.caseCount = result.cases.length;
      report.failedCases = result.cases.filter(c=>c.assertions!=='PASS'||c.result.outcome==='trap').map(c=>c.name);
      if (result.identity.originalSha256!==build.sha256 || sha(wasm)!==build.sha256 ||
          sha(cases)!==report.casesSha256 || result.result!=='PASS' || report.failedCases.length)
        throw new Error('Mock assertions or artifact identity failed. See mock.json');
      report.mock = 'PASS';
    }
    report.result = compileOnly ? 'COMPILED_ONLY' : 'BUILT_AND_GUARD_CHECKED';
  } catch (error) {
    if (stage==='mock') report.mock='FAIL';
    if (stage==='build'){
      report.build='FAIL';
      const log=path.join(out,'artifact/compiler.log');
      if(fs.existsSync(log))report.diagnostics=diagnoseBuild(fs.readFileSync(log,'utf8'),'compile');
    }
    Object.assign(report,{result:'STOPPED',stage,error:error.message});
    process.exitCode=1;
  }
  function printFile(name,data) {fs.writeFileSync(path.join(out,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'});}
  printFile('evidence.json',report);
  print(report);
});
