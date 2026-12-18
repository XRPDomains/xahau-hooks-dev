import {decodeAccount} from '../../../scripts/account-codec.mjs';
import {args,jsonFile,main,print,required} from '../../../scripts/lib.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

export function forwardTimeline(data){
  const account=address=>decodeAccount(address).toString('hex');
  const owner=account(data.accounts.owner),savings=account(data.accounts.savings);
  const events=[];
  for(const [i,child] of data.children.entries()){
    const parent=data.parents.find(p=>p.hash===child.emitDetails.EmitParentTxnID);
    assert.ok(parent,'Missing parent');
    const fixture={preparedHex:'120000',emittedId:child.hash,hookParameters:[{name:'736176696e6773',value:savings}]};
    events.push({kind:'parent',id:parent.hash,ledger:parent.ledgerIndex,transaction:{
      name:'parent '+i,fixture,...(parent.amount?{type:'Payment',route:'incoming',amount:parent.amount}:
        {type:'Invoke',route:'self',params:{op:'7265747279'}})
    }});
    events.push({kind:'settle',id:child.hash,ledger:child.ledgerIndex,result:child.result==='tesSUCCESS'?'00':'8f',
      fields:{524289:owner,524291:savings,393217:(0x4000000000000000n+BigInt(child.amount)).toString(16)}});
  }
  return {version:1,scenarios:[{name:'saved forward transfers',account:owner,
    peer:account(data.parents.find(p=>p.hash===data.children[0].emitDetails.EmitParentTxnID).account),events}]};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(()=>{
  const a=args(process.argv.slice(2),['--evidence','--out']);
  print(forwardTimeline(jsonFile(required(a['--evidence'],'--evidence'))),required(a['--out'],'--out'));
});
