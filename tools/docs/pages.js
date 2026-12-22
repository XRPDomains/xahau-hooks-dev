import { evidence } from './evidence.js';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {marked} from 'marked';
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'../..');
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r','');
const local=p=>read(path.join(here,p)),source=p=>read(path.join(root,p));
export function renderDocs(){
  const decisions=source('README.md').match(/<!-- agent-results-start -->([\s\S]*?)<!-- agent-results-end -->/)?.[1];
  if(!decisions)throw Error('Missing recorded agent results in README.md');
  const report=JSON.parse(local('evidence.json'));
  const repo=JSON.parse(local('package.json')).repository;
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const sections={
   'Get started':{'index':'Overview','agent':'Build with AI','developer':'Write your own Hook','first-test':'Your first local test','prompt-guide':'Prompt library'},
   'Build & review':{'environment-setup':'Environment setup','c-essentials':'C essentials','build-contracts':'Example contracts','multi-handler':'Multi-Hook builds','build-diagnostics':'Debug & repair'},
   'Test & deploy':{'test-project':'Testing pipeline','multi-hook-testing':'Shared state','payment-network':'Payment networks','async-testing':'Async transactions','test-coverage':'Test coverage','isolated-ledger':'Isolated ledger','deployment':'Deployment'},
   'Resources':{'evidence':'Release evidence','library':'All guides','developer-guide':'Tool reference'}
  };
  const titles=Object.assign({},...Object.values(sections));
  const pages=new Map(),paths=new Map();
  function add(id,title,md,file='references/_page.md'){
    if(pages.has(id))throw Error(id);
    pages.set(id,{id,title,md,file});
    if(!file.endsWith('_page.md'))paths.set(file,id);
  }
  for(const id of ['index','agent','developer','first-test'])add(id,titles[id],id==='index'?local('home.html').replace('<!-- agent-results -->',marked.parse(decisions)):local(id+'.txt'));
  const files=source('package-files.txt').trim().split('\n').filter(p=>p.endsWith('.md'));
  for(const file of files){
    const id=file.startsWith('references/')?path.basename(file,'.md'):file.replace('.md','').replaceAll('/','-').toLowerCase();
    const md=source(file).replace(/^---\n[\s\S]*?\n---\n/,'');
    const title=titles[id]||md.match(/^# (.+)$/m)?.[1]||id;
    add(id,title,md,file);
  }
  add('evidence',titles.evidence,'# Release evidence\n\n<section data-evidence="full"></section>\n\n'+decisions+'\n\n[How to reproduce these checks](continuous-integration.md#compare-agent-responses)');
  const library=['# All guides','Browse the full toolkit documentation. Use search to find a command, an error message or a task.'];
  const groups={'Starting points':/^(index|first-test|agent|developer|prompt-guide|quickstart|readme|windows-first-hook|environment-setup|first-run-errors|benefits)/,
   'Writing and building':/^(build|architecture|agent-|toolchain|multi-handler|c-essentials|compatibility|developer-guide|hookon|runtime|state)/,
   'Tests and evidence':/test|coverage|invariant|network|sequence|prerequisite|framework|chain|evidence|verification|release|continuous/,
   'Examples and deployment':/./};
  const remaining=new Set(pages.keys());
  for(const [label,pattern] of Object.entries(groups)){
    library.push('## '+label);
    const list=[];
    for(const id of remaining)if(pattern.test(id)){
      list.push('- ['+pages.get(id).title+']('+id+'.html)');remaining.delete(id);
    }
    library.push(list.join('\n'));
  }
  add('library',titles.library,library.join('\n\n'));
  const index=[],rendered=new Map();
  for(const {id,title,md,file} of pages.values()){
    const group=Object.keys(sections).find(k=>sections[k][id])||'Library';
    const rootPage=id==='index';
    const jump=[],seen=new Set();
    let html=rootPage?md:marked.parse(md.replaceAll('REPO_URL',repo)
      .replace(/<!-- repo-install-start -->[\s\S]*?<!-- repo-install-end -->/g,'[Choose a version in the repository]('+repo+')')
      .replaceAll('('+repo+'/releases)','('+repo+')'));
    html=html.replace(/href="([^"]+)"/g,(full,url)=>{
      if(url.startsWith(repo+'/releases/'))return 'href="'+repo+'"';
      if(/^(https?:|mailto:|#)|\.html(?:#|$)/.test(url)||url==='evidence.json')return full;
      const [ref,hash]=url.split('#');
      const target=path.posix.normalize(path.posix.join(path.posix.dirname(file),ref));
      const link=paths.has(target)?paths.get(target)+'.html':repo+'/blob/HEAD/'+target;
      return 'href="'+link+(hash?'#'+hash:'')+'"';
    }).replace(/<h([1-4])>(.*?)<\/h\1>/g,(_,n,label)=>{
      const clean=label.replace(/<[^>]+>/g,'');
      let key=clean.toLowerCase().replace(/&amp;/g,'').replace(/[^\w -]/g,'').replaceAll(' ','-');
      const base=key;let count=1;while(seen.has(key))key=base+'-'+count++;
      seen.add(key);if(n==='2')jump.push('<a href="#'+key+'">'+clean+'</a>');
      return '<h'+n+' id="'+key+'">'+label+'</h'+n+'>';
    }).replaceAll('<table>','<div class="scroll"><table>').replaceAll('</table>','</table></div>');
    html=html.replace(/<section data-evidence="(summary|full)"><\/section>/g,(_,mode)=>
      '<section data-evidence="'+mode+'">'+evidence(report,repo,mode==='summary')+'</section>');
    const nav=Object.entries(sections).map(([key,items])=>'<h4>'+key+'</h4>'+Object.entries(items).map(([dest,label])=>'<a '+(id===dest?'aria-current="page" ':'')+'href="'+dest+'.html">'+label+'</a>').join('')).join('');
    const plain=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    index.push({id,title,group,text:plain});
    const heading=rootPage?'':'<div class="crumb"><a href="index.html">Docs</a> / '+group+'</div>';
    const toc=jump.length>1?'<details class="toc"><summary>On this page</summary>'+jump.join('')+'</details>':'';
    const vars={title:escape(title),nav,repo,heading,toc,html,mode:rootPage?'home':'guide'};
    rendered.set(id+'.html',local('layout.html').replace(/\{\{(\w+)\}\}/g,(_,name)=>vars[name]));
  }
  const assets=['site.css','app.js','logo.png','layers.svg','evidence.json'];
  for(const [name,page] of rendered){
    for(const [,url] of page.matchAll(/(?:href|src)="([^"]+)"/g)){
      if(/^(?:https?:|mailto:)/.test(url))continue;
      const [file,anchor]=url.split('#');
      if(assets.includes(file))continue;
      const target=rendered.get(file||name);
      if(!target||(anchor&&!target.includes('id="'+anchor+'"')))throw Error(name+' has a broken link to '+url);
    }
  }
  return {rendered,index,inputs:['package-files.txt',...files].map(file=>path.join(root,file))};
}
