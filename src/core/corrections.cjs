'use strict';
// Spoken corrections: "No, I meant Discord", "Actually, make it 10 minutes",
// "Όχι, εννοούσα το Word". Talby re-reads the previous request with the correction and runs
// the corrected action through the normal checks. If it can't tell what to change, it asks.
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

const LEAD=/^(?:no[,.!]?\s+(?:i meant|i mean|not that[,.]?|make it|use|open|i said)\s+|no[,.!]\s+|i meant\s+|i mean[,]?\s+|actually[,]?\s+(?:i meant\s+|make it\s+|use\s+)?|sorry[,]?\s+i meant\s+|correction[:,]?\s+|wait[,]?\s+(?:i meant|make it)\s+|οχι[,.!]?\s+(?:εννοουσα|ηθελα|κανε το|βαλε)\s+|οχι[,.!]\s+|εννοουσα\s+|ηθελα να πω\s+|συγγνωμη[,]?\s+εννοουσα\s+)/i;
const DURATION=/\b(\d+(?:[.,]\d+)?)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|δευτερολεπτα?|λεπτα?|ωρες?|ωρα)\b/i;
const SLOTS=['app','target','name','query','place','text','to','folder','page','language','layout'];

// Returns the corrected words, or null when the text isn't a correction.
function parseCorrection(text){
  const raw=String(text||'').trim();const m=LEAD.exec(fold(raw));if(!m)return null;
  const rest=raw.slice(m[0].length).replace(/^["“']|["”'.!]+$/g,'').trim();
  if(!rest||rest.length>200||/^(?:thanks|thank you|ok|okay|nothing|never ?mind|that's (?:fine|ok)|it's (?:fine|ok)|ευχαριστω|τιποτα|ενταξει|καλα)\b/i.test(fold(rest)))return null;
  return rest;
}
// "I meant" / "make it" / "εννοούσα" clearly correct the last request; a bare "no," may not.
const strong=text=>/\b(?:i meant|i mean|make it|i said|correction|εννοουσα|ηθελα|κανε το)\b/.test(fold(text));
// previous: the last request text; parse: parseIntent. Returns {intent, text} or null.
function correctRequest(text,previous,parse,{isAction}){
  const fix=parseCorrection(text);if(!fix||!previous)return null;
  // 1. The correction is a whole request on its own ("No, open Discord").
  // A bare name ("No, I meant Excel") swaps the target below; it is not a new "open Excel" request.
  const bareName=!/^(?:open|launch|start|go to|play|set|close|minimi[sz]e|maximi[sz]e|focus|switch to|ανοιξε|άνοιξε)\s/i.test(fix)&&fix.trim().split(/\s+/).length<=3;
  try{const whole=parse(fix);if(isAction(whole)&&!(bareName&&['app','website'].includes(whole.type)))return {intent:whole,text:fix};}catch{}
  let before;try{before=parse(previous);}catch{return null;}
  if(!isAction(before))return null;
  // 2. A new duration ("make it 10 minutes").
  const d=DURATION.exec(fix);
  if(d&&DURATION.test(previous)){const next=previous.replace(DURATION,d[0]);try{const i=parse(next);if(isAction(i))return {intent:i,text:next};}catch{}}
  // "make it fifteen": the number alone, said as a word.
  const spoken=/^(?:to\s+)?(five|ten|fifteen|twenty|thirty|forty|forty[- ]five|fifty|sixty)( (?:seconds?|minutes?|hours?))?$/i.exec(fix);
  if(spoken){const digits={five:5,ten:10,fifteen:15,twenty:20,thirty:30,forty:40,'forty five':45,fifty:50,sixty:60}[spoken[1].toLowerCase().replace('-',' ')];
    const again=correctRequest('No, make it '+digits+(spoken[2]||''),previous,parse,{isAction});if(again&&isAction(again.intent))return again;}
  // 2b. A new number ("Set volume to 50" + "no, I meant 70").
  const n=/^(?:to\s+|σε\s+|στο\s+)?(\d{1,4})(?:\s*%)?$/i.exec(fix);const nums=previous.match(/\d+/g)||[];
  if(n&&nums.length===1){const next=previous.replace(/\d+/,n[1]);try{const i=parse(next);if(isAction(i))return {intent:i,text:next};}catch{}}
  // 3. Swap the thing that was named ("Open Spotify" + "no, I meant Discord").
  const words=fix.replace(/^(?:the|my|to|το|τον|την|τη|στο|στον|στην)\s+/i,'');
  for(const key of SLOTS){
    const value=before[key];if(typeof value!=='string'||value.length<2)continue;
    const at=fold(previous).indexOf(fold(value));if(at<0)continue;
    const next=previous.slice(0,at)+words+previous.slice(at+value.length);
    try{const i=parse(next);if(isAction(i)&&i.type===before.type&&JSON.stringify(i)!==JSON.stringify(before))return {intent:i,text:next};}catch{}
  }
  if(!strong(text))return null;
  return {intent:{type:'clarify',message:`I’m not sure what to change. Say the whole request again, for example “${previous.length<60?previous:'Open Spotify'}” with the correction.`,clarification:{kind:'command'}},text:fix};
}
module.exports={parseCorrection,correctRequest};
