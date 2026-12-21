import './site.css';
import { evidence } from './evidence.js';
import docsIndex from 'virtual:docs-index';

const $=s=>document.querySelector(s);
const menu=$('#menu'),nav=$('nav');
menu.onclick=()=>menu.setAttribute('aria-expanded',nav.classList.toggle('open'));
document.addEventListener('click',e=>{
  if(!nav.contains(e.target)&&!menu.contains(e.target)){nav.classList.remove('open');menu.setAttribute('aria-expanded','false')}
});
const active=$('nav [aria-current]');
if(active&&active.offsetTop>nav.clientHeight)nav.scrollTop=active.offsetTop-180;
const box=$('dialog'),input=$('#query');
function search(){
  const query=input.value.toLowerCase().trim(),results=$('#results');
  results.replaceChildren();
  const matches=docsIndex.map(p=>{
    const title=p.title.toLowerCase(),text=p.text.toLowerCase();
    const score=query.split(/\s+/).reduce((sum,q)=>sum+(title.includes(q)?10:text.includes(q)?1:-1000),0);
    return {...p,score};
  }).filter(p=>p.score>0).sort((a,b)=>b.score-a.score);
  for(const p of matches.slice(0,12)){
    const a=document.createElement('a'),small=document.createElement('small');
    a.href=p.id+'.html';a.textContent=p.title;small.textContent=p.group;a.append(small);results.append(a);
  }
  if(!matches.length)results.textContent='No matches. Try “repair”, “state” or “ledger”.';
}
$('#search').onclick=()=>{box.showModal();input.value='';search();input.focus()};
input.oninput=search;
input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#results a')?.click()}};
document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#search').click()}
  if(e.key==='Escape'&&nav.classList.contains('open'))menu.click();
});
for(const pre of document.querySelectorAll('pre')){
  const button=document.createElement('button'),text=pre.textContent.trimEnd();
  button.textContent='Copy';button.className='copy';pre.before(button);
  button.onclick=async()=>{
    try{await navigator.clipboard.writeText(text);button.textContent='Copied'}
    catch{
      const range=document.createRange();range.selectNodeContents(pre);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      button.textContent=document.execCommand('copy')?'Copied':'Select & copy';
    }
    setTimeout(()=>button.textContent='Copy',2000);
  };
}
if($('#reset')){
 let saved=3;
 function update(n){
   const before=saved,ok=n<=9;
   if(ok)saved=n;
   $('#write').textContent='Proposes '+n;
   $('#check').textContent=ok?n+' is allowed':n+' exceeds 9';
   $('#value').textContent=saved+(saved===before?' · unchanged':' · updated');
   $('#outcome').textContent=ok?'Accepted. The account now holds '+saved+'.':'Rejected as expected. The first write is undone, so the account still holds '+saved+'.';
 }
 for(const b of document.querySelectorAll('[data-number]'))b.onclick=()=>update(Number(b.dataset.number));
 $('#reset').onclick=()=>{saved=3;update(10)};
}

// Keep the bundled snapshot available for file URLs and disconnected clients.
const panel=$('[data-evidence]');
if(panel && ['http:','https:'].includes(location.protocol)){
  fetch('./evidence.json',{cache:'no-cache'}).then(response=>{
    if(!response.ok)throw Error('Missing report');
    return response.json();
  }).then(report=>{
    panel.innerHTML=evidence(report,$('header .download').href,panel.dataset.evidence==='summary');
  }).catch(()=>{
    panel.insertAdjacentHTML('afterbegin','<p class="small">Showing the bundled test snapshot. The hosted report is unavailable.</p>');
  });
}
