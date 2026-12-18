import {isDeepStrictEqual} from 'node:util';
import {args,main,print,required,jsonFile} from './lib.mjs';
import {loadSuite,mockSuite} from './multi-hook.mjs';
main(async()=>{
  const a=args(process.argv.slice(2),['--suite','--build','--out','--replay'],['--help','--compare']);
  if(a['--help'])return print({usage:'node scripts/test-chain.mjs --suite FILE [--build DIR] [--replay RECEIPTS [--compare]] [--out NEW_FILE]',scope:'Offline mock or saved standalone receipt review. No network or signing.'});
  if(a['--compare']&&!a['--replay'])throw new Error('Use --compare with --replay FILE');
  const suite=loadSuite(required(a['--suite'],'--suite'),a['--build'],{native:!!a['--replay'],allowSingle:!!a['--build']});
  const result=a['--replay']?(await import('../assets/examples/deploy/probe-suite.mjs')).reviewSuite(suite,jsonFile(a['--replay'])):await mockSuite(suite);
  if(a['--compare']){
    const mock=await mockSuite(suite);
    result.scope='MOCK_AND_OFFLINE_REVIEW';
    result.comparison=result.results.map((step,i)=>{
      const actual=mock.results[i];
      const same=actual&&isDeepStrictEqual(step.runs,actual.runs)&&isDeepStrictEqual(step.changes,actual.changes);
      return {name:step.name,match:!!same,...(same?{}:{mock:actual??'NOT_RUN'})};
    });
    result.finalStateMatches=isDeepStrictEqual(mock.state,result.state);
    if(mock.result!=='PASS'||!result.finalStateMatches||result.comparison.some(c=>!c.match))result.result='FAIL';
  }
  print(result,a['--out']);
  if(result.result!=='PASS')process.exitCode=1;
});
