import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createMockRuntime} from '../../assets/toolchain/mock-runtime.mjs';

const dir=path.resolve(process.argv[2]);
const repaired=process.argv[3]==='--guard-repairs';
const folder=repaired?'automatic':'complete';
const {items}=JSON.parse(fs.readFileSync(path.join(dir,folder,'batch.json')));
const hex=text=>Buffer.from(text).toString('hex');
const u64=n=>BigInt(n).toString(16).padStart(16,'0');
const account='11'.repeat(20),sender='22'.repeat(20);
const payment=n=>({type:0,hookAccount:account,fields:{
  524289:sender,524291:account,393217:u64(0x4000000000000000n+BigInt(n))}});
const children=Array.from({length:5},(_,i)=>({id:'ab'.repeat(31)+'0'+i,feeDrops:'10',detailsHex:'00'.repeat(116)}));
const key=name=>hex(name).padStart(64,'0');
const tests=[];
async function check(file,name,fixture,expected,initial={},verify=()=>{}){
  const row=items.find(i=>i.source.endsWith('/'+file+'.c'));
  assert.equal(row.guard,'PASS');
  const bytes=fs.readFileSync(path.join(dir,folder,row.id,'artifact/hook.cleaned.wasm'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256);
  const initialState=Object.fromEntries(Object.entries(initial).map(([k,v])=>[key(k),v]));
  const runtime=await createMockRuntime(bytes,{initialState,timeoutMs:5000});
  try{
    const result=await runtime.run(fixture);
    assert.equal(result.outcome,expected,file+' '+name+' '+result.message);
    if(expected==='rollback'){
      assert.deepEqual(result.state,initialState);
      assert.equal(result.emitted.length,0);
    }
    verify(result);
    tests.push({file,name,expected});
  }finally{await runtime.close();}
}
if(!repaired){
for(const admin of [sender,'33'.repeat(20)]){
  await check('install_parameter_admin','caller '+(admin===sender?'authorized':'unauthorized'),
    {type:99,hookAccount:account,fields:{524289:sender},hookParameters:[{name:hex('A_ACC'),value:admin}]},
    admin===sender?'accept':'rollback');
}
for(const name of ['max','min']){
  for(const delta of [-1,0,1]){
    const ok=name==='max'?delta<=0:delta>=0;
    await check('install_parameter_'+name,'2 XAH plus '+delta+' drops',
      {...payment(2000000+delta),hookParameters:[{name:hex(name.toUpperCase()),value:u64(2)}]},
      ok?'accept':'rollback');
  }
}
await check('basic_state_count_increase','last increment',payment(1),'accept',{CNT:u64(99)},
  r=>assert.equal(r.state[key('CNT')],u64(100)));
await check('basic_state_count_increase','limit',payment(1),'rollback',{CNT:u64(100)});
const currency='00'.repeat(12)+hex('XPN')+'00'.repeat(5),issuer='33'.repeat(20);
const state={AMT_IN:u64(2),AMT_OUT:u64(5),CURRENCY:currency,ISSUER:issuer,F_ACC1:'44'.repeat(20),F_ACC2:'55'.repeat(20)};
await check('invoke_multi_iou_emit','two issued payments',{...payment(2000000),children},'accept',state,r=>{
  assert.equal(r.emitted.length,2);
  for(const [i,child] of r.emitted.entries()){
    const blob=child.blob.toLowerCase();
    assert.ok(blob.includes('61d491c37937e08000'+currency+issuer));
    assert.ok(blob.includes('8314'+state['F_ACC'+(i+1)]));
  }
});
await check('invoke_multi_iou_emit','serialization failure',
  {...payment(2000000),children,faults:{float_sto:{code:-4}}},'rollback',state);
}
for(const count of [1,5]){
  const file=count===1?'invoke_uri_remit':'invoke_multi_uri_remit';
  for(const length of [192,193,256,257]){
    const prefix='p'.repeat(length-11);
    await check(file,'URI bytes '+length,{...payment(1),children},length>256?'rollback':'accept',
      {PREFIX:hex(prefix),TOTAL:u64(5),COUNT:u64(5),MINT:u64(count)},r=>{
        if(length>256)return;
        assert.equal(r.state[key('COUNT')],u64(5-count));
        assert.equal(r.emitted.length,count);
        for(const [i,child] of r.emitted.entries()){
          const vl=length<=192?'c0':'c1'+(length-193).toString(16).padStart(2,'0');
          const uri=prefix+String(i+1).padStart(6,'0')+'.json';
          assert.ok(child.blob.toLowerCase().endsWith('e05c75'+vl+hex(uri)+'e1'));
        }
      });
  }
}
fs.writeFileSync(path.join(dir,repaired?'guard-cases.json':'cases.json'),JSON.stringify(tests,null,2)+'\n');
console.log('Compatibility scenarios passed',tests.length);
