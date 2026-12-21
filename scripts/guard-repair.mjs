/** Recognize a bounded state prefix + fixed appends serialized as a final Remit URI.
 * Match roles, sizes and data flow. No project identifiers or source paths are assumed.
 */
export function guardProposal(text,diagnostics){
  if(diagnostics.length!==1)return;
  const [d]=diagnostics;
  if(d.stage!=='guard'||!(d.code==='unsupported-import'&&/\bmemcpy\b/.test(d.message)||
    d.code==='instruction-budget'&&d.observed>d.limit))return;
  if(/\brepairVL\b|^\s*#\s*(?:if|ifdef|ifndef|else|elif|undef|line)\b/m.test(text))return;
  const lines=text.split('\n'),edits=[];
  const code=lines.map(s=>s.replace(/\/\/.*$/,'').trim());
  const unique=re=>{
    const matches=[];
    code.forEach((s,i)=>{const m=s.match(re);if(m)matches.push({i,m});});
    return matches.length===1?matches[0]:null;
  };
  const replace=(i,value)=>{
    const before=lines[i],indent=before.match(/^\s*/)[0];
    const after=value.map(s=>indent+s+(before.endsWith('\r')?'\r':'')).join('\n');
    edits.push({rule:'bounded-vl-output',line:i+1,before,after});
    lines[i]=after;
  };
  const compact=s=>s?.replace(/\s/g,'');
  // Fixed byte copies also occur in unrelated Hooks. Expand only a single simple
  // loop between local arrays, preserving order and preventing a synthesized memcpy.
  const fixed=unique(/^for\s*\(int (\w+)\s*=\s*0;\s*GUARD\((\d+)\),\s*\1\s*<\s*(\d+);\s*\+\+\1\)\s*\{$/);
  if(fixed){
    const {i,m}=fixed;
    const assignment=code[i+1]?.match(/^(\w+)\[(\w+)\]\s*=\s*(\w+)\[\2\];$/);
    const count=Number(m[3]);
    if(assignment&&assignment[2]===m[1]&&code[i+2]==='}'&&count>=2&&count<=64&&
      /^[1-9]\d*$/.test(m[3])&&Number(m[2])>=count&&assignment[1]!==assignment[3]){
      const [,to,,from]=assignment;
      const local=name=>unique(new RegExp('^uint8_t '+name+'\\[([1-9]\\d*)\\](?: = \\{[^}]*\\})?;$'));
      const arrays=[local(to),local(from)];
      if(arrays.every(a=>a&&a.i<i&&+a.m[1]>=count)&&
        !code.slice(Math.min(...arrays.map(a=>a.i))+1,i).some(s=>/[{}#]/.test(s))&&
        code.filter(s=>/^for\s*\(/.test(s)).length===1){
        replace(i,['{']);
        replace(i+1,Array.from({length:count},(_,j)=>
          '((volatile uint8_t *)'+to+')['+j+'] = '+from+'['+j+'];'));
        return {text:lines.join('\n'),legacy:false,edits:edits.map(e=>({...e,rule:'fixed-byte-copy'})),guardRepair:{
          trigger:d.code,rule:'fixed-byte-copy',bytes:count,
          review:'Compare the destination bytes and state writes before adopting this unrolled copy.'}};
      }
    }
  }
  const serializer=unique(/^(\w+)\((\w+),\s*(\w+),\s*(\w+)\);\s*\\$/);
  if(!serializer)return;
  const [,copy,out,arg,len]=serializer.m;
  const location=unique(new RegExp('^#define\\s+'+out+'\\s+\\((\\w+)\\s*\\+\\s*(\\d+)U?\\)$'));
  if(!location)return;
  const [,tx,offset]=location.m;
  const buffer=unique(new RegExp('^uint8_t\\s+'+tx+'\\[(\\d+)\\]\\s*=$'));
  const fee=unique(/^int64_t \w+ = etxn_fee_base\((\w+),\s*(\w+) \+ (\w+) \+ 1\);\s*\\$/);
  if(!buffer||!fee||fee.m[1]!==tx||fee.m[3]!==len||+offset+258>+buffer.m[1])return;
  const base=fee.m[2];
  if(!unique(new RegExp('^#define\\s+'+base+'\\s+'+(+offset+1)+'U?$')))return;
  // Only the final MintURIToken URI field (0x75), with its object end byte.
  const init=code.slice(buffer.i,location.i).join(' ').replace(/\/\*.*?\*\//g,'');
  const bytes=init.split('{')[1]?.split('}')[0].match(/\b(?:0x[\da-f]+|\d+)U?\b/gi)?.map(n=>Number(n.replace(/U$/i,'')));
  if(bytes?.length!==+offset+1||bytes.slice(-4).join()!=='224,92,117,225')return;
  const macro=unique(/^#define (\w+)\((\w+),\s*(\w+),\s*(\w+),\s*(\w+)\) do \{\s*\\$/);
  if(!macro||macro.m[4]!==arg||macro.m[5]!==len||!(macro.i<serializer.i&&serializer.i<fee.i))return;
  const writer=unique(new RegExp('^#define '+copy+'\\((\\w+),\\s*(\\w+),\\s*(\\w+)\\)\\\\$'));
  if(!writer)return;
  const [,dst,src,n]=writer.m;
  const body=compact(code.slice(writer.i+1,writer.i+8).join('').replaceAll('\\',''));
  const expected='{unsignedchar*buf=(unsignedchar*)'+dst+';buf[0]='+n+';for(inti=0;GUARD(N),i<'+n+';++i)buf[1+i]='+src+'[i];buf[1+'+n+']=0xE1U;}';
  if(body.replace(/GUARD\([1-9]\d*\)/,'GUARD(N)')!==expected||code.filter(s=>s.includes(copy+'(')).length!==2)return;

  const state=unique(/^int64_t (\w+) = state\(SBUF\((\w+)\), SBUF\((\w+)\)\);$/);
  if(!state)return;
  const [,size,prefix,key]=state.m;
  if(code[state.i-1]!=='uint8_t '+prefix+'[256];'||!code.slice(state.i+1).filter(Boolean)[0]?.startsWith('if ('+size+' <= 0)'))return;
  const config=unique(new RegExp('^int64_t '+size+' = otxn_param\\(SBUF\\('+prefix+'\\), SBUF\\('+key+'\\)\\);$'));
  if(!config||config.i>=state.i||code[config.i-1]!=='uint8_t '+prefix+'[256];')return;
  const copies=[];
  for(let i=state.i+1;i<code.length;i++){
    const append=code[i].match(/^(\w+)\[(\w+)\+\+\] = (\w+)\[(\w+)\];$/);
    if(!append)continue;
    const [,field,pos,input,index]=append;
    const loop=code[i-1].match(/^for \(int (\w+) = 0; (?:GUARD\((\d+)\), )?(\w+) < (\w+); \+\+(\w+)\) \{$/);
    if(!loop||[loop[1],loop[3],loop[5]].some(x=>x!==index)||code[i+1]!=='}')return;
    copies.push({i,field,pos,input,count:loop[4]});
  }
  if(copies.length<2)return;
  const [head,...tail]=copies;
  const {field,pos}=head;
  if(head.input!==prefix||head.count!==size||copies.some(c=>c.field!==field||c.pos!==pos))return;
  const declaration=unique(new RegExp('^uint8_t '+field+'\\[(\\d+)\\];$'));
  if(!declaration||+declaration.m[1]<256||code[declaration.i+1]!=='int '+pos+' = 0;'||
    code.slice(declaration.i+2,head.i-1).some(Boolean))return;
  let extra=0;
  for(const {input,count,i} of tail){
    if(!/^[1-9]\d?$/.test(count))return;
    const array=unique(new RegExp('^uint8_t '+input+'\\[(\\d+)\\](?: = \\{.*\\})?;$'));
    if(!array||array.i<=head.i||array.i>=i||+array.m[1]<+count)return;
    extra+=+count;
  }
  if(extra>64)return;
  // Reject extra cursor updates, data-dependent appends or other side effects.
  const region=code.slice(head.i+2,tail.at(-1).i+2);
  if(region.some(s=>s&&!/^(?:uint8_t \w+\[\d+\](?: = \{[^}]*\})?;|\w+\[\d+\] = [\w\s'()+*/%]+;|for \(int .*\) \{|\w+\[\w+\+\+\] = \w+\[\w+\];|\})$/.test(s)))return;
  if(region.filter(s=>s.startsWith('for ')).length!==tail.length)return;
  const final=unique(new RegExp('^uint64_t (\\w+) = '+pos+';$'));
  if(!final||final.i<=tail.at(-1).i)return;
  const length=final.m[1];
  const call=unique(new RegExp('^'+macro.m[1]+'\\(\\w+, \\w+, '+field+', '+length+'\\);$'));
  const emit=unique(/^int64_t \w+ = emit\(SBUF\(\w+\), (\w+), (\w+) \+ (\w+) \+ 1\);$/);
  if(!call||!emit||emit.m[1]!==tx||emit.m[2]!==base||emit.m[3]!==length||!(final.i<call.i&&call.i<emit.i))return;
  const uses=(name,start)=>code.flatMap((s,i)=>i>=start&&new RegExp('\\b'+name+'\\b').test(s)?[i]:[]);
  const trace=unique(new RegExp('^TRACEHEX\\('+field+'\\);$'));
  const appendLines=copies.map(c=>c.i);
  if(uses(field,state.i).join()!==[declaration.i,...appendLines,...(trace?[trace.i]:[]),call.i].join()||
     uses(pos,state.i).join()!==[declaration.i+1,...appendLines,final.i].join()||
     uses(prefix,state.i).join()!==[state.i,head.i].join()||uses(tx,state.i).join()!==String(emit.i)||
     uses(out,state.i).length||uses(size,state.i).length!==3)return;
  // Read once outside any emission loop. Long VL fields need a second byte before the data.
  const limit=256-extra;
  const check='if ('+size+' > '+limit+') rollback(SBUF("URI exceeds 256 bytes"), __LINE__);';
  replace(config.i,[code[config.i],check]);
  replace(state.i-1,['// Serialize the state prefix directly into the final field.']);
  replace(state.i,[
    'int64_t '+size+' = state('+out+' + 1, 256, SBUF('+key+'));',check,
    'uint32_t repairVL = '+size+' > '+(192-extra)+' ? 2U : 1U;',
    'if (repairVL == 2 && state('+out+' + 2, 256, SBUF('+key+')) != '+size+')',
    '    rollback(SBUF("Invalid state length"), __LINE__);']);
  replace(declaration.i,['uint8_t *'+field+' = '+out+' + repairVL;']);
  replace(declaration.i+1,['int '+pos+' = (int)'+size+';']);
  for(const c of copies){
    replace(c.i-1,[]);
    replace(c.i,c===head?[]:Array.from({length:+c.count},(_,j)=>field+'['+pos+'++] = '+c.input+'['+j+'];'));
    replace(c.i+1,[]);
  }
  if(trace)replace(trace.i,['trace(SBUF("serialized field"), '+field+', '+length+', 1);']);
  replace(serializer.i,[
    out+'[0] = repairVL == 1 ? '+len+' : 193U; \\',
    'if (repairVL == 2) '+out+'[1] = '+len+' - 193U; \\',
    out+'[repairVL + '+len+'] = 0xE1U; \\']);
  for(const i of [fee.i,emit.i])replace(i,[code[i].replace(' + 1);',' + repairVL);')]);
  return {text:lines.join('\n'),legacy:false,edits:edits.sort((a,b)=>a.line-b.line),
    guardRepair:{trigger:d.code,rule:'bounded-vl-output',suffixBytes:extra,maxPrefixBytes:limit,
      review:'Check prefix limits, VL boundaries, per-emission payloads and state transitions.'}};
}
