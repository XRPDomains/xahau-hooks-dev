import {floatSet,floatInt,issuedAmount} from './mock-xfl.mjs';
import {parentPort,workerData} from 'node:worker_threads';
import crypto from 'node:crypto';
import {exposeProbeMemory} from './wasm-probe.mjs';
import {decodeAccount,encodeAccount} from '../../scripts/account-codec.mjs';
const bytes=(value,length)=>{if(typeof value!=='string'||!/^(?:[a-fA-F0-9]{2})*$/.test(value)||(length!==undefined&&value.length!==length*2))throw new Error('Invalid fixture hex');return Buffer.from(value,'hex');};
let state=new Map(Object.entries(workerData.initialState).map(([k,v])=>[bytes(k,32).toString('hex'),bytes(v).toString('hex')]));
if([...state.values()].some(v=>v.length>512))throw new Error('Initial mock state exceeds 256 bytes');
const probe=exposeProbeMemory(workerData.wasm,workerData.maxMemoryPages),module=new WebAssembly.Module(probe.bytes);
const supported=new Set(['float_sto','float_int','float_set','slot_set','util_keylet','etxn_fee_base','etxn_details','_g','accept','rollback','hook_account','otxn_type','otxn_generation','otxn_field','otxn_param','hook_param','otxn_id','state','state_set','util_accid','util_raddr','util_sha512h','etxn_reserve','prepare','emit','meta_slot','otxn_slot','slot_subfield','slot','ledger_seq','trace','trace_num']);
for(const name of probe.imports)if(!supported.has(name))throw new Error('Unsupported mock import: '+name);
parentPort.postMessage({scope:'MOCK_ONLY',originalSha256:probe.originalSha256,probeSha256:probe.probeSha256,memoryInstrumented:true,unsupportedAPIsFail:true});
parentPort.on('message',async({fixture:f,reset})=>{
  try{
    if(workerData.probeKeys&&reset)
      state=new Map(Object.entries(reset).map(([k,v])=>[bytes(k,32).toString('hex'),bytes(v).toString('hex')]));
    if(f.phase&&f.phase!=='strong')throw new Error('Only a strong-invocation state overlay is modeled; weak/consensus semantics are unsupported');
    const requests=[],partials=[],accesses=[],overlay=new Map(state),guards=new Map(),calls={},traces=[],emitted=[],slots=new Map();let instance,reserved=0,prepares=0;
    const fieldObject=Object.fromEntries(Object.entries(f.fields??{}).map(([k,v])=>[k,bytes(v)]));
    const terminal=(outcome,p,n,code)=>{throw {terminal:true,outcome,code:BigInt.asUintN(64,code).toString(16).padStart(16,'0'),message:read(p,n).toString('utf8')};};
    function read(p,n){p>>>=0;n>>>=0;const memory=instance.exports.__probe_memory.buffer;if(p>memory.byteLength||n>memory.byteLength-p)throw new Error('Mock memory bounds violation');return Buffer.from(new Uint8Array(memory,p,n));}
    function write(p,cap,value){if(value===undefined)return -5n;const data=Buffer.from(value);read(p,cap);if(data.length>cap)return -4n;new Uint8Array(instance.exports.__probe_memory.buffer,p,data.length).set(data);return BigInt(data.length);}
    const param=(which,p,cap,k,n)=>{
      if((n>>>0)>32)return -3n;
      if(!n)return -4n;
      const name=read(k,n),value=(f[which]??[]).find(item=>bytes(item.name).equals(name))?.value;
      if(f.discoverPayments&&value===undefined&&requests.length<32)
        requests.push({which,name:name.toString('hex'),capacity:cap>>>0});
      return write(p,cap,value===undefined||value===''?undefined:bytes(value));
    };
    const key=(p,n)=>{if(n<1||n>32)throw new Error('Mock state key must be 1..32 bytes');return read(p,n).toString('hex').padStart(64,'0');};
    // Explicit fixtures, scoped to one invocation. No ledger lookup or fee calculation.
    const accounts=new Map();
    for(const [id,flags] of Object.entries(f.accountFlags??{})){
      if(!Number.isInteger(flags)||flags<0||flags>0xFFFFFFFF)throw new Error('Invalid AccountRoot flags');
      const data=Buffer.alloc(4);data.writeUInt32BE(flags);
      accounts.set(accountKey(bytes(id,20)).toString('hex'),{131074:data});
    }
    function accountKey(id){
      const tag=Buffer.from([0,0x61]);
      return Buffer.concat([tag,crypto.createHash('sha512').update(tag).update(id).digest().subarray(0,32)]);
    }
    let attempt=0;
    function child(){return f.children?.[attempt];}
    const env={
      float_sto:(p,n,c,cl,i,il,value,field)=>{
        if(![3,20].includes(cl)||il!==20)return -7n;
        const size=instance.exports.__probe_memory.buffer.byteLength;
        if((p>>>0)+(n>>>0)>size||(c>>>0)+cl>size||(i>>>0)+il>size)return -1n;
        const result=issuedAmount(read(c,cl),read(i,il),value,field,n);
        return typeof result==='bigint'?result:write(p,n,result);
      },
      float_int:floatInt,
      float_set:(exp,man)=>floatSet(exp,man,f.fix20261005!==false),
      util_keylet:(p,n,type,a,b,c,d,e,g)=>{
        if(type!==3||b!==20||c||d||e||g)throw new Error('Only KEYLET_ACCOUNT with AccountID is modeled');
        return write(p,n,accountKey(read(a,b)));
      },
      slot_set:(p,n,s)=>{
        if(n!==34||s<1||s>255)throw new Error('Expected 34-byte AccountRoot keylet and explicit slot');
        const entry=accounts.get(read(p,n).toString('hex'));
        if(!entry)return -5n;
        slots.set(s,entry);return BigInt(s);
      },
      etxn_details:(p,n)=>{
        const size=typeof instance.exports.cbak==='function'?138:116;
        if(n<size)return -4n;
        if(!reserved)return -9n;
        return write(p,n,bytes(child()?.detailsHex,size));
      },
      etxn_fee_base:(p,n)=>{
        if(!reserved)return -9n;
        const fee=child()?.feeDrops;
        if(typeof fee!=='string'||!/^\d+$/.test(fee)||BigInt(fee)>0x7FFFFFFFFFFFFFFFn)throw new Error('Expected decimal feeDrops fixture');
        read(p,n);return BigInt(fee);
      },
      _g:(id,budget)=>{id>>>=0;budget>>>=0;const g=guards.get(id)??{id,budget,visits:0};if(g.budget!==budget||budget<1)throw new Error('Inconsistent guard budget');++g.visits;guards.set(id,g);if(g.visits>budget)throw {terminal:true,outcome:'rollback',code:'fffffffffffffff0',message:'GUARD_VIOLATION'};return 1;},
      accept:(p,n,c)=>terminal('accept',p,n,c),rollback:(p,n,c)=>terminal('rollback',p,n,c),
      hook_account:(p,n)=>write(p,n,f.hookAccount===undefined?undefined:bytes(f.hookAccount,20)),
      otxn_generation:()=>BigInt(f.generation??0),otxn_type:()=>BigInt(f.type??99),otxn_field:(p,n,field)=>write(p,n,fieldObject[field>>>0]),
      otxn_param:(...a)=>param('parameters',...a),hook_param:(...a)=>param('hookParameters',...a),
      otxn_id:(p,n,flags)=>{if(flags!==0)throw new Error('Mock supports otxn_id flags 0 only');return write(p,n,f.txId===undefined?undefined:bytes(f.txId,32));},
      state:(p,n,k,l)=>{
        const id=key(k,l),result=write(p,n,overlay.has(id)?bytes(overlay.get(id)):undefined);
        if(result>=0n||!overlay.has(id))accesses.push(['read',id,!overlay.has(id)]);
        return result;
      },
      state_set:(p,n,k,l)=>{if(n>256)return -7n;const id=key(k,l);accesses.push([n===0?'delete':'write',id]);if(n===0){overlay.delete(id);return 0n;}overlay.set(id,read(p,n).toString('hex'));return BigInt(n);},
      util_accid:(p,n,s,l)=>{let decoded;try{decoded=decodeAccount(read(s,l).toString('ascii'));}catch{return -7n;}return write(p,n,decoded);},
      util_raddr:(p,n,s,l)=>{if(l!==20)return -7n;return write(p,n,Buffer.from(encodeAccount(read(s,l))));},
      util_sha512h:(p,n,s,l)=>write(p,n,crypto.createHash('sha512').update(read(s,l)).digest().subarray(0,32)),
      etxn_reserve:count=>{if(reserved)return -8n;if(!count)return -4n;if((count>>>0)>255)return -3n;reserved=count;return BigInt(count);},
      prepare:(p,n,s,l)=>{if(!reserved)return -9n;if(f.preparedHex===undefined)throw new Error('prepare requires explicit preparedHex fixture; mock does not implement native fee/preparation rules');const partial=read(s,l);partials.push(partial.toString('hex'));++prepares;
        // During discovery only, preserve the partial bytes to identify which prepared payment was emitted.
        return write(p,n,f.discoverPayments?partial:bytes(f.preparedHex));},
      emit:(p,n,s,l)=>{if(!reserved)return -9n;if(emitted.length>=reserved)return -13n;const fixture=child();++attempt;
        const next=fixture?.id??(attempt===1?f.emittedId:undefined);
        if(next===undefined)throw new Error('emit requires explicit emittedId fixture or child id');
        const blob=read(s,l),id=bytes(next,32);
        if(fixture?.expectedHex!==undefined&&!blob.equals(bytes(fixture.expectedHex)))throw new Error('Emitted bytes differ from fixture');
        if(fixture?.error!==undefined){
          if(!Number.isSafeInteger(fixture.error)||fixture.error>=0)throw new Error('Expected negative emit error');
          return BigInt(fixture.error);
        }
        const r=write(p,n,id);if(r===32n)emitted.push({id:id.toString('hex'),blob:blob.toString('hex')});return r;},
      meta_slot:slot=>{if(!f.metadata)return -9n;slots.set(slot,Object.fromEntries(Object.entries(f.metadata).map(([k,v])=>[k,bytes(v)])));return BigInt(slot);},
      otxn_slot:slot=>{slots.set(slot,fieldObject);return BigInt(slot);},
      slot_subfield:(from,field,to)=>{const value=slots.get(from)?.[field>>>0];if(value===undefined)return -5n;slots.set(to,value);return BigInt(to);},
      slot:(p,n,s)=>{const value=slots.get(s);if(!Buffer.isBuffer(value))return -7n;
        if(p===0&&n===0){
          if(value.length>8)return -3n;
          return value.length?BigInt('0x'+value.toString('hex')):0n;
        }
        return write(p,n,value);},
      ledger_seq:()=>BigInt(f.ledgerIndex??1),
      trace:(p,n,s,l,asHex)=>{traces.push({label:read(p,n).toString('utf8'),value:read(s,l).toString(asHex?'hex':'utf8')});return 0n;},
      trace_num:(p,n,value)=>{traces.push({label:read(p,n).toString('utf8'),value:value.toString()});return 0n;}
    };
    for(const [name,fn]of Object.entries(env))env[name]=(...args)=>{calls[name]=(calls[name]??0)+1;const fault=f.faults?.[name];if(fault&&calls[name]===(fault.at??1)){if(['_g','accept','rollback'].includes(name))throw new Error('Terminal/guard fault injection unsupported');return BigInt(fault.code);}return fn(...args);};
    instance=await WebAssembly.instantiate(module,{env});
    let result;
    try{
      const entry=f.entry??'hook';if(!['hook','cbak'].includes(entry)||typeof instance.exports[entry]!=='function')throw new Error('Missing/invalid mock entry');
      instance.exports[entry](f.argument??0);throw new Error('Hook returned without terminal accept/rollback');
    }catch(error){
      if(error.terminal)result=error;
      else result={outcome:'trap',message:error.message,code:null};
    }
    if(result.outcome==='accept')state=overlay;
    const counters=workerData.probeKeys?.map(k=>instance.exports[k].value);
    parentPort.postMessage({scope:'MOCK_ONLY',...result,...(counters?{counters}:{}),...(f.discoverPayments?{requests}:{}),accesses,partials,committed:result.outcome==='accept',state:Object.fromEntries(state),emitted:result.outcome==='accept'?emitted:[],discardedEmissions:result.outcome==='accept'?0:emitted.length,guards:[...guards.values()],calls,traces,prepares});
  }catch(error){parentPort.postMessage({error:error.message});}
});
