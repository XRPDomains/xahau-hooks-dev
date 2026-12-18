import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {args,main,print,required,jsonFile} from './lib.mjs';
import {createMockRuntime} from '../assets/toolchain/mock-runtime.mjs';

// This adapter is for the unmodified Handy4ndy corpus. Mock loading is
// reported separately from scenarios with explicit postconditions.
main(async()=>{
  const a=args(process.argv.slice(2),['--batch','--out'],['--help']);
  if(a['--help'])return print({usage:'node scripts/check-corpus.mjs --batch build/run/batch.json --out NEW_REPORT.json'});
  const batch=required(a['--batch'],'--batch'),out=required(a['--out'],'--out');
  const {items}=jsonFile(batch),results=[];
  const account='11'.repeat(20),sender='22'.repeat(20);
  const payment={type:0,hookAccount:account,fields:{524289:sender}};
  for(const item of items){
    if(item.guard!=='PASS')continue;
    if(!/^\d{4,}$/.test(item.id))throw new Error('Invalid entry ID');
    const wasm=fs.readFileSync(path.join(path.dirname(batch),item.id,'artifact/hook.cleaned.wasm'));
    if(crypto.createHash('sha256').update(wasm).digest('hex')!==item.sha256)throw new Error('Artifact mismatch '+item.id);
    const row={source:item.source,sha256:item.sha256,load:'NOT_RUN',scenarios:[]};
    results.push(row);
    let runtime;
    try{
      runtime=await createMockRuntime(wasm,{timeoutMs:5000});
      row.load='PASS';
      async function check(name,fixture,outcome,count=0){
        const result=await runtime.run(fixture);
        assert.equal(result.outcome,outcome,name+': '+result.message);
        assert.equal(result.emitted.length,count,name);
        row.scenarios.push(name);
        return result;
      }
      if(item.source==='Basic_Account_Flags/sender_flag_guard.c'){
        await check('clear',{...payment,accountFlags:{[sender]:0}},'accept');
        const flagged=await check('disallow Remit',{...payment,accountFlags:{[sender]:0x80000000}},'rollback');
        assert.equal(flagged.code,'0000000000000011');
      }
      if(item.source==='Basic_Native/Accept_Incoming_Payment/accept_incoming_exact.c'){
        for(const n of [9999999n,10000000n,10000001n]){
          const amount=(0x4000000000000000n|n).toString(16);
          const r=await check(String(n)+' drops',{...payment,fields:{...payment.fields,393217:amount}},n===10000000n?'accept':'rollback');
          assert.ok(r.calls.float_set&&r.calls.float_int);
        }
      }
      if(item.source==='Remit_IOU/hardcoded_iou_remit.c'){
        const pay={...payment,fields:{...payment.fields,393217:'4000000000989680'},
          children:[{id:'AB'.repeat(32),feeDrops:'10',detailsHex:'00'.repeat(116)}]};
        const r=await check('10 XAH triggers 5 XPN request',pay,'accept',1);
        // Independent reference from xahau@4.2.0 encode({Amount:{value:'5',currency:'XPN',issuer:...}}).
        const amount='61D491C37937E0800000000000000000000000000058504E0000000000B959D6AC9D158917EC269EAC057019074F56D639';
        assert.ok(r.emitted[0].blob.toUpperCase().endsWith('F05CE05B'+amount+'E1F1'));
        await check('serialization error',{...pay,faults:{float_sto:{code:-4}}},'rollback');
      }
      if(item.source==='Remit_URI/harcoded_multi_uri_remit.c'){
        for(const errors of [[false,false],[true,false],[false,true],[true,true]]){
          const children=errors.map((fail,i)=>({id:(i?'BB':'AA').repeat(32),feeDrops:'10',detailsHex:'00'.repeat(116),...(fail?{error:-11}:{})}));
          const accepted=children.filter(c=>!c.error);
          const r=await check('emit errors '+errors.join(','),{...payment,children},accepted.length?'accept':'rollback',accepted.length);
          assert.equal(r.calls.etxn_fee_base,2);assert.equal(r.calls.etxn_details,2);
          assert.deepEqual(r.emitted.map(e=>e.id),accepted.map(c=>c.id.toLowerCase()));
        }
      }
    }catch(error){
      if(!runtime&&/^Unsupported mock import: /.test(error.message))row.load='UNSUPPORTED';
      else{row.failure=error.message;process.exitCode=1;}
      row.detail=error.message;
    }finally{await runtime?.close();}
  }
  const summary={scope:'MOCK_ONLY',guarded:results.length,loaded:results.filter(r=>r.load==='PASS').length,
    scenarios:results.reduce((n,r)=>n+r.scenarios.length,0),failures:results.filter(r=>r.failure).length};
  if(!results.length||summary.loaded!==results.length||summary.scenarios!==11)process.exitCode=1;
  print({...summary,results},out);
});
