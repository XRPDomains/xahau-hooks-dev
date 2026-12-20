import {pin} from './standalone.mjs';
import {pathToFileURL} from 'node:url';

function parts(tag){
  const m=/^v?(\d{4})\.(\d{1,2})\.(\d{1,2})(?:-release)?(?:\+(\d+))?$/.exec(tag);
  return m?m.slice(1).map(n=>Number(n??0)):null;
}
export function compareRelease(tag,current=pin.version){
  if(tag===current)return 'current';
  const upstream=parts(tag),local=parts(current);
  if(!upstream||!local)return 'review';
  for(let i=0;i<local.length;i++){
    if(upstream[i]!==local[i])return upstream[i]>local[i]?'newer':'older';
  }
  return 'current';
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const headers={'User-Agent':'xahau-hooks-dev-pin-check'};
  const token=process.env.XAHAU_PIN_GITHUB_TOKEN;
  if(token)headers.Authorization='Bearer '+token;
  const response=await fetch('https://api.github.com/repos/Xahau/xahaud/releases/latest',
    {signal:AbortSignal.timeout(20000),headers,redirect:'error'});
  if(!response.ok)throw new Error('Release lookup failed with HTTP '+response.status);
  const {tag_name:tag}=await response.json();
  if(typeof tag!=='string'||!tag)throw new Error('Missing release tag');
  const status=compareRelease(tag);
  console.log(JSON.stringify({pinned:pin.version,latest:tag,status}));
  if(status==='newer'||status==='review'){
    console.log('::warning title=Xahau release review::Check the latest xahaud release against the standalone pin and amendment list.');
  }
}
