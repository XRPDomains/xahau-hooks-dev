import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {decodeAccount} from '../scripts/account-codec.mjs';

const read=file=>JSON.parse(fs.readFileSync(file));
const write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value));
const normalized=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k.toLowerCase(),v.toLowerCase()]));

for(const mode of ['--sequence','--prepare'])
test(mode+' discovers text lifecycle from project C and matches both standalone snapshots',
  {skip:!process.env.XAHAU_NAMES_REPLAY||!process.env.XAHAU_NAMES_SOURCE},t=>{
    const {handlers,evidence}=read(process.env.XAHAU_NAMES_REPLAY);
    const data=read(evidence),dir=fs.mkdtempSync(path.join(os.tmpdir(),'text sequence '));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    assert.equal(data.result,'PASS');
    const names=['set-text','clear-text'],batch=read(path.join(handlers,'handlers.json'));
    const items=batch.items.filter(i=>names.includes(i.name));
    assert.deepEqual(items.map(i=>i.name),names);
    for(const name of names){
      const file=path.join(name,'artifact/hook.cleaned.wasm');
      const bytes=fs.readFileSync(path.join(handlers,file));
      const hash=crypto.createHash('sha512').update(bytes).digest('hex').slice(0,64).toUpperCase();
      assert.equal(hash,data.modules.find(m=>m.name===name).hash);
      fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
      fs.writeFileSync(path.join(dir,file),bytes);
    }
    write(path.join(dir,'handlers.json'),{format:batch.format,result:batch.result,items});
    write(path.join(dir,'manifest.json'),names);
    const start=data.steps.findIndex(s=>s.name==='set-address');
    assert.ok(start>=0);
    const ns=data.namespace;
    write(path.join(dir,'context.json'),{
      hooks:names.map(name=>({name,namespace:ns,types:['Invoke']})),
      account:decodeAccount(data.account).toString('hex'),peer:decodeAccount(data.sender).toString('hex'),
      initialState:{[ns]:data.steps[start].records}
    });
    const script=fileURLToPath(new URL('../scripts/generate-chain.mjs',import.meta.url));
    const result=spawnSync(process.execPath,[script,mode,...(mode==='--prepare'?['--target','clear-text']:[]),'--depth','2','--build','.',
      '--source',path.resolve(process.env.XAHAU_NAMES_SOURCE),'--manifest','manifest.json',
      // Supply the fixture's record identifiers explicitly. Operations still come from source.
      '--params','label=616c696365,tld=786168,key=617661746172',
      '--routing','context.json','--context','context.json','--out','trial'],{cwd:dir,encoding:'utf8',timeout:120000});
    assert.equal(result.status,0,result.stderr||result.stdout);
    const load=name=>read(path.join(dir,'trial',name+'.json'));
    const state=normalized(data.steps[start].records);
    const suite=load('chain'),report=load('verification');
    assert.equal(suite.cases.length,2);
    if(mode==='--prepare'){
      assert.deepEqual(load('prerequisites').controls[0].goal.changes,{});
      assert.deepEqual(load('alternate-peer-verification').results[0].runs.at(-1),['clear-text','rollback','c']);
      assert.deepEqual(load('goal').initialState,load('alternate-peer').initialState);
    }else assert.deepEqual(load('sequence').edges[0].withoutPrevious.changes,{});
    for(const [i,c] of suite.cases.entries()){
      const s=data.steps[start+1+i];
      assert.equal(s.name,names[i]);
      const tx=data.receipts.find(r=>r.hash===s.hash).transaction;
      assert.equal(c.route,'incoming');
      assert.equal(tx.Account,data.sender);
      assert.equal(tx.Destination,data.account);
      assert.equal(tx.TransactionType,c.type);
      assert.deepEqual(Object.fromEntries(tx.HookParameters.map(({HookParameter:p})=>
        [Buffer.from(p.HookParameterName,'hex').toString(),p.HookParameterValue.toLowerCase()])),c.params);
      assert.deepEqual(report.results[i].runs,s.executions.filter(x=>names.includes(x.name))
        .map(x=>[x.name,x.result===3?'accept':'rollback',x.code]));
      for(const [id,v] of Object.entries(report.results[i].changes)){
        const [namespace,key]=id.split(':');
        assert.equal(namespace,ns.toLowerCase());
        if(v===null)delete state[key];
        else state[key]=v;
      }
      assert.deepEqual(state,normalized(s.records));
    }
  });
