// Keep both the invocation context and the final compiler diagnostic.
export function diagnosticExcerpt(details){
  const text=details.trim();
  return text.length<=700?text:text.slice(0,230)+'\n... [truncated] ...\n'+text.slice(-440);
}

export function finishRun(report,totalMs){
  const {stages,artifacts=[],coverage}=report;
  const slowest=stages.reduce((a,b)=>a.elapsedMs>=b.elapsedMs?a:b);
  const hits=artifacts.filter(r=>r.cache==='HIT').length;
  const seconds=ms=>(ms/1000).toFixed(2)+'s';
  const summary='Time  '+seconds(totalMs)+'  Longest interval  '+slowest.name+' '+seconds(slowest.elapsedMs)+
    '  WASM cache hits  '+hits+'/'+artifacts.length;
  report.performance={totalMs,slowest:slowest.name,hits,summary};
  const steps=new Set();
  for(const {name,status,error=''} of stages){
    if(status!=='FAIL')continue;
    if(/offline/i.test(error))steps.add('Run once without --offline to install missing tools, then retry offline.');
    else if(name==='discovery')steps.add('Check --project, hook/src/hook.c or hook/config/handlers.json and the listed handler paths.');
    else if(name==='compiler')steps.add('Check Node 20.12+, npm and compiler.log for dependency setup errors.');
    else if(name==='guard-setup')steps.add('Check g++ with C++17 and guard-setup.log. On Windows check Ubuntu in WSL or specify --wsl DISTRO.');
    else if(name==='build')steps.add('Open build.log and build/ for compiler diagnostics and policy failures. Use --no-cache to force compilation.');
    else if(/port|EADDRINUSE/i.test(error)&&name.includes('ledger'))steps.add('Check local ports 18274 and 18275. Wait for the previous isolated run to stop before retrying.');
    else if(name.startsWith('project-'))steps.add('Compare '+name+' in report.json with its project fixture before changing expectations.');
    else if(name.includes('ledger'))steps.add('Check node shutdown and the ledger logs in the evidence directory before retrying.');
    else steps.add('Review '+name+' in report.json and its recorded error.');
  }
  if(coverage?.gate==='FAIL')steps.add('Review missing baseline branches in coverage.md. Extra probes do not count toward the threshold.');
  if(artifacts.some(r=>r.cache==='UNCACHED'))steps.add('Check write access and space in the skill build/compile-cache directory.');
  report.nextSteps=[...steps];
}
