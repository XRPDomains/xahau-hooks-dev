import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {jsonFile} from '../../../scripts/lib.mjs';
import {decodeAccount} from '../../../scripts/account-codec.mjs';
import {maskFor,typeIds} from '../../../scripts/hookon-lib.mjs';

export const names=['issuance','set-address','authorization','set-text','clear-text','control','admin','claim','burn','profile'];
export const namespace='58'.repeat(32);
export const sha=b=>crypto.createHash('sha512').update(b).digest('hex').slice(0,64).toUpperCase();
const hex=b=>Buffer.from(b).toString('hex').toUpperCase();
const params=fields=>Object.entries(fields).map(([name,value])=>({HookParameter:{HookParameterName:hex(name),HookParameterValue:value}}));
const types={issuance:'Payment',claim:'47,95,99',burn:'46',fixture:'Invoke'};

export function loadNames(dir,fixture){
  const report=jsonFile(path.join(dir,'handlers.json'));
  assert.equal(report.result,'CHECKED');
  assert.deepEqual(report.items.map(i=>i.name),names);
  return [...report.items,jsonFile(path.join(fixture,'evidence.json'))].map((row,i)=>{
    const name=names[i]??'fixture';
    assert.equal(row.build,'PASS');
    assert.equal(row.guard,'PASS');
    assert.equal(row.structure,'PASS');
    const bytes=fs.readFileSync(path.join(i===names.length?fixture:path.join(dir,name),'artifact/hook.cleaned.wasm'));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),row.sha256);
    if(name==='fixture')assert.equal(row.sha256,'c63efc6a04cb3212bc9d83c91203cc16eba17eff477773b1f31a981a7da589d7');
    const trigger=typeIds(types[name]??'Payment,Invoke');
    const Hook={CreateCode:hex(bytes),HookNamespace:namespace,HookApiVersion:0,HookOn:maskFor(trigger),
      HookCanEmit:maskFor(typeIds(name==='issuance'?'0,45,48':'none')),Flags:name==='burn'?5:1};
    return {name,hash:sha(bytes),invoke:trigger.some(t=>t.id===99),Hook};
  });
}

