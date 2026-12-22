'use strict';
// Words you can click (CAT-A503): many apps don't tell Windows what their buttons are called (games, drawing tools, remote desktops).
// Skydive sends video of the screen for those. Talby reads the window with the reader built into Windows, on this PC, deletes the
// picture, and gives the free AI only a list of short labels, after a separate yes. Sentences, emails and long numbers are left out.
const {redact,fold}=require('./screen-memory.cjs');
const {personalReason}=require('./free-eligibility.cjs');
const {toScreen}=require('./click-by-sight.cjs');
const MAX=60,MAX_WORDS=5,MAX_CHARS=40;
// One line of a picture often holds several labels ("File  Edit  View"). A gap wider than the letters are tall starts a new one.
function labelsOf(lines){
  const out=[];
  for(const line of Array.isArray(lines)?lines:[]){
    const words=(line?.words||[]).filter(w=>w&&typeof w.text==='string'&&w.text.trim()&&w.width>0&&w.height>0).slice().sort((a,b)=>a.x-b.x);
    let run=[];const close=()=>{if(run.length){const x=Math.min(...run.map(w=>w.x)),y=Math.min(...run.map(w=>w.y));
      out.push({text:run.map(w=>w.text.trim()).join(' '),count:run.length,box:{x,y,width:Math.max(...run.map(w=>w.x+w.width))-x,height:Math.max(...run.map(w=>w.y+w.height))-y}});}run=[];};
    for(const w of words){const last=run.at(-1);if(last&&w.x-(last.x+last.width)>Math.max(last.height,w.height)*.9)close();run.push(w);}
    close();
  }
  return out;
}
// read: {width,height,lines} from the reader. Returns {items, text}: items may be sent and clicked, text never leaves the PC.
function screenWords(read,window){
  const labels=labelsOf(read?.lines),items=[];
  for(const l of labels){
    if(items.length>=MAX)break;
    if(l.count>MAX_WORDS||l.text.length>MAX_CHARS||!/[\p{L}\p{N}]/u.test(l.text)||redact(l.text)!==l.text)continue;
    if(['email-address','number-sequence','account-number','secret','file-path'].includes(personalReason(l.text)))continue;
    let point;try{point=toScreen(l.box,read,window.bounds);}catch{continue;}
    // The place is part of the reference, so the same word somewhere else is never taken for this one by accident.
    items.push({ref:`words:${Math.round(point.x/12)}.${Math.round(point.y/12)}`,name:l.text,kind:'Words',point,
      at:[Math.round((point.x-window.bounds.x)/window.bounds.width*100),Math.round((point.y-window.bounds.y)/window.bounds.height*100)]});
  }
  return {items,text:labels.map(l=>l.text).join(' ')};
}
// Controls Windows knows come first; a word that only repeats one of their names adds nothing.
function withWords(items,words){
  const known=new Set(items.map(i=>fold(i.name)));
  return [...items.slice(0,99-Math.min(words.length,40)),...words.filter(w=>!known.has(fold(w.name)))].slice(0,99);
}
const CONSENT='This app doesn’t name its buttons for Windows. I can read the short words in this window on your PC, delete the picture, and give your free AI only those words, no picture and no sentences. Say “Go ahead” to allow that from now on.';
const GAME_CONSENT='To play, I read the short words and numbers in this window on your PC, delete the picture, and give your free AI only those words and where they stand, no picture. Say “Go ahead” to allow that from now on.';
module.exports={screenWords,labelsOf,withWords,CONSENT,GAME_CONSENT};
