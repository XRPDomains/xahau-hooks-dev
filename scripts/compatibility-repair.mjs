import fs from 'node:fs';
import path from 'node:path';
import {reviewDiff,reviewLabel} from './repair-review.mjs';
import {guardProposal} from './guard-repair.mjs';
import {digest} from './handler-inputs.mjs';
import {jsonFile} from './lib.mjs';
import {needsPaymentHeader,paymentHeader} from './payment-header.mjs';

const traces=['TRACEVAR','TRACEHEX','TRACESTR'];
function oneEdit(a,b){
  if(a===b||Math.abs(a.length-b.length)>1)return false;
  let n=0;
  while(a[n]===b[n])n++;
  return a.slice(n+Number(a.length>=b.length))===b.slice(n+Number(b.length>=a.length));
}

// Only act on a diagnostic from this exact translation unit, never an included header.
function edit(lines,d){
  const i=d.line-1,line=lines[i];
  if(!line||line.includes('/*')||line.includes('*/')||/\\\s*$/.test(lines[i-1]??''))return;
  const suffix=line.slice(d.column-1);
  if(d.code==='missing-semicolon'&&/^\s*(?:\/\/.*)?\r?$/.test(suffix)){
    const statement=line.slice(0,d.column-1);
    if(/^\s*(?:_g|GUARD|TRACEVAR|TRACEHEX|TRACESTR)\([^;{}]*\)$/.test(statement))
      return statement+';'+suffix;
  }
  if(d.code==='undeclared-name'){
    const name=d.message.match(/undeclared function '([A-Z_]+)'/)?.[1];
    if(!name||!suffix.startsWith(name+'(')||line.slice(0,d.column-1).trim())return;
    const matches=traces.filter(t=>oneEdit(name,t));
    if(matches.length===1&&/^[A-Z_]+\(\w+\);\s*(?:\/\/.*)?\r?$/.test(suffix))
      return line.replace(name,matches[0]);
  }
  if(d.code==='redefinition'){
    // Keep both computations. Reuse only an existing mutable scalar of the same type.
    const name=d.message.match(/^redefinition of '(\w+)'/)?.[1];
    const declaration=/^(\s*)((?:u?int(?:8|16|32|64)_t|int))\s+(\w+)\s*=\s*(.+?);\s*(?:\/\/.*)?\r?$/;
    const current=line.match(declaration);
    if(!current||current[3]!==name||!suffix.startsWith(name))return;
    const rhs=current[4];
    if(!/^(?:\d+[uUlL]*|(?:float_set|AMOUNT_TO_DROPS|UINT64_FROM_BUF)\([\w,\s-]+\))$/.test(rhs))return;
    for(let j=i-1;j>=0;j--){
      const prev=lines[j];
      if(/[{}#]|\/\*|\*\/|\\\s*$/.test(prev))break;
      const earlier=prev.match(declaration);
      if(earlier?.[3]===name){
        if(earlier[2]===current[2]&&earlier[1]===current[1])
          return current[1]+suffix;
        break;
      }
    }
  }
}

export function propose(text,entry,diagnostics){
  if(diagnostics.some(d=>d.stage==='guard'))
    return guardProposal(text,diagnostics)??{text,legacy:false,edits:[]};
  const lines=text.split('\n'),edits=[];
  let legacy=false;
  for(const d of diagnostics){
    if(d.stage!=='compile'||d.file!=='/src/'+entry||!Number.isInteger(d.column)||d.column<1)continue;
    const before=lines[d.line-1];
    if(!before)continue;
    if(d.code==='legacy-payment'&&needsPaymentHeader(before))legacy=true;
    const after=edit(lines,d);
    if(after&&after!==before){
      edits.push({rule:d.code,line:d.line,before,after});
      lines[d.line-1]=after;
    }
  }
  return {text:lines.join('\n'),edits,legacy};
}

function readSource(file){
  if(!fs.lstatSync(file).isFile())throw new Error('Expected regular source file '+file);
  const bytes=fs.readFileSync(file);
  const text=bytes.toString('utf8');
  if(!Buffer.from(text).equals(bytes))throw new Error('Repair requires UTF-8 sources');
  return text;
}

export async function repairBuild(ctx,layout,guard,build,originalError){
  const {report,dest,options,state,stage}=ctx;
  const {names,batch}=layout;
  state.current='repair';
  const original=dest('build',batch?'handlers.json':'evidence.json');
  if(!fs.existsSync(original))throw originalError;
  const evidence=jsonFile(original);
  const rows=batch?evidence.items:[{...evidence,name:'main'}];
  const base=batch?layout.src:path.dirname(layout.single);
  const src=dest('repair','src');
  const target=name=>batch?path.join(src,'handlers',name+'.c'):path.join(src,path.basename(layout.single));
  const plan=report.repair={status:'REVIEW_REQUIRED',original:'FAILED',appliedToProject:false,
    candidate:null,entries:[],legacyHandlers:[]};
  const candidates=new Map();
  let blocked=guard.skip;
  for(const name of names){
    const row=rows.find(r=>r.name===name);
    const file=layout.source(name),entry=batch?'handler.c':path.basename(file);
    const text=readSource(file);
    const diagnostics=row?.diagnostics??[];
    const proposed=propose(text,entry,diagnostics);
    const record={name,file,sourceSha256:digest(text),diagnostics,edits:proposed.edits};
    plan.entries.push(record);
    const metadata=dest('build',batch?name:'','artifact','build.json');
    if(!row||!fs.existsSync(metadata)||jsonFile(metadata).inputs?.[entry]!==record.sourceSha256)
      throw new Error('Cannot match source to initial build: '+name);
    if(proposed.guardRepair){
      record.guardRepair=proposed.guardRepair;
      record.originalCounts=row.instructionCounts;
      report.warnings.push(name+': '+record.guardRepair.review);
    }
    // The same rejected import can also fail policy. Retry only that policy failure.
    let policyBlocked=row.structure==='FAIL';
    if(policyBlocked&&proposed.guardRepair?.trigger==='unsupported-import'){
      const inspection=dest('build',batch?name:'',batch?'policy.json':'inspection.json');
      const failures=fs.existsSync(inspection)?jsonFile(inspection).failures:null;
      policyBlocked=failures?.length!==1||failures[0]!=='Unexpected import: env.memcpy:function';
    }
    if(policyBlocked||(row.guard==='FAIL'&&!proposed.guardRepair)||
      (row.build!=='PASS'&&!proposed.legacy&&!proposed.edits.length))blocked=true;
    if(proposed.legacy)plan.legacyHandlers.push(name);
    record.candidateSha256=digest(proposed.text);
    candidates.set(name,proposed.text);
  }
  if(blocked||!plan.entries.some(e=>e.edits.length)&&!plan.legacyHandlers.length)throw originalError;

  // Preserve source names, headers, manifest ordering, tests and policies. Never copy a project tree.
  fs.mkdirSync(path.dirname(target(names[0])),{recursive:true});
  for(const header of fs.readdirSync(base).filter(n=>n.endsWith('.h'))){
    if(header==='macro.h'&&plan.legacyHandlers.length)throw new Error('Refusing to override project macro.h');
    fs.writeFileSync(path.join(src,header),readSource(path.join(base,header)),{flag:'wx'});
  }
  if(plan.legacyHandlers.length){
    const {text,...identity}=await paymentHeader(!!options['--offline']);
    plan.paymentHeader=identity;
    if(!batch)fs.writeFileSync(path.join(src,'macro.h'),text,{flag:'wx'});
  }
  for(const [name,text] of candidates)fs.writeFileSync(target(name),text,{flag:'wx'});
  const candidate={...layout,src,source:target,single:batch?undefined:target('main')};
  const diff=dest('repair','review.diff');
  fs.writeFileSync(diff,reviewDiff(plan),{flag:'wx'});
  Object.assign(plan,{candidate:src,label:reviewLabel,diff,deployable:false});
  process.stderr.write(reviewLabel+' · '+diff+'\n');
  plan.status='CANDIDATE';
  stage('repair','CANDIDATE',{handlers:names.length});
  report.warnings.push('Original build failed. Only the generated candidate was tested.');
  report.guard='NOT_RUN';
  const retry={...ctx,options:{...options,'--no-cache':true},
    dest:(...parts)=>dest('repair',...parts),
    run:(_label,script,args)=>ctx.run('repair-build',script,args)};
  const result=await build(retry,candidate,guard);
  if(report.guard!=='PASS')throw new Error('Repair requires a successful Guard check');
  const proof=jsonFile(retry.dest('build',batch?'handlers.json':'evidence.json'));
  for(const entry of plan.entries.filter(e=>e.guardRepair)){
    const checked=batch?proof.items.find(r=>r.name===entry.name):proof;
    entry.guardRepair.verifiedCounts=checked.instructionCounts;
    entry.guardRepair.wasmSha256=checked.sha256;
  }
  return {...result,repairedSource:src};
}
