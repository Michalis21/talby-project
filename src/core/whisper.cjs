'use strict';
// Whisper mode: when someone speaks much more quietly than they usually do (a sleeping baby, an
// open office, a library), Talby answers aloud softly too. It compares each request's loudest
// moment with the person's own recent requests, so a quiet microphone or a soft voice is not
// mistaken for a whisper. Nothing is recorded: only the last 20 peak levels (numbers) in memory.
const KEEP=20,MIN_HISTORY=4,RATIO=0.45,CEILING=0.25,SOFT_VOLUME=0.35;
const median=list=>{const s=[...list].sort((a,b)=>a-b),h=s.length>>1;return s.length%2?s[h]:(s[h-1]+s[h])/2;};
class Loudness{
  constructor({keep=KEEP}={}){this.keep=keep;this.history=[];this.peak=0;this.active=false;}
  start(){this.peak=0;this.active=true;}
  observe(level){if(!this.active)return;const v=Number(level);if(Number.isFinite(v)&&v>this.peak)this.peak=Math.min(1,Math.max(0,v));}
  // Ends one request. Returns whether it was whispered; peaks of 0 (no speech heard) are ignored.
  finish(){
    if(!this.active)return {whisper:false,peak:0};
    this.active=false;const peak=this.peak;
    if(!(peak>0))return {whisper:false,peak:0};
    const usual=this.history.length>=MIN_HISTORY?median(this.history):null;
    const whisper=usual!==null&&peak<CEILING&&peak<usual*RATIO;
    // A whisper is not the person's normal voice, so it doesn't drag the baseline down.
    if(!whisper){this.history.push(peak);if(this.history.length>this.keep)this.history.shift();}
    return {whisper,peak,usual};
  }
}
module.exports={Loudness,SOFT_VOLUME,RATIO,CEILING,median};
