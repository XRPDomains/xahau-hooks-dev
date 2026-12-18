import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
export const hashFile=file=>digest(fs.readFileSync(file));
export function handlerNames(names){
  if(!Array.isArray(names)||!names.length||names.some(n=>typeof n!=='string'||!/^[a-zA-Z0-9_-]+$/.test(n))||
     new Set(names.map(n=>n.toLowerCase())).size!==names.length)
    throw new Error('Expected unique handler names without paths or extensions');
  return names;
}

// The staged compiler has a flat /src. Follow all literal includes, even conditional ones.
export function handlerInputs(base,name,sdk){
  const files=new Map(),inputs={};
  const visit=(relative,as)=>{
    if(files.has(as))return;
    const file=fs.realpathSync(path.join(base,relative));
    if(file!==path.join(base,relative)||!fs.statSync(file).isFile())throw new Error('Expected a regular project file: '+relative);
    const data=fs.readFileSync(file);
    files.set(as,data);
    inputs[relative]=digest(data);
    const code=data.toString('utf8').replace(/\\\r?\n/g,'').replace(/\/\*[\s\S]*?\*\//g,' ');
    for(const match of code.matchAll(/^\s*#\s*include\b([^\n]*)/gm)){
      const target=match[1].trim().match(/^(?:"([\w.-]+\.h)"|<([\w.-]+\.h)>)/);
      if(!target)throw new Error('Use the project builder for computed or nested includes: '+match[0].trim());
      const header=target[1]??target[2];
      if(fs.existsSync(path.join(base,'handlers',header)))throw new Error('Move private headers to a reviewed build layout: '+header);
      if(fs.existsSync(path.join(base,header))){
        if(sdk.has(header))throw new Error('Project header shadows SDK: '+header);
        visit(header,header);
      }else if(target[1]&&!sdk.has(header))throw new Error('Missing shared header: '+header);
    }
  };
  visit('handlers/'+name+'.c','handler.c');
  return {files,inputs};
}
