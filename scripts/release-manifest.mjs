import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export function verifyRelease(root){
  const read=file=>fs.readFileSync(path.join(root,file));
  const files=read('package-files.txt').toString().trim().split(/\r?\n/);
  const known=new Set();
  for(const file of files){
    assert.ok(/^[a-zA-Z0-9_.\/-]+$/.test(file)&&file.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Invalid path '+file);
    assert.ok(!known.has(file.toLowerCase()),'Duplicate path '+file);
    known.add(file.toLowerCase());
    assert.doesNotMatch(file,/(^|\/)(\.git|node_modules|build|dist|coverage|__pycache__|\.env(?:\..*)?|xahaud|guard_checker)(\/|$)|\.(seed|pem|log|zip|wallet\.json)$/i);
  }
  const actual=[];
  function walk(dir){
    for(const entry of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
      const file=dir+entry.name;
      if(entry.isDirectory())walk(file+'/');
      else{
        assert.ok(entry.isFile(),'Expected regular file '+file);
        actual.push(file);
      }
    }
  }
  walk('');
  assert.deepEqual(actual.sort(),[...files].sort(),'Archive contents must match package-files.txt exactly');
  const front=read('SKILL.md').toString().split(/^---\r?$/m)[1]??'';
  assert.match(front,/^name: xahau-hooks-dev\r?$/m);
  const version=front.match(/^  version: "(\d+\.\d+\.\d+(?:-rc\.\d+)?)"\r?$/m)?.[1];
  assert.ok(version&&read('README.md').toString().includes('**'+version+'**'),'Version mismatch between SKILL.md and README.md');
  const hash=createHash('sha256');
  for(const file of actual)hash.update(file+'\0'+createHash('sha256').update(read(file)).digest('hex')+'\n');
  return {version,files:actual.length,contentSha256:hash.digest('hex')};
}
