import assert from 'node:assert/strict';
import {network,simulate} from './payment-network.mjs';
import {parseSeeds,propose} from './chain-inputs.mjs';
import {integer} from './lib.mjs';

export function paymentPartial(blob,ids){
  assert.match(blob,/^12000061[0-9a-f]{16}8314[0-9a-f]{40}$/,'Expected a prepared native Payment with Amount and Destination');
  const bits=BigInt('0x'+blob.slice(8,24));
  const drops=bits-0x4000000000000000n;
  assert.ok(drops>0n&&drops<=9999999n,'Amount outside native test range');
  const to=[...ids].find(([,id])=>id===blob.slice(28))?.[0];
  assert.ok(to,'Destination is outside disposable accounts');
  return {to,amount:String(drops)};
}

function bind(plan,{alias,m,p,r}){
  for(const req of r.requests){
    if(req.capacity!==20||req.which==='parameters'&&p.index!==0)continue;
    const key=Buffer.from(req.name,'hex').toString('utf8');
    if(!key||Buffer.from(key).toString('hex')!==req.name)continue;
    const target=req.which==='parameters'?plan.payments[0]:plan.accounts[alias].find(h=>h.name===m.name);
    const n=Object.keys(plan.accounts).length;
    if(n>=8)return false;
    const name='account'+(n+1);
    plan.accounts[name]=[];
    target.params={...target.params,[key]:'$'+name};
    return true;
  }
  return false;
}

// Resolve only fields actually observed by the WASM. Every new binding starts a clean replay.
function extend(plan,call,depth){
  const {r,p,m,alias,children,ids}=call;
  if(!r.emitted.length)return bind(plan,call);
  assert.equal(r.outcome,'accept');
  assert.ok(p.generation<depth,'Emission exceeds search depth');
  assert.ok(r.emitted.length>=children.length,'Emission count changed during discovery');
  const partials=[...r.partials];
  for(const [i,{blob}] of r.emitted.entries()){
    const index=partials.indexOf(blob);
    assert.ok(index>=0,'Only unchanged prepare/emit payments can be discovered');
    partials.splice(index,1);
    const payment={parent:p.index,via:m.name,from:alias,...paymentPartial(blob,ids)};
    if(children[i])assert.deepEqual(plan.payments[children[i].index],payment,'Payment changed during discovery');
    else plan.payments.push(payment);
  }
  return r.emitted.length>children.length;
}

export async function discoverNetwork(modules,build,flags={},log={}){
  const names=modules.map(m=>m.name);
  const roots=modules.filter(m=>m.emits);
  assert.ok(roots.length,'Network discovery needs a module that imports emit');
  const depth=integer(Number(flags['--depth']??2),1,8,'network depth');
  const budget=integer(Number(flags['--budget']??40),1,128,'network budget');
  const amount=flags['--payment']??'1000000';
  assert.match(amount,/^[1-9][0-9]{0,6}$/);
  const seeds=parseSeeds(flags['--params']),install=Object.fromEntries(parseSeeds(flags['--hook-params']));
  const placement=name=>({name,...(Object.keys(install).length?{params:install}:{})});
  const queue=[],seen=new Set();
  function enqueue(plan,first=false){
    const key=JSON.stringify(plan);
    if(seen.has(key)||seen.size>=budget*8)return;
    seen.add(key);
    if(first)queue.unshift(plan);
    else queue.push(plan);
  }
  const inputs=roots.map(m=>{
    const {cases}=propose([{name:m.name,types:['Payment']}],[m.hints],seeds,8,true);
    return [Object.fromEntries(seeds),...cases.map(c=>({...c.params,...Object.fromEntries(seeds)}))];
  });
  for(let i=0;i<Math.max(...inputs.map(a=>a.length));i++)for(const [j,m] of roots.entries()){
    const params=inputs[j][i];
    if(params)enqueue({version:1,accounts:{payer:[],entry:[placement(m.name)]},
      payments:[{from:'payer',to:'entry',amount,...(Object.keys(params).length?{params}:{})}]});
  }
  Object.assign(log,{budget,depth,attempts:0,handlers:names,emitters:roots.map(m=>m.name),rejections:[],status:'NO_MATCH'});
  let best,score=-1;
  const checked=plan=>network(plan,build,names,!!flags['--ledger']);
  while(queue.length&&log.attempts<budget){
    const plan=queue.shift();
    if(best&&log.activeEmitters.length===roots.length&&plan.payments.length===1)continue;
    log.attempts++;
    try{
      const probe=await simulate(checked(plan),undefined,call=>extend(plan,call,depth));
      if(!probe){enqueue(plan,true);continue;}
      assert.ok(plan.payments.length>1,'No emitted payment');
      const installed=new Set(Object.values(plan.accounts).flat().map(h=>h.name));
      const missing=names.filter(name=>!installed.has(name));
      const rows=checked(plan).rows;
      const levels=Math.max(...rows.map(p=>p.generation));
      if(!missing.length){
        const result=await simulate(checked(plan));
        const active=[...new Set(rows.slice(1).map(p=>p.via))];
        const rank=active.length*1000+levels*100+rows.length;
        if(rank>score){
          score=rank;
          best={plan,names,...result};
          log.activeEmitters=active;
          if(levels===depth&&active.length===roots.length)break;
        }
      }
      // A terminal recipient can host another handler. Keep the simpler plan when it adds no payments.
      const targets=[...new Set(rows.slice(1).filter(p=>!plan.accounts[p.to].length&&p.generation<=depth).map(p=>p.to))];
      const options=missing.length?missing:levels<depth?roots.map(m=>m.name):[];
      for(const name of options)for(const alias of targets){
        const candidate=structuredClone(plan);
        candidate.accounts[alias].push(placement(name));
        enqueue(candidate,true);
      }
      if(missing.length){
        const together=structuredClone(plan);
        together.accounts.entry.push(...missing.map(placement));
        together.accounts.entry.sort((a,b)=>names.indexOf(a.name)-names.indexOf(b.name));
        enqueue(together);
      }
    }catch(error){
      const reason=error.message.slice(0,170);
      if(!log.rejections.includes(reason)&&log.rejections.length<8)log.rejections.push(reason);
    }
  }
  log.budgetReached=!!queue.length&&log.attempts===budget;
  if(!best)throw new Error('No complete payment network after '+log.attempts+ (log.attempts===1?' replay attempt. ':' replay attempts. ')+(log.rejections[0]??'Check the search budget')+'. Supply tests/network.json or adjust --params, --payment, --depth or --budget.');
  // Capture short status values indexed by emitted IDs as reviewable examples.
  const chosen=checked(best.plan),expectState=[];
  for(const p of chosen.rows.slice(1)){
    const m=chosen.accounts.get(p.from).find(h=>h.name===p.via);
    const key=(p.index+1).toString(16).padStart(64,'0');
    const value=best.state[p.from][m.namespace][key];
    if(value&&value.length<=8)expectState.push({account:p.from,handler:p.via,payment:p.index,value});
  }
  if(expectState.length)best.plan.expectState=expectState;
  log.status='OBSERVED';
  log.accounts=Object.keys(best.plan.accounts).length;
  log.payments=best.plan.payments.length;
  return {...best,origin:'DISCOVERED'};
}
