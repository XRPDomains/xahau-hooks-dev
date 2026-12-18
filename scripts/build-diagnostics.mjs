// Explain only observed compiler/checker output. Never edit sources or infer a PASS.
export function diagnoseBuild(log,stage) {
  const findings=[];
  const add=(code,message,next,location={})=>findings.push({stage,code,message,next,...location});
  if(stage==='guard'){
    const imported=log.match(/does not appear in the hook_api function set:\s*[\x60'"]?(\w+)/i);
    if(imported)add('unsupported-import',imported[0],
      /^(memcpy|memset|memmove)$/.test(imported[1])?
      'Inspect generated memory operations. Write to the final bounded buffer directly where possible, then check cleaned imports.':
      'Compare imported names and signatures with the selected validator and header revision.');
    const count=log.match(/execution count:\s*(\d+)/i);
    const limit=log.match(/Maximum possible instructions exceed\s+(\d+)/i);
    if(limit)add('instruction-budget',limit[0],
      'Check repeated copies and inlined loops. Hoist invariant work and prove worst-case visits before changing guards.',
      {limit:Number(limit[1]),...(count?{observed:Number(count[1])}:{})});
  }else{
    for(const m of log.matchAll(/^(.+?):(\d+):(\d+):\s*(?:fatal )?error:\s*(.+)$/gm)){
      const at={file:m[1],line:Number(m[2]),column:Number(m[3])},msg=m[4];
      if(/redefinition of/.test(msg))add('redefinition',msg,'Check the earlier declaration. Reuse the same quantity or give distinct units separate names.',at);
      else if(/expected ';'/.test(msg))add('missing-semicolon',msg,'Inspect the preceding statement and macro expansion for a missing semicolon.',at);
      else if(/PREPARE_PAYMENT_SIMPLE/.test(msg))add('legacy-payment',msg,'Review header compatibility. --legacy-payment fetches a pinned macro.h for matching entries on first use.',at);
      else if(/undeclared|implicit declaration/.test(msg))add('undeclared-name',msg,'Check spelling and declarations in the exact headers used for this build.',at);
      else add('compiler-error',msg,'Inspect the full compiler log and adjacent notes.',at);
      if(findings.length>=10)break;
    }
  }
  return findings;
}
