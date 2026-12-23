'use strict';
// "Open Outlook", then "Do that every morning", "Do that whenever I open Zoom", "Do that again in an hour" (CAT-A412).
// Signature: show it once, then say when. The request just before supplies the what, so nobody explains it twice.
// "Turn that off in an hour" and "Put it back at six" keep the opposite of what was just done.
const {putBack,mayRunLater,parseLater}=require('./later.cjs');
const SOFT='(?:(?:and|ok(?:ay)?|great|good|nice|perfect|yes|now|then|also|please|talby|can you|could you|i want you to)[, ]+)*';
const TIMES="(?:every|each|daily|on|at|in|after|when|whenever|every ?time|as soon as|the next time|next time|once|until|for)\\b.{1,90}";
const AGAIN=new RegExp(`^${SOFT}(?:always )?(?:do|repeat|run|open|play|start|say) (?:that|it|this|the same(?: thing)?)(?: again| too| as well)?,? (?:from now on,? )?(${TIMES})$`,'i');
const BACK=new RegExp(`^${SOFT}(?:(?:turn|switch|put|change|set|bring) (?:it|that|this|them|everything) (?:back(?: (?:on|off|up|down|to normal))?|on|off)|undo (?:it|that|this)|(?:stop|end) (?:it|that)|unmute(?: it)?|resume(?: it)?),? ((?:at|in|after|when|once|as soon as|when)\\b.{1,60})$`,'i');
const MEANT=/^(?:(?:no|sorry|i mean(?:t)?|actually|make (?:it|that))[, ]+)*(?:at |for )?(\S{1,8} ?(?:am|a\.m\.?|in the morning))$/i;
const plain=text=>String(text||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?talby[,:]? /i,'').replace(/(?:,? (?:please|thanks|thank you|now))*[.!?]*$/i,'');
function parseDoThat(text,previous,interpret){
  const said=plain(text);if(said.length>140||!previous||String(previous).length>120)return null;
  const read=words=>{try{return interpret(words);}catch{return null;}};
  let m;const before=plain(previous).replace(/^(?:please|can you|could you|would you) /i,'');
  if((m=BACK.exec(said))){
    const back=putBack(read(before));if(!back)return null;
    // "Turn it off" after turning it on, not after turning it off.
    const want=/^\S.*? (on|off)(?=,? (?:at|in|after|when|once|as soon) )/i.exec(said)?.[1]?.toLowerCase(),gives=/^Turn (on|off) /.exec(back)?.[1];if(want&&gives&&want!==gives)return null;
    const later=parseLater(`${back} ${m[1]}`,interpret);if(later?.type==='timer')return {...later,back:true};
    const rule=read(`${/^(?:when|once|as soon as) /i.test(m[1])?m[1]:'when '+m[1]}, ${back.toLowerCase()}`);
    return rule?.topic==='rules'&&rule.op==='add'?{...rule,rule:{...rule.rule,every:false}}:null;
  }
  if((m=AGAIN.exec(said))){
    const action=read(before);if(!action||['ai','help','clarify','cancel','blocked','preference'].includes(action.type))return null;
    const got=read(`${before} ${m[1]}`);
    if(got?.type==='clarify'||got?.topic==='rules'&&got.op==='add'||got?.type==='timer'&&got.run||got?.type==='schedule'||got?.type==='plan'&&got.steps.some(s=>s.back))return got;
    // Asked for clearly, but not something to do unseen: say so instead of sending it to the AI as a riddle.
    return mayRunLater(action)?null:{type:'clarify',message:`That isn’t something I do on my own, with nobody watching. Say it when you want it, or ask me to remind you.`};
  }
  // "Lock my PC every day at 6" was read as the evening: "6 am" puts it right.
  if((m=MEANT.exec(said))){const got=read(before);if(got?.guessed)return read(before.replace(/\b(at|around) (?:\d{1,2}(?:[:.]\d{2})?|[a-z]+)(?: o'?clock)?/i,`$1 ${m[1]}`));}
  return null;
}
module.exports={parseDoThat};
