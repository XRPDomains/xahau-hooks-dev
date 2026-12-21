import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {nodeBinary,withStandalone,pin} from '../../scripts/standalone.mjs';
import {createMockRuntime} from '../../assets/toolchain/mock-runtime.mjs';
import {maskFor,typeIds} from '../../scripts/hookon-lib.mjs';
import {decodeAccount,encodeAccount} from '../../scripts/account-codec.mjs';
const {Client,Wallet,encode}=createRequire(new URL('../../assets/examples/deploy/package.json',import.meta.url))('xahau');
const dir=path.resolve(process.argv[2]);
const repaired=process.argv[3]==='--guard-repairs';
const folder=repaired?'automatic':'complete';
const batch=JSON.parse(fs.readFileSync(path.join(dir,folder,'batch.json')));
assert.equal(batch.guarded,repaired?20:110);
if(repaired){
  const plans=JSON.parse(fs.readFileSync(path.join(dir,'automatic.json')));
  batch.items=batch.items.filter(item=>plans.some(p=>p.guardRepair&&p.wasm===item.sha256&&p.source===item.source));
  assert.equal(batch.items.length,2);
}
const sha=(bytes,alg='sha256')=>crypto.createHash(alg).update(bytes).digest('hex');
const account=w=>decodeAccount(w.classicAddress).toString('hex');
const hex=s=>Buffer.from(s).toString('hex');
const report={scope:'LOCAL_STANDALONE',pin:pin.version,rows:[]};
const save=()=>fs.writeFileSync(path.join(dir,repaired?'guard-ledger.json':'ledger.json'),JSON.stringify(report,null,2)+'\n');
const funded=new Set();

async function submit(client,wallet,tx){
  const prepared=await client.autofill({...tx,Account:wallet.classicAddress,NetworkID:2133900,Fee:'0'});
  const fee=(await client.request({command:'fee',tx_blob:encode({...prepared,SigningPubKey:''})})).result.drops.base_fee;
  assert.ok(BigInt(fee)>0n&&BigInt(fee)<1000000000n);
  const signed=wallet.sign({...prepared,Fee:fee});
  const result=(await client.submit(signed.tx_blob)).result.engine_result;
  assert.ok(['tesSUCCESS','terQUEUED','tecHOOK_REJECTED'].includes(result),result);
  await client.request({command:'ledger_accept'});
  const r=(await client.request({command:'tx',transaction:signed.hash,binary:false})).result;
  assert.equal(r.validated,true);
  assert.equal(r.hash,signed.hash);
  assert.equal(r.NetworkID,2133900);
  if(tx.TransactionType==='SetHook'||!r.meta.HookExecutions)assert.equal(r.meta.TransactionResult,'tesSUCCESS');
  return r;
}

