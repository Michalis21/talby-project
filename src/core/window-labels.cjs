'use strict';
// Keep label boundaries for local verification. Readers are scoped to one
// observed window object and never serialized with history or model inputs.
const readers=new WeakMap();
const checks=new WeakMap();
function registerLabels(window,read,check){
  readers.set(window,read);
  if(check)checks.set(window,check);
}
async function documentCheck(window,ref,needle){
  const check=checks.get(window);
  if(!check)return null;
  const result=await check(ref,needle);
  if(['app','handle','pid','started','title'].some(k=>result?.window?.[k]!==window[k]))return null;
  return result;
}
function nativeWindow(window){return readers.has(window);}
async function windowLabels(window,words){
  const read=readers.get(window);
  if(!read)return words(window);
  const result=await read();
  if(!result||['handle','pid','started','title'].some(k=>result.window?.[k]!==window[k]))return null;
  return result.texts.join('\n');
}
module.exports={documentCheck,registerLabels,windowLabels,nativeWindow};