export async function probeNames({client,root,owner,user,submit,receipts,info,dir,fixture}){
  const modules=loadNames(dir,fixture);
  assert.equal(new Set(modules.map(m=>m.hash)).size,11);
  const seed=modules.pop(),active=modules.filter(m=>m.invoke);
  const account=owner.classicAddress,sender=user.classicAddress;
  const state=async receipt=>{
    const result=(await client.request({command:'account_namespace',account,namespace_id:namespace,ledger_index:'validated'})).result;
    assert.equal(result.marker,undefined);
    assert.ok(result.ledger_index>=receipt.ledger_index);
    return Object.fromEntries(result.namespace_entries.map(x=>[x.HookStateKey,x.HookStateData]));
  };
  for(const Destination of [account,sender])
    await submit(root,{TransactionType:'Payment',Destination,Amount:'10000000000'});
  const initial={};
  const values={sender:hex(decodeAccount(sender))};
  for(const [label,wallet] of [['alice',user],['bravo',owner]]){
    const URI=hex('https://example.invalid/'+label+'.xah');
    const r=await submit(wallet,{TransactionType:'URITokenMint',URI,Flags:0});
    const token=r.meta.AffectedNodes.map(n=>n.CreatedNode).find(n=>n?.LedgerEntryType==='URIToken');
    assert.equal(token.NewFields.Owner,wallet.classicAddress);
    values[label]=token.LedgerIndex;
    initial[sha(label+'.xah:root')]=values.sender+'00'.repeat(12);
    initial[sha(label+'.xah:token')]=values[label];
  }
  await submit(owner,{TransactionType:'SetHook',Hooks:[{Hook:seed.Hook}]});
  const seeded=await submit(owner,{TransactionType:'Invoke',HookParameters:params(values)});
  assert.deepEqual(await state(seeded),initial);
  const install=await submit(owner,{TransactionType:'SetHook',Hooks:modules.map(({Hook})=>({Hook}))});
  const inventory=(await client.request({command:'account_objects',account,type:'hook',ledger_index:'validated'})).result;
  assert.equal(inventory.marker,undefined);
  const hashes=inventory.account_objects.flatMap(o=>o.Hooks??[]).map(h=>h.Hook?.HookHash);
  assert.deepEqual(hashes,modules.map(m=>m.hash));
  assert.deepEqual(await state(install),initial);
  const payment=await submit(user,{TransactionType:'Payment',Destination:account,Amount:'1000'});
  const paid=payment.meta.HookExecutions.map(r=>r.HookExecution).filter(e=>e.HookAccount===account);
  assert.deepEqual(paid.map(e=>e.HookHash),modules.filter(m=>!['claim','burn'].includes(m.name)).map(m=>m.hash));
  for(const e of paid){assert.equal(e.HookResult,3);assert.equal(e.HookReturnCode,'0');}
  assert.deepEqual(await state(payment),initial);
  const steps=[];
  let previous=initial;
  async function invoke(name,fields,expected='tesSUCCESS'){
    const r=await submit(user,{TransactionType:'Invoke',Destination:account,HookParameters:params(fields)},expected);
    const runs=r.meta.HookExecutions.map(h=>h.HookExecution).filter(e=>e.HookAccount===account);
    const records=await state(r);
    const changed=[...new Set([...Object.keys(previous),...Object.keys(records)])].filter(k=>previous[k]!==records[k]);
    const step={name,ledger:r.ledger_index,hash:r.hash,result:r.meta.TransactionResult,records,changed,
      executions:runs.map(e=>({name:modules.find(m=>m.hash===e.HookHash)?.name,result:e.HookResult,code:e.HookReturnCode,
        message:Buffer.from(e.HookReturnString??'','hex').toString().replace(/\0+$/,'')}))};
    steps.push(step);
    if(expected==='tesSUCCESS'){
      assert.deepEqual(runs.map(e=>e.HookHash),active.map(m=>m.hash));
      for(const e of runs){assert.equal(e.HookResult,3);assert.equal(e.HookReturnCode,'0');}
    }else assert.deepEqual(records,previous);
    previous=records;
    return step;
  }
  const base={xn_v:'02',label:hex('alice'),tld:hex('xah')};
  const addr={...base,op:'04',coinType:'00000090',addr:hex('00'+'22'.repeat(20))};
  const ignored=await invoke('other-version',{...addr,xn_v:'01'});
  assert.deepEqual(ignored.changed,[]);
  const address=await invoke('set-address',addr);
  assert.equal(address.records[sha('alice.xah:addr:144')],'00'+'22'.repeat(20));
  assert.equal(address.changed.length,2);
  const text={...base,op:'06',key:hex('avatar'),value:hex('sample')};
  const set=await invoke('set-text',text);
  assert.equal(set.records[sha('alice.xah:text:avatar')],text.value);
  const clear=await invoke('clear-text',{...base,op:'07',key:text.key});
  assert.equal(clear.records[sha('alice.xah:text:avatar')],undefined);
  const profile=await invoke('profile',{...base,op:'06',profile:'0100010000',p0:hex('Alice')});
  assert.equal(profile.records[sha('alice.xah:text:name')],hex('Alice'));
  await invoke('owner-mismatch',{...addr,label:hex('bravo')},'tecHOOK_REJECTED');
  await invoke('invalid-op',{...base,op:'08'},'tecHOOK_REJECTED');
  await invoke('invalid-profile',{...base,op:'06',profile:'0100010001',p0:hex('Alice')},'tecHOOK_REJECTED');
  const after=await invoke('after-rollback',{...addr,addr:hex('00'+'33'.repeat(20))});
  assert.equal(after.records[sha('alice.xah:addr:144')],'00'+'33'.repeat(20));
  const report={scope:'LOCAL_NAMES_CHAIN',result:'PASS',networkId:info.network_id,buildVersion:info.build_version,
    account,sender,namespace,initial,modules:modules.map(({name,hash,invoke})=>({name,hash,invoke})),steps,receipts};
  verifyRoutes(report);
  return report;
}

