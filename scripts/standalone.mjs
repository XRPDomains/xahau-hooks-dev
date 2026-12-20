import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {createInterface} from 'node:readline';
import {hashFile} from './handler-inputs.mjs';
import {wslPath} from './wsl-path.mjs';

export const pin={
  version:'2026.12.7-release+4453',
  bytes:183772368,
  sha256:'7a595793b3db47ca2406f69192085f7dd663e03f2781d5b9e3950c93432f3f1c'
};
const root=fileURLToPath(new URL('../',import.meta.url));
export async function nodeBinary(file,offline){
  const dest=file?path.resolve(file):path.join(root,'build/standalone',pin.version,'xahaud');
  if(!fs.existsSync(dest)){
    if(file||offline)throw new Error('Missing pinned Linux xahaud. Supply --xahaud FILE or allow setup.');
    const version=encodeURIComponent(pin.version);
    const url='https://github.com/Xahau/xahaud/releases/download/'+version+'/'+version;
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    const tmp=dest+'.'+randomUUID();
    try{
      process.stderr.write('[ledger] downloading pinned Linux xahaud ('+Math.round(pin.bytes/1e6)+' MB)\n');
      const response=await fetch(url,{signal:AbortSignal.timeout(300000)});
      if(!response.ok)throw new Error('Node download failed '+response.status);
      await pipeline(response.body,fs.createWriteStream(tmp,{flags:'wx'}));
      if(hashFile(tmp)!==pin.sha256)throw new Error('Downloaded node digest mismatch');
      fs.renameSync(tmp,dest);
    }finally{fs.rmSync(tmp,{force:true});}
  }
  if(hashFile(dest)!==pin.sha256)throw new Error('Refusing unverified xahaud binary');
  return dest;
}

function checkPort(port){
  return new Promise((resolve,reject)=>{
    const server=net.createServer();
    server.once('error',()=>reject(new Error('Local port '+port+' unavailable. No existing node will be used.')));
    server.listen({host:'127.0.0.1',port,exclusive:true},()=>server.close(resolve));
  });
}

// WSL can announce its listeners before loopback forwarding is ready on Windows.
async function waitForForwarding(){
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
    const connected=await new Promise(resolve=>{
      const socket=net.createConnection({host:'127.0.0.1',port:18275});
      function finish(ok){socket.destroy();resolve(ok);}
      socket.setTimeout(1000,()=>finish(false));
      socket.once('error',()=>finish(false));
      socket.once('connect',()=>finish(true));
    });
    if(connected)return;
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error('WSL loopback port 18275 did not become reachable from Windows');
}

export async function withStandalone(binary,wsl,status,work,afterShutdown=false,{remit=false}={}){
  // WSL can keep forwarding briefly after a previous disposable node has exited.
  const deadline=Date.now()+10000;
  for(const port of [18274,18275]){
    while(true){
      try{await checkPort(port);break;}
      catch(error){
        if(!afterShutdown||Date.now()>=deadline)throw error;
        await new Promise(resolve=>setTimeout(resolve,250));
      }
    }
  }
  const linux=process.platform==='linux',windows=process.platform==='win32';
  if(!linux&&!windows)throw new Error('Standalone needs Linux x86_64 or Windows with WSL');
  const file=path.join(root,'scripts/standalone.py');
  const argv=windows?['-d',wsl,'--','python3','-u',wslPath(file),wslPath(binary)]:['-u',file,binary];
  const proc=spawn(windows?'wsl.exe':'python3',[...argv,pin.sha256,...(remit?['--remit']:[])],{windowsHide:true,stdio:'pipe'});
  let ready,aborted,stderr='',stopped=false;
  const start=new Promise((ok,no)=>{ready=ok;aborted=no;});
  proc.stderr.on('data',data=>{stderr=(stderr+data).slice(-1400);});
  proc.stdin.on('error',()=>{});
  const closed=new Promise(resolve=>{
    proc.once('error',e=>{aborted(e);resolve(-1);});
    proc.once('close',code=>{
      aborted(new Error('Standalone failed to start. '+stderr));
      resolve(code);
    });
  });
  createInterface({input:proc.stdout}).on('line',line=>{
    try{
      const info=JSON.parse(line);
      if(info.status==='READY'&&info.key&&info.version===pin.version)ready(info);
      else if(info.status==='STOPPED')stopped=true;
      else aborted(new Error('Unexpected standalone identity or version'));
    }catch{aborted(new Error('Unexpected supervisor output'));}
  });
  status.node='STARTING';
  const timeout=setTimeout(()=>aborted(new Error('Standalone startup timed out')),75000);
  try{
    const info=await start;
    clearTimeout(timeout);
    if(windows)await waitForForwarding();
    status.node='RUNNING';
    status.version=info.version;
    status.sha256=pin.sha256;
    return await work(info.key);
  }finally{
    clearTimeout(timeout);
    proc.stdin.end('stop\n');
    const code=await closed;
    status.node=stopped&&code===0?'STOPPED':'SUPERVISOR_FAILED';
    if(status.version&&status.node!=='STOPPED')throw new Error('Standalone shutdown unconfirmed. '+stderr);
  }
}
