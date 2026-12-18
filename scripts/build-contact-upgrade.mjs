import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {args,required,jsonFile,writeJSON,main,print} from './lib.mjs';
import {createInterface} from './interface-codec.mjs';
import {contactCases} from './contact-cases.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
main(()=>{
  const a=args(process.argv.slice(2),['--out','--wsl'],['--setup','--help']);
  if(a['--help'])return print({usage:'node scripts/build-contact-upgrade.mjs --out NEW_DIR [--setup] [--wsl Ubuntu]',scope:'Build packaged teaching examples only. No node access.'});
  const dir=path.resolve(required(a['--out'],'--out'));
  const source=fs.readFileSync(path.join(root,'assets/examples/contact-book.c'),'utf8');
  const marker='record[21]={1}';
  if(source.split(marker).length!==2)throw new Error('Review the contact writer before generating the teaching variant');
  const schema=jsonFile(path.join(root,'assets/contact-book.interface.json'));
  fs.mkdirSync(dir);
  function build(name,options) {
    const run=spawnSync(process.execPath,[path.join(root,'scripts/build-hook.mjs'),...options,
      '--out',path.join(dir,name),...(a['--wsl']?['--wsl',a['--wsl']]:[])],{stdio:'inherit',shell:false});
    if(run.error||run.status!==0)throw new Error(name+' build failed. Stop before rehearsal.');
  }
  build('minimal',['--example','minimal',...(a['--setup']?['--setup']:[])]);
  for(const v of [1,2]){
    if(v===2){
      schema.version='2.0.0';
      schema.state.contact.fields[0].const=2;
      schema.state.contact.readVersions=[1,2];
    }
    createInterface(schema);
    const base=path.join(dir,'v'+v);
    fs.writeFileSync(base+'.c',source.replace(marker,'record[21]={'+v+'}'),{flag:'wx'});
    writeJSON(base+'.json',schema);
    writeJSON(base+'.cases.json',contactCases(schema));
    build('v'+v,['--source',base+'.c','--policy',path.join(root,'assets/contact-book-artifact-policy.json'),'--cases',base+'.cases.json']);
  }
  print({result:'BUILT',dir,nodeValidation:'NOT_RUN'});
});
