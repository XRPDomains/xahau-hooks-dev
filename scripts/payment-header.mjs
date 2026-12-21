import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const revision='b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b';
const digest='2c0ea21041ef1ab72a01e446c53fd99a9b218abcecfcf987c44e11ef7d672f09';
const url='https://raw.githubusercontent.com/Xahau/xahaud/'+revision+'/hook/genesis/headers/macro.h';
const cache=fileURLToPath(new URL('../build/payment/'+revision+'/macro.h',import.meta.url));
export function needsPaymentHeader(text){
  const code=text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,' ');
  return /\bPREPARE_PAYMENT_SIMPLE(?:_TRUSTLINE)?(?:_SIZE)?\b/.test(code);
}
export function verifyPaymentHeader(data){
  if(crypto.createHash('sha256').update(data).digest('hex')!==digest)
    throw new Error('Legacy Payment header digest mismatch. Inspect '+cache);
  return {revision,sha256:digest,url,text:data.toString('utf8')};
}
export async function paymentHeader(offline=false){
  if(fs.existsSync(cache))return verifyPaymentHeader(fs.readFileSync(cache));
  if(offline)throw new Error('Missing cached legacy Payment header. Run once without --offline.');
  const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error('Cannot retrieve pinned macro.h: HTTP '+response.status);
  const data=Buffer.from(await response.arrayBuffer());
  const result=verifyPaymentHeader(data);
  fs.mkdirSync(path.dirname(cache),{recursive:true});
  try{fs.writeFileSync(cache,data,{flag:'wx'});}
  catch(error){if(error.code!=='EEXIST')throw error;return verifyPaymentHeader(fs.readFileSync(cache));}
  return result;
}
