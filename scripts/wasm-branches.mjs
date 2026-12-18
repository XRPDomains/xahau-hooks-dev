import assert from 'node:assert/strict';

// Insert private counters in an in-memory probe. All original function and global indexes stay intact.
function leb(n){
  const a=[];
  do{a.push((n&127)|(n>=128?128:0));n>>>=7;}while(n);
  return Buffer.from(a);
}
function reader(bytes){
  let pos=0;
  function take(n){
    assert.ok(n>=0&&pos+n<=bytes.length,'Truncated WebAssembly section');
    const b=bytes.subarray(pos,pos+n);
    pos+=n;
    return b;
  }
  function num(limit=5){
    let n=0;
    for(let i=0;i<limit;i++){
      const b=take(1)[0];
      n+=(b&127)*128**i;
      if(b<128)return n;
    }
    throw new Error('Invalid LEB');
  }
  return {take,num,get pos(){return pos;},get more(){return pos<bytes.length;}};
}
function skip(op,r){
  if([2,3,4,12,13,16,18,32,33,34,35,36,37,38,63,64,65,208,210].includes(op))r.num();
  else if(op===14){const n=r.num();for(let i=0;i<=n;i++)r.num();}
  else if(op===17||op===19||(op>=40&&op<=62)){r.num();r.num();}
  else if(op===28)r.take(r.num());
  else if(op===66)r.num(10);
  else if(op===67)r.take(4);
  else if(op===68)r.take(8);
  else if(op===252){
    const sub=r.num();
    if([8,10,12,14].includes(sub)){r.num();r.num();}
    else if([9,11,13,15,16,17].includes(sub))r.num();
    else if(sub>7)throw new Error('Unsupported extended opcode');
  }else if(![0,1,5,11,15,26,27,209].includes(op)&&!(op>=69&&op<=196))
    throw new Error('Unsupported WebAssembly opcode '+op);
}

export function instrumentBranches(input){
  const bytes=Buffer.from(input),mod=new WebAssembly.Module(bytes);
  const imports=WebAssembly.Module.imports(mod);
  assert.ok(imports.every(i=>i.kind==='function'),'Only function imports supported');
  const stream=reader(bytes),header=stream.take(8),sections=[];
  while(stream.more)sections.push({id:stream.take(1)[0],body:stream.take(stream.num())});
  const section=id=>sections.find(s=>s.id===id);
  const exports=section(7),code=section(10);
  assert.ok(exports&&code,'Missing exports or code');
  if(!section(6))sections.splice(sections.indexOf(exports),0,{id:6,body:Buffer.from([0])});
  const globals=section(6),g=reader(globals.body),e=reader(exports.body);
  const temp=g.num(),exportCount=e.num(),sites=[],added=[];
  const c=reader(code.body),count=c.num(),bodies=[leb(count)];
  let tables=0;
  for(let i=0;i<count;i++){
    const body=c.take(c.num()),r=reader(body),parts=[];
    const groups=r.num();
    for(let j=0;j<groups;j++){r.num();r.take(1);}
    let start=0;
    while(r.more){
      const offset=r.pos,op=r.take(1)[0];
      if(op===14)tables++;
      if(op===4||op===13){
        assert.ok(sites.length<4096,'Excessive branch sites');
        const key='__xh_edge_'+sites.length,index=temp+1+sites.length;
        sites.push({function:imports.length+i,offset,op:op===4?'if':'br_if',key});
        added.push(leb(key.length),Buffer.from(key),Buffer.from([3]),leb(index));
        // Save the i32 predicate, OR in bit 1 for true or bit 2 for false, then restore it.
        const counter=[36,...leb(temp),35,...leb(index),65,1,35,...leb(temp),69,116,114,36,...leb(index),35,...leb(temp)];
        parts.push(body.subarray(start,offset),Buffer.from(counter));
        start=offset;
      }
      skip(op,r);
    }
    const changed=Buffer.concat([...parts,body.subarray(start)]);
    bodies.push(leb(changed.length),changed);
  }
  assert.ok(!c.more);
  code.body=Buffer.concat(bodies);
  const zero=Buffer.from([127,1,65,0,11]);
  globals.body=Buffer.concat([leb(temp+1+sites.length),globals.body.subarray(g.pos),...Array(sites.length+1).fill(zero)]);
  exports.body=Buffer.concat([leb(exportCount+sites.length),exports.body.subarray(e.pos),...added]);
  const probe=Buffer.concat([header,...sections.flatMap(s=>[Buffer.from([s.id]),leb(s.body.length),s.body])]);
  assert.ok(WebAssembly.validate(probe),'Invalid coverage probe');
  return {probe,sites,tables};
}
