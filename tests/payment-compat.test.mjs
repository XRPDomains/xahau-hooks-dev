import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import {needsPaymentHeader,verifyPaymentHeader} from '../scripts/payment-header.mjs';
import {floatSet,issuedAmount} from '../assets/toolchain/mock-xfl.mjs';

test('legacy header matching excludes comments and strings, incompatible bytes fail',()=>{
  for(const macro of ['PREPARE_PAYMENT_SIMPLE','PREPARE_PAYMENT_SIMPLE_TRUSTLINE']){
    assert.ok(needsPaymentHeader(macro+'(tx,amount,to,0,0);'));
    assert.ok(needsPaymentHeader('uint8_t tx['+macro+'_SIZE];'));
    assert.equal(needsPaymentHeader('/* '+macro+' */ "'+macro+'" // '+macro),false);
    assert.equal(needsPaymentHeader(macro+'_OTHER'),false);
  }
  assert.throws(()=>verifyPaymentHeader(Buffer.from('untrusted')),/digest mismatch/);
});

test('issued sfAmount handles invalid inputs and enforces its 49-byte capacity',()=>{
  const id=Buffer.alloc(20,1),currency=Buffer.from('USD');
  assert.equal(issuedAmount(currency,id,1n,393217,49),-10024n);
  assert.equal(issuedAmount(currency,id,0n,393217,48),-4n);
  assert.equal(issuedAmount(Buffer.from('U D'),id,0n,393217,49),-7n);
  assert.equal(issuedAmount(currency,id.subarray(1),0n,393217,49),-7n);
  assert.throws(()=>issuedAmount(currency,id,0n,0,49),/issued sfAmount/);
  assert.equal(issuedAmount(currency,id,0n,393217,49).subarray(0,9).toString('hex'),'618000000000000000');
});

const require=createRequire(new URL('../assets/examples/deploy/package.json',import.meta.url));
test('issued sfAmount exactly matches pinned Xahau codec for signs and decimal scales',
  {skip:!fs.existsSync(new URL('../assets/examples/deploy/node_modules/xahau',import.meta.url))},()=>{
    const {encode,encodeAccountID}=require('xahau');
    const id=Buffer.alloc(20,1),issuer=encodeAccountID(id);
    const long=Buffer.alloc(20);long.write('XPN',12);
    for(const [mantissa,exp,value] of [[0n,0,'0'],[5n,0,'5'],[-15n,-1,'-1.5'],[1n,-8,'0.00000001']]){
      const encoded=encode({Amount:{value,currency:'XPN',issuer}});
      for(const currency of [Buffer.from('XPN'),long])
        assert.equal(issuedAmount(currency,id,floatSet(exp,mantissa),393217,49).toString('hex').toUpperCase(),encoded);
    }
  });
