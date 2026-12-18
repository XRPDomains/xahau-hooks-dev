import {createInterface} from './interface-codec.mjs';
import {encodeAccount} from './account-codec.mjs';

// Freeze expected records at scaffold time, independently of the compiled C.
export function contactCases(schema) {
  const client = createInterface(schema);
  const owner = '11'.repeat(20), other = '22'.repeat(20);
  const cases = [], state = {};
  const label = schema.operations.set.params.find(p=>p.name==='name');
  const max = label.maxBytes;
  function check(name, code, {text='alice', account=other, write=false, change}={}) {
    const addr = encodeAccount(Buffer.from(account,'hex'));
    const parameters = client.encodeParameters('set',{name:text,addr}).map(({HookParameter:p})=>
      ({name:p.HookParameterName,value:p.HookParameterValue}));
    const fixture = {hookAccount:owner, fields:{524289:owner}, parameters};
    change?.(fixture);
    if (write) {
      const key = client.stateKey('contact',{name:text}).toLowerCase();
      state[key] = client.encodeState('contact',{account:addr}).toLowerCase();
    }
    cases.push({name,fixture,expect:{outcome:code?'rollback':'accept',
      code:code.toString(16).padStart(16,'0'), committed:!code,state:{...state}}});
  }
  check('create alice',0,{account:owner,write:true});
  check('wrong sender',1002,{change:f=>f.fields[524289]=other});
  check('directed Invoke',0,{change:f=>f.fields[524291]=other});
  check('non Invoke',0,{change:f=>f.type=0});
  check('missing sender',1001,{change:f=>delete f.fields[524289]});
  check('destination read failed',1007,{change:f=>f.faults={otxn_field:{code:-4}}});
  // Invalid wire values bypass the client deliberately to test the Hook.
  const invalid = (title,code,key,value)=>check(title,code,{change:f=>{
    const hex=Buffer.from(key).toString('hex');
    const item=f.parameters.find(p=>p.name.toLowerCase()===hex);
    if(value===undefined) f.parameters=f.parameters.filter(p=>p!==item);
    else item.value=value;
  }});
  invalid('unsupported operation',1003,'op','02');
  invalid('missing name',1004,'name');
  invalid('embedded NUL',1004,'name','610062');
  invalid('oversized name',1004,'name','61'.repeat(max+1));
  invalid('short address',1005,'addr','ab'.repeat(19));
  invalid('long address',1005,'addr','ab'.repeat(21));
  check('failed replacement',1006,{change:f=>f.faults={state_set:{code:-4}}});
  check('minimum name',0,{text:'a'.repeat(label.minBytes),write:true});
  check('maximum UTF-8 name',0,{text:'é'.repeat(Math.floor(max/2))+'a'.repeat(max%2),write:true});
  check('replace alice only',0,{write:true});
  return {cases};
}
