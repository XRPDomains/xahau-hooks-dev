import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest} from './handler-inputs.mjs';

// Cache only compiler output, never policy, guard, execution or ledger evidence.
export function compilerCache(dir,slot,identity){
  const key=digest(JSON.stringify(identity));
  const file=path.join(dir,digest(slot)+'.json');
  let status='MISS';
  function read(){
    try{
      const stat=fs.lstatSync(file);
      status='INVALID';
      if(!stat.isFile()||stat.size>4194304)return;
      const record=JSON.parse(fs.readFileSync(file,'utf8'));
      if(record.checksum!==digest(JSON.stringify(record.payload)))return;
      const {id,metadata,bytes,sha256}=record.payload;
      if(id!==key){status='CHANGED';return;}
      const wasm=Buffer.from(bytes,'base64');
      if(!Array.isArray(metadata.logs)||digest(wasm)!==sha256||!WebAssembly.validate(wasm))return;
      status='HIT';
      return {...metadata,wasm};
    }catch(e){status=e.code==='ENOENT'?'MISS':'INVALID';}
  }
  function save({wasm,...metadata}){
    const temp=file+'.'+randomUUID();
    try{
      const payload={id:key,metadata,bytes:Buffer.from(wasm).toString('base64'),sha256:digest(wasm)};
      const record=JSON.stringify({payload,checksum:digest(JSON.stringify(payload))});
      if(Buffer.byteLength(record)>4194304){status='UNCACHED';return;}
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(temp,record,{flag:'wx'});
      fs.renameSync(temp,file);
    }catch{
      status='UNCACHED';
      try{fs.unlinkSync(temp);}catch{}
    }
  }
  return {read,save,get status(){return status;}};
}
