'use strict';
// "Okay." Now and then Talby says a word when it has done what you asked aloud (CAT-A321), the way a
// colleague does. Three rules keep it natural instead of tiring:
//   - the word is honest: "Done" only when the result was checked, "Okay" when it was only handed over,
//     and nothing at all when it failed, is partial, asks something or has an answer you should read;
//   - it is for things you can't see happen (a timer, a note, a file) and for work that took a while.
//     An app that opens in front of you is its own confirmation, so that gets a word only rarely;
//   - never twice in a row, never the same word twice running, never while you are busy or in a hurry.
// This file only decides. Speaking, stopping and the microphone stay in main.cjs.
const LONG_MS=4000,GAP_MS=20000,RARE_MS=180000,RARE_COUNT=5;
const WORDS=Object.freeze({
  verified:['Done.','All set.','Okay, done.'],
  handoff:['Okay.','Sure.','Alright.'],
  long:['All done.','Okay, that’s finished.','That’s done.'],
});
// The result is somewhere the person isn't looking.
const UNSEEN=new Set(['timer','timer-control','timer-cancel','note','task','recurring','schedule','snippet','teach','dictionary','files','clipboard','export','screenshot','system','report','folder-create','folder-report','folder-brief','browser-download','undo']);
const SEEN=new Set(['app','start-app','website','address','search','window','show-desktop','desktop-focus','desktop-position','desktop-split','browser-manage']);
const READS=new Set(['read','list','show','find','count','search','open']);
// Questions about this PC are answers to read, and a hedged result needs its whole sentence.
const ANSWERS=new Set([...require('./pc-info.cjs').INFO_CONTROLS,'disk','battery']);
const HEDGED=/\b(?:couldn[’']t|can[’']t|doesn[’']t|didn[’']t|wasn[’']t|isn[’']t|not|but|already|yourself|only|nothing)\b/i;

class SpokenAck{
  constructor({now=Date.now}={}){this.now=now;this.spokenAt=-Infinity;this.quietSince=1;this.lastWord='';this.turn=0;}
  // Returns {text,soft} or null. Every finished voice request is passed in, so the rhythm is right.
  decide({intent,result,elapsedMs=0,enabled=true,busy=false,waiting=false,whisper=false,late=false}={}){
    const state=result?.evidence?.state,message=String(result?.message||'');
    const acted=['verified','handoff'].includes(state)&&(UNSEEN.has(intent?.type)||SEEN.has(intent?.type))&&!READS.has(intent?.op)&&!ANSWERS.has(intent?.control);
    if(!acted)return null;
    const since=this.now()-this.spokenAt,quiet=this.quietSince;
    const plain=message&&message.length<=200&&!/[?\n]/.test(message)&&!HEDGED.test(message);
    const long=elapsedMs>=LONG_MS;
    const wanted=long||(UNSEEN.has(intent.type)?quiet>=1&&since>=GAP_MS:quiet>=RARE_COUNT&&since>=RARE_MS);
    if(!enabled||busy||waiting||!plain||!wanted||since<GAP_MS){this.quietSince=quiet+1;return null;}
    const list=WORDS[state==='verified'?long?'long':'verified':'handoff'];
    let text=list[this.turn%list.length];if(text===this.lastWord)text=list[(this.turn+1)%list.length];
    this.turn++;this.lastWord=text;this.spokenAt=this.now();this.quietSince=0;
    return {text,soft:whisper||late};
  }
}

const fold=s=>String(s||'').toLowerCase().replace(/[’‘]/g,"'").replace(/["“”]/g,'').trim().replace(/^(?:hey )?talby[, ]+/,'').replace(/^please /,'').replace(/[.!]+$/,'').replace(/,? please$/,'').replace(/\s+/g,' ');
// "Stop saying okay" / "Say okay when you're done": the person's own choice, by voice.
const WORD="(?:okay|ok|done|all set|okay or done|okay and done)";
const AFTER="(?: (?:when(?:ever)? you(?:'re| are)? ?(?:done|finish(?:ed)?|do (?:something|things))|after (?:you )?(?:do(?:ing)? things|actions|every action|everything)|every time|all the time))?";
const OFF=new RegExp(`^(?:(?:stop|quit) (?:saying|telling me) ${WORD}${AFTER}|(?:don't|do not|never) say ${WORD}${AFTER}|(?:turn off|disable|no more) spoken confirmations)$`);
const ON=new RegExp(`^(?:(?:say|tell me) ${WORD} when(?:ever)? you(?:'re| are)? ?(?:done|finish(?:ed)?)|you can say ${WORD}(?: again)?|start saying ${WORD}(?: again)?|(?:turn on|enable) spoken confirmations)$`);
function parseAckCommand(text){
  const s=fold(text);if(!/\b(?:okay|ok|done|all set|confirmations)\b/.test(s))return null;
  return OFF.test(s)?{type:'help',topic:'spoken-ack',on:false}:ON.test(s)?{type:'help',topic:'spoken-ack',on:true}:null;
}
module.exports={SpokenAck,parseAckCommand,WORDS,LONG_MS,GAP_MS,RARE_MS,RARE_COUNT};
