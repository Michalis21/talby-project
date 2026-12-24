'use strict';
// Show me once (CAT-A518): the person does a task while Talby watches which controls they press, and it becomes a learned task,
// replayed on this PC with no AI. Only the names of the pressed controls are kept: nothing typed, no picture, nothing sent.
const {fold}=require('./screen-memory.cjs');
const {riskyName}=require('./risky-click.cjs');
const SHOW_ONCE=/^\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please |can you |could you )?(?:watch me(?: (?:do|make)(?: this| it| that)?)?|learn (?:this |it )?from me|watch and learn)\s*[,:]?\s*(?:(?:and )?(?:then )?(?:call|name) (?:it|this|that)\s+|called\s+|named\s+)?(.*?)\s*[.!]*\s*$/i;
// null when this isn't that request; {name:''} when no name was given.
function parseShowOnce(text){
  if(typeof text!=='string'||text.length>120)return null;const m=SHOW_ONCE.exec(text);if(!m)return null;
  return {name:m[1].replace(/^[“"']+|[”"'.!]+$/g,'').trim()};
}
// The recorded presses as moves, or the reason they can't be kept.
function movesFrom(steps){
  if(!Array.isArray(steps)||!steps.length)return {error:'I didn’t see any clicks, so there’s nothing to learn.'};
  const app=String(steps[0].app||''),moves=[];let last=null;
  for(const s of steps){
    if(String(s.app||'')!==app)return {error:'That went through more than one app. I can learn one app at a time for now.'};
    const name=String(s.name||'').trim().slice(0,80),kind=String(s.kind||'Control').slice(0,40);
    if(!name)return {error:'One of those buttons has no name I can find it by again, so I didn’t keep it.'};
    if(riskyName(name))return {error:`“${name}” can’t be taken back, so I won’t ever press it by myself. I didn’t keep that task.`};
    const again=last&&!s.right&&!last.right&&last.name===name&&last.kind===kind&&Number(s.at)-Number(last.at)<=600;
    if(again)moves[moves.length-1]={do:'double',name,kind};else moves.push({do:s.right?'right':'click',name,kind});
    last=again?null:{name,kind,right:Boolean(s.right),at:s.at};
  }
  return moves.length>12?{error:'That was more than 12 steps. Show me a shorter task.'}:{moves,app};
}
// Words that are on the screen now and weren't before: how a replay is checked. Null when nothing visible changed.
function proofFrom(before,after){
  const seen=s=>[s?.window?.title,...(s?.texts||[]),...(s?.items||[]).map(i=>i.name)],had=` ${fold(seen(before).join(' '))} `;
  return seen(after).map(n=>String(n||'').trim()).find(n=>n&&n.length<=80&&fold(n).length>2&&!had.includes(` ${fold(n)} `))||null;
}
module.exports={parseShowOnce,movesFrom,proofFrom};
