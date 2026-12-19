import assert from 'node:assert/strict';
import {hex} from './lib.mjs';
import {typeIds} from './hookon-lib.mjs';

// Lexical hints only. Never evaluate source, macros, or project scripts.
function clean(text){
  return text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    x=>x.startsWith('/')?x.replace(/[^\n]/g,' '):x);
}
function argumentsAt(text,start){
  let depth=0,begin=start;
  const args=[];
  for(let i=start;i<text.length;i++){
    const c=text[i];
    if(c==='"'||c==="'"){
      for(i++;i<text.length&&text[i]!==c;i++)if(text[i]==='\\')i++;
    }else if(c==='(')depth++;
    else if(c===')'&&!depth){args.push(text.slice(begin,i).trim());return args;}
    else if(c===')')depth--;
    else if(c===','&&!depth){args.push(text.slice(begin,i).trim());begin=i+1;}
  }
  return [];
}
export function inspectC(text,file){
  const source=clean(text);
  const masked=source.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,x=>' '.repeat(x.length));
  const constants=new Map(),sizes=new Map(),strings=new Map();
  for(const m of source.matchAll(/^\s*#\s*define\s+(\w+)\s+\(?(\d+)[uU]?\)?\s*$/gm))constants.set(m[1],Number(m[2]));
  for(const m of source.matchAll(/\b(\w+)\s*\[\s*(\w*)\s*\]\s*=\s*"([a-zA-Z0-9_.:-]+)"/g))strings.set(m[1],m[3]);
  for(const m of source.matchAll(/\b(\w+)\s*\[\s*(\d*)\s*\]\s*=\s*\{((?:\s*'[a-zA-Z0-9_.:-]'\s*,?){1,32})\s*\}/g)){
    const key=m[3].replace(/[\s',]/g,'');
    if(!m[2]||Number(m[2])===key.length)strings.set(m[1],key);
  }
  function number(s){
    const n=/^\d+[uU]?$/.test(s)?parseInt(s,10):constants.get(s);
    return Number.isSafeInteger(n)?n:undefined;
  }
  for(const m of masked.matchAll(/\b(?:uint8_t|char)\s+([^;{}]+)/g))
    for(const a of m[1].matchAll(/(\w+)\s*\[\s*(\w+)\s*\]/g))sizes.set(a[1],number(a[2]));
  const parameters=[],unresolved=[],returns=[],limits=[];
  for(const m of masked.matchAll(/\b(otxn_param|accept|rollback)\s*\(/g)){
    const args=argumentsAt(source,m.index+m[0].length).flatMap(arg=>{
      const id=arg.match(/^SBUF\s*\(\s*(\w+)\s*\)$/)?.[1];
      return id?[id,'sizeof('+id+')']:[arg];
    });
    const line=source.slice(0,m.index).split('\n').length;
    if(m[1]!=='otxn_param'){
      if(args.length)returns.push({line,kind:m[1],expression:args.at(-1).slice(0,60)});
      continue;
    }
    const raw=(args[2]??'').replace(/^\s*\(\s*uint32_t\s*\)\s*/,'');
    const name=raw.match(/^"([a-zA-Z0-9_.:-]+)"$/)?.[1]??strings.get(raw);
    const size=(args[1]??'').match(/^sizeof\s*\(\s*(\w+)\s*\)$/);
    const capacity=size?sizes.get(size[1]):number(args[1]??'');
    if(!name||name.length>32||args.length!==4){unresolved.push(line);continue;}
    const buffer=args[0].replace(/^\s*\(\s*uint32_t\s*\)\s*/,'');
    const tail=masked.slice(m.index+m[0].length).split(';',1)[0];
    const match=/^\w+$/.test(buffer)&&capacity===1?
      tail.match(new RegExp('\\b'+buffer+'\\s*\\[0\\]\\s*!=\\s*(\\d+)\\b')):null;
    const hint=match&&Number(match[1])<256?Number(match[1]).toString(16).padStart(2,'0'):undefined;
    parameters.push({name,line,capacity:capacity>=1&&capacity<=256?capacity:null,hint});
  }
  for(const m of masked.matchAll(/\b\w+\s*\[\s*\d+\s*\]\s*>\s*(\d+)\b/g)){
    const n=Number(m[1]);
    if(n>0&&n<255)limits.push(n);
  }
  // Common project helpers carry literal names in their third argument.
  for(const m of masked.matchAll(/\bparse_(lower|str|uint|bool|hex20)_field(?:_strict)?\s*\(/g)){
    const args=argumentsAt(source,m.index+m[0].length);
    const name=args[2]?.match(/^"([a-zA-Z0-9_.:-]+)"$/)?.[1];
    if(!name)continue;
    const capacity=({uint:4,bool:1,hex20:40})[m[1]]??number(args[5]??'');
    parameters.push({name,capacity:capacity>0&&capacity<=256?capacity:null,
      line:source.slice(0,m.index).split('\n').length,helper:m[1]});
  }
  const triggers=new Set([...masked.matchAll(/\btt([A-Z][A-Z0-9_]*)\b/g)].map(m=>m[1]));
  const types=new Set([...masked.matchAll(/\b(\w+)\s*=\s*otxn_type\s*\(\s*\)/g)].map(m=>m[1]));
  for(const m of masked.matchAll(/\b(otxn_type\s*\(\s*\)|\w+)\s*(?:==|!=)\s*(99|0)[uU]?\b/g)){
    if(types.has(m[1])||m[1].includes('('))triggers.add(m[2]==='99'?'INVOKE':'PAYMENT');
  }
  const operations=[];
  for(const m of masked.matchAll(/\b(?:operation|op(?:\s*\[0\])?)\s*(?:==|!=)\s*(\d+)\b/g))operations.push(Number(m[1]));
  if(/\bswitch\s*\(\s*(?:operation|op)\s*\)/.test(masked))
    for(const m of masked.matchAll(/\bcase\s+(\d+)\s*:/g))operations.push(Number(m[1]));
  return {file,parameters,unresolved,returns,limits:[...new Set(limits)],operations:[...new Set(operations.filter(n=>n<=255))],
    triggers:[...triggers],
    reads:/\bstate\s*\(/.test(masked),writes:/\bstate_set\s*\(/.test(masked),
    emits:/\bemit\s*\(/.test(masked),callback:/\bcbak\s*\(/.test(masked)};
}

export function parseSeeds(s){
  const data=new Map();
  if(s===undefined)return data;
  for(const pair of s.split(',')){
    const m=pair.match(/^([a-zA-Z0-9_.:-]{1,32})=([a-fA-F0-9]+)$/);
    assert.ok(m&&!data.has(m[1]),'Expected unique name=hex seeds');
    assert.ok(hex(m[2]).length<=256,'Seed exceeds 256 bytes');
    data.set(m[1],m[2].toLowerCase());
  }
  assert.ok(data.size<=16,'At most 16 seed parameters');
  return data;
}
export function propose(hooks,sources,seeds,maxCases,sequence=false,peer){
  const params=new Map(seeds),limits=new Set(),sizes=new Map(),warnings=[];
  const values=new Map(),selectors=new Map();
  const entries=sources.filter(s=>s.file.startsWith('handlers/'));
  const example=({name,capacity,hint,helper})=>{
    if(seeds.has(name))return seeds.get(name);
    if(hint)return hint;
    if(peer&&capacity===20&&!helper)return peer;
    if(helper==='uint')return '00000001';
    if(helper==='hex20')return '61'.repeat(40);
    if(helper==='lower'||helper==='str'||name==='name')
      return Buffer.from('sample'.slice(0,capacity??1)).toString('hex');
    if(name==='addr'&&capacity===20)return 'ab'.repeat(20);
    return '00'.repeat((capacity??1)-1)+'01';
  };
  for(const file of sources){
    for(const v of file.limits)limits.add(v);
    for(const p of file.parameters){
      if(p.hint)selectors.set(p.name,example(p));
      if(!p.capacity)continue;
      if(!sizes.has(p.name))sizes.set(p.name,p.capacity);
      if(!values.has(p.name)||p.hint||p.helper)values.set(p.name,example(p));
    }
  }
  const large=new Set([...values.keys(),...seeds.keys()]).size>16;
  if(large)warnings.push('More than 16 parameters detected. Per-handler samples use subsets.');
  function fill(map,key,value){
    if(map.size<16&&!map.has(key))map.set(key,value);
  }
  for(const [k,v] of selectors)fill(params,k,v);
  for(const [k,v] of values)if(!large||k==='op')fill(params,k,v);
  const cases=[],seen=new Set();
  function add(name,type,route,values){
    const c={type,route,params:Object.fromEntries(values),...(type==='Payment'?{amount:'1000'}:{})};
    const key=JSON.stringify(c);
    if(!seen.has(key)){seen.add(key);cases.push({name,...c});}
  }
  const active=id=>hooks.some(h=>typeIds(h.types.join(',')).some(t=>t.id===id));
  if(sequence){
    // Prefer narrow operation inputs. Unrelated optional fields may select another branch.
    for(const file of entries){
      const handler=file.file.slice(9,-2);
      const ids=typeIds(hooks.find(h=>h.name===handler).types.join(',')).map(t=>t.id);
      const hints=file.parameters.filter(p=>p.hint&&!seeds.has(p.name));
      if(hints.length){
        const local=new Map(params);
        for(const p of hints)if(local.size<16||local.has(p.name))local.set(p.name,p.hint);
        if(ids.includes(99)){
          add(handler+' selector','Invoke','self',local);
          add(handler+' selector incoming','Invoke','incoming',local);
        }
        if(ids.includes(0))add(handler+' selector payment','Payment','incoming',local);
      }
      for(const op of file.operations){
        const local=new Map(seeds);
        if(!seeds.has('op'))fill(local,'op',op.toString(16).padStart(2,'0'));
        for(const [k,v] of selectors)fill(local,k,v);
        for(const p of file.parameters)if(p.capacity&&p.helper)fill(local,p.name,example(p));
        for(const p of file.parameters)if(p.capacity&&!p.helper&&p.name!=='op'&&!file.parameters.some(q=>q.helper))fill(local,p.name,example(p));
        const label=handler+' operation '+op;
        if(ids.includes(99)){
          add(label,'Invoke','self',local);
          add(label+' incoming','Invoke','incoming',local);
        }
        if(ids.includes(0))add(label+' payment','Payment','incoming',local);
      }
    }
  }
  if(active(99)){
    add('self seed','Invoke','self',params);
    add('without parameters','Invoke','self',[]);
    add('incoming','Invoke','incoming',params);
    add('outgoing','Invoke','outgoing',params);
  }
  if(active(0))add('incoming payment','Payment','incoming',[]);
  if(active(99)||active(0)){
    const paymentOnly=!active(99);
    if(paymentOnly)add('payment seed','Payment','incoming',params);
    for(const file of entries){
      const local=new Map(large?seeds:params);
      for(const [k,v] of selectors)fill(local,k,v);
      if(large){
        if(values.has('op'))fill(local,'op',values.get('op'));
        for(const p of file.parameters)if(p.capacity)fill(local,p.name,example(p));
      }
      const handler=file.file.slice(9,-2);
      const selected=hooks.find(h=>h.name===handler);
      if(!selected)throw new Error('Source and manifest mismatch');
      const enabled=typeIds(selected.types.join(',')).map(t=>t.id);
      if(!enabled.includes(99)&&!enabled.includes(0))continue;
      const route=enabled.includes(99)?'Invoke':'Payment';
      const direction=route==='Invoke'?'self':'incoming';
      if(large)add(handler+' sample',route,direction,local);
      if(sizes.get('op')===1&&!seeds.has('op')&&local.has('op')){
        for(const id of file.operations)
          add(handler+' op '+id,route,direction,new Map(local).set('op',id.toString(16).padStart(2,'0')));
      }
    }
    const mutate=(name,values)=>add(name,paymentOnly?'Payment':'Invoke',paymentOnly?'incoming':'self',values);
    // Setup searches use valid-shape inputs. Boundary mutations belong to regression generation.
    if(!peer)for(const [name,value] of params){
      const omit=new Map(params);omit.delete(name);
      mutate('omit '+name,omit);
      const replace=(label,hex)=>mutate(name+' '+label,new Map(params).set(name,hex));
      const size=sizes.get(name)??value.length/2;
      if(size>1)replace('short','01'.repeat(size-1));
      if(size<256)replace('long','01'.repeat(size+1));
      replace('zero','00'.repeat(value.length/2));
      replace('changed',value.slice(0,-2)+(value.endsWith('02')?'03':'02'));
      for(const limit of [...limits].slice(0,3)){
        for(const n of [limit,limit+1])replace('last byte '+n,value.slice(0,-2)+n.toString(16).padStart(2,'0'));
      }
    }
  }
  if(cases.length>maxCases)warnings.push('Trimmed '+cases.length+' candidates to '+maxCases);
  return {cases:cases.slice(0,maxCases),warnings};
}
