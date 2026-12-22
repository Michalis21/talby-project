'use strict';
// Learned moves (CAT-A502): once a cloud action worked and the screen proved it, Talby keeps the steps as control names and
// repeats them on this PC the next time, with no AI request and nothing sent. Skydive works everything out again each time.
// Kept: names of controls, keys, and typed words only when they were in the person's own request. A task that needed a "Go ahead"
// is never kept, so nothing that sends, pays or deletes can repeat by itself.
const {fold}=require('./screen-memory.cjs');
const {riskyName}=require('./risky-click.cjs');
// A click on words read from the picture has the kind “Words” and is found again the same way, on this PC.
const {validateKeyStep}=require('./key-press.cjs');
const MAX=40,MAX_STEPS=12;
const keyOf=(goal,app)=>`${fold(goal)}|${fold(app)}`;
function cleanMove(m){
  if(!m||typeof m!=='object')return null;const str=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
  if(m.do==='click')return str(m.name,80)&&str(m.kind,40)&&!riskyName(m.name)?{do:'click',name:m.name,kind:m.kind}:null;
  if(m.do==='type')return str(m.text,500)?{do:'type',text:m.text}:null;
  if(m.do==='key'){try{validateKeyStep({type:'keys',combo:m.combo,repeat:1});return {do:'key',combo:m.combo};}catch{return null;}}
  if(m.do==='scroll')return ['up','down'].includes(m.direction)?{do:'scroll',direction:m.direction}:null;
  if(m.do==='open')return str(m.name,60)?{do:'open',name:m.name}:null;
  return null;
}
// Reads what was saved, dropping anything that is not exactly a kept move.
function cleanMoves(value){
  const out=[];
  for(const e of Array.isArray(value)?value:[]){
    if(!e||typeof e.key!=='string'||e.key.length>700||typeof e.expect!=='string'||!e.expect||e.expect.length>80||!Array.isArray(e.moves)||!e.moves.length||e.moves.length>MAX_STEPS)continue;
    const moves=e.moves.map(cleanMove);if(moves.some(m=>!m))continue;
    out.push({key:e.key,expect:e.expect,moves,at:Number.isFinite(e.at)?e.at:0});
  }
  return out.slice(-MAX);
}
function recall(list,goal,app){return cleanMoves(list).find(e=>e.key===keyOf(goal,app))||null;}
// Returns the new list, or the old one when this run must not be kept.
function learn(list,{goal,result,now=Date.now()}){
  const old=cleanMoves(list),run=result?.run;
  if(result?.state!=='done'||result.learned||!run||run.risky||run.game||run.bad||!run.moves.length||run.moves.length>MAX_STEPS)return old;
  const said=` ${fold(goal)} `;
  if(run.moves.some(m=>m.do==='type'&&!said.includes(` ${fold(m.text)} `)))return old;
  const moves=run.moves.map(cleanMove);if(moves.some(m=>!m))return old;
  const key=keyOf(goal,run.app);return [...old.filter(e=>e.key!==key),{key,expect:result.expect,moves,at:now}].slice(-MAX);
}
const forget=(list,goal,app)=>cleanMoves(list).filter(e=>e.key!==keyOf(goal,app));
module.exports={recall,learn,forget,cleanMoves,keyOf,MAX,MAX_STEPS};
