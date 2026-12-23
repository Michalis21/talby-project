'use strict';
// Talby learns how you say things. When a spoken request comes out as nonsense and you simply say it again, the
// second try tells Talby what the first one meant. It remembers that pair, so next time the first try works.
// Nothing to set up, no voice recording kept: only the two short texts, on this PC, up to 60 of them.
const {alike}=require('./sounds-like.cjs');
const LIMIT=60,AGAIN=25000,LIKE=0.55;
const plain=text=>String(text||'').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}%' ]+/gu,' ').replace(/\s+/g,' ').trim();
const NOTHING=new Set(['ai','blocked','clarify']);
// Learned words only ever stand for everyday things that are easy to see and undo.
const SAFE=new Set(['app','start-app','website','search','system','media','timer','window','screenshot','weather','calculation','calendar','now-playing','spotify-find','known-folder','show-desktop','start-menu','stopwatch','timer-list','news','define','address']);
const safe=intent=>!!intent&&(SAFE.has(intent.type)||intent.type==='plan'&&Array.isArray(intent.steps)&&intent.steps.length>0&&intent.steps.every(s=>SAFE.has(s.type)));
const read=(text,interpret)=>{try{return interpret(text);}catch{return null;}};
function cleanMyVoice(list){
  const out=[],seen=new Set();
  for(const e of Array.isArray(list)?list:[]){
    const heard=plain(e?.heard),meant=typeof e?.meant==='string'?e.meant.replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim():'';
    if(!heard||!meant||heard.length>120||meant.length>120||seen.has(heard)||heard===plain(meant))continue;
    seen.add(heard);out.push({heard,meant,at:Number.isFinite(e.at)?e.at:0,...(e.taught===true?{taught:true}:{})});
  }
  return out.slice(0,LIMIT);
}
// Your own words (CAT-A639): “When I say movie time, open Netflix and turn the volume up”, typed or spoken.
const TEACH=[/^(?:when|whenever|every time|if) i say ["“']?(.{2,60}?)["”']?(?:\s*[,:]\s*|\s+)(?:(?:i mean|you should|then|please)\s+)?((?:open|play|go to|search|turn|set|start|take|show|lock|mute|unmute|pause|close|minimi[sz]e|maximi[sz]e|zoom|volume)\b.{0,110})$/i,
  /^from now on[, ]+["“']?(.{2,60}?)["”']? means[,:]?\s+(.{3,120})$/i];
function teach(text,{interpret,now=Date.now()}={}){
  const said=String(text||'').trim().replace(/[.!]+$/,'');
  const hit=TEACH.map(re=>re.exec(said)).find(Boolean);if(!hit)return null;
  const heard=plain(hit[1]),meant=hit[2].trim();
  if(!heard)return null;
  if(!NOTHING.has(read(heard,interpret)?.type))return {message:`“${heard}” already does something, so I’ll leave it as it is. Pick other words.`};
  if(!safe(read(meant,interpret)))return {message:'I can give your words to everyday things that are easy to undo, such as opening apps and sites, sound and windows. Not to that one.'};
  return {entry:{heard,meant,at:now,taught:true},message:`Got it. When you say “${heard}”, I’ll ${meant.replace(/^(.)/,c=>c.toLowerCase())}. Try it now. “Forget how I say things” undoes it.`};
}
// Words you taught on purpose work typed as well as spoken.
const taughtWay=(text,list,interpret)=>myWay(text,(list||[]).filter(e=>e.taught),interpret);
// last: {text,at} of a spoken request that led nowhere. Returns the pair to remember, or null.
function learnRepeat(last,next,{interpret,now=Date.now()}={}){
  if(!last||typeof next!=='string'||now-last.at>AGAIN||now<last.at)return null;
  const heard=plain(last.text),meant=next.trim();
  if(!heard||heard===plain(meant)||heard.length>120||meant.length>120||heard.split(' ').length>14||heard.length<4)return null;
  // A real question that happened to come first is not a mispronounced command.
  if(/\?\s*$/.test(last.text)||!NOTHING.has(read(last.text,interpret)?.type)&&!last.failed)return null;
  if(!safe(read(meant,interpret))||alike(heard,meant)<LIKE)return null;
  return {heard,meant:meant.replace(/[.!]+$/,''),at:now};
}
// “Did you mean …?” answered with yes is the same lesson, taught in one word (CAT-A455).
function learnConfirmed(heard,meant,{interpret,now=Date.now()}={}){
  const said=plain(heard);
  if(!said||said.length>120||typeof meant!=='string'||said===plain(meant)||!safe(read(meant,interpret)))return null;
  return {heard:said,meant:meant.replace(/[.!]+$/,''),at:now};
}
const remember=(list,entry)=>cleanMyVoice([entry,...cleanMyVoice(list).filter(e=>e.heard!==entry.heard)]);
// What this person means by these words, or null. The parser has the last word: only a harmless action comes back.
function myWay(text,list,interpret){
  const heard=plain(text),hit=heard&&(list||[]).find(e=>e.heard===heard);
  return hit&&safe(read(hit.meant,interpret))?hit.meant:null;
}
function myVoiceMessage(list){
  const words=cleanMyVoice(list);
  if(!words.length)return 'Nothing special yet. When I get you wrong, just say it again: I remember how you said it, so it works the first time from then on.';
  return `I’ve learned ${words.length===1?'one thing':words.length+' things'} about how you say things:\n`+words.slice(0,20).map((e,i)=>`${i+1}. “${e.heard}” means “${e.meant}”`).join('\n')+(words.length>20?`\nand ${words.length-20} more.`:'')+'\nThis stays on this PC. Say “Forget how I say things” to start over.';
}
module.exports={teach,taughtWay,learnRepeat,learnConfirmed,remember,myWay,cleanMyVoice,myVoiceMessage,LIMIT};
