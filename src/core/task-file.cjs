'use strict';
// Send a learned task to a friend (CAT-A523): a small file they open in their own Talby, which shows the steps before keeping
// it. No server, no AI. The same rules as the shared library decide what may leave: command names and keys, the new word blank.
const shared=require('./shared-moves.cjs');
const {fold}=require('./screen-memory.cjs');
const EXT='.talbytask',MAX_BYTES=20000;
const steps=moves=>moves.map((m,i)=>`${i+1}. ${m.name?`${m.do==='double'?'Double-click':m.do==='right'?'Right-click':'Click'} “${m.name}”`:m.do==='type'?`Type “${m.text}”`:m.do==='key'?`Press ${m.combo}`:m.do==='scroll'?`Scroll ${m.direction}`:'Wait'}`).join('\n');
// {file, text, name, recipe}, or null when something in the task may be the person's own.
function pack(entry,{own=[]}={}){
  // The person chose to send it, so it needn't have run twice; a task that stopped working is still held back.
  const recipe=entry&&shared.shareable({...entry,runs:entry.runs||1},{own});if(!recipe)return null;
  const name=String(entry.alias||recipe.goal.replace(shared.BLANK,'…')).slice(0,40);
  const file=(fold(name).replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'')||'task')+EXT;
  return {file,name,recipe,text:JSON.stringify({talbytask:1,name,recipe},null,1)};
}
// What a received file holds, checked like any other recipe; null when it isn't one.
function unpack(text){
  try{
    if(typeof text!=='string'||text.length>MAX_BYTES)return null;
    const data=JSON.parse(text),got=data?.talbytask===1&&shared.accept(data.recipe);if(!got)return null;
    const alias=typeof data.name==='string'&&/^[^\x00-\x1f\x7f…“”"]{2,40}$/.test(data.name)?data.name:null;
    return {name:alias,recipe:got.recipe,entry:{...got.entry,...(alias?{alias}:{}),at:Date.now()}};
  }catch{return null;}
}
module.exports={pack,unpack,steps,EXT,MAX_BYTES};
