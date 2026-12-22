'use strict';
// Typo tolerance for typed commands ("opne chrome", "set a timmer", "screnshot"). A word is only replaced when it is
// one keystroke away (a missing, extra, wrong or swapped letter) from a command word, and the caller only accepts
// the corrected request if it becomes a real local action, so ordinary questions are never rewritten.
const WORDS=['open','launch','start','close','quit','play','pause','resume','search','find','show','take','screenshot','screen','timer','stopwatch','alarm',
  'remind','volume','mute','unmute','sound','brightness','louder','quieter','brighter','dimmer','weather','calculator','notepad','explorer','settings',
  'desktop','window','minimize','maximize','download','downloads','documents','pictures','music','spotify','youtube','chrome','firefox','excel','word','powerpoint',
  'outlook','discord','whatsapp','paint','camera','calendar','folder','create','delete','rename','copy','paste','undo','scroll','refresh','bookmark',
  'tomorrow','minutes','minute','hours','seconds','increase','decrease','lower','raise','please','switch','bluetooth','wifi','battery','shutdown','restart','lock','computer','maximise','minimise'];
const SET=new Set(WORDS);
// Optimal-string-alignment distance, stopping early above the limit.
function distance(a,b,limit){
  if(Math.abs(a.length-b.length)>limit)return limit+1;
  const d=[];for(let i=0;i<=a.length;i++){d[i]=[i];}for(let j=1;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}
const SEEN=new Map(); // words already checked: the answer never changes, and everyday words repeat
function fixWord(word){
  const w=word.toLowerCase();
  // "words", "timers", "folders" are plurals of command words, not typos of them.
  if(SET.has(w)||w.length<3||!/^[a-z]+$/.test(w)||w.endsWith('s')&&SET.has(w.slice(0,-1)))return null;
  if(SEEN.has(w))return SEEN.get(w);
  if(SEEN.size>=2000)SEEN.clear();
  const fixed=closest(w);SEEN.set(w,fixed);return fixed;
}
function closest(w){
  // Typists rarely get the first letter wrong, so a match on it wins a tie ("timmer" is timer, not dimmer).
  let best=null,bestScore=9,tie=false;
  for(const c of WORDS){
    if(Math.abs(c.length-w.length)>1)continue;
    const d=distance(w,c,1);if(d>1)continue;
    const score=d*2+(c[0]===w[0]?0:1);
    if(score<bestScore){best=c;bestScore=score;tie=false;}else if(score===bestScore&&best!==c)tie=true;
  }
  return best&&!tie?best:null;
}
// Returns the corrected text, or null when nothing needed fixing.
function fixTypos(text){
  if(typeof text!=='string'||text.length>200)return null;
  let changed=false;
  const out=text.replace(/\b(pls|plz|plss)\b/gi,()=>{changed=true;return 'please';}).replace(/\b(u|n)\b/g,(m)=>{changed=true;return m==='u'?'you':'and';}).replace(/[A-Za-z]{3,}/g,w=>{const f=fixWord(w);if(!f)return w;changed=true;return /^[A-Z]/.test(w)?f[0].toUpperCase()+f.slice(1):f;});
  return changed?out:null;
}
module.exports={fixTypos,fixWord,distance};
