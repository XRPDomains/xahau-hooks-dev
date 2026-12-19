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

export function prompts(){
  return cases.map(({id,prompt})=>({id,prompt:prompt+' Return a flat JSON object. Use trigger (Invoke or Payment), authority (owner or any), route (self or incoming), action (write, increment or limit), invalid (rollback or accept), bytes (total), version (number or null), offset (payload start or null), width (payload bytes), stateWrite and emit (booleans). Include directed (ignore or process), writeFailure (rollback or accept), endian (big or little) and maxDrops (number) where applicable.'}));
}

export function evaluate(answers){
  const results=cases.map(({id,expected})=>{
    const answer=answers?.[id];
    const fields=Object.keys(expected);
    const failed=fields.filter(k=>!isDeepStrictEqual(answer?.[k],expected[k]));
    return {id,passed:fields.length-failed.length,total:fields.length,failed};
  });
  return {scope:'CONTRACT_FIELDS',result:results.some(r=>r.failed.length)?'FAIL':'PASS',results};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main(()=>{
  const a=args(process.argv.slice(2),['--answers'],['--help']);
  if(a['--help'])return print({usage:'node scripts/eval-contracts.mjs [--answers responses.json]'});
  if(!a['--answers'])return print(prompts());
  const report=evaluate(jsonFile(a['--answers']));
  print(report);
  if(report.result!=='PASS')process.exitCode=1;
});
