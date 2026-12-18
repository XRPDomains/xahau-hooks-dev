import assert from 'node:assert/strict';
import fs from 'node:fs';
import {network,simulate} from '../../../scripts/payment-network.mjs';
import {decodeAccount} from '../../../scripts/account-codec.mjs';
import {codeOf} from '../../../scripts/multi-hook.mjs';
import {install,namespaceState,transaction} from './probe-suite.mjs';

function installation(modules){
  const set=install({modules});
  modules.forEach((m,i)=>{if(m.emits)delete set.Hooks[i].Hook.HookCanEmit;});
  return set;
}

function success(tx){
  assert.equal(tx.validated,true);
  assert.equal(tx.meta.TransactionResult,'tesSUCCESS');
  assert.match(tx.hash,/^[A-F0-9]{64}$/);
}

export function matchChild(net,addresses,txs,tx){
  success(tx);
  assert.equal(tx.TransactionType,'Payment');
  const d=tx.EmitDetails;
  const parent=txs.findIndex(t=>t?.hash===d?.EmitParentTxnID);
  assert.ok(parent>=0&&tx.ledger_index>txs[parent].ledger_index,'Unknown or late parent');
  const row=net.rows.find(p=>p.parent===parent&&addresses[p.from]===tx.Account&&
    addresses[p.to]===tx.Destination&&p.amount===tx.Amount&&
    net.accounts.get(p.from).some(m=>m.name===p.via&&m.hookHash===d.EmitHookHash));
  assert.ok(row&&!txs[row.index]&&!txs.some(t=>t?.hash===tx.hash),'Unexpected or duplicate emitted payment');
  assert.equal(d.EmitGeneration,row.generation);
  const mod=net.accounts.get(row.from).find(m=>m.name===row.via);
  assert.equal(d.EmitCallback,mod.callback?tx.Account:undefined);
  return row.index;
}

export async function compareNetwork(net,addresses,txs,state){
  assert.equal(txs.length,net.rows.length);
  const replay=await simulate(net,txs);
  let callbacks=0;
  for(const {index,runs} of replay.trace){
    const actual=(txs[index].meta.HookExecutions??[]).map(({HookExecution:e})=>{
      const alias=Object.keys(addresses).find(k=>addresses[k]===e.HookAccount);
      const m=net.accounts.get(alias)?.find(h=>h.hookHash===e.HookHash);
      assert.ok(m&&e.HookResult===3,'Unexpected Hook execution');
      const callback=!!(e.Flags&2);
      if(callback)callbacks++;
      return {alias,name:m.name,callback,code:codeOf(e.HookReturnCode),emissions:e.HookEmitCount};
    });
    assert.deepEqual(actual,runs);
  }
  assert.deepEqual(state,replay.state);
  return {callbacks,replay};
}

