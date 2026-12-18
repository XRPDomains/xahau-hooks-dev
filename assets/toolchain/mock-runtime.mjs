import {Worker} from 'node:worker_threads';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

export function executionDigest(r){
  return createHash('sha256').update(JSON.stringify([r.outcome,r.code,r.message,r.state,r.emitted,r.discardedEmissions,r.calls,r.accesses,r.partials])).digest('hex');
}
function capture(file,data){
  // Only the project runner creates this bounded, transient input journal.
  if(!file||!file.endsWith('coverage-inputs.jsonl'))return;
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>=8388608)return;
  fs.appendFileSync(file,JSON.stringify(data)+'\n');
}
export async function createMockRuntime(wasm,{timeoutMs=1000,maxMemoryPages=64,initialState={},handlerName,probeKeys}={}){
  if(!Number.isInteger(timeoutMs)||timeoutMs<10||timeoutMs>10000||!Number.isInteger(maxMemoryPages)||maxMemoryPages<1||maxMemoryPages>256)throw new Error('Invalid probe limits');
  const worker=new Worker(new URL('./mock-worker.mjs',import.meta.url),{workerData:{wasm:Buffer.from(wasm),maxMemoryPages,initialState,probeKeys},execArgv:[]});
  let dead=false,busy=false,handler;
  worker.on('message',message=>handler?.(null,message));worker.on('error',error=>{dead=true;handler?.(error);});
  worker.on('exit',code=>{dead=true;if(busy)handler?.(new Error('Mock worker exited: '+code));});
  function exchange(message){return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{dead=true;worker.terminate();reject(new Error('Mock execution timed out; worker terminated and no state result committed'));},timeoutMs);
    handler=(error,result)=>{clearTimeout(timer);handler=undefined;busy=false;if(error)reject(error);else if(result?.error)reject(new Error(result.error));else resolve(result);};
    if(message)worker.postMessage(message);
  });}
  const ready=await exchange();
  const journal=probeKeys?null:process.env.XAHAU_TEST_CAPTURE;
  let before=initialState;
  return {identity:ready,
    async run(fixture={},reset){
      if(dead||busy)throw new Error('Mock runtime unavailable or busy');
      busy=true;
      const result=await exchange({fixture,...(probeKeys?{reset}: {})});
      if(journal&&!fixture.discoverPayments&&['accept','rollback'].includes(result.outcome))
        capture(journal,{sha256:ready.originalSha256,handlerName,fixture,initialState:before,digest:executionDigest(result)});
      before=result.state;
      return result;
    },
    async close(){dead=true;await worker.terminate();}
  };
}
