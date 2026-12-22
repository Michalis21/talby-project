'use strict';
// How alike two short phrases sound, whoever says them. Spelling distance is the wrong measure for speech:
// "note bad" and "Notepad" differ by one voiced letter, and many accents swap exactly such pairs
// (p and b, v and w, l and r, th and s or d), so those swaps cost little and vowels cost less still.
const FOLDS=[[/[’']/g,''],[/^kn/,'n'],[/^wr/,'r'],[/^wh/,'w'],[/x/g,'ks'],[/ph/g,'f'],[/tch/g,'C'],[/ch(?=r)/g,'k'],[/ch/g,'C'],[/sh/g,'S'],[/th/g,'T'],[/ck/g,'k'],
  [/dg/g,'j'],[/gh/g,''],[/q/g,'k'],[/c(?=[eiy])/g,'s'],[/c/g,'k'],[/(.)\1+/g,'$1'],[/(?<=[^aeiou])e$/,'']];
const CLASS={p:'P',b:'P',f:'F',v:'F',w:'F',t:'T',d:'T',T:'T',s:'S',z:'S',S:'S',C:'S',j:'S',k:'K',g:'K',m:'N',n:'N',l:'L',r:'L'};
const VOWEL=/[aeiouyh]/;
const plain=text=>String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9’' ]+/g,' ').replace(/\s+/g,' ').trim();
// Word breaks are where recognisers guess most ("spot if I"), so they carry no sound of their own.
function sound(text){return plain(text).split(' ').map(word=>FOLDS.reduce((s,[from,to])=>s.replace(from,to),word)).join('').replace(/(.)\1+/g,'$1');}
const drop=c=>VOWEL.test(c)?0.35:1;
function swap(a,b){
  if(a===b)return 0;
  const va=VOWEL.test(a),vb=VOWEL.test(b);if(va&&vb)return 0.25;if(va!==vb)return 1.2;
  if(CLASS[a]&&CLASS[a]===CLASS[b])return 0.35;
  // th said as s, z or f; b and v; t and ch.
  const pair=CLASS[a]<CLASS[b]?CLASS[a]+CLASS[b]:CLASS[b]+CLASS[a];
  return (a==='T'||b==='T')&&/^(?:ST|FT)$/.test(pair)||pair==='FP'?0.5:1;
}
// 1 is the same sound, 0 nothing alike.
function alike(one,two){
  const a=sound(one),b=sound(two);if(!a||!b)return 0;if(a===b)return 1;
  let row=[0];for(const c of b)row.push(row[row.length-1]+drop(c));
  for(const x of a){const next=[row[0]+drop(x)];
    for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+drop(x),next[j-1]+drop(b[j-1]),row[j-1]+swap(x,b[j-1]));row=next;}
  const weight=s=>[...s].reduce((n,c)=>n+drop(c),0);
  return Math.max(0,1-row[b.length]/Math.max(weight(a),weight(b)));
}
// The one name that clearly sounds closest, or null when nothing is close or two are equally close.
function closest(heard,names,{least=0.72,lead=0.08}={}){
  let best=null,top=0,second=0;
  for(const name of names){const score=alike(heard,name.sound||name);
    if(score>top){if(best&&(best.name||best)!==(name.name||name))second=top;top=score;best=name;}
    else if(score>second&&(name.name||name)!==(best?.name||best))second=score;}
  return best&&top>=least&&top-second>=lead?{name:best.name||best,score:top}:null;
}
// Do both begin with the same kind of sound?
function startsAlike(one,two){const a=sound(one)[0],b=sound(two)[0];return !!a&&!!b&&swap(a,b)<=0.5;}
module.exports={startsAlike,sound,alike,closest};
