'use strict';
// Keep label boundaries for local verification. Readers are scoped to one
// observed window object and never serialized with history or model inputs.
const readers=new WeakMap();
function registerLabels(window,read){readers.set(window,read);}
function nativeWindow(window){return readers.has(window);}
async function windowLabels(window,words){
  const read=readers.get(window);
  if(!read)return words(window);
  const result=await read();
  if(!result||['handle','pid','started','title'].some(k=>result.window?.[k]!==window[k]))return null;
  return result.texts.join('\n');
}
module.exports={registerLabels,windowLabels,nativeWindow};