export function verifyRoutes(report){
  const active=report.modules.filter(m=>m.invoke);
  const cases=[
    ['other-version'],['set-address',0,'addr set'],['set-text',2,'text set'],
    ['clear-text',3,'text cleared'],['profile',7,'profile set'],
    ['owner-mismatch',1,'native owner mismatch',12],['invalid-op',0,'unknown op',4],
    ['invalid-profile',7,'profile invalid',3],['after-rollback',0,'addr set']
  ];
  assert.deepEqual(report.steps.map(s=>s.name),cases.map(c=>c[0]));
  assert.deepEqual(active.map(m=>m.name),names.filter(n=>!['issuance','burn'].includes(n)));
  let prior=report.initial;
  const expectedState={...prior};
  const idx=sha('alice.xah:records');
  const addressKey=sha('alice.xah:addr:144');
  const avatar=sha('alice.xah:text:avatar');
  const indexRecord=tag=>('010001'+(tag?'01':'00')+'0090'+'00'.repeat(28)+tag).padEnd(248,'0');
  for(const [i,[name,index,message,code]] of cases.entries()){
    const step=report.steps[i],receipt=report.receipts[8+i].receipt;
    assert.equal(receipt.validated,true);
    assert.equal(receipt.hash,step.hash);
    assert.equal(receipt.ledger_index,step.ledger);
    assert.equal(receipt.meta.TransactionResult,code?'tecHOOK_REJECTED':'tesSUCCESS');
    assert.equal(step.result,receipt.meta.TransactionResult);
    const runs=receipt.meta.HookExecutions.map(r=>r.HookExecution);
    assert.equal(runs.length,code?index+1:active.length,name);
    assert.equal(step.executions.length,runs.length);
    for(const [j,e] of runs.entries()){
      const rejected=code&&j===index;
      assert.equal(e.HookAccount,report.account);
      assert.equal(e.HookExecutionIndex,j);
      assert.equal(e.HookHash,active[j].hash);
      assert.equal(e.HookResult,rejected?2:3);
      assert.equal(e.HookReturnCode,rejected?code.toString(16):'0');
      const actual=Buffer.from(e.HookReturnString??'','hex').toString().replace(/\0+$/,'');
      const expected=j===index?message:name==='other-version'&&active[j].name!=='claim'?'not v2':
        name==='owner-mismatch'&&j===0?'addr set':j===1?'authorized':'next';
      assert.equal(actual,expected,name+' '+active[j].name);
      assert.deepEqual(step.executions[j],{name:active[j].name,result:e.HookResult,code:e.HookReturnCode,message:actual});
    }
    if(code||i===0){
      assert.deepEqual(step.records,prior);
      assert.ok(!receipt.meta.AffectedNodes.some(n=>(n.CreatedNode??n.ModifiedNode??n.DeletedNode)?.LedgerEntryType==='HookState'));
    }
    if(name==='set-address'){
      expectedState[addressKey]='00'+'22'.repeat(20);
      expectedState[idx]=indexRecord('');
    }else if(name==='set-text'){
      expectedState[avatar]=hex('sample');
      expectedState[idx]=indexRecord('000661766174');
    }else if(name==='clear-text'){
      delete expectedState[avatar];
      expectedState[idx]=indexRecord('');
    }else if(name==='profile'){
      expectedState[sha('alice.xah:text:name')]=hex('Alice');
      expectedState[idx]=indexRecord('0C046E616D65');
    }else if(name==='after-rollback'){
      expectedState[addressKey]='00'+'33'.repeat(20);
    }
    assert.deepEqual(step.records,expectedState,name+' state');
    const changed=[...new Set([...Object.keys(prior),...Object.keys(step.records)])].filter(k=>prior[k]!==step.records[k]);
    assert.deepEqual(step.changed.slice().sort(),changed.sort());
    prior=step.records;
  }
}
