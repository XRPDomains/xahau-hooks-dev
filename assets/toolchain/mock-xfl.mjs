// Integer-only subset of xahaud b58cdc9d HookAPI. No binary floating-point arithmetic.
const sign=1n<<62n, mask=(1n<<54n)-1n;
const min=10n**15n, max=10n**16n-1n;

export function floatSet(exponent, input, fixed=true) {
  if(input===0n)return 0n;
  const positive=input>0n;
  let man=positive?input:-input;
  if(man===1n<<63n)--man;
  while(man<min){man*=10n;--exponent;}
  while(man>max){man/=10n;++exponent;}
  if(exponent>80)return fixed?-28n:-10024n;
  if(exponent< -96)return fixed?-29n:-10024n;
  return (positive?sign:0n)|(BigInt(exponent+97)<<54n)|man;
}

export function floatInt(value, decimals, absolute) {
  if(value===0n)return 0n;
  const man=value&mask;
  const exp=Number((value>>54n)&255n)-97;
  if(value<0n||man<min||man>max||exp< -96||exp>80)return -10024n;
  if((decimals>>>0)>15)return -7n;
  if(!(value&sign)&&!absolute)return -33n;
  const shift=-(exp+decimals);
  if(shift>15)return 0n;
  if(shift<0)return -3n;
  return man/(10n**BigInt(shift));
}

// Pinned HookAPI::float_sto subset: IOU sfAmount only, including its field header.
export function issuedAmount(currency,issuer,value,field,capacity) {
  if(field!==0x60001)throw new Error('Mock float_sto supports issued sfAmount only');
  if(issuer.length!==20 || ![3,20].includes(currency.length))return -7n;
  if(currency.length===3){
    const alphabet='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789?!@#$%^&*<>(){}[]|';
    if(!currency.every(b=>alphabet.includes(String.fromCharCode(b))))return -7n;
    const expanded=Buffer.alloc(20);
    currency.copy(expanded,12);
    currency=expanded;
  }
  if(floatInt(value,0,1)===-10024n)return -10024n;
  if(capacity<49)return -4n;
  const amount=Buffer.alloc(49);
  amount[0]=0x61;
  amount.writeBigUInt64BE((1n<<63n)|value,1);
  currency.copy(amount,9);
  issuer.copy(amount,29);
  return amount;
}
