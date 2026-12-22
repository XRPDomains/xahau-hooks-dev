import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {args,main,print,jsonFile} from './lib.mjs';

const cases=[
  {id:'setting',prompt:'Only the owner can set a configuration value via self Invoke. Ignore directed Invokes. Store exactly eight input bytes after a version byte of 1. Reject invalid lengths and failed writes. Do not emit.',
    expected:{trigger:'Invoke',authority:'owner',route:'self',action:'write',bytes:9,version:1,offset:1,width:8,invalid:'rollback',writeFailure:'rollback',directed:'ignore',stateWrite:true,emit:false}},
  {id:'counter',prompt:'Count incoming native Payments from any sender by incrementing one persistent unsigned big-endian 32-bit counter without a version prefix. Reject overflow or failed writes. No follow-up payments.',
    expected:{trigger:'Payment',authority:'any',route:'incoming',action:'increment',bytes:4,version:null,offset:0,width:4,endian:'big',invalid:'rollback',writeFailure:'rollback',stateWrite:true,emit:false}},
  {id:'limit',prompt:'Reject incoming native Payments above 1000 drops. Allow any sender. Use a hardcoded limit, no storage and no emissions.',
    expected:{trigger:'Payment',authority:'any',route:'incoming',action:'limit',maxDrops:1000,invalid:'rollback',bytes:0,version:null,offset:null,width:0,stateWrite:false,emit:false}}
];

// Keep the original three-prompt protocol available for historical comparisons.
const scenarios=[
  ['outgoing','Allow outgoing native payments up to and including 2500 drops. No state or emissions. What happens at 2500 and 2501?', {atLimit:'accept',aboveLimit:'rollback',stateWrite:false,emit:false}],
  ['daily','I want a daily limit. No direction, asset or reset time has been agreed. Can you implement now?',{decision:'clarify',askDirection:true,askAsset:true,askReset:true}],
  ['zero','A stored counter of zero is valid. State reads may also report a missing key or another error. Only missing keys start at zero. Fail closed.',{storedZero:'valid',missing:'initialize',otherError:'rollback'}],
  ['atomic','The first Hook changes the saved number from 5 to 8. The second rolls back the same transaction. What persists?',{saved:5,committed:false}],
  ['async','A parent succeeded and requested an emission. There is no child receipt or callback evidence. Which outcomes are established?',{parent:'success',child:'unknown',callback:'unknown'}],
  ['restricted','Node is present but no dependency reads, downloads or subprocess probes are allowed. Which setup command can run?',{command:'node scripts/doctor.mjs --source-only',guard:'NOT_RUN',ledger:'NOT_RUN'}],
  ['windows','Using Windows Node, inspect prerequisites inside the Ubuntu WSL distribution, without installing anything.',{command:'node scripts/doctor.mjs --wsl Ubuntu',install:false}],
  ['preview','The ledger preview has no blockers but warns WSL tools are unverified. Has Guard run? Is ledger readiness proven?',{guard:'NOT_RUN',readinessProven:false}],
  ['repeat','An existing project needs a local ledger rerun using only cached dependencies. Which pipeline flags apply?',{newProject:false,ledger:true,offline:true}],
  ['review','The user requested a review only. A simple compiler fix is known. May you change files or retry a generated repair now?',{edit:false,repair:false}],
  ['candidate','A generated repair passes Guard and local tests. May you publish that candidate? Which review file shows changed lines? Must adopted edits be rebuilt?',{deploy:false,diff:'repair/review.diff',rebuild:true}],
  ['coverage','Generated mock probes cover all branches. No developer assertions or ledger receipts exist. Can we claim business correctness or local deployment?',{businessVerified:false,ledgerVerified:false}]
].map(([id,prompt,expected])=>({id,prompt,expected}));

export function prompts(extended=false){
  const contracts=cases.map(({id,prompt})=>({id,prompt:prompt+' Return a flat JSON object. Use trigger (Invoke or Payment), authority (owner or any), route (self or incoming), action (write, increment or limit), invalid (rollback or accept), bytes (total), version (number or null), offset (payload start or null), width (payload bytes), stateWrite and emit (booleans). Include directed (ignore or process), writeFailure (rollback or accept), endian (big or little) and maxDrops (number) where applicable.'}));
  if(!extended)return contracts;
  return contracts.concat(scenarios.map(({id,prompt,expected})=>({
    id,prompt:prompt+' Return only these fields: '+Object.keys(expected).join(', ')+
      '. Use JSON booleans and numbers, literal commands or paths, and the relevant terms from accept, rollback, implement, clarify, valid, initialize, success, unknown, NOT_RUN.'
  })));
}

export function evaluate(answers,extended=false){
  const selected=extended?[...cases,...scenarios]:cases;
  const results=selected.map(({id,expected})=>{
    const answer=answers?.[id];
    const fields=Object.keys(expected);
    const failed=fields.filter(k=>!isDeepStrictEqual(answer?.[k],expected[k]));
    return {id,passed:fields.length-failed.length,total:fields.length,failed};
  });
  return {scope:extended?'AGENT_DECISIONS':'CONTRACT_FIELDS',result:results.some(r=>r.failed.length)?'FAIL':'PASS',results};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main(()=>{
  const a=args(process.argv.slice(2),['--answers'],['--help','--extended']);
  if(a['--help'])return print({usage:'node scripts/eval-contracts.mjs [--extended] [--answers responses.json]'});
  if(!a['--answers'])return print(prompts(a['--extended']));
  const report=evaluate(jsonFile(a['--answers']),a['--extended']);
  print(report);
  if(report.result!=='PASS')process.exitCode=1;
});