async function exercise(client,root,peer,item,row){
  const wasm=fs.readFileSync(path.join(dir,folder,item.id,'artifact/hook.cleaned.wasm'));
  assert.equal(item.guard,'PASS');
  assert.equal(sha(wasm),item.sha256);
  const owner=Wallet.generate(),outgoing=item.source.includes('_Outgoing_');
  const sender=outgoing?owner:peer,recipient=outgoing?peer:owner;
  const invoke=item.source.includes('Invoke_Parameters/')||item.source.endsWith('install_parameter_admin.c');
  const type=invoke?'Invoke':'Payment';
  const fields={524289:account(sender),524291:account(recipient)};
  const tx={TransactionType:type,Destination:recipient.classicAddress};
  if(!invoke){
    tx.Amount='1500000';
    fields[393217]=(0x4000000000000000n|BigInt(tx.Amount)).toString(16);
  }
  const params=[];
  const key=item.source.match(/install_parameter_(\w+)\.c$/)?.[1];
  if(key)params.push({name:hex(key==='admin'?'A_ACC':key.toUpperCase()),value:key==='admin'?account(peer):'0000000000000002'});
  const fixture={type:invoke?99:0,hookAccount:account(owner),fields,hookParameters:params,
    accountFlags:{[account(owner)]:0,[account(peer)]:0},
    children:Array.from({length:5},(_,i)=>({id:(10+i).toString(16).padStart(2,'0').repeat(32),feeDrops:'10',detailsHex:'00'.repeat(116)}))};
  row.route=outgoing?'outgoing':'incoming';
  row.type=type;
  const runtime=await createMockRuntime(wasm,{timeoutMs:5000});
  try{
    const r=await runtime.run(fixture);
    row.mock={outcome:r.outcome,code:r.code,emissions:r.emitted.length};
    assert.ok(['accept','rollback'].includes(r.outcome),r.message);
    // These two examples use fixed destination IDs. Create them only on this disposable network.
    if(item.source.startsWith('Emit_Invoke/hardcoded')){
      for(const {blob} of r.emitted){
        const bytes=Buffer.from(blob,'hex');
        assert.equal(bytes.readUInt16BE(96),0x8314);
        const destination=encodeAccount(bytes.subarray(98,118));
        if(funded.has(destination))continue;
        await submit(client,root,{TransactionType:'Payment',Destination:destination,Amount:'1000000000'});
        funded.add(destination);
      }
    }
  }finally{await runtime.close();}
  await submit(client,root,{TransactionType:'Payment',Destination:owner.classicAddress,Amount:'1000000000'});
  const sequence=item.source.startsWith('Remit_URI/invoke_');
  const hook={CreateCode:wasm.toString('hex').toUpperCase(),HookNamespace:item.sha256.toUpperCase(),
    HookOn:maskFor(typeIds(sequence?'Payment,Invoke':type)),HookApiVersion:0};
  if(params.length)hook.HookParameters=params.map(p=>({HookParameter:{
    HookParameterName:p.name.toUpperCase(),HookParameterValue:p.value.toUpperCase()}}));
  const install=await submit(client,owner,{TransactionType:'SetHook',Hooks:[{Hook:hook}]});
  row.install=install.hash;
  const receipt=await submit(client,sender,tx);
  row.transaction=receipt.hash;
  const executions=receipt.meta.HookExecutions??[];
  assert.equal(executions.length,1);
  const e=executions[0].HookExecution;
  assert.equal(e.HookAccount,owner.classicAddress);
  assert.equal(e.HookHash,sha(wasm,'sha512').slice(0,64).toUpperCase());
  row.ledger={outcome:e.HookResult===3?'accept':e.HookResult===2?'rollback':'other',
    code:e.HookReturnCode.toLowerCase().padStart(16,'0'),emissions:e.HookEmitCount};
  assert.equal(receipt.meta.TransactionResult,row.mock.outcome==='accept'?'tesSUCCESS':'tecHOOK_REJECTED');
  assert.deepEqual(row.ledger,row.mock);
  if(e.HookEmitCount)row.children=await settle(client,receipt,e);
  if(sequence){
    // Prove that the patched serializers can mint across the variable-length boundary.
    const count=item.source.includes('multi')?5:1;
    const prefix='p'.repeat(count===5?182:181);
    const config={PREFIX:hex(prefix),COUNT:'0000000000000005'};
    if(count===5)config.MINT=config.COUNT;
    const init=await submit(client,owner,{TransactionType:'Invoke',HookParameters:
      Object.entries(config).map(([k,v])=>({HookParameter:{HookParameterName:hex(k).toUpperCase(),HookParameterValue:v.toUpperCase()}}))});
    assert.equal(init.meta.TransactionResult,'tesSUCCESS');
    const payment=await submit(client,peer,tx);
    const mint=payment.meta.HookExecutions[0].HookExecution;
    assert.equal(payment.meta.TransactionResult,'tesSUCCESS');
    assert.equal(mint.HookEmitCount,count);
    row.mints=await settle(client,payment,mint);
    assert.deepEqual(row.mints.map(c=>c.uri.toLowerCase()).sort(),
      Array.from({length:count},(_,i)=>hex(prefix+String(i+1).padStart(6,'0')+'.json')));
  }
}

async function settle(client,parent,execution){
  const children=[];
  for(let i=0;i<6&&children.length<execution.HookEmitCount;i++){
    await client.request({command:'ledger_accept'});
    const ledger=(await client.request({command:'ledger',ledger_index:'validated',transactions:true})).result.ledger;
    for(const hash of ledger.transactions){
      const child=(await client.request({command:'tx',transaction:hash,binary:false})).result;
      if(child.EmitDetails?.EmitParentTxnID!==parent.hash)continue;
      assert.equal(child.validated,true);
      assert.equal(child.Account,execution.HookAccount);
      assert.equal(child.EmitDetails.EmitHookHash,execution.HookHash);
      assert.equal(child.meta.TransactionResult,'tesSUCCESS',child.TransactionType+' child');
      if(child.TransactionType==='Remit'){
        const token=child.meta.AffectedNodes.map(n=>n.CreatedNode).find(n=>n?.LedgerEntryType==='URIToken');
        assert.equal(token.NewFields.Owner,parent.Account);
        assert.equal(token.NewFields.URI,child.MintURIToken.URI);
      }
      children.push({hash,type:child.TransactionType,result:child.meta.TransactionResult,uri:child.MintURIToken?.URI});
    }
  }
  assert.equal(children.length,execution.HookEmitCount);
  return children;
}

async function run(nodeKey){
  const client=new Client('ws://127.0.0.1:18275');
  await client.connect();
  try{
    const info=(await client.request({command:'server_info'})).result.info;
    assert.equal(info.network_id,2133900);
    assert.equal(info.pubkey_node,nodeKey);
    assert.equal(info.build_version,pin.version);
    await client.request({command:'ledger_accept'});
    const root=Wallet.fromEntropy(crypto.createHash('sha512').update('masterpassphrase').digest().subarray(0,16),{algorithm:'ecdsa-secp256k1'});
    const peer=Wallet.generate();
    await submit(client,root,{TransactionType:'Payment',Destination:peer.classicAddress,Amount:'1000000000'});
    for(const item of batch.items){
      const row={source:item.source,sha256:item.sha256};
      report.rows.push(row);
      try{await exercise(client,root,peer,item,row);row.result='PASS';}
      catch(error){row.result='FAIL';row.error=error.message.slice(0,300);console.error(item.source,row.error);}
      save();
    }
  }finally{await client.disconnect();}
}
try{
  report.extraFeatures=['Remit'];
  await withStandalone(await nodeBinary(null,false),null,report,run,false,{remit:true});
  report.passed=report.rows.filter(r=>r.result==='PASS').length;
  assert.equal(report.passed,repaired?2:110);
  assert.equal(report.node,'STOPPED');
}finally{save();}