export async function probeNetwork({client,root,submit,receipts,out,build,input,generate}){
  const {plan,names}=input;
  const aliases=Object.keys(plan.accounts);
  const map=fn=>Object.fromEntries(aliases.map(k=>[k,fn(k)]));
  const wallets=map(()=>generate());
  const addresses=map(k=>wallets[k].classicAddress);
  const net=network(plan,build,names,true,map(k=>decodeAccount(addresses[k]).toString('hex')));
  await simulate(net);
  for(const Destination of Object.values(addresses))
    await submit(root,{TransactionType:'Payment',Destination,Amount:'10000000000'});
  const installs={};
  for(const [alias,modules] of net.accounts){
    if(!modules.length)continue;
    const set=installation(modules);
    const tx=await submit(wallets[alias],set);
    success(tx);
    assert.equal(tx.Account,addresses[alias]);
    assert.deepEqual(tx.Hooks,set.Hooks);
    const created=tx.meta.AffectedNodes.map(n=>n.CreatedNode).find(n=>n?.LedgerEntryType==='Hook');
    assert.deepEqual(created.NewFields.Hooks.map(h=>h.Hook.HookHash),modules.map(m=>m.hookHash));
    installs[alias]=tx.hash;
  }
  const p=net.rows[0];
  const tx=await submit(wallets[p.from],transaction({type:'Payment',route:'incoming',amount:p.amount,params:p.parameters},addresses[p.to]));
  success(tx);
  assert.equal(tx.Account,addresses[p.from]);
  assert.equal(tx.Destination,addresses[p.to]);
  assert.equal(tx.Amount,p.amount);
  const txs=[tx],state={};
  const evidence={scope:'LOCAL_NETWORK',addresses,installs,receipts,txs,state};
  const save=()=>fs.writeFileSync(out,JSON.stringify(evidence,null,2)+'\n');
  save();
  let count=1;
  for(let i=0;i<16&&count<net.rows.length;i++){
    await client.request({command:'ledger_accept'});
    const ledger=(await client.request({command:'ledger',ledger_index:'validated',transactions:true})).result.ledger;
    for(const hash of ledger.transactions){
      const child=(await client.request({command:'tx',transaction:hash,binary:false})).result;
      if(!child.EmitDetails)continue;
      assert.equal(child.hash,hash);
      evidence.pending=child;
      save();
      txs[matchChild(net,addresses,txs,child)]=child;
      delete evidence.pending;
      count++;
      save();
    }
  }
  assert.equal(count,net.rows.length,'Missing emitted payments after 16 closes');
  const last=Math.max(...txs.map(t=>t.ledger_index));
  for(const [alias,modules] of net.accounts)
    state[alias]=await namespaceState(client,{modules},addresses[alias],last);
  save();
  return {scope:evidence.scope,stage:'COLLECTED',payments:count};
}

export async function reviewNetwork({plan,names},build,data){
  const {addresses,installs,receipts,txs,state}=data;
  assert.equal(data.scope,'LOCAL_NETWORK');
  const aliases=Object.keys(plan.accounts);
  assert.deepEqual(Object.keys(addresses),aliases);
  assert.equal(new Set(Object.values(addresses)).size,aliases.length);
  const ids=Object.fromEntries(aliases.map(k=>[k,decodeAccount(addresses[k]).toString('hex')]));
  const net=network(plan,build,names,true,ids);
  let i=0,last=0;
  function next(account,expected){
    const {hash,receipt:r}=receipts[i++];
    success(r);
    assert.equal(r.hash,hash);
    assert.equal(r.Account,account);
    assert.equal(r.NetworkID,2133900);
    assert.ok(r.ledger_index>last);
    last=r.ledger_index;
    for(const key of ['TransactionType','Amount','Destination','Hooks','HookParameters'])
      assert.deepEqual(r[key],expected[key],'Receipt mismatch at '+key);
    return r;
  }
  for(const Destination of Object.values(addresses))
    next('rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh',{TransactionType:'Payment',Destination,Amount:'10000000000'});
  const confirmed={};
  for(const [alias,modules] of net.accounts){
    if(!modules.length)continue;
    const tx=next(addresses[alias],installation(modules));
    const created=tx.meta.AffectedNodes.map(n=>n.CreatedNode).find(n=>n?.LedgerEntryType==='Hook');
    assert.deepEqual(created.NewFields.Hooks.map(h=>h.Hook.HookHash),modules.map(m=>m.hookHash));
    confirmed[alias]=tx.hash;
  }
  assert.deepEqual(installs,confirmed);
  const p=net.rows[0];
  const parent=next(addresses[p.from],transaction({type:'Payment',route:'incoming',amount:p.amount,params:p.parameters},addresses[p.to]));
  assert.equal(i,receipts.length);
  assert.deepEqual(txs[0],parent);
  assert.equal(txs.length,net.rows.length);
  const checked=[parent];
  for(let j=1;j<txs.length;j++){
    assert.equal(matchChild(net,addresses,checked,txs[j]),j);
    checked.push(txs[j]);
  }
  const {callbacks,replay}=await compareNetwork(net,addresses,checked,state);
  return {replay,result:{scope:data.scope,accounts:aliases.length,installations:Object.keys(installs).length,installs,
    emissions:txs.length-1,generations:Math.max(...net.rows.map(p=>p.generation)),callbacks,cases:txs.length,
    transactions:receipts.length+txs.length-1,finalStateMatches:true,result:'PASS'}};
}
